import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import {
  ERROR_BANDS,
  ERROR_BAND_DIVERGENCES,
  ERROR_BAND_SOURCES,
  bandById,
  bandForElo,
  bandTrend,
  diagnoseError,
  emptyErrorBandProfile,
  normalizeErrorBandProfile,
  recordErrorBandSession,
  recurringErrors,
  remediationExercise,
  sourceById,
  updateSessionCorrected,
  type ErrorBandSessionRecord,
} from "../lib/training/errorBands";

describe("error band content", () => {
  it("covers the five requested Elo bands with ordered boundaries", () => {
    expect(ERROR_BANDS).toHaveLength(5);
    expect(ERROR_BANDS.map((band) => band.id)).toEqual([
      "400-800",
      "800-1200",
      "1200-1600",
      "1600-2000",
      "2000+",
    ]);
    expect(bandForElo(400).id).toBe("400-800");
    expect(bandForElo(799).id).toBe("400-800");
    expect(bandForElo(800).id).toBe("800-1200");
    expect(bandForElo(1199).id).toBe("800-1200");
    expect(bandForElo(1200).id).toBe("1200-1600");
    expect(bandForElo(1599).id).toBe("1200-1600");
    expect(bandForElo(1600).id).toBe("1600-2000");
    expect(bandForElo(1999).id).toBe("1600-2000");
    expect(bandForElo(2000).id).toBe("2000+");
    expect(bandForElo(2800).id).toBe("2000+");
    expect(bandById("2000+").max).toBeNull();
  });

  it("cites three sources and states the divergences", () => {
    expect(ERROR_BAND_SOURCES).toHaveLength(3);
    expect(ERROR_BAND_DIVERGENCES.length).toBeGreaterThanOrEqual(3);
    for (const source of ERROR_BAND_SOURCES) {
      expect(source.url.startsWith("https://")).toBe(true);
      expect(source.finding.length).toBeGreaterThan(20);
    }
  });

  it("gives every band eight unique errors whose sources exist", () => {
    const ids = new Set<string>();
    for (const band of ERROR_BANDS) {
      expect(band.errors).toHaveLength(8);
      expect(new Set(band.errors.map((error) => error.category)).size).toBeGreaterThanOrEqual(7);
      expect(band.summary.length).toBeGreaterThan(20);
      expect(band.priority.length).toBeGreaterThan(10);
      expect(band.sourceIds.length).toBeGreaterThan(0);
      for (const sourceId of band.sourceIds) {
        expect(sourceById(sourceId)).toBeDefined();
      }
      for (const error of band.errors) {
        expect(ids.has(error.id)).toBe(false);
        ids.add(error.id);
        expect(error.fix.length).toBeGreaterThan(10);
        expect(error.drill.length).toBeGreaterThan(10);
        for (const sourceId of error.sourceIds) {
          expect(sourceById(sourceId)).toBeDefined();
        }
      }
      expect(band.errors.some((error) => error.id === band.fallbackErrorId)).toBe(true);
    }
  });

  it("keeps every curated starting position legal and consistent with its move list", () => {
    for (const band of ERROR_BANDS) {
      const game = new Chess();
      for (const san of band.start.moves) {
        expect(() => game.move(san), `${band.id} ${san}`).not.toThrow();
      }
      expect(game.fen()).toBe(band.start.fen);
      expect(() => new Chess(band.start.fen)).not.toThrow();
      expect(new Chess(band.start.fen).turn()).toBe("w");
    }
  });
});

describe("error diagnosis", () => {
  it("classifies a move that leaves a queen hanging", () => {
    const diagnosis = diagnoseError({
      bandId: "400-800",
      beforeFen: "4k3/8/8/8/8/8/4p3/3QK3 w - - 0 1",
      afterFen: "3Qk3/8/8/8/8/8/4p3/4K3 b - - 1 1",
      uci: "d1d8",
      playedSan: "Qd8+",
      bestSan: "Qxe2",
      lossCp: 800,
      classification: "blunder",
    });
    expect(diagnosis.category).toBe("hanging");
    expect(diagnosis.severity).toBe("blunder");
    expect(diagnosis.typicalErrorId).toBe("hanging-piece");
    expect(diagnosis.bestSan).toBe("Qxe2");
    expect(diagnosis.playedSan).toBe("Qd8+");
    expect(diagnosis.drill.length).toBeGreaterThan(10);
  });

  it("classifies a missed winning capture", () => {
    const diagnosis = diagnoseError({
      bandId: "800-1200",
      beforeFen: "4k3/8/8/7q/8/8/8/3QK3 w - - 0 1",
      afterFen: "4k3/8/8/7q/8/3Q4/8/4K3 b - - 1 1",
      uci: "d1d3",
      playedSan: "Qd3",
      bestSan: "Qxh5",
      lossCp: 600,
      classification: "blunder",
    });
    expect(diagnosis.category).toBe("missed-tactics");
    // 800–1200 has no dedicated missed-capture entry: its tactical error is
    // the missed fork/pin, which is the closest band-specific diagnosis.
    expect(diagnosis.typicalErrorId).toBe("fork-pin");
  });

  it("never invents an error for a good move", () => {
    const diagnosis = diagnoseError({
      bandId: "1200-1600",
      beforeFen: "4k3/8/8/8/8/8/8/4K2R w K - 0 1",
      afterFen: "4k2R/8/8/8/8/8/8/4K3 b - - 1 1",
      uci: "h1h8",
      playedSan: "Rh8+",
      bestSan: "Rh8+",
      lossCp: 0,
      classification: "best",
    });
    expect(diagnosis.category).toBe("fine");
    expect(diagnosis.severity).toBe("fine");
    expect(diagnosis.typicalErrorId).toBeNull();
  });

  it("trusts the Elo-calibrated classification for severity", () => {
    const inaccuracy = diagnoseError({
      bandId: "1200-1600",
      beforeFen: "4k3/8/8/8/8/8/8/4K2R w K - 0 1",
      afterFen: "4k3/8/8/8/8/8/8/4K3 b - - 1 1",
      uci: "h1h1",
      playedSan: "Rh1",
      bestSan: "Rh8+",
      lossCp: 60,
      classification: "inaccuracy",
    });
    expect(inaccuracy.severity).toBe("inaccuracy");
  });

  it("maps each category to a real remediation exercise", () => {
    expect(remediationExercise("hanging")).toBe("tactics");
    expect(remediationExercise("missed-tactics")).toBe("tactics");
    expect(remediationExercise("king-safety")).toBe("mate-n");
    expect(remediationExercise("structure")).toBe("openings");
    expect(remediationExercise("endgame")).toBe("endgames");
    expect(remediationExercise("opening")).toBe("openings");
    expect(remediationExercise("calculation")).toBe("mate-n");
    expect(remediationExercise("plan")).toBe("coach");
  });
});

