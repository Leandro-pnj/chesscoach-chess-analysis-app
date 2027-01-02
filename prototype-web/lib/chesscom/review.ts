import { Chess } from "chess.js";
import type { Color, MoveHint } from "../chess";
import { isBookMove } from "../engine/book";
import {
  classifyMove,
  isSacrifice,
  thresholdsForElo,
  type Classification,
  type ClassificationKey,
} from "../engine/classify";
import { CancelledError, EngineManager, type ReviewPosition } from "../engine/manager";
import {
  centipawnLoss,
  estimateElo,
  moveAccuracy,
  weightedAccuracy,
} from "./accuracy";
import { buildCoachExplanation, openingLine } from "./coach";
import { parseChessComPgn } from "./pgn";
import type {
  ChessComGame,
  CoachExplanation,
  EvalPoint,
  GameReview,
  ParsedChessComGame,
  PlayerReviewStats,
  ReviewOptions,
  ReviewedMove,
} from "./types";

export class CancelledGameError extends Error {
  constructor() {
    super("Analyse de la partie annulée.");
    this.name = "CancelledGameError";
  }
}

/** Fast defaults for a full-game review: a whole game, not one deep position. */
export const DEFAULT_REVIEW_DEPTH = 12;
export const DEFAULT_REVIEW_MOVETIME = 280;
export const DEFAULT_REVIEW_MULTIPV = 3;

const CLASSIFICATION_KEYS: ClassificationKey[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
  "missed",
  "book",
];

interface PositionAnalysis {
  fen: string;
  turn: Color;
  /** Effective white-POV centipawns, mate scores included (±100000). */
  evalCp: number;
  /** White-POV mate distance: positive when White mates, negative when Black mates. */
  mate?: number;
  best?: MoveHint;
  top: MoveHint[];
  depth: number;
}

const reviewCache = new Map<string, GameReview>();

export function clearReviewCache(): void {
  reviewCache.clear();
}

export function reviewCacheKey(game: ChessComGame, options: ReviewOptions): string {
  return [
    game.id,
    // An in-progress game grows; a cached review must not survive new plies.
    `p${game.pgn.length}`,
    `d${options.depth}`,
    `t${options.movetime}`,
    `m${options.multipv}`,
    `e${options.userElo}`,
    `c${options.userColor}`,
  ].join("|");
}

/** Mate distance from the side to move to White's point of view. */
function whiteMate(mate: number | undefined, turn: Color): number | undefined {
  if (mate === undefined) return undefined;
  return turn === "w" ? mate : -mate;
}

/**
 * Analyse a terminal position without asking the engine. Stockfish returns no
 * PV on checkmate or stalemate, which would otherwise abort the review at the
 * very last ply.
 */
function terminalAnalysis(fen: string): PositionAnalysis | null {
  try {
    const game = new Chess(fen);
    const turn = game.turn() as Color;
    if (game.isCheckmate()) {
      return {
        fen,
        turn,
        evalCp: turn === "w" ? -100_000 : 100_000,
        top: [],
        depth: 0,
      };
    }
    if (game.isDraw() || game.isStalemate()) {
      return { fen, turn, evalCp: 0, top: [], depth: 0 };
    }
    return null;
  } catch {
    return null;
  }
}

function analysisFromEngine(fen: string, review: ReviewPosition): PositionAnalysis {
  return {
    fen,
    turn: review.turn,
    evalCp: review.evalCp,
    mate: whiteMate(review.mate, review.turn),
    best: review.best,
    top: review.top,
    depth: review.depth,
  };
}

function checkCancelled(options: ReviewOptions): void {
  if (options.isCancelled?.()) throw new CancelledGameError();
}

/**
 * Analyse every position of a Chess.com game once and reuse the result for
 * both the move that led to it and the move that leaves it. This halves the
 * engine work compared with evaluating each move twice.
 */
async function analysePositions(
  engine: EngineManager,
  parsed: ParsedChessComGame,
  options: ReviewOptions
): Promise<PositionAnalysis[]> {
  const total = parsed.history.length;
  const analyses: PositionAnalysis[] = [];
  for (let index = 0; index < total; index += 1) {
    checkCancelled(options);
    const entry = parsed.history[index];
    const terminal = terminalAnalysis(entry.fen);
    if (terminal) {
      analyses.push(terminal);
    } else {
      try {
        const review = await engine.reviewPosition({
          fen: entry.fen,
          depth: options.depth,
          movetime: options.movetime,
          multipv: options.multipv,
          elo: options.userElo,
        });
        analyses.push(analysisFromEngine(entry.fen, review));
      } catch (error) {
        if (error instanceof CancelledError) throw new CancelledGameError();
        throw error;
      }
    }
    const ratio = (index + 1) / total;
    const label =
      index === 0
        ? "Analyse de la position initiale…"
        : `Analyse du coup ${index}/${total - 1}…`;
    options.onProgress?.(Math.min(0.97, ratio * 0.97), label);
  }
  checkCancelled(options);
  options.onProgress?.(0.98, "Calcul de la précision…");
  return analyses;
}

