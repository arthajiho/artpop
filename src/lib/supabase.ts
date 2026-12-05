import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import { Artist, Artwork, CharacterCustom, SponsorshipRecord, SponsorItemType, UserProfile } from '@/types';
import { INITIAL_ARTISTS, INITIAL_SPONSORSHIPS } from './mockData';

const rawSupabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '')
  .trim()
  .replace(/^\[|\]$/g, '')
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const rawSupabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '')
  .trim()
  .replace(/^\[|\]$/g, '');

// Supabase client (initialized when env vars exist)
export const supabase = (rawSupabaseUrl && rawSupabaseAnonKey)
  ? createClient(rawSupabaseUrl, rawSupabaseAnonKey)
  : null;

export const isSupabaseConfigured = Boolean(supabase);

// ================= REALTIME POSITION SYNC (100~150ms Throttled Broadcast + 60fps Lerp) =================
export interface RealtimePeerPositionPayload {
  peerId: string;
  nickname: string;
  roomId: string; // 'worldmap' or `gallery:${artistId}`
  x: number;
  y: number;
  z: number;
  angle: number;
  isMoving: boolean;
  characterCustom?: CharacterCustom;
  updatedAt: number;
}

export interface RealtimePositionController {
  /** Throttled at 120ms (within 100~150ms window) — safe to call every requestAnimationFrame */
  sendPositionThrottled: (pos: {
    x: number;
    y: number;
    z: number;
    angle: number;
    isMoving: boolean;
  }) => void;
  /** Immediate chat bubble broadcast */
  sendChatBubble: (text: string) => void;
  /** Unsubscribe and clean up channels */
  dispose: () => void;
}

const POSITION_THROTTLE_MS = 120; // 100~150ms interval throttle

