import { describe, expect, it } from "vitest";
import { FEN_EXAMPLE, validateFen } from "../lib/chess";

describe("FEN editor example", () => {
  it("is a legal, playable position that can be applied as-is", () => {
    const validation = validateFen(FEN_EXAMPLE);
    expect(validation.ok).toBe(true);
    expect(validation.fen).toBe(FEN_EXAMPLE);
  });

  it("pads missing trailing fields with their standard defaults", () => {
    const board = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
    const short = validateFen(`${board} w`);
    expect(short.ok).toBe(true);
    expect(short.fen).toBe(`${board} w - - 0 1`);
    const withCastling = validateFen(FEN_EXAMPLE.split(" ").slice(0, 3).join(" "));
    expect(withCastling.ok).toBe(true);
    expect(withCastling.fen).toBe(FEN_EXAMPLE);
  });
});