function moverRating(parsed: ParsedChessComGame, color: Color): number {
  if (color === "w") {
    return parsed.game.white.rating ?? parsed.info.whiteElo ?? 1600;
  }
  return parsed.game.black.rating ?? parsed.info.blackElo ?? 1600;
}

function emptyCounts(): Record<ClassificationKey, number> {
  return CLASSIFICATION_KEYS.reduce(
    (counts, key) => ({ ...counts, [key]: 0 }),
    {} as Record<ClassificationKey, number>
  );
}

export interface BuildReviewedMoveInput {
  parsed: ParsedChessComGame;
  historyIndex: number;
  before: PositionAnalysis;
  after: PositionAnalysis;
  classification: Classification;
  isBook: boolean;
  isLastBook: boolean;
  accuracy: number;
  userColor: Color;
  /** True when the played move sacrifices material. */
  isSacrifice?: boolean;
}

/**
 * Assemble one reviewed ply from facts: engine evaluations, the played move,
 * the best alternative, clocks and the opening name. The coach text is
 * generated locally from these facts, never from a cloud model.
 */
export function buildReviewedMove(input: BuildReviewedMoveInput): ReviewedMove {
  const {
    parsed,
    historyIndex,
    before,
    after,
    classification,
    isBook,
    isLastBook,
    accuracy,
    userColor,
  } = input;
  const entry = parsed.history[historyIndex];
  const color = (entry.color ?? (historyIndex % 2 === 1 ? "w" : "b")) as Color;
  const uci =
    entry.uci ??
    (entry.from && entry.to ? `${entry.from}${entry.to}` : "");
  const best = before.best;
  const isBest = Boolean(best && best.uci === uci);
  const bestSan = best?.san ?? entry.san;
  const opening = isBook
    ? openingLine(parsed.openingName, parsed.firstMoveSan) ?? parsed.openingName
    : undefined;
  const lossCp = centipawnLoss(before.evalCp, after.evalCp, color);
  const explanation: CoachExplanation = buildCoachExplanation({
    san: entry.san,
    color,
    userColor,
    ply: historyIndex,
    classification,
    beforeCp: before.evalCp,
    afterCp: after.evalCp,
    bestSan,
    bestFrom: best?.from,
    bestTo: best?.to,
    playedFrom: entry.from,
    playedTo: entry.to,
    captured: entry.captured,
    check: entry.san.includes("+") || entry.san.includes("#"),
    mateBefore: before.mate,
    mateAfter: after.mate,
    openingName: opening,
    firstMoveSan: parsed.firstMoveSan,
    isBook,
    isLastBook,
    isBest,
    fenBefore: before.fen,
    fenAfter: after.fen,
    // Real engine facts: the principal variation before the move and the
    // opponent's actual best reply afterwards, so the coach can name the
    // concrete continuation instead of guessing.
    bestPv: best?.pv,
    replySan: after.best?.san,
    replyPv: after.best?.pv,
    replyCaptured: after.best?.captured,
    isMate: entry.san.includes("#"),
    isSacrifice: input.isSacrifice,
  });

  return {
    ply: historyIndex,
    san: entry.san,
    uci,
    from: entry.from ?? uci.slice(0, 2),
    to: entry.to ?? uci.slice(2, 4),
    color,
    fenBefore: before.fen,
    fenAfter: after.fen,
    classification,
    evalBeforeCp: before.evalCp,
    evalAfterCp: after.evalCp,
    mateBefore: before.mate,
    mateAfter: after.mate,
    best: best ?? {
      san: entry.san,
      from: entry.from ?? "",
      to: entry.to ?? "",
      uci,
      evalCp: before.evalCp,
      rank: 1,
      pv: [],
    },
    bestSan,
    bestFrom: best?.from ?? entry.from ?? "",
    bestTo: best?.to ?? entry.to ?? "",
    isBest,
    isBook,
    isLastBook,
    lossCp,
    accuracy,
    clock: parsed.clocks[historyIndex] ?? { w: null, b: null },
    openingName: opening,
    explanation,
    captured: entry.captured,
  };
}

