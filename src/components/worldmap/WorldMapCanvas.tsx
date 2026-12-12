'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { useUser } from '@/context/UserContext';
import {
  createPeerMotionState,
  createRealtimePositionSync,
  fetchArtistsFromSupabase,
  fetchSingleArtistFromSupabase,
  getStoredArtists,
  getStoredUserSocialLists,
  isMemberOnlineNow,
  isTargetInFollowingList,
  PeerMotionState,
  pushPeerMotionSnapshot,
  RealtimePeerPositionPayload,
  saveArtistsToStorage,
  stepPeerMotionState,
  subscribeGlobalOnlineMembers,
  toggleFollowInSupabase,
  upsertArtistToSupabase,
} from '@/lib/supabase';
import { DEFAULT_CHAR_CUSTOM } from '@/components/auth/CharacterCustomizerCard';
import { disposeObject3D } from '@/lib/threeCleanup';
import {
  createSeoulTerrainCollision,
  findNearestSeoulPlot,
  normalizeSeoulPlotCode,
  resolvePlotWalkableApproach,
  SEOUL_MINIMAP_SVG,
  SEOUL_SPAWN_POS,
  SEOUL_WORLD_BOUNDS,
  SEOUL_ZONE_META,
  SeoulBuildingSlot,
  SeoulCollisionData,
  SeoulPlotEntry,
  SeoulPlotListData,
  SeoulTerrainCollisionEngine,
  SeoulZoneId,
  worldToSeoulMiniMapPct,
} from '@/lib/seoulCollision';
import { SeoulPlotAtlasModal } from './SeoulPlotAtlasModal';
import {
  buildSeoulBoutiqueShop,
  buildSeoulCentralGallery,
  buildSeoulInstancedGalleries,
  buildSeoulLandmarkNamsan,
  buildSeoulLandmarkPalace,
  buildSeoulLandmarkTower,
  configureSeoulLighting,
  DEFAULT_SEOUL_LIGHTING_JSON,
  loadSeoulLightingJSON,
  loadSeoulTerrainGLB,
  optimizeSeoulTerrainDrawCalls,
  prepareSeoulTerrain,
  SeoulLightingJson,
} from '@/lib/seoulTerrain';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { build3DCharacterRig } from './build3DCharacterRig';
import {
  CharacterProfileModal,
  CharacterProfileTarget,
} from './CharacterProfileModal';
import { MonthlyRankingModal } from './MonthlyRankingModal';
import { MobileJoystickPad, JoystickVector } from '@/components/common/MobileJoystickPad';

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
const ACTIVE_IN_CUBE_ARTIST_IDS = new Set<string>();

export function isArtistActiveInOwnCube(artistId: string): boolean {
  if (ACTIVE_IN_CUBE_ARTIST_IDS.has(artistId)) return true;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('oag_active_artist_cubes_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.includes(artistId)) return true;
      }
    } catch {}
  }
  return false;
}

interface BuildingTagsProps {
  artists: Artist[];
  cottageDomRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  cottageLiveDomRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  dragDistRef: React.MutableRefObject<number>;
  onEnterGallery: (artist: Artist) => void;
}

const MemoizedBuildingTags = React.memo<BuildingTagsProps>(
  ({ artists, cottageDomRefs, cottageLiveDomRefs, dragDistRef, onEnterGallery }) => {
    return (
      <div className="relative w-full h-full pointer-events-none z-10">
        {artists.map((artist) => {
          const showRoofLive =
            !artist.isUserRoom && !artist.isPlaza && !artist.isCafe && isArtistActiveInOwnCube(artist.id);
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
                    <span className="text-white">
                      {artist.isPlaza ? '아트팝' : artist.isCafe ? artist.name : artist.nickname || artist.name}
                    </span>
                    <span className="text-[#e0b987] text-[9px] mx-1.5">|</span>
                    <span className="text-amber-100/90 text-[10px]">
                      {artist.isPlaza ? '아트팝 시티 광장' : artist.buildingName}
                    </span>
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
  showPlotCodes3D: boolean;
  onTogglePlotCodes3D: () => void;
  onOpenPlotAtlas: () => void;
}

const MemoizedZoomControls = React.memo<ZoomControlsProps>(
  ({ zoomLabelRef, onStepZoom, onSetZoom, showPlotCodes3D, onTogglePlotCodes3D, onOpenPlotAtlas }) => (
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
        85%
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
          onSetZoom(0.88);
        }}
        className="px-2 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px]"
      >
        기본
      </button>
      <div className="w-px h-4 bg-[#dfd2be] mx-0.5" />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenPlotAtlas();
        }}
        className="px-2.5 py-1 rounded-xl bg-[#4a3520] hover:bg-[#352515] text-[#fff8eb] text-[11px]"
        title="A~E 구역 및 520개 부지 주소 지도 열기"
      >
        구역·부지 지도
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onTogglePlotCodes3D();
        }}
        className={`px-2.5 py-1 rounded-xl text-[11px] border transition-colors ${
          showPlotCodes3D
            ? 'bg-emerald-600 text-white border-emerald-700'
            : 'bg-[#f8f3ea] hover:bg-[#efe6d7] text-[#5c4329] border-[#dfd2be]'
        }`}
        title="3D 로드맵 위 부지 코드 번호 표시 켜기/끄기"
      >
        부지번호 {showPlotCodes3D ? 'ON' : 'OFF'}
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

    useEffect(() => {
      return subscribeGlobalOnlineMembers(() => {
        setOnlineVersion((v) => v + 1);
      });
    }, []);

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

    const handleVisitFriend = async (friendId: string) => {
      const target = artists.find((a) => a.id === friendId);
      setIsFriendsOpen(false);
      if (target) {
        onEnterGallery(target);
        return;
      }
      const hydrated = await fetchSingleArtistFromSupabase(friendId);
      if (hydrated) {
        onEnterGallery(hydrated);
      }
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

        <CharacterProfileModal
          target={selectedCharProfile}
          isSelf={Boolean(selectedCharProfile?.isSelf)}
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
              updateProfile({
                buildingName: updated.buildingName,
                bio: updated.bio,
                statement: updated.statement,
              });
            }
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
              saveArtistsToStorage(nextArtists);
              const updatedTarget = nextArtists.find((a) => a.id === targetId);
              if (updatedTarget && !updatedTarget.isUserRoom) upsertArtistToSupabase(updatedTarget);
              window.dispatchEvent(new CustomEvent('oag-artists-updated'));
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

        <MonthlyRankingModal
          isOpen={isRankingOpen}
          onClose={() => setIsRankingOpen(false)}
          artists={artists}
          onVisitArtist={(targetArtist) => onEnterGallery(targetArtist)}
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

// 6. Memoized Static A-E Seoul Mini-Map HUD (Clickable to open full 520-plot Atlas; pin updated via GPU translate3d)
interface MiniMapProps {
  miniMapPinRef: React.MutableRefObject<HTMLDivElement | null>;
  miniMapCoordsRef: React.MutableRefObject<HTMLSpanElement | null>;
  onOpenAtlas: () => void;
}

const MINI_ZONE_IDS: SeoulZoneId[] = ['A', 'B', 'C', 'D', 'E'];

const MemoizedMiniMap = React.memo<MiniMapProps>(({ miniMapPinRef, miniMapCoordsRef, onOpenAtlas }) => (
  <div className="absolute bottom-[74px] right-3 sm:bottom-5 sm:right-5 z-30 pointer-events-auto select-none">
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenAtlas();
      }}
      title="클릭하여 A~E 구역 및 520개 부지 코드 지도 확대 보기"
      className="text-left bg-white/95 hover:bg-white rounded-2xl p-1.5 sm:p-2.5 shadow-sm border-2 border-[#c2955d] hover:border-amber-600 transition-colors w-36 sm:w-52 cursor-pointer block"
    >
      <div className="flex items-center justify-between mb-1 sm:mb-1.5 px-0.5 gap-1">
        <span className="text-[10px] sm:text-[11px] font-bold text-[#4a2e16] flex items-center gap-1 truncate">
          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-rose-500 animate-pulse inline-block shrink-0" />
          <span className="sm:hidden">A-E 맵</span>
          <span className="hidden sm:inline">서울 A-E 맵</span>
        </span>
        <span ref={miniMapCoordsRef} className="text-[9px] sm:text-[10px] font-mono font-bold text-[#7c4f24] shrink-0">
          B · B-109
        </span>
      </div>

      <div className="relative w-full aspect-[100/72] rounded-xl overflow-hidden bg-[#f4efe6] border border-[#c8b8a2]">
        {/* Clipped 5 Color-Coded A-E Districts, Han River, 8 Bridges & Central Plaza SVG */}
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
            {MINI_ZONE_IDS.map((zid) => (
              <path key={zid} d={SEOUL_ZONE_META[zid].svgD} fill={SEOUL_ZONE_META[zid].fill} />
            ))}
          </g>
          <path d={SEOUL_MINIMAP_SVG.worldD} fill="none" stroke="#46311d" strokeWidth="1.0" />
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
          <circle
            cx={SEOUL_MINIMAP_SVG.plaza[0]}
            cy={SEOUL_MINIMAP_SVG.plaza[1]}
            r="3.2"
            fill="#98c672"
            stroke="#efe1cb"
            strokeWidth="0.9"
          />
          <circle
            cx={SEOUL_MINIMAP_SVG.plaza[0]}
            cy={SEOUL_MINIMAP_SVG.plaza[1]}
            r="1.2"
            fill="#3898d4"
          />
          {MINI_ZONE_IDS.map((zid) => (
            <text
              key={`mz-${zid}`}
              x={SEOUL_ZONE_META[zid].labelPos[0]}
              y={SEOUL_ZONE_META[zid].labelPos[1] + 1.5}
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="900"
              fill="rgba(43,30,16,0.62)"
            >
              {zid}
            </text>
          ))}
        </svg>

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
          className="absolute z-10 flex items-center justify-center"
        >
          <span className="absolute w-4 h-4 rounded-full bg-rose-500/40 animate-ping" />
          <span className="relative w-2.5 h-2.5 rounded-full bg-rose-600 border-2 border-white" />
        </div>
      </div>
      <div className="mt-1 hidden sm:flex items-center justify-between text-[9px] text-stone-500 px-0.5">
        <span>클릭 시 520개 부지 코드 확대</span>
        <span className="font-bold text-amber-700">확대 ↗</span>
      </div>
    </button>
  </div>
));
MemoizedMiniMap.displayName = 'MemoizedMiniMap';

