import { describe, expect, it } from "vitest";
import { START_FEN } from "../lib/chess";
import {
  botCandidateFromUci,
  botCandidatesFromLegalMoves,
  botTemperatureForElo,
  humanSlipChance,
  pickBotCandidate,
  positionPressure,
  pressureForMove,
  pressureTotal,
  provokeTargetForElo,
  type BotCandidate,
} from "../lib/engine/bot";
import { Chess } from "chess.js";

function candidate(overrides: Partial<BotCandidate> & { uci: string }): BotCandidate {
  return {
    san: overrides.uci,
    from: overrides.uci.slice(0, 2),
    to: overrides.uci.slice(2, 4),
    scoreCp: 0,
    multipv: 1,
    isCapture: false,
    isCheck: false,
    isPromotion: false,
    isCastle: false,
    pressure: 0,
    pressureProfile: { loose: 0, tactical: 0, king: 0, structure: 0, mobility: 0 },
    ...overrides,
  };
}

describe("bot pressure signals", () => {
  it("detects an undefended enemy queen as loose pressure", () => {
    // White pawn e4 attacks the black queen d5, which has no defender.
    const game = new Chess("4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1");
    const profile = positionPressure(game, "w");
    expect(profile.loose).toBeGreaterThan(0);
    expect(profile.tactical).toBeGreaterThan(0);
    expect(pressureTotal(profile)).toBeGreaterThan(0);
  });

  it("does not count a king attacking a defended piece as loose pressure", () => {
    // White knight e4 defended by the d3 pawn; only the black king attacks it.
    const game = new Chess("8/8/8/4k3/4N3/3P4/8/4K3 w - - 0 1");
    const profile = positionPressure(game, "b");
    expect(profile.loose).toBe(0);
    expect(profile.tactical).toBe(0);
  });

  it("scores a checking move higher than a quiet king move", () => {
    const fen = "4k3/8/8/8/8/8/8/4K2R w K - 0 1";
    expect(pressureForMove(fen, "h1h8")).toBeGreaterThan(pressureForMove(fen, "e1d2"));
  });

  it("returns zero pressure for an illegal move", () => {
    expect(pressureForMove(START_FEN, "e2e5")).toBe(0);
  });
});

describe("bot candidate selection", () => {
  it("builds all twenty legal opening moves below the engine range", () => {
    const candidates = botCandidatesFromLegalMoves(START_FEN);
    expect(candidates).toHaveLength(20);
    expect(new Set(candidates.map((item) => item.uci)).size).toBe(20);
    expect(candidates.every((item) => item.scoreCp === 0)).toBe(true);
  });

  it("parses a legal UCI move and rejects an illegal one", () => {
    const legal = botCandidateFromUci(START_FEN, "e2e4", 25, 1);
    expect(legal?.san).toBe("e4");
    expect(legal?.from).toBe("e2");
    expect(botCandidateFromUci(START_FEN, "e2e5", 25, 1)).toBeNull();
  });

  it("returns null when there is no candidate", () => {
    expect(pickBotCandidate([], { elo: 1200 })).toBeNull();
  });

  it("makes the temperature fall as Elo rises and depends on style", () => {
    expect(botTemperatureForElo(2400)).toBeLessThan(botTemperatureForElo(800));
    expect(botTemperatureForElo(1200, "solid")).toBeLessThan(
      botTemperatureForElo(1200, "human")
    );
    expect(botTemperatureForElo(1200, "provoke")).toBeLessThan(
      botTemperatureForElo(1200, "human")
    );
  });

  it("only allows deliberate slips below 1600 Elo", () => {
    expect(humanSlipChance(1600)).toBe(0);
    expect(humanSlipChance(2400)).toBe(0);
    expect(humanSlipChance(400)).toBeGreaterThan(0);
    expect(humanSlipChance(400)).toBeLessThanOrEqual(0.35);
  });

  it("plays the best move in solid style at high Elo", () => {
    const best = candidate({ uci: "a1a2", scoreCp: 100 });
    const weak = candidate({ uci: "b1b2", scoreCp: -100 });
    const picked = pickBotCandidate([best, weak], {
      elo: 2400,
      style: "solid",
      random: () => 0,
    });
    expect(picked?.uci).toBe("a1a2");
  });

  it("deliberately slips at low Elo when a plausible inferior move exists", () => {
    const best = candidate({ uci: "a1a2", scoreCp: 100 });
    const slip = candidate({
      uci: "b1b2",
      scoreCp: 0,
      isCapture: true,
      pressure: 20,
    });
    const picked = pickBotCandidate([best, slip], {
      elo: 400,
      style: "human",
      random: () => 0,
    });
    expect(picked?.uci).toBe("b1b2");
  });

  it("prefers king pressure in provoke style when scores are equal", () => {
    const quiet = candidate({ uci: "a1a2", scoreCp: 100 });
    const aggressive = candidate({
      uci: "b1b2",
      scoreCp: 100,
      pressure: 40,
      pressureProfile: { loose: 0, tactical: 0, king: 40, structure: 0, mobility: 0 },
    });
    const picked = pickBotCandidate([quiet, aggressive], {
      elo: 1400,
      style: "provoke",
      provokeTarget: "king-safety",
      random: () => 0.9,
    });
    expect(picked?.uci).toBe("b1b2");
  });

  it("maps Elo bands to the pressure they should provoke", () => {
    expect(provokeTargetForElo(600)).toBe("hanging");
    expect(provokeTargetForElo(1000)).toBe("tactics");
    expect(provokeTargetForElo(1400)).toBe("king-safety");
    expect(provokeTargetForElo(1800)).toBe("calculation");
    expect(provokeTargetForElo(2200)).toBe("prophylaxis");
  });
});
