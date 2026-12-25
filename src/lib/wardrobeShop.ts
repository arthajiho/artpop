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
  { id: 'hat', label: '모자', hint: '캐릭터 머리 위 포인트를 더하는 모자·헤드웨어' },
  { id: 'eyewear', label: '안경', hint: '분위기를 바꿔주는 안경·선글라스' },
  { id: 'neck', label: '목·스카프', hint: '따뜻하고 감각적인 머플러·보타이' },
  { id: 'back', label: '가방·날개', hint: '등에 착용하는 백팩·화구통·날개' },
  { id: 'aura', label: '오라', hint: '발밑을 은은하게 감싸는 라이트 오라' },
];

export const WARDROBE_ITEMS: CharacterWardrobeItem[] = [
  // 1. 모자 (hat)
  {
    id: 'hat_beret_burgundy',
    category: 'hat',
    name: '버건디 베레모',
    cost: 400,
    description: '아티스트 감성의 클래식 울 베레모',
    swatch: 'linear-gradient(135deg, #9f1239 0%, #6b1129 100%)',
    accentColor: '#881337',
  },
  {
    id: 'hat_beret_cream',
    category: 'hat',
    name: '아이보리 베레모',
    cost: 400,
    description: '포근한 크림 톤의 갤러리 베레모',
    swatch: 'linear-gradient(135deg, #fdfbf7 0%, #e7dccb 100%)',
    accentColor: '#efe6d8',
  },
  {
    id: 'hat_cap_navy',
    category: 'hat',
    name: '네이비 볼캡',
    cost: 350,
    description: '가볍고 세련된 데일리 코튼 볼캡',
    swatch: 'linear-gradient(135deg, #273a5c 0%, #17233a 100%)',
    accentColor: '#1e3a5f',
  },
  {
    id: 'hat_fedora_camel',
    category: 'hat',
    name: '카멜 페도라',
    cost: 550,
    description: '갤러리스트 무드의 클래식 페도라 햇',
    swatch: 'linear-gradient(135deg, #c69a6b 0%, #8c6239 100%)',
    accentColor: '#b58352',
  },
  {
    id: 'hat_crown_gold',
    category: 'hat',
    name: '골드 미니 크라운',
    cost: 900,
    description: '은은하게 빛나는 미니어처 골드 왕관',
    swatch: 'linear-gradient(135deg, #fde68a 0%, #d97706 100%)',
    accentColor: '#eab308',
  },

  // 2. 안경 (eyewear)
  {
    id: 'eye_round_gold',
    category: 'eyewear',
    name: '골드 라운드 안경',
    cost: 350,
    description: '지적인 인상을 더하는 슬림 골드 둥근 안경',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #d4a037 100%)',
    accentColor: '#d4a037',
  },
  {
    id: 'eye_horn_black',
    category: 'eyewear',
    name: '블랙 뿔테 안경',
    cost: 350,
    description: '모던하고 깔끔한 블랙 프레임 안경',
    swatch: 'linear-gradient(135deg, #44403c 0%, #1c1917 100%)',
    accentColor: '#1c1917',
  },
  {
    id: 'eye_sun_amber',
    category: 'eyewear',
    name: '앰버 선글라스',
    cost: 500,
    description: '따뜻한 브라운 틴트 시티 선글라스',
    swatch: 'linear-gradient(135deg, #92400e 0%, #451a03 100%)',
    accentColor: '#78350f',
  },

  // 3. 목·스카프 (neck)
  {
    id: 'neck_scarf_crimson',
    category: 'neck',
    name: '크림슨 머플러',
    cost: 450,
    description: '포근하게 감싸는 버건디 니트 머플러',
    swatch: 'linear-gradient(135deg, #b91c1c 0%, #7f1d1d 100%)',
    accentColor: '#991b1b',
  },
  {
    id: 'neck_scarf_beige',
    category: 'neck',
    name: '오트밀 캐시미어 스카프',
    cost: 450,
    description: '차분한 오트밀 톤의 내추럴 스카프',
    swatch: 'linear-gradient(135deg, #f5efe6 0%, #cbb89d 100%)',
    accentColor: '#d8c7b3',
  },
  {
    id: 'neck_bowtie_velvet',
    category: 'neck',
    name: '벨벳 보타이',
    cost: 300,
    description: '전시 오프닝에 어울리는 클래식 보타이',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #18181b 100%)',
    accentColor: '#27272a',
  },

  // 4. 가방·날개 (back)
  {
    id: 'back_backpack_leather',
    category: 'back',
    name: '브라운 가죽 백팩',
    cost: 650,
    description: '빈티지 감성의 미니 가죽 백팩',
    swatch: 'linear-gradient(135deg, #a16236 0%, #5c3317 100%)',
    accentColor: '#7c4722',
  },
  {
    id: 'back_sketch_tube',
    category: 'back',
    name: '아티스트 화구통',
    cost: 550,
    description: '도면과 스케치를 담아 메는 드로잉 튜브',
    swatch: 'linear-gradient(135deg, #4b5563 0%, #1f2937 100%)',
    accentColor: '#374151',
  },
  {
    id: 'back_wings_ivory',
    category: 'back',
    name: '아이보리 엔젤 윙',
    cost: 1100,
    description: '순백의 부드러운 미니 천사 날개',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #e7e5e4 100%)',
    accentColor: '#fafaf9',
  },

  // 5. 오라 (aura)
  {
    id: 'aura_gold_ring',
    category: 'aura',
    name: '골드 링 오라',
    cost: 800,
    description: '발밑을 은은하게 비추는 골드 라이트 링',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #f59e0b 100%)',
    accentColor: '#f59e0b',
  },
  {
    id: 'aura_petal_pink',
    category: 'aura',
    name: '블라썸 링 오라',
    cost: 850,
    description: '화사한 파스텔 로즈 컬러 플로럴 링 오라',
    swatch: 'linear-gradient(135deg, #fbcfe8 0%, #f472b6 100%)',
    accentColor: '#f472b6',
  },
];

