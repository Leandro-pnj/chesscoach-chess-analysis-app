import { describe, expect, it, vi } from "vitest";
import {
  accuracyFromLoss,
  centipawnLoss,
  estimateElo,
  moveAccuracy,
  weightedAccuracy,
} from "../lib/chesscom/accuracy";
import {
  ChessComClient,
  ChessComError,
  chessComErrorMessage,
} from "../lib/chesscom/api";
import { buildCoachExplanation, findHangingPiece, openingLine } from "../lib/chesscom/coach";
import {
  extractMoveClocks,
  formatClock,
  gameMoveCount,
  initialClocks,
  openingNameFromUrl,
  parseChessComPgn,
  parseClock,
  timeControlLabel,
  userColorForGame,
} from "../lib/chesscom/pgn";
import {
  formatAccuracy,
  formatEstimatedElo,
  moveNumberFor,
  movePrefixFor,
} from "../lib/chesscom/format";
import { accuracyByPhase } from "../lib/chesscom/skills";
import { analyzeChessComGame, clearReviewCache } from "../lib/chesscom/review";
import { buildShareText } from "../lib/chesscom/share";
import type { EngineManager, ReviewPosition } from "../lib/engine/manager";
import type {
  ChessComGame,
  GameReview,
  PlayerReviewStats,
  ReviewedMove,
} from "../lib/chesscom/types";
import {
  classificationFor,
  type ClassificationKey,
} from "../lib/engine/classify";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.01.01"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]
[TimeControl "600"]
[ECOUrl "https://www.chess.com/openings/Modern-Defense"]
[Termination "Alice won by checkmate"]

