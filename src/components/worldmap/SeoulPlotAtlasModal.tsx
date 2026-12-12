'use client';

import React, { useMemo, useState } from 'react';
import { Artist } from '@/types';
import {
  SEOUL_MINIMAP_SVG,
  SEOUL_WORLD_BOUNDS,
  SEOUL_ZONE_META,
  SeoulPlotEntry,
  SeoulZoneId,
  normalizeSeoulPlotCode,
} from '@/lib/seoulCollision';

interface SeoulPlotAtlasModalProps {
  isOpen: boolean;
  onClose: () => void;
  plots: SeoulPlotEntry[];
  plotArtistMap: Map<string, Artist>;
  playerPos: { x: number; z: number };
  onTeleportToPlot: (plot: SeoulPlotEntry) => void;
  onEnterGallery: (artist: Artist) => void;
}

const ZONE_IDS: SeoulZoneId[] = ['A', 'B', 'C', 'D', 'E'];

const TYPE_LABELS: Record<SeoulPlotEntry['type'], string> = {
  gallery: '개인 갤러리',
  shop: '상가',
  landmark_palace: '랜드마크 (문화관)',
  landmark_namsan: '랜드마크 (남산타워)',
  landmark_tower: '랜드마크 (전망타워)',
  central_gallery: '공동 갤러리',
};

function toSvgCoords(x: number, z: number): [number, number] {
  const { minX, maxX, minZ, maxZ } = SEOUL_WORLD_BOUNDS;
  return [
    ((x - minX) / (maxX - minX)) * 100,
    ((z - minZ) / (maxZ - minZ)) * 72,
  ];
}