export function createRealtimePositionSync(options: {
  roomId: string;
  peerId: string;
  nickname: string;
  characterCustom?: CharacterCustom;
  onPeerPosition: (payload: RealtimePeerPositionPayload) => void;
  onPeerChat?: (peerId: string, text: string) => void;
  onPeerLeave?: (peerId: string) => void;
}): RealtimePositionController {
  const { roomId, peerId, nickname, characterCustom, onPeerPosition, onPeerChat, onPeerLeave } = options;

  let lastSentTime = 0;
  let lastSentX = Number.NaN;
  let lastSentY = Number.NaN;
  let lastSentZ = Number.NaN;
  let lastSentAngle = Number.NaN;
  let lastSentMoving = false;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let latestPendingPos: { x: number; y: number; z: number; angle: number; isMoving: boolean } | null = null;

  let sbChannel: RealtimeChannel | null = null;
  let bcChannel: BroadcastChannel | null = null;

  // 1. Supabase Realtime Broadcast channel (when Supabase is configured)
  if (supabase && typeof window !== 'undefined') {
    try {
      sbChannel = supabase.channel(`artpop-pos-${roomId}`, {
        config: { broadcast: { self: false, ack: false } },
      });
      sbChannel
        .on('broadcast', { event: 'pos' }, ({ payload }) => {
          if (payload && payload.peerId && payload.peerId !== peerId) {
            onPeerPosition(payload as RealtimePeerPositionPayload);
          }
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (payload && payload.peerId && payload.peerId !== peerId && onPeerChat) {
            onPeerChat(payload.peerId, String(payload.text || ''));
          }
        })
        .on('broadcast', { event: 'leave' }, ({ payload }) => {
          if (payload && payload.peerId && payload.peerId !== peerId && onPeerLeave) {
            onPeerLeave(payload.peerId);
          }
        })
        .subscribe();
    } catch {
      sbChannel = null;
    }
  }

  // 2. Local BroadcastChannel fallback for multi-tab real-time sync even without Supabase env vars
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      bcChannel = new BroadcastChannel(`artpop-pos-${roomId}`);
      bcChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.peerId === peerId) return;
        if (msg.type === 'pos') {
          onPeerPosition(msg.payload as RealtimePeerPositionPayload);
        } else if (msg.type === 'chat' && onPeerChat) {
          onPeerChat(msg.peerId, String(msg.text || ''));
        } else if (msg.type === 'leave' && onPeerLeave) {
          onPeerLeave(msg.peerId);
        }
      };
    } catch {
      bcChannel = null;
    }
  }

  const transmitNow = (pos: { x: number; y: number; z: number; angle: number; isMoving: boolean }) => {
    lastSentTime = performance.now();
    lastSentX = pos.x;
    lastSentY = pos.y;
    lastSentZ = pos.z;
    lastSentAngle = pos.angle;
    lastSentMoving = pos.isMoving;

    const payload: RealtimePeerPositionPayload = {
      peerId,
      nickname,
      roomId,
      x: Number(pos.x.toFixed(3)),
      y: Number(pos.y.toFixed(3)),
      z: Number(pos.z.toFixed(3)),
      angle: Number(pos.angle.toFixed(3)),
      isMoving: pos.isMoving,
      characterCustom,
      updatedAt: Date.now(),
    };

    if (sbChannel) {
      sbChannel.send({ type: 'broadcast', event: 'pos', payload }).catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'pos', peerId, payload });
      } catch {}
    }
  };

  const sendPositionThrottled = (pos: { x: number; y: number; z: number; angle: number; isMoving: boolean }) => {
    const hasChanged =
      Math.abs(pos.x - lastSentX) > 0.004 ||
      Math.abs(pos.y - lastSentY) > 0.004 ||
      Math.abs(pos.z - lastSentZ) > 0.004 ||
      Math.abs(pos.angle - lastSentAngle) > 0.015 ||
      pos.isMoving !== lastSentMoving;

    if (!hasChanged) return;

    const now = performance.now();
    const elapsed = now - lastSentTime;

    if (elapsed >= POSITION_THROTTLE_MS) {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      latestPendingPos = null;
      transmitNow(pos);
    } else {
      latestPendingPos = { ...pos };
      if (!pendingTimer) {
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          if (latestPendingPos) {
            const toSend = latestPendingPos;
            latestPendingPos = null;
            transmitNow(toSend);
          }
        }, POSITION_THROTTLE_MS - elapsed);
      }
    }
  };

  const sendChatBubble = (text: string) => {
    if (!text) return;
    if (sbChannel) {
      sbChannel.send({ type: 'broadcast', event: 'chat', payload: { peerId, text } }).catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'chat', peerId, text });
      } catch {}
    }
  };

  const dispose = () => {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (sbChannel) {
      sbChannel.send({ type: 'broadcast', event: 'leave', payload: { peerId } }).catch(() => {});
      supabase?.removeChannel(sbChannel);
      sbChannel = null;
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'leave', peerId });
        bcChannel.close();
      } catch {}
      bcChannel = null;
    }
  };

  return {
    sendPositionThrottled,
    sendChatBubble,
    dispose,
  };
}

// LocalStorage helpers for seamless offline/fallback functionality
const STORAGE_KEYS = {
  ARTISTS: 'oag_artists_v7',
  SPONSORSHIPS: 'oag_sponsorships_v2',
  USER_PROFILE: 'oag_user_profile_v1',
};

