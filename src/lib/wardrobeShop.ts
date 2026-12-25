import * as THREE from 'three';
import {
  CharacterWardrobeCategory,
  CharacterWardrobeConfig,
  CharacterWardrobeItem,
} from '@/types';

export const WARDROBE_CATEGORIES: Array<{
  id: CharacterWardrobeCategory;
  label: string;
  hint: string;
}> = [
  { id: 'hair', label: '헤어', hint: '머리스타일 및 모자' },
  { id: 'face', label: '얼굴', hint: '안경 · 선글라스 · 마스크' },
  { id: 'top', label: '상의', hint: '니트 · 자켓 · 후드 · 블레이저' },
  { id: 'bottom', label: '하의', hint: '데님 · 슬랙스 · 플리츠 스커트' },
  { id: 'shoes', label: '신발', hint: '스니커즈 · 로퍼 · 첼시 부츠' },
  { id: 'accessory', label: '악세서리', hint: '귀고리 · 장갑' },
  { id: 'gear', label: '장비', hint: '가방 · 부채 · 지팡이' },
];

export const WARDROBE_ITEMS: CharacterWardrobeItem[] = [
  // 1. 헤어 (머리스타일 및 모자)
  {
    id: 'hair_style_bun_espresso',
    category: 'hair',
    name: '에스프레소 트윈 번',
    cost: 450,
    description: '양옆으로 단정하게 묶은 에스프레소 브라운 트윈 번 헤어',
    swatch: 'linear-gradient(135deg, #5c3a21 0%, #2c1a0e 100%)',
    accentColor: '#3e2514',
  },
  {
    id: 'hair_style_wave_chestnut',
    category: 'hair',
    name: '체스트넛 롱 웨이브',
    cost: 500,
    description: '부드럽게 흘러내리는 웜 브라운 롱 웨이브 헤어',
    swatch: 'linear-gradient(135deg, #8c5835 0%, #4e2f1a 100%)',
    accentColor: '#6b3f22',
  },
  {
    id: 'hair_beret_burgundy',
    category: 'hair',
    name: '버건디 베레모',
    cost: 400,
    description: '아티스트 감성의 클래식 울 베레모',
    swatch: 'linear-gradient(135deg, #9f1239 0%, #6b1129 100%)',
    accentColor: '#881337',
  },
  {
    id: 'hair_cap_navy',
    category: 'hair',
    name: '네이비 볼캡',
    cost: 350,
    description: '가볍고 세련된 데일리 코튼 볼캡',
    swatch: 'linear-gradient(135deg, #273a5c 0%, #17233a 100%)',
    accentColor: '#1e3a5f',
  },
  {
    id: 'hair_fedora_camel',
    category: 'hair',
    name: '카멜 페도라',
    cost: 550,
    description: '갤러리스트 무드의 클래식 페도라 햇',
    swatch: 'linear-gradient(135deg, #c69a6b 0%, #8c6239 100%)',
    accentColor: '#b58352',
  },

  // 2. 얼굴 (안경, 마스크)
  {
    id: 'face_glass_gold',
    category: 'face',
    name: '골드 라운드 안경',
    cost: 350,
    description: '지적인 인상을 더하는 슬림 골드 둥근 안경',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #d4a037 100%)',
    accentColor: '#d4a037',
  },
  {
    id: 'face_glass_black',
    category: 'face',
    name: '블랙 뿔테 안경',
    cost: 350,
    description: '모던하고 깔끔한 블랙 프레임 안경',
    swatch: 'linear-gradient(135deg, #44403c 0%, #1c1917 100%)',
    accentColor: '#1c1917',
  },
  {
    id: 'face_sun_amber',
    category: 'face',
    name: '앰버 선글라스',
    cost: 500,
    description: '따뜻한 브라운 틴트 시티 선글라스',
    swatch: 'linear-gradient(135deg, #92400e 0%, #451a03 100%)',
    accentColor: '#78350f',
  },
  {
    id: 'face_mask_white',
    category: 'face',
    name: '화이트 데일리 마스크',
    cost: 250,
    description: '깔끔하게 밀착되는 화이트 페이스 마스크',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #e5e7eb 100%)',
    accentColor: '#f8fafc',
  },
  {
    id: 'face_mask_black',
    category: 'face',
    name: '블랙 스트릿 마스크',
    cost: 250,
    description: '시크한 무드의 매트 블랙 페이스 마스크',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #18181b 100%)',
    accentColor: '#27272a',
  },

  // 3. 상의 (옷 상의)
  {
    id: 'top_knit_ivory',
    category: 'top',
    name: '아이보리 케이블 니트',
    cost: 500,
    description: '포근한 크림 아이보리 라운드 니트 스웨터',
    swatch: 'linear-gradient(135deg, #fdfbf7 0%, #e6dcc8 100%)',
    accentColor: '#f3ead8',
  },
  {
    id: 'top_jacket_camel',
    category: 'top',
    name: '카멜 크롭 자켓',
    cost: 650,
    description: '세련된 갤러리 무드의 카멜 테일러드 자켓',
    swatch: 'linear-gradient(135deg, #c69a6b 0%, #8b5e34 100%)',
    accentColor: '#b07d4f',
  },
  {
    id: 'top_hoodie_sage',
    category: 'top',
    name: '세이지 후드 티셔츠',
    cost: 550,
    description: '차분한 세이지 그린 캐주얼 후드 티셔츠',
    swatch: 'linear-gradient(135deg, #8fae93 0%, #5c7c61 100%)',
    accentColor: '#749578',
  },
  {
    id: 'top_blazer_charcoal',
    category: 'top',
    name: '차콜 더블 블레이저',
    cost: 700,
    description: '깔끔한 실루엣의 차콜 포멀 블레이저',
    swatch: 'linear-gradient(135deg, #4b5563 0%, #1f2937 100%)',
    accentColor: '#374151',
  },

  // 4. 하의 (옷 하의)
  {
    id: 'bottom_denim_indigo',
    category: 'bottom',
    name: '인디고 데님 팬츠',
    cost: 450,
    description: '데일리로 잘 어울리는 딥 인디고 데님 팬츠',
    swatch: 'linear-gradient(135deg, #3b5998 0%, #1e325c 100%)',
    accentColor: '#2c487c',
  },
  {
    id: 'bottom_slacks_beige',
    category: 'bottom',
    name: '베이지 와이드 슬랙스',
    cost: 500,
    description: '차분하고 깔끔한 오트밀 베이지 슬랙스',
    swatch: 'linear-gradient(135deg, #e5d5be 0%, #bfa788 100%)',
    accentColor: '#d3be9f',
  },
  {
    id: 'bottom_skirt_pleated',
    category: 'bottom',
    name: '네이비 플리츠 스커트',
    cost: 500,
    description: '경쾌한 실루엣의 클래식 네이비 플리츠 스커트',
    swatch: 'linear-gradient(135deg, #2b3e63 0%, #18233a 100%)',
    accentColor: '#1f3050',
  },

  // 5. 신발 (신발)
  {
    id: 'shoes_sneaker_white',
    category: 'shoes',
    name: '화이트 캔버스 스니커즈',
    cost: 350,
    description: '가볍고 깔끔한 데일리 화이트 스니커즈',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #d6d3d1 100%)',
    accentColor: '#f5f5f4',
  },
  {
    id: 'shoes_loafer_brown',
    category: 'shoes',
    name: '브라운 레더 로퍼',
    cost: 450,
    description: '클래식한 감성의 다크 브라운 가죽 로퍼',
    swatch: 'linear-gradient(135deg, #8b522a 0%, #4d2911 100%)',
    accentColor: '#6b3b1b',
  },
  {
    id: 'shoes_boots_black',
    category: 'shoes',
    name: '블랙 첼시 부츠',
    cost: 550,
    description: '시크한 발목 라인의 매트 블랙 첼시 부츠',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #141416 100%)',
    accentColor: '#232326',
  },

  // 6. 악세서리 (귀고리, 장갑)
  {
    id: 'acc_earring_pearl',
    category: 'accessory',
    name: '진주 드롭 귀고리',
    cost: 350,
    description: '우아하게 빛나는 클래식 진주 드롭 귀고리',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #e7dfd5 100%)',
    accentColor: '#faf6f0',
  },
  {
    id: 'acc_earring_gold',
    category: 'accessory',
    name: '골드 링 귀고리',
    cost: 350,
    description: '세련된 미니 골드 후프 귀고리',
    swatch: 'linear-gradient(135deg, #fde68a 0%, #d97706 100%)',
    accentColor: '#eab308',
  },
  {
    id: 'acc_gloves_cream',
    category: 'accessory',
    name: '크림 니트 장갑',
    cost: 300,
    description: '양손을 포근하게 감싸는 크림 니트 장갑',
    swatch: 'linear-gradient(135deg, #fcf8f0 0%, #dfd2be 100%)',
    accentColor: '#efe6d8',
  },
  {
    id: 'acc_gloves_black',
    category: 'accessory',
    name: '블랙 레더 장갑',
    cost: 400,
    description: '시크한 포인트가 되는 매트 블랙 가죽 장갑',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #18181b 100%)',
    accentColor: '#27272a',
  },

  // 7. 장비 (가방, 부채, 지팡이)
  {
    id: 'gear_bag_leather',
    category: 'gear',
    name: '브라운 가죽 백팩',
    cost: 650,
    description: '빈티지 감성의 미니 가죽 백팩',
    swatch: 'linear-gradient(135deg, #a16236 0%, #5c3317 100%)',
    accentColor: '#7c4722',
  },
  {
    id: 'gear_bag_tote',
    category: 'gear',
    name: '캔버스 크로스백',
    cost: 550,
    description: '어깨에 가볍게 메는 아이보리 캔버스 크로스백',
    swatch: 'linear-gradient(135deg, #f8f3ea 0%, #d6c5ad 100%)',
    accentColor: '#e9decb',
  },
  {
    id: 'gear_fan_folding',
    category: 'gear',
    name: '전통 접이식 부채',
    cost: 600,
    description: '오른손에 쥐는 한지 감성 접이식 부채',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #b45309 100%)',
    accentColor: '#d97706',
  },
  {
    id: 'gear_staff_wood',
    category: 'gear',
    name: '클래식 우드 지팡이',
    cost: 750,
    description: '골드 손잡이가 돋보이는 클래식 월넛 지팡이',
    swatch: 'linear-gradient(135deg, #925c2e 0%, #45240e 100%)',
    accentColor: '#6d3e18',
  },
];

