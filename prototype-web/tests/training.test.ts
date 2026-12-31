// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  EMPTY_TRAINING,
  TRAINING_KEY,
  loadTrainingStats,
  saveTrainingStats,
} from "../lib/game";

beforeEach(() => {
  localStorage.clear();
});

describe("training stats persistence", () => {
  it("returns empty stats when nothing is stored", () => {
    expect(loadTrainingStats()).toEqual(EMPTY_TRAINING);
  });

  it("round-trips counters and enriched results", () => {
    saveTrainingStats({
      sessions: 2,
      positions: 3,
      best: 1,
      lastAt: 1_700_000_000_000,
      history: [
        {
          classification: "best",
          label: "Meilleur",
          san: "Nf3",
          at: 1_700_000_000_000,
          fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          bestSan: "Nf3",
          lossCp: 0,
          userElo: 1600,
        },
      ],
    });
    const loaded = loadTrainingStats();
    expect(loaded).toMatchObject({ sessions: 2, positions: 3, best: 1 });
    expect(loaded.history[0]).toMatchObject({
      san: "Nf3",
      bestSan: "Nf3",
      lossCp: 0,
      userElo: 1600,
    });
    expect(loaded.history[0].fen).toContain("rnbqkbnr");
  });

  it("accepts legacy results without optional context", () => {
    localStorage.setItem(
      TRAINING_KEY,
      JSON.stringify({
        sessions: 1,
        positions: 1,
        best: 0,
        lastAt: 1,
        history: [{ classification: "book", label: "Théorique", san: "e4", at: 1 }],
      })
    );
    expect(loadTrainingStats().history[0]).toMatchObject({
      classification: "book",
      label: "Théorique",
      san: "e4",
      at: 1,
    });
  });

  it("drops invalid results and keeps the last 40", () => {
    const history = Array.from({ length: 45 }, (_, index) => ({
      classification: "good",
      label: "Bon",
      san: `m${index}`,
      at: index + 1,
    }));
    history.push({ classification: "good", label: "Bon", san: "", at: 99 });
    localStorage.setItem(TRAINING_KEY, JSON.stringify({ history }));

    const loaded = loadTrainingStats();
    expect(loaded.history).toHaveLength(40);
    expect(loaded.history[0].san).toBe("m5");
    expect(loaded.history[39].san).toBe("m44");
  });

  it("recovers from corrupt JSON", () => {
    localStorage.setItem(TRAINING_KEY, "{oops");
    expect(loadTrainingStats()).toEqual(EMPTY_TRAINING);
  });

  it("sanitizes non-finite counters and timestamps from storage", () => {
    localStorage.setItem(
      TRAINING_KEY,
      '{"sessions":1e999,"positions":"12","best":-4,"lastAt":1e999,"history":[]}'
    );
    expect(loadTrainingStats()).toMatchObject({
      sessions: 0,
      positions: 0,
      best: 0,
      lastAt: null,
    });
    localStorage.setItem(
      TRAINING_KEY,
      JSON.stringify({ sessions: 4.6, positions: 2, best: 1, lastAt: 123, history: [] })
    );
    expect(loadTrainingStats()).toMatchObject({
      sessions: 5,
      positions: 2,
      best: 1,
      lastAt: 123,
    });
  });
});
