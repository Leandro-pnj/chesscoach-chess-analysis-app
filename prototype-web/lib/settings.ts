import type { Color } from "./chess";
import { clampElo } from "./engine/elo";

export interface AppSettings {
  /** Target depth for the full-strength best-move search. */
  bestDepth: number;
  /** Target depth for the limited engine and the adapted-move re-evaluation. */
  adaptedDepth: number;
  /** Search time per move, in seconds. A warning is shown below 1 s. */
  timeLimit: number;
  threads: number;
  hash: number;
  multipv: number;
  /**
   * The user's Elo. It drives both the classification thresholds and the
   * limited engine that proposes the adapted move: there is no separate
   * adapted-Elo setting anymore.
   */
  userElo: number;
  /** The side the user plays. It orients mate badges and the « Vous » tag. */
  userColor: Color;
  showArrows: boolean;
  showCoordinates: boolean;
  animations: boolean;
  engineSound: boolean;
  autoAnalyze: boolean;
  keepLogs: boolean;
  /** Replay duration in seconds for error correction. */
  errorReplayDuration: number;
  /** Selected move classifications for error correction. */
  errorClassifications: string[];
  /** Number of games to analyze for error correction. */
  errorGameCount: number;
}

/**
 * Error types the « Erreurs de mes parties » exercise can replay. They match
 * the classification keys produced by the game analysis (`blunder`, `mistake`
 * and `missed`); inaccuracies are not part of the trainer.
 */
export const ERROR_CLASSIFICATION_KEYS = ["BLUNDER", "MISTAKE", "MISSED"] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  bestDepth: 20,
  // The previous single depth used 70 % of the best-move depth to re-evaluate
  // the adapted move. Keeping 14 preserves that behaviour for existing saves.
  adaptedDepth: 14,
  timeLimit: 1.5,
  threads: 1,
  hash: 64,
  multipv: 5,
  userElo: 1600,
  userColor: "w",
  showArrows: true,
  showCoordinates: true,
  animations: true,
  engineSound: false,
  autoAnalyze: true,
  keepLogs: true,
  errorReplayDuration: 3,
  errorClassifications: [...ERROR_CLASSIFICATION_KEYS],
  errorGameCount: 10,
};

export const SETTINGS_KEY = "chesscoach.settings.v2";

export function timeLimitWarning(settings: AppSettings): string | null {
  if (settings.timeLimit >= 1) return null;
  return "Temps par coup inférieur à 1 s : l'analyse peut être moins fiable, surtout en fin de partie.";
}

function clampDepth(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.max(6, Math.min(40, Math.round(numeric)));
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  round = false
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const numeric = round ? Math.round(value) : value;
  return Math.max(min, Math.min(max, numeric));
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeErrorClassifications(value: unknown): string[] {
  if (!Array.isArray(value)) return [...ERROR_CLASSIFICATION_KEYS];
  const keys = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    // The old « Inexactitude » option never matched an error surfaced by the
    // exercise. Map it to the third type the analysis actually produces.
    const key = entry === "INACCURACY" ? "MISSED" : entry;
    if ((ERROR_CLASSIFICATION_KEYS as readonly string[]).includes(key)) keys.add(key);
  }
  return keys.size > 0 ? [...keys] : [...ERROR_CLASSIFICATION_KEYS];
}

export function normalizeSettings(input: Partial<AppSettings>): AppSettings {
  const legacy = input as Partial<AppSettings> & { depth?: number };
  const legacyDepth = typeof legacy.depth === "number" ? legacy.depth : undefined;
  const merged = { ...DEFAULT_SETTINGS, ...input };
  // Explicit mapping: the legacy `adaptedElo` and `calibration` fields from
  // older saves are intentionally dropped. A single Elo now drives both the
  // classification and the adapted move. The old single `depth` is split into
  // two independent depths; its 70 % value keeps the previous adapted search.
  return {
    bestDepth: clampDepth(input.bestDepth ?? legacyDepth, DEFAULT_SETTINGS.bestDepth),
    adaptedDepth: clampDepth(
      input.adaptedDepth ?? (legacyDepth === undefined ? undefined : legacyDepth * 0.7),
      DEFAULT_SETTINGS.adaptedDepth
    ),
    timeLimit: clampNumber(merged.timeLimit, 0.2, 20, DEFAULT_SETTINGS.timeLimit),
    threads: clampNumber(merged.threads, 1, 16, DEFAULT_SETTINGS.threads, true),
    hash: clampNumber(merged.hash, 16, 2048, DEFAULT_SETTINGS.hash, true),
    multipv: clampNumber(merged.multipv, 5, 10, DEFAULT_SETTINGS.multipv, true),
    userElo: clampElo(merged.userElo),
    userColor: input.userColor === "b" ? "b" : "w",
    showArrows: booleanOr(merged.showArrows, DEFAULT_SETTINGS.showArrows),
    showCoordinates: booleanOr(merged.showCoordinates, DEFAULT_SETTINGS.showCoordinates),
    animations: booleanOr(merged.animations, DEFAULT_SETTINGS.animations),
    engineSound: booleanOr(merged.engineSound, DEFAULT_SETTINGS.engineSound),
    autoAnalyze: booleanOr(merged.autoAnalyze, DEFAULT_SETTINGS.autoAnalyze),
    keepLogs: booleanOr(merged.keepLogs, DEFAULT_SETTINGS.keepLogs),
    errorReplayDuration: clampNumber(
      merged.errorReplayDuration,
      1,
      10,
      DEFAULT_SETTINGS.errorReplayDuration,
      true
    ),
    errorClassifications: normalizeErrorClassifications(merged.errorClassifications),
    errorGameCount: clampNumber(
      merged.errorGameCount,
      1,
      50,
      DEFAULT_SETTINGS.errorGameCount,
      true
    ),
  };
}

export function loadSettings(): AppSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === "undefined") return;
  try {
    // Security: Only stores non-sensitive UI preferences (no PII, no credentials).
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in private mode; the app still works.
  }
}
