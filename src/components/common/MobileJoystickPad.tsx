'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface JoystickVector {
  x: number; // -1 (left) .. +1 (right)
  y: number; // -1 (down/back) .. +1 (up/forward)
}

interface MobileJoystickPadProps {
  vectorRef: React.MutableRefObject<JoystickVector>;
  onJump?: () => void;
  className?: string;
}

const MAX_RADIUS = 34;

export const MobileJoystickPad: React.FC<MobileJoystickPadProps> = React.memo(
  ({ vectorRef, onJump, className = '' }) => {
    const [isVisible, setIsVisible] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const padRef = useRef<HTMLDivElement | null>(null);
    const knobRef = useRef<HTMLDivElement | null>(null);
    const activeTouchIdRef = useRef<number | null>(null);
    const isMouseDraggingRef = useRef(false);
    const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

    useEffect(() => {
      const checkMobileTouch = () => {
        const hasTouch =
          window.matchMedia('(pointer: coarse)').matches ||
          'ontouchstart' in window ||
          navigator.maxTouchPoints > 0;
        const narrowScreen = window.innerWidth <= 900;
        const tabletTouch = hasTouch && window.innerWidth <= 1180;
        setIsVisible(narrowScreen || tabletTouch);
      };
      checkMobileTouch();
      window.addEventListener('resize', checkMobileTouch);
      window.addEventListener('orientationchange', checkMobileTouch);
      return () => {
        window.removeEventListener('resize', checkMobileTouch);
        window.removeEventListener('orientationchange', checkMobileTouch);
      };
    }, []);

    useEffect(() => {
      const applyKnobTransform = (x: number, y: number) => {
        if (knobRef.current) {
          knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }
      };

      if (!isVisible) {
        vectorRef.current = { x: 0, y: 0 };
        applyKnobTransform(0, 0);
        setIsDragging(false);
        return;
      }
      const el = padRef.current;
      if (!el) return;

      const updateFromClient = (clientX: number, clientY: number) => {
        const dx = clientX - centerRef.current.x;
        const dy = clientY - centerRef.current.y;
        const dist = Math.hypot(dx, dy);
        const clampedDist = Math.min(MAX_RADIUS, dist);
        const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
        const kx = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
        const ky = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;

        // 드래그 중 60~120Hz React setState 대신 DOM GPU transform 직접 갱신
        applyKnobTransform(kx, ky);
        const normMag = clampedDist / MAX_RADIUS;
        if (normMag < 0.1) {
          vectorRef.current = { x: 0, y: 0 };
        } else {
          vectorRef.current = {
            x: Number((kx / MAX_RADIUS).toFixed(4)),
            y: Number((-ky / MAX_RADIUS).toFixed(4)),
          };
        }
      };

      const resetStick = () => {
        activeTouchIdRef.current = null;
        isMouseDraggingRef.current = false;
        vectorRef.current = { x: 0, y: 0 };
        applyKnobTransform(0, 0);
        setIsDragging(false);
      };

      const onTouchStart = (e: TouchEvent) => {
        if (activeTouchIdRef.current !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = el.getBoundingClientRect();
        centerRef.current = {
          x: rect.left + rect.width * 0.5,
          y: rect.top + rect.height * 0.5,
        };
        activeTouchIdRef.current = t.identifier;
        setIsDragging(true);
        updateFromClient(t.clientX, t.clientY);
      };

      const onTouchMove = (e: TouchEvent) => {
        if (activeTouchIdRef.current === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === activeTouchIdRef.current) {
            e.preventDefault();
            e.stopPropagation();
            updateFromClient(t.clientX, t.clientY);
            break;
          }
        }
      };

      const onTouchEnd = (e: TouchEvent) => {
        if (activeTouchIdRef.current === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === activeTouchIdRef.current) {
            e.preventDefault();
            e.stopPropagation();
            resetStick();
            break;
          }
        }
      };

      const onMouseDown = (e: MouseEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = el.getBoundingClientRect();
        centerRef.current = {
          x: rect.left + rect.width * 0.5,
          y: rect.top + rect.height * 0.5,
        };
        isMouseDraggingRef.current = true;
        setIsDragging(true);
        updateFromClient(e.clientX, e.clientY);
      };

      const onMouseMove = (e: MouseEvent) => {
        if (!isMouseDraggingRef.current) return;
        e.preventDefault();
        updateFromClient(e.clientX, e.clientY);
      };

      const onMouseUp = () => {
        if (!isMouseDraggingRef.current) return;
        resetStick();
      };

      el.addEventListener('touchstart', onTouchStart, { passive: false });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd, { passive: false });
      window.addEventListener('touchcancel', onTouchEnd, { passive: false });
      el.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('blur', resetStick);

      return () => {
        el.removeEventListener('touchstart', onTouchStart);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchcancel', onTouchEnd);
        el.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('blur', resetStick);
        resetStick();
      };
    }, [isVisible, vectorRef]);

    if (!isVisible) return null;

    return (
      <div
        className={`mobile-joystick-zone absolute bottom-[124px] left-4 sm:bottom-6 sm:left-6 z-30 flex items-end gap-2.5 select-none ${className}`}
        style={{ touchAction: 'none' }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Circular Virtual Joystick Pad */}
        <div
          ref={padRef}
          role="application"
          aria-label="이동 조이스틱"
          style={{ touchAction: 'none' }}
          className={`relative w-28 h-28 rounded-full border-2 flex items-center justify-center shadow-lg transition-colors ${
            isDragging
              ? 'bg-[#fffaf2]/80 border-[#7c4f24]'
              : 'bg-[#fffaf2]/65 border-[#c7a57a]/90'
          }`}
        >
          {/* Subtle inner guide ring */}
          <div className="absolute inset-3 rounded-full border border-[#b59164]/35 pointer-events-none" />

          {/* Directional indicator arrows */}
          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] text-[#7c4f24]/60 pointer-events-none leading-none">
            ▲
          </span>
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] text-[#7c4f24]/60 pointer-events-none leading-none">
            ▼
          </span>
          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] text-[#7c4f24]/60 pointer-events-none leading-none">
            ◀
          </span>
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-[#7c4f24]/60 pointer-events-none leading-none">
            ▶
          </span>

          {/* Movable Circular Thumb Knob (DOM ref GPU transform) */}
          <div
            ref={knobRef}
            style={{
              transform: 'translate3d(0px, 0px, 0)',
              transition: isDragging ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
              willChange: 'transform',
            }}
            className="w-12 h-12 rounded-full bg-gradient-to-br from-[#9e6835] to-[#693f1a] border-2 border-[#fff7e8] shadow-md pointer-events-none flex items-center justify-center"
          >
            <div className="w-4 h-4 rounded-full bg-white/25" />
          </div>
        </div>

        {/* Compact Circular Jump Button (onPointerDown 단일 핸들러로 터치 중복 점프 방지) */}
        {onJump && (
          <button
            type="button"
            aria-label="점프"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onJump();
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="w-11 h-11 rounded-full bg-[#fffaf2]/80 active:bg-[#7c4f24] active:text-[#fff9e6] text-[#5e3a19] border-2 border-[#c7a57a]/90 shadow-md text-[11px] font-bold flex items-center justify-center active:scale-95 transition-transform"
          >
            점프
          </button>
        )}
      </div>
    );
  }
);
MobileJoystickPad.displayName = 'MobileJoystickPad';
