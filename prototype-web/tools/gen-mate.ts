import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { UciEngine, type UciTransport } from "../lib/engine/uci";
import { opponentInCheck } from "../lib/training/mate";

const require = createRequire(import.meta.url);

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

const FILES = "abcdefgh";

function randomSquare(random: () => number): string {
  return `${FILES[Math.floor(random() * 8)]}${1 + Math.floor(random() * 8)}`;
}

function fileOf(square: string): number {
  return square.charCodeAt(0) - 97;
}

function rankOf(square: string): number {
  return Number(square[1]) - 1;
}

function adjacent(a: string, b: string): boolean {
  return Math.abs(fileOf(a) - fileOf(b)) <= 1 && Math.abs(rankOf(a) - rankOf(b)) <= 1;
}

function buildFen(
  whiteKing: string,
  blackKing: string,
  pieces: Array<{ piece: "q" | "r"; square: string }>
): string {
  const board: string[][] = Array.from({ length: 8 }, () => Array(8).fill(""));
  board[rankOf(whiteKing)][fileOf(whiteKing)] = "K";
  board[rankOf(blackKing)][fileOf(blackKing)] = "k";
  for (const { piece, square } of pieces) {
    board[rankOf(square)][fileOf(square)] = piece.toUpperCase();
  }
  const rows = board
    .slice()
    .reverse()
    .map((row) => {
      let text = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty += 1;
          continue;
        }
        if (empty) {
          text += empty;
          empty = 0;
        }
        text += cell;
      }
      if (empty) text += empty;
      return text;
    });
  return `${rows.join("/")} w - - 0 1`;
}

interface MateMove {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
}

interface PoolPuzzle {
  id: string;
  fen: string;
  moves: 3 | 4;
  solution: MateMove;
  line: MateMove[];
  material: "Dame" | "Tour" | "Deux tours" | "Dame et tour";
}

const materials: Array<{ label: PoolPuzzle["material"]; pieces: Array<"q" | "r"> }> = [
  { label: "Dame", pieces: ["q"] },
  { label: "Tour", pieces: ["r"] },
  { label: "Deux tours", pieces: ["r", "r"] },
  { label: "Dame et tour", pieces: ["q", "r"] },
];

function randomFen(random: () => number): string | null {
  const material = materials[Math.floor(random() * materials.length)];
  const whiteKing = randomSquare(random);
  const blackKing = randomSquare(random);
  if (whiteKing === blackKing || adjacent(whiteKing, blackKing)) return null;
  const used = new Set([whiteKing, blackKing]);
  const pieces: Array<{ piece: "q" | "r"; square: string }> = [];
  for (const piece of material.pieces) {
    let square = randomSquare(random);
    let guard = 0;
    while (used.has(square) && guard < 40) {
      square = randomSquare(random);
      guard += 1;
    }
    if (used.has(square)) return null;
    // Keep the piece out of the lone king's immediate reach so the position is
    // clearly winning and cannot be refuted by a one-move capture.
    if (adjacent(square, blackKing)) return null;
    used.add(square);
    pieces.push({ piece, square });
  }
  const fen = buildFen(whiteKing, blackKing, pieces);
  const game = new Chess(fen);
  if (game.isCheck()) return null;
  if (opponentInCheck(fen)) return null;
  return fen;
}

function replayLine(fen: string, pv: string[]): MateMove[] | null {
  const game = new Chess(fen);
  const line: MateMove[] = [];
  for (const uci of pv) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    try {
      const move = game.move({ from, to, promotion });
      line.push({ from, to, promotion, san: move.san, uci });
    } catch {
      return null;
    }
  }
  if (!game.isCheckmate()) return null;
  return line;
}

async function main() {
  const transport = new NodeStockfishTransport();
  const engine = new UciEngine(transport);
  await engine.start();

  const target = Number(process.argv[2] ?? 3) as 3 | 4;
  const wanted = Number(process.argv[3] ?? 6);
  const random = Math.random;
  const seen = new Set<string>();
  const puzzles: PoolPuzzle[] = [];
  let attempts = 0;

  while (puzzles.length < wanted && attempts < 4000) {
    attempts += 1;
    const fen = randomFen(random);
    if (!fen || seen.has(fen)) continue;
    seen.add(fen);
    const result = await engine.analyze({ fen, depth: 18, multipv: 1 });
    const info = result.lines[0];
    if (!info || info.mate !== target) continue;
    const line = replayLine(fen, info.pv);
    if (!line) continue;
    // A mate in N must have exactly N attacker moves: A,D,A,...,A.
    if (line.length !== target * 2 - 1) continue;
    const material = materials.find((entry) => {
      const board = fen.split(" ")[0];
      const whitePieces = board.replace(/[^A-Z]/g, "");
      return whitePieces === "K" + entry.pieces.map((piece) => piece.toUpperCase()).join("");
    });
    if (!material) continue;
    puzzles.push({
      id: `${target}-${fen}`,
      fen,
      moves: target,
      solution: line[0],
      line,
      material: material.label,
    });
    console.log(
      `found ${puzzles.length}/${wanted} mate in ${target} after ${attempts} attempts: ${fen}`
    );
  }

  writeFileSync(
    `tools/mate-pool-${target}.json`,
    JSON.stringify({ puzzles }, null, 2),
    "utf8"
  );
  console.log(`wrote ${puzzles.length} puzzles to tools/mate-pool-${target}.json`);
  await engine.cancel();
  transport.terminate();
}

await main();
