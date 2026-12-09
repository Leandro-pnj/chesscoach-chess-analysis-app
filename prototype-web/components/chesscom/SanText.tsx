import type { Color } from "../../lib/chess";

/**
 * SAN with a real piece figurine for the moving piece, like Chess.com.
 * Castling and pawn moves keep their plain notation.
 */
export default function SanText({ san, color }: { san: string; color: Color }) {
  const leading = san.match(/^([NBRQK])(.*)$/);
  if (!leading) return <span>{san}</span>;
  const [, piece, rest] = leading;
  return (
    <span className="inline-flex min-w-0 items-center gap-[2px]">
      <img
        src={`/pieces/${color}${piece}.svg`}
        alt={piece}
        className="h-[11px] w-[11px] shrink-0 opacity-90"
        draggable={false}
      />
      <span className="truncate">{rest}</span>
    </span>
  );
}
