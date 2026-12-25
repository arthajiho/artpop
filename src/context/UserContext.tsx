'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { UserProfile } from '@/types';
import { INITIAL_ARTISTS } from '@/lib/mockData';
import {
  fetchSingleProfileFromSupabase,
  verifyAccountPasswordInSupabase,
  loginProfileInSupabase,
  signupProfileInSupabase,
  checkSignupDuplicatesInSupabase,
  checkNicknameDuplicateInSupabase,
  checkPhoneDuplicateInSupabase,
  getStoredArtists,
  getCachedSingleArtist,
  saveArtistsToStorage,
  normalizePhoneDigits,
  normalizeArtistUuid,
  USER_ROOM_UUIDS,
  BUBBLE_GALLERY_UUID,
  VILLAGE_CAFE_UUID,
  VILLAGE_PLAZA_UUID,
  upsertProfileInSupabase,
  updateProfileInSupabase,
  adjustProfileCurrencyDeltaInSupabase,
  syncFollowNicknameInSupabase,
  ProfileUpdateResult,
  deleteProfileFromSupabase,
  subscribeProfileRealtime,
  startGlobalOnlinePresence,
  stopGlobalOnlinePresence,
  fetchSocialListsForMemberFromSupabase,
  saveStoredUserSocialLists,
  clearStoredUserSocialLists,
  clearSessionVisitedGalleries,
  subscribeUserFollowsRealtime,
  isSupabaseConfigured,
} from '@/lib/supabase';

