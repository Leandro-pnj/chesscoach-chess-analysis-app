import { formatClock } from "./pgn";
import { formatAccuracy, formatEstimatedElo, movePrefixFor } from "./format";
import type { GameReview, PlayerReviewStats } from "./types";
import { shareImage } from "../platform";

function resultLabel(review: GameReview): string {
  const { game } = review;
  if (game.status === "en-cours") return "Partie en cours";
  if (game.result === "1-0") return `${game.white.username} gagne`;
  if (game.result === "0-1") return `${game.black.username} gagne`;
  if (game.result === "½–½") return "Partie nulle";
  return game.result || "Résultat inconnu";
}

function statsLine(label: string, stats: PlayerReviewStats): string {
  const moves = `${stats.moves} coup${stats.moves > 1 ? "s" : ""}`;
  return `${label} : ${formatAccuracy(stats)} de précision · Elo estimé ${formatEstimatedElo(stats)} · ${moves}`;
}

function keyMoves(review: GameReview): string[] {
  const interesting = review.moves
    .filter((move) =>
      ["brilliant", "great", "missed", "mistake", "blunder"].includes(move.classification.key)
    )
    .slice(0, 6);
  return interesting.map((move) => {
    const prefix = movePrefixFor(move);
    return `${prefix} ${move.san} — ${move.classification.label}`;
  });
}

/** Plain-text summary, ready for Discord, a message or a notes app. */
export function buildShareText(review: GameReview): string {
  const { info } = review;
  const lines = [
    "ChessCoach — Bilan de la partie",
    `${info.white}${info.whiteElo ? ` (${info.whiteElo})` : ""} vs ${info.black}${
      info.blackElo ? ` (${info.blackElo})` : ""
    }`,
    `${resultLabel(review)}${info.date ? ` · ${info.date}` : ""}`,
    review.openingName ? `Ouverture : ${review.openingName}` : undefined,
    "",
    statsLine("Blancs", review.white),
    statsLine("Noirs", review.black),
    "",
    "Points clés :",
    ...(keyMoves(review).length ? keyMoves(review).map((line) => `• ${line}`) : ["• Aucun moment critique détecté."]),
    "",
    "Analyse Stockfish — ChessCoach",
  ];
  return lines.filter((line) => line !== undefined).join("\n");
}

interface ShareRow {
  label: string;
  white: string;
  black: string;
}

function shareRows(review: GameReview): ShareRow[] {
  const count = (stats: PlayerReviewStats, keys: string[]) =>
    keys.reduce((sum, key) => sum + (stats.counts[key as keyof typeof stats.counts] ?? 0), 0);
  return [
    { label: "Précision", white: formatAccuracy(review.white), black: formatAccuracy(review.black) },
    { label: "Elo estimé", white: formatEstimatedElo(review.white), black: formatEstimatedElo(review.black) },
    { label: "Meilleurs coups", white: `${count(review.white, ["brilliant", "great", "best"])}`, black: `${count(review.black, ["brilliant", "great", "best"])}` },
    { label: "Erreurs", white: `${count(review.white, ["mistake", "blunder"])}`, black: `${count(review.black, ["mistake", "blunder"])}` },
    { label: "Gaffes", white: `${count(review.white, ["blunder"])}`, black: `${count(review.black, ["blunder"])}` },
  ];
}

/**
 * Render a shareable PNG card locally with the Canvas API. No external image
 * is loaded, so the export works offline and cannot taint the canvas.
 */
export async function renderShareImage(review: GameReview): Promise<Blob> {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Export PNG indisponible dans ce navigateur.");

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#0a1210");
  gradient.addColorStop(1, "#111c18");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "rgba(101,230,164,0.25)";
  context.lineWidth = 2;
  context.strokeRect(24, 24, width - 48, height - 48);

  context.fillStyle = "#65e6a4";
  context.font = "600 22px Manrope, system-ui, sans-serif";
  context.fillText("CHESSCOACH", 64, 84);
  context.fillStyle = "#edf2ef";
  context.font = "700 42px Manrope, system-ui, sans-serif";
  context.fillText("Bilan de la partie", 64, 136);

  context.fillStyle = "#91a09a";
  context.font = "500 22px Manrope, system-ui, sans-serif";
  const subtitle = `${review.info.white}${review.info.whiteElo ? ` (${review.info.whiteElo})` : ""} vs ${
    review.info.black
  }${review.info.blackElo ? ` (${review.info.blackElo})` : ""}`;
  context.fillText(subtitle, 64, 178);

  context.fillStyle = "#65e6a4";
  context.font = "600 24px Manrope, system-ui, sans-serif";
  context.fillText(resultLabel(review), 64, 216);

  const rows = shareRows(review);
  const startY = 274;
  const rowHeight = 62;
  rows.forEach((row, index) => {
    const y = startY + index * rowHeight;
    context.fillStyle = index % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.01)";
    context.fillRect(64, y - 34, width - 128, 52);
    context.fillStyle = "#91a09a";
    context.font = "500 20px Manrope, system-ui, sans-serif";
    context.fillText(row.label, 88, y);
    context.fillStyle = "#edf2ef";
    context.font = "700 22px Manrope, system-ui, sans-serif";
    context.fillText(row.white, 620, y);
    context.fillText(row.black, 900, y);
  });

  context.fillStyle = "#66756f";
  context.font = "500 18px Manrope, system-ui, sans-serif";
  context.fillText(
    review.openingName ? `Ouverture : ${review.openingName}` : "Analyse Stockfish",
    64,
    height - 62
  );
  context.fillText("Analyse Stockfish — aucune donnée envoyée à un service d'IA", 64, height - 34);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Impossible de générer l'image de partage."));
    }, "image/png");
  });
}

/** Trigger a local download of the share card, or the iOS share sheet. */
export async function downloadShareImage(review: GameReview): Promise<void> {
  const blob = await renderShareImage(review);
  const filename = `chesscoach-${review.info.white}-${review.info.black}.png`.replace(/\s+/g, "-");
  if (await shareImage(blob, filename)) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Some browsers start the download asynchronously; revoking at once can
  // cancel it before the file is read.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function clockLabel(review: GameReview, ply: number): { white: string; black: string } {
  const clock = review.clocks[ply] ?? { w: null, b: null };
  return { white: formatClock(clock.w), black: formatClock(clock.b) };
}
