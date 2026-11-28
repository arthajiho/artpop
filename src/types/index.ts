export type SponsorItemType = 'postit' | 'bouquet' | 'pot' | 'coffee' | 'paint' | 'wreath';

export interface SponsorItem {
  id: SponsorItemType;
  name: string;
  emoji: string;
  cost: number;
  description?: string;
  color?: string;
}

export type CharacterGender = 'female' | 'male';
export type CharacterHairStyle = 'bob' | 'long' | 'twintail' | 'leaf' | 'comma' | 'fluffy';
export type CharacterSkinColor = 'cream' | 'peach' | 'warm' | 'tan';
export type CharacterEyeShape = 'lucid' | 'quiet' | 'sparkle' | 'smile';

export interface CharacterCustom {
  gender: CharacterGender;
  hairStyle: CharacterHairStyle;
  skinColor: CharacterSkinColor;
  eyeShape: CharacterEyeShape;
}

export interface UserProfile {
  id: string; // username
  pw?: string;
  name: string;
  nickname: string;
  email: string;
  phone: string;
  coins: number;
  isArtist?: boolean;
  artistId?: string;
  characterCustom?: CharacterCustom;
  createdAt: string;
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
  wall: 'north' | 'east' | 'west';
  wallPosition: number;
  widthMeter: number;
  heightMeter: number;
  sponsorshipCount: {
    postit?: number;
    bouquet: number;
    pot: number;
    coffee: number;
    paint: number;
    wreath?: number;
  };
}

export interface Artist {
  id: string;
  name: string;
  nickname: string;
  avatar: string;
  bio: string;
  statement: string;
  themeColor: string;
  buildingType: string;
  buildingName: string;
  isGrand?: boolean;
  isUserRoom?: boolean;
  isCafe?: boolean;
  isPlaza?: boolean;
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
  wall?: 'north' | 'east' | 'west';
  wallPos?: number;
  createdAt: string;
}
