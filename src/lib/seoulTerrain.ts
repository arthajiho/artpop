import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SeoulBuildingSlot } from '@/lib/seoulCollision';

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
    toneMapping: 'AgXToneMapping',
    toneMappingExposure: 1.38,
    outputColorSpace: 'SRGBColorSpace',
    pixelRatioCap: 1.5,
    shadowMap: 'PCFSoftShadowMap',
  },
  directional: {
    color: '#FFD29D',
    intensity: 3.1,
    offset_xyz: [-8, 7.5, 5],
    shadowMapSize: 2048,
    shadowOrthoHalfExtent: 16,
    normalBias: 0.045,
    bias: -0.0003,
  },
  hemisphere: {
    sky: '#B8C4E8',
    ground: '#B89578',
    intensity: 2.15,
  },
  materials: {
    baseColorTexture: 'sRGB',
    normalAndRoughnessTextures: 'NoColorSpace',
    lampEmissiveStrength: 2.4,
    grassMetallic: 0,
    stoneMetallic: 0,
  },
  water: {
    color: '#4179A6',
    roughness: 0.22,
    metalness: 0.12,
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

export const SEOUL_LIGHTING_SPEC = {
  renderer: {
    toneMappingExposure: DEFAULT_SEOUL_LIGHTING_JSON.renderer.toneMappingExposure,
    pixelRatioCap: DEFAULT_SEOUL_LIGHTING_JSON.renderer.pixelRatioCap,
  },
  directional: {
    color: 0xffd29d,
    intensity: DEFAULT_SEOUL_LIGHTING_JSON.directional.intensity,
    offset: DEFAULT_SEOUL_LIGHTING_JSON.directional.offset_xyz,
    runtimeMultiplier: DEFAULT_SEOUL_LIGHTING_JSON.runtime_shadow?.offsetMultiplier ?? 2,
    shadowMapSize: DEFAULT_SEOUL_LIGHTING_JSON.directional.shadowMapSize,
    shadowOrthoHalfExtent: DEFAULT_SEOUL_LIGHTING_JSON.directional.shadowOrthoHalfExtent,
    normalBias: DEFAULT_SEOUL_LIGHTING_JSON.directional.normalBias,
    bias: DEFAULT_SEOUL_LIGHTING_JSON.directional.bias,
    far: DEFAULT_SEOUL_LIGHTING_JSON.runtime_shadow?.far ?? 65,
  },
  hemisphere: {
    sky: 0xb8c4e8,
    ground: 0xb89578,
    intensity: DEFAULT_SEOUL_LIGHTING_JSON.hemisphere.intensity,
  },
  materials: {
    lampEmissiveStrength: DEFAULT_SEOUL_LIGHTING_JSON.materials.lampEmissiveStrength,
  },
  water: {
    baseRoughness: DEFAULT_SEOUL_LIGHTING_JSON.water.roughness,
    metalness: DEFAULT_SEOUL_LIGHTING_JSON.water.metalness,
    animatedRoughnessAmplitude: DEFAULT_SEOUL_LIGHTING_JSON.water.animatedRoughnessAmplitude,
  },
} as const;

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

export async function loadSeoulLightingJSON(): Promise<SeoulLightingJson> {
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
export function configureSeoulLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  initialFocusX = 0,
  initialFocusZ = 3.0,
  initialSpec: SeoulLightingJson = DEFAULT_SEOUL_LIGHTING_JSON
): SeoulLightingRig {
  THREE.ColorManagement.enabled = true;

  let activeSpec: SeoulLightingJson = initialSpec;

  // Luminous Golden-Hour / Twilight sky dome & warm dusk atmospheric horizon (낮과 밤 사이)
  scene.background = new THREE.Color(0xc9b4d4);
  scene.fog = new THREE.FogExp2(0xe2c7be, 0.0034);
  if (typeof document !== 'undefined') {
    const skyCv = document.createElement('canvas');
    skyCv.width = 4;
    skyCv.height = 256;
    const sCtx = skyCv.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#5e76ad');
      grad.addColorStop(0.24, '#8b8bbd');
      grad.addColorStop(0.42, '#cfa0a6');
      grad.addColorStop(0.50, '#f4c694');
      grad.addColorStop(0.58, '#c5a29c');
      grad.addColorStop(1.0, '#6a82a6');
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, spec.renderer.pixelRatioCap || 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type =
      spec.renderer.shadowMap === 'PCFShadowMap' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;

    hemiLight.color.set(spec.hemisphere.sky);
    hemiLight.groundColor.set(spec.hemisphere.ground);
    hemiLight.intensity = spec.hemisphere.intensity;

    sunLight.color.set(spec.directional.color);
    sunLight.intensity = spec.directional.intensity;
    sunLight.shadow.bias = spec.directional.bias;
    sunLight.shadow.normalBias = spec.directional.normalBias;

    const shadowCfg = overviewMode ? spec.overview : spec.runtime_shadow;
    const ext = shadowCfg?.shadowOrthoHalfExtent ?? spec.directional.shadowOrthoHalfExtent ?? 16;
    const far = shadowCfg?.far ?? (overviewMode ? 220 : 65);
    const mapSize = Math.min(2048, shadowCfg?.shadowMapSize ?? spec.directional.shadowMapSize ?? 2048);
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
    const snapX = overviewMode ? 0 : Math.round(focusX * 2) * 0.5;
    const snapZ = overviewMode ? 0 : Math.round(focusZ * 2) * 0.5;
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

const GROUND_NAME_RE =
  /^(ZONE_|GRASS_PATCH|JUNCTION|CENTRAL_PLAZA|CITY_EXIT_FLOOR_FILL|Fountain_apron|World edge|Path edging)/i;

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
      if (spec.water.color) mat.color.set(spec.water.color);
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
    const isGround = GROUND_NAME_RE.test(nodeName);
    const isFountain = /fountain/i.test(nodeName) && nodeName !== 'Fountain_apron';

    mesh.receiveShadow = true;
    mesh.castShadow = !isGround;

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
      }
      if (mat.normalMap) mat.normalMap.colorSpace = THREE.NoColorSpace;
      if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;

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

/**
 * Runtime draw-call optimization matching ARTPOP_Integration.md:
 * 1) 16-unit zone InstancedMesh batching for repeated meshes (trees, lamps, benches, bridge posts, etc.)
 * 2) 16-unit zone static geometry merging for unique single-material meshes
 * Reduces draw calls from ~3,813 to ~630 while keeping clickable fountain meshes separate.
 */
export function optimizeSeoulTerrainDrawCalls(
  terrain: THREE.Object3D,
  keepSeparate: Set<THREE.Object3D>
): { instancedBatches: number; mergedBatches: number } {
  terrain.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(terrain.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const worldPos = new THREE.Vector3();
  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();

  // Pass 1: Group meshes sharing identical (zone16, geometry, material, shadow flags) into InstancedMesh
  const instGroups = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; castShadow: boolean; receiveShadow: boolean; meshes: THREE.Mesh[] }>();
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
    const key = `${zx}_${zz}_${m.geometry.uuid}_${mat.uuid}_${m.castShadow ? 1 : 0}_${m.receiveShadow ? 1 : 0}`;
    let g = instGroups.get(key);
    if (!g) {
      g = { geometry: m.geometry, material: mat, castShadow: m.castShadow, receiveShadow: m.receiveShadow, meshes: [] };
      instGroups.set(key, g);
    }
    g.meshes.push(m);
  }

  const replacedByInstancing = new Set<THREE.Mesh>();
  let instancedBatches = 0;
  const batchRoot = new THREE.Group();
  batchRoot.name = 'SEOUL_OPTIMIZED_BATCHES';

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
    instancedBatches++;
  });

  replacedByInstancing.forEach((m) => {
    m.parent?.remove(m);
  });

  // Pass 2: Merge remaining unique static single-material meshes by 16-unit zone
  const mergeGroups = new Map<
    string,
    { material: THREE.Material; castShadow: boolean; receiveShadow: boolean; meshes: THREE.Mesh[] }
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
    const key = `${zx}_${zz}_${mat.uuid}_${attrSig}_${m.castShadow ? 1 : 0}_${m.receiveShadow ? 1 : 0}`;
    let g = mergeGroups.get(key);
    if (!g) {
      g = { material: mat, castShadow: m.castShadow, receiveShadow: m.receiveShadow, meshes: [] };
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
    mergedBatches++;

    for (let i = 0; i < group.meshes.length; i++) {
      const m = group.meshes[i];
      m.parent?.remove(m);
      // Only dispose geometry if not shared with anything kept
      if ((geoUseCount.get(m.geometry.uuid) || 0) <= 1) {
        m.geometry.dispose();
      }
    }
  });

  if (batchRoot.children.length > 0) {
    terrain.add(batchRoot);
  }

  // Freeze remaining static transforms
  terrain.traverse((obj) => {
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });

  return { instancedBatches, mergedBatches };
}

