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
  furniture_table_4p_wood: {
    kind: 'floor',
    defaultX: -0.35,
    defaultY: 0,
    defaultZ: -0.55,
    defaultRotY: 0,
    halfW: 0.50,
    halfD: 0.28,
    ringRadius: 0.62,
  },
  furniture_table_2p_wood: {
    kind: 'floor',
    defaultX: 0.85,
    defaultY: 0,
    defaultZ: -0.75,
    defaultRotY: 0,
    halfW: 0.33,
    halfD: 0.33,
    ringRadius: 0.50,
  },
  furniture_table_2p_round: {
    kind: 'floor',
    defaultX: -1.25,
    defaultY: 0,
    defaultZ: -0.65,
    defaultRotY: 0,
    halfW: 0.33,
    halfD: 0.33,
    ringRadius: 0.50,
  },
  furniture_chair_wood: {
    kind: 'floor',
    defaultX: -0.35,
    defaultY: 0,
    defaultZ: 0.05,
    defaultRotY: Math.PI,
    halfW: 0.17,
    halfD: 0.17,
    ringRadius: 0.30,
  },
  furniture_stool_wood_round: {
    kind: 'floor',
    defaultX: 0.85,
    defaultY: 0,
    defaultZ: -0.15,
    defaultRotY: 0,
    halfW: 0.17,
    halfD: 0.17,
    ringRadius: 0.28,
  },
  furniture_bookshelf_ivory: {
    kind: 'floor',
    defaultX: -2.10,
    defaultY: 0,
    defaultZ: -2.68,
    defaultRotY: 0,
    halfW: 0.36,
    halfD: 0.16,
    ringRadius: 0.48,
  },
  furniture_sofa_fabric_ivory: {
    kind: 'floor',
    defaultX: -1.65,
    defaultY: 0,
    defaultZ: 1.85,
    defaultRotY: Math.PI * 0.78,
    halfW: 0.56,
    halfD: 0.29,
    ringRadius: 0.68,
  },
  // Decorative props (9)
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
  light_floor_stand: {
    kind: 'floor',
    defaultX: -2.35,
    defaultY: 0,
    defaultZ: 2.25,
    defaultRotY: Math.PI * 0.25,
    halfW: 0.25,
    halfD: 0.15,
    offsetX: -0.10,
    walkable: true,
    ringRadius: 0.38,
  },
  light_sign_artpop: {
    kind: 'wall',
    defaultX: 0,
    defaultY: 2.38,
    defaultZ: 2.996,
    defaultRotY: Math.PI,
    defaultWall: 'south',
    halfW: 0.43,
    halfD: 0.03,
    wallWidth: 0.86,
    wallHeight: 0.23,
    wallOffset: 0.004,
    walkable: true,
    ringRadius: 0.56,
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

  const rawRotY =
    typeof raw.rotY === 'number' && Number.isFinite(raw.rotY) ? raw.rotY : def.rotY;
  const TWO_PI = Math.PI * 2;
  const rotY = ((rawRotY % TWO_PI) + TWO_PI) % TWO_PI;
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
  { id: 'floor', label: '바닥', emoji: '🪵', multiSelect: false, hint: '포셀린 타일·헤링본 타일·헤링본 우드·테라조 바닥으로 변경합니다.' },
  { id: 'lighting', label: '조명', emoji: '💡', multiSelect: false, hint: '조명 색감과 천장 레일·무드등을 변경합니다.' },
  { id: 'interior', label: '가구', emoji: '🛋️', multiSelect: true, hint: '여러 가구를 자유롭게 동시에 배치/해제할 수 있습니다.' },
  { id: 'props', label: '소품', emoji: '🪴', multiSelect: true, hint: '감성 소품과 포인트 조명을 원하는 만큼 배치해보세요.' },
];