// ================= SUPABASE ROW MAPPERS (matching supabase_schema.sql) =================
function rowToProfile(row: Record<string, any>): UserProfile {
  return {
    id: String(row.username || row.id),
    pw: row.pw !== undefined ? String(row.pw) : undefined,
    name: String(row.name || row.nickname || ''),
    nickname: String(row.nickname || row.username || '관람객'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    coins: typeof row.coins === 'number' ? row.coins : 2000,
    diamonds: typeof row.diamonds === 'number' ? row.diamonds : 100,
    isArtist: Boolean(row.is_artist),
    artistId: row.artist_id || undefined,
    characterCustom: row.character_custom || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function profileToRow(u: UserProfile) {
  return {
    username: u.id,
    pw: u.pw ?? '',
    name: u.name || '',
    nickname: u.nickname || u.name || u.id,
    email: u.email || '',
    phone: u.phone || '',
    avatar: u.isArtist ? '🎨' : '🏠',
    coins: typeof u.coins === 'number' ? u.coins : 2000,
    diamonds: typeof u.diamonds === 'number' ? u.diamonds : 100,
    is_artist: Boolean(u.isArtist),
    is_guest: false,
    artist_id: u.artistId || null,
    character_custom: u.characterCustom || null,
    updated_at: new Date().toISOString(),
  };
}

function rowToArtwork(row: Record<string, any>): Artwork {
  const sc = row.sponsorship_count && typeof row.sponsorship_count === 'object'
    ? row.sponsorship_count
    : {};
  const validWall =
    row.wall === 'north' || row.wall === 'east' || row.wall === 'south' || row.wall === 'west'
      ? row.wall
      : 'north';
  return {
    id: String(row.id),
    artistId: String(row.artist_id),
    title: String(row.title ?? ''),
    year: String(row.year ?? ''),
    medium: String(row.medium ?? ''),
    dimensions: String(row.dimensions ?? ''),
    description: String(row.description ?? ''),
    imageUrl: String(row.image_url || ''),
    wall: validWall,
    wallPosition: typeof row.wall_position === 'number' ? row.wall_position : Number(row.wall_position || 0),
    widthMeter: typeof row.width_meter === 'number' ? row.width_meter : Number(row.width_meter || 1.2),
    heightMeter: typeof row.height_meter === 'number' ? row.height_meter : Number(row.height_meter || 1.5),
    sponsorshipCount: {
      postit: Number(sc.postit || 0),
      bouquet: Number(sc.bouquet || 0),
      pot: Number(sc.pot || 0),
      coffee: Number(sc.coffee || 0),
      paint: Number(sc.paint || 0),
      wreath: Number(sc.wreath || 0),
      teddy: Number(sc.teddy || 0),
      monstera: Number(sc.monstera || 0),
      guestbook: Number(sc.guestbook || 0),
    },
  };
}

function artworkToRow(aw: Artwork) {
  return {
    id: aw.id,
    artist_id: aw.artistId,
    title: aw.title ?? '',
    year: aw.year ?? '',
    medium: aw.medium ?? '',
    dimensions: aw.dimensions ?? '',
    description: aw.description ?? '',
    image_url: aw.imageUrl,
    wall: aw.wall,
    wall_position: aw.wallPosition ?? 0,
    width_meter: aw.widthMeter ?? 1.2,
    height_meter: aw.heightMeter ?? 1.5,
    sponsorship_count: aw.sponsorshipCount || { bouquet: 0, pot: 0, coffee: 0, paint: 0 },
  };
}

function rowToArtist(row: Record<string, any>, artworks: Artwork[]): Artist {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    nickname: String(row.nickname || row.name || ''),
    avatar: String(row.avatar ?? '🎨'),
    bio: String(row.bio ?? ''),
    statement: String(row.statement ?? ''),
    themeColor: String(row.theme_color || '#2b3c53'),
    buildingType: String(row.building_type || 'wooden_atelier'),
    buildingName: String(row.building_name || `${row.name || ''}의 갤러리`),
    isGrand: Boolean(row.is_grand),
    isUserRoom: Boolean(row.is_user_room),
    hideFromWorldMap: Boolean(row.hide_from_world_map),
    isCafe: Boolean(row.is_cafe),
    isPlaza: Boolean(row.is_plaza),
    coordinates: {
      x: typeof row.pos_x === 'number' ? row.pos_x : Number(row.pos_x || 50),
      y: typeof row.pos_y === 'number' ? row.pos_y : Number(row.pos_y || 50),
    },
    visitorCount: typeof row.visitor_count === 'number' ? row.visitor_count : Number(row.visitor_count || 0),
    artworks,
  };
}

function artistToRow(artist: Artist) {
  return {
    id: artist.id,
    name: artist.name,
    nickname: artist.nickname || artist.name,
    avatar: artist.avatar ?? (artist.isUserRoom ? '🏠' : '🎨'),
    bio: artist.bio ?? '',
    statement: artist.statement ?? '',
    theme_color: artist.themeColor || '#2b3c53',
    building_type: artist.buildingType || (artist.isUserRoom ? 'user_cube' : 'wooden_atelier'),
    building_name: artist.buildingName,
    is_grand: Boolean(artist.isGrand),
    is_user_room: Boolean(artist.isUserRoom),
    hide_from_world_map: Boolean(artist.hideFromWorldMap),
    is_cafe: Boolean(artist.isCafe),
    is_plaza: Boolean(artist.isPlaza),
    pos_x: artist.coordinates?.x ?? 50,
    pos_y: artist.coordinates?.y ?? 50,
    visitor_count: artist.visitorCount ?? 0,
  };
}

function formatSupabaseTime(iso?: string): string {
  if (!iso) return '방금 전';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}시간 전`;
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function rowToSponsorship(row: Record<string, any>): SponsorshipRecord {
  const validWall =
    row.wall === 'north' || row.wall === 'east' || row.wall === 'south' || row.wall === 'west'
      ? row.wall
      : 'north';
  return {
    id: String(row.id),
    artistId: String(row.artist_id),
    artworkId: String(row.artwork_id || ''),
    artworkTitle: String(row.artwork_title || ''),
    senderNickname: String(row.sender_nickname || '관람객'),
    itemType: (row.item_type || 'bouquet') as SponsorItemType,
    itemEmoji: String(row.item_emoji || '💐'),
    message: String(row.message || ''),
    wall: validWall,
    wallPos: typeof row.wall_pos === 'number' ? row.wall_pos : Number(row.wall_pos || 0),
    createdAt: formatSupabaseTime(row.created_at),
  };
}

// ================= PROFILES (AUTH / SIGNUP / REALTIME) =================
export async function fetchProfilesFromSupabase(): Promise<UserProfile[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true });
    if (error || !data) return null;
    return data.filter((r: any) => r.username).map(rowToProfile);
  } catch {
    return null;
  }
}

export async function loginProfileInSupabase(
  username: string,
  pw: string
): Promise<{ status: 'ok'; profile: UserProfile } | { status: 'invalid' } | { status: 'unavailable' }> {
  if (!supabase) return { status: 'unavailable' };
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .limit(1)
      .maybeSingle();
    if (error) return { status: 'unavailable' };
    if (!data) return { status: 'invalid' };
    if (String(data.pw ?? '') !== pw) return { status: 'invalid' };
    return { status: 'ok', profile: rowToProfile(data) };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function signupProfileInSupabase(
  profile: UserProfile
): Promise<{ status: 'ok'; profile: UserProfile } | { status: 'duplicate' } | { status: 'unavailable' }> {
  if (!supabase) return { status: 'unavailable' };
  try {
    const { data: existing, error: checkErr } = await supabase
      .from('profiles')
      .select('username')
      .eq('username', profile.id)
      .limit(1)
      .maybeSingle();
    if (checkErr) return { status: 'unavailable' };
    if (existing) return { status: 'duplicate' };

    const { data, error } = await supabase
      .from('profiles')
      .insert([profileToRow(profile)])
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') return { status: 'duplicate' };
      console.warn('Supabase profile insert error:', error.message);
      return { status: 'unavailable' };
    }
    return { status: 'ok', profile: data ? rowToProfile(data) : profile };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function upsertProfileInSupabase(profile: UserProfile): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('profiles')
      .upsert([profileToRow(profile)], { onConflict: 'username' });
    if (error) console.warn('Supabase profile upsert error:', error.message);
  } catch {}
}

export async function updateProfileInSupabase(
  username: string,
  partial: Partial<UserProfile>
): Promise<void> {
  if (!supabase || !username) return;
  try {
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (partial.pw !== undefined) patch.pw = partial.pw;
    if (partial.name !== undefined) patch.name = partial.name;
    if (partial.nickname !== undefined) patch.nickname = partial.nickname;
    if (partial.email !== undefined) patch.email = partial.email;
    if (partial.phone !== undefined) patch.phone = partial.phone;
    if (partial.coins !== undefined) patch.coins = partial.coins;
    if (partial.diamonds !== undefined) patch.diamonds = partial.diamonds;
    if (partial.isArtist !== undefined) {
      patch.is_artist = partial.isArtist;
      patch.avatar = partial.isArtist ? '🎨' : '🏠';
    }
    if (partial.artistId !== undefined) patch.artist_id = partial.artistId || null;
    if (partial.characterCustom !== undefined) patch.character_custom = partial.characterCustom;

    const { error } = await supabase.from('profiles').update(patch).eq('username', username);
    if (error) console.warn('Supabase profile update error:', error.message);
  } catch {}
}

export function subscribeProfileRealtime(
  username: string,
  onProfileChange: (profile: UserProfile) => void
): () => void {
  if (!supabase || !username || typeof window === 'undefined') return () => {};
  try {
    const channel = supabase
      .channel(`artpop-profile-${username}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `username=eq.${username}` },
        (payload) => {
          if (payload.new && typeof payload.new === 'object') {
            onProfileChange(rowToProfile(payload.new as Record<string, any>));
          }
        }
      )
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  } catch {
    return () => {};
  }
}

