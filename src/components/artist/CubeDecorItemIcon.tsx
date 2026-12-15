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

  // ================= 3. 조명 (7종 · 실제 조명 기구 아이콘) =================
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
  sunlit_morning: `
    <rect x="10" y="6" width="16" height="3.2" rx="1.5" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2"/>
    <path d="M12 9.2h12a6 6 0 0 1-12 0Z" fill="#fef9c3" stroke="#eab308" stroke-width="1.3"/>
    <line x1="18" y1="19" x2="18" y2="28" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/>
    <line x1="12" y1="18" x2="8.5" y2="25.5" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/>
    <line x1="24" y1="18" x2="27.5" y2="25.5" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/>
  `,
  sunset_amber: `
    <rect x="5" y="8" width="26" height="3" rx="1.5" fill="#d4af5a" stroke="#926324" stroke-width="1.2"/>
    <rect x="8.5" y="12.5" width="4.4" height="4.8" rx="1.2" fill="#d4af5a" stroke="#926324" stroke-width="1.1"/>
    <rect x="15.8" y="12.5" width="4.4" height="4.8" rx="1.2" fill="#d4af5a" stroke="#926324" stroke-width="1.1"/>
    <rect x="23.1" y="12.5" width="4.4" height="4.8" rx="1.2" fill="#d4af5a" stroke="#926324" stroke-width="1.1"/>
    <polygon points="8.5,18 13,18 15,29 6.5,29" fill="#fb923c" opacity="0.55"/>
    <polygon points="15.8,18 20.2,18 22.5,29 13.5,29" fill="#f59e0b" opacity="0.65"/>
    <polygon points="23.1,18 27.5,18 29.5,29 21,29" fill="#fb923c" opacity="0.55"/>
  `,
  cozy_cafe: `
    <line x1="6" y1="6" x2="30" y2="6" stroke="#5c4033" stroke-width="1.8" stroke-linecap="round"/>
    <line x1="10.5" y1="6" x2="10.5" y2="16" stroke="#5c4033" stroke-width="1.3"/>
    <line x1="18" y1="6" x2="18" y2="21.5" stroke="#5c4033" stroke-width="1.3"/>
    <line x1="25.5" y1="6" x2="25.5" y2="14.5" stroke="#5c4033" stroke-width="1.3"/>
    <rect x="9" y="14.5" width="3" height="2" rx="0.6" fill="#d4af5a"/>
    <rect x="16.5" y="20" width="3" height="2" rx="0.6" fill="#d4af5a"/>
    <rect x="24" y="13" width="3" height="2" rx="0.6" fill="#d4af5a"/>
    <circle cx="10.5" cy="19.8" r="3.6" fill="#fef08a" stroke="#d97706" stroke-width="1.2"/>
    <circle cx="18" cy="25.8" r="4.1" fill="#fde047" stroke="#d97706" stroke-width="1.2"/>
    <circle cx="25.5" cy="18.3" r="3.4" fill="#fef08a" stroke="#d97706" stroke-width="1.2"/>
  `,
  moonlight_studio: `
    <line x1="18" y1="5" x2="18" y2="12" stroke="#334155" stroke-width="1.6"/>
    <path d="M10 18a8 8 0 0 1 16 0Z" fill="#3b5998" stroke="#1e293b" stroke-width="1.3"/>
    <polygon points="10.5,18.5 25.5,18.5 29.5,30 6.5,30" fill="#93c5fd" opacity="0.5"/>
    <path d="M20.2 21.3a3.3 3.3 0 1 0 0 5.4 2.5 2.5 0 1 1 0-5.4Z" fill="#e0f2fe"/>
  `,
  spotlight_drama: `
    <rect x="5" y="7.5" width="26" height="3" rx="1.5" fill="#1f2937"/>
    <path d="M12 10.5l-2 4.5 5 2 2-4.5Z" fill="#111827"/>
    <path d="M24 10.5l2 4.5-5 2-2-4.5Z" fill="#111827"/>
    <polygon points="10.5,15.5 15,17.2 20,29.5 6.5,29.5" fill="#fde68a" opacity="0.62"/>
    <polygon points="25.5,15.5 21,17.2 16,29.5 29.5,29.5" fill="#fde68a" opacity="0.62"/>
  `,
  fairy_twinkle: `
    <path d="M4 11 Q 18 21 32 11" fill="none" stroke="#6b5845" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="8" cy="15.5" r="2.6" fill="#fef08a" stroke="#d97706" stroke-width="1.1"/>
    <circle cx="13" cy="18.5" r="2.6" fill="#fde047" stroke="#d97706" stroke-width="1.1"/>
    <circle cx="18" cy="20" r="2.8" fill="#fef08a" stroke="#d97706" stroke-width="1.1"/>
    <circle cx="23" cy="18.5" r="2.6" fill="#fde047" stroke="#d97706" stroke-width="1.1"/>
    <circle cx="28" cy="15.5" r="2.6" fill="#fef08a" stroke="#d97706" stroke-width="1.1"/>
    <path d="M18 25v2.5M12 24l-.8 2M24 24l.8 2" stroke="#f59e0b" stroke-width="1.2" stroke-linecap="round"/>
  `,

  // ================= 4. 가구 (7종 · 실제 3D 가구 아이콘) =================
  round_rug: `
    <circle cx="18" cy="18" r="12.5" fill="#efe5d6" stroke="#c7835c" stroke-width="2.2"/>
    <circle cx="18" cy="18" r="8.6" fill="none" stroke="#8ca089" stroke-width="2"/>
    <circle cx="18" cy="18" r="4.8" fill="#f7f1e6" stroke="#d8b48a" stroke-width="1.6"/>
  `,
  gallery_bench: `
    <rect x="5" y="13.5" width="26" height="4.8" rx="1.5" fill="#c79563" stroke="#7c522d" stroke-width="1.3"/>
    <line x1="6.5" y1="15.8" x2="29.5" y2="15.8" stroke="#9c6c40" stroke-width="1"/>
    <rect x="8" y="18.3" width="3.6" height="9.2" rx="0.8" fill="#6b4428"/>
    <rect x="24.4" y="18.3" width="3.6" height="9.2" rx="0.8" fill="#6b4428"/>
    <line x1="11.6" y1="22.5" x2="24.4" y2="22.5" stroke="#6b4428" stroke-width="1.8"/>
  `,
  easel_canvas: `
    <line x1="18" y1="6" x2="10.5" y2="30" stroke="#9b6b43" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="18" y1="6" x2="25.5" y2="30" stroke="#9b6b43" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="18" y1="8" x2="18" y2="28" stroke="#7a512f" stroke-width="1.8" stroke-linecap="round"/>
    <rect x="11" y="9.5" width="14" height="14" rx="1.2" fill="#faf4ea" stroke="#8c5e34" stroke-width="1.4"/>
    <circle cx="15.5" cy="15" r="2.6" fill="#e07a5f"/>
    <rect x="17" y="16.5" width="4.5" height="4.5" fill="#3d5a80"/>
    <circle cx="20.5" cy="13.5" r="1.6" fill="#f2cc8f"/>
    <rect x="9.5" y="23.2" width="17" height="2" rx="0.8" fill="#6b4428"/>
  `,
  wood_bookshelf: `
    <rect x="7" y="6" width="22" height="24" rx="1.5" fill="#f6efe5" stroke="#8c5e34" stroke-width="1.8"/>
    <line x1="7.5" y1="14" x2="28.5" y2="14" stroke="#a67547" stroke-width="1.7"/>
    <line x1="7.5" y1="22" x2="28.5" y2="22" stroke="#a67547" stroke-width="1.7"/>
    <rect x="9.5" y="8.2" width="3" height="5.2" rx="0.4" fill="#c2593f"/>
    <rect x="13" y="9" width="2.8" height="4.4" rx="0.4" fill="#3b6978"/>
    <rect x="16.4" y="8" width="3" height="5.4" rx="0.4" fill="#d4a24c"/>
    <rect x="20" y="9.2" width="2.8" height="4.2" rx="0.4" fill="#5c7a58"/>
    <rect x="10" y="16" width="3" height="5.4" rx="0.4" fill="#7c5295"/>
    <rect x="13.5" y="16.8" width="3" height="4.6" rx="0.4" fill="#d88c74"/>
    <rect x="17.2" y="15.8" width="2.8" height="5.6" rx="0.4" fill="#3b6978"/>
    <rect x="21" y="16.8" width="3.5" height="4.6" rx="0.4" fill="#d4a24c"/>
    <rect x="10.5" y="24.4" width="6.5" height="4.2" rx="0.6" fill="#c79563"/>
    <circle cx="23" cy="26.8" r="2.2" fill="#8ca089"/>
  `,
  coffee_table: `
    <ellipse cx="14" cy="18.5" rx="8" ry="2.6" fill="#c79563" stroke="#7c522d" stroke-width="1.3"/>
    <rect x="12.7" y="21" width="2.6" height="7" fill="#6b4428"/>
    <ellipse cx="14" cy="28.3" rx="4.6" ry="1.3" fill="#6b4428"/>
    <rect x="12" y="14.2" width="3.6" height="3.5" rx="0.7" fill="#ffffff" stroke="#8c673f" stroke-width="1"/>
    <path d="M15.6 15.1h1a.8.8 0 0 1 0 1.6h-1" fill="none" stroke="#8c673f" stroke-width="0.9"/>
    <rect x="23" y="13.5" width="7" height="7" rx="1.4" fill="#c79563" stroke="#7c522d" stroke-width="1.2"/>
    <rect x="21.8" y="20.5" width="8.4" height="2.6" rx="1" fill="#f4eee4" stroke="#8c673f" stroke-width="1.1"/>
    <line x1="23.4" y1="23.1" x2="23" y2="28.5" stroke="#6b4428" stroke-width="1.6" stroke-linecap="round"/>
    <line x1="28.6" y1="23.1" x2="29" y2="28.5" stroke="#6b4428" stroke-width="1.6" stroke-linecap="round"/>
  `,
  cozy_sofa: `
    <rect x="7" y="11" width="22" height="10" rx="3" fill="#f4eee4" stroke="#a69580" stroke-width="1.4"/>
    <rect x="10" y="13.5" width="5.5" height="5" rx="1.4" fill="#c56b48" transform="rotate(-8 12.7 16)"/>
    <rect x="20.5" y="13.8" width="5.2" height="4.8" rx="1.4" fill="#8ea48b" transform="rotate(7 23.1 16.2)"/>
    <rect x="5" y="17.5" width="4.2" height="8.5" rx="1.8" fill="#ece3d5" stroke="#a69580" stroke-width="1.3"/>
    <rect x="26.8" y="17.5" width="4.2" height="8.5" rx="1.8" fill="#ece3d5" stroke="#a69580" stroke-width="1.3"/>
    <rect x="8.8" y="19.5" width="18.4" height="6.5" rx="1.5" fill="#f7f2ea" stroke="#a69580" stroke-width="1.3"/>
    <line x1="9" y1="26" x2="9" y2="29" stroke="#6b4428" stroke-width="2" stroke-linecap="round"/>
    <line x1="27" y1="26" x2="27" y2="29" stroke="#6b4428" stroke-width="2" stroke-linecap="round"/>
  `,
  arched_window: `
    <path d="M9 28V15a9 9 0 0 1 18 0v13Z" fill="#93c5fd" stroke="#9b6b43" stroke-width="2.2"/>
    <circle cx="21.5" cy="13.5" r="2.3" fill="#fef08a"/>
    <ellipse cx="14.5" cy="17.5" rx="3.2" ry="1.4" fill="#ffffff" opacity="0.9"/>
    <line x1="18" y1="6.5" x2="18" y2="28" stroke="#9b6b43" stroke-width="1.6"/>
    <line x1="9.5" y1="18.5" x2="26.5" y2="18.5" stroke="#9b6b43" stroke-width="1.6"/>
    <rect x="7" y="27.5" width="22" height="2.6" rx="1" fill="#7c522d"/>
  `,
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

  // ================= 5. 소품 (7종 · 실제 3D 소품 아이콘) =================
  ceramic_vases: `
    <rect x="6" y="24.5" width="24" height="4.5" rx="1.2" fill="#c79563" stroke="#7c522d" stroke-width="1.3"/>
    <path d="M10.5 11h3l1.2 13.5H9.3Z" fill="#c56b48" stroke="#8c4227" stroke-width="1.2"/>
    <path d="M16.5 14.5h4l-.6 10h-2.8Z" fill="#f4eee4" stroke="#b3a38f" stroke-width="1.2"/>
    <circle cx="24.8" cy="20.6" r="3.6" fill="#7c9885" stroke="#4d6956" stroke-width="1.2"/>
    <rect x="23.6" y="15.8" width="2.4" height="2" rx="0.5" fill="#7c9885" stroke="#4d6956" stroke-width="1"/>
  `,
  floor_lamp: `
    <ellipse cx="14" cy="29.2" rx="5.5" ry="1.8" fill="#e7e3db" stroke="#9e9689" stroke-width="1.2"/>
    <path d="M14 28V11.5c0-4.2 3.2-5.8 6.4-5.2 2.2.4 3.6 2 3.8 4.2" fill="none" stroke="#c79c3a" stroke-width="2.1" stroke-linecap="round"/>
    <polygon points="21,10.5 27.4,10.5 29,16.5 19.4,16.5" fill="#fff4d2" stroke="#c79c3a" stroke-width="1.3" stroke-linejoin="round"/>
    <polygon points="20,16.8 28.4,16.8 30.2,23.5 18.2,23.5" fill="#fde047" opacity="0.38"/>
  `,
  olive_tree: `
    <path d="M13 22.5h10l-1.4 7.2h-7.2Z" fill="#c56b48" stroke="#8c4227" stroke-width="1.3" stroke-linejoin="round"/>
    <rect x="12" y="21" width="12" height="2.2" rx="0.8" fill="#d47b59" stroke="#8c4227" stroke-width="1.1"/>
    <line x1="18" y1="21" x2="18" y2="12.5" stroke="#6b4428" stroke-width="2.3" stroke-linecap="round"/>
    <circle cx="18" cy="11.5" r="5" fill="#5c7c54"/>
    <circle cx="13.5" cy="13.8" r="3.6" fill="#74946a"/>
    <circle cx="22.5" cy="13.5" r="3.8" fill="#67875e"/>
    <circle cx="18.2" cy="8.2" r="3.4" fill="#7fa174"/>
  `,
  cat_cushion: `
    <rect x="7" y="27" width="22" height="2.8" rx="1" fill="#c79563" stroke="#7c522d" stroke-width="1.2"/>
    <rect x="12" y="13" width="3.6" height="14" rx="1" fill="#d4b996" stroke="#997952" stroke-width="1.2"/>
    <line x1="12.3" y1="16.5" x2="15.3" y2="16.5" stroke="#b0916a" stroke-width="1"/>
    <line x1="12.3" y1="20" x2="15.3" y2="20" stroke="#b0916a" stroke-width="1"/>
    <line x1="12.3" y1="23.5" x2="15.3" y2="23.5" stroke="#b0916a" stroke-width="1"/>
    <rect x="8" y="9.5" width="11.5" height="3.8" rx="1.8" fill="#f4eee4" stroke="#a69580" stroke-width="1.2"/>
    <ellipse cx="22.5" cy="25" rx="5.2" ry="2.4" fill="#f4c8a4" stroke="#c48a5c" stroke-width="1.2"/>
    <path d="M11.2 9.5l.8-2.2 1.6 1.7h2l1.6-1.7.8 2.2" fill="#e0a97d" stroke="#8c5e34" stroke-width="0.9" stroke-linejoin="round"/>
  `,
  vinyl_turntable: `
    <rect x="6" y="15" width="24" height="11.5" rx="1.6" fill="#6b4428" stroke="#472a16" stroke-width="1.3"/>
    <line x1="9" y1="26.5" x2="8.5" y2="29.8" stroke="#c79c3a" stroke-width="1.8" stroke-linecap="round"/>
    <line x1="27" y1="26.5" x2="27.5" y2="29.8" stroke="#c79c3a" stroke-width="1.8" stroke-linecap="round"/>
    <rect x="8.5" y="11" width="19" height="4.2" rx="1" fill="#c79563" stroke="#7c522d" stroke-width="1.2"/>
    <circle cx="16.2" cy="11.2" r="5" fill="#18181b" stroke="#3f3f46" stroke-width="1"/>
    <circle cx="16.2" cy="11.2" r="1.8" fill="#e11d48"/>
    <line x1="24.5" y1="9" x2="20.5" y2="12.8" stroke="#d4af5a" stroke-width="1.6" stroke-linecap="round"/>
  `,
  sculpture_bust: `
    <rect x="12" y="17.5" width="12" height="12.2" rx="1" fill="#f4f1eb" stroke="#b5ada0" stroke-width="1.4"/>
    <line x1="12" y1="20.2" x2="24" y2="20.2" stroke="#d9d2c5" stroke-width="1.1"/>
    <path d="M18 6.8c3.6 0 5.5 2.5 4.2 5.2-1 2-3.2 2.4-4.2 4.8-1-2.4-3.2-2.8-4.2-4.8-1.3-2.7.6-5.2 4.2-5.2Z" fill="#dfbe83" stroke="#997435" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="18" cy="11.5" r="1.7" fill="#fffaf0" stroke="#997435" stroke-width="1"/>
  `,
  neon_art_sign: `
    <rect x="4.5" y="10.5" width="27" height="15" rx="4" fill="#1f1827" stroke="#f472b6" stroke-width="2"/>
    <text x="18" y="20.8" text-anchor="middle" font-size="8.6" font-weight="900" font-family="ui-sans-serif, system-ui, sans-serif" fill="#fde68a">ART</text>
    <circle cx="8" cy="14" r="1" fill="#38bdf8"/>
    <circle cx="28" cy="22" r="1" fill="#38bdf8"/>
  `,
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
