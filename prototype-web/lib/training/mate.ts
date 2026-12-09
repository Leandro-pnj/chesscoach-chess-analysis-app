import { Chess, type Move } from "chess.js";

export interface MateMove {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
}

export interface MatePuzzle {
  id: string;
  fen: string;
  /** Number of attacker moves needed to mate. */
  moves: 1 | 2 | 3 | 4;
  solution: MateMove;
  /**
   * Complete forced line (attacker, defender, attacker, ...) ending in mate.
   * Mate-in-3 and mate-in-4 puzzles use it because the exhaustive solver is too
   * slow to run in the browser; mate-in-1 and mate-in-2 puzzles can omit it and
   * are validated live by the solver.
   */
  line?: MateMove[];
  /** Material used to build the puzzle, for the label. */
  material: "Dame" | "Tour" | "Deux tours" | "Dame et tour";
}

function toMateMove(move: Move): MateMove {
  return {
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    san: move.san,
    uci: `${move.from}${move.to}${move.promotion ?? ""}`,
  };
}

function playMove(fen: string, move: { from: string; to: string; promotion?: string }): Chess | null {
  try {
    const game = new Chess(fen);
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
    return game;
  } catch {
    return null;
  }
}

function legalMoves(fen: string): Move[] {
  try {
    return new Chess(fen).moves({ verbose: true });
  } catch {
    return [];
  }
}

/**
 * True when the side that is *not* to move is in check. Such a position is
 * illegal (the previous move left a king in check), yet chess.js still lists
 * king captures as legal moves. Every solver entry point rejects it so an
 * illegal puzzle can never validate by "capturing" the king.
 */
export function opponentInCheck(fen: string): boolean {
  const parts = fen.split(" ");
  if (parts.length < 2) return true;
  const flipped = [
    parts[0],
    parts[1] === "b" ? "w" : "b",
    ...parts.slice(2),
  ].join(" ");
  try {
    return new Chess(flipped).isCheck();
  } catch {
    return true;
  }
}

/**
 * True when the side to move can force checkmate in at most `moves` of its own
 * moves. The defender always picks the reply that avoids the mate, so every
 * legal reply must still lose.
 */
const MATE_CACHE_LIMIT = 250_000;
const mateCache = new Map<string, boolean>();

function mateCacheKey(fen: string, moves: number): string {
  // Castling and en-passant rights matter for legality; the move clocks do not.
  return `${fen.split(" ").slice(0, 4).join(" ")}|${moves}`;
}

export function hasMateIn(fen: string, moves: number): boolean {
  if (moves <= 0) return false;
  if (opponentInCheck(fen)) return false;
  const key = mateCacheKey(fen, moves);
  const cached = mateCache.get(key);
  if (cached !== undefined) return cached;
  const result = computeHasMateIn(fen, moves);
  if (mateCache.size >= MATE_CACHE_LIMIT) mateCache.clear();
  mateCache.set(key, result);
  return result;
}

function computeHasMateIn(fen: string, moves: number): boolean {
  const start = legalMoves(fen);
  for (const move of start) {
    const after = playMove(fen, move);
    if (!after) continue;
    if (after.isCheckmate()) return true;
    if (moves === 1) continue;
    const replies = after.moves({ verbose: true });
    if (!replies.length) continue; // stalemate
    let forced = true;
    for (const reply of replies) {
      const afterReply = playMove(after.fen(), reply);
      if (!afterReply || !hasMateIn(afterReply.fen(), moves - 1)) {
        forced = false;
        break;
      }
    }
    if (forced) return true;
  }
  return false;
}

/** First move that forces mate in at most `moves` attacker moves. */
export function findMateMove(fen: string, moves: number): MateMove | null {
  if (moves <= 0) return null;
  if (opponentInCheck(fen)) return null;
  for (const move of legalMoves(fen)) {
    const after = playMove(fen, move);
    if (!after) continue;
    if (after.isCheckmate()) return toMateMove(move);
    if (moves === 1) continue;
    const replies = after.moves({ verbose: true });
    if (!replies.length) continue;
    let forced = true;
    for (const reply of replies) {
      const afterReply = playMove(after.fen(), reply);
      if (!afterReply || !hasMateIn(afterReply.fen(), moves - 1)) {
        forced = false;
        break;
      }
    }
    if (forced) return toMateMove(move);
  }
  return null;
}

/** True when playing `move` keeps a forced mate in at most `moves` moves. */
export function moveForcesMate(
  fen: string,
  move: { from: string; to: string; promotion?: string },
  moves: number
): boolean {
  if (opponentInCheck(fen)) return false;
  const after = playMove(fen, move);
  if (!after) return false;
  if (after.isCheckmate()) return true;
  if (moves <= 1) return false;
  const replies = after.moves({ verbose: true });
  if (!replies.length) return false;
  return replies.every((reply) => {
    const afterReply = playMove(after.fen(), reply);
    return Boolean(afterReply && hasMateIn(afterReply.fen(), moves - 1));
  });
}

