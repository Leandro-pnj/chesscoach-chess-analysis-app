import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { capturedMaterialValue, START_FEN } from "../lib/chess";
import {
  createRandomTrainingHistory,
  historyFromPgn,
  moveBetween,
  samePlacement,
  samePosition,
} from "../lib/game";

const PGN = `[Event "Test local"]
[Site "ChessCoach"]
[Date "2026.01.01"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]
[WhiteElo "1820"]
[BlackElo "1770"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`;

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const AFTER_E4_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
const AFTER_E4_E5_NF3 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2";

describe("PGN replay", () => {
  it("validates every move with chess.js and keeps the real headers", () => {
    const result = historyFromPgn(PGN);
    expect(result.ok).toBe(true);
    expect(result.history).toHaveLength(7);
    expect(result.history![0].fen).toBe(START_FEN);
    expect(result.history![6].fen).toContain(" w KQkq - 0 4");
    expect(result.info).toMatchObject({
      white: "Alice",
      black: "Bob",
      whiteElo: 1820,
      blackElo: 1770,
      result: "1-0",
      event: "Test local",
      imported: true,
    });
    expect(result.history![1]).toMatchObject({ san: "e4", from: "e2", to: "e4", uci: "e2e4", color: "w" });
  });

  it("rejects an empty or illegal PGN instead of inventing moves", () => {
    expect(historyFromPgn("").ok).toBe(false);
    const illegal = historyFromPgn("1. e4 e5 2. Qh5 Qxh5");
    expect(illegal.ok).toBe(false);
  });
});

describe("moveBetween (Live screen tracking)", () => {
  it("finds the single legal move between two positions", () => {
    const move = moveBetween(START_FEN, AFTER_E4);
    expect(move).toMatchObject({ san: "e4", from: "e2", to: "e4", uci: "e2e4", color: "w" });
    expect(move?.fen).toBe(AFTER_E4);
  });

  it("finds the move even when recognition got the turn wrong", () => {
    // Live recognition defaults to White to move. A White move creates a
    // Black-to-move position, so the target FEN often says "w" instead of "b".
    const wrongTurn = AFTER_E4.replace(" b ", " w ");
    const whiteMove = moveBetween(START_FEN, wrongTurn);
    expect(whiteMove).toMatchObject({ san: "e4", from: "e2", to: "e4", uci: "e2e4", color: "w" });
    expect(whiteMove?.fen).toBe(AFTER_E4);

    // Same for a Black move: after 1.e4 the target after 1...e5 is White to
    // move, but recognition may leave it as "b".
    const blackWrongTurn = AFTER_E4_E5.replace(" w ", " b ");
    const blackMove = moveBetween(AFTER_E4, blackWrongTurn);
    expect(blackMove).toMatchObject({ san: "e5", from: "e7", to: "e5", uci: "e7e5", color: "b" });
    expect(blackMove?.fen).toBe(AFTER_E4_E5);
  });

  it("returns the real FEN of the move, not the recognized one", () => {
    const move = moveBetween(AFTER_E4_E5, AFTER_E4_E5_NF3.replace(" b ", " w "));
    expect(move?.san).toBe("Nf3");
    expect(move?.fen).toBe(AFTER_E4_E5_NF3);
  });

  it("returns null when no legal move matches", () => {
    expect(moveBetween(START_FEN, START_FEN)).toBeNull();
    expect(moveBetween(START_FEN, "8/8/8/8/8/8/8/8 w - - 0 1")).toBeNull();
    expect(moveBetween("not a fen", AFTER_E4)).toBeNull();
  });

  it("compares positions without move counters", () => {
    expect(samePosition(START_FEN, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 99 42")).toBe(true);
    expect(samePosition(START_FEN, AFTER_E4)).toBe(false);
  });

  it("compares placements without the turn or move counters", () => {
    expect(samePlacement(START_FEN, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 99 42")).toBe(true);
    expect(samePlacement(START_FEN, AFTER_E4)).toBe(false);
  });
});

describe("captured material display", () => {
  it("sums classic piece values instead of counting pieces", () => {
    expect(capturedMaterialValue([])).toBe(0);
    expect(capturedMaterialValue(["p", "p"])).toBe(2);
    expect(capturedMaterialValue(["n", "b"])).toBe(6);
    expect(capturedMaterialValue(["q", "r", "p"])).toBe(15);
    // The king is never counted as material.
    expect(capturedMaterialValue(["k"])).toBe(0);
  });
});

describe("training positions", () => {
  it("generates a real legal random line with chess.js", () => {
    const history = createRandomTrainingHistory(12);
    expect(history.length).toBeGreaterThan(1);
    const replay = new Chess();
    for (const entry of history.slice(1)) {
      const move = replay.move(entry.san);
      expect(move).not.toBeNull();
      expect(replay.fen()).toBe(entry.fen);
      expect(entry.uci).toBe(`${move.from}${move.to}${move.promotion ?? ""}`);
    }
  });
});
