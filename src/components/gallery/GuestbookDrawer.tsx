'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { SponsorshipRecord } from '@/types';
import { useUser } from '@/context/UserContext';
import { addSponsorshipRecord, deleteSponsorshipRecord, formatSponsorshipDisplayTime } from '@/lib/supabase';

interface GuestbookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  artistId: string;
  artistName: string;
  isUserRoom?: boolean;
  isPlaza?: boolean;
  isCafe?: boolean;
  isOwner?: boolean;
  sponsorships: SponsorshipRecord[];
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => Promise<void> | void;
  onRecordAdded?: (record?: SponsorshipRecord) => void;
  onRecordDeleted?: (recordId: string) => void;
  onSelectRecord?: (record: SponsorshipRecord) => void;
}

const ITEMS_PER_PAGE = 10;
const GUESTBOOK_DAILY_KEY = 'oag_guestbook_daily_v1';
const GUESTBOOK_REWARD_KEY = 'oag_guestbook_reward_v1';
const GUESTBOOK_REWARD_PER_WRITE = 100;
const GUESTBOOK_REWARD_MAX_USER_CUBE = 1000;
const GUESTBOOK_REWARD_MAX_ARTIST_CUBE = 1000;

interface GuestbookRewardStats {
  userCube: number;
  artistCube: number;
}

function getGuestbookRewardStats(writerKey: string): GuestbookRewardStats {
  if (typeof window === 'undefined') return { userCube: 0, artistCube: 0 };
  try {
    const saved = localStorage.getItem(GUESTBOOK_REWARD_KEY);
    if (!saved) return { userCube: 0, artistCube: 0 };
    const parsed = JSON.parse(saved);
    const entry = parsed?.[writerKey];
    if (!entry || entry.date !== getTodayDateString()) {
      return { userCube: 0, artistCube: 0 };
    }
    return {
      userCube: Number(entry.userCube || 0),
      artistCube: Number(entry.artistCube || 0),
    };
  } catch {
    return { userCube: 0, artistCube: 0 };
  }
}

function awardGuestbookReward(
  writerKey: string,
  category: 'userCube' | 'artistCube'
): { awarded: number; total: number; max: number } {
  const max =
    category === 'userCube' ? GUESTBOOK_REWARD_MAX_USER_CUBE : GUESTBOOK_REWARD_MAX_ARTIST_CUBE;
  const stats = getGuestbookRewardStats(writerKey);
  const current = stats[category];
  if (current >= max) {
    return { awarded: 0, total: current, max };
  }
  const awarded = Math.min(GUESTBOOK_REWARD_PER_WRITE, max - current);
  const total = current + awarded;
  if (typeof window !== 'undefined') {
    try {
      const today = getTodayDateString();
      const saved = localStorage.getItem(GUESTBOOK_REWARD_KEY);
      const raw = saved ? JSON.parse(saved) : {};
      // Prune stale dates so localStorage never grows unbounded over time
      const parsed: Record<string, { date: string; userCube: number; artistCube: number }> = {};
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (v && typeof v === 'object' && (v as any).date === today) {
            parsed[k] = v as { date: string; userCube: number; artistCube: number };
          }
        }
      }
      parsed[writerKey] = {
        date: today,
        userCube: category === 'userCube' ? total : stats.userCube,
        artistCube: category === 'artistCube' ? total : stats.artistCube,
      };
      localStorage.setItem(GUESTBOOK_REWARD_KEY, JSON.stringify(parsed));
    } catch {}
  }
  return { awarded, total, max };
}

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function hasWrittenGuestbookToday(writerKey: string, targetRoomId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(GUESTBOOK_DAILY_KEY);
    if (!saved) return false;
    const parsed = JSON.parse(saved);
    return parsed?.[`${writerKey}:${targetRoomId}`] === getTodayDateString();
  } catch {
    return false;
  }
}

function markGuestbookWrittenToday(writerKey: string, targetRoomId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const today = getTodayDateString();
    const saved = localStorage.getItem(GUESTBOOK_DAILY_KEY);
    const raw = saved ? JSON.parse(saved) : {};
    // Prune past-day keys to keep localStorage compact
    const parsed: Record<string, string> = {};
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw)) {
        if (v === today) parsed[k] = today;
      }
    }
    parsed[`${writerKey}:${targetRoomId}`] = today;
    localStorage.setItem(GUESTBOOK_DAILY_KEY, JSON.stringify(parsed));
  } catch {}
}

