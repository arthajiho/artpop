import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinnedObject } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterCustom, CharacterSkinColor, UserProfile } from '@/types';
import {
  CHAR_SKIN_PRESETS,
  DEFAULT_CHAR_CUSTOM,
} from '@/lib/defaultCharCustom';
import { getSharedGalleryDracoLoader } from '@/lib/galleryInteriorV2';
import { attachWardrobeAccessoriesToRig } from '@/lib/wardrobeShop';

// Session-cached Draco-compressed female chibi base model (ARTPOP_Chibi_Base_V3.glb, 27KB, 23 bones, vertex colors)
const FEMALE_CHIBI_GLB_URL = '/models/ARTPOP_Chibi_Base_V3.glb';
const FEMALE_CHIBI_TARGET_HEIGHT = 0.60;

interface FemaleChibiGlbTemplate {
  root: THREE.Group;
  scale: number;
  yOffset: number;
  linearGeo: THREE.BufferGeometry;
  srgbGeo: THREE.BufferGeometry;
  baseRoughness: number;
  baseMetalness: number;
}

let cachedFemaleChibiTemplate: FemaleChibiGlbTemplate | null = null;
let femaleChibiLoadPromise: Promise<FemaleChibiGlbTemplate | null> | null = null;
const cachedFemaleChibiMaterials = new Map<string, THREE.MeshStandardMaterial>();
const _tmpBoneDeltaQuat = new THREE.Quaternion();
const _tmpParentWorldQuat = new THREE.Quaternion();

const FEMALE_CHIBI_SKIN_TINTS: Record<CharacterSkinColor, number> = {
  cream: 0xffffff,
  peach: 0xffeae6,
  warm: 0xebd0ba,
  tan: 0xc69775,
};

function linearToSrgbChannel(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function buildSrgbVertexColorGeometry(srcGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const cloned = new THREE.BufferGeometry();
  if (srcGeo.index) cloned.setIndex(srcGeo.index);
  for (const attrName of Object.keys(srcGeo.attributes)) {
    if (attrName !== 'color') {
      cloned.setAttribute(attrName, srcGeo.attributes[attrName]);
    }
  }
  const srcCol = srcGeo.attributes.color;
  if (srcCol) {
    const itemSize = srcCol.itemSize;
    const count = srcCol.count;
    const out = new Uint8Array(count * itemSize);
    for (let i = 0; i < count; i++) {
      out[i * itemSize] = Math.round(linearToSrgbChannel(srcCol.getX(i)) * 255);
      if (itemSize > 1) out[i * itemSize + 1] = Math.round(linearToSrgbChannel(srcCol.getY(i)) * 255);
      if (itemSize > 2) out[i * itemSize + 2] = Math.round(linearToSrgbChannel(srcCol.getZ(i)) * 255);
      if (itemSize > 3) out[i * itemSize + 3] = Math.round(Math.max(0, Math.min(1, srcCol.getW(i))) * 255);
    }
    cloned.setAttribute('color', new THREE.BufferAttribute(out, itemSize, true));
  }
  cloned.boundingBox = srcGeo.boundingBox ? srcGeo.boundingBox.clone() : null;
  cloned.boundingSphere = srcGeo.boundingSphere ? srcGeo.boundingSphere.clone() : null;
  cloned.userData.shared = true;
  return cloned;
}

function getFemaleChibiMaterial(
  tpl: FemaleChibiGlbTemplate,
  isLinearOutput: boolean,
  skinColor: CharacterSkinColor
): THREE.MeshStandardMaterial {
  const safeSkin: CharacterSkinColor = skinColor in FEMALE_CHIBI_SKIN_TINTS ? skinColor : 'cream';
  const key = `${isLinearOutput ? 'lin' : 'srgb'}:${safeSkin}`;
  const existing = cachedFemaleChibiMaterials.get(key);
  if (existing) return existing;
  const prevCm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = !isLinearOutput;
  const mat = new THREE.MeshStandardMaterial({
    color: FEMALE_CHIBI_SKIN_TINTS[safeSkin],
    vertexColors: true,
    roughness: tpl.baseRoughness,
    metalness: tpl.baseMetalness,
    side: THREE.DoubleSide,
  });
  THREE.ColorManagement.enabled = prevCm;
  mat.userData.shared = true;
  cachedFemaleChibiMaterials.set(key, mat);
  return mat;
}

export function loadFemaleChibiGlbTemplate(): Promise<FemaleChibiGlbTemplate | null> {
  if (cachedFemaleChibiTemplate) return Promise.resolve(cachedFemaleChibiTemplate);
  if (femaleChibiLoadPromise) return femaleChibiLoadPromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  femaleChibiLoadPromise = new Promise<FemaleChibiGlbTemplate | null>((resolve) => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getSharedGalleryDracoLoader());
    loader.load(
      FEMALE_CHIBI_GLB_URL,
      (gltf) => {
        try {
          const root = gltf.scene;
          root.updateMatrixWorld(true);
          let primaryMesh: THREE.SkinnedMesh | THREE.Mesh | null = null;
          root.traverse((obj) => {
            const m = obj as THREE.SkinnedMesh;
            if (!primaryMesh && (m.isSkinnedMesh || (obj as THREE.Mesh).isMesh)) {
              primaryMesh = m;
            }
          });
          if (!primaryMesh) {
            femaleChibiLoadPromise = null;
            resolve(null);
            return;
          }
          const foundMesh = primaryMesh as THREE.SkinnedMesh | THREE.Mesh;
          const linearGeo = foundMesh.geometry;
          linearGeo.computeBoundingBox();
          linearGeo.computeBoundingSphere();
          linearGeo.userData.shared = true;

          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          const rawHeight = Number.isFinite(size.y) && size.y > 0.05 ? size.y : 1.5;
          const scale = FEMALE_CHIBI_TARGET_HEIGHT / rawHeight;
          const yOffset = Number.isFinite(box.min.y) ? -box.min.y * scale : 0;

          const origMat = (Array.isArray(foundMesh.material) ? foundMesh.material[0] : foundMesh.material) as
            | THREE.MeshStandardMaterial
            | undefined;
          const baseRoughness = typeof origMat?.roughness === 'number' ? origMat.roughness : 0.72;
          const baseMetalness = typeof origMat?.metalness === 'number' ? origMat.metalness : 0;
          if (origMat) origMat.userData.shared = true;

          const srgbGeo = buildSrgbVertexColorGeometry(linearGeo);
          const tpl: FemaleChibiGlbTemplate = {
            root,
            scale,
            yOffset,
            linearGeo,
            srgbGeo,
            baseRoughness,
            baseMetalness,
          };
          cachedFemaleChibiTemplate = tpl;
          resolve(tpl);
        } catch {
          femaleChibiLoadPromise = null;
          resolve(null);
        }
      },
      undefined,
      () => {
        femaleChibiLoadPromise = null;
        resolve(null);
      }
    );
  });
  return femaleChibiLoadPromise;
}

