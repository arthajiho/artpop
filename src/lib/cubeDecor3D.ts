import * as THREE from 'three';
import { CubeDecorConfig } from '@/types';
import {
  computeDecorObstacleRect,
  normalizeCubeDecor,
  resolveDecorPlacement,
} from './cubeDecorCatalog';

export interface CubeWallStyleSpec {
  wallMat: THREE.MeshStandardMaterial;
  ceilMat: THREE.MeshStandardMaterial;
  bgColor: number;
}

export interface CubeLightingThemeSpec {
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirColor: number;
  dirIntensity: number;
  spotColor: number;
  spotWallIntensity: number;
  spotCenterIntensity: number;
  railColor: number;
  canColor: number;
  bezelEmissive: number;
  lensColor: number;
  hasPendantGlobes?: boolean;
  hasFairyLights?: boolean;
}

export interface DecorCollisionRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getCubeLightingTheme(lightingId: string): CubeLightingThemeSpec {
  switch (lightingId) {
    case 'sunlit_morning':
      return {
        ambientColor: 0xffffff,
        ambientIntensity: 0.72,
        hemiSky: 0xf8fbff,
        hemiGround: 0xd6d3cb,
        hemiIntensity: 0.34,
        dirColor: 0xfffdf5,
        dirIntensity: 0.44,
        spotColor: 0xfffef8,
        spotWallIntensity: 0.25,
        spotCenterIntensity: 0.40,
        railColor: 0xf1efe9,
        canColor: 0xf5f3ed,
        bezelEmissive: 0xfff6dd,
        lensColor: 0xffffff,
      };
    case 'sunset_amber':
      return {
        ambientColor: 0xffd7a8,
        ambientIntensity: 0.58,
        hemiSky: 0xffe0b2,
        hemiGround: 0x8d6346,
        hemiIntensity: 0.30,
        dirColor: 0xffc88a,
        dirIntensity: 0.40,
        spotColor: 0xffca80,
        spotWallIntensity: 0.30,
        spotCenterIntensity: 0.44,
        railColor: 0xc29a5b,
        canColor: 0xb68b4c,
        bezelEmissive: 0xffb347,
        lensColor: 0xffe8bd,
      };
    case 'cozy_cafe':
      return {
        ambientColor: 0xffe8c7,
        ambientIntensity: 0.56,
        hemiSky: 0xffedd5,
        hemiGround: 0x9b7a5e,
        hemiIntensity: 0.32,
        dirColor: 0xffe0b5,
        dirIntensity: 0.34,
        spotColor: 0xffd79b,
        spotWallIntensity: 0.26,
        spotCenterIntensity: 0.42,
        railColor: 0x8c6443,
        canColor: 0x6f4d32,
        bezelEmissive: 0xffcc70,
        lensColor: 0xfff2cc,
        hasPendantGlobes: true,
      };
    case 'moonlight_studio':
      return {
        ambientColor: 0xc8ddff,
        ambientIntensity: 0.50,
        hemiSky: 0xdbeafe,
        hemiGround: 0x475569,
        hemiIntensity: 0.28,
        dirColor: 0xdbeafe,
        dirIntensity: 0.34,
        spotColor: 0xe0f2fe,
        spotWallIntensity: 0.30,
        spotCenterIntensity: 0.45,
        railColor: 0x64748b,
        canColor: 0x475569,
        bezelEmissive: 0x93c5fd,
        lensColor: 0xe0f2fe,
      };
    case 'spotlight_drama':
      return {
        ambientColor: 0xede7dc,
        ambientIntensity: 0.42,
        hemiSky: 0xf5efe6,
        hemiGround: 0x52525b,
        hemiIntensity: 0.18,
        dirColor: 0xfff4df,
        dirIntensity: 0.28,
        spotColor: 0xfff1d6,
        spotWallIntensity: 0.46,
        spotCenterIntensity: 0.65,
        railColor: 0x27272a,
        canColor: 0x18181b,
        bezelEmissive: 0xfde68a,
        lensColor: 0xfff8dc,
      };
    case 'fairy_twinkle':
      return {
        ambientColor: 0xfff0d6,
        ambientIntensity: 0.56,
        hemiSky: 0xfff4db,
        hemiGround: 0x9c8873,
        hemiIntensity: 0.28,
        dirColor: 0xffe6bd,
        dirIntensity: 0.33,
        spotColor: 0xffe2b0,
        spotWallIntensity: 0.26,
        spotCenterIntensity: 0.42,
        railColor: 0xd6c7b2,
        canColor: 0xe5dac8,
        bezelEmissive: 0xffd166,
        lensColor: 0xfff4c2,
        hasFairyLights: true,
      };
    case 'gallery_warm':
    default:
      return {
        ambientColor: 0xfff5e3,
        ambientIntensity: 0.61,
        hemiSky: 0xfff5e3,
        hemiGround: 0x9ca3af,
        hemiIntensity: 0.275,
        dirColor: 0xfff5e3,
        dirIntensity: 0.36,
        spotColor: 0xfff5e3,
        spotWallIntensity: 0.23,
        spotCenterIntensity: 0.38,
        railColor: 0xe3dfd7,
        canColor: 0xe8e4dc,
        bezelEmissive: 0xffe4b8,
        lensColor: 0xfff5e3,
      };
  }
}

