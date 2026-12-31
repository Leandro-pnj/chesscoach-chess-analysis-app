import { describe, expect, it } from "vitest";
import {
  UciEngine,
  parseInfoLine,
  parseUciOption,
  scoreToCp,
  type UciTransport,
} from "../lib/engine/uci";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/**
 * Scripted transport: every command is recorded and answered asynchronously,
 * like a real Worker. Tests can override `onCommand` to simulate search
 * results, stop handling or timeouts.
 */
class MockTransport implements UciTransport {
  sent: string[] = [];
  onCommand: (command: string) => void = () => undefined;
  private handlers = new Set<(line: string) => void>();

  send(command: string): void {
    this.sent.push(command);
    setTimeout(() => {
      try {
        this.onCommand(command);
      } catch {
        // The test owns the failure.
      }
    }, 0);
  }

  onLine(handler: (line: string) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(...lines: string[]): void {
    for (const line of lines) {
      for (const handler of this.handlers) handler(line);
    }
  }

  terminate(): void {
    this.handlers.clear();
  }
}

function handshake(transport: MockTransport): void {
  transport.onCommand = (command) => {
    if (command === "uci") {
      transport.emit(
        "id name Mockfish 19",
        "id author Tests",
        "option name UCI_Elo type spin default 1320 min 1320 max 3190",
        "option name MultiPV type spin default 1 min 1 max 500",
        "uciok"
      );
      return;
    }
    if (command === "isready") transport.emit("readyok");
  };
}

describe("UCI parsing", () => {
  it("parses depth, multipv, score, nodes and PV", () => {
    const info = parseInfoLine(
      "info depth 18 seldepth 24 multipv 2 score cp -35 nodes 123456 nps 900000 time 137 pv e2e4 e7e5 g1f3"
    );
    expect(info).not.toBeNull();
    expect(info).toMatchObject({
      depth: 18,
      seldepth: 24,
      multipv: 2,
      scoreCp: -35,
      nodes: 123456,
      nps: 900000,
      timeMs: 137,
    });
    expect(info?.pv).toEqual(["e2e4", "e7e5", "g1f3"]);
  });

  it("parses mate scores and defaults multipv to 1", () => {
    const info = parseInfoLine("info depth 12 score mate -3 nodes 42 pv h7h8q");
    expect(info?.mate).toBe(-3);
    expect(info?.multipv).toBe(1);
    expect(scoreToCp(info!)).toBeLessThan(-90_000);
  });

  it("ignores info string lines and lines without a depth", () => {
    expect(parseInfoLine("info string NNUE evaluation using nn-abc.nnue")).toBeNull();
    expect(parseInfoLine("info currmove e2e4 currmovenumber 1")).toBeNull();
  });

  it("reads the real UCI_Elo bounds from an option line", () => {
    const option = parseUciOption("option name UCI_Elo type spin default 1320 min 1320 max 3190");
    expect(option).toEqual({
      name: "UCI_Elo",
      type: "spin",
      defaultValue: "1320",
      min: 1320,
      max: 3190,
    });
  });
});

describe("UciEngine", () => {
  it("performs the handshake and reads the UCI_Elo range dynamically", async () => {
    const transport = new MockTransport();
    handshake(transport);
    const engine = new UciEngine(transport);
    await engine.start();
    expect(engine.name).toBe("Mockfish 19");
    expect(engine.getEloRange()).toEqual({ min: 1320, max: 3190 });
    expect(transport.sent).toContain("uci");
    expect(transport.sent).toContain("isready");
  });

  it("sends MultiPV, position and parses the best move", async () => {
    const transport = new MockTransport();
    handshake(transport);
    transport.onCommand = (command) => {
      if (command === "uci") {
        transport.emit("id name Mockfish 19", "option name UCI_Elo type spin min 1320 max 3190", "uciok");
      } else if (command === "isready") {
        transport.emit("readyok");
      } else if (command.startsWith("go ")) {
        transport.emit(
          "info depth 10 multipv 1 score cp 24 nodes 900 time 30 pv e2e4 e7e5",
          "bestmove e2e4 ponder e7e5"
        );
      }
    };
    const engine = new UciEngine(transport);
    const result = await engine.analyze({ fen: START_FEN, multipv: 5, movetime: 120 });
    expect(transport.sent).toContain("setoption name MultiPV value 5");
    expect(transport.sent).toContain(`position fen ${START_FEN}`);
    expect(result.bestmove).toBe("e2e4");
    expect(result.ponder).toBe("e7e5");
    expect(result.lines[0]).toMatchObject({ depth: 10, multipv: 1, scoreCp: 24 });
  });

  it("uses `go nodes` for low-level mode and `searchmoves` for exact evaluation", async () => {
    const transport = new MockTransport();
    handshake(transport);
    transport.onCommand = (command) => {
      if (command === "uci") transport.emit("id name Mockfish 19", "uciok");
      else if (command === "isready") transport.emit("readyok");
      else if (command.startsWith("go ")) transport.emit("info depth 6 multipv 1 score cp 8 pv e2e4", "bestmove e2e4");
    };
    const engine = new UciEngine(transport);
    await engine.analyze({ fen: START_FEN, multipv: 8, nodes: 1500, searchmoves: ["e2e4"] });
    const go = transport.sent.find((command) => command.startsWith("go "));
    expect(go).toBe("go nodes 1500 searchmoves e2e4");
  });

  it("combines the adapted depth target with a node budget", async () => {
    const transport = new MockTransport();
    handshake(transport);
    transport.onCommand = (command) => {
      if (command === "uci") transport.emit("id name Mockfish 19", "uciok");
      else if (command === "isready") transport.emit("readyok");
      else if (command.startsWith("go ")) transport.emit("info depth 6 multipv 1 score cp 8 pv e2e4", "bestmove e2e4");
    };
    const engine = new UciEngine(transport);
    await engine.analyze({ fen: START_FEN, multipv: 8, depth: 12, nodes: 1500 });
    const go = transport.sent.find((command) => command.startsWith("go "));
    expect(go).toBe("go depth 12 nodes 1500");
  });

  it("stops a running search and resolves with stopped=true", async () => {
    const transport = new MockTransport();
    handshake(transport);
    transport.onCommand = (command) => {
      if (command === "uci") transport.emit("id name Mockfish 19", "uciok");
      else if (command === "isready") transport.emit("readyok");
      else if (command === "stop") transport.emit("bestmove e2e4");
    };
    const engine = new UciEngine(transport);
    await engine.start();
    const search = engine.analyze({ fen: START_FEN, depth: 30 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(engine.isSearching()).toBe(true);
    await engine.cancel();
    const result = await search;
    expect(transport.sent).toContain("stop");
    expect(result.stopped).toBe(true);
    expect(result.bestmove).toBe("e2e4");
    expect(engine.isSearching()).toBe(false);
  });

  it("drains a timed-out search before sending the next go", async () => {
    const transport = new MockTransport();
    const events: string[] = [];
    let searches = 0;
    transport.onCommand = (command) => {
      if (command === "uci") {
        transport.emit("id name Mockfish 19", "option name MultiPV type spin default 1 min 1 max 500", "uciok");
        return;
      }
      if (command === "isready") {
        transport.emit("readyok");
        return;
      }
      if (command === "stop") {
        events.push("stop");
        setTimeout(() => {
          events.push("old-bestmove");
          transport.emit("bestmove e2e4");
        }, 25);
        return;
      }
      if (command.startsWith("go ")) {
        searches += 1;
        const current = searches;
        events.push(`go${current}`);
        if (current === 1) return; // first search never answers by itself
        setTimeout(() => {
          transport.emit("info depth 8 score cp 12 pv g1f3", "bestmove g1f3");
        }, 0);
      }
    };
    const engine = new UciEngine(transport);
    await engine.start();
    const first = engine.analyze({ fen: START_FEN, movetime: 500, timeoutMs: 10 });
    await expect(first).rejects.toThrow(/interrompue/);
    expect(engine.isSearching()).toBe(true);

    const second = await engine.analyze({ fen: START_FEN, depth: 8, timeoutMs: 1000 });
    expect(second.bestmove).toBe("g1f3");
    expect(events).toContain("old-bestmove");
    expect(events.indexOf("old-bestmove")).toBeLessThan(events.indexOf("go2"));
    expect(engine.isSearching()).toBe(false);
  });
});
