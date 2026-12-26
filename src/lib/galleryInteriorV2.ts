import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

export const GUESTBOOK_PLACEMENT_V2 = {
  position: [2.68, 0, -0.62] as readonly [number, number, number],
  rotation: [0, -Math.PI / 2, 0] as readonly [number, number, number],
};

let cachedInteriorProbePixels: Float32Array<ArrayBuffer> | null = null;

export interface GalleryLightingV2Options {
  mobile?: boolean;
  /** Optional tint override when the user equips a non-default Cube Shop lighting preset */
  tintHex?: number;
  exposureScale?: number;
  intensityScale?: number;
}

export interface GalleryLightingV2Handle {
  rig: THREE.Group;
  dispose: () => void;
}

export function getGalleryLightingV2Overrides(lightingId?: string): Pick<
  GalleryLightingV2Options,
  'tintHex' | 'exposureScale' | 'intensityScale'
> {
  switch (lightingId) {
    case 'light_track_black':
      return { tintHex: 0xfff5e8, exposureScale: 1.0, intensityScale: 1.0 };
    case 'gallery_warm':
    default:
      return {};
  }
}

/**
 * Exact runtime lighting & PMREM indoor reflection probe from three-lighting_V2.mjs
 * calibrated for ARTPOP_Gallery_Interior_V2.glb (Three.js r169, SRGBColorSpace, ACESFilmicToneMapping).
 */
export function configureGalleryLightingV2(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  options: GalleryLightingV2Options = {}
): GalleryLightingV2Handle {
  const { mobile = false, tintHex, exposureScale = 1.0, intensityScale = 1.0 } = options;

  THREE.ColorManagement.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1536 * exposureScale; // 1.12 * 1.03 (+3% gallery brightness)
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  RectAreaLightUniformsLib.init();

  const warmBase = tintHex !== undefined ? tintHex : 0xfff2df;
  const rig = new THREE.Group();
  rig.name = 'ARTPOP_Runtime_Lighting_V2';
  scene.add(rig);

  // Soft global fill
  rig.add(new THREE.HemisphereLight(tintHex !== undefined ? tintHex : 0xfffaf2, 0xd9d7d3, 1.1 * intensityScale));

  // Soft ceiling emitters: 4 panels on desktop; 1 unified panel on mobile (cuts fragment LTC texture lookups by 75%)
  if (mobile) {
    const mobileCeil = new THREE.RectAreaLight(warmBase, 1.08 * intensityScale, 5.1, 5.1);
    mobileCeil.position.set(0, 2.94, 0);
    mobileCeil.lookAt(0, 0, 0);
    rig.add(mobileCeil);
  } else {
    for (const x of [-1.35, 1.35]) {
      for (const z of [-1.35, 1.35]) {
        const light = new THREE.RectAreaLight(warmBase, 1.02 * intensityScale, 2.58, 2.58);
        light.position.set(x, 2.94, z);
        light.lookAt(x, 0, z);
        rig.add(light);
      }
    }
  }

  // 4 wide soft wall-wash spotlights (1 per wall) — cuts shader lights from 18 -> 10 while preserving identical warm gallery wall wash!
  const sides = ['North', 'East', 'South', 'West'] as const;
  for (const side of sides) {
    let p: THREE.Vector3;
    let target: THREE.Vector3;
    if (side === 'North') {
      p = new THREE.Vector3(0, 2.915, -2.2);
      target = new THREE.Vector3(0, 1.55, -3);
    } else if (side === 'South') {
      p = new THREE.Vector3(0, 2.915, 2.2);
      target = new THREE.Vector3(0, 1.55, 3);
    } else if (side === 'East') {
      p = new THREE.Vector3(2.2, 2.915, 0);
      target = new THREE.Vector3(3, 1.55, 0);
    } else {
      p = new THREE.Vector3(-2.2, 2.915, 0);
      target = new THREE.Vector3(-3, 1.55, 0);
    }
    const direction = target.clone().sub(p).normalize();
    p.addScaledVector(direction, 0.14);
    const spot = new THREE.SpotLight(
      warmBase,
      (mobile ? 5.4 : 4.8) * intensityScale,
      5.5,
      (Math.PI * 116) / 360,
      1,
      2
    );
    spot.position.copy(p);
    spot.target.position.copy(target);
    spot.castShadow = false;
    spot.name = `V2_WallWash_${side}`;
    rig.add(spot, spot.target);
  }

  // Single soft indoor contact shadow directional light (PC only, 1024^2 PCFSoftShadowMap; static-cached via autoUpdate = false!)
  const contact = new THREE.DirectionalLight(tintHex !== undefined ? tintHex : 0xfff6e9, 0.45 * intensityScale);
  contact.position.set(-0.8, 2.92, 1.1);
  contact.target.position.set(0, 0, 0);
  contact.castShadow = !mobile;
  contact.shadow.mapSize.set(1024, 1024);
  contact.shadow.camera.left = -4.3;
  contact.shadow.camera.right = 4.3;
  contact.shadow.camera.top = 4.3;
  contact.shadow.camera.bottom = -4.3;
  contact.shadow.camera.near = 0.05;
  contact.shadow.camera.far = 8;
  contact.shadow.bias = -0.00008;
  contact.shadow.normalBias = 0.010;
  contact.shadow.radius = 4;
  rig.add(contact, contact.target);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // Procedural 256x128 indoor glossy reflection probe -> PMREM (cached per WebGLRenderer so cube switches take ~0ms)
  const rendererWithPmrem = renderer as THREE.WebGLRenderer & {
    __artpopGalleryV2PmremRT?: THREE.WebGLRenderTarget;
  };
  let environment = rendererWithPmrem.__artpopGalleryV2PmremRT;
  if (!environment) {
    const w = 256;
    const h = 128;
    let pixels = cachedInteriorProbePixels;
    if (!pixels) {
      pixels = new Float32Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const theta = ((y + 0.5) / h) * Math.PI;
          const phi = ((x + 0.5) / w) * 2 * Math.PI;
          let radiance = 0.2;
          for (let k = 0; k < 4; k++) {
            const d = Math.atan2(Math.sin(phi - (k * Math.PI) / 2), Math.cos(phi - (k * Math.PI) / 2));
            radiance += 3 * Math.exp(-0.5 * (d / 0.31) ** 2 - 0.5 * ((theta - 0.88) / 0.16) ** 2);
          }
          const i = ((h - 1 - y) * w + x) * 4;
          pixels[i] = radiance;
          pixels[i + 1] = radiance;
          pixels[i + 2] = radiance * 0.99;
          pixels[i + 3] = 1;
        }
      }
      cachedInteriorProbePixels = pixels;
    }
    const probe = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat, THREE.FloatType);
    probe.colorSpace = THREE.LinearSRGBColorSpace;
    probe.mapping = THREE.EquirectangularReflectionMapping;
    probe.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromEquirectangular(probe);
    rendererWithPmrem.__artpopGalleryV2PmremRT = environment;
    probe.dispose();
    pmrem.dispose();
  }
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.65;

  return {
    rig,
    dispose() {
      rig.traverse((o) => {
        const l = o as THREE.Light;
        if (l.shadow?.map) l.shadow.map.dispose();
      });
      rig.removeFromParent();
      scene.environment = null;
    },
  };
}

