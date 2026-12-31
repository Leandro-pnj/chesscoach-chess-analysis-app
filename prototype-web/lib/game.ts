import { Chess } from "chess.js";
import type { Color, HistoryEntry, PieceType } from "./chess";
import type { ImportedGame } from "./data";

export interface GameInfo {
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result?: string;
  event?: string;
  date?: string;
  timeControl?: string;
  termination?: string;
  url?: string;
  /** True when the current position comes from a real imported game. */
  imported: boolean;
}

export interface PlayedMoveInfo {
  san: string;
  from: string;
  to: string;
  uci: string;
  captured?: PieceType;
  color: Color;
  fen: string;
}

export function samePosition(a: string, b: string): boolean {
  return a.split(" ").slice(0, 4).join(" ") === b.split(" ").slice(0, 4).join(" ");
}

/**
 * Compare only the piece placement. Recognition cannot reliably infer whose
 * turn it is, so live tracking must not treat a turn-only difference as a new
 * position (otherwise every Black-to-move frame is reset to White).
 */
export function samePlacement(a: string, b: string): boolean {
  return (a.split(" ")[0] ?? "") === (b.split(" ")[0] ?? "");
}

export function gameInfoFromImported(game: ImportedGame): GameInfo {
  return {
    white: game.white,
    black: game.black,
    whiteElo: game.whiteElo,
    blackElo: game.blackElo,
    result: game.result,
    event: game.event,
    date: game.date,
    timeControl: game.timeControl,
    termination: game.termination,
    url: game.url,
    imported: true,
  };
}

export interface PgnLoadResult {
  ok: boolean;
  history?: HistoryEntry[];
  info?: GameInfo;
  error?: string;
}

/**
 * Replay a PGN locally with chess.js. Headers are kept as metadata; moves are
 * validated by the rules engine, never trusted blindly.
 */
export function historyFromPgn(pgn: string): PgnLoadResult {
  try {
    const loaded = new Chess();
    loaded.loadPgn(pgn);
    const headers = loaded.header();
    const moves = loaded.history({ verbose: true });
    if (!moves.length) return { ok: false, error: "Le PGN ne contient aucun coup." };
    const startFen = headers.FEN && headers.FEN !== "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
      ? headers.FEN
      : "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const replay = new Chess(startFen);
    const entries: HistoryEntry[] = [
      {
        id: "pgn-start",
        san: "Position initiale",
        fen: replay.fen(),
      },
    ];
    for (const [index, move] of moves.entries()) {
      const played = replay.move(move.san);
      entries.push({
        id: `pgn-${index}`,
        san: played.san,
        fen: replay.fen(),
        from: played.from,
        to: played.to,
        uci: `${played.from}${played.to}${played.promotion ?? ""}`,
        captured: played.captured as PieceType | undefined,
        color: played.color as Color,
      });
    }
    const elo = (value: string | null | undefined) => {
      if (!value) return undefined;
      const parsed = Number(String(value).replace(/[^\d]/g, ""));
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    };
    const info: GameInfo = {
      white: headers.White ?? "Blancs",
      black: headers.Black ?? "Noirs",
      whiteElo: elo(headers.WhiteElo),
      blackElo: elo(headers.BlackElo),
      result: headers.Result ?? "*",
      event: headers.Event ?? "PGN importé",
      date: headers.Date ?? "",
      timeControl: headers.TimeControl ?? undefined,
      termination: headers.Termination ?? undefined,
      imported: true,
    };
    return { ok: true, history: entries, info };
  } catch {
    return { ok: false, error: "PGN illisible ou position illégale. Vérifiez la notation SAN." };
  }
}

/**
 * Find the single legal move that transforms `fromFen` into `toFen`. Used by
 * live screen capture to append a real move instead of resetting the history.
 */
export function moveBetween(fromFen: string, toFen: string): PlayedMoveInfo | null {
  let game: Chess;
  try {
    game = new Chess(fromFen);
  } catch {
    return null;
  }
  // Compare the placement only. Recognition often gets the turn wrong (it
  // defaults to White and cannot always tell whose move it is), while the
  // board itself is enough to identify the legal move that was played. The
  // returned FEN comes from chess.js, so it carries the real turn, castling
  // rights and en-passant square.
  const target = toFen.split(" ")[0] ?? "";
  const moves = game.moves({ verbose: true });
  for (const move of moves) {
    const played = game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    if (!played) continue;
    const candidateFen = game.fen();
    game.undo();
    if (candidateFen.split(" ")[0] === target) {
      return {
        san: played.san,
        from: played.from,
        to: played.to,
        uci: `${played.from}${played.to}${played.promotion ?? ""}`,
        captured: played.captured as PieceType | undefined,
        color: played.color as Color,
        fen: candidateFen,
      };
    }
  }
  return null;
}

