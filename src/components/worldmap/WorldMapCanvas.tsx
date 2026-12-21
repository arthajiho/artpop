'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { useUser } from '@/context/UserContext';
import {
  createPeerMotionState,
  createRealtimePositionSync,
  fetchSingleArtistFromSupabase,
  fetchSponsorshipsPageFromSupabase,
  getActiveLiveCubeIdsFromPresence,
  getStoredArtists,
  getStoredUserSocialLists,
  isMemberOnlineNow,
  isTargetInFollowingList,
  normalizeArtistUuid,
  PeerMotionState,
  pickRandomRoomTarget,
  pushPeerMotionSnapshot,
  RealtimePeerPositionPayload,
  RealtimePositionController,
  saveArtistsToStorage,
  SPONSORSHIP_PAGE_LIMIT,
  stepPeerMotionState,
  subscribeGlobalOnlineMembers,
  toggleFollowInSupabase,
  upsertArtistToSupabase,
} from '@/lib/supabase';
import { DEFAULT_CHAR_CUSTOM } from '@/lib/defaultCharCustom';
import { disposeObject3D } from '@/lib/threeCleanup';
import {
  normalizeSeoulPlotCode,
  SEOUL_MINIMAP_SVG,
  SEOUL_SPAWN_POS,
  SEOUL_WORLD_BOUNDS,
  SeoulBuildingSlot,
  SeoulPlotEntry,
  SeoulTerrainCollisionEngine,
  worldToSeoulMiniMapPct,
} from '@/lib/seoulCollision';
import {
  boostSrgbHexSaturation,
  configureSeoulLighting,
  createSeoulBuildingLODController,
  DEFAULT_SEOUL_LIGHTING_JSON,
  instantiateSeoulCustomBuilding,
  loadCachedSeoulCollisionEngine,
  loadCachedSeoulPlotList,
  loadCachedSeoulTerrainBundle,
  loadSeoulCustomBuildingTemplates,
  loadSeoulGalleryV3Template,
  loadSeoulLightingJSON,
  resolveSeoulRoofColorHex,
  SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED,
  SeoulBuildingLODController,
  SeoulClickableTargetSpec,
  SeoulCustomBuildingTemplate,
  SeoulLightingJson,
} from '@/lib/seoulTerrain';
import { preloadCubeCoreAssets } from '@/lib/galleryInteriorV2';
import * as THREE from 'three';
import { build3DCharacterRig } from './build3DCharacterRig';
import type { CharacterProfileTarget } from './CharacterProfileModal';
import { MobileJoystickPad, JoystickVector } from '@/components/common/MobileJoystickPad';

const CharacterProfileModal = dynamic(
  () => import('./CharacterProfileModal').then((m) => m.CharacterProfileModal),
  { ssr: false }
);
const MonthlyRankingModal = dynamic(
  () => import('./MonthlyRankingModal').then((m) => m.MonthlyRankingModal),
  { ssr: false }
);

const isCompactMobileViewport = () =>
  typeof window !== 'undefined' &&
  (window.innerWidth <= 900 || window.innerWidth < window.innerHeight * 0.95);

const computeWorldMapFov = (dist: number, aspect: number) => {
  const baseFov = 54 + (dist - 5.2) * 0.7;
  const portraitBoost = aspect < 1 ? Math.min(18, (1 - aspect) * 32) : 0;
  return Math.max(32, Math.min(82, baseFov + portraitBoost));
};

interface WorldMapProps {
  artists: Artist[];
}

interface ClickableBuildingEntry {
  mesh: THREE.Mesh;
  artist: Artist;
  worldX: number;
  worldZ: number;
  roofH: number;
}

const normalizeMoveKey = (e: KeyboardEvent): string => {
  switch (e.code) {
    case 'KeyW':
      return 'w';
    case 'KeyA':
      return 'a';
    case 'KeyS':
      return 's';
    case 'KeyD':
      return 'd';
    case 'ArrowUp':
      return 'arrowup';
    case 'ArrowDown':
      return 'arrowdown';
    case 'ArrowLeft':
      return 'arrowleft';
    case 'ArrowRight':
      return 'arrowright';
    default:
      return e.key.toLowerCase();
  }
};

// 1. Memoized Static 3D WebGL Viewport Container (Never re-renders on UI state changes)
const MemoizedThreeViewport = React.memo(
  React.forwardRef<HTMLDivElement>((_, ref) => (
    <div ref={ref} className="absolute inset-0 pointer-events-none" />
  ))
);
MemoizedThreeViewport.displayName = 'MemoizedThreeViewport';

// 2. Memoized Static Building Nametag List & Roof Live Badges (Positioned via transform: translate3d without CSS transition)
function getActiveOwnCubeIdsSet(): Set<string> {
  const out = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('oag_active_artist_cubes_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          for (let i = 0; i < parsed.length; i++) {
            if (typeof parsed[i] === 'string') out.add(parsed[i]);
          }
        }
      }
    } catch {}
  }
  return out;
}

interface BuildingTagsProps {
  artists: Artist[];
  liveCubeIdsKey: string;
  cottageDomRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  cottageLiveDomRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  dragDistRef: React.MutableRefObject<number>;
  onEnterGallery: (artist: Artist) => void;
}

const MemoizedBuildingTags = React.memo<BuildingTagsProps>(
  ({ artists, liveCubeIdsKey, cottageDomRefs, cottageLiveDomRefs, dragDistRef, onEnterGallery }) => {
    const activeCubeIds = useMemo(() => {
      const merged = getActiveOwnCubeIdsSet();
      if (liveCubeIdsKey) {
        liveCubeIdsKey.split(',').forEach((id) => {
          if (id) merged.add(id);
        });
      }
      return merged;
    }, [liveCubeIdsKey]);
    return (
      <div className="relative w-full h-full pointer-events-none z-10">
        {artists.map((artist) => {
          const showRoofLive =
            !artist.isUserRoom && !artist.isPlaza && !artist.isCafe && activeCubeIds.has(artist.id);
          return (
            <React.Fragment key={artist.id}>
              {showRoofLive && (
                <div
                  ref={(el) => {
                    cottageLiveDomRefs.current[artist.id] = el;
                  }}
                  style={{
                    display: 'none',
                    left: 0,
                    top: 0,
                    transform: 'translate3d(0px, 0px, 0px) translate(-50%, -100%)',
                    willChange: 'transform',
                  }}
                  className="absolute z-20 pointer-events-none"
                >
                  <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#22c55e] border-2 border-white shadow-[0_0_12px_rgba(34,197,94,0.95)] text-[9px] font-extrabold text-white tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_6px_#ffffff] animate-pulse inline-block" />
                    <span>LIVE</span>
                  </div>
                </div>
              )}
              <div
                ref={(el) => {
                  cottageDomRefs.current[artist.id] = el;
                }}
                style={{
                  display: 'none',
                  left: 0,
                  top: 0,
                  transformOrigin: '0 0',
                  transform: 'translate3d(0px, 0px, 0px) scale(1) translate(-50%, -100%)',
                  willChange: 'transform',
                }}
                className="absolute z-30 group pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragDistRef.current > 5) return;
                  onEnterGallery(artist);
                }}
              >
                <div className="flex flex-col items-center whitespace-nowrap">
                  <div
                    className={`flex items-center px-3 py-1 rounded-full shadow-md text-[11px] font-bold ${
                      artist.isPlaza
                        ? 'bg-sky-800 text-sky-50 border-2 border-sky-300'
                        : artist.isCafe
                        ? 'bg-[#5c3012] text-[#fef3c7] border-2 border-amber-400'
                        : artist.isGrand
                        ? 'bg-[#6b421d] text-[#fff9e6] border-2 border-amber-400'
                        : artist.isUserRoom
                        ? 'bg-emerald-700 text-white border border-emerald-300'
                        : 'bg-[#7c4f24] text-[#fff9e6] border border-[#543110] group-hover:bg-[#925d2b]'
                    }`}
                  >
                    {artist.plotCode && !artist.isPlaza && !artist.isUserRoom && (
                      <span className="mr-1.5 px-1.5 py-0.5 rounded-full bg-black/25 text-amber-200 font-mono text-[9px] font-extrabold">
                        {artist.plotCode}
                      </span>
                    )}
                    {(() => {
                      const primaryLabel = artist.isPlaza
                        ? '아트팝'
                        : artist.isCafe
                        ? artist.name
                        : artist.nickname || artist.name;
                      const secondaryLabel = artist.isPlaza ? '아트팝 시티 광장' : artist.buildingName;
                      const showSecondary = Boolean(secondaryLabel && secondaryLabel !== primaryLabel);
                      return (
                        <>
                          <span className="text-white">{primaryLabel}</span>
                          {showSecondary && (
                            <>
                              <span className="text-[#e0b987] text-[9px] mx-1.5">|</span>
                              <span className="text-amber-100/90 text-[10px]">{secondaryLabel}</span>
                            </>
                          )}
                        </>
                      );
                    })()}
                    <span className="ml-2 text-[9px] bg-amber-300 text-[#3e2613] px-2 py-0.5 rounded-full font-extrabold">
                      입장 ➔
                    </span>
                  </div>
                  <div
                    className={`w-2.5 h-2.5 rotate-45 -mt-1 ${
                      artist.isPlaza
                        ? 'bg-sky-300 border-r border-b border-sky-700'
                        : artist.isCafe || artist.isGrand
                        ? 'bg-amber-400 border-r border-b border-amber-700'
                        : artist.isUserRoom
                        ? 'bg-emerald-700 border-r border-b border-emerald-950'
                        : 'bg-[#543110] border-r border-b border-black'
                    }`}
                  />
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    );
  }
);
MemoizedBuildingTags.displayName = 'MemoizedBuildingTags';

// 3. Memoized Zoom Controls HUD (Updates label via ref during wheel scroll to prevent React re-renders)
interface ZoomControlsProps {
  zoomLabelRef: React.MutableRefObject<HTMLSpanElement | null>;
  onStepZoom: (delta: number) => void;
  onSetZoom: (targetZoom: number) => void;
}

const MemoizedZoomControls = React.memo<ZoomControlsProps>(
  ({ zoomLabelRef, onStepZoom, onSetZoom }) => (
    <div className="pointer-events-auto bg-[#fffdf9] px-2.5 py-1.5 rounded-2xl shadow-sm border border-[#dfd2be] flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#543b24]">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onStepZoom(-0.12);
        }}
        className="w-7 h-7 rounded-xl bg-[#f3ead8] hover:bg-[#e5d5b5] flex items-center justify-center"
        title="축소"
      >
        ➖
      </button>
      <span ref={zoomLabelRef} className="min-w-[42px] text-center font-mono text-[11px] text-stone-700">
        136%
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onStepZoom(0.12);
        }}
        className="w-7 h-7 rounded-xl bg-[#f3ead8] hover:bg-[#e5d5b5] flex items-center justify-center"
        title="확대"
      >
        ➕
      </button>
      <div className="w-px h-4 bg-[#dfd2be] mx-0.5" />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSetZoom(0.5);
        }}
        className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px]"
      >
        전체보기
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSetZoom(1.36);
        }}
        className="px-2 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px]"
      >
        기본
      </button>
    </div>
  )
);
MemoizedZoomControls.displayName = 'MemoizedZoomControls';

// 4. Memoized Search & Random Room Panel (Isolated state so typing never re-renders the 3D map)
interface FriendEntry {
  id: string;
  userId?: string;
  name: string;
  buildingName: string;
  isUserRoom: boolean;
  isOnline?: boolean;
}

const DEFAULT_FRIENDS_DATA: { followers: FriendEntry[]; following: FriendEntry[] } = {
  followers: [],
  following: [],
};

interface SearchPanelProps {
  artists: Artist[];
  isLoggedIn?: boolean;
  onEnterGallery: (artist: Artist) => void;
  onEnterRandomUserRoom: () => void;
  onEnterRandomArtistRoom: () => void;
}

