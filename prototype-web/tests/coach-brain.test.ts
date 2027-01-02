import { describe, expect, it } from "vitest";
import {
  attemptFeedback,
  bucketFor,
  coachElo,
  coachStyle,
  findPhaseDecision,
  hangingPieces,
  hasSnapshotForUser,
  lessonCategory,
  moodForCategory,
  narrationCategory,
  popSnapshotForUser,
  tacticGap,
} from "../lib/coach/brain";
import { COACH_CATEGORIES, coachMessage } from "../lib/coach/messages";
import type { BotCandidate } from "../lib/engine/bot";

const candidate = (scoreCp: number, overrides: Partial<BotCandidate> = {}): BotCandidate => ({
  uci: "e2e4",
  san: "e4",
  from: "e2",
  to: "e4",
  scoreCp,
  multipv: 1,
  isCapture: false,
  isCheck: false,
  isPromotion: false,
  isCastle: false,
  pressure: 0,
  pressureProfile: { loose: 0, tactical: 0, king: 0, structure: 0, mobility: 0 },
  ...overrides,
});

describe("hangingPieces", () => {
  it("flags an undefended knight attacked by a pawn", () => {
    // White knight e5, black pawn d6 attacks it, nothing defends it.
    const pieces = hangingPieces("4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1", "w");
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ square: "e5", type: "n", defended: false });
  });

  it("flags a knight attacked and defended by cheaper attackers", () => {
    // Knight e5: attacked by the d6 pawn, defended by the d4 pawn.
    const pieces = hangingPieces("4k3/8/3p4/4N3/3P4/8/8/4K3 w - - 0 1", "w");
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ square: "e5", type: "n", defended: true });
  });

  it("does not flag a defended equal trade", () => {
    // Knight e5 attacked by the f6 bishop, defended by the c3 bishop.
    const pieces = hangingPieces("4k3/8/5b2/4N3/8/2B5/8/4K3 w - - 0 1", "w");
    expect(pieces).toHaveLength(0);
  });

  it("does not flag a defended piece attacked only by the enemy king", () => {
    // Knight e4 defended by the d3 pawn; only the black king attacks it.
    expect(hangingPieces("8/8/8/4k3/4N3/3P4/8/4K3 w - - 0 1", "w")).toEqual([]);
  });

  it("still flags an undefended piece attacked only by the enemy king", () => {
    const pieces = hangingPieces("8/8/8/4k3/4N3/8/8/4K3 w - - 0 1", "w");
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ square: "e4", type: "n", defended: false });
  });

  it("returns nothing on an invalid FEN", () => {
    expect(hangingPieces("not a fen", "w")).toEqual([]);
  });
});

describe("tacticGap", () => {
  it("measures the gap between the two best candidates", () => {
    expect(tacticGap([candidate(300), candidate(0)])).toBe(300);
    expect(tacticGap([candidate(-90), candidate(-40)])).toBe(-50);
  });

  it("is zero with fewer than two candidates", () => {
    expect(tacticGap([])).toBe(0);
    expect(tacticGap([candidate(500)])).toBe(0);
  });
});

describe("coachElo and coachStyle", () => {
  it("applies the floors of each difficulty", () => {
    expect(coachElo("casual", 800)).toBe(1000);
    expect(coachElo("balanced", 1200)).toBe(1500);
    expect(coachElo("hard", 1400)).toBe(1920);
  });

  it("adds the bonus above the floor and caps at 3200", () => {
    expect(coachElo("casual", 1800)).toBe(1920);
    expect(coachElo("balanced", 2000)).toBe(2300);
    expect(coachElo("hard", 4000)).toBe(3200);
  });

  it("maps the difficulty to a bot style", () => {
    expect(coachStyle("casual")).toBe("provoke");
    expect(coachStyle("balanced")).toBe("provoke");
    expect(coachStyle("hard")).toBe("solid");
  });
});

