import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Eye,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Swords,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import { legalTargets, moveFromFen, type Color } from "../../lib/chess";
import {
  mateTactics,
  validateTacticsMove,
  type MateDifficulty,
  type TacticsPuzzle,
} from "../../lib/training/tactics";
import ChessBoard from "../ChessBoard";
import { Progress } from "../ui";
import TrainingShell from "./TrainingShell";

type MessageTone = "success" | "error" | "info";

interface Message {
  text: string;
  tone: MessageTone;
}

const DIFFICULTY_LABELS: Record<MateDifficulty, string> = {
  1: "Facile",
  2: "Moyen",
  3: "Difficile",
};

function difficultyClass(difficulty: MateDifficulty): string {
  if (difficulty === 1) return "border-[#315244] bg-[#13251c] text-[#84cfa8]";
  if (difficulty === 2) return "border-[#4b3d2a] bg-[#211a10] text-[#e2bd83]";
  return "border-[#4a3157] bg-[#1d1424] text-[#d4a6ef]";
}

function toneClass(tone: MessageTone): string {
  if (tone === "success") return "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]";
  if (tone === "error") return "border-[#5a302f] bg-[#251514] text-[#ff9a96]";
  return "border-[#33423a] bg-[#17221c] text-[#c5d2cb]";
}

