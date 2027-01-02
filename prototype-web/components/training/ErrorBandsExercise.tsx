import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ExternalLink,
  Eye,
  LoaderCircle,
  RotateCcw,
  ShieldAlert,
  Target,
  TriangleAlert,
  TrendingDown,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import { legalTargets, moveFromFen, terminalPosition } from "../../lib/chess";
import { EngineManager } from "../../lib/engine/manager";
import type { Classification } from "../../lib/engine/classify";
import { pickBotCandidate, provokeTargetForElo } from "../../lib/engine/bot";
import {
  ERROR_BANDS,
  ERROR_BAND_DIVERGENCES,
  ERROR_BAND_SOURCES,
  bandById,
  bandForElo,
  bandTrend,
  diagnoseError,
  loadErrorBandProfile,
  recordErrorBandSession,
  recurringErrors,
  remediationExercise,
  saveErrorBandProfile,
  sourceById,
  updateSessionCorrected,
  type ErrorBandId,
  type ErrorBandProfile,
  type ErrorBandSessionMove,
  type ErrorBandSessionRecord,
  type ErrorCategory,
  type ErrorDiagnosis,
} from "../../lib/training/errorBands";
import type { TrainingExerciseId } from "./TrainingMenu";
import { ClassificationBadge } from "../ClassificationBadge";
import ChessBoard from "../ChessBoard";
import { Progress, Tag } from "../ui";
import TrainingShell from "./TrainingShell";

type View = "setup" | "playing" | "report" | "drill";
type MessageTone = "success" | "error" | "info";

interface Message {
  text: string;
  tone: MessageTone;
}

interface LastMove {
  from: string;
  to: string;
}

interface SessionState {
  bandId: ErrorBandId;
  userElo: number;
  fen: string;
  history: string[];
  lastMove: LastMove | null;
  moves: ErrorBandSessionMove[];
  botThinking: boolean;
  startedAt: number;
}

interface ErrorReportItem {
  index: number;
  moveNumber: number;
  playedSan: string;
  bestSan: string;
  bestUci: string;
  bestFrom: string;
  bestTo: string;
  fenBefore: string;
  uci: string;
  lossCp: number;
  classification: Classification;
  diagnosis: ErrorDiagnosis;
}

interface SessionReport {
  sessionId: string;
  bandId: ErrorBandId;
  userElo: number;
  moves: number;
  items: ErrorReportItem[];
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  errors: number;
  correctedIds: number[];
}

interface DrillState {
  item: ErrorReportItem;
  fen: string;
  lastMove: LastMove | null;
  selected: string | null;
  message: Message | null;
  hint: { from: string; to: string; san: string } | null;
  solved: boolean;
  attempts: number;
}

const SESSION_MOVE_LIMIT = 12;

const EXERCISE_LABELS: Record<ReturnType<typeof remediationExercise>, string> = {
  tactics: "Tactiques",
  endgames: "Finales",
  openings: "Ouvertures",
  "mate-n": "Mat en N",
  coach: "Apprendre avec l'entraîneur",
};

function toneClass(tone: MessageTone): string {
  if (tone === "success") return "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]";
  if (tone === "error") return "border-[#5a302f] bg-[#251514] text-[#ff9a96]";
  return "border-[#33423a] bg-[#17221c] text-[#c5d2cb]";
}

function fullmoveOf(fen: string): number {
  return Number(fen.split(" ")[5] ?? 1);
}

function severityTone(severity: ErrorDiagnosis["severity"]): "green" | "amber" | "red" | "neutral" {
  if (severity === "blunder") return "red";
  if (severity === "mistake") return "amber";
  if (severity === "inaccuracy") return "amber";
  return "green";
}

function midpoint(band: { min: number; max: number | null }): number {
  return band.max ? Math.round((band.min + band.max) / 2) : 2200;
}

