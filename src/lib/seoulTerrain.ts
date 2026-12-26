import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createSeoulTerrainCollision,
  REMOVED_B109_LAMP_IDS,
  REMOVED_LANDMARK_BENCH_IDS,
  REMOVED_LANDMARK_PLANT_IDS,
  SeoulBuildingSlot,
  SeoulCollisionData,
  SeoulPlotListData,
  SeoulTerrainCollisionEngine,
  THINNED_B109_TREE_IDS,
} from '@/lib/seoulCollision';

/**
 * Master toggle for ARTPOP Exterior Graphics V2 (daylight lighting, PCFSoftShadowMap,
 * seamless WebP grass/water/panorama textures, Linear Fog, refined cultural-city palette).
 * Set to `false` to immediately revert all exterior rendering changes to the legacy preset.
 */
export const SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED = true;

export interface SeoulLightingJson {
  tested_three_version?: string;
  renderer: {
    toneMapping: string;
    toneMappingExposure: number;
    outputColorSpace: string;
    pixelRatioCap: number;
    shadowMap: string;
  };
  directional: {
    color: string;
    intensity: number;
    offset_xyz: [number, number, number];
    shadowMapSize: number;
    shadowOrthoHalfExtent: number;
    normalBias: number;
    bias: number;
  };
  hemisphere: {
    sky: string;
    ground: string;
    intensity: number;
  };
  ambient?: {
    color: string;
    intensity: number;
  };
  fog?: {
    color: string;
    near: number;
    far: number;
  };
  materials: {
    baseColorTexture?: string;
    normalAndRoughnessTextures?: string;
    lampEmissiveStrength: number;
    grassMetallic: number;
    stoneMetallic: number;
  };
  water: {
    color: string;
    roughness: number;
    metalness: number;
    animatedRoughnessAmplitude: number;
  };
  overview?: {
    shadowOrthoHalfExtent: number;
    offsetMultiplier: number;
    shadowMapSize: number;
    far: number;
  };
  runtime_shadow?: {
    shadowOrthoHalfExtent: number;
    offsetMultiplier: number;
    shadowMapSize: number;
    far: number;
  };
}

export const LEGACY_SEOUL_LIGHTING_JSON: SeoulLightingJson = {
  tested_three_version: '0.169.0',
  renderer: {
    toneMapping: 'ACESFilmicToneMapping',
    toneMappingExposure: 1.22,
    outputColorSpace: 'SRGBColorSpace',
    pixelRatioCap: 1.5,
    shadowMap: 'PCFShadowMap',
  },
  directional: {
    color: '#FFDEA9',
    intensity: 4.3,
    offset_xyz: [-7.5, 8.2, 4.8],
    shadowMapSize: 1024,
    shadowOrthoHalfExtent: 14,
    normalBias: 0.045,
    bias: -0.0003,
  },
  hemisphere: {
    sky: '#D4DFEA',
    ground: '#AD9B80',
    intensity: 2.82,
  },
  materials: {
    baseColorTexture: 'sRGB',
    normalAndRoughnessTextures: 'NoColorSpace',
    lampEmissiveStrength: 1.35,
    grassMetallic: 0,
    stoneMetallic: 0,
  },
  water: {
    color: '#3E82AE',
    roughness: 0.25,
    metalness: 0.08,
    animatedRoughnessAmplitude: 0.025,
  },
  overview: {
    shadowOrthoHalfExtent: 62,
    offsetMultiplier: 7,
    shadowMapSize: 4096,
    far: 220,
  },
  runtime_shadow: {
    shadowOrthoHalfExtent: 16,
    offsetMultiplier: 2,
    shadowMapSize: 2048,
    far: 65,
  },
};

export const V2_SEOUL_LIGHTING_JSON: SeoulLightingJson = {
  tested_three_version: '0.169.0',
  renderer: {
    toneMapping: 'ACESFilmicToneMapping',
    toneMappingExposure: 1.0,
    outputColorSpace: 'SRGBColorSpace',
    pixelRatioCap: 1.5,
    shadowMap: 'PCFSoftShadowMap',
  },
  directional: {
    color: '#FFF3DF',
    intensity: 2.85,
    offset_xyz: [-7.5, 8.9, 4.8], // Exact 45deg elevation, upper-left relative to default camera
    shadowMapSize: 2048,
    shadowOrthoHalfExtent: 14,
    normalBias: 0.02,
    bias: -0.0001,
  },
  hemisphere: {
    sky: '#DFEAF8',
    ground: '#B6BCA0',
    intensity: 1.35,
  },
  ambient: {
    color: '#FFFFFF',
    intensity: 0.28,
  },
  fog: {
    color: '#C4D9E8',
    near: 58,
    far: 185,
  },
  materials: {
    baseColorTexture: 'sRGB',
    normalAndRoughnessTextures: 'NoColorSpace',
    lampEmissiveStrength: 0.65,
    grassMetallic: 0,
    stoneMetallic: 0,
  },
  water: {
    color: '#589DAE',
    roughness: 0.4,
    metalness: 0.0,
    animatedRoughnessAmplitude: 0.015,
  },
  overview: {
    shadowOrthoHalfExtent: 58,
    offsetMultiplier: 7,
    shadowMapSize: 2048,
    far: 220,
  },
  runtime_shadow: {
    shadowOrthoHalfExtent: 14,
    offsetMultiplier: 2,
    shadowMapSize: 2048,
    far: 65,
  },
};

export const DEFAULT_SEOUL_LIGHTING_JSON: SeoulLightingJson = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED
  ? V2_SEOUL_LIGHTING_JSON
  : LEGACY_SEOUL_LIGHTING_JSON;

function resolveThreeToneMapping(name?: string): THREE.ToneMapping {
  switch (name) {
    case 'AgXToneMapping':
      return THREE.AgXToneMapping;
    case 'ACESFilmicToneMapping':
      return THREE.ACESFilmicToneMapping;
    case 'NeutralToneMapping':
      return THREE.NeutralToneMapping;
    case 'LinearToneMapping':
      return THREE.LinearToneMapping;
    case 'NoToneMapping':
      return THREE.NoToneMapping;
    default:
      return THREE.AgXToneMapping;
  }
}

let cachedLightingPromise: Promise<SeoulLightingJson> | null = null;

export function loadSeoulLightingJSON(): Promise<SeoulLightingJson> {
  if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    return Promise.resolve(LEGACY_SEOUL_LIGHTING_JSON);
  }
  if (cachedLightingPromise) return cachedLightingPromise;
  cachedLightingPromise = (async () => {
    try {
      const res = await fetch('/data/ARTPOP_Lighting.json', { cache: 'no-cache' });
      if (!res.ok) return DEFAULT_SEOUL_LIGHTING_JSON;
      const raw = (await res.json()) as Partial<SeoulLightingJson>;
      return {
        ...DEFAULT_SEOUL_LIGHTING_JSON,
        ...raw,
        renderer: { ...DEFAULT_SEOUL_LIGHTING_JSON.renderer, ...(raw.renderer || {}) },
        directional: { ...DEFAULT_SEOUL_LIGHTING_JSON.directional, ...(raw.directional || {}) },
        hemisphere: { ...DEFAULT_SEOUL_LIGHTING_JSON.hemisphere, ...(raw.hemisphere || {}) },
        ambient: {
          ...(DEFAULT_SEOUL_LIGHTING_JSON.ambient || { color: '#FFFFFF', intensity: 0.25 }),
          ...(raw.ambient || {}),
        },
        fog: {
          ...(DEFAULT_SEOUL_LIGHTING_JSON.fog || { color: '#C4D9E8', near: 48, far: 165 }),
          ...(raw.fog || {}),
        },
        materials: { ...DEFAULT_SEOUL_LIGHTING_JSON.materials, ...(raw.materials || {}) },
        water: { ...DEFAULT_SEOUL_LIGHTING_JSON.water, ...(raw.water || {}) },
        overview: { ...DEFAULT_SEOUL_LIGHTING_JSON.overview!, ...(raw.overview || {}) },
        runtime_shadow: { ...DEFAULT_SEOUL_LIGHTING_JSON.runtime_shadow!, ...(raw.runtime_shadow || {}) },
      };
    } catch {
      return DEFAULT_SEOUL_LIGHTING_JSON;
    }
  })();
  return cachedLightingPromise;
}

export interface SeoulLightingRig {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight | null;
  follow: (focusX: number, focusZ: number, force?: boolean, overviewMode?: boolean) => void;
  syncSky: (camX: number, camY: number, camZ: number) => void;
  applySpec: (spec: SeoulLightingJson) => void;
}

/**
 * Shared lightweight WebP exterior texture cache (total 14.36 KB across all 3 files).
 * Han River and Central Fountain share the EXACT same single seoul_water_ripples.webp image resource
 * via independent Texture handles (separate UV repeat & scroll offset, zero duplicate image downloads).
 */
let cachedSeoulGrassTex: THREE.Texture | null = null;
let cachedSeoulSkyPanoTex: THREE.Texture | null = null;
let cachedSeoulWaterPair: { riverTex: THREE.Texture; fountainTex: THREE.Texture } | null = null;
let grassWebpLoaded = false;
let waterWebpLoaded = false;
let skyWebpLoaded = false;
let grassWebpLoading = false;
let waterWebpLoading = false;
let skyWebpLoading = false;

function createFallbackGrassCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ADC072';
  ctx.fillRect(0, 0, 256, 256);
  const patches = [
    ['rgba(142,164,93,0.34)', 42, 56, 62],
    ['rgba(194,208,136,0.36)', 164, 72, 70],
    ['rgba(142,164,93,0.32)', 192, 192, 64],
    ['rgba(194,208,136,0.34)', 74, 184, 58],
  ] as const;
  for (let i = 0; i < patches.length; i++) {
    const [col, x, y, r] = patches[i];
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return cv;
}

function createFallbackWaterCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#D2E7EC';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(248, 253, 255, 0.50)';
  ctx.lineWidth = 5;
  for (let y = 24; y < 256; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(64, y - 9, 128, y);
    ctx.quadraticCurveTo(192, y + 9, 256, y);
    ctx.stroke();
  }
  return cv;
}

function createFallbackSkyPanoCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const W = 1024;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;

  // Exact focused elevation band [-8°, +18°] sky gradient (#78ACE0 -> #83B3E0 -> #C4D9E8)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0.0, '#78ACE0');
  skyGrad.addColorStop(0.32, '#83B3E0');
  skyGrad.addColorStop(0.68, '#C4D9E8');
  skyGrad.addColorStop(1.0, '#829E88');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft static clouds (#F4F3EE)
  const clouds = [
    [120, 250, 96, 48],
    [370, 236, 112, 52],
    [640, 256, 104, 44],
    [870, 232, 116, 52],
  ];
  for (let i = 0; i < clouds.length; i++) {
    const [cx, cy, rx, ry] = clouds[i];
    const cg = ctx.createRadialGradient(cx, cy - ry * 0.2, ry * 0.1, cx, cy, rx);
    cg.addColorStop(0.0, 'rgba(248, 247, 242, 0.85)');
    cg.addColorStop(0.6, 'rgba(244, 243, 238, 0.45)');
    cg.addColorStop(1.0, 'rgba(196, 217, 232, 0.0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3-tier periodic mountain silhouettes matching #B1C5D5 -> #8DA9AE -> #829E88
  const drawRange = (baseY: number, amp: number, f1: number, f2: number, ph: number, col: string) => {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const a = (x / W) * Math.PI * 2;
      const h = (Math.sin(a * f1 + ph) * 0.55 + Math.sin(a * f2 + ph * 1.7) * 0.45 + 1) * 0.5;
      ctx.lineTo(x, baseY - h * amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  };
  drawRange(384, 56, 3, 7, 0.6, '#B1C5D5');
  drawRange(412, 48, 4, 9, 2.0, '#8DA9AE');
  drawRange(444, 44, 5, 11, 3.7, '#829E88');
  return cv;
}

function configureSharedRepeatingSrgbTexture(tex: THREE.Texture): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.shared = true;
  return tex;
}

function upgradeTextureFromWebpUrl(
  url: string,
  targets: THREE.Texture[],
  onLoadedFlag: () => void,
  onDoneFlag: () => void
): void {
  if (typeof Image === 'undefined') {
    onDoneFlag();
    return;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      // Paint directly onto the shared fixed-size CanvasTexture backing so WebGL2 immutable texStorage2D
      // NEVER hits a dimension mismatch or reallocates GPU storage.
      const drawnCanvases = new Set<HTMLCanvasElement>();
      for (let i = 0; i < targets.length; i++) {
        const tex = targets[i];
        const curImg = tex.image as HTMLCanvasElement | undefined;
        if (curImg && typeof curImg.getContext === 'function') {
          if (!drawnCanvases.has(curImg)) {
            const ctx = curImg.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, curImg.width, curImg.height);
              ctx.drawImage(img, 0, 0, curImg.width, curImg.height);
            }
            drawnCanvases.add(curImg);
          }
        } else {
          tex.image = img;
        }
        tex.needsUpdate = true;
      }
      onLoadedFlag();
    }
    onDoneFlag();
  };
  img.onerror = () => {
    console.warn(`[SeoulTerrain] Failed to load ${url}; keeping seamless fallback texture.`);
    onDoneFlag();
  };
  img.src = url;
}

export function getSeoulExteriorGrassTexture(): THREE.Texture {
  if (!cachedSeoulGrassTex) {
    const fb = createFallbackGrassCanvas();
    cachedSeoulGrassTex = configureSharedRepeatingSrgbTexture(
      fb ? new THREE.CanvasTexture(fb) : new THREE.Texture()
    );
  }
  if (!grassWebpLoaded && !grassWebpLoading) {
    grassWebpLoading = true;
    upgradeTextureFromWebpUrl(
      '/textures/worldmap/seoul_grass_tile.webp',
      [cachedSeoulGrassTex],
      () => {
        grassWebpLoaded = true;
      },
      () => {
        grassWebpLoading = false;
      }
    );
  }
  return cachedSeoulGrassTex;
}

export function getSeoulExteriorWaterTextures(): {
  riverTex: THREE.Texture;
  fountainTex: THREE.Texture;
} {
  if (!cachedSeoulWaterPair) {
    const fb = createFallbackWaterCanvas();
    const riverTex = configureSharedRepeatingSrgbTexture(
      fb ? new THREE.CanvasTexture(fb) : new THREE.Texture()
    );
    riverTex.repeat.set(1, 1);

    const fountainTex = configureSharedRepeatingSrgbTexture(
      fb ? new THREE.CanvasTexture(fb) : new THREE.Texture()
    );
    fountainTex.repeat.set(2.2, 2.2);

    cachedSeoulWaterPair = { riverTex, fountainTex };
  }
  if (!waterWebpLoaded && !waterWebpLoading) {
    waterWebpLoading = true;
    // Share the exact same decoded WebP image bitmap between Han River and Central Fountain
    upgradeTextureFromWebpUrl(
      '/textures/worldmap/seoul_water_ripples.webp',
      [cachedSeoulWaterPair.riverTex, cachedSeoulWaterPair.fountainTex],
      () => {
        waterWebpLoaded = true;
      },
      () => {
        waterWebpLoading = false;
      }
    );
  }
  return cachedSeoulWaterPair;
}

export function getSeoulExteriorSkyPanoramaTexture(): THREE.Texture {
  if (!cachedSeoulSkyPanoTex) {
    const fb = createFallbackSkyPanoCanvas();
    const tex = fb ? new THREE.CanvasTexture(fb) : new THREE.Texture();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true;
    cachedSeoulSkyPanoTex = tex;
  }
  if (!skyWebpLoaded && !skyWebpLoading) {
    skyWebpLoading = true;
    upgradeTextureFromWebpUrl(
      '/textures/worldmap/seoul_sky_mountains_pano.webp',
      [cachedSeoulSkyPanoTex],
      () => {
        skyWebpLoaded = true;
      },
      () => {
        skyWebpLoading = false;
      }
    );
  }
  return cachedSeoulSkyPanoTex;
}

export const SEOUL_NON_BUILDING_SATURATION_FACTOR = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED ? 1.0 : 1.03;

