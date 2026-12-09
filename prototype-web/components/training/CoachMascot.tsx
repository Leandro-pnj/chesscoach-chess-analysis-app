import { useId } from "react";

/**
 * Original coach mascot for « Jouer avec l'entraîneur »: Marcel, a cheerful
 * horse wearing a beret. Inline SVG so the app ships without extra assets
 * and works fully offline. Three poses follow the tone of the messages.
 */
export type MascotMood = "neutral" | "happy" | "worried";

export default function CoachMascot({
  mood = "neutral",
  size = 64,
  className = "",
}: {
  mood?: MascotMood;
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/[:]/g, "");
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={`shrink-0 rounded-full ${className}`}
      role="img"
      aria-label="Marcel, l'entraîneur"
    >
      <title>Marcel, l'entraîneur</title>
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c4a3c" />
          <stop offset="100%" stopColor="#152420" />
        </linearGradient>
      </defs>
      <circle cx="48" cy="48" r="47" fill={`url(#${uid}-bg)`} />
      {/* Mane behind the head */}
      <path d="M62 24c11 8 15 22 11 36-3-10-8-17-15-21l4-15Z" fill="#6d4a2f" />
      {/* Far ear */}
      <path d="M41 31l3-16 10 13-13 3Z" fill="#d9c193" />
      {/* Head */}
      <ellipse cx="49" cy="56" rx="24" ry="23" fill="#ecd9ae" />
      {/* Muzzle */}
      <ellipse cx="37" cy="64" rx="13" ry="10" fill="#f6eeda" />
      <circle cx="32.5" cy="63" r="1.7" fill="#b39b6d" />
      <circle cx="38.5" cy="66" r="1.7" fill="#b39b6d" />
      {/* Near ear */}
      <path d="M56 33l7-18 9 16-16 2Z" fill="#ecd9ae" />
      <path d="M60 30l4.5-11 5 10-9.5 1Z" fill="#d9c193" />
      {/* Beret */}
      <g transform="rotate(-7 50 22)">
        <ellipse cx="50" cy="23" rx="18.5" ry="6" fill="#5f8f4e" />
        <ellipse cx="50" cy="21.4" rx="14" ry="4.2" fill="#6da15a" />
        <circle cx="46.5" cy="15.5" r="2.2" fill="#4c7a3e" />
      </g>
      {/* Eyes */}
      {mood === "happy" ? (
        <>
          <path d="M41.5 48q3.5-4.5 7 0" stroke="#3c2d1a" strokeWidth="2.3" fill="none" strokeLinecap="round" />
          <path d="M59.5 46q3.5-4.5 7 0" stroke="#3c2d1a" strokeWidth="2.3" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="45" cy="47" r="2.5" fill="#3c2d1a" />
          <circle cx="63" cy="45.5" r="2.5" fill="#3c2d1a" />
        </>
      )}
      {mood === "worried" && (
        <>
          <path d="M40.5 41q4-3 8-1" stroke="#3c2d1a" strokeWidth="1.9" fill="none" strokeLinecap="round" />
          <path d="M59.5 39q4-2 8 1" stroke="#3c2d1a" strokeWidth="1.9" fill="none" strokeLinecap="round" />
          <path d="M72 50c2 3.2 2 5.4 0 6.4-2-1-2-3.2 0-6.4Z" fill="#9fd4e4" />
        </>
      )}
      {mood === "happy" && (
        <ellipse cx="56" cy="58" rx="4.2" ry="2.6" fill="#d99a7e" opacity="0.5" />
      )}
      {/* Mouth */}
      {mood === "happy" ? (
        <path d="M30 67.5q6 6.5 12.5 0.5" stroke="#3c2d1a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      ) : mood === "worried" ? (
        <ellipse cx="36" cy="70" rx="2.6" ry="3.3" fill="#3c2d1a" />
      ) : (
        <path d="M31 69q4.5 3 9.5 1" stroke="#8a6f4a" strokeWidth="1.9" fill="none" strokeLinecap="round" />
      )}
      {/* Head highlight */}
      <path d="M40 38c2-5 6-8 11-9" stroke="#f7ecd2" strokeWidth="2" opacity="0.35" fill="none" strokeLinecap="round" />
    </svg>
  );
}