/**
 * Loads ARTPOP_Seoul_Terrain_V1.glb with Three.js r169 WASM Draco decoder.
 */
export function loadSeoulTerrainGLB(): Promise<{ scene: THREE.Group; disposeDecoder: () => void }> {
  return new Promise((resolve, reject) => {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    draco.setDecoderConfig({ type: 'wasm' });
    draco.setWorkerLimit(2);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    loader.load(
      '/models/ARTPOP_Seoul_Terrain_V1.glb',
      (gltf) => {
        resolve({
          scene: gltf.scene,
          disposeDecoder: () => draco.dispose(),
        });
      },
      undefined,
      (err) => {
        draco.dispose();
        reject(err);
      }
    );
  });
}

// === STORYBOOK SEOUL LANDMARKS & GALLERY ARCHITECTURAL BUILDERS ===

function createWarmWindowMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xfff2c8,
    emissive: 0xffba49,
    emissiveIntensity: 1.05,
    roughness: 0.28,
  });
}

/**
 * LANDMARK_NAMSAN_001 (2x2 slot) — Iconic Namsan Seoul Tower on Namsan Hill
 */
export function buildSeoulLandmarkNamsan(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe9e1d5, roughness: 0.8 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd4c9b8, roughness: 0.82 });
  const towerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc94136, roughness: 0.52 });
  const winMat = createWarmWindowMat();
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.5, metalness: 0.25 });

  // Stepped circular plaza plinth (fits cleanly inside 2x2 footprint = radius <= 0.96)
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.94, 0.14, 24), trimMat);
  base1.position.y = 0.07;
  base1.castShadow = true;
  base1.receiveShadow = true;
  g.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.36, 20), stoneMat);
  base2.position.y = 0.32;
  base2.castShadow = true;
  base2.receiveShadow = true;
  g.add(base2);

  const baseWin = new THREE.Mesh(new THREE.CylinderGeometry(0.71, 0.71, 0.16, 20), winMat);
  baseWin.position.y = 0.30;
  g.add(baseWin);

  const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.06, 20), trimMat);
  baseCap.position.y = 0.53;
  baseCap.castShadow = true;
  g.add(baseCap);

  // Main slender white tower shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 2.05, 18), towerWhiteMat);
  shaft.position.y = 1.56;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  // Lower observation ring
  const obsLower = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.34, 0.18, 20), trimMat);
  obsLower.position.y = 2.58;
  obsLower.castShadow = true;
  g.add(obsLower);

  // Warm glowing observatory glass band
  const obsGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.24, 20), winMat);
  obsGlass.position.y = 2.79;
  g.add(obsGlass);

  // Observatory roof & upper tier
  const obsRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.58, 0.14, 20), stoneMat);
  obsRoof.position.y = 2.98;
  obsRoof.castShadow = true;
  g.add(obsRoof);

  const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 16), towerWhiteMat);
  upperDeck.position.y = 3.16;
  upperDeck.castShadow = true;
  g.add(upperDeck);

  // Red & white striped transmission spire
  [
    { y: 3.42, h: 0.28, r1: 0.10, r2: 0.13, mat: redMat },
    { y: 3.68, h: 0.24, r1: 0.08, r2: 0.10, mat: towerWhiteMat },
    { y: 3.92, h: 0.24, r1: 0.06, r2: 0.08, mat: redMat },
    { y: 4.14, h: 0.20, r1: 0.04, r2: 0.06, mat: towerWhiteMat },
    { y: 4.34, h: 0.22, r1: 0.015, r2: 0.035, mat: darkMetalMat },
  ].forEach((seg) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(seg.r1, seg.r2, seg.h, 12), seg.mat);
    m.position.y = seg.y;
    m.castShadow = true;
    g.add(m);
  });

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd27d, emissive: 0xff9b26, emissiveIntensity: 0.9 })
  );
  beacon.position.y = 4.46;
  g.add(beacon);

  return g;
}

