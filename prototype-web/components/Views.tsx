import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  ExternalLink,
  Gauge,
  HardDrive,
  Info,
  LoaderCircle,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trash2,
  Trophy,
} from "lucide-react";
import type { ImportedGame } from "../lib/data";
import type { AppSettings } from "../lib/settings";
import {
  classificationFor,
  type Classification,
  type ClassificationKey,
} from "../lib/engine/classify";
import type { EngineSelfTest, EngineStatus } from "../lib/engine/manager";
import { CancelledError, EngineManager } from "../lib/engine/manager";
import { formatElo, planEngineLevel } from "../lib/engine/elo";
import type { HistoryEntry } from "../lib/chess";
import { legalTargets, moveFromFen, positionLabel } from "../lib/chess";
import {
  createRandomTrainingHistory,
  EMPTY_TRAINING,
  historyFromPgn,
  loadTrainingStats,
  saveTrainingStats,
  type TrainingStats,
} from "../lib/game";
import type { ChessComIdentity } from "../lib/chesscom/identity";
import { identityInitials } from "../lib/chesscom/identity";
import { scrollMainToTop } from "../lib/scroll";
import { ClassificationBadge } from "./ClassificationBadge";
import ChessBoard from "./ChessBoard";
import { countryFlag } from "./chesscom/PlayerStrip";
import { Avatar, Modal, PageHeader, Tag } from "./ui";
import TrainingMenu, { type TrainingExerciseId } from "./training/TrainingMenu";
import TacticsExercise from "./training/TacticsExercise";
import EndgamesExercise from "./training/EndgamesExercise";
import OpeningsExercise from "./training/OpeningsExercise";
import MateExercise from "./training/MateExercise";
import MyErrorsExercise from "./training/MyErrorsExercise";
import FreePlayExercise from "./training/FreePlayExercise";
import ErrorBandsExercise from "./training/ErrorBandsExercise";
import CoachPlayExercise from "./training/CoachPlayExercise";

function formatNumber(value: number): string {
  return value.toLocaleString("fr-FR");
}

/* ------------------------------------------------------------------ */
/* Moteur                                                              */
/* ------------------------------------------------------------------ */

