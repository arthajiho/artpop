import * as THREE from 'three';
import { CharacterCustom, UserProfile } from '@/types';
import { CHAR_SKIN_PRESETS, DEFAULT_CHAR_CUSTOM } from '@/components/auth/CharacterCustomizerCard';

export function build3DCharacterRig(user: UserProfile | null, scaleFactor = 1.15) {
    // 6. BUILD TRUE 360° 3D CHIBI CHARACTER & 3D CALICO CAT COMPANION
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

    const createDetailed3DFaceTexture = (customCfg: CharacterCustom): THREE.CanvasTexture => {
      const skinP = CHAR_SKIN_PRESETS[customCfg?.skinColor] || CHAR_SKIN_PRESETS.cream;
      const eyeShape = customCfg?.eyeShape || 'lucid';
      const cv = document.createElement('canvas');
      cv.width = 1024;
      cv.height = 512;
      const ctx = cv.getContext('2d')!;

      const bgGrad = ctx.createLinearGradient(0, 110, 0, 420);
      bgGrad.addColorStop(0, skinP.top);
      bgGrad.addColorStop(0.55, skinP.mid);
      bgGrad.addColorStop(1, skinP.bot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1024, 512);

      [442, 582].forEach((ex) => {
        const es = ctx.createRadialGradient(ex, 222, 6, ex, 224, 48);
        es.addColorStop(0, 'rgba(205, 120, 95, 0.28)');
        es.addColorStop(1, 'rgba(205, 120, 95, 0)');
        ctx.fillStyle = es;
        ctx.beginPath();
        ctx.ellipse(ex, 224, 48, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      [406, 618].forEach((bx) => {
        const bGrad = ctx.createRadialGradient(bx, 304, 5, bx, 304, 46);
        bGrad.addColorStop(0, 'rgba(255, 128, 152, 0.62)');
        bGrad.addColorStop(0.65, 'rgba(255, 156, 174, 0.28)');
        bGrad.addColorStop(1, 'rgba(255, 156, 174, 0)');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.ellipse(bx, 304, 46, 25, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 248, 250, 0.85)';
        ctx.beginPath();
        ctx.ellipse(bx - 10, 302, 4.5, 2.2, -0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(bx + 6, 304, 4.5, 2.2, -0.55, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = '#1d1b27';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(414, 188);
      ctx.quadraticCurveTo(442, 174, 470, 187);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(554, 187);
      ctx.quadraticCurveTo(582, 174, 610, 188);
      ctx.stroke();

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

      const drawMapleEye = (cx: number, cy: number, isLeft: boolean) => {
        if (eyeShape === 'smile') {
          ctx.strokeStyle = '#14131c';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, cy + 12, 26, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          ctx.lineWidth = 5;
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(cx - 24, cy + 2);
            ctx.lineTo(cx - 34, cy - 6);
          } else {
            ctx.moveTo(cx + 24, cy + 2);
            ctx.lineTo(cx + 34, cy - 6);
          }
          ctx.stroke();
          return;
        }

        const isQuiet = eyeShape === 'quiet';
        const isSparkle = eyeShape === 'sparkle';

        ctx.strokeStyle = 'rgba(155, 102, 86, 0.45)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy - (isQuiet ? 21 : 27));
        ctx.quadraticCurveTo(cx, cy - (isQuiet ? 31 : 41), cx + 28, cy - (isQuiet ? 21 : 27));
        ctx.stroke();

        ctx.fillStyle = '#dde4f0';
        ctx.beginPath();
        ctx.ellipse(cx, cy + (isQuiet ? 7 : 3), 33, isQuiet ? 26 : 35, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx, cy + (isQuiet ? 8 : 5), 31, isQuiet ? 24 : 32, 0, 0, Math.PI * 2);
        ctx.fill();

        const irisX = cx + (isLeft ? 2 : -2);
        const irisY = cy + (isQuiet ? 9 : 5);
        const irisRy = isQuiet ? 22 : 30;
        const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
        if (isSparkle) {
          irisGrad.addColorStop(0, '#0a1e47');
          irisGrad.addColorStop(0.38, '#1d4ed8');
          irisGrad.addColorStop(0.74, '#38bdf8');
          irisGrad.addColorStop(1, '#fde68a');
        } else if (isQuiet) {
          irisGrad.addColorStop(0, '#0f172a');
          irisGrad.addColorStop(0.45, '#312e81');
          irisGrad.addColorStop(0.85, '#6366f1');
          irisGrad.addColorStop(1, '#a5b4fc');
        } else {
          irisGrad.addColorStop(0, '#0c0a1d');
          irisGrad.addColorStop(0.35, '#2b2454');
          irisGrad.addColorStop(0.68, '#5b4b8a');
          irisGrad.addColorStop(0.90, '#9c7eb8');
          irisGrad.addColorStop(1, '#d8b4fe');
        }
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, 24, irisRy, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, 23, irisRy - 1, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = 'rgba(232, 213, 255, 0.24)';
        ctx.lineWidth = 2;
        for (let a = 0; a < 14; a++) {
          const ang = (a / 14) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(irisX + Math.cos(ang) * 9, irisY + Math.sin(ang) * 10);
          ctx.lineTo(irisX + Math.cos(ang) * 24, irisY + Math.sin(ang) * irisRy);
          ctx.stroke();
        }
        const glowGrad = ctx.createLinearGradient(irisX, irisY + 10, irisX, irisY + irisRy);
        glowGrad.addColorStop(0, 'rgba(253, 230, 138, 0.0)');
        glowGrad.addColorStop(1, 'rgba(254, 240, 199, 0.65)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.ellipse(irisX, irisY + irisRy * 0.62, 17, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isQuiet) {
          ctx.fillStyle = skinP.mid;
          ctx.fillRect(cx - 40, cy - 35, 80, 26);
        }
        ctx.restore();

        ctx.fillStyle = '#070612';
        ctx.beginPath();
        ctx.ellipse(irisX, irisY + 1, 11.5, isQuiet ? 11.5 : 15, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isSparkle) {
          drawStar4(irisX - 7, irisY - 9, 10.5, 3.8, '#ffffff');
          drawStar4(irisX + 9, irisY + 11, 6.2, 2.2, '#fef08a');
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(irisX - 10, irisY + 13, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(irisX - 9, irisY - (isQuiet ? 5 : 12), 9, isQuiet ? 6.5 : 11, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX + 10, irisY + 12, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX - 10, irisY + 13, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = '#0b0a14';
        ctx.lineWidth = isQuiet ? 9.5 : 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isQuiet) {
          ctx.moveTo(cx - 35, cy - 8);
          ctx.quadraticCurveTo(cx, cy - 12, cx + 35, cy - 8);
        } else if (isLeft) {
          ctx.moveTo(cx - 36, cy - 4);
          ctx.quadraticCurveTo(cx, cy - 34, cx + 30, cy - 4);
        } else {
          ctx.moveTo(cx - 30, cy - 4);
          ctx.quadraticCurveTo(cx, cy - 34, cx + 36, cy - 4);
        }
        ctx.stroke();

        if (!isQuiet) {
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(cx - 33, cy - 10);
            ctx.lineTo(cx - 44, cy - 19);
            ctx.moveTo(cx - 27, cy - 17);
            ctx.lineTo(cx - 36, cy - 27);
          } else {
            ctx.moveTo(cx + 33, cy - 10);
            ctx.lineTo(cx + 44, cy - 19);
            ctx.moveTo(cx + 27, cy - 17);
            ctx.lineTo(cx + 36, cy - 27);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(110, 72, 70, 0.55)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(cx - 20, cy + (isQuiet ? 32 : 34));
        ctx.quadraticCurveTo(cx, cy + (isQuiet ? 35 : 38), cx + 20, cy + (isQuiet ? 32 : 34));
        ctx.stroke();
      };

      drawMapleEye(442, 246, true);
      drawMapleEye(582, 246, false);

      const noseBlush = ctx.createRadialGradient(512, 290, 2, 512, 290, 14);
      noseBlush.addColorStop(0, 'rgba(244, 140, 130, 0.35)');
      noseBlush.addColorStop(1, 'rgba(244, 140, 130, 0)');
      ctx.fillStyle = noseBlush;
      ctx.beginPath();
      ctx.arc(512, 290, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d98a78';
      ctx.beginPath();
      ctx.ellipse(512, 293, 4.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 4.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(494, 323);
      ctx.quadraticCurveTo(504, 332, 512, 325);
      ctx.quadraticCurveTo(520, 332, 530, 323);
      ctx.stroke();

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const createHairTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 512;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#171722';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) {
        const x = (i * 1.98) % 512;
        ctx.strokeStyle = i % 4 === 0 ? '#2b2d42' : i % 3 === 0 ? '#0e0e16' : i % 2 === 0 ? '#1f2030' : '#232436';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (i % 5) - 2, 512);
        ctx.stroke();
      }
      const glossGrad = ctx.createLinearGradient(0, 128, 0, 210);
      glossGrad.addColorStop(0, 'rgba(180, 188, 232, 0)');
      glossGrad.addColorStop(0.5, 'rgba(198, 206, 250, 0.34)');
      glossGrad.addColorStop(1, 'rgba(180, 188, 232, 0)');
      ctx.fillStyle = glossGrad;
      ctx.beginPath();
      ctx.moveTo(0, 152);
      for (let x = 0; x <= 512; x += 32) {
        ctx.quadraticCurveTo(x + 16, x % 64 === 0 ? 132 : 164, x + 32, 150);
      }
      ctx.lineTo(512, 198);
      for (let x = 512; x >= 0; x -= 32) {
        ctx.quadraticCurveTo(x - 16, x % 64 === 0 ? 212 : 182, x - 32, 196);
      }
      ctx.closePath();
      ctx.fill();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const createKnitTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#d4aa7c';
      ctx.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 16) {
        ctx.strokeStyle = '#bc9060';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,244,228,0.28)';
        ctx.lineWidth = 2;
        for (let y = 0; y < 256; y += 24) {
          ctx.beginPath();
          ctx.moveTo(x + 2, y);
          ctx.lineTo(x + 14, y + 12);
          ctx.lineTo(x + 2, y + 24);
          ctx.stroke();
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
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
    shadowMesh.position.y = 0.008;
    characterGroup.add(shadowMesh);

    const girlBodyRoot = new THREE.Group();
    characterGroup.add(girlBodyRoot);

    const isMaleChar = activeCharCustom.gender === 'male';
    const customHair = activeCharCustom.hairStyle || (isMaleChar ? 'leaf' : 'bob');

    const skinMat = new THREE.MeshStandardMaterial({ color: activeSkinPreset.three, roughness: 0.72, metalness: 0.02 });
    const faceMat = new THREE.MeshStandardMaterial({ map: createDetailed3DFaceTexture(activeCharCustom), roughness: 0.72, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ map: createHairTexture(), roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
    const sweaterMat = new THREE.MeshStandardMaterial({ map: createKnitTexture(), roughness: 0.82 });
    const sweaterRibMat = new THREE.MeshStandardMaterial({ color: 0xb08658, roughness: 0.85 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x181922, roughness: 0.78, side: THREE.DoubleSide });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const tightsMat = new THREE.MeshStandardMaterial({ color: 0x1e202b, roughness: 0.8 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x7c3810, roughness: 0.42, metalness: 0.05 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0x261408, roughness: 0.8 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4a210a, roughness: 0.48 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.12 });
    const beretMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x1e3a5f : 0x9f1239, roughness: 0.75 });
    const beretBrimMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x0f172a : 0x4c0519, roughness: 0.82 });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x1e3a8a : 0xbe123c, roughness: 0.55 });
    const pomMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 });

    // 1. Head Group (MapleStory 2-Head SD Proportions)
    const girlHeadGroup = new THREE.Group();
    girlHeadGroup.position.set(0, 0.326, 0);
    girlHeadGroup.scale.set(1.14, 1.12, 1.12);
    girlBodyRoot.add(girlHeadGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.036, 16), skinMat);
    neck.position.set(0, 0.014, 0);
    girlHeadGroup.add(neck);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.112, 48, 48), faceMat);
    headMesh.scale.set(1.09, 0.97, 0.97);
    headMesh.position.set(0, 0.105, 0);
    headMesh.rotation.y = -Math.PI / 2;
    girlHeadGroup.add(headMesh);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), skinMat);
      ear.scale.set(0.65, 1.0, 0.55);
      ear.position.set(side * 0.119, 0.095, -0.004);
      girlHeadGroup.add(ear);
    });

    // Crown & Custom 360 Hairstyle Variants
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.122, 36, 36), hairMat);
    hairTop.scale.set(1.09, 0.96, 1.05);
    hairTop.position.set(0, 0.128, -0.014);
    girlHeadGroup.add(hairTop);

    if (customHair === 'long') {
      const longBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.146, 0.285, 36, 1, false, Math.PI * 0.32, Math.PI * 1.36),
        hairMat
      );
      longBack.scale.set(1.08, 1.0, 1.04);
      longBack.position.set(0, 0.016, -0.018);
      girlHeadGroup.add(longBack);

      const longBackPad = new THREE.Mesh(new THREE.SphereGeometry(0.124, 24, 24), hairMat);
      longBackPad.scale.set(1.06, 1.45, 0.68);
      longBackPad.position.set(0, 0.004, -0.068);
      girlHeadGroup.add(longBackPad);

      [-1, 1].forEach((side) => {
        const shoulderLock = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 16), hairMat);
        shoulderLock.scale.set(0.68, 3.1, 0.80);
        shoulderLock.position.set(side * 0.110, 0.018, 0.046);
        shoulderLock.rotation.z = side * -0.10;
        girlHeadGroup.add(shoulderLock);
      });
    } else if (customHair === 'twintail') {
      const baseBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.126, 0.135, 32, 1, false, Math.PI * 0.35, Math.PI * 1.30),
        hairMat
      );
      baseBack.scale.set(1.06, 1.0, 1.04);
      baseBack.position.set(0, 0.090, -0.015);
      girlHeadGroup.add(baseBack);

      [-1, 1].forEach((side) => {
        const tieRibbon = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 10, 18), ribbonMat);
        tieRibbon.position.set(side * 0.124, 0.134, -0.010);
        tieRibbon.rotation.y = side * 0.9;
        girlHeadGroup.add(tieRibbon);

        const twinGroup = new THREE.Group();
        twinGroup.position.set(side * 0.132, 0.128, -0.014);
        twinGroup.rotation.z = side * 0.34;
        const twinUpper = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 18), hairMat);
        twinUpper.scale.set(0.85, 1.5, 0.85);
        twinUpper.position.y = -0.042;
        twinGroup.add(twinUpper);
        const twinLower = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.145, 14), hairMat);
        twinLower.rotation.x = Math.PI;
        twinLower.position.y = -0.118;
        twinGroup.add(twinLower);
        girlHeadGroup.add(twinGroup);
      });
    } else if (isMaleChar || customHair === 'leaf' || customHair === 'comma' || customHair === 'fluffy') {
      const shortBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.119, 0.115, 0.125, 32, 1, false, Math.PI * 0.36, Math.PI * 1.28),
        hairMat
      );
      shortBack.scale.set(1.07, 1.0, 1.04);
      shortBack.position.set(0, 0.095, -0.014);
      girlHeadGroup.add(shortBack);

      const napeCap = new THREE.Mesh(new THREE.SphereGeometry(0.108, 22, 22), hairMat);
      napeCap.scale.set(1.0, 0.88, 0.65);
      napeCap.position.set(0, 0.088, -0.064);
      girlHeadGroup.add(napeCap);

      [-1, 1].forEach((side) => {
        const sideburn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.068, 10), hairMat);
        sideburn.scale.set(0.65, 1.0, 0.8);
        sideburn.rotation.x = Math.PI;
        sideburn.position.set(side * 0.111, 0.072, 0.036);
        girlHeadGroup.add(sideburn);
      });
    } else {
      const hairCurtain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.135, 0.175, 36, 1, false, Math.PI * 0.34, Math.PI * 1.32),
        hairMat
      );
      hairCurtain.scale.set(1.08, 1.0, 1.05);
      hairCurtain.position.set(0, 0.072, -0.014);
      girlHeadGroup.add(hairCurtain);

      const hairBackPad = new THREE.Mesh(new THREE.SphereGeometry(0.114, 24, 24), hairMat);
      hairBackPad.scale.set(1.02, 1.05, 0.68);
      hairBackPad.position.set(0, 0.062, -0.065);
      girlHeadGroup.add(hairBackPad);

      const hairCurlRimGroup = new THREE.Group();
      hairCurlRimGroup.position.set(0, -0.012, -0.014);
      const hairCurlRim = new THREE.Mesh(new THREE.TorusGeometry(0.123, 0.016, 12, 36, Math.PI * 1.34), hairMat);
      hairCurlRim.rotation.x = -Math.PI / 2;
      hairCurlRim.rotation.z = -Math.PI * 0.17;
      hairCurlRimGroup.add(hairCurlRim);
      girlHeadGroup.add(hairCurlRimGroup);

      for (let i = 0; i < 12; i++) {
        const ang = Math.PI * 0.56 + (i / 11) * Math.PI * 0.88;
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.056, 10), hairMat);
        lock.scale.set(1.1, 1.0, 0.65);
        lock.position.set(Math.sin(ang) * 0.128, -0.004 + (i % 2) * 0.008, Math.cos(ang) * 0.124 - 0.014);
        lock.rotation.set(Math.PI + 0.15, 0, (i - 5.5) * -0.05);
        girlHeadGroup.add(lock);
      }

      [-1, 1].forEach((side) => {
        const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 16), hairMat);
        sideLock.scale.set(0.65, 2.38, 0.80);
        sideLock.position.set(side * 0.110, 0.054, 0.048);
        sideLock.rotation.z = side * -0.12;
        girlHeadGroup.add(sideLock);

        const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 12), hairMat);
        curlTip.scale.set(0.85, 1.1, 0.9);
        curlTip.position.set(side * 0.098, -0.014, 0.056);
        girlHeadGroup.add(curlTip);
      });
    }

    // Crown Ahoge (MapleStory cute top hair sprout)
    const ahoge = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0065, 10, 20, Math.PI * 1.15), hairMat);
    ahoge.position.set(0.014, 0.236, 0.008);
    ahoge.rotation.set(0.18, 0.35, -0.45);
    girlHeadGroup.add(ahoge);

    if (customHair === 'fluffy') {
      [
        { x: -0.072, y: 0.172, z: 0.082, r: 0.028 },
        { x: -0.042, y: 0.184, z: 0.096, r: 0.030 },
        { x: -0.008, y: 0.188, z: 0.102, r: 0.032 },
        { x: 0.028, y: 0.185, z: 0.098, r: 0.030 },
        { x: 0.062, y: 0.175, z: 0.086, r: 0.028 },
        { x: -0.022, y: 0.214, z: 0.058, r: 0.034 },
        { x: 0.024, y: 0.214, z: 0.058, r: 0.034 },
      ].forEach((p) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(p.r, 14, 14), hairMat);
        puff.scale.set(1.05, 0.92, 0.85);
        puff.position.set(p.x, p.y, p.z);
        girlHeadGroup.add(puff);
      });
    } else if (customHair === 'comma') {
      const commaCurl = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.012, 10, 20, Math.PI * 1.15), hairMat);
      commaCurl.position.set(-0.028, 0.156, 0.104);
      commaCurl.rotation.set(0.2, 0, -0.5);
      girlHeadGroup.add(commaCurl);

      [
        { x: 0.024, y: 0.159, z: 0.103, rx: 0.22, rz: 0.12, h: 0.070 },
        { x: 0.050, y: 0.154, z: 0.094, rx: 0.25, rz: 0.18, h: 0.072 },
        { x: 0.074, y: 0.146, z: 0.084, rx: 0.28, rz: 0.24, h: 0.076 },
        { x: -0.074, y: 0.148, z: 0.084, rx: 0.28, rz: -0.22, h: 0.074 },
      ].forEach((b) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.021, b.h, 10), hairMat);
        bang.scale.set(1.0, 1.0, 0.55);
        bang.rotation.set(Math.PI - b.rx, 0, b.rz);
        bang.position.set(b.x, b.y, b.z);
        girlHeadGroup.add(bang);
      });
    } else {
      [
        { x: -0.084, y: 0.145, z: 0.082, rx: 0.30, rz: -0.22, h: 0.078 },
        { x: -0.064, y: 0.152, z: 0.094, rx: 0.26, rz: -0.14, h: 0.072 },
        { x: -0.042, y: 0.158, z: 0.102, rx: 0.22, rz: -0.07, h: 0.068 },
        { x: -0.019, y: 0.161, z: 0.106, rx: 0.20, rz: -0.02, h: 0.064 },
        { x: 0.003, y: 0.162, z: 0.107, rx: 0.20, rz: 0.02, h: 0.063 },
        { x: 0.024, y: 0.160, z: 0.105, rx: 0.21, rz: 0.05, h: 0.067 },
        { x: 0.045, y: 0.157, z: 0.100, rx: 0.23, rz: 0.09, h: 0.071 },
        { x: 0.066, y: 0.151, z: 0.092, rx: 0.27, rz: 0.15, h: 0.075 },
        { x: 0.085, y: 0.144, z: 0.080, rx: 0.30, rz: 0.22, h: 0.078 },
      ].forEach((b) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.018, b.h, 10), hairMat);
        bang.scale.set(1.0, 1.0, 0.55);
        bang.rotation.set(Math.PI - b.rx, 0, b.rz);
        bang.position.set(b.x, b.y, b.z);
        girlHeadGroup.add(bang);
      });
    }

    // Jaunty Slanted Artist Beret + Gold Star Pin
    const beretGroup = new THREE.Group();
    beretGroup.position.set(-0.038, 0.218, -0.010);
    beretGroup.rotation.set(0.10, 0.08, 0.28);
    const beretBrim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.013, 12, 32), beretBrimMat);
    beretBrim.rotation.x = Math.PI / 2;
    beretGroup.add(beretBrim);
    const beretDome = new THREE.Mesh(new THREE.SphereGeometry(0.112, 32, 24), beretMat);
    beretDome.scale.set(1.12, 0.44, 1.12);
    beretDome.position.y = 0.022;
    beretGroup.add(beretDome);
    const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.022, 10), beretBrimMat);
    beretStem.position.set(-0.006, 0.072, -0.004);
    beretStem.rotation.z = 0.22;
    beretGroup.add(beretStem);
    const beretPin = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), goldMat);
    beretPin.scale.set(1.0, 1.0, 0.45);
    beretPin.position.set(-0.052, 0.018, 0.095);
    beretGroup.add(beretPin);
    girlHeadGroup.add(beretGroup);

    if (!isMaleChar) {
      const clipBase = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.028), hairMat);
      clipBase.position.set(0.109, 0.126, 0.064);
      clipBase.rotation.set(-0.35, 0.4, 0);
      girlHeadGroup.add(clipBase);

      const pearl1 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 14), pearlMat);
      pearl1.position.set(0.112, 0.130, 0.070);
      girlHeadGroup.add(pearl1);

      const pearl2 = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 14), pearlMat);
      pearl2.position.set(0.114, 0.116, 0.060);
      girlHeadGroup.add(pearl2);
    }

    // 2. Torso: Camel Cable-Knit Sweater + Collared Shirt + Bow or Necktie + Buttons & Brooch
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.080, 0.136, 28), sweaterMat);
    torso.scale.set(1.12, 1.0, 0.82);
    torso.position.set(0, 0.262, 0);
    girlBodyRoot.add(torso);

    const sweaterHem = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.079, 0.024, 28), sweaterRibMat);
    sweaterHem.scale.set(1.12, 1.0, 0.82);
    sweaterHem.position.set(0, 0.192, 0);
    girlBodyRoot.add(sweaterHem);

    const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.056, 16), whiteMat);
    shirtV.scale.set(1.1, 1.0, 0.65);
    shirtV.rotation.x = Math.PI;
    shirtV.position.set(0, 0.308, 0.036);
    girlBodyRoot.add(shirtV);

    [-1, 1].forEach((side) => {
      const collarFlap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.012, 0.028), whiteMat);
      collarFlap.position.set(side * 0.025, 0.324, 0.044);
      collarFlap.rotation.set(0.32, side * -0.25, side * -0.35);
      girlBodyRoot.add(collarFlap);
    });

    if (isMaleChar) {
      const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.010), ribbonMat);
      tieKnot.position.set(0, 0.302, 0.058);
      girlBodyRoot.add(tieKnot);
      const tieBlade = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.052, 0.006), ribbonMat);
      tieBlade.position.set(0, 0.270, 0.060);
      girlBodyRoot.add(tieBlade);
    } else {
      const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 12), ribbonMat);
      bowKnot.position.set(0, 0.300, 0.058);
      girlBodyRoot.add(bowKnot);
      [-1, 1].forEach((side) => {
        const bowWing = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.032, 10), ribbonMat);
        bowWing.scale.set(0.85, 1.0, 0.45);
        bowWing.position.set(side * 0.019, 0.302, 0.056);
        bowWing.rotation.z = side * Math.PI * 0.45;
        girlBodyRoot.add(bowWing);

        const bowTail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.030, 0.005), ribbonMat);
        bowTail.position.set(side * 0.011, 0.281, 0.059);
        bowTail.rotation.z = side * 0.22;
        girlBodyRoot.add(bowTail);
      });
    }

    [0.256, 0.232, 0.208].forEach((by, bi) => {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), goldMat);
      btn.position.set(0, by, 0.062 + bi * 0.002);
      girlBodyRoot.add(btn);
    });
    const chestBrooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.010, 0), goldMat);
    chestBrooch.scale.set(1.0, 1.0, 0.45);
    chestBrooch.position.set(-0.042, 0.284, 0.056);
    girlBodyRoot.add(chestBrooch);

    // 3. Crossbody Brown Leather Bag, Strap Rings & Plush Pom-Pom Charm
    const bagStrapGroup = new THREE.Group();
    bagStrapGroup.position.set(0.008, 0.258, 0);
    bagStrapGroup.rotation.z = -0.74;
    const bagStrap = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0075, 10, 40), leatherMat);
    bagStrap.rotation.x = Math.PI / 2;
    bagStrap.scale.set(1.18, 0.74, 1.0);
    bagStrapGroup.add(bagStrap);
    girlBodyRoot.add(bagStrapGroup);

    const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.064, 0.070), leatherMat);
    bagBody.position.set(0.094, 0.192, 0.006);
    girlBodyRoot.add(bagBody);

    const bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.030, 0.072), leatherMat);
    bagFlap.position.set(0.095, 0.208, 0.006);
    girlBodyRoot.add(bagFlap);

    const bagBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.014, 0.014), goldMat);
    bagBuckle.position.set(0.114, 0.196, 0.006);
    girlBodyRoot.add(bagBuckle);

    [-0.032, 0.032].forEach((dz) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0022, 8, 16), goldMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.096, 0.224, 0.006 + dz);
      girlBodyRoot.add(ring);
    });

    const bagPom = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 12), pomMat);
    bagPom.position.set(0.112, 0.184, 0.042);
    girlBodyRoot.add(bagPom);
    const bagCharm = new THREE.Mesh(new THREE.OctahedronGeometry(0.0085, 0), goldMat);
    bagCharm.position.set(0.114, 0.166, 0.042);
    girlBodyRoot.add(bagCharm);

    // 4. Articulated 3D Left & Right Arms
    const createArm = (side: number): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.092, 0.312, 0);
      armPivot.rotation.z = side * 0.18;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.026, 0.082, 16), sweaterMat);
      sleeve.position.set(0, -0.040, 0);
      armPivot.add(sleeve);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.025, 0.015, 16), sweaterRibMat);
      cuff.position.set(0, -0.082, 0);
      armPivot.add(cuff);

      const shirtCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 16), whiteMat);
      shirtCuff.position.set(0, -0.094, 0);
      armPivot.add(shirtCuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.020, 14, 14), skinMat);
      hand.position.set(0, -0.110, 0);
      armPivot.add(hand);

      girlBodyRoot.add(armPivot);
      return armPivot;
    };

    const leftArmGroup = createArm(1);
    const rightArmGroup = createArm(-1);

    // 5. Lower Garment (Female 24-Pleat Skirt vs Male Tailored Slacks Waist)
    if (isMaleChar) {
      const pantsWaist = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.082, 0.068, 28), pantsMat);
      pantsWaist.scale.set(1.10, 1.0, 0.85);
      pantsWaist.position.set(0, 0.152, 0);
      girlBodyRoot.add(pantsWaist);

      const beltBand = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.014, 28), leatherMat);
      beltBand.scale.set(1.10, 1.0, 0.85);
      beltBand.position.set(0, 0.180, 0);
      girlBodyRoot.add(beltBand);

      const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.010), goldMat);
      beltBuckle.position.set(0, 0.180, 0.068);
      girlBodyRoot.add(beltBuckle);
    } else {
      const skirtBase = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.116, 0.128, 32), skirtMat);
      skirtBase.scale.set(1.08, 1.0, 0.90);
      skirtBase.position.set(0, 0.124, 0);
      girlBodyRoot.add(skirtBase);

      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const pleat = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.128, 0.008), skirtMat);
        const rMid = 0.098;
        pleat.position.set(Math.sin(a) * rMid * 1.08, 0.124, Math.cos(a) * rMid * 0.90);
        pleat.rotation.y = a;
        pleat.rotation.x = -0.26;
        girlBodyRoot.add(pleat);
      }

      const skirtStripeWhite = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.0032, 8, 36), whiteMat);
      skirtStripeWhite.rotation.x = Math.PI / 2;
      skirtStripeWhite.scale.set(1.08, 0.90, 1.0);
      skirtStripeWhite.position.set(0, 0.074, 0);
      girlBodyRoot.add(skirtStripeWhite);

      const skirtStripeGold = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.0024, 8, 36), goldMat);
      skirtStripeGold.rotation.x = Math.PI / 2;
      skirtStripeGold.scale.set(1.08, 0.90, 1.0);
      skirtStripeGold.position.set(0, 0.067, 0);
      girlBodyRoot.add(skirtStripeGold);
    }

    // 6. Articulated 3D Legs & Cognac Gold-Buckle Ankle Boots
    const createLeg = (side: number): THREE.Group => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.038, 0.095, 0);

      if (isMaleChar) {
        const trouserLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.026, 0.068, 16), pantsMat);
        trouserLeg.position.set(0, 0.002, 0);
        legPivot.add(trouserLeg);
      } else {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.018, 0.052, 14), tightsMat);
        thigh.position.set(0, -0.020, 0);
        legPivot.add(thigh);

        const sockCuff = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0065, 8, 18), whiteMat);
        sockCuff.rotation.x = Math.PI / 2;
        sockCuff.position.set(0, -0.031, 0);
        legPivot.add(sockCuff);
      }

      const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.022, 0.048, 16), bootMat);
      bootShaft.position.set(0, -0.052, 0);
      legPivot.add(bootShaft);

      const bootBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.011, 0.012), goldMat);
      bootBuckle.position.set(side * 0.023, -0.046, 0.004);
      legPivot.add(bootBuckle);

      [-0.052, -0.062].forEach((ly) => {
        const lace = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.003, 0.006), whiteMat);
        lace.position.set(0, ly, 0.022);
        legPivot.add(lace);
      });

      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.056), bootMat);
      bootFoot.position.set(0, -0.079, 0.010);
      legPivot.add(bootFoot);

      const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 14), bootMat);
      bootToe.scale.set(1.0, 0.65, 1.0);
      bootToe.position.set(0, -0.078, 0.036);
      legPivot.add(bootToe);

      const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.010, 0.074), soleMat);
      bootSole.position.set(0, -0.090, 0.014);
      legPivot.add(bootSole);

      girlBodyRoot.add(legPivot);
      return legPivot;
    };

    const leftLegGroup = createLeg(1);
    const rightLegGroup = createLeg(-1);

    // MapleStory-Style Dark Translucent Gold-Trimmed Nametag above head
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const tagCtx = tagCanvas.getContext('2d')!;
    tagCtx.fillStyle = 'rgba(20, 16, 24, 0.84)';
    tagCtx.roundRect(10, 10, 236, 44, 18);
    tagCtx.fill();
    tagCtx.strokeStyle = '#fbbf24';
    tagCtx.lineWidth = 3.5;
    tagCtx.stroke();
    tagCtx.fillStyle = '#fffbeb';
    tagCtx.font = 'bold 22px sans-serif';
    tagCtx.textAlign = 'center';
    tagCtx.textBaseline = 'middle';
    tagCtx.fillText('🍁 ' + (user?.nickname || '관람객'), 128, 32);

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

    // 7. True 360° 3D Smiling Calico Cat Companion
    const catGroup = new THREE.Group();
    catGroup.position.set(0.24, 0, -0.02);
    characterGroup.add(catGroup);

    const catShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.20, 0.12),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    catShadow.rotation.x = -Math.PI / 2;
    catShadow.position.y = 0.008;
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
  return { characterGroup, girlBodyRoot, girlHeadGroup, leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup, shadowMesh, catBodyRoot, catShadow, catPaws, catTailPivot, tagMesh, charSpeechBubbleMesh, showSpeechBubble, disposeSpeechTimer: () => { if (speechTimer) clearTimeout(speechTimer); } };
}