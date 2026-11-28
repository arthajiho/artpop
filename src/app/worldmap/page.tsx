'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { INITIAL_ARTISTS } from '@/lib/mockData';
import { getStoredArtists, saveArtistsToStorage } from '@/lib/supabase';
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
    setMounted(true);
    setArtists(getStoredArtists());

    const handleArtistsUpdated = () => {
      setArtists(getStoredArtists());
    };
    window.addEventListener('oag-artists-updated', handleArtistsUpdated);
    return () => {
      window.removeEventListener('oag-artists-updated', handleArtistsUpdated);
    };
  }, []);

  const handleCreateGallery = (newArtist: Artist) => {
    const updated = [newArtist, ...artists];
    setArtists(updated);
    saveArtistsToStorage(updated);
  };

  if (!mounted) {
    return (
      <div className="w-full h-screen bg-stone-900 flex items-center justify-center text-white text-sm">
        월드맵 로딩 중...
      </div>
    );
  }

  return (
    <main className="w-full h-screen pt-12 overflow-hidden bg-stone-900">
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
