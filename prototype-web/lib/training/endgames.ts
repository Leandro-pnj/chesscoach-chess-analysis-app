import { Chess } from "chess.js";
import type { Color } from "../chess";
import { opponentInCheck } from "./mate";

/**
 * A heavy-piece endgame the player must convert against a lone king. The player
 * always has the strong side and moves first; the engine defends the lone king.
 */
export interface EndgameScenario {
  id: string;
  name: string;
  description: string;
  fen: string;
  /** The side the player controls. It is also the side to move. */
  strongColor: Color;
}

interface RandomMaterial {
  name: string;
  description: string;
  pieces: Array<"q" | "r">;
}

const RANDOM_MATERIALS: RandomMaterial[] = [
  {
    name: "Dame contre roi seul",
    description:
      "Position tirée au hasard : matez le roi seul avec votre dame et votre roi. Attention au pat.",
    pieces: ["q"],
  },
  {
    name: "Tour contre roi seul",
    description:
      "Position tirée au hasard : coupez le roi avec votre tour, rapprochez votre roi et matez.",
    pieces: ["r"],
  },
  {
    name: "Deux tours contre roi seul",
    description:
      "Position tirée au hasard : utilisez vos deux tours pour repousser le roi seul jusqu'au bord.",
    pieces: ["r", "r"],
  },
  {
    name: "Dame et tour contre roi seul",
    description:
      "Position tirée au hasard : avec la dame et la tour, forcez le roi seul au bord puis matez.",
    pieces: ["q", "r"],
  },
];

/**
 * Only reachable if 600 random draws all fail, which does not happen. The
 * exercise still needs a legal position to show, so keep a known one.
 */
const ENDGAME_FALLBACK: Omit<EndgameScenario, "id"> = {
  name: "Dame contre roi seul",
  description: "Matez le roi seul avec votre dame et votre roi. Attention au pat.",
  fen: "8/8/8/4k3/8/8/4Q3/4K3 w - - 0 1",
  strongColor: "w",
};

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

function adjacent(first: string, second: string): boolean {
  return (
    Math.abs(fileOf(first) - fileOf(second)) <= 1 &&
    Math.abs(rankOf(first) - rankOf(second)) <= 1
  );
}

function buildRandomFen(
  strongColor: Color,
  strongKing: string,
  loneKing: string,
  pieces: Array<{ piece: "q" | "r"; square: string }>
): string {
  const board: string[][] = Array.from({ length: 8 }, () => Array(8).fill(""));
  board[rankOf(strongKing)][fileOf(strongKing)] = strongColor === "w" ? "K" : "k";
  board[rankOf(loneKing)][fileOf(loneKing)] = strongColor === "w" ? "k" : "K";
  for (const { piece, square } of pieces) {
    board[rankOf(square)][fileOf(square)] =
      strongColor === "w" ? piece.toUpperCase() : piece;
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
  return `${rows.join("/")} ${strongColor} - - 0 1`;
}

/**
 * Build a random, legal heavy-piece endgame against a lone king. The strong side
 * is always to move and the lone king is never in check or stalemate. Heavy
 * pieces are kept away from the lone king so it cannot simply capture one on the
 * next move.
 */
export function generateRandomEndgame(
  random: () => number = Math.random,
  attempts = 600
): EndgameScenario {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const material = RANDOM_MATERIALS[Math.floor(random() * RANDOM_MATERIALS.length)];
    const strongColor: Color = random() < 0.5 ? "w" : "b";
    const strongKing = randomSquare(random);
    const loneKing = randomSquare(random);
    if (strongKing === loneKing || adjacent(strongKing, loneKing)) continue;

    const used = new Set([strongKing, loneKing]);
    const pieces: Array<{ piece: "q" | "r"; square: string }> = [];
    let valid = true;
    for (const piece of material.pieces) {
      let square = randomSquare(random);
      let guard = 0;
      while (used.has(square) && guard < 40) {
        square = randomSquare(random);
        guard += 1;
      }
      if (used.has(square) || adjacent(square, loneKing)) {
        valid = false;
        break;
      }
      used.add(square);
      pieces.push({ piece, square });
    }
    if (!valid) continue;

    const fen = buildRandomFen(strongColor, strongKing, loneKing, pieces);
    let game: Chess;
    try {
      game = new Chess(fen);
    } catch {
      continue;
    }
    if (game.turn() !== strongColor) continue;
    if (game.isCheck()) continue;
    if (opponentInCheck(fen)) continue;
    if (game.isGameOver() || game.isStalemate()) continue;

    return {
      id: `random-${fen}`,
      name: `${material.name} — position aléatoire`,
      description: material.description,
      fen,
      strongColor,
    };
  }

  return { id: `fallback-${ENDGAME_FALLBACK.fen}`, ...ENDGAME_FALLBACK };
}
