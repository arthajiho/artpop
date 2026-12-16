export type SeoulZoneId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface SeoulPlotEntry {
  code: string;
  uid: string;
  zone: SeoulZoneId;
  type:
    | 'landmark_palace'
    | 'landmark_namsan'
    | 'landmark_tower'
    | 'central_gallery'
    | 'shop'
    | 'gallery';
  v3Id: string;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  yawRad: number;
  w: number;
  d: number;
  active: boolean;
}

export interface SeoulPlotListData {
  version: string;
  total: number;
  byZone: Record<SeoulZoneId, number>;
  plots: SeoulPlotEntry[];
}

export const SEOUL_ZONE_META: Record<
  SeoulZoneId,
  {
    id: SeoulZoneId;
    label: string;
    shortLabel: string;
    fill: string;
    stroke: string;
    badgeBg: string;
    badgeText: string;
    count: number;
    range: string;
    svgD: string;
    zoomViewBox: string;
    labelPos: [number, number];
  }
> = {
  A: {
    id: 'A',
    label: 'A구역 · 북서',
    shortLabel: 'A · 북서',
    fill: '#d2b184',
    stroke: '#8a6b42',
    badgeBg: '#f6ebd9',
    badgeText: '#6f4e25',
    count: 118,
    range: 'A-001 ~ A-118',
    svgD: 'M0,0L44,0L45,11L48.4,16L47.2,22L48.6,28L49.8,35L50.2,41L49.5,47.6L45,47.5L30,42.5L15,37L0,31.5Z',
    zoomViewBox: '1 9 51 37',
    labelPos: [28, 25],
  },
  B: {
    id: 'B',
    label: 'B구역 · 북부·중앙',
    shortLabel: 'B · 북부·중앙',
    fill: '#98c672',
    stroke: '#517a34',
    badgeBg: '#e7f4dc',
    badgeText: '#35581e',
    count: 111,
    range: 'B-001 ~ B-111',
    svgD: 'M44,0L45,11L48.4,16L47.2,22L48.6,28L49.8,35L50.2,41L49.5,47.6L55,47.8L60.8,47.2L61.2,41L63.2,37L61.5,32L75.8,28L73.2,22.5L81,18.5L82.2,14L84.5,10L84.5,0Z',
    zoomViewBox: '42 0 43 43',
    labelPos: [62, 16],
  },
  C: {
    id: 'C',
    label: 'C구역 · 북동·동부',
    shortLabel: 'C · 북동·동부',
    fill: '#b9b6ca',
    stroke: '#676280',
    badgeBg: '#eeedf6',
    badgeText: '#47435e',
    count: 86,
    range: 'C-001 ~ C-086',
    svgD: 'M84.5,0L84.5,10L82.2,14L81,18.5L73.2,22.5L75.8,28L61.5,32L63.2,37L61.2,41L60.8,47.2L70,46.5L85,46L100,48.5L100,0Z',
    zoomViewBox: '58 10 42 39',
    labelPos: [82, 29],
  },
  D: {
    id: 'D',
    label: 'D구역 · 남서',
    shortLabel: 'D · 남서',
    fill: '#dcd37a',
    stroke: '#8a8235',
    badgeBg: '#f9f6d7',
    badgeText: '#625b19',
    count: 117,
    range: 'D-001 ~ D-117',
    svgD: 'M0,31.5L15,37L30,42.5L45,47.5L50.2,47.6L50.2,72L0,72Z',
    zoomViewBox: '0 32 54 40',
    labelPos: [26, 56],
  },
  E: {
    id: 'E',
    label: 'E구역 · 남동',
    shortLabel: 'E · 남동',
    fill: '#95cbbd',
    stroke: '#467d70',
    badgeBg: '#e1f4ef',
    badgeText: '#23594d',
    count: 89,
    range: 'E-001 ~ E-089',
    svgD: 'M50.2,47.6L55,47.8L70,46.5L85,46L100,48.5L100,72L50.2,72Z',
    zoomViewBox: '48 42 48 30',
    labelPos: [74, 59],
  },
};

/**
 * Normalizes any admin-entered plot code such as "A-001", "a-1", "A001", "a 12", or "SEOUL-A-001"
 * into canonical format "A-001". Returns undefined if empty or invalid.
 */
export function normalizeSeoulPlotCode(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = String(raw)
    .trim()
    .toUpperCase()
    .replace(/^SEOUL[-_\s]*/, '');
  const match = cleaned.match(/^([A-E])[-_\s]?(\d{1,3})$/);
  if (!match) return undefined;
  const num = Number(match[2]);
  if (!Number.isFinite(num) || num < 1 || num > 999) return undefined;
  return `${match[1]}-${String(num).padStart(3, '0')}`;
}

