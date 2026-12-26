'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CharacterCustom, CharacterEyeShape, CharacterSkinColor } from '@/types';
import { useUser } from '@/context/UserContext';
import { build3DCharacterRig } from '@/components/worldmap/build3DCharacterRig';
import { serializeWardrobeVisualKey } from '@/lib/wardrobeShop';
import { disposeObject3D } from '@/lib/threeCleanup';
import {
  fetchPublicMemberProfileFromSupabase,
  fetchSocialListsForMemberFromSupabase,
  getStoredArtists,
  getStoredUserSocialLists,
  isMemberOnlineNow,
  isTargetInFollowingList,
  subscribeGlobalOnlineMembers,
  toggleFollowInSupabase,
} from '@/lib/supabase';
import {
  DEFAULT_CHAR_CUSTOM,
  drawCharacterIllustration,
} from '@/components/auth/CharacterCustomizerCard';

export interface ProfileFriendEntry {
  id: string;
  userId?: string;
  name: string;
  buildingName: string;
  isUserRoom: boolean;
  isOnline?: boolean;
}

function isFriendOnline(friendOrId: string | { id?: string; userId?: string; name?: string }): boolean {
  if (typeof friendOrId === 'string') {
    return isMemberOnlineNow({ id: friendOrId });
  }
  return isMemberOnlineNow(friendOrId);
}

const DEFAULT_PROFILE_FRIENDS_DATA: {
  followers: ProfileFriendEntry[];
  following: ProfileFriendEntry[];
} = {
  followers: [],
  following: [],
};

export function getCharCustomForArtistId(targetId: string, overrideCustom?: CharacterCustom): CharacterCustom {
  if (overrideCustom) return overrideCustom;
  const skinKeys: CharacterSkinColor[] = ['cream', 'peach', 'warm', 'tan'];
  const eyeKeys: CharacterEyeShape[] = ['lucid', 'quiet', 'sparkle', 'smile'];
  let hash = 0;
  const str = String(targetId || 'default');
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  const isMale = Math.abs(hash) % 2 === 1;
  return {
    gender: isMale ? 'male' : 'female',
    hairStyle: isMale ? 'sport' : 'bob',
    skinColor: skinKeys[Math.abs(hash >> 2) % skinKeys.length],
    eyeShape: eyeKeys[Math.abs(hash >> 4) % eyeKeys.length],
  };
}

export interface CharacterProfileTarget {
  id: string;
  userId?: string;
  name: string;
  buildingName: string;
  isUserRoom?: boolean;
  isSelf?: boolean;
  bio?: string;
  statement?: string;
  characterCustom?: CharacterCustom;
}

interface CharacterProfileModalProps {
  target: CharacterProfileTarget | null;
  isSelf?: boolean;
  isFollowing?: boolean;
  onToggleFollow?: (target: CharacterProfileTarget) => void;
  onVisitSpace?: (targetId: string) => void;
  onOpenMyPage?: () => void;
  onSelectPerson?: (person: CharacterProfileTarget) => void;
  onUpdateOwnPoster?: (updated: { buildingName: string; bio: string; statement: string }) => void;
  onClose: () => void;
}

