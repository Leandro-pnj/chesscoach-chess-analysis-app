import { pieceSlideDuration } from "../chess";

/** Delay before the demonstrated move starts sliding. */
export const DEMO_INIT_DELAY_MS = 100;

/** Base time the demonstrated position stays on screen before the rewind. */
export const DEMO_BASE_HOLD_MS = 2500;

/**
 * Round a duration up to the next whole second.
 *
 * An exact second is bumped to the following one, as requested for the error
 * replay (a 3 s move must replay for 4 s, not 3 s).
 */
export function nextWholeSecond(ms: number): number {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  return (Math.floor(safe / 1000) + 1) * 1000;
}

export interface ReplayTiming {
  /** Total replay cycle: init delay + slide + hold (rewind slide included). */
  totalMs: number;
  /** Time the demonstrated position stays on screen before rewinding. */
  holdMs: number;
  /** Slide animation duration for the demonstrated move. */
  slideMs: number;
}

/**
 * Compute the rounded replay timing for the demonstrated move.
 *
 * The cycle is: 100 ms init delay, the played move slides, the position is
 * held, then the rewind slides back. The whole cycle is rounded up to the next
 * whole second so the replay never ends mid-second.
 *
 * @param from - Start square
 * @param to - End square
 * @param holdDuration - Optional hold duration in seconds (from user settings)
 */
export function replayTiming(from: string, to: string, holdDuration?: number): ReplayTiming {
  const fileDistance = Math.abs(to.charCodeAt(0) - from.charCodeAt(0));
  const rankDistance = Math.abs(Number(to[1]) - Number(from[1]));
  const distance = Math.max(fileDistance, rankDistance);
  const slideMs = pieceSlideDuration(distance);
  const holdMs = (holdDuration ?? (DEMO_BASE_HOLD_MS / 1000)) * 1000;
  const totalMs = nextWholeSecond(DEMO_INIT_DELAY_MS + slideMs + holdMs);
  return {
    totalMs,
    slideMs,
    holdMs: totalMs - DEMO_INIT_DELAY_MS - slideMs,
  };
}
