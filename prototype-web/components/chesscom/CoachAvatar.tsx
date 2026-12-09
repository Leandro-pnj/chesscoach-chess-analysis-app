import { useId } from "react";

/**
 * Local coach portrait. It is an inline SVG so the app ships without an extra
 * image asset and works fully offline.
 */
export default function CoachAvatar({
  size = 64,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/[:]/g, "");
  const clip = `${uid}-clip`;
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={`shrink-0 rounded-full ${className}`}
      role="img"
      aria-label="Coach ChessCoach"
    >
      <title>Coach ChessCoach</title>
      <defs>
        <clipPath id={clip}>
          <circle cx="48" cy="48" r="46" />
        </clipPath>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e9e2d4" />
          <stop offset="100%" stopColor="#cfc4b2" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <circle cx="48" cy="48" r="46" fill={`url(#${uid}-bg)`} />
        {/* Sweater */}
        <path d="M10 96c2-17 13-27 28-30h20c15 3 26 13 28 30Z" fill="#2f5c48" />
        <path d="M38 66h20l-3 14H41Z" fill="#264d3c" />
        {/* Neck */}
        <path d="M40 55h16v15c0 4-3 6-8 6s-8-2-8-6Z" fill="#d9a47d" />
        {/* Ears */}
        <ellipse cx="28.5" cy="47" rx="4.5" ry="6" fill="#e0ad85" />
        <ellipse cx="67.5" cy="47" rx="4.5" ry="6" fill="#e0ad85" />
        {/* Face */}
        <ellipse cx="48" cy="45" rx="19.5" ry="22.5" fill="#e8b78f" />
        {/* Hair */}
        <path
          d="M28 42c-1-13 7-23 20-23s21 10 20 23c-3-8-8-12-14-12-4 0-6 2-12 3-5 1-10 3-14 9Z"
          fill="#6d4c38"
        />
        <path d="M28 40c-2 4-3 9-2 13l4-3Z" fill="#6d4c38" />
        <path d="M68 40c2 4 3 9 2 13l-4-3Z" fill="#6d4c38" />
        {/* Brows */}
        <path d="M35 38c3-2 7-2 9 0" stroke="#5e4030" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M52 38c3-2 7-2 9 0" stroke="#5e4030" strokeWidth="2" fill="none" strokeLinecap="round" />
        {/* Eyes */}
        <circle cx="39.5" cy="43.5" r="1.8" fill="#33261e" />
        <circle cx="56.5" cy="43.5" r="1.8" fill="#33261e" />
        {/* Glasses */}
        <rect x="33" y="39.5" width="13" height="9" rx="3" fill="none" stroke="#3a2f27" strokeWidth="1.7" />
        <rect x="50" y="39.5" width="13" height="9" rx="3" fill="none" stroke="#3a2f27" strokeWidth="1.7" />
        <path d="M46 43.5h4" stroke="#3a2f27" strokeWidth="1.7" />
        <path d="M33 42h-4" stroke="#3a2f27" strokeWidth="1.7" />
        <path d="M63 42h4" stroke="#3a2f27" strokeWidth="1.7" />
        {/* Nose */}
        <path d="M48 45c-1 3-1.5 5-2.5 6.5 1.5 1 3.5 1 5 0" stroke="#c98e68" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        {/* Beard */}
        <path
          d="M29 48c0 15 8 26 19 26s19-11 19-26c-3 9-9 13-19 13S32 57 29 48Z"
          fill="#7a5640"
        />
        <path d="M36 58c3 5 7 8 12 8s9-3 12-8c-2 7-6 11-12 11s-10-4-12-11Z" fill="#694833" />
        {/* Mouth */}
        <path d="M43 60c3 2 7 2 10 0" stroke="#f2d6c2" strokeWidth="2" fill="none" strokeLinecap="round" />
        {/* Highlight */}
        <path d="M33 31c4-7 10-10 17-10" stroke="#f3e6d6" strokeWidth="2" opacity="0.28" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
