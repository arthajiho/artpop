'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Artist, Artwork, SponsorshipRecord } from '@/types';
import { getStoredArtists, getStoredSponsorships, incrementVisitorCount } from '@/lib/supabase';
import { WhiteCube3D } from '@/components/gallery/WhiteCube3D';
import { ArtworkModal } from '@/components/gallery/ArtworkModal';
import { GuestbookDrawer } from '@/components/gallery/GuestbookDrawer';
import { ArtistStudioModal } from '@/components/artist/ArtistStudioModal';
import { useUser } from '@/context/UserContext';
import { ChevronLeft, Info, MessageSquare, Layers, X, Palette } from 'lucide-react';

export default function GalleryPage() {
  const params = useParams();
  const router = useRouter();
  const { user, playSfx } = useUser();

  const artistId = params?.artistId as string;

  const [artist, setArtist] = useState<Artist | null>(null);
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork | null>(null);
  const [isRoomGiftOpen, setIsRoomGiftOpen] = useState(false);
  const [selectedProp, setSelectedProp] = useState<any | null>(null);
  const [isGuestbookOpen, setIsGuestbookOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [sponsorships, setSponsorships] = useState<SponsorshipRecord[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [latestChat, setLatestChat] = useState<{ id: number; text: string } | null>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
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
    selectedArtwork,
    isRoomGiftOpen,
    selectedProp,
    isGuestbookOpen,
    isInfoOpen,
    isExitConfirmOpen,
    isStudioOpen,
  ]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) {
      chatInputRef.current?.blur();
      setTimeout(() => chatInputRef.current?.blur(), 0);
      return;
    }
    playSfx('click');
    setLatestChat({ id: Date.now(), text: trimmed });
    setChatInput('');
    chatInputRef.current?.blur();
    setTimeout(() => chatInputRef.current?.blur(), 0);
  };

  const SPONSOR_DISPLAY_META: Record<string, { emoji: string; name: string }> = {
    postit: { emoji: '📝', name: '응원 포스트잇' },
    coffee: { emoji: '☕', name: '따뜻한 라떼' },
    bouquet: { emoji: '💐', name: '축하의 꽃다발' },
    pot: { emoji: '🪴', name: '생명의 화분' },
    paint: { emoji: '🎨', name: '프리미엄 물감' },
    wreath: { emoji: '🏵️', name: '축하 화환' },
  };

  useEffect(() => {
    if (!artistId) return;

    const allArtists = getStoredArtists();
    const found = allArtists.find((a) => a.id === artistId);

    if (found) {
      setArtist(found);
      incrementVisitorCount(artistId);
      const records = getStoredSponsorships(artistId);
      setSponsorships(records);
      if (typeof window !== 'undefined' && window.location.search.includes('studio=1')) {
        setIsStudioOpen(true);
      }
    } else {
      router.push('/worldmap');
    }

    const handleArtistsUpdated = () => {
      const refreshed = getStoredArtists().find((a) => a.id === artistId);
      if (refreshed) {
        setArtist(refreshed);
      }
    };
    window.addEventListener('oag-artists-updated', handleArtistsUpdated);
    return () => {
      window.removeEventListener('oag-artists-updated', handleArtistsUpdated);
    };
  }, [artistId, router]);

  const handleSponsorshipSuccess = (updatedArtwork?: Artwork) => {
    if (!artist) return;

    if (updatedArtwork) {
      const updatedArtworks = artist.artworks.map((aw) =>
        aw.id === updatedArtwork.id ? updatedArtwork : aw
      );
      setArtist({ ...artist, artworks: updatedArtworks });
      setSelectedArtwork(updatedArtwork);
    }

    const updatedRecords = getStoredSponsorships(artist.id);
    setSponsorships(updatedRecords);
  };

  if (!artist) {
    return (
      <div className="w-full h-screen bg-stone-900 flex flex-col items-center justify-center text-white">
        <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin mb-3"></div>
        <p className="text-xs text-stone-400">갤러리 입장 중...</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-screen pt-14 overflow-hidden bg-stone-900">
      {/* 3D Gallery / User Cube View */}
      <WhiteCube3D
        artist={artist}
        onSelectArtwork={(art) => setSelectedArtwork(art)}
        selectedArtwork={selectedArtwork}
        sponsorships={sponsorships}
        onSelectSponsorProp={(prop) => setSelectedProp(prop)}
        onOpenGuestbook={() => setIsGuestbookOpen(true)}
        onExitGallery={() => setIsExitConfirmOpen(true)}
        onOpenStatement={() => (artist.isUserRoom || artist.isCafe || artist.isPlaza ? setIsRoomGiftOpen(true) : setIsInfoOpen(true))}
        chatMessage={latestChat}
      />

      {/* Top Left Gallery / Cafe / Plaza / User Cube Header */}
      <div className="absolute top-18 left-6 z-20 pointer-events-none">
        <div className="bg-white/95 backdrop-blur-md px-5 py-3 rounded-2xl shadow-xl border border-stone-200 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center text-lg font-serif font-bold shadow-sm">
            {artist.isPlaza ? '⛲' : artist.isCafe ? '☕' : artist.isUserRoom ? '🏠' : artist.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-stone-900 text-base">
                {artist.isPlaza || artist.isCafe ? artist.name : artist.isUserRoom ? `${artist.name} 님의 큐브` : `${artist.name} 작가`}
              </h1>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                  artist.isPlaza
                    ? 'bg-sky-800 text-sky-100'
                    : artist.isCafe
                    ? 'bg-amber-900 text-amber-100'
                    : artist.isUserRoom
                    ? 'bg-emerald-700 text-emerald-100'
                    : 'bg-stone-900 text-amber-200'
                }`}
              >
                {artist.isPlaza
                  ? '⛲ 야외 시티 스카이라인 & 분수 광장'
                  : artist.isCafe
                  ? '☕ 스페셜티 로스터리 & 디저트 카페 (6m x 6m)'
                  : artist.isUserRoom
                  ? '🏠 포근한 마이룸 큐브 (6m x 6m)'
                  : '부티크 기획 전시실 (6m x 6m)'}
              </span>
            </div>
            <p className="text-xs text-stone-500 font-medium">{artist.buildingName}</p>
          </div>
        </div>
      </div>

      {/* Floating Controls on Bottom Left */}
      <div className="absolute bottom-6 left-6 z-30 flex items-center gap-2 flex-wrap">
        <button
          onClick={() => {
            playSfx('click');
            router.push('/worldmap');
          }}
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-stone-900/95 hover:bg-stone-800 text-white text-xs font-semibold shadow-xl border border-white/10 backdrop-blur-md transition-all active:scale-95"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>아트 빌리지 나가기</span>
        </button>

        <button
          onClick={() => {
            playSfx('click');
            setIsInfoOpen(!isInfoOpen);
          }}
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/95 hover:bg-white text-stone-800 text-xs font-semibold shadow-xl border border-stone-200 backdrop-blur-md transition-all active:scale-95"
        >
          <Info className="w-4 h-4 text-stone-600" />
          <span>{artist.isPlaza ? '광장 소개' : artist.isCafe ? '카페 소개' : artist.isUserRoom ? '방 소개' : '전시 서문'}</span>
        </button>

        <button
          onClick={() => {
            playSfx('click');
            setIsGuestbookOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-xl transition-all active:scale-95"
        >
          <MessageSquare className="w-4 h-4" />
          <span>응원 방명록 ({sponsorships.length})</span>
        </button>

        {(artist.isUserRoom || artist.isCafe || artist.isPlaza) && (
          <button
            onClick={() => {
              playSfx('click');
              setIsRoomGiftOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-xl transition-all active:scale-95"
          >
            <span>📝</span>
            <span>선물 · 포스트잇 남기기</span>
          </button>
        )}

        {user?.artistId === artist.id && (
          <button
            onClick={() => {
              playSfx('click');
              setIsStudioOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-semibold shadow-xl transition-all active:scale-95"
          >
            <Palette className="w-4 h-4" />
            <span>{artist.isUserRoom || !user?.isArtist ? '🏠 내 큐브 설정' : '작품등록 · 위치설정'}</span>
          </button>
        )}
      </div>

      {/* Bottom Center: Artworks Quick Navigation Strip (Gallery Artists Only) */}
      {!artist.isUserRoom && !artist.isCafe && !artist.isPlaza && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 hidden md:flex items-center gap-2 bg-stone-900/85 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-white/10 shadow-xl">
          <span className="text-xs font-semibold text-stone-400 px-1 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" />
            전시 작품:
          </span>
          {artist.artworks.map((art) => (
            <button
              key={art.id}
              onClick={() => {
                playSfx('click');
                setSelectedArtwork(art);
              }}
              className="flex items-center gap-2 px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs border border-white/10 hover:border-amber-400 transition-all"
            >
              <img src={art.imageUrl} alt="" className="w-5 h-5 rounded object-cover shadow" />
              <span className="max-w-[100px] truncate">{art.title}</span>
              <span className="text-[10px] text-pink-300">💐{art.sponsorshipCount.bouquet}</span>
            </button>
          ))}
        </div>
      )}

      {/* Bottom Center: Character Chat Input Bar */}
      <form
        onSubmit={handleChatSubmit}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-xl border border-stone-200 w-72 sm:w-96"
      >
        <span className="text-sm">💬</span>
        <input
          ref={chatInputRef}
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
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
          placeholder="대화를 입력하면 캐릭터 위에 말풍선이 떠요 (Enter)..."
          className="flex-1 text-xs bg-transparent outline-none text-stone-800 placeholder-stone-400"
        />
        <button
          type="submit"
          className="px-3 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-semibold transition-all active:scale-95"
        >
          말하기
        </button>
      </form>

      {/* Sponsor Prop Detail Modal */}
      {selectedProp && (() => {
        const propKey = selectedProp.itemType || selectedProp.type || 'bouquet';
        const propMeta = SPONSOR_DISPLAY_META[propKey] || SPONSOR_DISPLAY_META.bouquet;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
            <div className="relative w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border border-stone-200 text-center">
              <button
                onClick={() => setSelectedProp(null)}
                className="absolute top-4 right-4 text-stone-400 hover:text-black p-1"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="text-4xl mb-2">{propMeta.emoji}</div>
              <h3 className="text-base font-bold text-stone-900">{propMeta.name}</h3>
              <div className="inline-block px-3 py-1 bg-amber-50 text-amber-900 rounded-full text-xs font-semibold border border-amber-200 my-2">
                후원자: {selectedProp.senderNickname || selectedProp.sender || '관람객'} 님
              </div>
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-100 my-3 text-left">
                <p className="text-[11px] text-stone-400 font-semibold mb-1">작가님께 남긴 응원 메시지</p>
                <p className="text-xs text-stone-800 leading-relaxed font-serif">
                  &ldquo;{selectedProp.message || '작가님의 멋진 창작을 진심으로 응원합니다!'}&rdquo;
                </p>
              </div>
              <p className="text-[10px] text-stone-400 font-mono mb-4">{selectedProp.createdAt || '방금 전 후원됨'}</p>
              <button
                onClick={() => setSelectedProp(null)}
                className="w-full py-2.5 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
              >
                확인
              </button>
            </div>
          </div>
        );
      })()}

      {/* Artwork / User Room Gift Modal */}
      {(selectedArtwork || isRoomGiftOpen) && (
        <ArtworkModal
          artwork={selectedArtwork}
          artist={artist}
          onClose={() => {
            setSelectedArtwork(null);
            setIsRoomGiftOpen(false);
          }}
          onSponsorshipSuccess={handleSponsorshipSuccess}
        />
      )}

      {/* Guestbook Drawer */}
      <GuestbookDrawer
        isOpen={isGuestbookOpen}
        onClose={() => setIsGuestbookOpen(false)}
        artistName={artist.name}
        sponsorships={sponsorships}
      />

      {/* Artist Statement / Info Modal */}
      {isInfoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between mb-4 border-b border-[#e8dfd3] pb-3">
              <div>
                <span className="text-[10px] font-bold tracking-wider uppercase text-[#9c8266]">{artist.buildingName}</span>
                <h3 className="text-lg font-bold text-[#4e342e]">
                  {artist.isPlaza || artist.isCafe ? artist.name : artist.isUserRoom ? `${artist.name} 님의 큐브` : `${artist.name} 작가전`}
                </h3>
              </div>
              <button
                onClick={() => setIsInfoOpen(false)}
                className="text-xs px-2.5 py-1 rounded-lg bg-[#efe6d8] text-[#5e4736] hover:bg-[#e5d8c3]"
              >
                닫기
              </button>
            </div>
            <div className="mb-4">
              <h4 className="text-[11px] font-bold text-[#8c735e] uppercase tracking-wider mb-1">
                {artist.isPlaza ? '광장 소개' : artist.isCafe ? '카페 소개' : artist.isUserRoom ? '방주인 소개' : '작가 소개'}
              </h4>
              <p className="text-xs sm:text-sm text-[#4e342e] leading-relaxed">{artist.bio}</p>
            </div>
            <div className="mb-6 bg-[#f2ece1] border border-[#e3d2b9] rounded-xl p-3.5">
              <h4 className="text-[11px] font-bold text-[#8c735e] uppercase tracking-wider mb-1">
                {artist.isPlaza ? '광장 안내 및 환영 인사' : artist.isCafe ? '카페 안내 및 환영 인사' : artist.isUserRoom ? '환영 인사말' : '전시 서문 (Artist Statement)'}
              </h4>
              <p className="text-xs sm:text-sm text-stone-800 font-serif italic leading-relaxed">
                &ldquo;{artist.statement}&rdquo;
              </p>
            </div>
            <button
              onClick={() => setIsInfoOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#7c4f24] text-white text-xs font-semibold hover:bg-[#5e3a19] transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      )}

      {/* Gallery Exit Confirmation Modal */}
      {isExitConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-xs sm:max-w-sm bg-[#fcf8f2] border border-[#e3d2b9] rounded-2xl p-6 shadow-2xl text-center">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-[#f2e8d9] border border-[#dcc3a1] flex items-center justify-center text-2xl">
              🚪
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[#4e342e] mb-2">로드맵으로 나가시겠습니까?</h3>
            <p className="text-xs text-[#8c735e] mb-5">현재 갤러리 전시 관람을 마치고 마을 로드맵으로 돌아갑니다.</p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setIsExitConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#efe6d8] text-[#5e4736] text-xs font-semibold hover:bg-[#e5d8c3] transition-colors"
              >
                아니오
              </button>
              <button
                onClick={() => {
                  setIsExitConfirmOpen(false);
                  router.push('/worldmap');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] text-white text-xs font-semibold hover:bg-[#5e3a19] transition-colors"
              >
                예
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Artist Studio Modal (Artwork Registration & Location Manager) */}
      <ArtistStudioModal
        isOpen={isStudioOpen}
        onClose={() => setIsStudioOpen(false)}
        targetArtistId={artist.id}
        onArtistUpdated={(updated) => setArtist(updated)}
      />
    </div>
  );
}
