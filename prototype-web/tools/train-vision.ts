/**
 * Train the offline piece templates from a real Chess.com capture.
 *
 * Usage: npm run train:vision
 *
 * The model is a small JSON file bundled with the app. Training never calls
 * the network: it reads local JPEG fixtures, detects the board, segments the
 * 64 squares and averages the normalized ink features for each piece.
 */
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import { detectBoard } from "../lib/vision/detect";
import { buildTemplates, classifySquare, squareFeature } from "../lib/vision/features";
import type { RgbaImage, VisionModel } from "../lib/vision/types";

const ROOT = path.resolve(import.meta.dirname, "..");
const FIXTURES = path.join(ROOT, "tests", "fixtures", "real");
const MODEL_PATH = path.join(ROOT, "lib", "vision", "model.json");

const START_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const MIDGAME_BOARD = "3r1r2/ppp2pk1/1q3n1p/5Np1/4p3/6P1/PP2Q1PP/3R1R1K";

function loadJpeg(file: string): RgbaImage {
  const decoded = jpeg.decode(fs.readFileSync(file), { useTArray: true });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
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

function train(): void {
  const startFile = path.join(FIXTURES, "chesscom-analysis-start.jpeg");
  const startImage = loadJpeg(startFile);
  const startBoard = detectBoard(startImage);
  if (!startBoard) throw new Error("Échiquier introuvable dans la capture d'entraînement");
  console.log("Tableau d'entraînement:", startBoard);

  const grid = boardGrid(START_BOARD);
  const samples: { piece: string; feature: number[] }[] = [];
  for (let index = 0; index < 64; index += 1) {
    const piece = grid[index];
    if (piece === ".") continue;
    const row = Math.floor(index / 8);
    const col = index % 8;
    samples.push({
      piece,
      feature: squareFeature(startImage, startBoard, row, col, 20),
    });
  }
  const templates = buildTemplates(samples);
  const missing = "rnbqkpRNBQKP".split("").filter((piece) => !templates[piece]);
  if (missing.length) throw new Error(`Gabarits manquants: ${missing.join(" ")}`);

  const fixtures = [
    { file: "chesscom-live-1046347836.jpeg", board: MIDGAME_BOARD },
    { file: "chesscom-analysis-midgame.jpeg", board: MIDGAME_BOARD },
  ];
  const model: VisionModel = {
    version: 1,
    featureSize: 20,
    inkThreshold: 0.12,
    trainedOn: "tests/fixtures/real/chesscom-analysis-start.jpeg",
    templates,
    metrics: { fixtures: [], accuracy: 0 },
  };

  let totalCorrect = 0;
  let totalSquares = 0;
  for (const fixture of fixtures) {
    const image = loadJpeg(path.join(FIXTURES, fixture.file));
    const board = detectBoard(image);
    if (!board) throw new Error(`Échiquier introuvable dans ${fixture.file}`);
    const expected = boardGrid(fixture.board);
    let correct = 0;
    const errors: string[] = [];
    for (let index = 0; index < 64; index += 1) {
      const row = Math.floor(index / 8);
      const col = index % 8;
      const classification = classifySquare(image, board, row, col, model);
      const predicted = classification.piece ?? ".";
      if (predicted === expected[index]) correct += 1;
      else errors.push(`${row},${col}:${expected[index]}→${predicted}`);
    }
    totalCorrect += correct;
    totalSquares += 64;
    model.metrics?.fixtures.push({ file: fixture.file, correct, total: 64 });
    console.log(`${fixture.file}: ${correct}/64`, errors.length ? errors.join(" ") : "parfait");
  }
  if (model.metrics) {
    model.metrics.accuracy = totalCorrect / totalSquares;
  }
  fs.writeFileSync(MODEL_PATH, `${JSON.stringify(model, null, 2)}\n`, "utf8");
  console.log(`Modèle écrit: ${MODEL_PATH}`);
  console.log(`Précision: ${totalCorrect}/${totalSquares} (${((100 * totalCorrect) / totalSquares).toFixed(1)} %)`);
}

train();