/** A legal reply for the defender. Every reply loses when the mate is forced. */
export function defenderReply(fen: string, random: () => number = Math.random): MateMove | null {
  const replies = legalMoves(fen);
  if (!replies.length) return null;
  const index = Math.min(replies.length - 1, Math.floor(random() * replies.length));
  return toMateMove(replies[index]);
}

/** Apply a SAN move to a FEN and return the new FEN, or null when illegal. */
export function fenAfterSan(fen: string, san: string): string | null {
  try {
    const game = new Chess(fen);
    const move = game.move(san);
    return move ? game.fen() : null;
  } catch {
    return null;
  }
}

interface Placement {
  piece: "q" | "r";
  square: string;
}

const FILES = "abcdefgh";

function randomSquare(random: () => number): string {
  return `${FILES[Math.floor(random() * 8)]}${1 + Math.floor(random() * 8)}`;
}

function fileOf(square: string): number {
  return square.charCodeAt(0) - 97;
}

function rankOf(square: string): number {
  return Number(square[1]) - 1;
}

function adjacent(a: string, b: string): boolean {
  return Math.abs(fileOf(a) - fileOf(b)) <= 1 && Math.abs(rankOf(a) - rankOf(b)) <= 1;
}

function buildFen(whiteKing: string, blackKing: string, pieces: Placement[]): string {
  const board: string[][] = Array.from({ length: 8 }, () => Array(8).fill(""));
  board[rankOf(whiteKing)][fileOf(whiteKing)] = "K";
  board[rankOf(blackKing)][fileOf(blackKing)] = "k";
  for (const { piece, square } of pieces) {
    board[rankOf(square)][fileOf(square)] = piece.toUpperCase();
  }
  const rows = board
    .slice()
    .reverse()
    .map((row) => {
      let text = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty += 1;
          continue;
        }
        if (empty) {
          text += empty;
          empty = 0;
        }
        text += cell;
      }
      if (empty) text += empty;
      return text;
    });
  return `${rows.join("/")} w - - 0 1`;
}

/**
 * Generate a small mate puzzle from a K+Q / K+R / K+2R vs K endgame. The
 * position is guaranteed to have a forced mate in exactly `moves`, with the
 * strong side to move and the lone king not already in check.
 */
export function generateMatePuzzle(
  moves: 1 | 2,
  random: () => number = Math.random,
  attempts = 600
): MatePuzzle | null {
  const materials: Array<{ label: MatePuzzle["material"]; pieces: Array<"q" | "r"> }> = [
    { label: "Dame", pieces: ["q"] },
    { label: "Tour", pieces: ["r"] },
    { label: "Deux tours", pieces: ["r", "r"] },
    { label: "Dame et tour", pieces: ["q", "r"] },
  ];

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const material = materials[Math.floor(random() * materials.length)];
    const whiteKing = randomSquare(random);
    let blackKing = randomSquare(random);
    if (adjacent(whiteKing, blackKing)) continue;
    if (whiteKing === blackKing) continue;

    const used = new Set([whiteKing, blackKing]);
    const pieces: Placement[] = [];
    let valid = true;
    for (const piece of material.pieces) {
      let square = randomSquare(random);
      let guard = 0;
      while (used.has(square) && guard < 40) {
        square = randomSquare(random);
        guard += 1;
      }
      if (used.has(square)) {
        valid = false;
        break;
      }
      used.add(square);
      pieces.push({ piece, square });
    }
    if (!valid) continue;

    const fen = buildFen(whiteKing, blackKing, pieces);
    let game: Chess;
    try {
      game = new Chess(fen);
    } catch {
      continue;
    }
    // The lone king cannot already be in check when it is White's turn.
    if (game.isCheck()) continue;
    if (opponentInCheck(fen)) continue;
    if (!hasMateIn(fen, moves)) continue;
    if (moves > 1 && hasMateIn(fen, moves - 1)) continue;
    const solution = findMateMove(fen, moves);
    if (!solution) continue;
    return {
      id: `${moves}-${fen}`,
      fen,
      moves,
      solution,
      material: material.label,
    };
  }
  return null;
}

export function generateMateSet(
  count = 8,
  random: () => number = Math.random
): MatePuzzle[] {
  const puzzles: MatePuzzle[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < count; index += 1) {
    const moves: 1 | 2 = index % 2 === 0 ? 1 : 2;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const puzzle = generateMatePuzzle(moves, random);
      if (!puzzle || seen.has(puzzle.fen)) continue;
      seen.add(puzzle.fen);
      puzzles.push(puzzle);
      break;
    }
  }
  return puzzles;
}