function linearChannelToSrgb(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function srgbChannelToLinear(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Luminance-preserving Rec.709 saturation boost on an sRGB hex string or numeric color.
 */
export function boostSrgbHexSaturation(
  hex: string | number,
  factor: number = SEOUL_NON_BUILDING_SATURATION_FACTOR
): string {
  const num =
    typeof hex === 'number'
      ? hex
      : parseInt(String(hex).replace(/^#/, ''), 16);
  if (!Number.isFinite(num)) return typeof hex === 'string' ? hex : '#ffffff';
  const r = ((num >> 16) & 0xff) / 255;
  const g = ((num >> 8) & 0xff) / 255;
  const b = (num & 0xff) / 255;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const nr = Math.round(Math.max(0, Math.min(1, luma + (r - luma) * factor)) * 255);
  const ng = Math.round(Math.max(0, Math.min(1, luma + (g - luma) * factor)) * 255);
  const nb = Math.round(Math.max(0, Math.min(1, luma + (b - luma) * factor)) * 255);
  return `#${((nr << 16) | (ng << 8) | nb).toString(16).padStart(6, '0')}`;
}

/**
 * Luminance-preserving Rec.709 saturation boost on a Three.js linear-space Color.
 */
function boostLinearThreeColorSaturation(
  color: THREE.Color,
  factor: number = SEOUL_NON_BUILDING_SATURATION_FACTOR
): void {
  const sr = linearChannelToSrgb(color.r);
  const sg = linearChannelToSrgb(color.g);
  const sb = linearChannelToSrgb(color.b);
  const luma = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
  const nr = Math.max(0, Math.min(1, luma + (sr - luma) * factor));
  const ng = Math.max(0, Math.min(1, luma + (sg - luma) * factor));
  const nb = Math.max(0, Math.min(1, luma + (sb - luma) * factor));
  color.setRGB(srgbChannelToLinear(nr), srgbChannelToLinear(ng), srgbChannelToLinear(nb));
}

/**
 * Applies exact Rec.709 saturation boost once in-place to a non-building texture map (e.g., meadow/paver/limestone).
 */
function boostTextureSaturationOnce(
  tex: THREE.Texture,
  factor: number = SEOUL_NON_BUILDING_SATURATION_FACTOR
): void {
  if (!tex || tex.userData?.__satBoosted || typeof document === 'undefined') return;
  try {
    const img = tex.image as (HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined);
    const w = img ? ('naturalWidth' in img && img.naturalWidth ? img.naturalWidth : img.width) : 0;
    const h = img ? ('naturalHeight' in img && img.naturalHeight ? img.naturalHeight : img.height) : 0;
    if (!img || !w || !h) return;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const nr = luma + (r - luma) * factor;
      const ng = luma + (g - luma) * factor;
      const nb = luma + (b - luma) * factor;
      d[i] = nr < 0 ? 0 : nr > 255 ? 255 : Math.round(nr);
      d[i + 1] = ng < 0 ? 0 : ng > 255 ? 255 : Math.round(ng);
      d[i + 2] = nb < 0 ? 0 : nb > 255 ? 255 : Math.round(nb);
    }
    ctx.putImageData(imgData, 0, 0);
    tex.image = cv;
    tex.userData = tex.userData || {};
    tex.userData.__satBoosted = true;
    tex.needsUpdate = true;
  } catch {
    // Ignore CORS / headless canvas readback restrictions
  }
}

/**
 * Builds a single ultra-lightweight 360-degree layered mountain ridge ring centered around Seoul.
 * Uses vertex-colored vertical gradient (foothill -> mid-slope -> misty peak) with zero texture overhead.
 */
function createSeoulMountainRingMesh(opts: {
  innerR: number;
  outerR: number;
  baseY: number;
  minPeakH: number;
  maxPeakH: number;
  segments: number;
  seedOffset: number;
  northBias: number;
  baseHex: number;
  midHex: number;
  peakHex: number;
  unlit?: boolean;
}): THREE.Mesh {
  const {
    innerR,
    outerR,
    baseY,
    minPeakH,
    maxPeakH,
    segments,
    seedOffset,
    northBias,
    baseHex,
    midHex,
    peakHex,
    unlit = false,
  } = opts;

  const baseCol = new THREE.Color(boostSrgbHexSaturation(baseHex));
  const midCol = new THREE.Color(boostSrgbHexSaturation(midHex));
  const peakCol = new THREE.Color(boostSrgbHexSaturation(peakHex));
  const tmpCol = new THREE.Color();

  // 4 rings along cross-section: inner base -> inner mid slope -> ridge crest -> outer back drop
  const ringCount = 4;
  const cols = segments + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const colors = new Float32Array(ringCount * cols * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = t * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    // Multi-harmonic natural ridge silhouette (deterministic, smooth, higher Bukhansan peaks toward -Z North)
    const w1 = Math.sin(ang * 3 + seedOffset * 1.1) * 0.5 + 0.5;
    const w2 = Math.sin(ang * 7 - seedOffset * 2.3 + 0.8) * 0.5 + 0.5;
    const w3 = Math.sin(ang * 13 + seedOffset * 3.7 + 1.9) * 0.5 + 0.5;
    const w4 = Math.sin(ang * 21 - seedOffset * 5.1 + 0.4) * 0.5 + 0.5;
    const northBoost = Math.max(0, -sinA) * northBias;
    const rawShape = Math.pow(w1 * 0.42 + w2 * 0.30 + w3 * 0.18 + w4 * 0.10, 1.15);
    const peakH = minPeakH + (maxPeakH - minPeakH) * Math.min(1.18, rawShape + northBoost);
    const ridgeR = innerR + (outerR - innerR) * (0.48 + (w2 - 0.5) * 0.18);
    const r0 = innerR * (0.97 + w3 * 0.06);
    const r1 = r0 + (ridgeR - r0) * 0.55;
    const r2 = ridgeR;
    const r3 = outerR;

    const profileR = [r0, r1, r2, r3];
    const profileY = [baseY - 1.8, baseY + peakH * 0.46, baseY + peakH, baseY - 2.6];

    for (let r = 0; r < ringCount; r++) {
      const idx = r * cols + i;
      positions[idx * 3] = cosA * profileR[r];
      positions[idx * 3 + 1] = profileY[r];
      positions[idx * 3 + 2] = sinA * profileR[r];

      if (r === 0 || r === 3) {
        tmpCol.copy(baseCol);
      } else if (r === 1) {
        tmpCol.copy(midCol);
      } else {
        // Subtle warm sunlit variation on higher peaks
        const crestMix = Math.max(0, Math.min(1, (peakH - minPeakH) / Math.max(1, maxPeakH - minPeakH)));
        tmpCol.copy(midCol).lerp(peakCol, 0.55 + crestMix * 0.45);
      }
      colors[idx * 3] = tmpCol.r;
      colors[idx * 3 + 1] = tmpCol.g;
      colors[idx * 3 + 2] = tmpCol.b;
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let i = 0; i < segments; i++) {
      const a = r * cols + i;
      const b = r * cols + (i + 1);
      const c = (r + 1) * cols + i;
      const d = (r + 1) * cols + (i + 1);
      // Faces point inward toward Seoul center (camera inside ring)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = unlit
    ? new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        fog: false,
      })
    : new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

export function configureSeoulLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  initialFocusX = 0,
  initialFocusZ = 3.0,
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): SeoulLightingRig {
  THREE.ColorManagement.enabled = true;

  let activeSpec: SeoulLightingJson = initialSpec;
  let skyDomeMesh: THREE.Mesh | null = null;

  if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    // V2 Exterior: Single lightweight 1024x512 WebP 360° integrated sky + static clouds + layered mountains panorama
    // mapped to the focused camera elevation band [-8°, +18°] (~7x sharper than full 180° sphere, closed at poles, 0 3D mountain meshes)
    // + Linear Fog (#C4D9E8) blending horizon smoothly.
    const fogColor = activeSpec.fog?.color || '#C4D9E8';
    const fogNear = activeSpec.fog?.near ?? 58;
    const fogFar = activeSpec.fog?.far ?? 185;
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.Fog(fogColor, fogNear, fogFar);

    const buildFocusedSkyDomeGeo = (radius: number): THREE.BufferGeometry => {
      const elevRings = [90, 60, 35, 22, 18, 15, 12, 10, 8, 6, 4, 2, 0, -2, -4, -6, -8, -10, -18, -45, -90];
      const segs = 48;
      const cols = segs + 1;
      const positions = new Float32Array(elevRings.length * cols * 3);
      const uvs = new Float32Array(elevRings.length * cols * 2);
      const indices: number[] = [];
      for (let r = 0; r < elevRings.length; r++) {
        const elev = elevRings[r];
        const phi = ((90 - elev) * Math.PI) / 180;
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);
        const v = Math.max(0.004, Math.min(0.996, (elev + 8) / 26));
        for (let c = 0; c <= segs; c++) {
          const u = c / segs;
          const theta = u * Math.PI * 2;
          const idx = r * cols + c;
          positions[idx * 3] = -radius * Math.cos(theta) * sinP;
          positions[idx * 3 + 1] = radius * cosP;
          positions[idx * 3 + 2] = radius * Math.sin(theta) * sinP;
          uvs[idx * 2] = u;
          uvs[idx * 2 + 1] = v;
        }
      }
      for (let r = 0; r < elevRings.length - 1; r++) {
        for (let c = 0; c < segs; c++) {
          const a = r * cols + c;
          const b = (r + 1) * cols + c;
          const d = r * cols + (c + 1);
          const e = (r + 1) * cols + (c + 1);
          if (r > 0) indices.push(a, b, d);
          if (r < elevRings.length - 2) indices.push(b, e, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeBoundingSphere();
      return geo;
    };

    const skyTex = getSeoulExteriorSkyPanoramaTexture();
    const skyDome = new THREE.Mesh(
      buildFocusedSkyDomeGeo(340),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    skyDome.name = 'SEOUL_SKY_MOUNTAINS_PANO';
    skyDome.rotation.y = 0;
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -10;
    scene.add(skyDome);
    skyDomeMesh = skyDome;
  } else {
    // Legacy fallback: procedural canvas sky dome + 3D mountain rings + FogExp2
    scene.background = new THREE.Color(boostSrgbHexSaturation(0xbdd7ec));
    scene.fog = new THREE.FogExp2(boostSrgbHexSaturation(0xe5e3d6), 0.0022);
    if (typeof document !== 'undefined') {
      const skyCv = document.createElement('canvas');
      skyCv.width = 1024;
      skyCv.height = 512;
      const sCtx = skyCv.getContext('2d');
      if (sCtx) {
        const grad = sCtx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0.0, boostSrgbHexSaturation('#4f8fd1'));
        grad.addColorStop(0.18, boostSrgbHexSaturation('#73b0e4'));
        grad.addColorStop(0.35, boostSrgbHexSaturation('#a9d2f2'));
        grad.addColorStop(0.46, boostSrgbHexSaturation('#dce8ef'));
        grad.addColorStop(0.515, boostSrgbHexSaturation('#f7e6c8'));
        grad.addColorStop(0.57, boostSrgbHexSaturation('#d4e0dc'));
        grad.addColorStop(1.0, boostSrgbHexSaturation('#8eafaa'));
        sCtx.fillStyle = grad;
        sCtx.fillRect(0, 0, 1024, 512);

        const sunGrad = sCtx.createRadialGradient(210, 232, 8, 210, 232, 165);
        sunGrad.addColorStop(0.0, 'rgba(255, 249, 224, 0.72)');
        sunGrad.addColorStop(0.35, 'rgba(255, 236, 194, 0.32)');
        sunGrad.addColorStop(1.0, 'rgba(255, 236, 194, 0.0)');
        sCtx.fillStyle = sunGrad;
        sCtx.fillRect(0, 40, 420, 360);

        const cloudClusters = [
          { x: 110, y: 158, rx: 86, ry: 22 },
          { x: 280, y: 122, rx: 98, ry: 25 },
          { x: 430, y: 172, rx: 78, ry: 20 },
          { x: 565, y: 138, rx: 112, ry: 27 },
          { x: 725, y: 164, rx: 90, ry: 22 },
          { x: 875, y: 130, rx: 104, ry: 24 },
          { x: 980, y: 175, rx: 74, ry: 18 },
          { x: 195, y: 195, rx: 68, ry: 15 },
          { x: 645, y: 198, rx: 76, ry: 16 },
          { x: 355, y: 204, rx: 64, ry: 14 },
          { x: 810, y: 196, rx: 72, ry: 15 },
        ];
        for (let ci = 0; ci < cloudClusters.length; ci++) {
          const cl = cloudClusters[ci];
          for (let puff = 0; puff < 5; puff++) {
            const ox = (puff - 2) * (cl.rx * 0.28);
            const oy = Math.sin(puff * 1.4 + ci) * (cl.ry * 0.32);
            const pr = cl.ry * (0.95 + (puff === 2 ? 0.55 : puff === 1 || puff === 3 ? 0.25 : 0));
            const px = (cl.x + ox + 1024) % 1024;
            const py = cl.y + oy;
            const drawPuff = (dx: number) => {
              sCtx.save();
              sCtx.translate(dx, py);
              sCtx.scale(1.85, 0.72);
              const cg = sCtx.createRadialGradient(0, -pr * 0.22, pr * 0.1, 0, 0, pr);
              cg.addColorStop(0.0, 'rgba(255, 253, 248, 0.62)');
              cg.addColorStop(0.55, 'rgba(248, 251, 255, 0.32)');
              cg.addColorStop(1.0, 'rgba(232, 240, 248, 0.0)');
              sCtx.fillStyle = cg;
              sCtx.beginPath();
              sCtx.arc(0, 0, pr, 0, Math.PI * 2);
              sCtx.fill();
              sCtx.restore();
            };
            drawPuff(px);
            if (px < 140) drawPuff(px + 1024);
            if (px > 884) drawPuff(px - 1024);
          }
        }

        const skyTex = new THREE.CanvasTexture(skyCv);
        skyTex.colorSpace = THREE.SRGBColorSpace;
        const skyDome = new THREE.Mesh(
          new THREE.SphereGeometry(340, 32, 20),
          new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
        );
        skyDome.matrixAutoUpdate = false;
        skyDome.updateMatrix();
        scene.add(skyDome);
      }
    }

    const mountainHorizonGroup = new THREE.Group();
    mountainHorizonGroup.position.set(-4.0, 0, -2.0);
    mountainHorizonGroup.add(
      createSeoulMountainRingMesh({
        innerR: 84,
        outerR: 112,
        baseY: -0.65,
        minPeakH: 7.5,
        maxPeakH: 19.5,
        segments: 160,
        seedOffset: 0.7,
        northBias: 0.24,
        baseHex: 0x4f7650,
        midHex: 0x6b9365,
        peakHex: 0x8bb07c,
        unlit: false,
      }),
      createSeoulMountainRingMesh({
        innerR: 126,
        outerR: 164,
        baseY: -0.8,
        minPeakH: 15.0,
        maxPeakH: 34.0,
        segments: 160,
        seedOffset: 2.6,
        northBias: 0.28,
        baseHex: 0x678d91,
        midHex: 0x81a5b2,
        peakHex: 0xa4c1d2,
        unlit: false,
      }),
      createSeoulMountainRingMesh({
        innerR: 186,
        outerR: 238,
        baseY: -1.0,
        minPeakH: 24.0,
        maxPeakH: 52.0,
        segments: 160,
        seedOffset: 4.9,
        northBias: 0.30,
        baseHex: 0x9ab7ce,
        midHex: 0xb1cae0,
        peakHex: 0xd0dfec,
        unlit: true,
      })
    );
    mountainHorizonGroup.matrixAutoUpdate = false;
    mountainHorizonGroup.updateMatrix();
    scene.add(mountainHorizonGroup);
  }

  const hemiLight = new THREE.HemisphereLight(
    new THREE.Color(activeSpec.hemisphere.sky),
    new THREE.Color(activeSpec.hemisphere.ground),
    activeSpec.hemisphere.intensity
  );
  scene.add(hemiLight);

  let ambientLight: THREE.AmbientLight | null = null;
  if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    ambientLight = new THREE.AmbientLight(
      new THREE.Color(activeSpec.ambient?.color || '#FFFFFF'),
      activeSpec.ambient?.intensity ?? 0.25
    );
    scene.add(ambientLight);
  }

  const sunLight = new THREE.DirectionalLight(
    new THREE.Color(activeSpec.directional.color),
    activeSpec.directional.intensity
  );
  sunLight.castShadow = true;
  scene.add(sunLight);
  scene.add(sunLight.target);

  let lastSnapX = Number.NaN;
  let lastSnapZ = Number.NaN;
  let lastOverviewMode = false;

  const applyRendererAndLightParams = (spec: SeoulLightingJson, overviewMode: boolean) => {
    THREE.ColorManagement.enabled = true;
    renderer.outputColorSpace =
      spec.renderer.outputColorSpace === 'LinearSRGBColorSpace'
        ? THREE.LinearSRGBColorSpace
        : THREE.SRGBColorSpace;
    renderer.toneMapping = resolveThreeToneMapping(spec.renderer.toneMapping);
    renderer.toneMappingExposure = spec.renderer.toneMappingExposure;
    const isMobileLike = typeof window !== 'undefined' && window.innerWidth <= 900;
    const maxDpr = isMobileLike ? 1.25 : Math.min(1.5, spec.renderer.pixelRatioCap || 1.5);
    renderer.setPixelRatio(Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr)));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type =
      SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED || spec.renderer.shadowMap === 'PCFSoftShadowMap'
        ? THREE.PCFSoftShadowMap
        : THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && spec.fog && scene.fog instanceof THREE.Fog) {
      scene.fog.color.set(spec.fog.color);
      scene.fog.near = spec.fog.near;
      scene.fog.far = spec.fog.far;
      if (scene.background instanceof THREE.Color) {
        scene.background.set(spec.fog.color);
      }
    }

    hemiLight.color.set(spec.hemisphere.sky);
    hemiLight.groundColor.set(spec.hemisphere.ground);
    hemiLight.intensity = spec.hemisphere.intensity;

    if (ambientLight) {
      ambientLight.color.set(spec.ambient?.color || '#FFFFFF');
      ambientLight.intensity = spec.ambient?.intensity ?? 0.25;
    }

    sunLight.color.set(spec.directional.color);
    sunLight.intensity = spec.directional.intensity;
    sunLight.shadow.bias = spec.directional.bias;
    sunLight.shadow.normalBias = spec.directional.normalBias;

    const shadowCfg = overviewMode ? spec.overview : spec.runtime_shadow;
    const ext = overviewMode
      ? Math.min(58, shadowCfg?.shadowOrthoHalfExtent ?? 58)
      : Math.min(17.5, (shadowCfg?.shadowOrthoHalfExtent ?? spec.directional.shadowOrthoHalfExtent ?? 14) + 3.0);
    const far = shadowCfg?.far ?? (overviewMode ? 220 : 65);
    // PC: 2048x2048 soft shadow map, Mobile: 1024x1024 for smooth mobile frame rate
    const mapSize = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED
      ? isMobileLike
        ? 1024
        : Math.min(2048, shadowCfg?.shadowMapSize ?? spec.directional.shadowMapSize ?? 2048)
      : 1024;
    if (sunLight.shadow.mapSize.width !== mapSize || sunLight.shadow.mapSize.height !== mapSize) {
      sunLight.shadow.mapSize.width = mapSize;
      sunLight.shadow.mapSize.height = mapSize;
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    sunLight.shadow.camera.left = -ext;
    sunLight.shadow.camera.right = ext;
    sunLight.shadow.camera.top = ext;
    sunLight.shadow.camera.bottom = -ext;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = far;
    sunLight.shadow.camera.updateProjectionMatrix();
  };

  const follow = (focusX: number, focusZ: number, force = false, overviewMode = lastOverviewMode) => {
    const modeChanged = overviewMode !== lastOverviewMode;
    if (modeChanged) {
      lastOverviewMode = overviewMode;
      applyRendererAndLightParams(activeSpec, overviewMode);
    }
    // Snap to 6.0-unit steps (covered by wider ortho frustum) to cut 2048^2 shadow re-bakes almost in half while walking
    const snapX = overviewMode ? 0 : Math.round(focusX / 6.0) * 6.0;
    const snapZ = overviewMode ? 0 : Math.round(focusZ / 6.0) * 6.0;
    if (!force && !modeChanged && snapX === lastSnapX && snapZ === lastSnapZ) return;
    lastSnapX = snapX;
    lastSnapZ = snapZ;

    const mult = overviewMode
      ? activeSpec.overview?.offsetMultiplier ?? 7
      : activeSpec.runtime_shadow?.offsetMultiplier ?? 2;
    const [ox, oy, oz] = activeSpec.directional.offset_xyz;
    sunLight.position.set(snapX + ox * mult, oy * mult, snapZ + oz * mult);
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.target.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  };

  const syncSky = (camX: number, camY: number, camZ: number) => {
    if (skyDomeMesh) {
      skyDomeMesh.position.set(camX, camY, camZ);
    }
  };

  const applySpec = (spec: SeoulLightingJson) => {
    activeSpec = spec;
    applyRendererAndLightParams(activeSpec, lastOverviewMode);
    follow(
      Number.isFinite(lastSnapX) ? lastSnapX : initialFocusX,
      Number.isFinite(lastSnapZ) ? lastSnapZ : initialFocusZ,
      true,
      lastOverviewMode
    );
  };

  applyRendererAndLightParams(activeSpec, false);
  follow(initialFocusX, initialFocusZ, true, false);

  return { sunLight, hemiLight, ambientLight, follow, syncSky, applySpec };
}

export interface PreparedSeoulTerrain {
  animateWater: (elapsedSeconds: number) => void;
  fountainMeshes: THREE.Mesh[];
  detailedTreeMeshes: THREE.InstancedMesh[];
  applyLightingSpec: (spec: SeoulLightingJson) => void;
}

const NO_SHADOW_CAST_RE =
  /^(ZONE_|GRASS_PATCH|JUNCTION|CENTRAL_PLAZA|CITY_EXIT_FLOOR_FILL|Fountain_apron|World edge|Path edging|Bank finial|Bank iron post|Bank handrail|Rounded bank coping|PLANT_|LAMP_|Fountain)|baluster|bronze corner|ivory glass|lantern glass|square pyramidal cap/i;

const SMALL_TERRAIN_PROP_RE =
  /^(PLANT_|BENCH_|LAMP_|Bank finial|Bank iron post|Bank handrail|Rounded bank coping)|baluster|bronze corner|ivory glass|square pyramidal cap/i;

interface DetailedTreeGeometries {
  barkGeo: THREE.BufferGeometry;
  foliageGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
}

interface DetailedPlantGeometries {
  foliageGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  petalGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
}

interface BacklessBenchGeometries {
  woodGeo: THREE.BufferGeometry;
  ironGeo: THREE.BufferGeometry;
}

let cachedDetailedTreeGeos: DetailedTreeGeometries | null = null;
let cachedDetailedPlantGeos: DetailedPlantGeometries | null = null;
let cachedBacklessBenchGeos: BacklessBenchGeometries | null = null;

function createNormalizedNonIndexedPart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  return g;
}

