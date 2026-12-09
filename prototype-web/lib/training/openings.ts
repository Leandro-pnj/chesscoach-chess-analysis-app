import { Chess } from "chess.js";
import type { Color } from "../chess";

export interface OpeningLine {
  id: string;
  name: string;
  family: string;
  description: string;
  /** Side the player trains. The other side is played automatically. */
  userColor: Color;
  /** SAN moves from the initial position. */
  moves: string[];
}

export interface OpeningStep {
  san: string;
  from: string;
  to: string;
  promotion?: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
}

/**
 * Replay a line with chess.js and return every move with its position. Throws
 * when a SAN move is illegal: the lines are curated data and must be valid.
 */
export function openingSteps(line: OpeningLine): OpeningStep[] {
  const game = new Chess();
  const steps: OpeningStep[] = [];
  for (const san of line.moves) {
    const fenBefore = game.fen();
    const move = game.move(san);
    if (!move) {
      throw new Error(`Coup illégal « ${san} » dans la ligne ${line.name}.`);
    }
    steps.push({
      san: move.san,
      from: move.from,
      to: move.to,
      promotion: move.promotion,
      color: move.color as Color,
      fenBefore,
      fenAfter: game.fen(),
    });
  }
  return steps;
}

/**
 * Curated opening lines. Each move is a real, legal theoretical move; the
 * trainer never generates an opponent reply, it replays the line.
 */
export const OPENING_LINES: OpeningLine[] = [
  {
    id: "italian-giuoco-piano",
    name: "Italienne – Giuoco Piano",
    family: "1. e4 e5",
    description:
      "Développement classique : le fou sort en c4, puis les Blancs préparent d4 pour ouvrir le centre.",
    userColor: "w",
    moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d4", "exd4", "cxd4", "Bb4+", "Nc3"],
  },
  {
    id: "spanish-closed",
    name: "Espagnole – variante fermée",
    family: "1. e4 e5",
    description:
      "La partie espagnole : pression sur e5, puis construction d'un centre solide avec c3 et d6.",
    userColor: "w",
    moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "d6", "c3", "O-O"],
  },
  {
    id: "sicilian-najdorf",
    name: "Sicilienne – Najdorf",
    family: "1. e4 c5",
    description:
      "La Najdorf côté Noirs : c5, d6, l'échange en d4, puis le développement du cavalier en f6 et le coup a6.",
    userColor: "b",
    moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"],
  },
  {
    id: "french-advance",
    name: "Française – avance",
    family: "1. e4 e6",
    description:
      "La Française avec e5 : les Blancs gagnent de l'espace et soutiennent le pion avancé par c3 et Nf3.",
    userColor: "w",
    moves: ["e4", "e6", "d4", "d5", "e5", "c5", "c3", "Nc6", "Nf3", "Qb6"],
  },
  {
    id: "caro-kann-classical",
    name: "Caro-Kann – classique",
    family: "1. e4 c6",
    description:
      "La Caro-Kann classique : après l'échange en e4, le fou noir sort en f5 et les Blancs jouent h4.",
    userColor: "w",
    moves: ["e4", "c6", "d4", "d5", "Nc3", "dxe4", "Nxe4", "Bf5", "Ng3", "Bg6", "h4", "h6"],
  },
  {
    id: "qgd-classical",
    name: "Gambit dame refusé",
    family: "1. d4 d5",
    description:
      "Le Gambit dame refusé : les Blancs développent le fou en g5 et maintiennent la pression sur d5.",
    userColor: "w",
    moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7", "e3", "O-O", "Nf3"],
  },
  {
    id: "london-system",
    name: "Système Londres",
    family: "1. d4 d5",
    description:
      "Le système Londres : le fou sort en f4 avant e3, puis les Blancs construisent un centre solide avec c3.",
    userColor: "w",
    moves: ["d4", "d5", "Nf3", "Nf6", "Bf4", "e6", "e3", "c5", "c3", "Nc6"],
  },
  {
    id: "kings-indian-classical",
    name: "Indienne du roi – classique",
    family: "1. d4 Nf6",
    description:
      "L'Indienne du roi côté Noirs : le fou en g7, le roque et la pression sur le centre blanc.",
    userColor: "b",
    moves: ["d4", "Nf6", "c4", "g6", "Nc3", "Bg7", "e4", "d6", "Nf3", "O-O"],
  },
  {
    id: "scandinavian",
    name: "Scandinave",
    family: "1. e4 d5",
    description:
      "La Scandinave : les Noirs échangent en d5, sortent la dame en a5 et développent leurs pièces.",
    userColor: "b",
    moves: ["e4", "d5", "exd5", "Qxd5", "Nc3", "Qa5", "d4", "Nf6", "Nf3", "c6"],
  },
];

/** Number of moves the player has to find in a line. */
export function userMoveCount(line: OpeningLine): number {
  return line.moves.filter((_, index) => {
    // The side to move alternates, starting with White.
    const color: Color = index % 2 === 0 ? "w" : "b";
    return color === line.userColor;
  }).length;
}
