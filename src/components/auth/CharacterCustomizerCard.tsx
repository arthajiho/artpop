'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  CharacterCustom,
  CharacterEyeShape,
  CharacterGender,
  CharacterHairStyle,
  CharacterSkinColor,
} from '@/types';
import { build3DCharacterRig } from '@/components/worldmap/build3DCharacterRig';
import { disposeObject3D } from '@/lib/threeCleanup';

export const CHAR_SKIN_PRESETS: Record<
  CharacterSkinColor,
  { label: string; hex: string; top: string; mid: string; bot: string; three: number }
> = {
  cream: { label: '밀키 크림', hex: '#ffeede', top: '#fff6ee', mid: '#ffeada', bot: '#ebbfa0', three: 0xffeada },
  peach: { label: '홍조 피치', hex: '#ffc6b8', top: '#ffdcd3', mid: '#ffc6b8', bot: '#e09382', three: 0xffc6b8 },
  warm:  { label: '소프트 베이지', hex: '#e8b288', top: '#f4c8a4', mid: '#e8b288', bot: '#c48356', three: 0xe8b288 },
  tan:   { label: '허니 브라운', hex: '#ba7646', top: '#cf8c5c', mid: '#ba7646', bot: '#8c4f27', three: 0xba7646 },
};

export const CHAR_HAIR_PRESETS: Record<CharacterGender, Array<{ id: CharacterHairStyle; label: string }>> = {
  female: [
    { id: 'bob', label: '단발 머리' },
  ],
  male: [
    { id: 'sport', label: '스포츠 머리' },
  ],
};

export const CHAR_EYE_PRESETS: Array<{ id: CharacterEyeShape; label: string }> = [
  { id: 'lucid', label: '스타일1' },
  { id: 'quiet', label: '스타일2' },
  { id: 'sparkle', label: '스타일3' },
  { id: 'smile', label: '스타일4' },
];

export const DEFAULT_CHAR_CUSTOM: CharacterCustom = {
  gender: 'female',
  hairStyle: 'bob',
  skinColor: 'cream',
  eyeShape: 'lucid',
};

export interface DrawCharacterOptions {
  withBackdrop?: boolean;
  walkPhase?: number; // 0 = idle (exact signup preview), -1..1 = walking step swing
}

