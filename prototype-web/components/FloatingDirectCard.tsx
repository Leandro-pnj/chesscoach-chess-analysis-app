import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import DirectCard from "./DirectCard";
import type { DirectCardModel } from "../lib/direct/card";

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const RATIO = 16 / 9;
const MIN_WIDTH = 240;
const MAX_WIDTH = 720;

function initialRect(): Rect {
  if (typeof window === "undefined") {
    return { left: 16, top: 72, width: 340, height: 340 / RATIO };
  }
  const width = Math.min(340, Math.max(MIN_WIDTH, window.innerWidth - 24));
  const height = width / RATIO;
  return {
    left: Math.max(12, window.innerWidth - width - 16),
    top: Math.max(12, window.innerHeight - height - 96),
    width,
    height,
  };
}

/**
 * Internal fallback when Document PiP is unavailable (or refused): the card
 * stays visible inside the app, can be dragged anywhere and resized from its
 * bottom-right corner. It is never closed when the board disappears.
 */
export default function FloatingDirectCard({ model }: { model: DirectCardModel }) {
  const [rect, setRect] = useState<Rect>(initialRect);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    left: number;
    top: number;
  } | null>(null);
  const resizeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    const onWindowResize = () => {
      setRect((current) => {
        const maxWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, window.innerWidth - 16));
        const width = Math.min(current.width, maxWidth);
        const height = width / RATIO;
        return {
          width,
          height,
          left: Math.min(Math.max(8, current.left), Math.max(8, window.innerWidth - width - 8)),
          top: Math.min(Math.max(8, current.top), Math.max(8, window.innerHeight - height - 8)),
        };
      });
    };
    window.addEventListener("resize", onWindowResize);
    return () => window.removeEventListener("resize", onWindowResize);
  }, []);

  const onDragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an optimisation, dragging still works without it.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
    };
  };

  const onDragMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    setRect((current) => ({
      ...current,
      left: Math.min(maxLeft, Math.max(0, drag.left + event.clientX - drag.startX)),
      top: Math.min(maxTop, Math.max(0, drag.top + event.clientY - drag.startY)),
    }));
  };

  const onDragEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
  };

  const onResizeStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional.
    }
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: rect.width,
    };
  };

  const onResizeMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const delta = Math.max(
      event.clientX - resize.startX,
      (event.clientY - resize.startY) * RATIO
    );
    setRect((current) => {
      const maxWidth = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, window.innerWidth - current.left - 8)
      );
      const maxHeight = Math.max(135, window.innerHeight - current.top - 8);
      const width = Math.min(maxWidth, maxHeight * RATIO, Math.max(MIN_WIDTH, resize.width + delta));
      const height = width / RATIO;
      return { ...current, width, height };
    });
  };

  const onResizeEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (resizeRef.current?.pointerId !== event.pointerId) return;
    resizeRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Meilleur coup en direct"
      className="fixed z-[80] overflow-hidden rounded-2xl border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        background: "#0b1114",
        touchAction: "none",
      }}
    >
      <div
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        className="absolute inset-0 cursor-move"
        style={{ touchAction: "none" }}
      >
        <DirectCard model={model} />
      </div>
      <button
        type="button"
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        aria-label="Redimensionner la carte PiP"
        title="Redimensionner"
        className="absolute bottom-0 right-0 z-10 flex h-6 w-6 cursor-nwse-resize items-center justify-center rounded-tl-md bg-black/35 text-white/80 hover:bg-black/55"
        style={{ touchAction: "none" }}
      >
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path
            d="M11 5 5 11M11 9 9 11"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}
