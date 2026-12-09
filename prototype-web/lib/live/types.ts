/**
 * UI state shared between App and AnalyzeView. It lives outside App.tsx so the
 * view can import the type without creating a circular module dependency.
 */
export interface LiveUiState {
  active: boolean;
  fps: number;
  frames: number;
  confidence: number;
  lowConfidence: string[];
  error: string | null;
  fen: string | null;
  boardFen: string | null;
  /** Orientation actually used by the last successful recognition. */
  orientation: "w" | "b";
}

export const EMPTY_LIVE: LiveUiState = {
  active: false,
  fps: 0,
  frames: 0,
  confidence: 0,
  lowConfidence: [],
  error: null,
  fen: null,
  boardFen: null,
  orientation: "w",
};
