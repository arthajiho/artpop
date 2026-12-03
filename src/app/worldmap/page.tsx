'use client';

import React, { useState, useEffect } from 'react';
import { Artist } from '@/types';
import { INITIAL_ARTISTS } from '@/lib/mockData';
import {
  getStoredArtists,
  fetchArtistsFromSupabase,
  subscribeWorldMapRealtime,
} from '@/lib/supabase';
import { WorldMapCanvas } from '@/components/worldmap/WorldMapCanvas';

export default function WorldMapPage() {
  const [artists, setArtists] = useState<Artist[]>(INITIAL_ARTISTS);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;
    setMounted(true);
    setArtists(getStoredArtists());

    const refreshFromSupabase = async () => {
      const liveArtists = await fetchArtistsFromSupabase();
      if (active) {
        setArtists(liveArtists);
      }
    };
    refreshFromSupabase();

    const handleArtistsUpdated = () => {
      setArtists(getStoredArtists());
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
  }, []);

  if (!mounted) {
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
