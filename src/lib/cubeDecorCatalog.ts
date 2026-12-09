import { CubeDecorCategory, CubeDecorConfig, CubeDecorItem, CubeDecorPlacement, CubeDecorWall } from '@/types';

export interface CubeDecorPlacementSpec {
  kind: 'floor' | 'wall';
  defaultX: number;
  defaultY: number;
  defaultZ: number;
  defaultRotY: number;
  defaultWall?: CubeDecorWall;
  halfW: number;
  halfD: number;
  offsetX?: number;
  offsetZ?: number;
  wallWidth?: number;
  wallHeight?: number;
  wallOffset?: number;
  walkable?: boolean;
  ringRadius: number;
}

export const DECOR_PLACEMENT_SPECS: Record<string, CubeDecorPlacementSpec> = {
  // Interior furniture (7)
  round_rug: {
    kind: 'floor',
    defaultX: 0,
    defaultY: 0,
    defaultZ: 0,
    defaultRotY: 0,
    halfW: 1.62,
    halfD: 1.62,
    walkable: true,
    ringRadius: 1.66,
  },
  gallery_bench: {
    kind: 'floor',
    defaultX: -1.25,
    defaultY: 0,
    defaultZ: 1.15,
    defaultRotY: 0.25,
    halfW: 0.56,
    halfD: 0.24,
    ringRadius: 0.68,
  },
  cozy_sofa: {
    kind: 'floor',
    defaultX: -1.92,
    defaultY: 0,
    defaultZ: 2.18,
    defaultRotY: Math.PI * 0.82,
    halfW: 0.68,
    halfD: 0.36,
    ringRadius: 0.82,
  },
  wood_bookshelf: {
    kind: 'floor',
    defaultX: 1.55,
    defaultY: 0,
    defaultZ: 2.48,
    defaultRotY: Math.PI,
    halfW: 0.48,
    halfD: 0.22,
    ringRadius: 0.58,
  },
  coffee_table: {
    kind: 'floor',
    defaultX: -1.62,
    defaultY: 0,
    defaultZ: -1.52,
    defaultRotY: 0,
    halfW: 0.62,
    halfD: 0.52,
    offsetX: 0.14,
    offsetZ: 0.06,
    ringRadius: 0.78,
  },
  easel_canvas: {
    kind: 'floor',
    defaultX: 1.50,
    defaultY: 0,
    defaultZ: -2.18,
    defaultRotY: -0.42,
    halfW: 0.38,
    halfD: 0.38,
    ringRadius: 0.50,
  },
  arched_window: {
    kind: 'wall',
    defaultX: 2.98,
    defaultY: 1.64,
    defaultZ: 2.15,
    defaultRotY: -Math.PI / 2,
    defaultWall: 'east',
    halfW: 0.48,
    halfD: 0.08,
    wallWidth: 0.96,
    wallHeight: 1.36,
    wallOffset: 0.025,
    walkable: true,
    ringRadius: 0.75,
  },
  // Decorative props (7)
  floor_lamp: {
    kind: 'floor',
    defaultX: -2.52,
    defaultY: 0,
    defaultZ: 2.52,
    defaultRotY: Math.PI * 0.25,
    halfW: 0.26,
    halfD: 0.34,
    walkable: true,
    ringRadius: 0.40,
  },
  olive_tree: {
    kind: 'floor',
    defaultX: -2.46,
    defaultY: 0,
    defaultZ: -2.46,
    defaultRotY: 0,
    halfW: 0.32,
    halfD: 0.32,
    ringRadius: 0.42,
  },
  vinyl_turntable: {
    kind: 'floor',
    defaultX: 0.62,
    defaultY: 0,
    defaultZ: 2.50,
    defaultRotY: Math.PI,
    halfW: 0.38,
    halfD: 0.24,
    ringRadius: 0.48,
  },
  sculpture_bust: {
    kind: 'floor',
    defaultX: 1.65,
    defaultY: 0,
    defaultZ: -0.35,
    defaultRotY: 0,
    halfW: 0.26,
    halfD: 0.26,
    ringRadius: 0.38,
  },
  cat_cushion: {
    kind: 'floor',
    defaultX: -2.52,
    defaultY: 0,
    defaultZ: 0.45,
    defaultRotY: 0,
    halfW: 0.30,
    halfD: 0.30,
    ringRadius: 0.40,
  },
  ceramic_vases: {
    kind: 'floor',
    defaultX: 0.65,
    defaultY: 0,
    defaultZ: -2.52,
    defaultRotY: 0,
    halfW: 0.32,
    halfD: 0.20,
    walkable: true,
    ringRadius: 0.42,
  },
  neon_art_sign: {
    kind: 'wall',
    defaultX: 0,
    defaultY: 2.58,
    defaultZ: 2.97,
    defaultRotY: Math.PI,
    defaultWall: 'south',
    halfW: 0.60,
    halfD: 0.05,
    wallWidth: 1.20,
    wallHeight: 0.30,
    wallOffset: 0.03,
    walkable: true,
    ringRadius: 0.68,
  },
};

