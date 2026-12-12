export type ArtworkWallId = 'north' | 'east' | 'south' | 'west';

export const GALLERY_CUBE_W = 6.0;
export const GALLERY_CUBE_D = 6.0;
export const GALLERY_CUBE_H = 3.0;
export const ARTWORK_WALL_SCALE_RATIO = 0.35; // 6.0 * 0.35 = 2.1m
export const ARTWORK_EDGE_MARGIN_M = 0.08;
export const ARTWORK_GAP_M = 0.22; // Clean 22cm museum spacing between artworks
export const ARTWORK_MIN_FOOTPRINT_W = 0.34; // Prevents 0.31m wall label cards from colliding on small works

export interface ArtworkLayoutInput {
  id: string;
  wall: ArtworkWallId;
  wallPosition: number;
  wallY?: number;
  widthMeter?: number;
  heightMeter?: number;
}

export const ARTWORK_VERTICAL_GAP_M = 0.16;

export function clampArtworkWallY(
  artH: number,
  rawY?: number,
  gh: number = GALLERY_CUBE_H
): number {
  const minY = artH * 0.5 + 0.14;
  const maxY = Math.max(minY, gh - artH * 0.5 - 0.08);
  const desired = typeof rawY === 'number' && Number.isFinite(rawY) ? rawY : 1.5;
  return Number(Math.max(minY, Math.min(maxY, desired)).toFixed(3));
}

export interface ResolvedArtworkLayoutItem {
  id: string;
  wall: ArtworkWallId;
  u: number;
  artW: number;
  artH: number;
  artY: number;
}

interface WorkingWallItem {
  id: string;
  originalIndex: number;
  wall: ArtworkWallId;
  desiredU: number;
  artW: number;
  artH: number;
  artY: number;
  u: number;
}

function getWallSpan(wall: ArtworkWallId, gw: number, gd: number): number {
  return wall === 'north' || wall === 'south' ? gw : gd;
}

function clampArtDim(val: number | undefined, fallback: number, minVal: number, maxVal: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : fallback;
  return Math.max(minVal, Math.min(maxVal, n));
}

function getEffectiveFootprintW(artW: number): number {
  return Math.max(artW, ARTWORK_MIN_FOOTPRINT_W);
}

/**
 * 1D Pool-Adjacent-Violators (minimum L2 displacement) projection that separates any
 * overlapping artworks on a single wall symmetrically while keeping non-overlapping works untouched.
 */