describe("bucketFor", () => {
  it("sorts every classification into the three modal counters", () => {
    for (const key of ["brilliant", "great", "best"] as const) {
      expect(bucketFor(key)).toBe("best");
    }
    for (const key of ["excellent", "good", "book"] as const) {
      expect(bucketFor(key)).toBe("good");
    }
    for (const key of ["inaccuracy", "mistake", "blunder", "missed"] as const) {
      expect(bucketFor(key)).toBe("missed");
    }
  });
});

describe("attemptFeedback", () => {
  it("escalates from a nudge to the reveal", () => {
    expect(attemptFeedback(1)).toBe("rejectedFirst");
    expect(attemptFeedback(2)).toBe("rejectedAgain");
    expect(attemptFeedback(3)).toBe("revealOpportunity");
    expect(attemptFeedback(7)).toBe("revealOpportunity");
  });
});

describe("narrationCategory", () => {
  const base = { isCheck: false, isCastle: false, isPromotion: false, file: 0, rank: 1, isRecapture: false };

  it("narrates captures and recaptures", () => {
    expect(narrationCategory({ ...base, san: "Nxe5", isCapture: true })).toBe("coachCapture");
    expect(narrationCategory({ ...base, san: "Nxe5", isCapture: true, isRecapture: true })).toBe(
      "coachRecapture"
    );
  });

  it("narrates castling before checks", () => {
    expect(narrationCategory({ ...base, san: "O-O", isCastle: true, file: 6, rank: 1 })).toBe("coachCastle");
  });

  it("narrates checks", () => {
    expect(narrationCategory({ ...base, san: "Bb5+", isCheck: true, file: 1, rank: 5 })).toBe("coachCheck");
  });

  it("narrates central pawn moves", () => {
    expect(narrationCategory({ ...base, san: "e4", file: 4, rank: 4 })).toBe("coachCenter");
  });

  it("narrates wing pawn pushes", () => {
    expect(narrationCategory({ ...base, san: "a4", file: 0, rank: 4 })).toBe("coachAdvance");
  });

  it("stays silent on quiet developing moves", () => {
    expect(narrationCategory({ ...base, san: "Nf3", file: 5, rank: 3 })).toBeNull();
  });
});

