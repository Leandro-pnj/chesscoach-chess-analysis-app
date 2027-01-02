import { openingNameFromUrl, pgnHeaders } from "./pgn";
import type { ChessComGame, ChessComPlayer, ChessComProfile } from "./types";

export const CHESSCOM_API_BASE = "https://api.chess.com/pub";

export type ChessComErrorCode =
  | "not-found"
  | "rate-limited"
  | "network"
  | "server"
  | "invalid"
  | "forbidden"
  | "aborted";

export class ChessComError extends Error {
  readonly code: ChessComErrorCode;
  readonly status?: number;

  constructor(code: ChessComErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ChessComError";
    this.code = code;
    this.status = status;
  }
}

/** A French message suitable for the UI, without leaking raw API errors. */
export function chessComErrorMessage(error: unknown): string {
  if (error instanceof ChessComError) {
    switch (error.code) {
      case "not-found":
        return error.message || "Utilisateur Chess.com introuvable. Vérifiez le nom d'utilisateur.";
      case "rate-limited":
        return "L'API Chess.com limite temporairement les requêtes. Patientez une minute puis réessayez.";
      case "network":
        return "Connexion à Chess.com impossible. Vérifiez votre réseau puis réessayez.";
      case "server":
        return "Les serveurs Chess.com sont momentanément indisponibles. Réessayez plus tard.";
      case "forbidden":
        return "Chess.com refuse temporairement cette requête. Réessayez dans quelques instants.";
      case "aborted":
        return "Requête annulée.";
      default:
        return error.message || "Réponse Chess.com inattendue.";
    }
  }
  if (error instanceof Error && error.name === "AbortError") return "Requête annulée.";
  return "Connexion à Chess.com impossible. Vérifiez votre réseau puis réessayez.";
}

interface ApiPlayerRef {
  username?: string;
  rating?: number;
  result?: string;
}

interface ApiGame {
  url?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  start_time?: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  uuid?: string;
  /**
   * Ongoing daily games return player URLs (`"https://api.chess.com/pub/player/x"`)
   * instead of the `{ username, rating }` objects used by archives.
   */
  white?: ApiPlayerRef | string;
  black?: ApiPlayerRef | string;
  /** "white" or "black" on ongoing daily games. */
  turn?: string;
  /** Current FEN on ongoing daily games. */
  fen?: string;
  move_by?: number;
  last_activity?: number;
}

interface ApiProfile {
  username?: string;
  name?: string;
  avatar?: string;
  country?: string;
  url?: string;
  title?: string;
}

interface ApiGamesResponse {
  games?: ApiGame[];
}

interface ApiArchivesResponse {
  archives?: string[];
}

export interface ChessComClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  /** Minimum delay between requests, to be kind to the public API. */
  gapMs?: number;
  timeoutMs?: number;
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function optionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function arrayOrEmpty<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function countryCodeFromUrl(url?: string): string | undefined {
  if (typeof url !== "string" || !url) return undefined;
  const code = url.split("/").filter(Boolean).pop();
  return code && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : undefined;
}

function normalizeUsername(username: string): string {
  return username.trim().replace(/^@/, "");
}

function validateUsername(username: string): string {
  const clean = normalizeUsername(username);
  if (!/^[A-Za-z0-9_-]{1,50}$/.test(clean)) {
    throw new ChessComError(
      "invalid",
      "Nom d'utilisateur Chess.com invalide. Utilisez 1 à 50 lettres, chiffres, tirets ou underscores."
    );
  }
  return clean;
}

/** A player URL or username string, as returned for ongoing daily games. */
function usernameFromRef(raw: ApiPlayerRef | string | undefined): string | undefined {
  if (typeof raw === "string") {
    const value = raw.trim();
    if (!value) return undefined;
    try {
      const parsed = new URL(value);
      const segment = parsed.pathname.split("/").filter(Boolean).pop();
      return segment ? decodeURIComponent(segment) : undefined;
    } catch {
      return value;
    }
  }
  if (!raw || typeof raw !== "object") return undefined;
  return optionalString(raw.username);
}

function mapPlayer(
  raw: ApiPlayerRef | string | undefined,
  fallback: string,
  headers: Record<string, string>,
  side: "White" | "Black"
): ChessComPlayer {
  const apiName = usernameFromRef(raw);
  const pgnName = optionalString(headers[side]);
  const pgnElo = Number(headers[`${side}Elo`]);
  const rawObject = raw && typeof raw === "object" ? raw : undefined;
  const rawRating = rawObject?.rating;
  const rating =
    typeof rawRating === "number" && Number.isFinite(rawRating)
      ? rawRating
      : Number.isFinite(pgnElo) && pgnElo > 0
        ? pgnElo
        : undefined;
  return {
    // Archives expose canonical usernames; ongoing daily games expose URLs, so
    // the PGN header keeps the real capitalisation of the player name.
    username: (rawObject ? apiName : pgnName || apiName) || fallback,
    rating,
    result: optionalString(rawObject?.result),
  };
}

