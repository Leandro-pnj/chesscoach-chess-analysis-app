import { historyFromPgn, type GameInfo } from "../game";
import type { Color, HistoryEntry } from "../chess";
import type {
  ChessComGame,
  ClockSnapshot,
  ParsedChessComGame,
} from "./types";

export class PgnParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PgnParseError";
  }
}

/** Parse the `[Key "Value"]` header block of a PGN. */
export function pgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\r?$/gm;
  for (const match of pgn.matchAll(regex)) {
    headers[match[1]] = match[2].replace(/\\"/g, '"');
  }
  return headers;
}

/** "https://www.chess.com/openings/Modern-Defense" → "Modern Defense". */
export function openingNameFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const segment = url.split("/").filter(Boolean).pop();
  if (!segment) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    decoded = segment;
  }
  const cleaned = decoded
    .replace(/-/g, " ")
    .replace(/\s+\d+\.{1,3}.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || undefined;
}

/** Parse a Chess.com clock such as `0:09:47`, `0:02:59.9` or `1:02:03`. */
export function parseClock(value: string): number | null {
  const match = value.match(/^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (![hours, minutes, seconds].every(Number.isFinite)) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Extract one clock per ply from the PGN comments. Chess.com writes
 * `{[%clk 0:09:47]}` after every move. A missing comment yields `null`, so
 * the UI can hide the clock instead of inventing a value.
 */
export function extractMoveClocks(pgn: string, expectedMoves: number): (number | null)[] {
  const body = pgn.replace(/^\[[^\]]*\]\s*$/gm, "");
  const clocks: (number | null)[] = [];
  let lastSanIndex = -1;
  const tokens = body.match(/\{[^}]*\}|[^\s{}]+/g) ?? [];
  for (const raw of tokens) {
    if (raw.startsWith("{")) {
      if (lastSanIndex < 0 || clocks[lastSanIndex] !== null) continue;
      const match = raw.match(/\[%clk\s+([^\]]+)\]/);
      if (!match) continue;
      clocks[lastSanIndex] = parseClock(match[1].trim());
      continue;
    }
    let token = raw;
    if (/^\d+\.+/.test(token)) token = token.replace(/^\d+\.+/, "");
    if (!token) continue;
    if (token === "..." || token.startsWith("$")) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
    clocks.push(null);
    lastSanIndex = clocks.length - 1;
  }
  while (clocks.length < expectedMoves) clocks.push(null);
  return clocks.slice(0, expectedMoves);
}

