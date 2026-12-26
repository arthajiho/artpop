'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  CharacterCustom,
  CharacterWardrobeCategory,
  CharacterWardrobeConfig,
  CharacterWardrobeItem,
} from '@/types';
import { useUser } from '@/context/UserContext';
import { DEFAULT_CHAR_CUSTOM } from '@/lib/defaultCharCustom';
import {
  getWardrobeItemById,
  normalizeCharacterWardrobe,
  serializeWardrobeVisualKey,
  WARDROBE_CATEGORIES,
  WARDROBE_ITEMS,
} from '@/lib/wardrobeShop';
import { build3DCharacterRig } from '@/components/worldmap/build3DCharacterRig';
import { disposeObject3D } from '@/lib/threeCleanup';

interface WardrobeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WardrobeModal: React.FC<WardrobeModalProps> = ({ isOpen, onClose }) => {
  const { user, updateProfile, playSfx } = useUser();
  const [viewMode, setViewMode] = useState<'shop' | 'owned'>('shop');
  const [activeCategory, setActiveCategory] = useState<CharacterWardrobeCategory>('hair');
  const [tryOnWardrobe, setTryOnWardrobe] = useState<Partial<CharacterWardrobeConfig> | null>(null);
  const [purchaseTarget, setPurchaseTarget] = useState<CharacterWardrobeItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const yawRef = useRef<number>(0.18);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);

  const baseCharCustom: CharacterCustom = useMemo(() => {
    const raw = user?.characterCustom || DEFAULT_CHAR_CUSTOM;
    return {
      gender: raw.gender === 'male' ? 'male' : 'female',
      hairStyle: raw.hairStyle || 'bob',
      skinColor: raw.skinColor || 'cream',
      eyeShape: raw.eyeShape || 'lucid',
      wardrobe: normalizeCharacterWardrobe(raw.wardrobe),
    };
  }, [user?.characterCustom]);

  const activeWardrobe: CharacterWardrobeConfig = useMemo(
    () => normalizeCharacterWardrobe(baseCharCustom.wardrobe),
    [baseCharCustom.wardrobe]
  );

  const previewWardrobe: CharacterWardrobeConfig = useMemo(() => {
    if (!tryOnWardrobe) return activeWardrobe;
    return {
      ...activeWardrobe,
      ...tryOnWardrobe,
      ownedItems: activeWardrobe.ownedItems,
    };
  }, [activeWardrobe, tryOnWardrobe]);

  const previewCharCustom: CharacterCustom = useMemo(
    () => ({
      ...baseCharCustom,
      wardrobe: previewWardrobe,
    }),
    [baseCharCustom, previewWardrobe]
  );

  const previewRigKey = useMemo(
    () =>
      `${previewCharCustom.gender}|${previewCharCustom.hairStyle}|${previewCharCustom.skinColor}|${previewCharCustom.eyeShape}|${serializeWardrobeVisualKey(previewCharCustom.wardrobe)}`,
    [previewCharCustom]
  );

  const previewMetaRef = useRef({ custom: previewCharCustom, nickname: user?.nickname || '회원' });
  previewMetaRef.current = {
    custom: previewCharCustom,
    nickname: user?.nickname || '회원',
  };

  useEffect(() => {
    if (!isOpen) {
      setTryOnWardrobe(null);
      setPurchaseTarget(null);
      setNotice(null);
      setErrorNotice(null);
    }
  }, [isOpen]);

  // Dedicated lightweight 3D preview canvas for live try-on
  const glStateRef = useRef<{
    canvas: HTMLCanvasElement;
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    rig: ReturnType<typeof build3DCharacterRig> | null;
    rafId: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cleanupGl = () => {
      const cur = glStateRef.current;
      if (!cur) return;
      glStateRef.current = null;
      if (cur.rafId) cancelAnimationFrame(cur.rafId);
      if (cur.rig) {
        cur.rig.disposeSpeechTimer();
        cur.scene.remove(cur.rig.characterGroup);
        disposeObject3D(cur.rig.characterGroup);
      }
      disposeObject3D(cur.scene);
      cur.renderer.dispose();
    };

    if (glStateRef.current && glStateRef.current.canvas !== canvas) {
      cleanupGl();
    }

    if (!glStateRef.current) {
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(canvas.clientWidth || 210, canvas.clientHeight || 268, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 210 / 268, 0.1, 20);
      camera.position.set(0, 0.44, 1.88);
      camera.lookAt(0, 0.32, 0);

      const hemi = new THREE.HemisphereLight(0xfff9f0, 0xd8c3a5, 1.35);
      scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xfff6e5, 1.15);
      dir.position.set(1.5, 2.6, 2.2);
      scene.add(dir);
      const fill = new THREE.DirectionalLight(0xe0ecff, 0.45);
      fill.position.set(-1.6, 1.2, -1.0);
      scene.add(fill);

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.31, 0.036, 28),
        new THREE.MeshStandardMaterial({ color: 0xf1e7d8, roughness: 0.72 })
      );
      pedestal.position.y = -0.02;
      scene.add(pedestal);

      const state = {
        canvas,
        renderer,
        scene,
        camera,
        rig: null as ReturnType<typeof build3DCharacterRig> | null,
        rafId: 0,
      };
      glStateRef.current = state;

      let t = 0;
      let lastFrameTs = 0;
      const animate = (nowTs: number) => {
        if (!glStateRef.current || glStateRef.current !== state) return;
        state.rafId = requestAnimationFrame(animate);
        if (document.hidden) {
          lastFrameTs = nowTs;
          return;
        }
        // Throttle idle preview turntable to ~30fps (60fps while dragging) so GPU load stays minimal over live 3D scene
        const minStepMs = isDraggingRef.current ? 16 : 33;
        if (lastFrameTs > 0 && nowTs - lastFrameTs < minStepMs) return;
        const dt = lastFrameTs > 0 ? Math.min(0.08, (nowTs - lastFrameTs) / 1000) : 0.033;
        lastFrameTs = nowTs;
        t += dt;
        if (state.rig) {
          if (!isDraggingRef.current) {
            yawRef.current += dt * 0.25;
          }
          state.rig.characterGroup.rotation.y = yawRef.current;
          state.rig.girlBodyRoot.position.y = Math.sin(t * 2.1) * 0.005;
        }
        renderer.render(scene, camera);
      };
      state.rafId = requestAnimationFrame(animate);
    }

    const st = glStateRef.current;
    if (st) {
      if (st.rig) {
        st.rig.disposeSpeechTimer();
        st.scene.remove(st.rig.characterGroup);
        disposeObject3D(st.rig.characterGroup);
        st.rig = null;
      }
      // Guard global ColorManagement=true so opening Wardrobe from Plaza/Cafe builds sRGB avatar textures accurately
      const prevColorMgmt = THREE.ColorManagement.enabled;
      THREE.ColorManagement.enabled = true;
      let nextRig: ReturnType<typeof build3DCharacterRig>;
      try {
        nextRig = build3DCharacterRig(
          {
            id: user?.id || 'wardrobe_preview',
            name: previewMetaRef.current.nickname,
            nickname: previewMetaRef.current.nickname,
            email: '',
            phone: '',
            coins: 0,
            createdAt: '',
            characterCustom: previewMetaRef.current.custom,
          },
          1.05
        );
      } finally {
        THREE.ColorManagement.enabled = prevColorMgmt;
      }
      nextRig.tagMesh.visible = false;
      nextRig.charSpeechBubbleMesh.visible = false;
      nextRig.characterGroup.rotation.y = yawRef.current;
      st.scene.add(nextRig.characterGroup);
      st.rig = nextRig;
    }
  }, [isOpen, previewRigKey, user?.id]);

  useEffect(() => {
    if (isOpen) return;
    const cur = glStateRef.current;
    if (!cur) return;
    glStateRef.current = null;
    if (cur.rafId) cancelAnimationFrame(cur.rafId);
    if (cur.rig) {
      cur.rig.disposeSpeechTimer();
      cur.scene.remove(cur.rig.characterGroup);
      disposeObject3D(cur.rig.characterGroup);
    }
    disposeObject3D(cur.scene);
    cur.renderer.dispose();
    try {
      cur.renderer.forceContextLoss();
    } catch {}
  }, [isOpen]);

  useEffect(() => {
    return () => {
      const cur = glStateRef.current;
      if (!cur) return;
      glStateRef.current = null;
      if (cur.rafId) cancelAnimationFrame(cur.rafId);
      if (cur.rig) {
        cur.rig.disposeSpeechTimer();
        cur.scene.remove(cur.rig.characterGroup);
        disposeObject3D(cur.rig.characterGroup);
      }
      disposeObject3D(cur.scene);
      cur.renderer.dispose();
      try {
        cur.renderer.forceContextLoss();
      } catch {}
    };
  }, []);

  if (!isOpen || !user) return null;

  const persistWardrobe = async (nextWardrobe: CharacterWardrobeConfig, msg: string, costToDeduct = 0) => {
    setErrorNotice(null);
    const currentCoins = user.coins ?? 0;
    if (costToDeduct > 0 && currentCoins < costToDeduct) {
      setErrorNotice(
        `포인트가 부족합니다. (보유 ${currentCoins.toLocaleString()} P / 필요 ${costToDeduct.toLocaleString()} P)`
      );
      return;
    }
    const normalized = normalizeCharacterWardrobe(nextWardrobe);
    const nextCharCustom: CharacterCustom = {
      ...baseCharCustom,
      wardrobe: normalized,
    };
    const nextCoins = costToDeduct > 0 ? currentCoins - costToDeduct : currentCoins;
    const res = await updateProfile(
      {
        ...(costToDeduct > 0 ? { coins: nextCoins } : {}),
        characterCustom: nextCharCustom,
      },
      { requireRemoteSuccess: costToDeduct > 0 }
    );
    if (res && !res.ok) {
      setErrorNotice(res.error || '저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    setTryOnWardrobe(null);
    setPurchaseTarget(null);
    setNotice(msg);
    playSfx(costToDeduct > 0 ? 'gift' : 'click');
  };

  const handleEquipOrUnequip = (item: CharacterWardrobeItem) => {
    const isEquipped = activeWardrobe[item.category] === item.id;
    const next: CharacterWardrobeConfig = {
      ...activeWardrobe,
      [item.category]: isEquipped ? undefined : item.id,
    };
    persistWardrobe(
      next,
      isEquipped
        ? `'${item.name}' 착용을 해제했습니다.`
        : `'${item.name}'을(를) 캐릭터에 착용했습니다!`
    );
  };

  const handleUnequipSlot = (cat: CharacterWardrobeCategory) => {
    const curId = activeWardrobe[cat];
    if (!curId) return;
    const item = getWardrobeItemById(curId);
    const next: CharacterWardrobeConfig = {
      ...activeWardrobe,
      [cat]: undefined,
    };
    persistWardrobe(next, `'${item?.name || '아이템'}' 착용을 해제했습니다.`);
  };

  const handleConfirmPurchase = () => {
    if (!purchaseTarget) return;
    const item = purchaseTarget;
    const nextOwned = Array.from(new Set([...activeWardrobe.ownedItems, item.id]));
    const next: CharacterWardrobeConfig = {
      ...activeWardrobe,
      [item.category]: item.id,
      ownedItems: nextOwned,
    };
    persistWardrobe(
      next,
      `'${item.name}'을(를) 구매하여 바로 착용했습니다! (-${item.cost.toLocaleString()} P)`,
      item.cost
    );
  };

  const handleTryOnItem = (item: CharacterWardrobeItem) => {
    playSfx('click');
    setErrorNotice(null);
    setTryOnWardrobe((prev) => ({
      ...(prev || {}),
      [item.category]: item.id,
    }));
  };

  const ownedSet = new Set(activeWardrobe.ownedItems);
  const visibleItems = WARDROBE_ITEMS.filter((it) => {
    if (it.category !== activeCategory) return false;
    if (viewMode === 'owned') return ownedSet.has(it.id);
    return true;
  });
  const activeCatMeta = WARDROBE_CATEGORIES.find((c) => c.id === activeCategory) || WARDROBE_CATEGORIES[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#dfd2be] flex flex-col overflow-hidden text-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between gap-3 flex-shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#4a3525]">내 옷장</h2>
            <p className="text-[11px] text-[#8c735e]">
              캐릭터 아이템을 미리 입어보고 포인트로 구매해 바로 착용할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#fef3c7] border border-[#fde68a] text-[#78350f] text-xs font-bold">
              <span>✨</span>
              <span>{(user.coins ?? 0).toLocaleString()} P</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-black/5 text-sm"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5">
          {/* Left: Live 3D Character Preview & Equipped Slots */}
          <div className="flex flex-col items-center gap-3">
            <div
              onMouseDown={(e) => {
                isDraggingRef.current = true;
                dragStartXRef.current = e.clientX;
              }}
              onMouseMove={(e) => {
                if (!isDraggingRef.current) return;
                const dx = e.clientX - dragStartXRef.current;
                dragStartXRef.current = e.clientX;
                yawRef.current += dx * 0.015;
              }}
              onMouseUp={() => {
                isDraggingRef.current = false;
              }}
              onMouseLeave={() => {
                isDraggingRef.current = false;
              }}
              onTouchStart={(e) => {
                if (!e.touches[0]) return;
                isDraggingRef.current = true;
                dragStartXRef.current = e.touches[0].clientX;
              }}
              onTouchMove={(e) => {
                if (!isDraggingRef.current || !e.touches[0]) return;
                const dx = e.touches[0].clientX - dragStartXRef.current;
                dragStartXRef.current = e.touches[0].clientX;
                yawRef.current += dx * 0.018;
              }}
              onTouchEnd={() => {
                isDraggingRef.current = false;
              }}
              className="relative w-[210px] h-[268px] rounded-2xl border border-[#dfd2be] bg-gradient-to-b from-[#fffdf9] to-[#f4eadb] shadow-inner overflow-hidden cursor-grab active:cursor-grabbing select-none"
            >
              <canvas ref={canvasRef} width={420} height={536} className="w-full h-full block" />
              <div className="absolute bottom-2 inset-x-0 text-center pointer-events-none">
                <span className="px-2 py-0.5 rounded-full bg-black/45 text-white text-[9.5px] font-medium">
                  드래그하여 360° 회전
                </span>
              </div>
              {tryOnWardrobe && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playSfx('click');
                    setTryOnWardrobe(null);
                  }}
                  className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold shadow"
                >
                  미리보기 해제
                </button>
              )}
            </div>

            {/* Currently Equipped Slots */}
            <div className="w-full p-3 rounded-2xl bg-white border border-[#e3d2b9] space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between font-bold text-[#4a3525] pb-1 border-b border-[#efe6d8]">
                <span>현재 착용 중</span>
                <span className="text-[10px] text-[#8c735e] font-semibold">
                  보유 {activeWardrobe.ownedItems.length}종
                </span>
              </div>
              {WARDROBE_CATEGORIES.map((cat) => {
                const eqId = activeWardrobe[cat.id];
                const eqItem = getWardrobeItemById(eqId);
                return (
                  <div key={cat.id} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="text-[#8c735e] font-semibold flex-shrink-0">{cat.label}</span>
                    {eqItem ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-[#4a3525] truncate">{eqItem.name}</span>
                        <button
                          type="button"
                          onClick={() => handleUnequipSlot(cat.id)}
                          className="px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-[9.5px] font-bold flex-shrink-0"
                        >
                          해제
                        </button>
                      </div>
                    ) : (
                      <span className="text-stone-400">미착용</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Shop / Owned Wardrobe Grid */}
          <div className="space-y-3.5 min-w-0">
            {/* Shop vs Owned Switcher */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-[#efe6d8] p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setViewMode('shop');
                  }}
                  className={`px-3.5 py-1.5 rounded-lg transition-all ${
                    viewMode === 'shop'
                      ? 'bg-white text-[#4a3525] shadow-xs'
                      : 'text-[#7b624d] hover:text-[#4a3525]'
                  }`}
                >
                  캐릭터 샵 ({WARDROBE_ITEMS.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setViewMode('owned');
                  }}
                  className={`px-3.5 py-1.5 rounded-lg transition-all ${
                    viewMode === 'owned'
                      ? 'bg-white text-[#4a3525] shadow-xs'
                      : 'text-[#7b624d] hover:text-[#4a3525]'
                  }`}
                >
                  보유 아이템 ({activeWardrobe.ownedItems.length})
                </button>
              </div>
              <span className="text-[10.5px] text-[#8c735e]">
                구매한 아이템은 영구 보유되며 언제든 착용·해제할 수 있습니다.
              </span>
            </div>

            {notice && (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                {notice}
              </div>
            )}
            {errorNotice && (
              <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {errorNotice}
              </div>
            )}

            {/* 7 Category Tabs (헤어, 얼굴, 상의, 하의, 신발, 악세서리, 장비) */}
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {WARDROBE_CATEGORIES.map((cat) => {
                const isAct = activeCategory === cat.id;
                const hasEq = Boolean(activeWardrobe[cat.id]);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setActiveCategory(cat.id);
                    }}
                    className={`py-2 px-1 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                      isAct
                        ? 'bg-[#7c4f24] text-[#fff9e6] border-[#7c4f24] shadow-xs'
                        : 'bg-white text-[#5c4330] border-[#e3d2b9] hover:border-[#b08968]'
                    }`}
                  >
                    <span className="text-[11px] font-bold">{cat.label}</span>
                    {hasEq && (
                      <span
                        className={`text-[9px] px-1.5 rounded-full font-bold ${
                          isAct ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        착용중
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
              <span className="text-[10px] text-[#8c735e]">{visibleItems.length}종</span>
            </div>

            {/* Item Cards Grid */}
            {visibleItems.length === 0 ? (
              <div className="py-10 px-4 rounded-2xl bg-white border border-dashed border-[#dfd2be] text-center space-y-2">
                <p className="text-xs font-semibold text-[#6b5038]">
                  이 카테고리에 보유 중인 아이템이 없습니다.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setViewMode('shop');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-bold"
                >
                  캐릭터 샵에서 구경하기
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {visibleItems.map((item) => {
                  const owned = ownedSet.has(item.id);
                  const equipped = activeWardrobe[item.category] === item.id;
                  const isTrying = Boolean(tryOnWardrobe && tryOnWardrobe[item.category] === item.id);
                  const canAfford = (user.coins ?? 0) >= item.cost;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-3 flex flex-col justify-between gap-2.5 bg-white transition-all ${
                        isTrying
                          ? 'border-amber-500 ring-2 ring-amber-400/30 shadow-sm'
                          : equipped
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm'
                          : 'border-[#e3d2b9] hover:border-[#b08968]'
                      }`}
                    >
                      <div>
                        <div
                          className="relative h-14 rounded-xl border border-black/10 mb-2 flex items-center justify-center overflow-hidden shadow-inner"
                          style={{ background: item.swatch }}
                        >
                          <span
                            className="w-7 h-7 rounded-full border-2 border-white/90 shadow-sm"
                            style={{ backgroundColor: item.accentColor }}
                          />
                          {isTrying ? (
                            <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[9.5px] font-bold shadow">
                              미리보기
                            </span>
                          ) : equipped ? (
                            <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9.5px] font-bold shadow">
                              착용 중 ✓
                            </span>
                          ) : owned ? (
                            <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-stone-800/80 text-white text-[9.5px] font-semibold">
                              보유 중
                            </span>
                          ) : (
                            <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[9.5px] font-bold shadow">
                              {item.cost.toLocaleString()} P
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-[#3f2c1e] text-xs leading-snug">{item.name}</h4>
                        <p className="text-[10.5px] text-[#846d59] mt-0.5 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!equipped && (
                          <button
                            type="button"
                            onClick={() => handleTryOnItem(item)}
                            className="px-2 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[10.5px] font-bold flex-shrink-0"
                          >
                            입어보기
                          </button>
                        )}
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => handleEquipOrUnequip(item)}
                            className={`flex-1 py-1.5 px-2 rounded-xl text-[10.5px] font-bold transition-all active:scale-95 ${
                              equipped
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#4a3525]'
                            }`}
                          >
                            {equipped ? '착용 해제' : '착용하기'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setErrorNotice(null);
                              setPurchaseTarget(item);
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-xl text-[10.5px] font-bold transition-all active:scale-95 ${
                              canAfford
                                ? 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] shadow-xs'
                                : 'bg-stone-200 text-stone-500 hover:bg-stone-300'
                            }`}
                          >
                            구매 ({item.cost.toLocaleString()}P)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Purchase Confirmation Dialog */}
        {purchaseTarget && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-black/55 animate-fadeIn"
            onClick={() => setPurchaseTarget(null)}
          >
            <div
              className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl border border-[#dfd2be] space-y-4 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#4a3525]">캐릭터 아이템 구매</h3>
                <p className="text-[#6b5038]">
                  <strong>{purchaseTarget.name}</strong> 아이템을{' '}
                  <strong className="text-[#7c4f24]">{purchaseTarget.cost.toLocaleString()} P</strong>로
                  구매하고 바로 착용하시겠습니까?
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-[#faf6f0] border border-[#e8ded1] flex items-center justify-between">
                <span className="text-[#7b624d]">보유 포인트</span>
                <span className="font-bold text-[#4a3525]">
                  {(user.coins ?? 0).toLocaleString()} P →{' '}
                  {Math.max(0, (user.coins ?? 0) - purchaseTarget.cost).toLocaleString()} P
                </span>
              </div>
              {(user.coins ?? 0) < purchaseTarget.cost && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold text-[11px]">
                  포인트가 부족합니다. 상단 +충전 버튼으로 포인트를 충전한 뒤 구매해 주세요.
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPurchaseTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={(user.coins ?? 0) < purchaseTarget.cost}
                  onClick={handleConfirmPurchase}
                  className="flex-1 py-2.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] font-bold disabled:opacity-50"
                >
                  구매 및 착용
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
