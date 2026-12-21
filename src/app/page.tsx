'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useUser } from '@/context/UserContext';
import {
  fetchArtistsFromSupabase,
  findMemberIdsByNameAndPhone,
  FoundAccountMatch,
  resetMemberPasswordInSupabase,
  verifyMemberForPasswordReset,
} from '@/lib/supabase';
import { CharacterCustom } from '@/types';
import { DEFAULT_CHAR_CUSTOM } from '@/lib/defaultCharCustom';

const CharacterCustomizerCard = dynamic(
  () => import('@/components/auth/CharacterCustomizerCard').then((m) => m.CharacterCustomizerCard),
  { ssr: false }
);

export default function LoginPage() {
  const router = useRouter();
  const { user, login, checkSignupDuplicates, signup, enterGuestMode, playSfx } = useUser();
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [activeTab, setActiveTab] = useState<'login' | 'signup' | 'artist_signup' | 'find_id' | 'find_pw'>('login');
  const [signupStep, setSignupStep] = useState<'info' | 'character'>('info');
  const [artistSignupStep, setArtistSignupStep] = useState<'info' | 'character' | 'apply'>('info');
  const redirectTargetRef = useRef<string | null>(null);
  const hasNavigatedRef = useRef(false);

  // Login inputs
  const [loginId, setLoginId] = useState('');
  const [loginPw, setLoginPw] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Find ID / Reset Password inputs
  const [findIdName, setFindIdName] = useState('');
  const [findIdPhone, setFindIdPhone] = useState('');
  const [findIdMatches, setFindIdMatches] = useState<FoundAccountMatch[]>([]);
  const [findIdError, setFindIdError] = useState<string | null>(null);

  const [resetPwId, setResetPwId] = useState('');
  const [resetPwName, setResetPwName] = useState('');
  const [resetPwPhone, setResetPwPhone] = useState('');
  const [resetPwVerifiedId, setResetPwVerifiedId] = useState<string | null>(null);
  const [resetPwNew, setResetPwNew] = useState('');
  const [resetPwNewConfirm, setResetPwNewConfirm] = useState('');
  const [resetPwError, setResetPwError] = useState<string | null>(null);
  const [resetPwSuccess, setResetPwSuccess] = useState<string | null>(null);

  // Signup inputs
  const [suId, setSuId] = useState('');
  const [suPw, setSuPw] = useState('');
  const [suPwConfirm, setSuPwConfirm] = useState('');
  const [suName, setSuName] = useState('');
  const [suNickname, setSuNickname] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPhone, setSuPhone] = useState('');
  const [suPrivacyAgreed, setSuPrivacyAgreed] = useState(false);
  const [suPrivacyOpen, setSuPrivacyOpen] = useState(false);
  const [charCustom, setCharCustom] = useState<CharacterCustom>(DEFAULT_CHAR_CUSTOM);
  const [signupError, setSignupError] = useState<string | null>(null);

  // Artist Signup inputs
  const [artId, setArtId] = useState('');
  const [artPw, setArtPw] = useState('');
  const [artPwConfirm, setArtPwConfirm] = useState('');
  const [artName, setArtName] = useState('');
  const [artNickname, setArtNickname] = useState('');
  const [artEmail, setArtEmail] = useState('');
  const [artPhone, setArtPhone] = useState('');
  const [artPrivacyAgreed, setArtPrivacyAgreed] = useState(false);
  const [artPrivacyOpen, setArtPrivacyOpen] = useState(false);
  const [artField, setArtField] = useState<'회화' | '사진' | '디자인' | '그래픽' | '가수' | '랩퍼'>('회화');
  const [artInsta, setArtInsta] = useState('');
  const [artYoutube, setArtYoutube] = useState('');
  const [artHomepage, setArtHomepage] = useState('');
  const [artApplyFileName, setArtApplyFileName] = useState('');
  const [artApplyFileSizeText, setArtApplyFileSizeText] = useState('');
  const artApplyFileRef = useRef<File | null>(null);
  const [artApplyTermsAgreed, setArtApplyTermsAgreed] = useState(false);
  const [artApplyTermsOpen, setArtApplyTermsOpen] = useState(false);
  const [artistError, setArtistError] = useState<string | null>(null);

  // Pre-warm /worldmap route bundle, directory cache, and 3D terrain/building assets while user is on the login screen
  useEffect(() => {
    router.prefetch('/worldmap');
    fetchArtistsFromSupabase().catch(() => {});
    const warm3D = () => {
      import('@/components/worldmap/build3DCharacterRig')
        .then((m) => m.preloadFemaleChibiGlb())
        .catch(() => {});
      import('@/lib/seoulTerrain')
        .then((m) => m.preloadSeoulWorldAssets())
        .catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const idleId = w.requestIdleCallback(warm3D, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warm3D, 350);
    return () => window.clearTimeout(timer);
  }, [router]);

  const navigateOnce = (target: string) => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    router.push(target);
  };

  useEffect(() => {
    if (user && !isSubmittingAuth && !hasNavigatedRef.current) {
      navigateOnce(redirectTargetRef.current || '/worldmap');
    }
  }, [user, isSubmittingAuth, router]);

  const openAccountRecovery = (mode: 'find_id' | 'find_pw') => {
    playSfx('click');
    setLoginError(null);
    setFindIdError(null);
    setFindIdMatches([]);
    setResetPwError(null);
    setResetPwSuccess(null);
    setResetPwVerifiedId(null);
    setResetPwNew('');
    setResetPwNewConfirm('');
    setActiveTab(mode);
  };

  const handleFindIdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setFindIdError(null);
    setFindIdMatches([]);
    const cleanPhone = findIdPhone.replace(/\D/g, '');
    if (!findIdName.trim() || !cleanPhone) {
      setFindIdError('성명(이름)과 핸드폰번호를 모두 입력해주세요.');
      return;
    }
    setIsSubmittingAuth(true);
    try {
      const res = await findMemberIdsByNameAndPhone(findIdName.trim(), cleanPhone);
      if (res.ok && res.matches.length > 0) {
        playSfx('gift');
        setFindIdMatches(res.matches);
      } else {
        setFindIdError(res.error || '입력하신 정보로 가입된 계정을 찾을 수 없습니다.');
      }
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleResetPwSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setResetPwError(null);
    setResetPwSuccess(null);
    const cleanPhone = resetPwPhone.replace(/\D/g, '');

    if (!resetPwVerifiedId) {
      if (!resetPwId.trim() || !resetPwName.trim() || !cleanPhone) {
        setResetPwError('가입 아이디, 성명(이름), 핸드폰번호를 모두 입력해주세요.');
        return;
      }
      setIsSubmittingAuth(true);
      try {
        const verifyRes = await verifyMemberForPasswordReset(resetPwId.trim(), resetPwName.trim(), cleanPhone);
        if (verifyRes.ok && verifyRes.matchedUserId) {
          playSfx('click');
          setResetPwVerifiedId(verifyRes.matchedUserId);
        } else {
          setResetPwError(verifyRes.error || '입력하신 정보와 일치하는 회원 계정을 찾을 수 없습니다.');
        }
      } finally {
        setIsSubmittingAuth(false);
      }
      return;
    }

    if (resetPwNew.trim().length < 4) {
      setResetPwError('새 비밀번호는 4자 이상 입력해주세요.');
      return;
    }
    if (resetPwNew.trim() !== resetPwNewConfirm.trim()) {
      setResetPwError('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await resetMemberPasswordInSupabase(
        resetPwVerifiedId,
        resetPwName.trim(),
        cleanPhone,
        resetPwNew.trim()
      );
      if (res.ok) {
        playSfx('gift');
        setResetPwSuccess('비밀번호가 성공적으로 변경되었습니다. 새 비밀번호로 로그인해주세요.');
        setResetPwNew('');
        setResetPwNewConfirm('');
      } else {
        setResetPwError(res.error || '비밀번호 변경에 실패했습니다.');
      }
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setLoginError(null);
    setIsSubmittingAuth(true);
    try {
      const success = await login(loginId.trim(), loginPw.trim());
      if (success) {
        playSfx('enter');
        navigateOnce('/worldmap');
      } else {
        setLoginError('아이디 또는 비밀번호가 일치하지 않습니다.');
      }
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const PHONE_010_REGEX = /^010\d{8}$/;

  const validateBasicSignupInfo = async (): Promise<boolean> => {
    const cleanPhone = suPhone.replace(/\D/g, '');
    if (
      !suId.trim() ||
      !suPw.trim() ||
      !suPwConfirm.trim() ||
      !suName.trim() ||
      !suNickname.trim() ||
      !suEmail.trim() ||
      !cleanPhone
    ) {
      setSignupError('기본 정보를 모두 입력한 뒤 캐릭터 선택 탭으로 넘어갈 수 있습니다.');
      return false;
    }
    if (!EMAIL_REGEX.test(suEmail.trim())) {
      setSignupError('이메일 주소에 @와 .을 포함하여 올바른 이메일 양식으로 입력해주세요.');
      return false;
    }
    if (!PHONE_010_REGEX.test(cleanPhone)) {
      setSignupError('핸드폰번호는 010을 포함하여 숫자 11자리로 입력해주세요. (예: 010-1234-5678 또는 01012345678)');
      return false;
    }
    if (suPw.trim() !== suPwConfirm.trim()) {
      setSignupError('비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return false;
    }
    if (!suPrivacyAgreed) {
      setSignupError('개인정보 수집 및 이용 약관에 동의해주세요.');
      return false;
    }
    const dupErr = await checkSignupDuplicates({
      id: suId.trim(),
      nickname: suNickname.trim(),
      phone: cleanPhone,
      isArtist: false,
    });
    if (dupErr) {
      setSignupError(dupErr);
      return false;
    }
    setSignupError(null);
    return true;
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setSignupError(null);
    if (signupStep === 'info') {
      if (await validateBasicSignupInfo()) {
        playSfx('click');
        setSignupStep('character');
      }
      return;
    }
    setIsSubmittingAuth(true);
    try {
      const cleanPhone = suPhone.replace(/\D/g, '');
      if (!PHONE_010_REGEX.test(cleanPhone)) {
        setSignupError('핸드폰번호는 010을 포함하여 숫자 11자리로 입력해주세요. (예: 010-1234-5678 또는 01012345678)');
        setSignupStep('info');
        return;
      }
      const res = await signup({
        id: suId.trim(),
        pw: suPw.trim(),
        name: suName.trim(),
        nickname: suNickname.trim(),
        email: suEmail.trim(),
        phone: cleanPhone,
        characterCustom: charCustom,
      });

      if (res.ok) {
        playSfx('gift');
        alert('회원가입이 완료되었습니다.!\n문화공간을 산책하세요. (회원가입 2,000P 지급)');
        navigateOnce('/worldmap');
      } else {
        setSignupError(res.error || '이미 사용 중인 정보가 있습니다.');
        setSignupStep('info');
      }
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const validateBasicArtistInfo = async (): Promise<boolean> => {
    const cleanPhone = artPhone.replace(/\D/g, '');
    if (
      !artId.trim() ||
      !artPw.trim() ||
      !artPwConfirm.trim() ||
      !artName.trim() ||
      !artNickname.trim() ||
      !artEmail.trim() ||
      !cleanPhone
    ) {
      setArtistError('기본 정보를 모두 입력한 뒤 캐릭터 선택 탭으로 넘어갈 수 있습니다.');
      return false;
    }
    if (!EMAIL_REGEX.test(artEmail.trim())) {
      setArtistError('이메일 주소에 @와 .을 포함하여 올바른 이메일 양식으로 입력해주세요.');
      return false;
    }
    if (!PHONE_010_REGEX.test(cleanPhone)) {
      setArtistError('핸드폰번호는 010을 포함하여 숫자 11자리로 입력해주세요. (예: 010-1234-5678 또는 01012345678)');
      return false;
    }
    if (artPw.trim() !== artPwConfirm.trim()) {
      setArtistError('비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return false;
    }
    if (!artPrivacyAgreed) {
      setArtistError('개인정보 수집 및 이용 약관에 동의해주세요.');
      return false;
    }
    const dupErr = await checkSignupDuplicates({
      id: artId.trim(),
      nickname: artNickname.trim(),
      phone: cleanPhone,
      isArtist: true,
    });
    if (dupErr) {
      setArtistError(dupErr);
      return false;
    }
    setArtistError(null);
    return true;
  };

  const handleArtistApplyFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxBytes = 3 * 1024 * 1024; // 3MB
    if (file.size > maxBytes) {
      setArtistError('첨부파일 용량은 3MB이하만 가능합니다.');
      e.target.value = '';
      artApplyFileRef.current = null;
      setArtApplyFileName('');
      setArtApplyFileSizeText('');
      return;
    }
    setArtistError(null);
    artApplyFileRef.current = file;
    setArtApplyFileName(file.name);
    const mb = (file.size / (1024 * 1024)).toFixed(2);
    setArtApplyFileSizeText(`${mb} MB`);
  };

  const readSmallFileAsBase64 = (file: File): Promise<string | undefined> =>
    new Promise((resolve) => {
      if (file.size > 3 * 1024 * 1024) {
        resolve(undefined);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    });

  const handleArtistSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setArtistError(null);

    if (artistSignupStep === 'info') {
      if (await validateBasicArtistInfo()) {
        playSfx('click');
        setArtistSignupStep('character');
      }
      return;
    }

    if (artistSignupStep === 'character') {
      if (await validateBasicArtistInfo()) {
        playSfx('click');
        setArtistSignupStep('apply');
      }
      return;
    }

    if (!artApplyTermsAgreed) {
      setArtistError('작가신청 이용약관에 동의해주세요.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const cleanId = artId.trim();
      const cleanPw = artPw.trim();
      const cleanName = artName.trim();
      const cleanNickname = artNickname.trim();
      const cleanEmail = artEmail.trim();
      const cleanPhone = artPhone.replace(/\D/g, '');
      const cleanInsta = artInsta.trim();
      const cleanYoutube = artYoutube.trim();
      const cleanHomepage = artHomepage.trim();

      if (!PHONE_010_REGEX.test(cleanPhone)) {
        setArtistError('핸드폰번호는 010을 포함하여 숫자 11자리로 입력해주세요. (예: 010-1234-5678 또는 01012345678)');
        setArtistSignupStep('info');
        return;
      }

      const res = await signup({
        id: cleanId,
        pw: cleanPw,
        name: cleanName,
        nickname: cleanNickname,
        email: cleanEmail,
        phone: cleanPhone,
        isArtist: true,
        artistField: artField,
        snsLinks: {
          instagram: cleanInsta,
          youtube: cleanYoutube,
          homepage: cleanHomepage,
        },
        attachmentName: artApplyFileName,
        attachmentSize: artApplyFileSizeText,
        characterCustom: charCustom,
      });

      if (!res.ok) {
        redirectTargetRef.current = null;
        setArtistError(res.error || '이미 사용 중인 정보가 있습니다.');
        setArtistSignupStep('info');
        return;
      }

      // 1. 기본정보 + 3. 작가 등록 정보를 Supabase artist_applications 저장 및 네이버 SMTP 메일 발송
      const selectedFile = artApplyFileRef.current;
      const attachmentBase64 = selectedFile ? await readSmallFileAsBase64(selectedFile) : undefined;
      let applySavedOk = true;
      try {
        const applyRes = await fetch('/api/artist-apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: cleanId,
            real_name: cleanName,
            artist_name: cleanNickname || cleanName,
            contact_email: cleanEmail,
            phone: cleanPhone,
            artist_field: artField,
            instagram: cleanInsta,
            youtube: cleanYoutube,
            homepage: cleanHomepage,
            attachment_name: artApplyFileName,
            attachment_size: artApplyFileSizeText,
            attachment_base64: attachmentBase64,
            attachment_mime: selectedFile?.type || '',
            character_custom: charCustom,
          }),
        });
        if (!applyRes.ok) {
          applySavedOk = false;
          console.warn('작가 입점 신청 서버 응답 오류:', applyRes.status);
        }
      } catch (mailErr) {
        applySavedOk = false;
        console.warn('작가 입점 신청 메일 전송 오류:', mailErr);
      }

      playSfx('gift');
      alert(
        applySavedOk
          ? '작가 입점 신청이 접수되었습니다. (회원가입 2,000P 지급)\n운영팀 확인 후 갤러리 위치는 로드맵에\n랜덤으로 지정되어 나타납니다. (1~2일 소요)'
          : '작가 회원가입은 완료되었으나(2,000P 지급) 입점 신청서 전송 중 일시 오류가 발생했습니다.\n운영팀에 문의하거나 잠시 후 다시 접수해주세요.'
      );
      navigateOnce('/worldmap');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  return (
    <div className="relative min-h-screen pt-20 pb-8 px-4 flex items-start justify-center bg-[#f7f2ea] text-stone-900 select-none overflow-y-auto">
      {/* Autumn Leaves Dotted Background */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(#c2935b 1.5px, transparent 1.5px)',
          backgroundSize: '28px 28px',
        }}
      />
      <div
        className={`relative z-10 w-full ${
          activeTab === 'signup' || activeTab === 'artist_signup' ? 'max-w-lg' : 'max-w-md'
        } bg-white rounded-3xl p-7 sm:p-9 shadow-xl border border-[#e8ded1] animate-fadeIn my-auto`}
      >
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#fef3c7] text-[#92400e] text-xs font-bold mb-3 border border-[#fde68a]">
            🍂 Autumn Cottage Art Gallery
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#4a3525] tracking-tight">
            {activeTab === 'login'
              ? 'ART POP 로그인'
              : activeTab === 'find_id'
              ? '아이디 찾기'
              : activeTab === 'find_pw'
              ? '비밀번호 찾기'
              : activeTab === 'signup'
              ? '신규 회원가입'
              : '작가 등록 & 갤러리 개설'}
          </h1>
          {activeTab !== 'login' && (
            <p className="text-xs text-[#8c735e] mt-1.5">
              {activeTab === 'find_id'
                ? '가입 시 입력한 성명(이름)과 핸드폰번호로 아이디를 확인하세요.'
                : activeTab === 'find_pw'
                ? '본인 확인 후 새 비밀번호로 안전하게 재설정할 수 있습니다.'
                : activeTab === 'signup'
                ? '필수 정보를 입력하여 관람객 패스를 발급받으세요.'
                : '기본 정보와 캐릭터를 선택한 뒤 작가 등록을 신청하세요.'}
            </p>
          )}
        </div>

        {/* Top Tab Toggle (로그인 / 회원가입) */}
        <div className="flex rounded-xl bg-[#f5efe6] p-1 mb-6 border border-[#e3d5c3] text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setActiveTab('login');
            }}
            className={`flex-1 py-2 rounded-lg transition-all ${
              activeTab === 'login' || activeTab === 'find_id' || activeTab === 'find_pw'
                ? 'bg-white shadow-xs text-[#4a3525]'
                : 'text-[#8c735e] hover:text-[#4a3525]'
            }`}
          >
            로그인
          </button>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setActiveTab('signup');
              setSignupStep('info');
              setSignupError(null);
            }}
            className={`flex-1 py-2 rounded-lg transition-all ${
              activeTab === 'signup' || activeTab === 'artist_signup'
                ? 'bg-white shadow-xs text-[#4a3525]'
                : 'text-[#8c735e] hover:text-[#4a3525]'
            }`}
          >
            회원가입
          </button>
        </div>

        {/* LOGIN FORM */}
        {activeTab === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">아이디</label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="아이디를 입력하세요"
                className="w-full text-sm px-4 py-3 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">비밀번호</label>
              <input
                type="password"
                required
                value={loginPw}
                onChange={(e) => setLoginPw(e.target.value)}
                placeholder="비밀번호를 입력하세요"
                className="w-full text-sm px-4 py-3 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900 transition-all"
              />
            </div>

            {loginError && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmittingAuth}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 text-[#fff9e6] font-semibold text-sm shadow-md transition-all mt-2 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>마을 입장하기</span>
              <span>➔</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('enter');
                enterGuestMode();
                navigateOnce('/worldmap');
              }}
              className="w-full py-3 px-6 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 font-semibold text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>로그인 없이 입장하기</span>
            </button>

            <div className="flex items-center justify-center gap-2 pt-1 text-xs font-semibold text-[#7b624d]">
              <button
                type="button"
                onClick={() => openAccountRecovery('find_id')}
                className="px-2 py-1 rounded-lg hover:bg-[#f5efe6] hover:text-[#4a3525] transition-colors cursor-pointer"
              >
                아이디 찾기
              </button>
              <span className="text-[#d4c3ae]">|</span>
              <button
                type="button"
                onClick={() => openAccountRecovery('find_pw')}
                className="px-2 py-1 rounded-lg hover:bg-[#f5efe6] hover:text-[#4a3525] transition-colors cursor-pointer"
              >
                비밀번호 찾기
              </button>
            </div>
          </form>
        )}

        {/* ACCOUNT RECOVERY: FIND ID / RESET PASSWORD */}
        {(activeTab === 'find_id' || activeTab === 'find_pw') && (
          <div className="space-y-4">
            <div className="flex rounded-xl bg-[#f5efe6] p-1 border border-[#e3d2b9] text-xs font-bold">
              <button
                type="button"
                onClick={() => openAccountRecovery('find_id')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  activeTab === 'find_id'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#8c735e] hover:text-[#4a3525]'
                }`}
              >
                아이디 찾기
              </button>
              <button
                type="button"
                onClick={() => openAccountRecovery('find_pw')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  activeTab === 'find_pw'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#8c735e] hover:text-[#4a3525]'
                }`}
              >
                비밀번호 찾기
              </button>
            </div>

            {activeTab === 'find_id' ? (
              <form onSubmit={handleFindIdSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">성명(이름)</label>
                  <input
                    type="text"
                    required
                    value={findIdName}
                    onChange={(e) => setFindIdName(e.target.value)}
                    placeholder="가입 시 입력한 성명(이름)"
                    className="w-full text-sm px-4 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">핸드폰번호</label>
                  <input
                    type="tel"
                    required
                    value={findIdPhone}
                    onChange={(e) => setFindIdPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full text-sm px-4 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900"
                  />
                </div>

                {findIdError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {findIdError}
                  </div>
                )}

                {findIdMatches.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 animate-fadeIn">
                    <div className="text-xs font-bold text-emerald-800">가입된 아이디를 찾았습니다.</div>
                    {findIdMatches.map((match) => (
                      <div
                        key={match.userId}
                        className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-emerald-200"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 mr-1.5">
                            {match.isArtist ? '작가 회원' : '일반 회원'}
                          </span>
                          <span className="text-sm font-bold text-[#4a3525] font-mono">{match.userId}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setLoginId(match.userId);
                            setLoginPw('');
                            setActiveTab('login');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#7c4f24] hover:bg-[#5e3a19] text-white text-[11px] font-semibold flex-shrink-0"
                        >
                          로그인하기
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingAuth}
                  className="w-full py-3 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 text-[#fff9e6] font-semibold text-sm shadow-sm transition-all cursor-pointer"
                >
                  {isSubmittingAuth ? '조회 중...' : '아이디 찾기'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPwSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">가입 아이디</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(resetPwVerifiedId)}
                    value={resetPwId}
                    onChange={(e) => setResetPwId(e.target.value)}
                    placeholder="아이디를 입력하세요"
                    className="w-full text-sm px-4 py-2.5 rounded-xl bg-[#faf6f0] disabled:opacity-65 border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">성명(이름)</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(resetPwVerifiedId)}
                    value={resetPwName}
                    onChange={(e) => setResetPwName(e.target.value)}
                    placeholder="가입 시 입력한 성명(이름)"
                    className="w-full text-sm px-4 py-2.5 rounded-xl bg-[#faf6f0] disabled:opacity-65 border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">핸드폰번호</label>
                  <input
                    type="tel"
                    required
                    disabled={Boolean(resetPwVerifiedId)}
                    value={resetPwPhone}
                    onChange={(e) => setResetPwPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full text-sm px-4 py-2.5 rounded-xl bg-[#faf6f0] disabled:opacity-65 border border-[#d8c7b3] focus:border-[#7c4f24] focus:bg-white outline-none text-stone-900"
                  />
                </div>

                {resetPwVerifiedId && !resetPwSuccess && (
                  <div className="p-3.5 rounded-2xl bg-[#faf6f0] border border-[#d8c7b3] space-y-3 animate-fadeIn">
                    <div className="text-xs font-bold text-emerald-700">
                      ✓ 본인 확인이 완료되었습니다. 새 비밀번호를 설정해주세요.
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5c4330] mb-1">새 비밀번호</label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={resetPwNew}
                        onChange={(e) => setResetPwNew(e.target.value)}
                        placeholder="새 비밀번호 입력 (4자 이상)"
                        className="w-full text-sm px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5c4330] mb-1">새 비밀번호 확인</label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={resetPwNewConfirm}
                        onChange={(e) => setResetPwNewConfirm(e.target.value)}
                        placeholder="새 비밀번호 다시 입력"
                        className="w-full text-sm px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                      />
                    </div>
                  </div>
                )}

                {resetPwError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {resetPwError}
                  </div>
                )}

                {resetPwSuccess && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5 animate-fadeIn">
                    <div className="text-xs font-bold text-emerald-800">{resetPwSuccess}</div>
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        setLoginId(resetPwVerifiedId || resetPwId.trim());
                        setLoginPw('');
                        setActiveTab('login');
                      }}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                    >
                      새 비밀번호로 로그인하기
                    </button>
                  </div>
                )}

                {!resetPwSuccess && (
                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full py-3 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 text-[#fff9e6] font-semibold text-sm shadow-sm transition-all cursor-pointer"
                  >
                    {isSubmittingAuth
                      ? '처리 중...'
                      : resetPwVerifiedId
                      ? '새 비밀번호로 변경하기'
                      : '본인 확인하기'}
                  </button>
                )}
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setActiveTab('login');
              }}
              className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 text-xs font-semibold transition-all cursor-pointer"
            >
              ← 로그인 화면으로 돌아가기
            </button>
          </div>
        )}

        {/* VISITOR SIGNUP FORM (Step 1: 기본정보 입력 -> Step 2: 캐릭터 선택 탭) */}
        {activeTab === 'signup' && (
          <form onSubmit={handleSignupSubmit} className="space-y-3.5">
            {/* Step Sub-Tabs */}
            <div className="flex rounded-xl bg-[#f5efe6] p-1 border border-[#e3d2b9] text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setSignupStep('info');
                }}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  signupStep === 'info'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#7c4f24] hover:bg-white/60'
                }`}
              >
                1. 기본 정보 입력
              </button>
              <button
                type="button"
                disabled={isSubmittingAuth}
                onClick={async () => {
                  if (isSubmittingAuth) return;
                  setIsSubmittingAuth(true);
                  try {
                    if (await validateBasicSignupInfo()) {
                      playSfx('click');
                      setSignupStep('character');
                    }
                  } finally {
                    setIsSubmittingAuth(false);
                  }
                }}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  signupStep === 'character'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#8c735e] hover:text-[#4a3525]'
                } disabled:opacity-60`}
              >
                {isSubmittingAuth && signupStep === 'info' ? '확인 중...' : '2. 캐릭터 선택'}
              </button>
            </div>

            {signupStep === 'info' ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">아이디</label>
                    <input
                      type="text"
                      required
                      value={suId}
                      onChange={(e) => setSuId(e.target.value)}
                      placeholder="영문/숫자"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">활동 닉네임</label>
                    <input
                      type="text"
                      required
                      value={suNickname}
                      onChange={(e) => setSuNickname(e.target.value)}
                      placeholder="숲속탐험가"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">성명(이름)</label>
                    <input
                      type="text"
                      required
                      value={suName}
                      onChange={(e) => setSuName(e.target.value)}
                      placeholder="홍길동"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">이메일주소</label>
                    <input
                      type="email"
                      required
                      value={suEmail}
                      onChange={(e) => setSuEmail(e.target.value)}
                      placeholder="example@gallery.art"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">비밀번호</label>
                    <input
                      type="password"
                      required
                      value={suPw}
                      onChange={(e) => setSuPw(e.target.value)}
                      placeholder="비밀번호"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">비밀번호 확인</label>
                    <input
                      type="password"
                      required
                      value={suPwConfirm}
                      onChange={(e) => setSuPwConfirm(e.target.value)}
                      placeholder="비밀번호 확인"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1">핸드폰번호</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={13}
                    required
                    value={suPhone}
                    onChange={(e) => setSuPhone(e.target.value.replace(/[^0-9-]/g, '').slice(0, 13))}
                    placeholder="010-1234-5678 또는 01012345678"
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                  />
                </div>

                {/* 개인정보 약관 동의 */}
                <div className="rounded-xl bg-[#faf6f0] border border-[#e3d2b9] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-[#4a3525]">
                      <input
                        type="checkbox"
                        checked={suPrivacyAgreed}
                        onChange={(e) => setSuPrivacyAgreed(e.target.checked)}
                        className="w-4 h-4 accent-[#7c4f24] rounded cursor-pointer"
                      />
                      <span>[필수] 개인정보 수집 및 이용 약관 동의</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setSuPrivacyOpen((prev) => !prev)}
                      className="px-2 py-1 rounded-lg hover:bg-[#efe6d8] text-[#7c4f24] font-bold text-xs flex items-center gap-1 transition-all"
                      title="약관 전체 내용 보기"
                    >
                      <span>{suPrivacyOpen ? '▲' : '▼'}</span>
                    </button>
                  </div>
                  {suPrivacyOpen && (
                    <div className="mt-2.5 pt-2.5 border-t border-[#e3d2b9] text-[11px] text-stone-600 leading-relaxed max-h-36 overflow-y-auto space-y-1.5 bg-white p-2.5 rounded-lg">
                      <p className="font-bold text-[#4a3525]">개인정보 수집 및 이용 안내</p>
                      <p>1. <strong>수집 항목</strong>: 아이디, 성명(이름), 활동 닉네임, 이메일주소, 핸드폰번호</p>
                      <p>2. <strong>수집 및 이용 목적</strong>: 회원 식별 및 본인 확인, 온라인 갤러리·큐브 개설 및 커뮤니티 서비스 제공, 고객 문의 응대 및 공지사항 전달</p>
                      <p>3. <strong>보유 및 이용 기간</strong>: 회원 탈퇴 시까지 보유하며, 관계 법령에 따라 보존이 필요한 경우 해당 기간 동안 안전하게 보관합니다.</p>
                      <p>4. 동의를 거부할 권리가 있으나, 동의 거부 시 신규 회원가입 및 큐브·갤러리 서비스 이용이 제한됩니다.</p>
                    </div>
                  )}
                </div>

                {signupError && (
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {signupError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold text-xs shadow-md transition-all mt-3 cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>다음: 내 캐릭터 선택하기</span>
                  <span>➔</span>
                </button>
              </>
            ) : (
              <>
                <CharacterCustomizerCard
                  value={charCustom}
                  onChange={setCharCustom}
                  onSfxClick={() => playSfx('click')}
                />

                {signupError && (
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {signupError}
                  </div>
                )}

                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setSignupStep('info');
                    }}
                    className="py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 font-semibold text-xs transition-all cursor-pointer"
                  >
                    ◀ 이전 (기본정보)
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="flex-1 py-3.5 px-6 rounded-2xl bg-[#d97706] hover:bg-[#b45309] disabled:opacity-60 text-white font-semibold text-xs shadow-md transition-all cursor-pointer"
                  >
                    회원가입 완료하고 입장하기
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* ARTIST SIGNUP FORM (Step 1: 기본정보 -> Step 2: 캐릭터 선택 -> Step 3: 작가 신청) */}
        {activeTab === 'artist_signup' && (
          <form onSubmit={handleArtistSignupSubmit} className="space-y-3.5">
            <div className="flex rounded-xl bg-[#f5efe6] p-1 border border-[#e3d2b9] text-xs font-bold gap-1">
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setArtistSignupStep('info');
                }}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  artistSignupStep === 'info'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#7c4f24] hover:bg-white/60'
                }`}
              >
                1. 기본 정보 입력
              </button>
              <button
                type="button"
                disabled={isSubmittingAuth}
                onClick={async () => {
                  if (isSubmittingAuth) return;
                  setIsSubmittingAuth(true);
                  try {
                    if (await validateBasicArtistInfo()) {
                      playSfx('click');
                      setArtistSignupStep('character');
                    }
                  } finally {
                    setIsSubmittingAuth(false);
                  }
                }}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  artistSignupStep === 'character'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#8c735e] hover:text-[#4a3525]'
                } disabled:opacity-60`}
              >
                {isSubmittingAuth && artistSignupStep === 'info' ? '확인 중...' : '2. 캐릭터 선택'}
              </button>
              <button
                type="button"
                disabled={isSubmittingAuth}
                onClick={async () => {
                  if (isSubmittingAuth) return;
                  setIsSubmittingAuth(true);
                  try {
                    if (await validateBasicArtistInfo()) {
                      playSfx('click');
                      setArtistSignupStep('apply');
                    }
                  } finally {
                    setIsSubmittingAuth(false);
                  }
                }}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  artistSignupStep === 'apply'
                    ? 'bg-[#7c4f24] text-white shadow-xs'
                    : 'text-[#8c735e] hover:text-[#4a3525]'
                } disabled:opacity-60`}
              >
                3. 작가 등록
              </button>
            </div>

            {artistSignupStep === 'info' ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">아이디</label>
                    <input
                      type="text"
                      required
                      value={artId}
                      onChange={(e) => setArtId(e.target.value)}
                      placeholder="영문/숫자"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">활동 닉네임</label>
                    <input
                      type="text"
                      required
                      value={artNickname}
                      onChange={(e) => setArtNickname(e.target.value)}
                      placeholder="숲속탐험가"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">성명(이름)</label>
                    <input
                      type="text"
                      required
                      value={artName}
                      onChange={(e) => setArtName(e.target.value)}
                      placeholder="홍길동"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">이메일주소</label>
                    <input
                      type="email"
                      required
                      value={artEmail}
                      onChange={(e) => setArtEmail(e.target.value)}
                      placeholder="example@gallery.art"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">비밀번호</label>
                    <input
                      type="password"
                      required
                      value={artPw}
                      onChange={(e) => setArtPw(e.target.value)}
                      placeholder="비밀번호"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1">비밀번호 확인</label>
                    <input
                      type="password"
                      required
                      value={artPwConfirm}
                      onChange={(e) => setArtPwConfirm(e.target.value)}
                      placeholder="비밀번호 확인"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5c4330] mb-1">핸드폰번호</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={13}
                    required
                    value={artPhone}
                    onChange={(e) => setArtPhone(e.target.value.replace(/[^0-9-]/g, '').slice(0, 13))}
                    placeholder="010-1234-5678 또는 01012345678"
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                  />
                </div>

                {/* 개인정보 약관 동의 */}
                <div className="rounded-xl bg-[#faf6f0] border border-[#e3d2b9] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-[#4a3525]">
                      <input
                        type="checkbox"
                        checked={artPrivacyAgreed}
                        onChange={(e) => setArtPrivacyAgreed(e.target.checked)}
                        className="w-4 h-4 accent-[#7c4f24] rounded cursor-pointer"
                      />
                      <span>[필수] 개인정보 수집 및 이용 약관 동의</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setArtPrivacyOpen((prev) => !prev)}
                      className="px-2 py-1 rounded-lg hover:bg-[#efe6d8] text-[#7c4f24] font-bold text-xs flex items-center gap-1 transition-all"
                      title="약관 전체 내용 보기"
                    >
                      <span>{artPrivacyOpen ? '▲' : '▼'}</span>
                    </button>
                  </div>
                  {artPrivacyOpen && (
                    <div className="mt-2.5 pt-2.5 border-t border-[#e3d2b9] text-[11px] text-stone-600 leading-relaxed max-h-36 overflow-y-auto space-y-1.5 bg-white p-2.5 rounded-lg">
                      <p className="font-bold text-[#4a3525]">개인정보 수집 및 이용 안내</p>
                      <p>1. <strong>수집 항목</strong>: 아이디, 성명(이름), 활동 닉네임, 이메일주소, 핸드폰번호</p>
                      <p>2. <strong>수집 및 이용 목적</strong>: 회원 식별 및 본인 확인, 온라인 갤러리·큐브 개설 및 커뮤니티 서비스 제공, 고객 문의 응대 및 공지사항 전달</p>
                      <p>3. <strong>보유 및 이용 기간</strong>: 회원 탈퇴 시까지 보유하며, 관계 법령에 따라 보존이 필요한 경우 해당 기간 동안 안전하게 보관합니다.</p>
                      <p>4. 동의를 거부할 권리가 있으나, 동의 거부 시 신규 회원가입 및 큐브·갤러리 서비스 이용이 제한됩니다.</p>
                    </div>
                  )}
                </div>

                {artistError && (
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {artistError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold text-xs shadow-md transition-all mt-3 cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>다음: 내 캐릭터 선택하기</span>
                  <span>➔</span>
                </button>
              </>
            ) : artistSignupStep === 'character' ? (
              <>
                <CharacterCustomizerCard
                  value={charCustom}
                  onChange={setCharCustom}
                  onSfxClick={() => playSfx('click')}
                />

                {artistError && (
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {artistError}
                  </div>
                )}

                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setArtistSignupStep('info');
                    }}
                    className="py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 font-semibold text-xs transition-all cursor-pointer"
                  >
                    ◀ 이전 (기본정보)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await validateBasicArtistInfo()) {
                        playSfx('click');
                        setArtistSignupStep('apply');
                      }
                    }}
                    className="flex-1 py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>다음: 작가 등록 신청하기</span>
                    <span>➔</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-3">
                  <div className="font-bold text-[#4a3525] text-sm">
                    3. 작가 등록
                  </div>

                  {/* 활동분야 (하위 항목 탭 만들어서 클릭하기: 회화/사진/디자인/그래픽/가수/랩퍼) */}
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4330] mb-1.5">
                      활동분야
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['회화', '사진', '디자인', '그래픽', '가수', '랩퍼'] as const).map((fieldItem) => (
                        <button
                          key={fieldItem}
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setArtField(fieldItem);
                          }}
                          className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            artField === fieldItem
                              ? 'bg-[#7c4f24] text-white border-[#7c4f24] shadow-xs'
                              : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f3ead8]'
                          }`}
                        >
                          {fieldItem}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 인스타 아이디 / 유튜브 URL / 홈페이지 */}
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#5c4330] mb-1">
                        인스타 아이디
                      </label>
                      <input
                        type="text"
                        value={artInsta}
                        onChange={(e) => setArtInsta(e.target.value)}
                        placeholder="@instagram_id"
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5c4330] mb-1">
                        유튜브 URL
                      </label>
                      <input
                        type="text"
                        value={artYoutube}
                        onChange={(e) => setArtYoutube(e.target.value)}
                        placeholder="https://www.youtube.com/@channel"
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5c4330] mb-1">
                        홈페이지
                      </label>
                      <input
                        type="text"
                        value={artHomepage}
                        onChange={(e) => setArtHomepage(e.target.value)}
                        placeholder="https://..."
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] focus:border-[#7c4f24] outline-none text-stone-900"
                      />
                    </div>
                  </div>

                  {/* 파일첨부하기 (작가활동 인증 자료) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-[#5c4330]">
                        파일첨부하기 (작가활동 인증 자료)
                      </label>
                      <span className="text-[10px] text-[#8c735e]">용량 3MB이하</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="px-3.5 py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shadow-2xs transition-all flex-shrink-0">
                        <span>📁 파일첨부</span>
                        <input
                          type="file"
                          onChange={handleArtistApplyFileChange}
                          className="hidden"
                        />
                      </label>
                      <div className="flex-1 px-3 py-2.5 rounded-xl bg-white border border-[#d8c7b3] text-xs text-stone-600 truncate">
                        {artApplyFileName
                          ? `${artApplyFileName} (${artApplyFileSizeText})`
                          : '첨부된 파일 없음 (3MB이하)'}
                      </div>
                    </div>
                  </div>

                  {/* 운영팀 심사 안내 문구 */}
                  <p className="text-[11px] font-medium text-[#7c4f24] bg-[#fef3c7]/70 border border-[#fde68a] rounded-xl px-3 py-2 leading-relaxed">
                    작가 등록 정보를 바탕으로 운영팀에서 확인 후 갤러리가 로드맵에 노출 됩니다.
                  </p>

                  {/* 작가신청 이용약관 만들고 체크 탭 */}
                  <div className="rounded-xl bg-white border border-[#d8c7b3] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-[#4a3525]">
                        <input
                          type="checkbox"
                          checked={artApplyTermsAgreed}
                          onChange={(e) => setArtApplyTermsAgreed(e.target.checked)}
                          className="w-4 h-4 accent-[#7c4f24] rounded cursor-pointer"
                        />
                        <span>[필수] 작가신청 이용약관 동의</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setArtApplyTermsOpen((prev) => !prev)}
                        className="px-2 py-0.5 rounded-lg hover:bg-[#efe6d8] text-[#7c4f24] font-bold text-xs flex items-center gap-1 transition-all"
                        title="약관 전체 내용 보기"
                      >
                        <span>{artApplyTermsOpen ? '▲' : '▼'}</span>
                      </button>
                    </div>
                    {artApplyTermsOpen && (
                      <div className="mt-2 pt-2 border-t border-[#e3d2b9] text-[11px] text-stone-600 leading-relaxed max-h-32 overflow-y-auto space-y-1 bg-[#faf6f0] p-2 rounded-lg">
                        <p className="font-bold text-[#4a3525]">작가신청 이용약관 안내</p>
                        <p>1. 본인이 직접 창작하거나 저작권을 보유한 작품 및 포트폴리오로 작가 신청을 진행합니다.</p>
                        <p>2. 타인의 저작권을 침해하거나 부적절한 콘텐츠를 등록할 경우 작가 자격 및 갤러리 운영이 제한될 수 있습니다.</p>
                        <p>3. 제출된 활동분야, SNS/홈페이지 정보 및 첨부파일은 작가 심사 및 갤러리 프로필 안내 목적으로 활용됩니다.</p>
                      </div>
                    )}
                  </div>
                </div>

                {artistError && (
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs animate-fadeIn">
                    {artistError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setArtistSignupStep('character');
                    }}
                    className="py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 font-semibold text-xs transition-all cursor-pointer"
                  >
                    ◀ 이전 (캐릭터 선택)
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="flex-1 py-3.5 px-6 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                  >
                    {isSubmittingAuth ? '신청 접수 중...' : '작가 등록 신청 완료'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Bottom Artist Registration Tab (Visible only on login or artist_signup, hidden on signup) */}
        {activeTab !== 'signup' && (
          <div className="mt-6 pt-4 border-t border-[#efe6d8]">
            {activeTab === 'login' ? (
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
                  작가등록
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setActiveTab('login');
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#f5efe6] hover:bg-[#ebdcc9] text-[#5c4330] text-xs font-semibold transition-all cursor-pointer"
              >
                ◀ 일반 관람객 로그인 / 회원가입으로 돌아가기
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