export function createCubeFloorMaterial(floorId: string): THREE.MeshStandardMaterial {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;
  let repeatX = 1;
  let repeatY = 1;
  let roughness = 0.54;
  let metalness = 0.02;

  if (floorId === 'oak_parquet') {
    repeatX = 3;
    repeatY = 3;
    roughness = 0.46;
    ctx.fillStyle = '#d4ae7e';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      const row = y / 64;
      for (let x = 0; x < 512; x += 256) {
        const ox = (x + (row % 2 === 0 ? 0 : 128)) % 512;
        ctx.fillStyle = (row + x / 256) % 2 === 0 ? '#d8b487' : '#caa274';
        ctx.fillRect(ox, y, 254, 62);
        // subtle wood grain
        ctx.strokeStyle = 'rgba(120, 82, 42, 0.14)';
        ctx.lineWidth = 1.5;
        for (let g = 10; g < 56; g += 11) {
          ctx.beginPath();
          ctx.moveTo(ox, y + g);
          ctx.lineTo(ox + 254, y + g + ((row % 2) ? 2 : -2));
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(104, 70, 35, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox, y, 254, 62);
      }
    }
  } else if (floorId === 'walnut_herringbone') {
    repeatX = 4;
    repeatY = 4;
    roughness = 0.40;
    metalness = 0.05;
    ctx.fillStyle = '#6f4a30';
    ctx.fillRect(0, 0, 512, 512);
    const step = 64;
    for (let y = -step; y < 512 + step; y += step) {
      for (let x = -step; x < 512 + step; x += step) {
        const flip = ((Math.floor(x / step) + Math.floor(y / step)) & 1) === 0;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = flip ? '#7c5337' : '#613e27';
        ctx.fillRect(0, 0, step - 2, step / 2 - 2);
        ctx.fillStyle = flip ? '#6b462d' : '#855a3d';
        ctx.fillRect(0, step / 2, step - 2, step / 2 - 2);
        ctx.strokeStyle = 'rgba(42, 24, 12, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, step, step);
        ctx.restore();
      }
    }
  } else if (floorId === 'cream_marble') {
    repeatX = 3;
    repeatY = 3;
    roughness = 0.24;
    metalness = 0.08;
    ctx.fillStyle = '#f4f0e8';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle organic marble veins
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(176, 165, 148, 0.24)' : 'rgba(202, 188, 168, 0.18)';
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      let vx = (i * 37) % 512;
      let vy = 0;
      ctx.moveTo(vx, vy);
      for (let s = 1; s <= 8; s++) {
        vx += Math.sin(i + s * 0.9) * 32;
        vy = s * 64;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
    // 2x2 large marble tiles grout
    ctx.strokeStyle = 'rgba(170, 160, 146, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 253, 253);
    ctx.strokeRect(257.5, 1.5, 253, 253);
    ctx.strokeRect(1.5, 257.5, 253, 253);
    ctx.strokeRect(257.5, 257.5, 253, 253);
  } else if (floorId === 'terrazzo_art') {
    repeatX = 3;
    repeatY = 3;
    roughness = 0.36;
    metalness = 0.04;
    ctx.fillStyle = '#e7e1d7';
    ctx.fillRect(0, 0, 512, 512);
    const chips = ['#c97b5d', '#6e8c74', '#d4a857', '#6c7c8f', '#b4a595', '#f5efe6'];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = chips[i % chips.length];
      const cx = rand() * 512;
      const cy = rand() * 512;
      const r = 4 + rand() * 10;
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      for (let k = 1; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        const rr = r * (0.65 + rand() * 0.5);
        ctx.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else if (floorId === 'retro_checker') {
    repeatX = 4;
    repeatY = 4;
    roughness = 0.38;
    metalness = 0.04;
    const sq = 128;
    for (let y = 0; y < 512; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        const isLight = ((x / sq + y / sq) % 2) === 0;
        ctx.fillStyle = isLight ? '#efe7da' : '#856045';
        ctx.fillRect(x, y, sq, sq);
        ctx.strokeStyle = 'rgba(72, 50, 34, 0.25)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, sq, sq);
      }
    }
  } else if (floorId === 'cozy_carpet') {
    repeatX = 4;
    repeatY = 4;
    roughness = 0.94;
    metalness = 0.0;
    ctx.fillStyle = '#ddd3c2';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 8) {
      for (let x = 0; x < 512; x += 8) {
        ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? 'rgba(170, 154, 132, 0.24)' : 'rgba(255, 250, 240, 0.22)';
        ctx.fillRect(x, y, 4, 4);
      }
    }
  } else {
    // classic_gray
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 0, 512, 512);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);

  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness,
    metalness,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
}

