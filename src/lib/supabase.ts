import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import { Artist, Artwork, CharacterCustom, CubeDecorConfig, SponsorshipRecord, SponsorItemType, UserProfile } from '@/types';
import { INITIAL_ARTISTS, INITIAL_SPONSORSHIPS } from './mockData';
import { normalizeCubeDecor } from './cubeDecorCatalog';
import { normalizeCharacterWardrobe } from './wardrobeShop';
import { normalizeSeoulPlotCode } from './seoulCollision';
import { preloadArtworkImages } from './artworkImageCache';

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
  ? createClient(rawSupabaseUrl, rawSupabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 25,
        },
      },
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);

// ================= REALTIME POSITION SYNC (65ms ~15Hz Broadcast + Presence + Parabolic Jump & 60fps Snapshot Interpolation) =================
export interface RealtimePeerPositionPayload {
  peerId: string;
  userId?: string;
  nickname: string;
  roomId: string; // 'worldmap' or `gallery:${artistId}`
  x: number;
  y: number;
  z: number;
  vx?: number;
  vz?: number;
  jy?: number; // Jump elevation above ground (>= 0)
  vy?: number; // Vertical jump velocity
  air?: boolean; // Airborne / jumping state
  jseq?: number; // Monotonic jump takeoff counter
  angle: number;
  isMoving: boolean;
  seq?: number;
  sentAt?: number;
  fromPresence?: boolean;
  characterCustom?: CharacterCustom;
  updatedAt: number;
}

export interface PeerMotionSnapshot {
  t: number; // Receiver performance.now() timeline (ms, sender-clock aligned)
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  jy: number;
  vy: number;
  air: boolean;
  angle: number;
  isMoving: boolean;
}

export interface PeerMotionState {
  snapshots: PeerMotionSnapshot[];
  lastSentAt: number;
  clockOffsetMs: number;
  hasClockOffset: boolean;
  avgIntervalMs: number;
  jitterMs: number;
  interpDelayMs: number;
  lastSeq: number;
  curX: number;
  curY: number;
  curZ: number;
  curJy: number;
  curAirborne: boolean;
  curAngle: number;
  isMoving: boolean;
  visualSpeed: number;
}

const PEER_MIN_INTERP_DELAY_MS = 68;
const PEER_MAX_INTERP_DELAY_MS = 140;
const PEER_MAX_EXTRAP_SEC = 0.14; // Gentle short damped coasting without corner/stop rubberbanding
const PEER_EXTRAP_TAU_SEC = 0.08;
const PEER_JUMP_GRAVITY = 11.0;
const PEER_MAX_SNAPSHOTS = 14;

function normalizeAngleRad(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

let realtimeChannelSeq = 0;

function nextUniqueChannelName(baseName: string): string {
  realtimeChannelSeq = (realtimeChannelSeq + 1) % 1000000;
  return `${baseName}-${realtimeChannelSeq}`;
}

function isRealtimeChannelHealthy(ch: RealtimeChannel | null): boolean {
  if (!ch || !supabase) return false;
  const chState = String((ch as unknown as { state?: string }).state || '');
  if (chState !== 'joined') return false;
  try {
    const rt = (supabase as unknown as { realtime?: { isConnected?: () => boolean } }).realtime;
    if (rt && typeof rt.isConnected === 'function' && !rt.isConnected()) return false;
  } catch {}
  return true;
}

function ensureRealtimeSocketConnected(): void {
  if (!supabase) return;
  try {
    const rt = (supabase as unknown as { realtime?: { isConnected?: () => boolean; connect?: () => void } }).realtime;
    if (rt && typeof rt.isConnected === 'function' && !rt.isConnected() && typeof rt.connect === 'function') {
      rt.connect();
    }
  } catch {}
}

async function removeStaleChannelsByNameAsync(channelName: string): Promise<void> {
  if (!supabase) return;
  try {
    const expectedTopic = `realtime:${channelName}`;
    const existing = supabase.getChannels();
    const removals: Promise<any>[] = [];
    for (let i = 0; i < existing.length; i++) {
      const ch = existing[i];
      if (ch && (ch.topic === expectedTopic || ch.topic === channelName)) {
        removals.push(supabase.removeChannel(ch).catch(() => {}));
      }
    }
    if (removals.length > 0) {
      await Promise.allSettled(removals);
    }
  } catch {}
}

export function createPeerMotionState(
  x: number,
  y: number,
  z: number,
  angle: number,
  isMoving: boolean,
  nowPerf: number,
  sentAt?: number,
  seq?: number,
  vx = 0,
  vz = 0,
  jy = 0,
  vy = 0,
  air = false
): PeerMotionState {
  const hasSentAt = typeof sentAt === 'number' && Number.isFinite(sentAt);
  const safeAngle = Number.isFinite(angle) ? normalizeAngleRad(angle) : 0;
  const safeJy = typeof jy === 'number' && Number.isFinite(jy) ? Math.max(0, jy) : 0;
  const safeVy = typeof vy === 'number' && Number.isFinite(vy) ? vy : 0;
  const safeAir = Boolean(air || safeJy > 0.015);
  return {
    snapshots: [
      {
        t: nowPerf,
        x,
        y,
        z,
        vx: Number.isFinite(vx) ? vx : 0,
        vz: Number.isFinite(vz) ? vz : 0,
        jy: safeJy,
        vy: safeVy,
        air: safeAir,
        angle: safeAngle,
        isMoving,
      },
    ],
    lastSentAt: hasSentAt ? (sentAt as number) : 0,
    clockOffsetMs: hasSentAt ? nowPerf - (sentAt as number) : 0,
    hasClockOffset: hasSentAt,
    avgIntervalMs: 68,
    jitterMs: 6,
    interpDelayMs: 82,
    lastSeq: typeof seq === 'number' ? seq : 0,
    curX: x,
    curY: y,
    curZ: z,
    curJy: safeJy,
    curAirborne: safeAir,
    curAngle: safeAngle,
    isMoving,
    visualSpeed: 0,
  };
}

export function pushPeerMotionSnapshot(
  state: PeerMotionState,
  payload: RealtimePeerPositionPayload,
  defaultY: number,
  nowPerf: number
): void {
  // Drop out-of-order packets
  if (typeof payload.seq === 'number' && state.lastSeq > 0 && payload.seq <= state.lastSeq) {
    return;
  }
  if (typeof payload.seq === 'number') {
    state.lastSeq = payload.seq;
  }

  const px = payload.x;
  const py = Number.isFinite(payload.y) ? payload.y : defaultY;
  const pz = payload.z;
  const pAngle = Number.isFinite(payload.angle) ? normalizeAngleRad(payload.angle) : state.curAngle;
  const pJy = typeof payload.jy === 'number' && Number.isFinite(payload.jy) ? Math.max(0, payload.jy) : 0;
  const pVy = typeof payload.vy === 'number' && Number.isFinite(payload.vy) ? payload.vy : 0;
  const pAir = Boolean(payload.air || pJy > 0.015 || pVy > 0.15);

  const prevSnap = state.snapshots.length > 0 ? state.snapshots[state.snapshots.length - 1] : null;
  let rawSentDelta = 0;
  let snapTime = nowPerf;
  if (typeof payload.sentAt === 'number' && Number.isFinite(payload.sentAt)) {
    const sampleOffset = nowPerf - payload.sentAt;
    if (!state.hasClockOffset || Math.abs(sampleOffset - state.clockOffsetMs) > 600) {
      state.clockOffsetMs = sampleOffset;
      state.hasClockOffset = true;
    } else {
      // Asymmetric min-latency EWMA: tracks baseline latency quickly, resists burst spikes
      const gain = sampleOffset < state.clockOffsetMs ? 0.25 : 0.06;
      state.clockOffsetMs += (sampleOffset - state.clockOffsetMs) * gain;
    }

    if (state.lastSentAt > 0 && payload.sentAt > state.lastSentAt) {
      rawSentDelta = payload.sentAt - state.lastSentAt;
      if (rawSentDelta >= 20 && rawSentDelta <= 320) {
        const arrivalDelta = prevSnap ? nowPerf - prevSnap.t : rawSentDelta;
        const packetJitter = Math.min(55, Math.abs(arrivalDelta - rawSentDelta));
        state.jitterMs += (packetJitter - state.jitterMs) * 0.14;
        if (rawSentDelta >= 45) {
          state.avgIntervalMs += (rawSentDelta - state.avgIntervalMs) * 0.15;
        }
      }
    }
    state.lastSentAt = payload.sentAt;

    // Sender-clock aligned timestamp preserves true 65ms cadence even when Wi-Fi/TCP bursts coalesce packets
    snapTime = payload.sentAt + state.clockOffsetMs;
    snapTime = Math.max(nowPerf - 115, Math.min(nowPerf + 24, snapTime));
  }

  if (prevSnap && snapTime < prevSnap.t + 8) {
    snapTime = prevSnap.t + 8;
  }

  // Keep Lerp buffer tight and responsive (68ms ~ 140ms)
  const targetDelay = Math.max(
    PEER_MIN_INTERP_DELAY_MS,
    Math.min(PEER_MAX_INTERP_DELAY_MS, state.avgIntervalMs * 1.12 + state.jitterMs * 1.1 + 8)
  );
  state.interpDelayMs += (targetDelay - state.interpDelayMs) * 0.14;

  let vx = typeof payload.vx === 'number' && Number.isFinite(payload.vx) ? payload.vx : 0;
  let vz = typeof payload.vz === 'number' && Number.isFinite(payload.vz) ? payload.vz : 0;
  if ((typeof payload.vx !== 'number' || typeof payload.vz !== 'number') && prevSnap) {
    const dtSec = Math.max(0.016, (snapTime - prevSnap.t) / 1000);
    vx = Math.max(-4.2, Math.min(4.2, (px - prevSnap.x) / dtSec));
    vz = Math.max(-4.2, Math.min(4.2, (pz - prevSnap.z) / dtSec));
  }

  const snap: PeerMotionSnapshot = {
    t: snapTime,
    x: px,
    y: py,
    z: pz,
    vx,
    vz,
    jy: pJy,
    vy: pVy,
    air: pAir,
    angle: pAngle,
    isMoving: Boolean(payload.isMoving),
  };

  // Teleport guard (e.g. spawn/reset jump > 8m)
  if (Math.hypot(px - state.curX, pz - state.curZ) > 8.0) {
    state.curX = px;
    state.curY = py;
    state.curZ = pz;
    state.curJy = pJy;
    state.curAirborne = pAir;
    state.curAngle = pAngle;
    state.snapshots = [snap];
    state.isMoving = snap.isMoving;
    return;
  }

  // When resuming from an idle ground stop (walk start OR standing jump), drop stale idle snapshots and anchor
  // cleanly behind renderTime (= nowPerf - interpDelayMs) so there is zero start-of-walk freeze and zero standing-jump teleport!
  const wasIdleOnGround = prevSnap && !prevSnap.isMoving && !prevSnap.air && prevSnap.jy <= 0.005;
  const becameActive = snap.isMoving || snap.air || snap.jy > 0.005;
  if (wasIdleOnGround && becameActive && snapTime - prevSnap.t > 150) {
    const anchorBack = Math.max(state.interpDelayMs + 8, state.avgIntervalMs, 75);
    state.snapshots = [
      {
        t: snapTime - anchorBack,
        x: state.curX,
        y: state.curY,
        z: state.curZ,
        vx: 0,
        vz: 0,
        jy: state.curJy,
        vy: 0,
        air: false,
        angle: state.curAngle,
        isMoving: false,
      },
      snap,
    ];
    return;
  }

  state.snapshots.push(snap);
  if (state.snapshots.length > PEER_MAX_SNAPSHOTS) {
    state.snapshots.splice(0, state.snapshots.length - PEER_MAX_SNAPSHOTS);
  }
}

export function stepPeerMotionState(state: PeerMotionState, nowPerf: number, dt: number): void {
  const snaps = state.snapshots;
  if (snaps.length === 0) return;

  const renderTime = nowPerf - state.interpDelayMs;
  while (snaps.length > 2 && snaps[1].t <= renderTime) {
    snaps.shift();
  }

  let tx = state.curX;
  let ty = state.curY;
  let tz = state.curZ;
  let tJy = state.curJy;
  let tAir = state.curAirborne;
  let tAngle = state.curAngle;
  let movingFlag = false;

  if (snaps.length >= 2 && renderTime >= snaps[0].t && renderTime <= snaps[1].t) {
    const s0 = snaps[0];
    const s1 = snaps[1];
    const span = Math.max(1, s1.t - s0.t);
    const spanSec = span / 1000;
    const u = Math.max(0, Math.min(1, (renderTime - s0.t) / span));
    tx = s0.x + (s1.x - s0.x) * u;
    ty = s0.y + (s1.y - s0.y) * u;
    tz = s0.z + (s1.z - s0.z) * u;

    // Parabolic gravity-aware interpolation for jumps (preserves true 0.656m apex without linear chord slicing!)
    if (s0.air || s1.air || s0.jy > 0.005 || s1.jy > 0.005) {
      const tSec = u * spanSec;
      const remSec = spanSec - tSec;
      const pFwd = s0.jy + s0.vy * tSec - 0.5 * PEER_JUMP_GRAVITY * tSec * tSec;
      const pBwd = s1.jy - s1.vy * remSec - 0.5 * PEER_JUMP_GRAVITY * remSec * remSec;
      tJy = Math.max(0, pFwd * (1 - u) + pBwd * u);
      tAir = tJy > 0.025 || (s0.air && s1.air);
    } else {
      tJy = 0;
      tAir = false;
    }

    const aDiff = normalizeAngleRad(s1.angle - s0.angle);
    tAngle = normalizeAngleRad(s0.angle + aDiff * u);
    const segSpeed = Math.hypot(s1.x - s0.x, s1.z - s0.z) / Math.max(0.001, spanSec);
    movingFlag = s1.isMoving || segSpeed > 0.16;
  } else {
    const last = snaps[snaps.length - 1];
    if (renderTime > last.t) {
      const overSec = (renderTime - last.t) / 1000;
      const extrapSec = Math.min(PEER_MAX_EXTRAP_SEC, overSec);
      if (last.isMoving && (last.vx !== 0 || last.vz !== 0)) {
        const effSec = PEER_EXTRAP_TAU_SEC * (1 - Math.exp(-extrapSec / PEER_EXTRAP_TAU_SEC));
        tx = last.x + last.vx * effSec;
        tz = last.z + last.vz * effSec;
      } else {
        tx = last.x;
        tz = last.z;
      }
      ty = last.y;
      // Kinematic gravity extrapolation during network jitter (zero mid-air freezing!)
      if (last.air || last.jy > 0.005 || last.vy > 0.05) {
        tJy = Math.max(0, last.jy + last.vy * extrapSec - 0.5 * PEER_JUMP_GRAVITY * extrapSec * extrapSec);
        tAir = tJy > 0.025;
      } else {
        tJy = 0;
        tAir = false;
      }
      tAngle = last.angle;
      movingFlag = last.isMoving && overSec < PEER_MAX_EXTRAP_SEC;
    } else {
      const first = snaps[0];
      tx = first.x;
      ty = first.y;
      tz = first.z;
      tJy = first.jy;
      tAir = first.air || first.jy > 0.025;
      tAngle = first.angle;
      movingFlag = first.isMoving;
    }
  }

  const prevX = state.curX;
  const prevZ = state.curZ;
  // Crisp frame-rate-independent tracking without sluggish double-damping
  const posAlpha = 1 - Math.exp(-dt * 28);
  const yAlpha = 1 - Math.exp(-dt * 26);
  const jyAlpha = 1 - Math.exp(-dt * 44);
  state.curX += (tx - state.curX) * posAlpha;
  state.curY += (ty - state.curY) * yAlpha;
  state.curZ += (tz - state.curZ) * posAlpha;
  state.curJy += (tJy - state.curJy) * jyAlpha;
  if (!tAir && state.curJy < 0.004) state.curJy = 0;
  state.curAirborne = tAir || state.curJy > 0.03;

  const curADiff = normalizeAngleRad(tAngle - state.curAngle);
  state.curAngle = normalizeAngleRad(state.curAngle + curADiff * (1 - Math.exp(-dt * 20)));

  const instSpeed = dt > 0.0001 ? Math.hypot(state.curX - prevX, state.curZ - prevZ) / dt : 0;
  state.visualSpeed += (instSpeed - state.visualSpeed) * Math.min(1, dt * 16);
  const distToTarget = Math.hypot(tx - state.curX, tz - state.curZ);
  // Prevent post-stop moonwalking once peer settles near target
  state.isMoving = movingFlag || (state.visualSpeed > 0.24 && distToTarget > 0.025);
}

export interface RealtimePositionController {
  /** Adaptive Broadcast throttle (65~95ms) with immediate jump takeoff/landing & exact sample timestamps */
  sendPositionThrottled: (pos: {
    x: number;
    y: number;
    z: number;
    vx?: number;
    vz?: number;
    jy?: number;
    vy?: number;
    air?: boolean;
    jseq?: number;
    angle: number;
    isMoving: boolean;
  }) => void;
  /** Immediate chat bubble broadcast */
  sendChatBubble: (text: string) => void;
  /** Immediate sponsorship broadcast to all peers currently in the same cube */
  sendSponsorEvent: (record: SponsorshipRecord) => void;
  /** Immediate sponsorship/guestbook deletion broadcast to peers in the same cube */
  sendSponsorDeleteEvent: (recordId: string, artistId: string) => void;
  /** Immediate artwork create/update/delete broadcast to peers in the same cube */
  sendArtworkChangeEvent: (artistId: string, action?: 'upsert' | 'delete', artworkId?: string) => void;
  /** Update live nickname in Presence & broadcast immediately without reconnecting */
  updateNickname: (nextNickname: string) => void;
  /** Whether this peer is currently confirmed online in Supabase Realtime Presence */
  isPeerPresent: (peerId: string) => boolean;
  /** Immediately broadcast leave & untrack presence (called on logout / unload) */
  leaveNow: () => void;
  /** Unsubscribe and clean up channels */
  dispose: () => void;
}

const POSITION_BASE_THROTTLE_MS = 65; // ~15.4Hz (50~100ms band; never degrades to sluggish 240ms)
const JOIN_REPLY_DEBOUNCE_MS = 220; // Coalesce simultaneous logins into a single welcome broadcast
const LEAVE_FLUSH_TIMEOUT_MS = 80;
const RECONNECT_RETRY_MS = 1800;
const AUTH_SYNC_CHANNEL_NAME = 'artpop-auth-sync';

// Prevent overlapping / duplicate channel subscriptions on the same roomId within a single browser tab
const pendingRoomTeardown = new Map<string, Promise<void>>();
const activeRoomControllers = new Map<string, () => void>();
const activeRoomSponsorSenders = new Map<string, (record: SponsorshipRecord) => void>();
const activeRoomSponsorDeleteSenders = new Map<string, (recordId: string, artistId: string) => void>();
const activeRoomArtworkChangeSenders = new Map<
  string,
  (artistId: string, action?: 'upsert' | 'delete', artworkId?: string) => void
>();

export function resolveSponsorshipItemType(rawType?: unknown, rawEmoji?: unknown): SponsorItemType {
  const normType = String(rawType || 'bouquet').trim().toLowerCase();
  const emoji = String(rawEmoji || '').trim();
  // Legacy DB CHECK constraints without 'teddy'/'monstera' store compatible item_type='pot' + unique emoji ('🧸'/'🌿')
  if (normType === 'teddy' || emoji === '🧸') return 'teddy';
  if (normType === 'monstera' || emoji === '🌿') return 'monstera';
  return (normType || 'bouquet') as SponsorItemType;
}

export function getCanonicalSponsorEmoji(itemType?: unknown, fallbackEmoji?: unknown): string {
  const normType = String(itemType || '').trim().toLowerCase();
  if (normType === 'teddy') return '🧸';
  if (normType === 'monstera') return '🌿';
  if (normType === 'postit') return '📝';
  if (normType === 'coffee') return '☕';
  if (normType === 'bouquet') return '💐';
  if (normType === 'pot') return '🪴';
  if (normType === 'paint') return '🎨';
  if (normType === 'wreath') return '🏵️';
  if (normType === 'guestbook') return '💌';
  const cleanFb = String(fallbackEmoji || '').trim();
  return cleanFb || '💐';
}

function normalizeBroadcastSponsorRecord(raw: any, fallbackArtistId?: string): SponsorshipRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  if (!id) return null;
  const rawAid = String(raw.artistId || raw.artist_id || fallbackArtistId || '').trim();
  const resolvedAid = rawAid ? normalizeArtistUuid(rawAid) : '';
  if (!resolvedAid) return null;
  const rawEmoji = raw.itemEmoji || raw.item_emoji;
  const itemType = resolveSponsorshipItemType(raw.itemType || raw.item_type || raw.type, rawEmoji);
  const createdAtIso =
    typeof raw.createdAtIso === 'string' && raw.createdAtIso
      ? raw.createdAtIso
      : typeof raw.created_at === 'string' && raw.created_at
      ? raw.created_at
      : new Date().toISOString();
  const parsedMs = Number(raw.createdAtMs);
  const createdAtMs = Number.isFinite(parsedMs) ? parsedMs : Date.parse(createdAtIso) || Date.now();
  const rawWall = String(raw.wall || 'north').toLowerCase();
  const safeWall: 'north' | 'east' | 'south' | 'west' =
    rawWall === 'east' || rawWall === 'south' || rawWall === 'west' ? rawWall : 'north';
  const rawPos = Number(raw.wallPos ?? raw.wall_pos ?? 0);
  const safeWallPos = Number.isFinite(rawPos) ? rawPos : 0;
  return {
    id,
    artistId: resolvedAid,
    artworkId: String(raw.artworkId || raw.artwork_id || ''),
    artworkTitle: String(raw.artworkTitle || raw.artwork_title || ''),
    senderNickname: String(raw.senderNickname || raw.sender_nickname || raw.sender || '관람객'),
    itemType,
    itemEmoji: getCanonicalSponsorEmoji(itemType, rawEmoji),
    message: String(raw.message || ''),
    wall: safeWall,
    wallPos: safeWallPos,
    createdAt: formatSupabaseTime(createdAtIso),
    createdAtIso,
    createdAtMs,
  };
}

export function broadcastArtworkChangeToRoom(
  artistId: string,
  action: 'upsert' | 'delete' = 'upsert',
  artworkId = ''
): void {
  if (typeof window === 'undefined' || !artistId) return;
  const resolvedAid = normalizeArtistUuid(artistId);
  const roomId = `gallery:${resolvedAid}`;
  const sender = activeRoomArtworkChangeSenders.get(roomId);
  if (sender) {
    sender(resolvedAid, action, artworkId);
    return;
  }
  if ('BroadcastChannel' in window) {
    try {
      const tmpBc = new BroadcastChannel(`artpop-pos-${roomId}`);
      tmpBc.postMessage({ type: 'artwork_change', peerId: 'direct', artistId: resolvedAid, action, artworkId });
      tmpBc.close();
    } catch {}
  }
}

export function broadcastSponsorshipToRoom(artistId: string, record: SponsorshipRecord): void {
  if (typeof window === 'undefined' || !artistId || !record) return;
  const resolvedAid = normalizeArtistUuid(artistId);
  const roomId = `gallery:${resolvedAid}`;
  const sender = activeRoomSponsorSenders.get(roomId);
  if (sender) {
    sender(record);
    return;
  }
  // Fallback when user sponsors outside an active room controller: notify same-browser tabs at minimum
  if ('BroadcastChannel' in window) {
    try {
      const tmpBc = new BroadcastChannel(`artpop-pos-${roomId}`);
      tmpBc.postMessage({ type: 'sponsor', peerId: 'direct', record });
      tmpBc.close();
    } catch {}
  }
}

export function broadcastSponsorshipDeleteToRoom(artistId: string, recordId: string): void {
  if (typeof window === 'undefined' || !artistId || !recordId) return;
  const resolvedAid = normalizeArtistUuid(artistId);
  const roomId = `gallery:${resolvedAid}`;
  const sender = activeRoomSponsorDeleteSenders.get(roomId);
  if (sender) {
    sender(recordId, resolvedAid);
    return;
  }
  if ('BroadcastChannel' in window) {
    try {
      const tmpBc = new BroadcastChannel(`artpop-pos-${roomId}`);
      tmpBc.postMessage({ type: 'sponsor_delete', peerId: 'direct', recordId, artistId: resolvedAid });
      tmpBc.close();
    } catch {}
  }
}

