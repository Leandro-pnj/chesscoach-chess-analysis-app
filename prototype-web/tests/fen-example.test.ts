import { describe, expect, it } from "vitest";
import { FEN_EXAMPLE, validateFen } from "../lib/chess";

describe("FEN editor example", () => {
  it("is a legal, playable position that can be applied as-is", () => {
    const validation = validateFen(FEN_EXAMPLE);
    expect(validation.ok).toBe(true);
    expect(validation.fen).toBe(FEN_EXAMPLE);
  });
});
