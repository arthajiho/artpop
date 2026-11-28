import { createClient } from '@supabase/supabase-js';
import { Artist, Artwork, SponsorshipRecord, SponsorItemType } from '@/types';
import { INITIAL_ARTISTS, INITIAL_SPONSORSHIPS } from './mockData';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

// Supabase client (only initialized if env vars exist)
export const supabase = (supabaseUrl && supabaseAnonKey)
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// LocalStorage helpers for seamless offline/fallback functionality
const STORAGE_KEYS = {
  ARTISTS: 'oag_artists_v5',
  SPONSORSHIPS: 'oag_sponsorships_v2',
  USER_PROFILE: 'oag_user_profile_v1',
};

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

export const addSponsorshipRecord = async (
  artistId: string,
  artworkId: string,
  artworkTitle: string,
  senderNickname: string,
  itemType: SponsorItemType,
  itemEmoji: string,
  message: string,
  wall: 'north' | 'east' | 'west' = 'north',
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

  // If Supabase is connected, insert to Supabase
  if (supabase) {
    try {
      const { error } = await supabase.from('sponsorships').insert([
        {
          artist_id: artistId,
          artwork_id: artworkId,
          artwork_title: artworkTitle,
          sender_nickname: senderNickname,
          item_type: itemType,
          item_emoji: itemEmoji,
          message: newRecord.message,
        },
      ]);
      if (error) console.error('Supabase insert error:', error);
    } catch (err) {
      console.warn('Supabase request failed, falling back to local', err);
    }
  }

  // Update LocalStorage
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SPONSORSHIPS);
      const allSponsorships = saved ? JSON.parse(saved) : { ...INITIAL_SPONSORSHIPS };
      if (!allSponsorships[artistId]) {
        allSponsorships[artistId] = [];
      }
      allSponsorships[artistId] = [newRecord, ...allSponsorships[artistId]];
      localStorage.setItem(STORAGE_KEYS.SPONSORSHIPS, JSON.stringify(allSponsorships));

      // Also increment the artwork sponsorship count in stored artists
      const artists = getStoredArtists();
      const updatedArtists = artists.map((art) => {
        if (art.id === artistId) {
          const updatedArtworks = art.artworks.map((aw) => {
            if (aw.id === artworkId) {
              return {
                ...aw,
                sponsorshipCount: {
                  ...aw.sponsorshipCount,
                  [itemType]: (aw.sponsorshipCount[itemType] || 0) + 1,
                },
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

  return newRecord;
};

// Increment visitor count when visiting a gallery
export const incrementVisitorCount = (artistId: string) => {
  if (typeof window === 'undefined') return;
  const artists = getStoredArtists();
  const updated = artists.map((art) => {
    if (art.id === artistId) {
      return { ...art, visitorCount: art.visitorCount + 1 };
    }
    return art;
  });
  saveArtistsToStorage(updated);
};