export function createRealtimePositionSync(options: {
  roomId: string;
  peerId: string;
  userId?: string;
  nickname: string;
  characterCustom?: CharacterCustom;
  initialPos?: { x: number; y: number; z: number; angle: number; isMoving?: boolean };
  onPeerPosition: (payload: RealtimePeerPositionPayload) => void;
  onPeerChat?: (peerId: string, text: string, nickname?: string) => void;
  onPeerSponsor?: (record: SponsorshipRecord) => void;
  onPeerSponsorDelete?: (recordId: string, artistId: string) => void;
  onPeerArtworkChange?: (artistId: string, action?: string, artworkId?: string) => void;
  onPeerLeave?: (peerId: string, userId?: string) => void;
}): RealtimePositionController {
  const { roomId, peerId, userId, characterCustom, initialPos, onPeerPosition, onPeerChat, onPeerSponsor, onPeerSponsorDelete, onPeerArtworkChange, onPeerLeave } = options;

  // Synchronously dispose any stale controller on the same roomId so channels never stack on rapid navigation/remount
  const prevControllerDispose = activeRoomControllers.get(roomId);
  if (prevControllerDispose) {
    activeRoomControllers.delete(roomId);
    try {
      prevControllerDispose();
    } catch {}
  }

  let currentNickname = options.nickname || '관람객';

  let disposed = false;
  let leaveSent = false;
  let softLeftForPageHide = false;
  let isSubscribed = false;
  let seqCounter = 0;
  let lastSentTime = 0;
  let lastSentX = initialPos && Number.isFinite(initialPos.x) ? initialPos.x : Number.NaN;
  let lastSentY = initialPos && Number.isFinite(initialPos.y) ? initialPos.y : Number.NaN;
  let lastSentZ = initialPos && Number.isFinite(initialPos.z) ? initialPos.z : Number.NaN;
  let lastSentVx = 0;
  let lastSentVz = 0;
  let lastSentAngle = initialPos && Number.isFinite(initialPos.angle) ? normalizeAngleRad(initialPos.angle) : Number.NaN;
  let lastSentMoving = Boolean(initialPos?.isMoving);
  let lastSentJy = 0;
  let lastSentAir = false;
  let lastSentJseq = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let joinReplyTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let latestPendingPos: {
    x: number;
    y: number;
    z: number;
    vx?: number;
    vz?: number;
    jy?: number;
    vy?: number;
    air?: boolean;
    jseq?: number;
    angle: number;
    isMoving: boolean;
    sampledAt: number;
  } | null = null;

  let sbChannel: RealtimeChannel | null = null;
  let bcChannel: BroadcastChannel | null = null;
  let authBcChannel: BroadcastChannel | null = null;
  const activePresencePeers = new Set<string>();

  // Smooth 65~95ms (10.5~15.4Hz) volatile Broadcast throttle (never writes to DB, never drops below 10Hz)
  const getAdaptiveThrottleMs = (): number => {
    const occupancy = activePresencePeers.size + 1;
    if (occupancy <= 4) return POSITION_BASE_THROTTLE_MS; // 65ms (~15.4Hz)
    if (occupancy <= 8) return 80; // ~12.5Hz
    return 95; // ~10.5Hz
  };

  const buildPayloadFromCoords = (
    pos: {
      x: number;
      y: number;
      z: number;
      vx?: number;
      vz?: number;
      jy?: number;
      vy?: number;
      air?: boolean;
      jseq?: number;
      angle: number;
      isMoving: boolean;
    },
    opts?: { includeMeta?: boolean; sampledAt?: number }
  ): RealtimePeerPositionPayload => {
    seqCounter += 1;
    // Strip heavy characterCustom from routine movement packets (~70% smaller payloads); send ONLY on initial/join/hello meta packets
    const includeMeta = Boolean(opts?.includeMeta || seqCounter === 1);
    const normAng = Number.isFinite(pos.angle) ? normalizeAngleRad(pos.angle) : 0;
    const safeJy = typeof pos.jy === 'number' && Number.isFinite(pos.jy) ? Math.max(0, pos.jy) : 0;
    const safeVy = typeof pos.vy === 'number' && Number.isFinite(pos.vy) ? pos.vy : 0;
    const safeAir = Boolean(pos.air || safeJy > 0.015);
    const payload: RealtimePeerPositionPayload = {
      peerId,
      userId: userId || undefined,
      nickname: currentNickname,
      roomId,
      x: Number(pos.x.toFixed(3)),
      y: Number(pos.y.toFixed(3)),
      z: Number(pos.z.toFixed(3)),
      vx: Number((pos.vx ?? 0).toFixed(2)),
      vz: Number((pos.vz ?? 0).toFixed(2)),
      jy: Number(safeJy.toFixed(3)),
      vy: Number(safeVy.toFixed(2)),
      air: safeAir,
      jseq: typeof pos.jseq === 'number' ? pos.jseq : lastSentJseq,
      angle: Number(normAng.toFixed(3)),
      isMoving: pos.isMoving,
      seq: seqCounter,
      sentAt: Math.round(opts?.sampledAt ?? performance.now()),
      updatedAt: Date.now(),
    };
    if (includeMeta && characterCustom) {
      payload.characterCustom = characterCustom;
    }
    return payload;
  };

  const buildCurrentPresenceState = () => ({
    peerId,
    userId: userId || '',
    nickname: currentNickname,
    roomId,
    x: Number((Number.isFinite(lastSentX) ? lastSentX : 0).toFixed(3)),
    y: Number((Number.isFinite(lastSentY) ? lastSentY : 0).toFixed(3)),
    z: Number((Number.isFinite(lastSentZ) ? lastSentZ : 0).toFixed(3)),
    angle: Number((Number.isFinite(lastSentAngle) ? lastSentAngle : 0).toFixed(3)),
    isMoving: false,
    characterCustom: characterCustom || null,
    updatedAt: Date.now(),
  });

  // Track presence ONLY once per channel subscription (never on stop-walk or 10s idle -> prevents ClientPresenceRateLimitReached & peer rig rebuild storms!)
  const trackCurrentPresence = (ch: RealtimeChannel | null) => {
    if (!ch || !isSubscribed || disposed || leaveSent) return;
    ch.track(buildCurrentPresenceState()).catch(() => {});
  };

  const applyPresenceRecord = (key: string, rec: Record<string, unknown>) => {
    const pId = String(rec?.peerId || key || '');
    if (!pId || pId === peerId) return null;
    const uId = rec?.userId ? String(rec.userId) : undefined;
    if (userId && ((uId && uId === userId) || pId.startsWith(`${userId}-peer-`))) return null;
    const px = Number(rec?.x);
    const py = Number(rec?.y);
    const pz = Number(rec?.z);
    const pAngle = Number(rec?.angle);
    if (Number.isFinite(px) && Number.isFinite(pz)) {
      onPeerPosition({
        peerId: pId,
        userId: uId,
        nickname: String(rec?.nickname || '관람객'),
        roomId,
        x: px,
        y: Number.isFinite(py) ? py : 0,
        z: pz,
        vx: 0,
        vz: 0,
        angle: Number.isFinite(pAngle) ? pAngle : 0,
        isMoving: false,
        fromPresence: true,
        characterCustom: (rec?.characterCustom as CharacterCustom | undefined) || undefined,
        updatedAt: Number(rec?.updatedAt) || Date.now(),
      });
    }
    return pId;
  };

  const syncPeersFromPresenceState = (ch: RealtimeChannel | null) => {
    if (!ch || disposed) return;
    try {
      const state = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
      const nextPresent = new Set<string>();
      Object.entries(state || {}).forEach(([key, metas]) => {
        const list = Array.isArray(metas) ? metas : [];
        const latest = list[list.length - 1];
        if (!latest) return;
        const pId = applyPresenceRecord(key, latest);
        if (pId) nextPresent.add(pId);
      });
      activePresencePeers.forEach((prevPeerId) => {
        if (!nextPresent.has(prevPeerId) && onPeerLeave) {
          onPeerLeave(prevPeerId);
        }
      });
      activePresencePeers.clear();
      nextPresent.forEach((id) => activePresencePeers.add(id));
    } catch {}
  };

  const transmitNow = (
    pos: {
      x: number;
      y: number;
      z: number;
      vx?: number;
      vz?: number;
      jy?: number;
      vy?: number;
      air?: boolean;
      jseq?: number;
      angle: number;
      isMoving: boolean;
    },
    opts?: { includeMeta?: boolean; sampledAt?: number }
  ) => {
    if (disposed || leaveSent) return;
    const nowPerf = performance.now();
    lastSentTime = nowPerf;
    lastSentX = pos.x;
    lastSentY = pos.y;
    lastSentZ = pos.z;
    lastSentVx = pos.vx ?? 0;
    lastSentVz = pos.vz ?? 0;
    lastSentJy = typeof pos.jy === 'number' && Number.isFinite(pos.jy) ? Math.max(0, pos.jy) : 0;
    lastSentAir = Boolean(pos.air || lastSentJy > 0.015);
    if (typeof pos.jseq === 'number') lastSentJseq = pos.jseq;
    lastSentAngle = Number.isFinite(pos.angle) ? normalizeAngleRad(pos.angle) : 0;
    lastSentMoving = pos.isMoving;

    const payload = buildPayloadFromCoords(pos, opts);

    if (sbChannel && isSubscribed) {
      sbChannel.send({ type: 'broadcast', event: 'pos', payload }).catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'pos', peerId, userId: userId || '', payload });
      } catch {}
    }
  };

  // 1. Supabase Realtime Broadcast + Presence channel (global cross-network/device room)
  const startSupabaseChannel = async () => {
    if (!supabase || typeof window === 'undefined' || disposed || leaveSent) return;
    const prevTeardown = pendingRoomTeardown.get(roomId);
    if (prevTeardown) {
      try {
        await prevTeardown;
      } catch {}
    }
    if (disposed || leaveSent || !supabase || sbChannel) return;
    try {
      const channelName = `artpop-pos-${roomId}`;
      await removeStaleChannelsByNameAsync(channelName);
      if (disposed || leaveSent || !supabase || sbChannel) return;
      const ch = supabase.channel(channelName, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: peerId },
        },
      });
      sbChannel = ch;
      ch
        .on('broadcast', { event: 'pos' }, ({ payload }) => {
          if (disposed) return;
          if (payload && payload.peerId && payload.peerId !== peerId) {
            onPeerPosition(payload as RealtimePeerPositionPayload);
          }
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (disposed) return;
          if (payload && payload.peerId && payload.peerId !== peerId && onPeerChat) {
            onPeerChat(
              payload.peerId,
              String(payload.text || ''),
              payload.nickname ? String(payload.nickname) : undefined
            );
          }
        })
        .on('broadcast', { event: 'sponsor' }, ({ payload }) => {
          if (disposed || !onPeerSponsor || !payload) return;
          if (payload.peerId && payload.peerId === peerId) return;
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const rec = normalizeBroadcastSponsorRecord(payload.record || payload, fallbackAid);
          if (rec) onPeerSponsor(rec);
        })
        .on('broadcast', { event: 'sponsor_delete' }, ({ payload }) => {
          if (disposed || !onPeerSponsorDelete || !payload) return;
          if (payload.peerId && payload.peerId === peerId) return;
          const recordId = String(payload.recordId || payload.id || '').trim();
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const targetAid = payload.artistId ? normalizeArtistUuid(String(payload.artistId)) : fallbackAid;
          if (recordId && targetAid) onPeerSponsorDelete(recordId, targetAid);
        })
        .on('broadcast', { event: 'artwork_change' }, ({ payload }) => {
          if (disposed || !onPeerArtworkChange || !payload) return;
          if (payload.peerId && payload.peerId === peerId) return;
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const targetAid = payload.artistId ? normalizeArtistUuid(String(payload.artistId)) : fallbackAid;
          if (targetAid) {
            onPeerArtworkChange(targetAid, String(payload.action || 'upsert'), String(payload.artworkId || ''));
          }
        })
        .on('broadcast', { event: 'leave' }, ({ payload }) => {
          if (disposed || !onPeerLeave) return;
          const leftPeerId = String(payload?.peerId || '');
          const leftUserId = payload?.userId ? String(payload.userId) : undefined;
          if (leftPeerId) activePresencePeers.delete(leftPeerId);
          if ((leftPeerId && leftPeerId !== peerId) || (leftUserId && leftUserId !== userId)) {
            onPeerLeave(leftPeerId, leftUserId);
          }
        })
        .on('presence', { event: 'sync' }, () => {
          if (disposed || sbChannel !== ch) return;
          syncPeersFromPresenceState(ch);
        })
        .on('presence', { event: 'join' }, ({ key, currentPresences, newPresences }) => {
          if (disposed || leaveSent || sbChannel !== ch) return;
          const joinedList = Array.isArray(newPresences) ? newPresences : [];
          let anyBrandNewRemoteJoined = false;
          for (const item of joinedList) {
            const pId = applyPresenceRecord(String(key || ''), item as Record<string, unknown>);
            if (pId) {
              if (!activePresencePeers.has(pId)) {
                anyBrandNewRemoteJoined = true;
              }
              activePresencePeers.add(pId);
            }
          }
          const wasEmptyBefore = !Array.isArray(currentPresences) || currentPresences.length === 0;
          if (
            (anyBrandNewRemoteJoined || (wasEmptyBefore && key && key !== peerId)) &&
            Number.isFinite(lastSentX) &&
            Number.isFinite(lastSentZ)
          ) {
            // Coalesce burst logins into ONE welcome position reply instead of spamming N replies
            if (!joinReplyTimer) {
              joinReplyTimer = setTimeout(() => {
                joinReplyTimer = null;
                if (disposed || leaveSent || !Number.isFinite(lastSentX) || !Number.isFinite(lastSentZ)) return;
                transmitNow(
                  {
                    x: lastSentX,
                    y: Number.isFinite(lastSentY) ? lastSentY : 0,
                    z: lastSentZ,
                    vx: lastSentMoving ? lastSentVx : 0,
                    vz: lastSentMoving ? lastSentVz : 0,
                    angle: Number.isFinite(lastSentAngle) ? lastSentAngle : 0,
                    isMoving: lastSentMoving,
                  },
                  { includeMeta: true }
                );
              }, JOIN_REPLY_DEBOUNCE_MS);
            }
          }
        })
        .on('presence', { event: 'leave' }, ({ key, currentPresences, leftPresences }) => {
          if (disposed || !onPeerLeave) return;
          // CRITICAL: Phoenix Presence emits `leave` when a peer updates metadata via track() while still present!
          // Only remove the peer when ZERO active presences remain for this key.
          if (Array.isArray(currentPresences) && currentPresences.length > 0) {
            return;
          }
          try {
            const liveState = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
            if (key && Array.isArray(liveState?.[key]) && liveState[key].length > 0) {
              return;
            }
          } catch {}
          const leftList = Array.isArray(leftPresences) ? leftPresences : [];
          let handled = false;
          for (const item of leftList) {
            const rec = item as Record<string, unknown>;
            const pId = String(rec?.peerId || key || '');
            const uId = rec?.userId ? String(rec.userId) : undefined;
            if (pId) activePresencePeers.delete(pId);
            if ((pId && pId !== peerId) || (uId && uId !== userId)) {
              onPeerLeave(pId, uId);
              handled = true;
            }
          }
          if (!handled && key && key !== peerId) {
            activePresencePeers.delete(String(key));
            onPeerLeave(String(key));
          }
        })
        .subscribe((status) => {
          if (sbChannel !== ch) return;
          if (status === 'SUBSCRIBED' && !disposed && !leaveSent) {
            isSubscribed = true;
            trackCurrentPresence(ch);
            syncPeersFromPresenceState(ch);
            if (Number.isFinite(lastSentX) && Number.isFinite(lastSentZ)) {
              transmitNow(
                {
                  x: lastSentX,
                  y: Number.isFinite(lastSentY) ? lastSentY : 0,
                  z: lastSentZ,
                  vx: lastSentMoving ? lastSentVx : 0,
                  vz: lastSentMoving ? lastSentVz : 0,
                  angle: Number.isFinite(lastSentAngle) ? lastSentAngle : 0,
                  isMoving: lastSentMoving,
                },
                { includeMeta: true }
              );
            }
          } else if (
            (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') &&
            !disposed &&
            !leaveSent
          ) {
            isSubscribed = false;
            sbChannel = null;
            supabase?.removeChannel(ch).catch(() => {});
            if (!reconnectTimer) {
              reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                startSupabaseChannel();
              }, RECONNECT_RETRY_MS);
            }
          }
        });
    } catch {
      sbChannel = null;
    }
  };
  startSupabaseChannel();

  // 2. Local BroadcastChannel for instant multi-tab real-time sync (works even without Supabase)
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      bcChannel = new BroadcastChannel(`artpop-pos-${roomId}`);
      bcChannel.onmessage = (ev) => {
        if (disposed) return;
        const msg = ev.data;
        if (!msg || msg.peerId === peerId) return;
        if (msg.type === 'pos') {
          if (msg.peerId) activePresencePeers.add(String(msg.peerId));
          onPeerPosition(msg.payload as RealtimePeerPositionPayload);
        } else if (msg.type === 'hello') {
          if (msg.peerId) activePresencePeers.add(String(msg.peerId));
          // One-shot local multi-tab discovery without idle periodic heartbeats
          if (!leaveSent && Number.isFinite(lastSentX) && Number.isFinite(lastSentZ)) {
            const payload = buildPayloadFromCoords(
              {
                x: lastSentX,
                y: Number.isFinite(lastSentY) ? lastSentY : 0,
                z: lastSentZ,
                vx: lastSentMoving ? lastSentVx : 0,
                vz: lastSentMoving ? lastSentVz : 0,
                angle: Number.isFinite(lastSentAngle) ? lastSentAngle : 0,
                isMoving: lastSentMoving,
              },
              { includeMeta: true }
            );
            try {
              bcChannel?.postMessage({ type: 'pos', peerId, userId: userId || '', payload });
            } catch {}
          }
        } else if (msg.type === 'chat' && onPeerChat) {
          onPeerChat(msg.peerId, String(msg.text || ''), msg.nickname ? String(msg.nickname) : undefined);
        } else if (msg.type === 'sponsor' && onPeerSponsor) {
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const rec = normalizeBroadcastSponsorRecord(msg.record || msg.payload, fallbackAid);
          if (rec) onPeerSponsor(rec);
        } else if (msg.type === 'sponsor_delete' && onPeerSponsorDelete) {
          const recordId = String(msg.recordId || msg.id || '').trim();
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const targetAid = msg.artistId ? normalizeArtistUuid(String(msg.artistId)) : fallbackAid;
          if (recordId && targetAid) onPeerSponsorDelete(recordId, targetAid);
        } else if (msg.type === 'artwork_change' && onPeerArtworkChange) {
          const fallbackAid = roomId.startsWith('gallery:') ? roomId.slice('gallery:'.length) : '';
          const targetAid = msg.artistId ? normalizeArtistUuid(String(msg.artistId)) : fallbackAid;
          if (targetAid) {
            onPeerArtworkChange(targetAid, String(msg.action || 'upsert'), String(msg.artworkId || ''));
          }
        } else if (msg.type === 'leave' && onPeerLeave) {
          if (msg.peerId) activePresencePeers.delete(String(msg.peerId));
          onPeerLeave(String(msg.peerId || ''), msg.userId ? String(msg.userId) : undefined);
        }
      };
      try {
        bcChannel.postMessage({ type: 'hello', peerId });
      } catch {}
    } catch {
      bcChannel = null;
    }

    // 3. Cross-tab auth logout channel so logging out in any tab removes that user's character immediately
    try {
      authBcChannel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
      authBcChannel.onmessage = (ev) => {
        if (disposed || !onPeerLeave) return;
        const msg = ev.data;
        if (msg?.type === 'logout' && msg.userId) {
          onPeerLeave('', String(msg.userId));
        }
      };
    } catch {
      authBcChannel = null;
    }
  }

  const sendPositionThrottled = (pos: {
    x: number;
    y: number;
    z: number;
    vx?: number;
    vz?: number;
    jy?: number;
    vy?: number;
    air?: boolean;
    jseq?: number;
    angle: number;
    isMoving: boolean;
  }) => {
    if (disposed || leaveSent) return;
    const nextJy = typeof pos.jy === 'number' && Number.isFinite(pos.jy) ? Math.max(0, pos.jy) : 0;
    const nextAir = Boolean(pos.air || nextJy > 0.015);
    const nextAngle = Number.isFinite(pos.angle) ? normalizeAngleRad(pos.angle) : 0;
    const movingChanged = pos.isMoving !== lastSentMoving;
    const stoppedNow = lastSentMoving && !pos.isMoving;
    const startedNow = !lastSentMoving && pos.isMoving;
    const jumpTookOff = typeof pos.jseq === 'number' && pos.jseq !== lastSentJseq;
    const airChanged = nextAir !== lastSentAir;
    const landedNow = lastSentAir && !nextAir;
    const posEps = pos.isMoving || nextAir ? 0.005 : 0.012;
    const angleEps = pos.isMoving ? 0.018 : 0.04;
    const angleDelta = Number.isFinite(lastSentAngle) ? Math.abs(normalizeAngleRad(nextAngle - lastSentAngle)) : Infinity;
    const hasChanged =
      !Number.isFinite(lastSentX) ||
      movingChanged ||
      jumpTookOff ||
      airChanged ||
      Math.abs(nextJy - lastSentJy) > 0.008 ||
      Math.abs(pos.x - lastSentX) > posEps ||
      Math.abs(pos.y - lastSentY) > posEps ||
      Math.abs(pos.z - lastSentZ) > posEps ||
      angleDelta > angleEps;

    // 아바타가 멈춰 있고 좌표/점프/방향 변화가 없으면 패킷 전송 생략 (불필요 네트워크 트래픽 0)
    if (!hasChanged) return;

    const now = performance.now();
    const elapsed = now - lastSentTime;
    const throttleMs = getAdaptiveThrottleMs();

    // Send jump takeoff/landing & stop/start edges promptly while keeping >= 22ms spacing under Supabase 25 evt/s cap
    const urgentImmediate =
      (jumpTookOff && elapsed >= 22) ||
      (landedNow && elapsed >= 22) ||
      (stoppedNow && elapsed >= 26) ||
      (startedNow && elapsed >= 30);

    if (urgentImmediate || elapsed >= throttleMs) {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      latestPendingPos = null;
      transmitNow(
        stoppedNow
          ? { ...pos, vx: 0, vz: 0, angle: nextAngle, isMoving: false }
          : { ...pos, angle: nextAngle },
        { sampledAt: now }
      );
    } else {
      latestPendingPos = { ...pos, angle: nextAngle, sampledAt: now };
      if (!pendingTimer) {
        // Trailing fallback slightly past throttleMs so active rAF ticks drive uniform cadence without alternating jitter
        const waitMs = jumpTookOff || landedNow || stoppedNow
          ? Math.max(16, 24 - elapsed)
          : Math.max(18, throttleMs - elapsed + 10);
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          if (!disposed && !leaveSent && latestPendingPos) {
            const toSend = latestPendingPos;
            latestPendingPos = null;
            transmitNow(toSend, { sampledAt: toSend.sampledAt });
          }
        }, waitMs);
      }
    }
  };

  const sendChatBubble = (text: string) => {
    if (disposed || leaveSent || !text) return;
    if (sbChannel && isSubscribed) {
      sbChannel
        .send({ type: 'broadcast', event: 'chat', payload: { peerId, nickname: currentNickname, text } })
        .catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'chat', peerId, nickname: currentNickname, text });
      } catch {}
    }
  };

  const sendSponsorEvent = (record: SponsorshipRecord) => {
    if (disposed || leaveSent || !record) return;
    const wireRecord = {
      id: record.id,
      artistId: record.artistId,
      artworkId: record.artworkId || '',
      artworkTitle: record.artworkTitle || '',
      senderNickname: record.senderNickname || '관람객',
      sender: record.senderNickname || '관람객',
      itemType: record.itemType,
      type: record.itemType,
      itemEmoji: record.itemEmoji || '💐',
      message: record.message || '',
      wall: record.wall || 'north',
      wallPos: Number.isFinite(Number(record.wallPos)) ? Number(record.wallPos) : 0,
      createdAtIso: record.createdAtIso || new Date().toISOString(),
      createdAtMs: Number.isFinite(Number(record.createdAtMs)) ? Number(record.createdAtMs) : Date.now(),
    };
    if (sbChannel && isSubscribed) {
      sbChannel.send({ type: 'broadcast', event: 'sponsor', payload: { peerId, record: wireRecord } }).catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'sponsor', peerId, record: wireRecord });
      } catch {}
    }
  };

  const sendSponsorDeleteEvent = (recordId: string, artistId: string) => {
    if (disposed || leaveSent || !recordId) return;
    const resolvedAid = artistId ? normalizeArtistUuid(artistId) : '';
    if (sbChannel && isSubscribed) {
      sbChannel
        .send({ type: 'broadcast', event: 'sponsor_delete', payload: { peerId, recordId, artistId: resolvedAid } })
        .catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'sponsor_delete', peerId, recordId, artistId: resolvedAid });
      } catch {}
    }
  };

  const sendArtworkChangeEvent = (
    artistId: string,
    action: 'upsert' | 'delete' = 'upsert',
    artworkId = ''
  ) => {
    if (disposed || leaveSent || !artistId) return;
    const resolvedAid = normalizeArtistUuid(artistId);
    if (sbChannel && isSubscribed) {
      sbChannel
        .send({
          type: 'broadcast',
          event: 'artwork_change',
          payload: { peerId, artistId: resolvedAid, action, artworkId },
        })
        .catch(() => {});
    }
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'artwork_change', peerId, artistId: resolvedAid, action, artworkId });
      } catch {}
    }
  };

  const updateNickname = (nextNickname: string) => {
    const clean = String(nextNickname || '').trim() || '관람객';
    if (disposed || leaveSent || clean === currentNickname) return;
    currentNickname = clean;
    if (sbChannel && isSubscribed) {
      trackCurrentPresence(sbChannel);
    }
    if (Number.isFinite(lastSentX) && Number.isFinite(lastSentZ)) {
      transmitNow(
        {
          x: lastSentX,
          y: Number.isFinite(lastSentY) ? lastSentY : 0,
          z: lastSentZ,
          vx: lastSentMoving ? lastSentVx : 0,
          vz: lastSentMoving ? lastSentVz : 0,
          angle: Number.isFinite(lastSentAngle) ? lastSentAngle : 0,
          isMoving: lastSentMoving,
        },
        { includeMeta: true }
      );
    }
  };

  const leaveNowInternal = (recoverable = false) => {
    if (leaveSent && !recoverable) return;
    if (recoverable && softLeftForPageHide) return;
    if (recoverable) {
      softLeftForPageHide = true;
    } else {
      leaveSent = true;
      softLeftForPageHide = false;
    }
    isSubscribed = false;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (joinReplyTimer) {
      clearTimeout(joinReplyTimer);
      joinReplyTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    latestPendingPos = null;
    activePresencePeers.clear();
    if (bcChannel) {
      try {
        bcChannel.postMessage({ type: 'leave', peerId, userId: userId || '' });
      } catch {}
    }
    if (sbChannel) {
      const ch = sbChannel;
      sbChannel = null;
      const teardownPromise = (async () => {
        try {
          ch.send({ type: 'broadcast', event: 'leave', payload: { peerId, userId: userId || '' } }).catch(() => {});
          await Promise.race([
            ch.untrack().catch(() => {}),
            new Promise<void>((resolve) => setTimeout(resolve, LEAVE_FLUSH_TIMEOUT_MS)),
          ]);
        } catch {}
        try {
          await supabase?.removeChannel(ch);
        } catch {}
      })();
      pendingRoomTeardown.set(roomId, teardownPromise);
      teardownPromise.finally(() => {
        if (pendingRoomTeardown.get(roomId) === teardownPromise) {
          pendingRoomTeardown.delete(roomId);
        }
      });
    }
  };

  const leaveNow = () => leaveNowInternal(false);

  // NOTE: 멈춘 아바타는 Presence로만 접속 상태를 유지하며 주기적 좌표 하트비트를 전송하지 않습니다.

  const handleForceLeave = (ev: Event) => {
    const detail = (ev as CustomEvent<{ userId?: string }>)?.detail;
    const forceUserId = detail?.userId ? String(detail.userId) : '';
    if (!forceUserId || !userId || forceUserId === userId) {
      leaveNow();
    }
  };
  // iOS Safari / Android Chrome은 앱 전환·백그라운드 진입 시 pagehide를 발생시키므로
  // 복구 가능한 일시 퇴장으로 처리해 pageshow / visibilitychange 복귀 시 즉시 재연결합니다.
  const handlePageHide = () => {
    leaveNowInternal(true);
  };
  const handleBeforeUnload = () => {
    leaveNowInternal(false);
  };
  const handleReconnectOrResume = () => {
    if (disposed || leaveSent) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    ensureRealtimeSocketConnected();
    if (softLeftForPageHide) {
      softLeftForPageHide = false;
      void startSupabaseChannel();
      return;
    }
    if (sbChannel && isSubscribed && isRealtimeChannelHealthy(sbChannel)) {
      syncPeersFromPresenceState(sbChannel);
      trackCurrentPresence(sbChannel);
      if (Number.isFinite(lastSentX) && Number.isFinite(lastSentZ)) {
        transmitNow(
          {
            x: lastSentX,
            y: Number.isFinite(lastSentY) ? lastSentY : 0,
            z: lastSentZ,
            vx: lastSentMoving ? lastSentVx : 0,
            vz: lastSentMoving ? lastSentVz : 0,
            jy: lastSentJy,
            air: lastSentAir,
            jseq: lastSentJseq,
            angle: Number.isFinite(lastSentAngle) ? lastSentAngle : 0,
            isMoving: lastSentMoving,
          },
          { includeMeta: true }
        );
      }
    } else if (sbChannel) {
      // 모바일 절전·Wi-Fi↔LTE 전환으로 죽었거나 joining 상태에 고착된 채널 정리 후 즉시 재연결
      const deadCh = sbChannel;
      sbChannel = null;
      isSubscribed = false;
      supabase?.removeChannel(deadCh).catch(() => {}).finally(() => {
        if (!disposed && !leaveSent && !sbChannel) {
          void startSupabaseChannel();
        }
      });
    } else {
      void startSupabaseChannel();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('artpop-force-leave', handleForceLeave);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handleReconnectOrResume);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('online', handleReconnectOrResume);
    window.addEventListener('focus', handleReconnectOrResume);
    document.addEventListener('visibilitychange', handleReconnectOrResume);
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (activeRoomControllers.get(roomId) === dispose) {
      activeRoomControllers.delete(roomId);
    }
    if (activeRoomSponsorSenders.get(roomId) === sendSponsorEvent) {
      activeRoomSponsorSenders.delete(roomId);
    }
    if (activeRoomSponsorDeleteSenders.get(roomId) === sendSponsorDeleteEvent) {
      activeRoomSponsorDeleteSenders.delete(roomId);
    }
    if (activeRoomArtworkChangeSenders.get(roomId) === sendArtworkChangeEvent) {
      activeRoomArtworkChangeSenders.delete(roomId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('artpop-force-leave', handleForceLeave);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handleReconnectOrResume);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('online', handleReconnectOrResume);
      window.removeEventListener('focus', handleReconnectOrResume);
      document.removeEventListener('visibilitychange', handleReconnectOrResume);
    }
    leaveNow();
    if (bcChannel) {
      try {
        bcChannel.close();
      } catch {}
      bcChannel = null;
    }
    if (authBcChannel) {
      try {
        authBcChannel.close();
      } catch {}
      authBcChannel = null;
    }
  };

  activeRoomControllers.set(roomId, dispose);
  activeRoomSponsorSenders.set(roomId, sendSponsorEvent);
  activeRoomSponsorDeleteSenders.set(roomId, sendSponsorDeleteEvent);
  activeRoomArtworkChangeSenders.set(roomId, sendArtworkChangeEvent);

  return {
    sendPositionThrottled,
    sendChatBubble,
    sendSponsorEvent,
    sendSponsorDeleteEvent,
    sendArtworkChangeEvent,
    updateNickname,
    isPeerPresent: (targetPeerId: string) => activePresencePeers.has(targetPeerId),
    leaveNow,
    dispose,
  };
}

// LocalStorage helpers for seamless offline/fallback functionality
const STORAGE_KEYS = {
  ARTISTS: 'oag_artists_v7',
  SPONSORSHIPS: 'oag_sponsorships_v2',
  USER_PROFILE: 'oag_user_profile_v1',
};

// ================= PASSWORD HASHING (SHA-256 with pure-JS fallback for non-secure contexts) =================
function sha256FallbackHex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((v) => v.toString(16).padStart(8, '0')).join('');
}

