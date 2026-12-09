import { describe, expect, it } from "vitest";
import {
  APP_ELO_MAX,
  APP_ELO_MIN,
  LOW_LEVEL_MULTIPV,
  RANDOM_MOVE_ELO,
  clampElo,
  formatElo,
  nodesForElo,
  pickWeightedMove,
  planEngineLevel,
  randomLegalMove,
  temperatureForElo,
} from "../lib/engine/elo";

const RANGE = { min: 1320, max: 3190 };
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("Elo clamping", () => {
  it("clamps every Elo to the app range 100–3600", () => {
    expect(clampElo(0)).toBe(APP_ELO_MIN);
    expect(clampElo(50)).toBe(APP_ELO_MIN);
    expect(clampElo(5000)).toBe(APP_ELO_MAX);
    expect(clampElo(1850.4)).toBe(1850);
    expect(clampElo(Number.NaN)).toBe(1600);
  });
});

describe("Engine level planning", () => {
  it("uses a random legal move below 600 Elo", () => {
    const plan = planEngineLevel(500, RANGE);
    expect(plan.mode).toBe("random");
    expect(plan.message).toContain("coup aléatoire");
    expect(plan.outsideRange).toBe(true);
  });

  it("uses Skill 0, go nodes and MultiPV 8 below the UCI_Elo range", () => {
    const plan = planEngineLevel(800, RANGE);
    expect(plan.mode).toBe("low");
    expect(plan.skill).toBe(0);
    expect(plan.multipv).toBe(LOW_LEVEL_MULTIPV);
    expect(plan.nodes).toBe(nodesForElo(800));
    expect(plan.message).toContain(`go nodes ${plan.nodes}`);
    expect(plan.message).toContain(`MultiPV ${LOW_LEVEL_MULTIPV}`);
    expect(plan.outsideRange).toBe(true);
  });

  it("shows the requested → UCI_Elo conversion inside the range", () => {
    const plan = planEngineLevel(1850, RANGE);
    expect(plan.mode).toBe("uci");
    expect(plan.uciElo).toBe(1850);
    expect(plan.message).toBe("1850 demandé → UCI_Elo 1850");
    expect(plan.outsideRange).toBe(false);
  });

  it("uses full strength above the UCI_Elo range", () => {
    const plan = planEngineLevel(3400, RANGE);
    expect(plan.mode).toBe("max");
    expect(plan.skill).toBe(20);
    expect(plan.message).toContain("au-dessus de la plage UCI");
    expect(plan.message).toContain("force maximale");
  });

  it("falls back to low-level mode when the range is unavailable", () => {
    const plan = planEngineLevel(1850, null);
    expect(plan.mode).toBe("low");
    expect(plan.outsideRange).toBe(true);
    expect(plan.message).toContain("Plage UCI_Elo indisponible");
  });

  it("increases the node budget with Elo", () => {
    expect(nodesForElo(700)).toBeLessThan(nodesForElo(1000));
    expect(nodesForElo(1000)).toBeLessThan(nodesForElo(1300));
    expect(temperatureForElo(600)).toBeGreaterThan(temperatureForElo(2000));
    expect(temperatureForElo(3600)).toBeLessThan(30);
  });

  it("keeps the best move likely and the worst move unlikely", () => {
    const candidates = [
      { uci: "e2e4", scoreCp: 50, multipv: 1 },
      { uci: "a2a3", scoreCp: -500, multipv: 2 },
    ];
    expect(pickWeightedMove(candidates, 500, () => 0)?.uci).toBe("e2e4");
    expect(pickWeightedMove(candidates, 500, () => 0.999999)?.uci).toBe("a2a3");
    expect(pickWeightedMove([], 20)).toBeNull();
  });

  it("picks a real legal move below 600 Elo", () => {
    const uci = randomLegalMove(START_FEN, () => 0);
    expect(uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    expect(randomLegalMove("not a fen")).toBeNull();
  });

  it("formats Elo with French thousands separators", () => {
    expect(formatElo(1850)).toBe("1 850");
  });
});
