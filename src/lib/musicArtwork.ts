import * as THREE from 'three';

export type MusicPlatform = 'youtube' | 'soundcloud';

export interface ParsedMusicLink {
  ok: boolean;
  url: string;
  platform?: MusicPlatform;
  platformLabel?: string;
  embedUrl?: string;
  error?: string;
}

export function isMusicArtistField(field?: string | null): boolean {
  const f = String(field || '').trim();
  return f === '가수' || f === '랩퍼' || f === '래퍼';
}

export function isMusicArtworkItem(
  artwork?: { musicUrl?: string; isMusicArtwork?: boolean } | null,
  artist?: { artistField?: string } | null
): boolean {
  if (!artwork) return false;
  return Boolean(
    artwork.isMusicArtwork ||
      (artwork.musicUrl && artwork.musicUrl.trim().length > 0) ||
      isMusicArtistField(artist?.artistField)
  );
}

/**
 * Validates and normalizes YouTube & SoundCloud music links for Singer / Rapper artists.
 */
export function parseMusicLink(rawInput?: string | null): ParsedMusicLink {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return {
      ok: false,
      url: '',
      error: '유튜브(YouTube) 또는 사운드클라우드(SoundCloud) 음악 링크를 입력해주세요.',
    };
  }
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    return {
      ok: false,
      url: raw,
      error: '올바른 링크 주소 형식이 아닙니다. YouTube 또는 SoundCloud 주소를 입력해주세요.',
    };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      url: raw,
      error: 'http 또는 https 형식의 YouTube / SoundCloud 링크만 등록할 수 있습니다.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube (youtube.com, m.youtube.com, music.youtube.com, youtu.be)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/watch')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.slice('/shorts/'.length).split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.slice('/embed/'.length).split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.slice('/live/'.length).split('/')[0] || '';
    }
    const cleanId = /^[a-zA-Z0-9_-]{6,20}$/.test(videoId) ? videoId : '';
    return {
      ok: true,
      url: parsed.toString(),
      platform: 'youtube',
      platformLabel: 'YouTube',
      embedUrl: cleanId ? `https://www.youtube.com/embed/${cleanId}` : undefined,
    };
  }

  // SoundCloud (soundcloud.com, m.soundcloud.com, on.soundcloud.com)
  if (
    host === 'soundcloud.com' ||
    host === 'm.soundcloud.com' ||
    host === 'on.soundcloud.com'
  ) {
    return {
      ok: true,
      url: parsed.toString(),
      platform: 'soundcloud',
      platformLabel: 'SoundCloud',
    };
  }

  return {
    ok: false,
    url: raw,
    error: '유튜브(YouTube) 또는 사운드클라우드(SoundCloud) 링크만 등록할 수 있습니다.',
  };
}

/**
 * Draws a crisp procedural vinyl LP record onto a square HTMLCanvasElement.
 * - Without coverImg: realistic grooved black vinyl with warm gold/cream center label.
 * - With coverImg: artist's cover image cleanly embedded in the center picture-disc area of the LP.
 */