export default function ErrorBandsExercise({
  settings,
  userElo,
  onBack,
  onOpenExercise,
}: {
  settings: AppSettings;
  userElo: number;
  onBack: () => void;
  onOpenExercise: (id: TrainingExerciseId) => void;
}) {
  const initialBand = useMemo(() => bandForElo(userElo), [userElo]);
  const [view, setView] = useState<View>("setup");
  const [eloInput, setEloInput] = useState(() => Math.max(400, Math.min(2800, userElo)));
  const [selectedBandId, setSelectedBandId] = useState<ErrorBandId>(initialBand.id);
  const [profile, setProfile] = useState<ErrorBandProfile>(() => loadErrorBandProfile());
  const [session, setSession] = useState<SessionState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [report, setReport] = useState<SessionReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzeTotal, setAnalyzeTotal] = useState(0);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [drill, setDrill] = useState<DrillState | null>(null);

  const sessionRef = useRef<SessionState | null>(session);
  const botTokenRef = useRef(0);
  const analysisRunRef = useRef(0);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    return () => {
      // Leaving the screen invalidates any running end-of-session analysis.
      analysisRunRef.current += 1;
      botTokenRef.current += 1;
    };
  }, []);

  const band = bandById(selectedBandId);
  const turn = (session?.fen.split(" ")[1] === "b" ? "b" : "w") as "w" | "b";
  const canPlay =
    view === "playing" && Boolean(session) && !session?.botThinking && turn === "w";
  const targets = canPlay && session ? legalTargets(session.fen, selected) : [];

  const applyElo = (value: number) => {
    const safe = Number.isFinite(value) ? Math.max(400, Math.min(2800, Math.round(value))) : 400;
    setEloInput(safe);
    setSelectedBandId(bandForElo(safe).id);
  };

  const chooseBand = (id: ErrorBandId) => {
    const next = bandById(id);
    setSelectedBandId(id);
    setEloInput(midpoint(next));
  };

  const startSession = () => {
    const startBand = bandById(selectedBandId);
    botTokenRef.current += 1;
    analysisRunRef.current += 1;
    setSession({
      bandId: startBand.id,
      userElo: eloInput,
      fen: startBand.start.fen,
      history: [...startBand.start.moves],
      lastMove: null,
      moves: [],
      botThinking: false,
      startedAt: Date.now(),
    });
    setSelected(null);
    setMessage(null);
    setReport(null);
    setAnalysisError(null);
    setAnalyzing(false);
    setAnalyzeProgress(0);
    setAnalyzeTotal(0);
    setDrill(null);
    setView("playing");
  };

  const backToSetup = () => {
    analysisRunRef.current += 1;
    botTokenRef.current += 1;
    setAnalyzing(false);
    setView("setup");
  };

  const finishSession = async (stateOverride?: SessionState) => {
    const state = stateOverride ?? sessionRef.current;
    if (!state || state.moves.length === 0) {
      setView("setup");
      return;
    }
    const run = ++analysisRunRef.current;
    botTokenRef.current += 1;
    setView("report");
    setReport(null);
    setAnalyzing(true);
    setAnalyzeProgress(0);
    setAnalyzeTotal(state.moves.length);
    setAnalysisError(null);

    const depth = Math.max(8, Math.round(settings.adaptedDepth * 0.9));
    const movetime = Math.max(
      300,
      Math.min(900, Math.round(settings.timeLimit * 600))
    );
    const items: ErrorReportItem[] = [];
    let inaccuracies = 0;
    let mistakes = 0;
    let blunders = 0;
    const categories: Partial<Record<ErrorCategory, number>> = {};

    try {
      for (const [index, move] of state.moves.entries()) {
        if (run !== analysisRunRef.current) return;
        setAnalyzeProgress(index + 1);
        const analysis = await EngineManager.get().classifyPlayedMove(
          move.fenBefore,
          move.uci,
          state.userElo,
          depth,
          movetime
        );
        if (run !== analysisRunRef.current) return;
        const diagnosis = diagnoseError({
          bandId: state.bandId,
          beforeFen: move.fenBefore,
          afterFen: move.fenAfter,
          uci: move.uci,
          playedSan: move.san,
          bestSan: analysis.best.san,
          lossCp: analysis.lossCp,
          classification: analysis.classification.key,
        });
        if (diagnosis.severity === "inaccuracy") inaccuracies += 1;
        if (diagnosis.severity === "mistake") mistakes += 1;
        if (diagnosis.severity === "blunder") blunders += 1;
        if (diagnosis.severity !== "fine") {
          categories[diagnosis.category] = (categories[diagnosis.category] ?? 0) + 1;
        }
        items.push({
          index,
          moveNumber: fullmoveOf(move.fenBefore),
          playedSan: move.san,
          bestSan: analysis.best.san,
          bestUci: analysis.best.uci,
          bestFrom: analysis.best.from,
          bestTo: analysis.best.to,
          fenBefore: move.fenBefore,
          uci: move.uci,
          lossCp: analysis.lossCp,
          classification: analysis.classification,
          diagnosis,
        });
      }

      if (run !== analysisRunRef.current) return;
      const errors = inaccuracies + mistakes + blunders;
      const sessionId = `eb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const record: ErrorBandSessionRecord = {
        id: sessionId,
        at: Date.now(),
        bandId: state.bandId,
        userElo: state.userElo,
        moves: state.moves.length,
        inaccuracies,
        mistakes,
        blunders,
        errors,
        categories,
        corrected: 0,
      };
      setProfile((previous) => {
        const next = recordErrorBandSession(previous, record);
        saveErrorBandProfile(next);
        return next;
      });
      setReport({
        sessionId,
        bandId: state.bandId,
        userElo: state.userElo,
        moves: state.moves.length,
        items,
        inaccuracies,
        mistakes,
        blunders,
        errors,
        correctedIds: [],
      });
    } catch (cause) {
      if (run !== analysisRunRef.current) return;
      setAnalysisError(
        cause instanceof Error
          ? cause.message
          : "L'analyse de la session a échoué. Aucun bilan n'a été inventé."
      );
    } finally {
      if (run === analysisRunRef.current) setAnalyzing(false);
    }
  };

  const playUserMove = (from: string, to: string) => {
    const state = sessionRef.current;
    if (!state || view !== "playing" || state.botThinking) return;
    if (state.fen.split(" ")[1] !== "w") return;
    const move = moveFromFen(state.fen, from, to);
    if (!move.ok || !move.fen || !move.uci) {
      setMessage({ text: move.error ?? "Coup illégal.", tone: "error" });
      return;
    }
    const sessionMove: ErrorBandSessionMove = {
      fenBefore: state.fen,
      fenAfter: move.fen,
      uci: move.uci,
      san: move.san ?? move.uci,
    };
    const next: SessionState = {
      ...state,
      fen: move.fen,
      history: [...state.history, sessionMove.san],
      lastMove: { from: move.from ?? from, to: move.to ?? to },
      moves: [...state.moves, sessionMove],
      botThinking: false,
    };
    sessionRef.current = next;
    setSession(next);
    setSelected(null);
    setMessage(null);

    const terminal = terminalPosition(move.fen);
    if (terminal) {
      void finishSession(next);
      return;
    }
    if (next.moves.length >= SESSION_MOVE_LIMIT) {
      void finishSession(next);
    }
  };

  const handleSquareClick = (square: string) => {
    if (!canPlay || !session) return;
    if (!selected) {
      if (legalTargets(session.fen, square).length) setSelected(square);
      return;
    }
    if (selected === square) {
      setSelected(null);
      return;
    }
    if (legalTargets(session.fen, selected).includes(square)) {
      playUserMove(selected, square);
      return;
    }
    setSelected(legalTargets(session.fen, square).length ? square : null);
  };

  // Bot replies in provoke style. It never announces the target.
  useEffect(() => {
    if (view !== "playing" || !session) return;
    if (session.fen.split(" ")[1] !== "b") return;
    if (terminalPosition(session.fen)) return;

    const token = ++botTokenRef.current;
    let cancelled = false;
    const current = session;
    setSession((previous) => (previous ? { ...previous, botThinking: true } : previous));
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const candidates = await EngineManager.get().botCandidates({
            fen: current.fen,
            elo: current.userElo,
            depth: Math.max(8, Math.round(settings.adaptedDepth * 0.9)),
            movetime: Math.max(250, Math.min(1200, Math.round(settings.timeLimit * 1000))),
          });
          if (cancelled || token !== botTokenRef.current) return;
          const pick = pickBotCandidate(candidates.candidates, {
            elo: current.userElo,
            style: "provoke",
            provokeTarget: provokeTargetForElo(current.userElo),
          });
          if (!pick) throw new Error("Aucun coup légal pour le bot.");
          const move = moveFromFen(current.fen, pick.from, pick.to, pick.promotion ?? "q");
          if (!move.ok || !move.fen) throw new Error(move.error ?? "Coup du bot illégal.");
          const latest = sessionRef.current;
          if (!latest || latest.fen !== current.fen) return;
          const next: SessionState = {
            ...latest,
            fen: move.fen,
            history: [...latest.history, move.san ?? pick.san],
            lastMove: { from: pick.from, to: pick.to },
            botThinking: false,
          };
          sessionRef.current = next;
          setSession(next);
          if (terminalPosition(move.fen)) {
            void finishSession(next);
          }
        } catch (cause) {
          if (cancelled || token !== botTokenRef.current) return;
          setSession((previous) =>
            previous ? { ...previous, botThinking: false } : previous
          );
          setMessage({
            text:
              cause instanceof Error
                ? cause.message
                : "Le bot n'a pas pu jouer. Vérifiez que le moteur est disponible.",
            tone: "error",
          });
        }
      })();
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // The current position is captured in `current`; the effect only re-runs on
    // a new position or a view change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.fen, view]);

  const openDrill = (item: ErrorReportItem) => {
    setDrill({
      item,
      fen: item.fenBefore,
      lastMove: null,
      selected: null,
      message: null,
      hint: null,
      solved: false,
      attempts: 0,
    });
    setView("drill");
  };

  const playDrillMove = (from: string, to: string) => {
    if (!drill || drill.solved) return;
    const move = moveFromFen(drill.fen, from, to);
    if (!move.ok || !move.fen || !move.uci) {
      setDrill({ ...drill, message: { text: move.error ?? "Coup illégal.", tone: "error" } });
      return;
    }
    if (move.uci === drill.item.bestUci) {
      const nextCorrected = drill.item.index;
      setDrill({
        ...drill,
        fen: move.fen,
        lastMove: { from: move.from ?? from, to: move.to ?? to },
        solved: true,
        selected: null,
        message: {
          text: `Bien vu : ${drill.item.bestSan} est le meilleur coup.`,
          tone: "success",
        },
      });
      if (report && !report.correctedIds.includes(nextCorrected)) {
        const correctedIds = [...report.correctedIds, nextCorrected];
        setReport({ ...report, correctedIds });
        setProfile((previous) => {
          const next = updateSessionCorrected(previous, report.sessionId, correctedIds.length);
          saveErrorBandProfile(next);
          return next;
        });
      }
      return;
    }
    setDrill({
      ...drill,
      selected: null,
      attempts: drill.attempts + 1,
      message: {
        text: "Ce n'est pas le meilleur coup. Cherchez une autre idée, ou demandez un indice.",
        tone: "error",
      },
    });
  };

  const handleDrillSquare = (square: string) => {
    if (!drill || drill.solved) return;
    if (!drill.selected) {
      if (legalTargets(drill.fen, square).length) {
        setDrill({ ...drill, selected: square });
      }
      return;
    }
    if (drill.selected === square) {
      setDrill({ ...drill, selected: null });
      return;
    }
    if (legalTargets(drill.fen, drill.selected).includes(square)) {
      playDrillMove(drill.selected, square);
      return;
    }
    setDrill({
      ...drill,
      selected: legalTargets(drill.fen, square).length ? square : null,
    });
  };

  const revealDrill = () => {
    if (!drill) return;
    setDrill({
      ...drill,
      selected: drill.item.bestFrom,
      hint: {
        from: drill.item.bestFrom,
        to: drill.item.bestTo,
        san: drill.item.bestSan,
      },
      message: {
        text: `Le meilleur coup était ${drill.item.bestSan}. La flèche verte le montre.`,
        tone: "info",
      },
    });
  };

  const recurring = recurringErrors(profile);
  const trend = report ? bandTrend(profile, report.bandId) : bandTrend(profile, selectedBandId);
  const trendMax = Math.max(1, ...trend.map((point) => point.errorsPerTenMoves));

  if (view === "setup") {
    return (
      <TrainingShell
        eyebrow="Erreurs par tranche d'Elo"
        title="Erreurs courantes de mon Elo"
        subtitle="Le bot provoque les situations typiques de votre tranche, sans vous les annoncer. À la fin, vous recevez un bilan avec le meilleur coup et des exercices de rattrapage."
        icon={ShieldAlert}
        onBack={onBack}
        actions={
          <Tag tone="green" dot>
            {profile.sessions.length} session{profile.sessions.length > 1 ? "s" : ""} suivie{profile.sessions.length > 1 ? "s" : ""}
          </Tag>
        }
      >
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="panel rounded-xl p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[13px] font-bold text-[#e6f1ea]">Votre Elo</h2>
                <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                  La tranche est déduite de votre Elo, mais vous pouvez la choisir manuellement
                  pour travailler une faiblesse précise.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={400}
                  max={2800}
                  step={50}
                  value={eloInput}
                  onChange={(event) => applyElo(Number(event.target.value))}
                  className="glass-input w-[92px] rounded-lg px-2 py-1.5 font-mono text-[11px] text-[#dce8e1] outline-none"
                  aria-label="Votre Elo"
                />
                <Tag tone="green">{band.label}</Tag>
              </div>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {ERROR_BANDS.map((item) => {
                const active = item.id === selectedBandId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseBand(item.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      active
                        ? "border-[#4c8a6d] bg-[#183026]"
                        : "border-[#29343a] bg-[#0d1418] hover:border-[#33444d]"
                    }`}
                  >
                    <span className={`block font-mono text-[12px] font-bold ${active ? "text-[#9df1c4]" : "text-[#d5deda]"}`}>
                      {item.label}
                    </span>
                    <span className="mt-1 block text-[10px] leading-relaxed text-[#71847a]">
                      {item.errors.length} erreurs typiques
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-xl border border-[#2b4a3a] bg-[#0e1b15] p-3">
              <div className="flex items-start gap-2">
                <Target size={15} className="mt-0.5 shrink-0 text-[#7fe0aa]" />
                <div>
                  <h3 className="text-[11px] font-bold text-[#dff3e7]">
                    Tranche {band.label} — priorité
                  </h3>
                  <p className="mt-1 text-[9.5px] leading-relaxed text-[#8fa79a]">{band.summary}</p>
                  <p className="mt-1.5 text-[9.5px] font-semibold leading-relaxed text-[#b9d6c8]">
                    {band.priority}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
                {band.errors.map((error) => (
                  <div key={error.id} className="rounded-lg border border-[#24322c] bg-[#0b1410] px-2.5 py-2">
                    <p className="text-[9.5px] font-bold text-[#c5d2cb]">{error.name}</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-[#6f8578]">{error.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startSession}
                className="btn-primary flex h-9 items-center gap-1.5 rounded-lg px-4 text-[10.5px] font-bold"
              >
                <Target size={13} /> Commencer la session
              </button>
              <span className="text-[9px] text-[#7d9187]">
                Position de départ : {band.start.label} · vous jouez les Blancs · {SESSION_MOVE_LIMIT} coups maximum.
              </span>
            </div>
          </section>

          <aside className="flex flex-col gap-3">
            <section className="panel rounded-xl p-4">
              <h2 className="flex items-center gap-1.5 text-[10px] font-extrabold text-[#7d9187]">
                <BookOpen size={12} /> Sources et divergences
              </h2>
              <div className="mt-2 space-y-2">
                {ERROR_BAND_SOURCES.map((source) => (
                  <a
                    key={source.id}
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2 transition hover:border-[#3d6a52]"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[9.5px] font-bold leading-snug text-[#c5d2cb]">{source.title}</span>
                      <ExternalLink size={10} className="mt-0.5 shrink-0 text-[#65a184]" />
                    </span>
                    <span className="mt-0.5 block text-[9.5px] text-[#6f8578]">{source.author}</span>
                    <span className="mt-1 block text-[10px] leading-relaxed text-[#85938e]">{source.finding}</span>
                  </a>
                ))}
              </div>
              <details className="mt-2 rounded-lg border border-[#29343a] bg-[#0d1418] px-2.5 py-2">
                <summary className="cursor-pointer text-[9px] font-bold text-[#b9c8c0]">
                  Divergences entre les sources
                </summary>
                <div className="mt-2 space-y-2">
                  {ERROR_BAND_DIVERGENCES.map((divergence) => (
                    <div key={divergence.topic}>
                      <p className="text-[10px] font-bold text-[#c5d2cb]">{divergence.topic}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-[#7d9187]">{divergence.detail}</p>
                    </div>
                  ))}
                </div>
              </details>
            </section>

            <section className="panel rounded-xl p-4">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Votre suivi
              </h2>
              {profile.sessions.length === 0 ? (
                <p className="mt-2 text-[9px] leading-relaxed text-[#7d9187]">
                  Aucune session enregistrée. Le premier bilan créera votre profil local.
                </p>
              ) : (
                <>
                  <div className="mt-2 space-y-1.5">
                    {recurring.map((item) => (
                      <div key={item.category} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[9px] text-[#a9bab1]">{item.label}</span>
                        <span className="font-mono text-[9px] font-bold text-[#e0a96d]">{item.count}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 border-t border-[#1f2a25] pt-2">
                    <p className="text-[10px] text-[#7d9187]">Dernières sessions de la tranche {band.label}</p>
                    <div className="mt-1.5 flex h-10 items-end gap-1">
                      {trend.length === 0 ? (
                        <span className="text-[10px] text-[#4f6258]">Pas encore de données.</span>
                      ) : (
                        trend.map((point) => (
                          <div
                            key={point.at}
                            title={`${point.errors} erreur(s) sur ${point.moves} coups`}
                            className="flex-1 rounded-t bg-[#4fbf85]"
                            style={{ height: `${Math.max(8, (point.errorsPerTenMoves / trendMax) * 100)}%` }}
                          />
                        ))
                      )}
                    </div>
                    <p className="mt-1 text-[9.5px] text-[#7d9187]">Erreurs pour 10 coups joués (plus bas = mieux).</p>
                  </div>
                </>
              )}
            </section>
          </aside>
        </div>
      </TrainingShell>
    );
  }

  if (view === "playing" && session) {
    const movePairs: Array<{ number: number; white?: string; black?: string }> = [];
    for (let index = 0; index < session.history.length; index += 2) {
      movePairs.push({
        number: index / 2 + 1,
        white: session.history[index],
        black: session.history[index + 1],
      });
    }
    return (
      <TrainingShell
        eyebrow={`Tranche ${bandById(session.bandId).label}`}
        title="Session silencieuse"
        subtitle="Le bot cherche à créer les situations typiques de votre tranche. Aucune classification n'est affichée pendant la partie : le bilan arrive à la fin."
        icon={ShieldAlert}
        onBack={onBack}
        actions={
          <Tag tone="amber" dot>
            Bilan à la fin
          </Tag>
        }
      >
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_350px]">
          <section className="panel rounded-xl p-3">
            <div className="mx-auto max-w-[520px]">
              <ChessBoard
                fen={session.fen}
                orientation="w"
                interactive={canPlay}
                onSquareClick={handleSquareClick}
                onPieceDrop={playUserMove}
                selectedSquare={selected}
                targets={targets}
                lastMove={session.lastMove}
                showArrows={false}
                showCoordinates={settings.showCoordinates}
                animationsEnabled={settings.animations}
              />
            </div>
            <div className="mx-auto mt-2 flex max-w-[520px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
              <span className="flex items-center gap-1.5">
                {session.botThinking && <LoaderCircle size={11} className="animate-spin text-[#65e6a4]" />}
                {session.botThinking
                  ? "Le bot réfléchit…"
                  : turn === "w"
                    ? "À vous de jouer"
                    : "Trait au bot"}
              </span>
              <span className="font-mono text-[#9fb0a7]">
                {session.moves.length} / {SESSION_MOVE_LIMIT} de vos coups
              </span>
            </div>
          </section>

          <aside className="flex min-w-0 flex-col gap-3">
            <section className="panel rounded-xl p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                  Progression
                </h2>
                <span className="font-mono text-[9px] text-[#9fb0a7]">{session.moves.length}/{SESSION_MOVE_LIMIT}</span>
              </div>
              <div className="mt-2">
                <Progress
                  value={(session.moves.length / SESSION_MOVE_LIMIT) * 100}
                  label="Progression de la session"
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-1.5">
                  <span className="block text-[#7d9187]">Tranche</span>
                  <span className="font-mono font-bold text-[#c5d2cb]">{bandById(session.bandId).label}</span>
                </div>
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-1.5">
                  <span className="block text-[#7d9187]">Votre Elo</span>
                  <span className="font-mono font-bold text-[#c5d2cb]">{session.userElo}</span>
                </div>
              </div>
              {message && (
                <div className={`mt-2 rounded-lg border px-2.5 py-2 text-[9.5px] font-semibold leading-relaxed ${toneClass(message.tone)}`}>
                  {message.text}
                </div>
              )}
              <button
                type="button"
                onClick={() => void finishSession()}
                disabled={session.moves.length === 0 || session.botThinking}
                className="btn-ghost mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[9.5px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check size={12} /> Terminer et voir le bilan
              </button>
              <p className="mt-2 text-[9.5px] leading-relaxed text-[#7d9187]">
                Vous pouvez terminer à tout moment après votre premier coup. Le bot ne révèle
                jamais ce qu'il prépare.
              </p>
            </section>

            <section className="panel flex min-h-0 flex-1 flex-col rounded-xl p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                  Coups joués
                </h2>
                <span className="text-[10px] text-[#7d9187]">{session.history.length}</span>
              </div>
              <div className="scroll-thin mt-2 max-h-[280px] min-h-[90px] overflow-y-auto pr-1">
                <ol className="space-y-0.5 font-mono text-[9.5px]">
                  {movePairs.map((pair) => (
                    <li key={pair.number} className="grid grid-cols-[26px_1fr_1fr] gap-1 rounded px-1 py-0.5 odd:bg-white/[0.02]">
                      <span className="text-[#7d9187]">{pair.number}.</span>
                      <span className="text-[#d5deda]">{pair.white ?? ""}</span>
                      <span className="text-[#9fb0a7]">{pair.black ?? ""}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          </aside>
        </div>
      </TrainingShell>
    );
  }

  if (view === "drill" && drill) {
    const drillTargets = legalTargets(drill.fen, drill.selected);
    const exercise = remediationExercise(drill.item.diagnosis.category);
    return (
      <TrainingShell
        eyebrow={`Rattrapage · ${drill.item.diagnosis.label}`}
        title="Rejouer le moment"
        subtitle={`Position avant votre coup ${drill.item.moveNumber}. ${drill.item.playedSan}. Retrouvez le meilleur coup.`}
        icon={Target}
        onBack={onBack}
        actions={
          <button
            type="button"
            onClick={() => {
              setDrill(null);
              setView("report");
            }}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <ChevronLeft size={12} /> Retour au bilan
          </button>
        }
      >
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_350px]">
          <section className="panel rounded-xl p-3">
            <div className="mx-auto max-w-[500px]">
              <ChessBoard
                fen={drill.fen}
                orientation="w"
                interactive={!drill.solved}
                onSquareClick={handleDrillSquare}
                onPieceDrop={playDrillMove}
                selectedSquare={drill.selected}
                targets={drill.solved ? [] : drillTargets}
                lastMove={drill.lastMove}
                bestAlternativeMove={drill.hint ? { from: drill.hint.from, to: drill.hint.to } : null}
                showArrows={Boolean(drill.hint)}
                showCoordinates={settings.showCoordinates}
                animationsEnabled={settings.animations}
              />
            </div>
            <div className="mx-auto mt-2 flex max-w-[500px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
              <span>{drill.solved ? "Position corrigée" : "À vous de retrouver le meilleur coup"}</span>
              <span className="font-mono text-[#9fb0a7]">{drill.attempts} tentative{drill.attempts > 1 ? "s" : ""}</span>
            </div>
          </section>

          <aside className="flex flex-col gap-3">
            <section className="panel rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <Tag tone={severityTone(drill.item.diagnosis.severity)} dot>
                  {drill.item.diagnosis.label}
                </Tag>
                <ClassificationBadge classification={drill.item.classification} showLabel />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[#a9bab1]">
                {drill.item.diagnosis.explanation}
              </p>
              <div className="mt-2 rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2 text-[9px] leading-relaxed text-[#85938e]">
                <strong className="text-[#c5d2cb]">Exercice ciblé :</strong> {drill.item.diagnosis.drill}
              </div>
              {drill.message && (
                <div className={`mt-2 rounded-lg border px-2.5 py-2 text-[9.5px] font-semibold leading-relaxed ${toneClass(drill.message.tone)}`}>
                  {drill.message.text}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={revealDrill}
                  disabled={drill.solved}
                  className="btn-ghost flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[9.5px] font-bold disabled:opacity-40"
                >
                  <Eye size={12} /> Voir le meilleur coup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrill(null);
                    setView("report");
                  }}
                  className="btn-ghost flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[9.5px] font-bold"
                >
                  <ChevronLeft size={12} /> Bilan
                </button>
              </div>
            </section>

            <section className="panel rounded-xl p-4">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Aller plus loin
              </h2>
              <p className="mt-1.5 text-[9px] leading-relaxed text-[#7d9187]">
                Cette erreur se travaille aussi dans un exercice dédié.
              </p>
              <button
                type="button"
                onClick={() => onOpenExercise(exercise)}
                className="btn-primary mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[9.5px] font-bold"
              >
                Ouvrir {EXERCISE_LABELS[exercise]} <ArrowRight size={12} />
              </button>
            </section>
          </aside>
        </div>
      </TrainingShell>
    );
  }

  // Report view (including the analysis progress).
  return (
    <TrainingShell
      eyebrow="Bilan de session"
      title={report ? `Tranche ${bandById(report.bandId).label}` : "Analyse de la session"}
      subtitle={
        report
          ? `${report.moves} coups joués · ${report.errors} erreur${report.errors > 1 ? "s" : ""} détectée${report.errors > 1 ? "s" : ""} · ${report.correctedIds.length} correction${report.correctedIds.length > 1 ? "s" : ""}`
          : "Le moteur classe vos coups. Aucune erreur n'est annoncée avant la fin."
      }
      icon={ShieldAlert}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={startSession}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <RotateCcw size={12} /> Rejouer la tranche
          </button>
          <button
            type="button"
            onClick={backToSetup}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
          >
            <Target size={12} /> Changer de tranche
          </button>
        </>
      }
    >
      {analyzing && (
        <section className="panel rounded-xl p-5">
          <div className="flex items-center gap-3">
            <LoaderCircle size={20} className="animate-spin text-[#65e6a4]" />
            <div>
              <h2 className="text-[13px] font-bold text-[#e6f1ea]">Analyse des coups…</h2>
              <p className="mt-0.5 text-[9.5px] text-[#7d9187]">
                {analyzeProgress} / {analyzeTotal} coups classés par le moteur.
              </p>
            </div>
          </div>
          <div className="mt-3">
            <Progress
              value={analyzeTotal ? (analyzeProgress / analyzeTotal) * 100 : 0}
              label="Progression de l'analyse"
            />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[#7d9187]">
            Chaque coup est comparé au meilleur coup de la position. Le bilan n'affiche que des
            diagnostics fondés sur la position et l'évaluation du moteur.
          </p>
        </section>
      )}

      {analysisError && !analyzing && (
        <section className="panel rounded-xl p-5">
          <div className="flex items-start gap-2">
            <TriangleAlert size={17} className="mt-0.5 shrink-0 text-[#ff9a96]" />
            <div>
              <h2 className="text-[13px] font-bold text-[#ffb3ae]">Analyse impossible</h2>
              <p className="mt-1 text-[10px] leading-relaxed text-[#c5d2cb]">{analysisError}</p>
              <button
                type="button"
                onClick={() => void finishSession()}
                className="btn-ghost mt-3 flex h-8 items-center gap-1.5 rounded-lg px-3 text-[9.5px] font-bold"
              >
                <RotateCcw size={12} /> Réessayer
              </button>
            </div>
          </div>
        </section>
      )}

      {report && !analyzing && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-3">
            <section className="panel rounded-xl p-4">
              <div className="grid gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                  <p className="text-[9.5px] text-[#7d9187]">Coups</p>
                  <p className="mt-0.5 font-mono text-[18px] font-bold text-[#e6f1ea]">{report.moves}</p>
                </div>
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                  <p className="text-[9.5px] text-[#7d9187]">Erreurs</p>
                  <p className="mt-0.5 font-mono text-[18px] font-bold text-[#f5b960]">{report.errors}</p>
                </div>
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                  <p className="text-[9.5px] text-[#7d9187]">Gaffes</p>
                  <p className="mt-0.5 font-mono text-[18px] font-bold text-[#ff9a96]">{report.blunders}</p>
                </div>
                <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                  <p className="text-[9.5px] text-[#7d9187]">Corrigées</p>
                  <p className="mt-0.5 font-mono text-[18px] font-bold text-[#8be8b6]">
                    {report.correctedIds.length}/{report.errors}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-[10px] text-[#7d9187]">
                  <span>Coups sans erreur</span>
                  <span className="font-mono text-[#b9d6c8]">
                    {report.moves > 0 ? Math.round(((report.moves - report.errors) / report.moves) * 100) : 0} %
                  </span>
                </div>
                <Progress
                  value={report.moves > 0 ? ((report.moves - report.errors) / report.moves) * 100 : 0}
                  label="Coups sans erreur"
                />
              </div>
              <p className="mt-3 text-[9px] leading-relaxed text-[#85938e]">
                Le bot a joué en style provocateur : il a cherché des pièces en prise, des motifs
                tactiques et des tensions, sans vous les signaler. Les erreurs ci-dessous sont
                classées à partir de la position réelle et de l'évaluation du moteur.
              </p>
            </section>

            <section className="panel rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[10px] font-extrabold text-[#7d9187]">
                  <TriangleAlert size={12} /> Erreurs détectées
                </h2>
                <span className="text-[10px] text-[#7d9187]">{report.items.filter((item) => item.diagnosis.severity !== "fine").length}</span>
              </div>
              {report.items.filter((item) => item.diagnosis.severity !== "fine").length === 0 ? (
                <div className="mt-3 rounded-lg border border-[#2b5c47] bg-[#14251e] px-3 py-3">
                  <p className="text-[10px] font-bold text-[#8be8b6]">Aucune erreur significative détectée.</p>
                  <p className="mt-1 text-[9px] leading-relaxed text-[#a9d8bd]">
                    Continuez avec un Elo de bot plus élevé ou une tranche supérieure pour
                    augmenter la difficulté.
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {report.items
                    .filter((item) => item.diagnosis.severity !== "fine")
                    .map((item) => {
                      const exercise = remediationExercise(item.diagnosis.category);
                      return (
                        <article
                          key={`${item.index}-${item.uci}`}
                          className="rounded-lg border border-[#29343a] bg-[#0d1418] p-3"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[9px] text-[#7d9187]">{item.moveNumber}.</span>
                            <ClassificationBadge classification={item.classification} showLabel />
                            <Tag tone={severityTone(item.diagnosis.severity)}>{item.diagnosis.label}</Tag>
                            <span className="ml-auto font-mono text-[9px] text-[#7d9187]">
                              −{(item.lossCp / 100).toFixed(2).replace(".", ",")} pion{item.lossCp >= 200 ? "s" : ""}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[10px] leading-relaxed text-[#c5d2cb]">
                            <strong className="text-[#e6f1ea]">{item.playedSan}</strong>
                            <span className="text-[#7d9187]"> → meilleur : </span>
                            <strong className="text-[#8be8b6]">{item.bestSan}</strong>
                          </p>
                          <p className="mt-1 text-[9px] leading-relaxed text-[#85938e]">
                            {item.diagnosis.explanation}
                          </p>
                          {item.diagnosis.typicalErrorId && (
                            <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                              Erreur typique de la tranche :{" "}
                              <strong className="text-[#b9c8c0]">
                                {bandById(report.bandId).errors.find((error) => error.id === item.diagnosis.typicalErrorId)?.name ?? item.diagnosis.label}
                              </strong>
                            </p>
                          )}
                          <div className="mt-1.5 rounded-md border border-[#24322c] bg-[#0b1410] px-2 py-1.5 text-[10px] leading-relaxed text-[#8fa79a]">
                            <strong className="text-[#b9d6c8]">Rattrapage :</strong> {item.diagnosis.drill}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDrill(item)}
                              className="btn-ghost flex h-7 items-center gap-1.5 rounded-md px-2 text-[10px] font-bold"
                            >
                              <RotateCcw size={10} /> Rejouer la position
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenExercise(exercise)}
                              className="btn-ghost flex h-7 items-center gap-1.5 rounded-md px-2 text-[10px] font-bold"
                            >
                              {EXERCISE_LABELS[exercise]} <ArrowRight size={10} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                </div>
              )}
            </section>
          </div>

          <aside className="flex flex-col gap-3">
            <section className="panel rounded-xl p-4">
              <h2 className="flex items-center gap-1.5 text-[10px] font-extrabold text-[#7d9187]">
                <TrendingDown size={12} /> Erreurs récurrentes
              </h2>
              {recurring.length === 0 ? (
                <p className="mt-2 text-[9px] text-[#7d9187]">Pas encore assez de sessions.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {recurring.map((item) => {
                    const max = Math.max(...recurring.map((entry) => entry.count), 1);
                    return (
                      <div key={item.category}>
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="truncate text-[#b9c8c0]">{item.label}</span>
                          <span className="font-mono text-[#e0a96d]">{item.count}</span>
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#1c252a]">
                          <div
                            className="h-full rounded-full bg-[#e6a34f]"
                            style={{ width: `${(item.count / max) * 100}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="mt-2 text-[9.5px] leading-relaxed text-[#7d9187]">
                Ces totaux cumulent toutes vos sessions, toutes tranches confondues.
              </p>
            </section>

            <section className="panel rounded-xl p-4">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Évolution · tranche {bandById(report.bandId).label}
              </h2>
              <div className="mt-2 flex h-16 items-end gap-1.5">
                {trend.length === 0 ? (
                  <span className="text-[10px] text-[#4f6258]">Pas encore de données.</span>
                ) : (
                  trend.map((point) => (
                    <div key={point.at} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t bg-[#4fbf85]"
                        style={{ height: `${Math.max(8, (point.errorsPerTenMoves / trendMax) * 60)}px` }}
                        title={`${point.errors} erreur(s) sur ${point.moves} coups`}
                      />
                      <span className="font-mono text-[9px] text-[#7d9187]">
                        {point.errors}/{point.moves}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <p className="mt-1 text-[9.5px] leading-relaxed text-[#7d9187]">
                Erreurs par session. La hauteur est normalisée sur votre historique.
              </p>
            </section>

            <section className="panel rounded-xl p-4">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Ce que dit la recherche
              </h2>
              <p className="mt-1.5 text-[9px] leading-relaxed text-[#85938e]">
                {bandById(report.bandId).summary}
              </p>
              <div className="mt-2 space-y-1.5">
                {bandById(report.bandId).sourceIds.map((id) => {
                  const source = sourceById(id);
                  if (!source) return null;
                  return (
                    <a
                      key={id}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-1.5 text-[10px] leading-relaxed text-[#84cfa8] hover:text-[#9df1c4]"
                    >
                      <ExternalLink size={9} className="mt-0.5 shrink-0" />
                      <span>{source.author}</span>
                    </a>
                  );
                })}
              </div>
              <details className="mt-2 rounded-lg border border-[#29343a] bg-[#0d1418] px-2.5 py-2">
                <summary className="cursor-pointer text-[10px] font-bold text-[#b9c8c0]">
                  Divergences
                </summary>
                <div className="mt-1.5 space-y-1.5">
                  {ERROR_BAND_DIVERGENCES.map((divergence) => (
                    <p key={divergence.topic} className="text-[9.5px] leading-relaxed text-[#7d9187]">
                      <strong className="text-[#a9bab1]">{divergence.topic} :</strong> {divergence.detail}
                    </p>
                  ))}
                </div>
              </details>
            </section>
          </aside>
        </div>
      )}
    </TrainingShell>
  );
}
