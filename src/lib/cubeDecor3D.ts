import * as THREE from 'three';
import { CubeDecorConfig } from '@/types';
import {
  computeDecorObstacleRect,
  normalizeCubeDecor,
  resolveDecorPlacement,
} from './cubeDecorCatalog';
import { CUBE_DECOR_GLB_SPECS } from './galleryInteriorV2';

export interface CubeWallStyleSpec {
  wallMat: THREE.MeshStandardMaterial;
  ceilMat: THREE.MeshStandardMaterial;
  bgColor: number;
}

export interface DecorCollisionRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const CUBE_FLOOR_TEXTURE_SPECS: Record<
  string,
  { url: string; repeat: number; roughness: number; metalness: number }
> = {
  floor_black: {
    url: '/textures/floors/ARTPOP_FLOOR_BLACK.webp',
    repeat: 3,
    roughness: 0.34,
    metalness: 0.04,
  },
  floor_brown: {
    url: '/textures/floors/ARTPOP_FLOOR_BROWN.webp',
    repeat: 3,
    roughness: 0.34,
    metalness: 0.04,
  },
  floor_ivory: {
    url: '/textures/floors/ARTPOP_FLOOR_IVORY.webp',
    repeat: 3,
    roughness: 0.34,
    metalness: 0.04,
  },
  floor_white: {
    url: '/textures/floors/ARTPOP_FLOOR_WHITE.webp',
    repeat: 3,
    roughness: 0.34,
    metalness: 0.04,
  },
  floor_herringbone_brick: {
    url: '/textures/floors/ARTPOP_FLOOR_HERRINGBONE_BRICK.webp',
    repeat: 4,
    roughness: 0.68,
    metalness: 0.02,
  },
  floor_herringbone_wood: {
    url: '/textures/floors/ARTPOP_FLOOR_HERRINGBONE_WOOD.webp',
    repeat: 4,
    roughness: 0.48,
    metalness: 0.03,
  },
  floor_terrazzo: {
    url: '/textures/floors/ARTPOP_FLOOR_TERRAZZO.webp',
    repeat: 4,
    roughness: 0.36,
    metalness: 0.03,
  },
};

const cachedFloorTexMap = new Map<string, THREE.Texture>();
const cachedWallTexMap = new Map<string, THREE.Texture>();