function turnOf(fen: string): Color {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

export default function TacticsExercise({
  settings,
  onBack,
}: {
  settings: AppSettings;
  onBack: () => void;
}) {
  const puzzles = mateTactics();
  const [puzzle, setPuzzle] = useState<TacticsPuzzle | null>(null);
  const [boardFen, setBoardFen] = useState("");
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());

  const finished = solved || revealed;
  const targets = finished ? [] : legalTargets(boardFen, selectedSquare);
  const orientation = puzzle ? turnOf(puzzle.fen) : "w";
  const solvedCount = solvedIds.size;
  const progress = puzzles.length ? (solvedCount / puzzles.length) * 100 : 0;
  const easyCount = puzzles.filter((item) => item.difficulty === 1).length;
  const mediumCount = puzzles.filter((item) => item.difficulty === 2).length;
  const hardCount = puzzles.filter((item) => item.difficulty === 3).length;

  const startPuzzle = (next: TacticsPuzzle) => {
    setPuzzle(next);
    setBoardFen(next.fen);
    setLastMove(null);
    setSelectedSquare(null);
    setMessage(null);
    setAttempts(0);
    setSolved(false);
    setRevealed(false);
  };

  const leavePuzzle = () => {
    setPuzzle(null);
    setMessage(null);
    setSelectedSquare(null);
  };

  const playMove = (from: string, to: string) => {
    if (!puzzle || finished) return;
    const result = moveFromFen(boardFen, from, to);
    if (!result.ok || !result.fen) {
      setMessage({ text: result.error ?? "Coup illégal.", tone: "error" });
      return;
    }
    const promotion = result.uci && result.uci.length > 4 ? result.uci.slice(4) : undefined;
    const validation = validateTacticsMove(puzzle, from, to, promotion);
    if (!validation.ok) {
      setAttempts((current) => current + 1);
      setSelectedSquare(null);
      setMessage({ text: validation.message, tone: "error" });
      return;
    }

    setSelectedSquare(null);
    setBoardFen(result.fen);
    setLastMove({ from: result.from ?? from, to: result.to ?? to });
    setSolved(true);
    setAttempts(0);
    setSolvedIds((current) => {
      const next = new Set(current);
      next.add(puzzle.id);
      return next;
    });
    setMessage({ text: `${result.san ?? "Coup"} : échec et mat !`, tone: "success" });
  };

  const handleSquareClick = (square: string) => {
    if (!puzzle || finished) return;
    if (!selectedSquare) {
      if (legalTargets(boardFen, square).length) setSelectedSquare(square);
      return;
    }
    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }
    if (legalTargets(boardFen, selectedSquare).includes(square)) {
      playMove(selectedSquare, square);
      return;
    }
    setSelectedSquare(legalTargets(boardFen, square).length ? square : null);
  };

  const showHint = () => {
    if (!puzzle) return;
    setSelectedSquare(puzzle.solution.from);
    setMessage({
      text: `Indice : cherchez un échec et mat avec la pièce en ${puzzle.solution.from}.`,
      tone: "info",
    });
  };

  const revealSolution = () => {
    if (!puzzle) return;
    const result = moveFromFen(
      puzzle.fen,
      puzzle.solution.from,
      puzzle.solution.to,
      puzzle.solution.promotion ?? "q"
    );
    if (result.ok && result.fen) {
      setBoardFen(result.fen);
      setLastMove({ from: puzzle.solution.from, to: puzzle.solution.to });
    }
    setSelectedSquare(null);
    setRevealed(true);
    setMessage({
      text: `Solution : ${puzzle.solution.san}, échec et mat.`,
      tone: "info",
    });
  };

  const nextPuzzle = () => {
    if (!puzzle) return;
    const index = puzzles.findIndex((item) => item.id === puzzle.id);
    const next = puzzles[(index + 1) % puzzles.length];
    if (next) startPuzzle(next);
  };

  if (!puzzle) {
    return (
      <TrainingShell
        eyebrow="Tactique"
        title="Tactiques"
        subtitle="Des mats rapides classiques, du plus facile au plus difficile. Chaque position est vérifiée sur l'échiquier."
        icon={Swords}
        onBack={onBack}
        actions={
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {solvedCount} / {puzzles.length} résolues
          </span>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="text-[9.5px] text-[#7d9187]">
            {puzzles.length} mats rapides : {easyCount} faciles, {mediumCount} moyens et{" "}
            {hardCount} difficiles. Les plus faciles sont en premier.
          </p>
          <div className="ml-auto w-32">
            <Progress value={progress} label="Tactiques résolues" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {puzzles.map((item) => {
            const isSolved = solvedIds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => startPuzzle(item)}
                className="panel group flex min-h-[140px] flex-col rounded-xl p-4 text-left transition hover:-translate-y-0.5 hover:border-[#3d6a52] hover:"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
                    <Swords size={16} aria-hidden="true" />
                  </span>
                  <span
                    className={`rounded border px-1.5 py-[2px] text-[10px] font-bold ${difficultyClass(item.difficulty)}`}
                  >
                    {DIFFICULTY_LABELS[item.difficulty]}
                  </span>
                </div>
                <h2 className="mt-3 truncate text-[12px] font-bold text-[#e6f1ea]">
                  {item.source}
                </h2>
                <p className="mt-1 text-[9.5px] text-[#7d9187]">
                  {item.origin === "reference" ? "Partie de référence" : "Schéma classique"} ·
                  trouvez l'échec et mat.
                </p>
                <span className="mt-auto flex items-center gap-1 pt-3 text-[9px] font-bold text-[#84cfa8]">
                  {isSolved ? (
                    <>
                      <Check size={11} /> Résolue — rejouer
                    </>
                  ) : (
                    <>
                      Résoudre
                      <ArrowRight size={11} className="transition group-hover:translate-x-0.5" />
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-[#7d9187]">
          Les mats rapides sont des schémas classiques (berger, idiot, Légal, couloir, arabe,
          étouffé…) rejoués jusqu'à l'échec et mat. Ils sont classés par difficulté, du plus simple
          au plus technique.
        </p>
      </TrainingShell>
    );
  }

  return (
    <TrainingShell
      eyebrow="Tactique"
      title="Tactiques"
      subtitle="Trouvez l'échec et mat en un coup. Chaque schéma est vérifié sur l'échiquier."
      icon={Swords}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={leavePuzzle}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <ChevronLeft size={12} aria-hidden="true" /> Liste des tactiques
          </button>
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {solvedCount} / {puzzles.length} résolues
          </span>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[470px]">
            <ChessBoard
              fen={boardFen}
              orientation={orientation}
              interactive={!finished}
              onSquareClick={handleSquareClick}
              onPieceDrop={playMove}
              selectedSquare={selectedSquare}
              targets={targets}
              lastMove={lastMove}
              showArrows={Boolean(finished)}
              showCoordinates={settings.showCoordinates}
              animationsEnabled={settings.animations}
            />
          </div>
          <div className="mx-auto mt-2 flex max-w-[470px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
            <span>{finished ? "Puzzle terminé" : "À vous de jouer"}</span>
            <span className="truncate font-mono text-[#9fb0a7]">{puzzle.source}</span>
          </div>
        </section>

        <aside className="panel flex flex-col rounded-xl p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
              <Swords size={15} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[12px] font-bold text-[#e6f1ea]">
                Échec et mat rapide
              </h2>
              <p className="truncate text-[9px] text-[#7d9187]">{puzzle.source}</p>
            </div>
            <span
              className={`ml-auto shrink-0 rounded border px-1.5 py-[2px] text-[10px] font-bold ${difficultyClass(puzzle.difficulty)}`}
            >
              {DIFFICULTY_LABELS[puzzle.difficulty]}
            </span>
          </div>

          <div className="mt-3">
            <Progress value={finished ? 100 : 0} label="Progression de la tactique" />
          </div>

          {message && (
            <div className={`mt-3 rounded-lg border px-3 py-2 text-[10px] font-semibold leading-relaxed ${toneClass(message.tone)}`}>
              {message.text}
            </div>
          )}

          <div className="mt-3 space-y-2 text-[9.5px] leading-relaxed text-[#9fb0a7]">
            <p>
              <span className="font-bold text-[#c8d6ce]">But :</span> donner échec et mat en un
              coup.
            </p>
            <p>
              Tous les mats sont acceptés, pas seulement le coup enregistré. Un coup qui ne mate
              pas est refusé.
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={showHint}
              disabled={finished}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Lightbulb size={12} /> Indice
            </button>
            <button
              type="button"
              onClick={revealSolution}
              disabled={finished}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Eye size={12} /> Solution
            </button>
          </div>

          {finished && (
            <div className="mt-3 rounded-lg border border-[#2b5c47] bg-[#14251e] p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#8be8b6]">
                <Sparkles size={12} />
                {solved ? "Tactique résolue" : "Solution affichée"}
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-[#9fb0a7]">
                {solved
                  ? "Vous avez trouvé l'échec et mat."
                  : "Rejouez la tactique sans afficher la solution pour la compter comme résolue."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => startPuzzle(puzzle)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29]"
                >
                  <RotateCcw size={12} /> Rejouer
                </button>
                <button
                  type="button"
                  onClick={nextPuzzle}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#57d795] px-2 py-2 text-[9.5px] font-extrabold text-[#102014]  transition hover:brightness-105"
                >
                  Tactique suivante <ArrowRight size={12} />
                </button>
              </div>
            </div>
          )}

          {attempts > 0 && !finished && (
            <p className="mt-2 text-[10px] text-[#e2bd83]">
              {attempts} essai{attempts > 1 ? "s" : ""} non concluant{attempts > 1 ? "s" : ""}.
            </p>
          )}
        </aside>
      </div>
    </TrainingShell>
  );
}
