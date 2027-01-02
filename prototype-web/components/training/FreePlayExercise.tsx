import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Clock3,
  Eye,
  Flag,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Undo2,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import {
  START_FEN,
  legalTargets,
  moveFromFen,
  terminalPosition,
  type Color,
} from "../../lib/chess";
import { EngineManager } from "../../lib/engine/manager";
import { pickBotCandidate } from "../../lib/engine/bot";
import { hasSnapshotForUser, popSnapshotForUser } from "../../lib/coach/brain";
import ChessBoard from "../ChessBoard";
import { Progress, Tag } from "../ui";
import TrainingShell from "./TrainingShell";

type Cadence = "none" | "5+0" | "10+0" | "15+10";
type Phase = "setup" | "playing" | "over";
type MessageTone = "success" | "error" | "info";

interface LastMove {
  from: string;
  to: string;
}

interface ClockPair {
  w: number;
  b: number;
}

interface Snapshot {
  fen: string;
  history: string[];
  lastMove: LastMove | null;
  clocks: ClockPair;
}

interface Message {
  text: string;
  tone: MessageTone;
}

interface GameResult {
  winner: Color | null;
  reason: string;
}

const CADENCES: Array<{
  id: Cadence;
  label: string;
  detail: string;
  baseMs: number;
  incrementMs: number;
}> = [
  { id: "none", label: "Sans pendule", detail: "Prendre son temps", baseMs: 0, incrementMs: 0 },
  { id: "5+0", label: "5 + 0", detail: "Blitz", baseMs: 5 * 60_000, incrementMs: 0 },
  { id: "10+0", label: "10 + 0", detail: "Rapide", baseMs: 10 * 60_000, incrementMs: 0 },
  { id: "15+10", label: "15 + 10", detail: "Classique", baseMs: 15 * 60_000, incrementMs: 10_000 },
];

const ELO_CHIPS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2800];

