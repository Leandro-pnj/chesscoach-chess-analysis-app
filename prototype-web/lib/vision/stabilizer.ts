import { START_FEN } from "../chess";
import { moveBetween, samePlacement, type PlayedMoveInfo } from "../game";

/**
 * Recognition runs at 2 Hz and cannot see overlays: arrows, selection
 * highlights and a dragged piece look like a different position for one or
 * more frames. Applying every frame to the analyser used to reset the move
 * history and restart Stockfish on non-moves.
 *
 * This pure reducer only accepts a new placement after it has been observed
 * on consecutive frames, and it remembers earlier history so a transient
 * misread can be undone instead of destroying the session.
 */

export interface StableObservation {
  ok: boolean;
  /** Full recognized FEN. Its turn, castling and en-passant fields are not
   *  trusted; only the piece placement is used. */
  fen: string | null;
  /** Squares whose piece reading is below the confidence floor. */
  lowConfidence?: string[];
}

export interface StableHistoryEntry {
  fen: string;
}

export interface PreviousHistory {
  history: StableHistoryEntry[];
  index: number;
}

export interface ObservePositionInput {
  /** Canonical FEN currently in the analyser (correct turn/castling/ep). */
  currentFen: string;
  history: StableHistoryEntry[];
  historyIndex: number;
  /** Session replaced by the last reset, kept for misread rollback. */
  previous?: PreviousHistory | null;
  observation: StableObservation;
}

export interface StabilizerState {
  /** Canonical FEN the current candidate was measured against. */
  referenceFen: string;
  candidate: {
    placement: string;
    frames: number;
    kind: "move" | "rollback" | "resume" | "reset";
    source: "current" | "previous";
    index: number;
  } | null;
  failures: number;
}

export const INITIAL_STABILIZER: StabilizerState = {
  referenceFen: "",
  candidate: null,
  failures: 0,
};

export const MOVE_CONFIRM_FRAMES = 1;
export const ROLLBACK_CONFIRM_FRAMES = 2;
export const RESUME_CONFIRM_FRAMES = 2;
export const RESET_CONFIRM_FRAMES = 3;
/** Consecutive failed recognitions tolerated before showing "Recherche". */
export const FAILURE_GRACE_FRAMES = 2;

export type PositionDecision =
  | { kind: "unavailable"; failures: number; searching: boolean }
  | { kind: "same"; fen: string; placement: string }
  | {
      kind: "pending";
      fen: string;
      placement: string;
      candidate: "move" | "rollback" | "resume" | "reset";
      frames: number;
    }
  | { kind: "move"; move: PlayedMoveInfo; fen: string; placement: string }
  | {
      kind: "resume";
      move: PlayedMoveInfo;
      source: "previous";
      index: number;
      fen: string;
      placement: string;
    }
  | {
      kind: "rollback";
      source: "current" | "previous";
      index: number;
      fen: string;
      placement: string;
    }
  | { kind: "reset"; fen: string; placement: string };

function placementOf(fen: string): string {
  return fen.split(" ")[0] ?? "";
}

/**
 * A new game always starts with White to move. Recognition cannot read the
 * turn and may carry the previous game's side, which is legal in the
 * starting position but wrong; force the standard FEN on a reset to it.
 */
function normalizeResetFen(fen: string): string {
  return samePlacement(fen, START_FEN) ? START_FEN : fen;
}

function findRollback(
  input: ObservePositionInput,
  observedFen: string
): { source: "current" | "previous"; index: number } | null {
  const currentLimit = Math.min(input.historyIndex, input.history.length - 1);
  for (let index = currentLimit; index >= 0; index -= 1) {
    if (samePlacement(input.history[index]?.fen ?? "", observedFen)) {
      return { source: "current", index };
    }
  }
  const previous = input.previous;
  if (previous) {
    const previousLimit = Math.min(previous.index, previous.history.length - 1);
    for (let index = previousLimit; index >= 0; index -= 1) {
      if (samePlacement(previous.history[index]?.fen ?? "", observedFen)) {
        return { source: "previous", index };
      }
    }
  }
  return null;
}