/**
 * LANDMARK_PALACE_001 (2x2 slot) — Traditional Korean Hanok Cultural Hall (문화관)
 */
export function buildSeoulLandmarkPalace(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xddd4c7, roughness: 0.84 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x7b4c2e, roughness: 0.72 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.78 });
  const giwaMat = new THREE.MeshStandardMaterial({ color: 0x434d63, roughness: 0.62 });
  const giwaRidgeMat = new THREE.MeshStandardMaterial({ color: 0x5c667d, roughness: 0.58 });
  const winMat = createWarmWindowMat();

  // Raised stone courtyard stylobate (fits cleanly within 2x2 = 1.92 x 1.72)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.18, 1.56), stoneMat);
  plinth.position.y = 0.09;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Front stone steps
  const steps = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.24), stoneMat);
  steps.position.set(0, 0.06, 0.84);
  steps.receiveShadow = true;
  g.add(steps);

  // Main wooden & plaster hall body
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.72, 1.06), creamWallMat);
  body.position.y = 0.54;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Warm timber columns across front & back
  [-0.70, -0.35, 0.35, 0.70].forEach((px) => {
    [-0.52, 0.52].forEach((pz) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.72, 8), timberMat);
      col.position.set(px, 0.54, pz);
      col.castShadow = true;
      g.add(col);
    });
  });

  // Glowing hanji lattice windows & center doors
  const centerDoor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.04), winMat);
  centerDoor.position.set(0, 0.46, 0.53);
  g.add(centerDoor);

  [-0.52, 0.52].forEach((wx) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.04), winMat);
    sideWin.position.set(wx, 0.48, 0.53);
    g.add(sideWin);
  });

  // Layered Korean Giwa tiled roof (hipped + sweeping ridge eaves)
  const eaveBase = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.12, 1.38), timberMat);
  eaveBase.position.y = 0.94;
  eaveBase.castShadow = true;
  g.add(eaveBase);

  const roofLow = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 1.24, 0.36, 4), giwaMat);
  roofLow.rotation.y = Math.PI / 4;
  roofLow.scale.set(1.18, 1, 0.88);
  roofLow.position.y = 1.18;
  roofLow.castShadow = true;
  g.add(roofLow);

  const roofTop = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.82, 0.28, 4), giwaMat);
  roofTop.rotation.y = Math.PI / 4;
  roofTop.scale.set(1.22, 1, 0.78);
  roofTop.position.y = 1.48;
  roofTop.castShadow = true;
  g.add(roofTop);

  // Main Yongmaru roof ridge beam with upturned chimi ends
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.10, 0.12), giwaRidgeMat);
  ridge.position.y = 1.64;
  ridge.castShadow = true;
  g.add(ridge);

  [-0.58, 0.58].forEach((rx) => {
    const chimi = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.12), giwaRidgeMat);
    chimi.position.set(rx, 1.68, 0);
    g.add(chimi);
  });

  return g;
}

