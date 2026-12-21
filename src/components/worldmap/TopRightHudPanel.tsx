'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Artist } from '@/types';
import { useUser } from '@/context/UserContext';
import {
  fetchSingleArtistFromSupabase,
  getStoredUserSocialLists,
  isMemberOnlineNow,
  isTargetInFollowingList,
  normalizeArtistUuid,
  subscribeGlobalOnlineMembers,
  toggleFollowInSupabase,
} from '@/lib/supabase';
import { normalizeSeoulPlotCode } from '@/lib/seoulCollision';
import {
  CharacterProfileModal,
  CharacterProfileTarget,
} from '@/components/worldmap/CharacterProfileModal';
import { MonthlyRankingModal } from '@/components/worldmap/MonthlyRankingModal';

export interface FriendEntry {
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

export interface TopRightHudPanelProps {
  artists: Artist[];
  isLoggedIn?: boolean;
  listenGlobalProfileEvent?: boolean;
  onEnterGallery: (artist: Artist) => void;
  onEnterRandomUserRoom: () => void;
  onEnterRandomArtistRoom: () => void;
}

export const TopRightHudPanel = React.memo<TopRightHudPanelProps>(
  ({
    artists,
    isLoggedIn = false,
    listenGlobalProfileEvent = false,
    onEnterGallery,
    onEnterRandomUserRoom,
    onEnterRandomArtistRoom,
  }) => {
    const { user, playSfx } = useUser();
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
      if (!isFriendsOpen) return;
      return subscribeGlobalOnlineMembers(() => {
        setOnlineVersion((v) => v + 1);
      });
    }, [isFriendsOpen]);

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
      if (!listenGlobalProfileEvent) return;
      const onOpenCharProfile = (ev: Event) => {
        const customEv = ev as CustomEvent<CharacterProfileTarget>;
        if (customEv.detail) {
          setSelectedCharProfile(customEv.detail);
        }
      };
      window.addEventListener('oag-open-char-profile', onOpenCharProfile);
      return () => window.removeEventListener('oag-open-char-profile', onOpenCharProfile);
    }, [listenGlobalProfileEvent]);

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
      setIsFriendsOpen(false);
      const isSelfVisit =
        friendId === '__SELF__' ||
        Boolean(user && (friendId === user.id || (user.artistId && normalizeArtistUuid(friendId) === normalizeArtistUuid(user.artistId))));
      const resolvedId = isSelfVisit && user?.artistId ? normalizeArtistUuid(user.artistId) : friendId;
      if (!resolvedId || resolvedId === '__SELF__') {
        const selfMatch = user
          ? artists.find(
              (a) =>
                (a.userId && a.userId === user.id) ||
                (!a.isPlaza && !a.isCafe && !a.isGrand && (a.nickname === user.nickname || a.name === user.nickname))
            )
          : undefined;
        if (selfMatch) {
          onEnterGallery(selfMatch);
        }
        return;
      }
      const normResolvedId = normalizeArtistUuid(resolvedId);
      const target = artists.find((a) => a.id === resolvedId || normalizeArtistUuid(a.id) === normResolvedId);
      if (target) {
        onEnterGallery(target);
        return;
      }
      // 네트워크 대기 없이 즉시 해당 큐브로 이동하며 백그라운드에서 단건 프리페치 시작
      fetchSingleArtistFromSupabase(normResolvedId).catch(() => {});
      onEnterGallery({
        id: normResolvedId,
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
          (a.plotCode || '').toLowerCase().includes(q) ||
          (Boolean(normCode) && normalizeSeoulPlotCode(a.plotCode) === normCode) ||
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
                        setSearchTerm('');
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
                          <span>{res.isPlaza || res.isCafe ? res.name : res.nickname || res.name}</span>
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
          onVisitSpace={(targetId) => {
            setSelectedCharProfile(null);
            setIsRankingOpen(false);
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
TopRightHudPanel.displayName = 'TopRightHudPanel';
