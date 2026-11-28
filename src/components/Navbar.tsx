'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useUser } from '@/context/UserContext';
import { ArtistStudioModal } from '@/components/artist/ArtistStudioModal';
import { Volume2, VolumeX, Sparkles, LogOut, Palette, Building2, User, X } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, updateProfile, logout, isSoundEnabled, toggleSound, addCoins, playSfx } = useUser();
  const router = useRouter();
  const pathname = usePathname();

  const [isMyPageOpen, setIsMyPageOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNewPw, setEditNewPw] = useState('');
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);

  const handleLogout = () => {
    playSfx('click');
    logout();
    router.push('/');
  };

  const handleAddCoins = () => {
    playSfx('gift');
    addCoins(1000);
  };

  const openMyPage = () => {
    if (!user) return;
    playSfx('click');
    setEditName(user.name);
    setEditNickname(user.nickname);
    setEditEmail(user.email);
    setEditPhone(user.phone);
    setEditNewPw('');
    setUpdateNotice(null);
    setIsMyPageOpen(true);
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const payload: any = {
      name: editName.trim(),
      nickname: editNickname.trim(),
      email: editEmail.trim(),
      phone: editPhone.trim(),
    };
    if (editNewPw.trim()) {
      payload.pw = editNewPw.trim();
    }

    updateProfile(payload);
    playSfx('gift');
    setUpdateNotice('회원 정보가 성공적으로 수정되었습니다!');

    setTimeout(() => {
      setIsMyPageOpen(false);
    }, 1200);
  };

  const isLoginPage = pathname === '/';

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200 px-5 py-2.5 transition-all shadow-xs">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={user ? '/worldmap' : '/'}
              onClick={() => playSfx('click')}
              className="flex items-center gap-2 group"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-400 text-stone-900 border-2 border-amber-600 flex items-center justify-center font-bold text-sm shadow">
                🍁
              </div>
              <div>
                <span className="font-bold tracking-tight text-stone-900 text-sm md:text-base">
                  MAPLE ART CITY
                </span>
                <span className="hidden sm:inline-block ml-1.5 text-xs text-stone-400 font-normal">
                  온라인 갤러리
                </span>
              </div>
            </Link>

            {pathname.startsWith('/gallery/') && (
              <div className="hidden md:flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-stone-100 text-stone-600 border border-stone-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>화이트 & 라이트 그레이 기획 전시실</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => {
                playSfx('click');
                toggleSound();
              }}
              title={isSoundEnabled ? '효과음 끄기' : '효과음 켜기'}
              className="p-2 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
            >
              {isSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
            </button>

            {user ? (
              <>
                <button
                  onClick={() => {
                    playSfx('click');
                    setIsStudioOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#7c4f24] text-[#fff9e6] hover:bg-[#5e3a19] transition-all shadow-sm"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>
                    {user.isArtist
                      ? '작가 스튜디오 (작품·위치)'
                      : user.artistId
                      ? '🏠 내 큐브 설정'
                      : '🏠 내 큐브 개설'}
                  </span>
                </button>

                {pathname !== '/worldmap' && (
                  <Link
                    href="/worldmap"
                    onClick={() => playSfx('click')}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-stone-900 text-white hover:bg-stone-800 transition-all shadow-sm"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>시티 로드맵</span>
                  </Link>
                )}

                <div
                  className="flex items-center gap-1.5 bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-full text-xs font-semibold shadow-xs"
                  title="후원용 토큰 (클릭 시 1,000P 충전)"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>{user.coins.toLocaleString()} P</span>
                  <button
                    onClick={handleAddCoins}
                    className="ml-0.5 hover:text-amber-950 font-normal underline text-[10px]"
                  >
                    +충전
                  </button>
                </div>

                <div className="flex items-center gap-2 pl-2 border-l border-stone-200">
                  <button
                    onClick={openMyPage}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold border border-stone-300 transition-all"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span className="max-w-[80px] sm:max-w-[110px] truncate">{user.nickname}</span>
                    <span className="text-[10px] text-stone-500 hidden sm:inline">(마이페이지)</span>
                  </button>

                  <button
                    onClick={handleLogout}
                    title="로그아웃"
                    className="p-1 rounded text-stone-400 hover:text-rose-600 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : !isLoginPage ? (
              <Link
                href="/"
                onClick={() => playSfx('click')}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800"
              >
                로그인
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {/* MY PAGE MODAL */}
      {isMyPageOpen && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div className="relative w-full max-w-md bg-white rounded-3xl p-7 shadow-2xl border border-stone-200 text-stone-900">
            <button
              onClick={() => setIsMyPageOpen(false)}
              className="absolute top-5 right-5 text-stone-400 hover:text-black p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-amber-400 border-2 border-amber-600 flex items-center justify-center text-xl font-bold">
                🍁
              </div>
              <div>
                <h3 className="font-bold text-base text-stone-900">마이페이지 (회원 정보 수정)</h3>
                <p className="text-xs text-stone-500">내 계정 정보와 활동 내역을 관리합니다.</p>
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
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">활동 닉네임</label>
                  <input
                    type="text"
                    required
                    value={editNickname}
                    onChange={(e) => setEditNickname(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">이메일</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">핸드폰 번호</label>
                <input
                  type="tel"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">새 비밀번호 (변경 시에만 입력)</label>
                <input
                  type="password"
                  placeholder="기존 비밀번호 유지 시 비워두세요"
                  value={editNewPw}
                  onChange={(e) => setEditNewPw(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none"
                />
              </div>

              {updateNotice && (
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs animate-fadeIn">
                  {updateNotice}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold shadow-md transition-all mt-2"
              >
                정보 수정 완료
              </button>
            </form>
          </div>
        </div>
      )}
      {/* ARTIST STUDIO MODAL */}
      {user && (
        <ArtistStudioModal
          isOpen={isStudioOpen}
          onClose={() => setIsStudioOpen(false)}
          targetArtistId={user.artistId}
        />
      )}
    </>
  );
};