function createWoodBranchSegment(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  rBottom: number,
  rTop: number,
  radialSegs: number,
  barkSeed: number
): THREE.BufferGeometry {
  const start = new THREE.Vector3(x0, y0, z0);
  const end = new THREE.Vector3(x1, y1, z1);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.01, dir.length());
  const cyl = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1, false);
  const pos = cyl.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const ridge = 1 + 0.065 * Math.sin(ang * 3 + barkSeed + vy * 5.0);
    pos.setXYZ(i, vx * ridge, vy, vz * ridge);
  }
  cyl.computeVertexNormals();
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  cyl.applyMatrix4(mat);
  const out = createNormalizedNonIndexedPart(cyl);
  cyl.dispose();
  return out;
}

/**
 * Appends a watertight, double-convex, midrib-folded 3D pointed botanical leaf blade (8 triangles, strictly CCW outward).
 * Eliminates blobby/stubby sphere silhouettes while remaining 100% compatible with single-sided FrontSide PBR materials.
 */
function appendCurvedLeafBlade(
  posOut: number[],
  normOut: number[],
  ox: number,
  oy: number,
  oz: number,
  yaw: number,
  pitch: number,
  roll: number,
  length: number,
  width: number,
  archY: number,
  tipDrop: number,
  thickness: number,
  upBias = 0.25
): void {
  const hw = width * 0.5;
  const localPts: [number, number, number][] = [
    [0, 0, 0], // 0: base petiole
    [-hw, archY * 0.45, length * 0.42], // 1: left blade edge
    [hw, archY * 0.45, length * 0.42], // 2: right blade edge
    [0, archY + thickness, length * 0.46], // 3: upper midrib ridge
    [0, archY - thickness, length * 0.46], // 4: lower midrib keel
    [0, tipDrop, length], // 5: gracefully arched pointed tip
  ];

  const euler = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  const rotMat = new THREE.Matrix4().makeRotationFromEuler(euler);
  const worldPts = localPts.map(([lx, ly, lz]) => {
    const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(rotMat);
    v.x += ox;
    v.y += oy;
    v.z += oz;
    return v;
  });

  // 8 CCW outward-facing triangles (4 upper blade + 4 lower blade)
  const tris: [number, number, number][] = [
    [0, 1, 3],
    [0, 3, 2],
    [1, 5, 3],
    [3, 5, 2],
    [0, 4, 1],
    [0, 2, 4],
    [1, 4, 5],
    [4, 2, 5],
  ];

  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let t = 0; t < tris.length; t++) {
    const a = worldPts[tris[t][0]];
    const b = worldPts[tris[t][1]];
    const c = worldPts[tris[t][2]];
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    n.crossVectors(e1, e2).normalize();
    // Subtle sunlit skyward normal lift for soft painterly stylized leaf lighting
    n.y += upBias;
    n.normalize();
    posOut.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    normOut.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
  }
}

/**
 * Appends a lush feathery 2-tier botanical leaf-spray rosette (9..12 individually angled pointed 3D leaves)
 * fanning outward & upward from a branch tip so canopies read as crisp leafy sprays instead of round lumps.
 */
function appendLeafSprayRosette(
  posOut: number[],
  normOut: number[],
  cx: number,
  cy: number,
  cz: number,
  scale: number,
  seed: number,
  outerCount: number,
  upperCount: number
): void {
  // Outer fanning spray ring
  for (let i = 0; i < outerCount; i++) {
    const frac = i / outerCount;
    const yaw = frac * Math.PI * 2 + seed * 1.13 + Math.sin(i * 2.3 + seed) * 0.16;
    const pitch = -(0.12 + ((i * 17 + Math.round(seed * 10)) % 10) * 0.032);
    const roll = Math.sin(i * 3.1 + seed) * 0.28;
    const len = scale * (0.86 + ((i * 23 + Math.round(seed * 7)) % 11) * 0.028);
    const wid = len * (0.46 + ((i * 13) % 5) * 0.025);
    const archY = len * 0.17;
    const tipDrop = -len * 0.06;
    const thick = wid * 0.15;
    appendCurvedLeafBlade(
      posOut,
      normOut,
      cx + Math.sin(yaw) * scale * 0.08,
      cy - scale * 0.04,
      cz + Math.cos(yaw) * scale * 0.08,
      yaw,
      pitch,
      roll,
      len,
      wid,
      archY,
      tipDrop,
      thick,
      0.24
    );
  }

  // Upper sunlit crown spray ring
  for (let i = 0; i < upperCount; i++) {
    const frac = i / upperCount;
    const yaw = frac * Math.PI * 2 + seed * 2.07 + Math.PI / upperCount;
    const pitch = -(0.54 + ((i * 19 + Math.round(seed * 5)) % 9) * 0.042);
    const roll = Math.cos(i * 2.7 + seed) * 0.24;
    const len = scale * (0.72 + ((i * 29 + Math.round(seed * 9)) % 9) * 0.026);
    const wid = len * 0.48;
    const archY = len * 0.19;
    const tipDrop = len * 0.02;
    const thick = wid * 0.16;
    appendCurvedLeafBlade(
      posOut,
      normOut,
      cx,
      cy + scale * 0.04,
      cz,
      yaw,
      pitch,
      roll,
      len,
      wid,
      archY,
      tipDrop,
      thick,
      0.34
    );
  }
}

/**
 * Appends a delicate 5-petal star-cup wildflower blossom built from 5 mini arched 3D petals.
 */
function appendWildflowerBlossom(
  posOut: number[],
  normOut: number[],
  cx: number,
  cy: number,
  cz: number,
  petalLen: number,
  petalW: number,
  baseYaw: number,
  tiltPitch: number
): void {
  for (let p = 0; p < 5; p++) {
    const yaw = baseYaw + (p / 5) * Math.PI * 2;
    appendCurvedLeafBlade(
      posOut,
      normOut,
      cx,
      cy,
      cz,
      yaw,
      -0.36 + tiltPitch * Math.cos(yaw - baseYaw),
      0,
      petalLen,
      petalW,
      petalLen * 0.18,
      petalLen * 0.04,
      petalW * 0.18,
      0.45
    );
  }
}

function buildBufferGeometryFromRawArrays(posArr: number[], normArr: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds crisp botanical 3D tree geometries shared across all Seoul WorldMap trees:
 * - Sculpted 5-root buttresses, sleek curved tapered trunk, 5 spreading primary boughs & 5 forked twigs (Bark)
 * - 4 color-tiered airy botanical leaf-spray rosettes (~250 crisp pointed curved 3D leaves per tree, zero blobby spheres)
 */
function buildDetailedSeoulTreeGeometries(): DetailedTreeGeometries {
  if (cachedDetailedTreeGeos) return cachedDetailedTreeGeos;

  const barkParts: THREE.BufferGeometry[] = [];
  // Sleek gracefully curved tapered trunk (y = -0.02 .. 1.00)
  barkParts.push(createWoodBranchSegment(0.0, -0.02, 0.0, 0.008, 0.22, 0.005, 0.076, 0.056, 9, 0.4));
  barkParts.push(createWoodBranchSegment(0.008, 0.20, 0.005, -0.012, 0.46, -0.007, 0.057, 0.043, 8, 1.3));
  barkParts.push(createWoodBranchSegment(-0.012, 0.44, -0.007, 0.006, 0.72, 0.004, 0.044, 0.030, 8, 2.2));
  barkParts.push(createWoodBranchSegment(0.006, 0.69, 0.004, -0.015, 1.04, -0.009, 0.029, 0.013, 7, 3.1));

  // 5 flared surface root buttresses gripping the meadow
  const rootAngles = [0.22, 1.48, 2.74, 4.02, 5.26];
  for (let i = 0; i < rootAngles.length; i++) {
    const a = rootAngles[i];
    const rOut = 0.135 + (i % 2) * 0.018;
    barkParts.push(
      createWoodBranchSegment(
        Math.cos(a) * rOut,
        -0.025,
        Math.sin(a) * rOut,
        Math.cos(a) * 0.028,
        0.135,
        Math.sin(a) * 0.028,
        0.033,
        0.021,
        6,
        i * 1.1
      )
    );
  }

  // 5 spreading primary boughs + 5 forked secondary twigs visible beneath & between foliage tiers
  barkParts.push(createWoodBranchSegment(0.0, 0.50, 0.0, 0.30, 0.80, 0.18, 0.028, 0.013, 6, 4.1));
  barkParts.push(createWoodBranchSegment(-0.01, 0.54, -0.01, -0.32, 0.86, -0.14, 0.027, 0.013, 6, 5.2));
  barkParts.push(createWoodBranchSegment(-0.01, 0.47, 0.0, -0.22, 0.76, 0.28, 0.026, 0.012, 6, 6.3));
  barkParts.push(createWoodBranchSegment(0.0, 0.59, 0.0, 0.24, 0.90, -0.25, 0.025, 0.012, 6, 7.4));
  barkParts.push(createWoodBranchSegment(0.0, 0.66, 0.0, 0.04, 0.96, 0.25, 0.022, 0.011, 6, 7.9));

  barkParts.push(createWoodBranchSegment(0.16, 0.66, 0.09, 0.35, 0.95, -0.04, 0.015, 0.008, 5, 8.1));
  barkParts.push(createWoodBranchSegment(-0.17, 0.71, -0.08, -0.30, 1.04, 0.11, 0.015, 0.008, 5, 9.2));
  barkParts.push(createWoodBranchSegment(-0.10, 0.62, 0.14, 0.05, 0.88, 0.34, 0.014, 0.007, 5, 10.3));
  barkParts.push(createWoodBranchSegment(0.12, 0.75, -0.12, -0.06, 1.06, -0.26, 0.014, 0.007, 5, 11.1));
  barkParts.push(createWoodBranchSegment(-0.01, 0.86, -0.01, 0.16, 1.18, 0.10, 0.015, 0.007, 5, 12.0));

  const barkGeo = mergeGeometries(barkParts, false);
  barkParts.forEach((g) => g.dispose());
  if (!barkGeo) throw new Error('Failed to build detailed Seoul tree bark geometry');
  barkGeo.computeBoundingSphere();

  type RosetteSpec = [number, number, number, number, number, number, number]; // cx, cy, cz, scale, seed, outerCnt, upperCnt

  // Foliage 3: Deep forest-olive lower underside leafy sprays
  const f3Rosettes: RosetteSpec[] = [
    [0.29, 0.77, 0.18, 0.23, 1.1, 6, 4],
    [-0.31, 0.82, -0.14, 0.24, 2.2, 6, 4],
    [-0.22, 0.74, 0.27, 0.22, 3.3, 6, 4],
    [0.23, 0.87, -0.24, 0.22, 4.4, 6, 4],
    [0.01, 0.82, -0.01, 0.25, 5.5, 6, 4],
  ];

  // Foliage 0: Rich mid-canopy main leafy boughs
  const f0Rosettes: RosetteSpec[] = [
    [0.34, 0.90, 0.20, 0.26, 6.1, 7, 4],
    [-0.35, 0.94, -0.15, 0.27, 7.2, 7, 4],
    [-0.24, 0.85, 0.30, 0.25, 8.3, 7, 4],
    [0.26, 0.99, -0.27, 0.25, 9.4, 7, 4],
    [0.34, 0.95, -0.05, 0.23, 10.5, 6, 4],
    [-0.04, 0.92, 0.32, 0.24, 11.6, 6, 4],
    [0.0, 1.05, 0.01, 0.27, 12.7, 7, 4],
  ];

  // Foliage 1: Bright sunlit spring-green upper leafy boughs
  const f1Rosettes: RosetteSpec[] = [
    [0.26, 1.08, 0.15, 0.24, 13.2, 6, 4],
    [-0.27, 1.12, -0.10, 0.25, 14.3, 6, 4],
    [-0.18, 1.01, 0.24, 0.23, 15.4, 6, 4],
    [0.20, 1.17, -0.18, 0.22, 16.5, 6, 4],
    [-0.07, 1.11, -0.24, 0.22, 17.6, 6, 4],
    [0.08, 1.15, 0.23, 0.22, 18.7, 6, 4],
    [-0.02, 1.24, 0.02, 0.24, 19.8, 6, 4],
  ];

  // Foliage 2: Golden-lime sunlit crown apex & outer tip sprays
  const f2Rosettes: RosetteSpec[] = [
    [-0.03, 1.38, 0.03, 0.21, 20.4, 6, 4],
    [-0.22, 1.24, 0.11, 0.19, 21.5, 5, 4],
    [0.17, 1.28, 0.08, 0.19, 22.6, 5, 4],
    [-0.13, 1.15, 0.25, 0.18, 23.7, 5, 3],
    [0.14, 1.24, -0.16, 0.18, 24.8, 5, 3],
    [-0.01, 1.48, 0.01, 0.15, 25.9, 5, 3],
  ];

  const buildRosetteTier = (specs: RosetteSpec[]): THREE.BufferGeometry => {
    const pos: number[] = [];
    const norm: number[] = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      appendLeafSprayRosette(pos, norm, s[0], s[1], s[2], s[3], s[4], s[5], s[6]);
    }
    return buildBufferGeometryFromRawArrays(pos, norm);
  };

  cachedDetailedTreeGeos = {
    barkGeo,
    foliageGeos: [
      buildRosetteTier(f0Rosettes),
      buildRosetteTier(f1Rosettes),
      buildRosetteTier(f2Rosettes),
      buildRosetteTier(f3Rosettes),
    ],
  };
  return cachedDetailedTreeGeos;
}

