import { describe, expect, it } from "vitest";
import {
  DEMO_INIT_DELAY_MS,
  nextWholeSecond,
  replayTiming,
} from "../lib/chesscom/trainer";

describe("nextWholeSecond", () => {
  it("rounds an exact second up to the following one", () => {
    expect(nextWholeSecond(3000)).toBe(4000);
    expect(nextWholeSecond(6000)).toBe(7000);
  });

  it("rounds partial seconds up", () => {
    expect(nextWholeSecond(3001)).toBe(4000);
    expect(nextWholeSecond(5350)).toBe(6000);
  });

  it("handles zero and invalid durations", () => {
    expect(nextWholeSecond(0)).toBe(1000);
    expect(nextWholeSecond(Number.NaN)).toBe(1000);
    expect(nextWholeSecond(Number.POSITIVE_INFINITY)).toBe(1000);
  });
});

describe("replayTiming", () => {
  it("produces a whole-second cycle with a positive hold", () => {
    const timing = replayTiming("e2", "e4");
    expect(timing.totalMs % 1000).toBe(0);
    expect(timing.holdMs).toBeGreaterThan(0);
    expect(DEMO_INIT_DELAY_MS + timing.slideMs + timing.holdMs).toBe(timing.totalMs);
  });

  it("uses default 2.5 s hold when no duration provided", () => {
    expect(replayTiming("e2", "e4").totalMs).toBe(3000);
    expect(replayTiming("a1", "h8").totalMs).toBe(3000);
  });

  it("uses custom hold duration when provided", () => {
    expect(replayTiming("e2", "e4", 5).totalMs).toBe(6000); // 5s + arrondi
    expect(replayTiming("e2", "e4", 1).totalMs).toBe(2000); // 1s + arrondi
  });

  it("falls back safely for malformed squares", () => {
    const timing = replayTiming("", "");
    expect(timing.slideMs).toBeGreaterThan(0);
    expect(timing.holdMs).toBeGreaterThan(0);
  });
});