interface UserContextType {
  user: UserProfile | null;
  isGuest: boolean;
  isAuthReady: boolean;
  login: (id: string, pw: string) => Promise<boolean>;
  checkSignupDuplicates: (params: {
    id: string;
    nickname: string;
    phone: string;
    isArtist?: boolean;
  }) => Promise<string | null>;
  checkNicknameDuplicate: (nickname: string, excludeUserId?: string) => Promise<string | null>;
  checkPhoneDuplicate: (phone: string, isArtist: boolean, excludeUserId?: string) => Promise<string | null>;
  signup: (userData: Omit<UserProfile, 'coins' | 'createdAt'>) => Promise<{ ok: boolean; error?: string }>;
  enterGuestMode: () => void;
  updateProfile: (
    updated: Partial<UserProfile>,
    options?: { currentPw?: string; requireRemoteSuccess?: boolean }
  ) => Promise<ProfileUpdateResult>;
  logout: () => void;
  deleteAccount: (password: string) => Promise<{ ok: boolean; error?: string }>;
  addCoins: (amount: number) => void;
  deductDiamonds: (amount: number) => boolean;
  addDiamonds: (amount: number) => void;
  isSoundEnabled: boolean;
  toggleSound: () => void;
  playSfx: (type: 'click' | 'enter' | 'cheer' | 'gift') => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

const USERS_DB_KEY = 'art_users_v4';
const CURRENT_USER_KEY = 'art_current_user_v4';
const SOUND_STORAGE_KEY = 'art_sound_enabled_v4';
const ACCOUNTS_RESET_KEY = 'art_all_users_artists_reset_2026_v3';
const ARTISTS_STORAGE_KEY = 'oag_artists_v7';

const DEFAULT_USERS: UserProfile[] = [];

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<UserProfile[]>(DEFAULT_USERS);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(false);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(true);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const soundEnabledRef = useRef<boolean>(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let active = true;
    try {
      // 기존 브라우저에 남아 있던 영구 로그인 키 제거 (창을 닫고 다시 열면 항상 로그인 창 표시)
      localStorage.removeItem(CURRENT_USER_KEY);

      // 1회성 전체 계정 및 기존 데모 작가 로컬 캐시 초기화
      if (localStorage.getItem(ACCOUNTS_RESET_KEY) !== 'done') {
        localStorage.removeItem(USERS_DB_KEY);
        localStorage.removeItem('art_friends_v1');
        localStorage.removeItem('oag_sponsorships_v2');
        sessionStorage.removeItem(CURRENT_USER_KEY);
        sessionStorage.removeItem('art_guest_mode_v1');
        sessionStorage.removeItem('oag_worldmap_return_state_v1');
        sessionStorage.removeItem('oag_worldmap_return_state_v2_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
        const defaultArtistIds = new Set(INITIAL_ARTISTS.map((a) => a.id));
        const savedArtistsRaw = localStorage.getItem(ARTISTS_STORAGE_KEY);
        if (savedArtistsRaw) {
          try {
            const parsedArtists = JSON.parse(savedArtistsRaw);
            if (Array.isArray(parsedArtists)) {
              const keptBuiltins = parsedArtists.filter(
                (a: { id?: string }) => a?.id && defaultArtistIds.has(a.id)
              );
              localStorage.setItem(
                ARTISTS_STORAGE_KEY,
                JSON.stringify(keptBuiltins.length > 0 ? keptBuiltins : INITIAL_ARTISTS)
              );
            }
          } catch {}
        }
        localStorage.setItem(ACCOUNTS_RESET_KEY, 'done');
      }

      const savedUsers = localStorage.getItem(USERS_DB_KEY);
      let loadedUsers: UserProfile[] = savedUsers ? JSON.parse(savedUsers) : [];
      if (!Array.isArray(loadedUsers)) {
        loadedUsers = [];
      }
      loadedUsers = loadedUsers.map((u) =>
        u && u.artistId ? { ...u, artistId: normalizeArtistUuid(u.artistId) } : u
      );
      setUsers(loadedUsers);

      // 로그인 세션은 sessionStorage에만 유지 -> 인터넷 창/탭을 닫고 다시 열면 자동으로 로그인 화면 표시
      const savedCurrentUser = sessionStorage.getItem(CURRENT_USER_KEY);
      let restoredUser: UserProfile | null = null;
      if (savedCurrentUser) {
        const rawCur: UserProfile | null = JSON.parse(savedCurrentUser);
        const parsedCur = rawCur && rawCur.artistId
          ? { ...rawCur, artistId: normalizeArtistUuid(rawCur.artistId) }
          : rawCur;
        if (parsedCur && parsedCur.id) {
          restoredUser = parsedCur;
          setUser(parsedCur);
          setIsGuest(false);
        } else {
          sessionStorage.removeItem(CURRENT_USER_KEY);
          setUser(null);
        }
      } else if (sessionStorage.getItem('art_guest_mode_v1') === 'true') {
        setIsGuest(true);
      }

      const savedSound = localStorage.getItem(SOUND_STORAGE_KEY);
      if (savedSound !== null) {
        const enabled = savedSound === 'true';
        setIsSoundEnabled(enabled);
        soundEnabledRef.current = enabled;
      }

      // 로그인된 본인 1명의 프로필만 Supabase에서 최신화 (전체 회원 개인정보 다운로드 차단)
      if (restoredUser?.id) {
        fetchSingleProfileFromSupabase(restoredUser.id, Boolean(restoredUser.isArtist)).then((remoteMatch) => {
          if (!active || !remoteMatch) return;
          setUsers((prev) => {
            const next = prev.some((u) => u.id === remoteMatch.id)
              ? prev.map((u) =>
                  u.id === remoteMatch.id
                    ? {
                        ...u,
                        ...remoteMatch,
                        artistField: remoteMatch.artistField ?? u.artistField,
                        snsLinks: remoteMatch.snsLinks ?? u.snsLinks,
                      }
                    : u
                )
              : [...prev, remoteMatch];
            try {
              localStorage.setItem(USERS_DB_KEY, JSON.stringify(next));
            } catch {}
            return next;
          });
          setUser((prevCur) => {
            if (!prevCur || prevCur.id !== remoteMatch.id) return prevCur;
            const safeRemoteNick = String(remoteMatch.nickname || '').trim();
            const safePrevNick = String(prevCur.nickname || '').trim();
            const preservedNick =
              safeRemoteNick && (safeRemoteNick !== '관람객' || !safePrevNick || safePrevNick === '관람객')
                ? safeRemoteNick
                : safePrevNick || remoteMatch.name || prevCur.name || prevCur.id;
            const synced = {
              ...prevCur,
              ...remoteMatch,
              nickname: preservedNick,
              artistField: remoteMatch.artistField ?? prevCur.artistField,
              snsLinks: remoteMatch.snsLinks ?? prevCur.snsLinks,
            };
            try {
              sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(synced));
            } catch {}
            return synced;
          });
        });
      }
    } catch (e) {
      console.warn('Failed to load storage data', e);
    } finally {
      setIsAuthReady(true);
    }
    return () => {
      active = false;
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // 1) Global real-time online presence (tracks current nickname/role cleanly without tearing down DB subscriptions)
  useEffect(() => {
    if (!user?.id) {
      stopGlobalOnlinePresence();
      return;
    }
    startGlobalOnlinePresence({
      userId: user.id,
      artistId: user.artistId,
      nickname: user.nickname || user.name || user.id,
      isArtist: Boolean(user.isArtist),
    });
  }, [user?.id, user?.isArtist, user?.artistId, user?.nickname, user?.name]);

  // Ensure global presence tears down cleanly if UserProvider unmounts
  useEffect(() => {
    return () => {
      stopGlobalOnlinePresence();
    };
  }, []);

  // 2) Subscribe to real-time Supabase profile/artist & follows updates (deferred 450ms after login so first 3D frames stay smooth)
  useEffect(() => {
    if (!user?.id) return;

    let activeFollowSync = true;
    let unsubFollows: (() => void) | null = null;
    let unsubscribe: (() => void) | null = null;

    const deferTimer = window.setTimeout(() => {
      if (!activeFollowSync) return;
      fetchSocialListsForMemberFromSupabase({
        userId: user.id,
        spaceId: user.artistId,
      }).then((remote) => {
        if (activeFollowSync && remote) {
          saveStoredUserSocialLists(user.id, remote);
        }
      });
      unsubFollows = subscribeUserFollowsRealtime(
        { id: user.id, artistId: user.artistId },
        () => {}
      );
      unsubscribe = subscribeProfileRealtime(
        user.id,
        (remoteProfile) => {
          const prev = userRef.current;
          if (!prev || prev.id !== remoteProfile.id) return;
          const safeRemoteNick = String(remoteProfile.nickname || '').trim();
          const safePrevNick = String(prev.nickname || '').trim();
          const preservedNick =
            safeRemoteNick && (safeRemoteNick !== '관람객' || !safePrevNick || safePrevNick === '관람객')
              ? safeRemoteNick
              : safePrevNick || remoteProfile.name || prev.name || prev.id;
          const next: UserProfile = {
            ...prev,
            ...remoteProfile,
            nickname: preservedNick,
            artistField: remoteProfile.artistField ?? prev.artistField,
            snsLinks: remoteProfile.snsLinks ?? prev.snsLinks,
          };
          userRef.current = next;
          setUser(next);
          try {
            sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(next));
          } catch {}
          // 타 기기에서 본인 프로필/닉네임/큐브 인테리어가 실제로 변경된 경우에만 로컬 디렉토리 캐시 및 3D 화면 동기화
          const targetCubeId = next.artistId ? normalizeArtistUuid(next.artistId) : '';
          if (targetCubeId) {
            const storedArtists = getStoredArtists();
            const nextDisplayNick = next.nickname || next.name || next.id;
            let changed = false;
            const nextArtists = storedArtists.map((a) => {
              if (normalizeArtistUuid(a.id) !== targetCubeId) return a;
              const nextBuilding = next.buildingName !== undefined ? next.buildingName : a.buildingName;
              const nextBio = next.bio ?? a.bio;
              const nextStmt = next.statement ?? a.statement;
              const nextField = next.artistField ?? a.artistField;
              const nextSns = next.snsLinks ?? a.snsLinks;
              const nextChar = next.characterCustom ?? a.characterCustom;
              const nextDecor = next.cubeDecor ?? a.cubeDecor;
              const diff =
                a.name !== nextDisplayNick ||
                a.nickname !== nextDisplayNick ||
                a.buildingName !== nextBuilding ||
                a.bio !== nextBio ||
                a.statement !== nextStmt ||
                a.artistField !== nextField ||
                JSON.stringify(a.snsLinks || null) !== JSON.stringify(nextSns || null) ||
                JSON.stringify(a.characterCustom || null) !== JSON.stringify(nextChar || null) ||
                JSON.stringify(a.cubeDecor || null) !== JSON.stringify(nextDecor || null);
              if (!diff) return a;
              changed = true;
              return {
                ...a,
                name: nextDisplayNick,
                nickname: nextDisplayNick,
                buildingName: nextBuilding,
                bio: nextBio,
                statement: nextStmt,
                artistField: nextField,
                snsLinks: nextSns,
                characterCustom: nextChar,
                cubeDecor: nextDecor,
              };
            });
            if (changed) {
              saveArtistsToStorage(nextArtists);
              window.dispatchEvent(new CustomEvent('oag-artists-updated'));
            }
          }
          setUsers((prevUsers) => {
            const nextUsers = prevUsers.some((u) => u.id === remoteProfile.id)
              ? prevUsers.map((u) =>
                  u.id === remoteProfile.id
                    ? {
                        ...u,
                        ...remoteProfile,
                        artistField: remoteProfile.artistField ?? u.artistField,
                        snsLinks: remoteProfile.snsLinks ?? u.snsLinks,
                      }
                    : u
                )
              : [...prevUsers, remoteProfile];
            try {
              localStorage.setItem(USERS_DB_KEY, JSON.stringify(nextUsers));
            } catch {}
            return nextUsers;
          });
        },
        Boolean(user.isArtist),
        () => {
          // 타 기기에서 계정이 삭제된 경우 즉시 로그아웃 처리
          stopGlobalOnlinePresence();
          userRef.current = null;
          setUser(null);
          setIsGuest(false);
          try {
            sessionStorage.removeItem(CURRENT_USER_KEY);
            localStorage.removeItem(CURRENT_USER_KEY);
          } catch {}
        }
      );
    }, 450);

    return () => {
      activeFollowSync = false;
      window.clearTimeout(deferTimer);
      unsubFollows?.();
      unsubscribe?.();
    };
  }, [user?.id, user?.isArtist, user?.artistId]);

  const login = useCallback(
    async (id: string, pw: string): Promise<boolean> => {
      const remoteRes = await loginProfileInSupabase(id, pw);
      if (remoteRes.status === 'ok') {
        const localMatch = users.find((u) => u.id === remoteRes.profile.id);
        const synced: UserProfile = localMatch
          ? {
              ...localMatch,
              ...remoteRes.profile,
              pw,
              artistField: remoteRes.profile.artistField ?? localMatch.artistField,
              snsLinks: remoteRes.profile.snsLinks ?? localMatch.snsLinks,
            }
          : { ...remoteRes.profile, pw };
        setUser(synced);
        setIsGuest(false);
        try {
          sessionStorage.removeItem('art_guest_mode_v1');
          sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
          sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
          sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
          sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
          sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(synced));
          localStorage.removeItem(CURRENT_USER_KEY);
        } catch {}
        setUsers((prev) => {
          const next = prev.some((u) => u.id === synced.id)
            ? prev.map((u) => (u.id === synced.id ? synced : u))
            : [...prev, synced];
          try {
            localStorage.setItem(USERS_DB_KEY, JSON.stringify(next));
          } catch {}
          return next;
        });
        return true;
      }

      // Supabase가 연결된 상태에서 서버 인증 실패('invalid')이면 구 비밀번호/삭제된 계정이 부활하지 않도록 로컬 폴백 차단
      if (isSupabaseConfigured && remoteRes.status === 'invalid') {
        return false;
      }

      const foundLocal = users.find((u) => u.id === id && u.pw === pw);
      if (foundLocal) {
        setUser(foundLocal);
        setIsGuest(false);
        sessionStorage.removeItem('art_guest_mode_v1');
        sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
        sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(foundLocal));
        localStorage.removeItem(CURRENT_USER_KEY);
        return true;
      }
      return false;
    },
    [users]
  );

  const checkLocalDuplicates = useCallback(
    (params: { id: string; nickname: string; phone: string; isArtist?: boolean }): string | null => {
      const targetId = params.id.trim().toLowerCase();
      const targetNick = params.nickname.trim().toLowerCase();
      const targetPhone = normalizePhoneDigits(params.phone);
      const targetIsArtist = Boolean(params.isArtist);

      for (const u of users) {
        if (!u) continue;
        if (targetId && String(u.id || '').trim().toLowerCase() === targetId) {
          return '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.';
        }
        if (targetNick && String(u.nickname || '').trim().toLowerCase() === targetNick) {
          return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
        }
        const uPhone = normalizePhoneDigits(u.phone || '');
        const uIsArtist = Boolean(u.isArtist);
        if (targetPhone && uPhone === targetPhone && uIsArtist === targetIsArtist) {
          return targetIsArtist
            ? '이미 작가 회원으로 가입된 핸드폰번호입니다.'
            : '이미 일반 회원으로 가입된 핸드폰번호입니다.';
        }
      }
      if (targetNick) {
        const localArtists = getStoredArtists();
        for (const a of localArtists) {
          if (!a || a.isPlaza || a.isCafe) continue;
          const aNick = String(a.nickname || a.name || '').trim().toLowerCase();
          if (aNick && aNick === targetNick) {
            return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
          }
        }
      }
      return null;
    },
    [users]
  );

  const checkNicknameDuplicate = useCallback(
    async (nickname: string, excludeUserId?: string): Promise<string | null> => {
      const targetNick = nickname.trim().toLowerCase();
      if (!targetNick) return null;
      const excludeLower = String(excludeUserId || '').trim().toLowerCase();
      const ownArtistId =
        excludeLower && user && String(user.id || '').trim().toLowerCase() === excludeLower
          ? user.artistId
          : undefined;

      // Supabase 연결 시 구 로컬 캐시(art_users_v4)로 인한 오탐 차단을 막고 서버 실시간 검증을 우선 적용
      if (isSupabaseConfigured) {
        return checkNicknameDuplicateInSupabase(nickname, excludeUserId, ownArtistId);
      }

      for (const u of users) {
        if (!u) continue;
        if (excludeLower && String(u.id || '').trim().toLowerCase() === excludeLower) continue;
        if (String(u.nickname || '').trim().toLowerCase() === targetNick) {
          return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
        }
      }
      const localArtists = getStoredArtists();
      for (const a of localArtists) {
        if (!a || a.isPlaza || a.isCafe) continue;
        if (ownArtistId && a.id === ownArtistId) continue;
        const aNick = String(a.nickname || a.name || '').trim().toLowerCase();
        if (aNick && aNick === targetNick) {
          return '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.';
        }
      }
      return null;
    },
    [users, user]
  );

  const checkPhoneDuplicate = useCallback(
    async (phone: string, isArtist: boolean, excludeUserId?: string): Promise<string | null> => {
      const targetPhone = normalizePhoneDigits(phone);
      if (!targetPhone) return null;
      if (isSupabaseConfigured) {
        return checkPhoneDuplicateInSupabase(phone, isArtist, excludeUserId);
      }
      const excludeLower = String(excludeUserId || '').trim().toLowerCase();
      for (const u of users) {
        if (!u) continue;
        if (excludeLower && String(u.id || '').trim().toLowerCase() === excludeLower) continue;
        if (Boolean(u.isArtist) !== Boolean(isArtist)) continue;
        if (normalizePhoneDigits(u.phone || '') === targetPhone) {
          return isArtist
            ? '이미 작가 회원으로 가입된 핸드폰번호입니다.'
            : '이미 일반 회원으로 가입된 핸드폰번호입니다.';
        }
      }
      return null;
    },
    [users]
  );

  const checkSignupDuplicates = useCallback(
    async (params: { id: string; nickname: string; phone: string; isArtist?: boolean }): Promise<string | null> => {
      if (isSupabaseConfigured) {
        const remoteRes = await checkSignupDuplicatesInSupabase(params);
        if (remoteRes.status !== 'ok' && remoteRes.status !== 'unavailable') {
          return remoteRes.message;
        }
        return null;
      }
      return checkLocalDuplicates(params);
    },
    [checkLocalDuplicates]
  );

  const signup = useCallback(
    async (userData: Omit<UserProfile, 'coins' | 'createdAt'>): Promise<{ ok: boolean; error?: string }> => {
      const cleanPhone = normalizePhoneDigits(userData.phone);
      if (!isSupabaseConfigured) {
        const localErr = checkLocalDuplicates({
          id: userData.id,
          nickname: userData.nickname,
          phone: cleanPhone,
          isArtist: Boolean(userData.isArtist),
        });
        if (localErr) {
          return { ok: false, error: localErr };
        }
      }

      const newUser: UserProfile = {
        ...userData,
        phone: cleanPhone,
        coins: 2000,
        diamonds: 100,
        createdAt: new Date().toISOString(),
      };

      // DB 트리거(trg_*_member_uniqueness)가 INSERT 시점에 원자적으로 중복 검증(23505)하므로 불필요한 사전 풀스캔 생략
      const remoteRes = await signupProfileInSupabase(newUser, { skipPrecheck: true });
      if (remoteRes.status === 'duplicate' || remoteRes.status === 'error') {
        return { ok: false, error: remoteRes.message || '회원가입 저장 중 오류가 발생했습니다.' };
      }

      const finalUser: UserProfile =
        remoteRes.status === 'ok'
          ? {
              ...newUser,
              ...remoteRes.profile,
              artistField: newUser.artistField ?? remoteRes.profile.artistField,
              snsLinks: newUser.snsLinks ?? remoteRes.profile.snsLinks,
            }
          : newUser;
      setUsers((prev) => {
        const updatedUsers = [...prev.filter((u) => u.id !== finalUser.id), finalUser];
        try {
          localStorage.setItem(USERS_DB_KEY, JSON.stringify(updatedUsers));
        } catch {}
        return updatedUsers;
      });
      setUser(finalUser);
      setIsGuest(false);
      try {
        sessionStorage.removeItem('art_guest_mode_v1');
        sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
        sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
        sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(finalUser));
        localStorage.removeItem(CURRENT_USER_KEY);
      } catch {}
      return { ok: true };
    },
    [checkLocalDuplicates]
  );

  const enterGuestMode = useCallback(() => {
    setUser(null);
    setIsGuest(true);
    sessionStorage.removeItem(CURRENT_USER_KEY);
    localStorage.removeItem(CURRENT_USER_KEY);
    try {
      sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
      sessionStorage.setItem('art_guest_mode_v1', 'true');
    } catch {}
  }, []);

  const updateProfile = useCallback(
    async (
      updated: Partial<UserProfile>,
      options?: { currentPw?: string; requireRemoteSuccess?: boolean }
    ): Promise<ProfileUpdateResult> => {
      const prevUser = userRef.current;
      if (!prevUser) {
        return { ok: false, error: '로그인 상태를 확인할 수 없습니다.' };
      }
      // Union-merge ownedItems when saving cubeDecor or characterCustom.wardrobe so PC/mobile purchases never overwrite each other
      const withMergedDecor: Partial<UserProfile> =
        updated.cubeDecor !== undefined
          ? {
              ...updated,
              cubeDecor: {
                ...updated.cubeDecor,
                ownedItems: Array.from(
                  new Set([
                    ...(prevUser.cubeDecor?.ownedItems || []),
                    ...(updated.cubeDecor.ownedItems || []),
                  ])
                ),
              },
            }
          : updated;
      const normalizedUpdated: Partial<UserProfile> =
        withMergedDecor.characterCustom?.wardrobe !== undefined
          ? {
              ...withMergedDecor,
              characterCustom: {
                ...withMergedDecor.characterCustom,
                wardrobe: {
                  ...withMergedDecor.characterCustom.wardrobe,
                  ownedItems: Array.from(
                    new Set([
                      ...(prevUser.characterCustom?.wardrobe?.ownedItems || []),
                      ...(withMergedDecor.characterCustom.wardrobe.ownedItems || []),
                    ])
                  ),
                },
              },
            }
          : withMergedDecor;
      const updatedUser = { ...prevUser, ...normalizedUpdated };
      const supabasePatch: Partial<UserProfile> = {
        ...normalizedUpdated,
        ...(normalizedUpdated.characterCustom !== undefined || normalizedUpdated.cubeDecor !== undefined
          ? {
              characterCustom: updatedUser.characterCustom,
              cubeDecor: updatedUser.cubeDecor,
            }
          : {}),
      };
      const effectiveCurrentPw = options?.currentPw ?? prevUser.pw;

      const commitLocalState = () => {
        // Re-merge against latest userRef.current so concurrent realtime updates (coins/diamonds/decor/wardrobe) during await are never clobbered
        const latestBase = userRef.current && userRef.current.id === prevUser.id ? userRef.current : prevUser;
        const mergedUser: UserProfile = {
          ...latestBase,
          ...normalizedUpdated,
          ...(normalizedUpdated.cubeDecor !== undefined
            ? {
                cubeDecor: {
                  ...normalizedUpdated.cubeDecor,
                  ownedItems: Array.from(
                    new Set([
                      ...(latestBase.cubeDecor?.ownedItems || []),
                      ...(normalizedUpdated.cubeDecor.ownedItems || []),
                    ])
                  ),
                },
              }
            : {}),
          ...(normalizedUpdated.characterCustom?.wardrobe !== undefined
            ? {
                characterCustom: {
                  ...normalizedUpdated.characterCustom,
                  wardrobe: {
                    ...normalizedUpdated.characterCustom.wardrobe,
                    ownedItems: Array.from(
                      new Set([
                        ...(latestBase.characterCustom?.wardrobe?.ownedItems || []),
                        ...(normalizedUpdated.characterCustom.wardrobe.ownedItems || []),
                      ])
                    ),
                  },
                },
              }
            : {}),
        };
        userRef.current = mergedUser;
        setUser(mergedUser);
        try {
          sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(mergedUser));
        } catch {}
        setUsers((prevUsers) => {
          const updatedUsers = prevUsers.map((u) => (u.id === prevUser.id ? mergedUser : u));
          try {
            localStorage.setItem(USERS_DB_KEY, JSON.stringify(updatedUsers));
          } catch {}
          return updatedUsers;
        });

        // Sync profile/greeting/cube-name/nickname/decor edits immediately to local artists cache & active 3D views
        // (DB의 public.artists는 위 updateProfileInSupabase가 정확한 실명/닉네임 컬럼으로 이미 갱신하므로 upsertArtistMetaToSupabase 재호출 금지!)
        const hasPublicMetaUpdate =
          updated.nickname !== undefined ||
          updated.name !== undefined ||
          updated.buildingName !== undefined ||
          updated.bio !== undefined ||
          updated.statement !== undefined ||
          updated.artistField !== undefined ||
          updated.snsLinks !== undefined ||
          updated.characterCustom !== undefined ||
          updated.cubeDecor !== undefined;

        if (hasPublicMetaUpdate && typeof window !== 'undefined') {
          const storedArtists = getStoredArtists();
          const targetArtistId = mergedUser.artistId ? normalizeArtistUuid(mergedUser.artistId) : '';
          const prevNickLower = String(prevUser.nickname || '').trim().toLowerCase();
          let matchedArtist: (typeof storedArtists)[number] | null = null;
          const nextArtists = storedArtists.map((a) => {
            const isMatch =
              (Boolean(targetArtistId) && normalizeArtistUuid(a.id) === targetArtistId) ||
              (Boolean(a.userId) && a.userId === prevUser.id) ||
              (!a.isPlaza &&
                !a.isCafe &&
                !a.isGrand &&
                Boolean(prevNickLower) &&
                (String(a.nickname || '').trim().toLowerCase() === prevNickLower ||
                  String(a.name || '').trim().toLowerCase() === prevNickLower));
            if (!isMatch) return a;
            const nextDisplayNick = mergedUser.nickname || mergedUser.name || a.nickname || a.name;
            const cachedSingle = getCachedSingleArtist(a.id);
            const preservedArtworks =
              Array.isArray(a.artworks) && a.artworks.length > 0
                ? a.artworks
                : Array.isArray(cachedSingle?.artworks) && cachedSingle.artworks.length > 0
                ? cachedSingle.artworks
                : a.artworks || [];
            const nextArtist = {
              ...a,
              artworks: preservedArtworks,
              name: nextDisplayNick,
              nickname: nextDisplayNick,
              ...(updated.buildingName !== undefined ? { buildingName: updated.buildingName } : {}),
              ...(updated.bio !== undefined ? { bio: updated.bio } : {}),
              ...(updated.statement !== undefined ? { statement: updated.statement } : {}),
              ...(updated.artistField !== undefined ? { artistField: updated.artistField } : {}),
              ...(updated.snsLinks !== undefined ? { snsLinks: updated.snsLinks } : {}),
              ...(updated.characterCustom !== undefined ? { characterCustom: mergedUser.characterCustom } : {}),
              ...(updated.cubeDecor !== undefined ? { cubeDecor: mergedUser.cubeDecor } : {}),
            };
            matchedArtist = nextArtist;
            return nextArtist;
          });
          if (matchedArtist) {
            saveArtistsToStorage(nextArtists);
          }
          window.dispatchEvent(new CustomEvent('oag-artists-updated'));
        }

        // 닉네임이나 큐브 이름이 바뀌면 follows 테이블의 표시 이름도 비동기 동기화 (기존 sponsorships 방명록은 유지)
        const nicknameChanged =
          updated.nickname !== undefined &&
          String(updated.nickname || '').trim() !== String(prevUser.nickname || '').trim();
        const buildingChanged =
          updated.buildingName !== undefined &&
          String(updated.buildingName || '').trim() !== String(prevUser.buildingName || '').trim();
        if (nicknameChanged || buildingChanged) {
          syncFollowNicknameInSupabase({
            userId: prevUser.id,
            spaceId: mergedUser.artistId,
            nickname: nicknameChanged ? mergedUser.nickname : undefined,
            buildingName: buildingChanged ? mergedUser.buildingName : undefined,
          });
        }
      };

      if (options?.requireRemoteSuccess) {
        const remoteRes = await updateProfileInSupabase(
          prevUser.id,
          supabasePatch,
          Boolean(updatedUser.isArtist),
          effectiveCurrentPw
        );
        if (!remoteRes.ok) {
          // 비밀번호만 먼저 변경되고 프로필 행 UPDATE가 실패한 경우 세션 캐시의 pw를 서버와 일치시킴
          if (remoteRes.passwordChanged && updated.pw) {
            const latestCur = userRef.current && userRef.current.id === prevUser.id ? userRef.current : prevUser;
            const pwSyncedUser = { ...latestCur, pw: updated.pw };
            userRef.current = pwSyncedUser;
            setUser(pwSyncedUser);
            try {
              sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(pwSyncedUser));
            } catch {}
            setUsers((prevUsers) => {
              const updatedUsers = prevUsers.map((u) => (u.id === prevUser.id ? pwSyncedUser : u));
              try {
                localStorage.setItem(USERS_DB_KEY, JSON.stringify(updatedUsers));
              } catch {}
              return updatedUsers;
            });
          }
          return remoteRes;
        }
        commitLocalState();
        return remoteRes;
      }

      commitLocalState();
      // 상태 업데이터 외부에서 1회만 호출 (React StrictMode 이중 DB 쓰기 방지)
      return updateProfileInSupabase(
        prevUser.id,
        supabasePatch,
        Boolean(updatedUser.isArtist),
        effectiveCurrentPw
      );
    },
    []
  );

  const broadcastCharacterLogout = useCallback((prevUser: UserProfile | null) => {
    if (typeof window === 'undefined') return;
    const prevUserId = prevUser?.id || '';
    const prevCubeId = prevUser?.artistId ? normalizeArtistUuid(prevUser.artistId) : '';
    try {
      // Remove logged-out user/artist from active cube LIVE badge list
      if (prevCubeId) {
        const raw = localStorage.getItem('oag_active_artist_cubes_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const next = parsed.filter((id: string) => id !== prevCubeId && id !== prevUser?.artistId);
            localStorage.setItem('oag_active_artist_cubes_v1', JSON.stringify(next));
          }
        }
      }
    } catch {}
    try {
      // Synchronously flush Realtime leave + Presence untrack BEFORE unmounting canvas
      window.dispatchEvent(new CustomEvent('artpop-force-leave', { detail: { userId: prevUserId } }));
    } catch {}
    if ('BroadcastChannel' in window && prevUserId) {
      try {
        const authBc = new BroadcastChannel('artpop-auth-sync');
        authBc.postMessage({ type: 'logout', userId: prevUserId });
        authBc.close();
      } catch {}
    }
  }, []);

  const logout = useCallback(() => {
    const prevUser = userRef.current;
    stopGlobalOnlinePresence();
    clearSessionVisitedGalleries();
    clearStoredUserSocialLists();
    broadcastCharacterLogout(prevUser);
    userRef.current = null;
    setUser(null);
    setIsGuest(false);
    try {
      sessionStorage.removeItem(CURRENT_USER_KEY);
      localStorage.removeItem(CURRENT_USER_KEY);
      sessionStorage.removeItem('art_guest_mode_v1');
      sessionStorage.removeItem('oag_worldmap_return_state_v1');
      sessionStorage.removeItem('oag_worldmap_return_state_v2_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
    } catch {}
  }, [broadcastCharacterLogout]);

  const deleteAccount = useCallback(async (password: string): Promise<{ ok: boolean; error?: string }> => {
    const cur = userRef.current;
    const targetId = cur?.id;
    const targetIsArtist = Boolean(cur?.isArtist);
    const cleanPw = String(password || '').trim();
    const targetCubeId = cur?.artistId ? normalizeArtistUuid(cur.artistId) : undefined;
    if (!targetId) return { ok: false, error: '로그인 상태를 확인할 수 없습니다.' };
    if (!cleanPw) return { ok: false, error: '비밀번호를 입력해주세요.' };

    // Verify entered password before deleting account
    if (isSupabaseConfigured) {
      const pwStatus = await verifyAccountPasswordInSupabase(targetId, cleanPw);
      if (pwStatus === 'invalid') {
        return { ok: false, error: '비밀번호가 일치하지 않습니다.' };
      }
      if (pwStatus === 'unavailable' && cur?.pw && cleanPw !== cur.pw) {
        return { ok: false, error: '비밀번호가 일치하지 않습니다.' };
      }
    } else if (cur?.pw && cleanPw !== cur.pw) {
      return { ok: false, error: '비밀번호가 일치하지 않습니다.' };
    }

    const remoteRes = await deleteProfileFromSupabase(targetId, targetIsArtist, cleanPw, targetCubeId);
    if (!remoteRes.ok) {
      return remoteRes;
    }
    stopGlobalOnlinePresence();
    clearSessionVisitedGalleries();
    clearStoredUserSocialLists(targetId);
    broadcastCharacterLogout(cur);
    if (
      targetCubeId &&
      !USER_ROOM_UUIDS.has(targetCubeId) &&
      targetCubeId !== VILLAGE_CAFE_UUID &&
      targetCubeId !== VILLAGE_PLAZA_UUID &&
      targetCubeId !== BUBBLE_GALLERY_UUID
    ) {
      try {
        const currentArtists = getStoredArtists();
        const pruned = currentArtists.filter((a) => a?.id !== targetCubeId);
        if (pruned.length !== currentArtists.length) {
          saveArtistsToStorage(pruned);
          window.dispatchEvent(new CustomEvent('oag-artists-updated'));
        }
      } catch {}
    }
    setUsers((prevUsers) => {
      const remaining = prevUsers.filter((u) => u.id !== targetId);
      try {
        localStorage.setItem(USERS_DB_KEY, JSON.stringify(remaining));
      } catch {}
      return remaining;
    });
    userRef.current = null;
    setUser(null);
    setIsGuest(false);
    try {
      sessionStorage.removeItem(CURRENT_USER_KEY);
      localStorage.removeItem(CURRENT_USER_KEY);
      sessionStorage.removeItem('art_guest_mode_v1');
      sessionStorage.removeItem('oag_worldmap_return_state_v1');
      sessionStorage.removeItem('oag_worldmap_return_state_v2_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v4_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v5_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v6_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v7_seoul');
      sessionStorage.removeItem('oag_worldmap_return_state_v8_seoul');
    } catch {}
    return { ok: true };
  }, [broadcastCharacterLogout]);

  const applyCurrencyDelta = useCallback(
    (delta: { coinsDelta?: number; diamondsDelta?: number }) => {
      const cur = userRef.current;
      if (!cur) return;
      const optimisticPatch: Partial<UserProfile> = {};
      if (typeof delta.coinsDelta === 'number' && delta.coinsDelta !== 0) {
        optimisticPatch.coins = Math.max(0, (cur.coins ?? 0) + delta.coinsDelta);
      }
      if (typeof delta.diamondsDelta === 'number' && delta.diamondsDelta !== 0) {
        optimisticPatch.diamonds = Math.max(0, (cur.diamonds ?? 100) + delta.diamondsDelta);
      }
      if (Object.keys(optimisticPatch).length === 0) return;
      const optimisticUser: UserProfile = { ...cur, ...optimisticPatch };
      userRef.current = optimisticUser;
      setUser(optimisticUser);
      try {
        sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(optimisticUser));
      } catch {}
      setUsers((prevUsers) => {
        const nextUsers = prevUsers.map((u) => (u.id === cur.id ? optimisticUser : u));
        try {
          localStorage.setItem(USERS_DB_KEY, JSON.stringify(nextUsers));
        } catch {}
        return nextUsers;
      });
      // Commit against authoritative Supabase balance so concurrent PC + Mobile transactions never overwrite each other
      adjustProfileCurrencyDeltaInSupabase(cur.id, Boolean(cur.isArtist), delta).then((res) => {
        if (!res.ok) return;
        const latest = userRef.current;
        if (!latest || latest.id !== cur.id) return;
        const serverPatch: Partial<UserProfile> = {};
        if (typeof res.coins === 'number') serverPatch.coins = res.coins;
        if (typeof res.diamonds === 'number') serverPatch.diamonds = res.diamonds;
        if (Object.keys(serverPatch).length === 0) return;
        const syncedUser: UserProfile = { ...latest, ...serverPatch };
        userRef.current = syncedUser;
        setUser(syncedUser);
        try {
          sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(syncedUser));
        } catch {}
      });
    },
    []
  );

  const addCoins = useCallback(
    (amount: number) => {
      if (!amount) return;
      applyCurrencyDelta({ coinsDelta: amount });
    },
    [applyCurrencyDelta]
  );

  const addDiamonds = useCallback(
    (amount: number) => {
      if (!amount) return;
      applyCurrencyDelta({ diamondsDelta: amount });
    },
    [applyCurrencyDelta]
  );

  const deductDiamonds = useCallback(
    (amount: number): boolean => {
      const cur = userRef.current;
      const curDia = cur?.diamonds ?? 100;
      if (!cur || curDia < amount) return false;
      applyCurrencyDelta({ diamondsDelta: -amount });
      return true;
    },
    [applyCurrencyDelta]
  );

  const toggleSound = useCallback(() => {
    setIsSoundEnabled((prev) => {
      const next = !prev;
      soundEnabledRef.current = next;
      try {
        localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const playSfx = useCallback((type: 'click' | 'enter' | 'cheer' | 'gift') => {
    if (!soundEnabledRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (type === 'click') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
      } else if (type === 'enter') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.06);
          gain.gain.setValueAtTime(0.15, ctx.currentTime + idx * 0.06);
          gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + idx * 0.06 + 0.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.06);
          osc.stop(ctx.currentTime + idx * 0.06 + 0.18);
        });
      } else if (type === 'gift' || type === 'cheer') {
        [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.05);
          gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.05 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.05);
          osc.stop(ctx.currentTime + idx * 0.05 + 0.3);
        });
      }
    } catch {}
  }, []);

  const contextValue = useMemo(
    () => ({
      user,
      isGuest,
      isAuthReady,
      login,
      checkSignupDuplicates,
      checkNicknameDuplicate,
      checkPhoneDuplicate,
      signup,
      enterGuestMode,
      updateProfile,
      logout,
      deleteAccount,
      addCoins,
      deductDiamonds,
      addDiamonds,
      isSoundEnabled,
      toggleSound,
      playSfx,
    }),
    [user, isGuest, isAuthReady, login, checkSignupDuplicates, checkNicknameDuplicate, checkPhoneDuplicate, signup, enterGuestMode, updateProfile, logout, deleteAccount, addCoins, deductDiamonds, addDiamonds, isSoundEnabled, toggleSound, playSfx]
  );

  return <UserContext.Provider value={contextValue}>{children}</UserContext.Provider>;
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) throw new Error('useUser must be used within UserProvider');
  return context;
};