export async function hashAccountPassword(username: string, pw: string): Promise<string> {
  const payload = `artpop_v1:${username}:${pw}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {}
  return sha256FallbackHex(payload);
}

// ================= ARTIST UUID HELPERS (matching PostgreSQL artpop_legacy_id_to_uuid) =================
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const VILLAGE_CAFE_UUID = '00000000-0000-4000-8002-000000000001';
export const VILLAGE_PLAZA_UUID = '00000000-0000-4000-8002-000000000002';
export const BUBBLE_GALLERY_UUID = '00000000-0000-4000-8002-000000000003';
export const USER_ROOM_UUIDS = new Set([
  '00000000-0000-4000-8001-000000000001',
  '00000000-0000-4000-8001-000000000002',
  '00000000-0000-4000-8001-000000000003',
  '00000000-0000-4000-8001-000000000004',
]);

export function isUuid(val?: string | null): boolean {
  return Boolean(val && UUID_REGEX.test(String(val).trim()));
}

export function generateUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {}
  const hex = sha256FallbackHex(`artpop-rand:${Date.now()}:${Math.random()}:${Math.random()}`).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function normalizeArtistUuid(rawId?: string | null): string {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) return generateUuid();
  if (UUID_REGEX.test(trimmed)) return trimmed.toLowerCase();
  if (trimmed === 'village-cafe') return VILLAGE_CAFE_UUID;
  if (trimmed === 'village-plaza') return VILLAGE_PLAZA_UUID;
  if (trimmed === 'bubble-gallery') return BUBBLE_GALLERY_UUID;
  const artistMatch = /^artist-(\d{1,2})$/.exec(trimmed);
  if (artistMatch) {
    const n = Number(artistMatch[1]);
    if (n >= 1 && n <= 99) {
      return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    }
  }
  const roomMatch = /^user-room-(\d{1,2})$/.exec(trimmed);
  if (roomMatch) {
    const n = Number(roomMatch[1]);
    if (n >= 1 && n <= 99) {
      return `00000000-0000-4000-8001-${String(n).padStart(12, '0')}`;
    }
  }
  const hex32 = sha256FallbackHex(`artpop-id:${trimmed}`).slice(0, 32);
  return `${hex32.slice(0, 8)}-${hex32.slice(8, 12)}-${hex32.slice(12, 16)}-${hex32.slice(16, 20)}-${hex32.slice(20, 32)}`;
}

// ================= SUPABASE ROW MAPPERS (matching supabase_schema.sql) =================
const PUBLIC_ARTIST_SELECT_COLUMNS_BASE: string =
  'id, user_id, name, nickname, bio, statement, artist_field, instagram, youtube, homepage, theme_color, building_type, building_name, hide_from_world_map, pos_x, pos_y, visitor_count, character_custom, created_at';

const PUBLIC_ARTIST_SELECT_COLUMNS_WITH_PLOT: string =
  'id, user_id, name, nickname, bio, statement, artist_field, instagram, youtube, homepage, theme_color, building_type, building_name, hide_from_world_map, plot_code, pos_x, pos_y, visitor_count, character_custom, created_at';

let artistsHasPlotCodeColumn = true;
const getPublicArtistSelectColumns = (): string =>
  artistsHasPlotCodeColumn ? PUBLIC_ARTIST_SELECT_COLUMNS_WITH_PLOT : PUBLIC_ARTIST_SELECT_COLUMNS_BASE;

async function runArtistSelectWithPlotFallback(
  runQuery: (cols: string) => PromiseLike<{ data: any; error: any }>
): Promise<{ data: any; error: any }> {
  let res = await runQuery(getPublicArtistSelectColumns());
  if (res.error && artistsHasPlotCodeColumn && isMissingPlotCodeColumnError(res.error)) {
    artistsHasPlotCodeColumn = false;
    res = await runQuery(PUBLIC_ARTIST_SELECT_COLUMNS_BASE);
  }
  return res;
}

function isMissingPlotCodeColumnError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err.details || err.hint || '').toLowerCase();
  return (String(err.code || '') === '42703' || msg.includes('does not exist') || msg.includes('schema cache')) && msg.includes('plot_code');
}

const PUBLIC_PROFILE_CUBE_SELECT_COLUMNS =
  'id, user_id, name, nickname, cube_id, building_name, character_custom, bio, statement, created_at';

const SELF_PROFILE_SELECT_COLUMNS =
  'id, user_id, name, nickname, email, phone, coins, diamonds, cube_id, building_name, character_custom, bio, statement, created_at';

const SELF_ARTIST_PROFILE_SELECT_COLUMNS =
  'id, user_id, name, nickname, email, phone, coins, diamonds, building_name, bio, statement, artist_field, instagram, youtube, homepage, attachment_name, attachment_size, character_custom, created_at';

const ARTWORK_SELECT_COLUMNS =
  'id, artist_id, title, year, medium, dimensions, description, image_url, wall, wall_position, width_meter, height_meter, sponsorship_count, created_at';

const SPONSORSHIP_SELECT_COLUMNS =
  'id, artist_id, artwork_id, artwork_title, sender_nickname, item_type, item_emoji, message, wall, wall_pos, created_at';

const SPONSORSHIP_SELECT_COLUMNS_MINIMAL =
  'id, artist_id, artwork_id, artwork_title, sender_nickname, item_type, item_emoji, message, created_at';

const FOLLOW_SELECT_COLUMNS =
  'follower_user_id, follower_space_id, follower_nickname, follower_building_name, follower_is_user_room, target_id, target_user_id, target_nickname, target_building_name, target_is_user_room, created_at';

export const SPONSORSHIP_PAGE_LIMIT = 25;

function extractCleanCharacterCustom(raw: any): CharacterCustom | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (!raw.gender && !raw.hairStyle && !raw.skinColor && !raw.eyeShape && !raw.wardrobe) return undefined;
  const normWardrobe =
    raw.wardrobe && typeof raw.wardrobe === 'object'
      ? normalizeCharacterWardrobe(raw.wardrobe)
      : undefined;
  const hasWardrobeData = Boolean(
    normWardrobe &&
      (normWardrobe.hair ||
        normWardrobe.face ||
        normWardrobe.top ||
        normWardrobe.bottom ||
        normWardrobe.shoes ||
        normWardrobe.accessory ||
        normWardrobe.gear ||
        normWardrobe.ownedItems.length > 0)
  );
  return {
    gender: raw.gender === 'male' ? 'male' : 'female',
    hairStyle: raw.hairStyle || 'bob',
    skinColor: raw.skinColor || 'cream',
    eyeShape: raw.eyeShape || 'lucid',
    ...(hasWardrobeData && normWardrobe ? { wardrobe: normWardrobe } : {}),
  };
}

function extractCubeDecorFromRow(row: Record<string, any>): CubeDecorConfig | undefined {
  // updateProfileInSupabase는 character_custom._cubeDecor에 최신 인테리어를 저장하므로 _cubeDecor를 최우선 참조
  // (Realtime 전체 행 payload에 레거시 빈 객체 cube_decor: {}가 포함돼도 최신 배치를 덮어쓰지 않음)
  const packed =
    row?.character_custom &&
    typeof row.character_custom === 'object' &&
    row.character_custom._cubeDecor &&
    typeof row.character_custom._cubeDecor === 'object'
      ? row.character_custom._cubeDecor
      : null;
  const legacy =
    row?.cube_decor &&
    typeof row.cube_decor === 'object' &&
    Object.keys(row.cube_decor).length > 0
      ? row.cube_decor
      : null;
  const raw = packed || legacy;
  return raw ? normalizeCubeDecor(raw) : undefined;
}

function packCharacterCustomWithDecor(
  characterCustom?: CharacterCustom | null,
  cubeDecor?: CubeDecorConfig | null
): Record<string, any> | null {
  const cleanChar = extractCleanCharacterCustom(characterCustom);
  const normDecor = cubeDecor ? normalizeCubeDecor(cubeDecor) : undefined;
  if (!cleanChar && !normDecor) return null;
  return {
    ...(cleanChar || {}),
    ...(normDecor ? { _cubeDecor: normDecor } : {}),
  };
}

function rowToProfile(row: Record<string, any>): UserProfile {
  const rawCubeId = row.cube_id || '';
  return {
    id: String(row.user_id || row.id),
    name: String(row.name || row.nickname || ''),
    nickname: String(row.nickname || row.name || row.user_id || '관람객'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    coins: typeof row.coins === 'number' ? row.coins : 2000,
    diamonds: typeof row.diamonds === 'number' ? row.diamonds : 100,
    isArtist: false,
    artistId: rawCubeId ? normalizeArtistUuid(String(rawCubeId)) : undefined,
    buildingName: String(row.building_name || ''),
    bio: String(row.bio || ''),
    statement: String(row.statement || ''),
    characterCustom: extractCleanCharacterCustom(row.character_custom),
    cubeDecor: extractCubeDecorFromRow(row),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function artistRowToProfile(row: Record<string, any>): UserProfile {
  return {
    id: String(row.user_id || row.id),
    name: String(row.name || row.nickname || ''),
    nickname: String(row.nickname || row.name || row.user_id || '작가'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    coins: typeof row.coins === 'number' ? row.coins : 2000,
    diamonds: typeof row.diamonds === 'number' ? row.diamonds : 100,
    isArtist: true,
    artistId: String(row.id || ''),
    buildingName: String(row.building_name || ''),
    bio: String(row.bio || ''),
    statement: String(row.statement || ''),
    artistField: (row.artist_field || undefined) as UserProfile['artistField'],
    snsLinks: {
      instagram: String(row.instagram || ''),
      youtube: String(row.youtube || ''),
      homepage: String(row.homepage || ''),
    },
    attachmentName: String(row.attachment_name || ''),
    attachmentSize: String(row.attachment_size || ''),
    characterCustom: extractCleanCharacterCustom(row.character_custom),
    cubeDecor: extractCubeDecorFromRow(row),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

// 일반 유저 전용 profiles 행 (user_id + building_name 포함 · pw, avatar, is_artist, is_guest 컬럼 없음)
function profileToRow(u: UserProfile) {
  const displayNick = u.nickname || u.name || u.id;
  return {
    user_id: u.id,
    name: u.name || '',
    nickname: displayNick,
    email: u.email || '',
    phone: u.phone || '',
    coins: typeof u.coins === 'number' ? u.coins : 2000,
    diamonds: typeof u.diamonds === 'number' ? u.diamonds : 100,
    cube_id: u.artistId ? normalizeArtistUuid(u.artistId) : null,
    building_name: u.buildingName || `${displayNick}의 큐브`,
    character_custom: packCharacterCustomWithDecor(u.characterCustom, u.cubeDecor),
    bio: u.bio || '',
    statement: u.statement || '',
    updated_at: new Date().toISOString(),
  };
}

const VALID_ARTIST_BUILDING_TYPES = new Set([
  'atelier1',
  'atelier2',
  'atelier3',
  'atelier4',
  'atelier5',
  'cafe',
  'plaza_city',
]);

const VALID_ARTIST_ROOF_COLORS = new Set([
  'auto',
  'red',
  'blue',
  'green',
  'yellow',
  'brown',
  'gray',
  'navy',
  'purple',
  'orange',
  'skyblue',
  'lime',
  'black',
]);

function normalizeArtistRoofColor(rawColor?: string): string {
  const c = String(rawColor || '').trim().toLowerCase();
  return VALID_ARTIST_ROOF_COLORS.has(c) ? c : 'auto';
}

type ArtistBuildingTypeEnum =
  | 'atelier1'
  | 'atelier2'
  | 'atelier3'
  | 'atelier4'
  | 'atelier5'
  | 'cafe'
  | 'plaza_city';

function normalizeArtistBuildingType(
  rawType?: string,
  options?: { isCafe?: boolean; isPlaza?: boolean; isGrand?: boolean; id?: string }
): ArtistBuildingTypeEnum {
  if (rawType && VALID_ARTIST_BUILDING_TYPES.has(rawType)) {
    return rawType as ArtistBuildingTypeEnum;
  }
  if (options?.isCafe || options?.id === 'village-cafe' || options?.id === VILLAGE_CAFE_UUID || rawType === 'cafe') {
    return 'cafe';
  }
  if (options?.isPlaza || options?.id === 'village-plaza' || options?.id === VILLAGE_PLAZA_UUID || rawType === 'plaza' || rawType === 'is_plaza' || rawType === 'is_plaza_city' || rawType === 'city') {
    return 'plaza_city';
  }
  if (options?.isGrand || rawType === 'classical_grand') {
    return 'atelier2';
  }
  return 'atelier1';
}

// 작가 회원 전용 artists 신규 생성 행 (hide_from_world_map은 항상 false=비노출로 시작, 관리자 승인 시에만 노출)
function artistMemberToRow(u: UserProfile, options?: { omitIdIfMissing?: boolean }) {
  const displayNick = u.nickname || u.name || u.id;
  const row: Record<string, any> = {
    user_id: u.id,
    name: u.name || displayNick,
    nickname: displayNick,
    email: u.email || '',
    phone: u.phone || '',
    coins: typeof u.coins === 'number' ? u.coins : 2000,
    diamonds: typeof u.diamonds === 'number' ? u.diamonds : 100,
    character_custom: packCharacterCustomWithDecor(u.characterCustom, u.cubeDecor),
    bio: u.bio || '',
    statement: u.statement || '',
    artist_field: u.artistField || '',
    instagram: u.snsLinks?.instagram || '',
    youtube: u.snsLinks?.youtube || '',
    homepage: u.snsLinks?.homepage || '',
    attachment_name: u.attachmentName || '',
    attachment_size: u.attachmentSize || '',
    theme_color: 'auto',
    building_type: 'atelier1' as const,
    building_name: u.buildingName || `${displayNick}의 갤러리`,
    hide_from_world_map: false,
    pos_x: 50,
    pos_y: 50,
    visitor_count: 0,
    updated_at: new Date().toISOString(),
  };
  if (u.artistId) {
    row.id = normalizeArtistUuid(u.artistId);
  } else if (!options?.omitIdIfMissing) {
    row.id = normalizeArtistUuid(`artist-member-${u.id}`);
  }
  return row;
}

// 기존 작가 회원 프로필 갱신용 패치 (관리자 설정값인 hide_from_world_map / theme_color / building_type / pos_x / pos_y / visitor_count 보존)
function artistMemberToUpdatePatch(u: UserProfile) {
  const displayNick = u.nickname || u.name || u.id;
  return {
    name: u.name || displayNick,
    nickname: displayNick,
    email: u.email || '',
    phone: u.phone || '',
    coins: typeof u.coins === 'number' ? u.coins : 2000,
    diamonds: typeof u.diamonds === 'number' ? u.diamonds : 100,
    character_custom: packCharacterCustomWithDecor(u.characterCustom, u.cubeDecor),
    bio: u.bio || '',
    statement: u.statement || '',
    artist_field: u.artistField || '',
    instagram: u.snsLinks?.instagram || '',
    youtube: u.snsLinks?.youtube || '',
    homepage: u.snsLinks?.homepage || '',
    attachment_name: u.attachmentName || '',
    attachment_size: u.attachmentSize || '',
    building_name: u.buildingName || `${displayNick}의 갤러리`,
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
    wallY:
      typeof row.wall_y === 'number' && Number.isFinite(row.wall_y)
        ? row.wall_y
        : typeof sc._wallY === 'number' && Number.isFinite(sc._wallY)
        ? sc._wallY
        : undefined,
    widthMeter: typeof row.width_meter === 'number' ? row.width_meter : Number(row.width_meter || 1.2),
    heightMeter: typeof row.height_meter === 'number' ? row.height_meter : Number(row.height_meter || 1.5),
    frameStyle:
      row.frame_style === 'white' || row.frame_style === 'wood' || row.frame_style === 'black' || row.frame_style === 'none'
        ? row.frame_style
        : sc._frameStyle === 'white' || sc._frameStyle === 'wood' || sc._frameStyle === 'black' || sc._frameStyle === 'none'
        ? sc._frameStyle
        : 'none',
    ...(typeof sc._musicUrl === 'string' && sc._musicUrl.trim() ? { musicUrl: sc._musicUrl.trim() } : {}),
    ...(sc._musicPlatform === 'youtube' || sc._musicPlatform === 'soundcloud'
      ? { musicPlatform: sc._musicPlatform }
      : {}),
    ...(sc._isMusic === true || (typeof sc._musicUrl === 'string' && sc._musicUrl.trim().length > 0)
      ? { isMusicArtwork: true }
      : {}),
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
  const baseCounts = aw.sponsorshipCount || {
    postit: 0,
    bouquet: 0,
    pot: 0,
    coffee: 0,
    paint: 0,
    wreath: 0,
    teddy: 0,
    monstera: 0,
    guestbook: 0,
  };
  const safeFrame =
    aw.frameStyle === 'white' || aw.frameStyle === 'wood' || aw.frameStyle === 'black' || aw.frameStyle === 'none'
      ? aw.frameStyle
      : 'none';
  return {
    id: aw.id,
    artist_id: normalizeArtistUuid(aw.artistId),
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
    sponsorship_count: {
      ...baseCounts,
      _frameStyle: safeFrame,
      ...(typeof aw.wallY === 'number' && Number.isFinite(aw.wallY)
        ? { _wallY: Number(aw.wallY.toFixed(3)) }
        : {}),
      ...(aw.musicUrl && aw.musicUrl.trim() ? { _musicUrl: aw.musicUrl.trim() } : {}),
      ...(aw.musicPlatform === 'youtube' || aw.musicPlatform === 'soundcloud'
        ? { _musicPlatform: aw.musicPlatform }
        : {}),
      ...(aw.isMusicArtwork || (aw.musicUrl && aw.musicUrl.trim()) ? { _isMusic: true } : {}),
    },
  };
}

function rowToArtist(row: Record<string, any>, artworks: Artwork[]): Artist {
  const rowId = normalizeArtistUuid(String(row.id));
  const buildingType = normalizeArtistBuildingType(row.building_type, {
    id: rowId,
  });
  const isCafe = buildingType === 'cafe' || rowId === VILLAGE_CAFE_UUID;
  const isPlaza = buildingType === 'plaza_city' || rowId === VILLAGE_PLAZA_UUID;
  // Only the dedicated Bubble Gallery (B-109) row is isGrand — regular 'atelier2' artist galleries must NOT be misclassified!
  const isGrand = rowId === BUBBLE_GALLERY_UUID;
  const rawBuildingName = String(row.building_name || '');
  const isUserRoom =
    USER_ROOM_UUIDS.has(rowId) ||
    String(row.id || '').startsWith('user-room-') ||
    (!row.user_id &&
      !Boolean(row.hide_from_world_map) &&
      !isCafe &&
      !isPlaza &&
      !isGrand &&
      (rawBuildingName.includes('큐브') || rawBuildingName.includes('취향의 방')));
  // DB hide_from_world_map: true = 로드맵 노출, false = 로드맵 비노출
  const isVisibleOnMap =
    rowId === BUBBLE_GALLERY_UUID
      ? true
      : row.hide_from_world_map === undefined
      ? !isUserRoom
      : Boolean(row.hide_from_world_map);
  return {
    id: rowId,
    userId: row.user_id ? String(row.user_id) : undefined,
    name: String(row.name || (rowId === BUBBLE_GALLERY_UUID ? '버블갤러리' : '')),
    nickname: String(row.nickname || row.name || (rowId === BUBBLE_GALLERY_UUID ? '버블갤러리' : '')),
    avatar: isUserRoom ? '🏠' : isCafe ? '☕' : isGrand ? '🏛️' : '🎨',
    bio: String(row.bio ?? ''),
    statement: String(row.statement ?? ''),
    artistField: row.artist_field ? String(row.artist_field) : undefined,
    snsLinks: {
      instagram: String(row.instagram || ''),
      youtube: String(row.youtube || ''),
      homepage: String(row.homepage || ''),
    },
    characterCustom: extractCleanCharacterCustom(row.character_custom),
    cubeDecor: extractCubeDecorFromRow(row),
    themeColor: normalizeArtistRoofColor(row.theme_color),
    buildingType,
    buildingName: String(
      row.building_name ||
        (rowId === BUBBLE_GALLERY_UUID ? '버블갤러리' : `${row.nickname || row.name || ''}의 갤러리`)
    ),
    isGrand,
    isUserRoom,
    hideFromWorldMap: !isVisibleOnMap,
    isCafe,
    isPlaza,
    plotCode: normalizeSeoulPlotCode(row.plot_code) || (rowId === BUBBLE_GALLERY_UUID ? 'B-109' : undefined),
    coordinates: {
      x: typeof row.pos_x === 'number' ? row.pos_x : Number(row.pos_x || 50),
      y: typeof row.pos_y === 'number' ? row.pos_y : Number(row.pos_y || 50),
    },
    visitorCount: typeof row.visitor_count === 'number' ? row.visitor_count : Number(row.visitor_count || 0),
    artworks,
  };
}

function profileRowToUserRoom(row: Record<string, any>): Artist {
  const roomId = normalizeArtistUuid(String(row.cube_id || row.id));
  const displayNick = String(row.nickname || row.name || row.user_id || '관람객');
  return {
    id: roomId,
    userId: row.user_id ? String(row.user_id) : undefined,
    name: displayNick,
    nickname: displayNick,
    avatar: '🏠',
    bio: String(row.bio ?? ''),
    statement: String(row.statement || '방문을 환영합니다!'),
    characterCustom: extractCleanCharacterCustom(row.character_custom),
    cubeDecor: extractCubeDecorFromRow(row),
    themeColor: 'auto',
    buildingType: 'atelier1',
    buildingName: String(row.building_name || `${displayNick}의 큐브`),
    isGrand: false,
    isUserRoom: true,
    hideFromWorldMap: true,
    isCafe: false,
    isPlaza: false,
    coordinates: { x: 52, y: 62 },
    visitorCount: 0,
    artworks: [],
  };
}

function artistToRow(artist: Artist) {
  const resolvedId = normalizeArtistUuid(artist.id);
  const packedCustom = packCharacterCustomWithDecor(artist.characterCustom, artist.cubeDecor);
  const row: Record<string, any> = {
    id: resolvedId,
    name: artist.name,
    nickname: artist.nickname || artist.name,
    bio: artist.bio ?? '',
    statement: artist.statement ?? '',
    theme_color: normalizeArtistRoofColor(artist.themeColor),
    building_type: normalizeArtistBuildingType(artist.buildingType, {
      isCafe: Boolean(artist.isCafe),
      isPlaza: Boolean(artist.isPlaza),
      isGrand: Boolean(artist.isGrand),
      id: resolvedId,
    }),
    building_name: artist.buildingName,
    // DB hide_from_world_map: true = 로드맵 노출, false = 로드맵 비노출
    hide_from_world_map: !Boolean(artist.hideFromWorldMap) && !Boolean(artist.isUserRoom),
    pos_x: artist.coordinates?.x ?? 50,
    pos_y: artist.coordinates?.y ?? 50,
    visitor_count: artist.visitorCount ?? 0,
  };
  if (artistsHasPlotCodeColumn && artist.plotCode !== undefined) {
    row.plot_code = normalizeSeoulPlotCode(artist.plotCode) ?? null;
  }
  if (packedCustom) {
    row.character_custom = packedCustom;
  }
  return row;
}

function normalizePostgresIsoString(iso?: string): string {
  if (!iso) return '';
  return String(iso)
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2')
    .replace(/([+-]\d{2})$/, '$1:00');
}

function formatSponsorshipTimeFromMs(ts: number, nowMs = Date.now()): string {
  if (!Number.isFinite(ts) || ts <= 0) return '방금 전';
  const d = new Date(ts);
  const now = new Date(nowMs);
  const isSameLocalDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (!isSameLocalDay) {
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }
  const diffMin = Math.floor((nowMs - ts) / 60000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}시간 전`;
}

function formatSupabaseTime(iso?: string, nowMs = Date.now()): string {
  if (!iso) return '방금 전';
  const normalized = normalizePostgresIsoString(iso);
  const ts = Date.parse(normalized);
  if (!Number.isFinite(ts) || ts <= 0) return iso;
  return formatSponsorshipTimeFromMs(ts, nowMs);
}

export function formatSponsorshipDisplayTime(
  rec: {
    id?: string;
    createdAtMs?: number;
    createdAtIso?: string;
    created_at?: string;
    createdAt?: string;
    time?: string;
  } | null | undefined,
  nowMs = Date.now()
): string {
  if (!rec) return '방금 전';
  if (typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0) {
    return formatSponsorshipTimeFromMs(rec.createdAtMs, nowMs);
  }
  const isoCandidate = rec.createdAtIso || rec.created_at;
  if (isoCandidate) {
    const parsed = Date.parse(normalizePostgresIsoString(isoCandidate));
    if (Number.isFinite(parsed) && parsed > 0) {
      return formatSponsorshipTimeFromMs(parsed, nowMs);
    }
  }
  const rawId = String(rec.id || '');
  const idEpochMatch = /^(?:sp-|prop_|gb_)(\d{13})/.exec(rawId);
  if (idEpochMatch) {
    const parsed = Number(idEpochMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return formatSponsorshipTimeFromMs(parsed, nowMs);
    }
  }
  const fallback = String(rec.createdAt || rec.time || '').trim();
  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(fallback)) {
    const parsed = Date.parse(normalizePostgresIsoString(fallback));
    if (Number.isFinite(parsed) && parsed > 0) {
      return formatSponsorshipTimeFromMs(parsed, nowMs);
    }
  }
  return fallback || '방금 전';
}

export const SPONSOR_ITEM_LIFETIME_MS = 48 * 60 * 60 * 1000; // 48시간 후 3D 후원 아이템 자동 소멸 (방명록 기록은 영구 유지)

export function getSponsorshipTimestampMs(rec: {
  id?: string;
  createdAtMs?: number;
  createdAtIso?: string;
  created_at?: string;
  createdAt?: string;
  time?: string;
} | null | undefined): number | null {
  if (!rec) return null;
  if (typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0) {
    return rec.createdAtMs;
  }
  const isoCandidate = rec.createdAtIso || rec.created_at;
  if (isoCandidate) {
    const normalizedIso = String(isoCandidate)
      .trim()
      .replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2')
      .replace(/([+-]\d{2})$/, '$1:00');
    const parsed = Date.parse(normalizedIso);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const rawId = String(rec.id || '');
  const idEpochMatch = /^(?:sp-|prop_|gb_)(\d{13})/.exec(rawId);
  if (idEpochMatch) {
    const parsed = Number(idEpochMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const rawDate = String(rec.createdAt || rec.time || '').trim();
  if (rawDate === '방금 전' || rawDate === '방금') {
    return Date.now();
  }
  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(rawDate)) {
    const parsed = Date.parse(
      rawDate.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2').replace(/([+-]\d{2})$/, '$1:00')
    );
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const krDateMatch = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(rawDate);
  if (krDateMatch) {
    const parsed = new Date(Number(krDateMatch[1]), Number(krDateMatch[2]) - 1, Number(krDateMatch[3]), 23, 59, 59).getTime();
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  // Parse legacy Korean relative time labels so old records expire properly after 48h
  const relDayMatch = /^(\d+)\s*일\s*전$/.exec(rawDate);
  if (relDayMatch) return Date.now() - Number(relDayMatch[1]) * 24 * 60 * 60 * 1000;
  const relHrMatch = /^(\d+)\s*시간\s*전$/.exec(rawDate);
  if (relHrMatch) return Date.now() - Number(relHrMatch[1]) * 60 * 60 * 1000;
  const relMinMatch = /^(\d+)\s*분\s*전$/.exec(rawDate);
  if (relMinMatch) return Date.now() - Number(relMinMatch[1]) * 60 * 1000;
  return null;
}

export function isSponsorItemActiveOnScene(
  rec: {
    id?: string;
    itemType?: string;
    type?: string;
    createdAtMs?: number;
    createdAtIso?: string;
    created_at?: string;
    createdAt?: string;
    time?: string;
  } | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!rec) return false;
  const kind = rec.itemType || rec.type || 'bouquet';
  if (kind === 'guestbook') return false;
  const ts = getSponsorshipTimestampMs(rec);
  // Strict 48h expiry: any item missing a valid timestamp or >= 48h old is automatically removed from the 3D scene
  if (ts === null || nowMs - ts >= SPONSOR_ITEM_LIFETIME_MS) {
    return false;
  }
  return true;
}

export function getNextSponsorExpiryDelayMs(
  records: Array<{
    id?: string;
    itemType?: string;
    type?: string;
    createdAtMs?: number;
    createdAtIso?: string;
    createdAt?: string;
    time?: string;
  }>,
  nowMs = Date.now()
): number | null {
  let minRemaining = Number.POSITIVE_INFINITY;
  for (let i = 0; i < (records || []).length; i++) {
    const rec = records[i];
    const kind = rec?.itemType || rec?.type || 'bouquet';
    if (kind === 'guestbook') continue;
    const ts = getSponsorshipTimestampMs(rec);
    if (ts === null) continue;
    const remaining = ts + SPONSOR_ITEM_LIFETIME_MS - nowMs;
    if (remaining > 0 && remaining < minRemaining) {
      minRemaining = remaining;
    }
  }
  if (!Number.isFinite(minRemaining)) return null;
  // Cap timer interval to 1 hour so browser 32-bit timeout limits are never exceeded
  return Math.max(1000, Math.min(minRemaining + 500, 60 * 60 * 1000));
}

function rowToSponsorship(row: Record<string, any>): SponsorshipRecord {
  const validWall =
    row.wall === 'north' || row.wall === 'east' || row.wall === 'south' || row.wall === 'west'
      ? row.wall
      : 'north';
  const rawIso = typeof row.created_at === 'string' && row.created_at ? row.created_at : undefined;
  const normalizedIso = rawIso
    ? rawIso.trim().replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2').replace(/([+-]\d{2})$/, '$1:00')
    : undefined;
  const parsedMs = normalizedIso ? Date.parse(normalizedIso) : Number.NaN;
  const normItemType = resolveSponsorshipItemType(row.item_type, row.item_emoji);
  return {
    id: String(row.id),
    artistId: normalizeArtistUuid(String(row.artist_id || '')),
    artworkId: String(row.artwork_id || ''),
    artworkTitle: String(row.artwork_title || ''),
    senderNickname: String(row.sender_nickname || '관람객'),
    itemType: normItemType,
    itemEmoji: getCanonicalSponsorEmoji(normItemType, row.item_emoji),
    message: String(row.message || ''),
    wall: validWall,
    wallPos: typeof row.wall_pos === 'number' ? row.wall_pos : Number(row.wall_pos || 0),
    createdAt: formatSupabaseTime(rawIso),
    createdAtIso: rawIso,
    createdAtMs: Number.isFinite(parsedMs) ? parsedMs : undefined,
  };
}

// ================= PROFILES (일반 유저) & ARTISTS (작가 회원) SEPARATED AUTH/SYNC =================
// 로그인한 본인 1명의 프로필만 단건 조회 (전체 회원 개인정보 다운로드 방지)
export async function fetchSingleProfileFromSupabase(
  username: string,
  isArtist = false
): Promise<UserProfile | null> {
  if (!supabase || !username) return null;
  try {
    if (isArtist) {
      const { data: artRow } = await supabase
        .from('artists')
        .select(SELF_ARTIST_PROFILE_SELECT_COLUMNS)
        .eq('user_id', username)
        .limit(1)
        .maybeSingle();
      if (artRow) return artistRowToProfile(artRow);
    }
    const { data: profRow } = await supabase
      .from('profiles')
      .select(SELF_PROFILE_SELECT_COLUMNS)
      .eq('user_id', username)
      .limit(1)
      .maybeSingle();
    if (profRow) return rowToProfile(profRow);
    if (!isArtist) {
      const { data: artFallback } = await supabase
        .from('artists')
        .select(SELF_ARTIST_PROFILE_SELECT_COLUMNS)
        .eq('user_id', username)
        .limit(1)
        .maybeSingle();
      if (artFallback) return artistRowToProfile(artFallback);
    }
    return null;
  } catch {
    return null;
  }
}

export async function verifyAccountPasswordInSupabase(
  username: string,
  pw: string
): Promise<'ok' | 'invalid' | 'unavailable'> {
  if (!supabase) return 'unavailable';
  const cleanUser = String(username || '').trim();
  const cleanPw = String(pw || '').trim();
  if (!cleanUser || !cleanPw) return 'invalid';
  try {
    const expectedHash = await hashAccountPassword(cleanUser, cleanPw);
    const { data: rpcData, error: rpcErr } = await supabase.rpc('artpop_verify_login', {
      p_username: cleanUser,
      p_password_hash: expectedHash,
    });
    if (rpcErr) return 'unavailable';
    const authResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    return authResult && authResult.ok ? 'ok' : 'invalid';
  } catch {
    return 'unavailable';
  }
}

export async function loginProfileInSupabase(
  username: string,
  pw: string
): Promise<{ status: 'ok'; profile: UserProfile } | { status: 'invalid' } | { status: 'unavailable' }> {
  if (!supabase) return { status: 'unavailable' };
  try {
    const expectedHash = await hashAccountPassword(username, pw);

    // 보안 RPC(SECURITY DEFINER)로 비밀번호 해시 검증 (브라우저에서 account_auth 직접 조회 차단)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('artpop_verify_login', {
      p_username: username,
      p_password_hash: expectedHash,
    });
    if (rpcErr) return { status: 'unavailable' };

    const authResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!authResult || !authResult.ok) {
      return { status: 'invalid' };
    }

    if (authResult.account_type === 'artist') {
      const { data: artRow } = await supabase
        .from('artists')
        .select(SELF_ARTIST_PROFILE_SELECT_COLUMNS)
        .eq('user_id', username)
        .limit(1)
        .maybeSingle();
      if (artRow) return { status: 'ok', profile: artistRowToProfile(artRow) };
    }
    const { data: profRow } = await supabase
      .from('profiles')
      .select(SELF_PROFILE_SELECT_COLUMNS)
      .eq('user_id', username)
      .limit(1)
      .maybeSingle();
    if (profRow) return { status: 'ok', profile: rowToProfile(profRow) };

    const { data: artFallback } = await supabase
      .from('artists')
      .select(SELF_ARTIST_PROFILE_SELECT_COLUMNS)
      .eq('user_id', username)
      .limit(1)
      .maybeSingle();
    if (artFallback) return { status: 'ok', profile: artistRowToProfile(artFallback) };
    return { status: 'invalid' };
  } catch {
    return { status: 'unavailable' };
  }
}

export function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

export type SignupDuplicateCheckResult =
  | { status: 'ok' }
  | {
      status: 'duplicate_id' | 'duplicate_nickname' | 'duplicate_phone_user' | 'duplicate_phone_artist';
      message: string;
    }
  | { status: 'unavailable' };

function isMissingRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    /artpop_check_member_duplicates/i.test(String(err.message || ''))
  );
}

