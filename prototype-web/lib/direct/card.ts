import {
  pieceAsset,
  pieceAtSquare,
  type Analysis,
  type Color,
  type PieceType,
} from "../chess";
import { samePlacement } from "../game";
import { classificationFor, type Classification } from "../engine/classify";
import type { DirectPhase } from "./types";

export const SEARCHING_TITLE = "Recherche de l'échiquier…";
export const ANALYZING_TITLE = "Analyse de la position…";
export const BEST_MOVE_LABEL = "Meilleur coup";

export interface DirectCardPiece {
  color: Color;
  type: PieceType;
  src: string;
}

export type DirectCardModel =
  | { kind: "searching"; title: string; hint?: string }
  | { kind: "analyzing"; title: string }
  | {
      kind: "ready";
      title: string;
      from: string;
      to: string;
      /** Uppercase squares, e.g. `E2→E4`, exactly as shown on the card. */
      text: string;
      piece: DirectCardPiece | null;
      classification: Classification;
      /** FEN of the recognized position the best move belongs to. */
      fen: string;
    };

export interface DirectCardInput {
  active: boolean;
  phase: DirectPhase;
  /** Last recognized FEN, only when a board is actually detected. */
  fen: string | null;
  /**
   * Analysis matching the current recognized placement, null while it runs.
   * Turn, castling and en-passant are matched by the caller, not here:
   * recognition cannot infer them reliably.
   */
  analysis: Analysis | null;
  error?: string | null;
}

/** Stable identity of what is visible, used to avoid re-rendering the PNG. */
export function directCardKey(model: DirectCardModel): string {
  if (model.kind === "ready") {
    return `ready|${model.fen}|${model.from}${model.to}|${model.classification.key}|${
      model.piece?.src ?? ""
    }`;
  }
  if (model.kind === "searching") {
    return `searching|${model.title}|${model.hint ?? ""}`;
  }
  return `analyzing|${model.title}`;
}

/**
 * Build the always-on PiP card. It deliberately reads the **absolute** best
 * move (`analysis.best`, full-strength Stockfish) and its own classification
 * (`analysis.best.classification`), never the Elo-adapted move.
 */
export function buildDirectCard(input: DirectCardInput): DirectCardModel {
  if (!input.active || input.phase !== "live" || !input.fen) {
    const hint = !input.active
      ? undefined
      : input.phase === "preparing"
      ? "En attente de la diffusion d'écran…"
      : input.error ?? undefined;
    return hint
      ? { kind: "searching", title: SEARCHING_TITLE, hint }
      : { kind: "searching", title: SEARCHING_TITLE };
  }

  const analysis = input.analysis;
  // Recognition cannot reliably infer the turn, castling rights or the
  // en-passant square; those fields must never hide a best move for the same
  // piece placement. The caller has already matched the analysis to the
  // canonical analyser position.
  if (!analysis || !samePlacement(analysis.fen, input.fen)) {
    return { kind: "analyzing", title: ANALYZING_TITLE };
  }

  const best = analysis.best;
  if (!best || !best.from || !best.to) {
    return { kind: "analyzing", title: ANALYZING_TITLE };
  }

  // The piece to play is the piece standing on the origin square of the
  // recognized position; `best.piece` is only a defensive fallback.
  const squarePiece = pieceAtSquare(analysis.fen, best.from);
  const piece: DirectCardPiece | null = squarePiece
    ? { ...squarePiece, src: pieceAsset(squarePiece) }
    : best.piece
    ? {
        color: analysis.turn,
        type: best.piece,
        src: pieceAsset({ color: analysis.turn, type: best.piece }),
      }
    : null;

  const classification =
    best.classification ?? classificationFor("best", 0, "Meilleur coup absolu du moteur.");

  return {
    kind: "ready",
    title: BEST_MOVE_LABEL,
    from: best.from,
    to: best.to,
    text: `${best.from.toUpperCase()}→${best.to.toUpperCase()}`,
    piece,
    classification,
    fen: analysis.fen,
  };
}
