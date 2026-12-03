'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { INITIAL_ARTISTS } from '@/lib/mockData';
import {
  getStoredArtists,
  saveArtistsToStorage,
  fetchArtistsFromSupabase,
  upsertArtistToSupabase,
  subscribeWorldMapRealtime,
} from '@/lib/supabase';
import { useUser } from '@/context/UserContext';
import { WorldMapCanvas } from '@/components/worldmap/WorldMapCanvas';
import { NewGalleryModal } from '@/components/worldmap/NewGalleryModal';

export default function WorldMapPage() {
  const router = useRouter();
  const { user } = useUser();

  const [artists, setArtists] = useState<Artist[]>(INITIAL_ARTISTS);
  const [isNewGalleryModalOpen, setIsNewGalleryModalOpen] = useState(false);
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

  const handleCreateGallery = (newArtist: Artist) => {
    const updated = [newArtist, ...artists];
    setArtists(updated);
    saveArtistsToStorage(updated);
    upsertArtistToSupabase(newArtist);
  };

  if (!mounted) {
    return (
      <div className="w-full h-screen bg-stone-900 flex items-center justify-center text-white text-sm">
        월드맵 로딩 중...
      </div>
    );
  }

  return (
    <main className="w-full h-screen pt-16 overflow-hidden bg-[#d8ab6b]">
      <WorldMapCanvas
        artists={artists}
        onOpenNewGalleryModal={() => setIsNewGalleryModalOpen(true)}
      />

      {/* New Gallery Creation Modal */}
      <NewGalleryModal
        isOpen={isNewGalleryModalOpen}
        onClose={() => setIsNewGalleryModalOpen(false)}
        onGalleryCreated={handleCreateGallery}
      />
    </main>
  );
}
