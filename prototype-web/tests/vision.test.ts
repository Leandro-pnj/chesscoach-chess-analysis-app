import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectBoard } from "../lib/vision/detect";
import {
  chooseBoardOrientation,
  DEFAULT_VISION_MODEL,
  orientationPlausibility,
  recognizePosition,
  recognizedToFen,
} from "../lib/vision/recognize";
import { START_FEN, validateFen } from "../lib/chess";
import type { BoardRect, RgbaImage } from "../lib/vision/types";

const FIXTURES = join(import.meta.dirname, "fixtures", "real");
const MIDGAME_BOARD = "3r1r2/ppp2pk1/1q3n1p/5Np1/4p3/6P1/PP2Q1PP/3R1R1K";
const START_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const INVERTED_START_BOARD = "RNBQKBNR/PPPPPPPP/8/8/8/8/pppppppp/rnbqkbnr";
const AFTER_E4_BOARD = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR";

function loadJpeg(name: string): RgbaImage {
  const decoded = jpeg.decode(readFileSync(join(FIXTURES, name)), { useTArray: true });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

/**
 * Turn a White-bottom capture into the equivalent Black-bottom screen: the 64
 * cells are permuted by 180°, but the piece glyphs stay upright (a real chess
 * site never draws upside-down pieces).
 */
function blackBottomBoard(image: RgbaImage, board: BoardRect): RgbaImage {
  const cell = board.size / 8;
  const data = new Uint8ClampedArray(image.data);
  const copy = (x: number, y: number) => (y * image.width + x) * 4;
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const sourceX = board.x + (7 - col) * cell;
      const sourceY = board.y + (7 - row) * cell;
      const targetX = board.x + col * cell;
      const targetY = board.y + row * cell;
      for (let y = 0; y < cell; y += 1) {
        for (let x = 0; x < cell; x += 1) {
          const from = copy(sourceX + x, sourceY + y);
          const to = copy(targetX + x, targetY + y);
          data[to] = image.data[from];
          data[to + 1] = image.data[from + 1];
          data[to + 2] = image.data[from + 2];
          data[to + 3] = image.data[from + 3];
        }
      }
    }
  }
  return { width: image.width, height: image.height, data };
}

function boardGrid(boardFen: string): string[] {
  const grid: string[] = [];
  for (const row of boardFen.split("/")) {
    for (const char of row) {
      if (/\d/.test(char)) {
        for (let index = 0; index < Number(char); index += 1) grid.push(".");
      } else {
        grid.push(char);
      }
    }
  }
  return grid;
}