export function preloadFemaleChibiGlb(): void {
  void loadFemaleChibiGlbTemplate();
}

interface DrivenBoneEntry {
  bone: THREE.Object3D;
  restQuat: THREE.Quaternion;
  axisInParent: THREE.Vector3;
}

function createDrivenBoneEntry(
  root: THREE.Object3D,
  boneName: string,
  charAxis: THREE.Vector3
): DrivenBoneEntry | null {
  const bone = root.getObjectByName(boneName);
  if (!bone || !bone.parent) return null;
  bone.parent.getWorldQuaternion(_tmpParentWorldQuat);
  const axisInParent = charAxis.clone().applyQuaternion(_tmpParentWorldQuat.clone().invert()).normalize();
  return {
    bone,
    restQuat: bone.quaternion.clone(),
    axisInParent,
  };
}

function applyDrivenBoneAngle(entry: DrivenBoneEntry | null, angle: number): void {
  if (!entry) return;
  _tmpBoneDeltaQuat.setFromAxisAngle(entry.axisInParent, angle);
  entry.bone.quaternion.copy(_tmpBoneDeltaQuat).multiply(entry.restQuat);
}

function mountFemaleChibiGlbInstance(
  tpl: FemaleChibiGlbTemplate,
  targetParent: THREE.Group,
  isLinearOutput: boolean,
  skinColor: CharacterSkinColor,
  driveTargets: {
    head: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
  }
): void {
  const cloned = cloneSkinnedObject(tpl.root) as THREE.Group;
  cloned.scale.setScalar(tpl.scale);
  cloned.position.set(0, tpl.yOffset, 0);
  cloned.updateMatrixWorld(true);

  const charAxisX = new THREE.Vector3(1, 0, 0);
  const charAxisZ = new THREE.Vector3(0, 0, 1);
  const bUpperArmL = createDrivenBoneEntry(cloned, 'upper_arm_L', charAxisX);
  const bForearmL = createDrivenBoneEntry(cloned, 'forearm_L', charAxisX);
  const bUpperArmR = createDrivenBoneEntry(cloned, 'upper_arm_R', charAxisX);
  const bForearmR = createDrivenBoneEntry(cloned, 'forearm_R', charAxisX);
  const bThighL = createDrivenBoneEntry(cloned, 'thigh_L', charAxisX);
  const bShinL = createDrivenBoneEntry(cloned, 'shin_L', charAxisX);
  const bThighR = createDrivenBoneEntry(cloned, 'thigh_R', charAxisX);
  const bShinR = createDrivenBoneEntry(cloned, 'shin_R', charAxisX);
  const bHead = createDrivenBoneEntry(cloned, 'head', charAxisZ);

  const mat = getFemaleChibiMaterial(tpl, isLinearOutput, skinColor);
  let lastLa = Number.NaN;
  let lastRa = Number.NaN;
  let lastLl = Number.NaN;
  let lastRl = Number.NaN;
  let lastHz = Number.NaN;

  cloned.traverse((obj) => {
    const m = obj as THREE.SkinnedMesh;
    if (m.isSkinnedMesh || (obj as THREE.Mesh).isMesh) {
      m.geometry = isLinearOutput ? tpl.srgbGeo : tpl.linearGeo;
      m.material = mat;
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
      if (m.isSkinnedMesh) {
        m.onBeforeRender = () => {
          const la = driveTargets.leftArm.rotation.x;
          const ra = driveTargets.rightArm.rotation.x;
          const ll = driveTargets.leftLeg.rotation.x;
          const rl = driveTargets.rightLeg.rotation.x;
          const hz = driveTargets.head.rotation.z;
          if (
            Math.abs(la - lastLa) < 1e-4 &&
            Math.abs(ra - lastRa) < 1e-4 &&
            Math.abs(ll - lastLl) < 1e-4 &&
            Math.abs(rl - lastRl) < 1e-4 &&
            Math.abs(hz - lastHz) < 1e-4
          ) {
            return;
          }
          lastLa = la;
          lastRa = ra;
          lastLl = ll;
          lastRl = rl;
          lastHz = hz;

          applyDrivenBoneAngle(bUpperArmL, la);
          applyDrivenBoneAngle(bForearmL, Math.min(0, la * 0.32));
          applyDrivenBoneAngle(bUpperArmR, ra);
          applyDrivenBoneAngle(bForearmR, Math.min(0, ra * 0.32));
          applyDrivenBoneAngle(bThighL, ll);
          applyDrivenBoneAngle(bShinL, Math.max(0, ll * 0.42));
          applyDrivenBoneAngle(bThighR, rl);
          applyDrivenBoneAngle(bShinR, Math.max(0, rl * 0.42));
          applyDrivenBoneAngle(bHead, hz);
          cloned.updateMatrixWorld(true);
        };
      }
    }
  });

  targetParent.add(cloned);
}