export async function checkSignupDuplicatesInSupabase(params: {
  id: string;
  nickname: string;
  phone: string;
  isArtist?: boolean;
}): Promise<SignupDuplicateCheckResult> {
  if (!supabase) return { status: 'unavailable' };
  const targetId = params.id.trim().toLowerCase();
  const targetNick = params.nickname.trim().toLowerCase();
  const targetPhone = normalizePhoneDigits(params.phone);
  const targetIsArtist = Boolean(params.isArtist);

  try {
    // 1순위: 서버 인덱스 기반 보안 RPC (전체 회원 테이블 다운로드 없이 1회 조회)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('artpop_check_member_duplicates', {
      p_user_id: targetId || null,
      p_nickname: targetNick || null,
      p_phone: targetPhone || null,
      p_is_artist: targetIsArtist,
      p_exclude_user_id: null,
      p_exclude_artist_id: null,
    });
    if (!rpcErr) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      const dupField = String(row?.dup_field || 'ok');
      const dupMsg = String(row?.message || '');
      if (dupField === 'user_id') {
        return { status: 'duplicate_id', message: dupMsg || '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' };
      }
      if (dupField === 'nickname') {
        return {
          status: 'duplicate_nickname',
          message: dupMsg || '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.',
        };
      }
      if (dupField === 'phone_user') {
        return { status: 'duplicate_phone_user', message: dupMsg || '이미 일반 회원으로 가입된 핸드폰번호입니다.' };
      }
      if (dupField === 'phone_artist') {
        return { status: 'duplicate_phone_artist', message: dupMsg || '이미 작가 회원으로 가입된 핸드폰번호입니다.' };
      }
      return { status: 'ok' };
    }
    if (!isMissingRpcError(rpcErr)) {
      return { status: 'unavailable' };
    }

    // RPC 미설치 환경 호환 폴백
    const [profRes, artRes] = await Promise.all([
      supabase.from('profiles').select('user_id, nickname, phone'),
      supabase.from('artists').select('user_id, name, nickname, phone, building_type'),
    ]);
    if (profRes.error && artRes.error) return { status: 'unavailable' };

    const profileRows = (!profRes.error && Array.isArray(profRes.data) ? profRes.data : []) as Array<Record<string, any>>;
    const artistRows = (!artRes.error && Array.isArray(artRes.data) ? artRes.data : []) as Array<Record<string, any>>;

    for (const row of profileRows) {
      const rowId = String(row.user_id || '').trim().toLowerCase();
      if (targetId && rowId === targetId) {
        return { status: 'duplicate_id', message: '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' };
      }
      const rowNick = String(row.nickname || '').trim().toLowerCase();
      if (targetNick && rowNick === targetNick) {
        return {
          status: 'duplicate_nickname',
          message: '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.',
        };
      }
      if (!targetIsArtist) {
        const rowPhone = normalizePhoneDigits(String(row.phone || ''));
        if (targetPhone && rowPhone === targetPhone) {
          return { status: 'duplicate_phone_user', message: '이미 일반 회원으로 가입된 핸드폰번호입니다.' };
        }
      }
    }

    for (const row of artistRows) {
      if (row.building_type === 'plaza_city' || row.building_type === 'cafe') continue;
      const rowId = String(row.user_id || '').trim().toLowerCase();
      if (targetId && rowId && rowId === targetId) {
        return { status: 'duplicate_id', message: '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' };
      }
      const rowNick = String(row.nickname || row.name || '').trim().toLowerCase();
      if (targetNick && rowNick === targetNick) {
        return {
          status: 'duplicate_nickname',
          message: '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.',
        };
      }
      if (targetIsArtist) {
        const rowPhone = normalizePhoneDigits(String(row.phone || ''));
        if (targetPhone && rowPhone === targetPhone) {
          return { status: 'duplicate_phone_artist', message: '이미 작가 회원으로 가입된 핸드폰번호입니다.' };
        }
      }
    }

    return { status: 'ok' };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function checkNicknameDuplicateInSupabase(
  nickname: string,
  excludeUserId?: string,
  excludeArtistId?: string
): Promise<string | null> {
  if (!supabase) return null;
  const targetNick = nickname.trim().toLowerCase();
  if (!targetNick) return null;
  const excludeLower = String(excludeUserId || '').trim().toLowerCase();
  const excludeArtistNorm = excludeArtistId ? normalizeArtistUuid(excludeArtistId) : '';
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('artpop_check_member_duplicates', {
      p_user_id: null,
      p_nickname: targetNick,
      p_phone: null,
      p_is_artist: false,
      p_exclude_user_id: excludeLower || null,
      p_exclude_artist_id: excludeArtistNorm && isUuid(excludeArtistNorm) ? excludeArtistNorm : null,
    });
    if (!rpcErr) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      return row?.dup_field === 'nickname'
        ? String(row.message || '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.')
        : null;
    }
    if (!isMissingRpcError(rpcErr)) return null;

    const [profRes, artRes] = await Promise.all([
      supabase.from('profiles').select('user_id, nickname'),
      supabase.from('artists').select('id, user_id, name, nickname, building_type'),
    ]);
    const profRows = (!profRes.error && Array.isArray(profRes.data) ? profRes.data : []) as Array<Record<string, any>>;
    for (const row of profRows) {
      const rowUid = String(row.user_id || '').trim().toLowerCase();
      if (excludeLower && rowUid === excludeLower) continue;
      if (String(row.nickname || '').trim().toLowerCase() === targetNick) {
        return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
      }
    }
    const artRows = (!artRes.error && Array.isArray(artRes.data) ? artRes.data : []) as Array<Record<string, any>>;
    for (const row of artRows) {
      if (row.building_type === 'plaza_city' || row.building_type === 'cafe') continue;
      if (excludeArtistNorm && String(row.id || '').toLowerCase() === excludeArtistNorm) continue;
      const rowUid = String(row.user_id || '').trim().toLowerCase();
      if (excludeLower && rowUid && rowUid === excludeLower) continue;
      if (String(row.nickname || row.name || '').trim().toLowerCase() === targetNick) {
        return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function checkPhoneDuplicateInSupabase(
  phone: string,
  isArtist: boolean,
  excludeUserId?: string
): Promise<string | null> {
  if (!supabase) return null;
  const targetPhone = normalizePhoneDigits(phone);
  if (!targetPhone) return null;
  const excludeLower = String(excludeUserId || '').trim().toLowerCase();
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('artpop_check_member_duplicates', {
      p_user_id: null,
      p_nickname: null,
      p_phone: targetPhone,
      p_is_artist: Boolean(isArtist),
      p_exclude_user_id: excludeLower || null,
      p_exclude_artist_id: null,
    });
    if (!rpcErr) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (row?.dup_field === 'phone_artist' || row?.dup_field === 'phone_user') {
        return String(
          row.message ||
            (isArtist ? '이미 작가 회원으로 가입된 핸드폰번호입니다.' : '이미 일반 회원으로 가입된 핸드폰번호입니다.')
        );
      }
      return null;
    }
    if (!isMissingRpcError(rpcErr)) return null;

    if (isArtist) {
      const { data, error } = await supabase.from('artists').select('user_id, phone, building_type');
      if (error || !Array.isArray(data)) return null;
      for (const row of data as Array<Record<string, any>>) {
        if (row.building_type === 'plaza_city' || row.building_type === 'cafe') continue;
        const rowUid = String(row.user_id || '').trim().toLowerCase();
        if (excludeLower && rowUid && rowUid === excludeLower) continue;
        if (normalizePhoneDigits(String(row.phone || '')) === targetPhone) {
          return '이미 작가 회원으로 가입된 핸드폰번호입니다.';
        }
      }
      return null;
    }

    const { data, error } = await supabase.from('profiles').select('user_id, phone');
    if (error || !Array.isArray(data)) return null;
    for (const row of data as Array<Record<string, any>>) {
      const rowUid = String(row.user_id || '').trim().toLowerCase();
      if (excludeLower && rowUid === excludeLower) continue;
      if (normalizePhoneDigits(String(row.phone || '')) === targetPhone) {
        return '이미 일반 회원으로 가입된 핸드폰번호입니다.';
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function signupProfileInSupabase(
  profile: UserProfile,
  options?: { skipPrecheck?: boolean }
): Promise<
  | { status: 'ok'; profile: UserProfile }
  | { status: 'duplicate'; message?: string }
  | { status: 'error'; message: string }
  | { status: 'unavailable' }
> {
  if (!supabase) return { status: 'unavailable' };
  try {
    if (!options?.skipPrecheck) {
      const dupCheck = await checkSignupDuplicatesInSupabase({
        id: profile.id,
        nickname: profile.nickname,
        phone: profile.phone,
        isArtist: Boolean(profile.isArtist),
      });
      if (dupCheck.status !== 'ok' && dupCheck.status !== 'unavailable') {
        return { status: 'duplicate', message: dupCheck.message };
      }
      if (dupCheck.status === 'unavailable') {
        return { status: 'error', message: '서버 연결 상태를 확인한 뒤 다시 시도해주세요.' };
      }
    }

    const passwordHash = await hashAccountPassword(profile.id, profile.pw || '');
    const accountType = profile.isArtist ? 'artist' : 'user';

    if (profile.isArtist) {
      // 작가 회원가입 -> artists 테이블에만 저장 (profiles에는 저장하지 않음, id는 DB gen_random_uuid() 자동 생성)
      const { data, error } = await supabase
        .from('artists')
        .insert([artistMemberToRow(profile, { omitIdIfMissing: true })])
        .select(SELF_ARTIST_PROFILE_SELECT_COLUMNS)
        .single();
      if (error) {
        if (error.code === '23505') {
          const msg = error.message || '';
          if (/핸드폰|phone/i.test(msg)) {
            return {
              status: 'duplicate',
              message: '이미 작가 회원으로 가입된 핸드폰번호입니다.',
            };
          }
          const isNickDup = /닉네임|nickname/i.test(msg);
          return {
            status: 'duplicate',
            message: isNickDup
              ? '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.'
              : '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.',
          };
        }
        console.warn('Supabase artist member insert error:', error.message);
        return { status: 'error', message: `작가 정보 저장 실패: ${error.message}` };
      }
      const { data: authOk, error: authErr } = await supabase.rpc('artpop_register_auth', {
        p_username: profile.id,
        p_password_hash: passwordHash,
        p_account_type: accountType,
      });
      if (authErr || authOk === false) {
        if (data?.id) {
          await supabase.from('artists').delete().eq('id', data.id);
        }
        if (authOk === false) {
          return { status: 'duplicate', message: '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' };
        }
        console.warn('Supabase artist auth register error:', authErr?.message);
        return { status: 'error', message: '작가 로그인 인증 저장 중 오류가 발생했습니다. 다시 시도해주세요.' };
      }
      return { status: 'ok', profile: data ? artistRowToProfile(data) : profile };
    }

    // 일반 유저 회원가입 -> profiles 테이블에만 저장 (pw, avatar 컬럼 제외)
    const { data, error } = await supabase
      .from('profiles')
      .insert([profileToRow(profile)])
      .select(SELF_PROFILE_SELECT_COLUMNS)
      .single();
    if (error) {
      if (error.code === '23505') {
        const msg = error.message || '';
        if (/핸드폰|phone/i.test(msg)) {
          return {
            status: 'duplicate',
            message: '이미 일반 회원으로 가입된 핸드폰번호입니다.',
          };
        }
        const isNickDup = /닉네임|nickname/i.test(msg);
        return {
          status: 'duplicate',
          message: isNickDup
            ? '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.'
            : '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.',
        };
      }
      console.warn('Supabase profile insert error:', error.message);
      return { status: 'error', message: `회원 정보 저장 실패: ${error.message}` };
    }
    const { data: authOk, error: authErr } = await supabase.rpc('artpop_register_auth', {
      p_username: profile.id,
      p_password_hash: passwordHash,
      p_account_type: accountType,
    });
    if (authErr || authOk === false) {
      if (data?.id) {
        await supabase.from('profiles').delete().eq('id', data.id);
      }
      if (authOk === false) {
        return { status: 'duplicate', message: '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' };
      }
      console.warn('Supabase profile auth register error:', authErr?.message);
      return { status: 'error', message: '회원 로그인 인증 저장 중 오류가 발생했습니다. 다시 시도해주세요.' };
    }
    return { status: 'ok', profile: data ? rowToProfile(data) : profile };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? `회원가입 저장 오류: ${err.message}` : '회원가입 저장 중 오류가 발생했습니다.',
    };
  }
}

export async function upsertProfileInSupabase(profile: UserProfile): Promise<void> {
  if (!supabase) return;
  try {
    if (profile.pw) {
      const passwordHash = await hashAccountPassword(profile.id, profile.pw);
      await supabase.rpc('artpop_register_auth', {
        p_username: profile.id,
        p_password_hash: passwordHash,
        p_account_type: profile.isArtist ? 'artist' : 'user',
      });
    }
    if (profile.isArtist) {
      // 기존 작가 행이 있으면 관리자 설정(hide_from_world_map, building_type, theme_color, pos_x/y, visitor_count)을 보존하고 프로필 컬럼만 갱신
      const { data: existing } = await supabase
        .from('artists')
        .select('id')
        .eq('user_id', profile.id)
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        const { error } = await supabase
          .from('artists')
          .update(artistMemberToUpdatePatch(profile))
          .eq('id', existing.id);
        if (error) console.warn('Supabase artist member update error:', error.message);
      } else {
        const { error } = await supabase
          .from('artists')
          .insert([artistMemberToRow(profile, { omitIdIfMissing: true })]);
        if (error) console.warn('Supabase artist member insert error:', error.message);
      }
      return;
    }
    const { error } = await supabase
      .from('profiles')
      .upsert([profileToRow(profile)], { onConflict: 'user_id' });
    if (error) console.warn('Supabase profile upsert error:', error.message);
  } catch {}
}

export interface ProfileUpdateResult {
  ok: boolean;
  error?: string;
  passwordChanged?: boolean;
}

export async function updateProfileInSupabase(
  username: string,
  partial: Partial<UserProfile>,
  isArtist = false,
  currentPw?: string
): Promise<ProfileUpdateResult> {
  if (!username) {
    return { ok: false, error: '로그인 계정 정보를 찾을 수 없습니다.' };
  }
  if (!supabase) {
    return { ok: true, passwordChanged: Boolean(partial.pw) };
  }
  let passwordChanged = false;
  try {
    // When changing password alongside nickname/phone simultaneously, validate uniqueness FIRST
    // so a duplicate conflict never leaves the password mutated while the profile row fails to save.
    if (partial.pw !== undefined && partial.pw !== '' && (partial.nickname !== undefined || partial.phone !== undefined)) {
      const targetNick = partial.nickname !== undefined ? String(partial.nickname).trim().toLowerCase() : null;
      const targetPhone = partial.phone !== undefined ? normalizePhoneDigits(partial.phone) : null;
      if (targetNick || targetPhone) {
        const { data: dupData, error: dupErr } = await supabase.rpc('artpop_check_member_duplicates', {
          p_user_id: null,
          p_nickname: targetNick || null,
          p_phone: targetPhone || null,
          p_is_artist: Boolean(isArtist),
          p_exclude_user_id: username.trim().toLowerCase(),
          p_exclude_artist_id: partial.artistId && isUuid(normalizeArtistUuid(partial.artistId)) ? normalizeArtistUuid(partial.artistId) : null,
        });
        if (!dupErr) {
          const dupRow = Array.isArray(dupData) ? dupData[0] : dupData;
          const dupField = String(dupRow?.dup_field || 'ok');
          if (dupField !== 'ok') {
            return {
              ok: false,
              passwordChanged: false,
              error: String(
                dupRow?.message ||
                  (dupField === 'nickname'
                    ? '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.'
                    : '이미 등록된 핸드폰번호입니다.')
              ),
            };
          }
        }
      }
    }

    if (partial.pw !== undefined && partial.pw !== '') {
      if (!currentPw) {
        return { ok: false, error: '비밀번호를 변경하려면 현재 비밀번호를 입력해주세요.' };
      }
      const curHash = await hashAccountPassword(username, currentPw);
      const newHash = await hashAccountPassword(username, partial.pw);
      const { data: pwChangedData, error: pwErr } = await supabase.rpc('artpop_change_password', {
        p_username: username,
        p_current_hash: curHash,
        p_new_hash: newHash,
      });
      if (pwErr) {
        console.warn('Supabase password change RPC error:', pwErr.message);
        return { ok: false, error: '비밀번호 변경 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.' };
      }
      if (!pwChangedData) {
        return { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' };
      }
      passwordChanged = true;
    }

    const patch: Record<string, any> = {};
    if (partial.name !== undefined) patch.name = partial.name;
    if (partial.nickname !== undefined) patch.nickname = partial.nickname;
    if (partial.email !== undefined) patch.email = partial.email;
    if (partial.phone !== undefined) patch.phone = partial.phone;
    if (partial.coins !== undefined) patch.coins = partial.coins;
    if (partial.diamonds !== undefined) patch.diamonds = partial.diamonds;
    if (partial.characterCustom !== undefined || partial.cubeDecor !== undefined) {
      patch.character_custom = packCharacterCustomWithDecor(partial.characterCustom, partial.cubeDecor);
    }
    if (partial.buildingName !== undefined) patch.building_name = partial.buildingName;
    if (partial.bio !== undefined) patch.bio = partial.bio;
    if (partial.statement !== undefined) patch.statement = partial.statement;

    if (isArtist) {
      if (partial.artistField !== undefined) patch.artist_field = partial.artistField;
      if (partial.attachmentName !== undefined) patch.attachment_name = partial.attachmentName;
      if (partial.attachmentSize !== undefined) patch.attachment_size = partial.attachmentSize;
      if (partial.snsLinks) {
        if (partial.snsLinks.instagram !== undefined) patch.instagram = partial.snsLinks.instagram;
        if (partial.snsLinks.youtube !== undefined) patch.youtube = partial.snsLinks.youtube;
        if (partial.snsLinks.homepage !== undefined) patch.homepage = partial.snsLinks.homepage;
      }
    } else if (partial.artistId !== undefined) {
      patch.cube_id = partial.artistId ? normalizeArtistUuid(partial.artistId) : null;
    }

    if (Object.keys(patch).length === 0) {
      return { ok: true, passwordChanged };
    }
    patch.updated_at = new Date().toISOString();

    const tableName = isArtist ? 'artists' : 'profiles';
    const { data, error } = await supabase
      .from(tableName)
      .update(patch)
      .eq('user_id', username)
      .select('user_id');

    if (error) {
      console.warn(`Supabase ${tableName} update error:`, error.code, error.message);
      const errMsgLower = String(error.message || '').toLowerCase();
      let friendly = '회원 정보 저장 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';
      if (error.code === '23505') {
        if (errMsgLower.includes('nickname')) {
          friendly = '이미 사용 중인 활동 닉네임입니다. 다른 닉네임을 입력해주세요.';
        } else if (errMsgLower.includes('phone')) {
          friendly = '이미 등록된 핸드폰번호입니다.';
        } else {
          friendly = '이미 사용 중인 회원 정보가 있습니다.';
        }
      }
      return {
        ok: false,
        passwordChanged,
        error: passwordChanged
          ? `비밀번호는 변경되었으나 프로필 저장에 실패했습니다: ${friendly}`
          : friendly,
      };
    }

    if (!data || data.length === 0) {
      return {
        ok: false,
        passwordChanged,
        error: passwordChanged
          ? '비밀번호는 변경되었으나 서버에서 회원 계정을 찾지 못해 프로필을 저장하지 못했습니다.'
          : '서버에서 회원 계정을 찾지 못해 저장하지 못했습니다. 다시 로그인 후 시도해주세요.',
      };
    }

    // 작가/일반 유저 모두 목록 캐시 무효화하되, 단건 캐시에 로드된 작품(artworks) 목록은 보존하면서 변경 필드만 인플레이스 반영
    memoryArtistsCache = null;
    memorySingleArtistCache.forEach((cached, key) => {
      const matchesUser =
        (cached.userId && cached.userId === username) ||
        (partial.artistId && normalizeArtistUuid(partial.artistId) === key);
      if (matchesUser) {
        const nextNick = partial.nickname || partial.name || cached.nickname || cached.name;
        memorySingleArtistCache.set(key, {
          ...cached,
          ...(partial.nickname !== undefined || partial.name !== undefined
            ? { name: nextNick, nickname: nextNick }
            : {}),
          ...(partial.buildingName !== undefined ? { buildingName: partial.buildingName } : {}),
          ...(partial.bio !== undefined ? { bio: partial.bio } : {}),
          ...(partial.statement !== undefined ? { statement: partial.statement } : {}),
          ...(partial.artistField !== undefined ? { artistField: partial.artistField } : {}),
          ...(partial.snsLinks !== undefined ? { snsLinks: partial.snsLinks } : {}),
          ...(partial.characterCustom !== undefined ? { characterCustom: partial.characterCustom } : {}),
          ...(partial.cubeDecor !== undefined ? { cubeDecor: partial.cubeDecor } : {}),
        });
      }
    });
    lastArtistsFetchAt = 0;
    lastArtistsFetchResult = null;
    return { ok: true, passwordChanged };
  } catch (err) {
    console.warn('Supabase profile update exception:', err);
    return {
      ok: false,
      passwordChanged,
      error: passwordChanged
        ? '비밀번호는 변경되었으나 네트워크 오류로 프로필 저장에 실패했습니다.'
        : '네트워크 오류로 회원 정보를 저장하지 못했습니다. 잠시 후 다시 시도해주세요.',
    };
  }
}

export async function deleteProfileFromSupabase(
  username: string,
  isArtist = false,
  currentPw?: string,
  cubeId?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !username) return { ok: true };
  try {
    if (isArtist) {
      // Delete uploaded artwork files from Supabase Storage before cascading artworks deletion
      const { data: artistRows } = await supabase
        .from('artists')
        .select('id')
        .eq('user_id', username);
      const ownedArtistIds = Array.isArray(artistRows) ? artistRows.map((r: any) => String(r.id)) : [];
      if (ownedArtistIds.length > 0) {
        const { data: awRows } = await supabase
          .from('artworks')
          .select('image_url')
          .in('artist_id', ownedArtistIds);
        if (Array.isArray(awRows)) {
          await Promise.all(
            awRows
              .map((r: any) => String(r?.image_url || ''))
              .filter(Boolean)
              .map((url) => deleteArtworkImageFromSupabaseStorage(url).catch(() => {}))
          );
        }
      }
      const { error } = await supabase.from('artists').delete().eq('user_id', username);
      if (error) {
        console.warn('Supabase artist member delete error:', error.message);
        return { ok: false, error: `회원탈퇴 처리에 실패했습니다: ${error.message}` };
      }
    } else {
      // 일반 유저가 생성한 개인 큐브가 있으면 고아 행이 남지 않도록 함께 정리 (기본 공용 큐브/카페/광장은 제외)
      let targetCubeId = cubeId ? normalizeArtistUuid(cubeId) : '';
      if (!targetCubeId) {
        const { data: profRow } = await supabase
          .from('profiles')
          .select('cube_id')
          .eq('user_id', username)
          .limit(1)
          .maybeSingle();
        if (profRow?.cube_id) targetCubeId = normalizeArtistUuid(String(profRow.cube_id));
      }
      const { error } = await supabase.from('profiles').delete().eq('user_id', username);
      if (error) {
        console.warn('Supabase profile delete error:', error.message);
        return { ok: false, error: `회원탈퇴 처리에 실패했습니다: ${error.message}` };
      }
      if (
        targetCubeId &&
        isUuid(targetCubeId) &&
        !USER_ROOM_UUIDS.has(targetCubeId) &&
        targetCubeId !== VILLAGE_CAFE_UUID &&
        targetCubeId !== VILLAGE_PLAZA_UUID &&
        targetCubeId !== BUBBLE_GALLERY_UUID
      ) {
        await Promise.all([
          supabase.from('sponsorships').delete().eq('artist_id', targetCubeId),
          supabase.from('artists').delete().eq('id', targetCubeId).is('user_id', null),
        ]);
      }
    }
    if (currentPw) {
      const curHash = await hashAccountPassword(username, currentPw);
      await supabase.rpc('artpop_delete_auth', {
        p_username: username,
        p_password_hash: curHash,
      });
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || '회원탈퇴 처리 중 오류가 발생했습니다.' };
  }
}

export async function adjustProfileCurrencyDeltaInSupabase(
  username: string,
  isArtist: boolean,
  delta: { coinsDelta?: number; diamondsDelta?: number }
): Promise<{ ok: boolean; coins?: number; diamonds?: number }> {
  if (!supabase || !username) return { ok: false };
  const tableName = isArtist ? 'artists' : 'profiles';
  try {
    const { data, error } = await supabase
      .from(tableName)
      .select('coins, diamonds')
      .eq('user_id', username)
      .maybeSingle();
    if (error || !data) return { ok: false };
    const patch: Record<string, number> = {};
    let nextCoins: number | undefined;
    let nextDiamonds: number | undefined;
    if (typeof delta.coinsDelta === 'number' && delta.coinsDelta !== 0) {
      nextCoins = Math.max(0, Number(data.coins ?? 0) + delta.coinsDelta);
      patch.coins = nextCoins;
    }
    if (typeof delta.diamondsDelta === 'number' && delta.diamondsDelta !== 0) {
      nextDiamonds = Math.max(0, Number(data.diamonds ?? 100) + delta.diamondsDelta);
      patch.diamonds = nextDiamonds;
    }
    if (Object.keys(patch).length === 0) return { ok: true };
    const { error: updErr } = await supabase.from(tableName).update(patch).eq('user_id', username);
    if (updErr) {
      console.warn('Supabase currency delta update error:', updErr.message);
      return { ok: false };
    }
    return { ok: true, coins: nextCoins, diamonds: nextDiamonds };
  } catch {
    return { ok: false };
  }
}

export function subscribeProfileRealtime(
  username: string,
  onProfileChange: (profile: UserProfile) => void,
  isArtist = false,
  onAccountDeleted?: () => void
): () => void {
  if (!supabase || !username || typeof window === 'undefined') return () => {};
  let disposed = false;
  let activeChannel: RealtimeChannel | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let lastResumeFetchAt = 0;
  const tableName = isArtist ? 'artists' : 'profiles';

  const catchUpFetch = (force = false) => {
    if (disposed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastResumeFetchAt < 3500) return;
    lastResumeFetchAt = now;
    fetchSingleProfileFromSupabase(username, isArtist)
      .then((fresh) => {
        if (!disposed && fresh) onProfileChange(fresh);
      })
      .catch(() => {});
  };

  const connect = () => {
    if (disposed || !supabase) return;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
    try {
      const channelName = nextUniqueChannelName(`artpop-account-${tableName}-${username}`);
      const ch = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: tableName, filter: `user_id=eq.${username}` },
          (payload) => {
            if (disposed) return;
            if (payload.new && typeof payload.new === 'object') {
              const row = payload.new as Record<string, any>;
              onProfileChange(isArtist ? artistRowToProfile(row) : rowToProfile(row));
            }
          }
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: tableName },
          (payload) => {
            if (disposed || !onAccountDeleted) return;
            const oldRow = (payload.old || {}) as Record<string, any>;
            const oldUid = String(oldRow.user_id || '').trim().toLowerCase();
            if (oldUid && oldUid === username.trim().toLowerCase()) {
              onAccountDeleted();
            } else if (!oldUid && oldRow.id) {
              // REPLICA IDENTITY DEFAULT 환경에서는 삭제 확인을 위해 서버 단건 조회로 검증
              fetchSingleProfileFromSupabase(username, isArtist)
                .then((stillExists) => {
                  if (!disposed && !stillExists) onAccountDeleted();
                })
                .catch(() => {});
            }
          }
        )
        .subscribe((status) => {
          if (disposed || activeChannel !== ch) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && activeChannel === ch && (typeof document === 'undefined' || !document.hidden)) {
                ensureRealtimeSocketConnected();
                connect();
                catchUpFetch(true);
              }
            }, 2500);
          }
        });
      activeChannel = ch;
    } catch {}
  };

  const handleResume = (ev?: Event) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const isPriorityWake = ev?.type === 'online' || ev?.type === 'pageshow';
    ensureRealtimeSocketConnected();
    if (!isRealtimeChannelHealthy(activeChannel)) {
      connect();
      catchUpFetch(true);
      return;
    }
    catchUpFetch(isPriorityWake);
  };

  connect();
  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  window.addEventListener('focus', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  return () => {
    disposed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('pageshow', handleResume);
    window.removeEventListener('focus', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase?.removeChannel(prev).catch(() => {});
    }
  };
}

// ================= ARTISTS & ARTWORKS (LIVE SUPABASE SYNC) =================
let hasAttemptedInitialSeed = false;
let memoryArtistsCache: Artist[] | null = null;
const MAX_SINGLE_ARTIST_CACHE = 60;
const memorySingleArtistCache = new Map<string, Artist>();

function setSingleArtistCache(id: string, artist: Artist): void {
  if (!id || !artist) return;
  if (memorySingleArtistCache.has(id)) {
    memorySingleArtistCache.delete(id);
  } else if (memorySingleArtistCache.size >= MAX_SINGLE_ARTIST_CACHE) {
    const oldestKey = memorySingleArtistCache.keys().next().value;
    if (oldestKey) memorySingleArtistCache.delete(oldestKey);
  }
  memorySingleArtistCache.set(id, artist);
}

function stripHeavyDataUrlsForStorage(artists: Artist[]): Artist[] {
  return artists.map((a) => {
    if (!Array.isArray(a.artworks) || a.artworks.length === 0) return a;
    const lightArtworks = a.artworks.filter((aw) => {
      const url = String(aw?.imageUrl || '');
      return !url.startsWith('data:') && url.length < 4096;
    });
    return lightArtworks.length === a.artworks.length ? a : { ...a, artworks: lightArtworks };
  });
}

export const getCachedSingleArtist = (artistId: string): Artist | null => {
  if (!artistId) return null;
  const resolvedId = normalizeArtistUuid(artistId);
  const direct = memorySingleArtistCache.get(resolvedId);
  if (direct) return direct;
  const all = getStoredArtists();
  return all.find((a) => a.id === resolvedId) || null;
};

export const getStoredArtists = (): Artist[] => {
  if (typeof window === 'undefined') return INITIAL_ARTISTS;
  if (memoryArtistsCache) return memoryArtistsCache;
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ARTISTS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        let migrated = false;
        const dedupMap = new Map<string, Artist>();
        parsed.forEach((a: Artist) => {
          if (!a || !a.id) return;
          const normId = normalizeArtistUuid(a.id);
          if (normId !== a.id) migrated = true;
          const normArtworks = Array.isArray(a.artworks)
            ? a.artworks.map((aw) => {
                const awAid = normalizeArtistUuid(aw.artistId || normId);
                if (awAid !== aw.artistId) migrated = true;
                return { ...aw, artistId: awAid };
              })
            : [];
          dedupMap.set(normId, { ...a, id: normId, artworks: normArtworks });
        });
        const normalized = Array.from(dedupMap.values());
        if (
          normalized.some((a: Artist) => a.isCafe) &&
          normalized.some((a: Artist) => a.isPlaza) &&
          normalized.some((a: Artist) => a.id === BUBBLE_GALLERY_UUID || a.isGrand)
        ) {
          memoryArtistsCache = normalized;
          if (migrated) {
            try {
              localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(stripHeavyDataUrlsForStorage(normalized)));
            } catch {}
          }
          return normalized;
        }
        const existingIds = new Set(normalized.map((a: Artist) => a.id));
        const missingDefaults = INITIAL_ARTISTS.filter((a) => !existingIds.has(a.id));
        const merged = [...normalized, ...missingDefaults];
        memoryArtistsCache = merged;
        try {
          localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(stripHeavyDataUrlsForStorage(merged)));
        } catch {}
        return merged;
      }
    }
  } catch (e) {
    console.warn('Failed to parse saved artists from localStorage', e);
  }
  memoryArtistsCache = INITIAL_ARTISTS;
  return INITIAL_ARTISTS;
};

let pendingArtistsPersistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingArtistsToPersist: Artist[] | null = null;
let pendingSponsorshipsPersistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSponsorshipsToPersist: { map: Record<string, SponsorshipRecord[]>; priorityArtistId?: string } | null = null;
let storageFlushListenersBound = false;

function persistArtistsNow(artists: Artist[]): void {
  if (typeof window === 'undefined') return;
  try {
    // When Supabase is active, strip large Base64 data URLs before persisting to localStorage
    // so directory cache never hits the 5MB browser quota and always stays fast & fresh.
    const toPersist = isSupabaseConfigured ? stripHeavyDataUrlsForStorage(artists) : artists;
    localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(toPersist));
  } catch {
    try {
      localStorage.setItem(STORAGE_KEYS.ARTISTS, JSON.stringify(stripHeavyDataUrlsForStorage(artists)));
    } catch (e) {
      console.error('Failed to save artists to localStorage', e);
    }
  }
}

function flushPendingStorageWrites(): void {
  if (pendingArtistsPersistTimer !== null) {
    clearTimeout(pendingArtistsPersistTimer);
    pendingArtistsPersistTimer = null;
  }
  if (pendingArtistsToPersist) {
    const snap = pendingArtistsToPersist;
    pendingArtistsToPersist = null;
    persistArtistsNow(snap);
  }
  if (pendingSponsorshipsPersistTimer !== null) {
    clearTimeout(pendingSponsorshipsPersistTimer);
    pendingSponsorshipsPersistTimer = null;
  }
  if (pendingSponsorshipsToPersist) {
    const snap = pendingSponsorshipsToPersist;
    pendingSponsorshipsToPersist = null;
    persistPrunedSponsorshipsNow(snap.map, snap.priorityArtistId);
  }
}

function ensureStorageFlushListeners(): void {
  if (storageFlushListenersBound || typeof window === 'undefined') return;
  storageFlushListenersBound = true;
  window.addEventListener('pagehide', flushPendingStorageWrites);
  window.addEventListener('beforeunload', flushPendingStorageWrites);
}

export const saveArtistsToStorage = (
  artists: Artist[],
  options?: { exactArtworkArtistId?: string; immediate?: boolean }
) => {
  if (typeof window === 'undefined') return;
  const exactAid = options?.exactArtworkArtistId ? normalizeArtistUuid(options.exactArtworkArtistId) : '';
  memoryArtistsCache = artists;
  const currentIds = new Set<string>();
  artists.forEach((a) => {
    if (!a?.id) return;
    currentIds.add(a.id);
    const existingSingle = memorySingleArtistCache.get(a.id);
    if ((exactAid && normalizeArtistUuid(a.id) === exactAid) || (Array.isArray(a.artworks) && a.artworks.length > 0)) {
      setSingleArtistCache(a.id, a);
    } else if (existingSingle) {
      setSingleArtistCache(a.id, {
        ...existingSingle,
        ...a,
        artworks: existingSingle.artworks,
      });
    }
  });
  Array.from(memorySingleArtistCache.keys()).forEach((cachedId) => {
    if (!currentIds.has(cachedId)) {
      memorySingleArtistCache.delete(cachedId);
    }
  });
  if (lastArtistsFetchResult) {
    lastArtistsFetchResult = artists;
  }
  if (options?.immediate) {
    if (pendingArtistsPersistTimer !== null) {
      clearTimeout(pendingArtistsPersistTimer);
      pendingArtistsPersistTimer = null;
    }
    pendingArtistsToPersist = null;
    persistArtistsNow(artists);
    return;
  }
  ensureStorageFlushListeners();
  pendingArtistsToPersist = artists;
  if (pendingArtistsPersistTimer !== null) {
    clearTimeout(pendingArtistsPersistTimer);
  }
  pendingArtistsPersistTimer = setTimeout(() => {
    pendingArtistsPersistTimer = null;
    const snap = pendingArtistsToPersist;
    pendingArtistsToPersist = null;
    if (snap) persistArtistsNow(snap);
  }, 150);
};

let inFlightArtistsFetch: Promise<Artist[]> | null = null;
let lastArtistsFetchAt = 0;
let lastArtistsFetchResult: Artist[] | null = null;
const ARTISTS_FETCH_CACHE_MS = 15000;

