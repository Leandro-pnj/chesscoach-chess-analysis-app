import { describe, expect, it } from "vitest";
import { evalToPercent, formatEval, mateToWhitePov } from "../lib/chess";
import { formatEvalBadge } from "../lib/chesscom/format";

describe("evalToPercent", () => {
  it("is anchored: 0 cp is exactly half", () => {
    expect(evalToPercent(0)).toBe(50);
  });

  it("is signed and monotonic", () => {
    for (const cp of [-600, -200, -50, 0, 50, 200, 600]) {
      expect(evalToPercent(cp)).toBeGreaterThanOrEqual(0);
      expect(evalToPercent(cp)).toBeLessThanOrEqual(100);
    }
    expect(evalToPercent(-600)).toBeLessThan(evalToPercent(-200));
    expect(evalToPercent(-200)).toBeLessThan(evalToPercent(200));
    expect(evalToPercent(200)).toBeLessThan(evalToPercent(600));
  });

  it("is point-symmetric around 50%", () => {
    for (const cp of [10, 45, 120, 300, 750, 3000]) {
      expect(evalToPercent(cp) + evalToPercent(-cp)).toBeCloseTo(100, 5);
    }
  });

  it("saturates on mate scores instead of collapsing to a bare extreme", () => {
    // +100000 is a forced mate for White: near the top but never clipped weirdly.
    expect(evalToPercent(100_000)).toBeGreaterThan(95);
    expect(evalToPercent(100_000)).toBeLessThanOrEqual(100);
    expect(evalToPercent(-100_000)).toBeLessThan(5);
    expect(evalToPercent(-100_000)).toBeGreaterThanOrEqual(0);
  });

  it("treats a small edge as a small edge", () => {
    // +0.27 must stay visually close to balanced, not half the bar.
    expect(evalToPercent(27)).toBeGreaterThan(50);
    expect(evalToPercent(27)).toBeLessThan(60);
  });
});

describe("formatEval", () => {
  it("formats plain centipawns with a leading +", () => {
    expect(formatEval(27)).toBe("+0.27");
    expect(formatEval(0)).toBe("0.00");
    expect(formatEval(-142)).toBe("−1.42");
  });

  it("formats large scores with one decimal", () => {
    expect(formatEval(350)).toBe("+3.50");
    expect(formatEval(-1234)).toBe("−12.3");
  });

  it("shows the mate distance when known, from White's point of view", () => {
    expect(formatEval(99_000, true, 3)).toBe("M3");
    expect(formatEval(-99_000, true, -2)).toBe("−M2");
    expect(formatEval(100_000, true, 1)).toBe("M1");
  });

  it("falls back to #/−# when the distance is unknown", () => {
    expect(formatEval(100_000)).toBe("#");
    expect(formatEval(-100_000)).toBe("−#");
    expect(formatEval(95_000)).toBe("#");
  });

  it("keeps large non-mate scores as pawns instead of a mate sign", () => {
    expect(formatEval(12_000)).toBe("+120.0");
    expect(formatEval(-12_000)).toBe("−120.0");
    expect(formatEvalBadge(12_000)).toBe(formatEval(12_000));
  });

  it("treats mate 0 (mate delivered) as a finished game", () => {
    expect(formatEval(100_000, true, 0)).toBe("#");
    expect(formatEval(-100_000, true, 0)).toBe("−#");
  });
});

describe("mateToWhitePov", () => {
  it("keeps the sign when White is to move", () => {
    expect(mateToWhitePov(3, "w")).toBe(3);
    expect(mateToWhitePov(-2, "w")).toBe(-2);
  });

  it("flips the sign when Black is to move", () => {
    // Engine reports "mate in 2" for the side to move (Black): Black mates.
    expect(mateToWhitePov(2, "b")).toBe(-2);
    expect(mateToWhitePov(-4, "b")).toBe(4);
  });

  it("passes through undefined", () => {
    expect(mateToWhitePov(undefined, "w")).toBeUndefined();
    expect(mateToWhitePov(undefined, "b")).toBeUndefined();
  });
});

describe("formatEvalBadge", () => {
  it("matches formatEval semantics for pawns", () => {
    expect(formatEvalBadge(27)).toBe("+0.27");
    expect(formatEvalBadge(-142)).toBe("−1.42");
  });

  it("formats white-POV mate distances", () => {
    expect(formatEvalBadge(99_000, 3)).toBe("M3");
    expect(formatEvalBadge(-99_000, -2)).toBe("−M2");
    expect(formatEvalBadge(100_000, 0)).toBe("#");
    expect(formatEvalBadge(-100_000, 0)).toBe("−#");
  });

  it("agrees with formatEval for the same inputs", () => {
    for (const [cp, mate] of [
      [27, undefined],
      [-350, undefined],
      [100_000, undefined],
      [-100_000, undefined],
      [99_000, 4],
      [-97_000, -3],
    ] as const) {
      expect(formatEvalBadge(cp, mate)).toBe(formatEval(cp, true, mate));
    }
  });
});