// ================= ARTISTS & ARTWORKS (LIVE SUPABASE SYNC) =================
let hasAttemptedInitialSeed = false;

export const getStoredArtists = (): Artist[] => {
  if (typeof window === 'undefined') return INITIAL_ARTISTS;
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ARTISTS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        if (
          parsed.some((a: Artist) => a.isUserRoom) &&
          parsed.some((a: Artist) => a.isCafe) &&
          parsed.some((a: Artist) => a.isPlaza)
        ) {
          return parsed;
        }
        const existingIds = new Set(parsed.map((a: Artist) => a.id));
        const missingDefaults = INITIAL_ARTISTS.filter((a) => !existingIds.has(a.id));
        const merged = [...parsed, ...missingDefaults];
        localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(merged));
        return merged;
      }
    }
  } catch (e) {
    console.warn('Failed to parse saved artists from localStorage', e);
  }
  return INITIAL_ARTISTS;
};

export const saveArtistsToStorage = (artists: Artist[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(artists));
  } catch (e) {
    console.error('Failed to save artists to localStorage', e);
  }
};

let inFlightArtistsFetch: Promise<Artist[]> | null = null;
let lastArtistsFetchAt = 0;
let lastArtistsFetchResult: Artist[] | null = null;
const ARTISTS_FETCH_CACHE_MS = 1500;