export async function fetchArtistsFromSupabase(
  force = false,
  options?: { includeArtworks?: boolean }
): Promise<Artist[]> {
  const localFallback = getStoredArtists();
  if (!supabase) return localFallback;
  const includeArtworks = Boolean(options?.includeArtworks);

  const now = Date.now();
  if (!force && !includeArtworks && lastArtistsFetchResult && now - lastArtistsFetchAt < ARTISTS_FETCH_CACHE_MS) {
    return lastArtistsFetchResult;
  }
  if (!includeArtworks && inFlightArtistsFetch) {
    return inFlightArtistsFetch;
  }

  const runFetch = (async () => {
    try {
      const [artistsRes, artworksRes, profileCubesRes] = await Promise.all([
        runArtistSelectWithPlotFallback((cols) =>
          supabase!.from('artists').select(cols).order('created_at', { ascending: true })
        ),
        includeArtworks
          ? supabase.from('artworks').select(ARTWORK_SELECT_COLUMNS).order('created_at', { ascending: true })
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .not('cube_id', 'is', null)
          .order('created_at', { ascending: true }),
      ]);
      if (artistsRes.error) {
        console.warn('Supabase fetch artists error:', artistsRes.error.message);
        return localFallback;
      }

      const dbArtists = artistsRes.data || [];
      const dbArtworks = (!artworksRes.error && artworksRes.data) ? artworksRes.data : [];
      const dbProfileCubes = (!profileCubesRes.error && profileCubesRes.data) ? profileCubesRes.data : [];
      const mappedProfileRooms = dbProfileCubes.map((row: any) => profileRowToUserRoom(row));
      const profileRoomIds = new Set(mappedProfileRooms.map((r) => r.id));

      // Seed initial galleries & artworks once when the Supabase artists table is empty
      if (dbArtists.length === 0 && !hasAttemptedInitialSeed) {
        hasAttemptedInitialSeed = true;
        try {
          await supabase.from('artists').upsert(INITIAL_ARTISTS.map(artistToRow), { onConflict: 'id' });
          const allInitialArtworks = INITIAL_ARTISTS.flatMap((a) => a.artworks.map(artworkToRow));
          if (allInitialArtworks.length > 0) {
            await supabase.from('artworks').upsert(allInitialArtworks, { onConflict: 'id' });
          }
          const seededWithRooms = [...INITIAL_ARTISTS, ...mappedProfileRooms];
          saveArtistsToStorage(seededWithRooms);
          lastArtistsFetchResult = seededWithRooms;
          lastArtistsFetchAt = Date.now();
          return seededWithRooms;
        } catch {}
        return localFallback;
      }

      const artworksByArtist = new Map<string, Artwork[]>();
      if (includeArtworks) {
        dbArtworks.forEach((row: any) => {
          const aw = rowToArtwork(row);
          const list = artworksByArtist.get(aw.artistId) || [];
          list.push(aw);
          artworksByArtist.set(aw.artistId, list);
        });
      }

      const localById = new Map<string, Artist>();
      localFallback.forEach((a) => localById.set(a.id, a));

      const mappedArtists: Artist[] = (dbArtists as any[])
        .map((row: any): Artist => {
          const normId = normalizeArtistUuid(String(row.id));
          const localMatch = memorySingleArtistCache.get(normId) || localById.get(normId);
          const preservedArtworks = includeArtworks
            ? (artworksByArtist.get(normId) || [])
            : (localMatch?.artworks || []);
          const base = rowToArtist(row, preservedArtworks);
          if (localMatch) {
            if (localMatch.isUserRoom && !base.isCafe && !base.isPlaza && !base.isGrand) base.isUserRoom = true;
            if (!base.artistField && localMatch.artistField) base.artistField = localMatch.artistField;
            if (!base.snsLinks?.instagram && !base.snsLinks?.youtube && !base.snsLinks?.homepage && localMatch.snsLinks) {
              base.snsLinks = localMatch.snsLinks;
            }
            if (!base.portfolioUrl && localMatch.portfolioUrl) base.portfolioUrl = localMatch.portfolioUrl;
            if (!base.characterCustom && localMatch.characterCustom) base.characterCustom = localMatch.characterCustom;
            if (!base.cubeDecor && localMatch.cubeDecor) base.cubeDecor = localMatch.cubeDecor;
          }
          return base;
        })
        // profiles 시트에 존재하는 일반 유저 큐브는 profiles 데이터(캐릭터 커스텀 포함)를 단일 진실 공급원으로 사용
        .filter((a) => !(profileRoomIds.has(a.id) && !a.isCafe && !a.isPlaza && !a.isGrand));

      // Ensure essential plaza/cafe/grand gallery are present + merge general-user cubes strictly from profiles
      const existingIds = new Set([...mappedArtists.map((a) => a.id), ...mappedProfileRooms.map((r) => r.id)]);
      const hasPlaza = mappedArtists.some((a) => a.isPlaza);
      const hasCafe = mappedArtists.some((a) => a.isCafe);
      const hasGrand = mappedArtists.some((a) => a.id === BUBBLE_GALLERY_UUID || a.isGrand);
      const missingEssentials = INITIAL_ARTISTS.filter(
        (a) =>
          (a.isPlaza && !hasPlaza && !existingIds.has(a.id)) ||
          (a.isCafe && !hasCafe && !existingIds.has(a.id)) ||
          ((a.id === BUBBLE_GALLERY_UUID || a.isGrand) && !hasGrand && !existingIds.has(a.id))
      );
      const merged = [...mappedArtists, ...mappedProfileRooms, ...missingEssentials];
      saveArtistsToStorage(merged);
      lastArtistsFetchResult = merged;
      lastArtistsFetchAt = Date.now();
      return merged;
    } catch (err) {
      console.warn('Supabase fetchArtists failed, using local cache', err);
      return localFallback;
    } finally {
      if (!includeArtworks) {
        inFlightArtistsFetch = null;
      }
    }
  })();

  if (!includeArtworks) {
    inFlightArtistsFetch = runFetch;
  }
  return runFetch;
}

// ================= ALWAYS-RANDOM USER / ARTIST ROOM PICKER (Shuffle-Bag) =================
function shuffleArrayInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export async function pickRandomRoomTarget(options: {
  kind: 'user' | 'artist';
  currentList?: Artist[];
  currentRoomId?: string | null;
  ownRoomId?: string | null;
}): Promise<{ picked: Artist | null; refreshedList: Artist[] }> {
  const { kind, currentList, currentRoomId, ownRoomId } = options;
  const filterPool = (list: Artist[]) =>
    kind === 'user'
      ? list.filter((a) => Boolean(a.isUserRoom) && !a.isPlaza && !a.isCafe && !a.isGrand)
      : list.filter((a) => !a.isUserRoom && !a.isPlaza && !a.isCafe && !a.isGrand && a.id !== BUBBLE_GALLERY_UUID);

  let all = Array.isArray(currentList) && currentList.length > 0 ? currentList : getStoredArtists();
  let matching = filterPool(all);

  // 이미 캐시에 충분한 방(2개 이상)이 있으면 네트워크 대기 없이 즉시 이동하고 백그라운드에서 최신 목록 갱신
  const isStale = Date.now() - lastArtistsFetchAt > 20000;
  if (supabase && matching.length <= 1) {
    lastArtistsFetchAt = 0; // force bypass short cache when pool seems tiny
    const fresh = await fetchArtistsFromSupabase(false);
    if (fresh.length > 0) {
      all = fresh;
      matching = filterPool(all);
    }
  } else if (supabase && isStale) {
    // Keep pool fresh in background without stalling random room click
    fetchArtistsFromSupabase(false).catch(() => {});
  }

  if (matching.length === 0) {
    return { picked: null, refreshedList: all };
  }

  const normCurId = currentRoomId ? normalizeArtistUuid(currentRoomId) : '';
  const normOwnId = ownRoomId ? normalizeArtistUuid(ownRoomId) : '';

  // Prefer rooms that are neither the currently open room nor the user's own room
  const notCurrent = normCurId ? matching.filter((a) => normalizeArtistUuid(a.id) !== normCurId) : matching;
  const baseCandidates = notCurrent.length > 0 ? notCurrent : matching;
  const notOwn = normOwnId
    ? baseCandidates.filter((a) => normalizeArtistUuid(a.id) !== normOwnId)
    : baseCandidates;
  const candidates = notOwn.length > 0 ? notOwn : baseCandidates;

  if (candidates.length === 1) {
    return { picked: candidates[0], refreshedList: all };
  }

  const byId = new Map<string, Artist>();
  candidates.forEach((a) => byId.set(normalizeArtistUuid(a.id), a));

  const bagKey = kind === 'user' ? 'oag_rand_bag_user_v1' : 'oag_rand_bag_artist_v1';
  const lastKey = kind === 'user' ? 'oag_rand_last_user_v1' : 'oag_rand_last_artist_v1';
  let bag: string[] = [];
  let lastPickedId = '';
  if (typeof window !== 'undefined') {
    try {
      const rawBag = sessionStorage.getItem(bagKey);
      if (rawBag) {
        const parsed = JSON.parse(rawBag);
        if (Array.isArray(parsed)) {
          bag = parsed.filter((id) => typeof id === 'string' && byId.has(id) && id !== normCurId);
        }
      }
      lastPickedId = sessionStorage.getItem(lastKey) || '';
    } catch {}
  }

  if (bag.length === 0) {
    bag = shuffleArrayInPlace(Array.from(byId.keys()));
    // Avoid picking the exact same room back-to-back across reshuffles
    if (bag.length > 1 && lastPickedId && bag[0] === lastPickedId) {
      const swapIdx = 1 + Math.floor(Math.random() * (bag.length - 1));
      const tmp = bag[0];
      bag[0] = bag[swapIdx];
      bag[swapIdx] = tmp;
    }
  }

  const pickedId = bag.shift() || '';
  const picked = byId.get(pickedId) || candidates[Math.floor(Math.random() * candidates.length)];

  if (typeof window !== 'undefined' && picked) {
    try {
      sessionStorage.setItem(bagKey, JSON.stringify(bag));
      sessionStorage.setItem(lastKey, normalizeArtistUuid(picked.id));
    } catch {}
  }

  return { picked, refreshedList: all };
}

export async function upsertArtistMetaToSupabase(
  artist: Artist
): Promise<{ ok: boolean; error?: string }> {
  // 일반 유저 큐브는 profiles 시트에만 저장 (artists 시트 중복 쓰기 원천 차단)
  if (artist.isUserRoom) return { ok: true };
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const resolvedId = normalizeArtistUuid(artist.id);
    // 회원 가입으로 생성된 기존 작가 계정(user_id 보유)은 실명(name) 및 관리자 로드맵 설정(hide_from_world_map, plot_code 등)을 덮어쓰지 않도록 전시 메타 컬럼만 안전하게 UPDATE
    if (artist.userId) {
      const packedCustom = packCharacterCustomWithDecor(artist.characterCustom, artist.cubeDecor);
      const safeMetaPatch: Record<string, any> = {
        nickname: artist.nickname || artist.name,
        bio: artist.bio ?? '',
        statement: artist.statement ?? '',
        theme_color: normalizeArtistRoofColor(artist.themeColor),
        building_type: normalizeArtistBuildingType(artist.buildingType, {
          isCafe: Boolean(artist.isCafe),
          isPlaza: Boolean(artist.isPlaza),
          isGrand: Boolean(artist.isGrand),
          id: resolvedId,
        }),
        building_name: artist.buildingName,
        updated_at: new Date().toISOString(),
      };
      if (packedCustom) safeMetaPatch.character_custom = packedCustom;
      const { data: updatedRows, error: updErr } = await supabase
        .from('artists')
        .update(safeMetaPatch)
        .eq('id', resolvedId)
        .select('id');
      if (updErr) {
        console.warn('Supabase artist safe meta update error:', updErr.message);
        return { ok: false, error: updErr.message };
      }
      if (updatedRows && updatedRows.length > 0) {
        memoryArtistsCache = null;
        const prevSingle = memorySingleArtistCache.get(resolvedId);
        if (prevSingle) {
          setSingleArtistCache(resolvedId, {
            ...prevSingle,
            ...artist,
            artworks:
              Array.isArray(artist.artworks) && artist.artworks.length > 0
                ? artist.artworks
                : prevSingle.artworks,
          });
        }
        return { ok: true };
      }
    }

    let { error: artistErr } = await supabase
      .from('artists')
      .upsert([artistToRow(artist)], { onConflict: 'id' });
    if (artistErr && artistsHasPlotCodeColumn && isMissingPlotCodeColumnError(artistErr)) {
      artistsHasPlotCodeColumn = false;
      const retry = await supabase.from('artists').upsert([artistToRow(artist)], { onConflict: 'id' });
      artistErr = retry.error;
    }
    if (artistErr) {
      console.warn('Supabase artist upsert error:', artistErr.message);
      return { ok: false, error: artistErr.message };
    }
    memoryArtistsCache = null;
    const prevSingleUpsert = memorySingleArtistCache.get(resolvedId);
    if (prevSingleUpsert) {
      setSingleArtistCache(resolvedId, {
        ...prevSingleUpsert,
        ...artist,
        artworks:
          Array.isArray(artist.artworks) && artist.artworks.length > 0
            ? artist.artworks
            : prevSingleUpsert.artworks,
      });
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
  // 일반 유저 큐브는 profiles 시트에만 저장 (artists 시트 중복 쓰기 원천 차단)
  if (artist.isUserRoom) return { ok: true };
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const metaRes = await upsertArtistMetaToSupabase(artist);
    if (!metaRes.ok) return metaRes;

    if (Array.isArray(artist.artworks) && artist.artworks.length > 0) {
      const safeArtworks = artist.artworks.filter(
        (aw) => !String(aw.imageUrl || '').trim().toLowerCase().startsWith('blob:')
      );
      if (safeArtworks.length > 0) {
        const { error: awErr } = await supabase
          .from('artworks')
          .upsert(safeArtworks.map(artworkToRow), { onConflict: 'id' });
        if (awErr) {
          console.warn('Supabase artworks upsert error:', awErr.message);
          return { ok: false, error: awErr.message };
        }
      }
    }
    return { ok: true };
  } catch (err) {
    console.warn('Supabase upsertArtist failed', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export const ARTWORK_STORAGE_BUCKET = 'artworks';

/**
 * Supabase Storage 'artworks' 버킷의 공개 URL에서 버킷 내부 파일 경로를 추출합니다.
 * 외부 URL이나 레거시 data:/blob: URL이면 null을 반환합니다.
 */
export function extractArtworkStoragePathFromUrl(imageUrl?: string | null): string | null {
  const raw = String(imageUrl || '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
  try {
    const parsed = new URL(raw);
    if (rawSupabaseUrl) {
      const configuredHost = new URL(rawSupabaseUrl).hostname.toLowerCase();
      if (parsed.hostname.toLowerCase() !== configuredHost) return null;
    }
    const markers = [
      `/storage/v1/object/public/${ARTWORK_STORAGE_BUCKET}/`,
      `/storage/v1/object/authenticated/${ARTWORK_STORAGE_BUCKET}/`,
      `/storage/v1/object/sign/${ARTWORK_STORAGE_BUCKET}/`,
    ];
    for (const marker of markers) {
      const idx = parsed.pathname.indexOf(marker);
      if (idx !== -1) {
        const encodedPath = parsed.pathname.slice(idx + marker.length).replace(/^\/+/, '');
        if (!encodedPath) return null;
        return encodedPath
          .split('/')
          .map((seg) => {
            try {
              return decodeURIComponent(seg);
            } catch {
              return seg;
            }
          })
          .join('/');
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 브라우저에서 WebP로 최적화 완료된 작품 이미지를 Supabase Storage('artworks' 버킷)에 업로드하고
 * 영구 공개 URL을 반환합니다.
 */
export async function uploadArtworkWebpToSupabaseStorage(
  artistId: string,
  webpFile: File,
  artworkId?: string
): Promise<{ ok: boolean; publicUrl?: string; storagePath?: string; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase가 설정되지 않아 작품 이미지를 업로드할 수 없습니다.' };
  }
  const normalizedType = (webpFile.type || '').toLowerCase();
  const isWebp = normalizedType === 'image/webp' || /\.webp$/i.test(webpFile.name || '');
  if (!isWebp) {
    return { ok: false, error: 'WebP 형식으로 변환된 이미지 파일만 Storage에 업로드할 수 있습니다.' };
  }

  const resolvedArtistId = normalizeArtistUuid(artistId || generateUuid());
  const safeArtKey = String(artworkId || generateUuid()).replace(/[^a-zA-Z0-9_-]/g, '') || 'art';
  const randSuffix = Math.random().toString(36).slice(2, 8);
  const storagePath = `${resolvedArtistId}/${safeArtKey}-${Date.now()}-${randSuffix}.webp`;

  try {
    const uploadPayload =
      webpFile.type === 'image/webp' && /\.webp$/i.test(webpFile.name)
        ? webpFile
        : new File([webpFile], `${safeArtKey}.webp`, { type: 'image/webp' });

    const { data, error } = await supabase.storage
      .from(ARTWORK_STORAGE_BUCKET)
      .upload(storagePath, uploadPayload, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      console.warn('Supabase Storage artwork upload error:', error.message);
      const lowerMsg = (error.message || '').toLowerCase();
      if (lowerMsg.includes('bucket') && lowerMsg.includes('not found')) {
        return {
          ok: false,
          error: "Supabase Storage에 'artworks' 버킷이 없습니다. supabase_schema.sql의 Storage 버킷 SQL을 실행해주세요.",
        };
      }
      if (lowerMsg.includes('row-level security') || lowerMsg.includes('policy')) {
        return {
          ok: false,
          error: "Supabase Storage 'artworks' 버킷 업로드 권한(RLS 정책)을 확인해주세요.",
        };
      }
      return { ok: false, error: `이미지 업로드 실패: ${error.message}` };
    }

    const finalPath = data?.path || storagePath;
    const { data: publicUrlData } = supabase.storage
      .from(ARTWORK_STORAGE_BUCKET)
      .getPublicUrl(finalPath);

    const publicUrl = publicUrlData?.publicUrl || '';
    if (!publicUrl) {
      return { ok: false, error: '업로드된 이미지의 공개 URL을 생성하지 못했습니다.' };
    }
    return { ok: true, publicUrl, storagePath: finalPath };
  } catch (err) {
    console.warn('Supabase Storage artwork upload exception:', err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : '이미지 업로드 중 알 수 없는 오류가 발생했습니다.',
    };
  }
}

/**
 * Supabase Storage('artworks' 버킷)에 저장된 기존 작품 이미지를 삭제합니다.
 * 버킷 경로가 아닌 URL(레거시 Base64/외부 링크)은 조용히 무시합니다.
 */
export async function deleteArtworkImageFromSupabaseStorage(
  imageUrl?: string | null
): Promise<{ ok: boolean; deletedPath?: string; error?: string }> {
  const storagePath = extractArtworkStoragePathFromUrl(imageUrl);
  if (!storagePath) return { ok: true };
  if (!supabase) return { ok: false, error: 'Supabase not configured' };

  try {
    const { error } = await supabase.storage
      .from(ARTWORK_STORAGE_BUCKET)
      .remove([storagePath]);
    if (error) {
      console.warn('Supabase Storage artwork delete error:', error.message, storagePath);
      return { ok: false, deletedPath: storagePath, error: error.message };
    }
    return { ok: true, deletedPath: storagePath };
  } catch (err) {
    console.warn('Supabase Storage artwork delete exception:', err);
    return {
      ok: false,
      deletedPath: storagePath,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export function invalidateSingleArtistCache(artistId?: string): void {
  lastArtistsFetchAt = 0;
  if (artistId) {
    memorySingleArtistCache.delete(normalizeArtistUuid(artistId));
  } else {
    memorySingleArtistCache.clear();
  }
}

export async function upsertArtworkToSupabase(
  artwork: Artwork
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  if (String(artwork.imageUrl || '').trim().toLowerCase().startsWith('blob:')) {
    return { ok: false, error: '임시 브라우저 blob URL은 DB에 저장할 수 없습니다.' };
  }
  try {
    const { error } = await supabase
      .from('artworks')
      .upsert([artworkToRow(artwork)], { onConflict: 'id' });
    if (error) {
      console.warn('Supabase artwork upsert error:', error.message);
      return { ok: false, error: error.message };
    }
    const resolvedAid = normalizeArtistUuid(artwork.artistId);
    const applyUpsertToArtList = (list: Artwork[] | undefined): Artwork[] => {
      const base = Array.isArray(list) ? list : [];
      return base.some((aw) => aw.id === artwork.id)
        ? base.map((aw) => (aw.id === artwork.id ? artwork : aw))
        : [...base, artwork];
    };
    const cachedSingle = memorySingleArtistCache.get(resolvedAid);
    if (cachedSingle) {
      memorySingleArtistCache.set(resolvedAid, {
        ...cachedSingle,
        artworks: applyUpsertToArtList(cachedSingle.artworks),
      });
    }
    if (lastArtistsFetchResult) {
      lastArtistsFetchResult = lastArtistsFetchResult.map((a) =>
        normalizeArtistUuid(a.id) === resolvedAid
          ? { ...a, artworks: applyUpsertToArtList(a.artworks) }
          : a
      );
    }
    broadcastArtworkChangeToRoom(resolvedAid, 'upsert', artwork.id);
    return { ok: true };
  } catch (err) {
    console.warn('Supabase upsertArtwork failed', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function deleteArtworkFromSupabase(
  artworkId: string,
  existingImageUrl?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!artworkId) return { ok: false, error: '삭제할 작품 ID가 없습니다.' };
  // 작가가 게시한 작품을 삭제해도 후원 시 남긴 방명록/후원 기록(sponsorships)은 삭제하지 않고 영구 보존
  if (!supabase) return { ok: true };
  try {
    let targetImageUrl = existingImageUrl || '';
    let affectedArtistId = '';
    if (!targetImageUrl) {
      const { data: existingRow } = await supabase
        .from('artworks')
        .select('artist_id, image_url')
        .eq('id', artworkId)
        .maybeSingle();
      if (existingRow?.image_url) {
        targetImageUrl = String(existingRow.image_url);
      }
      if (existingRow?.artist_id) {
        affectedArtistId = normalizeArtistUuid(String(existingRow.artist_id));
      }
    }
    const { error: awErr } = await supabase.from('artworks').delete().eq('id', artworkId);
    if (awErr) {
      console.warn('Supabase artwork delete error:', awErr.message);
      return { ok: false, error: `작품 삭제에 실패했습니다: ${awErr.message}` };
    }
    // 메모리 단건 캐시 및 전체 캐시에서도 즉시 제거 (마지막 작품 삭제 시 유령 잔존 방지)
    memorySingleArtistCache.forEach((cachedArtist, key) => {
      if (cachedArtist.artworks?.some((aw) => aw.id === artworkId)) {
        if (!affectedArtistId) affectedArtistId = key;
        memorySingleArtistCache.set(key, {
          ...cachedArtist,
          artworks: cachedArtist.artworks.filter((aw) => aw.id !== artworkId),
        });
      }
    });
    if (lastArtistsFetchResult) {
      lastArtistsFetchResult = lastArtistsFetchResult.map((a) => {
        if (a.artworks?.some((aw) => aw.id === artworkId)) {
          if (!affectedArtistId) affectedArtistId = normalizeArtistUuid(a.id);
          return { ...a, artworks: a.artworks.filter((aw) => aw.id !== artworkId) };
        }
        return a;
      });
    }
    if (affectedArtistId) {
      broadcastArtworkChangeToRoom(affectedArtistId, 'delete', artworkId);
    }
    if (targetImageUrl) {
      await deleteArtworkImageFromSupabaseStorage(targetImageUrl);
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || '작품 삭제 중 오류가 발생했습니다.' };
  }
}

const inFlightSingleArtistFetch = new Map<string, Promise<Artist | null>>();

// 단일 갤러리/작가 또는 일반 유저 큐브(profiles) 및 작품 단건 조회 (갤러리 진입 & Realtime 갱신 최적화)
export async function fetchSingleArtistFromSupabase(artistId: string): Promise<Artist | null> {
  if (!supabase || !artistId) return null;
  const resolvedId = normalizeArtistUuid(artistId);
  const existingReq = inFlightSingleArtistFetch.get(resolvedId);
  if (existingReq) return existingReq;

  const req = (async () => {
    try {
      const localList = getStoredArtists();
      const localMatch = memorySingleArtistCache.get(resolvedId) || localList.find((a) => a.id === resolvedId);
      const isKnownUserRoom = Boolean(localMatch?.isUserRoom);
      const isKnownFacility = Boolean(localMatch?.isCafe || localMatch?.isPlaza || resolvedId === VILLAGE_CAFE_UUID || resolvedId === VILLAGE_PLAZA_UUID);
      const isKnownArtistGallery = Boolean(localMatch && !isKnownUserRoom && !isKnownFacility);

      const queryArtworksImmediate = () =>
        supabase!
          .from('artworks')
          .select(ARTWORK_SELECT_COLUMNS)
          .eq('artist_id', resolvedId)
          .order('created_at', { ascending: true })
          .then((res) => {
            // Warm browser/WebGL artwork image downloads the instant artworks return (don't wait for artists/profiles!)
            if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
              preloadArtworkImages(res.data.map(rowToArtwork));
            }
            return res;
          });

      let base: Artist | null = null;
      if (isKnownUserRoom) {
        // 일반 유저 큐브는 profiles 1건만 조회 (artists/artworks 불필요 쿼리 생략)
        const profileRes = await supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .or(`cube_id.eq.${resolvedId},id.eq.${resolvedId}`)
          .limit(1)
          .maybeSingle();
        if (!profileRes.error && profileRes.data) {
          base = profileRowToUserRoom(profileRes.data);
        }
      } else if (isKnownFacility) {
        // 카페/광장은 artists 1건만 조회
        let artistRes = await supabase
          .from('artists')
          .select(getPublicArtistSelectColumns())
          .eq('id', resolvedId)
          .limit(1)
          .maybeSingle();
        if (artistRes.error && artistsHasPlotCodeColumn && isMissingPlotCodeColumnError(artistRes.error)) {
          artistsHasPlotCodeColumn = false;
          artistRes = await supabase
            .from('artists')
            .select(PUBLIC_ARTIST_SELECT_COLUMNS_BASE)
            .eq('id', resolvedId)
            .limit(1)
            .maybeSingle();
        }
        if (!artistRes.error && artistRes.data) {
          base = rowToArtist(artistRes.data, []);
        }
      } else if (isKnownArtistGallery) {
        // 작가 갤러리는 artists + artworks 2건만 병렬 조회 (불필요한 profiles 쿼리 생략)
        let [artistRes, artworksRes] = await Promise.all([
          supabase.from('artists').select(getPublicArtistSelectColumns()).eq('id', resolvedId).limit(1).maybeSingle(),
          queryArtworksImmediate(),
        ]);
        if (artistRes.error && artistsHasPlotCodeColumn && isMissingPlotCodeColumnError(artistRes.error)) {
          artistsHasPlotCodeColumn = false;
          artistRes = await supabase
            .from('artists')
            .select(PUBLIC_ARTIST_SELECT_COLUMNS_BASE)
            .eq('id', resolvedId)
            .limit(1)
            .maybeSingle();
        }
        const fetchedArtworks = (!artworksRes.error && Array.isArray(artworksRes.data))
          ? artworksRes.data.map(rowToArtwork)
          : [];
        if (!artistRes.error && artistRes.data) {
          base = rowToArtist(artistRes.data, fetchedArtworks);
        } else {
          const builtIn = INITIAL_ARTISTS.find((a) => a.id === resolvedId);
          if (builtIn) {
            base = { ...builtIn, artworks: fetchedArtworks };
          }
        }
      }

      // 미확인 방이거나 위 단건 조회에서 못 찾은 경우에만 전체 병렬 조회
      if (!base) {
        let [artistRes, artworksRes, profileRes] = await Promise.all([
          supabase.from('artists').select(getPublicArtistSelectColumns()).eq('id', resolvedId).limit(1).maybeSingle(),
          queryArtworksImmediate(),
          supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
            .or(`cube_id.eq.${resolvedId},id.eq.${resolvedId}`)
            .limit(1)
            .maybeSingle(),
        ]);
        if (artistRes.error && artistsHasPlotCodeColumn && isMissingPlotCodeColumnError(artistRes.error)) {
          artistsHasPlotCodeColumn = false;
          artistRes = await supabase
            .from('artists')
            .select(PUBLIC_ARTIST_SELECT_COLUMNS_BASE)
            .eq('id', resolvedId)
            .limit(1)
            .maybeSingle();
        }

        const fetchedArtworks = (!artworksRes.error && Array.isArray(artworksRes.data))
          ? artworksRes.data.map(rowToArtwork)
          : [];
        const artistData = !artistRes.error && artistRes.data ? (artistRes.data as Record<string, any>) : null;
        const hasRealArtistRow = Boolean(artistData);
        const preferArtistOverProfile =
          hasRealArtistRow &&
          (Boolean(artistData?.user_id) || fetchedArtworks.length > 0 || profileRes.error || !profileRes.data);

        if (preferArtistOverProfile && artistData) {
          base = rowToArtist(artistData, fetchedArtworks);
        } else if (!profileRes.error && profileRes.data) {
          base = profileRowToUserRoom(profileRes.data);
        } else if (artistData) {
          base = rowToArtist(artistData, fetchedArtworks);
        } else {
          const builtIn = INITIAL_ARTISTS.find((a) => a.id === resolvedId);
          if (builtIn) {
            base = { ...builtIn, artworks: fetchedArtworks };
          }
        }
      }
      if (!base) return null;
      // Start warming artwork images in browser/WebGL cache immediately while React/Three.js mounts
      if (base.artworks && base.artworks.length > 0) {
        preloadArtworkImages(base.artworks);
      }

      if (localMatch && !base.isUserRoom) {
        if (localMatch.isUserRoom && !base.isCafe && !base.isPlaza && !base.isGrand) base.isUserRoom = true;
        if (!base.artistField && localMatch.artistField) base.artistField = localMatch.artistField;
        if (!base.snsLinks?.instagram && !base.snsLinks?.youtube && !base.snsLinks?.homepage && localMatch.snsLinks) {
          base.snsLinks = localMatch.snsLinks;
        }
        if (!base.portfolioUrl && localMatch.portfolioUrl) base.portfolioUrl = localMatch.portfolioUrl;
        if (!base.characterCustom && localMatch.characterCustom) base.characterCustom = localMatch.characterCustom;
        if (!base.cubeDecor && localMatch.cubeDecor) base.cubeDecor = localMatch.cubeDecor;
      }
      setSingleArtistCache(base.id, base);
      const nextList = localList.some((a) => a.id === base!.id)
        ? localList.map((a) => (a.id === base!.id ? base! : a))
        : [...localList, base];
      saveArtistsToStorage(nextList, { exactArtworkArtistId: base.id });
      if (lastArtistsFetchResult) {
        lastArtistsFetchResult = lastArtistsFetchResult.some((a) => a.id === base!.id)
          ? lastArtistsFetchResult.map((a) => (a.id === base!.id ? base! : a))
          : [...lastArtistsFetchResult, base];
      }
      return base;
    } catch {
      return null;
    } finally {
      inFlightSingleArtistFetch.delete(resolvedId);
    }
  })();

  inFlightSingleArtistFetch.set(resolvedId, req);
  return req;
}

// 공개 프로필 정보 + 캐릭터 커스텀 단건 조회 (이메일·전화번호 등 개인정보 제외)
export interface PublicMemberProfileRecord {
  id: string;
  userId?: string;
  name: string;
  buildingName: string;
  isUserRoom: boolean;
  bio: string;
  statement: string;
  characterCustom?: CharacterCustom;
}

export async function fetchPublicMemberProfileFromSupabase(query: {
  id?: string;
  userId?: string;
  name?: string;
  isUserRoom?: boolean;
}): Promise<PublicMemberProfileRecord | null> {
  if (!supabase) return null;
  const rawId = String(query.id || '').trim();
  const rawUserId = String(query.userId || '').trim();
  const rawName = String(query.name || '').trim();

  const mapProfile = (row: Record<string, any>): PublicMemberProfileRecord => {
    const nick = String(row.nickname || row.name || row.user_id || rawName || '관람객');
    return {
      id: normalizeArtistUuid(String(row.cube_id || row.id)),
      userId: row.user_id ? String(row.user_id) : undefined,
      name: nick,
      buildingName: String(row.building_name || `${nick}의 큐브`),
      isUserRoom: true,
      bio: String(row.bio ?? ''),
      statement: String(row.statement || '방문을 환영합니다!'),
      characterCustom: extractCleanCharacterCustom(row.character_custom),
    };
  };

  const mapArtist = (row: Record<string, any>): PublicMemberProfileRecord => {
    const nick = String(row.nickname || row.name || row.user_id || rawName || '작가');
    return {
      id: normalizeArtistUuid(String(row.id)),
      userId: row.user_id ? String(row.user_id) : undefined,
      name: nick,
      buildingName: String(row.building_name || `${nick}의 갤러리`),
      isUserRoom: false,
      bio: String(row.bio ?? ''),
      statement: String(row.statement ?? ''),
      characterCustom: extractCleanCharacterCustom(row.character_custom),
    };
  };

  try {
    // 1) UUID(cube_id / profiles.id / artists.id) 정확 조회
    if (rawId && isUuid(rawId)) {
      const uuid = rawId.toLowerCase();
      const [profRes, artRes] = await Promise.all([
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .or(`cube_id.eq.${uuid},id.eq.${uuid}`)
          .limit(1)
          .maybeSingle(),
        runArtistSelectWithPlotFallback((cols) =>
          supabase!.from('artists').select(cols).eq('id', uuid).limit(1).maybeSingle()
        ),
      ]);
      if (!profRes.error && profRes.data) return mapProfile(profRes.data);
      if (
        !artRes.error &&
        artRes.data &&
        artRes.data.building_type !== 'cafe' &&
        artRes.data.building_type !== 'plaza_city'
      ) {
        return mapArtist(artRes.data);
      }
    }

    // 2) user_id 조회 (실시간 접속 피어 / 직접 ID 클릭 등)
    const candidateUserId =
      rawUserId ||
      (rawId && !isUuid(rawId) && rawId !== '__SELF__' && !rawId.startsWith('user-') && !rawId.startsWith('guest-')
        ? rawId
        : '');
    if (candidateUserId) {
      const [profRes, artRes] = await Promise.all([
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .eq('user_id', candidateUserId)
          .limit(1)
          .maybeSingle(),
        runArtistSelectWithPlotFallback((cols) =>
          supabase!.from('artists').select(cols).eq('user_id', candidateUserId).limit(1).maybeSingle()
        ),
      ]);
      if (query.isUserRoom === false && !artRes.error && artRes.data) return mapArtist(artRes.data);
      if (!profRes.error && profRes.data) return mapProfile(profRes.data);
      if (!artRes.error && artRes.data) return mapArtist(artRes.data);
    }

    // 3) 닉네임 / 이름 조회 (포스트잇 작성자·친구 목록·레거시 큐브 등)
    if (rawName) {
      const [profNickRes, artNickRes] = await Promise.all([
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .eq('nickname', rawName)
          .limit(1)
          .maybeSingle(),
        runArtistSelectWithPlotFallback((cols) =>
          supabase!
            .from('artists')
            .select(cols)
            .eq('nickname', rawName)
            .not('building_type', 'in', '("cafe","plaza_city")')
            .limit(1)
            .maybeSingle()
        ),
      ]);
      if (query.isUserRoom === false && !artNickRes.error && artNickRes.data) return mapArtist(artNickRes.data);
      if (!profNickRes.error && profNickRes.data) return mapProfile(profNickRes.data);
      if (!artNickRes.error && artNickRes.data) return mapArtist(artNickRes.data);

      // 실명(name)으로도 최종 확인
      const [profNameRes, artNameRes] = await Promise.all([
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_CUBE_SELECT_COLUMNS)
          .eq('name', rawName)
          .limit(1)
          .maybeSingle(),
        runArtistSelectWithPlotFallback((cols) =>
          supabase!
            .from('artists')
            .select(cols)
            .eq('name', rawName)
            .not('building_type', 'in', '("cafe","plaza_city")')
            .limit(1)
            .maybeSingle()
        ),
      ]);
      if (query.isUserRoom === false && !artNameRes.error && artNameRes.data) return mapArtist(artNameRes.data);
      if (!profNameRes.error && profNameRes.data) return mapProfile(profNameRes.data);
      if (!artNameRes.error && artNameRes.data) return mapArtist(artNameRes.data);
    }

    return null;
  } catch {
    return null;
  }
}

function hasArtistVisualChanged(cached: Artist | undefined, row: Record<string, any> | null | undefined): boolean {
  if (!cached || !row) return true;
  const nextVisible = row.hide_from_world_map === undefined ? !cached.hideFromWorldMap : Boolean(row.hide_from_world_map);
  const nextHideFromMap = !nextVisible;
  const nextNick = String(row.nickname || row.name || '');
  const nextBuilding = String(row.building_name || '') || `${nextNick}의 갤러리`;
  const cachedBuilding = String(cached.buildingName || '') || `${cached.nickname || cached.name}의 갤러리`;
  return (
    nextNick !== (cached.nickname || cached.name) ||
    nextBuilding !== cachedBuilding ||
    normalizeArtistBuildingType(row.building_type, { id: cached.id }) !== cached.buildingType ||
    normalizeArtistRoofColor(row.theme_color) !== cached.themeColor ||
    nextHideFromMap !== Boolean(cached.hideFromWorldMap) ||
    (normalizeSeoulPlotCode(row.plot_code) || '') !== (normalizeSeoulPlotCode(cached.plotCode) || '') ||
    Number(row.pos_x ?? 50) !== Number(cached.coordinates?.x ?? 50) ||
    Number(row.pos_y ?? 50) !== Number(cached.coordinates?.y ?? 50) ||
    String(row.bio ?? '') !== (cached.bio ?? '') ||
    String(row.statement ?? '') !== (cached.statement ?? '') ||
    String(row.artist_field ?? '') !== String(cached.artistField ?? '') ||
    String(row.instagram ?? '') !== String(cached.snsLinks?.instagram ?? '') ||
    String(row.youtube ?? '') !== String(cached.snsLinks?.youtube ?? '') ||
    String(row.homepage ?? '') !== String(cached.snsLinks?.homepage ?? '') ||
    JSON.stringify(extractCleanCharacterCustom(row.character_custom) || null) !== JSON.stringify(cached.characterCustom || null) ||
    JSON.stringify(extractCubeDecorFromRow(row) || null) !== JSON.stringify(cached.cubeDecor || null)
  );
}

function hasProfileCubeVisualChanged(cached: Artist | undefined, row: Record<string, any> | null | undefined): boolean {
  if (!cached || !row) return true;
  const nextNick = String(row.nickname || row.name || row.user_id || '');
  const nextBuilding = String(row.building_name || '') || `${nextNick}의 큐브`;
  const cachedBuilding = String(cached.buildingName || '') || `${cached.nickname || cached.name}의 큐브`;
  return (
    nextNick !== (cached.nickname || cached.name) ||
    nextBuilding !== cachedBuilding ||
    String(row.bio ?? '') !== (cached.bio ?? '') ||
    String(row.statement ?? '') !== (cached.statement ?? '') ||
    JSON.stringify(extractCleanCharacterCustom(row.character_custom) || null) !== JSON.stringify(cached.characterCustom || null) ||
    JSON.stringify(extractCubeDecorFromRow(row) || null) !== JSON.stringify(cached.cubeDecor || null)
  );
}

export function subscribeWorldMapRealtime(onChange: () => void): () => void {
  if (!supabase || typeof window === 'undefined') return () => {};
  let disposed = false;
  let activeChannel: RealtimeChannel | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let lastResumeAt = 0;

  const triggerDebounced = () => {
    if (disposed) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (disposed) return;
      lastArtistsFetchAt = 0;
      onChange();
    }, 450);
  };

  const connect = () => {
    if (disposed || !supabase) return;
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
    try {
      const ch = supabase
        .channel(nextUniqueChannelName('artpop-worldmap-db'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'artists' }, (payload) => {
          if (disposed) return;
          // 방문자 수(visitor_count), 코인/다이아(coins/diamonds) 등 비시각 컬럼 변경만으로 월드맵 전체 재조회 방지
          if (payload.eventType === 'UPDATE' && payload.new && typeof payload.new === 'object') {
            const row = payload.new as Record<string, any>;
            const rowId = normalizeArtistUuid(String(row.id || ''));
            const pool = lastArtistsFetchResult || getStoredArtists();
            const cached = pool.find((a) => a.id === rowId);
            if (cached && !hasArtistVisualChanged(cached, row)) {
              const nextVisitors = Number(row.visitor_count ?? cached.visitorCount);
              if (nextVisitors !== cached.visitorCount) {
                const updatedPool = pool.map((a) => (a.id === rowId ? { ...a, visitorCount: nextVisitors } : a));
                lastArtistsFetchResult = updatedPool;
                saveArtistsToStorage(updatedPool);
                try {
                  window.dispatchEvent(new CustomEvent('oag-artists-updated'));
                } catch {}
              }
              return;
            }
          }
          triggerDebounced();
        })
        // 일반 유저 큐브(profiles.cube_id) 생성·수정·삭제도 실시간 반영 (검색·랜덤 유저방 즉시 최신화)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (payload) => {
          if (disposed) return;
          const row = (payload.new || payload.old || {}) as Record<string, any>;
          if (payload.eventType === 'UPDATE' && payload.new && typeof payload.new === 'object') {
            const pool = lastArtistsFetchResult || getStoredArtists();
            if (!row.cube_id) {
              const rowUid = String(row.user_id || '').trim();
              const hadUserCube = Boolean(rowUid && pool.some((a) => a.isUserRoom && a.userId === rowUid));
              if (!hadUserCube) return;
            } else {
              const cubeId = normalizeArtistUuid(String(row.cube_id));
              const cached = pool.find((a) => a.id === cubeId);
              if (cached && !hasProfileCubeVisualChanged(cached, row)) {
                return;
              }
            }
          } else if (payload.eventType === 'INSERT' && !row.cube_id) {
            return;
          }
          triggerDebounced();
        })
        .subscribe((status) => {
          if (disposed || activeChannel !== ch) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && activeChannel === ch && (typeof document === 'undefined' || !document.hidden)) {
                ensureRealtimeSocketConnected();
                connect();
                triggerDebounced();
              }
            }, 2500);
          }
        });
      activeChannel = ch;
    } catch {}
  };

  const handleResume = (ev?: Event) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const isPriorityWake = ev?.type === 'online' || ev?.type === 'pageshow';
    ensureRealtimeSocketConnected();
    const unhealthy = !isRealtimeChannelHealthy(activeChannel);
    const now = Date.now();
    if (!isPriorityWake && !unhealthy && now - lastResumeAt < 3500) return;
    lastResumeAt = now;
    lastArtistsFetchAt = 0;
    if (unhealthy) connect();
    onChange();
  };

  connect();
  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  window.addEventListener('focus', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  return () => {
    disposed = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('pageshow', handleResume);
    window.removeEventListener('focus', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase?.removeChannel(prev).catch(() => {});
    }
  };
}

export function subscribeGalleryRealtime(
  artistId: string,
  callbacks: {
    onArtistOrArtworkChange: () => void;
    onSponsorshipChange: () => void;
    onSponsorshipInserted?: (record: SponsorshipRecord) => void;
    onSponsorshipDeleted?: (recordId: string) => void;
    hasArtworkId?: (artworkId: string) => boolean;
    hasSponsorshipId?: (recordId: string) => boolean;
  }
): () => void {
  if (!supabase || !artistId || typeof window === 'undefined') return () => {};
  const resolvedArtistId = normalizeArtistUuid(artistId);
  let disposed = false;
  let activeChannel: RealtimeChannel | null = null;
  let artistTimer: ReturnType<typeof setTimeout> | null = null;
  let sponsorTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let safetySyncInterval: ReturnType<typeof setInterval> | null = null;
  let lastResumeAt = 0;
  let hasSubscribedOnce = false;

  const triggerArtist = () => {
    if (disposed) return;
    if (artistTimer) clearTimeout(artistTimer);
    artistTimer = setTimeout(() => {
      artistTimer = null;
      if (disposed) return;
      lastArtistsFetchAt = 0;
      memorySingleArtistCache.delete(resolvedArtistId);
      callbacks.onArtistOrArtworkChange();
    }, 350);
  };
  const triggerSponsor = () => {
    if (disposed) return;
    if (sponsorTimer) clearTimeout(sponsorTimer);
    sponsorTimer = setTimeout(() => {
      sponsorTimer = null;
      if (disposed) return;
      callbacks.onSponsorshipChange();
    }, 300);
  };

  const connect = () => {
    if (disposed || !supabase) return;
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
    try {
      const channelName = nextUniqueChannelName(`artpop-gallery-db-${resolvedArtistId}`);
      const ch = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'artists', filter: `id=eq.${resolvedArtistId}` },
          (payload) => {
            if (disposed) return;
            if (payload.eventType === 'UPDATE' && payload.new && typeof payload.new === 'object') {
              const row = payload.new as Record<string, any>;
              const cached =
                memorySingleArtistCache.get(resolvedArtistId) ||
                (lastArtistsFetchResult || getStoredArtists()).find((a) => a.id === resolvedArtistId);
              if (cached && !hasArtistVisualChanged(cached, row)) {
                const nextVisitors = Number(row.visitor_count ?? cached.visitorCount);
                if (nextVisitors !== cached.visitorCount) {
                  const pool = lastArtistsFetchResult || getStoredArtists();
                  const updatedPool = pool.map((a) =>
                    a.id === resolvedArtistId ? { ...a, visitorCount: nextVisitors } : a
                  );
                  lastArtistsFetchResult = updatedPool;
                  saveArtistsToStorage(updatedPool);
                }
                return;
              }
            }
            triggerArtist();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'profiles', filter: `cube_id=eq.${resolvedArtistId}` },
          (payload) => {
            if (disposed) return;
            // 일반 유저의 coins/diamonds 등 비시각 변경만으로 3D 큐브 재조회 방지
            if (payload.eventType === 'UPDATE' && payload.new && typeof payload.new === 'object') {
              const row = payload.new as Record<string, any>;
              const cached =
                memorySingleArtistCache.get(resolvedArtistId) ||
                (lastArtistsFetchResult || getStoredArtists()).find((a) => a.id === resolvedArtistId);
              if (cached && !hasProfileCubeVisualChanged(cached, row)) {
                return;
              }
            }
            triggerArtist();
          }
        )
        // artworks는 서버 필터 누락(UUID/TEXT 포맷 불일치·REPLICA IDENTITY) 방지를 위해 무필터 구독 후 클라이언트에서 정규화 ID 매칭
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'artworks' },
          (payload) => {
            if (disposed) return;
            const newRow = (payload.new || {}) as Record<string, any>;
            const oldRow = (payload.old || {}) as Record<string, any>;
            const rawAid = newRow.artist_id || oldRow.artist_id || '';
            const rowArtistId = rawAid ? normalizeArtistUuid(String(rawAid)) : '';
            if (rowArtistId && rowArtistId !== resolvedArtistId) return;
            if (!rowArtistId && payload.eventType === 'DELETE') {
              const oldId = String(oldRow.id || '');
              if (oldId) {
                const cached =
                  memorySingleArtistCache.get(resolvedArtistId) ||
                  getStoredArtists().find((a) => a.id === resolvedArtistId);
                const belongsHere = callbacks.hasArtworkId
                  ? callbacks.hasArtworkId(oldId)
                  : cached
                    ? Boolean(cached.artworks?.some((aw) => aw.id === oldId))
                    : true;
                if (!belongsHere) return;
              }
            }
            triggerArtist();
          }
        )
        // sponsorships는 서버 필터 누락(UUID/TEXT 포맷 불일치·REPLICA IDENTITY) 방지를 위해 무필터 구독 후 클라이언트에서 정규화 ID 매칭
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sponsorships' },
          (payload) => {
            if (disposed) return;
            const newRow = (payload.new || {}) as Record<string, any>;
            const oldRow = (payload.old || {}) as Record<string, any>;
            const rawAid = newRow.artist_id || oldRow.artist_id || '';
            const rowArtistId = rawAid ? normalizeArtistUuid(String(rawAid)) : '';
            if (rowArtistId && rowArtistId !== resolvedArtistId) return;
            if (!rowArtistId && payload.eventType === 'DELETE') {
              const oldId = String(oldRow.id || '');
              if (oldId) {
                const belongsHere = callbacks.hasSponsorshipId
                  ? callbacks.hasSponsorshipId(oldId)
                  : getStoredSponsorships(resolvedArtistId).some((rec) => rec.id === oldId);
                if (!belongsHere) return;
              }
            }
            if (payload.eventType === 'INSERT' && newRow && newRow.id && callbacks.onSponsorshipInserted) {
              try {
                callbacks.onSponsorshipInserted(rowToSponsorship(newRow));
              } catch {}
            } else if (payload.eventType === 'DELETE' && oldRow && oldRow.id && callbacks.onSponsorshipDeleted) {
              try {
                callbacks.onSponsorshipDeleted(String(oldRow.id));
              } catch {}
            }
            triggerSponsor();
          }
        )
        .subscribe((status) => {
          if (disposed || activeChannel !== ch) return;
          if (status === 'SUBSCRIBED') {
            // 초기 핸드셰이크 구간 또는 재연결 직후 누락된 후원·작품·인테리어 기록을 즉시 캐치업
            if (hasSubscribedOnce) {
              triggerArtist();
            }
            hasSubscribedOnce = true;
            triggerSponsor();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && activeChannel === ch && (typeof document === 'undefined' || !document.hidden)) {
                ensureRealtimeSocketConnected();
                connect();
                triggerArtist();
                triggerSponsor();
              }
            }, 2500);
          }
        });
      activeChannel = ch;
    } catch {}
  };

  const handleResume = (ev?: Event) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const isPriorityWake = ev?.type === 'online' || ev?.type === 'pageshow';
    ensureRealtimeSocketConnected();
    const unhealthy = !isRealtimeChannelHealthy(activeChannel);
    const now = Date.now();
    if (!isPriorityWake && !unhealthy && now - lastResumeAt < 3500) return;
    lastResumeAt = now;
    memorySingleArtistCache.delete(resolvedArtistId);
    lastArtistsFetchAt = 0;
    if (unhealthy) connect();
    callbacks.onArtistOrArtworkChange();
    callbacks.onSponsorshipChange();
  };

  connect();
  // 모바일/방화벽 환경에서 WebSocket이 무음 정지되더라도 자동 복구하고 후원·작품·큐브설정을 안전 동기화
  let safetySyncTicks = 0;
  safetySyncInterval = setInterval(() => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    safetySyncTicks += 1;
    if (!isRealtimeChannelHealthy(activeChannel)) {
      ensureRealtimeSocketConnected();
      connect();
      memorySingleArtistCache.delete(resolvedArtistId);
      callbacks.onArtistOrArtworkChange();
    } else if (safetySyncTicks % 2 === 0) {
      // 30초마다 가벼운 단건 동기화로 PC↔모바일 작품/설정 불일치 0% 보장
      memorySingleArtistCache.delete(resolvedArtistId);
      callbacks.onArtistOrArtworkChange();
    }
    callbacks.onSponsorshipChange();
  }, 15000);
  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  window.addEventListener('focus', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  return () => {
    disposed = true;
    if (artistTimer) clearTimeout(artistTimer);
    if (sponsorTimer) clearTimeout(sponsorTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (safetySyncInterval) clearInterval(safetySyncInterval);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('pageshow', handleResume);
    window.removeEventListener('focus', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase?.removeChannel(prev).catch(() => {});
    }
  };
}

// ================= SPONSORSHIPS & GUESTBOOK =================
const MAX_CACHED_SPONSORSHIP_GALLERIES = 80;
const MAX_CACHED_SPONSORSHIPS_PER_GALLERY = 1000;
let memorySponsorshipsMap: Record<string, SponsorshipRecord[]> | null = null;
const inFlightSponsorshipPageFetches = new Map<string, Promise<SponsorshipPageResult>>();

function getMemorySponsorshipsMap(): Record<string, SponsorshipRecord[]> {
  if (memorySponsorshipsMap) return memorySponsorshipsMap;
  if (typeof window === 'undefined') return { ...INITIAL_SPONSORSHIPS };
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.SPONSORSHIPS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        memorySponsorshipsMap = parsed;
        return memorySponsorshipsMap!;
      }
    }
  } catch (e) {
    console.warn('Failed to parse saved sponsorships', e);
  }
  memorySponsorshipsMap = { ...INITIAL_SPONSORSHIPS };
  return memorySponsorshipsMap;
}

