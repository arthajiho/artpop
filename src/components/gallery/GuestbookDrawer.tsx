'use client';

import React, { useState, useEffect, useRef } from 'react';
import { SponsorshipRecord } from '@/types';
import { useUser } from '@/context/UserContext';
import { addSponsorshipRecord } from '@/lib/supabase';
import { MessageSquare, X, Gift, ChevronLeft, ChevronRight, Send } from 'lucide-react';

interface GuestbookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  artistId: string;
  artistName: string;
  isUserRoom?: boolean;
  isOwner?: boolean;
  sponsorships: SponsorshipRecord[];
  onRecordAdded?: () => void;
  onSelectRecord?: (record: SponsorshipRecord) => void;
}

const ITEMS_PER_PAGE = 10;
const GUESTBOOK_DAILY_KEY = 'oag_guestbook_daily_v1';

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
    const saved = localStorage.getItem(GUESTBOOK_DAILY_KEY);
    const parsed = saved ? JSON.parse(saved) : {};
    parsed[`${writerKey}:${targetRoomId}`] = getTodayDateString();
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

export const GuestbookDrawer: React.FC<GuestbookDrawerProps> = ({
  isOpen,
  onClose,
  artistId,
  artistName,
  isUserRoom = false,
  isOwner = false,
  sponsorships,
  onRecordAdded,
  onSelectRecord,
}) => {
  const { user, playSfx } = useUser();
  const [currentPage, setCurrentPage] = useState(1);
  const [noteInput, setNoteInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dailyNotice, setDailyNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const isSelfSpace = Boolean(
    isOwner || (user && (user.artistId === artistId || user.nickname === artistName || user.name === artistName))
  );
  const writerKey = user?.id || user?.nickname || 'guest';

  useEffect(() => {
    if (isOpen) {
      setCurrentPage(1);
      setDailyNotice(null);
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }, [isOpen, artistName]);

  if (!isOpen) return null;

  const alreadyWroteToday = hasWrittenGuestbookToday(writerKey, artistId);

  const totalPages = Math.max(1, Math.ceil(sponsorships.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pagedSponsorships = sponsorships.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  const visiblePages = getVisiblePages(safePage, totalPages);

  const handlePageChange = (page: number) => {
    const next = Math.min(Math.max(1, page), totalPages);
    if (next === safePage) return;
    playSfx('click');
    setCurrentPage(next);
    if (listRef.current) listRef.current.scrollTop = 0;
  };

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
      await addSponsorshipRecord(
        artistId,
        'guestbook-note',
        '방명록',
        senderNickname,
        'guestbook',
        '📖',
        trimmed
      );
      markGuestbookWrittenToday(writerKey, artistId);
      playSfx('gift');
      setNoteInput('');
      setDailyNotice('오늘의 방명록이 등록되었습니다! (하루 1회 작성 가능)');
      setCurrentPage(1);
      onRecordAdded?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-transparent animate-fadeIn">
      {/* Backdrop click to close */}
      <div className="flex-1" onClick={onClose} />

      {/* Drawer Panel */}
      <div className="w-full max-w-md h-full bg-white shadow-2xl flex flex-col border-l border-neutral-200 animate-slideLeft">
        {/* Header */}
        <div className="p-5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
              <Gift className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-neutral-900">
                {isUserRoom ? `${artistName}의 응원 방명록` : `${artistName} 작가의 응원 방명록`}
              </h3>
              {!isUserRoom && !isSelfSpace && sponsorships.length > 0 && (
                <p className="text-[11px] text-neutral-500">
                  {`총 ${sponsorships.length}개의 방명록 (${safePage} / ${totalPages} 페이지)`}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={() => {
              playSfx('click');
              onClose();
            }}
            className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Guestbook Writing Form (Hidden for own cube; disabled for unauthenticated guest; 1 per day per other cube) */}
        {!isSelfSpace && (
          <div className="px-5 py-3.5 border-b border-neutral-200 bg-[#faf6f0] space-y-2">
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
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1 flex-shrink-0 transition-all ${
                  !user || !noteInput.trim() || isSubmitting || alreadyWroteToday
                    ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                    : 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] shadow-xs active:scale-95'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>방명록 남기기</span>
              </button>
            </form>
            {dailyNotice && (
              <p className="text-[11px] font-medium text-[#7c4f24] px-1">{dailyNotice}</p>
            )}
          </div>
        )}

        {/* Sponsorship / Guestbook List (10 items per page) */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {sponsorships.length === 0 ? null : (
            pagedSponsorships.map((record) => (
              <div
                key={record.id}
                onClick={() => {
                  playSfx('click');
                  onSelectRecord?.(record);
                }}
                className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200/80 hover:border-[#b45309] cursor-pointer transition-all shadow-xs"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{record.itemEmoji}</span>
                    <div>
                      <span className="text-xs font-bold text-neutral-900">
                        {record.senderNickname} 님
                      </span>
                      <span className="text-[10px] text-neutral-400 ml-1.5 font-mono">
                        {record.createdAt}
                      </span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-neutral-700 leading-relaxed pl-7">
                  &ldquo;{record.message}&rdquo;
                </p>
              </div>
            ))
          )}
        </div>

        {/* Pagination Footer */}
        {sponsorships.length > 0 && (
          <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50/80 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handlePageChange(safePage - 1)}
              disabled={safePage <= 1}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                safePage <= 1
                  ? 'border-neutral-200 bg-neutral-100 text-neutral-300 cursor-not-allowed'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 active:scale-95'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>이전</span>
            </button>

            <div className="flex items-center gap-1">
              {visiblePages.map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => handlePageChange(pageNum)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold transition-all ${
                    pageNum === safePage
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-100'
                  }`}
                >
                  {pageNum}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handlePageChange(safePage + 1)}
              disabled={safePage >= totalPages}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                safePage >= totalPages
                  ? 'border-neutral-200 bg-neutral-100 text-neutral-300 cursor-not-allowed'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 active:scale-95'
              }`}
            >
              <span>다음페이지</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
