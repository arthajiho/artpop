'use client';

import React, { useEffect, useRef } from 'react';
import {
  CharacterCustom,
  CharacterEyeShape,
  CharacterGender,
  CharacterHairStyle,
  CharacterSkinColor,
} from '@/types';

export const CHAR_SKIN_PRESETS: Record<
  CharacterSkinColor,
  { label: string; hex: string; top: string; mid: string; bot: string; three: number }
> = {
  cream: { label: '밀키 크림', hex: '#fff0e6', top: '#fff4ec', mid: '#fff0e5', bot: '#f8d7c5', three: 0xfff0e6 },
  peach: { label: '홍조 피치', hex: '#ffe3da', top: '#ffeae4', mid: '#ffe2da', bot: '#f6c4b8', three: 0xffe3da },
  warm:  { label: '소프트 베이지', hex: '#f4cfb4', top: '#fae1ca', mid: '#f4cfb4', bot: '#e4b28d', three: 0xf4cfb4 },
  tan:   { label: '허니 브라운', hex: '#d8a07a', top: '#e8b895', mid: '#dda47d', bot: '#c7865b', three: 0xd8a07a },
};

export const CHAR_HAIR_PRESETS: Record<CharacterGender, Array<{ id: CharacterHairStyle; label: string }>> = {
  female: [
    { id: 'bob', label: '단발 보브' },
    { id: 'long', label: '롱 웨이브' },
    { id: 'twintail', label: '양갈래 트윈' },
  ],
  male: [
    { id: 'leaf', label: '댄디 리프컷' },
    { id: 'comma', label: '쉼표 가르마' },
    { id: 'fluffy', label: '포근 복슬펌' },
  ],
};

export const CHAR_EYE_PRESETS: Array<{ id: CharacterEyeShape; label: string }> = [
  { id: 'lucid', label: '초롱 루시드' },
  { id: 'quiet', label: '조용한 눈' },
  { id: 'sparkle', label: '별빛 반짝' },
  { id: 'smile', label: '생긋 눈웃음' },
];

export const DEFAULT_CHAR_CUSTOM: CharacterCustom = {
  gender: 'female',
  hairStyle: 'bob',
  skinColor: 'cream',
  eyeShape: 'lucid',
};

interface Props {
  value: CharacterCustom;
  onChange: (next: CharacterCustom) => void;
  onSfxClick?: () => void;
}

