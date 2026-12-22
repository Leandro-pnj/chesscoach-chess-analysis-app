// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import DirectCard from "../components/DirectCard";
import { moveFromFen, START_FEN, type Analysis } from "../lib/chess";
import { classificationFor } from "../lib/engine/classify";
import { buildDirectCard } from "../lib/direct/card";

afterEach(cleanup);

const AFTER_E4 = moveFromFen(START_FEN, "e2", "e4").fen as string;

function analysis(): Analysis {
  return {
    fen: AFTER_E4,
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

describe("DirectCard", () => {
  it("renders the best move, its piece and the classification badge", () => {
    const model = buildDirectCard({
      active: true,
      phase: "live",
      fen: AFTER_E4,
      analysis: analysis(),
    });
    const { container } = render(<DirectCard model={model} />);

    expect(screen.getByRole("img", { name: "Meilleur coup : E7→E5, Brillant" })).toBeTruthy();
    expect(screen.getByText("Meilleur coup")).toBeTruthy();
    expect(screen.getByText("E7→E5")).toBeTruthy();
    expect(screen.getByTitle("Brillant")).toBeTruthy();
    const image = container.querySelector("img");
    expect(image?.getAttribute("src") ?? "").toMatch(/\/pieces\/bP\.svg$/);
  });

  it("keeps the card open and shows « Recherche de l'échiquier… »", () => {
    const model = buildDirectCard({
      active: true,
      phase: "searching",
      fen: null,
      analysis: null,
    });
    render(<DirectCard model={model} />);

    expect(screen.getByRole("status").textContent).toContain("Recherche de l'échiquier…");
  });
});