export async function fetchArtistsFromSupabase(force = false): Promise<Artist[]> {
  const localFallback = getStoredArtists();
  if (!supabase) return localFallback;

  const now = Date.now();
  if (!force && lastArtistsFetchResult && now - lastArtistsFetchAt < ARTISTS_FETCH_CACHE_MS) {
    return lastArtistsFetchResult;
  }
  if (inFlightArtistsFetch) {
    return inFlightArtistsFetch;
  }

  inFlightArtistsFetch = (async () => {
    try {
      const [artistsRes, artworksRes] = await Promise.all([
        supabase.from('artists').select('*').order('created_at', { ascending: true }),
        supabase.from('artworks').select('*').order('created_at', { ascending: true }),
      ]);
      if (artistsRes.error) {
        console.warn('Supabase fetch artists error:', artistsRes.error.message);
        return localFallback;
      }

      const dbArtists = artistsRes.data || [];
      const dbArtworks = (!artworksRes.error && artworksRes.data) ? artworksRes.data : [];

      // Seed initial galleries & artworks once when the Supabase artists table is empty
      if (dbArtists.length === 0 && !hasAttemptedInitialSeed) {
        hasAttemptedInitialSeed = true;
        try {
          await supabase.from('artists').upsert(INITIAL_ARTISTS.map(artistToRow), { onConflict: 'id' });
          const allInitialArtworks = INITIAL_ARTISTS.flatMap((a) => a.artworks.map(artworkToRow));
          if (allInitialArtworks.length > 0) {
            await supabase.from('artworks').upsert(allInitialArtworks, { onConflict: 'id' });
          }
          saveArtistsToStorage(INITIAL_ARTISTS);
          lastArtistsFetchResult = INITIAL_ARTISTS;
          lastArtistsFetchAt = Date.now();
          return INITIAL_ARTISTS;
        } catch {}
        return localFallback;
      }

      const artworksByArtist = new Map<string, Artwork[]>();
      dbArtworks.forEach((row: any) => {
        const aw = rowToArtwork(row);
        const list = artworksByArtist.get(aw.artistId) || [];
        list.push(aw);
        artworksByArtist.set(aw.artistId, list);
      });

      const localById = new Map<string, Artist>();
      localFallback.forEach((a) => localById.set(a.id, a));

      const mapped = dbArtists.map((row: any) => {
        const localMatch = localById.get(String(row.id));
        const base = rowToArtist(row, artworksByArtist.get(String(row.id)) || []);
        if (localMatch) {
          if (localMatch.artistField) base.artistField = localMatch.artistField;
          if (localMatch.snsLinks) base.snsLinks = localMatch.snsLinks;
          if (localMatch.portfolioUrl) base.portfolioUrl = localMatch.portfolioUrl;
        }
        return base;
      });

      // Ensure essential plaza/cafe/user rooms are present
      const existingIds = new Set(mapped.map((a) => a.id));
      const missingEssentials = INITIAL_ARTISTS.filter(
        (a) => (a.isPlaza || a.isCafe) && !existingIds.has(a.id)
      );
      const merged = [...mapped, ...missingEssentials];
      saveArtistsToStorage(merged);
      lastArtistsFetchResult = merged;
      lastArtistsFetchAt = Date.now();
      return merged;
    } catch (err) {
      console.warn('Supabase fetchArtists failed, using local cache', err);
      return localFallback;
    } finally {
      inFlightArtistsFetch = null;
    }
  })();

  return inFlightArtistsFetch;
}

