import { Chess } from "chess.js";
import { PIECE_LABELS, PIECE_VALUES, type Color, type PieceType } from "../chess";
import type { Classification } from "../engine/classify";
import type { CoachExplanation, CoachSections } from "./types";

export interface CoachContext {
  san: string;
  color: Color;
  userColor: Color;
  ply: number;
  classification: Classification;
  beforeCp: number;
  afterCp: number;
  bestSan: string;
  bestFrom?: string;
  bestTo?: string;
  playedFrom?: string;
  playedTo?: string;
  captured?: PieceType;
  check?: boolean;
  mateBefore?: number;
  mateAfter?: number;
  openingName?: string;
  firstMoveSan?: string;
  isBook: boolean;
  isLastBook: boolean;
  isBest: boolean;
  fenBefore: string;
  fenAfter: string;
  /** Engine principal variation from the position before the move, in SAN. */
  bestPv?: string[];
  /** Opponent's best reply from the position after the move, in SAN. */
  replySan?: string;
  /** Engine principal variation after the move, in SAN (starts with replySan). */
  replyPv?: string[];
  /** Piece captured by the opponent's best reply. */
  replyCaptured?: PieceType;
  /** True when the played move delivered checkmate. */
  isMate?: boolean;
  /** True when the played move sacrifices material. */
  isSacrifice?: boolean;
}

const ARTICLES: Record<PieceType, string> = {
  p: "le",
  n: "le",
  b: "le",
  r: "la",
  q: "la",
  k: "le",
};

function pieceLabel(type: PieceType, color?: Color): string {
  const noun = PIECE_LABELS[type].toLowerCase();
  return `${ARTICLES[type]} ${noun}${color ? ` ${color === "w" ? "blanc" : "noir"}` : ""}`;
}

