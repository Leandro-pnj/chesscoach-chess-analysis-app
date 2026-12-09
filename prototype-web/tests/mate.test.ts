import { describe, expect, it } from "vitest";
import { START_FEN, terminalPosition } from "../lib/chess";
import {
  compareAdaptedMate,
  formatAdverseMateLabel,
  formatMateDistance,
  formatMateLabel,
  readMate,
  readMateForUser,
} from "../lib/engine/mate";

describe("mate score helpers", () => {
  it("reads positive and negative Stockfish mate scores", () => {
    expect(readMate(1)).toEqual({ in: 1, forSideToMove: true });
    expect(readMate(3)).toEqual({ in: 3, forSideToMove: true });
    expect(readMate(-2)).toEqual({ in: 2, forSideToMove: false });
  });

  it("attributes a mate to the user even when the opponent is to move", () => {
    // Black to move and mated in 2: the forced mate belongs to White, the user.
    expect(readMateForUser(-2, "b", "w")).toEqual({ in: 2, forUser: true });
    // Black to move and mating: this one is adverse for a White user.
    expect(readMateForUser(2, "b", "w")).toEqual({ in: 2, forUser: false });
    // White to move and mating: the user's forced mate.
    expect(readMateForUser(2, "w", "w")).toEqual({ in: 2, forUser: true });
    // White to move and mated: adverse.
    expect(readMateForUser(-2, "w", "w")).toEqual({ in: 2, forUser: false });
  });

  it("keeps the same logic when the user plays Black", () => {
    expect(readMateForUser(2, "w", "b")).toEqual({ in: 2, forUser: false });
    expect(readMateForUser(-2, "w", "b")).toEqual({ in: 2, forUser: true });
    expect(readMateForUser(2, "b", "b")).toEqual({ in: 2, forUser: true });
    expect(readMateForUser(-2, "b", "b")).toEqual({ in: 2, forUser: false });
  });

  it("never invents a mate from a missing or zero score", () => {
    expect(readMate(undefined)).toBeNull();
    expect(readMate(0)).toBeNull();
    expect(readMate(Number.NaN)).toBeNull();
  });

  it("uses the exact requested label and handles mate in one", () => {
    expect(formatMateLabel(1)).toBe("Mat en 1 détecté");
    expect(formatMateLabel(4)).toBe("Mat en 4 détecté");
    expect(formatMateDistance(1)).toBe("1 coup");
    expect(formatMateDistance(4)).toBe("4 coups");
    expect(formatAdverseMateLabel(2)).toBe("Mat adverse en 2");
  });

  it("compares the adapted move with the optimal mate for the user", () => {
    expect(compareAdaptedMate(3, 3, "w", "w")).toEqual({ kind: "keeps", in: 3 });
    expect(compareAdaptedMate(3, 5, "w", "w")).toEqual({ kind: "delays", in: 5 });
    expect(compareAdaptedMate(3, undefined, "w", "w")).toEqual({ kind: "loses" });
    expect(compareAdaptedMate(3, 0, "w", "w")).toEqual({ kind: "loses" });
    expect(compareAdaptedMate(3, -2, "w", "w")).toEqual({ kind: "reversed", in: 2 });
  });

  it("compares the adapted move when the opponent is to move", () => {
    // Black to move, White (the user) mates in 3; the adapted move mates in 5.
    expect(compareAdaptedMate(-3, -5, "b", "w")).toEqual({ kind: "delays", in: 5 });
    // The adapted move lets Black mate in 2 instead.
    expect(compareAdaptedMate(-3, 2, "b", "w")).toEqual({ kind: "reversed", in: 2 });
    // The best line is a mate for Black: there is no user mate to preserve.
    expect(compareAdaptedMate(3, 3, "b", "w")).toBeNull();
    // Same behaviour when the user plays Black and White is to move.
    expect(compareAdaptedMate(-3, -5, "w", "b")).toEqual({ kind: "delays", in: 5 });
  });

  it("does not compare when the user has no forced mate", () => {
    expect(compareAdaptedMate(undefined, 3, "w", "w")).toBeNull();
    expect(compareAdaptedMate(-2, -1, "w", "w")).toBeNull();
  });

  it("detects checkmate and drawn terminal positions", () => {
    expect(terminalPosition("4R1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1")).toBe("checkmate");
    expect(terminalPosition("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toBe("draw");
    expect(terminalPosition(START_FEN)).toBeNull();
  });
});