const LEGACY_ID_MAP: Record<string, string> = {
  hat_beret_burgundy: 'hair_beret_burgundy',
  hat_cap_navy: 'hair_cap_navy',
  hat_fedora_camel: 'hair_fedora_camel',
  eye_round_gold: 'face_glass_gold',
  eye_horn_black: 'face_glass_black',
  eye_sun_amber: 'face_sun_amber',
  back_backpack_leather: 'gear_bag_leather',
};

const VALID_WARDROBE_IDS = new Set(WARDROBE_ITEMS.map((item) => item.id));

function remapItemId(id: unknown): string | undefined {
  if (typeof id !== 'string' || !id) return undefined;
  const mapped = LEGACY_ID_MAP[id] || id;
  return VALID_WARDROBE_IDS.has(mapped) ? mapped : undefined;
}

export function getWardrobeItemById(id?: string | null): CharacterWardrobeItem | undefined {
  const mapped = remapItemId(id);
  if (!mapped) return undefined;
  return WARDROBE_ITEMS.find((item) => item.id === mapped);
}

export function normalizeCharacterWardrobe(raw?: Record<string, any> | null): CharacterWardrobeConfig {
  const ownedSet = new Set<string>();
  if (Array.isArray(raw?.ownedItems)) {
    for (const rawId of raw.ownedItems) {
      const id = remapItemId(rawId);
      if (id) ownedSet.add(id);
    }
  }
  const sanitizeSlot = (val: unknown, cat: CharacterWardrobeCategory): string | undefined => {
    const id = remapItemId(val);
    if (!id) return undefined;
    const item = WARDROBE_ITEMS.find((i) => i.id === id);
    if (!item || item.category !== cat) return undefined;
    ownedSet.add(id);
    return id;
  };
  const hair = sanitizeSlot(raw?.hair ?? raw?.hat, 'hair');
  const face = sanitizeSlot(raw?.face ?? raw?.eyewear, 'face');
  const top = sanitizeSlot(raw?.top, 'top');
  const bottom = sanitizeSlot(raw?.bottom, 'bottom');
  const shoes = sanitizeSlot(raw?.shoes, 'shoes');
  const accessory = sanitizeSlot(raw?.accessory, 'accessory');
  const gear = sanitizeSlot(raw?.gear ?? raw?.back, 'gear');
  return {
    ...(hair ? { hair } : {}),
    ...(face ? { face } : {}),
    ...(top ? { top } : {}),
    ...(bottom ? { bottom } : {}),
    ...(shoes ? { shoes } : {}),
    ...(accessory ? { accessory } : {}),
    ...(gear ? { gear } : {}),
    ownedItems: Array.from(ownedSet),
  };
}