const VALID_WARDROBE_IDS = new Set(WARDROBE_ITEMS.map((item) => item.id));

export function getWardrobeItemById(id?: string | null): CharacterWardrobeItem | undefined {
  if (!id) return undefined;
  return WARDROBE_ITEMS.find((item) => item.id === id);
}

export function normalizeCharacterWardrobe(raw?: Partial<CharacterWardrobeConfig> | null): CharacterWardrobeConfig {
  const ownedSet = new Set<string>();
  if (Array.isArray(raw?.ownedItems)) {
    for (const id of raw.ownedItems) {
      if (typeof id === 'string' && VALID_WARDROBE_IDS.has(id)) {
        ownedSet.add(id);
      }
    }
  }
  const sanitizeSlot = (val: unknown, cat: CharacterWardrobeCategory): string | undefined => {
    if (typeof val !== 'string' || !val) return undefined;
    const item = getWardrobeItemById(val);
    if (!item || item.category !== cat) return undefined;
    ownedSet.add(val);
    return val;
  };
  const hat = sanitizeSlot(raw?.hat, 'hat');
  const eyewear = sanitizeSlot(raw?.eyewear, 'eyewear');
  const neck = sanitizeSlot(raw?.neck, 'neck');
  const back = sanitizeSlot(raw?.back, 'back');
  const aura = sanitizeSlot(raw?.aura, 'aura');
  return {
    ...(hat ? { hat } : {}),
    ...(eyewear ? { eyewear } : {}),
    ...(neck ? { neck } : {}),
    ...(back ? { back } : {}),
    ...(aura ? { aura } : {}),
    ownedItems: Array.from(ownedSet),
  };
}

export function serializeWardrobeVisualKey(wardrobe?: CharacterWardrobeConfig | null): string {
  if (!wardrobe) return '';
  return `${wardrobe.hat || ''}|${wardrobe.eyewear || ''}|${wardrobe.neck || ''}|${wardrobe.back || ''}|${wardrobe.aura || ''}`;
}

// Module-level shared 3D geometry & material cache so equipping wardrobe items adds ~0ms overhead & zero GPU leaks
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

