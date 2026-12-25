'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Artist,
  Artwork,
  ArtworkFrameStyle,
  ArtworkPlacementDraft,
  CubeDecorCategory,
  CubeDecorConfig,
  CubeDecorItem,
} from '@/types';
import { useUser } from '@/context/UserContext';
import {
  CUBE_DECOR_CATEGORIES,
  CUBE_DECOR_ITEMS,
  DEFAULT_CUBE_DECOR,
  normalizeCubeDecor,
} from '@/lib/cubeDecorCatalog';
import { CubeDecorItemIcon } from '@/components/artist/CubeDecorItemIcon';
import {
  fetchSingleArtistFromSupabase,
  getCachedSingleArtist,
  getStoredArtists,
  saveArtistsToStorage,
  isSupabaseConfigured,
  upsertArtistMetaToSupabase,
  upsertArtistToSupabase,
  upsertArtworkToSupabase,
  deleteArtworkFromSupabase,
  uploadArtworkWebpToSupabaseStorage,
  deleteArtworkImageFromSupabaseStorage,
  generateUuid,
} from '@/lib/supabase';
import {
  ARTWORK_UPLOAD_HELPER_TEXT,
  formatFileSizeKb,
  optimizeArtworkImageToWebp,
  validateArtworkImageFile,
} from '@/lib/imageOptimizer';
import {
  ARTWORK_GAP_M,
  ARTWORK_MIN_FOOTPRINT_W,
  resolveGalleryArtworkLayout,
} from '@/lib/artworkWallLayout';
import {
  getDefaultLpDataUrl,
  isMusicArtistField,
  isMusicArtworkItem,
  parseMusicLink,
} from '@/lib/musicArtwork';

const sanitizeDigitsOnly = (val: string, maxLen: number): string =>
  String(val || '').replace(/[^0-9]/g, '').slice(0, maxLen);

const handleDigitsOnlyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const allowedKeys = [
    'Backspace',
    'Delete',
    'Tab',
    'Escape',
    'Enter',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
  ];
  if (allowedKeys.includes(e.key)) return;
  if (/^[0-9]$/.test(e.key)) return;
  e.preventDefault();
};

interface ArtistStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetArtistId?: string;
  currentArtist?: Artist | null;
  initialTab?: 'artworks' | 'shop' | 'location';
  onArtistUpdated?: (updatedArtist: Artist, options?: { preserveArtworks?: boolean }) => void;
  onPreviewCubeDecor?: (previewDecor: CubeDecorConfig | null) => void;
  onStartDecorPlacement?: (initialItemId?: string) => void;
  onStartArtworkPlacement?: (draft: ArtworkPlacementDraft) => void;
  initialArtworkDraft?: ArtworkPlacementDraft | null;
}

const MAX_ARTWORKS_PER_WALL = 2;

const ARTWORK_FRAME_OPTIONS: Array<{
  id: ArtworkFrameStyle;
  label: string;
  swatchClass: string;
}> = [
  { id: 'none', label: '없음', swatchClass: 'bg-stone-100 border-dashed border-stone-400' },
  { id: 'white', label: '화이트', swatchClass: 'bg-[#f8f6f2] border-stone-300 shadow-inner' },
  { id: 'wood', label: '우드', swatchClass: 'bg-[#a47649] border-[#78512b]' },
  { id: 'black', label: '블랙', swatchClass: 'bg-[#1e1f22] border-stone-900' },
];