/**
 * LANDMARK_TOWER_001 (2x2 slot) — Modern Gangnam Glass Observatory Spire
 */
export function buildSeoulLandmarkTower(): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xe5dfd5, roughness: 0.74 });
  const champagneMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.42, metalness: 0.28 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8eb9d4,
    roughness: 0.22,
    metalness: 0.35,
  });
  const warmAccentMat = createWarmWindowMat();

  const podium = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 1.76), baseMat);
  podium.position.y = 0.11;
  podium.castShadow = true;
  podium.receiveShadow = true;
  g.add(podium);

  const lowerAtrium = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 0.65, 8), glassMat);
  lowerAtrium.position.y = 0.54;
  lowerAtrium.castShadow = true;
  g.add(lowerAtrium);

  // Sleek tapered glass & champagne spire
  const spireMain = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.56, 3.1, 8), glassMat);
  spireMain.position.y = 2.38;
  spireMain.castShadow = true;
  g.add(spireMain);

  // Vertical architectural champagne fins
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.35, 0.14), champagneMat);
    fin.position.set(Math.cos(ang) * 0.36, 2.28, Math.sin(ang) * 0.36);
    fin.rotation.y = -ang;
    fin.castShadow = true;
    g.add(fin);
  }

  // Glowing crown sky-deck rings
  [1.75, 2.65, 3.55].forEach((ry, idx) => {
    const rad = 0.48 - idx * 0.11;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad + 0.02, 0.09, 12), warmAccentMat);
    ring.position.y = ry;
    g.add(ring);
  });

  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 8), champagneMat);
  crown.position.y = 4.24;
  crown.castShadow = true;
  g.add(crown);

  return g;
}