1. e4 {[%clk 0:09:57]} e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:50]} Nc6 {[%clk 0:09:52]} 3. Bb5 {[%clk 0:09:40]} a6 {[%clk 0:09:45]} 1-0`;

function makeGame(overrides: Partial<ChessComGame> = {}): ChessComGame {
  return {
    id: "game-1",
    url: "https://www.chess.com/game/live/1",
    pgn: PGN,
    white: { username: "Alice", rating: 1500 },
    black: { username: "Bob", rating: 1600 },
    timeControl: "600",
    timeClass: "rapid",
    rated: true,
    startTime: 1_700_000_000,
    endTime: 1_700_000_300,
    status: "terminee",
    result: "1-0",
    opening: "Modern Defense",
    eco: "https://www.chess.com/openings/Modern-Defense",
    rules: "chess",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Chess.com accuracy", () => {
  it("gives exactly 100 for a perfect move", () => {
    expect(accuracyFromLoss(0)).toBe(100);
    expect(moveAccuracy(0, 0, "w")).toBe(100);
    expect(moveAccuracy(0, -200, "b")).toBe(100);
  });

  it("drops with the loss measured for the side that moved", () => {
    expect(accuracyFromLoss(10)).toBeGreaterThan(60);
    expect(accuracyFromLoss(10)).toBeLessThan(66);
    expect(moveAccuracy(0, -200, "w")).toBeLessThan(100);
    expect(moveAccuracy(0, 200, "w")).toBe(100);
    expect(moveAccuracy(0, -200, "b")).toBe(100);
    expect(moveAccuracy(0, 200, "b")).toBeLessThan(100);
  });

  it("weights the player average and stays in 0–100", () => {
    expect(
      weightedAccuracy([
        { accuracy: 80, weight: 1 },
        { accuracy: 60, weight: 3 },
      ])
    ).toBe(65);
    expect(weightedAccuracy([])).toBe(100);
    expect(accuracyFromLoss(10_000)).toBe(0);
  });

  it("converts centipawn loss from the mover's point of view", () => {
    expect(centipawnLoss(100, -50, "w")).toBe(150);
    expect(centipawnLoss(100, -50, "b")).toBe(0);
    expect(centipawnLoss(-100, 50, "b")).toBe(150);
  });

  it("estimates a monotonic, documented Elo", () => {
    expect(estimateElo(0)).toBe(300);
    expect(estimateElo(100)).toBe(2800);
    expect(estimateElo(80)).toBeGreaterThan(estimateElo(70));
    expect(estimateElo(70)).toBeGreaterThan(estimateElo(60));
  });
});

describe("Chess.com PGN", () => {
  it("parses the opening from ECOUrl", () => {
    expect(openingNameFromUrl("https://www.chess.com/openings/Modern-Defense")).toBe(
      "Modern Defense"
    );
    expect(
      openingNameFromUrl("https://www.chess.com/openings/Modern-Defense-1.e4")
    ).toBe("Modern Defense");
    expect(openingNameFromUrl(undefined)).toBeUndefined();
  });

  it("parses clocks and keeps one snapshot per position", () => {
    expect(parseClock("0:09:47")).toBe(587);
    expect(parseClock("1:02:03.5")).toBe(3723.5);
    expect(parseClock("nope")).toBeNull();
    expect(extractMoveClocks(PGN, 6)).toEqual([597, 598, 590, 592, 580, 585]);
    expect(formatClock(587)).toBe("9:47");
    expect(formatClock(9.5)).toBe("0:09.5");
    expect(formatClock(2.3)).toBe("0:02.3");
    expect(formatClock(0.1)).toBe("0:00.1");
    expect(formatClock(null)).toBe("—");
  });

  it("replays the PGN and attaches real metadata", () => {
    const parsed = parseChessComPgn(makeGame());
    expect(parsed.history).toHaveLength(7);
    expect(parsed.info.white).toBe("Alice");
    expect(parsed.info.black).toBe("Bob");
    expect(parsed.info.whiteElo).toBe(1500);
    expect(parsed.info.blackElo).toBe(1600);
    expect(parsed.openingName).toBe("Modern Defense");
    expect(parsed.firstMoveSan).toBe("e4");
    expect(parsed.hasClocks).toBe(true);
    expect(parsed.initialClock).toEqual({ w: 600, b: 600 });
    expect(parsed.clocks[1]).toEqual({ w: 597, b: 600 });
    expect(parsed.clocks[2]).toEqual({ w: 597, b: 598 });
    expect(initialClocks("600+5", [], parsed.history)).toEqual({ w: 600, b: 600 });
  });

  it("does not invent clocks when the PGN has none", () => {
    const parsed = parseChessComPgn(makeGame({ pgn: PGN.replace(/\s*\{\[%clk [^\]]+\]\}/g, "") }));
    expect(parsed.hasClocks).toBe(false);
    expect(parsed.clocks.every((clock) => clock.w === null && clock.b === null)).toBe(true);
  });

  it("parses headers and clocks from a CRLF PGN", () => {
    const crlf = PGN.replace(/\n/g, "\r\n");
    const parsed = parseChessComPgn(makeGame({ pgn: crlf }));
    expect(parsed.info.white).toBe("Alice");
    expect(parsed.info.black).toBe("Bob");
    expect(parsed.info.whiteElo).toBe(1500);
    expect(parsed.openingName).toBe("Modern Defense");
    expect(parsed.hasClocks).toBe(true);
    expect(extractMoveClocks(crlf, 6)).toEqual([597, 598, 590, 592, 580, 585]);
    expect(parsed.history).toHaveLength(7);
  });

  it("identifies the configured user and formats time controls", () => {
    const game = makeGame();
    expect(userColorForGame(game, "alice")).toBe("w");
    expect(userColorForGame(game, "BOB")).toBe("b");
    expect(userColorForGame(game, "carol")).toBeUndefined();
    expect(userColorForGame(game, "")).toBeUndefined();
    expect(timeControlLabel("600+5")).toBe("10 min + 5 s");
    expect(timeControlLabel("1/86400")).toBe("1 jour/coup");
    expect(timeControlLabel("1/259200")).toBe("3 jours/coup");
    expect(timeControlLabel("1/172800")).toBe("2 jours/coup");
    expect(timeControlLabel("1/7200")).toBe("2 h/coup");
    expect(timeControlLabel("1/1800")).toBe("30 min/coup");
    expect(gameMoveCount(game)).toBe(3);
  });

  it("counts full moves without clock decimals or Black move numbers", () => {
    const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.10.31"]
[White "Hikaru"]
[Black "Sina-Movahed"]
[Result "1-0"]
[ECOUrl "https://www.chess.com/openings/Trompowsky-Attack"]

1. d4 {[%clk 0:03:00]} 1... Nf6 {[%clk 0:03:00]} 2. Bg5 {[%clk 0:02:58.7]} 2... Ne4 {[%clk 0:02:59.1]} 3. Bf4 {[%clk 0:02:57.9]} 3... d5 {[%clk 0:02:58.8]} 1-0`;
    expect(gameMoveCount(makeGame({ pgn }))).toBe(3);
    expect(gameMoveCount(makeGame({ pgn: "" }))).toBe(0);
  });

  it("numbers reviewed moves from the real FEN, including Black-to-move starts", () => {
    const customStart = "4k3/8/8/8/8/8/8/4K3 b - - 0 7";
    const move = { fenBefore: customStart, ply: 1, color: "b" as const };
    expect(moveNumberFor(move)).toBe(7);
    expect(movePrefixFor(move)).toBe("7...");
    expect(moveNumberFor({ fenBefore: START_FEN, ply: 1, color: "w" })).toBe(1);
  });
});