// Module-level 2D canvas, shared Texture & Material caches (eliminates ~3.5MB VRAM & 7 GPU uploads per peer spawn!)
let cachedShadowCanvas: HTMLCanvasElement | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedShadowMat: THREE.MeshBasicMaterial | null = null;
let cachedHairCanvas: HTMLCanvasElement | null = null;
let cachedHairTex: THREE.CanvasTexture | null = null;
let cachedHairMat: THREE.MeshStandardMaterial | null = null;
let cachedShirtCanvas: HTMLCanvasElement | null = null;
let cachedShirtTex: THREE.CanvasTexture | null = null;
let cachedShirtMat: THREE.MeshStandardMaterial | null = null;
let cachedShortsCanvas: HTMLCanvasElement | null = null;
let cachedShortsTex: THREE.CanvasTexture | null = null;
let cachedShortsMat: THREE.MeshStandardMaterial | null = null;
let cachedWhiteMat: THREE.MeshStandardMaterial | null = null;
let cachedShirtCollarMat: THREE.MeshStandardMaterial | null = null;
let cachedShortsCuffMat: THREE.MeshStandardMaterial | null = null;
let cachedMannequinMat: THREE.MeshStandardMaterial | null = null;
let cachedMannequinJointMat: THREE.MeshStandardMaterial | null = null;
const cachedFaceCanvases = new Map<string, HTMLCanvasElement>();
const cachedFaceTextures = new Map<string, THREE.CanvasTexture>();
const cachedFaceMaterials = new Map<string, THREE.MeshBasicMaterial>();
const cachedSkinCanvases = new Map<string, HTMLCanvasElement>();
const cachedSkinTextures = new Map<string, THREE.CanvasTexture>();
const cachedSkinMaterials = new Map<string, THREE.MeshBasicMaterial>();
const cachedEarInnerMaterials = new Map<string, THREE.MeshBasicMaterial>();

function markSharedCanvasTex(cv: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

// Module-level merged & shared BufferGeometry caches (reduces ~75 draw calls/avatar -> ~15~20 & eliminates geometry allocations on peer spawn)
interface SharedAvatarGeoPack {
  shadowPlane: THREE.BufferGeometry;
  tagPlane: THREE.BufferGeometry;
  speechPlane: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  headSkin: THREE.BufferGeometry;
  headEarInner: THREE.BufferGeometry | null;
  hair: THREE.BufferGeometry | null;
  torso: THREE.BufferGeometry;
  shoulderBridge: THREE.BufferGeometry;
  collarRing: THREE.BufferGeometry;
  shortsWaist: THREE.BufferGeometry;
  armUpper: THREE.BufferGeometry;
  armHem: THREE.BufferGeometry | null;
  armSkinLeft: THREE.BufferGeometry;
  armSkinRight: THREE.BufferGeometry;
  legUpperLeft: THREE.BufferGeometry;
  legUpperRight: THREE.BufferGeometry;
  legCuff: THREE.BufferGeometry | null;
  legSkinLeft: THREE.BufferGeometry;
  legSkinRight: THREE.BufferGeometry;
}

const cachedAvatarGeoPacks = new Map<string, SharedAvatarGeoPack>();
let sharedShadowPlaneGeo: THREE.BufferGeometry | null = null;
let sharedTagPlaneGeo: THREE.BufferGeometry | null = null;
let sharedSpeechPlaneGeo: THREE.BufferGeometry | null = null;

function bakeAvatarPart(
  geo: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number]
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rot?.[0] || 0, rot?.[1] || 0, rot?.[2] || 0, 'XYZ')
  );
  mat4.compose(
    new THREE.Vector3(pos?.[0] || 0, pos?.[1] || 0, pos?.[2] || 0),
    quat,
    new THREE.Vector3(scale?.[0] ?? 1, scale?.[1] ?? 1, scale?.[2] ?? 1)
  );
  g.applyMatrix4(mat4);
  return g;
}

function mergeAvatarParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) {
    parts[0].userData.shared = true;
    return parts[0];
  }
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (!merged) {
    throw new Error('Failed to merge avatar sub-geometries');
  }
  merged.userData.shared = true;
  return merged;
}

