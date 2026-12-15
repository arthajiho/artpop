'use client';

import React from 'react';

export const CUBE_DECOR_ICON_SVG_INNER: Record<string, string> = {
  // ================= 1. 벽지 (기본 아이보리 + 3D 화이트 웨인스코팅 · 단색 4종은 WebP 이미지 사용) =================
  ivory_gallery: `
    <rect x="6" y="5" width="21" height="26" rx="2.5" fill="#f7f4ec" stroke="#c8bda8" stroke-width="1.5"/>
    <path d="M24 5h4a2.5 2.5 0 0 1 2.5 2.5v21A2.5 2.5 0 0 1 28 31h-4" fill="#e9e1cf" stroke="#b5a890" stroke-width="1.4"/>
    <ellipse cx="27.2" cy="8" rx="2.3" ry="1.3" fill="#d4c8b0"/>
    <line x1="10" y1="11" x2="21" y2="11" stroke="#e4dccb" stroke-width="1.3" stroke-linecap="round"/>
    <line x1="10" y1="16" x2="18" y2="16" stroke="#e4dccb" stroke-width="1.3" stroke-linecap="round"/>
  `,
  wall_wainscoting_white: `
    <rect x="5" y="5" width="26" height="26" rx="3" fill="#fafaf8" stroke="#c9c9c2" stroke-width="1.5"/>
    <rect x="5.8" y="17.5" width="24.4" height="12.7" rx="1" fill="#f1f1ed"/>
    <line x1="5" y1="17.5" x2="31" y2="17.5" stroke="#b8b8b0" stroke-width="1.8"/>
    <line x1="5.8" y1="19.1" x2="30.2" y2="19.1" stroke="#ffffff" stroke-width="1"/>
    <rect x="8.2" y="21" width="8" height="6.8" rx="0.8" fill="#fafaf8" stroke="#c7c7bf" stroke-width="1.2"/>
    <rect x="19.8" y="21" width="8" height="6.8" rx="0.8" fill="#fafaf8" stroke="#c7c7bf" stroke-width="1.2"/>
  `,

  // ================= 2. 바닥 (기본 그레이 · 신규 6종은 실제 WebP 텍스처 이미지 사용) =================
  classic_gray: `
    <rect x="5" y="5" width="26" height="26" rx="3" fill="#aeb5c0" stroke="#6e7785" stroke-width="1.5"/>
    <line x1="18" y1="5.5" x2="18" y2="30.5" stroke="#8c95a3" stroke-width="1.1"/>
    <line x1="5.5" y1="18" x2="30.5" y2="18" stroke="#8c95a3" stroke-width="1.1"/>
    <path d="M8 9l4 4M22 22l4 4" stroke="#d4dae3" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
  `,

  // ================= 3. 조명 (2종 · 3D GLB 레일 조명 아이콘) =================
  gallery_warm: `
    <rect x="5" y="8" width="26" height="3" rx="1.5" fill="#e5e7eb" stroke="#9ca3af" stroke-width="1.2"/>
    <line x1="10" y1="11" x2="10" y2="14" stroke="#9ca3af" stroke-width="1.4"/>
    <line x1="18" y1="11" x2="18" y2="14" stroke="#9ca3af" stroke-width="1.4"/>
    <line x1="26" y1="11" x2="26" y2="14" stroke="#9ca3af" stroke-width="1.4"/>
    <rect x="7.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#ffffff" stroke="#9ca3af" stroke-width="1.2"/>
    <rect x="15.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#ffffff" stroke="#9ca3af" stroke-width="1.2"/>
    <rect x="23.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#ffffff" stroke="#9ca3af" stroke-width="1.2"/>
    <polygon points="8,19 12,19 14,29 6,29" fill="#fef3c7" opacity="0.85"/>
    <polygon points="16,19 20,19 22,29 14,29" fill="#fef3c7" opacity="0.85"/>
    <polygon points="24,19 28,19 30,29 22,29" fill="#fef3c7" opacity="0.85"/>
  `,
  light_track_black: `
    <rect x="5" y="8" width="26" height="3" rx="1.5" fill="#18181b" stroke="#09090b" stroke-width="1.2"/>
    <line x1="10" y1="11" x2="10" y2="14" stroke="#27272a" stroke-width="1.4"/>
    <line x1="18" y1="11" x2="18" y2="14" stroke="#27272a" stroke-width="1.4"/>
    <line x1="26" y1="11" x2="26" y2="14" stroke="#27272a" stroke-width="1.4"/>
    <rect x="7.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#1f1f23" stroke="#09090b" stroke-width="1.2"/>
    <rect x="15.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#1f1f23" stroke="#09090b" stroke-width="1.2"/>
    <rect x="23.8" y="13.5" width="4.4" height="5" rx="1.2" fill="#1f1f23" stroke="#09090b" stroke-width="1.2"/>
    <polygon points="8,19 12,19 14,29 6,29" fill="#fef3c7" opacity="0.78"/>
    <polygon points="16,19 20,19 22,29 14,29" fill="#fef3c7" opacity="0.78"/>
    <polygon points="24,19 28,19 30,29 22,29" fill="#fef3c7" opacity="0.78"/>
  `,

  // ================= 4. 가구 (7종 · 3D GLB 가구 아이콘) =================
  furniture_table_4p_wood: `
    <rect x="4.5" y="13.5" width="27" height="4.2" rx="1.2" fill="#5e3922" stroke="#361c0e" stroke-width="1.3"/>
    <line x1="6.5" y1="15.5" x2="29.5" y2="15.5" stroke="#7c4e30" stroke-width="0.9" opacity="0.7"/>
    <rect x="7.2" y="17.7" width="2.8" height="10.8" rx="0.7" fill="#472816"/>
    <rect x="26" y="17.7" width="2.8" height="10.8" rx="0.7" fill="#472816"/>
    <rect x="11.5" y="17.7" width="2" height="8.5" rx="0.5" fill="#3a2011" opacity="0.65"/>
    <rect x="22.5" y="17.7" width="2" height="8.5" rx="0.5" fill="#3a2011" opacity="0.65"/>
  `,
  furniture_table_2p_wood: `
    <rect x="8.5" y="13.5" width="19" height="4.2" rx="1.2" fill="#5e3922" stroke="#361c0e" stroke-width="1.3"/>
    <rect x="10.5" y="17.7" width="2.8" height="10.8" rx="0.7" fill="#472816"/>
    <rect x="22.7" y="17.7" width="2.8" height="10.8" rx="0.7" fill="#472816"/>
    <line x1="13.3" y1="20.2" x2="22.7" y2="20.2" stroke="#3a2011" stroke-width="1.3"/>
  `,
  furniture_table_2p_round: `
    <ellipse cx="18" cy="14.5" rx="11.5" ry="3.6" fill="#f3efe7" stroke="#c8bfb0" stroke-width="1.4"/>
    <line x1="13.2" y1="17.6" x2="11.2" y2="28.8" stroke="#b57d49" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="22.8" y1="17.6" x2="24.8" y2="28.8" stroke="#b57d49" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="18" y1="18.1" x2="18" y2="27.5" stroke="#9d6a3a" stroke-width="1.7" stroke-linecap="round"/>
  `,
  furniture_chair_wood: `
    <rect x="11" y="7" width="14" height="10" rx="2" fill="#5e3922" stroke="#361c0e" stroke-width="1.3"/>
    <rect x="13.2" y="9.5" width="9.6" height="5" rx="1" fill="#f7f4ec" opacity="0.18"/>
    <rect x="10" y="17.5" width="16" height="3.2" rx="1" fill="#6b4228" stroke="#361c0e" stroke-width="1.2"/>
    <line x1="12" y1="20.7" x2="11.4" y2="29.5" stroke="#472816" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="24" y1="20.7" x2="24.6" y2="29.5" stroke="#472816" stroke-width="2.1" stroke-linecap="round"/>
  `,
  furniture_stool_wood_round: `
    <ellipse cx="18" cy="14.5" rx="8.8" ry="3" fill="#cb945e" stroke="#8a5a30" stroke-width="1.3"/>
    <line x1="13.5" y1="17.2" x2="11.2" y2="28.5" stroke="#a67242" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="22.5" y1="17.2" x2="24.8" y2="28.5" stroke="#a67242" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="18" y1="17.5" x2="18" y2="27.2" stroke="#8f5f34" stroke-width="1.8" stroke-linecap="round"/>
    <line x1="12.6" y1="23.2" x2="23.4" y2="23.2" stroke="#8f5f34" stroke-width="1.4"/>
  `,
  furniture_bookshelf_ivory: `
    <rect x="8" y="5.5" width="20" height="25" rx="1.6" fill="#f4eee2" stroke="#c3b49b" stroke-width="1.6"/>
    <line x1="8.5" y1="13.5" x2="27.5" y2="13.5" stroke="#cbbba1" stroke-width="1.5"/>
    <line x1="8.5" y1="21.5" x2="27.5" y2="21.5" stroke="#cbbba1" stroke-width="1.5"/>
    <rect x="10.5" y="8" width="2.8" height="4.8" rx="0.4" fill="#b7a48c"/>
    <rect x="14" y="8.6" width="2.8" height="4.2" rx="0.4" fill="#8b968a"/>
    <circle cx="22.5" cy="10.6" r="2" fill="#d3b495"/>
    <rect x="11" y="16" width="5.2" height="4.6" rx="0.5" fill="#d9cbb7"/>
    <rect x="19" y="15.5" width="3" height="5.2" rx="0.4" fill="#9a8b7a"/>
    <rect x="22.5" y="16.5" width="2.6" height="4.2" rx="0.4" fill="#c59c7e"/>
    <rect x="11.5" y="24" width="6.5" height="4.5" rx="0.6" fill="#d7c8b2"/>
    <circle cx="22.5" cy="26.3" r="2.1" fill="#b2a592"/>
  `,
  furniture_sofa_fabric_ivory: `
    <rect x="6.5" y="11" width="23" height="9.5" rx="2.8" fill="#efe7da" stroke="#b9a890" stroke-width="1.4"/>
    <line x1="18" y1="11.5" x2="18" y2="20" stroke="#cfc1ab" stroke-width="1.1"/>
    <rect x="4.8" y="16.5" width="3.8" height="9" rx="1.5" fill="#e5dac8" stroke="#b9a890" stroke-width="1.2"/>
    <rect x="27.4" y="16.5" width="3.8" height="9" rx="1.5" fill="#e5dac8" stroke="#b9a890" stroke-width="1.2"/>
    <rect x="8.4" y="18.8" width="19.2" height="6.8" rx="1.4" fill="#f6f0e6" stroke="#b9a890" stroke-width="1.3"/>
    <line x1="9" y1="25.8" x2="8.5" y2="29.2" stroke="#b07b49" stroke-width="2" stroke-linecap="round"/>
    <line x1="27" y1="25.8" x2="27.5" y2="29.2" stroke="#b07b49" stroke-width="2" stroke-linecap="round"/>
  `,

  // ================= 5. 소품 (2종 · 3D GLB 소품 아이콘) =================
  light_floor_stand: `
    <ellipse cx="22.5" cy="29.2" rx="5.2" ry="1.6" fill="#8b6e55" stroke="#5d4634" stroke-width="1.1"/>
    <path d="M22.5 28.5V10.5c0-3.2-2.2-4.6-5.2-4.6-2.4 0-4.2 1.4-4.5 3.6" fill="none" stroke="#8b6e55" stroke-width="2" stroke-linecap="round"/>
    <path d="M8.5 14.5c0-3 1.9-5.2 4.3-5.2s4.3 2.2 4.3 5.2Z" fill="#f7f4ec" stroke="#b5aa98" stroke-width="1.2"/>
    <polygon points="9.2,14.8 16.4,14.8 18.2,22 7.4,22" fill="#fde68a" opacity="0.48"/>
  `,
  light_sign_artpop: `
    <rect x="4.5" y="11" width="27" height="14" rx="2.8" fill="#181517" stroke="#ec4899" stroke-width="1.8"/>
    <text x="18" y="20.5" text-anchor="middle" font-size="6.8" font-weight="900" letter-spacing="0.4" font-family="ui-sans-serif, system-ui, sans-serif" fill="#fde68a">ARTPOP</text>
  `,
};