export const ArtistStudioModal: React.FC<ArtistStudioModalProps> = ({
  isOpen,
  onClose,
  targetArtistId,
  currentArtist = null,
  initialTab = 'artworks',
  onArtistUpdated,
  onPreviewCubeDecor,
  onStartDecorPlacement,
  onStartArtworkPlacement,
  initialArtworkDraft = null,
}) => {
  const router = useRouter();
  const { user, updateProfile, playSfx } = useUser();
  const currentArtistRef = useRef<Artist | null>(currentArtist || null);
  currentArtistRef.current = currentArtist || null;

  const [studioTab, setStudioTab] = useState<'artworks' | 'shop' | 'location'>('shop');
  const [shopCategory, setShopCategory] = useState<CubeDecorCategory>('wallpaper');
  const [storageCategory, setStorageCategory] = useState<CubeDecorCategory>('wallpaper');
  const [purchaseConfirm, setPurchaseConfirm] = useState<
    | { kind: 'single'; item: CubeDecorItem }
    | { kind: 'preview'; items: CubeDecorItem[]; totalCost: number }
    | null
  >(null);
  const [previewDecor, setPreviewDecor] = useState<CubeDecorConfig | null>(null);
  const [isPreviewCollapsed, setIsPreviewCollapsed] = useState(false);
  const [myArtist, setMyArtist] = useState<Artist | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [isSubmittingArtwork, setIsSubmittingArtwork] = useState(false);
  const [isOptimizingArtwork, setIsOptimizingArtwork] = useState(false);

  // Create artist profile form (for visitors converting to artists)
  const [newGalBuilding, setNewGalBuilding] = useState('');
  const [newGalBio, setNewGalBio] = useState('');
  const [newGalStatement, setNewGalStatement] = useState('');
  const [newGalPortfolio, setNewGalPortfolio] = useState('');

  // Add / Edit artwork form state
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingBlobUrlRef = useRef<string | null>(null);
  const optimizeGenRef = useRef(0);
  const userRef = useRef(user);
  userRef.current = user;
  const [editingArtworkId, setEditingArtworkId] = useState<string | null>(null);
  const editingArtworkIdRef = useRef<string | null>(null);
  editingArtworkIdRef.current = editingArtworkId;
  const [artWallY, setArtWallY] = useState<number | undefined>(undefined);
  const [deleteConfirmArtId, setDeleteConfirmArtId] = useState<string | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artYear, setArtYear] = useState('');
  const [artMedium, setArtMedium] = useState('');
  const [artWidthCm, setArtWidthCm] = useState('');
  const [artHeightCm, setArtHeightCm] = useState('');
  const [artDesc, setArtDesc] = useState('');
  const [artMusicUrl, setArtMusicUrl] = useState('');
  const [artImgUrl, setArtImgUrl] = useState('');
  const [artFileName, setArtFileName] = useState('');
  const [pendingArtworkFile, setPendingArtworkFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState('');
  const [artWall, setArtWall] = useState<'north' | 'east' | 'south' | 'west'>('north');
  const [artWallPos, setArtWallPos] = useState<number>(0);
  const [artFrameStyle, setArtFrameStyle] = useState<ArtworkFrameStyle>('none');

  const revokePendingBlobUrl = () => {
    if (pendingBlobUrlRef.current) {
      URL.revokeObjectURL(pendingBlobUrlRef.current);
      pendingBlobUrlRef.current = null;
    }
    setPendingPreviewUrl('');
  };

  useEffect(() => {
    return () => {
      revokePendingBlobUrl();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setPreviewDecor(null);
      setIsPreviewCollapsed(false);
      setPurchaseConfirm(null);
      setPendingArtworkFile(null);
      revokePendingBlobUrl();
      onPreviewCubeDecor?.(null);
      return;
    }
    const currentUser = userRef.current;
    setNotice(null);
    setErrorNotice(null);
    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    setStorageCategory('wallpaper');
    setPurchaseConfirm(null);
    onPreviewCubeDecor?.(null);
    setEditingArtworkId(null);
    setDeleteConfirmArtId(null);
    setPendingArtworkFile(null);
    revokePendingBlobUrl();
    setIsOptimizingArtwork(false);
    setArtFrameStyle('none');
    setArtWallY(undefined);
    setArtMusicUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';

    // Restore draft if returning from 3D Direct Wall Placement via '정보 수정'
    if (initialArtworkDraft) {
      const aw = initialArtworkDraft.artwork;
      setEditingArtworkId(initialArtworkDraft.mode === 'edit' ? aw.id : null);
      setArtTitle(aw.title || '');
      setArtYear(sanitizeDigitsOnly(aw.year || '', 4));
      setArtMedium(aw.medium || '');
      const dimMatch = (aw.dimensions || '').match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
      setArtWidthCm(sanitizeDigitsOnly(String(dimMatch ? Math.round(parseFloat(dimMatch[1])) : Math.round((aw.widthMeter || 1.2) * 100)), 3));
      setArtHeightCm(sanitizeDigitsOnly(String(dimMatch ? Math.round(parseFloat(dimMatch[2])) : Math.round((aw.heightMeter || 1.5) * 100)), 3));
      setArtDesc(aw.description || '');
      setArtMusicUrl(aw.musicUrl || '');
      setArtFrameStyle(aw.frameStyle || 'none');
      setArtWall(aw.wall === 'east' ? 'north' : aw.wall);
      setArtWallPos(aw.wallPosition || 0);
      setArtWallY(typeof aw.wallY === 'number' && Number.isFinite(aw.wallY) ? aw.wallY : undefined);
      if (initialArtworkDraft.pendingFile) {
        setPendingArtworkFile(initialArtworkDraft.pendingFile);
        const restoredUrl = aw.imageUrl || '';
        if (restoredUrl.startsWith('blob:')) {
          pendingBlobUrlRef.current = restoredUrl;
        }
        setPendingPreviewUrl(restoredUrl);
        setArtFileName(`${initialArtworkDraft.pendingFile.name} (WebP 최적화 완료)`);
        setArtImgUrl(initialArtworkDraft.previousImageUrl || '');
      } else {
        setArtImgUrl(aw.imageUrl || '');
        setArtFileName('');
      }
    }
    let cancelled = false;
    const allArtists = getStoredArtists();
    const resolvedId = targetArtistId || currentUser?.artistId;
    const livePropArtist =
      currentArtistRef.current && resolvedId && currentArtistRef.current.id === resolvedId
        ? currentArtistRef.current
        : null;
    const cachedFound = resolvedId
      ? getCachedSingleArtist(resolvedId) || allArtists.find((a) => a.id === resolvedId) || null
      : null;
    const baseFound = livePropArtist || cachedFound;
    const found: Artist | null = baseFound
      ? {
          ...baseFound,
          artworks:
            Array.isArray(livePropArtist?.artworks) && livePropArtist.artworks.length > 0
              ? livePropArtist.artworks
              : Array.isArray(cachedFound?.artworks) && cachedFound.artworks.length > 0
              ? cachedFound.artworks
              : baseFound.artworks || [],
        }
      : null;
    setMyArtist(found);

    if (found) {
      const installableWalls: Array<'north' | 'south' | 'west'> = ['north', 'south', 'west'];
      const computeInitialSpot = (targetArtist: Artist) => {
        const resolvedExisting = resolveGalleryArtworkLayout(targetArtist.artworks || []);
        const openWall =
          installableWalls.find((w) => {
            const count = targetArtist.artworks.filter((aw) => (resolvedExisting.get(aw.id)?.wall || aw.wall) === w).length;
            return count < MAX_ARTWORKS_PER_WALL;
          }) || 'north';
        const onWall = targetArtist.artworks
          .filter((aw) => (resolvedExisting.get(aw.id)?.wall || aw.wall) === openWall)
          .map((aw) => {
            const slot = resolvedExisting.get(aw.id);
            return { u: slot ? slot.u : aw.wallPosition * 2.1, w: Math.max(slot ? slot.artW : aw.widthMeter || 1.2, ARTWORK_MIN_FOOTPRINT_W) };
          });
        const newW = 1.2;
        const maxU = 6.0 * 0.5 - newW * 0.5 - 0.08;
        const overlaps = (uVal: number) =>
          onWall.some((ex) => Math.abs(uVal - ex.u) < (ex.w + newW) * 0.5 + ARTWORK_GAP_M - 0.001);
        let initU = 0;
        if (overlaps(0)) {
          const cands: number[] = [];
          onWall.forEach((ex) => {
            const d = (ex.w + newW) * 0.5 + ARTWORK_GAP_M;
            if (ex.u - d >= -maxU) cands.push(ex.u - d);
            if (ex.u + d <= maxU) cands.push(ex.u + d);
          });
          if (!overlaps(-maxU)) cands.push(-maxU);
          if (!overlaps(maxU)) cands.push(maxU);
          const valid = cands.filter((c) => !overlaps(c)).sort((a, b) => Math.abs(a) - Math.abs(b));
          if (valid.length > 0) initU = valid[0];
        }
        return { wall: openWall, posNorm: Number((initU / 2.1).toFixed(3)) };
      };
      if (!initialArtworkDraft) {
        const initSpot = computeInitialSpot(found);
        setArtWall(initSpot.wall);
        setArtWallPos(initSpot.posNorm);
        if (isMusicArtistField(found.artistField || currentUser?.artistField)) {
          setArtWidthCm('100');
          setArtHeightCm('100');
          setArtFrameStyle('none');
        }
      }
      if (found.isUserRoom || !currentUser?.isArtist) {
        setStudioTab(initialTab === 'location' ? 'location' : 'shop');
      } else {
        setStudioTab(initialTab);
      }
      // Hydrate latest artworks for this single artist from Supabase (lightweight directory cache omits heavy Base64 artworks)
      if (!found.isUserRoom && !found.isCafe && !found.isPlaza) {
        fetchSingleArtistFromSupabase(found.id).then((liveArtist) => {
          if (cancelled || !liveArtist) return;
          setMyArtist(liveArtist);
          if (!initialArtworkDraft && !editingArtworkIdRef.current) {
            const liveSpot = computeInitialSpot(liveArtist);
            setArtWall(liveSpot.wall);
            setArtWallPos(liveSpot.posNorm);
          }
        });
      }
    } else if (currentUser) {
      setNewGalBuilding(currentUser.isArtist ? `${currentUser.nickname}의 갤러리` : `${currentUser.nickname}의 큐브`);
      setNewGalPortfolio(
        currentUser.snsLinks?.portfolioUrl || currentUser.snsLinks?.homepage || currentUser.snsLinks?.instagram || ''
      );
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, targetArtistId, initialTab, user?.id, user?.artistId, user?.isArtist]);

  // Keep open Studio modal live-synced when PC/Mobile updates artworks, cubeDecor, or ownedItems via Realtime
  useEffect(() => {
    if (!isOpen) return;
    const resolvedId = targetArtistId || user?.artistId;
    if (!resolvedId) return;
    const syncLatestArtist = () => {
      const latestProp =
        currentArtistRef.current && currentArtistRef.current.id === resolvedId
          ? currentArtistRef.current
          : null;
      const cachedSingle = getCachedSingleArtist(resolvedId);
      const fromDir = getStoredArtists().find((a) => a.id === resolvedId) || null;
      const source = latestProp || cachedSingle || fromDir;
      if (!source) return;
      setMyArtist((prev) => {
        if (!prev || prev.id !== source.id) return source;
        const mergedDecor = userRef.current?.cubeDecor || source.cubeDecor || prev.cubeDecor;
        const nextArtworks =
          Array.isArray(latestProp?.artworks) && latestProp.artworks.length >= 0
            ? latestProp.artworks
            : Array.isArray(cachedSingle?.artworks)
            ? cachedSingle.artworks
            : prev.artworks;
        return {
          ...prev,
          ...source,
          artworks: nextArtworks,
          cubeDecor: mergedDecor,
        };
      });
    };
    syncLatestArtist();
    window.addEventListener('oag-artists-updated', syncLatestArtist);
    return () => {
      window.removeEventListener('oag-artists-updated', syncLatestArtist);
    };
  }, [isOpen, targetArtistId, user?.artistId, user?.cubeDecor, currentArtist]);

  const isRegularCubeOwner = Boolean((myArtist && myArtist.isUserRoom) || !user?.isArtist);

  if (!isOpen) return null;

  const commitArtistChanges = (
    updatedArtist: Artist,
    message: string,
    options?: { skipSupabase?: boolean; preserveArtworks?: boolean }
  ) => {
    const preserveArtworks = Boolean(options?.preserveArtworks);
    const livePropArtist =
      currentArtistRef.current && currentArtistRef.current.id === updatedArtist.id
        ? currentArtistRef.current
        : null;
    const cachedSingle = getCachedSingleArtist(updatedArtist.id);
    const safeArtworks =
      preserveArtworks && (!Array.isArray(updatedArtist.artworks) || updatedArtist.artworks.length === 0)
        ? livePropArtist?.artworks && livePropArtist.artworks.length > 0
          ? livePropArtist.artworks
          : cachedSingle?.artworks && cachedSingle.artworks.length > 0
          ? cachedSingle.artworks
          : updatedArtist.artworks || []
        : updatedArtist.artworks || [];
    const finalArtist: Artist =
      safeArtworks === updatedArtist.artworks ? updatedArtist : { ...updatedArtist, artworks: safeArtworks };

    const allArtists = getStoredArtists();
    const exists = allArtists.some((a) => a.id === finalArtist.id);
    const nextArtists = exists
      ? allArtists.map((a) => (a.id === finalArtist.id ? finalArtist : a))
      : [...allArtists, finalArtist];

    saveArtistsToStorage(
      nextArtists,
      preserveArtworks ? undefined : { exactArtworkArtistId: finalArtist.id }
    );
    if (!options?.skipSupabase && !finalArtist.isUserRoom) {
      upsertArtistToSupabase(finalArtist);
    }
    setMyArtist(finalArtist);
    onArtistUpdated?.(finalArtist, { preserveArtworks });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('oag-artists-updated', {
          detail: preserveArtworks ? { ...finalArtist, __preserveArtworks: true } : finalArtist,
        })
      );
    }
    setNotice(message);
  };

  const notifyAdminArtworkRegistered = async (payload: {
    member: {
      nickname: string;
      email: string;
      userId: string;
      name?: string;
    };
    artist: {
      artistId: string;
      stageName: string;
      galleryName?: string;
      field?: string;
      instagram?: string;
      youtube?: string;
      homepage?: string;
      portfolioUrl?: string;
      bio?: string;
      statement?: string;
    };
    artwork: {
      id: string;
      title?: string;
      year?: string;
      medium?: string;
      dimensions?: string;
      wall?: string;
      description?: string;
    };
  }) => {
    try {
      const response = await fetch('/api/notify-artwork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        console.warn('[notify-artwork] 관리자 알림 메일 발송 실패 (작품 등록은 정상 유지됨):', response.status, errText);
      }
    } catch (err) {
      console.warn('[notify-artwork] 관리자 알림 메일 요청 예외 (작품 등록은 정상 유지됨):', err);
    }
  };

  const CUBE_W = 6.0;
  const CUBE_H = 3.0;
  const WALL_SCALE = CUBE_W * 0.35; // 2.1m

  const computePhysicalMeters = (wStr: string, hStr: string) => {
    const rawW = parseFloat(wStr);
    const rawH = parseFloat(hStr);
    const hasValidSize = Number.isFinite(rawW) && rawW > 0 && Number.isFinite(rawH) && rawH > 0;
    const wCm = Math.max(10, Math.min(580, Number.isFinite(rawW) && rawW > 0 ? rawW : 120));
    const hCm = Math.max(10, Math.min(280, Number.isFinite(rawH) && rawH > 0 ? rawH : 150));
    const widthMeter = Number((wCm / 100).toFixed(3));
    const heightMeter = Number((hCm / 100).toFixed(3));
    return { wCm: Math.round(wCm), hCm: Math.round(hCm), widthMeter, heightMeter, hasValidSize };
  };

  const computeArtworkCenterY = (heightMeter: number) =>
    Math.max(heightMeter * 0.5 + 0.14, Math.min(CUBE_H - heightMeter * 0.5 - 0.08, 1.50));

  const clampSafeWallPos = (pos: number, widthMeter = 1.2) => {
    const maxU = Math.max(0.02, CUBE_W * 0.5 - widthMeter * 0.5 - 0.08);
    const maxNorm = maxU / WALL_SCALE;
    return Math.max(-maxNorm, Math.min(maxNorm, pos));
  };

  const getWallCountExcludingEdit = (
    artistObj: Artist | null,
    wall: 'north' | 'east' | 'south' | 'west',
    excludeId: string | null = editingArtworkId
  ) => {
    if (!artistObj) return 0;
    const resolved = resolveGalleryArtworkLayout(artistObj.artworks || []);
    return artistObj.artworks.filter((aw) => (resolved.get(aw.id)?.wall || aw.wall) === wall && aw.id !== excludeId).length;
  };

  const getWallIntervals = (
    artistObj: Artist | null,
    wall: 'north' | 'east' | 'south' | 'west',
    excludeId: string | null = editingArtworkId
  ) => {
    if (!artistObj) return [] as Array<{ u: number; w: number }>;
    const resolved = resolveGalleryArtworkLayout(artistObj.artworks || []);
    return artistObj.artworks
      .filter((aw) => (resolved.get(aw.id)?.wall || aw.wall) === wall && aw.id !== excludeId)
      .map((aw) => {
        const slot = resolved.get(aw.id);
        const awW = slot ? slot.artW : Math.max(0.1, Math.min(CUBE_W - 0.16, aw.widthMeter || 1.2));
        const maxExU = Math.max(0.02, CUBE_W * 0.5 - awW * 0.5 - 0.08);
        const awU = slot ? slot.u : Math.max(-maxExU, Math.min(maxExU, aw.wallPosition * WALL_SCALE));
        return { u: awU, w: Math.max(awW, ARTWORK_MIN_FOOTPRINT_W) };
      });
  };

  const doesOverlapIntervals = (
    u: number,
    w: number,
    intervals: Array<{ u: number; w: number }>
  ) => {
    const effW = Math.max(w, ARTWORK_MIN_FOOTPRINT_W);
    return intervals.some(
      (ex) => Math.abs(u - ex.u) < (ex.w + effW) * 0.5 + ARTWORK_GAP_M - 0.001
    );
  };

  const resolveNonOverlappingU = (
    artistObj: Artist | null,
    wall: 'north' | 'east' | 'south' | 'west',
    desiredU: number,
    newW: number,
    excludeId: string | null = editingArtworkId
  ): { ok: boolean; u: number } => {
    const maxU = Math.max(0.02, CUBE_W * 0.5 - newW * 0.5 - 0.08);
    const clampedDesired = Math.max(-maxU, Math.min(maxU, desiredU));
    const intervals = getWallIntervals(artistObj, wall, excludeId);
    if (!doesOverlapIntervals(clampedDesired, newW, intervals)) {
      return { ok: true, u: clampedDesired };
    }
    const effNewW = Math.max(newW, ARTWORK_MIN_FOOTPRINT_W);
    const candidates: number[] = [];
    intervals.forEach((ex) => {
      const minDist = (ex.w + effNewW) * 0.5 + ARTWORK_GAP_M;
      const leftCand = ex.u - minDist;
      const rightCand = ex.u + minDist;
      if (leftCand >= -maxU - 0.0001 && leftCand <= maxU + 0.0001) {
        const c = Math.max(-maxU, Math.min(maxU, leftCand));
        if (!doesOverlapIntervals(c, newW, intervals)) candidates.push(c);
      }
      if (rightCand >= -maxU - 0.0001 && rightCand <= maxU + 0.0001) {
        const c = Math.max(-maxU, Math.min(maxU, rightCand));
        if (!doesOverlapIntervals(c, newW, intervals)) candidates.push(c);
      }
    });
    if (!doesOverlapIntervals(-maxU, newW, intervals)) candidates.push(-maxU);
    if (!doesOverlapIntervals(maxU, newW, intervals)) candidates.push(maxU);
    if (candidates.length === 0) {
      return { ok: false, u: clampedDesired };
    }
    candidates.sort((a, b) => Math.abs(a - clampedDesired) - Math.abs(b - clampedDesired));
    return { ok: true, u: candidates[0] };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateArtworkImageFile(file);
    if (!validation.ok) {
      const msg =
        validation.message || 'JPG, PNG, WebP 형식 및 장당 최대 10MB 이하 파일만 업로드할 수 있습니다.';
      setNotice(null);
      setErrorNotice(msg);
      window.alert(msg);
      e.target.value = '';
      return;
    }
    setErrorNotice(null);
    const myOptGen = ++optimizeGenRef.current;
    setIsOptimizingArtwork(true);
    setPendingArtworkFile(null);
    revokePendingBlobUrl();
    setArtFileName(`${file.name} (WebP 최적화 중...)`);
    try {
      const optimized = await optimizeArtworkImageToWebp(file);
      if (optimizeGenRef.current !== myOptGen) return;
      const previewUrl = URL.createObjectURL(optimized.file);
      pendingBlobUrlRef.current = previewUrl;
      setPendingPreviewUrl(previewUrl);
      setPendingArtworkFile(optimized.file);
      setArtFileName(
        `${optimized.file.name} (${formatFileSizeKb(optimized.optimizedBytes)} WebP 최적화 완료)`
      );
    } catch (err) {
      if (optimizeGenRef.current !== myOptGen) return;
      setPendingArtworkFile(null);
      revokePendingBlobUrl();
      setArtFileName('');
      const msg =
        err instanceof Error
          ? err.message
          : '이미지 파일 WebP 최적화에 실패했습니다. JPG, PNG, WebP 이미지를 선택해주세요.';
      setErrorNotice(msg);
      window.alert(msg);
      e.target.value = '';
    } finally {
      if (optimizeGenRef.current === myOptGen) {
        setIsOptimizingArtwork(false);
      }
    }
  };

  const handleCreateOwnGallery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const isRegular = !user.isArtist;
    const newId = generateUuid();
    const created: Artist = {
      id: newId,
      userId: user.id,
      name: user.nickname || user.name,
      nickname: user.nickname,
      avatar: isRegular ? '🏠' : '🎨',
      bio: newGalBio.trim() || (isRegular ? '' : '나만의 3D 코티지 갤러리에서 작품을 선보입니다.'),
      statement: newGalStatement.trim() || (isRegular ? '놀러 오신 분들 편히 쉬다 가세요!' : '공간을 거닐며 작품의 여운을 느껴보세요.'),
      artistField: user.artistField,
      snsLinks: user.snsLinks,
      portfolioUrl: newGalPortfolio.trim() || user.snsLinks?.portfolioUrl || user.snsLinks?.homepage || '',
      characterCustom: user.characterCustom,
      themeColor: 'auto',
      buildingType: 'atelier1',
      buildingName: newGalBuilding.trim() || (isRegular ? `${user.nickname}의 큐브` : `${user.nickname}의 갤러리`),
      isUserRoom: isRegular,
      hideFromWorldMap: true,
      coordinates: { x: 52, y: 62 },
      visitorCount: 1,
      artworks: [],
    };

    updateProfile({
      artistId: newId,
      isArtist: Boolean(user.isArtist),
      buildingName: created.buildingName,
      bio: created.bio,
      statement: created.statement,
    });
    commitArtistChanges(
      created,
      isRegular ? '내 큐브가 개설되었습니다!' : '내 갤러리가 개설되었습니다!',
      { skipSupabase: isRegular }
    );
    playSfx('gift');
    onClose();
    router.push(`/gallery/${newId}`);
  };

  const pickNextAvailableWall = (artistObj: Artist | null): 'north' | 'south' | 'west' => {
    const installableWalls: Array<'north' | 'south' | 'west'> = ['north', 'south', 'west'];
    if (!artistObj) return 'north';
    return (
      installableWalls.find(
        (w) => artistObj.artworks.filter((aw) => aw.wall === w).length < MAX_ARTWORKS_PER_WALL
      ) || 'north'
    );
  };

  const resetArtworkForm = (artistRef: Artist | null = myArtist) => {
    revokePendingBlobUrl();
    setPendingArtworkFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    const nextWall = pickNextAvailableWall(artistRef);
    const resolved = resolveNonOverlappingU(artistRef, nextWall, 0, 1.2, null);
    const isMusicOwner = isMusicArtistField(artistRef?.artistField || user?.artistField);
    setEditingArtworkId(null);
    setArtTitle('');
    setArtYear('');
    setArtMedium('');
    setArtWidthCm(isMusicOwner ? '100' : '');
    setArtHeightCm(isMusicOwner ? '100' : '');
    setArtDesc('');
    setArtMusicUrl('');
    setArtImgUrl('');
    setArtFileName('');
    setArtWall(nextWall);
    setArtWallPos(Number((resolved.u / WALL_SCALE).toFixed(3)));
    setArtWallY(undefined);
    setArtFrameStyle('none');
    setErrorNotice(null);
  };

  const handleStartEditArtwork = (aw: Artwork) => {
    playSfx('click');
    setNotice(null);
    setErrorNotice(null);
    revokePendingBlobUrl();
    setPendingArtworkFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setEditingArtworkId(aw.id);
    setArtTitle(aw.title || '');
    setArtYear(sanitizeDigitsOnly(aw.year || '', 4));
    setArtMedium(aw.medium || '');
    const dimMatch = (aw.dimensions || '').match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
    const parsedW = dimMatch ? Math.round(parseFloat(dimMatch[1])) : Math.round((aw.widthMeter || 1.2) * 100);
    const parsedH = dimMatch ? Math.round(parseFloat(dimMatch[2])) : Math.round((aw.heightMeter || 1.5) * 100);
    setArtWidthCm(sanitizeDigitsOnly(String(parsedW), 3));
    setArtHeightCm(sanitizeDigitsOnly(String(parsedH), 3));
    setArtDesc(aw.description || '');
    setArtMusicUrl(aw.musicUrl || '');
    setArtImgUrl(aw.imageUrl || '');
    setArtFileName('');
    setArtWall(aw.wall === 'east' ? 'north' : aw.wall);
    setArtWallPos(aw.wallPosition || 0);
    setArtWallY(typeof aw.wallY === 'number' && Number.isFinite(aw.wallY) ? aw.wallY : undefined);
    setArtFrameStyle(aw.frameStyle || 'none');
    modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLaunchDirectWallPlacement = () => {
    if (!myArtist || !onStartArtworkPlacement || isSubmittingArtwork || isOptimizingArtwork) return;
    setErrorNotice(null);

    const prevArtwork = editingArtworkId ? myArtist.artworks.find((aw) => aw.id === editingArtworkId) : undefined;
    const isMusicMode = Boolean(
      isMusicArtistField(myArtist.artistField || user?.artistField) ||
        prevArtwork?.isMusicArtwork ||
        (prevArtwork?.musicUrl && prevArtwork.musicUrl.trim().length > 0)
    );

    const phys = isMusicMode
      ? { wCm: 100, hCm: 100, widthMeter: 1.0, heightMeter: 1.0, hasValidSize: true }
      : computePhysicalMeters(artWidthCm, artHeightCm);
    const { wCm, hCm, widthMeter, heightMeter, hasValidSize } = phys;
    if (!hasValidSize) {
      setNotice(null);
      setErrorNotice('작품의 가로와 세로 크기(cm)를 숫자로 입력해주세요.');
      return;
    }

    let normalizedMusicUrl = '';
    let normalizedMusicPlatform: 'youtube' | 'soundcloud' | undefined = undefined;
    if (isMusicMode) {
      const parsedLink = parseMusicLink(artMusicUrl);
      if (!parsedLink.ok || !parsedLink.platform) {
        setNotice(null);
        setErrorNotice(parsedLink.error || '유튜브(YouTube) 또는 사운드클라우드(SoundCloud) 링크를 입력해주세요.');
        return;
      }
      normalizedMusicUrl = parsedLink.url;
      normalizedMusicPlatform = parsedLink.platform;
    }

    const cleanImg = artImgUrl.trim();
    const previewOrUrl = pendingArtworkFile ? (pendingPreviewUrl || URL.createObjectURL(pendingArtworkFile)) : cleanImg;
    if (!isMusicMode && !previewOrUrl) {
      setNotice(null);
      setErrorNotice('작품 이미지 파일을 선택하거나 이미지 URL을 입력해주세요.');
      return;
    }
    if (!pendingArtworkFile && cleanImg.toLowerCase().startsWith('blob:')) {
      setNotice(null);
      setErrorNotice('임시 이미지 링크(blob:)는 저장할 수 없습니다. 이미지 파일을 다시 선택해주세요.');
      return;
    }

    // Pick initial wall & non-overlapping position across north / west / south
    const installableWalls: Array<'north' | 'west' | 'south'> = ['north', 'west', 'south'];
    let chosenWall: 'north' | 'west' | 'south' =
      artWall === 'south' || artWall === 'west' ? artWall : 'north';
    let chosenPos = artWallPos;

    const tryWall = (w: 'north' | 'west' | 'south', desiredNorm: number) => {
      if (getWallCountExcludingEdit(myArtist, w, editingArtworkId) >= MAX_ARTWORKS_PER_WALL) return null;
      const desiredU = clampSafeWallPos(desiredNorm, widthMeter) * WALL_SCALE;
      const res = resolveNonOverlappingU(myArtist, w, desiredU, widthMeter, editingArtworkId);
      if (!res.ok) return null;
      return Number((res.u / WALL_SCALE).toFixed(3));
    };

    const currentAttempt = tryWall(chosenWall, chosenPos);
    if (currentAttempt !== null) {
      chosenPos = currentAttempt;
    } else {
      let foundAlt = false;
      for (const w of installableWalls) {
        const altPos = tryWall(w, 0);
        if (altPos !== null) {
          chosenWall = w;
          chosenPos = altPos;
          foundAlt = true;
          break;
        }
      }
      if (!foundAlt) {
        setNotice(null);
        setErrorNotice('설치 가능한 벽면 공간이 가득 찼습니다. (최대 6점 · 벽면당 2점) 기존 작품을 정리하거나 크기를 줄여주세요.');
        return;
      }
    }

    const draftArtwork: Artwork = {
      id: editingArtworkId || `art-${Date.now()}`,
      artistId: myArtist.id,
      title: artTitle.trim(),
      year: sanitizeDigitsOnly(artYear, 4),
      medium: artMedium.trim(),
      dimensions: `${wCm} x ${hCm} cm`,
      description: artDesc.trim(),
      imageUrl: previewOrUrl,
      wall: chosenWall,
      wallPosition: chosenPos,
      ...(typeof artWallY === 'number' && Number.isFinite(artWallY) ? { wallY: artWallY } : {}),
      widthMeter,
      heightMeter,
      frameStyle: isMusicMode ? 'none' : artFrameStyle,
      ...(isMusicMode
        ? {
            musicUrl: normalizedMusicUrl,
            musicPlatform: normalizedMusicPlatform,
            isMusicArtwork: true,
          }
        : {}),
      sponsorshipCount: prevArtwork?.sponsorshipCount || { postit: 0, bouquet: 0, pot: 0, coffee: 0, paint: 0, wreath: 0, teddy: 0, monstera: 0, guestbook: 0 },
    };

    // Hand ownership of blob URL to GalleryPage placement flow so unmount/close does not revoke it prematurely
    if (pendingArtworkFile) {
      pendingBlobUrlRef.current = null;
    }

    playSfx('click');
    onStartArtworkPlacement({
      mode: editingArtworkId ? 'edit' : 'create',
      artwork: draftArtwork,
      pendingFile: pendingArtworkFile,
      previousImageUrl: prevArtwork?.imageUrl || '',
    });
  };

  const handleAddArtwork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myArtist || isSubmittingArtwork || isOptimizingArtwork) return;
    setErrorNotice(null);

    const prevEditAw = editingArtworkId ? myArtist.artworks.find((aw) => aw.id === editingArtworkId) : undefined;
    const isMusicMode = Boolean(
      isMusicArtistField(myArtist.artistField || user?.artistField) ||
        prevEditAw?.isMusicArtwork ||
        (prevEditAw?.musicUrl && prevEditAw.musicUrl.trim().length > 0)
    );

    const phys = isMusicMode
      ? { wCm: 100, hCm: 100, widthMeter: 1.0, heightMeter: 1.0, hasValidSize: true }
      : computePhysicalMeters(artWidthCm, artHeightCm);
    const { wCm, hCm, widthMeter, heightMeter, hasValidSize } = phys;
    if (!hasValidSize) {
      setNotice(null);
      setErrorNotice('작품의 가로와 세로 크기(cm)를 숫자로 입력해주세요.');
      return;
    }

    let normalizedMusicUrl = '';
    let normalizedMusicPlatform: 'youtube' | 'soundcloud' | undefined = undefined;
    if (isMusicMode) {
      const parsedLink = parseMusicLink(artMusicUrl);
      if (!parsedLink.ok || !parsedLink.platform) {
        setNotice(null);
        setErrorNotice(parsedLink.error || '유튜브(YouTube) 또는 사운드클라우드(SoundCloud) 링크를 입력해주세요.');
        return;
      }
      normalizedMusicUrl = parsedLink.url;
      normalizedMusicPlatform = parsedLink.platform;
    }

    const cleanImg = artImgUrl.trim();
    if (!isMusicMode && !pendingArtworkFile && !cleanImg) {
      setNotice(null);
      setErrorNotice('작품 이미지 파일을 선택하거나 이미지 URL을 입력해주세요.');
      return;
    }
    if (!pendingArtworkFile && cleanImg.toLowerCase().startsWith('blob:')) {
      setNotice(null);
      setErrorNotice('임시 이미지 링크(blob:)는 저장할 수 없습니다. 이미지 파일을 다시 선택해주세요.');
      return;
    }

    const safeWall: 'north' | 'south' | 'west' = artWall === 'east' ? 'north' : artWall;
    const countOnTarget = getWallCountExcludingEdit(myArtist, safeWall, editingArtworkId);
    if (countOnTarget >= MAX_ARTWORKS_PER_WALL) {
      setNotice(null);
      setErrorNotice('동쪽 벽을 제외한 각 벽면에는 최대 2점까지만 설치할 수 있습니다. 다른 벽면을 선택해주세요.');
      return;
    }

    const desiredU = clampSafeWallPos(artWallPos, widthMeter) * WALL_SCALE;
    const resolvedSpot = resolveNonOverlappingU(myArtist, safeWall, desiredU, widthMeter, editingArtworkId);
    if (!resolvedSpot.ok) {
      setNotice(null);
      setErrorNotice('기존 작품과 겹치지 않는 공간이 부족합니다. 작품 크기를 줄이거나 다른 벽면을 선택해주세요.');
      return;
    }

    const safePos = Number((resolvedSpot.u / WALL_SCALE).toFixed(3));
    const cleanTitle = artTitle.trim();
    const cleanYear = sanitizeDigitsOnly(artYear, 4);
    const cleanMedium = artMedium.trim();
    const cleanDesc = artDesc.trim();
    const targetArtworkId = editingArtworkId || `art-${Date.now()}`;

    setIsSubmittingArtwork(true);
    let uploadedPublicUrl: string | null = null;
    try {
      let finalImageUrl = cleanImg;
      if (pendingArtworkFile) {
        if (!isSupabaseConfigured) {
          setNotice(null);
          setErrorNotice('Supabase Storage가 연결되지 않아 이미지를 업로드할 수 없습니다. 환경 설정을 확인해주세요.');
          return;
        }
        const uploadRes = await uploadArtworkWebpToSupabaseStorage(
          myArtist.id,
          pendingArtworkFile,
          targetArtworkId
        );
        if (!uploadRes.ok || !uploadRes.publicUrl) {
          setNotice(null);
          setErrorNotice(uploadRes.error || 'WebP 작품 이미지를 Supabase Storage에 업로드하지 못했습니다.');
          return;
        }
        uploadedPublicUrl = uploadRes.publicUrl;
        finalImageUrl = uploadRes.publicUrl;
      }

      if (editingArtworkId) {
        const prevArtwork = myArtist.artworks.find((aw) => aw.id === editingArtworkId);
        const previousImageUrl = prevArtwork?.imageUrl || '';
        const updated: Artist = {
          ...myArtist,
          artworks: myArtist.artworks.map((aw) =>
            aw.id === editingArtworkId
              ? {
                  ...aw,
                  title: cleanTitle,
                  year: cleanYear,
                  medium: cleanMedium,
                  dimensions: `${wCm} x ${hCm} cm`,
                  description: cleanDesc,
                  imageUrl: finalImageUrl,
                  wall: safeWall,
                  wallPosition: safePos,
                  ...(typeof artWallY === 'number' && Number.isFinite(artWallY) ? { wallY: artWallY } : {}),
                  widthMeter,
                  heightMeter,
                  frameStyle: isMusicMode ? 'none' : artFrameStyle,
                  ...(isMusicMode
                    ? {
                        musicUrl: normalizedMusicUrl,
                        musicPlatform: normalizedMusicPlatform,
                        isMusicArtwork: true,
                      }
                    : {}),
                }
              : aw
          ),
        };
        const editedAw = updated.artworks.find((aw) => aw.id === editingArtworkId);
        if (isSupabaseConfigured && editedAw) {
          const saveRes = await upsertArtworkToSupabase(editedAw);
          if (!saveRes.ok) {
            if (uploadedPublicUrl) {
              await deleteArtworkImageFromSupabaseStorage(uploadedPublicUrl);
            }
            setNotice(null);
            setErrorNotice(saveRes.error || '작품 수정 저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
            return;
          }
        }
        // 새 이미지로 교체 완료 후 Supabase Storage에 남아 있던 기존 이미지 파일 자동 정리
        if (previousImageUrl && previousImageUrl !== finalImageUrl) {
          void deleteArtworkImageFromSupabaseStorage(previousImageUrl);
        }
        commitArtistChanges(
          updated,
          cleanTitle ? `'${cleanTitle}' 작품이 수정되었습니다!` : '작품이 수정되었습니다!',
          { skipSupabase: true }
        );
        resetArtworkForm(updated);
        playSfx('gift');
        return;
      }

      const newArtwork: Artwork = {
        id: targetArtworkId,
        artistId: myArtist.id,
        title: cleanTitle,
        year: cleanYear,
        medium: cleanMedium,
        dimensions: `${wCm} x ${hCm} cm`,
        description: cleanDesc,
        imageUrl: finalImageUrl,
        wall: safeWall,
        wallPosition: safePos,
        ...(typeof artWallY === 'number' && Number.isFinite(artWallY) ? { wallY: artWallY } : {}),
        widthMeter,
        heightMeter,
        frameStyle: isMusicMode ? 'none' : artFrameStyle,
        ...(isMusicMode
          ? {
              musicUrl: normalizedMusicUrl,
              musicPlatform: normalizedMusicPlatform,
              isMusicArtwork: true,
            }
          : {}),
        sponsorshipCount: { postit: 0, bouquet: 0, pot: 0, coffee: 0, paint: 0, wreath: 0, teddy: 0, monstera: 0, guestbook: 0 },
      };

      const updated: Artist = {
        ...myArtist,
        artworks: [...myArtist.artworks, newArtwork],
      };

      // 1. 반드시 Supabase DB에 신규 작품(Storage URL) 데이터를 먼저 정상 저장 (기존 작가 메타/인테리어 덮어쓰기 방지)
      let isSavedToSupabase = false;
      if (isSupabaseConfigured) {
        let artworkSaveRes = await upsertArtworkToSupabase(newArtwork);
        if (!artworkSaveRes.ok) {
          const artistSaveRes = await upsertArtistMetaToSupabase(updated);
          if (!artistSaveRes.ok) {
            if (uploadedPublicUrl) {
              await deleteArtworkImageFromSupabaseStorage(uploadedPublicUrl);
            }
            console.warn('Supabase 작가 정보 저장 실패:', artistSaveRes.error);
            setNotice(null);
            setErrorNotice(artistSaveRes.error || '작가 정보 저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
            return;
          }
          artworkSaveRes = await upsertArtworkToSupabase(newArtwork);
        }
        if (!artworkSaveRes.ok) {
          if (uploadedPublicUrl) {
            await deleteArtworkImageFromSupabaseStorage(uploadedPublicUrl);
          }
          console.warn('Supabase 신규 작품 저장 실패:', artworkSaveRes.error);
          setNotice(null);
          setErrorNotice(artworkSaveRes.error || '신규 작품 저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
          return;
        }
        isSavedToSupabase = true;
      }

      commitArtistChanges(
        updated,
        cleanTitle ? `'${cleanTitle}' 작품이 갤러리에 걸렸습니다!` : '작품이 갤러리에 걸렸습니다!',
        { skipSupabase: true }
      );
      resetArtworkForm(updated);
      playSfx('gift');

      // 2. Supabase DB 정상 저장 완료 직후 관리자 알림 메일 발송 (지연/실패해도 작품 등록 유지)
      if (isSavedToSupabase) {
        void notifyAdminArtworkRegistered({
          member: {
            nickname: user?.nickname || updated.nickname || updated.name,
            email: user?.email || '',
            userId: user?.id || '',
            name: user?.name || '',
          },
          artist: {
            artistId: updated.id,
            stageName: updated.name || user?.nickname || '',
            galleryName: updated.buildingName,
            field: updated.artistField || user?.artistField || '',
            instagram: updated.snsLinks?.instagram || user?.snsLinks?.instagram || '',
            youtube: updated.snsLinks?.youtube || user?.snsLinks?.youtube || '',
            homepage: updated.snsLinks?.homepage || user?.snsLinks?.homepage || '',
            portfolioUrl: updated.portfolioUrl || updated.snsLinks?.portfolioUrl || user?.snsLinks?.portfolioUrl || '',
            bio: updated.bio || '',
            statement: updated.statement || '',
          },
          artwork: {
            id: newArtwork.id,
            title: newArtwork.title,
            year: newArtwork.year,
            medium: newArtwork.medium,
            dimensions: newArtwork.dimensions,
            wall: newArtwork.wall,
            description: newArtwork.description,
          },
        });
      }
    } finally {
      setIsSubmittingArtwork(false);
    }
  };

  const handleElevationClick = (
    wall: 'north' | 'east' | 'south' | 'west',
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (wall === 'east') return; // 동쪽 벽면은 설치 불가
    if (getWallCountExcludingEdit(myArtist, wall, editingArtworkId) >= MAX_ARTWORKS_PER_WALL) {
      setNotice(null);
      setErrorNotice('해당 벽면에는 최대 2점까지만 설치할 수 있습니다. 다른 벽면을 선택해주세요.');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const xPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const rawU = wall === 'west' ? -((xPct - 0.5) * CUBE_W) : (xPct - 0.5) * CUBE_W;
    const { widthMeter } = computePhysicalMeters(artWidthCm, artHeightCm);
    const resolved = resolveNonOverlappingU(myArtist, wall, rawU, widthMeter, editingArtworkId);
    if (!resolved.ok) {
      setNotice(null);
      setErrorNotice('기존 작품과 겹치지 않는 공간이 부족합니다. 작품 크기를 줄이거나 다른 벽면을 선택해주세요.');
      return;
    }
    setErrorNotice(null);
    setArtWall(wall);
    setArtWallPos(Number((resolved.u / WALL_SCALE).toFixed(3)));
    playSfx('click');
  };

  const handleDeleteArtwork = async (artworkId: string) => {
    if (!myArtist) return;
    const deletedArtwork = myArtist.artworks.find((aw) => aw.id === artworkId);
    if (isSupabaseConfigured) {
      const delRes = await deleteArtworkFromSupabase(artworkId, deletedArtwork?.imageUrl);
      if (!delRes.ok) {
        setDeleteConfirmArtId(null);
        setNotice(null);
        setErrorNotice(delRes.error || '작품 삭제에 실패했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }
    }
    const updated: Artist = {
      ...myArtist,
      artworks: myArtist.artworks.filter((aw) => aw.id !== artworkId),
    };
    if (editingArtworkId === artworkId) {
      resetArtworkForm(updated);
    }
    setDeleteConfirmArtId(null);
    // deleteArtworkFromSupabase가 DB 삭제 및 Storage 정리를 처리하므로 중복 upsert 생략
    commitArtistChanges(updated, '작품이 전시 목록에서 삭제되었습니다.', { skipSupabase: true });
    playSfx('click');
  };

  // Prefer live Realtime-synced user.cubeDecor over cached myArtist.cubeDecor, unioning ownedItems to prevent double-spend/clobber
  const activeCubeDecor: CubeDecorConfig = normalizeCubeDecor({
    ...(myArtist?.cubeDecor || {}),
    ...(user?.cubeDecor || {}),
    ownedItems: Array.from(
      new Set([
        ...(myArtist?.cubeDecor?.ownedItems || []),
        ...(user?.cubeDecor?.ownedItems || []),
      ])
    ),
  });

  const persistCubeDecorChange = (
    nextDecor: CubeDecorConfig,
    message: string,
    costToDeduct = 0
  ) => {
    if (!myArtist || !user) return;
    setErrorNotice(null);
    const currentCoins = typeof user.coins === 'number' ? user.coins : 0;
    if (costToDeduct > 0 && currentCoins < costToDeduct) {
      setErrorNotice(
        `포인트가 부족합니다! (보유: 🪙 ${currentCoins.toLocaleString()} P / 필요: 🪙 ${costToDeduct.toLocaleString()} P · 다른 큐브에 방명록을 남기면 포인트를 받을 수 있어요)`
      );
      return;
    }

    const normalized = normalizeCubeDecor({
      ...nextDecor,
      ownedItems: Array.from(
        new Set([
          ...(user.cubeDecor?.ownedItems || []),
          ...(myArtist.cubeDecor?.ownedItems || []),
          ...(nextDecor.ownedItems || []),
        ])
      ),
    });
    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    onPreviewCubeDecor?.(null);
    const nextCoins = costToDeduct > 0 ? currentCoins - costToDeduct : currentCoins;
    const livePropArtist =
      currentArtistRef.current && currentArtistRef.current.id === myArtist.id
        ? currentArtistRef.current
        : null;
    const cachedSingle = getCachedSingleArtist(myArtist.id);
    const preservedArtworks =
      Array.isArray(myArtist.artworks) && myArtist.artworks.length > 0
        ? myArtist.artworks
        : Array.isArray(livePropArtist?.artworks) && livePropArtist.artworks.length > 0
        ? livePropArtist.artworks
        : Array.isArray(cachedSingle?.artworks) && cachedSingle.artworks.length > 0
        ? cachedSingle.artworks
        : [];
    const updatedArtist: Artist = {
      ...myArtist,
      artworks: preservedArtworks,
      characterCustom: myArtist.characterCustom || user.characterCustom,
      cubeDecor: normalized,
    };

    // Atomic profile update (deducts coins + persists cubeDecor to profiles or artists in Supabase)
    updateProfile({
      ...(costToDeduct > 0 ? { coins: nextCoins } : {}),
      cubeDecor: normalized,
    });

    // Update local artists list & notify live 3D gallery view immediately (preserving registered artworks!)
    commitArtistChanges(updatedArtist, message, { skipSupabase: true, preserveArtworks: true });
    // updateProfile()이 이미 user.isArtist=true일 때 public.artists를 갱신하므로 중복 DB UPDATE 방지
    if (!updatedArtist.isUserRoom && !user.isArtist) {
      upsertArtistMetaToSupabase(updatedArtist);
    }
    playSfx(costToDeduct > 0 ? 'gift' : 'click');
  };

  const executePurchaseCubeDecorItem = (item: CubeDecorItem) => {
    const nextOwned = Array.from(new Set([...activeCubeDecor.ownedItems, item.id]));
    const nextDecor: CubeDecorConfig = {
      ...activeCubeDecor,
      ownedItems: nextOwned,
      ...(item.category === 'wallpaper' ? { wallpaper: item.id } : {}),
      ...(item.category === 'floor' ? { floor: item.id } : {}),
      ...(item.category === 'lighting' ? { lighting: item.id } : {}),
      ...(item.category === 'interior'
        ? { interior: Array.from(new Set([...activeCubeDecor.interior, item.id])) }
        : {}),
      ...(item.category === 'props'
        ? { props: Array.from(new Set([...activeCubeDecor.props, item.id])) }
        : {}),
    };
    persistCubeDecorChange(
      nextDecor,
      `${item.emoji} '${item.name}'을(를) 구매하여 내 큐브에 바로 적용했습니다! (-${item.cost.toLocaleString()} P)`,
      item.cost
    );
  };

  const handleCubeDecorItemAction = (item: CubeDecorItem) => {
    const owned = activeCubeDecor.ownedItems.includes(item.id) || item.cost === 0;
    const isMulti = item.category === 'interior' || item.category === 'props';

    if (!owned) {
      playSfx('click');
      setPurchaseConfirm({ kind: 'single', item });
      return;
    }

    if (isMulti) {
      const list = item.category === 'interior' ? activeCubeDecor.interior : activeCubeDecor.props;
      const isEquipped = list.includes(item.id);
      const nextList = isEquipped ? list.filter((id) => id !== item.id) : [...list, item.id];
      const nextDecor: CubeDecorConfig = {
        ...activeCubeDecor,
        [item.category]: nextList,
      };
      persistCubeDecorChange(
        nextDecor,
        isEquipped
          ? `${item.emoji} '${item.name}' 배치를 해제했습니다. (보유 목록에 보관됨)`
          : `${item.emoji} '${item.name}'을(를) 내 큐브에 배치했습니다!`
      );
      return;
    }

    // Single-slot owned item (wallpaper / floor / lighting)
    const nextDecor: CubeDecorConfig = {
      ...activeCubeDecor,
      [item.category]: item.id,
    };
    persistCubeDecorChange(nextDecor, `${item.emoji} '${item.name}' 스타일이 내 큐브에 적용되었습니다!`);
  };

  const handleResetCubeDecor = () => {
    const nextDecor: CubeDecorConfig = {
      ...DEFAULT_CUBE_DECOR,
      ownedItems: activeCubeDecor.ownedItems,
    };
    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    onPreviewCubeDecor?.(null);
    persistCubeDecorChange(nextDecor, '✨ 기본 화이트큐브 스타일로 초기화했습니다. (구매한 아이템은 그대로 보유됩니다)');
  };

  const canPreviewIn3D = Boolean(onPreviewCubeDecor && myArtist);

  const getPreviewItemSummary = (draft: CubeDecorConfig | null) => {
    if (!draft) {
      return { unownedItems: [] as CubeDecorItem[], changedItems: [] as CubeDecorItem[], totalCost: 0 };
    }
    const ownedSet = new Set(activeCubeDecor.ownedItems);
    const activeIdsInDraft = Array.from(
      new Set([draft.wallpaper, draft.floor, draft.lighting, ...draft.interior, ...draft.props])
    );
    const unownedItems = activeIdsInDraft
      .map((id) => CUBE_DECOR_ITEMS.find((it) => it.id === id))
      .filter((it): it is CubeDecorItem => Boolean(it && it.cost > 0 && !ownedSet.has(it.id)));

    const changedIds: string[] = [];
    if (draft.wallpaper !== activeCubeDecor.wallpaper) changedIds.push(draft.wallpaper);
    if (draft.floor !== activeCubeDecor.floor) changedIds.push(draft.floor);
    if (draft.lighting !== activeCubeDecor.lighting) changedIds.push(draft.lighting);
    draft.interior.forEach((id) => {
      if (!activeCubeDecor.interior.includes(id)) changedIds.push(id);
    });
    draft.props.forEach((id) => {
      if (!activeCubeDecor.props.includes(id)) changedIds.push(id);
    });
    const changedItems = changedIds
      .map((id) => CUBE_DECOR_ITEMS.find((it) => it.id === id))
      .filter((it): it is CubeDecorItem => Boolean(it));

    const totalCost = unownedItems.reduce((sum, it) => sum + it.cost, 0);
    return { unownedItems, changedItems, totalCost };
  };

  const previewSummary = getPreviewItemSummary(previewDecor);

  const handlePreviewCubeDecorItem = (item: CubeDecorItem) => {
    if (!canPreviewIn3D) return;
    const base = previewDecor || activeCubeDecor;
    const isMulti = item.category === 'interior' || item.category === 'props';
    const nextPreview: CubeDecorConfig = normalizeCubeDecor({
      ...base,
      ...(item.category === 'wallpaper' ? { wallpaper: item.id } : {}),
      ...(item.category === 'floor' ? { floor: item.id } : {}),
      ...(item.category === 'lighting' ? { lighting: item.id } : {}),
      ...(isMulti
        ? {
            [item.category]: Array.from(
              new Set([...(item.category === 'interior' ? base.interior : base.props), item.id])
            ),
          }
        : {}),
      ownedItems: activeCubeDecor.ownedItems,
    });
    setErrorNotice(null);
    setPreviewDecor(nextPreview);
    setIsPreviewCollapsed(true);
    onPreviewCubeDecor?.(nextPreview);
    playSfx('click');
  };

  const handleCancelCubePreview = () => {
    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    onPreviewCubeDecor?.(null);
    playSfx('click');
  };

  const executeCommitCubePreview = () => {
    if (!previewDecor || !user) return;
    const { unownedItems, changedItems, totalCost } = getPreviewItemSummary(previewDecor);
    const currentCoins = typeof user.coins === 'number' ? user.coins : 0;
    if (totalCost > 0 && currentCoins < totalCost) {
      setIsPreviewCollapsed(false);
      setErrorNotice(
        `포인트가 부족합니다! (보유: 🪙 ${currentCoins.toLocaleString()} P / 필요: 🪙 ${totalCost.toLocaleString()} P · 다른 큐브에 방명록을 남기면 포인트를 받을 수 있어요)`
      );
      return;
    }
    const nextOwned = Array.from(
      new Set([...activeCubeDecor.ownedItems, ...unownedItems.map((it) => it.id)])
    );
    const finalDecor = normalizeCubeDecor({
      ...previewDecor,
      ownedItems: nextOwned,
    });
    const label =
      unownedItems.length > 0
        ? unownedItems.length === 1
          ? `${unownedItems[0].emoji} '${unownedItems[0].name}'을(를) 구매하여 적용했습니다! (-${totalCost.toLocaleString()} P)`
          : `✨ 미리보기 중인 아이템 ${unownedItems.length}종을 구매하여 적용했습니다! (-${totalCost.toLocaleString()} P)`
        : changedItems.length > 0
        ? `✨ 미리보기 중인 스타일을 내 큐브에 적용했습니다!`
        : `✨ 현재 큐브 스타일을 확정했습니다!`;

    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    onPreviewCubeDecor?.(null);
    persistCubeDecorChange(finalDecor, label, totalCost);
  };

  const handleCommitCubePreview = () => {
    if (!previewDecor || !user) return;
    const { unownedItems, totalCost } = getPreviewItemSummary(previewDecor);
    if (totalCost > 0 && unownedItems.length > 0) {
      playSfx('click');
      setPurchaseConfirm({ kind: 'preview', items: unownedItems, totalCost });
      return;
    }
    executeCommitCubePreview();
  };

  const handleConfirmCubePurchase = () => {
    if (!purchaseConfirm) return;
    const pending = purchaseConfirm;
    setPurchaseConfirm(null);
    if (pending.kind === 'single') {
      executePurchaseCubeDecorItem(pending.item);
    } else {
      executeCommitCubePreview();
    }
  };

  const purchaseConfirmDialog = purchaseConfirm ? (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50"
      onClick={() => {
        playSfx('click');
        setPurchaseConfirm(null);
      }}
    >
      <div
        className="w-full max-w-xs bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-2xl text-center text-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-bold text-[#4e342e] mb-2">구매 하시겠습니까?</h3>
        <p className="text-xs text-[#7b624d] mb-5">
          {purchaseConfirm.kind === 'single'
            ? `${purchaseConfirm.item.name} · 🪙 ${purchaseConfirm.item.cost.toLocaleString()} P`
            : `${
                purchaseConfirm.items.length === 1
                  ? purchaseConfirm.items[0].name
                  : `${purchaseConfirm.items[0].name} 외 ${purchaseConfirm.items.length - 1}종`
              } · 🪙 ${purchaseConfirm.totalCost.toLocaleString()} P`}
        </p>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={handleConfirmCubePurchase}
            className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white text-xs font-semibold"
          >
            예
          </button>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setPurchaseConfirm(null);
            }}
            className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5e4736] text-xs font-semibold"
          >
            아니오
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const handleSafeClose = () => {
    setPreviewDecor(null);
    setIsPreviewCollapsed(false);
    setPurchaseConfirm(null);
    onPreviewCubeDecor?.(null);
    playSfx('click');
    onClose();
  };

  // Collapsed Floating Top Mini-Bar for Unobstructed 360° 3D Cube Preview
  if (isPreviewCollapsed && previewDecor) {
    const previewItemsLabel =
      previewSummary.changedItems.length === 0
        ? '미리보기 중'
        : previewSummary.changedItems.length === 1
        ? `${previewSummary.changedItems[0].emoji} ${previewSummary.changedItems[0].name}`
        : `${previewSummary.changedItems[0].emoji} ${previewSummary.changedItems[0].name} 외 ${previewSummary.changedItems.length - 1}종`;
    const canAffordAll = (user?.coins ?? 0) >= previewSummary.totalCost;

    return (
      <>
        <div className="fixed inset-x-0 top-20 z-50 pointer-events-none px-4 flex justify-center">
          <div className="pointer-events-auto max-w-2xl bg-[#fcf9f3]/95 backdrop-blur-md border-2 border-amber-400/80 shadow-xl rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-2.5 text-xs text-stone-900 animate-fadeIn">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                👁️ 미리보기
              </span>
              <span className="font-bold text-[#4a3525] max-w-[180px] truncate">{previewItemsLabel}</span>
              <span className="text-[10px] text-[#8c735e] hidden sm:inline">(드래그·이동 가능)</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCommitCubePreview}
                className={`px-3 py-1.5 rounded-xl font-bold text-[11px] transition-all active:scale-95 shadow-xs ${
                  previewSummary.totalCost > 0
                    ? canAffordAll
                      ? 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6]'
                      : 'bg-rose-100 text-rose-700 border border-rose-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {previewSummary.totalCost > 0
                  ? `구매 및 확정 (🪙 ${previewSummary.totalCost.toLocaleString()} P)`
                  : '이대로 적용하기'}
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setIsPreviewCollapsed(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#f5efe6] border border-[#d8c7b3] text-[#4a3525] font-bold text-[11px] transition-all active:scale-95"
              >
                큐브 샵 열기
              </button>
              <button
                type="button"
                onClick={handleCancelCubePreview}
                className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 font-semibold text-[11px] transition-all active:scale-95"
              >
                ↺ 원래대로
              </button>
            </div>
          </div>
        </div>
        {purchaseConfirmDialog}
      </>
    );
  }

  const ownedCubeItems = CUBE_DECOR_ITEMS.filter(
    (it) => activeCubeDecor.ownedItems.includes(it.id) || it.cost === 0
  );
  const hideHeaderIcon = Boolean(myArtist);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 animate-fadeIn">
      <div className={`relative w-full ${studioTab === 'shop' || studioTab === 'location' ? 'max-w-3xl' : 'max-w-2xl'} max-h-[90vh] bg-[#fcf9f3] rounded-3xl shadow-lg border border-[#e3d2b9] flex flex-col overflow-hidden text-stone-900`}>
        {/* Header */}
        <div className="px-6 py-4 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {!hideHeaderIcon && (
              <div className="w-9 h-9 rounded-xl bg-[#7c4f24] text-[#fff9e6] flex items-center justify-center text-lg shadow">
                {isRegularCubeOwner ? '🏠' : '🎨'}
              </div>
            )}
            <div>
              <h2 className="text-base font-bold text-[#4a3525]">
                {myArtist
                  ? isRegularCubeOwner
                    ? `${myArtist.buildingName} — 내 큐브 설정`
                    : studioTab === 'artworks'
                    ? `${myArtist.buildingName} — 작품 등록`
                    : `${myArtist.buildingName} — 내 큐브 설정`
                  : isRegularCubeOwner
                  ? '내 큐브 개설'
                  : '내 갤러리 개설'}
              </h2>
              {!(myArtist && !isRegularCubeOwner && studioTab === 'artworks') && (
                <p className="text-[11px] text-[#8c735e]">
                  {myArtist
                    ? studioTab === 'shop'
                      ? '벽지·바닥·조명·가구·소품으로 나만의 3D 큐브를 자유롭게 꾸며보세요.'
                      : '보유 중인 큐브 아이템을 한눈에 확인하고 바로 적용·배치하거나 해제할 수 있습니다.'
                    : isRegularCubeOwner
                    ? '나만의 3D 큐브(개인 방)를 개설해보세요.'
                    : '나만의 3D 작가 갤러리를 개설해보세요.'}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {myArtist && user && studioTab !== 'artworks' && (
              <div className="px-3 py-1.5 rounded-full bg-amber-100/90 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1">
                <span>🪙</span>
                <span>{(user.coins ?? 0).toLocaleString()} P</span>
              </div>
            )}
            <button
              onClick={handleSafeClose}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div ref={modalBodyRef} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
              {notice}
            </div>
          )}
          {errorNotice && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {errorNotice}
            </div>
          )}

          {!myArtist ? (
            <form onSubmit={handleCreateOwnGallery} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  큐브 이름
                </label>
                <input
                  type="text"
                  required
                  value={newGalBuilding}
                  onChange={(e) => setNewGalBuilding(e.target.value)}
                  placeholder={isRegularCubeOwner ? '예: 포근한 다락방 큐브' : '예: 솔바람 화실'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  프로필
                </label>
                <input
                  type="text"
                  value={newGalBio}
                  onChange={(e) => setNewGalBio(e.target.value)}
                  placeholder="프로필을 입력하세요"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">
                  {isRegularCubeOwner ? '인사말' : '전시 서문'}
                </label>
                <input
                  type="text"
                  value={newGalStatement}
                  onChange={(e) => setNewGalStatement(e.target.value)}
                  placeholder={isRegularCubeOwner ? '방문객에게 남기는 인사말' : '방문객에게 전하는 전시 서문'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                />
              </div>
              {!isRegularCubeOwner && (
                <div>
                  <label className="block font-semibold text-[#5c4330] mb-1">
                    SNS / 포트폴리오 링크
                  </label>
                  <input
                    type="text"
                    value={newGalPortfolio}
                    onChange={(e) => setNewGalPortfolio(e.target.value)}
                    placeholder="예: https://instagram.com/artist 또는 포트폴리오 URL"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow"
              >
                {isRegularCubeOwner ? '🏠 내 큐브 개설하기 ✨' : '🎨 내 갤러리 개설하기 ✨'}
              </button>
            </form>
          ) : (
            <>
              {/* 내 큐브 설정 탭 바: 작가 & 일반 유저 모두 큐브 샵 + 내 큐브 창고 이용 가능 */}
              {studioTab !== 'artworks' && (
                <div className="flex rounded-2xl bg-[#efe6d8] p-1.5 gap-1.5 font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setNotice(null);
                      setErrorNotice(null);
                      setStudioTab('shop');
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                      studioTab === 'shop'
                        ? 'bg-white text-[#4a3525] shadow-sm'
                        : 'text-[#8c735e] hover:text-[#4a3525]'
                    }`}
                  >
                    <span>큐브 샵</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setNotice(null);
                      setErrorNotice(null);
                      setStudioTab('location');
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                      studioTab === 'location'
                        ? 'bg-white text-[#4a3525] shadow-sm'
                        : 'text-[#8c735e] hover:text-[#4a3525]'
                    }`}
                  >
                    <span>내 큐브 창고</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#f5efe6] border border-[#dfd1bc] text-[10px] text-[#7c4f24]">
                      {ownedCubeItems.length}
                    </span>
                  </button>
                </div>
              )}

              {/* TAB: CUBE DECOR ITEM SHOP (벽지 · 바닥 · 조명 · 가구 · 소품) */}
              {studioTab === 'shop' && (() => {
                const activeCatMeta =
                  CUBE_DECOR_CATEGORIES.find((c) => c.id === shopCategory) || CUBE_DECOR_CATEGORIES[0];
                const filteredItems = CUBE_DECOR_ITEMS.filter((it) => it.category === shopCategory);
                const equippedCountByCat = (cat: CubeDecorCategory) => {
                  if (cat === 'interior') return activeCubeDecor.interior.length;
                  if (cat === 'props') return activeCubeDecor.props.length;
                  return 1;
                };
                const isItemEquipped = (item: CubeDecorItem) => {
                  if (item.category === 'wallpaper') return activeCubeDecor.wallpaper === item.id;
                  if (item.category === 'floor') return activeCubeDecor.floor === item.id;
                  if (item.category === 'lighting') return activeCubeDecor.lighting === item.id;
                  if (item.category === 'interior') return activeCubeDecor.interior.includes(item.id);
                  return activeCubeDecor.props.includes(item.id);
                };

                return (
                  <div className="space-y-4">
                    {/* Shop Summary & Reset Bar */}
                    <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#f7efe3] to-[#f2e6d5] border border-[#e3d2b9] flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#4a3525] flex items-center gap-1.5">
                          <span>큐브 샵</span>
                          <span className="px-2 py-0.5 rounded-full bg-white/90 border border-[#dfd1bc] text-[10px] text-[#7c4f24]">
                            보유 {activeCubeDecor.ownedItems.length}종
                          </span>
                        </div>
                        <p className="text-[11px] text-[#7b624d]">
                          구매한 아이템은 영구 보유되며 언제든 무료로 교체·배치 해제할 수 있습니다. (가구 {activeCubeDecor.interior.length}개 · 소품 {activeCubeDecor.props.length}개 배치 중)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {onStartDecorPlacement &&
                          activeCubeDecor.interior.length + activeCubeDecor.props.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewDecor(null);
                                setIsPreviewCollapsed(false);
                                onPreviewCubeDecor?.(null);
                                playSfx('click');
                                onStartDecorPlacement();
                              }}
                              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shadow-xs transition-all active:scale-95"
                            >
                              📐 3D 직접 배치
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={handleResetCubeDecor}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#6b5038] text-[11px] font-semibold transition-all active:scale-95"
                        >
                          ↺ 기본 스타일 초기화
                        </button>
                      </div>
                    </div>

                    {/* 5 Category Filter Tabs */}
                    <div className="grid grid-cols-5 gap-1.5">
                      {CUBE_DECOR_CATEGORIES.map((cat) => {
                        const isActive = shopCategory === cat.id;
                        const eqCount = equippedCountByCat(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setShopCategory(cat.id);
                            }}
                            className={`py-2.5 px-1.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                              isActive
                                ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24] shadow-sm'
                                : 'bg-white text-[#5c4330] border-[#e3d2b9] hover:border-[#b08968] hover:bg-[#faf6f0]'
                            }`}
                          >
                            <span className="text-[11px] font-bold">{cat.label}</span>
                            {cat.multiSelect && eqCount > 0 && (
                              <span
                                className={`text-[9px] px-1.5 rounded-full font-bold ${
                                  isActive ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {eqCount}개 배치
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-[#6b5038]">
                        {activeCatMeta.label} — {activeCatMeta.hint}
                      </span>
                      <span className="text-[10px] text-[#8c735e]">
                        총 {filteredItems.length}종
                      </span>
                    </div>

                    {/* Active Preview Banner inside Shop Modal */}
                    {previewDecor && canPreviewIn3D && (
                      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-amber-900 font-semibold">
                          👁️ <strong>미리보기 적용 중</strong>{' '}
                          {previewSummary.changedItems.length > 0
                            ? `(${previewSummary.changedItems.map((i) => i.name).join(', ')})`
                            : ''}
                          {previewSummary.totalCost > 0
                            ? ` · 미보유 합계 🪙 ${previewSummary.totalCost.toLocaleString()} P`
                            : ''}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setIsPreviewCollapsed(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100"
                          >
                            👁️ 3D 전체화면 보기
                          </button>
                          <button
                            type="button"
                            onClick={handleCommitCubePreview}
                            className="px-2.5 py-1 rounded-lg bg-[#7c4f24] hover:bg-[#5e3a19] text-white text-[11px] font-bold"
                          >
                            {previewSummary.totalCost > 0
                              ? `일괄 구매 (🪙 ${previewSummary.totalCost.toLocaleString()} P)`
                              : '적용하기'}
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelCubePreview}
                            className="px-2 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 text-[11px] font-semibold"
                          >
                            ↺ 취소
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Item Shop Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {filteredItems.map((item) => {
                        const owned = activeCubeDecor.ownedItems.includes(item.id) || item.cost === 0;
                        const equipped = isItemEquipped(item);
                        const isMulti = item.category === 'interior' || item.category === 'props';
                        const canAfford = (user?.coins ?? 0) >= item.cost;
                        const isPreviewingThis = Boolean(
                          previewDecor &&
                            (item.category === 'wallpaper'
                              ? previewDecor.wallpaper === item.id && activeCubeDecor.wallpaper !== item.id
                              : item.category === 'floor'
                              ? previewDecor.floor === item.id && activeCubeDecor.floor !== item.id
                              : item.category === 'lighting'
                              ? previewDecor.lighting === item.id && activeCubeDecor.lighting !== item.id
                              : item.category === 'interior'
                              ? previewDecor.interior.includes(item.id) && !activeCubeDecor.interior.includes(item.id)
                              : previewDecor.props.includes(item.id) && !activeCubeDecor.props.includes(item.id))
                        );

                        return (
                          <div
                            key={item.id}
                            className={`rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition-all bg-white ${
                              isPreviewingThis
                                ? 'border-amber-500 ring-2 ring-amber-400/30 shadow-sm'
                                : equipped
                                ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm'
                                : 'border-[#e3d2b9] hover:border-[#b08968]'
                            }`}
                          >
                            <div>
                              {/* Visual Swatch Banner */}
                              <div
                                className="relative h-16 rounded-xl border border-black/10 mb-2.5 flex items-center justify-center overflow-hidden shadow-inner"
                                style={{ background: item.swatch }}
                              >
                                <span className="drop-shadow-sm bg-white/90 w-11 h-11 rounded-full flex items-center justify-center border border-white/90">
                                  <CubeDecorItemIcon id={item.id} fallbackEmoji={item.emoji} />
                                </span>
                                {isPreviewingThis ? (
                                  <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold shadow">
                                    👁️ 미리보기
                                  </span>
                                ) : equipped ? (
                                  <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow">
                                    장착 중 ✓
                                  </span>
                                ) : owned ? (
                                  <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-stone-800/80 text-white text-[10px] font-semibold">
                                    보유 중
                                  </span>
                                ) : (
                                  <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold shadow">
                                    🪙 {item.cost.toLocaleString()} P
                                  </span>
                                )}
                              </div>

                              <h4 className="font-bold text-[#3f2c1e] text-xs leading-snug flex items-center gap-1.5 flex-wrap">
                                <span>{item.name}</span>
                                {item.isDefault && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-[#efe6d8] text-[#7c4f24] text-[9px] font-bold">
                                    기본
                                  </span>
                                )}
                              </h4>
                              <p className="text-[10.5px] text-[#846d59] mt-1 leading-relaxed">
                                {item.description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {onStartDecorPlacement && isMulti && equipped && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewDecor(null);
                                    setIsPreviewCollapsed(false);
                                    onPreviewCubeDecor?.(null);
                                    playSfx('click');
                                    onStartDecorPlacement(item.id);
                                  }}
                                  title="3D 큐브에서 이 아이템 위치·방향 직접 이동"
                                  className="px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold transition-all active:scale-95 flex-shrink-0"
                                >
                                  📍 이동
                                </button>
                              )}
                              {canPreviewIn3D && !equipped && (
                                <button
                                  type="button"
                                  onClick={() => handlePreviewCubeDecorItem(item)}
                                  title="구매 전 실제 내 3D 큐브에서 미리 보기"
                                  className="px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold transition-all active:scale-95 flex-shrink-0"
                                >
                                  👁️ 미리보기
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!isMulti && equipped}
                                onClick={() => handleCubeDecorItemAction(item)}
                                className={`flex-1 py-2 px-2 rounded-xl text-[11px] font-bold transition-all active:scale-95 ${
                                  equipped
                                    ? isMulti
                                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                    : owned
                                    ? 'bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525]'
                                    : canAfford
                                    ? 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] shadow-xs'
                                    : 'bg-stone-200 text-stone-500 hover:bg-stone-300'
                                }`}
                              >
                                {equipped
                                  ? isMulti
                                    ? '배치 해제'
                                    : '현재 장착 중 ✓'
                                  : owned
                                  ? isMulti
                                    ? '배치하기'
                                    : '적용하기'
                                  : `구매 (${item.cost.toLocaleString()}P)`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* TAB 1: ARTWORKS & 4-WALL ELEVATION (Artist Only) */}
              {!isRegularCubeOwner && studioTab === 'artworks' && (() => {
                const editingTargetAw = editingArtworkId
                  ? myArtist.artworks.find((a) => a.id === editingArtworkId)
                  : null;
                const isMusicStudioMode = Boolean(
                  isMusicArtistField(myArtist.artistField || user?.artistField) ||
                    editingTargetAw?.isMusicArtwork ||
                    (editingTargetAw?.musicUrl && editingTargetAw.musicUrl.trim().length > 0)
                );
                const { wCm, hCm, widthMeter, heightMeter, hasValidSize } = isMusicStudioMode
                  ? { wCm: 100, hCm: 100, widthMeter: 1.0, heightMeter: 1.0, hasValidSize: true }
                  : computePhysicalMeters(artWidthCm, artHeightCm);
                const rawSelectedUMeters = clampSafeWallPos(artWallPos, widthMeter) * WALL_SCALE;
                const resolvedPreview = resolveNonOverlappingU(myArtist, artWall, rawSelectedUMeters, widthMeter, editingArtworkId);
                const selectedUMeters = resolvedPreview.u;
                const isPreviewBlockedByOverlap = !resolvedPreview.ok;
                const WALL_DEFS: Array<{
                  id: 'north' | 'east' | 'south' | 'west';
                  label: string;
                  sub: string;
                }> = [
                  { id: 'north', label: '북쪽 벽', sub: '정면' },
                  { id: 'east', label: '동쪽 벽', sub: '우측' },
                  { id: 'south', label: '남쪽 벽', sub: '후면' },
                  { id: 'west', label: '서쪽 벽', sub: '좌측' },
                ];
                const selectedWallMeta = WALL_DEFS.find((w) => w.id === artWall) || WALL_DEFS[0];
                const isSelectedWallFull =
                  artWall !== 'east' && getWallCountExcludingEdit(myArtist, artWall, editingArtworkId) >= MAX_ARTWORKS_PER_WALL;
                const liveMusicCheck = isMusicStudioMode && artMusicUrl.trim() ? parseMusicLink(artMusicUrl) : null;
                const defaultLpThumbUrl = isMusicStudioMode ? getDefaultLpDataUrl() : '';

                return (
                <div className="space-y-5">
                  <form onSubmit={handleAddArtwork} className="p-4 rounded-2xl bg-white border border-[#e3d2b9] space-y-3">
                      <h3 className="font-bold text-[#4a3525] flex items-center justify-between gap-1.5">
                        <span>
                          {isMusicStudioMode
                            ? editingArtworkId
                              ? '음악(LP) 정보 수정하기'
                              : '+ 새 음악(LP) 등록하기'
                            : editingArtworkId
                            ? '작품 정보 수정하기'
                            : '+ 새 작품 등록하기'}
                        </span>
                        {editingArtworkId && (
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              resetArtworkForm();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5c4330] text-[11px] font-semibold"
                          >
                            수정 취소
                          </button>
                        )}
                      </h3>

                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={artTitle}
                        onChange={(e) => setArtTitle(e.target.value)}
                        placeholder={isMusicStudioMode ? '곡 제목' : '작품 제목'}
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                      <input
                        type="text"
                        value={artMedium}
                        onChange={(e) => setArtMedium(e.target.value)}
                        placeholder={isMusicStudioMode ? '장르 / 크레딧 (예: Hip-Hop, 발라드)' : '재료/기법'}
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                    </div>

                    <div className={isMusicStudioMode ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-3 gap-2.5'}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        value={artYear}
                        onKeyDown={handleDigitsOnlyKeyDown}
                        onChange={(e) => setArtYear(sanitizeDigitsOnly(e.target.value, 4))}
                        onCompositionEnd={(e) => setArtYear(sanitizeDigitsOnly(e.currentTarget.value, 4))}
                        onPaste={(e) => {
                          e.preventDefault();
                          setArtYear(sanitizeDigitsOnly(e.clipboardData.getData('text'), 4));
                        }}
                        placeholder={isMusicStudioMode ? '발매연도 (숫자)' : '제작연도'}
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                      {!isMusicStudioMode && (
                        <>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={3}
                              required
                              value={artWidthCm}
                              onKeyDown={handleDigitsOnlyKeyDown}
                              onChange={(e) => setArtWidthCm(sanitizeDigitsOnly(e.target.value, 3))}
                              onCompositionEnd={(e) => setArtWidthCm(sanitizeDigitsOnly(e.currentTarget.value, 3))}
                              onPaste={(e) => {
                                e.preventDefault();
                                setArtWidthCm(sanitizeDigitsOnly(e.clipboardData.getData('text'), 3));
                              }}
                              placeholder="가로 *"
                              className="w-full pl-3 pr-12 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-[#8c735e] pointer-events-none">
                              가로 cm*
                            </span>
                          </div>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={3}
                              required
                              value={artHeightCm}
                              onKeyDown={handleDigitsOnlyKeyDown}
                              onChange={(e) => setArtHeightCm(sanitizeDigitsOnly(e.target.value, 3))}
                              onCompositionEnd={(e) => setArtHeightCm(sanitizeDigitsOnly(e.currentTarget.value, 3))}
                              onPaste={(e) => {
                                e.preventDefault();
                                setArtHeightCm(sanitizeDigitsOnly(e.clipboardData.getData('text'), 3));
                              }}
                              placeholder="세로 *"
                              className="w-full pl-3 pr-12 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-[#8c735e] pointer-events-none">
                              세로 cm*
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={artDesc}
                      onChange={(e) => setArtDesc(e.target.value)}
                      placeholder={isMusicStudioMode ? '곡 소개 / 가사 / 크레딧' : '작품 설명'}
                      className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24] resize-none"
                    />

                    {isMusicStudioMode && (
                      <div className="p-3 rounded-xl bg-[#f7f2ea] border border-[#dfd1bc] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#4a3525] text-[11px]">
                            음악 링크 (YouTube / SoundCloud) *
                          </span>
                          {liveMusicCheck?.ok && liveMusicCheck.platform && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold text-white ${
                                liveMusicCheck.platform === 'youtube' ? 'bg-red-600' : 'bg-orange-500'
                              }`}
                            >
                              {liveMusicCheck.platform === 'youtube' ? 'YouTube 연결됨' : 'SoundCloud 연결됨'}
                            </span>
                          )}
                        </div>
                        <input
                          type="url"
                          required
                          value={artMusicUrl}
                          onChange={(e) => setArtMusicUrl(e.target.value)}
                          placeholder="https://youtube.com/watch?v=... 또는 https://soundcloud.com/..."
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24] text-xs"
                        />
                        <p className="text-[10px] text-[#7b624d]">
                          벽면에 기본 LP 음반으로 전시되며, 아래에 이미지를 등록하면 해당 이미지가 LP 중앙에 적용됩니다.
                        </p>
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={artFileName || artImgUrl}
                          onChange={(e) => {
                            setArtFileName('');
                            setPendingArtworkFile(null);
                            revokePendingBlobUrl();
                            if (fileInputRef.current) fileInputRef.current.value = '';
                            setArtImgUrl(e.target.value);
                          }}
                          placeholder={
                            isMusicStudioMode
                              ? 'LP 커버 이미지 선택 또는 URL (선택 · 미등록 시 기본 LP 적용)'
                              : '이미지 파일 선택 또는 이미지 URL 입력 · JPG, PNG, WebP (최대 10MB)'
                          }
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                        />
                        <label className="px-3 py-2 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525] font-semibold cursor-pointer flex-shrink-0">
                          📁 파일 선택
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                            onChange={handleFileChange}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <p className="text-[10px] text-[#8c735e]">
                        {isMusicStudioMode
                          ? `선택 사항 · ${ARTWORK_UPLOAD_HELPER_TEXT}`
                          : ARTWORK_UPLOAD_HELPER_TEXT}
                      </p>
                    </div>

                    {/* Artwork Frame Style Selector (없음 / 화이트 / 우드 / 블랙 — 음악 LP 등록 시 숨김) */}
                    {!isMusicStudioMode && (
                      <div className="p-3 rounded-xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#4a3525]">액자 설정</span>
                          <span className="text-[10px] text-[#8c735e]">
                            선택됨: <strong className="text-[#5c4330]">{ARTWORK_FRAME_OPTIONS.find((f) => f.id === artFrameStyle)?.label || '없음'}</strong>
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          {ARTWORK_FRAME_OPTIONS.map((opt) => {
                            const selected = artFrameStyle === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  playSfx('click');
                                  setArtFrameStyle(opt.id);
                                }}
                                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-[11px] font-bold transition-all ${
                                  selected
                                    ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24] shadow-xs'
                                    : 'bg-white text-[#5c4330] border-[#d8c7b3] hover:border-[#a3815b]'
                                }`}
                              >
                                <span className={`w-3.5 h-3.5 rounded-sm border flex-shrink-0 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {onStartArtworkPlacement ? (
                      <div className="space-y-2">
                        {!isMusicStudioMode && (
                          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900">
                            <span>
                              작품 정보와 액자를 선택한 뒤 아래 버튼을 누르면 <strong>3D 큐브 벽면에서 직접 위치를 지정하며 설치</strong>할 수 있습니다. (벽면당 최대 2점, 동쪽 벽 제외)
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isSubmittingArtwork || isOptimizingArtwork}
                            onClick={handleLaunchDirectWallPlacement}
                            className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold shadow"
                          >
                            {isOptimizingArtwork
                              ? '이미지 WebP 최적화 중...'
                              : editingArtworkId
                              ? '3D 벽면에서 위치·설치하기'
                              : '3D 벽면에 직접 배치하기'}
                          </button>
                          {editingArtworkId && (
                            <button
                              type="submit"
                              disabled={isSubmittingArtwork || isOptimizingArtwork}
                              className="px-4 py-2.5 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] disabled:opacity-60 text-[#4a3525] font-bold"
                            >
                              {isSubmittingArtwork ? '저장 중...' : '정보만 저장'}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                    {/* 4-Wall Interior Elevation View (Fallback when opened outside 3D Cube) */}
                    <div className="p-3 rounded-xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#4a3525]">벽면 내 위치 (4방향 벽면 입면도)</span>
                        <span className={`px-2 py-0.5 rounded-full text-white text-[10px] font-semibold ${isSelectedWallFull || isPreviewBlockedByOverlap ? 'bg-rose-500' : 'bg-[#7c4f24]'}`}>
                          {isSelectedWallFull
                            ? `${selectedWallMeta.label}(${selectedWallMeta.sub}) · 설치불가 (최대 2점)`
                            : isPreviewBlockedByOverlap
                            ? `${selectedWallMeta.label}(${selectedWallMeta.sub}) · 공간 부족 (겹침 불가)`
                            : `${selectedWallMeta.label}(${selectedWallMeta.sub}) · ${selectedUMeters >= 0 ? `+${selectedUMeters.toFixed(1)}` : selectedUMeters.toFixed(1)}m`}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#8c735e]">
                        원하는 벽면 입면도를 클릭하여 작품이 걸릴 위치를 지정하세요. (6.0m × 3.0m 기준 · 벽면당 최대 2점, 동쪽 벽 설치 불가)
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(() => {
                          const resolvedExistingLayout = resolveGalleryArtworkLayout(myArtist.artworks || []);
                          return WALL_DEFS.map((wDef) => {
                          const isEastBlocked = wDef.id === 'east';
                          const existingOnWall = myArtist.artworks.filter(
                            (aw) => (resolvedExistingLayout.get(aw.id)?.wall || aw.wall) === wDef.id && aw.id !== editingArtworkId
                          );
                          const isWallFull = !isEastBlocked && existingOnWall.length >= MAX_ARTWORKS_PER_WALL;
                          const isWallDisabled = isEastBlocked || isWallFull;
                          const isSelectedWall = !isWallDisabled && artWall === wDef.id;
                          const uToLeftPct = (uVal: number) =>
                            wDef.id === 'west'
                              ? ((-uVal + CUBE_W * 0.5) / CUBE_W) * 100
                              : ((uVal + CUBE_W * 0.5) / CUBE_W) * 100;
                          const previewCenterY = computeArtworkCenterY(heightMeter);

                          return (
                            <div
                              key={wDef.id}
                              className={`rounded-xl border p-2 transition-all ${
                                isWallDisabled
                                  ? 'border-[#e2d7c6] bg-[#f4efe7]'
                                  : isSelectedWall
                                  ? 'border-[#7c4f24] bg-white shadow-sm ring-1 ring-[#7c4f24]/30'
                                  : 'border-[#dfd2be] bg-[#fcfaf6] hover:border-[#b79a74]'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <span className={`text-[11px] font-bold ${isWallDisabled ? 'text-[#8c735e]' : isSelectedWall ? 'text-[#7c4f24]' : 'text-[#5c4330]'}`}>
                                  {wDef.label} <span className="font-normal text-[#8c735e]">({wDef.sub})</span>
                                </span>
                                <span className={`text-[9px] font-mono ${isEastBlocked || isWallFull ? 'text-rose-500 font-semibold' : 'text-[#a38b73]'}`}>
                                  {isEastBlocked ? '(설치불가)' : isWallFull ? '2/2점 (최대)' : `${existingOnWall.length}/2점`}
                                </span>
                              </div>
                              {/* Elevation Canvas (6.0m x 3.0m) */}
                              <div
                                onClick={(e) => handleElevationClick(wDef.id, e)}
                                title={
                                  isEastBlocked
                                    ? '동쪽 벽면은 출입문/포스터 구역으로 설치할 수 없습니다'
                                    : isWallFull
                                    ? '해당 벽면은 최대 2점까지 설치 완료되었습니다'
                                    : `${wDef.label}(${wDef.sub}) 클릭하여 위치 지정`
                                }
                                className={`relative w-full aspect-[2/1] rounded-lg border border-[#d6c7b2] bg-gradient-to-b from-[#f3efe8] via-[#fbf9f5] to-[#f2ece2] overflow-hidden select-none ${
                                  isWallDisabled ? 'cursor-not-allowed opacity-80' : 'cursor-crosshair'
                                }`}
                              >
                                {/* Subtle vertical meter guide lines (-2m, -1m, 0m, +1m, +2m on 6.0m wall) */}
                                {[16.67, 33.33, 50, 66.67, 83.33].map((pct) => (
                                  <div
                                    key={pct}
                                    style={{ left: `${pct}%` }}
                                    className={`absolute top-0 bottom-0 border-l ${
                                      pct === 50 ? 'border-[#d4c4ae]/80 border-dashed' : 'border-[#e6dccd]/60'
                                    } pointer-events-none`}
                                  />
                                ))}
                                {/* Eye-level hanging line (1.5m / 3.0m = 50%) */}
                                <div
                                  style={{ bottom: '50%' }}
                                  className="absolute left-0 right-0 border-t border-dotted border-[#c9b79f]/70 pointer-events-none"
                                />

                                {/* East wall architectural features: Exit Door & Artist Poster (6.0m x 3.0m scale) */}
                                {isEastBlocked && (
                                  <>
                                    <div
                                      style={{
                                        left: `${((-1.85 - 1.072 / 2 + CUBE_W * 0.5) / CUBE_W) * 100}%`,
                                        width: `${(1.072 / CUBE_W) * 100}%`,
                                        bottom: '0%',
                                        height: `${(2.38 / CUBE_H) * 100}%`,
                                      }}
                                      className="absolute bg-[#d7cbb8] border border-[#b6a48b] rounded-t-sm flex items-center justify-center pointer-events-none"
                                    >
                                      <span className="text-[8px] font-bold text-[#6e563f]">출입문</span>
                                    </div>
                                    <div
                                      style={{
                                        left: `${((0.843 - 0.896 / 2 + CUBE_W * 0.5) / CUBE_W) * 100}%`,
                                        width: `${(0.896 / CUBE_W) * 100}%`,
                                        bottom: `${((1.48 - 1.216 / 2) / CUBE_H) * 100}%`,
                                        height: `${(1.216 / CUBE_H) * 100}%`,
                                      }}
                                      className="absolute bg-[#ebe3d6] border border-[#c3b29b] flex items-center justify-center pointer-events-none"
                                    >
                                      <span className="text-[8px] font-semibold text-[#7a634c]">포스터</span>
                                    </div>
                                  </>
                                )}

                                {/* Existing artworks on this wall */}
                                {!isEastBlocked && existingOnWall.map((aw) => {
                                  const slot = resolvedExistingLayout.get(aw.id);
                                  const awW = slot ? slot.artW : Math.max(0.1, Math.min(CUBE_W - 0.16, aw.widthMeter || 1.2));
                                  const awH = slot ? slot.artH : Math.max(0.1, Math.min(CUBE_H - 0.2, aw.heightMeter || 1.5));
                                  const awY = slot ? slot.artY : computeArtworkCenterY(awH);
                                  const maxSafeU = Math.max(0.02, CUBE_W * 0.5 - awW * 0.5 - 0.08);
                                  const uExisting = slot ? slot.u : Math.max(-maxSafeU, Math.min(maxSafeU, aw.wallPosition * WALL_SCALE));
                                  const leftPct = uToLeftPct(uExisting);
                                  const wPct = (awW / CUBE_W) * 100;
                                  const hPct = (awH / CUBE_H) * 100;
                                  const bPct = ((awY - awH / 2) / CUBE_H) * 100;
                                  return (
                                    <div
                                      key={aw.id}
                                      style={{
                                        left: `${leftPct}%`,
                                        width: `${wPct}%`,
                                        bottom: `${bPct}%`,
                                        height: `${hPct}%`,
                                        transform: 'translateX(-50%)',
                                      }}
                                      className={`absolute bg-white border border-stone-400 shadow-xs overflow-hidden pointer-events-none opacity-85 ${isMusicArtworkItem(aw, myArtist) ? 'rounded-full bg-[#141416]' : ''}`}
                                    >
                                      {(aw.imageUrl || isMusicArtworkItem(aw, myArtist)) && (
                                        <img src={aw.imageUrl || defaultLpThumbUrl || getDefaultLpDataUrl()} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                      )}
                                    </div>
                                  );
                                })}

                                {/* New / Editing artwork live preview frame */}
                                {isSelectedWall && (
                                  <div
                                    style={{
                                      left: `${uToLeftPct(selectedUMeters)}%`,
                                      width: `${(widthMeter / CUBE_W) * 100}%`,
                                      bottom: `${((previewCenterY - heightMeter / 2) / CUBE_H) * 100}%`,
                                      height: `${(heightMeter / CUBE_H) * 100}%`,
                                      transform: 'translateX(-50%)',
                                    }}
                                    className={`absolute bg-white border-2 shadow-md overflow-hidden pointer-events-none z-10 ${
                                      isPreviewBlockedByOverlap
                                        ? 'border-rose-500 ring-2 ring-rose-400/50'
                                        : 'border-[#7c4f24] ring-2 ring-[#d97706]/40'
                                    }`}
                                  >
                                    {pendingPreviewUrl || artImgUrl || (isMusicStudioMode && defaultLpThumbUrl) ? (
                                      <img src={pendingPreviewUrl || artImgUrl || defaultLpThumbUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full bg-[#efe6d8]" />
                                    )}
                                    <div className={`absolute inset-x-0 bottom-0 text-white text-[7px] font-bold text-center leading-tight py-0.5 truncate px-0.5 ${isPreviewBlockedByOverlap ? 'bg-rose-600/90' : 'bg-[#7c4f24]/90'}`}>
                                      {isPreviewBlockedByOverlap ? '겹침 불가' : hasValidSize ? `${wCm}×${hCm}` : '가로×세로'}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        });
                        })()}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmittingArtwork || isOptimizingArtwork}
                      className="w-full py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold shadow"
                    >
                      {isOptimizingArtwork
                        ? '이미지 WebP 최적화 중...'
                        : isSubmittingArtwork
                        ? editingArtworkId
                          ? '작품 수정 저장 중...'
                          : '작품 업로드 및 등록 중...'
                        : editingArtworkId
                        ? '작품 수정 저장'
                        : '작품 갤러리에 걸기'}
                    </button>
                      </>
                    )}
                  </form>

                  {/* Existing Artworks List */}
                  <div className="space-y-2.5">
                    <h4 className="font-bold text-[#4a3525]">현재 전시 중인 작품 관리</h4>
                    {myArtist.artworks.length === 0 ? (
                      <div className="p-4 text-center text-stone-400 bg-white rounded-xl border border-[#e3d2b9]">
                        아직 등록된 작품이 없습니다. 위에서 첫 작품을 등록해보세요!
                      </div>
                    ) : (
                      myArtist.artworks.map((aw) => {
                        const frameLabel = ARTWORK_FRAME_OPTIONS.find((f) => f.id === (aw.frameStyle || 'none'))?.label;
                        const isLpItem = isMusicArtworkItem(aw, myArtist);
                        const thumbUrl = aw.imageUrl || (isLpItem ? (defaultLpThumbUrl || getDefaultLpDataUrl()) : '');
                        const platformLabel =
                          aw.musicPlatform === 'youtube'
                            ? 'YouTube'
                            : aw.musicPlatform === 'soundcloud'
                            ? 'SoundCloud'
                            : isLpItem && aw.musicUrl
                            ? parseMusicLink(aw.musicUrl).platformLabel || 'LP'
                            : null;
                        const subMeta = [
                          aw.medium?.trim(),
                          aw.dimensions?.trim(),
                          frameLabel && frameLabel !== '없음' ? `${frameLabel} 액자` : null,
                        ].filter(Boolean).join(' · ');
                        return (
                        <div
                          key={aw.id}
                          className={`p-3 rounded-xl bg-white border flex items-center gap-3 ${
                            editingArtworkId === aw.id ? 'border-[#7c4f24] ring-1 ring-[#7c4f24]/30' : 'border-[#e3d2b9]'
                          }`}
                        >
                          <div className={`w-12 h-12 ${isLpItem ? 'rounded-full bg-[#141416] p-1' : 'rounded-lg'} overflow-hidden border border-stone-200 flex-shrink-0 flex items-center justify-center`}>
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className={`w-full h-full object-cover ${isLpItem ? 'rounded-full' : ''}`}
                              />
                            ) : (
                              <span className="text-[10px] font-bold text-stone-400">LP</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {(aw.title?.trim() || isLpItem) && (
                                <div className="font-bold text-[#4a3525] truncate">
                                  {aw.title?.trim() || '무제 (LP)'}
                                </div>
                              )}
                              {platformLabel && (
                                <span
                                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold text-white flex-shrink-0 ${
                                    platformLabel === 'YouTube' ? 'bg-red-600' : 'bg-orange-500'
                                  }`}
                                >
                                  {platformLabel}
                                </span>
                              )}
                            </div>
                            {subMeta && (
                              <div className="text-[10px] text-[#8c735e] truncate">{subMeta}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {onStartArtworkPlacement && (
                              <button
                                type="button"
                                onClick={() => {
                                  playSfx('click');
                                  onStartArtworkPlacement({
                                    mode: 'edit',
                                    artwork: {
                                      ...aw,
                                      wall: aw.wall === 'east' ? 'north' : aw.wall,
                                      frameStyle: aw.frameStyle || 'none',
                                    },
                                    pendingFile: null,
                                    previousImageUrl: aw.imageUrl,
                                  });
                                }}
                                title="3D 벽면에서 작품 위치 직접 이동"
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold"
                              >
                                📍 이동
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleStartEditArtwork(aw)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525] text-[11px] font-semibold"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                playSfx('click');
                                setDeleteConfirmArtId(aw.id);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px] font-semibold"
                            >
                              삭제
                            </button>
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>
                </div>
                );
              })()}

              {/* TAB 2: MY CUBE STORAGE (내 큐브 창고 - 보유 중인 큐브 아이템 목록 & 바로 적용/배치) */}
              {studioTab === 'location' && (() => {
                const isItemEquipped = (item: CubeDecorItem) => {
                  if (item.category === 'wallpaper') return activeCubeDecor.wallpaper === item.id;
                  if (item.category === 'floor') return activeCubeDecor.floor === item.id;
                  if (item.category === 'lighting') return activeCubeDecor.lighting === item.id;
                  if (item.category === 'interior') return activeCubeDecor.interior.includes(item.id);
                  return activeCubeDecor.props.includes(item.id);
                };
                const categoryLabelMap: Record<CubeDecorCategory, string> = {
                  wallpaper: '벽지',
                  floor: '바닥',
                  lighting: '조명',
                  interior: '가구',
                  props: '소품',
                };
                const filteredOwned = ownedCubeItems
                  .filter((it) => it.category === storageCategory)
                  .slice()
                  .sort((a, b) => Number(isItemEquipped(b)) - Number(isItemEquipped(a)));
                const activeStorageCatMeta =
                  CUBE_DECOR_CATEGORIES.find((c) => c.id === storageCategory) || CUBE_DECOR_CATEGORIES[0];
                const equippedTotalCount = ownedCubeItems.filter(isItemEquipped).length;

                return (
                  <div className="space-y-4">
                    {/* Storage Summary Bar */}
                    <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#f7efe3] to-[#f2e6d5] border border-[#e3d2b9] flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#4a3525] flex items-center gap-1.5">
                          <span>내 큐브 창고</span>
                          <span className="px-2 py-0.5 rounded-full bg-white/90 border border-[#dfd1bc] text-[10px] text-[#7c4f24]">
                            보유 {ownedCubeItems.length}종
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-[10px] text-emerald-800">
                            적용 중 {equippedTotalCount}종
                          </span>
                        </div>
                        <p className="text-[11px] text-[#7b624d]">
                          보유 중인 벽지·바닥·조명·가구·소품을 바로 적용하거나 배치 해제할 수 있습니다. (가구 {activeCubeDecor.interior.length}개 · 소품 {activeCubeDecor.props.length}개 배치 중)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {onStartDecorPlacement &&
                          activeCubeDecor.interior.length + activeCubeDecor.props.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewDecor(null);
                                setIsPreviewCollapsed(false);
                                onPreviewCubeDecor?.(null);
                                playSfx('click');
                                onStartDecorPlacement();
                              }}
                              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shadow-xs transition-all active:scale-95"
                            >
                              📐 3D 직접 배치
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={handleResetCubeDecor}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#faf6f0] border border-[#d8c7b3] text-[#6b5038] text-[11px] font-semibold transition-all active:scale-95"
                        >
                          ↺ 기본 스타일 초기화
                        </button>
                      </div>
                    </div>

                    {/* Storage Category Filter Tabs (벽지 · 바닥 · 조명 · 가구 · 소품) */}
                    <div className="grid grid-cols-5 gap-1.5">
                      {CUBE_DECOR_CATEGORIES.map((cat) => {
                        const isActive = storageCategory === cat.id;
                        const catOwnedCount = ownedCubeItems.filter((it) => it.category === cat.id).length;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setStorageCategory(cat.id);
                            }}
                            className={`py-2.5 px-1.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                              isActive
                                ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24] shadow-sm'
                                : 'bg-white text-[#5c4330] border-[#e3d2b9] hover:border-[#b08968] hover:bg-[#faf6f0]'
                            }`}
                          >
                            <span className="text-[11px] font-bold">{cat.label}</span>
                            <span
                              className={`text-[9px] px-1.5 rounded-full font-bold ${
                                isActive ? 'bg-white/20 text-white' : 'bg-[#f5efe6] text-[#7c4f24]'
                              }`}
                            >
                              {catOwnedCount}종
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-[#6b5038]">
                        보유 중인 {activeStorageCatMeta.label}
                      </span>
                      <span className="text-[10px] text-[#8c735e]">
                        보유 {filteredOwned.length}종
                      </span>
                    </div>

                    {/* Owned Items Grid or Empty State */}
                    {filteredOwned.length === 0 ? (
                      <div className="py-12 px-4 rounded-2xl bg-white border border-dashed border-[#d8c7b3] text-center space-y-2.5">
                        <p className="text-xs font-bold text-[#4a3525]">
                          아직 보유한 {activeStorageCatMeta.label} 아이템이 없습니다.
                        </p>
                        <p className="text-[11px] text-[#8c735e]">
                          큐브 샵에서 마음에 드는 아이템을 구매하면 내 큐브 창고에 영구 보관됩니다.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setShopCategory(activeStorageCatMeta.id);
                            setStudioTab('shop');
                          }}
                          className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-[11px] font-bold shadow-xs transition-all"
                        >
                          <span>큐브 샵 둘러보기</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {filteredOwned.map((item) => {
                          const equipped = isItemEquipped(item);
                          const isMulti = item.category === 'interior' || item.category === 'props';

                          return (
                            <div
                              key={item.id}
                              className={`rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition-all bg-white ${
                                equipped
                                  ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm'
                                  : 'border-[#e3d2b9] hover:border-[#b08968]'
                              }`}
                            >
                              <div>
                                <div
                                  className="relative h-16 rounded-xl border border-black/10 mb-2.5 flex items-center justify-center overflow-hidden shadow-inner"
                                  style={{ background: item.swatch }}
                                >
                                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-white/85 text-[#5c4330] text-[9px] font-bold border border-black/5">
                                    {categoryLabelMap[item.category]}
                                  </span>
                                  <span className="drop-shadow-sm bg-white/90 w-11 h-11 rounded-full flex items-center justify-center border border-white/90">
                                    <CubeDecorItemIcon id={item.id} fallbackEmoji={item.emoji} />
                                  </span>
                                  {equipped ? (
                                    <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow">
                                      {isMulti ? '배치 중 ✓' : '적용 중 ✓'}
                                    </span>
                                  ) : (
                                    <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-stone-700/80 text-white text-[10px] font-semibold">
                                      보관 중
                                    </span>
                                  )}
                                </div>

                                <h4 className="font-bold text-[#3f2c1e] text-xs leading-snug flex items-center gap-1.5 flex-wrap">
                                  <span>{item.name}</span>
                                  {item.isDefault && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[#efe6d8] text-[#7c4f24] text-[9px] font-bold">
                                      기본 보유
                                    </span>
                                  )}
                                </h4>
                                <p className="text-[10.5px] text-[#846d59] mt-1 leading-relaxed">
                                  {item.description}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {onStartDecorPlacement && isMulti && equipped && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPreviewDecor(null);
                                      setIsPreviewCollapsed(false);
                                      onPreviewCubeDecor?.(null);
                                      playSfx('click');
                                      onStartDecorPlacement(item.id);
                                    }}
                                    title="3D 큐브에서 이 아이템 위치·방향 직접 이동"
                                    className="px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold transition-all active:scale-95 flex-shrink-0"
                                  >
                                    📍 이동
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!isMulti && equipped}
                                  onClick={() => handleCubeDecorItemAction(item)}
                                  className={`flex-1 py-2 px-2 rounded-xl text-[11px] font-bold transition-all active:scale-95 ${
                                    equipped
                                      ? isMulti
                                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                      : 'bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525]'
                                  }`}
                                >
                                  {equipped
                                    ? isMulti
                                      ? '배치 해제'
                                      : '현재 적용 중 ✓'
                                    : isMulti
                                    ? '배치하기'
                                    : '적용하기'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </div>

        {/* Footer quick navigation when gallery exists */}
        {myArtist && (
          <div className="px-6 py-3.5 bg-[#f5efe6] border-t border-[#e3d2b9] flex items-center justify-end gap-2 text-xs">
            {!isRegularCubeOwner && studioTab === 'artworks' ? (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  onClose();
                }}
                className="px-5 py-2 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold"
              >
                완료
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('enter');
                  onClose();
                  router.push(`/gallery/${myArtist.id}`);
                }}
                className="px-4 py-2 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold ml-auto"
              >
                {isRegularCubeOwner ? '내 3D 큐브 입장하기 ➔' : '내 3D 갤러리 입장하기 ➔'}
              </button>
            )}
          </div>
        )}
        {/* Delete Artwork Confirmation Dialog */}
        {deleteConfirmArtId && (
          <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/50">
            <div className="w-full max-w-xs bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-2xl text-center">
              <h3 className="text-base font-bold text-[#4e342e] mb-5">삭제 하시겠습니까?</h3>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDeleteArtwork(deleteConfirmArtId)}
                  className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white text-xs font-semibold"
                >
                  예
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setDeleteConfirmArtId(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5e4736] text-xs font-semibold"
                >
                  아니오
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Cube Shop Purchase Confirmation Dialog */}
        {purchaseConfirmDialog}
      </div>
    </div>
  );
};
