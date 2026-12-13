import { Artist, SponsorItem } from '@/types';

export const SPONSOR_ITEMS: SponsorItem[] = [
  {
    id: 'postit',
    name: '응원 포스트잇',
    emoji: '📝',
    cost: 10,
    description: '짧지만 따뜻한 응원 메모 한 장을 전시장에 남깁니다.',
    color: 'from-amber-400 to-yellow-300',
  },
  {
    id: 'coffee',
    name: '따뜻한 라떼',
    emoji: '☕',
    cost: 50,
    description: '밤샘 작업으로 지친 작가에게 따스한 온기를 선물합니다.',
    color: 'from-amber-600 to-yellow-500',
  },
  {
    id: 'bouquet',
    name: '축하의 꽃다발',
    emoji: '💐',
    cost: 100,
    description: '작가의 열정과 아름다운 작품에 감사의 꽃다발을 건넵니다.',
    color: 'from-pink-500 to-rose-400',
  },
  {
    id: 'pot',
    name: '생명의 화분',
    emoji: '🪴',
    cost: 300,
    description: '작가의 창작 정원이 오래도록 푸르게 번창하길 기원합니다.',
    color: 'from-emerald-500 to-green-400',
  },
  {
    id: 'paint',
    name: '프리미엄 물감',
    emoji: '🎨',
    cost: 500,
    description: '다음 걸작을 위한 최고급 안료와 붓을 후원합니다.',
    color: 'from-indigo-500 to-purple-400',
  },
  {
    id: 'wreath',
    name: '축하 화환',
    emoji: '🏵️',
    cost: 1000,
    description: '전시의 성공을 축하하는 웅장하고 화려한 스탠딩 축하 화환을 세워드립니다.',
    color: 'from-rose-600 to-amber-500',
  },
  {
    id: 'teddy',
    name: '포근한 곰인형',
    emoji: '🧸',
    cost: 200,
    description: '작가님의 작업실에 포근한 위로를 전하는 사랑스러운 곰인형을 선물합니다.',
    color: 'from-amber-400 to-orange-300',
  },
  {
    id: 'monstera',
    name: '몬스테라 화분',
    emoji: '🌿',
    cost: 400,
    description: '전시장에 싱그러운 초록 생기를 더해주는 몬스테라 화분을 선물합니다.',
    color: 'from-emerald-600 to-green-400',
  },
];

// 기본 데모 유저/작가 없음: 마을 공용 시설(카페 · 광장)만 유지
export const INITIAL_ARTISTS: Artist[] = [
  {
    id: '00000000-0000-4000-8002-000000000001',
    name: '모네의 정원 카페',
    nickname: '아트 빌리지 로스터리',
    avatar: '☕',
    bio: '전시 관람 중 잠시 쉬어갈 수 있는 아트 빌리지의 아늑한 스페셜티 로스터리 카페입니다. 향긋한 핸드드립 커피와 수제 디저트를 즐기며 담소를 나눠보세요.',
    statement: '따뜻한 에스프레소 향기와 잔잔한 재즈가 흐르는 마을 카페에 오신 것을 환영합니다 ☕🥐',
    themeColor: '#b45309',
    buildingType: 'village_cafe',
    buildingName: '☕ 아트 빌리지 카페',
    isCafe: true,
    coordinates: { x: 37.5, y: 45.0 },
    visitorCount: 620,
    artworks: [],
  },
  {
    id: '00000000-0000-4000-8002-000000000002',
    name: '아트팝',
    nickname: '아트팝 시티 광장',
    avatar: '',
    bio: '아트 빌리지 중심에 위치한 야외 도시 광장입니다. 클래식 시계탑과 고층 빌딩 스카이라인, 시원한 분수대와 가로수 벤치가 어우러진 열린 광장에서 산책과 대화를 즐겨보세요.',
    statement: '탁 트인 하늘 아래 분수대 물소리와 도시의 활기가 흐르는 중앙 광장에 오신 것을 환영합니다.',
    themeColor: '#0369a1',
    buildingType: 'plaza_city',
    buildingName: '아트팝 시티 광장',
    isPlaza: true,
    coordinates: { x: 50.0, y: 50.0 },
    visitorCount: 845,
    artworks: [],
  },
];

export const INITIAL_SPONSORSHIPS: Record<string, import('@/types').SponsorshipRecord[]> = {};
