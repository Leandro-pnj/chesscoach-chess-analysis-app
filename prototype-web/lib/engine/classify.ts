import { Chess } from "chess.js";
import type { Color } from "../chess";

export type ClassificationKey =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder"
  | "missed"
  | "book";

export interface Classification {
  key: ClassificationKey;
  label: string;
  short: string;
  /** Expected points lost, 0..1. */
  pointsLost: number;
  detail: string;
  /** Accent colour used for the label text and dots. */
  color: string;
  /** Solid colour of the circular Chess.com-style icon. */
  iconBg: string;
  bg: string;
  border: string;
}

export interface ClassifyInput {
  /** Evaluation before the move, white point of view, centipawns. */
  beforeCp: number;
  /** Evaluation after the move, white point of view, centipawns. */
  afterCp: number;
  /** Side that played the move. */
  mover: Color;
  /** Elo used to choose the leniency thresholds. */
  elo: number;
  isBest?: boolean;
  isSacrifice?: boolean;
  missedMate?: boolean;
  /** The opponent's previous move lost at least the mistake threshold. */
  opponentError?: boolean;
  /** White-POV centipawns of the second-best move, used to detect a unique saving move. */
  secondBestCp?: number;
  /** The move belongs to a known opening line. */
  isBook?: boolean;
}

const LABELS: Record<
  ClassificationKey,
  { label: string; short: string; color: string; iconBg: string; bg: string; border: string }
> = {
  brilliant: {
    label: "Brillant",
    short: "!!",
    color: "#2dd4bf",
    iconBg: "#1fc4b2",
    bg: "rgba(31,196,178,0.14)",
    border: "rgba(45,212,191,0.5)",
  },
  great: {
    label: "Excellent",
    short: "!",
    color: "#60a5fa",
    iconBg: "#5b9bd5",
    bg: "rgba(91,155,213,0.14)",
    border: "rgba(96,165,250,0.5)",
  },
  best: {
    label: "Meilleur",
    short: "★",
    color: "#9bd44f",
    iconBg: "#7cb342",
    bg: "rgba(124,179,66,0.14)",
    border: "rgba(155,212,79,0.5)",
  },
  excellent: {
    label: "Très bien",
    short: "✓",
    color: "#8bc34a",
    iconBg: "#8bc34a",
    bg: "rgba(139,195,74,0.14)",
    border: "rgba(139,195,74,0.5)",
  },
  good: {
    label: "Bon",
    short: "✓",
    color: "#a9bfa9",
    iconBg: "#8fa68f",
    bg: "rgba(143,166,143,0.12)",
    border: "rgba(169,191,169,0.4)",
  },
  inaccuracy: {
    label: "Imprécision",
    short: "?!",
    color: "#f4c542",
    iconBg: "#f2c14e",
    bg: "rgba(242,193,78,0.13)",
    border: "rgba(244,197,66,0.5)",
  },
  mistake: {
    label: "Erreur",
    short: "?",
    color: "#f39a2b",
    iconBg: "#f39c12",
    bg: "rgba(243,156,18,0.14)",
    border: "rgba(243,154,43,0.5)",
  },
  blunder: {
    label: "Gaffe",
    short: "??",
    color: "#ef5350",
    iconBg: "#d32f2f",
    bg: "rgba(211,47,47,0.16)",
    border: "rgba(239,83,80,0.55)",
  },
  missed: {
    label: "Manqué",
    short: "×",
    color: "#ef5350",
    iconBg: "#ef5350",
    bg: "rgba(239,83,80,0.14)",
    border: "rgba(239,83,80,0.5)",
  },
  book: {
    label: "Théorique",
    short: "B",
    color: "#d3ad82",
    iconBg: "#c9a27c",
    bg: "rgba(201,162,124,0.14)",
    border: "rgba(211,173,130,0.45)",
  },
};

export function classificationFor(key: ClassificationKey, pointsLost = 0, detail = ""): Classification {
  return { key, ...LABELS[key], pointsLost, detail };
}

/** White expected score from a white-POV centipawn evaluation. */
export function expectedScoreWhite(cp: number): number {
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}

/** Expected points for the side that is about to move (or has just moved). */
export function expectedPointsFor(cpWhite: number, mover: Color): number {
  const white = expectedScoreWhite(cpWhite);
  return mover === "w" ? white : 1 - white;
}

export interface EloThresholds {
  excellent: number;
  good: number;
  inaccuracy: number;
  mistake: number;
}

/**
 * Standard Chess.com-style expected-point bands, anchored at 1600 Elo:
 * Excellent 0–0.02, Good 0.02–0.05, Inaccuracy 0.05–0.10, Mistake 0.10–0.20,
 * Blunder 0.20–1.00. Lower-rated players get wider windows, higher-rated
 * players get stricter ones.
 */
export function thresholdsForElo(elo: number): EloThresholds {
  const low = Math.max(0, Math.min(1, (1600 - elo) / 1000));
  const high = Math.max(0, Math.min(1, (elo - 1600) / 1200));
  const scale = 1 + 0.3 * low - 0.15 * high;
  return {
    excellent: 0.02 * scale,
    good: 0.05 * scale,
    inaccuracy: 0.1 * scale,
    mistake: 0.2 * scale,
  };
}