function getVisiblePages(current: number, total: number): number[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  let start = Math.max(1, current - 2);
  const end = Math.min(total, start + 4);
  if (end - start < 4) {
    start = Math.max(1, end - 4);
  }
  const pages: number[] = [];
  for (let p = start; p <= end; p++) pages.push(p);
  return pages;
}

interface GuestbookWriteFormProps {
  artistId: string;
  artistName: string;
  isUserRoom: boolean;
  isPlaza: boolean;
  isCafe: boolean;
  isSelfSpace: boolean;
  resetSignal: number;
  onWritten: (record?: SponsorshipRecord) => void;
}

// 방명록 입력 폼 상태를 독립 컴포넌트로 분리하여 타이핑 시 방명록 목록 및 3D 큐브 배경 리렌더링 차단
const GuestbookWriteForm: React.FC<GuestbookWriteFormProps> = React.memo(
  ({ artistId, artistName, isUserRoom, isPlaza, isCafe, isSelfSpace, resetSignal, onWritten }) => {
    const { user, addCoins, playSfx } = useUser();
    const [noteInput, setNoteInput] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [dailyNotice, setDailyNotice] = useState<string | null>(null);

    useEffect(() => {
      setDailyNotice(null);
    }, [resetSignal, artistId]);

    const writerKey = user?.id || user?.nickname || 'guest';
    const rewardCategory: 'userCube' | 'artistCube' | null = isUserRoom
      ? 'userCube'
      : !isPlaza && !isCafe
      ? 'artistCube'
      : null;
    const [rewardVersion, setRewardVersion] = useState(0);
    const rewardStats = useMemo(
      () => (user ? getGuestbookRewardStats(writerKey) : { userCube: 0, artistCube: 0 }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [user?.id, writerKey, resetSignal, rewardVersion]
    );
    const currentCategoryEarned = rewardCategory ? rewardStats[rewardCategory] : 0;
    const currentCategoryMax =
      rewardCategory === 'userCube' ? GUESTBOOK_REWARD_MAX_USER_CUBE : GUESTBOOK_REWARD_MAX_ARTIST_CUBE;
    const currentCategoryLabel = rewardCategory === 'userCube' ? '유저 큐브' : '작가 큐브';
    const alreadyWroteToday = useMemo(
      () => hasWrittenGuestbookToday(writerKey, artistId),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [writerKey, artistId, resetSignal, rewardVersion]
    );

    const handleWriteGuestbook = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) {
        setDailyNotice('로그인 후 방명록을 작성할 수 있습니다.');
        return;
      }
      if (isSelfSpace) {
        setDailyNotice('자신의 큐브에서는 방명록을 남길 수 없습니다.');
        return;
      }
      if (alreadyWroteToday) {
        setDailyNotice('다른 사람의 큐브에서 방명록은 하루에 1개만 남길 수 있습니다.');
        return;
      }
      const trimmed = noteInput.trim();
      if (!trimmed || isSubmitting) return;
      setIsSubmitting(true);
      try {
        const senderNickname = user?.nickname || user?.name || '관람객';
        const createdRecord = await addSponsorshipRecord(
          artistId,
          '',
          '방명록',
          senderNickname,
          'guestbook',
          '📖',
          trimmed
        );
        markGuestbookWrittenToday(writerKey, artistId);
        let noticeText = '오늘의 방명록이 등록되었습니다! (하루 1회 작성 가능)';
        if (rewardCategory) {
          const res = awardGuestbookReward(writerKey, rewardCategory);
          if (res.awarded > 0) {
            addCoins(res.awarded);
            noticeText = `방명록이 등록되었습니다! ✨ +${res.awarded}P 지급 (${currentCategoryLabel} 오늘 ${res.total.toLocaleString()}P / 1일 최대 ${res.max.toLocaleString()}P)`;
          } else {
            noticeText = `방명록이 등록되었습니다! (${currentCategoryLabel} 오늘 포인트 한도 ${res.max.toLocaleString()}P 달성 · 내일 리셋)`;
          }
        }
        setRewardVersion((v) => v + 1);
        playSfx('gift');
        setNoteInput('');
        setDailyNotice(noticeText);
        onWritten(createdRecord);
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <div className="px-5 py-3.5 border-b border-stone-200 bg-[#faf6f0] space-y-2">
        <form onSubmit={handleWriteGuestbook} className="flex items-center gap-2">
          <input
            type="text"
            disabled={!user || alreadyWroteToday}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            maxLength={80}
            placeholder={
              !user
                ? '로그인 후 방명록을 작성할 수 있습니다.'
                : alreadyWroteToday
                ? '오늘 이미 이 큐브에 방명록을 남겼습니다'
                : `${artistName}님에게 한마디를 남겨보세요.`
            }
            className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
              !user || alreadyWroteToday
                ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-white border-[#dfd4c5] text-stone-800 focus:border-[#7c4f24]'
            }`}
          />
          <button
            type="submit"
            disabled={!user || !noteInput.trim() || isSubmitting || alreadyWroteToday}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex-shrink-0 transition-all ${
              !user || !noteInput.trim() || isSubmitting || alreadyWroteToday
                ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] shadow-xs active:scale-95'
            }`}
          >
            방명록 남기기
          </button>
        </form>
        {user && rewardCategory && (
          <p className="text-[11px] text-[#8c735e] px-1">
            ✨ {currentCategoryLabel} 방명록 작성 시 +100P 지급 (오늘 {currentCategoryEarned.toLocaleString()}P / 1일 최대 {currentCategoryMax.toLocaleString()}P · 매일 리셋)
          </p>
        )}
        {dailyNotice && (
          <p className="text-[11px] font-medium text-[#7c4f24] px-1">{dailyNotice}</p>
        )}
      </div>
    );
  }
);
GuestbookWriteForm.displayName = 'GuestbookWriteForm';