export function serializeWardrobeVisualKey(wardrobe?: CharacterWardrobeConfig | null): string {
  if (!wardrobe) return '';
  return `${wardrobe.hair || ''}|${wardrobe.face || ''}|${wardrobe.top || ''}|${wardrobe.bottom || ''}|${wardrobe.shoes || ''}|${wardrobe.accessory || ''}|${wardrobe.gear || ''}`;
}

// Module-level shared 3D geometry & material cache so equipping items adds ~0ms overhead & zero GPU leaks
const cachedWardrobeGeo = new Map<string, THREE.BufferGeometry>();
const cachedWardrobeMat = new Map<string, THREE.Material>();

function getSharedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  const hit = cachedWardrobeGeo.get(key) as T | undefined;
  if (hit) return hit;
  const g = factory();
  g.userData.shared = true;
  cachedWardrobeGeo.set(key, g);
  return g;
}

function getSharedStdMat(key: string, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const hit = cachedWardrobeMat.get(key) as THREE.MeshStandardMaterial | undefined;
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial(params);
  m.userData.shared = true;
  cachedWardrobeMat.set(key, m);
  return m;
}

/**
 * Attaches lightweight shared-geometry 3D wardrobe items across all 7 categories
 * (헤어, 얼굴, 상의, 하의, 신발, 악세서리, 장비) onto both Female Chibi GLB and Male procedural rigs.
 */
