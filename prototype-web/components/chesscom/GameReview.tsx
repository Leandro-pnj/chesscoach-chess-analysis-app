import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  FlipVertical2,
  Lightbulb,
  LoaderCircle,
  Pause,
  Play,
  Settings2,
  Share2,
  Star,
  X,
} from "lucide-react";
import type { Color } from "../../lib/chess";
import { formatAccuracy, formatEvalBadge, moveNumberFor, movePrefixFor } from "../../lib/chesscom/format";
import { accuracyByPhase } from "../../lib/chesscom/skills";
import { buildShareText, downloadShareImage } from "../../lib/chesscom/share";
import { copyText, hasNativeBridge } from "../../lib/platform";
import type {
  ChessComProfile,
  GameReview,
  ReviewedMove,
} from "../../lib/chesscom/types";
import ChessBoard from "../ChessBoard";
import { ClassificationGlyph } from "../ClassificationBadge";
import { ChessMark, Modal } from "../ui";
import CoachAvatar from "./CoachAvatar";
import EvalGraph from "./EvalGraph";
import ReviewEvalBar from "./EvalBar";
import { PlayerStrip } from "./PlayerStrip";
import SanText from "./SanText";

interface GameReviewProps {
  review: GameReview;
  userColor: Color;
  profiles: Record<string, ChessComProfile>;
  /** Ply opened first, usually the move clicked on the summary graph. */
  initialPly?: number;
  onBack: () => void;
  onOpenSettings: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}

const KEY_CLASSIFICATIONS = new Set([
  "brilliant",
  "great",
  "inaccuracy",
  "mistake",
  "blunder",
  "missed",
]);

function isKeyMove(move: ReviewedMove): boolean {
  return KEY_CLASSIFICATIONS.has(move.classification.key);
}

function profileFor(
  profiles: Record<string, ChessComProfile>,
  name: string
): ChessComProfile | undefined {
  return profiles[name.toLowerCase()];
}

function whitePovMate(mate: number | undefined, color: Color): number | undefined {
  if (mate === undefined) return undefined;
  return color === "w" ? mate : -mate;
}

function MoveIcon({ move }: { move: ReviewedMove }) {
  if (move.classification.key === "good") return null;
  return (
    <span
      className="inline-flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full text-white"
      style={{ backgroundColor: move.classification.iconBg }}
      title={`${move.classification.label} · ${move.classification.detail}`}
    >
      <ClassificationGlyph classification={move.classification} size={7} />
    </span>
  );
}