/**
 * ARTPOP_Gallery_Interior_V2.glb exports 15 architectural boxes (Floor_Surface, Wall_*, Ceiling_Surface,
 * Rail_Diffuser_*, Track_Continuous_Square) with inside-out winding & inverted normals, AND shares a single
 * index BufferAttribute (accessor 4) across those boxes while giving each mesh its own normal attribute.
 * Pass 1 clones & flips any negative-volume index buffer per mesh (never mutating shared attributes).
 * Pass 2 independently aligns every mesh's vertex normals with its outward geometric face normals.
 * Result: Floor_Surface sits flush at Y=0.000 with normal (0,+1,0), Wall_* inner faces sit flush at ±3.000
 * with inward normals, Ceiling_Surface sits at Y=3.000 with normal (0,-1,0) — zero 8cm step AND full lighting.
 */
function fixInvertedGalleryGeometryWinding(root: THREE.Object3D): void {
  const visited = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    if (visited.has(geo)) return;
    visited.add(geo);
    const pos = geo.getAttribute('position');
    let idx = geo.getIndex();
    if (!pos || !idx || idx.count < 3) return;

    // Pass 1: ensure positive signed volume (outward triangle winding) using a cloned index buffer
    let vol6 = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (vol6 < -1e-7) {
      const clonedIdx = idx.clone();
      for (let i = 0; i < clonedIdx.count; i += 3) {
        const b = clonedIdx.getX(i + 1);
        const c = clonedIdx.getX(i + 2);
        clonedIdx.setX(i + 1, c);
        clonedIdx.setX(i + 2, b);
      }
      clonedIdx.needsUpdate = true;
      geo.setIndex(clonedIdx);
      idx = clonedIdx;
    }

    // Pass 2: independently verify vertex normals align with outward geometric face normals
    const norm = geo.getAttribute('normal');
    if (norm) {
      let normDotSum = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
        const gx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        const gy = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const gz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        normDotSum += gx * norm.getX(a) + gy * norm.getY(a) + gz * norm.getZ(a);
      }
      if (normDotSum < 0) {
        const clonedNorm = norm.clone();
        for (let i = 0; i < clonedNorm.count; i++) {
          clonedNorm.setXYZ(i, -clonedNorm.getX(i), -clonedNorm.getY(i), -clonedNorm.getZ(i));
        }
        clonedNorm.needsUpdate = true;
        geo.setAttribute('normal', clonedNorm);
      }
    } else {
      geo.computeVertexNormals();
    }
  });
}

