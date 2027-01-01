// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { GAMES_KEY, loadGames, saveGames, type ImportedGame } from "../lib/data";

beforeEach(() => {
  localStorage.clear();
});

describe("imported games storage", () => {
  it("round-trips a complete imported game", () => {
    const game: ImportedGame = {
      id: "game-1",
      white: "Alice",
      black: "Bob",
      whiteElo: 1500,
      blackElo: 1600,
      event: "Test local",
      date: "2024.01.01",
      moves: 12,
      result: "1-0",
      status: "analysée",
      type: "live",
      url: "https://www.chess.com/game/live/1",
      pgn: "1. e4 e5 1-0",
      opening: "Italienne",
      timeControl: "600",
      termination: "Alice won",
      importedAt: 1_700_000_000_000,
    };
    saveGames([game]);
    expect(loadGames()).toEqual([game]);
  });

  it("drops corrupt entries and normalizes incomplete ones", () => {
    localStorage.setItem(
      GAMES_KEY,
      JSON.stringify([
        { id: "ok", pgn: "1. e4" },
        { id: 42, pgn: "1. d4" },
        { id: "no-pgn", pgn: "   " },
        null,
        "nope",
      ])
    );
    const games = loadGames();
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      id: "ok",
      white: "Blancs",
      black: "Noirs",
      event: "Partie importée",
      moves: 0,
      result: "*",
      status: "importée",
      type: "live",
      url: "",
      importedAt: 0,
    });
    localStorage.setItem(GAMES_KEY, "{not json");
    expect(loadGames()).toEqual([]);
  });
});
