import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { START_FEN } from "../lib/chess";
import { hasMateIn, moveForcesMate, opponentInCheck } from "../lib/training/mate";
import { MATE_PUZZLES } from "../lib/training/matePuzzles";
import { seeGain, winningCaptures } from "../lib/training/see";
import { mateTactics, validateTacticsMove } from "../lib/training/tactics";
import { OPENING_LINES, openingSteps, userMoveCount } from "../lib/training/openings";
import { generateRandomEndgame } from "../lib/training/endgames";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("embedded mate puzzles", () => {
  it("embeds 36 unique puzzles from mate in one to mate in four", () => {
    expect(MATE_PUZZLES).toHaveLength(36);
    expect(MATE_PUZZLES.filter((puzzle) => puzzle.moves === 1)).toHaveLength(12);
    expect(MATE_PUZZLES.filter((puzzle) => puzzle.moves === 2)).toHaveLength(12);
    expect(MATE_PUZZLES.filter((puzzle) => puzzle.moves === 3)).toHaveLength(6);
    expect(MATE_PUZZLES.filter((puzzle) => puzzle.moves === 4)).toHaveLength(6);
    expect(new Set(MATE_PUZZLES.map((puzzle) => puzzle.fen)).size).toBe(36);
    expect(new Set(MATE_PUZZLES.map((puzzle) => puzzle.id)).size).toBe(36);
  });

  it("keeps every puzzle legal, strong side to move and not already in check", () => {
    for (const puzzle of MATE_PUZZLES) {
      const game = new Chess(puzzle.fen);
      expect(game.turn(), puzzle.fen).toBe("w");
      expect(game.isCheck(), puzzle.fen).toBe(false);
      // The lone king must not already be in check: chess.js would otherwise
      // list a king capture as a legal "mate".
      expect(opponentInCheck(puzzle.fen), puzzle.fen).toBe(false);
    }
  });

  it("never lets a solution capture the king", () => {
    for (const puzzle of MATE_PUZZLES) {
      const game = new Chess(puzzle.fen);
      const played = game.move({
        from: puzzle.solution.from,
        to: puzzle.solution.to,
        promotion: puzzle.solution.promotion,
      });
      expect(played.captured, puzzle.id).not.toBe("k");
    }
  });

  it("validates mate-in-one and mate-in-two with the solver", () => {
    for (const puzzle of MATE_PUZZLES.filter((item) => item.moves <= 2)) {
      expect(
        moveForcesMate(puzzle.fen, puzzle.solution, puzzle.moves),
        `${puzzle.id} (${puzzle.solution.san})`
      ).toBe(true);
      // A mate in two must not be a mate in one, otherwise the stored count lies.
      if (puzzle.moves === 2) {
        expect(hasMateIn(puzzle.fen, 1), puzzle.id).toBe(false);
      }
    }
  });

  it("replays every mate-in-three and mate-in-four line to checkmate", () => {
    for (const puzzle of MATE_PUZZLES.filter((item) => item.moves >= 3)) {
      expect(puzzle.line, puzzle.id).toBeDefined();
      const line = puzzle.line ?? [];
      expect(line, puzzle.id).toHaveLength(puzzle.moves * 2 - 1);
      expect(line[0], puzzle.id).toMatchObject({
        from: puzzle.solution.from,
        to: puzzle.solution.to,
      });

      const game = new Chess(puzzle.fen);
      for (const move of line) {
        const played = game.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion,
        });
        expect(played, `${puzzle.id} ${move.san}`).toBeTruthy();
      }
      expect(game.isCheckmate(), puzzle.id).toBe(true);
      // The line must be a full attacker/defender alternation.
      expect(line.length % 2, puzzle.id).toBe(1);
    }
  });

  it("rejects an illegal position where the lone king is already in check", () => {
    // Regression: chess.js lists Qxd7 as "legal" here and captures the king.
    const illegal = "7K/3k2Q1/8/8/8/3R4/8/8 w - - 0 1";
    expect(opponentInCheck(illegal)).toBe(true);
    expect(hasMateIn(illegal, 1)).toBe(false);
    expect(moveForcesMate(illegal, { from: "g7", to: "d7" }, 1)).toBe(false);
  });
});