export function prepareGalleryAssetV2(root: THREE.Object3D): void {
  const skirtingNodesToRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    const nm = obj.name || '';
    // Remove all V2 skirting boards from user & artist cubes completely
    if (/^Skirting/i.test(nm)) {
      obj.visible = false;
      skirtingNodesToRemove.push(obj);
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    // Slightly extend Floor_Surface under the ±3.000 walls (to ±3.018m) so floor-wall corners are 100% seamless with zero hairline gap
    if (/^Floor_Surface$/i.test(nm)) {
      mesh.scale.set(1.006, 1, 1.006);
    }
  });
  for (let i = 0; i < skirtingNodesToRemove.length; i++) {
    const node = skirtingNodesToRemove[i];
    if (node.parent) node.parent.remove(node);
  }
}

export function prepareGuestbookAssetV2(root: THREE.Object3D): void {
  root.position.set(
    GUESTBOOK_PLACEMENT_V2.position[0],
    GUESTBOOK_PLACEMENT_V2.position[1],
    GUESTBOOK_PLACEMENT_V2.position[2]
  );
  root.rotation.set(
    GUESTBOOK_PLACEMENT_V2.rotation[0],
    GUESTBOOK_PLACEMENT_V2.rotation[1],
    GUESTBOOK_PLACEMENT_V2.rotation[2]
  );
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
}

function markAssetTreeShared(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.userData.shared = true;
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      mat.userData.shared = true;
      const rec = mat as unknown as Record<string, unknown>;
      for (const k of Object.keys(rec)) {
        const val = rec[k];
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          (val as THREE.Texture).userData.shared = true;
        }
      }
    }
  });
}

let cachedInteriorV2Promise: Promise<THREE.Group> | null = null;
let cachedGuestbookV2Promise: Promise<THREE.Group> | null = null;
let cachedDoorSlimPromise: Promise<THREE.Group | null> | null = null;
let cachedWhiteWainscotingPromise: Promise<THREE.Group> | null = null;
let sharedGalleryDracoLoader: DRACOLoader | null = null;
let sharedGalleryJsDracoLoader: DRACOLoader | null = null;

export function getSharedGalleryDracoLoader(): DRACOLoader {
  if (!sharedGalleryDracoLoader) {
    sharedGalleryDracoLoader = new DRACOLoader();
    sharedGalleryDracoLoader.setDecoderPath('/draco/');
    // Auto-select JS fallback if WebAssembly is restricted (e.g. iOS Lockdown Mode / in-app WebViews)
    sharedGalleryDracoLoader.setDecoderConfig({
      type: typeof WebAssembly === 'object' ? 'wasm' : 'js',
    });
    sharedGalleryDracoLoader.setWorkerLimit(2);
  }
  return sharedGalleryDracoLoader;
}

export function getSharedGalleryJsDracoLoader(): DRACOLoader {
  if (!sharedGalleryJsDracoLoader) {
    sharedGalleryJsDracoLoader = new DRACOLoader();
    sharedGalleryJsDracoLoader.setDecoderPath('/draco/');
    sharedGalleryJsDracoLoader.setDecoderConfig({ type: 'js' });
    sharedGalleryJsDracoLoader.setWorkerLimit(1);
  }
  return sharedGalleryJsDracoLoader;
}

export function loadDoorSlimTemplate(): Promise<THREE.Group | null> {
  if (cachedDoorSlimPromise) return cachedDoorSlimPromise;
  cachedDoorSlimPromise = new Promise<THREE.Group | null>((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      '/models/ARTPOP_Door_Ivory_Slim.glb',
      (gltf) => {
        const model = gltf.scene;
        model.scale.set(0.90, 0.90, 1.0);
        model.position.set(0, 0, -0.0095);
        markAssetTreeShared(model);
        resolve(model);
      },
      undefined,
      (err) => {
        console.warn('Failed to load ARTPOP_Door_Ivory_Slim.glb:', err);
        cachedDoorSlimPromise = null;
        resolve(null);
      }
    );
  });
  return cachedDoorSlimPromise;
}

