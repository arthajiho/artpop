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
}

const MemoizedZoomControls = React.memo<ZoomControlsProps>(({ zoomLabelRef, onStepZoom, onSetZoom }) => (
  <div className="pointer-events-auto bg-[#fffdf9] px-2.5 py-1.5 rounded-2xl shadow-sm border border-[#dfd2be] flex items-center gap-1.5 text-xs font-bold text-[#543b24]">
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
  </div>
));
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
      return artists.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.nickname.toLowerCase().includes(q) ||
          a.buildingName.toLowerCase().includes(q) ||
          a.bio.toLowerCase().includes(q)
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

// 6. Memoized Static Mini-Map HUD (Pin position updated strictly via GPU transform: translate3d in requestAnimationFrame)
interface MiniMapProps {
  miniMapPinRef: React.MutableRefObject<HTMLDivElement | null>;
  miniMapCoordsRef: React.MutableRefObject<HTMLSpanElement | null>;
}

const MemoizedMiniMap = React.memo<MiniMapProps>(({ miniMapPinRef, miniMapCoordsRef }) => (
  <div className="absolute bottom-[74px] right-3 sm:bottom-5 sm:right-5 z-30 pointer-events-none select-none">
    <div className="bg-white rounded-2xl p-1.5 sm:p-2.5 shadow-sm border-2 border-[#c2955d] w-28 sm:w-44">
      <div className="flex items-center justify-between mb-1 sm:mb-1.5 px-0.5">
        <span className="text-[10px] sm:text-[11px] font-bold text-[#4a2e16] flex items-center gap-1">
          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-rose-500 animate-pulse inline-block" />
          <span className="sm:hidden">미니맵</span>
          <span className="hidden sm:inline">미니맵 • 현재 위치</span>
        </span>
        <span ref={miniMapCoordsRef} className="text-[9px] sm:text-[10px] font-mono font-semibold text-stone-500">
          50, 55
        </span>
      </div>

      <div className="relative w-full aspect-[48/42] rounded-xl overflow-hidden bg-[#9cc554] border-2 border-[#4ea0d9]">
        {/* 10x10 Warm Cream Cobblestone Road Grid Lines */}
        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
          <React.Fragment key={pct}>
            <div
              style={{ left: `${pct}%` }}
              className="absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#efe1d3]/95"
            />
            <div
              style={{ top: `${pct}%` }}
              className="absolute left-0 right-0 h-[2px] -translate-y-1/2 bg-[#efe1d3]/95"
            />
          </React.Fragment>
        ))}

        {/* Central Warm Sandstone Plaza Zone (40% ~ 60%) */}
        <div
          style={{ left: '40%', top: '40%', width: '20%', height: '20%' }}
          className="absolute bg-[#eee0d1] border border-[#d6c2ae] rounded-[4px] flex items-center justify-center"
        >
          <div className="w-2.5 h-2.5 rounded-full bg-sky-400 border border-white shadow-2xs" />
        </div>

        {/* Real-Time Player Current Location Pin (Updated via GPU translate3d without CSS transition) */}
        <div
          ref={miniMapPinRef}
          style={{
            left: 0,
            top: 0,
            transform: 'translate3d(70px, 68px, 0px) translate(-50%, -50%)',
            transition: 'none',
            willChange: 'transform',
          }}
          className="absolute z-10 flex items-center justify-center"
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
  const WORLDMAP_RETURN_STATE_KEY = 'oag_worldmap_return_state_v1';
  const loadSavedWorldMapState = () => {
    const mobileInit = isCompactMobileViewport();
    const fallback = {
      pos: { x: 0, z: 3.8, angle: -0.25 },
      orbit: mobileInit
        ? { yaw: 0.0, pitch: 0.56, distance: 7.6 }
        : { yaw: 0.0, pitch: 0.46, distance: 5.2 },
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
          x: Number.isFinite(x) ? Math.max(-47.5, Math.min(47.5, x)) : fallback.pos.x,
          z: Number.isFinite(z) ? Math.max(-41.5, Math.min(41.5, z)) : fallback.pos.z,
          angle: Number.isFinite(angle) ? angle : fallback.pos.angle,
        },
        orbit: {
          yaw: Number.isFinite(yaw) ? yaw : fallback.orbit.yaw,
          pitch: Number.isFinite(pitch) ? Math.max(-0.65, Math.min(1.15, pitch)) : fallback.orbit.pitch,
          distance: Number.isFinite(distance) ? Math.max(2.8, Math.min(11.8, distance)) : fallback.orbit.distance,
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

  // Memoize non-userRoom and non-hidden village artists so the 3D scene only updates when visual layout actually changes
  const villageArtists = useMemo(
    () => artists.filter((a) => !a.isUserRoom && !a.hideFromWorldMap),
    [artists]
  );

  // Stable visual signatures so coins/diamonds/visitorCount updates NEVER rebuild the 900-building 3D scene
  const villageVisualKey = useMemo(
    () =>
      villageArtists
        .map(
          (a) =>
            `${a.id}:${a.name}:${a.nickname || ''}:${a.buildingName}:${a.themeColor}:${a.buildingType}:${a.coordinates.x},${a.coordinates.y}:${a.isGrand ? 1 : 0}:${a.isCafe ? 1 : 0}:${a.isPlaza ? 1 : 0}`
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

  const clampZoom = useCallback((z: number) => Math.max(0.5, Math.min(1.8, Number(z.toFixed(3)))), []);

  const applyZoomToCamera = useCallback(
    (nextZoom: number) => {
      const mobile = isCompactMobileViewport();
      const baseDist = mobile ? 7.6 : 5.2;
      const maxDist = mobile ? 11.8 : 10.4;
      const clamped = clampZoom(nextZoom);
      zoomRef.current = clamped;
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(clamped * 100)}%`;
      }
      if (clamped <= 0.52) {
        wmOrbitRef.current.distance = maxDist;
        wmOrbitRef.current.pitch = 0.78;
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
      const maxDist = isCompactMobileViewport() ? 11.8 : 10.4;
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.2;
      wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, wmOrbitRef.current.distance + e.deltaY * 0.0075));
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

    // Match Three.js r128 (index.html) exact linear color tone & pastel palette
    THREE.ColorManagement.enabled = false;

    // Helper to adjust color saturation (0.9x) and brightness (+10%, matching index.html r128)
    const desaturateHex = (hex: number, satScale = 0.9, lightBoost = 1.10): number => {
      const c = new THREE.Color(hex);
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      c.setHSL(hsl.h, Math.min(1, hsl.s * satScale), Math.min(1, hsl.l * lightBoost));
      return c.getHex();
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x98cef6);
    scene.fog = new THREE.FogExp2(0xcde7fa, 0.0038);

    const w = container.clientWidth || 1200;
    const h = container.clientHeight || 800;
    const aspect = w / h;
    const WORLD_HALF_X = 48.0;
    const WORLD_HALF_Z = 42.0;

    const snapPctOffRoad = (pct: number) => {
      const roadLines = [10, 20, 30, 40, 50, 60, 70, 80, 90];
      const minClear = 1.6;
      let val = Math.min(99, Math.max(1, pct));
      for (const rl of roadLines) {
        if (Math.abs(val - rl) < minClear) {
          val = val < rl ? rl - minClear : rl + minClear;
        }
      }
      return Math.round(Math.min(99, Math.max(1, val)) * 10) / 10;
    };

    const camera = new THREE.PerspectiveCamera(
      computeWorldMapFov(wmOrbitRef.current.distance, aspect),
      aspect,
      0.1,
      320
    );
    cameraRef.current = camera;
    if (zoomLabelRef.current) {
      const baseDist = isCompactMobileViewport() ? 7.6 : 5.2;
      const initPct = Math.max(0.5, Math.min(1.8, baseDist / Math.max(1.2, wmOrbitRef.current.distance)));
      zoomRef.current = Number(initPct.toFixed(3));
      zoomLabelRef.current.textContent = `${Math.round(initPct * 100)}%`;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Bake static village shadows once at initialization (zero per-frame shadow re-render overhead!)
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Storybook Golden-Afternoon Sunlight + Cool Sky Hemisphere Fill (matching painterly sunlit art-village palette)
    const ambientLight = new THREE.AmbientLight(0xfff5e6, 0.48 * Math.PI);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xbce2ff, 0x99bd68, 0.44 * Math.PI);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d0, 0.90 * Math.PI);
    sunLight.position.set(-28, 40, 24);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.015;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 150;
    sunLight.shadow.camera.left = -58;
    sunLight.shadow.camera.right = 58;
    sunLight.shadow.camera.top = 52;
    sunLight.shadow.camera.bottom = -52;
    scene.add(sunLight);

    // Geometry cache for zero redundant geometry allocations across 100 blocks & 900 buildings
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

    // === 1. PAINTERLY SUN-DAPPLED STORYBOOK MEADOW GRASS TEXTURE (with delicate clover & wildflower specks) ===
    const groundCv = document.createElement('canvas');
    groundCv.width = 256;
    groundCv.height = 256;
    const gCtx = groundCv.getContext('2d')!;
    const meadowGrad = gCtx.createLinearGradient(0, 0, 256, 256);
    meadowGrad.addColorStop(0, '#a3ca4b');
    meadowGrad.addColorStop(0.5, '#8db840');
    meadowGrad.addColorStop(1, '#77a435');
    gCtx.fillStyle = meadowGrad;
    gCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 85; i++) {
      const lx = (Math.sin(i * 12.9898) * 0.5 + 0.5) * 256;
      const ly = (Math.cos(i * 78.233) * 0.5 + 0.5) * 256;
      gCtx.fillStyle =
        i % 3 === 0
          ? 'rgba(198, 228, 98, 0.28)'
          : i % 3 === 1
          ? 'rgba(164, 206, 82, 0.22)'
          : 'rgba(84, 134, 44, 0.16)';
      gCtx.beginPath();
      gCtx.ellipse(lx, ly, 18 + (i % 9), 11 + (i % 6), i * 0.5, 0, Math.PI * 2);
      gCtx.fill();
    }
    // Delicate grass tufts & tiny sunlit cream/yellow wildflowers
    for (let i = 0; i < 120; i++) {
      const gx = ((i * 73 + 19) % 256);
      const gy = ((i * 137 + 41) % 256);
      gCtx.fillStyle = i % 2 === 0 ? 'rgba(210, 236, 114, 0.45)' : 'rgba(90, 140, 44, 0.32)';
      gCtx.fillRect(gx, gy, 2, 5);
      gCtx.fillRect(gx + 2, gy + 1, 2, 4);
      if (i % 9 === 0) {
        gCtx.fillStyle = i % 18 === 0 ? '#fffbeb' : '#fef08a';
        gCtx.beginPath();
        gCtx.arc(gx + 3, gy, 1.8, 0, Math.PI * 2);
        gCtx.fill();
      }
    }

    const groundTex = new THREE.CanvasTexture(groundCv);
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(3, 3);

    // === 2. WARM CREAM-ROSE INTERLOCKING COBBLESTONE ROAD PAVER TEXTURE ===
    const cobbleCv = document.createElement('canvas');
    cobbleCv.width = 256;
    cobbleCv.height = 256;
    const cCtx = cobbleCv.getContext('2d')!;
    cCtx.fillStyle = '#c8b3a4'; // Soft warm mortar grout
    cCtx.fillRect(0, 0, 256, 256);
    const cobbleTones = ['#efe1d5', '#e7d6c8', '#f2e6db', '#e2cfc0', '#eadbd0', '#dfd0c2'];
    const brickRows = 8;
    const brickCols = 4;
    const brickH = 256 / brickRows;
    const brickW = 256 / brickCols;
    for (let r = 0; r < brickRows; r++) {
      const xOff = (r % 2) * (brickW * 0.5);
      for (let c = -1; c <= brickCols; c++) {
        const bx = c * brickW + xOff;
        const by = r * brickH;
        const toneIdx = Math.abs((r * 7 + c * 13 + 3) % cobbleTones.length);
        cCtx.fillStyle = cobbleTones[toneIdx];
        cCtx.fillRect(bx + 2, by + 2, brickW - 4, brickH - 4);
        // Subtle sunlit top-left paver highlight & bottom-right bevel
        cCtx.fillStyle = 'rgba(255, 252, 248, 0.35)';
        cCtx.fillRect(bx + 2, by + 2, brickW - 4, 2.5);
        cCtx.fillStyle = 'rgba(130, 102, 86, 0.14)';
        cCtx.fillRect(bx + 2, by + brickH - 4.5, brickW - 4, 2.5);
      }
    }
    const cobbleRoadTex = new THREE.CanvasTexture(cobbleCv);
    cobbleRoadTex.wrapS = THREE.RepeatWrapping;
    cobbleRoadTex.wrapT = THREE.RepeatWrapping;
    cobbleRoadTex.repeat.set(34, 30);

    const cobbleSidewalkTex = new THREE.CanvasTexture(cobbleCv);
    cobbleSidewalkTex.wrapS = THREE.RepeatWrapping;
    cobbleSidewalkTex.wrapT = THREE.RepeatWrapping;
    cobbleSidewalkTex.repeat.set(3, 3);

    const cobbleBridgeTex = new THREE.CanvasTexture(cobbleCv);
    cobbleBridgeTex.wrapS = THREE.RepeatWrapping;
    cobbleBridgeTex.wrapT = THREE.RepeatWrapping;
    cobbleBridgeTex.repeat.set(2, 2);

    // === 3. SPARKLING DEEP-AZURE WATERFRONT CANAL / OCEAN TEXTURE ===
    const waterCv = document.createElement('canvas');
    waterCv.width = 256;
    waterCv.height = 256;
    const wCtx = waterCv.getContext('2d')!;
    const waterGrad = wCtx.createLinearGradient(0, 0, 256, 256);
    waterGrad.addColorStop(0, '#2a77b5');
    waterGrad.addColorStop(0.5, '#3588c7');
    waterGrad.addColorStop(1, '#256da8');
    wCtx.fillStyle = waterGrad;
    wCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 42; i++) {
      const wx = ((i * 59 + 17) % 256);
      const wy = ((i * 97 + 31) % 256);
      wCtx.fillStyle = i % 3 === 0 ? 'rgba(186, 230, 253, 0.28)' : 'rgba(255, 248, 220, 0.18)';
      wCtx.beginPath();
      wCtx.ellipse(wx, wy, 24 + (i % 14), 3.5, 0, 0, Math.PI * 2);
      wCtx.fill();
    }
    const oceanWaterTex = new THREE.CanvasTexture(waterCv);
    oceanWaterTex.wrapS = THREE.RepeatWrapping;
    oceanWaterTex.wrapT = THREE.RepeatWrapping;
    oceanWaterTex.repeat.set(22, 20);

    // Sparkling waterfront ocean surrounding the entire storybook village island
    const oceanPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 290),
      new THREE.MeshStandardMaterial({
        map: oceanWaterTex,
        roughness: 0.24,
        metalness: 0.12,
      })
    );
    oceanPlane.rotation.x = -Math.PI / 2;
    oceanPlane.position.set(0, -0.44, 0);
    oceanPlane.receiveShadow = true;
    scene.add(oceanPlane);

    // Layered stone embankment & coastal cliff rim encircling the village island
    const stoneWallCv = document.createElement('canvas');
    stoneWallCv.width = 256;
    stoneWallCv.height = 128;
    const swCtx = stoneWallCv.getContext('2d')!;
    swCtx.fillStyle = '#9c8673';
    swCtx.fillRect(0, 0, 256, 128);
    for (let r = 0; r < 4; r++) {
      const xo = (r % 2) * 24;
      for (let c = -1; c < 6; c++) {
        swCtx.fillStyle = (r + c) % 2 === 0 ? '#d8c7b6' : '#cbb7a4';
        swCtx.fillRect(c * 48 + xo + 2, r * 32 + 2, 44, 28);
        swCtx.fillStyle = 'rgba(255,250,244,0.28)';
        swCtx.fillRect(c * 48 + xo + 2, r * 32 + 2, 44, 3);
      }
    }
    const stoneWallTex = new THREE.CanvasTexture(stoneWallCv);
    stoneWallTex.wrapS = THREE.RepeatWrapping;
    stoneWallTex.wrapT = THREE.RepeatWrapping;
    stoneWallTex.repeat.set(24, 1);

    const islandWallMat = new THREE.MeshStandardMaterial({ map: stoneWallTex, roughness: 0.85 });
    const islandCopingMat = new THREE.MeshStandardMaterial({ color: 0xf1e6da, roughness: 0.72 });
    const islandCliffMat = new THREE.MeshStandardMaterial({ color: 0x8f7256, roughness: 0.92 });
    const shorelineFoamMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.62 });

    const ISLAND_W = 99.6;
    const ISLAND_D = 87.6;
    // Coastal stone embankment pedestal holding the village island above the azure water
    const islandCliffBase = new THREE.Mesh(getBoxGeo(ISLAND_W + 1.4, 0.36, ISLAND_D + 1.4), islandCliffMat);
    islandCliffBase.position.set(0, -0.34, 0);
    scene.add(islandCliffBase);

    const islandEmbankment = new THREE.Mesh(getBoxGeo(ISLAND_W, 0.44, ISLAND_D), islandWallMat);
    islandEmbankment.position.set(0, -0.215, 0);
    islandEmbankment.receiveShadow = true;
    scene.add(islandEmbankment);

    // Subtle shimmering white shoreline water foam ringing the stone island
    const foamN = new THREE.Mesh(getBoxGeo(ISLAND_W + 2.8, 0.02, 0.55), shorelineFoamMat);
    foamN.position.set(0, -0.41, -(ISLAND_D * 0.5 + 0.9));
    scene.add(foamN);
    const foamS = new THREE.Mesh(getBoxGeo(ISLAND_W + 2.8, 0.02, 0.55), shorelineFoamMat);
    foamS.position.set(0, -0.41, ISLAND_D * 0.5 + 0.9);
    scene.add(foamS);
    const foamW = new THREE.Mesh(getBoxGeo(0.55, 0.02, ISLAND_D + 2.8), shorelineFoamMat);
    foamW.position.set(-(ISLAND_W * 0.5 + 0.9), -0.41, 0);
    scene.add(foamW);
    const foamE = new THREE.Mesh(getBoxGeo(0.55, 0.02, ISLAND_D + 2.8), shorelineFoamMat);
    foamE.position.set(ISLAND_W * 0.5 + 0.9, -0.41, 0);
    scene.add(foamE);

    // Crisp cream-stone coping parapet strips framing the 4 waterfront edges (with openings at the 4 bridges)
    const addCopingRail = (bw: number, bd: number, bx: number, bz: number) => {
      const rail = new THREE.Mesh(getBoxGeo(bw, 0.14, bd), islandCopingMat);
      rail.position.set(bx, 0.075, bz);
      rail.receiveShadow = true;
      scene.add(rail);
    };
    const bridgeGapHalf = 2.6;
    const halfRailX = (ISLAND_W * 0.5 - bridgeGapHalf) * 0.5;
    const halfRailZ = (ISLAND_D * 0.5 - bridgeGapHalf) * 0.5;
    [-1, 1].forEach((sideZ) => {
      addCopingRail(ISLAND_W * 0.5 - bridgeGapHalf, 0.42, -(bridgeGapHalf + halfRailX), sideZ * (ISLAND_D * 0.5 - 0.21));
      addCopingRail(ISLAND_W * 0.5 - bridgeGapHalf, 0.42, bridgeGapHalf + halfRailX, sideZ * (ISLAND_D * 0.5 - 0.21));
    });
    [-1, 1].forEach((sideX) => {
      addCopingRail(0.42, ISLAND_D * 0.5 - bridgeGapHalf, sideX * (ISLAND_W * 0.5 - 0.21), -(bridgeGapHalf + halfRailZ));
      addCopingRail(0.42, ISLAND_D * 0.5 - bridgeGapHalf, sideX * (ISLAND_W * 0.5 - 0.21), bridgeGapHalf + halfRailZ);
    });

    // Animated sunlit water sparkle ripples around the waterfront perimeter
    const waveMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72 });
    const waveGeo = getBoxGeo(1.6, 0.02, 0.16);
    const riverWaves: Array<{ mesh: THREE.Mesh; baseX: number }> = [];
    const perimeterWaveSpots: Array<[number, number, number]> = [
      [-55, -24, 0.1], [-56, 4, -0.05], [-54, 28, 0.08],
      [55, -26, -0.1], [56, 2, 0.06], [54, 26, -0.08],
      [-26, -49, 0.04], [18, -48, -0.05], [-22, 49, -0.06], [24, 48, 0.05],
    ];
    perimeterWaveSpots.forEach(([wx, wz, ry]) => {
      const wave = new THREE.Mesh(waveGeo, waveMat);
      wave.position.set(wx, -0.40, wz);
      wave.rotation.y = ry;
      scene.add(wave);
      riverWaves.push({ mesh: wave, baseX: wx });
    });

    const toRawWorldX = (xPct: number) => ((xPct - 50) / 50) * WORLD_HALF_X;
    const toRawWorldZ = (yPct: number) => ((yPct - 50) / 50) * WORLD_HALF_Z;
    const toWorldX = (xPct: number) => toRawWorldX(snapPctOffRoad(xPct));
    const toWorldZ = (yPct: number) => toRawWorldZ(snapPctOffRoad(yPct));

    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.85 });
    const animatedCrowns: THREE.Group[] = [];
    const outerTrees: [number, number, number, number][] = [];

    // Awning Texture for 3D Cottages (20% Reduced Saturation)
    const awnCv = document.createElement('canvas');
    awnCv.width = 128;
    awnCv.height = 32;
    const aCtx = awnCv.getContext('2d')!;
    for (let s = 0; s < 8; s++) {
      aCtx.fillStyle = s % 2 === 0 ? '#f7eee0' : '#d69736';
      aCtx.fillRect(s * 16, 0, 16, 32);
    }
    const awningTex = new THREE.CanvasTexture(awnCv);
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72 });

    // Shared Cottage Materials (+10% Brightness & Saturation for Warm, Balanced Village Tone)
    const wallCreamMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xf5d7b3, 0.9), roughness: 0.8 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xeedec8, 0.9), roughness: 0.5 });
    const marbleColumnMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xfaf0e1, 0.9), roughness: 0.4 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xdcc5aa, 0.9), roughness: 0.55 });
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: desaturateHex(0xe0f2fe, 0.9),
      emissive: desaturateHex(0xbae6fd, 0.9),
      emissiveIntensity: 0.26,
      roughness: 0.28,
    });
    const doorBlueMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0x1d4ed8, 0.9), roughness: 0.55 });
    const mahoganyMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0x5c2006, 0.9), roughness: 0.5 });
    const redCarpetMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xb91c1c, 0.9), roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xc2b29f, 0.9), roughness: 0.82 });
    const goldMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xf59e0b, 0.9), metalness: 0.7, roughness: 0.3 });
    const potClayMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0xd9480f, 0.9), roughness: 0.75 });
    const potGreenMat = new THREE.MeshStandardMaterial({ color: desaturateHex(0x15803d, 0.9), roughness: 0.72 });

    // Solid Triangular-Prism Gable Geometry Cache & Seamless Gable Roof Builder (Eliminates all roof-to-wall gaps!)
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
      // 1. Eaves cornice trim right at the top of the walls (seals horizontal seam)
      const eavesTrim = new THREE.Mesh(getBoxGeo(bw + 0.08, 0.055, bd + 0.08), eavesTrimMat);
      eavesTrim.position.set(0, bh, zCenter);
      parent.add(eavesTrim);

      // 2. Solid extruded triangular gable wall from y = bh - 0.02 up to y = bh + roofRise (100% solid, zero gap)
      const gablePrism = new THREE.Mesh(getSolidGableGeo(bw, roofRise + 0.02, bd), gableWallMat);
      gablePrism.position.set(0, bh - 0.02, zCenter);
      gablePrism.castShadow = true;
      gablePrism.receiveShadow = true;
      parent.add(gablePrism);

      // 3. Flush sloped roof slabs + 3D layered tile/slate shingle courses (기와/슬레이트 지붕 입체 단)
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

        // 3D stepped slate/tile courses along the roof slope
        for (let row = 0; row < 3; row++) {
          const frac = 0.24 + row * 0.28;
          const tileX = side * (halfSpan * frac);
          const tileY = bh + roofRise * (1 - frac) + 0.052;
          const tileCourse = new THREE.Mesh(getBoxGeo(0.14, 0.026, bd + 0.155), roofSlopeMat);
          tileCourse.position.set(tileX, tileY, zCenter);
          tileCourse.rotation.z = side * -slopeAngle;
          parent.add(tileCourse);
        }
      });

      // 4. 3D Sculpted Ridge Beam & Ridge Cap Tiles (용마루 기와)
      const ridge = new THREE.Mesh(getBoxGeo(0.14, 0.08, bd + 0.18), ridgeCapMat);
      ridge.position.set(0, bh + roofRise + 0.022, zCenter);
      parent.add(ridge);
    };

    // Shared 3D Signboard & Chimney Materials (입체 간판 & 굴뚝 머티리얼)
    const signBracketIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.35 });
    const signWoodFrameMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1a, roughness: 0.68 });
    const signCreamBoardMat = new THREE.MeshStandardMaterial({ color: 0xfff8e7, roughness: 0.52 });
    const chimneyBrickMat = new THREE.MeshStandardMaterial({ color: 0xa84a32, roughness: 0.82 });

    // Helper: Add 3D Projecting Hanging Signboard + Front Lintel Sign Plaque (입체 간판)
    const add3DBuildingSignboard = (
      parent: THREE.Object3D,
      frontZ: number,
      lintelY: number,
      sideX: number,
      accentMat: THREE.Material,
      includeChimney = false,
      roofBaseY = 0.74
    ) => {
      // 1) Front Facade 3D Framed Lintel Signboard Plaque (정면 입체 현판 간판)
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

      // 2) Side Projecting 3D Hanging Signboard on Wrought-Iron Bracket (돌출 입체 걸이 간판)
      const bracketArm = new THREE.Mesh(getBoxGeo(0.24, 0.024, 0.024), signBracketIronMat);
      bracketArm.position.set(sideX + 0.11, lintelY - 0.04, frontZ - 0.05);
      parent.add(bracketArm);

      const bracketScroll = new THREE.Mesh(getBoxGeo(0.14, 0.018, 0.018), signBracketIronMat);
      bracketScroll.position.set(sideX + 0.07, lintelY - 0.10, frontZ - 0.05);
      bracketScroll.rotation.z = 0.62;
      parent.add(bracketScroll);

      const hangBoardFrame = new THREE.Mesh(getBoxGeo(0.17, 0.13, 0.036), signWoodFrameMat);
      hangBoardFrame.position.set(sideX + 0.14, lintelY - 0.13, frontZ - 0.05);
      hangBoardFrame.castShadow = true;
      parent.add(hangBoardFrame);

      const hangBoardFace = new THREE.Mesh(getBoxGeo(0.135, 0.095, 0.044), signCreamBoardMat);
      hangBoardFace.position.set(sideX + 0.14, lintelY - 0.13, frontZ - 0.05);
      parent.add(hangBoardFace);

      const hangBoardDot = new THREE.Mesh(getBoxGeo(0.065, 0.045, 0.05), accentMat);
      hangBoardDot.position.set(sideX + 0.14, lintelY - 0.13, frontZ - 0.05);
      parent.add(hangBoardDot);

      // 3) Optional 3D Cozy Brick Chimney Stack on Roof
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

    // Pre-compute all 3x3 building lot slots across the 10x10 districts (excluding the 4 merged center Plaza districts)
    const blockColsPct: [number, number][] = [];
    const blockRowsPct: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const minP = i === 0 ? 0.9 : i * 10 + 0.9;
      const maxP = i === 9 ? 99.1 : (i + 1) * 10 - 0.9;
      blockColsPct.push([minP, maxP]);
      blockRowsPct.push([minP, maxP]);
    }

    const isCenterPlazaCell = (ci: number, ri: number) => (ci === 4 || ci === 5) && (ri === 4 || ri === 5);

    interface BuildingLotSlot {
      wx: number;
      wz: number;
      occupied: boolean;
      seed: number;
    }
    const allBuildingLotSlots: BuildingLotSlot[] = [];
    let slotSeedCounter = 0;
    blockColsPct.forEach(([xMinP, xMaxP], ci) => {
      const xSlots = [
        xMinP + (xMaxP - xMinP) * 0.19,
        (xMinP + xMaxP) * 0.5,
        xMinP + (xMaxP - xMinP) * 0.81,
      ];
      blockRowsPct.forEach(([yMinP, yMaxP], ri) => {
        if (isCenterPlazaCell(ci, ri)) return;
        const ySlots = [
          yMinP + (yMaxP - yMinP) * 0.19,
          (yMinP + yMaxP) * 0.5,
          yMinP + (yMaxP - yMinP) * 0.81,
        ];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            slotSeedCounter++;
            allBuildingLotSlots.push({
              wx: toRawWorldX(xSlots[c]),
              wz: toRawWorldZ(ySlots[r]),
              occupied: false,
              seed: slotSeedCounter,
            });
          }
        }
      });
    });

    const VERBLE_STUDIO_LOT_SEED = 324; // 미니맵 좌표 (38, 58) 인근 VerbleStudio 슬롯
    const VERDITER_BLUE_LOT_SEED = 396; // 미니맵 좌표 (47~48, 38) 인근 슬롯 (47.54, 37.54)

    const claimNearestLotSlot = (targetX: number, targetZ: number): { wx: number; wz: number; seed: number } => {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < allBuildingLotSlots.length; i++) {
        if (allBuildingLotSlots[i].occupied) continue;
        const d = Math.hypot(allBuildingLotSlots[i].wx - targetX, allBuildingLotSlots[i].wz - targetZ);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        allBuildingLotSlots[bestIdx].occupied = true;
        return {
          wx: allBuildingLotSlots[bestIdx].wx,
          wz: allBuildingLotSlots[bestIdx].wz,
          seed: allBuildingLotSlots[bestIdx].seed,
        };
      }
      return { wx: targetX, wz: targetZ, seed: -1 };
    };

    // 12 Roof Colors with Procedural Slate/Tile Shingle Roof Texture (전체 채도 20% 감소 반영)
    const roofColorHexPool = [
      0xc73e3e, // 빨강
      0x2563eb, // 파랑
      0x288f4e, // 초록
      0xeab308, // 노랑
      0x78350f, // 갈색
      0x64748b, // 회색
      0x1e3a8a, // 남색
      0x7738ad, // 보라
      0xea580c, // 주황
      0x38bdf8, // 하늘색
      0x84cc16, // 연두색
      0x18181b, // 검은색
    ].map((hex) => desaturateHex(hex, 0.9));
    const createSlateTileRoofMaterial = (hex: number): THREE.MeshStandardMaterial => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 128;
      const ctx = cv.getContext('2d')!;
      const baseColor = new THREE.Color(hex);
      ctx.fillStyle = `#${baseColor.getHexString()}`;
      ctx.fillRect(0, 0, 128, 128);

      // Horizontal overlapping slate/tile shingle rows & vertical tile joints (기와/슬레이트 지붕 패턴)
      for (let row = 0; row < 8; row++) {
        const y = row * 16;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.fillRect(0, y + 13, 128, 3);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(0, y, 128, 2);
        const offset = (row % 2) * 16;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        for (let col = 0; col < 128; col += 32) {
          ctx.fillRect((col + offset) % 128, y, 2, 14);
        }
      }

      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58 });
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
      let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h = h ^ (h >>> 16);
      const idx = Math.abs(h) % roofPaletteMats.length;
      return roofPaletteMats[idx];
    };

    let isSceneDisposed = false;
    const customGlbBuildings: Array<{ wx: number; wz: number }> = [];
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
            const VERDITER_SCALE = 0.218;
            modelRoot.scale.setScalar(VERDITER_SCALE);
            modelRoot.position.set(0, 0, 0);
            modelRoot.traverse((child) => {
              const m = child as THREE.Mesh;
              if (m.isMesh) {
                const mats = Array.isArray(m.material) ? m.material : [m.material];
                let hasTransparentMat = false;
                mats.forEach((mat) => {
                  if (!mat) return;
                  if (mat.transparent) hasTransparentMat = true;
                  const stdMat = mat as THREE.MeshStandardMaterial;
                  if (stdMat.map) {
                    stdMat.map.colorSpace = THREE.NoColorSpace;
                    stdMat.map.needsUpdate = true;
                  }
                });
                m.castShadow = !hasTransparentMat;
                m.receiveShadow = true;
              }
            });
            verditerTemplateRoot = modelRoot;
            resolve(modelRoot);
          },
          undefined,
          (err) => {
            console.warn('[WorldMap] Failed to load VerditerBlue.glb:', err);
            resolve(null);
          }
        );
      });
      return verditerTemplatePromise;
    };

    const attachVerditerBlueBuilding = (
      targetGroup: THREE.Group,
      artist: Artist | undefined,
      wx: number,
      wz: number,
      roofH: number
    ) => {
      const hitboxGeo = new THREE.BoxGeometry(1.44, 1.1, 1.44);
      const hitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hitboxMesh = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitboxMesh.position.set(0, 0.55, 0);
      targetGroup.add(hitboxMesh);
      targetGroup.updateMatrixWorld(true);
      if (artist) {
        registerClickableMesh(hitboxMesh, artist, wx, wz, roofH);
      }

      getVerditerBlueTemplate().then((template) => {
        if (isSceneDisposed || !template) return;
        const modelClone = template.clone(true);
        targetGroup.add(modelClone);
        targetGroup.updateMatrixWorld(true);
        modelClone.traverse((child) => {
          child.matrixAutoUpdate = false;
          const m = child as THREE.Mesh;
          if (m.isMesh && artist) {
            registerClickableMesh(m, artist, wx, wz, roofH);
          }
        });

        const hbIdx = clickableMeshesRef.current.indexOf(hitboxMesh);
        if (hbIdx >= 0) clickableMeshesRef.current.splice(hbIdx, 1);
        targetGroup.remove(hitboxMesh);
        hitboxGeo.dispose();
        hitboxMat.dispose();

        renderer.shadowMap.needsUpdate = true;
      });
    };

    const attachVerbleStudioBuilding = (wx: number, wz: number, linkedArtist: Artist | undefined) => {
      const verbleGroup = new THREE.Group();
      verbleGroup.position.set(wx, 0.1, wz);
      scene.add(verbleGroup);
      customGlbBuildings.push({ wx, wz });
      if (linkedArtist) {
        cottageEntries.push({ group: verbleGroup, artist: linkedArtist, isCustomGlb: true });
      }

      const roofH = 1.78;
      if (linkedArtist && !linkedArtist.isPlaza && !linkedArtist.isCafe && !linkedArtist.isUserRoom) {
        addArtistRoofNameTag(linkedArtist.nickname || linkedArtist.name, wx, wz, 2.04, linkedArtist.id);
      }
      const hitboxGeo = new THREE.BoxGeometry(1.44, 1.62, 1.44);
      const hitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hitboxMesh = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitboxMesh.position.set(0, 0.81, 0);
      verbleGroup.add(hitboxMesh);
      verbleGroup.updateMatrixWorld(true);
      if (linkedArtist) {
        registerClickableMesh(hitboxMesh, linkedArtist, wx, wz, roofH);
      }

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
                mats.some((mat) => mat && mat.name === 'Studio floor');
              if (isStudioFloor) {
                nodesToRemove.push(m);
                return;
              }
              let hasTransparentMat = false;
              mats.forEach((mat) => {
                if (!mat) return;
                if (mat.transparent) hasTransparentMat = true;
                const stdMat = mat as THREE.MeshStandardMaterial;
                if (stdMat.map) {
                  stdMat.map.colorSpace = THREE.NoColorSpace;
                  stdMat.map.needsUpdate = true;
                }
              });
              m.castShadow = !hasTransparentMat;
              m.receiveShadow = true;
            }
          });
          nodesToRemove.forEach((node) => {
            node.parent?.remove(node);
            disposeObject3D(node);
          });

          const VERBLE_SCALE = 0.218; // Raw 6.58 x 7.39 x 6.58 -> ~1.43 x 1.61 x 1.43
          modelRoot.scale.setScalar(VERBLE_SCALE);
          modelRoot.position.set(0, 0, 0);

          verbleGroup.add(modelRoot);
          verbleGroup.updateMatrixWorld(true);
          modelRoot.traverse((child) => {
            child.matrixAutoUpdate = false;
            const m = child as THREE.Mesh;
            if (m.isMesh && linkedArtist) {
              registerClickableMesh(m, linkedArtist, wx, wz, roofH);
            }
          });

          const hbIdx = clickableMeshesRef.current.indexOf(hitboxMesh);
          if (hbIdx >= 0) clickableMeshesRef.current.splice(hbIdx, 1);
          verbleGroup.remove(hitboxMesh);
          hitboxGeo.dispose();
          hitboxMat.dispose();

          renderer.shadowMap.needsUpdate = true;
        },
        undefined,
        (err) => {
          console.warn('[WorldMap] Failed to load ARTPop_VerbleStudio.glb:', err);
        }
      );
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
      tex.colorSpace = THREE.NoColorSpace;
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

    const addArtistRoofNameTag = (artistName: string, wx: number, wz: number, yPos = 1.48, artistId = '') => {
      const label = (artistName || '').trim();
      if (!label) return;
      const mat = getArtistRoofTagMaterial(label);
      if (!mat) return;
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(wx, yPos, wz);
      sprite.scale.set(1.26, 0.315, 1);
      sprite.renderOrder = 20;
      sprite.visible = true;
      scene.add(sprite);
      sprite.updateMatrix();
      sprite.updateMatrixWorld(true);
      roofNameTagEntries.push({ sprite, wx, wz, artistId });
    };

    let artistCottageSeed = 0;
    const build3DCottage = (artist: Artist) => {
      // The Central Plaza (artist.isPlaza) is represented by the merged central square & fountain at (0,0)
      if (artist.isPlaza) return;
      artistCottageSeed++;

      const cottage = new THREE.Group();
      const desiredX = toWorldX(artist.coordinates.x);
      const desiredZ = toWorldZ(artist.coordinates.y);
      const { wx, wz, seed: claimedSeed } = claimNearestLotSlot(desiredX, desiredZ);

      // 좌표 (47~48, 38) 위치(슬롯 396)에 작가가 배치된 경우 VerditerBlue.glb 건물로 표시
      if (!artist.isCafe && !artist.isPlaza && claimedSeed === VERDITER_BLUE_LOT_SEED) {
        cottage.position.set(wx, 0.1, wz);
        scene.add(cottage);
        cottageEntries.push({ group: cottage, artist, isCustomGlb: true });
        customGlbBuildings.push({ wx, wz });
        if (!artist.isUserRoom) {
          addArtistRoofNameTag(artist.nickname || artist.name, wx, wz, 1.54, artist.id);
        }
        attachVerditerBlueBuilding(cottage, artist, wx, wz, 1.26);
        return;
      }
      // VerbleStudio 위치(슬롯 324)에 작가가 배치된 경우 ARTPop_VerbleStudio.glb 건물로 표시
      if (!artist.isCafe && !artist.isPlaza && claimedSeed === VERBLE_STUDIO_LOT_SEED) {
        attachVerbleStudioBuilding(wx, wz, artist);
        return;
      }
      const explicitRoofIdx = artist.themeColor
        ? ROOF_COLOR_ENUM_INDEX[String(artist.themeColor).trim().toLowerCase()]
        : undefined;
      const roofMat =
        explicitRoofIdx !== undefined
          ? roofPaletteMats[explicitRoofIdx]
          : pickIrregularRoofMat(wx, wz, artistCottageSeed * 29 + 7);

      if (artist.isGrand) {
        // 1-Story Classical Art Gallery (1층 구조, 기와/슬레이트 지붕 + 입체 간판)
        const terrace = new THREE.Mesh(getBoxGeo(1.44, 0.1, 1.2), marbleMat);
        terrace.position.set(0, 0.05, 0.03);
        cottage.add(terrace);

        const goldTrim = new THREE.Mesh(getBoxGeo(1.48, 0.03, 1.24), goldMat);
        goldTrim.position.set(0, 0.1, 0.03);
        cottage.add(goldTrim);

        const stepLow = new THREE.Mesh(getBoxGeo(0.58, 0.045, 0.22), marbleMat);
        stepLow.position.set(0, 0.022, 0.66);
        cottage.add(stepLow);
        const carpet = new THREE.Mesh(getBoxGeo(0.28, 0.02, 0.34), redCarpetMat);
        carpet.position.set(0, 0.065, 0.62);
        carpet.rotation.x = 0.14;
        cottage.add(carpet);

        const body = new THREE.Mesh(getBoxGeo(1.26, 0.76, 0.96), wallCreamMat);
        body.position.set(0, 0.48, -0.02);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        [-0.59, 0.59].forEach((px) => {
          [-0.45, 0.41].forEach((pz) => {
            const pilaster = new THREE.Mesh(getBoxGeo(0.09, 0.76, 0.09), pilasterMat);
            pilaster.position.set(px, 0.48, pz);
            cottage.add(pilaster);
          });
        });

        [-0.25, 0.25].forEach((cx) => {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.055, 0.68, 10), marbleColumnMat);
          col.position.set(cx, 0.46, 0.55);
          cottage.add(col);
          const colBase = new THREE.Mesh(getBoxGeo(0.13, 0.045, 0.13), marbleMat);
          colBase.position.set(cx, 0.12, 0.55);
          cottage.add(colBase);
        });
        const porticoBeam = new THREE.Mesh(getBoxGeo(0.68, 0.06, 0.24), marbleMat);
        porticoBeam.position.set(0, 0.83, 0.53);
        cottage.add(porticoBeam);

        const doubleDoor = new THREE.Mesh(getBoxGeo(0.32, 0.52, 0.05), mahoganyMat);
        doubleDoor.position.set(0, 0.36, 0.46);
        cottage.add(doubleDoor);

        [-0.42, 0.42].forEach((wx) => {
          const w1Frame = new THREE.Mesh(getBoxGeo(0.24, 0.32, 0.05), goldMat);
          w1Frame.position.set(wx, 0.46, 0.46);
          cottage.add(w1Frame);
          const w1Pane = new THREE.Mesh(getBoxGeo(0.18, 0.25, 0.06), winGlowMat);
          w1Pane.position.set(wx, 0.46, 0.465);
          cottage.add(w1Pane);
        });

        addSeamlessGableRoof(cottage, 1.26, 0.86, 0.96, -0.02, 0.38, wallCreamMat, roofMat, goldMat, goldMat);
        add3DBuildingSignboard(cottage, 0.64, 0.91, 0.63, goldMat, true, 0.86);

        cottage.scale.setScalar(0.88);
      } else if (artist.isCafe) {
        const cafeDeckMat = new THREE.MeshStandardMaterial({ color: 0x854d1e, roughness: 0.75 });
        const cafeWainscotMat = new THREE.MeshStandardMaterial({ color: 0x542c12, roughness: 0.7 });
        const cafeAwningGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.62 });
        const cafeCupMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.3 });
        const cafeCoffeeMat = new THREE.MeshStandardMaterial({ color: 0x3b1d0a, roughness: 0.25 });

        const deck = new THREE.Mesh(getBoxGeo(1.48, 0.09, 1.32), cafeDeckMat);
        deck.position.set(0, 0.045, 0.12);
        cottage.add(deck);

        const body = new THREE.Mesh(getBoxGeo(1.28, 0.76, 0.96), wallCreamMat);
        body.position.set(0, 0.47, -0.04);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        const wainscot = new THREE.Mesh(getBoxGeo(1.3, 0.26, 0.98), cafeWainscotMat);
        wainscot.position.set(0, 0.22, -0.04);
        cottage.add(wainscot);

        const roofBase = new THREE.Mesh(getBoxGeo(1.42, 0.14, 1.1), roofMat);
        roofBase.position.set(0, 0.91, -0.04);
        roofBase.castShadow = true;
        cottage.add(roofBase);
        const signboard = new THREE.Mesh(getBoxGeo(0.96, 0.16, 0.09), cafeWainscotMat);
        signboard.position.set(0, 1.05, 0.4);
        cottage.add(signboard);
        const signInnerBoard = new THREE.Mesh(getBoxGeo(0.88, 0.11, 0.10), signCreamBoardMat);
        signInnerBoard.position.set(0, 1.05, 0.405);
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

        const awningFrame = new THREE.Mesh(getBoxGeo(1.3, 0.05, 0.38), awningMat);
        awningFrame.position.set(0, 0.72, 0.56);
        awningFrame.rotation.x = 0.34;
        cottage.add(awningFrame);
        for (let s = 0; s < 7; s++) {
          if (s % 2 === 0) {
            const stripe = new THREE.Mesh(getBoxGeo(0.17, 0.058, 0.39), cafeAwningGreenMat);
            stripe.position.set((s - 3) * 0.18, 0.72, 0.56);
            stripe.rotation.x = 0.34;
            cottage.add(stripe);
          }
        }

        const winFrame = new THREE.Mesh(getBoxGeo(0.62, 0.38, 0.05), darkWoodMat);
        winFrame.position.set(-0.22, 0.46, 0.44);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(getBoxGeo(0.54, 0.3, 0.06), winGlowMat);
        winPane.position.set(-0.22, 0.46, 0.445);
        cottage.add(winPane);

        const cafeDoor = new THREE.Mesh(getBoxGeo(0.3, 0.5, 0.05), cafeWainscotMat);
        cafeDoor.position.set(0.34, 0.34, 0.44);
        cottage.add(cafeDoor);

        cottage.scale.setScalar(0.88);
      } else {
        const body = new THREE.Mesh(getBoxGeo(1.16, 0.74, 0.96), wallCreamMat);
        body.position.set(0, 0.37, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        // Seamless Gable Slate/Tile Roof + 3D Projecting Signboard & Brick Chimney
        addSeamlessGableRoof(cottage, 1.16, 0.74, 0.96, 0, 0.38, wallCreamMat, roofMat, roofMat, pilasterMat);
        add3DBuildingSignboard(cottage, 0.49, 0.80, 0.58, roofMat, true, 0.74);

        const awning = new THREE.Mesh(getBoxGeo(1.06, 0.055, 0.32), awningMat);
        awning.position.set(0, 0.66, 0.56);
        awning.rotation.x = 0.35;
        cottage.add(awning);

        const winFrame = new THREE.Mesh(getBoxGeo(0.34, 0.3, 0.05), darkWoodMat);
        winFrame.position.set(-0.26, 0.41, 0.48);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(getBoxGeo(0.27, 0.24, 0.06), winGlowMat);
        winPane.position.set(-0.26, 0.41, 0.485);
        cottage.add(winPane);

        // Window Flower Box under cottage window
        const flowerBox = new THREE.Mesh(getBoxGeo(0.36, 0.07, 0.09), signWoodFrameMat);
        flowerBox.position.set(-0.26, 0.24, 0.52);
        cottage.add(flowerBox);
        const flowerHedge = new THREE.Mesh(getBoxGeo(0.32, 0.06, 0.07), potGreenMat);
        flowerHedge.position.set(-0.26, 0.29, 0.52);
        cottage.add(flowerHedge);

        const door = new THREE.Mesh(getBoxGeo(0.28, 0.46, 0.05), doorBlueMat);
        door.position.set(0.16, 0.24, 0.48);
        cottage.add(door);
        const step = new THREE.Mesh(getBoxGeo(0.4, 0.05, 0.22), stoneMat);
        step.position.set(0.16, 0.025, 0.58);
        cottage.add(step);

        [-0.44, 0.44].forEach((px) => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.13, 8), potClayMat);
          pot.position.set(px, 0.065, 0.56);
          cottage.add(pot);
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), potGreenMat);
          bush.position.set(px, 0.17, 0.56);
          cottage.add(bush);
        });

        cottage.scale.setScalar(0.86);
      }

      // Position artist building on its claimed non-overlapping 3x3 lot slot
      cottage.position.set(wx, 0.1, wz);
      scene.add(cottage);
      cottageEntries.push({ group: cottage, artist });

      const roofH = artist.isGrand ? 1.26 : 1.18;
      if (!artist.isPlaza && !artist.isCafe && !artist.isUserRoom) {
        addArtistRoofNameTag(artist.nickname || artist.name, wx, wz, artist.isGrand ? 1.54 : 1.48, artist.id);
      }
      // Register main bounding meshes for fast raycasting & freeze static matrices
      cottage.updateMatrixWorld(true);
      cottage.traverse((child) => {
        child.matrixAutoUpdate = false;
        const m = child as THREE.Mesh;
        if (m.isMesh) {
          registerClickableMesh(m, artist, wx, wz, roofH);
        }
      });
    };

    villageArtists.forEach(build3DCottage);

    // === STORYBOOK WARM COBBLESTONE ROADWAYS, IVORY LIMESTONE CURBS & SUNLIT MEADOW LAWNS ===
    const unifiedCobbleRoadMat = new THREE.MeshStandardMaterial({
      map: cobbleRoadTex,
      roughness: 0.88,
    });
    const cityRoadPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(ISLAND_W - 0.3, ISLAND_D - 0.3),
      unifiedCobbleRoadMat
    );
    cityRoadPlane.rotation.x = -Math.PI / 2;
    cityRoadPlane.position.set(0, 0.006, 0);
    cityRoadPlane.receiveShadow = true;
    scene.add(cityRoadPlane);

    // Warm ivory-cream stone curbs & vibrant sunlit meadow lawn materials (matching storybook art-village aesthetic)
    const wmCurbMat = new THREE.MeshStandardMaterial({ color: 0xeee2d6, roughness: 0.78 });
    const wmSidewalkMat = new THREE.MeshStandardMaterial({
      map: cobbleSidewalkTex,
      color: 0xf7eee6,
      roughness: 0.86,
    });
    const wmLawnMat = new THREE.MeshStandardMaterial({ map: groundTex, color: 0xb4d858, roughness: 0.88 });
    const wmLawnLightMat = new THREE.MeshStandardMaterial({ map: groundTex, color: 0xc2e266, roughness: 0.88 });

    const addCachedOutlinedBox = (
      parent: THREE.Object3D,
      bw: number,
      bh: number,
      bd: number,
      bx: number,
      by: number,
      bz: number,
      mat: THREE.Material,
      castShadow = false,
      receiveShadow = false
    ) => {
      const m = new THREE.Mesh(getBoxGeo(bw, bh, bd), mat);
      m.position.set(bx, by, bz);
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      parent.add(m);
      return m;
    };

    // Build the 96 surrounding districts: Warm Cobblestone Apron + Pale Ivory Limestone Curbs + Sunlit Meadow Grass
    blockColsPct.forEach(([xMinP, xMaxP], ci) => {
      const wx1 = toRawWorldX(xMinP);
      const wx2 = toRawWorldX(xMaxP);
      const bw = wx2 - wx1;
      const bcx = (wx1 + wx2) * 0.5;
      blockRowsPct.forEach(([yMinP, yMaxP], ri) => {
        if (isCenterPlazaCell(ci, ri)) return;
        const wz1 = toRawWorldZ(yMinP);
        const wz2 = toRawWorldZ(yMaxP);
        const bd = wz2 - wz1;
        const bcz = (wz1 + wz2) * 0.5;

        const sidewalkMesh = new THREE.Mesh(getBoxGeo(bw, 0.08, bd), wmSidewalkMat);
        sidewalkMesh.position.set(bcx, 0.04, bcz);
        sidewalkMesh.receiveShadow = true;
        scene.add(sidewalkMesh);

        const curbMesh = new THREE.Mesh(
          getBoxGeo(Math.max(0.68, bw - 0.32), 0.096, Math.max(0.68, bd - 0.32)),
          wmCurbMat
        );
        curbMesh.position.set(bcx, 0.048, bcz);
        curbMesh.receiveShadow = true;
        scene.add(curbMesh);

        const lawnMesh = new THREE.Mesh(
          getBoxGeo(Math.max(0.6, bw - 0.48), 0.032, Math.max(0.6, bd - 0.48)),
          (ci + ri) % 2 === 0 ? wmLawnMat : wmLawnLightMat
        );
        lawnMesh.position.set(bcx, 0.096, bcz);
        lawnMesh.receiveShadow = true;
        scene.add(lawnMesh);
      });
    });

    // === MERGED CENTRAL PLAZA (따뜻한 크림 사암 바닥 + 원형 석재 링 + 4개 정원 잔디 화단) ===
    const plazaWX1 = toRawWorldX(40.9);
    const plazaWX2 = toRawWorldX(59.1);
    const plazaWZ1 = toRawWorldZ(40.9);
    const plazaWZ2 = toRawWorldZ(59.1);
    const plazaW = plazaWX2 - plazaWX1;
    const plazaD = plazaWZ2 - plazaWZ1;

    // Procedural Warm Sandstone Central Plaza Texture with Concentric Rings & Compass Rosette
    const plazaCv = document.createElement('canvas');
    plazaCv.width = 512;
    plazaCv.height = 512;
    const pCtx = plazaCv.getContext('2d')!;
    pCtx.fillStyle = '#d4c0b0';
    pCtx.fillRect(0, 0, 512, 512);
    const pTones = ['#f0e3d7', '#e8d9cb', '#f4eae0', '#e3d2c3'];
    for (let r = 0; r < 16; r++) {
      const xo = (r % 2) * 16;
      for (let c = -1; c < 17; c++) {
        pCtx.fillStyle = pTones[Math.abs((r * 5 + c * 11) % pTones.length)];
        pCtx.fillRect(c * 32 + xo + 1.5, r * 32 + 1.5, 29, 29);
      }
    }
    // Concentric pale limestone rings around the central fountain
    [118, 168, 212].forEach((rad, idx) => {
      pCtx.strokeStyle = idx === 1 ? '#f8f1ea' : '#cbb6a4';
      pCtx.lineWidth = idx === 1 ? 10 : 4;
      pCtx.beginPath();
      pCtx.arc(256, 256, rad, 0, Math.PI * 2);
      pCtx.stroke();
    });
    // Subtle cardinal walkway ribbons radiating N/S/E/W
    pCtx.fillStyle = 'rgba(248, 241, 234, 0.42)';
    pCtx.fillRect(228, 0, 56, 512);
    pCtx.fillRect(0, 228, 512, 56);
    const plazaStoneTex = new THREE.CanvasTexture(plazaCv);

    const wmPlazaStoneBaseMat = new THREE.MeshStandardMaterial({ color: 0xe7d8ca, roughness: 0.84 });
    addCachedOutlinedBox(scene, plazaW, 0.08, plazaD, 0, 0.04, 0, wmPlazaStoneBaseMat, false, true);

    const plazaDeckMat = new THREE.MeshStandardMaterial({ map: plazaStoneTex, roughness: 0.84 });
    addCachedOutlinedBox(scene, plazaW - 0.38, 0.032, plazaD - 0.38, 0, 0.096, 0, plazaDeckMat, false, true);

    // 4 Storybook Corner Lawn Planter Beds inside the Central Plaza (framing the central fountain like Image #4)
    const plazaCurbStoneMat = new THREE.MeshStandardMaterial({ color: 0xf2e7dc, roughness: 0.72 });
    [
      [-5.6, -4.9],
      [5.6, -4.9],
      [-5.6, 4.9],
      [5.6, 4.9],
    ].forEach(([qx, qz]) => {
      addCachedOutlinedBox(scene, 4.1, 0.14, 3.2, qx, 0.14, qz, plazaCurbStoneMat, true, true);
      addCachedOutlinedBox(scene, 3.74, 0.04, 2.84, qx, 0.215, qz, wmLawnLightMat, false, true);
    });

    // === GRAND CENTRAL PLAZA FOUNTAIN (광장 중앙 분수대 - 밝은 크림 석조 수반 & 푸른 폭포수) at (0, 0) ===
    const fountainGroup = new THREE.Group();
    fountainGroup.position.set(0, 0.11, 0);

    const fountainStoneMat = new THREE.MeshStandardMaterial({ color: 0xf7efe6, roughness: 0.48 });
    const fountainTrimMat = new THREE.MeshStandardMaterial({ color: 0xe8dacc, roughness: 0.56 });
    const fountainWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2a8fd8,
      emissive: 0x0c6eb8,
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.92,
    });
    const fountainSprayMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const fountainFoamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });

    // Outer stepped circular marble basin
    const fOuterStep = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.68, 0.12, 28), fountainTrimMat);
    fOuterStep.position.y = 0.06;
    fOuterStep.receiveShadow = true;
    fountainGroup.add(fOuterStep);

    const fBasinWall = new THREE.Mesh(new THREE.CylinderGeometry(2.28, 2.38, 0.36, 28), fountainStoneMat);
    fBasinWall.position.y = 0.24;
    fBasinWall.castShadow = true;
    fBasinWall.receiveShadow = true;
    fountainGroup.add(fBasinWall);

    const fBasinLip = new THREE.Mesh(new THREE.TorusGeometry(2.26, 0.09, 10, 28), goldMat);
    fBasinLip.rotation.x = Math.PI / 2;
    fBasinLip.position.y = 0.42;
    fountainGroup.add(fBasinLip);

    const fPoolWater = new THREE.Mesh(new THREE.CylinderGeometry(2.16, 2.16, 0.08, 28), fountainWaterMat);
    fPoolWater.position.y = 0.36;
    fountainGroup.add(fPoolWater);

    // Center tiered sculpted pedestal & bowls
    const fBasePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.76, 0.56, 20), fountainStoneMat);
    fBasePedestal.position.y = 0.58;
    fBasePedestal.castShadow = true;
    fountainGroup.add(fBasePedestal);

    const fMidBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.48, 0.24, 24), fountainStoneMat);
    fMidBowl.position.y = 0.94;
    fMidBowl.castShadow = true;
    fountainGroup.add(fMidBowl);

    const fMidWater = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.05, 24), fountainWaterMat);
    fMidWater.position.y = 1.05;
    fountainGroup.add(fMidWater);

    const fUpperCol = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.62, 16), fountainStoneMat);
    fUpperCol.position.y = 1.35;
    fUpperCol.castShadow = true;
    fountainGroup.add(fUpperCol);

    const fTopBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.24, 0.18, 20), fountainStoneMat);
    fTopBowl.position.y = 1.72;
    fTopBowl.castShadow = true;
    fountainGroup.add(fTopBowl);

    const fTopWater = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.04, 20), fountainWaterMat);
    fTopWater.position.y = 1.8;
    fountainGroup.add(fTopWater);

    // Popcorn-shaped top finial & bubbling crown at the very top of the fountain (맨위 뾰족한 부분을 팝콘 모양으로 수정)
    const fPopcornTopGroup = new THREE.Group();
    fPopcornTopGroup.position.set(0, 1.88, 0);
    const popcornCreamMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.52 });
    const popcornButterMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.48 });
    const popcornPuffGeo = new THREE.SphereGeometry(0.11, 12, 10);
    // Warm inner kernel core
    const corePuff = new THREE.Mesh(popcornPuffGeo, popcornButterMat);
    corePuff.position.set(0, 0.08, 0);
    corePuff.scale.set(1.25, 1.15, 1.25);
    fPopcornTopGroup.add(corePuff);
    // Fluffy popped outer lobes forming a classic popcorn shape
    [
      { x: 0.0, y: 0.2, z: 0.0, sx: 1.1, sy: 1.05, sz: 1.1 },
      { x: 0.11, y: 0.13, z: 0.04, sx: 0.95, sy: 0.9, sz: 0.92 },
      { x: -0.11, y: 0.14, z: 0.05, sx: 0.92, sy: 0.95, sz: 0.9 },
      { x: 0.04, y: 0.12, z: 0.11, sx: 0.9, sy: 0.88, sz: 0.95 },
      { x: -0.04, y: 0.13, z: -0.11, sx: 0.94, sy: 0.9, sz: 0.92 },
      { x: 0.09, y: 0.05, z: -0.08, sx: 0.85, sy: 0.82, sz: 0.85 },
      { x: -0.09, y: 0.05, z: -0.07, sx: 0.85, sy: 0.82, sz: 0.85 },
      { x: 0.0, y: 0.04, z: 0.12, sx: 0.88, sy: 0.8, sz: 0.86 },
    ].forEach((p, idx) => {
      const lobe = new THREE.Mesh(popcornPuffGeo, idx % 3 === 0 ? popcornButterMat : popcornCreamMat);
      lobe.position.set(p.x, p.y, p.z);
      lobe.scale.set(p.sx, p.sy, p.sz);
      lobe.castShadow = true;
      fPopcornTopGroup.add(lobe);
    });
    fountainGroup.add(fPopcornTopGroup);

    // Animated downward-flowing waterfall streak texture
    const flowCv = document.createElement('canvas');
    flowCv.width = 64;
    flowCv.height = 64;
    const fCtx = flowCv.getContext('2d')!;
    fCtx.fillStyle = 'rgba(125, 211, 252, 0.62)';
    fCtx.fillRect(0, 0, 64, 64);
    for (let sx = 0; sx < 64; sx += 8) {
      fCtx.fillStyle = sx % 16 === 0 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(224, 242, 254, 0.85)';
      fCtx.fillRect(sx, 0, 3, 28);
      fCtx.fillRect((sx + 4) % 64, 32, 3, 28);
    }
    const fountainFlowTex = new THREE.CanvasTexture(flowCv);
    fountainFlowTex.wrapS = THREE.RepeatWrapping;
    fountainFlowTex.wrapT = THREE.RepeatWrapping;
    fountainFlowTex.repeat.set(6, 2);
    const fountainWaterfallMat = new THREE.MeshBasicMaterial({
      map: fountainFlowTex,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });

    // Downward-flowing waterfall curtains & streams (위로 솟지 않고 수반 가장자리를 타고 아래로 흐르는 물줄기)
    // 1. Upper waterfall curtain pouring DOWN from top bowl rim (y=1.78, r=0.63) into mid bowl (y=1.05, r=0.88)
    const fTopPlume = new THREE.Mesh(
      new THREE.CylinderGeometry(0.63, 0.88, 0.73, 24, 1, true),
      fountainWaterfallMat
    );
    fTopPlume.position.y = 1.415;
    fountainGroup.add(fTopPlume);

    // 2. Lower waterfall curtain pouring DOWN from mid bowl rim (y=1.02, r=1.17) into main pool (y=0.38, r=1.56)
    const fCrownSpray = new THREE.Mesh(
      new THREE.CylinderGeometry(1.17, 1.56, 0.64, 28, 1, true),
      fountainWaterfallMat
    );
    fCrownSpray.position.y = 0.7;
    fountainGroup.add(fCrownSpray);

    const fountainCascadeJets: THREE.Mesh[] = [];
    // Upper tier downward falling streams (top attached to upper bowl rim r=0.63, bottom falling outward to mid bowl r=0.88)
    const upperJetGeo = new THREE.CylinderGeometry(0.036, 0.072, 0.77, 8);
    for (let j = 0; j < 12; j++) {
      const ang = (j * Math.PI) / 6;
      const uJet = new THREE.Mesh(upperJetGeo, fountainWaterfallMat);
      uJet.position.set(Math.cos(ang) * 0.76, 1.415, Math.sin(ang) * 0.76);
      uJet.rotation.z = Math.cos(ang) * 0.32;
      uJet.rotation.x = -Math.sin(ang) * 0.32;
      fountainGroup.add(uJet);
      fountainCascadeJets.push(uJet);
    }

    // Lower tier downward falling streams (top attached to mid bowl rim r=1.17, bottom falling outward to lower basin r=1.56)
    const jetGeo = new THREE.CylinderGeometry(0.048, 0.095, 0.76, 8);
    for (let j = 0; j < 16; j++) {
      const ang = (j * Math.PI) / 8;
      const jet = new THREE.Mesh(jetGeo, fountainWaterfallMat);
      jet.position.set(Math.cos(ang) * 1.37, 0.7, Math.sin(ang) * 1.37);
      jet.rotation.z = Math.cos(ang) * 0.54;
      jet.rotation.x = -Math.sin(ang) * 0.54;
      fountainGroup.add(jet);
      fountainCascadeJets.push(jet);
    }

    // Animated falling water rings that travel strictly DOWNWARD along the upper & lower waterfalls
    const fountainFallingRings: Array<{ mesh: THREE.Mesh; tier: 'upper' | 'lower'; phase: number }> = [];
    for (let i = 0; i < 3; i++) {
      const uRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.022, 6, 24), fountainFoamMat);
      uRing.rotation.x = Math.PI / 2;
      fountainGroup.add(uRing);
      fountainFallingRings.push({ mesh: uRing, tier: 'upper', phase: i / 3 });

      const lRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.028, 6, 28), fountainFoamMat);
      lRing.rotation.x = Math.PI / 2;
      fountainGroup.add(lRing);
      fountainFallingRings.push({ mesh: lRing, tier: 'lower', phase: i / 3 });
    }

    const fountainRipples: THREE.Mesh[] = [];
    [0.88, 1.56, 1.88].forEach((rRad, idx) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(rRad, idx === 1 ? 0.042 : 0.026, 8, 28),
        idx === 1 ? fountainFoamMat : fountainSprayMat
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = idx === 0 ? 1.06 : 0.415;
      fountainGroup.add(ring);
      fountainRipples.push(ring);
    });

    scene.add(fountainGroup);

    const plazaArtist = villageArtists.find((a) => a.isPlaza);
    if (plazaArtist) {
      fountainGroup.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh) {
          registerClickableMesh(m, plazaArtist, 0, 0, 2.55);
        }
      });
    }

    // Pre-generate Baked 1-Story Facade Textures for Background Block Buildings (베이지/그레이/화이트 외벽, 12색 불규칙 지붕, 하늘색/흰색 유리창)
    const extraBuildingObstacles: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
    const benchObstacles: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; topY: number }> = [];
    const bldgPaletteHex = ['#f8fafc', '#e6dec8', '#94a3b8', '#d8cbb8', '#cbd5e1', '#f2ece1', '#7c8a99'];

    const createBakedFacadeMaterial = (wallHex: string, seed: number) => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 128;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, 128, 128);

      // Subtle 1-story wainscot base trim
      ctx.fillStyle = 'rgba(30, 41, 59, 0.14)';
      ctx.fillRect(0, 94, 128, 34);

      // Single-story front entrance door in center
      ctx.fillStyle = '#4e270c';
      ctx.fillRect(50, 56, 28, 72);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(50, 56, 28, 72);

      // Single-story left & right ground-floor windows (Sky-Blue or White only, no yellow!)
      [14, 88].forEach((wx, idx) => {
        const isWhiteGlass = (idx + seed) % 2 === 0;
        ctx.fillStyle = isWhiteGlass ? '#f8fafc' : '#bae6fd';
        ctx.fillRect(wx, 44, 26, 38);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(wx, 44, 26, 38);
      });

      const tex = new THREE.CanvasTexture(cv);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68 });
    };

    const bakedFacadeMats: THREE.MeshStandardMaterial[] = bldgPaletteHex.map((hex, idx) =>
      createBakedFacadeMaterial(hex, idx)
    );

    // Build 1-Story Perimeter Block Building (미배정 장식용 건물: 작가 지정 좌표가 아닌 건물에는 작가 표시 금지)
    const buildPerimeterBlockBuilding = (wx: number, wz: number, seedIdx: number) => {
      const lotGrp = new THREE.Group();
      lotGrp.position.set(wx, 0.1, wz);
      const styleType = Math.abs((seedIdx * 7 + Math.round(wx + wz)) % 3);
      const facadeMat = bakedFacadeMats[Math.abs(seedIdx * 11 + Math.round(wx)) % bakedFacadeMats.length];
      const rMat = pickIrregularRoofMat(wx, wz, seedIdx);

      if (styleType === 0) {
        // 1-Story Cozy Slate-Roof Atelier + 3D Projecting Signboard
        const bw = 1.16;
        const bh = 0.72;
        const bd = 0.94;

        addCachedOutlinedBox(lotGrp, bw, bh, bd, 0, bh / 2, 0, facadeMat, true, true);
        addSeamlessGableRoof(lotGrp, bw, bh, bd, 0, 0.30, facadeMat, rMat, rMat, pilasterMat);
        add3DBuildingSignboard(lotGrp, 0.48, 0.62, 0.58, rMat, false, bh);
        extraBuildingObstacles.push({ minX: wx - 0.62, maxX: wx + 0.62, minZ: wz - 0.52, maxZ: wz + 0.52 });
      } else if (styleType === 1) {
        // 1-Story Pitched Gable Cottage + Tile Roof, Chimney & 3D Projecting Signboard
        const bw = 1.14;
        const bh = 0.72;
        const bd = 0.92;
        addCachedOutlinedBox(lotGrp, bw, bh, bd, 0, bh / 2, 0, facadeMat, true, true);
        addSeamlessGableRoof(lotGrp, bw, bh, bd, 0, 0.34, facadeMat, rMat, rMat, pilasterMat);
        add3DBuildingSignboard(lotGrp, 0.47, 0.62, 0.57, rMat, true, bh);
        extraBuildingObstacles.push({ minX: wx - 0.62, maxX: wx + 0.62, minZ: wz - 0.52, maxZ: wz + 0.52 });
      } else {
        // 1-Story Mansard/Stepped Slate Studio Cottage + 3D Projecting Signboard
        const bw = 1.16;
        const bh = 0.74;
        const bd = 0.94;
        addCachedOutlinedBox(lotGrp, bw, bh, bd, 0, bh / 2, 0, facadeMat, true, true);
        addSeamlessGableRoof(lotGrp, bw, bh, bd, 0, 0.28, facadeMat, rMat, rMat, pilasterMat);
        add3DBuildingSignboard(lotGrp, 0.48, 0.64, -0.86, rMat, false, bh);
        extraBuildingObstacles.push({ minX: wx - 0.62, maxX: wx + 0.62, minZ: wz - 0.52, maxZ: wz + 0.52 });
      }

      scene.add(lotGrp);
    };

    // Populate all remaining unoccupied 3x3 lot slots across the 96 surrounding districts (미배정 건물은 작가 연결 없이 장식용으로만 표시)
    allBuildingLotSlots.forEach((slot) => {
      if (!slot.occupied) {
        if (slot.seed === VERBLE_STUDIO_LOT_SEED) {
          attachVerbleStudioBuilding(slot.wx, slot.wz, undefined);
          return;
        }
        if (slot.seed === VERDITER_BLUE_LOT_SEED) {
          const verditerGroup = new THREE.Group();
          verditerGroup.position.set(slot.wx, 0.1, slot.wz);
          scene.add(verditerGroup);
          customGlbBuildings.push({ wx: slot.wx, wz: slot.wz });
          attachVerditerBlueBuilding(verditerGroup, undefined, slot.wx, slot.wz, 1.26);
          return;
        }
        buildPerimeterBlockBuilding(slot.wx, slot.wz, slot.seed);
      }
    });

    // --- Storybook Street Assets: Cream-Pedestal Golden Streetlamps, Oak Backrest Benches, Bollard Lights, Flower Bushes, Stepping Stones, Rocks & Sunlit Green Trees ---
    const ironLampMat = new THREE.MeshStandardMaterial({ color: 0x35323a, metalness: 0.65, roughness: 0.40 });
    const lampStonePedestalMat = new THREE.MeshStandardMaterial({ color: 0xf1e6da, roughness: 0.72 });
    const lampStoneTrimMat = new THREE.MeshStandardMaterial({ color: 0xdfd0c1, roughness: 0.76 });
    const lampGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffc64b,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    });
    // Soft warm honey-gold lantern glow halo sprite (shared material, zero GPU overhead)
    const haloCv = document.createElement('canvas');
    haloCv.width = 64;
    haloCv.height = 64;
    const hCtx = haloCv.getContext('2d')!;
    const hGrad = hCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    hGrad.addColorStop(0, 'rgba(255, 240, 175, 0.92)');
    hGrad.addColorStop(0.4, 'rgba(255, 200, 95, 0.42)');
    hGrad.addColorStop(1, 'rgba(255, 180, 60, 0.0)');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, 64, 64);
    const lanternHaloMat = new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(haloCv),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const addWarmLanternHalo = (parent: THREE.Object3D, hx: number, hy: number, hz: number, scale = 0.72) => {
      const sp = new THREE.Sprite(lanternHaloMat);
      sp.position.set(hx, hy, hz);
      sp.scale.set(scale, scale, 1);
      parent.add(sp);
    };

    const lampPedestalBaseGeo = getBoxGeo(0.24, 0.08, 0.24);
    const lampPedestalShaftGeo = getBoxGeo(0.18, 0.20, 0.18);
    const lampPedestalCapGeo = getBoxGeo(0.22, 0.05, 0.22);
    const lampPoleGeo = new THREE.CylinderGeometry(0.028, 0.042, 1.08, 8);
    const lampCollarGeo = new THREE.CylinderGeometry(0.065, 0.048, 0.06, 8);
    const lampGlassGeo = new THREE.CylinderGeometry(0.11, 0.072, 0.21, 6);
    const lampCapGeo = new THREE.ConeGeometry(0.155, 0.11, 6);
    const lampFinialGeo = new THREE.SphereGeometry(0.032, 6, 6);

    const buildRealisticStreetlight = (x: number, z: number, _armDirX = 1) => {
      const lamp = new THREE.Group();
      lamp.position.set(x, 0.08, z);

      // Classic cream stone square pedestal base (matching Images #1-#4)
      const pedBase = new THREE.Mesh(lampPedestalBaseGeo, lampStoneTrimMat);
      pedBase.position.y = 0.04;
      lamp.add(pedBase);
      const pedShaft = new THREE.Mesh(lampPedestalShaftGeo, lampStonePedestalMat);
      pedShaft.position.y = 0.18;
      pedShaft.castShadow = true;
      lamp.add(pedShaft);
      const pedCap = new THREE.Mesh(lampPedestalCapGeo, lampStoneTrimMat);
      pedCap.position.y = 0.295;
      lamp.add(pedCap);

      // Slim wrought-iron dark post topped with warm honey-gold lantern
      const mainPole = new THREE.Mesh(lampPoleGeo, ironLampMat);
      mainPole.position.y = 0.84;
      mainPole.castShadow = true;
      lamp.add(mainPole);

      const collar = new THREE.Mesh(lampCollarGeo, ironLampMat);
      collar.position.y = 1.38;
      lamp.add(collar);

      const lanternGlass = new THREE.Mesh(lampGlassGeo, lampGlassMat);
      lanternGlass.position.y = 1.50;
      lamp.add(lanternGlass);

      const lanternCap = new THREE.Mesh(lampCapGeo, ironLampMat);
      lanternCap.position.y = 1.65;
      lamp.add(lanternCap);

      const finial = new THREE.Mesh(lampFinialGeo, ironLampMat);
      finial.position.y = 1.72;
      lamp.add(finial);

      scene.add(lamp);
      extraBuildingObstacles.push({ minX: x - 0.22, maxX: x + 0.22, minZ: z - 0.22, maxZ: z + 0.22 });
    };

    // Low Cream-Stone Garden Bollard Light (정원 볼라드등 - matching Images #1-#3)
    const bollardBaseGeo = getBoxGeo(0.24, 0.28, 0.24);
    const bollardLanternGeo = getBoxGeo(0.17, 0.14, 0.17);
    const bollardCapGeo = getBoxGeo(0.26, 0.05, 0.26);
    const buildGardenBollardLight = (x: number, z: number, baseY = 0.11) => {
      const b = new THREE.Group();
      b.position.set(x, baseY, z);
      const body = new THREE.Mesh(bollardBaseGeo, lampStonePedestalMat);
      body.position.y = 0.14;
      body.castShadow = true;
      b.add(body);
      const glow = new THREE.Mesh(bollardLanternGeo, lampGlassMat);
      glow.position.y = 0.34;
      b.add(glow);
      addWarmLanternHalo(b, 0, 0.34, 0, 0.62);
      const cap = new THREE.Mesh(bollardCapGeo, lampStoneTrimMat);
      cap.position.y = 0.43;
      b.add(cap);
      scene.add(b);
    };

    // Classic Storybook Honey-Oak Park Bench with Backrest & Wrought-Iron Frame (matching Images #1, #2, #4)
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0xa46632, roughness: 0.64 });
    const benchIronMat = new THREE.MeshStandardMaterial({ color: 0x35323a, metalness: 0.72, roughness: 0.38 });
    const benchLegGeo = getBoxGeo(0.045, 0.26, 0.34);
    const benchArmGeo = getBoxGeo(0.045, 0.16, 0.32);
    const benchBackPostGeo = getBoxGeo(0.045, 0.32, 0.045);
    const benchSeatPlankGeo = getBoxGeo(0.94, 0.036, 0.098);
    const benchBackPlankGeo = getBoxGeo(0.94, 0.082, 0.032);

    const buildRealisticBench = (x: number, z: number, rotY = 0, baseY = 0.08) => {
      const bench = new THREE.Group();
      bench.position.set(x, baseY, z);
      bench.rotation.y = rotY;

      [-0.41, 0.41].forEach((sx) => {
        const leg = new THREE.Mesh(benchLegGeo, benchIronMat);
        leg.position.set(sx, 0.13, 0);
        leg.castShadow = true;
        bench.add(leg);
        const arm = new THREE.Mesh(benchArmGeo, benchIronMat);
        arm.position.set(sx, 0.32, -0.01);
        bench.add(arm);
        const post = new THREE.Mesh(benchBackPostGeo, benchIronMat);
        post.position.set(sx, 0.41, -0.15);
        post.rotation.x = -0.16;
        bench.add(post);
      });

      [-0.1, 0, 0.1].forEach((sz) => {
        const plank = new THREE.Mesh(benchSeatPlankGeo, benchWoodMat);
        plank.position.set(0, 0.26, sz);
        plank.castShadow = true;
        bench.add(plank);
      });
      [0.37, 0.48].forEach((by) => {
        const backSlat = new THREE.Mesh(benchBackPlankGeo, benchWoodMat);
        backSlat.position.set(0, by, -0.155);
        backSlat.rotation.x = -0.16;
        backSlat.castShadow = true;
        bench.add(backSlat);
      });

      scene.add(bench);

      const isRotatedAlongZ = Math.abs(Math.sin(rotY)) > 0.7;
      const halfX = isRotatedAlongZ ? 0.26 : 0.52;
      const halfZ = isRotatedAlongZ ? 0.52 : 0.26;
      benchObstacles.push({
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
        topY: 0.28,
      });
    };

    // === STORYBOOK FLOWER BUSHES, HYDRANGEAS, LAVENDER, STEPPING STONES & MOSSY ROCKS ===
    const bushDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b7f28, roughness: 0.82, flatShading: true });
    const bushMidMat = new THREE.MeshStandardMaterial({ color: 0x6ea634, roughness: 0.78, flatShading: true });
    const bushBrightMat = new THREE.MeshStandardMaterial({ color: 0x9ac944, roughness: 0.76, flatShading: true });
    const flowerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfffdf5, roughness: 0.55 });
    const flowerBlueMat = new THREE.MeshStandardMaterial({ color: 0x8cc6ff, roughness: 0.55 });
    const flowerLavenderMat = new THREE.MeshStandardMaterial({ color: 0xa78bfa, roughness: 0.58 });
    const flowerPinkMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.58 });
    const gardenRockMat = new THREE.MeshStandardMaterial({ color: 0xc2b9b0, roughness: 0.88, flatShading: true });
    const stepStoneMat = new THREE.MeshStandardMaterial({ color: 0xf0e4d8, roughness: 0.82 });

    const bushSphereGeo = new THREE.DodecahedronGeometry(0.24, 1);
    const blossomGeo = new THREE.SphereGeometry(0.068, 6, 6);
    const lavenderSpikeGeo = new THREE.ConeGeometry(0.042, 0.24, 5);
    const rockGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const stepStoneGeo = getBoxGeo(0.28, 0.032, 0.22);

    const buildFloweringBush = (x: number, z: number, style: number, baseY = 0.11, scale = 1.0) => {
      const g = new THREE.Group();
      g.position.set(x, baseY, z);
      g.scale.setScalar(scale);

      const mainPuff = new THREE.Mesh(bushSphereGeo, style % 2 === 0 ? bushMidMat : bushDarkMat);
      mainPuff.position.set(0, 0.18, 0);
      mainPuff.scale.set(1.22, 0.92, 1.15);
      mainPuff.castShadow = true;
      g.add(mainPuff);

      const sidePuff = new THREE.Mesh(bushSphereGeo, bushBrightMat);
      sidePuff.position.set(0.18, 0.14, 0.10);
      sidePuff.scale.set(0.78, 0.72, 0.82);
      g.add(sidePuff);

      const backPuff = new THREE.Mesh(bushSphereGeo, bushDarkMat);
      backPuff.position.set(-0.16, 0.15, -0.08);
      backPuff.scale.set(0.84, 0.78, 0.78);
      g.add(backPuff);

      if (style % 3 === 1) {
        // Tall purple lavender spikes (Image #2)
        [
          [-0.08, 0.34, 0.04, 0.1],
          [0.06, 0.37, -0.04, -0.08],
          [0.14, 0.32, 0.08, -0.15],
          [-0.14, 0.31, -0.06, 0.14],
          [0.0, 0.39, 0.06, 0.04],
        ].forEach(([lx, ly, lz, tilt]) => {
          const spike = new THREE.Mesh(lavenderSpikeGeo, flowerLavenderMat);
          spike.position.set(lx, ly, lz);
          spike.rotation.z = tilt;
          g.add(spike);
        });
      } else {
        // Hydrangea / cream-white / pastel blossom clusters (Images #1, #2, #4)
        const fMat =
          style % 4 === 0 ? flowerWhiteMat : style % 4 === 2 ? flowerBlueMat : flowerPinkMat;
        [
          [0.0, 0.34, 0.08],
          [-0.15, 0.28, 0.14],
          [0.16, 0.27, 0.12],
          [0.06, 0.33, -0.10],
          [-0.10, 0.29, -0.12],
        ].forEach(([fx, fy, fz]) => {
          const fl = new THREE.Mesh(blossomGeo, fMat);
          fl.position.set(fx, fy, fz);
          g.add(fl);
        });
      }
      scene.add(g);
    };

    const buildGardenRock = (x: number, z: number, baseY = 0.11, scale = 1.0, rotY = 0) => {
      const rock = new THREE.Mesh(rockGeo, gardenRockMat);
      rock.position.set(x, baseY + 0.11 * scale, z);
      rock.rotation.y = rotY;
      rock.scale.set(1.25 * scale, 0.68 * scale, 0.98 * scale);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    };

    const buildSteppingStonePair = (x: number, z: number, rotY = 0, baseY = 0.114) => {
      const grp = new THREE.Group();
      grp.position.set(x, baseY, z);
      grp.rotation.y = rotY;
      const s1 = new THREE.Mesh(stepStoneGeo, stepStoneMat);
      s1.position.set(-0.18, 0, -0.10);
      s1.receiveShadow = true;
      grp.add(s1);
      const s2 = new THREE.Mesh(stepStoneGeo, stepStoneMat);
      s2.position.set(0.16, 0, 0.12);
      s2.rotation.y = 0.08;
      s2.receiveShadow = true;
      grp.add(s2);
      scene.add(grp);
    };

    // === 4 ICONIC ARCHED STONE BRIDGES & 4 CREAM STONE ENTRANCE ARCHWAYS ON WATERFRONT PERIMETER (Images #1, #3, #4) ===
    const bridgeStoneMat = new THREE.MeshStandardMaterial({ color: 0xefe3d7, roughness: 0.72 });
    const bridgeTrimMat = new THREE.MeshStandardMaterial({ color: 0xdccbb9, roughness: 0.78 });
    const bridgeDeckMat = new THREE.MeshStandardMaterial({ map: cobbleBridgeTex, color: 0xf4e8dc, roughness: 0.84 });
    const bridgeOrbGeo = new THREE.SphereGeometry(0.16, 10, 8);

    const buildWaterfrontArchedBridge = (bx: number, bz: number, rotY: number) => {
      const br = new THREE.Group();
      br.position.set(bx, 0, bz);
      br.rotation.y = rotY;

      // Gently arched cobblestone deck segments spanning across the azure canal water
      [
        { z: 1.8, y: 0.14, rx: -0.09 },
        { z: 4.8, y: 0.28, rx: 0.0 },
        { z: 7.8, y: 0.14, rx: 0.09 },
      ].forEach((seg) => {
        const deck = new THREE.Mesh(getBoxGeo(4.4, 0.28, 3.25), bridgeDeckMat);
        deck.position.set(0, seg.y, seg.z);
        deck.rotation.x = seg.rx;
        deck.castShadow = true;
        deck.receiveShadow = true;
        br.add(deck);

        // Carved stone side balustrades
        [-2.28, 2.28].forEach((sx) => {
          const wall = new THREE.Mesh(getBoxGeo(0.36, 0.68, 3.22), bridgeStoneMat);
          wall.position.set(sx, seg.y + 0.36, seg.z);
          wall.rotation.x = seg.rx;
          wall.castShadow = true;
          br.add(wall);
          const cap = new THREE.Mesh(getBoxGeo(0.46, 0.10, 3.28), bridgeTrimMat);
          cap.position.set(sx, seg.y + 0.73, seg.z);
          cap.rotation.x = seg.rx;
          br.add(cap);
        });
      });

      // Under-bridge stone arch piers plunging into the shimmering water
      [0.6, 4.8, 9.0].forEach((pz) => {
        [-2.22, 2.22].forEach((sx) => {
          const pier = new THREE.Mesh(getBoxGeo(0.62, 1.05, 0.68), bridgeTrimMat);
          pier.position.set(sx, -0.05, pz);
          br.add(pier);
          const postTop = new THREE.Mesh(getBoxGeo(0.56, 0.34, 0.56), bridgeStoneMat);
          postTop.position.set(sx, pz === 4.8 ? 1.15 : 0.96, pz);
          br.add(postTop);
          // Warm glowing golden orb lantern on every bridge pillar (Images #1, #3, #4)
          const orb = new THREE.Mesh(bridgeOrbGeo, lampGlassMat);
          orb.position.set(sx, pz === 4.8 ? 1.44 : 1.25, pz);
          br.add(orb);
          addWarmLanternHalo(br, sx, pz === 4.8 ? 1.44 : 1.25, pz, 0.78);
        });
      });
      scene.add(br);
    };

    // Cream Stone Entrance Archway Gate (Image #1 top arches!)
    const buildStoneEntranceArchway = (ax: number, az: number, rotY: number) => {
      const arch = new THREE.Group();
      arch.position.set(ax, 0.01, az);
      arch.rotation.y = rotY;
      [-2.15, 2.15].forEach((sx) => {
        const plinth = new THREE.Mesh(getBoxGeo(1.05, 0.36, 1.05), bridgeTrimMat);
        plinth.position.set(sx, 0.18, 0);
        arch.add(plinth);
        const pillar = new THREE.Mesh(getBoxGeo(0.84, 2.15, 0.84), bridgeStoneMat);
        pillar.position.set(sx, 1.42, 0);
        pillar.castShadow = true;
        arch.add(pillar);
        const sconce = new THREE.Mesh(getBoxGeo(0.18, 0.24, 0.18), lampGlassMat);
        sconce.position.set(sx > 0 ? sx - 0.48 : sx + 0.48, 1.35, 0);
        arch.add(sconce);
      });
      const lintel = new THREE.Mesh(getBoxGeo(5.35, 0.56, 0.98), bridgeStoneMat);
      lintel.position.set(0, 2.74, 0);
      lintel.castShadow = true;
      arch.add(lintel);
      const crown = new THREE.Mesh(getBoxGeo(5.65, 0.22, 1.14), bridgeTrimMat);
      crown.position.set(0, 3.12, 0);
      arch.add(crown);
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.24, 8, 18, Math.PI),
        bridgeTrimMat
      );
      archRing.position.set(0, 1.55, 0);
      arch.add(archRing);
      scene.add(arch);
    };

    // Place the 4 Arched Stone Bridges + 4 Stone Archways on the 4 cardinal island exits
    buildWaterfrontArchedBridge(0, ISLAND_D * 0.5, 0);
    buildWaterfrontArchedBridge(0, -ISLAND_D * 0.5, Math.PI);
    buildWaterfrontArchedBridge(ISLAND_W * 0.5, 0, Math.PI / 2);
    buildWaterfrontArchedBridge(-ISLAND_W * 0.5, 0, -Math.PI / 2);
    buildStoneEntranceArchway(0, -(ISLAND_D * 0.5 - 0.55), 0);
    buildStoneEntranceArchway(0, ISLAND_D * 0.5 - 0.55, 0);
    buildStoneEntranceArchway(-(ISLAND_W * 0.5 - 0.55), 0, Math.PI / 2);
    buildStoneEntranceArchway(ISLAND_W * 0.5 - 0.55, 0, Math.PI / 2);

    // === LUSH SUNLIT GREEN STORYBOOK TREES (Bright Golden-Lime Crown Tops -> Rich Emerald Shadows, matching Images #1-#4) ===
    const treeBarkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b31, roughness: 0.90 });
    const treeSpeciesPalettes = [
      // Sunlit Storybook Lime-Emerald (Signature look across all 4 reference images!)
      [
        new THREE.MeshStandardMaterial({ color: 0x417223, roughness: 0.80, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0x73aa31, roughness: 0.76, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0xc2dc48, roughness: 0.72, flatShading: true }),
      ],
      // Fresh Meadow Olive-Green
      [
        new THREE.MeshStandardMaterial({ color: 0x386622, roughness: 0.80, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0x649c2e, roughness: 0.76, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0xb0d342, roughness: 0.72, flatShading: true }),
      ],
      // Warm Golden-Sunlit Canopy Green
      [
        new THREE.MeshStandardMaterial({ color: 0x4d7a25, roughness: 0.78, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0x88ba36, roughness: 0.74, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0xd4e652, roughness: 0.70, flatShading: true }),
      ],
      // Deep Garden Forest Emerald
      [
        new THREE.MeshStandardMaterial({ color: 0x2e5922, roughness: 0.80, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0x528a2c, roughness: 0.76, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: 0x9ac43e, roughness: 0.72, flatShading: true }),
      ],
    ];

    // 30% shorter trunk & branches, growing directly from the ground (no curb or planter box!)
    const treeRootFlareGeo = new THREE.CylinderGeometry(0.08, 0.135, 0.18, 8);
    const treeTrunkGeo = new THREE.CylinderGeometry(0.052, 0.088, 0.76, 8);
    const treeBranchGeo = new THREE.CylinderGeometry(0.022, 0.044, 0.42, 6);
    const treeTwigGeo = new THREE.CylinderGeometry(0.014, 0.025, 0.28, 5);

    // Pre-build 3 shared merged BufferGeometries of ~210 individual pointed 3D leaf blades (나뭇잎 클러스터)
    const buildMergedLeafLayerGeos = (): [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] => {
      // Base pointed 3D leaf blade (diamond-shaped leaf with midrib ridge, NOT a blunt sphere)
      const baseLeaf = new THREE.ConeGeometry(0.078, 0.175, 4);
      baseLeaf.scale(1.0, 1.0, 0.28);
      baseLeaf.rotateX(Math.PI * 0.36);

      const boughCenters: Array<{ x: number; y: number; z: number; r: number }> = [
        { x: 0.0, y: 0.08, z: 0.0, r: 0.24 },
        { x: -0.26, y: 0.02, z: 0.15, r: 0.21 },
        { x: 0.27, y: 0.03, z: 0.13, r: 0.21 },
        { x: 0.03, y: 0.02, z: -0.26, r: 0.21 },
        { x: -0.21, y: 0.05, z: -0.18, r: 0.19 },
        { x: 0.22, y: 0.06, z: -0.16, r: 0.19 },
        { x: -0.16, y: 0.23, z: 0.09, r: 0.18 },
        { x: 0.17, y: 0.24, z: -0.07, r: 0.18 },
        { x: 0.0, y: 0.36, z: 0.01, r: 0.16 },
      ];

      const layerArrays: Array<{ pos: number[]; norm: number[] }> = [
        { pos: [], norm: [] },
        { pos: [], norm: [] },
        { pos: [], norm: [] },
      ];

      const nonIndexedLeaf = baseLeaf.toNonIndexed();
      const srcPos = nonIndexedLeaf.getAttribute('position');
      const srcNorm = nonIndexedLeaf.getAttribute('normal');
      const dummy = new THREE.Object3D();
      const v = new THREE.Vector3();
      const n = new THREE.Vector3();
      const normalMat = new THREE.Matrix3();

      let leafIdx = 0;
      boughCenters.forEach((bough, bIdx) => {
        const leavesPerBough = 12;
        for (let i = 0; i < leavesPerBough; i++) {
          leafIdx++;
          const goldenYaw = i * 2.39996 + bIdx * 0.7;
          const elev = (i / leavesPerBough) * 1.5 - 0.35;
          const dist = bough.r * (0.45 + ((i * 7) % 11) * 0.055);

          const lx = bough.x + Math.cos(goldenYaw) * Math.cos(elev) * dist;
          const ly = bough.y + Math.sin(elev) * dist * 0.82;
          const lz = bough.z + Math.sin(goldenYaw) * Math.cos(elev) * dist;

          dummy.position.set(lx, ly, lz);
          // Point each leaf blade outward from the bough center with natural flutter tilt
          const outYaw = Math.atan2(lx, lz);
          const droopPitch = 0.25 - elev * 0.45 + ((leafIdx % 3) - 1) * 0.14;
          const twistRoll = ((leafIdx % 5) - 2) * 0.18;
          dummy.rotation.set(droopPitch, outYaw, twistRoll);
          const leafScale = 0.96 + (leafIdx % 4) * 0.12;
          dummy.scale.setScalar(leafScale);
          dummy.updateMatrix();
          normalMat.getNormalMatrix(dummy.matrix);

          const shadeLayer: 0 | 1 | 2 = ly > 0.24 || (i > 8 && bIdx >= 6) ? 2 : ly > 0.06 || i % 2 === 0 ? 1 : 0;
          const target = layerArrays[shadeLayer];

          for (let vi = 0; vi < srcPos.count; vi++) {
            v.fromBufferAttribute(srcPos, vi).applyMatrix4(dummy.matrix);
            n.fromBufferAttribute(srcNorm, vi).applyMatrix3(normalMat).normalize();
            target.pos.push(v.x, v.y, v.z);
            target.norm.push(n.x, n.y, n.z);
          }
        }
      });

      baseLeaf.dispose();
      nonIndexedLeaf.dispose();

      return layerArrays.map((layer) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(layer.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(layer.norm, 3));
        return g;
      }) as [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
    };

    const leafLayerGeos = buildMergedLeafLayerGeos();

    const buildRealisticRoadsideTree = (rawX: number, rawZ: number, seed: number) => {
      let x = rawX;
      const z = rawZ;
      // 정면으로 봤을 때 건물 바로 앞을 가리지 않도록 건물 사이 공간으로 재배치
      for (let i = 0; i < allBuildingLotSlots.length; i++) {
        const lot = allBuildingLotSlots[i];
        if (Math.abs(x - lot.wx) < 0.85 && z >= lot.wz - 0.15 && z <= lot.wz + 2.15) {
          x = lot.wx + (seed % 2 === 0 ? -1.16 : 1.16);
          break;
        }
      }
      const tree = new THREE.Group();
      tree.position.set(x, 0.08, z);

      // Grows directly from ground (no planter curb or flowerbed!)
      const rootFlare = new THREE.Mesh(treeRootFlareGeo, treeBarkMat);
      rootFlare.position.y = 0.09;
      tree.add(rootFlare);

      const trunk = new THREE.Mesh(treeTrunkGeo, treeBarkMat);
      trunk.position.y = 0.44;
      trunk.castShadow = true;
      tree.add(trunk);

      // Spreading primary & secondary branches reaching into the leafy boughs
      [
        { bx: -0.12, by: 0.78, bz: 0.07, rx: 0.34, rz: 0.52 },
        { bx: 0.13, by: 0.8, bz: 0.06, rx: 0.28, rz: -0.54 },
        { bx: 0.02, by: 0.79, bz: -0.12, rx: -0.52, rz: 0.08 },
        { bx: -0.1, by: 0.84, bz: -0.09, rx: -0.36, rz: 0.42 },
      ].forEach(({ bx, by, bz, rx, rz }) => {
        const branch = new THREE.Mesh(treeBranchGeo, treeBarkMat);
        branch.position.set(bx, by, bz);
        branch.rotation.set(rx, 0, rz);
        tree.add(branch);
      });

      [
        { tx: -0.22, ty: 0.94, tz: 0.12, rx: 0.42, rz: 0.65 },
        { tx: 0.22, ty: 0.95, tz: 0.1, rx: 0.36, rz: -0.68 },
        { tx: 0.03, ty: 0.96, tz: -0.2, rx: -0.64, rz: 0.12 },
      ].forEach(({ tx, ty, tz, rx, rz }) => {
        const twig = new THREE.Mesh(treeTwigGeo, treeBarkMat);
        twig.position.set(tx, ty, tz);
        twig.rotation.set(rx, 0, rz);
        tree.add(twig);
      });

      // Leafy canopy at 30% reduced height (y = 0.96, top ~1.48m)
      const crown = new THREE.Group();
      crown.position.y = 0.96;
      crown.rotation.y = (seed * 1.37) % (Math.PI * 2);
      const scaleVar = 0.94 + (seed % 4) * 0.04;
      crown.scale.setScalar(scaleVar);

      const palette = treeSpeciesPalettes[seed % treeSpeciesPalettes.length];
      for (let layerIdx = 0; layerIdx < 3; layerIdx++) {
        const leafMesh = new THREE.Mesh(leafLayerGeos[layerIdx], palette[layerIdx]);
        leafMesh.castShadow = true;
        leafMesh.receiveShadow = true;
        crown.add(leafMesh);
      }

      tree.add(crown);
      animatedCrowns.push(crown);
      scene.add(tree);

      outerTrees.push([x, z, 0.36, 0.36]);
    };

    // Place Streetlights, Extra Roadside Trees (2 per vertical segment + horizontal road trees), and Street-Facing Benches
    const roadPctsList = [10, 20, 30, 40, 50, 60, 70, 80, 90];
    let streetSeed = 0;
    roadPctsList.forEach((rxP, rxi) => {
      const roadSideX = rxi % 2 === 0 ? rxP + 1.08 : rxP - 1.08;
      const wx = toRawWorldX(roadSideX);
      const armDir = rxi % 2 === 0 ? -1 : 1;
      const benchRoadFacingRotY = armDir * (Math.PI / 2);

      for (let segment = 0; segment < 10; segment++) {
        // Road 50 does not exist inside the merged Central Plaza (segments 4 and 5)
        if (rxP === 50 && (segment === 4 || segment === 5)) continue;
        streetSeed++;
        const baseYP = segment * 10;
        buildRealisticStreetlight(wx, toRawWorldZ(baseYP + 1.5), armDir);
        buildRealisticRoadsideTree(wx, toRawWorldZ(baseYP + 3.5), streetSeed);
        buildRealisticRoadsideTree(wx, toRawWorldZ(baseYP + 6.2), streetSeed + 17);
        buildRealisticBench(wx, toRawWorldZ(baseYP + 8.4), benchRoadFacingRotY);
        // Scatter blooming storybook flower bushes, stepping stones & mossy rocks on block edges
        if (streetSeed % 2 === 0) {
          buildFloweringBush(wx + armDir * 0.55, toRawWorldZ(baseYP + 2.3), streetSeed, 0.11, 0.92);
        } else {
          buildSteppingStonePair(wx + armDir * 0.55, toRawWorldZ(baseYP + 8.4), benchRoadFacingRotY);
        }
        if (streetSeed % 3 === 0) {
          buildGardenRock(wx + armDir * 0.62, toRawWorldZ(baseYP + 5.0), 0.11, 0.85, streetSeed * 0.7);
        }
      }
    });

    // Additional Roadside Trees along Horizontal Roads (건물 정면 중앙(5.0%)을 피해 건물 사이 빈 공간(3.73% / 6.27%)으로 배치)
    roadPctsList.forEach((ryP, ryi) => {
      const roadSideY = ryi % 2 === 0 ? ryP + 1.08 : ryP - 1.08;
      const wz = toRawWorldZ(roadSideY);
      for (let colSeg = 0; colSeg < 10; colSeg++) {
        // Skip inside the merged Central Plaza
        if ((ryP === 40 || ryP === 50 || ryP === 60) && (colSeg === 4 || colSeg === 5)) continue;
        streetSeed++;
        const baseXP = colSeg * 10;
        const treeXPct = colSeg % 2 === 0 ? baseXP + 3.73 : baseXP + 6.27;
        buildRealisticRoadsideTree(toRawWorldX(treeXPct), wz, streetSeed + 31);
        if (streetSeed % 2 === 1) {
          const bushXPct = colSeg % 2 === 0 ? baseXP + 6.27 : baseXP + 3.73;
          buildFloweringBush(toRawWorldX(bushXPct), wz, streetSeed + 5, 0.11, 0.88);
        }
      }
    });

    // Place Streetlamps, Low Bollard Lights, Corner Garden Bushes/Rocks & Fountain-Facing Benches inside the Central Plaza
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sz], idx) => {
      buildRealisticStreetlight(sx * 3.45, sz * 3.25, -sx);
      addWarmLanternHalo(scene, sx * 3.45, 1.58, sz * 3.25, 0.86);
      buildGardenBollardLight(sx * 2.55, sz * 4.25, 0.11);
      buildGardenBollardLight(sx * 4.55, sz * 2.45, 0.11);
      // Decorate the 4 Central Plaza Lawn Planter Beds with lush flower bushes, lavender & garden rocks
      buildFloweringBush(sx * 4.45, sz * 4.05, idx, 0.23, 1.15);
      buildFloweringBush(sx * 6.55, sz * 5.45, idx + 1, 0.23, 1.08);
      buildFloweringBush(sx * 4.95, sz * 5.65, idx + 2, 0.23, 0.96);
      buildGardenRock(sx * 6.65, sz * 4.05, 0.23, 1.05, idx * 1.1);
      buildSteppingStonePair(sx * 2.95, sz * 1.65, sx * sz * 0.4, 0.112);
    });
    // Plaza benches arranged around the central fountain facing the fountain at (0, 0)
    buildRealisticBench(0, -4.5, 0, 0.11); // North bench facing South (+Z) toward fountain
    buildRealisticBench(0, 4.8, Math.PI, 0.11); // South bench facing North (-Z) toward fountain
    buildRealisticBench(-5.2, 0, Math.PI / 2, 0.11); // West bench facing East (+X) toward fountain
    buildRealisticBench(5.2, 0, -Math.PI / 2, 0.11); // East bench facing West (-X) toward fountain

    const skyCloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const cloudSphereGeo = new THREE.SphereGeometry(1.0, 12, 10);
    [
      [-32, 18.5, -36],
      [4, 20.0, -44],
      [34, 17.8, -32],
      [-42, 17.2, 8],
      [42, 18.0, 12],
      [-18, 19.2, 40],
      [24, 18.8, 42],
    ].forEach(([cx, cy, cz]) => {
      const cl = new THREE.Group();
      cl.position.set(cx, cy, cz);
      [
        [0, 0, 0, 2.2],
        [-1.65, -0.25, 0.15, 1.55],
        [1.70, -0.20, -0.15, 1.62],
        [0.45, 0.55, 0.25, 1.45],
        [-0.55, 0.42, -0.2, 1.35],
      ].forEach(([px, py, pz, pr]) => {
        const puff = new THREE.Mesh(cloudSphereGeo, skyCloudMat);
        puff.scale.set(pr * 1.15, pr * 0.78, pr);
        puff.position.set(px, py, pz);
        cl.add(puff);
      });
      scene.add(cl);
    });

    // === BATCH MERGE STATIC VILLAGE GEOMETRIES BY MATERIAL & FREEZE MATRICES (25,000+ Meshes -> ~40 Batched Meshes!) ===
    // Optimized: caches toNonIndexed() once per unique geometry & pre-allocates typed Float32Arrays (10-20x faster init)
    const clickableSet = new Set<THREE.Object3D>(clickableMeshesRef.current);
    const dynamicRoots = new Set<THREE.Object3D>([fountainGroup, ...riverWaves.map((w) => w.mesh)]);

    scene.updateMatrixWorld(true);

    interface MergeBucket {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      hasUv: boolean;
      totalVerts: number;
      meshesToRemove: THREE.Mesh[];
    }
    const mergeBuckets = new Map<string, MergeBucket>();
    const matIdMap = new WeakMap<THREE.Material, number>();
    const nonIndexedCache = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    let nextMatId = 1;
    const tempNormalMat = new THREE.Matrix3();

    const getNonIndexedGeo = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      if (!geo.index) return geo;
      let cached = nonIndexedCache.get(geo);
      if (!cached) {
        cached = geo.toNonIndexed();
        nonIndexedCache.set(geo, cached);
      }
      return cached;
    };

    const isInsideDynamicRoot = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (dynamicRoots.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (clickableSet.has(mesh)) {
        mesh.matrixAutoUpdate = false;
        return;
      }
      if (isInsideDynamicRoot(mesh)) return;
      if (Array.isArray(mesh.material)) return;
      const geo = mesh.geometry;
      if (!geo || !geo.getAttribute('position')) return;

      let mId = matIdMap.get(mesh.material);
      if (!mId) {
        mId = nextMatId++;
        matIdMap.set(mesh.material, mId);
      }
      const hasUv = Boolean(geo.getAttribute('uv'));
      const key = `${mId}_${mesh.castShadow ? 1 : 0}_${mesh.receiveShadow ? 1 : 0}_${hasUv ? 1 : 0}`;
      let bucket = mergeBuckets.get(key);
      if (!bucket) {
        bucket = {
          material: mesh.material,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          hasUv,
          totalVerts: 0,
          meshesToRemove: [],
        };
        mergeBuckets.set(key, bucket);
      }
      const vertCount = geo.index ? geo.index.count : geo.getAttribute('position').count;
      bucket.totalVerts += vertCount;
      bucket.meshesToRemove.push(mesh);
    });

    const batchedGeosToDispose: THREE.BufferGeometry[] = [];
    mergeBuckets.forEach((bucket) => {
      if (bucket.meshesToRemove.length <= 1 || bucket.totalVerts === 0) return;

      const positions = new Float32Array(bucket.totalVerts * 3);
      const normals = new Float32Array(bucket.totalVerts * 3);
      const uvs = bucket.hasUv ? new Float32Array(bucket.totalVerts * 2) : null;
      let vCursor3 = 0;
      let vCursor2 = 0;

      for (let mIdx = 0; mIdx < bucket.meshesToRemove.length; mIdx++) {
        const mesh = bucket.meshesToRemove[mIdx];
        const nonIndexed = getNonIndexedGeo(mesh.geometry);
        const posAttr = nonIndexed.getAttribute('position');
        const normAttr = nonIndexed.getAttribute('normal');
        const uvAttr = nonIndexed.getAttribute('uv');
        const count = posAttr.count;
        const posArr = posAttr.array as Float32Array;
        const normArr = normAttr ? (normAttr.array as Float32Array) : null;
        const uvArr = uvs && uvAttr ? (uvAttr.array as Float32Array) : null;

        const e = mesh.matrixWorld.elements;
        const e0 = e[0], e1 = e[1], e2 = e[2];
        const e4 = e[4], e5 = e[5], e6 = e[6];
        const e8 = e[8], e9 = e[9], e10 = e[10];
        const e12 = e[12], e13 = e[13], e14 = e[14];

        tempNormalMat.getNormalMatrix(mesh.matrixWorld);
        const ne = tempNormalMat.elements;
        const n0 = ne[0], n1 = ne[1], n2 = ne[2];
        const n3 = ne[3], n4 = ne[4], n5 = ne[5];
        const n6 = ne[6], n7 = ne[7], n8 = ne[8];

        for (let i = 0, j3 = 0, j2 = 0; i < count; i++, j3 += 3, j2 += 2) {
          const vx = posArr[j3];
          const vy = posArr[j3 + 1];
          const vz = posArr[j3 + 2];
          positions[vCursor3] = e0 * vx + e4 * vy + e8 * vz + e12;
          positions[vCursor3 + 1] = e1 * vx + e5 * vy + e9 * vz + e13;
          positions[vCursor3 + 2] = e2 * vx + e6 * vy + e10 * vz + e14;

          if (normArr) {
            const nx = normArr[j3];
            const ny = normArr[j3 + 1];
            const nz = normArr[j3 + 2];
            const rnx = n0 * nx + n3 * ny + n6 * nz;
            const rny = n1 * nx + n4 * ny + n7 * nz;
            const rnz = n2 * nx + n5 * ny + n8 * nz;
            const invLen = 1 / (Math.sqrt(rnx * rnx + rny * rny + rnz * rnz) || 1);
            normals[vCursor3] = rnx * invLen;
            normals[vCursor3 + 1] = rny * invLen;
            normals[vCursor3 + 2] = rnz * invLen;
          } else {
            normals[vCursor3] = 0;
            normals[vCursor3 + 1] = 1;
            normals[vCursor3 + 2] = 0;
          }
          vCursor3 += 3;

          if (uvs) {
            if (uvArr) {
              uvs[vCursor2] = uvArr[j2];
              uvs[vCursor2 + 1] = uvArr[j2 + 1];
            }
            vCursor2 += 2;
          }
        }
        mesh.parent?.remove(mesh);
      }

      const mergedGeo = new THREE.BufferGeometry();
      mergedGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      mergedGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      if (uvs) {
        mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }
      batchedGeosToDispose.push(mergedGeo);

      const batchedMesh = new THREE.Mesh(mergedGeo, bucket.material);
      batchedMesh.castShadow = bucket.castShadow;
      batchedMesh.receiveShadow = bucket.receiveShadow;
      batchedMesh.matrixAutoUpdate = false;
      batchedMesh.updateMatrixWorld(true);
      scene.add(batchedMesh);
    });
    nonIndexedCache.forEach((g) => g.dispose());
    nonIndexedCache.clear();

    // Freeze matrixAutoUpdate on all remaining static containers
    scene.traverse((obj) => {
      if (!isInsideDynamicRoot(obj) && obj !== scene && !(obj as THREE.Sprite).isSprite) {
        obj.matrixAutoUpdate = false;
      }
    });

    // Build 3D Character & Calico Cat Companion
    const charRig = build3DCharacterRig(user, 1.0);
    charRig.characterGroup.position.set(charPosRef.current.x, 0.08, charPosRef.current.z);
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
        const peerY = Number.isFinite(payload.y) ? payload.y : 0.112;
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

    // Build Obstacle Collision Boxes & O(1) Spatial Hash Grid (20x20 cells) for Zero-Latency Collision Checks
    const obstacleBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
    const cottageStepBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; topY: number }> = [];
    const GRID_COLS = 20;
    const GRID_ROWS = 20;
    const obstacleSpatialGrid: Array<Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>> = Array.from(
      { length: GRID_COLS * GRID_ROWS },
      () => []
    );

    const getSpatialCellCoords = (wx: number, wz: number): [number, number] => {
      const gx = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(((wx + 60) / 120) * GRID_COLS)));
      const gz = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(((wz + 54) / 108) * GRID_ROWS)));
      return [gx, gz];
    };

    const insertBoxIntoGrid = (b: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
      const [x0, z0] = getSpatialCellCoords(b.minX, b.minZ);
      const [x1, z1] = getSpatialCellCoords(b.maxX, b.maxZ);
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          obstacleSpatialGrid[gz * GRID_COLS + gx].push(b);
        }
      }
    };

    const syncObstacles = () => {
      obstacleBoxes.length = 0;
      cottageStepBoxes.length = 0;
      for (let i = 0; i < obstacleSpatialGrid.length; i++) {
        obstacleSpatialGrid[i].length = 0;
      }
      cottageEntries.forEach(({ group, artist, isCustomGlb }) => {
        if (isCustomGlb) return;
        const wx = group.position.x;
        const wz = group.position.z;
        const rx = artist.isGrand || artist.isCafe ? 0.72 : 0.62;
        const rz = artist.isGrand || artist.isCafe ? 0.62 : 0.52;
        const box = { minX: wx - rx, maxX: wx + rx, minZ: wz - rz, maxZ: wz + rz };
        obstacleBoxes.push(box);
        insertBoxIntoGrid(box);
        if (artist.isGrand) {
          cottageStepBoxes.push({ minX: wx - 0.78, maxX: wx + 0.78, minZ: wz - 0.66, maxZ: wz + 0.76, topY: 0.19 });
        } else if (artist.isCafe) {
          cottageStepBoxes.push({ minX: wx - 0.78, maxX: wx + 0.78, minZ: wz - 0.66, maxZ: wz + 0.78, topY: 0.185 });
        } else {
          cottageStepBoxes.push({ minX: wx - 0.66, maxX: wx + 0.66, minZ: wz - 0.56, maxZ: wz + 0.68, topY: 0.15 });
        }
      });
      customGlbBuildings.forEach(({ wx, wz }) => {
        const box = { minX: wx - 0.72, maxX: wx + 0.72, minZ: wz - 0.72, maxZ: wz + 0.72 };
        obstacleBoxes.push(box);
        insertBoxIntoGrid(box);
        cottageStepBoxes.push({ minX: wx - 0.76, maxX: wx + 0.76, minZ: wz - 0.74, maxZ: wz + 0.76, topY: 0.14 });
      });
      extraBuildingObstacles.forEach((ob) => {
        obstacleBoxes.push(ob);
        insertBoxIntoGrid(ob);
      });
      outerTrees.forEach(([wx, wz]) => {
        const box = { minX: wx - 0.42, maxX: wx + 0.42, minZ: wz - 0.42, maxZ: wz + 0.42 };
        obstacleBoxes.push(box);
        insertBoxIntoGrid(box);
      });
    };
    syncObstacles();

    const halfPlazaW = plazaW * 0.5;
    const halfPlazaD = plazaD * 0.5;
    const getPointTerrainHeight = (px: number, pz: number): number => {
      let h = 0.008; // Base beige road plane height (0.006 + 0.002 clearance)
      // 1) Central Plaza stepped platform (base curb: 0.08, inner gray deck: 0.11)
      if (Math.abs(px) <= halfPlazaW && Math.abs(pz) <= halfPlazaD) {
        h = Math.max(h, 0.082);
        if (Math.abs(px) <= halfPlazaW - 0.25 && Math.abs(pz) <= halfPlazaD - 0.25) {
          h = Math.max(h, 0.112);
        }
        if (Math.hypot(px, pz) <= 2.75) {
          h = Math.max(h, 0.232);
        }
        // 4 raised storybook corner lawn planter beds inside Central Plaza
        if (Math.abs(Math.abs(px) - 5.6) <= 2.05 && Math.abs(Math.abs(pz) - 4.9) <= 1.60) {
          h = Math.max(h, 0.236);
        }
      }
      // 2) 96 Surrounding District Blocks (outer sidewalk: 0.08, inner lawn slab: 0.11)
      const xPct = (px / WORLD_HALF_X) * 50 + 50;
      const zPct = (pz / WORLD_HALF_Z) * 50 + 50;
      if (xPct >= 0.9 && xPct <= 99.1 && zPct >= 0.9 && zPct <= 99.1) {
        const ci = Math.min(9, Math.max(0, Math.floor(xPct / 10)));
        const ri = Math.min(9, Math.max(0, Math.floor(zPct / 10)));
        if (!isCenterPlazaCell(ci, ri)) {
          const wx1 = toRawWorldX(blockColsPct[ci][0]);
          const wx2 = toRawWorldX(blockColsPct[ci][1]);
          const wz1 = toRawWorldZ(blockRowsPct[ri][0]);
          const wz2 = toRawWorldZ(blockRowsPct[ri][1]);
          if (px >= wx1 && px <= wx2 && pz >= wz1 && pz <= wz2) {
            h = Math.max(h, 0.082);
            if (px >= wx1 + 0.225 && px <= wx2 - 0.225 && pz >= wz1 + 0.225 && pz <= wz2 - 0.225) {
              h = Math.max(h, 0.112);
            }
          }
        }
      }
      // 3) Cottage entrance steps / terraces / decks
      for (let i = 0; i < cottageStepBoxes.length; i++) {
        const cb = cottageStepBoxes[i];
        if (px >= cb.minX && px <= cb.maxX && pz >= cb.minZ && pz <= cb.maxZ) {
          h = Math.max(h, cb.topY);
        }
      }
      return h;
    };

    const getTerrainHeight = (px: number, pz: number): number => {
      return Math.max(
        getPointTerrainHeight(px, pz),
        getPointTerrainHeight(px + 0.10, pz),
        getPointTerrainHeight(px - 0.10, pz),
        getPointTerrainHeight(px, pz + 0.10),
        getPointTerrainHeight(px, pz - 0.10)
      );
    };
    charRig.characterGroup.position.y = getTerrainHeight(charPosRef.current.x, charPosRef.current.z);

    const getBenchSupportHeight = (px: number, pz: number, curJumpY: number): number => {
      if (curJumpY < 0.2) return 0;
      for (let i = 0; i < benchObstacles.length; i++) {
        const b = benchObstacles[i];
        if (px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ) {
          return b.topY;
        }
      }
      return 0;
    };

    const isPositionBlocked = (nx: number, nz: number, curX: number, curZ: number, curJumpY: number): boolean => {
      // Central Plaza Fountain collision radius at (0, 0)
      if (Math.hypot(nx, nz) < 2.65) {
        if (Math.hypot(curX, curZ) >= 2.65 || Math.hypot(nx, nz) < Math.hypot(curX, curZ)) {
          return true;
        }
      }
      // O(1) Spatial Hash Grid lookup: check only the cell containing (nx, nz)
      const [gx, gz] = getSpatialCellCoords(nx, nz);
      const cellBoxes = obstacleSpatialGrid[gz * GRID_COLS + gx];
      for (let i = 0; i < cellBoxes.length; i++) {
        const b = cellBoxes[i];
        if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
          const wasInside = curX >= b.minX && curX <= b.maxX && curZ >= b.minZ && curZ <= b.maxZ;
          if (!wasInside) return true;
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          if (Math.hypot(nx - cx, nz - cz) < Math.hypot(curX - cx, curZ - cz)) return true;
        }
      }
      // Bench collision: blocks character when walking on the ground, allows climbing on top when jumping (curJumpY >= 0.22)!
      if (curJumpY < 0.22) {
        for (let i = 0; i < benchObstacles.length; i++) {
          const b = benchObstacles[i];
          if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
            const wasInside = curX >= b.minX && curX <= b.maxX && curZ >= b.minZ && curZ <= b.maxZ;
            if (!wasInside) return true;
            const cx = (b.minX + b.maxX) * 0.5;
            const cz = (b.minZ + b.maxZ) * 0.5;
            if (Math.hypot(nx - cx, nz - cz) < Math.hypot(curX - cx, curZ - cz)) return true;
          }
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
        const maxDist = isCompactMobileViewport() ? 11.8 : 10.4;
        const baseDist = isCompactMobileViewport() ? 7.6 : 5.2;
        wmOrbitRef.current.distance = Math.max(2.8, Math.min(maxDist, pinchStartOrbitDist * scale));
        const pct = Math.max(0.5, Math.min(1.8, baseDist / wmOrbitRef.current.distance));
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
        const boundX = 47.5;
        const boundZ = 41.5;

        const candX = Math.max(-boundX, Math.min(boundX, cPos.x + ndx * stepSpeed));
        if (!isPositionBlocked(candX, cPos.z, cPos.x, cPos.z, jumpY)) {
          cPos.x = candX;
        }
        const candZ = Math.max(-boundZ, Math.min(boundZ, cPos.z + ndz * stepSpeed));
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

      // Update Real-Time Player Location Pin on Bottom-Right Mini-Map via GPU transform: translate3d(x, y, 0) without layout reflow
      if (miniMapPinRef.current) {
        const mxPct = Math.max(3, Math.min(97, (cPos.x / WORLD_HALF_X) * 50 + 50));
        const mzPct = Math.max(3, Math.min(97, (cPos.z / WORLD_HALF_Z) * 50 + 50));
        const pinPx = (mxPct / 100) * cachedMiniMapW;
        const pinPy = (mzPct / 100) * cachedMiniMapH;
        miniMapPinRef.current.style.transform = `translate3d(${pinPx.toFixed(1)}px, ${pinPy.toFixed(1)}px, 0px) translate(-50%, -50%)`;
        if (miniMapCoordsRef.current) {
          const nextCoordText = `${Math.round(mxPct)}, ${Math.round(mzPct)}`;
          if (nextCoordText !== lastMiniMapCoordText) {
            lastMiniMapCoordText = nextCoordText;
            miniMapCoordsRef.current.textContent = nextCoordText;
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

      // Animate Central Plaza Fountain downward-flowing waterfalls & splash ripples
      fountainFlowTex.offset.y = (t * 1.85) % 1;
      for (let i = 0; i < fountainFallingRings.length; i++) {
        const item = fountainFallingRings[i];
        const prog = (t * 1.35 + item.phase) % 1; // 0 (top rim) -> 1 (bottom basin)
        if (item.tier === 'upper') {
          item.mesh.position.y = 1.78 - prog * 0.73;
          const rNow = 0.63 + prog * 0.25;
          item.mesh.scale.set(rNow, rNow, 1);
        } else {
          item.mesh.position.y = 1.02 - prog * 0.64;
          const rNow = 1.17 + prog * 0.39;
          item.mesh.scale.set(rNow, rNow, 1);
        }
      }
      for (let j = 0; j < fountainCascadeJets.length; j++) {
        const flowPulse = 0.95 + Math.sin(t * 7.5 - j * 0.6) * 0.12;
        fountainCascadeJets[j].scale.set(flowPulse, 1, flowPulse);
      }
      for (let r = 0; r < fountainRipples.length; r++) {
        const pulse = 1 + Math.sin(t * 3.8 - r * 1.1) * 0.05;
        fountainRipples[r].scale.set(pulse, pulse, 1);
      }

      oceanWaterTex.offset.x = (t * 0.028) % 1;
      oceanWaterTex.offset.y = (t * 0.014) % 1;
      for (let i = 0; i < riverWaves.length; i++) {
        riverWaves[i].mesh.position.x = riverWaves[i].baseX + Math.sin(t * 1.6 + i) * 0.22;
      }
      renderer.render(scene, camera);
    };
    animateMap();

    return () => {
      isSceneDisposed = true;
      cancelAnimationFrame(animId);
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
      leafLayerGeos.forEach((g) => g.dispose());
      batchedGeosToDispose.forEach((g) => g.dispose());
      disposeObject3D(scene);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [villageVisualKey, userVisualKey, playSfx]);

  return (
    <div className="relative w-full h-[calc(100vh-64px)] overflow-hidden bg-[#98cef6] select-none">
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

      {/* Bottom Right: Memoized Village Mini-Map with GPU translate3d Player Pin */}
      <MemoizedMiniMap
        miniMapPinRef={miniMapPinRef}
        miniMapCoordsRef={miniMapCoordsRef}
      />
    </div>
  );
});
WorldMapCanvas.displayName = 'WorldMapCanvas';