function getSharedAvatarGeoPack(isGuestMannequin: boolean, isMaleChar: boolean): SharedAvatarGeoPack {
  const key = isGuestMannequin ? 'guest' : isMaleChar ? 'male' : 'female';
  const existing = cachedAvatarGeoPacks.get(key);
  if (existing) return existing;

  if (!sharedShadowPlaneGeo) {
    sharedShadowPlaneGeo = new THREE.PlaneGeometry(0.36, 0.22);
    sharedShadowPlaneGeo.userData.shared = true;
  }
  if (!sharedTagPlaneGeo) {
    sharedTagPlaneGeo = new THREE.PlaneGeometry(0.42, 0.105);
    sharedTagPlaneGeo.userData.shared = true;
  }
  if (!sharedSpeechPlaneGeo) {
    sharedSpeechPlaneGeo = new THREE.PlaneGeometry(0.76, 0.27);
    sharedSpeechPlaneGeo.userData.shared = true;
  }

  const headScaleFactor = isGuestMannequin ? 0.75 : 1.0;
  const head = mergeAvatarParts([
    bakeAvatarPart(
      new THREE.SphereGeometry(0.112 * headScaleFactor, 28, 22),
      [0, isGuestMannequin ? 0.084 : 0.105, 0],
      [0, -Math.PI / 2, 0],
      [isMaleChar ? 1.03 : 1.09, isMaleChar ? 1.0 : 0.97, 0.97]
    ),
  ]);

  const headSkinParts: THREE.BufferGeometry[] = [
    bakeAvatarPart(
      new THREE.CylinderGeometry(isMaleChar ? 0.028 : 0.025, isMaleChar ? 0.032 : 0.029, 0.038, 12),
      [0, 0.014, 0]
    ),
  ];
  let headEarInner: THREE.BufferGeometry | null = null;
  let hair: THREE.BufferGeometry | null = null;

  if (!isGuestMannequin) {
    headSkinParts.push(
      bakeAvatarPart(
        new THREE.SphereGeometry(isMaleChar ? 0.0105 : 0.0095, 8, 8),
        [0, 0.095, 0.111],
        undefined,
        [isMaleChar ? 0.82 : 0.85, isMaleChar ? 1.08 : 0.9, isMaleChar ? 1.32 : 1.22]
      )
    );
    const earInnerParts: THREE.BufferGeometry[] = [];
    [-1, 1].forEach((side) => {
      headSkinParts.push(
        bakeAvatarPart(
          new THREE.SphereGeometry(0.024, 10, 10),
          [side * (isMaleChar ? 0.115 : 0.12), 0.095, -0.002],
          undefined,
          [0.68, 1.05, 0.58]
        )
      );
      earInnerParts.push(
        bakeAvatarPart(
          new THREE.SphereGeometry(0.013, 8, 8),
          [side * (isMaleChar ? 0.118 : 0.123), 0.095, 0.005],
          undefined,
          [0.65, 1.0, 0.55]
        )
      );
    });
    headEarInner = mergeAvatarParts(earInnerParts);

    const hairParts: THREE.BufferGeometry[] = [];
    if (isMaleChar) {
      hairParts.push(
        bakeAvatarPart(
          new THREE.SphereGeometry(0.114, 22, 18),
          [0, 0.134, -0.016],
          [-0.22, 0, 0],
          [1.01, 0.88, 0.99]
        )
      );
      [-1, 1].forEach((side) => {
        hairParts.push(
          bakeAvatarPart(
            new THREE.ConeGeometry(0.028, 0.068, 4),
            [side * 0.066, 0.165, 0.08],
            [Math.PI - 0.25, side * 0.22, side * -0.44],
            [1.0, 1.0, 0.22]
          ),
          bakeAvatarPart(
            new THREE.ConeGeometry(0.0085, 0.046, 4),
            [side * 0.024, 0.168, 0.1],
            [Math.PI - 0.22, 0, side * -0.1],
            [1.0, 1.0, 0.22]
          ),
          bakeAvatarPart(
            new THREE.ConeGeometry(0.013, 0.05, 4),
            [side * 0.107, 0.1, 0.032],
            [Math.PI - 0.06, 0, 0],
            [0.36, 1.0, 0.72]
          )
        );
      });
    } else {
      hairParts.push(
        bakeAvatarPart(new THREE.SphereGeometry(0.123, 22, 18), [0, 0.132, -0.012], undefined, [1.1, 0.96, 1.06]),
        bakeAvatarPart(
          new THREE.CylinderGeometry(0.12, 0.13, 0.124, 22, 1, false, Math.PI * 0.34, Math.PI * 1.32),
          [0, 0.096, -0.012],
          undefined,
          [1.07, 1.0, 1.04]
        ),
        bakeAvatarPart(new THREE.SphereGeometry(0.112, 16, 14), [0, 0.092, -0.062], undefined, [1.02, 0.86, 0.66]),
        bakeAvatarPart(
          new THREE.TorusGeometry(0.119, 0.015, 8, 22, Math.PI * 1.34),
          [0, 0.034, -0.012],
          [-Math.PI / 2, 0, -Math.PI * 0.17]
        )
      );
      for (let i = 0; i < 12; i++) {
        const ang = Math.PI * 0.56 + (i / 11) * Math.PI * 0.88;
        hairParts.push(
          bakeAvatarPart(
            new THREE.ConeGeometry(0.019, 0.042, 6),
            [Math.sin(ang) * 0.123, 0.036 + (i % 2) * 0.006, Math.cos(ang) * 0.119 - 0.012],
            [Math.PI + 0.18, 0, (i - 5.5) * -0.05],
            [1.08, 1.0, 0.65]
          )
        );
      }
      [-1, 1].forEach((side) => {
        hairParts.push(
          bakeAvatarPart(
            new THREE.SphereGeometry(0.029, 10, 10),
            [side * 0.109, 0.078, side < 0 ? 0.028 : 0.046],
            [0, 0, side * -0.14],
            [0.62, 1.72, 0.78]
          ),
          bakeAvatarPart(
            new THREE.SphereGeometry(0.017, 8, 8),
            [side * 0.098, 0.032, side < 0 ? 0.036 : 0.052],
            undefined,
            [0.85, 1.0, 0.88]
          )
        );
      });
      [
        { x: -0.082, y: 0.16, z: 0.08, rx: 0.28, rz: -0.22, h: 0.062 },
        { x: -0.06, y: 0.166, z: 0.092, rx: 0.24, rz: -0.12, h: 0.056 },
        { x: -0.032, y: 0.171, z: 0.1, rx: 0.2, rz: -0.05, h: 0.054 },
        { x: -0.008, y: 0.173, z: 0.104, rx: 0.19, rz: -0.01, h: 0.053 },
        { x: 0.014, y: 0.173, z: 0.104, rx: 0.19, rz: 0.02, h: 0.053 },
        { x: 0.044, y: 0.17, z: 0.098, rx: 0.21, rz: 0.08, h: 0.054 },
        { x: 0.072, y: 0.163, z: 0.086, rx: 0.26, rz: 0.18, h: 0.06 },
      ].forEach((b) => {
        hairParts.push(
          bakeAvatarPart(
            new THREE.ConeGeometry(0.017, b.h, 6),
            [b.x, b.y, b.z],
            [Math.PI - b.rx, 0, b.rz],
            [1.0, 1.0, 0.55]
          )
        );
      });
    }
    hair = mergeAvatarParts(hairParts);
  }
  const headSkin = mergeAvatarParts(headSkinParts);

  const torsoTopR = isMaleChar ? 0.064 : 0.059;
  const torsoBotR = isMaleChar ? 0.056 : 0.052;
  const shoulderSpan = isMaleChar ? 0.13 : 0.12;
  const torso = mergeAvatarParts([
    bakeAvatarPart(
      new THREE.CylinderGeometry(torsoTopR, torsoBotR, 0.14, 18),
      [0, 0.254, 0],
      [0, Math.PI, 0],
      [1.02, 1.0, 0.68]
    ),
  ]);
  const shoulderBridge = mergeAvatarParts([
    bakeAvatarPart(
      new THREE.CylinderGeometry(0.022, 0.022, shoulderSpan, 12),
      [0, 0.308, 0],
      [0, 0, Math.PI / 2],
      [1.0, 1.0, 0.85]
    ),
  ]);
  const collarRing = mergeAvatarParts([
    bakeAvatarPart(
      new THREE.TorusGeometry(0.031, 0.0045, 8, 18),
      [0, 0.326, 0.002],
      [Math.PI / 2, 0, 0],
      [1.04, 0.82, 1.0]
    ),
  ]);
  const shortsWaist = mergeAvatarParts([
    bakeAvatarPart(
      new THREE.CylinderGeometry(torsoBotR, torsoBotR, 0.032, 18),
      [0, 0.172, 0],
      [0, Math.PI, 0],
      [1.02, 1.0, 0.68]
    ),
  ]);

  const armUpper = mergeAvatarParts([
    bakeAvatarPart(new THREE.SphereGeometry(0.0235, 10, 10), [0, -0.002, 0], undefined, [1.0, 1.0, 0.88]),
    bakeAvatarPart(
      new THREE.CylinderGeometry(0.0225, isGuestMannequin ? 0.021 : 0.025, 0.046, 12),
      [0, -0.023, 0]
    ),
  ]);
  const armHem = isGuestMannequin
    ? null
    : mergeAvatarParts([
        bakeAvatarPart(new THREE.CylinderGeometry(0.0255, 0.0245, 0.007, 12), [0, -0.046, 0]),
      ]);
  const buildArmSkin = (side: number) =>
    mergeAvatarParts([
      bakeAvatarPart(new THREE.CylinderGeometry(0.0195, 0.0175, 0.058, 12), [0, -0.074, 0]),
      bakeAvatarPart(new THREE.SphereGeometry(0.0205, 10, 10), [0, -0.108, 0.002], undefined, [0.95, 1.05, 1.05]),
      bakeAvatarPart(new THREE.SphereGeometry(0.0078, 6, 6), [-side * 0.013, -0.104, 0.011]),
    ]);
  const armSkinLeft = buildArmSkin(1);
  const armSkinRight = buildArmSkin(-1);

  const buildLegUpper = (side: number) =>
    mergeAvatarParts([
      bakeAvatarPart(new THREE.SphereGeometry(0.025, 10, 10), [0, 0.01, 0]),
      bakeAvatarPart(
        new THREE.CylinderGeometry(0.0265, isGuestMannequin ? 0.0225 : 0.0285, 0.068, 14),
        [0, -0.022, 0],
        [0, 0, side * 0.02]
      ),
    ]);
  const legUpperLeft = buildLegUpper(1);
  const legUpperRight = buildLegUpper(-1);
  const legCuff = isGuestMannequin
    ? null
    : mergeAvatarParts([
        bakeAvatarPart(new THREE.CylinderGeometry(0.029, 0.029, 0.008, 14), [0, -0.054, 0]),
      ]);
  const buildLegSkin = (side: number) => {
    const parts: THREE.BufferGeometry[] = [
      bakeAvatarPart(new THREE.CylinderGeometry(0.021, 0.017, 0.072, 12), [0, -0.092, 0]),
      bakeAvatarPart(new THREE.BoxGeometry(0.036, 0.016, 0.05), [0, -0.13, 0.01]),
      bakeAvatarPart(new THREE.SphereGeometry(0.017, 8, 8), [0, -0.13, -0.012], undefined, [1.0, 0.58, 1.0]),
    ];
    [-0.013, -0.0065, 0, 0.0065, 0.013].forEach((tx, ti) => {
      const isBigToe = (side > 0 && ti === 0) || (side < 0 && ti === 4);
      const toeRadius = isBigToe ? 0.0052 : 0.004;
      parts.push(
        bakeAvatarPart(
          new THREE.SphereGeometry(toeRadius, 6, 6),
          [tx, -0.134, 0.036 - Math.abs(ti - 2) * 0.0012],
          undefined,
          [0.95, 0.72, 1.25]
        )
      );
    });
    return mergeAvatarParts(parts);
  };
  const legSkinLeft = buildLegSkin(1);
  const legSkinRight = buildLegSkin(-1);

  const pack: SharedAvatarGeoPack = {
    shadowPlane: sharedShadowPlaneGeo,
    tagPlane: sharedTagPlaneGeo,
    speechPlane: sharedSpeechPlaneGeo,
    head,
    headSkin,
    headEarInner,
    hair,
    torso,
    shoulderBridge,
    collarRing,
    shortsWaist,
    armUpper,
    armHem,
    armSkinLeft,
    armSkinRight,
    legUpperLeft,
    legUpperRight,
    legCuff,
    legSkinLeft,
    legSkinRight,
  };
  cachedAvatarGeoPacks.set(key, pack);
  return pack;
}

