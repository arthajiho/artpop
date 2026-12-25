'use client';

import React, { useState, useRef, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Artwork, Artist, SponsorItemType } from '@/types';
import { SPONSOR_ITEMS } from '@/lib/mockData';
import { useUser } from '@/context/UserContext';
import { addSponsorshipRecord } from '@/lib/supabase';
import {
  getDefaultLpDataUrl,
  isMusicArtworkItem,
  parseMusicLink,
} from '@/lib/musicArtwork';

interface ArtworkModalProps {
  artwork?: Artwork | null;
  artist: Artist;
  onClose: () => void;
  onSponsorshipSuccess: (updatedArtwork?: Artwork, createdRecord?: import('@/types').SponsorshipRecord) => void;
}

export const ArtworkModal: React.FC<ArtworkModalProps> = React.memo(({
  artwork,
  artist,
  onClose,
  onSponsorshipSuccess,
}) => {
  const { user, deductDiamonds, playSfx } = useUser();

  const isRoomGiftMode = !artwork || Boolean(artist.isUserRoom);
  const [selectedItem, setSelectedItem] = useState<SponsorItemType>(isRoomGiftMode ? 'postit' : 'bouquet');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Artwork zoom, pan & fullscreen inspection state
  const [artZoom, setArtZoom] = useState<number>(1);
  const [artPan, setArtPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanningArt, setIsPanningArt] = useState(false);
  const [isFullscreenArt, setIsFullscreenArt] = useState(false);
  const panOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, []);

  const clampZoomVal = (z: number) => Math.max(1, Math.min(4, Number(z.toFixed(2))));

  const applyZoom = (nextZoom: number) => {
    const clamped = clampZoomVal(nextZoom);
    if (clamped <= 1.02) {
      setArtZoom(1);
      setArtPan({ x: 0, y: 0 });
    } else {
      const maxPan = 280 * (clamped - 1);
      setArtZoom(clamped);
      setArtPan((prev) => ({
        x: Math.max(-maxPan, Math.min(maxPan, prev.x)),
        y: Math.max(-maxPan, Math.min(maxPan, prev.y)),
      }));
    }
  };

  const resetArtZoom = () => {
    setArtZoom(1);
    setArtPan({ x: 0, y: 0 });
    setIsPanningArt(false);
  };

  const toggleQuickZoom = () => {
    playSfx('click');
    if (artZoom > 1.05) resetArtZoom();
    else applyZoom(2.2);
  };

  const handleArtWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    applyZoom(artZoom + (e.deltaY < 0 ? 0.25 : -0.25));
  };

  const startArtPan = (e: React.MouseEvent) => {
    if (e.button !== 0 || artZoom <= 1.02) return;
    setIsPanningArt(true);
    panOriginRef.current = { x: e.clientX - artPan.x, y: e.clientY - artPan.y };
  };

  useEffect(() => {
    if (!isPanningArt) return;
    const onMove = (e: MouseEvent) => {
      const maxPan = 300 * (artZoom - 1);
      setArtPan({
        x: Math.max(-maxPan, Math.min(maxPan, e.clientX - panOriginRef.current.x)),
        y: Math.max(-maxPan, Math.min(maxPan, e.clientY - panOriginRef.current.y)),
      });
    };
    const onUp = () => setIsPanningArt(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isPanningArt, artZoom]);

  const currentSponsorItem = SPONSOR_ITEMS.find((item) => item.id === selectedItem)!;
  const isOwnArtist = Boolean(
    user &&
      ((artist.userId && user.id === artist.userId) ||
        (user.artistId && user.artistId === artist.id))
  );

  // Trigger confetti particle explosion
  const triggerConfetti = () => {
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#f43f5e', '#ec4899', '#8b5cf6', '#10b981', '#f59e0b'],
      });
    } catch (e) {
      console.warn('Confetti error', e);
    }
  };

  const handleSponsor = async () => {
    if (isSubmitting) return;
    if (!user) {
      setErrorMessage('로그인이 필요합니다.');
      return;
    }
    if (isOwnArtist) {
      return;
    }

    const curDiamonds = user.diamonds ?? 100;
    if (curDiamonds < currentSponsorItem.cost) {
      setErrorMessage(
        `다이아가 부족합니다. 상단 바에서 다이아 무료 충전(+충전)을 눌러주세요! (필요: 💎 ${currentSponsorItem.cost.toLocaleString()} D)`
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const deducted = deductDiamonds(currentSponsorItem.cost);
      if (!deducted) {
        setErrorMessage('다이아 차감에 실패했습니다.');
        return;
      }

      playSfx('gift');
      triggerConfetti();

      // Save record optimistically to LocalStorage + Realtime Broadcast (<5ms) with background Supabase persist
      const createdRecord = await addSponsorshipRecord(
        artist.id,
        artwork?.id || '',
        artwork?.title || artist.buildingName,
        user.nickname,
        selectedItem,
        currentSponsorItem.emoji,
        message,
        artwork?.wall || 'north',
        artwork?.wallPosition || 0
      );

      const updatedArtwork: Artwork | undefined = artwork
        ? {
            ...artwork,
            sponsorshipCount: {
              ...artwork.sponsorshipCount,
              [selectedItem]: (artwork.sponsorshipCount[selectedItem] || 0) + 1,
            },
          }
        : undefined;

      setSuccessNotice(
        selectedItem === 'postit'
          ? `${currentSponsorItem.emoji} '${artist.buildingName}' 벽면에 응원 포스트잇이 붙었습니다! (48시간 전시 · 방명록 영구 보관)`
          : `${currentSponsorItem.emoji} '${artist.buildingName}'에 '${currentSponsorItem.name}'이(가) 배치되었습니다! (48시간 전시 · 방명록 영구 보관)`
      );
      setMessage('');
      onSponsorshipSuccess(updatedArtwork, createdRecord);

      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => {
        noticeTimerRef.current = null;
        setSuccessNotice(null);
      }, 4000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isMusicTrack = !isRoomGiftMode && isMusicArtworkItem(artwork, artist);
  const parsedMusicLink =
    isMusicTrack && artwork?.musicUrl ? parseMusicLink(artwork.musicUrl) : null;
  const resolvedMusicUrl = parsedMusicLink?.ok ? parsedMusicLink.url : artwork?.musicUrl?.trim() || '';
  const resolvedMusicPlatform =
    artwork?.musicPlatform || parsedMusicLink?.platform || undefined;
  const displayImgUrl =
    artwork?.imageUrl ||
    (isMusicTrack
      ? getDefaultLpDataUrl()
      : 'https://images.unsplash.com/photo-1513694203232-719a280e022f?q=80&w=1000&auto=format&fit=crop');

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/80 animate-fadeIn">
      {/* Modal Container */}
      <div className="relative w-[96vw] max-w-6xl max-h-[94vh] bg-white rounded-3xl shadow-2xl overflow-y-auto md:overflow-hidden flex flex-col md:flex-row border border-[#dfd4c5]">
        {/* Close Button */}
        <button
          onClick={() => {
            playSfx('click');
            resetArtZoom();
            setIsFullscreenArt(false);
            onClose();
          }}
          className="absolute top-4 right-4 z-30 w-9 h-9 rounded-full bg-white text-stone-600 hover:text-black flex items-center justify-center shadow-md transition-colors"
        >
          ✕
        </button>

        {/* Left Side: Large Artwork Viewer with Zoom, Pan & Fullscreen */}
        <div
          onWheel={isMusicTrack ? undefined : handleArtWheel}
          onMouseDown={isMusicTrack ? undefined : startArtPan}
          onDoubleClick={isMusicTrack ? undefined : toggleQuickZoom}
          style={{
            cursor: isMusicTrack
              ? 'default'
              : isPanningArt
              ? 'grabbing'
              : artZoom > 1.02
              ? 'grab'
              : 'zoom-in',
          }}
          className="md:w-[58%] lg:w-[60%] bg-[#141210] flex items-center justify-center p-3 sm:p-6 md:p-7 relative group overflow-hidden min-h-[200px] sm:min-h-[260px] md:min-h-[640px] flex-shrink-0 select-none"
        >
          <div className="absolute inset-0 bg-radial from-amber-500/10 via-transparent to-transparent opacity-80 pointer-events-none" />

          {/* Floating Zoom & Inspection Toolbar (hidden for LP music tracks) */}
          {!isMusicTrack && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute top-3.5 left-3.5 z-20 flex flex-wrap items-center gap-1.5 bg-black/85 px-2.5 py-1.5 rounded-2xl border border-white/15 text-white text-[11px] font-semibold"
            >
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  applyZoom(artZoom - 0.4);
                }}
                title="축소"
                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                ➖
              </button>
              <span className="min-w-[40px] text-center font-mono text-amber-300">
                {Math.round(artZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  applyZoom(artZoom + 0.4);
                }}
                title="확대"
                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                ➕
              </button>
              <button
                type="button"
                onClick={toggleQuickZoom}
                className="px-2 py-1 rounded-lg bg-amber-500/85 hover:bg-amber-500 text-stone-950 font-bold transition-colors"
              >
                {artZoom > 1.05 ? '1x 원래크기' : '🔍 2x 확대'}
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  resetArtZoom();
                }}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/25 transition-colors"
              >
                초기화
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setIsFullscreenArt(true);
                }}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/30 transition-colors"
              >
                ⛶ 전체화면
              </button>
            </div>
          )}

          <div
            style={{
              transform: `translate(${artPan.x}px, ${artPan.y}px) scale(${artZoom})`,
              transition: isPanningArt ? 'none' : 'transform 0.14s ease-out',
            }}
            className="relative flex items-center justify-center max-w-full max-h-full"
          >
            {isMusicTrack ? (
              <div
                className="relative w-[220px] h-[220px] sm:w-[300px] sm:h-[300px] md:w-[420px] md:h-[420px] rounded-full shadow-2xl flex items-center justify-center overflow-hidden border-[3px] border-white/15 select-none pointer-events-none"
                style={{
                  background:
                    'repeating-radial-gradient(circle at center, #111113 0px, #111113 3px, #1f1f23 4px, #121215 6px)',
                }}
              >
                {/* Vinyl specular light sheen */}
                <div
                  className="absolute inset-0 rounded-full pointer-events-none"
                  style={{
                    background:
                      'conic-gradient(from -45deg, rgba(255,255,255,0.16) 0deg 35deg, transparent 55deg 180deg, rgba(255,255,255,0.12) 180deg 215deg, transparent 235deg 360deg)',
                  }}
                />
                {artwork?.imageUrl ? (
                  <div className="relative z-10 w-[62%] h-[62%] rounded-full overflow-hidden border-2 border-white/30 shadow-inner bg-black">
                    <img
                      src={artwork.imageUrl}
                      alt={artwork?.title || artist.buildingName}
                      crossOrigin="anonymous"
                      decoding="async"
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div
                    className={`relative z-10 w-[40%] h-[40%] rounded-full border-2 border-amber-100/60 shadow-inner flex flex-col items-center justify-center px-3 text-center text-white ${
                      resolvedMusicPlatform === 'youtube'
                        ? 'bg-gradient-to-br from-red-500 via-red-600 to-red-900'
                        : resolvedMusicPlatform === 'soundcloud'
                        ? 'bg-gradient-to-br from-orange-400 via-orange-500 to-orange-800'
                        : 'bg-gradient-to-br from-amber-400 via-amber-600 to-amber-900'
                    }`}
                  >
                    <span className="text-[9px] sm:text-[10px] font-extrabold tracking-widest uppercase opacity-90">
                      ART POP LP
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold truncate max-w-full mt-1">
                      {artwork?.title?.trim() || '무제'}
                    </span>
                    <span className="text-[9px] sm:text-[10px] opacity-85 truncate max-w-full mt-0.5">
                      {artist.nickname || artist.name}
                    </span>
                  </div>
                )}
                {/* Center LP spindle hole */}
                <div className="absolute z-20 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#181718] border border-white/35 flex items-center justify-center">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#f3efe8]" />
                </div>
              </div>
            ) : (
              <div className="relative shadow-2xl overflow-hidden bg-black">
                <img
                  src={displayImgUrl}
                  alt={artwork?.title || artist.buildingName}
                  crossOrigin="anonymous"
                  decoding="async"
                  draggable={false}
                  className="max-h-[30vh] sm:max-h-[42vh] md:max-h-[76vh] max-w-full w-auto object-contain select-none pointer-events-none"
                />
              </div>
            )}
          </div>

          {!isMusicTrack && (
            <div className="absolute bottom-3.5 right-3.5 hidden sm:block text-[10px] px-2.5 py-1 rounded-full bg-black/65 text-neutral-300 border border-white/10 pointer-events-none">
              휠·더블클릭 확대 / 확대 시 드래그 이동
            </div>
          )}
          <div className="absolute bottom-3.5 left-3.5 text-[11px] px-2.5 py-1 rounded-full bg-black/85 text-neutral-200 border border-white/15 font-mono pointer-events-none">
            {artwork
              ? `${artwork.wall === 'north' ? '북쪽 벽면' : artwork.wall === 'east' ? '동쪽 벽면' : artwork.wall === 'south' ? '남쪽 벽면' : '서쪽 벽면'} • ${artwork.dimensions}`
              : '🏠 마이룸 큐브 • 방문 선물 & 벽면 포스트잇'}
          </div>
        </div>

        {/* Right Side: Details & Sponsorship Interactive Panel */}
        <div className="md:w-[42%] lg:w-[40%] p-4 sm:p-6 md:p-7 flex flex-col justify-between md:overflow-y-auto md:max-h-[94vh]">
          <div>
            <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-[#8c735e]">
              <span>
                {artist.isUserRoom
                  ? `${artist.nickname || artist.name} 님의 마이룸`
                  : `${artist.nickname || artist.name} 작가`}
              </span>
              {artwork && artwork.year?.trim() && (
                <>
                  <span>•</span>
                  <span>{artwork.year.trim()}</span>
                </>
              )}
            </div>

            {artwork ? (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-[#4a3525] tracking-tight mb-1">
                  {artwork.title?.trim() || '무제'}
                </h2>
                {artwork.medium?.trim() && (
                  <p className="text-xs text-stone-500 font-medium mb-4">
                    {artwork.medium.trim()}
                  </p>
                )}
                {artwork.description?.trim() && (
                  <div className={`bg-[#faf6f0] rounded-2xl p-4 border border-[#e8ded1] ${isMusicTrack && resolvedMusicUrl ? 'mb-4' : 'mb-5'}`}>
                    <h4 className="text-[11px] font-semibold text-[#8c735e] uppercase tracking-wider mb-1">
                      {isMusicTrack ? '곡 소개' : '작품 설명'}
                    </h4>
                    <p className="text-xs sm:text-sm text-stone-700 leading-relaxed font-serif">
                      &ldquo;{artwork.description.trim()}&rdquo;
                    </p>
                  </div>
                )}
                {isMusicTrack && resolvedMusicUrl && (
                  <div className="mb-5 p-3.5 rounded-2xl bg-[#f7f2ea] border border-[#e3d2b9] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white ${
                          resolvedMusicPlatform === 'youtube'
                            ? 'bg-red-600'
                            : resolvedMusicPlatform === 'soundcloud'
                            ? 'bg-orange-500'
                            : 'bg-[#7c4f24]'
                        }`}
                      >
                        {resolvedMusicPlatform === 'youtube'
                          ? 'YouTube'
                          : resolvedMusicPlatform === 'soundcloud'
                          ? 'SoundCloud'
                          : 'LP 음악'}
                      </span>
                      <span className="text-[10px] font-semibold text-[#8c735e]">
                        음원 링크
                      </span>
                    </div>
                    <a
                      href={resolvedMusicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => playSfx('click')}
                      className={`w-full py-2.5 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 ${
                        resolvedMusicPlatform === 'youtube'
                          ? 'bg-red-600 hover:bg-red-700'
                          : resolvedMusicPlatform === 'soundcloud'
                          ? 'bg-orange-500 hover:bg-orange-600'
                          : 'bg-[#7c4f24] hover:bg-[#5e3a19]'
                      }`}
                    >
                      <span>
                        {resolvedMusicPlatform === 'youtube'
                          ? 'YouTube에서 음악 듣기'
                          : resolvedMusicPlatform === 'soundcloud'
                          ? 'SoundCloud에서 음악 듣기'
                          : '음악 링크 열기'}
                      </span>
                      <span>↗</span>
                    </a>
                    <a
                      href={resolvedMusicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-[11px] text-[#6b5038] hover:text-[#4a3525] underline break-all"
                    >
                      {resolvedMusicUrl}
                    </a>
                  </div>
                )}
              </>
            ) : (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-[#4a3525] tracking-tight mb-1">
                  {`${artist.buildingName} 방문 선물`}
                </h2>
                {artist.bio?.trim() && (
                  <p className="text-xs text-stone-500 font-medium mb-4">
                    {artist.bio}
                  </p>
                )}
                <div className="bg-[#faf6f0] rounded-2xl p-4 border border-[#e8ded1] mb-5">
                  <h4 className="text-[11px] font-semibold text-[#8c735e] uppercase tracking-wider mb-1">
                    방주인의 인사말
                  </h4>
                  <p className="text-xs sm:text-sm text-stone-700 leading-relaxed font-serif">
                    &ldquo;{artist.statement}&rdquo;
                  </p>
                </div>
              </>
            )}

            {artwork && (
              <div className="mb-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#5c4330] mb-1.5">
                  <span>누적 전달된 후원</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
                  {SPONSOR_ITEMS.map((item) => (
                    <div
                      key={item.id}
                      className="p-1.5 rounded-xl bg-[#faf6f0] border border-[#e8ded1]"
                    >
                      <span className="text-sm leading-none">{item.emoji}</span>
                      <div className="text-[9px] text-stone-500 mt-0.5 truncate">
                        {item.name
                          .replace('응원 ', '')
                          .replace('축하의 ', '')
                          .replace('생명의 ', '')
                          .replace('따뜻한 ', '')
                          .replace('프리미엄 ', '')
                          .replace('축하 ', '')
                          .replace('포근한 ', '')
                          .replace(' 화분', '')}
                      </div>
                      <div className="font-bold text-[11px] text-stone-800">
                        {artwork.sponsorshipCount[item.id] || 0}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sponsorship Selection Section (Hidden for own artist artwork) */}
            {!isOwnArtist && (
            <div className="border-t border-[#e8ded1] pt-3.5">
              {user ? (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-[#4a3525]">
                      🎁 후원 아이템 선택
                    </h3>
                    <span className="text-[11px] text-stone-500">
                      보유 다이아: <strong className="text-sky-700">💎 {(user?.diamonds ?? 100).toLocaleString()} D</strong>
                    </span>
                  </div>

                  {/* Compact 4x2 Item selection grid so all 8 items (incl. 곰인형 & 몬스테라) are immediately visible on mobile */}
                  <div className="grid grid-cols-4 gap-1.5 mb-2.5">
                    {SPONSOR_ITEMS.map((item) => {
                      const isSelected = selectedItem === item.id;
                      const shortLabel = item.name
                        .replace('응원 ', '')
                        .replace('축하의 ', '')
                        .replace('생명의 ', '')
                        .replace('따뜻한 ', '')
                        .replace('프리미엄 ', '')
                        .replace('축하 ', '')
                        .replace('포근한 ', '')
                        .replace(' 화분', '');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setSelectedItem(item.id);
                            setErrorMessage(null);
                          }}
                          className={`flex flex-col items-center justify-center gap-0.5 p-1.5 sm:p-2 rounded-xl border text-center transition-all ${
                            isSelected
                              ? 'border-[#7c4f24] bg-[#7c4f24] text-[#fff9e6] shadow-sm'
                              : 'border-[#e8ded1] bg-[#faf6f0] hover:bg-[#f5efe6] text-stone-800'
                          }`}
                        >
                          <span className="text-lg leading-none">{item.emoji}</span>
                          <div className="text-[10px] sm:text-[11px] font-bold truncate w-full leading-tight">
                            {shortLabel}
                          </div>
                          <div
                            className={`text-[9px] sm:text-[10px] font-mono leading-tight ${
                              isSelected ? 'text-sky-200' : 'text-sky-700'
                            }`}
                          >
                            💎 {item.cost.toLocaleString()}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Encouragement message input */}
                  <div className="relative mb-3">
                    <input
                      type="text"
                      placeholder="작가님께 전할 응원 한마디를 적어주세요"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={60}
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24] text-stone-800 transition-all"
                    />
                  </div>
                </>
              ) : (
                <div className="p-3.5 rounded-xl bg-stone-100 border border-stone-200 text-center text-xs text-stone-600 font-medium mb-2">
                  로그인 없이 입장한 관람객은 작품 감상만 가능하며, 후원은 로그인 후 이용할 수 있습니다.
                </div>
              )}

              {/* Success Notice */}
              {successNotice && (
                <div className="p-3 mb-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs animate-fadeIn">
                  {successNotice}
                </div>
              )}

              {/* Error Notice */}
              {errorMessage && (
                <div className="p-3 mb-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs animate-fadeIn">
                  {errorMessage}
                </div>
              )}
            </div>
            )}
          </div>

          {/* Sponsor Submit Button */}
          {user && !isOwnArtist && (
            <div className="pt-2">
              <button
                onClick={handleSponsor}
                disabled={isSubmitting}
                className="w-full py-4 px-4 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] font-semibold text-xs sm:text-sm shadow-xl active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{currentSponsorItem.emoji}</span>
                <span>
                  {currentSponsorItem.name} 선물하기 (💎 {currentSponsorItem.cost.toLocaleString()} D)
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>

    {isFullscreenArt && (
      <div
        onWheel={handleArtWheel}
        onMouseDown={startArtPan}
        onDoubleClick={toggleQuickZoom}
        style={{
          cursor: isPanningArt ? 'grabbing' : artZoom > 1.02 ? 'grab' : 'zoom-in',
        }}
        className="fixed inset-0 z-[70] bg-black/95 flex flex-col items-center justify-center overflow-hidden select-none"
      >
        <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-1.5 bg-black/85 px-3 py-1.5 rounded-2xl border border-white/15 text-white text-xs font-semibold"
          >
            <span className="font-bold text-amber-200 max-w-[180px] sm:max-w-xs truncate mr-1">
              {artwork ? artwork.title : `${artist.buildingName} 방문 선물`}
            </span>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                applyZoom(artZoom - 0.4);
              }}
              title="축소"
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/25 flex items-center justify-center"
            >
              ➖
            </button>
            <span className="min-w-[44px] text-center font-mono text-amber-300">
              {Math.round(artZoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                applyZoom(artZoom + 0.4);
              }}
              title="확대"
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/25 flex items-center justify-center"
            >
              ➕
            </button>
            <button
              type="button"
              onClick={toggleQuickZoom}
              className="px-2.5 py-1 rounded-lg bg-amber-500/85 hover:bg-amber-500 text-stone-950 font-bold"
            >
              {artZoom > 1.05 ? '1x 원래크기' : '🔍 2x 확대'}
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                resetArtZoom();
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/25"
            >
              초기화
            </button>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              playSfx('click');
              setIsFullscreenArt(false);
            }}
            className="pointer-events-auto px-4 py-2 rounded-2xl bg-white/95 hover:bg-white text-neutral-900 text-xs font-bold shadow-lg flex items-center gap-1.5"
          >
            <span>✕ 전체화면 닫기</span>
          </button>
        </div>

        <div
          style={{
            transform: `translate(${artPan.x}px, ${artPan.y}px) scale(${artZoom})`,
            transition: isPanningArt ? 'none' : 'transform 0.14s ease-out',
          }}
          className="flex items-center justify-center max-w-[94vw] max-h-[86vh]"
        >
          <img
            src={displayImgUrl}
            alt={artwork?.title || artist.buildingName}
            crossOrigin="anonymous"
            decoding="async"
            draggable={false}
            className="max-w-[92vw] max-h-[86vh] w-auto h-auto object-contain rounded-sm shadow-2xl pointer-events-none select-none"
          />
        </div>

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-[11px] px-3 py-1 rounded-full bg-black/70 text-stone-300 border border-white/10 pointer-events-none">
          마우스 휠 또는 버튼으로 최대 400% 확대 · 확대 후 드래그하여 디테일 감상
        </div>
      </div>
    )}
    </>
  );
});
ArtworkModal.displayName = 'ArtworkModal';
