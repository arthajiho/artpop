'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useUser } from '@/context/UserContext';
import {
  getStoredArtists,
  saveArtistsToStorage,
  fetchSingleArtistFromSupabase,
  upsertArtistToSupabase,
  isSupabaseConfigured,
} from '@/lib/supabase';
import { DEFAULT_CHAR_CUSTOM } from '@/lib/defaultCharCustom';
import { preloadCubeCoreAssets } from '@/lib/galleryInteriorV2';
import type { CharacterProfileTarget } from '@/components/worldmap/CharacterProfileModal';

const ArtistStudioModal = dynamic(
  () => import('@/components/artist/ArtistStudioModal').then((m) => m.ArtistStudioModal),
  { ssr: false }
);
const CharacterProfileModal = dynamic(
  () => import('@/components/worldmap/CharacterProfileModal').then((m) => m.CharacterProfileModal),
  { ssr: false }
);
const WardrobeModal = dynamic(
  () => import('@/components/common/WardrobeModal').then((m) => m.WardrobeModal),
  { ssr: false }
);

export const Navbar: React.FC = React.memo(() => {
  const { user, updateProfile, checkNicknameDuplicate, checkPhoneDuplicate, logout, deleteAccount, isSoundEnabled, toggleSound, addCoins, addDiamonds, playSfx } = useUser();
  const router = useRouter();
  const pathname = usePathname();

  const [isMyPageOpen, setIsMyPageOpen] = useState(false);
  const [isWithdrawConfirmOpen, setIsWithdrawConfirmOpen] = useState(false);
  const [withdrawStep, setWithdrawStep] = useState<'confirm' | 'password'>('confirm');
  const [withdrawPw, setWithdrawPw] = useState('');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [isMyProfileOpen, setIsMyProfileOpen] = useState(false);
  const [myProfileTarget, setMyProfileTarget] = useState<CharacterProfileTarget | null>(null);
  const [isWardrobeOpen, setIsWardrobeOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCurPw, setEditCurPw] = useState('');
  const [editNewPw, setEditNewPw] = useState('');
  const [editNewPwConfirm, setEditNewPwConfirm] = useState('');
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const [isNoticeError, setIsNoticeError] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const closeMyPageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyMyPageFieldsRef = useRef<Set<'name' | 'nickname' | 'email' | 'phone'>>(new Set());

  // Keep open MyPage modal synced live if the same account updates profile from another device (PC <-> Mobile)
  useEffect(() => {
    if (!isMyPageOpen || !user) return;
    if (!dirtyMyPageFieldsRef.current.has('name')) setEditName(user.name);
    if (!dirtyMyPageFieldsRef.current.has('nickname')) setEditNickname(user.nickname);
    if (!dirtyMyPageFieldsRef.current.has('email')) setEditEmail(user.email);
    if (!dirtyMyPageFieldsRef.current.has('phone')) setEditPhone(user.phone);
  }, [isMyPageOpen, user?.name, user?.nickname, user?.email, user?.phone]);

  useEffect(() => {
    return () => {
      if (closeMyPageTimerRef.current) {
        clearTimeout(closeMyPageTimerRef.current);
        closeMyPageTimerRef.current = null;
      }
    };
  }, []);

  const handleLogout = () => {
    playSfx('click');
    logout();
    router.push('/');
  };

  const handleAddCoins = () => {
    playSfx('gift');
    addCoins(1000);
  };

  const handleAddDiamonds = () => {
    playSfx('gift');
    addDiamonds(100);
  };

  const openMyPage = useCallback(() => {
    if (!user) return;
    playSfx('click');
    dirtyMyPageFieldsRef.current.clear();
    setEditName(user.name);
    setEditNickname(user.nickname);
    setEditEmail(user.email);
    setEditPhone(user.phone);
    setEditCurPw('');
    setEditNewPw('');
    setEditNewPwConfirm('');
    setUpdateNotice(null);
    setIsNoticeError(false);
    setIsMyProfileOpen(false);
    setIsMyPageOpen(true);
  }, [user, playSfx]);

  const openMyProfileModal = useCallback(() => {
    if (!user) return;
    playSfx('click');
    const allArtists = getStoredArtists();
    const myArt = allArtists.find(
      (a) => a.id === user.artistId || a.name === user.nickname || a.name === user.name
    );
    setMyProfileTarget({
      id: myArt?.id || user.artistId || '__SELF__',
      userId: user.id,
      name: user.nickname || user.name,
      buildingName:
        myArt?.buildingName ||
        user.buildingName ||
        `${user.nickname || user.name}의 ${user.isArtist ? '갤러리' : '큐브'}`,
      isUserRoom: myArt ? Boolean(myArt.isUserRoom) : !user.isArtist,
      isSelf: true,
      bio:
        myArt?.bio ||
        user.bio ||
        (user.isArtist
          ? '나만의 3D 코티지 갤러리에서 작품을 선보이는 작가입니다.'
          : '아직 등록된 프로필 소개가 없습니다.'),
      statement: myArt?.statement || user.statement || '방문을 환영합니다!',
      characterCustom: user.characterCustom || DEFAULT_CHAR_CUSTOM,
    });
    setIsMyProfileOpen(true);
  }, [user, playSfx]);

  const handleOpenMySpaceOrStudio = useCallback(async () => {
    if (!user) return;
    let targetCubeId = user.artistId;
    const allArtists = getStoredArtists();
    if (!targetCubeId) {
      const matched = allArtists.find(
        (a) =>
          Boolean(a.isUserRoom) === !user.isArtist &&
          (a.name === user.nickname || a.name === user.name)
      );
      if (matched) {
        targetCubeId = matched.id;
        updateProfile({ artistId: matched.id });
      }
    }
    if (targetCubeId) {
      const hasCachedRoom = allArtists.some((a) => a.id === targetCubeId);
      setIsStudioOpen(false);
      setIsMyPageOpen(false);
      setIsMyProfileOpen(false);
      if (pathname === `/gallery/${targetCubeId}`) {
        return;
      }
      preloadCubeCoreAssets();
      playSfx('enter');
      if (!hasCachedRoom) {
        const isReg = !user.isArtist;
        const fallbackRoom = {
          id: targetCubeId,
          userId: user.id,
          name: user.nickname || user.name,
          nickname: user.nickname,
          avatar: isReg ? '🏠' : '🎨',
          bio: user.bio || '',
          statement: user.statement || '방문을 환영합니다!',
          characterCustom: user.characterCustom,
          cubeDecor: user.cubeDecor,
          themeColor: 'auto',
          buildingType: 'atelier1',
          buildingName: user.buildingName || `${user.nickname || user.name}의 ${isReg ? '큐브' : '갤러리'}`,
          isUserRoom: isReg,
          hideFromWorldMap: true,
          coordinates: { x: 52, y: 62 },
          visitorCount: 1,
          artworks: [],
        };
        if (isSupabaseConfigured) {
          // 네트워크 대기로 클릭이 멈추지 않도록 즉시 이동하고, 서버에 없을 때만 백그라운드에서 생성
          fetchSingleArtistFromSupabase(targetCubeId)
            .then((remoteExisting) => {
              if (!remoteExisting) {
                const latest = getStoredArtists();
                if (!latest.some((a) => a.id === targetCubeId)) {
                  saveArtistsToStorage([...latest, fallbackRoom]);
                }
                if (!isReg) {
                  upsertArtistToSupabase(fallbackRoom);
                }
              }
            })
            .catch(() => {});
        } else {
          saveArtistsToStorage([...allArtists, fallbackRoom]);
        }
      } else if (isSupabaseConfigured) {
        fetchSingleArtistFromSupabase(targetCubeId).catch(() => {});
      }
      router.push(`/gallery/${targetCubeId}`);
      return;
    }
    playSfx('click');
    setIsMyPageOpen(false);
    setIsMyProfileOpen(false);
    setIsStudioOpen(true);
  }, [user, updateProfile, pathname, playSfx, router]);

  useEffect(() => {
    const onOpenMyAccountEdit = () => {
      openMyPage();
    };
    const onOpenMyStudio = () => {
      handleOpenMySpaceOrStudio();
    };
    window.addEventListener('oag-open-my-account-edit', onOpenMyAccountEdit);
    window.addEventListener('oag-open-my-studio', onOpenMyStudio);
    return () => {
      window.removeEventListener('oag-open-my-account-edit', onOpenMyAccountEdit);
      window.removeEventListener('oag-open-my-studio', onOpenMyStudio);
    };
  }, [openMyPage, handleOpenMySpaceOrStudio]);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSavingProfile) return;

    const cleanName = editName.trim();
    if (!cleanName) {
      setIsNoticeError(true);
      setUpdateNotice('성명(이름)을 입력해주세요.');
      return;
    }

    const cleanNickname = editNickname.trim();
    if (!cleanNickname) {
      setIsNoticeError(true);
      setUpdateNotice('활동 닉네임을 입력해주세요.');
      return;
    }

    const cleanEmail = editEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setIsNoticeError(true);
      setUpdateNotice('올바른 이메일 주소를 입력해주세요.');
      return;
    }

    const cleanPhone = editPhone.replace(/\D/g, '');
    const prevPhone = String(user.phone || '').replace(/\D/g, '');
    if (!/^010\d{8}$/.test(cleanPhone)) {
      setIsNoticeError(true);
      setUpdateNotice('핸드폰번호는 010으로 시작하는 숫자 11자리로 입력해주세요.');
      return;
    }

    const curPw = editCurPw.trim();
    const newPw = editNewPw.trim();
    const newPwConfirm = editNewPwConfirm.trim();

    if (curPw || newPw || newPwConfirm) {
      if (!curPw) {
        setIsNoticeError(true);
        setUpdateNotice('비밀번호를 변경하려면 현재 비밀번호를 입력해주세요.');
        return;
      }
      // Supabase 연결 시에는 타 기기에서 변경된 최신 비밀번호를 서버 RPC가 검증하므로 구 세션 pw 비교 생략
      if (!isSupabaseConfigured && user.pw && curPw !== user.pw) {
        setIsNoticeError(true);
        setUpdateNotice('현재 비밀번호가 일치하지 않습니다.');
        return;
      }
      if (!newPw) {
        setIsNoticeError(true);
        setUpdateNotice('새 비밀번호를 입력해주세요.');
        return;
      }
      if (newPw.length < 4) {
        setIsNoticeError(true);
        setUpdateNotice('새 비밀번호는 4자 이상으로 입력해주세요.');
        return;
      }
      if (newPw === curPw) {
        setIsNoticeError(true);
        setUpdateNotice('새 비밀번호는 현재 비밀번호와 다르게 입력해주세요.');
        return;
      }
      if (newPw !== newPwConfirm) {
        setIsNoticeError(true);
        setUpdateNotice('새 비밀번호와 새 비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }

    setIsSavingProfile(true);
    setUpdateNotice(null);
    setIsNoticeError(false);
    try {
      if (cleanNickname.toLowerCase() !== String(user.nickname || '').trim().toLowerCase()) {
        const nickDupErr = await checkNicknameDuplicate(cleanNickname, user.id);
        if (nickDupErr) {
          setIsNoticeError(true);
          setUpdateNotice(nickDupErr);
          return;
        }
      }

      if (cleanPhone !== prevPhone) {
        const phoneDupErr = await checkPhoneDuplicate(cleanPhone, Boolean(user.isArtist), user.id);
        if (phoneDupErr) {
          setIsNoticeError(true);
          setUpdateNotice(phoneDupErr);
          return;
        }
      }

      const payload: Partial<typeof user> = {
        name: cleanName,
        nickname: cleanNickname,
        email: cleanEmail,
        phone: cleanPhone,
      };
      if (newPw) {
        payload.pw = newPw;
      }

      const res = await updateProfile(payload, {
        currentPw: curPw || user.pw,
        requireRemoteSuccess: true,
      });

      if (!res.ok) {
        if (res.passwordChanged) {
          setEditCurPw('');
          setEditNewPw('');
          setEditNewPwConfirm('');
        }
        setIsNoticeError(true);
        setUpdateNotice(res.error || '회원 정보 저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }

      setEditCurPw('');
      setEditNewPw('');
      setEditNewPwConfirm('');
      if (myProfileTarget?.isSelf) {
        setMyProfileTarget((prev) =>
          prev
            ? {
                ...prev,
                name: cleanNickname,
              }
            : prev
        );
      }
      playSfx('gift');
      setIsNoticeError(false);
      setUpdateNotice(
        newPw
          ? '회원 정보 및 비밀번호가 성공적으로 수정되었습니다!'
          : '회원 정보가 성공적으로 수정되었습니다!'
      );

      if (closeMyPageTimerRef.current) clearTimeout(closeMyPageTimerRef.current);
      closeMyPageTimerRef.current = setTimeout(() => {
        closeMyPageTimerRef.current = null;
        setIsMyPageOpen(false);
      }, 1200);
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 h-16 bg-[#fffdfa] border-b border-[#e8ded1] px-6 flex items-center justify-between shadow-xs">
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href={user ? '/worldmap' : '/'}
              onClick={() => playSfx('click')}
              className="flex items-center gap-2.5 group"
            >
              <div className="w-9 h-9 rounded-2xl bg-[#34495e] border-2 border-[#1e2b37] text-white flex items-center justify-center font-bold text-base shadow-sm">
                🏡
              </div>
              <div>
                <span className="font-bold tracking-tight text-[#4a3525] text-base">
                  ART POP
                </span>
                <span className="hidden sm:inline-block ml-2 text-xs text-[#8c735e] font-normal">
                  온라인 문화 공간
                </span>
              </div>
            </Link>

            {pathname.startsWith('/gallery/') && (
              <div className="hidden md:flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-[#f3ede4] text-[#6b5340] border border-[#dfd4c5]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="font-medium">기획 전시실</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                playSfx('click');
                toggleSound();
              }}
              title="효과음"
              className="p-2.5 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-[#f3ede4] transition-colors"
            >
              <span className="text-sm">{isSoundEnabled ? '🔊' : '🔇'}</span>
            </button>

            {user ? (
              <>
                <div
                  className="flex items-center gap-1.5 bg-sky-50 text-sky-900 border border-sky-200 px-3 py-1.5 rounded-full text-xs font-semibold shadow-xs"
                  title="100 다이아 무료 충전"
                >
                  <span>💎</span>
                  <span>{(user.diamonds ?? 100).toLocaleString()} D</span>
                  <button
                    onClick={handleAddDiamonds}
                    className="ml-1 text-sky-700 hover:text-sky-950 font-normal underline text-[11px]"
                  >
                    +충전
                  </button>
                </div>

                <div
                  className="flex items-center gap-1.5 bg-[#fef3c7] text-[#78350f] border border-[#fde68a] px-3 py-1.5 rounded-full text-xs font-semibold shadow-xs"
                  title="1,000P 무료 충전"
                >
                  <span>✨</span>
                  <span>{user.coins.toLocaleString()} P</span>
                  <button
                    onClick={handleAddCoins}
                    className="ml-1 text-[#b45309] hover:text-[#78350f] font-normal underline text-[11px]"
                  >
                    +충전
                  </button>
                </div>

                <div className="flex items-center gap-2 pl-3 border-l border-[#e8ded1]">
                  <button
                    onClick={handleOpenMySpaceOrStudio}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#7c4f24] text-[#fff9e6] hover:bg-[#5e3a19] transition-all shadow-sm"
                  >
                    <span>
                      {user.artistId
                        ? '내 큐브 이동'
                        : user.isArtist
                        ? '내 갤러리 개설'
                        : '내 큐브 개설'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setIsWardrobeOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#fef3c7] hover:bg-[#fde68a] text-[#78350f] text-xs font-semibold border border-[#f5d08a] transition-all shadow-xs"
                  >
                    <span>내 옷장</span>
                  </button>

                  <button
                    onClick={openMyProfileModal}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f5efe6] hover:bg-[#ebdcc9] text-[#4a3525] text-xs font-semibold border border-[#d8c7b3] transition-all"
                  >
                    <span className="max-w-[80px] sm:max-w-[110px] truncate">{user.nickname}</span>
                    <span className="text-[10px] text-[#8c735e] hidden sm:inline">(내 프로필 창)</span>
                  </button>

                  <button
                    onClick={handleLogout}
                    title="로그아웃"
                    className="text-xs text-stone-400 hover:text-rose-600 ml-1 p-1 transition-colors"
                  >
                    로그아웃
                  </button>
                </div>
              </>
            ) : (
              <Link
                href="/"
                onClick={() => playSfx('click')}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shadow-sm transition-all"
              >
                <span>로그인</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* MY PAGE MODAL */}
      {isMyPageOpen && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="relative w-full max-w-md bg-white rounded-3xl p-7 sm:p-8 shadow-2xl border border-[#dfd4c5] text-stone-900">
            <button
              onClick={() => {
                if (closeMyPageTimerRef.current) {
                  clearTimeout(closeMyPageTimerRef.current);
                  closeMyPageTimerRef.current = null;
                }
                setIsMyPageOpen(false);
              }}
              className="absolute top-5 right-5 text-stone-400 hover:text-black"
            >
              ✕
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-[#fef3c7] border-2 border-[#f59e0b] flex items-center justify-center text-2xl font-bold">
                🍂
              </div>
              <div>
                <h3 className="font-bold text-base text-[#4a3525]">마이페이지 (회원 정보 수정)</h3>
                <p className="text-xs text-[#8c735e]">내 계정 정보와 활동 내역을 관리합니다.</p>
              </div>
            </div>

            <form onSubmit={handleUpdate} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-stone-600 mb-1">아이디 (수정 불가)</label>
                <input
                  type="text"
                  disabled
                  value={user.id}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-100 border border-stone-200 text-stone-500 cursor-not-allowed font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">성명 (이름)</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => {
                      dirtyMyPageFieldsRef.current.add('name');
                      setEditName(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">활동 닉네임</label>
                  <input
                    type="text"
                    required
                    value={editNickname}
                    onChange={(e) => {
                      dirtyMyPageFieldsRef.current.add('nickname');
                      setEditNickname(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">이메일</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => {
                    dirtyMyPageFieldsRef.current.add('email');
                    setEditEmail(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">핸드폰 번호</label>
                <input
                  type="tel"
                  required
                  value={editPhone}
                  onChange={(e) => {
                    dirtyMyPageFieldsRef.current.add('phone');
                    setEditPhone(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">현재 비밀번호</label>
                <input
                  type="password"
                  placeholder="비밀번호 변경 시 현재 비밀번호 입력"
                  value={editCurPw}
                  onChange={(e) => setEditCurPw(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">새 비밀번호</label>
                  <input
                    type="password"
                    placeholder="새 비밀번호 (4자 이상)"
                    value={editNewPw}
                    onChange={(e) => setEditNewPw(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">새 비밀번호 확인</label>
                  <input
                    type="password"
                    placeholder="새 비밀번호 확인"
                    value={editNewPwConfirm}
                    onChange={(e) => setEditNewPwConfirm(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setWithdrawStep('confirm');
                    setWithdrawPw('');
                    setWithdrawError(null);
                    setIsWithdrawConfirmOpen(true);
                  }}
                  className="text-[11px] font-medium text-stone-400 hover:text-rose-600 underline underline-offset-2 transition-colors"
                >
                  회원탈퇴
                </button>
              </div>

              {updateNotice && (
                <div
                  className={`p-2.5 rounded-xl border text-xs animate-fadeIn ${
                    isNoticeError
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {updateNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full py-3 px-4 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold shadow-md transition-all mt-2"
              >
                {isSavingProfile ? '저장 중...' : '정보 수정 완료'}
              </button>
            </form>

            {isWithdrawConfirmOpen && (
              <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/55 animate-fadeIn">
                <div className="w-full max-w-xs bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-2xl text-center">
                  {withdrawStep === 'confirm' ? (
                    <>
                      <h4 className="text-base font-bold text-[#4a3525] mb-2">회원탈퇴 하시겠습니까?</h4>
                      <p className="text-[11px] text-[#7c6552] leading-relaxed mb-5">
                        탈퇴 시 계정 정보가 삭제되며 복구할 수 없습니다.
                      </p>
                      <div className="flex gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setWithdrawPw('');
                            setWithdrawError(null);
                            setWithdrawStep('password');
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                        >
                          예, 탈퇴하기
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setIsWithdrawConfirmOpen(false);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5e4736] text-xs font-semibold"
                        >
                          취소
                        </button>
                      </div>
                    </>
                  ) : (
                    <form
                      onSubmit={async (ev) => {
                        ev.preventDefault();
                        if (isWithdrawing) return;
                        const cleanPw = withdrawPw.trim();
                        if (!cleanPw) {
                          setWithdrawError('비밀번호를 입력해주세요.');
                          return;
                        }
                        setWithdrawError(null);
                        setIsWithdrawing(true);
                        try {
                          playSfx('click');
                          const res = await deleteAccount(cleanPw);
                          if (!res.ok) {
                            setWithdrawError(res.error || '비밀번호가 일치하지 않거나 회원탈퇴 처리에 실패했습니다.');
                            return;
                          }
                          setIsWithdrawConfirmOpen(false);
                          setWithdrawStep('confirm');
                          setWithdrawPw('');
                          setIsMyPageOpen(false);
                          alert('회원탈퇴가 완료되었습니다.');
                          router.push('/');
                        } finally {
                          setIsWithdrawing(false);
                        }
                      }}
                    >
                      <h4 className="text-base font-bold text-[#4a3525] mb-1.5">비밀번호 확인</h4>
                      <p className="text-[11px] text-[#7c6552] leading-relaxed mb-4">
                        회원탈퇴를 진행하려면 현재 비밀번호를 입력해주세요.
                      </p>
                      <input
                        type="password"
                        autoFocus
                        placeholder="현재 비밀번호 입력"
                        value={withdrawPw}
                        onChange={(ev) => {
                          setWithdrawPw(ev.target.value);
                          if (withdrawError) setWithdrawError(null);
                        }}
                        className="w-full px-3.5 py-2.5 mb-3 rounded-xl bg-white border border-[#d8c7b3] focus:border-rose-500 outline-none text-xs text-stone-900"
                      />
                      {withdrawError && (
                        <div className="mb-3 p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] text-left">
                          {withdrawError}
                        </div>
                      )}
                      <div className="flex gap-2.5">
                        <button
                          type="submit"
                          disabled={isWithdrawing}
                          className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold"
                        >
                          {isWithdrawing ? '처리 중...' : '탈퇴 완료'}
                        </button>
                        <button
                          type="button"
                          disabled={isWithdrawing}
                          onClick={() => {
                            playSfx('click');
                            setIsWithdrawConfirmOpen(false);
                            setWithdrawStep('confirm');
                            setWithdrawPw('');
                            setWithdrawError(null);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5e4736] text-xs font-semibold"
                        >
                          취소
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* MY PROFILE MODAL (내 프로필 창) */}
      {isMyProfileOpen && user && (
        <CharacterProfileModal
          target={myProfileTarget}
          isSelf={Boolean(myProfileTarget?.isSelf)}
          onOpenMyPage={openMyPage}
          onSelectPerson={(person) =>
            setMyProfileTarget({
              ...person,
              isSelf: Boolean(
                user && (person.id === user.artistId || person.id === user.id || person.name === user.nickname)
              ),
            })
          }
          onUpdateOwnPoster={(updated) => {
            // updateProfile()이 DB + 로컬 artists 캐시 + oag-artists-updated 이벤트를 일괄 갱신하므로 중복 호출 생략
            updateProfile({
              buildingName: updated.buildingName,
              bio: updated.bio,
              statement: updated.statement,
            });
            if (myProfileTarget) {
              setMyProfileTarget({
                ...myProfileTarget,
                buildingName: updated.buildingName,
                bio: updated.bio,
                statement: updated.statement,
              });
            }
            playSfx('gift');
          }}
          onVisitSpace={(targetId) => {
            const isSelfVisit = Boolean(myProfileTarget?.isSelf || targetId === '__SELF__');
            setIsMyProfileOpen(false);
            if (isSelfVisit) {
              handleOpenMySpaceOrStudio();
              return;
            }
            playSfx('enter');
            router.push(`/gallery/${targetId}`);
          }}
          onClose={() => setIsMyProfileOpen(false)}
        />
      )}

      {/* MY WARDROBE MODAL (내 옷장 - 캐릭터 아이템 샵 & 착용) */}
      {user && isWardrobeOpen && (
        <WardrobeModal
          isOpen={isWardrobeOpen}
          onClose={() => setIsWardrobeOpen(false)}
        />
      )}

      {/* ARTIST STUDIO MODAL (Lazy-mounted ONLY when opened so login never mounts 104KB modal) */}
      {user && isStudioOpen && (
        <ArtistStudioModal
          isOpen={isStudioOpen}
          onClose={() => setIsStudioOpen(false)}
          targetArtistId={user.artistId}
          initialTab="shop"
        />
      )}
    </>
  );
});
Navbar.displayName = 'Navbar';
