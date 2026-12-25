'use client';

export const CAPTURE_CANVAS_EVENT = 'artpop-capture-canvas';

export interface ArtpopCaptureEventDetail {
  dataUrl?: string;
  label?: string;
}

export interface CapturedScreenResult {
  dataUrl: string;
  filename: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function buildCaptureFilename(prefix = 'ARTPOP'): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  return `${prefix}_${stamp}.png`;
}

export function requestArtpopScreenCapture(prefix = 'ARTPOP'): CapturedScreenResult | null {
  if (typeof window === 'undefined') return null;
  const detail: ArtpopCaptureEventDetail = {};
  try {
    window.dispatchEvent(new CustomEvent<ArtpopCaptureEventDetail>(CAPTURE_CANVAS_EVENT, { detail }));
  } catch {}

  let dataUrl = detail.dataUrl || '';
  if (!dataUrl) {
    // Fallback: grab the largest mounted canvas
    const canvases = Array.from(document.querySelectorAll('canvas'));
    let best: HTMLCanvasElement | null = null;
    let bestArea = 0;
    for (const c of canvases) {
      const area = c.clientWidth * c.clientHeight;
      if (area > bestArea) {
        bestArea = area;
        best = c;
      }
    }
    if (best) {
      try {
        dataUrl = best.toDataURL('image/png');
      } catch {}
    }
  }
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  return {
    dataUrl,
    filename: buildCaptureFilename(prefix),
  };
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bin = atob(parts[1]);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function triggerCapturedImageDownload(dataUrl: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const blob = dataUrlToBlob(dataUrl);
  if (blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareCapturedImage(dataUrl: string, filename: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return false;
  try {
    const file = new File([blob], filename, { type: 'image/png' });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({
      title: 'ART POP 캡쳐',
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}