function parseTimeControlBase(value?: string): number | null {
  if (!value) return null;
  const match = value.match(/^(\d+)(?:\+\d+)?$/);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/**
 * Initial clock shown above the board. It comes from `TimeControl` when it is
 * a simple base (e.g. `600` or `600+5`). Otherwise the first `%clk` of each
 * colour is used.
 */
export function initialClocks(
  timeControl: string | undefined,
  clocks: (number | null)[],
  history: HistoryEntry[]
): ClockSnapshot {
  const base = parseTimeControlBase(timeControl);
  if (base !== null) return { w: base, b: base };
  let white: number | null = null;
  let black: number | null = null;
  for (let index = 1; index < history.length; index += 1) {
    const color = history[index].color ?? (index % 2 === 1 ? "w" : "b");
    const value = clocks[index - 1] ?? null;
    if (value === null) continue;
    if (color === "w" && white === null) white = value;
    if (color === "b" && black === null) black = value;
  }
  return { w: white, b: black };
}

function buildClockSnapshots(
  history: HistoryEntry[],
  values: (number | null)[],
  initial: ClockSnapshot,
  hasClocks: boolean
): ClockSnapshot[] {
  if (!hasClocks) return history.map(() => ({ w: null, b: null }));
  const snapshots: ClockSnapshot[] = [{ ...initial }];
  for (let index = 1; index < history.length; index += 1) {
    const previous = snapshots[index - 1];
    const color = history[index].color ?? (index % 2 === 1 ? "w" : "b");
    const value = values[index - 1] ?? null;
    snapshots.push({
      w: color === "w" && value !== null ? value : previous.w,
      b: color === "b" && value !== null ? value : previous.b,
    });
  }
  return snapshots;
}

/** Replay a Chess.com PGN and attach clocks, opening and real metadata. */
export function parseChessComPgn(game: ChessComGame): ParsedChessComGame {
  if (!game.pgn.trim()) {
    throw new PgnParseError("Cette partie ne contient pas encore de PGN exploitable.");
  }
  const loaded = historyFromPgn(game.pgn);
  if (!loaded.ok || !loaded.history?.length) {
    throw new PgnParseError(loaded.error ?? "PGN Chess.com illisible.");
  }
  const history = loaded.history;
  const headers = pgnHeaders(game.pgn);
  const clockValues = extractMoveClocks(game.pgn, history.length - 1);
  const hasClocks = clockValues.some((value) => value !== null);
  const initialClock = initialClocks(
    headers.TimeControl ?? game.timeControl,
    clockValues,
    history
  );
  const clocks = buildClockSnapshots(history, clockValues, initialClock, hasClocks);
  const openingName =
    openingNameFromUrl(headers.ECOUrl) ??
    openingNameFromUrl(game.eco) ??
    (headers.Opening ? headers.Opening.trim() : undefined);

  const info: GameInfo = {
    white: game.white.username || loaded.info?.white || "Blancs",
    black: game.black.username || loaded.info?.black || "Noirs",
    whiteElo: game.white.rating ?? loaded.info?.whiteElo,
    blackElo: game.black.rating ?? loaded.info?.blackElo,
    result: game.result,
    event: headers.Event ?? "Chess.com",
    date: headers.Date ?? headers.UTCDate ?? loaded.info?.date,
    timeControl: headers.TimeControl ?? game.timeControl,
    termination: headers.Termination ?? loaded.info?.termination,
    url: game.url,
    imported: true,
  };

  return {
    game,
    history,
    info,
    clocks,
    initialClock,
    openingName,
    firstMoveSan: history[1]?.san,
    hasClocks,
  };
}

/** The side the configured username played, when it appears in the game. */
export function userColorForGame(game: ChessComGame, username: string): Color | undefined {
  const needle = username.trim().toLowerCase();
  if (!needle) return undefined;
  if (game.white.username.trim().toLowerCase() === needle) return "w";
  if (game.black.username.trim().toLowerCase() === needle) return "b";
  return undefined;
}

export function gameMoveCount(game: ChessComGame): number {
  // Strip headers first: an ECOUrl such as ".../Modern-Defense-1.e4" contains
  // a move number and must not be counted.
  const body = game.pgn.replace(/^\[[^\]]*\]\s*$/gm, "");
  // Chess.com repeats the number for Black ("1... Nf6") and clock values can
  // contain decimals ("0:02:58.7"). Only a number followed by a dot and then a
  // non-digit, preceded by whitespace or the start, is a real move number.
  let last = 0;
  for (const match of body.matchAll(/(?:^|\s)(\d+)\.(?!\d)/g)) {
    last = Math.max(last, Number(match[1]));
  }
  return last;
}

/** Compact clock used by the player strips. */
export function formatClock(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, seconds);
  if (total >= 3600) {
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = Math.floor(total % 60);
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  if (total >= 10) {
    const minutes = Math.floor(total / 60);
    const secs = Math.floor(total % 60);
    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }
  // Compute tenths from an integer count to avoid binary floating-point
  // truncation (2.3 * 10 can land at 22.999999 and display 0:02.2).
  const totalTenths = Math.floor(total * 10 + 1e-6);
  const whole = Math.floor(totalTenths / 10);
  const tenths = totalTenths % 10;
  return `0:${String(whole).padStart(2, "0")}${tenths ? `.${tenths}` : ""}`;
}

/** "600+5" → "10 min + 5 s". */
export function timeControlLabel(timeControl?: string, timeClass?: string): string {
  if (!timeControl) return timeClass ?? "—";
  const match = timeControl.match(/^(\d+)(?:\+(\d+))?$/);
  if (match) {
    const base = Number(match[1]);
    const increment = match[2] ? Number(match[2]) : 0;
    const baseLabel =
      base >= 3600
        ? `${Math.round((base / 3600) * 10) / 10} h`
        : base >= 60
          ? `${Math.round((base / 60) * 10) / 10} min`
          : `${base} s`;
    return increment > 0 ? `${baseLabel} + ${increment} s` : baseLabel;
  }
  if (timeControl.startsWith("1/")) {
    const secondsPerMove = Number(timeControl.slice(2));
    if (Number.isFinite(secondsPerMove) && secondsPerMove > 0) {
      if (secondsPerMove >= 86400) {
        const days = Math.round((secondsPerMove / 86400) * 10) / 10;
        return `${days} jour${days > 1 ? "s" : ""}/coup`;
      }
      if (secondsPerMove >= 3600) {
        const hours = Math.round((secondsPerMove / 3600) * 10) / 10;
        return `${hours} h/coup`;
      }
      return `${Math.round(secondsPerMove / 60)} min/coup`;
    }
    return "1 jour/coup";
  }
  return timeControl;
}