function squareAt(fen: string, square: string): string | null {
  const files = "abcdefgh";
  const file = files.indexOf(square[0]);
  const rank = Number(square[1]);
  const rows = fen.split("/");
  const row = rows[8 - rank];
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

describe("offline board recognition", () => {
  beforeEach(() => {
    // Any network attempt would throw: the recognizer must never call fetch.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error("Réseau interdit pendant la reconnaissance hors ligne");
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects the board rectangle in both real captures", () => {
    for (const name of ["chesscom-live-1046347836.jpeg", "chesscom-analysis-midgame.jpeg"]) {
      const image = loadJpeg(name);
      const board = detectBoard(image);
      expect(board, name).not.toBeNull();
      expect(board!.size).toBeGreaterThan(100);
      expect(board!.x).toBeGreaterThanOrEqual(0);
      expect(board!.y).toBeGreaterThanOrEqual(0);
    }
  });

  it("recognizes the two test captures with 100 % square accuracy", () => {
    const expected = boardGrid(MIDGAME_BOARD);
    for (const name of ["chesscom-live-1046347836.jpeg", "chesscom-analysis-midgame.jpeg"]) {
      const image = loadJpeg(name);
      const result = recognizePosition(image, { orientation: "w" });
      expect(result.ok, `${name}: ${result.error ?? ""}`).toBe(true);
      expect(result.squares).toHaveLength(64);
      const predicted = boardGrid(result.boardFen ?? "");
      expect(predicted, name).toEqual(expected);
      // Nf5+ gives check, so the side to move must be Black. The default
      // "white to move" would be illegal and crashes UCI engines.
      expect(result.fen, name).toContain(" b ");
      expect(result.lowConfidence, name).toEqual([]);
      expect(result.confidence, name).toBeGreaterThan(0.9);
    }
  });

  it("matches the accuracy recorded in the bundled model", () => {
    expect(DEFAULT_VISION_MODEL.metrics).toBeDefined();
    expect(DEFAULT_VISION_MODEL.metrics!.accuracy).toBe(1);
    expect(DEFAULT_VISION_MODEL.metrics!.fixtures).toHaveLength(2);
    for (const fixture of DEFAULT_VISION_MODEL.metrics!.fixtures) {
      expect(fixture.correct).toBe(fixture.total);
    }
    expect(Object.keys(DEFAULT_VISION_MODEL.templates)).toHaveLength(12);
  });

  it("returns an honest error on an image without a chessboard", () => {
    const width = 120;
    const height = 120;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < data.length; index += 4) {
      data[index] = 20;
      data[index + 1] = 24;
      data[index + 2] = 28;
      data[index + 3] = 255;
    }
    const result = recognizePosition({ width, height, data });
    expect(result.ok).toBe(false);
    expect(result.fen).toBeUndefined();
    expect(result.error).toMatch(/Échiquier introuvable/);
  });

  it("never calls fetch while recognizing", () => {
    const image = loadJpeg("chesscom-analysis-start.jpeg");
    recognizePosition(image, { orientation: "w" });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("builds a legal FEN and repairs impossible castling rights", () => {
    const legal = recognizedToFen(MIDGAME_BOARD, "b");
    expect(legal.ok).toBe(true);
    expect(legal.fen).toBe(`${MIDGAME_BOARD} b - - 0 1`);

    const withKings = recognizedToFen("4k3/8/8/8/8/8/8/4K3", "w");
    expect(withKings.ok).toBe(true);
    expect(withKings.fen).toContain("4k3/8/8/8/8/8/8/4K3 w");
  });

  it("flips the turn when the requested side would leave the opponent in check", () => {
    const flipped = recognizedToFen(MIDGAME_BOARD, "w");
    expect(flipped.ok).toBe(true);
    expect(flipped.fen).toBe(`${MIDGAME_BOARD} b - - 0 1`);
    expect(validateFen(`${MIDGAME_BOARD} w - - 0 1`).ok).toBe(false);
    expect(validateFen(`${MIDGAME_BOARD} b - - 0 1`).ok).toBe(true);
  });

  it("rejects an illegal placement", () => {
    const result = recognizedToFen("8/8/8/8/8/8/8/8", "w");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/illégale/);
  });

  it("scores normal home ranks higher than a 180° inverted board", () => {
    expect(orientationPlausibility(START_BOARD)).toBeGreaterThan(0);
    expect(orientationPlausibility(INVERTED_START_BOARD)).toBeLessThan(0);
  });

  it("auto-detects a board with Black at the bottom", () => {
    expect(
      chooseBoardOrientation("w", { selected: INVERTED_START_BOARD, alternate: START_BOARD })
    ).toBe("b");
    expect(
      chooseBoardOrientation("b", { selected: START_BOARD, alternate: INVERTED_START_BOARD })
    ).toBe("b");
    expect(
      chooseBoardOrientation("w", { selected: START_BOARD, alternate: INVERTED_START_BOARD })
    ).toBe("w");
  });

  it("uses the loaded position to resolve the orientation one move ahead", () => {
    expect(
      chooseBoardOrientation(
        "w",
        { selected: INVERTED_START_BOARD, alternate: AFTER_E4_BOARD },
        START_FEN
      )
    ).toBe("b");
  });

  it("keeps White-bottom on the real White-bottom capture when auto is on", () => {
    const image = loadJpeg("chesscom-analysis-midgame.jpeg");
    const result = recognizePosition(image, { autoOrientation: true, turn: "b" });
    expect(result.ok).toBe(true);
    expect(result.orientation).toBe("w");
    expect(result.fen).toContain(" b ");
  });

  it("recognizes a Black-bottom screen with the same FEN as the White-bottom one", () => {
    const image = loadJpeg("chesscom-analysis-midgame.jpeg");
    const board = detectBoard(image);
    expect(board).not.toBeNull();
    const flipped = blackBottomBoard(image, board!);

    const result = recognizePosition(flipped, { autoOrientation: true, turn: "b" });
    expect(result.ok, result.error ?? "").toBe(true);
    expect(result.orientation).toBe("b");
    expect(result.boardFen).toBe(MIDGAME_BOARD);
    expect(result.fen).toBe(`${MIDGAME_BOARD} b - - 0 1`);
    expect(result.lowConfidence).toEqual([]);

    // A user who explicitly selected White-bottom on a Black-bottom screen
    // gets the 180° placement, which is exactly what the old code fed the
    // engine: a nonsense position.
    const manual = recognizePosition(flipped, { orientation: "w", turn: "b" });
    expect(manual.boardFen).not.toBe(MIDGAME_BOARD);
  });
});

describe("zero-network guarantee in the vision module", () => {
  it("contains no fetch, XHR, WebSocket or dynamic import", () => {
    const directory = join(import.meta.dirname, "..", "lib", "vision");
    const files = readdirSync(directory).filter((file) => file.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(directory, file), "utf8");
      expect(source, file).not.toMatch(/\bfetch\s*\(/);
      expect(source, file).not.toMatch(/XMLHttpRequest/);
      expect(source, file).not.toMatch(/WebSocket/);
      expect(source, file).not.toMatch(/\bimport\s*\(/);
    }
  });
});