/**
 * Builds detailed sculpted flowering garden bush geometries (PLANT_001..PLANT_080):
 * - 39 crisp radiating arched 3D botanical leaf blades across 4 green tiers
 * - 14 delicate 5-petal star wildflowers across Petals 0 (cream), Petals 1 (lavender), Petals 2 (gold)
 */
function buildDetailedSeoulPlantGeometries(): DetailedPlantGeometries {
  if (cachedDetailedPlantGeos) return cachedDetailedPlantGeos;

  const fPos: [number[], number[], number[], number[]] = [[], [], [], []];
  const fNorm: [number[], number[], number[], number[]] = [[], [], [], []];

  // Foliage 3 (tier 3): 10 wide low-arching base leaves hugging the grass
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2 + 0.18;
    const len = 0.21 + (i % 3) * 0.022;
    const wid = 0.088 + (i % 2) * 0.012;
    appendCurvedLeafBlade(
      fPos[3],
      fNorm[3],
      Math.sin(yaw) * 0.025,
      0.015,
      Math.cos(yaw) * 0.025,
      yaw,
      -(0.22 + (i % 3) * 0.07),
      Math.sin(i * 2.1) * 0.18,
      len,
      wid,
      0.048,
      -0.018,
      0.014,
      0.26
    );
  }

  // Foliage 0 (tier 0): 12 lush mid-height arched garden leaves
  for (let i = 0; i < 12; i++) {
    const yaw = (i / 12) * Math.PI * 2 + 0.42;
    const len = 0.19 + (i % 4) * 0.018;
    const wid = 0.076 + (i % 2) * 0.01;
    appendCurvedLeafBlade(
      fPos[0],
      fNorm[0],
      Math.sin(yaw) * 0.02,
      0.032,
      Math.cos(yaw) * 0.02,
      yaw,
      -(0.52 + (i % 3) * 0.11),
      Math.cos(i * 2.5) * 0.2,
      len,
      wid,
      0.046,
      -0.008,
      0.013,
      0.3
    );
  }

  // Foliage 1 (tier 1): 10 bright upper sunlit leaves
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2 + 0.77;
    const len = 0.155 + (i % 3) * 0.018;
    const wid = 0.064;
    appendCurvedLeafBlade(
      fPos[1],
      fNorm[1],
      Math.sin(yaw) * 0.016,
      0.056,
      Math.cos(yaw) * 0.016,
      yaw,
      -(0.84 + (i % 3) * 0.11),
      Math.sin(i * 3.0) * 0.18,
      len,
      wid,
      0.04,
      0.004,
      0.011,
      0.36
    );
  }

  // Foliage 2 (tier 2): 7 crisp golden-lime central shoots
  for (let i = 0; i < 7; i++) {
    const yaw = (i / 7) * Math.PI * 2 + 0.31;
    const len = 0.125 + (i % 2) * 0.022;
    const wid = 0.05;
    appendCurvedLeafBlade(
      fPos[2],
      fNorm[2],
      Math.sin(yaw) * 0.012,
      0.082,
      Math.cos(yaw) * 0.012,
      yaw,
      -(1.12 + (i % 2) * 0.14),
      Math.cos(i * 1.9) * 0.15,
      len,
      wid,
      0.032,
      0.008,
      0.01,
      0.42
    );
  }

  // Delicate 5-petal star wildflower blossoms perched organically across the shrub
  const pPos: [number[], number[], number[]] = [[], [], []];
  const pNorm: [number[], number[], number[]] = [[], [], []];

  // Petals 0: Cream-white blossoms (5)
  const p0Flowers: [number, number, number, number, number][] = [
    [0.09, 0.21, -0.07, 0.044, 0.4],
    [-0.04, 0.24, -0.10, 0.040, 1.3],
    [0.14, 0.18, 0.03, 0.038, 2.2],
    [0.03, 0.25, -0.02, 0.042, 3.1],
    [-0.08, 0.20, -0.04, 0.036, 4.0],
  ];
  for (let i = 0; i < p0Flowers.length; i++) {
    const f = p0Flowers[i];
    appendWildflowerBlossom(pPos[0], pNorm[0], f[0], f[1], f[2], f[3], f[3] * 0.56, f[4], 0.18);
  }

  // Petals 1: Lavender-purple blossoms (5)
  const p1Flowers: [number, number, number, number, number][] = [
    [-0.11, 0.22, 0.05, 0.043, 0.7],
    [-0.14, 0.18, -0.06, 0.038, 1.8],
    [-0.06, 0.25, 0.11, 0.040, 2.6],
    [-0.02, 0.23, 0.04, 0.037, 3.7],
    [-0.12, 0.20, 0.12, 0.036, 4.8],
  ];
  for (let i = 0; i < p1Flowers.length; i++) {
    const f = p1Flowers[i];
    appendWildflowerBlossom(pPos[1], pNorm[1], f[0], f[1], f[2], f[3], f[3] * 0.56, f[4], 0.2);
  }

  // Petals 2: Warm golden-yellow blossoms (4)
  const p2Flowers: [number, number, number, number, number][] = [
    [0.08, 0.24, 0.10, 0.042, 0.2],
    [0.13, 0.20, 0.13, 0.037, 1.5],
    [0.02, 0.26, 0.08, 0.040, 2.9],
    [0.09, 0.22, 0.01, 0.036, 4.3],
  ];
  for (let i = 0; i < p2Flowers.length; i++) {
    const f = p2Flowers[i];
    appendWildflowerBlossom(pPos[2], pNorm[2], f[0], f[1], f[2], f[3], f[3] * 0.56, f[4], 0.16);
  }

  cachedDetailedPlantGeos = {
    foliageGeos: [
      buildBufferGeometryFromRawArrays(fPos[0], fNorm[0]),
      buildBufferGeometryFromRawArrays(fPos[1], fNorm[1]),
      buildBufferGeometryFromRawArrays(fPos[2], fNorm[2]),
      buildBufferGeometryFromRawArrays(fPos[3], fNorm[3]),
    ],
    petalGeos: [
      buildBufferGeometryFromRawArrays(pPos[0], pNorm[0]),
      buildBufferGeometryFromRawArrays(pPos[1], pNorm[1]),
      buildBufferGeometryFromRawArrays(pPos[2], pNorm[2]),
    ],
  };
  return cachedDetailedPlantGeos;
}

/**
 * Builds clean backless park bench geometries (BENCH_001..BENCH_040):
 * - Honey oak: 3 spaced horizontal seat planks (top flush at y = 0.250 matching collision bench_seats)
 * - Charcoal iron: 2 sculpted cast-iron leg frames + under-seat stretcher (ZERO backrest or back posts)
 */
function buildBacklessSeoulBenchGeometries(): BacklessBenchGeometries {
  if (cachedBacklessBenchGeos) return cachedBacklessBenchGeos;

  const makeBox = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): THREE.BufferGeometry => {
    const box = new THREE.BoxGeometry(w, h, d);
    if (rx !== 0) box.rotateX(rx);
    box.translate(x, y, z);
    const out = createNormalizedNonIndexedPart(box);
    box.dispose();
    return out;
  };

  // Honey oak: 3 sleek spaced horizontal seat planks (width 0.64, top at y = 0.250)
  const woodParts: THREE.BufferGeometry[] = [
    makeBox(0.64, 0.028, 0.064, 0, 0.236, -0.076),
    makeBox(0.64, 0.028, 0.064, 0, 0.236, 0.0),
    makeBox(0.64, 0.028, 0.064, 0, 0.236, 0.076),
  ];
  const woodGeo = mergeGeometries(woodParts, false);
  woodParts.forEach((g) => g.dispose());
  if (!woodGeo) throw new Error('Failed to build backless bench wood geometry');
  woodGeo.computeBoundingSphere();

  // Charcoal iron: 2 symmetric cast-iron leg frames at x = ±0.235 + under-seat longitudinal tie bar (no backrest!)
  const ironParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const sx = side * 0.235;
    // Slightly splayed front & rear legs (y = 0.008 .. 0.222)
    ironParts.push(makeBox(0.032, 0.218, 0.032, sx, 0.114, -0.088, 0.08));
    ironParts.push(makeBox(0.032, 0.218, 0.032, sx, 0.114, 0.088, -0.08));
    // Ground foot pads sitting flush at y = 0
    ironParts.push(makeBox(0.048, 0.014, 0.052, sx, 0.007, -0.098));
    ironParts.push(makeBox(0.048, 0.014, 0.052, sx, 0.007, 0.098));
    // Top under-seat saddle rail & lower cross brace
    ironParts.push(makeBox(0.036, 0.024, 0.212, sx, 0.212, 0.0));
    ironParts.push(makeBox(0.024, 0.020, 0.172, sx, 0.078, 0.0));
  }
  // Longitudinal tie beam connecting both leg frames under the center plank
  ironParts.push(makeBox(0.45, 0.020, 0.024, 0, 0.194, 0.0));

  const ironGeo = mergeGeometries(ironParts, false);
  ironParts.forEach((g) => g.dispose());
  if (!ironGeo) throw new Error('Failed to build backless bench iron geometry');
  ironGeo.computeBoundingSphere();

  cachedBacklessBenchGeos = { woodGeo, ironGeo };
  return cachedBacklessBenchGeos;
}

function resolvePropIdFromObject(obj: THREE.Object3D, pattern: RegExp): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const m = (cur.name || '').match(pattern);
    if (m) return m[1].toUpperCase();
    cur = cur.parent;
  }
  return null;
}

const TREE_ID_RE = /^(TREE_\d+)(?:_\d+)?$/i;
const PLANT_ID_RE = /^(PLANT_\d+)(?:_\d+)?$/i;
const BENCH_ID_RE = /^(BENCH_\d+)(?:_\d+)?$/i;
const LAMP_ID_RE = /^(LAMP_\d+)(?:_\d+)?$/i;

/**
 * Upgrades Seoul terrain outdoor props in a single pass before draw-call batching:
 * 1) Removes the 2 streetlamps directly in front of B-109 (LAMP_124, LAMP_037)
 * 2) Thins crowded B-109 trees (9 removed -> 63 remain) & upgrades all trees to crisp botanical leafy InstancedMeshes (5 draw calls)
 * 3) Upgrades all 80 small bush clumps (PLANT_001..080) to crisp multi-leaf wildflower InstancedMeshes (7 draw calls)
 * 4) Replaces all 40 benches (BENCH_001..040) with sleek backless park benches preserving exact world transforms (2 draw calls)
 */
