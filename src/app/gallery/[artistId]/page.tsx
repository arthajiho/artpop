'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import {
  Artist,
  Artwork,
  ArtworkFrameStyle,
  ArtworkPlacementDraft,
  CubeDecorConfig,
  CubeDecorPlacement,
  CubeDecorWall,
  SponsorshipRecord,
} from '@/types';
import {
  getCachedSingleArtist,
  getStoredArtists,
  getStoredSponsorships,
  incrementVisitorCount,
  saveArtistsToStorage,
  fetchArtistsFromSupabase,
  fetchSingleArtistFromSupabase,
  invalidateSingleArtistCache,
  fetchSponsorshipsPageFromSupabase,
  SPONSORSHIP_PAGE_LIMIT,
  upsertArtistMetaToSupabase,
  upsertArtworkToSupabase,
  uploadArtworkWebpToSupabaseStorage,
  deleteArtworkImageFromSupabaseStorage,
  isSupabaseConfigured,
  pickRandomRoomTarget,
  subscribeGalleryRealtime,
  subscribeWorldMapRealtime,
  setGlobalOnlineActiveCube,
  normalizeArtistUuid,
  formatSponsorshipDisplayTime,
} from '@/lib/supabase';
import { preloadArtworkImages } from '@/lib/artworkImageCache';
import {
  ARTWORK_GAP_M,
  ARTWORK_MIN_FOOTPRINT_W,
  ARTWORK_VERTICAL_GAP_M,
  clampArtworkWallY,
  resolveGalleryArtworkLayout,
} from '@/lib/artworkWallLayout';
import {
  clampDecorPlacement,
  DECOR_PLACEMENT_SPECS,
  getCubeDecorItemById,
  getDefaultDecorPlacement,
  normalizeCubeDecor,
  resolveDecorPlacement,
} from '@/lib/cubeDecorCatalog';
import { WhiteCube3D } from '@/components/gallery/WhiteCube3D';
import { ArtworkModal } from '@/components/gallery/ArtworkModal';
import { GuestbookDrawer } from '@/components/gallery/GuestbookDrawer';
import {
  CharacterProfileModal,
  CharacterProfileTarget,
} from '@/components/worldmap/CharacterProfileModal';
import { TopRightHudPanel } from '@/components/worldmap/TopRightHudPanel';
import { useUser } from '@/context/UserContext';

// 122KB 스튜디오 모달을 실제 열릴 때만 동적 로드하여 갤러리 초기 로딩 속도 개선
const ArtistStudioModal = dynamic(
  () => import('@/components/artist/ArtistStudioModal').then((m) => m.ArtistStudioModal),
  { ssr: false }
);

const SPONSOR_DISPLAY_META: Record<string, { emoji: string; name: string }> = {
  postit: { emoji: '📝', name: '응원 포스트잇' },
  coffee: { emoji: '☕', name: '따뜻한 라떼' },
  bouquet: { emoji: '💐', name: '축하의 꽃다발' },
  pot: { emoji: '🪴', name: '생명의 화분' },
  paint: { emoji: '🎨', name: '프리미엄 물감' },
  wreath: { emoji: '🏵️', name: '축하 화환' },
  teddy: { emoji: '🧸', name: '포근한 곰인형' },
  monstera: { emoji: '🌿', name: '몬스테라 화분' },
  guestbook: { emoji: '📒', name: '응원 방명록' },
};

// Memoized Top-Left Gallery Header Badge (+ Owner Settings & Artwork Registration Buttons Directly Underneath)
interface GalleryHeaderBadgeProps {
  artist: Artist;
  isOwner: boolean;
  isArtistUser: boolean;
  isDecorPlacementMode: boolean;
  onOpenStudio: (tab?: 'artworks' | 'shop' | 'location') => void;
  onToggleDecorPlacement: () => void;
}

