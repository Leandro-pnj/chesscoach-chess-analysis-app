import { useEffect, useRef, useState } from "react";
import { Crown, Eye, LoaderCircle, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import { legalTargets, moveFromFen, terminalPosition } from "../../lib/chess";
import { EngineManager } from "../../lib/engine/manager";
import { generateRandomEndgame, type EndgameScenario } from "../../lib/training/endgames";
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

export default function EndgamesExercise({
  settings,
  userElo,
  onBack,
}: {
  settings: AppSettings;
  userElo: number;
  onBack: () => void;
}) {
  // The exercise is a single random position: no list of fixed endgames, the
  // player lands straight on the board and draws a new position when they want.
  const [scenario, setScenario] = useState<EndgameScenario>(() => generateRandomEndgame());
  const [boardFen, setBoardFen] = useState(() => scenario.fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>({
    text: "Position tirée au hasard. À vous de jouer : vous avez le camp fort.",
    tone: "info",
  });
  const [engineThinking, setEngineThinking] = useState(false);
  const [finished, setFinished] = useState(false);
  const [outcome, setOutcome] = useState<"win" | "draw" | "loss" | null>(null);
  const [moveCount, setMoveCount] = useState(0);
  const [wins, setWins] = useState(0);
  const [plays, setPlays] = useState(1);
  const [hint, setHint] = useState<{ from: string; to: string; san: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const tokenRef = useRef(0);
  // A scenario only counts once as a win, even when replayed from the start.
  const winCountedRef = useRef(false);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
    };
  }, []);

  const targets = finished || engineThinking ? [] : legalTargets(boardFen, selectedSquare);

  const reset = (next: EndgameScenario, text: string, keepWinCounted = false) => {
    tokenRef.current += 1;
    if (!keepWinCounted) winCountedRef.current = false;
    setScenario(next);
    setBoardFen(next.fen);
    setLastMove(null);
    setSelectedSquare(null);
    setMessage({ text, tone: "info" });
    setEngineThinking(false);
    setFinished(false);
    setOutcome(null);
    setMoveCount(0);
    setHint(null);
    setHintLoading(false);
  };

  // Only a freshly drawn position counts as a new attempt; "Recommencer" replays
  // the same one without touching the session score.
  const startRandom = () => {
    reset(generateRandomEndgame(), "Nouvelle position tirée au hasard. À vous de jouer.");
    setPlays((current) => current + 1);
  };

  const restart = (next: EndgameScenario) => {
    reset(next, "Même position, on reprend. À vous de jouer.", true);
  };

  const finish = (nextOutcome: "win" | "draw" | "loss", text: string, tone: MessageTone) => {
    setFinished(true);
    setOutcome(nextOutcome);
    setEngineThinking(false);
    setMessage({ text, tone });
    if (nextOutcome === "win" && !winCountedRef.current) {
      winCountedRef.current = true;
      setWins((current) => current + 1);
    }
  };

  const engineReply = async (fen: string, token: number) => {
    setEngineThinking(true);
    setMessage({ text: "Le moteur défend…", tone: "info" });
    try {
      const review = await EngineManager.get().reviewPosition({
        fen,
        depth: Math.max(10, Math.min(16, settings.adaptedDepth)),
        movetime: Math.max(300, Math.min(1200, Math.round(settings.timeLimit * 300))),
        multipv: 2,
        elo: userElo,
      });
      if (token !== tokenRef.current) return;
      const best = review.best;
      const reply = moveFromFen(fen, best.from, best.to);
      if (!reply.ok || !reply.fen) {
        setEngineThinking(false);
        setMessage({ text: "Le moteur n'a pas pu jouer. Réessayez.", tone: "error" });
        return;
      }
      setBoardFen(reply.fen);
      setLastMove({ from: best.from, to: best.to });
      setSelectedSquare(null);
      setEngineThinking(false);
      const terminal = terminalPosition(reply.fen);
      if (terminal === "checkmate") {
        finish("loss", "Échec et mat : le moteur a gagné la finale. Réessayez.", "error");
      } else if (terminal === "draw") {
        finish("draw", "Nulle : le roi seul n'a pas pu être maté. Réessayez.", "error");
      } else {
        setMessage({ text: "À vous de jouer.", tone: "info" });
      }
    } catch (cause) {
      if (token !== tokenRef.current) return;
      setEngineThinking(false);
      setMessage({
        text: cause instanceof Error ? cause.message : "Le moteur est indisponible.",
        tone: "error",
      });
    }
  };

  const playMove = (from: string, to: string) => {
    if (finished || engineThinking) return;
    const result = moveFromFen(boardFen, from, to);
    if (!result.ok || !result.fen) {
      setMessage({ text: result.error ?? "Coup illégal.", tone: "error" });
      return;
    }

    // Invalidate any pending hint: a terminal move never starts an engine
    // reply, so its token must still advance or the hint would overwrite the result.
    tokenRef.current += 1;
    setSelectedSquare(null);
    setBoardFen(result.fen);
    setLastMove({ from: result.from ?? from, to: result.to ?? to });
    setHint(null);
    setHintLoading(false);
    setMoveCount((current) => current + 1);

    const terminal = terminalPosition(result.fen);
    if (terminal === "checkmate") {
      finish("win", "Échec et mat ! Finale gagnée.", "success");
      return;
    }
    if (terminal === "draw") {
      finish("draw", "Nulle ou pat : la finale n'est pas gagnée. Réessayez.", "error");
      return;
    }

    const token = ++tokenRef.current;
    void engineReply(result.fen, token);
  };

  const handleSquareClick = (square: string) => {
    if (finished || engineThinking) return;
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

  const showBestMove = async () => {
    if (finished || engineThinking || hintLoading) return;
    const token = ++tokenRef.current;
    setHintLoading(true);
    setMessage({ text: "Recherche du meilleur coup…", tone: "info" });
    try {
      const review = await EngineManager.get().reviewPosition({
        fen: boardFen,
        depth: Math.max(10, Math.min(16, settings.adaptedDepth)),
        movetime: Math.max(300, Math.min(1200, Math.round(settings.timeLimit * 300))),
        multipv: 2,
        elo: userElo,
      });
      if (token !== tokenRef.current) return;
      const best = review.best;
      setHint({ from: best.from, to: best.to, san: best.san });
      setSelectedSquare(best.from);
      setMessage({
        text: `Le moteur propose ${best.san}. La flèche verte montre le coup.`,
        tone: "info",
      });
    } catch (cause) {
      if (token !== tokenRef.current) return;
      setMessage({
        text: cause instanceof Error ? cause.message : "Le moteur est indisponible.",
        tone: "error",
      });
    } finally {
      if (token === tokenRef.current) setHintLoading(false);
    }
  };

  return (
    <TrainingShell
      eyebrow="Technique des finales"
      title={scenario.name}
      subtitle={scenario.description}
      icon={Crown}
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
            {wins} / {plays} réussies
          </span>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[470px]">
            <ChessBoard
              fen={boardFen}
              orientation={scenario.strongColor}
              interactive={!finished && !engineThinking}
              onSquareClick={handleSquareClick}
              onPieceDrop={playMove}
              selectedSquare={selectedSquare}
              targets={targets}
              lastMove={lastMove}
              bestAlternativeMove={hint ? { from: hint.from, to: hint.to } : null}
              showArrows={Boolean(hint)}
              showCoordinates={settings.showCoordinates}
              animationsEnabled={settings.animations}
            />
          </div>
          <div className="mx-auto mt-2 flex max-w-[470px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
            <span className="flex items-center gap-1.5">
              {engineThinking && <LoaderCircle size={11} className="animate-spin text-[#65e6a4]" />}
              {finished
                ? "Finale terminée"
                : engineThinking
                  ? "Le moteur réfléchit…"
                  : "À vous de jouer"}
            </span>
            <span className="font-mono text-[#9fb0a7]">
              {moveCount} coup{moveCount > 1 ? "s" : ""} ·{" "}
              {scenario.strongColor === "w" ? "Blancs" : "Noirs"}
            </span>
          </div>
        </section>

        <aside className="panel flex flex-col rounded-xl p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
              <Crown size={15} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[12px] font-bold text-[#e6f1ea]">{scenario.name}</h2>
              <p className="text-[9px] text-[#7d9187]">Objectif : mater le roi seul</p>
            </div>
          </div>

          <div className="mt-3">
            <Progress
              value={finished ? 100 : Math.min(90, moveCount * 4)}
              label="Progression de la finale"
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
              <span className="font-bold text-[#c8d6ce]">Camp fort :</span>{" "}
              {scenario.strongColor === "w" ? "Blancs" : "Noirs"}. Vous jouez ce camp, le moteur
              défend le roi seul.
            </p>
            <p>
              <span className="font-bold text-[#c8d6ce]">Validation :</span> le résultat est lu dans
              la position (mat, pat ou nulle), pas dans une solution préenregistrée.
            </p>
            <p>
              Repoussez le roi vers le bord, puis rapprochez votre roi pour donner le mat. Évitez le
              pat.
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void showBestMove()}
              disabled={finished || engineThinking || hintLoading}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29] disabled:opacity-40"
            >
              {hintLoading ? (
                <LoaderCircle size={12} className="animate-spin" />
              ) : (
                <Eye size={12} />
              )}
              Meilleur coup
            </button>
            <button
              type="button"
              onClick={() => restart(scenario)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#333d38] bg-[#1c2420] px-2 py-2 text-[9.5px] font-bold text-[#c5d2cb] transition hover:bg-[#242e29]"
            >
              <RotateCcw size={12} /> Recommencer
            </button>
          </div>

          {finished && (
            <div className="mt-3 rounded-lg border border-[#2b5c47] bg-[#14251e] p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#8be8b6]">
                <Sparkles size={12} />
                {outcome === "win" ? "Finale réussie" : "Finale non gagnée"}
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-[#9fb0a7]">
                {outcome === "win"
                  ? "Le mat est acquis sur l'échiquier. Rejouez la même position ou tirez-en une nouvelle."
                  : outcome === "loss"
                    ? "Le moteur a terminé par un échec et mat. Recommencez pour convertir la finale."
                    : "La position s'est terminée par une nulle. Recommencez pour convertir la finale."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => restart(scenario)}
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
        </aside>

        <p className="text-[10px] leading-relaxed text-[#7d9187] xl:col-span-2">
          Chaque position est une finale élémentaire légale tirée au hasard : dame, tour, deux tours
          ou dame + tour contre le roi seul, avec le camp fort choisi lui aussi au hasard. Le moteur
          joue le roi seul, chaque coup est vérifié par les règles et le résultat (mat, pat ou
          nulle) est lu dans la position réelle.
        </p>
      </div>
    </TrainingShell>
  );
}
