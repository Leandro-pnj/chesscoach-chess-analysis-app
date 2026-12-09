import { Chess } from "chess.js";
import { moveFromFen } from "../chess";
import { historyFromPgn } from "../game";

export type TacticsOrigin = "reference" | "position";
/** 1 = easy, 2 = medium, 3 = hard. */
export type MateDifficulty = 1 | 2 | 3;

export interface TacticsPuzzle {
  id: string;
  fen: string;
  source: string;
  /** Where the position comes from, shown in the UI. */
  origin: TacticsOrigin;
  solution: {
    from: string;
    to: string;
    promotion?: string;
    san: string;
    uci: string;
  };
  difficulty: MateDifficulty;
}

export interface TacticsValidation {
  ok: boolean;
  message: string;
}

interface QuickMateGame {
  label: string;
  pgn: string;
  difficulty: MateDifficulty;
}

/**
 * Famous quick mates, stored as complete PGNs. The puzzle position is the one
 * right before the mating move, so the last move of each game is always a real
 * checkmate that chess.js can verify.
 */
export const QUICK_MATE_PGNS: QuickMateGame[] = [
  {
    label: "Mat de l'idiot",
    pgn: "1. f3 e5 2. g4 Qh4#",
    difficulty: 1,
  },
  {
    label: "Mat du berger",
    pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#",
    difficulty: 1,
  },
  {
    label: "Mat du lion",
    pgn: "1. e4 e5 2. Bc4 Bc5 3. Qh5 Nf6 4. Qxf7#",
    difficulty: 1,
  },
  {
    label: "Mat de Légal",
    pgn: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#",
    difficulty: 3,
  },
  {
    label: "Mat de l'opéra",
    pgn: `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`,
    difficulty: 2,
  },
];

interface QuickMatePosition {
  label: string;
  fen: string;
  from: string;
  to: string;
  promotion?: string;
  difficulty: MateDifficulty;
}

/** Named mate-in-one patterns, each one checked to be a real checkmate. */
export const QUICK_MATE_POSITIONS: QuickMatePosition[] = [
  {
    label: "Mat du couloir",
    fen: "6k1/5ppp/8/8/8/8/8/R6K w - - 0 1",
    from: "a1",
    to: "a8",
    difficulty: 1,
  },
  {
    label: "Mat arabe",
    fen: "7k/R7/5N2/8/8/8/8/6K1 w - - 0 1",
    from: "a7",
    to: "h7",
    difficulty: 2,
  },
  {
    label: "Mat étouffé",
    fen: "6rk/6pp/8/6N1/8/8/8/7K w - - 0 1",
    from: "g5",
    to: "f7",
    difficulty: 2,
  },
  {
    label: "Mat des deux fous",
    fen: "7k/7p/8/8/8/8/B7/2B4K w - - 0 1",
    from: "c1",
    to: "b2",
    difficulty: 2,
  },
  {
    label: "Mat de Blackburne",
    fen: "7k/8/8/6N1/2B5/8/8/2B4K w - - 0 1",
    from: "c1",
    to: "b2",
    difficulty: 2,
  },
  {
    label: "Mat de l'escalier",
    fen: "7k/R7/1R6/8/8/8/8/K7 w - - 0 1",
    from: "b6",
    to: "b8",
    difficulty: 1,
  },
  {
    label: "Mat de la dame soutenue",
    fen: "7k/8/5KQ1/8/8/8/8/8 w - - 0 1",
    from: "g6",
    to: "g7",
    difficulty: 1,
  },
];

function quickMatePuzzle(
  id: string,
  label: string,
  origin: TacticsOrigin,
  fen: string,
  move: { from: string; to: string; promotion?: string },
  difficulty: MateDifficulty
): TacticsPuzzle | null {
  const game = new Chess(fen);
  let played;
  try {
    played = game.move(move);
  } catch {
    return null;
  }
  if (!played || !game.isCheckmate()) return null;
  return {
    id,
    fen,
    source: label,
    origin,
    solution: {
      from: played.from,
      to: played.to,
      promotion: played.promotion,
      san: played.san,
      uci: `${played.from}${played.to}${played.promotion ?? ""}`,
    },
    difficulty,
  };
}

function quickMateFromPgn(
  id: string,
  label: string,
  pgn: string,
  difficulty: MateDifficulty
): TacticsPuzzle | null {
  const parsed = historyFromPgn(pgn);
  if (!parsed.ok || !parsed.history) return null;
  const history = parsed.history;
  if (history.length < 2) return null;
  const last = history[history.length - 1];
  const before = history[history.length - 2];
  if (!last.from || !last.to) return null;
  const promotion = last.uci && last.uci.length > 4 ? last.uci.slice(4, 5) : undefined;
  return quickMatePuzzle(
    id,
    label,
    "reference",
    before.fen,
    {
      from: last.from,
      to: last.to,
      promotion,
    },
    difficulty
  );
}

function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

function dedupe(puzzles: TacticsPuzzle[]): TacticsPuzzle[] {
  const seen = new Set<string>();
  const result: TacticsPuzzle[] = [];
  for (const puzzle of puzzles) {
    const key = positionKey(puzzle.fen);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(puzzle);
  }
  return result;
}

let mateTacticsCache: TacticsPuzzle[] | null = null;

/**
 * Quick checkmate puzzles, built from verified PGNs and named patterns, then
 * sorted from the easiest pattern to the hardest. The sort is stable, so
 * puzzles that share a difficulty keep their source order.
 */
export function mateTactics(): TacticsPuzzle[] {
  if (mateTacticsCache) return mateTacticsCache;
  const puzzles: TacticsPuzzle[] = [];
  for (const [index, game] of QUICK_MATE_PGNS.entries()) {
    const puzzle = quickMateFromPgn(
      `quick-mate-pgn-${index}`,
      game.label,
      game.pgn,
      game.difficulty
    );
    if (puzzle) puzzles.push(puzzle);
  }
  for (const [index, entry] of QUICK_MATE_POSITIONS.entries()) {
    const puzzle = quickMatePuzzle(
      `quick-mate-position-${index}`,
      entry.label,
      "position",
      entry.fen,
      { from: entry.from, to: entry.to, promotion: entry.promotion },
      entry.difficulty
    );
    if (puzzle) puzzles.push(puzzle);
  }
  mateTacticsCache = dedupe(puzzles).sort((first, second) => first.difficulty - second.difficulty);
  return mateTacticsCache;
}

/**
 * Validate a move played on a quick mate. Any move that delivers checkmate is
 * accepted, not only the stored solution.
 */
export function validateTacticsMove(
  puzzle: TacticsPuzzle,
  from: string,
  to: string,
  promotion?: string
): TacticsValidation {
  const applied = moveFromFen(puzzle.fen, from, to, promotion ?? "q");
  if (!applied.ok || !applied.fen) {
    return { ok: false, message: "Ce coup n'est pas légal dans cette position." };
  }
  try {
    if (new Chess(applied.fen).isCheckmate()) {
      return { ok: true, message: "Échec et mat !" };
    }
  } catch {
    // An unreadable result is not a mate.
  }
  return {
    ok: false,
    message: "Ce coup ne donne pas échec et mat. Cherchez le mat en un coup.",
  };
}
