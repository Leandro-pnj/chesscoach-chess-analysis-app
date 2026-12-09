import { describe, expect, it } from "vitest";
import { isBookMove, bookSize } from "../lib/engine/book";
import {
  accuracyFromClassifications,
  classificationFor,
  classifyMove,
  classifySuggestion,
  expectedPointsFor,
  expectedScoreWhite,
  isSacrifice,
  materialForMover,
  thresholdsForElo,
  type ClassificationKey,
} from "../lib/engine/classify";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";

/** White-POV centipawns giving the requested White expected points. */
function cpForWhiteEp(ep: number): number {
  return Math.log(ep / (1 - ep)) / 0.00368208;
}

/** Classify a White move that starts from equality and loses `loss` points. */
function whiteLoss(loss: number, elo = 1600, extra: Record<string, unknown> = {}) {
  return classifyMove({
    beforeCp: 0,
    afterCp: cpForWhiteEp(0.5 - loss),
    mover: "w",
    elo,
    ...extra,
  });
}

describe("French classification labels", () => {
  it("exposes the ten required categories", () => {
    const keys: ClassificationKey[] = [
      "brilliant",
      "great",
      "best",
      "excellent",
      "good",
      "inaccuracy",
      "mistake",
      "blunder",
      "missed",
      "book",
    ];
    const labels = keys.map((key) => classificationFor(key).label);
    expect(labels).toEqual([
      "Brillant",
      "Excellent",
      "Meilleur",
      "Très bien",
      "Bon",
      "Imprécision",
      "Erreur",
      "Gaffe",
      "Manqué",
      "Théorique",
    ]);
    expect(labels).not.toContain("Faute");
  });

  it("uses the Chess.com icon colours", () => {
    expect(classificationFor("brilliant").iconBg).toBe("#1fc4b2");
    expect(classificationFor("great").iconBg).toBe("#5b9bd5");
    expect(classificationFor("best").iconBg).toBe("#7cb342");
    expect(classificationFor("excellent").iconBg).toBe("#8bc34a");
    expect(classificationFor("good").iconBg).toBe("#8fa68f");
    expect(classificationFor("book").iconBg).toBe("#c9a27c");
    expect(classificationFor("inaccuracy").iconBg).toBe("#f2c14e");
    expect(classificationFor("mistake").iconBg).toBe("#f39c12");
    expect(classificationFor("missed").iconBg).toBe("#ef5350");
    expect(classificationFor("blunder").iconBg).toBe("#d32f2f");
  });
});

describe("Expected points and Elo bands", () => {
  it("maps a dead-equal evaluation to 50 %", () => {
    expect(expectedScoreWhite(0)).toBeCloseTo(0.5, 10);
    expect(expectedPointsFor(0, "w")).toBeCloseTo(0.5, 10);
    expect(expectedPointsFor(0, "b")).toBeCloseTo(0.5, 10);
  });

  it("is symmetric for both sides", () => {
    expect(expectedPointsFor(300, "w")).toBeCloseTo(1 - expectedPointsFor(300, "b"), 10);
    expect(expectedScoreWhite(1000)).toBeGreaterThan(expectedScoreWhite(0));
    expect(expectedScoreWhite(-1000)).toBeLessThan(0.1);
  });

  it("uses the standard bands at 1600 Elo", () => {
    const thresholds = thresholdsForElo(1600);
    expect(thresholds.excellent).toBeCloseTo(0.02, 10);
    expect(thresholds.good).toBeCloseTo(0.05, 10);
    expect(thresholds.inaccuracy).toBeCloseTo(0.1, 10);
    expect(thresholds.mistake).toBeCloseTo(0.2, 10);
  });

  it("gives lower-rated players wider windows and higher-rated players stricter ones", () => {
    expect(thresholdsForElo(800).mistake).toBeGreaterThan(thresholdsForElo(1600).mistake);
    expect(thresholdsForElo(2400).mistake).toBeLessThan(thresholdsForElo(1600).mistake);
  });

  it("classifies the same loss more severely at a higher Elo", () => {
    const loss = 0.12;
    expect(whiteLoss(loss, 800).key).toBe("inaccuracy");
    expect(whiteLoss(loss, 2400).key).toBe("mistake");
  });
});

describe("standard classifications", () => {
  it("marks the engine's best move as Meilleur", () => {
    const result = classifyMove({ beforeCp: 40, afterCp: 40, mover: "w", elo: 1600, isBest: true });
    expect(result.key).toBe("best");
    expect(result.label).toBe("Meilleur");
    expect(result.pointsLost).toBe(0);
  });

  it("follows the 0–0.02, 0.02–0.05, 0.05–0.10, 0.10–0.20 and 0.20–1.00 bands", () => {
    expect(whiteLoss(0.01).key).toBe("excellent");
    expect(whiteLoss(0.03).key).toBe("good");
    expect(whiteLoss(0.07).key).toBe("inaccuracy");
    expect(whiteLoss(0.15).key).toBe("mistake");
    expect(whiteLoss(0.3).key).toBe("blunder");
  });

  it("uses the side that moved, not always White", () => {
    // Black was winning before the move and throws it away: from Black's
    // point of view the expected points collapse.
    const result = classifyMove({ beforeCp: -800, afterCp: 0, mover: "b", elo: 1600 });
    expect(result.pointsLost).toBeGreaterThan(0.2);
    expect(["mistake", "blunder"]).toContain(result.key);
  });

  it("classifies a suggestion relative to the best move", () => {
    const result = classifySuggestion(60, 55, "w", 1600, false);
    expect(result.pointsLost).toBeLessThan(0.02);
    expect(["best", "excellent"]).toContain(result.key);
  });
});

