import type { Classification } from "../engine/classify";
import { loadImage } from "../vision/browser";
import type { DirectCardModel } from "./card";

/** 16:9 mini-card sent to the iOS system PiP as a PNG. */
export const DIRECT_CARD_WIDTH = 960;
export const DIRECT_CARD_HEIGHT = 540;

const MANROPE = '"Manrope Variable", Manrope, system-ui, sans-serif';
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';
const GLYPH: Record<Classification["key"], string> = {
  brilliant: "!!",
  great: "!",
  best: "★",
  excellent: "✓",
  good: "✓",
  inaccuracy: "?!",
  mistake: "?",
  blunder: "??",
  missed: "×",
  book: "B",
};

let fontsPromise: Promise<void> | null = null;
const pieceCache = new Map<string, Promise<HTMLImageElement | null>>();

function ensureFonts(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  if (typeof document === "undefined" || !document.fonts) {
    fontsPromise = Promise.resolve();
    return fontsPromise;
  }
  fontsPromise = Promise.all([
    document.fonts.load(`800 96px ${MANROPE}`),
    document.fonts.load(`800 96px ${MONO}`),
  ])
    .then(() => undefined)
    .catch(() => undefined);
  return fontsPromise;
}

function assetUrl(path: string): string {
  if (typeof document === "undefined") return path;
  try {
    return new URL(path, document.baseURI).href;
  } catch {
    return path;
  }
}

/** Load one of the local `public/pieces/*.svg` files with explicit dimensions
 *  so the canvas can rasterize it even when the SVG only declares a viewBox. */
function loadPieceSvg(path: string): Promise<HTMLImageElement | null> {
  const cached = pieceCache.get(path);
  if (cached) return cached;
  const task = (async (): Promise<HTMLImageElement | null> => {
    try {
      const response = await fetch(assetUrl(path));
      if (!response.ok) return null;
      let svg = await response.text();
      if (!/<svg[^>]*\swidth=/.test(svg)) {
        svg = svg.replace("<svg", '<svg width="45" height="45"');
      }
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      try {
        return await loadImage(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      return null;
    }
  })();
  pieceCache.set(path, task);
  return task;
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  classification: Classification,
  cx: number,
  cy: number,
  size: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.strokeStyle = classification.color;
  ctx.fillStyle = classification.color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (classification.key) {
    case "best": {
      // Lucide Star polygon, filled like the on-board badge.
      const points: [number, number][] = [
        [12, 2],
        [15.09, 8.26],
        [22, 9.27],
        [17, 14.14],
        [18.18, 21.02],
        [12, 17.77],
        [5.82, 21.02],
        [7, 14.14],
        [2, 9.27],
        [8.91, 8.26],
      ];
      ctx.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "excellent": {
      // Thumbs-up silhouette in the 24×24 icon box.
      ctx.beginPath();
      ctx.moveTo(2, 11);
      ctx.lineTo(6, 11);
      ctx.lineTo(6, 22);
      ctx.lineTo(2, 22);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(8, 11);
      ctx.lineTo(11, 3);
      ctx.quadraticCurveTo(14, 2, 14, 6);
      ctx.lineTo(13, 10);
      ctx.lineTo(20, 10);
      ctx.quadraticCurveTo(22, 10.5, 21.4, 12.5);
      ctx.lineTo(19, 20.5);
      ctx.quadraticCurveTo(18.5, 22, 16.5, 22);
      ctx.lineTo(8, 22);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "good": {
      ctx.beginPath();
      ctx.moveTo(20, 6);
      ctx.lineTo(9, 17);
      ctx.lineTo(4, 12);
      ctx.stroke();
      break;
    }
    case "book": {
      ctx.beginPath();
      ctx.moveTo(12, 7);
      ctx.lineTo(12, 21);
      ctx.moveTo(3, 18);
      ctx.quadraticCurveTo(2, 18, 2, 17);
      ctx.lineTo(2, 4);
      ctx.quadraticCurveTo(2, 3, 3, 3);
      ctx.lineTo(8, 3);
      ctx.quadraticCurveTo(12, 3, 12, 7);
      ctx.quadraticCurveTo(12, 3, 16, 3);
      ctx.lineTo(21, 3);
      ctx.quadraticCurveTo(22, 3, 22, 4);
      ctx.lineTo(22, 17);
      ctx.quadraticCurveTo(22, 18, 21, 18);
      ctx.lineTo(15, 18);
      ctx.quadraticCurveTo(12, 18, 12, 21);
      ctx.stroke();
      break;
    }
    case "missed": {
      ctx.beginPath();
      ctx.moveTo(18, 6);
      ctx.lineTo(6, 18);
      ctx.moveTo(6, 6);
      ctx.lineTo(18, 18);
      ctx.stroke();
      break;
    }
    default: {
      ctx.font = `800 17px ${MANROPE}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(GLYPH[classification.key], 12, 13);
      break;
    }
  }
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
  lineHeight: number
): void {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const top = centerY - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((value, index) => ctx.fillText(value, centerX, top + index * lineHeight));
}

/**
 * Render the mini-card to a PNG (base64, without the data URL prefix). Only
 * local assets are read: the piece SVG from `public/pieces` and the app fonts.
 */
export async function renderDirectCardPng(model: DirectCardModel): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = DIRECT_CARD_WIDTH;
  canvas.height = DIRECT_CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  await ensureFonts();

  const W = DIRECT_CARD_WIDTH;
  const H = DIRECT_CARD_HEIGHT;

  if (model.kind === "ready") {
    ctx.fillStyle = model.classification.iconBg;
    ctx.fillRect(0, 0, W, H);

    const pad = 48;
    const badgeRadius = 40;
    const badgeX = pad + badgeRadius;
    const badgeY = pad + badgeRadius;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    drawGlyph(ctx, model.classification, badgeX, badgeY, 44);

    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.font = `800 34px ${MANROPE}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(model.title, badgeX + badgeRadius + 18, badgeY);

    const bodyY = H * 0.64;
    let textX = pad;
    if (model.piece) {
      const image = await loadPieceSvg(model.piece.src);
      if (image) {
        const pieceSize = 176;
        try {
          ctx.drawImage(image, pad, bodyY - pieceSize / 2, pieceSize, pieceSize);
          textX = pad + pieceSize + 28;
        } catch {
          // A browser that cannot rasterize the SVG still gets the text.
        }
      }
    }

    const maxWidth = Math.max(120, W - textX - pad);
    let fontSize = 150;
    ctx.font = `800 ${fontSize}px ${MONO}`;
    while (fontSize > 44 && ctx.measureText(model.text).width > maxWidth) {
      fontSize -= 6;
      ctx.font = `800 ${fontSize}px ${MONO}`;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillText(model.text, textX, bodyY);
    ctx.restore();
  } else {
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(101, 230, 164, 0.34)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    const spinnerX = W / 2;
    const spinnerY = H / 2 - 44;
    ctx.beginPath();
    ctx.arc(spinnerX, spinnerY, 26, -Math.PI / 2, Math.PI * 1.15);
    ctx.strokeStyle = "#65e6a4";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.fillStyle = "#edf2ef";
    ctx.font = `800 44px ${MANROPE}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(model.title, W / 2, H / 2 + 32);
    if (model.kind === "searching" && model.hint) {
      ctx.fillStyle = "#91a09a";
      ctx.font = `600 26px ${MANROPE}`;
      drawWrappedText(ctx, model.hint, W / 2, H / 2 + 96, W - 140, 34);
    }
  }

  const url = canvas.toDataURL("image/png");
  const comma = url.indexOf(",");
  return comma >= 0 ? url.slice(comma + 1) : null;
}
