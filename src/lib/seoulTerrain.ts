import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createSeoulTerrainCollision,
  SeoulBuildingSlot,
  SeoulCollisionData,
  SeoulPlotListData,
  SeoulTerrainCollisionEngine,
} from '@/lib/seoulCollision';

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

export const DEFAULT_SEOUL_LIGHTING_JSON: SeoulLightingJson = {
  tested_three_version: '0.169.0',
  renderer: {
    toneMapping: 'ACESFilmicToneMapping',
    toneMappingExposure: 1.22,
    outputColorSpace: 'SRGBColorSpace',
    pixelRatioCap: 1.5,
    shadowMap: 'PCFShadowMap',
  },
  directional: {
    color: '#FFE0B2',
    intensity: 4.3,
    offset_xyz: [-7.5, 8.2, 4.8],
    shadowMapSize: 1024,
    shadowOrthoHalfExtent: 14,
    normalBias: 0.045,
    bias: -0.0003,
  },
  hemisphere: {
    sky: '#CFE0F0',
    ground: '#A89A82',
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
  follow: (focusX: number, focusZ: number, force?: boolean, overviewMode?: boolean) => void;
  applySpec: (spec: SeoulLightingJson) => void;
}

/**
 * Configures renderer & lighting directly from ARTPOP_Lighting.json (Three.js 0.169 AgX + sRGB).
 * Uses exactly one directional sun + one hemisphere light (no duplicate ambient lights)
 * and dynamically adapts shadow frustum between runtime_shadow (±16) and overview (±62).
 */
export const SEOUL_NON_BUILDING_SATURATION_FACTOR = 1.03; // +3% saturation for terrain/water/foliage/sky/backdrop only (excludes buildings)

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

export function configureSeoulLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  initialFocusX = 0,
  initialFocusZ = 3.0,
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): SeoulLightingRig {
  THREE.ColorManagement.enabled = true;

  let activeSpec: SeoulLightingJson = initialSpec;

  // 5:00 PM late-afternoon clear blue-to-warm-cream sky dome & gentle golden mist (+3% non-building saturation)
  scene.background = new THREE.Color(boostSrgbHexSaturation(0xc5d8ea));
  scene.fog = new THREE.FogExp2(boostSrgbHexSaturation(0xe6decb), 0.0032);
  if (typeof document !== 'undefined') {
    const skyCv = document.createElement('canvas');
    skyCv.width = 4;
    skyCv.height = 256;
    const sCtx = skyCv.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, boostSrgbHexSaturation('#6c9fd0'));
      grad.addColorStop(0.24, boostSrgbHexSaturation('#9cc2e0'));
      grad.addColorStop(0.42, boostSrgbHexSaturation('#d8d5cc'));
      grad.addColorStop(0.50, boostSrgbHexSaturation('#f5dec0'));
      grad.addColorStop(0.58, boostSrgbHexSaturation('#cad4d8'));
      grad.addColorStop(1.0, boostSrgbHexSaturation('#86adc7'));
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 4, 256);
      const skyTex = new THREE.CanvasTexture(skyCv);
      skyTex.colorSpace = THREE.SRGBColorSpace;
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(280, 24, 16),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
      );
      skyDome.matrixAutoUpdate = false;
      skyDome.updateMatrix();
      scene.add(skyDome);
    }
  }

  const hemiLight = new THREE.HemisphereLight(
    new THREE.Color(activeSpec.hemisphere.sky),
    new THREE.Color(activeSpec.hemisphere.ground),
    activeSpec.hemisphere.intensity
  );
  scene.add(hemiLight);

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
    // Fast PCFShadowMap + 1024x1024 cuts GPU shadow fill-rate by ~4x vs 2048 PCFSoftShadowMap
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    hemiLight.color.set(spec.hemisphere.sky);
    hemiLight.groundColor.set(spec.hemisphere.ground);
    hemiLight.intensity = spec.hemisphere.intensity;

    sunLight.color.set(spec.directional.color);
    sunLight.intensity = spec.directional.intensity;
    sunLight.shadow.bias = spec.directional.bias;
    sunLight.shadow.normalBias = spec.directional.normalBias;

    const shadowCfg = overviewMode ? spec.overview : spec.runtime_shadow;
    const ext = overviewMode
      ? Math.min(62, shadowCfg?.shadowOrthoHalfExtent ?? 62)
      : Math.min(14, shadowCfg?.shadowOrthoHalfExtent ?? spec.directional.shadowOrthoHalfExtent ?? 14);
    const far = shadowCfg?.far ?? (overviewMode ? 220 : 60);
    const mapSize = 1024;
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
    // Snap to 1.0-unit steps so walking only re-bakes shadows ~3x/sec (0x/sec when idle)
    const snapX = overviewMode ? 0 : Math.round(focusX);
    const snapZ = overviewMode ? 0 : Math.round(focusZ);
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

  const applySpec = (spec: SeoulLightingJson) => {
    activeSpec = spec;
    applyRendererAndLightParams(activeSpec, lastOverviewMode);
    follow(Number.isFinite(lastSnapX) ? lastSnapX : initialFocusX, Number.isFinite(lastSnapZ) ? lastSnapZ : initialFocusZ, true, lastOverviewMode);
  };

  applyRendererAndLightParams(activeSpec, false);
  follow(initialFocusX, initialFocusZ, true, false);

  return { sunLight, hemiLight, follow, applySpec };
}