/**
 * CENTRAL_GALLERY_001 (2x2 slot) — Grand Domed ARTPOP Community Museum (공동 갤러리)
 */
export function buildSeoulCentralGallery(): THREE.Group {
  const g = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xdccdb8, roughness: 0.76 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc99c52, roughness: 0.38, metalness: 0.45 });
  const domeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x7ca7c4,
    roughness: 0.24,
    metalness: 0.22,
  });
  const bannerMat = new THREE.MeshStandardMaterial({ color: 0x6b4578, roughness: 0.75 });
  const winMat = createWarmWindowMat();

  // Stepped circular museum base (radius 0.94 fits inside 2x2 slot)
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.98, 0.12, 24), trimMat);
  step1.position.y = 0.06;
  step1.receiveShadow = true;
  g.add(step1);

  const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.92, 16), marbleMat);
  rotunda.position.y = 0.58;
  rotunda.castShadow = true;
  rotunda.receiveShadow = true;
  g.add(rotunda);

  // Classical pilasters around rotunda
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.94, 0.12), trimMat);
    pil.position.set(Math.cos(a) * 0.79, 0.59, Math.sin(a) * 0.79);
    pil.rotation.y = -a;
    pil.castShadow = true;
    g.add(pil);
  }

  // Front grand arched portico (+Z)
  const portico = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.86, 0.28), marbleMat);
  portico.position.set(0, 0.55, 0.76);
  portico.castShadow = true;
  g.add(portico);

  const entranceGlass = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.06), winMat);
  entranceGlass.position.set(0, 0.45, 0.89);
  g.add(entranceGlass);

  // Side museum banners
  [-0.50, 0.50].forEach((bx) => {
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.03), bannerMat);
    banner.position.set(bx, 0.62, 0.82);
    g.add(banner);
  });

  // Cornice & glass observatory dome
  const cornice = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.84, 0.12, 20), trimMat);
  cornice.position.y = 1.08;
  cornice.castShadow = true;
  g.add(cornice);

  const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.14, 20), goldMat);
  domeBase.position.y = 1.19;
  g.add(domeBase);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.64, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    domeGlassMat
  );
  dome.position.y = 1.24;
  dome.castShadow = true;
  g.add(dome);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), goldMat);
  finial.position.y = 1.91;
  g.add(finial);

  return g;
}

/**
 * Boutique 1x1 Shopfront for SHOP_001..SHOP_016 (fits cleanly inside 0.94 x 0.94 footprint)
 */
export function buildSeoulBoutiqueShop(seedIdx: number): THREE.Group {
  const g = new THREE.Group();
  const wallHexes = [0xf4ede2, 0xeee4d6, 0xf7f1e7, 0xe9dfd0];
  const awningHexes = [0xc96b82, 0x7d659c, 0x5c8b78, 0xc78852, 0x5a7fa6];
  const roofHexes = [0x4c5870, 0x62506d, 0x586678, 0x705c58];

  const wallMat = new THREE.MeshStandardMaterial({
    color: wallHexes[seedIdx % wallHexes.length],
    roughness: 0.78,
  });
  const awningMat = new THREE.MeshStandardMaterial({
    color: awningHexes[seedIdx % awningHexes.length],
    roughness: 0.68,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofHexes[seedIdx % roofHexes.length],
    roughness: 0.66,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.6 });
  const winMat = createWarmWindowMat();

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.66, 0.74), wallMat);
  body.position.y = 0.33;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Pitched roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.14, 0.80), roofMat);
  roof.position.y = 0.73;
  roof.castShadow = true;
  g.add(roof);

  // Boutique display window & door on +Z front
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.04), winMat);
  win.position.set(-0.14, 0.31, 0.37);
  g.add(win);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.42, 0.04), trimMat);
  door.position.set(0.24, 0.22, 0.37);
  g.add(door);

  // Slanted striped boutique awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 0.22), awningMat);
  awning.position.set(0, 0.56, 0.44);
  awning.rotation.x = 0.36;
  awning.castShadow = true;
  g.add(awning);

  return g;
}

