import { BookOpen, Check, Star, ThumbsUp, X } from "lucide-react";
import type { Classification } from "../lib/engine/classify";

/**
 * Chess.com-style glyphs. Best, Excellent, Good, Book and Miss use real icons;
 * the notation categories keep their typographic symbols.
 */
export function ClassificationGlyph({
  classification,
  size = 9,
}: {
  classification: Classification;
  size?: number;
}) {
  switch (classification.key) {
    case "best":
      return <Star size={size} strokeWidth={2.2} fill="currentColor" />;
    case "excellent":
      return <ThumbsUp size={size} strokeWidth={2.2} fill="currentColor" />;
    case "good":
      return <Check size={size} strokeWidth={3.2} />;
    case "book":
      return <BookOpen size={size} strokeWidth={2.2} />;
    case "missed":
      return <X size={size} strokeWidth={3.2} />;
    default:
      return (
        <span className="font-mono text-[9.5px] font-extrabold leading-none">{classification.short}</span>
      );
  }
}

/** Same glyphs, rendered as native SVG children for the board overlay. */
export function ClassificationGlyphSvg({
  classification,
  x,
  y,
  size = 26,
}: {
  classification: Classification;
  x: number;
  y: number;
  size?: number;
}) {
  const props = {
    x: x - size / 2,
    y: y - size / 2,
    width: size,
    height: size,
    color: "#ffffff",
    strokeWidth: 2.2,
  };

  switch (classification.key) {
    case "best":
      return <Star {...props} fill="#ffffff" />;
    case "excellent":
      return <ThumbsUp {...props} fill="#ffffff" />;
    case "good":
      return <Check {...props} strokeWidth={3.4} />;
    case "book":
      return <BookOpen {...props} />;
    case "missed":
      return <X {...props} strokeWidth={3.4} />;
    default:
      return (
        <text
          x={x}
          y={y + 1}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={classification.short.length > 1 ? size * 0.78 : size * 0.92}
          fontWeight={800}
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fill="#ffffff"
        >
          {classification.short}
        </text>
      );
  }
}

/**
 * Small classification pill used on suggestions, history and the played move.
 * Colors come from the classification itself so every view stays consistent.
 */
export function ClassificationBadge({
  classification,
  showLabel = false,
  className = "",
}: {
  classification: Classification;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-[1px] text-[10px] font-bold leading-none ${className}`}
      style={{
        color: classification.color,
        backgroundColor: classification.bg,
        borderColor: classification.border,
      }}
      title={`${classification.label} · ${classification.detail}`}
    >
      <span
        className="inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: classification.iconBg, color: "#ffffff" }}
      >
        <ClassificationGlyph classification={classification} size={9} />
      </span>
      {showLabel && <span className="font-sans">{classification.label}</span>}
    </span>
  );
}

export function ClassificationDot({ classification }: { classification?: Classification }) {
  if (!classification) return null;
  return (
    <span
      className="inline-block h-[5px] w-[5px] shrink-0 rounded-full"
      style={{ backgroundColor: classification.color }}
      title={`${classification.label} · ${classification.detail}`}
    />
  );
}
