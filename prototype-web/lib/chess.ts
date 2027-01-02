import { Chess, type Square } from "chess.js";
import type { Classification } from "./engine/classify";
import type { EngineLevelPlan } from "./engine/elo";

export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

/** True when both moves share the same origin and destination squares. */
export function isSameMove(
  first: { from?: string; to?: string } | null | undefined,
  second: { from?: string; to?: string } | null | undefined
): boolean {
  return Boolean(
    first?.from &&
      first?.to &&
      second?.from &&
      second?.to &&
      first.from === second.from &&
      first.to === second.to
  );
}

/** Position identity without the move clocks, used to match an analysis to its FEN. */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

/** True when the move is one of the two recommendations shown by the analysis. */
export function isRecommendedMove(
  uci: string,
  analysis: { best: { uci: string }; adapted: { uci: string } } | null | undefined
): boolean {
  if (!analysis) return false;
  return uci === analysis.best.uci || uci === analysis.adapted.uci;
}

/** Transient feedback shown after a move that is neither recommendation. */
export interface PlayedMoveFeedback {
  classification: Classification;
  san: string;
  color?: Color;
}

export interface MoveHint {
  san: string;
  from: string;
  to: string;
  uci: string;
  /** Evaluation in centipawns from White's point of view. */
  evalCp: number;
  rank: number;
  pv: string[];
  piece?: PieceType;
  captured?: PieceType;
  /** Mate distance from the side to move, when applicable. */
  mate?: number;
  /** Expected points lost compared with the best move. */
  lossCp?: number;
  classification?: Classification;
}

export interface Analysis {
  fen: string;
  turn: Color;
  best: MoveHint;
  adapted: MoveHint;
  top: MoveHint[];
  alternatives: MoveHint[];
  evalCp: number;
  /** Depth actually reached by the full-strength search. */
  depth: number;
  /** Target depth configured for the full-strength best move. */
  bestDepth: number;
  /** Target depth configured for the adapted move. */
  adaptedDepth: number;
  /** Human-readable node count. */
  nodes: string;
  nodesValue: number;
  timeMs: number;
  explanation: string;
  userElo: number;
  engineLabel: string;
  calibrated: boolean;
  multipv: number;
  plan: EngineLevelPlan;
  uciRange: { min: number; max: number } | null;
  engineName: string;
  /** True when the adapted move really came from the limited engine. */
  adaptedFromLimited: boolean;
  /** Classification of the move that led to this position, when known. */
  playedClassification?: Classification | null;
  updatedAt: number;
}

export interface HistoryEntry {
  /** Stable identifier for imported games and generated positions. */
  id?: string;
  san: string;
  fen: string;
  from?: string;
  to?: string;
  captured?: PieceType;
  uci?: string;
  color?: Color;
  classification?: Classification;
  comment?: string;
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Legal mid-opening FEN shown as the copyable example in the FEN editor. */
export const FEN_EXAMPLE = "r1bqkbnr/pppp1ppp/2n5/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1";
export const DEFAULT_PGN = "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 c5 5. e3 Nc6 6. Be2 Be7 7. O-O O-O";
/** Kept for the empty-state editor, never used as fake analysed data. */
export const DEFAULT_FEN = START_FEN;

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 333,
  r: 500,
  q: 900,
  k: 0,
};

/**
 * Classic piece values used only by the visual captured-material badge.
 * Analysis keeps the centipawn values above; the king has no material value.
 */
export const PIECE_POINTS: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function capturedMaterialValue(pieces: readonly PieceType[]): number {
  return pieces.reduce((total, piece) => total + (PIECE_POINTS[piece] ?? 0), 0);
}

export const PIECE_LABELS: Record<PieceType, string> = {
  p: "Pion",
  n: "Cavalier",
  b: "Fou",
  r: "Tour",
  q: "Dame",
  k: "Roi",
};

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function pieceAsset(piece: { color: Color; type: PieceType }): string {
  return `/pieces/${piece.color}${piece.type.toUpperCase()}.svg`;
}

