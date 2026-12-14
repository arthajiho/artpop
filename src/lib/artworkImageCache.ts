// Shared deduplicated LRU image cache & preloader for 3D cube artworks
// Enables WorldMap click/hover prefetching, instant gallery entry, and zero duplicate downloads.

const ARTWORK_IMAGE_LRU_LIMIT = 64;
const decodedImageCache = new Map<string, HTMLImageElement>();
const inFlightImageLoads = new Map<string, Promise<HTMLImageElement | null>>();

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
 * Loads & decodes an artwork image once with in-flight deduplication and CORS enabled for WebGL textures.
 */
export function loadArtworkImageDeduped(url: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || !url) return Promise.resolve(null);
  const cached = getCachedArtworkImage(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  const existing = inFlightImageLoads.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    try {
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
    } catch {}
    img.onload = () => {
      inFlightImageLoads.delete(url);
      if (img.naturalWidth > 0) {
        setCachedArtworkImage(url, img);
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      inFlightImageLoads.delete(url);
      resolve(null);
    };
    img.src = url;
  });

  inFlightImageLoads.set(url, p);
  return p;
}

/**
 * Immediately warms browser & WebGL image cache for all artworks in a room in parallel.
 */
export function preloadArtworkImages(artworks?: Array<{ imageUrl?: string | null }> | null): void {
  if (typeof window === 'undefined' || !Array.isArray(artworks) || artworks.length === 0) return;
  for (let i = 0; i < artworks.length; i++) {
    const url = artworks[i]?.imageUrl;
    if (typeof url === 'string' && url.length > 0) {
      loadArtworkImageDeduped(url);
    }
  }
}
