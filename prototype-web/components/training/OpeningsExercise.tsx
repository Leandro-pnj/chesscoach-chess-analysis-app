import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  Eye,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import { legalTargets, moveFromFen, START_FEN } from "../../lib/chess";
import {
  OPENING_LINES,
  openingSteps,
  userMoveCount,
  type OpeningLine,
  type OpeningStep,
} from "../../lib/training/openings";
import ChessBoard from "../ChessBoard";
import { Progress } from "../ui";
import TrainingShell from "./TrainingShell";

type MessageTone = "success" | "error" | "info";

interface Message {
  text: string;
  tone: MessageTone;
}

function toneClass(tone: MessageTone): string {
  if (tone === "success") return "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]";
  if (tone === "error") return "border-[#5a302f] bg-[#251514] text-[#ff9a96]";
  return "border-[#33423a] bg-[#17221c] text-[#c5d2cb]";
}

export default function OpeningsExercise({
  settings,
  onBack,
}: {
  settings: AppSettings;
  onBack: () => void;
}) {
  const [line, setLine] = useState<OpeningLine | null>(null);
  const [steps, setSteps] = useState<OpeningStep[]>([]);
  const [ply, setPly] = useState(0);
  const [boardFen, setBoardFen] = useState(START_FEN);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [done, setDone] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const autoTimer = useRef(0);

  const expected = line && !done && !revealed ? steps[ply] : undefined;
  const waitingForOpponent = Boolean(expected && expected.color !== line?.userColor);
  const interactive = Boolean(line && expected && expected.color === line.userColor && !done && !revealed);
  const targets = interactive ? legalTargets(boardFen, selectedSquare) : [];
  const solvedCount = solvedIds.size;

  useEffect(() => {
    return () => {
      if (autoTimer.current) window.clearTimeout(autoTimer.current);
    };
  }, []);

  // Replay the opponent's theoretical moves automatically, one at a time.
  useEffect(() => {
    if (!line || !expected || expected.color === line.userColor) return;
    if (autoTimer.current) window.clearTimeout(autoTimer.current);
    autoTimer.current = window.setTimeout(() => {
      autoTimer.current = 0;
      setBoardFen(expected.fenAfter);
      setLastMove({ from: expected.from, to: expected.to });
      setSelectedSquare(null);
      const nextPly = ply + 1;
      setPly(nextPly);
      if (nextPly >= steps.length) {
        setDone(true);
        if (!revealed) {
          setSolvedIds((current) => {
            const next = new Set(current);
            next.add(line.id);
            return next;
          });
        }
        setMessage({ text: "Ligne terminée. Vous avez joué tous vos coups théoriques.", tone: "success" });
      } else {
        setMessage({ text: "À vous de jouer.", tone: "info" });
      }
    }, 420);
    return () => {
      if (autoTimer.current) window.clearTimeout(autoTimer.current);
    };
  }, [expected, line, ply, revealed, steps.length]);

  const startLine = (next: OpeningLine) => {
    if (autoTimer.current) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = 0;
    }
    try {
      const nextSteps = openingSteps(next);
      setLine(next);
      setSteps(nextSteps);
      setPly(0);
      setBoardFen(START_FEN);
      setLastMove(null);
      setSelectedSquare(null);
      setMessage({ text: "À vous de jouer.", tone: "info" });
      setDone(false);
      setRevealed(false);
      setAttempts(0);
    } catch (cause) {
      setLine(null);
      setSteps([]);
      setMessage({
        text: cause instanceof Error ? cause.message : "Cette ligne est illisible.",
        tone: "error",
      });
    }
  };

  const leaveLine = () => {
    if (autoTimer.current) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = 0;
    }
    setLine(null);
    setSteps([]);
    setPly(0);
    setBoardFen(START_FEN);
    setLastMove(null);
    setSelectedSquare(null);
    setMessage(null);
    setDone(false);
    setRevealed(false);
    setAttempts(0);
  };

  const playMove = (from: string, to: string) => {
    if (!line || !expected || expected.color !== line.userColor || done || revealed) return;
    const result = moveFromFen(boardFen, from, to);
    if (!result.ok || !result.fen) {
      setMessage({ text: result.error ?? "Coup illégal.", tone: "error" });
      return;
    }
    if ((result.san ?? "") !== expected.san) {
      setAttempts((current) => current + 1);
      setSelectedSquare(null);
      setMessage({
        text: "Ce n'est pas le coup de la ligne. Utilisez l'indice si besoin.",
        tone: "error",
      });
      return;
    }

    setSelectedSquare(null);
    setBoardFen(result.fen);
    setLastMove({ from: result.from ?? from, to: result.to ?? to });
    setAttempts(0);
    const nextPly = ply + 1;
    setPly(nextPly);
    if (nextPly >= steps.length) {
      setDone(true);
      setSolvedIds((current) => {
        const next = new Set(current);
        next.add(line.id);
        return next;
      });
      setMessage({ text: "Ligne terminée. Vous avez joué tous vos coups théoriques.", tone: "success" });
    } else {
      setMessage({ text: "Bon coup. L'adversaire répond…", tone: "success" });
    }
  };

  const handleSquareClick = (square: string) => {
    if (!interactive) return;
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
    if (!expected) return;
    setSelectedSquare(expected.from);
    setMessage({ text: `Indice : le coup de la ligne est ${expected.san}.`, tone: "info" });
  };

  const revealLine = () => {
    if (!line || done || revealed) return;
    if (autoTimer.current) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = 0;
    }
    const remaining = steps.slice(ply);
    const last = remaining[remaining.length - 1];
    if (last) {
      setBoardFen(last.fenAfter);
      setLastMove({ from: last.from, to: last.to });
    }
    setPly(steps.length);
    setSelectedSquare(null);
    setRevealed(true);
    setDone(true);
    setMessage({
      text: "Ligne affichée. Rejouez-la sans indice pour la mémoriser.",
      tone: "info",
    });
  };

  const nextLine = () => {
    if (!line) return;
    const index = OPENING_LINES.findIndex((item) => item.id === line.id);
    const next = OPENING_LINES[(index + 1) % OPENING_LINES.length];
    startLine(next);
  };

  const movePairs = useMemo(() => {
    const pairs: Array<{ number: number; white?: OpeningStep; black?: OpeningStep }> = [];
    for (let index = 0; index < steps.length; index += 2) {
      pairs.push({
        number: index / 2 + 1,
        white: steps[index],
        black: steps[index + 1],
      });
    }
    return pairs;
  }, [steps]);

  if (!line) {
    return (
      <TrainingShell
        eyebrow="Répertoire"
        title="Ouvertures"
        subtitle="Mémorisez des lignes théoriques réelles. Vous jouez votre camp, l'application joue l'adversaire ; chaque coup attendu est vérifié en notation SAN."
        icon={BookOpen}
        onBack={onBack}
        actions={
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {solvedCount} / {OPENING_LINES.length} mémorisées
          </span>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {OPENING_LINES.map((item) => {
            const isSolved = solvedIds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => startLine(item)}
                className="panel group flex min-h-[170px] flex-col rounded-xl p-4 text-left transition hover:-translate-y-0.5 hover:border-[#3d6a52] hover:"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
                    <BookOpen size={16} aria-hidden="true" />
                  </span>
                  <span className="rounded border border-[#315244] bg-[#13251c] px-1.5 py-[2px] text-[10px] font-bold text-[#84cfa8]">
                    {item.userColor === "w" ? "Blancs" : "Noirs"}
                  </span>
                </div>
                <h2 className="mt-3 text-[12px] font-bold text-[#e6f1ea]">{item.name}</h2>
                <p className="mt-0.5 text-[10px] font-mono text-[#6f9d85]">{item.family}</p>
                <p className="mt-1 text-[9.5px] leading-relaxed text-[#7d9187]">
                  {item.description}
                </p>
                <span className="mt-auto flex items-center gap-1 pt-3 text-[9px] font-bold text-[#84cfa8]">
                  {isSolved ? (
                    <>
                      <Check size={11} /> Mémorisée — rejouer
                    </>
                  ) : (
                    <>
                      {userMoveCount(item)} coups à jouer
                      <ArrowRight size={11} className="transition group-hover:translate-x-0.5" />
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-[#7d9187]">
          Les lignes sont des suites théoriques courtes et légales, rejouées avec chess.js. Le
          entraînement porte sur la mémorisation des coups, pas sur une évaluation de la position.
        </p>
      </TrainingShell>
    );
  }

  const playedUserMoves = steps
    .slice(0, ply)
    .filter((step) => step.color === line.userColor).length;
  const totalUserMoves = userMoveCount(line);

  return (
    <TrainingShell
      eyebrow="Répertoire"
      title={line.name}
      subtitle={line.description}
      icon={BookOpen}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={leaveLine}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <ChevronLeft size={12} aria-hidden="true" /> Liste des ouvertures
          </button>
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {playedUserMoves} / {totalUserMoves} coups
          </span>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[470px]">
            <ChessBoard
              fen={boardFen}
              orientation={line.userColor}
              interactive={interactive}
              onSquareClick={handleSquareClick}
              onPieceDrop={playMove}
              selectedSquare={selectedSquare}
              targets={targets}
              lastMove={lastMove}
              showArrows={false}
              showCoordinates={settings.showCoordinates}
              animationsEnabled={settings.animations}
            />
          </div>
          <div className="mx-auto mt-2 flex max-w-[470px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
            <span>
              {done
                ? revealed
                  ? "Ligne affichée"
                  : "Ligne terminée"
                : waitingForOpponent
                  ? "L'adversaire joue…"
                  : "À vous de jouer"}
            </span>
            <span className="font-mono text-[#9fb0a7]">{line.family}</span>
          </div>
        </section>

        <aside className="panel flex flex-col rounded-xl p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
              <BookOpen size={15} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[12px] font-bold text-[#e6f1ea]">{line.name}</h2>
              <p className="text-[9px] text-[#7d9187]">
                Vous jouez les {line.userColor === "w" ? "Blancs" : "Noirs"}
              </p>
            </div>
          </div>

          <div className="mt-3">
            <Progress
              value={(playedUserMoves / Math.max(1, totalUserMoves)) * 100}
              label="Progression de la ligne"
            />
          </div>

          {message && (
            <div className={`mt-3 rounded-lg border px-3 py-2 text-[10px] font-semibold leading-relaxed ${toneClass(message.tone)}`}>
              {message.text}
            </div>
          )}

          <div className="mt-3 rounded-lg border border-[#28342e] bg-[#0e1412] p-2">
            <div className="text-[9.5px] font-bold text-[#6e9a82]">
              Ligne théorique
            </div>
            <div className="mt-1.5 grid grid-cols-[auto_1fr_1fr] gap-x-2 gap-y-1 font-mono text-[9.5px]">
              {movePairs.map((pair) => (
                <div key={pair.number} className="contents">
                  <span className="text-[10px] text-[#6f8178]">{pair.number}.</span>
                  <span
                    className={
                      pair.white && steps.indexOf(pair.white) === ply
                        ? "rounded bg-[#2a4035] px-1 font-bold text-white"
                        : pair.white?.color === line.userColor
                          ? "px-1 font-semibold text-[#8be8b6]"
                          : "px-1 text-[#b9c7bf]"
                    }
                  >
                    {pair.white?.san ?? "…"}
                  </span>
                  <span
                    className={
                      pair.black && steps.indexOf(pair.black) === ply
                        ? "rounded bg-[#2a4035] px-1 font-bold text-white"
                        : pair.black?.color === line.userColor
                          ? "px-1 font-semibold text-[#8be8b6]"
                          : "px-1 text-[#b9c7bf]"
                    }
                  >
                    {pair.black?.san ?? ""}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={showHint}
              disabled={!expected || done || revealed}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Lightbulb size={12} /> Indice
            </button>
            <button
              type="button"
              onClick={revealLine}
              disabled={done || revealed}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              <Eye size={12} /> Afficher la ligne
            </button>
          </div>

          {done && (
            <div className="mt-3 rounded-lg border border-[#2b5c47] bg-[#14251e] p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#8be8b6]">
                <Sparkles size={12} />
                {revealed ? "Ligne affichée" : "Ligne mémorisée"}
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-[#9fb0a7]">
                {revealed
                  ? "Rejouez la ligne sans indice pour la compter comme mémorisée."
                  : "Vous avez joué tous les coups de votre camp dans l'ordre théorique."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => startLine(line)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29]"
                >
                  <RotateCcw size={12} /> Rejouer
                </button>
                <button
                  type="button"
                  onClick={nextLine}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#57d795] px-2 py-2 text-[9.5px] font-extrabold text-[#102014]  transition hover:brightness-105"
                >
                  Ligne suivante <ArrowRight size={12} />
                </button>
              </div>
            </div>
          )}

          {attempts > 0 && !done && (
            <p className="mt-2 text-[10px] text-[#e2bd83]">
              {attempts} essai{attempts > 1 ? "s" : ""} hors ligne. L'indice donne le coup attendu.
            </p>
          )}
        </aside>
      </div>
    </TrainingShell>
  );
}
