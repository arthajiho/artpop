export type SponsorItemType = 'postit' | 'bouquet' | 'pot' | 'coffee' | 'paint' | 'wreath' | 'teddy' | 'monstera' | 'guestbook';

export interface SponsorItem {
  id: SponsorItemType;
  name: string;
  emoji: string;
  cost: number;
  description?: string;
  color?: string;
}

export type CharacterGender = 'female' | 'male';
export type CharacterHairStyle = 'bob' | 'sport' | 'long' | 'twintail' | 'leaf' | 'comma' | 'fluffy';
export type CharacterSkinColor = 'cream' | 'peach' | 'warm' | 'tan';
export type CharacterEyeShape = 'lucid' | 'quiet' | 'sparkle' | 'smile';

export type CharacterWardrobeCategory =
  | 'hair'
  | 'face'
  | 'top'
  | 'bottom'
  | 'shoes'
  | 'accessory'
  | 'gear';

export interface CharacterWardrobeConfig {
  hair?: string;
  face?: string;
  top?: string;
  bottom?: string;
  shoes?: string;
  accessory?: string;
  gear?: string;
  ownedItems: string[];
}

export interface CharacterWardrobeItem {
  id: string;
  category: CharacterWardrobeCategory;
  name: string;
  cost: number; // 포인트 (P)
  description: string;
  swatch: string;
  accentColor: string;
}

export interface CharacterCustom {
  gender: CharacterGender;
  hairStyle: CharacterHairStyle;
  skinColor: CharacterSkinColor;
  eyeShape: CharacterEyeShape;
  wardrobe?: CharacterWardrobeConfig;
}

export type CubeDecorCategory = 'wallpaper' | 'floor' | 'lighting' | 'interior' | 'props';

export type CubeDecorWall = 'north' | 'east' | 'south' | 'west';

export interface CubeDecorPlacement {
  x: number;
  y?: number;
  z: number;
  rotY: number;
  wall?: CubeDecorWall;
}

export interface CubeDecorConfig {
  wallpaper: string;
  floor: string;
  lighting: string;
  interior: string[];
  props: string[];
  ownedItems: string[];
  placements?: Record<string, CubeDecorPlacement>;
}

export interface CubeDecorItem {
  id: string;
  category: CubeDecorCategory;
  name: string;
  emoji: string;
  cost: number; // 포인트 (P)
  description: string;
  swatch: string; // CSS color/gradient for shop preview
  accent?: string;
  isDefault?: boolean;
}

export interface ArtistSnsLinks {
  instagram?: string;
  youtube?: string;
  homepage?: string;
  portfolioUrl?: string;
}

export interface UserProfile {
  id: string; // username
  pw?: string;
  name: string;
  nickname: string;
  email: string;
  phone: string;
  coins: number;
  diamonds?: number;
  isArtist?: boolean;
  artistId?: string;
  buildingName?: string;
  bio?: string;
  statement?: string;
  artistField?: string;
  snsLinks?: ArtistSnsLinks;
  attachmentName?: string;
  attachmentSize?: string;
  characterCustom?: CharacterCustom;
  cubeDecor?: CubeDecorConfig;
  createdAt: string;
}

export type ArtworkFrameStyle = 'none' | 'white' | 'wood' | 'black';

export interface ArtworkPlacementDraft {
  mode: 'create' | 'edit';
  artwork: Artwork;
  pendingFile?: File | null;
  previousImageUrl?: string;
}

export interface Artwork {
  id: string;
  artistId: string;
  title: string;
  year: string;
  medium: string;
  dimensions: string;
  description: string;
  imageUrl: string;
  wall: 'north' | 'east' | 'south' | 'west';
  wallPosition: number;
  wallY?: number;
  widthMeter: number;
  heightMeter: number;
  frameStyle?: ArtworkFrameStyle;
  musicUrl?: string;
  musicPlatform?: 'youtube' | 'soundcloud';
  isMusicArtwork?: boolean;
  sponsorshipCount: {
    postit?: number;
    bouquet: number;
    pot: number;
    coffee: number;
    paint: number;
    wreath?: number;
    teddy?: number;
    monstera?: number;
    guestbook?: number;
  };
}

export interface Artist {
  id: string;
  userId?: string;
  name: string;
  nickname: string;
  avatar: string;
  bio: string;
  statement: string;
  artistField?: string;
  snsLinks?: ArtistSnsLinks;
  portfolioUrl?: string;
  characterCustom?: CharacterCustom;
  cubeDecor?: CubeDecorConfig;
  themeColor: string;
  buildingType: string;
  buildingName: string;
  isGrand?: boolean;
  isUserRoom?: boolean;
  hideFromWorldMap?: boolean;
  isCafe?: boolean;
  isPlaza?: boolean;
  plotCode?: string;
  coordinates: { x: number; y: number };
  visitorCount: number;
  artworks: Artwork[];
}

export interface SponsorshipRecord {
  id: string;
  artistId: string;
  artworkId: string;
  artworkTitle: string;
  senderNickname: string;
  itemType: SponsorItemType;
  itemEmoji: string;
  message: string;
  wall?: 'north' | 'east' | 'south' | 'west';
  wallPos?: number;
  createdAt: string;
  createdAtIso?: string;
  createdAtMs?: number;
}