function persistPrunedSponsorshipsNow(
  all: Record<string, SponsorshipRecord[]>,
  priorityArtistId?: string
): void {
  if (typeof window === 'undefined') return;
  const persistWithLimits = (maxGalleries: number, maxPerGallery: number) => {
    const keys = Object.keys(all || {});
    const pruned: Record<string, SponsorshipRecord[]> = {};
    // Always retain any gallery that has permanent guestbook notes
    const guestbookKeys = keys.filter(
      (k) => Array.isArray(all[k]) && all[k].some((r) => r && r.itemType === 'guestbook')
    );
    const otherKeys = keys.filter((k) => !guestbookKeys.includes(k));
    const orderedKeys = Array.from(
      new Set([
        ...(priorityArtistId && keys.includes(priorityArtistId) ? [priorityArtistId] : []),
        ...guestbookKeys,
        ...otherKeys,
      ])
    );
    for (const k of orderedKeys.slice(0, maxGalleries)) {
      if (Array.isArray(all[k])) {
        const list = all[k];
        if (list.length <= maxPerGallery) {
          pruned[k] = list;
        } else {
          // Never drop written guestbook records when capping non-guestbook cache
          const gbItems = list.filter((r) => r && r.itemType === 'guestbook');
          const gbIds = new Set(gbItems.map((r) => r.id));
          const otherItems = list.filter((r) => r && !gbIds.has(r.id)).slice(0, Math.max(0, maxPerGallery - gbItems.length));
          pruned[k] = [...gbItems, ...otherItems].sort(
            (a, b) => (getSponsorshipTimestampMs(b) ?? 0) - (getSponsorshipTimestampMs(a) ?? 0)
          );
        }
      }
    }
    localStorage.setItem(STORAGE_KEYS.SPONSORSHIPS, JSON.stringify(pruned));
  };
  try {
    persistWithLimits(MAX_CACHED_SPONSORSHIP_GALLERIES, MAX_CACHED_SPONSORSHIPS_PER_GALLERY);
  } catch {
    try {
      persistWithLimits(25, 300);
    } catch {}
  }
}

function writePrunedSponsorshipsCache(
  all: Record<string, SponsorshipRecord[]>,
  priorityArtistId?: string
): void {
  if (typeof window === 'undefined') return;
  memorySponsorshipsMap = all;
  ensureStorageFlushListeners();
  pendingSponsorshipsToPersist = { map: all, priorityArtistId };
  if (pendingSponsorshipsPersistTimer !== null) {
    clearTimeout(pendingSponsorshipsPersistTimer);
  }
  pendingSponsorshipsPersistTimer = setTimeout(() => {
    pendingSponsorshipsPersistTimer = null;
    const snap = pendingSponsorshipsToPersist;
    pendingSponsorshipsToPersist = null;
    if (snap) persistPrunedSponsorshipsNow(snap.map, snap.priorityArtistId);
  }, 150);
}

export const getStoredSponsorships = (artistId: string): SponsorshipRecord[] => {
  const resolvedArtistId = artistId ? normalizeArtistUuid(artistId) : '';
  if (typeof window === 'undefined') return INITIAL_SPONSORSHIPS[resolvedArtistId] || INITIAL_SPONSORSHIPS[artistId] || [];
  const allMap = getMemorySponsorshipsMap();
  const cached: SponsorshipRecord[] =
    allMap[resolvedArtistId] ||
    allMap[artistId] ||
    INITIAL_SPONSORSHIPS[resolvedArtistId] ||
    INITIAL_SPONSORSHIPS[artistId] ||
    [];
  const unsynced = resolvedArtistId ? readUnsyncedSponsorshipsMap()[resolvedArtistId] || [] : [];
  if (unsynced.length === 0) return cached;
  const seen = new Set(cached.map((r) => r.id));
  const missingUnsynced = unsynced.filter((r) => !seen.has(r.id));
  if (missingUnsynced.length === 0) return cached;
  return [...missingUnsynced, ...cached].sort((a, b) => {
    const tA = getSponsorshipTimestampMs(a) ?? 0;
    const tB = getSponsorshipTimestampMs(b) ?? 0;
    return tB - tA;
  });
};

const UNSYNCED_SPONSORSHIPS_KEY = 'oag_unsynced_sponsorships_v1';
const inFlightSponsorshipInserts = new Map<string, Set<Promise<void>>>();

function readUnsyncedSponsorshipsMap(): Record<string, SponsorshipRecord[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(UNSYNCED_SPONSORSHIPS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeUnsyncedSponsorshipsMap(map: Record<string, SponsorshipRecord[]>) {
  if (typeof window === 'undefined') return;
  try {
    const cleaned: Record<string, SponsorshipRecord[]> = {};
    for (const [k, list] of Object.entries(map)) {
      if (Array.isArray(list) && list.length > 0) {
        // 작성된 방명록은 절대 잘리지 않도록 영구 보존 (비방명록만 과도한 누적 시 제한)
        const gbItems = list.filter((r) => r && r.itemType === 'guestbook');
        const gbIds = new Set(gbItems.map((r) => r.id));
        const otherItems = list.filter((r) => r && !gbIds.has(r.id)).slice(0, 120);
        cleaned[k] = [...gbItems, ...otherItems];
      }
    }
    localStorage.setItem(UNSYNCED_SPONSORSHIPS_KEY, JSON.stringify(cleaned));
  } catch {}
}

function markSponsorshipUnsynced(artistId: string, record: SponsorshipRecord) {
  const map = readUnsyncedSponsorshipsMap();
  const prev = Array.isArray(map[artistId]) ? map[artistId] : [];
  map[artistId] = [record, ...prev.filter((r) => r.id !== record.id)];
  writeUnsyncedSponsorshipsMap(map);
}

function markSponsorshipSynced(artistId: string, recordId: string) {
  const map = readUnsyncedSponsorshipsMap();
  if (!Array.isArray(map[artistId])) return;
  const next = map[artistId].filter((r) => r.id !== recordId);
  if (next.length === 0) delete map[artistId];
  else map[artistId] = next;
  writeUnsyncedSponsorshipsMap(map);
}

function normalizeSponsorWall(raw?: string): 'north' | 'east' | 'south' | 'west' {
  return raw === 'north' || raw === 'east' || raw === 'south' || raw === 'west' ? raw : 'north';
}

let sponsorshipsSupportsExtendedTypes = true;

function isSponsorshipItemTypeCheckError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || err.details || err.hint || '').toLowerCase();
  return (
    code === '23514' ||
    (msg.includes('check constraint') && (msg.includes('item_type') || msg.includes('sponsorships')))
  );
}

async function persistSponsorshipRowToSupabase(record: SponsorshipRecord): Promise<boolean> {
  if (!supabase) return false;
  const resolvedArtistId = normalizeArtistUuid(record.artistId);
  const safeWall = normalizeSponsorWall(record.wall);
  const safeWallPos = Number.isFinite(Number(record.wallPos)) ? Number(record.wallPos) : 0;
  const realArtworkId =
    record.artworkId &&
    record.artworkId !== 'guestbook-note' &&
    !record.artworkId.endsWith('-room')
      ? record.artworkId
      : null;

  const validCreatedAtIso =
    typeof record.createdAtIso === 'string' && record.createdAtIso.trim()
      ? record.createdAtIso.trim()
      : typeof record.createdAtMs === 'number' && Number.isFinite(record.createdAtMs) && record.createdAtMs > 0
      ? new Date(record.createdAtMs).toISOString()
      : undefined;

  const normalizedType = resolveSponsorshipItemType(record.itemType, record.itemEmoji);
  const canonicalEmoji = getCanonicalSponsorEmoji(normalizedType, record.itemEmoji);
  const isExtendedFloorProp = normalizedType === 'teddy' || normalizedType === 'monstera';

  const attemptInsertWithType = async (
    itemTypeToWrite: string
  ): Promise<{ ok: boolean; checkConstraintErr?: boolean }> => {
    const fullRow = {
      id: record.id,
      artist_id: resolvedArtistId,
      artwork_id: realArtworkId,
      artwork_title: record.artworkTitle || '',
      sender_nickname: record.senderNickname || '관람객',
      item_type: itemTypeToWrite,
      item_emoji: canonicalEmoji,
      message: record.message || '',
      wall: safeWall,
      wall_pos: safeWallPos,
      ...(validCreatedAtIso ? { created_at: validCreatedAtIso } : {}),
    };

    if (sponsorshipsHasWallColumns) {
      const { error } = await supabase!.from('sponsorships').insert([fullRow]);
      if (!error || error.code === '23505') {
        markSponsorshipSynced(resolvedArtistId, record.id);
        return { ok: true };
      }
      if (isSponsorshipItemTypeCheckError(error)) {
        return { ok: false, checkConstraintErr: true };
      }
      if (isMissingSponsorshipWallColumnError(error)) {
        sponsorshipsHasWallColumns = false;
      } else {
        console.warn('Supabase sponsorship insert error (retrying compatible payload):', error.code, error.message);
        // Fallback 1: If artwork_id triggers FK/UUID mismatch, retry with artwork_id = null while keeping wall/wall_pos
        if (realArtworkId !== null) {
          const { error: nullArtErr } = await supabase!
            .from('sponsorships')
            .insert([{ ...fullRow, artwork_id: null }]);
          if (!nullArtErr || nullArtErr.code === '23505') {
            markSponsorshipSynced(resolvedArtistId, record.id);
            return { ok: true };
          }
          if (isSponsorshipItemTypeCheckError(nullArtErr)) {
            return { ok: false, checkConstraintErr: true };
          }
          if (isMissingSponsorshipWallColumnError(nullArtErr)) {
            sponsorshipsHasWallColumns = false;
          }
        }
      }
    }

    // Fallback 2: Older DB schemas missing optional wall/wall_pos columns
    const minimalRow = {
      id: record.id,
      artist_id: resolvedArtistId,
      artwork_id: realArtworkId,
      artwork_title: record.artworkTitle || '',
      sender_nickname: record.senderNickname || '관람객',
      item_type: itemTypeToWrite,
      item_emoji: canonicalEmoji,
      message: record.message || '',
      ...(validCreatedAtIso ? { created_at: validCreatedAtIso } : {}),
    };
    const { error: retryErr } = await supabase!.from('sponsorships').insert([minimalRow]);
    if (!retryErr || retryErr.code === '23505') {
      markSponsorshipSynced(resolvedArtistId, record.id);
      return { ok: true };
    }
    if (isSponsorshipItemTypeCheckError(retryErr)) {
      return { ok: false, checkConstraintErr: true };
    }

    if (realArtworkId !== null) {
      const { error: retryNullErr } = await supabase!
        .from('sponsorships')
        .insert([{ ...minimalRow, artwork_id: null }]);
      if (!retryNullErr || retryNullErr.code === '23505') {
        markSponsorshipSynced(resolvedArtistId, record.id);
        return { ok: true };
      }
      if (isSponsorshipItemTypeCheckError(retryNullErr)) {
        return { ok: false, checkConstraintErr: true };
      }
    }

    console.warn('Supabase sponsorship retry insert error:', retryErr.code, retryErr.message);
    return { ok: false };
  };

  try {
    const primaryType =
      isExtendedFloorProp && !sponsorshipsSupportsExtendedTypes ? 'pot' : normalizedType;
    const primaryRes = await attemptInsertWithType(primaryType);
    if (primaryRes.ok) return true;

    // Older live Supabase DBs whose sponsorships_item_type_check lacks 'teddy'/'monstera':
    // store compatible item_type='pot' with canonical item_emoji ('🧸'/'🌿') so PC & Mobile decode identically!
    if (primaryRes.checkConstraintErr && isExtendedFloorProp && primaryType !== 'pot') {
      sponsorshipsSupportsExtendedTypes = false;
      const compatRes = await attemptInsertWithType('pot');
      return compatRes.ok;
    }

    return false;
  } catch (err) {
    console.warn('Supabase sponsorship insert exception, preserving in local unsynced queue:', err);
    return false;
  }
}

export interface SponsorshipPageResult {
  records: SponsorshipRecord[];
  hasMore: boolean;
  nextOffset: number;
}

let sponsorshipsHasWallColumns = true;

function isMissingSponsorshipWallColumnError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err.details || err.hint || '').toLowerCase();
  return (
    (String(err.code || '') === '42703' || msg.includes('does not exist') || msg.includes('schema cache')) &&
    (msg.includes('wall') || msg.includes('wall_pos'))
  );
}

