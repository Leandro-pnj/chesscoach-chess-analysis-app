import type { Color } from "../chess";

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface BoardRect {
  x: number;
  y: number;
  size: number;
  /** Average light-square colour. */
  light: [number, number, number];
  /** Average dark-square colour. */
  dark: [number, number, number];
}

export interface VisionModel {
  version: number;
  featureSize: number;
  inkThreshold: number;
  trainedOn: string;
  templates: Record<string, number[]>;
  metrics?: {
    fixtures: { file: string; correct: number; total: number }[];
    accuracy: number;
  };
}

export interface RecognizedSquare {
  square: string;
  piece: string | null;
  confidence: number;
  margin: number;
  ink: number;
}

export interface RecognitionResult {
  ok: boolean;
  /** Full FEN, when the board could be validated. */
  fen?: string;
  /** Piece placement only. */
  boardFen?: string;
  board: BoardRect | null;
  orientation: Color;
  squares: RecognizedSquare[];
  lowConfidence: string[];
  confidence: number;
  error?: string;
  /** True when the position was repaired (bad castling rights removed). */
  repaired?: boolean;
  /** Engine that produced the read: CNN first, template fallback. */
  engine?: "cnn" | "templates";
}

export interface RecognizeOptions {
  turn?: Color;
  orientation?: Color;
  /**
   * Try both 180° orientations and keep the most plausible one. Useful when
   * the user plays Black and the site shows Black at the bottom.
   */
  autoOrientation?: boolean;
  /**
   * Position currently loaded in the analyser. Live capture uses it to
   * disambiguate the orientation: the correct mapping is the one that matches
   * this position or is exactly one legal move away from it.
   */
  referenceFen?: string;
  /** Reuse a previously detected board to keep live capture fast. */
  previousBoard?: BoardRect | null;
  model?: VisionModel;
}
