export type DirectPhase = "idle" | "preparing" | "searching" | "live" | "error";

/**
 * Where the always-on best-move card is shown:
 * - `document`: Document Picture-in-Picture window (web);
 * - `floating`: internal draggable/resizable card (web fallback, or when iOS
 *   system PiP is stopped/unavailable);
 * - `suspended`: iOS system PiP paused offscreen because another app owns PiP;
 * - `native`: system PiP drawn above other apps on iPhone;
 * - `pending`: the browser PiP window is being requested.
 */
export type DirectPipMode =
  | "closed"
  | "pending"
  | "document"
  | "floating"
  | "suspended"
  | "native";

export interface DirectUiState {
  active: boolean;
  phase: DirectPhase;
  fps: number;
  frames: number;
  confidence: number;
  lowConfidence: string[];
  error: string | null;
  /** Last recognized FEN, only when a board is actually detected. */
  fen: string | null;
  boardFen: string | null;
  orientation: "w" | "b";
  pip: DirectPipMode;
}

export const EMPTY_DIRECT: DirectUiState = {
  active: false,
  phase: "idle",
  fps: 0,
  frames: 0,
  confidence: 0,
  lowConfidence: [],
  error: null,
  fen: null,
  boardFen: null,
  orientation: "w",
  pip: "closed",
};