export async function upsertArtistMetaToSupabase(
  artist: Artist
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const { error: artistErr } = await supabase
      .from('artists')
      .upsert([artistToRow(artist)], { onConflict: 'id' });
    if (artistErr) {
      console.warn('Supabase artist upsert error:', artistErr.message);
      return { ok: false, error: artistErr.message };
    }
    return { ok: true };
  } catch (err) {
    console.warn('Supabase upsertArtistMeta failed', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function upsertArtistToSupabase(
  artist: Artist
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const metaRes = await upsertArtistMetaToSupabase(artist);
    if (!metaRes.ok) return metaRes;

    if (Array.isArray(artist.artworks) && artist.artworks.length > 0) {
      const { error: awErr } = await supabase
        .from('artworks')
        .upsert(artist.artworks.map(artworkToRow), { onConflict: 'id' });
      if (awErr) {
        console.warn('Supabase artworks upsert error:', awErr.message);
        return { ok: false, error: awErr.message };
      }
    }
    return { ok: true };
  } catch (err) {
    console.warn('Supabase upsertArtist failed', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function upsertArtworkToSupabase(
  artwork: Artwork
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const { error } = await supabase
      .from('artworks')
      .upsert([artworkToRow(artwork)], { onConflict: 'id' });
    if (error) {
      console.warn('Supabase artwork upsert error:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.warn('Supabase upsertArtwork failed', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function deleteArtworkFromSupabase(artworkId: string): Promise<void> {
  if (!supabase || !artworkId) return;
  try {
    const { error } = await supabase.from('artworks').delete().eq('id', artworkId);
    if (error) console.warn('Supabase artwork delete error:', error.message);
  } catch {}
}

export function subscribeWorldMapRealtime(onChange: () => void): () => void {
  if (!supabase || typeof window === 'undefined') return () => {};
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const triggerDebounced = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      lastArtistsFetchAt = 0;
      onChange();
    }, 450);
  };
  try {
    const channel = supabase
      .channel('artpop-worldmap-db')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'artists' }, triggerDebounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'artworks' }, triggerDebounced)
      .subscribe();
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase?.removeChannel(channel);
    };
  } catch {
    return () => {};
  }
}