export function isPlaceableDecorItemId(id: string): boolean {
  return Boolean(DECOR_PLACEMENT_SPECS[id]);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function getDefaultDecorPlacement(
  id: string,
  GW = 6.0,
  GD = 6.0,
  GH = 3.0
): CubeDecorPlacement {
  const spec = DECOR_PLACEMENT_SPECS[id];
  if (!spec) {
    return { x: 0, y: 0, z: 0, rotY: 0 };
  }
  if (spec.kind === 'wall') {
    const wall = spec.defaultWall || 'north';
    const offset = spec.wallOffset ?? 0.025;
    const clampedY = Math.max(
      (spec.wallHeight || 0.4) * 0.5 + 0.14,
      Math.min(GH - (spec.wallHeight || 0.4) * 0.5 - 0.1, spec.defaultY)
    );
    if (wall === 'east') {
      return { x: round3(GW * 0.5 - offset), y: round3(clampedY), z: round3(spec.defaultZ), rotY: round3(-Math.PI / 2), wall };
    }
    if (wall === 'west') {
      return { x: round3(-GW * 0.5 + offset), y: round3(clampedY), z: round3(spec.defaultZ), rotY: round3(Math.PI / 2), wall };
    }
    if (wall === 'south') {
      return { x: round3(spec.defaultX), y: round3(clampedY), z: round3(GD * 0.5 - offset), rotY: round3(Math.PI), wall };
    }
    return { x: round3(spec.defaultX), y: round3(clampedY), z: round3(-GD * 0.5 + offset), rotY: 0, wall };
  }
  return {
    x: round3(spec.defaultX),
    y: 0,
    z: round3(spec.defaultZ),
    rotY: round3(spec.defaultRotY),
  };
}

export function clampDecorPlacement(
  id: string,
  raw: Partial<CubeDecorPlacement> | null | undefined,
  GW = 6.0,
  GD = 6.0,
  GH = 3.0
): CubeDecorPlacement {
  const spec = DECOR_PLACEMENT_SPECS[id];
  const def = getDefaultDecorPlacement(id, GW, GD, GH);
  if (!spec || !raw || typeof raw !== 'object') return def;

  if (spec.kind === 'wall') {
    const wall: CubeDecorWall =
      raw.wall === 'north' || raw.wall === 'east' || raw.wall === 'south' || raw.wall === 'west'
        ? raw.wall
        : def.wall || 'north';
    const wallW = spec.wallWidth || 0.9;
    const wallH = spec.wallHeight || 0.4;
    const offset = spec.wallOffset ?? 0.025;
    const span = wall === 'north' || wall === 'south' ? GW : GD;
    const maxU = Math.max(0.05, span * 0.5 - wallW * 0.5 - 0.1);
    const minY = wallH * 0.5 + 0.14;
    const maxY = Math.max(minY, GH - wallH * 0.5 - 0.1);
    const rawY = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : def.y ?? 1.6;
    const y = round3(Math.max(minY, Math.min(maxY, rawY)));
    const rawU =
      wall === 'north' || wall === 'south'
        ? typeof raw.x === 'number' && Number.isFinite(raw.x)
          ? raw.x
          : 0
        : typeof raw.z === 'number' && Number.isFinite(raw.z)
        ? raw.z
        : 0;
    const u = round3(Math.max(-maxU, Math.min(maxU, rawU)));
    if (wall === 'east') {
      return { x: round3(GW * 0.5 - offset), y, z: u, rotY: round3(-Math.PI / 2), wall };
    }
    if (wall === 'west') {
      return { x: round3(-GW * 0.5 + offset), y, z: u, rotY: round3(Math.PI / 2), wall };
    }
    if (wall === 'south') {
      return { x: u, y, z: round3(GD * 0.5 - offset), rotY: round3(Math.PI), wall };
    }
    return { x: u, y, z: round3(-GD * 0.5 + offset), rotY: 0, wall };
  }

  const rotY =
    typeof raw.rotY === 'number' && Number.isFinite(raw.rotY) ? raw.rotY : def.rotY;
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  const extX = spec.halfW * c + spec.halfD * s;
  const extZ = spec.halfW * s + spec.halfD * c;
  const wallPad = spec.walkable ? 0.04 : 0.08;
  const maxX = Math.max(0.05, GW * 0.5 - extX - wallPad);
  const maxZ = Math.max(0.05, GD * 0.5 - extZ - wallPad);

  const rawX = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : def.x;
  const rawZ = typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : def.z;

  return {
    x: round3(Math.max(-maxX, Math.min(maxX, rawX))),
    y: 0,
    z: round3(Math.max(-maxZ, Math.min(maxZ, rawZ))),
    rotY: round3(rotY),
  };
}

export function resolveDecorPlacement(
  decor: Partial<CubeDecorConfig> | null | undefined,
  id: string,
  GW = 6.0,
  GD = 6.0,
  GH = 3.0
): CubeDecorPlacement {
  const custom = decor?.placements && typeof decor.placements === 'object' ? decor.placements[id] : undefined;
  if (!custom) return getDefaultDecorPlacement(id, GW, GD, GH);
  return clampDecorPlacement(id, custom, GW, GD, GH);
}

export function computeDecorObstacleRect(
  id: string,
  placement: CubeDecorPlacement
): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  const spec = DECOR_PLACEMENT_SPECS[id];
  if (!spec || spec.kind === 'wall' || spec.walkable) return null;
  const rotY = placement.rotY || 0;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const offX = spec.offsetX || 0;
  const offZ = spec.offsetZ || 0;
  const worldCenterX = placement.x + offX * cosR + offZ * sinR;
  const worldCenterZ = placement.z - offX * sinR + offZ * cosR;
  const extX = spec.halfW * Math.abs(cosR) + spec.halfD * Math.abs(sinR);
  const extZ = spec.halfW * Math.abs(sinR) + spec.halfD * Math.abs(cosR);
  return {
    minX: round3(worldCenterX - extX),
    maxX: round3(worldCenterX + extX),
    minZ: round3(worldCenterZ - extZ),
    maxZ: round3(worldCenterZ + extZ),
  };
}

