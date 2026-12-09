import type { Color } from "../../lib/chess";
import { formatClock } from "../../lib/chesscom/pgn";
import { Avatar, Tag } from "../ui";

/** Regional-indicator flag. Windows may fall back to two letters, which is fine. */
export function countryFlag(code?: string): string | undefined {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return undefined;
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)
  );
}

export function playerInitials(name: string): string {
  const initials = name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "??";
}

interface PlayerStripProps {
  color: Color;
  name: string;
  rating?: number;
  countryCode?: string;
  avatar?: string;
  clock?: number | null;
  showClock?: boolean;
  active?: boolean;
  isYou?: boolean;
}

/** Row displayed above and below the board, with an optional `%clk` clock. */
export function PlayerStrip({
  color,
  name,
  rating,
  countryCode,
  avatar,
  clock,
  showClock = false,
  active = false,
  isYou = false,
}: PlayerStripProps) {
  const flag = countryFlag(countryCode);
  return (
    <div className="flex h-[38px] items-center justify-between gap-2 px-0.5">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar initials={playerInitials(name)} dark={color === "b"} size={28} image={avatar} ring={isYou} />
        <span className="truncate text-[11.5px] font-bold text-[#dbe6e0]">{name}</span>
        {isYou && (
          <Tag tone="green" className="!px-1.5 !py-[2px] !text-[9.5px]">
            Vous
          </Tag>
        )}
        {flag && <span className="text-[11px] leading-none">{flag}</span>}
        {rating !== undefined && (
          <span className="font-mono text-[9px] text-[#75877d]">({rating.toLocaleString("fr-FR")})</span>
        )}
        {active && (
          <span className="hidden items-center gap-1 rounded border border-[#315244] bg-[#13251c] px-1.5 py-[2px] text-[9.5px] font-semibold text-[#84cfa8] sm:flex">
            <span className="pulse-dot h-1 w-1 rounded-full bg-[#65e6a4]" /> Au trait
          </span>
        )}
      </div>
      {showClock && (
        <span className="flex h-[24px] min-w-[58px] shrink-0 items-center justify-center rounded-[5px] border border-[#3b4a43] bg-[#1d2924] px-2 font-mono text-[11px] font-semibold text-[#dbe6df]">
          {formatClock(clock ?? null)}
        </span>
      )}
    </div>
  );
}

/** Compact player header used by the summary table. */
export function PlayerChip({
  name,
  rating,
  countryCode,
  avatar,
  isYou,
  active,
}: {
  name: string;
  rating?: number;
  countryCode?: string;
  avatar?: string;
  isYou?: boolean;
  active?: boolean;
}) {
  const flag = countryFlag(countryCode);
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <span className="w-full truncate text-center text-[9.5px] font-bold text-[#dfe9e3]">{name}</span>
      <span
        className={`inline-flex rounded-md p-0.5 ${
          active ? "bg-[#65e6a4]/20 ring-1 ring-[#65e6a4]/70" : "bg-white/[0.03]"
        }`}
      >
        <Avatar initials={playerInitials(name)} size={42} image={avatar} />
      </span>
      <span className="flex items-center gap-1 text-[10px] text-[#7f9188]">
        {flag && <span className="text-[9px] leading-none">{flag}</span>}
        {rating !== undefined ? `${rating.toLocaleString("fr-FR")}` : "—"}
        {isYou && <span className="font-semibold text-[#65e6a4]">· vous</span>}
      </span>
    </div>
  );
}