export function drawLpVinylCanvas(
  canvas: HTMLCanvasElement,
  coverImg?: HTMLImageElement | null,
  opts?: {
    title?: string;
    artistName?: string;
    platform?: MusicPlatform;
    transparentBackground?: boolean;
  }
): void {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const outerR = size * 0.485;

  ctx.clearRect(0, 0, size, size);
  if (!opts?.transparentBackground) {
    ctx.fillStyle = '#141210';
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle drop shadow under vinyl disc when opaque background
  if (!opts?.transparentBackground) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + size * 0.012, outerR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fill();
    ctx.restore();
  }

  // 1) Vinyl base disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.clip();

  const baseGrad = ctx.createRadialGradient(cx, cy, outerR * 0.12, cx, cy, outerR);
  baseGrad.addColorStop(0, '#222124');
  baseGrad.addColorStop(0.55, '#141416');
  baseGrad.addColorStop(0.92, '#0c0c0e');
  baseGrad.addColorStop(1, '#262529');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // 2) Anisotropic vinyl specular sheen wedges (signature LP light reflection)
  const drawSheenWedge = (startDeg: number, endDeg: number, alpha: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((startDeg * Math.PI) / 180);
    const spanRad = ((endDeg - startDeg) * Math.PI) / 180;
    const sheenGrad = ctx.createRadialGradient(0, 0, outerR * 0.34, 0, 0, outerR);
    sheenGrad.addColorStop(0, `rgba(255,255,255,${alpha * 0.35})`);
    sheenGrad.addColorStop(0.5, `rgba(255,250,242,${alpha})`);
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, outerR, 0, spanRad);
    ctx.closePath();
    ctx.fillStyle = sheenGrad;
    ctx.fill();
    ctx.restore();
  };
  drawSheenWedge(-52, -16, 0.16);
  drawSheenWedge(128, 164, 0.14);
  drawSheenWedge(-40, -28, 0.12);
  drawSheenWedge(140, 152, 0.10);

  // 3) Concentric vinyl micro-grooves
  const hasCover = Boolean(coverImg && coverImg.complete && coverImg.naturalWidth > 0);
  const labelR = hasCover ? outerR * 0.62 : outerR * 0.37;
  const grooveStart = labelR + outerR * 0.035;
  const grooveEnd = outerR * 0.965;
  const grooveCount = hasCover ? 34 : 58;
  for (let i = 0; i < grooveCount; i++) {
    const t = i / Math.max(1, grooveCount - 1);
    const r = grooveStart + t * (grooveEnd - grooveStart);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const isTrackBreak = i > 4 && i < grooveCount - 4 && i % 14 === 0;
    ctx.strokeStyle = isTrackBreak
      ? 'rgba(255,255,255,0.12)'
      : i % 2 === 0
      ? 'rgba(255,255,255,0.065)'
      : 'rgba(0,0,0,0.42)';
    ctx.lineWidth = isTrackBreak ? Math.max(1.4, size * 0.0024) : Math.max(0.8, size * 0.0014);
    ctx.stroke();
  }

  // Outer vinyl lip highlight
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - size * 0.006, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = Math.max(1.5, size * 0.005);
  ctx.stroke();

  // 4) Center artwork / label circle
  if (hasCover && coverImg) {
    // Picture-disc style: artist's uploaded artwork cleanly embedded inside the LP
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
    ctx.clip();

    const nw = coverImg.naturalWidth || 1;
    const nh = coverImg.naturalHeight || 1;
    const diam = labelR * 2;
    const scale = Math.max(diam / nw, diam / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    ctx.drawImage(coverImg, cx - dw * 0.5, cy - dh * 0.5, dw, dh);

    // Subtle vinyl pressing sheen over embedded artwork so it feels physically pressed into the LP
    const pressSheen = ctx.createLinearGradient(cx - labelR, cy - labelR, cx + labelR, cy + labelR);
    pressSheen.addColorStop(0, 'rgba(255,255,255,0.14)');
    pressSheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    pressSheen.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = pressSheen;
    ctx.fillRect(cx - labelR, cy - labelR, diam, diam);
    ctx.restore();

    // Crisp rim separating embedded cover & black grooved vinyl
    ctx.beginPath();
    ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(2, size * 0.005);
    ctx.stroke();
  } else {
    // Default vintage studio gold/amber LP center label
    const lblGrad = ctx.createRadialGradient(
      cx - labelR * 0.2,
      cy - labelR * 0.25,
      labelR * 0.08,
      cx,
      cy,
      labelR
    );
    if (opts?.platform === 'soundcloud') {
      lblGrad.addColorStop(0, '#ffd4ad');
      lblGrad.addColorStop(0.6, '#f97316');
      lblGrad.addColorStop(1, '#c2410c');
    } else if (opts?.platform === 'youtube') {
      lblGrad.addColorStop(0, '#fecaca');
      lblGrad.addColorStop(0.58, '#dc2626');
      lblGrad.addColorStop(1, '#991b1b');
    } else {
      lblGrad.addColorStop(0, '#fde6b8');
      lblGrad.addColorStop(0.62, '#d49449');
      lblGrad.addColorStop(1, '#925420');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
    ctx.fillStyle = lblGrad;
    ctx.fill();

    // Inner decorative ring
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.87, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,250,240,0.62)';
    ctx.lineWidth = Math.max(1.5, size * 0.003);
    ctx.stroke();

    // Label typography
    ctx.fillStyle = '#fffaf0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(size * 0.026)}px sans-serif`;
    ctx.fillText('ART POP LP', cx, cy - labelR * 0.46);

    const safeTitle = (opts?.title || '').trim();
    if (safeTitle) {
      ctx.font = `700 ${Math.round(size * 0.030)}px sans-serif`;
      ctx.fillText(safeTitle.slice(0, 14), cx, cy + labelR * 0.36);
    }
    const safeArtist = (opts?.artistName || '').trim();
    if (safeArtist) {
      ctx.fillStyle = 'rgba(255,250,240,0.88)';
      ctx.font = `600 ${Math.round(size * 0.022)}px sans-serif`;
      ctx.fillText(safeArtist.slice(0, 16), cx, cy + labelR * 0.58);
    } else {
      ctx.fillStyle = 'rgba(255,250,240,0.85)';
      ctx.font = `600 ${Math.round(size * 0.021)}px sans-serif`;
      ctx.fillText('33⅓ RPM • STEREO', cx, cy + labelR * 0.56);
    }
  }

  // 5) Center spindle ring & hole
  const ringR = outerR * 0.075;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.fillStyle = hasCover ? 'rgba(18,18,20,0.88)' : '#231f1c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = Math.max(1.5, size * 0.003);
  ctx.stroke();

  const holeR = outerR * 0.036;
  ctx.beginPath();
  ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
  ctx.fillStyle = '#f3efe8';
  ctx.fill();

  ctx.restore();
}