export function preloadCubeCoreAssets(): void {
  loadGalleryInteriorV2Template().catch(() => {});
  loadGuestbookV2Template().catch(() => {});
  loadDoorSlimTemplate().catch(() => {});
}

export function loadWhiteWainscotingWallTemplate(): Promise<THREE.Group> {
  if (cachedWhiteWainscotingPromise) return cachedWhiteWainscotingPromise;
  cachedWhiteWainscotingPromise = new Promise<THREE.Group>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedGalleryDracoLoader());
    loader.load(
      '/models/ARTPOP_WALL_WAINSCOTING_WHITE_UNDER10KB.glb',
      (gltf) => {
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = false;
            m.receiveShadow = true;
          }
        });
        markAssetTreeShared(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        cachedWhiteWainscotingPromise = null;
        reject(err);
      }
    );
  });
  return cachedWhiteWainscotingPromise;
}

export function loadGalleryInteriorV2Template(): Promise<THREE.Group> {
  if (cachedInteriorV2Promise) return cachedInteriorV2Promise;
  cachedInteriorV2Promise = new Promise<THREE.Group>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.load(
      '/models/ARTPOP_Gallery_Interior_V2.glb',
      (gltf) => {
        fixInvertedGalleryGeometryWinding(gltf.scene);
        markAssetTreeShared(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        cachedInteriorV2Promise = null;
        reject(err);
      }
    );
  });
  return cachedInteriorV2Promise;
}

export function loadGuestbookV2Template(): Promise<THREE.Group> {
  if (cachedGuestbookV2Promise) return cachedGuestbookV2Promise;
  cachedGuestbookV2Promise = new Promise<THREE.Group>((resolve, reject) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    loader.load(
      '/models/ARTPOP_Guestbook.glb',
      (gltf) => {
        markAssetTreeShared(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        cachedGuestbookV2Promise = null;
        reject(err);
      }
    );
  });
  return cachedGuestbookV2Promise;
}

export function setGalleryV2WhiteTrackVisibility(root: THREE.Object3D, visible: boolean): void {
  root.traverse((obj) => {
    const nm = obj.name || '';
    if (
      nm === 'Track_Lighting' ||
      nm === 'Spotlights' ||
      /^(V2_Spotlight_|Rail_Diffuser_|Track_Continuous)/i.test(nm)
    ) {
      obj.visible = visible;
    }
  });
}

export interface CubeDecorGlbSpec {
  url: string;
  draco?: boolean;
  castShadow?: boolean;
  fixWinding?: boolean;
  hitW: number;
  hitH: number;
  hitD: number;
  hitCenterX?: number;
  hitCenterY: number;
  hitCenterZ?: number;
}

export const CUBE_DECOR_GLB_SPECS: Record<string, CubeDecorGlbSpec> = {
  furniture_table_4p_wood: {
    url: '/models/ARTPOP_FURNITURE_TABLE_4P_WOOD.glb',
    castShadow: true,
    hitW: 1.0,
    hitH: 0.45,
    hitD: 0.56,
    hitCenterY: 0.225,
  },
  furniture_table_2p_wood: {
    url: '/models/ARTPOP_FURNITURE_TABLE_2P_WOOD_01.glb',
    castShadow: true,
    hitW: 0.66,
    hitH: 0.45,
    hitD: 0.66,
    hitCenterY: 0.225,
  },
  furniture_table_2p_round: {
    url: '/models/ARTPOP_FURNITURE_TABLE_2P_ROUND_02.glb',
    castShadow: true,
    hitW: 0.66,
    hitH: 0.45,
    hitD: 0.66,
    hitCenterY: 0.225,
  },
  furniture_chair_wood: {
    url: '/models/ARTPOP_FURNITURE_CHAIR_WOOD_01.glb',
    castShadow: true,
    hitW: 0.34,
    hitH: 0.60,
    hitD: 0.34,
    hitCenterY: 0.30,
  },
  furniture_stool_wood_round: {
    url: '/models/ARTPOP_FURNITURE_STOOL_WOOD_ROUND_01.glb',
    castShadow: true,
    hitW: 0.34,
    hitH: 0.30,
    hitD: 0.34,
    hitCenterY: 0.15,
  },
  furniture_bookshelf_ivory: {
    url: '/models/ARTPOP_FURNITURE_BOOKSHELF_IVORY_01.glb',
    castShadow: true,
    hitW: 0.72,
    hitH: 1.17,
    hitD: 0.32,
    hitCenterY: 0.585,
  },
  furniture_sofa_fabric_ivory: {
    url: '/models/ARTPOP_FURNITURE_SOFA_FABRIC_IVORY_01.glb',
    castShadow: true,
    hitW: 1.13,
    hitH: 0.58,
    hitD: 0.57,
    hitCenterY: 0.29,
  },
  light_floor_stand: {
    url: '/models/ARTPOP_LIGHT_FLOOR_STAND_01.glb',
    castShadow: true,
    hitW: 0.49,
    hitH: 1.17,
    hitD: 0.28,
    hitCenterX: -0.105,
    hitCenterY: 0.585,
  },
  light_sign_artpop: {
    url: '/models/ARTPOP_LIGHT_SIGN_01.glb',
    castShadow: false,
    hitW: 0.86,
    hitH: 0.23,
    hitD: 0.04,
    hitCenterY: 0,
    hitCenterZ: 0.015,
  },
  light_track_black: {
    url: '/models/ARTPOP_LIGHT_TRACK_BLACK_01.glb',
    draco: true,
    castShadow: false,
    fixWinding: true,
    hitW: 4.44,
    hitH: 0.22,
    hitD: 0.16,
    hitCenterY: -0.10,
  },
};

