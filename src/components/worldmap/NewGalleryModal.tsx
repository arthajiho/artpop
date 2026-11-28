'use client';

import React, { useState } from 'react';
import { Artist } from '@/types';
import { useUser } from '@/context/UserContext';
import { saveArtistsToStorage } from '@/lib/supabase';
import { X, Plus, Sparkles, Building2 } from 'lucide-react';

interface NewGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGalleryCreated: (newArtist: Artist) => void;
}

export const NewGalleryModal: React.FC<NewGalleryModalProps> = ({
  isOpen,
  onClose,
  onGalleryCreated,
}) => {
  const { user, playSfx } = useUser();

  const [artistName, setArtistName] = useState(user?.nickname || '');
  const [galleryTitle, setGalleryTitle] = useState('');
  const [buildingType, setBuildingType] = useState<Artist['buildingType']>('wooden_atelier');
  const [bio, setBio] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('✨');

  if (!isOpen) return null;

  const BUILDING_OPTIONS: { id: Artist['buildingType']; name: string; emoji: string }[] = [
    { id: 'wooden_atelier', name: '목조 아틀리에', emoji: '🎨' },
    { id: 'modern_cube', name: '네온 사이버 큐브', emoji: '⚡' },
    { id: 'brick_cottage', name: '브릭 코티지', emoji: '🌿' },
    { id: 'glass_pavilion', name: '글래스 파빌리온', emoji: '🪞' },
    { id: 'fairy_shrine', name: '신비의 도예 랩', emoji: '🏺' },
  ];

  const AVATAR_OPTIONS = ['✨', '🖌️', '🎨', '🌟', '🌙', '🪴', '🌸', '☕', '💎'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryTitle.trim() || !artistName.trim()) return;

    playSfx('gift');

    const newArtist: Artist = {
      id: `artist-${Date.now()}`,
      name: artistName.trim(),
      nickname: galleryTitle.trim(),
      avatar: selectedAvatar,
      bio: bio.trim() || '세상과 소통하는 나만의 2평 화이트 큐브 갤러리입니다.',
      statement: '이 작은 공간에 머물러주셔서 진심으로 감사합니다.',
      themeColor: '#4f46e5',
      buildingType,
      buildingName: galleryTitle.trim(),
      coordinates: {
        x: Math.floor(Math.random() * 60) + 20,
        y: Math.floor(Math.random() * 50) + 25,
      },
      visitorCount: 1,
      artworks: [
        {
          id: `art-${Date.now()}-1`,
          artistId: `artist-${Date.now()}`,
          title: '첫 번째 시선 (First Sight)',
          year: '2026',
          medium: 'Mixed media on linen',
          dimensions: '80 x 100 cm',
          description: '새로운 갤러리의 개관을 기념하여 탄생한 상징적인 작품입니다.',
          imageUrl:
            'https://images.unsplash.com/photo-1547891654-e66ed7ebb968?q=80&w=1000&auto=format&fit=crop',
          wall: 'north',
          wallPosition: 0,
          widthMeter: 0.9,
          heightMeter: 1.1,
          sponsorshipCount: { bouquet: 1, pot: 0, coffee: 2, paint: 0 },
        },
      ],
    };

    onGalleryCreated(newArtist);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn">
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-neutral-100">
        <button
          onClick={() => {
            playSfx('click');
            onClose();
          }}
          className="absolute top-5 right-5 text-neutral-400 hover:text-neutral-700 p-1 rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-md">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-neutral-900">
              새로운 작가 갤러리 개설하기
            </h3>
            <p className="text-xs text-neutral-500">
              월드맵에 나만의 2평 화이트 큐브 건물을 짓고 전시를 시작하세요.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              작가 이름 / 활동명
            </label>
            <input
              type="text"
              required
              value={artistName}
              onChange={(e) => setArtistName(e.target.value)}
              placeholder="예: 클로드 김, 은하수 화가"
              className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-neutral-300 outline-none focus:border-neutral-900 text-neutral-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              갤러리 건물 명칭
            </label>
            <input
              type="text"
              required
              value={galleryTitle}
              onChange={(e) => setGalleryTitle(e.target.value)}
              placeholder="예: 달빛 가든 갤러리, 큐브 707"
              className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-neutral-300 outline-none focus:border-neutral-900 text-neutral-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              건물 디자인 스타일
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BUILDING_OPTIONS.map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setBuildingType(opt.id)}
                  className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-medium text-left transition-all ${
                    buildingType === opt.id
                      ? 'border-neutral-900 bg-neutral-900 text-white shadow-sm'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <span className="text-lg">{opt.emoji}</span>
                  <span className="truncate">{opt.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              작가 심볼 아바타
            </label>
            <div className="flex gap-2 flex-wrap">
              {AVATAR_OPTIONS.map((av) => (
                <button
                  type="button"
                  key={av}
                  onClick={() => setSelectedAvatar(av)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg border transition-all ${
                    selectedAvatar === av
                      ? 'border-amber-500 bg-amber-50 scale-110 shadow-xs'
                      : 'border-neutral-200 hover:bg-neutral-50'
                  }`}
                >
                  {av}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              전시 소개글 (한 줄)
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="관람객들에게 전하고 싶은 전시 테마나 소개를 적어주세요."
              className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-neutral-300 outline-none focus:border-neutral-900 text-neutral-900 resize-none"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold text-xs sm:text-sm shadow-lg hover:brightness-110 transition-all flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              <span>월드맵에 갤러리 개설하기</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