export default function GameReview({
  review,
  userColor,
  profiles,
  initialPly = 1,
  onBack,
  onOpenSettings,
  onNotify,
}: GameReviewProps) {
  const [ply, setPly] = useState(() =>
    Math.max(0, Math.min(review.moves.length, initialPly))
  );
  const [showBest, setShowBest] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const moves = review.moves;
  const lastPly = moves.length;
  const current = ply > 0 ? moves[ply - 1] : null;
  const orientation: Color = flipped ? (userColor === "w" ? "b" : "w") : userColor;
  const topColor: Color = orientation === "w" ? "b" : "w";
  const bottomColor = orientation;
  const fen = current?.fenAfter ?? review.history[0]?.fen ?? "";
  const activeTurn: Color = fen.split(" ")[1] === "b" ? "b" : "w";
  const clocks = review.clocks[ply] ?? { w: null, b: null };
  const hasClocks = useMemo(
    () => review.clocks.some((clock) => clock.w !== null || clock.b !== null),
    [review.clocks]
  );
  const evalCp: number | null = current ? current.evalAfterCp : review.evalSeries[0]?.cp ?? null;
  // Both the centipawns and the mate distance stored here are White's point of
  // view, so the bar and the number cannot disagree.
  const evalMate = current ? current.mateAfter : review.evalSeries[0]?.mate;
  const whiteProfile = profileFor(profiles, review.info.white);
  const blackProfile = profileFor(profiles, review.info.black);
  const topProfile = topColor === "w" ? whiteProfile : blackProfile;
  const bottomProfile = bottomColor === "w" ? whiteProfile : blackProfile;
  const notablePlies = useMemo(
    () => moves.filter((move) => isKeyMove(move)).map((move) => move.ply),
    [moves]
  );
  const rows = useMemo(() => {
    const result: Array<{ number: number; white?: ReviewedMove; black?: ReviewedMove }> = [];
    for (const move of moves) {
      const number = moveNumberFor(move);
      let row = result.find((entry) => entry.number === number);
      if (!row) {
        row = { number };
        result.push(row);
      }
      if (move.color === "w") row.white = move;
      else row.black = move;
    }
    return result.sort((a, b) => a.number - b.number);
  }, [moves]);
  const currentRow = current ? moveNumberFor(current) : 0;
  const phases = useMemo(() => accuracyByPhase(review), [review]);
  const shareText = useMemo(() => buildShareText(review), [review]);

  const go = useCallback(
    (next: number) => {
      setPly(Math.max(0, Math.min(lastPly, next)));
      setShowBest(false);
      setExplainOpen(false);
      setAutoplay(false);
    },
    [lastPly]
  );

  const nextKeyPly = useMemo(() => {
    const key = moves.find((move) => move.ply > ply && isKeyMove(move));
    if (key) return key.ply;
    return moves.find((move) => move.ply > ply)?.ply ?? null;
  }, [moves, ply]);

  const goNextKey = useCallback(() => {
    if (nextKeyPly !== null) go(nextKeyPly);
  }, [go, nextKeyPly]);

  // Autoplay advances one ply at a time and stops on the final position.
  useEffect(() => {
    if (!autoplay) return;
    if (ply >= lastPly) {
      setAutoplay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPly((value) => Math.min(lastPly, value + 1));
      setShowBest(false);
    }, 820);
    return () => window.clearTimeout(timer);
  }, [autoplay, lastPly, ply]);

  // Keep the current move visible in the scrollable list.
  useEffect(() => {
    const container = listRef.current;
    const row = rowRefs.current[currentRow];
    if (!container || !row) return;
    const top = row.offsetTop - container.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < container.scrollTop || bottom > container.scrollTop + container.clientHeight) {
      container.scrollTo({
        top: Math.max(0, top - container.clientHeight / 2 + row.offsetHeight / 2),
        behavior: "smooth",
      });
    }
  }, [currentRow]);

  // Review-specific shortcuts. App.tsx ignores global shortcuts on this tab.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (typing) return;
      if (skillsOpen || shareOpen) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(ply - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(ply + 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        go(0);
      } else if (event.key === "End") {
        event.preventDefault();
        go(lastPly);
      } else if (event.key === " ") {
        if (target?.tagName === "BUTTON") return;
        event.preventDefault();
        setAutoplay((value) => {
          if (value) return false;
          if (ply >= lastPly) setPly(0);
          return true;
        });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [go, lastPly, ply, skillsOpen, shareOpen]);

  const togglePlay = () => {
    if (autoplay) {
      setAutoplay(false);
      return;
    }
    if (ply >= lastPly) setPly(0);
    setAutoplay(true);
  };

  const copyShareText = async () => {
    try {
      await copyText(shareText);
      setShareCopied(true);
      onNotify("Résumé copié dans le presse-papiers");
      window.setTimeout(() => setShareCopied(false), 2200);
    } catch {
      onNotify("Copie impossible : sélectionnez le texte manuellement.", "error");
    }
  };

  const downloadImage = async () => {
    setShareBusy(true);
    try {
      await downloadShareImage(review);
      onNotify(hasNativeBridge() ? "Image du bilan prête à partager" : "Image du bilan téléchargée");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Export PNG impossible.", "error");
    } finally {
      setShareBusy(false);
    }
  };

  const phaseItems = [
    {
      label: "Ouverture",
      value: phases.opening,
      hint: `Jusqu'au coup ${Math.ceil(phases.openingEnd / 2)}`,
    },
    {
      label: "Milieu de partie",
      value: phases.middlegame,
      hint:
        phases.endgameStart <= moves.length
          ? `Coups ${Math.ceil((phases.openingEnd + 1) / 2)} à ${Math.ceil((phases.endgameStart - 1) / 2)}`
          : `Coups ${Math.ceil((phases.openingEnd + 1) / 2)} à ${Math.ceil(moves.length / 2)}`,
    },
    {
      label: "Finale",
      value: phases.endgame,
      hint:
        phases.endgameStart <= moves.length
          ? `À partir du coup ${Math.ceil(phases.endgameStart / 2)}`
          : "Pas de finale identifiée",
    },
  ];

  return (
    <>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_405px]">
        {/* ── Board panel (left / full-width on mobile) ── */}
        <section className="panel flex min-h-0 flex-col justify-center rounded-xl px-3 py-2">
          <div className="mx-auto flex w-full flex-col justify-center" style={{ maxWidth: "min(100%, 720px)" }}>
            {/* Top player */}
            <PlayerStrip
              color={topColor}
              name={topColor === "w" ? review.info.white : review.info.black}
              rating={topColor === "w" ? review.info.whiteElo : review.info.blackElo}
              countryCode={topProfile?.countryCode}
              avatar={topProfile?.avatar}
              clock={clocks[topColor]}
              showClock={hasClocks}
              active={activeTurn === topColor}
              isYou={topColor === userColor}
            />

            {/* Board + eval bar */}
            <div className="flex items-stretch gap-2">
              <ReviewEvalBar cp={evalCp} mate={evalMate} bottomColor={orientation} className="py-0.5" />
              <div className="min-w-0 flex-1">
                <ChessBoard
                  fen={fen}
                  orientation={orientation}
                  interactive={false}
                  showArrows
                  showCoordinates
                  lastMove={current ? { from: current.from, to: current.to } : null}
                  lastMoveAccent={current?.classification.color ?? null}
                  playedMove={current ? { from: current.from, to: current.to } : null}
                  playedClassification={current?.classification ?? null}
                  bestAlternativeMove={
                    showBest && current && !current.isBest
                      ? { from: current.bestFrom, to: current.bestTo }
                      : null
                  }
                />
              </div>
            </div>

            {/* Bottom player */}
            <PlayerStrip
              color={bottomColor}
              name={bottomColor === "w" ? review.info.white : review.info.black}
              rating={bottomColor === "w" ? review.info.whiteElo : review.info.blackElo}
              countryCode={bottomProfile?.countryCode}
              avatar={bottomProfile?.avatar}
              clock={clocks[bottomColor]}
              showClock={hasClocks}
              active={activeTurn === bottomColor}
              isYou={bottomColor === userColor}
            />

            {/* Legend */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1f2a25] pt-1.5 text-[10px] text-[#788980]">
              <span className="flex items-center gap-1">
                <span className="h-1 w-4 rounded-full bg-[#f0b232]" /> coup joué
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1 w-4 rounded-full bg-[#52e5a0]" /> meilleur coup
              </span>
              {current && (
                <span className="ml-auto font-mono text-[#9fb0a7]">
                  {movePrefixFor(current)} {current.san}
                </span>
              )}
            </div>

            {/* ── Navigation bar directly below the board ── */}
            <div className="mt-2 shrink-0 border-t border-[#242e29] bg-[#0f1513] px-1 py-2">
              <div className="flex items-center justify-between gap-1.5">
                <NavButton onClick={() => go(0)} disabled={ply <= 0} label="Début de la partie">
                  <ChevronsLeft size={15} />
                </NavButton>
                <NavButton onClick={() => go(ply - 1)} disabled={ply <= 0} label="Coup précédent">
                  <ChevronLeft size={15} />
                </NavButton>
                <NavButton
                  onClick={togglePlay}
                  label={autoplay ? "Pause" : "Lecture automatique"}
                  active={autoplay}
                >
                  {autoplay ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </NavButton>
                <NavButton onClick={() => go(ply + 1)} disabled={ply >= lastPly} label="Coup suivant">
                  <ChevronRight size={15} />
                </NavButton>
                <NavButton onClick={() => go(lastPly)} disabled={ply >= lastPly} label="Fin de la partie">
                  <ChevronsRight size={15} />
                </NavButton>
                <span className="hidden font-mono text-[9.5px] text-[#52635a] sm:block">
                  {ply}/{lastPly}
                </span>
              </div>
            </div>
          </div>
        </section>

        <aside className="panel flex min-h-0 flex-col overflow-hidden rounded-xl border-[#27312c] bg-[#121817] xl:h-[calc(100vh-92px)]">
          <header className="flex h-[48px] shrink-0 items-center gap-2 border-b border-[#242e29] px-3">
            <button
              onClick={onBack}
              className="focus-ring rounded-md p-1.5 text-[#9caaa2] transition hover:bg-white/[0.05] hover:text-white"
              aria-label="Retour au bilan"
              title="Retour au bilan"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="flex items-center gap-1.5">
              <ChessMark size={20} />
              <span className="text-[12px] font-bold tracking-[-0.01em] text-[#eef5f0]">Bilan</span>
            </div>
            <div className="ml-auto flex items-center gap-1">
              <button
                onClick={() => setFlipped((value) => !value)}
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-md p-0 text-[#81928a] transition hover:bg-white/[0.05] hover:text-white"
                aria-label="Retourner l'échiquier"
                title="Retourner l'échiquier"
              >
                <FlipVertical2 size={14} />
              </button>
              <button
                onClick={onOpenSettings}
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-md p-0 text-[#81928a] transition hover:bg-white/[0.05] hover:text-white"
                aria-label="Préférences"
                title="Préférences"
              >
                <Settings2 size={14} />
              </button>
            </div>
          </header>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <div className="flex items-start gap-2">
              <CoachAvatar size={56} />
              <div className="relative min-w-0 flex-1">
                <div className="rounded-xl bg-[#f4f2e9] px-3 py-2.5 text-[#1d2420] shadow-[0_8px_22px_rgba(0,0,0,0.28)]">
                  <span className="absolute -left-1 top-4 h-3 w-3 rotate-45 rounded-[2px] bg-[#f4f2e9]" />
                  {current ? (
                    <>
                      <div className="relative flex items-start gap-1.5">
                        <span
                          className="mt-[1px] inline-flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: current.classification.iconBg }}
                        >
                          <ClassificationGlyph classification={current.classification} size={10} />
                        </span>
                        <span className="min-w-0 flex-1 text-[11.5px] font-extrabold leading-[1.35]">
                          {current.explanation.title}
                        </span>
                        <span className="shrink-0 rounded border border-[#d4d0c1] bg-[#ebe9df] px-1.5 py-[1px] font-mono text-[9px] font-bold text-[#3c453f]">
                          {formatEvalBadge(current.evalAfterCp, current.mateAfter)}
                        </span>
                      </div>
                      <p className="relative mt-1.5 text-[10.5px] leading-[1.55] text-[#3e4842]">
                        {current.explanation.short}
                      </p>
                      {current.isBook && current.openingName && (
                        <div className="relative mt-2 inline-flex max-w-full items-center gap-1 rounded-[4px] border border-[#d8d4c5] bg-[#e8e5da] px-2 py-[3px] text-[10px] font-semibold text-[#6d746e]">
                          <span className="truncate">{current.openingName}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="relative text-[11.5px] font-extrabold leading-[1.35]">Position initiale</p>
                      <p className="relative mt-1.5 text-[10.5px] leading-[1.55] text-[#3e4842]">
                        Utilisez les boutons, le graphique ou les flèches du clavier pour parcourir la
                        partie.
                      </p>
                    </>
                  )}
                </div>

                {showBest && current && !current.isBest && (
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-md border border-[#2d4a3b] bg-[#10231a] px-2 py-1.5 text-[10px] text-[#9fd7b8]">
                    <Star size={10} className="shrink-0 text-[#65e6a4]" />
                    <span className="truncate">
                      Meilleur coup : <span className="font-mono font-bold">{current.bestSan}</span>{" "}
                      <span className="text-[#6fa98b]">
                        ({formatEvalBadge(current.best.evalCp, whitePovMate(current.best.mate, current.color))})
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                onClick={() => setExplainOpen((value) => !value)}
                disabled={!current}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-[9.5px] font-bold transition disabled:opacity-40 ${
                  explainOpen
                    ? "border-[#3d6a54] bg-[#1a2f25] text-[#b9e8cf]"
                    : "border-[#333d38] bg-[#1c2420] text-[#c5d2cb] hover:bg-[#242e29]"
                }`}
              >
                <Lightbulb size={12} /> Expliquer
              </button>
              {current && !current.isBest && (
                <button
                  onClick={() => setShowBest((value) => !value)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-[9.5px] font-bold transition ${
                    showBest
                      ? "border-[#3d6a54] bg-[#1a2f25] text-[#b9e8cf]"
                      : "border-[#333d38] bg-[#1c2420] text-[#c5d2cb] hover:bg-[#242e29]"
                  }`}
                >
                  <Star size={12} /> Meilleur
                </button>
              )}
              <button
                onClick={goNextKey}
                disabled={nextKeyPly === null}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#57d795] py-2 text-[9.5px] font-extrabold text-[#102014]  transition hover:brightness-105 disabled:opacity-40"
              >
                Suivant <ArrowRight size={12} />
              </button>
            </div>

            {explainOpen && current && (
              <div className="mt-2 rounded-lg border border-[#2d3a34] bg-[#0f1613] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-[#93b7a3]">
                    Explication détaillée
                  </span>
                  <button
                    onClick={() => setExplainOpen(false)}
                    className="rounded p-0.5 text-[#6e8076] hover:text-white"
                    aria-label="Fermer l'explication"
                  >
                    <X size={11} />
                  </button>
                </div>
                <div className="mt-2 space-y-1.5">
                  {[
                    ["Menace", current.explanation.sections.threat],
                    ["Pièce en prise", current.explanation.sections.hanging],
                    ["Tactique", current.explanation.sections.tactic],
                    ["Plan", current.explanation.sections.plan],
                  ].map(([label, text]) => (
                    <div key={label} className="rounded border border-[#222d27] bg-[#121a16] px-2 py-1.5">
                      <div className="text-[9.5px] font-bold text-[#6e9a82]">{label}</div>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-[#9fb0a7]">{text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-2.5 overflow-hidden rounded-md border border-[#28342e] bg-[#0e1412]">
              <div ref={listRef} className="scroll-thin h-[214px] overflow-y-auto py-0.5">
                {rows.map((row) => (
                  <div
                    key={row.number}
                    ref={(element) => {
                      rowRefs.current[row.number] = element;
                    }}
                    className={`grid grid-cols-[25px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-0.5 rounded-md px-1 py-0.5 ${
                      currentRow === row.number ? "bg-[#1e3028]" : ""
                    }`}
                  >
                    <span className="font-mono text-[9.5px] text-[#617269]">{row.number}.</span>
                    {row.white ? (
                      <MoveCell move={row.white} current={ply === row.white.ply} onSelect={() => go(row.white!.ply)} />
                    ) : (
                      <span />
                    )}
                    {row.black ? (
                      <MoveCell move={row.black} current={ply === row.black.ply} onSelect={() => go(row.black!.ply)} />
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-2">
              <EvalGraph
                series={review.evalSeries}
                currentPly={ply}
                keyPlies={notablePlies}
                onSeek={go}
                labelForPly={(value) => {
                  if (value <= 0) return "Position initiale";
                  const move = moves[value - 1];
                  if (!move) return `Coup ${Math.ceil(value / 2)}`;
                  return `${movePrefixFor(move)} ${move.san}`;
                }}
                height={58}
              />
            </div>
          </div>

          <div className="shrink-0 border-t border-[#242e29] bg-[#0f1513] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => setSkillsOpen(true)}
                className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[9px] font-semibold text-[#9baba2] transition hover:bg-white/[0.04] hover:text-white"
              >
                <Star size={11} /> Compétences
              </button>
              <button
                onClick={() => setShareOpen(true)}
                className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[9px] font-semibold text-[#9baba2] transition hover:bg-white/[0.04] hover:text-white"
              >
                <Share2 size={11} /> Partager
              </button>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={skillsOpen}
        onClose={() => setSkillsOpen(false)}
        title="Compétences"
        subtitle="Précision par phase, calculée à partir des évaluations Stockfish."
        width="max-w-xl"
        footer={
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#7d9187]">
            <span>Ouverture = jusqu'au dernier coup théorique · finale = sous 26 pions de matériel.</span>
            <button onClick={() => setSkillsOpen(false)} className="btn-primary rounded-md px-3 py-1.5 text-[9.5px] font-bold">
              Fermer
            </button>
          </div>
        }
      >
        <div className="space-y-2">
          {phaseItems.map((item) => (
            <div key={item.label} className="rounded-lg border border-[#28352f] bg-[#0e1512] p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-bold text-[#dbe8e1]">{item.label}</span>
                <span className="font-mono text-[13px] font-bold text-[#8fe6b7]">
                  {item.value === null ? "—" : `${item.value.toFixed(1).replace(".", ",")} %`}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#1b2620]">
                <div
                  className="h-full rounded-full bg-[#58d795]"
                  style={{ width: `${item.value ?? 0}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-[#7d9187]">{item.hint}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[#28352f] bg-[#0e1512] p-2.5">
              <div className="text-[10px] text-[#7d9187]">Blancs</div>
              <div className="mt-0.5 font-mono text-[12px] font-bold text-[#dbe8e1]">
                {formatAccuracy(review.white)}
              </div>
            </div>
            <div className="rounded-lg border border-[#28352f] bg-[#0e1512] p-2.5">
              <div className="text-[10px] text-[#7d9187]">Noirs</div>
              <div className="mt-0.5 font-mono text-[12px] font-bold text-[#dbe8e1]">
                {formatAccuracy(review.black)}
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Partager le bilan"
        subtitle="Le texte et l'image sont générés automatiquement. Aucune donnée n'est envoyée à un service d'IA."
        width="max-w-xl"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button onClick={() => setShareOpen(false)} className="btn-primary rounded-md px-3 py-1.5 text-[9.5px] font-bold">
              Fermer
            </button>
          </div>
        }
      >
        <textarea
          readOnly
          value={shareText}
          className="scroll-thin h-[210px] w-full resize-none rounded-lg border border-[#2a363b] bg-[#0b1115] px-3 py-2 font-mono text-[9.5px] leading-relaxed text-[#b9c8c0] outline-none focus:border-[#3d6a54]"
          aria-label="Résumé texte du bilan"
        />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <button
            onClick={() => void copyShareText()}
            className="flex items-center justify-center gap-1.5 rounded-md border border-[#334039] bg-[#18211d] py-2 text-[9.5px] font-bold text-[#c9d8d0] transition hover:bg-[#202b26]"
          >
            {shareCopied ? <Check size={12} className="text-[#65e6a4]" /> : <Copy size={12} />}
            {shareCopied ? "Copié" : "Copier le résumé"}
          </button>
          <button
            onClick={() => void downloadImage()}
            disabled={shareBusy}
            className="flex items-center justify-center gap-1.5 rounded-md bg-[#57d795] py-2 text-[9.5px] font-extrabold text-[#102014] transition hover:brightness-105 disabled:opacity-60"
          >
            {shareBusy ? <LoaderCircle size={12} className="animate-spin" /> : <Download size={12} />}
            Télécharger le PNG
          </button>
        </div>
      </Modal>
    </>
  );
}

function MoveCell({
  move,
  current,
  onSelect,
}: {
  move: ReviewedMove;
  current: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      className={`flex min-w-0 items-center gap-1 rounded-md px-1 py-[5px] text-left font-mono text-[9.5px] transition ${
        current
          ? "border border-[#4c7d63] bg-[#2a4035] font-bold text-white shadow-[inset_0_0_0_1px_#5a8f6e]"
          : "text-[#b9c7bf] hover:bg-white/[0.06] hover:text-white"
      }`}
      title={`${move.san} · ${move.classification.label}`}
    >
      <MoveIcon move={move} />
      <SanText san={move.san} color={move.color} />
    </button>
  );
}

function NavButton({
  children,
  onClick,
  disabled = false,
  active = false,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-[34px] flex-1 items-center justify-center rounded-md border transition ${
        active
          ? "border-[#4b7a62] bg-[#20352a] text-[#9fe9c1]"
          : "border-[#333d38] bg-[#1c2420] text-[#c0cec6] hover:bg-[#242e29] hover:text-white"
      } disabled:cursor-default disabled:opacity-30`}
    >
      {children}
    </button>
  );
}
