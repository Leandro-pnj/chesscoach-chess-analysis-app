import type { Color, HistoryEntry, MoveHint, PieceType } from "../chess";
import type { Classification, ClassificationKey } from "../engine/classify";
import type { GameInfo } from "../game";

/** Public Chess.com profile, normalised for the UI. */
export interface ChessComProfile {
  username: string;
  name?: string;
  avatar?: string;
  countryCode?: string;
  url?: string;
  title?: string;
}

/** One side of a Chess.com game. */
export interface ChessComPlayer {
  username: string;
  rating?: number;
  result?: string;
  countryCode?: string;
  avatar?: string;
  title?: string;
}

/** A game returned by the public Chess.com API. */
export interface ChessComGame {
  id: string;
  url: string;
  pgn: string;
  white: ChessComPlayer;
  black: ChessComPlayer;
  timeControl?: string;
  timeClass?: string;
  rated: boolean;
  endTime?: number;
  startTime?: number;
  status: "en-cours" | "terminee";
  /** "1-0", "0-1" or "½–½". */
  result: string;
  opening?: string;
  eco?: string;
  rules?: string;
  /** Side to move on an ongoing daily game. */
  turn?: Color;
  /** Current position on an ongoing daily game. */
  fen?: string;
  /** Unix deadline for the next daily move. */
  moveBy?: number;
  /** Unix timestamp of the opponent's last daily move. */
  lastActivity?: number;
}

/** Remaining time for both sides at a given history index. */
export interface ClockSnapshot {
  w: number | null;
  b: number | null;
}

/** A PGN fully replayed and enriched with Chess.com metadata. */
export interface ParsedChessComGame {
  game: ChessComGame;
  history: HistoryEntry[];
  info: GameInfo;
  /** One entry per history position, index 0 being the initial clock. */
  clocks: ClockSnapshot[];
  initialClock: ClockSnapshot;
  openingName?: string;
  firstMoveSan?: string;
  hasClocks: boolean;
}

/** Detailed coach content, built only from facts computed on the position. */
export interface CoachSections {
  threat?: string;
  hanging?: string;
  tactic?: string;
  plan?: string;
}

export interface CoachExplanation {
  title: string;
  short: string;
  detail: string;
  sections: CoachSections;
  facts: string[];
}

/** One reviewed ply. */
export interface ReviewedMove {
  /** 1-based ply index in the game. */
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  classification: Classification;
  evalBeforeCp: number;
  evalAfterCp: number;
  /**
   * Mate distance from **White's** point of view (positive = White mates),
   * unlike `MoveHint.mate`, which is always from the side to move.
   */
  mateBefore?: number;
  mateAfter?: number;
  best: MoveHint;
  bestSan: string;
  bestFrom: string;
  bestTo: string;
  isBest: boolean;
  isBook: boolean;
  isLastBook: boolean;
  lossCp: number;
  accuracy: number;
  clock: ClockSnapshot;
  openingName?: string;
  explanation: CoachExplanation;
  /** Piece type captured by this move (en-passant or regular capture). */
  captured?: PieceType;
}

export interface PlayerReviewStats {
  color: Color;
  accuracy: number;
  estimatedElo: number;
  averageLossCp: number;
  moves: number;
  counts: Record<ClassificationKey, number>;
}

export interface EvalPoint {
  ply: number;
  cp: number;
  /** White point of view mate distance, when the position is a forced mate. */
  mate?: number;
}

export interface GameReview {
  game: ChessComGame;
  info: GameInfo;
  history: HistoryEntry[];
  clocks: ClockSnapshot[];
  moves: ReviewedMove[];
  evalSeries: EvalPoint[];
  white: PlayerReviewStats;
  black: PlayerReviewStats;
  openingName?: string;
  depth: number;
  movetime: number;
  createdAt: number;
}

export interface ReviewOptions {
  depth: number;
  movetime: number;
  multipv: number;
  userElo: number;
  userColor: Color;
  onProgress?: (progress: number, label: string) => void;
  isCancelled?: () => boolean;
}
