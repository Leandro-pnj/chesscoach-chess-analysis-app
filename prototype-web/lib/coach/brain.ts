import { Chess } from "chess.js";
import { PIECE_VALUES, type Color, type PieceType } from "../chess";
import type { BotCandidate, BotStyle } from "../engine/bot";
import type { ClassificationKey } from "../engine/classify";
import type { CoachCategory } from "./messages";

/**
 * Decision layer for « Jouer avec l'entraîneur ».
 *
 * Pure functions only: the engine calls stay in the component. Everything
 * here is backed by an observable property of the position (attackers,
 * defenders, pawn structure, MultiPV gaps) so tests can pin the behaviour.
 */

export type CoachDifficulty = "casual" | "balanced" | "hard";
export type CoachMood = "neutral" | "happy" | "worried";

export interface HangingPiece {
  square: string;
  type: PieceType;
  value: number;
  /** True when a recapture is possible after the capture. */
  defended: boolean;
}

/**
 * Pieces of `color` that can be won by the opponent: attacked, and either
 * undefended or attacked by a strictly cheaper piece. A geometric SEE-lite,
 * deliberately conservative (it never flags a defended equal trade).
 */
export function hangingPieces(fen: string, color: Color): HangingPiece[] {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return [];
  }
  const enemy: Color = color === "w" ? "b" : "w";
  const out: HangingPiece[] = [];
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type === "k") continue;
      const square = piece.square;
      const attackers = game.attackers(square, enemy);
      if (!attackers.length) continue;
      const defenders = game.attackers(square, color);
      const value = PIECE_VALUES[piece.type as PieceType];
      const cheapest = attackers.reduce<number | null>((min, attacker) => {
        const pieceAt = game.get(attacker);
        // An enemy king cannot win a defended piece: ignore it when deciding
        // whether a cheaper attacker makes the trade profitable.
        if (!pieceAt || pieceAt.type === "k") return min;
        const attackerValue = PIECE_VALUES[pieceAt.type as PieceType];
        return min === null ? attackerValue : Math.min(min, attackerValue);
      }, null);
      if (defenders.length > 0 && (cheapest === null || cheapest >= value)) continue;
      out.push({
        square,
        type: piece.type as PieceType,
        value,
        defended: defenders.length > 0,
      });
    }
  }
  return out.sort((first, second) => second.value - first.value);
}

/** Centipawn gap between the top two candidates, from the mover's point of view. */
export function tacticGap(candidates: readonly BotCandidate[]): number {
  if (candidates.length < 2) return 0;
  return candidates[0].scoreCp - candidates[1].scoreCp;
}

/** Coach strength for a difficulty, anchored on the player's Elo. */
export function coachElo(difficulty: CoachDifficulty, userElo: number): number {
  const bonus = difficulty === "casual" ? 120 : difficulty === "balanced" ? 300 : 520;
  const floor = difficulty === "casual" ? 1000 : difficulty === "balanced" ? 1300 : 1600;
  return Math.max(floor, Math.min(3200, Math.round(userElo + bonus)));
}

/**
 * « provoke » favours captures and pressure without throwing the game —
 * exactly the observed coach who grabs every free piece. « hard » stays close
 * to the engine ranking.
 */
export function coachStyle(difficulty: CoachDifficulty): BotStyle {
  return difficulty === "hard" ? "solid" : "provoke";
}

export interface CoachMoveContext {
  san: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
  isPromotion: boolean;
  /** Destination file index, 0 = a … 7 = h. */
  file: number;
  /** Destination rank, 1 = first rank. */
  rank: number;
  isRecapture: boolean;
}

/** Narration category for a coach move, or null when silence is better. */
export function narrationCategory(move: CoachMoveContext): CoachCategory | null {
  if (move.isCapture) return move.isRecapture ? "coachRecapture" : "coachCapture";
  if (move.isCastle) return "coachCastle";
  if (move.isCheck) return "coachCheck";
  const central = move.file >= 3 && move.file <= 4 && move.rank >= 3 && move.rank <= 5;
  if (central) return "coachCenter";
  if (/^[a-h]/.test(move.san)) return "coachAdvance";
  return null;
}

/**
 * Teachable concept present in `fen` from the player's point of view, or null.
 * Priority: open file (praise-like) > passed pawn > castling > doubled pawns.
 */
