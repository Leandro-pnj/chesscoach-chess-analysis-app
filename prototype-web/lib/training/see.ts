import { Chess, type Move } from "chess.js";
import { PIECE_VALUES, type Color, type PieceType } from "../chess";

export interface SeeMove {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
  captured: PieceType;
  /**
   * Net material gain, in centipawns, from the point of view of the side that
   * plays the move. Positive means the exchange wins material.
   */
  gain: number;
}

function valueOf(piece: PieceType): number {
  return PIECE_VALUES[piece] ?? 0;
}

function promotionValue(move: Move): number {
  if (!move.promotion) return 0;
  return valueOf(move.promotion as PieceType) - valueOf("p");
}

/**
 * Drop the half-move and full-move counters: they do not change the legal
 * moves of a static exchange, and normalising them makes the cache effective
 * across transpositions.
 */
function normalizeFen(fen: string): string {
  const parts = fen.split(" ");
  return parts.length >= 4 ? `${parts.slice(0, 4).join(" ")} 0 1` : fen;
}

/**
 * Best net gain for `side` from capturing on `target`, assuming both sides
 * always choose the best capture (or decline to capture). The recursion is
 * driven by chess.js legal moves, so pins, checks and king safety are handled
 * by the rules engine rather than approximated.
 */
function exchangeValue(
  fen: string,
  target: string,
  side: Color,
  cache: Map<string, number>
): number {
  const normalized = normalizeFen(fen);
  const key = `${normalized}|${target}|${side}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  let game: Chess;
  try {
    game = new Chess(normalized);
  } catch {
    cache.set(key, 0);
    return 0;
  }
  if (game.turn() !== side) {
    cache.set(key, 0);
    return 0;
  }

  const captures = game
    .moves({ verbose: true })
    .filter((move) => move.to === target && Boolean(move.captured));

  // Declining the exchange is always possible.
  let best = 0;
  for (const capture of captures) {
    try {
      game.move({ from: capture.from, to: capture.to, promotion: capture.promotion });
    } catch {
      continue;
    }
    const gain =
      valueOf(capture.captured as PieceType) +
      promotionValue(capture) -
      exchangeValue(game.fen(), target, game.turn(), cache);
    game.undo();
    if (gain > best) best = gain;
  }

  cache.set(key, best);
  return best;
}

/**
 * Static exchange evaluation of `from -> to`.
 *
 * Returns null when the move is illegal or does not capture anything. The
 * result is a static estimate: it follows every legal recapture on the target
 * square, but deliberately ignores non-capture tactics such as mates, forks or
 * discovered attacks. It is used to *detect* and *validate* material-winning
 * captures, never to claim that a position is won.
 */
export function seeGain(
  fen: string,
  from: string,
  to: string,
  promotion?: string
): SeeMove | null {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }

  let move: Move;
  try {
    const played = game.move({ from, to, promotion: promotion ?? "q" });
    if (!played) return null;
    move = played;
  } catch {
    return null;
  }
  if (!move.captured) return null;

  const capturedValue = valueOf(move.captured as PieceType);
  const recapture = exchangeValue(game.fen(), to, game.turn(), new Map());
  return {
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    san: move.san,
    uci: `${move.from}${move.to}${move.promotion ?? ""}`,
    captured: move.captured as PieceType,
    gain: capturedValue + promotionValue(move) - recapture,
  };
}

/**
 * Every legal capture in the position, with its SEE gain, best first.
 * Useful to build a puzzle from a real game position.
 */
export function winningCaptures(fen: string): SeeMove[] {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return [];
  }
  if (game.isGameOver()) return [];
  const seen = new Set<string>();
  const result: SeeMove[] = [];
  for (const move of game.moves({ verbose: true })) {
    if (!move.captured) continue;
    const key = `${move.from}${move.to}${move.promotion ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const evaluation = seeGain(fen, move.from, move.to, move.promotion);
    if (evaluation) result.push(evaluation);
  }
  result.sort((a, b) => b.gain - a.gain);
  return result;
}