export const CUBE_DECOR_CATEGORIES: Array<{
  id: CubeDecorCategory;
  label: string;
  emoji: string;
  multiSelect: boolean;
  hint: string;
}> = [
  { id: 'wallpaper', label: '벽지', emoji: '🎨', multiSelect: false, hint: '4면 벽지와 천장 톤을 변경합니다.' },
  { id: 'floor', label: '바닥', emoji: '🪵', multiSelect: false, hint: '원목·대리석·테라조 등 바닥 재질을 변경합니다.' },
  { id: 'lighting', label: '조명', emoji: '💡', multiSelect: false, hint: '조명 색감과 천장 레일·무드등을 변경합니다.' },
  { id: 'interior', label: '인테리어', emoji: '🛋️', multiSelect: true, hint: '여러 가구를 자유롭게 동시에 배치/해제할 수 있습니다.' },
  { id: 'props', label: '소품', emoji: '🪴', multiSelect: true, hint: '감성 소품과 포인트 조명을 원하는 만큼 배치해보세요.' },
];

export const CUBE_DECOR_ITEMS: CubeDecorItem[] = [
  // ================= 1. 벽지 (8종) =================
  {
    id: 'ivory_gallery',
    category: 'wallpaper',
    name: '갤러리 아이보리',
    emoji: '🏛️',
    cost: 0,
    description: '기본 화이트큐브 스타일의 깔끔한 미색 벽지',
    swatch: 'linear-gradient(135deg, #f3f1ea 0%, #e5e2d8 100%)',
    isDefault: true,
  },
  {
    id: 'warm_linen',
    category: 'wallpaper',
    name: '따뜻한 린넨 패브릭',
    emoji: '🧵',
    cost: 200,
    description: '부드러운 직조 질감이 살아있는 베이지 린넨 벽지',
    swatch: 'repeating-linear-gradient(45deg, #ede4d3, #ede4d3 4px, #e3d6c0 4px, #e3d6c0 8px)',
  },
  {
    id: 'sage_plaster',
    category: 'wallpaper',
    name: '세이지 플라스터',
    emoji: '🌿',
    cost: 300,
    description: '유럽 아틀리에 감성의 차분한 세이지 그린 미장벽',
    swatch: 'linear-gradient(135deg, #d7e2d4 0%, #bfcfb9 100%)',
  },
  {
    id: 'peach_stripe',
    category: 'wallpaper',
    name: '크림 피치 스트라이프',
    emoji: '🍑',
    cost: 350,
    description: '포근하고 사랑스러운 크림·피치 세로 줄무늬 벽지',
    swatch: 'repeating-linear-gradient(90deg, #fceee4 0px, #fceee4 10px, #f5d8c5 10px, #f5d8c5 20px)',
  },
  {
    id: 'sky_cloud',
    category: 'wallpaper',
    name: '파스텔 스카이 블루',
    emoji: '☁️',
    cost: 350,
    description: '맑고 화사한 하늘빛 파스텔 모던 벽지',
    swatch: 'linear-gradient(180deg, #dbeafe 0%, #eef6ff 100%)',
  },
  {
    id: 'wood_wainscot',
    category: 'wallpaper',
    name: '클래식 웨인스코팅',
    emoji: '🏰',
    cost: 500,
    description: '하단 원목 몰딩 패널과 크림 벽의 클래식 인테리어',
    swatch: 'linear-gradient(180deg, #f5efe3 0%, #f5efe3 62%, #c9a882 62%, #b08b64 100%)',
  },
  {
    id: 'brick_loft',
    category: 'wallpaper',
    name: '브릭 로프트 벽돌',
    emoji: '🧱',
    cost: 550,
    description: '뉴욕 스튜디오 감성의 따뜻한 노출 테라코타 브릭',
    swatch: 'repeating-linear-gradient(0deg, #b86b52 0px, #b86b52 8px, #d8c3b4 8px, #d8c3b4 10px)',
  },
  {
    id: 'midnight_velvet',
    category: 'wallpaper',
    name: '미드나잇 다크 갤러리',
    emoji: '🌌',
    cost: 600,
    description: '작품과 조명이 극적으로 돋보이는 딥 슬레이트 다크 벽',
    swatch: 'linear-gradient(135deg, #27303f 0%, #1a202c 100%)',
  },

  // ================= 2. 바닥 (7종) =================
  {
    id: 'classic_gray',
    category: 'floor',
    name: '갤러리 스톤 그레이',
    emoji: '🪨',
    cost: 0,
    description: '기본 모던 화이트큐브의 매트 그레이 콘크리트 바닥',
    swatch: 'linear-gradient(135deg, #a6adb8 0%, #8e96a3 100%)',
    isDefault: true,
  },
  {
    id: 'oak_parquet',
    category: 'floor',
    name: '내추럴 오크 원목마루',
    emoji: '🪵',
    cost: 250,
    description: '따뜻한 나뭇결이 살아있는 밝은 내추럴 오크 마루',
    swatch: 'repeating-linear-gradient(90deg, #d7b285 0px, #d7b285 12px, #c49c6e 12px, #c49c6e 14px)',
  },
  {
    id: 'walnut_herringbone',
    category: 'floor',
    name: '월넛 헤링본 마루',
    emoji: '🤎',
    cost: 400,
    description: '중후하고 고급스러운 짙은 월넛 헤링본 원목 마루',
    swatch: 'repeating-linear-gradient(135deg, #7c5236 0px, #7c5236 8px, #633f27 8px, #633f27 16px)',
  },
  {
    id: 'cream_marble',
    category: 'floor',
    name: '비앙코 크림 대리석',
    emoji: '🤍',
    cost: 500,
    description: '은은한 대리석 결이 흐르는 고급 호텔풍 크림 타일',
    swatch: 'linear-gradient(135deg, #f8f6f2 0%, #e5dfd5 55%, #f3efe8 100%)',
  },
  {
    id: 'terrazzo_art',
    category: 'floor',
    name: '아트 테라조 타일',
    emoji: '🎨',
    cost: 400,
    description: '파스텔 스톤 칩이 흩뿌려진 트렌디한 아트 테라조',
    swatch: 'radial-gradient(circle at 30% 35%, #d97757 3px, transparent 4px), radial-gradient(circle at 70% 65%, #5b8a72 3px, transparent 4px), #e8e2d8',
  },
  {
    id: 'retro_checker',
    category: 'floor',
    name: '모카 체커보드',
    emoji: '♟️',
    cost: 450,
    description: '크림과 모카 브라운이 교차하는 감각적 레트로 타일',
    swatch: 'conic-gradient(#efe7da 90deg, #8c6648 90deg 180deg, #efe7da 180deg 270deg, #8c6648 270deg)',
  },
  {
    id: 'cozy_carpet',
    category: 'floor',
    name: '오트밀 포근 카펫',
    emoji: '🧶',
    cost: 350,
    description: '발걸음이 편안해지는 부드러운 오트밀 패브릭 카펫',
    swatch: 'radial-gradient(#cfc2ae 1px, #e3d9c8 1px)',
  },

  // ================= 3. 조명 (7종) =================
  {
    id: 'gallery_warm',
    category: 'lighting',
    name: '화이트큐브 레일등',
    emoji: '💡',
    cost: 0,
    description: '작품을 고르게 비추는 기본 화이트 트랙 조명',
    swatch: 'linear-gradient(135deg, #fff6e5 0%, #e8e2d5 100%)',
    isDefault: true,
  },
  {
    id: 'sunlit_morning',
    category: 'lighting',
    name: '햇살 모닝 주광등',
    emoji: '☀️',
    cost: 250,
    description: '아침 햇살처럼 맑고 환하게 공간을 채우는 자연광',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #fef9c3 100%)',
  },
  {
    id: 'sunset_amber',
    category: 'lighting',
    name: '노을 골든 아워',
    emoji: '🌅',
    cost: 350,
    description: '황금빛 노을 색감과 브라스 레일의 따뜻한 감성 조명',
    swatch: 'linear-gradient(135deg, #fed7aa 0%, #fb923c 100%)',
  },
  {
    id: 'cozy_cafe',
    category: 'lighting',
    name: '글로브 펜던트 무드등',
    emoji: '🏮',
    cost: 500,
    description: '천장 중앙에 유리 글로브 펜던트 3구가 내려오는 아늑한 조명',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #d97706 100%)',
  },
  {
    id: 'moonlight_studio',
    category: 'lighting',
    name: '문라이트 블루 무드',
    emoji: '🌙',
    cost: 400,
    description: '차분하고 몽환적인 푸른 달빛 톤의 야간 스튜디오 조명',
    swatch: 'linear-gradient(135deg, #bfdbfe 0%, #3b5998 100%)',
  },
  {
    id: 'spotlight_drama',
    category: 'lighting',
    name: '시어터 블랙 스포트',
    emoji: '🎭',
    cost: 550,
    description: '매트 블랙 레일과 집중 스포트라이트로 완성하는 전시 연출',
    swatch: 'linear-gradient(135deg, #4b5563 0%, #111827 70%, #fde68a 100%)',
  },
  {
    id: 'fairy_twinkle',
    category: 'lighting',
    name: '페어리 스트링 라이트',
    emoji: '✨',
    cost: 600,
    description: '벽 상단 둘레를 따라 반짝이는 웜톤 전구 줄조명 장식',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #f59e0b 50%, #78350f 100%)',
  },

  // ================= 4. 인테리어 가구 (7종 · 중복 배치 가능) =================
  {
    id: 'round_rug',
    category: 'interior',
    name: '우븐 라운드 러그',
    emoji: '⭕',
    cost: 300,
    description: '큐브 중앙 바닥을 포근하게 감싸는 크림·테라코타 원형 러그',
    swatch: 'radial-gradient(circle, #f3e8d9 38%, #c98a63 40%, #c98a63 52%, #e6d5be 54%)',
  },
  {
    id: 'gallery_bench',
    category: 'interior',
    name: '원목 갤러리 벤치',
    emoji: '🪑',
    cost: 350,
    description: '작품을 여유롭게 감상할 수 있는 미술관 원목 슬랫 벤치',
    swatch: 'linear-gradient(135deg, #c79a6b 0%, #8c5e34 100%)',
  },
  {
    id: 'easel_canvas',
    category: 'interior',
    name: '아틀리에 원목 이젤',
    emoji: '🖼️',
    cost: 450,
    description: '추상화 캔버스와 팔레트가 놓인 3각 원목 화실 이젤',
    swatch: 'linear-gradient(135deg, #e7d3b7 0%, #9b6b43 100%)',
  },
  {
    id: 'wood_bookshelf',
    category: 'interior',
    name: '미니 아트북 선반',
    emoji: '📚',
    cost: 500,
    description: '컬러 아트북과 오브제가 꽂힌 감성 원목 3단 책장',
    swatch: 'linear-gradient(135deg, #b88454 0%, #6f4525 100%)',
  },
  {
    id: 'coffee_table',
    category: 'interior',
    name: '라운지 티 테이블 세트',
    emoji: '☕',
    cost: 550,
    description: '원목 라운드 테이블과 라운지 체어가 어우러진 휴식 공간',
    swatch: 'linear-gradient(135deg, #d6b692 0%, #8f623d 100%)',
  },
  {
    id: 'cozy_sofa',
    category: 'interior',
    name: '부클레 라운지 소파',
    emoji: '🛋️',
    cost: 600,
    description: '폭신한 크림 부클레 2인 소파와 포인트 쿠션',
    swatch: 'linear-gradient(135deg, #f5efe6 0%, #d8cbb8 100%)',
  },
  {
    id: 'arched_window',
    category: 'interior',
    name: '아치형 햇살 창문',
    emoji: '🪟',
    cost: 700,
    description: '동쪽 코너에 맑은 하늘과 햇살 풍경이 펼쳐지는 아치 창문',
    swatch: 'linear-gradient(180deg, #93c5fd 0%, #dbeafe 65%, #fde68a 100%)',
  },

  // ================= 5. 소품 (7종 · 중복 배치 가능) =================
  {
    id: 'ceramic_vases',
    category: 'props',
    name: '도자기 오브제 트리오',
    emoji: '🏺',
    cost: 300,
    description: '미니 받침 위에 놓인 파스텔 매트 세라믹 화병 3종',
    swatch: 'linear-gradient(135deg, #e8d5c4 0%, #c98b70 100%)',
  },
  {
    id: 'floor_lamp',
    category: 'props',
    name: '브라스 플로어 스탠드',
    emoji: '🛋️',
    cost: 350,
    description: '코너를 은은하게 비추는 실제 발광 아치 스탠드 조명',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #ca8a04 100%)',
  },
  {
    id: 'olive_tree',
    category: 'props',
    name: '대형 올리브 화분 트리',
    emoji: '🫒',
    cost: 400,
    description: '테라코타 화분에 담긴 싱그러운 대형 올리브 나무',
    swatch: 'linear-gradient(135deg, #86efac 0%, #166534 100%)',
  },
  {
    id: 'cat_cushion',
    category: 'props',
    name: '포근한 냥이 캣타워',
    emoji: '🐱',
    cost: 400,
    description: '원목 미니 캣타워와 푹신한 고양이 방석 코너',
    swatch: 'linear-gradient(135deg, #fed7aa 0%, #b45309 100%)',
  },
  {
    id: 'vinyl_turntable',
    category: 'props',
    name: '빈티지 LP 턴테이블',
    emoji: '💿',
    cost: 450,
    description: '월넛 콘솔 위의 아날로그 LP 턴테이블과 바이닐 컬렉션',
    swatch: 'linear-gradient(135deg, #4b5563 0%, #1f2937 65%, #b45309 100%)',
  },
  {
    id: 'sculpture_bust',
    category: 'props',
    name: '모던 아트 조각상',
    emoji: '🗿',
    cost: 500,
    description: '대리석 받침 위에 세워진 갤러리 추상 조각 오브제',
    swatch: 'linear-gradient(135deg, #f5f5f4 0%, #a8a29e 100%)',
  },
  {
    id: 'neon_art_sign',
    category: 'props',
    name: 'ART POP 네온 사인',
    emoji: '🌈',
    cost: 550,
    description: '남쪽 벽 상단에서 은은하게 빛나는 감성 네온 무드 사인',
    swatch: 'linear-gradient(135deg, #f472b6 0%, #f59e0b 55%, #38bdf8 100%)',
  },
];

