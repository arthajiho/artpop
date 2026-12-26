'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Artist,
  Artwork,
  ArtworkFrameStyle,
  ArtworkPlacementDraft,
  CubeDecorConfig,
  CubeDecorPlacement,
  CubeDecorWall,
  SponsorshipRecord,
} from '@/types';
import { useUser } from '@/context/UserContext';
import {
  createPeerMotionState,
  createRealtimePositionSync,
  getNextSponsorExpiryDelayMs,
  getSponsorshipTimestampMs,
  isSponsorItemActiveOnScene,
  normalizeArtistUuid,
  PeerMotionState,
  pushPeerMotionSnapshot,
  RealtimePeerPositionPayload,
  RealtimePositionController,
  stepPeerMotionState,
} from '@/lib/supabase';
import { disposeObject3D } from '@/lib/threeCleanup';
import { serializeWardrobeVisualKey } from '@/lib/wardrobeShop';
import {
  clampDecorPlacement,
  DECOR_PLACEMENT_SPECS,
  DEFAULT_CUBE_DECOR,
  normalizeCubeDecor,
} from '@/lib/cubeDecorCatalog';
import {
  applyCubeDecorPlacements,
  buildCubeDecor3DGroup,
  createCubeFloorMaterial,
  createCubeWallMaterials,
  DecorCollisionRect,
} from '@/lib/cubeDecor3D';
import {
  applySrgbToCubeTextures,
  buildBlackTrackLightingGroup,
  clonePreparedCubeDecorGlb,
  configureGalleryLightingV2,
  GalleryLightingV2Handle,
  getGalleryLightingV2Overrides,
  getSharedGalleryDracoLoader,
  getSharedGalleryJsDracoLoader,
  GUESTBOOK_PLACEMENT_V2,
  loadCubeDecorGlbTemplate,
  loadDoorSlimTemplate,
  loadGalleryInteriorV2Template,
  loadGuestbookV2Template,
  loadWhiteWainscotingWallTemplate,
  prepareGalleryAssetV2,
  prepareGuestbookAssetV2,
  setGalleryV2WhiteTrackVisibility,
} from '@/lib/galleryInteriorV2';
import {
  getCachedArtworkImage,
  getOrCreateSharedArtworkTexture,
  getSharedWhitePlaceholderTexture,
  loadArtworkImageDeduped,
  preloadArtworkImages,
} from '@/lib/artworkImageCache';
import { clampArtworkWallY, resolveGalleryArtworkLayout } from '@/lib/artworkWallLayout';
import {
  getOrCreateSharedLpTexture,
  isMusicArtworkItem,
  parseMusicLink,
} from '@/lib/musicArtwork';
import { build3DCharacterRig } from '@/components/worldmap/build3DCharacterRig';
import { DEFAULT_CHAR_CUSTOM } from '@/lib/defaultCharCustom';
import { CharacterProfileTarget } from '@/components/worldmap/CharacterProfileModal';
import { MobileJoystickPad, JoystickVector } from '@/components/common/MobileJoystickPad';
import { emitChatHistoryMessage } from '@/components/common/ChatBarWithHistory';
import { CAPTURE_CANVAS_EVENT, ArtpopCaptureEventDetail } from '@/lib/screenCapture';

interface WhiteCube3DProps {
  artist: Artist;
  onSelectArtwork: (artwork: Artwork) => void;
  sponsorships: any[];
  onSelectSponsorProp: (prop: any) => void;
  onRealtimeSponsorReceived?: (record: SponsorshipRecord) => void;
  onRealtimeSponsorDeleted?: (recordId: string, artistId: string) => void;
  onRealtimeArtworkChanged?: (artistId: string, action?: string, artworkId?: string) => void;
  onOpenGuestbook?: () => void;
  onExitGallery?: () => void;
  onOpenStatement?: () => void;
  chatMessage?: { id: number; text: string } | null;
  isDecorPlacementMode?: boolean;
  selectedDecorItemId?: string | null;
  onSelectDecorItem?: (itemId: string | null) => void;
  onMoveDecorItem?: (itemId: string, placement: CubeDecorPlacement) => void;
  artworkPlacementDraft?: ArtworkPlacementDraft | null;
  artworkPlacementValid?: boolean;
  onMoveArtworkPlacement?: (wall: 'north' | 'south' | 'west', wallPosition: number, wallY: number) => void;
  artworkCameraFocusSeq?: number;
}

// Shared artwork image cache imported from @/lib/artworkImageCache (preloaded from WorldMap & Supabase fetch!)

// 세션 동안 Door / TeddyBear / Monstera GLB 템플릿을 1회만 로드·디코딩하여 큐브 이동 시 재다운로드 및 Draco 워커 누수 방지
const GLB_SHARED_TEX_SLOTS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap',
  'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap',
];

function markGlbTemplateShared(root: THREE.Object3D): void {
  root.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.geometry) m.geometry.userData.shared = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      if (!mat) return;
      mat.userData.shared = true;
      const matAny = mat as unknown as Record<string, any>;
      for (let ti = 0; ti < GLB_SHARED_TEX_SLOTS.length; ti++) {
        const tex = matAny[GLB_SHARED_TEX_SLOTS[ti]];
        if (tex && tex.isTexture) {
          tex.userData = tex.userData || {};
          tex.userData.shared = true;
        }
      }
    });
  });
}

function loadCachedDoorSlimTemplate(): Promise<THREE.Group | null> {
  return loadDoorSlimTemplate();
}

// Reusable singleton WebGLRenderer + shared procedural textures across cube transitions
// Eliminates 150-1000ms WebGL context creation, shader recompilation, PMREM re-baking & canvas texture rebuilds!
let sharedWhiteCubeRenderer: THREE.WebGLRenderer | null = null;
function acquireSharedWhiteCubeRenderer(): THREE.WebGLRenderer {
  if (sharedWhiteCubeRenderer) {
    try {
      const gl = sharedWhiteCubeRenderer.getContext();
      if (gl && !gl.isContextLost()) {
        return sharedWhiteCubeRenderer;
      }
    } catch {}
    try {
      const pmremRT = (sharedWhiteCubeRenderer as THREE.WebGLRenderer & {
        __artpopGalleryV2PmremRT?: THREE.WebGLRenderTarget;
      }).__artpopGalleryV2PmremRT;
      if (pmremRT) pmremRT.dispose();
      sharedWhiteCubeRenderer.dispose();
    } catch {}
    sharedWhiteCubeRenderer = null;
  }
  sharedWhiteCubeRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  return sharedWhiteCubeRenderer;
}

const cachedGuestbookLabelTexBySpace: { srgb?: THREE.CanvasTexture; linear?: THREE.CanvasTexture } = {};
function getSharedGuestbookLabelTexture(useSrgb: boolean): THREE.CanvasTexture {
  const key = useSrgb ? 'srgb' : 'linear';
  if (cachedGuestbookLabelTexBySpace[key]) return cachedGuestbookLabelTexBySpace[key]!;
  const gbCanvas = document.createElement('canvas');
  gbCanvas.width = 256;
  gbCanvas.height = 64;
  const gbCtx = gbCanvas.getContext('2d')!;
  gbCtx.fillStyle = 'rgba(42, 34, 28, 0.86)';
  gbCtx.roundRect(8, 8, 240, 48, 20);
  gbCtx.fill();
  gbCtx.strokeStyle = '#d6c7b2';
  gbCtx.lineWidth = 3;
  gbCtx.stroke();
  gbCtx.fillStyle = '#fffdf9';
  gbCtx.font = 'bold 20px sans-serif';
  gbCtx.textAlign = 'center';
  gbCtx.textBaseline = 'middle';
  gbCtx.fillText('📖 방명록 노트 (클릭)', 128, 32);
  const tex = new THREE.CanvasTexture(gbCanvas);
  if (useSrgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { shared: true };
  cachedGuestbookLabelTexBySpace[key] = tex;
  return tex;
}

const cachedWoodFrameAssetsBySpace: {
  srgb?: {
    materials: Record<Exclude<ArtworkFrameStyle, 'none'>, THREE.MeshStandardMaterial>;
    shadowLipMat: THREE.MeshStandardMaterial;
  };
  linear?: {
    materials: Record<Exclude<ArtworkFrameStyle, 'none'>, THREE.MeshStandardMaterial>;
    shadowLipMat: THREE.MeshStandardMaterial;
  };
} = {};
function getSharedArtworkFrameAssets(useSrgb: boolean) {
  const key = useSrgb ? 'srgb' : 'linear';
  if (cachedWoodFrameAssetsBySpace[key]) return cachedWoodFrameAssetsBySpace[key]!;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#a27446';
  ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * 64;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(72, 44, 20, 0.16)' : 'rgba(218, 178, 130, 0.12)';
    ctx.fillRect(0, y, 256, 1.5);
  }
  const woodFrameTex = new THREE.CanvasTexture(cv);
  woodFrameTex.wrapS = THREE.RepeatWrapping;
  woodFrameTex.wrapT = THREE.RepeatWrapping;
  if (useSrgb) woodFrameTex.colorSpace = THREE.SRGBColorSpace;
  woodFrameTex.userData = { shared: true };
  const materials: Record<Exclude<ArtworkFrameStyle, 'none'>, THREE.MeshStandardMaterial> = {
    white: new THREE.MeshStandardMaterial({ color: 0xf6f4ef, roughness: 0.38, metalness: 0.02 }),
    wood: new THREE.MeshStandardMaterial({ map: woodFrameTex, color: 0xffffff, roughness: 0.56, metalness: 0.02 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.44, metalness: 0.08 }),
  };
  materials.white.userData.shared = true;
  materials.wood.userData.shared = true;
  materials.black.userData.shared = true;
  const shadowLipMat = new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.85 });
  shadowLipMat.userData.shared = true;
  cachedWoodFrameAssetsBySpace[key] = { materials, shadowLipMat };
  return cachedWoodFrameAssetsBySpace[key]!;
}

const cachedLatteArtTexBySpace: { srgb?: THREE.CanvasTexture; linear?: THREE.CanvasTexture } = {};
function getSharedLatteArtTexture(useSrgb: boolean): THREE.CanvasTexture {
  const key = useSrgb ? 'srgb' : 'linear';
  if (cachedLatteArtTexBySpace[key]) return cachedLatteArtTexBySpace[key]!;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const lCtx = cv.getContext('2d')!;
  lCtx.fillStyle = '#5c2d14';
  lCtx.fillRect(0, 0, 256, 256);

  const crema = lCtx.createRadialGradient(128, 128, 18, 128, 128, 118);
  crema.addColorStop(0, '#c2783a');
  crema.addColorStop(0.75, '#92400e');
  crema.addColorStop(1, '#451a03');
  lCtx.fillStyle = crema;
  lCtx.beginPath();
  lCtx.arc(128, 128, 120, 0, Math.PI * 2);
  lCtx.fill();

  lCtx.fillStyle = '#fffbeb';
  lCtx.beginPath();
  lCtx.moveTo(128, 178);
  lCtx.bezierCurveTo(64, 134, 72, 74, 112, 82);
  lCtx.bezierCurveTo(124, 85, 128, 98, 128, 102);
  lCtx.bezierCurveTo(128, 98, 132, 85, 144, 82);
  lCtx.bezierCurveTo(184, 74, 192, 134, 128, 178);
  lCtx.fill();

  const tex = new THREE.CanvasTexture(cv);
  if (useSrgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { shared: true };
  tex.needsUpdate = true;
  cachedLatteArtTexBySpace[key] = tex;
  return tex;
}

const SPONSOR_GLB_SPECS: Record<string, { url: string; targetHeight: number }> = {
  teddy: { url: '/models/TeddyBear.glb', targetHeight: 0.46 },
  monstera: { url: '/models/Monstera_Optimized.glb', targetHeight: 0.544 },
};
const cachedSponsorGlbPromises = new Map<string, Promise<THREE.Group | null>>();

// Session-cached shared primitives, baked vertex-colored prop prototypes, and LRU texture caches
// Eliminates per-prop geometry/material/canvas churn, slashes draw calls 10x~20x, and keeps cube transitions & walking 60fps
const cachedProceduralSponsorPrototypes = new Map<string, THREE.Group>();
const cachedSponsorTagMatLru = new Map<string, THREE.MeshBasicMaterial>();
const SPONSOR_TAG_LRU_MAX = 96;
const cachedSponsorPostitMatLru = new Map<string, THREE.MeshStandardMaterial>();
const SPONSOR_POSTIT_LRU_MAX = 128;
const cachedWreathBannerTexBySpace: Record<string, THREE.CanvasTexture[]> = {};

let sharedSponsorUnitPlaneGeo: THREE.PlaneGeometry | null = null;
let sharedSponsorUnitBoxGeo: THREE.BoxGeometry | null = null;
let sharedSponsorHitboxMat: THREE.MeshBasicMaterial | null = null;
let sharedSponsorPostitBoxGeo: THREE.BoxGeometry | null = null;
let sharedSponsorPostitPinGeo: THREE.SphereGeometry | null = null;
let sharedSponsorPostitPinMat: THREE.MeshStandardMaterial | null = null;

function getSharedSponsorPrimitives() {
  if (!sharedSponsorUnitPlaneGeo) {
    sharedSponsorUnitPlaneGeo = new THREE.PlaneGeometry(1, 1);
    sharedSponsorUnitPlaneGeo.userData.shared = true;
  }
  if (!sharedSponsorUnitBoxGeo) {
    sharedSponsorUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    sharedSponsorUnitBoxGeo.userData.shared = true;
  }
  if (!sharedSponsorHitboxMat) {
    sharedSponsorHitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    sharedSponsorHitboxMat.userData.shared = true;
  }
  if (!sharedSponsorPostitBoxGeo) {
    sharedSponsorPostitBoxGeo = new THREE.BoxGeometry(0.14, 0.14, 0.006);
    sharedSponsorPostitBoxGeo.userData.shared = true;
  }
  if (!sharedSponsorPostitPinGeo) {
    sharedSponsorPostitPinGeo = new THREE.SphereGeometry(0.008, 8, 8);
    sharedSponsorPostitPinGeo.userData.shared = true;
  }
  if (!sharedSponsorPostitPinMat) {
    sharedSponsorPostitPinMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });
    sharedSponsorPostitPinMat.userData.shared = true;
  }
  return {
    unitPlaneGeo: sharedSponsorUnitPlaneGeo,
    unitBoxGeo: sharedSponsorUnitBoxGeo,
    hitboxMat: sharedSponsorHitboxMat,
    postitBoxGeo: sharedSponsorPostitBoxGeo,
    postitPinGeo: sharedSponsorPostitPinGeo,
    postitPinMat: sharedSponsorPostitPinMat,
  };
}

function getSharedWreathBannerTextures(useSrgb: boolean): THREE.CanvasTexture[] {
  const key = useSrgb ? 'srgb' : 'lin';
  if (cachedWreathBannerTexBySpace[key]) return cachedWreathBannerTexBySpace[key];
  const out = ['축 전 시 성 황', '작 가 님 응 원'].map((bannerTxt, idx) => {
    const bCv = document.createElement('canvas');
    bCv.width = 96;
    bCv.height = 384;
    const bCtx = bCv.getContext('2d')!;
    bCtx.fillStyle = '#fffdf9';
    bCtx.fillRect(0, 0, 96, 384);
    bCtx.strokeStyle = '#d4af37';
    bCtx.lineWidth = 6;
    bCtx.strokeRect(4, 4, 88, 376);
    bCtx.fillStyle = idx === 0 ? '#be123c' : '#1e293b';
    bCtx.font = 'bold 30px sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bannerTxt.split(' ').forEach((ch, ci) => {
      bCtx.fillText(ch, 48, 56 + ci * 64);
    });
    const bTex = new THREE.CanvasTexture(bCv);
    if (useSrgb) bTex.colorSpace = THREE.SRGBColorSpace;
    bTex.userData = { shared: true };
    bTex.needsUpdate = true;
    return bTex;
  });
  cachedWreathBannerTexBySpace[key] = out;
  return out;
}

function mergeBakedSponsorGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; color?: THREE.Color }>,
  withVertexColor: boolean
): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  let totalVerts = 0;
  const prepared: Array<{ pos: THREE.BufferAttribute; norm: THREE.BufferAttribute; count: number; color?: THREE.Color }> = [];
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].geo;
    const posAttr = raw.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) continue;
    if (!raw.getAttribute('normal')) raw.computeVertexNormals();
    const normAttr = raw.getAttribute('normal') as THREE.BufferAttribute;
    prepared.push({ pos: posAttr, norm: normAttr, count: posAttr.count, color: parts[i].color });
    totalVerts += posAttr.count;
  }
  if (totalVerts === 0) return null;
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const colArr = withVertexColor ? new Float32Array(totalVerts * 3) : null;
  let offset = 0;
  for (let i = 0; i < prepared.length; i++) {
    const p = prepared[i];
    const c = p.color;
    const r = c ? c.r : 1;
    const g = c ? c.g : 1;
    const b = c ? c.b : 1;
    for (let v = 0; v < p.count; v++) {
      const idx = (offset + v) * 3;
      posArr[idx] = p.pos.getX(v);
      posArr[idx + 1] = p.pos.getY(v);
      posArr[idx + 2] = p.pos.getZ(v);
      normArr[idx] = p.norm.getX(v);
      normArr[idx + 1] = p.norm.getY(v);
      normArr[idx + 2] = p.norm.getZ(v);
      if (colArr) {
        colArr[idx] = r;
        colArr[idx + 1] = g;
        colArr[idx + 2] = b;
      }
    }
    offset += p.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  if (colArr) merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
}

function bakeMergedSponsorPrototype(rawGroup: THREE.Group): THREE.Group {
  rawGroup.updateMatrixWorld(true);
  const opaqueParts: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }> = [];
  const doubleSideParts: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }> = [];
  const transparentBuckets = new Map<THREE.Material, Array<{ geo: THREE.BufferGeometry }>>();
  const keepMeshes: THREE.Mesh[] = [];
  const tempGeosToDispose: THREE.BufferGeometry[] = [];
  const rawGeos = new Set<THREE.BufferGeometry>();
  const rawMats = new Set<THREE.Material>();

  rawGroup.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat) return;
    const stdMat = mat as THREE.MeshStandardMaterial;
    if (!stdMat.map && stdMat.isMeshStandardMaterial) {
      rawGeos.add(m.geometry);
      rawMats.add(mat);
      const nonIdx = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      nonIdx.applyMatrix4(m.matrixWorld);
      tempGeosToDispose.push(nonIdx);
      if (stdMat.transparent) {
        const list = transparentBuckets.get(mat) || [];
        list.push({ geo: nonIdx });
        transparentBuckets.set(mat, list);
      } else if (stdMat.side === THREE.DoubleSide) {
        doubleSideParts.push({ geo: nonIdx, color: stdMat.color.clone() });
      } else {
        opaqueParts.push({ geo: nonIdx, color: stdMat.color.clone() });
      }
    } else {
      const bakedGeo = m.geometry.clone();
      bakedGeo.applyMatrix4(m.matrixWorld);
      bakedGeo.userData.shared = true;
      mat.userData.shared = true;
      if ((mat as THREE.MeshBasicMaterial).map) {
        ((mat as THREE.MeshBasicMaterial).map as THREE.Texture).userData = { shared: true };
      }
      const keep = new THREE.Mesh(bakedGeo, mat);
      keep.castShadow = false;
      keep.receiveShadow = false;
      keepMeshes.push(keep);
      rawGeos.add(m.geometry);
    }
  });

  const baked = new THREE.Group();
  const opaqueGeo = mergeBakedSponsorGeometries(opaqueParts, true);
  if (opaqueGeo) {
    const opaqueMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.06 });
    opaqueMat.userData.shared = true;
    const mesh = new THREE.Mesh(opaqueGeo, opaqueMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    baked.add(mesh);
  }
  const doubleGeo = mergeBakedSponsorGeometries(doubleSideParts, true);
  if (doubleGeo) {
    const doubleMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    doubleMat.userData.shared = true;
    const mesh = new THREE.Mesh(doubleGeo, doubleMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    baked.add(mesh);
  }
  transparentBuckets.forEach((list, mat) => {
    const mergedT = mergeBakedSponsorGeometries(list, false);
    if (!mergedT) return;
    rawMats.delete(mat);
    mat.userData.shared = true;
    const mesh = new THREE.Mesh(mergedT, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    baked.add(mesh);
  });
  for (let i = 0; i < keepMeshes.length; i++) {
    baked.add(keepMeshes[i]);
  }
  tempGeosToDispose.forEach((g) => g.dispose());
  rawGeos.forEach((g) => {
    if (!g.userData?.shared) g.dispose();
  });
  rawMats.forEach((m) => {
    if (!m.userData?.shared) m.dispose();
  });
  return baked;
}

function getCachedSponsorTagMaterial(
  propType: string,
  senderNick: string,
  useSrgb: boolean
): THREE.MeshBasicMaterial {
  const isWreath = propType === 'wreath';
  const isMonstera = propType === 'monstera';
  const isTeddy = propType === 'teddy';
  const styleKey = isWreath ? 'wreath' : isMonstera ? 'monstera' : isTeddy ? 'teddy' : 'std';
  const cacheKey = `${useSrgb ? 'srgb' : 'lin'}|${styleKey}|${senderNick}`;
  const hit = cachedSponsorTagMatLru.get(cacheKey);
  if (hit) {
    cachedSponsorTagMatLru.delete(cacheKey);
    cachedSponsorTagMatLru.set(cacheKey, hit);
    return hit;
  }
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 220;
  pCanvas.height = 54;
  const pCtx = pCanvas.getContext('2d')!;
  pCtx.fillStyle = isWreath ? '#9f1239' : isMonstera ? '#166534' : '#7c4f24';
  pCtx.roundRect(6, 6, 208, 42, 18);
  pCtx.fill();
  pCtx.strokeStyle = isWreath ? '#fbbf24' : isMonstera ? '#86efac' : '#543110';
  pCtx.lineWidth = 3;
  pCtx.stroke();
  pCtx.fillStyle = '#fff9e6';
  pCtx.font = 'bold 20px sans-serif';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  const tagEmoji = isWreath ? '🏵️ ' : isTeddy ? '🧸 ' : isMonstera ? '🌿 ' : '💝 ';
  pCtx.fillText(tagEmoji + senderNick + ' 님', 110, 27);

  const pTex = new THREE.CanvasTexture(pCanvas);
  if (useSrgb) pTex.colorSpace = THREE.SRGBColorSpace;
  pTex.userData = { shared: true };
  pTex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: pTex, transparent: true, side: THREE.DoubleSide });
  mat.userData.shared = true;
  cachedSponsorTagMatLru.set(cacheKey, mat);
  if (cachedSponsorTagMatLru.size > SPONSOR_TAG_LRU_MAX) {
    const oldestKey = cachedSponsorTagMatLru.keys().next().value;
    if (oldestKey) {
      const oldestMat = cachedSponsorTagMatLru.get(oldestKey);
      cachedSponsorTagMatLru.delete(oldestKey);
      if (oldestMat) {
        if (oldestMat.map) {
          oldestMat.map.userData.shared = false;
          oldestMat.map.dispose();
        }
        oldestMat.userData.shared = false;
        oldestMat.dispose();
      }
    }
  }
  return mat;
}

function getCachedSponsorPostitMaterial(
  noteBg: string,
  senderNick: string,
  noteText: string,
  useSrgb: boolean
): THREE.MeshStandardMaterial {
  const cleanMsg = (noteText || '응원해요! 💛').replace(/\s+/g, ' ').trim();
  const cacheKey = `${useSrgb ? 'srgb' : 'lin'}|${noteBg}|${senderNick}|${cleanMsg}`;
  const hit = cachedSponsorPostitMatLru.get(cacheKey);
  if (hit) {
    cachedSponsorPostitMatLru.delete(cacheKey);
    cachedSponsorPostitMatLru.set(cacheKey, hit);
    return hit;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = noteBg;
  ctx.fillRect(0, 0, 192, 192);
  const grad = ctx.createLinearGradient(0, 142, 0, 192);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 142, 192, 50);

  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 188, 188);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(0, 0, 192, 36);

  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const safeNick = senderNick.length > 10 ? senderNick.slice(0, 10) + '..' : senderNick;
  ctx.fillText(`📌 ${safeNick}`, 96, 21);

  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 16px sans-serif';
  const lines: string[] = [];
  let line = '';
  for (const ch of cleanMsg) {
    if (ctx.measureText(line + ch).width > 160) {
      lines.push(line);
      line = ch;
      if (lines.length >= 4) break;
    } else {
      line += ch;
    }
  }
  if (line && lines.length < 4) lines.push(line);
  if (lines.length === 0) lines.push('응원합니다!');
  lines.forEach((ln, li) => {
    ctx.fillText(ln, 96, 68 + li * 26);
  });

  const noteTex = new THREE.CanvasTexture(canvas);
  if (useSrgb) noteTex.colorSpace = THREE.SRGBColorSpace;
  noteTex.userData = { shared: true };
  noteTex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.72 });
  mat.userData.shared = true;
  cachedSponsorPostitMatLru.set(cacheKey, mat);
  if (cachedSponsorPostitMatLru.size > SPONSOR_POSTIT_LRU_MAX) {
    const oldestKey = cachedSponsorPostitMatLru.keys().next().value;
    if (oldestKey) {
      const oldestMat = cachedSponsorPostitMatLru.get(oldestKey);
      cachedSponsorPostitMatLru.delete(oldestKey);
      if (oldestMat) {
        if (oldestMat.map) {
          oldestMat.map.userData.shared = false;
          oldestMat.map.dispose();
        }
        oldestMat.userData.shared = false;
        oldestMat.dispose();
      }
    }
  }
  return mat;
}

function dequantizeAttributeToFloat32(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
): THREE.BufferAttribute | null {
  if (!attr) return null;
  const isInterleaved = (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
  const isNonFloat32 = !(attr.array instanceof Float32Array);
  if (!isInterleaved && !isNonFloat32) return null;
  const itemSize = attr.itemSize;
  const count = attr.count;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    const base = i * itemSize;
    if (itemSize >= 1) out[base] = attr.getX(i);
    if (itemSize >= 2) out[base + 1] = attr.getY(i);
    if (itemSize >= 3) out[base + 2] = attr.getZ(i);
    if (itemSize >= 4) out[base + 3] = attr.getW(i);
  }
  return new THREE.BufferAttribute(out, itemSize, false);
}

function normalizeSponsorGlbForMobile(rawRoot: THREE.Object3D): void {
  const visitedGeo = new Set<THREE.BufferGeometry>();
  rawRoot.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh) return;
    // 1) Dequantize KHR_mesh_quantization (INT16/INT8 interleaved attributes in TeddyBear.glb) to flat Float32Array
    //    so Apple Metal / mobile ANGLE / Adreno / Mali drivers never drop unaligned vertex attributes
    if (m.geometry && !visitedGeo.has(m.geometry)) {
      visitedGeo.add(m.geometry);
      const geo = m.geometry;
      let changed = false;
      const posF32 = dequantizeAttributeToFloat32(geo.getAttribute('position') as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined);
      if (posF32) {
        geo.setAttribute('position', posF32);
        changed = true;
      }
      const normF32 = dequantizeAttributeToFloat32(geo.getAttribute('normal') as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined);
      if (normF32) {
        geo.setAttribute('normal', normF32);
        changed = true;
      }
      if (changed) {
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }
    }

    // 2) Downgrade MeshPhysicalMaterial (KHR_materials_specular in Monstera_Optimized.glb) to lightweight MeshStandardMaterial
    //    so mobile GPUs with 4 RectAreaLights + 4 SpotLights + PMREM never exceed fragment shader uniform limits
    const convertMat = (mat: THREE.Material): THREE.Material => {
      if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        const phys = mat as THREE.MeshPhysicalMaterial;
        const std = new THREE.MeshStandardMaterial({
          name: phys.name,
          color: phys.color ? phys.color.clone() : new THREE.Color(0xffffff),
          vertexColors: Boolean(phys.vertexColors),
          roughness: typeof phys.roughness === 'number' ? phys.roughness : 0.82,
          metalness: typeof phys.metalness === 'number' ? phys.metalness : 0.0,
          map: phys.map || null,
          transparent: Boolean(phys.transparent),
          opacity: typeof phys.opacity === 'number' ? phys.opacity : 1,
          side: phys.side,
        });
        phys.dispose();
        return std;
      }
      return mat;
    };
    if (Array.isArray(m.material)) {
      m.material = m.material.map(convertMat);
    } else if (m.material) {
      m.material = convertMat(m.material);
    }

    // 3) Prevent false frustum culling on portrait mobile FOV
    m.frustumCulled = false;
  });
}

function loadCachedSponsorGlbTemplate(propType: string): Promise<THREE.Group | null> {
  const spec = SPONSOR_GLB_SPECS[propType];
  if (!spec) return Promise.resolve(null);
  const existing = cachedSponsorGlbPromises.get(propType);
  if (existing) return existing;

  const finalizeLoadedScene = (rawRoot: THREE.Group): THREE.Group => {
    normalizeSponsorGlbForMobile(rawRoot);
    rawRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawRoot);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const rawScale = size.y > 0.0001 ? spec.targetHeight / size.y : 1;
    const scale = Number.isFinite(rawScale) && rawScale > 0 && rawScale < 100 ? rawScale : 1;

    const wrapper = new THREE.Group();
    rawRoot.scale.multiplyScalar(scale);
    rawRoot.position.set(
      rawRoot.position.x * scale - center.x * scale,
      rawRoot.position.y * scale - box.min.y * scale,
      rawRoot.position.z * scale - center.z * scale
    );
    rawRoot.traverse((child) => {
      const m = child as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      m.frustumCulled = false;
    });
    markGlbTemplateShared(rawRoot);
    wrapper.add(rawRoot);
    return wrapper;
  };

  const attemptLoad = (useJsDracoFallback: boolean): Promise<THREE.Group | null> =>
    new Promise<THREE.Group | null>((resolve) => {
      let settled = false;
      const finish = (res: THREE.Group | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(res);
      };
      // Safety timeout so restricted mobile WebViews where WASM Worker hangs never leave items invisible
      const timeoutId = window.setTimeout(() => finish(null), 7000);
      const loader = new GLTFLoader();
      loader.setDRACOLoader(useJsDracoFallback ? getSharedGalleryJsDracoLoader() : getSharedGalleryDracoLoader());
      loader.load(
        spec.url,
        (gltf) => {
          try {
            finish(finalizeLoadedScene(gltf.scene));
          } catch {
            finish(null);
          }
        },
        undefined,
        () => finish(null)
      );
    });

  const promise = attemptLoad(false).then((firstRes) => {
    if (firstRes) return firstRes;
    // Retry once with pure-JS Draco decoder (handles iOS Lockdown Mode / mobile in-app WebView WASM failures)
    return attemptLoad(true).then((secondRes) => {
      if (!secondRes) {
        cachedSponsorGlbPromises.delete(propType);
      }
      return secondRes;
    });
  });
  cachedSponsorGlbPromises.set(propType, promise);
  return promise;
}

