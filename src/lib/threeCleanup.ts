import * as THREE from 'three';

/**
 * Safely disposes all geometries, materials, and textures attached to a Three.js Object3D tree
 * to prevent GPU/VRAM leaks across page transitions and modal mounts.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  const disposeMaterial = (mat: THREE.Material) => {
    if (disposedMats.has(mat)) return;
    disposedMats.add(mat);
    if (mat.userData?.shared) return;
    const record = mat as unknown as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
        const tex = value as THREE.Texture;
        if (!disposedTexs.has(tex) && !tex.userData?.shared) {
          disposedTexs.add(tex);
          tex.dispose();
        }
      }
    }
    mat.dispose();
  };

  root.traverse((obj) => {
    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh && typeof inst.dispose === 'function') {
      inst.dispose();
    }
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton && typeof skinned.skeleton.dispose === 'function') {
      skinned.skeleton.dispose();
    }
    const light = obj as THREE.Light;
    if (light.isLight && light.shadow && light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
    const mesh = obj as THREE.Mesh;
    const isSprite = Boolean((obj as THREE.Sprite).isSprite);
    if (!isSprite && mesh.geometry && !disposedGeos.has(mesh.geometry) && !mesh.geometry.userData?.shared) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach(disposeMaterial);
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}
