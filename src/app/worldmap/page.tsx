'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { INITIAL_ARTISTS } from '@/lib/mockData';
import {
  getStoredArtists,
  fetchArtistsFromSupabase,
  subscribeWorldMapRealtime,
} from '@/lib/supabase';
import { WorldMapCanvas } from '@/components/worldmap/WorldMapCanvas';
import { useUser } from '@/context/UserContext';
import { serializeWardrobeVisualKey } from '@/lib/wardrobeShop';

export default function WorldMapPage() {
  const router = useRouter();
  const { user, isGuest, isAuthReady } = useUser();
  const hasSession = Boolean(user || isGuest);
  const [artists, setArtists] = useState<Artist[]>(() =>
    typeof window !== 'undefined' ? getStoredArtists() : INITIAL_ARTISTS
  );

  // 인터넷 창을 닫고 다시 열었을 때(세션 만료) 로그인 창으로 이동
  useEffect(() => {
    if (isAuthReady && !hasSession) {
      router.replace('/');
    }
  }, [isAuthReady, hasSession, router]);

  useEffect(() => {
    if (!isAuthReady || !hasSession) return;
    let active = true;
    const cached = getStoredArtists();
    const buildSig = (list: Artist[]) =>
      list
        .map(
          (a) =>
            `${a.id}:${a.nickname || a.name}:${a.buildingName}:${a.buildingType}:${a.themeColor}:${a.plotCode || ''}:${a.coordinates?.x ?? 0},${a.coordinates?.y ?? 0}:${a.bio || ''}:${a.statement || ''}:${a.hideFromWorldMap ? 1 : 0}:${a.isUserRoom ? 1 : 0}:${a.characterCustom ? `${a.characterCustom.gender}${a.characterCustom.hairStyle || ''}${a.characterCustom.skinColor}${a.characterCustom.eyeShape}:${serializeWardrobeVisualKey(a.characterCustom.wardrobe)}` : ''}:${a.cubeDecor ? `${a.cubeDecor.wallpaper || ''}/${a.cubeDecor.floor || ''}/${a.cubeDecor.lighting || ''}/${(a.cubeDecor.interior || []).join(',')}/${(a.cubeDecor.props || []).join(',')}` : ''}`
        )
        .join('|');
    let lastSig = buildSig(cached);
    setArtists((prev) => (buildSig(prev) === lastSig ? prev : cached));

    // Preload the /gallery/[artistId] client bundle while exploring the roadmap so random/gallery entry is instant
    const firstTarget = cached.find((a) => a.isUserRoom) || cached.find((a) => !a.isPlaza && !a.isCafe) || cached[0];
    if (firstTarget?.id) {
      router.prefetch(`/gallery/${firstTarget.id}`);
    }

    const refreshFromSupabase = async () => {
      const liveArtists = await fetchArtistsFromSupabase();
      if (!active) return;
      const nextSig = buildSig(liveArtists);
      if (nextSig !== lastSig) {
        lastSig = nextSig;
        setArtists(liveArtists);
        try {
          window.dispatchEvent(new CustomEvent('oag-artists-updated'));
        } catch {}
      }
    };
    refreshFromSupabase();

    const handleArtistsUpdated = () => {
      const next = getStoredArtists();
      const nextSig = buildSig(next);
      if (nextSig !== lastSig) {
        lastSig = nextSig;
        setArtists(next);
      }
    };
    window.addEventListener('oag-artists-updated', handleArtistsUpdated);
    const unsubRealtime = subscribeWorldMapRealtime(() => {
      refreshFromSupabase();
    });
    return () => {
      active = false;
      window.removeEventListener('oag-artists-updated', handleArtistsUpdated);
      unsubRealtime();
    };
  }, [isAuthReady, hasSession, router]);

  if (!isAuthReady || !hasSession) {
    return (
      <div className="w-full h-screen bg-[#d8ab6b] flex items-center justify-center text-[#4a3525] font-semibold text-sm">
        월드맵 로딩 중...
      </div>
    );
  }

  return (
    <main className="w-full h-screen pt-16 overflow-hidden bg-[#d8ab6b]">
      <WorldMapCanvas artists={artists} />
    </main>
  );
}
