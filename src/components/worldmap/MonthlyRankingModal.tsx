'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Artist } from '@/types';
import {
  fetchMonthlyRankingsFromSupabase,
  getCachedMonthlyRankings,
  MonthlyArtistRankEntry,
  MonthlyRankingsResult,
  subscribeMonthlyRankingsRealtime,
} from '@/lib/supabase';
import { useUser } from '@/context/UserContext';

interface MonthlyRankingModalProps {
  isOpen: boolean;
  onClose: () => void;
  artists: Artist[];
  onVisitArtist?: (artist: Artist) => void;
  onSelectArtistProfile?: (entry: MonthlyArtistRankEntry) => void;
  onSelectSponsorNickname?: (nickname: string) => void;
}

const RANK_BADGES = ['🥇', '🥈', '🥉'];

export const MonthlyRankingModal: React.FC<MonthlyRankingModalProps> = React.memo(({
  isOpen,
  onClose,
  artists,
  onVisitArtist,
  onSelectArtistProfile,
  onSelectSponsorNickname,
}) => {
  const { playSfx } = useUser();
  const [activeTab, setActiveTab] = useState<'artists' | 'sponsors'>('artists');
  const [loading, setLoading] = useState(false);
  const artistsRef = useRef(artists);
  artistsRef.current = artists;
  const loadSeqRef = useRef(0);
  const [rankings, setRankings] = useState<MonthlyRankingsResult>(() => {
    const cached = getCachedMonthlyRankings();
    if (cached) return cached;
    const now = new Date();
    return {
      monthLabel: `${now.getFullYear()}년 ${now.getMonth() + 1}월`,
      artists: [],
      sponsors: [],
    };
  });

  const loadRankings = useCallback(async (silent = false, force = false) => {
    const seq = ++loadSeqRef.current;
    if (!silent) setLoading(true);
    try {
      const result = await fetchMonthlyRankingsFromSupabase(artistsRef.current, force);
      if (loadSeqRef.current === seq) {
        setRankings(result);
      }
    } finally {
      if (loadSeqRef.current === seq && !silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const cached = getCachedMonthlyRankings();
    if (cached) {
      setRankings(cached);
      loadRankings(true, false);
    } else {
      loadRankings(false, false);
    }
    const unsubRealtime = subscribeMonthlyRankingsRealtime(() => {
      loadRankings(true, true);
    });
    const onArtistsUpdated = () => {
      loadRankings(true, false);
    };
    window.addEventListener('oag-artists-updated', onArtistsUpdated);
    return () => {
      loadSeqRef.current += 1;
      unsubRealtime();
      window.removeEventListener('oag-artists-updated', onArtistsUpdated);
    };
  }, [isOpen, loadRankings]);

  if (!isOpen) return null;

  const handleArtistClick = (entry: MonthlyArtistRankEntry) => {
    playSfx('click');
    if (onSelectArtistProfile) {
      onSelectArtistProfile(entry);
      return;
    }
    const matched = entry.artist || artists.find((a) => a.id === entry.artistId);
    if (!matched || !onVisitArtist) return;
    onClose();
    onVisitArtist(matched);
  };

  const getRankCardStyle = (idx: number) => {
    if (idx === 0) return 'bg-gradient-to-r from-amber-50 via-yellow-50/80 to-white border-amber-300 shadow-xs';
    if (idx === 1) return 'bg-gradient-to-r from-stone-100/90 via-stone-50 to-white border-stone-300';
    if (idx === 2) return 'bg-gradient-to-r from-orange-50/80 via-amber-50/40 to-white border-orange-200';
    return 'bg-white border-[#e8ded1] hover:border-[#c8b39a]';
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 animate-fadeIn pointer-events-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[82vh] bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#e3d2b9] flex flex-col overflow-hidden text-stone-900"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#f7efe3] to-[#f2e6d5] border-b border-[#e3d2b9] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#4a3525]">
              {rankings.monthLabel} 랭킹
            </h3>
            <p className="text-[11px] text-[#8c735e]">
              이달의 실시간 후원 기록 기준 TOP 5 (1~5위)
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                loadRankings(false, true);
              }}
              title="새로고침"
              className="p-1.5 rounded-lg text-[#7c4f24] hover:bg-black/5 text-xs font-bold"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                onClose();
              }}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5 text-sm leading-none"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 2 Tabs: 이달의 작가 / 이달의 후원자 */}
        <div className="px-5 pt-3.5 pb-2">
          <div className="flex rounded-2xl bg-[#efe6d8] p-1 gap-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setActiveTab('artists');
              }}
              className={`flex-1 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'artists'
                  ? 'bg-white text-[#4a3525] shadow-xs'
                  : 'text-[#8c735e] hover:text-[#4a3525]'
              }`}
            >
              <span>🎨</span>
              <span>이달의 작가</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setActiveTab('sponsors');
              }}
              className={`flex-1 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'sponsors'
                  ? 'bg-white text-[#4a3525] shadow-xs'
                  : 'text-[#8c735e] hover:text-[#4a3525]'
              }`}
            >
              <span>💎</span>
              <span>이달의 후원자</span>
            </button>
          </div>
        </div>

        {/* Ranking Body */}
        <div className="flex-1 overflow-y-auto px-5 py-2.5 space-y-2 text-xs">
          {loading ? (
            <div className="py-12 text-center text-[#8c735e]">
              <div className="w-6 h-6 border-2 border-amber-200 border-t-amber-600 rounded-full animate-spin mx-auto mb-2.5" />
              <p>이번 달 랭킹을 집계하고 있습니다...</p>
            </div>
          ) : activeTab === 'artists' ? (
            rankings.artists.length === 0 ? (
              <div className="py-12 text-center space-y-1.5">
                <div className="text-3xl">🎨</div>
                <p className="font-bold text-[#5c4330]">이번 달 아직 집계된 작가 후원이 없습니다.</p>
                <p className="text-[11px] text-[#8c735e]">작가님들의 갤러리에 첫 응원을 선물해보세요!</p>
              </div>
            ) : (
              rankings.artists.slice(0, 5).map((entry, idx) => (
                <button
                  key={entry.artistId}
                  type="button"
                  onClick={() => handleArtistClick(entry)}
                  className={`w-full p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 text-left active:scale-[0.99] ${getRankCardStyle(idx)}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/85 border border-[#e3d2b9] flex items-center justify-center font-extrabold text-sm flex-shrink-0 text-[#6b5038]">
                      {RANK_BADGES[idx] || idx + 1}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[#3f2c1e] truncate flex items-center gap-1.5">
                        <span>{entry.name} 작가</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                            idx === 0
                              ? 'bg-amber-500 text-white'
                              : idx === 1
                              ? 'bg-stone-500 text-white'
                              : idx === 2
                              ? 'bg-orange-400 text-white'
                              : 'bg-[#d8c7b3] text-[#4a3525]'
                          }`}
                        >
                          {idx + 1}위
                        </span>
                      </div>
                      <div className="text-[11px] text-[#8c735e] truncate">
                        {entry.buildingName} · 후원 {entry.giftCount}건 · 팬 {entry.uniqueSponsors}명
                      </div>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="font-extrabold text-amber-700 text-xs">
                      💎 {entry.totalDiamonds.toLocaleString()} D
                    </div>
                  </div>
                </button>
              ))
            )
          ) : rankings.sponsors.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <div className="text-3xl">💎</div>
              <p className="font-bold text-[#5c4330]">이번 달 아직 후원자가 없습니다.</p>
              <p className="text-[11px] text-[#8c735e]">이달의 첫 번째 후원왕 주인공이 되어보세요!</p>
            </div>
          ) : (
            rankings.sponsors.slice(0, 5).map((entry, idx) => (
              <button
                key={`${entry.nickname}-${idx}`}
                type="button"
                onClick={() => {
                  playSfx('click');
                  if (onSelectSponsorNickname) {
                    onSelectSponsorNickname(entry.nickname);
                  }
                }}
                className={`w-full p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 text-left active:scale-[0.99] ${getRankCardStyle(idx)}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white/85 border border-[#e3d2b9] flex items-center justify-center font-extrabold text-sm flex-shrink-0 text-[#6b5038]">
                    {RANK_BADGES[idx] || idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#3f2c1e] truncate flex items-center gap-1.5">
                      <span>{entry.nickname} 님</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                          idx === 0
                            ? 'bg-rose-500 text-white'
                            : idx === 1
                            ? 'bg-stone-500 text-white'
                            : idx === 2
                            ? 'bg-orange-400 text-white'
                            : 'bg-[#d8c7b3] text-[#4a3525]'
                        }`}
                      >
                        {idx === 0 ? '1위 · 후원왕' : `${idx + 1}위`}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8c735e] truncate">
                      총 {entry.giftCount}회 후원 · 응원한 공간 {entry.supportedArtists}곳
                    </div>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="font-extrabold text-rose-600 text-xs">
                    💎 {entry.totalDiamonds.toLocaleString()} D
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#f5efe6] border-t border-[#e3d2b9] flex items-center justify-between text-[11px] text-[#8c735e]">
          <span>※ 매월 1일 자동으로 새로운 집계가 시작됩니다.</span>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              onClose();
            }}
            className="px-3.5 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-white font-semibold"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
});
MonthlyRankingModal.displayName = 'MonthlyRankingModal';
