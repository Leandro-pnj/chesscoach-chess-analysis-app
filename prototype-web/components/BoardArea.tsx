import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  Flag,
  FlipVertical2,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import {
  capturedMaterialValue,
  mateToWhitePov,
  positionKey,
  terminalPosition,
  positionLabel,
  type Analysis,
  type Color,
  type HistoryEntry,
  type PieceType,
  type PlayedMoveFeedback,
} from "../lib/chess";
import type { Classification } from "../lib/engine/classify";
import type { GameInfo } from "../lib/game";
import { copyText } from "../lib/platform";
import ChessBoard from "./ChessBoard";
import { ClassificationBadge } from "./ClassificationBadge";
import { Avatar, EvalBar, Tag } from "./ui";

interface BoardAreaProps {
  fen: string;
  analysis: Analysis | null;
  game: GameInfo;
  classification?: Classification | null;
  moveFeedback?: PlayedMoveFeedback | null;
  orientation: Color;
  userColor: Color;
  onFlip: () => void;
  selectedSquare: string | null;
  targets: string[];
  onSquareClick: (square: string) => void;
  onPieceDrop?: (from: string, to: string) => void;
  showArrows: boolean;
  showCoordinates: boolean;
  onToggleArrows: () => void;
  history: HistoryEntry[];
  historyIndex: number;
  onNavigateHistory: (index: number) => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
  /** Opens the FEN editor with the current position pre-filled. */
  onEditFen: () => void;
  sourceLabel: string;
  lastMove?: { from?: string; to?: string } | null;
  animationsEnabled?: boolean;
}

function CapturedPieces({ pieces, color }: { pieces: PieceType[]; color: "w" | "b" }) {
  if (!pieces.length) return null;
  const value = capturedMaterialValue(pieces);
  return (
    <div className="ml-1 flex -space-x-1.5 opacity-75">
      {pieces.map((piece, index) => (
        <img
          key={`${piece}-${index}`}
          src={`/pieces/${color}${piece.toUpperCase()}.svg`}
          alt=""
          className="h-[13px] w-[13px] drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)]"
        />
      ))}
      <span
        className="ml-2.5 self-center font-mono text-[9.5px] text-[#65766d]"
        title={`Valeur du matériel capturé : ${value} point${value > 1 ? "s" : ""}`}
      >
        +{value}
      </span>
    </div>
  );
}