describe("error band profile", () => {
  function session(overrides: Partial<ErrorBandSessionRecord>): ErrorBandSessionRecord {
    return {
      id: "s1",
      at: 1000,
      bandId: "1200-1600",
      userElo: 1400,
      moves: 10,
      inaccuracies: 1,
      mistakes: 1,
      blunders: 1,
      errors: 3,
      categories: { hanging: 2, plan: 1 },
      corrected: 0,
      ...overrides,
    };
  }

  it("accumulates recurring errors across sessions", () => {
    let profile = emptyErrorBandProfile();
    profile = recordErrorBandSession(profile, session({ id: "s1" }));
    profile = recordErrorBandSession(
      profile,
      session({ id: "s2", categories: { hanging: 1, structure: 2 } })
    );
    expect(profile.totals.hanging).toBe(3);
    expect(profile.totals.structure).toBe(2);
    const recurring = recurringErrors(profile);
    expect(recurring[0]).toMatchObject({ category: "hanging", count: 3 });
    expect(recurring.some((item) => item.category === "fine")).toBe(false);
  });

  it("computes errors per ten moves for the selected band", () => {
    const profile = recordErrorBandSession(
      emptyErrorBandProfile(),
      session({ id: "s1", moves: 20, errors: 5 })
    );
    const trend = bandTrend(profile, "1200-1600");
    expect(trend).toHaveLength(1);
    expect(trend[0].errorsPerTenMoves).toBeCloseTo(2.5);
    expect(bandTrend(profile, "2000+")).toHaveLength(0);
  });

  it("keeps the best correction count and normalizes malformed storage", () => {
    const profile = recordErrorBandSession(emptyErrorBandProfile(), session({ id: "s1" }));
    const corrected = updateSessionCorrected(profile, "s1", 2);
    expect(corrected.sessions[0].corrected).toBe(2);
    expect(updateSessionCorrected(corrected, "s1", 1).sessions[0].corrected).toBe(2);

    const normalized = normalizeErrorBandProfile({
      sessions: [
        { id: "ok", bandId: "800-1200", moves: 8, categories: { hanging: 1 } },
        { id: "bad", bandId: "800-1200" },
        null,
      ],
    });
    expect(normalized.sessions).toHaveLength(1);
    expect(normalized.totals.hanging).toBe(1);
    expect(normalizeErrorBandProfile("nope").sessions).toHaveLength(0);
  });

  it("sanitizes malformed sessions, counters and categories from storage", () => {
    const malformed = normalizeErrorBandProfile({
      sessions: [
        {
          id: "ok",
          bandId: "800-1200",
          moves: 8,
          errors: "beaucoup",
          corrected: Number.NaN,
          categories: { hanging: 1, fine: 2, unknown: 4, plan: Number.NaN },
        },
        { id: "bad-band", bandId: "9000-1000", moves: 5, categories: { hanging: 3 } },
        { id: "bad-moves", bandId: "800-1200", moves: "8" },
        null,
        "nope",
      ],
    });
    expect(malformed.sessions).toHaveLength(1);
    expect(malformed.sessions[0]).toMatchObject({
      id: "ok",
      bandId: "800-1200",
      moves: 8,
      errors: 0,
      corrected: 0,
      categories: { hanging: 1, fine: 2 },
    });
    expect(malformed.sessions[0].at).toBe(0);
    expect(malformed.totals).toEqual({ hanging: 1, fine: 2 });
    expect(updateSessionCorrected(malformed, "ok", Number.NaN).sessions[0].corrected).toBe(0);
    expect(updateSessionCorrected(malformed, "ok", 3).sessions[0].corrected).toBe(3);
    expect(recurringErrors(malformed)).toEqual([
      { category: "hanging", label: "Pièce laissée en prise", count: 1 },
    ]);
    const trend = bandTrend(malformed, "800-1200");
    expect(trend).toHaveLength(1);
    expect(trend[0].errors).toBe(0);
    expect(trend[0].errorsPerTenMoves).toBe(0);
  });
});
