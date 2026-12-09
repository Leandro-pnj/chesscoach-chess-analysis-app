import {
  CONFIDENCE_FLOOR,
  createRecognizer,
  flipPlacement,
  resolveOrientation,
  type BoardScanResult,
  type Recognizer,
} from "@scoriiu/fenshot";
import type { Color } from "../chess";
import { chooseBoardOrientation, recognizedToFen, recognizePosition } from "./recognize";
import type {
  BoardRect,
  RecognitionResult,
  RecognizeOptions,
  RecognizedSquare,
  RgbaImage,
} from "./types";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const MODEL_URL = "vision/chess-tiles-v2.onnx";
const WASM_MJS_URL = "vision/ort/ort-wasm-simd-threaded.mjs";
const WASM_BINARY_URL = "vision/ort/ort-wasm-simd-threaded.wasm";

/** Subset of fenshot's scan result used by the adapter (kept structural so
 *  the pure mapping can be unit-tested without loading ONNX). */
export interface FenshotScan {
  placement: string;
  confidences: number[];
  minConfidence?: number;
  meanConfidence: number;
  corners: { x0: number; y0: number; x1: number; y1: number };
}

let recognizer: Recognizer | null = null;

/** Resolve a public asset against the page URL so a deployment under a
 *  sub-path keeps working (Vite's base is not exposed to plain modules). */
function assetUrl(relativePath: string): string {
  if (typeof document === "undefined") return `/${relativePath}`;
  return new URL(relativePath, document.baseURI).href;
}

function getRecognizer(): Recognizer {
  if (!recognizer) {
    recognizer = createRecognizer({
      modelUrl: assetUrl(MODEL_URL),
      wasmPaths: {
        mjs: assetUrl(WASM_MJS_URL),
        wasm: assetUrl(WASM_BINARY_URL),
      },
    });
  }
  return recognizer;
}

/** fenshot needs canvas and ImageBitmap. jsdom and very old browsers do not
 *  provide them, in which case the template engine remains the only path. */
export function isAdvancedVisionAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof createImageBitmap === "function" &&
    typeof ImageData === "function"
  );
}

/**
 * Start downloading and compiling the ONNX model + WASM runtime in the
 * background. Idempotent and failure-tolerant: a warmup miss only means the
 * first real scan pays the load cost.
 */
export function warmUpVisionModel(): void {
  if (!isAdvancedVisionAvailable()) return;
  try {
    getRecognizer().warmUp();
  } catch {
    // The fallback templates still work if the runtime cannot be created.
  }
}

function toImageData(image: RgbaImage): ImageData {
  // Copy into a fresh Uint8ClampedArray so the ImageData constructor sees a
  // plain ArrayBuffer (the source may be a SharedArrayBuffer-backed view).
  const data = new Uint8ClampedArray(image.data);
  return new ImageData(data, image.width, image.height);
}

function pieceAt(boardFen: string, file: number, rank: number): string | null {
  const row = boardFen.split("/")[8 - rank];
  if (!row) return null;
  let index = 0;
  for (const char of row) {
    if (/\d/.test(char)) {
      index += Number(char);
    } else {
      if (index === file) return char;
      index += 1;
    }
  }
  return null;
}

/**
 * fenshot always emits confidences in its A1→H8 reading order. When the
 * board is displayed with Black at the bottom, the placement is flipped, so
 * the confidence of a board square comes from the 180°-rotated tile.
 */
function mapSquares(
  boardFen: string,
  orientation: Color,
  confidences: number[]
): RecognizedSquare[] {
  const squares: RecognizedSquare[] = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    for (let file = 0; file < 8; file += 1) {
      const tile =
        orientation === "w" ? (rank - 1) * 8 + file : (8 - rank) * 8 + (7 - file);
      const confidence = confidences[tile] ?? 0;
      squares.push({
        square: `${FILES[file]}${rank}`,
        piece: pieceAt(boardFen, file, rank),
        confidence,
        margin: Math.max(0, confidence - CONFIDENCE_FLOOR),
        ink: 0,
      });
    }
  }
  return squares;
}

/** Rebuild the app's BoardRect (axis-aligned square) from fenshot corners and
 *  sample the two square colours so live capture can reuse it as a hint. */