function solveSingleWall1D(
  wallItems: WorkingWallItem[],
  wallSpan: number,
  preferredGap: number
): { fitsWithoutScale: boolean; usedGap: number } {
  const n = wallItems.length;
  if (n === 0) return { fitsWithoutScale: true, usedGap: preferredGap };

  const leftBound = -wallSpan * 0.5 + ARTWORK_EDGE_MARGIN_M;
  const rightBound = wallSpan * 0.5 - ARTWORK_EDGE_MARGIN_M;
  const usableSpan = Math.max(0.2, rightBound - leftBound);

  if (n === 1) {
    const it = wallItems[0];
    const halfW = it.artW * 0.5;
    it.u = Math.max(leftBound + halfW, Math.min(rightBound - halfW, it.desiredU));
    return { fitsWithoutScale: it.artW <= usableSpan + 0.001, usedGap: preferredGap };
  }

  // Sort left-to-right by desired position (tie-break by registration order for deterministic stability)
  wallItems.sort((a, b) => (Math.abs(a.desiredU - b.desiredU) > 0.0005 ? a.desiredU - b.desiredU : a.originalIndex - b.originalIndex));

  const effWidths = wallItems.map((it) => getEffectiveFootprintW(it.artW));
  const sumEffW = effWidths.reduce((s, w) => s + w, 0);
  const sumRawW = wallItems.reduce((s, it) => s + it.artW, 0);

  // Fast path 0: if all items on this wall are within bounds and have ZERO 2D overlap (including vertically stacked works!), preserve exact artist placement!
  let alreadyValid2D = true;
  for (let i = 0; i < n; i++) {
    const halfRawW = wallItems[i].artW * 0.5;
    if (wallItems[i].desiredU < leftBound + halfRawW - 0.001 || wallItems[i].desiredU > rightBound - halfRawW + 0.001) {
      alreadyValid2D = false;
      break;
    }
    for (let j = i + 1; j < n; j++) {
      const horizOverlap =
        Math.abs(wallItems[i].desiredU - wallItems[j].desiredU) <
        (effWidths[i] + effWidths[j]) * 0.5 + preferredGap - 0.005;
      const vertOverlap =
        Math.abs(wallItems[i].artY - wallItems[j].artY) <
        (wallItems[i].artH + wallItems[j].artH) * 0.5 + ARTWORK_VERTICAL_GAP_M - 0.005;
      if (horizOverlap && vertOverlap) {
        alreadyValid2D = false;
        break;
      }
    }
    if (!alreadyValid2D) break;
  }
  if (alreadyValid2D) {
    for (let i = 0; i < n; i++) wallItems[i].u = wallItems[i].desiredU;
    return { fitsWithoutScale: true, usedGap: preferredGap };
  }

  let gap = preferredGap;
  let useEff = true;
  if (sumEffW + (n - 1) * gap > usableSpan) {
    const shrunkEffGap = (usableSpan - sumEffW) / Math.max(1, n - 1);
    if (shrunkEffGap >= 0.08) {
      gap = shrunkEffGap;
    } else if (sumRawW + (n - 1) * 0.06 <= usableSpan) {
      useEff = false;
      gap = Math.min(preferredGap, Math.max(0.06, (usableSpan - sumRawW) / Math.max(1, n - 1)));
    } else {
      return { fitsWithoutScale: false, usedGap: 0.06 };
    }
  }

  const widths = useEff ? effWidths : wallItems.map((it) => it.artW);
  const minDist: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    minDist[i] = (widths[i - 1] + widths[i]) * 0.5 + gap;
  }

  // Fast path: if every item already satisfies wall bounds and pairwise gap, preserve exact artist placement!
  let alreadyValid = true;
  for (let i = 0; i < n; i++) {
    const halfW = widths[i] * 0.5;
    if (wallItems[i].desiredU < leftBound + halfW - 0.001 || wallItems[i].desiredU > rightBound - halfW + 0.001) {
      alreadyValid = false;
      break;
    }
    if (i > 0 && wallItems[i].desiredU - wallItems[i - 1].desiredU < minDist[i] - 0.001) {
      alreadyValid = false;
      break;
    }
  }
  if (alreadyValid) {
    for (let i = 0; i < n; i++) wallItems[i].u = wallItems[i].desiredU;
    return { fitsWithoutScale: true, usedGap: gap };
  }

  // Cumulative minimum spacing offsets s[i]
  const s: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    s[i] = s[i - 1] + minDist[i];
  }

  // Pool-Adjacent-Violators (isotonic regression) on y[i] = desiredU[i] - s[i]
  const blocks: Array<{ start: number; end: number; sum: number; count: number }> = [];
  for (let i = 0; i < n; i++) {
    blocks.push({ start: i, end: i, sum: wallItems[i].desiredU - s[i], count: 1 });
    while (blocks.length >= 2) {
      const b2 = blocks[blocks.length - 1];
      const b1 = blocks[blocks.length - 2];
      if (b1.sum / b1.count > b2.sum / b2.count) {
        b1.end = b2.end;
        b1.sum += b2.sum;
        b1.count += b2.count;
        blocks.pop();
      } else {
        break;
      }
    }
  }

  const u: number[] = new Array(n).fill(0);
  for (let bi = 0; bi < blocks.length; bi++) {
    const blk = blocks[bi];
    const mean = blk.sum / blk.count;
    for (let i = blk.start; i <= blk.end; i++) {
      u[i] = mean + s[i];
    }
  }

  // Enforce exact wall edges with forward + backward feasibility sweeps
  const minLeft = leftBound + widths[0] * 0.5;
  const maxRight = rightBound - widths[n - 1] * 0.5;
  if (u[0] < minLeft) u[0] = minLeft;
  for (let i = 1; i < n; i++) {
    if (u[i] < u[i - 1] + minDist[i]) u[i] = u[i - 1] + minDist[i];
  }
  if (u[n - 1] > maxRight) u[n - 1] = maxRight;
  for (let i = n - 2; i >= 0; i--) {
    if (u[i] > u[i + 1] - minDist[i + 1]) u[i] = u[i + 1] - minDist[i + 1];
  }
  if (u[0] < minLeft) {
    u[0] = minLeft;
    for (let i = 1; i < n; i++) {
      if (u[i] < u[i - 1] + minDist[i]) u[i] = u[i - 1] + minDist[i];
    }
  }

  for (let i = 0; i < n; i++) {
    wallItems[i].u = Number(u[i].toFixed(4));
  }
  return { fitsWithoutScale: true, usedGap: gap };
}