function statsFor(color: Color, moves: ReviewedMove[]): PlayerReviewStats {
  const own = moves.filter((move) => move.color === color);
  const counts = emptyCounts();
  for (const move of own) counts[move.classification.key] += 1;
  const rated = own.filter((move) => !move.isBook);
  const accuracy = rated.length
    ? weightedAccuracy(
        rated.map((move) => ({
          accuracy: move.accuracy,
          // Sharp positions matter more: the evaluation swing of the move is a
          // transparent proxy for Chess.com's volatility weighting.
          weight: 1 + Math.min(2, Math.abs(move.evalBeforeCp - move.evalAfterCp) / 300),
        }))
      )
    : 0;
  const averageLossCp = rated.length
    ? Math.round(rated.reduce((sum, move) => sum + move.lossCp, 0) / rated.length)
    : 0;
  return {
    color,
    // A side with no rated move has no accuracy or Elo estimate; 0 marks the
    // absence instead of the 100 % / 2800 Elo that the empty weighted mean
    // would otherwise produce.
    accuracy: rated.length ? Math.round(accuracy * 10) / 10 : 0,
    estimatedElo: rated.length ? estimateElo(accuracy) : 0,
    averageLossCp,
    moves: own.length,
    counts,
  };
}

/**
 * Full local review of a Chess.com game.
 *
 * The public Chess.com API supplies the PGN; every evaluation comes from the
 * embedded Stockfish WASM. Results are cached in memory per game and settings,
 * progress is reported after each position, and cancellation is cooperative.
 */
export async function analyzeChessComGame(
  engine: EngineManager,
  game: ChessComGame,
  options: ReviewOptions
): Promise<GameReview> {
  const cacheKey = reviewCacheKey(game, options);
  const cached = reviewCache.get(cacheKey);
  if (cached) {
    options.onProgress?.(1, "Bilan déjà analysé.");
    return cached;
  }

  const parsed = parseChessComPgn(game);
  if (parsed.history.length < 2) {
    throw new Error("Cette partie ne contient aucun coup à analyser.");
  }

  options.onProgress?.(0, "Préparation de l'analyse…");
  const analyses = await analysePositions(engine, parsed, options);
  const userColor = options.userColor;

  const moves: ReviewedMove[] = [];
  const whiteElo = moverRating(parsed, "w");
  const blackElo = moverRating(parsed, "b");
  const thresholdsByColor: Record<Color, ReturnType<typeof thresholdsForElo>> = {
    w: thresholdsForElo(whiteElo),
    b: thresholdsForElo(blackElo),
  };
  // Find the last book move before assembling explanations so that move gets
  // the "last theoretical move" wording from the start.
  let lastBookIndex = 0;
  for (let index = 1; index < parsed.history.length; index += 1) {
    const entry = parsed.history[index];
    const before = analyses[index - 1];
    const uci = entry.uci ?? `${entry.from ?? ""}${entry.to ?? ""}`;
    if (uci && isBookMove(before.fen, uci)) lastBookIndex = index;
  }
  let previous: ReviewedMove | undefined;

  for (let index = 1; index < parsed.history.length; index += 1) {
    checkCancelled(options);
    const entry = parsed.history[index];
    const color = (entry.color ?? (index % 2 === 1 ? "w" : "b")) as Color;
    const before = analyses[index - 1];
    const after = analyses[index];
    const uci = entry.uci ?? `${entry.from ?? ""}${entry.to ?? ""}`;
    // `entry.fen` is the position after the move; the book and sacrifice
    // detectors both need the position before it.
    const isBook = Boolean(uci) && isBookMove(before.fen, uci);
    const opponentError = Boolean(
      previous &&
        previous.color !== color &&
        previous.classification.pointsLost >= thresholdsByColor[previous.color].mistake
    );
    const missedMate =
      before.mate !== undefined && (color === "w" ? before.mate > 0 : before.mate < 0);
    const sacrifice = Boolean(uci) && isSacrifice(before.fen, uci, color);
    const classification = classifyMove({
      beforeCp: before.evalCp,
      afterCp: after.evalCp,
      mover: color,
      elo: color === "w" ? whiteElo : blackElo,
      isBest: Boolean(before.best && before.best.uci === uci),
      isSacrifice: sacrifice,
      missedMate,
      opponentError,
      secondBestCp: before.top[1]?.evalCp,
      isBook,
    });
    const move = buildReviewedMove({
      parsed,
      historyIndex: index,
      before,
      after,
      classification,
      isBook,
      isLastBook: index === lastBookIndex,
      accuracy: moveAccuracy(before.evalCp, after.evalCp, color),
      userColor,
      isSacrifice: sacrifice,
    });
    moves.push(move);
    previous = move;
  }

  const evalSeries: EvalPoint[] = analyses.map((analysis, index) => ({
    ply: index,
    cp: analysis.evalCp,
    mate: analysis.mate,
  }));

  const review: GameReview = {
    game,
    info: parsed.info,
    history: parsed.history,
    clocks: parsed.clocks,
    moves,
    evalSeries,
    white: statsFor("w", moves),
    black: statsFor("b", moves),
    openingName: parsed.openingName,
    depth: options.depth,
    movetime: options.movetime,
    createdAt: Date.now(),
  };
  reviewCache.set(cacheKey, review);
  if (reviewCache.size > 12) {
    const first = reviewCache.keys().next().value;
    if (first) reviewCache.delete(first);
  }
  options.onProgress?.(1, "Bilan prêt.");
  return review;
}
