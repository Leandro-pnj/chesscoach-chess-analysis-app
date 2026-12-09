import { describe, expect, it } from "vitest";
import { isRecommendedMove, isSameMove, positionKey, squareAtPoint } from "../lib/chess";

const SIZE = 800;
const center = (col: number, row: number) => ({
  x: (col + 0.5) * (SIZE / 8),
  y: (row + 0.5) * (SIZE / 8),
});

describe("squareAtPoint (drag & drop geometry)", () => {
  it("maps the corners of a White-oriented board", () => {
    expect(squareAtPoint(4, 4, SIZE, SIZE, "w")).toBe("a8");
    expect(squareAtPoint(SIZE - 4, SIZE - 4, SIZE, SIZE, "w")).toBe("h1");
  });

  it("maps an interior square in White orientation", () => {
    // e2 is the 5th file, 7th rank from the top.
    const point = center(4, 6);
    expect(squareAtPoint(point.x, point.y, SIZE, SIZE, "w")).toBe("e2");
  });

  it("maps the same point correctly when the board is flipped", () => {
    // With Black at the bottom, e2 sits on the 4th file, 2nd row from the top.
    const point = center(3, 1);
    expect(squareAtPoint(point.x, point.y, SIZE, SIZE, "b")).toBe("e2");
    expect(squareAtPoint(4, 4, SIZE, SIZE, "b")).toBe("h1");
  });

  it("returns null outside the board or for an empty board", () => {
    expect(squareAtPoint(-1, 10, SIZE, SIZE, "w")).toBeNull();
    expect(squareAtPoint(SIZE, 10, SIZE, SIZE, "w")).toBeNull();
    expect(squareAtPoint(10, SIZE + 1, SIZE, SIZE, "w")).toBeNull();
    expect(squareAtPoint(10, 10, 0, SIZE, "w")).toBeNull();
  });
});

describe("isSameMove (violet arrow)", () => {
  it("returns true when both moves share the same origin and destination", () => {
    expect(isSameMove({ from: "e2", to: "e4" }, { from: "e2", to: "e4" })).toBe(true);
  });

  it("returns false when the moves differ", () => {
    expect(isSameMove({ from: "e2", to: "e4" }, { from: "d2", to: "d4" })).toBe(false);
    // Same destination but different origin.
    expect(isSameMove({ from: "e2", to: "e4" }, { from: "d2", to: "e4" })).toBe(false);
    // Same origin but different destination.
    expect(isSameMove({ from: "e2", to: "e4" }, { from: "e2", to: "e3" })).toBe(false);
  });

  it("returns false when a move is missing", () => {
    expect(isSameMove(null, { from: "e2", to: "e4" })).toBe(false);
    expect(isSameMove({ from: "e2", to: "e4" }, undefined)).toBe(false);
    expect(isSameMove({ from: "e2", to: "e4" }, {})).toBe(false);
    expect(isSameMove({ from: "e2" }, { from: "e2", to: "e4" })).toBe(false);
  });
});

describe("played-move feedback helpers", () => {
  const analysis = {
    best: { uci: "e2e4" },
    adapted: { uci: "d2d4" },
  };

  it("accepts the best move and the adapted move", () => {
    expect(isRecommendedMove("e2e4", analysis)).toBe(true);
    expect(isRecommendedMove("d2d4", analysis)).toBe(true);
  });

  it("rejects any other move", () => {
    expect(isRecommendedMove("g1f3", analysis)).toBe(false);
  });

  it("does not claim a recommendation without analysis", () => {
    expect(isRecommendedMove("e2e4", null)).toBe(false);
    expect(isRecommendedMove("e2e4", undefined)).toBe(false);
  });

  it("matches positions while ignoring the move clocks", () => {
    expect(positionKey("8/8/8/8/8/8/1q6/K6k w - - 0 1")).toBe(
      positionKey("8/8/8/8/8/8/1q6/K6k w - - 12 47")
    );
    expect(positionKey("8/8/8/8/8/8/1q6/K6k w - - 0 1")).not.toBe(
      positionKey("8/8/8/8/8/8/1q6/K6k b - - 0 1")
    );
  });
});