export const SeoulPlotAtlasModal: React.FC<SeoulPlotAtlasModalProps> = ({
  isOpen,
  onClose,
  plots,
  plotArtistMap,
  playerPos,
  onTeleportToPlot,
  onEnterGallery,
}) => {
  const [activeZone, setActiveZone] = useState<'ALL' | SeoulZoneId>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const plotsByCode = useMemo(() => {
    const m = new Map<string, SeoulPlotEntry>();
    for (let i = 0; i < plots.length; i++) m.set(plots[i].code, plots[i]);
    return m;
  }, [plots]);

  const matchedCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const normCode = normalizeSeoulPlotCode(q);
    const set = new Set<string>();
    for (let i = 0; i < plots.length; i++) {
      const p = plots[i];
      const art = plotArtistMap.get(p.code);
      if (
        p.code.toLowerCase().includes(q) ||
        (normCode && p.code === normCode) ||
        p.uid.toLowerCase().includes(q) ||
        (art &&
          ((art.nickname || '').toLowerCase().includes(q) ||
            (art.name || '').toLowerCase().includes(q) ||
            (art.buildingName || '').toLowerCase().includes(q)))
      ) {
        set.add(p.code);
      }
    }
    return set;
  }, [searchQuery, plots, plotArtistMap]);

  if (!isOpen) return null;

  const selectedPlot = selectedCode ? plotsByCode.get(selectedCode) || null : null;
  const selectedArtist = selectedPlot ? plotArtistMap.get(selectedPlot.code) || null : null;

  const viewBox = activeZone === 'ALL' ? '0 0 100 72' : SEOUL_ZONE_META[activeZone].zoomViewBox;
  const showCodeLabels = activeZone !== 'ALL' || Boolean(matchedCodes && matchedCodes.size <= 30);
  const [playerSx, playerSy] = toSvgCoords(playerPos.x, playerPos.z);

  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch {}
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((cur) => (cur === code ? null : cur)), 1600);
  };

  const handleSearchJump = (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeSeoulPlotCode(searchQuery);
    if (norm && plotsByCode.has(norm)) {
      const found = plotsByCode.get(norm)!;
      setActiveZone(found.zone);
      setSelectedCode(found.code);
      return;
    }
    if (matchedCodes && matchedCodes.size > 0) {
      const firstCode = Array.from(matchedCodes)[0];
      const found = plotsByCode.get(firstCode);
      if (found) {
        setActiveZone(found.zone);
        setSelectedCode(found.code);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/60 flex items-center justify-center p-2.5 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        className="bg-[#fcfaf5] border-2 border-[#c9b393] rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#f7f1e5] border-b border-[#e5d8c3] flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#3c2a17] tracking-tight">
              ARTPOP / SEOUL 구역 · 부지 주소 지도 (520개)
            </h2>
            <p className="text-[11px] sm:text-xs text-[#735a3c]">
              부지를 클릭해 코드 번호(예: A-001)를 복사하거나 바로 이동할 수 있습니다. (Supabase artists.plot_code 연동)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white hover:bg-stone-100 border border-[#dcccb3] text-stone-700 font-bold flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {/* Zone Tabs & Search */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-[#ece3d5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveZone('ALL')}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors ${
                activeZone === 'ALL'
                  ? 'bg-[#4a3520] text-white border-[#4a3520]'
                  : 'bg-[#f8f5ef] text-stone-700 border-[#e2d6c3] hover:bg-[#efe6d7]'
              }`}
            >
              전체 (520)
            </button>
            {ZONE_IDS.map((zid) => {
              const meta = SEOUL_ZONE_META[zid];
              const active = activeZone === zid;
              return (
                <button
                  key={zid}
                  type="button"
                  onClick={() => setActiveZone(zid)}
                  style={
                    active
                      ? { backgroundColor: meta.fill, borderColor: meta.stroke, color: '#2b1e10' }
                      : undefined
                  }
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                    active ? 'shadow-xs' : 'bg-white text-stone-700 border-[#e2d6c3] hover:bg-stone-50'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm inline-block border border-black/20"
                    style={{ backgroundColor: meta.fill }}
                  />
                  <span>{meta.shortLabel}</span>
                  <span className="opacity-70 text-[10px]">({meta.count})</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSearchJump} className="flex items-center gap-1.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="코드(A-001) 또는 작가 검색..."
              className="w-44 sm:w-52 px-3 py-1.5 rounded-xl bg-[#f8f5ef] border border-[#ddd0bc] text-xs text-stone-800 placeholder-stone-400 outline-none focus:border-amber-600"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white text-xs font-bold"
            >
              찾기
            </button>
          </form>
        </div>

        {/* Interactive SVG Map Canvas */}
        <div className="relative flex-1 min-h-[300px] sm:min-h-[420px] bg-[#f7f3eb] overflow-hidden flex items-center justify-center p-2 sm:p-4">
          <svg
            viewBox={viewBox}
            className="w-full h-full max-h-[58vh] rounded-2xl bg-[#f4efe6] border border-[#dfd2be] shadow-inner"
          >
            <defs>
              <clipPath id="seoulAtlasWorldClip">
                <path d={SEOUL_MINIMAP_SVG.worldD} />
              </clipPath>
            </defs>

            {/* Clipped 5 Color-Coded Alphabet Districts (A~E) */}
            <g clipPath="url(#seoulAtlasWorldClip)">
              {ZONE_IDS.map((zid) => {
                const meta = SEOUL_ZONE_META[zid];
                const dimmed = activeZone !== 'ALL' && activeZone !== zid;
                return (
                  <path
                    key={zid}
                    d={meta.svgD}
                    fill={meta.fill}
                    opacity={dimmed ? 0.25 : 0.92}
                  />
                );
              })}
            </g>

            {/* Seoul Outer Silhouette Stroke */}
            <path
              d={SEOUL_MINIMAP_SVG.worldD}
              fill="none"
              stroke="#46311d"
              strokeWidth={activeZone === 'ALL' ? 0.6 : 0.35}
            />

            {/* Han River */}
            <path
              d={SEOUL_MINIMAP_SVG.waterD}
              fill="#2e95d8"
              stroke="#4a3826"
              strokeWidth={activeZone === 'ALL' ? 0.28 : 0.18}
            />

            {/* 8 Arched Bridges */}
            {SEOUL_MINIMAP_SVG.bridges.map((br) => (
              <line
                key={br.id}
                x1={br.x1}
                y1={br.y1}
                x2={br.x2}
                y2={br.y2}
                stroke="#f4dec0"
                strokeWidth={activeZone === 'ALL' ? 1.15 : 0.85}
                strokeLinecap="round"
              />
            ))}

            {/* Central Plaza Fountain Ring */}
            <circle
              cx={SEOUL_MINIMAP_SVG.plaza[0]}
              cy={SEOUL_MINIMAP_SVG.plaza[1]}
              r="2.9"
              fill="#97cf5c"
              stroke="#efe1cb"
              strokeWidth="0.9"
            />
            <circle
              cx={SEOUL_MINIMAP_SVG.plaza[0]}
              cy={SEOUL_MINIMAP_SVG.plaza[1]}
              r="0.9"
              fill="#3898d4"
            />

            {/* District Labels (in Full View) */}
            {activeZone === 'ALL' &&
              ZONE_IDS.map((zid) => {
                const meta = SEOUL_ZONE_META[zid];
                return (
                  <g
                    key={`lbl-${zid}`}
                    transform={`translate(${meta.labelPos[0]}, ${meta.labelPos[1]})`}
                    className="cursor-pointer"
                    onClick={() => setActiveZone(zid)}
                  >
                    <rect
                      x="-6.6"
                      y="-2.4"
                      width="13.2"
                      height="4.8"
                      rx="1.2"
                      fill="rgba(255,255,255,0.92)"
                      stroke={meta.stroke}
                      strokeWidth="0.25"
                    />
                    <text
                      x="0"
                      y="0.55"
                      textAnchor="middle"
                      fontSize="1.9"
                      fontWeight="800"
                      fill="#2b1e10"
                    >
                      {meta.shortLabel}
                    </text>
                  </g>
                );
              })}

            {/* All 520 Plots with Exact V3 Coordinates, Rotations & Code Labels */}
            {plots.map((p) => {
              const [sx, sy] = toSvgCoords(p.x, p.z);
              const artist = plotArtistMap.get(p.code);
              const isSelected = selectedCode === p.code;
              const isInZone = activeZone === 'ALL' || activeZone === p.zone;
              const isMatched = !matchedCodes || matchedCodes.has(p.code);
              const rw = (p.w / (SEOUL_WORLD_BOUNDS.maxX - SEOUL_WORLD_BOUNDS.minX)) * 100;
              const rh = (p.d / (SEOUL_WORLD_BOUNDS.maxZ - SEOUL_WORLD_BOUNDS.minZ)) * 72;
              const rotDeg = -p.yawDeg;

              let fill = '#ffffff';
              let stroke = '#475569';
              if (artist && !artist.isCafe && !artist.isPlaza) {
                fill = '#fb923c';
                stroke = '#9a3412';
              } else if (p.type === 'shop') {
                fill = '#ea9386';
                stroke = '#7c2d12';
              } else if (p.type === 'central_gallery') {
                fill = '#f2c95d';
                stroke = '#854d0e';
              } else if (p.type.startsWith('landmark')) {
                fill = '#72a4df';
                stroke = '#1e40af';
              }
              if (isSelected) {
                stroke = '#e11d48';
              }
              const plotOpacity = !isInZone ? 0.28 : (isMatched ? 1 : 0.22);

              return (
                <g
                  key={p.code}
                  transform={`translate(${sx.toFixed(2)}, ${sy.toFixed(2)}) rotate(${rotDeg.toFixed(1)})`}
                  opacity={plotOpacity}
                  className="cursor-pointer"
                  onClick={() => setSelectedCode(p.code)}
                >
                  <rect
                    x={-rw * 0.5}
                    y={-rh * 0.5}
                    width={rw}
                    height={rh}
                    rx={0.12}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? 0.34 : 0.14}
                  />
                  {showCodeLabels && isInZone && (
                    <text
                      x="0"
                      y={p.w >= 1.8 ? 0.38 : 0.22}
                      textAnchor="middle"
                      fontSize={p.w >= 1.8 ? 0.85 : 0.44}
                      fontWeight="800"
                      fill="#1c1917"
                      style={{ pointerEvents: 'none' }}
                    >
                      {p.code}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Current Player Location Marker */}
            <g transform={`translate(${playerSx.toFixed(2)}, ${playerSy.toFixed(2)})`}>
              <circle r={activeZone === 'ALL' ? 1.35 : 0.8} fill="#e11d48" stroke="#ffffff" strokeWidth="0.3" />
            </g>
          </svg>
        </div>

        {/* Bottom Legend + Selected Plot Action Bar */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-[#e5d8c3] flex flex-wrap items-center justify-between gap-3">
          {selectedPlot ? (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5">
                <span
                  className="px-2.5 py-1 rounded-xl text-xs font-extrabold border"
                  style={{
                    backgroundColor: SEOUL_ZONE_META[selectedPlot.zone].badgeBg,
                    color: SEOUL_ZONE_META[selectedPlot.zone].badgeText,
                    borderColor: SEOUL_ZONE_META[selectedPlot.zone].fill,
                  }}
                >
                  {selectedPlot.code}
                </span>
                <div className="text-xs">
                  <div className="font-bold text-stone-800">
                    {SEOUL_ZONE_META[selectedPlot.zone].label} · {TYPE_LABELS[selectedPlot.type]}
                  </div>
                  <div className="text-[11px] text-stone-500">
                    {selectedArtist
                      ? `입점: ${selectedArtist.nickname || selectedArtist.name} (${selectedArtist.buildingName})`
                      : `빈 부지 · hide_from_world_map = true 및 plot_code = '${selectedPlot.code}' 설정 시 배치`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyCode(selectedPlot.code)}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold border border-stone-300"
                >
                  {copiedCode === selectedPlot.code ? '✓ 복사됨!' : `코드 복사 (${selectedPlot.code})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onTeleportToPlot(selectedPlot);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  이 위치로 이동
                </button>
                {selectedArtist && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEnterGallery(selectedArtist);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#4a3520] hover:bg-[#352515] text-white text-xs font-bold"
                  >
                    입장 ➔
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full text-[11px] text-stone-600">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-xs bg-[#fb923c] border border-[#9a3412] inline-block" /> 입점 작가
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-xs bg-white border border-stone-500 inline-block" /> 빈 개인 갤러리 (500)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-xs bg-[#ea9386] border border-[#7c2d12] inline-block" /> 상가 (16)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-xs bg-[#72a4df] border border-[#1e40af] inline-block" /> 랜드마크 (3)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-xs bg-[#f2c95d] border border-[#854d0e] inline-block" /> 공동 갤러리 (1)
                </span>
              </div>
              <span className="text-stone-400">상단 A~E 구역을 누르면 부지 코드 번호가 확대 표시됩니다.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
