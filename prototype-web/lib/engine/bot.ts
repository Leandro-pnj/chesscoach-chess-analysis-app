import { Chess, type Move } from "chess.js";
import { PIECE_VALUES, type Color, type PieceType } from "../chess";
import { temperatureForElo, type EngineLevelPlan } from "./elo";

/**
 * Bot layer shared by the three new training modes.
 *
 * The engine still proposes the candidate moves (MultiPV on the limited
 * engine), but the selection is style-aware:
 * - `solid` stays close to the engine's ranking;
 * - `human` adds calibrated inaccuracies so the bot misses things a player of
 *   the requested Elo would miss;
 * - `provoke` prefers moves that create concrete pressure (loose pieces,
 *   checks, forks, pawn weaknesses) without throwing the game.
 *
 * Nothing here pretends to model a human exactly: the candidates are real
 * engine evaluations, and the pressure score is computed from the position
 * after the move with chess.js.
 */

export type BotStyle = "solid" | "human" | "provoke";

export type BotProvokeTarget =
  | "hanging"
  | "tactics"
  | "king-safety"
  | "structure"
  | "calculation"
  | "prophylaxis";

export interface BotPressureProfile {
  /** Enemy pieces that are attacked and insufficiently defended. */
  loose: number;
  /** Checks, captures and multi-piece attacks. */
  tactical: number;
  /** Pressure on the enemy king. */
  king: number;
  /** Pawn weaknesses and fixed targets. */
  structure: number;
  /** Restriction of the enemy's legal moves. */
  mobility: number;
}

export interface BotCandidate {
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  /** Centipawns from the bot's point of view. */
  scoreCp: number;
  multipv: number;
  isCapture: boolean;
  isCheck: boolean;
  isPromotion: boolean;
  isCastle: boolean;
  /** Total pressure created by the move, 0..100. */
  pressure: number;
  pressureProfile: BotPressureProfile;
}

export interface BotCandidateSet {
  fen: string;
  turn: Color;
  plan: EngineLevelPlan;
  candidates: BotCandidate[];
  depth: number;
  nodes: number;
  timeMs: number;
}

export interface BotCandidatesOptions {
  fen: string;
  elo: number;
  /** Target depth for the limited engine. */
  depth?: number;
  /** Search time in milliseconds for the limited engine. */
  movetime?: number;
}

export interface BotPickOptions {
  elo: number;
  style?: BotStyle;
  /** Injected for deterministic tests. */
  random?: () => number;
  /** Which kind of pressure `provoke` should favour. */
  provokeTarget?: BotProvokeTarget;
}

const PIECE_PRESSURE: Record<PieceType, number> = {
  p: 6,
  n: 14,
  b: 15,
  r: 20,
  q: 30,
  k: 0,
};

