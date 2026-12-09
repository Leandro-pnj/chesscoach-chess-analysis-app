import type { Color } from "../chess";

/**
 * Mate helpers. Every value here comes from a Stockfish `score mate` line:
 * positive means the side to move forces mate, negative means it is mated.
 * A missing value is never treated as a forced mate.
 */

export interface MateReading {
  /** Number of moves until mate, always positive. */
  in: number;
  /** True when the side to move is the one delivering mate. */
  forSideToMove: boolean;
}

/** Read a UCI mate score without inventing a mate from a centipawn value. */
export function readMate(mate: number | undefined): MateReading | null {
  if (mate === undefined || !Number.isFinite(mate) || mate === 0) return null;
  return { in: Math.abs(Math.trunc(mate)), forSideToMove: mate > 0 };
}

/** True when `color` is the side delivering the forced mate. */
export function isMateForColor(reading: MateReading, turn: Color, color: Color): boolean {
  return turn === color ? reading.forSideToMove : !reading.forSideToMove;
}

export interface UserMateReading {
  /** Number of moves until mate, always positive. */
  in: number;
  /** True when the user is the side delivering mate. */
  forUser: boolean;
}

/**
 * Reinterpret a side-to-move mate score from the user's point of view. The
 * sign only says who mates relative to the side to move; when the opponent is
 * to move, a negative score is a forced mate for the user.
 */
export function readMateForUser(
  mate: number | undefined,
  turn: Color,
  userColor: Color
): UserMateReading | null {
  const reading = readMate(mate);
  if (!reading) return null;
  return { in: reading.in, forUser: isMateForColor(reading, turn, userColor) };
}

export type AdaptedMateStatus =
  | { kind: "keeps"; in: number }
  | { kind: "delays"; in: number }
  | { kind: "loses" }
  | { kind: "reversed"; in: number };

/**
 * Compare the adapted move with the optimal forced mate. A delayed mate is
 * treated as missing the optimal mate, as requested by the Chess.com-style
 * report; a mate for the opponent is kept distinct. Both scores come from the
 * same position, so they are interpreted against the same side to move.
 */
export function compareAdaptedMate(
  bestMate: number | undefined,
  adaptedMate: number | undefined,
  turn: Color,
  userColor: Color
): AdaptedMateStatus | null {
  const best = readMate(bestMate);
  if (!best || !isMateForColor(best, turn, userColor)) return null;

  const adapted = readMate(adaptedMate);
  if (!adapted) return { kind: "loses" };
  if (!isMateForColor(adapted, turn, userColor)) return { kind: "reversed", in: adapted.in };
  if (adapted.in <= best.in) return { kind: "keeps", in: adapted.in };
  return { kind: "delays", in: adapted.in };
}

/** Exact badge label: `Mat en 1 détecté`, `Mat en 3 détecté`. */
export function formatMateLabel(moves: number): string {
  return `Mat en ${moves} détecté`;
}

/** Exact label for a mate against the user, kept visually distinct. */
export function formatAdverseMateLabel(moves: number): string {
  return `Mat adverse en ${moves}`;
}

/** Natural French distance used inside comparison sentences. */
export function formatMateDistance(moves: number): string {
  return `${moves} coup${moves === 1 ? "" : "s"}`;
}
