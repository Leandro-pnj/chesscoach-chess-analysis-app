import { Chess, type Move } from "chess.js";

export function uciToMove(fen: string, uci: string): Move | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  try {
    const game = new Chess(fen);
    return game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
  } catch {
    return null;
  }
}

export function uciToSan(fen: string, uci: string): string {
  return uciToMove(fen, uci)?.san ?? uci;
}

/** Convert a UCI PV to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[]): string[] {
  const line: string[] = [];
  try {
    const game = new Chess(fen);
    for (const uci of pv) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
      try {
        const move = game.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        line.push(move.san);
      } catch {
        break;
      }
    }
  } catch {
    return line;
  }
  return line;
}

/** Last legal position reached by a UCI move list. */
export function applyUciLine(fen: string, moves: string[]): string {
  try {
    const game = new Chess(fen);
    for (const uci of moves) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
      try {
        game.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
      } catch {
        break;
      }
    }
    return game.fen();
  } catch {
    return fen;
  }
}

export function formatNodes(nodes: number | undefined): string {
  if (!nodes || nodes <= 0) return "0";
  if (nodes >= 1_000_000_000) return `${(nodes / 1_000_000_000).toFixed(2).replace(".", ",")} Md`;
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(2).replace(".", ",")} M`;
  if (nodes >= 1_000) return `${(nodes / 1_000).toFixed(1).replace(".", ",")} k`;
  return String(nodes);
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}
