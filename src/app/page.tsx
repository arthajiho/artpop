'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/context/UserContext';
import { Artist, Artwork, CharacterCustom } from '@/types';
import { getStoredArtists, saveArtistsToStorage } from '@/lib/supabase';
import { CharacterCustomizerCard, DEFAULT_CHAR_CUSTOM } from '@/components/auth/CharacterCustomizerCard';
import { ArrowRight, AlertCircle, Palette, MapPin, Upload } from 'lucide-react';

const SAMPLE_ART_IMAGES = [
  {
    label: '푸른 밤 추상',
    url: 'https://images.unsplash.com/photo-1547891654-e66ed7ebb968?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '황금빛 물결',
    url: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '따스한 꽃 정물',
    url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?q=80&w=1000&auto=format&fit=crop',
  },
];

const ROOF_COLOR_OPTIONS = ['#2b3c53', '#2c4c3e', '#5c2d24', '#333842', '#3b2d54', '#6d3b47'];

export default function LoginPage() {
  const router = useRouter();
  const { user, login, signup, playSfx } = useUser();

  const [activeTab, setActiveTab] = useState<'login' | 'signup' | 'artist_signup'>('login');
  const redirectTargetRef = useRef<string | null>(null);

  // Login inputs
  const [loginId, setLoginId] = useState('admin');
  const [loginPw, setLoginPw] = useState('1234');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Signup inputs
  const [suId, setSuId] = useState('');
  const [suPw, setSuPw] = useState('');
  const [suName, setSuName] = useState('');
  const [suNickname, setSuNickname] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPhone, setSuPhone] = useState('');
  const [charCustom, setCharCustom] = useState<CharacterCustom>(DEFAULT_CHAR_CUSTOM);
  const [signupError, setSignupError] = useState<string | null>(null);

  // Artist Signup inputs
  const [artId, setArtId] = useState('');
  const [artPw, setArtPw] = useState('');
  const [artName, setArtName] = useState('');
  const [artNickname, setArtNickname] = useState('');
  const [artEmail, setArtEmail] = useState('');
  const [artPhone, setArtPhone] = useState('');
  const [artBuildingName, setArtBuildingName] = useState('');
  const [artRoofColor, setArtRoofColor] = useState('#2b3c53');
  const [artBio, setArtBio] = useState('');
  const [artStatement, setArtStatement] = useState('');
  const [artMapX, setArtMapX] = useState(52);
  const [artMapY, setArtMapY] = useState(62);
  const [artFirstTitle, setArtFirstTitle] = useState('나의 첫 번째 전시작');
  const [artFirstMedium, setArtFirstMedium] = useState('Oil on canvas');
  const [artFirstImg, setArtFirstImg] = useState(SAMPLE_ART_IMAGES[0].url);
  const [artFirstWall, setArtFirstWall] = useState<'north' | 'east' | 'west'>('north');
  const [artFirstWallPos, setArtFirstWallPos] = useState<number>(0);
  const [artistError, setArtistError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      router.push(redirectTargetRef.current || '/worldmap');
    }
  }, [user, router]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const success = login(loginId.trim(), loginPw.trim());
    if (success) {
      playSfx('enter');
      router.push('/worldmap');
    } else {
      setLoginError('아이디 또는 비밀번호가 일치하지 않습니다.');
    }
  };

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);
    const success = signup({
      id: suId.trim(),
      pw: suPw.trim(),
      name: suName.trim(),
      nickname: suNickname.trim(),
      email: suEmail.trim(),
      phone: suPhone.trim(),
      characterCustom: charCustom,
    });

    if (success) {
      playSfx('gift');
      alert(`회원가입이 완료되었습니다!\n환영합니다, ${suNickname}님! (후원금 2,000P 지급)`);
      router.push('/worldmap');
    } else {
      setSignupError('이미 존재하는 아이디입니다.');
    }
  };

  const handleMiniMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(Math.min(88, Math.max(12, ((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.round(Math.min(82, Math.max(22, ((e.clientY - rect.top) / rect.height) * 100)));
    setArtMapX(xPct);
    setArtMapY(yPct);
    playSfx('click');
  };

  const handleArtistImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setArtFirstImg(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleArtistSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setArtistError(null);

    const newArtistId = `artist-${Date.now()}`;
    const safeWallPos =
      artFirstWall === 'north'
        ? artFirstWallPos
        : Math.max(-0.15, Math.min(0.75, artFirstWallPos));

    const firstArtwork: Artwork = {
      id: `art-${Date.now()}-1`,
      artistId: newArtistId,
      title: artFirstTitle.trim() || '나의 첫 번째 전시작',
      year: '2026',
      medium: artFirstMedium.trim() || 'Mixed media on canvas',
      dimensions: '110 x 130 cm',
      description: '작가 등록과 함께 갤러리에 처음 걸린 대표 작품입니다.',
      imageUrl: artFirstImg.trim() || SAMPLE_ART_IMAGES[0].url,
      wall: artFirstWall,
      wallPosition: safeWallPos,
      widthMeter: 1.45,
      heightMeter: 1.65,
      sponsorshipCount: { bouquet: 0, pot: 0, coffee: 0, paint: 0 },
    };

    const newArtist: Artist = {
      id: newArtistId,
      name: artName.trim(),
      nickname: artNickname.trim(),
      avatar: '🎨',
      bio: artBio.trim() || '나만의 3D 코티지 갤러리에서 작품을 선보이는 작가입니다.',
      statement: artStatement.trim() || '공간을 거닐며 작품이 전하는 이야기를 자유롭게 느껴보세요.',
      themeColor: artRoofColor,
      buildingType: 'wooden_atelier',
      buildingName: artBuildingName.trim(),
      coordinates: { x: artMapX, y: artMapY },
      visitorCount: 1,
      artworks: [firstArtwork],
    };

    const nextTarget = `/gallery/${newArtistId}?studio=1`;
    redirectTargetRef.current = nextTarget;

    const success = signup({
      id: artId.trim(),
      pw: artPw.trim(),
      name: artName.trim(),
      nickname: artNickname.trim(),
      email: artEmail.trim(),
      phone: artPhone.trim(),
      isArtist: true,
      artistId: newArtistId,
      characterCustom: charCustom,
    });

    if (!success) {
      redirectTargetRef.current = null;
      setArtistError('이미 존재하는 아이디입니다.');
      return;
    }

    const existing = getStoredArtists();
    saveArtistsToStorage([...existing, newArtist]);

    playSfx('gift');
    alert(
      `작가 등록 및 갤러리 개설이 완료되었습니다!\n'${newArtist.buildingName}' 갤러리로 이동하여 추가 작품 등록 및 위치를 관리하세요.`
    );
    router.push(nextTarget);
  };

  return (
    <div className="relative min-h-screen flex items-start justify-center p-4 sm:py-8 bg-[#f7f2ea] text-stone-900 select-none overflow-y-auto">
      <div
        className={`relative z-10 w-full ${
          activeTab !== 'login' ? 'max-w-lg' : 'max-w-md'
        } bg-white rounded-3xl p-7 sm:p-9 shadow-xl border border-[#e8ded1] animate-fadeIn my-auto`}
      >
        {/* Header */}
        <div className="text-center mb-5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold mb-3 border border-amber-300">
            🍁 Autumn Cottage Online Gallery
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
            {activeTab === 'login'
              ? '갤러리 로그인'
              : activeTab === 'signup'
              ? '신규 회원가입'
              : '작가 등록 & 갤러리 개설'}
          </h1>
          <p className="text-xs text-stone-500 mt-1.5">
            {activeTab === 'login'
              ? '아이디와 비밀번호를 입력하고 가을 코티지 아트 시티에 입장하세요.'
              : activeTab === 'signup'
              ? '필수 정보를 입력하여 관람객 패스를 발급받으세요.'
              : '작가 계정과 로드맵 갤러리 위치, 첫 전시 작품을 한 번에 등록하세요.'}
          </p>
        </div>

        {/* Top Tab Toggle (로그인 / 회원가입) */}
        <div className="flex rounded-xl bg-stone-100 p-1 mb-5 border border-stone-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setActiveTab('login');
            }}
            className={`flex-1 py-2 rounded-lg transition-all ${
              activeTab === 'login' ? 'bg-white shadow-xs text-stone-900' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            로그인
          </button>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setActiveTab('signup');
            }}
            className={`flex-1 py-2 rounded-lg transition-all ${
              activeTab === 'signup' ? 'bg-white shadow-xs text-stone-900' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            회원가입
          </button>
        </div>

        {/* LOGIN FORM */}
        {activeTab === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">아이디</label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="아이디를 입력하세요"
                className="w-full text-sm px-4 py-3 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 focus:bg-white outline-none text-stone-900 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">비밀번호</label>
              <input
                type="password"
                required
                value={loginPw}
                onChange={(e) => setLoginPw(e.target.value)}
                placeholder="비밀번호를 입력하세요"
                className="w-full text-sm px-4 py-3 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 focus:bg-white outline-none text-stone-900 transition-all"
              />
            </div>

            {loginError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] font-semibold text-sm shadow-md hover:shadow-lg transition-all mt-2 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>아트 시티 입장하기</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginId('admin');
                setLoginPw('1234');
                playSfx('click');
              }}
              className="w-full py-2 text-xs text-stone-500 hover:text-stone-800 underline text-center"
            >
              테스트 계정 자동 입력 (admin / 1234)
            </button>
          </form>
        )}

        {/* VISITOR SIGNUP FORM */}
        {activeTab === 'signup' && (
          <form onSubmit={handleSignupSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">아이디</label>
                <input
                  type="text"
                  required
                  value={suId}
                  onChange={(e) => setSuId(e.target.value)}
                  placeholder="영문/숫자"
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">비밀번호</label>
                <input
                  type="password"
                  required
                  value={suPw}
                  onChange={(e) => setSuPw(e.target.value)}
                  placeholder="비밀번호"
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">성명 (이름)</label>
                <input
                  type="text"
                  required
                  value={suName}
                  onChange={(e) => setSuName(e.target.value)}
                  placeholder="홍길동"
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">활동 닉네임</label>
                <input
                  type="text"
                  required
                  value={suNickname}
                  onChange={(e) => setSuNickname(e.target.value)}
                  placeholder="아트탐험가"
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">이메일 주소</label>
              <input
                type="email"
                required
                value={suEmail}
                onChange={(e) => setSuEmail(e.target.value)}
                placeholder="example@gallery.art"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">핸드폰 번호</label>
              <input
                type="tel"
                required
                value={suPhone}
                onChange={(e) => setSuPhone(e.target.value)}
                placeholder="010-1234-5678"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 focus:border-stone-900 outline-none text-stone-900"
              />
            </div>

            <CharacterCustomizerCard
              value={charCustom}
              onChange={setCharCustom}
              onSfxClick={() => playSfx('click')}
            />

            {signupError && (
              <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{signupError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs shadow-md transition-all mt-3 cursor-pointer"
            >
              회원가입 완료하고 입장하기
            </button>
          </form>
        )}

        {/* ARTIST SIGNUP FORM */}
        {activeTab === 'artist_signup' && (
          <form onSubmit={handleArtistSignupSubmit} className="space-y-3 text-xs">
            <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5">
              <div className="font-bold text-[#4a3525] flex items-center gap-1.5">
                <span>👤</span>
                <span>1. 작가 기본 정보</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={artId}
                  onChange={(e) => setArtId(e.target.value)}
                  placeholder="아이디 (영문/숫자)"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <input
                  type="password"
                  required
                  value={artPw}
                  onChange={(e) => setArtPw(e.target.value)}
                  placeholder="비밀번호"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={artName}
                  onChange={(e) => setArtName(e.target.value)}
                  placeholder="작가 활동명 (예: 김하늘)"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <input
                  type="text"
                  required
                  value={artNickname}
                  onChange={(e) => setArtNickname(e.target.value)}
                  placeholder="닉네임"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  value={artEmail}
                  onChange={(e) => setArtEmail(e.target.value)}
                  placeholder="이메일 주소"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <input
                  type="tel"
                  required
                  value={artPhone}
                  onChange={(e) => setArtPhone(e.target.value)}
                  placeholder="핸드폰 번호"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
            </div>

            <CharacterCustomizerCard
              value={charCustom}
              onChange={setCharCustom}
              onSfxClick={() => playSfx('click')}
            />

            <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5">
              <div className="font-bold text-[#4a3525] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#7c4f24]" />
                  <span>2. 내 갤러리 건물 & 로드맵 위치 설정</span>
                </span>
                <span className="text-[10px] text-[#8c735e] font-mono">
                  X {artMapX}% · Y {artMapY}%
                </span>
              </div>

              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  required
                  value={artBuildingName}
                  onChange={(e) => setArtBuildingName(e.target.value)}
                  placeholder="갤러리 건물 명칭 (예: 노을빛 화실)"
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <div className="flex items-center gap-1">
                  {ROOF_COLOR_OPTIONS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setArtRoofColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border-2 ${
                        artRoofColor === c ? 'border-amber-500 scale-110' : 'border-white'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Interactive Mini Roadmap Location Picker */}
              <div
                onClick={handleMiniMapClick}
                className="relative h-24 w-full rounded-xl bg-[#d8ab6b] border border-[#b48345] cursor-crosshair overflow-hidden"
                title="클릭하여 로드맵 내 갤러리 위치를 지정하세요"
              >
                <div className="absolute bottom-0 right-0 w-24 h-10 bg-[#4fa5e6] rounded-tl-full opacity-80 pointer-events-none" />
                <span className="absolute top-1.5 left-2 text-[10px] bg-black/45 text-white px-2 py-0.5 rounded-full pointer-events-none">
                  지도를 클릭해 건물 위치를 정하세요
                </span>
                <div
                  style={{ left: `${artMapX}%`, top: `${artMapY}%`, transform: 'translate(-50%, -50%)' }}
                  className="absolute pointer-events-none flex flex-col items-center"
                >
                  <div
                    className="w-5 h-5 rounded-md border border-white shadow-md flex items-center justify-center text-[11px]"
                    style={{ backgroundColor: artRoofColor }}
                  >
                    🏡
                  </div>
                </div>
              </div>

              <input
                type="text"
                value={artBio}
                onChange={(e) => setArtBio(e.target.value)}
                placeholder="작가 한 줄 소개 (포스터에 표시됨)"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
              />
              <input
                type="text"
                value={artStatement}
                onChange={(e) => setArtStatement(e.target.value)}
                placeholder="전시 서문 (관람객에게 전하고 싶은 메시지)"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
              />
            </div>

            <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5">
              <div className="font-bold text-[#4a3525] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-[#7c4f24]" />
                <span>3. 첫 전시 작품 등록 및 벽면 위치</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={artFirstTitle}
                  onChange={(e) => setArtFirstTitle(e.target.value)}
                  placeholder="작품 제목"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <input
                  type="text"
                  value={artFirstMedium}
                  onChange={(e) => setArtFirstMedium(e.target.value)}
                  placeholder="기법/재료"
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={artFirstImg}
                  onChange={(e) => setArtFirstImg(e.target.value)}
                  placeholder="작품 이미지 URL"
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
                <label className="px-2.5 py-2 rounded-xl bg-white border border-[#d8c7b3] hover:bg-stone-50 cursor-pointer flex items-center gap-1 text-[11px] font-semibold">
                  <Upload className="w-3.5 h-3.5" />
                  <span>업로드</span>
                  <input type="file" accept="image/*" onChange={handleArtistImageUpload} className="hidden" />
                </label>
              </div>

              <div className="flex gap-1.5">
                {SAMPLE_ART_IMAGES.map((s) => (
                  <button
                    type="button"
                    key={s.label}
                    onClick={() => setArtFirstImg(s.url)}
                    className={`flex-1 py-1 px-2 rounded-lg border text-[10px] font-medium ${
                      artFirstImg === s.url
                        ? 'border-[#7c4f24] bg-[#7c4f24] text-white'
                        : 'border-[#d8c7b3] bg-white text-stone-700'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={artFirstWall}
                  onChange={(e) => {
                    const nextWall = e.target.value as 'north' | 'east' | 'west';
                    setArtFirstWall(nextWall);
                    if (nextWall !== 'north' && artFirstWallPos < -0.15) {
                      setArtFirstWallPos(0);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none"
                >
                  <option value="north">북쪽 벽 (정면)</option>
                  <option value="east">동쪽 벽 (우측)</option>
                  <option value="west">서쪽 벽 (좌측)</option>
                </select>

                <select
                  value={artFirstWallPos}
                  onChange={(e) => setArtFirstWallPos(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none"
                >
                  {artFirstWall === 'north' && <option value={-0.65}>벽면 좌측</option>}
                  <option value={0}>벽면 중앙</option>
                  <option value={artFirstWall === 'north' ? 0.65 : 0.55}>벽면 우측</option>
                </select>
              </div>
            </div>

            {artistError && (
              <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{artistError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
            >
              작가 등록 및 내 갤러리 개설하기 ✨
            </button>
          </form>
        )}

        {/* Bottom Artist Registration Tab */}
        <div className="mt-6 pt-4 border-t border-[#efe6d8]">
          {activeTab !== 'artist_signup' ? (
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setActiveTab('artist_signup');
              }}
              className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-amber-500/60 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold transition-all flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span className="text-base">🎨</span>
                <span>작가로 작품을 전시하고 싶으신가요?</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px]">
                작가등록 가입탭
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setActiveTab('login');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition-all cursor-pointer"
            >
              ◀ 일반 관람객 로그인 / 회원가입으로 돌아가기
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
