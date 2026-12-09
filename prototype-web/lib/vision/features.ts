import { samplePixel } from "./detect";
import type { BoardRect, RgbaImage, VisionModel } from "./types";

const CORNERS: [number, number][] = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.1, 0.9],
  [0.9, 0.9],
  [0.5, 0.1],
  [0.5, 0.9],
  [0.1, 0.5],
  [0.9, 0.5],
];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function squareBackground(
  image: RgbaImage,
  board: BoardRect,
  row: number,
  col: number
): [number, number, number] {
  const cell = board.size / 8;
  const x0 = board.x + col * cell;
  const y0 = board.y + row * cell;
  const samples = CORNERS.map(([fx, fy]) => samplePixel(image, x0 + fx * cell, y0 + fy * cell));
  return [
    median(samples.map((sample) => sample[0])),
    median(samples.map((sample) => sample[1])),
    median(samples.map((sample) => sample[2])),
  ];
}

export function squareInk(image: RgbaImage, board: BoardRect, row: number, col: number, resolution = 24): number {
  const cell = board.size / 8;
  const x0 = board.x + col * cell;
  const y0 = board.y + row * cell;
  const background = squareBackground(image, board, row, col);
  let ink = 0;
  for (let y = 0; y < resolution; y += 1) {
    for (let x = 0; x < resolution; x += 1) {
      const px = x0 + (0.12 + (0.76 * (x + 0.5)) / resolution) * cell;
      const py = y0 + (0.12 + (0.76 * (y + 0.5)) / resolution) * cell;
      const sample = samplePixel(image, px, py);
      const distance = Math.hypot(
        sample[0] - background[0],
        sample[1] - background[1],
        sample[2] - background[2]
      );
      if (distance > 35) ink += 1;
    }
  }
  return ink / (resolution * resolution);
}

/**
 * 20x20 normalized ink feature. It is background-aware, so the same piece on
 * a light or a dark square produces almost the same vector.
 */
export function squareFeature(
  image: RgbaImage,
  board: BoardRect,
  row: number,
  col: number,
  resolution = 20
): number[] {
  const cell = board.size / 8;
  const x0 = board.x + col * cell;
  const y0 = board.y + row * cell;
  const background = squareBackground(image, board, row, col);
  const backgroundLum = 0.299 * background[0] + 0.587 * background[1] + 0.114 * background[2];
  const values: number[] = [];
  for (let y = 0; y < resolution; y += 1) {
    for (let x = 0; x < resolution; x += 1) {
      const px = x0 + (0.12 + (0.76 * (x + 0.5)) / resolution) * cell;
      const py = y0 + (0.12 + (0.76 * (y + 0.5)) / resolution) * cell;
      const sample = samplePixel(image, px, py);
      const lum = 0.299 * sample[0] + 0.587 * sample[1] + 0.114 * sample[2];
      const distance = Math.hypot(
        sample[0] - background[0],
        sample[1] - background[1],
        sample[2] - background[2]
      );
      const contrast = (backgroundLum - lum) / 60;
      const clamped = Math.max(-1.5, Math.min(1.5, contrast));
      values.push(clamped * Math.min(1, distance / 50));
    }
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  let norm = 0;
  const centered = values.map((value) => {
    const next = value - mean;
    norm += next * next;
    return next;
  });
  norm = Math.sqrt(norm) || 1;
  return centered.map((value) => value / norm);
}

export function cosine(a: number[], b: number[]): number {
  let sum = 0;
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) sum += a[index] * b[index];
  return sum;
}

export interface SquareClassification {
  piece: string | null;
  confidence: number;
  margin: number;
  ink: number;
}

export function classifySquare(
  image: RgbaImage,
  board: BoardRect,
  row: number,
  col: number,
  model: VisionModel
): SquareClassification {
  const ink = squareInk(image, board, row, col);
  if (ink < model.inkThreshold) {
    return {
      piece: null,
      confidence: Math.max(0, 1 - ink / Math.max(0.0001, model.inkThreshold)),
      margin: 1,
      ink,
    };
  }
  const feature = squareFeature(image, board, row, col, model.featureSize);
  let bestPiece: string | null = null;
  let bestScore = -2;
  let secondScore = -2;
  for (const [piece, template] of Object.entries(model.templates)) {
    const score = cosine(feature, template);
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestPiece = piece;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }
  const margin = bestScore - secondScore;
  // Cosine scores for a correct piece are typically 0.45–0.95. Map the best
  // score to a 0..1 confidence and discount ambiguous matches.
  const confidence = Math.max(0, Math.min(1, bestScore * 0.9 + Math.min(0.25, margin)));
  return { piece: bestPiece, confidence, margin, ink };
}

/** Build one averaged, L2-normalized template per piece class. */
export function buildTemplates(samples: { piece: string; feature: number[] }[]): Record<string, number[]> {
  const grouped = new Map<string, number[][]>();
  for (const sample of samples) {
    if (!grouped.has(sample.piece)) grouped.set(sample.piece, []);
    grouped.get(sample.piece)?.push(sample.feature);
  }
  const templates: Record<string, number[]> = {};
  for (const [piece, features] of grouped) {
    const average = new Array(features[0].length).fill(0);
    for (const feature of features) {
      for (let index = 0; index < feature.length; index += 1) average[index] += feature[index];
    }
    const norm = Math.sqrt(average.reduce((sum, value) => sum + value * value, 0)) || 1;
    templates[piece] = average.map((value) => value / norm);
  }
  return templates;
}