function pieceAt(fen: string, square?: string): PieceType | null {
  if (!square) return null;
  try {
    const game = new Chess(fen);
    const piece = game.get(square as never);
    return (piece?.type as PieceType | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Signed centipawns as a short human-readable evaluation. */
function formatCp(cp: number): string {
  const rounded = Math.round((cp / 100) * 10) / 10;
  const text = Math.abs(rounded).toFixed(1).replace(".", ",");
  return `${rounded >= 0 ? "+" : "−"}${text}`;
}

/** Centipawn loss as "1,5 pion(s)". */
function pawnsText(cp: number): string {
  const value = Math.abs(cp) / 100;
  return `${value.toFixed(1).replace(".", ",")} pion${value >= 2 ? "s" : ""}`;
}

/**
 * The most valuable own piece that is attacked and either undefended or
 * attacked by a cheaper piece. This is a factual "en prise" signal, not a
 * deep tactical search.
 */
export function findHangingPiece(
  fen: string,
  color: Color
): { square: string; type: PieceType } | null {
  try {
    const game = new Chess(fen);
    const opponent: Color = color === "w" ? "b" : "w";
    let worst: { square: string; type: PieceType; value: number } | null = null;
    for (const row of game.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== color || piece.type === "k") continue;
        const square = piece.square;
        const attackers = game.attackers(square, opponent);
        if (!attackers.length) continue;
        const defenders = game.attackers(square, color);
        const value = PIECE_VALUES[piece.type as PieceType];
        const cheapestAttacker = attackers.reduce((min, from) => {
          const attacker = game.get(from);
          // An enemy king cannot win a defended piece.
          if (!attacker || attacker.type === "k") return min;
          const attackerValue = PIECE_VALUES[attacker.type as PieceType];
          return Math.min(min, attackerValue);
        }, 10000);
        const exposed = defenders.length === 0 || cheapestAttacker < value;
        if (exposed && (!worst || value > worst.value)) {
          worst = { square, type: piece.type as PieceType, value };
        }
      }
    }
    return worst ? { square: worst.square, type: worst.type } : null;
  } catch {
    return null;
  }
}

/**
 * A concrete, winning threat available to the side that is about to move:
 * mate in one, or a capture of a piece worth at least a knight that is not
 * adequately defended. A legal check is *not* a threat by itself — reporting
 * every possible check was the source of the generic "un échec est
 * disponible" text that appeared in almost every position.
 */
export function immediateThreat(fen: string, sideToMove: Color): string | null {
  try {
    const game = new Chess(fen);
    if (game.turn() !== sideToMove) return null;
    const moves = game.moves({ verbose: true });

    // Mate in one is always worth reporting.
    for (const move of moves) {
      const probe = new Chess(fen);
      const played = probe.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      });
      if (played && probe.isCheckmate()) return "Un mat en un coup est disponible.";
    }

    // A capture only counts as a threat when it actually wins material:
    // the captured piece is undefended, or the attacker is cheaper.
    for (const move of moves) {
      const probe = new Chess(fen);
      const played = probe.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      });
      if (!played || !played.captured) continue;
      const capturedValue = PIECE_VALUES[played.captured as PieceType];
      if (capturedValue < 300) continue;
      const opponent: Color = sideToMove === "w" ? "b" : "w";
      const defenders = probe.attackers(played.to as never, opponent);
      const attacker = probe.get(played.to as never);
      const attackerValue = attacker
        ? PIECE_VALUES[attacker.type as PieceType]
        : Number.POSITIVE_INFINITY;
      if (defenders.length === 0 || attackerValue < capturedValue) {
        return `Une capture de ${pieceLabel(played.captured as PieceType)} est disponible.`;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function planForMove(ctx: CoachContext): string {
  const moved = pieceAt(ctx.fenBefore, ctx.playedFrom);
  const destination = ctx.playedTo ?? "";
  const central = ["d4", "e4", "d5", "e5", "c4", "c5", "f4", "f5"].includes(destination);
  if (!moved) return "Ce coup modifie la structure de la position.";
  const opponent: Color = ctx.color === "w" ? "b" : "w";
  const captureNote = ctx.captured
    ? ` Il gagne ${pieceLabel(ctx.captured, opponent)}.`
    : "";
  if (moved === "k") {
    const castlingSan = ctx.san.replace(/[+#]$/, "");
    if (castlingSan === "O-O" || castlingSan === "O-O-O") {
      return "Ce coup met le roi à l'abri et active la tour.";
    }
    return "Ce coup déplace le roi vers une case plus sûre.";
  }
  if (moved === "p") {
    if (ctx.san.includes("=")) return "Ce pion est promu et devient une pièce majeure.";
    if (central) {
      return destination === "e4" || destination === "d4" || destination === "e5" || destination === "d5"
        ? "Ce coup occupe le centre et ouvre des lignes pour les pièces."
        : "Ce coup agrandit l'espace au centre et prépare le développement.";
    }
    return `Ce coup avance le pion en ${destination} pour gagner de l'espace ou préparer une poussée.`;
  }
  if (moved === "n") {
    return `Ce coup développe le cavalier en ${destination}, d'où il contrôle le centre.${captureNote}`;
  }
  if (moved === "b") {
    return `Ce coup développe le fou en ${destination} et vise une diagonale utile.${captureNote}`;
  }
  if (moved === "r") {
    return `Ce coup active la tour en ${destination}, sur une colonne plus ouverte.${captureNote}`;
  }
  if (moved === "q") {
    return `Ce coup active la dame en ${destination} et crée de nouvelles menaces.${captureNote}`;
  }
  return "Ce coup améliore la coordination des pièces.";
}

function titleFor(ctx: CoachContext): string {
  const { san, classification, isBook, isLastBook } = ctx;
  if (isBook) return `${san} est ${isLastBook ? "le dernier coup théorique" : "un coup théorique"}`;
  switch (classification.key) {
    case "brilliant":
      return `${san} est brillant`;
    case "great":
      return `${san} est excellent`;
    case "best":
      return `${san} est le mieux`;
    case "excellent":
      return `${san} est très bien`;
    case "good":
      return `${san} est bon`;
    case "inaccuracy":
      return `${san} est une imprécision`;
    case "mistake":
      return `${san} est une erreur`;
    case "blunder":
      return `${san} est une gaffe`;
    case "missed":
      return `${san} manque une occasion`;
    default:
      return `${san} est analysé`;
  }
}

function shortFor(
  ctx: CoachContext,
  plan: string,
  hanging: { square: string; type: PieceType } | null
): string {
  const isUser = ctx.color === ctx.userColor;
  const bestIsCapture = ctx.bestSan.includes("x");
  if (ctx.isBook) {
    return ctx.openingName
      ? `Cette ligne appartient à la théorie de l'ouverture ${ctx.openingName}.`
      : "Ce coup reste dans la théorie de l'ouverture.";
  }
  if (ctx.classification.key === "best") {
    return plan;
  }
  if (ctx.classification.key === "great" || ctx.classification.key === "brilliant") {
    return isUser
      ? "Vous avez trouvé l'un des meilleurs coups de la position."
      : "Votre adversaire a trouvé l'un des meilleurs coups de la position.";
  }
  if (ctx.classification.key === "excellent" || ctx.classification.key === "good") {
    return isUser
      ? "Un coup solide, très proche de la meilleure option."
      : "Votre adversaire a joué l'un des meilleurs coups dans cette position.";
  }
  if (ctx.classification.key === "missed") {
    return `Une occasion gagnante était disponible avec ${ctx.bestSan}.`;
  }
  if (ctx.classification.key === "inaccuracy") {
    return `Le coup est jouable, mais ${ctx.bestSan} était plus précis.`;
  }
  if (ctx.captured && !bestIsCapture) {
    return `Sa meilleure option était de ne pas échanger ${pieceLabel(
      ctx.captured,
      ctx.color === "w" ? "b" : "w"
    )}.`;
  }
  if (hanging) {
    return `Après ce coup, ${pieceLabel(hanging.type, ctx.color)} se retrouve en prise.`;
  }
  if (ctx.classification.key === "blunder") {
    return `La position se dégrade nettement ; ${ctx.bestSan} était la meilleure option.`;
  }
  return `La meilleure option était ${ctx.bestSan}.`;
}

/**
 * Describe what the opponent can actually do in the position reached after the
 * played move. Prefers the engine's real reply and principal variation; only
 * falls back to a shallow material scan when no engine line is available.
 */
function threatFor(ctx: CoachContext): string {
  const opponent: Color = ctx.color === "w" ? "b" : "w";
  // `mateAfter` is stored from White's point of view; convert it to the
  // opponent's point of view to know whether *they* have a forced mate.
  const mateForOpponent =
    ctx.mateAfter === undefined
      ? undefined
      : opponent === "w"
        ? ctx.mateAfter
        : -ctx.mateAfter;

  if (mateForOpponent !== undefined && mateForOpponent > 0) {
    const distance = Math.abs(mateForOpponent);
    return `L'adversaire mate de force en ${distance} coup${distance > 1 ? "s" : ""}${
      ctx.replySan ? ` (${ctx.replySan}…)` : ""
    }.`;
  }

  if (ctx.replySan) {
    if (ctx.replySan.includes("#")) {
      return `L'adversaire a un mat en un coup : ${ctx.replySan}.`;
    }
    if (ctx.replyCaptured) {
      return `L'adversaire menace de prendre ${pieceLabel(
        ctx.replyCaptured,
        ctx.color
      )} avec ${ctx.replySan}.`;
    }
    if (ctx.replySan.includes("+")) {
      return `L'adversaire peut donner échec avec ${ctx.replySan}.`;
    }
    const followUp = ctx.replyPv && ctx.replyPv.length > 1 ? ctx.replyPv[1] : null;
    if (followUp) {
      return `Pas de menace tactique immédiate ; le moteur prévoit ${ctx.replySan} puis ${followUp}.`;
    }
    return `Pas de menace tactique immédiate ; l'adversaire jouera probablement ${ctx.replySan}.`;
  }

  const fallback = immediateThreat(ctx.fenAfter, opponent);
  return fallback ?? "Pas de menace tactique immédiate dans cette position.";
}

/** Describe the concrete tactical content of the move that was actually played. */
function tacticFor(ctx: CoachContext): string {
  const opponent: Color = ctx.color === "w" ? "b" : "w";
  const parts: string[] = [];
  // Mate distances are stored from White's point of view.
  const mateBeforeMover =
    ctx.mateBefore === undefined ? undefined : ctx.color === "w" ? ctx.mateBefore : -ctx.mateBefore;
  const mateAfterMover =
    ctx.mateAfter === undefined ? undefined : ctx.color === "w" ? ctx.mateAfter : -ctx.mateAfter;

  if (ctx.isMate || ctx.san.includes("#")) {
    parts.push("Ce coup est échec et mat : la partie est terminée.");
  } else if (ctx.captured) {
    parts.push(
      `Ce coup capture ${pieceLabel(ctx.captured, opponent)}${ctx.check ? " avec échec" : ""}.`
    );
  } else if (ctx.check) {
    parts.push("Ce coup donne échec au roi adverse.");
  }

  if (
    mateBeforeMover !== undefined &&
    mateBeforeMover > 0 &&
    !(mateAfterMover !== undefined && mateAfterMover > 0)
  ) {
    const distance = Math.abs(mateBeforeMover);
    parts.push(
      `Un mat forcé en ${distance} coup${distance > 1 ? "s" : ""} était disponible avant le coup.`
    );
  } else if (mateAfterMover !== undefined && mateAfterMover > 0) {
    const distance = Math.abs(mateAfterMover);
    parts.push(`Le mat reste forcé en ${distance} coup${distance > 1 ? "s" : ""}.`);
  } else if (mateAfterMover !== undefined && mateAfterMover < 0) {
    const distance = Math.abs(mateAfterMover);
    parts.push(
      `L'adversaire dispose maintenant d'un mat forcé en ${distance} coup${distance > 1 ? "s" : ""}.`
    );
  }

  if (ctx.isSacrifice) {
    parts.push("Le coup sacrifie du matériel pour garder l'initiative.");
  }

  if (!parts.length) {
    const pv = ctx.bestPv ?? [];
    if (pv.length >= 3) {
      parts.push(`La ligne principale du moteur est ${pv.slice(0, 3).join(" ")}.`);
    } else if (pv.length === 2) {
      parts.push(`Le moteur prévoit la suite ${pv.join(" ")}.`);
    } else {
      parts.push("Aucune tactique immédiate : le coup est positionnel.");
    }
  }

  return parts.join(" ");
}

function sectionsFor(
  ctx: CoachContext,
  plan: string,
  hanging: { square: string; type: PieceType } | null
): CoachSections {
  return {
    threat: threatFor(ctx),
    hanging: hanging
      ? `${pieceLabel(hanging.type, ctx.color)} en ${hanging.square} est attaqué et insuffisamment défendu.`
      : "Aucune pièce importante n'est laissée en prise.",
    tactic: tacticFor(ctx),
    plan,
  };
}

/**
 * Build the coach bubble and the detailed "Expliquer" content from facts
 * only: captures, checks, mates, material, hanging pieces, engine evaluation,
 * best alternative and opening name. No cloud call, no language model.
 */
export function buildCoachExplanation(ctx: CoachContext): CoachExplanation {
  const plan = planForMove(ctx);
  const hanging = findHangingPiece(ctx.fenAfter, ctx.color);
  const sections = sectionsFor(ctx, plan, hanging);
  const short = shortFor(ctx, plan, hanging);
  const facts = [short];
  if (ctx.openingName && ctx.isBook) facts.push(`Ouverture : ${ctx.openingName}.`);
  // Concrete evaluation swing, from the mover's point of view. Mate scores
  // (±100000) are handled by the mate sentences, not by this number.
  if (Math.abs(ctx.beforeCp) < 90_000 && Math.abs(ctx.afterCp) < 90_000) {
    const moverBefore = ctx.color === "w" ? ctx.beforeCp : -ctx.beforeCp;
    const moverAfter = ctx.color === "w" ? ctx.afterCp : -ctx.afterCp;
    const loss = moverBefore - moverAfter;
    if (loss >= 50) {
      facts.push(
        `Évaluation : ${formatCp(moverBefore)} → ${formatCp(moverAfter)}, soit ${pawnsText(loss)} de perdu.`
      );
    }
  }
  if (ctx.bestSan && !ctx.isBest) facts.push(`Meilleur coup du moteur : ${ctx.bestSan}.`);
  if (ctx.bestPv && ctx.bestPv.length >= 2) {
    facts.push(`Ligne du moteur : ${ctx.bestPv.slice(0, 4).join(" ")}.`);
  }
  if (ctx.replySan) {
    facts.push(`Meilleure réponse adverse : ${ctx.replySan}.`);
  }
  if (ctx.classification.detail) facts.push(ctx.classification.detail);
  const detail = [
    `Menace : ${sections.threat}`,
    `Pièce en prise : ${sections.hanging}`,
    `Tactique : ${sections.tactic}`,
    `Plan : ${sections.plan}`,
  ].join(" ");
  return {
    title: titleFor(ctx),
    short,
    detail,
    sections,
    facts,
  };
}

/** Human-readable opening line shown under a book move. */
export function openingLine(openingName?: string, firstMoveSan?: string): string | undefined {
  if (!openingName) return undefined;
  if (!firstMoveSan) return openingName;
  return `${openingName} with 1.${firstMoveSan}`;
}