export const GuestbookDrawer: React.FC<GuestbookDrawerProps> = React.memo(({
  isOpen,
  onClose,
  artistId,
  artistName,
  isUserRoom = false,
  isPlaza = false,
  isCafe = false,
  isOwner = false,
  sponsorships,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  onRecordAdded,
  onRecordDeleted,
  onSelectRecord,
}) => {
  const { user, playSfx } = useUser();
  const [currentPage, setCurrentPage] = useState(1);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formResetSignal, setFormResetSignal] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const isSelfSpace = Boolean(
    isOwner || (user && (user.artistId === artistId || user.nickname === artistName || user.name === artistName))
  );

  useEffect(() => {
    if (isOpen) {
      setCurrentPage(1);
      setFormResetSignal((prev) => prev + 1);
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }, [isOpen, artistId]);

  const handleFormWritten = useCallback((createdRecord?: SponsorshipRecord) => {
    setCurrentPage(1);
    onRecordAdded?.(createdRecord);
  }, [onRecordAdded]);

  if (!isOpen) return null;

  const totalPages = Math.max(1, Math.ceil(sponsorships.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pagedSponsorships = sponsorships.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  const visiblePages = getVisiblePages(safePage, totalPages);

  const handlePageChange = async (page: number) => {
    if (page > totalPages && hasMore && onLoadMore && !isLoadingMore) {
      playSfx('click');
      await onLoadMore();
      setCurrentPage(page);
      if (listRef.current) listRef.current.scrollTop = 0;
      return;
    }
    const next = Math.min(Math.max(1, page), totalPages);
    if (next === safePage) return;
    playSfx('click');
    setCurrentPage(next);
    if (listRef.current) listRef.current.scrollTop = 0;
  };

  const canDeleteRecord = (record: SponsorshipRecord): boolean => {
    if (record.itemType !== 'guestbook') return false;
    // 주인 큐브에서는 타인이 작성한 방명록을 삭제할 수 없음
    if (isSelfSpace) return false;
    if (!user) return false;
    const sender = String(record.senderNickname || '').trim();
    return Boolean(sender && (sender === user.nickname || sender === user.name));
  };

  const handleDeleteRecord = async (e: React.MouseEvent, record: SponsorshipRecord) => {
    e.stopPropagation();
    if (deletingId) return;
    if (typeof window !== 'undefined' && !window.confirm('이 방명록을 삭제하시겠습니까?')) {
      return;
    }
    setDeletingId(record.id);
    try {
      const res = await deleteSponsorshipRecord(artistId, record.id);
      if (!res.ok) {
        if (typeof window !== 'undefined') {
          window.alert(res.error || '방명록 삭제에 실패했습니다.');
        }
        return;
      }
      playSfx('click');
      onRecordDeleted?.(record.id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-transparent animate-fadeIn">
      {/* Backdrop click to close */}
      <div className="flex-1" onClick={onClose} />

      {/* Drawer Panel */}
      <div className="w-full max-w-md h-full bg-white shadow-2xl flex flex-col border-l border-stone-200 animate-slideLeft">
        {/* Header */}
        <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-[#faf6f0]">
          <div>
            <h3 className="font-bold text-sm text-[#4a3525]">
              {isUserRoom ? `${artistName}의 응원 방명록` : `${artistName} 작가의 응원 방명록`}
            </h3>
            {sponsorships.length > 0 && (
              <p className="text-[11px] text-[#8c735e]">
                {hasMore
                  ? `최근 ${sponsorships.length}개+ 표시 중 (${safePage} / ${totalPages} 페이지)`
                  : `총 ${sponsorships.length}개의 기록 (${safePage} / ${totalPages} 페이지)`}
              </p>
            )}
          </div>

          <button
            onClick={() => {
              playSfx('click');
              onClose();
            }}
            className="p-2 text-stone-400 hover:text-black"
          >
            ✕
          </button>
        </div>

        {/* Isolated Free Guestbook Writing Form */}
        {!isSelfSpace && (
          <GuestbookWriteForm
            artistId={artistId}
            artistName={artistName}
            isUserRoom={isUserRoom}
            isPlaza={isPlaza}
            isCafe={isCafe}
            isSelfSpace={isSelfSpace}
            resetSignal={formResetSignal}
            onWritten={handleFormWritten}
          />
        )}

        {/* Sponsorship / Guestbook List (10 items per page) */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-5 space-y-3">
          {sponsorships.length === 0 ? (
            <p className="text-center text-xs text-stone-400 py-10">아직 남겨진 방명록이 없습니다.</p>
          ) : (
            <>
              {pagedSponsorships.map((record) => {
                const showDelete = canDeleteRecord(record);
                return (
                  <div
                    key={record.id}
                    onClick={() => {
                      playSfx('click');
                      onSelectRecord?.(record);
                    }}
                    className="p-4 rounded-2xl bg-[#faf6f0] border border-[#e8ded1] hover:border-[#b45309] cursor-pointer transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xl flex-shrink-0">{record.itemEmoji}</span>
                        <span className="text-xs font-bold text-[#4a3525] truncate">
                          {record.senderNickname} 님
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono flex-shrink-0">
                          {formatSponsorshipDisplayTime(record)}
                        </span>
                      </div>
                      {showDelete && (
                        <button
                          type="button"
                          disabled={deletingId === record.id}
                          onClick={(e) => handleDeleteRecord(e, record)}
                          className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors flex-shrink-0"
                        >
                          {deletingId === record.id ? '삭제 중...' : '삭제'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-stone-700 leading-relaxed pl-7">
                      &ldquo;{record.message}&rdquo;
                    </p>
                  </div>
                );
              })}

              {hasMore && onLoadMore && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={isLoadingMore}
                    onClick={() => {
                      playSfx('click');
                      void onLoadMore();
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                      isLoadingMore
                        ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-wait'
                        : 'bg-white border-[#dfd4c5] text-[#6b4f35] hover:bg-[#f2ebe1] active:scale-95'
                    }`}
                  >
                    {isLoadingMore ? '이전 방명록 불러오는 중...' : '이전 방명록 더보기'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pagination Footer */}
        {sponsorships.length > 0 && (
          <div className="px-5 py-3.5 border-t border-stone-200 bg-[#faf6f0] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handlePageChange(safePage - 1)}
              disabled={safePage <= 1}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                safePage <= 1
                  ? 'border-stone-200 bg-stone-100 text-stone-300 cursor-not-allowed'
                  : 'border-[#dfd4c5] bg-white text-[#4a3525] hover:bg-[#f2ebe1] active:scale-95'
              }`}
            >
              ‹ 이전
            </button>

            <div className="flex items-center gap-1">
              {visiblePages.map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => void handlePageChange(pageNum)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold transition-all ${
                    pageNum === safePage
                      ? 'bg-[#b45309] text-white shadow-xs'
                      : 'bg-white text-[#6b5344] border border-[#e8ded1] hover:bg-[#f2ebe1]'
                  }`}
                >
                  {pageNum}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handlePageChange(safePage + 1)}
              disabled={safePage >= totalPages && (!hasMore || isLoadingMore)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                safePage >= totalPages && (!hasMore || isLoadingMore)
                  ? 'border-stone-200 bg-stone-100 text-stone-300 cursor-not-allowed'
                  : 'border-[#dfd4c5] bg-white text-[#4a3525] hover:bg-[#f2ebe1] active:scale-95'
              }`}
            >
              {safePage >= totalPages && hasMore ? (isLoadingMore ? '불러오는 중...' : '더보기 ›') : '다음페이지 ›'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
GuestbookDrawer.displayName = 'GuestbookDrawer';