export function createCubeFloorMaterial(floorId: string): THREE.MeshStandardMaterial {
  const spec = CUBE_FLOOR_TEXTURE_SPECS[floorId];
  if (spec) {
    let tex = cachedFloorTexMap.get(floorId);
    if (!tex) {
      const loader = new THREE.TextureLoader();
      tex = loader.load(spec.url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(spec.repeat, spec.repeat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.userData.shared = true;
      cachedFloorTexMap.set(floorId, tex);
    }

    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: spec.roughness,
      metalness: spec.metalness,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
  }

  // classic_gray fallback (when V2 interior is mounted, native Floor_WarmGrey_Porcelain is used directly)
  return new THREE.MeshStandardMaterial({
    color: 0xa8a49e,
    roughness: 0.42,
    metalness: 0.02,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
}

const CUBE_WALL_TEXTURE_SPECS: Record<
  string,
  { url: string; repeatX: number; repeatY: number; roughness: number; ceilColor: number; bgColor: number }
> = {
  wall_brown: {
    url: '/textures/walls/ARTPOP_WALL_BROWN.webp',
    repeatX: 2,
    repeatY: 1,
    roughness: 0.9,
    ceilColor: 0xede6de,
    bgColor: 0x735f4f,
  },
  wall_gray: {
    url: '/textures/walls/ARTPOP_WALL_GRAY.webp',
    repeatX: 2,
    repeatY: 1,
    roughness: 0.9,
    ceilColor: 0xe6e7e9,
    bgColor: 0x9a9a9a,
  },
  wall_white: {
    url: '/textures/walls/ARTPOP_WALL_WHITE.webp',
    repeatX: 2,
    repeatY: 1,
    roughness: 0.9,
    ceilColor: 0xf8f8f7,
    bgColor: 0xf6f6f5,
  },
  wall_black: {
    url: '/textures/walls/ARTPOP_WALL_BLACK.webp',
    repeatX: 2,
    repeatY: 1,
    roughness: 0.88,
    ceilColor: 0x353638,
    bgColor: 0x2e2e2f,
  },
  wall_wainscoting_white: {
    url: '/textures/walls/ARTPOP_WALL_WHITE.webp',
    repeatX: 2,
    repeatY: 1,
    roughness: 0.88,
    ceilColor: 0xf8f8f7,
    bgColor: 0xf6f6f5,
  },
};

export function createCubeWallMaterials(wallpaperId: string): CubeWallStyleSpec {
  const spec = CUBE_WALL_TEXTURE_SPECS[wallpaperId];
  if (spec) {
    let wallMap = cachedWallTexMap.get(wallpaperId);
    if (!wallMap) {
      const loader = new THREE.TextureLoader();
      wallMap = loader.load(spec.url);
      wallMap.wrapS = THREE.RepeatWrapping;
      wallMap.wrapT = THREE.RepeatWrapping;
      wallMap.repeat.set(spec.repeatX, spec.repeatY);
      wallMap.colorSpace = THREE.SRGBColorSpace;
      wallMap.anisotropy = 4;
      wallMap.userData.shared = true;
      cachedWallTexMap.set(wallpaperId, wallMap);
    }

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallMap,
      roughness: spec.roughness,
      metalness: 0.0,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const ceilMat = new THREE.MeshStandardMaterial({
      color: spec.ceilColor,
      roughness: 0.92,
      metalness: 0.0,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    return {
      wallMat,
      ceilMat,
      bgColor: spec.bgColor,
    };
  }

  // 기본 아이보리 벽지 fallback (V2 인테리어 적용 시 기본 Wall_WarmIvory_Matte 유지)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xeeede6,
    roughness: 0.9,
    metalness: 0.0,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0xeeede6,
    roughness: 0.92,
    metalness: 0.0,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  return { wallMat, ceilMat, bgColor: 0xeeede6 };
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
): {
  group: THREE.Group;
  obstacles: DecorCollisionRect[];
  itemRoots: Map<string, THREE.Group>;
  glbMounts: Array<{ itemId: string; root: THREE.Group }>;
} {
  const decor = normalizeCubeDecor(rawDecor);
  const group = new THREE.Group();
  const itemRoots = new Map<string, THREE.Group>();
  const glbMounts: Array<{ itemId: string; root: THREE.Group }> = [];

  const registerDecorItem = (itemId: string, root: THREE.Group) => {
    root.userData.decorItemId = itemId;
    root.traverse((obj) => {
      obj.userData.decorItemId = itemId;
    });
    itemRoots.set(itemId, root);
    group.add(root);
  };

  const glbDecorIds = [
    ...decor.interior.filter((id) => Boolean(CUBE_DECOR_GLB_SPECS[id])),
    ...decor.props.filter((id) => Boolean(CUBE_DECOR_GLB_SPECS[id])),
  ];
  if (glbDecorIds.length === 0) {
    return { group, obstacles: [], itemRoots, glbMounts };
  }

  // 3D GLB Custom Furniture & Lighting Props (loaded async into pre-registered placement roots)
  const glbHitboxMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  for (let i = 0; i < glbDecorIds.length; i++) {
    const id = glbDecorIds[i];
    const spec = CUBE_DECOR_GLB_SPECS[id];
    const glbRoot = new THREE.Group();
    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(spec.hitW, spec.hitH, spec.hitD),
      glbHitboxMat
    );
    hitbox.position.set(spec.hitCenterX || 0, spec.hitCenterY, spec.hitCenterZ || 0);
    hitbox.userData.decorItemId = id;
    hitbox.userData.isDecorHitbox = true;
    glbRoot.add(hitbox);
    registerDecorItem(id, glbRoot);
    glbMounts.push({ itemId: id, root: glbRoot });
  }

  const obstacles = applyCubeDecorPlacements(itemRoots, decor, GW, GD, GH);
  return { group, obstacles, itemRoots, glbMounts };
}