function upgradeSeoulTerrainTrees(terrain: THREE.Object3D): THREE.InstancedMesh[] {
  terrain.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(terrain.matrixWorld).invert();

  const treePositions = new Map<string, THREE.Vector3>();
  const plantPositions = new Map<string, THREE.Vector3>();
  const benchMatrices = new Map<string, THREE.Matrix4>();
  const objectsToRemove = new Set<THREE.Object3D>();
  const matByName = new Map<string, THREE.Material>();

  terrain.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;

    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (mat && mat.name && !matByName.has(mat.name)) {
        matByName.set(mat.name, mat);
      }
    }

    // 1. Remove the 2 streetlamps directly in front of B-109
    const lampId = resolvePropIdFromObject(m, LAMP_ID_RE);
    if (lampId && REMOVED_B109_LAMP_IDS.has(lampId)) {
      objectsToRemove.add(m);
      if (m.parent && /^LAMP_\d+$/i.test(m.parent.name || '')) {
        objectsToRemove.add(m.parent);
      }
      return;
    }

    // 2. Collect all TREE_* nodes
    const treeId = resolvePropIdFromObject(m, TREE_ID_RE);
    if (treeId) {
      objectsToRemove.add(m);
      if (m.parent && /^TREE_\d+$/i.test(m.parent.name || '')) {
        objectsToRemove.add(m.parent);
      }
      if (!treePositions.has(treeId)) {
        const anchor = m.parent && /^TREE_\d+$/i.test(m.parent.name || '') ? m.parent : m;
        treePositions.set(treeId, new THREE.Vector3().setFromMatrixPosition(anchor.matrixWorld));
      }
      return;
    }

    // 3. Collect all PLANT_* bush clumps
    const plantId = resolvePropIdFromObject(m, PLANT_ID_RE);
    if (plantId) {
      objectsToRemove.add(m);
      if (m.parent && /^PLANT_\d+$/i.test(m.parent.name || '')) {
        objectsToRemove.add(m.parent);
      }
      if (!plantPositions.has(plantId)) {
        const anchor = m.parent && /^PLANT_\d+$/i.test(m.parent.name || '') ? m.parent : m;
        plantPositions.set(plantId, new THREE.Vector3().setFromMatrixPosition(anchor.matrixWorld));
      }
      return;
    }

    // 4. Collect all BENCH_* nodes with exact world transform (position + orientation)
    const benchId = resolvePropIdFromObject(m, BENCH_ID_RE);
    if (benchId) {
      objectsToRemove.add(m);
      if (m.parent && /^BENCH_\d+$/i.test(m.parent.name || '')) {
        objectsToRemove.add(m.parent);
      }
      if (!benchMatrices.has(benchId)) {
        const anchor = m.parent && /^BENCH_\d+$/i.test(m.parent.name || '') ? m.parent : m;
        benchMatrices.set(benchId, new THREE.Matrix4().multiplyMatrices(invRoot, anchor.matrixWorld));
      }
    }
  });

  // Remove replaced / deleted original meshes cleanly AND dispose unshared geometries (frees ~581k leaked triangles)
  const disposedRemovedGeos = new Set<THREE.BufferGeometry>();
  objectsToRemove.forEach((obj) => {
    obj.parent?.remove(obj);
    obj.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry && !mesh.geometry.userData?.shared && !disposedRemovedGeos.has(mesh.geometry)) {
        disposedRemovedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    });
  });

  const fallbackMat = (hex: string, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(boostSrgbHexSaturation(hex)),
      roughness,
      metalness,
    });

  const barkMat = matByName.get('Bark') || fallbackMat('#6e4f34', 0.88);
  const foliageMats: [THREE.Material, THREE.Material, THREE.Material, THREE.Material] = [
    matByName.get('Foliage 0') || fallbackMat('#67823d', 0.78),
    matByName.get('Foliage 1') || fallbackMat('#7f9447', 0.76),
    matByName.get('Foliage 2') || fallbackMat('#98a954', 0.74),
    matByName.get('Foliage 3') || fallbackMat('#5c783a', 0.80),
  ];
  const petalMats: [THREE.Material, THREE.Material, THREE.Material] = [
    matByName.get('Petals 0') || fallbackMat('#d8cbb6', 0.65),
    matByName.get('Petals 1') || fallbackMat('#9f89b2', 0.65),
    matByName.get('Petals 2') || fallbackMat('#c9ae64', 0.65),
  ];
  const oakMat = matByName.get('Honey oak') || fallbackMat('#93704c', 0.72);
  const ironMat = matByName.get('Charcoal iron') || fallbackMat('#3e3d3f', 0.55, 0.35);

  const instancedMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  const relMat = new THREE.Matrix4();

  // --- A. 63 Crisp Botanical Leafy Trees (5 InstancedMeshes) ---
  const survivingTrees: Array<{ id: string; num: number; pos: THREE.Vector3 }> = [];
  treePositions.forEach((pos, id) => {
    if (THINNED_B109_TREE_IDS.has(id)) return;
    const num = parseInt(id.slice(5), 10) || survivingTrees.length + 1;
    survivingTrees.push({ id, num, pos });
  });

  if (survivingTrees.length > 0) {
    const geos = buildDetailedSeoulTreeGeometries();
    const treeGroup = new THREE.Group();
    treeGroup.name = 'SEOUL_DETAILED_TREES';

    const treeSpecs: Array<{ name: string; geo: THREE.BufferGeometry; mat: THREE.Material }> = [
      { name: 'SEOUL_TREES_BARK', geo: geos.barkGeo, mat: barkMat },
      { name: 'SEOUL_TREES_FOLIAGE_0', geo: geos.foliageGeos[0], mat: foliageMats[0] },
      { name: 'SEOUL_TREES_FOLIAGE_1', geo: geos.foliageGeos[1], mat: foliageMats[1] },
      { name: 'SEOUL_TREES_FOLIAGE_2', geo: geos.foliageGeos[2], mat: foliageMats[2] },
      { name: 'SEOUL_TREES_FOLIAGE_3', geo: geos.foliageGeos[3], mat: foliageMats[3] },
    ];

    const matrices: THREE.Matrix4[] = survivingTrees.map(({ num, pos }) => {
      const yaw = (num * 2.3999632) % (Math.PI * 2);
      const sXZ = 0.90 + ((num * 37) % 21) * 0.01;
      const sY = 0.92 + ((num * 53) % 23) * 0.01;
      const tiltX = (((num * 19) % 11) - 5) * 0.006;
      const tiltZ = (((num * 29) % 11) - 5) * 0.006;
      dummy.position.copy(pos);
      dummy.rotation.set(tiltX, yaw, tiltZ);
      dummy.scale.set(sXZ, sY, sXZ);
      dummy.updateMatrix();
      return relMat.multiplyMatrices(invRoot, dummy.matrix).clone();
    });

    for (let s = 0; s < treeSpecs.length; s++) {
      const sp = treeSpecs[s];
      const inst = new THREE.InstancedMesh(sp.geo, sp.mat, survivingTrees.length);
      inst.name = sp.name;
      // Cast shadows from trunk & primary foliage tiers only (saves ~45% tree shadow tris with visually identical canopy shadow)
      inst.castShadow = s <= 2;
      inst.receiveShadow = true;
      for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.frustumCulled = true;
      inst.userData.isDetailedTreeBatch = true;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      treeGroup.add(inst);
      instancedMeshes.push(inst);
    }
    treeGroup.matrixAutoUpdate = false;
    treeGroup.updateMatrix();
    terrain.add(treeGroup);
  }

  // --- B. 80 Crisp Botanical Wildflower Bushes (7 InstancedMeshes) ---
  if (plantPositions.size > 0) {
    const pGeos = buildDetailedSeoulPlantGeometries();
    const plantGroup = new THREE.Group();
    plantGroup.name = 'SEOUL_DETAILED_PLANTS';

    const plantMats: THREE.Matrix4[] = [];
    plantPositions.forEach((pos, id) => {
      if (REMOVED_LANDMARK_PLANT_IDS.has(id)) return;
      const num = parseInt(id.slice(6), 10) || plantMats.length + 1;
      const yaw = (num * 2.3999632) % (Math.PI * 2);
      const sXZ = 0.90 + ((num * 31) % 23) * 0.01;
      const sY = 0.92 + ((num * 47) % 21) * 0.01;
      dummy.position.copy(pos);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sXZ, sY, sXZ);
      dummy.updateMatrix();
      plantMats.push(relMat.multiplyMatrices(invRoot, dummy.matrix).clone());
    });

    const plantSpecs: Array<{ name: string; geo: THREE.BufferGeometry; mat: THREE.Material }> = [
      { name: 'SEOUL_PLANTS_FOLIAGE_0', geo: pGeos.foliageGeos[0], mat: foliageMats[0] },
      { name: 'SEOUL_PLANTS_FOLIAGE_1', geo: pGeos.foliageGeos[1], mat: foliageMats[1] },
      { name: 'SEOUL_PLANTS_FOLIAGE_2', geo: pGeos.foliageGeos[2], mat: foliageMats[2] },
      { name: 'SEOUL_PLANTS_FOLIAGE_3', geo: pGeos.foliageGeos[3], mat: foliageMats[3] },
      { name: 'SEOUL_PLANTS_PETALS_0', geo: pGeos.petalGeos[0], mat: petalMats[0] },
      { name: 'SEOUL_PLANTS_PETALS_1', geo: pGeos.petalGeos[1], mat: petalMats[1] },
      { name: 'SEOUL_PLANTS_PETALS_2', geo: pGeos.petalGeos[2], mat: petalMats[2] },
    ];

    for (let s = 0; s < plantSpecs.length; s++) {
      const sp = plantSpecs[s];
      const inst = new THREE.InstancedMesh(sp.geo, sp.mat, plantMats.length);
      inst.name = sp.name;
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let i = 0; i < plantMats.length; i++) inst.setMatrixAt(i, plantMats[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.frustumCulled = true;
      inst.userData.isDetailedTreeBatch = true;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      plantGroup.add(inst);
      instancedMeshes.push(inst);
    }
    plantGroup.matrixAutoUpdate = false;
    plantGroup.updateMatrix();
    terrain.add(plantGroup);
  }

  // --- C. 40 Backless Park Benches (2 InstancedMeshes, preserving exact original transforms) ---
  if (benchMatrices.size > 0) {
    const bGeos = buildBacklessSeoulBenchGeometries();
    const benchGroup = new THREE.Group();
    benchGroup.name = 'SEOUL_BACKLESS_BENCHES';
    const bList: THREE.Matrix4[] = [];
    benchMatrices.forEach((mat, id) => {
      if (REMOVED_LANDMARK_BENCH_IDS.has(id)) return;
      bList.push(mat);
    });

    const benchSpecs: Array<{ name: string; geo: THREE.BufferGeometry; mat: THREE.Material }> = [
      { name: 'SEOUL_BENCHES_WOOD', geo: bGeos.woodGeo, mat: oakMat },
      { name: 'SEOUL_BENCHES_IRON', geo: bGeos.ironGeo, mat: ironMat },
    ];

    for (let s = 0; s < benchSpecs.length; s++) {
      const sp = benchSpecs[s];
      const inst = new THREE.InstancedMesh(sp.geo, sp.mat, bList.length);
      inst.name = sp.name;
      inst.castShadow = s === 0;
      inst.receiveShadow = true;
      for (let i = 0; i < bList.length; i++) inst.setMatrixAt(i, bList[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.frustumCulled = true;
      inst.userData.isDetailedTreeBatch = true;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      benchGroup.add(inst);
      instancedMeshes.push(inst);
    }
    benchGroup.matrixAutoUpdate = false;
    benchGroup.updateMatrix();
    terrain.add(benchGroup);
  }

  return instancedMeshes;
}

const SEOUL_FOUNTAIN_BASE_RAW_RADIUS = 1.6125;
const SEOUL_FOUNTAIN_TARGET_RADIUS = 1.5;
const SEOUL_FOUNTAIN_SCALE = SEOUL_FOUNTAIN_TARGET_RADIUS / SEOUL_FOUNTAIN_BASE_RAW_RADIUS;
const SEOUL_FOUNTAIN_GROUND_Y = -0.008;

/**
 * Prepares imported ARTPOP_Seoul_Terrain_V1.glb materials, shadows, water animation,
 * replaces the central plaza fountain with ARTPOP_FOUNTAIN.glb when provided,
 * and collects clickable Central Plaza fountain meshes per ARTPOP_Lighting.json.
 */
export function prepareSeoulTerrain(
  terrain: THREE.Object3D,
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON,
  customFountainRoot?: THREE.Group | null
): PreparedSeoulTerrain {
  const waterMaterials = new Set<THREE.MeshStandardMaterial>();
  const fountainJetMaterials = new Set<THREE.MeshStandardMaterial>();
  const fountainSurfaceMaterials = new Set<THREE.MeshStandardMaterial>();
  const lampMaterials = new Set<THREE.MeshStandardMaterial>();
  const grassMaterials = new Set<THREE.MeshStandardMaterial>();
  const stoneMaterials = new Set<THREE.MeshStandardMaterial>();
  const oldFountainMeshes: THREE.Mesh[] = [];
  const fountainMeshes: THREE.Mesh[] = [];
  const visitedMaterials = new Set<THREE.Material>();

  const exteriorWaterPair = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED ? getSeoulExteriorWaterTextures() : null;
  const exteriorGrassTex = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED ? getSeoulExteriorGrassTexture() : null;

  // Assign seamless world-space planar XZ UVs on horizontal terrain grass & Han River meshes once
  // so grass & flowing river ripples have uniform scale and zero seams across all 16x16 terrain zones.
  const assignWorldPlanarXZUvs = (mesh: THREE.Mesh, tileSize: number) => {
    const geo = mesh.geometry;
    if (!geo || geo.userData.__planarUvTile === tileSize) return;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const uvs = new Float32Array(pos.count * 2);
    const v3 = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      uvs[i * 2] = v3.x / tileSize;
      uvs[i * 2 + 1] = v3.z / tileSize;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.userData.__planarUvTile = tileSize;
  };

  if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    terrain.updateMatrixWorld(true);
  }

  let waterBaseRoughness = initialSpec.water.roughness;
  let waterRoughAmp = initialSpec.water.animatedRoughnessAmplitude;

  const applyMaterialSpec = (spec: SeoulLightingJson) => {
    waterBaseRoughness = spec.water.roughness;
    waterRoughAmp = spec.water.animatedRoughnessAmplitude;
    waterMaterials.forEach((mat) => {
      if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
        // Compensate gently for seoul_water_ripples.webp mean luminance (~0.87) so rendered river matches #589DAE
        // without double-darkening, with #8ABDC7 sunlit crests and #397B91 deeper troughs.
        const targetWaterCol = new THREE.Color(spec.water.color || '#589DAE');
        targetWaterCol.multiplyScalar(1.16);
        mat.color.copy(targetWaterCol);
        mat.roughness = Math.max(0.35, Math.min(0.5, spec.water.roughness ?? 0.4));
        mat.metalness = 0.0;
        mat.opacity = 1.0;
        mat.transparent = false;
      } else {
        if (spec.water.color) mat.color.set(boostSrgbHexSaturation(spec.water.color));
        mat.roughness = spec.water.roughness;
        mat.metalness = spec.water.metalness;
      }
      mat.needsUpdate = true;
    });
    lampMaterials.forEach((mat) => {
      mat.emissiveIntensity = spec.materials.lampEmissiveStrength;
      mat.needsUpdate = true;
    });
    grassMaterials.forEach((mat) => {
      mat.metalness = spec.materials.grassMetallic;
      mat.needsUpdate = true;
    });
    stoneMaterials.forEach((mat) => {
      mat.metalness = spec.materials.stoneMetallic;
      mat.needsUpdate = true;
    });
  };

  // Count geometry usage so planar UV assignment only runs on non-shared terrain meshes
  const geoUseCount = new Map<THREE.BufferGeometry, number>();
  if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    terrain.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        geoUseCount.set(m.geometry, (geoUseCount.get(m.geometry) || 0) + 1);
      }
    });
  }

  terrain.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const nodeName = mesh.name || mesh.parent?.name || '';
    const skipCast = NO_SHADOW_CAST_RE.test(nodeName);
    const isFountain = /fountain/i.test(nodeName) && nodeName !== 'Fountain_apron';
    const isSmallProp = SMALL_TERRAIN_PROP_RE.test(nodeName);

    mesh.userData.isSmallProp = isSmallProp;
    mesh.receiveShadow = !isSmallProp && !/ivory glass|lantern glass|jet/i.test(nodeName);
    mesh.castShadow = !skipCast;

    if (isFountain) {
      oldFountainMeshes.push(mesh);
      if (customFountainRoot) return;
      fountainMeshes.push(mesh);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && mesh.geometry && (geoUseCount.get(mesh.geometry) || 0) === 1) {
      const firstMatName = String((mats[0] as THREE.Material | undefined)?.name || '');
      if (/olive meadow/i.test(firstMatName)) {
        assignWorldPlanarXZUvs(mesh, 2.8);
      } else if (/river blue/i.test(firstMatName)) {
        assignWorldPlanarXZUvs(mesh, 4.0);
      }
    }

    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i] as THREE.MeshStandardMaterial | undefined;
      if (!mat || visitedMaterials.has(mat)) continue;
      visitedMaterials.add(mat);

      const mName = mat.name || '';
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
        if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
          boostTextureSaturationOnce(mat.map, SEOUL_NON_BUILDING_SATURATION_FACTOR);
        }
      }
      if (mat.normalMap) mat.normalMap.colorSpace = THREE.NoColorSpace;
      if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;

      if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && !mat.userData.__satBoosted) {
        if (!/river blue/i.test(mName) && !mat.map && mat.color) {
          boostLinearThreeColorSaturation(mat.color, SEOUL_NON_BUILDING_SATURATION_FACTOR);
        }
        if (mat.emissive && (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0)) {
          boostLinearThreeColorSaturation(mat.emissive, SEOUL_NON_BUILDING_SATURATION_FACTOR);
        }
        mat.userData.__satBoosted = true;
      }

      if (/river blue/i.test(mName)) {
        if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && exteriorWaterPair) {
          mat.map = exteriorWaterPair.riverTex;
          mat.normalMap = null;
          mat.roughnessMap = null;
          mat.opacity = 1.0;
          mat.transparent = false;
          mat.metalness = 0.0;
          mat.roughness = 0.4;
        }
        waterMaterials.add(mat);
      } else if (/fountain.*jet/i.test(mName)) {
        fountainJetMaterials.add(mat);
      } else if (/lantern glass|ivory glass/i.test(mName)) {
        lampMaterials.add(mat);
      } else if (/olive meadow/i.test(mName)) {
        if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && exteriorGrassTex) {
          mat.map = exteriorGrassTex;
          mat.color.set('#ffffff');
          mat.normalMap = null;
          mat.roughnessMap = null;
          mat.roughness = 0.90;
          mat.metalness = 0.0;
        }
        grassMaterials.add(mat);
      } else if (/foliage|grass/i.test(mName)) {
        if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
          // Harmonize tree/bush foliage toward natural sunlit cultural-park greens (avoiding neon yellow-green)
          if (/foliage 0/i.test(mName)) mat.color.set('#6E8A4E');
          else if (/foliage 1/i.test(mName)) mat.color.set('#849E5A');
          else if (/foliage 2/i.test(mName)) mat.color.set('#9DB36B');
          else if (/foliage 3/i.test(mName)) mat.color.set('#5C7843');
          mat.roughness = 0.86;
          mat.metalness = 0.0;
        }
        grassMaterials.add(mat);
      } else if (/limestone|paver|edging|stone|masonry|coping/i.test(mName)) {
        if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
          if (/flow UV pavers/i.test(mName)) {
            // Preserve existing paver structure/pattern while rendering crisp warm stone #DDD6CA / #C6BEB1
            mat.color.set('#FCFBF8');
            mat.roughness = 0.86;
          } else if (/segmented edging/i.test(mName)) {
            mat.color.set('#F4F0E8');
            mat.roughness = 0.86;
          } else if (/warm limestone/i.test(mName)) {
            mat.color.set('#DDD6CA');
            mat.roughness = 0.86;
          }
          mat.metalness = 0.0;
        }
        stoneMaterials.add(mat);
      }
      mat.needsUpdate = true;
    }
  });

  if (customFountainRoot) {
    // Remove legacy terrain fountain meshes while keeping Fountain_apron intact
    for (let i = 0; i < oldFountainMeshes.length; i++) {
      const oldMesh = oldFountainMeshes[i];
      oldMesh.parent?.remove(oldMesh);
    }

    const fountainMount = new THREE.Group();
    fountainMount.name = 'ARTPOP_Custom_Fountain';
    fountainMount.position.set(0, SEOUL_FOUNTAIN_GROUND_Y, 0);
    fountainMount.scale.setScalar(SEOUL_FOUNTAIN_SCALE);
    fountainMount.add(customFountainRoot);
    terrain.add(fountainMount);

    const visitedCustomMats = new Set<THREE.Material>();
    fountainMount.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const nm = mesh.name || mesh.parent?.name || '';
      const isWaterSurface = /Water_Surface/i.test(nm);
      const isWaterEffect = /^Water_/i.test(nm) && !isWaterSurface;
      const isRadialRepeat = /^Water_(Jet_Arc|Ripple_Impact|Splash_Impact)/i.test(nm);

      mesh.userData.isSmallProp = false;
      mesh.castShadow = !isWaterSurface && !isWaterEffect && !/Joints/i.test(nm);
      mesh.receiveShadow = !isWaterEffect;
      if (isWaterSurface) {
        mesh.renderOrder = 1;
      } else if (isWaterEffect) {
        mesh.renderOrder = 2;
      }

      // Keep unique stone & core pool meshes separate & clickable; let 40 radial repeat arcs/ripples/splashes auto-instance
      if (!isRadialRepeat) {
        fountainMeshes.push(mesh);
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i] as THREE.MeshStandardMaterial | undefined;
        if (!mat || visitedCustomMats.has(mat)) continue;
        visitedCustomMats.add(mat);

        const mName = mat.name || '';
        const isRippledPoolMat = /rippled surface/i.test(mName);
        const isWaterMat = /^Water/i.test(mName) || isWaterSurface || isWaterEffect;

        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 4;
          if (isRippledPoolMat) {
            mat.map.wrapS = THREE.RepeatWrapping;
            mat.map.wrapT = THREE.RepeatWrapping;
          }
          if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
            boostTextureSaturationOnce(mat.map, SEOUL_NON_BUILDING_SATURATION_FACTOR);
          }
        }
        if (mat.normalMap) {
          mat.normalMap.colorSpace = THREE.NoColorSpace;
          if (isRippledPoolMat) {
            mat.normalMap.wrapS = THREE.RepeatWrapping;
            mat.normalMap.wrapT = THREE.RepeatWrapping;
          }
        }
        if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;

        if (!SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && !mat.userData.__satBoosted) {
          if (!mat.map && mat.color) {
            boostLinearThreeColorSaturation(mat.color, SEOUL_NON_BUILDING_SATURATION_FACTOR);
          }
          mat.userData.__satBoosted = true;
        }

        if (isRippledPoolMat) {
          if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED && exteriorWaterPair) {
            // Reuse the EXACT same WebP water ripple image resource as Han River with brighter, cleaner fountain tone (#72B6C4)
            mat.map = exteriorWaterPair.fountainTex;
            const fountainCol = new THREE.Color('#72B6C4').multiplyScalar(1.28);
            mat.color.copy(fountainCol);
            mat.roughness = 0.30;
            mat.metalness = 0.0;
            if (mat.normalScale) mat.normalScale.set(0.30, 0.30);
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
          mat.transparent = true;
          mat.depthWrite = true;
          if (typeof mat.userData.__baseRoughness !== 'number') mat.userData.__baseRoughness = mat.roughness;
          fountainSurfaceMaterials.add(mat);
        } else if (isWaterMat) {
          if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
            // Natural translucent water streams & droplets: remove any neon/plastic glow
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
            mat.metalness = 0.0;
            if (/reflected light|aerated droplets/i.test(mName)) {
              mat.color.set('#E1EEF0');
              mat.roughness = 0.26;
              mat.opacity = /droplets/i.test(mName) ? 0.62 : 0.48;
            } else if (/wave crests/i.test(mName)) {
              mat.color.set('#B3D6DC');
              mat.roughness = 0.28;
              mat.opacity = 0.34;
            } else {
              // clear stream & thin falling sheets
              mat.color.set('#8ABDC7');
              mat.roughness = 0.22;
              mat.opacity = 0.34;
            }
          }
          mat.transparent = true;
          mat.depthWrite = false;
          if (typeof mat.userData.__baseRoughness !== 'number') mat.userData.__baseRoughness = mat.roughness;
          if (typeof mat.userData.__baseOpacity !== 'number') mat.userData.__baseOpacity = mat.opacity;
          fountainJetMaterials.add(mat);
        } else if (/limestone|joint|stone/i.test(mName)) {
          stoneMaterials.add(mat);
        }
        mat.needsUpdate = true;
      }
    });
  }

  applyMaterialSpec(initialSpec);
  const detailedTreeMeshes = upgradeSeoulTerrainTrees(terrain);

  const waterMatsArr = Array.from(waterMaterials);
  const fountainJetMatsArr = Array.from(fountainJetMaterials);
  const fountainSurfaceMatsArr = Array.from(fountainSurfaceMaterials);

  const animateWater = (elapsedSeconds: number) => {
    const wave =
      Math.sin(elapsedSeconds * 1.45) * waterRoughAmp * 0.65 +
      Math.cos(elapsedSeconds * 2.3) * waterRoughAmp * 0.35;
    for (let i = 0; i < waterMatsArr.length; i++) {
      waterMatsArr[i].roughness = Math.max(0.32, Math.min(0.52, waterBaseRoughness + wave));
    }
    if (exteriorWaterPair) {
      // Real-time elapsed UV scroll: Han River gentle flow (0.008 U/s, 0.003 V/s)
      exteriorWaterPair.riverTex.offset.set(
        (elapsedSeconds * 0.008) % 1,
        (elapsedSeconds * 0.003) % 1
      );
      // Fountain pool slightly brisker independent flow (~0.015 UV/s) sharing the same image resource
      exteriorWaterPair.fountainTex.offset.set(
        (elapsedSeconds * 0.015) % 1,
        (elapsedSeconds * -0.011) % 1
      );
    }
    const jetPulse = Math.sin(elapsedSeconds * 4.2);
    for (let i = 0; i < fountainJetMatsArr.length; i++) {
      const mat = fountainJetMatsArr[i];
      const baseR = typeof mat.userData.__baseRoughness === 'number' ? mat.userData.__baseRoughness : 0.24;
      mat.roughness = Math.max(0.12, Math.min(0.55, baseR + jetPulse * 0.03));
      if (typeof mat.userData.__baseOpacity === 'number') {
        mat.opacity = Math.max(0.18, Math.min(0.82, mat.userData.__baseOpacity + jetPulse * 0.035));
      }
    }
    for (let i = 0; i < fountainSurfaceMatsArr.length; i++) {
      const mat = fountainSurfaceMatsArr[i];
      const baseR = typeof mat.userData.__baseRoughness === 'number' ? mat.userData.__baseRoughness : 0.34;
      mat.roughness = Math.max(0.28, Math.min(0.46, baseR + wave * 0.85));
      if (mat.normalMap) {
        mat.normalMap.offset.set((elapsedSeconds * 0.018) % 1, (elapsedSeconds * 0.013) % 1);
      }
      if (!exteriorWaterPair && mat.map) {
        mat.map.offset.set((elapsedSeconds * 0.01) % 1, (elapsedSeconds * -0.008) % 1);
      }
    }
  };

  return { animateWater, fountainMeshes, detailedTreeMeshes, applyLightingSpec: applyMaterialSpec };
}