export async function fetchSponsorshipsPageFromSupabase(
  artistId: string,
  options?: { offset?: number; limit?: number }
): Promise<SponsorshipPageResult> {
  const resolvedArtistId = artistId ? normalizeArtistUuid(artistId) : '';
  const safeOffset = Math.max(0, Math.floor(options?.offset ?? 0));
  const safeLimit = Math.max(1, Math.min(300, Math.floor(options?.limit ?? SPONSORSHIP_PAGE_LIMIT)));
  const localFallback = getStoredSponsorships(resolvedArtistId);

  const buildLocalPage = (): SponsorshipPageResult => {
    const sliced = localFallback.slice(safeOffset, safeOffset + safeLimit);
    return {
      records: sliced,
      hasMore: localFallback.length > safeOffset + safeLimit,
      nextOffset: safeOffset + sliced.length,
    };
  };

  if (!supabase || !resolvedArtistId) return buildLocalPage();
  const dedupeKey = `${resolvedArtistId}:${safeOffset}:${safeLimit}`;
  const existingInFlight = inFlightSponsorshipPageFetches.get(dedupeKey);
  if (existingInFlight) return existingInFlight;

  const runFetch = (async (): Promise<SponsorshipPageResult> => {
  try {
    if (safeOffset === 0) {
      // Wait for any in-flight sponsorship inserts on this room so quick room switches never read stale DB state
      const pendingSet = inFlightSponsorshipInserts.get(resolvedArtistId);
      if (pendingSet && pendingSet.size > 0) {
        await Promise.allSettled(Array.from(pendingSet));
      }

      // Retry any previously unsynced records for this room before reading page 0
      const unsyncedBefore = readUnsyncedSponsorshipsMap()[resolvedArtistId] || [];
      if (unsyncedBefore.length > 0) {
        await Promise.allSettled(unsyncedBefore.map((rec) => persistSponsorshipRowToSupabase(rec)));
      }
    }

    const queryPage = async (cols: string) =>
      supabase!
        .from('sponsorships')
        .select(cols)
        .eq('artist_id', resolvedArtistId)
        .order('created_at', { ascending: false })
        .range(safeOffset, safeOffset + safeLimit); // limit + 1개 조회로 다음 페이지 존재 여부 정확히 판별

    // 페이지 0 로드 시 최근 48시간 이내의 모든 3D 후원 아이템(비-방명록)을 함께 조회해 방명록이 25건 이상 쌓여도 3D 후원 아이템이 누락되지 않도록 보장
    const cutoff48hIso = new Date(Date.now() - SPONSOR_ITEM_LIFETIME_MS).toISOString();
    const queryActiveProps = async (cols: string) =>
      supabase!
        .from('sponsorships')
        .select(cols)
        .eq('artist_id', resolvedArtistId)
        .neq('item_type', 'guestbook')
        .gte('created_at', cutoff48hIso)
        .order('created_at', { ascending: false })
        .limit(200);

    const activeCols = sponsorshipsHasWallColumns ? SPONSORSHIP_SELECT_COLUMNS : SPONSORSHIP_SELECT_COLUMNS_MINIMAL;
    let [res, activePropsRes] = await Promise.all([
      queryPage(activeCols),
      safeOffset === 0 ? queryActiveProps(activeCols) : Promise.resolve({ data: null, error: null }),
    ]);
    if (
      sponsorshipsHasWallColumns &&
      (isMissingSponsorshipWallColumnError(res.error) || isMissingSponsorshipWallColumnError(activePropsRes.error))
    ) {
      sponsorshipsHasWallColumns = false;
      [res, activePropsRes] = await Promise.all([
        queryPage(SPONSORSHIP_SELECT_COLUMNS_MINIMAL),
        safeOffset === 0
          ? queryActiveProps(SPONSORSHIP_SELECT_COLUMNS_MINIMAL)
          : Promise.resolve({ data: null, error: null }),
      ]);
    }
    if (res.error) {
      console.warn('Supabase fetch sponsorships error:', res.error.message);
      return buildLocalPage();
    }

    const rawRows = Array.isArray(res.data) ? res.data : [];
    const hasMore = rawRows.length > safeLimit;
    const pageRows = hasMore ? rawRows.slice(0, safeLimit) : rawRows;
    const dbRecords = pageRows.map(rowToSponsorship);
    const activePropRecords =
      safeOffset === 0 && !activePropsRes.error && Array.isArray(activePropsRes.data)
        ? activePropsRes.data.map(rowToSponsorship)
        : [];

    if (safeOffset === 0) {
      const dbById = new Map<string, SponsorshipRecord>();
      dbRecords.forEach((r) => dbById.set(r.id, r));
      activePropRecords.forEach((r) => {
        if (!dbById.has(r.id)) dbById.set(r.id, r);
      });
      const mergedDbRecords = Array.from(dbById.values());
      const dbIds = new Set(mergedDbRecords.map((r) => r.id));
      // 아직 서버에 전송되지 않은 로컬 미동기화 큐만 병합 (삭제된 방명록이 로컬 캐시에서 부활하지 않도록 방지)
      const remainingUnsynced = (readUnsyncedSponsorshipsMap()[resolvedArtistId] || []).filter((r) => {
        if (dbIds.has(r.id)) {
          markSponsorshipSynced(resolvedArtistId, r.id);
          return false;
        }
        return true;
      });
      const records = [...remainingUnsynced, ...mergedDbRecords].sort((a, b) => {
        const tA = getSponsorshipTimestampMs(a) ?? 0;
        const tB = getSponsorshipTimestampMs(b) ?? 0;
        return tB - tA;
      });

      if (typeof window !== 'undefined') {
        try {
          const all = getMemorySponsorshipsMap();
          all[resolvedArtistId] = records;
          writePrunedSponsorshipsCache(all, resolvedArtistId);
        } catch {}
      }
      return {
        records,
        hasMore,
        nextOffset: dbRecords.length,
      };
    }

    // 페이지 2 이상 로드 시 기존 로컬 캐시에 중복 없이 추가
    if (typeof window !== 'undefined' && dbRecords.length > 0) {
      try {
        const all = getMemorySponsorshipsMap();
        const existing: SponsorshipRecord[] = Array.isArray(all[resolvedArtistId]) ? all[resolvedArtistId] : [];
        const existingIds = new Set(existing.map((r) => r.id));
        const appended = [...existing, ...dbRecords.filter((r) => !existingIds.has(r.id))].sort((a, b) => {
          const tA = getSponsorshipTimestampMs(a) ?? 0;
          const tB = getSponsorshipTimestampMs(b) ?? 0;
          return tB - tA;
        });
        all[resolvedArtistId] = appended;
        writePrunedSponsorshipsCache(all, resolvedArtistId);
      } catch {}
    }

    return {
      records: dbRecords,
      hasMore,
      nextOffset: safeOffset + dbRecords.length,
    };
  } catch {
    return buildLocalPage();
  } finally {
    inFlightSponsorshipPageFetches.delete(dedupeKey);
  }
  })();

  inFlightSponsorshipPageFetches.set(dedupeKey, runFetch);
  return runFetch;
}

export async function deleteSponsorshipRecord(
  artistId: string,
  recordId: string
): Promise<{ ok: boolean; error?: string }> {
  const resolvedArtistId = artistId ? normalizeArtistUuid(artistId) : '';
  if (!resolvedArtistId || !recordId) {
    return { ok: false, error: '삭제할 기록 정보를 찾을 수 없습니다.' };
  }

  if (supabase) {
    try {
      const { error } = await supabase
        .from('sponsorships')
        .delete()
        .eq('id', recordId)
        .eq('artist_id', resolvedArtistId);
      if (error) {
        console.warn('Supabase sponsorship delete error:', error.message);
        return { ok: false, error: '방명록 삭제 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.' };
      }
    } catch (err) {
      console.warn('Supabase sponsorship delete exception:', err);
      return { ok: false, error: '네트워크 오류로 방명록을 삭제하지 못했습니다.' };
    }
  }

  if (typeof window !== 'undefined') {
    markSponsorshipSynced(resolvedArtistId, recordId);
    try {
      const all = getMemorySponsorshipsMap();
      if (Array.isArray(all[resolvedArtistId])) {
        all[resolvedArtistId] = all[resolvedArtistId].filter((r: SponsorshipRecord) => r.id !== recordId);
        writePrunedSponsorshipsCache(all, resolvedArtistId);
      }
    } catch {}
    monthlyRankingsCacheAt = 0;
    // Broadcast deletion immediately so other PC/Mobile tabs remove it without 15s resurrection
    broadcastSponsorshipDeleteToRoom(resolvedArtistId, recordId);
    notifyGlobalSponsorshipChanged();
  }
  return { ok: true };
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
  const resolvedArtistId = normalizeArtistUuid(artistId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const safeWall = normalizeSponsorWall(wall);
  const safeWallPos = Number.isFinite(Number(wallPos)) ? Number(wallPos) : 0;
  const newRecord: SponsorshipRecord = {
    // Use standard UUID so both TEXT and UUID primary key schemas accept the record cleanly
    id: generateUuid(),
    artistId: resolvedArtistId,
    artworkId,
    artworkTitle,
    senderNickname,
    itemType: resolveSponsorshipItemType(itemType, itemEmoji),
    itemEmoji: getCanonicalSponsorEmoji(resolveSponsorshipItemType(itemType, itemEmoji), itemEmoji),
    message: message || '작가님의 멋진 창작을 온 마음으로 응원합니다!',
    wall: safeWall,
    wallPos: safeWallPos,
    createdAt: '방금 전',
    createdAtIso: nowIso,
    createdAtMs: nowMs,
  };

  // Update LocalStorage & unsynced queue immediately so room hops never lose the item
  let updatedArtworkCountObj:
    | (Artwork['sponsorshipCount'] & {
        _frameStyle?: string;
        _wallY?: number;
        _musicUrl?: string;
        _musicPlatform?: string;
        _isMusic?: boolean;
      })
    | null = null;
  if (typeof window !== 'undefined') {
    markSponsorshipUnsynced(resolvedArtistId, newRecord);
    if (itemType !== 'guestbook') {
      monthlyRankingsCacheAt = 0;
    }
    try {
      const allSponsorships = getMemorySponsorshipsMap();
      if (!allSponsorships[resolvedArtistId]) {
        allSponsorships[resolvedArtistId] = [];
      }
      allSponsorships[resolvedArtistId] = [newRecord, ...allSponsorships[resolvedArtistId]];
      writePrunedSponsorshipsCache(allSponsorships, resolvedArtistId);

      const artists = getStoredArtists();
      const updatedArtists = artists.map((art) => {
        if (art.id === resolvedArtistId) {
          const updatedArtworks = art.artworks.map((aw) => {
            if (aw.id === artworkId) {
              const nextCounts = {
                ...aw.sponsorshipCount,
                [itemType]: (aw.sponsorshipCount[itemType] || 0) + 1,
              };
              updatedArtworkCountObj = {
                ...nextCounts,
                ...(aw.frameStyle ? { _frameStyle: aw.frameStyle } : {}),
                ...(typeof aw.wallY === 'number' && Number.isFinite(aw.wallY) ? { _wallY: Number(aw.wallY.toFixed(3)) } : {}),
                ...(aw.musicUrl && aw.musicUrl.trim() ? { _musicUrl: aw.musicUrl.trim() } : {}),
                ...(aw.musicPlatform ? { _musicPlatform: aw.musicPlatform } : {}),
                ...(aw.isMusicArtwork || (aw.musicUrl && aw.musicUrl.trim()) ? { _isMusic: true } : {}),
              };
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

  // Broadcast immediately to all peers currently in the same cube (< 80ms, zero DB publication dependency)
  broadcastSponsorshipToRoom(resolvedArtistId, newRecord);
  notifyGlobalSponsorshipChanged(newRecord);

  // Persist to Supabase DB (sponsorships + artwork sponsorship_count) in parallel in the background
  // with an in-flight barrier so UI/3D placement is instantaneous (<16ms) while room switches remain 100% consistent!
  if (supabase) {
    const dbClient = supabase;
    const insertTask = (async () => {
      const tasks: Promise<unknown>[] = [
        persistSponsorshipRowToSupabase(newRecord).then((ok) => {
          if (ok) {
            // Re-broadcast once DB commit succeeds so peers who joined during the write also receive it
            broadcastSponsorshipToRoom(resolvedArtistId, newRecord);
            notifyGlobalSponsorshipChanged(newRecord);
          }
        }),
      ];
      if (artworkId && artworkId !== 'guestbook-note' && !artworkId.endsWith('-room')) {
        // Read latest server sponsorship_count JSONB first so we NEVER lose concurrent counts
        // or clobber _frameStyle / _wallY edited from another device!
        tasks.push(
          (async () => {
            try {
              const { data: freshAw, error: fetchErr } = await dbClient
                .from('artworks')
                .select('sponsorship_count')
                .eq('id', artworkId)
                .maybeSingle();
              if (fetchErr) return;
              const fallbackCounts = updatedArtworkCountObj as Record<string, any> | null;
              const baseJson: Record<string, any> =
                freshAw && freshAw.sponsorship_count && typeof freshAw.sponsorship_count === 'object'
                  ? { ...(freshAw.sponsorship_count as Record<string, any>) }
                  : fallbackCounts
                    ? { ...fallbackCounts }
                    : {};
              baseJson[itemType] = Number(baseJson[itemType] || 0) + 1;
              const { error: cntErr } = await dbClient
                .from('artworks')
                .update({ sponsorship_count: baseJson })
                .eq('id', artworkId);
              if (cntErr) console.warn('Supabase artwork sponsorship_count update error:', cntErr.message);
            } catch {}
          })()
        );
      }
      await Promise.allSettled(tasks);
    })();

    let roomSet = inFlightSponsorshipInserts.get(resolvedArtistId);
    if (!roomSet) {
      roomSet = new Set();
      inFlightSponsorshipInserts.set(resolvedArtistId, roomSet);
    }
    roomSet.add(insertTask);
    insertTask.finally(() => {
      roomSet?.delete(insertTask);
      if (roomSet && roomSet.size === 0) {
        inFlightSponsorshipInserts.delete(resolvedArtistId);
      }
    });
  }

  return newRecord;
};

// Increment visitor count once per session per gallery (prevents Realtime update storms on re-render)
const visitedGalleriesInSession = new Set<string>();

export const clearSessionVisitedGalleries = () => {
  visitedGalleriesInSession.clear();
};

export const flushUnsyncedSponsorshipsQueue = async (): Promise<void> => {
  if (!supabase || typeof window === 'undefined') return;
  try {
    const map = readUnsyncedSponsorshipsMap();
    const entries = Object.values(map).flat();
    if (entries.length === 0) return;
    await Promise.allSettled(entries.map((rec) => persistSponsorshipRowToSupabase(rec)));
  } catch {}
};

export const incrementVisitorCount = (artistId: string) => {
  if (typeof window === 'undefined' || !artistId) return;
  const resolvedArtistId = normalizeArtistUuid(artistId);
  if (visitedGalleriesInSession.has(resolvedArtistId)) return;
  visitedGalleriesInSession.add(resolvedArtistId);
  let isUserRoomTarget = false;
  const artists = getStoredArtists();
  const updated = artists.map((art) => {
    if (art.id === resolvedArtistId) {
      isUserRoomTarget = Boolean(art.isUserRoom);
      return { ...art, visitorCount: (art.visitorCount || 0) + 1 };
    }
    return art;
  });
  saveArtistsToStorage(updated);

  if (supabase && !isUserRoomTarget) {
    // Read authoritative visitor_count from Supabase before incrementing so waking mobile never clobbers PC visits
    // and direct URL entries with an empty local cache still increment properly!
    const dbClient = supabase;
    (async () => {
      try {
        const { data, error } = await dbClient
          .from('artists')
          .select('visitor_count')
          .eq('id', resolvedArtistId)
          .maybeSingle();
        if (error || !data) return;
        const authoritativeNext = Math.max(0, Number(data.visitor_count ?? 0)) + 1;
        const { error: updErr } = await dbClient
          .from('artists')
          .update({ visitor_count: authoritativeNext })
          .eq('id', resolvedArtistId);
        if (updErr) console.warn('Supabase visitor_count update error:', updErr.message);
      } catch {}
    })();
  }
};

// Ensure even non-logged-in mobile/PC sessions flush queued offline sponsorships when network returns
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushUnsyncedSponsorshipsQueue();
  });
}

// ================= GLOBAL ONLINE PRESENCE (실시간 로그인 접속 상태) =================
export interface OnlineMemberPresence {
  userId: string;
  artistId?: string;
  activeCubeId?: string;
  nickname: string;
  isArtist: boolean;
  sessionKey: string;
}

const GLOBAL_ONLINE_CHANNEL_NAME = 'artpop-global-online';
let globalOnlineChannel: RealtimeChannel | null = null;
let globalOnlineSessionKey = '';
let globalOnlineCurrentMember: { userId: string; artistId?: string; nickname: string; isArtist: boolean } | null = null;
let globalOnlineActiveCubeId: string | null = null;
let globalOnlineMembers: OnlineMemberPresence[] = [];
let globalOnlineReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let globalOnlineAuthBc: BroadcastChannel | null = null;
let globalOnlineUnloadBound = false;
const globalOnlineListeners = new Set<(members: OnlineMemberPresence[]) => void>();

export function setGlobalOnlineActiveCube(artistId: string | null): void {
  const nextCubeId = artistId ? normalizeArtistUuid(artistId) : null;
  if (globalOnlineActiveCubeId === nextCubeId) return;
  globalOnlineActiveCubeId = nextCubeId;
  if (globalOnlineChannel && globalOnlineChannelSubscribed && globalOnlineCurrentMember) {
    const cur = globalOnlineCurrentMember;
    globalOnlineChannel
      .track({
        userId: cur.userId,
        artistId: cur.artistId || '',
        activeCubeId: globalOnlineActiveCubeId || '',
        nickname: cur.nickname,
        isArtist: cur.isArtist,
        onlineAt: Date.now(),
      })
      .catch(() => {});
    rebuildGlobalOnlineMembersFromChannel(globalOnlineChannel);
  }
}

export function getActiveLiveCubeIdsFromPresence(): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < globalOnlineMembers.length; i++) {
    const m = globalOnlineMembers[i];
    if (m.activeCubeId) ids.add(normalizeArtistUuid(m.activeCubeId));
  }
  if (globalOnlineActiveCubeId) ids.add(globalOnlineActiveCubeId);
  return ids;
}

function notifyGlobalOnlineListeners() {
  const snapshot = [...globalOnlineMembers];
  globalOnlineListeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {}
  });
}

let lastGlobalOnlineSig = '';

function rebuildGlobalOnlineMembersFromChannel(ch: RealtimeChannel | null) {
  const nextList: OnlineMemberPresence[] = [];
  const seenKeys = new Set<string>();
  if (ch) {
    try {
      const state = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
      Object.entries(state || {}).forEach(([key, metas]) => {
        const list = Array.isArray(metas) ? metas : [];
        const latest = list[list.length - 1];
        if (!latest) return;
        const userId = String(latest.userId || '').trim();
        const nickname = String(latest.nickname || '').trim();
        const artistId = latest.artistId ? normalizeArtistUuid(String(latest.artistId)) : '';
        const activeCubeId = latest.activeCubeId ? normalizeArtistUuid(String(latest.activeCubeId)) : '';
        if (!userId && !nickname) return;
        const dedupKey = userId ? `u:${userId.toLowerCase()}` : `k:${key}`;
        if (seenKeys.has(dedupKey)) {
          // If the same user has 2 devices (PC + Mobile) and one is inside their cube, preserve activeCubeId!
          if (activeCubeId) {
            const existing = nextList.find((m) => `u:${m.userId.toLowerCase()}` === dedupKey);
            if (existing && !existing.activeCubeId) existing.activeCubeId = activeCubeId;
          }
          return;
        }
        seenKeys.add(dedupKey);
        nextList.push({
          userId,
          artistId: artistId || undefined,
          activeCubeId: activeCubeId || undefined,
          nickname: nickname || userId,
          isArtist: Boolean(latest.isArtist),
          sessionKey: key,
        });
      });
    } catch {}
  }
  if (globalOnlineCurrentMember?.userId) {
    const selfDedup = `u:${globalOnlineCurrentMember.userId.toLowerCase()}`;
    if (!seenKeys.has(selfDedup)) {
      nextList.push({
        userId: globalOnlineCurrentMember.userId,
        artistId: globalOnlineCurrentMember.artistId,
        activeCubeId: globalOnlineActiveCubeId || undefined,
        nickname: globalOnlineCurrentMember.nickname,
        isArtist: globalOnlineCurrentMember.isArtist,
        sessionKey: globalOnlineSessionKey || selfDedup,
      });
    } else if (globalOnlineActiveCubeId) {
      const existing = nextList.find((m) => `u:${m.userId.toLowerCase()}` === selfDedup);
      if (existing && !existing.activeCubeId) existing.activeCubeId = globalOnlineActiveCubeId;
    }
  }
  const nextSig = nextList
    .map((m) => `${m.userId.toLowerCase()}:${m.nickname}:${m.artistId || ''}:${m.activeCubeId || ''}`)
    .sort()
    .join('|');
  globalOnlineMembers = nextList;
  if (nextSig !== lastGlobalOnlineSig) {
    lastGlobalOnlineSig = nextSig;
    notifyGlobalOnlineListeners();
  }
}

function handleGlobalOnlineUnload() {
  if (globalOnlineChannel) {
    try {
      globalOnlineChannel.untrack();
    } catch {}
  }
}

export function stopGlobalOnlinePresence(): void {
  const prevUserId = globalOnlineCurrentMember?.userId || '';
  globalOnlineCurrentMember = null;
  globalOnlineActiveCubeId = null;
  if (globalOnlineReconnectTimer) {
    clearTimeout(globalOnlineReconnectTimer);
    globalOnlineReconnectTimer = null;
  }
  if (globalOnlineAuthBc) {
    try {
      globalOnlineAuthBc.close();
    } catch {}
    globalOnlineAuthBc = null;
  }
  if (typeof window !== 'undefined' && globalOnlineUnloadBound) {
    window.removeEventListener('beforeunload', handleGlobalOnlineUnload);
    window.removeEventListener('pagehide', handleGlobalOnlineUnload);
    window.removeEventListener('pageshow', handleGlobalOnlineResume);
    window.removeEventListener('focus', handleGlobalOnlineResume);
    window.removeEventListener('online', handleGlobalOnlineResume);
    document.removeEventListener('visibilitychange', handleGlobalOnlineResume);
    globalOnlineUnloadBound = false;
  }
  const ch = globalOnlineChannel;
  globalOnlineChannel = null;
  globalOnlineChannelSubscribed = false;
  if (ch && supabase) {
    try {
      Promise.resolve(ch.untrack())
        .catch(() => {})
        .finally(() => {
          try {
            supabase?.removeChannel(ch);
          } catch {}
        });
    } catch {
      try {
        supabase.removeChannel(ch);
      } catch {}
    }
  }
  if (prevUserId) {
    const lowerPrev = prevUserId.toLowerCase();
    globalOnlineMembers = globalOnlineMembers.filter((m) => m.userId.toLowerCase() !== lowerPrev);
    lastGlobalOnlineSig = '';
    notifyGlobalOnlineListeners();
  }
}

let globalOnlineChannelSubscribed = false;
let globalOnlineConnectInFlight = false;
let globalOnlineConnectFn: (() => void) | null = null;

function handleGlobalOnlineResume() {
  if (typeof document !== 'undefined' && document.hidden) return;
  void flushUnsyncedSponsorshipsQueue();
  if (!globalOnlineCurrentMember || !supabase) return;
  ensureRealtimeSocketConnected();
  if (globalOnlineChannel && globalOnlineChannelSubscribed && isRealtimeChannelHealthy(globalOnlineChannel)) {
    const cur = globalOnlineCurrentMember;
    globalOnlineChannel
      .track({
        userId: cur.userId,
        artistId: cur.artistId || '',
        activeCubeId: globalOnlineActiveCubeId || '',
        nickname: cur.nickname,
        isArtist: cur.isArtist,
        onlineAt: Date.now(),
      })
      .catch(() => {});
    rebuildGlobalOnlineMembersFromChannel(globalOnlineChannel);
  } else if (!globalOnlineConnectInFlight && globalOnlineConnectFn) {
    // Recover dead/stuck channel after mobile sleep, pagehide/pageshow, or Wi-Fi <-> LTE handoff
    const staleCh = globalOnlineChannel;
    globalOnlineChannel = null;
    globalOnlineChannelSubscribed = false;
    if (staleCh) {
      supabase.removeChannel(staleCh).catch(() => {}).finally(() => {
        if (globalOnlineCurrentMember && !globalOnlineChannel && globalOnlineConnectFn) {
          globalOnlineConnectFn();
        }
      });
    } else {
      globalOnlineConnectFn();
    }
  }
}

export function startGlobalOnlinePresence(member: {
  userId: string;
  artistId?: string;
  nickname: string;
  isArtist?: boolean;
}): () => void {
  if (typeof window === 'undefined' || !member?.userId) return () => {};
  const cleanUserId = String(member.userId).trim();
  const cleanArtistId = member.artistId ? normalizeArtistUuid(member.artistId) : undefined;
  const cleanNickname = String(member.nickname || cleanUserId).trim();
  const nextMember = {
    userId: cleanUserId,
    artistId: cleanArtistId,
    nickname: cleanNickname,
    isArtist: Boolean(member.isArtist),
  };

  const prevUserId = globalOnlineCurrentMember?.userId || '';
  globalOnlineCurrentMember = nextMember;

  if (!globalOnlineUnloadBound) {
    window.addEventListener('beforeunload', handleGlobalOnlineUnload);
    window.addEventListener('pagehide', handleGlobalOnlineUnload);
    window.addEventListener('pageshow', handleGlobalOnlineResume);
    window.addEventListener('focus', handleGlobalOnlineResume);
    window.addEventListener('online', handleGlobalOnlineResume);
    document.addEventListener('visibilitychange', handleGlobalOnlineResume);
    globalOnlineUnloadBound = true;
  }

  if (!globalOnlineAuthBc && 'BroadcastChannel' in window) {
    try {
      globalOnlineAuthBc = new BroadcastChannel('artpop-auth-sync');
      globalOnlineAuthBc.onmessage = (ev) => {
        if (ev.data?.type === 'logout' && ev.data?.userId) {
          const outId = String(ev.data.userId).toLowerCase();
          globalOnlineMembers = globalOnlineMembers.filter((m) => m.userId.toLowerCase() !== outId);
          lastGlobalOnlineSig = '';
          notifyGlobalOnlineListeners();
        }
      };
    } catch {}
  }

  if (!supabase) {
    rebuildGlobalOnlineMembersFromChannel(null);
    return () => {};
  }

  // 이미 같은 계정으로 구독 완료된 건강한 채널이 열려 있으면 트랙 payload만 최신화
  if (globalOnlineChannel && prevUserId === cleanUserId && isRealtimeChannelHealthy(globalOnlineChannel)) {
    if (globalOnlineChannelSubscribed) {
      globalOnlineChannel
        .track({
          userId: nextMember.userId,
          artistId: nextMember.artistId || '',
          activeCubeId: globalOnlineActiveCubeId || '',
          nickname: nextMember.nickname,
          isArtist: nextMember.isArtist,
          onlineAt: Date.now(),
        })
        .catch(() => {});
      rebuildGlobalOnlineMembersFromChannel(globalOnlineChannel);
    }
    return () => {};
  }

  // 계정이 바뀌었거나 첫 연결이면 이전 채널 정리 후 새로 구독
  const prevCh = globalOnlineChannel;
  globalOnlineChannel = null;
  globalOnlineChannelSubscribed = false;
  globalOnlineSessionKey = `${cleanUserId}:${Math.random().toString(36).slice(2, 8)}`;

  const connect = async () => {
    if (!supabase || !globalOnlineCurrentMember || globalOnlineConnectInFlight) return;
    globalOnlineConnectInFlight = true;
    try {
      if (prevCh) {
        try {
          await prevCh.untrack().catch(() => {});
          await supabase.removeChannel(prevCh).catch(() => {});
        } catch {}
      }
      await removeStaleChannelsByNameAsync(GLOBAL_ONLINE_CHANNEL_NAME);
      if (!supabase || !globalOnlineCurrentMember) return;
      const ch = supabase.channel(GLOBAL_ONLINE_CHANNEL_NAME, {
        config: {
          presence: { key: globalOnlineSessionKey },
        },
      });
      globalOnlineChannel = ch;
      globalOnlineChannelSubscribed = false;
      ch.on('presence', { event: 'sync' }, () => {
        if (globalOnlineChannel === ch) rebuildGlobalOnlineMembersFromChannel(ch);
      })
        .on('presence', { event: 'join' }, () => {
          if (globalOnlineChannel === ch) rebuildGlobalOnlineMembersFromChannel(ch);
        })
        .on('presence', { event: 'leave' }, () => {
          if (globalOnlineChannel === ch) rebuildGlobalOnlineMembersFromChannel(ch);
        })
        .subscribe((status) => {
          if (globalOnlineChannel !== ch || !globalOnlineCurrentMember) return;
          if (status === 'SUBSCRIBED') {
            globalOnlineChannelSubscribed = true;
            // 연결 도중 닉네임·artistId·activeCubeId가 바뀌었을 수 있으므로 항상 최신 상태를 트랙
            const latest = globalOnlineCurrentMember;
            ch.track({
              userId: latest.userId,
              artistId: latest.artistId || '',
              activeCubeId: globalOnlineActiveCubeId || '',
              nickname: latest.nickname,
              isArtist: latest.isArtist,
              onlineAt: Date.now(),
            }).catch(() => {});
            rebuildGlobalOnlineMembersFromChannel(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            globalOnlineChannelSubscribed = false;
            if (globalOnlineReconnectTimer) clearTimeout(globalOnlineReconnectTimer);
            globalOnlineReconnectTimer = setTimeout(() => {
              globalOnlineReconnectTimer = null;
              if (!globalOnlineCurrentMember || globalOnlineChannel !== ch) return;
              if (typeof document !== 'undefined' && document.hidden) return;
              globalOnlineChannel = null;
              supabase?.removeChannel(ch).catch(() => {}).finally(() => {
                if (globalOnlineCurrentMember && !globalOnlineChannel) {
                  ensureRealtimeSocketConnected();
                  void connect();
                }
              });
            }, 2500);
          }
        });
    } finally {
      globalOnlineConnectInFlight = false;
    }
  };

  globalOnlineConnectFn = () => {
    void connect();
  };
  void connect();
  return () => {};
}

export function subscribeGlobalOnlineMembers(
  listener: (members: OnlineMemberPresence[]) => void
): () => void {
  globalOnlineListeners.add(listener);
  try {
    listener([...globalOnlineMembers]);
  } catch {}
  return () => {
    globalOnlineListeners.delete(listener);
  };
}

export function isMemberOnlineNow(target: {
  id?: string | null;
  userId?: string | null;
  name?: string | null;
}): boolean {
  if (!target || globalOnlineMembers.length === 0) return false;
  const rawId = String(target.id || '').trim();
  const normId = rawId && isUuid(rawId) ? rawId.toLowerCase() : rawId.toLowerCase();
  const rawUserId = String(target.userId || '').trim().toLowerCase();
  const rawName = String(target.name || '').trim().toLowerCase();
  return globalOnlineMembers.some((m) => {
    const mUser = String(m.userId || '').trim().toLowerCase();
    const mArt = String(m.artistId || '').trim().toLowerCase();
    const mNick = String(m.nickname || '').trim().toLowerCase();
    if (rawUserId && mUser && mUser === rawUserId) return true;
    if (normId && ((mUser && mUser === normId) || (mArt && mArt === normId))) return true;
    if (rawName && mNick && mNick === rawName) return true;
    return false;
  });
}

// ================= SOCIAL FOLLOWS (팔로우 · 친구목록 Supabase 동기화 + 로컬 폴백) =================
export interface SocialFriendEntry {
  id: string;
  userId?: string;
  name: string;
  buildingName: string;
  isUserRoom: boolean;
}

export interface UserSocialLists {
  followers: SocialFriendEntry[];
  following: SocialFriendEntry[];
}

function getFriendsStorageKey(userId?: string | null): string {
  return userId ? `art_friends_v2_${userId}` : 'art_friends_v1';
}

export function getStoredUserSocialLists(userId?: string | null): UserSocialLists {
  if (typeof window === 'undefined' || !userId) return { followers: [], following: [] };
  try {
    const scoped = localStorage.getItem(getFriendsStorageKey(userId));
    if (scoped) {
      const parsed = JSON.parse(scoped);
      if (Array.isArray(parsed?.followers) && Array.isArray(parsed?.following)) {
        return parsed;
      }
    }
  } catch {}
  return { followers: [], following: [] };
}

export function saveStoredUserSocialLists(userId: string | null | undefined, lists: UserSocialLists): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const key = getFriendsStorageKey(userId);
    const json = JSON.stringify(lists);
    const prevJson = localStorage.getItem(key);
    if (prevJson === json) return; // 변동 없으면 중복 저장 및 불필요한 oag-friends-updated DB 재조회 차단
    localStorage.setItem(key, json);
    window.dispatchEvent(new CustomEvent('oag-friends-updated', { detail: { userId, data: lists } }));
  } catch {}
}

export function clearStoredUserSocialLists(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('art_friends_v1');
    if (userId) localStorage.removeItem(getFriendsStorageKey(userId));
  } catch {}
}

export function isTargetInFollowingList(
  following: SocialFriendEntry[],
  target: { id?: string; userId?: string; name?: string }
): boolean {
  const tid = String(target.id || '').trim().toLowerCase();
  const tuid = String(target.userId || '').trim().toLowerCase();
  const tname = String(target.name || '').trim().toLowerCase();
  return following.some((f) => {
    const fid = String(f.id || '').trim().toLowerCase();
    const fuid = String(f.userId || '').trim().toLowerCase();
    const fname = String(f.name || '').trim().toLowerCase();
    if (tid && tid !== '__self__' && fid && fid === tid) return true;
    if (tuid && fuid && fuid === tuid) return true;
    if (tuid && fid && fid === tuid) return true;
    if (!tid && tname && fname && fname === tname) return true;
    return false;
  });
}

