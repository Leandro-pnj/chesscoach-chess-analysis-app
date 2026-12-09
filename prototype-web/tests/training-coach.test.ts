import { describe, expect, it } from "vitest";
import {
  COACH_LESSONS,
  COACH_MODULES,
  coachSteps,
  emptyCoachProgress,
  isLessonComplete,
  lessonsForModule,
  loadCoachProgress,
  markLessonComplete,
  moduleById,
  moduleProgress,
  normalizeCoachProgress,
  recommendedCoachModule,
} from "../lib/training/coach";

describe("coach curriculum", () => {
  it("provides five modules with two lessons each", () => {
    expect(COACH_MODULES).toHaveLength(5);
    expect(COACH_LESSONS).toHaveLength(10);
    for (const module of COACH_MODULES) {
      const lessons = lessonsForModule(module.id);
      expect(lessons).toHaveLength(2);
      expect(lessons.every((lesson) => lesson.moduleId === module.id)).toBe(true);
      expect(moduleById(module.id).title).toBe(module.title);
    }
    expect(new Set(COACH_LESSONS.map((lesson) => lesson.id)).size).toBe(10);
  });

  it("replays every lesson and every rejected alternative legally", () => {
    for (const lesson of COACH_LESSONS) {
      const steps = coachSteps(lesson);
      expect(steps.length, lesson.id).toBe(lesson.moves.length);
      expect(steps[0].fenBefore, lesson.id).toBe(lesson.startFen);
      expect(steps.some((step) => step.color === lesson.coachColor), lesson.id).toBe(true);
      expect(steps.every((step) => step.comment.length > 10), lesson.id).toBe(true);
      for (const step of steps) {
        expect(step.from).toHaveLength(2);
        expect(step.to).toHaveLength(2);
        expect(step.fenAfter).not.toBe(step.fenBefore);
      }
    }
  });

  it("asks exactly one correct answer per lesson", () => {
    for (const lesson of COACH_LESSONS) {
      const correct = lesson.task.options.filter((option) => option.correct);
      expect(correct, lesson.id).toHaveLength(1);
      expect(lesson.task.options.length).toBeGreaterThanOrEqual(3);
      expect(lesson.task.explanation.length).toBeGreaterThan(20);
      expect(lesson.keyTakeaway.length).toBeGreaterThan(10);
    }
  });

  it("finishes the mating lessons with checkmate and the pawn lesson with promotion", () => {
    const rookMate = COACH_LESSONS.find((lesson) => lesson.id === "endgames-rook-mate");
    const queenRook = COACH_LESSONS.find((lesson) => lesson.id === "calculation-queen-rook");
    const twoRooks = COACH_LESSONS.find((lesson) => lesson.id === "calculation-two-rooks");
    const kingPawn = COACH_LESSONS.find((lesson) => lesson.id === "endgames-king-pawn");
    for (const lesson of [rookMate, queenRook, twoRooks]) {
      expect(lesson).toBeDefined();
      const steps = coachSteps(lesson!);
      expect(steps[steps.length - 1].san.endsWith("#"), lesson!.id).toBe(true);
    }
    expect(kingPawn).toBeDefined();
    expect(coachSteps(kingPawn!).some((step) => step.san.includes("=Q"))).toBe(true);
  });

  it("recommends a module that matches the Elo range", () => {
    expect(recommendedCoachModule(600)).toBe("calculation");
    expect(recommendedCoachModule(1000)).toBe("openings");
    expect(recommendedCoachModule(1400)).toBe("middlegame");
    expect(recommendedCoachModule(1800)).toBe("endgames");
    expect(recommendedCoachModule(2200)).toBe("pawn-structure");
  });
});

describe("coach progress", () => {
  it("only marks a lesson complete after a correct answer", () => {
    let progress = emptyCoachProgress();
    progress = markLessonComplete(progress, "openings-italian", false);
    expect(isLessonComplete(progress, "openings-italian")).toBe(false);
    expect(progress.quiz["openings-italian"].correct).toBe(false);
    progress = markLessonComplete(progress, "openings-italian", true);
    expect(isLessonComplete(progress, "openings-italian")).toBe(true);
    expect(moduleProgress(progress, "openings")).toMatchObject({
      done: 1,
      total: 2,
      percent: 50,
    });
  });

  it("normalizes malformed stored progress", () => {
    const progress = normalizeCoachProgress({
      completed: ["openings-italian", 42, "openings-italian"],
      quiz: {
        "openings-italian": { correct: true, at: 10 },
        bad: { correct: "yes" },
      },
    });
    expect(progress.completed).toEqual(["openings-italian", "openings-italian"]);
    expect(Object.keys(progress.quiz)).toEqual(["openings-italian"]);
    expect(normalizeCoachProgress(null).completed).toHaveLength(0);
  });

  it("returns an empty progress without localStorage", () => {
    expect(loadCoachProgress().completed).toHaveLength(0);
  });
});