/**
 * Renders hundreds of decorative gallery cottages across unoccupied V3 gallery slots
 * in just 4 InstancedMesh draw calls (body, pitched gable roof, glowing front window, door).
 */
export function buildSeoulInstancedGalleries(slots: SeoulBuildingSlot[]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'SEOUL_INSTANCED_GALLERIES';
  const count = slots.length;
  if (count === 0) return root;

  // Compact 1x1 gallery cottage proportions (0.82 x 0.68 fits cleanly inside 1x1 grass slot with generous margin)
  const bodyGeo = new THREE.BoxGeometry(0.80, 0.56, 0.66);
  bodyGeo.translate(0, 0.28, 0);

  // Pitched gable roof geometry via triangular prism ExtrudeGeometry
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.45, 0);
  roofShape.lineTo(0.45, 0);
  roofShape.lineTo(0, 0.30);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 0.74,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 0.55, -0.37);

  const winGeo = new THREE.BoxGeometry(0.32, 0.24, 0.04);
  winGeo.translate(-0.14, 0.28, 0.33);

  const doorGeo = new THREE.BoxGeometry(0.18, 0.34, 0.04);
  doorGeo.translate(0.18, 0.17, 0.33);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.80 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
  const winMat = createWarmWindowMat();
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x4b3b30, roughness: 0.72 });

  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, count);
  const winInst = new THREE.InstancedMesh(winGeo, winMat, count);
  const doorInst = new THREE.InstancedMesh(doorGeo, doorMat, count);

  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;
  roofInst.castShadow = true;
  roofInst.receiveShadow = true;

  // Soft storybook muted palette calibrated for AgX sRGB (slate blues, dusty plum, warm terracotta, sage, charcoal)
  const wallTones = [0xf2ece1, 0xede5d7, 0xf5f0e7, 0xe8dfd0];
  const roofTones = [0x4c5872, 0x5c536d, 0x6f5966, 0x4f6170, 0x7b5c52, 0x586862, 0x635874, 0x475266];

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const s = slots[i];
    const [wx, wy, wz] = s.position_xyz;
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, s.yaw_y_rad_for_model_front_plus_z, 0);
    // Subtle organic height variation (0.94..1.08) so rooftops feel lively while keeping footprint strictly <= 1x1
    const hScale = 0.94 + ((i * 37) % 15) * 0.01;
    dummy.scale.set(1, hScale, 1);
    dummy.updateMatrix();

    bodyInst.setMatrixAt(i, dummy.matrix);
    roofInst.setMatrixAt(i, dummy.matrix);
    winInst.setMatrixAt(i, dummy.matrix);
    doorInst.setMatrixAt(i, dummy.matrix);

    tmpColor.setHex(wallTones[i % wallTones.length]);
    bodyInst.setColorAt(i, tmpColor);

    tmpColor.setHex(roofTones[(i * 7 + Math.abs(Math.round(wx + wz))) % roofTones.length]);
    roofInst.setColorAt(i, tmpColor);
  }

  bodyInst.instanceMatrix.needsUpdate = true;
  roofInst.instanceMatrix.needsUpdate = true;
  winInst.instanceMatrix.needsUpdate = true;
  doorInst.instanceMatrix.needsUpdate = true;
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
  if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;

  [bodyInst, roofInst, winInst, doorInst].forEach((inst) => {
    inst.computeBoundingSphere();
    inst.matrixAutoUpdate = false;
    root.add(inst);
  });

  return root;
}
