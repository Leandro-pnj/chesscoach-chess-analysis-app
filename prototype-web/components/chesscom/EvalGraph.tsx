import { useEffect, useRef, useState } from "react";
import { evalToPercent } from "../../lib/chess";
import type { EvalPoint } from "../../lib/chesscom/types";

interface EvalGraphProps {
  series: EvalPoint[];
  currentPly?: number;
  keyPlies?: number[];
  onSeek?: (ply: number) => void;
  labelForPly?: (ply: number) => string | undefined;
  placeholder?: boolean;
  className?: string;
  height?: number;
  showCursor?: boolean;
}

/**
 * White-area evaluation graph, matching the Chess.com review: the filled area
 * is the white advantage, orange dots mark the notable moves and a vertical
 * cursor follows the displayed ply.
 */
export default function EvalGraph({
  series,
  currentPly = 0,
  keyPlies = [],
  onSeek,
  labelForPly,
  placeholder = false,
  className = "",
  height = 64,
  showCursor = true,
}: EvalGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hoverPly, setHoverPly] = useState<number | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(120, element.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const count = series.length;
  const maxIndex = Math.max(1, count - 1);
  const xForIndex = (index: number) => (index / maxIndex) * width;
  const yForCp = (cp: number) => {
    const percent = evalToPercent(cp);
    return height - (percent / 100) * height;
  };
  const indexForPly = (ply: number) => {
    const found = series.findIndex((point) => point.ply === ply);
    return found >= 0 ? found : Math.max(0, Math.min(count - 1, ply));
  };
  const plyForIndex = (index: number) => series[index]?.ply ?? index;

  const pointerPly = (clientX: number): number | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !count) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const index = Math.round(ratio * maxIndex);
    return plyForIndex(index);
  };

  const handleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onSeek || placeholder) return;
    const ply = pointerPly(event.clientX);
    setHoverPly(ply);
  };

  const handleSeek = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onSeek || placeholder) return;
    const ply = pointerPly(event.clientX);
    if (ply !== null) onSeek(ply);
  };

  const hoverIndex = hoverPly === null ? -1 : indexForPly(hoverPly);
  const cursorIndex = indexForPly(currentPly);
  const cursorPly = plyForIndex(cursorIndex);
  const cursorX = xForIndex(cursorIndex);
  const hoverX = hoverIndex >= 0 ? xForIndex(hoverIndex) : null;
  const label = hoverPly !== null ? labelForPly?.(hoverPly) : undefined;

  if (placeholder || !count) {
    return (
      <div
        className={`relative overflow-hidden rounded-md border border-[#2b3632] bg-[#101614] ${className}`}
        style={{ height }}
      >
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#e9e8dd]/18 to-transparent" />
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#6f7b72]/45" />
        <div className="absolute inset-0 flex items-center justify-center gap-1.5 text-[9px] font-semibold text-[#7d9187]">
          Évaluation après le bilan
        </div>
      </div>
    );
  }

  const points = series.map((point, index) => ({
    x: xForIndex(index),
    y: yForCp(point.cp),
  }));
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const keyDots = keyPlies
    .map((ply) => {
      const index = indexForPly(ply);
      const point = points[index];
      return point ? { x: point.x, y: Math.max(3, point.y - 4), ply } : null;
    })
    .filter((dot): dot is { x: number; y: number; ply: number } => Boolean(dot));

  return (
    <div
      ref={containerRef}
      className={`relative touch-none overflow-hidden rounded-md border border-[#2b3632] bg-[#101614] ${
        onSeek ? "cursor-crosshair" : ""
      } ${className}`}
      style={{ height }}
      onPointerMove={handleMove}
      onPointerLeave={() => setHoverPly(null)}
      onPointerDown={handleSeek}
      role={onSeek ? "slider" : undefined}
      tabIndex={onSeek ? 0 : undefined}
      aria-label="Graphique d'évaluation de la partie"
      aria-valuemin={onSeek ? 0 : undefined}
      aria-valuemax={onSeek ? count - 1 : undefined}
      aria-valuenow={onSeek ? cursorPly : undefined}
      onKeyDown={(event) => {
        if (!onSeek) return;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          onSeek(Math.max(0, cursorPly - 1));
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          onSeek(Math.min(count - 1, cursorPly + 1));
        }
        if (event.key === "Home") {
          event.preventDefault();
          onSeek(0);
        }
        if (event.key === "End") {
          event.preventDefault();
          onSeek(plyForIndex(count - 1));
        }
      }}
    >
      <svg width={width} height={height} className="block" aria-hidden="true">
        <path d={area} fill="#f1f0e6" opacity="0.94" />
        <path d={line} fill="none" stroke="#fbfaf2" strokeWidth="1.4" />
        {keyDots.map((dot) => (
          <g key={`key-${dot.ply}`}>
            <circle cx={dot.x} cy={dot.y} r="3.4" fill="#101614" opacity="0.9" />
            <circle cx={dot.x} cy={dot.y} r="2.2" fill="#f0a04b" />
          </g>
        ))}
        {hoverX !== null && (
          <line x1={hoverX} y1="0" x2={hoverX} y2={height} stroke="#d8ddd5" strokeWidth="1" opacity="0.45" />
        )}
        {showCursor && (
          <>
            <line x1={cursorX} y1="0" x2={cursorX} y2={height} stroke="#65e6a4" strokeWidth="2" opacity="0.95" />
            <circle cx={cursorX} cy={Math.max(3, points[cursorIndex]?.y ?? height / 2)} r="2.6" fill="#65e6a4" />
          </>
        )}
      </svg>
      {hoverPly !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded border border-[#3a4640] bg-[#0a0f0d]/95 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#dbe6df] shadow-lg"
          style={{ left: Math.max(34, Math.min(width - 34, hoverX ?? 0)) }}
        >
          {label ?? `Coup ${Math.ceil(hoverPly / 2)}`}
        </div>
      )}
    </div>
  );
}
