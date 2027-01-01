import type { ClassificationKey } from "../engine/classify";
import type { Color, PieceType } from "../chess";
import type { GameReview } from "./types";

/** A move flagged as worth correcting. */
export interface ErrorItem {
  game: GameReview;
  ply: number;
  fenBefore: string;
  san: string;
  bestSan: string;
  bestFrom: string;
  bestTo: string;
  classificationKey: ClassificationKey;
  classificationLabel: string;
  lossCp: number;
  accuracy: number;
  /** Piece type captured by the move (undefined for en-passant / non-captures). */
  captured?: PieceType;
  /** Color of the player who made the mistake. */
  color: Color;
}

export const ERROR_KEYS: ClassificationKey[] = [
  "mistake",
  "blunder",
  "missed",
];

const ERROR_REVIEW_KEY = "chesscoach.errorreview.v1";

/** Stable key identifying one corrected error inside a game. */
export function errorReviewKey(gameId: string, ply: number): string {
  return `${gameId}:${ply}`;
}

export interface ErrorReviewStore {
  /** Game ids fully analysed with no pending errors left to correct. */
  reviewedGameIds: string[];
  /** Per-game: number of errors found by the analysis. */
  gameErrorCounts: Record<string, number>;
  /** Keys (`gameId:ply`) of the errors the player has corrected. */
  resolvedErrorKeys: string[];
}

function emptyStore(): ErrorReviewStore {
  return { reviewedGameIds: [], gameErrorCounts: {}, resolvedErrorKeys: [] };
}

function normalizeGameErrorCounts(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const counts: Record<string, number> = {};
  for (const [gameId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!gameId || typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) continue;
    counts[gameId] = Math.round(raw);
  }
  return counts;
}

/** Load the error review store from localStorage. Returns an empty default if unavailable or corrupted. */
export function loadErrorReviewStore(): ErrorReviewStore {
  if (typeof localStorage === "undefined") return emptyStore();
  try {
    const raw = localStorage.getItem(ERROR_REVIEW_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<ErrorReviewStore>;
    return {
      reviewedGameIds: Array.isArray(parsed.reviewedGameIds)
        ? parsed.reviewedGameIds.filter((id): id is string => typeof id === "string")
        : [],
      gameErrorCounts: normalizeGameErrorCounts(parsed.gameErrorCounts),
      resolvedErrorKeys: Array.isArray(parsed.resolvedErrorKeys)
        ? parsed.resolvedErrorKeys.filter((key): key is string => typeof key === "string")
        : [],
    };
  } catch {
    return emptyStore();
  }
}

/** Count how many errors of one game have already been corrected. */
export function resolvedErrorCount(store: ErrorReviewStore, gameId: string): number {
  const prefix = `${gameId}:`;
  let count = 0;
  for (const key of store.resolvedErrorKeys) {
    if (key.startsWith(prefix)) count += 1;
  }
  return count;
}

/**
 * Record one corrected error. The game only joins `reviewedGameIds` once every
 * error found by the analysis has been corrected, so closing the trainer early
 * cannot hide the remaining errors on a later run.
 */
export function markErrorResolved(
  store: ErrorReviewStore,
  gameId: string,
  ply: number
): ErrorReviewStore {
  const key = errorReviewKey(gameId, ply);
  if (!store.resolvedErrorKeys.includes(key)) {
    store.resolvedErrorKeys.push(key);
  }

  const resolved = resolvedErrorCount(store, gameId);
  const total = store.gameErrorCounts[gameId] ?? resolved;
  if (resolved >= total) {
    if (!store.reviewedGameIds.includes(gameId)) {
      store.reviewedGameIds.push(gameId);
    }
  } else {
    store.reviewedGameIds = store.reviewedGameIds.filter((id) => id !== gameId);
  }
  return store;
}

/** Save the error review store to localStorage. No-op if storage is unavailable. */
export function saveErrorReviewStore(store: ErrorReviewStore): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ERROR_REVIEW_KEY, JSON.stringify(store));
  } catch {
    // Storage unavailable: the in-memory store still works for the session.
  }
}

/** Reset the error review store, allowing re-analysis of all games. */
export function resetErrorReviewStore(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(ERROR_REVIEW_KEY);
  } catch {
    // ignore
  }
}

/** Extract the error moves from a review, in the order they were played. */
export function errorsFromReview(review: GameReview, userColor?: Color): ErrorItem[] {
  const errors: ErrorItem[] = [];
  for (const move of review.moves) {
    if (!ERROR_KEYS.includes(move.classification.key)) continue;
    // When a user color is supplied, only keep mistakes the player actually
    // made — the trainer is for correcting *your* errors, not the opponent's.
    if (userColor && move.color !== userColor) continue;
    errors.push({
      game: review,
      ply: move.ply,
      fenBefore: move.fenBefore,
      san: move.san,
      bestSan: move.bestSan,
      bestFrom: move.bestFrom,
      bestTo: move.bestTo,
      classificationKey: move.classification.key,
      classificationLabel: move.classification.label,
      lossCp: move.lossCp,
      accuracy: move.accuracy,
      captured: move.captured,
      color: move.color,
    });
  }
  return errors;
}

/** Count errors in a review. */
export function errorCount(review: GameReview): number {
  let count = 0;
  for (const move of review.moves) {
    if (ERROR_KEYS.includes(move.classification.key)) count += 1;
  }
  return count;
}

/**
 * Keep only the error types selected in the preferences. An empty selection
 * means "no filter" so a missing or hand-edited setting never hides everything.
 */
export function filterErrorsByClassifications(
  errors: ErrorItem[],
  classifications: readonly string[]
): ErrorItem[] {
  if (classifications.length === 0) return errors;
  const allowed = new Set(classifications.map((key) => key.toUpperCase()));
  return errors.filter((error) => allowed.has(error.classificationKey.toUpperCase()));
}