function PlayerRow({
  color,
  name,
  elo,
  clock,
  captured,
  active,
  isYou,
}: {
  color: "w" | "b";
  name: string;
  elo?: number;
  clock: string;
  captured: PieceType[];
  active?: boolean;
  isYou?: boolean;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || (color === "w" ? "WB" : "NB");
  return (
    <div className="flex h-[32px] items-center justify-between gap-2 px-0.5">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar initials={initials} dark={color === "b"} size={26} ring={isYou} />
        <span className="truncate text-[11px] font-bold text-[#dbe6e0]">{name}</span>
        {isYou && (
          <Tag tone="green" className="!px-1.5 !py-[2px] !text-[9.5px]">
            Vous
          </Tag>
        )}
        {elo !== undefined && <span className="font-mono text-[9px] text-[#75877d]">({elo.toLocaleString("fr-FR")})</span>}
        <CapturedPieces pieces={captured} color={color === "b" ? "w" : "b"} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {active && (
          <span className="hidden items-center gap-1 rounded border border-[#315244] bg-[#13251c] px-1.5 py-[2px] text-[9.5px] font-semibold text-[#84cfa8] sm:flex">
            <span className="pulse-dot h-1 w-1 rounded-full bg-[#65e6a4]" /> Au trait
          </span>
        )}
        <span
          className={`flex h-[23px] min-w-[54px] items-center justify-center gap-1 rounded-[5px] border px-1.5 font-mono text-[10px] font-semibold ${
            active
              ? "border-[#4c7c64] bg-[#182b22] text-[#daf4e6]"
              : "border-[#2a363c] bg-[#11191d] text-[#9eafa6]"
          }`}
          title="Horloge non fournie par l'import · cadence de la partie"
        >
          <Clock3 size={9} className={active ? "text-[#79d5a3]" : "text-[#65776e]"} />
          {clock}
        </span>
      </div>
    </div>
  );
}

export default function BoardArea({
  fen,
  analysis,
  game,
  classification,
  moveFeedback,
  orientation,
  userColor,
  onFlip,
  selectedSquare,
  targets,
  onSquareClick,
  onPieceDrop,
  showArrows,
  showCoordinates,
  onToggleArrows,
  history,
  historyIndex,
  onNavigateHistory,
  onNotify,
  onEditFen,
  sourceLabel,
  lastMove: providedLastMove,
  animationsEnabled = true,
}: BoardAreaProps) {
  const top = orientation === "w" ? "b" : "w";
  const bottom = orientation === "w" ? "w" : "b";
  const capturedBy = (color: Color): PieceType[] => {
    const list: PieceType[] = [];
    for (let index = 1; index <= historyIndex; index += 1) {
      const entry = history[index];
      if (entry?.color === color && entry.captured) list.push(entry.captured);
    }
    return list;
  };
  const playerFor = (color: Color) => ({
    name: color === "w" ? game.white : game.black,
    elo: color === "w" ? game.whiteElo : game.blackElo,
    clock: game.timeControl ?? "—",
    captured: capturedBy(color),
    isYou: color === userColor,
  });
  const last = history[historyIndex];
  const lastMove = providedLastMove ?? (last?.from && last?.to ? { from: last.from, to: last.to } : null);
  const activeTurn = fen.split(" ")[1] === "w" ? "w" : "b";
  const currentMoveLabel = last && historyIndex > 0 ? last.san : "Position initiale";
  // The analysis only describes the position it was run on. Anything else —
  // a previous ply, a fresh FEN, a cancelled search — must not be drawn as if
  // it were the verdict for the position on the board.
  const positionAnalysis =
    analysis && positionKey(analysis.fen) === positionKey(fen) ? analysis : null;
  const terminal = terminalPosition(fen);
  const barCp = positionAnalysis
    ? positionAnalysis.evalCp
    : terminal === "checkmate"
      ? activeTurn === "w"
        ? -100_000
        : 100_000
      : terminal
        ? 0
        : null;
  const barMate = positionAnalysis
    ? mateToWhitePov(positionAnalysis.best.mate, positionAnalysis.turn)
    : terminal === "checkmate"
      ? 0
      : undefined;

  return (
    <section className="panel rounded-xl px-3 pb-2 pt-2">
      <div className="mx-auto w-full max-w-[540px]">
        <PlayerRow color={top} {...playerFor(top)} active={activeTurn === top} />
      </div>

      <div className="mx-auto flex w-full max-w-[540px] items-stretch justify-center gap-2">
        <EvalBar
          cp={barCp}
          mate={barMate}
          bottomColor={orientation}
          turn={activeTurn}
          className="w-[23px] shrink-0 py-0.5"
        />
        <div className="board-size relative min-w-0 flex-1">
          <ChessBoard
            fen={fen}
            orientation={orientation}
            onSquareClick={onSquareClick}
            selectedSquare={selectedSquare}
            targets={targets}
            bestMove={showArrows ? positionAnalysis?.best ?? null : null}
            adaptedMove={showArrows ? positionAnalysis?.adapted ?? null : null}
            bestClassification={showArrows ? positionAnalysis?.best.classification ?? null : null}
            adaptedClassification={showArrows ? positionAnalysis?.adapted.classification ?? null : null}
            lastMove={lastMove}
            showCoordinates={showCoordinates}
            animationsEnabled={animationsEnabled}
            onPieceDrop={onPieceDrop}
          />
          {moveFeedback && (
            <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex justify-center">
              <div
                className="animate-fade-up flex max-w-full items-center gap-2 rounded-lg border bg-[#08110d] px-2.5 py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
                style={{ borderColor: moveFeedback.classification.border }}
                role="status"
                aria-live="polite"
              >
                <span className="hidden text-[9.5px] font-bold text-[#7d9187] sm:inline">
                  Coup joué
                </span>
                <ClassificationBadge classification={moveFeedback.classification} showLabel />
                <span className="font-mono text-[10px] font-semibold text-[#dbe6e0]">
                  {moveFeedback.san}
                </span>
                {moveFeedback.color && (
                  <span className="hidden text-[9.5px] font-semibold text-[#7d9086] sm:inline">
                    {moveFeedback.color === "w" ? "Blancs" : "Noirs"}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto mt-0.5 w-full max-w-[540px]">
        <PlayerRow color={bottom} {...playerFor(bottom)} active={activeTurn === bottom} />
      </div>

      <div className="mx-auto mt-1 w-full max-w-[540px] border-t border-[#1f2a2f] pt-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => onNavigateHistory(0)}
              disabled={historyIndex <= 0}
              className="board-control focus-ring"
              aria-label="Position initiale"
            >
              <ChevronsLeft size={13} />
            </button>
            <button
              onClick={() => onNavigateHistory(Math.max(0, historyIndex - 1))}
              disabled={historyIndex <= 0}
              className="board-control focus-ring"
              aria-label="Coup précédent"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              onClick={() => onNavigateHistory(Math.min(history.length - 1, historyIndex + 1))}
              disabled={historyIndex >= history.length - 1}
              className="board-control focus-ring"
              aria-label="Coup suivant"
            >
              <ChevronRight size={13} />
            </button>
            <button
              onClick={() => onNavigateHistory(history.length - 1)}
              disabled={historyIndex >= history.length - 1}
              className="board-control focus-ring"
              aria-label="Dernier coup"
            >
              <ChevronsRight size={13} />
            </button>
            <span className="mx-1.5 h-4 w-px bg-[#29363c]" />
            <span className="font-mono text-[9.5px] font-medium text-[#a8b8af]">{currentMoveLabel}</span>
            {classification && <ClassificationBadge classification={classification} className="ml-1" />}
            <span className="ml-1 hidden text-[10px] text-[#7d9187] sm:inline">
              {positionLabel(fen).toLowerCase()}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onToggleArrows}
              className={`board-control focus-ring ${showArrows ? "!text-[#7dbca0]" : ""}`}
              aria-label={showArrows ? "Masquer les flèches" : "Afficher les flèches"}
              title="Afficher / masquer les flèches"
            >
              {showArrows ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
            <button
              onClick={onFlip}
              className="board-control focus-ring"
              aria-label="Retourner l'échiquier"
              title="Retourner l'échiquier"
            >
              <FlipVertical2 size={12} />
            </button>
            <button
              onClick={() => {
                void copyText(fen).then(
                  () => onNotify("FEN copiée dans le presse-papiers"),
                  () => onNotify("Copie impossible dans ce navigateur.", "error")
                );
              }}
              className="board-control focus-ring"
              aria-label="Copier la FEN"
              title="Copier la FEN"
            >
              <Copy size={12} />
            </button>
            <button
              onClick={onEditFen}
              className="board-control focus-ring"
              aria-label="Éditer la position (FEN)"
              title="Éditer la position (FEN)"
            >
              <Pencil size={13} />
            </button>
          </div>
        </div>

        <div className="scroll-thin mt-1 flex items-center gap-0.5 overflow-x-auto pb-0.5">
          {history.map((entry, index) => {
            if (index === 0) {
              return (
                <button
                  key="start"
                  onClick={() => onNavigateHistory(0)}
                  className={`flex h-[20px] shrink-0 items-center gap-1 rounded px-1.5 font-mono text-[10px] transition ${
                    historyIndex === 0
                      ? "bg-[#1b2a23] text-[#8dd9b1]"
                      : "text-[#53665c] hover:bg-white/[0.035] hover:text-[#9bafa5]"
                  }`}
                  title="Position initiale"
                >
                  <Flag size={8} /> départ
                </button>
              );
            }
            return (
              <button
                key={`${entry.san}-${index}`}
                onClick={() => onNavigateHistory(index)}
                className={`flex h-[20px] shrink-0 items-center gap-1 rounded px-1.5 font-mono text-[10px] transition ${
                  historyIndex === index
                    ? "bg-[#1b2a23] font-semibold text-[#a3ecc4] shadow-[inset_0_0_0_1px_#2e4b3c]"
                    : "text-[#7b8e83] hover:bg-white/[0.035] hover:text-[#c4d2cb]"
                }`}
                title={`Aller au coup ${index}${entry.classification ? ` · ${entry.classification.label}` : ""}`}
              >
                {entry.classification && (
                  <span
                    className="h-[4px] w-[4px] rounded-full"
                    style={{ backgroundColor: entry.classification.color }}
                  />
                )}
                {entry.san}
              </button>
            );
          })}
        </div>

        <div className="mt-1.5 flex items-center justify-between border-t border-[#1c282d] pt-1.5 text-[9.5px] text-[#586b61]">
          <div className="flex min-w-0 items-center gap-1.5">
            <ShieldCheck size={9} className="shrink-0 text-[#508269]" />
            <span className="truncate">{sourceLabel} · Position légale</span>
          </div>
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <span className="flex items-center gap-1">
              <span className="h-1 w-4 rounded-full bg-[#5fe3a0]" /> meilleur coup
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1 w-4 rounded-full bg-[#75a8ff]" /> coup adapté
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