export function subscribeGalleryRealtime(
  artistId: string,
  callbacks: { onArtistOrArtworkChange: () => void; onSponsorshipChange: () => void }
): () => void {
  if (!supabase || !artistId || typeof window === 'undefined') return () => {};
  let artistTimer: ReturnType<typeof setTimeout> | null = null;
  let sponsorTimer: ReturnType<typeof setTimeout> | null = null;
  const triggerArtist = () => {
    if (artistTimer) clearTimeout(artistTimer);
    artistTimer = setTimeout(() => {
      artistTimer = null;
      lastArtistsFetchAt = 0;
      callbacks.onArtistOrArtworkChange();
    }, 450);
  };
  const triggerSponsor = () => {
    if (sponsorTimer) clearTimeout(sponsorTimer);
    sponsorTimer = setTimeout(() => {
      sponsorTimer = null;
      callbacks.onSponsorshipChange();
    }, 350);
  };
  try {
    const channel = supabase
      .channel(`artpop-gallery-db-${artistId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'artists', filter: `id=eq.${artistId}` },
        triggerArtist
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'artworks', filter: `artist_id=eq.${artistId}` },
        triggerArtist
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sponsorships', filter: `artist_id=eq.${artistId}` },
        triggerSponsor
      )
      .subscribe();
    return () => {
      if (artistTimer) clearTimeout(artistTimer);
      if (sponsorTimer) clearTimeout(sponsorTimer);
      supabase?.removeChannel(channel);
    };
  } catch {
    return () => {};
  }
}

// ================= SPONSORSHIPS & GUESTBOOK =================
export const getStoredSponsorships = (artistId: string): SponsorshipRecord[] => {
  if (typeof window === 'undefined') return INITIAL_SPONSORSHIPS[artistId] || [];
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.SPONSORSHIPS);
    if (saved) {
      const parsed = JSON.parse(saved);
      return parsed[artistId] || INITIAL_SPONSORSHIPS[artistId] || [];
    }
  } catch (e) {
    console.warn('Failed to parse saved sponsorships', e);
  }
  return INITIAL_SPONSORSHIPS[artistId] || [];
};

export async function fetchSponsorshipsFromSupabase(artistId: string): Promise<SponsorshipRecord[]> {
  const localFallback = getStoredSponsorships(artistId);
  if (!supabase || !artistId) return localFallback;
  try {
    const { data, error } = await supabase
      .from('sponsorships')
      .select('*')
      .eq('artist_id', artistId)
      .order('created_at', { ascending: false });
    if (error || !data) return localFallback;
    const records = data.map(rowToSponsorship);
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEYS.SPONSORSHIPS);
        const all = saved ? JSON.parse(saved) : { ...INITIAL_SPONSORSHIPS };
        all[artistId] = records;
        localStorage.setItem(STORAGE_KEYS.SPONSORSHIPS, JSON.stringify(all));
      } catch {}
    }
    return records;
  } catch {
    return localFallback;
  }
}

export const addSponsorshipRecord = async (
  artistId: string,
  artworkId: string,
  artworkTitle: string,
  senderNickname: string,
  itemType: SponsorItemType,
  itemEmoji: string,
  message: string,
  wall: 'north' | 'east' | 'south' | 'west' = 'north',
  wallPos: number = 0
): Promise<SponsorshipRecord> => {
  const newRecord: SponsorshipRecord = {
    id: `sp-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
    artistId,
    artworkId,
    artworkTitle,
    senderNickname,
    itemType,
    itemEmoji,
    message: message || '작가님의 멋진 창작을 온 마음으로 응원합니다!',
    wall,
    wallPos,
    createdAt: '방금 전',
  };

  // Update LocalStorage & compute updated artwork sponsorship counts
  let updatedArtworkCountObj: Artwork['sponsorshipCount'] | null = null;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SPONSORSHIPS);
      const allSponsorships = saved ? JSON.parse(saved) : { ...INITIAL_SPONSORSHIPS };
      if (!allSponsorships[artistId]) {
        allSponsorships[artistId] = [];
      }
      allSponsorships[artistId] = [newRecord, ...allSponsorships[artistId]];
      localStorage.setItem(STORAGE_KEYS.SPONSORSHIPS, JSON.stringify(allSponsorships));

      const artists = getStoredArtists();
      const updatedArtists = artists.map((art) => {
        if (art.id === artistId) {
          const updatedArtworks = art.artworks.map((aw) => {
            if (aw.id === artworkId) {
              const nextCounts = {
                ...aw.sponsorshipCount,
                [itemType]: (aw.sponsorshipCount[itemType] || 0) + 1,
              };
              updatedArtworkCountObj = nextCounts;
              return {
                ...aw,
                sponsorshipCount: nextCounts,
              };
            }
            return aw;
          });
          return { ...art, artworks: updatedArtworks };
        }
        return art;
      });
      saveArtistsToStorage(updatedArtists);
    } catch (e) {
      console.error('LocalStorage update error:', e);
    }
  }

  // Persist to Supabase DB (sponsorships + artwork sponsorship_count)
  if (supabase) {
    try {
      const { error } = await supabase.from('sponsorships').insert([
        {
          id: newRecord.id,
          artist_id: artistId,
          artwork_id: artworkId || null,
          artwork_title: artworkTitle || '',
          sender_nickname: senderNickname,
          item_type: itemType,
          item_emoji: itemEmoji,
          message: newRecord.message,
          wall,
          wall_pos: wallPos,
        },
      ]);
      if (error) console.warn('Supabase sponsorship insert error:', error.message);

      if (updatedArtworkCountObj && artworkId && artworkId !== 'guestbook-note' && !artworkId.endsWith('-room')) {
        const { error: cntErr } = await supabase
          .from('artworks')
          .update({ sponsorship_count: updatedArtworkCountObj })
          .eq('id', artworkId);
        if (cntErr) console.warn('Supabase artwork sponsorship_count update error:', cntErr.message);
      }
    } catch (err) {
      console.warn('Supabase request failed, local cache preserved', err);
    }
  }

  return newRecord;
};

// Increment visitor count once per session per gallery (prevents Realtime update storms on re-render)
const visitedGalleriesInSession = new Set<string>();

export const incrementVisitorCount = (artistId: string) => {
  if (typeof window === 'undefined' || !artistId) return;
  if (visitedGalleriesInSession.has(artistId)) return;
  visitedGalleriesInSession.add(artistId);
  let nextCount: number | null = null;
  const artists = getStoredArtists();
  const updated = artists.map((art) => {
    if (art.id === artistId) {
      nextCount = (art.visitorCount || 0) + 1;
      return { ...art, visitorCount: nextCount };
    }
    return art;
  });
  saveArtistsToStorage(updated);

  if (supabase && nextCount !== null) {
    supabase
      .from('artists')
      .update({ visitor_count: nextCount })
      .eq('id', artistId)
      .then(({ error }) => {
        if (error) console.warn('Supabase visitor_count update error:', error.message);
      });
  }
};
