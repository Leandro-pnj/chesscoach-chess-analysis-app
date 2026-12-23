import { describe, expect, it } from "vitest";
import { moveFromFen, START_FEN, type Analysis } from "../lib/chess";
import { classificationFor } from "../lib/engine/classify";
import {
  ANALYZING_TITLE,
  BEST_MOVE_LABEL,
  SEARCHING_TITLE,
  buildDirectCard,
  directCardKey,
} from "../lib/direct/card";

const AFTER_E4 = moveFromFen(START_FEN, "e2", "e4").fen as string;
// 1.e4 Nf6 2.e5 d5: a real en-passant square (d6) is present in the FEN.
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

function analysisFor(fen: string): Analysis {
  return {
    fen,
    turn: "b",
    best: {
      san: "e5",
      from: "e7",
      to: "e5",
      uci: "e7e5",
      evalCp: 25,
      rank: 1,
      pv: ["e7e5"],
      piece: "p",
      classification: classificationFor("brilliant", 0.01, "Sacrifice efficace."),
    },
    adapted: {
      san: "a6",
      from: "a7",
      to: "a6",
      uci: "a7a6",
      evalCp: -120,
      rank: 2,
      pv: ["a7a6"],
      piece: "p",
      classification: classificationFor("blunder", 0.35, "Coup adapté différent."),
    },
    top: [],
    alternatives: [],
    evalCp: 25,
    depth: 12,
    bestDepth: 18,
    adaptedDepth: 10,
    nodes: "1,2 k",
    nodesValue: 1200,
    timeMs: 250,
    explanation: "Analyse de test.",
    userElo: 1600,
    engineLabel: "Stockfish",
    calibrated: false,
    multipv: 5,
    plan: {
      requestedElo: 1600,
      mode: "uci",
      uciElo: 1600,
      skill: 20,
      multipv: 5,
      message: "1600 demandé → UCI_Elo 1600",
      outsideRange: false,
    },
    uciRange: { min: 1320, max: 3190 },
    engineName: "Stockfish",
    adaptedFromLimited: true,
    updatedAt: 0,
  };
}

describe("Direct PiP card", () => {
  it("shows « Recherche de l'échiquier… » while no board is detected", () => {
    const searching = buildDirectCard({
      active: true,
      phase: "searching",
      fen: null,
      analysis: null,
    });
    expect(searching).toEqual({ kind: "searching", title: SEARCHING_TITLE });
    expect(searching.kind === "searching" && searching.title).toBe("Recherche de l'échiquier…");

    const preparing = buildDirectCard({
      active: true,
      phase: "preparing",
      fen: null,
      analysis: null,
    });
    expect(preparing.kind).toBe("searching");
    expect(preparing.kind === "searching" && preparing.hint).toBeTruthy();

    const stopped = buildDirectCard({
      active: false,
      phase: "idle",
      fen: null,
      analysis: null,
    });
    expect(stopped.kind).toBe("searching");
  });

  it("shows « Analyse de la position… » until the analysis matches the recognized board", () => {
    const waiting = buildDirectCard({
      active: true,
      phase: "live",
      fen: AFTER_E4,
      analysis: null,
    });
    expect(waiting).toEqual({ kind: "analyzing", title: ANALYZING_TITLE });

    const stale = buildDirectCard({
      active: true,
      phase: "live",
      fen: AFTER_E4,
      analysis: analysisFor(START_FEN),
    });
    expect(stale).toEqual({ kind: "analyzing", title: ANALYZING_TITLE });
  });

  it("matches the analysis by placement even when recognition got the turn or en passant wrong", () => {
    const analysis = analysisFor(AFTER_E4);
    // The frame was recognized before the capture's turn was synced: it says
    // White to move although the analysed position is Black to move.
    const recognized = `${AFTER_E4.split(" ")[0]} w KQkq - 0 1`;
    const card = buildDirectCard({
      active: true,
      phase: "live",
      fen: recognized,
      analysis,
    });
    expect(card.kind).toBe("ready");
    if (card.kind !== "ready") return;
    expect(card.text).toBe("E7→E5");
    expect(card.fen).toBe(AFTER_E4);

    // Recognition never knows the en-passant square; it must not hide the
    // best move for the very same piece placement.
    const epAnalysis = analysisFor(AFTER_EN_PASSANT);
    const epRecognized = `${AFTER_EN_PASSANT.split(" ")[0]} w KQkq - 0 3`;
    const epCard = buildDirectCard({
      active: true,
      phase: "live",
      fen: epRecognized,
      analysis: epAnalysis,
    });
    expect(epCard.kind).toBe("ready");
    if (epCard.kind !== "ready") return;
    expect(epCard.fen).toBe(AFTER_EN_PASSANT);
    expect(epCard.fen).toContain(" d6 ");
  });

  it("shows the absolute best move and its own classification, never the adapted move", () => {
    const analysis = analysisFor(AFTER_E4);
    const card = buildDirectCard({
      active: true,
      phase: "live",
      fen: AFTER_E4,
      analysis,
    });
    expect(card.kind).toBe("ready");
    if (card.kind !== "ready") return;
    expect(card.title).toBe(BEST_MOVE_LABEL);
    expect(card.from).toBe("e7");
    expect(card.to).toBe("e5");
    expect(card.text).toBe("E7→E5");
    expect(card.piece).toEqual({ color: "b", type: "p", src: "/pieces/bP.svg" });
    // The badge is analysis.best.classification, never analysis.adapted.
    expect(card.classification).toBe(analysis.best.classification);
    expect(card.classification.key).toBe("brilliant");
    expect(card.classification.key).not.toBe(analysis.adapted.classification?.key);
    expect(card.fen).toBe(AFTER_E4);

    const other = buildDirectCard({
      active: true,
      phase: "live",
      fen: AFTER_E4,
      analysis: {
        ...analysis,
        best: { ...analysis.best, to: "c5", uci: "e7c5", classification: classificationFor("best", 0) },
      },
    });
    expect(directCardKey(card)).not.toBe(directCardKey(other));
    const waiting = buildDirectCard({
      active: true,
      phase: "searching",
      fen: null,
      analysis: null,
    });
    expect(directCardKey(card)).not.toBe(directCardKey(waiting));
  });
});
