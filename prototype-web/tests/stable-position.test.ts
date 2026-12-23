import { describe, expect, it } from "vitest";
import { moveFromFen, START_FEN } from "../lib/chess";
import {
  FAILURE_GRACE_FRAMES,
  INITIAL_STABILIZER,
  observePosition,
  type ObservePositionInput,
  type StabilizerState,
} from "../lib/vision/stabilizer";

const AFTER_E4 = moveFromFen(START_FEN, "e2", "e4").fen as string;
const AFTER_E4_E5 = moveFromFen(AFTER_E4, "e7", "e5").fen as string;
const AFTER_E4_E5_NF3 = moveFromFen(AFTER_E4_E5, "g1", "f3").fen as string;
// 1.e4 Nf6 2.e5 d5: White has a legal exd6 en-passant capture, so chess.js
// prints d6 in the canonical FEN.
const AFTER_EN_PASSANT = (() => {
  let fen = START_FEN;
  for (const [from, to] of [
    ["e2", "e4"],
    ["g8", "f6"],
    ["e4", "e5"],
    ["d7", "d5"],
  ] as const) {
    fen = moveFromFen(fen, from, to).fen as string;
  }
  return fen;
})();
// A legal position with the white e-pawn missing: what an arrow covering a
// piece can make the recognizer believe for a few frames.
const MISSING_E_PAWN = "rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1";
const PLACEMENT_E4 = AFTER_E4.split(" ")[0];

function observe(
  state: StabilizerState,
  currentFen: string,
  fen: string | null,
  options: {
    history?: string[];
    index?: number;
    previous?: { history: string[]; index: number } | null;
    lowConfidence?: string[];
    ok?: boolean;
  } = {}
) {
  const history = options.history ?? [currentFen];
  const input: ObservePositionInput = {
    currentFen,
    history: history.map((entry) => ({ fen: entry })),
    historyIndex: options.index ?? history.length - 1,
    previous: options.previous
      ? {
          history: options.previous.history.map((entry) => ({ fen: entry })),
          index: options.previous.index,
        }
      : null,
    observation: {
      ok: options.ok ?? true,
      fen,
      lowConfidence: options.lowConfidence,
    },
  };
  return observePosition(state, input);
}