export interface OptimizedSeoulTerrainResult {
  instancedBatches: number;
  mergedBatches: number;
  updateVisibility: (focusX: number, focusZ: number, isOverview: boolean, force?: boolean) => void;
}

/**
 * Runtime draw-call + distance-culling optimization:
 * 1) 16-unit zone InstancedMesh batching for repeated props (trees, lamps, benches, railings, bridge ornaments)
 * 2) 16-unit zone static geometry merging for unique single-material meshes
 * 3) Fast distance culling controller that hides small decorative props beyond 24u (and in overview)
 *    and culls far terrain zones beyond 56u during normal 3rd-person exploration.
 */
export function optimizeSeoulTerrainDrawCalls(
  terrain: THREE.Object3D,
  keepSeparate: Set<THREE.Object3D>
): OptimizedSeoulTerrainResult {
  terrain.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(terrain.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const worldPos = new THREE.Vector3();
  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();

  // Pass 1: Group meshes sharing identical (zone16, geometry, material, shadow flags, prop tier) into InstancedMesh
  const instGroups = new Map<
    string,
    {
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      isSmallProp: boolean;
      meshes: THREE.Mesh[];
    }
  >();
  const allMeshes: THREE.Mesh[] = [];
  terrain.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (
      m.isMesh &&
      !(m as THREE.InstancedMesh).isInstancedMesh &&
      !keepSeparate.has(m) &&
      !Array.isArray(m.material) &&
      m.geometry
    ) {
      allMeshes.push(m);
    }
  });

  // Count how many times each geometry is shared globally across the terrain
  const geoUseCount = new Map<string, number>();
  for (let i = 0; i < allMeshes.length; i++) {
    const gid = allMeshes[i].geometry.uuid;
    geoUseCount.set(gid, (geoUseCount.get(gid) || 0) + 1);
  }

  for (let i = 0; i < allMeshes.length; i++) {
    const m = allMeshes[i];
    if ((geoUseCount.get(m.geometry.uuid) || 0) < 2) continue;
    worldPos.setFromMatrixPosition(m.matrixWorld);
    const zx = Math.floor(worldPos.x / 16);
    const zz = Math.floor(worldPos.z / 16);
    const mat = m.material as THREE.Material;
    const isSmallProp = Boolean(m.userData.isSmallProp);
    const key = `${zx}_${zz}_${m.geometry.uuid}_${mat.uuid}_${m.castShadow ? 1 : 0}_${m.receiveShadow ? 1 : 0}_${isSmallProp ? 1 : 0}`;
    let g = instGroups.get(key);
    if (!g) {
      g = {
        geometry: m.geometry,
        material: mat,
        castShadow: m.castShadow,
        receiveShadow: m.receiveShadow,
        isSmallProp,
        meshes: [],
      };
      instGroups.set(key, g);
    }
    g.meshes.push(m);
  }

  const replacedByInstancing = new Set<THREE.Mesh>();
  let instancedBatches = 0;
  const batchRoot = new THREE.Group();
  batchRoot.name = 'SEOUL_OPTIMIZED_BATCHES';
  const cullEntries: Array<{ obj: THREE.Object3D; cx: number; cz: number; radius: number; isSmallProp: boolean }> = [];

  instGroups.forEach((group) => {
    if (group.meshes.length < 2) return;
    const inst = new THREE.InstancedMesh(group.geometry, group.material, group.meshes.length);
    inst.castShadow = group.castShadow;
    inst.receiveShadow = group.receiveShadow;
    inst.renderOrder = group.meshes[0]?.renderOrder || 0;
    for (let i = 0; i < group.meshes.length; i++) {
      const m = group.meshes[i];
      relMat.multiplyMatrices(invRoot, m.matrixWorld);
      inst.setMatrixAt(i, relMat);
      replacedByInstancing.add(m);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.matrixAutoUpdate = false;
    batchRoot.add(inst);
    if (inst.boundingSphere) {
      cullEntries.push({
        obj: inst,
        cx: inst.boundingSphere.center.x,
        cz: inst.boundingSphere.center.z,
        radius: inst.boundingSphere.radius,
        isSmallProp: group.isSmallProp,
      });
    }
    instancedBatches++;
  });

  replacedByInstancing.forEach((m) => {
    m.parent?.remove(m);
  });

  // Pass 2: Merge remaining unique static single-material meshes by 16-unit zone
  const mergeGroups = new Map<
    string,
    { material: THREE.Material; castShadow: boolean; receiveShadow: boolean; isSmallProp: boolean; meshes: THREE.Mesh[] }
  >();

  for (let i = 0; i < allMeshes.length; i++) {
    const m = allMeshes[i];
    if (replacedByInstancing.has(m)) continue;
    const geo = m.geometry;
    if (!geo || !geo.attributes.position) continue;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (geo.boundingBox) {
      tmpBox.copy(geo.boundingBox).applyMatrix4(m.matrixWorld);
      tmpBox.getCenter(tmpCenter);
    } else {
      tmpCenter.setFromMatrixPosition(m.matrixWorld);
    }
    const zx = Math.floor(tmpCenter.x / 16);
    const zz = Math.floor(tmpCenter.z / 16);
    const attrSig = Object.keys(geo.attributes).sort().join(',');
    const mat = m.material as THREE.Material;
    const isSmallProp = Boolean(m.userData.isSmallProp);
    const key = `${zx}_${zz}_${mat.uuid}_${attrSig}_${m.castShadow ? 1 : 0}_${m.receiveShadow ? 1 : 0}_${isSmallProp ? 1 : 0}`;
    let g = mergeGroups.get(key);
    if (!g) {
      g = {
        material: mat,
        castShadow: m.castShadow,
        receiveShadow: m.receiveShadow,
        isSmallProp,
        meshes: [],
      };
      mergeGroups.set(key, g);
    }
    g.meshes.push(m);
  }

  let mergedBatches = 0;
  mergeGroups.forEach((group) => {
    if (group.meshes.length < 2) return;
    const preparedGeos: THREE.BufferGeometry[] = [];
    const anyNonIndexed = group.meshes.some((m) => m.geometry.index === null);

    for (let i = 0; i < group.meshes.length; i++) {
      const m = group.meshes[i];
      let cloned = m.geometry.clone();
      if (anyNonIndexed && cloned.index) {
        const nonIdx = cloned.toNonIndexed();
        cloned.dispose();
        cloned = nonIdx;
      }
      relMat.multiplyMatrices(invRoot, m.matrixWorld);
      cloned.applyMatrix4(relMat);
      preparedGeos.push(cloned);
    }

    if (preparedGeos.length < 2) {
      preparedGeos.forEach((g) => g.dispose());
      return;
    }

    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = mergeGeometries(preparedGeos, false);
    } catch {
      merged = null;
    }
    preparedGeos.forEach((g) => g.dispose());
    if (!merged) return;

    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, group.material);
    mergedMesh.castShadow = group.castShadow;
    mergedMesh.receiveShadow = group.receiveShadow;
    mergedMesh.matrixAutoUpdate = false;
    batchRoot.add(mergedMesh);
    if (merged.boundingSphere) {
      cullEntries.push({
        obj: mergedMesh,
        cx: merged.boundingSphere.center.x,
        cz: merged.boundingSphere.center.z,
        radius: merged.boundingSphere.radius,
        isSmallProp: group.isSmallProp,
      });
    }
    mergedBatches++;

    for (let i = 0; i < group.meshes.length; i++) {
      const m = group.meshes[i];
      m.parent?.remove(m);
      if ((geoUseCount.get(m.geometry.uuid) || 0) <= 1) {
        m.geometry.dispose();
      }
    }
  });

  if (batchRoot.children.length > 0) {
    terrain.add(batchRoot);
  }

  // Register any remaining unmerged individual terrain meshes for distance culling too
  terrain.traverse((obj) => {
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.parent !== batchRoot && !keepSeparate.has(m) && m.geometry) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      if (m.geometry.boundingSphere) {
        tmpCenter.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld);
        cullEntries.push({
          obj: m,
          cx: tmpCenter.x,
          cz: tmpCenter.z,
          radius: m.geometry.boundingSphere.radius,
          isSmallProp: Boolean(m.userData.isSmallProp),
        });
      }
    }
  });

  let lastCullX = Number.NaN;
  let lastCullZ = Number.NaN;
  let lastOverview = false;
  const updateVisibility = (focusX: number, focusZ: number, isOverview: boolean, force = false) => {
    if (
      !force &&
      isOverview === lastOverview &&
      Math.abs(focusX - lastCullX) < 0.75 &&
      Math.abs(focusZ - lastCullZ) < 0.75
    ) {
      return;
    }
    lastCullX = focusX;
    lastCullZ = focusZ;
    lastOverview = isOverview;

    const smallPropLimit = 28;
    for (let i = 0; i < cullEntries.length; i++) {
      const e = cullEntries[i];
      if (isOverview) {
        e.obj.visible = !e.isSmallProp;
      } else {
        if (!e.isSmallProp) {
          e.obj.visible = true;
          continue;
        }
        const limit = smallPropLimit + e.radius;
        const dx = e.cx - focusX;
        const dz = e.cz - focusZ;
        e.obj.visible = dx * dx + dz * dz <= limit * limit;
      }
    }
  };

  return { instancedBatches, mergedBatches, updateVisibility };
}

function markTreeShared(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.userData.shared = true;
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      mat.userData.shared = true;
      const rec = mat as unknown as Record<string, unknown>;
      for (const key of Object.keys(rec)) {
        const val = rec[key];
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          (val as THREE.Texture).userData.shared = true;
        }
      }
    }
  });
}

export interface CachedSeoulTerrainBundle {
  scene: THREE.Group;
  prepared: PreparedSeoulTerrain;
  terrainOpt: OptimizedSeoulTerrainResult;
}

let cachedTerrainBundlePromise: Promise<CachedSeoulTerrainBundle> | null = null;
let cachedCustomFountainPromise: Promise<THREE.Group | null> | null = null;
let cachedPlotListPromise: Promise<SeoulPlotListData> | null = null;
let cachedCollisionEnginePromise: Promise<SeoulTerrainCollisionEngine> | null = null;

// 5개 동시 WASM 디코더 스폰 방지: 단일 공유 DRACOLoader 재사용
let sharedSeoulDracoLoader: DRACOLoader | null = null;
function getSharedSeoulDracoLoader(): DRACOLoader {
  if (!sharedSeoulDracoLoader) {
    sharedSeoulDracoLoader = new DRACOLoader();
    sharedSeoulDracoLoader.setDecoderPath('/draco/');
    sharedSeoulDracoLoader.setDecoderConfig({ type: 'wasm' });
    sharedSeoulDracoLoader.setWorkerLimit(2);
  }
  return sharedSeoulDracoLoader;
}

/**
 * Loads the Draco-compressed custom central plaza fountain (ARTPOP_FOUNTAIN.glb) ONCE per session.
 */
export function loadSeoulCustomFountainTemplate(): Promise<THREE.Group | null> {
  if (cachedCustomFountainPromise) return cachedCustomFountainPromise;
  cachedCustomFountainPromise = new Promise<THREE.Group | null>((resolve) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedSeoulDracoLoader());

    loader.load(
      '/models/ARTPOP_FOUNTAIN.glb',
      (gltf) => {
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        console.warn('[SeoulTerrain] Failed to load ARTPOP_FOUNTAIN.glb; keeping legacy fountain:', err);
        cachedCustomFountainPromise = null;
        resolve(null);
      }
    );
  });
  return cachedCustomFountainPromise;
}

/**
 * Loads, prepares, and batches ARTPOP_Seoul_Terrain_V1.glb (with ARTPOP_FOUNTAIN.glb swapped in) ONCE per browser session,
 * yielding between heavy steps so Login UI typing never freezes, and marking resources shared
 * so re-entering /worldmap is instant (<30ms).
 */
export function loadCachedSeoulTerrainBundle(
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): Promise<CachedSeoulTerrainBundle> {
  if (cachedTerrainBundlePromise) return cachedTerrainBundlePromise;
  const fountainPromise = loadSeoulCustomFountainTemplate();
  cachedTerrainBundlePromise = new Promise<CachedSeoulTerrainBundle>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedSeoulDracoLoader());

    loader.load(
      '/models/ARTPOP_Seoul_Terrain_V1.glb',
      (gltf) => {
        const terrain = gltf.scene;
        fountainPromise
          .catch(() => null)
          .then((customFountain) => {
            // Yield 1 macrotask before material/shadow prep & draw-call batching to avoid main-thread frame spikes
            setTimeout(() => {
              try {
                const prepared = prepareSeoulTerrain(terrain, initialSpec, customFountain);
                setTimeout(() => {
                  try {
                    const terrainOpt = optimizeSeoulTerrainDrawCalls(
                      terrain,
                      new Set<THREE.Object3D>([...prepared.fountainMeshes, ...prepared.detailedTreeMeshes])
                    );
                    markTreeShared(terrain);
                    resolve({ scene: terrain, prepared, terrainOpt });
                  } catch (err) {
                    cachedTerrainBundlePromise = null;
                    reject(err);
                  }
                }, 0);
              } catch (err) {
                cachedTerrainBundlePromise = null;
                reject(err);
              }
            }, 0);
          });
      },
      undefined,
      (err) => {
        cachedTerrainBundlePromise = null;
        reject(err);
      }
    );
  });
  return cachedTerrainBundlePromise;
}

export function loadCachedSeoulPlotList(): Promise<SeoulPlotListData> {
  if (cachedPlotListPromise) return cachedPlotListPromise;
  cachedPlotListPromise = fetch('/data/ARTPOP_Seoul_Plot_List.json')
    .then((r) => r.json() as Promise<SeoulPlotListData>)
    .catch((err) => {
      cachedPlotListPromise = null;
      throw err;
    });
  return cachedPlotListPromise;
}