export function createCubeWallMaterials(wallpaperId: string): CubeWallStyleSpec {
  // 기본 단색 벽지(classic_white)는 불필요한 512x512 캔버스 할당 생략
  if (wallpaperId === 'classic_white' || !wallpaperId) {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xeeede6,
      roughness: 0.90,
      metalness: 0.0,
      emissive: 0xeeede6,
      emissiveIntensity: 0.14,
    });
    const ceilMat = new THREE.MeshStandardMaterial({
      color: 0xeeede6,
      roughness: 0.92,
      metalness: 0.0,
      emissive: 0xeeede6,
      emissiveIntensity: 0.14,
    });
    return { wallMat, ceilMat, bgColor: 0xeeede6 };
  }

  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;
  let useTex = false;
  let repeatX = 2;
  let repeatY = 1;
  let wallColor = 0xeeede6;
  let ceilColor = 0xeeede6;
  let emissiveColor = 0xeeede6;
  let emissiveIntensity = 0.14;
  let roughness = 0.90;

  if (wallpaperId === 'warm_linen') {
    useTex = true;
    repeatX = 4;
    repeatY = 2;
    wallColor = 0xffffff;
    ceilColor = 0xf4ede0;
    emissiveColor = 0xe8ddc9;
    emissiveIntensity = 0.10;
    ctx.fillStyle = '#ece2d0';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(176, 155, 126, 0.18)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 512; i += 8) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
    }
  } else if (wallpaperId === 'sage_plaster') {
    useTex = true;
    repeatX = 2;
    repeatY = 1;
    wallColor = 0xffffff;
    ceilColor = 0xedf2ea;
    emissiveColor = 0xc9d7c5;
    emissiveIntensity = 0.08;
    ctx.fillStyle = '#cfdccb';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 65; i++) {
      const gx = (i * 89) % 512;
      const gy = (i * 61) % 512;
      const rad = 40 + (i % 4) * 26;
      const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, rad);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(244, 249, 242, 0.18)' : 'rgba(145, 166, 141, 0.15)');
      grad.addColorStop(1, 'rgba(207, 220, 203, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }
  } else if (wallpaperId === 'peach_stripe') {
    useTex = true;
    repeatX = 4;
    repeatY = 1;
    wallColor = 0xffffff;
    ceilColor = 0xfef4ec;
    emissiveColor = 0xf8e0cf;
    emissiveIntensity = 0.10;
    for (let x = 0; x < 512; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? '#fbf0e6' : '#f4dfd0';
      ctx.fillRect(x, 0, 64, 512);
    }
    ctx.fillStyle = '#e7cbb7';
    ctx.fillRect(0, 488, 512, 24);
  } else if (wallpaperId === 'sky_cloud') {
    useTex = true;
    repeatX = 1;
    repeatY = 1;
    wallColor = 0xffffff;
    ceilColor = 0xf0f7ff;
    emissiveColor = 0xdbeafe;
    emissiveIntensity = 0.10;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#d9ebff');
    grad.addColorStop(0.65, '#eaf4ff');
    grad.addColorStop(1, '#f4f8fc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  } else if (wallpaperId === 'wood_wainscot') {
    useTex = true;
    repeatX = 3;
    repeatY = 1;
    wallColor = 0xffffff;
    ceilColor = 0xf6f1e7;
    emissiveColor = 0xe8dfd0;
    emissiveIntensity = 0.08;
    // Upper cream plaster
    ctx.fillStyle = '#f3ede2';
    ctx.fillRect(0, 0, 512, 336);
    // Chair rail molding
    ctx.fillStyle = '#b48d65';
    ctx.fillRect(0, 330, 512, 16);
    ctx.fillStyle = '#926d47';
    ctx.fillRect(0, 344, 512, 4);
    // Lower wood wainscot panels
    ctx.fillStyle = '#c8a47c';
    ctx.fillRect(0, 348, 512, 164);
    for (let px = 16; px < 512; px += 128) {
      ctx.fillStyle = '#ba956d';
      ctx.fillRect(px, 366, 96, 118);
      ctx.strokeStyle = '#8b6642';
      ctx.lineWidth = 4;
      ctx.strokeRect(px, 366, 96, 118);
    }
    // Baseboard
    ctx.fillStyle = '#8b6642';
    ctx.fillRect(0, 492, 512, 20);
  } else if (wallpaperId === 'brick_loft') {
    useTex = true;
    repeatX = 4;
    repeatY = 2;
    wallColor = 0xffffff;
    ceilColor = 0xe8e2d8;
    emissiveColor = 0x5c3629;
    emissiveIntensity = 0.05;
    roughness = 0.95;
    ctx.fillStyle = '#d7cbc0';
    ctx.fillRect(0, 0, 512, 512);
    const bh = 32;
    const bw = 96;
    const brickPalette = ['#b46349', '#a6573e', '#bf7156', '#9b4f39'];
    for (let r = 0; r < 16; r++) {
      const y = r * bh;
      const offset = r % 2 === 0 ? 0 : bw / 2;
      for (let x = -bw; x < 512 + bw; x += bw) {
        ctx.fillStyle = brickPalette[(r * 3 + Math.abs(Math.floor(x / bw))) % brickPalette.length];
        ctx.fillRect(x + offset + 3, y + 3, bw - 6, bh - 6);
      }
    }
  } else if (wallpaperId === 'midnight_velvet') {
    useTex = true;
    repeatX = 2;
    repeatY = 1;
    wallColor = 0xffffff;
    ceilColor = 0x262e3d;
    emissiveColor = 0x1e2636;
    emissiveIntensity = 0.14;
    roughness = 0.86;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2a3447');
    grad.addColorStop(1, '#1e2636');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  }

  let wallMap: THREE.CanvasTexture | undefined;
  if (useTex) {
    wallMap = new THREE.CanvasTexture(cv);
    wallMap.wrapS = THREE.RepeatWrapping;
    wallMap.wrapT = THREE.RepeatWrapping;
    wallMap.repeat.set(repeatX, repeatY);
  }

  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColor,
    map: wallMap,
    roughness,
    metalness: 0.0,
    emissive: emissiveColor,
    emissiveIntensity,
  });

  const ceilMat = new THREE.MeshStandardMaterial({
    color: ceilColor,
    roughness: 0.92,
    emissive: ceilColor,
    emissiveIntensity: wallpaperId === 'midnight_velvet' ? 0.12 : 0.14,
  });

  return {
    wallMat,
    ceilMat,
    bgColor: ceilColor,
  };
}