function valueOf(piece: PieceType): number {
  return PIECE_VALUES[piece] ?? 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function opponent(color: Color): Color {
  return color === "w" ? "b" : "w";
}

function uciOf(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

/**
 * Concrete pressure signals in a position, from the point of view of `by`.
 * The function is intentionally geometric: every point is backed by an
 * observable property of the position, never by a hidden evaluation.
 */
export function positionPressure(game: Chess, by: Color): BotPressureProfile {
  const enemy = opponent(by);
  let loose = 0;
  let tactical = 0;
  let king = 0;
  let structure = 0;
  let mobility = 0;

  // Loose and under-defended enemy pieces.
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type === "k") continue;
      const square = piece.square;
      const attackers = game.attackers(square, by);
      if (!attackers.length) continue;
      const defenders = game.attackers(square, enemy);
      const pieceValue = valueOf(piece.type as PieceType);
      const cheapestAttacker = attackers.reduce<number | null>((min, attacker) => {
        const attackerPiece = game.get(attacker);
        if (!attackerPiece || attackerPiece.type === "k") return min;
        const attackerValue = valueOf(attackerPiece.type as PieceType);
        return min === null ? attackerValue : Math.min(min, attackerValue);
      }, null);

      if (!defenders.length) {
        loose += PIECE_PRESSURE[piece.type as PieceType] * 1.6;
        tactical += pieceValue >= 300 ? 8 : 4;
      } else if (cheapestAttacker !== null && cheapestAttacker < pieceValue) {
        loose += PIECE_PRESSURE[piece.type as PieceType] * 0.8;
        tactical += pieceValue >= 500 ? 6 : 3;
      }

      if (attackers.length >= 2 && pieceValue >= 300) {
        tactical += 6;
      }
    }
  }

  // Checks and direct king pressure.
  if (game.isCheck()) {
    tactical += 18;
    king += 18;
  }
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type !== "k") continue;
      const attackers = game.attackers(piece.square, by);
      king += Math.min(24, attackers.length * 8);
      tactical += Math.min(12, attackers.length * 4);
    }
  }

  // Pawn weaknesses: doubled, isolated and fixed pawns are long-term targets.
  const files = "abcdefgh";
  const enemyPawns: number[] = new Array(8).fill(0);
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type !== "p") continue;
      const file = files.indexOf(piece.square[0]);
      if (file >= 0) enemyPawns[file] += 1;
    }
  }
  for (let file = 0; file < 8; file += 1) {
    if (enemyPawns[file] > 1) structure += (enemyPawns[file] - 1) * 5;
    if (enemyPawns[file] > 0) {
      const left = file > 0 ? enemyPawns[file - 1] : 0;
      const right = file < 7 ? enemyPawns[file + 1] : 0;
      if (left === 0 && right === 0) structure += 4;
    }
  }

  // Central control by pawns and knights.
  for (const square of ["d4", "e4", "d5", "e5"] as const) {
    const attackers = game.attackers(square, by);
    for (const attacker of attackers) {
      const piece = game.get(attacker);
      if (piece && (piece.type === "p" || piece.type === "n")) {
        tactical += 2;
        break;
      }
    }
  }

  // Restriction: fewer legal replies means more pressure.
  const replies = game.moves().length;
  mobility = clamp(14 - replies * 0.45, 0, 14);

  return {
    loose: clamp(loose, 0, 100),
    tactical: clamp(tactical, 0, 100),
    king: clamp(king, 0, 100),
    structure: clamp(structure, 0, 100),
    mobility: clamp(mobility, 0, 100),
  };
}

/** Sum the profile into the 0..100 pressure score stored on a candidate. */
export function pressureTotal(profile: BotPressureProfile): number {
  return clamp(
    profile.loose + profile.tactical + profile.king + profile.structure + profile.mobility,
    0,
    100
  );
}

function applyMove(game: Chess, move: Move): Chess {
  const next = new Chess(game.fen());
  next.move({
    from: move.from,
    to: move.to,
    promotion: move.promotion,
  });
  return next;
}

/** Build one candidate from a legal move of the position. */
export function botCandidateFromMove(
  game: Chess,
  move: Move,
  scoreCp: number,
  multipv: number
): BotCandidate {
  const after = applyMove(game, move);
  const profile = positionPressure(after, move.color);
  return {
    uci: uciOf(move),
    san: move.san,
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    scoreCp,
    multipv,
    isCapture: Boolean(move.captured),
    isCheck: after.isCheck(),
    isPromotion: Boolean(move.promotion),
    isCastle: move.flags.includes("k") || move.flags.includes("q"),
    pressure: pressureTotal(profile),
    pressureProfile: profile,
  };
}

/**
 * Every legal move, used below the engine's UCI_Elo range. Scores are neutral:
 * the selection is driven by pressure and capture/check preferences, so the
 * bot still plays a plausible beginner move instead of a uniform lottery.
 */
export function botCandidatesFromLegalMoves(fen: string): BotCandidate[] {
  try {
    const game = new Chess(fen);
    const moves = game.moves({ verbose: true });
    return moves.map((move, index) =>
      botCandidateFromMove(game, move, 0, index + 1)
    );
  } catch {
    return [];
  }
}

/** Build a candidate from a UCI move and an engine score (side to move). */
export function botCandidateFromUci(
  fen: string,
  uci: string,
  scoreCp: number,
  multipv: number
): BotCandidate | null {
  try {
    const game = new Chess(fen);
    const move = game
      .moves({ verbose: true })
      .find((candidate) => uciOf(candidate) === uci);
    if (!move) return null;
    return botCandidateFromMove(game, move, scoreCp, multipv);
  } catch {
    return null;
  }
}

/** Pressure created by one move, exported for tests and UI hints. */
export function pressureForMove(fen: string, uci: string): number {
  const candidate = botCandidateFromUci(fen, uci, 0, 1);
  return candidate?.pressure ?? 0;
}

/** Sampling temperature: `solid` is tighter, `human` looser, `provoke` focused. */
export function botTemperatureForElo(elo: number, style: BotStyle = "human"): number {
  const base = temperatureForElo(elo);
  const factor = style === "solid" ? 0.65 : style === "provoke" ? 0.8 : 1.15;
  return Math.max(8, base * factor);
}