describe("lessonCategory", () => {
  it("teaches castling from the starting position", () => {
    expect(
      lessonCategory("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "w")
    ).toBe("lessonCastle");
    expect(
      lessonCategory("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "b")
    ).toBe("lessonCastle");
  });

  it("spots a passed pawn", () => {
    expect(lessonCategory("4k3/8/8/4P3/8/8/8/4K3 w - - 0 1", "w")).toBe("lessonPassedPawn");
  });

  it("spots doubled pawns when nothing else takes priority", () => {
    // a4 + a3 both blocked by the a5 pawn: no passed pawn, no castling rights.
    expect(lessonCategory("4k3/8/8/p7/P7/P7/8/4K3 w - - 0 1", "w")).toBe("lessonDoubled");
  });

  it("praises a rook on an open file", () => {
    expect(lessonCategory("4k3/8/8/8/8/8/8/3RK3 w - - 0 1", "w")).toBe("lessonOpenFile");
  });

  it("returns nothing on an invalid FEN", () => {
    expect(lessonCategory("broken fen", "w")).toBeNull();
  });
});

describe("findPhaseDecision", () => {
  it("starts on a real gap with a favourable roll", () => {
    const start = findPhaseDecision([candidate(300), candidate(0)], {
      difficulty: "balanced",
      movesSinceLast: 100,
      busy: false,
      random: () => 0.1,
    });
    expect(start).toBe(true);
  });

  it("refuses a small gap", () => {
    const start = findPhaseDecision([candidate(100), candidate(0)], {
      difficulty: "balanced",
      movesSinceLast: 100,
      busy: false,
      random: () => 0.1,
    });
    expect(start).toBe(false);
  });

  it("respects the busy gate and the cooldown", () => {
    const candidates = [candidate(300), candidate(0)];
    expect(
      findPhaseDecision(candidates, { difficulty: "casual", movesSinceLast: 100, busy: true })
    ).toBe(false);
    expect(
      findPhaseDecision(candidates, { difficulty: "casual", movesSinceLast: 2, busy: false })
    ).toBe(false);
  });

  it("never invites the player to save a lost position", () => {
    const start = findPhaseDecision([candidate(-500), candidate(-800)], {
      difficulty: "balanced",
      movesSinceLast: 100,
      busy: false,
      random: () => 0.1,
    });
    expect(start).toBe(false);
  });
});

describe("hasSnapshotForUser", () => {
  const fenFor = (turn: "w" | "b") => `8/8/8/8/8/8/8/4K2k ${turn} - - 0 1`;

  it("detects whether an undo can restore a position where the user moves", () => {
    expect(hasSnapshotForUser([{ fen: fenFor("w") }], "b")).toBe(false);
    expect(hasSnapshotForUser([{ fen: fenFor("w") }], "w")).toBe(true);
    expect(
      hasSnapshotForUser([{ fen: fenFor("w") }, { fen: fenFor("b") }], "b")
    ).toBe(true);
    expect(hasSnapshotForUser([], "w")).toBe(false);
  });
});

describe("popSnapshotForUser", () => {
  const fenFor = (turn: "w" | "b", fullmove = 1) =>
    `8/8/8/8/8/8/8/4K2k ${turn} - - 0 ${fullmove}`;

  it("skips a coach snapshot pushed after the user's move", () => {
    const snapshots = [
      { fen: fenFor("w", 1), label: "before-user" },
      { fen: fenFor("b", 1), label: "before-coach" },
    ];
    const { snapshot, remaining } = popSnapshotForUser(snapshots, "w");
    expect(snapshot?.label).toBe("before-user");
    expect(remaining).toEqual([]);
  });

  it("returns null when no snapshot belongs to the user's turn", () => {
    const snapshots = [{ fen: fenFor("w", 1), label: "before-coach" }];
    const result = popSnapshotForUser(snapshots, "b");
    expect(result.snapshot).toBeNull();
    expect(result.remaining).toEqual([]);
  });
});

describe("moodForCategory", () => {
  it("matches the tone of the message", () => {
    expect(moodForCategory("praiseGreat")).toBe("happy");
    expect(moodForCategory("lessonOpenFile")).toBe("happy");
    expect(moodForCategory("finishWin")).toBe("happy");
    expect(moodForCategory("blunderPrompt")).toBe("worried");
    expect(moodForCategory("alertHanging")).toBe("worried");
    expect(moodForCategory("greeting")).toBe("neutral");
    expect(moodForCategory("greeting", "worried")).toBe("worried");
  });
});

describe("coach messages", () => {
  it("renders every category without leftover placeholders", () => {
    expect(COACH_CATEGORIES.length).toBeGreaterThan(30);
    for (const category of COACH_CATEGORIES) {
      const text = coachMessage(category, {}, () => 0);
      expect(text.length).toBeGreaterThan(0);
      expect(text.includes("{")).toBe(false);
    }
  });

  it("interpolates pieces, squares and moves", () => {
    expect(coachMessage("praiseGreat", { move: "Dxf7" }, () => 0)).toContain("Dxf7");
    expect(coachMessage("alertHanging", { pieceTon: "ta dame", square: "e4" }, () => 0)).toContain("dame");
    expect(coachMessage("alertHanging", { pieceTon: "ta dame", square: "e4" }, () => 0)).toContain("e4");
    expect(coachMessage("blunderPrompt", { square: "d4" }, () => 0.999999)).toContain("d4");
    expect(coachMessage("coachCapture", { pieceTon: "ta tour" }, () => 0)).toContain("tour");
    expect(coachMessage("coachCapture", { pieceTon: "ta tour" }, () => 0)).not.toContain("{");
  });

  it("offers at least two variants per category", () => {
    for (const category of COACH_CATEGORIES) {
      const first = coachMessage(category, {}, () => 0);
      const last = coachMessage(category, {}, () => 0.999999);
      expect(first).not.toBe(last);
    }
  });
});