export function observePosition(
  state: StabilizerState,
  input: ObservePositionInput
): { state: StabilizerState; decision: PositionDecision } {
  const currentFen = input.currentFen || START_FEN;
  const referenceChanged = state.referenceFen !== currentFen;
  const base: StabilizerState = referenceChanged
    ? { referenceFen: currentFen, candidate: null, failures: 0 }
    : { ...state, referenceFen: currentFen };

  const observedFen = input.observation.ok ? input.observation.fen : null;
  const observedPlacement = observedFen ? placementOf(observedFen) : "";
  if (!observedFen || !observedPlacement) {
    const failures = base.failures + 1;
    return {
      state: { ...base, candidate: null, failures },
      decision: {
        kind: "unavailable",
        failures,
        searching: failures >= FAILURE_GRACE_FRAMES,
      },
    };
  }

  const currentPlacement = placementOf(currentFen);
  if (observedPlacement === currentPlacement) {
    return {
      state: { ...base, candidate: null, failures: 0 },
      decision: { kind: "same", fen: currentFen, placement: currentPlacement },
    };
  }

  const move = moveBetween(currentFen, observedFen);
  let kind: "move" | "rollback" | "resume" | "reset" = "reset";
  let source: "current" | "previous" = "current";
  let index = -1;
  let resumeMove: PlayedMoveInfo | null = null;
  if (move) {
    kind = "move";
  } else {
    const rollback = findRollback(input, observedFen);
    if (rollback) {
      kind = "rollback";
      source = rollback.source;
      index = rollback.index;
    } else if (input.previous) {
      // The misread reset was accepted and the real game moved on: if the
      // observed board is one legal move from the replaced session, resume
      // that session with the move instead of resetting once more.
      const previousEntry = input.previous.history[input.previous.index];
      const resumed = previousEntry ? moveBetween(previousEntry.fen, observedFen) : null;
      if (resumed) {
        kind = "resume";
        source = "previous";
        index = input.previous.index;
        resumeMove = resumed;
      }
    }
  }

  // Arrows and selection highlights produce ambiguous squares; require one
  // extra frame before trusting such a read.
  const extra = (input.observation.lowConfidence?.length ?? 0) > 0 ? 1 : 0;
  const required =
    kind === "move"
      ? MOVE_CONFIRM_FRAMES + extra
      : kind === "rollback"
      ? ROLLBACK_CONFIRM_FRAMES + extra
      : kind === "resume"
      ? RESUME_CONFIRM_FRAMES + extra
      : RESET_CONFIRM_FRAMES + extra;

  const candidate = base.candidate;
  const sameCandidate =
    candidate !== null &&
    candidate.placement === observedPlacement &&
    candidate.kind === kind &&
    candidate.source === source &&
    candidate.index === index;
  const frames = candidate !== null && sameCandidate ? candidate.frames + 1 : 1;

  if (frames < required) {
    return {
      state: {
        ...base,
        failures: 0,
        candidate: { placement: observedPlacement, frames, kind, source, index },
      },
      decision: {
        kind: "pending",
        fen: currentFen,
        placement: currentPlacement,
        candidate: kind,
        frames,
      },
    };
  }

  if (kind === "move" && move) {
    return {
      state: { referenceFen: move.fen, candidate: null, failures: 0 },
      decision: {
        kind: "move",
        move,
        fen: move.fen,
        placement: placementOf(move.fen),
      },
    };
  }

  if (kind === "resume" && resumeMove) {
    return {
      state: { referenceFen: resumeMove.fen, candidate: null, failures: 0 },
      decision: {
        kind: "resume",
        move: resumeMove,
        source: "previous",
        index,
        fen: resumeMove.fen,
        placement: placementOf(resumeMove.fen),
      },
    };
  }

  if (kind === "rollback") {
    const entry =
      source === "previous" ? input.previous?.history[index] : input.history[index];
    if (entry) {
      return {
        state: { referenceFen: entry.fen, candidate: null, failures: 0 },
        decision: {
          kind: "rollback",
          source,
          index,
          fen: entry.fen,
          placement: placementOf(entry.fen),
        },
      };
    }
  }

  const resetFen = normalizeResetFen(observedFen);
  return {
    state: { referenceFen: resetFen, candidate: null, failures: 0 },
    decision: { kind: "reset", fen: resetFen, placement: placementOf(resetFen) },
  };
}