export function mapApiGame(raw: ApiGame, status: "en-cours" | "terminee"): ChessComGame {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : ({} as ApiGame);
  const pgn = typeof source.pgn === "string" ? source.pgn : "";
  const headers = pgn ? pgnHeaders(pgn) : {};
  const white = mapPlayer(source.white, "Blancs", headers, "White");
  const black = mapPlayer(source.black, "Noirs", headers, "Black");
  const endTime = optionalFiniteNumber(source.end_time);
  const startTime = optionalFiniteNumber(source.start_time);
  const ended = endTime !== undefined && endTime > 0;
  const result = !ended
    ? "*"
    : typeof source.white === "object" && source.white?.result === "win"
      ? "1-0"
      : typeof source.black === "object" && source.black?.result === "win"
        ? "0-1"
        : "½–½";
  const url = optionalString(source.url) ?? "";
  const urlId = url ? url.split("/").filter(Boolean).pop() : undefined;
  const timeControl = optionalString(source.time_control) ?? optionalString(headers.TimeControl);
  const eco = optionalString(source.eco);
  return {
    id:
      optionalString(source.uuid) ??
      urlId ??
      `${white.username}-${black.username}-${endTime ?? startTime ?? 0}`,
    url,
    pgn,
    white,
    black,
    timeControl,
    timeClass: optionalString(source.time_class) ?? (timeControl?.includes("/") ? "daily" : undefined),
    rated: source.rated === true,
    endTime,
    startTime,
    status,
    result,
    opening:
      openingNameFromUrl(eco) ??
      openingNameFromUrl(headers.ECOUrl) ??
      optionalString(headers.Opening),
    eco: eco ?? headers.ECOUrl,
    rules: optionalString(source.rules),
    turn: source.turn === "white" ? "w" : source.turn === "black" ? "b" : undefined,
    fen: optionalString(source.fen),
    moveBy: optionalFiniteNumber(source.move_by),
    lastActivity: optionalFiniteNumber(source.last_activity),
  };
}

/**
 * Only HTTPS archive URLs from the public Chess.com API without embedded
 * credentials may be fetched; the JSON response is untrusted input.
 */
function isPublicChessComArchive(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      parsed.hostname === "api.chess.com" &&
      parsed.pathname.startsWith("/pub/player/")
    );
  } catch {
    return false;
  }
}

/**
 * Small client for the public Chess.com API. No authentication is required.
 * Every request accepts an AbortSignal so a new username or a screen change
 * can cancel the previous work.
 */
export class ChessComClient {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly gapMs: number;
  private readonly timeoutMs: number;
  private lastRequestAt = 0;
  /** Serializes the rate-limit slots so concurrent requests cannot all pass at once. */
  private slotQueue: Promise<void> = Promise.resolve();

  constructor(options: ChessComClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.baseUrl = (options.baseUrl ?? CHESSCOM_API_BASE).replace(/\/+$/, "");
    this.gapMs = Math.max(0, options.gapMs ?? 120);
    this.timeoutMs = Math.max(1000, options.timeoutMs ?? 15000);
  }

