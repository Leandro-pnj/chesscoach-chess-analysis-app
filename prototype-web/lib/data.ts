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

export function loadGames(): ImportedGame[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ImportedGame[];
    return Array.isArray(parsed) ? parsed.filter((game) => game && game.pgn && game.id) : [];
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
