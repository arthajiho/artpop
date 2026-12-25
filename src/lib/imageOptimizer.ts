import imageCompression from 'browser-image-compression';

export const MAX_ARTWORK_FILE_BYTES = 10 * 1024 * 1024; // 10MB
export const MAX_ARTWORK_OPTIMIZED_MB = 0.35; // 350KB
export const MAX_ARTWORK_OPTIMIZED_BYTES = Math.round(MAX_ARTWORK_OPTIMIZED_MB * 1024 * 1024);
export const MAX_ARTWORK_LONGEST_EDGE_PX = 2048;
export const ARTWORK_WEBP_INITIAL_QUALITY = 0.82;

export const ALLOWED_ARTWORK_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_ARTWORK_EXT_REGEX = /\.(jpe?g|png|webp)$/i;

export const ARTWORK_UPLOAD_HELPER_TEXT =
  'JPG, PNG, WebP / 장당 최대 10MB 이하 (업로드 시 웹 최적화 자동 적용)';

export interface ArtworkValidationResult {
  ok: boolean;
  message?: string;
}

export interface OptimizedArtworkImageResult {
  file: File;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
}

export function validateArtworkImageFile(file: File): ArtworkValidationResult {
  const mime = (file.type || '').toLowerCase();
  // 브라우저가 MIME 타입을 제공하는 경우 허용 목록(JPG/PNG/WebP)과 정확히 일치해야 하며, MIME이 비어있을 때만 확장자 검사 허용
  const isAllowedType = mime
    ? ALLOWED_ARTWORK_MIME_TYPES.has(mime)
    : ALLOWED_ARTWORK_EXT_REGEX.test(file.name || '');

  if (!isAllowedType) {
    return {
      ok: false,
      message: 'JPG, PNG, WebP 형식의 이미지 파일만 업로드할 수 있습니다.',
    };
  }

  if (!file.size || file.size <= 0) {
    return {
      ok: false,
      message: '비어 있는 이미지 파일은 업로드할 수 없습니다.',
    };
  }

  if (file.size > MAX_ARTWORK_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      message: `파일 크기가 제한을 초과했습니다 (${sizeMb}MB). 장당 최대 10MB 이하의 JPG, PNG, WebP 파일만 업로드할 수 있습니다.`,
    };
  }

  return { ok: true };
}

function toWebpFileName(originalName: string): string {
  const trimmed = (originalName || 'artwork').trim();
  const base = trimmed.replace(/\.[^.]+$/, '') || 'artwork';
  return `${base}.webp`;
}

function inferAllowedMimeType(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_ARTWORK_MIME_TYPES.has(mime)) return mime;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function readImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new window.Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || 0, height: img.naturalHeight || 0 };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

function encodeCanvasToWebpBlob(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      resolve(null);
      return;
    }
    // PNG 투명 배경 유지를 위해 배경을 흰색으로 칠하지 않음
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob && blob.type === 'image/webp') {
          resolve(blob);
        } else {
          resolve(null);
        }
      },
      'image/webp',
      quality
    );
  });
}