export function applyCubeDecorPlacements(
  itemRoots: Map<string, THREE.Group>,
  rawDecor: Partial<CubeDecorConfig> | null | undefined,
  GW: number,
  GD: number,
  GH: number
): DecorCollisionRect[] {
  const decor = normalizeCubeDecor(rawDecor);
  const obstacles: DecorCollisionRect[] = [];
  itemRoots.forEach((root, itemId) => {
    const p = resolveDecorPlacement(decor, itemId, GW, GD, GH);
    root.position.set(p.x, p.y ?? 0, p.z);
    root.rotation.y = p.rotY || 0;
    const rect = computeDecorObstacleRect(itemId, p);
    if (rect) obstacles.push(rect);
  });
  return obstacles;
}

export function buildCubeDecor3DGroup(
  rawDecor: Partial<CubeDecorConfig> | null | undefined,
  GW: number,
  GD: number,
  GH: number
): { group: THREE.Group; obstacles: DecorCollisionRect[]; itemRoots: Map<string, THREE.Group> } {
  const decor = normalizeCubeDecor(rawDecor);
  const group = new THREE.Group();
  const itemRoots = new Map<string, THREE.Group>();

  const registerDecorItem = (itemId: string, root: THREE.Group) => {
    root.userData.decorItemId = itemId;
    root.traverse((obj) => {
      obj.userData.decorItemId = itemId;
    });
    itemRoots.set(itemId, root);
    group.add(root);
  };

  const oakMat = new THREE.MeshStandardMaterial({ color: 0xc29563, roughness: 0.58 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.52 });
  const creamFabricMat = new THREE.MeshStandardMaterial({ color: 0xf4eee4, roughness: 0.88 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xc56b48, roughness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af5a, metalness: 0.65, roughness: 0.28 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf4f1eb, roughness: 0.34, metalness: 0.05 });

  // ================= LIGHTING DECOR EXTRAS =================
  const lightTheme = getCubeLightingTheme(decor.lighting);
  if (lightTheme.hasPendantGlobes) {
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.7 });
    const globeMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e1,
      emissive: 0xffd27d,
      emissiveIntensity: 0.85,
      roughness: 0.18,
    });
    [
      [-0.78, GH - 0.52, -0.45],
      [0.0, GH - 0.66, 0.35],
      [0.78, GH - 0.48, -0.35],
    ].forEach(([px, py, pz]) => {
      const len = GH - py;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 8), cordMat);
      cord.position.set(px, py + len * 0.5, pz);
      group.add(cord);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.05, 14), brassMat);
      cap.position.set(px, py + 0.11, pz);
      group.add(cap);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), globeMat);
      globe.position.set(px, py, pz);
      group.add(globe);
    });
    const pendantPoint = new THREE.PointLight(0xffd28a, 0.48 * Math.PI, 7.5, 1.1);
    pendantPoint.position.set(0, GH - 0.72, 0);
    group.add(pendantPoint);
  }

  if (lightTheme.hasFairyLights) {
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x6b5845 });
    const bulbGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const perimeter = GW * 0.5 - 0.08;
    const sides: Array<{ axis: 'x' | 'z'; fixed: number }> = [
      { axis: 'x', fixed: -perimeter },
      { axis: 'x', fixed: perimeter },
      { axis: 'z', fixed: -perimeter },
      { axis: 'z', fixed: perimeter },
    ];
    sides.forEach(({ axis, fixed }) => {
      const wire = new THREE.Mesh(
        axis === 'x' ? new THREE.BoxGeometry(GW - 0.2, 0.006, 0.006) : new THREE.BoxGeometry(0.006, 0.006, GD - 0.2),
        wireMat
      );
      wire.position.set(axis === 'x' ? 0 : fixed, GH - 0.16, axis === 'z' ? 0 : fixed);
      group.add(wire);
      for (let i = -6; i <= 6; i++) {
        const u = i * 0.42;
        const droop = Math.abs(Math.sin(i * 0.75)) * 0.08;
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(
          axis === 'x' ? u : fixed,
          GH - 0.19 - droop,
          axis === 'z' ? u : fixed
        );
        group.add(bulb);
      }
    });
  }

  // ================= INTERIOR FURNITURE =================
  const hasInterior = (id: string) => decor.interior.includes(id);

  // 1) Woven Round Rug (walkable flat under center)
  if (hasInterior('round_rug')) {
    const rugGroup = new THREE.Group();
    const rugCv = document.createElement('canvas');
    rugCv.width = 512;
    rugCv.height = 512;
    const rCtx = rugCv.getContext('2d')!;
    rCtx.fillStyle = '#efe5d6';
    rCtx.fillRect(0, 0, 512, 512);
    const rings: Array<[number, string, number]> = [
      [235, '#c7835c', 16],
      [205, '#e2d2bc', 10],
      [165, '#8ca089', 14],
      [120, '#d8b48a', 8],
    ];
    rings.forEach(([rad, col, lw]) => {
      rCtx.beginPath();
      rCtx.arc(256, 256, rad, 0, Math.PI * 2);
      rCtx.strokeStyle = col;
      rCtx.lineWidth = lw;
      rCtx.stroke();
    });
    const rugTex = new THREE.CanvasTexture(rugCv);
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.64, 0.012, 42),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.94 })
    );
    rug.position.set(0, 0.006, 0);
    rug.receiveShadow = true;
    rugGroup.add(rug);
    registerDecorItem('round_rug', rugGroup);
  }

  // 2) Wooden Gallery Bench
  if (hasInterior('gallery_bench')) {
    const bench = new THREE.Group();
    for (let s = -1; s <= 1; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.045, 0.11), oakMat);
      slat.position.set(0, 0.42, s * 0.13);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bench.add(slat);
    }
    [-0.42, 0.42].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.40, 0.36), walnutMat);
      leg.position.set(lx, 0.20, 0);
      leg.castShadow = true;
      bench.add(leg);
    });
    registerDecorItem('gallery_bench', bench);
  }

  // 3) Cozy Boucle Lounge Sofa
  if (hasInterior('cozy_sofa')) {
    const sofa = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.66), creamFabricMat);
    base.position.y = 0.22;
    base.castShadow = true;
    base.receiveShadow = true;
    sofa.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.46, 0.16), creamFabricMat);
    back.position.set(0, 0.50, -0.25);
    back.castShadow = true;
    sofa.add(back);
    [-0.60, 0.60].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.64), creamFabricMat);
      arm.position.set(ax, 0.38, 0);
      arm.castShadow = true;
      sofa.add(arm);
    });
    // Wooden feet
    [
      [-0.56, -0.24],
      [0.56, -0.24],
      [-0.56, 0.24],
      [0.56, 0.24],
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.10, 10), walnutMat);
      foot.position.set(fx, 0.05, fz);
      sofa.add(foot);
    });
    // Accent cushions
    const cushion1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.10), terracottaMat);
    cushion1.position.set(-0.34, 0.44, -0.10);
    cushion1.rotation.z = 0.14;
    sofa.add(cushion1);
    const cushion2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.22, 0.10),
      new THREE.MeshStandardMaterial({ color: 0x8ea48b, roughness: 0.88 })
    );
    cushion2.position.set(0.32, 0.43, -0.10);
    cushion2.rotation.z = -0.12;
    sofa.add(cushion2);
    registerDecorItem('cozy_sofa', sofa);
  }

  // 4) Mini Art-Book Shelf
  if (hasInterior('wood_bookshelf')) {
    const shelf = new THREE.Group();
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.18, 0.34), oakMat);
    frameL.position.set(-0.42, 0.59, 0);
    frameL.castShadow = true;
    shelf.add(frameL);
    const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.18, 0.34), oakMat);
    frameR.position.set(0.42, 0.59, 0);
    frameR.castShadow = true;
    shelf.add(frameR);
    [0.08, 0.44, 0.80, 1.16].forEach((sy) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.036, 0.34), oakMat);
      board.position.set(0, sy, 0);
      board.castShadow = true;
      shelf.add(board);
    });
    const bookColors = [0xc2593f, 0x3b6978, 0xd4a24c, 0x5c7a58, 0x7c5295, 0xd88c74];
    [0.46, 0.82].forEach((by, rowIdx) => {
      for (let bi = 0; bi < 6; bi++) {
        const bh = 0.21 + ((bi + rowIdx) % 3) * 0.03;
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.065, bh, 0.20),
          new THREE.MeshStandardMaterial({ color: bookColors[(bi + rowIdx * 2) % bookColors.length], roughness: 0.65 })
        );
        book.position.set(-0.28 + bi * 0.095, by + bh * 0.5, 0);
        shelf.add(book);
      }
    });
    registerDecorItem('wood_bookshelf', shelf);
  }

  // 5) Lounge Tea Table & Chair Set
  if (hasInterior('coffee_table')) {
    const tbl = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.04, 24), oakMat);
    top.position.y = 0.56;
    top.castShadow = true;
    top.receiveShadow = true;
    tbl.add(top);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.54, 14), walnutMat);
    stem.position.y = 0.27;
    tbl.add(stem);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 18), walnutMat);
    base.position.y = 0.015;
    tbl.add(base);
    // Ceramic mug on table
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.04, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8f4ee, roughness: 0.4 })
    );
    mug.position.set(0.10, 0.62, 0.06);
    tbl.add(mug);
    // Lounge chair tucked beside table
    const chair = new THREE.Group();
    chair.position.set(0.56, 0, 0.34);
    chair.rotation.y = -0.95;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.20, 0.045, 16), creamFabricMat);
    seat.position.y = 0.42;
    chair.add(seat);
    const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.04), oakMat);
    cBack.position.set(0, 0.60, -0.17);
    chair.add(cBack);
    [
      [-0.13, -0.13],
      [0.13, -0.13],
      [-0.13, 0.13],
      [0.13, 0.13],
    ].forEach(([cx, cz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.42, 8), walnutMat);
      leg.position.set(cx, 0.21, cz);
      chair.add(leg);
    });
    tbl.add(chair);
    registerDecorItem('coffee_table', tbl);
  }

  // 6) Artist Wooden Easel
  if (hasInterior('easel_canvas')) {
    const easel = new THREE.Group();
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.56, 0.042), oakMat);
    legL.position.set(-0.26, 0.76, 0.06);
    legL.rotation.set(-0.14, 0, -0.14);
    legL.castShadow = true;
    easel.add(legL);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.56, 0.042), oakMat);
    legR.position.set(0.26, 0.76, 0.06);
    legR.rotation.set(-0.14, 0, 0.14);
    legR.castShadow = true;
    easel.add(legR);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.52, 0.042), oakMat);
    legB.position.set(0, 0.74, -0.26);
    legB.rotation.x = 0.28;
    easel.add(legB);
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.08), walnutMat);
    ledge.position.set(0, 0.72, 0.12);
    easel.add(ledge);
    // Mini abstract painting on canvas
    const artCv = document.createElement('canvas');
    artCv.width = 256;
    artCv.height = 320;
    const aCtx = artCv.getContext('2d')!;
    aCtx.fillStyle = '#faf4ea';
    aCtx.fillRect(0, 0, 256, 320);
    aCtx.fillStyle = '#e07a5f';
    aCtx.beginPath();
    aCtx.arc(105, 130, 62, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.fillStyle = '#3d5a80';
    aCtx.fillRect(110, 150, 105, 110);
    aCtx.fillStyle = '#f2cc8f';
    aCtx.beginPath();
    aCtx.arc(165, 95, 36, 0, Math.PI * 2);
    aCtx.fill();
    const canvasMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.70, 0.03),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(artCv), roughness: 0.65 })
    );
    canvasMesh.position.set(0, 1.09, 0.05);
    canvasMesh.rotation.x = -0.14;
    canvasMesh.castShadow = true;
    easel.add(canvasMesh);
    registerDecorItem('easel_canvas', easel);
  }

  // 7) Sunlit Arched Window (Wall-mounted)
  if (hasInterior('arched_window')) {
    const win = new THREE.Group();
    const winCv = document.createElement('canvas');
    winCv.width = 256;
    winCv.height = 384;
    const wCtx = winCv.getContext('2d')!;
    const sky = wCtx.createLinearGradient(0, 0, 0, 384);
    sky.addColorStop(0, '#7cc0f8');
    sky.addColorStop(0.58, '#cbe7ff');
    sky.addColorStop(0.84, '#fef3c7');
    sky.addColorStop(1, '#a7c957');
    wCtx.fillStyle = sky;
    wCtx.fillRect(0, 0, 256, 384);
    // Soft clouds & sun glow
    wCtx.fillStyle = 'rgba(255, 253, 240, 0.85)';
    wCtx.beginPath();
    wCtx.arc(180, 95, 30, 0, Math.PI * 2);
    wCtx.fill();
    wCtx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    wCtx.beginPath();
    wCtx.ellipse(90, 130, 52, 20, 0, 0, Math.PI * 2);
    wCtx.ellipse(155, 190, 44, 16, 0, 0, Math.PI * 2);
    wCtx.fill();

    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.32, 0.05), oakMat);
    win.add(winFrame);
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.80, 1.20),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(winCv) })
    );
    pane.position.z = 0.028;
    win.add(pane);
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.22, 0.032), oakMat);
    barV.position.z = 0.032;
    win.add(barV);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.036, 0.032), oakMat);
    barH.position.set(0, 0.12, 0.032);
    win.add(barH);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.045, 0.12), oakMat);
    sill.position.set(0, -0.66, 0.04);
    win.add(sill);
    registerDecorItem('arched_window', win);
  }

  // ================= DECORATIVE PROPS =================
  const hasProp = (id: string) => decor.props.includes(id);

  // 1) Brass Arched Floor Lamp with warm point light
  if (hasProp('floor_lamp')) {
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.04, 18), marbleMat);
    base.position.y = 0.02;
    lamp.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.62, 10), brassMat);
    pole.position.y = 0.83;
    pole.castShadow = true;
    lamp.add(pole);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 10), brassMat);
    arm.position.set(0, 1.66, 0.16);
    arm.rotation.x = Math.PI * 0.42;
    lamp.add(arm);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.22, 18, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xfff5db,
        emissive: 0xffd17a,
        emissiveIntensity: 0.72,
        side: THREE.DoubleSide,
        roughness: 0.35,
      })
    );
    shade.position.set(0, 1.56, 0.32);
    lamp.add(shade);
    const lampLight = new THREE.PointLight(0xffd28a, 0.38 * Math.PI, 4.8, 1.4);
    lampLight.position.set(0, 1.44, 0.32);
    lamp.add(lampLight);
    registerDecorItem('floor_lamp', lamp);
  }

  // 2) Tall Olive Tree in Terracotta Pot
  if (hasProp('olive_tree')) {
    const tree = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.36, 16), terracottaMat);
    pot.position.y = 0.18;
    pot.castShadow = true;
    tree.add(pot);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 0.96, 10), walnutMat);
    trunk.position.y = 0.78;
    trunk.castShadow = true;
    tree.add(trunk);
    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x5c7c54, roughness: 0.78 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x79966f, roughness: 0.78 });
    [
      [0, 1.32, 0, 0.28, leafMat1],
      [-0.18, 1.18, 0.12, 0.20, leafMat2],
      [0.19, 1.22, -0.08, 0.21, leafMat1],
      [0.06, 1.52, 0.08, 0.19, leafMat2],
      [-0.12, 1.44, -0.14, 0.18, leafMat1],
    ].forEach(([lx, ly, lz, lr, lm]) => {
      const foliage = new THREE.Mesh(new THREE.SphereGeometry(lr as number, 12, 10), lm as THREE.Material);
      foliage.position.set(lx as number, ly as number, lz as number);
      foliage.castShadow = true;
      tree.add(foliage);
    });
    registerDecorItem('olive_tree', tree);
  }

  // 3) Vintage LP Turntable Console
  if (hasProp('vinyl_turntable')) {
    const lp = new THREE.Group();
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.36), walnutMat);
    cabinet.position.y = 0.36;
    cabinet.castShadow = true;
    lp.add(cabinet);
    [
      [-0.28, -0.12],
      [0.28, -0.12],
      [-0.28, 0.12],
      [0.28, 0.12],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.10, 8), brassMat);
      leg.position.set(lx, 0.05, lz);
      lp.add(leg);
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.32), oakMat);
    deck.position.set(0, 0.67, 0);
    lp.add(deck);
    const vinyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.01, 20),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.25, metalness: 0.3 })
    );
    vinyl.position.set(-0.04, 0.706, 0);
    lp.add(vinyl);
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14),
      new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 })
    );
    label.position.set(-0.04, 0.708, 0);
    lp.add(label);
    const tonearm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.18), brassMat);
    tonearm.position.set(0.12, 0.72, -0.02);
    tonearm.rotation.y = 0.35;
    lp.add(tonearm);
    registerDecorItem('vinyl_turntable', lp);
  }

  // 4) Modern Art Sculpture Pedestal
  if (hasProp('sculpture_bust')) {
    const sc = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.78, 0.38), marbleMat);
    ped.position.y = 0.39;
    ped.castShadow = true;
    ped.receiveShadow = true;
    sc.add(ped);
    const knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.14, 0.042, 48, 12),
      new THREE.MeshStandardMaterial({ color: 0xd9c29c, metalness: 0.45, roughness: 0.28 })
    );
    knot.position.y = 1.02;
    knot.castShadow = true;
    sc.add(knot);
    registerDecorItem('sculpture_bust', sc);
  }

  // 5) Cozy Cat Tower & Cushion
  if (hasProp('cat_cushion')) {
    const cat = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), oakMat);
    base.position.y = 0.025;
    cat.add(base);
    const cushion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.21, 0.08, 18),
      new THREE.MeshStandardMaterial({ color: 0xf4c8a4, roughness: 0.9 })
    );
    cushion.position.set(0, 0.09, 0.05);
    cat.add(cushion);
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.68, 12),
      new THREE.MeshStandardMaterial({ color: 0xd4b996, roughness: 0.95 })
    );
    post.position.set(-0.08, 0.39, -0.08);
    cat.add(post);
    const topBed = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.07, 16), creamFabricMat);
    topBed.position.set(-0.08, 0.76, -0.08);
    topBed.castShadow = true;
    cat.add(topBed);
    registerDecorItem('cat_cushion', cat);
  }

  // 6) Ceramic Vase Trio on Low Accent Plinth
  if (hasProp('ceramic_vases')) {
    const vt = new THREE.Group();
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.30), oakMat);
    stand.position.y = 0.13;
    stand.castShadow = true;
    vt.add(stand);
    const v1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 0.28, 14), terracottaMat);
    v1.position.set(-0.15, 0.40, 0);
    vt.add(v1);
    const v2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.20, 14), creamFabricMat);
    v2.position.set(0.02, 0.36, 0.03);
    vt.add(v2);
    const v3 = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x7c9885, roughness: 0.65 })
    );
    v3.position.set(0.17, 0.34, -0.02);
    vt.add(v3);
    registerDecorItem('ceramic_vases', vt);
  }

  // 7) Glowing ART POP Neon Mood Sign (Wall-mounted)
  if (hasProp('neon_art_sign')) {
    const signGroup = new THREE.Group();
    const signCv = document.createElement('canvas');
    signCv.width = 512;
    signCv.height = 128;
    const sCtx = signCv.getContext('2d')!;
    sCtx.fillStyle = '#1f1827';
    sCtx.roundRect(10, 10, 492, 108, 22);
    sCtx.fill();
    sCtx.strokeStyle = '#f472b6';
    sCtx.lineWidth = 6;
    sCtx.stroke();
    sCtx.shadowColor = '#f472b6';
    sCtx.shadowBlur = 18;
    sCtx.fillStyle = '#fde68a';
    sCtx.font = 'bold 54px sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('✦ ART POP ✦', 256, 66);

    const signTex = new THREE.CanvasTexture(signCv);
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.29, 0.035),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signGroup.add(signMesh);
    registerDecorItem('neon_art_sign', signGroup);
  }

  const obstacles = applyCubeDecorPlacements(itemRoots, decor, GW, GD, GH);

  // 장착되지 않은 공유 재질이 GPU에 미부착 상태로 누수되지 않도록 즉시 정리
  const attachedMats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const m = (obj as THREE.Mesh).material;
    if (Array.isArray(m)) m.forEach((mt) => attachedMats.add(mt));
    else if (m) attachedMats.add(m);
  });
  [oakMat, walnutMat, creamFabricMat, terracottaMat, brassMat, marbleMat].forEach((mat) => {
    if (!attachedMats.has(mat)) mat.dispose();
  });

  return { group, obstacles, itemRoots };
}
