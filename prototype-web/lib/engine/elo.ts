import { Chess } from "chess.js";

export interface EloRange {
  min: number;
  max: number;
}

export interface EngineLevelPlan {
  requestedElo: number;
  mode: "random" | "low" | "uci" | "max";
  /** UCI_Elo actually sent, when mode is "uci". */
  uciElo?: number;
  /** Skill Level sent to the engine. */
  skill: number;
  /** MultiPV used by the limited engine. */
  multipv: number;
  /** Node budget for low-level mode. */
  nodes?: number;
  /** Human readable conversion, e.g. "1850 demandé → UCI_Elo 1850". */
  message: string;
  /** True when the requested Elo is outside the engine's UCI_Elo range. */
  outsideRange: boolean;
}

export const APP_ELO_MIN = 100;
export const APP_ELO_MAX = 3600;
export const RANDOM_MOVE_ELO = 600;
export const LOW_LEVEL_MULTIPV = 8;

export function clampElo(value: number): number {
  if (!Number.isFinite(value)) return 1600;
  return Math.max(APP_ELO_MIN, Math.min(APP_ELO_MAX, Math.round(value)));
}

/** Node budget for the sub-UCI_Elo low-level mode. */
export function nodesForElo(elo: number): number {
  const clamped = Math.max(RANDOM_MOVE_ELO, Math.min(1320, elo));
  return Math.round(1000 * Math.pow(2, (clamped - RANDOM_MOVE_ELO) / 220));
}

/** Sampling temperature in centipawns. Lower Elo => more random. */
export function temperatureForElo(elo: number): number {
  const normalized = Math.max(0, Math.min(1, (elo - 600) / 3000));
  return 20 + 300 * Math.pow(1 - normalized, 2);
}

/**
 * Convert the requested app Elo into an engine configuration.
 *
 * - Below UCI_Elo min: Skill 0 + `go nodes N`, MultiPV 8, weighted sampling.
 * - Inside UCI_Elo range: UCI_LimitStrength=true + UCI_Elo=requested.
 * - Above UCI_Elo max: full strength.
 * - Below ~600: random legal move (handled by the caller).
 */
export function planEngineLevel(requestedElo: number, range: EloRange | null): EngineLevelPlan {
  const requested = clampElo(requestedElo);
  const skill = 0;
  const multipv = LOW_LEVEL_MULTIPV;

  if (requested < RANDOM_MOVE_ELO) {
    return {
      requestedElo: requested,
      mode: "random",
      skill,
      multipv,
      nodes: nodesForElo(requested),
      message: `Elo ${requested} < ${RANDOM_MOVE_ELO} : coup aléatoire légal`,
      outsideRange: range ? requested < range.min : true,
    };
  }

  if (!range) {
    return {
      requestedElo: requested,
      mode: "low",
      skill,
      multipv,
      nodes: nodesForElo(requested),
      message: `Plage UCI_Elo indisponible : mode bas niveau (Skill 0, go nodes ${nodesForElo(requested)})`,
      outsideRange: true,
    };
  }

  if (requested < range.min) {
    const nodes = nodesForElo(requested);
    return {
      requestedElo: requested,
      mode: "low",
      skill,
      multipv,
      nodes,
      message: `${requested} demandé → sous la plage UCI (${range.min}) : Skill 0, go nodes ${nodes}, MultiPV ${multipv}`,
      outsideRange: true,
    };
  }

  if (requested > range.max) {
    return {
      requestedElo: requested,
      mode: "max",
      skill: 20,
      multipv,
      message: `${requested} demandé → au-dessus de la plage UCI (${range.max}) : force maximale`,
      outsideRange: true,
    };
  }

  return {
    requestedElo: requested,
    mode: "uci",
    uciElo: Math.round(requested),
    skill,
    multipv,
    message: `${requested} demandé → UCI_Elo ${Math.round(requested)}`,
    outsideRange: false,
  };
}

export interface CandidateMove {
  uci: string;
  /** Score in centipawns from the side to move. */
  scoreCp: number;
  multipv: number;
}

/**
 * Weighted draw with weight exp(-loss / T). The best move is always kept
 * with weight 1; bad moves become exponentially unlikely.
 */
export function pickWeightedMove(
  candidates: CandidateMove[],
  temperature: number,
  random: () => number = Math.random
): CandidateMove | null {
  if (!candidates.length) return null;
  const best = Math.max(...candidates.map((candidate) => candidate.scoreCp));
  const weights = candidates.map((candidate) => {
    const loss = Math.max(0, best - candidate.scoreCp);
    return Math.exp(-loss / Math.max(1, temperature));
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!Number.isFinite(total) || total <= 0) return candidates[0];
  let ticket = Math.max(0, Math.min(0.999999, random())) * total;
  for (let index = 0; index < candidates.length; index += 1) {
    ticket -= weights[index];
    if (ticket <= 0) return candidates[index];
  }
  return candidates[candidates.length - 1];
}

/** Uniform random legal move, used below ~600 Elo. */
export function randomLegalMove(fen: string, random: () => number = Math.random): string | null {
  try {
    const game = new Chess(fen);
    const moves = game.moves({ verbose: true });
    if (!moves.length) return null;
    const index = Math.min(moves.length - 1, Math.floor(Math.max(0, Math.min(0.999999, random())) * moves.length));
    const move = moves[index];
    return `${move.from}${move.to}${move.promotion ?? ""}`;
  } catch {
    return null;
  }
}

export function formatElo(value: number): string {
  return value.toLocaleString("fr-FR");
}