function getSharedBasicMat(key: string, params: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  const hit = cachedWardrobeMat.get(key) as THREE.MeshBasicMaterial | undefined;
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial(params);
  m.userData.shared = true;
  cachedWardrobeMat.set(key, m);
  return m;
}

/**
 * Attaches lightweight shared-geometry 3D wardrobe items to a character rig
 * (works seamlessly on both Female Chibi GLB and Male procedural rigs).
 */
export function attachWardrobeAccessoriesToRig(params: {
  wardrobe?: CharacterWardrobeConfig | null;
  headGroup: THREE.Group;
  bodyRoot: THREE.Group;
  isFemaleGlb: boolean;
}): void {
  const { wardrobe, headGroup, bodyRoot, isFemaleGlb } = params;
  if (!wardrobe) return;

  // 1) HAT (attached to headGroup so it sways naturally with the head)
  if (wardrobe.hat) {
    const hatAnchor = new THREE.Group();
    hatAnchor.position.set(0, isFemaleGlb ? 0.218 : 0.202, isFemaleGlb ? -0.004 : -0.002);
    const hatId = wardrobe.hat;

    if (hatId === 'hat_beret_burgundy' || hatId === 'hat_beret_cream') {
      const col = hatId === 'hat_beret_burgundy' ? 0x881337 : 0xf4ece0;
      const bandCol = hatId === 'hat_beret_burgundy' ? 0x5c0c24 : 0xd9ccb8;
      const mat = getSharedStdMat(`hat_${hatId}`, { color: col, roughness: 0.8 });
      const bandMat = getSharedStdMat(`hat_band_${hatId}`, { color: bandCol, roughness: 0.78 });

      const dome = new THREE.Mesh(getSharedGeo('beret_dome', () => new THREE.SphereGeometry(0.118, 18, 12)), mat);
      dome.scale.set(1.12, 0.36, 1.08);
      dome.position.set(-0.012, 0.022, -0.008);
      dome.rotation.z = 0.20;
      hatAnchor.add(dome);

      const band = new THREE.Mesh(getSharedGeo('beret_band', () => new THREE.TorusGeometry(0.095, 0.014, 8, 22)), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.0, 0);
      hatAnchor.add(band);

      const stem = new THREE.Mesh(getSharedGeo('beret_stem', () => new THREE.CylinderGeometry(0.006, 0.008, 0.024, 8)), bandMat);
      stem.position.set(-0.022, 0.068, -0.012);
      stem.rotation.z = 0.26;
      hatAnchor.add(stem);
    } else if (hatId === 'hat_cap_navy') {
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
    } else if (hatId === 'hat_fedora_camel') {
      const feltMat = getSharedStdMat('hat_fedora_camel', { color: 0xb58352, roughness: 0.82 });
      const ribMat = getSharedStdMat('hat_fedora_rib', { color: 0x3b2412, roughness: 0.55 });

      const brim = new THREE.Mesh(getSharedGeo('fed_brim', () => new THREE.CylinderGeometry(0.162, 0.168, 0.01, 22)), feltMat);
      brim.scale.set(1.0, 1.0, 1.08);
      brim.position.set(0, 0.0, 0);
      hatAnchor.add(brim);

      const crown = new THREE.Mesh(getSharedGeo('fed_crown', () => new THREE.CylinderGeometry(0.088, 0.105, 0.082, 20)), feltMat);
      crown.position.set(0, 0.044, 0);
      hatAnchor.add(crown);

      const rib = new THREE.Mesh(getSharedGeo('fed_rib', () => new THREE.CylinderGeometry(0.104, 0.107, 0.018, 20)), ribMat);
      rib.position.set(0, 0.014, 0);
      hatAnchor.add(rib);
    } else if (hatId === 'hat_crown_gold') {
      const goldMat = getSharedStdMat('hat_crown_gold', { color: 0xf5b922, metalness: 0.72, roughness: 0.24 });
      const gemMat = getSharedStdMat('hat_crown_gem', { color: 0xe11d48, metalness: 0.2, roughness: 0.25 });

      const base = new THREE.Mesh(getSharedGeo('crown_base', () => new THREE.CylinderGeometry(0.068, 0.062, 0.032, 16)), goldMat);
      base.position.set(0, 0.022, 0);
      hatAnchor.add(base);

      const spikeGeo = getSharedGeo('crown_spike', () => new THREE.ConeGeometry(0.016, 0.038, 6));
      const orbGeo = getSharedGeo('crown_orb', () => new THREE.SphereGeometry(0.007, 8, 8));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sp = new THREE.Mesh(spikeGeo, goldMat);
        sp.position.set(Math.sin(a) * 0.056, 0.052, Math.cos(a) * 0.056);
        hatAnchor.add(sp);
        const orb = new THREE.Mesh(orbGeo, i === 0 ? gemMat : goldMat);
        orb.position.set(Math.sin(a) * 0.056, 0.072, Math.cos(a) * 0.056);
        hatAnchor.add(orb);
      }
    }

    headGroup.add(hatAnchor);
  }

  // 2) EYEWEAR (attached to headGroup right over the eyes)
  if (wardrobe.eyewear) {
    const eyeAnchor = new THREE.Group();
    eyeAnchor.position.set(0, isFemaleGlb ? 0.095 : 0.078, isFemaleGlb ? 0.118 : 0.114);
    const eyeId = wardrobe.eyewear;
    const isSun = eyeId === 'eye_sun_amber';
    const isGold = eyeId === 'eye_round_gold';
    const frameMat = getSharedStdMat(`eye_frame_${eyeId}`, {
      color: isGold ? 0xd4a037 : isSun ? 0x451a03 : 0x1c1917,
      metalness: isGold ? 0.72 : 0.12,
      roughness: isGold ? 0.26 : 0.45,
    });
    const lensMat = getSharedStdMat(`eye_lens_${eyeId}`, {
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
    [-1, 1].forEach((side) => {
      const ring = new THREE.Mesh(ringGeo, frameMat);
      ring.position.set(side * 0.036, 0, 0);
      eyeAnchor.add(ring);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * 0.036, 0, -0.001);
      eyeAnchor.add(lens);
      // Temple arm
      const arm = new THREE.Mesh(getSharedGeo('eye_arm', () => new THREE.BoxGeometry(0.004, 0.004, 0.075)), frameMat);
      arm.position.set(side * 0.065, 0.004, -0.036);
      eyeAnchor.add(arm);
    });
    const bridge = new THREE.Mesh(getSharedGeo('eye_bridge', () => new THREE.BoxGeometry(0.018, 0.0045, 0.0045)), frameMat);
    bridge.position.set(0, 0.004, 0);
    eyeAnchor.add(bridge);

    headGroup.add(eyeAnchor);
  }

  // 3) NECKWEAR (attached to bodyRoot at collar height)
  if (wardrobe.neck) {
    const neckAnchor = new THREE.Group();
    neckAnchor.position.set(0, isFemaleGlb ? 0.302 : 0.312, 0.004);
    const neckId = wardrobe.neck;

    if (neckId === 'neck_scarf_crimson' || neckId === 'neck_scarf_beige') {
      const col = neckId === 'neck_scarf_crimson' ? 0x991b1b : 0xdccbb5;
      const mat = getSharedStdMat(`neck_${neckId}`, { color: col, roughness: 0.85 });
      const wrap = new THREE.Mesh(getSharedGeo('scarf_wrap', () => new THREE.TorusGeometry(0.068, 0.022, 10, 22)), mat);
      wrap.rotation.x = Math.PI / 2;
      neckAnchor.add(wrap);

      const tail = new THREE.Mesh(getSharedGeo('scarf_tail', () => new THREE.BoxGeometry(0.038, 0.115, 0.016)), mat);
      tail.position.set(0.028, -0.058, 0.056);
      tail.rotation.z = -0.14;
      tail.rotation.x = -0.12;
      neckAnchor.add(tail);
    } else if (neckId === 'neck_bowtie_velvet') {
      const mat = getSharedStdMat('neck_bowtie_velvet', { color: 0x27272a, roughness: 0.6 });
      const wingGeo = getSharedGeo('bow_wing', () => new THREE.ConeGeometry(0.022, 0.042, 6));
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(wingGeo, mat);
        wing.rotation.z = side * (Math.PI / 2);
        wing.scale.set(0.7, 1, 0.45);
        wing.position.set(side * 0.022, -0.012, 0.066);
        neckAnchor.add(wing);
      });
      const knot = new THREE.Mesh(getSharedGeo('bow_knot', () => new THREE.SphereGeometry(0.011, 8, 8)), mat);
      knot.position.set(0, -0.012, 0.068);
      neckAnchor.add(knot);
    }

    bodyRoot.add(neckAnchor);
  }

  // 4) BACKWEAR (attached to bodyRoot behind torso)
  if (wardrobe.back) {
    const backAnchor = new THREE.Group();
    backAnchor.position.set(0, isFemaleGlb ? 0.228 : 0.232, isFemaleGlb ? -0.068 : -0.062);
    const backId = wardrobe.back;

    if (backId === 'back_backpack_leather') {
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
    } else if (backId === 'back_sketch_tube') {
      const tubeMat = getSharedStdMat('back_tube', { color: 0x27272a, roughness: 0.48 });
      const capMat = getSharedStdMat('back_tube_cap', { color: 0xb45309, roughness: 0.52 });

      const tube = new THREE.Mesh(getSharedGeo('sketch_tube', () => new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14)), tubeMat);
      tube.rotation.z = 0.56;
      tube.position.set(0, 0.02, -0.022);
      backAnchor.add(tube);

      const cap = new THREE.Mesh(getSharedGeo('sketch_cap', () => new THREE.CylinderGeometry(0.0265, 0.0265, 0.032, 14)), capMat);
      cap.rotation.z = 0.56;
      cap.position.set(-0.062, 0.118, -0.022);
      backAnchor.add(cap);
    } else if (backId === 'back_wings_ivory') {
      const wingMat = getSharedStdMat('back_wings_ivory', { color: 0xfafaf9, roughness: 0.5, side: THREE.DoubleSide });
      const featherGeo = getSharedGeo('angel_wing', () => new THREE.SphereGeometry(0.072, 12, 10));
      const subGeo = getSharedGeo('angel_wing_sub', () => new THREE.SphereGeometry(0.048, 10, 8));
      [-1, 1].forEach((side) => {
        const wMain = new THREE.Mesh(featherGeo, wingMat);
        wMain.scale.set(1.35, 0.68, 0.18);
        wMain.position.set(side * 0.092, 0.048, -0.022);
        wMain.rotation.z = side * 0.42;
        wMain.rotation.y = -side * 0.32;
        backAnchor.add(wMain);

        const wSub = new THREE.Mesh(subGeo, wingMat);
        wSub.scale.set(1.15, 0.55, 0.16);
        wSub.position.set(side * 0.064, -0.008, -0.018);
        wSub.rotation.z = side * 0.18;
        wSub.rotation.y = -side * 0.28;
        backAnchor.add(wSub);
      });
    }

    bodyRoot.add(backAnchor);
  }

  // 5) AURA (attached to bodyRoot near feet)
  if (wardrobe.aura) {
    const isGold = wardrobe.aura === 'aura_gold_ring';
    const ringCol = isGold ? 0xf59e0b : 0xf472b6;
    const innerCol = isGold ? 0xfef08a : 0xfbcfe8;

    const outerMat = getSharedBasicMat(`aura_outer_${wardrobe.aura}`, {
      color: ringCol,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMat = getSharedBasicMat(`aura_inner_${wardrobe.aura}`, {
      color: innerCol,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const outerRing = new THREE.Mesh(getSharedGeo('aura_ring_outer', () => new THREE.RingGeometry(0.165, 0.195, 28)), outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.set(0, 0.012, 0);
    bodyRoot.add(outerRing);

    const innerRing = new THREE.Mesh(getSharedGeo('aura_ring_inner', () => new THREE.RingGeometry(0.115, 0.145, 24)), innerMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.set(0, 0.014, 0);
    bodyRoot.add(innerRing);
  }
}