function toneClass(tone: MessageTone): string {
  if (tone === "success") return "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]";
  if (tone === "error") return "border-[#5a302f] bg-[#251514] text-[#ff9a96]";
  return "border-[#33423a] bg-[#17221c] text-[#c5d2cb]";
}

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.ceil(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function colorLabel(color: Color): string {
  return color === "w" ? "Blancs" : "Noirs";
}

function other(color: Color): Color {
  return color === "w" ? "b" : "w";
}

export default function FreePlayExercise({
  settings,
  userElo,
  onBack,
}: {
  settings: AppSettings;
  userElo: number;
  onBack: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [elo, setElo] = useState(() => Math.max(400, Math.min(2800, userElo)));
  const [colorChoice, setColorChoice] = useState<"w" | "b" | "random">("w");
  const [cadence, setCadence] = useState<Cadence>("10+0");

  const [userColor, setUserColor] = useState<Color>("w");
  const [fen, setFen] = useState(START_FEN);
  const [history, setHistory] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [clocks, setClocks] = useState<ClockPair>({ w: 0, b: 0 });
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [thinking, setThinking] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [hint, setHint] = useState<{ from: string; to: string; san: string } | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [message, setMessage] = useState<Message | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);

  const fenRef = useRef(fen);
  const phaseRef = useRef(phase);
  const historyRef = useRef(history);
  const lastMoveRef = useRef(lastMove);
  const clocksRef = useRef(clocks);
  const botTokenRef = useRef(0);
  const hintTokenRef = useRef(0);

  useEffect(() => {
    fenRef.current = fen;
  }, [fen]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const cadenceConfig = CADENCES.find((item) => item.id === cadence) ?? CADENCES[2];
  const turn = (fen.split(" ")[1] === "b" ? "b" : "w") as Color;
  const canPlay = phase === "playing" && turn === userColor && !thinking;
  const canUndo = hasSnapshotForUser(snapshots, userColor);
  const targets = canPlay ? legalTargets(fen, selected) : [];
  const finished = phase === "over";

  const startGame = () => {
    const resolved =
      colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    botTokenRef.current += 1;
    hintTokenRef.current += 1;
    setUserColor(resolved);
    setFen(START_FEN);
    fenRef.current = START_FEN;
    historyRef.current = [];
    setHistory([]);
    lastMoveRef.current = null;
    setLastMove(null);
    setSelected(null);
    clocksRef.current = { w: cadenceConfig.baseMs, b: cadenceConfig.baseMs };
    setClocks({ w: cadenceConfig.baseMs, b: cadenceConfig.baseMs });
    setSnapshots([]);
    setThinking(false);
    setHintLoading(false);
    setHint(null);
    setHintsUsed(0);
    setMessage(null);
    setResult(null);
    setPhase("playing");
  };

  const leaveGame = () => {
    botTokenRef.current += 1;
    hintTokenRef.current += 1;
    setPhase("setup");
    setThinking(false);
    setHintLoading(false);
    setHint(null);
    setSelected(null);
    setMessage(null);
    setResult(null);
  };

  const applyMove = (from: string, to: string, promotion?: string) => {
    if (phaseRef.current !== "playing") return;
    const currentFen = fenRef.current;
    const move = moveFromFen(currentFen, from, to, promotion ?? "q");
    if (!move.ok || !move.fen) {
      setMessage({ text: move.error ?? "Coup illégal.", tone: "error" });
      return;
    }
    const mover = (currentFen.split(" ")[1] === "b" ? "b" : "w") as Color;
    const nextHistory = [...historyRef.current, move.san ?? `${from}${to}`];
    // Capture the clock as it is when the move is applied: a bot reply resolves
    // from an older render closure, so the state variables would be stale.
    const preMoveClocks = clocksRef.current;
    setSnapshots((previous) => [
      ...previous,
      { fen: currentFen, history: historyRef.current, lastMove: lastMoveRef.current, clocks: preMoveClocks },
    ]);
    setFen(move.fen);
    fenRef.current = move.fen;
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    const nextLastMove = { from: move.from ?? from, to: move.to ?? to };
    lastMoveRef.current = nextLastMove;
    setLastMove(nextLastMove);
    setSelected(null);
    setHint(null);
    setThinking(false);
    if (cadenceConfig.incrementMs > 0) {
      const nextClocks = {
        ...preMoveClocks,
        [mover]: preMoveClocks[mover] + cadenceConfig.incrementMs,
      };
      clocksRef.current = nextClocks;
      setClocks(nextClocks);
    }

    const terminal = terminalPosition(move.fen);
    if (terminal === "checkmate") {
      setPhase("over");
      setResult({ winner: mover, reason: "Échec et mat" });
      setMessage({
        text: `${colorLabel(mover)} gagnent par échec et mat.`,
        tone: mover === userColor ? "success" : "error",
      });
    } else if (terminal === "draw") {
      setPhase("over");
      setResult({ winner: null, reason: "Nulle" });
      setMessage({ text: "La position est nulle.", tone: "info" });
    }
  };

  // The bot answers automatically when it is its turn.
  useEffect(() => {
    if (phase !== "playing") return;
    if (terminalPosition(fen)) return;
    const side = (fen.split(" ")[1] === "b" ? "b" : "w") as Color;
    if (side === userColor) return;

    const token = ++botTokenRef.current;
    let cancelled = false;
    setThinking(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const candidates = await EngineManager.get().botCandidates({
            fen,
            elo,
            depth: Math.max(8, Math.round(settings.adaptedDepth * 0.9)),
            movetime: Math.max(250, Math.min(1400, Math.round(settings.timeLimit * 1000))),
          });
          if (
            cancelled ||
            token !== botTokenRef.current ||
            phaseRef.current !== "playing" ||
            fenRef.current !== fen
          ) {
            return;
          }
          const pick = pickBotCandidate(candidates.candidates, { elo, style: "human" });
          if (!pick) throw new Error("Aucun coup légal pour le bot.");
          applyMove(pick.from, pick.to, pick.promotion);
        } catch (cause) {
          if (cancelled || token !== botTokenRef.current) return;
          setThinking(false);
          setMessage({
            text:
              cause instanceof Error
                ? cause.message
                : "Le bot n'a pas pu jouer. Vérifiez que le moteur est disponible.",
            tone: "error",
          });
        }
      })();
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // `applyMove` reads the current position through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, phase, userColor, elo, settings.adaptedDepth, settings.timeLimit]);

  // Clock ticks only on the side to move.
  useEffect(() => {
    if (phase !== "playing" || cadence === "none") return;
    const id = window.setInterval(() => {
      setClocks((previous) => {
        const side = (fenRef.current.split(" ")[1] === "b" ? "b" : "w") as Color;
        if (previous[side] <= 0) return previous;
        const next = { ...previous, [side]: Math.max(0, previous[side] - 200) };
        clocksRef.current = next;
        return next;
      });
    }, 200);
    return () => window.clearInterval(id);
  }, [phase, cadence]);

  // A flag fall ends the game.
  useEffect(() => {
    if (phase !== "playing" || cadence === "none") return;
    if (clocks[turn] > 0) return;
    setPhase("over");
    setResult({ winner: other(turn), reason: "Temps écoulé" });
    setMessage({
      text: `Temps écoulé : ${colorLabel(other(turn))} gagnent.`,
      tone: turn === userColor ? "error" : "success",
    });
  }, [clocks, turn, phase, cadence, userColor]);

  const handleSquareClick = (square: string) => {
    if (!canPlay) return;
    if (!selected) {
      if (legalTargets(fen, square).length) setSelected(square);
      return;
    }
    if (selected === square) {
      setSelected(null);
      return;
    }
    if (legalTargets(fen, selected).includes(square)) {
      applyMove(selected, square);
      return;
    }
    setSelected(legalTargets(fen, square).length ? square : null);
  };

  const showHint = async () => {
    if (!canPlay || hintLoading) return;
    const token = ++hintTokenRef.current;
    const hintFen = fen;
    setHintLoading(true);
    setMessage({ text: "Recherche d'un bon coup…", tone: "info" });
    try {
      const review = await EngineManager.get().reviewPosition({
        fen: hintFen,
        depth: Math.max(8, Math.round(settings.adaptedDepth * 0.8)),
        movetime: Math.max(350, Math.min(1600, Math.round(settings.timeLimit * 1000))),
        multipv: 2,
        elo,
      });
      if (token !== hintTokenRef.current || fenRef.current !== hintFen) return;
      setHint({ from: review.best.from, to: review.best.to, san: review.best.san });
      setHintsUsed((value) => value + 1);
      setMessage({
        text: `Indice : ${review.best.san}. La flèche verte montre le coup.`,
        tone: "info",
      });
    } catch (cause) {
      if (token !== hintTokenRef.current) return;
      setMessage({
        text: cause instanceof Error ? cause.message : "Indice indisponible.",
        tone: "error",
      });
    } finally {
      if (token === hintTokenRef.current) setHintLoading(false);
    }
  };

  const undo = () => {
    if (phase !== "playing" || thinking || !canUndo) return;
    const { snapshot, remaining } = popSnapshotForUser(snapshots, userColor);
    if (!snapshot) return;
    botTokenRef.current += 1;
    setFen(snapshot.fen);
    fenRef.current = snapshot.fen;
    historyRef.current = snapshot.history;
    setHistory(snapshot.history);
    lastMoveRef.current = snapshot.lastMove;
    setLastMove(snapshot.lastMove);
    clocksRef.current = snapshot.clocks;
    setClocks(snapshot.clocks);
    setSnapshots(remaining);
    setSelected(null);
    setHint(null);
    setThinking(false);
    setMessage({ text: "Coup annulé : vous rejouez depuis votre dernière position.", tone: "info" });
  };

  const resign = () => {
    if (phase !== "playing") return;
    botTokenRef.current += 1;
    hintTokenRef.current += 1;
    setHintLoading(false);
    setHint(null);
    setPhase("over");
    setResult({ winner: other(userColor), reason: "Abandon" });
    setMessage({
      text: "Vous avez abandonné. La partie est terminée.",
      tone: "info",
    });
  };

  const movePairs: Array<{ number: number; white?: string; black?: string }> = [];
  for (let index = 0; index < history.length; index += 2) {
    movePairs.push({
      number: index / 2 + 1,
      white: history[index],
      black: history[index + 1],
    });
  }

  if (phase === "setup") {
    return (
      <TrainingShell
        eyebrow="Jeu libre"
        title="Jouer librement"
        subtitle="Choisissez l'Elo du bot, votre couleur et la cadence. Le bot utilise le moteur bridé, avec des erreurs réalistes plutôt que des coups aléatoires."
        icon={Bot}
        onBack={onBack}
      >
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="panel rounded-xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[13px] font-bold text-[#e6f1ea]">Niveau du bot</h2>
                <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                  Le moteur reçoit votre Elo cible. En dessous de 600, il joue un coup légal
                  plausible, avec une préférence pour les captures et les échecs.
                </p>
              </div>
              <Tag tone="green" dot>
                {elo} Elo
              </Tag>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <input
                type="range"
                min={400}
                max={2800}
                step={50}
                value={Math.min(2800, elo)}
                onChange={(event) => setElo(Number(event.target.value))}
                className="h-1.5 flex-1 accent-[#65e6a4]"
                aria-label="Elo du bot"
              />
              <input
                type="number"
                min={400}
                max={3600}
                step={50}
                value={elo}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setElo(Number.isFinite(value) ? Math.max(400, Math.min(3600, value)) : 400);
                }}
                className="glass-input w-[82px] rounded-lg px-2 py-1.5 font-mono text-[11px] text-[#dce8e1] outline-none"
                aria-label="Elo du bot (saisie)"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {ELO_CHIPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setElo(value)}
                  className={`rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                    elo === value
                      ? "border-[#4c8a6d] bg-[#183026] text-[#9df1c4]"
                      : "border-[#293a32] bg-[#111d18] text-[#7d9187] hover:text-[#c5d2cb]"
                  }`}
                >
                  {value >= 2800 ? "2800+" : value}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="text-[10px] font-extrabold text-[#7d9187]">
                  Votre couleur
                </h3>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {[
                    { id: "w" as const, label: "Blancs" },
                    { id: "b" as const, label: "Noirs" },
                    { id: "random" as const, label: "Aléatoire" },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setColorChoice(option.id)}
                      className={`rounded-lg border px-2 py-2 text-[10px] font-bold transition ${
                        colorChoice === option.id
                          ? "border-[#4c8a6d] bg-[#183026] text-[#9df1c4]"
                          : "border-[#29343a] bg-[#0d1418] text-[#85938e] hover:text-[#d5deda]"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-extrabold text-[#7d9187]">
                  Cadence
                </h3>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {CADENCES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setCadence(option.id)}
                      className={`rounded-lg border px-2 py-2 text-left transition ${
                        cadence === option.id
                          ? "border-[#4c8a6d] bg-[#183026]"
                          : "border-[#29343a] bg-[#0d1418] hover:border-[#33444d]"
                      }`}
                    >
                      <span className={`block text-[10px] font-bold ${cadence === option.id ? "text-[#9df1c4]" : "text-[#c5d2cb]"}`}>
                        {option.label}
                      </span>
                      <span className="block text-[10px] text-[#71847a]">{option.detail}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button type="button" onClick={startGame} className="btn-primary flex h-9 items-center gap-1.5 rounded-lg px-4 text-[10.5px] font-bold">
                <Sparkles size={13} /> Démarrer la partie
              </button>
              <span className="text-[9px] text-[#7d9187]">
                Indices et annulation disponibles pendant la partie.
              </span>
            </div>
          </section>

          <aside className="panel rounded-xl p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
                <Bot size={15} />
              </span>
              <div>
                <h2 className="text-[12px] font-bold text-[#e6f1ea]">Comment joue le bot</h2>
                <p className="text-[9px] text-[#7d9187]">Moteur bridé + sélection humaine</p>
              </div>
            </div>
            <ul className="mt-3 space-y-2 text-[9.5px] leading-relaxed text-[#85938e]">
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Candidats réels.</strong> Le moteur analyse
                plusieurs coups avec MultiPV, puis le bot en choisit un selon votre Elo.
              </li>
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Erreurs réalistes.</strong> À bas Elo, le bot
                peut choisir un coup inférieur mais plausible : capture, échec ou pièce active.
              </li>
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Pas de triche.</strong> Aucun coup n'est joué
                hors des règles ; le résultat est lu dans la position réelle.
              </li>
            </ul>
            <p className="mt-3 text-[10px] leading-relaxed text-[#7d9187]">
              Astuce : commencez autour de votre Elo réel, puis augmentez de 100 points quand
              vous gagnez deux parties de suite.
            </p>
          </aside>
        </div>
      </TrainingShell>
    );
  }

  return (
    <TrainingShell
      eyebrow="Jeu libre"
      title={`Vous (${colorLabel(userColor)}) contre le bot ${elo}`}
      subtitle={`${cadenceConfig.label} · ${hintsUsed} indice${hintsUsed > 1 ? "s" : ""} utilisé${hintsUsed > 1 ? "s" : ""}`}
      icon={Bot}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={leaveGame}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <RotateCcw size={12} /> Nouvelle partie
          </button>
          <Tag tone={finished ? "neutral" : "green"} dot>
            {finished ? "Terminée" : thinking ? "Bot…" : "En cours"}
          </Tag>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_350px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[520px]">
            <ChessBoard
              fen={fen}
              orientation={userColor}
              interactive={canPlay}
              onSquareClick={handleSquareClick}
              onPieceDrop={(from, to) => applyMove(from, to)}
              selectedSquare={selected}
              targets={targets}
              lastMove={lastMove}
              bestAlternativeMove={hint ? { from: hint.from, to: hint.to } : null}
              showArrows={Boolean(hint) && settings.showArrows}
              showCoordinates={settings.showCoordinates}
              animationsEnabled={settings.animations}
            />
          </div>
          <div className="mx-auto mt-2 flex max-w-[520px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
            <span className="flex items-center gap-1.5">
              {thinking && <LoaderCircle size={11} className="animate-spin text-[#65e6a4]" />}
              {finished
                ? "Partie terminée"
                : thinking
                  ? "Le bot réfléchit…"
                  : turn === userColor
                    ? "À vous de jouer"
                    : "Trait à l'adversaire"}
            </span>
            <span className="font-mono text-[#9fb0a7]">
              {history.length} coup{history.length > 1 ? "s" : ""} · trait aux {colorLabel(turn).toLowerCase()}
            </span>
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <section className="panel rounded-xl p-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-[10px] font-extrabold text-[#7d9187]">
                <Clock3 size={12} /> Pendule
              </h2>
              <span className="text-[10px] text-[#7d9187]">{cadenceConfig.label}</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {(["w", "b"] as const).map((side) => {
                const isUser = side === userColor;
                const active = phase === "playing" && turn === side;
                return (
                  <div
                    key={side}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-2 transition ${
                      active
                        ? "border-[#4c8a6d] bg-[#183026]"
                        : "border-[#24322c] bg-[#0e1713]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[10px] font-bold text-[#c5d2cb]">
                      <span className={`h-2 w-2 rounded-full ${side === "w" ? "bg-[#e8f0eb]" : "bg-[#26323a] border border-[#5b6b62]"}`} />
                      {isUser ? "Vous" : "Bot"} · {colorLabel(side)}
                    </span>
                    <span className={`font-mono text-[14px] font-bold ${active ? "text-[#9df1c4]" : "text-[#b9c8c0]"}`}>
                      {cadence === "none" ? "∞" : formatClock(clocks[side])}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel rounded-xl p-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={showHint}
                disabled={!canPlay || hintLoading}
                className="btn-ghost flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[9.5px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
              >
                {hintLoading ? <LoaderCircle size={12} className="animate-spin" /> : <Eye size={12} />}
                Indice
              </button>
              <button
                type="button"
                onClick={undo}
                disabled={phase !== "playing" || thinking || !canUndo}
                className="btn-ghost flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[9.5px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 size={12} /> Annuler
              </button>
              <button
                type="button"
                onClick={resign}
                disabled={phase !== "playing"}
                className="btn-ghost flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[9.5px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Flag size={12} /> Abandonner
              </button>
            </div>

            {message && (
              <div className={`mt-2 rounded-lg border px-2.5 py-2 text-[9.5px] font-semibold leading-relaxed ${toneClass(message.tone)}`}>
                {message.text}
              </div>
            )}

            {result && (
              <div className="mt-2 rounded-lg border border-[#315244] bg-[#13251c] px-2.5 py-2">
                <p className="text-[10px] font-bold text-[#9df1c4]">
                  {result.winner ? `${colorLabel(result.winner)} gagnent` : "Partie nulle"}
                </p>
                <p className="mt-0.5 text-[10px] text-[#7d9187]">{result.reason}</p>
              </div>
            )}

            {phase === "over" && (
              <button
                type="button"
                onClick={startGame}
                className="btn-primary mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[9.5px] font-bold"
              >
                <RotateCcw size={12} /> Rejouer avec les mêmes réglages
              </button>
            )}
          </section>

          <section className="panel flex min-h-0 flex-1 flex-col rounded-xl p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Coups joués
              </h2>
              <span className="text-[10px] text-[#7d9187]">{history.length}</span>
            </div>
            <div className="scroll-thin mt-2 max-h-[230px] min-h-[80px] overflow-y-auto pr-1">
              {movePairs.length === 0 ? (
                <p className="text-[9px] text-[#7d9187]">La partie commence.</p>
              ) : (
                <ol className="space-y-0.5 font-mono text-[9.5px]">
                  {movePairs.map((pair) => (
                    <li key={pair.number} className="grid grid-cols-[26px_1fr_1fr] gap-1 rounded px-1 py-0.5 odd:bg-white/[0.02]">
                      <span className="text-[#7d9187]">{pair.number}.</span>
                      <span className="text-[#d5deda]">{pair.white ?? ""}</span>
                      <span className="text-[#9fb0a7]">{pair.black ?? ""}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="mt-2 border-t border-[#1f2a25] pt-2">
              <div className="flex items-center justify-between text-[10px] text-[#7d9187]">
                <span>Niveau du bot</span>
                <span className="font-mono text-[#9fb0a7]">{elo} Elo</span>
              </div>
              <Progress value={Math.min(100, (history.length / 60) * 100)} label="Longueur de la partie" />
            </div>
          </section>
        </aside>
      </div>
    </TrainingShell>
  );
}