export function drawCharacterIllustration(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  value: CharacterCustom,
  options: DrawCharacterOptions = {}
) {
  const { withBackdrop = true, walkPhase = 0 } = options;
  const w = 116;
  const h = 148;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.scale(canvasWidth / w, canvasHeight / h);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const skin = CHAR_SKIN_PRESETS[value?.skinColor] || CHAR_SKIN_PRESETS.cream;
  const isMale = value?.gender === 'male';
  const cx = w / 2; // 58
  const ink = '#231712';

  // 1. Optional Clean White Studio Backdrop + Soft Contact Shadow under Bare Feet
  if (withBackdrop) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 14);
    ctx.fill();

    const shGrad = ctx.createRadialGradient(cx, 139, 2, cx, 139, 26);
    shGrad.addColorStop(0, 'rgba(60, 40, 25, 0.16)');
    shGrad.addColorStop(1, 'rgba(60, 40, 25, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(cx, 139, 25, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Female Shorter Bob Cut Back Hair Volume (단발 머리 기장을 좀더 짧게 - Neat Chin/Upper-Jaw Length)
  if (!isMale) {
    ctx.fillStyle = '#232020';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 27, 35);
    ctx.bezierCurveTo(cx - 32.5, 45, cx - 31.5, 55.5, cx - 23.5, 61.2);
    ctx.quadraticCurveTo(cx - 17.5, 63.2, cx - 10, 62.0);
    ctx.lineTo(cx + 12, 62.0);
    ctx.quadraticCurveTo(cx + 22.5, 63.0, cx + 28.0, 59.5);
    ctx.bezierCurveTo(cx + 33.8, 54.0, cx + 33.5, 42.5, cx + 28, 33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Walking step offsets (0 when idle in signup preview)
  const leftLegDx = -walkPhase * 1.2;
  const leftLegDy = Math.max(-2.6, Math.min(1.6, -walkPhase * 2.2));
  const rightLegDx = walkPhase * 1.2;
  const rightLegDy = Math.max(-2.6, Math.min(1.6, walkPhase * 2.2));

  // 3. Bare Lower Legs & Detailed Bare Feet with 5 Toes (맨발, matching Reference Photos 1 & 2)
  // Left leg & outward-angled bare foot
  ctx.save();
  ctx.translate(leftLegDx, leftLegDy);
  ctx.fillStyle = skin.mid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx - 11.5, 111 - leftLegDy);
  ctx.lineTo(cx - 11.0, 127.5);
  ctx.quadraticCurveTo(cx - 11.2, 130.2, cx - 15.5, 132.2);
  ctx.quadraticCurveTo(cx - 19.2, 133.8, cx - 18.5, 136.0);
  ctx.quadraticCurveTo(cx - 17.0, 137.8, cx - 12.2, 137.2);
  ctx.quadraticCurveTo(cx - 7.5, 136.3, cx - 4.5, 135.5);
  ctx.quadraticCurveTo(cx - 3.0, 134.8, cx - 3.6, 131.5);
  ctx.lineTo(cx - 4.2, 111 - leftLegDy);
  ctx.closePath();
  ctx.fill();
  // Cel-shading under shorts on upper calf
  ctx.fillStyle = skin.bot;
  ctx.beginPath();
  ctx.rect(cx - 11.2, 111 - leftLegDy, 6.8, 3.6);
  ctx.fill();
  ctx.stroke();

  // Left foot toe separation lines & ankle mark
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.05;
  [
    [cx - 16.5, 136.5, cx - 14.5, 134.8],
    [cx - 14.8, 137.1, cx - 12.8, 135.3],
    [cx - 12.8, 137.2, cx - 11.0, 135.5],
    [cx - 10.6, 137.0, cx - 9.2, 135.4],
  ].forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  });
  // Left ankle bone tick
  ctx.strokeStyle = '#6e4736';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx - 6.0, 131.5, 1.3, -0.4, 1.4);
  ctx.stroke();
  ctx.restore();

  // Right leg & forward-facing bare foot with 5 sculpted toes
  ctx.save();
  ctx.translate(rightLegDx, rightLegDy);
  ctx.fillStyle = skin.mid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx + 3.8, 111 - rightLegDy);
  ctx.lineTo(cx + 5.2, 129.0);
  ctx.quadraticCurveTo(cx + 4.8, 132.5, cx + 2.8, 135.8);
  ctx.quadraticCurveTo(cx + 2.2, 138.8, cx + 4.8, 139.2);
  ctx.lineTo(cx + 12.6, 139.2);
  ctx.quadraticCurveTo(cx + 15.2, 138.6, cx + 14.4, 135.2);
  ctx.quadraticCurveTo(cx + 13.4, 131.5, cx + 13.0, 128.5);
  ctx.lineTo(cx + 11.5, 111 - rightLegDy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = skin.bot;
  ctx.beginPath();
  ctx.rect(cx + 4.0, 111 - rightLegDy, 7.2, 3.6);
  ctx.fill();
  ctx.stroke();

  // Right foot toe separation lines & ankle mark
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.05;
  [cx + 5.2, cx + 7.5, cx + 9.8, cx + 12.0].forEach((tx) => {
    ctx.beginPath();
    ctx.moveTo(tx, 139.0);
    ctx.lineTo(tx + 0.2, 136.4);
    ctx.stroke();
  });
  ctx.strokeStyle = '#6e4736';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx + 11.2, 131.5, 1.2, 1.6, 3.2);
  ctx.stroke();
  ctx.restore();

  // 4. Left Arm & Hand (Behind Torso Edge, matching Reference Pose)
  ctx.save();
  if (walkPhase !== 0) {
    ctx.translate(cx - 11.5, 74.0);
    ctx.rotate(walkPhase * 0.12);
    ctx.translate(-(cx - 11.5), -74.0);
  }
  ctx.fillStyle = skin.mid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx - 12.5, 76);
  ctx.quadraticCurveTo(cx - 16.5, 86, cx - 18.8, 96.5);
  ctx.quadraticCurveTo(cx - 21.2, 99.8, cx - 20.0, 103.5);
  ctx.quadraticCurveTo(cx - 18.2, 106.0, cx - 14.8, 105.0);
  ctx.quadraticCurveTo(cx - 13.2, 103.2, cx - 13.8, 98.0);
  ctx.lineTo(cx - 10.2, 82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Left hand curled finger detail
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(cx - 16.2, 100.2);
  ctx.quadraticCurveTo(cx - 17.8, 102.0, cx - 16.0, 103.5);
  ctx.stroke();
  ctx.restore();

  // 5. Black Shorts (검은 반바지, with Pockets, Center Seam & Folds like Reference Photos)
  ctx.fillStyle = '#242429';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 13.2, 95.0);
  ctx.lineTo(cx + 13.2, 95.0);
  ctx.lineTo(cx + 15.2, 111.5);
  ctx.quadraticCurveTo(cx + 8.0, 113.2, cx + 1.4, 111.8);
  ctx.lineTo(cx - 0.2, 103.5);
  ctx.lineTo(cx - 1.4, 111.4);
  ctx.quadraticCurveTo(cx - 8.2, 112.6, cx - 14.6, 111.0);
  ctx.closePath();
  ctx.fill();

  // Shorts inner-leg shadow
  ctx.fillStyle = '#151519';
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, 96);
  ctx.lineTo(cx + 2.5, 96);
  ctx.lineTo(cx + 3.5, 111.5);
  ctx.lineTo(cx - 0.2, 103.5);
  ctx.lineTo(cx - 1.4, 111.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shorts pocket seams & center fly stitch
  ctx.strokeStyle = '#4b4b57';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - 0.6, 95.5);
  ctx.lineTo(cx - 0.6, 103.2);
  ctx.moveTo(cx - 13.0, 99.5);
  ctx.quadraticCurveTo(cx - 10.0, 99.0, cx - 9.2, 95.5);
  ctx.moveTo(cx + 13.2, 100.2);
  ctx.quadraticCurveTo(cx + 9.5, 99.2, cx + 8.5, 95.5);
  ctx.stroke();

  // 6. White Short-Sleeve T-Shirt (흰색 반팔) + Neck
  // Neck with chin cast shadow
  ctx.fillStyle = skin.mid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 4.5, 64.5);
  ctx.lineTo(cx - 5.2, 73.5);
  ctx.quadraticCurveTo(cx, 76.5, cx + 5.2, 73.5);
  ctx.lineTo(cx + 4.5, 64.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = skin.bot;
  ctx.beginPath();
  ctx.ellipse(cx, 66.8, 4.4, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Left short sleeve (흰색 반팔 좌측 소매)
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx - 11.0, 71.8);
  ctx.quadraticCurveTo(cx - 15.8, 73.5, cx - 17.2, 81.5);
  ctx.lineTo(cx - 11.2, 83.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // T-Shirt Torso (흰색 반팔 몸통)
  const shirtGrad = ctx.createLinearGradient(cx - 12, 71, cx + 13, 96);
  shirtGrad.addColorStop(0, '#ffffff');
  shirtGrad.addColorStop(0.7, '#f8fafc');
  shirtGrad.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = shirtGrad;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 11.2, 71.5);
  ctx.lineTo(cx - 5.2, 70.5);
  ctx.quadraticCurveTo(cx - 0.5, 76.2, cx + 5.2, 70.5);
  ctx.lineTo(cx + 11.2, 71.5);
  ctx.quadraticCurveTo(cx + 13.2, 82, cx + 13.6, 94.5);
  ctx.quadraticCurveTo(cx, 96.8, cx - 13.6, 94.5);
  ctx.quadraticCurveTo(cx - 14.0, 88, cx - 11.2, 71.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // T-Shirt collar ribbing & realistic hem folds
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.quadraticCurveTo(cx - 0.5, 77.6, cx + 6.2, 71.2);
  ctx.moveTo(cx - 9.5, 91.5);
  ctx.quadraticCurveTo(cx - 2.0, 93.2, cx + 8.5, 90.8);
  ctx.moveTo(cx + 3.5, 88.5);
  ctx.quadraticCurveTo(cx + 8.2, 89.8, cx + 11.8, 88.0);
  ctx.stroke();

  // 7. Right Arm, Short Sleeve & Clenched Chibi Fist (Foreground, matching Reference Pose)
  ctx.save();
  if (walkPhase !== 0) {
    ctx.translate(cx + 11.5, 74.0);
    ctx.rotate(-walkPhase * 0.12);
    ctx.translate(-(cx + 11.5), -74.0);
  }
  ctx.fillStyle = skin.mid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx + 11.2, 75.0);
  ctx.quadraticCurveTo(cx + 16.5, 84.5, cx + 17.2, 97.5);
  ctx.quadraticCurveTo(cx + 18.5, 102.5, cx + 14.5, 104.8);
  ctx.quadraticCurveTo(cx + 10.2, 105.8, cx + 8.5, 102.5);
  ctx.quadraticCurveTo(cx + 7.8, 99.5, cx + 11.2, 97.2);
  ctx.lineTo(cx + 10.2, 83.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right hand thumb & knuckle lines
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx + 10.4, 99.5);
  ctx.quadraticCurveTo(cx + 11.8, 101.2, cx + 10.5, 103.0);
  ctx.moveTo(cx + 12.6, 104.5);
  ctx.lineTo(cx + 12.6, 102.8);
  ctx.moveTo(cx + 14.8, 104.2);
  ctx.lineTo(cx + 14.8, 102.6);
  ctx.stroke();

  // Right short sleeve (흰색 반팔 우측 소매)
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(cx + 10.5, 71.5);
  ctx.quadraticCurveTo(cx + 16.5, 73.5, cx + 17.5, 82.0);
  ctx.lineTo(cx + 10.8, 83.6);
  ctx.quadraticCurveTo(cx + 9.2, 77.5, cx + 10.5, 71.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 8. Ears (Matching Reference Photos 1 & 2)
  const drawDetailedEar = (side: number) => {
    const ex = cx + side * 24.5;
    const ey = 51.0;
    ctx.fillStyle = skin.mid;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 5.2, 6.2, side * -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner ear shadow & C-curve lineart
    ctx.fillStyle = skin.bot;
    ctx.beginPath();
    ctx.ellipse(ex - side * 0.5, ey + 0.3, 2.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6e4736';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(ex - side * 0.4, ey + 0.2, 2.6, side > 0 ? -1.2 : 1.9, side > 0 ? 1.8 : 4.4);
    ctx.stroke();
  };
  if (isMale) {
    drawDetailedEar(-1);
    drawDetailedEar(1);
  } else {
    drawDetailedEar(1);
  }

  // 9. Chibi Head Contour & Cel-Shaded Face (No Cheek Blush!)
  const faceGrad = ctx.createRadialGradient(cx - 4, 42, 4, cx, 46, 28);
  faceGrad.addColorStop(0, skin.top);
  faceGrad.addColorStop(0.68, skin.mid);
  faceGrad.addColorStop(1, skin.bot);
  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 23.5, 38.0);
  ctx.bezierCurveTo(cx - 25.5, 48.0, cx - 25.0, 58.5, cx - 15.0, 63.2);
  ctx.quadraticCurveTo(cx - 2.0, 67.2, cx + 13.5, 63.0);
  ctx.bezierCurveTo(cx + 24.5, 58.5, cx + 25.2, 47.0, cx + 23.2, 36.0);
  ctx.bezierCurveTo(cx + 20.0, 22.0, cx - 20.0, 22.0, cx - 23.5, 38.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 10. Expressive Eyebrows (Male: Bold Thick Brows like Photo 1 / Female: Arched Brows like Photo 2)
  ctx.fillStyle = '#1f1816';
  ctx.strokeStyle = '#1f1816';
  if (isMale) {
    // Bold sculpted male eyebrows
    // Left brow
    ctx.beginPath();
    ctx.moveTo(cx - 20.5, 39.5);
    ctx.quadraticCurveTo(cx - 15.5, 36.2, cx - 9.2, 41.2);
    ctx.quadraticCurveTo(cx - 10.0, 42.8, cx - 15.5, 39.6);
    ctx.quadraticCurveTo(cx - 18.8, 39.8, cx - 20.5, 39.5);
    ctx.closePath();
    ctx.fill();
    // Right brow
    ctx.beginPath();
    ctx.moveTo(cx - 2.5, 41.5);
    ctx.quadraticCurveTo(cx + 6.5, 35.8, cx + 15.8, 38.8);
    ctx.quadraticCurveTo(cx + 12.0, 39.6, cx + 6.5, 39.2);
    ctx.quadraticCurveTo(cx + 1.0, 41.5, cx - 2.5, 41.5);
    ctx.closePath();
    ctx.fill();
  } else {
    // Neat arched female eyebrows
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(cx - 19.2, 40.5);
    ctx.quadraticCurveTo(cx - 14.2, 37.8, cx - 9.2, 40.2);
    ctx.moveTo(cx + 1.5, 40.0);
    ctx.quadraticCurveTo(cx + 8.5, 37.5, cx + 15.5, 40.2);
    ctx.stroke();
  }

  // 4-Point Star Helper for 스타일3 (Sparkle)
  const drawMiniStar = (sx: number, sy: number, rOut: number, rIn: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? rOut : rIn;
      if (i === 0) ctx.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
      else ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  };

  // 11. High-Detail Expressive Chibi Eyes (Matching Reference Photos 1 & 2)
  const eye = value?.eyeShape || 'lucid';
  const eyeConfigs = [
    { ex: cx - 13.8, ey: 48.2, rx: 5.0, ry: 5.8, isLeft: true },
    { ex: cx + 7.8, ey: 48.2, rx: 6.2, ry: 6.0, isLeft: false },
  ];

  eyeConfigs.forEach(({ ex, ey, rx, ry, isLeft }) => {
    if (eye === 'smile') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, ey + 2.0, rx * 0.92, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      return;
    }

    const isQuiet = eye === 'quiet';
    const isSparkle = eye === 'sparkle';
    const curRy = isQuiet ? ry * 0.74 : ry;

    // Double-eyelid crease line above eye
    ctx.strokeStyle = '#6e4736';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(ex - rx * 0.85, ey - curRy - 1.2);
    ctx.quadraticCurveTo(ex, ey - curRy - 3.2, ex + rx * 0.9, ey - curRy - 1.0);
    ctx.stroke();

    // White sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, rx, curRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rich Dark-Brown / Espresso Iris
    const irisRx = rx * 0.78;
    const irisRy = curRy * 0.88;
    const irisX = ex - 0.3;
    const irisY = ey + 0.2;
    const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
    if (isSparkle) {
      irisGrad.addColorStop(0, '#1a1210');
      irisGrad.addColorStop(0.45, '#3b261e');
      irisGrad.addColorStop(0.8, '#7c5341');
      irisGrad.addColorStop(1, '#d9a07e');
    } else if (isQuiet) {
      irisGrad.addColorStop(0, '#141214');
      irisGrad.addColorStop(0.5, '#2d2629');
      irisGrad.addColorStop(1, '#635358');
    } else {
      irisGrad.addColorStop(0, '#1a1210');
      irisGrad.addColorStop(0.5, '#362621');
      irisGrad.addColorStop(0.85, '#594139');
      irisGrad.addColorStop(1, '#7d5d52');
    }
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil center
    ctx.fillStyle = '#120c0a';
    ctx.beginPath();
    ctx.ellipse(irisX, irisY + 0.2, irisRx * 0.52, irisRy * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glossy White Catchlights
    if (isSparkle) {
      drawMiniStar(irisX + 1.4, irisY - 1.6, 2.3, 0.85, '#ffffff');
      drawMiniStar(irisX - 1.4, irisY + 1.8, 1.4, 0.5, '#fef08a');
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(irisX + 1.4, irisY - 1.5, irisRx * 0.36, irisRy * 0.34, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(irisX - 1.2, irisY + 1.8, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold Sculpted Upper Eyelash Arch
    ctx.strokeStyle = '#17100e';
    ctx.lineWidth = isQuiet ? 2.3 : 2.4;
    ctx.beginPath();
    if (isQuiet) {
      ctx.moveTo(ex - rx - 0.4, ey - curRy * 0.35);
      ctx.quadraticCurveTo(ex, ey - curRy * 0.65, ex + rx + 0.6, ey - curRy * 0.35);
    } else {
      ctx.moveTo(ex - rx - 0.3, ey - curRy * 0.15);
      ctx.quadraticCurveTo(ex, ey - curRy * 1.25, ex + rx + 0.5, ey - curRy * 0.15);
    }
    ctx.stroke();

    // Female winged outer lash tip (like Reference Photo 2)
    if (!isMale) {
      ctx.fillStyle = '#17100e';
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(ex - rx + 0.4, ey - 1.0);
        ctx.lineTo(ex - rx - 2.0, ey - 2.4);
        ctx.lineTo(ex - rx + 1.2, ey - 2.6);
      } else {
        ctx.moveTo(ex + rx - 0.4, ey - 1.0);
        ctx.lineTo(ex + rx + 2.4, ey - 2.5);
        ctx.lineTo(ex + rx - 1.2, ey - 2.8);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Subtle lower eyelid line
    ctx.strokeStyle = '#5c3d30';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(ex - rx * 0.65, ey + curRy + 0.3);
    ctx.quadraticCurveTo(ex, ey + curRy + 1.1, ex + rx * 0.65, ey + curRy + 0.2);
    ctx.stroke();
  });

  // 12. Sculpted Nose Tick + White Nose Highlight Dot & Gentle Confident Smile
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 4.4, 52.2, 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5c3a2a';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(cx - 4.2, 53.0);
  ctx.quadraticCurveTo(cx - 4.6, 54.0, cx - 3.6, 54.2);
  ctx.stroke();

  // Gentle confident smile
  ctx.strokeStyle = '#3b2219';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 5.2, 58.2);
  ctx.quadraticCurveTo(cx - 0.8, 59.8, cx + 4.2, 57.6);
  ctx.stroke();

  // 13. Signature Hairstyles Matching Reference Photos 1 (Male) & 2 (Female with Shorter Bob Cut)
  const hairMain = '#262322';
  const hairDark = '#1a1716';

  if (isMale) {
    // MALE HAIRSTYLE (Reference Photo 1: Natural Center-Parted Two-Block Sporty Cut)
    ctx.fillStyle = hairMain;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.55;

    ctx.beginPath();
    ctx.moveTo(cx - 2.2, 26.8);
    ctx.bezierCurveTo(cx - 9.0, 26.5, cx - 13.8, 31.0, cx - 14.8, 36.2);
    ctx.bezierCurveTo(cx - 15.2, 32.0, cx - 14.0, 28.5, cx - 12.2, 27.2);
    ctx.bezierCurveTo(cx - 18.5, 29.5, cx - 21.8, 35.5, cx - 22.8, 43.5);
    ctx.lineTo(cx - 24.5, 36.5);
    ctx.bezierCurveTo(cx - 28.2, 31.0, cx - 28.8, 25.0, cx - 25.8, 21.0);
    ctx.lineTo(cx - 28.5, 21.2);
    ctx.bezierCurveTo(cx - 23.0, 12.0, cx - 9.5, 11.2, cx - 1.5, 13.8);
    ctx.bezierCurveTo(cx + 12.5, 11.2, cx + 27.5, 15.5, cx + 29.8, 29.5);
    ctx.bezierCurveTo(cx + 30.8, 36.5, cx + 29.0, 42.0, cx + 26.8, 45.2);
    ctx.lineTo(cx + 23.5, 44.5);
    ctx.lineTo(cx + 20.5, 49.0);
    ctx.bezierCurveTo(cx + 20.2, 42.0, cx + 19.5, 36.8, cx + 15.5, 32.5);
    ctx.lineTo(cx + 12.5, 36.2);
    ctx.bezierCurveTo(cx + 10.0, 32.0, cx + 6.5, 28.5, cx + 2.8, 27.5);
    ctx.bezierCurveTo(cx + 3.2, 31.5, cx + 2.8, 34.8, cx + 1.8, 37.2);
    ctx.bezierCurveTo(cx + 0.5, 32.8, cx + 0.2, 28.2, cx - 2.2, 26.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Center part groove & internal hair layer lines
    ctx.strokeStyle = hairDark;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 1.5, 13.8);
    ctx.quadraticCurveTo(cx - 3.5, 20.0, cx - 2.2, 26.8);
    ctx.moveTo(cx - 16.5, 21.5);
    ctx.quadraticCurveTo(cx - 21.0, 27.5, cx - 21.5, 34.0);
    ctx.moveTo(cx + 14.0, 21.5);
    ctx.quadraticCurveTo(cx + 19.5, 28.5, cx + 21.5, 36.5);
    ctx.stroke();

    // Subtle gray-white zig-zag hair sheen highlights (matching Photo 1)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx - 19.5, 24.5);
    ctx.lineTo(cx - 15.5, 21.5);
    ctx.lineTo(cx - 14.5, 25.0);
    ctx.lineTo(cx - 11.0, 22.0);
    ctx.lineTo(cx - 11.5, 26.2);
    ctx.lineTo(cx - 18.5, 27.5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 5.5, 23.0);
    ctx.lineTo(cx + 9.5, 20.8);
    ctx.lineTo(cx + 10.2, 24.5);
    ctx.lineTo(cx + 14.0, 22.2);
    ctx.lineTo(cx + 13.5, 26.5);
    ctx.lineTo(cx + 6.5, 26.5);
    ctx.closePath();
    ctx.fill();
  } else {
    // FEMALE HAIRSTYLE (Shorter Neat Chin/Upper-Jaw Bob Cut with Parted Bangs & Ear Tuck - 단발 머리 기장 단축)
    ctx.fillStyle = hairMain;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.55;

    ctx.beginPath();
    // Top center crown
    ctx.moveTo(cx - 1.0, 12.2);
    // Left crown to shorter left side bob C-curl (ends neatly at upper-jaw level y ≈ 61.5~62.5)
    ctx.bezierCurveTo(cx - 19.0, 12.2, cx - 31.2, 23.5, cx - 31.4, 38.0);
    ctx.lineTo(cx - 29.4, 36.8);
    ctx.bezierCurveTo(cx - 30.0, 45.8, cx - 30.2, 55.2, cx - 24.2, 60.8);
    ctx.quadraticCurveTo(cx - 19.8, 62.6, cx - 15.2, 61.8);
    // Left inner C-curl tip framing left cheek
    ctx.bezierCurveTo(cx - 21.5, 56.8, cx - 23.6, 48.8, cx - 22.2, 41.0);
    // Left bang lock
    ctx.lineTo(cx - 19.5, 42.5);
    ctx.lineTo(cx - 17.5, 34.5);
    // Left-mid bang lock
    ctx.lineTo(cx - 14.5, 42.0);
    ctx.lineTo(cx - 12.2, 34.0);
    // Center full bang lock
    ctx.lineTo(cx - 10.0, 41.8);
    ctx.quadraticCurveTo(cx - 5.2, 42.5, cx - 1.8, 41.8);
    ctx.lineTo(cx - 1.2, 32.8);
    // Right-center bang lock
    ctx.lineTo(cx + 3.2, 41.5);
    ctx.lineTo(cx + 3.8, 34.2);
    // Right bang lock sweeping toward right temple
    ctx.lineTo(cx + 12.8, 40.5);
    ctx.lineTo(cx + 11.8, 34.5);
    ctx.bezierCurveTo(cx + 15.8, 37.5, cx + 18.8, 41.5, cx + 20.0, 45.0);
    // Shorter right side lock in front of right ear, ending cleanly at upper-jaw level (y ≈ 62.0)
    ctx.bezierCurveTo(cx + 19.8, 52.5, cx + 18.0, 58.2, cx + 14.2, 62.0);
    ctx.quadraticCurveTo(cx + 18.4, 61.8, cx + 21.0, 58.0);
    ctx.bezierCurveTo(cx + 22.8, 53.0, cx + 23.2, 48.0, cx + 23.0, 44.5);
    // Arch over the exposed right ear to shorter outer right bob curtain (ends at y ≈ 61.5)
    ctx.bezierCurveTo(cx + 27.5, 43.2, cx + 30.0, 46.8, cx + 28.6, 52.0);
    ctx.bezierCurveTo(cx + 27.2, 56.8, cx + 24.2, 60.0, cx + 21.2, 61.8);
    ctx.quadraticCurveTo(cx + 27.8, 60.8, cx + 31.6, 55.5);
    ctx.bezierCurveTo(cx + 34.6, 48.0, cx + 33.4, 33.0, cx + 29.2, 24.5);
    ctx.bezierCurveTo(cx + 23.5, 14.0, cx + 11.0, 12.0, cx - 1.0, 12.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Internal hair strand contour lines
    ctx.strokeStyle = hairDark;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - 10.5, 22.0);
    ctx.quadraticCurveTo(cx - 11.8, 31.0, cx - 10.0, 41.5);
    ctx.moveTo(cx + 4.5, 21.5);
    ctx.quadraticCurveTo(cx + 9.0, 30.0, cx + 12.5, 40.2);
    ctx.moveTo(cx - 25.5, 37.5);
    ctx.quadraticCurveTo(cx - 26.8, 49.5, cx - 21.2, 60.5);
    ctx.stroke();

    // Subtle gray-white zig-zag hair sheen highlights across bangs & crown (matching Photo 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx - 22.0, 27.5);
    ctx.lineTo(cx - 17.5, 23.5);
    ctx.lineTo(cx - 16.5, 27.8);
    ctx.lineTo(cx - 11.5, 24.0);
    ctx.lineTo(cx - 9.8, 28.2);
    ctx.lineTo(cx - 5.2, 24.5);
    ctx.lineTo(cx - 4.0, 28.5);
    ctx.lineTo(cx + 1.5, 24.8);
    ctx.lineTo(cx + 3.2, 28.8);
    ctx.lineTo(cx + 8.0, 24.5);
    ctx.lineTo(cx + 10.5, 29.5);
    ctx.lineTo(cx - 20.5, 30.5);
    ctx.closePath();
    ctx.fill();
  }
}

interface Props {
  value: CharacterCustom;
  onChange: (next: CharacterCustom) => void;
  onSfxClick?: () => void;
}

export const CharacterCustomizerCard: React.FC<Props> = ({ value, onChange, onSfxClick }) => {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const threeStateRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    holder: THREE.Group;
    activeRig: ReturnType<typeof build3DCharacterRig> | null;
  } | null>(null);

  // Initialize persistent 3D WebGL Preview Renderer (renders the exact same 3D character as the Roadmap!)
  useEffect(() => {
    const cv = previewRef.current;
    if (!cv) return;

    let animId = 0;
    let renderer: THREE.WebGLRenderer;
    const prevColorMgmt = THREE.ColorManagement.enabled;
    try {
      THREE.ColorManagement.enabled = false;
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false });
    } catch {
      THREE.ColorManagement.enabled = prevColorMgmt;
      return;
    }
    renderer.setSize(cv.width, cv.height, false);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfffaf3);

    scene.add(new THREE.AmbientLight(0xffffff, 0.72 * Math.PI));
    const dirLight = new THREE.DirectionalLight(0xfffdf8, 0.58 * Math.PI);
    dirLight.position.set(1.8, 3.2, 2.8);
    scene.add(dirLight);

    const camera = new THREE.PerspectiveCamera(28, 116 / 148, 0.1, 10);
    camera.position.set(0, 0.34, 1.44);
    camera.lookAt(0, 0.305, 0);

    const holder = new THREE.Group();
    scene.add(holder);
    THREE.ColorManagement.enabled = prevColorMgmt;

    threeStateRef.current = { renderer, scene, camera, holder, activeRig: null };

    const clock = new THREE.Clock();
    const animatePreview = () => {
      animId = requestAnimationFrame(animatePreview);
      if (document.hidden) return;
      const t = clock.getElapsedTime();
      const st = threeStateRef.current;
      if (st?.activeRig) {
        st.activeRig.girlBodyRoot.position.y = Math.sin(t * 2.2) * 0.004;
        st.activeRig.leftArmGroup.rotation.z = 0.11;
        st.activeRig.rightArmGroup.rotation.z = -0.11;
      }
      renderer.render(scene, camera);
    };
    animatePreview();

    return () => {
      cancelAnimationFrame(animId);
      threeStateRef.current?.activeRig?.disposeSpeechTimer();
      threeStateRef.current = null;
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, []);

  // Rebuild the exact 3D Character Rig whenever gender, skinColor, hairStyle, or eyeShape changes
  const { gender: curGender, skinColor: curSkinColor, eyeShape: curEyeShape, hairStyle: curHairStyle } = value;
  useEffect(() => {
    const st = threeStateRef.current;
    if (!st) return;

    if (st.activeRig) {
      st.activeRig.disposeSpeechTimer();
    }
    disposeObject3D(st.holder);
    st.holder.clear();

    const prevColorMgmt = THREE.ColorManagement.enabled;
    THREE.ColorManagement.enabled = false;
    const rig = build3DCharacterRig(
      {
        id: 'preview',
        name: '미리보기',
        nickname: '미리보기',
        email: '',
        phone: '',
        coins: 0,
        createdAt: '',
        characterCustom: {
          gender: curGender,
          skinColor: curSkinColor,
          eyeShape: curEyeShape,
          hairStyle: curHairStyle,
        },
      },
      1.0
    );
    THREE.ColorManagement.enabled = prevColorMgmt;
    rig.tagMesh.visible = false;
    rig.characterGroup.rotation.y = -0.16;

    st.holder.add(rig.characterGroup);
    st.activeRig = rig;
    st.renderer.render(st.scene, st.camera);
  }, [curGender, curSkinColor, curEyeShape, curHairStyle]);

  const handleGenderChange = (gender: CharacterGender) => {
    onSfxClick?.();
    const nextHair: CharacterHairStyle = gender === 'male' ? 'sport' : 'bob';
    onChange({ ...value, gender, hairStyle: nextHair });
  };

  return (
    <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-[#4a3525]">내 캐릭터</span>
        <span className="text-[10px] text-[#8c735e]">가입 즉시 3D 캐릭터 반영</span>
      </div>

      <div className="flex gap-3 items-start">
        <div className="flex flex-col items-center gap-1 flex-shrink-0">
          <canvas
            ref={previewRef}
            width={348}
            height={444}
            className="w-[116px] h-[148px] rounded-xl border border-[#d8c7b3] shadow-sm bg-white"
          />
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
                여자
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
                남자
              </button>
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