const cachedCubeDecorGlbPromises = new Map<string, Promise<THREE.Group | null>>();

export function loadCubeDecorGlbTemplate(itemId: string): Promise<THREE.Group | null> {
  const spec = CUBE_DECOR_GLB_SPECS[itemId];
  if (!spec) return Promise.resolve(null);
  const existing = cachedCubeDecorGlbPromises.get(itemId);
  if (existing) return existing;

  const p = new Promise<THREE.Group | null>((resolve) => {
    THREE.ColorManagement.enabled = true;
    const loader = new GLTFLoader();
    if (spec.draco) {
      loader.setDRACOLoader(getSharedGalleryDracoLoader());
    }
    loader.load(
      spec.url,
      (gltf) => {
        if (spec.fixWinding) {
          fixInvertedGalleryGeometryWinding(gltf.scene);
        }
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = Boolean(spec.castShadow);
            m.receiveShadow = true;
          }
          const l = obj as THREE.Light;
          if (l.isLight) {
            l.castShadow = false;
          }
        });
        markAssetTreeShared(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        console.warn(`[CubeDecorGLB] Failed to load ${spec.url}:`, err);
        cachedCubeDecorGlbPromises.delete(itemId);
        resolve(null);
      }
    );
  });
  cachedCubeDecorGlbPromises.set(itemId, p);
  return p;
}

export function clonePreparedCubeDecorGlb(template: THREE.Group, itemId: string): THREE.Group {
  const clone = template.clone(true);
  clone.traverse((obj) => {
    obj.userData.decorItemId = itemId;
    const spot = obj as THREE.SpotLight;
    if (spot.isSpotLight) {
      spot.castShadow = false;
      if (spot.target && spot.target.parent !== spot) {
        spot.target.position.set(0, 0, -1);
        spot.add(spot.target);
      }
    }
  });
  return clone;
}

export function buildBlackTrackLightingGroup(template: THREE.Group): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ARTPOP_BLACK_TRACK_LIGHTING';
  const sides = [
    { x: 0, y: 2.98, z: -2.2, rotY: 0 },
    { x: 0, y: 2.98, z: 2.2, rotY: Math.PI },
    { x: 2.2, y: 2.98, z: 0, rotY: -Math.PI / 2 },
    { x: -2.2, y: 2.98, z: 0, rotY: Math.PI / 2 },
  ];
  for (let i = 0; i < sides.length; i++) {
    const s = sides[i];
    const sideClone = template.clone(true);
    sideClone.position.set(s.x, s.y, s.z);
    sideClone.rotation.set(0, s.rotY, 0);
    group.add(sideClone);
  }
  return group;
}

/**
 * Ensures CanvasTextures / ImageTextures created in userland code render with exact sRGB colors
 * inside Three.js r169 SRGBColorSpace + ACESFilmicToneMapping V2 gallery scenes.
 */
export function applySrgbToCubeTextures(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh | THREE.Sprite;
    const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i] as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.SpriteMaterial | undefined;
      if (mat && mat.map && mat.map.colorSpace !== THREE.SRGBColorSpace) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.needsUpdate = true;
      }
    }
  });
}