export function classifyMove(input: ClassifyInput): Classification {
  const beforeEp = expectedPointsFor(input.beforeCp, input.mover);
  const afterEp = expectedPointsFor(input.afterCp, input.mover);
  const pointsLost = Math.max(0, beforeEp - afterEp);
  const thresholds = thresholdsForElo(input.elo);
  const detail =
    pointsLost < 0.0005
      ? "Aucune perte de points attendus."
      : `${pointsLost.toFixed(3).replace(".", ",")} pt attendu perdu`;

  // Theory first: a book move keeps its label even when the engine prefers
  // another move.
  if (input.isBook) {
    return classificationFor("book", pointsLost, "Ligne d'ouverture connue.");
  }

  // A missed mate is a missed chance only when the player actually falls back
  // to equality or worse. Staying clearly winning is not a Miss.
  if (input.missedMate && afterEp <= 0.55) {
    return classificationFor("missed", pointsLost, "Un mat forcé était disponible.");
  }

  // Brilliant: best or near-best, effective sacrifice, sound after the
  // sacrifice, and not already totally winning before it.
  if (
    input.isSacrifice &&
    (input.isBest || pointsLost <= thresholds.excellent) &&
    afterEp >= 0.5 &&
    beforeEp < 0.9
  ) {
    return classificationFor("brilliant", pointsLost, "Sacrifice efficace : le meilleur coup reste sain.");
  }

  // Great: the only move that saves or wins. The gap to the second-best move
  // measures how critical the choice was; a large gap at a meaningful
  // evaluation is exactly the "unique saving move" case.
  if (
    input.isBest &&
    input.secondBestCp !== undefined &&
    beforeEp >= 0.45 &&
    beforeEp <= 0.95 &&
    beforeEp - expectedPointsFor(input.secondBestCp, input.mover) >= 0.18
  ) {
    return classificationFor("great", pointsLost, "Seul coup qui sauve ou gagne la position.");
  }

  // Miss: the opponent just erred, a win was available, and the played move
  // lets the position fall back to equality or worse.
  if (
    input.opponentError &&
    beforeEp >= 0.75 &&
    afterEp <= 0.55 &&
    pointsLost >= thresholds.inaccuracy
  ) {
    return classificationFor("missed", pointsLost, "Une occasion gagnante venait de s'ouvrir.");
  }

  if (input.isBest) return classificationFor("best", pointsLost, detail);
  if (pointsLost <= thresholds.excellent) return classificationFor("excellent", pointsLost, detail);
  if (pointsLost <= thresholds.good) return classificationFor("good", pointsLost, detail);
  if (pointsLost <= thresholds.inaccuracy) return classificationFor("inaccuracy", pointsLost, detail);
  if (pointsLost <= thresholds.mistake) return classificationFor("mistake", pointsLost, detail);
  return classificationFor("blunder", pointsLost, detail);
}

export interface SuggestionContext {
  isBook?: boolean;
  isSacrifice?: boolean;
  secondBestCp?: number;
}

/**
 * Classify a suggested move relative to the best move at the same position.
 * Both evaluations are white-POV centipawns.
 */
export function classifySuggestion(
  bestCp: number,
  moveCp: number,
  mover: Color,
  elo: number,
  isBest: boolean,
  context: SuggestionContext = {}
): Classification {
  return classifyMove({
    beforeCp: bestCp,
    afterCp: moveCp,
    mover,
    elo,
    isBest,
    isBook: context.isBook,
    isSacrifice: context.isSacrifice,
    secondBestCp: context.secondBestCp,
  });
}

/** Material balance in centipawns from the mover's point of view. */
export function materialForMover(fen: string, mover: Color): number {
  const values: Record<string, number> = { p: 100, n: 320, b: 333, r: 500, q: 900, k: 0 };
  try {
    const game = new Chess(fen);
    let score = 0;
    for (const row of game.board()) {
      for (const piece of row) {
        if (!piece) continue;
        const value = values[piece.type] ?? 0;
        score += piece.color === mover ? value : -value;
      }
    }
    return score;
  } catch {
    return 0;
  }
}

/** True when a move gives up at least a pawn of material (net). */
export function isSacrifice(fen: string, uci: string, mover: Color): boolean {
  try {
    const game = new Chess(fen);
    const before = materialForMover(fen, mover);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    if (!move) return false;
    const afterMove = materialForMover(game.fen(), mover);
    // A piece is only "sacrificed" if the opponent can actually take it and
    // the resulting material balance is at least a pawn worse than before.
    let worst = afterMove;
    for (const reply of game.moves({ verbose: true })) {
      if (!reply.captured || reply.to !== move.to) continue;
      const probe = new Chess(game.fen());
      const played = probe.move({
        from: reply.from,
        to: reply.to,
        promotion: reply.promotion,
      });
      if (!played) continue;
      worst = Math.min(worst, materialForMover(probe.fen(), mover));
    }
    return worst - before <= -100;
  } catch {
    return false;
  }
}

/** Accuracy estimate (0..100) from a list of classifications. */
export function accuracyFromClassifications(classifications: Classification[]): number {
  if (!classifications.length) return 0;
  // Theory moves are not judged on engine loss: they are known opening lines.
  const rated = classifications.filter((classification) => classification.key !== "book");
  if (!rated.length) return 100;
  const averageLoss =
    (rated.reduce((sum, classification) => sum + classification.pointsLost, 0) / rated.length) * 100;
  if (averageLoss <= 0) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * averageLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}