export function build3DCharacterRig(
  user: UserProfile | null,
  scaleFactor = 1.15,
  options?: { isSelf?: boolean }
) {
  // Ground shadow under character & cat companion
  if (!cachedShadowCanvas) {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 64;
    const shCtx = cv.getContext('2d')!;
    const shGrad = shCtx.createRadialGradient(64, 32, 4, 64, 32, 60);
    shGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
    shGrad.addColorStop(1, 'rgba(0,0,0,0)');
    shCtx.fillStyle = shGrad;
    shCtx.fillRect(0, 0, 128, 64);
    cachedShadowCanvas = cv;
  }
  const shCanvas = cachedShadowCanvas;

  const activeCharCustom: CharacterCustom = user?.characterCustom || DEFAULT_CHAR_CUSTOM;
  const activeSkinPreset = CHAR_SKIN_PRESETS[activeCharCustom.skinColor] || CHAR_SKIN_PRESETS.cream;

  // High-detail 3D Face Texture matching the current Signup Preview Illustration (Reference Photos 1 & 2)
  const createDetailed3DFaceTexture = (customCfg: CharacterCustom): THREE.CanvasTexture => {
    const faceCacheKey = `${customCfg?.gender || 'female'}:${customCfg?.skinColor || 'cream'}:${customCfg?.eyeShape || 'lucid'}`;
    const existingFaceTex = cachedFaceTextures.get(faceCacheKey);
    if (existingFaceTex) return existingFaceTex;
    const existingFaceCv = cachedFaceCanvases.get(faceCacheKey);
    if (existingFaceCv) {
      const tex = markSharedCanvasTex(existingFaceCv);
      cachedFaceTextures.set(faceCacheKey, tex);
      return tex;
    }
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

    cachedFaceCanvases.set(faceCacheKey, cv);
    const tex = markSharedCanvasTex(cv);
    cachedFaceTextures.set(faceCacheKey, tex);
    return tex;
  };

  // Hair Texture with Warm Charcoal-Espresso Tone (#242120) & Zig-Zag Anime Sheen Highlights (matching preview image!)
  const createHairTexture = (): THREE.CanvasTexture => {
    if (cachedHairTex) return cachedHairTex;
    if (cachedHairCanvas) {
      cachedHairTex = markSharedCanvasTex(cachedHairCanvas);
      return cachedHairTex;
    }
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

    cachedHairCanvas = cv;
    cachedHairTex = markSharedCanvasTex(cv);
    return cachedHairTex;
  };

  // Clean White T-Shirt Texture (no oval loops on stomach)
  const createShirtTexture = (): THREE.CanvasTexture => {
    if (cachedShirtTex) return cachedShirtTex;
    if (cachedShirtCanvas) {
      cachedShirtTex = markSharedCanvasTex(cachedShirtCanvas);
      return cachedShirtTex;
    }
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

    cachedShirtCanvas = cv;
    cachedShirtTex = markSharedCanvasTex(cv);
    return cachedShirtTex;
  };

  // Clean Black Shorts Texture (no curved circular arcs on front waist)
  const createShortsTexture = (): THREE.CanvasTexture => {
    if (cachedShortsTex) return cachedShortsTex;
    if (cachedShortsCanvas) {
      cachedShortsTex = markSharedCanvasTex(cachedShortsCanvas);
      return cachedShortsTex;
    }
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

    cachedShortsCanvas = cv;
    cachedShortsTex = markSharedCanvasTex(cv);
    return cachedShortsTex;
  };

  const characterGroup = new THREE.Group();
  const isGuestMannequin = !user;
  const isMaleChar = activeCharCustom.gender === 'male';
  const isFemaleGlb = !isGuestMannequin && !isMaleChar;
  const isLinearOutputAtBuild = !THREE.ColorManagement.enabled;
  const geoPack = getSharedAvatarGeoPack(isGuestMannequin, isMaleChar);

  if (!cachedShadowMat) {
    if (!cachedShadowTex) {
      cachedShadowTex = markSharedCanvasTex(shCanvas);
    }
    cachedShadowMat = new THREE.MeshBasicMaterial({ map: cachedShadowTex, transparent: true, depthWrite: false });
    cachedShadowMat.userData.shared = true;
  }
  const shadowMesh = new THREE.Mesh(geoPack.shadowPlane, cachedShadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.002;
  characterGroup.add(shadowMesh);

  const girlBodyRoot = new THREE.Group();
  characterGroup.add(girlBodyRoot);

  let isRigDisposed = false;
  let girlHeadGroup: THREE.Group;
  let leftArmGroup: THREE.Group;
  let rightArmGroup: THREE.Group;
  let leftLegGroup: THREE.Group;
  let rightLegGroup: THREE.Group;

  const populateProceduralAvatarMeshes = (
    headGroup: THREE.Group,
    lArm: THREE.Group,
    rArm: THREE.Group,
    lLeg: THREE.Group,
    rLeg: THREE.Group
  ) => {
    if (isGuestMannequin) {
      if (!cachedMannequinMat) {
        cachedMannequinMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.36, metalness: 0.05 });
        cachedMannequinMat.userData.shared = true;
      }
      if (!cachedMannequinJointMat) {
        cachedMannequinJointMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.08 });
        cachedMannequinJointMat.userData.shared = true;
      }
    }
    const mannequinMat = isGuestMannequin ? cachedMannequinMat : null;
    const mannequinJointMat = isGuestMannequin ? cachedMannequinJointMat : null;

    const create3DShadedSkinTexture = (skinP: (typeof CHAR_SKIN_PRESETS)['cream']): THREE.CanvasTexture => {
      const skinKey = `${skinP.top}:${skinP.mid}:${skinP.bot}`;
      const existingSkinTex = cachedSkinTextures.get(skinKey);
      if (existingSkinTex) return existingSkinTex;
      const existingSkinCv = cachedSkinCanvases.get(skinKey);
      if (existingSkinCv) {
        const tex = markSharedCanvasTex(existingSkinCv);
        cachedSkinTextures.set(skinKey, tex);
        return tex;
      }
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const ctx = cv.getContext('2d')!;
      const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
      vGrad.addColorStop(0, skinP.top);
      vGrad.addColorStop(0.55, skinP.mid);
      vGrad.addColorStop(1, skinP.bot);
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, 256, 256);

      const rGrad = ctx.createRadialGradient(128, 110, 14, 128, 128, 148);
      rGrad.addColorStop(0, skinP.top);
      rGrad.addColorStop(0.58, skinP.mid);
      rGrad.addColorStop(1, skinP.bot);
      ctx.fillStyle = rGrad;
      ctx.fillRect(0, 0, 256, 256);

      cachedSkinCanvases.set(skinKey, cv);
      const tex = markSharedCanvasTex(cv);
      cachedSkinTextures.set(skinKey, tex);
      return tex;
    };

    const skinKey = `${activeSkinPreset.top}:${activeSkinPreset.mid}:${activeSkinPreset.bot}`;
    let skinMat: THREE.Material;
    if (isGuestMannequin) {
      skinMat = mannequinMat!;
    } else {
      let cachedSm = cachedSkinMaterials.get(skinKey);
      if (!cachedSm) {
        cachedSm = new THREE.MeshBasicMaterial({ map: create3DShadedSkinTexture(activeSkinPreset) });
        cachedSm.userData.shared = true;
        cachedSkinMaterials.set(skinKey, cachedSm);
      }
      skinMat = cachedSm;
    }

    const faceKey = `${activeCharCustom?.gender || 'female'}:${activeCharCustom?.skinColor || 'cream'}:${activeCharCustom?.eyeShape || 'lucid'}`;
    let faceMat: THREE.Material;
    if (isGuestMannequin) {
      faceMat = mannequinMat!;
    } else {
      let cachedFm = cachedFaceMaterials.get(faceKey);
      if (!cachedFm) {
        cachedFm = new THREE.MeshBasicMaterial({ map: createDetailed3DFaceTexture(activeCharCustom) });
        cachedFm.userData.shared = true;
        cachedFaceMaterials.set(faceKey, cachedFm);
      }
      faceMat = cachedFm;
    }

    let hairMat: THREE.Material | null = null;
    if (!isGuestMannequin) {
      if (!cachedHairMat) {
        cachedHairMat = new THREE.MeshStandardMaterial({
          map: createHairTexture(),
          roughness: 0.52,
          metalness: 0.04,
          side: THREE.DoubleSide,
        });
        cachedHairMat.userData.shared = true;
      }
      hairMat = cachedHairMat;
    }

    if (!isGuestMannequin && !cachedWhiteMat) {
      cachedWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
      cachedWhiteMat.userData.shared = true;
    }
    const whiteMat = isGuestMannequin ? mannequinMat! : cachedWhiteMat!;

    if (!isGuestMannequin && !cachedShirtMat) {
      cachedShirtMat = new THREE.MeshStandardMaterial({ map: createShirtTexture(), roughness: 0.65 });
      cachedShirtMat.userData.shared = true;
    }
    const shirtMat = isGuestMannequin ? mannequinMat! : cachedShirtMat!;

    if (!isGuestMannequin && !cachedShirtCollarMat) {
      cachedShirtCollarMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
      cachedShirtCollarMat.userData.shared = true;
    }
    const shirtCollarMat = isGuestMannequin ? mannequinJointMat! : cachedShirtCollarMat!;

    if (!isGuestMannequin && !cachedShortsMat) {
      cachedShortsMat = new THREE.MeshStandardMaterial({ map: createShortsTexture(), roughness: 0.78 });
      cachedShortsMat.userData.shared = true;
    }
    const blackShortsMat = isGuestMannequin ? mannequinMat! : cachedShortsMat!;

    if (!isGuestMannequin && !cachedShortsCuffMat) {
      cachedShortsCuffMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.82 });
      cachedShortsCuffMat.userData.shared = true;
    }
    const shortsCuffMat = isGuestMannequin ? null : cachedShortsCuffMat!;

    headGroup.add(new THREE.Mesh(geoPack.head, faceMat));
    headGroup.add(new THREE.Mesh(geoPack.headSkin, isGuestMannequin ? mannequinJointMat! : skinMat));
    if (!isGuestMannequin && geoPack.headEarInner) {
      let earInnerMat = cachedEarInnerMaterials.get(activeSkinPreset.bot);
      if (!earInnerMat) {
        earInnerMat = new THREE.MeshBasicMaterial({ color: activeSkinPreset.bot });
        earInnerMat.userData.shared = true;
        cachedEarInnerMaterials.set(activeSkinPreset.bot, earInnerMat);
      }
      headGroup.add(new THREE.Mesh(geoPack.headEarInner, earInnerMat));
    }
    if (!isGuestMannequin && geoPack.hair && hairMat) {
      headGroup.add(new THREE.Mesh(geoPack.hair, hairMat));
    }

    girlBodyRoot.add(new THREE.Mesh(geoPack.torso, shirtMat));
    girlBodyRoot.add(new THREE.Mesh(geoPack.shoulderBridge, whiteMat));
    girlBodyRoot.add(new THREE.Mesh(geoPack.collarRing, shirtCollarMat));

    const attachArmMeshes = (armPivot: THREE.Group, side: number) => {
      armPivot.add(new THREE.Mesh(geoPack.armUpper, whiteMat));
      if (!isGuestMannequin && geoPack.armHem) {
        armPivot.add(new THREE.Mesh(geoPack.armHem, shirtCollarMat));
      }
      armPivot.add(new THREE.Mesh(side > 0 ? geoPack.armSkinLeft : geoPack.armSkinRight, skinMat));
    };
    attachArmMeshes(lArm, 1);
    attachArmMeshes(rArm, -1);

    girlBodyRoot.add(new THREE.Mesh(geoPack.shortsWaist, blackShortsMat));

    const attachLegMeshes = (legPivot: THREE.Group, side: number) => {
      legPivot.add(new THREE.Mesh(side > 0 ? geoPack.legUpperLeft : geoPack.legUpperRight, blackShortsMat));
      if (!isGuestMannequin && geoPack.legCuff && shortsCuffMat) {
        legPivot.add(new THREE.Mesh(geoPack.legCuff, shortsCuffMat));
      }
      legPivot.add(new THREE.Mesh(side > 0 ? geoPack.legSkinLeft : geoPack.legSkinRight, skinMat));
    };
    attachLegMeshes(lLeg, 1);
    attachLegMeshes(rLeg, -1);
  };

  girlHeadGroup = new THREE.Group();
  girlHeadGroup.position.set(0, 0.326, 0);
  girlHeadGroup.scale.set(1.16, 1.13, 1.13);
  girlBodyRoot.add(girlHeadGroup);

  leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(isMaleChar ? 0.065 : 0.06, 0.308, 0);
  leftArmGroup.rotation.z = 0.11;
  girlBodyRoot.add(leftArmGroup);

  rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(-(isMaleChar ? 0.065 : 0.06), 0.308, 0);
  rightArmGroup.rotation.z = -0.11;
  girlBodyRoot.add(rightArmGroup);

  leftLegGroup = new THREE.Group();
  leftLegGroup.position.set(0.032, 0.148, 0);
  girlBodyRoot.add(leftLegGroup);

  rightLegGroup = new THREE.Group();
  rightLegGroup.position.set(-0.032, 0.148, 0);
  girlBodyRoot.add(rightLegGroup);

  if (isFemaleGlb) {
    const femaleGlbSlot = new THREE.Group();
    girlBodyRoot.add(femaleGlbSlot);
    const driveTargets = {
      head: girlHeadGroup,
      leftArm: leftArmGroup,
      rightArm: rightArmGroup,
      leftLeg: leftLegGroup,
      rightLeg: rightLegGroup,
    };
    const skinKey = activeCharCustom.skinColor || 'cream';
    if (cachedFemaleChibiTemplate) {
      mountFemaleChibiGlbInstance(
        cachedFemaleChibiTemplate,
        femaleGlbSlot,
        isLinearOutputAtBuild,
        skinKey,
        driveTargets
      );
    } else {
      loadFemaleChibiGlbTemplate().then((tpl) => {
        if (isRigDisposed || !femaleGlbSlot.parent) return;
        if (tpl) {
          mountFemaleChibiGlbInstance(tpl, femaleGlbSlot, isLinearOutputAtBuild, skinKey, driveTargets);
        } else {
          populateProceduralAvatarMeshes(girlHeadGroup, leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup);
        }
      });
    }
  } else {
    populateProceduralAvatarMeshes(girlHeadGroup, leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup);
  }

  if (!isGuestMannequin && activeCharCustom?.wardrobe) {
    attachWardrobeAccessoriesToRig({
      wardrobe: activeCharCustom.wardrobe,
      headGroup: girlHeadGroup,
      bodyRoot: girlBodyRoot,
      leftArmGroup,
      rightArmGroup,
      leftLegGroup,
      rightLegGroup,
      isFemaleGlb,
    });
  }

    // Nametag above head (without emoticon; supports live zero-flicker updateNameTag)
    const isSelfRig = Boolean(options?.isSelf);
    const fallbackLoggedNick = !isGuestMannequin
      ? String(user?.nickname || user?.name || user?.id || '').trim() || '회원'
      : '관람객';
    let activeNickname = isGuestMannequin ? '관람객' : fallbackLoggedNick;
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const tagCtx = tagCanvas.getContext('2d')!;
    const tagTex = new THREE.CanvasTexture(tagCanvas);

    let lastRenderedName = '';
    const updateNameTag = (nextNickname: string) => {
      const trimmed = String(nextNickname || '').trim();
      const resolved = isGuestMannequin ? '관람객' : (trimmed || activeNickname || fallbackLoggedNick);
      activeNickname = resolved;
      if (lastRenderedName === resolved) return;
      lastRenderedName = resolved;
      tagCtx.clearRect(0, 0, 256, 64);
      tagCtx.fillStyle = 'rgba(20, 16, 24, 0.86)';
      tagCtx.beginPath();
      tagCtx.roundRect(10, 10, 236, 44, 18);
      tagCtx.fill();
      tagCtx.strokeStyle = isGuestMannequin ? '#cbd5e1' : '#fbbf24';
      tagCtx.lineWidth = 3.5;
      tagCtx.stroke();
      tagCtx.fillStyle = '#fffbeb';
      tagCtx.font = 'bold 22px sans-serif';
      tagCtx.textAlign = 'center';
      tagCtx.textBaseline = 'middle';
      tagCtx.fillText(activeNickname, 128, 32, 212);
      tagTex.needsUpdate = true;
    };
    updateNameTag(activeNickname);

    const tagMesh = new THREE.Mesh(
      geoPack.tagPlane,
      new THREE.MeshBasicMaterial({
        map: tagTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: !isSelfRig,
        depthWrite: false,
        toneMapped: false,
      })
    );
    tagMesh.position.set(0, isGuestMannequin ? 0.65 : isSelfRig ? 0.74 : 0.72, 0);
    tagMesh.renderOrder = isSelfRig ? 950 : 900;
    if (isSelfRig) {
      tagMesh.frustumCulled = false;
    }
    characterGroup.add(tagMesh);

    // Overhead Speech Bubble (lazy-allocated 512x180 CanvasTexture ONLY on first chat message -> 0 VRAM wasted for silent peers!)
    let speechCanvas: HTMLCanvasElement | null = null;
    let speechTex: THREE.CanvasTexture | null = null;
    const speechMat = new THREE.MeshBasicMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const charSpeechBubbleMesh = new THREE.Mesh(geoPack.speechPlane, speechMat);
    charSpeechBubbleMesh.position.set(0, 0.94, 0);
    charSpeechBubbleMesh.visible = false;
    charSpeechBubbleMesh.renderOrder = 999;
    characterGroup.add(charSpeechBubbleMesh);

    let speechTimer: ReturnType<typeof setTimeout> | null = null;
    const showSpeechBubble = (text: string) => {
      if (isGuestMannequin) return;
      if (!speechCanvas) {
        speechCanvas = document.createElement('canvas');
        speechCanvas.width = 512;
        speechCanvas.height = 180;
        speechTex = new THREE.CanvasTexture(speechCanvas);
        speechTex.colorSpace = THREE.SRGBColorSpace;
        speechMat.map = speechTex;
        speechMat.needsUpdate = true;
      }
      const sCtx = speechCanvas.getContext('2d');
      if (!sCtx || !speechTex) return;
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
      const nick = activeNickname || '관람객';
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
      }, 3000);
    };

  characterGroup.scale.setScalar(scaleFactor);
  tagMesh.scale.setScalar(1.3);
  charSpeechBubbleMesh.scale.setScalar(1.4);
  return { characterGroup, girlBodyRoot, girlHeadGroup, leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup, shadowMesh, tagMesh, charSpeechBubbleMesh, updateNameTag, showSpeechBubble, disposeSpeechTimer: () => { isRigDisposed = true; if (speechTimer) clearTimeout(speechTimer); } };
}