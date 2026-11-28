'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Artist, Artwork } from '@/types';
import { useUser } from '@/context/UserContext';
import { getStoredArtists, saveArtistsToStorage } from '@/lib/supabase';
import { X, Plus, Palette, MapPin, Trash2, Upload, Sparkles, ArrowRight } from 'lucide-react';

interface ArtistStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetArtistId?: string;
  onArtistUpdated?: (updatedArtist: Artist) => void;
}

const PRESET_ARTWORKS = [
  {
    label: '푸른 추상',
    url: 'https://images.unsplash.com/photo-1547891654-e66ed7ebb968?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '황금빛 물결',
    url: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '정물 꽃',
    url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '별빛 밤하늘',
    url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '숲속 수채화',
    url: 'https://images.unsplash.com/photo-1549887552-cb1071d3e5ca?q=80&w=1000&auto=format&fit=crop',
  },
  {
    label: '네온 3D',
    url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop',
  },
];

const ROOF_COLORS = ['#2b3c53', '#2c4c3e', '#5c2d24', '#333842', '#3b2d54', '#6d3b47'];

export const ArtistStudioModal: React.FC<ArtistStudioModalProps> = ({
  isOpen,
  onClose,
  targetArtistId,
  onArtistUpdated,
}) => {
  const router = useRouter();
  const { user, updateProfile, playSfx } = useUser();

  const [studioTab, setStudioTab] = useState<'artworks' | 'location'>('artworks');
  const [myArtist, setMyArtist] = useState<Artist | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create artist profile form (for visitors converting to artists)
  const [newGalArtistName, setNewGalArtistName] = useState('');
  const [newGalBuilding, setNewGalBuilding] = useState('');
  const [newGalRoof, setNewGalRoof] = useState('#2b3c53');
  const [newGalBio, setNewGalBio] = useState('');
  const [newGalStatement, setNewGalStatement] = useState('');
  const [newGalX, setNewGalX] = useState(52);
  const [newGalY, setNewGalY] = useState(62);

  // Add artwork form state
  const [artTitle, setArtTitle] = useState('');
  const [artYear, setArtYear] = useState('2026');
  const [artMedium, setArtMedium] = useState('Oil on canvas');
  const [artDimensions, setArtDimensions] = useState('120 x 150 cm');
  const [artDesc, setArtDesc] = useState('');
  const [artImgUrl, setArtImgUrl] = useState(PRESET_ARTWORKS[0].url);
  const [artWall, setArtWall] = useState<'north' | 'east' | 'west'>('north');
  const [artWallPos, setArtWallPos] = useState<number>(0);
  const [artSize, setArtSize] = useState<'small' | 'medium' | 'large'>('medium');

  // Gallery info & map coordinates edit state
  const [editArtistName, setEditArtistName] = useState('');
  const [editBuildingName, setEditBuildingName] = useState('');
  const [editRoofColor, setEditRoofColor] = useState('#2b3c53');
  const [editBio, setEditBio] = useState('');
  const [editStatement, setEditStatement] = useState('');
  const [editMapX, setEditMapX] = useState(50);
  const [editMapY, setEditMapY] = useState(55);

  useEffect(() => {
    if (!isOpen) return;
    setNotice(null);
    const allArtists = getStoredArtists();
    const resolvedId = targetArtistId || user?.artistId;
    const found = resolvedId ? allArtists.find((a) => a.id === resolvedId) || null : null;
    setMyArtist(found);

    if (found) {
      setEditArtistName(found.name);
      setEditBuildingName(found.buildingName);
      setEditRoofColor(found.themeColor || '#2b3c53');
      setEditBio(found.bio);
      setEditStatement(found.statement);
      setEditMapX(found.coordinates.x);
      setEditMapY(found.coordinates.y);
      if (found.isUserRoom || !user?.isArtist) {
        setStudioTab('location');
      }
    } else if (user) {
      setNewGalArtistName(user.nickname || user.name);
      setNewGalBuilding(`${user.nickname}의 큐브`);
    }
  }, [isOpen, targetArtistId, user]);

  const isRegularCubeOwner = Boolean((myArtist && myArtist.isUserRoom) || !user?.isArtist);

  if (!isOpen) return null;

  const commitArtistChanges = (updatedArtist: Artist, message: string) => {
    const allArtists = getStoredArtists();
    const exists = allArtists.some((a) => a.id === updatedArtist.id);
    const nextArtists = exists
      ? allArtists.map((a) => (a.id === updatedArtist.id ? updatedArtist : a))
      : [...allArtists, updatedArtist];

    saveArtistsToStorage(nextArtists);
    setMyArtist(updatedArtist);
    onArtistUpdated?.(updatedArtist);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('oag-artists-updated', { detail: updatedArtist }));
    }
    setNotice(message);
  };

  const clampSafeWallPos = (wall: 'north' | 'east' | 'west', pos: number) => {
    if (wall === 'north') return Math.max(-0.78, Math.min(0.78, pos));
    // Avoid door (east) & exhibition poster (west) around z = -1.85 (normalized ~ -0.88)
    return Math.max(-0.15, Math.min(0.78, pos));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setArtImgUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateOwnGallery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const isRegular = !user.isArtist;
    const newId = `${isRegular ? 'user-room' : 'artist'}-${Date.now()}`;
    const created: Artist = {
      id: newId,
      name: newGalArtistName.trim() || user.nickname || user.name,
      nickname: user.nickname,
      avatar: isRegular ? '🏠' : '🎨',
      bio: newGalBio.trim() || (isRegular ? '포근한 나만의 3D 마이룸 큐브입니다.' : '나만의 3D 코티지 갤러리에서 작품을 선보입니다.'),
      statement: newGalStatement.trim() || (isRegular ? '놀러 오신 분들 편히 쉬다 가세요!' : '공간을 거닐며 작품의 여운을 느껴보세요.'),
      themeColor: newGalRoof,
      buildingType: isRegular ? 'user_cube' : 'wooden_atelier',
      buildingName: newGalBuilding.trim() || (isRegular ? `${user.nickname}의 큐브` : `${user.nickname} 아틀리에`),
      isUserRoom: isRegular,
      coordinates: { x: newGalX, y: newGalY },
      visitorCount: 1,
      artworks: isRegular
        ? []
        : [
            {
              id: `art-${Date.now()}-1`,
              artistId: newId,
              title: '첫 번째 전시작',
              year: '2026',
              medium: 'Mixed media on canvas',
              dimensions: '110 x 130 cm',
              description: '작가 등록과 함께 개관한 첫 전시작입니다.',
              imageUrl: PRESET_ARTWORKS[0].url,
              wall: 'north',
              wallPosition: 0,
              widthMeter: 1.5,
              heightMeter: 1.7,
              sponsorshipCount: { bouquet: 0, pot: 0, coffee: 0, paint: 0 },
            },
          ],
    };

    updateProfile({ artistId: newId, isArtist: Boolean(user.isArtist) });
    commitArtistChanges(
      created,
      isRegular
        ? '내 큐브가 개설되었습니다! 로드맵에서 나만의 아늑한 방으로 입장해보세요.'
        : '작가 갤러리가 개설되었습니다! 이제 작품을 추가하고 위치를 설정해보세요.'
    );
    playSfx('gift');
  };

  const handleAddArtwork = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myArtist) return;

    const sizeDims =
      artSize === 'small'
        ? { w: 1.2, h: 1.4 }
        : artSize === 'large'
        ? { w: 1.8, h: 1.9 }
        : { w: 1.5, h: 1.7 };

    const newArtwork: Artwork = {
      id: `art-${Date.now()}`,
      artistId: myArtist.id,
      title: artTitle.trim() || '무제',
      year: artYear.trim() || '2026',
      medium: artMedium.trim() || 'Mixed media on canvas',
      dimensions: artDimensions.trim() || '120 x 150 cm',
      description: artDesc.trim() || '작가의 감성이 담긴 전시 작품입니다.',
      imageUrl: artImgUrl.trim() || PRESET_ARTWORKS[0].url,
      wall: artWall,
      wallPosition: clampSafeWallPos(artWall, artWallPos),
      widthMeter: sizeDims.w,
      heightMeter: sizeDims.h,
      sponsorshipCount: { bouquet: 0, pot: 0, coffee: 0, paint: 0 },
    };

    const updated: Artist = {
      ...myArtist,
      artworks: [...myArtist.artworks, newArtwork],
    };
    commitArtistChanges(updated, `'${newArtwork.title}' 작품이 갤러리에 등록되었습니다!`);
    setArtTitle('');
    setArtDesc('');
    playSfx('gift');
  };

  const handleUpdateArtworkLocation = (
    artworkId: string,
    wall: 'north' | 'east' | 'west',
    wallPosition: number
  ) => {
    if (!myArtist) return;
    const safePos = clampSafeWallPos(wall, wallPosition);
    const updated: Artist = {
      ...myArtist,
      artworks: myArtist.artworks.map((aw) =>
        aw.id === artworkId ? { ...aw, wall, wallPosition: safePos } : aw
      ),
    };
    commitArtistChanges(updated, '작품 전시 위치가 변경되었습니다.');
    playSfx('click');
  };

  const handleDeleteArtwork = (artworkId: string) => {
    if (!myArtist) return;
    const updated: Artist = {
      ...myArtist,
      artworks: myArtist.artworks.filter((aw) => aw.id !== artworkId),
    };
    commitArtistChanges(updated, '작품이 전시 목록에서 삭제되었습니다.');
    playSfx('click');
  };

  const handleSaveGalleryInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myArtist) return;
    const updated: Artist = {
      ...myArtist,
      name: editArtistName.trim() || myArtist.name,
      buildingName: editBuildingName.trim() || myArtist.buildingName,
      themeColor: editRoofColor,
      bio: editBio.trim(),
      statement: editStatement.trim(),
      coordinates: { x: editMapX, y: editMapY },
    };
    commitArtistChanges(updated, '갤러리 정보와 로드맵 건물 위치가 저장되었습니다!');
    playSfx('gift');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-2xl max-h-[90vh] bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#e3d2b9] flex flex-col overflow-hidden text-stone-900">
        {/* Header */}
        <div className="px-6 py-4 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#7c4f24] text-[#fff9e6] flex items-center justify-center shadow">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#4a3525]">
                {myArtist
                  ? isRegularCubeOwner
                    ? `${myArtist.buildingName} — 내 큐브 관리`
                    : `${myArtist.buildingName} — 작가 스튜디오`
                  : isRegularCubeOwner
                  ? '🏠 내 큐브 개설'
                  : '작가 등록 & 내 갤러리 개설'}
              </h2>
              <p className="text-[11px] text-[#8c735e]">
                {myArtist
                  ? isRegularCubeOwner
                    ? '일반 회원의 마이룸 큐브입니다. 방 이름, 지붕 색상 및 로드맵 위치를 관리하세요. (작품 전시 불가)'
                    : '갤러리 작품 등록, 벽면 전시 위치 및 로드맵 건물 위치를 설정하세요.'
                  : isRegularCubeOwner
                  ? '일반 회원 전용 아늑한 개인 방(내 큐브)을 로드맵에 만들어보세요.'
                  : '작가로 등록하여 나만의 3D 갤러리와 로드맵 건물을 만드세요.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              playSfx('click');
              onClose();
            }}
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
              {notice}
            </div>
          )}

          {!myArtist ? (
            <form onSubmit={handleCreateOwnGallery} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#5c4330] mb-1">
                    {isRegularCubeOwner ? '방주인 닉네임' : '작가 활동명'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newGalArtistName}
                    onChange={(e) => setNewGalArtistName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5c4330] mb-1">
                    {isRegularCubeOwner ? '내 큐브(방) 명칭' : '갤러리 건물 명칭'}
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
              </div>

              <div>
                <label className="block font-semibold text-[#5c4330] mb-1">지붕 색상 선택</label>
                <div className="flex gap-2">
                  {ROOF_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setNewGalRoof(c)}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full border-2 ${
                        newGalRoof === c ? 'border-amber-500 scale-110' : 'border-white shadow'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[#5c4330]">
                    {isRegularCubeOwner ? '로드맵 내 큐브 위치 선택 (지도 클릭)' : '로드맵 갤러리 위치 선택 (지도 클릭)'}
                  </label>
                  <span className="font-mono text-[11px] text-[#8c735e]">
                    X {newGalX}% · Y {newGalY}%
                  </span>
                </div>
                <div
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setNewGalX(Math.round(Math.min(88, Math.max(12, ((e.clientX - rect.left) / rect.width) * 100))));
                    setNewGalY(Math.round(Math.min(82, Math.max(22, ((e.clientY - rect.top) / rect.height) * 100))));
                  }}
                  className="relative h-28 w-full rounded-xl bg-[#d8ab6b] border border-[#b48345] cursor-crosshair overflow-hidden"
                >
                  <div className="absolute bottom-0 right-0 w-28 h-12 bg-[#4fa5e6] rounded-tl-full opacity-80 pointer-events-none" />
                  <div
                    style={{ left: `${newGalX}%`, top: `${newGalY}%`, transform: 'translate(-50%, -50%)' }}
                    className="absolute pointer-events-none text-lg"
                  >
                    🏡
                  </div>
                </div>
              </div>

              <input
                type="text"
                value={newGalBio}
                onChange={(e) => setNewGalBio(e.target.value)}
                placeholder={isRegularCubeOwner ? '내 방 한줄 소개' : '작가 소개'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
              />
              <input
                type="text"
                value={newGalStatement}
                onChange={(e) => setNewGalStatement(e.target.value)}
                placeholder={isRegularCubeOwner ? '놀러 온 방문객에게 남기는 인사말' : '전시 서문'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
              />

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow-md flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isRegularCubeOwner ? '🏠 내 큐브 개설하기' : '작가 갤러리 개설하기'}</span>
              </button>
            </form>
          ) : (
            <>
              {/* Studio Tabs (Hide artwork registration for regular user rooms!) */}
              {!isRegularCubeOwner ? (
                <div className="flex rounded-xl bg-[#efe6d8] p-1 font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setStudioTab('artworks');
                    }}
                    className={`flex-1 py-2 rounded-lg transition-all ${
                      studioTab === 'artworks' ? 'bg-white text-[#4a3525] shadow-xs' : 'text-[#8c735e]'
                    }`}
                  >
                    🖼️ 작품 등록 및 벽면 위치 ({myArtist.artworks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setStudioTab('location');
                    }}
                    className={`flex-1 py-2 rounded-lg transition-all ${
                      studioTab === 'location' ? 'bg-white text-[#4a3525] shadow-xs' : 'text-[#8c735e]'
                    }`}
                  >
                    🏡 갤러리 정보 & 로드맵 위치
                  </button>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                  🏠 일반 회원 마이룸(내 큐브) 모드입니다. 방 꾸미기·소개·위치 설정만 가능하며, 작품 전시는 작가 가입 회원 전용입니다.
                </div>
              )}

              {/* TAB 1: ARTWORKS & WALL POSITION (Artist Only) */}
              {!isRegularCubeOwner && studioTab === 'artworks' && (
                <div className="space-y-5">
                  <form onSubmit={handleAddArtwork} className="p-4 rounded-2xl bg-white border border-[#e3d2b9] space-y-3">
                    <h3 className="font-bold text-[#4a3525] flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-[#7c4f24]" />
                      <span>새 작품 등록하기</span>
                    </h3>

                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        value={artTitle}
                        onChange={(e) => setArtTitle(e.target.value)}
                        placeholder="작품 제목 *"
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                      <input
                        type="text"
                        value={artMedium}
                        onChange={(e) => setArtMedium(e.target.value)}
                        placeholder="재료/기법 (예: Oil on canvas)"
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={artYear}
                        onChange={(e) => setArtYear(e.target.value)}
                        placeholder="제작연도 (예: 2026)"
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                      <input
                        type="text"
                        value={artDimensions}
                        onChange={(e) => setArtDimensions(e.target.value)}
                        placeholder="규격 (예: 120 x 150 cm)"
                        className="px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={artImgUrl}
                        onChange={(e) => setArtImgUrl(e.target.value)}
                        placeholder="이미지 URL 또는 파일 업로드"
                        className="flex-1 px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                      <label className="px-3 py-2 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525] font-semibold cursor-pointer flex items-center gap-1">
                        <Upload className="w-3.5 h-3.5" />
                        <span>파일 선택</span>
                        <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_ARTWORKS.map((p) => (
                        <button
                          type="button"
                          key={p.label}
                          onClick={() => setArtImgUrl(p.url)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                            artImgUrl === p.url
                              ? 'border-[#7c4f24] bg-[#7c4f24] text-white'
                              : 'border-[#d8c7b3] bg-[#faf6f0] text-stone-700'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {/* Wall & Position Picker */}
                    <div className="p-3 rounded-xl bg-[#faf6f0] border border-[#e3d2b9] space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold text-[#5c4330] mb-1">전시 벽면</label>
                          <select
                            value={artWall}
                            onChange={(e) => {
                              const nextWall = e.target.value as 'north' | 'east' | 'west';
                              setArtWall(nextWall);
                              setArtWallPos((prev) => clampSafeWallPos(nextWall, prev));
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none"
                          >
                            <option value="north">북쪽 벽 (정면)</option>
                            <option value="east">동쪽 벽 (우측)</option>
                            <option value="west">서쪽 벽 (좌측)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-[#5c4330] mb-1">액자 크기</label>
                          <select
                            value={artSize}
                            onChange={(e) => setArtSize(e.target.value as 'small' | 'medium' | 'large')}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-[#d8c7b3] outline-none"
                          >
                            <option value="small">소형 (1.2m × 1.4m)</option>
                            <option value="medium">중형 (1.5m × 1.7m)</option>
                            <option value="large">대형 (1.8m × 1.9m)</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-semibold text-[#5c4330]">
                            벽면 내 가로 위치 (프리셋 또는 슬라이더)
                          </label>
                          <span className="font-mono text-[11px] text-[#8c735e]">{artWallPos.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={artWall === 'north' ? -0.75 : -0.15}
                          max={0.75}
                          step={0.05}
                          value={clampSafeWallPos(artWall, artWallPos)}
                          onChange={(e) => setArtWallPos(Number(e.target.value))}
                          className="w-full accent-[#7c4f24]"
                        />
                        <div className="flex gap-1.5 mt-1">
                          {artWall === 'north' && (
                            <button
                              type="button"
                              onClick={() => setArtWallPos(-0.65)}
                              className="flex-1 py-1 rounded-lg bg-white border border-[#d8c7b3] text-[11px] hover:bg-[#efe6d8]"
                            >
                              좌측 (-0.65)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setArtWallPos(0)}
                            className="flex-1 py-1 rounded-lg bg-white border border-[#d8c7b3] text-[11px] hover:bg-[#efe6d8]"
                          >
                            중앙 (0.00)
                          </button>
                          <button
                            type="button"
                            onClick={() => setArtWallPos(artWall === 'north' ? 0.65 : 0.55)}
                            className="flex-1 py-1 rounded-lg bg-white border border-[#d8c7b3] text-[11px] hover:bg-[#efe6d8]"
                          >
                            우측 ({artWall === 'north' ? '0.65' : '0.55'})
                          </button>
                        </div>
                        {artWall !== 'north' && (
                          <p className="text-[10px] text-[#8c735e] mt-1">
                            ※ 동쪽 출입문 / 서쪽 대형 포스터와 겹치지 않는 범위 내에서 배치됩니다.
                          </p>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={artDesc}
                      onChange={(e) => setArtDesc(e.target.value)}
                      placeholder="작품 설명 (작가의 말)"
                      className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24] resize-none"
                    />

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow"
                    >
                      + 작품 등록하고 갤러리에 걸기
                    </button>
                  </form>

                  {/* Existing Artworks List */}
                  <div className="space-y-2.5">
                    <h4 className="font-bold text-[#4a3525]">현재 전시 중인 작품 위치 관리</h4>
                    {myArtist.artworks.length === 0 ? (
                      <div className="p-4 text-center text-stone-400 bg-white rounded-xl border border-[#e3d2b9]">
                        아직 등록된 작품이 없습니다. 위에서 첫 작품을 등록해보세요!
                      </div>
                    ) : (
                      myArtist.artworks.map((aw) => (
                        <div
                          key={aw.id}
                          className="p-3 rounded-xl bg-white border border-[#e3d2b9] flex flex-col sm:flex-row sm:items-center gap-3"
                        >
                          <img src={aw.imageUrl} alt="" className="w-12 h-12 rounded-lg object-cover border border-stone-200 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-[#4a3525] truncate">{aw.title}</div>
                            <div className="text-[10px] text-[#8c735e]">{aw.medium}</div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <select
                              value={aw.wall}
                              onChange={(e) =>
                                handleUpdateArtworkLocation(
                                  aw.id,
                                  e.target.value as 'north' | 'east' | 'west',
                                  aw.wallPosition
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-[#faf6f0] border border-[#d8c7b3] text-[11px]"
                            >
                              <option value="north">북쪽 벽</option>
                              <option value="east">동쪽 벽</option>
                              <option value="west">서쪽 벽</option>
                            </select>
                            <input
                              type="range"
                              min={aw.wall === 'north' ? -0.75 : -0.15}
                              max={0.75}
                              step={0.05}
                              value={clampSafeWallPos(aw.wall, aw.wallPosition)}
                              onChange={(e) => handleUpdateArtworkLocation(aw.id, aw.wall, Number(e.target.value))}
                              className="w-20 accent-[#7c4f24]"
                              title={`벽면 위치 (${aw.wallPosition.toFixed(2)})`}
                            />
                            <button
                              type="button"
                              onClick={() => handleDeleteArtwork(aw.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                              title="작품 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: GALLERY / USER CUBE INFO & ROADMAP POSITION */}
              {(studioTab === 'location' || isRegularCubeOwner) && (
                <form onSubmit={handleSaveGalleryInfo} className="p-4 rounded-2xl bg-white border border-[#e3d2b9] space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#5c4330] mb-1">
                        {isRegularCubeOwner ? '방주인 닉네임' : '작가 활동명'}
                      </label>
                      <input
                        type="text"
                        required
                        value={editArtistName}
                        onChange={(e) => setEditArtistName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#5c4330] mb-1">
                        {isRegularCubeOwner ? '내 큐브(방) 명칭' : '갤러리 건물 명칭'}
                      </label>
                      <input
                        type="text"
                        required
                        value={editBuildingName}
                        onChange={(e) => setEditBuildingName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#5c4330] mb-1">코티지 지붕 색상</label>
                    <div className="flex gap-2">
                      {ROOF_COLORS.map((c) => (
                        <button
                          type="button"
                          key={c}
                          onClick={() => setEditRoofColor(c)}
                          style={{ backgroundColor: c }}
                          className={`w-7 h-7 rounded-full border-2 ${
                            editRoofColor === c ? 'border-amber-500 scale-110' : 'border-white shadow'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-[#5c4330] flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#7c4f24]" />
                        <span>로드맵 내 건물 위치 (미니맵 클릭 또는 슬라이더)</span>
                      </label>
                      <span className="font-mono text-[11px] text-[#8c735e]">
                        X {editMapX}% · Y {editMapY}%
                      </span>
                    </div>
                    <div
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setEditMapX(Math.round(Math.min(88, Math.max(12, ((e.clientX - rect.left) / rect.width) * 100))));
                        setEditMapY(Math.round(Math.min(82, Math.max(22, ((e.clientY - rect.top) / rect.height) * 100))));
                      }}
                      className="relative h-32 w-full rounded-xl bg-[#d8ab6b] border border-[#b48345] cursor-crosshair overflow-hidden mb-2"
                    >
                      <div className="absolute bottom-0 right-0 w-32 h-14 bg-[#4fa5e6] rounded-tl-full opacity-80 pointer-events-none" />
                      <div
                        style={{ left: `${editMapX}%`, top: `${editMapY}%`, transform: 'translate(-50%, -50%)' }}
                        className="absolute pointer-events-none flex flex-col items-center"
                      >
                        <div
                          className="w-6 h-6 rounded-lg border-2 border-white shadow flex items-center justify-center text-xs"
                          style={{ backgroundColor: editRoofColor }}
                        >
                          🏡
                        </div>
                        <span className="mt-0.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] whitespace-nowrap">
                          {editBuildingName || myArtist.buildingName}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex items-center gap-2 text-[11px] text-[#5c4330]">
                        <span>가로(X):</span>
                        <input
                          type="range"
                          min={12}
                          max={88}
                          value={editMapX}
                          onChange={(e) => setEditMapX(Number(e.target.value))}
                          className="flex-1 accent-[#7c4f24]"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-[11px] text-[#5c4330]">
                        <span>세로(Y):</span>
                        <input
                          type="range"
                          min={22}
                          max={82}
                          value={editMapY}
                          onChange={(e) => setEditMapY(Number(e.target.value))}
                          className="flex-1 accent-[#7c4f24]"
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#5c4330] mb-1">작가 소개 (포스터 표시)</label>
                    <textarea
                      rows={2}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24] resize-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5c4330] mb-1">전시 서문 (포스터 표시)</label>
                    <textarea
                      rows={2}
                      value={editStatement}
                      onChange={(e) => setEditStatement(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#faf6f0] border border-[#d8c7b3] outline-none focus:border-[#7c4f24] resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow"
                  >
                    갤러리 정보 및 로드맵 위치 저장
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        {/* Footer quick navigation when gallery exists */}
        {myArtist && (
          <div className="px-6 py-3.5 bg-[#f5efe6] border-t border-[#e3d2b9] flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                onClose();
                router.push('/worldmap');
              }}
              className="px-3.5 py-2 rounded-xl bg-white border border-[#d8c7b3] hover:bg-[#faf6f0] font-semibold text-[#4a3525]"
            >
              🗺️ 로드맵에서 내 위치 보기
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('enter');
                onClose();
                router.push(`/gallery/${myArtist.id}`);
              }}
              className="px-4 py-2 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold flex items-center gap-1.5"
            >
              <span>{isRegularCubeOwner ? '내 3D 큐브 입장하기' : '내 3D 갤러리 입장하기'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
