import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { START_FEN, moveTransition, undoTransition } from "../lib/chess";

function after(fen: string, san: string): string {
  const game = new Chess(fen);
  game.move(san);
  return game.fen();
}

describe("moveTransition (board slide animation)", () => {
  it("describes a normal pawn move", () => {
    const next = after(START_FEN, "e4");
    const transition = moveTransition(START_FEN, next, { from: "e2", to: "e4" });
    expect(transition).toEqual({
      pieces: [{ from: "e2", to: "e4", color: "w", type: "p" }],
      distance: 2,
    });
  });

  it("handles a Black move and a capture", () => {
    let fen = after(START_FEN, "e4");
    const afterBlack = after(fen, "e5");
    expect(moveTransition(fen, afterBlack, { from: "e7", to: "e5" })).toMatchObject({
      pieces: [{ from: "e7", to: "e5", color: "b", type: "p" }],
    });

    fen = after(afterBlack, "Nf3");
    fen = after(fen, "Nc6");
    const afterCapture = after(fen, "Nxe5");
    expect(moveTransition(fen, afterCapture, { from: "f3", to: "e5" })).toMatchObject({
      pieces: [{ from: "f3", to: "e5", color: "w", type: "n" }],
    });
  });

  it("adds the rook when castling kingside", () => {
    let fen = START_FEN;
    for (const san of ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]) fen = after(fen, san);
    const next = after(fen, "O-O");
    expect(moveTransition(fen, next, { from: "e1", to: "g1" })).toEqual({
      pieces: [
        { from: "e1", to: "g1", color: "w", type: "k" },
        { from: "h1", to: "f1", color: "w", type: "r" },
      ],
      distance: 2,
    });
  });

  it("adds the rook when castling queenside", () => {
    const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    const next = after(fen, "O-O-O");
    expect(moveTransition(fen, next, { from: "e1", to: "c1" })).toEqual({
      pieces: [
        { from: "e1", to: "c1", color: "w", type: "k" },
        { from: "a1", to: "d1", color: "w", type: "r" },
      ],
      distance: 3,
    });
  });

  it("uses the promoted piece on the destination square", () => {
    const fen = "8/P7/8/8/8/8/8/K6k w - - 0 1";
    const queen = after(fen, "a8=Q");
    expect(moveTransition(fen, queen, { from: "a7", to: "a8" })).toMatchObject({
      pieces: [{ from: "a7", to: "a8", color: "w", type: "q" }],
    });

    const knight = after(fen, "a8=N");
    expect(moveTransition(fen, knight, { from: "a7", to: "a8" })).toMatchObject({
      pieces: [{ from: "a7", to: "a8", color: "w", type: "n" }],
    });
  });

  it("handles en passant as a single pawn slide", () => {
    const fen = "8/8/8/3pP3/8/8/8/K6k w - d6 0 1";
    const next = after(fen, "exd6");
    expect(moveTransition(fen, next, { from: "e5", to: "d6" })).toEqual({
      pieces: [{ from: "e5", to: "d6", color: "w", type: "p" }],
      distance: 1,
    });
  });

  it("refuses to animate resets, stale metadata and history jumps", () => {
    const afterE4 = after(START_FEN, "e4");
    const afterE5 = after(afterE4, "e5");

    expect(moveTransition(START_FEN, START_FEN, { from: "e2", to: "e4" })).toBeNull();
    expect(moveTransition(START_FEN, afterE4, null)).toBeNull();
    expect(moveTransition(START_FEN, afterE4, { from: "e2" })).toBeNull();
    // The move belongs to the previous position, not this transition.
    expect(moveTransition(afterE4, afterE5, { from: "e2", to: "e4" })).toBeNull();
    // A multi-move history jump cannot be described by one lastMove.
    expect(moveTransition(START_FEN, afterE5, { from: "e7", to: "e5" })).toBeNull();
    // A FEN edit that changes more than the move is not animated.
    expect(moveTransition(START_FEN, afterE4.replace("0 1", "0 2"), { from: "e2", to: "e4" })).toBeNull();
  });
});

describe("undoTransition (history rewind)", () => {
  it("slides a piece back to its previous square", () => {
    const afterE4 = after(START_FEN, "e4");
    expect(undoTransition(afterE4, START_FEN, { from: "e4", to: "e2" })).toEqual({
      pieces: [{ from: "e4", to: "e2", color: "w", type: "p" }],
      distance: 2,
    });
  });

  it("recovers the undone move when metadata belongs to the older position", () => {
    const afterE4 = after(START_FEN, "e4");
    // History navigation passes history[index].from/to of the displayed position.
    expect(undoTransition(afterE4, START_FEN, { from: "e2", to: "e4" })).toMatchObject({
      pieces: [{ from: "e4", to: "e2", color: "w", type: "p" }],
    });
    expect(undoTransition(afterE4, START_FEN, null)).toMatchObject({
      pieces: [{ from: "e4", to: "e2", color: "w", type: "p" }],
    });
  });

  it("rewinds a capture and castling with every moved piece", () => {
    let fen = after(START_FEN, "e4");
    fen = after(fen, "d5");
    const captured = after(fen, "exd5");
    expect(undoTransition(captured, fen, { from: "d5", to: "e4" })).toEqual({
      pieces: [{ from: "d5", to: "e4", color: "w", type: "p" }],
      distance: 1,
    });

    let castle = START_FEN;
    for (const san of ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]) castle = after(castle, san);
    const castled = after(castle, "O-O");
    expect(undoTransition(castled, castle, null)).toEqual({
      pieces: [
        { from: "g1", to: "e1", color: "w", type: "k" },
        { from: "f1", to: "h1", color: "w", type: "r" },
      ],
      distance: 2,
    });
  });

  it("snaps a promotion and ignores multi-ply jumps", () => {
    const beforePromotion = "8/P7/8/8/8/8/8/K6k w - - 0 1";
    const promoted = after(beforePromotion, "a8=Q");
    expect(undoTransition(promoted, beforePromotion, null)).toBeNull();
    let two = after(START_FEN, "e4");
    two = after(two, "e5");
    expect(undoTransition(two, START_FEN, null)).toBeNull();
    expect(undoTransition(START_FEN, START_FEN, null)).toBeNull();
  });
});
