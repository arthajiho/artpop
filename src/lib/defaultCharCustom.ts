import { CharacterCustom, CharacterSkinColor } from '@/types';

export const CHAR_SKIN_PRESETS: Record<
  CharacterSkinColor,
  { label: string; hex: string; top: string; mid: string; bot: string; three: number }
> = {
  cream: { label: '밀키 크림', hex: '#ffeede', top: '#fff6ee', mid: '#ffeada', bot: '#ebbfa0', three: 0xffeada },
  peach: { label: '홍조 피치', hex: '#ffc6b8', top: '#ffdcd3', mid: '#ffc6b8', bot: '#e09382', three: 0xffc6b8 },
  warm:  { label: '소프트 베이지', hex: '#e8b288', top: '#f4c8a4', mid: '#e8b288', bot: '#c48356', three: 0xe8b288 },
  tan:   { label: '허니 브라운', hex: '#ba7646', top: '#cf8c5c', mid: '#ba7646', bot: '#8c4f27', three: 0xba7646 },
};

export const DEFAULT_CHAR_CUSTOM: CharacterCustom = {
  gender: 'female',
  hairStyle: 'bob',
  skinColor: 'cream',
  eyeShape: 'lucid',
};
