'use client';

import React, { useState, useEffect, useRef } from 'react';

export interface ChatHistoryEntry {
  id: string;
  channelKey: string;
  sender: string;
  text: string;
  isSelf: boolean;
}

const CHAT_HISTORY_EVENT = 'artpop-chat-history-v1';
const MAX_CHAT_HISTORY_ITEMS = 50;

export function emitChatHistoryMessage(
  channelKey: string,
  sender: string,
  text: string,
  isSelf: boolean
): void {
  if (typeof window === 'undefined') return;
  const cleanText = String(text || '').trim();
  if (!cleanText || !channelKey) return;
  const entry: ChatHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    channelKey,
    sender: String(sender || '').trim() || (isSelf ? '나' : '관람객'),
    text: cleanText,
    isSelf,
  };
  try {
    window.dispatchEvent(new CustomEvent<ChatHistoryEntry>(CHAT_HISTORY_EVENT, { detail: entry }));
  } catch {}
}

interface ChatBarWithHistoryProps {
  channelKey: string;
  chatInputRef: React.MutableRefObject<HTMLInputElement | null>;
  onSendChat: (text: string) => void;
  disabled?: boolean;
  borderClassName?: string;
}

export const ChatBarWithHistory = React.memo<ChatBarWithHistoryProps>(
  ({
    channelKey,
    chatInputRef,
    onSendChat,
    disabled = false,
    borderClassName = 'border-[#dfd4c5]',
  }) => {
    const [chatInput, setChatInput] = useState('');
    const [history, setHistory] = useState<ChatHistoryEntry[]>([]);
    const listRef = useRef<HTMLDivElement>(null);

    // Clear history when switching between WorldMap and different gallery rooms
    useEffect(() => {
      setHistory([]);
    }, [channelKey]);

    useEffect(() => {
      const onChatMsg = (ev: Event) => {
        const detail = (ev as CustomEvent<ChatHistoryEntry | undefined>).detail;
        if (!detail || detail.channelKey !== channelKey) return;
        setHistory((prev) => {
          const next = [...prev, detail];
          return next.length > MAX_CHAT_HISTORY_ITEMS ? next.slice(next.length - MAX_CHAT_HISTORY_ITEMS) : next;
        });
      };
      window.addEventListener(CHAT_HISTORY_EVENT, onChatMsg);
      return () => window.removeEventListener(CHAT_HISTORY_EVENT, onChatMsg);
    }, [channelKey]);

    useEffect(() => {
      const el = listRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, [history]);

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (disabled) return;
      const trimmed = chatInput.trim();
      if (trimmed) {
        onSendChat(trimmed);
      }
      setChatInput('');
      chatInputRef.current?.blur();
      setTimeout(() => chatInputRef.current?.blur(), 0);
    };

    const koreanImeStyle = { imeMode: 'active' } as React.CSSProperties;

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-96 min-w-[260px] z-30 flex flex-col gap-1.5"
      >
        {/* 2-Row Scrollable Chat History Window */}
        <div
          ref={listRef}
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          aria-label="최근 채팅 내역"
          className={`h-[48px] overflow-y-auto overscroll-contain bg-white/85 backdrop-blur-sm px-3 py-1 rounded-xl shadow-xs border ${borderClassName} space-y-0.5 select-text`}
        >
          {history.length === 0 ? (
            <div className="h-full flex items-center text-[11px] text-stone-400">
              지난 대화가 여기에 표시돼요
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="text-[11px] leading-[18px] text-stone-700 break-words"
              >
                <span
                  className={`font-bold mr-1.5 ${
                    item.isSelf ? 'text-[#7c4f24]' : 'text-[#4a3525]'
                  }`}
                >
                  {item.sender}
                </span>
                <span>{item.text}</span>
              </div>
            ))
          )}
        </div>

        {/* Korean-Default Chat Input Bar */}
        <form
          onSubmit={handleSubmit}
          className={`flex items-center gap-2 bg-white px-3 sm:px-3.5 py-2 rounded-2xl shadow-sm border ${borderClassName}`}
        >
          <span className="text-sm">💬</span>
          <input
            ref={chatInputRef}
            type="text"
            lang="ko"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            style={koreanImeStyle}
            disabled={disabled}
            value={disabled ? '' : chatInput}
            onChange={(e) => {
              if (!disabled) setChatInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                (e.currentTarget as HTMLInputElement).blur();
              } else if (e.key === 'Enter') {
                e.stopPropagation();
                if (e.nativeEvent.isComposing || e.keyCode === 229) {
                  e.preventDefault();
                }
              }
            }}
            maxLength={40}
            placeholder={
              disabled
                ? '로그인 후 채팅을 이용할 수 있습니다.'
                : '한글로 대화를 입력해 보세요 (Enter)...'
            }
            className={`flex-1 min-w-0 text-xs bg-transparent outline-none ${
              disabled
                ? 'text-stone-400 placeholder-stone-400 cursor-not-allowed'
                : 'text-stone-800 placeholder-stone-400'
            }`}
          />
          <button
            type="submit"
            disabled={disabled}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex-shrink-0 ${
              disabled
                ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                : 'bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] active:scale-95'
            }`}
          >
            말하기
          </button>
        </form>
      </div>
    );
  }
);
ChatBarWithHistory.displayName = 'ChatBarWithHistory';
