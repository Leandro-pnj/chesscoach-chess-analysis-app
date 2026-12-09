import { Chess } from "chess.js";

/**
 * Compact opening book used only to recognise "theory" moves.
 *
 * It is intentionally small and curated: mainstream lines that are widely
 * played and easy to verify. Positions are indexed by board, turn and
 * castling rights, so transpositions are recognised too.
 */
const BOOK_LINES = [
  // 1.e4 e5
  "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7",
  "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O",
  "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5",
  "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6",
  "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6",
  // 1.e4 c5
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6",
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6",
  "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O",
  "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6",
  // 1.e4 e6 / c6 / d5
  "e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6",
  "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6",
  "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6",
  // Modern Defense (1.e4 g6) — short lines keep the book boundary realistic.
  "e4 g6 Nc3",
  "e4 g6 d4 Bg7 Nc3 d6",
  // 1.d4 d5
  "d4 d5 c4 e6 Nc3 Nf6 Nf3 c5 e3 Nc6 Be2 Be7 O-O O-O",
  "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4",
  "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6",
  "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6",
  // 1.d4 Nf6
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6",
  "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5",
  "d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O",
  "d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bg5 h6 Bh4 O-O",
  // 1.c4 / 1.Nf3
  "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6",
  "Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O",
  "Nf3 Nf6 c4 e6 Nc3 d5 d4 Be7 Bg5 O-O",
  // London / Vienna
  "d4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2 Bd6",
  "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O",
];

function normalizeFen(fen: string): string {
  // The en-passant field varies between FEN producers and never matters for
  // opening theory, so match on board + turn + castling rights only.
  return fen.split(" ").slice(0, 3).join(" ");
}

const BOOK_KEYS = new Set<string>();

for (const line of BOOK_LINES) {
  const game = new Chess();
  for (const san of line.split(/\s+/)) {
    const before = game.fen();
    let move;
    try {
      move = game.move(san);
    } catch {
      break;
    }
    if (!move) break;
    const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
    BOOK_KEYS.add(`${normalizeFen(before)}|${uci}`);
  }
}

/** True when the move belongs to one of the embedded opening lines. */
export function isBookMove(fen: string, uci: string): boolean {
  return BOOK_KEYS.has(`${normalizeFen(fen)}|${uci}`);
}

/** Number of indexed opening moves, exposed for diagnostics and tests. */
export function bookSize(): number {
  return BOOK_KEYS.size;
}