async function ensureWebpWithinBudget(blob: Blob, webpFileName: string): Promise<File> {
  if (blob.type === 'image/webp' && blob.size <= MAX_ARTWORK_OPTIMIZED_BYTES) {
    return new File([blob], webpFileName, {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  }

  const tmpUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      el.src = tmpUrl;
    });

    const naturalW = img.naturalWidth || 1;
    const naturalH = img.naturalHeight || 1;
    // 원본이 2048px 이하이면 절대 확대하지 않고 유지
    let currentScale = Math.min(1, MAX_ARTWORK_LONGEST_EDGE_PX / Math.max(naturalW, naturalH));
    let targetW = Math.max(1, Math.round(naturalW * currentScale));
    let targetH = Math.max(1, Math.round(naturalH * currentScale));
    let quality = ARTWORK_WEBP_INITIAL_QUALITY;

    let bestBlob: Blob | null = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = await encodeCanvasToWebpBlob(img, targetW, targetH, quality);
      if (!candidate) break;
      if (!bestBlob || candidate.size < bestBlob.size) {
        bestBlob = candidate;
      }
      if (candidate.size <= MAX_ARTWORK_OPTIMIZED_BYTES) {
        return new File([candidate], webpFileName, {
          type: 'image/webp',
          lastModified: Date.now(),
        });
      }
      if (quality > 0.45) {
        quality = Number((quality - 0.08).toFixed(2));
      } else {
        // 가로·세로 동일 비율 축소로 파노라마/세로형 작품의 종횡비 왜곡 및 소형 이미지 확대 방지
        const minScale = Math.min(currentScale, 320 / Math.max(naturalW, naturalH));
        const nextScale = Math.max(minScale, currentScale * 0.88);
        if (nextScale >= currentScale - 0.001) break;
        currentScale = nextScale;
        targetW = Math.max(1, Math.round(naturalW * currentScale));
        targetH = Math.max(1, Math.round(naturalH * currentScale));
        quality = 0.72;
      }
    }

    if (bestBlob && bestBlob.type === 'image/webp') {
      return new File([bestBlob], webpFileName, {
        type: 'image/webp',
        lastModified: Date.now(),
      });
    }

    if (blob.type === 'image/webp') {
      return new File([blob], webpFileName, {
        type: 'image/webp',
        lastModified: Date.now(),
      });
    }

    throw new Error('현재 브라우저에서 WebP 이미지 변환을 지원하지 않습니다. 최신 브라우저로 다시 시도해주세요.');
  } finally {
    URL.revokeObjectURL(tmpUrl);
  }
}

/**
 * 업로드 직전 브라우저에서 browser-image-compression으로 작품 이미지를 초경량 고화질 WebP로 최적화합니다.
 * - 긴 변 최대 2,048px (원본이 작으면 확대하지 않고 유지)
 * - 확장자/MIME: WebP (image/webp), 초기 화질 0.82
 * - 최대 용량 상한선: 0.35MB (350KB 이하)
 * - 원본 비율 및 투명 배경 PNG 알파 채널 유지
 */
export async function optimizeArtworkImageToWebp(
  rawFile: File
): Promise<OptimizedArtworkImageResult> {
  const validation = validateArtworkImageFile(rawFile);
  if (!validation.ok) {
    throw new Error(validation.message || '허용되지 않는 이미지 파일입니다.');
  }

  const webpFileName = toWebpFileName(rawFile.name);
  const normalizedMime = inferAllowedMimeType(rawFile);
  const inputFile =
    rawFile.type &&
    rawFile.type.toLowerCase() !== 'image/jpg' &&
    ALLOWED_ARTWORK_MIME_TYPES.has(rawFile.type.toLowerCase())
      ? rawFile
      : new File([rawFile], rawFile.name || 'artwork', {
          type: normalizedMime,
          lastModified: rawFile.lastModified || Date.now(),
        });

  const compressionOptions = {
    maxSizeMB: MAX_ARTWORK_OPTIMIZED_MB,
    maxWidthOrHeight: MAX_ARTWORK_LONGEST_EDGE_PX,
    fileType: 'image/webp',
    initialQuality: ARTWORK_WEBP_INITIAL_QUALITY,
    maxIteration: 16,
    alwaysKeepResolution: false,
    preserveExif: false,
  };
  let compressedBlob: Blob;
  try {
    compressedBlob = await imageCompression(inputFile, {
      ...compressionOptions,
      useWebWorker: true,
    });
  } catch {
    // WebView/엄격 CSP 환경에서 Web Worker 생성 실패 시 메인 스레드 폴백
    compressedBlob = await imageCompression(inputFile, {
      ...compressionOptions,
      useWebWorker: false,
    });
  }

  const webpFile = await ensureWebpWithinBudget(compressedBlob, webpFileName);
  const dims = await readImageDimensions(webpFile);

  return {
    file: webpFile,
    originalBytes: rawFile.size,
    optimizedBytes: webpFile.size,
    width: dims.width,
    height: dims.height,
  };
}

export function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
