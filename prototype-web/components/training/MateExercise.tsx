import { useEffect, useRef, useState } from "react";
import { Eye, Hash, Lightbulb, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import { legalTargets, moveFromFen, terminalPosition } from "../../lib/chess";
import {
  defenderReply,
  findMateMove,
  moveForcesMate,
  type MateMove,
  type MatePuzzle,
} from "../../lib/training/mate";
import { MATE_PUZZLES } from "../../lib/training/matePuzzles";
import ChessBoard from "../ChessBoard";
import { Progress } from "../ui";
import TrainingShell from "./TrainingShell";

type MessageTone = "success" | "error" | "info";

interface Message {
  text: string;
  tone: MessageTone;
}

function movesLabel(moves: MatePuzzle["moves"]): string {
  return `Mat en ${moves} coup${moves > 1 ? "s" : ""}`;
}

function puzzleSubtitle(moves: MatePuzzle["moves"]): string {
  if (moves === 1) return "Trouvez le coup qui mate immédiatement.";
  if (moves === 2) {
    return "Trouvez le premier coup qui force le mat, puis matez après la réponse du roi.";
  }
  return "Trouvez la ligne forcée : chaque coup doit être le plus précis, et le roi noir défend par la meilleure réponse.";
}

function randomPuzzle(exclude?: string): MatePuzzle {
  const pool = MATE_PUZZLES;
  const candidates = exclude && pool.length > 1 ? pool.filter((item) => item.id !== exclude) : pool;
  return candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
}

function sameMove(
  first: { from: string; to: string; promotion?: string },
  second: { from: string; to: string; promotion?: string }
): boolean {
  return (
    first.from === second.from &&
    first.to === second.to &&
    (first.promotion ?? "") === (second.promotion ?? "")
  );
}

function toneClass(tone: MessageTone): string {
  if (tone === "success") return "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]";
  if (tone === "error") return "border-[#5a302f] bg-[#251514] text-[#ff9a96]";
  return "border-[#33423a] bg-[#17221c] text-[#c5d2cb]";
}

export default function MateExercise({
  settings,
  onBack,
}: {
  settings: AppSettings;
  onBack: () => void;
}) {
  // The exercise is a single random position: no filter buttons and no list of
  // puzzles, the player lands straight on the board.
  const [puzzle, setPuzzle] = useState<MatePuzzle>(() => randomPuzzle());
  const [boardFen, setBoardFen] = useState(() => puzzle.fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<1 | 2 | 3 | 4>(() => puzzle.moves);
  const [lineIndex, setLineIndex] = useState(0);
  const [message, setMessage] = useState<Message | null>({
    text: "Position tirée au hasard. À vous de jouer.",
    tone: "info",
  });
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [defenderThinking, setDefenderThinking] = useState(false);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const defenderTimer = useRef(0);

  useEffect(() => {
    return () => {
      if (defenderTimer.current) window.clearTimeout(defenderTimer.current);
    };
  }, []);

  const finished = solved || revealed;
  const targets = finished || defenderThinking ? [] : legalTargets(boardFen, selectedSquare);

  const startPuzzle = (next: MatePuzzle, text: string) => {
    if (defenderTimer.current) {
      window.clearTimeout(defenderTimer.current);
      defenderTimer.current = 0;
    }
    setPuzzle(next);
    setBoardFen(next.fen);
    setLastMove(null);
    setSelectedSquare(null);
    setRemaining(next.moves);
    setLineIndex(0);
    setMessage({ text, tone: "info" });
    setAttempts(0);
    setSolved(false);
    setRevealed(false);
    setDefenderThinking(false);
  };

  const startRandom = () => {
    startPuzzle(
      randomPuzzle(puzzle.id),
      "Nouvelle position tirée au hasard. À vous de jouer."
    );
  };

  const restart = () => {
    startPuzzle(puzzle, "Même position, on reprend. À vous de jouer.");
  };

  const playMove = (from: string, to: string) => {
    if (finished || defenderThinking) return;
    const result = moveFromFen(boardFen, from, to);
    if (!result.ok || !result.fen) {
      setMessage({ text: result.error ?? "Coup illégal.", tone: "error" });
      return;
    }
    const played = {
      from: result.from ?? from,
      to: result.to ?? to,
      promotion: result.uci && result.uci.length > 4 ? result.uci.slice(4) : undefined,
    };
    const line = puzzle.line;

    if (line && puzzle.moves >= 3) {
      const expected = line[lineIndex];
      if (!expected || !sameMove(played, expected)) {
        setAttempts((current) => current + 1);
        setSelectedSquare(null);
        setMessage({
          text: "Ce coup ne fait pas partie de la ligne forcée. Cherchez le coup le plus précis.",
          tone: "error",
        });
        return;
      }
    } else if (!moveForcesMate(boardFen, played, remaining)) {
      setAttempts((current) => current + 1);
      setSelectedSquare(null);
      setMessage({
        text: "Ce coup ne force pas le mat. Vérifiez les réponses du roi noir.",
        tone: "error",
      });
      return;
    }

    setSelectedSquare(null);
    setBoardFen(result.fen);
    setLastMove({ from: played.from, to: played.to });
    setAttempts(0);

    if (terminalPosition(result.fen) === "checkmate") {
      setSolved(true);
      setSolvedIds((current) => {
        const next = new Set(current);
        next.add(puzzle.id);
        return next;
      });
      setMessage({ text: "Échec et mat ! Puzzle résolu.", tone: "success" });
      return;
    }

    if (line && puzzle.moves >= 3) {
      const nextIndex = lineIndex + 1;
      const reply = line[nextIndex];
      const nextRemaining = Math.max(1, remaining - 1) as 1 | 2 | 3 | 4;
      setLineIndex(nextIndex);
      setRemaining(nextRemaining);
      if (!reply) {
        setMessage({ text: "La ligne de défense est incomplète.", tone: "error" });
        return;
      }
      setDefenderThinking(true);
      setMessage({
        text: "Bon coup ! Le roi noir répond par la meilleure défense…",
        tone: "success",
      });
      const afterFen = result.fen;
      defenderTimer.current = window.setTimeout(() => {
        defenderTimer.current = 0;
        const replyResult = moveFromFen(afterFen, reply.from, reply.to, reply.promotion ?? "q");
        if (replyResult.ok && replyResult.fen) {
          setBoardFen(replyResult.fen);
          setLastMove({
            from: replyResult.from ?? reply.from,
            to: replyResult.to ?? reply.to,
          });
          setLineIndex(nextIndex + 1);
          setMessage({
            text:
              nextRemaining === 1
                ? "À vous : trouvez le mat en un coup."
                : `À vous : ${nextRemaining} coups avant le mat.`,
            tone: "success",
          });
        } else {
          setMessage({ text: "La réponse du roi noir est introuvable.", tone: "error" });
        }
        setDefenderThinking(false);
      }, 450);
      return;
    }

    // Mate in two: every legal reply loses. The defender picks one at random,
    // then the player must deliver mate in one.
    setRemaining(1);
    setDefenderThinking(true);
    setMessage({ text: "Bon premier coup ! Le roi noir répond…", tone: "success" });
    const afterFen = result.fen;
    defenderTimer.current = window.setTimeout(() => {
      defenderTimer.current = 0;
      const reply = defenderReply(afterFen);
      if (!reply) {
        setDefenderThinking(false);
        setSolved(true);
        setMessage({ text: "Le roi noir n'a plus de coup. Puzzle résolu.", tone: "success" });
        return;
      }
      const replyResult = moveFromFen(afterFen, reply.from, reply.to, reply.promotion ?? "q");
      if (replyResult.ok && replyResult.fen) {
        setBoardFen(replyResult.fen);
        setLastMove({
          from: replyResult.from ?? reply.from,
          to: replyResult.to ?? reply.to,
        });
        setMessage({ text: "À vous : trouvez le mat en un coup.", tone: "success" });
      }
      setDefenderThinking(false);
    }, 450);
  };

  const handleSquareClick = (square: string) => {
    if (finished || defenderThinking) return;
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

  const hintMove = (): MateMove | null => {
    if (puzzle.line && puzzle.moves >= 3) return puzzle.line[lineIndex] ?? null;
    if (remaining === puzzle.moves) return puzzle.solution;
    return findMateMove(boardFen, remaining);
  };

  const showHint = () => {
    const hint = hintMove();
    if (!hint) return;
    setSelectedSquare(hint.from);
    setMessage({ text: `Indice : regardez la pièce en ${hint.from}.`, tone: "info" });
  };

  const revealSolution = () => {
    if (finished) return;
    let currentFen = boardFen;
    let last: { from: string; to: string } | null = lastMove;

    if (puzzle.line && puzzle.moves >= 3) {
      for (let index = lineIndex; index < puzzle.line.length; index += 1) {
        const move = puzzle.line[index];
        const played = moveFromFen(currentFen, move.from, move.to, move.promotion ?? "q");
        if (!played.ok || !played.fen) break;
        currentFen = played.fen;
        last = { from: played.from ?? move.from, to: played.to ?? move.to };
        if (terminalPosition(currentFen) === "checkmate") break;
      }
    } else {
      let currentRemaining = remaining;
      for (let guard = 0; guard < 4; guard += 1) {
        const move = findMateMove(currentFen, currentRemaining);
        if (!move) break;
        const played = moveFromFen(currentFen, move.from, move.to, move.promotion ?? "q");
        if (!played.ok || !played.fen) break;
        currentFen = played.fen;
        last = { from: move.from, to: move.to };
        if (terminalPosition(currentFen) === "checkmate") break;
        if (currentRemaining <= 1) break;
        const reply = defenderReply(currentFen);
        if (!reply) break;
        const replied = moveFromFen(currentFen, reply.from, reply.to, reply.promotion ?? "q");
        if (!replied.ok || !replied.fen) break;
        currentFen = replied.fen;
        last = { from: reply.from, to: reply.to };
        currentRemaining -= 1;
      }
    }

    setBoardFen(currentFen);
    setLastMove(last);
    setSelectedSquare(null);
    setRevealed(true);
    setMessage({ text: "Solution affichée. Ce puzzle n'est pas compté comme résolu.", tone: "info" });
  };

  const solvedCount = solvedIds.size;

  return (
    <TrainingShell
      eyebrow="Tactique du mat"
      title={movesLabel(puzzle.moves)}
      subtitle={puzzleSubtitle(puzzle.moves)}
      icon={Hash}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={startRandom}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <Shuffle size={12} aria-hidden="true" /> Nouvelle position
          </button>
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {solvedCount} / {MATE_PUZZLES.length} résolus
          </span>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[470px]">
            <ChessBoard
              fen={boardFen}
              orientation="w"
              interactive={!finished && !defenderThinking}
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
            <span>
              {finished
                ? solved
                  ? "Puzzle résolu"
                  : "Solution affichée"
                : defenderThinking
                  ? "Le roi noir répond…"
                  : remaining === puzzle.moves
                    ? "À vous de jouer"
                    : "Trouvez le mat"}
            </span>
            <span className="font-mono text-[#9fb0a7]">
              {puzzle.material} · position aléatoire
            </span>
          </div>
        </section>

        <aside className="panel flex flex-col rounded-xl p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
              <Hash size={15} />
            </span>
            <div>
              <h2 className="text-[12px] font-bold text-[#e6f1ea]">{movesLabel(puzzle.moves)}</h2>
              <p className="text-[9px] text-[#7d9187]">{puzzle.material}</p>
            </div>
            <span className="ml-auto rounded border border-[#315244] bg-[#13251c] px-1.5 py-[2px] text-[10px] font-bold text-[#84cfa8]">
              Aléatoire
            </span>
          </div>

          <div className="mt-3">
            <Progress
              value={
                finished ? 100 : ((puzzle.moves - remaining) / Math.max(1, puzzle.moves)) * 100
              }
              label="Progression du puzzle"
            />
          </div>

          {message && (
            <div
              className={`mt-3 rounded-lg border px-3 py-2 text-[10px] font-semibold leading-relaxed ${toneClass(message.tone)}`}
            >
              {message.text}
            </div>
          )}

          <div className="mt-3 space-y-2 text-[9.5px] leading-relaxed text-[#9fb0a7]">
            <p>
              <span className="font-bold text-[#c8d6ce]">But :</span>{" "}
              {puzzle.moves === 1
                ? "donner échec et mat en un coup."
                : puzzle.moves === 2
                  ? "forcer le mat en deux coups, quelles que soient les réponses du roi noir."
                  : `forcer le mat en ${puzzle.moves} coups contre la meilleure défense du roi noir.`}
            </p>
            <p>
              <span className="font-bold text-[#c8d6ce]">Validation :</span>{" "}
              {puzzle.moves >= 3
                ? "la ligne forcée a été vérifiée hors ligne avec Stockfish, coup par coup, jusqu'au mat."
                : "le solveur vérifie toutes les réponses légales du roi noir. Un coup qui laisse une seule défense au mat est refusé."}
            </p>
            <p>
              <span className="font-bold text-[#c8d6ce]">Niveau :</span> la longueur du mat est
              tirée au hasard, de 1 à 4 coups, parmi{" "}
              {MATE_PUZZLES.filter((item) => item.moves === puzzle.moves).length} positions de ce
              type.
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={showHint}
              disabled={finished || defenderThinking}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Lightbulb size={12} /> Indice
            </button>
            <button
              type="button"
              onClick={revealSolution}
              disabled={finished || defenderThinking}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Eye size={12} /> Solution
            </button>
          </div>

          {finished && (
            <div className="mt-3 rounded-lg border border-[#2b5c47] bg-[#14251e] p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#8be8b6]">
                <Sparkles size={12} />
                {solved ? "Puzzle résolu" : "Solution affichée"}
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-[#9fb0a7]">
                {solved
                  ? puzzle.moves >= 3
                    ? "La ligne forcée a été suivie jusqu'au mat."
                    : "Toutes les réponses du roi noir menaient bien au mat."
                  : "Rejouez le puzzle sans afficher la solution pour le compter comme résolu."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={restart}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29]"
                >
                  <RotateCcw size={12} /> Rejouer
                </button>
                <button
                  type="button"
                  onClick={startRandom}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#57d795] px-2 py-2 text-[9.5px] font-extrabold text-[#102014]  transition hover:brightness-105"
                >
                  <Shuffle size={12} /> Nouvelle position
                </button>
              </div>
            </div>
          )}

          {!finished && attempts > 0 && (
            <p className="mt-2 text-[10px] text-[#e2bd83]">
              {attempts} essai{attempts > 1 ? "s" : ""} sans mat. Utilisez l'indice ou la solution
              si besoin.
            </p>
          )}
        </aside>

        <p className="text-[10px] leading-relaxed text-[#7d9187] xl:col-span-2">
          Chaque position est tirée au hasard parmi {MATE_PUZZLES.length} mats vérifiés :{" "}
          {MATE_PUZZLES.filter((item) => item.moves === 1).length} mats en 1,{" "}
          {MATE_PUZZLES.filter((item) => item.moves === 2).length} en 2,{" "}
          {MATE_PUZZLES.filter((item) => item.moves === 3).length} en 3 et{" "}
          {MATE_PUZZLES.filter((item) => item.moves === 4).length} en 4. Les mats en 3 et 4 ont été
          générés hors ligne avec Stockfish puis rejoués jusqu'au mat : aucune solution n'est écrite
          à la main.
        </p>
      </div>
    </TrainingShell>
  );
}