export function lessonCategory(fen: string, userColor: Color): CoachCategory | null {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }

  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== userColor || piece.type !== "r") continue;
      const file = piece.square[0];
      let pawnsOnFile = 0;
      for (const otherRow of game.board()) {
        for (const other of otherRow) {
          if (other && other.type === "p" && other.square[0] === file) pawnsOnFile += 1;
        }
      }
      if (pawnsOnFile === 0) return "lessonOpenFile";
    }
  }

  const pawnFiles = new Map<number, number[]>();
  const forward = userColor === "w" ? 1 : -1;
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== userColor || piece.type !== "p") continue;
      const file = piece.square.charCodeAt(0) - 97;
      const rank = Number(piece.square[1]);
      const list = pawnFiles.get(file) ?? [];
      list.push(rank);
      pawnFiles.set(file, list);
    }
  }

  for (const [file, ranks] of pawnFiles) {
    for (const rank of ranks) {
      let blockers = 0;
      for (const otherRow of game.board()) {
        for (const other of otherRow) {
          if (!other || other.type !== "p" || other.color === userColor) continue;
          const otherFile = other.square.charCodeAt(0) - 97;
          if (Math.abs(otherFile - file) > 1) continue;
          const otherRank = Number(other.square[1]);
          const ahead = forward > 0 ? otherRank > rank : otherRank < rank;
          if (ahead) blockers += 1;
        }
      }
      if (blockers === 0 && ((forward > 0 && rank < 8) || (forward < 0 && rank > 1))) {
        return "lessonPassedPawn";
      }
    }
  }

  const rights = fen.split(" ")[2] ?? "-";
  const ownRights =
    userColor === "w"
      ? rights.includes("K") || rights.includes("Q")
      : rights.includes("k") || rights.includes("q");
  const kingHome = game.get(userColor === "w" ? "e1" : "e8");
  if (ownRights && kingHome?.type === "k" && kingHome.color === userColor) {
    return "lessonCastle";
  }

  for (const [, ranks] of pawnFiles) {
    if (ranks.length >= 2) return "lessonDoubled";
  }

  return null;
}

function turnOfFen(fen: string): Color {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

/** True when a snapshot can restore a position where the user is to move. */
export function hasSnapshotForUser<T extends { fen: string }>(
  snapshots: readonly T[],
  userColor: Color
): boolean {
  return snapshots.some((snapshot) => turnOfFen(snapshot.fen) === userColor);
}

/**
 * Take the most recent snapshot where it is the user's turn. A coach reply can
 * have pushed a snapshot after the user's move; restoring that snapshot would
 * hand the move straight back to the coach instead of letting the user retry.
 */
export function popSnapshotForUser<T extends { fen: string }>(
  snapshots: readonly T[],
  userColor: Color
): { snapshot: T | null; remaining: T[] } {
  const remaining = [...snapshots];
  while (remaining.length) {
    const candidate = remaining.pop() as T;
    if (turnOfFen(candidate.fen) === userColor) return { snapshot: candidate, remaining };
  }
  return { snapshot: null, remaining: [] };
}

export interface FindGate {
  difficulty: CoachDifficulty;
  /** Full moves since the last find phase; Infinity when none has happened. */
  movesSinceLast: number;
  /** True when a prompt or a previous find phase still awaits the player. */
  busy: boolean;
  random?: () => number;
}

/**
 * Should the coach invite the player to find a tactic after its move?
 * Requires a real MultiPV gap (a concrete tactic, not a preference) and
 * respects a cooldown so the mode never becomes a puzzle storm.
 */
export function findPhaseDecision(
  candidates: readonly BotCandidate[],
  gate: FindGate
): boolean {
  if (gate.busy) return false;
  if (gate.movesSinceLast < 4) return false;
  if (candidates.length < 2) return false;
  if (tacticGap(candidates) < 250) return false;
  if (candidates[0].scoreCp < -150) return false;
  const chance =
    gate.difficulty === "casual" ? 0.55 : gate.difficulty === "balanced" ? 0.42 : 0.3;
  return (gate.random ?? Math.random)() < chance;
}

/** Counter bucket for the end-of-game modal (★ / 👍 / ✕). */
export function bucketFor(classification: ClassificationKey): "best" | "good" | "missed" {
  if (classification === "brilliant" || classification === "great" || classification === "best") {
    return "best";
  }
  if (classification === "excellent" || classification === "good" || classification === "book") {
    return "good";
  }
  return "missed";
}

/** Message category for the Nth rejected attempt during a find phase. */
export function attemptFeedback(attemptNumber: number): CoachCategory {
  if (attemptNumber <= 1) return "rejectedFirst";
  if (attemptNumber === 2) return "rejectedAgain";
  return "revealOpportunity";
}

/** Avatar pose matching the tone of a message. */
export function moodForCategory(category: CoachCategory, fallback: CoachMood = "neutral"): CoachMood {
  if (
    category === "praiseGreat" ||
    category === "praiseCapture" ||
    category === "lessonOpenFile" ||
    category === "finishWin"
  ) {
    return "happy";
  }
  if (
    category === "blunderPrompt" ||
    category === "missedPrompt" ||
    category === "alertHanging" ||
    category === "alertThreat" ||
    category === "alertMateThreat" ||
    category === "feelingCrushed" ||
    category === "finishLose"
  ) {
    return "worried";
  }
  return fallback;
}
