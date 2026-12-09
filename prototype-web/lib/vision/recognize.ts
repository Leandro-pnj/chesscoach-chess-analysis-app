import { isTurnConsistent, type Color } from "../chess";
import { moveBetween, samePlacement } from "../game";
import { classifySquare } from "./features";
import { detectBoard } from "./detect";
import type {
  BoardRect,
  RecognitionResult,
  RecognizeOptions,
  RecognizedSquare,
  RgbaImage,
  VisionModel,
} from "./types";
import modelJson from "./model.json";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export const DEFAULT_VISION_MODEL = modelJson as VisionModel;

interface ClassifiedCell {
  row: number;
  col: number;
  piece: string | null;
  confidence: number;
  margin: number;
  ink: number;
}

/** Classify the 64 screen cells once, then map them in either orientation. */
function classifyCells(image: RgbaImage, board: BoardRect, model: VisionModel): ClassifiedCell[] {
  const cells: ClassifiedCell[] = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const classification = classifySquare(image, board, row, col, model);
      cells.push({
        row,
        col,
        piece: classification.piece,
        confidence: classification.confidence,
        margin: classification.margin,
        ink: classification.ink,
      });
    }
  }
  return cells;
}

function buildPlacement(
  cells: ClassifiedCell[],
  orientation: Color
): { boardFen: string; squares: RecognizedSquare[]; score: number } {
  const grid = new Map<string, string | null>();
  const squares: RecognizedSquare[] = [];
  let score = 0;
  for (const cell of cells) {
    const file = orientation === "w" ? cell.col : 7 - cell.col;
    const rank = orientation === "w" ? 8 - cell.row : cell.row + 1;
    const square = `${FILES[file]}${rank}`;
    grid.set(square, cell.piece);
    squares.push({
      square,
      piece: cell.piece,
      confidence: cell.confidence,
      margin: cell.margin,
      ink: cell.ink,
    });
    if (cell.piece) {
      score += 6 + cell.confidence * 8;
    } else {
      score += 1 - Math.min(1, cell.ink / 0.12);
    }
  }

  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    let row = "";
    let empty = 0;
    for (const file of FILES) {
      const piece = grid.get(`${file}${rank}`) ?? null;
      if (piece) {
        if (empty) {
          row += String(empty);
          empty = 0;
        }
        row += piece;
      } else {
        empty += 1;
      }
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  return { boardFen: rows.join("/"), squares, score };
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
 * Heuristic used only to choose between the two 180°-rotated mappings of the
 * same screen grid. Kings almost always stay on their own back ranks, and
 * castling rights are a strong signal in the opening and middlegame. The
 * threshold is deliberately conservative so an ambiguous late-game position
 * keeps the orientation chosen by the user.
 */
export function orientationPlausibility(boardFen: string): number {
  let score = 0;
  for (let rank = 1; rank <= 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = pieceAt(boardFen, file, rank);
      if (!piece) continue;
      if (piece === "K") score += rank <= 2 ? 8 : rank >= 7 ? -8 : 0;
      else if (piece === "k") score += rank >= 7 ? 8 : rank <= 2 ? -8 : 0;
      else if (piece === "Q" || piece === "R" || piece === "B" || piece === "N") {
        if (rank === 1) score += 1;
      } else if (piece === "q" || piece === "r" || piece === "b" || piece === "n") {
        if (rank === 8) score += 1;
      } else if (piece === "P" && rank === 2) {
        score += 1;
      } else if (piece === "p" && rank === 7) {
        score += 1;
      }
    }
  }
  const rights = inferCastling(boardFen);
  if (rights !== "-") score += rights.length * 4;
  return score;
}

/**
 * Pick the mapping that best matches the position already loaded in the
 * analyser, then fall back to the home-rank heuristic. `selected` is the
 * orientation requested by the user (or the default White-bottom mapping).
 */
export function chooseBoardOrientation(
  selected: Color,
  boardFens: { selected: string; alternate: string },
  referenceFen?: string
): Color {
  const alternate: Color = selected === "w" ? "b" : "w";
  if (referenceFen) {
    const selectedMatches = samePlacement(referenceFen, boardFens.selected);
    const alternateMatches = samePlacement(referenceFen, boardFens.alternate);
    if (selectedMatches !== alternateMatches) return selectedMatches ? selected : alternate;
    if (!selectedMatches && !alternateMatches) {
      const selectedReachable = Boolean(moveBetween(referenceFen, boardFens.selected));
      const alternateReachable = Boolean(moveBetween(referenceFen, boardFens.alternate));
      if (selectedReachable !== alternateReachable) return selectedReachable ? selected : alternate;
    }
  }
  const selectedScore = orientationPlausibility(boardFens.selected);
  const alternateScore = orientationPlausibility(boardFens.alternate);
  if (alternateScore - selectedScore >= 16) return alternate;
  return selected;
}

function countKings(boardFen: string): { white: number; black: number } {
  return {
    white: (boardFen.match(/K/g) ?? []).length,
    black: (boardFen.match(/k/g) ?? []).length,
  };
}

function inferCastling(boardFen: string): string {
  const rows = boardFen.split("/");
  const get = (file: number, rank: number): string | null => {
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
  };
  let rights = "";
  if (get(4, 1) === "K" && get(7, 1) === "R") rights += "K";
  if (get(4, 1) === "K" && get(0, 1) === "R") rights += "Q";
  if (get(4, 8) === "k" && get(7, 8) === "r") rights += "k";
  if (get(4, 8) === "k" && get(0, 8) === "r") rights += "q";
  return rights || "-";
}

function validFen(fen: string): boolean {
  return isTurnConsistent(fen);
}

/**
 * Convert a recognized board into a legal FEN. Castling rights are inferred
 * from the home squares and removed when they make the position illegal.
 */
export function recognizedToFen(
  boardFen: string,
  turn: Color = "w"
): { ok: boolean; fen?: string; repaired?: boolean; error?: string } {
  const rights = inferCastling(boardFen);
  const attempts: { fen: string; repaired: boolean }[] = [
    { fen: `${boardFen} ${turn} ${rights} - 0 1`, repaired: false },
    { fen: `${boardFen} ${turn} - - 0 1`, repaired: rights !== "-" },
  ];
  for (const attempt of attempts) {
    if (validFen(attempt.fen)) return { ok: true, fen: attempt.fen, repaired: attempt.repaired };
  }
  const opposite: Color = turn === "w" ? "b" : "w";
  for (const attempt of [
    { fen: `${boardFen} ${opposite} ${rights} - 0 1`, repaired: false },
    { fen: `${boardFen} ${opposite} - - 0 1`, repaired: true },
  ]) {
    if (validFen(attempt.fen)) return { ok: true, fen: attempt.fen, repaired: true };
  }
  return {
    ok: false,
    error: "Position illégale : vérifiez les rois et les pièces reconnues.",
  };
}

/**
 * Fully offline board recognition. No fetch, no network, no model download:
 * the JSON templates are bundled with the application.
 */
export function recognizePosition(image: RgbaImage, options: RecognizeOptions = {}): RecognitionResult {
  const model = options.model ?? DEFAULT_VISION_MODEL;
  const board = detectBoard(image, options.previousBoard);
  if (!board) {
    return {
      ok: false,
      board: null,
      orientation: options.orientation ?? "w",
      squares: [],
      lowConfidence: [],
      confidence: 0,
      engine: "templates",
      error: "Échiquier introuvable : cadrez la grille et évitez les reflets.",
    };
  }

  const selectedOrientation = options.orientation ?? "w";
  const cells = classifyCells(image, board, model);
  const selectedPlacement = buildPlacement(cells, selectedOrientation);
  let orientation = selectedOrientation;
  let candidate = selectedPlacement;

  if (options.autoOrientation) {
    const alternateOrientation: Color = selectedOrientation === "w" ? "b" : "w";
    const alternatePlacement = buildPlacement(cells, alternateOrientation);
    const choice = chooseBoardOrientation(
      selectedOrientation,
      { selected: selectedPlacement.boardFen, alternate: alternatePlacement.boardFen },
      options.referenceFen
    );
    if (choice === alternateOrientation) {
      orientation = alternateOrientation;
      candidate = alternatePlacement;
    }
  }

  const kings = countKings(candidate.boardFen);
  const fenResult = recognizedToFen(candidate.boardFen, options.turn ?? "w");

  // Penalize impossible piece sets so an accidental grid cannot win.
  let score = candidate.score;
  if (kings.white !== 1) score -= 60;
  if (kings.black !== 1) score -= 60;
  if (fenResult.ok) score += 25;
  else score -= 40;

  const lowConfidence = candidate.squares
    .filter((square) => (square.piece ? square.margin < 0.055 || square.confidence < 0.36 : false))
    .map((square) => square.square);
  const pieces = candidate.squares.filter((square) => square.piece);
  const confidence = pieces.length
    ? pieces.reduce((sum, square) => sum + square.confidence, 0) / pieces.length
    : 0;

  if (!fenResult.ok) {
    return {
      ok: false,
      boardFen: candidate.boardFen,
      board,
      orientation,
      squares: candidate.squares,
      lowConfidence,
      confidence,
      engine: "templates",
      error: fenResult.error,
    };
  }

  return {
    ok: true,
    fen: fenResult.fen,
    boardFen: candidate.boardFen,
    board,
    orientation,
    squares: candidate.squares,
    lowConfidence,
    confidence,
    repaired: fenResult.repaired,
    engine: "templates",
  };
}

/** Board placement only, useful for live diffing. */
export function recognizeBoardFen(image: RgbaImage, options: RecognizeOptions = {}): string | null {
  const result = recognizePosition(image, options);
  return result.boardFen ?? null;
}

export { detectBoard };