export const DEFAULT_OWNED_DECOR_IDS = CUBE_DECOR_ITEMS.filter((i) => i.isDefault).map((i) => i.id);

export const DEFAULT_CUBE_DECOR: CubeDecorConfig = {
  wallpaper: 'ivory_gallery',
  floor: 'classic_gray',
  lighting: 'gallery_warm',
  interior: [],
  props: [],
  ownedItems: [...DEFAULT_OWNED_DECOR_IDS],
};

const VALID_IDS_BY_CAT: Record<CubeDecorCategory, Set<string>> = {
  wallpaper: new Set(CUBE_DECOR_ITEMS.filter((i) => i.category === 'wallpaper').map((i) => i.id)),
  floor: new Set(CUBE_DECOR_ITEMS.filter((i) => i.category === 'floor').map((i) => i.id)),
  lighting: new Set(CUBE_DECOR_ITEMS.filter((i) => i.category === 'lighting').map((i) => i.id)),
  interior: new Set(CUBE_DECOR_ITEMS.filter((i) => i.category === 'interior').map((i) => i.id)),
  props: new Set(CUBE_DECOR_ITEMS.filter((i) => i.category === 'props').map((i) => i.id)),
};

const ALL_VALID_DECOR_IDS = new Set(CUBE_DECOR_ITEMS.map((i) => i.id));