export function attachWardrobeAccessoriesToRig(params: {
  wardrobe?: CharacterWardrobeConfig | null;
  headGroup: THREE.Group;
  bodyRoot: THREE.Group;
  leftArmGroup?: THREE.Group;
  rightArmGroup?: THREE.Group;
  leftLegGroup?: THREE.Group;
  rightLegGroup?: THREE.Group;
  isFemaleGlb: boolean;
}): void {
  const {
    wardrobe: rawWardrobe,
    headGroup,
    bodyRoot,
    leftArmGroup,
    rightArmGroup,
    leftLegGroup,
    rightLegGroup,
    isFemaleGlb,
  } = params;
  if (!rawWardrobe) return;
  const wardrobe = normalizeCharacterWardrobe(rawWardrobe);

  // 1) 헤어 (hair: 머리스타일 및 모자)
  if (wardrobe.hair) {
    const hairId = wardrobe.hair;
    const hatAnchor = new THREE.Group();
    hatAnchor.position.set(0, isFemaleGlb ? 0.218 : 0.202, isFemaleGlb ? -0.004 : -0.002);

    if (hairId === 'hair_style_bun_espresso') {
      const hairMat = getSharedStdMat('hair_bun_espresso', { color: 0x3b2314, roughness: 0.62 });
      const tieMat = getSharedStdMat('hair_bun_tie', { color: 0xf5efe6, roughness: 0.55 });
      const bunGeo = getSharedGeo('hair_twin_bun', () => new THREE.SphereGeometry(0.052, 14, 12));
      const tieGeo = getSharedGeo('hair_twin_tie', () => new THREE.TorusGeometry(0.032, 0.007, 8, 16));
      [-1, 1].forEach((side) => {
        const bun = new THREE.Mesh(bunGeo, hairMat);
        bun.position.set(side * 0.118, -0.018, -0.024);
        hatAnchor.add(bun);
        const tie = new THREE.Mesh(tieGeo, tieMat);
        tie.position.set(side * 0.098, -0.022, -0.016);
        tie.rotation.y = side * 0.85;
        hatAnchor.add(tie);
      });
      const crownCap = new THREE.Mesh(
        getSharedGeo('hair_crown_cap', () => new THREE.SphereGeometry(0.116, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48)),
        hairMat
      );
      crownCap.position.set(0, -0.048, -0.004);
      hatAnchor.add(crownCap);
    } else if (hairId === 'hair_style_wave_chestnut') {
      const waveMat = getSharedStdMat('hair_wave_chestnut', { color: 0x6b3f22, roughness: 0.58 });
      const crown = new THREE.Mesh(
        getSharedGeo('hair_wave_crown', () => new THREE.SphereGeometry(0.120, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        waveMat
      );
      crown.position.set(0, -0.045, -0.006);
      hatAnchor.add(crown);
      const backCurtain = new THREE.Mesh(
        getSharedGeo('hair_wave_back', () => new THREE.CylinderGeometry(0.114, 0.132, 0.21, 16, 1, false, Math.PI * 0.55, Math.PI * 0.9)),
        waveMat
      );
      backCurtain.position.set(0, -0.155, -0.018);
      hatAnchor.add(backCurtain);
      const lockGeo = getSharedGeo('hair_wave_lock', () => new THREE.SphereGeometry(0.036, 10, 10));
      [-1, 1].forEach((side) => {
        const lock = new THREE.Mesh(lockGeo, waveMat);
        lock.scale.set(0.75, 2.35, 0.85);
        lock.position.set(side * 0.104, -0.15, 0.018);
        hatAnchor.add(lock);
      });
    } else if (hairId === 'hair_beret_burgundy') {
      const mat = getSharedStdMat('hat_beret_burgundy', { color: 0x881337, roughness: 0.8 });
      const bandMat = getSharedStdMat('hat_band_burgundy', { color: 0x5c0c24, roughness: 0.78 });
      const dome = new THREE.Mesh(getSharedGeo('beret_dome', () => new THREE.SphereGeometry(0.118, 18, 12)), mat);
      dome.scale.set(1.12, 0.36, 1.08);
      dome.position.set(-0.012, 0.022, -0.008);
      dome.rotation.z = 0.2;
      hatAnchor.add(dome);
      const band = new THREE.Mesh(getSharedGeo('beret_band', () => new THREE.TorusGeometry(0.095, 0.014, 8, 22)), bandMat);
      band.rotation.x = Math.PI / 2;
      hatAnchor.add(band);
      const stem = new THREE.Mesh(getSharedGeo('beret_stem', () => new THREE.CylinderGeometry(0.006, 0.008, 0.024, 8)), bandMat);
      stem.position.set(-0.022, 0.068, -0.012);
      stem.rotation.z = 0.26;
      hatAnchor.add(stem);
    } else if (hairId === 'hair_cap_navy') {
      const capMat = getSharedStdMat('hat_cap_navy', { color: 0x1e3a5f, roughness: 0.72 });
      const btnMat = getSharedStdMat('hat_cap_btn', { color: 0xf8fafc, roughness: 0.5 });
      const crown = new THREE.Mesh(
        getSharedGeo('cap_crown', () => new THREE.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
        capMat
      );
      crown.scale.set(1.04, 0.78, 1.06);
      crown.position.set(0, -0.015, 0);
      hatAnchor.add(crown);
      const brim = new THREE.Mesh(
        getSharedGeo('cap_brim', () => new THREE.CylinderGeometry(0.095, 0.105, 0.01, 18, 1, false, -Math.PI * 0.48, Math.PI * 0.96)),
        capMat
      );
      brim.position.set(0, -0.005, 0.068);
      brim.rotation.x = 0.14;
      hatAnchor.add(brim);
      const btn = new THREE.Mesh(getSharedGeo('cap_btn', () => new THREE.SphereGeometry(0.011, 8, 8)), btnMat);
      btn.position.set(0, 0.072, 0);
      hatAnchor.add(btn);
    } else if (hairId === 'hair_fedora_camel') {
      const feltMat = getSharedStdMat('hat_fedora_camel', { color: 0xb58352, roughness: 0.82 });
      const ribMat = getSharedStdMat('hat_fedora_rib', { color: 0x3b2412, roughness: 0.55 });
      const brim = new THREE.Mesh(getSharedGeo('fed_brim', () => new THREE.CylinderGeometry(0.162, 0.168, 0.01, 22)), feltMat);
      brim.scale.set(1.0, 1.0, 1.08);
      hatAnchor.add(brim);
      const crown = new THREE.Mesh(getSharedGeo('fed_crown', () => new THREE.CylinderGeometry(0.088, 0.105, 0.082, 20)), feltMat);
      crown.position.set(0, 0.044, 0);
      hatAnchor.add(crown);
      const rib = new THREE.Mesh(getSharedGeo('fed_rib', () => new THREE.CylinderGeometry(0.104, 0.107, 0.018, 20)), ribMat);
      rib.position.set(0, 0.014, 0);
      hatAnchor.add(rib);
    }
    headGroup.add(hatAnchor);
  }

  // 2) 얼굴 (face: 안경, 마스크)
  if (wardrobe.face) {
    const faceId = wardrobe.face;
    if (faceId === 'face_mask_white' || faceId === 'face_mask_black') {
      const isBlack = faceId === 'face_mask_black';
      const maskMat = getSharedStdMat(`mask_${faceId}`, {
        color: isBlack ? 0x232327 : 0xf8fafc,
        roughness: 0.82,
        side: THREE.DoubleSide,
      });
      const strapMat = getSharedStdMat(`mask_strap_${faceId}`, {
        color: isBlack ? 0x18181b : 0xe2e8f0,
        roughness: 0.75,
      });
      const maskAnchor = new THREE.Group();
      maskAnchor.position.set(0, isFemaleGlb ? 0.056 : 0.045, isFemaleGlb ? 0.018 : 0.014);

      const shield = new THREE.Mesh(
        getSharedGeo('face_mask_shield', () => new THREE.CylinderGeometry(0.106, 0.098, 0.062, 18, 1, true, -Math.PI * 0.28, Math.PI * 0.56)),
        maskMat
      );
      maskAnchor.add(shield);

      const strapGeo = getSharedGeo('face_mask_strap', () => new THREE.BoxGeometry(0.004, 0.005, 0.072));
      [-1, 1].forEach((side) => {
        const strap = new THREE.Mesh(strapGeo, strapMat);
        strap.position.set(side * 0.096, 0.006, 0.02);
        strap.rotation.y = side * 0.42;
        maskAnchor.add(strap);
      });
      headGroup.add(maskAnchor);
    } else {
      const eyeAnchor = new THREE.Group();
      eyeAnchor.position.set(0, isFemaleGlb ? 0.095 : 0.078, isFemaleGlb ? 0.118 : 0.114);
      const isSun = faceId === 'face_sun_amber';
      const isGold = faceId === 'face_glass_gold';
      const frameMat = getSharedStdMat(`eye_frame_${faceId}`, {
        color: isGold ? 0xd4a037 : isSun ? 0x451a03 : 0x1c1917,
        metalness: isGold ? 0.72 : 0.12,
        roughness: isGold ? 0.26 : 0.45,
      });
      const lensMat = getSharedStdMat(`eye_lens_${faceId}`, {
        color: isSun ? 0x78350f : 0xe0f2fe,
        transparent: true,
        opacity: isSun ? 0.84 : 0.22,
        roughness: 0.15,
        metalness: 0.1,
      });
      const ringGeo = getSharedGeo(
        isGold ? 'eye_ring_thin' : 'eye_ring_bold',
        () => new THREE.TorusGeometry(0.029, isGold ? 0.0038 : 0.0062, 8, 20)
      );
      const lensGeo = getSharedGeo('eye_lens', () => new THREE.CircleGeometry(0.027, 16));
      const armGeo = getSharedGeo('eye_arm', () => new THREE.BoxGeometry(0.004, 0.004, 0.075));
      [-1, 1].forEach((side) => {
        const ring = new THREE.Mesh(ringGeo, frameMat);
        ring.position.set(side * 0.036, 0, 0);
        eyeAnchor.add(ring);
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(side * 0.036, 0, -0.001);
        eyeAnchor.add(lens);
        const arm = new THREE.Mesh(armGeo, frameMat);
        arm.position.set(side * 0.065, 0.004, -0.036);
        eyeAnchor.add(arm);
      });
      const bridge = new THREE.Mesh(getSharedGeo('eye_bridge', () => new THREE.BoxGeometry(0.018, 0.0045, 0.0045)), frameMat);
      bridge.position.set(0, 0.004, 0);
      eyeAnchor.add(bridge);
      headGroup.add(eyeAnchor);
    }
  }

  // 3) 상의 (top: 옷 상의 — torso overlay + animated upper sleeves)
  if (wardrobe.top) {
    const topId = wardrobe.top;
    const topPalette: Record<string, { main: number; trim: number; isJacket?: boolean; isHoodie?: boolean }> = {
      top_knit_ivory: { main: 0xf4ece0, trim: 0xdfd2be },
      top_jacket_camel: { main: 0xb07d4f, trim: 0x6f4725, isJacket: true },
      top_hoodie_sage: { main: 0x749578, trim: 0x4f6d53, isHoodie: true },
      top_blazer_charcoal: { main: 0x374151, trim: 0x1f2937, isJacket: true },
    };
    const pal = topPalette[topId] || topPalette.top_knit_ivory;
    const mainMat = getSharedStdMat(`top_main_${topId}`, { color: pal.main, roughness: 0.72 });
    const trimMat = getSharedStdMat(`top_trim_${topId}`, { color: pal.trim, roughness: 0.65 });

    const topGroup = new THREE.Group();
    topGroup.position.set(0, isFemaleGlb ? 0.232 : 0.238, 0);
    const torsoShell = new THREE.Mesh(
      getSharedGeo('top_torso_shell', () => new THREE.CylinderGeometry(0.066, 0.078, 0.145, 18)),
      mainMat
    );
    torsoShell.scale.set(1.05, 1.0, 0.88);
    topGroup.add(torsoShell);

    const collar = new THREE.Mesh(
      getSharedGeo('top_collar', () => new THREE.TorusGeometry(0.058, 0.012, 8, 18)),
      trimMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.072, 0);
    topGroup.add(collar);

    if (pal.isJacket) {
      const lapelGeo = getSharedGeo('top_lapel', () => new THREE.BoxGeometry(0.022, 0.075, 0.012));
      [-1, 1].forEach((side) => {
        const lapel = new THREE.Mesh(lapelGeo, trimMat);
        lapel.position.set(side * 0.024, 0.022, 0.062);
        lapel.rotation.z = side * 0.24;
        topGroup.add(lapel);
      });
    } else if (pal.isHoodie) {
      const hood = new THREE.Mesh(getSharedGeo('top_hood', () => new THREE.SphereGeometry(0.062, 12, 10)), trimMat);
      hood.scale.set(1.15, 0.65, 0.8);
      hood.position.set(0, 0.055, -0.056);
      topGroup.add(hood);
    }
    bodyRoot.add(topGroup);

    const sleeveGeo = getSharedGeo('top_sleeve', () => new THREE.CylinderGeometry(0.028, 0.026, 0.075, 12));
    [leftArmGroup, rightArmGroup].forEach((armGrp) => {
      if (!armGrp) return;
      const sleeve = new THREE.Mesh(sleeveGeo, mainMat);
      sleeve.position.set(0, -0.036, 0);
      armGrp.add(sleeve);
    });
  }

  // 4) 하의 (bottom: 옷 하의 — waist + animated leg pants or pleated skirt)
  if (wardrobe.bottom) {
    const botId = wardrobe.bottom;
    const botPalette: Record<string, { main: number; trim: number; isSkirt?: boolean }> = {
      bottom_denim_indigo: { main: 0x2c487c, trim: 0x1e325c },
      bottom_slacks_beige: { main: 0xd3be9f, trim: 0xb49a77 },
      bottom_skirt_pleated: { main: 0x1f3050, trim: 0x132038, isSkirt: true },
    };
    const pal = botPalette[botId] || botPalette.bottom_denim_indigo;
    const botMat = getSharedStdMat(`bot_main_${botId}`, { color: pal.main, roughness: 0.78, side: THREE.DoubleSide });
    const beltMat = getSharedStdMat(`bot_trim_${botId}`, { color: pal.trim, roughness: 0.7 });

    const waist = new THREE.Mesh(
      getSharedGeo('bot_waist', () => new THREE.CylinderGeometry(0.074, 0.078, 0.042, 18)),
      beltMat
    );
    waist.scale.set(1.04, 1.0, 0.88);
    waist.position.set(0, isFemaleGlb ? 0.156 : 0.158, 0);
    bodyRoot.add(waist);

    if (pal.isSkirt) {
      const skirt = new THREE.Mesh(
        getSharedGeo('bot_skirt', () => new THREE.CylinderGeometry(0.075, 0.118, 0.095, 20)),
        botMat
      );
      skirt.scale.set(1.04, 1.0, 0.92);
      skirt.position.set(0, isFemaleGlb ? 0.106 : 0.108, 0);
      bodyRoot.add(skirt);
    } else {
      const pantLegGeo = getSharedGeo('bot_pant_leg', () => new THREE.CylinderGeometry(0.032, 0.028, 0.108, 12));
      [leftLegGroup, rightLegGroup].forEach((legGrp) => {
        if (!legGrp) return;
        const pant = new THREE.Mesh(pantLegGeo, botMat);
        pant.position.set(0, -0.056, 0);
        legGrp.add(pant);
      });
    }
  }

  // 5) 신발 (shoes: 신발 — attached directly to left/right legs so they swing with every step!)
  if (wardrobe.shoes) {
    const shoeId = wardrobe.shoes;
    const shoePalette: Record<string, { upper: number; sole: number; isBoot?: boolean }> = {
      shoes_sneaker_white: { upper: 0xf8fafc, sole: 0xd6d3d1 },
      shoes_loafer_brown: { upper: 0x6b3b1b, sole: 0x2c1608 },
      shoes_boots_black: { upper: 0x232326, sole: 0x111113, isBoot: true },
    };
    const pal = shoePalette[shoeId] || shoePalette.shoes_sneaker_white;
    const upperMat = getSharedStdMat(`shoe_up_${shoeId}`, { color: pal.upper, roughness: 0.52 });
    const soleMat = getSharedStdMat(`shoe_sole_${shoeId}`, { color: pal.sole, roughness: 0.85 });

    const footGeo = getSharedGeo('shoe_foot', () => new THREE.BoxGeometry(0.054, 0.034, 0.088));
    const soleGeo = getSharedGeo('shoe_sole', () => new THREE.BoxGeometry(0.058, 0.012, 0.094));
    const cuffGeo = getSharedGeo('shoe_boot_cuff', () => new THREE.CylinderGeometry(0.031, 0.031, 0.044, 12));

    [leftLegGroup, rightLegGroup].forEach((legGrp) => {
      if (!legGrp) return;
      const shoeGrp = new THREE.Group();
      shoeGrp.position.set(0, isFemaleGlb ? -0.126 : -0.128, 0.012);
      const upper = new THREE.Mesh(footGeo, upperMat);
      shoeGrp.add(upper);
      const sole = new THREE.Mesh(soleGeo, soleMat);
      sole.position.set(0, -0.018, 0);
      shoeGrp.add(sole);
      if (pal.isBoot) {
        const cuff = new THREE.Mesh(cuffGeo, upperMat);
        cuff.position.set(0, 0.026, -0.01);
        shoeGrp.add(cuff);
      }
      legGrp.add(shoeGrp);
    });
  }

  // 6) 악세서리 (accessory: 귀고리, 장갑)
  if (wardrobe.accessory) {
    const accId = wardrobe.accessory;
    if (accId === 'acc_earring_pearl' || accId === 'acc_earring_gold') {
      const isPearl = accId === 'acc_earring_pearl';
      const earMat = getSharedStdMat(`acc_${accId}`, {
        color: isPearl ? 0xfaf7f2 : 0xf5b922,
        metalness: isPearl ? 0.18 : 0.78,
        roughness: isPearl ? 0.16 : 0.22,
      });
      const earGeo = isPearl
        ? getSharedGeo('ear_pearl', () => new THREE.SphereGeometry(0.014, 12, 10))
        : getSharedGeo('ear_hoop', () => new THREE.TorusGeometry(0.016, 0.0042, 8, 16));
      [-1, 1].forEach((side) => {
        const earMesh = new THREE.Mesh(earGeo, earMat);
        earMesh.position.set(side * (isFemaleGlb ? 0.118 : 0.114), isFemaleGlb ? 0.056 : 0.046, 0.004);
        if (!isPearl) earMesh.rotation.y = Math.PI / 2;
        headGroup.add(earMesh);
      });
    } else if (accId === 'acc_gloves_cream' || accId === 'acc_gloves_black') {
      const isBlack = accId === 'acc_gloves_black';
      const gloveMat = getSharedStdMat(`acc_${accId}`, {
        color: isBlack ? 0x222226 : 0xf3ead8,
        roughness: isBlack ? 0.42 : 0.8,
      });
      const cuffMat = getSharedStdMat(`acc_cuff_${accId}`, {
        color: isBlack ? 0x141416 : 0xdfd2be,
        roughness: 0.75,
      });
      const handGeo = getSharedGeo('glove_hand', () => new THREE.SphereGeometry(0.028, 12, 10));
      const cuffGeo = getSharedGeo('glove_cuff', () => new THREE.CylinderGeometry(0.025, 0.026, 0.024, 12));
      [leftArmGroup, rightArmGroup].forEach((armGrp) => {
        if (!armGrp) return;
        const glove = new THREE.Mesh(handGeo, gloveMat);
        glove.position.set(0, -0.118, 0);
        armGrp.add(glove);
        const cuff = new THREE.Mesh(cuffGeo, cuffMat);
        cuff.position.set(0, -0.095, 0);
        armGrp.add(cuff);
      });
    }
  }

  // 7) 장비 (gear: 가방, 부채, 지팡이)
  if (wardrobe.gear) {
    const gearId = wardrobe.gear;
    if (gearId === 'gear_bag_leather') {
      const backAnchor = new THREE.Group();
      backAnchor.position.set(0, isFemaleGlb ? 0.228 : 0.232, isFemaleGlb ? -0.068 : -0.062);
      const leatherMat = getSharedStdMat('back_leather', { color: 0x7c4722, roughness: 0.62 });
      const flapMat = getSharedStdMat('back_leather_flap', { color: 0x5c3317, roughness: 0.58 });
      const buckleMat = getSharedStdMat('back_buckle', { color: 0xf5b922, metalness: 0.72, roughness: 0.25 });
      const pack = new THREE.Mesh(getSharedGeo('pack_body', () => new THREE.BoxGeometry(0.116, 0.135, 0.062)), leatherMat);
      pack.position.set(0, 0, -0.026);
      backAnchor.add(pack);
      const flap = new THREE.Mesh(getSharedGeo('pack_flap', () => new THREE.BoxGeometry(0.120, 0.048, 0.068)), flapMat);
      flap.position.set(0, 0.046, -0.026);
      backAnchor.add(flap);
      const buckle = new THREE.Mesh(getSharedGeo('pack_buckle', () => new THREE.BoxGeometry(0.022, 0.020, 0.008)), buckleMat);
      buckle.position.set(0, 0.022, -0.060);
      backAnchor.add(buckle);
      bodyRoot.add(backAnchor);
    } else if (gearId === 'gear_bag_tote') {
      const canvasMat = getSharedStdMat('gear_tote_canvas', { color: 0xf4ece0, roughness: 0.8 });
      const strapMat = getSharedStdMat('gear_tote_strap', { color: 0x8b5a2b, roughness: 0.65 });
      const strap = new THREE.Mesh(getSharedGeo('tote_strap', () => new THREE.TorusGeometry(0.095, 0.008, 8, 22)), strapMat);
      strap.position.set(0.008, 0.22, 0);
      strap.rotation.y = 0.35;
      strap.rotation.x = 0.55;
      bodyRoot.add(strap);
      const pouch = new THREE.Mesh(getSharedGeo('tote_pouch', () => new THREE.BoxGeometry(0.052, 0.098, 0.092)), canvasMat);
      pouch.position.set(0.088, 0.15, -0.01);
      bodyRoot.add(pouch);
    } else if (gearId === 'gear_fan_folding' && rightArmGroup) {
      const paperMat = getSharedStdMat('gear_fan_paper', { color: 0xfef3c7, roughness: 0.72, side: THREE.DoubleSide });
      const ribMat = getSharedStdMat('gear_fan_rib', { color: 0x7c4f24, roughness: 0.62 });
      const fanGrp = new THREE.Group();
      fanGrp.position.set(-0.018, -0.118, 0.045);
      fanGrp.rotation.set(0.35, -0.25, -0.22);
      const fanLeaf = new THREE.Mesh(
        getSharedGeo('fan_leaf', () => new THREE.CircleGeometry(0.115, 16, Math.PI * 0.14, Math.PI * 0.72)),
        paperMat
      );
      fanGrp.add(fanLeaf);
      const fanHandle = new THREE.Mesh(getSharedGeo('fan_handle', () => new THREE.BoxGeometry(0.016, 0.058, 0.009)), ribMat);
      fanHandle.position.set(0, -0.012, 0);
      fanGrp.add(fanHandle);
      rightArmGroup.add(fanGrp);
    } else if (gearId === 'gear_staff_wood' && rightArmGroup) {
      const woodMat = getSharedStdMat('gear_staff_wood', { color: 0x5c3317, roughness: 0.55 });
      const goldMat = getSharedStdMat('gear_staff_gold', { color: 0xf5b922, metalness: 0.76, roughness: 0.22 });
      const staffGrp = new THREE.Group();
      staffGrp.position.set(-0.022, -0.112, 0.042);
      staffGrp.rotation.x = 0.12;
      const shaft = new THREE.Mesh(getSharedGeo('staff_shaft', () => new THREE.CylinderGeometry(0.010, 0.0085, 0.36, 10)), woodMat);
      shaft.position.set(0, 0.02, 0);
      staffGrp.add(shaft);
      const crook = new THREE.Mesh(
        getSharedGeo('staff_crook', () => new THREE.TorusGeometry(0.024, 0.009, 8, 16, Math.PI * 1.15)),
        goldMat
      );
      crook.position.set(0, 0.20, 0.016);
      crook.rotation.y = Math.PI / 2;
      staffGrp.add(crook);
      rightArmGroup.add(staffGrp);
    }
  }
}
