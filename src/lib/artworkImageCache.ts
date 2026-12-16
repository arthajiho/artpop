import * as THREE from 'three';

// Shared deduplicated LRU image + WebGL Texture cache & wall-prioritized preloader for 3D cube artworks.
// Enables off-main-thread decode(), 1024px wall texture downscaling (4x less GPU upload),
// automatic retry on transient network failure, and zero GLSL shader recompilation via a 1x1 white placeholder.

const ARTWORK_IMAGE_LRU_LIMIT = 64;
const ARTWORK_WALL_TEX_MAX_DIM = 1024;
const decodedImageCache = new Map<string, HTMLImageElement>();
const inFlightImageLoads = new Map<string, Promise<HTMLImageElement | null>>();
const sharedArtworkTexCache = new Map<string, THREE.Texture>();
let sharedWhitePlaceholderTex: THREE.DataTexture | null = null;

export type ArtworkLoadPriority = 'high' | 'auto' | 'low';

/**
 * Shared 1x1 pure-white texture used as initial canvasMat.map so Three.js compiles USE_MAP
 * into the 18-light PBR shader ONCE at startup instead of stalling when each artwork arrives.
 */
export function getSharedWhitePlaceholderTexture(): THREE.DataTexture {
  if (!sharedWhitePlaceholderTex) {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    tex.userData.shared = true;
    sharedWhitePlaceholderTex = tex;
  }
  return sharedWhitePlaceholderTex;
}

export function getCachedArtworkImage(url: string): HTMLImageElement | undefined {
  if (!url) return undefined;
  const hit = decodedImageCache.get(url);
  if (!hit) return undefined;
  decodedImageCache.delete(url);
  decodedImageCache.set(url, hit);
  return hit;
}

export function setCachedArtworkImage(url: string, img: HTMLImageElement): void {
  if (!url || !img || url.startsWith('blob:')) return;
  if (decodedImageCache.has(url)) {
    decodedImageCache.delete(url);
  } else if (decodedImageCache.size >= ARTWORK_IMAGE_LRU_LIMIT) {
    const oldestKey = decodedImageCache.keys().next().value;
    if (oldestKey) decodedImageCache.delete(oldestKey);
  }
  decodedImageCache.set(url, img);
}

/**
 * Returns a cached shared THREE.Texture (capped at 1024px max dimension for fast GPU upload & low VRAM)
 * marked `userData.shared = true` so room/artwork diff rebuilds never dispose or re-upload live textures.
 */
export function getOrCreateSharedArtworkTexture(
  url: string,
  img: HTMLImageElement,
  useSrgb: boolean
): THREE.Texture {
  const key = `${useSrgb ? 'srgb' : 'lin'}:${url}`;
  const hit = !url.startsWith('blob:') ? sharedArtworkTexCache.get(key) : undefined;
  if (hit) {
    sharedArtworkTexCache.delete(key);
    sharedArtworkTexCache.set(key, hit);
    return hit;
  }

  let source: HTMLImageElement | HTMLCanvasElement = img;
  const nw = img.naturalWidth || img.width || 0;
  const nh = img.naturalHeight || img.height || 0;
  if (typeof document !== 'undefined' && (nw > ARTWORK_WALL_TEX_MAX_DIM || nh > ARTWORK_WALL_TEX_MAX_DIM)) {
    const scale = ARTWORK_WALL_TEX_MAX_DIM / Math.max(nw, nh);
    const dw = Math.max(1, Math.round(nw * scale));
    const dh = Math.max(1, Math.round(nh * scale));
    try {
      const cv = document.createElement('canvas');
      cv.width = dw;
      cv.height = dh;
      const ctx = cv.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, dw, dh);
        source = cv;
      }
    } catch {
      source = img;
    }
  }

  const tex = new THREE.Texture(source);
  if (useSrgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (!url.startsWith('blob:')) {
    tex.userData.shared = true;
    if (sharedArtworkTexCache.size >= ARTWORK_IMAGE_LRU_LIMIT) {
      const oldestKey = sharedArtworkTexCache.keys().next().value;
      if (oldestKey) {
        const oldTex = sharedArtworkTexCache.get(oldestKey);
        sharedArtworkTexCache.delete(oldestKey);
        if (oldTex) {
          oldTex.userData.shared = false;
          oldTex.dispose();
        }
      }
    }
    sharedArtworkTexCache.set(key, tex);
  }
  return tex;
}

function loadImageOnceWithDecode(
  url: string,
  priority: ArtworkLoadPriority,
  attempt: number
): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    try {
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = priority;
    } catch {}
    img.onload = () => {
      if (img.naturalWidth <= 0) {
        resolve(null);
        return;
      }
      if (typeof img.decode === 'function') {
        img
          .decode()
          .catch(() => {})
          .finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => {
      if (attempt < 2 && !url.startsWith('data:') && !url.startsWith('blob:')) {
        const delayMs = attempt === 0 ? 350 : 900;
        window.setTimeout(() => {
          const retryUrl =
            attempt === 1 && !url.includes('artpop_retry=')
              ? `${url}${url.includes('?') ? '&' : '?'}artpop_retry=1`
              : url;
          loadImageOnceWithDecode(retryUrl, priority, attempt + 1).then(resolve);
        }, delayMs);
      } else {
        resolve(null);
      }
    };
    img.src = url;
  });
}

/**
 * Loads & off-thread decodes an artwork image once with in-flight deduplication,
 * CORS enabled for shared HTTP/WebGL caching, and automatic retry on transient failure.
 */
export function loadArtworkImageDeduped(
  url: string,
  priority: ArtworkLoadPriority = 'high'
): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || !url) return Promise.resolve(null);
  const cached = getCachedArtworkImage(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  const existing = inFlightImageLoads.get(url);
  if (existing) return existing;

  const p = loadImageOnceWithDecode(url, priority, 0).then((img) => {
    inFlightImageLoads.delete(url);
    if (img && img.naturalWidth > 0) {
      setCachedArtworkImage(url, img);
      return img;
    }
    return null;
  });

  inFlightImageLoads.set(url, p);
  return p;
}

const WALL_PRELOAD_ORDER: Record<string, number> = {
  north: 0,
  west: 1,
  east: 2,
  south: 3,
};

/**
 * Immediately warms browser & WebGL image cache for all artworks in a room,
 * prioritizing the North wall facing the spawn camera first so visible works appear immediately.
 */
export function preloadArtworkImages(
  artworks?: Array<{ imageUrl?: string | null; wall?: string | null }> | null
): void {
  if (typeof window === 'undefined' || !Array.isArray(artworks) || artworks.length === 0) return;
  const ordered = artworks
    .map((art, idx) => ({
      url: art?.imageUrl,
      wall: String(art?.wall || 'north').toLowerCase(),
      idx,
    }))
    .filter((entry): entry is { url: string; wall: string; idx: number } => typeof entry.url === 'string' && entry.url.length > 0)
    .sort((a, b) => (WALL_PRELOAD_ORDER[a.wall] ?? 1) - (WALL_PRELOAD_ORDER[b.wall] ?? 1) || a.idx - b.idx);

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    const prio: ArtworkLoadPriority = item.wall === 'north' ? 'high' : item.wall === 'south' ? 'low' : 'auto';
    loadArtworkImageDeduped(item.url, prio);
  }
}