export function findNearestSeoulPlot(
  wx: number,
  wz: number,
  plots: SeoulPlotEntry[]
): SeoulPlotEntry | null {
  let best: SeoulPlotEntry | null = null;
  let bestD2 = Infinity;
  for (let i = 0; i < plots.length; i++) {
    const p = plots[i];
    const dx = p.x - wx;
    const dz = p.z - wz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  return best;
}

export function resolvePlotWalkableApproach(
  plot: SeoulPlotEntry,
  collision: SeoulTerrainCollisionEngine | null
): { x: number; z: number; angle: number } {
  const fx = Math.sin(plot.yawRad);
  const fz = Math.cos(plot.yawRad);
  const baseDist = Math.max(plot.w, plot.d) * 0.5 + 0.72;
  const candidates: Array<[number, number]> = [
    [plot.x + fx * baseDist, plot.z + fz * baseDist],
    [plot.x + fx * (baseDist + 0.45), plot.z + fz * (baseDist + 0.45)],
    [plot.x - fx * baseDist, plot.z - fz * baseDist],
    [plot.x + fz * baseDist, plot.z - fx * baseDist],
    [plot.x - fz * baseDist, plot.z + fx * baseDist],
  ];
  for (let i = 0; i < candidates.length; i++) {
    const [cx, cz] = candidates[i];
    if (!collision || collision.query(cx, cz, 0.16, 0).walkable) {
      return { x: cx, z: cz, angle: Math.atan2(plot.x - cx, plot.z - cz) };
    }
  }
  return { x: plot.x + fx * baseDist, z: plot.z + fz * baseDist, angle: Math.atan2(-fx, -fz) };
}

export interface SeoulPolygon2D {
  outer: [number, number][];
  holes?: [number, number][][];
}

export interface SeoulBridgeSpec {
  id: string;
  centre_xz: [number, number];
  axis_xz: [number, number];
  length: number;
  width: number;
  rise: number;
  end_height?: number;
  water_y?: number;
  position_xyz?: [number, number, number];
  yaw_y_rad?: number;
}

export interface SeoulCircleObstacle {
  id: string;
  kind: string;
  center_xz: [number, number];
  radius: number;
}

export interface SeoulBenchSeat {
  bench: string;
  position_xyz: [number, number, number];
  facing_xz: [number, number];
}

export interface SeoulBuildingSlot {
  id: string;
  type:
    | 'landmark_palace'
    | 'landmark_namsan'
    | 'landmark_tower'
    | 'central_gallery'
    | 'shop'
    | 'gallery';
  position_xz: [number, number];
  position_xyz: [number, number, number];
  size_units: number;
  yaw_y_deg_for_model_front_plus_z: number;
  yaw_y_rad_for_model_front_plus_z: number;
  front_vector_xz?: [number, number];
}

export interface SeoulCollisionData {
  world: SeoulPolygon2D[];
  water: SeoulPolygon2D[];
  walkable_land: SeoulPolygon2D[];
  path: SeoulPolygon2D[];
  bridges: SeoulBridgeSpec[];
  obstacles: SeoulCircleObstacle[];
  building_slots: Array<{
    id: string;
    position_xyz: [number, number, number];
    size_units: number;
    yaw_y_rad: number;
  }>;
  bench_seats?: SeoulBenchSeat[];
}

export interface OccupiedBuildingBox {
  id: string;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosYaw: number;
  sinYaw: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TerrainQueryResult {
  walkable: boolean;
  height: number;
  surface: 'bridge' | 'path' | 'grass' | 'water' | 'outside' | 'obstacle' | 'building';
}

export const SEOUL_WORLD_BOUNDS = {
  minX: -48.67,
  maxX: 40.7,
  minZ: -34.27,
  maxZ: 29.61,
} as const;

export const SEOUL_SPAWN_POS = {
  x: 0,
  z: 3.0,
  angle: Math.PI,
} as const;

/**
 * Crowded trees around B-109, the single front tree in front of Namsan Tower (TREE_003),
 * and trees obstructing the Lotte World Tower + Jamsil Stadium grass park (TREE_022, 023, 051, 060).
 */
export const THINNED_B109_TREE_IDS = new Set<string>([
  'TREE_063',
  'TREE_057',
  'TREE_004',
  'TREE_013',
  'TREE_016',
  'TREE_010',
  'TREE_002',
  'TREE_034',
  'TREE_021',
  'TREE_003',
  'TREE_022',
  'TREE_023',
  'TREE_051',
  'TREE_054',
  'TREE_060',
]);

/**
 * Streetlamps directly in front of B-109 (LAMP_124, LAMP_037) and Gyeongbokgung A-050 (LAMP_072, LAMP_074).
 */
export const REMOVED_B109_LAMP_IDS = new Set<string>([
  'LAMP_124',
  'LAMP_037',
  'LAMP_072',
  'LAMP_074',
]);

/**
 * Bushes obstructing the Lotte World Tower (E-022) & Jamsil Stadium (E-089) grass park.
 */
export const REMOVED_LANDMARK_PLANT_IDS = new Set<string>(['PLANT_032', 'PLANT_037']);

/**
 * Bench buried inside the enlarged 4x4 Gyeongbokgung (A-050) left wing.
 */
export const REMOVED_LANDMARK_BENCH_IDS = new Set<string>(['BENCH_026']);

/**
 * Tightens collision radii on trees, bushes, lamps, benches, and props so avatars can walk
 * comfortably close without hitting wide invisible boundaries while still preventing clipping.
 */
export function resolveSeoulObstacleRadius(ob: SeoulCircleObstacle): number {
  switch (ob.kind) {
    case 'Tree':
      return Math.min(ob.radius, 0.14);
    case 'Plant':
      return Math.min(ob.radius, 0.11);
    case 'Lamp':
      return Math.min(ob.radius, 0.06);
    case 'Bench':
      return Math.min(ob.radius, 0.22);
    case 'stone foundation':
      return Math.min(ob.radius, 0.11);
    case 'arch foundation':
      return Math.min(ob.radius, 0.15);
    case 'circle':
      return ob.id === 'FOUNTAIN' ? 1.38 : ob.radius * 0.75;
    default:
      return ob.radius * 0.65;
  }
}

function simplifyRoadRing(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length <= 2) return pts;
  let maxD = 0;
  let idx = 0;
  const [x1, y1] = pts[0];
  const [x2, y2] = pts[pts.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    let t = len2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    const left = simplifyRoadRing(pts.slice(0, idx + 1), eps);
    const right = simplifyRoadRing(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [pts[0], pts[pts.length - 1]];
}

export function buildSeoulMiniMapRoadsSvgD(paths?: SeoulPolygon2D[]): string {
  if (!paths || paths.length === 0) return '';
  const { minX, maxX, minZ, maxZ } = SEOUL_WORLD_BOUNDS;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const parts: string[] = [];
  const encodeRing = (ring: [number, number][], eps: number) => {
    if (!ring || ring.length < 3) return;
    const svgPts: [number, number][] = ring.map(([wx, wz]) => [
      ((wx - minX) / spanX) * 100,
      ((wz - minZ) / spanZ) * 72,
    ]);
    const simp = simplifyRoadRing(svgPts, eps);
    if (simp.length < 3) return;
    parts.push(
      'M' +
        simp
          .map(([x, y]) => `${x.toFixed(1).replace(/\.0$/, '')},${y.toFixed(1).replace(/\.0$/, '')}`)
          .join('L') +
        'Z'
    );
  };
  for (let i = 0; i < paths.length; i++) {
    const poly = paths[i];
    const outer = poly?.outer;
    if (!outer || outer.length < 3) continue;
    // Skip tiny triangulation slivers (<0.25 world sq-units) while keeping the full road network & its 47 meadow holes
    let area2 = 0;
    for (let a = 0, b = outer.length - 1; a < outer.length; b = a++) {
      area2 += (outer[b][0] + outer[a][0]) * (outer[b][1] - outer[a][1]);
    }
    if (Math.abs(area2) * 0.5 < 0.25) continue;
    encodeRing(outer, 0.22);
    const holes = poly.holes;
    if (holes && holes.length > 0) {
      for (let h = 0; h < holes.length; h++) {
        encodeRing(holes[h], 0.22);
      }
    }
  }
  return parts.join('');
}

export const SEOUL_MINIMAP_SVG = {
  viewBox: '0 0 100 72',
  worldD:
    'M43.2,4.1L44.7,4.1L44.7,7.8L45.7,8.9L45.7,10.6L46.7,11.8L48.1,12.4L48.2,13.9L49.6,14.6L50.9,13.5L52.1,12.5L51.8,10.8L53,9.7L52.5,8L52.9,6.4L53.8,5.1L55.2,5.1L56.7,4.4L58.6,5.2L60.2,4.8L60.4,3.1L61.5,2.1L62.2,0.5L63.7,0L65.3,0.6L66.7,0.6L68.1,1.7L69.5,2.5L71.1,1.6L73.1,1.3L74.1,0.3L75.6,0.2L76.6,1.2L78,1.9L77.9,3.5L79,4.7L80.5,5.1L80.9,6.6L79.6,7.9L79.9,9.3L79.5,10.8L80.8,11.5L81.3,13L83,12.5L83,11L83.8,9.8L84,5.6L85.5,5.6L85.5,9.7L86.4,10.9L86.5,12.3L88.5,12.1L89.6,13.3L89.9,15.2L89.5,16.8L88.5,17.9L88.3,19.8L89.4,21.1L90.6,22.2L89.3,24.5L88.3,25.6L86.7,25.6L86.2,27.2L85,28.2L83.1,29.3L82.7,30.7L81.8,31.9L83.1,32.6L85,31.2L86.4,30.7L87.7,29.5L89.2,29.5L90.4,30.3L90.4,32L92.1,33.1L92.8,34.5L94.2,35L95.6,34.7L97.3,35.1L98.5,36.4L100,37.1L99.9,38.6L90.1,38.1L95.6,38.7L98.6,38.8L98.5,40.7L96.9,41.3L96.6,43.1L94.7,43.9L93.2,45.5L92.7,46.9L93.8,47.9L93.5,49.5L92.1,50.3L92.7,51.8L92.1,53.3L91.1,54.6L90,55.6L89,56.6L89.9,57.8L88.9,59.3L88,60.4L86.4,59.8L85,60.3L85,61.7L83,62L81.6,62.4L81,64.7L80.1,63.6L79.9,70.7L78.5,70.7L78.2,63.2L77.6,64.7L76.3,65.6L74.5,65.3L72.8,66L71.6,67L70.1,66.7L68.6,67.9L66.8,68.3L65.5,67.5L63.5,67.6L61.9,68.9L60.3,68.6L59.2,67.4L57.8,67.6L56.1,66.5L54.7,66.1L53.5,67L52.1,66.7L51,64.9L50.8,72L49.3,72L49.5,64.5L49.2,65.9L48,65L48.3,63.5L46.9,63.1L45.3,62.3L43.7,62.9L42.1,62.5L41.4,63.8L40.2,64.9L38.1,64L36.6,63.9L35.1,64.8L35.1,66.4L33.7,67.6L32.2,67.9L30.2,66.7L28,67.4L26.8,68.5L26.4,70.3L25.2,71.4L23.6,70.7L23.4,69.2L22,69.4L20.1,69.1L20,67.2L20.8,65.9L19.8,64.5L18.3,64L17.2,63.1L17.1,70.4L15.6,70.4L15.6,62.9L14.6,64.2L14.4,62.8L12.9,63.6L11.4,63.6L10.4,62.6L11,61.3L12.2,59.9L12.5,58L11.1,58.1L9.8,57L7.8,57.5L6.2,57.3L5.4,55.4L6.9,53.4L8,52.5L8.1,51L7.5,49.6L7.8,48L6.1,48.7L3.1,48.9L3,47.4L4.7,47.3L2.7,47.3L6.5,47L2.6,47.3L1.1,45.8L0.7,44.4L1.9,43.3L1.8,41.8L0.9,40.2L2.6,39.1L3.2,37.8L4.5,36.7L3.7,35.3L1.7,34.2L1.6,32.8L0.4,31.7L0.2,30.3L1.1,28.8L3.1,27.4L3.1,25.6L4,24.1L4.8,22.9L6.2,23L7.2,21.9L6.9,20.4L7.8,18.9L9.1,17.9L10.5,18.2L12,18L13.1,19.4L13.5,20.8L14.5,21.8L14.7,20.4L15.6,14.4L17.1,14.4L17.1,19.5L18.1,20.6L18.1,22.3L18.6,23.8L20.3,23.5L21.7,22.7L21.6,21.2L22.9,20.1L24.5,20.9L25.4,22.2L26.5,21L28,20.1L27.5,18.6L28,16.6L27.4,14.9L28.6,13.8L30.1,13.9L31.7,14.4L32.5,12.9L33.4,11.8L34.7,10.9L37,12.4L38.5,12.7L40.1,11.6L40.2,10L42.1,9.1L43.2,7.7L43.2,4.1Z',
  waterD:
    'M88.7,48.6L87.4,48.8L86.3,47.9L84.8,47.6L83.4,47.3L81.7,47L79.3,47L77.9,47.1L75.4,47.5L74.1,47.7L72.3,48.2L70.8,48.3L69.3,48.4L67.8,48.2L66.1,48L63.7,48L62.3,47.9L60.9,48.2L59.4,48.5L58.1,48.8L56.1,49.1L54.9,49.3L53.5,49.7L51.7,50L48.9,50L47.5,49.9L46.3,50.3L44.8,49.2L43.1,49.1L41.9,48.8L40.6,48.4L39.2,47.9L37.4,47.2L35.9,46.5L34.5,45.8L33,45.6L31.6,44.7L30.2,44.2L28.8,43.7L27.6,43.4L26.4,43.1L25.1,42.8L23.8,42.9L22.6,41.9L21.2,41.6L19.9,41.2L18.7,40.8L17.5,40.4L15.5,39.5L12.6,38.1L11,37.8L9.7,36.6L8.3,35.9L6.1,34.9L4.8,34.3L3.3,33.6L2,33.1L0.6,31.8L0.2,30.5L1,29.6L2.5,29.2L3.6,29.7L4.9,30.2L6.2,30.7L7.6,31.3L8.9,31.9L10.4,32.6L11.7,32.6L13.1,33.9L14.3,34.4L15.6,35L17.4,35.8L18.8,36.3L20,36.7L21.2,37.1L22.7,37.6L24.2,37.4L25.7,38.5L26.9,38.9L28.2,39.3L29.4,39.7L30.6,40.1L31.8,40.4L33.1,40.5L34.5,41.6L35.7,42L36.8,42.5L37.9,43L39.2,43.5L40.4,44L41.6,44.3L42.9,44.7L44.1,45.1L45.3,45.2L46.6,44.8L47.8,45.7L49.3,45.9L50.9,46.1L53.3,46.1L54.5,45.7L56.3,45.8L57.6,45.6L59.2,45.5L60.4,45.2L61.6,45L63.8,44.9L65.1,44.7L69.5,44.6L70.7,44.6L72,44.4L73.6,43.9L75.1,43.9L76.4,43.7L78.1,43.5L82,43.4L83.3,43.5L84.6,43.7L85.9,44L87.7,43.9L89.2,45.1L90.5,45.5L91.7,46L92.7,46.8L93.6,47.7L93.8,49.2L92.6,49.8L90.9,49.5L89.6,49Z',
  bridges: [
    { id: 'BRIDGE_01', x1: 12.8, y1: 33.1, x2: 10.0, y2: 37.4 },
    { id: 'BRIDGE_02', x1: 25.3, y1: 37.8, x2: 22.9, y2: 42.6 },
    { id: 'BRIDGE_03', x1: 34.2, y1: 40.8, x2: 31.9, y2: 45.3 },
    { id: 'BRIDGE_07', x1: 47.3, y1: 45.0, x2: 45.2, y2: 50.0 },
    { id: 'BRIDGE_08', x1: 55.4, y1: 45.3, x2: 57.0, y2: 49.5 },
    { id: 'BRIDGE_06', x1: 62.7, y1: 44.3, x2: 64.7, y2: 48.4 },
    { id: 'BRIDGE_04', x1: 74.1, y1: 43.5, x2: 76.3, y2: 47.8 },
    { id: 'BRIDGE_05', x1: 88.9, y1: 44.3, x2: 86.7, y2: 48.6 },
  ],
  plaza: [54.5, 38.6] as [number, number],
} as const;

export function worldToSeoulMiniMapPct(wx: number, wz: number): { xPct: number; zPct: number } {
  const { minX, maxX, minZ, maxZ } = SEOUL_WORLD_BOUNDS;
  const xPct = Math.max(2, Math.min(98, ((wx - minX) / (maxX - minX)) * 100));
  const zPct = Math.max(2, Math.min(98, ((wz - minZ) / (maxZ - minZ)) * 100));
  return { xPct, zPct };
}

interface IndexedPolygon {
  outer: [number, number][];
  holes: [number, number][][];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Z-row bucketed edge segments [x0, z0, x1, z1, ...] for O(1) point-in-polygon queries (>99% fewer edge tests) */
  zBuckets: Float32Array[] | null;
  zBucketCount: number;
  zInvStep: number;
}

function buildPolygonZBuckets(
  outer: [number, number][],
  holes: [number, number][][],
  minZ: number,
  maxZ: number
): { zBuckets: Float32Array[]; zBucketCount: number; zInvStep: number } | null {
  let totalEdges = outer.length;
  for (let h = 0; h < holes.length; h++) totalEdges += holes[h].length;
  if (totalEdges < 24 || maxZ <= minZ + 1e-6) return null;

  const bucketCount = Math.min(256, Math.max(16, Math.ceil(totalEdges / 12)));
  const zInvStep = bucketCount / (maxZ - minZ);
  const lists: number[][] = Array.from({ length: bucketCount }, () => []);

  const addRing = (ring: [number, number][]) => {
    const n = ring.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[i][0];
      const zi = ring[i][1];
      const xj = ring[j][0];
      const zj = ring[j][1];
      if (zi === zj) continue;
      const eMinZ = zi < zj ? zi : zj;
      const eMaxZ = zi > zj ? zi : zj;
      const b0 = Math.max(0, Math.min(bucketCount - 1, Math.floor((eMinZ - minZ) * zInvStep)));
      const b1 = Math.max(0, Math.min(bucketCount - 1, Math.floor((eMaxZ - minZ) * zInvStep)));
      for (let b = b0; b <= b1; b++) {
        lists[b].push(xi, zi, xj, zj);
      }
    }
  };

  addRing(outer);
  for (let h = 0; h < holes.length; h++) addRing(holes[h]);

  return { zBuckets: lists.map((arr) => new Float32Array(arr)), zBucketCount: bucketCount, zInvStep };
}

function indexPolygon(poly: SeoulPolygon2D): IndexedPolygon {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const outer = poly.outer || [];
  for (let i = 0; i < outer.length; i++) {
    const x = outer[i][0];
    const z = outer[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const holes = poly.holes || [];
  const bucketed = buildPolygonZBuckets(outer, holes, minZ, maxZ);
  return {
    outer,
    holes,
    minX,
    maxX,
    minZ,
    maxZ,
    zBuckets: bucketed ? bucketed.zBuckets : null,
    zBucketCount: bucketed ? bucketed.zBucketCount : 0,
    zInvStep: bucketed ? bucketed.zInvStep : 0,
  };
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInIndexedPoly(x: number, z: number, poly: IndexedPolygon): boolean {
  if (x < poly.minX || x > poly.maxX || z < poly.minZ || z > poly.maxZ) return false;
  if (poly.zBuckets) {
    const bIdx = Math.max(0, Math.min(poly.zBucketCount - 1, Math.floor((z - poly.minZ) * poly.zInvStep)));
    const edges = poly.zBuckets[bIdx];
    let inside = false;
    for (let i = 0; i < edges.length; i += 4) {
      const xi = edges[i];
      const zi = edges[i + 1];
      const xj = edges[i + 2];
      const zj = edges[i + 3];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }
  if (!pointInRing(x, z, poly.outer)) return false;
  for (let h = 0; h < poly.holes.length; h++) {
    if (pointInRing(x, z, poly.holes[h])) return false;
  }
  return true;
}

function pointInAnyPoly(x: number, z: number, list: IndexedPolygon[]): boolean {
  for (let i = 0; i < list.length; i++) {
    if (pointInIndexedPoly(x, z, list[i])) return true;
  }
  return false;
}

export interface SeoulTerrainCollisionEngine {
  query: (x: number, z: number, avatarRadius?: number, curJumpY?: number) => TerrainQueryResult;
  isPositionBlocked: (
    nx: number,
    nz: number,
    curX: number,
    curZ: number,
    curJumpY: number,
    avatarRadius?: number
  ) => boolean;
  getGroundHeight: (x: number, z: number) => number;
  getBenchSupportHeight: (x: number, z: number, curJumpY: number) => number;
  setOccupiedBuildings: (slots: Array<{ id: string; x: number; z: number; size: number; yaw: number }>) => void;
  clampWalkableSpawn: (x: number, z: number) => { x: number; z: number };
  minimapRoadsD: string;
}

export function createSeoulTerrainCollision(data: SeoulCollisionData): SeoulTerrainCollisionEngine {
  const worldPolys = (data.world || []).map(indexPolygon);
  const waterPolys = (data.water || []).map(indexPolygon);
  const pathPolys = (data.path || []).map(indexPolygon);
  const minimapRoadsD = buildSeoulMiniMapRoadsSvgD(data.path || []);
  const bridges = data.bridges || [];

  // Spatial hash grid for circular obstacles, benches, bench seats, and occupied buildings (zero per-call array/object allocations)
  const GRID_COLS = 24;
  const GRID_ROWS = 20;
  const G_MIN_X = -52;
  const G_MAX_X = 46;
  const G_MIN_Z = -38;
  const G_MAX_Z = 34;
  const INV_G_SPAN_X = GRID_COLS / (G_MAX_X - G_MIN_X);
  const INV_G_SPAN_Z = GRID_ROWS / (G_MAX_Z - G_MIN_Z);

  const getCellX = (wx: number): number =>
    Math.min(GRID_COLS - 1, Math.max(0, Math.floor((wx - G_MIN_X) * INV_G_SPAN_X)));
  const getCellZ = (wz: number): number =>
    Math.min(GRID_ROWS - 1, Math.max(0, Math.floor((wz - G_MIN_Z) * INV_G_SPAN_Z)));
  const getCellIdx = (wx: number, wz: number): number => getCellZ(wz) * GRID_COLS + getCellX(wx);

  const staticObsGrid: SeoulCircleObstacle[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
  const benchObsGrid: SeoulCircleObstacle[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
  const benchSeatGrid: SeoulBenchSeat[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
  const buildingGrid: OccupiedBuildingBox[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);

  const rawObstacles = data.obstacles || [];
  for (let i = 0; i < rawObstacles.length; i++) {
    const rawOb = rawObstacles[i];
    if (rawOb.kind === 'Tree' && THINNED_B109_TREE_IDS.has(rawOb.id)) {
      continue;
    }
    if (rawOb.kind === 'Lamp' && REMOVED_B109_LAMP_IDS.has(rawOb.id)) {
      continue;
    }
    if (rawOb.kind === 'Plant' && REMOVED_LANDMARK_PLANT_IDS.has(rawOb.id)) {
      continue;
    }
    if (rawOb.kind === 'Bench' && REMOVED_LANDMARK_BENCH_IDS.has(rawOb.id)) {
      continue;
    }
    const ob: SeoulCircleObstacle = {
      ...rawOb,
      radius: resolveSeoulObstacleRadius(rawOb),
    };
    const cx = ob.center_xz[0];
    const cz = ob.center_xz[1];
    const r = ob.radius + 0.25;
    const x0 = getCellX(cx - r);
    const z0 = getCellZ(cz - r);
    const x1 = getCellX(cx + r);
    const z1 = getCellZ(cz + r);
    const targetGrid = ob.kind === 'Bench' ? benchObsGrid : staticObsGrid;
    for (let gz = z0; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        targetGrid[gz * GRID_COLS + gx].push(ob);
      }
    }
  }

  const rawBenchSeats = data.bench_seats || [];
  for (let i = 0; i < rawBenchSeats.length; i++) {
    const bs = rawBenchSeats[i];
    if (REMOVED_LANDMARK_BENCH_IDS.has(bs.bench)) continue;
    const sx = bs.position_xyz[0];
    const sz = bs.position_xyz[2];
    const r = 0.5;
    const x0 = getCellX(sx - r);
    const z0 = getCellZ(sz - r);
    const x1 = getCellX(sx + r);
    const z1 = getCellZ(sz + r);
    for (let gz = z0; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        benchSeatGrid[gz * GRID_COLS + gx].push(bs);
      }
    }
  }

  const setOccupiedBuildings = (
    slots: Array<{ id: string; x: number; z: number; size: number; yaw: number }>
  ) => {
    for (let i = 0; i < buildingGrid.length; i++) buildingGrid[i].length = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const half = s.size * 0.43;
      const cosYaw = Math.cos(s.yaw);
      const sinYaw = Math.sin(s.yaw);
      const extent = (Math.abs(cosYaw) + Math.abs(sinYaw)) * half + 0.25;
      const box: OccupiedBuildingBox = {
        id: s.id,
        cx: s.x,
        cz: s.z,
        halfW: half,
        halfD: half,
        cosYaw,
        sinYaw,
        minX: s.x - extent,
        maxX: s.x + extent,
        minZ: s.z - extent,
        maxZ: s.z + extent,
      };
      const x0 = getCellX(box.minX);
      const z0 = getCellZ(box.minZ);
      const x1 = getCellX(box.maxX);
      const z1 = getCellZ(box.maxZ);
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          buildingGrid[gz * GRID_COLS + gx].push(box);
        }
      }
    }
  };

  // Reusable bridge query scratch object (zero heap allocation per call)
  const bridgeScratch = { onBridge: false, height: 0 };
  const evaluateBridge = (x: number, z: number, lateralMargin: number): { onBridge: boolean; height: number } => {
    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      const dx = x - b.centre_xz[0];
      const dz = z - b.centre_xz[1];
      const ax = b.axis_xz[0];
      const az = b.axis_xz[1];
      const t = dx * ax + dz * az;
      const halfL = b.length * 0.5;
      if (Math.abs(t) > halfL + 0.18) continue;
      const s = -dx * az + dz * ax;
      const halfW = Math.max(0.28, b.width * 0.5 - lateralMargin);
      if (Math.abs(s) <= halfW) {
        const clampedT = Math.max(-halfL, Math.min(halfL, t));
        const cosVal = Math.cos((Math.PI * clampedT) / b.length);
        const endH = b.end_height ?? -0.008;
        bridgeScratch.onBridge = true;
        bridgeScratch.height = endH + b.rise * cosVal * cosVal;
        return bridgeScratch;
      }
    }
    bridgeScratch.onBridge = false;
    bridgeScratch.height = 0;
    return bridgeScratch;
  };

  const isInsideBuildingOBB = (x: number, z: number, b: OccupiedBuildingBox, pad: number): boolean => {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    const dx = x - b.cx;
    const dz = z - b.cz;
    // Rotate world delta into building local frame (rotation.y = yaw -> inverse rotation -yaw)
    const lx = dx * b.cosYaw - dz * b.sinYaw;
    const lz = dx * b.sinYaw + dz * b.cosYaw;
    return Math.abs(lx) <= b.halfW + pad && Math.abs(lz) <= b.halfD + pad;
  };

  const getGroundHeight = (x: number, z: number): number => {
    const br = evaluateBridge(x, z, 0.04);
    if (br.onBridge) return br.height;
    if (pointInAnyPoly(x, z, pathPolys)) return -0.008;
    return 0.0;
  };

  const getBenchSupportHeight = (x: number, z: number, curJumpY: number): number => {
    if (curJumpY < 0.16) return 0;
    const cellIdx = getCellIdx(x, z);
    const cellSeats = benchSeatGrid[cellIdx];
    for (let i = 0; i < cellSeats.length; i++) {
      const bs = cellSeats[i];
      const dx = x - bs.position_xyz[0];
      const dz = z - bs.position_xyz[2];
      if (dx * dx + dz * dz <= 0.42 * 0.42) {
        return bs.position_xyz[1] || 0.25;
      }
    }
    const cellBenches = benchObsGrid[cellIdx];
    for (let i = 0; i < cellBenches.length; i++) {
      const bo = cellBenches[i];
      const lim = bo.radius + 0.12;
      const dx = x - bo.center_xz[0];
      const dz = z - bo.center_xz[1];
      if (dx * dx + dz * dz <= lim * lim) {
        return 0.25;
      }
    }
    return 0;
  };

  const query = (x: number, z: number, avatarRadius = 0.14, curJumpY = 0): TerrainQueryResult => {
    // 1. Bridges checked BEFORE water (per ARTPOP_Integration.md)
    const br = evaluateBridge(x, z, Math.min(avatarRadius, 0.14));
    if (br.onBridge) {
      return { walkable: true, height: br.height, surface: 'bridge' };
    }

    // 2. World outer boundary
    if (!pointInAnyPoly(x, z, worldPolys)) {
      return { walkable: false, height: 0, surface: 'outside' };
    }

    // 3. Han River water check (also pad by avatarRadius so player stops neatly at the stone bank)
    if (
      pointInAnyPoly(x, z, waterPolys) ||
      pointInAnyPoly(x + avatarRadius, z, waterPolys) ||
      pointInAnyPoly(x - avatarRadius, z, waterPolys) ||
      pointInAnyPoly(x, z + avatarRadius, waterPolys) ||
      pointInAnyPoly(x, z - avatarRadius, waterPolys)
    ) {
      return { walkable: false, height: -0.23, surface: 'water' };
    }

    // 4. Static circular obstacles (Trees, Lamps, Plants, Fountain, Piers, Gate Posts)
    const cellIdx = getCellIdx(x, z);
    const cellObs = staticObsGrid[cellIdx];
    for (let i = 0; i < cellObs.length; i++) {
      const ob = cellObs[i];
      const minDist = ob.radius + avatarRadius;
      const dx = x - ob.center_xz[0];
      const dz = z - ob.center_xz[1];
      if (dx * dx + dz * dz < minDist * minDist) {
        return { walkable: false, height: 0, surface: 'obstacle' };
      }
    }

    // 5. Benches (walk-blocked on ground, jump-on allowed when curJumpY >= 0.20)
    if (curJumpY < 0.20) {
      const cellBenches = benchObsGrid[cellIdx];
      for (let i = 0; i < cellBenches.length; i++) {
        const bo = cellBenches[i];
        const minDist = bo.radius + avatarRadius * 0.8;
        const dx = x - bo.center_xz[0];
        const dz = z - bo.center_xz[1];
        if (dx * dx + dz * dz < minDist * minDist) {
          return { walkable: false, height: 0, surface: 'obstacle' };
        }
      }
    }

    // 6. Active occupied buildings (unoccupied slots remain freely walkable grass)
    const cellBld = buildingGrid[cellIdx];
    for (let i = 0; i < cellBld.length; i++) {
      if (isInsideBuildingOBB(x, z, cellBld[i], avatarRadius)) {
        return { walkable: false, height: 0, surface: 'building' };
      }
    }

    const onPath = pointInAnyPoly(x, z, pathPolys);
    return {
      walkable: true,
      height: onPath ? -0.008 : 0.0,
      surface: onPath ? 'path' : 'grass',
    };
  };

  const isPositionBlocked = (
    nx: number,
    nz: number,
    curX: number,
    curZ: number,
    curJumpY: number,
    avatarRadius = 0.11
  ): boolean => {
    const cellIdx = getCellIdx(nx, nz);
    // Bridges ALWAYS passable inside their railings
    const brNew = evaluateBridge(nx, nz, Math.min(avatarRadius, 0.14));
    if (brNew.onBridge) {
      // Still block against bridge stone foundation piers (radius 0.155)
      const cellObs = staticObsGrid[cellIdx];
      for (let i = 0; i < cellObs.length; i++) {
        const ob = cellObs[i];
        const minDist = ob.radius + avatarRadius;
        const minDistSq = minDist * minDist;
        const dxNew = nx - ob.center_xz[0];
        const dzNew = nz - ob.center_xz[1];
        const dNewSq = dxNew * dxNew + dzNew * dzNew;
        if (dNewSq < minDistSq) {
          const dxCur = curX - ob.center_xz[0];
          const dzCur = curZ - ob.center_xz[1];
          const dCurSq = dxCur * dxCur + dzCur * dzCur;
          if (dCurSq >= minDistSq || dNewSq < dCurSq) return true;
        }
      }
      return false;
    }

    // World outer boundary check
    if (!pointInAnyPoly(nx, nz, worldPolys)) {
      if (pointInAnyPoly(curX, curZ, worldPolys)) return true;
      // Allow moving back toward map center if somehow outside
      if (nx * nx + nz * nz >= curX * curX + curZ * curZ) return true;
    }

    // Han River water check
    const newInWater =
      pointInAnyPoly(nx, nz, waterPolys) ||
      pointInAnyPoly(nx + avatarRadius, nz, waterPolys) ||
      pointInAnyPoly(nx - avatarRadius, nz, waterPolys) ||
      pointInAnyPoly(nx, nz + avatarRadius, waterPolys) ||
      pointInAnyPoly(nx, nz - avatarRadius, waterPolys);
    if (newInWater) return true;

    // Circular obstacles with escape-if-already-overlapping
    const cellObs = staticObsGrid[cellIdx];
    for (let i = 0; i < cellObs.length; i++) {
      const ob = cellObs[i];
      const minDist = ob.radius + avatarRadius;
      const minDistSq = minDist * minDist;
      const dxNew = nx - ob.center_xz[0];
      const dzNew = nz - ob.center_xz[1];
      const dNewSq = dxNew * dxNew + dzNew * dzNew;
      if (dNewSq < minDistSq) {
        const dxCur = curX - ob.center_xz[0];
        const dzCur = curZ - ob.center_xz[1];
        const dCurSq = dxCur * dxCur + dzCur * dzCur;
        if (dCurSq >= minDistSq || dNewSq < dCurSq) return true;
      }
    }

    // Benches (allow jumping on top)
    if (curJumpY < 0.20) {
      const cellBenches = benchObsGrid[cellIdx];
      for (let i = 0; i < cellBenches.length; i++) {
        const bo = cellBenches[i];
        const minDist = bo.radius + avatarRadius * 0.8;
        const minDistSq = minDist * minDist;
        const dxNew = nx - bo.center_xz[0];
        const dzNew = nz - bo.center_xz[1];
        const dNewSq = dxNew * dxNew + dzNew * dzNew;
        if (dNewSq < minDistSq) {
          const dxCur = curX - bo.center_xz[0];
          const dzCur = curZ - bo.center_xz[1];
          const dCurSq = dxCur * dxCur + dzCur * dzCur;
          if (dCurSq >= minDistSq || dNewSq < dCurSq) return true;
        }
      }
    }

    // Occupied buildings (OBB)
    const cellBld = buildingGrid[cellIdx];
    for (let i = 0; i < cellBld.length; i++) {
      const b = cellBld[i];
      if (isInsideBuildingOBB(nx, nz, b, avatarRadius)) {
        const wasIn = isInsideBuildingOBB(curX, curZ, b, avatarRadius);
        if (!wasIn) return true;
        const dxN = nx - b.cx;
        const dzN = nz - b.cz;
        const dxC = curX - b.cx;
        const dzC = curZ - b.cz;
        if (dxN * dxN + dzN * dzN < dxC * dxC + dzC * dzC) return true;
      }
    }

    return false;
  };

  const clampWalkableSpawn = (x: number, z: number): { x: number; z: number } => {
    const check = query(x, z, 0.16, 0);
    if (check.walkable) return { x, z };
    return { x: SEOUL_SPAWN_POS.x, z: SEOUL_SPAWN_POS.z };
  };

  return {
    query,
    isPositionBlocked,
    getGroundHeight,
    getBenchSupportHeight,
    setOccupiedBuildings,
    clampWalkableSpawn,
    minimapRoadsD,
  };
}
