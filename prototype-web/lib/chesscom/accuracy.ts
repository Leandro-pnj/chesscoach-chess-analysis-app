import type { Color } from "../chess";

/**
 * Chess.com-style accuracy formula:
 *   acc = 103.1668 × exp(−0.04354 × perte_en_points_de_win%) − 3.1669
 *
 * The loss is measured in win-percentage points for the side that moved. The
 * result is clamped to 0–100. A loss of 0 gives exactly 100.
 */
export const ACCURACY_A = 103.1668;
export const ACCURACY_B = -0.04354;
export const ACCURACY_C = -3.1669;

export function clampAccuracy(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/** White expected score, expressed in win percentage (0–100). */
export function winPercent(cp: number): number {
  const bounded = Math.max(-10000, Math.min(10000, Number.isFinite(cp) ? cp : 0));
  return 100 / (1 + Math.exp(-0.00368208 * bounded));
}

/** Win percentage for the side that is about to move (or has just moved). */
export function winPercentFor(cpWhite: number, color: Color): number {
  const white = winPercent(cpWhite);
  return color === "w" ? white : 100 - white;
}

/** Formula applied to a loss in win-percentage points. */
export function accuracyFromLoss(lossWinPercent: number): number {
  const loss = Math.max(0, Number.isFinite(lossWinPercent) ? lossWinPercent : 0);
  if (loss === 0) return 100;
  return clampAccuracy(ACCURACY_A * Math.exp(ACCURACY_B * loss) + ACCURACY_C);
}

/**
 * Accuracy of one move. `beforeCp` and `afterCp` are white-POV centipawns.
 * Only a drop for the mover is penalised: finding a better move is not an
 * accuracy loss.
 */
export function moveAccuracy(beforeCp: number, afterCp: number, mover: Color): number {
  const before = winPercentFor(beforeCp, mover);
  const after = winPercentFor(afterCp, mover);
  return accuracyFromLoss(Math.max(0, before - after));
}

/**
 * Weighted mean of per-move accuracies. Chess.com weights moves by the
 * volatility of the position; ChessCoach uses the evaluation swing of the
 * move itself as a transparent proxy. Book moves are excluded by the caller
 * (weight 0).
 */
export function weightedAccuracy(entries: { accuracy: number; weight?: number }[]): number {
  let totalWeight = 0;
  let total = 0;
  for (const entry of entries) {
    const weight = Math.max(0, entry.weight ?? 1);
    if (!Number.isFinite(entry.accuracy) || weight <= 0) continue;
    total += clampAccuracy(entry.accuracy) * weight;
    totalWeight += weight;
  }
  if (totalWeight <= 0) return 100;
  return clampAccuracy(total / totalWeight);
}

/**
 * Simple, documented Elo estimate. It is an approximation based only on the
 * player's accuracy — not the official Chess.com game rating. The anchors are
 * deliberately conservative and monotonic; interpolation is linear and the
 * result is rounded to the nearest 10.
 */
const ELO_ANCHORS: Array<[number, number]> = [
  [0, 300],
  [35, 300],
  [40, 330],
  [45, 370],
  [50, 410],
  [55, 470],
  [60.8, 550],
  [65, 700],
  [70, 880],
  [75, 1080],
  [78.4, 1250],
  [80, 1320],
  [85, 1600],
  [90, 1950],
  [95, 2350],
  [100, 2800],
];

export function estimateElo(accuracy: number): number {
  const value = Math.max(0, Math.min(100, Number.isFinite(accuracy) ? accuracy : 0));
  for (let index = 1; index < ELO_ANCHORS.length; index += 1) {
    const [rightAccuracy, rightElo] = ELO_ANCHORS[index];
    if (value <= rightAccuracy) {
      const [leftAccuracy, leftElo] = ELO_ANCHORS[index - 1];
      const span = rightAccuracy - leftAccuracy;
      const ratio = span <= 0 ? 0 : (value - leftAccuracy) / span;
      const elo = leftElo + (rightElo - leftElo) * ratio;
      return Math.round(elo / 10) * 10;
    }
  }
  return 2800;
}

/** Centipawn loss from the mover's point of view, never negative. */
export function centipawnLoss(beforeCp: number, afterCp: number, mover: Color): number {
  const loss = mover === "w" ? beforeCp - afterCp : afterCp - beforeCp;
  return Math.max(0, Math.round(loss));
}