/** How often a human-style bot deliberately plays a suboptimal move. */
export function humanSlipChance(elo: number): number {
  if (elo >= 1600) return 0;
  return clamp((1600 - elo) / 2800, 0, 0.35);
}

/** Maximum centipawn loss allowed by each style at a given Elo. */
export function maxLossForStyle(elo: number, style: BotStyle): number {
  if (style === "solid") return 25 + elo * 0.04;
  if (style === "provoke") return 40 + elo * 0.09;
  return 90 + elo * 0.08;
}

/** Which pressure profile matches the typical errors of the Elo band. */
export function provokeTargetForElo(elo: number): BotProvokeTarget {
  if (elo < 800) return "hanging";
  if (elo < 1200) return "tactics";
  if (elo < 1600) return "king-safety";
  if (elo < 2000) return "calculation";
  return "prophylaxis";
}

function targetPressure(candidate: BotCandidate, target: BotProvokeTarget): number {
  const profile = candidate.pressureProfile;
  switch (target) {
    case "hanging":
      return profile.loose;
    case "tactics":
      return profile.tactical;
    case "king-safety":
      return profile.king;
    case "structure":
      return profile.structure;
    case "calculation":
      return profile.tactical + profile.king * 0.5;
    case "prophylaxis":
      return profile.mobility + profile.structure * 0.6;
  }
}

function weightedPick(
  entries: Array<{ candidate: BotCandidate; weight: number }>,
  random: () => number
): BotCandidate | null {
  if (!entries.length) return null;
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isFinite(total) || total <= 0) return entries[0].candidate;
  let ticket = clamp(random(), 0, 0.999999) * total;
  for (const entry of entries) {
    ticket -= entry.weight;
    if (ticket <= 0) return entry.candidate;
  }
  return entries[entries.length - 1].candidate;
}

/**
 * Pick a candidate according to the requested style. The best move is never
 * forced: even `solid` can pick a close alternative, which is what makes a
 * bot feel less like a tablebase.
 */
export function pickBotCandidate(
  candidates: BotCandidate[],
  options: BotPickOptions
): BotCandidate | null {
  if (!candidates.length) return null;
  const style = options.style ?? "human";
  const random = options.random ?? Math.random;
  const elo = Math.max(400, Math.min(3600, Math.round(options.elo)));
  const bestScore = Math.max(...candidates.map((candidate) => candidate.scoreCp));
  const temperature = botTemperatureForElo(elo, style);
  const maxLoss = maxLossForStyle(elo, style);
  const target = options.provokeTarget ?? provokeTargetForElo(elo);

  const withLoss = candidates.map((candidate) => ({
    candidate,
    loss: Math.max(0, bestScore - candidate.scoreCp),
  }));

  if (style === "human" && random() < humanSlipChance(elo)) {
    const slips = withLoss.filter(
      (entry) =>
        entry.loss >= 40 &&
        entry.loss <= maxLoss &&
        (entry.candidate.isCapture ||
          entry.candidate.isCheck ||
          entry.candidate.pressure >= 12)
    );
    if (slips.length) {
      const picked = weightedPick(
        slips.map((entry) => ({
          candidate: entry.candidate,
          weight:
            1 +
            entry.candidate.pressure / 18 +
            (entry.candidate.isCapture ? 0.6 : 0) +
            (entry.candidate.isCheck ? 0.4 : 0),
        })),
        random
      );
      if (picked) return picked;
    }
  }

  const allowed =
    style === "provoke"
      ? withLoss.filter((entry) => entry.loss <= maxLoss)
      : withLoss;
  const pool = allowed.length ? allowed : withLoss;

  return weightedPick(
    pool.map((entry) => {
      const base = Math.exp(-entry.loss / Math.max(1, temperature));
      if (style === "provoke") {
        const pressure = targetPressure(entry.candidate, target);
        return {
          candidate: entry.candidate,
          weight: base * (1 + pressure / 12 + (entry.candidate.isCapture ? 0.2 : 0)),
        };
      }
      if (style === "human") {
        const bonus =
          1 +
          entry.candidate.pressure / 60 +
          (entry.candidate.isCapture ? 0.18 : 0) +
          (entry.candidate.isCheck ? 0.12 : 0);
        return { candidate: entry.candidate, weight: base * bonus };
      }
      return { candidate: entry.candidate, weight: base };
    }),
    random
  );
}
