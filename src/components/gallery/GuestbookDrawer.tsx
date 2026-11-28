'use client';

import React, { useState, useEffect, useRef } from 'react';
import { SponsorshipRecord } from '@/types';
import { useUser } from '@/context/UserContext';
import { MessageSquare, X, Gift, ChevronLeft, ChevronRight } from 'lucide-react';

interface GuestbookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  artistName: string;
  sponsorships: SponsorshipRecord[];
}

const ITEMS_PER_PAGE = 10;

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
  artistName,
  sponsorships,
}) => {
  const { playSfx } = useUser();
  const [currentPage, setCurrentPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentPage(1);
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }, [isOpen, artistName]);

  if (!isOpen) return null;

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

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-fadeIn">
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
                {artistName} 작가의 응원 방명록
              </h3>
              <p className="text-[11px] text-neutral-500">
                {sponsorships.length > 0
                  ? `총 ${sponsorships.length}개의 따뜻한 후원 (${safePage} / ${totalPages} 페이지)`
                  : '총 0개의 따뜻한 후원이 도착했습니다'}
              </p>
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

        {/* Sponsorship / Guestbook List (10 items per page) */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {sponsorships.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-neutral-400 p-6">
              <MessageSquare className="w-12 h-12 stroke-1 mb-3 text-neutral-300" />
              <p className="text-sm font-medium text-neutral-600">아직 남겨진 응원이 없습니다.</p>
              <p className="text-xs text-neutral-400 mt-1">
                화이트 큐브의 작품을 클릭하여 첫 번째 후원자가 되어보세요!
              </p>
            </div>
          ) : (
            pagedSponsorships.map((record) => (
              <div
                key={record.id}
                className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200/80 hover:border-neutral-300 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{record.itemEmoji}</span>
                    <div>
                      <span className="text-xs font-bold text-neutral-900">
                        {record.senderNickname}
                      </span>
                      <span className="text-[10px] text-neutral-400 ml-1.5 font-mono">
                        {record.createdAt}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                    {record.artworkTitle}
                  </span>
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