const MemoizedGalleryHeaderBadge = React.memo<GalleryHeaderBadgeProps>(
  ({ artist, isOwner, isArtistUser, isDecorPlacementMode, onOpenStudio, onToggleDecorPlacement }) => {
    const isRegularOwner = artist.isUserRoom || !isArtistUser;
    const displayName = artist.nickname || artist.name;
    const headerTitle = artist.isPlaza || artist.isCafe ? artist.name : displayName;
    const showBuildingSubtitle = Boolean(artist.buildingName && artist.buildingName !== headerTitle);
    return (
      <div className="absolute top-20 left-6 z-30 flex flex-col items-start gap-2 pointer-events-none">
        <div className="bg-white px-5 py-3 rounded-2xl shadow-sm border border-[#e3d7c5]">
          <h1 className="font-bold text-[#4a3525] text-base">
            {headerTitle}
          </h1>
          {showBuildingSubtitle && (
            <p className="text-xs text-[#8c735e] font-medium mt-0.5">{artist.buildingName}</p>
          )}
        </div>

        {isOwner && !artist.isCafe && !artist.isPlaza && (
          <div className="flex flex-col items-start gap-1.5">
            <button
              type="button"
              onClick={() => onOpenStudio('shop')}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-semibold shadow-sm active:scale-95"
            >
              <span>내 큐브 설정</span>
            </button>

            <button
              type="button"
              onClick={onToggleDecorPlacement}
              className={`pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-sm active:scale-95 transition-all ${
                isDecorPlacementMode
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white ring-2 ring-emerald-300/60'
                  : 'bg-white hover:bg-[#faf6f0] text-[#4a3525] border border-[#d8c7b3]'
              }`}
            >
              <span>{isDecorPlacementMode ? '배치 모드 종료' : '가구·소품 배치'}</span>
            </button>

            {!isRegularOwner && (
              <button
                type="button"
                onClick={() => onOpenStudio('artworks')}
                className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-sm active:scale-95"
              >
                <span>작품 등록</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);
MemoizedGalleryHeaderBadge.displayName = 'MemoizedGalleryHeaderBadge';

// Memoized Bottom-Left Floating Action Controls
interface GalleryBottomLeftControlsProps {
  artist: Artist;
  onOpenRoomGift: () => void;
}

const MemoizedGalleryBottomLeftControls = React.memo<GalleryBottomLeftControlsProps>(
  ({ artist, onOpenRoomGift }) => {
    if (!artist.isCafe) return null;
    return (
      <div className="absolute bottom-[198px] left-4 sm:bottom-6 sm:left-6 z-30 flex items-center gap-2 flex-wrap">
        <button
          onClick={onOpenRoomGift}
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-sm active:scale-95"
        >
          <span>📝</span>
          <span>선물 · 포스트잇 남기기</span>
        </button>
      </div>
    );
  }
);
MemoizedGalleryBottomLeftControls.displayName = 'MemoizedGalleryBottomLeftControls';

// Memoized Chat Input Bar (Typing never re-renders GalleryPage or 3D canvas)
interface GalleryChatBarProps {
  chatInputRef: React.MutableRefObject<HTMLInputElement | null>;
  onSendChat: (text: string) => void;
  disabled?: boolean;
}

const MemoizedGalleryChatBar = React.memo<GalleryChatBarProps>(({ chatInputRef, onSendChat, disabled = false }) => {
  const [chatInput, setChatInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const trimmed = chatInput.trim();
    onSendChat(trimmed);
    setChatInput('');
    chatInputRef.current?.blur();
    setTimeout(() => chatInputRef.current?.blur(), 0);
  };

  return (
    <form
      onSubmit={handleSubmit}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-96 z-30 flex items-center gap-2 bg-white px-3 sm:px-3.5 py-2 rounded-2xl shadow-sm border border-[#dfd4c5]"
    >
      <span className="text-sm">💬</span>
      <input
        ref={chatInputRef}
        type="text"
        disabled={disabled}
        value={disabled ? '' : chatInput}
        onChange={(e) => {
          if (!disabled) setChatInput(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Enter') {
            e.stopPropagation();
          }
        }}
        maxLength={40}
        placeholder={disabled ? '로그인 후 채팅을 이용할 수 있습니다.' : '대화를 입력하면 캐릭터 위에 말풍선이 떠요 (Enter)...'}
        className={`flex-1 text-xs bg-transparent outline-none ${
          disabled ? 'text-stone-400 placeholder-stone-400 cursor-not-allowed' : 'text-stone-800 placeholder-stone-400'
        }`}
      />
      <button
        type="submit"
        disabled={disabled}
        className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
          disabled
            ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
            : 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] active:scale-95'
        }`}
      >
        말하기
      </button>
    </form>
  );
});
MemoizedGalleryChatBar.displayName = 'MemoizedGalleryChatBar';

// Memoized Static Space Poster Modal (Cafe / Plaza / Bubble Gallery)
interface CubePosterModalProps {
  isOpen: boolean;
  artist: Artist;
  onClose: () => void;
}

const MemoizedCubePosterModal = React.memo<CubePosterModalProps>(
  ({ isOpen, artist, onClose }) => {
    if (!isOpen) return null;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
        <div className="w-full max-w-md bg-white border border-[#dfd4c5] rounded-3xl p-7 shadow-xl">
          <div className="flex items-start justify-between mb-4 border-b border-[#e8dfd3] pb-3">
            <div>
              <h3 className="text-lg font-bold text-[#292524]">
                {artist.isPlaza || artist.isCafe || artist.isGrand
                  ? artist.name
                  : `${artist.nickname || artist.name} 작가`}
              </h3>
              {artist.buildingName && artist.buildingName !== (artist.nickname || artist.name) && (
                <p className="text-xs text-[#8c735e] mt-0.5">{artist.buildingName}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="text-xs px-2.5 py-1 rounded-lg bg-[#efe6d8] text-[#5e4736] hover:bg-[#e5d8c3]"
            >
              닫기
            </button>
          </div>
          <div className="bg-[#faf6f0] p-4 rounded-2xl border border-[#e8ded1] mb-4">
            <h4 className="text-[11px] font-bold text-[#8c735e] uppercase tracking-wider mb-1">
              {artist.isPlaza
                ? '광장 소개'
                : artist.isCafe
                ? '카페 소개'
                : artist.isGrand
                ? '갤러리 소개'
                : '프로필'}
            </h4>
            <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
              {artist.bio || ''}
            </p>
          </div>
          <div className="mb-6 bg-[#f2ece1] border border-[#e3d2b9] rounded-2xl p-4">
            <h4 className="text-[11px] font-bold text-[#8c735e] uppercase tracking-wider mb-1">
              {artist.isPlaza
                ? '광장 안내 및 환영 인사'
                : artist.isCafe
                ? '카페 안내 및 환영 인사'
                : artist.isGrand
                ? '전시 안내 및 환영 인사'
                : '전시 서문 (Artist Statement)'}
            </h4>
            <p className="text-xs sm:text-sm text-stone-800 leading-relaxed font-serif italic">
              “{artist.statement}”
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-[#7c4f24] text-white text-xs font-semibold hover:bg-[#5e3a19]"
          >
            닫기
          </button>
        </div>
      </div>
    );
  }
);
MemoizedCubePosterModal.displayName = 'MemoizedCubePosterModal';

export default function GalleryPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isGuest, isAuthReady, updateProfile, playSfx } = useUser();

  // 인터넷 창을 닫고 다시 열었을 때(세션 만료) 로그인 창으로 이동
  useEffect(() => {
    if (isAuthReady && !user && !isGuest) {
      router.replace('/');
    }
  }, [isAuthReady, user, isGuest, router]);

  const rawArtistId = params?.artistId as string;
  const artistId = rawArtistId ? normalizeArtistUuid(rawArtistId) : '';

  const [allArtistsList, setAllArtistsList] = useState<Artist[]>(() =>
    typeof window !== 'undefined' ? getStoredArtists() : []
  );
  const [artist, setArtist] = useState<Artist | null>(() => {
    if (typeof window === 'undefined' || !artistId) return null;
    const cachedSingle = getCachedSingleArtist(artistId);
    if (cachedSingle) return cachedSingle;
    const stored = getStoredArtists();
    return stored.find((a) => a.id === artistId || normalizeArtistUuid(a.id) === artistId) || null;
  });
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork | null>(null);
  const [isRoomGiftOpen, setIsRoomGiftOpen] = useState(false);
  const [selectedProp, setSelectedProp] = useState<any | null>(null);
  const [isGuestbookOpen, setIsGuestbookOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioInitialTab, setStudioInitialTab] = useState<'artworks' | 'shop' | 'location'>('artworks');
  const [previewCubeDecor, setPreviewCubeDecor] = useState<CubeDecorConfig | null>(null);
  const [isDecorPlacementMode, setIsDecorPlacementMode] = useState(false);
  const [placementDraftDecor, setPlacementDraftDecor] = useState<CubeDecorConfig | null>(null);
  const [selectedDecorItemId, setSelectedDecorItemId] = useState<string | null>(null);
  const [placementToast, setPlacementToast] = useState<string | null>(null);
  const placementToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [artworkPlacementDraft, setArtworkPlacementDraft] = useState<ArtworkPlacementDraft | null>(null);
  const [reopenArtworkDraft, setReopenArtworkDraft] = useState<ArtworkPlacementDraft | null>(null);
  const [artworkCameraFocusSeq, setArtworkCameraFocusSeq] = useState(0);
  const [isSavingArtworkPlacement, setIsSavingArtworkPlacement] = useState(false);
  const [selectedCharProfile, setSelectedCharProfile] = useState<CharacterProfileTarget | null>(null);
  const [sponsorships, setSponsorships] = useState<SponsorshipRecord[]>(() =>
    typeof window !== 'undefined' && artistId ? getStoredSponsorships(artistId) : []
  );
  const [hasMoreSponsorships, setHasMoreSponsorships] = useState(false);
  const [isLoadingMoreSponsorships, setIsLoadingMoreSponsorships] = useState(false);
  const sponsorshipsNextOffsetRef = useRef(0);
  const sponsorshipsRef = useRef<SponsorshipRecord[]>([]);
  sponsorshipsRef.current = sponsorships;
  const artistRef = useRef<Artist | null>(null);
  artistRef.current = artist;
  const [latestChat, setLatestChat] = useState<{ id: number; text: string } | null>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    const onOpenCharProfile = (ev: Event) => {
      const customEv = ev as CustomEvent<CharacterProfileTarget>;
      if (customEv.detail) {
        setSelectedCharProfile(customEv.detail);
      }
    };
    window.addEventListener('oag-open-char-profile', onOpenCharProfile);
    return () => window.removeEventListener('oag-open-char-profile', onOpenCharProfile);
  }, []);

  // Immediately reflect live profile, nickname, greeting, gallery info, artwork, or decor edits (단일 리스너로 통합)
  useEffect(() => {
    if (!artistId) return;
    const onArtistsUpdated = (ev: Event) => {
      const nextList = getStoredArtists();
      setAllArtistsList(nextList);
      const detailArtist = (ev as CustomEvent<(Artist & { __preserveArtworks?: boolean }) | undefined>).detail;
      if (detailArtist && detailArtist.id === artistId) {
        const { __preserveArtworks, ...cleanDetail } = detailArtist;
        setArtist((prev) => {
          if (!prev) return cleanDetail;
          const keepPrevArtworks =
            Boolean(__preserveArtworks) &&
            (!Array.isArray(cleanDetail.artworks) || cleanDetail.artworks.length === 0) &&
            Array.isArray(prev.artworks) &&
            prev.artworks.length > 0;
          return keepPrevArtworks ? { ...cleanDetail, artworks: prev.artworks } : cleanDetail;
        });
        return;
      }
      const cached = getCachedSingleArtist(artistId);
      const fromList = nextList.find((a) => a.id === artistId) || null;
      const latest = cached || fromList;
      if (!latest) return;
      setArtist((prev) => {
        if (!prev) return latest;
        const cachedArtworks =
          Array.isArray(cached?.artworks) && cached.artworks.length > 0 ? cached.artworks : null;
        const listArtworks =
          Array.isArray(fromList?.artworks) && fromList.artworks.length > 0 ? fromList.artworks : null;
        const mergedArtworks = cachedArtworks || listArtworks || prev.artworks || [];
        return {
          ...prev,
          ...latest,
          artworks: mergedArtworks,
        };
      });
    };
    window.addEventListener('oag-artists-updated', onArtistsUpdated);
    // Keep Search dropdown, Random Room, and Ranking artist lookups live while inside ANY cube
    const unsubGlobalArtists = subscribeWorldMapRealtime(async () => {
      const refreshed = await fetchArtistsFromSupabase(false).catch(() => null);
      if (refreshed && refreshed.length > 0) {
        setAllArtistsList(refreshed);
      }
    });
    return () => {
      window.removeEventListener('oag-artists-updated', onArtistsUpdated);
      unsubGlobalArtists();
    };
  }, [artistId]);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !user) return;
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const activeTag = document.activeElement?.tagName;
      if (
        (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) ||
        (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag))
      ) {
        return;
      }
      if (
        selectedArtwork ||
        isRoomGiftOpen ||
        selectedProp ||
        isGuestbookOpen ||
        isInfoOpen ||
        isExitConfirmOpen ||
        isStudioOpen
      ) {
        return;
      }
      if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      e.preventDefault();
      chatInputRef.current?.focus();
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [
    user,
    selectedArtwork,
    isRoomGiftOpen,
    selectedProp,
    isGuestbookOpen,
    isInfoOpen,
    isExitConfirmOpen,
    isStudioOpen,
  ]);

  const handleSendChat = useCallback(
    (trimmed: string) => {
      if (!user || !trimmed) return;
      playSfx('click');
      setLatestChat({ id: Date.now(), text: trimmed });
    },
    [user, playSfx]
  );

  useEffect(() => {
    if (!artistId) return;
    setPreviewCubeDecor(null);
    setIsDecorPlacementMode(false);
    setPlacementDraftDecor(null);
    setSelectedDecorItemId(null);
    // Reset artwork placement draft (revoking any pending blob URL) and all open modals on room switch
    setArtworkPlacementDraft((prev) => {
      if (prev?.artwork?.imageUrl?.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev.artwork.imageUrl); } catch {}
      }
      return null;
    });
    setReopenArtworkDraft(null);
    setSelectedArtwork(null);
    setIsRoomGiftOpen(false);
    setSelectedProp(null);
    setIsGuestbookOpen(false);
    setIsInfoOpen(false);
    setIsStudioOpen(false);
    let active = true;

    // Prefetch /worldmap so exiting the room is instant
    router.prefetch('/worldmap');

    const allArtists = getStoredArtists();
    setAllArtistsList(allArtists);
    const found = getCachedSingleArtist(artistId) || allArtists.find((a) => a.id === artistId) || null;

    if (found) {
      if (Array.isArray(found.artworks) && found.artworks.length > 0) {
        preloadArtworkImages(found.artworks);
      }
      setArtist(found);
      incrementVisitorCount(artistId);
      const records = getStoredSponsorships(artistId);
      setSponsorships(records);
      if (typeof window !== 'undefined' && window.location.search.includes('studio=1')) {
        setIsStudioOpen(true);
      }
      const curUser = userRef.current;
      const enteredAsOwnArtistCube = Boolean(
        typeof window !== 'undefined' &&
          !found.isUserRoom &&
          !found.isPlaza &&
          !found.isCafe &&
          curUser &&
          (curUser.artistId === found.id || curUser.nickname === found.name || curUser.name === found.name)
      );
      if (enteredAsOwnArtistCube) {
        setGlobalOnlineActiveCube(found.id);
        try {
          const raw = localStorage.getItem('oag_active_artist_cubes_v1');
          const list: string[] = raw ? JSON.parse(raw) : [];
          if (!list.includes(found.id)) {
            list.push(found.id);
            localStorage.setItem('oag_active_artist_cubes_v1', JSON.stringify(list));
          }
        } catch {}
      } else {
        setGlobalOnlineActiveCube(null);
      }
    }

    const enteredOwnerId =
      found &&
      userRef.current &&
      (userRef.current.artistId === found.id ||
        userRef.current.nickname === found.name ||
        userRef.current.name === found.name)
        ? found.id
        : '';

    // Pre-warm the 122KB ArtistStudioModal chunk during idle time when the owner enters their own cube
    let studioPrewarmTimer: ReturnType<typeof setTimeout> | null = null;
    if (enteredOwnerId) {
      studioPrewarmTimer = setTimeout(() => {
        if (!active) return;
        import('@/components/artist/ArtistStudioModal').catch(() => {});
      }, 650);
    }

    // Hydrate single room, sponsorships, and global directory INDEPENDENTLY in parallel
    // so artworks appear the instant single-room query resolves (never blocked by directory or sponsorships!)
    sponsorshipsNextOffsetRef.current = 0;
    setHasMoreSponsorships(false);
    setIsLoadingMoreSponsorships(false);
    let singleArtistResolved: Artist | null = null;
    const singleArtistPromise = fetchSingleArtistFromSupabase(artistId)
      .then((liveFound) => {
        singleArtistResolved = liveFound;
        if (!active || !liveFound) return liveFound;
        if (Array.isArray(liveFound.artworks) && liveFound.artworks.length > 0) {
          preloadArtworkImages(liveFound.artworks);
        }
        setArtist(liveFound);
        // Ensure LIVE presence badge activates even if room wasn't in local cache at mount
        const curU = userRef.current;
        if (
          !liveFound.isUserRoom &&
          !liveFound.isPlaza &&
          !liveFound.isCafe &&
          curU &&
          (curU.artistId === liveFound.id || curU.nickname === liveFound.name || curU.name === liveFound.name)
        ) {
          setGlobalOnlineActiveCube(liveFound.id);
        }
        return liveFound;
      })
      .catch(() => null);

    const mergeFreshSponsorshipPage = (prev: SponsorshipRecord[], records: SponsorshipRecord[]): SponsorshipRecord[] => {
      const now = Date.now();
      const delMap = deletedSponsorIdsRef.current;
      delMap.forEach((expAt, id) => {
        if (now > expAt) delMap.delete(id);
      });
      const recMap = broadcastReceivedAtRef.current;
      recMap.forEach((recvAt, id) => {
        if (now - recvAt > 20000) recMap.delete(id);
      });
      const filteredRecords = records.filter((r) => !delMap.has(r.id));
      const dbIds = new Set(filteredRecords.map((r) => r.id));
      const recentLiveOnly = prev.filter((r) => {
        if (dbIds.has(r.id) || delMap.has(r.id)) return false;
        const localRecvAt = recMap.get(r.id);
        if (typeof localRecvAt === 'number') return now - localRecvAt < 15000;
        const ts = Number(r.createdAtMs || (r.createdAtIso ? Date.parse(r.createdAtIso) : 0));
        return Number.isFinite(ts) && Math.abs(now - ts) < 15000;
      });
      return recentLiveOnly.length > 0 ? [...recentLiveOnly, ...filteredRecords] : filteredRecords;
    };

    fetchSponsorshipsPageFromSupabase(artistId, { offset: 0, limit: SPONSORSHIP_PAGE_LIMIT })
      .then((liveSponsorPage) => {
        if (!active) return;
        setSponsorships((prev) => mergeFreshSponsorshipPage(prev, liveSponsorPage.records));
        setHasMoreSponsorships(liveSponsorPage.hasMore);
        sponsorshipsNextOffsetRef.current = liveSponsorPage.nextOffset;
      })
      .catch(() => {});

    // Defer full directory refresh slightly when this room is already cached so artworks & GLBs get 100% initial bandwidth!
    const runDirectoryRefresh = () => {
      if (!active) return;
      fetchArtistsFromSupabase()
        .then(async (liveDirectory) => {
          if (!active) return;
          setAllArtistsList(liveDirectory);
          const waitedSingle = singleArtistResolved || (await singleArtistPromise);
          if (!active) return;
          if (!waitedSingle) {
            const fromDir = liveDirectory.find((a) => a.id === artistId) || null;
            if (fromDir) {
              if (Array.isArray(fromDir.artworks) && fromDir.artworks.length > 0) {
                preloadArtworkImages(fromDir.artworks);
              }
              setArtist(fromDir);
            } else if (!found) {
              router.push('/worldmap');
            }
          }
        })
        .catch(() => {});
    };
    const dirRefreshTimer = found ? setTimeout(runDirectoryRefresh, 900) : null;
    if (!found) runDirectoryRefresh();

    const mergeIncomingSponsorshipRecord = (incoming: SponsorshipRecord) => {
      if (!active || !incoming || !incoming.id) return;
      deletedSponsorIdsRef.current.delete(incoming.id);
      broadcastReceivedAtRef.current.set(incoming.id, Date.now());
      setSponsorships((prev) => {
        if (prev.some((r) => r.id === incoming.id)) return prev;
        const next = [incoming, ...prev];
        sponsorshipsNextOffsetRef.current = Math.max(
          sponsorshipsNextOffsetRef.current + 1,
          SPONSORSHIP_PAGE_LIMIT
        );
        return next;
      });
    };

    const removeDeletedSponsorshipRecord = (recordId: string) => {
      if (!active || !recordId) return;
      deletedSponsorIdsRef.current.set(recordId, Date.now() + 20000);
      broadcastReceivedAtRef.current.delete(recordId);
      setSponsorships((prev) => prev.filter((r) => r.id !== recordId));
      setSelectedProp((prev: any) => (prev && prev.id === recordId ? null : prev));
    };

    const unsubRealtime = subscribeGalleryRealtime(artistId, {
      onArtistOrArtworkChange: async () => {
        // 해당 갤러리 1건 + 작품만 단건 조회 (전체 작가/작품 테이블 재조회 방지)
        const liveFound = await fetchSingleArtistFromSupabase(artistId);
        if (!active || !liveFound) return;
        setArtist(liveFound);
        // 열려 있는 ArtworkModal의 후원 카운트/작품 정보 실시간 동기화 (타 기기에서 삭제 시 즉시 닫기)
        setSelectedArtwork((prevAw) => {
          if (!prevAw) return null;
          const updatedAw = liveFound.artworks.find((aw) => aw.id === prevAw.id);
          return updatedAw || null;
        });
        setAllArtistsList((prev) =>
          prev.some((a) => a.id === liveFound.id)
            ? prev.map((a) => (a.id === liveFound.id ? liveFound : a))
            : [...prev, liveFound]
        );
        try {
          window.dispatchEvent(new CustomEvent('oag-artists-updated'));
        } catch {}
      },
      onSponsorshipInserted: mergeIncomingSponsorshipRecord,
      onSponsorshipDeleted: removeDeletedSponsorshipRecord,
      onSponsorshipChange: async () => {
        const refreshLimit = Math.max(
          SPONSORSHIP_PAGE_LIMIT,
          sponsorshipsNextOffsetRef.current || SPONSORSHIP_PAGE_LIMIT
        );
        const livePage = await fetchSponsorshipsPageFromSupabase(artistId, {
          offset: 0,
          limit: refreshLimit,
        });
        if (!active) return;
        setSponsorships((prev) => {
          const merged = mergeFreshSponsorshipPage(prev, livePage.records);
          // 동일 레코드 구성(ID 및 생성시각 포함)이면 기존 참조를 유지하여 불필요한 React 리렌더링 방지
          if (
            merged.length === prev.length &&
            merged.every(
              (r, idx) =>
                r.id === prev[idx]?.id &&
                r.createdAtIso === prev[idx]?.createdAtIso &&
                r.createdAt === prev[idx]?.createdAt
            )
          ) {
            return prev;
          }
          return merged;
        });
        setHasMoreSponsorships(livePage.hasMore);
        sponsorshipsNextOffsetRef.current = livePage.nextOffset;
      },
      hasArtworkId: (awId) => Boolean(artistRef.current?.artworks?.some((aw) => aw.id === awId)),
      hasSponsorshipId: (recId) => sponsorshipsRef.current.some((rec) => rec.id === recId),
    });

    return () => {
      active = false;
      if (studioPrewarmTimer) clearTimeout(studioPrewarmTimer);
      if (dirRefreshTimer) clearTimeout(dirRefreshTimer);
      unsubRealtime();
      setGlobalOnlineActiveCube(null);
      const curUserOnLeave = userRef.current;
      const shouldClearActiveCube = Boolean(
        typeof window !== 'undefined' &&
          found &&
          (enteredOwnerId === found.id ||
            (curUserOnLeave &&
              (curUserOnLeave.artistId === found.id ||
                curUserOnLeave.nickname === found.name ||
                curUserOnLeave.name === found.name)))
      );
      if (shouldClearActiveCube && found) {
        try {
          const raw = localStorage.getItem('oag_active_artist_cubes_v1');
          const list: string[] = raw ? JSON.parse(raw) : [];
          const next = list.filter((id) => id !== found.id);
          localStorage.setItem('oag_active_artist_cubes_v1', JSON.stringify(next));
        } catch {}
      }
    };
  }, [artistId, router]);

  const handleSponsorshipSuccess = useCallback(
    (updatedArtwork?: Artwork, createdRecord?: SponsorshipRecord) => {
      if (!artist) return;

      if (updatedArtwork) {
        const updatedArtworks = artist.artworks.map((aw) =>
          aw.id === updatedArtwork.id ? updatedArtwork : aw
        );
        setArtist({ ...artist, artworks: updatedArtworks });
        setSelectedArtwork(updatedArtwork);
      }

      if (createdRecord && createdRecord.id) {
        deletedSponsorIdsRef.current.delete(createdRecord.id);
        broadcastReceivedAtRef.current.set(createdRecord.id, Date.now());
        setSponsorships((prev) => {
          if (prev.some((r) => r.id === createdRecord.id)) return prev;
          return [createdRecord, ...prev];
        });
      } else {
        const updatedRecords = getStoredSponsorships(artist.id);
        setSponsorships(updatedRecords);
      }
    },
    [artist]
  );

  const handleSelectSponsorProp = useCallback((prop: any) => {
    setSelectedProp(prop);
  }, []);

  const deletedSponsorIdsRef = useRef<Map<string, number>>(new Map());
  const broadcastReceivedAtRef = useRef<Map<string, number>>(new Map());
  const sponsorReconcileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleRealtimeSponsorDeleted = useCallback((recordId: string, targetArtistId: string) => {
    if (!recordId) return;
    if (targetArtistId && activeArtistIdRef.current && normalizeArtistUuid(targetArtistId) !== normalizeArtistUuid(activeArtistIdRef.current)) {
      return;
    }
    deletedSponsorIdsRef.current.set(recordId, Date.now() + 20000);
    broadcastReceivedAtRef.current.delete(recordId);
    setSponsorships((prev) => prev.filter((r) => r.id !== recordId));
    setSelectedProp((prev: any) => (prev && prev.id === recordId ? null : prev));
  }, []);

  const handleRealtimeSponsorReceived = useCallback(
    (incoming: SponsorshipRecord) => {
      if (!incoming || !incoming.id || !artistId) return;
      const reqArtistId = artistId;
      deletedSponsorIdsRef.current.delete(incoming.id);
      broadcastReceivedAtRef.current.set(incoming.id, Date.now());
      setSponsorships((prev) => {
        if (prev.some((r) => r.id === incoming.id)) return prev;
        const next = [incoming, ...prev];
        sponsorshipsNextOffsetRef.current = Math.max(
          sponsorshipsNextOffsetRef.current + 1,
          SPONSORSHIP_PAGE_LIMIT
        );
        return next;
      });
      if (sponsorReconcileTimerRef.current) clearTimeout(sponsorReconcileTimerRef.current);
      sponsorReconcileTimerRef.current = setTimeout(() => {
        sponsorReconcileTimerRef.current = null;
        if (activeArtistIdRef.current !== reqArtistId) return;
        const refreshLimit = Math.max(
          SPONSORSHIP_PAGE_LIMIT,
          sponsorshipsNextOffsetRef.current || SPONSORSHIP_PAGE_LIMIT
        );
        fetchSponsorshipsPageFromSupabase(reqArtistId, { offset: 0, limit: refreshLimit })
          .then((page) => {
            if (activeArtistIdRef.current !== reqArtistId) return;
            setSponsorships((prev) => {
              const now = Date.now();
              const delMap = deletedSponsorIdsRef.current;
              const recMap = broadcastReceivedAtRef.current;
              const filteredRecords = page.records.filter((r) => !delMap.has(r.id));
              const dbIds = new Set(filteredRecords.map((r) => r.id));
              const recentBroadcastOnly = prev.filter((r) => {
                if (dbIds.has(r.id) || delMap.has(r.id)) return false;
                const localRecvAt = recMap.get(r.id);
                if (typeof localRecvAt === 'number') return now - localRecvAt < 15000;
                const ts = Number(r.createdAtMs || (r.createdAtIso ? Date.parse(r.createdAtIso) : 0));
                return Number.isFinite(ts) && Math.abs(now - ts) < 15000;
              });
              return recentBroadcastOnly.length > 0
                ? [...recentBroadcastOnly, ...filteredRecords]
                : filteredRecords;
            });
            setHasMoreSponsorships(page.hasMore);
            sponsorshipsNextOffsetRef.current = page.nextOffset;
          })
          .catch(() => {});
      }, 950);
    },
    [artistId]
  );

  useEffect(() => {
    return () => {
      if (sponsorReconcileTimerRef.current) {
        clearTimeout(sponsorReconcileTimerRef.current);
        sponsorReconcileTimerRef.current = null;
      }
    };
  }, [artistId]);

  const activeArtistIdRef = useRef(artistId);
  activeArtistIdRef.current = artistId;

  const handleRealtimeArtworkChanged = useCallback(
    (targetArtistId: string) => {
      const reqArtistId = activeArtistIdRef.current;
      if (!reqArtistId) return;
      if (targetArtistId && normalizeArtistUuid(targetArtistId) !== normalizeArtistUuid(reqArtistId)) {
        return;
      }
      invalidateSingleArtistCache(reqArtistId);
      fetchSingleArtistFromSupabase(reqArtistId)
        .then((liveFound) => {
          if (!liveFound || activeArtistIdRef.current !== reqArtistId) return;
          if (Array.isArray(liveFound.artworks) && liveFound.artworks.length > 0) {
            preloadArtworkImages(liveFound.artworks);
          }
          setArtist(liveFound);
          setSelectedArtwork((prevAw) => {
            if (!prevAw) return null;
            return liveFound.artworks.find((aw) => aw.id === prevAw.id) || null;
          });
          setAllArtistsList((prev) =>
            prev.some((a) => a.id === liveFound.id)
              ? prev.map((a) => (a.id === liveFound.id ? liveFound : a))
              : [...prev, liveFound]
          );
          try {
            window.dispatchEvent(new CustomEvent('oag-artists-updated', { detail: liveFound }));
          } catch {}
        })
        .catch(() => {});
    },
    []
  );
  const artworkDraftRef = useRef<ArtworkPlacementDraft | null>(null);
  artworkDraftRef.current = artworkPlacementDraft;

  // 페이지 이탈 시 미저장 작품 배치 blob: ObjectURL 누수 방지
  useEffect(() => {
    return () => {
      const curDraft = artworkDraftRef.current;
      if (curDraft?.pendingFile && curDraft.artwork.imageUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(curDraft.artwork.imageUrl);
        } catch {}
      }
    };
  }, []);

  const handleOpenGuestbook = useCallback(() => {
    setIsGuestbookOpen(true);
    if (artistId) {
      const reqArtistId = artistId;
      const refreshLimit = Math.max(
        SPONSORSHIP_PAGE_LIMIT,
        sponsorshipsNextOffsetRef.current || SPONSORSHIP_PAGE_LIMIT
      );
      fetchSponsorshipsPageFromSupabase(reqArtistId, { offset: 0, limit: refreshLimit })
        .then((page) => {
          if (activeArtistIdRef.current !== reqArtistId) return;
          setSponsorships((prev) => {
            const now = Date.now();
            const delMap = deletedSponsorIdsRef.current;
            const recMap = broadcastReceivedAtRef.current;
            const filteredRecords = page.records.filter((r) => !delMap.has(r.id));
            const dbIds = new Set(filteredRecords.map((r) => r.id));
            const recentBroadcastOnly = prev.filter((r) => {
              if (dbIds.has(r.id) || delMap.has(r.id)) return false;
              const localRecvAt = recMap.get(r.id);
              if (typeof localRecvAt === 'number') return now - localRecvAt < 15000;
              const ts = Number(r.createdAtMs || (r.createdAtIso ? Date.parse(r.createdAtIso) : 0));
              return Number.isFinite(ts) && Math.abs(now - ts) < 15000;
            });
            return recentBroadcastOnly.length > 0
              ? [...recentBroadcastOnly, ...filteredRecords]
              : filteredRecords;
          });
          setHasMoreSponsorships(page.hasMore);
          sponsorshipsNextOffsetRef.current = page.nextOffset;
        })
        .catch(() => {});
    }
  }, [artistId]);

  const handleLoadMoreSponsorships = useCallback(async () => {
    if (!artistId || isLoadingMoreSponsorships || !hasMoreSponsorships) return;
    const reqArtistId = artistId;
    setIsLoadingMoreSponsorships(true);
    try {
      const offset = sponsorshipsNextOffsetRef.current || sponsorshipsRef.current.length;
      const page = await fetchSponsorshipsPageFromSupabase(reqArtistId, {
        offset,
        limit: SPONSORSHIP_PAGE_LIMIT,
      });
      if (activeArtistIdRef.current !== reqArtistId) return;
      setSponsorships((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        const additions = page.records.filter((r) => !seen.has(r.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setHasMoreSponsorships(page.hasMore);
      sponsorshipsNextOffsetRef.current = page.nextOffset;
    } finally {
      if (activeArtistIdRef.current === reqArtistId) {
        setIsLoadingMoreSponsorships(false);
      }
    }
  }, [artistId, isLoadingMoreSponsorships, hasMoreSponsorships]);

  const handleGuestbookRecordDeleted = useCallback((recordId: string) => {
    setSponsorships((prev) => prev.filter((r) => r.id !== recordId));
    sponsorshipsNextOffsetRef.current = Math.max(0, sponsorshipsNextOffsetRef.current - 1);
    setSelectedProp((prev: any) => (prev && prev.id === recordId ? null : prev));
  }, []);

  const handleCloseArtworkModal = useCallback(() => {
    setSelectedArtwork(null);
    setIsRoomGiftOpen(false);
  }, []);

  const handleCloseGuestbook = useCallback(() => {
    setIsGuestbookOpen(false);
  }, []);

  const handleGuestbookRecordAdded = useCallback(
    (createdRecord?: SponsorshipRecord) => {
      handleSponsorshipSuccess(undefined, createdRecord);
      sponsorshipsNextOffsetRef.current = Math.max(
        sponsorshipsNextOffsetRef.current + 1,
        SPONSORSHIP_PAGE_LIMIT
      );
    },
    [handleSponsorshipSuccess]
  );

  const handleSelectGuestbookRecord = useCallback((rec: SponsorshipRecord) => {
    setSelectedProp(rec);
  }, []);

  const handleCloseStudio = useCallback(() => {
    setPreviewCubeDecor(null);
    setReopenArtworkDraft(null);
    setIsStudioOpen(false);
  }, []);

  const handleArtistUpdatedFromStudio = useCallback(
    (updated: Artist, options?: { preserveArtworks?: boolean }) => {
      setArtist((prev) => {
        if (!prev) return updated;
        const keepPrevArtworks =
          Boolean(options?.preserveArtworks) &&
          (!Array.isArray(updated.artworks) || updated.artworks.length === 0) &&
          Array.isArray(prev.artworks) &&
          prev.artworks.length > 0;
        return keepPrevArtworks ? { ...updated, artworks: prev.artworks } : updated;
      });
    },
    []
  );

  const handleCloseInfo = useCallback(() => {
    setIsInfoOpen(false);
  }, []);

  const handleExitGallery = useCallback(() => {
    setIsExitConfirmOpen(true);
  }, []);

  const handleOpenStatement = useCallback(() => {
    if (!artist) return;
    if (artist.isCafe || artist.isPlaza || artist.isGrand) {
      setIsInfoOpen(true);
      return;
    }
    const displayName = artist.nickname || artist.name;
    const isSelfOwner = Boolean(
      user &&
        (user.artistId === artist.id ||
          (artist.userId && user.id === artist.userId) ||
          user.nickname === displayName ||
          user.nickname === artist.name)
    );
    setSelectedCharProfile({
      id: artist.id,
      userId: artist.userId,
      name: displayName,
      buildingName: artist.buildingName,
      isUserRoom: Boolean(artist.isUserRoom),
      isSelf: isSelfOwner,
      bio: artist.bio,
      statement: artist.statement,
      characterCustom: isSelfOwner ? user?.characterCustom : artist.characterCustom,
    });
  }, [artist, user]);

  const handleOpenRoomGiftBtn = useCallback(() => {
    playSfx('click');
    setIsRoomGiftOpen(true);
  }, [playSfx]);

  const handleOpenStudioBtn = useCallback(
    (tab: 'artworks' | 'shop' | 'location' = 'shop') => {
      playSfx('click');
      setIsDecorPlacementMode(false);
      setPlacementDraftDecor(null);
      setSelectedDecorItemId(null);
      setStudioInitialTab(tab);
      setIsStudioOpen(true);
    },
    [playSfx]
  );

  const showPlacementToastMsg = useCallback((msg: string) => {
    setPlacementToast(msg);
    if (placementToastTimerRef.current) clearTimeout(placementToastTimerRef.current);
    placementToastTimerRef.current = setTimeout(() => {
      setPlacementToast(null);
      placementToastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (placementToastTimerRef.current) clearTimeout(placementToastTimerRef.current);
    };
  }, []);

  const handleStartDecorPlacement = useCallback(
    (initialItemId?: string) => {
      if (!artist || artist.isCafe || artist.isPlaza) return;
      const baseDecor = normalizeCubeDecor(artist.cubeDecor || user?.cubeDecor);
      const equippedPlaceables = [...baseDecor.interior, ...baseDecor.props];
      setIsStudioOpen(false);
      setPreviewCubeDecor(null);
      setPlacementDraftDecor(baseDecor);
      setIsDecorPlacementMode(true);
      const pick =
        initialItemId && equippedPlaceables.includes(initialItemId)
          ? initialItemId
          : equippedPlaceables[0] || null;
      setSelectedDecorItemId(pick);
      playSfx('click');
    },
    [artist, user?.cubeDecor, playSfx]
  );

  const handleCancelDecorPlacement = useCallback(() => {
    setIsDecorPlacementMode(false);
    setPlacementDraftDecor(null);
    setSelectedDecorItemId(null);
    playSfx('click');
  }, [playSfx]);

  const handleToggleDecorPlacement = useCallback(() => {
    if (isDecorPlacementMode) {
      handleCancelDecorPlacement();
    } else {
      handleStartDecorPlacement();
    }
  }, [isDecorPlacementMode, handleCancelDecorPlacement, handleStartDecorPlacement]);

  const handleMoveDecorItem = useCallback((itemId: string, placement: CubeDecorPlacement) => {
    setPlacementDraftDecor((prev) => {
      if (!prev) return prev;
      return normalizeCubeDecor({
        ...prev,
        placements: {
          ...(prev.placements || {}),
          [itemId]: placement,
        },
      });
    });
  }, []);

  const handleRotateSelectedDecor = useCallback(
    (deltaRad: number) => {
      if (!selectedDecorItemId) return;
      const spec = DECOR_PLACEMENT_SPECS[selectedDecorItemId];
      if (!spec || spec.kind === 'wall') return;
      setPlacementDraftDecor((prev) => {
        if (!prev) return prev;
        const cur = resolveDecorPlacement(prev, selectedDecorItemId);
        const nextP = clampDecorPlacement(selectedDecorItemId, {
          ...cur,
          rotY: cur.rotY + deltaRad,
        });
        return normalizeCubeDecor({
          ...prev,
          placements: {
            ...(prev.placements || {}),
            [selectedDecorItemId]: nextP,
          },
        });
      });
      playSfx('click');
    },
    [selectedDecorItemId, playSfx]
  );

  const handleSetSelectedDecorAngleDeg = useCallback(
    (angleDeg: number) => {
      if (!selectedDecorItemId) return;
      const spec = DECOR_PLACEMENT_SPECS[selectedDecorItemId];
      if (!spec || spec.kind === 'wall') return;
      const normDeg = ((Number(angleDeg) % 360) + 360) % 360;
      const rotY = (normDeg * Math.PI) / 180;
      setPlacementDraftDecor((prev) => {
        if (!prev) return prev;
        const cur = resolveDecorPlacement(prev, selectedDecorItemId);
        const nextP = clampDecorPlacement(selectedDecorItemId, {
          ...cur,
          rotY,
        });
        return normalizeCubeDecor({
          ...prev,
          placements: {
            ...(prev.placements || {}),
            [selectedDecorItemId]: nextP,
          },
        });
      });
    },
    [selectedDecorItemId]
  );

  const handleMoveSelectedWallDecor = useCallback(
    (nextWall?: CubeDecorWall, deltaY = 0) => {
      if (!selectedDecorItemId) return;
      const spec = DECOR_PLACEMENT_SPECS[selectedDecorItemId];
      if (!spec || spec.kind !== 'wall') return;
      setPlacementDraftDecor((prev) => {
        if (!prev) return prev;
        const cur = resolveDecorPlacement(prev, selectedDecorItemId);
        const wall = nextWall || cur.wall || spec.defaultWall || 'north';
        const curU = cur.wall === 'east' || cur.wall === 'west' ? cur.z : cur.x;
        const nextP = clampDecorPlacement(selectedDecorItemId, {
          wall,
          x: wall === 'north' || wall === 'south' ? curU : cur.x,
          z: wall === 'east' || wall === 'west' ? curU : cur.z,
          y: (cur.y ?? spec.defaultY) + deltaY,
        });
        return normalizeCubeDecor({
          ...prev,
          placements: {
            ...(prev.placements || {}),
            [selectedDecorItemId]: nextP,
          },
        });
      });
      playSfx('click');
    },
    [selectedDecorItemId, playSfx]
  );

  const handleResetSelectedDecorPlacement = useCallback(() => {
    if (!selectedDecorItemId) return;
    setPlacementDraftDecor((prev) => {
      if (!prev) return prev;
      const def = getDefaultDecorPlacement(selectedDecorItemId);
      return normalizeCubeDecor({
        ...prev,
        placements: {
          ...(prev.placements || {}),
          [selectedDecorItemId]: def,
        },
      });
    });
    playSfx('click');
  }, [selectedDecorItemId, playSfx]);

  const handleSaveDecorPlacement = useCallback(() => {
    if (!artist || !user || !placementDraftDecor) return;
    // Merge ONLY placements onto the latest live cubeDecor so concurrent wallpaper/floor/ownedItems edits on PC are NEVER clobbered!
    const latestBaseDecor = normalizeCubeDecor(user.cubeDecor || artist.cubeDecor);
    const finalDecor = normalizeCubeDecor({
      ...latestBaseDecor,
      ownedItems: Array.from(
        new Set([...(latestBaseDecor.ownedItems || []), ...(placementDraftDecor.ownedItems || [])])
      ),
      placements: {
        ...(latestBaseDecor.placements || {}),
        ...(placementDraftDecor.placements || {}),
      },
    });
    const updatedArtist: Artist = {
      ...artist,
      characterCustom: artist.characterCustom || user.characterCustom,
      cubeDecor: finalDecor,
    };
    const allArtists = getStoredArtists();
    const nextArtists = allArtists.some((a) => a.id === updatedArtist.id)
      ? allArtists.map((a) => (a.id === updatedArtist.id ? updatedArtist : a))
      : [...allArtists, updatedArtist];
    saveArtistsToStorage(nextArtists);
    updateProfile({ cubeDecor: finalDecor });
    // updateProfile()이 이미 user.isArtist=true일 때 public.artists를 갱신하므로 중복 DB UPDATE 방지
    if (!updatedArtist.isUserRoom && !user.isArtist) {
      upsertArtistMetaToSupabase(updatedArtist);
    }
    setArtist(updatedArtist);
    setAllArtistsList(nextArtists);
    setIsDecorPlacementMode(false);
    setPlacementDraftDecor(null);
    setSelectedDecorItemId(null);
    playSfx('gift');
    showPlacementToastMsg('가구·소품 배치가 저장되었습니다!');
  }, [artist, user, placementDraftDecor, updateProfile, playSfx, showPlacementToastMsg]);

  // Keyboard shortcuts during 3D Placement Mode (Q/E/R rotate, Escape cancel)
  useEffect(() => {
    if (!isDecorPlacementMode) return;
    const onPlacementKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelDecorPlacement();
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        handleRotateSelectedDecor(e.shiftKey ? -Math.PI / 36 : -Math.PI / 12);
      } else if (e.code === 'KeyE' || e.code === 'KeyR') {
        e.preventDefault();
        handleRotateSelectedDecor(e.shiftKey ? Math.PI / 36 : Math.PI / 12);
      }
    };
    window.addEventListener('keydown', onPlacementKeyDown);
    return () => window.removeEventListener('keydown', onPlacementKeyDown);
  }, [isDecorPlacementMode, handleCancelDecorPlacement, handleRotateSelectedDecor]);

  // --- 3D Direct On-Wall Artwork Placement Handlers ---
  const artworkPlacementCheck = React.useMemo(() => {
    const wallCounts: Record<'north' | 'west' | 'south', number> = { north: 0, west: 0, south: 0 };
    if (!artist || !artworkPlacementDraft) {
      return { valid: true, reason: '', wallCounts };
    }
    const resolved = resolveGalleryArtworkLayout(artist.artworks || []);
    const excludeId = artworkPlacementDraft.mode === 'edit' ? artworkPlacementDraft.artwork.id : '';
    const existingByWall: Record<
      'north' | 'west' | 'south',
      Array<{ u: number; w: number; y: number; h: number }>
    > = {
      north: [],
      west: [],
      south: [],
    };
    (artist.artworks || []).forEach((aw) => {
      if (aw.id === excludeId) return;
      const slot = resolved.get(aw.id);
      const wId = (slot?.wall || aw.wall) as 'north' | 'east' | 'south' | 'west';
      if (wId === 'north' || wId === 'west' || wId === 'south') {
        wallCounts[wId]++;
        const awH = Math.max(0.1, Math.min(2.8, slot ? slot.artH : aw.heightMeter || 1.5));
        existingByWall[wId].push({
          u: slot ? slot.u : (aw.wallPosition || 0) * 2.1,
          w: Math.max(slot ? slot.artW : aw.widthMeter || 1.2, ARTWORK_MIN_FOOTPRINT_W),
          y: slot ? slot.artY : clampArtworkWallY(awH, aw.wallY),
          h: awH,
        });
      }
    });

    const curWall = (
      artworkPlacementDraft.artwork.wall === 'west' || artworkPlacementDraft.artwork.wall === 'south'
        ? artworkPlacementDraft.artwork.wall
        : 'north'
    ) as 'north' | 'west' | 'south';
    if (wallCounts[curWall] >= 2) {
      return { valid: false, reason: '해당 벽면은 최대 2점까지 설치 완료되었습니다.', wallCounts };
    }
    const artW = Math.max(0.1, Math.min(5.84, artworkPlacementDraft.artwork.widthMeter || 1.2));
    const artH = Math.max(0.1, Math.min(2.8, artworkPlacementDraft.artwork.heightMeter || 1.5));
    const effW = Math.max(artW, ARTWORK_MIN_FOOTPRINT_W);
    const maxU = Math.max(0.02, 3.0 - artW * 0.5 - 0.08);
    const curU = Math.max(-maxU, Math.min(maxU, (artworkPlacementDraft.artwork.wallPosition || 0) * 2.1));
    const curY = clampArtworkWallY(artH, artworkPlacementDraft.artwork.wallY);
    const overlaps = existingByWall[curWall].some((ex) => {
      const horizOverlap = Math.abs(curU - ex.u) < (ex.w + effW) * 0.5 + ARTWORK_GAP_M - 0.005;
      const vertOverlap = Math.abs(curY - ex.y) < (ex.h + artH) * 0.5 + ARTWORK_VERTICAL_GAP_M - 0.005;
      return horizOverlap && vertOverlap;
    });
    if (overlaps) {
      return { valid: false, reason: '기존 작품과 겹칩니다. 위아래·옆 공간이나 다른 벽면으로 옮겨주세요.', wallCounts };
    }
    return { valid: true, reason: '', wallCounts };
  }, [artist, artworkPlacementDraft]);

  const handleStartArtworkPlacement = useCallback(
    (draft: ArtworkPlacementDraft) => {
      setIsDecorPlacementMode(false);
      setPlacementDraftDecor(null);
      setSelectedDecorItemId(null);
      setPreviewCubeDecor(null);
      setIsStudioOpen(false);
      setReopenArtworkDraft(null);
      setArtworkPlacementDraft(draft);
      setArtworkCameraFocusSeq((s) => s + 1);
    },
    []
  );

  const handleMoveArtworkPlacement = useCallback(
    (wall: 'north' | 'south' | 'west', wallPosition: number, wallY: number) => {
      setArtworkPlacementDraft((prev) =>
        prev
          ? {
              ...prev,
              artwork: {
                ...prev.artwork,
                wall,
                wallPosition,
                wallY,
              },
            }
          : prev
      );
    },
    []
  );

  const handleSwitchArtworkWall = useCallback(
    (targetWall: 'north' | 'south' | 'west') => {
      if (!artist) return;
      playSfx('click');
      setArtworkPlacementDraft((prev) => {
        if (!prev) return prev;
        const resolved = resolveGalleryArtworkLayout(artist.artworks || []);
        const excludeId = prev.mode === 'edit' ? prev.artwork.id : '';
        const artW = Math.max(0.1, Math.min(5.84, prev.artwork.widthMeter || 1.2));
        const effW = Math.max(artW, ARTWORK_MIN_FOOTPRINT_W);
        const maxU = Math.max(0.02, 3.0 - artW * 0.5 - 0.08);
        const onWall = (artist.artworks || [])
          .filter((aw) => aw.id !== excludeId && (resolved.get(aw.id)?.wall || aw.wall) === targetWall)
          .map((aw) => {
            const slot = resolved.get(aw.id);
            return {
              u: slot ? slot.u : (aw.wallPosition || 0) * 2.1,
              w: Math.max(slot ? slot.artW : aw.widthMeter || 1.2, ARTWORK_MIN_FOOTPRINT_W),
            };
          });
        const overlaps = (uVal: number) =>
          onWall.some((ex) => Math.abs(uVal - ex.u) < (ex.w + effW) * 0.5 + ARTWORK_GAP_M - 0.005);
        let bestU = 0;
        if (overlaps(0)) {
          const cands: number[] = [];
          onWall.forEach((ex) => {
            const d = (ex.w + effW) * 0.5 + ARTWORK_GAP_M;
            if (ex.u - d >= -maxU) cands.push(ex.u - d);
            if (ex.u + d <= maxU) cands.push(ex.u + d);
          });
          if (!overlaps(-maxU)) cands.push(-maxU);
          if (!overlaps(maxU)) cands.push(maxU);
          const valid = cands.filter((c) => !overlaps(c)).sort((a, b) => Math.abs(a) - Math.abs(b));
          if (valid.length > 0) bestU = valid[0];
        }
        return {
          ...prev,
          artwork: {
            ...prev.artwork,
            wall: targetWall,
            wallPosition: Number((bestU / 2.1).toFixed(3)),
          },
        };
      });
      setArtworkCameraFocusSeq((s) => s + 1);
    },
    [artist, playSfx]
  );

  const handleChangeArtworkPlacementFrame = useCallback(
    (frameStyle: ArtworkFrameStyle) => {
      playSfx('click');
      setArtworkPlacementDraft((prev) =>
        prev
          ? {
              ...prev,
              artwork: {
                ...prev.artwork,
                frameStyle,
              },
            }
          : prev
      );
    },
    [playSfx]
  );

  const handleCancelArtworkPlacement = useCallback(() => {
    setArtworkPlacementDraft((prev) => {
      if (prev?.pendingFile && prev.artwork.imageUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prev.artwork.imageUrl);
        } catch {}
      }
      return null;
    });
    setReopenArtworkDraft(null);
    playSfx('click');
  }, [playSfx]);

  const handleEditArtworkPlacementInfo = useCallback(() => {
    if (!artworkPlacementDraft) return;
    playSfx('click');
    setReopenArtworkDraft(artworkPlacementDraft);
    setArtworkPlacementDraft(null);
    setStudioInitialTab('artworks');
    setIsStudioOpen(true);
  }, [artworkPlacementDraft, playSfx]);

  const handleConfirmArtworkPlacement = useCallback(async () => {
    if (!artist || !artworkPlacementDraft || isSavingArtworkPlacement) return;
    const isRoomOwner = Boolean(
      user &&
        ((artist.userId && user.id === artist.userId) ||
          (user.artistId && normalizeArtistUuid(user.artistId) === normalizeArtistUuid(artist.id)))
    );
    if (!isRoomOwner) {
      showPlacementToastMsg('본인 갤러리에서만 작품을 설치할 수 있습니다.');
      return;
    }
    if (artworkPlacementDraft.mode === 'create' && (artist.artworks || []).length >= 6) {
      showPlacementToastMsg('작품은 갤러리당 최대 6점까지만 등록할 수 있습니다.');
      return;
    }
    if (!artworkPlacementCheck.valid) {
      showPlacementToastMsg(artworkPlacementCheck.reason || '설치할 수 없는 위치입니다.');
      return;
    }

    setIsSavingArtworkPlacement(true);
    let uploadedPublicUrl: string | null = null;
    try {
      const draftAw = artworkPlacementDraft.artwork;
      let finalImageUrl = draftAw.imageUrl;

      if (artworkPlacementDraft.pendingFile) {
        if (!isSupabaseConfigured) {
          showPlacementToastMsg('Supabase Storage가 연결되지 않아 업로드할 수 없습니다.');
          return;
        }
        const uploadRes = await uploadArtworkWebpToSupabaseStorage(
          artist.id,
          artworkPlacementDraft.pendingFile,
          draftAw.id
        );
        if (!uploadRes.ok || !uploadRes.publicUrl) {
          showPlacementToastMsg(uploadRes.error || '작품 이미지 업로드에 실패했습니다.');
          return;
        }
        uploadedPublicUrl = uploadRes.publicUrl;
        finalImageUrl = uploadRes.publicUrl;
      }

      const finalArtwork: Artwork = {
        ...draftAw,
        artistId: artist.id,
        imageUrl: finalImageUrl,
        frameStyle: draftAw.frameStyle || 'none',
      };

      const nextArtworks =
        artworkPlacementDraft.mode === 'edit'
          ? (artist.artworks || []).map((aw) => (aw.id === finalArtwork.id ? finalArtwork : aw))
          : [...(artist.artworks || []), finalArtwork];

      const updatedArtist: Artist = {
        ...artist,
        artworks: nextArtworks,
      };

      if (isSupabaseConfigured) {
        let awRes = await upsertArtworkToSupabase(finalArtwork);
        if (!awRes.ok && artworkPlacementDraft.mode === 'create') {
          // Only ensure artist row exists if direct artwork insert fails (avoids clobbering newer PC metadata/decor on normal creates!)
          const metaRes = await upsertArtistMetaToSupabase(updatedArtist);
          if (!metaRes.ok) {
            if (uploadedPublicUrl) await deleteArtworkImageFromSupabaseStorage(uploadedPublicUrl);
            showPlacementToastMsg(metaRes.error || '작가 정보 저장에 실패했습니다.');
            return;
          }
          awRes = await upsertArtworkToSupabase(finalArtwork);
        }
        if (!awRes.ok) {
          if (uploadedPublicUrl) await deleteArtworkImageFromSupabaseStorage(uploadedPublicUrl);
          showPlacementToastMsg(awRes.error || '작품 저장에 실패했습니다.');
          return;
        }
        if (
          artworkPlacementDraft.mode === 'edit' &&
          artworkPlacementDraft.previousImageUrl &&
          artworkPlacementDraft.previousImageUrl !== finalImageUrl
        ) {
          void deleteArtworkImageFromSupabaseStorage(artworkPlacementDraft.previousImageUrl);
        }
        if (artworkPlacementDraft.mode === 'create') {
          void fetch('/api/notify-artwork', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              member: {
                nickname: user?.nickname || updatedArtist.nickname || updatedArtist.name,
                email: user?.email || '',
                userId: user?.id || '',
                name: user?.name || '',
              },
              artist: {
                artistId: updatedArtist.id,
                stageName: updatedArtist.name || user?.nickname || '',
                galleryName: updatedArtist.buildingName,
                field: updatedArtist.artistField || user?.artistField || '',
                instagram: updatedArtist.snsLinks?.instagram || user?.snsLinks?.instagram || '',
                youtube: updatedArtist.snsLinks?.youtube || user?.snsLinks?.youtube || '',
                homepage: updatedArtist.snsLinks?.homepage || user?.snsLinks?.homepage || '',
                portfolioUrl: updatedArtist.portfolioUrl || '',
                bio: updatedArtist.bio || '',
                statement: updatedArtist.statement || '',
              },
              artwork: {
                id: finalArtwork.id,
                title: finalArtwork.title,
                year: finalArtwork.year,
                medium: finalArtwork.medium,
                dimensions: finalArtwork.dimensions,
                wall: finalArtwork.wall,
                description: finalArtwork.description,
              },
            }),
          }).catch(() => {});
        }
      }

      if (artworkPlacementDraft.pendingFile && draftAw.imageUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(draftAw.imageUrl);
        } catch {}
      }

      const allArtists = getStoredArtists();
      const nextAll = allArtists.some((a) => a.id === updatedArtist.id)
        ? allArtists.map((a) => (a.id === updatedArtist.id ? updatedArtist : a))
        : [...allArtists, updatedArtist];
      saveArtistsToStorage(nextAll, { exactArtworkArtistId: updatedArtist.id });
      setArtist(updatedArtist);
      setAllArtistsList(nextAll);
      setArtworkPlacementDraft(null);
      setReopenArtworkDraft(null);
      window.dispatchEvent(new CustomEvent('oag-artists-updated', { detail: updatedArtist }));
      playSfx('gift');
      showPlacementToastMsg(
        artworkPlacementDraft.mode === 'edit'
          ? '작품 위치 및 설정이 저장되었습니다!'
          : '작품이 벽면에 설치되었습니다!'
      );
    } finally {
      setIsSavingArtworkPlacement(false);
    }
  }, [artist, artworkPlacementDraft, artworkPlacementCheck, isSavingArtworkPlacement, user, playSfx, showPlacementToastMsg]);

  useEffect(() => {
    if (!artworkPlacementDraft) return;
    const onAwKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelArtworkPlacement();
      }
    };
    window.addEventListener('keydown', onAwKeyDown);
    return () => window.removeEventListener('keydown', onAwKeyDown);
  }, [artworkPlacementDraft, handleCancelArtworkPlacement]);

  const handleEnterRandomUserRoom = useCallback(async () => {
    const { picked, refreshedList } = await pickRandomRoomTarget({
      kind: 'user',
      currentList: allArtistsList,
      currentRoomId: artistId,
      ownRoomId: user?.artistId,
    });
    if (refreshedList.length > 0 && refreshedList !== allArtistsList) {
      setAllArtistsList(refreshedList);
    }
    if (!picked) {
      alert('현재 등록된 유저 큐브가 없습니다.');
      return;
    }
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [allArtistsList, artistId, user?.artistId, playSfx, router]);

  const handleEnterRandomArtistRoom = useCallback(async () => {
    const { picked, refreshedList } = await pickRandomRoomTarget({
      kind: 'artist',
      currentList: allArtistsList,
      currentRoomId: artistId,
      ownRoomId: user?.artistId,
    });
    if (refreshedList.length > 0 && refreshedList !== allArtistsList) {
      setAllArtistsList(refreshedList);
    }
    if (!picked) {
      alert('현재 등록된 작가 갤러리가 없습니다.');
      return;
    }
    fetchSingleArtistFromSupabase(picked.id).catch(() => {});
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  }, [allArtistsList, artistId, user?.artistId, playSfx, router]);

  const handleHudEnterGallery = useCallback(
    (target: Artist) => {
      fetchSingleArtistFromSupabase(target.id).catch(() => {});
      playSfx('enter');
      router.push(`/gallery/${target.id}`);
    },
    [playSfx, router]
  );

  const displayArtistForCube = useMemo(() => {
    if (!artist) return null;
    const effDecor = placementDraftDecor || previewCubeDecor;
    return effDecor ? { ...artist, cubeDecor: effDecor } : artist;
  }, [artist, placementDraftDecor, previewCubeDecor]);

  if (!isAuthReady || (!user && !isGuest) || !artist || !displayArtistForCube) {
    return (
      <div className="w-full h-screen bg-stone-900 flex flex-col items-center justify-center text-white">
        <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin mb-3" />
        <p className="text-xs text-stone-400">갤러리 입장 중...</p>
      </div>
    );
  }

  const activePlacementDecor = placementDraftDecor || normalizeCubeDecor(artist.cubeDecor || user?.cubeDecor);
  const equippedPlaceableIds = [...activePlacementDecor.interior, ...activePlacementDecor.props];
  const selectedDecorSpec = selectedDecorItemId ? DECOR_PLACEMENT_SPECS[selectedDecorItemId] : null;
  const selectedDecorItemMeta = selectedDecorItemId ? getCubeDecorItemById(selectedDecorItemId) : null;
  const selectedDecorPlacement = selectedDecorItemId
    ? resolveDecorPlacement(activePlacementDecor, selectedDecorItemId)
    : null;

  return (
    <div className="relative w-full h-screen pt-16 overflow-hidden bg-[#e4e4e7]">
      {/* 3D Gallery / User Cube View (Memoized — 모달 열기/닫기 및 입력 타이핑 시 리렌더링 차단) */}
      <WhiteCube3D
        artist={displayArtistForCube}
        onSelectArtwork={setSelectedArtwork}
        sponsorships={sponsorships}
        onSelectSponsorProp={handleSelectSponsorProp}
        onRealtimeSponsorReceived={handleRealtimeSponsorReceived}
        onRealtimeSponsorDeleted={handleRealtimeSponsorDeleted}
        onRealtimeArtworkChanged={handleRealtimeArtworkChanged}
        onOpenGuestbook={handleOpenGuestbook}
        onExitGallery={handleExitGallery}
        onOpenStatement={handleOpenStatement}
        chatMessage={latestChat}
        isDecorPlacementMode={isDecorPlacementMode}
        selectedDecorItemId={selectedDecorItemId}
        onSelectDecorItem={setSelectedDecorItemId}
        onMoveDecorItem={handleMoveDecorItem}
        artworkPlacementDraft={artworkPlacementDraft}
        artworkPlacementValid={artworkPlacementCheck.valid}
        onMoveArtworkPlacement={handleMoveArtworkPlacement}
        artworkCameraFocusSeq={artworkCameraFocusSeq}
      />

      {/* Top Left Gallery Header + Owner Settings & Direct Placement Buttons Underneath */}
      <MemoizedGalleryHeaderBadge
        artist={artist}
        isOwner={Boolean(
          user &&
            ((artist.userId && user.id === artist.userId) ||
              (user.artistId && normalizeArtistUuid(user.artistId) === normalizeArtistUuid(artist.id)))
        )}
        isArtistUser={Boolean(user?.isArtist)}
        isDecorPlacementMode={isDecorPlacementMode}
        onOpenStudio={handleOpenStudioBtn}
        onToggleDecorPlacement={handleToggleDecorPlacement}
      />

      {/* Placement Saved Toast */}
      {placementToast && (
        <div className="fixed inset-x-0 top-20 z-50 px-4 flex justify-center pointer-events-none">
          <div className="px-4 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-bold shadow-lg animate-fadeIn">
            ✨ {placementToast}
          </div>
        </div>
      )}

      {/* Floating Bottom-Center 3D Direct Artwork On-Wall Placement Control Bar */}
      {artworkPlacementDraft && (
        <div className="fixed inset-x-0 bottom-3 sm:bottom-6 z-50 pointer-events-none px-2.5 sm:px-4 flex justify-center">
          <div className="pointer-events-auto bg-[#fcf9f3]/95 backdrop-blur-md border-2 border-[#7c4f24]/80 shadow-xl rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 space-y-2 text-xs text-stone-900 w-full max-w-2xl animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-full bg-[#7c4f24] text-white text-[10px] font-bold">
                  작품 벽면 직접 배치
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    artworkPlacementCheck.valid
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-rose-100 text-rose-700 border border-rose-300'
                  }`}
                >
                  {artworkPlacementCheck.valid ? '설치 가능 ✓' : artworkPlacementCheck.reason}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleEditArtworkPlacementInfo}
                  disabled={isSavingArtworkPlacement}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-[#f5efe6] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                >
                  ← 정보 수정
                </button>
                <button
                  type="button"
                  onClick={handleConfirmArtworkPlacement}
                  disabled={!artworkPlacementCheck.valid || isSavingArtworkPlacement}
                  className="px-3 py-1 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-50 disabled:cursor-not-allowed text-[#fff9e6] font-bold text-[11px] shadow-xs"
                >
                  {isSavingArtworkPlacement ? '설치 중...' : '설치하기'}
                </button>
                <button
                  type="button"
                  onClick={handleCancelArtworkPlacement}
                  disabled={isSavingArtworkPlacement}
                  className="px-2.5 py-1 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 font-semibold text-[11px]"
                >
                  취소
                </button>
              </div>
            </div>

            <div className="text-[11px] text-[#6b5038]">
              원하는 3D 벽면을 클릭하거나 작품을 상하·좌우로 직접 드래그해 위치를 맞추세요. (빈 곳 드래그: 시점 회전 · 동쪽 벽 제외)
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#e8ded1]">
              {/* Wall selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'north', label: '북벽(정면)' },
                  { id: 'west', label: '서벽(좌측)' },
                  { id: 'south', label: '남벽(입구반대)' },
                ] as const).map((w) => {
                  const isAct = artworkPlacementDraft.artwork.wall === w.id;
                  const cnt = artworkPlacementCheck.wallCounts[w.id];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleSwitchArtworkWall(w.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                        isAct
                          ? 'bg-[#7c4f24] text-white border-[#7c4f24]'
                          : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#faf6f0]'
                      }`}
                    >
                      {w.label} <span className="opacity-80 font-mono text-[10px]">({cnt}/2)</span>
                    </button>
                  );
                })}
              </div>

              {/* Live Frame Style Toggle */}
              <div className="flex items-center gap-1">
                <span className="text-[10.5px] font-bold text-[#6b5038] mr-0.5">액자:</span>
                {([
                  { id: 'none', label: '없음', sw: 'bg-stone-100 border-dashed border-stone-400' },
                  { id: 'white', label: '화이트', sw: 'bg-[#f8f6f2] border-stone-300' },
                  { id: 'wood', label: '우드', sw: 'bg-[#a47649] border-[#78512b]' },
                  { id: 'black', label: '블랙', sw: 'bg-[#1e1f22] border-stone-900' },
                ] as const).map((fr) => {
                  const isSel = (artworkPlacementDraft.artwork.frameStyle || 'none') === fr.id;
                  return (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => handleChangeArtworkPlacementFrame(fr.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold border ${
                        isSel
                          ? 'bg-amber-600 text-white border-amber-700'
                          : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#faf6f0]'
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-xs border inline-block ${fr.sw}`} />
                      <span>{fr.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Top-Center 3D Direct Furniture/Prop Placement Control Bar */}
      {isDecorPlacementMode && (
        <div className="fixed inset-x-0 top-20 z-50 pointer-events-none px-4 flex justify-center">
          <div className="pointer-events-auto bg-[#fcf9f3]/95 backdrop-blur-md border-2 border-amber-400/90 shadow-xl rounded-2xl px-4 py-3 space-y-2 text-xs text-stone-900 w-full max-w-2xl animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold">
                  📐 직접 배치 모드
                </span>
                <span className="text-[11px] text-[#6b5038] font-medium">
                  가구·소품을 3D에서 직접 드래그하거나 바닥·벽을 클릭해 배치 (빈 곳 드래그: 시점 회전)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenStudioBtn('shop')}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-[#f5efe6] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                >
                  🛍️ 샵
                </button>
                <button
                  type="button"
                  onClick={handleSaveDecorPlacement}
                  className="px-3 py-1 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] font-bold text-[11px] shadow-xs"
                >
                  💾 배치 저장
                </button>
                <button
                  type="button"
                  onClick={handleCancelDecorPlacement}
                  className="px-2.5 py-1 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 font-semibold text-[11px]"
                >
                  취소
                </button>
              </div>
            </div>

            {equippedPlaceableIds.length === 0 ? (
              <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
                <span>아직 큐브에 배치된 인테리어 가구나 소품이 없습니다. 꾸미기 샵에서 아이템을 먼저 배치해보세요!</span>
                <button
                  type="button"
                  onClick={() => handleOpenStudioBtn('shop')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex-shrink-0"
                >
                  🛍️ 샵 열기
                </button>
              </div>
            ) : (
              <>
                {/* Selectable Equipped Furniture & Props Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {equippedPlaceableIds.map((itemId) => {
                    const meta = getCubeDecorItemById(itemId);
                    if (!meta) return null;
                    const isSel = selectedDecorItemId === itemId;
                    return (
                      <button
                        key={itemId}
                        type="button"
                        onClick={() => {
                          playSfx('click');
                          setSelectedDecorItemId(itemId);
                        }}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold whitespace-nowrap transition-all flex items-center gap-1 ${
                          isSel
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                            : 'bg-white text-[#5c4330] border-[#e3d2b9] hover:border-amber-400'
                        }`}
                      >
                        <span>{meta.emoji}</span>
                        <span>{meta.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Transform Controls for Selected Item */}
                {selectedDecorItemId && selectedDecorSpec && selectedDecorItemMeta && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#e8ded1]">
                    <span className="text-[11px] font-bold text-[#4a3525]">
                      선택: {selectedDecorItemMeta.emoji} {selectedDecorItemMeta.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedDecorSpec.kind === 'wall' ? (
                        <>
                          {(['north', 'east', 'south', 'west'] as const).map((w) => {
                            const labelMap: Record<CubeDecorWall, string> = {
                              north: '북벽',
                              east: '동벽',
                              south: '남벽',
                              west: '서벽',
                            };
                            const isActiveWall = selectedDecorPlacement?.wall === w;
                            return (
                              <button
                                key={w}
                                type="button"
                                onClick={() => handleMoveSelectedWallDecor(w, 0)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                                  isActiveWall
                                    ? 'bg-[#7c4f24] text-white border-[#7c4f24]'
                                    : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:bg-[#faf6f0]'
                                }`}
                              >
                                {labelMap[w]}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => handleMoveSelectedWallDecor(undefined, 0.15)}
                            className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                          >
                            ▲ 위로
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSelectedWallDecor(undefined, -0.15)}
                            className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                          >
                            ▼ 아래로
                          </button>
                        </>
                      ) : (
                        (() => {
                          const rawDeg = Math.round((((selectedDecorPlacement?.rotY || 0) * 180) / Math.PI) % 360);
                          const currentDeg = ((rawDeg % 360) + 360) % 360;
                          return (
                            <>
                              <div className="flex items-center gap-1.5 bg-white border border-[#d8c7b3] rounded-lg px-2 py-1">
                                <span className="text-[10.5px] font-bold text-[#6b5038] whitespace-nowrap">360°</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={360}
                                  step={1}
                                  value={currentDeg}
                                  onChange={(e) => handleSetSelectedDecorAngleDeg(Number(e.target.value))}
                                  aria-label="360도 회전 각도"
                                  className="w-24 sm:w-32 accent-[#7c4f24] cursor-pointer h-1.5"
                                />
                                <span className="text-[10.5px] font-mono font-bold text-[#4a3525] w-8 text-right">
                                  {currentDeg}°
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRotateSelectedDecor(-Math.PI / 4)}
                                className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                              >
                                ⟲ -45°
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRotateSelectedDecor(-Math.PI / 12)}
                                className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                              >
                                -15° (Q)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRotateSelectedDecor(Math.PI / 12)}
                                className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                              >
                                +15° (R)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRotateSelectedDecor(Math.PI / 4)}
                                className="px-2 py-1 rounded-lg bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px]"
                              >
                                ⟳ +45°
                              </button>
                            </>
                          );
                        })()
                      )}
                      <button
                        type="button"
                        onClick={handleResetSelectedDecorPlacement}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-600 font-semibold text-[11px]"
                      >
                        ↺ 기본 위치
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Top Right Always-Visible Navigation HUD (Search, Random Rooms, Friends List) */}
      <div className="absolute top-20 right-6 z-30 pointer-events-none">
        <TopRightHudPanel
          artists={allArtistsList}
          isLoggedIn={Boolean(user)}
          listenGlobalProfileEvent={false}
          onEnterGallery={handleHudEnterGallery}
          onEnterRandomUserRoom={handleEnterRandomUserRoom}
          onEnterRandomArtistRoom={handleEnterRandomArtistRoom}
        />
      </div>

      {/* Bottom Left Floating Controls: Memoized (hidden during artwork placement so mobile bar stays unobstructed) */}
      {!artworkPlacementDraft && (
        <MemoizedGalleryBottomLeftControls
          artist={artist}
          onOpenRoomGift={handleOpenRoomGiftBtn}
        />
      )}

      {/* Bottom Center: Memoized Character Chat Input Bar (hidden during bottom-center artwork placement mode) */}
      {!artworkPlacementDraft && (
        <MemoizedGalleryChatBar chatInputRef={chatInputRef} onSendChat={handleSendChat} disabled={!user} />
      )}

      {/* Sponsor Prop Detail Modal */}
      {selectedProp &&
        (() => {
          const propKey = selectedProp.itemType || selectedProp.type || 'bouquet';
          const propMeta = SPONSOR_DISPLAY_META[propKey] || SPONSOR_DISPLAY_META.bouquet;
          const senderName = selectedProp.senderNickname || selectedProp.sender || '관람객';
          const handleOpenSenderProfile = () => {
            playSfx('click');
            const allArtists = getStoredArtists();
            const isSelfSender = Boolean(
              user && (user.nickname === senderName || user.name === senderName || user.id === senderName)
            );
            const matchedArt = allArtists.find(
              (a) => a.name === senderName || a.nickname === senderName || a.id === senderName
            );
            setSelectedProp(null);
            if (matchedArt) {
              setSelectedCharProfile({
                id: matchedArt.id,
                userId: matchedArt.userId,
                name: matchedArt.nickname || matchedArt.name,
                buildingName: matchedArt.buildingName,
                isUserRoom: Boolean(matchedArt.isUserRoom),
                isSelf: isSelfSender,
                bio: matchedArt.bio,
                statement: matchedArt.statement,
                characterCustom: isSelfSender ? user?.characterCustom : matchedArt.characterCustom,
              });
            } else {
              setSelectedCharProfile({
                id: isSelfSender ? user?.artistId || user?.id || '00000000-0000-4000-8001-000000000001' : `user-${senderName}`,
                userId: isSelfSender ? user?.id : undefined,
                name: senderName,
                buildingName: `${senderName}의 큐브`,
                isUserRoom: isSelfSender ? !user?.isArtist : true,
                isSelf: isSelfSender,
                bio: isSelfSender ? user?.bio || '' : '',
                statement: isSelfSender ? user?.statement || '방문을 환영합니다!' : '방문을 환영합니다!',
                characterCustom: isSelfSender ? user?.characterCustom : undefined,
              });
            }
          };
          return (
            <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-transparent pointer-events-none animate-fadeIn">
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border-2 border-[#dfd4c5] text-center pointer-events-auto"
              >
                <button
                  onClick={() => setSelectedProp(null)}
                  className="absolute top-4 right-4 text-stone-400 hover:text-black"
                >
                  ✕
                </button>
                <div className="text-4xl mb-2">{propMeta.emoji}</div>
                <h3 className="text-base font-bold text-[#4a3525]">{propMeta.name}</h3>
                <button
                  type="button"
                  onClick={handleOpenSenderProfile}
                  className="inline-block px-3.5 py-1 bg-[#fef3c7] hover:bg-amber-200 text-[#92400e] rounded-full text-xs font-bold border border-[#fde68a] my-2 cursor-pointer hover:underline transition-all"
                  title="클릭하여 프로필 보기"
                >
                  {senderName} 님
                </button>
                <div className="bg-[#faf6f0] rounded-2xl p-4 border border-[#e8ded1] my-3 text-left">
                  <p className="text-[11px] text-[#8c735e] font-semibold mb-1">남긴 응원 메시지</p>
                  <p className="text-xs text-stone-800 leading-relaxed font-serif">
                    &ldquo;{selectedProp.message || '작가님의 멋진 창작을 진심으로 응원합니다!'}&rdquo;
                  </p>
                </div>
                <p className="text-[10px] text-stone-400 font-mono">
                  {formatSponsorshipDisplayTime(selectedProp)}
                </p>
              </div>
            </div>
          );
        })()}

      {/* Artwork / User Room Gift Modal */}
      {(selectedArtwork || isRoomGiftOpen) && (
        <ArtworkModal
          artwork={selectedArtwork}
          artist={artist}
          onClose={handleCloseArtworkModal}
          onSponsorshipSuccess={handleSponsorshipSuccess}
        />
      )}

      {/* Guestbook Drawer (Isolated Write Form + 25-row Pagination + Delete) */}
      <GuestbookDrawer
        isOpen={isGuestbookOpen}
        onClose={handleCloseGuestbook}
        artistId={artist.id}
        artistName={artist.isPlaza || artist.isCafe || artist.isGrand ? artist.name : (artist.nickname || artist.name)}
        isUserRoom={Boolean(artist.isUserRoom)}
        isPlaza={Boolean(artist.isPlaza)}
        isCafe={Boolean(artist.isCafe)}
        isOwner={Boolean(
          user &&
            ((artist.userId && user.id === artist.userId) ||
              (user.artistId && normalizeArtistUuid(user.artistId) === normalizeArtistUuid(artist.id)) ||
              user.nickname === (artist.nickname || artist.name) ||
              user.nickname === artist.name)
        )}
        sponsorships={sponsorships}
        hasMore={hasMoreSponsorships}
        isLoadingMore={isLoadingMoreSponsorships}
        onLoadMore={handleLoadMoreSponsorships}
        onRecordAdded={handleGuestbookRecordAdded}
        onRecordDeleted={handleGuestbookRecordDeleted}
        onSelectRecord={handleSelectGuestbookRecord}
      />

      {/* Static Space Poster Modal (Cafe / Plaza / Bubble Gallery) */}
      <MemoizedCubePosterModal
        isOpen={isInfoOpen}
        artist={artist}
        onClose={handleCloseInfo}
      />

      {/* Gallery Exit Confirmation Modal */}
      {isExitConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-xs sm:max-w-sm bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-xl text-center">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-[#f2e8d9] border border-[#dcc3a1] flex items-center justify-center text-2xl">
              🚪
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[#4e342e] mb-2">로드맵으로 나가시겠습니까?</h3>
            <p className="text-xs text-[#8c735e] mb-5">
              현재 갤러리 전시 관람을 마치고 마을 로드맵으로 돌아갑니다.
            </p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setIsExitConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] text-[#5e4736] text-xs font-semibold hover:bg-[#e5d8c3]"
              >
                아니오
              </button>
              <button
                onClick={() => {
                  setIsExitConfirmOpen(false);
                  router.push('/worldmap');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] text-white text-xs font-semibold hover:bg-[#5e3a19]"
              >
                예
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Artist Studio Modal (동적 로드 + 열려있을 때만 마운트) */}
      {isStudioOpen && (
        <ArtistStudioModal
          isOpen={isStudioOpen}
          onClose={handleCloseStudio}
          targetArtistId={artist.id}
          currentArtist={artist}
          initialTab={studioInitialTab}
          onArtistUpdated={handleArtistUpdatedFromStudio}
          onPreviewCubeDecor={setPreviewCubeDecor}
          onStartDecorPlacement={handleStartDecorPlacement}
          onStartArtworkPlacement={handleStartArtworkPlacement}
          initialArtworkDraft={reopenArtworkDraft}
        />
      )}

      {/* Character Profile Modal (닫혀있을 때 온라인 프레즌스·이벤트 구독 차단) */}
      {selectedCharProfile && (
      <CharacterProfileModal
        target={selectedCharProfile}
        isSelf={Boolean(selectedCharProfile?.isSelf)}
        onSelectPerson={(person) => {
          const allArtists = getStoredArtists();
          const matched = allArtists.find((a) => a.id === person.id);
          const isSelfPerson = Boolean(
            user && (person.id === user.artistId || person.id === user.id || person.name === user.nickname)
          );
          if (matched) {
            setSelectedCharProfile({
              id: matched.id,
              userId: matched.userId,
              name: matched.nickname || matched.name,
              buildingName: matched.buildingName,
              isUserRoom: Boolean(matched.isUserRoom),
              isSelf: isSelfPerson,
              bio: matched.bio,
              statement: matched.statement,
              characterCustom: isSelfPerson ? user?.characterCustom : matched.characterCustom,
            });
          } else {
            setSelectedCharProfile({
              ...person,
              isSelf: isSelfPerson,
            });
          }
        }}
        onUpdateOwnPoster={(updated) => {
          if (!selectedCharProfile) return;
          if (selectedCharProfile.isSelf) {
            updateProfile({
              buildingName: updated.buildingName,
              bio: updated.bio,
              statement: updated.statement,
            });
          }
          const allArtists = getStoredArtists();
          const targetId = selectedCharProfile.id;
          if (allArtists.some((a) => a.id === targetId)) {
            const nextArtists = allArtists.map((a) =>
              a.id === targetId
                ? {
                    ...a,
                    buildingName: updated.buildingName,
                    bio: updated.bio,
                    statement: updated.statement,
                  }
                : a
            );
            saveArtistsToStorage(nextArtists, { exactArtworkArtistId: targetId });
            const updatedTarget = nextArtists.find((a) => a.id === targetId);
            // updateProfile()이 이미 본인(user.isArtist) artists 테이블을 갱신하므로 중복 DB 호출 방지
            if (updatedTarget && !updatedTarget.isUserRoom && !(selectedCharProfile.isSelf && user?.isArtist)) {
              upsertArtistMetaToSupabase(updatedTarget);
            }
            if (artist && artist.id === targetId) {
              setArtist({
                ...artist,
                buildingName: updated.buildingName,
                bio: updated.bio,
                statement: updated.statement,
              });
            }
            window.dispatchEvent(new CustomEvent('oag-artists-updated', { detail: updatedTarget }));
          }
          setSelectedCharProfile({
            ...selectedCharProfile,
            buildingName: updated.buildingName,
            bio: updated.bio,
            statement: updated.statement,
          });
          playSfx('gift');
        }}
        onVisitSpace={(targetId) => {
          const isSelfVisit = Boolean(selectedCharProfile?.isSelf || targetId === '__SELF__');
          setSelectedCharProfile(null);
          if (isSelfVisit) {
            window.dispatchEvent(new CustomEvent('oag-open-my-studio'));
            return;
          }
          playSfx('enter');
          router.push(`/gallery/${targetId}`);
        }}
        onClose={() => setSelectedCharProfile(null)}
      />
      )}
    </div>
  );
}