export function normalizeCubeDecor(raw?: Partial<CubeDecorConfig> | null): CubeDecorConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const wallpaper =
    typeof src.wallpaper === 'string' && VALID_IDS_BY_CAT.wallpaper.has(src.wallpaper)
      ? src.wallpaper
      : DEFAULT_CUBE_DECOR.wallpaper;
  const floor =
    typeof src.floor === 'string' && VALID_IDS_BY_CAT.floor.has(src.floor)
      ? src.floor
      : DEFAULT_CUBE_DECOR.floor;
  const lighting =
    typeof src.lighting === 'string' && VALID_IDS_BY_CAT.lighting.has(src.lighting)
      ? src.lighting
      : DEFAULT_CUBE_DECOR.lighting;

  const interior = Array.isArray(src.interior)
    ? Array.from(new Set(src.interior.filter((id) => typeof id === 'string' && VALID_IDS_BY_CAT.interior.has(id))))
    : [];
  const props = Array.isArray(src.props)
    ? Array.from(new Set(src.props.filter((id) => typeof id === 'string' && VALID_IDS_BY_CAT.props.has(id))))
    : [];

  const ownedSet = new Set<string>([...DEFAULT_OWNED_DECOR_IDS, wallpaper, floor, lighting, ...interior, ...props]);
  if (Array.isArray(src.ownedItems)) {
    src.ownedItems.forEach((id) => {
      if (typeof id === 'string' && ALL_VALID_DECOR_IDS.has(id)) {
        ownedSet.add(id);
      }
    });
  }

  const placements: Record<string, CubeDecorPlacement> = {};
  if (src.placements && typeof src.placements === 'object') {
    Object.entries(src.placements).forEach(([itemId, rawP]) => {
      if (isPlaceableDecorItemId(itemId) && rawP && typeof rawP === 'object') {
        placements[itemId] = clampDecorPlacement(itemId, rawP);
      }
    });
  }

  return {
    wallpaper,
    floor,
    lighting,
    interior,
    props,
    ownedItems: Array.from(ownedSet),
    ...(Object.keys(placements).length > 0 ? { placements } : {}),
  };
}

export function getCubeDecorItemById(id: string): CubeDecorItem | undefined {
  return CUBE_DECOR_ITEMS.find((item) => item.id === id);
}