export const CUBE_DECOR_ITEMS: CubeDecorItem[] = [
  // ================= 1. 벽지 (6종: 기본 아이보리 + 첨부 텍스처 4종 + 3D 화이트 웨인스코팅) =================
  {
    id: 'ivory_gallery',
    category: 'wallpaper',
    name: '아이보리',
    emoji: '⬜',
    cost: 0,
    description: '기본 제공되는 화이트큐브 아이보리 벽지',
    swatch: 'linear-gradient(135deg, #f7f4ec 0%, #ebe5d6 100%)',
    isDefault: true,
  },
  {
    id: 'wall_brown',
    category: 'wallpaper',
    name: '브라운',
    emoji: '🟫',
    cost: 350,
    description: '차분하고 포근한 웜 브라운 매트 벽지',
    swatch: "url('/textures/walls/ARTPOP_WALL_BROWN.webp') center / cover no-repeat",
  },
  {
    id: 'wall_gray',
    category: 'wallpaper',
    name: '그레이',
    emoji: '🪨',
    cost: 350,
    description: '모던하고 세련된 뉴트럴 그레이 매트 벽지',
    swatch: "url('/textures/walls/ARTPOP_WALL_GRAY.webp') center / cover no-repeat",
  },
  {
    id: 'wall_white',
    category: 'wallpaper',
    name: '화이트',
    emoji: '⬜',
    cost: 350,
    description: '작품이 선명하게 돋보이는 깔끔한 순백 화이트 벽지',
    swatch: "url('/textures/walls/ARTPOP_WALL_WHITE.webp') center / cover no-repeat",
  },
  {
    id: 'wall_black',
    category: 'wallpaper',
    name: '블랙',
    emoji: '⬛',
    cost: 350,
    description: '전시 집중도를 극대화하는 시크한 매트 블랙 벽지',
    swatch: "url('/textures/walls/ARTPOP_WALL_BLACK.webp') center / cover no-repeat",
  },
  {
    id: 'wall_wainscoting_white',
    category: 'wallpaper',
    name: '화이트 웨인스코팅',
    emoji: '🏛️',
    cost: 500,
    description: '입체적인 클래식 화이트 웨인스코팅 하단 몰딩 벽지',
    swatch: 'linear-gradient(180deg, #fafaf8 0%, #f5f5f2 56%, #e3e3de 56%, #e3e3de 61%, #f3f3ef 61%, #e9e9e4 100%)',
  },

  // ================= 2. 바닥 (8종: 기본 그레이 + 첨부 텍스처 7종) =================
  {
    id: 'classic_gray',
    category: 'floor',
    name: '그레이',
    emoji: '🪨',
    cost: 0,
    description: '기본 제공되는 모던 화이트큐브 그레이 바닥',
    swatch: 'linear-gradient(135deg, #b2b8c2 0%, #98a0ad 100%)',
    isDefault: true,
  },
  {
    id: 'floor_black',
    category: 'floor',
    name: '블랙',
    emoji: '⬛',
    cost: 350,
    description: '깊고 시크한 차콜 블랙 마블 포셀린 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_BLACK.webp') center / cover no-repeat",
  },
  {
    id: 'floor_brown',
    category: 'floor',
    name: '브라운',
    emoji: '🟫',
    cost: 350,
    description: '차분하고 고급스러운 웜 브라운 마블 포셀린 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_BROWN.webp') center / cover no-repeat",
  },
  {
    id: 'floor_ivory',
    category: 'floor',
    name: '아이보리',
    emoji: '🟨',
    cost: 350,
    description: '부드럽고 따뜻한 크림 아이보리 마블 포셀린 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_IVORY.webp') center / cover no-repeat",
  },
  {
    id: 'floor_white',
    category: 'floor',
    name: '화이트',
    emoji: '⬜',
    cost: 350,
    description: '깔끔하고 화사한 순백 화이트 마블 포셀린 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_WHITE.webp') center / cover no-repeat",
  },
  {
    id: 'floor_herringbone_brick',
    category: 'floor',
    name: '헤링본 타일',
    emoji: '🧱',
    cost: 450,
    description: '빈티지 유럽 감성의 테라코타 헤링본 브릭 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_HERRINGBONE_BRICK.webp') center / cover no-repeat",
  },
  {
    id: 'floor_herringbone_wood',
    category: 'floor',
    name: '헤링본 우드',
    emoji: '🪵',
    cost: 450,
    description: '따뜻한 내추럴 오크 나뭇결의 헤링본 우드 마루 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_HERRINGBONE_WOOD.webp') center / cover no-repeat",
  },
  {
    id: 'floor_terrazzo',
    category: 'floor',
    name: '테라조',
    emoji: '🪨',
    cost: 450,
    description: '따뜻한 크림 바탕에 천연 스톤 칩이 어우러진 테라조 타일 바닥',
    swatch: "url('/textures/floors/ARTPOP_FLOOR_TERRAZZO.webp') center / cover no-repeat",
  },

  // ================= 3. 조명 (8종) =================
  {
    id: 'gallery_warm',
    category: 'lighting',
    name: '화이트 레일등',
    emoji: '💡',
    cost: 0,
    description: '기본 제공되는 깔끔한 화이트 레일 트랙 조명',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #ede9df 100%)',
    isDefault: true,
  },
  {
    id: 'light_track_black',
    category: 'lighting',
    name: '블랙 레일등',
    emoji: '💡',
    cost: 450,
    description: '천장 4면을 감싸는 매트 블랙 트랙 레일과 갤러리 스포트라이트',
    swatch: 'linear-gradient(135deg, #27272a 0%, #111113 70%, #fef3c7 100%)',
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
    emoji: '💡',
    cost: 350,
    description: '황금빛 노을 색감과 브라스 레일의 따뜻한 감성 조명',
    swatch: 'linear-gradient(135deg, #fed7aa 0%, #fb923c 100%)',
  },
  {
    id: 'cozy_cafe',
    category: 'lighting',
    name: '글로브 펜던트 무드등',
    emoji: '💡',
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
    emoji: '🔦',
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

  // ================= 4. 인테리어 가구 (14종 · 중복 배치 가능) =================
  {
    id: 'round_rug',
    category: 'interior',
    name: '우븐 라운드 러그',
    emoji: '🧶',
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
    emoji: '🪑',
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
  {
    id: 'furniture_stool_wood_round',
    category: 'interior',
    name: '원형 우드 스툴',
    emoji: '🪑',
    cost: 250,
    description: '내추럴 라이트 오크 원목으로 제작된 미니멀 원형 스툴',
    swatch: 'linear-gradient(135deg, #d7a676 0%, #9b6738 100%)',
  },
  {
    id: 'furniture_chair_wood',
    category: 'interior',
    name: '우드 체어',
    emoji: '🪑',
    cost: 300,
    description: '깊은 다크 월넛 톤의 세련된 원목 다이닝 체어',
    swatch: 'linear-gradient(135deg, #6e452b 0%, #3a2011 100%)',
  },
  {
    id: 'furniture_table_2p_round',
    category: 'interior',
    name: '2인용 원형 테이블',
    emoji: '🪑',
    cost: 450,
    description: '아이보리 라운드 상판과 오크 다리가 어우러진 2인 원형 테이블',
    swatch: 'linear-gradient(135deg, #f3efe7 0%, #c6915b 100%)',
  },
  {
    id: 'furniture_table_2p_wood',
    category: 'interior',
    name: '2인용 우드 테이블',
    emoji: '🪑',
    cost: 450,
    description: '차분한 다크 월넛 질감의 콤팩트한 2인용 사각 우드 테이블',
    swatch: 'linear-gradient(135deg, #6e452b 0%, #3b2010 100%)',
  },
  {
    id: 'furniture_bookshelf_ivory',
    category: 'interior',
    name: '아이보리 책장',
    emoji: '📚',
    cost: 500,
    description: '오브제가 가지런히 놓인 따뜻한 웜 아이보리 스탠드 책장',
    swatch: 'linear-gradient(135deg, #f2eadc 0%, #d2c1a5 100%)',
  },
  {
    id: 'furniture_table_4p_wood',
    category: 'interior',
    name: '4인용 우드 테이블',
    emoji: '🪑',
    cost: 550,
    description: '고급스러운 다크 월넛 원목 결이 돋보이는 4인용 라운지 테이블',
    swatch: 'linear-gradient(135deg, #6e452b 0%, #361c0e 100%)',
  },
  {
    id: 'furniture_sofa_fabric_ivory',
    category: 'interior',
    name: '아이보리 패브릭 소파',
    emoji: '🛋️',
    cost: 600,
    description: '부드러운 아이보리 패브릭과 오크 원목 다리의 모던 2인 소파',
    swatch: 'linear-gradient(135deg, #efe7da 0%, #c8b69d 100%)',
  },

  // ================= 5. 소품 (9종 · 중복 배치 가능) =================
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
    emoji: '💡',
    cost: 350,
    description: '코너를 은은하게 비추는 실제 발광 아치 스탠드 조명',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #ca8a04 100%)',
  },
  {
    id: 'olive_tree',
    category: 'props',
    name: '대형 올리브 화분 트리',
    emoji: '🪴',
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
    emoji: '✨',
    cost: 550,
    description: '남쪽 벽 상단에서 은은하게 빛나는 감성 네온 무드 사인',
    swatch: 'linear-gradient(135deg, #f472b6 0%, #f59e0b 55%, #38bdf8 100%)',
  },
  {
    id: 'light_floor_stand',
    category: 'props',
    name: '모던 플로어 스탠드',
    emoji: '💡',
    cost: 400,
    description: '샴페인 브론즈 프레임과 화이트 갓이 은은하게 빛나는 플로어 조명',
    swatch: 'linear-gradient(135deg, #f5f2ea 0%, #9b7d62 75%, #fde68a 100%)',
  },
  {
    id: 'light_sign_artpop',
    category: 'props',
    name: 'ART POP 라이트 사인',
    emoji: '✨',
    cost: 550,
    description: '로즈 핑크와 웜 아이보리 빛이 어우러진 벽면 부착형 라이트 사인',
    swatch: 'linear-gradient(135deg, #272326 0%, #ec4899 58%, #fcd34d 100%)',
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
