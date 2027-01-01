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

function countryCodeFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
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
  if (!raw) return undefined;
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
  return raw.username?.trim() || undefined;
}

function mapPlayer(
  raw: ApiPlayerRef | string | undefined,
  fallback: string,
  headers: Record<string, string>,
  side: "White" | "Black"
): ChessComPlayer {
  const apiName = usernameFromRef(raw);
  const pgnName = headers[side]?.trim() || undefined;
  const pgnElo = Number(headers[`${side}Elo`]);
  const rating =
    typeof raw === "object" && typeof raw.rating === "number"
      ? raw.rating
      : Number.isFinite(pgnElo) && pgnElo > 0
        ? pgnElo
        : undefined;
  return {
    // Archives expose canonical usernames; ongoing daily games expose URLs, so
    // the PGN header keeps the real capitalisation of the player name.
    username: (typeof raw === "object" ? apiName : pgnName || apiName) || fallback,
    rating,
    result: typeof raw === "object" ? raw.result : undefined,
  };
}

export function mapApiGame(raw: ApiGame, status: "en-cours" | "terminee"): ChessComGame {
  const headers = raw.pgn ? pgnHeaders(raw.pgn) : {};
  const white = mapPlayer(raw.white, "Blancs", headers, "White");
  const black = mapPlayer(raw.black, "Noirs", headers, "Black");
  const ended = typeof raw.end_time === "number" && raw.end_time > 0;
  const result = !ended
    ? "*"
    : typeof raw.white === "object" && raw.white?.result === "win"
      ? "1-0"
      : typeof raw.black === "object" && raw.black?.result === "win"
        ? "0-1"
        : "½–½";
  return {
    id: raw.uuid ?? raw.url?.split("/").filter(Boolean).pop() ?? `${white.username}-${black.username}-${raw.end_time ?? raw.start_time ?? 0}`,
    url: raw.url ?? "",
    pgn: raw.pgn ?? "",
    white,
    black,
    timeControl: raw.time_control ?? headers.TimeControl,
    timeClass: raw.time_class ?? (headers.TimeControl?.includes("/") ? "daily" : undefined),
    rated: Boolean(raw.rated),
    endTime: raw.end_time,
    startTime: raw.start_time,
    status,
    result,
    opening: openingNameFromUrl(raw.eco) ?? openingNameFromUrl(headers.ECOUrl) ?? headers.Opening?.trim(),
    eco: raw.eco ?? headers.ECOUrl,
    rules: raw.rules,
    turn: raw.turn === "white" ? "w" : raw.turn === "black" ? "b" : undefined,
    fen: raw.fen,
    moveBy: raw.move_by,
    lastActivity: raw.last_activity,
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
    const profile = await this.request<ApiProfile>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}`,
      signal
    );
    return {
      username: profile.username?.trim() || clean,
      name: profile.name?.trim() || undefined,
      avatar: profile.avatar || undefined,
      countryCode: countryCodeFromUrl(profile.country),
      url: profile.url,
      title: profile.title,
    };
  }

  async getCurrentGames(username: string, signal?: AbortSignal): Promise<ChessComGame[]> {
    const clean = validateUsername(username);
    const data = await this.request<ApiGamesResponse>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}/games`,
      signal
    );
    return (data.games ?? [])
      .filter((game) => game && game.pgn && !game.end_time && (game.rules ?? "chess") === "chess")
      .map((game) => mapApiGame(game, "en-cours"))
      .sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
  }

  async getArchives(username: string, signal?: AbortSignal): Promise<string[]> {
    const clean = validateUsername(username);
    const data = await this.request<ApiArchivesResponse>(
      `${this.baseUrl}/player/${encodeURIComponent(clean.toLowerCase())}/games/archives`,
      signal
    );
    return (data.archives ?? []).filter(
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
    const data = await this.request<ApiGamesResponse>(archiveUrl, signal);
    return (data.games ?? [])
      .filter((game) => game && game.end_time && (game.rules ?? "chess") === "chess")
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
    const selected = archives.slice(-Math.max(1, months));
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