function boardFromCorners(
  corners: FenshotScan["corners"],
  image?: RgbaImage | null
): BoardRect {
  const x = Math.min(corners.x0, corners.x1);
  const y = Math.min(corners.y0, corners.y1);
  const size = Math.max(
    Math.abs(corners.x1 - corners.x0),
    Math.abs(corners.y1 - corners.y0)
  );
  let light: [number, number, number] = [214, 214, 214];
  let dark: [number, number, number] = [82, 82, 82];
  if (image && size > 0) {
    const cell = size / 8;
    const lightSum = [0, 0, 0];
    const darkSum = [0, 0, 0];
    let lightCount = 0;
    let darkCount = 0;
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const px = Math.round(x + (col + 0.5) * cell);
        const py = Math.round(y + (row + 0.5) * cell);
        if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
        const index = (py * image.width + px) * 4;
        const isLight = (row + col) % 2 === 0;
        const target = isLight ? lightSum : darkSum;
        target[0] += image.data[index];
        target[1] += image.data[index + 1];
        target[2] += image.data[index + 2];
        if (isLight) lightCount += 1;
        else darkCount += 1;
      }
    }
    if (lightCount) {
      light = [
        Math.round(lightSum[0] / lightCount),
        Math.round(lightSum[1] / lightCount),
        Math.round(lightSum[2] / lightCount),
      ];
    }
    if (darkCount) {
      dark = [
        Math.round(darkSum[0] / darkCount),
        Math.round(darkSum[1] / darkCount),
        Math.round(darkSum[2] / darkCount),
      ];
    }
    if (light[0] + light[1] + light[2] < dark[0] + dark[1] + dark[2]) {
      [light, dark] = [dark, light];
    }
  }
  return { x, y, size, light, dark };
}

/**
 * Pure mapping from a fenshot scan to the app's RecognitionResult. Kept
 * synchronous and free of browser APIs so it is directly testable.
 */
export function fenshotToRecognition(
  scan: FenshotScan,
  options: RecognizeOptions = {},
  image?: RgbaImage | null
): RecognitionResult {
  let boardFen: string;
  let orientation: Color;

  if (options.autoOrientation) {
    // fenshot reads every board as White-at-bottom. resolveOrientation()
    // uses pawn direction, then the app's own heuristic (home ranks and the
    // position already loaded in the analyser) arbitrates ambiguous reads.
    const resolved = resolveOrientation(scan.placement);
    const selected: Color = resolved.orientation === "black" ? "b" : "w";
    const alternate: Color = selected === "w" ? "b" : "w";
    const alternateFen = flipPlacement(resolved.placement);
    const choice = chooseBoardOrientation(
      selected,
      { selected: resolved.placement, alternate: alternateFen },
      options.referenceFen
    );
    boardFen = choice === alternate ? alternateFen : resolved.placement;
    orientation = choice;
  } else if ((options.orientation ?? "w") === "b") {
    boardFen = flipPlacement(scan.placement);
    orientation = "b";
  } else {
    boardFen = scan.placement;
    orientation = "w";
  }

  const fenResult = recognizedToFen(boardFen, options.turn ?? "w");
  const squares = mapSquares(boardFen, orientation, scan.confidences);
  const lowConfidence = squares
    .filter((square) => square.piece !== null && square.confidence < CONFIDENCE_FLOOR)
    .map((square) => square.square);
  const pieces = squares.filter((square) => square.piece !== null);
  const confidence = pieces.length
    ? pieces.reduce((sum, square) => sum + square.confidence, 0) / pieces.length
    : scan.meanConfidence;
  const board = boardFromCorners(scan.corners, image);

  if (!fenResult.ok) {
    return {
      ok: false,
      boardFen,
      board,
      orientation,
      squares,
      lowConfidence,
      confidence,
      engine: "cnn",
      error: fenResult.error,
    };
  }

  return {
    ok: true,
    fen: fenResult.fen,
    boardFen,
    board,
    orientation,
    squares,
    lowConfidence,
    confidence,
    repaired: fenResult.repaired,
    engine: "cnn",
  };
}

/**
 * CNN-first recognition with an automatic template fallback. The CNN handles
 * varied piece sets, themes, screenshots and book diagrams; the 20×20
 * templates stay as a safety net when the runtime is unavailable, the board is
 * implausible, or the CNN is not confident enough.
 */
export async function recognizePositionAdvanced(
  image: RgbaImage,
  options: RecognizeOptions = {}
): Promise<RecognitionResult> {
  if (!isAdvancedVisionAvailable()) {
    return recognizePosition(image, options);
  }

  let scan: BoardScanResult | null = null;
  try {
    const bitmap = await createImageBitmap(toImageData(image));
    try {
      scan = await getRecognizer().recognize(bitmap);
    } finally {
      bitmap.close();
    }
  } catch {
    // Missing wasm, blocked asset, unsupported bitmap: never break the
    // feature. Resetting the singleton also clears fenshot's cached rejected
    // session promise, so a later scan can retry.
    recognizer = null;
    scan = null;
  }

  if (!scan || !scan.plausible) {
    return recognizePosition(image, options);
  }

  if (!scan.reliable) {
    const fallback = recognizePosition(image, options);
    if (fallback.ok) return fallback;
  }

  return fenshotToRecognition(scan, options, image);
}
