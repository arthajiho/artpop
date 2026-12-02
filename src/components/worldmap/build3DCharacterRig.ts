import * as THREE from 'three';
import { CharacterCustom, UserProfile } from '@/types';
import {
  CHAR_SKIN_PRESETS,
  DEFAULT_CHAR_CUSTOM,
} from '@/components/auth/CharacterCustomizerCard';

export function build3DCharacterRig(user: UserProfile | null, scaleFactor = 1.15) {
  // Ground shadow under character & cat companion
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 64;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 32, 4, 64, 32, 60);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 64);

  const activeCharCustom: CharacterCustom = user?.characterCustom || DEFAULT_CHAR_CUSTOM;
  const activeSkinPreset = CHAR_SKIN_PRESETS[activeCharCustom.skinColor] || CHAR_SKIN_PRESETS.cream;

  // High-detail 3D Face Texture matching the current Signup Preview Illustration (Reference Photos 1 & 2)
  const createDetailed3DFaceTexture = (customCfg: CharacterCustom): THREE.CanvasTexture => {
    const skinP = CHAR_SKIN_PRESETS[customCfg?.skinColor] || CHAR_SKIN_PRESETS.cream;
    const eyeShape = customCfg?.eyeShape || 'lucid';
    const isMaleFace = customCfg?.gender === 'male';
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 512;
    const ctx = cv.getContext('2d')!;

    // 3D Spherical Skin Shading using ONLY pure skin palette stops (no white washout!)
    ctx.fillStyle = skinP.bot;
    ctx.fillRect(0, 0, 1024, 512);

    const bgGrad = ctx.createLinearGradient(0, 60, 0, 450);
    bgGrad.addColorStop(0, skinP.top);
    bgGrad.addColorStop(0.55, skinP.mid);
    bgGrad.addColorStop(1, skinP.bot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // 3D Spherical Front-Face Volume Gradient (top highlight at forehead/bridge -> mid across cheeks -> bot at jawline/sides)
    const sphereGrad = ctx.createRadialGradient(512, 224, 18, 512, 248, 320);
    sphereGrad.addColorStop(0, skinP.top);
    sphereGrad.addColorStop(0.52, skinP.mid);
    sphereGrad.addColorStop(1, skinP.bot);
    ctx.fillStyle = sphereGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle warm eye-socket shading for female; clean sculpted brow-ridge & jaw contour for male
    if (!isMaleFace) {
      [438, 586].forEach((ex) => {
        const es = ctx.createRadialGradient(ex, 226, 6, ex, 228, 50);
        es.addColorStop(0, 'rgba(170, 102, 74, 0.22)');
        es.addColorStop(1, 'rgba(170, 102, 74, 0)');
        ctx.fillStyle = es;
        ctx.beginPath();
        ctx.ellipse(ex, 228, 50, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      // Subtle masculine brow-ridge & cheekbone/jawline structure shading
      const jawShade = ctx.createLinearGradient(0, 330, 0, 440);
      jawShade.addColorStop(0, 'rgba(140, 88, 62, 0)');
      jawShade.addColorStop(1, 'rgba(140, 88, 62, 0.22)');
      ctx.fillStyle = jawShade;
      ctx.fillRect(340, 330, 344, 110);
    }

    // Expressive Eyebrows (Male: Thick, Bold Masculine Brows matching Reference Photo / Female: Neat Arched Brows)
    ctx.fillStyle = '#181311';
    ctx.strokeStyle = '#181311';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isMaleFace) {
      const isGentleStyle1 = eyeShape === 'lucid';
      // Left thick masculine eyebrow (smooth bold curve like Reference Photo; slightly softer angle for Style 1)
      ctx.beginPath();
      ctx.moveTo(390, isGentleStyle1 ? 196 : 194);
      ctx.quadraticCurveTo(432, isGentleStyle1 ? 174 : 176, 480, isGentleStyle1 ? 193 : 197);
      ctx.quadraticCurveTo(484, isGentleStyle1 ? 204 : 208, 476, isGentleStyle1 ? 208 : 211);
      ctx.quadraticCurveTo(432, isGentleStyle1 ? 192 : 194, 394, 206);
      ctx.closePath();
      ctx.fill();

      // Right thick masculine eyebrow
      ctx.beginPath();
      ctx.moveTo(634, isGentleStyle1 ? 196 : 194);
      ctx.quadraticCurveTo(592, isGentleStyle1 ? 174 : 176, 544, isGentleStyle1 ? 193 : 197);
      ctx.quadraticCurveTo(540, isGentleStyle1 ? 204 : 208, 548, isGentleStyle1 ? 208 : 211);
      ctx.quadraticCurveTo(592, isGentleStyle1 ? 192 : 194, 630, 206);
      ctx.closePath();
      ctx.fill();
    } else {
      // Neat arched female eyebrows
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(404, 192);
      ctx.quadraticCurveTo(438, 174, 472, 190);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(552, 190);
      ctx.quadraticCurveTo(586, 174, 620, 192);
      ctx.stroke();
    }

    const drawStar4 = (sx: number, sy: number, rOut: number, rIn: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? rOut : rIn;
        const px = sx + Math.cos(ang) * r;
        const py = sy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const drawChibiEye = (cx: number, cy: number, isLeft: boolean) => {
      if (eyeShape === 'smile') {
        ctx.strokeStyle = '#18110f';
        ctx.lineWidth = 11.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isMaleFace) {
          ctx.moveTo(cx - 28, cy + 6);
          ctx.quadraticCurveTo(cx, cy - 8, cx + 28, cy + 6);
        } else {
          ctx.arc(cx, cy + 12, 28, Math.PI * 1.13, Math.PI * 1.87);
        }
        ctx.stroke();
        return;
      }

      const isQuiet = eyeShape === 'quiet';
      const isSparkle = eyeShape === 'sparkle';

      if (isMaleFace) {
        if (eyeShape === 'lucid') {
          // MALE STYLE 1 (스타일1): BIGGER, ROUNDER & GENTLER BOYISH EYES (눈을 더 크고 순하게 - matching Reference Photo!)
          const eyeW = 35.5;
          const eyeH = 33.5;

          // Soft double-eyelid crease line above the gentle arch
          ctx.strokeStyle = 'rgba(105, 62, 44, 0.72)';
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.moveTo(cx - 30, cy - 29);
          ctx.quadraticCurveTo(cx, cy - 42, cx + 30, cy - 29);
          ctx.stroke();

          // Large, rounded, gentle sclera (softly drooping outer corner for a kind/순한 impression)
          ctx.fillStyle = '#e7e2df';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 3, eyeW, eyeH, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 4.5, eyeW - 1.5, eyeH - 2.0, 0, 0, Math.PI * 2);
          ctx.fill();

          // Big, warm dark espresso-brown iris (filling the eye for a soft, gentle chibi boy gaze)
          const irisX = cx + (isLeft ? 2.5 : -2.5);
          const irisY = cy + 4.0;
          const irisRx = 26.0;
          const irisRy = 29.5;
          const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
          irisGrad.addColorStop(0, '#160f0d');
          irisGrad.addColorStop(0.48, '#2e1f19');
          irisGrad.addColorStop(0.82, '#52392f');
          irisGrad.addColorStop(1, '#7a5648');
          ctx.fillStyle = irisGrad;
          ctx.beginPath();
          ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#140c0a';
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Deep round pupil
          ctx.fillStyle = '#0e0807';
          ctx.beginPath();
          ctx.ellipse(irisX, irisY + 1, 13.8, 15.5, 0, 0, Math.PI * 2);
          ctx.fill();

          // Big, bright round catchlight + secondary lower catchlight (matching Reference Photo!)
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(irisX + 8.5, irisY - 9.5, 9.6, 10.6, 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX - 7.8, irisY + 11.2, 4.3, 0, Math.PI * 2);
          ctx.fill();

          // Smooth, gentle arched upper eyelid (curves softly down at the outer edge for a gentle/순한 boy look, no wing tip!)
          ctx.strokeStyle = '#17100e';
          ctx.lineWidth = 11.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(cx - eyeW - 1, cy + 1); // outer corner gently lower (= 순한 눈매)
            ctx.quadraticCurveTo(cx, cy - 35, cx + eyeW - 2, cy - 2);
          } else {
            ctx.moveTo(cx - eyeW + 2, cy - 2);
            ctx.quadraticCurveTo(cx, cy - 35, cx + eyeW + 1, cy + 1); // outer corner gently lower
          }
          ctx.stroke();

          // Soft rounded lower eyelid line
          ctx.strokeStyle = '#5c3d30';
          ctx.lineWidth = 3.6;
          ctx.beginPath();
          ctx.moveTo(cx - 23, cy + 33);
          ctx.quadraticCurveTo(cx, cy + 38, cx + 23, cy + 33);
          ctx.stroke();
          return;
        }

        // MALE STYLE 2 (quiet: 차분한 반달 눈) & STYLE 3 (sparkle: 날렵하고 반짝이는 별빛 눈)
        const eyeH = isQuiet ? 17 : 22;
        const eyeW = 33;

        // Sharp masculine double-eyelid crease
        ctx.strokeStyle = 'rgba(105, 62, 44, 0.75)';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(cx - 29, cy - eyeH - 4);
        ctx.quadraticCurveTo(cx, cy - eyeH - 12, cx + 29, cy - eyeH - 4);
        ctx.stroke();

        // Angular almond sclera
        ctx.save();
        ctx.beginPath();
        if (isLeft) {
          ctx.moveTo(cx - eyeW, cy - 1);
          ctx.quadraticCurveTo(cx - 6, cy - eyeH - 3, cx + eyeW - 2, cy + 3);
          ctx.quadraticCurveTo(cx + 2, cy + eyeH + 2, cx - eyeW, cy - 1);
        } else {
          ctx.moveTo(cx - eyeW + 2, cy + 3);
          ctx.quadraticCurveTo(cx + 6, cy - eyeH - 3, cx + eyeW, cy - 1);
          ctx.quadraticCurveTo(cx - 2, cy + eyeH + 2, cx - eyeW + 2, cy + 3);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.clip();

        // Top scleral shadow under upper lid
        ctx.fillStyle = 'rgba(200, 195, 192, 0.65)';
        ctx.fillRect(cx - eyeW, cy - eyeH - 4, eyeW * 2, 10);

        // Iris (Style 3 has warm golden-amber sparkle gradient; Style 2 has cool slate-charcoal gradient)
        const irisX = cx + (isLeft ? 2 : -2);
        const irisY = cy + 1;
        const irisRx = 21.5;
        const irisRy = isQuiet ? 18.0 : 21.5;
        const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
        if (isSparkle) {
          irisGrad.addColorStop(0, '#1a110b');
          irisGrad.addColorStop(0.45, '#4a2c18');
          irisGrad.addColorStop(0.8, '#8f5932');
          irisGrad.addColorStop(1, '#e0a96d');
        } else {
          irisGrad.addColorStop(0, '#100e10');
          irisGrad.addColorStop(0.55, '#241f22');
          irisGrad.addColorStop(1, '#52464a');
        }
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#120a08';
        ctx.lineWidth = 2.8;
        ctx.stroke();

        // Deep pupil
        ctx.fillStyle = '#0c0706';
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, 11.2, isQuiet ? 10.0 : 12.0, 0, 0, Math.PI * 2);
        ctx.fill();

        // Catchlights (Style 3 features prominent 4-point star sparkles!)
        if (isSparkle) {
          drawStar4(irisX + 7, irisY - 6, 11.5, 4.0, '#ffffff');
          drawStar4(irisX - 7, irisY + 7, 7.0, 2.5, '#fde047');
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(irisX + 6.5, irisY - 5.5, 6.2, 5.2, 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX - 6.0, irisY + 7.5, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Bold, straighter masculine upper eyelid line (no feminine wing tip)
        ctx.strokeStyle = '#140d0b';
        ctx.lineWidth = 10.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isQuiet) {
          ctx.moveTo(cx - eyeW - 2, cy - 4);
          ctx.lineTo(cx + eyeW + 2, cy - 4);
        } else if (isLeft) {
          ctx.moveTo(cx - eyeW - 2, cy - 2);
          ctx.quadraticCurveTo(cx - 6, cy - eyeH - 4, cx + eyeW - 1, cy + 3);
        } else {
          ctx.moveTo(cx - eyeW + 1, cy + 3);
          ctx.quadraticCurveTo(cx + 6, cy - eyeH - 4, cx + eyeW + 2, cy - 2);
        }
        ctx.stroke();

        // Crisp lower eyelid rim
        ctx.strokeStyle = '#4a3026';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy + eyeH - 1);
        ctx.quadraticCurveTo(cx, cy + eyeH + 3, cx + 22, cy + eyeH - 1);
        ctx.stroke();
        return;
      }

      // FEMALE EYE SHAPE: Large, rounded expressive chibi eyes with winged outer lash
      // Crisp double-eyelid crease line above eye
      ctx.strokeStyle = '#6e4736';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(cx - 31, cy - (isQuiet ? 22 : 30));
      ctx.quadraticCurveTo(cx, cy - (isQuiet ? 33 : 45), cx + 31, cy - (isQuiet ? 22 : 30));
      ctx.stroke();

      // White sclera with subtle upper lid shadow
      ctx.fillStyle = '#e7e2df';
      ctx.beginPath();
      ctx.ellipse(cx, cy + (isQuiet ? 7 : 3), 35, isQuiet ? 26 : 36, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx, cy + (isQuiet ? 8 : 5), 33.5, isQuiet ? 24.5 : 33.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rich Espresso-Brown Iris matching the current preview image
      const irisX = cx + (isLeft ? 2 : -2);
      const irisY = cy + (isQuiet ? 8.5 : 4.5);
      const irisRx = 26.5;
      const irisRy = isQuiet ? 23.5 : 31.5;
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

      // Dark outer iris ring
      ctx.strokeStyle = '#140d0b';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Deep pupil center
      ctx.fillStyle = '#120c0a';
      ctx.beginPath();
      ctx.ellipse(irisX, irisY + 1, 14, isQuiet ? 12.5 : 16.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glossy White Catchlights
      if (isSparkle) {
        drawStar4(irisX + 8.5, irisY - 10.5, 12, 4.4, '#ffffff');
        drawStar4(irisX - 8.5, irisY + 11.5, 7, 2.5, '#fef08a');
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(irisX + 8.5, irisY - (isQuiet ? 6 : 11), 9.8, isQuiet ? 7.2 : 11.2, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(irisX - 8.0, irisY + 12.0, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold Sculpted Upper Eyelash Arch
      ctx.strokeStyle = '#17100e';
      ctx.lineWidth = 11.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (isQuiet) {
        ctx.moveTo(cx - 37, cy - 8);
        ctx.quadraticCurveTo(cx, cy - 14, cx + 37, cy - 8);
      } else if (isLeft) {
        ctx.moveTo(cx - 37, cy - 3);
        ctx.quadraticCurveTo(cx, cy - 37, cx + 33, cy - 3);
      } else {
        ctx.moveTo(cx - 33, cy - 3);
        ctx.quadraticCurveTo(cx, cy - 37, cx + 37, cy - 3);
      }
      ctx.stroke();

      // Female winged outer lash tip
      if (!isQuiet) {
        ctx.fillStyle = '#17100e';
        ctx.beginPath();
        if (isLeft) {
          ctx.moveTo(cx - 34, cy - 6);
          ctx.lineTo(cx - 48, cy - 17);
          ctx.lineTo(cx - 28, cy - 18);
        } else {
          ctx.moveTo(cx + 34, cy - 6);
          ctx.lineTo(cx + 48, cy - 17);
          ctx.lineTo(cx + 28, cy - 18);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Defined lower eyelid line
      ctx.strokeStyle = '#5c3d30';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy + (isQuiet ? 32 : 35));
      ctx.quadraticCurveTo(cx, cy + (isQuiet ? 36 : 40), cx + 24, cy + (isQuiet ? 32 : 35));
      ctx.stroke();
    };

    drawChibiEye(438, 248, true);
    drawChibiEye(586, 248, false);

    // Nose Bridge & Highlight Dot (Stronger sculpted bridge for Male, delicate for Female)
    if (isMaleFace) {
      ctx.strokeStyle = 'rgba(110, 65, 45, 0.55)';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(510, 266);
      ctx.lineTo(507, 293);
      ctx.lineTo(517, 297);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(505, 288, 4.0, 0, Math.PI * 2);
      ctx.fill();

      // Confident masculine smirk/smile + defined chin crease
      ctx.strokeStyle = '#331d15';
      ctx.lineWidth = 5.8;
      ctx.beginPath();
      ctx.moveTo(484, 326);
      ctx.quadraticCurveTo(512, 333, 542, 322);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(130, 78, 56, 0.52)';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(500, 344);
      ctx.quadraticCurveTo(512, 348, 524, 344);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(507, 286, 4.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#5c3a2a';
      ctx.lineWidth = 5.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(511, 289);
      ctx.quadraticCurveTo(508, 298, 515, 299);
      ctx.stroke();

      ctx.strokeStyle = '#3b2219';
      ctx.lineWidth = 5.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(486, 326);
      ctx.quadraticCurveTo(512, 338, 539, 324);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Hair Texture with Warm Charcoal-Espresso Tone (#242120) & Zig-Zag Anime Sheen Highlights (matching preview image!)
  const createHairTexture = (): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#242120';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle vertical strand lines
    for (let i = 0; i < 180; i++) {
      const x = (i * 2.84) % 512;
      ctx.strokeStyle = i % 3 === 0 ? '#181514' : i % 2 === 0 ? '#2b2726' : '#1f1c1b';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (i % 5) - 2, 512);
      ctx.stroke();
    }

    // Zig-zag anime hair sheen highlight band (matching Reference Photos 1 & 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    for (let x = 0; x < 512; x += 32) {
      ctx.lineTo(x + 16, 145);
      ctx.lineTo(x + 32, 175);
    }
    for (let x = 512; x >= 0; x -= 32) {
      ctx.lineTo(x - 16, 198);
      ctx.lineTo(x - 32, 182);
    }
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Clean White T-Shirt Texture (no oval loops on stomach)
  const createShirtTexture = (): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.78, '#f8fafc');
    grad.addColorStop(1, '#e8eef5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle straight bottom hem shadow line
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 244, 256, 12);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Clean Black Shorts Texture (no curved circular arcs on front waist)
  const createShortsTexture = (): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#242429';
    ctx.fillRect(0, 0, 256, 256);

    // Lower hem shadow
    ctx.fillStyle = '#18181c';
    ctx.fillRect(0, 200, 256, 56);

    // Subtle vertical center fly seam at u=0.5 (x=128)
    ctx.strokeStyle = '#3f3f4a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(128, 10);
    ctx.lineTo(128, 185);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const createCatFaceTexture = (): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 256);

    // Calico brown & orange patches on crown/sides
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(160, 62, 74, 48, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.ellipse(348, 66, 68, 46, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Happy ^ ^ eyes
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(216, 134, 18, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(296, 134, 18, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Pink blush cheeks
    [196, 316].forEach((cx) => {
      const bg = ctx.createRadialGradient(cx, 152, 2, cx, 152, 20);
      bg.addColorStop(0, 'rgba(251, 146, 165, 0.65)');
      bg.addColorStop(1, 'rgba(251, 146, 165, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(cx, 152, 20, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Pink nose & 'w' smile
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(250, 144);
    ctx.lineTo(262, 144);
    ctx.lineTo(256, 152);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(246, 154, 10, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(266, 154, 10, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    // Whiskers
    ctx.lineWidth = 2.5;
    [
      [182, 140, 144, 134],
      [182, 150, 142, 152],
      [330, 140, 368, 134],
      [330, 150, 370, 152],
    ].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const characterGroup = new THREE.Group();

  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.22),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.002;
  characterGroup.add(shadowMesh);

  const girlBodyRoot = new THREE.Group();
  characterGroup.add(girlBodyRoot);

  const isGuestMannequin = !user;
  const isMaleChar = activeCharCustom.gender === 'male';

  const mannequinMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.36, metalness: 0.05 });
  const mannequinJointMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.08 });

  const create3DShadedSkinTexture = (skinP: (typeof CHAR_SKIN_PRESETS)['cream']): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    // Base vertical 3D gradient (highlight top -> mid base -> shadow bottom)
    const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0, skinP.top);
    vGrad.addColorStop(0.55, skinP.mid);
    vGrad.addColorStop(1, skinP.bot);
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, 256, 256);

    // Cylindrical 3D radial highlight in center so limbs & neck have smooth 3D volume without white blowout
    const rGrad = ctx.createRadialGradient(128, 110, 14, 128, 128, 148);
    rGrad.addColorStop(0, skinP.top);
    rGrad.addColorStop(0.58, skinP.mid);
    rGrad.addColorStop(1, skinP.bot);
    ctx.fillStyle = rGrad;
    ctx.fillRect(0, 0, 256, 256);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const skinMat = isGuestMannequin
    ? mannequinMat
    : new THREE.MeshBasicMaterial({ map: create3DShadedSkinTexture(activeSkinPreset) });
  const faceMat = isGuestMannequin
    ? mannequinMat
    : new THREE.MeshBasicMaterial({
        map: createDetailed3DFaceTexture(activeCharCustom),
      });
  const hairMat = new THREE.MeshStandardMaterial({
    map: createHairTexture(),
    roughness: 0.52,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: createShirtTexture(), roughness: 0.65 });
  const shirtCollarMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
  const blackShortsMat = new THREE.MeshStandardMaterial({ map: createShortsTexture(), roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 });

  // 1. 3D Chibi Head Group (Proportioned like the Reference Photos)
  const girlHeadGroup = new THREE.Group();
  girlHeadGroup.position.set(0, 0.326, 0);
  girlHeadGroup.scale.set(1.16, 1.13, 1.13);
  girlBodyRoot.add(girlHeadGroup);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(isMaleChar ? 0.028 : 0.025, isMaleChar ? 0.032 : 0.029, 0.038, 16),
    isGuestMannequin ? mannequinJointMat : skinMat
  );
  neck.position.set(0, 0.014, 0);
  girlHeadGroup.add(neck);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.112, 48, 48), faceMat);
  headMesh.scale.set(isMaleChar ? 1.03 : 1.09, isMaleChar ? 1.00 : 0.97, 0.97);
  headMesh.position.set(0, 0.105, 0);
  headMesh.rotation.y = -Math.PI / 2;
  girlHeadGroup.add(headMesh);

  if (!isGuestMannequin) {
    const earInnerMat = new THREE.MeshBasicMaterial({ color: activeSkinPreset.bot });

    // 3D Sculpted Nose Tip on front of face (slightly stronger bridge projection for male)
    const noseMesh = new THREE.Mesh(new THREE.SphereGeometry(isMaleChar ? 0.0105 : 0.0095, 12, 12), skinMat);
    noseMesh.scale.set(isMaleChar ? 0.82 : 0.85, isMaleChar ? 1.08 : 0.90, isMaleChar ? 1.32 : 1.22);
    noseMesh.position.set(0, 0.095, 0.111);
    girlHeadGroup.add(noseMesh);

    // Detailed 3D Ears with Outer Pinna & Recessed Inner Concha
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 16), skinMat);
      ear.scale.set(0.68, 1.05, 0.58);
      ear.position.set(side * (isMaleChar ? 0.115 : 0.120), 0.095, -0.002);
      girlHeadGroup.add(ear);

      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 12), earInnerMat);
      earInner.scale.set(0.65, 1.0, 0.55);
      earInner.position.set(side * (isMaleChar ? 0.118 : 0.123), 0.095, 0.005);
      girlHeadGroup.add(earInner);
    });

    if (isMaleChar) {
      // Male 3D Hairstyle: Sleek, Straight Center-Parted Boyish Short Cut (앞머리 곱슬기/엠보싱 없이 반듯하고 깔끔한 직모 가르마 숏컷!)
      // 1) Single smooth, sleek backward-tilted cranium cap (no bumpy sub-spheres on the forehead!)
      const craniumBase = new THREE.Mesh(new THREE.SphereGeometry(0.114, 36, 36), hairMat);
      craniumBase.scale.set(1.01, 0.88, 0.99);
      craniumBase.position.set(0, 0.134, -0.016);
      craniumBase.rotation.x = -0.22;
      girlHeadGroup.add(craniumBase);

      // 2) Straight, flat-planed parted side bangs & straight pointed sideburns (radialSegments=4 flat straight blades, zero curls!)
      [-1, 1].forEach((side) => {
        // Flat, straight-swept upper temple bang blade from center part toward temple
        const straightSideBang = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.068, 4), hairMat);
        straightSideBang.scale.set(1.0, 1.0, 0.22);
        straightSideBang.rotation.set(Math.PI - 0.25, side * 0.22, side * -0.44);
        straightSideBang.position.set(side * 0.066, 0.165, 0.080);
        girlHeadGroup.add(straightSideBang);

        // Straight, needle-sharp inner parted strand framing the open center forehead
        const straightInnerStrand = new THREE.Mesh(new THREE.ConeGeometry(0.0085, 0.046, 4), hairMat);
        straightInnerStrand.scale.set(1.0, 1.0, 0.22);
        straightInnerStrand.rotation.set(Math.PI - 0.22, 0, side * -0.10);
        straightInnerStrand.position.set(side * 0.024, 0.168, 0.100);
        girlHeadGroup.add(straightInnerStrand);

        // Straight, flat pointed sideburn right in front of the ear
        const sideburn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.050, 4), hairMat);
        sideburn.scale.set(0.36, 1.0, 0.72);
        sideburn.rotation.x = Math.PI - 0.06;
        sideburn.position.set(side * 0.107, 0.100, 0.032);
        girlHeadGroup.add(sideburn);
      });
    } else {
      // Female 3D Hairstyle: Shorter Neat Chin/Upper-Jaw Bob Cut (짧은 단발 머리, matching updated Preview!)
      const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.123, 36, 36), hairMat);
      hairTop.scale.set(1.10, 0.96, 1.06);
      hairTop.position.set(0, 0.132, -0.012);
      girlHeadGroup.add(hairTop);

      // Shorter bob back & side curtain ending neatly at upper-jaw/earlobe height (y ≈ 0.034) so the neck is clearly visible!
      const hairCurtain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.130, 0.124, 36, 1, false, Math.PI * 0.34, Math.PI * 1.32),
        hairMat
      );
      hairCurtain.scale.set(1.07, 1.0, 1.04);
      hairCurtain.position.set(0, 0.096, -0.012);
      girlHeadGroup.add(hairCurtain);

      const hairBackPad = new THREE.Mesh(new THREE.SphereGeometry(0.112, 24, 24), hairMat);
      hairBackPad.scale.set(1.02, 0.86, 0.66);
      hairBackPad.position.set(0, 0.092, -0.062);
      girlHeadGroup.add(hairBackPad);

      // Inward C-curl bottom rim at the shorter bob hem (y = 0.034)
      const hairCurlRimGroup = new THREE.Group();
      hairCurlRimGroup.position.set(0, 0.034, -0.012);
      const hairCurlRim = new THREE.Mesh(new THREE.TorusGeometry(0.119, 0.015, 12, 36, Math.PI * 1.34), hairMat);
      hairCurlRim.rotation.x = -Math.PI / 2;
      hairCurlRim.rotation.z = -Math.PI * 0.17;
      hairCurlRimGroup.add(hairCurlRim);
      girlHeadGroup.add(hairCurlRimGroup);

      // Shorter tapered bob tips around back/sides
      for (let i = 0; i < 12; i++) {
        const ang = Math.PI * 0.56 + (i / 11) * Math.PI * 0.88;
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.042, 10), hairMat);
        lock.scale.set(1.08, 1.0, 0.65);
        lock.position.set(Math.sin(ang) * 0.123, 0.036 + (i % 2) * 0.006, Math.cos(ang) * 0.119 - 0.012);
        lock.rotation.set(Math.PI + 0.18, 0, (i - 5.5) * -0.05);
        girlHeadGroup.add(lock);
      }

      // Shorter side C-curl locks framing the cheeks while keeping the jawline & neck clean
      [-1, 1].forEach((side) => {
        const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.029, 16, 16), hairMat);
        sideLock.scale.set(0.62, 1.72, 0.78);
        // Right side (viewer's right = -X in character local space) tucked slightly behind ear like Reference Photo 2
        sideLock.position.set(side * 0.109, 0.078, side < 0 ? 0.028 : 0.046);
        sideLock.rotation.z = side * -0.14;
        girlHeadGroup.add(sideLock);

        const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 12), hairMat);
        curlTip.scale.set(0.85, 1.0, 0.88);
        curlTip.position.set(side * 0.098, 0.032, side < 0 ? 0.036 : 0.052);
        girlHeadGroup.add(curlTip);
      });

      // Parted front bangs sitting cleanly above the eyebrows so eyes & brows are 100% visible
      [
        { x: -0.082, y: 0.160, z: 0.080, rx: 0.28, rz: -0.22, h: 0.062 },
        { x: -0.060, y: 0.166, z: 0.092, rx: 0.24, rz: -0.12, h: 0.056 },
        { x: -0.032, y: 0.171, z: 0.100, rx: 0.20, rz: -0.05, h: 0.054 },
        { x: -0.008, y: 0.173, z: 0.104, rx: 0.19, rz: -0.01, h: 0.053 },
        { x: 0.014, y: 0.173, z: 0.104, rx: 0.19, rz: 0.02, h: 0.053 },
        { x: 0.044, y: 0.170, z: 0.098, rx: 0.21, rz: 0.08, h: 0.054 },
        { x: 0.072, y: 0.163, z: 0.086, rx: 0.26, rz: 0.18, h: 0.060 },
      ].forEach((b) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.017, b.h, 10), hairMat);
        bang.scale.set(1.0, 1.0, 0.55);
        bang.rotation.set(Math.PI - b.rx, 0, b.rz);
        bang.position.set(b.x, b.y, b.z);
        girlHeadGroup.add(bang);
      });
    }
  }

  // 2. Torso: Natural Trapezoidal Human/Chibi Upper Body with Connected Shoulder Bridge (타원형 원통 느낌 제거 + 어깨와 팔 완전 연결!)
  const torsoTopR = isMaleChar ? 0.064 : 0.059;
  const torsoBotR = isMaleChar ? 0.056 : 0.052;
  const torsoScaleX = 1.02;
  const torsoScaleZ = 0.68;
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(torsoTopR, torsoBotR, 0.140, 28),
    isGuestMannequin ? mannequinMat : shirtMat
  );
  torso.scale.set(torsoScaleX, 1.0, torsoScaleZ);
  torso.position.set(0, 0.254, 0);
  torso.rotation.y = Math.PI;
  girlBodyRoot.add(torso);

  // Horizontal 3D Shoulder & Clavicle Bridge connecting torso directly into left & right arms (어깨 라인 자연스럽게 형성 및 팔과 몸통 밀착 연결)
  const shoulderSpan = isMaleChar ? 0.130 : 0.120;
  const shoulderBridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, shoulderSpan, 16),
    isGuestMannequin ? mannequinMat : whiteMat
  );
  shoulderBridge.rotation.z = Math.PI / 2;
  shoulderBridge.scale.set(1.0, 1.0, 0.85);
  shoulderBridge.position.set(0, 0.308, 0);
  girlBodyRoot.add(shoulderBridge);

  const collarRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.031, 0.0045, 10, 24),
    isGuestMannequin ? mannequinJointMat : shirtCollarMat
  );
  collarRing.rotation.x = Math.PI / 2;
  collarRing.scale.set(1.04, 0.82, 1.0);
  collarRing.position.set(0, 0.326, 0.002);
  girlBodyRoot.add(collarRing);

  // 3. Articulated 3D Left & Right Arms (Directly anchored at shoulderBridge ends with rounded sleeve shoulder cap so zero gap exists!)
  const createArm = (side: number): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * (isMaleChar ? 0.065 : 0.060), 0.308, 0);
    armPivot.rotation.z = side * 0.11;

    const upperArmMat = isGuestMannequin ? mannequinMat : whiteMat;
    const limbSkinMat = isGuestMannequin ? mannequinMat : skinMat;

    // Rounded 3D Shoulder Cap seamlessly joining shoulderBridge and upper arm / sleeve
    const sleeveShoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.0235, 16, 16), upperArmMat);
    sleeveShoulderCap.scale.set(1.0, 1.0, 0.88);
    sleeveShoulderCap.position.set(0, -0.002, 0);
    armPivot.add(sleeveShoulderCap);

    // Upper Arm / Short White T-Shirt Sleeve
    const shortSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0225, isGuestMannequin ? 0.021 : 0.025, 0.046, 16),
      upperArmMat
    );
    shortSleeve.position.set(0, -0.023, 0);
    armPivot.add(shortSleeve);

    if (!isGuestMannequin) {
      const sleeveHem = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0245, 0.007, 16), shirtCollarMat);
      sleeveHem.position.set(0, -0.046, 0);
      armPivot.add(sleeveHem);
    }

    // Forearm seamlessly connected to upper arm
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0175, 0.058, 16), limbSkinMat);
    forearm.position.set(0, -0.074, 0);
    armPivot.add(forearm);

    // Sculpted Chibi Fist with Thumb Bump
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 14, 14), limbSkinMat);
    hand.scale.set(0.95, 1.05, 1.05);
    hand.position.set(0, -0.108, 0.002);
    armPivot.add(hand);

    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 10, 10), limbSkinMat);
    thumb.position.set(-side * 0.013, -0.104, 0.011);
    armPivot.add(thumb);

    girlBodyRoot.add(armPivot);
    return armPivot;
  };

  const leftArmGroup = createArm(1);
  const rightArmGroup = createArm(-1);

  // 4. Lower Garment / Pelvis Waistband matching torso waist circumference 1:1 (로그인 캐릭터 및 비로그인 흰색 마네킹 모두 몸통-하체 매끄럽게 일체 연결)
  const shortsWaist = new THREE.Mesh(
    new THREE.CylinderGeometry(torsoBotR, torsoBotR, 0.032, 28),
    isGuestMannequin ? mannequinMat : blackShortsMat
  );
  shortsWaist.scale.set(torsoScaleX, 1.0, torsoScaleZ);
  shortsWaist.position.set(0, 0.172, 0);
  shortsWaist.rotation.y = Math.PI;
  girlBodyRoot.add(shortsWaist);

  // 5. Articulated 3D Legs (Seamlessly connected to pelvis/shortsWaist for both logged-in character & guest mannequin!)
  const createLeg = (side: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.032, 0.148, 0);

    const upperLegMat = isGuestMannequin ? mannequinMat : blackShortsMat;
    const lowerLegMat = isGuestMannequin ? mannequinMat : skinMat;

    // Hip socket sphere overlapping directly into shortsWaist so there is zero gap between torso and legs
    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 14), upperLegMat);
    hipCap.position.set(0, 0.010, 0);
    legPivot.add(hipCap);

    // Distinct Left / Right Upper Leg / Shorts Pant-Leg Tube seamlessly connected from hip
    const shortsLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0265, isGuestMannequin ? 0.0225 : 0.0285, 0.068, 20),
      upperLegMat
    );
    shortsLeg.position.set(0, -0.022, 0);
    shortsLeg.rotation.z = side * 0.02;
    legPivot.add(shortsLeg);

    if (!isGuestMannequin) {
      const shortsCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.029, 0.029, 0.008, 20),
        new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.82 })
      );
      shortsCuff.position.set(0, -0.054, 0);
      legPivot.add(shortsCuff);
    }

    // Lower Leg / Calf seamlessly connected to upper leg
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.017, 0.072, 16), lowerLegMat);
    calf.position.set(0, -0.092, 0);
    legPivot.add(calf);

    // Sculpted 3D Bare Foot & 5 Toes
    const bareFootArch = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.050), lowerLegMat);
    bareFootArch.position.set(0, -0.130, 0.010);
    legPivot.add(bareFootArch);

    const bareHeel = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 12), lowerLegMat);
    bareHeel.scale.set(1.0, 0.58, 1.0);
    bareHeel.position.set(0, -0.130, -0.012);
    legPivot.add(bareHeel);

    [-0.013, -0.0065, 0, 0.0065, 0.013].forEach((tx, ti) => {
      const isBigToe = (side > 0 && ti === 0) || (side < 0 && ti === 4);
      const toeRadius = isBigToe ? 0.0052 : 0.0040;
      const toe = new THREE.Mesh(new THREE.SphereGeometry(toeRadius, 10, 10), lowerLegMat);
      toe.scale.set(0.95, 0.72, 1.25);
      toe.position.set(tx, -0.134, 0.036 - Math.abs(ti - 2) * 0.0012);
      legPivot.add(toe);
    });

    girlBodyRoot.add(legPivot);
    return legPivot;
  };

  const leftLegGroup = createLeg(1);
  const rightLegGroup = createLeg(-1);

    // Nametag above head (without emoticon)
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const tagCtx = tagCanvas.getContext('2d')!;
    tagCtx.fillStyle = 'rgba(20, 16, 24, 0.84)';
    tagCtx.roundRect(10, 10, 236, 44, 18);
    tagCtx.fill();
    tagCtx.strokeStyle = isGuestMannequin ? '#cbd5e1' : '#fbbf24';
    tagCtx.lineWidth = 3.5;
    tagCtx.stroke();
    tagCtx.fillStyle = '#fffbeb';
    tagCtx.font = 'bold 22px sans-serif';
    tagCtx.textAlign = 'center';
    tagCtx.textBaseline = 'middle';
    tagCtx.fillText(isGuestMannequin ? '관람객' : (user?.nickname || '관람객'), 128, 32);

    const tagTex = new THREE.CanvasTexture(tagCanvas);
    const tagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.105),
      new THREE.MeshBasicMaterial({ map: tagTex, transparent: true, side: THREE.DoubleSide })
    );
    tagMesh.position.set(0, 0.72, 0);
    characterGroup.add(tagMesh);

    // Overhead Speech Bubble (visible for 2.5s when user sends chat)
    const speechCanvas = document.createElement('canvas');
    speechCanvas.width = 512;
    speechCanvas.height = 180;
    const speechTex = new THREE.CanvasTexture(speechCanvas);
    const charSpeechBubbleMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.27),
      new THREE.MeshBasicMaterial({
        map: speechTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    );
    charSpeechBubbleMesh.position.set(0, 0.94, 0);
    charSpeechBubbleMesh.visible = false;
    charSpeechBubbleMesh.renderOrder = 999;
    characterGroup.add(charSpeechBubbleMesh);

    let speechTimer: ReturnType<typeof setTimeout> | null = null;
    const showSpeechBubble = (text: string) => {
      if (isGuestMannequin) return;
      const sCtx = speechCanvas.getContext('2d');
      if (!sCtx) return;
      sCtx.clearRect(0, 0, 512, 180);

      // Rounded speech pill + pointer tail
      sCtx.fillStyle = '#fffdf9';
      sCtx.beginPath();
      sCtx.roundRect(14, 10, 484, 132, 34);
      sCtx.fill();
      sCtx.strokeStyle = '#7c4f24';
      sCtx.lineWidth = 6;
      sCtx.stroke();

      sCtx.beginPath();
      sCtx.moveTo(234, 139);
      sCtx.lineTo(256, 172);
      sCtx.lineTo(278, 139);
      sCtx.closePath();
      sCtx.fillStyle = '#fffdf9';
      sCtx.fill();
      sCtx.beginPath();
      sCtx.moveTo(232, 141);
      sCtx.lineTo(256, 172);
      sCtx.lineTo(280, 141);
      sCtx.strokeStyle = '#7c4f24';
      sCtx.lineWidth = 6;
      sCtx.lineJoin = 'round';
      sCtx.stroke();

      // Word/char wrap up to 2 lines with "닉네임: 대화"
      sCtx.fillStyle = '#292524';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      const nick = user?.nickname || '관람객';
      const displayMsg = `${nick}: ${text}`;
      const maxW = 436;
      sCtx.font = 'bold 26px sans-serif';
      let lines: string[] = [];
      if (sCtx.measureText(displayMsg).width <= maxW) {
        lines = [displayMsg];
      } else {
        sCtx.font = 'bold 22px sans-serif';
        let cur = '';
        for (let i = 0; i < displayMsg.length; i++) {
          const next = cur + displayMsg[i];
          if (sCtx.measureText(next).width > maxW && cur.length > 0) {
            lines.push(cur);
            cur = displayMsg[i];
            if (lines.length === 1) {
              const rest = displayMsg.slice(i);
              let trimmedRest = rest;
              while (sCtx.measureText(trimmedRest).width > maxW && trimmedRest.length > 1) {
                trimmedRest = trimmedRest.slice(0, -1);
              }
              if (trimmedRest.length < rest.length) {
                trimmedRest = trimmedRest.slice(0, -1) + '…';
              }
              lines.push(trimmedRest);
              cur = '';
              break;
            }
          } else {
            cur = next;
          }
        }
        if (cur && lines.length < 2) lines.push(cur);
      }

      if (lines.length === 1) {
        sCtx.fillText(lines[0], 256, 76);
      } else {
        sCtx.fillText(lines[0], 256, 56);
        sCtx.fillText(lines[1], 256, 98);
      }

      speechTex.needsUpdate = true;
      charSpeechBubbleMesh.visible = true;
      if (speechTimer) clearTimeout(speechTimer);
      speechTimer = setTimeout(() => {
        charSpeechBubbleMesh.visible = false;
      }, 2500);
    };

    // 7. True 360° 3D Smiling Calico Cat Companion (Hidden for Guest White Mannequin)
    const catGroup = new THREE.Group();
    catGroup.position.set(0.24, 0, -0.02);
    catGroup.visible = !isGuestMannequin;
    characterGroup.add(catGroup);

    const catShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.20, 0.12),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    catShadow.rotation.x = -Math.PI / 2;
    catShadow.position.y = 0.002;
    catGroup.add(catShadow);

    const catBodyRoot = new THREE.Group();
    catGroup.add(catBodyRoot);

    const catOrangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.72 });
    const catBrownMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.7 });
    const redCollarMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const catFaceMat = new THREE.MeshStandardMaterial({ map: createCatFaceTexture(), roughness: 0.72 });

    const catTorso = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 24), whiteMat);
    catTorso.scale.set(0.95, 1.0, 1.15);
    catTorso.position.set(0, 0.070, -0.015);
    catBodyRoot.add(catTorso);

    const catSpotBack = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 16), catBrownMat);
    catSpotBack.scale.set(1.1, 0.5, 1.2);
    catSpotBack.position.set(-0.018, 0.108, -0.036);
    catBodyRoot.add(catSpotBack);

    const catSpotSide = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 16), catOrangeMat);
    catSpotSide.scale.set(0.55, 0.9, 1.0);
    catSpotSide.position.set(0.034, 0.072, -0.025);
    catBodyRoot.add(catSpotSide);

    const catCollar = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.007, 10, 24), redCollarMat);
    catCollar.rotation.x = Math.PI / 2;
    catCollar.position.set(0, 0.106, 0.016);
    catBodyRoot.add(catCollar);

    const catBell = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 12), goldMat);
    catBell.position.set(0, 0.100, 0.056);
    catBodyRoot.add(catBell);

    const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.058, 32, 32), catFaceMat);
    catHead.scale.set(1.12, 0.94, 0.98);
    catHead.position.set(0, 0.145, 0.026);
    catHead.rotation.y = -Math.PI / 2;
    catBodyRoot.add(catHead);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.020, 0.040, 12), side < 0 ? whiteMat : catOrangeMat);
      ear.position.set(side * 0.038, 0.194, 0.022);
      ear.rotation.z = side * -0.24;
      catBodyRoot.add(ear);

      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.024, 10), pinkMat);
      innerEar.position.set(side * 0.038, 0.191, 0.029);
      innerEar.rotation.z = side * -0.24;
      catBodyRoot.add(innerEar);
    });

    const catPaws: THREE.Mesh[] = [
      [0.025, 0.018],
      [-0.025, 0.018],
      [0.026, -0.044],
      [-0.026, -0.044],
    ].map(([px, pz]) => {
      const paw = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.036, 12), whiteMat);
      paw.position.set(px, 0.018, pz);
      catBodyRoot.add(paw);
      return paw;
    });

    const catTailPivot = new THREE.Group();
    catTailPivot.position.set(0, 0.068, -0.070);
    catBodyRoot.add(catTailPivot);

    const tailSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.048, 10), catOrangeMat);
    tailSeg1.position.set(0, 0.020, -0.012);
    tailSeg1.rotation.x = -0.55;
    catTailPivot.add(tailSeg1);

    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), catBrownMat);
    tailTip.position.set(0, 0.044, -0.026);
    catTailPivot.add(tailTip);

  characterGroup.scale.setScalar(scaleFactor);
  tagMesh.scale.setScalar(1.3);
  charSpeechBubbleMesh.scale.setScalar(1.4);
  return { characterGroup, girlBodyRoot, girlHeadGroup, leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup, shadowMesh, catGroup, catBodyRoot, catShadow, catPaws, catTailPivot, tagMesh, charSpeechBubbleMesh, showSpeechBubble, disposeSpeechTimer: () => { if (speechTimer) clearTimeout(speechTimer); } };
}