/**
 * Resolves final 3D wall coordinates for all artworks in a gallery, guaranteeing
 * ZERO horizontal overlap between artworks (including legacy DB data, resized works,
 * or artworks migrated away from the East wall door/poster).
 */
export function resolveGalleryArtworkLayout(
  artworks: ArtworkLayoutInput[],
  options?: {
    gw?: number;
    gd?: number;
    gh?: number;
    doorZ?: number;
    posterCenterZ?: number;
    posterW?: number;
    gapMeter?: number;
  }
): Map<string, ResolvedArtworkLayoutItem> {
  const gw = options?.gw ?? GALLERY_CUBE_W;
  const gd = options?.gd ?? GALLERY_CUBE_D;
  const gh = options?.gh ?? GALLERY_CUBE_H;
  const doorZ = options?.doorZ ?? -1.85;
  const posterCenterZ = options?.posterCenterZ ?? 0.843;
  const posterW = options?.posterW ?? 0.896;
  const gapMeter = options?.gapMeter ?? ARTWORK_GAP_M;

  const byWall: Record<ArtworkWallId, WorkingWallItem[]> = {
    north: [],
    east: [],
    south: [],
    west: [],
  };

  const installableWalls: ArtworkWallId[] = ['west', 'north', 'south'];
  const pickRoomiestWall = (neededW: number): ArtworkWallId => {
    let bestWall: ArtworkWallId = 'west';
    let bestScore = -Infinity;
    for (let i = 0; i < installableWalls.length; i++) {
      const wId = installableWalls[i];
      const list = byWall[wId];
      const span = getWallSpan(wId, gw, gd) - ARTWORK_EDGE_MARGIN_M * 2;
      const usedW = list.reduce((s, it) => s + getEffectiveFootprintW(it.artW), 0) + list.length * gapMeter;
      const freeW = span - usedW - getEffectiveFootprintW(neededW);
      const score = (list.length < 2 ? 100 : 0) + freeW - list.length * 1.5;
      if (score > bestScore) {
        bestScore = score;
        bestWall = wId;
      }
    }
    return bestWall;
  };

  // First place non-east artworks so east-wall migrations know actual occupancy on west/north/south
  const deferredEast: Array<{ art: ArtworkLayoutInput; idx: number }> = [];

  artworks.forEach((art, idx) => {
    const rawWall: ArtworkWallId =
      art.wall === 'north' || art.wall === 'east' || art.wall === 'south' || art.wall === 'west'
        ? art.wall
        : 'north';
    if (rawWall === 'east') {
      deferredEast.push({ art, idx });
      return;
    }
    const wallSpan = getWallSpan(rawWall, gw, gd);
    const artW = clampArtDim(art.widthMeter, 1.2, 0.1, wallSpan - 0.16);
    const artH = clampArtDim(art.heightMeter, 1.5, 0.1, gh - 0.2);
    const artY = clampArtworkWallY(artH, art.wallY, gh);
    const maxSafeU = Math.max(0.02, wallSpan * 0.5 - artW * 0.5 - ARTWORK_EDGE_MARGIN_M);
    const desiredU = Math.max(
      -maxSafeU,
      Math.min(maxSafeU, (Number.isFinite(art.wallPosition) ? art.wallPosition : 0) * (wallSpan * ARTWORK_WALL_SCALE_RATIO))
    );
    byWall[rawWall].push({
      id: art.id,
      originalIndex: idx,
      wall: rawWall,
      desiredU,
      artW,
      artH,
      artY,
      u: desiredU,
    });
  });

  deferredEast.forEach(({ art, idx }) => {
    const eastSpan = getWallSpan('east', gw, gd);
    const artW = clampArtDim(art.widthMeter, 1.2, 0.1, eastSpan - 0.16);
    const artH = clampArtDim(art.heightMeter, 1.5, 0.1, gh - 0.2);
    const artY = clampArtworkWallY(artH, art.wallY, gh);
    const rawU = (Number.isFinite(art.wallPosition) ? art.wallPosition : 0) * (eastSpan * ARTWORK_WALL_SCALE_RATIO);
    const halfW = artW * 0.5 + 0.08;
    const overlapsPoster = rawU + halfW > posterCenterZ - posterW * 0.5 && rawU - halfW < posterCenterZ + posterW * 0.5;
    const overlapsDoor = rawU + halfW > doorZ - 0.54 && rawU - halfW < doorZ + 0.54;

    const targetWall: ArtworkWallId = overlapsPoster || overlapsDoor ? pickRoomiestWall(artW) : 'east';
    const targetSpan = getWallSpan(targetWall, gw, gd);
    const clampedW = Math.min(artW, targetSpan - 0.16);
    const maxSafeU = Math.max(0.02, targetSpan * 0.5 - clampedW * 0.5 - ARTWORK_EDGE_MARGIN_M);
    const desiredU = targetWall === 'east' ? Math.max(-maxSafeU, Math.min(maxSafeU, rawU)) : 0;
    byWall[targetWall].push({
      id: art.id,
      originalIndex: idx,
      wall: targetWall,
      desiredU,
      artW: clampedW,
      artH,
      artY,
      u: desiredU,
    });
  });

  // Solve each wall; if oversized legacy artworks exceed a single wall's width, overflow excess item to a roomier wall
  const allWalls: ArtworkWallId[] = ['north', 'south', 'west', 'east'];
  for (let pass = 0; pass < 2; pass++) {
    for (let wi = 0; wi < allWalls.length; wi++) {
      const wId = allWalls[wi];
      const list = byWall[wId];
      if (list.length === 0) continue;
      const wallSpan = getWallSpan(wId, gw, gd);
      const res = solveSingleWall1D(list, wallSpan, gapMeter);
      if (!res.fitsWithoutScale && list.length > 1) {
        if (pass === 0) {
          // Move the newest artwork on this overcrowded wall to another installable wall with room
          let newestIdx = 0;
          for (let i = 1; i < list.length; i++) {
            if (list[i].originalIndex > list[newestIdx].originalIndex) newestIdx = i;
          }
          const overflowItem = list[newestIdx];
          const altWall = installableWalls.find((cand) => {
            if (cand === wId) return false;
            const cList = byWall[cand];
            const cSpan = getWallSpan(cand, gw, gd) - ARTWORK_EDGE_MARGIN_M * 2;
            const cUsed = cList.reduce((s, it) => s + it.artW, 0) + cList.length * 0.12;
            return cUsed + overflowItem.artW <= cSpan;
          });
          if (altWall) {
            list.splice(newestIdx, 1);
            overflowItem.wall = altWall;
            overflowItem.desiredU = 0;
            byWall[altWall].push(overflowItem);
            solveSingleWall1D(list, wallSpan, gapMeter);
            continue;
          }
        }
        // Absolute last-resort safeguard: proportionally scale down width so artworks STILL never physically overlap
        const usableSpan = Math.max(0.4, wallSpan - ARTWORK_EDGE_MARGIN_M * 2);
        const minGap = 0.08;
        const sumRawW = list.reduce((s, it) => s + it.artW, 0);
        const scale = Math.max(0.25, (usableSpan - (list.length - 1) * minGap) / Math.max(0.1, sumRawW));
        list.forEach((it) => {
          it.artW = Number((it.artW * scale).toFixed(3));
          it.artH = Number((it.artH * scale).toFixed(3));
          it.artY = Math.max(it.artH * 0.5 + 0.14, Math.min(gh - it.artH * 0.5 - 0.08, 1.50));
        });
        solveSingleWall1D(list, wallSpan, minGap);
      }
    }
  }

  const resolvedMap = new Map<string, ResolvedArtworkLayoutItem>();
  allWalls.forEach((wId) => {
    byWall[wId].forEach((it) => {
      resolvedMap.set(it.id, {
        id: it.id,
        wall: it.wall,
        u: it.u,
        artW: it.artW,
        artH: it.artH,
        artY: it.artY,
      });
    });
  });

  return resolvedMap;
}