export function EnginesView({
  status,
  onTest,
  onOpenSettings,
  onNotify,
}: {
  status: EngineStatus;
  onTest: () => Promise<EngineSelfTest>;
  onOpenSettings: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}) {
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<EngineSelfTest | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const runTest = async () => {
    setTesting(true);
    setTestError(null);
    try {
      const result = await onTest();
      setTest(result);
      onNotify(`Auto-test réussi · meilleur coup ${result.bestmove} à la profondeur ${result.depth}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Auto-test impossible.";
      setTestError(message);
      onNotify(message, "error");
    } finally {
      setTesting(false);
    }
  };

  const rangeLabel = status.range ? `${formatElo(status.range.min)}–${formatElo(status.range.max)}` : "non lue";
  const levels = [600, 1000, 1320, 1850, 2400, 3000, 3190, 3600].map((elo) => ({
    elo,
    plan: planEngineLevel(elo, status.range),
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Pilotage UCI"
        title="Moteurs & niveaux"
        subtitle="Stockfish 19 Lite WASM est embarqué dans l'application. Les options sont lues dynamiquement en UCI ; aucune analyse n'est simulée."
        icon={Cpu}
        actions={
          <>
            <button onClick={onOpenSettings} className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold">
              <Settings2 size={12} /> Réglages
            </button>
            <button
              onClick={() => void runTest()}
              disabled={testing || !status.ready}
              className="btn-primary flex h-[34px] items-center gap-1.5 rounded-lg px-3.5 text-[10.5px] font-bold disabled:opacity-50"
            >
              {testing ? <LoaderCircle size={13} className="spin-slow" /> : <Play size={13} />}
              {testing ? "Test en cours…" : "Tester le moteur"}
            </button>
          </>
        }
      />

      <div className="grid gap-3 xl:grid-cols-[1fr_340px]">
        <div>
          <div className="panel rounded-xl p-3.5">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3f7559] bg-[#163024]">
                <Cpu size={20} className="text-[#82e5ae]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-bold text-[#dde9e3]">{status.name}</span>
                  <Tag tone={status.ready ? "green" : status.error ? "red" : "amber"} dot className="!text-[9.5px]">
                    {status.ready ? "Prêt" : status.error ? "Erreur" : "Chargement"}
                  </Tag>
                  <span className="font-mono text-[10px] text-[#789083]">WASM · single-thread</span>
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-[#7d9187]">
                  <HardDrive size={9} className="mr-1 inline" /> {status.enginePath}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {["UCI_LimitStrength", "UCI_Elo", "Skill Level", "MultiPV", "Hash", "Threads"].map((option) => (
                    <span
                      key={option}
                      className="rounded border border-[#29373d] bg-[#10191d] px-1.5 py-[2px] font-mono text-[9.5px] text-[#7b9185]"
                    >
                      {option}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            {status.error && (
              <div className="mt-3 rounded-lg border border-[#5b3432] bg-[#211615] px-2.5 py-2 text-[9px] leading-relaxed text-[#e1a19d]">
                {status.error}
              </div>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-[#28363b] bg-[#0c1417] px-2.5 py-2">
                <div className="text-[9.5px] font-bold text-[#7d9187]">Plage UCI_Elo</div>
                <div className="mt-0.5 font-mono text-[12px] font-semibold text-[#dcece3]">{rangeLabel}</div>
              </div>
              <div className="rounded-lg border border-[#28363b] bg-[#0c1417] px-2.5 py-2">
                <div className="text-[9.5px] font-bold text-[#7d9187]">Recherche pleine force</div>
                <div className="mt-0.5 font-mono text-[12px] font-semibold text-[#dcece3]">Skill 20 · sans limite</div>
              </div>
              <div className="rounded-lg border border-[#28363b] bg-[#0c1417] px-2.5 py-2">
                <div className="text-[9.5px] font-bold text-[#7d9187]">Classification</div>
                <div className="mt-0.5 font-mono text-[12px] font-semibold text-[#dcece3]">MultiPV ≥ 5 · searchmoves</div>
              </div>
            </div>
          </div>

          <div className="panel mt-3 overflow-hidden rounded-xl">
            <div className="flex items-center justify-between border-b border-[#202b31] px-3.5 py-2.5">
              <div>
                <div className="text-[11px] font-bold text-[#d7e4dd]">Conversion Elo demandé → configuration UCI</div>
                <div className="mt-0.5 text-[10px] text-[#7d9187]">
                  Les valeurs sont calculées avec la plage réellement lue sur ce moteur.
                </div>
              </div>
              <Tag tone="neutral" className="!text-[9.5px]">
                dynamique
              </Tag>
            </div>
            <div className="divide-y divide-[#1b262b]">
              {levels.map(({ elo, plan }) => (
                <div key={elo} className="grid grid-cols-[58px_78px_1fr] items-center gap-2 px-3.5 py-2 text-[9px] sm:grid-cols-[64px_92px_1fr]">
                  <span className="font-mono font-semibold text-[#c9d9d0]">{formatElo(elo)}</span>
                  <span
                    className={`w-fit rounded border px-1.5 py-[2px] font-mono text-[9px] ${
                      plan.mode === "uci"
                        ? "border-[#35557b] bg-[#142338] text-[#9dc0ff]"
                        : plan.mode === "max"
                        ? "border-[#326d50] bg-[#153424] text-[#85eab5]"
                        : "border-[#5b462a] bg-[#211a10] text-[#e2bd83]"
                    }`}
                  >
                    {plan.mode}
                  </span>
                  <span className="truncate font-mono text-[10px] text-[#7b9185]">{plan.message}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel mt-3 rounded-xl p-3.5">
            <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#d7e3dd]">
              <Gauge size={13} className="text-[#76b995]" /> Mode bas niveau
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-[#6f8478]">
              Sous la plage <span className="font-mono">UCI_Elo</span>, ChessCoach n'utilise pas l'option « Nodes » (qui
              n'existe pas en UCI). Il envoie <span className="font-mono">Skill Level 0</span>, une recherche MultiPV 8
              avec <span className="font-mono">go nodes N</span>, puis tire un coup avec le poids{" "}
              <span className="font-mono">exp(−perte/T)</span>. En dessous de 600 Elo, le coup est légal et aléatoire.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="panel rounded-xl p-3.5">
            <div className="flex items-center justify-between">
              <div className="text-[10.5px] font-bold text-[#d7e3dd]">Auto-test réel</div>
              <Tag tone={test ? "green" : "neutral"} dot className="!text-[9px]">
                {test ? "réussi" : "en attente"}
              </Tag>
            </div>
            {test ? (
              <div className="mt-2 space-y-1.5 text-[9px]">
                {[
                  ["Meilleur coup", test.bestmove],
                  ["Profondeur", String(test.depth)],
                  ["Nœuds", formatNumber(test.nodes)],
                  ["Temps", `${Math.round(test.timeMs)} ms`],
                  ["Lignes", String(test.lines)],
                  ["Plage", test.range ? `${test.range.min}–${test.range.max}` : "non lue"],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-2">
                    <span className="text-[#7d9187]">{label}</span>
                    <span className="font-mono text-[#a9bdb2]">{value}</span>
                  </div>
                ))}
                <div className="mt-1.5 rounded-md border border-[#2b493a] bg-[#12231b] px-2 py-1.5 text-[10px] text-[#8eb8a1]">
                  Recherche UCI exécutée sur la position initiale, sans résultat simulé.
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[9px] leading-relaxed text-[#65796d]">
                Lancez un court calcul réel pour vérifier le Worker, les options et le meilleur coup renvoyé.
              </p>
            )}
            {testError && (
              <div className="mt-2 rounded-md border border-[#5b3432] bg-[#211615] px-2 py-1.5 text-[10px] text-[#e1a19d]">
                {testError}
              </div>
            )}
            <button
              onClick={() => void runTest()}
              disabled={testing || !status.ready}
              className="btn-ghost mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[9.5px] font-semibold disabled:opacity-40"
            >
              {testing ? <LoaderCircle size={11} className="spin-slow" /> : <RefreshCw size={11} />}
              {testing ? "Calcul…" : "Relancer l'auto-test"}
            </button>
          </div>

          <div className="panel rounded-xl p-3.5">
            <div className="flex items-center justify-between">
              <div className="text-[10.5px] font-bold text-[#d7e3dd]">Plage UCI lue</div>
              <Tag tone={status.range ? "green" : "amber"} dot className="!text-[9px]">
                {status.range ? "dynamique" : "indisponible"}
              </Tag>
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <div className="text-[9.5px] text-[#7d9187]">min</div>
                <div className="mt-0.5 font-mono text-[19px] font-semibold text-[#dcece3]">
                  {status.range ? formatElo(status.range.min) : "—"}
                </div>
              </div>
              <span className="mx-3 mb-1.5 h-px flex-1 bg-[#2c3b3a]" />
              <div className="text-right">
                <div className="text-[9.5px] text-[#7d9187]">max</div>
                <div className="mt-0.5 font-mono text-[19px] font-semibold text-[#dcece3]">
                  {status.range ? formatElo(status.range.max) : "—"}
                </div>
              </div>
            </div>
            <div className="mt-2 rounded-lg border border-[#473d29] bg-[#1f1a11] p-2.5 text-[10px] leading-relaxed text-[#c9ad7e]">
              <Info size={11} className="mr-1 inline" /> L'Elo UCI n'est pas un Elo Chess.com. Votre Elo pilote à la fois
              la classification et le coup adapté.
            </div>
          </div>

          <div className="panel rounded-xl p-3.5">
            <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#d7e3dd]">
              <Database size={12} className="text-[#7d9dbd]" /> Fichiers embarqués
            </div>
            <div className="mt-2 space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6f8478]">Worker</span>
                <span className="truncate font-mono text-[#9eb1a7]">stockfish-19-lite-single.js</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6f8478]">WASM</span>
                <span className="truncate font-mono text-[#9eb1a7]">stockfish-19-lite-single.wasm</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6f8478]">Licence</span>
                <span className="truncate font-mono text-[#9eb1a7]">GPL-3.0</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Entraînement                                                        */
/* ------------------------------------------------------------------ */

interface TrainingExercise {
  history: HistoryEntry[];
  label: string;
  fen: string;
}

interface TrainingResult {
  classification: Classification;
  bestSan: string;
  bestUci: string;
  bestFrom: string;
  bestTo: string;
  lossCp: number;
  playedSan: string;
}

const TRAINING_CLASSIFICATION_KEYS: ClassificationKey[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
  "missed",
  "book",
];

/** Rebuild a classification from a stored history key, ignoring unknown keys. */
function trainingClassification(key: string): Classification | null {
  return (TRAINING_CLASSIFICATION_KEYS as string[]).includes(key)
    ? classificationFor(key as ClassificationKey)
    : null;
}

function formatTrainingMoment(at: number): string {
  if (!at) return "—";
  try {
    return new Date(at).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function formatTrainingTime(at: number): string {
  if (!at) return "";
  try {
    return new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function TrainingView({
  userElo,
  settings,
  currentFen,
  currentLabel,
  games,
  identity,
  onOpenSettings,
  onOpenChessCom,
  onAnalyzePosition,
  onUserEloChange,
  onNotify,
}: {
  userElo: number;
  settings: AppSettings;
  currentFen: string;
  currentLabel: string;
  games: ImportedGame[];
  identity?: ChessComIdentity | null;
  onOpenSettings: () => void;
  onOpenChessCom?: () => void;
  onAnalyzePosition: (fen: string, label?: string) => void;
  onUserEloChange: (elo: number) => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}) {
  const [stats, setStats] = useState<TrainingStats>(() => loadTrainingStats());
  // The section root is a menu of exercises; each exercise gets its own screen.
  const [screen, setScreen] = useState<"menu" | TrainingExerciseId>("menu");
  useEffect(() => {
    scrollMainToTop();
  }, [screen]);
  const [source, setSource] = useState<"current" | "random" | "game">("current");
  const [gameId, setGameId] = useState(games[0]?.id ?? "");
  const [exercise, setExercise] = useState<TrainingExercise | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [playedFen, setPlayedFen] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [result, setResult] = useState<TrainingResult | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedResult, setExpandedResult] = useState<string | null>(null);
  const tokenRef = useRef(0);

  useEffect(() => {
    setStats(loadTrainingStats());
    return () => {
      tokenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!games.some((game) => game.id === gameId)) setGameId(games[0]?.id ?? "");
  }, [games, gameId]);

  const gauge = Math.min(100, Math.max(0, ((userElo - 100) / 3500) * 100));
  const success = stats.positions > 0 ? (stats.best / stats.positions) * 100 : 0;

  const buildExercise = (): TrainingExercise | null => {
    if (source === "current") {
      return {
        history: [{ san: currentLabel || "Position courante", fen: currentFen }],
        label: currentLabel || "Position courante",
        fen: currentFen,
      };
    }
    if (source === "random") {
      const history = createRandomTrainingHistory(12);
      const last = history[history.length - 1];
      return { history, label: "Position légale aléatoire", fen: last.fen };
    }
    const game = games.find((item) => item.id === gameId) ?? games[0];
    if (!game) {
      onNotify("Importez d'abord une partie pour utiliser cette source.", "error");
      return null;
    }
    const parsed = historyFromPgn(game.pgn);
    if (!parsed.ok || !parsed.history) {
      onNotify(parsed.error ?? "Partie illisible.", "error");
      return null;
    }
    const maxIndex = parsed.history.length - 1;
    if (maxIndex < 1) {
      onNotify("Cette partie ne contient aucun coup exploitable.", "error");
      return null;
    }
    const index = 1 + Math.floor(Math.random() * maxIndex);
    const history = parsed.history.slice(0, index + 1);
    const last = history[history.length - 1];
    return {
      history,
      label: `${game.white} – ${game.black} · coup ${index}`,
      fen: last.fen,
    };
  };

  const startExercise = () => {
    const next = buildExercise();
    if (!next) return;
    tokenRef.current += 1;
    setExercise(next);
    setPlayedFen(null);
    setLastMove(null);
    setSelectedSquare(null);
    setResult(null);
    setError(null);
    setClassifying(false);
    if (!sessionActive) {
      setSessionActive(true);
      const now = Date.now();
      setStats((previous) => {
        const nextStats = { ...previous, sessions: previous.sessions + 1, lastAt: now };
        saveTrainingStats(nextStats);
        return nextStats;
      });
    }
  };

  const finishSession = () => {
    tokenRef.current += 1;
    setSessionActive(false);
    setExercise(null);
    setResult(null);
    setPlayedFen(null);
    setLastMove(null);
    setSelectedSquare(null);
    setClassifying(false);
    setError(null);
  };

  const resetTraining = () => {
    const empty: TrainingStats = { ...EMPTY_TRAINING, history: [] };
    setStats(empty);
    saveTrainingStats(empty);
    setConfirmClear(false);
    setExpandedResult(null);
    onNotify("Statistiques d'entraînement effacées", "info");
  };

  const classify = async (exerciseFen: string, uci: string, playedSan: string) => {
    const token = ++tokenRef.current;
    setClassifying(true);
    setError(null);
    try {
      const analysis = await EngineManager.get().classifyPlayedMove(
        exerciseFen,
        uci,
        userElo,
        Math.max(8, Math.round(settings.bestDepth * 0.65)),
        Math.max(350, Math.min(Math.round(settings.timeLimit * 1000), 1600))
      );
      if (token !== tokenRef.current) return;
      const nextResult: TrainingResult = {
        classification: analysis.classification,
        bestSan: analysis.best.san,
        bestUci: analysis.best.uci,
        bestFrom: analysis.best.from,
        bestTo: analysis.best.to,
        lossCp: analysis.lossCp,
        playedSan,
      };
      setResult(nextResult);
      const isBest = analysis.played.uci === analysis.best.uci;
      const now = Date.now();
      setStats((previous) => {
        const nextStats: TrainingStats = {
          ...previous,
          positions: previous.positions + 1,
          best: previous.best + (isBest ? 1 : 0),
          lastAt: now,
          history: [
            ...previous.history,
            {
              classification: analysis.classification.key,
              label: analysis.classification.label,
              san: playedSan,
              at: now,
              fen: exerciseFen,
              bestSan: analysis.best.san,
              lossCp: analysis.lossCp,
              userElo,
            },
          ].slice(-40),
        };
        saveTrainingStats(nextStats);
        return nextStats;
      });
    } catch (cause) {
      if (cause instanceof CancelledError) return;
      if (token !== tokenRef.current) return;
      // The classification failed: put the board back on the exercise position
      // so the next move is validated against the FEN actually shown.
      setPlayedFen(null);
      setLastMove(null);
      setError(cause instanceof Error ? cause.message : "Classification impossible.");
    } finally {
      if (token === tokenRef.current) setClassifying(false);
    }
  };

  const playMove = (from: string, to: string) => {
    if (!exercise || result || classifying) return;
    const fen = exercise.fen;
    const move = moveFromFen(fen, from, to);
    if (!move.ok || !move.fen || !move.uci) {
      setError(move.error ?? "Coup illégal.");
      return;
    }
    setSelectedSquare(null);
    setPlayedFen(move.fen);
    setLastMove({ from: move.from ?? from, to: move.to ?? to });
    void classify(fen, move.uci, move.san ?? move.uci);
  };

  const handleSquareClick = (square: string) => {
    if (!exercise || result || classifying) return;
    const fen = exercise.fen;
    if (!selectedSquare) {
      if (legalTargets(fen, square).length) setSelectedSquare(square);
      return;
    }
    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }
    const targets = legalTargets(fen, selectedSquare);
    if (!targets.includes(square)) {
      setSelectedSquare(legalTargets(fen, square).length ? square : null);
      return;
    }
    playMove(selectedSquare, square);
  };

  const displayFen = playedFen ?? exercise?.fen ?? currentFen;

  if (screen === "menu") {
    return <TrainingMenu onOpen={setScreen} />;
  }

  if (screen === "tactics") {
    return <TacticsExercise settings={settings} onBack={() => setScreen("menu")} />;
  }

  if (screen === "endgames") {
    return (
      <EndgamesExercise
        settings={settings}
        userElo={userElo}
        onBack={() => setScreen("menu")}
      />
    );
  }

  if (screen === "openings") {
    return <OpeningsExercise settings={settings} onBack={() => setScreen("menu")} />;
  }

  if (screen === "my-errors") {
    return (
      <MyErrorsExercise
        settings={settings}
        identity={identity}
        onOpenChessCom={onOpenChessCom}
        onNotify={onNotify}
        onBack={() => setScreen("menu")}
      />
    );
  }

  if (screen === "mate-n") {
    return <MateExercise settings={settings} onBack={() => setScreen("menu")} />;
  }

  if (screen === "free-play") {
    return (
      <FreePlayExercise
        settings={settings}
        userElo={userElo}
        onBack={() => setScreen("menu")}
      />
    );
  }

  if (screen === "error-bands") {
    return (
      <ErrorBandsExercise
        settings={settings}
        userElo={userElo}
        onBack={() => setScreen("menu")}
        onOpenExercise={setScreen}
      />
    );
  }

  if (screen === "coach") {
    return (
      <CoachPlayExercise
        settings={settings}
        userElo={userElo}
        onBack={() => setScreen("menu")}
      />
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Progression personnelle"
        title="Entraînement Elo"
        subtitle="Choisissez une position, jouez votre coup, puis laissez Stockfish classer votre décision et vous montrer le meilleur coup."
        icon={Trophy}
        actions={
          <>
            <button
              onClick={() => setScreen("menu")}
              className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
            >
              <ArrowLeft size={12} aria-hidden="true" /> Retour au menu
            </button>
            <button onClick={onOpenSettings} className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold">
              <Settings2 size={12} /> Réglages
            </button>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[340px_1fr]">
        <div className="space-y-3">
          <div className="panel relative overflow-hidden rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  setProfileOpen(true);
                }}
                className="group flex min-w-0 items-center gap-1 text-[9px] font-bold text-[#7d9187] transition hover:text-[#a9c4b5]"
                title="Ouvrir mon profil"
              >
                Mon profil
                <ChevronRight size={11} className="transition group-hover:translate-x-0.5" />
              </button>
              <Tag tone={sessionActive ? "green" : "neutral"} dot>
                {sessionActive ? "Session active" : "Prêt"}
              </Tag>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Avatar
                initials={identity ? identityInitials(identity) : "MO"}
                size={44}
                image={identity?.avatar}
                ring={Boolean(identity)}
              />
              <div className="min-w-0">
                <div className="truncate text-[11.5px] font-bold text-[#dcebe2]">
                  {identity?.username ?? "Profil"}
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[9px] text-[#8da094]">
                  {identity ? "Chess.com" : "Aucun compte connecté"}
                  {identity?.countryCode && <span>{countryFlag(identity.countryCode)}</span>}
                </div>
              </div>
              <div className="ml-auto shrink-0 text-right">
                <div className="font-mono text-[11px] font-semibold text-[#9ec5b0]">{settings.bestDepth} plis</div>
                <div className="text-[9.5px] text-[#7d9187]">profondeur</div>
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-[9.5px] text-[#8da094]">Elo de classification</span>
              <span className="font-mono text-[23px] font-semibold leading-none tracking-[-0.04em] text-[#e4f6ec]">
                {formatElo(userElo)}
              </span>
            </div>
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-[9.5px] text-[#5e7266]">
                <span>100</span>
                <span>Niveau Elo</span>
                <span>3600</span>
              </div>
              <div className="group relative flex h-4 items-center rounded-full focus-within:ring-2 focus-within:ring-[#65e6a4]/40">
                <div className="h-2 w-full rounded-full bg-[#222f35]">
                  <div
                    className="h-full rounded-full bg-[#58d795]"
                    style={{ width: `${gauge}%` }}
                  />
                </div>
                <span
                  className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0f171b] bg-[#ddf8e9] shadow"
                  style={{ left: `${gauge}%` }}
                />
                <input
                  type="range"
                  min={100}
                  max={3600}
                  step={25}
                  value={userElo}
                  onChange={(event) => onUserEloChange(Number(event.target.value))}
                  aria-label="Mon Elo"
                  aria-valuetext={`${formatElo(userElo)} Elo`}
                  title={`Elo ${formatElo(userElo)} — glissez pour modifier`}
                  className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0"
                />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 divide-x divide-[#26332f] rounded-lg border border-[#26332f] bg-[#0c1412] py-2">
              {[
                { value: String(stats.sessions), label: "sessions" },
                { value: String(stats.positions), label: "positions" },
                { value: `${success.toFixed(0)} %`, label: "meilleur" },
              ].map((stat) => (
                <div key={stat.label} className="text-center">
                  <div className="font-mono text-[12px] font-semibold text-[#d4e7dd]">{stat.value}</div>
                  <div className="mt-0.5 text-[9px] text-[#7d9187]">{stat.label}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                onClick={startExercise}
                className="btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[10.5px] font-extrabold"
              >
                {sessionActive ? <RefreshCw size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
                {sessionActive ? "Position suivante" : "Démarrer une session"}
              </button>
              {sessionActive && (
                <button onClick={finishSession} className="btn-ghost rounded-lg px-3 text-[10px] font-semibold">
                  Terminer
                </button>
              )}
            </div>
          </div>

          <div className="panel rounded-xl p-3.5">
            <button
              type="button"
              onClick={() => {
                setConfirmClear(false);
                setExpandedResult(null);
                setResultsOpen(true);
              }}
              className="group flex w-full items-center gap-2 text-[10.5px] font-bold text-[#d3e1da]"
              title="Voir tous les résultats"
            >
              <BarChart3 size={13} className="text-[#7bad93]" /> Derniers résultats
              <span className="ml-auto flex items-center gap-0.5 text-[10px] font-semibold text-[#6f9c85] opacity-80 transition group-hover:opacity-100">
                Tout voir <ChevronRight size={11} />
              </span>
            </button>
            {stats.history.length ? (
              <div className="mt-2 space-y-1">
                {stats.history.slice(-6).reverse().map((entry, index) => {
                  const classification = trainingClassification(entry.classification);
                  return (
                    <button
                      key={`${entry.at}-${index}`}
                      type="button"
                      onClick={() => {
                        setConfirmClear(false);
                        setExpandedResult(`${entry.at}-${index}`);
                        setResultsOpen(true);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-1 py-1 text-left text-[10px] transition odd:bg-white/[0.018] hover:bg-white/[0.04]"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {classification ? (
                          <ClassificationBadge classification={classification} className="!px-1 !py-0" />
                        ) : (
                          <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#5f7468]" />
                        )}
                        <span className="truncate font-mono text-[#a9c1b3]">{entry.san}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[#6e8377]">
                        <span>{entry.label}</span>
                        <span className="font-mono text-[9px] text-[#52655c]">{formatTrainingTime(entry.at)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2">
                <p className="text-[9px] leading-relaxed text-[#65796d]">
                  Aucun résultat pour l'instant. Les classifications de vos coups apparaîtront ici.
                </p>
                <button
                  onClick={startExercise}
                  className="mt-2 flex items-center gap-1.5 rounded-md border border-[#355346] bg-[#16241d] px-2 py-1 text-[9px] font-bold text-[#b7e3cb] transition hover:bg-[#1d3027]"
                >
                  <Play size={10} aria-hidden="true" /> Démarrer une session
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="panel rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-[#d7e4dd]">Source de la position</div>
                <div className="mt-0.5 text-[10px] text-[#7d9187]">Aucune flèche n'est affichée avant votre coup.</div>
              </div>
              <Tag tone="neutral" className="!text-[9.5px]">
                flèches masquées
              </Tag>
            </div>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
              {[
                { id: "current" as const, title: "Position courante", text: currentLabel || "Position affichée", icon: Target },
                { id: "random" as const, title: "Position aléatoire", text: "12 demi-coups légaux", icon: Sparkles },
                { id: "game" as const, title: "Partie importée", text: `${games.length} partie(s) disponible(s)`, icon: Swords },
              ].map((option) => {
                const Icon = option.icon;
                const isActive = source === option.id;
                return (
                  <button
                    key={option.id}
                    onClick={() => setSource(option.id)}
                    role="radio"
                    aria-checked={isActive}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      isActive
                        ? "border-[#3d6a52] bg-[#13241c]"
                        : "border-[#28363b] bg-[#0c1417] hover:border-[#3a4b44]"
                    }`}
                  >
                    <Icon size={12} aria-hidden="true" className={isActive ? "text-[#7fe0aa]" : "text-[#7d9187]"} />
                    <div className="mt-1 text-[9.5px] font-semibold text-[#c8d8d0]">{option.title}</div>
                    <div className="mt-0.5 truncate text-[9.5px] text-[#62766c]">{option.text}</div>
                  </button>
                );
              })}
            </div>
            {source === "game" && games.length > 0 && (
              <select
                value={gameId}
                onChange={(event) => setGameId(event.target.value)}
                aria-label="Choisir une partie importée"
                className="mt-2 h-[30px] w-full rounded-md border border-[#2c393f] bg-[#0a1014] px-2 text-[9.5px] text-[#b8cbc1] outline-none"
              >
                {games.map((game) => (
                  <option key={game.id} value={game.id}>
                    {game.white} – {game.black} · {game.date}
                  </option>
                ))}
              </select>
            )}
            {source === "game" && games.length === 0 && (
              <div className="mt-2 rounded-md border border-[#5b462a] bg-[#211a10] px-2.5 py-2 text-[10px] text-[#e2bd83]">
                Aucune partie importée. Utilisez « Position courante » ou « Position aléatoire ».
              </div>
            )}
          </div>

          <div className="grid gap-3 xl:grid-cols-[1fr_300px]">
            <div className="panel rounded-xl p-3">
              <div className="mx-auto max-w-[470px]">
                <ChessBoard
                  fen={displayFen}
                  orientation="w"
                  onSquareClick={handleSquareClick}
                  onPieceDrop={playMove}
                  selectedSquare={selectedSquare}
                  targets={exercise && !result ? legalTargets(exercise.fen, selectedSquare) : []}
                  bestMove={result ? { from: result.bestFrom, to: result.bestTo } : null}
                  lastMove={lastMove}
                  showArrows={Boolean(result)}
                  showCoordinates={settings.showCoordinates}
                  interactive={Boolean(exercise) && !result && !classifying}
                  animationsEnabled={settings.animations}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#7d9187]">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={10} className="text-[#5f9f80]" />
                  {exercise ? exercise.label : "Choisissez une source puis démarrez une session"}
                </span>
                <span className="font-mono">{positionLabel(displayFen).toLowerCase()}</span>
              </div>
            </div>

            <div className="panel rounded-xl p-3.5">
              <div className="flex items-center justify-between">
                <div className="text-[10.5px] font-bold text-[#d7e3dd]">Votre coup</div>
                {result && <ClassificationBadge classification={result.classification} showLabel />}
              </div>

              {!exercise && (
                <div className="mt-2 rounded-lg border border-[#28363b] bg-[#0c1417] p-2.5 text-[9px] leading-relaxed text-[#6f8478]">
                  Sélectionnez une source et cliquez sur « Démarrer une session ». Les flèches restent masquées jusqu'à
                  votre réponse.
                </div>
              )}

              {exercise && !result && !classifying && (
                <div className="mt-2 rounded-lg border border-[#28363b] bg-[#0c1417] p-2.5 text-[9px] leading-relaxed text-[#6f8478]">
                  Glissez une pièce vers sa destination, ou cliquez-la puis cliquez sa case d'arrivée. Stockfish
                  classera votre coup avec le moteur pleine force et <span className="font-mono">searchmoves</span>.
                </div>
              )}

              {classifying && (
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#28363b] bg-[#0c1417] px-2.5 py-2 text-[9px] text-[#9cafa5]">
                  <LoaderCircle size={12} className="spin-slow text-[#65e6a4]" />
                  Classification du coup par Stockfish…
                </div>
              )}

              {result && (
                <div className="mt-2 space-y-2">
                  <div className="rounded-lg border border-[#2b493a] bg-[#12231b] px-2.5 py-2">
                    <div className="text-[9.5px] font-bold text-[#6f9b85]">Coup joué</div>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <span className="font-mono text-[18px] font-semibold text-[#dff9ea]">{result.playedSan}</span>
                      <span className="text-[10px] text-[#7f9d8c]">{result.classification.detail}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#28363b] bg-[#0c1417] px-2.5 py-2">
                    <div className="text-[9.5px] font-bold text-[#7d9187]">Meilleur coup</div>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <span className="font-mono text-[16px] font-semibold text-[#b9f0d2]">{result.bestSan}</span>
                      <span className="font-mono text-[10px] text-[#7b9185]">{result.bestUci}</span>
                    </div>
                    <div className="mt-1 text-[10px] text-[#65796d]">
                      Perte : <span className="font-mono text-[#e7b775]">{(result.lossCp / 100).toFixed(2).replace(".", ",")}</span>{" "}
                      pion(s) d'évaluation
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={startExercise}
                      className="btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[9.5px] font-bold"
                    >
                      <RefreshCw size={11} aria-hidden="true" /> Position suivante
                    </button>
                    <button
                      onClick={() => onAnalyzePosition(displayFen, "Entraînement")}
                      className="btn-ghost flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[9.5px] font-semibold"
                      title="Ouvrir la position dans l'analyseur"
                    >
                      <ArrowRight size={11} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-2 rounded-md border border-[#5b3432] bg-[#211615] px-2 py-1.5 text-[10px] text-[#e1a19d]">
                  {error}
                </div>
              )}

              <div className="mt-2 border-t border-[#202c31] pt-2 text-[9.5px] leading-relaxed text-[#7d9187]">
                Classification : {settings.bestDepth} plis · {settings.timeLimit.toFixed(1)} s max · Elo {formatElo(userElo)}.
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[#2c3a40] bg-[#0e161a] px-3.5 py-2.5 text-[9px] leading-relaxed text-[#748a7e]">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-[#5f9f80]" />
            <p>
              L'entraînement utilise le vrai moteur Stockfish embarqué. Les positions aléatoires sont générées par chess.js,
              les parties importées sont rejouées, et aucune solution n'est pré-écrite.
            </p>
          </div>
        </div>
      </div>

      <Modal
        open={profileOpen}
        onClose={() => {
          setProfileOpen(false);
          setConfirmClear(false);
        }}
        title="Mon profil"
        subtitle="Votre compte Chess.com, votre niveau et vos statistiques d'entraînement."
        width="max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => setConfirmClear(true)}
              className="flex items-center gap-1.5 rounded-lg border border-[#4a2f2d] bg-[#1b1211] px-2.5 py-1.5 text-[9px] font-semibold text-[#e1a19d] transition hover:bg-[#241615]"
            >
              <Trash2 size={11} /> Effacer les statistiques
            </button>
            <div className="flex items-center gap-2">
              <button onClick={onOpenSettings} className="btn-ghost flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[9.5px] font-semibold">
                <Settings2 size={11} /> Réglages
              </button>
              <button
                onClick={() => {
                  setProfileOpen(false);
                  setConfirmClear(false);
                }}
                className="btn-primary rounded-lg px-3.5 py-1.5 text-[9.5px] font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          {confirmClear && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#5b3432] bg-[#211615] px-2.5 py-2 text-[9px] text-[#e1a19d]">
              <span>Effacer définitivement les sessions, positions et résultats enregistrés ?</span>
              <span className="flex items-center gap-1.5">
                <button
                  onClick={resetTraining}
                  className="rounded-md border border-[#7a4a46] bg-[#3a1f1d] px-2 py-1 text-[10px] font-bold text-[#ffd6d2]"
                >
                  Oui, effacer
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-[#3a454b] px-2 py-1 text-[10px] font-semibold text-[#a8b6af]"
                >
                  Annuler
                </button>
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#26343a] bg-[#0c1418] p-3">
            <Avatar
              initials={identity ? identityInitials(identity) : "MO"}
              size={52}
              image={identity?.avatar}
              ring={Boolean(identity)}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-bold text-[#e3eee8]">
                  {identity?.username ?? "Profil"}
                </span>
                {identity?.title && (
                  <Tag tone="amber" className="!py-0 !text-[9.5px]">
                    {identity.title}
                  </Tag>
                )}
                {identity?.countryCode && <span className="text-[11px]">{countryFlag(identity.countryCode)}</span>}
              </div>
              <div className="mt-0.5 text-[9.5px] text-[#7c8f84]">
                {identity
                  ? `@${identity.username} · compte Chess.com connecté`
                  : "Aucun compte Chess.com connecté."}
              </div>
            </div>
            {identity ? (
              <a
                href={`https://www.chess.com/member/${encodeURIComponent(identity.username)}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 rounded-lg border border-[#355346] bg-[#16241d] px-2.5 py-1.5 text-[9px] font-bold text-[#b7e3cb] transition hover:bg-[#1d3027]"
              >
                Profil Chess.com <ExternalLink size={10} />
              </a>
            ) : (
              onOpenChessCom && (
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenChessCom();
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[#355346] bg-[#16241d] px-2.5 py-1.5 text-[9px] font-bold text-[#b7e3cb] transition hover:bg-[#1d3027]"
                >
                  Connecter Chess.com <ArrowRight size={10} />
                </button>
              )
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {[
              { label: "Elo de classification", value: formatElo(userElo) },
              { label: "Profondeur", value: `${settings.bestDepth} plis` },
              { label: "Temps par coup", value: `${settings.timeLimit.toFixed(1)} s` },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-[#26343a] bg-[#0c1418] px-2.5 py-2">
                <div className="text-[9.5px] text-[#7d9187]">{item.label}</div>
                <div className="mt-0.5 font-mono text-[13px] font-semibold text-[#d4e7dd]">{item.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Sessions", value: String(stats.sessions) },
              { label: "Positions", value: String(stats.positions) },
              { label: "Meilleur coup", value: `${success.toFixed(0)} %` },
              { label: "Dernière activité", value: stats.lastAt ? formatTrainingMoment(stats.lastAt) : "—" },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-[#26343a] bg-[#0c1418] px-2.5 py-2">
                <div className="text-[9.5px] text-[#7d9187]">{item.label}</div>
                <div className="mt-0.5 font-mono text-[12px] font-semibold text-[#d4e7dd]">{item.value}</div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-[#2c3a40] bg-[#0e161a] px-2.5 py-2 text-[10px] leading-relaxed text-[#748a7e]">
            <Info size={11} className="mt-0.5 shrink-0 text-[#5f9f80]" />
            <span>L'Elo de classification et la profondeur viennent des réglages.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={resultsOpen}
        onClose={() => {
          setResultsOpen(false);
          setExpandedResult(null);
          setConfirmClear(false);
        }}
        title="Derniers résultats"
        subtitle="Vos coups classés par Stockfish, du plus récent au plus ancien."
        width="max-w-3xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[9px] text-[#667b6f]">
              {stats.history.length} résultat(s) · 40 max
            </span>
            <div className="flex items-center gap-2">
              {stats.history.length > 0 &&
                (confirmClear ? (
                  <>
                    <span className="text-[9px] text-[#e1a19d]">Tout effacer ?</span>
                    <button
                      onClick={resetTraining}
                      className="rounded-md border border-[#7a4a46] bg-[#3a1f1d] px-2 py-1 text-[10px] font-bold text-[#ffd6d2]"
                    >
                      Oui
                    </button>
                    <button
                      onClick={() => setConfirmClear(false)}
                      className="rounded-md border border-[#3a454b] px-2 py-1 text-[10px] font-semibold text-[#a8b6af]"
                    >
                      Annuler
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirmClear(true)}
                    className="flex items-center gap-1.5 rounded-lg border border-[#4a2f2d] bg-[#1b1211] px-2.5 py-1.5 text-[9px] font-semibold text-[#e1a19d] transition hover:bg-[#241615]"
                  >
                    <Trash2 size={11} /> Effacer
                  </button>
                ))}
              <button
                onClick={() => {
                  setResultsOpen(false);
                  setExpandedResult(null);
                  setConfirmClear(false);
                }}
                className="btn-primary rounded-lg px-3.5 py-1.5 text-[9.5px] font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        }
      >
        {stats.history.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#26343a] bg-[#0c1418] px-5 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2c4036] bg-[#13211b]">
              <BarChart3 size={20} className="text-[#7bc79f]" />
            </span>
            <p className="mt-3 max-w-[360px] text-[9.5px] leading-relaxed text-[#7c8f84]">
              Aucun résultat enregistré. Jouez un coup dans une session : sa classification, le meilleur coup et la
              perte d'évaluation apparaîtront ici.
            </p>
            <button
              onClick={() => {
                setResultsOpen(false);
                startExercise();
              }}
              className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#57d795] px-3 py-1.5 text-[9.5px] font-extrabold text-[#102014]"
            >
              <Play size={11} aria-hidden="true" /> Démarrer une session
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {[...stats.history].reverse().map((entry, index) => {
              const classification = trainingClassification(entry.classification);
              const key = `${entry.at}-${index}`;
              const expanded = expandedResult === key;
              return (
                <div key={key} className="overflow-hidden rounded-lg border border-[#26343a] bg-[#0c1418]">
                  <button
                    type="button"
                    onClick={() => setExpandedResult(expanded ? null : key)}
                    className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition hover:bg-white/[0.03]"
                  >
                    {classification ? (
                      <ClassificationBadge classification={classification} showLabel />
                    ) : (
                      <span className="text-[10px] font-semibold text-[#8b9a94]">{entry.label}</span>
                    )}
                    <span className="font-mono text-[12px] font-semibold text-[#dff9ea]">{entry.san}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-[#6e8377]">
                      {formatTrainingMoment(entry.at)}
                    </span>
                    <ChevronDown
                      size={12}
                      className={`shrink-0 text-[#65796d] transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded && (
                    <div className="border-t border-[#202c31] px-2.5 py-2 text-[9px] text-[#84978d]">
                      <div className="grid gap-1.5 sm:grid-cols-3">
                        <div>
                          <div className="text-[9.5px] text-[#7d9187]">Classification</div>
                          <div className="mt-0.5 font-semibold text-[#c8d8d0]">{entry.label}</div>
                        </div>
                        <div>
                          <div className="text-[9.5px] text-[#7d9187]">Meilleur coup</div>
                          <div className="mt-0.5 font-mono font-semibold text-[#b9f0d2]">{entry.bestSan ?? "—"}</div>
                        </div>
                        <div>
                          <div className="text-[9.5px] text-[#7d9187]">Perte</div>
                          <div className="mt-0.5 font-mono text-[#e7b775]">
                            {entry.lossCp !== undefined
                              ? `${(entry.lossCp / 100).toFixed(2).replace(".", ",")} pion(s)`
                              : "—"}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[9.5px] text-[#7d9187]">
                          Elo {entry.userElo ? formatElo(entry.userElo) : "—"} · {formatTrainingMoment(entry.at)}
                        </span>
                        {entry.fen && (
                          <button
                            onClick={() => {
                              setResultsOpen(false);
                              setExpandedResult(null);
                              onAnalyzePosition(entry.fen!, "Entraînement");
                            }}
                            className="flex items-center gap-1 rounded-md border border-[#355346] bg-[#16241d] px-2 py-1 text-[10px] font-bold text-[#b7e3cb] transition hover:bg-[#1d3027]"
                          >
                            Analyser la position <ArrowRight size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
