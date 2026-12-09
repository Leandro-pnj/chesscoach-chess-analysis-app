import { Chess } from "chess.js";
import { PIECE_VALUES, type PieceType } from "../chess";
import { weightedAccuracy } from "./accuracy";
import type { GameReview, ReviewedMove } from "./types";

export interface PhaseAccuracy {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
  openingEnd: number;
  endgameStart: number;
}

function totalMaterial(fen: string): number {
  try {
    const game = new Chess(fen);
    let total = 0;
    for (const row of game.board()) {
      for (const piece of row) {
        if (!piece || piece.type === "k") continue;
        total += PIECE_VALUES[piece.type as PieceType];
      }
    }
    return total;
  } catch {
    return 0;
  }
}

function accuracyOf(moves: ReviewedMove[]): number | null {
  const rated = moves.filter((move) => !move.isBook);
  if (!rated.length) return null;
  const value = weightedAccuracy(
    rated.map((move) => ({
      accuracy: move.accuracy,
      weight: 1 + Math.min(2, Math.abs(move.evalBeforeCp - move.evalAfterCp) / 300),
    }))
  );
  return Math.round(value * 10) / 10;
}

/**
 * Split the game into opening, middlegame and endgame using two observable
 * facts: the last theoretical move and the total non-king material.
 */
export function accuracyByPhase(review: GameReview): PhaseAccuracy {
  const moves = review.moves;
  const total = moves.length;
  const lastBook = moves.reduce((last, move) => (move.isBook ? move.ply : last), 0);
  const openingEnd = Math.min(Math.max(10, lastBook), Math.min(24, total));
  let endgameStart = total + 1;
  for (const move of moves) {
    if (move.ply > openingEnd && totalMaterial(move.fenBefore) <= 2600) {
      endgameStart = move.ply;
      break;
    }
  }
  if (endgameStart <= openingEnd) endgameStart = openingEnd + 1;

  return {
    opening: accuracyOf(moves.filter((move) => move.ply <= openingEnd)),
    middlegame: accuracyOf(
      moves.filter((move) => move.ply > openingEnd && move.ply < endgameStart)
    ),
    endgame: accuracyOf(moves.filter((move) => move.ply >= endgameStart)),
    openingEnd,
    endgameStart,
  };
}
