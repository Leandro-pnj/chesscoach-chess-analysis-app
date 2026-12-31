import type { ClassificationKey } from "../engine/classify";
import type { Color } from "../chess";
import type { ChessComGame } from "./types";

/** Order used by the summary table, matching Chess.com. */
export const CLASSIFICATION_ORDER: ClassificationKey[] = [
  "brilliant",
  "great",
  "book",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "missed",
  "blunder",
];

/** `+0.27`, `−1.42`, `M3`, `−M2` or `#`. */
export function formatEvalBadge(cp: number, mate?: number): string {
  if (mate !== undefined) {
    if (mate === 0) return cp >= 0 ? "#" : "−#";
    return mate > 0 ? `M${Math.abs(mate)}` : `−M${Math.abs(mate)}`;
  }
  if (Math.abs(cp) >= 90_000) return cp > 0 ? "#" : "−#";
  const pawns = cp / 100;
  const value = Math.abs(pawns) >= 10 ? pawns.toFixed(1) : pawns.toFixed(2);
  return pawns > 0 ? `+${value}` : value.replace("-", "−");
}

export function formatGameDate(timestamp?: number): string {
  if (!timestamp) return "Date inconnue";
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(timestamp * 1000));
  } catch {
    return "Date inconnue";
  }
}

export function timeClassLabel(timeClass?: string): string {
  switch (timeClass) {
    case "bullet":
      return "Bullet";
    case "blitz":
      return "Blitz";
    case "rapid":
      return "Rapide";
    case "daily":
      return "Quotidien";
    case "classical":
      return "Classique";
    default:
      return timeClass ? timeClass[0].toUpperCase() + timeClass.slice(1) : "—";
  }
}

export interface UserResult {
  label: string;
  tone: "green" | "red" | "neutral";
}

/** Result from the configured user's point of view. */
export function resultForUser(game: ChessComGame, userColor: Color): UserResult {
  if (game.status === "en-cours" || game.result === "*") {
    return { label: "En cours", tone: "neutral" };
  }
  if (game.result === "½–½" || game.result === "1/2-1/2") {
    return { label: "Nulle", tone: "neutral" };
  }
  const whiteWon = game.result === "1-0";
  const userWon = userColor === "w" ? whiteWon : !whiteWon;
  return userWon ? { label: "Victoire", tone: "green" } : { label: "Défaite", tone: "red" };
}

/** `1.` / `1...` prefix for a ply. */
export function moveNumberPrefix(ply: number, color: Color): string {
  const number = Math.ceil(ply / 2);
  return color === "w" ? `${number}.` : `${number}...`;
}

/**
 * Full-move number of a reviewed move. A game can start from a custom FEN
 * with Black to move (or a non-1 fullmove counter), so the ply index alone is
 * not enough to label the move.
 */
export function moveNumberFor(move: {
  fenBefore: string;
  ply: number;
  color: Color;
}): number {
  const fullmove = Number(move.fenBefore.split(" ")[5]);
  return Number.isFinite(fullmove) && fullmove > 0 ? fullmove : Math.ceil(move.ply / 2);
}

/** `1.` / `1...` prefix derived from the move's real FEN. */
export function movePrefixFor(move: {
  fenBefore: string;
  ply: number;
  color: Color;
}): string {
  return `${moveNumberFor(move)}${move.color === "w" ? "." : "..."}`;
}