export const WorldMapCanvas: React.FC<WorldMapProps> = React.memo(({ artists }) => {
  const router = useRouter();
  const { user, isGuest, playSfx } = useUser();

  const zoomRef = useRef(1.0);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const threeMapRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const joystickVectorRef = useRef<JoystickVector>({ x: 0, y: 0 });
  const triggerJumpRef = useRef<(() => void) | null>(null);
  const showSpeechBubbleRef = useRef<((text: string) => void) | null>(null);
  const broadcastChatRef = useRef<((text: string) => void) | null>(null);
  const peerSessionIdRef = useRef<string>(`peer-${Math.random().toString(36).slice(2, 10)}`);
  const [isTerrainLoading, setIsTerrainLoading] = useState(true);
  const [isPlotAtlasOpen, setIsPlotAtlasOpen] = useState(false);
  const [showPlotCodes3D, setShowPlotCodes3D] = useState(false);
  const showPlotCodes3DRef = useRef(false);
  const [seoulPlots, setSeoulPlots] = useState<SeoulPlotEntry[]>([]);
  const [plotArtistMap, setPlotArtistMap] = useState<Map<string, Artist>>(() => new Map());
  const collisionEngineRef = useRef<SeoulTerrainCollisionEngine | null>(null);
  const teleportRefreshRef = useRef<(() => void) | null>(null);
  const WORLDMAP_RETURN_STATE_KEY = 'oag_worldmap_return_state_v2_seoul';
  const loadSavedWorldMapState = () => {
    const mobileInit = isCompactMobileViewport();
    const fallback = {
      pos: { x: SEOUL_SPAWN_POS.x, z: SEOUL_SPAWN_POS.z, angle: SEOUL_SPAWN_POS.angle },
      orbit: mobileInit
        ? { yaw: 0.0, pitch: 0.56, distance: 7.6 }
        : { yaw: 0.0, pitch: 0.48, distance: 5.4 },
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
  const miniMapCoordsRef = useRef<HTMLSpanElement | null>(null);

  // Use Set<string> for immediate, zero-latency keyboard movement tracking
  const keysPressedRef = useRef<Set<string>>(new Set());
  const dragDistRef = useRef(0);
  const cottageDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cottageLiveDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const clickableMeshesRef = useRef<THREE.Mesh[]>([]);
  const meshToBuildingMapRef = useRef<WeakMap<THREE.Object3D, ClickableBuildingEntry>>(new WeakMap());
  const clickableCharMeshesRef = useRef<THREE.Object3D[]>([]);
  const meshToCharProfileMapRef = useRef<WeakMap<THREE.Object3D, CharacterProfileTarget>>(new WeakMap());
  const selectedBuildingRef = useRef<{ artistId: string; x: number; y: number; z: number } | null>(null);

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

  // Stable visual signatures so coins/diamonds/visitorCount updates NEVER rebuild the 900-building 3D scene
  const villageVisualKey = useMemo(
    () =>
      villageArtists
        .map(
          (a) =>
            `${a.id}:${a.name}:${a.nickname || ''}:${a.buildingName}:${a.themeColor}:${a.buildingType}:${a.plotCode || ''}:${a.coordinates.x},${a.coordinates.y}:${a.isGrand ? 1 : 0}:${a.isCafe ? 1 : 0}:${a.isPlaza ? 1 : 0}`
        )
        .join('|'),
    [villageArtists]
  );
  const userVisualKey = useMemo(
    () =>
      user
        ? `${user.id}:${user.nickname}:${user.isArtist ? 1 : 0}:${user.artistId || ''}:${JSON.stringify(user.characterCustom || null)}`
        : isGuest
        ? 'guest'
        : 'logged_out',
    [user?.id, user?.nickname, user?.isArtist, user?.artistId, user?.characterCustom, isGuest]
  );

  const clampZoom = useCallback((z: number) => Math.max(0.32, Math.min(1.8, Number(z.toFixed(3)))), []);

  const applyZoomToCamera = useCallback(
    (nextZoom: number) => {
      const mobile = isCompactMobileViewport();
      const baseDist = mobile ? 7.6 : 5.4;
      const maxDist = mobile ? 18.0 : 16.0;
      const clamped = clampZoom(nextZoom);
      zoomRef.current = clamped;
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(clamped * 100)}%`;
      }
      if (clamped <= 0.52) {
        wmOrbitRef.current.distance = maxDist;
        wmOrbitRef.current.pitch = 0.82;
        wmOrbitRef.current.yaw = 0;
      } else if (Math.abs(clamped - 0.88) < 0.02 || Math.abs(clamped - 1.0) < 0.02) {
        wmOrbitRef.current.distance = baseDist;
        wmOrbitRef.current.pitch = mobile ? 0.56 : 0.48;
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

  const handleTogglePlotCodes3D = useCallback(() => {
    setShowPlotCodes3D((prev) => {
      const next = !prev;
      showPlotCodes3DRef.current = next;
      return next;
    });
    playSfx('click');
  }, [playSfx]);

  const handleOpenPlotAtlas = useCallback(() => {
    playSfx('click');
    setIsPlotAtlasOpen(true);
  }, [playSfx]);

  const handleTeleportToPlot = useCallback(
    (plot: SeoulPlotEntry) => {
      const target = resolvePlotWalkableApproach(plot, collisionEngineRef.current);
      charPosRef.current.x = target.x;
      charPosRef.current.z = target.z;
      charPosRef.current.angle = target.angle;
      teleportRefreshRef.current?.();
      playSfx('click');
    },
    [playSfx]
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
      // Start fetching room data in parallel with Next.js route transition
      fetchSingleArtistFromSupabase(artist.id).catch(() => {});
      playSfx('enter');
      router.push(`/gallery/${artist.id}`);
    },
    [playSfx, router, saveWorldMapReturnState]
  );

  const handleEnterRandomUserRoom = useCallback(async () => {
    let pool = artists.length > 0 ? artists : getStoredArtists();
    let userRooms = pool.filter((a) => a.isUserRoom);
    if (userRooms.length === 0) {
      pool = await fetchArtistsFromSupabase();
      userRooms = pool.filter((a) => a.isUserRoom);
    }
    if (userRooms.length === 0) {
      alert('현재 등록된 유저 큐브가 없습니다.');
      return;
    }
    saveWorldMapReturnState();
    const picked = userRooms[Math.floor(Math.random() * userRooms.length)];
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [artists, playSfx, router, saveWorldMapReturnState]);

  const handleEnterRandomArtistRoom = useCallback(async () => {
    let pool = artists.length > 0 ? artists : getStoredArtists();
    let artistRooms = pool.filter((a) => !a.isUserRoom && !a.isPlaza && !a.isCafe);
    if (artistRooms.length === 0) {
      pool = await fetchArtistsFromSupabase();
      artistRooms = pool.filter((a) => !a.isUserRoom && !a.isPlaza && !a.isCafe);
    }
    if (artistRooms.length === 0) {
      alert('현재 등록된 작가 갤러리가 없습니다.');
      return;
    }
    saveWorldMapReturnState();
    const picked = artistRooms[Math.floor(Math.random() * artistRooms.length)];
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [artists, playSfx, router, saveWorldMapReturnState]);

  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const maxDist = isCompactMobileViewport() ? 18.0 : 16.0;
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.4;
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
      if (
        cameraRef.current &&
        (clickableMeshesRef.current.length > 0 || clickableCharMeshesRef.current.length > 0)
      ) {
        const rect = mapRef.current.getBoundingClientRect();
        const raycaster = new THREE.Raycaster();
        const mouseVec = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(mouseVec, cameraRef.current);

        // Check clickable other characters first
        if (clickableCharMeshesRef.current.length > 0) {
          const charHits = raycaster.intersectObjects(clickableCharMeshesRef.current, true);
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

        const hits = raycaster.intersectObjects(clickableMeshesRef.current, false);
        if (hits.length > 0) {
          const found = meshToBuildingMapRef.current.get(hits[0].object);
          if (found) {
            const cur = selectedBuildingRef.current;
            const isSameSpot =
              cur &&
              cur.artistId === found.artist.id &&
              Math.hypot(cur.x - found.worldX, cur.z - found.worldZ) < 0.25;
            if (isSameSpot) {
              handleEnterGallery(found.artist);
            } else {
              if (cur && cur.artistId !== found.artist.id) {
                const prevEl = cottageDomRefs.current[cur.artistId];
                if (prevEl) prevEl.style.display = 'none';
              }
              selectedBuildingRef.current = {
                artistId: found.artist.id,
                x: found.worldX,
                y: found.roofH,
                z: found.worldZ,
              };
              playSfx('click');
            }
            return;
          }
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
    [handleEnterGallery, playSfx]
  );

  // Build & Sync 3D Autumn Cottage Village Roadmap Diorama (Optimized for Instant Load & 60fps)
  useEffect(() => {
    const container = threeMapRef.current;
    if (!container) return;
    if (!user && !isGuest) {
      clickableCharMeshesRef.current = [];
      clickableMeshesRef.current = [];
      container.innerHTML = '';
      return;
    }

    // === ARTPOP SEOUL TERRAIN V1 + BUILDING LAYOUT V3 + AGX LIGHTING ===
    setIsTerrainLoading(true);
    let isSceneDisposed = false;
    let disposeTerrainDecoder: (() => void) | null = null;
    let animateWaterFn: ((elapsedSeconds: number) => void) | null = null;
    let collisionEngine: SeoulTerrainCollisionEngine | null = null;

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
      360
    );
    cameraRef.current = camera;
    if (zoomLabelRef.current) {
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.4;
      const initPct = Math.max(0.32, Math.min(1.8, baseDist / Math.max(1.2, wmOrbitRef.current.distance)));
      zoomRef.current = Number(initPct.toFixed(3));
      zoomLabelRef.current.textContent = `${Math.round(initPct * 100)}%`;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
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

    // Subtle calm twilight horizon basin well below Seoul's sculpted -0.47 soil-cut skirt
    const outerBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520),
      new THREE.MeshStandardMaterial({ color: 0x7c93b2, roughness: 0.72, metalness: 0.08 })
    );
    outerBackdrop.rotation.x = -Math.PI / 2;
    outerBackdrop.position.y = -0.56;
    outerBackdrop.receiveShadow = false;
    outerBackdrop.matrixAutoUpdate = false;
    outerBackdrop.updateMatrix();
    scene.add(outerBackdrop);

    // Geometry caches for clickable artist cottages & cafe
    const boxGeoCache = new Map<string, THREE.BoxGeometry>();
    const getBoxGeo = (bw: number, bh: number, bd: number): THREE.BoxGeometry => {
      const key = `${bw.toFixed(3)}_${bh.toFixed(3)}_${bd.toFixed(3)}`;
      let geo = boxGeoCache.get(key);
      if (!geo) {
        geo = new THREE.BoxGeometry(bw, bh, bd);
        boxGeoCache.set(key, geo);
      }
      return geo;
    };

    const gableGeoCache = new Map<string, THREE.BufferGeometry>();
    const getSolidGableGeo = (gw: number, gh: number, gd: number): THREE.BufferGeometry => {
      const key = `${gw.toFixed(3)}_${gh.toFixed(3)}_${gd.toFixed(3)}`;
      let geo = gableGeoCache.get(key);
      if (!geo) {
        const shape = new THREE.Shape();
        shape.moveTo(-gw * 0.5, 0);
        shape.lineTo(gw * 0.5, 0);
        shape.lineTo(0, gh);
        shape.closePath();
        geo = new THREE.ExtrudeGeometry(shape, { depth: gd, bevelEnabled: false });
        geo.translate(0, 0, -gd * 0.5);
        geo.computeVertexNormals();
        gableGeoCache.set(key, geo);
      }
      return geo;
    };

    // Shared Cottage Materials calibrated for AgX + sRGB
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.82 });
    const awnCv = document.createElement('canvas');
    awnCv.width = 128;
    awnCv.height = 32;
    const aCtx = awnCv.getContext('2d')!;
    for (let s = 0; s < 8; s++) {
      aCtx.fillStyle = s % 2 === 0 ? '#f7eee0' : '#d19242';
      aCtx.fillRect(s * 16, 0, 16, 32);
    }
    const awningTex = new THREE.CanvasTexture(awnCv);
    awningTex.colorSpace = THREE.SRGBColorSpace;
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72 });

    const wallCreamMat = new THREE.MeshStandardMaterial({ color: 0xf2e7d8, roughness: 0.8 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: 0xdccab4, roughness: 0.6 });
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c8,
      emissive: 0xffba49,
      emissiveIntensity: 1.05,
      roughness: 0.28,
    });
    const doorBlueMat = new THREE.MeshStandardMaterial({ color: 0x2e5b88, roughness: 0.58 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc2b6a6, roughness: 0.82 });
    const potClayMat = new THREE.MeshStandardMaterial({ color: 0xb95c38, roughness: 0.76 });
    const potGreenMat = new THREE.MeshStandardMaterial({ color: 0x4b7746, roughness: 0.74 });
    const signBracketIronMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, metalness: 0.45, roughness: 0.45 });
    const signWoodFrameMat = new THREE.MeshStandardMaterial({ color: 0x6b4324, roughness: 0.68 });
    const signCreamBoardMat = new THREE.MeshStandardMaterial({ color: 0xfaf2e4, roughness: 0.56 });
    const chimneyBrickMat = new THREE.MeshStandardMaterial({ color: 0x9c4e3b, roughness: 0.82 });

    const addSeamlessGableRoof = (
      parent: THREE.Object3D,
      bw: number,
      bh: number,
      bd: number,
      zCenter: number,
      roofRise: number,
      gableWallMat: THREE.Material,
      roofSlopeMat: THREE.Material,
      ridgeCapMat: THREE.Material,
      eavesTrimMat: THREE.Material
    ) => {
      const eavesTrim = new THREE.Mesh(getBoxGeo(bw + 0.08, 0.055, bd + 0.08), eavesTrimMat);
      eavesTrim.position.set(0, bh, zCenter);
      parent.add(eavesTrim);

      const gablePrism = new THREE.Mesh(getSolidGableGeo(bw, roofRise + 0.02, bd), gableWallMat);
      gablePrism.position.set(0, bh - 0.02, zCenter);
      gablePrism.castShadow = true;
      gablePrism.receiveShadow = true;
      parent.add(gablePrism);

      const halfSpan = bw * 0.5;
      const slopeAngle = Math.atan2(roofRise, halfSpan);
      const overhang = 0.1;
      const slabLen = Math.hypot(roofRise, halfSpan) + overhang;
      const slabThick = 0.075;
      const midX = halfSpan * 0.5 + Math.cos(slopeAngle) * (overhang * 0.35);
      const midY = bh + roofRise * 0.5 - Math.sin(slopeAngle) * (overhang * 0.35) + slabThick * 0.35;

      [-1, 1].forEach((side) => {
        const slab = new THREE.Mesh(getBoxGeo(slabLen, slabThick, bd + 0.14), roofSlopeMat);
        slab.position.set(side * midX, midY, zCenter);
        slab.rotation.z = side * -slopeAngle;
        slab.castShadow = true;
        slab.receiveShadow = true;
        parent.add(slab);
      });

      const ridge = new THREE.Mesh(getBoxGeo(0.14, 0.08, bd + 0.18), ridgeCapMat);
      ridge.position.set(0, bh + roofRise + 0.022, zCenter);
      parent.add(ridge);
    };

    const add3DBuildingSignboard = (
      parent: THREE.Object3D,
      frontZ: number,
      lintelY: number,
      sideX: number,
      accentMat: THREE.Material,
      includeChimney = false,
      roofBaseY = 0.74
    ) => {
      const lintelFrame = new THREE.Mesh(getBoxGeo(0.56, 0.13, 0.045), signWoodFrameMat);
      lintelFrame.position.set(0, lintelY, frontZ);
      lintelFrame.castShadow = true;
      parent.add(lintelFrame);

      const lintelBoard = new THREE.Mesh(getBoxGeo(0.49, 0.088, 0.054), signCreamBoardMat);
      lintelBoard.position.set(0, lintelY, frontZ + 0.004);
      parent.add(lintelBoard);

      const lintelEmblem = new THREE.Mesh(getBoxGeo(0.32, 0.032, 0.062), accentMat);
      lintelEmblem.position.set(0, lintelY, frontZ + 0.008);
      parent.add(lintelEmblem);

      const bracketArm = new THREE.Mesh(getBoxGeo(0.24, 0.024, 0.024), signBracketIronMat);
      bracketArm.position.set(sideX + 0.11, lintelY - 0.04, frontZ - 0.05);
      parent.add(bracketArm);

      const hangBoardFrame = new THREE.Mesh(getBoxGeo(0.17, 0.13, 0.036), signWoodFrameMat);
      hangBoardFrame.position.set(sideX + 0.14, lintelY - 0.13, frontZ - 0.05);
      hangBoardFrame.castShadow = true;
      parent.add(hangBoardFrame);

      const hangBoardFace = new THREE.Mesh(getBoxGeo(0.135, 0.095, 0.044), signCreamBoardMat);
      hangBoardFace.position.set(sideX + 0.14, lintelY - 0.13, frontZ - 0.05);
      parent.add(hangBoardFace);

      if (includeChimney) {
        const chimneyShaft = new THREE.Mesh(getBoxGeo(0.15, 0.28, 0.15), chimneyBrickMat);
        chimneyShaft.position.set(-0.32, roofBaseY + 0.22, -0.18);
        chimneyShaft.castShadow = true;
        parent.add(chimneyShaft);

        const chimneyCap = new THREE.Mesh(getBoxGeo(0.19, 0.035, 0.19), stoneMat);
        chimneyCap.position.set(-0.32, roofBaseY + 0.37, -0.18);
        parent.add(chimneyCap);
      }
    };

    const roofColorHexPool = [
      0xb64b4b, // red
      0x3c69a8, // blue
      0x3d7d59, // green
      0xc99c38, // yellow
      0x744c2d, // brown
      0x637080, // gray
      0x354975, // navy
      0x6f4d8a, // purple
      0xc46735, // orange
      0x4e93b8, // skyblue
      0x749940, // lime
      0x30343d, // black
    ];
    const createSlateTileRoofMaterial = (hex: number): THREE.MeshStandardMaterial => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 128;
      const ctx = cv.getContext('2d')!;
      const baseColor = new THREE.Color(hex);
      ctx.fillStyle = `#${baseColor.getHexString()}`;
      ctx.fillRect(0, 0, 128, 128);
      for (let row = 0; row < 8; row++) {
        const y = row * 16;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.fillRect(0, y + 13, 128, 3);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(0, y, 128, 2);
        const offset = (row % 2) * 16;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
        for (let col = 0; col < 128; col += 32) {
          ctx.fillRect((col + offset) % 128, y, 2, 14);
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.66 });
    };
    const roofPaletteMats = roofColorHexPool.map(createSlateTileRoofMaterial);
    const ROOF_COLOR_ENUM_INDEX: Record<string, number> = {
      red: 0,
      blue: 1,
      green: 2,
      yellow: 3,
      brown: 4,
      gray: 5,
      navy: 6,
      purple: 7,
      orange: 8,
      skyblue: 9,
      lime: 10,
      black: 11,
    };
    const pickIrregularRoofMat = (wx: number, wz: number, seed: number) => {
      const ix = Math.round((wx + 60) * 13.7);
      const iz = Math.round((wz + 60) * 17.3);
      let hHash = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
      hHash = Math.imul(hHash ^ (hHash >>> 13), 1274126177);
      hHash = hHash ^ (hHash >>> 16);
      return roofPaletteMats[Math.abs(hHash) % roofPaletteMats.length];
    };

    const cottageEntries: { group: THREE.Group; artist: Artist; isCustomGlb?: boolean }[] = [];
    clickableMeshesRef.current = [];
    meshToBuildingMapRef.current = new WeakMap();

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
      sprite.visible = true;
      scene.add(sprite);
      sprite.updateMatrix();
      sprite.updateMatrixWorld(true);
      roofNameTagEntries.push({ sprite, wx, wz, artistId });
    };

    let verditerTemplatePromise: Promise<THREE.Group | null> | null = null;
    let verditerTemplateRoot: THREE.Group | null = null;

    const getVerditerBlueTemplate = (): Promise<THREE.Group | null> => {
      if (verditerTemplatePromise) return verditerTemplatePromise;
      const gltfLoader = new GLTFLoader();
      verditerTemplatePromise = new Promise((resolve) => {
        gltfLoader.load(
          '/models/VerditerBlue.glb',
          (gltf) => {
            if (isSceneDisposed) {
              disposeObject3D(gltf.scene);
              resolve(null);
              return;
            }
            const modelRoot = gltf.scene;
            modelRoot.updateMatrixWorld(true);
            const rawBox = new THREE.Box3().setFromObject(modelRoot);
            const rawSize = rawBox.getSize(new THREE.Vector3());
            const maxHoriz = Math.max(rawSize.x, rawSize.z, 0.001);
            // Fit cleanly inside 1x1 Seoul V3 shop slot (0.98 units max width/depth)
            const fitScale = 0.98 / maxHoriz;
            modelRoot.scale.setScalar(fitScale);
            modelRoot.position.set(
              -(rawBox.min.x + rawBox.max.x) * 0.5 * fitScale,
              -rawBox.min.y * fitScale,
              -(rawBox.min.z + rawBox.max.z) * 0.5 * fitScale
            );
            modelRoot.traverse((child) => {
              const m = child as THREE.Mesh;
              if (m.isMesh) {
                const mats = Array.isArray(m.material) ? m.material : [m.material];
                let hasTransparentMat = false;
                mats.forEach((mat) => {
                  if (!mat) return;
                  if (mat.transparent) hasTransparentMat = true;
                });
                m.castShadow = !hasTransparentMat;
                m.receiveShadow = true;
              }
            });
            verditerTemplateRoot = modelRoot;
            resolve(modelRoot);
          },
          undefined,
          () => resolve(null)
        );
      });
      return verditerTemplatePromise;
    };

    const attachVerditerBlueSlot = (slot: SeoulBuildingSlot, linkedArtist?: Artist) => {
      const [wx, wy, wz] = slot.position_xyz;
      const group = new THREE.Group();
      group.position.set(wx, wy, wz);
      group.rotation.y = slot.yaw_y_rad_for_model_front_plus_z;
      scene.add(group);
      const roofH = 1.05;
      if (linkedArtist) {
        cottageEntries.push({ group, artist: linkedArtist, isCustomGlb: true });
        if (!linkedArtist.isUserRoom && !linkedArtist.isCafe && !linkedArtist.isPlaza) {
          addArtistRoofNameTag(linkedArtist.nickname || linkedArtist.name, wx, wz, 1.32, linkedArtist.id);
        }
      }
      const hitboxGeo = new THREE.BoxGeometry(0.98, 0.92, 0.98);
      const hitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hitboxMesh = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitboxMesh.position.set(0, 0.46, 0);
      group.add(hitboxMesh);
      group.updateMatrixWorld(true);
      if (linkedArtist) registerClickableMesh(hitboxMesh, linkedArtist, wx, wz, roofH);

      getVerditerBlueTemplate().then((template) => {
        if (isSceneDisposed || !template) return;
        const clone = template.clone(true);
        group.add(clone);
        group.updateMatrixWorld(true);
        clone.traverse((child) => {
          child.matrixAutoUpdate = false;
          const m = child as THREE.Mesh;
          if (m.isMesh && linkedArtist) registerClickableMesh(m, linkedArtist, wx, wz, roofH);
        });
        const hbIdx = clickableMeshesRef.current.indexOf(hitboxMesh);
        if (hbIdx >= 0) clickableMeshesRef.current.splice(hbIdx, 1);
        group.remove(hitboxMesh);
        hitboxGeo.dispose();
        hitboxMat.dispose();
        lightingRig.follow(charPosRef.current.x, charPosRef.current.z, true);
      });
    };

    const attachVerbleStudioSlot = (slot: SeoulBuildingSlot, linkedArtist?: Artist) => {
      const [wx, wy, wz] = slot.position_xyz;
      const group = new THREE.Group();
      group.position.set(wx, wy, wz);
      group.rotation.y = slot.yaw_y_rad_for_model_front_plus_z;
      scene.add(group);
      const roofH = 1.24;
      if (linkedArtist) {
        cottageEntries.push({ group, artist: linkedArtist, isCustomGlb: true });
        if (!linkedArtist.isUserRoom && !linkedArtist.isCafe && !linkedArtist.isPlaza) {
          addArtistRoofNameTag(linkedArtist.nickname || linkedArtist.name, wx, wz, 1.46, linkedArtist.id);
        }
      }
      const hitboxGeo = new THREE.BoxGeometry(0.98, 1.12, 0.98);
      const hitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hitboxMesh = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitboxMesh.position.set(0, 0.56, 0);
      group.add(hitboxMesh);
      group.updateMatrixWorld(true);
      if (linkedArtist) registerClickableMesh(hitboxMesh, linkedArtist, wx, wz, roofH);

      const gltfLoader = new GLTFLoader();
      gltfLoader.load(
        '/models/ARTPop_VerbleStudio.glb',
        (gltf) => {
          if (isSceneDisposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          const modelRoot = gltf.scene;
          const nodesToRemove: THREE.Object3D[] = [];
          modelRoot.traverse((child) => {
            const m = child as THREE.Mesh;
            if (m.isMesh) {
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              const isStudioFloor =
                m.name === '평면' ||
                mats.some((mat) => mat && (mat.name === 'Studio floor' || mat.name === 'Studio | ground'));
              if (isStudioFloor) {
                nodesToRemove.push(m);
                return;
              }
              let hasTransparentMat = false;
              mats.forEach((mat) => {
                if (mat?.transparent) hasTransparentMat = true;
              });
              m.castShadow = !hasTransparentMat;
              m.receiveShadow = true;
            }
          });
          nodesToRemove.forEach((node) => {
            node.parent?.remove(node);
            disposeObject3D(node);
          });

          // Per ARTPOP_Integration.md: 6.58m building scaled cleanly into 1x1 slot (~0.149)
          const VERBLE_SCALE = 0.149;
          modelRoot.scale.setScalar(VERBLE_SCALE);
          modelRoot.position.set(0, 0, 0);
          group.add(modelRoot);
          group.updateMatrixWorld(true);
          modelRoot.traverse((child) => {
            child.matrixAutoUpdate = false;
            const m = child as THREE.Mesh;
            if (m.isMesh && linkedArtist) registerClickableMesh(m, linkedArtist, wx, wz, roofH);
          });
          const hbIdx = clickableMeshesRef.current.indexOf(hitboxMesh);
          if (hbIdx >= 0) clickableMeshesRef.current.splice(hbIdx, 1);
          group.remove(hitboxMesh);
          hitboxGeo.dispose();
          hitboxMat.dispose();
          lightingRig.follow(charPosRef.current.x, charPosRef.current.z, true);
        },
        undefined,
        () => {}
      );
    };

    const buildArtistOrCafeCottageOnSlot = (artist: Artist, slot: SeoulBuildingSlot, seedIdx: number) => {
      const [wx, wy, wz] = slot.position_xyz;
      const cottage = new THREE.Group();
      const explicitRoofIdx = artist.themeColor
        ? ROOF_COLOR_ENUM_INDEX[String(artist.themeColor).trim().toLowerCase()]
        : undefined;
      const roofMat =
        explicitRoofIdx !== undefined
          ? roofPaletteMats[explicitRoofIdx]
          : pickIrregularRoofMat(wx, wz, seedIdx * 29 + 7);

      if (artist.isCafe) {
        const cafeDeckMat = new THREE.MeshStandardMaterial({ color: 0x854d1e, roughness: 0.78 });
        const cafeWainscotMat = new THREE.MeshStandardMaterial({ color: 0x542c12, roughness: 0.72 });
        const cafeAwningGreenMat = new THREE.MeshStandardMaterial({ color: 0x2a6e44, roughness: 0.66 });
        const cafeCupMat = new THREE.MeshStandardMaterial({ color: 0xfaf5ed, roughness: 0.36 });
        const cafeCoffeeMat = new THREE.MeshStandardMaterial({ color: 0x3b1d0a, roughness: 0.3 });

        const deck = new THREE.Mesh(getBoxGeo(1.42, 0.09, 1.24), cafeDeckMat);
        deck.position.set(0, 0.045, 0.06);
        cottage.add(deck);

        const body = new THREE.Mesh(getBoxGeo(1.24, 0.76, 0.94), wallCreamMat);
        body.position.set(0, 0.47, -0.04);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        const wainscot = new THREE.Mesh(getBoxGeo(1.26, 0.26, 0.96), cafeWainscotMat);
        wainscot.position.set(0, 0.22, -0.04);
        cottage.add(wainscot);

        const roofBase = new THREE.Mesh(getBoxGeo(1.36, 0.14, 1.06), roofMat);
        roofBase.position.set(0, 0.91, -0.04);
        roofBase.castShadow = true;
        cottage.add(roofBase);

        const signboard = new THREE.Mesh(getBoxGeo(0.92, 0.16, 0.09), cafeWainscotMat);
        signboard.position.set(0, 1.05, 0.38);
        cottage.add(signboard);
        const signInnerBoard = new THREE.Mesh(getBoxGeo(0.84, 0.11, 0.10), signCreamBoardMat);
        signInnerBoard.position.set(0, 1.05, 0.385);
        cottage.add(signInnerBoard);

        const signSaucer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.04, 14), cafeCupMat);
        signSaucer.position.set(0, 1.01, -0.06);
        cottage.add(signSaucer);
        const signCup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.2, 14), cafeCupMat);
        signCup.position.set(0, 1.13, -0.06);
        cottage.add(signCup);
        const signCoffee = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 12), cafeCoffeeMat);
        signCoffee.position.set(0, 1.235, -0.06);
        cottage.add(signCoffee);

        const awningFrame = new THREE.Mesh(getBoxGeo(1.24, 0.05, 0.34), awningMat);
        awningFrame.position.set(0, 0.72, 0.52);
        awningFrame.rotation.x = 0.34;
        cottage.add(awningFrame);
        for (let s = 0; s < 7; s++) {
          if (s % 2 === 0) {
            const stripe = new THREE.Mesh(getBoxGeo(0.16, 0.058, 0.35), cafeAwningGreenMat);
            stripe.position.set((s - 3) * 0.17, 0.72, 0.52);
            stripe.rotation.x = 0.34;
            cottage.add(stripe);
          }
        }

        const winFrame = new THREE.Mesh(getBoxGeo(0.58, 0.36, 0.05), darkWoodMat);
        winFrame.position.set(-0.22, 0.46, 0.43);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(getBoxGeo(0.50, 0.28, 0.06), winGlowMat);
        winPane.position.set(-0.22, 0.46, 0.435);
        cottage.add(winPane);

        const cafeDoor = new THREE.Mesh(getBoxGeo(0.28, 0.48, 0.05), cafeWainscotMat);
        cafeDoor.position.set(0.32, 0.34, 0.43);
        cottage.add(cafeDoor);

        cottage.scale.setScalar(0.66); // Fits cleanly inside 1x1 SHOP slot
      } else {
        const body = new THREE.Mesh(getBoxGeo(1.12, 0.74, 0.92), wallCreamMat);
        body.position.set(0, 0.37, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        addSeamlessGableRoof(cottage, 1.12, 0.74, 0.92, 0, 0.36, wallCreamMat, roofMat, roofMat, pilasterMat);
        add3DBuildingSignboard(cottage, 0.47, 0.78, 0.56, roofMat, true, 0.74);

        const awning = new THREE.Mesh(getBoxGeo(1.02, 0.055, 0.28), awningMat);
        awning.position.set(0, 0.65, 0.52);
        awning.rotation.x = 0.35;
        cottage.add(awning);

        const winFrame = new THREE.Mesh(getBoxGeo(0.34, 0.3, 0.05), darkWoodMat);
        winFrame.position.set(-0.24, 0.41, 0.46);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(getBoxGeo(0.27, 0.24, 0.06), winGlowMat);
        winPane.position.set(-0.24, 0.41, 0.465);
        cottage.add(winPane);

        const flowerBox = new THREE.Mesh(getBoxGeo(0.34, 0.07, 0.08), signWoodFrameMat);
        flowerBox.position.set(-0.24, 0.24, 0.50);
        cottage.add(flowerBox);
        const flowerHedge = new THREE.Mesh(getBoxGeo(0.30, 0.06, 0.06), potGreenMat);
        flowerHedge.position.set(-0.24, 0.29, 0.50);
        cottage.add(flowerHedge);

        const door = new THREE.Mesh(getBoxGeo(0.26, 0.45, 0.05), doorBlueMat);
        door.position.set(0.16, 0.23, 0.46);
        cottage.add(door);
        const step = new THREE.Mesh(getBoxGeo(0.36, 0.05, 0.18), stoneMat);
        step.position.set(0.16, 0.025, 0.54);
        cottage.add(step);

        [-0.42, 0.42].forEach((px) => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.12, 8), potClayMat);
          pot.position.set(px, 0.06, 0.52);
          cottage.add(pot);
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), potGreenMat);
          bush.position.set(px, 0.16, 0.52);
          cottage.add(bush);
        });

        cottage.scale.setScalar(0.72); // Fits cleanly inside 1x1 Seoul gallery slot
      }

      cottage.position.set(wx, wy, wz);
      cottage.rotation.y = slot.yaw_y_rad_for_model_front_plus_z;
      scene.add(cottage);
      cottageEntries.push({ group: cottage, artist });

      const roofH = artist.isCafe ? 0.96 : 0.98;
      if (!artist.isPlaza && !artist.isCafe && !artist.isUserRoom) {
        addArtistRoofNameTag(artist.nickname || artist.name, wx, wz, 1.24, artist.id);
      }
      cottage.updateMatrixWorld(true);
      cottage.traverse((child) => {
        child.matrixAutoUpdate = false;
        const m = child as THREE.Mesh;
        if (m.isMesh) registerClickableMesh(m, artist, wx, wz, roofH);
      });
    };

    const plazaArtist = villageArtists.find((a) => a.isPlaza);
    const cafeArtist = villageArtists.find((a) => a.isCafe);
    const grandArtist = villageArtists.find((a) => a.isGrand && !a.isPlaza && !a.isCafe);
    const galleryArtists = villageArtists.filter((a) => !a.isPlaza && !a.isCafe && a.id !== grandArtist?.id);

    // Reusable 3D Plot Code Badge Pool (shows crisp A-001..E-088 codes over the 36 nearest plots when '부지번호 ON')
    let loadedSeoulPlots: SeoulPlotEntry[] = [];
    const PLOT_SPRITE_POOL_SIZE = 36;
    const plotBadgeMatCache = new Map<string, THREE.SpriteMaterial>();
    const plotSpritePool: THREE.Sprite[] = [];
    for (let i = 0; i < PLOT_SPRITE_POOL_SIZE; i++) {
      const sp = new THREE.Sprite();
      sp.visible = false;
      sp.scale.set(0.72, 0.25, 1);
      sp.renderOrder = 22;
      scene.add(sp);
      plotSpritePool.push(sp);
    }
    const getPlotCodeSpriteMat = (plot: SeoulPlotEntry, isOccupied: boolean): THREE.SpriteMaterial => {
      const key = `${plot.code}_${isOccupied ? 1 : 0}`;
      const cached = plotBadgeMatCache.get(key);
      if (cached) return cached;
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 88;
      const ctx = cv.getContext('2d')!;
      const zm = SEOUL_ZONE_META[plot.zone];
      ctx.fillStyle = isOccupied ? '#ea580c' : zm.badgeBg;
      ctx.beginPath();
      ctx.roundRect(6, 6, 244, 76, 24);
      ctx.fill();
      ctx.strokeStyle = isOccupied ? '#fff7ed' : zm.stroke;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = isOccupied ? '#ffffff' : zm.badgeText;
      ctx.font = '900 40px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(plot.code, 128, 46);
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
      plotBadgeMatCache.set(key, mat);
      return mat;
    };
    const assignedPlotCodeSet = new Set<string>();
    let lastPlotPoolUpdatePerf = 0;
    let lastPlotPoolVisible = false;

    const plotToBuildingSlot = (p: SeoulPlotEntry): SeoulBuildingSlot => ({
      id: p.v3Id,
      type: p.type,
      position_xz: [p.x, p.z],
      position_xyz: [p.x, p.y, p.z],
      size_units: p.w,
      yaw_y_deg_for_model_front_plus_z: p.yawDeg,
      yaw_y_rad_for_model_front_plus_z: p.yawRad,
    });

    // Parallel load: Seoul 520 Plot List (A-001..E-088) + Collision JSON + Draco Terrain GLB
    Promise.all([
      fetch('/data/ARTPOP_Seoul_Plot_List.json').then((r) => r.json() as Promise<SeoulPlotListData>),
      fetch('/data/ARTPOP_Seoul_Collision.json').then((r) => r.json() as Promise<SeoulCollisionData>),
    ])
      .then(([plotListData, collisionData]) => {
        if (isSceneDisposed) return;

        collisionEngine = createSeoulTerrainCollision(collisionData);
        collisionEngineRef.current = collisionEngine;

        const allPlots = (plotListData.plots || []).filter((p) => p.active !== false);
        loadedSeoulPlots = allPlots;
        const plotByCode = new Map<string, SeoulPlotEntry>();
        for (let i = 0; i < allPlots.length; i++) plotByCode.set(allPlots[i].code, allPlots[i]);

        const occupiedCollisionList: Array<{ id: string; x: number; z: number; size: number; yaw: number }> = [];
        const assignedByPlotCode = new Map<string, Artist>();

        // Pass 1 (2중 조건 엄격 적용): hide_from_world_map=true AND 유효한 plot_code가 지정된 작가만 정확히 해당 부지에 배치
        // (pos_x/pos_y 자동 폴백 없음, 랜드마크 3곳 A-050/B-085/E-022 제외)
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
            assignedPlotCodeSet.add(code);
          }
        });

        // Pass 2: 기본 마을 카페는 지정 plot_code 또는 기본 부지 A-108 (SHOP_007)에 배치
        if (cafeArtist) {
          const cafeCode = normalizeSeoulPlotCode(cafeArtist.plotCode) || 'A-108';
          if (plotByCode.has(cafeCode) && !assignedByPlotCode.has(cafeCode)) {
            assignedByPlotCode.set(cafeCode, cafeArtist);
            assignedPlotCodeSet.add(cafeCode);
          }
        }

        // Pass 3: Build every plot (Landmarks, Central Gallery, Shops, Assigned Artists & Instanced Decorative Galleries)
        let shopDecoIdx = 0;
        let artistSeedIdx = 0;
        const decorativeGallerySlots: SeoulBuildingSlot[] = [];

        for (let i = 0; i < allPlots.length; i++) {
          const plot = allPlots[i];
          const slot = plotToBuildingSlot(plot);
          const assigned = assignedByPlotCode.get(plot.code);

          occupiedCollisionList.push({
            id: plot.code,
            x: plot.x,
            z: plot.z,
            size: plot.w,
            yaw: plot.yawRad,
          });

          if (plot.type === 'landmark_namsan') {
            const lm = buildSeoulLandmarkNamsan();
            lm.position.set(plot.x, plot.y, plot.z);
            lm.rotation.y = plot.yawRad;
            lm.updateMatrixWorld(true);
            lm.traverse((c) => {
              c.matrixAutoUpdate = false;
            });
            scene.add(lm);
          } else if (plot.type === 'landmark_palace') {
            const lm = buildSeoulLandmarkPalace();
            lm.position.set(plot.x, plot.y, plot.z);
            lm.rotation.y = plot.yawRad;
            lm.updateMatrixWorld(true);
            lm.traverse((c) => {
              c.matrixAutoUpdate = false;
            });
            scene.add(lm);
          } else if (plot.type === 'landmark_tower') {
            const lm = buildSeoulLandmarkTower();
            lm.position.set(plot.x, plot.y, plot.z);
            lm.rotation.y = plot.yawRad;
            lm.updateMatrixWorld(true);
            lm.traverse((c) => {
              c.matrixAutoUpdate = false;
            });
            scene.add(lm);
          } else if (plot.type === 'central_gallery') {
            const cg = buildSeoulCentralGallery();
            cg.position.set(plot.x, plot.y, plot.z);
            cg.rotation.y = plot.yawRad;
            cg.updateMatrixWorld(true);
            const linkedCentral = assigned || plazaArtist;
            if (linkedCentral) {
              cottageEntries.push({ group: cg, artist: linkedCentral });
              if (assigned) {
                addArtistRoofNameTag(assigned.nickname || assigned.name, plot.x, plot.z, 2.25, assigned.id);
              }
            }
            cg.traverse((c) => {
              c.matrixAutoUpdate = false;
              const m = c as THREE.Mesh;
              if (m.isMesh && linkedCentral) {
                registerClickableMesh(m, linkedCentral, plot.x, plot.z, 2.05);
              }
            });
            scene.add(cg);
          } else if (plot.type === 'shop') {
            if (plot.code === 'B-111' || plot.v3Id === 'SHOP_015') {
              attachVerditerBlueSlot(slot, assigned);
            } else if (plot.code === 'A-109' || plot.v3Id === 'SHOP_016') {
              attachVerbleStudioSlot(slot, assigned);
            } else if (assigned) {
              buildArtistOrCafeCottageOnSlot(assigned, slot, ++artistSeedIdx);
            } else {
              const shopMesh = buildSeoulBoutiqueShop(shopDecoIdx++);
              shopMesh.position.set(plot.x, plot.y, plot.z);
              shopMesh.rotation.y = plot.yawRad;
              shopMesh.updateMatrixWorld(true);
              shopMesh.traverse((c) => {
                c.matrixAutoUpdate = false;
              });
              scene.add(shopMesh);
            }
          } else if (assigned) {
            buildArtistOrCafeCottageOnSlot(assigned, slot, ++artistSeedIdx);
          } else {
            decorativeGallerySlots.push(slot);
          }
        }

        const instancedGalleriesGroup = buildSeoulInstancedGalleries(decorativeGallerySlots);
        scene.add(instancedGalleriesGroup);

        collisionEngine.setOccupiedBuildings(occupiedCollisionList);
        setSeoulPlots(allPlots);
        setPlotArtistMap(new Map(assignedByPlotCode));

        // Validate player spawn against Seoul terrain polygons & obstacles
        const safeSpawn = collisionEngine.clampWalkableSpawn(charPosRef.current.x, charPosRef.current.z);
        charPosRef.current.x = safeSpawn.x;
        charPosRef.current.z = safeSpawn.z;
        const spawnY = collisionEngine.getGroundHeight(safeSpawn.x, safeSpawn.z);
        charRig.characterGroup.position.set(safeSpawn.x, spawnY, safeSpawn.z);
        lightingRig.follow(safeSpawn.x, safeSpawn.z, true);
      })
      .catch((err) => {
        console.warn('[WorldMap] Failed to load Seoul plot list / collision JSON:', err);
      });

    // Load Draco-compressed ARTPOP_Seoul_Terrain_V1.glb (bridges, Han River, cobblestone paths, fountain, trees, lamps, benches, gates)
    loadSeoulTerrainGLB()
      .then(({ scene: terrain, disposeDecoder }) => {
        if (isSceneDisposed) {
          disposeObject3D(terrain);
          disposeDecoder();
          return;
        }
        disposeTerrainDecoder = disposeDecoder;
        scene.add(terrain);

        const prepared = prepareSeoulTerrain(terrain, activeLightingJson);
        animateWaterFn = prepared.animateWater;
        applyTerrainLightingFn = prepared.applyLightingSpec;

        // Wire Central Plaza Fountain at (0, 0) in the GLB so clicking it enters the Plaza cube
        if (plazaArtist && prepared.fountainMeshes.length > 0) {
          prepared.fountainMeshes.forEach((fm) => {
            registerClickableMesh(fm, plazaArtist, 0, 0, 1.85);
          });
        }

        // Batch repeated meshes & merge unique static meshes per 16-unit zone (3,813 -> ~630 draw calls)
        optimizeSeoulTerrainDrawCalls(terrain, new Set<THREE.Object3D>(prepared.fountainMeshes));

        lightingRig.follow(charPosRef.current.x, charPosRef.current.z, true);
        setIsTerrainLoading(false);
      })
      .catch((err) => {
        console.error('[WorldMap] Failed to load ARTPOP_Seoul_Terrain_V1.glb:', err);
        setIsTerrainLoading(false);
      });

    // Build 3D Character & Calico Cat Companion
    const charRig = build3DCharacterRig(user, 1.0);
    applySrgbToObjectTextures(charRig.characterGroup);
    charRig.characterGroup.position.set(charPosRef.current.x, 0, charPosRef.current.z);
    charRig.characterGroup.rotation.y = charPosRef.current.angle;
    scene.add(charRig.characterGroup);
    showSpeechBubbleRef.current = charRig.showSpeechBubble;

    // Spawn Clickable Other Characters (유저 및 작가 캐릭터) around the Village Plaza & Roads
    clickableCharMeshesRef.current = [];
    meshToCharProfileMapRef.current = new WeakMap();
    const charHitGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10);
    const charHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const registerCharacterRigForClick = (
      rigGroup: THREE.Group,
      profileTarget: CharacterProfileTarget
    ) => {
      const hitBox = new THREE.Mesh(charHitGeo, charHitMat);
      hitBox.position.set(0, 0.45, 0);
      rigGroup.add(hitBox);
      rigGroup.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          clickableCharMeshesRef.current.push(ch);
          meshToCharProfileMapRef.current.set(ch, profileTarget);
        }
      });
    };

    const myOwnArt = user
      ? artists.find((a) => a.id === user.artistId || a.name === user.nickname || a.name === user.name)
      : undefined;
    if (user) {
      registerCharacterRigForClick(charRig.characterGroup, {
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
      });
    }

    // Real-time multi-user position sync (60ms ~16Hz transmit + 60fps Snapshot Interpolation & Velocity Extrapolation)
    interface RemotePeerRigEntry {
      userId?: string;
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
      const peerMeshes = new Set<THREE.Object3D>();
      peer.rig.characterGroup.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          peerMeshes.add(ch);
        }
      });
      if (peerMeshes.size > 0) {
        clickableCharMeshesRef.current = clickableCharMeshesRef.current.filter((m) => !peerMeshes.has(m));
      }
      scene.remove(peer.rig.characterGroup);
      disposeObject3D(peer.rig.characterGroup);
      remotePeers.delete(peerKey);
    };

    const handlePeerPosition = (payload: RealtimePeerPositionPayload) => {
      if (!payload?.peerId) return;
      if (payload.peerId.endsWith(`-${peerSessionIdRef.current}`)) return;
      if (user?.id && payload.userId && payload.userId === user.id) return;

      const nowPerf = performance.now();
      let peer = remotePeers.get(payload.peerId);
      // Presence sync snapshots ONLY spawn missing peers; never rewind an active live-moving peer!
      if (payload.fromPresence && peer) {
        peer.lastSeen = nowPerf;
        return;
      }

      // Remove any older peer session belonging to the same userId (e.g. after refresh/re-login)
      if (payload.userId) {
        Array.from(remotePeers.entries()).forEach(([existingKey, existingPeer]) => {
          if (existingKey !== payload.peerId && existingPeer.userId === payload.userId) {
            removePeerFromScene(existingKey, existingPeer);
          }
        });
      }

      if (!peer) {
        const fakeProfile = {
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
        const matchedPeerArt = artists.find(
          (a) =>
            (payload.userId && a.userId === payload.userId) ||
            a.nickname === payload.nickname ||
            a.name === payload.nickname
        );
        registerCharacterRigForClick(rig.characterGroup, {
          id: matchedPeerArt?.id || payload.userId || payload.peerId,
          userId: payload.userId || matchedPeerArt?.userId,
          name: matchedPeerArt?.nickname || matchedPeerArt?.name || payload.nickname,
          buildingName: matchedPeerArt?.buildingName || `${payload.nickname}의 큐브`,
          isUserRoom: matchedPeerArt ? Boolean(matchedPeerArt.isUserRoom) : true,
          bio: matchedPeerArt?.bio || '',
          statement: matchedPeerArt?.statement || '방문을 환영합니다!',
          characterCustom: payload.characterCustom || matchedPeerArt?.characterCustom,
        });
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
          payload.vz
        );
        peer = {
          userId: payload.userId,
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
        pushPeerMotionSnapshot(peer.motion, payload, 0.112, nowPerf);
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
      peerId: `${user?.id || 'guest'}-${peerSessionIdRef.current}`,
      userId: user?.id,
      nickname: user?.nickname || '관람객',
      characterCustom: user?.characterCustom,
      initialPos: {
        x: charPosRef.current.x,
        y: 0.112,
        z: charPosRef.current.z,
        angle: charPosRef.current.angle,
        isMoving: false,
      },
      onPeerPosition: handlePeerPosition,
      onPeerChat: handlePeerChat,
      onPeerLeave: handlePeerLeave,
    });
    broadcastChatRef.current = realtimeSync.sendChatBubble;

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
        if (collisionEngine.isPositionBlocked(nx, nz, curX, curZ, curJumpY, 0.14)) {
          return true;
        }
      } else {
        // Fallback fountain guard before JSON resolves (~20ms)
        if (Math.hypot(nx, nz) < 1.24 && Math.hypot(nx, nz) < Math.hypot(curX, curZ)) {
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

    const onMouseMove = (e: MouseEvent) => {
      if (!isPointerDown) {
        const now = performance.now();
        if (now - lastHoverCheckTime < 55 || keysPressedRef.current.size > 0) return;
        lastHoverCheckTime = now;

        if (
          mapAreaEl &&
          cameraRef.current &&
          (clickableMeshesRef.current.length > 0 || clickableCharMeshesRef.current.length > 0)
        ) {
          const rect = mapAreaEl.getBoundingClientRect();
          if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
            hoverMouseVec.set(
              ((e.clientX - rect.left) / rect.width) * 2 - 1,
              -((e.clientY - rect.top) / rect.height) * 2 + 1
            );
            hoverRaycaster.setFromCamera(hoverMouseVec, cameraRef.current);
            const charHits =
              clickableCharMeshesRef.current.length > 0
                ? hoverRaycaster.intersectObjects(clickableCharMeshesRef.current, true)
                : [];
            const hits =
              charHits.length > 0
                ? charHits
                : hoverRaycaster.intersectObjects(clickableMeshesRef.current, false);
            mapAreaEl.style.cursor = hits.length > 0 ? 'pointer' : 'default';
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
        const baseDist = isCompactMobileViewport() ? 7.6 : 5.4;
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

    triggerJumpRef.current = () => {
      const curFloorY = getBenchSupportHeight(charPosRef.current.x, charPosRef.current.z, jumpY);
      if (jumpY <= curFloorY + 0.01) {
        jumpVel = 3.8;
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
    let cachedMiniMapH = miniMapPinRef.current?.parentElement?.clientHeight || 131;
    let lastMiniMapCoordText = '';
    let lastSelectedTagKey = '';
    const handleResize = () => {
      viewW = container.clientWidth || 1200;
      viewH = container.clientHeight || 800;
      cachedMiniMapW = miniMapPinRef.current?.parentElement?.clientWidth || 150;
      cachedMiniMapH = miniMapPinRef.current?.parentElement?.clientHeight || 131;
      camera.aspect = viewW / Math.max(1, viewH);
      camera.fov = computeWorldMapFov(wmOrbitRef.current.distance, camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(viewW, viewH);
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    let walkAnimTime = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();

    const animateMap = () => {
      animId = requestAnimationFrame(animateMap);
      if (document.hidden) return;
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

      charRig.leftArmGroup.rotation.z = 0.11;
      charRig.rightArmGroup.rotation.z = -0.11;
      const shadowScale = Math.max(0.55, 1 - jumpY * 0.85);
      charRig.shadowMesh.scale.set(shadowScale, shadowScale, 1);

      const terrainY = getTerrainHeight(cPos.x, cPos.z);
      charRig.characterGroup.position.x = cPos.x;
      charRig.characterGroup.position.y = terrainY;
      charRig.characterGroup.position.z = cPos.z;
      charRig.characterGroup.rotation.y = cPos.angle;
      charRig.tagMesh.position.y = (!user ? 0.65 : 0.72) + jumpY;
      charRig.tagMesh.rotation.y = orbit.yaw - cPos.angle;
      charRig.charSpeechBubbleMesh.position.y = 0.94 + jumpY;
      charRig.charSpeechBubbleMesh.rotation.y = orbit.yaw - cPos.angle;

      // 60ms (~16Hz) real-time position+velocity broadcast + 60fps Snapshot Interpolation of remote peers
      const safeDt = Math.max(dt, 0.001);
      const charVx = isMovingNow ? Math.max(-4.0, Math.min(4.0, (cPos.x - prevCharX) / safeDt)) : 0;
      const charVz = isMovingNow ? Math.max(-4.0, Math.min(4.0, (cPos.z - prevCharZ) / safeDt)) : 0;
      realtimeSync.sendPositionThrottled({
        x: cPos.x,
        y: terrainY + jumpY,
        z: cPos.z,
        vx: charVx,
        vz: charVz,
        angle: cPos.angle,
        isMoving: isMovingNow,
      });

      const nowPerf = performance.now();
      remotePeers.forEach((peer, peerId) => {
        if (!realtimeSync.isPeerPresent(peerId) && nowPerf - peer.lastSeen > 15000) {
          removePeerFromScene(peerId, peer);
          return;
        }
        stepPeerMotionState(peer.motion, nowPerf, dt);
        peer.curX = peer.motion.curX;
        peer.curZ = peer.motion.curZ;

        peer.rig.characterGroup.position.set(peer.motion.curX, peer.motion.curY, peer.motion.curZ);
        peer.rig.characterGroup.rotation.y = peer.motion.curAngle;
        peer.rig.tagMesh.rotation.y = orbit.yaw - peer.motion.curAngle;
        peer.rig.charSpeechBubbleMesh.rotation.y = orbit.yaw - peer.motion.curAngle;

        if (peer.motion.isMoving) {
          peer.walkTime += dt * 11;
          const sw = Math.sin(peer.walkTime);
          peer.rig.leftArmGroup.rotation.x = sw * 0.52;
          peer.rig.rightArmGroup.rotation.x = -sw * 0.52;
          peer.rig.leftLegGroup.rotation.x = -sw * 0.58;
          peer.rig.rightLegGroup.rotation.x = sw * 0.58;
          peer.rig.girlBodyRoot.position.y = Math.abs(sw) * 0.016;
        } else {
          const st = Math.min(1, dt * 12);
          peer.rig.leftArmGroup.rotation.x *= 1 - st;
          peer.rig.rightArmGroup.rotation.x *= 1 - st;
          peer.rig.leftLegGroup.rotation.x *= 1 - st;
          peer.rig.rightLegGroup.rotation.x *= 1 - st;
          peer.rig.girlBodyRoot.position.y = Math.sin(t * 2.2) * 0.004;
        }
      });

      // Update 3rd-Person Perspective Camera Following Character
      const upRatio = orbit.pitch < 0 ? Math.min(1, -orbit.pitch / 0.65) : 0;
      const camX = cPos.x + Math.sin(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camZNow = cPos.z + Math.cos(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camYNow =
        orbit.pitch < 0
          ? Math.max(0.28, 1.08 - upRatio * 0.55)
          : Math.min(38.0, 1.08 + Math.sin(orbit.pitch) * orbit.distance);
      const lookAtY = orbit.pitch < 0 ? 0.7 + upRatio * 2.2 : 0.7;
      camera.position.set(camX, camYNow, camZNow);
      camera.lookAt(cPos.x, lookAtY, cPos.z);

      // Keep crisp 2048x2048 runtime_shadow (±16) or overview (±62) frustum per ARTPOP_Lighting.json
      lightingRig.follow(cPos.x, cPos.z, false, orbit.distance >= 12.5);

      // Update Real-Time Player Location Pin + Live Nearest Plot Code on Bottom-Right A-E Seoul Mini-Map
      if (miniMapPinRef.current) {
        const { xPct: mxPct, zPct: mzPct } = worldToSeoulMiniMapPct(cPos.x, cPos.z);
        const pinPx = (mxPct / 100) * cachedMiniMapW;
        const pinPy = (mzPct / 100) * cachedMiniMapH;
        miniMapPinRef.current.style.transform = `translate3d(${pinPx.toFixed(1)}px, ${pinPy.toFixed(1)}px, 0px) translate(-50%, -50%)`;
        if (miniMapCoordsRef.current) {
          const nearest = loadedSeoulPlots.length > 0 ? findNearestSeoulPlot(cPos.x, cPos.z, loadedSeoulPlots) : null;
          const nextCoordText = nearest ? `${nearest.zone} · ${nearest.code}` : `${Math.round(mxPct)}, ${Math.round(mzPct)}`;
          if (nextCoordText !== lastMiniMapCoordText) {
            lastMiniMapCoordText = nextCoordText;
            miniMapCoordsRef.current.textContent = nextCoordText;
          }
        }
      }

      // Update 3D floating plot code badges around player when '부지번호 ON'
      const wantPlotBadges = showPlotCodes3DRef.current && loadedSeoulPlots.length > 0;
      if (!wantPlotBadges && lastPlotPoolVisible) {
        lastPlotPoolVisible = false;
        for (let i = 0; i < plotSpritePool.length; i++) plotSpritePool[i].visible = false;
      } else if (wantPlotBadges && (nowPerf - lastPlotPoolUpdatePerf > 180 || !lastPlotPoolVisible)) {
        lastPlotPoolVisible = true;
        lastPlotPoolUpdatePerf = nowPerf;
        const ranked = loadedSeoulPlots
          .map((p) => ({ p, d2: (p.x - cPos.x) * (p.x - cPos.x) + (p.z - cPos.z) * (p.z - cPos.z) }))
          .filter((item) => item.d2 <= 22 * 22)
          .sort((a, b) => a.d2 - b.d2);
        for (let i = 0; i < plotSpritePool.length; i++) {
          const sp = plotSpritePool[i];
          if (i < ranked.length) {
            const p = ranked[i].p;
            sp.material = getPlotCodeSpriteMat(p, assignedPlotCodeSet.has(p.code));
            sp.position.set(p.x, p.w >= 1.8 ? 2.55 : 1.38, p.z);
            sp.visible = true;
          } else {
            sp.visible = false;
          }
        }
      }

      // Update ONLY the Single Clicked Building Nametag via GPU transform: translate3d() + perspective scale matching 3D roof sprites
      const sel = selectedBuildingRef.current;
      if (sel) {
        const domEl = cottageDomRefs.current[sel.artistId];
        if (domEl) {
          projVec.set(sel.x, sel.y, sel.z);
          projVec.project(camera);
          if (projVec.z > 1.0 || projVec.z < -1.0) {
            domEl.style.display = 'none';
          } else {
            domEl.style.display = 'block';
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
            domEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px) scale(${cardScale.toFixed(3)}) translate(-50%, -100%)`;
          }
        }
      }

      // Keep all rooftop artist names always visible; hide only on the clicked building so the clicked card sits cleanly right above its roof
      const selTagKey = sel ? `${sel.artistId}:${sel.x.toFixed(2)}:${sel.z.toFixed(2)}` : '';
      if (selTagKey !== lastSelectedTagKey) {
        lastSelectedTagKey = selTagKey;
        for (let i = 0; i < roofNameTagEntries.length; i++) {
          const item = roofNameTagEntries[i];
          const isClickedSpot =
            Boolean(sel) &&
            sel!.artistId === item.artistId &&
            Math.abs(sel!.x - item.wx) < 0.3 &&
            Math.abs(sel!.z - item.wz) < 0.3;
          item.sprite.visible = !isClickedSpot;
        }
      }

      // Update small green LIVE badge directly above the roof of any artist currently inside their own cube
      for (let i = 0; i < cottageEntries.length; i++) {
        const entry = cottageEntries[i];
        const liveEl = cottageLiveDomRefs.current[entry.artist.id];
        if (liveEl) {
          if (sel && sel.artistId === entry.artist.id) {
            liveEl.style.display = 'none';
          } else {
            projVec.set(entry.group.position.x, 1.82, entry.group.position.z);
            projVec.project(camera);
            if (projVec.z > 1.0 || projVec.z < -1.0) {
              liveEl.style.display = 'none';
            } else {
              liveEl.style.display = 'block';
              const px = (projVec.x * 0.5 + 0.5) * viewW;
              const py = (-projVec.y * 0.5 + 0.5) * viewH;
              liveEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px) translate(-50%, -100%)`;
            }
          }
        }
      }

      // Animate Han River gentle water roughness ripple & central fountain shimmer
      animateWaterFn?.(t);
      renderer.render(scene, camera);
    };
    teleportRefreshRef.current = () => {
      const ty = getTerrainHeight(charPosRef.current.x, charPosRef.current.z);
      charRig.characterGroup.position.set(charPosRef.current.x, ty, charPosRef.current.z);
      charRig.characterGroup.rotation.y = charPosRef.current.angle;
      lightingRig.follow(charPosRef.current.x, charPosRef.current.z, true);
    };

    animateMap();

    return () => {
      isSceneDisposed = true;
      collisionEngineRef.current = null;
      teleportRefreshRef.current = null;
      cancelAnimationFrame(animId);
      if (disposeTerrainDecoder) {
        disposeTerrainDecoder();
        disposeTerrainDecoder = null;
      }
      if (verditerTemplateRoot) {
        disposeObject3D(verditerTemplateRoot);
        verditerTemplateRoot = null;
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
      showSpeechBubbleRef.current = null;
      broadcastChatRef.current = null;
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
      boxGeoCache.forEach((g) => g.dispose());
      gableGeoCache.forEach((g) => g.dispose());
      disposeObject3D(scene);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [villageVisualKey, userVisualKey, playSfx]);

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
          showPlotCodes3D={showPlotCodes3D}
          onTogglePlotCodes3D={handleTogglePlotCodes3D}
          onOpenPlotAtlas={handleOpenPlotAtlas}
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

      {/* Bottom Right: Memoized A-E Seoul Mini-Map (Clickable to open full 520-plot Atlas) */}
      <MemoizedMiniMap
        miniMapPinRef={miniMapPinRef}
        miniMapCoordsRef={miniMapCoordsRef}
        onOpenAtlas={handleOpenPlotAtlas}
      />

      {/* Interactive A~E 520-Plot Code Atlas Modal */}
      <SeoulPlotAtlasModal
        isOpen={isPlotAtlasOpen}
        onClose={() => setIsPlotAtlasOpen(false)}
        plots={seoulPlots}
        plotArtistMap={plotArtistMap}
        playerPos={{ x: charPosRef.current.x, z: charPosRef.current.z }}
        onTeleportToPlot={handleTeleportToPlot}
        onEnterGallery={handleEnterGallery}
      />
    </div>
  );
});
WorldMapCanvas.displayName = 'WorldMapCanvas';