export const CUBE_DECOR_IMAGE_ICON_URLS: Record<string, string> = {
  wall_brown: '/textures/walls/ARTPOP_WALL_BROWN.webp',
  wall_gray: '/textures/walls/ARTPOP_WALL_GRAY.webp',
  wall_white: '/textures/walls/ARTPOP_WALL_WHITE.webp',
  wall_black: '/textures/walls/ARTPOP_WALL_BLACK.webp',
  floor_black: '/textures/floors/ARTPOP_FLOOR_BLACK.webp',
  floor_brown: '/textures/floors/ARTPOP_FLOOR_BROWN.webp',
  floor_ivory: '/textures/floors/ARTPOP_FLOOR_IVORY.webp',
  floor_white: '/textures/floors/ARTPOP_FLOOR_WHITE.webp',
  floor_herringbone_brick: '/textures/floors/ARTPOP_FLOOR_HERRINGBONE_BRICK.webp',
  floor_herringbone_wood: '/textures/floors/ARTPOP_FLOOR_HERRINGBONE_WOOD.webp',
  floor_terrazzo: '/textures/floors/ARTPOP_FLOOR_TERRAZZO.webp',
};

export const CubeDecorItemIcon: React.FC<{ id: string; fallbackEmoji?: string }> = React.memo(
  ({ id, fallbackEmoji }) => {
    const imgUrl = CUBE_DECOR_IMAGE_ICON_URLS[id];
    if (imgUrl) {
      return (
        <img
          src={imgUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="w-7 h-7 rounded-md object-cover border border-black/20 shadow-2xs block"
        />
      );
    }
    const inner = CUBE_DECOR_ICON_SVG_INNER[id];
    if (!inner) {
      return <span className="text-2xl leading-none">{fallbackEmoji || '✨'}</span>;
    }
    return (
      <svg
        viewBox="0 0 36 36"
        width="30"
        height="30"
        className="w-[30px] h-[30px] block"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: inner }}
      />
    );
  }
);
CubeDecorItemIcon.displayName = 'CubeDecorItemIcon';