describe("special classifications", () => {
  it("flags a missed forced mate as Manqué", () => {
    const result = classifyMove({
      beforeCp: 0,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      missedMate: true,
    });
    expect(result.key).toBe("missed");
    expect(result.label).toBe("Manqué");
  });

  it("does not call a missed mate a Miss when the player stays clearly winning", () => {
    const result = classifyMove({
      beforeCp: 10000,
      afterCp: 500,
      mover: "w",
      elo: 1600,
      missedMate: true,
    });
    expect(result.key).not.toBe("missed");
  });

  it("awards Brillant only for a sound best or near-best sacrifice", () => {
    const brilliant = classifyMove({
      beforeCp: 20,
      afterCp: 200,
      mover: "w",
      elo: 1600,
      isBest: true,
      isSacrifice: true,
    });
    expect(brilliant.key).toBe("brilliant");

    const nearBest = classifyMove({
      beforeCp: 20,
      afterCp: 30,
      mover: "w",
      elo: 1600,
      isBest: false,
      isSacrifice: true,
    });
    expect(nearBest.key).toBe("brilliant");

    const notBest = classifyMove({
      beforeCp: 20,
      afterCp: -300,
      mover: "w",
      elo: 1600,
      isBest: false,
      isSacrifice: true,
    });
    expect(notBest.key).not.toBe("brilliant");

    const unsound = classifyMove({
      beforeCp: 20,
      afterCp: -300,
      mover: "w",
      elo: 1600,
      isBest: true,
      isSacrifice: true,
    });
    expect(unsound.key).not.toBe("brilliant");

    const alreadyWinning = classifyMove({
      beforeCp: 900,
      afterCp: 900,
      mover: "w",
      elo: 1600,
      isBest: true,
      isSacrifice: true,
    });
    expect(alreadyWinning.key).not.toBe("brilliant");
  });

  it("awards Excellent only to the unique saving or winning move", () => {
    const great = classifyMove({
      beforeCp: 0,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      isBest: true,
      secondBestCp: -300,
    });
    expect(great.key).toBe("great");
    expect(great.label).toBe("Excellent");

    const notUnique = classifyMove({
      beforeCp: 0,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      isBest: true,
      secondBestCp: -50,
    });
    expect(notUnique.key).toBe("best");

    const notBest = classifyMove({
      beforeCp: 0,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      isBest: false,
      secondBestCp: -300,
    });
    expect(notBest.key).not.toBe("great");
  });

  it("distinguishes Manqué from Gaffe", () => {
    const missed = classifyMove({
      beforeCp: 600,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      opponentError: true,
    });
    expect(missed.key).toBe("missed");
    expect(missed.label).toBe("Manqué");

    const blunder = classifyMove({
      beforeCp: 600,
      afterCp: 0,
      mover: "w",
      elo: 1600,
      opponentError: false,
    });
    expect(blunder.key).toBe("blunder");
  });

  it("does not call a move a Miss when the player stays clearly better", () => {
    const result = classifyMove({
      beforeCp: 600,
      afterCp: 300,
      mover: "w",
      elo: 1600,
      opponentError: true,
    });
    expect(result.key).not.toBe("missed");
  });
});

describe("opening book", () => {
  it("recognises mainstream theory and rejects other moves", () => {
    expect(bookSize()).toBeGreaterThan(0);
    expect(isBookMove(START_FEN, "e2e4")).toBe(true);
    expect(isBookMove(START_FEN, "d2d4")).toBe(true);
    expect(isBookMove(START_FEN, "a2a3")).toBe(false);
    expect(isBookMove(AFTER_E4, "e7e5")).toBe(true);
  });

  it("labels a book move as Théorique even when the engine prefers another move", () => {
    const result = classifyMove({
      beforeCp: 0,
      afterCp: -300,
      mover: "w",
      elo: 1600,
      isBook: true,
    });
    expect(result.key).toBe("book");
    expect(result.label).toBe("Théorique");
    expect(result.detail).toContain("ouverture");
  });
});

describe("Sacrifices and accuracy", () => {
  it("detects a material sacrifice with a real legal move", () => {
    // 1. e4 e5 2. Qh5 Nc6 3. Qxf7+ is a legal sacrifice.
    const fen = "r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 4 3";
    expect(isSacrifice(fen, "h5f7", "w")).toBe(true);
    expect(isSacrifice(fen, "h5f3", "w")).toBe(false);
    expect(isSacrifice(fen, "a1a8", "w")).toBe(false);
  });

  it("computes material from the mover's point of view", () => {
    expect(materialForMover(START_FEN, "w")).toBe(0);
    expect(materialForMover(AFTER_E4, "w")).toBe(0);
    expect(materialForMover("8/8/8/8/8/8/8/K6k w - - 0 1", "w")).toBe(0);
  });

  it("returns 100 % accuracy for perfect play and drops with losses", () => {
    const perfect = [
      classificationFor("best", 0),
      classificationFor("best", 0),
      classificationFor("brilliant", 0),
    ];
    expect(accuracyFromClassifications(perfect)).toBe(100);
    const bad = [classificationFor("blunder", 0.6), classificationFor("mistake", 0.3)];
    expect(accuracyFromClassifications(bad)).toBeLessThan(50);
    expect(accuracyFromClassifications([])).toBe(0);
  });

  it("does not penalise book moves in the accuracy estimate", () => {
    expect(accuracyFromClassifications([classificationFor("book", 0.4)])).toBe(100);
    expect(
      accuracyFromClassifications([
        classificationFor("book", 0.4),
        classificationFor("best", 0),
      ])
    ).toBe(100);
  });
});