function dedupeSocialEntries(list: SocialFriendEntry[]): SocialFriendEntry[] {
  const map = new Map<string, SocialFriendEntry>();
  list.forEach((item) => {
    if (!item) return;
    const key = (item.userId || item.id || item.name || '').toLowerCase();
    if (!key || map.has(key)) return;
    map.set(key, item);
  });
  return Array.from(map.values());
}

const inFlightFollowMutations = new Set<Promise<void>>();

function normalizeFollowKeyId(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return isUuid(trimmed) ? trimmed.toLowerCase() : trimmed;
}

export async function fetchSocialListsForMemberFromSupabase(params: {
  userId?: string;
  spaceId?: string;
}): Promise<UserSocialLists | null> {
  if (!supabase) return null;
  const uid = String(params.userId || '').trim();
  const sid =
    params.spaceId && params.spaceId !== '__SELF__'
      ? normalizeFollowKeyId(params.spaceId)
      : '';
  if (!uid && !sid) return null;
  try {
    if (inFlightFollowMutations.size > 0) {
      await Promise.allSettled(Array.from(inFlightFollowMutations));
    }

    const followerFilters: string[] = [];
    if (sid) followerFilters.push(`target_id.eq.${sid}`);
    if (uid) {
      followerFilters.push(`target_user_id.eq.${uid}`);
      if (uid !== sid) followerFilters.push(`target_id.eq.${uid}`);
    }

    const [followingRes, followersRes] = await Promise.all([
      uid
        ? supabase.from('follows').select(FOLLOW_SELECT_COLUMNS).eq('follower_user_id', uid).order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      followerFilters.length > 0
        ? supabase.from('follows').select(FOLLOW_SELECT_COLUMNS).or(followerFilters.join(',')).order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (followingRes.error || followersRes.error) {
      if (followingRes.error) console.warn('Supabase follows (following) fetch error:', followingRes.error.message);
      if (followersRes.error) console.warn('Supabase follows (followers) fetch error:', followersRes.error.message);
      return null;
    }

    const following: SocialFriendEntry[] = dedupeSocialEntries(
      (followingRes.data || []).map((row: any) => ({
        id: normalizeFollowKeyId(row.target_id || row.target_user_id || ''),
        userId: row.target_user_id ? String(row.target_user_id) : undefined,
        name: String(row.target_nickname || row.target_user_id || '회원'),
        buildingName: String(
          row.target_building_name || `${row.target_nickname || '회원'}의 ${row.target_is_user_room ? '큐브' : '갤러리'}`
        ),
        isUserRoom: Boolean(row.target_is_user_room),
      }))
    );

    const followers: SocialFriendEntry[] = dedupeSocialEntries(
      (followersRes.data || []).map((row: any) => ({
        id: normalizeFollowKeyId(row.follower_space_id || row.follower_user_id || ''),
        userId: row.follower_user_id ? String(row.follower_user_id) : undefined,
        name: String(row.follower_nickname || row.follower_user_id || '회원'),
        buildingName: String(
          row.follower_building_name ||
            `${row.follower_nickname || '회원'}의 ${row.follower_is_user_room ? '큐브' : '갤러리'}`
        ),
        isUserRoom: Boolean(row.follower_is_user_room),
      }))
    );

    return { followers, following };
  } catch {
    return null;
  }
}

export async function toggleFollowInSupabase(
  actor: UserProfile,
  target: SocialFriendEntry
): Promise<{ isFollowing: boolean; lists: UserSocialLists }> {
  const current = getStoredUserSocialLists(actor.id);
  const alreadyFollowing = isTargetInFollowingList(current.following, target);
  const cleanTargetId = normalizeFollowKeyId(target.id || target.userId || '');
  const cleanTargetUserId = String(target.userId || '').trim();
  const cleanTargetName = String(target.name || '회원').trim();
  const cleanTargetBuilding = String(
    target.buildingName || `${cleanTargetName}의 ${target.isUserRoom ? '큐브' : '갤러리'}`
  ).trim();

  const nextFollowing = alreadyFollowing
    ? current.following.filter((f) => {
        const fid = String(f.id || '').trim().toLowerCase();
        const fuid = String(f.userId || '').trim().toLowerCase();
        if (cleanTargetId && fid === cleanTargetId.toLowerCase()) return false;
        if (cleanTargetUserId && (fuid === cleanTargetUserId.toLowerCase() || fid === cleanTargetUserId.toLowerCase())) {
          return false;
        }
        return true;
      })
    : dedupeSocialEntries([
        {
          id: cleanTargetId || cleanTargetUserId,
          userId: cleanTargetUserId || undefined,
          name: cleanTargetName,
          buildingName: cleanTargetBuilding,
          isUserRoom: Boolean(target.isUserRoom),
        },
        ...current.following,
      ]);

  const nextLists: UserSocialLists = {
    followers: current.followers,
    following: nextFollowing,
  };

  if (supabase && actor.id && (cleanTargetId || cleanTargetUserId)) {
    const mutationPromise = (async () => {
      try {
        if (alreadyFollowing) {
          const tasks: PromiseLike<{ error: any }>[] = [];
          if (cleanTargetId) {
            tasks.push(
              supabase.from('follows').delete().eq('follower_user_id', actor.id).eq('target_id', cleanTargetId)
            );
          }
          if (cleanTargetUserId) {
            tasks.push(
              supabase.from('follows').delete().eq('follower_user_id', actor.id).eq('target_user_id', cleanTargetUserId)
            );
          }
          const results = await Promise.all(tasks);
          results.forEach((res) => {
            if (res?.error) console.warn('Supabase follows delete error:', res.error.code, res.error.message);
          });
        } else {
          const actorNick = actor.nickname || actor.name || actor.id;
          const actorSpaceId = actor.artistId ? normalizeArtistUuid(actor.artistId) : actor.id;
          const actorBuilding =
            actor.buildingName || `${actorNick}의 ${actor.isArtist ? '갤러리' : '큐브'}`;
          // Use pure INSERT (ignoring 23505 duplicate) so UPDATE privilege/RLS is never required
          const { error } = await supabase.from('follows').insert([
            {
              follower_user_id: actor.id,
              follower_space_id: actorSpaceId,
              follower_nickname: actorNick,
              follower_building_name: actorBuilding,
              follower_is_user_room: !actor.isArtist,
              target_id: cleanTargetId || cleanTargetUserId,
              target_user_id: cleanTargetUserId,
              target_nickname: cleanTargetName,
              target_building_name: cleanTargetBuilding,
              target_is_user_room: Boolean(target.isUserRoom),
            },
          ]);
          if (error && error.code !== '23505') {
            console.warn('Supabase follows insert error:', error.code, error.message);
          }
        }
      } catch (err) {
        console.warn('Supabase follows mutation exception:', err);
      }
    })();

    inFlightFollowMutations.add(mutationPromise);
    // Persist optimistic local cache immediately for snappy UI, while fetch waits on inFlightFollowMutations
    saveStoredUserSocialLists(actor.id, nextLists);
    try {
      await mutationPromise;
    } finally {
      inFlightFollowMutations.delete(mutationPromise);
    }
    return { isFollowing: !alreadyFollowing, lists: nextLists };
  }

  saveStoredUserSocialLists(actor.id, nextLists);
  return { isFollowing: !alreadyFollowing, lists: nextLists };
}

/**
 * 닉네임이나 큐브 이름이 변경될 때 follows 테이블의 표시 이름(follower_nickname / target_nickname)을 비동기로 동기화합니다.
 * (기존 방명록/후원 sponsorships 행은 정책상 변경하지 않고 새로 작성하는 글부터 새 닉네임을 사용합니다.)
 */
export async function syncFollowNicknameInSupabase(params: {
  userId: string;
  spaceId?: string;
  nickname?: string;
  buildingName?: string;
}): Promise<void> {
  if (!supabase || !params.userId) return;
  const uid = String(params.userId).trim();
  const sid =
    params.spaceId && params.spaceId !== '__SELF__'
      ? normalizeFollowKeyId(params.spaceId)
      : '';
  const followerPatch: Record<string, string> = {};
  const targetPatch: Record<string, string> = {};
  if (params.nickname) {
    followerPatch.follower_nickname = params.nickname;
    targetPatch.target_nickname = params.nickname;
  }
  if (params.buildingName) {
    followerPatch.follower_building_name = params.buildingName;
    targetPatch.target_building_name = params.buildingName;
  }
  if (Object.keys(followerPatch).length === 0) return;

  try {
    const tasks: PromiseLike<any>[] = [
      supabase.from('follows').update(followerPatch).eq('follower_user_id', uid),
      supabase.from('follows').update(targetPatch).eq('target_user_id', uid),
    ];
    if (sid) {
      tasks.push(supabase.from('follows').update(targetPatch).eq('target_id', sid));
    }
    await Promise.allSettled(tasks);
  } catch {}
}

export function subscribeUserFollowsRealtime(
  actor: Pick<UserProfile, 'id' | 'artistId'>,
  onSync: (lists: UserSocialLists) => void
): () => void {
  if (!supabase || !actor?.id || typeof window === 'undefined') return () => {};
  const uid = String(actor.id).trim();
  const sid = actor.artistId ? normalizeFollowKeyId(actor.artistId) : '';
  let disposed = false;
  let activeChannel: RealtimeChannel | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let lastResumeAt = 0;

  const refresh = () => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = null;
      if (disposed) return;
      const remote = await fetchSocialListsForMemberFromSupabase({
        userId: uid,
        spaceId: sid || undefined,
      });
      if (!disposed && remote) {
        saveStoredUserSocialLists(uid, remote);
        onSync(remote);
        try {
          window.dispatchEvent(new CustomEvent('oag-follows-updated'));
        } catch {}
      }
    }, 300);
  };

  const connect = () => {
    if (disposed || !supabase) return;
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
    try {
      // 전역 무필터 구독(전체 유저 팔로우마다 DB 폭주) 대신 본인 관련 팔로우 이벤트만 필터 구독
      let ch = supabase
        .channel(nextUniqueChannelName(`artpop-follows-${uid}`))
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'follows', filter: `follower_user_id=eq.${uid}` },
          refresh
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'follows', filter: `follower_user_id=eq.${uid}` },
          refresh
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'follows', filter: `target_user_id=eq.${uid}` },
          refresh
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'follows', filter: `target_user_id=eq.${uid}` },
          refresh
        )
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'follows' }, (payload) => {
          if (disposed) return;
          const oldRow = (payload.old || {}) as Record<string, any>;
          const fUid = String(oldRow.follower_user_id || '').trim();
          const tUid = String(oldRow.target_user_id || '').trim();
          const tId = oldRow.target_id ? normalizeFollowKeyId(String(oldRow.target_id)) : '';
          // oldRow에 컬럼이 있는 경우 본인 무관 이벤트는 무시
          if ((fUid || tUid || tId) && fUid !== uid && tUid !== uid && (!sid || tId !== sid)) {
            return;
          }
          refresh();
        });
      if (sid && sid !== uid) {
        ch = ch
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'follows', filter: `target_id=eq.${sid}` },
            refresh
          )
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'follows', filter: `target_id=eq.${sid}` },
            refresh
          );
      }
      ch.subscribe((status) => {
        if (disposed || activeChannel !== ch) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (!disposed && activeChannel === ch && (typeof document === 'undefined' || !document.hidden)) {
              ensureRealtimeSocketConnected();
              connect();
              refresh();
            }
          }, 2500);
        }
      });
      activeChannel = ch;
    } catch {}
  };

  const handleResume = (ev?: Event) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const isPriorityWake = ev?.type === 'online' || ev?.type === 'pageshow';
    ensureRealtimeSocketConnected();
    const unhealthy = !isRealtimeChannelHealthy(activeChannel);
    const now = Date.now();
    if (!isPriorityWake && !unhealthy && now - lastResumeAt < 4000) return;
    lastResumeAt = now;
    if (unhealthy) connect();
    refresh();
  };

  connect();
  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  window.addEventListener('focus', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('pageshow', handleResume);
    window.removeEventListener('focus', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase?.removeChannel(prev).catch(() => {});
    }
  };
}

// ================= MONTHLY RANKINGS (이달의 작가 · 이달의 후원자) =================
export const SPONSOR_ITEM_DIAMOND_COSTS: Record<string, number> = {
  postit: 10,
  coffee: 50,
  bouquet: 100,
  teddy: 200,
  pot: 300,
  monstera: 400,
  paint: 500,
  wreath: 1000,
  guestbook: 0,
};

export interface MonthlyArtistRankEntry {
  artistId: string;
  name: string;
  buildingName: string;
  totalDiamonds: number;
  giftCount: number;
  uniqueSponsors: number;
  visitorCount: number;
  artist?: Artist;
}

export interface MonthlySponsorRankEntry {
  nickname: string;
  totalDiamonds: number;
  giftCount: number;
  supportedArtists: number;
}

export interface MonthlyRankingsResult {
  monthLabel: string;
  artists: MonthlyArtistRankEntry[];
  sponsors: MonthlySponsorRankEntry[];
}

let monthlyRankingsCache: MonthlyRankingsResult | null = null;
let monthlyRankingsCacheAt = 0;
let inFlightMonthlyRankingsFetch: Promise<MonthlyRankingsResult> | null = null;
const MONTHLY_RANKINGS_CACHE_MS = 30000;

export function getCachedMonthlyRankings(): MonthlyRankingsResult | null {
  return monthlyRankingsCache;
}

export async function fetchMonthlyRankingsFromSupabase(
  knownArtists: Artist[] = [],
  force = false
): Promise<MonthlyRankingsResult> {
  if (!force && monthlyRankingsCache && Date.now() - monthlyRankingsCacheAt < MONTHLY_RANKINGS_CACHE_MS) {
    return monthlyRankingsCache;
  }
  if (!force && inFlightMonthlyRankingsFetch) {
    return inFlightMonthlyRankingsFetch;
  }

  const runRankingFetch = (async (): Promise<MonthlyRankingsResult> => {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const monthStartMs = new Date(year, monthIdx, 1, 0, 0, 0, 0).getTime();
  const monthStartIso = new Date(monthStartMs).toISOString();
  const monthLabel = `${year}년 ${monthIdx + 1}월`;

  const artistPool = knownArtists.length > 0 ? knownArtists : getStoredArtists();
  const artistById = new Map<string, Artist>();
  artistPool.forEach((a) => {
    if (a?.id) artistById.set(normalizeArtistUuid(a.id), a);
  });

  // 1) Collect current-month paid sponsorships from Supabase (authoritative) + pending unsynced queue;
  //    only fall back to localStorage sponsorships cache when Supabase is unavailable or errors out
  const recordById = new Map<
    string,
    { artistId: string; senderNickname: string; itemType: string; createdAtMs: number }
  >();

  const ingestLocalMap = (src: Record<string, any[]>) => {
    if (!src || typeof src !== 'object') return;
    Object.entries(src).forEach(([aidKey, list]) => {
      if (!Array.isArray(list)) return;
      const normAid = normalizeArtistUuid(aidKey);
      list.forEach((rec) => {
        if (!rec || !rec.id) return;
        const kind = String(rec.itemType || rec.type || 'bouquet');
        if (kind === 'guestbook') return;
        const ts = getSponsorshipTimestampMs(rec);
        if (ts === null || ts < monthStartMs) return;
        recordById.set(String(rec.id), {
          artistId: rec.artistId ? normalizeArtistUuid(rec.artistId) : normAid,
          senderNickname: String(rec.senderNickname || rec.sender || '관람객').trim() || '관람객',
          itemType: kind,
          createdAtMs: ts,
        });
      });
    });
  };

  let fetchedFromSupabase = false;
  if (supabase) {
    try {
      if (inFlightSponsorshipInserts.size > 0) {
        const pending: Promise<void>[] = [];
        inFlightSponsorshipInserts.forEach((set) => set.forEach((p) => pending.push(p)));
        if (pending.length > 0) await Promise.allSettled(pending);
      }

      const { data, error } = await supabase
        .from('sponsorships')
        .select('id, artist_id, sender_nickname, item_type, item_emoji, created_at')
        .gte('created_at', monthStartIso)
        .neq('item_type', 'guestbook')
        .order('created_at', { ascending: false })
        .limit(2000);

      if (!error && Array.isArray(data)) {
        fetchedFromSupabase = true;
        data.forEach((row: any) => {
          if (!row?.id || !row?.artist_id) return;
          const kind = resolveSponsorshipItemType(row.item_type, row.item_emoji);
          if (kind === 'guestbook') return;
          const parsedMs = row.created_at ? Date.parse(String(row.created_at)) : monthStartMs;
          recordById.set(String(row.id), {
            artistId: normalizeArtistUuid(String(row.artist_id)),
            senderNickname: String(row.sender_nickname || '관람객').trim() || '관람객',
            itemType: kind,
            createdAtMs: Number.isFinite(parsedMs) ? parsedMs : monthStartMs,
          });
        });
      }
    } catch (err) {
      console.warn('Supabase monthly rankings fetch error:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      if (!fetchedFromSupabase) {
        ingestLocalMap(getMemorySponsorshipsMap());
      }
      ingestLocalMap(readUnsyncedSponsorshipsMap());
    } catch {}
  }

  // 2) Aggregate "이달의 작가" (real artist galleries only, excluding cafe/plaza/user rooms) & "이달의 후원자"
  const artistAgg = new Map<
    string,
    { totalDiamonds: number; giftCount: number; sponsors: Set<string> }
  >();
  const sponsorAgg = new Map<
    string,
    { nickname: string; totalDiamonds: number; giftCount: number; artists: Set<string> }
  >();

  recordById.forEach((rec) => {
    const cost = SPONSOR_ITEM_DIAMOND_COSTS[rec.itemType] ?? 0;
    if (cost <= 0) return;

    const matchedArtist = artistById.get(rec.artistId);
    const isRealArtistGallery = Boolean(
      matchedArtist &&
        !matchedArtist.isUserRoom &&
        !matchedArtist.isCafe &&
        !matchedArtist.isPlaza &&
        !matchedArtist.isGrand &&
        matchedArtist.id !== BUBBLE_GALLERY_UUID
    );

    if (isRealArtistGallery && matchedArtist) {
      let aEntry = artistAgg.get(matchedArtist.id);
      if (!aEntry) {
        aEntry = { totalDiamonds: 0, giftCount: 0, sponsors: new Set() };
        artistAgg.set(matchedArtist.id, aEntry);
      }
      aEntry.totalDiamonds += cost;
      aEntry.giftCount += 1;
      aEntry.sponsors.add(rec.senderNickname.toLowerCase());
    }

    const nickKey = rec.senderNickname.toLowerCase();
    let sEntry = sponsorAgg.get(nickKey);
    if (!sEntry) {
      sEntry = { nickname: rec.senderNickname, totalDiamonds: 0, giftCount: 0, artists: new Set() };
      sponsorAgg.set(nickKey, sEntry);
    }
    sEntry.totalDiamonds += cost;
    sEntry.giftCount += 1;
    sEntry.artists.add(rec.artistId);
  });

  const rankedArtists: MonthlyArtistRankEntry[] = Array.from(artistAgg.entries())
    .map(([aid, stats]) => {
      const a = artistById.get(aid);
      return {
        artistId: aid,
        name: a ? a.nickname || a.name : '작가',
        buildingName: a ? a.buildingName : '작가 갤러리',
        totalDiamonds: stats.totalDiamonds,
        giftCount: stats.giftCount,
        uniqueSponsors: stats.sponsors.size,
        visitorCount: a ? Number(a.visitorCount || 0) : 0,
        artist: a,
      };
    })
    .sort(
      (a, b) =>
        b.totalDiamonds - a.totalDiamonds ||
        b.giftCount - a.giftCount ||
        b.visitorCount - a.visitorCount
    )
    .slice(0, 5);

  const rankedSponsors: MonthlySponsorRankEntry[] = Array.from(sponsorAgg.values())
    .map((s) => ({
      nickname: s.nickname,
      totalDiamonds: s.totalDiamonds,
      giftCount: s.giftCount,
      supportedArtists: s.artists.size,
    }))
    .sort((a, b) => b.totalDiamonds - a.totalDiamonds || b.giftCount - a.giftCount)
    .slice(0, 5);

  const result: MonthlyRankingsResult = {
    monthLabel,
    artists: rankedArtists,
    sponsors: rankedSponsors,
  };
  monthlyRankingsCache = result;
  monthlyRankingsCacheAt = Date.now();
  return result;
  })();

  inFlightMonthlyRankingsFetch = runRankingFetch;
  try {
    return await runRankingFetch;
  } finally {
    if (inFlightMonthlyRankingsFetch === runRankingFetch) {
      inFlightMonthlyRankingsFetch = null;
    }
  }
}

// ================= ACCOUNT RECOVERY (아이디 찾기 / 비밀번호 재설정) =================
export interface FoundAccountMatch {
  userId: string;
  nickname: string;
  isArtist: boolean;
}

export async function findMemberIdsByNameAndPhone(
  name: string,
  phone: string
): Promise<{ ok: boolean; matches: FoundAccountMatch[]; error?: string }> {
  const cleanName = name.trim().toLowerCase();
  const cleanPhone = phone.replace(/\D/g, '');
  if (!cleanName || !cleanPhone) {
    return { ok: false, matches: [], error: '성명(이름)과 핸드폰번호를 모두 입력해주세요.' };
  }

  const foundMap = new Map<string, FoundAccountMatch>();
  const registerMatch = (uid?: string | null, nick?: string | null, isArtist = false) => {
    const trimmed = String(uid || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!foundMap.has(key)) {
      foundMap.set(key, {
        userId: trimmed,
        nickname: String(nick || trimmed).trim(),
        isArtist,
      });
    }
  };

  if (supabase) {
    try {
      // 전체 회원 테이블 풀스캔(PII 전체 다운로드) 차단 — 이름 조건 필터 조회
      const trimmedNameRaw = name.trim();
      const [profRes, artRes] = await Promise.all([
        supabase.from('profiles').select('user_id, name, nickname, phone').ilike('name', trimmedNameRaw).limit(50),
        supabase.from('artists').select('user_id, name, nickname, phone').not('user_id', 'is', null).ilike('name', trimmedNameRaw).limit(50),
      ]);
      if (!profRes.error && Array.isArray(profRes.data)) {
        profRes.data.forEach((row: any) => {
          const rName = String(row.name || '').trim().toLowerCase();
          const rPhone = String(row.phone || '').replace(/\D/g, '');
          if (rName === cleanName && rPhone === cleanPhone) {
            registerMatch(row.user_id, row.nickname, false);
          }
        });
      }
      if (!artRes.error && Array.isArray(artRes.data)) {
        artRes.data.forEach((row: any) => {
          const rName = String(row.name || '').trim().toLowerCase();
          const rPhone = String(row.phone || '').replace(/\D/g, '');
          if (rName === cleanName && rPhone === cleanPhone) {
            registerMatch(row.user_id, row.nickname, true);
          }
        });
      }
    } catch (err) {
      console.warn('findMemberIdsByNameAndPhone Supabase lookup failed:', err);
    }
  }

  // 로컬 캐시(art_users_v4) 폴백 병합
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('art_users_v4');
      const localUsers: UserProfile[] = raw ? JSON.parse(raw) : [];
      localUsers.forEach((u) => {
        const uName = String(u.name || '').trim().toLowerCase();
        const uPhone = String(u.phone || '').replace(/\D/g, '');
        if (uName === cleanName && uPhone === cleanPhone) {
          registerMatch(u.id, u.nickname, Boolean(u.isArtist));
        }
      });
    } catch {}
  }

  const matches = Array.from(foundMap.values());
  if (matches.length === 0) {
    return {
      ok: false,
      matches: [],
      error: '입력하신 이름과 핸드폰번호로 가입된 계정을 찾을 수 없습니다.',
    };
  }
  return { ok: true, matches };
}

export async function verifyMemberForPasswordReset(
  userId: string,
  name: string,
  phone: string
): Promise<{ ok: boolean; matchedUserId?: string; isArtist?: boolean; error?: string }> {
  const cleanId = userId.trim().toLowerCase();
  const cleanName = name.trim().toLowerCase();
  const cleanPhone = phone.replace(/\D/g, '');
  if (!cleanId || !cleanName || !cleanPhone) {
    return { ok: false, error: '아이디, 성명(이름), 핸드폰번호를 모두 입력해주세요.' };
  }

  if (supabase) {
    try {
      // 전체 회원 테이블 풀스캔 차단 — user_id 단건 필터 조회
      const trimmedIdRaw = userId.trim();
      const [profRes, artRes] = await Promise.all([
        supabase.from('profiles').select('user_id, name, phone').ilike('user_id', trimmedIdRaw).limit(5),
        supabase.from('artists').select('user_id, name, phone').not('user_id', 'is', null).ilike('user_id', trimmedIdRaw).limit(5),
      ]);
      if (!profRes.error && Array.isArray(profRes.data)) {
        const hit = profRes.data.find(
          (row: any) =>
            String(row.user_id || '').trim().toLowerCase() === cleanId &&
            String(row.name || '').trim().toLowerCase() === cleanName &&
            String(row.phone || '').replace(/\D/g, '') === cleanPhone
        );
        if (hit) {
          return { ok: true, matchedUserId: String(hit.user_id).trim(), isArtist: false };
        }
      }
      if (!artRes.error && Array.isArray(artRes.data)) {
        const hit = artRes.data.find(
          (row: any) =>
            String(row.user_id || '').trim().toLowerCase() === cleanId &&
            String(row.name || '').trim().toLowerCase() === cleanName &&
            String(row.phone || '').replace(/\D/g, '') === cleanPhone
        );
        if (hit) {
          return { ok: true, matchedUserId: String(hit.user_id).trim(), isArtist: true };
        }
      }
    } catch (err) {
      console.warn('verifyMemberForPasswordReset Supabase lookup failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('art_users_v4');
      const localUsers: UserProfile[] = raw ? JSON.parse(raw) : [];
      const hit = localUsers.find(
        (u) =>
          String(u.id || '').trim().toLowerCase() === cleanId &&
          String(u.name || '').trim().toLowerCase() === cleanName &&
          String(u.phone || '').replace(/\D/g, '') === cleanPhone
      );
      if (hit) {
        return { ok: true, matchedUserId: hit.id, isArtist: Boolean(hit.isArtist) };
      }
    } catch {}
  }

  return {
    ok: false,
    error: '입력하신 정보와 일치하는 회원 계정을 찾을 수 없습니다.',
  };
}

export async function resetMemberPasswordInSupabase(
  userId: string,
  name: string,
  phone: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = userId.trim();
  const cleanName = name.trim();
  const cleanPhone = phone.replace(/\D/g, '');
  const cleanNewPw = newPassword.trim();

  if (!cleanId || !cleanName || !cleanPhone || cleanNewPw.length < 4) {
    return { ok: false, error: '새 비밀번호는 4자 이상 입력해주세요.' };
  }

  let updatedSupabase = false;
  if (supabase) {
    try {
      const newHash = await hashAccountPassword(cleanId, cleanNewPw);
      const { data, error } = await supabase.rpc('artpop_reset_password', {
        p_username: cleanId,
        p_name: cleanName,
        p_phone: cleanPhone,
        p_new_hash: newHash,
      });
      if (error) {
        console.warn('Supabase artpop_reset_password RPC error:', error.code, error.message);
        if (error.code === 'PGRST202' || error.code === '42883' || (error.message || '').includes('artpop_reset_password')) {
          return {
            ok: false,
            error: '서버 비밀번호 재설정 함수(artpop_reset_password)가 아직 등록되지 않았습니다. supabase_schema.sql을 Supabase SQL Editor에서 실행해주세요.',
          };
        }
        return { ok: false, error: `비밀번호 재설정 중 오류가 발생했습니다: ${error.message}` };
      }
      if (data === true) {
        updatedSupabase = true;
      } else {
        return { ok: false, error: '본인 확인 정보가 일치하지 않아 비밀번호를 변경할 수 없습니다.' };
      }
    } catch (err) {
      console.warn('resetMemberPasswordInSupabase exception:', err);
      return { ok: false, error: '비밀번호 재설정 중 네트워크 오류가 발생했습니다.' };
    }
  }

  // 로컬 캐시(art_users_v4) 동기화
  let updatedLocal = false;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('art_users_v4');
      const localUsers: UserProfile[] = raw ? JSON.parse(raw) : [];
      const idx = localUsers.findIndex(
        (u) =>
          String(u.id || '').trim().toLowerCase() === cleanId.toLowerCase() &&
          String(u.name || '').trim().toLowerCase() === cleanName.toLowerCase() &&
          String(u.phone || '').replace(/\D/g, '') === cleanPhone
      );
      if (idx >= 0) {
        localUsers[idx] = { ...localUsers[idx], pw: cleanNewPw };
        localStorage.setItem('art_users_v4', JSON.stringify(localUsers));
        updatedLocal = true;
      }
    } catch {}
  }

  if (updatedSupabase || updatedLocal) {
    return { ok: true };
  }
  return { ok: false, error: '비밀번호를 재설정할 계정을 찾을 수 없습니다.' };
}

const GLOBAL_SPONSORSHIP_BC_NAME = 'artpop-sponsorships-global-v1';

/**
 * Emits a lightweight local + cross-tab notification whenever a sponsorship or guestbook entry
 * is created so open Monthly Ranking modals and other tabs update instantaneously.
 */
export function notifyGlobalSponsorshipChanged(record?: SponsorshipRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('oag-sponsorships-changed', { detail: record || null }));
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(GLOBAL_SPONSORSHIP_BC_NAME);
      bc.postMessage({
        type: 'sponsorship_changed',
        id: record?.id || '',
        artistId: record?.artistId || '',
        itemType: record?.itemType || '',
      });
      bc.close();
    }
  } catch {}
}

/**
 * Subscribes an open Monthly Ranking modal (on WorldMap OR inside any Cube) to live
 * Supabase Realtime `sponsorships` INSERT/DELETE events + same-browser BroadcastChannel updates.
 */
export function subscribeMonthlyRankingsRealtime(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let disposed = false;
  let activeChannel: RealtimeChannel | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let lastResumeAt = 0;
  let bc: BroadcastChannel | null = null;

  const triggerDebounced = () => {
    if (disposed) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!disposed) onChange();
    }, 350);
  };

  const onLocalEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<SponsorshipRecord | null>).detail;
    if (detail && detail.itemType === 'guestbook') return;
    triggerDebounced();
  };
  const onArtistsUpdated = () => {
    triggerDebounced();
  };
  window.addEventListener('oag-sponsorships-changed', onLocalEvent);
  window.addEventListener('oag-artists-updated', onArtistsUpdated);

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(GLOBAL_SPONSORSHIP_BC_NAME);
      bc.onmessage = (ev: MessageEvent) => {
        if (ev.data?.itemType === 'guestbook') return;
        triggerDebounced();
      };
    }
  } catch {}

  const connect = () => {
    if (disposed || !supabase) return;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeChannel) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
    try {
      const ch = supabase
        .channel(nextUniqueChannelName('artpop-monthly-ranking-live'))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sponsorships' }, (payload) => {
          if (disposed) return;
          const row = payload.new as Record<string, any> | null;
          if (row && String(row.item_type || '') === 'guestbook') return;
          triggerDebounced();
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'sponsorships' }, () => {
          if (disposed) return;
          triggerDebounced();
        })
        .subscribe((status) => {
          if (disposed || activeChannel !== ch) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && activeChannel === ch && (typeof document === 'undefined' || !document.hidden)) {
                ensureRealtimeSocketConnected();
                connect();
                triggerDebounced();
              }
            }, 2500);
          }
        });
      activeChannel = ch;
    } catch {}
  };

  const handleResume = (ev?: Event) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const isPriorityWake = ev?.type === 'online' || ev?.type === 'pageshow';
    ensureRealtimeSocketConnected();
    const unhealthy = !isRealtimeChannelHealthy(activeChannel);
    const now = Date.now();
    if (!isPriorityWake && !unhealthy && now - lastResumeAt < 4000) return;
    lastResumeAt = now;
    if (unhealthy) connect();
    triggerDebounced();
  };

  connect();
  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  return () => {
    disposed = true;
    window.removeEventListener('oag-sponsorships-changed', onLocalEvent);
    window.removeEventListener('oag-artists-updated', onArtistsUpdated);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('pageshow', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (bc) {
      try {
        bc.close();
      } catch {}
      bc = null;
    }
    if (activeChannel && supabase) {
      const prev = activeChannel;
      activeChannel = null;
      supabase.removeChannel(prev).catch(() => {});
    }
  };
}