export interface TrainingHistoryEntry {
  classification: string;
  label: string;
  san: string;
  at: number;
  /** Position before the played move, when the result was recorded. */
  fen?: string;
  /** Engine best move in SAN, when recorded. */
  bestSan?: string;
  /** Centipawn loss of the played move, when recorded. */
  lossCp?: number;
  /** Elo used for the classification, when recorded. */
  userElo?: number;
}

export interface TrainingStats {
  sessions: number;
  positions: number;
  best: number;
  lastAt: number | null;
  history: TrainingHistoryEntry[];
}

export const TRAINING_KEY = "chesscoach.training.v1";

export const EMPTY_TRAINING: TrainingStats = {
  sessions: 0,
  positions: 0,
  best: 0,
  lastAt: null,
  history: [],
};

function normalizeTrainingHistory(input: unknown): TrainingHistoryEntry[] {
  if (!Array.isArray(input)) return [];
  const entries: TrainingHistoryEntry[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const san = typeof entry.san === "string" ? entry.san.trim() : "";
    const at = typeof entry.at === "number" && Number.isFinite(entry.at) ? entry.at : 0;
    if (!san || at <= 0) continue;
    const classification = typeof entry.classification === "string" ? entry.classification : "";
    const label = typeof entry.label === "string" && entry.label ? entry.label : classification;
    entries.push({
      classification,
      label,
      san,
      at,
      fen: typeof entry.fen === "string" && entry.fen ? entry.fen : undefined,
      bestSan: typeof entry.bestSan === "string" && entry.bestSan ? entry.bestSan : undefined,
      lossCp:
        typeof entry.lossCp === "number" && Number.isFinite(entry.lossCp) ? entry.lossCp : undefined,
      userElo:
        typeof entry.userElo === "number" && Number.isFinite(entry.userElo) ? entry.userElo : undefined,
    });
  }
  return entries.slice(-40);
}

/**
 * Build a real, random-but-legal training position. No canned puzzle data is
 * involved: the moves are generated by chess.js from the standard start.
 */
export function createRandomTrainingHistory(plies = 10): HistoryEntry[] {
  const game = new Chess();
  const entries: HistoryEntry[] = [{ id: "training-start", san: "Position initiale", fen: game.fen() }];
  for (let index = 0; index < plies; index += 1) {
    const moves = game.moves({ verbose: true });
    if (!moves.length) break;
    const move = moves[Math.floor(Math.random() * moves.length)];
    const played = game.move(move);
    entries.push({
      id: `training-${index}`,
      san: played.san,
      fen: game.fen(),
      from: played.from,
      to: played.to,
      uci: `${played.from}${played.to}${played.promotion ?? ""}`,
      captured: played.captured as PieceType | undefined,
      color: played.color as Color,
    });
  }
  return entries;
}

function trainingCounter(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function loadTrainingStats(): TrainingStats {
  if (typeof localStorage === "undefined") return EMPTY_TRAINING;
  try {
    const raw = localStorage.getItem(TRAINING_KEY);
    if (!raw) return EMPTY_TRAINING;
    const parsed = JSON.parse(raw) as Partial<TrainingStats>;
    return {
      sessions: trainingCounter(parsed.sessions),
      positions: trainingCounter(parsed.positions),
      best: trainingCounter(parsed.best),
      lastAt:
        typeof parsed.lastAt === "number" && Number.isFinite(parsed.lastAt) && parsed.lastAt > 0
          ? parsed.lastAt
          : null,
      history: normalizeTrainingHistory(parsed.history),
    };
  } catch {
    return EMPTY_TRAINING;
  }
}

export function saveTrainingStats(stats: TrainingStats): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(TRAINING_KEY, JSON.stringify(stats));
  } catch {
    // Storage can be full or disabled; the session still works in memory.
  }
}
