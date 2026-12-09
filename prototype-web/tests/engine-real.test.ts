import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UciEngine, type UciTransport } from "../lib/engine/uci";

/**
 * Real Stockfish 19 Lite WASM, loaded through the `stockfish` package in Node.
 * This test proves that the app's UCI client drives the actual engine: no
 * mocked evaluation, no simulated best move.
 */
const require = createRequire(import.meta.url);
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

interface StockfishInstance {
  postMessage?(command: string): void;
  processCommand?(command: string): void;
  terminate?: () => void;
  listener?: (line: string) => void;
}

class NodeStockfishTransport implements UciTransport {
  private engine: StockfishInstance;
  private handlers = new Set<(line: string) => void>();

  constructor() {
    const init = require("stockfish") as (variant: string) => StockfishInstance;
    this.engine = init("lite-single");
    this.engine.listener = (line: string) => {
      for (const handler of this.handlers) handler(line);
    };
  }

  send(command: string): void {
    // The Node build exposes processCommand; the browser Worker build uses
    // postMessage. Both feed the same UCI command queue.
    if (this.engine.processCommand) this.engine.processCommand(command);
    else this.engine.postMessage?.(command);
  }

  onLine(handler: (line: string) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  terminate(): void {
    this.handlers.clear();
    try {
      this.engine.terminate?.();
    } catch {
      // The WASM module may already be gone.
    }
  }
}

describe("real Stockfish 19 Lite WASM", () => {
  let engine: UciEngine;
  let transport: NodeStockfishTransport;

  beforeAll(async () => {
    transport = new NodeStockfishTransport();
    engine = new UciEngine(transport);
    await engine.start();
  }, 90_000);

  afterAll(async () => {
    // `dispose()` sends "quit", which exits the Node process in the npm
    // wrapper. Stop the search and terminate the WASM instance instead.
    await engine?.cancel();
    transport?.terminate();
  });

  it("identifies itself and exposes the real UCI_Elo range", () => {
    expect(engine.name).toMatch(/Stockfish/);
    expect(engine.getEloRange()).toEqual({ min: 1320, max: 3190 });
  });

  it("returns a real best move and real search statistics", async () => {
    const result = await engine.analyze({ fen: START_FEN, multipv: 1, depth: 8 });
    expect(result.bestmove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    expect(result.lines.length).toBeGreaterThan(0);
    expect(result.lines[0].depth).toBeGreaterThanOrEqual(1);
    expect(result.lines[0].nodes ?? 0).toBeGreaterThan(0);
    expect(result.lines[0].pv.length).toBeGreaterThan(0);
  }, 60_000);

  it("honours MultiPV ≥ 5 for classification", async () => {
    const result = await engine.analyze({ fen: START_FEN, multipv: 5, depth: 6 });
    const multipvValues = new Set(result.lines.map((line) => line.multipv));
    expect(result.lines.length).toBeGreaterThanOrEqual(5);
    expect(multipvValues.size).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it("reads a real mate score and keeps the sign", async () => {
    const mateInOne = await engine.analyze({
      fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
      multipv: 1,
      depth: 8,
    });
    expect(mateInOne.lines[0]?.mate).toBe(1);

    const mated = await engine.analyze({
      fen: "8/8/8/8/8/P4k2/5q2/7K w - - 0 1",
      multipv: 1,
      depth: 8,
    });
    expect(mated.lines[0]?.mate).toBeLessThan(0);
  }, 60_000);

  it("evaluates an exact move with searchmoves", async () => {
    const result = await engine.analyze({
      fen: START_FEN,
      multipv: 1,
      depth: 5,
      searchmoves: ["e2e4"],
    });
    expect(result.bestmove?.startsWith("e2e4")).toBe(true);
    expect(result.lines[0]?.pv[0]).toBe("e2e4");
  }, 60_000);

  it("stops a long search cleanly", async () => {
    const search = engine.analyze({ fen: START_FEN, depth: 30 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    await engine.cancel();
    const result = await search;
    expect(result.stopped).toBe(true);
    expect(result.bestmove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    expect(engine.isSearching()).toBe(false);
  }, 60_000);
});