describe("position stabilizer (Live / Direct recognition)", () => {
  it("returns the canonical FEN when recognition repeats the current placement", () => {
    // The recognizer says White to move without castling or en passant; the
    // analyser knows the real position.
    const recognized = `${PLACEMENT_E4} w - - 0 1`;
    const { decision, state } = observe(INITIAL_STABILIZER, AFTER_E4, recognized, {
      history: [START_FEN, AFTER_E4],
    });
    expect(decision.kind).toBe("same");
    if (decision.kind !== "same") return;
    expect(decision.fen).toBe(AFTER_E4);
    expect(decision.placement).toBe(PLACEMENT_E4);
    expect(state.candidate).toBeNull();
    expect(state.failures).toBe(0);
  });

  it("ignores a one-frame reset flicker and keeps the current position", () => {
    const first = observe(INITIAL_STABILIZER, START_FEN, MISSING_E_PAWN);
    expect(first.decision.kind).toBe("pending");
    if (first.decision.kind !== "pending") return;
    expect(first.decision.fen).toBe(START_FEN);

    const second = observe(first.state, START_FEN, START_FEN);
    expect(second.decision.kind).toBe("same");
    if (second.decision.kind !== "same") return;
    expect(second.decision.fen).toBe(START_FEN);
    expect(second.state.candidate).toBeNull();
  });

  it("keeps the analyser's en-passant field when recognition omits it", () => {
    const recognized = `${AFTER_EN_PASSANT.split(" ")[0]} w KQkq - 0 4`;
    const { decision } = observe(INITIAL_STABILIZER, AFTER_EN_PASSANT, recognized);
    expect(decision.kind).toBe("same");
    if (decision.kind !== "same") return;
    expect(decision.fen).toBe(AFTER_EN_PASSANT);
    expect(decision.fen).toContain(" d6 ");
  });

  it("confirms a clean real move immediately with the canonical turn", () => {
    // The frame was recognized before the capture's turn was synced: it says
    // White to move, like most real frames. A confident legal move is applied
    // at once so the PiP stays in step with fast games.
    const recognized = `${PLACEMENT_E4} w - - 0 1`;
    const result = observe(INITIAL_STABILIZER, START_FEN, recognized);
    expect(result.decision.kind).toBe("move");
    if (result.decision.kind !== "move") return;
    expect(result.decision.move.san).toBe("e4");
    expect(result.decision.fen).toBe(AFTER_E4);
    expect(result.decision.fen).toContain(" b KQkq ");
    expect(result.state.referenceFen).toBe(AFTER_E4);
  });

  it("requires one more frame when a piece reading is uncertain", () => {
    const recognized = `${PLACEMENT_E4} w - - 0 1`;
    const first = observe(INITIAL_STABILIZER, START_FEN, recognized, {
      lowConfidence: ["e2"],
    });
    expect(first.decision.kind).toBe("pending");

    const second = observe(first.state, START_FEN, recognized, {
      lowConfidence: ["e2"],
    });
    expect(second.decision.kind).toBe("move");
  });

  it("rolls back to a previous history entry instead of resetting", () => {
    // A drag or overlay was accepted as e2-e4, then the pawn returns to e2.
    const history = [START_FEN, AFTER_E4];
    const first = observe(INITIAL_STABILIZER, AFTER_E4, START_FEN, {
      history,
      index: 1,
    });
    expect(first.decision.kind).toBe("pending");
    if (first.decision.kind !== "pending") return;
    expect(first.decision.candidate).toBe("rollback");

    const second = observe(first.state, AFTER_E4, START_FEN, {
      history,
      index: 1,
    });
    expect(second.decision.kind).toBe("rollback");
    if (second.decision.kind !== "rollback") return;
    expect(second.decision.source).toBe("current");
    expect(second.decision.index).toBe(0);
    expect(second.decision.fen).toBe(START_FEN);
  });

  it("rolls back to the session replaced by a reset", () => {
    // A misread reset wiped [start, e4, e5] down to the start position; when
    // the real board returns, the previous session must be restored.
    const previous = { history: [START_FEN, AFTER_E4, AFTER_E4_E5], index: 2 };
    const first = observe(INITIAL_STABILIZER, START_FEN, AFTER_E4_E5, {
      history: [START_FEN],
      index: 0,
      previous,
    });
    expect(first.decision.kind).toBe("pending");
    if (first.decision.kind !== "pending") return;
    expect(first.decision.candidate).toBe("rollback");

    const second = observe(first.state, START_FEN, AFTER_E4_E5, {
      history: [START_FEN],
      index: 0,
      previous,
    });
    expect(second.decision.kind).toBe("rollback");
    if (second.decision.kind !== "rollback") return;
    expect(second.decision.source).toBe("previous");
    expect(second.decision.index).toBe(2);
    expect(second.decision.fen).toBe(AFTER_E4_E5);
  });

  it("resumes the replaced session when the real game moves on", () => {
    // The misread reset to the start was accepted, then Black answered e4
    // with e5. The real session was [start, e4]; resume it with e5.
    const previous = { history: [START_FEN, AFTER_E4], index: 1 };
    const first = observe(INITIAL_STABILIZER, START_FEN, AFTER_E4_E5, {
      history: [START_FEN],
      index: 0,
      previous,
    });
    expect(first.decision.kind).toBe("pending");
    if (first.decision.kind !== "pending") return;
    expect(first.decision.candidate).toBe("resume");

    const second = observe(first.state, START_FEN, AFTER_E4_E5, {
      history: [START_FEN],
      index: 0,
      previous,
    });
    expect(second.decision.kind).toBe("resume");
    if (second.decision.kind !== "resume") return;
    expect(second.decision.move.san).toBe("e5");
    expect(second.decision.index).toBe(1);
    expect(second.decision.fen).toBe(AFTER_E4_E5);
  });

  it("normalizes a reset to the starting position to White to move", () => {
    // The previous game was Black to move; the new game still starts White.
    const recognized = `${START_FEN.split(" ")[0]} b KQkq - 0 1`;
    const first = observe(INITIAL_STABILIZER, AFTER_E4_E5_NF3, recognized);
    const second = observe(first.state, AFTER_E4_E5_NF3, recognized);
    const third = observe(second.state, AFTER_E4_E5_NF3, recognized);
    expect(third.decision.kind).toBe("reset");
    if (third.decision.kind !== "reset") return;
    expect(third.decision.fen).toBe(START_FEN);
    expect(third.decision.fen).toContain(" w KQkq ");
  });

  it("tolerates the failure grace and reports searching afterwards", () => {
    const first = observe(INITIAL_STABILIZER, START_FEN, null, { ok: false });
    expect(first.decision.kind).toBe("unavailable");
    if (first.decision.kind !== "unavailable") return;
    expect(first.decision.searching).toBe(false);
    expect(first.state.failures).toBe(1);

    let state = first.state;
    for (let index = 1; index < FAILURE_GRACE_FRAMES; index += 1) {
      const next = observe(state, START_FEN, null, { ok: false });
      expect(next.decision.kind).toBe("unavailable");
      if (next.decision.kind !== "unavailable") return;
      expect(next.decision.searching).toBe(index === FAILURE_GRACE_FRAMES - 1);
      state = next.state;
    }

    const recovered = observe(state, START_FEN, START_FEN);
    expect(recovered.decision.kind).toBe("same");
    expect(recovered.state.failures).toBe(0);
  });
});