export const CharacterProfileModal: React.FC<CharacterProfileModalProps> = ({
  target,
  isSelf: isSelfProp,
  isFollowing: isFollowingProp,
  onToggleFollow,
  onVisitSpace,
  onOpenMyPage,
  onSelectPerson,
  onUpdateOwnPoster,
  onClose,
}) => {
  const { user, playSfx } = useUser();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [resolvedTarget, setResolvedTarget] = useState<CharacterProfileTarget | null>(target);
  const [isHydratingProfile, setIsHydratingProfile] = useState(false);
  const [socialTab, setSocialTab] = useState<'followers' | 'following' | null>(null);
  const [socialLists, setSocialLists] = useState<{
    followers: ProfileFriendEntry[];
    following: ProfileFriendEntry[];
  }>(DEFAULT_PROFILE_FRIENDS_DATA);
  const [myFollowingList, setMyFollowingList] = useState<ProfileFriendEntry[]>([]);
  const [, setOnlineVersion] = useState(0);
  const [isEditPosterOpen, setIsEditPosterOpen] = useState(false);
  const [editRoomName, setEditRoomName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editStatement, setEditStatement] = useState('');

  const isModalOpen = Boolean(target);

  useEffect(() => {
    if (!isModalOpen) return;
    return subscribeGlobalOnlineMembers(() => {
      setOnlineVersion((v) => v + 1);
    });
  }, [isModalOpen]);

  useEffect(() => {
    if (!isModalOpen || !user?.id) {
      if (!user?.id) setMyFollowingList([]);
      return;
    }
    setMyFollowingList(getStoredUserSocialLists(user.id).following);
    const onFriendsUpdated = () => {
      setMyFollowingList(getStoredUserSocialLists(user.id).following);
    };
    window.addEventListener('oag-friends-updated', onFriendsUpdated);
    return () => window.removeEventListener('oag-friends-updated', onFriendsUpdated);
  }, [isModalOpen, user?.id]);

  const userCharCustomKey = user?.characterCustom
    ? `${user.characterCustom.gender}|${user.characterCustom.hairStyle}|${user.characterCustom.skinColor}|${user.characterCustom.eyeShape}|${serializeWardrobeVisualKey(user.characterCustom.wardrobe)}`
    : '';

  useEffect(() => {
    setSocialTab(null);
    setIsEditPosterOpen(false);
    if (!target) {
      setResolvedTarget(null);
      setIsHydratingProfile(false);
      return;
    }

    const computedInitialIsSelf =
      target.id === '__SELF__' ||
      Boolean(
        user &&
          (target.id === user.artistId ||
            target.id === user.id ||
            (target.userId && target.userId === user.id) ||
            target.name === user.nickname)
      );
    const initialIsSelf = Boolean(isSelfProp || target.isSelf || computedInitialIsSelf);

    if (initialIsSelf && user) {
      const syncedSelf: CharacterProfileTarget = {
        ...target,
        id: target.id !== '__SELF__' ? target.id : user.artistId || '__SELF__',
        userId: user.id,
        name: user.nickname || user.name || target.name,
        buildingName:
          user.buildingName ||
          target.buildingName ||
          `${user.nickname || user.name}의 ${user.isArtist ? '갤러리' : '큐브'}`,
        isUserRoom: !user.isArtist,
        isSelf: true,
        bio: user.bio !== undefined ? user.bio : (target.bio ?? ''),
        statement: user.statement !== undefined ? user.statement : (target.statement ?? '방문을 환영합니다!'),
        characterCustom: user.characterCustom || target.characterCustom || DEFAULT_CHAR_CUSTOM,
      };
      setResolvedTarget(syncedSelf);
      setEditRoomName(syncedSelf.buildingName || '');
      setEditBio(syncedSelf.bio || '');
      setEditStatement(syncedSelf.statement || '');
      setIsHydratingProfile(false);
      return;
    }

    // 로컬 캐시(artists / user rooms)에서 우선 일치하는 실제 정보 & 캐릭터 커스텀 보강
    let initialMerged: CharacterProfileTarget = target;
    try {
      const localPool = getStoredArtists();
      const localHit = localPool.find(
        (a) =>
          (target.id && a.id === target.id) ||
          (target.userId && a.userId && a.userId === target.userId) ||
          (target.name && (a.nickname === target.name || a.name === target.name))
      );
      if (localHit) {
        initialMerged = {
          ...target,
          id: localHit.id,
          userId: localHit.userId || target.userId,
          name: localHit.nickname || localHit.name || target.name,
          buildingName: localHit.buildingName || target.buildingName,
          isUserRoom: Boolean(localHit.isUserRoom),
          bio: localHit.bio ?? target.bio,
          statement: localHit.statement ?? target.statement,
          characterCustom: target.characterCustom || localHit.characterCustom,
        };
      }
    } catch {}

    setResolvedTarget(initialMerged);
    setEditRoomName(initialMerged.buildingName || '');
    setEditBio(initialMerged.bio || '');
    setEditStatement(initialMerged.statement || '');

    let cancelled = false;
    setIsHydratingProfile(!initialMerged.characterCustom);
    fetchPublicMemberProfileFromSupabase({
      id: initialMerged.id,
      userId: initialMerged.userId,
      name: initialMerged.name,
      isUserRoom: initialMerged.isUserRoom,
    })
      .then((dbProfile) => {
        if (cancelled || !dbProfile) return;
        setResolvedTarget((prev) => {
          const base = prev || initialMerged;
          return {
            ...base,
            id: dbProfile.id || base.id,
            userId: dbProfile.userId || base.userId,
            name: dbProfile.name || base.name,
            buildingName: dbProfile.buildingName || base.buildingName,
            isUserRoom: dbProfile.isUserRoom,
            bio: dbProfile.bio,
            statement: dbProfile.statement,
            characterCustom: dbProfile.characterCustom || base.characterCustom,
          };
        });
      })
      .finally(() => {
        if (!cancelled) setIsHydratingProfile(false);
      });

    const onArtistsUpdatedLive = () => {
      if (cancelled || initialIsSelf) return;
      try {
        const pool = getStoredArtists();
        const found = pool.find(
          (a) =>
            (target.id && a.id === target.id) ||
            (target.userId && a.userId === target.userId)
        );
        if (!found) return;
        setResolvedTarget((prev) => {
          const base = prev || initialMerged;
          return {
            ...base,
            id: found.id || base.id,
            userId: found.userId || base.userId,
            name: found.nickname || found.name || base.name,
            buildingName: found.buildingName ?? base.buildingName,
            bio: found.bio ?? base.bio,
            statement: found.statement ?? base.statement,
            characterCustom: found.characterCustom || base.characterCustom,
          };
        });
      } catch {}
    };
    window.addEventListener('oag-artists-updated', onArtistsUpdatedLive);

    return () => {
      cancelled = true;
      window.removeEventListener('oag-artists-updated', onArtistsUpdatedLive);
    };
  }, [target, isSelfProp, user?.id, user?.artistId, user?.nickname, user?.name, user?.isArtist, user?.buildingName, user?.bio, user?.statement, userCharCustomKey]);

  const displayTarget = resolvedTarget || target;
  const isSelf = Boolean(
    displayTarget &&
      (isSelfProp ||
        displayTarget.isSelf ||
        displayTarget.id === '__SELF__' ||
        (user &&
          (displayTarget.id === user.artistId ||
            displayTarget.id === user.id ||
            (displayTarget.userId && displayTarget.userId === user.id) ||
            displayTarget.name === user.nickname)))
  );

  const shouldRender3DPreview = Boolean(displayTarget && !(isHydratingProfile && !displayTarget.characterCustom));
  const previewCustomCfg = displayTarget
    ? isSelf
      ? user?.characterCustom || displayTarget.characterCustom || DEFAULT_CHAR_CUSTOM
      : displayTarget.characterCustom || getCharCustomForArtistId(displayTarget.id)
    : DEFAULT_CHAR_CUSTOM;
  const previewCustomKey = `${previewCustomCfg.gender}|${previewCustomCfg.hairStyle}|${previewCustomCfg.skinColor}|${previewCustomCfg.eyeShape}|${serializeWardrobeVisualKey(previewCustomCfg.wardrobe)}`;
  const previewMetaRef = useRef({ id: '', name: '', custom: DEFAULT_CHAR_CUSTOM });
  previewMetaRef.current = {
    id: displayTarget?.id || 'preview',
    name: displayTarget?.name || '',
    custom: previewCustomCfg,
  };

  const previewGlStateRef = useRef<{
    canvas: HTMLCanvasElement;
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    rig: ReturnType<typeof build3DCharacterRig> | null;
    animId: number;
    clock: THREE.Clock;
    lastFrameMs: number;
  } | null>(null);

  // Create/dispose WebGLRenderer only when modal opens/closes (never rebuild WebGL context on person switch!)
  useEffect(() => {
    if (!shouldRender3DPreview) {
      const st = previewGlStateRef.current;
      if (st) {
        if (st.animId) cancelAnimationFrame(st.animId);
        st.rig?.disposeSpeechTimer();
        disposeObject3D(st.scene);
        st.renderer.dispose();
        previewGlStateRef.current = null;
      }
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    let st = previewGlStateRef.current;
    if (!st || st.canvas !== canvas) {
      if (st) {
        if (st.animId) cancelAnimationFrame(st.animId);
        st.rig?.disposeSpeechTimer();
        disposeObject3D(st.scene);
        st.renderer.dispose();
        previewGlStateRef.current = null;
      }
      const prevColorMgmt = THREE.ColorManagement.enabled;
      try {
        THREE.ColorManagement.enabled = false;
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(116, 148, false);
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xfffaf3);
        scene.add(new THREE.AmbientLight(0xffffff, 0.75 * Math.PI));
        const dirLight = new THREE.DirectionalLight(0xfffdf8, 0.58 * Math.PI);
        dirLight.position.set(1.8, 3.2, 2.8);
        scene.add(dirLight);

        const camera = new THREE.PerspectiveCamera(28, 116 / 148, 0.1, 10);
        camera.position.set(0, 0.34, 1.44);
        camera.lookAt(0, 0.305, 0);

        st = {
          canvas,
          renderer,
          scene,
          camera,
          rig: null,
          animId: 0,
          clock: new THREE.Clock(),
          lastFrameMs: 0,
        };
        previewGlStateRef.current = st;

        const animate = (nowMs: number) => {
          const cur = previewGlStateRef.current;
          if (!cur) return;
          cur.animId = requestAnimationFrame(animate);
          if (document.hidden) return;
          // Cap profile preview to ~20fps so it never competes with background 60fps WorldMap/Cube WebGL
          if (nowMs - cur.lastFrameMs < 50) return;
          cur.lastFrameMs = nowMs;
          const t = cur.clock.getElapsedTime();
          if (cur.rig) {
            cur.rig.girlBodyRoot.position.y = Math.sin(t * 2.2) * 0.004;
            cur.rig.leftArmGroup.rotation.z = 0.11;
            cur.rig.rightArmGroup.rotation.z = -0.11;
          }
          cur.renderer.render(cur.scene, cur.camera);
        };
        st.animId = requestAnimationFrame(animate);
      } catch {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawCharacterIllustration(ctx, canvas.width, canvas.height, previewMetaRef.current.custom, {
            withBackdrop: true,
            walkPhase: 0,
          });
        }
      } finally {
        THREE.ColorManagement.enabled = prevColorMgmt;
      }
    }

    return () => {
      // Only dispose when shouldRender3DPreview flips to false or component unmounts
      const cur = previewGlStateRef.current;
      if (cur && (!canvasRef.current || cur.canvas !== canvasRef.current)) {
        if (cur.animId) cancelAnimationFrame(cur.animId);
        cur.rig?.disposeSpeechTimer();
        disposeObject3D(cur.scene);
        cur.renderer.dispose();
        previewGlStateRef.current = null;
      }
    };
  }, [shouldRender3DPreview]);

  // Swap only the lightweight 3D character rig when switching profiles (reuses warm WebGLRenderer!)
  useEffect(() => {
    if (!shouldRender3DPreview) return;
    const st = previewGlStateRef.current;
    if (!st) return;
    const { id: previewId, name: previewName, custom: customCfg } = previewMetaRef.current;
    if (st.rig) {
      st.rig.disposeSpeechTimer();
      st.scene.remove(st.rig.characterGroup);
      disposeObject3D(st.rig.characterGroup);
      st.rig = null;
    }
    const prevColorMgmt = THREE.ColorManagement.enabled;
    try {
      THREE.ColorManagement.enabled = false;
      const rig = build3DCharacterRig(
        {
          id: previewId,
          name: previewName,
          nickname: previewName,
          email: '',
          phone: '',
          coins: 0,
          characterCustom: customCfg,
          createdAt: '',
        },
        1.0
      );
      rig.tagMesh.visible = false;
      rig.characterGroup.rotation.y = -0.16;
      st.scene.add(rig.characterGroup);
      st.rig = rig;
      st.lastFrameMs = 0;
      st.renderer.render(st.scene, st.camera);
    } finally {
      THREE.ColorManagement.enabled = prevColorMgmt;
    }
  }, [shouldRender3DPreview, previewCustomKey]);

  useEffect(() => {
    return () => {
      const cur = previewGlStateRef.current;
      if (cur) {
        if (cur.animId) cancelAnimationFrame(cur.animId);
        cur.rig?.disposeSpeechTimer();
        disposeObject3D(cur.scene);
        cur.renderer.dispose();
        previewGlStateRef.current = null;
      }
    };
  }, []);

  const computedIsFollowing = Boolean(
    displayTarget &&
      !isSelf &&
      user &&
      (isTargetInFollowingList(myFollowingList, displayTarget) || Boolean(isFollowingProp))
  );
  const computedIsFollowingRef = useRef(computedIsFollowing);
  computedIsFollowingRef.current = computedIsFollowing;

  useEffect(() => {
    if (!displayTarget) {
      setSocialLists(DEFAULT_PROFILE_FRIENDS_DATA);
      return;
    }
    const buildFallbackLists = () => {
      if (isSelf) {
        return getStoredUserSocialLists(user?.id);
      }
      const followers: ProfileFriendEntry[] = [];
      if (user && computedIsFollowingRef.current) {
        followers.push({
          id: user.artistId || user.id,
          userId: user.id,
          name: user.nickname || user.name,
          buildingName:
            user.buildingName || `${user.nickname || user.name}의 ${user.isArtist ? '갤러리' : '큐브'}`,
          isUserRoom: !user.isArtist,
        });
      }
      return { followers, following: [] };
    };

    setSocialLists(buildFallbackLists());
    let cancelled = false;
    fetchSocialListsForMemberFromSupabase({
      userId: isSelf ? user?.id : displayTarget.userId,
      spaceId: isSelf ? user?.artistId : displayTarget.id,
    }).then((remote) => {
      if (cancelled || !remote) return;
      setSocialLists(remote);
    });

    let followRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    const onFriendsUpdated = () => {
      if (isSelf) {
        setSocialLists(getStoredUserSocialLists(user?.id));
      } else {
        if (followRefreshTimer) clearTimeout(followRefreshTimer);
        followRefreshTimer = setTimeout(() => {
          followRefreshTimer = null;
          if (cancelled) return;
          setSocialLists(buildFallbackLists());
          fetchSocialListsForMemberFromSupabase({
            userId: displayTarget.userId,
            spaceId: displayTarget.id,
          }).then((remote) => {
            if (!cancelled && remote) setSocialLists(remote);
          });
        }, 160);
      }
    };
    window.addEventListener('oag-friends-updated', onFriendsUpdated);
    window.addEventListener('oag-follows-updated', onFriendsUpdated);
    return () => {
      cancelled = true;
      if (followRefreshTimer) clearTimeout(followRefreshTimer);
      window.removeEventListener('oag-friends-updated', onFriendsUpdated);
      window.removeEventListener('oag-follows-updated', onFriendsUpdated);
    };
  }, [displayTarget?.id, displayTarget?.userId, isSelf, user?.id, user?.artistId]);

  if (!displayTarget) return null;

  const isRoom = Boolean(displayTarget.isUserRoom);
  const socialData = socialLists;

  const handleFollowButtonClick = async () => {
    if (!user || isSelf) return;
    playSfx('click');
    if (onToggleFollow) {
      onToggleFollow(displayTarget);
      return;
    }
    const res = await toggleFollowInSupabase(user, {
      id: displayTarget.id,
      userId: displayTarget.userId,
      name: displayTarget.name,
      buildingName: displayTarget.buildingName,
      isUserRoom: Boolean(displayTarget.isUserRoom),
    });
    setMyFollowingList(res.lists.following);
  };
  const activeSocialList =
    socialTab === 'followers'
      ? socialData.followers
      : socialTab === 'following'
      ? socialData.following
      : [];

  const handleMyPageClick = () => {
    if (onOpenMyPage) {
      onOpenMyPage();
    } else {
      onClose();
      window.dispatchEvent(new CustomEvent('oag-open-my-account-edit'));
    }
  };

  const handlePersonClick = (item: ProfileFriendEntry) => {
    const nextPerson: CharacterProfileTarget = {
      id: item.id,
      userId: item.userId,
      name: item.name,
      buildingName: item.buildingName,
      isUserRoom: item.isUserRoom,
      bio: item.isUserRoom
        ? '가을 햇살과 전시 감상을 좋아하는 일반 유저입니다.'
        : '나만의 3D 갤러리에서 작품을 선보이는 작가입니다.',
      statement: '방문을 환영합니다! 편하게 놀러 오세요.',
    };
    if (onSelectPerson) {
      onSelectPerson(nextPerson);
    } else {
      window.dispatchEvent(new CustomEvent('oag-open-char-profile', { detail: nextPerson }));
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 animate-fadeIn pointer-events-auto"
    >
      <div className="relative w-full max-w-md max-h-[90vh] bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#e3d2b9] flex flex-col overflow-hidden text-stone-900">
        <div className="px-6 py-4 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#4a3525]">
              {isSelf ? '내 프로필 창' : '프로필 소개'}
            </h3>
            <p className="text-[11px] text-[#8c735e]">기본 정보 및 큐브 소개</p>
          </div>
          <div className="flex items-center gap-1.5">
            {isSelf && (
              <button
                type="button"
                onClick={handleMyPageClick}
                className="px-2.5 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-[11px] font-bold shadow-2xs transition-all"
              >
                마이페이지
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6 space-y-3.5 text-xs overflow-y-auto">
          <div className="flex gap-4 items-center p-3.5 rounded-2xl bg-white border border-[#e3d2b9] shadow-2xs">
            <div className="flex flex-col items-center gap-1 flex-shrink-0">
              <div className="w-[116px] h-[148px] rounded-xl border border-[#d8c7b3] shadow-xs bg-[#fffaf3] overflow-hidden flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  width={348}
                  height={444}
                  className="w-[116px] h-[148px]"
                />
              </div>
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              {!isRoom && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    아티스트
                  </span>
                </div>
              )}
              <div>
                <div className="text-[10px] text-[#8c735e] font-semibold">닉네임</div>
                <div className="text-base font-bold text-[#4a3525] truncate">{displayTarget.name}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#8c735e] font-semibold">큐브 이름</div>
                <div className="text-xs font-bold text-stone-800 truncate">{displayTarget.buildingName}</div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-[#e3d2b9] space-y-1">
            <div className="text-[11px] font-bold text-[#7c4f24]">프로필</div>
            <p className="text-xs text-stone-700 leading-relaxed">
              {displayTarget.bio ||
                (isRoom
                  ? '등록된 프로필 소개가 없습니다.'
                  : '나만의 3D 코티지 갤러리에서 작품을 선보이는 작가입니다.')}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-[#e3d2b9] space-y-1">
            <div className="text-[11px] font-bold text-[#7c4f24]">인사말</div>
            <p className="text-xs text-stone-700 leading-relaxed">
              {displayTarget.statement || '방문을 환영합니다!'}
            </p>
          </div>

          {isSelf && onUpdateOwnPoster && (
            <div>
              {!isEditPosterOpen ? (
                <button
                  type="button"
                  onClick={() => setIsEditPosterOpen(true)}
                  className="w-full py-2 px-3 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525] font-bold text-xs transition-all"
                >
                  내 포스터(큐브 이름 · 프로필 · 인사말) 수정하기
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateOwnPoster({
                      buildingName: editRoomName.trim() || displayTarget.buildingName,
                      bio: editBio.trim(),
                      statement: editStatement.trim(),
                    });
                    setIsEditPosterOpen(false);
                  }}
                  className="p-3.5 rounded-2xl bg-[#f5efe6] border border-[#e3d2b9] space-y-2.5"
                >
                  <div>
                    <label className="block text-[10px] font-bold text-[#7c4f24] mb-1">
                      큐브 이름
                    </label>
                    <input
                      type="text"
                      value={editRoomName}
                      onChange={(e) => setEditRoomName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#dfd2be] text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#7c4f24] mb-1">프로필</label>
                    <textarea
                      rows={2}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#dfd2be] text-xs outline-none resize-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#7c4f24] mb-1">인사말</label>
                    <textarea
                      rows={2}
                      value={editStatement}
                      onChange={(e) => setEditStatement(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#dfd2be] text-xs outline-none resize-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditPosterOpen(false)}
                      className="flex-1 py-2 rounded-xl bg-white border border-[#dfd2be] text-[#5e4736] font-bold text-xs"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-2 rounded-xl bg-[#7c4f24] text-white font-bold text-xs"
                    >
                      저장 완료
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* 팔로워 / 팔로잉 탭 (+팔로우 탭 바로 윗칸) */}
          <div className="space-y-2 pt-0.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSocialTab((prev) => (prev === 'followers' ? null : 'followers'))}
                className={`py-2 px-3 rounded-xl border font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                  socialTab === 'followers'
                    ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24]'
                    : 'bg-white hover:bg-[#f5efe6] border-[#e3d2b9] text-[#4a3525]'
                }`}
              >
                <span>팔로워</span>
                <span className={socialTab === 'followers' ? 'text-amber-200' : 'text-[#7c4f24]'}>
                  {socialData.followers.length}명
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSocialTab((prev) => (prev === 'following' ? null : 'following'))}
                className={`py-2 px-3 rounded-xl border font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                  socialTab === 'following'
                    ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24]'
                    : 'bg-white hover:bg-[#f5efe6] border-[#e3d2b9] text-[#4a3525]'
                }`}
              >
                <span>팔로잉</span>
                <span className={socialTab === 'following' ? 'text-amber-200' : 'text-[#7c4f24]'}>
                  {socialData.following.length}명
                </span>
              </button>
            </div>

            {socialTab && (
              <div className="max-h-40 overflow-y-auto p-2.5 rounded-2xl bg-white border border-[#e3d2b9] space-y-1.5">
                {activeSocialList.length === 0 ? (
                  <div className="py-4 text-center text-stone-400 text-[11px]">
                    표시할 {socialTab === 'followers' ? '팔로워' : '팔로잉'} 목록이 없습니다.
                  </div>
                ) : (
                  activeSocialList.map((person) => (
                    <div
                      key={person.id}
                      className="px-3 py-2 rounded-xl bg-[#fcf9f3] border border-[#e3d2b9] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handlePersonClick(person)}
                        className="min-w-0 text-left group cursor-pointer flex-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#4a3525] group-hover:text-[#7c4f24] group-hover:underline truncate">
                            {person.name}
                          </span>
                          {!person.isUserRoom && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                              아티스트
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#8c735e] truncate">{person.buildingName}</div>
                      </button>
                      {isFriendOnline(person) && (
                        <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 text-[10px] font-bold flex-shrink-0">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block" />
                          <span>Live</span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 pt-1">
            {Boolean(user) && !isSelf && (
              <button
                type="button"
                onClick={handleFollowButtonClick}
                className={`w-full py-2.5 px-3 rounded-xl font-bold border transition-all text-xs cursor-pointer ${
                  computedIsFollowing
                    ? 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                    : 'bg-[#fef3c7] text-[#92400e] border-[#fde68a] hover:bg-amber-200'
                }`}
              >
                {computedIsFollowing ? '팔로잉 ✓' : '+ 팔로우 하기'}
              </button>
            )}
            {onVisitSpace && (
              <button
                type="button"
                onClick={() => onVisitSpace(displayTarget.id)}
                className="w-full py-2.5 px-3 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-bold shadow transition-all text-xs cursor-pointer"
              >
                {isSelf ? '내 큐브로 이동 ➔' : '큐브 방문하기 ➔'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