let cachedDefaultLpDataUrl: string | null = null;
export function getDefaultLpDataUrl(): string {
  if (cachedDefaultLpDataUrl) return cachedDefaultLpDataUrl;
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  drawLpVinylCanvas(cv, null, { transparentBackground: false });
  cachedDefaultLpDataUrl = cv.toDataURL('image/png');
  return cachedDefaultLpDataUrl;
}

const sharedLpTextureCache = new Map<string, THREE.CanvasTexture>();
const LP_TEX_CACHE_MAX = 48;

/**
 * Returns a session-cached circular LP vinyl texture (used on 3D CylinderGeometry LP face).
 */
export function getOrCreateSharedLpTexture(
  cacheKey: string,
  coverImg: HTMLImageElement | null,
  useSrgb: boolean,
  opts?: { title?: string; artistName?: string; platform?: MusicPlatform }
): THREE.CanvasTexture {
  const fullKey = `${useSrgb ? 'srgb' : 'lin'}:${cacheKey}`;
  const isEphemeral = cacheKey.includes('blob:');
  if (!isEphemeral) {
    const hit = sharedLpTextureCache.get(fullKey);
    if (hit) {
      sharedLpTextureCache.delete(fullKey);
      sharedLpTextureCache.set(fullKey, hit);
      return hit;
    }
  }

  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  drawLpVinylCanvas(cv, coverImg, {
    title: opts?.title,
    artistName: opts?.artistName,
    platform: opts?.platform,
    transparentBackground: false,
  });

  const tex = new THREE.CanvasTexture(cv);
  if (useSrgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (!isEphemeral) {
    tex.userData.shared = true;
    if (sharedLpTextureCache.size >= LP_TEX_CACHE_MAX) {
      const oldest = sharedLpTextureCache.keys().next().value;
      if (oldest) {
        const oldTex = sharedLpTextureCache.get(oldest);
        sharedLpTextureCache.delete(oldest);
        if (oldTex) {
          oldTex.userData.shared = false;
          oldTex.dispose();
        }
      }
    }
    sharedLpTextureCache.set(fullKey, tex);
  }
  return tex;
}