const MemoizedSearchPanel = React.memo<SearchPanelProps>(
  ({ artists, isLoggedIn = false, onEnterGallery, onEnterRandomUserRoom, onEnterRandomArtistRoom }) => {
    const { user, updateProfile, playSfx } = useUser();
    const [searchTerm, setSearchTerm] = useState('');
    const [isRankingOpen, setIsRankingOpen] = useState(false);
    const [isFriendsOpen, setIsFriendsOpen] = useState(false);
    const [friendsTab, setFriendsTab] = useState<'followers' | 'following'>('followers');
    const [friendsData, setFriendsData] = useState<{ followers: FriendEntry[]; following: FriendEntry[] }>(
      DEFAULT_FRIENDS_DATA
    );
    const [, setOnlineVersion] = useState(0);
    const [selectedCharProfile, setSelectedCharProfile] = useState<CharacterProfileTarget | null>(null);

    const needsOnlinePresence = isFriendsOpen || searchTerm.trim().length > 0;
    useEffect(() => {
      if (!needsOnlinePresence) return;
      setOnlineVersion((v) => v + 1);
      return subscribeGlobalOnlineMembers(() => {
        setOnlineVersion((v) => v + 1);
      });
    }, [needsOnlinePresence]);

    useEffect(() => {
      if (!user?.id) {
        setFriendsData(DEFAULT_FRIENDS_DATA);
        return;
      }
      setFriendsData(getStoredUserSocialLists(user.id));
      const onFriendsUpdated = () => {
        setFriendsData(getStoredUserSocialLists(user.id));
      };
      window.addEventListener('oag-friends-updated', onFriendsUpdated);
      return () => window.removeEventListener('oag-friends-updated', onFriendsUpdated);
    }, [user?.id]);

    useEffect(() => {
      const onOpenCharProfile = (ev: Event) => {
        const customEv = ev as CustomEvent<CharacterProfileTarget>;
        if (customEv.detail) {
          setSelectedCharProfile(customEv.detail);
        }
      };
      window.addEventListener('oag-open-char-profile', onOpenCharProfile);
      return () => window.removeEventListener('oag-open-char-profile', onOpenCharProfile);
    }, []);

    const isFollowingFriend = useCallback(
      (friend: string | { id?: string; userId?: string; name?: string }) =>
        isTargetInFollowingList(
          friendsData.following,
          typeof friend === 'string' ? { id: friend } : friend
        ),
      [friendsData.following]
    );

    const handleOpenFriendProfile = useCallback(
      (friend: FriendEntry) => {
        const matchedArtist = artists.find((a) => a.id === friend.id);
        if (matchedArtist) {
          setSelectedCharProfile({
            id: matchedArtist.id,
            userId: matchedArtist.userId,
            name: matchedArtist.nickname || matchedArtist.name,
            buildingName: matchedArtist.buildingName,
            isUserRoom: Boolean(matchedArtist.isUserRoom),
            bio: matchedArtist.bio,
            statement: matchedArtist.statement,
            characterCustom: matchedArtist.characterCustom,
          });
        } else {
          setSelectedCharProfile({
            id: friend.id,
            name: friend.name,
            buildingName: friend.buildingName,
            isUserRoom: friend.isUserRoom,
            bio: '',
            statement: '방문을 환영합니다!',
          });
        }
      },
      [artists]
    );

    const handleToggleFollow = async (friend: FriendEntry) => {
      if (!user) return;
      const res = await toggleFollowInSupabase(user, {
        id: friend.id,
        userId: friend.userId,
        name: friend.name,
        buildingName: friend.buildingName,
        isUserRoom: Boolean(friend.isUserRoom),
      });
      setFriendsData(res.lists);
    };

    const handleVisitFriend = (friendId: string) => {
      const normFriendId = normalizeArtistUuid(friendId);
      const target = artists.find((a) => a.id === friendId || normalizeArtistUuid(a.id) === normFriendId);
      setIsFriendsOpen(false);
      if (target) {
        onEnterGallery(target);
        return;
      }
      fetchSingleArtistFromSupabase(normFriendId).catch(() => {});
      onEnterGallery({
        id: normFriendId,
        name: '큐브',
        nickname: '큐브',
        avatar: '🏠',
        bio: '',
        statement: '',
        themeColor: 'auto',
        buildingType: 'atelier1',
        buildingName: '큐브',
        coordinates: { x: 50, y: 50 },
        visitorCount: 0,
        artworks: [],
      });
    };

    const searchResults = useMemo(() => {
      const q = searchTerm.trim().toLowerCase();
      if (!q) return [];
      const normCode = normalizeSeoulPlotCode(q);
      return artists.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.nickname.toLowerCase().includes(q) ||
          a.buildingName.toLowerCase().includes(q) ||
          a.bio.toLowerCase().includes(q) ||
          (a.plotCode && (a.plotCode.toLowerCase().includes(q) || (normCode && a.plotCode === normCode)))
      );
    }, [artists, searchTerm]);

    const activeFriendsList =
      friendsTab === 'followers' ? friendsData.followers : friendsData.following;

    return (
      <>
        <div className="flex flex-col items-end gap-2 pointer-events-auto ml-auto">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              playSfx('click');
              setIsRankingOpen(true);
            }}
            className="w-64 sm:w-72 flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-white text-xs font-bold shadow-sm active:scale-95 border border-amber-300/60"
          >
            <span>🏆</span>
            <span>랭킹</span>
            <span className="text-[10px] font-medium text-amber-100">· 이달의 작가 / 후원자</span>
          </button>

          <div className="relative w-64 sm:w-72">
            <div className="bg-[#fffdf9] px-3.5 py-2 rounded-2xl shadow-sm border border-[#dfd2be] flex items-center gap-2 w-full">
              <span className="text-stone-400 text-sm">🔍</span>
              <input
                type="text"
                placeholder="유저(닉네임) 또는 갤러리 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs bg-transparent outline-none text-stone-800"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="text-[11px] text-stone-400 hover:text-stone-700"
                >
                  ✕
                </button>
              )}
            </div>

            {searchTerm.trim() && (
              <div className="absolute top-full right-0 mt-1.5 w-72 max-h-64 overflow-y-auto bg-[#fffdf9] rounded-2xl shadow-md border border-[#dfd2be] p-1.5 z-40 space-y-1 text-xs">
                {searchResults.length === 0 ? (
                  <div className="p-3 text-center text-stone-400">일치하는 유저나 갤러리가 없습니다.</div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEnterGallery(res);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[#f3ead8] text-left"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#4a3525] truncate flex items-center gap-1.5">
                          <span>
                            {res.isPlaza
                              ? '⛲'
                              : res.isCafe
                              ? '☕'
                              : res.isUserRoom
                              ? '🏠'
                              : res.isGrand
                              ? '🏛️'
                              : '🎨'}
                          </span>
                          <span>
                            {res.isPlaza || res.isCafe ? res.name : res.nickname || res.name}
                          </span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${
                              res.isPlaza
                                ? 'bg-sky-200 text-sky-900'
                                : res.isCafe
                                ? 'bg-amber-200 text-amber-900'
                                : res.isUserRoom
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {res.isPlaza ? '광장' : res.isCafe ? '카페' : res.isUserRoom ? '유저큐브' : '갤러리'}
                          </span>
                          {res.plotCode && !res.isUserRoom && !res.isPlaza && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-stone-200 text-stone-700 font-mono font-bold">
                              {res.plotCode}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8c735e] truncate">{res.buildingName}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 w-64 sm:w-72">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEnterRandomUserRoom();
              }}
              className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-sm active:scale-95"
            >
              <span>랜덤 유저방 들어가기</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEnterRandomArtistRoom();
              }}
              className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shadow-sm active:scale-95"
            >
              <span>랜덤 작가방 들어가기</span>
            </button>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!isLoggedIn) {
                alert('로그인 후 이용할 수 있습니다.');
                return;
              }
              setIsFriendsOpen((prev) => {
                if (!prev) setFriendsTab('followers');
                return !prev;
              });
            }}
            className="w-64 sm:w-72 flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-bold shadow-sm active:scale-95"
          >
            <span>친구목록 보기</span>
          </button>

          {isFriendsOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-64 sm:w-72 max-h-[58vh] bg-[#fcf9f3] rounded-2xl shadow-lg border border-[#dfd2be] flex flex-col overflow-hidden text-stone-900 animate-fadeIn pointer-events-auto"
            >
              <div className="px-3.5 py-2.5 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#4a3525]">친구목록</h3>
                <button
                  type="button"
                  onClick={() => setIsFriendsOpen(false)}
                  className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5 text-xs leading-none"
                >
                  ✕
                </button>
              </div>

              <div className="px-3 pt-2.5">
                <div className="flex rounded-xl bg-[#efe6d8] p-1 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setFriendsTab('followers')}
                    className={`flex-1 py-1.5 rounded-lg transition-all ${
                      friendsTab === 'followers'
                        ? 'bg-white text-[#4a3525] shadow-xs'
                        : 'text-[#8c735e] hover:text-[#4a3525]'
                    }`}
                  >
                    팔로워 ({friendsData.followers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFriendsTab('following')}
                    className={`flex-1 py-1.5 rounded-lg transition-all ${
                      friendsTab === 'following'
                        ? 'bg-white text-[#4a3525] shadow-xs'
                        : 'text-[#8c735e] hover:text-[#4a3525]'
                    }`}
                  >
                    팔로잉 ({friendsData.following.length})
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                {activeFriendsList.length === 0 ? (
                  <div className="py-6 text-center text-stone-400 text-[11px]">
                    표시할 {friendsTab === 'followers' ? '팔로워' : '팔로잉'} 목록이 없습니다.
                  </div>
                ) : (
                  activeFriendsList.map((item) => {
                    const followingNow = isFollowingFriend(item);
                    const isOnlineNow = isMemberOnlineNow(item);
                    return (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-white border border-[#e3d2b9] flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenFriendProfile(item)}
                          className="min-w-0 text-left group cursor-pointer flex-1"
                        >
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-[11px] text-[#4a3525] group-hover:text-[#7c4f24] group-hover:underline truncate">
                              {item.name}
                            </span>
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0 ${
                                item.isUserRoom
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.isUserRoom ? '유저' : '작가'}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#8c735e] truncate mt-0.5">
                            {item.buildingName}
                          </div>
                        </button>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          {isOnlineNow && (
                            <div className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 text-[9px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                              <span>Live</span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleFollow(item)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-all ${
                              followingNow
                                ? 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                                : 'bg-[#fef3c7] text-[#92400e] border-[#fde68a] hover:bg-amber-200'
                            }`}
                          >
                            {followingNow ? '팔로잉' : '맞팔로우'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {selectedCharProfile && (
          <CharacterProfileModal
            target={selectedCharProfile}
            isSelf={selectedCharProfile?.isSelf}
            isFollowing={selectedCharProfile ? isFollowingFriend(selectedCharProfile) : false}
            onToggleFollow={(target) =>
              handleToggleFollow({
                id: target.id,
                userId: target.userId,
                name: target.name,
                buildingName: target.buildingName,
                isUserRoom: Boolean(target.isUserRoom),
              })
            }
            onSelectPerson={(person) => {
              const matchedArtist = artists.find((a) => a.id === person.id);
              if (matchedArtist) {
                setSelectedCharProfile({
                  id: matchedArtist.id,
                  userId: matchedArtist.userId,
                  name: matchedArtist.nickname || matchedArtist.name,
                  buildingName: matchedArtist.buildingName,
                  isUserRoom: Boolean(matchedArtist.isUserRoom),
                  bio: matchedArtist.bio,
                  statement: matchedArtist.statement,
                  characterCustom: matchedArtist.characterCustom,
                });
              } else {
                setSelectedCharProfile(person);
              }
            }}
            onUpdateOwnPoster={(updated) => {
              if (!selectedCharProfile) return;
              if (selectedCharProfile.isSelf) {
                // updateProfile()이 본인 DB + 로컬 artists 캐시 + oag-artists-updated를 일괄 갱신
                updateProfile({
                  buildingName: updated.buildingName,
                  bio: updated.bio,
                  statement: updated.statement,
                });
              } else {
                const allArtists = getStoredArtists();
                const targetId = selectedCharProfile.id;
                if (targetId && targetId !== '__SELF__' && allArtists.some((a) => a.id === targetId)) {
                  const nextArtists = allArtists.map((a) =>
                    a.id === targetId
                      ? {
                          ...a,
                          buildingName: updated.buildingName,
                          bio: updated.bio,
                          statement: updated.statement,
                        }
                      : a
                  );
                  saveArtistsToStorage(nextArtists, { exactArtworkArtistId: targetId });
                  const updatedTarget = nextArtists.find((a) => a.id === targetId);
                  if (updatedTarget && !updatedTarget.isUserRoom) upsertArtistToSupabase(updatedTarget);
                  window.dispatchEvent(new CustomEvent('oag-artists-updated', { detail: updatedTarget }));
                }
              }
              setSelectedCharProfile({
                ...selectedCharProfile,
                buildingName: updated.buildingName,
                bio: updated.bio,
                statement: updated.statement,
              });
            }}
            onVisitSpace={(targetId) => {
              const isSelfVisit = Boolean(selectedCharProfile?.isSelf || targetId === '__SELF__');
              setSelectedCharProfile(null);
              if (isSelfVisit) {
                setIsFriendsOpen(false);
                window.dispatchEvent(new CustomEvent('oag-open-my-studio'));
                return;
              }
              handleVisitFriend(targetId);
            }}
            onClose={() => setSelectedCharProfile(null)}
          />
        )}

        {isRankingOpen && (
          <MonthlyRankingModal
            isOpen={isRankingOpen}
            onClose={() => setIsRankingOpen(false)}
            artists={artists}
            onVisitArtist={(targetArtist) => onEnterGallery(targetArtist)}
            onSelectArtistProfile={(entry) => {
              const matched = entry.artist || artists.find((a) => a.id === entry.artistId);
              if (matched) {
                setSelectedCharProfile({
                  id: matched.id,
                  userId: matched.userId,
                  name: matched.nickname || matched.name,
                  buildingName: matched.buildingName,
                  isUserRoom: Boolean(matched.isUserRoom),
                  isSelf: Boolean(
                    user &&
                      (user.artistId === matched.id ||
                        (matched.userId && user.id === matched.userId) ||
                        user.nickname === matched.nickname ||
                        user.nickname === matched.name)
                  ),
                  bio: matched.bio,
                  statement: matched.statement,
                  characterCustom: matched.characterCustom,
                });
              } else {
                setSelectedCharProfile({
                  id: entry.artistId,
                  name: entry.name,
                  buildingName: entry.buildingName,
                  isUserRoom: false,
                  isSelf: Boolean(user && (user.artistId === entry.artistId || user.nickname === entry.name)),
                  bio: '',
                  statement: '방문을 환영합니다!',
                });
              }
            }}
            onSelectSponsorNickname={(nickname) => {
              const matched = artists.find(
                (a) => a.nickname === nickname || a.name === nickname
              );
              if (matched) {
                setSelectedCharProfile({
                  id: matched.id,
                  userId: matched.userId,
                  name: matched.nickname || matched.name,
                  buildingName: matched.buildingName,
                  isUserRoom: Boolean(matched.isUserRoom),
                  isSelf: Boolean(user && (user.artistId === matched.id || user.nickname === nickname)),
                  bio: matched.bio,
                  statement: matched.statement,
                  characterCustom: matched.characterCustom,
                });
              } else {
                setSelectedCharProfile({
                  id: nickname,
                  name: nickname,
                  buildingName: `${nickname}의 큐브`,
                  isUserRoom: true,
                  isSelf: Boolean(user && user.nickname === nickname),
                  bio: '',
                  statement: '방문을 환영합니다!',
                });
              }
            }}
          />
        )}
      </>
    );
  }
);
MemoizedSearchPanel.displayName = 'MemoizedSearchPanel';

// 5. Memoized Chat Bar (Isolated state so typing never re-renders the 3D map)
interface MapChatBarProps {
  chatInputRef: React.MutableRefObject<HTMLInputElement | null>;
  onSendChat: (text: string) => void;
  disabled?: boolean;
}

const MemoizedMapChatBar = React.memo<MapChatBarProps>(({ chatInputRef, onSendChat, disabled = false }) => {
  const [chatInput, setChatInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const trimmed = chatInput.trim();
    onSendChat(trimmed);
    setChatInput('');
    chatInputRef.current?.blur();
    setTimeout(() => chatInputRef.current?.blur(), 0);
  };

  return (
    <form
      onSubmit={handleSubmit}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-96 z-30 flex items-center gap-2 bg-white px-3 sm:px-3.5 py-2 rounded-2xl shadow-sm border border-stone-200"
    >
      <span className="text-sm">💬</span>
      <input
        ref={chatInputRef}
        type="text"
        disabled={disabled}
        value={disabled ? '' : chatInput}
        onChange={(e) => {
          if (!disabled) setChatInput(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Enter') {
            e.stopPropagation();
          }
        }}
        maxLength={40}
        placeholder={disabled ? '로그인 후 채팅을 이용할 수 있습니다.' : '대화를 입력하면 캐릭터 위에 말풍선이 떠요 (Enter)...'}
        className={`flex-1 text-xs bg-transparent outline-none ${
          disabled ? 'text-stone-400 placeholder-stone-400 cursor-not-allowed' : 'text-stone-800 placeholder-stone-400'
        }`}
      />
      <button
        type="submit"
        disabled={disabled}
        className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
          disabled
            ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
            : 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] active:scale-95'
        }`}
      >
        말하기
      </button>
    </form>
  );
});
MemoizedMapChatBar.displayName = 'MemoizedMapChatBar';

// 6. Memoized Non-Clickable Roadmap Silhouette Mini-Map HUD (No zones, no zoom/click; shows self, plaza, landmarks, and artist's own cube if on map)
interface MiniMapLandmarkPin {
  code: string;
  xPct: number;
  zPct: number;
}

const SEOUL_MINIMAP_LANDMARK_CODES: ReadonlyArray<string> = ['A-050', 'B-085', 'E-022', 'E-089'];

interface MiniMapProps {
  miniMapPinRef: React.MutableRefObject<HTMLDivElement | null>;
  roadPathsD: string;
  myCubePos: { xPct: number; zPct: number } | null;
  landmarks: MiniMapLandmarkPin[];
}

const PLAZA_XPCT = SEOUL_MINIMAP_SVG.plaza[0];
const PLAZA_ZPCT = (SEOUL_MINIMAP_SVG.plaza[1] / 72) * 100;

const MemoizedMiniMap = React.memo<MiniMapProps>(({ miniMapPinRef, roadPathsD, myCubePos, landmarks }) => (
  <div className="absolute bottom-[74px] right-3 sm:bottom-5 sm:right-5 z-30 pointer-events-none select-none">
    <div className="bg-white/95 rounded-2xl p-1.5 sm:p-2 shadow-sm border-2 border-[#c2955d] w-40 sm:w-52">
      <div className="flex items-center justify-between mb-1 px-0.5 gap-1">
        <span className="text-[10px] sm:text-[11px] font-bold text-[#4a2e16] truncate">로드맵</span>
        {myCubePos && (
          <span className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-bold text-amber-700 shrink-0">
            <span className="w-1.5 h-1.5 rounded-[2px] bg-amber-500 inline-block" />
            내 큐브
          </span>
        )}
      </div>

      <div className="relative w-full aspect-[100/72] rounded-xl overflow-hidden bg-[#f4efe6] border border-[#c8b8a2]">
        {/* Clean Seoul Roadmap Silhouette: Uniform Meadow + Actual Curving Roads + Han River + 8 Bridges */}
        <svg
          viewBox={SEOUL_MINIMAP_SVG.viewBox}
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
        >
          <defs>
            <clipPath id="seoulMiniWorldClip">
              <path d={SEOUL_MINIMAP_SVG.worldD} />
            </clipPath>
          </defs>
          <g clipPath="url(#seoulMiniWorldClip)">
            <path d={SEOUL_MINIMAP_SVG.worldD} fill="#9ac46e" />
            {roadPathsD && (
              <path
                d={roadPathsD}
                fill="#f2e6d0"
                fillRule="evenodd"
                stroke="#dfd0b6"
                strokeWidth="0.14"
              />
            )}
          </g>
          <path d={SEOUL_MINIMAP_SVG.waterD} fill="#2e95d8" stroke="#4a3826" strokeWidth="0.45" />
          {SEOUL_MINIMAP_SVG.bridges.map((br) => (
            <line
              key={br.id}
              x1={br.x1}
              y1={br.y1}
              x2={br.x2}
              y2={br.y2}
              stroke="#f4dec0"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          ))}
          <path d={SEOUL_MINIMAP_SVG.worldD} fill="none" stroke="#46311d" strokeWidth="1.0" />
        </svg>

        {/* Central Plaza Marker (Icon only, no text label) */}
        <div
          style={{
            left: `${PLAZA_XPCT}%`,
            top: `${PLAZA_ZPCT}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className="absolute z-[5] flex items-center justify-center"
        >
          <span className="w-3 h-3 rounded-full bg-sky-400/35 border border-sky-500/70 flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-600 border border-white shadow-sm" />
          </span>
        </div>

        {/* Seoul Landmarks (Blue square markers only, no text labels) */}
        {landmarks.map((lm) => (
          <div
            key={lm.code}
            style={{
              left: `${lm.xPct}%`,
              top: `${lm.zPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute z-[8] flex items-center justify-center"
          >
            <span className="w-2 h-2 rounded-[2px] bg-blue-600 border-[1.5px] border-white shadow-sm block" />
          </div>
        ))}

        {/* Logged-in Artist's Own Cube Marker (shown ONLY when their cube is actually placed on the roadmap) */}
        {myCubePos && (
          <div
            style={{
              left: `${myCubePos.xPct}%`,
              top: `${myCubePos.zPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute z-10 flex flex-col items-center"
          >
            <span className="w-2.5 h-2.5 rounded-[3px] bg-amber-500 border-[1.5px] border-white shadow" />
            <span className="mt-0.5 text-[7.5px] sm:text-[8.5px] font-bold text-[#92400e] bg-amber-50/95 border border-amber-300/80 px-1 py-px rounded shadow-sm leading-none whitespace-nowrap">
              내 큐브
            </span>
          </div>
        )}

        {/* Real-Time Player Current Location Pin (Updated via GPU translate3d without CSS transition) */}
        <div
          ref={miniMapPinRef}
          style={{
            left: 0,
            top: 0,
            transform: 'translate3d(76px, 50px, 0px) translate(-50%, -50%)',
            transition: 'none',
            willChange: 'transform',
          }}
          className="absolute z-20 flex items-center justify-center"
        >
          <span className="absolute w-4 h-4 rounded-full bg-rose-500/40 animate-ping" />
          <span className="relative w-2.5 h-2.5 rounded-full bg-rose-600 border-2 border-white" />
        </div>
      </div>
    </div>
  </div>
));
MemoizedMiniMap.displayName = 'MemoizedMiniMap';

export const WorldMapCanvas: React.FC<WorldMapProps> = React.memo(({ artists }) => {
  const router = useRouter();
  const { user, isGuest, playSfx } = useUser();
  const artistsRef = useRef(artists);
  artistsRef.current = artists;

  const DEFAULT_WORLDMAP_ZOOM = 1.36;
  const zoomRef = useRef(DEFAULT_WORLDMAP_ZOOM);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const threeMapRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const joystickVectorRef = useRef<JoystickVector>({ x: 0, y: 0 });
  const triggerJumpRef = useRef<(() => void) | null>(null);
  const showSpeechBubbleRef = useRef<((text: string) => void) | null>(null);
  const broadcastChatRef = useRef<((text: string) => void) | null>(null);
  const selfTagUpdaterRef = useRef<((nextNickname: string) => void) | null>(null);
  const realtimeSyncRef = useRef<RealtimePositionController | null>(null);
  const selfProfileTargetRef = useRef<CharacterProfileTarget | null>(null);
  const peerSessionIdRef = useRef<string>(`peer-${Math.random().toString(36).slice(2, 10)}`);
  const [isTerrainLoading, setIsTerrainLoading] = useState(true);
  const [minimapRoadsD, setMinimapRoadsD] = useState('');
  const [myCubePos, setMyCubePos] = useState<{ xPct: number; zPct: number } | null>(null);
  const [landmarkPins, setLandmarkPins] = useState<MiniMapLandmarkPin[]>([]);
  const WORLDMAP_RETURN_STATE_KEY = 'oag_worldmap_return_state_v8_seoul';
  const loadSavedWorldMapState = () => {
    const mobileInit = isCompactMobileViewport();
    const fallback = {
      pos: { x: SEOUL_SPAWN_POS.x, z: SEOUL_SPAWN_POS.z, angle: SEOUL_SPAWN_POS.angle },
      orbit: mobileInit
        ? { yaw: 0.0, pitch: 0.56, distance: Number((7.6 / DEFAULT_WORLDMAP_ZOOM).toFixed(3)) }
        : { yaw: 0.0, pitch: 0.52, distance: Number((5.6 / DEFAULT_WORLDMAP_ZOOM).toFixed(3)) },
    };
    if (typeof window === 'undefined') return fallback;
    try {
      const raw = sessionStorage.getItem(WORLDMAP_RETURN_STATE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const x = Number(parsed?.x);
      const z = Number(parsed?.z);
      const angle = Number(parsed?.angle);
      const yaw = Number(parsed?.yaw);
      const pitch = Number(parsed?.pitch);
      const distance = Number(parsed?.distance);
      return {
        pos: {
          x: Number.isFinite(x)
            ? Math.max(SEOUL_WORLD_BOUNDS.minX, Math.min(SEOUL_WORLD_BOUNDS.maxX, x))
            : fallback.pos.x,
          z: Number.isFinite(z)
            ? Math.max(SEOUL_WORLD_BOUNDS.minZ, Math.min(SEOUL_WORLD_BOUNDS.maxZ, z))
            : fallback.pos.z,
          angle: Number.isFinite(angle) ? angle : fallback.pos.angle,
        },
        orbit: {
          yaw: Number.isFinite(yaw) ? yaw : fallback.orbit.yaw,
          pitch: Number.isFinite(pitch) ? Math.max(-0.65, Math.min(1.15, pitch)) : fallback.orbit.pitch,
          distance: Number.isFinite(distance) ? Math.max(2.8, Math.min(18.0, distance)) : fallback.orbit.distance,
        },
      };
    } catch {
      return fallback;
    }
  };

  const initialWorldStateRef = useRef<ReturnType<typeof loadSavedWorldMapState> | null>(null);
  if (!initialWorldStateRef.current) {
    initialWorldStateRef.current = loadSavedWorldMapState();
  }
  const charPosRef = useRef(initialWorldStateRef.current.pos);
  const wmOrbitRef = useRef(initialWorldStateRef.current.orbit);

  const saveWorldMapReturnState = useCallback(() => {
    if (typeof window === 'undefined') return;
    const hasActiveSession = Boolean(
      sessionStorage.getItem('art_current_user_v4') ||
        sessionStorage.getItem('art_guest_mode_v1') === 'true'
    );
    if (!hasActiveSession) {
      try {
        sessionStorage.removeItem(WORLDMAP_RETURN_STATE_KEY);
      } catch {}
      return;
    }
    try {
      sessionStorage.setItem(
        WORLDMAP_RETURN_STATE_KEY,
        JSON.stringify({
          x: charPosRef.current.x,
          z: charPosRef.current.z,
          angle: charPosRef.current.angle,
          yaw: wmOrbitRef.current.yaw,
          pitch: wmOrbitRef.current.pitch,
          distance: wmOrbitRef.current.distance,
        })
      );
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      saveWorldMapReturnState();
    };
  }, [saveWorldMapReturnState]);
  const miniMapPinRef = useRef<HTMLDivElement | null>(null);

  // Use Set<string> for immediate, zero-latency keyboard movement tracking
  const keysPressedRef = useRef<Set<string>>(new Set());
  const dragDistRef = useRef(0);
  const cottageDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cottageLiveDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const clickableMeshesRef = useRef<THREE.Mesh[]>([]);
  const meshToBuildingMapRef = useRef<WeakMap<THREE.Object3D, ClickableBuildingEntry>>(new WeakMap());
  const clickableBuildingsInstMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const clickableBuildingEntriesRef = useRef<SeoulClickableTargetSpec<Artist>[]>([]);
  const clickableCharMeshesRef = useRef<THREE.Object3D[]>([]);
  const meshToCharProfileMapRef = useRef<WeakMap<THREE.Object3D, CharacterProfileTarget>>(new WeakMap());
  const selectedBuildingRef = useRef<{ artistId: string; x: number; y: number; z: number } | null>(null);
  const clickRaycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const clickMouseVecRef = useRef<THREE.Vector2>(new THREE.Vector2());

  // 2중 조건: 일반 작가 갤러리는 hide_from_world_map=true AND 유효한 plot_code(A-001~E-088)가 모두 있을 때만 3D 로드맵에 노출
  const villageArtists = useMemo(
    () =>
      artists.filter(
        (a) =>
          !a.isUserRoom &&
          !a.hideFromWorldMap &&
          (a.isPlaza || a.isCafe || Boolean(normalizeSeoulPlotCode(a.plotCode)))
      ),
    [artists]
  );

  const [webglRestoreSeq, setWebglRestoreSeq] = useState(0);
  const [liveCubeIdsKey, setLiveCubeIdsKey] = useState(() =>
    Array.from(getActiveLiveCubeIdsFromPresence()).sort().join(',')
  );

  // Sync WorldMap green LIVE badges in real time across PC & Mobile via global online Presence
  useEffect(() => {
    const syncFromPresence = () => {
      const nextKey = Array.from(getActiveLiveCubeIdsFromPresence()).sort().join(',');
      setLiveCubeIdsKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    syncFromPresence();
    return subscribeGlobalOnlineMembers(syncFromPresence);
  }, []);

  // Stable visual signatures so coins/diamonds/visitorCount/buildingName-HTML updates NEVER rebuild the 900-building 3D scene
  const villageVisualKey = useMemo(
    () =>
      villageArtists
        .map(
          (a) =>
            `${a.id}:${a.nickname || a.name}:${a.themeColor}:${a.buildingType}:${a.plotCode || ''}:${a.coordinates.x},${a.coordinates.y}:${a.isGrand ? 1 : 0}:${a.isCafe ? 1 : 0}:${a.isPlaza ? 1 : 0}`
        )
        .join('|'),
    [villageArtists]
  );
  const latestUserRef = useRef(user);
  latestUserRef.current = user;
  const userVisualKey = useMemo(
    () =>
      user
        ? `${user.id}:${user.isArtist ? 1 : 0}:${user.artistId || ''}:${JSON.stringify(user.characterCustom || null)}`
        : isGuest
        ? 'guest'
        : 'logged_out',
    [user?.id, user?.isArtist, user?.artistId, user?.characterCustom, isGuest]
  );

  const clampZoom = useCallback((z: number) => Math.max(0.32, Math.min(1.8, Number(z.toFixed(3)))), []);

  const applyZoomToCamera = useCallback(
    (nextZoom: number) => {
      const mobile = isCompactMobileViewport();
      const baseDist = mobile ? 7.6 : 5.6;
      const maxDist = mobile ? 18.0 : 16.0;
      const clamped = clampZoom(nextZoom);
      zoomRef.current = clamped;
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(clamped * 100)}%`;
      }
      if (clamped <= 0.52) {
        wmOrbitRef.current.distance = maxDist;
        wmOrbitRef.current.pitch = 0.66;
        wmOrbitRef.current.yaw = 0;
      } else if (Math.abs(clamped - DEFAULT_WORLDMAP_ZOOM) < 0.02) {
        wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, baseDist / DEFAULT_WORLDMAP_ZOOM));
        wmOrbitRef.current.pitch = mobile ? 0.56 : 0.52;
      } else {
        wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, baseDist / clamped));
      }
      if (cameraRef.current) {
        cameraRef.current.fov = computeWorldMapFov(wmOrbitRef.current.distance, cameraRef.current.aspect);
        cameraRef.current.updateProjectionMatrix();
      }
    },
    [clampZoom]
  );

  const handleStepZoom = useCallback(
    (delta: number) => {
      applyZoomToCamera(zoomRef.current + delta);
    },
    [applyZoomToCamera]
  );

  const handleMobileJump = useCallback(() => {
    triggerJumpRef.current?.();
  }, []);

  const handleSendChat = useCallback(
    (trimmed: string) => {
      keysPressedRef.current.clear();
      if (!user || !trimmed) return;
      playSfx('click');
      showSpeechBubbleRef.current?.(trimmed);
      broadcastChatRef.current?.(trimmed);
    },
    [user, playSfx]
  );

  const handleEnterGallery = useCallback(
    (artist: Artist) => {
      saveWorldMapReturnState();
      if (selectedBuildingRef.current) {
        const prevEl = cottageDomRefs.current[selectedBuildingRef.current.artistId];
        if (prevEl) prevEl.style.display = 'none';
        selectedBuildingRef.current = null;
      }
      const curEl = cottageDomRefs.current[artist.id];
      if (curEl) curEl.style.display = 'none';
      // Start fetching room data, sponsorships, artwork images & core V2 cube assets in parallel with Next.js route transition
      fetchSingleArtistFromSupabase(artist.id).catch(() => {});
      fetchSponsorshipsPageFromSupabase(artist.id, { offset: 0, limit: SPONSORSHIP_PAGE_LIMIT }).catch(() => {});
      preloadCubeCoreAssets();
      playSfx('enter');
      router.push(`/gallery/${artist.id}`);
    },
    [playSfx, router, saveWorldMapReturnState]
  );

  const handleEnterRandomUserRoom = useCallback(async () => {
    const { picked } = await pickRandomRoomTarget({
      kind: 'user',
      currentList: artistsRef.current,
      ownRoomId: user?.artistId,
    });
    if (!picked) {
      alert('현재 등록된 유저 큐브가 없습니다.');
      return;
    }
    saveWorldMapReturnState();
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    fetchSponsorshipsPageFromSupabase(picked.id, { offset: 0, limit: SPONSORSHIP_PAGE_LIMIT }).catch(() => {});
    preloadCubeCoreAssets();
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [user?.artistId, playSfx, router, saveWorldMapReturnState]);

  const handleEnterRandomArtistRoom = useCallback(async () => {
    const { picked } = await pickRandomRoomTarget({
      kind: 'artist',
      currentList: artistsRef.current,
      ownRoomId: user?.artistId,
    });
    if (!picked) {
      alert('현재 등록된 작가 갤러리가 없습니다.');
      return;
    }
    saveWorldMapReturnState();
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    fetchSponsorshipsPageFromSupabase(picked.id, { offset: 0, limit: SPONSORSHIP_PAGE_LIMIT }).catch(() => {});
    preloadCubeCoreAssets();
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [user?.artistId, playSfx, router, saveWorldMapReturnState]);

  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const maxDist = isCompactMobileViewport() ? 18.0 : 16.0;
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.6;
      wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, wmOrbitRef.current.distance + e.deltaY * 0.0085));
      const pct = clampZoom(baseDist / wmOrbitRef.current.distance);
      zoomRef.current = pct;
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(pct * 100)}%`;
      }
      if (cameraRef.current) {
        cameraRef.current.fov = computeWorldMapFov(wmOrbitRef.current.distance, cameraRef.current.aspect);
        cameraRef.current.updateProjectionMatrix();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampZoom]);

  const handleMapClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!mapRef.current || dragDistRef.current > 8) return;
      const instBuildingsMesh = clickableBuildingsInstMeshRef.current;
      if (
        cameraRef.current &&
        (instBuildingsMesh ||
          clickableMeshesRef.current.length > 0 ||
          clickableCharMeshesRef.current.length > 0)
      ) {
        const rect = mapRef.current.getBoundingClientRect();
        const raycaster = clickRaycasterRef.current;
        const mouseVec = clickMouseVecRef.current;
        mouseVec.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(mouseVec, cameraRef.current);

        // Check clickable other characters first (single lightweight hitbox cylinder per avatar -> O(N) instead of O(75*N))
        if (clickableCharMeshesRef.current.length > 0) {
          const charHits = raycaster.intersectObjects(clickableCharMeshesRef.current, false);
          if (charHits.length > 0) {
            let curObj: THREE.Object3D | null = charHits[0].object;
            let foundProfile: CharacterProfileTarget | undefined;
            while (curObj && !foundProfile) {
              foundProfile = meshToCharProfileMapRef.current.get(curObj);
              curObj = curObj.parent;
            }
            if (foundProfile) {
              playSfx('click');
              window.dispatchEvent(new CustomEvent('oag-open-char-profile', { detail: foundProfile }));
              return;
            }
          }
        }

        // Raycast unified InstancedMesh building hitboxes (instanceId -> artist) AND Plaza fountain meshes
        let bestTarget: { artist: Artist; worldX: number; worldZ: number; roofH: number } | null = null;
        let bestDist = Infinity;

        if (instBuildingsMesh) {
          const instHits = raycaster.intersectObject(instBuildingsMesh, false);
          if (instHits.length > 0 && instHits[0].instanceId !== undefined) {
            const spec = clickableBuildingEntriesRef.current[instHits[0].instanceId];
            if (spec) {
              bestDist = instHits[0].distance;
              bestTarget = {
                artist: spec.data,
                worldX: spec.worldX,
                worldZ: spec.worldZ,
                roofH: spec.roofH,
              };
            }
          }
        }

        if (clickableMeshesRef.current.length > 0) {
          const hits = raycaster.intersectObjects(clickableMeshesRef.current, false);
          if (hits.length > 0 && hits[0].distance < bestDist) {
            const found = meshToBuildingMapRef.current.get(hits[0].object);
            if (found) {
              bestTarget = {
                artist: found.artist,
                worldX: found.worldX,
                worldZ: found.worldZ,
                roofH: found.roofH,
              };
            }
          }
        }

        if (bestTarget) {
          const cur = selectedBuildingRef.current;
          const isSameSpot =
            cur &&
            cur.artistId === bestTarget.artist.id &&
            Math.hypot(cur.x - bestTarget.worldX, cur.z - bestTarget.worldZ) < 0.25;
          if (isSameSpot) {
            handleEnterGallery(bestTarget.artist);
          } else {
            if (cur && cur.artistId !== bestTarget.artist.id) {
              const prevEl = cottageDomRefs.current[cur.artistId];
              if (prevEl) prevEl.style.display = 'none';
            }
            selectedBuildingRef.current = {
              artistId: bestTarget.artist.id,
              x: bestTarget.worldX,
              y: bestTarget.roofH,
              z: bestTarget.worldZ,
            };
            // Prefetch artworks + sponsorships + route + V2 interior & guestbook on first click!
            fetchSingleArtistFromSupabase(bestTarget.artist.id).catch(() => {});
            fetchSponsorshipsPageFromSupabase(bestTarget.artist.id, { offset: 0, limit: SPONSORSHIP_PAGE_LIMIT }).catch(() => {});
            router.prefetch(`/gallery/${bestTarget.artist.id}`);
            preloadCubeCoreAssets();
            playSfx('click');
          }
          return;
        } else {
          if (selectedBuildingRef.current) {
            const prevEl = cottageDomRefs.current[selectedBuildingRef.current.artistId];
            if (prevEl) prevEl.style.display = 'none';
          }
          selectedBuildingRef.current = null;
        }
      }
      playSfx('click');
    },
    [handleEnterGallery, playSfx, router]
  );

  // Build & Sync 3D Autumn Cottage Village Roadmap Diorama (Optimized for Instant Load & 60fps)
  useEffect(() => {
    const container = threeMapRef.current;
    if (!container) return;
    if (!user && !isGuest) {
      clickableCharMeshesRef.current = [];
      clickableMeshesRef.current = [];
      clickableBuildingsInstMeshRef.current = null;
      clickableBuildingEntriesRef.current = [];
      container.innerHTML = '';
      return;
    }

    // === ARTPOP SEOUL TERRAIN V1 + BUILDING LAYOUT V3 + 2-TIER INSTANCED LOD ===
    setIsTerrainLoading(true);
    let isSceneDisposed = false;
    let attachedTerrainScene: THREE.Group | null = null;
    let animateWaterFn: ((elapsedSeconds: number) => void) | null = null;
    let collisionEngine: SeoulTerrainCollisionEngine | null = null;
    let buildingLODController: SeoulBuildingLODController<Artist> | null = null;
    let updateTerrainVisibilityFn: ((fx: number, fz: number, isOverview: boolean, force?: boolean) => void) | null = null;

    const applySrgbToObjectTextures = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const anyObj = obj as THREE.Mesh | THREE.Sprite;
        const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i] as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.SpriteMaterial | undefined;
          if (mat && mat.map && mat.map.colorSpace !== THREE.SRGBColorSpace) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.needsUpdate = true;
          }
        }
      });
    };

    const scene = new THREE.Scene();

    const w = container.clientWidth || 1200;
    const h = container.clientHeight || 800;
    const aspect = w / h;

    const camera = new THREE.PerspectiveCamera(
      computeWorldMapFov(wmOrbitRef.current.distance, aspect),
      aspect,
      0.1,
      460
    );
    cameraRef.current = camera;
    if (zoomLabelRef.current) {
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.6;
      const initPct = Math.max(0.32, Math.min(1.8, baseDist / Math.max(1.2, wmOrbitRef.current.distance)));
      zoomRef.current = Number(initPct.toFixed(3));
      zoomLabelRef.current.textContent = `${Math.round(initPct * 100)}%`;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const initMaxDpr = w <= 900 ? 1.25 : 1.5;
    renderer.setPixelRatio(Math.max(1, Math.min(window.devicePixelRatio || 1, initMaxDpr)));
    renderer.setSize(w, h);
    const onWebglContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    const onWebglContextRestored = () => {
      if (!isSceneDisposed) {
        setWebglRestoreSeq((s) => s + 1);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', onWebglContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onWebglContextRestored, false);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Exact V3 AgX + sRGB + Sun (#F3DDB6 / 2.0) + Hemisphere (#D9E1E6 / #8F8A75 / 1.2) from ARTPOP_Lighting.json
    let activeLightingJson: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON;
    let applyTerrainLightingFn: ((spec: SeoulLightingJson) => void) | null = null;
    const lightingRig = configureSeoulLighting(
      renderer,
      scene,
      charPosRef.current.x,
      charPosRef.current.z,
      activeLightingJson
    );
    loadSeoulLightingJSON().then((loadedSpec) => {
      if (isSceneDisposed) return;
      activeLightingJson = loadedSpec;
      lightingRig.applySpec(loadedSpec);
      applyTerrainLightingFn?.(loadedSpec);
    });

    // Legacy outer ground plane (in V2 the closed sky+mountain panorama dome cleanly fills behind Seoul's curved edge with no flat shelf)
    if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
      const outerBackdrop = new THREE.Mesh(
        new THREE.PlaneGeometry(680, 680),
        new THREE.MeshStandardMaterial({ color: boostSrgbHexSaturation(0x88a894), roughness: 0.88, metalness: 0.02 })
      );
      outerBackdrop.rotation.x = -Math.PI / 2;
      outerBackdrop.position.y = -0.58;
      outerBackdrop.receiveShadow = false;
      outerBackdrop.matrixAutoUpdate = false;
      outerBackdrop.updateMatrix();
      scene.add(outerBackdrop);
    }

    const cottageLiveAnchors: { x: number; z: number; artist: Artist; lastVisible: boolean; lastTransform: string }[] = [];
    clickableMeshesRef.current = [];
    meshToBuildingMapRef.current = new WeakMap();
    clickableBuildingsInstMeshRef.current = null;
    clickableBuildingEntriesRef.current = [];

    const registerClickableMesh = (
      mesh: THREE.Mesh,
      artist: Artist,
      worldX: number,
      worldZ: number,
      roofH: number
    ) => {
      clickableMeshesRef.current.push(mesh);
      meshToBuildingMapRef.current.set(mesh, { mesh, artist, worldX, worldZ, roofH });
    };

    const artistRoofTagMatCache = new Map<string, THREE.SpriteMaterial>();
    const roofNameTagEntries: { sprite: THREE.Sprite; wx: number; wz: number; artistId: string }[] = [];

    const getArtistRoofTagMaterial = (label: string): THREE.SpriteMaterial | null => {
      const cached = artistRoofTagMatCache.get(label);
      if (cached) return cached;
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 128;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const displayText = label.length > 9 ? `${label.slice(0, 8)}…` : label;
      const pillW = Math.min(488, Math.max(210, displayText.length * 54 + 88));
      const pillX = (cv.width - pillW) / 2;
      const pillY = 22;
      const pillH = 84;
      const radius = 42;
      ctx.fillStyle = 'rgba(64, 39, 18, 0.90)';
      ctx.beginPath();
      ctx.moveTo(pillX + radius, pillY);
      ctx.lineTo(pillX + pillW - radius, pillY);
      ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + radius);
      ctx.lineTo(pillX + pillW, pillY + pillH - radius);
      ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - radius, pillY + pillH);
      ctx.lineTo(pillX + radius, pillY + pillH);
      ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - radius);
      ctx.lineTo(pillX, pillY + radius);
      ctx.quadraticCurveTo(pillX, pillY, pillX + radius, pillY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ecd09c';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 52px Pretendard, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayText, cv.width / 2, 66);

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
      artistRoofTagMatCache.set(label, mat);
      return mat;
    };

    const addArtistRoofNameTag = (artistName: string, wx: number, wz: number, yPos = 1.24, artistId = '') => {
      const label = (artistName || '').trim();
      if (!label) return;
      const mat = getArtistRoofTagMaterial(label);
      if (!mat) return;
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(wx, yPos, wz);
      sprite.scale.set(1.12, 0.28, 1);
      sprite.renderOrder = 20;
      sprite.visible = false; // Distance-culled dynamically around player in animateMap()
      sprite.matrixAutoUpdate = false;
      sprite.updateMatrix();
      scene.add(sprite);
      sprite.updateMatrixWorld(true);
      roofNameTagEntries.push({ sprite, wx, wz, artistId });
    };

    const plazaArtist = villageArtists.find((a) => a.isPlaza);
    const cafeArtist = villageArtists.find((a) => a.isCafe);
    const grandArtist = villageArtists.find((a) => a.isGrand && !a.isPlaza && !a.isCafe);
    const galleryArtists = villageArtists.filter((a) => !a.isPlaza && !a.isCafe && a.id !== grandArtist?.id);

    const plotToBuildingSlot = (p: SeoulPlotEntry): SeoulBuildingSlot => ({
      id: p.v3Id,
      type: p.type,
      position_xz: [p.x, p.z],
      position_xyz: [p.x, p.y, p.z],
      size_units: p.w,
      yaw_y_deg_for_model_front_plus_z: p.yawDeg,
      yaw_y_rad_for_model_front_plus_z: p.yawRad,
    });

    // Session-cached parallel load: Seoul 520 Plot List + Collision Engine + ARTPOP_GALLERY_BASE_V2.glb + Custom Plot GLBs
    Promise.all([
      loadCachedSeoulPlotList(),
      loadCachedSeoulCollisionEngine(),
      loadSeoulGalleryV3Template().catch((err) => {
        console.warn('[WorldMap] Failed to load ARTPOP_GALLERY_BASE_V2.glb, falling back to LOD:', err);
        return null;
      }),
      loadSeoulCustomBuildingTemplates().catch((err) => {
        console.warn('[WorldMap] Failed to load custom plot building GLBs:', err);
        return {} as Record<string, SeoulCustomBuildingTemplate>;
      }),
    ])
      .then(([plotListData, cachedCollisionEngine, galleryV3Template, customBuildingTemplates]) => {
        if (isSceneDisposed) return;

        collisionEngine = cachedCollisionEngine;
        setMinimapRoadsD(cachedCollisionEngine.minimapRoadsD || '');

        const allPlots = (plotListData.plots || []).filter((p) => p.active !== false);
        const plotByCode = new Map<string, SeoulPlotEntry>();
        for (let i = 0; i < allPlots.length; i++) plotByCode.set(allPlots[i].code, allPlots[i]);

        const occupiedCollisionList: Array<{ id: string; x: number; z: number; size: number; yaw: number }> = [];
        const assignedByPlotCode = new Map<string, Artist>();

        // Pass 1 (2중 조건 엄격 적용): hide_from_world_map=true AND 유효한 plot_code가 지정된 작가만 정확히 해당 부지에 배치
        const allPlaceableArtists: Artist[] = [...(grandArtist ? [grandArtist] : []), ...galleryArtists];
        allPlaceableArtists.forEach((artist) => {
          const code = normalizeSeoulPlotCode(artist.plotCode);
          const targetPlot = code ? plotByCode.get(code) : undefined;
          if (
            code &&
            targetPlot &&
            !targetPlot.type.startsWith('landmark') &&
            !assignedByPlotCode.has(code)
          ) {
            assignedByPlotCode.set(code, artist);
          }
        });

        // Pass 2: 기본 마을 카페는 지정 plot_code 또는 기본 부지 A-108 (SHOP_007)에 배치
        if (cafeArtist) {
          const cafeCode = normalizeSeoulPlotCode(cafeArtist.plotCode) || 'A-108';
          if (plotByCode.has(cafeCode) && !assignedByPlotCode.has(cafeCode)) {
            assignedByPlotCode.set(cafeCode, cafeArtist);
          }
        }

        // Compute logged-in artist's own cube position on the minimap ONLY if their cube actually appears on the roadmap
        let resolvedMyCubePos: { xPct: number; zPct: number } | null = null;
        if (user) {
          assignedByPlotCode.forEach((assignedArtist, plotCode) => {
            if (resolvedMyCubePos) return;
            if (assignedArtist.isPlaza || assignedArtist.isCafe || assignedArtist.isUserRoom) return;
            const matchesMe =
              (Boolean(user.artistId) && assignedArtist.id === user.artistId) ||
              (Boolean(assignedArtist.userId) && assignedArtist.userId === user.id) ||
              (user.isArtist &&
                Boolean(user.nickname) &&
                (assignedArtist.nickname === user.nickname || assignedArtist.name === user.nickname));
            if (matchesMe) {
              const p = plotByCode.get(plotCode);
              if (p) resolvedMyCubePos = worldToSeoulMiniMapPct(p.x, p.z);
            }
          });
        }
        setMyCubePos(resolvedMyCubePos);

        // Compute the 4 Seoul landmark pins dynamically on the roadmap minimap (blue markers only)
        const resolvedLandmarks: MiniMapLandmarkPin[] = [];
        for (let i = 0; i < SEOUL_MINIMAP_LANDMARK_CODES.length; i++) {
          const code = SEOUL_MINIMAP_LANDMARK_CODES[i];
          const lp = plotByCode.get(code);
          if (lp) {
            const pct = worldToSeoulMiniMapPct(lp.x, lp.z);
            resolvedLandmarks.push({
              code,
              xPct: pct.xPct,
              zPct: pct.zPct,
            });
          }
        }
        setLandmarkPins(resolvedLandmarks);

        // Pass 3: Render ALL 520 roadmap buildings (100% always visible via full-detail Gallery_v3_33KB InstancedMesh + Custom Plot GLBs at A-109 / B-111 + Shadow Proxy + Instanced Hitbox)
        const unitHeight = galleryV3Template ? galleryV3Template.unitHeight : 1.02;
        const allBuildingSlots: SeoulBuildingSlot[] = [];
        const roofHexBySlotIndex: number[] = [];
        const clickableTargets: SeoulClickableTargetSpec<Artist>[] = [];
        const excludedDetailSlotIndices = new Set<number>();
        const customBuildingGroups: THREE.Group[] = [];

        for (let i = 0; i < allPlots.length; i++) {
          const plot = allPlots[i];
          const slot = plotToBuildingSlot(plot);
          allBuildingSlots.push(slot);

          const customTpl = customBuildingTemplates ? customBuildingTemplates[plot.code] : undefined;
          if (customTpl) {
            excludedDetailSlotIndices.add(i);
            customBuildingGroups.push(instantiateSeoulCustomBuilding(customTpl, slot));
          }

          occupiedCollisionList.push({
            id: plot.code,
            x: plot.x,
            z: plot.z,
            size: plot.w,
            yaw: plot.yawRad,
          });

          const assigned = assignedByPlotCode.get(plot.code);
          const linkedArtist = plot.type === 'central_gallery' ? assigned || grandArtist : assigned;
          roofHexBySlotIndex.push(
            resolveSeoulRoofColorHex(linkedArtist?.themeColor, plot.x, plot.z, i * 17 + 7)
          );
          if (linkedArtist) {
            const slotScale = Math.max(0.5, plot.w || 1);
            const roofH = (customTpl ? customTpl.unitHeight : unitHeight) * slotScale;
            clickableTargets.push({
              slotIndex: i,
              worldX: plot.x,
              worldZ: plot.z,
              roofH: roofH + 0.08,
              data: linkedArtist,
            });
            cottageLiveAnchors.push({ x: plot.x, z: plot.z, artist: linkedArtist, lastVisible: false, lastTransform: '' });
            if (!linkedArtist.isPlaza && !linkedArtist.isCafe && !linkedArtist.isUserRoom) {
              addArtistRoofNameTag(linkedArtist.nickname || linkedArtist.name, plot.x, plot.z, roofH + 0.28, linkedArtist.id);
            }
          }
        }

        buildingLODController = createSeoulBuildingLODController(
          galleryV3Template,
          allBuildingSlots,
          roofHexBySlotIndex,
          clickableTargets,
          excludedDetailSlotIndices
        );
        for (let cIdx = 0; cIdx < customBuildingGroups.length; cIdx++) {
          buildingLODController.group.add(customBuildingGroups[cIdx]);
        }
        scene.add(buildingLODController.group);
        clickableBuildingsInstMeshRef.current = buildingLODController.clickableMesh;
        clickableBuildingEntriesRef.current = buildingLODController.clickableEntries;

        collisionEngine.setOccupiedBuildings(occupiedCollisionList);

        // Validate player spawn against Seoul terrain polygons & obstacles
        const safeSpawn = collisionEngine.clampWalkableSpawn(charPosRef.current.x, charPosRef.current.z);
        charPosRef.current.x = safeSpawn.x;
        charPosRef.current.z = safeSpawn.z;
        const spawnY = collisionEngine.getGroundHeight(safeSpawn.x, safeSpawn.z);
        charRig.characterGroup.position.set(safeSpawn.x, spawnY, safeSpawn.z);
        const initOverview = wmOrbitRef.current.distance >= 12.5;
        buildingLODController.updateLOD(camera, safeSpawn.x, safeSpawn.z, initOverview, true);
        updateTerrainVisibilityFn?.(safeSpawn.x, safeSpawn.z, initOverview, true);
        lightingRig.follow(safeSpawn.x, safeSpawn.z, true, initOverview);
      })
      .catch((err) => {
        console.warn('[WorldMap] Failed to load Seoul plot list / collision JSON:', err);
      });

    // Session-cached Draco-compressed ARTPOP_Seoul_Terrain_V1.glb (pre-decoded & batched ONCE across login/re-entry!)
    loadCachedSeoulTerrainBundle(activeLightingJson)
      .then(({ scene: terrain, prepared, terrainOpt }) => {
        if (isSceneDisposed) return;
        attachedTerrainScene = terrain;
        scene.add(terrain);

        prepared.applyLightingSpec(activeLightingJson);
        animateWaterFn = prepared.animateWater;
        applyTerrainLightingFn = prepared.applyLightingSpec;

        // Wire Central Plaza Fountain at (0, 0) in the GLB so clicking it enters the Plaza cube
        if (plazaArtist && prepared.fountainMeshes.length > 0) {
          prepared.fountainMeshes.forEach((fm) => {
            registerClickableMesh(fm, plazaArtist, 0, 0, 1.85);
          });
        }

        updateTerrainVisibilityFn = terrainOpt.updateVisibility;
        const initOverview = wmOrbitRef.current.distance >= 12.5;
        updateTerrainVisibilityFn(charPosRef.current.x, charPosRef.current.z, initOverview, true);

        lightingRig.follow(charPosRef.current.x, charPosRef.current.z, true, initOverview);
        setIsTerrainLoading(false);
      })
      .catch((err) => {
        console.error('[WorldMap] Failed to load ARTPOP_Seoul_Terrain_V1.glb:', err);
        setIsTerrainLoading(false);
      });

    // Build 3D Character & Calico Cat Companion
    const activeSelfUser = latestUserRef.current || user;
    const resolvedSelfNick = activeSelfUser
      ? String(activeSelfUser.nickname || activeSelfUser.name || activeSelfUser.id || '').trim() || '회원'
      : '관람객';
    const charRig = build3DCharacterRig(activeSelfUser, 1.0, { isSelf: true });
    applySrgbToObjectTextures(charRig.characterGroup);
    charRig.characterGroup.position.set(charPosRef.current.x, 0, charPosRef.current.z);
    charRig.characterGroup.rotation.y = charPosRef.current.angle;
    scene.add(charRig.characterGroup);
    showSpeechBubbleRef.current = charRig.showSpeechBubble;
    selfTagUpdaterRef.current = charRig.updateNameTag;
    if (activeSelfUser) {
      charRig.updateNameTag(resolvedSelfNick);
    }

    // Spawn Clickable Other Characters (유저 및 작가 캐릭터) around the Village Plaza & Roads
    clickableCharMeshesRef.current = [];
    meshToCharProfileMapRef.current = new WeakMap();
    const charHitGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10);
    charHitGeo.userData.shared = true;
    const charHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    charHitMat.userData.shared = true;
    const registerCharacterRigForClick = (
      rigGroup: THREE.Group,
      profileTarget: CharacterProfileTarget
    ): THREE.Mesh => {
      const hitBox = new THREE.Mesh(charHitGeo, charHitMat);
      hitBox.position.set(0, 0.45, 0);
      rigGroup.add(hitBox);
      // Register ONLY the single lightweight cylinder hitbox (20 tris) instead of all avatar sub-meshes!
      clickableCharMeshesRef.current.push(hitBox);
      meshToCharProfileMapRef.current.set(hitBox, profileTarget);
      return hitBox;
    };

    const myOwnArt = user
      ? artistsRef.current.find((a) => a.id === user.artistId || a.name === user.nickname || a.name === user.name)
      : undefined;
    if (user) {
      const selfProfileTarget: CharacterProfileTarget = {
        id: myOwnArt?.id || user.artistId || '__SELF__',
        userId: user.id,
        name: user.nickname || user.name || '관람객',
        buildingName:
          myOwnArt?.buildingName ||
          user.buildingName ||
          `${user.nickname || user.name || '관람객'}의 ${user.isArtist ? '갤러리' : '큐브'}`,
        isUserRoom: myOwnArt ? Boolean(myOwnArt.isUserRoom) : !user.isArtist,
        isSelf: true,
        bio:
          myOwnArt?.bio ||
          user.bio ||
          (user.isArtist
            ? '나만의 3D 코티지 갤러리에서 작품을 선보이는 작가입니다.'
            : '아직 등록된 프로필 소개가 없습니다.'),
        statement: myOwnArt?.statement || user.statement || '방문을 환영합니다!',
        characterCustom: user.characterCustom || DEFAULT_CHAR_CUSTOM,
      };
      selfProfileTargetRef.current = selfProfileTarget;
      registerCharacterRigForClick(charRig.characterGroup, selfProfileTarget);
    }

    // Real-time multi-user position sync (65~95ms volatile Broadcast + Presence + 60fps Lerp Interpolation)
    interface RemotePeerRigEntry {
      userId?: string;
      isGuest: boolean;
      nickname: string;
      charCustomSig: string;
      profileTarget: CharacterProfileTarget;
      hitBox: THREE.Mesh;
      rig: ReturnType<typeof build3DCharacterRig>;
      motion: PeerMotionState;
      curX: number;
      curZ: number;
      walkTime: number;
      lastSeen: number;
    }
    const remotePeers = new Map<string, RemotePeerRigEntry>();

    const removePeerFromScene = (peerKey: string, peer: RemotePeerRigEntry) => {
      peer.rig.disposeSpeechTimer();
      clickableCharMeshesRef.current = clickableCharMeshesRef.current.filter((m) => m !== peer.hitBox);
      scene.remove(peer.rig.characterGroup);
      disposeObject3D(peer.rig.characterGroup);
      remotePeers.delete(peerKey);
    };

    const maybeUpgradePeerRig = (peer: RemotePeerRigEntry, payload: RealtimePeerPositionPayload) => {
      if (peer.isGuest && !payload.userId) return;
      if (!payload.characterCustom) return;
      const nextSig = JSON.stringify(payload.characterCustom);
      if (!nextSig || nextSig === peer.charCustomSig) return;
      const oldGroup = peer.rig.characterGroup;
      const posX = oldGroup.position.x;
      const posY = oldGroup.position.y;
      const posZ = oldGroup.position.z;
      const rotY = oldGroup.rotation.y;
      peer.rig.disposeSpeechTimer();
      clickableCharMeshesRef.current = clickableCharMeshesRef.current.filter((m) => m !== peer.hitBox);
      scene.remove(oldGroup);
      disposeObject3D(oldGroup);
      const fakeProfile = {
        id: payload.userId || peer.userId || payload.peerId,
        name: peer.nickname,
        nickname: peer.nickname,
        email: '',
        phone: '',
        coins: 0,
        characterCustom: payload.characterCustom,
        createdAt: '',
      };
      const nextRig = build3DCharacterRig(fakeProfile, 1.0);
      applySrgbToObjectTextures(nextRig.characterGroup);
      nextRig.characterGroup.position.set(posX, posY, posZ);
      nextRig.characterGroup.rotation.y = rotY;
      scene.add(nextRig.characterGroup);
      peer.isGuest = false;
      peer.profileTarget.characterCustom = payload.characterCustom;
      peer.hitBox = registerCharacterRigForClick(nextRig.characterGroup, peer.profileTarget);
      peer.rig = nextRig;
      peer.charCustomSig = nextSig;
    };

    const handlePeerPosition = (payload: RealtimePeerPositionPayload) => {
      if (!payload?.peerId) return;
      if (payload.peerId.endsWith(`-${peerSessionIdRef.current}`)) return;
      if (
        activeSelfUser?.id &&
        ((payload.userId && payload.userId === activeSelfUser.id) ||
          payload.peerId.startsWith(`${activeSelfUser.id}-peer-`))
      ) {
        return;
      }

      const nowPerf = performance.now();
      let peer = remotePeers.get(payload.peerId);
      // Presence sync snapshots ONLY spawn missing peers; never rewind an active live-moving peer!
      // Still apply live nickname & delayed characterCustom updates immediately so remote avatars stay accurate.
      if (payload.fromPresence && peer) {
        if (payload.nickname && payload.nickname !== peer.nickname) {
          peer.nickname = payload.nickname;
          peer.rig.updateNameTag(payload.nickname);
          peer.profileTarget.name = payload.nickname;
        }
        maybeUpgradePeerRig(peer, payload);
        peer.lastSeen = nowPerf;
        return;
      }

      if (!peer) {
        // Remove any older peer session belonging to the same userId ONLY when spawning a new peer (not on every 15Hz packet!)
        if (payload.userId) {
          remotePeers.forEach((existingPeer, existingKey) => {
            if (existingKey !== payload.peerId && existingPeer.userId === payload.userId) {
              removePeerFromScene(existingKey, existingPeer);
            }
          });
        }
        const isGuestPeer =
          !payload.userId &&
          (payload.peerId.startsWith('guest-') || !payload.nickname || payload.nickname === '관람객');
        const fakeProfile = isGuestPeer
          ? null
          : {
              id: payload.userId || payload.peerId,
              name: payload.nickname,
              nickname: payload.nickname,
              email: '',
              phone: '',
              coins: 0,
              characterCustom: payload.characterCustom,
              createdAt: '',
            };
        const rig = build3DCharacterRig(fakeProfile, 1.0);
        applySrgbToObjectTextures(rig.characterGroup);
        const peerY = Number.isFinite(payload.y) ? payload.y : 0;
        rig.characterGroup.position.set(payload.x, peerY, payload.z);
        rig.characterGroup.rotation.y = payload.angle;
        scene.add(rig.characterGroup);
        const matchedPeerArt = isGuestPeer
          ? undefined
          : artistsRef.current.find(
              (a) =>
                (payload.userId && a.userId === payload.userId) ||
                a.nickname === payload.nickname ||
                a.name === payload.nickname
            );
        const peerProfileTarget: CharacterProfileTarget = {
          id: matchedPeerArt?.id || payload.userId || payload.peerId,
          userId: payload.userId || matchedPeerArt?.userId,
          name: matchedPeerArt?.nickname || matchedPeerArt?.name || payload.nickname || '관람객',
          buildingName: matchedPeerArt?.buildingName || `${payload.nickname || '관람객'}의 큐브`,
          isUserRoom: matchedPeerArt ? Boolean(matchedPeerArt.isUserRoom) : true,
          bio: matchedPeerArt?.bio || '',
          statement: matchedPeerArt?.statement || '방문을 환영합니다!',
          characterCustom: payload.characterCustom || matchedPeerArt?.characterCustom,
        };
        const peerHitBox = registerCharacterRigForClick(rig.characterGroup, peerProfileTarget);
        const motion = createPeerMotionState(
          payload.x,
          peerY,
          payload.z,
          payload.angle,
          Boolean(payload.isMoving),
          nowPerf,
          payload.sentAt,
          payload.seq,
          payload.vx,
          payload.vz,
          payload.jy,
          payload.vy,
          payload.air
        );
        peer = {
          userId: payload.userId,
          isGuest: isGuestPeer,
          nickname: isGuestPeer ? '관람객' : payload.nickname || '관람객',
          charCustomSig: payload.characterCustom ? JSON.stringify(payload.characterCustom) : '',
          profileTarget: peerProfileTarget,
          hitBox: peerHitBox,
          rig,
          motion,
          curX: payload.x,
          curZ: payload.z,
          walkTime: 0,
          lastSeen: nowPerf,
        };
        remotePeers.set(payload.peerId, peer);
      } else {
        peer.userId = payload.userId || peer.userId;
        if (payload.nickname && payload.nickname !== peer.nickname) {
          peer.nickname = payload.nickname;
          peer.rig.updateNameTag(payload.nickname);
          peer.profileTarget.name = payload.nickname;
        }
        maybeUpgradePeerRig(peer, payload);
        pushPeerMotionSnapshot(peer.motion, payload, 0, nowPerf);
        peer.lastSeen = nowPerf;
      }
    };

    const handlePeerChat = (peerId: string, text: string) => {
      const peer = remotePeers.get(peerId);
      if (peer) {
        peer.rig.showSpeechBubble(text);
      }
    };

    const handlePeerLeave = (leftPeerId: string, leftUserId?: string) => {
      if (leftPeerId) {
        const peer = remotePeers.get(leftPeerId);
        if (peer) {
          removePeerFromScene(leftPeerId, peer);
        }
      }
      if (leftUserId) {
        Array.from(remotePeers.entries()).forEach(([peerKey, peer]) => {
          if (peer.userId === leftUserId || peerKey.startsWith(`${leftUserId}-peer-`)) {
            removePeerFromScene(peerKey, peer);
          }
        });
      }
    };

    const realtimeSync = createRealtimePositionSync({
      roomId: 'worldmap',
      peerId: `${activeSelfUser?.id || 'guest'}-${peerSessionIdRef.current}`,
      userId: activeSelfUser?.id,
      nickname: resolvedSelfNick,
      characterCustom: activeSelfUser?.characterCustom,
      initialPos: {
        x: charPosRef.current.x,
        y: 0,
        z: charPosRef.current.z,
        angle: charPosRef.current.angle,
        isMoving: false,
      },
      onPeerPosition: handlePeerPosition,
      onPeerChat: handlePeerChat,
      onPeerLeave: handlePeerLeave,
    });
    broadcastChatRef.current = realtimeSync.sendChatBubble;
    realtimeSyncRef.current = realtimeSync;

    // Seoul V1 Collision, Arched Bridge Deck Height & Bench Support Helpers
    const getTerrainHeight = (px: number, pz: number): number => {
      if (collisionEngine) return collisionEngine.getGroundHeight(px, pz);
      return 0;
    };
    charRig.characterGroup.position.y = getTerrainHeight(charPosRef.current.x, charPosRef.current.z);

    const getBenchSupportHeight = (px: number, pz: number, curJumpY: number): number => {
      if (collisionEngine) return collisionEngine.getBenchSupportHeight(px, pz, curJumpY);
      return 0;
    };

    const isPositionBlocked = (nx: number, nz: number, curX: number, curZ: number, curJumpY: number): boolean => {
      if (collisionEngine) {
        if (collisionEngine.isPositionBlocked(nx, nz, curX, curZ, curJumpY, 0.11)) {
          return true;
        }
      } else {
        // Fallback fountain guard before JSON resolves (~20ms)
        if (Math.hypot(nx, nz) < 1.5 && Math.hypot(nx, nz) < Math.hypot(curX, curZ)) {
          return true;
        }
      }
      // Character-to-character collision (allow closer overlap while preventing ghost pass-through)
      const CHAR_COLLISION_RADIUS = 0.15;
      let blockedByPeer = false;
      remotePeers.forEach((peer) => {
        if (blockedByPeer) return;
        const dNew = Math.hypot(nx - peer.curX, nz - peer.curZ);
        const dCur = Math.hypot(curX - peer.curX, curZ - peer.curZ);
        if (dNew < CHAR_COLLISION_RADIUS && dNew < dCur) blockedByPeer = true;
      });
      if (blockedByPeer) return true;
      return false;
    };

    // Mouse Drag Camera Orbit & Throttled Hover Raycast
    let isPointerDown = false;
    let prevMouse = { x: 0, y: 0 };
    let lastHoverCheckTime = 0;
    const hoverRaycaster = new THREE.Raycaster();
    const hoverMouseVec = new THREE.Vector2();
    const mapAreaEl = mapRef.current;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (
        document.activeElement instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        document.activeElement.blur();
      }
      isPointerDown = true;
      dragDistRef.current = 0;
      prevMouse = { x: e.clientX, y: e.clientY };
    };

    let cachedMapRect: DOMRect | null = mapAreaEl ? mapAreaEl.getBoundingClientRect() : null;
    let lastHoverCursor = 'default';
    const onMouseMove = (e: MouseEvent) => {
      if (!isPointerDown) {
        const now = performance.now();
        if (now - lastHoverCheckTime < 55 || keysPressedRef.current.size > 0) return;
        lastHoverCheckTime = now;

        if (
          mapAreaEl &&
          cameraRef.current &&
          (clickableMeshesRef.current.length > 0 ||
            clickableCharMeshesRef.current.length > 0 ||
            clickableBuildingsInstMeshRef.current !== null)
        ) {
          const rect = cachedMapRect || (cachedMapRect = mapAreaEl.getBoundingClientRect());
          if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
            hoverMouseVec.set(
              ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
              -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
            );
            hoverRaycaster.setFromCamera(hoverMouseVec, cameraRef.current);
            const charHits =
              clickableCharMeshesRef.current.length > 0
                ? hoverRaycaster.intersectObjects(clickableCharMeshesRef.current, false)
                : [];
            let hasHover = charHits.length > 0;
            if (!hasHover && clickableBuildingsInstMeshRef.current) {
              hasHover = hoverRaycaster.intersectObject(clickableBuildingsInstMeshRef.current, false).length > 0;
            }
            if (!hasHover && clickableMeshesRef.current.length > 0) {
              hasHover = hoverRaycaster.intersectObjects(clickableMeshesRef.current, false).length > 0;
            }
            const nextCursor = hasHover ? 'pointer' : 'default';
            if (nextCursor !== lastHoverCursor) {
              lastHoverCursor = nextCursor;
              mapAreaEl.style.cursor = nextCursor;
            }
          }
        }
        return;
      }
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      dragDistRef.current += Math.hypot(dx, dy);
      prevMouse = { x: e.clientX, y: e.clientY };
      wmOrbitRef.current.yaw -= dx * 0.006;
      wmOrbitRef.current.pitch = Math.max(-0.65, Math.min(1.15, wmOrbitRef.current.pitch + dy * 0.0055));
    };

    const onMouseUp = () => {
      isPointerDown = false;
    };

    // Mobile Touch Camera Orbit (1-finger) & Pinch-to-Zoom (2-finger), multi-touch safe alongside joystick
    let activeTouchId: number | null = null;
    let prevTouch = { x: 0, y: 0 };
    let pinchStartDist = 0;
    let pinchStartOrbitDist = wmOrbitRef.current.distance;

    const isTouchIgnoredTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('.mobile-joystick-zone, button, input, textarea, select, a'));
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isTouchIgnoredTarget(e.target)) return;
      if (
        document.activeElement instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        document.activeElement.blur();
      }
      const canvasTouches: Touch[] = [];
      for (let i = 0; i < e.touches.length; i++) {
        if (!isTouchIgnoredTarget(e.touches[i].target)) {
          canvasTouches.push(e.touches[i]);
        }
      }
      if (canvasTouches.length >= 2) {
        activeTouchId = null;
        pinchStartDist = Math.hypot(
          canvasTouches[0].clientX - canvasTouches[1].clientX,
          canvasTouches[0].clientY - canvasTouches[1].clientY
        );
        pinchStartOrbitDist = wmOrbitRef.current.distance;
        dragDistRef.current = 20;
      } else if (canvasTouches.length === 1) {
        pinchStartDist = 0;
        activeTouchId = canvasTouches[0].identifier;
        prevTouch = { x: canvasTouches[0].clientX, y: canvasTouches[0].clientY };
        dragDistRef.current = 0;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const canvasTouches: Touch[] = [];
      for (let i = 0; i < e.touches.length; i++) {
        if (!isTouchIgnoredTarget(e.touches[i].target)) {
          canvasTouches.push(e.touches[i]);
        }
      }
      if (canvasTouches.length >= 2 && pinchStartDist > 10) {
        e.preventDefault();
        const curDist = Math.hypot(
          canvasTouches[0].clientX - canvasTouches[1].clientX,
          canvasTouches[0].clientY - canvasTouches[1].clientY
        );
        const scale = pinchStartDist / Math.max(10, curDist);
        const maxDist = isCompactMobileViewport() ? 18.0 : 16.0;
        const baseDist = isCompactMobileViewport() ? 7.6 : 5.6;
        wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, pinchStartOrbitDist * scale));
        const pct = Math.max(0.32, Math.min(1.8, baseDist / wmOrbitRef.current.distance));
        zoomRef.current = Number(pct.toFixed(3));
        if (zoomLabelRef.current) {
          zoomLabelRef.current.textContent = `${Math.round(pct * 100)}%`;
        }
        camera.fov = computeWorldMapFov(wmOrbitRef.current.distance, camera.aspect);
        camera.updateProjectionMatrix();
        dragDistRef.current += 20;
        return;
      }
      if (activeTouchId === null) return;
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (t.identifier === activeTouchId) {
          const dx = t.clientX - prevTouch.x;
          const dy = t.clientY - prevTouch.y;
          const step = Math.hypot(dx, dy);
          dragDistRef.current += step;
          if (dragDistRef.current > 3) {
            e.preventDefault();
          }
          prevTouch = { x: t.clientX, y: t.clientY };
          wmOrbitRef.current.yaw -= dx * 0.0065;
          wmOrbitRef.current.pitch = Math.max(-0.65, Math.min(1.15, wmOrbitRef.current.pitch + dy * 0.0055));
          break;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchStartDist > 0 && e.touches.length < 2) {
        pinchStartDist = 0;
      }
      if (activeTouchId !== null) {
        let stillActive = false;
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === activeTouchId) {
            stillActive = true;
            break;
          }
        }
        if (!stillActive) activeTouchId = null;
      }
    };

    // Immediate Set-based Keyboard Movement, Spacebar Jump & Enter Chat Focus
    let jumpY = 0;
    let jumpVel = 0;
    let jumpSeq = 0;

    triggerJumpRef.current = () => {
      const curFloorY = getBenchSupportHeight(charPosRef.current.x, charPosRef.current.z, jumpY);
      if (jumpY <= curFloorY + 0.01) {
        jumpVel = 3.8;
        jumpSeq += 1;
        playSfx('click');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const activeTag = document.activeElement?.tagName;
      if (
        (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) ||
        (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag))
      ) {
        return;
      }
      if (e.key === 'Enter') {
        if (!user) return;
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        keysPressedRef.current.clear();
        chatInputRef.current?.focus();
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        triggerJumpRef.current?.();
        return;
      }
      const normKey = normalizeMoveKey(e);
      if (
        normKey === 'w' ||
        normKey === 'a' ||
        normKey === 's' ||
        normKey === 'd' ||
        normKey.startsWith('arrow')
      ) {
        e.preventDefault();
        if (!keysPressedRef.current.has(normKey)) {
          keysPressedRef.current.add(normKey);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(normalizeMoveKey(e));
    };

    const onWindowBlur = () => {
      keysPressedRef.current.clear();
    };

    mapAreaEl?.addEventListener('mousedown', onMouseDown);
    mapAreaEl?.addEventListener('touchstart', onTouchStart, { passive: true });
    mapAreaEl?.addEventListener('touchmove', onTouchMove, { passive: false });
    mapAreaEl?.addEventListener('touchend', onTouchEnd, { passive: true });
    mapAreaEl?.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    let viewW = w;
    let viewH = h;
    let cachedMiniMapW = miniMapPinRef.current?.parentElement?.clientWidth || 150;
    let cachedMiniMapH = miniMapPinRef.current?.parentElement?.clientHeight || 108;
    let lastMiniMapX = Infinity;
    let lastMiniMapZ = Infinity;
    let lastSelectedTagKey = '';
    let lastTagCullX = Infinity;
    let lastTagCullZ = Infinity;
    let lastTagCullOverview = false;
    let lastTagCullCount = -1;
    const ROOF_TAG_CULL_R2 = 18.0 * 18.0;
    const LIVE_BADGE_CULL_R2 = 18.0 * 18.0;

    const handleResize = () => {
      viewW = container.clientWidth || 1200;
      viewH = container.clientHeight || 800;
      cachedMapRect = mapAreaEl ? mapAreaEl.getBoundingClientRect() : null;
      cachedMiniMapW = miniMapPinRef.current?.parentElement?.clientWidth || 150;
      cachedMiniMapH = miniMapPinRef.current?.parentElement?.clientHeight || 108;
      lastMiniMapX = Infinity;
      camera.aspect = viewW / Math.max(1, viewH);
      camera.fov = computeWorldMapFov(wmOrbitRef.current.distance, camera.aspect);
      camera.updateProjectionMatrix();
      const maxDpr = viewW <= 900 ? 1.25 : 1.5;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(viewW, viewH);
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    let walkAnimTime = 0;
    let lastSelfTerrainX = Number.NaN;
    let lastSelfTerrainZ = Number.NaN;
    let cachedSelfTerrainY = getTerrainHeight(charPosRef.current.x, charPosRef.current.z);
    let lastSelfShadowScale = -1;
    charRig.leftArmGroup.rotation.z = 0.11;
    charRig.rightArmGroup.rotation.z = -0.11;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const reusablePosPayload = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      jy: 0,
      vy: 0,
      air: false,
      jseq: 0,
      angle: 0,
      isMoving: false,
    };

    const animateMap = () => {
      if (isSceneDisposed || document.hidden) {
        animId = 0;
        return;
      }
      animId = requestAnimationFrame(animateMap);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      const orbit = wmOrbitRef.current;
      const cPos = charPosRef.current;

      const supportY = getBenchSupportHeight(cPos.x, cPos.z, jumpY);
      if (jumpY > supportY || jumpVel > 0) {
        jumpY += jumpVel * dt;
        jumpVel -= 11.0 * dt;
        const nextSupportY = getBenchSupportHeight(cPos.x, cPos.z, jumpY);
        if (jumpY <= nextSupportY && jumpVel <= 0) {
          jumpY = nextSupportY;
          jumpVel = 0;
        } else if (jumpY <= 0) {
          jumpY = 0;
          jumpVel = 0;
        }
      }
      const isAirborne = jumpY > supportY + 0.02;

      // 60fps Set-based WASD / Arrow movement (로그인 캐릭터 · 비로그인 마네킹 이동 속도 100% 동일)
      const WORLDMAP_CHAR_MOVE_SPEED = 3.04;
      const moveSpeed = WORLDMAP_CHAR_MOVE_SPEED * dt;
      let inputFwd = 0;
      let inputRight = 0;
      const keys = keysPressedRef.current;
      let activeKey = '';
      keys.forEach((k) => {
        activeKey = k;
      });
      if (activeKey === 'w' || activeKey === 'arrowup') inputFwd = 1;
      else if (activeKey === 's' || activeKey === 'arrowdown') inputFwd = -1;
      else if (activeKey === 'a' || activeKey === 'arrowleft') inputRight = -1;
      else if (activeKey === 'd' || activeKey === 'arrowright') inputRight = 1;

      let moveDirX = 0;
      let moveDirZ = 0;
      let speedScale = 1.0;
      const joy = joystickVectorRef.current;
      const joyMag = Math.hypot(joy.x, joy.y);
      if (joyMag >= 0.1) {
        const camFwdX = -Math.sin(orbit.yaw);
        const camFwdZ = -Math.cos(orbit.yaw);
        const camRightX = Math.cos(orbit.yaw);
        const camRightZ = -Math.sin(orbit.yaw);
        moveDirX = camFwdX * joy.y + camRightX * joy.x;
        moveDirZ = camFwdZ * joy.y + camRightZ * joy.x;
        speedScale = Math.min(1, joyMag);
      } else if (inputFwd !== 0 || inputRight !== 0) {
        // Snap movement axes to the nearest 90° cardinal direction (North/South/East/West)
        const cardinalYaw = Math.round(orbit.yaw / (Math.PI * 0.5)) * (Math.PI * 0.5);
        const camFwdX = -Math.sin(cardinalYaw);
        const camFwdZ = -Math.cos(cardinalYaw);
        const camRightX = Math.cos(cardinalYaw);
        const camRightZ = -Math.sin(cardinalYaw);

        moveDirX = camFwdX * inputFwd + camRightX * inputRight;
        moveDirZ = camFwdZ * inputFwd + camRightZ * inputRight;
      }

      const moveLen = Math.hypot(moveDirX, moveDirZ);
      let isMovingNow = false;
      const prevCharX = cPos.x;
      const prevCharZ = cPos.z;

      if (moveLen > 0) {
        isMovingNow = true;
        const ndx = moveDirX / moveLen;
        const ndz = moveDirZ / moveLen;
        const stepSpeed = moveSpeed * speedScale;

        const candX = Math.max(SEOUL_WORLD_BOUNDS.minX, Math.min(SEOUL_WORLD_BOUNDS.maxX, cPos.x + ndx * stepSpeed));
        if (!isPositionBlocked(candX, cPos.z, cPos.x, cPos.z, jumpY)) {
          cPos.x = candX;
        }
        const candZ = Math.max(SEOUL_WORLD_BOUNDS.minZ, Math.min(SEOUL_WORLD_BOUNDS.maxZ, cPos.z + ndz * stepSpeed));
        if (!isPositionBlocked(cPos.x, candZ, cPos.x, cPos.z, jumpY)) {
          cPos.z = candZ;
        }

        const targetAngle = Math.atan2(ndx, ndz);
        let diff = targetAngle - cPos.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cPos.angle += diff * Math.min(1, dt * 15);
        while (cPos.angle > Math.PI) cPos.angle -= Math.PI * 2;
        while (cPos.angle < -Math.PI) cPos.angle += Math.PI * 2;

        walkAnimTime += dt * 11;
        const swing = Math.sin(walkAnimTime);
        charRig.leftArmGroup.rotation.x = isAirborne ? -0.72 : swing * 0.52;
        charRig.rightArmGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.52;
        charRig.leftLegGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.58;
        charRig.rightLegGroup.rotation.x = isAirborne ? -0.72 : swing * 0.58;
        charRig.girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime)) * 0.016);
        charRig.girlHeadGroup.rotation.z = swing * 0.03;
      } else {
        const settle = Math.min(1, dt * 12);
        charRig.leftArmGroup.rotation.x = isAirborne ? -0.72 : charRig.leftArmGroup.rotation.x * (1 - settle);
        charRig.rightArmGroup.rotation.x = isAirborne ? 0.72 : charRig.rightArmGroup.rotation.x * (1 - settle);
        charRig.leftLegGroup.rotation.x = isAirborne ? 0.72 : charRig.leftLegGroup.rotation.x * (1 - settle);
        charRig.rightLegGroup.rotation.x = isAirborne ? -0.72 : charRig.rightLegGroup.rotation.x * (1 - settle);
        charRig.girlHeadGroup.rotation.z *= 1 - settle;
        charRig.girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.sin(t * 2.2) * 0.004);
      }

      const shadowScale = Math.max(0.55, 1 - jumpY * 0.85);
      if (Math.abs(shadowScale - lastSelfShadowScale) > 0.002) {
        lastSelfShadowScale = shadowScale;
        charRig.shadowMesh.scale.set(shadowScale, shadowScale, 1);
      }

      // Cache ground height when (x, z) is unchanged (0 polygon checks/frame while standing still!)
      if (cPos.x !== lastSelfTerrainX || cPos.z !== lastSelfTerrainZ || !collisionEngine) {
        lastSelfTerrainX = cPos.x;
        lastSelfTerrainZ = cPos.z;
        cachedSelfTerrainY = getTerrainHeight(cPos.x, cPos.z);
      }
      const terrainY = cachedSelfTerrainY;
      charRig.characterGroup.position.x = cPos.x;
      charRig.characterGroup.position.y = terrainY;
      charRig.characterGroup.position.z = cPos.z;
      charRig.characterGroup.rotation.y = cPos.angle;
      charRig.tagMesh.visible = true;
      charRig.tagMesh.position.y = (!activeSelfUser ? 0.65 : 0.74) + jumpY;
      charRig.tagMesh.rotation.y = orbit.yaw - cPos.angle;
      if (charRig.charSpeechBubbleMesh.visible) {
        const selfBubbleScaleMult = Math.max(1.0, Math.min(2.65, orbit.distance / 5.2));
        charRig.charSpeechBubbleMesh.scale.setScalar(1.4 * selfBubbleScaleMult);
        charRig.charSpeechBubbleMesh.position.y = 0.94 + jumpY + (selfBubbleScaleMult - 1.0) * 0.24;
        charRig.charSpeechBubbleMesh.rotation.y = orbit.yaw - cPos.angle;
      }

      // Update 3rd-Person Perspective Camera BEFORE peer billboard/distance checks so peer tags use current-frame camera!
      // Gently elevated top-down gaze (~19.7° desktop / ~19.1° mobile) with forward lookAt lead so the character
      // stays cleanly in the lower viewport (~78.8% desktop / ~72.9% mobile) while buildings, mountains & sky stay open above.
      const upRatio = orbit.pitch < 0 ? Math.min(1, -orbit.pitch / 0.65) : 0;
      const camX = cPos.x + Math.sin(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camZNow = cPos.z + Math.cos(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camYNow =
        orbit.pitch < 0
          ? Math.max(0.28, 1.12 - upRatio * 0.58)
          : Math.min(38.0, 1.12 + Math.sin(orbit.pitch) * orbit.distance);
      const leadFade =
        orbit.pitch < 0
          ? Math.max(0, 1 - upRatio)
          : Math.max(0, Math.min(1, 1 - Math.max(0, orbit.pitch - 0.56) / 0.24));
      const lookLead = orbit.distance * 0.52 * leadFade;
      const baseLookAtY = Math.max(0.65, Math.min(2.15, 1.12 + (orbit.distance - 5.6) * 0.22));
      const lookAtY = orbit.pitch < 0 ? baseLookAtY + upRatio * 2.2 : baseLookAtY;
      const lookAtX = cPos.x - Math.sin(orbit.yaw) * lookLead;
      const lookAtZ = cPos.z - Math.cos(orbit.yaw) * lookLead;
      camera.position.set(camX, camYNow, camZNow);
      camera.lookAt(lookAtX, lookAtY, lookAtZ);
      lightingRig.syncSky(camX, camYNow, camZNow);
      const isOverview = orbit.distance >= 12.5;

      // 65~95ms volatile Broadcast (0 DB writes, immediate jump takeoff/landing) + 60fps parabolic Lerp of remote peers
      const safeDt = Math.max(dt, 0.001);
      const charVx = isMovingNow ? Math.max(-4.0, Math.min(4.0, (cPos.x - prevCharX) / safeDt)) : 0;
      const charVz = isMovingNow ? Math.max(-4.0, Math.min(4.0, (cPos.z - prevCharZ) / safeDt)) : 0;
      reusablePosPayload.x = cPos.x;
      reusablePosPayload.y = terrainY;
      reusablePosPayload.z = cPos.z;
      reusablePosPayload.vx = charVx;
      reusablePosPayload.vz = charVz;
      reusablePosPayload.jy = jumpY;
      reusablePosPayload.vy = jumpVel;
      reusablePosPayload.air = isAirborne;
      reusablePosPayload.jseq = jumpSeq;
      reusablePosPayload.angle = cPos.angle;
      reusablePosPayload.isMoving = isMovingNow;
      realtimeSync.sendPositionThrottled(reusablePosPayload);

      const nowPerf = performance.now();
      const PEER_TAG_CULL_R2 = 26.0 * 26.0;
      const PEER_ANIM_CULL_R2 = 38.0 * 38.0;
      const peerAirBlend = 1 - Math.exp(-dt * 20);
      remotePeers.forEach((peer, peerId) => {
        if (!realtimeSync.isPeerPresent(peerId) && nowPerf - peer.lastSeen > 15000) {
          removePeerFromScene(peerId, peer);
          return;
        }
        stepPeerMotionState(peer.motion, nowPerf, dt);
        peer.curX = peer.motion.curX;
        peer.curZ = peer.motion.curZ;
        const peerJy = peer.motion.curJy;
        const peerAir = peer.motion.curAirborne;

        // Keep characterGroup & floor shadow grounded at terrainY; lift body, nameplate & bubble by jump height!
        peer.rig.characterGroup.position.set(peer.motion.curX, peer.motion.curY, peer.motion.curZ);
        peer.rig.characterGroup.rotation.y = peer.motion.curAngle;
        const peerShadowScale = Math.max(0.55, 1 - peerJy * 0.85);
        peer.rig.shadowMesh.scale.set(peerShadowScale, peerShadowScale, 1);

        const pdx = peer.motion.curX - cPos.x;
        const pdz = peer.motion.curZ - cPos.z;
        const peerDistSq = pdx * pdx + pdz * pdz;

        const isOverlappingGuest =
          Boolean(activeSelfUser) && peer.isGuest && peerDistSq < 0.28 * 0.28;
        const showTag = !isOverview && peerDistSq < PEER_TAG_CULL_R2 && !isOverlappingGuest;
        if (peer.rig.tagMesh.visible !== showTag) {
          peer.rig.tagMesh.visible = showTag;
        }
        if (showTag) {
          peer.rig.tagMesh.position.y = (peer.isGuest ? 0.65 : 0.72) + peerJy;
          peer.rig.tagMesh.rotation.y = orbit.yaw - peer.motion.curAngle;
        }

        if (peer.rig.charSpeechBubbleMesh.visible) {
          const peerCamDist = Math.hypot(
            camX - peer.motion.curX,
            camYNow - (peer.motion.curY + peerJy + 0.94),
            camZNow - peer.motion.curZ
          );
          const peerBubbleScaleMult = Math.max(1.0, Math.min(2.65, peerCamDist / 5.2));
          peer.rig.charSpeechBubbleMesh.scale.setScalar(1.4 * peerBubbleScaleMult);
          peer.rig.charSpeechBubbleMesh.position.y = 0.94 + peerJy + (peerBubbleScaleMult - 1.0) * 0.24;
          peer.rig.charSpeechBubbleMesh.rotation.y = orbit.yaw - peer.motion.curAngle;
        }

        if (peerDistSq < PEER_ANIM_CULL_R2) {
          if (peerAir) {
            peer.rig.leftArmGroup.rotation.x += (-0.72 - peer.rig.leftArmGroup.rotation.x) * peerAirBlend;
            peer.rig.rightArmGroup.rotation.x += (0.72 - peer.rig.rightArmGroup.rotation.x) * peerAirBlend;
            peer.rig.leftLegGroup.rotation.x += (0.72 - peer.rig.leftLegGroup.rotation.x) * peerAirBlend;
            peer.rig.rightLegGroup.rotation.x += (-0.72 - peer.rig.rightLegGroup.rotation.x) * peerAirBlend;
            peer.rig.girlBodyRoot.position.y = peerJy;
          } else if (peer.motion.isMoving) {
            const spdScale = Math.max(0.45, Math.min(1.15, peer.motion.visualSpeed / 2.8));
            peer.walkTime += dt * 11 * spdScale;
            const sw = Math.sin(peer.walkTime);
            const amp = Math.min(1, 0.55 + spdScale * 0.45);
            peer.rig.leftArmGroup.rotation.x = sw * 0.52 * amp;
            peer.rig.rightArmGroup.rotation.x = -sw * 0.52 * amp;
            peer.rig.leftLegGroup.rotation.x = -sw * 0.58 * amp;
            peer.rig.rightLegGroup.rotation.x = sw * 0.58 * amp;
            peer.rig.girlBodyRoot.position.y = peerJy + Math.abs(sw) * 0.016 * amp;
          } else {
            const st = Math.min(1, dt * 12);
            peer.rig.leftArmGroup.rotation.x *= 1 - st;
            peer.rig.rightArmGroup.rotation.x *= 1 - st;
            peer.rig.leftLegGroup.rotation.x *= 1 - st;
            peer.rig.rightLegGroup.rotation.x *= 1 - st;
            peer.rig.girlBodyRoot.position.y = peerJy + Math.sin(t * 2.2) * 0.004;
          }
        } else {
          peer.rig.girlBodyRoot.position.y = peerJy;
        }
      });

      // Full-detail frustum-culled Gallery_v3_33KB instancing (all distances detailed!) + small-prop culling + 1024px shadow follow
      buildingLODController?.updateLOD(camera, cPos.x, cPos.z, isOverview);
      updateTerrainVisibilityFn?.(cPos.x, cPos.z, isOverview);
      lightingRig.follow(cPos.x, cPos.z, false, isOverview);

      // Update Real-Time Player Location Pin ONLY when player moves (> 0.2u)
      if (miniMapPinRef.current) {
        const mmDx = cPos.x - lastMiniMapX;
        const mmDz = cPos.z - lastMiniMapZ;
        if (mmDx * mmDx + mmDz * mmDz > 0.04) {
          lastMiniMapX = cPos.x;
          lastMiniMapZ = cPos.z;
          const { xPct: mxPct, zPct: mzPct } = worldToSeoulMiniMapPct(cPos.x, cPos.z);
          const pinPx = (mxPct / 100) * cachedMiniMapW;
          const pinPy = (mzPct / 100) * cachedMiniMapH;
          miniMapPinRef.current.style.transform = `translate3d(${pinPx.toFixed(1)}px, ${pinPy.toFixed(1)}px, 0px) translate(-50%, -50%)`;
        }
      }

      // Update ONLY the Single Clicked Building Nametag via GPU transform: translate3d() (변경된 프레임에만 DOM style 기록)
      const sel = selectedBuildingRef.current;
      if (sel) {
        const domEl = cottageDomRefs.current[sel.artistId];
        if (domEl) {
          projVec.set(sel.x, sel.y, sel.z);
          projVec.project(camera);
          if (projVec.z > 1.0 || projVec.z < -1.0) {
            if (domEl.style.display !== 'none') domEl.style.display = 'none';
          } else {
            if (domEl.style.display !== 'block') domEl.style.display = 'block';
            const px = (projVec.x * 0.5 + 0.5) * viewW;
            const py = (-projVec.y * 0.5 + 0.5) * viewH;
            const camDist = Math.hypot(
              camera.position.x - sel.x,
              camera.position.y - sel.y,
              camera.position.z - sel.z
            );
            const fovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
            const refViewScale = Math.max(0.75, Math.min(1.25, viewH / 900));
            const baseRef = 5.5 * Math.tan(THREE.MathUtils.degToRad(54 * 0.5)) * refViewScale;
            const cardScale = Math.max(0.52, Math.min(2.2, baseRef / Math.max(1.0, camDist * fovTan)));
            const nextTransform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px) scale(${cardScale.toFixed(3)}) translate(-50%, -100%)`;
            if (domEl.style.transform !== nextTransform) domEl.style.transform = nextTransform;
          }
        }
      }

      // Distance-cull 3D rooftop artist Sprite nametags (visible ONLY within 18u of player & hidden in overview / clicked building)
      const selTagKey = sel ? `${sel.artistId}:${sel.x.toFixed(2)}:${sel.z.toFixed(2)}` : '';
      const tagMoveSq = (cPos.x - lastTagCullX) * (cPos.x - lastTagCullX) + (cPos.z - lastTagCullZ) * (cPos.z - lastTagCullZ);
      if (
        selTagKey !== lastSelectedTagKey ||
        isOverview !== lastTagCullOverview ||
        roofNameTagEntries.length !== lastTagCullCount ||
        tagMoveSq > 0.65 * 0.65
      ) {
        lastSelectedTagKey = selTagKey;
        lastTagCullOverview = isOverview;
        lastTagCullCount = roofNameTagEntries.length;
        lastTagCullX = cPos.x;
        lastTagCullZ = cPos.z;
        for (let i = 0; i < roofNameTagEntries.length; i++) {
          const item = roofNameTagEntries[i];
          if (isOverview) {
            item.sprite.visible = false;
            continue;
          }
          const tdx = item.wx - cPos.x;
          const tdz = item.wz - cPos.z;
          if (tdx * tdx + tdz * tdz > ROOF_TAG_CULL_R2) {
            item.sprite.visible = false;
            continue;
          }
          const isClickedSpot =
            Boolean(sel) &&
            sel!.artistId === item.artistId &&
            Math.abs(sel!.x - item.wx) < 0.3 &&
            Math.abs(sel!.z - item.wz) < 0.3;
          item.sprite.visible = !isClickedSpot;
        }
      }

      // Distance-cull small green LIVE badges (only project nearby buildings <= 18u and never in overview)
      for (let i = 0; i < cottageLiveAnchors.length; i++) {
        const entry = cottageLiveAnchors[i];
        const liveEl = cottageLiveDomRefs.current[entry.artist.id];
        if (!liveEl) continue;
        const ldx = entry.x - cPos.x;
        const ldz = entry.z - cPos.z;
        const shouldHide =
          isOverview ||
          (sel !== null && sel.artistId === entry.artist.id) ||
          ldx * ldx + ldz * ldz > LIVE_BADGE_CULL_R2;
        if (shouldHide) {
          if (entry.lastVisible) {
            liveEl.style.display = 'none';
            entry.lastVisible = false;
          }
          continue;
        }
        projVec.set(entry.x, 1.82, entry.z);
        projVec.project(camera);
        if (projVec.z > 1.0 || projVec.z < -1.0) {
          if (entry.lastVisible) {
            liveEl.style.display = 'none';
            entry.lastVisible = false;
          }
        } else {
          if (!entry.lastVisible) {
            liveEl.style.display = 'block';
            entry.lastVisible = true;
          }
          const px = (projVec.x * 0.5 + 0.5) * viewW;
          const py = (-projVec.y * 0.5 + 0.5) * viewH;
          const nextTransform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px) translate(-50%, -100%)`;
          if (entry.lastTransform !== nextTransform) {
            entry.lastTransform = nextTransform;
            liveEl.style.transform = nextTransform;
          }
        }
      }

      // Animate Han River gentle water roughness ripple & central fountain shimmer
      animateWaterFn?.(t);
      renderer.render(scene, camera);
    };

    const onVisibilityChange = () => {
      if (isSceneDisposed) return;
      if (document.hidden) {
        if (animId) {
          cancelAnimationFrame(animId);
          animId = 0;
        }
      } else if (!animId) {
        clock.getDelta();
        animId = requestAnimationFrame(animateMap);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    animateMap();

    return () => {
      isSceneDisposed = true;
      if (animId) cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderer.domElement.removeEventListener('webglcontextlost', onWebglContextLost);
      // Detach session-cached terrain BEFORE disposing scene so re-entry stays instant!
      if (attachedTerrainScene) {
        scene.remove(attachedTerrainScene);
        attachedTerrainScene = null;
      }
      charRig.disposeSpeechTimer();
      realtimeSync.dispose();
      remotePeers.forEach((peer) => {
        peer.rig.disposeSpeechTimer();
        scene.remove(peer.rig.characterGroup);
        disposeObject3D(peer.rig.characterGroup);
      });
      remotePeers.clear();
      clickableCharMeshesRef.current = [];
      clickableMeshesRef.current = [];
      clickableBuildingsInstMeshRef.current = null;
      clickableBuildingEntriesRef.current = [];
      showSpeechBubbleRef.current = null;
      broadcastChatRef.current = null;
      selfTagUpdaterRef.current = null;
      realtimeSyncRef.current = null;
      selfProfileTargetRef.current = null;
      triggerJumpRef.current = null;
      mapAreaEl?.removeEventListener('mousedown', onMouseDown);
      mapAreaEl?.removeEventListener('touchstart', onTouchStart);
      mapAreaEl?.removeEventListener('touchmove', onTouchMove);
      mapAreaEl?.removeEventListener('touchend', onTouchEnd);
      mapAreaEl?.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', handleResize);
      cameraRef.current = null;
      disposeObject3D(scene);
      charHitGeo.dispose();
      charHitMat.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onWebglContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onWebglContextRestored);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [villageVisualKey, userVisualKey, playSfx, webglRestoreSeq]);

  // Instant zero-flicker 3D overhead nametag, realtime peer nickname, and self profile target sync
  // Placed AFTER the main WebGL scene effect so WorldMap mounts & WebGL restores ALWAYS sync the latest logged-in nickname
  useEffect(() => {
    const nextNick = user
      ? String(user.nickname || user.name || user.id || '').trim() || '회원'
      : '관람객';
    selfTagUpdaterRef.current?.(nextNick);
    realtimeSyncRef.current?.updateNickname(nextNick);
    if (selfProfileTargetRef.current && user) {
      selfProfileTargetRef.current.name = nextNick;
      if (user.buildingName !== undefined) selfProfileTargetRef.current.buildingName = user.buildingName;
      if (user.bio !== undefined) selfProfileTargetRef.current.bio = user.bio;
      if (user.statement !== undefined) selfProfileTargetRef.current.statement = user.statement;
    }
  }, [
    user?.id,
    user?.nickname,
    user?.name,
    user?.buildingName,
    user?.bio,
    user?.statement,
    isGuest,
    villageVisualKey,
    userVisualKey,
    webglRestoreSeq,
  ]);

  return (
    <div className="relative w-full h-[calc(100vh-64px)] overflow-hidden bg-[#cde2f2] select-none">
      {isTerrainLoading && (user || isGuest) && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-2 px-4 py-2 rounded-full bg-white/92 border border-[#c8b89f] shadow-md text-xs font-bold text-[#4a3724]">
          <span className="w-3 h-3 rounded-full border-2 border-[#7b6142] border-t-transparent animate-spin inline-block" />
          서울 3D 지형 불러오는 중...
        </div>
      )}
      {/* Top Search & Zoom HUD (Memoized & Lightweight without GPU-heavy backdrop-blur) */}
      <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-6 sm:right-6 z-20 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <MemoizedZoomControls
          zoomLabelRef={zoomLabelRef}
          onStepZoom={handleStepZoom}
          onSetZoom={applyZoomToCamera}
        />

        <MemoizedSearchPanel
          artists={artists}
          isLoggedIn={Boolean(user)}
          onEnterGallery={handleEnterGallery}
          onEnterRandomUserRoom={handleEnterRandomUserRoom}
          onEnterRandomArtistRoom={handleEnterRandomArtistRoom}
        />
      </div>

      {/* Main 3D Map & Clickable Cottages Area */}
      <div
        ref={mapRef}
        onClick={handleMapClick}
        style={{ touchAction: 'none' }}
        className="relative w-full h-full cursor-default overflow-hidden"
      >
        <MemoizedThreeViewport ref={threeMapRef} />

        <MemoizedBuildingTags
          artists={villageArtists}
          liveCubeIdsKey={liveCubeIdsKey}
          cottageDomRefs={cottageDomRefs}
          cottageLiveDomRefs={cottageLiveDomRefs}
          dragDistRef={dragDistRef}
          onEnterGallery={handleEnterGallery}
        />
      </div>

      {/* Bottom Left (Mobile/Touch): Circular Virtual Joystick Keypad */}
      <MobileJoystickPad vectorRef={joystickVectorRef} onJump={handleMobileJump} />

      {/* Bottom Center: Isolated Memoized Character Chat Bar */}
      <MemoizedMapChatBar chatInputRef={chatInputRef} onSendChat={handleSendChat} disabled={!user} />

      {/* Bottom Right: Non-Clickable Roadmap Silhouette Mini-Map (Self + Plaza + Landmarks + Own Cube if on map) */}
      <MemoizedMiniMap
        miniMapPinRef={miniMapPinRef}
        roadPathsD={minimapRoadsD}
        myCubePos={myCubePos}
        landmarks={landmarkPins}
      />
    </div>
  );
});
WorldMapCanvas.displayName = 'WorldMapCanvas';