describe("Chess.com API client", () => {
  it("maps 404, 429 and 5xx responses to typed errors", async () => {
    const notFound = new ChessComClient({
      gapMs: 0,
      fetchImpl: async () => new Response("{}", { status: 404 }),
    });
    await expect(notFound.getPlayer("ghost")).rejects.toMatchObject({ code: "not-found" });

    const limited = new ChessComClient({
      gapMs: 0,
      fetchImpl: async () => new Response("{}", { status: 429 }),
    });
    await expect(limited.getCurrentGames("alice")).rejects.toMatchObject({
      code: "rate-limited",
    });

    const down = new ChessComClient({
      gapMs: 0,
      fetchImpl: async () => new Response("{}", { status: 503 }),
    });
    await expect(down.getArchives("alice")).rejects.toMatchObject({ code: "server" });
  });

  it("maps a network failure without leaking the raw error", async () => {
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: async () => {
        throw new TypeError("fetch failed");
      },
    });
    await expect(client.getPlayer("alice")).rejects.toMatchObject({ code: "network" });
    expect(chessComErrorMessage(new ChessComError("network", ""))).toContain("Connexion");
  });

  it("rejects invalid usernames before any request", async () => {
    const fetchImpl = vi.fn();
    const client = new ChessComClient({ gapMs: 0, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(client.getPlayer("bad name!")).rejects.toMatchObject({ code: "invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("loads current games and ignores finished or non-chess games", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        games: [
          {
            url: "https://www.chess.com/game/live/123",
            pgn: PGN,
            time_control: "600",
            time_class: "rapid",
            rated: true,
            start_time: 1_700_000_000,
            white: { username: "Alice", rating: 1500 },
            black: { username: "Bob", rating: 1600 },
          },
          { url: "https://www.chess.com/game/live/456", pgn: PGN, end_time: 1_700_000_300 },
          { url: "https://www.chess.com/game/live/789", pgn: PGN, rules: "chess960" },
        ],
      })
    );
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const games = await client.getCurrentGames("Alice");
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      id: "123",
      status: "en-cours",
      result: "*",
      timeClass: "rapid",
      white: { username: "Alice", rating: 1500 },
    });
  });

  it("maps ongoing daily games whose players are API URLs", async () => {
    const dailyPgn = `[Event "WCGC II 2026-27 R2: Team USA vs Team England - Board 95"]
[Site "Chess.com"]
[Date "2026.10.15"]
[White "Westonknight"]
[Black "erik"]
[Result "*"]
[CurrentPosition "1r4k1/5p1p/2R1p1p1/pp1n4/8/1P1Q3P/q4PP1/3R2K1 w - - 2 29"]
[ECO "A48"]
[ECOUrl "https://www.chess.com/openings/Indian-Game-East-Indian-London-System-3...Bg7-4.e3"]
[WhiteElo "1619"]
[BlackElo "1502"]
[TimeControl "1/259200"]

1. d4 {[%clk 69:37:51]} 1... Nf6 {[%clk 65:40:16]} *`;
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        games: [
          {
            url: "https://www.chess.com/game/daily/1044546360",
            move_by: 1_794_334_585,
            pgn: dailyPgn,
            time_control: "1/259200",
            last_activity: 1_794_075_385,
            rated: true,
            turn: "white",
            fen: "1r4k1/5p1p/2R1p1p1/pp1n4/8/1P1Q3P/q4PP1/3R2K1 w - - 2 29",
            start_time: 1_792_051_449,
            time_class: "daily",
            rules: "chess",
            // Ongoing daily games expose player URLs, not objects.
            white: "https://api.chess.com/pub/player/westonknight",
            black: "https://api.chess.com/pub/player/erik",
          },
        ],
      })
    );
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const games = await client.getCurrentGames("erik");
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      id: "1044546360",
      status: "en-cours",
      result: "*",
      timeClass: "daily",
      turn: "w",
      white: { username: "Westonknight", rating: 1619 },
      black: { username: "erik", rating: 1502 },
    });
    expect(games[0].opening).toContain("Indian Game");
    expect(games[0].moveBy).toBe(1_794_334_585);
    expect(userColorForGame(games[0], "erik")).toBe("b");
    expect(userColorForGame(games[0], "westonknight")).toBe("w");
  });

  it("keeps the months that loaded when one archive month fails", async () => {
    const archives = [
      "https://api.chess.com/pub/player/alice/games/2024/01",
      "https://api.chess.com/pub/player/alice/games/2024/02",
    ];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/games/archives")) return jsonResponse({ archives });
      if (url.endsWith("/2024/01")) {
        return jsonResponse({
          games: [
            {
              url: "https://www.chess.com/game/live/900",
              pgn: PGN,
              end_time: 1_700_000_300,
              time_class: "blitz",
              white: { username: "Alice", rating: 1500, result: "win" },
              black: { username: "Bob", rating: 1600, result: "checkmated" },
            },
          ],
        });
      }
      return new Response("{}", { status: 500 });
    });
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await client.getArchiveSlice("alice", 2);
    expect(result.games).toHaveLength(1);
    expect(result.games[0]).toMatchObject({ id: "900", status: "terminee", result: "1-0" });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("serveurs Chess.com");
  });

  it("filters archive URLs outside the public Chess.com API", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        archives: [
          "https://api.chess.com/pub/player/alice/games/2024/01",
          "https://evil.example/pub/player/alice/games/2024/02",
          "http://api.chess.com/pub/player/alice/games/2024/03",
          "https://user:pass@api.chess.com/pub/player/alice/games/2024/04",
        ],
      })
    );
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.getArchives("alice")).resolves.toEqual([
      "https://api.chess.com/pub/player/alice/games/2024/01",
    ]);
  });

  it("rejects non-HTTPS archive URLs before requesting them", async () => {
    const fetchImpl = vi.fn();
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      client.getMonthGames("http://api.chess.com/pub/player/alice/games/2024/01")
    ).rejects.toMatchObject({ code: "invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sanitizes malformed API shapes and non-string profile fields", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/player/alice")) {
        return jsonResponse({
          username: 42,
          name: "  Alice  ",
          avatar: 7,
          country: "https://api.chess.com/pub/country/FR",
          url: false,
          title: 9,
        });
      }
      if (url.endsWith("/games/archives")) return jsonResponse({ archives: "not-an-array" });
      if (url.endsWith("/games")) return jsonResponse({ games: { nope: true } });
      if (url.endsWith("/2024/01")) {
        return jsonResponse({
          games: [
            {
              pgn: "1. e4 e5 *",
              end_time: 1_700_000_300,
              rules: "chess",
              url: 42,
              eco: 99,
              white: 7,
              black: { username: 5, rating: "high", result: 1 },
              time_control: 5,
              rated: "yes",
            },
          ],
        });
      }
      return jsonResponse(null);
    });
    const client = new ChessComClient({
      gapMs: 0,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.getPlayer("alice")).resolves.toEqual({
      username: "alice",
      name: "Alice",
      avatar: undefined,
      countryCode: "FR",
      url: undefined,
      title: undefined,
    });
    await expect(client.getArchives("alice")).resolves.toEqual([]);
    await expect(client.getCurrentGames("alice")).resolves.toEqual([]);
    const monthGames = await client.getMonthGames(
      "https://api.chess.com/pub/player/alice/games/2024/01"
    );
    expect(monthGames).toHaveLength(1);
    expect(monthGames[0]).toMatchObject({
      id: "Blancs-Noirs-1700000300",
      url: "",
      pgn: "1. e4 e5 *",
      white: { username: "Blancs", rating: undefined },
      black: { username: "Noirs", rating: undefined },
      rated: false,
      timeControl: undefined,
      opening: undefined,
    });
    const nullProfile = new ChessComClient({
      gapMs: 0,
      fetchImpl: (async () => jsonResponse(null)) as unknown as typeof fetch,
    });
    await expect(nullProfile.getPlayer("bob")).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("Chess.com review", () => {
  it("builds the final book explanation with the last-book wording", async () => {
    clearReviewCache();
    const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.01.01"]
[White "Alice"]
[Black "Bob"]
[Result "*"]
[TimeControl "600"]

1. e4 e5 *`;
    const game = makeGame({ id: "book-game", pgn, result: "*", status: "terminee" });
    const reviewPosition = async (options: { fen: string }): Promise<ReviewPosition> => {
      const turn = options.fen.split(" ")[1] === "b" ? ("b" as const) : ("w" as const);
      const best = {
        san: "e4",
        from: "e2",
        to: "e4",
        uci: "e2e4",
        evalCp: 20,
        rank: 1,
        pv: ["e4"],
      };
      return {
        fen: options.fen,
        turn,
        evalCp: 20,
        best,
        top: [best],
        depth: 12,
        nodes: 0,
        timeMs: 0,
      };
    };
    const engine = { reviewPosition } as unknown as EngineManager;
    const review = await analyzeChessComGame(engine, game, {
      depth: 12,
      movetime: 280,
      multipv: 3,
      userElo: 1600,
      userColor: "w",
    });
    expect(review.moves).toHaveLength(2);
    expect(review.moves[0]).toMatchObject({ isBook: true, isLastBook: false });
    expect(review.moves[1]).toMatchObject({ isBook: true, isLastBook: true });
    expect(review.moves[1].explanation.title).toContain("dernier coup théorique");
  });
});

describe("Chess.com coach", () => {
  it("finds an undefended piece without pretending it is deep tactics", () => {
    const hanging = findHangingPiece(
      "4k3/8/8/4r3/8/8/4R3/4K3 w - - 0 1",
      "b"
    );
    expect(hanging).toEqual({ square: "e5", type: "r" });
    expect(findHangingPiece(START_FEN, "w")).toBeNull();
  });

  it("does not flag a defended piece attacked only by the enemy king", () => {
    // White knight e4 defended by the d3 pawn; only the black king attacks it.
    expect(findHangingPiece("8/8/8/4k3/4N3/3P4/8/4K3 w - - 0 1", "w")).toBeNull();
  });

  it("builds a factual book explanation and opening line", () => {
    expect(openingLine("Modern Defense", "e4")).toBe("Modern Defense (1.e4)");
    const explanation = buildCoachExplanation({
      san: "e4",
      color: "w",
      userColor: "w",
      ply: 1,
      classification: classificationFor("book"),
      beforeCp: 20,
      afterCp: 20,
      bestSan: "e4",
      bestFrom: "e2",
      bestTo: "e4",
      playedFrom: "e2",
      playedTo: "e4",
      openingName: "Modern Defense (1.e4)",
      firstMoveSan: "e4",
      isBook: true,
      isLastBook: true,
      isBest: true,
      fenBefore: START_FEN,
      fenAfter: AFTER_E4,
    });
    expect(explanation.title).toContain("dernier coup théorique");
    expect(explanation.short).toContain("Modern Defense");
    expect(explanation.sections.plan.length).toBeGreaterThan(10);
  });

  it("mentions the best alternative after a mistake", () => {
    const explanation = buildCoachExplanation({
      san: "Qh5",
      color: "w",
      userColor: "w",
      ply: 1,
      classification: classificationFor("blunder"),
      beforeCp: 20,
      afterCp: -500,
      bestSan: "Nf3",
      bestFrom: "g1",
      bestTo: "f3",
      playedFrom: "d1",
      playedTo: "h5",
      isBook: false,
      isLastBook: false,
      isBest: false,
      fenBefore: START_FEN,
      fenAfter: AFTER_E4,
    });
    expect(explanation.title).toContain("gaffe");
    expect(explanation.short).toContain("Nf3");
    expect(explanation.facts.join(" ")).toContain("Nf3");
  });

  it("recognises castling even when the SAN carries a check suffix", () => {
    const explanation = buildCoachExplanation({
      san: "O-O+",
      color: "w",
      userColor: "w",
      ply: 6,
      classification: classificationFor("best"),
      beforeCp: 50,
      afterCp: 70,
      bestSan: "O-O+",
      bestFrom: "e1",
      bestTo: "g1",
      playedFrom: "e1",
      playedTo: "g1",
      isBook: false,
      isLastBook: false,
      isBest: true,
      fenBefore: "5k2/8/8/8/8/8/8/4K2R w K - 0 1",
      fenAfter: "5k2/8/8/8/8/8/8/5RK1 b - - 1 1",
    });
    expect(explanation.short).toContain("met le roi à l'abri");
    expect(explanation.short).toContain("tour");
  });
});

const CLASSIFICATION_KEYS: ClassificationKey[] = [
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

function emptyCounts(): Record<ClassificationKey, number> {
  return Object.fromEntries(CLASSIFICATION_KEYS.map((key) => [key, 0])) as Record<
    ClassificationKey,
    number
  >;
}

function stats(color: "w" | "b", accuracy = 88.5): PlayerReviewStats {
  return {
    color,
    accuracy,
    estimatedElo: estimateElo(accuracy),
    averageLossCp: 20,
    moves: 1,
    counts: emptyCounts(),
  };
}

function reviewedMove(overrides: Partial<ReviewedMove> = {}): ReviewedMove {
  return {
    ply: 1,
    san: "e4",
    uci: "e2e4",
    from: "e2",
    to: "e4",
    color: "w",
    fenBefore: START_FEN,
    fenAfter: AFTER_E4,
    classification: classificationFor("blunder"),
    evalBeforeCp: 20,
    evalAfterCp: -400,
    best: {
      san: "Nf3",
      from: "g1",
      to: "f3",
      uci: "g1f3",
      evalCp: 20,
      rank: 1,
      pv: [],
    },
    bestSan: "Nf3",
    bestFrom: "g1",
    bestTo: "f3",
    isBest: false,
    isBook: false,
    isLastBook: false,
    lossCp: 420,
    accuracy: 40,
    clock: { w: 600, b: 600 },
    explanation: {
      title: "e4 est une gaffe",
      short: "La meilleure option était Nf3.",
      detail: "",
      sections: {},
      facts: [],
    },
    ...overrides,
  };
}

function makeReview(overrides: Partial<GameReview> = {}): GameReview {
  return {
    game: makeGame(),
    info: {
      white: "Alice",
      black: "Bob",
      whiteElo: 1500,
      blackElo: 1600,
      result: "1-0",
      date: "2024.01.01",
      imported: true,
    },
    history: [
      { id: "start", san: "Position initiale", fen: START_FEN },
      { id: "e4", san: "e4", fen: AFTER_E4, from: "e2", to: "e4", color: "w" },
    ],
    clocks: [
      { w: 600, b: 600 },
      { w: 597, b: 600 },
    ],
    moves: [reviewedMove()],
    evalSeries: [
      { ply: 0, cp: 20 },
      { ply: 1, cp: -400 },
    ],
    white: stats("w"),
    black: stats("b", 91.2),
    openingName: "Modern Defense",
    depth: 12,
    movetime: 280,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe("Chess.com API rate limiting", () => {
  it("serializes concurrent requests instead of firing them together", async () => {
    const times: number[] = [];
    const fetchImpl = vi.fn(async () => {
      times.push(Date.now());
      return jsonResponse({ username: "alice" });
    });
    const client = new ChessComClient({
      gapMs: 30,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await Promise.all([client.getPlayer("alice"), client.getPlayer("bob")]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(20);
  });

  it("aborts while waiting for its rate-limit slot without calling fetch", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ username: "alice" }));
    const client = new ChessComClient({
      gapMs: 50,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.getPlayer("alice");
    const controller = new AbortController();
    const pending = client.getPlayer("bob", controller.signal);
    setTimeout(() => controller.abort(), 5);
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await client.getPlayer("carol");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("Chess.com share text and skills", () => {
  it("builds a readable summary", () => {
    const text = buildShareText(makeReview());
    expect(text).toContain("Alice (1500) vs Bob (1600)");
    expect(text).toContain("Alice gagne");
    expect(text).toContain("Ouverture : Modern Defense");
    expect(text).toContain("de précision");
    expect(text).toContain("1. e4 — Gaffe");
    expect(text).toContain("Analyse Stockfish");
  });

  it("shows a dash when a side has no rated move", () => {
    const bookOnly: PlayerReviewStats = {
      ...stats("w", 0),
      estimatedElo: 0,
      counts: { ...emptyCounts(), book: 1 },
    };
    const text = buildShareText(makeReview({ white: bookOnly }));
    expect(text).toContain("Blancs : — de précision · Elo estimé — · 1 coup");
    expect(text).not.toContain("0,0 %");
    expect(formatAccuracy(bookOnly)).toBe("—");
    expect(formatEstimatedElo(bookOnly)).toBe("—");
    expect(formatAccuracy(stats("w", 88.5))).toBe("88,5 %");
    expect(formatEstimatedElo(stats("w", 88.5))).toBe(`${estimateElo(88.5)}`);
  });

  it("splits accuracy into opening, middlegame and endgame", () => {
    const endgameFen = "8/8/8/8/8/8/8/R3K2k b - - 0 1";
    const moves: ReviewedMove[] = [];
    for (let ply = 1; ply <= 30; ply += 1) {
      const endgame = ply > 20;
      moves.push(
        reviewedMove({
          ply,
          color: ply % 2 === 1 ? "w" : "b",
          fenBefore: endgame ? endgameFen : START_FEN,
          fenAfter: endgame ? endgameFen : START_FEN,
          accuracy: ply <= 10 ? 90 : endgame ? 50 : 70,
          evalBeforeCp: 0,
          evalAfterCp: 0,
          classification: classificationFor("good"),
          isBook: false,
        })
      );
    }
    const phases = accuracyByPhase(makeReview({ moves }));
    expect(phases.openingEnd).toBe(10);
    expect(phases.endgameStart).toBe(21);
    expect(phases.opening).toBe(90);
    expect(phases.middlegame).toBe(70);
    expect(phases.endgame).toBe(50);
  });
});
