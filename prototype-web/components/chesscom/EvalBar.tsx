import { evalToPercent, formatEval, type Color } from "../../lib/chess";

/**
 * Thin vertical evaluation bar: the number is always White's point of view and
 * the white fill grows from the side of the board where White sits, so a
 * flipped board flips the bar. `cp = null` draws an empty track: nothing was
 * computed for this position, which is not the same thing as a balanced game.
 */
export default function ReviewEvalBar({
  cp,
  mate,
  bottomColor = "w",
  className = "",
}: {
  cp: number | null;
  mate?: number;
  bottomColor?: Color;
  className?: string;
}) {
  const percent = cp === null ? null : evalToPercent(cp);
  const label = cp === null ? "—" : formatEval(cp, true, mate);
  return (
    <div
      className={`flex w-[21px] shrink-0 select-none flex-col items-center ${className}`}
      role="img"
      aria-label={`Évaluation ${label}`}
    >
      <div className="relative w-[13px] flex-1 overflow-hidden rounded-[3px] border border-[#39423d] bg-[#1a201d] shadow-inner">
        {percent === null ? (
          <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#4a5b53]" />
        ) : (
          <div
            className={`absolute inset-x-0 ${bottomColor === "w" ? "bottom-0" : "top-0"} ${
              bottomColor === "w" ? "bg-gradient-to-t" : "bg-gradient-to-b"
            } from-[#d9d8ca] to-[#f4f3ea] transition-[height] duration-500 ease-out`}
            style={{ height: `${percent}%` }}
          />
        )}
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#39423d]/80" />
      </div>
      <span className="mt-1 font-mono text-[9px] font-semibold text-[#aab5ae]">{label}</span>
    </div>
  );
}