export function loadCachedSeoulCollisionEngine(): Promise<SeoulTerrainCollisionEngine> {
  if (cachedCollisionEnginePromise) return cachedCollisionEnginePromise;
  cachedCollisionEnginePromise = fetch('/data/ARTPOP_Seoul_Collision.json')
    .then((r) => r.json() as Promise<SeoulCollisionData>)
    .then((data) => createSeoulTerrainCollision(data))
    .catch((err) => {
      cachedCollisionEnginePromise = null;
      throw err;
    });
  return cachedCollisionEnginePromise;
}

/**
 * Quietly pre-warms all 3D WorldMap assets in the background while the user is on the Login screen
 * so clicking "로그인" transitions into the 3D WorldMap smoothly without download/decode stutter.
 */
export function preloadSeoulWorldAssets(): void {
  if (typeof window === 'undefined') return;
  if (SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED) {
    getSeoulExteriorGrassTexture();
    getSeoulExteriorWaterTextures();
    getSeoulExteriorSkyPanoramaTexture();
  }
  loadSeoulLightingJSON().catch(() => {});
  loadCachedSeoulPlotList().catch(() => {});
  loadCachedSeoulCollisionEngine().catch(() => {});
  loadSeoulGalleryV3Template().catch(() => {});
  loadSeoulCustomBuildingTemplates().catch(() => {});
  loadSeoulCustomFountainTemplate().catch(() => {});
  loadCachedSeoulTerrainBundle().catch(() => {});
}

export const SEOUL_ROOF_COLOR_HEX_POOL = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED
  ? ([
      0xbe6859, // red (refined terracotta)
      0x497da8, // blue (calm slate blue)
      0x608b65, // green (soft sage forest)
      0xd4b45c, // yellow (warm ochre gold)
      0x886b55, // brown (warm chestnut)
      0x6e7884, // gray (soft neutral slate)
      0x425b84, // navy (deep cultured slate-blue)
      0x8064a0, // purple (muted plum)
      0xc48a55, // orange (warm caramel ochre)
      0x649bb8, // skyblue (calm coastal blue)
      0x7f9d5a, // lime (natural soft meadow green)
      0x4d5662, // black (charcoal)
    ] as const)
  : ([
      0xb64b4b, // red
      0x3c69a8, // blue
      0x3d7d59, // green
      0xc99c38, // yellow
      0x744c2d, // brown
      0x637080, // gray
      0x354975, // navy
      0x6f4d8a, // purple
      0xc46735, // orange
      0x4e93b8, // skyblue
      0x749940, // lime
      0x30343d, // black
    ] as const);

export const SEOUL_ROOF_COLOR_ENUM: Record<string, number> = {
  red: 0,
  blue: 1,
  green: 2,
  yellow: 3,
  brown: 4,
  gray: 5,
  navy: 6,
  purple: 7,
  orange: 8,
  skyblue: 9,
  lime: 10,
  black: 11,
};

/**
 * Resolves a building's roof hex color:
 * - If Supabase artist `theme_color` is explicitly set (red/blue/.../black or #RRGGBB), uses that color.
 * - Otherwise automatically assigns one of the 12 Supabase roof colors using an irregular spatial hash.
 */
export function resolveSeoulRoofColorHex(
  themeColor: string | undefined | null,
  wx: number,
  wz: number,
  seed = 0
): number {
  const raw = String(themeColor || '').trim().toLowerCase();
  if (raw && raw !== 'auto') {
    const enumIdx = SEOUL_ROOF_COLOR_ENUM[raw];
    if (enumIdx !== undefined) return SEOUL_ROOF_COLOR_HEX_POOL[enumIdx];
    const hexMatch = raw.match(/^#?([0-9a-f]{6})$/i);
    if (hexMatch) return parseInt(hexMatch[1], 16);
  }
  const ix = Math.round((wx + 60) * 13.7);
  const iz = Math.round((wz + 60) * 17.3);
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return SEOUL_ROOF_COLOR_HEX_POOL[Math.abs(h) % SEOUL_ROOF_COLOR_HEX_POOL.length];
}

export interface SeoulGalleryV3Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  isRoof?: boolean;
}

export interface SeoulGalleryV3Template {
  parts: SeoulGalleryV3Part[];
  unitWidth: number;
  unitDepth: number;
  unitHeight: number;
}

let cachedGalleryV3Promise: Promise<SeoulGalleryV3Template> | null = null;

/**
 * Splits UV-atlas gallery geometry (ARTPOP_GALLERY_BASE_V2.glb) into:
 * - bodyGeo (walls, glowing windows, purple gallery banner, skylight, plants, door, trim)
 * - roofGeo (sloped slate roof planes & 3D shingles above 60% height so each building gets Supabase multi-color roofs!)
 */
function splitNormalizedUvGalleryRoofGeometry(
  geo: THREE.BufferGeometry,
  unitHeight: number
): { bodyGeo: THREE.BufferGeometry; roofGeo: THREE.BufferGeometry | null } {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  if (!posAttr || !uvAttr) {
    return { bodyGeo: geo, roofGeo: null };
  }

  const vertCount = posAttr.count;
  const indexAttr = geo.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(vertCount / 3);
  const roofMinY = unitHeight * 0.60;

  const bodyRemap = new Int32Array(vertCount).fill(-1);
  const roofRemap = new Int32Array(vertCount).fill(-1);

  const bodyPos: number[] = [];
  const bodyNorm: number[] = [];
  const bodyUv: number[] = [];
  const bodyIndices: number[] = [];
  let bodyVertCount = 0;

  const roofPos: number[] = [];
  const roofNorm: number[] = [];
  const roofUv: number[] = [];
  const roofIndices: number[] = [];
  let roofVertCount = 0;

  const triVerts = [0, 0, 0];

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const u = (uvAttr.getX(i0) + uvAttr.getX(i1) + uvAttr.getX(i2)) / 3;
    const v = (uvAttr.getY(i0) + uvAttr.getY(i1) + uvAttr.getY(i2)) / 3;

    // ARTPOP_GALLERY_BASE_V2 atlas roof UV regions (glTF flipY=false: v=0 top of PNG):
    // 1) Main sloped roof deck: u in [0.495, 0.755], v in [0.0, 0.255]
    // 2) 3D slate shingles & ridge trim: u in [0.495, 1.0], v in [0.872, 0.942]
    const isRoofUv =
      (u >= 0.495 && u <= 0.755 && v >= 0.0 && v <= 0.255) ||
      (u >= 0.495 && u <= 1.0 && v >= 0.872 && v <= 0.942);
    const isRoof = cy >= roofMinY && isRoofUv;

    triVerts[0] = i0;
    triVerts[1] = i1;
    triVerts[2] = i2;

    if (isRoof) {
      for (let k = 0; k < 3; k++) {
        const vi = triVerts[k];
        let mapped = roofRemap[vi];
        if (mapped === -1) {
          mapped = roofVertCount++;
          roofRemap[vi] = mapped;
          roofPos.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
          if (normAttr) {
            roofNorm.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          } else {
            roofNorm.push(0, 1, 0);
          }
          roofUv.push(uvAttr.getX(vi), uvAttr.getY(vi));
        }
        roofIndices.push(mapped);
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const vi = triVerts[k];
        let mapped = bodyRemap[vi];
        if (mapped === -1) {
          mapped = bodyVertCount++;
          bodyRemap[vi] = mapped;
          bodyPos.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
          if (normAttr) {
            bodyNorm.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          } else {
            bodyNorm.push(0, 1, 0);
          }
          bodyUv.push(uvAttr.getX(vi), uvAttr.getY(vi));
        }
        bodyIndices.push(mapped);
      }
    }
  }

  if (roofIndices.length === 0) {
    return { bodyGeo: geo, roofGeo: null };
  }

  const buildIndexedUvGeo = (p: number[], n: number[], uv: number[], idx: number[], vCount: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(
      vCount > 65535
        ? new THREE.Uint32BufferAttribute(idx, 1)
        : new THREE.Uint16BufferAttribute(idx, 1)
    );
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };

  geo.dispose();
  return {
    bodyGeo: buildIndexedUvGeo(bodyPos, bodyNorm, bodyUv, bodyIndices, bodyVertCount),
    roofGeo: buildIndexedUvGeo(roofPos, roofNorm, roofUv, roofIndices, roofVertCount),
  };
}

/**
 * Generates a white-balanced grayscale shade texture from the base atlas so per-instance
 * Supabase roof colors tint vibrantly while preserving the 3D shingle shading variation.
 */
function buildGalleryRoofShadeTexture(baseMap: THREE.Texture | null | undefined): THREE.Texture | null {
  if (typeof document === 'undefined' || !baseMap || !baseMap.image) return null;
  try {
    const img = baseMap.image as HTMLImageElement | ImageBitmap | HTMLCanvasElement;
    const w = Math.max(16, Math.min(256, Number((img as { width?: number }).width) || 256));
    const h = Math.max(16, Math.min(256, Number((img as { height?: number }).height) || 256));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const luma = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      // Map dark slate shingle luma (~0.15..0.45) to clean bright grayscale (~0.74..1.08)
      const shade = Math.max(0.72, Math.min(1.06, 0.78 + (luma - 0.24) * 1.15));
      const v = Math.min(255, Math.max(170, Math.round(shade * 255)));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = baseMap.flipY;
    tex.wrapS = baseMap.wrapS;
    tex.wrapT = baseMap.wrapT;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    tex.userData.shared = true;
    return tex;
  } catch {
    return null;
  }
}

/**
 * Loads & normalizes /models/ARTPOP_GALLERY_BASE_V2.glb once (Draco WASM, 23KB, ~4.6k tris),
 * bakes node transforms, seats base flush at Y = 0, centers XZ at (0, 0), scales max footprint
 * to 0.96 units (1x1 slot), and splits the roof tiles into an instance-colorable indexed mesh
 * preserving shingle detail & warm emissive gallery windows (only 2 draw calls for all 500+ plots!).
 */
export function loadSeoulGalleryV3Template(): Promise<SeoulGalleryV3Template> {
  if (cachedGalleryV3Promise) return cachedGalleryV3Promise;
  cachedGalleryV3Promise = new Promise<SeoulGalleryV3Template>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedSeoulDracoLoader());

    loader.load(
      '/models/ARTPOP_GALLERY_BASE_V2.glb',
      (gltf) => {
        try {
          const root = gltf.scene;
          root.updateMatrixWorld(true);

          const rawParts: Array<{
            geo: THREE.BufferGeometry;
            mat: THREE.Material;
            matName: string;
            isGlass: boolean;
            isLamp: boolean;
          }> = [];
          const overallBox = new THREE.Box3();
          const tmpBox = new THREE.Box3();
          const sourceGeosToDispose = new Set<THREE.BufferGeometry>();

          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry) return;
            sourceGeosToDispose.add(mesh.geometry);
            const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (!mat) return;
            const mName = String(mat.name || '');
            // Strip any giant studio backdrop if present
            if (/studio background/i.test(mName)) {
              mat.dispose();
              return;
            }

            const bakedGeo = mesh.geometry.clone();
            bakedGeo.applyMatrix4(mesh.matrixWorld);
            bakedGeo.computeBoundingBox();
            if (bakedGeo.boundingBox) {
              tmpBox.copy(bakedGeo.boundingBox);
              overallBox.union(tmpBox);
            }

            const stdMat = mat as THREE.MeshStandardMaterial;
            const isGlass = Boolean(stdMat.transparent || /glass/i.test(mName));
            const isLamp = /warm lamp/i.test(mName);
            if (isGlass) {
              stdMat.depthWrite = false;
            }
            if (isLamp) {
              stdMat.emissiveIntensity = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED
                ? 0.9
                : Math.max(1.6, stdMat.emissiveIntensity || 1.6);
            } else if (
              SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED &&
              stdMat.emissiveMap &&
              typeof stdMat.emissiveIntensity === 'number'
            ) {
              // Moderate gallery window emissive glow so interiors feel softly lit without blowing out in daylight
              stdMat.emissiveIntensity = Math.min(stdMat.emissiveIntensity, 0.45);
            }
            if (stdMat.map) {
              stdMat.map.colorSpace = THREE.SRGBColorSpace;
              stdMat.map.userData.shared = true;
              stdMat.map.needsUpdate = true;
            }
            if (stdMat.emissiveMap) {
              stdMat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
              stdMat.emissiveMap.userData.shared = true;
              stdMat.emissiveMap.needsUpdate = true;
            }
            stdMat.needsUpdate = true;

            rawParts.push({ geo: bakedGeo, mat: stdMat, matName: mName, isGlass, isLamp });
          });
          sourceGeosToDispose.forEach((g) => g.dispose());

          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          overallBox.getSize(size);
          overallBox.getCenter(center);

          const maxFootprint = Math.max(0.001, size.x, size.z);
          const unitScale = 0.96 / maxFootprint;
          const unitWidth = Math.max(0.6, size.x * unitScale);
          const unitDepth = Math.max(0.6, size.z * unitScale);
          const unitHeight = Math.max(0.75, size.y * unitScale);
          const normMat = new THREE.Matrix4()
            .makeScale(unitScale, unitScale, unitScale)
            .multiply(new THREE.Matrix4().makeTranslation(-center.x, -overallBox.min.y, -center.z));

          const parts: SeoulGalleryV3Part[] = [];
          for (let i = 0; i < rawParts.length; i++) {
            const { geo, mat, matName, isGlass, isLamp } = rawParts[i];
            geo.applyMatrix4(normMat);
            geo.computeBoundingBox();
            geo.computeBoundingSphere();

            const stdMat = mat as THREE.MeshStandardMaterial;
            // Building shadows are handled by a dedicated 12-tri shadow proxy InstancedMesh
            // so detailed gallery geometry never renders into the shadow pass!
            if (geo.getAttribute('uv') && stdMat.map) {
              const { bodyGeo, roofGeo } = splitNormalizedUvGalleryRoofGeometry(geo, unitHeight);
              bodyGeo.userData.shared = true;
              mat.userData.shared = true;
              parts.push({
                geometry: bodyGeo,
                material: mat,
                castShadow: false,
                receiveShadow: true,
                isRoof: false,
              });
              if (roofGeo) {
                const roofShadeTex = buildGalleryRoofShadeTexture(stdMat.map);
                const roofMat = new THREE.MeshStandardMaterial({
                  color: 0xffffff,
                  map: roofShadeTex || undefined,
                  roughness: 0.76,
                  metalness: 0.0,
                });
                roofGeo.userData.shared = true;
                roofMat.userData.shared = true;
                parts.push({
                  geometry: roofGeo,
                  material: roofMat,
                  castShadow: false,
                  receiveShadow: true,
                  isRoof: true,
                });
              }
            } else {
              geo.userData.shared = true;
              mat.userData.shared = true;
              parts.push({
                geometry: geo,
                material: mat,
                castShadow: false,
                receiveShadow: !isGlass && !isLamp,
                isRoof: false,
              });
            }
          }

          resolve({ parts, unitWidth, unitDepth, unitHeight });
        } catch (err) {
          cachedGalleryV3Promise = null;
          reject(err);
        }
      },
      undefined,
      (err) => {
        cachedGalleryV3Promise = null;
        reject(err);
      }
    );
  });
  return cachedGalleryV3Promise;
}

export const SEOUL_CUSTOM_PLOT_BUILDING_MODELS: Record<string, string> = {
  'A-050': '/models/GYEONGBOKGUNG.glb',
  'A-098': '/models/ARTPOP_MUSIC_STUDIO_V2.glb',
  'A-109': '/models/ARTPop_VerbleStudio_144KB.glb',
  'B-085': '/models/NAMSAN_TOWER.glb',
  'B-111': '/models/VERDITER_BLUE_V2_194KB.glb',
  'E-022': '/models/LOTTE_WORLD_TOWER.glb',
  'E-089': '/models/JAMSIL_STADIUM_V2.glb',
};

export interface SeoulCustomBuildingPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  receiveShadow: boolean;
}

export interface SeoulCustomBuildingTemplate {
  plotCode: string;
  parts: SeoulCustomBuildingPart[];
  unitWidth: number;
  unitDepth: number;
  unitHeight: number;
}

let cachedCustomBuildingTemplatesPromise: Promise<Record<string, SeoulCustomBuildingTemplate>> | null = null;

