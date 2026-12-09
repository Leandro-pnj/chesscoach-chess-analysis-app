import type { ChessComProfile } from "./types";

/**
 * The Chess.com account currently connected to the app. It is persisted so the
 * sidebar can show the player's pseudo and avatar without waiting for the
 * Chess.com tab to load again.
 */
export interface ChessComIdentity {
  username: string;
  name?: string;
  avatar?: string;
  title?: string;
  countryCode?: string;
}

export const CHESSCOM_IDENTITY_KEY = "chesscoach.chesscom.identity.v1";
/** Legacy key written by older builds; still read as a fallback. */
export const CHESSCOM_USERNAME_KEY = "chesscoach.chesscom.username";

export function identityFromProfile(profile: ChessComProfile): ChessComIdentity {
  return {
    username: profile.username,
    name: profile.name,
    avatar: profile.avatar,
    title: profile.title,
    countryCode: profile.countryCode,
  };
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/** Validates persisted or API-shaped data before it reaches the UI. */
export function normalizeIdentity(input: unknown): ChessComIdentity | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const username = optionalString(raw.username);
  if (!username) return null;
  return {
    username,
    name: optionalString(raw.name),
    avatar: optionalString(raw.avatar),
    title: optionalString(raw.title),
    countryCode: optionalString(raw.countryCode),
  };
}

export function loadChessComIdentity(): ChessComIdentity | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CHESSCOM_IDENTITY_KEY);
    if (raw) {
      const parsed = normalizeIdentity(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Corrupt JSON: fall through to the legacy username key.
  }
  try {
    const legacy = optionalString(localStorage.getItem(CHESSCOM_USERNAME_KEY));
    if (legacy) return { username: legacy };
  } catch {
    // Storage can be unavailable in private mode; the app still works.
  }
  return null;
}

export function saveChessComIdentity(identity: ChessComIdentity | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (!identity) {
      localStorage.removeItem(CHESSCOM_IDENTITY_KEY);
      localStorage.removeItem(CHESSCOM_USERNAME_KEY);
      return;
    }
    const normalized = normalizeIdentity(identity);
    if (!normalized) return;
    localStorage.setItem(CHESSCOM_IDENTITY_KEY, JSON.stringify(normalized));
    // Keep the legacy key in sync so older builds still restore the account.
    localStorage.setItem(CHESSCOM_USERNAME_KEY, normalized.username);
  } catch {
    // Storage can be unavailable in private mode; the app still works.
  }
}

/** Two-letter fallback shown before the avatar loads, or when there is none. */
export function identityInitials(identity: ChessComIdentity | null | undefined): string {
  const username = identity?.username?.trim() ?? "";
  if (!username) return "MO";
  return username.slice(0, 2).toUpperCase();
}