export const CharacterCustomizerCard: React.FC<Props> = ({ value, onChange, onSfxClick }) => {
  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = previewRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    const skin = CHAR_SKIN_PRESETS[value.skinColor] || CHAR_SKIN_PRESETS.cream;
    const isMale = value.gender === 'male';
    const hair = value.hairStyle;

    // Warm card backdrop + floor shadow
    const bg = ctx.createRadialGradient(w / 2, h / 2 - 4, 8, w / 2, h / 2, 58);
    bg.addColorStop(0, '#fff7ed');
    bg.addColorStop(1, '#f5e6d3');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 14);
    ctx.fill();

    ctx.fillStyle = 'rgba(124, 79, 36, 0.16)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 10, 26, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Back hair silhouette behind head/torso
    ctx.fillStyle = '#181826';
    if (hair === 'long') {
      ctx.beginPath();
      ctx.roundRect(w / 2 - 31, 34, 62, 66, 22);
      ctx.fill();
    } else if (hair === 'twintail') {
      ctx.beginPath();
      ctx.ellipse(w / 2 - 33, 62, 10, 26, 0.25, 0, Math.PI * 2);
      ctx.ellipse(w / 2 + 33, 62, 10, 26, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.arc(w / 2 - 27, 42, 4.5, 0, Math.PI * 2);
      ctx.arc(w / 2 + 27, 42, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (hair === 'bob') {
      ctx.beginPath();
      ctx.roundRect(w / 2 - 30, 32, 60, 46, 20);
      ctx.fill();
    }

    // Legs & boots
    if (isMale) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(w / 2 - 12, 95, 9, 16);
      ctx.fillRect(w / 2 + 3, 95, 9, 16);
    } else {
      ctx.fillStyle = '#1e202b';
      ctx.fillRect(w / 2 - 10, 96, 6, 13);
      ctx.fillRect(w / 2 + 4, 96, 6, 13);
    }
    ctx.fillStyle = '#7c3810';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 13, 108, 11, 8, 3);
    ctx.roundRect(w / 2 + 2, 108, 11, 8, 3);
    ctx.fill();

    // Knit sweater torso
    ctx.fillStyle = '#d4aa7c';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 15, 76, 30, 22, 8);
    ctx.fill();

    // Collar + Bow / Tie
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 7, 76);
    ctx.lineTo(w / 2, 85);
    ctx.lineTo(w / 2 + 7, 76);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isMale ? '#1e3a8a' : '#be123c';
    if (isMale) {
      ctx.fillRect(w / 2 - 2, 81, 4, 13);
    } else {
      ctx.beginPath();
      ctx.arc(w / 2, 82, 3.2, 0, Math.PI * 2);
      ctx.moveTo(w / 2, 82);
      ctx.lineTo(w / 2 - 7, 79);
      ctx.lineTo(w / 2 - 7, 85);
      ctx.closePath();
      ctx.moveTo(w / 2, 82);
      ctx.lineTo(w / 2 + 7, 79);
      ctx.lineTo(w / 2 + 7, 85);
      ctx.closePath();
      ctx.fill();
    }

    if (!isMale) {
      ctx.fillStyle = '#181922';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 14, 93);
      ctx.lineTo(w / 2 + 14, 93);
      ctx.lineTo(w / 2 + 20, 106);
      ctx.lineTo(w / 2 - 20, 106);
      ctx.closePath();
      ctx.fill();
    }

    // Face
    ctx.fillStyle = skin.mid;
    ctx.beginPath();
    ctx.ellipse(w / 2, 52, 26, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    [-15, 15].forEach((dx) => {
      ctx.fillStyle = 'rgba(255, 130, 154, 0.55)';
      ctx.beginPath();
      ctx.ellipse(w / 2 + dx, 60, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Eye preview
    const eye = value.eyeShape;
    [-10, 10].forEach((dx) => {
      const ex = w / 2 + dx;
      const ey = 52;
      if (eye === 'smile') {
        ctx.strokeStyle = '#14141d';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + 2, 5, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 5.8, eye === 'quiet' ? 4.4 : 6.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = eye === 'sparkle' ? '#1d4ed8' : eye === 'quiet' ? '#334155' : '#4c1d95';
        ctx.beginPath();
        ctx.ellipse(ex, ey + (eye === 'quiet' ? 0.6 : 0), 4.4, eye === 'quiet' ? 3.8 : 5.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0f0e18';
        ctx.beginPath();
        ctx.arc(ex, ey + 0.5, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 1.8, ey - 2, 1.8, 0, Math.PI * 2);
        ctx.fill();
        if (eye === 'sparkle') {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(ex + 1.6, ey + 2, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = eye === 'quiet' ? 2.6 : 2.2;
        ctx.beginPath();
        if (eye === 'quiet') {
          ctx.moveTo(ex - 6.2, ey - 2.6);
          ctx.lineTo(ex + 6.2, ey - 2.6);
        } else {
          ctx.moveTo(ex - 6, ey - 2);
          ctx.quadraticCurveTo(ex, ey - 7.5, ex + 6, ey - 2);
        }
        ctx.stroke();
      }
    });

    // Cat smile
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 4, 65);
    ctx.quadraticCurveTo(w / 2, 68, w / 2 + 4, 65);
    ctx.stroke();

    // Hair bangs
    ctx.fillStyle = '#181826';
    ctx.beginPath();
    ctx.ellipse(w / 2, 34, 27, 13, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    if (hair === 'fluffy') {
      [-18, -9, 0, 9, 18].forEach((bx, bi) => {
        ctx.beginPath();
        ctx.arc(w / 2 + bx, 35 + (bi % 2) * 2, 7.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (hair === 'comma') {
      ctx.beginPath();
      ctx.arc(w / 2 - 8, 39, 9, 0, Math.PI);
      ctx.arc(w / 2 + 11, 38, 10, 0.2, Math.PI * 0.9);
      ctx.fill();
    } else {
      for (let bx = -20; bx <= 20; bx += 7) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + bx - 4, 32);
        ctx.lineTo(w / 2 + bx, 43);
        ctx.lineTo(w / 2 + bx + 4, 32);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Slanted artist beret
    ctx.save();
    ctx.translate(w / 2 - 6, 22);
    ctx.rotate(-0.22);
    ctx.fillStyle = isMale ? '#1e3a5f' : '#9f1239';
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(-8, 1, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, [value]);

  const handleGenderChange = (gender: CharacterGender) => {
    onSfxClick?.();
    const valid = CHAR_HAIR_PRESETS[gender].map((h) => h.id);
    const nextHair = valid.includes(value.hairStyle) ? value.hairStyle : CHAR_HAIR_PRESETS[gender][0].id;
    onChange({ ...value, gender, hairStyle: nextHair });
  };

  const hairs = CHAR_HAIR_PRESETS[value.gender];

  return (
    <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-[#4a3525]">🍁 내 캐릭터 커스텀 (메이플 스타일)</span>
        <span className="text-[10px] text-[#8c735e]">가입 즉시 3D 캐릭터 반영</span>
      </div>

      <div className="flex gap-3 items-start">
        <div className="flex flex-col items-center gap-1 flex-shrink-0">
          <canvas
            ref={previewRef}
            width={104}
            height={120}
            className="rounded-xl border border-[#d8c7b3] shadow-inner bg-[#fff7ed]"
          />
          <span className="text-[10px] font-semibold text-[#7c4f24]">실시간 미리보기</span>
        </div>

        <div className="flex-1 space-y-2 min-w-0">
          <div>
            <div className="text-[10px] font-bold text-[#5c4330] mb-1">성별 / 기본 체형</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleGenderChange('female')}
                className={`py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
                  value.gender === 'female'
                    ? 'bg-[#7c4f24] text-white border-[#7c4f24]'
                    : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f3ead8]'
                }`}
              >
                👧 여자 캐릭터
              </button>
              <button
                type="button"
                onClick={() => handleGenderChange('male')}
                className={`py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
                  value.gender === 'male'
                    ? 'bg-[#7c4f24] text-white border-[#7c4f24]'
                    : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f3ead8]'
                }`}
              >
                👦 남자 캐릭터
              </button>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold text-[#5c4330] mb-1">기본 헤어 스타일</div>
            <div className="grid grid-cols-3 gap-1">
              {hairs.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    onSfxClick?.();
                    onChange({ ...value, hairStyle: h.id });
                  }}
                  className={`py-1 px-1 rounded-lg border text-[10px] font-semibold truncate transition-all ${
                    value.hairStyle === h.id
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f3ead8]'
                  }`}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold text-[#5c4330] mb-1">피부 색상</div>
            <div className="grid grid-cols-4 gap-1">
              {(Object.entries(CHAR_SKIN_PRESETS) as Array<
                [CharacterSkinColor, (typeof CHAR_SKIN_PRESETS)[CharacterSkinColor]]
              >).map(([sk, sv]) => (
                <button
                  key={sk}
                  type="button"
                  onClick={() => {
                    onSfxClick?.();
                    onChange({ ...value, skinColor: sk });
                  }}
                  className={`py-1 px-1 rounded-lg border flex items-center justify-center gap-1 text-[10px] transition-all ${
                    value.skinColor === sk
                      ? 'border-[#7c4f24] ring-1 ring-[#7c4f24] bg-white font-bold'
                      : 'border-[#d8c7b3] bg-white/80 hover:bg-white font-medium'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-stone-300 flex-shrink-0"
                    style={{ backgroundColor: sv.hex }}
                  />
                  <span className="truncate">{sv.label.split(' ')[1] || sv.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold text-[#5c4330] mb-1">눈 모양</div>
            <div className="grid grid-cols-2 gap-1">
              {CHAR_EYE_PRESETS.map((ey) => (
                <button
                  key={ey.id}
                  type="button"
                  onClick={() => {
                    onSfxClick?.();
                    onChange({ ...value, eyeShape: ey.id });
                  }}
                  className={`py-1 px-1.5 rounded-lg border text-[10px] font-semibold truncate transition-all ${
                    value.eyeShape === ey.id
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#f3ead8]'
                  }`}
                >
                  {ey.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