const normalizeMoveKey = (e: KeyboardEvent): string => {
  switch (e.code) {
    case 'KeyW':
      return 'w';
    case 'KeyA':
      return 'a';
    case 'KeyS':
      return 's';
    case 'KeyD':
      return 'd';
    case 'ArrowUp':
      return 'arrowup';
    case 'ArrowDown':
      return 'arrowdown';
    case 'ArrowLeft':
      return 'arrowleft';
    case 'ArrowRight':
      return 'arrowright';
    default:
      return e.key.toLowerCase();
  }
};

export const WhiteCube3D: React.FC<WhiteCube3DProps> = React.memo(({
  artist,
  onSelectArtwork,
  sponsorships,
  onSelectSponsorProp,
  onRealtimeSponsorReceived,
  onRealtimeSponsorDeleted,
  onRealtimeArtworkChanged,
  onOpenGuestbook,
  onExitGallery,
  onOpenStatement,
  chatMessage,
  isDecorPlacementMode = false,
  selectedDecorItemId = null,
  onSelectDecorItem,
  onMoveDecorItem,
  artworkPlacementDraft = null,
  artworkPlacementValid = true,
  onMoveArtworkPlacement,
  artworkCameraFocusSeq = 0,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const { user, isGuest, playSfx } = useUser();

  const isPlaza = Boolean(artist.isPlaza);
  const isCafeCube = Boolean(artist.isCafe);
  const GW = isPlaza ? 14.0 : 6.0;
  const GD = isPlaza ? 14.0 : 6.0;
  const GH = isPlaza ? 6.2 : isCafeCube ? 3.2 : 3.0;

  const [webglRestoreSeq, setWebglRestoreSeq] = useState(0);
  const callbacksRef = useRef({
    onSelectArtwork,
    onSelectSponsorProp,
    onRealtimeSponsorReceived,
    onRealtimeSponsorDeleted,
    onRealtimeArtworkChanged,
    onOpenGuestbook,
    onExitGallery,
    onOpenStatement,
    onSelectDecorItem,
    onMoveDecorItem,
    onMoveArtworkPlacement,
    playSfx,
  });
  useEffect(() => {
    callbacksRef.current = {
      onSelectArtwork,
      onSelectSponsorProp,
      onRealtimeSponsorReceived,
      onRealtimeSponsorDeleted,
      onRealtimeArtworkChanged,
      onOpenGuestbook,
      onExitGallery,
      onOpenStatement,
      onSelectDecorItem,
      onMoveDecorItem,
      onMoveArtworkPlacement,
      playSfx,
    };
  }, [
    onSelectArtwork,
    onSelectSponsorProp,
    onRealtimeSponsorReceived,
    onRealtimeSponsorDeleted,
    onRealtimeArtworkChanged,
    onOpenGuestbook,
    onExitGallery,
    onOpenStatement,
    onSelectDecorItem,
    onMoveDecorItem,
    onMoveArtworkPlacement,
    playSfx,
  ]);

  const placementModeRef = useRef({
    active: Boolean(isDecorPlacementMode),
    selectedId: selectedDecorItemId || null,
  });
  placementModeRef.current = {
    active: Boolean(isDecorPlacementMode),
    selectedId: selectedDecorItemId || null,
  };
  const artworkPlacementRef = useRef<{
    draft: ArtworkPlacementDraft | null;
    valid: boolean;
  }>({
    draft: artworkPlacementDraft || null,
    valid: artworkPlacementValid !== false,
  });
  artworkPlacementRef.current = {
    draft: artworkPlacementDraft || null,
    valid: artworkPlacementValid !== false,
  };
  const applyDecorPlacementsRef = useRef<((decor?: Partial<CubeDecorConfig> | null) => void) | null>(null);
  const syncPlacementVisualsRef = useRef<(() => void) | null>(null);
  const syncArtworkPlacementPreviewRef = useRef<(() => void) | null>(null);
  const redrawWallPosterRef = useRef<((curArt: Artist) => void) | null>(null);

  const clickableObjectsRef = useRef<{ mesh: THREE.Mesh; type: 'artwork' | 'prop' | 'guestbook' | 'door' | 'poster' | 'character'; data: any }[]>([]);
  const isMouseDownRef = useRef(false);
  const prevMousePosRef = useRef({ x: 0, y: 0 });
  const cameraOrbitRef = useRef(
    artist.isPlaza ? { yaw: 0, pitch: 0.24, distance: 5.4 } : { yaw: 0, pitch: 0.14, distance: 3.9 }
  );
  const charPosRef = useRef(
    artist.isPlaza ? { x: 0.8, z: 3.6, angle: Math.PI } : { x: 0, z: 0.90, angle: Math.PI }
  );
  const keysPressedRef = useRef<Set<string>>(new Set());
  const joystickVectorRef = useRef<JoystickVector>({ x: 0, y: 0 });
  const triggerJumpRef = useRef<(() => void) | null>(null);
  const handleMobileJump = useCallback(() => {
    triggerJumpRef.current?.();
  }, []);
  const showSpeechBubbleRef = useRef<((text: string) => void) | null>(null);
  const broadcastChatRef = useRef<((text: string) => void) | null>(null);
  const selfTagUpdaterRef = useRef<((nextNickname: string) => void) | null>(null);
  const selfRigUpdaterRef = useRef<((nextUser: typeof user) => void) | null>(null);
  const realtimeSyncRef = useRef<RealtimePositionController | null>(null);
  const selfProfileTargetRef = useRef<CharacterProfileTarget | null>(null);
  const peerSessionIdRef = useRef<string>(`peer-${Math.random().toString(36).slice(2, 10)}`);
  const lastRoomIdRef = useRef<string>('');
  const latestArtistRef = useRef(artist);
  latestArtistRef.current = artist;
  const latestSponsorshipsRef = useRef(sponsorships);
  latestSponsorshipsRef.current = sponsorships;
  const rebuildDynamicContentRef = useRef<
    ((curArtist: Artist, curSponsorships: any[], artKey: string, sponsorKey: string) => void) | null
  >(null);
  const applyWallAndFloorRef = useRef<((wallpaperId: string, floorId: string) => void) | null>(null);

  // Always normalize cubeDecor so undefined (pre-hydration) and default cubeDecor (post-hydration) produce the EXACT same key
  // -> eliminates the 200-400ms double full 3D rebuild on every default cube entry!
  const normalizedDecorForKeys = useMemo(
    () => normalizeCubeDecor(artist.cubeDecor),
    [artist.cubeDecor]
  );

  // Split wallpaper & floor into their own in-place updater so changing wallpaper/floor NEVER tears down WebGL or unmounts artworks!
  const activeWallpaperIdForKey = normalizedDecorForKeys.wallpaper || DEFAULT_CUBE_DECOR.wallpaper;
  const activeFloorIdForKey = normalizedDecorForKeys.floor || DEFAULT_CUBE_DECOR.floor;
  const wallFloorVisualKey = `${activeWallpaperIdForKey}|${activeFloorIdForKey}`;
  const latestWallFloorRef = useRef({ wallpaper: activeWallpaperIdForKey, floor: activeFloorIdForKey });
  latestWallFloorRef.current = { wallpaper: activeWallpaperIdForKey, floor: activeFloorIdForKey };

  // Split base room key from wallpaper/floor, artworks/sponsorships, poster/profile text, AND decor placements
  const isCustomCubeForKey = !artist.isPlaza && !artist.isCafe;
  const roomBaseVisualKey = useMemo(
    () =>
      JSON.stringify({
        id: artist.id,
        // V2 custom cubes only use themeColor on the East wall poster (updated incrementally via wallPosterVisualKey)
        themeColor: isCustomCubeForKey ? '' : (artist.themeColor || ''),
        isUserRoom: Boolean(artist.isUserRoom),
        isCafe: Boolean(artist.isCafe),
        isPlaza: Boolean(artist.isPlaza),
        cubeDecorBase: isCustomCubeForKey
          ? {
              lighting: normalizedDecorForKeys.lighting,
              interior: normalizedDecorForKeys.interior,
              props: normalizedDecorForKeys.props,
            }
          : null,
      }),
    [
      artist.id,
      isCustomCubeForKey,
      isCustomCubeForKey ? '' : artist.themeColor,
      artist.isUserRoom,
      artist.isCafe,
      artist.isPlaza,
      normalizedDecorForKeys.lighting,
      normalizedDecorForKeys.interior.join(','),
      normalizedDecorForKeys.props.join(','),
    ]
  );
  const decorPlacementsVisualKey = useMemo(
    () => JSON.stringify(normalizedDecorForKeys?.placements || null),
    [normalizedDecorForKeys?.placements]
  );
  const artworksVisualKey = useMemo(
    () =>
      JSON.stringify({
        artistLabel: artist.nickname || artist.name || '',
        artistField: artist.artistField || '',
        artworks: (artist.artworks || []).map((aw) => ({
          id: aw.id,
          title: aw.title,
          medium: aw.medium,
          imageUrl: aw.imageUrl,
          musicUrl: aw.musicUrl || '',
          musicPlatform: aw.musicPlatform || '',
          isMusicArtwork: Boolean(aw.isMusicArtwork),
          wall: aw.wall,
          wallPosition: aw.wallPosition,
          wallY: typeof aw.wallY === 'number' && Number.isFinite(aw.wallY) ? Number(aw.wallY.toFixed(3)) : null,
          widthMeter: aw.widthMeter,
          heightMeter: aw.heightMeter,
          frameStyle: aw.frameStyle || 'none',
        })),
      }),
    [artist.nickname, artist.name, artist.artistField, artist.artworks]
  );
  const wallPosterVisualKey = `${artist.nickname || artist.name}|${artist.buildingName || ''}|${artist.bio || ''}|${artist.statement || ''}|${artist.themeColor || ''}|${(artist.artworks || []).length}`;
  const [sponsorExpiryTick, setSponsorExpiryTick] = useState(0);

  useEffect(() => {
    const delay = getNextSponsorExpiryDelayMs(sponsorships || []);
    if (delay === null) return;
    const timer = setTimeout(() => {
      setSponsorExpiryTick((t) => t + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [sponsorships, sponsorExpiryTick]);

  const sponsorshipsVisualKey = useMemo(() => {
    const nowMs = Date.now();
    return (sponsorships || [])
      .filter((sp: any) => isSponsorItemActiveOnScene(sp, nowMs))
      .map(
        (sp: any) =>
          `${sp.id}:${String(sp.itemType || sp.type || 'bouquet').trim().toLowerCase()}:${sp.senderNickname || sp.sender || ''}:${sp.wall || ''}:${sp.wallPos ?? 0}`
      )
      .join('|');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sponsorships, sponsorExpiryTick]);
  const dynamicContentKey = `${artworksVisualKey}::${sponsorshipsVisualKey}`;
  const latestArtworksKeyRef = useRef(artworksVisualKey);
  latestArtworksKeyRef.current = artworksVisualKey;
  const latestSponsorsKeyRef = useRef(sponsorshipsVisualKey);
  latestSponsorsKeyRef.current = sponsorshipsVisualKey;
  const latestUserRef = useRef(user);
  latestUserRef.current = user;
  // Exclude characterCustom/wardrobe from main cube WebGL key so equipping/buying wardrobe NEVER tears down the cube!
  const userVisualKey = useMemo(
    () =>
      user
        ? `${user.id}:${user.isArtist ? 1 : 0}:${user.artistId || ''}`
        : isGuest
        ? 'guest'
        : 'logged_out',
    [user?.id, user?.isArtist, user?.artistId, isGuest]
  );
  const selfAvatarVisualKey = useMemo(() => {
    const cc = user?.characterCustom;
    if (!user || !cc) return '';
    return `${cc.gender}|${cc.hairStyle || ''}|${cc.skinColor}|${cc.eyeShape}|${serializeWardrobeVisualKey(cc.wardrobe)}`;
  }, [user?.id, user?.characterCustom]);

  useEffect(() => {
    if (chatMessage?.text) {
      showSpeechBubbleRef.current?.(chatMessage.text);
      broadcastChatRef.current?.(chatMessage.text);
    }
  }, [chatMessage]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    if (!user && !isGuest) {
      clickableObjectsRef.current = [];
      container.innerHTML = '';
      return;
    }

    const initW = container.clientWidth || window.innerWidth || 1200;
    const initH = container.clientHeight || (window.innerHeight - 64) || 800;
    const initAspect = initW / Math.max(1, initH);
    const isMobileInit = initW <= 900 || initAspect < 0.95;

    if (lastRoomIdRef.current !== artist.id) {
      lastRoomIdRef.current = artist.id;
      cameraOrbitRef.current = artist.isPlaza
        ? isMobileInit
          ? { yaw: 0, pitch: 0.34, distance: 6.6 }
          : { yaw: 0, pitch: 0.24, distance: 5.4 }
        : isMobileInit
        ? { yaw: 0, pitch: 0.18, distance: 4.3 }
        : { yaw: 0, pitch: 0.14, distance: 3.9 };
      charPosRef.current = artist.isPlaza
        ? { x: 0.8, z: 3.6, angle: Math.PI }
        : { x: 0, z: 0.90, angle: Math.PI };
    }

    const isUserRoom = Boolean(artist.isUserRoom);
    const isCafe = Boolean(artist.isCafe);
    const isCustomCube = !isPlaza && !isCafe;
    // V2 Gallery Interior (artist galleries & user cubes) uses Three.js r169 standard ColorManagement + SRGB + ACESFilmic + PMREM.
    // Plaza & Cafe keep their existing calibrated linear-passthrough lighting pipeline untouched.
    THREE.ColorManagement.enabled = isCustomCube;

    const activeDecor = isCustomCube ? normalizeCubeDecor(artist.cubeDecor) : null;
    const decorObstacles: DecorCollisionRect[] = [];

    // 1. Scene
    const scene = new THREE.Scene();
    let isSceneDisposed = false;
    scene.background = new THREE.Color(isPlaza ? 0xcbd5e1 : isCafe ? 0xf5ead8 : 0xf2eee8);

    // 2. Camera (Cube entry: wider zoomed-out FOV & elevated back-wall overview + portrait mobile zoom-out compensation)
    const computeCameraFov = (dist: number, curAspect: number) => {
      const portraitBoost = curAspect < 1 ? Math.min(14, (1 - curAspect) * 26) : 0;
      return isPlaza
        ? Math.max(32, Math.min(84, 54 + (dist - 3.0) * 6 + portraitBoost))
        : Math.max(36, Math.min(90, 56 + (dist - 2.6) * 12 + portraitBoost));
    };
    const aspect = initAspect;
    const camera = new THREE.PerspectiveCamera(
      computeCameraFov(cameraOrbitRef.current.distance, aspect),
      aspect,
      0.1,
      isPlaza ? 90 : 30
    );

    // 3. Renderer (reuse warm singleton WebGLRenderer + cached PMREM across cube hops!)
    const renderer = acquireSharedWhiteCubeRenderer();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileInit ? 1.25 : 1.5));
    renderer.setSize(initW, initH);
    const onWebglContextLost = (ev: Event) => {
      ev.preventDefault();
      if (sharedWhiteCubeRenderer === renderer) {
        sharedWhiteCubeRenderer = null;
      }
    };
    const onWebglContextRestored = () => {
      if (!isSceneDisposed) {
        setWebglRestoreSeq((s) => s + 1);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', onWebglContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onWebglContextRestored, false);
    if (renderer.domElement.parentNode !== container) {
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
    }

    const markShadowDirty = () => {
      if (renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = true;
      }
    };

    // 4. Lighting (V2 Runtime Lighting + PMREM for Artist/User Cubes; legacy calibrated lighting for Plaza/Cafe)
    let lightingV2Handle: GalleryLightingV2Handle | null = null;
    if (isCustomCube) {
      lightingV2Handle = configureGalleryLightingV2(renderer, scene, {
        mobile: isMobileInit,
        ...getGalleryLightingV2Overrides(activeDecor?.lighting),
      });
    } else {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

      const ambientLight = new THREE.AmbientLight(
        isPlaza ? 0xf1f5f9 : 0xfff3e0,
        (isPlaza ? 0.68 : 0.80) * Math.PI
      );
      scene.add(ambientLight);

      const ceilingLight = new THREE.HemisphereLight(
        isPlaza ? 0xe2e8f0 : 0xfff7e6,
        isPlaza ? 0x94a3b8 : 0xc2956e,
        (isPlaza ? 0.30 : 0.42) * Math.PI
      );
      ceilingLight.position.set(0, isPlaza ? 12 : GH, 0);
      scene.add(ceilingLight);

      const sunDirLight = new THREE.DirectionalLight(
        isPlaza ? 0xf8fafc : 0xfff5e4,
        (isPlaza ? 0.52 : 0.46) * Math.PI
      );
      sunDirLight.position.set(-3.8, isPlaza ? 16 : 6.5, 4.8);
      sunDirLight.castShadow = true;
      sunDirLight.shadow.mapSize.width = 1024;
      sunDirLight.shadow.mapSize.height = 1024;
      sunDirLight.shadow.bias = -0.0003;
      sunDirLight.shadow.normalBias = 0.015;
      sunDirLight.shadow.camera.near = 0.5;
      sunDirLight.shadow.camera.far = isPlaza ? 42 : 20;
      const shHalf = isPlaza ? 9.5 : 4.5;
      sunDirLight.shadow.camera.left = -shHalf;
      sunDirLight.shadow.camera.right = shHalf;
      sunDirLight.shadow.camera.top = shHalf;
      sunDirLight.shadow.camera.bottom = -shHalf;
      scene.add(sunDirLight);

      if (isCafe) {
        [
          [-0.85, GH - 0.55, -2.0],
          [-1.85, GH - 0.55, 0.95],
          [1.85, GH - 0.55, 0.85],
        ].forEach(([lx, ly, lz]) => {
          const cafeLight = new THREE.PointLight(0xffd28a, 0.65 * Math.PI, 6.8, 1);
          cafeLight.position.set(lx, ly, lz);
          scene.add(cafeLight);
        });
      }
    }

    // 5. ARCHITECTURE (ARTPOP_Gallery_Interior_V2.glb for Artist & User Cubes; procedural shell for Plaza/Cafe)
    let floorMat: THREE.MeshStandardMaterial;
    if (isCustomCube) {
      floorMat = new THREE.MeshStandardMaterial({
        color: 0xa8a49e,
        roughness: 0.35,
        metalness: 0.02,
      });
    } else {
      const floorCanvas = document.createElement('canvas');
      floorCanvas.width = 512; floorCanvas.height = 512;
      const fCtx = floorCanvas.getContext('2d')!;
      if (isPlaza) {
        fCtx.fillStyle = '#c4c9d1';
        fCtx.fillRect(0, 0, 512, 512);
      } else {
        fCtx.fillStyle = '#b57c4a';
        fCtx.fillRect(0, 0, 512, 512);
        for (let py = 0; py < 512; py += 64) {
          const row = py / 64;
          for (let px = 0; px < 512; px += 128) {
            const offsetX = row % 2 === 0 ? 0 : 64;
            const xPos = (px + offsetX) % 512;
            fCtx.fillStyle = (row + px / 128) % 2 === 0 ? '#b57c4a' : '#a36c3d';
            fCtx.fillRect(xPos, py, 126, 62);
            fCtx.strokeStyle = '#784b25';
            fCtx.lineWidth = 2;
            fCtx.strokeRect(xPos, py, 126, 62);
          }
        }
      }

      const floorTexture = new THREE.CanvasTexture(floorCanvas);
      floorTexture.wrapS = THREE.RepeatWrapping;
      floorTexture.wrapT = THREE.RepeatWrapping;
      floorTexture.repeat.set(isPlaza ? 6 : 4, isPlaza ? 6 : 4);

      floorMat = new THREE.MeshStandardMaterial({
        map: floorTexture,
        roughness: isPlaza ? 0.75 : 0.48,
        metalness: 0.04,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const edgeT = 0.0035;
    let addBoundaryLine: ((w: number, h: number, d: number, x: number, y: number, z: number) => void) | null = null;
    if (isPlaza || isCafe) {
      const edgeLineMat = new THREE.MeshBasicMaterial({
        color: isPlaza ? 0x94a3b8 : 0x5c3718,
      });
      addBoundaryLine = (w: number, h: number, d: number, x: number, y: number, z: number) => {
        const lineMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), edgeLineMat);
        lineMesh.position.set(x, y, z);
        scene.add(lineMesh);
      };
      addBoundaryLine(GW, edgeT, edgeT, 0, edgeT / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(GW, edgeT, edgeT, 0, edgeT / 2, GD / 2 - edgeT / 2);
      // Split East floor edge line around the exit doorway (doorZ = -1.85, opening [-2.41, -1.29]) so zero skirting/trim crosses the door
      const doorOpenMinZ = -2.41;
      const doorOpenMaxZ = -1.29;
      const eastSeg1Len = doorOpenMinZ - -GD / 2;
      if (eastSeg1Len > 0.02) {
        addBoundaryLine(edgeT, edgeT, eastSeg1Len, GW / 2 - edgeT / 2, edgeT / 2, -GD / 2 + eastSeg1Len / 2);
      }
      const eastSeg2Len = GD / 2 - doorOpenMaxZ;
      if (eastSeg2Len > 0.02) {
        addBoundaryLine(edgeT, edgeT, eastSeg2Len, GW / 2 - edgeT / 2, edgeT / 2, doorOpenMaxZ + eastSeg2Len / 2);
      }
      addBoundaryLine(edgeT, edgeT, GD, -GW / 2 + edgeT / 2, edgeT / 2, 0);
      addBoundaryLine(GW, edgeT, edgeT, 0, GH - edgeT / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(GW, edgeT, edgeT, 0, GH - edgeT / 2, GD / 2 - edgeT / 2);
      addBoundaryLine(edgeT, edgeT, GD, GW / 2 - edgeT / 2, GH - edgeT / 2, 0);
      addBoundaryLine(edgeT, edgeT, GD, -GW / 2 + edgeT / 2, GH - edgeT / 2, 0);
      addBoundaryLine(edgeT, GH, edgeT, -GW / 2 + edgeT / 2, GH / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, GW / 2 - edgeT / 2, GH / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, -GW / 2 + edgeT / 2, GH / 2, GD / 2 - edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, GW / 2 - edgeT / 2, GH / 2, GD / 2 - edgeT / 2);
    }

    const wallMat = new THREE.MeshStandardMaterial({
      color: isPlaza ? 0xcdd2d9 : isCustomCube ? 0xf2eee8 : 0xf5ede0,
      roughness: 0.90,
      metalness: 0.0,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const wallN = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), wallMat);
    wallN.position.set(0, GH / 2, -GD / 2);
    wallN.receiveShadow = true;
    wallN.userData.wallId = 'north';
    scene.add(wallN);

    const wallS = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), wallMat);
    wallS.rotation.y = Math.PI;
    wallS.position.set(0, GH / 2, GD / 2);
    wallS.receiveShadow = true;
    wallS.userData.wallId = 'south';
    scene.add(wallS);

    const wallE = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), wallMat);
    wallE.rotation.y = -Math.PI / 2;
    wallE.position.set(GW / 2, GH / 2, 0);
    wallE.receiveShadow = true;
    wallE.userData.wallId = 'east';
    scene.add(wallE);

    const wallW = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), wallMat);
    wallW.rotation.y = Math.PI / 2;
    wallW.position.set(-GW / 2, GH / 2, 0);
    wallW.receiveShadow = true;
    wallW.userData.wallId = 'west';
    scene.add(wallW);

    const roomWallMeshes: THREE.Mesh[] = [wallN, wallS, wallE, wallW];

    const ceilMat = new THREE.MeshStandardMaterial({
      color: isPlaza ? 0xc4cad2 : isCustomCube ? 0xfaf8f5 : 0xfbf7f0,
      roughness: 0.92,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = GH;
    scene.add(ceiling);

    let interiorV2Group: THREE.Group | null = null;
    let v2LoadFailed = false;
    const invisibleWallProxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const defaultV2Materials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    let defaultV2WallMat: THREE.Material | THREE.Material[] | null = null;
    let activeCustomWallSpec: ReturnType<typeof createCubeWallMaterials> | null = null;
    let activeCustomFloorMat: THREE.MeshStandardMaterial | null = null;
    let appliedWallpaperId: string | null = null;
    let appliedFloorId: string | null = null;
    let activeWainscotingGroup: THREE.Group | null = null;
    let wainscotingLoadGen = 0;

    const disposeCustomWallMaterials = () => {
      if (activeCustomWallSpec) {
        if (activeCustomWallSpec.wallMat.map && !activeCustomWallSpec.wallMat.map.userData?.shared) {
          activeCustomWallSpec.wallMat.map.dispose();
        }
        activeCustomWallSpec.wallMat.dispose();
        if (activeCustomWallSpec.ceilMat.map && !activeCustomWallSpec.ceilMat.map.userData?.shared) {
          activeCustomWallSpec.ceilMat.map.dispose();
        }
        activeCustomWallSpec.ceilMat.dispose();
        activeCustomWallSpec = null;
      }
    };

    const disposeCustomFloorMaterial = () => {
      if (activeCustomFloorMat) {
        if (activeCustomFloorMat.map && !activeCustomFloorMat.map.userData?.shared) {
          activeCustomFloorMat.map.dispose();
        }
        activeCustomFloorMat.dispose();
        activeCustomFloorMat = null;
      }
    };

    const disposeCustomWallAndFloorMaterials = () => {
      disposeCustomWallMaterials();
      disposeCustomFloorMaterial();
      invisibleWallProxyMat.dispose();
    };

    // Completely decouple Wall+Ceiling updates from Floor updates so changing floor NEVER
    // touches, resets, reloads, or flickers Wall_* meshes!
    const applyWallAndFloorInPlace = (nextWallpaperId: string, nextFloorId: string, forceApply = false) => {
      if (isSceneDisposed || !isCustomCube) return;
      // Wait until V2 interior finishes mounting (or fails to fallback shell) to avoid duplicate throwaway textures
      if (!interiorV2Group && !v2LoadFailed) return;
      const wallpaperChanged = forceApply || nextWallpaperId !== appliedWallpaperId;
      const floorChanged = forceApply || nextFloorId !== appliedFloorId;

      if (wallpaperChanged) {
        const useCustomWall = Boolean(nextWallpaperId && nextWallpaperId !== DEFAULT_CUBE_DECOR.wallpaper);
        const nextWallSpec = useCustomWall ? createCubeWallMaterials(nextWallpaperId) : null;
        if (nextWallSpec) {
          nextWallSpec.wallMat.emissiveIntensity = 0;
          nextWallSpec.ceilMat.emissiveIntensity = 0;
          if (nextWallSpec.wallMat.map && nextWallSpec.wallMat.map.colorSpace !== THREE.SRGBColorSpace) {
            nextWallSpec.wallMat.map.colorSpace = THREE.SRGBColorSpace;
            nextWallSpec.wallMat.map.needsUpdate = true;
          }
          if (nextWallSpec.ceilMat.map && nextWallSpec.ceilMat.map.colorSpace !== THREE.SRGBColorSpace) {
            nextWallSpec.ceilMat.map.colorSpace = THREE.SRGBColorSpace;
            nextWallSpec.ceilMat.map.needsUpdate = true;
          }
        }

        scene.background = new THREE.Color(nextWallSpec ? nextWallSpec.bgColor : 0xf2eee8);

        if (interiorV2Group) {
          interiorV2Group.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const nm = mesh.name || '';
            if (/^Wall_(North|South|East|West)$/i.test(nm)) {
              mesh.material = nextWallSpec
                ? nextWallSpec.wallMat
                : (defaultV2WallMat || defaultV2Materials.get(mesh) || mesh.material);
              const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
              for (let i = 0; i < mats.length; i++) mats[i].needsUpdate = true;
            } else if (/^Ceiling_Surface$/i.test(nm)) {
              mesh.material = nextWallSpec ? nextWallSpec.ceilMat : (defaultV2Materials.get(mesh) || mesh.material);
              const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
              for (let i = 0; i < mats.length; i++) mats[i].needsUpdate = true;
            }
          });
        } else if (v2LoadFailed) {
          roomWallMeshes.forEach((w) => {
            w.material = nextWallSpec ? nextWallSpec.wallMat : wallMat;
          });
          ceiling.material = nextWallSpec ? nextWallSpec.ceilMat : ceilMat;
        }

        disposeCustomWallMaterials();
        activeCustomWallSpec = nextWallSpec;
        appliedWallpaperId = nextWallpaperId;

        // Sync 3D 화이트 웨인스코팅 몰딩 GLB in-place without disturbing walls or artworks
        const myWainGen = ++wainscotingLoadGen;
        if (nextWallpaperId === 'wall_wainscoting_white') {
          if (!activeWainscotingGroup) {
            loadWhiteWainscotingWallTemplate()
              .then((template) => {
                if (isSceneDisposed || myWainGen !== wainscotingLoadGen) return;
                if (activeWainscotingGroup) {
                  scene.remove(activeWainscotingGroup);
                  disposeObject3D(activeWainscotingGroup);
                  activeWainscotingGroup = null;
                }
                const wainscoting = template.clone(true);
                wainscoting.name = 'WALL_WAINSCOTING_WHITE';
                wainscoting.scale.set(1, 1, 1);
                wainscoting.position.set(0, -0.068, 0);
                scene.add(wainscoting);
                activeWainscotingGroup = wainscoting;
              })
              .catch((err) => {
                console.warn('[WhiteCube3D] Failed to load ARTPOP_WALL_WAINSCOTING_WHITE_UNDER10KB.glb:', err);
              });
          }
        } else if (activeWainscotingGroup) {
          scene.remove(activeWainscotingGroup);
          disposeObject3D(activeWainscotingGroup);
          activeWainscotingGroup = null;
        }
      }

      if (floorChanged) {
        const useCustomFloor = Boolean(nextFloorId && nextFloorId !== DEFAULT_CUBE_DECOR.floor);
        const nextFloorMat = useCustomFloor ? createCubeFloorMaterial(nextFloorId) : null;
        if (nextFloorMat && nextFloorMat.map && nextFloorMat.map.colorSpace !== THREE.SRGBColorSpace) {
          nextFloorMat.map.colorSpace = THREE.SRGBColorSpace;
          nextFloorMat.map.needsUpdate = true;
        }

        if (interiorV2Group) {
          interiorV2Group.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const nm = mesh.name || '';
            // Floor change ONLY updates Floor_Surface — NEVER Wall_*!
            if (/^Floor_Surface$/i.test(nm)) {
              mesh.material = nextFloorMat || defaultV2Materials.get(mesh) || mesh.material;
              const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
              for (let i = 0; i < mats.length; i++) mats[i].needsUpdate = true;
            }
          });
        } else if (v2LoadFailed) {
          floor.material = nextFloorMat || floorMat;
        }

        disposeCustomFloorMaterial();
        activeCustomFloorMat = nextFloorMat;
        appliedFloorId = nextFloorId;
      }
    };

    if (isCustomCube) {
      applyWallAndFloorRef.current = applyWallAndFloorInPlace;

      // Kick off custom wainscoting GLB download IN PARALLEL with Interior V2 instead of waiting sequentially!
      if (latestWallFloorRef.current.wallpaper === 'wall_wainscoting_white') {
        loadWhiteWainscotingWallTemplate().catch(() => {});
      }

      loadGalleryInteriorV2Template()
        .then((template) => {
          if (isSceneDisposed) return;
          const interiorV2 = template.clone(true);
          interiorV2.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh && m.material) {
              defaultV2Materials.set(m, m.material);
              if (!defaultV2WallMat && /^Wall_(North|South|East|West)$/i.test(m.name || '')) {
                defaultV2WallMat = m.material;
              }
            }
          });
          // Remove V2 skirting boards & apply shadow flags once on mount
          prepareGalleryAssetV2(interiorV2);
          if (activeDecor?.lighting === 'light_track_black') {
            setGalleryV2WhiteTrackVisibility(interiorV2, false);
          }
          interiorV2Group = interiorV2;
          scene.add(interiorV2);
          // Hide placeholder shell using dedicated invisible raycast proxy (so roomWallMeshes stay raycastable without EVER rendering over V2 walls!)
          floor.visible = false;
          ceiling.visible = false;
          wallMat.visible = false;
          roomWallMeshes.forEach((w) => {
            w.material = invisibleWallProxyMat;
          });
          // Apply the latest selected wallpaper & floor independently onto the mounted V2 interior
          applyWallAndFloorInPlace(latestWallFloorRef.current.wallpaper, latestWallFloorRef.current.floor, true);
          markShadowDirty();
        })
        .catch((err) => {
          console.warn('[WhiteCube3D] Failed to load ARTPOP_Gallery_Interior_V2.glb:', err);
          if (isSceneDisposed) return;
          v2LoadFailed = true;
          applyWallAndFloorInPlace(latestWallFloorRef.current.wallpaper, latestWallFloorRef.current.floor, true);
        });

      // Replace ceiling track with 4-sided 3D Black Track Lighting GLB when 'light_track_black' is equipped
      if (activeDecor?.lighting === 'light_track_black') {
        loadCubeDecorGlbTemplate('light_track_black').then((tpl) => {
          if (isSceneDisposed) return;
          if (!tpl) {
            if (interiorV2Group) setGalleryV2WhiteTrackVisibility(interiorV2Group, true);
            return;
          }
          const blackTrackGroup = buildBlackTrackLightingGroup(tpl);
          scene.add(blackTrackGroup);
        });
      }
    }

    // Custom Cube Decor 3D Interior Furniture, Lighting Extras & Props + Live Direct Placement Guides
    let decorItemRoots = new Map<string, THREE.Group>();
    const decorPickMeshes: THREE.Object3D[] = [];
    if (isCustomCube && activeDecor) {
      const decorBuilt = buildCubeDecor3DGroup(activeDecor, GW, GD, GH);
      applySrgbToCubeTextures(decorBuilt.group);
      scene.add(decorBuilt.group);
      decorObstacles.push(...decorBuilt.obstacles);
      decorItemRoots = decorBuilt.itemRoots;
      decorItemRoots.forEach((root) => {
        let foundHitbox = false;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.isDecorHitbox) {
            decorPickMeshes.push(obj);
            foundHitbox = true;
          }
        });
        if (!foundHitbox) {
          root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) decorPickMeshes.push(obj);
          });
        }
      });
      // Load attached 3D GLB furniture & lighting props asynchronously into their pre-positioned placement roots
      for (let gi = 0; gi < decorBuilt.glbMounts.length; gi++) {
        const { itemId, root } = decorBuilt.glbMounts[gi];
        loadCubeDecorGlbTemplate(itemId).then((tpl) => {
          if (isSceneDisposed || !tpl || root.parent !== decorBuilt.group) return;
          const model = clonePreparedCubeDecorGlb(tpl, itemId);
          root.add(model);
          markShadowDirty();
        });
      }
    }

    // Placement Mode Guides (Floor Grid + Golden Floor Selection Ring with Direction Arrow + Wall Selection Frame)
    const placementGrid = new THREE.GridHelper(GW - 0.16, 12, 0xd97706, 0xcab9a3);
    placementGrid.position.set(0, 0.015, 0);
    if (Array.isArray(placementGrid.material)) {
      placementGrid.material.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.34;
      });
    } else {
      placementGrid.material.transparent = true;
      placementGrid.material.opacity = 0.34;
    }
    placementGrid.visible = false;
    scene.add(placementGrid);

    const floorSelectGroup = new THREE.Group();
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const floorRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 44), floorRingMat);
    floorRingMesh.rotation.x = -Math.PI / 2;
    floorRingMesh.position.y = 0.024;
    floorSelectGroup.add(floorRingMesh);
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.22);
    arrowShape.lineTo(-0.13, 0);
    arrowShape.lineTo(0.13, 0);
    arrowShape.closePath();
    const arrowMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(arrowShape),
      new THREE.MeshBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    arrowMesh.rotation.x = Math.PI / 2;
    arrowMesh.position.set(0, 0.026, 1.02);
    floorSelectGroup.add(arrowMesh);
    floorSelectGroup.visible = false;
    scene.add(floorSelectGroup);

    const wallSelectMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 });
    const tmpWallSelectBox = new THREE.BoxGeometry(1, 1, 0.14);
    const wallSelectFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(tmpWallSelectBox),
      wallSelectMat
    );
    tmpWallSelectBox.dispose();
    wallSelectFrame.visible = false;
    scene.add(wallSelectFrame);

    const syncPlacementVisuals = () => {
      const modeActive = Boolean(placementModeRef.current.active && isCustomCube);
      placementGrid.visible = modeActive;
      if (!modeActive) {
        floorSelectGroup.visible = false;
        wallSelectFrame.visible = false;
        return;
      }
      const selId = placementModeRef.current.selectedId;
      const root = selId ? decorItemRoots.get(selId) : undefined;
      const spec = selId ? DECOR_PLACEMENT_SPECS[selId] : undefined;
      if (!root || !spec) {
        floorSelectGroup.visible = false;
        wallSelectFrame.visible = false;
        return;
      }
      if (spec.kind === 'wall') {
        floorSelectGroup.visible = false;
        wallSelectFrame.visible = true;
        wallSelectFrame.position.copy(root.position);
        wallSelectFrame.rotation.y = root.rotation.y;
        wallSelectFrame.scale.set((spec.wallWidth || 0.9) + 0.08, (spec.wallHeight || 0.5) + 0.08, 1);
      } else {
        wallSelectFrame.visible = false;
        floorSelectGroup.visible = true;
        floorSelectGroup.position.set(root.position.x, 0, root.position.z);
        floorSelectGroup.rotation.y = root.rotation.y;
        const r = Math.max(0.32, spec.ringRadius || 0.55);
        floorSelectGroup.scale.set(r, 1, r);
      }
    };
    syncPlacementVisualsRef.current = syncPlacementVisuals;
    syncPlacementVisuals();

    if (isPlaza) {
      // === WIDE, SPACIOUS EMPTY 2-STORY ARCHITECTURAL SPACE IN SOFT LIGHT-GRAY TONE (더 넓고 차분한 연한 그레이톤 2층 빈 공간) ===
      const secondFloorY = 3.0;
      const slabThick = 0.18;
      const deckDepth = 6.2; // z from -7.0 to -0.8
      const deckCenterZ = -GD / 2 + deckDepth / 2; // -3.9

      const slabMat = new THREE.MeshStandardMaterial({ color: 0xbec4cd, roughness: 0.82 });
      const slabTrimMat = new THREE.MeshStandardMaterial({ color: 0xadb4bf, roughness: 0.78 });
      const railMetalMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.55, roughness: 0.4 });
      const glassBalustradeMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.3,
        roughness: 0.2,
      });

      // 1. 2nd-Floor Mezzanine Slab (z: -7.0 to -0.8, x: -7.0 to +7.0)
      const secondFloorSlab = new THREE.Mesh(new THREE.BoxGeometry(GW, slabThick, deckDepth), slabMat);
      secondFloorSlab.position.set(0, secondFloorY - slabThick / 2, deckCenterZ);
      secondFloorSlab.castShadow = true;
      secondFloorSlab.receiveShadow = true;
      scene.add(secondFloorSlab);

      const slabFrontFascia = new THREE.Mesh(new THREE.BoxGeometry(GW, slabThick + 0.02, 0.05), slabTrimMat);
      slabFrontFascia.position.set(0, secondFloorY - slabThick / 2, -0.8);
      scene.add(slabFrontFascia);

      // Architectural 1F/2F division line along the walls at y = 3.0m
      if (addBoundaryLine) {
        addBoundaryLine(GW, edgeT, edgeT, 0, secondFloorY, -GD / 2 + edgeT / 2);
        addBoundaryLine(GW, edgeT, edgeT, 0, secondFloorY, GD / 2 - edgeT / 2);
        addBoundaryLine(edgeT, edgeT, GD, GW / 2 - edgeT / 2, secondFloorY, 0);
        addBoundaryLine(edgeT, edgeT, GD, -GW / 2 + edgeT / 2, secondFloorY, 0);
      }

      // Support columns under the 2nd floor front edge
      [-5.1, 0, 5.1].forEach((cx) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, secondFloorY - slabThick, 16), slabTrimMat);
        col.position.set(cx, (secondFloorY - slabThick) / 2, -0.88);
        col.castShadow = true;
        col.receiveShadow = true;
        scene.add(col);
      });

      // 2. 2nd-Floor Balcony Railing (along z = -0.82, from x = -5.1 to +7.0, leaving x = -7.0..-5.1 open for wide stairs)
      const railStartX = -5.1;
      const railSpanW = GW / 2 - railStartX; // 12.1m
      const railCenterX = (railStartX + GW / 2) * 0.5; // 0.95
      const railH = 0.92;

      const glassPanel = new THREE.Mesh(new THREE.BoxGeometry(railSpanW, railH - 0.08, 0.025), glassBalustradeMat);
      glassPanel.position.set(railCenterX, secondFloorY + (railH - 0.08) / 2 + 0.02, -0.82);
      scene.add(glassPanel);

      const topHandrail = new THREE.Mesh(new THREE.BoxGeometry(railSpanW + 0.04, 0.045, 0.06), railMetalMat);
      topHandrail.position.set(railCenterX, secondFloorY + railH, -0.82);
      scene.add(topHandrail);

      for (let i = 0; i <= 8; i++) {
        const px = railStartX + (i / 8) * (railSpanW - 0.04);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, railH, 0.04), railMetalMat);
        post.position.set(px, secondFloorY + railH / 2, -0.82);
        scene.add(post);
      }

      // 3. Wide Walkable Staircase on West Side (x: -6.98 to -5.12, rising from z = 4.6 at y = 0 up to z = -0.8 at y = 3.0)
      const stairW = 1.84;
      const stairX = -GW / 2 + stairW / 2 + 0.02; // -6.06
      const stairStartZ = 4.6;
      const stairEndZ = -0.8;
      const numSteps = 18;
      const stepRun = (stairStartZ - stairEndZ) / numSteps; // 0.30m
      const stepRise = secondFloorY / numSteps; // 0.1667m

      for (let s = 0; s < numSteps; s++) {
        const stepTopY = (s + 1) * stepRise;
        const stepZ = stairStartZ - (s + 0.5) * stepRun;
        // Solid step block extending down to the floor so there are no gaps underneath
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(stairW, stepTopY, stepRun + 0.02),
          s % 2 === 0 ? slabMat : slabTrimMat
        );
        stepMesh.position.set(stairX, stepTopY * 0.5, stepZ);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        scene.add(stepMesh);
      }

      // Staircase inner handrail & posts along x = -5.12
      const stairLen = Math.hypot(stairStartZ - stairEndZ, secondFloorY);
      const stairAngle = Math.atan2(secondFloorY, stairStartZ - stairEndZ);
      const stairHandrail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, stairLen), railMetalMat);
      stairHandrail.position.set(-5.12, secondFloorY * 0.5 + railH, (stairStartZ + stairEndZ) * 0.5);
      stairHandrail.rotation.x = stairAngle;
      scene.add(stairHandrail);

      [0, 6, 12, 17].forEach((sIdx) => {
        const py = (sIdx + 1) * stepRise;
        const pz = stairStartZ - (sIdx + 0.5) * stepRun;
        const sPost = new THREE.Mesh(new THREE.BoxGeometry(0.038, railH, 0.038), railMetalMat);
        sPost.position.set(-5.12, py + railH * 0.5, pz);
        scene.add(sPost);
      });
    } else if (isCafe) {
      // Cozy Roastery & Dessert Cafe Interior
      const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.68 });
      const oakCafeMat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.65 });
      const marbleTopMat = new THREE.MeshStandardMaterial({ color: 0xf5f3ef, roughness: 0.35 });
      const cafeBrassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.78, roughness: 0.25 });
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.85, roughness: 0.2 });
      const cupCeramicMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.25 });
      const darkEspressoMat = new THREE.MeshStandardMaterial({ color: 0x3b1e0a, roughness: 0.3 });
      const cafeGlassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.32, roughness: 0.1 });
      const cafeGlowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.65, roughness: 0.3 });

      // Dark Walnut Wainscoting + Brass Molding Rail (inward PlaneGeometry so 360 orbit never clips; split around East exit door)
      const wainscotPanels: [number, number, number, number, number][] = [
        [GW, 0, 0.475, -GD / 2 + 0.008, 0],
        [GW, 0, 0.475, GD / 2 - 0.008, Math.PI],
        [0.59, GW / 2 - 0.008, 0.475, -2.705, -Math.PI / 2],
        [4.29, GW / 2 - 0.008, 0.475, 0.855, -Math.PI / 2],
        [GD, -GW / 2 + 0.008, 0.475, 0, Math.PI / 2],
      ];
      wainscotPanels.forEach(([pw, px, py, pz, ry]) => {
        const wainscot = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.95), walnutMat);
        wainscot.position.set(px, py, pz);
        wainscot.rotation.y = ry;
        scene.add(wainscot);
        const rail = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.035), cafeBrassMat);
        rail.position.set(px, 0.96, pz);
        rail.rotation.y = ry;
        scene.add(rail);
      });

      // 3 Hanging Warm Brass & Frosted Glass Pendant Lights
      [
        [-0.85, -2.05],
        [-1.95, 0.95],
        [1.95, 0.85],
      ].forEach(([px, pz]) => {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.56, 8), walnutMat);
        cord.position.set(px, GH - 0.28, pz);
        scene.add(cord);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.09, 16), cafeBrassMat);
        cap.position.set(px, GH - 0.56, pz);
        scene.add(cap);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), cafeGlowMat);
        bulb.position.set(px, GH - 0.64, pz);
        scene.add(bulb);
      });

      // Barista Counter & Espresso Bar (North-West: x = -0.85, z = -2.25)
      const counterGroup = new THREE.Group();
      counterGroup.position.set(-0.85, 0, -2.25);

      const counterBody = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.88, 0.68), walnutMat);
      counterBody.position.y = 0.44;
      counterBody.castShadow = true;
      counterGroup.add(counterBody);

      for (let i = -11; i <= 11; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.84, 0.025), oakCafeMat);
        slat.position.set(i * 0.105, 0.44, 0.348);
        counterGroup.add(slat);
      }

      const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.06, 0.76), marbleTopMat);
      counterTop.position.y = 0.91;
      counterGroup.add(counterTop);

      // 3D Chrome 2-Group Espresso Machine
      const espGroup = new THREE.Group();
      espGroup.position.set(-0.72, 0.94, 0.02);
      const espBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.38), chromeMat);
      espBase.position.y = 0.03;
      espGroup.add(espBase);
      const espBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.24), chromeMat);
      espBack.position.set(0, 0.24, -0.07);
      espGroup.add(espBack);
      const espHead = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.38), cafeBrassMat);
      espHead.position.set(0, 0.37, 0);
      espGroup.add(espHead);
      [-0.14, 0.14].forEach((gx) => {
        const grpHead = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), chromeMat);
        grpHead.position.set(gx, 0.27, 0.12);
        espGroup.add(grpHead);
        const pfHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), walnutMat);
        pfHandle.rotation.x = Math.PI / 2;
        pfHandle.position.set(gx, 0.25, 0.21);
        espGroup.add(pfHandle);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.06, 12), cupCeramicMat);
        cup.position.set(gx, 0.46, -0.04);
        espGroup.add(cup);
      });
      counterGroup.add(espGroup);

      // Coffee Bean Grinder & Hand-Drip Carafe Stand
      const grinderBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.20), walnutMat);
      grinderBody.position.set(-0.20, 1.06, 0.02);
      counterGroup.add(grinderBody);
      const beanHopper = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.05, 0.18, 14), cafeGlassMat);
      beanHopper.position.set(-0.20, 1.27, 0.02);
      counterGroup.add(beanHopper);
      const beansFill = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.045, 0.09, 12), darkEspressoMat);
      beansFill.position.set(-0.20, 1.23, 0.02);
      counterGroup.add(beansFill);

      const dripStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.18), oakCafeMat);
      dripStand.position.set(0.12, 0.955, 0.05);
      counterGroup.add(dripStand);
      const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.13, 12), cafeGlassMat);
      carafe.position.set(0.12, 1.035, 0.05);
      counterGroup.add(carafe);
      const carafeCoffee = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.055, 12), darkEspressoMat);
      carafeCoffee.position.set(0.12, 1.00, 0.05);
      counterGroup.add(carafeCoffee);

      // Illuminated Glass Dessert Showcase (East side of counter)
      const scGroup = new THREE.Group();
      scGroup.position.set(0.74, 0.94, 0);
      const scBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.48), oakCafeMat);
      scBase.position.y = 0.025;
      scGroup.add(scBase);
      const scGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.44), cafeGlassMat);
      scGlass.position.y = 0.27;
      scGroup.add(scGlass);
      const scMidShelf = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.38), cafeGlassMat);
      scMidShelf.position.y = 0.26;
      scGroup.add(scMidShelf);
      [
        [-0.20, 0.11, 0xfef3c7, 0xf43f5e],
        [0.0, 0.11, 0x451a03, 0x92400e],
        [0.20, 0.11, 0x86efac, 0x166534],
      ].forEach(([cx, cy, bodyCol, topCol]) => {
        const cake = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.075, 14),
          new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.65 })
        );
        cake.position.set(cx, cy, 0.02);
        scGroup.add(cake);
        const icing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.066, 0.066, 0.02, 14),
          new THREE.MeshStandardMaterial({ color: topCol, roughness: 0.4 })
        );
        icing.position.set(cx, cy + 0.042, 0.02);
        scGroup.add(icing);
      });
      [-0.18, 0.0, 0.18].forEach((px) => {
        const croissant = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 })
        );
        croissant.scale.set(1.3, 0.72, 0.85);
        croissant.position.set(px, 0.31, 0.03);
        scGroup.add(croissant);
      });
      counterGroup.add(scGroup);
      scene.add(counterGroup);

      // 3 High Wooden Bar Stools in front of Counter
      [-1.65, -0.85, -0.05].forEach((sx) => {
        const stool = new THREE.Group();
        stool.position.set(sx, 0, -1.66);
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), oakCafeMat);
        seat.position.y = 0.62;
        stool.add(seat);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.60, 10), walnutMat);
        stem.position.y = 0.30;
        stool.add(stem);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.035, 16), walnutMat);
        base.position.y = 0.018;
        stool.add(base);
        scene.add(stool);
      });

      // North Wall Chalkboard Menu + Back-Bar Shelf
      const menuCv = document.createElement('canvas');
      menuCv.width = 640;
      menuCv.height = 360;
      const mCtx = menuCv.getContext('2d')!;
      mCtx.fillStyle = '#1f2937';
      mCtx.fillRect(0, 0, 640, 360);
      mCtx.strokeStyle = '#92400e';
      mCtx.lineWidth = 14;
      mCtx.strokeRect(7, 7, 626, 346);
      mCtx.fillStyle = '#fef3c7';
      mCtx.font = 'bold 30px sans-serif';
      mCtx.textAlign = 'center';
      mCtx.fillText('☕  ART VILLAGE CAFE MENU', 320, 58);
      mCtx.strokeStyle = '#d97706';
      mCtx.lineWidth = 2;
      mCtx.beginPath();
      mCtx.moveTo(60, 78);
      mCtx.lineTo(580, 78);
      mCtx.stroke();
      const menuItems: [string, string][] = [
        ['에스프레소 / 아메리카노', '4.0'],
        ['시그니처 바닐라 빈 라떼', '5.5'],
        ['오늘의 스페셜티 핸드드립', '6.0'],
        ['허니버터 크루아상 · 딸기 쇼트케이크', '5.8'],
      ];
      mCtx.textAlign = 'left';
      mCtx.font = 'bold 21px sans-serif';
      menuItems.forEach(([label, price], idx) => {
        const yPos = 132 + idx * 54;
        mCtx.fillStyle = '#f9fafb';
        mCtx.fillText(label, 68, yPos);
        mCtx.textAlign = 'right';
        mCtx.fillStyle = '#fbbf24';
        mCtx.fillText(price, 572, yPos);
        mCtx.textAlign = 'left';
      });
      const menuBoard = new THREE.Mesh(
        new THREE.BoxGeometry(1.90, 1.06, 0.04),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(menuCv) })
      );
      menuBoard.position.set(-0.85, 1.92, -GD / 2 + 0.03);
      scene.add(menuBoard);

      const backShelf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.24), oakCafeMat);
      backShelf.position.set(0.85, 1.82, -GD / 2 + 0.14);
      scene.add(backShelf);
      [-0.30, -0.10, 0.12, 0.30].forEach((bx, bi) => {
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.14 + (bi % 2) * 0.04, 12),
          bi % 2 === 0 ? cupCeramicMat : cafeBrassMat
        );
        jar.position.set(0.85 + bx, 1.92, -GD / 2 + 0.14);
        scene.add(jar);
      });

      // Helper for Cafe Bistro Table Sets (Table + 2 Chairs + Drinks/Desserts)
      const buildCafeTableSet = (tx: number, tz: number, variant: 'latte' | 'iced' | 'lounge') => {
        const tGroup = new THREE.Group();
        tGroup.position.set(tx, 0, tz);

        const tPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.72, 12), walnutMat);
        tPedestal.position.y = 0.36;
        tGroup.add(tPedestal);
        const tFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 16), walnutMat);
        tFoot.position.y = 0.02;
        tGroup.add(tFoot);
        const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.045, 24), oakCafeMat);
        tTop.position.y = 0.73;
        tTop.castShadow = true;
        tGroup.add(tTop);

        const chairMat = variant === 'lounge'
          ? new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.65 })
          : walnutMat;

        [-1, 1].forEach((side) => {
          const ch = new THREE.Group();
          ch.position.set(side * 0.52, 0, 0);
          ch.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.38), chairMat);
          seat.position.y = 0.44;
          ch.add(seat);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.40, 0.05), chairMat);
          back.position.set(0, 0.66, -0.17);
          ch.add(back);
          [-0.15, 0.15].forEach((lx) => {
            [-0.15, 0.15].forEach((lz) => {
              const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 8), walnutMat);
              leg.position.set(lx, 0.22, lz);
              ch.add(leg);
            });
          });
          tGroup.add(ch);
        });

        // Drinks & Desserts on Table Top (y = 0.753)
        [-0.15, 0.15].forEach((cx, ci) => {
          if (variant === 'iced' && ci === 0) {
            const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.13, 12), cafeGlassMat);
            glass.position.set(cx, 0.82, 0.05);
            tGroup.add(glass);
            const icedLatte = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.033, 0.10, 12), darkEspressoMat);
            icedLatte.position.set(cx, 0.805, 0.05);
            tGroup.add(icedLatte);
          } else {
            const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.015, 14), cupCeramicMat);
            saucer.position.set(cx, 0.76, ci === 0 ? 0.06 : -0.06);
            tGroup.add(saucer);
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.065, 14), cupCeramicMat);
            cup.position.set(cx, 0.798, ci === 0 ? 0.06 : -0.06);
            tGroup.add(cup);
            const coffeeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.008, 12), darkEspressoMat);
            coffeeTop.position.set(cx, 0.829, ci === 0 ? 0.06 : -0.06);
            tGroup.add(coffeeTop);
          }
        });

        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.08, 0.016, 16), cupCeramicMat);
        plate.position.set(0, 0.76, -0.14);
        tGroup.add(plate);
        const treat = new THREE.Mesh(
          new THREE.BoxGeometry(0.10, 0.065, 0.08),
          new THREE.MeshStandardMaterial({ color: variant === 'latte' ? 0xfda4af : 0xd97706, roughness: 0.6 })
        );
        treat.position.set(0, 0.80, -0.14);
        tGroup.add(treat);

        if (variant === 'latte') {
          const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.11, 10), cafeGlassMat);
          vase.position.set(0.04, 0.81, 0.14);
          tGroup.add(vase);
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 10, 10),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
          );
          flower.position.set(0.04, 0.89, 0.14);
          tGroup.add(flower);
        }

        scene.add(tGroup);
      };

      buildCafeTableSet(-1.95, 0.15, 'latte');
      buildCafeTableSet(-1.95, 1.75, 'iced');
      buildCafeTableSet(1.95, 0.85, 'lounge');

      // West Wall Sunlit Cafe Window (x = -GW/2 + 0.03, y = 1.75, z = 0.45)
      const cafeWin = new THREE.Group();
      cafeWin.position.set(-GW / 2 + 0.03, 1.75, 0.45);
      cafeWin.rotation.y = Math.PI / 2;
      cafeWin.add(new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.12, 0.05), walnutMat));
      const cPane = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.98), new THREE.MeshBasicMaterial({ color: 0xdbeafe }));
      cPane.position.z = 0.028;
      cafeWin.add(cPane);
      const cBarV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.035), walnutMat);
      cBarV.position.z = 0.03;
      cafeWin.add(cBarV);
      const cBarH = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 0.035), walnutMat);
      cBarH.position.z = 0.03;
      cafeWin.add(cBarH);
      scene.add(cafeWin);

      // North-East Potted Monstera Plant + Vintage Walnut Speaker (x = 1.95, z = -2.55)
      const neCorner = new THREE.Group();
      neCorner.position.set(1.95, 0, -2.55);
      const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.62, 0.34), walnutMat);
      speaker.position.set(0.24, 0.31, 0);
      neCorner.add(speaker);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), chromeMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0.24, 0.42, 0.175);
      neCorner.add(cone);

      const planter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.13, 0.28, 14),
        new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.75 })
      );
      planter.position.set(-0.22, 0.14, 0.04);
      neCorner.add(planter);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
      [
        [0, 0.48, 0, 0.18],
        [-0.12, 0.62, 0.06, 0.14],
        [0.12, 0.58, -0.05, 0.15],
        [0, 0.72, 0.02, 0.13],
      ].forEach(([lx, ly, lz, lr]) => {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(lr, 12, 12), foliageMat);
        leaf.position.set(-0.22 + lx, ly, 0.04 + lz);
        neCorner.add(leaf);
      });
      scene.add(neCorner);
    }

    // Guestbook Pedestal & Hardcover Book (V2 GLB at [2.68, 0, -0.62] for Artist/User Cubes; procedural center plinth for Cafe)
    clickableObjectsRef.current = [];
    const pbX = isPlaza ? 2.35 : isCustomCube ? GUESTBOOK_PLACEMENT_V2.position[0] : 0;
    const pbY = isPlaza ? 0.08 : isCustomCube ? GUESTBOOK_PLACEMENT_V2.position[1] : 0;
    const pbZ = isPlaza ? 1.85 : isCustomCube ? GUESTBOOK_PLACEMENT_V2.position[2] : 0;

    let guestbookLabelMesh: THREE.Mesh | null = null;
    if (!isPlaza) {
      const gbLabelTex = getSharedGuestbookLabelTexture(isCustomCube);
      guestbookLabelMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.105),
        new THREE.MeshBasicMaterial({ map: gbLabelTex, transparent: true, side: THREE.DoubleSide })
      );
    }

    if (isCustomCube && guestbookLabelMesh) {
      guestbookLabelMesh.position.set(pbX, 1.05, pbZ);
      scene.add(guestbookLabelMesh);
      clickableObjectsRef.current.push({ mesh: guestbookLabelMesh, type: 'guestbook', data: null });

      let guestbookHitbox: THREE.Mesh | null = new THREE.Mesh(
        new THREE.BoxGeometry(0.50, 0.84, 0.60),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      guestbookHitbox.position.set(pbX, 0.42, pbZ);
      scene.add(guestbookHitbox);
      clickableObjectsRef.current.push({ mesh: guestbookHitbox, type: 'guestbook', data: null });

      loadGuestbookV2Template()
        .then((template) => {
          if (isSceneDisposed) return;
          const gbModel = template.clone(true);
          prepareGuestbookAssetV2(gbModel);
          scene.add(gbModel);
          // Keep the single lightweight invisible guestbookHitbox for O(1) raycasting instead of testing 11 GLB sub-meshes!
          markShadowDirty();
        })
        .catch((err) => {
          console.warn('[WhiteCube3D] Failed to load ARTPOP_Guestbook.glb:', err);
        });
    } else if (!isPlaza) {
      // Cafe procedural center pedestal & open book
      const plinthShadowBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.61, 0.012, 0.61),
        new THREE.MeshBasicMaterial({ color: 0x78716c })
      );
      plinthShadowBase.position.set(pbX, pbY + 0.006, pbZ);

      const plinthMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.46, metalness: 0.01 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.64), plinthMat);
      plinth.position.set(pbX, pbY + 0.216, pbZ);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const guestbookGroup = new THREE.Group();
      guestbookGroup.position.set(pbX, pbY, pbZ);
      guestbookGroup.rotation.y = 0.06;

      const gbCover = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.012, 0.27),
        new THREE.MeshStandardMaterial({ color: 0x7c4631, roughness: 0.58 })
      );
      gbCover.position.set(0, 0.432, 0);
      gbCover.castShadow = true;
      guestbookGroup.add(gbCover);

      const pageCv = document.createElement('canvas');
      pageCv.width = 256;
      pageCv.height = 256;
      const pgCtx = pageCv.getContext('2d')!;
      const pgGrad = pgCtx.createLinearGradient(0, 0, 256, 0);
      pgGrad.addColorStop(0, '#e8e0d2');
      pgGrad.addColorStop(0.12, '#fcfaf5');
      pgGrad.addColorStop(0.88, '#fdfbf7');
      pgGrad.addColorStop(1, '#e2d9c8');
      pgCtx.fillStyle = pgGrad;
      pgCtx.fillRect(0, 0, 256, 256);
      pgCtx.strokeStyle = 'rgba(160, 148, 134, 0.32)';
      pgCtx.lineWidth = 2;
      for (let ly = 36; ly <= 220; ly += 20) {
        pgCtx.beginPath();
        pgCtx.moveTo(24, ly);
        pgCtx.lineTo(232, ly);
        pgCtx.stroke();
      }
      const pageTex = new THREE.CanvasTexture(pageCv);
      const gbPageMat = new THREE.MeshStandardMaterial({ map: pageTex, roughness: 0.82 });

      const gbPageL = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.016, 0.245), gbPageMat);
      gbPageL.position.set(-0.090, 0.443, 0);
      gbPageL.rotation.z = -0.04;
      guestbookGroup.add(gbPageL);

      const gbPageR = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.016, 0.245), gbPageMat);
      gbPageR.position.set(0.090, 0.443, 0);
      gbPageR.rotation.z = 0.04;
      guestbookGroup.add(gbPageR);

      const gbRibbon = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.019, 0.26),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 })
      );
      gbRibbon.position.set(0, 0.445, 0.01);
      guestbookGroup.add(gbRibbon);

      guestbookLabelMesh!.position.set(0, 0.62, 0);
      guestbookGroup.add(guestbookLabelMesh!);

      scene.add(plinthShadowBase);
      scene.add(plinth);
      scene.add(guestbookGroup);
      clickableObjectsRef.current.push({ mesh: plinth, type: 'guestbook', data: null });
      guestbookGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          clickableObjectsRef.current.push({
            mesh: child as THREE.Mesh,
            type: 'guestbook',
            data: null,
          });
        }
      });
    }

    // 5-B. Architectural Exit Door on East Wall
    // User cubes & Artist cubes use the slim ivory two-panel 3D GLB door (ARTPOP_Door_Ivory_Slim.glb); Cafe & Plaza keep the wooden door
    const doorZ = -1.85;
    const doorGroup = new THREE.Group();
    doorGroup.position.set(GW / 2 - 0.01, 0, doorZ);
    doorGroup.rotation.y = -Math.PI / 2;
    scene.add(doorGroup);

    const useIvoryGlbDoor = !isPlaza && !isCafe;

    const addDoorPart = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      doorGroup.add(m);
      return m;
    };

    const buildProceduralWoodDoor = () => {
      const doorSolidMat = new THREE.MeshStandardMaterial({ color: 0x8c613b, roughness: 0.48, metalness: 0.02 });
      const doorFrameCasingMat = new THREE.MeshStandardMaterial({ color: 0x684527, roughness: 0.54, metalness: 0.03 });
      const doorSeamLineMat = new THREE.MeshBasicMaterial({ color: 0x241205 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.2 });
      const handleGripMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 });
      const hingeMat = new THREE.MeshStandardMaterial({ color: 0x3b2311, metalness: 0.55, roughness: 0.35 });
      const closerMat = new THREE.MeshStandardMaterial({ color: 0x3b2311, metalness: 0.5, roughness: 0.4 });

      // Clean Outer Door Frame Casing (no bottom skirting/threshold bar across exit doorway)
      addDoorPart(0.082, 2.11, 0.048, -0.495, 1.055, 0.014, doorFrameCasingMat);
      addDoorPart(0.082, 2.11, 0.048, 0.495, 1.055, 0.014, doorFrameCasingMat);
      addDoorPart(1.072, 0.085, 0.052, 0, 2.092, 0.014, doorFrameCasingMat);

      // Smooth Plain Flush #8c613b Door Slab
      addDoorPart(0.894, 2.024, 0.030, 0, 1.012, 0.006, doorSolidMat);

      // Lever Handle, Escutcheon, Keyhole, 3 Knuckle Hinges & Overhead Door Closer Arm
      addDoorPart(0.058, 0.180, 0.014, -0.35, 0.98, 0.024, doorSeamLineMat);
      addDoorPart(0.046, 0.168, 0.018, -0.35, 0.98, 0.027, brassMat);
      addDoorPart(0.026, 0.026, 0.045, -0.35, 1.005, 0.048, handleGripMat);
      addDoorPart(0.115, 0.022, 0.022, -0.305, 1.005, 0.068, handleGripMat);
      addDoorPart(0.014, 0.030, 0.020, -0.35, 0.93, 0.028, new THREE.MeshStandardMaterial({ color: 0x18181b }));
      [0.35, 1.01, 1.72].forEach((hy) => addDoorPart(0.024, 0.092, 0.024, 0.448, hy, 0.026, hingeMat));
      addDoorPart(0.19, 0.048, 0.045, 0.24, 1.96, 0.032, closerMat);
      addDoorPart(0.17, 0.012, 0.032, 0.28, 2.02, 0.030, hingeMat);
    };

    let ivoryDoorHitbox: THREE.Mesh | null = null;
    if (useIvoryGlbDoor) {
      // Immediate invisible hitbox so clicking the exit doorway works even before GLB completes loading
      ivoryDoorHitbox = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 2.18, 0.04),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      ivoryDoorHitbox.position.set(0, 1.09, 0.01);
      doorGroup.add(ivoryDoorHitbox);

      loadCachedDoorSlimTemplate().then((doorTemplate) => {
        if (isSceneDisposed || doorGroup.parent !== scene) return;
        if (!doorTemplate) {
          buildProceduralWoodDoor();
          doorGroup.traverse((child) => {
            const m = child as THREE.Mesh;
            if (m.isMesh && m !== ivoryDoorHitbox && !clickableObjectsRef.current.some((o) => o.mesh === m)) {
              clickableObjectsRef.current.push({ mesh: m, type: 'door', data: null });
            }
          });
          return;
        }
        const doorModel = doorTemplate.clone(true);
        doorModel.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        });

        // Keep lightweight single-box ivoryDoorHitbox in clickableObjectsRef (avoids multi-mesh GLB hover raycasting)
        doorGroup.add(doorModel);
      });
    } else {
      buildProceduralWoodDoor();
    }

    doorGroup.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh && !clickableObjectsRef.current.some((o) => o.mesh === m)) {
        clickableObjectsRef.current.push({
          mesh: m,
          type: 'door',
          data: null,
        });
      }
    });

    // Large Wall Exhibition Poster OR User Room Poster OR Cafe/Plaza Poster on East Wall
    const posterCanvas = document.createElement('canvas');
    posterCanvas.width = 720;
    posterCanvas.height = 980;
    const pCtx = posterCanvas.getContext('2d')!;

    const drawPosterWrappedText = (
      ctx: CanvasRenderingContext2D,
      text: string,
      x: number,
      startY: number,
      maxWidth: number,
      lineHeight: number,
      maxLines: number
    ): number => {
      if (!text) return startY;
      const lines: string[] = [];
      let currentLine = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const testLine = currentLine + ch;
        if (ctx.measureText(testLine).width > maxWidth && currentLine.length > 0) {
          lines.push(currentLine.trimStart());
          currentLine = ch === ' ' ? '' : ch;
          if (lines.length >= maxLines) break;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine.trim().length > 0 && lines.length < maxLines) {
        lines.push(currentLine.trimStart());
      } else if (lines.length === maxLines && currentLine.trim().length > 0) {
        lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
      }
      lines.forEach((line, idx) => {
        ctx.fillText(line, x, startY + idx * lineHeight);
      });
      return startY + lines.length * lineHeight;
    };

    const posterTex = new THREE.CanvasTexture(posterCanvas);
    if (isCustomCube) {
      posterTex.colorSpace = THREE.SRGBColorSpace;
    }

    const renderWallPosterContent = (curArt: Artist) => {
      const posterAccent = isPlaza ? '#0369a1' : isCafe ? '#78350f' : (curArt.themeColor || '#2b3c53');
      pCtx.clearRect(0, 0, 720, 980);
      pCtx.fillStyle = isPlaza ? '#f0f9ff' : isCafe ? '#fcf6ec' : isUserRoom ? '#ffffff' : '#fcf9f3';
      pCtx.fillRect(0, 0, 720, 980);

      // Top Header Band (일반 유저 큐브의 경우 상단 색상을 흰색 #ffffff 으로 설정)
      pCtx.fillStyle = isUserRoom ? '#ffffff' : posterAccent;
      pCtx.fillRect(0, 0, 720, 184);

      const posterOwnerName = curArt.nickname || curArt.name;
      if (isUserRoom) {
        pCtx.strokeStyle = '#e5ddd0';
        pCtx.lineWidth = 2;
        pCtx.beginPath();
        pCtx.moveTo(48, 184);
        pCtx.lineTo(672, 184);
        pCtx.stroke();

        pCtx.fillStyle = '#292524';
        pCtx.font = 'bold 46px sans-serif';
        pCtx.fillText(`${posterOwnerName}의 방`, 58, 102);

        pCtx.fillStyle = '#78716c';
        pCtx.font = '600 24px sans-serif';
        pCtx.fillText(curArt.buildingName || '', 58, 152);
      } else {
        const isGrandGallery = Boolean(curArt.isGrand);
        pCtx.fillStyle = 'rgba(255,255,255,0.85)';
        pCtx.font = 'bold 20px sans-serif';
        pCtx.fillText(
          isPlaza
            ? '⛲ CENTRAL CITY PLAZA  •  중앙 광장 안내'
            : isCafe
            ? '☕ VILLAGE ROASTERY  •  마을 카페 안내'
            : isGrandGallery
            ? '🏛️ ARTPOP BUBBLE GALLERY  •  대표 전시관'
            : 'EXHIBITION POSTER  •  기획 초대전',
          58,
          72
        );

        pCtx.fillStyle = '#ffffff';
        pCtx.font = 'bold 46px sans-serif';
        pCtx.fillText(
          isPlaza || isCafe || isGrandGallery ? `${curArt.name}` : `${posterOwnerName} 작가전`,
          58,
          128
        );

        pCtx.fillStyle = 'rgba(255,255,255,0.92)';
        pCtx.font = '600 22px sans-serif';
        const posterSub =
          isGrandGallery && curArt.buildingName === curArt.name
            ? `ARTPOP SEOUL  •  ${curArt.plotCode || 'B-109'}`
            : curArt.buildingName || '';
        pCtx.fillText(posterSub, 58, 166);
      }

      pCtx.fillStyle = '#8c735e';
      pCtx.font = 'bold 21px sans-serif';
      pCtx.fillText(
        isPlaza
          ? '광장 소개  (PLAZA INFO)'
          : isCafe
          ? '카페 소개  (CAFE INFO)'
          : curArt.isGrand
          ? '갤러리 소개  (GALLERY INFO)'
          : isUserRoom
          ? '프로필'
          : '작가 소개  (ARTIST BIO)',
        58,
        244
      );

      pCtx.fillStyle = isUserRoom ? '#8c735e' : posterAccent;
      pCtx.fillRect(58, 258, 64, 4);

      pCtx.fillStyle = '#292524';
      pCtx.font = '26px sans-serif';
      const bioDisplayText = isUserRoom ? (curArt.bio || '프로필을 작성해보세요.') : (curArt.bio || '');
      const afterBioY = drawPosterWrappedText(pCtx, bioDisplayText, 58, 304, 604, 40, 5);

      const stmtBoxY = Math.max(afterBioY + 26, 480);
      const stmtBoxH = (isUserRoom ? 912 : 868) - stmtBoxY;
      pCtx.beginPath();
      pCtx.fillStyle = '#f2ece1';
      pCtx.roundRect(48, stmtBoxY, 624, stmtBoxH, 16);
      pCtx.fill();
      pCtx.strokeStyle = '#e3d2b9';
      pCtx.lineWidth = 2;
      pCtx.stroke();

      pCtx.fillStyle = '#7c4f24';
      pCtx.font = 'bold 21px sans-serif';
      pCtx.fillText(
        isPlaza
          ? '광장 인사말  (WELCOME NOTE)'
          : isCafe
          ? '오늘의 추천 & 안내  (CAFE NOTE)'
          : curArt.isGrand
          ? '전시 안내  (EXHIBITION NOTE)'
          : isUserRoom
          ? '인사말'
          : '전시 서문  (ARTIST STATEMENT)',
        74,
        stmtBoxY + 46
      );

      pCtx.fillStyle = '#3f2e21';
      pCtx.font = isUserRoom ? '25px sans-serif' : '25px serif';
      const stmtDisplayText = isUserRoom
        ? (curArt.statement || '방문을 환영합니다!')
        : `"${curArt.statement || ''}"`;
      drawPosterWrappedText(pCtx, stmtDisplayText, 74, stmtBoxY + 96, 572, 40, 5);

      if (!isUserRoom) {
        pCtx.strokeStyle = '#e5ddd0';
        pCtx.lineWidth = 2;
        pCtx.beginPath();
        pCtx.moveTo(58, 892);
        pCtx.lineTo(662, 892);
        pCtx.stroke();

        pCtx.fillStyle = '#78716c';
        pCtx.font = 'bold 21px sans-serif';
        pCtx.fillText(
          isPlaza
            ? '⛲ 중앙 광장  •  클릭 시 선물·포스트잇 남기기'
            : isCafe
            ? '☕ 아트 빌리지 카페  •  클릭 시 선물·포스트잇 남기기'
            : `전시 작품 ${(curArt.artworks || []).length}점  •  포스터 클릭 시 상세 보기`,
          58,
          932
        );
      }
      posterTex.needsUpdate = true;
    };

    renderWallPosterContent(artist);
    redrawWallPosterRef.current = renderWallPosterContent;

    // Frameless Artist Profile Poster installed on the East Wall (포스터 좌측 문 모서리와 우측 벽면 모서리의 정중앙에 배치 + 크기 20% 축소)
    const doorRightEdgeZ = doorZ + 0.536;
    const eastWallRightCornerZ = GD / 2;
    const posterCenterZ = (doorRightEdgeZ + eastWallRightCornerZ) * 0.5;
    const posterY = isPlaza || isCafe ? 1.56 : 1.48;
    const posterW = 1.12 * 0.8; // 0.896m (20% 줄임)
    const posterH = 1.52 * 0.8; // 1.216m (20% 줄임)
    const posterGroup = new THREE.Group();
    posterGroup.position.set(GW / 2 - 0.008, posterY, posterCenterZ);
    posterGroup.rotation.y = -Math.PI / 2;

    const posterFront = new THREE.Mesh(
      new THREE.PlaneGeometry(posterW, posterH),
      new THREE.MeshBasicMaterial({ map: posterTex })
    );
    posterFront.position.set(0, 0, 0.002);
    posterGroup.add(posterFront);

    const updatePosterArtworkCount = (count: number) => {
      if (isUserRoom || isPlaza || isCafe) return;
      pCtx.fillStyle = '#fcf9f3';
      pCtx.fillRect(48, 896, 624, 64);
      pCtx.fillStyle = '#78716c';
      pCtx.font = 'bold 21px sans-serif';
      pCtx.fillText(`전시 작품 ${count}점  •  포스터 클릭 시 상세 보기`, 58, 932);
      posterTex.needsUpdate = true;
    };

    if (!isPlaza) {
      scene.add(posterGroup);
      posterGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          clickableObjectsRef.current.push({
            mesh: child as THREE.Mesh,
            type: 'poster',
            data: null,
          });
        }
      });
    }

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

    const activeSelfUser = latestUserRef.current || user;
    const resolvedSelfNick = activeSelfUser
      ? String(activeSelfUser.nickname || activeSelfUser.name || activeSelfUser.id || '').trim() || '회원'
      : '관람객';

    let {
      characterGroup,
      girlBodyRoot,
      girlHeadGroup,
      leftArmGroup,
      rightArmGroup,
      leftLegGroup,
      rightLegGroup,
      shadowMesh,
      tagMesh,
      charSpeechBubbleMesh,
      updateNameTag,
      showSpeechBubble,
      disposeSpeechTimer,
    } = build3DCharacterRig(activeSelfUser, 1.0, { isSelf: true });
    if (isCustomCube) {
      applySrgbToCubeTextures(characterGroup);
    }
    showSpeechBubbleRef.current = showSpeechBubble;
    selfTagUpdaterRef.current = updateNameTag;
    if (activeSelfUser) {
      updateNameTag(resolvedSelfNick);
    }
    characterGroup.position.set(charPosRef.current.x, 0, charPosRef.current.z);
    characterGroup.rotation.y = charPosRef.current.angle;
    scene.add(characterGroup);

    const charHitGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10);
    charHitGeo.userData.shared = true;
    const charHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    charHitMat.userData.shared = true;
    const registerGalleryCharacterClick = (
      rigGroup: THREE.Group,
      profileTarget: CharacterProfileTarget
    ): THREE.Mesh => {
      const hitBox = new THREE.Mesh(charHitGeo, charHitMat);
      hitBox.position.set(0, 0.45, 0);
      rigGroup.add(hitBox);
      clickableObjectsRef.current.push({
        mesh: hitBox,
        type: 'character',
        data: profileTarget,
      });
      return hitBox;
    };

    let selfCharHitBox: THREE.Mesh | null = null;
    const isMyOwnSpace =
      user &&
      (user.artistId === artist.id ||
        (artist.userId && user.id === artist.userId) ||
        user.nickname === (artist.nickname || artist.name) ||
        user.nickname === artist.name);
    if (user) {
      const selfProfileTarget: CharacterProfileTarget = {
        id: isMyOwnSpace ? artist.id : user.artistId || '__SELF__',
        userId: user.id,
        name: user.nickname || user.name || '관람객',
        buildingName: isMyOwnSpace
          ? artist.buildingName
          : user.buildingName || `${user.nickname || user.name || '관람객'}의 ${user.isArtist ? '갤러리' : '큐브'}`,
        isUserRoom: isMyOwnSpace ? Boolean(artist.isUserRoom) : !user.isArtist,
        isSelf: true,
        bio: isMyOwnSpace
          ? artist.bio
          : user.bio ||
            (user.isArtist
              ? '나만의 3D 코티지 갤러리에서 작품을 선보이는 작가입니다.'
              : '아직 등록된 프로필 소개가 없습니다.'),
        statement: isMyOwnSpace ? artist.statement : user.statement || '방문을 환영합니다!',
        characterCustom: user.characterCustom || DEFAULT_CHAR_CUSTOM,
      };
      selfProfileTargetRef.current = selfProfileTarget;
      selfCharHitBox = registerGalleryCharacterClick(characterGroup, selfProfileTarget);
    }

    // Hot-swap ONLY self character rig in-place when wardrobe/avatar changes (0ms flicker, zero cube rebuild!)
    selfRigUpdaterRef.current = (nextUser) => {
      if (isSceneDisposed || !nextUser) return;
      const prevX = characterGroup.position.x;
      const prevY = characterGroup.position.y;
      const prevZ = characterGroup.position.z;
      const prevRotY = characterGroup.rotation.y;
      disposeSpeechTimer();
      if (selfCharHitBox) {
        clickableObjectsRef.current = clickableObjectsRef.current.filter((o) => o.mesh !== selfCharHitBox);
        selfCharHitBox = null;
      }
      scene.remove(characterGroup);
      disposeObject3D(characterGroup);
      const nextRig = build3DCharacterRig(nextUser, 1.0, { isSelf: true });
      ({
        characterGroup,
        girlBodyRoot,
        girlHeadGroup,
        leftArmGroup,
        rightArmGroup,
        leftLegGroup,
        rightLegGroup,
        shadowMesh,
        tagMesh,
        charSpeechBubbleMesh,
        updateNameTag,
        showSpeechBubble,
        disposeSpeechTimer,
      } = nextRig);
      if (isCustomCube) {
        applySrgbToCubeTextures(characterGroup);
      }
      characterGroup.position.set(prevX, prevY, prevZ);
      characterGroup.rotation.y = prevRotY;
      scene.add(characterGroup);
      showSpeechBubbleRef.current = showSpeechBubble;
      selfTagUpdaterRef.current = updateNameTag;
      const freshNick = String(nextUser.nickname || nextUser.name || nextUser.id || '').trim() || '회원';
      updateNameTag(freshNick);
      if (selfProfileTargetRef.current) {
        selfProfileTargetRef.current.characterCustom = nextUser.characterCustom || DEFAULT_CHAR_CUSTOM;
        selfCharHitBox = registerGalleryCharacterClick(characterGroup, selfProfileTargetRef.current);
      }
      realtimeSyncRef.current?.updateCharacterCustom(nextUser.characterCustom);
    };
    // Real-time multi-user position sync in Gallery / Plaza / Cafe / UserRoom (60ms ~16Hz + 60fps Snapshot Interpolation)
    // 로그아웃/오프라인 상태인 방 주인 NPC는 생성하지 않고 실제 접속 중인 캐릭터만 실시간 동기화로 표시
    interface RemotePeerRigEntry {
      userId?: string;
      isGuest: boolean;
      nickname: string;
      charCustomSig: string;
      profileTarget: CharacterProfileTarget;
      hitBox: THREE.Mesh;
      rig: ReturnType<typeof build3DCharacterRig>;
      motion: PeerMotionState;
      curX: number;
      curZ: number;
      walkTime: number;
      lastSeen: number;
    }
    const remotePeers = new Map<string, RemotePeerRigEntry>();

    const removePeerFromScene = (peerKey: string, peer: RemotePeerRigEntry) => {
      peer.rig.disposeSpeechTimer();
      clickableObjectsRef.current = clickableObjectsRef.current.filter((o) => o.mesh !== peer.hitBox);
      scene.remove(peer.rig.characterGroup);
      disposeObject3D(peer.rig.characterGroup);
      remotePeers.delete(peerKey);
    };

    const maybeUpgradePeerRig = (peer: RemotePeerRigEntry, payload: RealtimePeerPositionPayload) => {
      if (peer.isGuest && !payload.userId) return;
      if (!payload.characterCustom) return;
      const nextSig = JSON.stringify(payload.characterCustom);
      if (!nextSig || nextSig === peer.charCustomSig) return;
      const oldGroup = peer.rig.characterGroup;
      const posX = oldGroup.position.x;
      const posY = oldGroup.position.y;
      const posZ = oldGroup.position.z;
      const rotY = oldGroup.rotation.y;
      peer.rig.disposeSpeechTimer();
      clickableObjectsRef.current = clickableObjectsRef.current.filter((o) => o.mesh !== peer.hitBox);
      scene.remove(oldGroup);
      disposeObject3D(oldGroup);
      const fakeProfile = {
        id: payload.userId || peer.userId || payload.peerId,
        name: peer.nickname,
        nickname: peer.nickname,
        email: '',
        phone: '',
        coins: 0,
        characterCustom: payload.characterCustom,
        createdAt: '',
      };
      const nextRig = build3DCharacterRig(fakeProfile, 1.0);
      if (isCustomCube) {
        applySrgbToCubeTextures(nextRig.characterGroup);
      }
      nextRig.characterGroup.position.set(posX, posY, posZ);
      nextRig.characterGroup.rotation.y = rotY;
      scene.add(nextRig.characterGroup);
      peer.isGuest = false;
      peer.profileTarget.characterCustom = payload.characterCustom;
      peer.hitBox = registerGalleryCharacterClick(nextRig.characterGroup, peer.profileTarget);
      peer.rig = nextRig;
      peer.charCustomSig = nextSig;
    };

    const handlePeerPosition = (payload: RealtimePeerPositionPayload) => {
      if (!payload?.peerId) return;
      if (payload.peerId.endsWith(`-${peerSessionIdRef.current}`)) return;
      if (
        activeSelfUser?.id &&
        ((payload.userId && payload.userId === activeSelfUser.id) ||
          payload.peerId.startsWith(`${activeSelfUser.id}-peer-`))
      ) {
        return;
      }

      const nowPerf = performance.now();
      let peer = remotePeers.get(payload.peerId);
      // Presence sync snapshots ONLY spawn missing peers; never rewind an active live-moving peer!
      // Still apply live nickname & delayed characterCustom updates immediately so remote avatars stay accurate.
      if (payload.fromPresence && peer) {
        if (payload.nickname && payload.nickname !== peer.nickname) {
          peer.nickname = payload.nickname;
          peer.rig.updateNameTag(payload.nickname);
          peer.profileTarget.name = payload.nickname;
        }
        maybeUpgradePeerRig(peer, payload);
        peer.lastSeen = nowPerf;
        return;
      }

      if (!peer) {
        if (payload.userId) {
          remotePeers.forEach((existingPeer, existingKey) => {
            if (existingKey !== payload.peerId && existingPeer.userId === payload.userId) {
              removePeerFromScene(existingKey, existingPeer);
            }
          });
        }
        const isGuestPeer =
          !payload.userId &&
          (payload.peerId.startsWith('guest-') || !payload.nickname || payload.nickname === '관람객');
        const fakeProfile = isGuestPeer
          ? null
          : {
              id: payload.userId || payload.peerId,
              name: payload.nickname,
              nickname: payload.nickname,
              email: '',
              phone: '',
              coins: 0,
              characterCustom: payload.characterCustom,
              createdAt: '',
            };
        const rig = build3DCharacterRig(fakeProfile, 1.0);
        if (isCustomCube) {
          applySrgbToCubeTextures(rig.characterGroup);
        }
        const peerY = Number.isFinite(payload.y) ? payload.y : 0;
        rig.characterGroup.position.set(payload.x, peerY, payload.z);
        rig.characterGroup.rotation.y = payload.angle;
        scene.add(rig.characterGroup);
        const isPeerGalleryOwner =
          !isGuestPeer &&
          !artist.isCafe &&
          !artist.isPlaza &&
          Boolean(
            (payload.userId && artist.userId && payload.userId === artist.userId) ||
              payload.nickname === (artist.nickname || artist.name) ||
              payload.nickname === artist.name
          );
        const peerProfileTarget: CharacterProfileTarget = {
          id: isPeerGalleryOwner ? artist.id : payload.userId || payload.peerId,
          userId: payload.userId || (isPeerGalleryOwner ? artist.userId : undefined),
          name: isPeerGalleryOwner ? artist.nickname || artist.name : payload.nickname || '관람객',
          buildingName: isPeerGalleryOwner ? artist.buildingName : `${payload.nickname || '관람객'}의 큐브`,
          isUserRoom: isPeerGalleryOwner ? Boolean(artist.isUserRoom) : true,
          bio: isPeerGalleryOwner ? artist.bio : '',
          statement: isPeerGalleryOwner ? artist.statement : '방문을 환영합니다!',
          characterCustom: payload.characterCustom || (isPeerGalleryOwner ? artist.characterCustom : undefined),
        };
        const peerHitBox = registerGalleryCharacterClick(rig.characterGroup, peerProfileTarget);
        const motion = createPeerMotionState(
          payload.x,
          peerY,
          payload.z,
          payload.angle,
          Boolean(payload.isMoving),
          nowPerf,
          payload.sentAt,
          payload.seq,
          payload.vx,
          payload.vz,
          payload.jy,
          payload.vy,
          payload.air
        );
        peer = {
          userId: payload.userId,
          isGuest: isGuestPeer,
          nickname: isGuestPeer ? '관람객' : payload.nickname || '관람객',
          charCustomSig: payload.characterCustom ? JSON.stringify(payload.characterCustom) : '',
          profileTarget: peerProfileTarget,
          hitBox: peerHitBox,
          rig,
          motion,
          curX: payload.x,
          curZ: payload.z,
          walkTime: 0,
          lastSeen: nowPerf,
        };
        remotePeers.set(payload.peerId, peer);
      } else {
        peer.userId = payload.userId || peer.userId;
        if (payload.nickname && payload.nickname !== peer.nickname) {
          peer.nickname = payload.nickname;
          peer.rig.updateNameTag(payload.nickname);
          peer.profileTarget.name = payload.nickname;
        }
        maybeUpgradePeerRig(peer, payload);
        pushPeerMotionSnapshot(peer.motion, payload, 0, nowPerf);
        peer.lastSeen = nowPerf;
      }
    };

    const handlePeerChat = (peerId: string, text: string, senderNickname?: string) => {
      const peer = remotePeers.get(peerId);
      if (peer) {
        peer.rig.showSpeechBubble(text);
      }
      const displaySender = String(senderNickname || peer?.nickname || '관람객').trim() || '관람객';
      emitChatHistoryMessage(`gallery:${normalizeArtistUuid(artist.id)}`, displaySender, text, false);
    };

    const handlePeerLeave = (leftPeerId: string, leftUserId?: string) => {
      if (leftPeerId) {
        const peer = remotePeers.get(leftPeerId);
        if (peer) {
          removePeerFromScene(leftPeerId, peer);
        }
      }
      if (leftUserId) {
        Array.from(remotePeers.entries()).forEach(([peerKey, peer]) => {
          if (peer.userId === leftUserId || peerKey.startsWith(`${leftUserId}-peer-`)) {
            removePeerFromScene(peerKey, peer);
          }
        });
      }
    };

    const resolvedRoomArtistId = normalizeArtistUuid(artist.id);
    const realtimeSync = createRealtimePositionSync({
      roomId: `gallery:${resolvedRoomArtistId}`,
      peerId: `${activeSelfUser?.id || 'guest'}-${peerSessionIdRef.current}`,
      userId: activeSelfUser?.id,
      nickname: resolvedSelfNick,
      characterCustom: activeSelfUser?.characterCustom,
      initialPos: {
        x: charPosRef.current.x,
        y: 0,
        z: charPosRef.current.z,
        angle: charPosRef.current.angle,
        isMoving: false,
      },
      onPeerPosition: handlePeerPosition,
      onPeerChat: handlePeerChat,
      onPeerSponsor: (rec) => {
        callbacksRef.current.onRealtimeSponsorReceived?.(rec);
      },
      onPeerSponsorDelete: (recordId, targetArtistId) => {
        callbacksRef.current.onRealtimeSponsorDeleted?.(recordId, targetArtistId);
      },
      onPeerArtworkChange: (targetArtistId, action, artworkId) => {
        callbacksRef.current.onRealtimeArtworkChanged?.(targetArtistId, action, artworkId);
      },
      onPeerLeave: handlePeerLeave,
    });
    broadcastChatRef.current = realtimeSync.sendChatBubble;
    realtimeSyncRef.current = realtimeSync;

    // 7. Hang Frameless Protruding Artworks on Walls (증분 업데이트 가능: 작품/후원 데이터 도착 시 씬·WebGL·Realtime 파괴 없이 갱신)
    const dynamicContentGroup = new THREE.Group();
    const artworkContentGroup = new THREE.Group();
    const sponsorPropsGroup = new THREE.Group();
    dynamicContentGroup.add(artworkContentGroup);
    dynamicContentGroup.add(sponsorPropsGroup);
    scene.add(dynamicContentGroup);
    const artworkGroupById = new Map<string, THREE.Group>();

    // Shared 3D Artwork Frame Materials (session-cached 화이트 / 우드 / 블랙)
    const { materials: sharedFrameMaterials, shadowLipMat: sharedFrameShadowLipMat } =
      getSharedArtworkFrameAssets(isCustomCube);

    const appendArtworkFrameToGroup = (
      artGroup: THREE.Group,
      artW: number,
      artH: number,
      canvasDepth: number,
      frameStyle: ArtworkFrameStyle = 'none'
    ) => {
      if (!frameStyle || frameStyle === 'none') return;
      const mat = sharedFrameMaterials[frameStyle];
      if (!mat) return;
      const border = Math.max(0.032, Math.min(0.048, Math.min(artW, artH) * 0.048));
      const gap = 0.006; // subtle floater shadow reveal around canvas
      const frameDepth = canvasDepth + 0.014;
      const zCenter = frameDepth * 0.5 + 0.002;
      const outerW = artW + (border + gap) * 2;
      const innerH = artH + gap * 2;

      // Recessed dark floater reveal plate behind canvas
      const lipMesh = new THREE.Mesh(
        new THREE.BoxGeometry(artW + gap * 2, artH + gap * 2, 0.012),
        sharedFrameShadowLipMat
      );
      lipMesh.position.set(0, 0, 0.010);
      artGroup.add(lipMesh);

      const topRail = new THREE.Mesh(new THREE.BoxGeometry(outerW, border, frameDepth), mat);
      topRail.position.set(0, artH * 0.5 + gap + border * 0.5, zCenter);
      topRail.castShadow = true;
      topRail.receiveShadow = true;
      artGroup.add(topRail);

      const botRail = new THREE.Mesh(new THREE.BoxGeometry(outerW, border, frameDepth), mat);
      botRail.position.set(0, -(artH * 0.5 + gap + border * 0.5), zCenter);
      botRail.castShadow = true;
      botRail.receiveShadow = true;
      artGroup.add(botRail);

      const leftRail = new THREE.Mesh(new THREE.BoxGeometry(border, innerH, frameDepth), mat);
      leftRail.position.set(-(artW * 0.5 + gap + border * 0.5), 0, zCenter);
      leftRail.castShadow = true;
      leftRail.receiveShadow = true;
      artGroup.add(leftRail);

      const rightRail = new THREE.Mesh(new THREE.BoxGeometry(border, innerH, frameDepth), mat);
      rightRail.position.set(artW * 0.5 + gap + border * 0.5, 0, zCenter);
      rightRail.castShadow = true;
      rightRail.receiveShadow = true;
      artGroup.add(rightRail);
    };

    // Live 3D Artwork Direct-Wall Placement Preview Rig (mirrors Furniture Direct Placement UX!)
    const artworkPreviewGroup = new THREE.Group();
    artworkPreviewGroup.visible = false;
    scene.add(artworkPreviewGroup);
    let artworkPreviewPickMesh: THREE.Mesh | null = null;
    let artworkPreviewTex: THREE.Texture | null = null;
    let artworkPreviewOutlineMat: THREE.MeshBasicMaterial | null = null;
    let artworkPreviewSignature = '';

    const positionArtworkPreviewOnWall = (
      wall: 'north' | 'south' | 'west',
      wallPosition: number,
      artW: number,
      artH: number,
      wallY?: number
    ) => {
      const WALL_SCALE = GW * 0.35;
      const maxU = Math.max(0.02, GW * 0.5 - artW * 0.5 - 0.08);
      const uCoord = Math.max(-maxU, Math.min(maxU, (wallPosition || 0) * WALL_SCALE));
      const artY = clampArtworkWallY(artH, wallY, GH);
      if (wall === 'north') {
        artworkPreviewGroup.position.set(uCoord, artY, -GD / 2 + 0.008);
        artworkPreviewGroup.rotation.y = 0;
      } else if (wall === 'south') {
        artworkPreviewGroup.position.set(-uCoord, artY, GD / 2 - 0.008);
        artworkPreviewGroup.rotation.y = Math.PI;
      } else {
        artworkPreviewGroup.position.set(-GW / 2 + 0.008, artY, uCoord);
        artworkPreviewGroup.rotation.y = Math.PI / 2;
      }
    };

    const syncArtworkPlacementPreview = () => {
      const { draft, valid } = artworkPlacementRef.current;
      // Restore visibility of any previously hidden static artwork being edited
      artworkGroupById.forEach((grp, id) => {
        grp.visible = !(draft && draft.mode === 'edit' && draft.artwork.id === id);
      });

      if (!draft || isUserRoom || isCafe || isPlaza) {
        artworkPreviewGroup.visible = false;
        artworkPreviewPickMesh = null;
        return;
      }

      const aw = draft.artwork;
      const artW = Math.max(0.1, Math.min(GW - 0.16, aw.widthMeter || 1.2));
      const artH = Math.max(0.1, Math.min(GH - 0.2, aw.heightMeter || 1.5));
      const safeWall: 'north' | 'south' | 'west' =
        aw.wall === 'south' || aw.wall === 'west' ? aw.wall : 'north';
      const frameStyle: ArtworkFrameStyle = aw.frameStyle || 'none';
      const isMusicPreview = isMusicArtworkItem(aw, latestArtistRef.current);
      const sig = `${artW.toFixed(3)}|${artH.toFixed(3)}|${frameStyle}|${isMusicPreview ? 'lp' : 'art'}|${aw.imageUrl || ''}|${aw.musicUrl || ''}`;

      if (sig === artworkPreviewSignature && artworkPreviewGroup.userData.pickMesh) {
        // Restore pick mesh on re-entry for the same artwork so 2nd+ drags always work
        artworkPreviewPickMesh = artworkPreviewGroup.userData.pickMesh as THREE.Mesh;
      } else if (sig !== artworkPreviewSignature) {
        artworkPreviewSignature = sig;
        while (artworkPreviewGroup.children.length > 0) {
          const ch = artworkPreviewGroup.children[0];
          artworkPreviewGroup.remove(ch);
          ch.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.geometry && !m.geometry.userData?.shared) m.geometry.dispose();
            const ms = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
            ms.forEach((mt) => {
              if (
                mt &&
                mt !== sharedFrameMaterials.white &&
                mt !== sharedFrameMaterials.wood &&
                mt !== sharedFrameMaterials.black &&
                mt !== sharedFrameShadowLipMat
              ) {
                const mapTex = (mt as THREE.MeshStandardMaterial).map;
                if (mapTex && !mapTex.userData?.shared) mapTex.dispose();
                mt.dispose();
              }
            });
          });
        }
        if (artworkPreviewTex && !artworkPreviewTex.userData?.shared) {
          artworkPreviewTex.dispose();
        }
        artworkPreviewTex = null;

        const canvasDepth = 0.044;
        if (isMusicPreview) {
          const lpRadius = Math.max(0.14, Math.min(artW, artH) * 0.48);
          const lpDepth = 0.022;
          const lpPlatform =
            aw.musicPlatform || (aw.musicUrl ? parseMusicLink(aw.musicUrl).platform : undefined);
          const lpLabelOpts = {
            title: aw.title || '',
            artistName: latestArtistRef.current.nickname || latestArtistRef.current.name || '',
            platform: lpPlatform,
          };
          const defaultLpTex = getOrCreateSharedLpTexture(
            `default:${lpPlatform || 'lp'}:${lpLabelOpts.title}:${lpLabelOpts.artistName}`,
            null,
            isCustomCube,
            lpLabelOpts
          );
          const lpRimMat = new THREE.MeshStandardMaterial({
            color: 0x161618,
            roughness: 0.28,
            metalness: 0.14,
          });
          const lpFaceMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: defaultLpTex,
            roughness: 0.3,
            metalness: 0.08,
          });
          const lpBaseZ = frameStyle !== 'none' ? canvasDepth + 0.004 : 0.004;
          if (frameStyle !== 'none') {
            const backMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.72 });
            const backBox = new THREE.Mesh(new THREE.BoxGeometry(artW, artH, canvasDepth), backMat);
            backBox.position.set(0, 0, canvasDepth * 0.5 + 0.004);
            artworkPreviewGroup.add(backBox);
            appendArtworkFrameToGroup(artworkPreviewGroup, artW, artH, canvasDepth, frameStyle);
          }
          const lpBody = new THREE.Mesh(new THREE.CylinderGeometry(lpRadius, lpRadius, lpDepth, 48), lpRimMat);
          lpBody.rotation.x = Math.PI / 2;
          lpBody.position.set(0, 0, lpBaseZ + lpDepth * 0.5);
          artworkPreviewGroup.add(lpBody);

          const lpFace = new THREE.Mesh(new THREE.CircleGeometry(lpRadius * 0.992, 48), lpFaceMat);
          lpFace.position.set(0, 0, lpBaseZ + lpDepth + 0.002);
          artworkPreviewGroup.add(lpFace);
          artworkPreviewPickMesh = lpFace;
          artworkPreviewGroup.userData.pickMesh = lpFace;

          if (aw.imageUrl) {
            const loadUrl = aw.imageUrl;
            const expectedSig = sig;
            const applyPreviewLpCover = (imgEl: HTMLImageElement) => {
              const coverTex = getOrCreateSharedLpTexture(
                `cover:${loadUrl}`,
                imgEl,
                isCustomCube,
                lpLabelOpts
              );
              artworkPreviewTex = coverTex;
              lpFaceMat.map = coverTex;
              lpFaceMat.needsUpdate = true;
            };
            const cachedPreviewImg = getCachedArtworkImage(loadUrl);
            if (cachedPreviewImg && cachedPreviewImg.complete && cachedPreviewImg.naturalWidth > 0) {
              applyPreviewLpCover(cachedPreviewImg);
            } else {
              loadArtworkImageDeduped(loadUrl, 'high').then((loadedImg) => {
                if (!loadedImg || isSceneDisposed || artworkPreviewSignature !== expectedSig) return;
                applyPreviewLpCover(loadedImg);
              });
            }
          }
        } else {
          const previewEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.62 });
          const previewFaceMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: getSharedWhitePlaceholderTexture(),
            roughness: 0.42,
          });

          if (aw.imageUrl) {
            const loadUrl = aw.imageUrl;
            const expectedSig = sig;
            const cachedPreviewImg = getCachedArtworkImage(loadUrl);
            if (cachedPreviewImg && cachedPreviewImg.complete && cachedPreviewImg.naturalWidth > 0) {
              const sharedTex = getOrCreateSharedArtworkTexture(loadUrl, cachedPreviewImg, isCustomCube);
              artworkPreviewTex = sharedTex;
              previewFaceMat.map = sharedTex;
              previewFaceMat.needsUpdate = true;
            } else {
              loadArtworkImageDeduped(loadUrl, 'high').then((loadedImg) => {
                if (!loadedImg || isSceneDisposed || artworkPreviewSignature !== expectedSig) return;
                const sharedTex = getOrCreateSharedArtworkTexture(loadUrl, loadedImg, isCustomCube);
                artworkPreviewTex = sharedTex;
                previewFaceMat.map = sharedTex;
                previewFaceMat.needsUpdate = true;
              });
            }
          }

          const cMesh = new THREE.Mesh(
            new THREE.BoxGeometry(artW, artH, canvasDepth),
            [previewEdgeMat, previewEdgeMat, previewEdgeMat, previewEdgeMat, previewFaceMat, previewEdgeMat]
          );
          cMesh.position.set(0, 0, canvasDepth * 0.5 + 0.004);
          artworkPreviewGroup.add(cMesh);
          artworkPreviewPickMesh = cMesh;
          artworkPreviewGroup.userData.pickMesh = cMesh;

          appendArtworkFrameToGroup(artworkPreviewGroup, artW, artH, canvasDepth, frameStyle);
        }

        // Glowing placement outline frame (emerald = installable, rose = overlap/wall full)
        const extraPad = frameStyle === 'none' ? 0.045 : 0.095;
        const outW = artW + extraPad * 2;
        const outH = artH + extraPad * 2;
        const barT = 0.026;
        artworkPreviewOutlineMat = new THREE.MeshBasicMaterial({
          color: valid ? 0x10b981 : 0xf43f5e,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        });
        const mkBar = (bw: number, bh: number, bx: number, by: number) => {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), artworkPreviewOutlineMat!);
          m.position.set(bx, by, canvasDepth + 0.022);
          artworkPreviewGroup.add(m);
        };
        mkBar(outW, barT, 0, outH * 0.5);
        mkBar(outW, barT, 0, -outH * 0.5);
        mkBar(barT, outH, -outW * 0.5, 0);
        mkBar(barT, outH, outW * 0.5, 0);
      } else if (artworkPreviewOutlineMat) {
        artworkPreviewOutlineMat.color.setHex(valid ? 0x10b981 : 0xf43f5e);
      }

      positionArtworkPreviewOnWall(safeWall, aw.wallPosition || 0, artW, artH, aw.wallY);
      artworkPreviewGroup.visible = true;
    };
    syncArtworkPlacementPreviewRef.current = syncArtworkPlacementPreview;
    let artworkBuildGen = 0;
    let propsBuildGen = 0;
    let lastAppliedArtworksKey = '';
    let lastAppliedSponsorsKey = '';
    const propGroups: THREE.Group[] = [];
    const propTagMeshes: THREE.Mesh[] = [];

    interface WallObstacleRect {
      uMin: number;
      uMax: number;
      yMin: number;
      yMax: number;
    }

    let cachedWallObstacleRects: Record<'north' | 'east' | 'south' | 'west', WallObstacleRect[]> = {
      north: [],
      east: [
        { uMin: doorZ - 0.70, uMax: doorZ + 0.70, yMin: 0.0, yMax: 2.52 },
        {
          uMin: posterCenterZ - posterW * 0.5 - 0.11,
          uMax: posterCenterZ + posterW * 0.5 + 0.11,
          yMin: posterY - posterH * 0.5 - 0.11,
          yMax: posterY + posterH * 0.5 + 0.11,
        },
      ],
      south: [],
      west: [],
    };
    let cachedArtworkResolvedCoords = new Map<string, { wall: 'north' | 'east' | 'south' | 'west'; u: number }>();

    const buildWallArtworks = (curArtist: Artist, myArtGen: number) => {
      const wallObstacleRects: Record<'north' | 'east' | 'south' | 'west', WallObstacleRect[]> = {
        north: [],
        east: [
          // Exit door obstacle on East wall
          { uMin: doorZ - 0.70, uMax: doorZ + 0.70, yMin: 0.0, yMax: 2.52 },
          // Centered Artist Profile Poster obstacle on East wall (20% reduced size)
          {
            uMin: posterCenterZ - posterW * 0.5 - 0.11,
            uMax: posterCenterZ + posterW * 0.5 + 0.11,
            yMin: posterY - posterH * 0.5 - 0.11,
            yMax: posterY + posterH * 0.5 + 0.11,
          },
        ],
        south: [],
        west: [],
      };
      const artworkResolvedCoords = new Map<string, { wall: 'north' | 'east' | 'south' | 'west'; u: number }>();
      artworkGroupById.clear();

      if (!isUserRoom && !isCafe && !isPlaza && Array.isArray(curArtist.artworks) && curArtist.artworks.length > 0) {
        preloadArtworkImages(curArtist.artworks);
        const canvasEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.62 });
        const canvasBackShadowMat = new THREE.MeshBasicMaterial({ color: 0xbcb6aa });
        const canvasDepth = 0.044; // 4.4cm frameless protruding canvas depth

        const resolvedLayout = resolveGalleryArtworkLayout(curArtist.artworks, {
          gw: GW,
          gd: GD,
          gh: GH,
          doorZ,
          posterCenterZ,
          posterW,
        });

        curArtist.artworks.forEach((art) => {
        const slot = resolvedLayout.get(art.id);
        const artW = slot ? slot.artW : Math.max(0.1, Math.min(GW - 0.16, art.widthMeter || 1.2));
        const artH = slot ? slot.artH : Math.max(0.1, Math.min(GH - 0.2, art.heightMeter || 1.5));
        const artY = slot ? slot.artY : Math.max(artH * 0.5 + 0.14, Math.min(GH - artH * 0.5 - 0.08, 1.50));
        const effectiveWall: 'north' | 'east' | 'south' | 'west' = slot
          ? slot.wall
          : art.wall === 'north' || art.wall === 'east' || art.wall === 'south' || art.wall === 'west'
          ? art.wall
          : 'north';
        const uCoord = slot ? slot.u : 0;

        artworkResolvedCoords.set(art.id, { wall: effectiveWall, u: uCoord });

        // Record artwork + label card bounding box (with 50% smaller post-it safety padding) so post-its never cover it
        const padU = 0.11;
        const padY = 0.11;
        wallObstacleRects[effectiveWall].push({
          uMin: uCoord - artW * 0.5 - padU,
          uMax: uCoord + artW * 0.5 + padU,
          yMin: artY - artH * 0.5 - 0.16 - padY,
          yMax: artY + artH * 0.5 + padY,
        });

        let pos = new THREE.Vector3(0, artY, 0);
        let rotY = 0;

        // 1.2cm wall clearance keeps artworks & labels crisply proud of every custom wallpaper texture & wainscoting trim
        if (effectiveWall === 'north') {
          pos.set(uCoord, artY, -GD / 2 + 0.012);
          rotY = 0;
        } else if (effectiveWall === 'east') {
          pos.set(GW / 2 - 0.012, artY, uCoord);
          rotY = -Math.PI / 2;
        } else if (effectiveWall === 'south') {
          pos.set(-uCoord, artY, GD / 2 - 0.012);
          rotY = Math.PI;
        } else {
          pos.set(-GW / 2 + 0.012, artY, uCoord);
          rotY = Math.PI / 2;
        }

        const artGroup = new THREE.Group();
        artGroup.position.copy(pos);
        artGroup.rotation.y = rotY;

        // Floating Matte-White Museum Wall Label Card below the frameless artwork (only show if artist wrote title or medium)
        const cleanTitle = (art.title || '').trim();
        const cleanMedium = (art.medium || '').trim();
        if (cleanTitle || cleanMedium) {
          const labelCv = document.createElement('canvas');
          labelCv.width = 256;
          labelCv.height = 80;
          const lbCtx = labelCv.getContext('2d')!;
          lbCtx.fillStyle = '#fcfaf7';
          lbCtx.fillRect(0, 0, 256, 80);
          lbCtx.textAlign = 'center';
          const artistDisplayLabel = curArtist.nickname || curArtist.name;
          if (cleanTitle && cleanMedium) {
            lbCtx.fillStyle = '#292524';
            lbCtx.font = 'bold 17px sans-serif';
            lbCtx.fillText(cleanTitle.slice(0, 18), 128, 30);
            lbCtx.fillStyle = '#78716c';
            lbCtx.font = '13px sans-serif';
            lbCtx.fillText(`${artistDisplayLabel}  •  ${cleanMedium}`, 128, 54);
          } else if (cleanTitle) {
            lbCtx.fillStyle = '#292524';
            lbCtx.font = 'bold 17px sans-serif';
            lbCtx.fillText(cleanTitle.slice(0, 18), 128, 34);
            lbCtx.fillStyle = '#78716c';
            lbCtx.font = '13px sans-serif';
            lbCtx.fillText(artistDisplayLabel, 128, 56);
          } else {
            lbCtx.fillStyle = '#78716c';
            lbCtx.font = '14px sans-serif';
            lbCtx.fillText(`${artistDisplayLabel}  •  ${cleanMedium}`, 128, 46);
          }
          const labelTex = new THREE.CanvasTexture(labelCv);
          if (isCustomCube) {
            labelTex.colorSpace = THREE.SRGBColorSpace;
          }

          const labelY = Math.max(-artY + 0.08, -(artH * 0.5 + 0.115));
          const labelCard = new THREE.Mesh(
            new THREE.PlaneGeometry(0.31, 0.088),
            new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.65 })
          );
          labelCard.position.set(0, labelY, 0.002);
          artGroup.add(labelCard);
        }

        const isLpMusicWork = isMusicArtworkItem(art, curArtist);
        let clickableMesh: THREE.Mesh;

        if (isLpMusicWork) {
          const lpRadius = Math.max(0.14, Math.min(artW, artH) * 0.48);
          const lpDepth = 0.022;
          const lpFrameStyle = art.frameStyle || 'none';
          const lpBaseZ = lpFrameStyle !== 'none' ? canvasDepth + 0.004 : 0.004;
          const lpPlatform =
            art.musicPlatform || (art.musicUrl ? parseMusicLink(art.musicUrl).platform : undefined);
          const lpLabelOpts = {
            title: cleanTitle,
            artistName: curArtist.nickname || curArtist.name || '',
            platform: lpPlatform,
          };

          if (lpFrameStyle !== 'none') {
            // Framed Vinyl Record Shadow-Box (화이트 / 우드 / 블랙)
            const shadowPlate = new THREE.Mesh(
              new THREE.BoxGeometry(Math.max(0.08, artW - 0.012), Math.max(0.08, artH - 0.012), 0.008),
              canvasBackShadowMat
            );
            shadowPlate.position.set(0, 0, 0.004);
            artGroup.add(shadowPlate);

            const matBacking = new THREE.Mesh(
              new THREE.BoxGeometry(artW, artH, canvasDepth),
              new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.72 })
            );
            matBacking.position.set(0, 0, canvasDepth * 0.5 + 0.004);
            matBacking.castShadow = true;
            matBacking.receiveShadow = true;
            artGroup.add(matBacking);
            appendArtworkFrameToGroup(artGroup, artW, artH, canvasDepth, lpFrameStyle);
          } else {
            // Soft circular recessed wall shadow behind pure floating LP vinyl disc
            const circShadow = new THREE.Mesh(
              new THREE.CircleGeometry(lpRadius * 0.99, 40),
              canvasBackShadowMat
            );
            circShadow.position.set(0, -0.008, 0.002);
            artGroup.add(circShadow);
          }

          const defaultLpTex = getOrCreateSharedLpTexture(
            `default:${lpPlatform || 'lp'}:${lpLabelOpts.title}:${lpLabelOpts.artistName}`,
            null,
            isCustomCube,
            lpLabelOpts
          );
          const lpRimMat = new THREE.MeshStandardMaterial({
            color: 0x161618,
            roughness: 0.28,
            metalness: 0.14,
          });
          const lpFaceMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: defaultLpTex,
            roughness: 0.3,
            metalness: 0.08,
          });

          const lpBody = new THREE.Mesh(
            new THREE.CylinderGeometry(lpRadius, lpRadius, lpDepth, 48),
            lpRimMat
          );
          lpBody.rotation.x = Math.PI / 2;
          lpBody.position.set(0, 0, lpBaseZ + lpDepth * 0.5);
          lpBody.castShadow = true;
          lpBody.receiveShadow = true;
          artGroup.add(lpBody);

          const lpFace = new THREE.Mesh(
            new THREE.CircleGeometry(lpRadius * 0.992, 48),
            lpFaceMat
          );
          lpFace.position.set(0, 0, lpBaseZ + lpDepth + 0.002);
          artGroup.add(lpFace);
          clickableMesh = lpFace;

          if (art.imageUrl && art.imageUrl.trim()) {
            const applyLpCover = (imgEl: HTMLImageElement) => {
              const coverTex = getOrCreateSharedLpTexture(
                `cover:${art.imageUrl}`,
                imgEl,
                isCustomCube,
                lpLabelOpts
              );
              lpFaceMat.map = coverTex;
              lpFaceMat.needsUpdate = true;
            };
            const wallPrio = effectiveWall === 'north' ? 'high' : effectiveWall === 'south' ? 'low' : 'auto';
            const cachedImg = getCachedArtworkImage(art.imageUrl);
            if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
              applyLpCover(cachedImg);
            } else {
              loadArtworkImageDeduped(art.imageUrl, wallPrio).then((loadedImg) => {
                if (!loadedImg || isSceneDisposed || myArtGen !== artworkBuildGen) return;
                applyLpCover(loadedImg);
              });
            }
          }
        } else {
          // Subtle recessed shadow plate behind the protruding frameless canvas
          const shadowPlate = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(0.08, artW - 0.012), Math.max(0.08, artH - 0.012), 0.008),
            canvasBackShadowMat
          );
          shadowPlate.position.set(0, 0, 0.004);
          artGroup.add(shadowPlate);

          // Frameless 3D Protruding Canvas Block (테두리 없이 벽에서 살짝 튀어나온 입체 캔버스)
          // Start with shared 1x1 white placeholder map so Three.js compiles USE_MAP once (zero 18-light shader stutter on image arrival)
          const canvasGeo = new THREE.BoxGeometry(artW, artH, canvasDepth);
          const canvasMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: getSharedWhitePlaceholderTexture(),
            roughness: 0.42,
          });
          const applyImgToCanvas = (imgEl: HTMLImageElement) => {
            const tex = getOrCreateSharedArtworkTexture(art.imageUrl, imgEl, isCustomCube);
            canvasMat.map = tex;
            canvasMat.needsUpdate = true;
          };
          const wallPrio = effectiveWall === 'north' ? 'high' : effectiveWall === 'south' ? 'low' : 'auto';
          const cachedImg = getCachedArtworkImage(art.imageUrl);
          if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
            applyImgToCanvas(cachedImg);
          } else if (art.imageUrl) {
            loadArtworkImageDeduped(art.imageUrl, wallPrio).then((loadedImg) => {
              if (!loadedImg || isSceneDisposed || myArtGen !== artworkBuildGen) return;
              applyImgToCanvas(loadedImg);
            });
          }

          const canvasMaterials = [
            canvasEdgeMat, // +X right edge
            canvasEdgeMat, // -X left edge
            canvasEdgeMat, // +Y top edge
            canvasEdgeMat, // -Y bottom edge
            canvasMat,     // +Z front artwork face
            canvasEdgeMat, // -Z back face
          ];
          const canvasMesh = new THREE.Mesh(canvasGeo, canvasMaterials);
          canvasMesh.position.set(0, 0, canvasDepth * 0.5 + 0.004);
          canvasMesh.castShadow = true;
          canvasMesh.receiveShadow = true;
          artGroup.add(canvasMesh);
          clickableMesh = canvasMesh;

          // Optional 3D gallery frame molding (없음 / 화이트 / 우드 / 블랙)
          appendArtworkFrameToGroup(artGroup, artW, artH, canvasDepth, art.frameStyle || 'none');
        }

        const activeDraft = artworkPlacementRef.current.draft;
        if (activeDraft && activeDraft.mode === 'edit' && activeDraft.artwork.id === art.id) {
          artGroup.visible = false;
        }
        artworkGroupById.set(art.id, artGroup);

        artworkContentGroup.add(artGroup);

        clickableObjectsRef.current.push({
          mesh: clickableMesh,
          type: 'artwork',
          data: art,
        });
      });
      }
      return { wallObstacleRects, artworkResolvedCoords };
    };

    // 8. Place True 360° 3D Sculpted Sponsored Props on Floor (bouquet, pot, coffee, paint)
    // Latte art texture is lazily generated & cached only when a coffee prop is actually present in the room.

    const createDetailed3DSponsorProp = (propType: string): THREE.Group => {
      const protoKey = `${isCustomCube ? 'srgb' : 'lin'}:${propType}`;
      const cachedProto = cachedProceduralSponsorPrototypes.get(protoKey);
      if (cachedProto) {
        return cachedProto.clone(true);
      }
      const model = new THREE.Group();

      if (propType === 'coffee') {
        const latteArtTex = getSharedLatteArtTexture(isCustomCube);
        const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.25 });
        const saucerRimMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.3 });
        const ceramicBrownMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.35 });
        const cookieMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 });
        const chipMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 });
        const steamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, roughness: 0.9 });

        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.088, 0.015, 28), porcelainMat);
        saucer.position.y = 0.008;
        model.add(saucer);

        const saucerRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.004, 8, 24), saucerRimMat);
        saucerRing.rotation.x = Math.PI / 2;
        saucerRing.position.y = 0.016;
        model.add(saucerRing);

        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.122, 28), porcelainMat);
        mug.position.y = 0.074;
        model.add(mug);

        const mugLip = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 8, 28), saucerRimMat);
        mugLip.rotation.x = Math.PI / 2;
        mugLip.position.y = 0.135;
        model.add(mugLip);

        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0085, 10, 20), porcelainMat);
        handle.position.set(0.064, 0.076, 0);
        model.add(handle);

        [-0.008, 0.008].forEach((hx) => {
          const hTop = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), ceramicBrownMat);
          hTop.position.set(hx, 0.076, 0.061);
          model.add(hTop);
        });
        const hTip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.018, 10), ceramicBrownMat);
        hTip.rotation.x = Math.PI;
        hTip.position.set(0, 0.066, 0.061);
        model.add(hTip);

        const latteTop = new THREE.Mesh(
          new THREE.CircleGeometry(0.063, 24),
          new THREE.MeshBasicMaterial({ map: latteArtTex })
        );
        latteTop.rotation.x = -Math.PI / 2;
        latteTop.position.y = 0.136;
        model.add(latteTop);

        const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.011, 16), cookieMat);
        cookie.position.set(-0.078, 0.020, 0.044);
        cookie.rotation.z = -0.15;
        model.add(cookie);

        [
          [-0.084, 0.025, 0.040],
          [-0.072, 0.026, 0.050],
        ].forEach(([cx, cy, cz]) => {
          const chip = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), chipMat);
          chip.position.set(cx, cy, cz);
          model.add(chip);
        });

        [
          { y: 0.178, r: 0.014, x: -0.014 },
          { y: 0.214, r: 0.011, x: 0.012 },
          { y: 0.246, r: 0.009, x: -0.006 },
        ].forEach((st) => {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(st.r, 12, 12), steamMat);
          puff.position.set(st.x, st.y, 0);
          model.add(puff);
        });
      } else if (propType === 'pot') {
        const clayDarkMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.78 });
        const clayMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.74 });
        const clayRimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.68 });
        const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
        const leafMats = [
          new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 }),
        ];

        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.084, 0.018, 24), clayDarkMat);
        saucer.position.y = 0.009;
        model.add(saucer);

        const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.062, 0.132, 24), clayMat);
        potBody.position.y = 0.084;
        model.add(potBody);

        const potRim = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.092, 0.028, 24), clayRimMat);
        potRim.position.y = 0.155;
        model.add(potRim);

        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.008, 20), soilMat);
        soil.position.y = 0.170;
        model.add(soil);

        [
          { a: 0.0, pitch: 0.58, h: 0.125, s: 1.0, m: 0 },
          { a: 1.05, pitch: 0.65, h: 0.115, s: 0.9, m: 1 },
          { a: 2.15, pitch: 0.52, h: 0.130, s: 1.05, m: 0 },
          { a: 3.25, pitch: 0.62, h: 0.115, s: 0.9, m: 2 },
          { a: 4.30, pitch: 0.54, h: 0.125, s: 1.0, m: 1 },
          { a: 5.30, pitch: 0.68, h: 0.105, s: 0.85, m: 2 },
        ].forEach((lf) => {
          const leafPivot = new THREE.Group();
          leafPivot.position.set(0, 0.168, 0);
          leafPivot.rotation.y = lf.a;

          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, lf.h, 8), stemMat);
          stem.position.set(0, lf.h * 0.45, lf.h * 0.25);
          stem.rotation.x = 0.42;
          leafPivot.add(stem);

          const leafBlade = new THREE.Mesh(new THREE.SphereGeometry(0.052 * lf.s, 14, 14), leafMats[lf.m]);
          leafBlade.scale.set(1.05, 0.14, 1.38);
          leafBlade.position.set(0, lf.h * 0.92, lf.h * 0.68);
          leafBlade.rotation.x = lf.pitch;
          leafPivot.add(leafBlade);

          model.add(leafPivot);
        });

        const flowerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.14, 8), stemMat);
        flowerStem.position.set(0, 0.23, 0);
        model.add(flowerStem);
        const budWhite = new THREE.Mesh(
          new THREE.SphereGeometry(0.018, 12, 12),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
        );
        budWhite.position.set(0, 0.305, 0);
        model.add(budWhite);
      } else if (propType === 'paint') {
        const standMat = new THREE.MeshStandardMaterial({ color: 0x855328, roughness: 0.72 });
        const birchMat = new THREE.MeshStandardMaterial({ color: 0xdeb887, roughness: 0.65 });
        const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
        const brushWoodMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.55 });
        const blueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });

        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.08), standMat);
        stand.position.set(0, 0.022, -0.025);
        model.add(stand);

        const palettePivot = new THREE.Group();
        palettePivot.position.set(0, 0.125, 0);
        palettePivot.rotation.x = 0.58;
        model.add(palettePivot);

        const paletteBoard = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.014, 28), birchMat);
        paletteBoard.scale.set(1.22, 1.0, 0.90);
        palettePivot.add(paletteBoard);

        const thumbHole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.019, 0.019, 0.016, 16),
          new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.5 })
        );
        thumbHole.position.set(-0.072, 0.001, 0.045);
        palettePivot.add(thumbHole);

        [
          { x: -0.082, z: -0.032, col: 0xef4444 },
          { x: -0.036, z: -0.074, col: 0xfacc15 },
          { x: 0.026, z: -0.078, col: 0x22c55e },
          { x: 0.082, z: -0.044, col: 0x3b82f6 },
          { x: 0.095, z: 0.014, col: 0xa855f7 },
          { x: 0.048, z: 0.062, col: 0xf97316 },
        ].forEach((d) => {
          const dab = new THREE.Mesh(
            new THREE.SphereGeometry(0.018, 14, 14),
            new THREE.MeshStandardMaterial({ color: d.col, roughness: 0.22, metalness: 0.05 })
          );
          dab.scale.set(1.1, 0.52, 1.1);
          dab.position.set(d.x, 0.011, d.z);
          palettePivot.add(dab);
        });

        [
          { rz: 0.62, ry: 0.35, tipCol: 0x3b82f6, yOff: 0.018 },
          { rz: -0.68, ry: -0.25, tipCol: 0xef4444, yOff: 0.028 },
        ].forEach((br) => {
          const brush = new THREE.Group();
          brush.position.set(0, br.yOff, 0);
          brush.rotation.set(Math.PI / 2, br.ry, br.rz);

          const bShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.21, 10), brushWoodMat);
          brush.add(bShaft);
          const bFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.026, 10), ferruleMat);
          bFerrule.position.y = 0.115;
          brush.add(bFerrule);
          const bTip = new THREE.Mesh(
            new THREE.ConeGeometry(0.010, 0.032, 10),
            new THREE.MeshStandardMaterial({ color: br.tipCol, roughness: 0.45 })
          );
          bTip.position.y = 0.144;
          brush.add(bTip);

          palettePivot.add(brush);
        });

        const tubePivot = new THREE.Group();
        tubePivot.position.set(0.055, 0.016, 0.095);
        tubePivot.rotation.set(Math.PI / 2, 0, 0.55);
        const tubeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.075, 12), whiteMat);
        tubePivot.add(tubeBody);
        const tubeBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0145, 0.032, 12), blueMat);
        tubePivot.add(tubeBand);
        const tubeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 10), goldMat);
        tubeCap.position.y = 0.044;
        tubePivot.add(tubeCap);
        model.add(tubePivot);
      } else if (propType === 'teddy') {
        // Fallback 3D plush teddy bear if GLB fails to decode
        const plushMat = new THREE.MeshStandardMaterial({ color: 0xd69e66, roughness: 0.85 });
        const snoutMat = new THREE.MeshStandardMaterial({ color: 0xf3d4b0, roughness: 0.82 });
        const cocoaMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.6 });
        const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.45 });
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 16), plushMat);
        body.scale.set(1.0, 1.12, 0.92);
        body.position.set(0, 0.145, 0);
        model.add(body);
        const belly = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 14), snoutMat);
        belly.scale.set(1.0, 1.05, 0.6);
        belly.position.set(0, 0.14, 0.076);
        model.add(belly);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 16), plushMat);
        head.position.set(0, 0.32, 0.005);
        model.add(head);
        [-1, 1].forEach((side) => {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), plushMat);
          ear.position.set(side * 0.072, 0.395, -0.005);
          model.add(ear);
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), cocoaMat);
          eye.position.set(side * 0.032, 0.335, 0.086);
          model.add(eye);
          const arm = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), plushMat);
          arm.scale.set(0.85, 1.35, 0.85);
          arm.position.set(side * 0.115, 0.185, 0.028);
          arm.rotation.z = side * 0.38;
          model.add(arm);
          const leg = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), plushMat);
          leg.scale.set(0.95, 0.85, 1.35);
          leg.position.set(side * 0.074, 0.052, 0.072);
          model.add(leg);
        });
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), snoutMat);
        muzzle.scale.set(1.15, 0.85, 0.9);
        muzzle.position.set(0, 0.305, 0.085);
        model.add(muzzle);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), cocoaMat);
        nose.position.set(0, 0.314, 0.118);
        model.add(nose);
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 8, 20), ribbonMat);
        bow.rotation.x = Math.PI / 2;
        bow.position.set(0, 0.238, 0.008);
        model.add(bow);
      } else if (propType === 'monstera') {
        // Fallback 3D monstera plant pot if GLB fails to decode
        const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.45 });
        const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.65 });
        const leafMatA = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42 });
        const leafMatB = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42 });
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.092, 0.21, 24), ceramicMat);
        pot.position.y = 0.105;
        model.add(pot);
        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.110, 0.110, 0.01, 20), soilMat);
        soil.position.y = 0.21;
        model.add(soil);
        [
          { a: 0.1, h: 0.34, tilt: 0.46, s: 1.15, m: leafMatA },
          { a: 1.15, h: 0.30, tilt: 0.56, s: 1.0, m: leafMatB },
          { a: 2.2, h: 0.36, tilt: 0.42, s: 1.18, m: leafMatA },
          { a: 3.3, h: 0.29, tilt: 0.58, s: 0.96, m: leafMatB },
          { a: 4.4, h: 0.33, tilt: 0.48, s: 1.1, m: leafMatA },
          { a: 5.35, h: 0.27, tilt: 0.62, s: 0.92, m: leafMatB },
        ].forEach((lf) => {
          const piv = new THREE.Group();
          piv.position.set(0, 0.21, 0);
          piv.rotation.y = lf.a;
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, lf.h, 8), stemMat);
          st.position.set(0, lf.h * 0.46, lf.h * 0.22);
          st.rotation.x = 0.38;
          piv.add(st);
          const blade = new THREE.Mesh(new THREE.SphereGeometry(0.088 * lf.s, 14, 14), lf.m);
          blade.scale.set(1.08, 0.10, 1.32);
          blade.position.set(0, lf.h * 0.90, lf.h * 0.54);
          blade.rotation.x = lf.tilt;
          piv.add(blade);
          model.add(piv);
        });
        model.scale.setScalar(0.8);
      } else if (propType !== 'wreath') {
        // 'bouquet' (3D 축하의 꽃다발)
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        const kraftMat = new THREE.MeshStandardMaterial({ color: 0xc8925a, roughness: 0.8, side: THREE.DoubleSide });
        const laceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
        const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });
        const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.45 });
        const roseMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
        const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45 });
        const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
        const lavenderMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.6 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });

        const stems = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.06, 12), stemMat);
        stems.position.y = 0.03;
        model.add(stems);

        const kraftCone = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.032, 0.21, 24, 1, true), kraftMat);
        kraftCone.position.y = 0.145;
        model.add(kraftCone);

        const laceCone = new THREE.Mesh(new THREE.CylinderGeometry(0.110, 0.038, 0.195, 20, 1, true), laceMat);
        laceCone.position.y = 0.156;
        model.add(laceCone);

        const waist = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.010, 10, 24), ribbonMat);
        waist.rotation.x = Math.PI / 2;
        waist.position.y = 0.088;
        model.add(waist);

        [-1, 1].forEach((side) => {
          const loop = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.006, 8, 16), ribbonMat);
          loop.position.set(side * 0.024, 0.088, 0.050);
          loop.rotation.z = side * 0.3;
          model.add(loop);

          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.064, 0.006), ribbonMat);
          tail.position.set(side * 0.016, 0.056, 0.052);
          tail.rotation.z = side * 0.28;
          model.add(tail);
        });

        // Hero Crimson Center Rose + Pink/Yellow Blooms + Lavender + Eucalyptus Leaves
        const heroRose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), crimsonMat);
        heroRose.position.set(0, 0.258, 0);
        model.add(heroRose);
        const heroInner = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), roseMat);
        heroInner.position.set(0, 0.278, 0.010);
        model.add(heroInner);

        [
          { x: -0.056, y: 0.238, z: 0.026, mat: pinkMat, r: 0.034 },
          { x: 0.058, y: 0.236, z: 0.024, mat: yellowMat, r: 0.033 },
          { x: -0.042, y: 0.235, z: -0.048, mat: yellowMat, r: 0.031 },
          { x: 0.044, y: 0.238, z: -0.046, mat: pinkMat, r: 0.033 },
          { x: 0, y: 0.228, z: 0.062, mat: roseMat, r: 0.030 },
        ].forEach((fl) => {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(fl.r, 14, 14), fl.mat);
          bloom.position.set(fl.x, fl.y, fl.z);
          model.add(bloom);
        });

        [-0.034, 0.034].forEach((lx) => {
          const lav = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.075, 10), lavenderMat);
          lav.position.set(lx, 0.292, -0.025);
          lav.rotation.z = lx > 0 ? -0.18 : 0.18;
          model.add(lav);
        });

        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const euc = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 10), i % 2 === 0 ? stemMat : leafMat);
          euc.scale.set(0.9, 0.25, 1.4);
          euc.position.set(Math.sin(a) * 0.095, 0.225, Math.cos(a) * 0.095);
          euc.rotation.y = a;
          euc.rotation.x = 0.45;
          model.add(euc);
        }
      }

      if (propType === 'wreath') {
        // Grand Standing Congratulatory Wreath (~1.05m tall, built directly without creating/discarding bouquet meshes)
        const woodStandMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.7 });
        const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
        const goldAccentMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.75, roughness: 0.25 });
        const satinRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });
        const bloomMats = [
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.45 }),
        ];

        // 3-legged A-frame easel stand (~0.98m tall)
        [
          { x: -0.17, z: 0.08, rz: -0.18, rx: 0.14 },
          { x: 0.17, z: 0.08, rz: 0.18, rx: 0.14 },
          { x: 0, z: -0.16, rz: 0, rx: -0.26 },
        ].forEach((leg) => {
          const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.96, 10), woodStandMat);
          legMesh.position.set(leg.x * 0.55, 0.47, leg.z * 0.55);
          legMesh.rotation.set(leg.rx, 0, leg.rz);
          model.add(legMesh);
        });

        const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 10), goldAccentMat);
        crossBar.rotation.z = Math.PI / 2;
        crossBar.position.set(0, 0.32, 0.03);
        model.add(crossBar);

        // Large Lower Floral Wreath Ring
        const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.056, 14, 32), foliageMat);
        lowerRing.position.set(0, 0.60, 0.02);
        model.add(lowerRing);

        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), bloomMats[i % bloomMats.length]);
          bloom.position.set(Math.cos(a) * 0.24, 0.60 + Math.sin(a) * 0.24, 0.052 + (i % 2) * 0.014);
          model.add(bloom);

          const lf = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), leafBrightMat);
          lf.scale.set(1.4, 0.3, 0.7);
          lf.position.set(Math.cos(a + 0.19) * 0.27, 0.60 + Math.sin(a + 0.19) * 0.27, 0.025);
          lf.rotation.z = a;
          model.add(lf);
        }

        // Upper Crown Floral Ring
        const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.042, 12, 24), foliageMat);
        upperRing.position.set(0, 0.90, 0.02);
        model.add(upperRing);

        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), bloomMats[(i + 2) % bloomMats.length]);
          bloom.position.set(Math.cos(a) * 0.135, 0.90 + Math.sin(a) * 0.135, 0.048);
          model.add(bloom);
        }

        // Grand Crimson Bow Centerpiece
        [-1, 1].forEach((side) => {
          const bowLoop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 10, 18), satinRedMat);
          bowLoop.position.set(side * 0.048, 0.80, 0.072);
          bowLoop.rotation.z = side * 0.35;
          model.add(bowLoop);
        });

        // Vertical White Congratulatory Silk Ribbon Banners (shared cached CanvasTextures)
        const bannerTextures = getSharedWreathBannerTextures(isCustomCube);
        bannerTextures.forEach((bTex, idx) => {
          const ribbonMat = new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.45 });
          ribbonMat.userData.shared = true;
          const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.48, 0.008), ribbonMat);
          ribbon.position.set(idx === 0 ? -0.078 : 0.078, 0.38, 0.074);
          ribbon.rotation.z = idx === 0 ? 0.06 : -0.06;
          model.add(ribbon);
        });
      }

      const bakedProto = bakeMergedSponsorPrototype(model);
      cachedProceduralSponsorPrototypes.set(protoKey, bakedProto);
      return bakedProto.clone(true);
    };

    const createWallMountedPostitMesh = (
      propItem: any,
      senderNick: string,
      noteText: string,
      slotIdx: number
    ) => {
      const group = new THREE.Group();
      const palette = ['#fef08a', '#fed7aa', '#fbcfe8', '#bfdbfe', '#bbf7d0', '#fde68a'];
      const noteBg = palette[slotIdx % palette.length];
      const prims = getSharedSponsorPrimitives();

      // 50% reduced post-it size (0.28m -> 0.14m), reusing shared geometry & LRU-cached texture material
      const noteMat = getCachedSponsorPostitMaterial(noteBg, senderNick, noteText, isCustomCube);
      const noteMesh = new THREE.Mesh(prims.postitBoxGeo, noteMat);
      noteMesh.userData.isPostitBody = true;
      group.add(noteMesh);

      // Red push-pin at top center (shared geometry & material)
      const pinHead = new THREE.Mesh(prims.postitPinGeo, prims.postitPinMat);
      pinHead.position.set(0, 0.058, 0.008);
      group.add(pinHead);

      // Slight deterministic playful tilt so mosaic feels organic
      group.rotation.z = (((slotIdx * 37) % 11) - 5) * 0.024;
      group.userData = { propData: propItem, hitMesh: noteMesh };
      return group;
    };

    let sharedPropShadowMat: THREE.MeshBasicMaterial | null = null;
    let lastPropTagYaw = Number.NaN;

    const getSponsorGlbTemplate = (propType: string): Promise<THREE.Group | null> => {
      return loadCachedSponsorGlbTemplate(propType).then((tpl) => {
        if (!tpl || isSceneDisposed) return null;
        // 커스텀 큐브(sRGB)와 레거시 카페/광장(NoColorSpace)의 텍스처 색공간만 동기화
        const targetSpace = isCustomCube ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tpl.traverse((child) => {
          const m = child as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            const stdMat = mat as THREE.MeshStandardMaterial;
            if (stdMat?.map && stdMat.map.colorSpace !== targetSpace) {
              stdMat.map.colorSpace = targetSpace;
              stdMat.map.needsUpdate = true;
            }
          });
        });
        return tpl;
      });
    };

    const rebuildDynamicContent = (
      curArtist: Artist,
      curSponsorships: any[],
      artKey: string,
      sponsorKey: string
    ) => {
      if (isSceneDisposed) return;
      const artworksChanged = artKey !== lastAppliedArtworksKey;
      const sponsorsChanged = sponsorKey !== lastAppliedSponsorsKey || artworksChanged;
      if (!artworksChanged && !sponsorsChanged) return;

      // 1) Rebuild wall artworks ONLY when artworks actually change — arriving sponsorships NEVER cancel or restart artwork image downloads!
      if (artworksChanged) {
        lastAppliedArtworksKey = artKey;
        const myArtGen = ++artworkBuildGen;
        clickableObjectsRef.current = clickableObjectsRef.current.filter((o) => o.type !== 'artwork');
        while (artworkContentGroup.children.length > 0) {
          const child = artworkContentGroup.children[0];
          artworkContentGroup.remove(child);
          disposeObject3D(child);
        }
        updatePosterArtworkCount((curArtist.artworks || []).length);
        const built = buildWallArtworks(curArtist, myArtGen);
        cachedWallObstacleRects = built.wallObstacleRects;
        cachedArtworkResolvedCoords = built.artworkResolvedCoords;
        if (isCustomCube) {
          applySrgbToCubeTextures(artworkContentGroup);
        }
      }

      if (!sponsorsChanged) return;
      lastAppliedSponsorsKey = sponsorKey;
      const myPropGen = ++propsBuildGen;

      // 2) Rebuild ONLY sponsored props without ever disturbing mounted wall artworks!
      clickableObjectsRef.current = clickableObjectsRef.current.filter((o) => o.type !== 'prop');
      propGroups.length = 0;
      propTagMeshes.length = 0;
      while (sponsorPropsGroup.children.length > 0) {
        const child = sponsorPropsGroup.children[0];
        sponsorPropsGroup.remove(child);
        disposeObject3D(child);
      }

      const wallObstacleRects = cachedWallObstacleRects;
      const artworkResolvedCoords = cachedArtworkResolvedCoords;

      // Filter to active (<48h) 3D props and sort chronologically (oldest first) so new gifts never shift earlier gifts
      const nowMs = Date.now();
      const orderedSponsorships = isPlaza
        ? []
        : [...(curSponsorships || [])]
            .filter((sp: any) => isSponsorItemActiveOnScene(sp, nowMs))
            .sort((a: any, b: any) => {
              const tA = getSponsorshipTimestampMs(a) ?? 0;
              const tB = getSponsorshipTimestampMs(b) ?? 0;
              return tA - tB;
            });

      const wallNames: Array<'north' | 'east' | 'south' | 'west'> = ['north', 'east', 'south', 'west'];
      const wallPostitCounts: Record<'north' | 'east' | 'south' | 'west', number> = { north: 0, east: 0, south: 0, west: 0 };
      const placedPostitCoords: Record<'north' | 'east' | 'south' | 'west', Array<{ u: number; y: number }>> = {
        north: [],
        east: [],
        south: [],
        west: [],
      };
      const wallFloorCounts: Record<'north' | 'east' | 'south' | 'west', number> = { north: 0, east: 0, south: 0, west: 0 };
      const placedFloorCoords: Array<{ x: number; z: number; radius: number }> = [];

      const getPropFootprintRadius = (propType: string): number => {
        if (propType === 'wreath') return 0.34;
        if (propType === 'monstera') return 0.192;
        if (propType === 'teddy') return 0.23;
        return 0.21;
      };

      const isBlockedByDecorFurniture = (x: number, z: number, radius: number): boolean => {
        if (isCustomCube) {
          if (x >= pbX - 0.30 - radius && x <= pbX + 0.30 + radius && z >= pbZ - 0.34 - radius && z <= pbZ + 0.34 + radius) {
            return true;
          }
        } else if (Math.hypot(x - pbX, z - pbZ) < 0.58 + radius) {
          return true;
        }
        for (let i = 0; i < decorObstacles.length; i++) {
          const ob = decorObstacles[i];
          if (x >= ob.minX - radius && x <= ob.maxX + radius && z >= ob.minZ - radius && z <= ob.maxZ + radius) {
            return true;
          }
        }
        return false;
      };

      // Lock every sponsored floor prop strictly to its target wall & at most 2 rows forward (0.40m ~ 0.86m)
      const allocateFloorPropPos = (
        primaryWall: 'north' | 'east' | 'south' | 'west',
        preferredU: number,
        propType: string
      ): { px: number; pz: number; wall: 'north' | 'east' | 'south' | 'west'; row: number; slotIdx: number } => {
        const radius = getPropFootprintRadius(propType);
        const w = primaryWall;

        const buildWallRowCandidates = (
          wall: 'north' | 'east' | 'south' | 'west',
          rows: Array<{ row: number; wallDist: number; offsetFactor: number }>,
          prefU: number
        ) => {
          const isNS = wall === 'north' || wall === 'south';
          const uMin = isNS ? -(GW / 2 - 0.45) : wall === 'east' ? -0.95 : -(GD / 2 - 0.48);
          const uMax = isNS ? GW / 2 - 0.45 : GD / 2 - 0.45;
          const step = isNS ? 0.56 : wall === 'east' ? 0.54 : 0.56;
          const clampedPref = Math.max(uMin, Math.min(uMax, Number.isFinite(prefU) ? prefU : 0));
          const span = Math.max(0, uMax - uMin);
          const list: Array<{ x: number; z: number; row: number; dist: number; wall: 'north' | 'east' | 'south' | 'west' }> = [];

          for (let r = 0; r < rows.length; r++) {
            const def = rows[r];
            const offset = step * def.offsetFactor;
            const count = Math.max(1, Math.floor((span - offset) / step) + 1);
            const actualSpan = (count - 1) * step;
            const startU = uMin + (span - actualSpan) * 0.5;
            for (let c = 0; c < count; c++) {
              const uVal = Math.max(uMin, Math.min(uMax, Number((startU + c * step).toFixed(3))));
              const px =
                wall === 'north'
                  ? uVal
                  : wall === 'south'
                  ? -uVal
                  : (wall === 'east' ? 1 : -1) * (GW / 2 - def.wallDist);
              const pz = isNS ? (wall === 'north' ? -GD / 2 + def.wallDist : GD / 2 - def.wallDist) : uVal;
              list.push({ x: px, z: pz, row: def.row, dist: Math.abs(uVal - clampedPref), wall });
            }
          }
          return list;
        };

        const fitsAt = (x: number, z: number, padScale: number, padExtra: number, checkFurniture: boolean) => {
          if (checkFurniture && isBlockedByDecorFurniture(x, z, radius * 0.85)) return false;
          for (let i = 0; i < placedFloorCoords.length; i++) {
            const other = placedFloorCoords[i];
            const minD = (radius + other.radius) * padScale + padExtra;
            if (Math.hypot(x - other.x, z - other.z) < minD) return false;
          }
          return true;
        };

        // Strictly max 2 rows forward from the wall: Row 0 (1칸 앞, 0.40m) and Row 1 (2칸 앞, 0.86m)
        const spaciousRows = [
          { row: 0, wallDist: 0.40, offsetFactor: 0 },
          { row: 1, wallDist: 0.86, offsetFactor: 0.5 },
        ];
        // Tight-fit infill still strictly bounded inside the 2-row zone (<= 0.86m)
        const infillRows = [
          { row: 0, wallDist: 0.40, offsetFactor: 0.5 },
          { row: 1, wallDist: 0.86, offsetFactor: 0 },
          { row: 1, wallDist: 0.63, offsetFactor: 0.25 },
        ];

        // Phase 1: Strict zero-overlap on target wall (Rows 0 -> 1 only)
        for (let r = 0; r < spaciousRows.length; r++) {
          const cands = buildWallRowCandidates(w, [spaciousRows[r]], preferredU).sort((a, b) => a.dist - b.dist);
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            if (fitsAt(c.x, c.z, 1.0, 0.10, true)) {
              placedFloorCoords.push({ x: c.x, z: c.z, radius });
              const slotIdx = wallFloorCounts[w]++;
              return { px: c.x, pz: c.z, wall: w, row: c.row, slotIdx };
            }
          }
        }

        // Phase 2: Tighter non-clipping infill still strictly on target wall & within 2 rows (<= 0.86m)
        const allBoundedRows = [...spaciousRows, ...infillRows];
        for (let r = 0; r < allBoundedRows.length; r++) {
          const cands = buildWallRowCandidates(w, [allBoundedRows[r]], preferredU).sort((a, b) => a.dist - b.dist);
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            if (fitsAt(c.x, c.z, 0.72, 0.02, false)) {
              placedFloorCoords.push({ x: c.x, z: c.z, radius });
              const slotIdx = wallFloorCounts[w]++;
              return { px: c.x, pz: c.z, wall: w, row: c.row, slotIdx };
            }
          }
        }

        // Phase 3: Graceful overlap strictly on target wall within 2 rows (0.38m ~ 0.86m max)
        const slotIdx = wallFloorCounts[w]++;
        const isNS = w === 'north' || w === 'south';
        const uMin = isNS ? -(GW / 2 - 0.45) : w === 'east' ? -0.95 : -(GD / 2 - 0.48);
        const uMax = isNS ? GW / 2 - 0.45 : GD / 2 - 0.45;
        const span = Math.max(0.5, uMax - uMin);
        const frac = (slotIdx * 0.6180339887) % 1;
        const uFallback = uMin + frac * span;
        const rowIndex = slotIdx % 2;
        const microJitter = ((((slotIdx * 7) % 5) - 2) * 0.015);
        const wallDist = Math.max(0.36, Math.min(0.86, (rowIndex === 0 ? 0.40 : 0.84) + microJitter));
        const px =
          w === 'north'
            ? uFallback
            : w === 'south'
            ? -uFallback
            : (w === 'east' ? 1 : -1) * (GW / 2 - wallDist);
        const pz = isNS ? (w === 'north' ? -GD / 2 + wallDist : GD / 2 - wallDist) : uFallback;
        placedFloorCoords.push({ x: px, z: pz, radius });
        return { px, pz, wall: w, row: rowIndex, slotIdx };
      };

      const findNonOverlappingPostitPos = (
        primaryWall: 'north' | 'east' | 'south' | 'west',
        slotIdx: number,
        preferredU: number
      ): { wall: 'north' | 'east' | 'south' | 'west'; u: number; y: number } => {
        const candidateY = [1.54, 1.36, 1.72, 1.18, 1.90, 1.00, 2.08, 0.94, 2.26, 2.44];

        const getWallCandidates = (wall: 'north' | 'east' | 'south' | 'west', prefU: number) => {
          const obstacles = wallObstacleRects[wall];
          const isBlockedByObstacle = (u: number, y: number): boolean => {
            for (let i = 0; i < obstacles.length; i++) {
              const ob = obstacles[i];
              if (u >= ob.uMin && u <= ob.uMax && y >= ob.yMin && y <= ob.yMax) return true;
            }
            return false;
          };
          const maxPostitU = Math.max(1.2, (wall === 'north' || wall === 'south' ? GW : GD) * 0.5 - 0.36);
          const valid: Array<{ u: number; y: number; score: number }> = [];
          for (let yi = 0; yi < candidateY.length; yi++) {
            const cy = candidateY[yi];
            for (let u = -maxPostitU; u <= maxPostitU + 0.001; u += 0.18) {
              const cu = Number(u.toFixed(2));
              if (!isBlockedByObstacle(cu, cy)) {
                valid.push({ u: cu, y: cy, score: Math.abs(cu - prefU) + Math.abs(cy - 1.62) * 0.45 });
              }
            }
          }
          valid.sort((a, b) => a.score - b.score);
          return valid;
        };

        // Keep post-it strictly on target wall (never spill to other walls)
        const placed = placedPostitCoords[primaryWall];
        const valid = getWallCandidates(primaryWall, preferredU);
        for (let i = 0; i < valid.length; i++) {
          const c = valid[i];
          let overlaps = false;
          for (let pi = 0; pi < placed.length; pi++) {
            if (Math.abs(c.u - placed[pi].u) < 0.175 && Math.abs(c.y - placed[pi].y) < 0.175) {
              overlaps = true;
              break;
            }
          }
          if (!overlaps) {
            placed.push({ u: c.u, y: c.y });
            return { wall: primaryWall, u: c.u, y: c.y };
          }
        }

        // Crowded graceful overlap fallback strictly on target wall
        if (valid.length > 0) {
          const fb = valid[slotIdx % valid.length];
          const jitterU = (((slotIdx * 13) % 7) - 3) * 0.014;
          const jitterY = (((slotIdx * 17) % 7) - 3) * 0.014;
          return { wall: primaryWall, u: fb.u + jitterU, y: fb.y + jitterY };
        }
        return { wall: primaryWall, u: -2.55, y: 2.85 };
      };

      orderedSponsorships.forEach((prop: any, idx: number) => {
        const propType = String(prop.itemType || prop.type || 'bouquet').trim().toLowerCase();
        if (propType === 'guestbook') return;
        const senderNick = prop.senderNickname || prop.sender || '관람객';
        const matchedArt = !isUserRoom && !isCafe && !isPlaza && prop.artworkId && Array.isArray(curArtist.artworks)
          ? curArtist.artworks.find((a) => a.id === prop.artworkId)
          : undefined;
        const resolvedArt = matchedArt ? artworkResolvedCoords.get(matchedArt.id) : undefined;
        const rawWall = resolvedArt?.wall || prop.wall || matchedArt?.wall;
        const targetWall: 'north' | 'east' | 'south' | 'west' =
          rawWall === 'north' || rawWall === 'east' || rawWall === 'south' || rawWall === 'west'
            ? rawWall
            : wallNames[idx % 3];

        // 1) Wall-mounted Post-it Mosaic (sticks onto room/gallery walls without covering artworks)
        if (propType === 'postit') {
          const wIdx = wallPostitCounts[targetWall]++;
          const preferredU =
            resolvedArt !== undefined
              ? resolvedArt.u
              : matchedArt !== undefined
              ? matchedArt.wallPosition * (targetWall === 'north' || targetWall === 'south' ? GW * 0.35 : GD * 0.35)
              : ((wIdx % 5) - 2) * 0.9;
          const { wall: postitWall, u, y: py } = findNonOverlappingPostitPos(targetWall, wIdx, preferredU);

          const postitGroup = createWallMountedPostitMesh(
            prop,
            senderNick,
            prop.message || prop.note || '응원해요! 💛',
            wIdx
          );

          const wallDepthBump = 0.025 + (wIdx % 3) * 0.002;
          if (postitWall === 'north') {
            postitGroup.position.set(u, py, -GD / 2 + wallDepthBump);
            postitGroup.rotation.y = 0;
          } else if (postitWall === 'east') {
            postitGroup.position.set(GW / 2 - wallDepthBump, py, u);
            postitGroup.rotation.y = -Math.PI / 2;
          } else if (postitWall === 'south') {
            postitGroup.position.set(-u, py, GD / 2 - wallDepthBump);
            postitGroup.rotation.y = Math.PI;
          } else {
            postitGroup.position.set(-GW / 2 + wallDepthBump, py, u);
            postitGroup.rotation.y = Math.PI / 2;
          }

          sponsorPropsGroup.add(postitGroup);
          const postitHitMesh = postitGroup.userData?.hitMesh as THREE.Mesh | undefined;
          if (postitHitMesh) {
            clickableObjectsRef.current.push({
              mesh: postitHitMesh,
              type: 'prop',
              data: prop,
            });
          }
          return;
        }

        // 2) Floor Sponsored Props (multi-row brick-staggered terraces + staggered nameplates)
        const propGroup = new THREE.Group();
        const isWreath = propType === 'wreath';
        const isMonstera = propType === 'monstera';
        const isTeddy = propType === 'teddy';
        const isGlbProp = isMonstera || isTeddy;
        const prims = getSharedSponsorPrimitives();

        if (!sharedPropShadowMat) {
          const shadowTex = new THREE.CanvasTexture(shCanvas);
          shadowTex.userData.shared = true;
          sharedPropShadowMat = new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            depthWrite: false,
          });
          sharedPropShadowMat.userData.shared = true;
        }
        const propShadow = new THREE.Mesh(prims.unitPlaneGeo, sharedPropShadowMat);
        propShadow.scale.set(
          isWreath ? 0.70 : isMonstera ? 0.352 : isTeddy ? 0.40 : 0.36,
          isWreath ? 0.40 : isMonstera ? 0.256 : isTeddy ? 0.28 : 0.22,
          1
        );
        propShadow.rotation.x = -Math.PI / 2;
        propShadow.position.y = 0.01;
        propGroup.add(propShadow);

        // Single shared 12-triangle invisible hitbox for O(1) hover/click raycasting across ALL sponsored floor props
        const hbH = isWreath ? 1.08 : isMonstera ? 0.544 : isTeddy ? 0.46 : 0.36;
        const hbW = isWreath ? 0.56 : isMonstera ? 0.304 : isTeddy ? 0.38 : 0.30;
        const hbD = isWreath ? 0.42 : hbW;
        const hbMesh = new THREE.Mesh(prims.unitBoxGeo, prims.hitboxMat);
        hbMesh.scale.set(hbW, hbH, hbD);
        hbMesh.position.y = hbH * 0.5;
        propGroup.add(hbMesh);

        if (isGlbProp) {
          getSponsorGlbTemplate(propType).then((template) => {
            if (isSceneDisposed || myPropGen !== propsBuildGen) return;
            const instance = template ? template.clone(true) : createDetailed3DSponsorProp(propType);
            propGroup.add(instance);
            propGroup.updateMatrixWorld(true);
          });
        } else {
          const prop3DModel = createDetailed3DSponsorProp(propType);
          propGroup.add(prop3DModel);
        }

        const pTagMat = getCachedSponsorTagMaterial(propType, senderNick, isCustomCube);
        const pTag = new THREE.Mesh(prims.unitPlaneGeo, pTagMat);
        pTag.scale.set(isWreath ? 0.50 : 0.44, isWreath ? 0.13 : 0.115, 1);
        const baseTagY = isWreath ? 1.18 : isMonstera ? 0.64 : isTeddy ? 0.56 : 0.42;
        const spanScale = targetWall === 'north' || targetWall === 'south' ? GW * 0.35 : GD * 0.35;
        const preferredFloorU =
          resolvedArt !== undefined
            ? resolvedArt.u
            : matchedArt !== undefined
            ? matchedArt.wallPosition * spanScale
            : typeof prop.wallPos === 'number' && Number.isFinite(prop.wallPos)
            ? Math.abs(prop.wallPos) <= 1.05
              ? prop.wallPos * spanScale
              : prop.wallPos
            : 0;
        const {
          px,
          pz,
          wall: placedWall,
          row: floorRow,
          slotIdx: wallSlotIdx,
        } = allocateFloorPropPos(targetWall, preferredFloorU, propType);
        pTag.position.y = baseTagY + (wallSlotIdx % 2) * 0.08 + (floorRow % 2) * 0.05;
        propGroup.add(pTag);
        propTagMeshes.push(pTag);

        propGroup.position.set(px, 0, pz);
        // 후원 상품이 항상 배치된 벽면을 등지고 정면(전시장 안쪽)을 바라보도록 회전
        propGroup.rotation.y =
          placedWall === 'east'
            ? -Math.PI / 2
            : placedWall === 'west'
            ? Math.PI / 2
            : placedWall === 'south'
            ? Math.PI
            : 0;

        sponsorPropsGroup.add(propGroup);
        propGroups.push(propGroup);

        // Register ONLY the single lightweight 12-triangle hitbox + tag instead of traversing dozens of sub-meshes
        clickableObjectsRef.current.push({
          mesh: hbMesh,
          type: 'prop',
          data: prop,
        });
        clickableObjectsRef.current.push({
          mesh: pTag,
          type: 'prop',
          data: prop,
        });
      });
      lastPropTagYaw = Number.NaN;
    };

    rebuildDynamicContentRef.current = rebuildDynamicContent;
    rebuildDynamicContent(
      latestArtistRef.current,
      latestSponsorshipsRef.current,
      latestArtworksKeyRef.current,
      latestSponsorsKeyRef.current
    );
    syncArtworkPlacementPreview();

    // Quietly pre-warm sponsor GLB templates (TeddyBear, Monstera) AFTER wall artworks finish downloading so they never compete with artworks!
    const sponsorPrewarmTimer = !isPlaza
      ? window.setTimeout(() => {
          if (isSceneDisposed) return;
          loadCachedSponsorGlbTemplate('teddy');
          loadCachedSponsorGlbTemplate('monstera');
        }, 2200)
      : null;

    // 9. Controls Handlers (including 3D Direct Furniture/Prop & Artwork Wall Drag/Click-to-Place Mode)
    const raycaster = new THREE.Raycaster();
    const hoverRaycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const floorDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const floorHitPoint = new THREE.Vector3();
    let mouseDownPos = { x: 0, y: 0 };
    let dragDistance = 0;
    let isPointerDownOnCanvas = false;
    let lastHoverCheckTime = 0;
    let cachedContainerRect: DOMRect | null = container.getBoundingClientRect();
    let lastHoverCursor = 'grab';
    const hoverTargetsScratch: THREE.Object3D[] = [];
    let draggingDecorItemId: string | null = null;
    let dragDecorOffset = { x: 0, z: 0 };
    let lastDraggedPlacement: CubeDecorPlacement | null = null;
    let isDraggingArtworkPreview = false;
    let dragArtworkWallOffset: { wall: 'north' | 'south' | 'west'; u: number; y: number } | null = null;
    let lastDraggedArtworkSpot: { wall: 'north' | 'south' | 'west'; wallPosition: number; wallY: number } | null = null;

    const computeArtworkSpotFromWallRay = (
      applyOffset = false
    ): { wall: 'north' | 'south' | 'west'; wallPosition: number; wallY: number } | null => {
      const draft = artworkPlacementRef.current.draft;
      if (!draft) return null;
      const wallHits = raycaster.intersectObjects(roomWallMeshes, false);
      if (wallHits.length === 0) return null;
      const hit = wallHits[0];
      const wallId = hit.object.userData?.wallId as CubeDecorWall | undefined;
      if (!wallId || wallId === 'east') return null;
      const artW = Math.max(0.1, Math.min(GW - 0.16, draft.artwork.widthMeter || 1.2));
      const artH = Math.max(0.1, Math.min(GH - 0.2, draft.artwork.heightMeter || 1.5));
      const WALL_SCALE = GW * 0.35;
      const maxU = Math.max(0.02, GW * 0.5 - artW * 0.5 - 0.08);
      const hitU =
        wallId === 'north'
          ? hit.point.x
          : wallId === 'south'
          ? -hit.point.x
          : hit.point.z;
      const sameWallOff = applyOffset && dragArtworkWallOffset && dragArtworkWallOffset.wall === wallId;
      const rawU = sameWallOff ? hitU + dragArtworkWallOffset!.u : hitU;
      const rawY = sameWallOff ? hit.point.y + dragArtworkWallOffset!.y : hit.point.y;
      const clampedU = Math.max(-maxU, Math.min(maxU, rawU));
      const clampedY = clampArtworkWallY(artH, rawY, GH);
      return {
        wall: wallId,
        wallPosition: Number((clampedU / WALL_SCALE).toFixed(3)),
        wallY: clampedY,
      };
    };

    const captureArtworkDragOffsetFromRay = () => {
      const draft = artworkPlacementRef.current.draft;
      if (!draft) {
        dragArtworkWallOffset = null;
        return;
      }
      const wallHits = raycaster.intersectObjects(roomWallMeshes, false);
      if (wallHits.length === 0) {
        dragArtworkWallOffset = null;
        return;
      }
      const hit = wallHits[0];
      const wallId = hit.object.userData?.wallId as CubeDecorWall | undefined;
      if (!wallId || wallId === 'east') {
        dragArtworkWallOffset = null;
        return;
      }
      const hitU = wallId === 'north' ? hit.point.x : wallId === 'south' ? -hit.point.x : hit.point.z;
      const curU =
        wallId === 'north'
          ? artworkPreviewGroup.position.x
          : wallId === 'south'
          ? -artworkPreviewGroup.position.x
          : artworkPreviewGroup.position.z;
      dragArtworkWallOffset = {
        wall: wallId,
        u: curU - hitU,
        y: artworkPreviewGroup.position.y - hit.point.y,
      };
    };

    const getDecorItemIdFromObject = (obj: THREE.Object3D | null): string | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (typeof cur.userData?.decorItemId === 'string') {
          return cur.userData.decorItemId;
        }
        cur = cur.parent;
      }
      return null;
    };

    const setMouseNdcFromClient = (clientX: number, clientY: number): boolean => {
      const rect = cachedContainerRect || (cachedContainerRect = container.getBoundingClientRect());
      if (!rect.width || !rect.height) return false;
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return true;
    };

    const computeDecorPlacementFromRay = (
      itemId: string,
      applyOffset: boolean
    ): CubeDecorPlacement | null => {
      const spec = DECOR_PLACEMENT_SPECS[itemId];
      const root = decorItemRoots.get(itemId);
      if (!spec || !root) return null;
      if (spec.kind === 'wall') {
        const wallHits = raycaster.intersectObjects(roomWallMeshes, false);
        if (wallHits.length === 0) return null;
        const hit = wallHits[0];
        const wallId = (hit.object.userData?.wallId || 'north') as CubeDecorWall;
        return clampDecorPlacement(
          itemId,
          { x: hit.point.x, y: hit.point.y, z: hit.point.z, wall: wallId },
          GW,
          GD,
          GH
        );
      }
      if (!raycaster.ray.intersectPlane(floorDragPlane, floorHitPoint)) return null;
      const targetX = applyOffset ? floorHitPoint.x + dragDecorOffset.x : floorHitPoint.x;
      const targetZ = applyOffset ? floorHitPoint.z + dragDecorOffset.z : floorHitPoint.z;
      return clampDecorPlacement(
        itemId,
        { x: targetX, y: 0, z: targetZ, rotY: root.rotation.y },
        GW,
        GD,
        GH
      );
    };

    let lastDragShadowDirtyAt = 0;
    const applySingleItemLiveTransform = (itemId: string, p: CubeDecorPlacement) => {
      const root = decorItemRoots.get(itemId);
      if (!root) return;
      root.position.set(p.x, p.y ?? 0, p.z);
      root.rotation.y = p.rotY || 0;
      syncPlacementVisuals();
      const nowMs = performance.now();
      if (nowMs - lastDragShadowDirtyAt > 120) {
        lastDragShadowDirtyAt = nowMs;
        markShadowDirty();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (document.activeElement instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }
      dragDistance = 0;
      mouseDownPos = { x: e.clientX, y: e.clientY };
      prevMousePosRef.current = { x: e.clientX, y: e.clientY };

      if (artworkPlacementRef.current.draft && artworkPreviewPickMesh && !isUserRoom && !isCafe && !isPlaza && e.button === 0) {
        if (setMouseNdcFromClient(e.clientX, e.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const awHits = raycaster.intersectObject(artworkPreviewPickMesh, false);
          if (awHits.length > 0) {
            isDraggingArtworkPreview = true;
            lastDraggedArtworkSpot = null;
            captureArtworkDragOffsetFromRay();
            callbacksRef.current.playSfx('click');
            isMouseDownRef.current = false;
            isPointerDownOnCanvas = false;
            container.style.cursor = 'move';
            return;
          }
        }
      }

      if (placementModeRef.current.active && isCustomCube && decorPickMeshes.length > 0 && e.button === 0) {
        if (setMouseNdcFromClient(e.clientX, e.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const decorHits = raycaster.intersectObjects(decorPickMeshes, false);
          if (decorHits.length > 0) {
            const hitId = getDecorItemIdFromObject(decorHits[0].object);
            if (hitId) {
              const root = decorItemRoots.get(hitId);
              const spec = DECOR_PLACEMENT_SPECS[hitId];
              if (root && spec) {
                draggingDecorItemId = hitId;
                lastDraggedPlacement = null;
                placementModeRef.current.selectedId = hitId;
                callbacksRef.current.onSelectDecorItem?.(hitId);
                callbacksRef.current.playSfx('click');
                if (spec.kind === 'floor' && raycaster.ray.intersectPlane(floorDragPlane, floorHitPoint)) {
                  dragDecorOffset = {
                    x: root.position.x - floorHitPoint.x,
                    z: root.position.z - floorHitPoint.z,
                  };
                } else {
                  dragDecorOffset = { x: 0, z: 0 };
                }
                syncPlacementVisuals();
                isMouseDownRef.current = false;
                isPointerDownOnCanvas = false;
                container.style.cursor = 'move';
                return;
              }
            }
          }
        }
      }

      isMouseDownRef.current = true;
      isPointerDownOnCanvas = true;
      container.style.cursor = 'grabbing';
    };

    let lastArtworkMoveEmitAt = 0;
    const handlePointerMove = (e: MouseEvent) => {
      if (isDraggingArtworkPreview && artworkPlacementRef.current.draft) {
        if (setMouseNdcFromClient(e.clientX, e.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const spot = computeArtworkSpotFromWallRay(true);
          if (spot) {
            lastDraggedArtworkSpot = spot;
            const aw = artworkPlacementRef.current.draft.artwork;
            const artW = Math.max(0.1, Math.min(GW - 0.16, aw.widthMeter || 1.2));
            const artH = Math.max(0.1, Math.min(GH - 0.2, aw.heightMeter || 1.5));
            positionArtworkPreviewOnWall(spot.wall, spot.wallPosition, artW, artH, spot.wallY);
            const nowEmit = performance.now();
            if (nowEmit - lastArtworkMoveEmitAt > 40) {
              lastArtworkMoveEmitAt = nowEmit;
              callbacksRef.current.onMoveArtworkPlacement?.(spot.wall, spot.wallPosition, spot.wallY);
            }
          }
        }
        container.style.cursor = 'move';
        return;
      }

      if (draggingDecorItemId && placementModeRef.current.active && isCustomCube) {
        if (setMouseNdcFromClient(e.clientX, e.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const nextP = computeDecorPlacementFromRay(draggingDecorItemId, true);
          if (nextP) {
            lastDraggedPlacement = nextP;
            applySingleItemLiveTransform(draggingDecorItemId, nextP);
          }
        }
        container.style.cursor = 'move';
        return;
      }

      if (isMouseDownRef.current) {
        const deltaX = e.clientX - prevMousePosRef.current.x;
        const deltaY = e.clientY - prevMousePosRef.current.y;
        dragDistance += Math.hypot(deltaX, deltaY);
        prevMousePosRef.current = { x: e.clientX, y: e.clientY };

        cameraOrbitRef.current.yaw -= deltaX * 0.006;
        cameraOrbitRef.current.pitch = Math.max(-1.15, Math.min(0.95, cameraOrbitRef.current.pitch + deltaY * 0.0055));
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheckTime < 55 || keysPressedRef.current.size > 0) return;
      if (document.querySelector('.fixed.inset-0.z-50')) return;
      lastHoverCheckTime = now;

      const rect = cachedContainerRect || (cachedContainerRect = container.getBoundingClientRect());
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        mouse.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        hoverRaycaster.setFromCamera(mouse, camera);

        const setCursorIfChanged = (nextCur: string) => {
          if (lastHoverCursor !== nextCur) {
            lastHoverCursor = nextCur;
            container.style.cursor = nextCur;
          }
        };

        if (artworkPlacementRef.current.draft && !isUserRoom && !isCafe && !isPlaza) {
          const awHits = artworkPreviewPickMesh ? hoverRaycaster.intersectObject(artworkPreviewPickMesh, false) : [];
          setCursorIfChanged(awHits.length > 0 ? 'move' : 'crosshair');
          return;
        }

        if (placementModeRef.current.active && isCustomCube) {
          const dHits = decorPickMeshes.length > 0 ? hoverRaycaster.intersectObjects(decorPickMeshes, false) : [];
          setCursorIfChanged(dHits.length > 0 ? 'move' : placementModeRef.current.selectedId ? 'crosshair' : 'grab');
          return;
        }

        const objs = clickableObjectsRef.current;
        if (objs.length === 0) return;
        hoverTargetsScratch.length = objs.length;
        for (let i = 0; i < objs.length; i++) hoverTargetsScratch[i] = objs[i].mesh;
        const hits = hoverRaycaster.intersectObjects(hoverTargetsScratch, false);
        setCursorIfChanged(hits.length > 0 ? 'pointer' : 'grab');
      }
    };

    const getMaxOrbitDist = () => {
      const mobile = window.innerWidth <= 900 || camera.aspect < 0.95;
      return isPlaza ? (mobile ? 9.0 : 7.8) : mobile ? 5.6 : 5.2;
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraOrbitRef.current.distance = Math.max(
        1.15,
        Math.min(getMaxOrbitDist(), cameraOrbitRef.current.distance + e.deltaY * 0.0022)
      );
      camera.fov = computeCameraFov(cameraOrbitRef.current.distance, camera.aspect);
      camera.updateProjectionMatrix();
    };

    const handleCanvasTapAt = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      // In Artwork Direct Wall Placement Mode, clicking/tapping on North/West/South 3D wall places the artwork there!
      if (artworkPlacementRef.current.draft && !isUserRoom && !isCafe && !isPlaza) {
        const spot = computeArtworkSpotFromWallRay(false);
        if (spot) {
          const aw = artworkPlacementRef.current.draft.artwork;
          const artW = Math.max(0.1, Math.min(GW - 0.16, aw.widthMeter || 1.2));
          const artH = Math.max(0.1, Math.min(GH - 0.2, aw.heightMeter || 1.5));
          positionArtworkPreviewOnWall(spot.wall, spot.wallPosition, artW, artH, spot.wallY);
          callbacksRef.current.onMoveArtworkPlacement?.(spot.wall, spot.wallPosition, spot.wallY);
          callbacksRef.current.playSfx('click');
        }
        return;
      }

      // In Placement Mode, clicking/tapping on empty floor/wall moves the currently selected item right to that spot!
      if (placementModeRef.current.active && isCustomCube) {
        const selId = placementModeRef.current.selectedId;
        if (selId && decorItemRoots.has(selId)) {
          const nextP = computeDecorPlacementFromRay(selId, false);
          if (nextP) {
            applySingleItemLiveTransform(selId, nextP);
            callbacksRef.current.onMoveDecorItem?.(selId, nextP);
            callbacksRef.current.playSfx('click');
          }
        }
        return;
      }

      const objs = clickableObjectsRef.current;
      hoverTargetsScratch.length = objs.length;
      for (let i = 0; i < objs.length; i++) hoverTargetsScratch[i] = objs[i].mesh;
      const intersects = raycaster.intersectObjects(hoverTargetsScratch, false);

      if (intersects.length > 0) {
        const hit = clickableObjectsRef.current.find((o) => o.mesh === intersects[0].object);
        if (hit) {
          callbacksRef.current.playSfx('click');
          if (hit.type === 'artwork') {
            const latestAw =
              latestArtistRef.current?.artworks?.find((aw) => aw.id === hit.data?.id) || hit.data;
            callbacksRef.current.onSelectArtwork(latestAw);
          } else if (hit.type === 'prop') {
            callbacksRef.current.onSelectSponsorProp(hit.data);
          } else if (hit.type === 'guestbook') {
            callbacksRef.current.onOpenGuestbook?.();
          } else if (hit.type === 'door') {
            callbacksRef.current.onExitGallery?.();
          } else if (hit.type === 'poster') {
            callbacksRef.current.onOpenStatement?.();
          } else if (hit.type === 'character') {
            window.dispatchEvent(new CustomEvent('oag-open-char-profile', { detail: hit.data }));
          }
        }
      }
    };

    const handlePointerUp = (e: MouseEvent) => {
      if (isDraggingArtworkPreview) {
        const finalSpot = lastDraggedArtworkSpot;
        isDraggingArtworkPreview = false;
        dragArtworkWallOffset = null;
        lastDraggedArtworkSpot = null;
        container.style.cursor = 'crosshair';
        if (finalSpot) {
          callbacksRef.current.onMoveArtworkPlacement?.(finalSpot.wall, finalSpot.wallPosition, finalSpot.wallY);
        }
        return;
      }

      if (draggingDecorItemId) {
        const movedId = draggingDecorItemId;
        const finalP = lastDraggedPlacement;
        draggingDecorItemId = null;
        lastDraggedPlacement = null;
        container.style.cursor = 'grab';
        if (finalP) {
          callbacksRef.current.onMoveDecorItem?.(movedId, finalP);
        }
        return;
      }

      const wasClick =
        isPointerDownOnCanvas &&
        dragDistance <= 5 &&
        Math.hypot(e.clientX - mouseDownPos.x, e.clientY - mouseDownPos.y) <= 5;

      isMouseDownRef.current = false;
      isPointerDownOnCanvas = false;
      container.style.cursor = 'grab';

      if (!wasClick) return;
      if (e.target instanceof Node && !container.contains(e.target)) return;
      handleCanvasTapAt(e.clientX, e.clientY);
    };

    // Mobile Touch Controls: decor drag (in placement mode), 1-finger camera orbit, 2-finger pinch zoom & tap-to-interact
    let activeOrbitTouchId: number | null = null;
    let orbitTouchPrev = { x: 0, y: 0 };
    let orbitTouchStart = { x: 0, y: 0 };
    let orbitTouchDragDist = 0;
    let pinchStartDist = 0;
    let pinchStartOrbitDist = cameraOrbitRef.current.distance;

    const isIgnoredCanvasTouchTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('.mobile-joystick-zone, button, input, textarea, select, a'));
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (isIgnoredCanvasTouchTarget(e.target)) return;
      if (
        document.activeElement instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        document.activeElement.blur();
      }

      const canvasTouches: Touch[] = [];
      for (let i = 0; i < e.touches.length; i++) {
        if (!isIgnoredCanvasTouchTarget(e.touches[i].target)) {
          canvasTouches.push(e.touches[i]);
        }
      }

      if (canvasTouches.length >= 2) {
        activeOrbitTouchId = null;
        draggingDecorItemId = null;
        isDraggingArtworkPreview = false;
        dragArtworkWallOffset = null;
        pinchStartDist = Math.hypot(
          canvasTouches[0].clientX - canvasTouches[1].clientX,
          canvasTouches[0].clientY - canvasTouches[1].clientY
        );
        pinchStartOrbitDist = cameraOrbitRef.current.distance;
        orbitTouchDragDist = 20;
        return;
      }

      if (canvasTouches.length !== 1) return;
      const t = canvasTouches[0];

      // 0) In Artwork Wall Placement Mode, prioritize dragging the live artwork preview
      if (artworkPlacementRef.current.draft && artworkPreviewPickMesh && !isUserRoom && !isCafe && !isPlaza) {
        if (setMouseNdcFromClient(t.clientX, t.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          if (raycaster.intersectObject(artworkPreviewPickMesh, false).length > 0) {
            e.preventDefault();
            isDraggingArtworkPreview = true;
            lastDraggedArtworkSpot = null;
            captureArtworkDragOffsetFromRay();
            return;
          }
        }
      }

      // 1) In Placement Mode, prioritize dragging an equipped furniture/prop item
      if (placementModeRef.current.active && isCustomCube) {
        if (setMouseNdcFromClient(t.clientX, t.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const decorHits = decorPickMeshes.length > 0 ? raycaster.intersectObjects(decorPickMeshes, false) : [];
          if (decorHits.length > 0) {
            const hitId = getDecorItemIdFromObject(decorHits[0].object);
            const root = hitId ? decorItemRoots.get(hitId) : undefined;
            const spec = hitId ? DECOR_PLACEMENT_SPECS[hitId] : undefined;
            if (hitId && root && spec) {
              e.preventDefault();
              draggingDecorItemId = hitId;
              lastDraggedPlacement = null;
              placementModeRef.current.selectedId = hitId;
              callbacksRef.current.onSelectDecorItem?.(hitId);
              if (spec.kind === 'floor' && raycaster.ray.intersectPlane(floorDragPlane, floorHitPoint)) {
                dragDecorOffset = {
                  x: root.position.x - floorHitPoint.x,
                  z: root.position.z - floorHitPoint.z,
                };
              } else {
                dragDecorOffset = { x: 0, z: 0 };
              }
              syncPlacementVisuals();
              return;
            }
          }
        }
      }

      // 2) Otherwise start 1-finger camera orbit / tap tracking
      pinchStartDist = 0;
      activeOrbitTouchId = t.identifier;
      orbitTouchStart = { x: t.clientX, y: t.clientY };
      orbitTouchPrev = { x: t.clientX, y: t.clientY };
      orbitTouchDragDist = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isDraggingArtworkPreview && e.touches.length === 1) {
        e.preventDefault();
        const t = e.touches[0];
        if (setMouseNdcFromClient(t.clientX, t.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const spot = computeArtworkSpotFromWallRay(true);
          if (spot && artworkPlacementRef.current.draft) {
            lastDraggedArtworkSpot = spot;
            const aw = artworkPlacementRef.current.draft.artwork;
            const artW = Math.max(0.1, Math.min(GW - 0.16, aw.widthMeter || 1.2));
            const artH = Math.max(0.1, Math.min(GH - 0.2, aw.heightMeter || 1.5));
            positionArtworkPreviewOnWall(spot.wall, spot.wallPosition, artW, artH, spot.wallY);
            callbacksRef.current.onMoveArtworkPlacement?.(spot.wall, spot.wallPosition, spot.wallY);
          }
        }
        return;
      }

      if (draggingDecorItemId && e.touches.length === 1) {
        e.preventDefault();
        const t = e.touches[0];
        if (setMouseNdcFromClient(t.clientX, t.clientY)) {
          raycaster.setFromCamera(mouse, camera);
          const nextP = computeDecorPlacementFromRay(draggingDecorItemId, true);
          if (nextP) {
            lastDraggedPlacement = nextP;
            applySingleItemLiveTransform(draggingDecorItemId, nextP);
          }
        }
        return;
      }

      const canvasTouches: Touch[] = [];
      for (let i = 0; i < e.touches.length; i++) {
        if (!isIgnoredCanvasTouchTarget(e.touches[i].target)) {
          canvasTouches.push(e.touches[i]);
        }
      }

      if (canvasTouches.length >= 2 && pinchStartDist > 10) {
        e.preventDefault();
        const curDist = Math.hypot(
          canvasTouches[0].clientX - canvasTouches[1].clientX,
          canvasTouches[0].clientY - canvasTouches[1].clientY
        );
        const scale = pinchStartDist / Math.max(10, curDist);
        cameraOrbitRef.current.distance = Math.max(
          1.15,
          Math.min(getMaxOrbitDist(), pinchStartOrbitDist * scale)
        );
        camera.fov = computeCameraFov(cameraOrbitRef.current.distance, camera.aspect);
        camera.updateProjectionMatrix();
        orbitTouchDragDist += 20;
        return;
      }

      if (activeOrbitTouchId === null) return;
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (t.identifier === activeOrbitTouchId) {
          const dx = t.clientX - orbitTouchPrev.x;
          const dy = t.clientY - orbitTouchPrev.y;
          orbitTouchDragDist += Math.hypot(dx, dy);
          if (orbitTouchDragDist > 3) {
            e.preventDefault();
          }
          orbitTouchPrev = { x: t.clientX, y: t.clientY };
          cameraOrbitRef.current.yaw -= dx * 0.0065;
          cameraOrbitRef.current.pitch = Math.max(-1.15, Math.min(0.95, cameraOrbitRef.current.pitch + dy * 0.0055));
          break;
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (isDraggingArtworkPreview) {
        const finalSpot = lastDraggedArtworkSpot;
        isDraggingArtworkPreview = false;
        dragArtworkWallOffset = null;
        lastDraggedArtworkSpot = null;
        if (finalSpot) {
          callbacksRef.current.onMoveArtworkPlacement?.(finalSpot.wall, finalSpot.wallPosition, finalSpot.wallY);
        }
        return;
      }

      if (draggingDecorItemId) {
        const movedId = draggingDecorItemId;
        const finalP = lastDraggedPlacement;
        draggingDecorItemId = null;
        lastDraggedPlacement = null;
        if (finalP) {
          callbacksRef.current.onMoveDecorItem?.(movedId, finalP);
        }
        return;
      }

      if (pinchStartDist > 0 && e.touches.length < 2) {
        pinchStartDist = 0;
      }

      if (activeOrbitTouchId !== null) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === activeOrbitTouchId) {
            const totalMove = Math.hypot(t.clientX - orbitTouchStart.x, t.clientY - orbitTouchStart.y);
            const wasTap = orbitTouchDragDist <= 10 && totalMove <= 10;
            activeOrbitTouchId = null;
            if (wasTap && e.type === 'touchend') {
              e.preventDefault();
              handleCanvasTapAt(t.clientX, t.clientY);
            }
            break;
          }
        }
      }
    };

    let jumpY = 0;
    let jumpVel = 0;
    let jumpSeq = 0;
    let charFloorY = 0;

    // Smooth, zero-stuck elevation calculation for the 2-story plaza staircase & mezzanine
    const getPlazaFloorElevation = (px: number, pz: number, prevFloorY: number, curJumpY: number): number => {
      if (!isPlaza) return 0;
      const totalY = prevFloorY + curJumpY;
      // 1) Inside the West staircase footprint (x <= -5.08, z from -0.8 to 4.65)
      if (px <= -5.08 && pz >= -0.8 && pz <= 4.65) {
        const stepIdx = Math.min(17, Math.max(0, Math.floor((4.6 - (pz - 0.08)) / 0.30)));
        const stepTopH = (stepIdx + 1) * (3.0 / 18);
        const linearH = Math.max(0, Math.min(3.0, ((4.6 - pz) / 5.4) * 3.0 + 0.167));
        const stairH = Math.min(3.0, Math.max(stepTopH, linearH));
        // Always place the character on top of the stair tread so feet never sink
        if (totalY >= stairH - 0.65 || prevFloorY > 0.02 || pz >= 3.7) {
          return stairH;
        }
      }
      // 2) In the North 2nd-floor mezzanine region (z <= -0.8)
      if (pz <= -0.8) {
        if (totalY >= 2.15 || px <= -5.08) {
          return 3.0;
        }
      }
      return 0;
    };

    const obstacleBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> =
      isPlaza
        ? []
        : isCustomCube
        ? [{ minX: pbX - 0.40, maxX: pbX + 0.40, minZ: pbZ - 0.44, maxZ: pbZ + 0.44 }]
        : [{ minX: pbX - 0.53, maxX: pbX + 0.53, minZ: pbZ - 0.53, maxZ: pbZ + 0.53 }];
    if (isCafe) {
      obstacleBoxes.push(
        { minX: -2.25, maxX: 0.55, minZ: -2.85, maxZ: -1.45 },   // 바리스타 카운터 & 바 스툴
        { minX: -2.65, maxX: -1.25, minZ: -0.45, maxZ: 0.75 },   // 카페 테이블 1
        { minX: -2.65, maxX: -1.25, minZ: 1.15, maxZ: 2.35 },    // 카페 테이블 2
        { minX: 1.25, maxX: 2.65, minZ: 0.25, maxZ: 1.45 },      // 카페 테이블 3 (라운지)
        { minX: 1.50, maxX: 2.40, minZ: -2.95, maxZ: -2.18 }     // 북동쪽 스피커 & 몬스테라 화분
      );
    }
    const staticObstacleCount = obstacleBoxes.length;
    if (!isCafe && decorObstacles.length > 0) {
      obstacleBoxes.push(...decorObstacles);
    }

    let decorSponsorRelayoutTimer: number | null = null;
    applyDecorPlacementsRef.current = (nextDecor) => {
      if (!isCustomCube || decorItemRoots.size === 0) return;
      const nextObstacles = applyCubeDecorPlacements(decorItemRoots, nextDecor, GW, GD, GH);
      decorObstacles.length = 0;
      decorObstacles.push(...nextObstacles);
      obstacleBoxes.length = staticObstacleCount;
      obstacleBoxes.push(...nextObstacles);
      syncPlacementVisuals();
      const nowSh = performance.now();
      if (nowSh - lastDragShadowDirtyAt > 120) {
        lastDragShadowDirtyAt = nowSh;
        markShadowDirty();
      }
      // Debounce floor sponsor re-layout so dragging the 360° rotation slider stays silky 60fps instead of tearing down all sponsor props per 1° tick!
      if (lastAppliedSponsorsKey && !isPlaza) {
        if (decorSponsorRelayoutTimer !== null) {
          window.clearTimeout(decorSponsorRelayoutTimer);
        }
        decorSponsorRelayoutTimer = window.setTimeout(() => {
          decorSponsorRelayoutTimer = null;
          if (isSceneDisposed || !lastAppliedSponsorsKey) return;
          markShadowDirty();
          const prevSponsorsKey = lastAppliedSponsorsKey;
          lastAppliedSponsorsKey = '';
          rebuildDynamicContent(
            latestArtistRef.current,
            latestSponsorshipsRef.current,
            lastAppliedArtworksKey,
            prevSponsorsKey
          );
        }, 220);
      }
    };

    const isPositionBlocked = (nx: number, nz: number, curX: number, curZ: number): boolean => {
      if (isPlaza) {
        const totalY = charFloorY + jumpY;
        // 1) Support columns on 1st floor (only block if moving closer to column center)
        if (charFloorY < 2.0) {
          const cols = [-5.1, 0, 5.1];
          for (let i = 0; i < cols.length; i++) {
            const cx = cols[i];
            const cz = -0.88;
            const dNew = Math.hypot(nx - cx, nz - cz);
            const dCur = Math.hypot(curX - cx, curZ - cz);
            if (dNew < 0.26 && dNew < dCur) return true;
          }
        }
        // 2) Staircase side boundary at x = -5.08 (ONLY checked during horizontal X movement so Z movement can never lock!)
        if (nx !== curX && nz >= -0.8 && nz <= 4.3) {
          const stairHAtZ = Math.max(0, Math.min(3.0, ((4.6 - nz) / 5.4) * 3.0));
          // Walking left from 1F into the side wall of the stairs when too low to step/jump onto that step
          if (curX > -5.08 && nx <= -5.08 && totalY < stairHAtZ - 0.45) {
            return true;
          }
          // Walking right off the stairs through the handrail (unless jumping over or near bottom steps)
          if (curX <= -5.08 && nx > -5.08 && charFloorY > 0.45 && jumpY < 0.25) {
            return true;
          }
        }
        // 3) 2nd-floor balcony railing at z = -0.82 (ONLY checked during southward Z movement on 2F when x > -5.05)
        if (nz !== curZ && charFloorY >= 2.4 && nx > -5.05) {
          if (curZ <= -0.88 && nz > -0.88) {
            return true;
          }
        }
      }
      for (let i = 0; i < obstacleBoxes.length; i++) {
        const b = obstacleBoxes[i];
        if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
          const wasInside = curX >= b.minX && curX <= b.maxX && curZ >= b.minZ && curZ <= b.maxZ;
          if (!wasInside) return true;
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          if (Math.hypot(nx - cx, nz - cz) < Math.hypot(curX - cx, curZ - cz)) return true;
        }
      }
      for (let i = 0; i < propGroups.length; i++) {
        const pg = propGroups[i];
        const dNew = Math.hypot(nx - pg.position.x, nz - pg.position.z);
        const dCur = Math.hypot(curX - pg.position.x, curZ - pg.position.z);
        if (dNew < 0.28 && dNew < dCur) return true;
      }
      // Character-to-character collision (ES5-safe Map.forEach)
      const CHAR_COLLISION_RADIUS = 0.15;
      let blockedByPeer = false;
      remotePeers.forEach((peer) => {
        if (blockedByPeer) return;
        const dNew = Math.hypot(nx - peer.curX, nz - peer.curZ);
        const dCur = Math.hypot(curX - peer.curX, curZ - peer.curZ);
        if (dNew < CHAR_COLLISION_RADIUS && dNew < dCur) blockedByPeer = true;
      });
      if (blockedByPeer) return true;
      return false;
    };

    triggerJumpRef.current = () => {
      if (jumpY <= 0.001) {
        jumpVel = 3.5;
        jumpSeq += 1;
        callbacksRef.current.playSfx('click');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const activeTag = document.activeElement?.tagName;
      if (
        (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) ||
        (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag))
      ) {
        return;
      }
      if (e.key === 'Enter') {
        keysPressedRef.current.clear();
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        triggerJumpRef.current?.();
        return;
      }
      const normKey = normalizeMoveKey(e);
      if (
        normKey === 'w' ||
        normKey === 'a' ||
        normKey === 's' ||
        normKey === 'd' ||
        normKey.startsWith('arrow')
      ) {
        e.preventDefault();
        keysPressedRef.current.add(normKey);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(normalizeMoveKey(e));
    };

    const handleWindowBlur = () => {
      keysPressedRef.current.clear();
    };

    container.addEventListener('mousedown', handlePointerDown);
    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('touchstart', handleTouchStart, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: false });
    window.addEventListener('touchcancel', handleTouchEnd);
    window.addEventListener('mousemove', handlePointerMove, { passive: true });
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    // 10. Animation Loop
    let animationFrameId = 0;
    const clock = new THREE.Clock();
    let walkAnimTime = 0;
    let idleTime = 0;
    let lastSelfShadowScale = -1;
    leftArmGroup.rotation.z = 0.11;
    rightArmGroup.rotation.z = -0.11;
    const reusablePosPayload = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      jy: 0,
      vy: 0,
      air: false,
      jseq: 0,
      angle: 0,
      isMoving: false,
    };

    const animate = () => {
      if (isSceneDisposed || document.hidden) {
        animationFrameId = 0;
        return;
      }
      animationFrameId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      idleTime += dt;

      if (floorSelectGroup.visible) {
        floorRingMat.opacity = 0.65 + Math.sin(idleTime * 5.0) * 0.25;
      }

      if (jumpY > 0 || jumpVel > 0) {
        jumpY += jumpVel * dt;
        jumpVel -= 11.0 * dt;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpVel = 0;
        }
      }
      const isAirborne = jumpY > 0.02;

      // 로그인 캐릭터 · 비로그인 마네킹 이동 속도 100% 동일
      const GALLERY_CHAR_MOVE_SPEED = 1.92;
      const moveSpeed = GALLERY_CHAR_MOVE_SPEED * dt;
      let inputFwd = 0;
      let inputRight = 0;
      const keys = keysPressedRef.current;

      // Strictly 4 cardinal directions (East/West/South/North) — no diagonal movement
      let activeKey = '';
      if (keys.size > 0) {
        keys.forEach((k) => {
          activeKey = k;
        });
      }
      if (activeKey === 'w' || activeKey === 'arrowup') inputFwd = 1;
      else if (activeKey === 's' || activeKey === 'arrowdown') inputFwd = -1;
      else if (activeKey === 'a' || activeKey === 'arrowleft') inputRight = -1;
      else if (activeKey === 'd' || activeKey === 'arrowright') inputRight = 1;

      let moveDirX = 0;
      let moveDirZ = 0;
      let speedScale = 1.0;
      const joy = joystickVectorRef.current;
      const joyMag = Math.hypot(joy.x, joy.y);
      if (joyMag >= 0.1) {
        const yaw = cameraOrbitRef.current.yaw;
        const camFwdX = -Math.sin(yaw);
        const camFwdZ = -Math.cos(yaw);
        const camRightX = Math.cos(yaw);
        const camRightZ = -Math.sin(yaw);
        moveDirX = camFwdX * joy.y + camRightX * joy.x;
        moveDirZ = camFwdZ * joy.y + camRightZ * joy.x;
        speedScale = Math.min(1, joyMag);
      } else if (inputFwd !== 0 || inputRight !== 0) {
        const cardinalYaw = Math.round(cameraOrbitRef.current.yaw / (Math.PI * 0.5)) * (Math.PI * 0.5);
        const camFwdX = -Math.sin(cardinalYaw);
        const camFwdZ = -Math.cos(cardinalYaw);
        const camRightX = Math.cos(cardinalYaw);
        const camRightZ = -Math.sin(cardinalYaw);

        moveDirX = camFwdX * inputFwd + camRightX * inputRight;
        moveDirZ = camFwdZ * inputFwd + camRightZ * inputRight;
      }

      const moveLen = Math.hypot(moveDirX, moveDirZ);
      let isMovingNow = false;
      const prevCharX = charPosRef.current.x;
      const prevCharZ = charPosRef.current.z;

      if (moveLen > 0) {
        isMovingNow = true;
        const ndx = moveDirX / moveLen;
        const ndz = moveDirZ / moveLen;
        const stepSpeed = moveSpeed * speedScale;
        const bound = GW / 2 - 0.42;

        const candX = Math.max(-bound, Math.min(bound, charPosRef.current.x + ndx * stepSpeed));
        if (!isPositionBlocked(candX, charPosRef.current.z, charPosRef.current.x, charPosRef.current.z)) {
          charPosRef.current.x = candX;
        }
        const candZ = Math.max(-bound, Math.min(bound, charPosRef.current.z + ndz * stepSpeed));
        if (!isPositionBlocked(charPosRef.current.x, candZ, charPosRef.current.x, charPosRef.current.z)) {
          charPosRef.current.z = candZ;
        }
        charFloorY = getPlazaFloorElevation(charPosRef.current.x, charPosRef.current.z, charFloorY, jumpY);

        const targetAngle = Math.atan2(ndx, ndz);
        let diff = targetAngle - charPosRef.current.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        charPosRef.current.angle += diff * Math.min(1, dt * 14);
        while (charPosRef.current.angle > Math.PI) charPosRef.current.angle -= Math.PI * 2;
        while (charPosRef.current.angle < -Math.PI) charPosRef.current.angle += Math.PI * 2;

        walkAnimTime += dt * 11;
        const swing = Math.sin(walkAnimTime);
        leftArmGroup.rotation.x = isAirborne ? -0.72 : swing * 0.52;
        rightArmGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.52;
        leftLegGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.58;
        rightLegGroup.rotation.x = isAirborne ? -0.72 : swing * 0.58;
        girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime)) * 0.016);
        girlHeadGroup.rotation.z = swing * 0.03;
      } else {
        const settle = Math.min(1, dt * 12);
        leftArmGroup.rotation.x = isAirborne ? -0.72 : leftArmGroup.rotation.x * (1 - settle);
        rightArmGroup.rotation.x = isAirborne ? 0.72 : rightArmGroup.rotation.x * (1 - settle);
        leftLegGroup.rotation.x = isAirborne ? 0.72 : leftLegGroup.rotation.x * (1 - settle);
        rightLegGroup.rotation.x = isAirborne ? -0.72 : rightLegGroup.rotation.x * (1 - settle);
        girlHeadGroup.rotation.z *= 1 - settle;
        girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.sin(idleTime * 2.2) * 0.004);
      }

      const shadowScale = Math.max(0.55, 1 - jumpY * 0.85);
      if (Math.abs(shadowScale - lastSelfShadowScale) > 0.002) {
        lastSelfShadowScale = shadowScale;
        shadowMesh.scale.set(shadowScale, shadowScale, 1);
      }

      characterGroup.position.x = charPosRef.current.x;
      characterGroup.position.y = charFloorY;
      characterGroup.position.z = charPosRef.current.z;
      characterGroup.rotation.y = charPosRef.current.angle;
      tagMesh.visible = true;
      tagMesh.position.y = (!activeSelfUser ? 0.65 : 0.74) + jumpY;
      tagMesh.rotation.y = cameraOrbitRef.current.yaw - charPosRef.current.angle;
      if (charSpeechBubbleMesh.visible) {
        const selfCubeBubbleMult = Math.max(1.0, Math.min(2.1, cameraOrbitRef.current.distance / 3.2));
        charSpeechBubbleMesh.scale.setScalar(1.4 * selfCubeBubbleMult);
        charSpeechBubbleMesh.position.y = 0.94 + jumpY + (selfCubeBubbleMult - 1.0) * 0.22;
        charSpeechBubbleMesh.rotation.y = cameraOrbitRef.current.yaw - charPosRef.current.angle;
      }
      if (guestbookLabelMesh) {
        guestbookLabelMesh.rotation.y = cameraOrbitRef.current.yaw;
      }
      if (propTagMeshes.length > 0) {
        const camYaw = cameraOrbitRef.current.yaw;
        if (Math.abs(camYaw - lastPropTagYaw) > 0.0005 || Number.isNaN(lastPropTagYaw)) {
          lastPropTagYaw = camYaw;
          for (let pi = 0; pi < propTagMeshes.length; pi++) {
            const pTag = propTagMeshes[pi];
            pTag.rotation.y = camYaw - (pTag.parent ? pTag.parent.rotation.y : 0);
          }
        }
      }

      // 카메라 위치를 타 유저 말풍선 거리 계산 전에 먼저 갱신 (1프레임 지연 제거)
      const camOrbit = cameraOrbitRef.current;
      const charPos = charPosRef.current;
      const rawCamX = charPos.x + Math.sin(camOrbit.yaw) * camOrbit.distance * Math.cos(camOrbit.pitch);
      const rawCamZ = charPos.z + Math.cos(camOrbit.yaw) * camOrbit.distance * Math.cos(camOrbit.pitch);
      const wallMargin = 0.12;
      const camX = Math.max(-GW / 2 + wallMargin, Math.min(GW / 2 - wallMargin, rawCamX));
      const camZ = Math.max(-GD / 2 + wallMargin, Math.min(GD / 2 - wallMargin, rawCamZ));

      const upRatio = camOrbit.pitch < 0 ? Math.min(1, -camOrbit.pitch / 1.15) : 0;
      const portraitRatio = camera.aspect < 1 ? Math.min(1, (1 - camera.aspect) / 0.55) : 0;
      const maxCamY = GH - 0.12;
      const camY =
        camOrbit.pitch < 0
          ? charFloorY + 1.0 - upRatio * 0.58
          : Math.min(maxCamY, charFloorY + 1.0 + Math.sin(camOrbit.pitch) * camOrbit.distance);
      const lookAtY =
        charFloorY +
        (camOrbit.pitch < 0
          ? 0.62 + upRatio * 3.15
          : isPlaza
          ? 1.45 + portraitRatio * 0.75
          : 1.02 + portraitRatio * 0.38);
      const forwardBias =
        !isPlaza && camOrbit.pitch >= 0 ? Math.max(0, Math.min(0.65, (camOrbit.pitch - 0.12) * 1.45)) : 0;
      const lookAtX = charPos.x - Math.sin(camOrbit.yaw) * forwardBias;
      const lookAtZ = charPos.z - Math.cos(camOrbit.yaw) * forwardBias;

      camera.position.set(camX, camY, camZ);
      camera.lookAt(lookAtX, lookAtY, lookAtZ);

      // 65ms (~15Hz) real-time position+jump+velocity sync + 60fps Parabolic Snapshot Interpolation of remote peers
      const safeDt = Math.max(dt, 0.001);
      const charVx = isMovingNow ? Math.max(-3.0, Math.min(3.0, (charPosRef.current.x - prevCharX) / safeDt)) : 0;
      const charVz = isMovingNow ? Math.max(-3.0, Math.min(3.0, (charPosRef.current.z - prevCharZ) / safeDt)) : 0;
      reusablePosPayload.x = charPosRef.current.x;
      reusablePosPayload.y = charFloorY;
      reusablePosPayload.z = charPosRef.current.z;
      reusablePosPayload.vx = charVx;
      reusablePosPayload.vz = charVz;
      reusablePosPayload.jy = jumpY;
      reusablePosPayload.vy = jumpVel;
      reusablePosPayload.air = isAirborne;
      reusablePosPayload.jseq = jumpSeq;
      reusablePosPayload.angle = charPosRef.current.angle;
      reusablePosPayload.isMoving = isMovingNow;
      realtimeSync.sendPositionThrottled(reusablePosPayload);

      const nowPerf = performance.now();
      const peerAirBlend = 1 - Math.exp(-dt * 20);
      remotePeers.forEach((peer, peerId) => {
        if (!realtimeSync.isPeerPresent(peerId) && nowPerf - peer.lastSeen > 15000) {
          removePeerFromScene(peerId, peer);
          return;
        }
        stepPeerMotionState(peer.motion, nowPerf, dt);
        peer.curX = peer.motion.curX;
        peer.curZ = peer.motion.curZ;
        const peerJy = peer.motion.curJy;
        const peerAir = peer.motion.curAirborne;

        peer.rig.characterGroup.position.set(peer.motion.curX, peer.motion.curY, peer.motion.curZ);
        peer.rig.characterGroup.rotation.y = peer.motion.curAngle;
        const peerShadowScale = Math.max(0.55, 1 - peerJy * 0.85);
        if (Math.abs(peer.rig.shadowMesh.scale.x - peerShadowScale) > 0.002) {
          peer.rig.shadowMesh.scale.set(peerShadowScale, peerShadowScale, 1);
        }
        const peerDx = peer.motion.curX - charPosRef.current.x;
        const peerDz = peer.motion.curZ - charPosRef.current.z;
        const isOverlappingGuest =
          Boolean(activeSelfUser) && peer.isGuest && peerDx * peerDx + peerDz * peerDz < 0.28 * 0.28;
        const showPeerTag = !isOverlappingGuest;
        if (peer.rig.tagMesh.visible !== showPeerTag) {
          peer.rig.tagMesh.visible = showPeerTag;
        }
        if (showPeerTag) {
          peer.rig.tagMesh.position.y = (peer.isGuest ? 0.65 : 0.72) + peerJy;
          peer.rig.tagMesh.rotation.y = cameraOrbitRef.current.yaw - peer.motion.curAngle;
        }
        if (peer.rig.charSpeechBubbleMesh.visible) {
          const peerCubeDist = Math.hypot(
            camera.position.x - peer.motion.curX,
            camera.position.y - (peer.motion.curY + peerJy + 0.94),
            camera.position.z - peer.motion.curZ
          );
          const peerCubeBubbleMult = Math.max(1.0, Math.min(2.1, peerCubeDist / 3.2));
          peer.rig.charSpeechBubbleMesh.scale.setScalar(1.4 * peerCubeBubbleMult);
          peer.rig.charSpeechBubbleMesh.position.y = 0.94 + peerJy + (peerCubeBubbleMult - 1.0) * 0.22;
          peer.rig.charSpeechBubbleMesh.rotation.y = cameraOrbitRef.current.yaw - peer.motion.curAngle;
        }

        if (peerAir) {
          peer.rig.leftArmGroup.rotation.x += (-0.72 - peer.rig.leftArmGroup.rotation.x) * peerAirBlend;
          peer.rig.rightArmGroup.rotation.x += (0.72 - peer.rig.rightArmGroup.rotation.x) * peerAirBlend;
          peer.rig.leftLegGroup.rotation.x += (0.72 - peer.rig.leftLegGroup.rotation.x) * peerAirBlend;
          peer.rig.rightLegGroup.rotation.x += (-0.72 - peer.rig.rightLegGroup.rotation.x) * peerAirBlend;
          peer.rig.girlBodyRoot.position.y = peerJy;
        } else if (peer.motion.isMoving) {
          const spdScale = Math.max(0.45, Math.min(1.15, peer.motion.visualSpeed / 2.8));
          peer.walkTime += dt * 11 * spdScale;
          const sw = Math.sin(peer.walkTime);
          const amp = Math.min(1, 0.55 + spdScale * 0.45);
          peer.rig.leftArmGroup.rotation.x = sw * 0.52 * amp;
          peer.rig.rightArmGroup.rotation.x = -sw * 0.52 * amp;
          peer.rig.leftLegGroup.rotation.x = -sw * 0.58 * amp;
          peer.rig.rightLegGroup.rotation.x = sw * 0.58 * amp;
          peer.rig.girlBodyRoot.position.y = peerJy + Math.abs(sw) * 0.016 * amp;
        } else {
          const st = Math.min(1, dt * 12);
          peer.rig.leftArmGroup.rotation.x *= 1 - st;
          peer.rig.rightArmGroup.rotation.x *= 1 - st;
          peer.rig.leftLegGroup.rotation.x *= 1 - st;
          peer.rig.rightLegGroup.rotation.x *= 1 - st;
          peer.rig.girlBodyRoot.position.y = peerJy + Math.sin(idleTime * 2.2) * 0.004;
        }
      });

      renderer.render(scene, camera);
    };

      const handleResize = () => {
        if (!container) return;
        cachedContainerRect = container.getBoundingClientRect();
        const nw = container.clientWidth || window.innerWidth || 1200;
        const nh = container.clientHeight || (window.innerHeight - 64) || 800;
        camera.aspect = nw / Math.max(1, nh);
        camera.fov = computeCameraFov(cameraOrbitRef.current.distance, camera.aspect);
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, nw <= 900 ? 1.25 : 1.5));
        renderer.setSize(nw, nh);
      };
      window.addEventListener('resize', handleResize);

      const handleCaptureCanvas = (ev: Event) => {
        if (isSceneDisposed) return;
        const customEv = ev as CustomEvent<ArtpopCaptureEventDetail>;
        if (!customEv.detail) return;
        try {
          renderer.render(scene, camera);
          customEv.detail.dataUrl = renderer.domElement.toDataURL('image/png');
        } catch {}
      };
      window.addEventListener(CAPTURE_CANVAS_EVENT, handleCaptureCanvas);

      const handleVisibilityChange = () => {
        if (isSceneDisposed) return;
        if (document.hidden) {
          if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
            animationFrameId = 0;
          }
        } else if (!animationFrameId) {
          clock.getDelta();
          animationFrameId = requestAnimationFrame(animate);
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);

      if (!document.hidden) {
        animationFrameId = requestAnimationFrame(animate);
      }

    return () => {
      isSceneDisposed = true;
      rebuildDynamicContentRef.current = null;
      applyWallAndFloorRef.current = null;
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(CAPTURE_CANVAS_EVENT, handleCaptureCanvas);
      if (sharedPropShadowMat) {
        if (sharedPropShadowMat.map) {
          sharedPropShadowMat.map.userData.shared = false;
          sharedPropShadowMat.map.dispose();
        }
        sharedPropShadowMat.userData.shared = false;
        sharedPropShadowMat.dispose();
        sharedPropShadowMat = null;
      }
      disposeSpeechTimer();
      realtimeSync.dispose();
      remotePeers.forEach((peer) => {
        peer.rig.disposeSpeechTimer();
        scene.remove(peer.rig.characterGroup);
        disposeObject3D(peer.rig.characterGroup);
      });
      remotePeers.clear();
      clickableObjectsRef.current = [];
      showSpeechBubbleRef.current = null;
      broadcastChatRef.current = null;
      selfTagUpdaterRef.current = null;
      realtimeSyncRef.current = null;
      selfProfileTargetRef.current = null;
      triggerJumpRef.current = null;
      applyDecorPlacementsRef.current = null;
      syncPlacementVisualsRef.current = null;
      syncArtworkPlacementPreviewRef.current = null;
      redrawWallPosterRef.current = null;
      if (artworkPreviewTex) {
        if (!artworkPreviewTex.userData?.shared) {
          artworkPreviewTex.dispose();
        }
        artworkPreviewTex = null;
      }
      if (isPlaza) {
        // Plaza에서는 scene에 부착되지 않은 posterGroup(CanvasTexture/Geometry/Material)도 누수 없이 해제
        disposeObject3D(posterGroup);
      }
      container.removeEventListener('mousedown', handlePointerDown);
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('resize', handleResize);
      if (sponsorPrewarmTimer !== null) {
        window.clearTimeout(sponsorPrewarmTimer);
      }
      if (decorSponsorRelayoutTimer !== null) {
        window.clearTimeout(decorSponsorRelayoutTimer);
      }
      selfRigUpdaterRef.current = null;
      disposeCustomWallAndFloorMaterials();
      wallMat.dispose();
      floorMat.dispose();
      ceilMat.dispose();
      invisibleWallProxyMat.dispose();
      if (activeWainscotingGroup) {
        scene.remove(activeWainscotingGroup);
        disposeObject3D(activeWainscotingGroup);
        activeWainscotingGroup = null;
      }
      defaultV2Materials.clear();
      interiorV2Group = null;
      lightingV2Handle?.dispose();
      lightingV2Handle = null;
      disposeObject3D(scene);
      charHitGeo.dispose();
      charHitMat.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onWebglContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onWebglContextRestored);
      renderer.renderLists.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      THREE.ColorManagement.enabled = true;
    };
  }, [roomBaseVisualKey, userVisualKey, webglRestoreSeq]);

  // In-place self character rig hot-swap when wardrobe or avatar changes (0ms flicker, zero full Cube rebuild!)
  const prevSelfAvatarKeyRef = useRef(selfAvatarVisualKey);
  useEffect(() => {
    if (!selfAvatarVisualKey || selfAvatarVisualKey === prevSelfAvatarKeyRef.current) {
      prevSelfAvatarKeyRef.current = selfAvatarVisualKey;
      return;
    }
    prevSelfAvatarKeyRef.current = selfAvatarVisualKey;
    if (latestUserRef.current) {
      selfRigUpdaterRef.current?.(latestUserRef.current);
    }
  }, [selfAvatarVisualKey]);

  // Instant zero-flicker 3D overhead nametag, realtime peer nickname, and self profile target sync
  // Placed AFTER the main WebGL scene effect so cube transitions & WebGL restores ALWAYS sync the latest logged-in nickname
  useEffect(() => {
    const nextNick = user
      ? String(user.nickname || user.name || user.id || '').trim() || '회원'
      : '관람객';
    selfTagUpdaterRef.current?.(nextNick);
    realtimeSyncRef.current?.updateNickname(nextNick);
    if (selfProfileTargetRef.current && user) {
      selfProfileTargetRef.current.name = nextNick;
      if (user.buildingName !== undefined) selfProfileTargetRef.current.buildingName = user.buildingName;
      if (user.bio !== undefined) selfProfileTargetRef.current.bio = user.bio;
      if (user.statement !== undefined) selfProfileTargetRef.current.statement = user.statement;
    }
  }, [
    user?.id,
    user?.nickname,
    user?.name,
    user?.buildingName,
    user?.bio,
    user?.statement,
    isGuest,
    roomBaseVisualKey,
    userVisualKey,
    webglRestoreSeq,
  ]);

  // Swap wallpaper (including skirting + 3D wainscoting) & floor in-place with ZERO WebGL teardown or artwork flicker!
  useEffect(() => {
    applyWallAndFloorRef.current?.(activeWallpaperIdForKey, activeFloorIdForKey);
  }, [wallFloorVisualKey, activeWallpaperIdForKey, activeFloorIdForKey]);

  // Incrementally update artworks & sponsored props independently without tearing down WebGL, Realtime, or each other!
  useEffect(() => {
    rebuildDynamicContentRef.current?.(
      latestArtistRef.current,
      latestSponsorshipsRef.current,
      artworksVisualKey,
      sponsorshipsVisualKey
    );
  }, [dynamicContentKey, artworksVisualKey, sponsorshipsVisualKey]);

  // Incrementally update custom furniture/prop placements in-place at 60fps without tearing down WebGL!
  useEffect(() => {
    applyDecorPlacementsRef.current?.(latestArtistRef.current.cubeDecor);
  }, [decorPlacementsVisualKey]);

  // Toggle placement grid & selection ring visibility instantaneously
  useEffect(() => {
    syncPlacementVisualsRef.current?.();
  }, [isDecorPlacementMode, selectedDecorItemId]);

  // Instant live redraw of 3D East-Wall Poster when profile/greeting/cube-name/bio/statement changes
  useEffect(() => {
    redrawWallPosterRef.current?.(latestArtistRef.current);
  }, [wallPosterVisualKey]);

  // Live 3D Artwork Direct Wall Placement preview sync
  useEffect(() => {
    syncArtworkPlacementPreviewRef.current?.();
  }, [artworkPlacementDraft, artworkPlacementValid]);

  // Smoothly face the chosen wall whenever artist enters artwork placement or clicks a wall shortcut button
  useEffect(() => {
    if (!artworkPlacementDraft || !artworkCameraFocusSeq) return;
    const w = artworkPlacementDraft.artwork.wall;
    if (w === 'north') cameraOrbitRef.current.yaw = 0;
    else if (w === 'west') cameraOrbitRef.current.yaw = Math.PI / 2;
    else if (w === 'south') cameraOrbitRef.current.yaw = Math.PI;
    cameraOrbitRef.current.pitch = 0.22;
  }, [artworkCameraFocusSeq]);

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-stone-100">
      <div ref={mountRef} style={{ touchAction: 'none' }} className="w-full h-full cursor-grab" />
      {!artworkPlacementDraft && (
        <MobileJoystickPad vectorRef={joystickVectorRef} onJump={handleMobileJump} />
      )}
    </div>
  );
});
WhiteCube3D.displayName = 'WhiteCube3D';
