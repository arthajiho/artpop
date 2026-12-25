'use client';

import React, { useEffect, useState } from 'react';
import {
  CapturedScreenResult,
  shareCapturedImage,
  triggerCapturedImageDownload,
} from '@/lib/screenCapture';

interface ScreenCaptureModalProps {
  capture: CapturedScreenResult | null;
  onClose: () => void;
  onSfxClick?: () => void;
}

export const ScreenCaptureModal: React.FC<ScreenCaptureModalProps> = React.memo(
  ({ capture, onClose, onSfxClick }) => {
    const [canShareFiles, setCanShareFiles] = useState(false);
    const [saveToast, setSaveToast] = useState<string | null>(null);

    useEffect(() => {
      if (!capture) {
        setSaveToast(null);
        return;
      }
      setCanShareFiles(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    }, [capture]);

    if (!capture) return null;

    const handleDownload = () => {
      onSfxClick?.();
      triggerCapturedImageDownload(capture.dataUrl, capture.filename);
      setSaveToast('이미지가 저장되었습니다.');
      window.setTimeout(() => setSaveToast(null), 2500);
    };

    const handleShare = async () => {
      onSfxClick?.();
      const ok = await shareCapturedImage(capture.dataUrl, capture.filename);
      if (!ok) {
        handleDownload();
      }
    };

    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 animate-fadeIn pointer-events-auto"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg bg-[#fcf9f3] rounded-3xl shadow-2xl border border-[#e3d2b9] overflow-hidden text-stone-900 flex flex-col"
        >
          <div className="px-5 py-3.5 bg-[#f5efe6] border-b border-[#e3d2b9] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#4a3525]">화면 캡쳐 완료</h3>
              <p className="text-[11px] text-[#8c735e]">
                이미지를 저장하거나 모바일에서는 사진을 길게 눌러 저장할 수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSfxClick?.();
                onClose();
              }}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-black/5 text-sm leading-none"
            >
              ✕
            </button>
          </div>

          <div className="p-4 bg-[#1c1917] flex items-center justify-center">
            <img
              src={capture.dataUrl}
              alt="ART POP 화면 캡쳐"
              className="max-h-[58vh] w-auto max-w-full rounded-xl shadow-lg object-contain select-auto"
              style={{ WebkitTouchCallout: 'default' }}
            />
          </div>

          {saveToast && (
            <div className="px-5 pt-2.5 text-center text-xs font-semibold text-emerald-700">
              {saveToast}
            </div>
          )}

          <div className="p-4 flex items-center gap-2 bg-[#fcf9f3]">
            <button
              type="button"
              onClick={handleDownload}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-bold shadow-sm transition-all active:scale-95"
            >
              이미지 저장
            </button>
            {canShareFiles && (
              <button
                type="button"
                onClick={handleShare}
                className="py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-sm transition-all active:scale-95"
              >
                공유하기
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSfxClick?.();
                onClose();
              }}
              className="py-2.5 px-4 rounded-xl bg-[#efe6d8] hover:bg-[#e5d8c3] text-[#5e4736] text-xs font-bold transition-all"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    );
  }
);
ScreenCaptureModal.displayName = 'ScreenCaptureModal';