  private async waitForSlot(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
    if (this.gapMs <= 0) return;
    const previous = this.slotQueue;
    let release: () => void = () => undefined;
    this.slotQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      await previous;
      if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
      const elapsed = Date.now() - this.lastRequestAt;
      const delay = this.gapMs - elapsed;
      if (delay > 0) {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          let timer: ReturnType<typeof setTimeout> | null = null;
          let onAbort: () => void = () => undefined;
          const detach = () => {
            if (timer) clearTimeout(timer);
            signal?.removeEventListener("abort", onAbort);
          };
          const finish = () => {
            if (settled) return;
            settled = true;
            detach();
            resolve();
          };
          onAbort = () => {
            if (settled) return;
            settled = true;
            detach();
            reject(new ChessComError("aborted", "Requête annulée."));
          };
          timer = setTimeout(finish, delay);
          signal?.addEventListener("abort", onAbort, { once: true });
          if (signal?.aborted) onAbort();
        });
      }
      if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
      this.lastRequestAt = Date.now();
    } finally {
      release();
    }
  }

  private async request<T>(url: string, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
    await this.waitForSlot(signal);
    if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort);
    if (signal?.aborted) controller.abort();
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        if (response.status === 404) {
          throw new ChessComError(
            "not-found",
            "Utilisateur Chess.com introuvable. Vérifiez le nom d'utilisateur.",
            404
          );
        }
        if (response.status === 429) {
          throw new ChessComError("rate-limited", "Trop de requêtes Chess.com.", 429);
        }
        if (response.status === 403) {
          throw new ChessComError("forbidden", "Accès refusé par Chess.com.", 403);
        }
        if (response.status >= 500) {
          throw new ChessComError("server", "Erreur des serveurs Chess.com.", response.status);
        }
        throw new ChessComError("invalid", `Réponse Chess.com inattendue (${response.status}).`, response.status);
      }
      try {
        return (await response.json()) as T;
      } catch {
        throw new ChessComError("invalid", "Réponse JSON Chess.com illisible.");
      }
    } catch (error) {
      if (error instanceof ChessComError) throw error;
      if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
      if (timedOut) {
        throw new ChessComError("network", "Délai dépassé en contactant Chess.com.");
      }
      throw new ChessComError("network", "Connexion à Chess.com impossible.");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async getPlayer(username: string, signal?: AbortSignal): Promise<ChessComProfile> {
    const clean = validateUsername(username);
    const profile = await this.request<ApiProfile | null>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}`,
      signal
    );
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      throw new ChessComError("invalid", "Réponse Chess.com inattendue.");
    }
    return {
      username: optionalString(profile.username) || clean,
      name: optionalString(profile.name),
      avatar: optionalString(profile.avatar),
      countryCode: countryCodeFromUrl(optionalString(profile.country)),
      url: optionalString(profile.url),
      title: optionalString(profile.title),
    };
  }

  async getCurrentGames(username: string, signal?: AbortSignal): Promise<ChessComGame[]> {
    const clean = validateUsername(username);
    const data = await this.request<ApiGamesResponse | null>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}/games`,
      signal
    );
    return arrayOrEmpty<ApiGame>(data?.games)
      .filter(
        (game) =>
          game &&
          typeof game === "object" &&
          !Array.isArray(game) &&
          typeof game.pgn === "string" &&
          game.pgn.trim().length > 0 &&
          !game.end_time &&
          (game.rules ?? "chess") === "chess"
      )
      .map((game) => mapApiGame(game, "en-cours"))
      .sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
  }

  async getArchives(username: string, signal?: AbortSignal): Promise<string[]> {
    const clean = validateUsername(username);
    const data = await this.request<ApiArchivesResponse | null>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}/games/archives`,
      signal
    );
    return arrayOrEmpty<string>(data?.archives).filter(
      (url): url is string => typeof url === "string" && isPublicChessComArchive(url)
    );
  }

  async getMonthGames(archiveUrl: string, signal?: AbortSignal): Promise<ChessComGame[]> {
    try {
      new URL(archiveUrl);
    } catch {
      throw new ChessComError("invalid", "URL d'archive Chess.com invalide.");
    }
    if (!isPublicChessComArchive(archiveUrl)) {
      throw new ChessComError("invalid", "URL d'archive Chess.com non autorisée.");
    }
    const data = await this.request<ApiGamesResponse | null>(archiveUrl, signal);
    return arrayOrEmpty<ApiGame>(data?.games)
      .filter(
        (game) =>
          game &&
          typeof game === "object" &&
          !Array.isArray(game) &&
          typeof game.end_time === "number" &&
          game.end_time > 0 &&
          (game.rules ?? "chess") === "chess"
      )
      .map((game) => mapApiGame(game, "terminee"))
      .sort((a, b) => (b.endTime ?? 0) - (a.endTime ?? 0));
  }

  /**
   * Fetch the most recent archive months. Errors are returned per month so the
   * UI can show the games that did load instead of failing everything.
   */
  async getArchiveSlice(
    username: string,
    months: number,
    signal?: AbortSignal
  ): Promise<{ games: ChessComGame[]; archives: string[]; errors: string[] }> {
    const archives = await this.getArchives(username, signal);
    const monthCount = Number.isFinite(months) ? Math.max(1, Math.floor(months)) : 1;
    const selected = archives.slice(-monthCount);
    const games: ChessComGame[] = [];
    const errors: string[] = [];
    for (const url of selected) {
      if (signal?.aborted) throw new ChessComError("aborted", "Requête annulée.");
      try {
        games.push(...(await this.getMonthGames(url, signal)));
      } catch (error) {
        if (error instanceof ChessComError && error.code === "aborted") throw error;
        errors.push(chessComErrorMessage(error));
      }
    }
    games.sort((a, b) => (b.endTime ?? 0) - (a.endTime ?? 0));
    return { games, archives, errors: [...new Set(errors)] };
  }

  /** Fetch several player profiles, ignoring individual failures. */
  async getProfiles(
    usernames: string[],
    signal?: AbortSignal
  ): Promise<Record<string, ChessComProfile>> {
    const unique = [...new Set(usernames.map((name) => name.trim()).filter(Boolean))];
    const results = await Promise.allSettled(
      unique.map((name) => this.getPlayer(name, signal))
    );
    const profiles: Record<string, ChessComProfile> = {};
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        profiles[result.value.username.toLowerCase()] = result.value;
        profiles[unique[index].toLowerCase()] = result.value;
      }
    });
    return profiles;
  }
}