function loadSingleSeoulCustomBuildingTemplate(
  plotCode: string,
  modelUrl: string
): Promise<SeoulCustomBuildingTemplate | null> {
  return new Promise((resolve) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedSeoulDracoLoader());
    loader.setMeshoptDecoder(MeshoptDecoder);

    const startLoad = () => {
      loader.load(
        modelUrl,
        (gltf) => {
          try {
            const root = gltf.scene;
            root.updateMatrixWorld(true);

            const rawParts: Array<{
              geo: THREE.BufferGeometry;
              mat: THREE.Material;
              isGlass: boolean;
              isLamp: boolean;
              isSign: boolean;
            }> = [];
            const overallBox = new THREE.Box3();
            const tmpBox = new THREE.Box3();
            const tmpSize = new THREE.Vector3();

            const sourceGeosToDispose = new Set<THREE.BufferGeometry>();
            root.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (!mesh.isMesh || !mesh.geometry) return;
              sourceGeosToDispose.add(mesh.geometry);
              const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
              if (!mat) return;
              const mName = String(mat.name || '');

              const bakedGeo = mesh.geometry.clone();
              bakedGeo.applyMatrix4(mesh.matrixWorld);
              bakedGeo.computeBoundingBox();
              if (bakedGeo.boundingBox) {
                tmpBox.copy(bakedGeo.boundingBox);
                tmpBox.getSize(tmpSize);
                const isGiantBackdrop =
                  /studio\s*(floor|background)/i.test(mName) ||
                  ((tmpSize.x > 30 || tmpSize.z > 30) && tmpSize.y < 0.25);
                if (isGiantBackdrop) {
                  bakedGeo.dispose();
                  mat.dispose();
                  return;
                }
                overallBox.union(tmpBox);
              } else if (/studio\s*(floor|background)/i.test(mName)) {
                bakedGeo.dispose();
                mat.dispose();
                return;
              }

              const stdMat = mat as THREE.MeshStandardMaterial;
              const isGlass = Boolean(stdMat.transparent || /glass|glazing/i.test(mName));
              const isLamp = /warm\s*(lamp|emissive|diffuser)/i.test(mName);
              const isSign = /sign/i.test(mName);
              if (isGlass) {
                stdMat.depthWrite = false;
              }
              if (isLamp && typeof stdMat.emissiveIntensity === 'number') {
                stdMat.emissiveIntensity = SEOUL_EXTERIOR_GRAPHIC_V2_ENABLED
                  ? Math.min(stdMat.emissiveIntensity || 1.1, 1.1)
                  : Math.max(1.8, stdMat.emissiveIntensity || 1.8);
              }
              stdMat.needsUpdate = true;

              rawParts.push({ geo: bakedGeo, mat: stdMat, isGlass, isLamp, isSign });
            });
            sourceGeosToDispose.forEach((g) => g.dispose());

            if (rawParts.length === 0 || overallBox.isEmpty()) {
              resolve(null);
              return;
            }

            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            overallBox.getSize(size);
            overallBox.getCenter(center);

            const maxFootprint = Math.max(0.001, size.x, size.z);
            const unitScale = 0.96 / maxFootprint;
            const unitWidth = Math.max(0.6, size.x * unitScale);
            const unitDepth = Math.max(0.6, size.z * unitScale);
            const unitHeight = Math.max(0.75, size.y * unitScale);
            const normMat = new THREE.Matrix4()
              .makeScale(unitScale, unitScale, unitScale)
              .multiply(new THREE.Matrix4().makeTranslation(-center.x, -overallBox.min.y, -center.z));

            const parts: SeoulCustomBuildingPart[] = rawParts.map(({ geo, mat, isGlass, isLamp, isSign }) => {
              geo.applyMatrix4(normMat);
              geo.computeBoundingBox();
              geo.computeBoundingSphere();
              geo.userData.shared = true;
              mat.userData.shared = true;
              const std = mat as THREE.MeshStandardMaterial;
              if (std.map) std.map.userData = { ...(std.map.userData || {}), shared: true };
              if (std.emissiveMap) std.emissiveMap.userData = { ...(std.emissiveMap.userData || {}), shared: true };
              return {
                geometry: geo,
                material: mat,
                receiveShadow: !isGlass && !isLamp && !isSign,
              };
            });

            resolve({ plotCode, parts, unitWidth, unitDepth, unitHeight });
          } catch (err) {
            console.warn(`[WorldMap] Failed to normalize custom building ${plotCode} (${modelUrl}):`, err);
            resolve(null);
          }
        },
        undefined,
        (err) => {
          console.warn(`[WorldMap] Failed to load custom building ${plotCode} (${modelUrl}):`, err);
          resolve(null);
        }
      );
    };

    Promise.resolve(MeshoptDecoder.ready).then(startLoad, startLoad);
  });
}

export function loadSeoulCustomBuildingTemplates(): Promise<Record<string, SeoulCustomBuildingTemplate>> {
  if (cachedCustomBuildingTemplatesPromise) return cachedCustomBuildingTemplatesPromise;
  const entries = Object.entries(SEOUL_CUSTOM_PLOT_BUILDING_MODELS);
  cachedCustomBuildingTemplatesPromise = Promise.all(
    entries.map(([code, url]) => loadSingleSeoulCustomBuildingTemplate(code, url))
  ).then((results) => {
    const out: Record<string, SeoulCustomBuildingTemplate> = {};
    for (let i = 0; i < results.length; i++) {
      const tpl = results[i];
      if (tpl) out[tpl.plotCode] = tpl;
    }
    if (Object.keys(out).length === 0) {
      cachedCustomBuildingTemplatesPromise = null;
    }
    return out;
  });
  return cachedCustomBuildingTemplatesPromise;
}

export function instantiateSeoulCustomBuilding(
  template: SeoulCustomBuildingTemplate,
  slot: SeoulBuildingSlot
): THREE.Group {
  const [wx, wy, wz] = slot.position_xyz;
  const sc = Math.max(0.5, Number(slot.size_units) || 1);
  const group = new THREE.Group();
  group.name = `SEOUL_CUSTOM_BUILDING_${template.plotCode}`;
  group.position.set(wx, wy, wz);
  group.rotation.set(0, slot.yaw_y_rad_for_model_front_plus_z, 0);
  group.scale.set(sc, sc, sc);

  for (let i = 0; i < template.parts.length; i++) {
    const part = template.parts[i];
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.receiveShadow;
    mesh.receiveShadow = part.receiveShadow;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  }
  group.matrixAutoUpdate = false;
  group.updateMatrix();
  return group;
}

export interface SeoulClickableTargetSpec<T = unknown> {
  slotIndex: number;
  worldX: number;
  worldZ: number;
  roofH: number;
  data: T;
}

export interface SeoulBuildingLODController<T = unknown> {
  group: THREE.Group;
  clickableMesh: THREE.InstancedMesh | null;
  clickableEntries: SeoulClickableTargetSpec<T>[];
  updateLOD: (
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    isOverview: boolean,
    force?: boolean
  ) => void;
  getStats: () => { visibleCount: number; shadowCount: number; totalSlots: number };
}

/**
 * Unified Full-Detail Frustum-Culled InstancedMesh + Shadow Proxy + Instanced Click Hitbox controller for all 520 Seoul buildings:
 * - EVERY building inside the camera view renders in 100% full Gallery_v3_33KB.glb detail at ALL distances (no near/far low-poly swap!).
 * - Off-screen / behind-camera buildings are tightly frustum-culled into 6 shared InstancedMeshes (6 draw calls total vs 144!).
 * - Shadow Proxy (<= 13u walk / <= 34u overview, max 84): 1 shared InstancedMesh (12-tri invisible box with castShadow=true).
 * - Clickable Hitboxes: 1 shared InstancedMesh (material.visible=false -> 0 draw calls) mapping hit.instanceId -> clickableEntries[instanceId].
 * Zero per-frame heap allocations inside updateLOD().
 */
export function createSeoulBuildingLODController<T = unknown>(
  template: SeoulGalleryV3Template | null,
  slots: SeoulBuildingSlot[],
  roofHexBySlotIndex?: number[],
  clickableTargets: SeoulClickableTargetSpec<T>[] = [],
  excludedDetailSlotIndices?: Set<number>
): SeoulBuildingLODController<T> {
  const group = new THREE.Group();
  group.name = 'SEOUL_GALLERY_INSTANCED_ROOT';

  const totalSlots = slots.length;
  if (totalSlots === 0) {
    return {
      group,
      clickableMesh: null,
      clickableEntries: [],
      updateLOD: () => {},
      getStats: () => ({ visibleCount: 0, shadowCount: 0, totalSlots: 0 }),
    };
  }

  const unitW = template ? template.unitWidth : 0.90;
  const unitD = template ? template.unitDepth : 0.86;
  const unitH = template ? template.unitHeight : 1.02;

  // Pre-compute all 520 slot transforms, bounding spheres, and roof colors ONCE (zero render-loop allocation)
  const slotMatrices: THREE.Matrix4[] = new Array(totalSlots);
  const slotX = new Float32Array(totalSlots);
  const slotY = new Float32Array(totalSlots);
  const slotZ = new Float32Array(totalSlots);
  const slotRadius = new Float32Array(totalSlots);
  const slotRoofColors: THREE.Color[] = new Array(totalSlots);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < totalSlots; i++) {
    const s = slots[i];
    const [wx, wy, wz] = s.position_xyz;
    const sc = Math.max(0.5, Number(s.size_units) || 1);
    slotX[i] = wx;
    slotY[i] = wy + unitH * sc * 0.5;
    slotZ[i] = wz;
    // Generous sphere radius so buildings never pop at viewport edges during camera rotation
    slotRadius[i] = Math.max(1.85, sc * 1.85);
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, s.yaw_y_rad_for_model_front_plus_z, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    slotMatrices[i] = dummy.matrix.clone();

    const roofHex =
      roofHexBySlotIndex && roofHexBySlotIndex[i] !== undefined
        ? roofHexBySlotIndex[i]
        : resolveSeoulRoofColorHex('auto', wx, wz, i);
    slotRoofColors[i] = new THREE.Color(roofHex);
  }

  const initColor = slotRoofColors[0] || new THREE.Color(0x4c5872);

  // === FULL-DETAIL Gallery_v3_33KB Shared InstancedMesh Pool (6 draw calls for ALL visible buildings at any distance!) ===
  const detailMeshes: Array<{ mesh: THREE.InstancedMesh; isRoof: boolean }> = [];
  if (template && template.parts.length > 0) {
    for (let pIdx = 0; pIdx < template.parts.length; pIdx++) {
      const part = template.parts[pIdx];
      const inst = new THREE.InstancedMesh(part.geometry, part.material, totalSlots);
      inst.castShadow = false;
      inst.receiveShadow = part.receiveShadow;
      inst.frustumCulled = false;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Pre-allocate instanceColor at FULL totalSlots capacity BEFORE modifying inst.count!
      if (part.isRoof) {
        for (let k = 0; k < totalSlots; k++) inst.setColorAt(k, initColor);
        if (inst.instanceColor) {
          inst.instanceColor.setUsage(THREE.DynamicDrawUsage);
          inst.instanceColor.needsUpdate = true;
        }
      }
      inst.count = 0;
      inst.visible = false;
      group.add(inst);
      detailMeshes.push({ mesh: inst, isRoof: Boolean(part.isRoof) });
    }
  } else {
    // Fallback only if GLB failed to load
    const fbBodyGeo = new THREE.BoxGeometry(unitW * 0.86, unitH * 0.62, unitD * 0.84);
    fbBodyGeo.translate(0, unitH * 0.31, 0);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-unitW * 0.48, 0);
    roofShape.lineTo(unitW * 0.48, 0);
    roofShape.lineTo(0, unitH * 0.40);
    roofShape.closePath();
    const fbRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: unitD * 0.92, bevelEnabled: false });
    fbRoofGeo.translate(0, unitH * 0.60, -unitD * 0.46);
    fbRoofGeo.computeVertexNormals();
    const fbBodyInst = new THREE.InstancedMesh(
      fbBodyGeo,
      new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.78 }),
      totalSlots
    );
    const fbRoofInst = new THREE.InstancedMesh(
      fbRoofGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 }),
      totalSlots
    );
    for (let k = 0; k < totalSlots; k++) fbRoofInst.setColorAt(k, initColor);
    if (fbRoofInst.instanceColor) {
      fbRoofInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
      fbRoofInst.instanceColor.needsUpdate = true;
    }
    [
      { mesh: fbBodyInst, isRoof: false },
      { mesh: fbRoofInst, isRoof: true },
    ].forEach((entry) => {
      entry.mesh.castShadow = false;
      entry.mesh.receiveShadow = true;
      entry.mesh.frustumCulled = false;
      entry.mesh.matrixAutoUpdate = false;
      entry.mesh.updateMatrix();
      entry.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      entry.mesh.count = 0;
      entry.mesh.visible = false;
      group.add(entry.mesh);
      detailMeshes.push(entry);
    });
  }

  // === Ultra-Light 12-Tri Building Shadow Proxy (1 draw call) ===
  const MAX_SHADOW = Math.min(totalSlots, 84);
  const shadowProxyGeo = new THREE.BoxGeometry(unitW * 0.84, unitH * 0.86, unitD * 0.82);
  shadowProxyGeo.translate(0, unitH * 0.43, 0);
  const shadowProxyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const shadowProxyInst = new THREE.InstancedMesh(shadowProxyGeo, shadowProxyMat, MAX_SHADOW);
  shadowProxyInst.castShadow = true;
  shadowProxyInst.receiveShadow = false;
  shadowProxyInst.frustumCulled = false;
  shadowProxyInst.matrixAutoUpdate = false;
  shadowProxyInst.updateMatrix();
  shadowProxyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadowProxyInst.count = 0;
  shadowProxyInst.visible = false;
  group.add(shadowProxyInst);

  // === SHARED CLICKABLE HITBOX InstancedMesh (0 GPU draw calls, instanceId -> clickableEntries) ===
  let clickableMesh: THREE.InstancedMesh | null = null;
  const clickableEntries: SeoulClickableTargetSpec<T>[] = [];
  if (clickableTargets.length > 0) {
    const hitGeo = new THREE.BoxGeometry(unitW * 1.06, unitH * 1.06, unitD * 1.06);
    hitGeo.translate(0, unitH * 0.53, 0);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    clickableMesh = new THREE.InstancedMesh(hitGeo, hitMat, clickableTargets.length);
    for (let i = 0; i < clickableTargets.length; i++) {
      const target = clickableTargets[i];
      clickableEntries.push(target);
      clickableMesh.setMatrixAt(i, slotMatrices[target.slotIndex]);
    }
    clickableMesh.instanceMatrix.needsUpdate = true;
    clickableMesh.computeBoundingSphere();
    clickableMesh.frustumCulled = false;
    clickableMesh.matrixAutoUpdate = false;
    clickableMesh.updateMatrix();
    group.add(clickableMesh);
  }

  // Reusable frustum culling math objects (ZERO per-frame heap allocations)
  const frustum = new THREE.Frustum();
  const projScreenMat = new THREE.Matrix4();
  const tmpSphere = new THREE.Sphere(new THREE.Vector3(), 1.0);
  const camDir = new THREE.Vector3();

  const SHADOW_WALK_R2 = 13.0 * 13.0;
  const SHADOW_OVERVIEW_R2 = 34.0 * 34.0;

  let lastCamX = Infinity;
  let lastCamY = Infinity;
  let lastCamZ = Infinity;
  let lastDirX = 0;
  let lastDirY = 0;
  let lastDirZ = -1;
  let lastProj00 = 0;
  let lastIsOverview = false;
  let curVisibleCount = 0;
  let curShadowCount = 0;

  const updateLOD = (
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    isOverview: boolean,
    force = false
  ) => {
    camera.updateMatrixWorld();
    camera.getWorldDirection(camDir);
    const camPos = camera.position;
    const camMoveSq =
      (camPos.x - lastCamX) * (camPos.x - lastCamX) +
      (camPos.y - lastCamY) * (camPos.y - lastCamY) +
      (camPos.z - lastCamZ) * (camPos.z - lastCamZ);
    const dirDot = camDir.x * lastDirX + camDir.y * lastDirY + camDir.z * lastDirZ;
    const proj00 = camera.projectionMatrix.elements[0];

    if (
      !force &&
      isOverview === lastIsOverview &&
      camMoveSq < 0.65 * 0.65 &&
      dirDot > 0.996 &&
      Math.abs(proj00 - lastProj00) < 1e-4
    ) {
      return;
    }
    lastCamX = camPos.x;
    lastCamY = camPos.y;
    lastCamZ = camPos.z;
    lastDirX = camDir.x;
    lastDirY = camDir.y;
    lastDirZ = camDir.z;
    lastProj00 = proj00;
    lastIsOverview = isOverview;

    projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMat);

    const activeShadowR2 = isOverview ? SHADOW_OVERVIEW_R2 : SHADOW_WALK_R2;
    let visCount = 0;
    let shadowCount = 0;

    for (let i = 0; i < totalSlots; i++) {
      if (excludedDetailSlotIndices && excludedDetailSlotIndices.has(i)) continue;

      const sx = slotX[i];
      const sz = slotZ[i];
      const dx = sx - focusX;
      const dz = sz - focusZ;
      const d2 = dx * dx + dz * dz;
      const mat = slotMatrices[i];

      if (d2 <= activeShadowR2 && shadowCount < MAX_SHADOW) {
        shadowProxyInst.setMatrixAt(shadowCount, mat);
        shadowCount++;
      }

      tmpSphere.center.set(sx, slotY[i], sz);
      tmpSphere.radius = slotRadius[i] + 1.6;
      if (!frustum.intersectsSphere(tmpSphere)) continue;

      const roofCol = slotRoofColors[i];
      for (let p = 0; p < detailMeshes.length; p++) {
        const entry = detailMeshes[p];
        entry.mesh.setMatrixAt(visCount, mat);
        if (entry.isRoof) {
          entry.mesh.setColorAt(visCount, roofCol);
        }
      }
      visCount++;
    }

    curVisibleCount = visCount;
    curShadowCount = shadowCount;

    for (let p = 0; p < detailMeshes.length; p++) {
      const entry = detailMeshes[p];
      entry.mesh.count = visCount;
      entry.mesh.visible = visCount > 0;
      if (visCount > 0) {
        entry.mesh.instanceMatrix.needsUpdate = true;
        if (entry.isRoof && entry.mesh.instanceColor) {
          entry.mesh.instanceColor.needsUpdate = true;
        }
      }
    }

    shadowProxyInst.count = shadowCount;
    shadowProxyInst.visible = shadowCount > 0;
    if (shadowCount > 0) {
      shadowProxyInst.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    group,
    clickableMesh,
    clickableEntries,
    updateLOD,
    getStats: () => ({
      visibleCount: curVisibleCount,
      shadowCount: curShadowCount,
      totalSlots,
    }),
  };
}