/** Piece standing on a square of a FEN, or null for an empty/invalid square. */
export function pieceAtSquare(
  fen: string,
  square: string
): { color: Color; type: PieceType } | null {
  if (!/^[a-h][1-8]$/.test(square)) return null;
  try {
    const piece = new Chess(fen).get(square as Square);
    if (!piece) return null;
    return { color: piece.color as Color, type: piece.type as PieceType };
  } catch {
    return null;
  }
}

/**
 * Square under a point measured from the board's top-left corner.
 * Used by drag & drop; the board may be flipped.
 */
export function squareAtPoint(
  x: number,
  y: number,
  width: number,
  height: number,
  orientation: Color
): string | null {
  if (!(width > 0) || !(height > 0)) return null;
  const col = Math.floor((x / width) * 8);
  const row = Math.floor((y / height) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === "w" ? col : 7 - col;
  const rank = orientation === "w" ? 8 - row : row + 1;
  return `${FILES[file]}${rank}`;
}

export function validateFen(input: string): { ok: boolean; fen?: string; error?: string } {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Le champ FEN est vide." };
  const fields = raw.split(/\s+/);
  if (fields.length < 2) {
    return { ok: false, error: "Une FEN doit contenir au moins le plateau et le trait (ex. 8/8/... w - - 0 1)." };
  }
  // Pad missing trailing fields with their standard defaults. The old code
  // appended the turn again in the castling field, so a short FEN such as
  // "board w" was rejected even though the editor advertises it.
  const padded = fields.slice(0, 6);
  const trailingDefaults = ["-", "-", "0", "1"];
  while (padded.length < 6) {
    padded.push(trailingDefaults[padded.length - 2] ?? "-");
  }
  const candidate = padded.join(" ");
  try {
    const chess = new Chess(candidate);
    if (!isTurnConsistent(chess.fen())) {
      return {
        ok: false,
        error: "Position illégale : le roi du camp qui ne joue pas est en échec. Vérifiez le trait.",
      };
    }
    return { ok: true, fen: chess.fen() };
  } catch {
    return {
      ok: false,
      error: "Position illégale : vérifiez le nombre de pièces, la position des rois et le trait.",
    };
  }
}

/**
 * A legal position never has the side that is not to move in check. chess.js
 * accepts such placements when constructing a game, but UCI engines do not,
 * so both the FEN editor and the offline recognizer reject them.
 */
export function isTurnConsistent(fen: string): boolean {
  try {
    const game = new Chess(fen);
    const turn = game.turn();
    const opponent: Color = turn === "w" ? "b" : "w";
    const kings = game.findPiece({ type: "k", color: opponent });
    if (kings.length !== 1) return false;
    return !game.isAttacked(kings[0], turn);
  } catch {
    return false;
  }
}

/** Honest empty state: the board starts at the initial position. */
export function createHistory(): HistoryEntry[] {
  return [{ san: "Position initiale", fen: START_FEN }];
}

export function materialBalance(game: Chess): number {
  let score = 0;
  for (const row of game.board()) {
    for (const square of row) {
      if (!square) continue;
      const value = PIECE_VALUES[square.type as PieceType];
      score += square.color === "w" ? value : -value;
    }
  }
  return score;
}

/**
 * `+0.27`, `−1.42`, `M3`, `−M2` or `#`.
 * `mate` is the mate distance from **White's** point of view; pass it whenever
 * the engine found a forced mate, otherwise the distance is lost and every
 * mate collapses into `#`.
 */
export function formatEval(cp: number, withSign = true, mate?: number): string {
  if (mate !== undefined) {
    if (mate === 0) return cp >= 0 ? "#" : "−#";
    const distance = Math.min(1000, Math.abs(mate));
    return mate > 0 ? `M${distance}` : `−M${distance}`;
  }
  if (cp >= 90_000) return "#";
  if (cp <= -90_000) return "−#";
  const value = cp / 100;
  const rounded = Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(2);
  if (value > 0 && withSign) return `+${rounded}`;
  return rounded.replace("-", "−");
}

/** Mate distance of a search result, converted to White's point of view. */
export function mateToWhitePov(mate: number | undefined, turn: Color): number | undefined {
  if (mate === undefined) return undefined;
  return turn === "w" ? mate : -mate;
}

export function evalToPercent(cp: number): number {
  const percent = 50 + 50 * Math.tanh(cp / 420);
  return Math.min(96, Math.max(4, percent));
}

export function moveFromFen(
  fen: string,
  from: string,
  to: string,
  promotion = "q"
): { ok: boolean; fen?: string; san?: string; from?: string; to?: string; uci?: string; captured?: PieceType; error?: string } {
  try {
    const game = new Chess(fen);
    const move = game.move({ from, to, promotion });
    if (!move) return { ok: false, error: "Ce coup n'est pas autorisé." };
    return {
      ok: true,
      fen: game.fen(),
      san: move.san,
      from: move.from,
      to: move.to,
      uci: `${move.from}${move.to}${move.promotion ?? ""}`,
      captured: move.captured as PieceType | undefined,
    };
  } catch {
    return { ok: false, error: "Ce coup n'est pas légal dans la position actuelle." };
  }
}

/**
 * Duration of the piece slide for a move spanning `distance` squares.
 * A one-square move stays snappy; long queen moves get a little more time.
 */
export function pieceSlideDuration(distance: number): number {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.min(300, Math.max(190, 170 + safeDistance * 22));
}

export interface MoveTransitionPiece {
  from: string;
  to: string;
  color: Color;
  type: PieceType;
}

export interface MoveTransition {
  pieces: MoveTransitionPiece[];
  /** Longest displacement in squares, used to scale the slide duration. */
  distance: number;
}

/**
 * Describe the pieces that really moved between two consecutive positions.
 *
 * The transition is only returned when replaying `lastMove` from
 * `previousFen` reproduces `currentFen` exactly. FEN edits, photo/live
 * resets, history jumps and stale move metadata therefore never trigger a
 * fake slide. Castling adds the rook to the list; promotion uses the piece
 * that landed on the destination square.
 */
export function moveTransition(
  previousFen: string,
  currentFen: string,
  lastMove?: { from?: string; to?: string } | null
): MoveTransition | null {
  if (!lastMove?.from || !lastMove?.to || previousFen === currentFen) return null;
  if (!/^[a-h][1-8]$/.test(lastMove.from) || !/^[a-h][1-8]$/.test(lastMove.to)) return null;

  let before: Chess;
  let after: Chess;
  try {
    before = new Chess(previousFen);
    after = new Chess(currentFen);
  } catch {
    return null;
  }

  const from = lastMove.from as Square;
  const to = lastMove.to as Square;
  const moving = before.get(from);
  const landed = after.get(to);
  if (!moving || !landed || moving.color !== landed.color) return null;

  const isPromotion = moving.type === "p" && (to[1] === "8" || to[1] === "1");
  const promotion =
    isPromotion && ["q", "r", "b", "n"].includes(landed.type) ? landed.type : undefined;

  try {
    const replay = new Chess(previousFen);
    replay.move({ from, to, promotion });
    if (replay.fen() !== after.fen()) return null;
  } catch {
    return null;
  }

  const pieces: MoveTransitionPiece[] = [
    { from, to, color: landed.color as Color, type: landed.type as PieceType },
  ];

  // A king moving two files is a castle: the rook must glide too.
  if (moving.type === "k" && Math.abs(to.charCodeAt(0) - from.charCodeAt(0)) === 2) {
    const kingside = to.charCodeAt(0) > from.charCodeAt(0);
    const rank = from[1];
    const rookFrom = `${kingside ? "h" : "a"}${rank}`;
    const rookTo = `${kingside ? "f" : "d"}${rank}`;
    const rook = before.get(rookFrom as Square);
    const rookLanded = after.get(rookTo as Square);
    if (
      rook?.type === "r" &&
      rook.color === moving.color &&
      rookLanded?.type === "r" &&
      rookLanded.color === rook.color
    ) {
      pieces.push({ from: rookFrom, to: rookTo, color: rook.color as Color, type: "r" });
    }
  }

  const distance = Math.max(
    ...pieces.map((piece) =>
      Math.max(
        Math.abs(piece.to.charCodeAt(0) - piece.from.charCodeAt(0)),
        Math.abs(Number(piece.to[1]) - Number(piece.from[1]))
      )
    )
  );

  return { pieces, distance };
}

/**
 * Describe the pieces that glide when the board goes BACK from a position to
 * a previous one (e.g. the error trainer rewinding the blunder it just showed).
 *
 * `oldFen` → `newFen` is the rewind direction and `lastMove` is already
 * inverted (`from` = the square the piece currently sits on). Validation is
 * done by replaying the *forward* move from `newFen`: chess.js cannot execute
 * a White move on a Black-to-move position, so the reversed move can only be
 * checked this way. The returned pieces are then mirrored.
 */
export function undoTransition(
  oldFen: string,
  newFen: string,
  lastMove?: { from?: string; to?: string } | null
): MoveTransition | null {
  if (oldFen === newFen) return null;

  let forward: MoveTransition | null = null;
  if (lastMove?.from && lastMove?.to) {
    forward = moveTransition(newFen, oldFen, { from: lastMove.to, to: lastMove.from });
  }
  if (!forward) {
    // History navigation passes the move that led TO the older position (or
    // none at all, on the initial position). Recover the undone move straight
    // from the two FENs so stepping back still glides.
    try {
      const game = new Chess(newFen);
      for (const move of game.moves({ verbose: true })) {
        const played = game.move({ from: move.from, to: move.to, promotion: move.promotion });
        if (!played) continue;
        const candidateFen = game.fen();
        const from = played.from;
        const to = played.to;
        game.undo();
        if (candidateFen !== oldFen) continue;
        forward = moveTransition(newFen, oldFen, { from, to });
        if (forward) break;
      }
    } catch {
      return null;
    }
  }
  if (!forward) return null;

  // Rewinding a promotion would slide the promoted piece back as if it were
  // still that piece: snap instead of animating.
  try {
    const before = new Chess(newFen);
    if (forward.pieces.some((piece) => before.get(piece.from as Square)?.type === "p" && piece.type !== "p")) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    pieces: forward.pieces.map((piece) => ({ ...piece, from: piece.to, to: piece.from })),
    distance: forward.distance,
  };
}

export function legalTargets(fen: string, square: string | null): string[] {
  if (!square) return [];
  try {
    const game = new Chess(fen);
    return game
      .moves({ square: square as never, verbose: true })
      .map((move) => move.to);
  } catch {
    return [];
  }
}

export function changeTurn(fen: string, turn: Color): string {
  const parts = fen.split(" ");
  if (parts.length < 2) return fen;
  parts[1] = turn;
  try {
    return new Chess(parts.join(" ")).fen();
  } catch {
    return fen;
  }
}

export function castlingFromFen(fen: string): string {
  return fen.split(" ")[2] ?? "-";
}

export function updateCastling(fen: string, rights: string): string {
  const parts = fen.split(" ");
  if (parts.length < 3) return fen;
  parts[2] = rights || "-";
  const normalized = parts.join(" ");
  const validated = validateFen(normalized);
  return validated.ok && validated.fen ? validated.fen : fen;
}

export function positionLabel(fen: string): string {
  try {
    const game = new Chess(fen);
    if (game.isCheckmate()) return "Échec et mat";
    if (game.isCheck()) return "Échec au roi";
    if (game.isDraw()) return "Position nulle";
    return game.turn() === "w" ? "Trait aux blancs" : "Trait aux noirs";
  } catch {
    return "Position invalide";
  }
}

export type TerminalPosition = "checkmate" | "draw";

/** Finished positions have no search to run and must not keep a stale analysis. */
export function terminalPosition(fen: string): TerminalPosition | null {
  try {
    const game = new Chess(fen);
    if (game.isCheckmate()) return "checkmate";
    if (game.isDraw()) return "draw";
    return null;
  } catch {
    return null;
  }
}

export function fenPieceCount(fen: string): number {
  return (fen.split(" ")[0].match(/[pnbrqkPNBRQK]/g) ?? []).length;
}

/** Board placement only (first FEN field). */
export function boardFen(fen: string): string {
  return fen.split(" ")[0] ?? fen;
}

export const DEFAULT_ENGINE_LABEL = "Stockfish 19 Lite WASM";
