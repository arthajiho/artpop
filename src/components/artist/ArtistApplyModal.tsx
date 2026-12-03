'use client';

import React, { useState, useEffect } from 'react';
import { useUser } from '@/context/UserContext';

interface ArtistApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PREFERRED_BUILDING_PRESETS = [
  '우드 아틀리에 (코티지형)',
  '달빛 그랜드 아틀리에',
  '햇살 수채화 공방',
  '노을빛 조각 정원',
  '모던 화이트 큐브',
];

export const ArtistApplyModal: React.FC<ArtistApplyModalProps> = ({ isOpen, onClose }) => {
  const { user, playSfx } = useUser();

  const [artistName, setArtistName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [preferredBuilding, setPreferredBuilding] = useState(PREFERRED_BUILDING_PRESETS[0]);
  const [bio, setBio] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setIsSubmitted(false);
    setArtistName(user?.nickname || user?.name || '');
    setContactEmail(user?.email || '');
    setPortfolioUrl(
      user?.snsLinks?.portfolioUrl ||
        user?.snsLinks?.homepage ||
        user?.snsLinks?.instagram ||
        ''
    );
    setPreferredBuilding(PREFERRED_BUILDING_PRESETS[0]);
    setBio('');
  }, [isOpen, user?.nickname, user?.name, user?.email, user?.snsLinks]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = artistName.trim();
    const cleanContact = contactEmail.trim();
    if (!cleanName) {
      setErrorMsg('작가 활동명을 입력해주세요.');
      return;
    }
    if (!cleanContact) {
      setErrorMsg('연락처 또는 이메일을 입력해주세요.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/artist-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artist_name: cleanName,
          contact_email: cleanContact,
          portfolio_url: portfolioUrl.trim(),
          bio: bio.trim(),
          preferred_building: preferredBuilding.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || '신청 접수 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }
      playSfx('gift');
      setIsSubmitted(true);
    } catch {
      setErrorMsg('네트워크 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
      <div className="relative w-full max-w-lg max-h-[90vh] bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#e3d2b9] flex flex-col overflow-hidden text-stone-900">
        {/* Header */}
        <div className="px-6 py-4 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#7c4f24] text-[#fff9e6] flex items-center justify-center text-lg shadow">
              🎨
            </div>
            <div>
              <h2 className="text-base font-bold text-[#4a3525]">작가 등록 신청 (입점 문의)</h2>
              <p className="text-[11px] text-[#8c735e]">
                아트팝 3D 월드맵에 나만의 갤러리 건물 입점을 신청하세요.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              onClose();
            }}
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 text-xs">
          {isSubmitted ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-3xl">
                ✨
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-[#4a3525]">입점 신청이 완료되었습니다</h3>
                <p className="text-xs sm:text-sm text-[#5c4330] leading-relaxed bg-white border border-[#e3d2b9] rounded-2xl p-4">
                  작가 입점 신청이 접수되었습니다. 관리자 확인 후 갤러리 건물이 배정됩니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  onClose();
                }}
                className="w-full py-3 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow"
              >
                확인
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  작가 활동명 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={artistName}
                  onChange={(e) => setArtistName(e.target.value)}
                  placeholder="예: 이은우 / Studio Sol"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  연락처 / 이메일 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="예: artist@example.com 또는 010-1234-5678"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  포트폴리오 / SNS 링크
                </label>
                <input
                  type="text"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="예: https://instagram.com/artist 또는 포트폴리오 URL"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  희망 갤러리 건물 / 스타일
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PREFERRED_BUILDING_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        setPreferredBuilding(preset);
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all ${
                        preferredBuilding === preset
                          ? 'bg-[#7c4f24] text-white border-[#7c4f24]'
                          : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f5efe6]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={preferredBuilding}
                  onChange={(e) => setPreferredBuilding(e.target.value)}
                  placeholder="희망하는 건물 스타일이나 갤러리 명칭을 입력하세요"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  작가 소개 및 전시 계획
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="주요 작업 분야, 작품 스타일, 전시하고 싶은 작품에 대해 간단히 소개해주세요."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24] resize-none"
                />
              </div>

              <div className="pt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    onClose();
                  }}
                  className="px-4 py-3 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5c4330] font-semibold"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold shadow"
                >
                  {isSubmitting ? '입점 신청 접수 중...' : '작가 입점 신청 제출'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