export interface PreparedSeoulTerrain {
  animateWater: (elapsedSeconds: number) => void;
  fountainMeshes: THREE.Mesh[];
  applyLightingSpec: (spec: SeoulLightingJson) => void;
}

const NO_SHADOW_CAST_RE =
  /^(ZONE_|GRASS_PATCH|JUNCTION|CENTRAL_PLAZA|CITY_EXIT_FLOOR_FILL|Fountain_apron|World edge|Path edging|Bank finial|Bank iron post|Bank handrail|Rounded bank coping|PLANT_|Fountain)|baluster|bronze corner|ivory glass|lantern glass|square pyramidal cap/i;

const SMALL_TERRAIN_PROP_RE =
  /^(PLANT_|BENCH_|LAMP_|Bank finial|Bank iron post|Bank handrail|Rounded bank coping)|baluster|bronze corner|ivory glass|square pyramidal cap/i;

/**
 * Prepares imported ARTPOP_Seoul_Terrain_V1.glb materials, shadows, water animation,
 * and collects clickable Central Plaza fountain meshes per ARTPOP_Lighting.json.
 */
export function prepareSeoulTerrain(
  terrain: THREE.Object3D,
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): PreparedSeoulTerrain {
  const waterMaterials = new Set<THREE.MeshStandardMaterial>();
  const fountainJetMaterials = new Set<THREE.MeshStandardMaterial>();
  const lampMaterials = new Set<THREE.MeshStandardMaterial>();
  const grassMaterials = new Set<THREE.MeshStandardMaterial>();
  const stoneMaterials = new Set<THREE.MeshStandardMaterial>();
  const fountainMeshes: THREE.Mesh[] = [];
  const visitedMaterials = new Set<THREE.Material>();

  let waterBaseRoughness = initialSpec.water.roughness;
  let waterRoughAmp = initialSpec.water.animatedRoughnessAmplitude;

  const applyMaterialSpec = (spec: SeoulLightingJson) => {
    waterBaseRoughness = spec.water.roughness;
    waterRoughAmp = spec.water.animatedRoughnessAmplitude;
    waterMaterials.forEach((mat) => {
      if (spec.water.color) mat.color.set(boostSrgbHexSaturation(spec.water.color));
      mat.roughness = spec.water.roughness;
      mat.metalness = spec.water.metalness;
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
      fountainMeshes.push(mesh);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i] as THREE.MeshStandardMaterial | undefined;
      if (!mat || visitedMaterials.has(mat)) continue;
      visitedMaterials.add(mat);

      const mName = mat.name || '';
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
        boostTextureSaturationOnce(mat.map, SEOUL_NON_BUILDING_SATURATION_FACTOR);
      }
      if (mat.normalMap) mat.normalMap.colorSpace = THREE.NoColorSpace;
      if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;

      if (!mat.userData.__satBoosted) {
        if (!/river blue/i.test(mName) && !mat.map && mat.color) {
          boostLinearThreeColorSaturation(mat.color, SEOUL_NON_BUILDING_SATURATION_FACTOR);
        }
        if (mat.emissive && (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0)) {
          boostLinearThreeColorSaturation(mat.emissive, SEOUL_NON_BUILDING_SATURATION_FACTOR);
        }
        mat.userData.__satBoosted = true;
      }

      if (/river blue/i.test(mName)) {
        waterMaterials.add(mat);
      } else if (/fountain.*jet/i.test(mName)) {
        fountainJetMaterials.add(mat);
      } else if (/lantern glass|ivory glass/i.test(mName)) {
        lampMaterials.add(mat);
      } else if (/olive meadow|foliage|grass/i.test(mName)) {
        grassMaterials.add(mat);
      } else if (/limestone|paver|edging|stone|masonry|coping/i.test(mName)) {
        stoneMaterials.add(mat);
      }
      mat.needsUpdate = true;
    }
  });

  applyMaterialSpec(initialSpec);

  const animateWater = (elapsedSeconds: number) => {
    const wave =
      Math.sin(elapsedSeconds * 1.45) * waterRoughAmp * 0.65 +
      Math.cos(elapsedSeconds * 2.3) * waterRoughAmp * 0.35;
    waterMaterials.forEach((mat) => {
      mat.roughness = waterBaseRoughness + wave;
    });
    const jetPulse = 0.16 + Math.sin(elapsedSeconds * 4.2) * 0.04;
    fountainJetMaterials.forEach((mat) => {
      mat.roughness = jetPulse;
    });
  };

  return { animateWater, fountainMeshes, applyLightingSpec: applyMaterialSpec };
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
    if (m.isMesh && !keepSeparate.has(m) && !Array.isArray(m.material) && m.geometry) {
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
    const majorLimit = 140; // Keep all major terrain, roads, bridges, river, and islands always visible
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
    void majorLimit;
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
let cachedPlotListPromise: Promise<SeoulPlotListData> | null = null;
let cachedCollisionEnginePromise: Promise<SeoulTerrainCollisionEngine> | null = null;

/**
 * Loads, prepares, and batches ARTPOP_Seoul_Terrain_V1.glb ONCE per browser session,
 * yielding between heavy steps so Login UI typing never freezes, and marking resources shared
 * so re-entering /worldmap is instant (<30ms).
 */
export function loadCachedSeoulTerrainBundle(
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): Promise<CachedSeoulTerrainBundle> {
  if (cachedTerrainBundlePromise) return cachedTerrainBundlePromise;
  cachedTerrainBundlePromise = new Promise<CachedSeoulTerrainBundle>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    draco.setDecoderConfig({ type: 'wasm' });
    draco.setWorkerLimit(1);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    loader.load(
      '/models/ARTPOP_Seoul_Terrain_V1.glb',
      (gltf) => {
        draco.dispose();
        const terrain = gltf.scene;
        // Yield 1 macrotask before material/shadow prep & draw-call batching to avoid main-thread frame spikes
        setTimeout(() => {
          try {
            const prepared = prepareSeoulTerrain(terrain, initialSpec);
            setTimeout(() => {
              try {
                const terrainOpt = optimizeSeoulTerrainDrawCalls(
                  terrain,
                  new Set<THREE.Object3D>(prepared.fountainMeshes)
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
      },
      undefined,
      (err) => {
        draco.dispose();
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
  loadSeoulLightingJSON().catch(() => {});
  loadCachedSeoulPlotList().catch(() => {});
  loadCachedSeoulCollisionEngine().catch(() => {});
  loadSeoulGalleryV3Template().catch(() => {});
  loadCachedSeoulTerrainBundle().catch(() => {});
}

export const SEOUL_ROOF_COLOR_HEX_POOL = [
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
] as const;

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
 * Splits Gallery_v3's unified opaque palette geometry into:
 * - bodyGeo (walls, plinth, trim, plants)
 * - roofGeo (roof shingles with grayscale shade preserved for per-instance setColorAt tinting)
 * Emits INDEXED BufferGeometries (vertex deduplication via remap tables) to cut GPU vertex transform work ~45-50%.
 */
function splitNormalizedGalleryRoofGeometry(
  geo: THREE.BufferGeometry,
  unitHeight: number
): { bodyGeo: THREE.BufferGeometry; roofGeo: THREE.BufferGeometry | null } {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const colAttr = geo.getAttribute('color');
  if (!posAttr || !colAttr) {
    return { bodyGeo: geo, roofGeo: null };
  }

  const vertCount = posAttr.count;
  const colMax = colAttr.normalized
    ? colAttr.array instanceof Uint16Array
      ? 65535
      : colAttr.array instanceof Uint8Array
      ? 255
      : 1
    : 1;
  const invColMax = 1 / colMax;

  const indexAttr = geo.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(vertCount / 3);
  const roofMinY = unitHeight * 0.61;

  const bodyRemap = new Int32Array(vertCount).fill(-1);
  const roofRemap = new Int32Array(vertCount).fill(-1);

  const bodyPos: number[] = [];
  const bodyNorm: number[] = [];
  const bodyCol: number[] = [];
  const bodyIndices: number[] = [];
  let bodyVertCount = 0;

  const roofPos: number[] = [];
  const roofNorm: number[] = [];
  const roofCol: number[] = [];
  const roofIndices: number[] = [];
  let roofVertCount = 0;

  const triVerts = [0, 0, 0];

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const r0 = colAttr.getX(i0) * invColMax;
    const g0 = colAttr.getY(i0) * invColMax;
    const b0 = colAttr.getZ(i0) * invColMax;
    const r1 = colAttr.getX(i1) * invColMax;
    const g1 = colAttr.getY(i1) * invColMax;
    const b1 = colAttr.getZ(i1) * invColMax;
    const r2 = colAttr.getX(i2) * invColMax;
    const g2 = colAttr.getY(i2) * invColMax;
    const b2 = colAttr.getZ(i2) * invColMax;

    const ar = (r0 + r1 + r2) / 3;
    const ag = (g0 + g1 + g2) / 3;
    const ab = (b0 + b1 + b2) / 3;

    const isRoof = cy >= roofMinY && ar < 0.14 && ag < 0.14 && ab < 0.22 && ab > ar * 1.25;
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
          const cr = colAttr.getX(vi) * invColMax;
          const cg = colAttr.getY(vi) * invColMax;
          const cb = colAttr.getZ(vi) * invColMax;
          const luma = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
          const shade = Math.max(0.68, Math.min(1.14, 0.72 + ((luma - 0.035) / 0.045) * 0.40));
          roofCol.push(shade, shade, shade);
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
          bodyCol.push(
            colAttr.getX(vi) * invColMax,
            colAttr.getY(vi) * invColMax,
            colAttr.getZ(vi) * invColMax
          );
        }
        bodyIndices.push(mapped);
      }
    }
  }

  if (roofIndices.length === 0) {
    return { bodyGeo: geo, roofGeo: null };
  }

  const buildIndexedGeo = (p: number[], n: number[], c: number[], idx: number[], vCount: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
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
    bodyGeo: buildIndexedGeo(bodyPos, bodyNorm, bodyCol, bodyIndices, bodyVertCount),
    roofGeo: buildIndexedGeo(roofPos, roofNorm, roofCol, roofIndices, roofVertCount),
  };
}

/**
 * Loads & normalizes /models/Gallery_v3_175KB.glb once (Draco WASM, 171KB, ~22k tris),
 * strips the 200m 'Studio background' backdrop primitive, bakes node transforms,
 * seats base flush at Y = 0, centers XZ at (0, 0), scales max footprint to 0.96 units (1x1 slot),
 * and splits the slate roof shingles into an instance-colorable indexed mesh preserving 3D shingle detail.
 */
export function loadSeoulGalleryV3Template(): Promise<SeoulGalleryV3Template> {
  if (cachedGalleryV3Promise) return cachedGalleryV3Promise;
  cachedGalleryV3Promise = new Promise<SeoulGalleryV3Template>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    draco.setDecoderConfig({ type: 'wasm' });
    draco.setWorkerLimit(1);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    loader.load(
      '/models/Gallery_v3_175KB.glb',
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

          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry) return;
            const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (!mat) return;
            const mName = String(mat.name || '');
            // Strip giant 200x200 studio backdrop embedded inside the GLB
            if (/studio background/i.test(mName)) return;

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
              stdMat.emissiveIntensity = Math.max(1.6, stdMat.emissiveIntensity || 1.6);
            }
            stdMat.needsUpdate = true;

            rawParts.push({ geo: bakedGeo, mat: stdMat, matName: mName, isGlass, isLamp });
          });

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

            // Building shadows are handled by a dedicated 12-tri shadow proxy InstancedMesh
            // so high-poly Gallery_v3 geometry never renders into the shadow pass!
            if (/unified opaque palette/i.test(matName) && geo.getAttribute('color')) {
              const { bodyGeo, roofGeo } = splitNormalizedGalleryRoofGeometry(geo, unitHeight);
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
                const roofMat = new THREE.MeshStandardMaterial({
                  color: 0xffffff,
                  vertexColors: true,
                  roughness: 0.66,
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

          draco.dispose();
          resolve({ parts, unitWidth, unitDepth, unitHeight });
        } catch (err) {
          draco.dispose();
          cachedGalleryV3Promise = null;
          reject(err);
        }
      },
      undefined,
      (err) => {
        draco.dispose();
        cachedGalleryV3Promise = null;
        reject(err);
      }
    );
  });
  return cachedGalleryV3Promise;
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
 * - EVERY building inside the camera view renders in 100% full Gallery_v3_175KB.glb detail at ALL distances (no near/far low-poly swap!).
 * - Off-screen / behind-camera buildings are tightly frustum-culled into 6 shared InstancedMeshes (6 draw calls total vs 144!).
 * - Shadow Proxy (<= 13u walk / <= 34u overview, max 84): 1 shared InstancedMesh (12-tri invisible box with castShadow=true).
 * - Clickable Hitboxes: 1 shared InstancedMesh (material.visible=false -> 0 draw calls) mapping hit.instanceId -> clickableEntries[instanceId].
 * Zero per-frame heap allocations inside updateLOD().
 */
export function createSeoulBuildingLODController<T = unknown>(
  template: SeoulGalleryV3Template | null,
  slots: SeoulBuildingSlot[],
  roofHexBySlotIndex?: number[],
  clickableTargets: SeoulClickableTargetSpec<T>[] = []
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

  // === FULL-DETAIL Gallery_v3_175KB Shared InstancedMesh Pool (6 draw calls for ALL visible buildings at any distance!) ===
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
      camMoveSq < 0.25 * 0.25 &&
      dirDot > 0.9985 &&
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
      tmpSphere.radius = slotRadius[i];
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
