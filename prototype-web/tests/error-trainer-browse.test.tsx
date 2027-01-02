// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Chess } from "chess.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorTrainer from "../components/chesscom/ErrorTrainer";
import { errorsFromReview } from "../lib/chesscom/errorReview";
import type {
  ChessComGame,
  GameReview,
  PlayerReviewStats,
  ReviewedMove,
} from "../lib/chesscom/types";
import { classificationFor, type ClassificationKey } from "../lib/engine/classify";

const SAN = ["e4", "e5", "Nf3", "Nc6"];
const BLUNDER_PLY = 3;

const ALL_KEYS: ClassificationKey[] = [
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

function stats(color: "w" | "b"): PlayerReviewStats {
  const counts = Object.fromEntries(ALL_KEYS.map((key) => [key, 0])) as Record<
    ClassificationKey,
    number
  >;
  return {
    color,
    accuracy: 90,
    estimatedElo: 1500,
    averageLossCp: 20,
    moves: SAN.length,
    counts,
  };
}

/** 1.e4 e5 2.Nf3 Nc6, with 2.Nf3 flagged as the error to correct. */
function buildReview(
  options: { gameId?: string; san?: string[]; errorPly?: number } = {}
): GameReview {
  const sanList = options.san ?? SAN;
  const errorPly = options.errorPly ?? BLUNDER_PLY;
  const gameId = options.gameId ?? "game-1";
  const chess = new Chess();
  const history: GameReview["history"] = [
    { id: "start", san: "Position initiale", fen: chess.fen() },
  ];
  const moves: ReviewedMove[] = sanList.map((san, index) => {
    const fenBefore = chess.fen();
    const played = chess.move(san);
    const isError = index + 1 === errorPly;
    const uci = `${played.from}${played.to}`;
    history.push({
      id: san,
      san,
      fen: chess.fen(),
      from: played.from,
      to: played.to,
      color: played.color,
    });
    return {
      ply: index + 1,
      san,
      uci,
      from: played.from,
      to: played.to,
      color: played.color,
      fenBefore,
      fenAfter: chess.fen(),
      classification: classificationFor(isError ? "blunder" : "good"),
      evalBeforeCp: 20,
      evalAfterCp: isError ? -400 : 20,
      best: { san, from: played.from, to: played.to, uci, evalCp: 20, rank: 1, pv: [] },
      bestSan: san,
      bestFrom: played.from,
      bestTo: played.to,
      isBest: !isError,
      isBook: false,
      isLastBook: false,
      lossCp: isError ? 420 : 0,
      accuracy: isError ? 35 : 95,
      clock: { w: 600, b: 600 },
      explanation: { title: san, short: "", detail: "", sections: {}, facts: [] },
    };
  });

  const game: ChessComGame = {
    id: gameId,
    url: "https://www.chess.com/game/live/1",
    pgn: sanList
      .map((san, index) => (index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san))
      .join(" "),
    white: { username: "Alice", rating: 1500 },
    black: { username: "Bob", rating: 1600 },
    rated: true,
    status: "terminee",
    result: "1-0",
  };

  return {
    game,
    info: {
      white: "Alice",
      black: "Bob",
      whiteElo: 1500,
      blackElo: 1600,
      result: "1-0",
      date: "2024.01.01",
      imported: true,
    },
    history,
    clocks: history.map(() => ({ w: 600, b: 600 })),
    moves,
    evalSeries: [],
    white: stats("w"),
    black: stats("b"),
    depth: 12,
    movetime: 280,
    createdAt: 0,
  };
}

function renderTrainer(customErrors?: ReturnType<typeof errorsFromReview>) {
  const errors = customErrors ?? errorsFromReview(buildReview(), "w");
  expect(errors).toHaveLength(1);
  return render(
    <ErrorTrainer
      errors={errors}
      onClose={() => undefined}
      onErrorResolved={() => undefined}
      animationsEnabled={false}
    />
  );
}

/** A board square is exposed as a button named after the piece on it. */
function square(label: string) {
  return screen.queryByRole("button", { name: label });
}

afterEach(cleanup);

describe("ErrorTrainer game browsing", () => {
  it("shows the exact position after the clicked move", () => {
    renderTrainer();
    // The exercise starts on the position before the error (after 1...e5).
    expect(square("cavalier blanc sur g1")).not.toBeNull();

    fireEvent.click(screen.getByTitle("Aller à 1. e4"));
    expect(square("pion blanc sur e4")).not.toBeNull();
    expect(square("cavalier blanc sur g1")).not.toBeNull();
    expect(square("cavalier blanc sur f3")).toBeNull();

    // The active move is highlighted.
    expect(screen.getByTitle("Aller à 1. e4").className).toContain("bg-[#2a4035]");
  });

  it("browses the whole game with the navigation buttons", () => {
    renderTrainer();

    fireEvent.click(screen.getByLabelText("Fin de la partie"));
    expect(square("cavalier noir sur c6")).not.toBeNull();

    fireEvent.click(screen.getByLabelText("Coup précédent"));
    expect(square("cavalier blanc sur f3")).not.toBeNull();
    expect(square("cavalier noir sur c6")).toBeNull();

    fireEvent.click(screen.getByLabelText("Début de la partie"));
    expect(square("pion blanc sur e2")).not.toBeNull();
    expect(square("pion blanc sur e4")).toBeNull();

    fireEvent.click(screen.getByLabelText("Coup suivant"));
    expect(square("pion blanc sur e4")).not.toBeNull();
  });

  it("returns to the exercise position when browsing ends", () => {
    renderTrainer();

    fireEvent.click(screen.getByTitle("Aller à 2… Nc6"));
    expect(square("cavalier noir sur c6")).not.toBeNull();

    fireEvent.click(screen.getByText("Revenir à l'exercice"));
    expect(square("cavalier noir sur c6")).toBeNull();
    expect(square("cavalier blanc sur g1")).not.toBeNull();
  });

  it("resets training state when a new error batch has the same length", () => {
    const first = errorsFromReview(buildReview(), "w");
    const second = errorsFromReview(
      buildReview({ gameId: "game-2", san: ["d4", "d5", "c4"], errorPly: 3 }),
      "w"
    );
    const { rerender } = renderTrainer(first);
    expect(square("pion blanc sur d4")).toBeNull();

    fireEvent.click(screen.getByText("Passer"));
    expect(screen.getByText("Entraînement terminé")).toBeTruthy();

    rerender(
      <ErrorTrainer
        errors={second}
        onClose={() => undefined}
        onErrorResolved={() => undefined}
        animationsEnabled={false}
      />
    );
    expect(square("pion blanc sur d4")).not.toBeNull();
    expect(screen.queryByText("Entraînement terminé")).toBeNull();
  });

  it("keeps the demonstrated move visible for the full rounded replay cycle", () => {
    vi.useFakeTimers();
    try {
      renderTrainer();
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(square("cavalier blanc sur f3")).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(2899);
      });
      expect(square("cavalier blanc sur f3")).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(square("cavalier blanc sur f3")).toBeNull();
      expect(square("cavalier blanc sur g1")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