describe("static exchange evaluation", () => {
  it("wins an undefended queen with a pawn capture", () => {
    const see = seeGain("4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1", "e4", "d5");
    expect(see).not.toBeNull();
    expect(see?.captured).toBe("q");
    expect(see?.gain).toBe(900);
  });

  it("counts the recapture and refuses a losing exchange", () => {
    // Rxd4 wins a pawn, but the black king recaptures the rook: 100 - 500.
    const see = seeGain("8/8/8/4k3/3p4/8/8/3RK3 w - - 0 1", "d1", "d4");
    expect(see?.gain).toBe(-400);
  });

  it("returns null for illegal or non-capturing moves", () => {
    expect(seeGain(START_FEN, "e2", "e5")).toBeNull();
    expect(seeGain(START_FEN, "e2", "e4")).toBeNull();
  });

  it("orders legal winning captures by gain", () => {
    const captures = winningCaptures("4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1");
    expect(captures.length).toBeGreaterThan(0);
    expect(captures[0].san).toBe("exd5");
    for (let index = 1; index < captures.length; index += 1) {
      expect(captures[index - 1].gain).toBeGreaterThanOrEqual(captures[index].gain);
    }
  });
});

describe("quick mate tactics", () => {
  it("builds 12 unique quick mates sorted from easiest to hardest", () => {
    const puzzles = mateTactics();
    expect(puzzles).toHaveLength(12);
    expect(new Set(puzzles.map((puzzle) => puzzle.fen)).size).toBe(12);
    expect(new Set(puzzles.map((puzzle) => puzzle.id)).size).toBe(12);

    const difficulties = puzzles.map((puzzle) => puzzle.difficulty);
    expect(difficulties).toEqual([...difficulties].sort((first, second) => first - second));
    expect(new Set(difficulties)).toEqual(new Set([1, 2, 3]));
    expect(puzzles[0].source).toBe("Mat de l'idiot");
    expect(puzzles[puzzles.length - 1].source).toBe("Mat de Légal");
  });

  it("builds quick mate puzzles that all deliver checkmate", () => {
    for (const puzzle of mateTactics()) {
      const game = new Chess(puzzle.fen);
      const played = game.move({
        from: puzzle.solution.from,
        to: puzzle.solution.to,
        promotion: puzzle.solution.promotion,
      });
      expect(played.san, puzzle.source).toBe(puzzle.solution.san);
      expect(game.isCheckmate(), puzzle.source).toBe(true);
      expect(
        validateTacticsMove(
          puzzle,
          puzzle.solution.from,
          puzzle.solution.to,
          puzzle.solution.promotion
        ).ok,
        puzzle.source
      ).toBe(true);
    }
  });

  it("rejects a legal but non-mating move in every quick mate", () => {
    for (const puzzle of mateTactics()) {
      const game = new Chess(puzzle.fen);
      const quiet = game.moves({ verbose: true }).find((move) => {
        const copy = new Chess(puzzle.fen);
        copy.move({ from: move.from, to: move.to, promotion: move.promotion });
        return !copy.isCheckmate();
      });
      expect(quiet, puzzle.source).toBeDefined();
      if (quiet) {
        const validation = validateTacticsMove(puzzle, quiet.from, quiet.to, quiet.promotion);
        expect(validation.ok, puzzle.source).toBe(false);
      }
    }
  });
});

describe("opening lines", () => {
  it("replays every curated line legally", () => {
    expect(OPENING_LINES).toHaveLength(9);
    for (const line of OPENING_LINES) {
      const steps = openingSteps(line);
      expect(steps).toHaveLength(line.moves.length);
      expect(steps[0].fenBefore).toBe(START_FEN);
      expect(steps[steps.length - 1].fenAfter).not.toBe(START_FEN);
    }
  });

  it("counts only the moves played by the trained side", () => {
    for (const line of OPENING_LINES) {
      const steps = openingSteps(line);
      const expected = steps.filter((step) => step.color === line.userColor).length;
      expect(userMoveCount(line)).toBe(expected);
    }
  });
});

describe("random endgames", () => {
  it("generates legal random positions with the strong side to move", () => {
    const random = seededRandom(20261118);
    const seen = new Set<string>();
    for (let index = 0; index < 24; index += 1) {
      const scenario = generateRandomEndgame(random);
      const game = new Chess(scenario.fen);
      expect(game.turn(), scenario.id).toBe(scenario.strongColor);
      expect(game.isCheck(), scenario.id).toBe(false);
      expect(opponentInCheck(scenario.fen), scenario.id).toBe(false);
      expect(game.isGameOver(), scenario.id).toBe(false);
      expect(scenario.name, scenario.id).toContain("position aléatoire");
      const board = scenario.fen.split(" ")[0];
      const heavy = scenario.strongColor === "w" ? /[QR]/ : /[qr]/;
      expect(heavy.test(board), scenario.id).toBe(true);
      seen.add(scenario.fen);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("falls back to a legal position when the draw never succeeds", () => {
    const scenario = generateRandomEndgame(() => 0, 5);
    const game = new Chess(scenario.fen);
    expect(game.turn()).toBe(scenario.strongColor);
    expect(game.isCheck()).toBe(false);
    expect(opponentInCheck(scenario.fen)).toBe(false);
    expect(game.isGameOver()).toBe(false);
  });
});
