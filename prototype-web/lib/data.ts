export interface EngineProfile {
  id: string;
  name: string;
  version: string;
  label: string;
  theoreticalElo: number;
  kind: "max" | "uci" | "skill";
  path?: string;
  available: boolean;
  options?: Record<string, string | number | boolean>;
}

/**
 * The only engine shipped with ChessCoach. It is the real Stockfish 19 Lite
 * WASM build served from /engine, not a placeholder path.
 */
export const STOCKFISH_ENGINE: EngineProfile = {
  id: "sf19-lite-wasm",
  name: "Stockfish 19 Lite",
  version: "WASM",
  label: "Force max",
  theoreticalElo: 3600,
  kind: "max",
  path: "/engine/stockfish-19-lite-single.js",
  available: true,
  options: { Threads: 1, Hash: 64, MultiPV: 5 },
};

export const ENGINES: EngineProfile[] = [STOCKFISH_ENGINE];

export interface ImportedGame {
  id: string;
  white: string;
  whiteElo?: number;
  black: string;
  blackElo?: number;
  event: string;
  date: string;
  moves: number;
  result: string;
  status: "analysée" | "importée";
  type: "live" | "daily";
  url: string;
  pgn: string;
  opening?: string;
  timeControl?: string;
  termination?: string;
  importedAt: number;
}

export const GAMES_KEY = "chesscoach.games.v1";

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : 0;
}

export function loadGames(): ImportedGame[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const games: ImportedGame[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const game = item as Record<string, unknown>;
      const id = typeof game.id === "string" ? game.id.trim() : "";
      const pgn = typeof game.pgn === "string" ? game.pgn : "";
      if (!id || !pgn.trim()) continue;
      games.push({
        id,
        white: textOr(game.white, "Blancs"),
        black: textOr(game.black, "Noirs"),
        whiteElo: optionalNumber(game.whiteElo),
        blackElo: optionalNumber(game.blackElo),
        event: textOr(game.event, "Partie importée"),
        date: textOr(game.date, ""),
        moves: nonNegativeInt(game.moves),
        result: textOr(game.result, "*"),
        status: game.status === "analysée" ? "analysée" : "importée",
        type: game.type === "daily" ? "daily" : "live",
        url: textOr(game.url, ""),
        pgn,
        opening: optionalText(game.opening),
        timeControl: optionalText(game.timeControl),
        termination: optionalText(game.termination),
        importedAt: nonNegativeInt(game.importedAt),
      });
    }
    return games;
  } catch {
    return [];
  }
}

export function saveGames(games: ImportedGame[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(games));
  } catch {
    // Local storage may be full or disabled; the app keeps working in memory.
  }
}
