import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Star,
  XCircle,
} from "lucide-react";
import { legalTargets, moveFromFen, type Color } from "../../lib/chess";
import { resetErrorReviewStore } from "../../lib/chesscom/errorReview";
import type { ErrorItem } from "../../lib/chesscom/errorReview";
import { movePrefixFor } from "../../lib/chesscom/format";
import { DEMO_INIT_DELAY_MS, replayTiming } from "../../lib/chesscom/trainer";

import ChessBoard from "../ChessBoard";
import { ClassificationBadge, ClassificationGlyph } from "../ClassificationBadge";
import { ChessMark, Progress } from "../ui";
import CoachAvatar from "./CoachAvatar";
import { PlayerStrip } from "./PlayerStrip";
import { classificationFor } from "../../lib/engine/classify";

interface ErrorTrainerProps {
  errors: ErrorItem[];
  onClose: () => void;
  onErrorResolved: (gameId: string, ply: number) => void;
  animationsEnabled?: boolean;
  errorReplayDuration?: number;
}

const POSITIVE_MESSAGES: string[] = [
  "Excellent ! Vous avez trouvé le meilleur coup.",
  "Parfait ! C'était le coup précis.",
  "Bravo ! Vous avez corrigé votre erreur.",
  "Très bien joué ! Le moteur approuve.",
  "Super ! Vous maîtrisez cette position.",
  "C'est ça ! Le meilleur coup était bien celui-ci.",
  "Magnifique correction !",
  "Vous avez trouvé la ressource cachée.",
];

const QUESTION_PROMPT =
  "La position est revenue au moment de l'erreur. À vous de trouver le meilleur coup.";

/**
 * Trainer phases:
 *  - "showing":  the erroneous move is being demonstrated (board locked).
 *  - "question": the position is rewound and the player can move (board live).
 *  - "feedback": the player answered; locked while the coach message shows.
 */
type TrainerPhase = "showing" | "question" | "feedback";

/** Shared shell for the empty / finished states (full screen, no modal). */
function TrainerScreen({
  icon,
  title,
  subtitle,
  actions,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  actions: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <section className="panel flex w-full max-w-2xl flex-col items-center justify-center rounded-xl px-6 py-14 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-[#2b5c47] bg-[#14251e]">
          {icon}
        </span>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="mt-4 text-[16px] font-semibold text-[#edf3ef] outline-none"
        >
          {title}
        </h2>
        <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-[#85938e]">{subtitle}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>
      </section>
    </div>
  );
}

export default function ErrorTrainer({
  errors,
  onClose,
  onErrorResolved,
  animationsEnabled = true,
  errorReplayDuration,
}: ErrorTrainerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<TrainerPhase>("showing");
  const [boardFen, setBoardFen] = useState<string>(() => errors[0]?.fenBefore ?? "");
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [solvedErrors, setSolvedErrors] = useState<Set<number>>(new Set());
  const [skippedErrors, setSkippedErrors] = useState<Set<number>>(new Set());
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [showBestMove, setShowBestMove] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  // When set, the board leaves the training flow and browses the whole game.
  // 0 = initial position, 1..lastPly = position after that ply.
  const [browsePly, setBrowsePly] = useState<number | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const messageTimeoutRef = useRef<number>(0);
  // Ref for the hold timer so it can be cancelled on unmount/error change.
  const animationTimerRef = useRef<number>(0);
  // Ref for the init timer (100 ms delay before the played move slides) of the
  // effect-driven animation, kept separate from the replay button's own timer.
  const animationInitTimerRef = useRef<number>(0);
  // Ref for the replay init timer (100ms delay before starting the animation).
  const replayInitTimerRef = useRef<number>(0);
  // Track the identity of the current batch (same-length replacements included).
  const batchKey = useMemo(
    () => errors.map((error) => `${error.game.game.id}:${error.ply}`).join("|"),
    [errors]
  );
  const prevBatchKeyRef = useRef(batchKey);
  // Keep refs to the latest sets for use inside timeouts.
  const solvedErrorsRef = useRef(solvedErrors);
  const handledErrorsRef = useRef<Set<number>>(new Set());
  const handledErrors = useMemo(() => {
    const next = new Set(solvedErrors);
    for (const index of skippedErrors) next.add(index);
    return next;
  }, [solvedErrors, skippedErrors]);

  useEffect(() => {
    solvedErrorsRef.current = solvedErrors;
  }, [solvedErrors]);

  useEffect(() => {
    handledErrorsRef.current = handledErrors;
  }, [handledErrors]);

  // Focus the trainer on mount: the trigger button is unmounted when the
  // full-screen view replaces the list, so focus would otherwise fall on body.
  useEffect(() => {
    mainRef.current?.focus();
  }, []);

  // Reset the error review store and close the trainer (used in the finished state).
  const handleResetSession = () => {
    resetErrorReviewStore();
    onClose();
  };

  const clearTimers = useCallback(() => {
    if (messageTimeoutRef.current) {
      window.clearTimeout(messageTimeoutRef.current);
      messageTimeoutRef.current = 0;
    }
    if (animationTimerRef.current) {
      window.clearTimeout(animationTimerRef.current);
      animationTimerRef.current = 0;
    }
    if (animationInitTimerRef.current) {
      window.clearTimeout(animationInitTimerRef.current);
      animationInitTimerRef.current = 0;
    }
    if (replayInitTimerRef.current) {
      window.clearTimeout(replayInitTimerRef.current);
      replayInitTimerRef.current = 0;
    }
  }, []);

  // Reset training state when a new batch of errors is loaded, even when the
  // new batch has the same number of entries as the previous one.
  useEffect(() => {
    if (batchKey === prevBatchKeyRef.current) return;
    prevBatchKeyRef.current = batchKey;
    clearTimers();
    setCurrentIndex(0);
    setPhase("showing");
    setMessage(null);
    setSolvedErrors(new Set());
    setSkippedErrors(new Set());
    setSelectedSquare(null);
    setBrowsePly(null);
    setBoardFen(errors[0]?.fenBefore ?? "");
    setLastMove(null);
    setShowExplanation(false);
    setShowBestMove(false);
    setIsTransitioning(false);
  }, [batchKey, errors, clearTimers]);

  // Run the full demonstration sequence for an error:
  //   fenBefore → (100 ms) animate the played move → (rounded hold) rewind → question.
  // The replay duration is rounded up to the next whole second (3 s → 4 s).
  const startAnimation = useCallback(
    (error: ErrorItem, initTimerSlot: "main" | "replay") => {
      clearTimers();
      setIsTransitioning(false);
      setPhase("showing");
      setBoardFen(error.fenBefore);
      setLastMove(null);
      setMessage(null);
      setSelectedSquare(null);
      const initRef = initTimerSlot === "replay" ? replayInitTimerRef : animationInitTimerRef;
      initRef.current = window.setTimeout(() => {
        const move = error.game.moves[error.ply - 1];
        if (!move) return;
        const timing = replayTiming(move.from, move.to, errorReplayDuration);
        // Phase 2: animate the played move.
        setLastMove({ from: move.from, to: move.to });
        setBoardFen(move.fenAfter);
        // Keep the position on screen during both the slide and the hold, so
        // the complete replay cycle ends at timing.totalMs.
        animationTimerRef.current = window.setTimeout(() => {
          animationTimerRef.current = 0;
          setLastMove({ from: move.to, to: move.from });
          setBoardFen(error.fenBefore);
          setPhase("question");
        }, timing.totalMs - DEMO_INIT_DELAY_MS);
      }, DEMO_INIT_DELAY_MS);
    },
    [clearTimers]
  );

  // The actual error being displayed (first unhandled at or after currentIndex).
  const activeError = useMemo(() => {
    for (let i = currentIndex; i < errors.length; i++) {
      if (!handledErrors.has(i)) return { error: errors[i], originalIndex: i };
    }
    // Fallback: search from the beginning.
    for (let i = 0; i < errors.length; i++) {
      if (!handledErrors.has(i)) return { error: errors[i], originalIndex: i };
    }
    return null;
  }, [currentIndex, errors, handledErrors]);

  const currentError = activeError?.error ?? null;
  const currentOriginalIndex = activeError?.originalIndex ?? 0;

  // The explanation is already computed and stored with the reviewed move;
  // rebuilding it here would duplicate work and lose capture/check context.
  const coachExplanation = useMemo(() => {
    if (!currentError) return null;
    return currentError.game.moves[currentError.ply - 1]?.explanation ?? null;
  }, [currentError]);

  // Every move of the current game, so the Bilan list can browse the whole
  // game — not only the moves up to the error.
  // Declared before every early return: React requires a stable hook order.
  const allMoves = useMemo(() => {
    if (!currentError) return [];
    return currentError.game.moves;
  }, [currentError]);
  const lastPly = allMoves.length;
  const initialFen = currentError?.game.history[0]?.fen ?? "";

  // Browse mode overlays the board with an arbitrary position from the game
  // while leaving the training state untouched.
  const bestMove =
    currentError && showBestMove
      ? { from: currentError.bestFrom, to: currentError.bestTo }
      : null;
  const browsing = browsePly !== null;
  const browseMove = browsing && browsePly > 0 ? allMoves[browsePly - 1] : null;
  const displayFen = browsing ? browseMove?.fenAfter ?? initialFen : boardFen;
  const displayLastMove = browsing
    ? browseMove
      ? { from: browseMove.from, to: browseMove.to }
      : null
    : lastMove;
  const displayBestMove = browsing ? null : bestMove;

  // Enter browse mode: stop any pending demo timer so it cannot overwrite the
  // position the user is looking at.
  const enterBrowse = useCallback(
    (ply: number) => {
      if (isTransitioning) return;
      clearTimers();
      setIsTransitioning(false);
      setSelectedSquare(null);
      setBrowsePly(Math.max(0, Math.min(lastPly, ply)));
    },
    [clearTimers, isTransitioning, lastPly]
  );

  const exitBrowse = useCallback(() => {
    setBrowsePly(null);
    if (currentError) startAnimation(currentError, "main");
  }, [currentError, startAnimation]);

  // Keep the browsed move (or the current error when training) visible in the
  // scrollable list.
  useEffect(() => {
    const targetPly = browsePly ?? currentError?.ply ?? null;
    if (targetPly === null) return;
    const container = listRef.current;
    const row = rowRefs.current[targetPly];
    if (!container || !row) return;
    const top = row.offsetTop - container.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < container.scrollTop || bottom > container.scrollTop + container.clientHeight) {
      container.scrollTo({
        top: Math.max(0, top - container.clientHeight / 2 + row.offsetHeight / 2),
        behavior: "smooth",
      });
    }
  }, [browsePly, currentOriginalIndex, currentError]);

  // When the error changes: reset the panels and demonstrate the played move.
  useEffect(() => {
    setShowExplanation(false);
    setShowBestMove(false);
    setSelectedSquare(null);
    setIsTransitioning(false);
    setBrowsePly(null);
    if (!currentError) return;
    startAnimation(currentError, "main");
    return clearTimers;
    // `currentError` is tracked through its stable game/ply key and batchKey;
    // startAnimation and clearTimers are memoised.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentOriginalIndex,
    currentError?.game.game.id,
    currentError?.ply,
    batchKey,
    startAnimation,
    clearTimers,
  ]);

  // Never leave a pending feedback timer behind after the trainer closes.
  useEffect(() => {
    return clearTimers;
  }, [clearTimers]);

  const handlePieceDrop = useCallback(
    (from: string, to: string) => {
      if (!currentError || isTransitioning || phase !== "question") return;
      // The user is answering: cancel the pending "replay the error" animation
      // so its timer cannot overwrite this move's state.
      if (animationTimerRef.current) {
        window.clearTimeout(animationTimerRef.current);
        animationTimerRef.current = 0;
      }
      setSelectedSquare(null);
      setPhase("feedback");

      // Apply the user's move to the board so the piece stays where it was
      // dropped. The ChessBoard re-derives its grid from this FEN.
      const result = moveFromFen(boardFen, from, to);
      if (result.ok && result.fen) {
        setBoardFen(result.fen);
      }

      // Compare the full UCI move, including promotion, with the engine's best
      // move. Falling back to from/to keeps compatibility with old fixtures.
      const reviewedMove = currentError.game.moves[currentError.ply - 1];
      const bestUci = reviewedMove?.best?.uci;
      const isCorrect =
        bestUci && result.uci
          ? result.uci === bestUci
          : from === currentError.bestFrom && to === currentError.bestTo;

      if (isCorrect) {
        // Success! Show a random positive line plus the SAN of the move played.
        const randomMsg = POSITIVE_MESSAGES[Math.floor(Math.random() * POSITIVE_MESSAGES.length)];
        const playedSan = result.san ?? `${from}–${to}`;
        setMessage({ text: `${randomMsg} ${playedSan}`, tone: "success" });

        // Notify parent that this error is being resolved.
        onErrorResolved(currentError.game.game.id, currentError.ply);

        // Keep the feedback visible for 2 s, then mark the error solved and
        // advance. Marking it later keeps `activeError` (and the success
        // message) stable during the delay.
        setIsTransitioning(true);
        messageTimeoutRef.current = window.setTimeout(() => {
          messageTimeoutRef.current = 0;
          setSolvedErrors((prev) => {
            const next = new Set(prev);
            next.add(currentOriginalIndex);
            return next;
          });
          // Find the next unhandled error after the current one.
          const updatedHandled = new Set(handledErrorsRef.current);
          updatedHandled.add(currentOriginalIndex);
          let nextIdx = currentOriginalIndex + 1;
          while (nextIdx < errors.length && updatedHandled.has(nextIdx)) {
            nextIdx += 1;
          }
          if (nextIdx < errors.length) {
            setCurrentIndex(nextIdx);
          }
          setIsTransitioning(false);
        }, 2000);
      } else {
        // Wrong move: show the coach feedback and the SAN that was played.
        const playedSan = result.san ?? `${from}–${to}`;
        setMessage({
          text: `Ce n'est pas le meilleur coup à jouer, réessaye ! (${playedSan})`,
          tone: "error",
        });

        // After 2 seconds, rewind the user's move with the same slide
        // animation back to the position and let them try again.
        messageTimeoutRef.current = window.setTimeout(() => {
          messageTimeoutRef.current = 0;
          setMessage(null);
          setLastMove({ from: to, to: from });
          setBoardFen(currentError.fenBefore);
          setPhase("question");
        }, 2000);
      }
    },
    [boardFen, currentError, currentOriginalIndex, errors, isTransitioning, onErrorResolved, phase]
  );

  // Click-to-move and keyboard support: select a piece, then a legal target.
  const legalMoveTargets = useMemo(
    () => (selectedSquare ? legalTargets(boardFen, selectedSquare) : []),
    [boardFen, selectedSquare]
  );

  const handleSquareClick = useCallback(
    (square: string) => {
      if (!currentError || isTransitioning || phase !== "question") return;
      if (!selectedSquare) {
        if (legalTargets(boardFen, square).length > 0) setSelectedSquare(square);
        return;
      }
      if (square === selectedSquare) {
        setSelectedSquare(null);
        return;
      }
      if (legalMoveTargets.includes(square)) {
        setSelectedSquare(null);
        handlePieceDrop(selectedSquare, square);
        return;
      }
      setSelectedSquare(legalTargets(boardFen, square).length > 0 ? square : null);
    },
    [boardFen, currentError, handlePieceDrop, isTransitioning, legalMoveTargets, phase, selectedSquare]
  );

  const handleNextError = useCallback(() => {
    if (isTransitioning) return;
    let nextIdx = currentOriginalIndex + 1;
    while (nextIdx < errors.length && handledErrors.has(nextIdx)) {
      nextIdx += 1;
    }
    if (nextIdx < errors.length) {
      setCurrentIndex(nextIdx);
    }
  }, [currentOriginalIndex, errors.length, handledErrors, isTransitioning]);

  const handleExplain = useCallback(() => {
    if (browsePly !== null) exitBrowse();
    setShowExplanation(true);
    setShowBestMove(false);
  }, [browsePly, exitBrowse]);

  const handleShowBest = useCallback(() => {
    if (browsePly !== null) exitBrowse();
    setShowBestMove(true);
    setShowExplanation(false);
  }, [browsePly, exitBrowse]);

  const handlePrevError = useCallback(() => {
    if (isTransitioning) return;
    let prevIdx = currentOriginalIndex - 1;
    while (prevIdx >= 0 && handledErrors.has(prevIdx)) {
      prevIdx -= 1;
    }
    if (prevIdx >= 0) {
      setCurrentIndex(prevIdx);
    }
  }, [currentOriginalIndex, handledErrors, isTransitioning]);

  // Check if there is a next unhandled error
  const hasNextUnsolved = useMemo(() => {
    for (let i = currentOriginalIndex + 1; i < errors.length; i++) {
      if (!handledErrors.has(i)) return true;
    }
    return false;
  }, [currentOriginalIndex, errors.length, handledErrors]);

  // Check if there is a previous unhandled error
  const hasPrevUnsolved = useMemo(() => {
    for (let i = currentOriginalIndex - 1; i >= 0; i--) {
      if (!handledErrors.has(i)) return true;
    }
    return false;
  }, [currentOriginalIndex, handledErrors]);

  const handleSkipError = useCallback(() => {
    if (isTransitioning) return;
    clearTimers();
    setIsTransitioning(false);
    setSelectedSquare(null);
    // Mark as skipped and move to the next unhandled error. A skipped error is
    // not counted as corrected in the progress display.
    const nextSkipped = new Set(skippedErrors);
    nextSkipped.add(currentOriginalIndex);
    setSkippedErrors(nextSkipped);
    const updatedHandled = new Set(solvedErrors);
    for (const index of nextSkipped) updatedHandled.add(index);
    let nextIdx = currentOriginalIndex + 1;
    while (nextIdx < errors.length && updatedHandled.has(nextIdx)) {
      nextIdx += 1;
    }
    if (nextIdx < errors.length) setCurrentIndex(nextIdx);
  }, [clearTimers, currentOriginalIndex, errors.length, isTransitioning, skippedErrors, solvedErrors]);

  // Re-trigger the animation of the played move for the current error.
  const handleReplay = () => {
    if (!currentError || isTransitioning) return;
    // Replaying while browsing the game must return to the exercise board.
    setBrowsePly(null);
    startAnimation(currentError, "replay");
  };

  // Count how many errors remain unhandled.
  const remainingCount = errors.length - handledErrors.size;
  // Current position among unhandled errors.
  const activePosition = useMemo(() => {
    let pos = 0;
    for (let i = 0; i <= currentOriginalIndex; i++) {
      if (!handledErrors.has(i)) pos++;
    }
    return pos;
  }, [currentOriginalIndex, handledErrors, errors.length]);

  if (errors.length === 0) {
    return (
      <TrainerScreen
        icon={<Sparkles size={28} className="text-[#65e6a4]" />}
        title="Aucune erreur à corriger"
        subtitle="Aucune erreur, manqué ou gaffe trouvée dans vos 10 dernières parties."
        actions={
          <button
            onClick={onClose}
            className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-4 py-2 text-[13px] font-medium text-[#8be8b6] hover:bg-[#1a2d22]"
          >
            Fermer
          </button>
        }
      />
    );
  }

  // `activeError` is null exactly when every error has been handled.
  if (!currentError) {
    const allCorrected = solvedErrors.size >= errors.length;
    const skippedCount = skippedErrors.size;
    return (
      <TrainerScreen
        icon={<Sparkles size={32} className="text-[#65e6a4]" />}
        title={allCorrected ? "Toutes les erreurs corrigées !" : "Entraînement terminé"}
        subtitle={
          allCorrected
            ? `Vous avez résolu ${errors.length} erreur${errors.length > 1 ? "s" : ""}.`
            : `${solvedErrors.size} corrigée${solvedErrors.size > 1 ? "s" : ""} · ${skippedCount} passée${skippedCount > 1 ? "s" : ""}.`
        }
        actions={
          <>
            <button
              onClick={handleResetSession}
              className="flex items-center gap-1.5 rounded-lg border border-[#3a4a54] bg-white/[0.025] px-3 py-1.5 text-[12px] font-medium text-[#89968f] transition hover:bg-white/[0.06] hover:text-white"
            >
              <RefreshCw size={12} /> Réinitialiser la session
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-5 py-2.5 text-[13px] font-medium text-[#8be8b6] hover:bg-[#1a2d22]"
            >
              Terminer
            </button>
          </>
        }
      />
    );
  }

  // ── Main render ────────────────────────────────────────────────

  const errorClassificationBadge = classificationFor(currentError.classificationKey);
  const progressPercent =
    errors.length > 0 ? Math.max(0, Math.min(100, (handledErrors.size / errors.length) * 100)) : 100;

  // Bilan-style player strips around the board.
  const orientation = currentError.color;
  const topColor: Color = orientation === "w" ? "b" : "w";
  const bottomColor: Color = orientation;
  const game = currentError.game.game;
  const info = currentError.game.info;
  const playerFor = (color: Color) => (color === "w" ? game.white : game.black);
  const nameFor = (color: Color) => {
    const player = playerFor(color);
    const fallback = color === "w" ? info?.white : info?.black;
    return player?.username || fallback || (color === "w" ? "Blancs" : "Noirs");
  };
  const ratingFor = (color: Color) => {
    const player = playerFor(color);
    return player?.rating ?? (color === "w" ? info?.whiteElo : info?.blackElo);
  };

  const liveMessage = message
    ? message.text
    : phase === "showing"
      ? `Démonstration du coup ${currentError.san}.`
      : "À vous de jouer. Trouvez le meilleur coup.";

  return (
    <div
      ref={mainRef}
      tabIndex={-1}
      role="region"
      aria-label="Erreurs de mes parties"
      className="grid gap-3 outline-none xl:grid-cols-[minmax(0,1fr)_405px]"
    >
      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>

      {/* The Bilan panel (with Quitter) comes after the board in the DOM: give
          keyboard users a way to skip the board's tab stops. */}
      <a
        href="#trainer-bilan"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[#14251e] focus:px-3 focus:py-2 focus:text-[12px] focus:font-semibold focus:text-[#8be8b6] focus:outline focus:outline-2 focus:outline-[#4caf50]"
      >
        Aller au panneau Bilan
      </a>

      {/* ════════ LEFT: Board ════════ */}
      <section className="panel flex min-h-0 flex-col justify-center rounded-xl px-3 py-2">
        <div className="mx-auto flex w-full flex-col justify-center" style={{ maxWidth: "min(100%, 680px)" }}>
          <div className="flex items-center justify-between gap-2 px-0.5 pb-1.5">
            <div className="flex min-w-0 items-center gap-2">
              {browsing ? (
                <span className="truncate text-[10px] text-[#9fb0a7]">
                  Parcours libre ·{" "}
                  <span className="font-mono text-[#c8d6ce]">
                    {browsePly}/{lastPly}
                  </span>{" "}
                  — cliquez un coup pour naviguer
                </span>
              ) : (
                <>
                  <ClassificationBadge classification={errorClassificationBadge} />
                  <span className="truncate text-[10px] text-[#85938e]">
                    Coup {currentError.ply} · <span className="font-mono">{currentError.san}</span> · Précision{" "}
                    {Math.round(currentError.accuracy)} %
                  </span>
                </>
              )}
            </div>
            <div className="w-24 shrink-0">
              <Progress value={progressPercent} label="Progression des erreurs traitées" />
            </div>
          </div>

          <PlayerStrip
            color={topColor}
            name={nameFor(topColor)}
            rating={ratingFor(topColor)}
            isYou={topColor === currentError.color}
          />

          <div className="flex items-stretch gap-2">
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={displayFen}
                orientation={orientation}
                interactive={!browsing && phase === "question" && !isTransitioning}
                onPieceDrop={handlePieceDrop}
                onSquareClick={handleSquareClick}
                selectedSquare={browsing ? null : selectedSquare}
                targets={browsing ? [] : legalMoveTargets}
                bestAlternativeMove={displayBestMove}
                lastMove={displayLastMove}
                showArrows={true}
                showCoordinates={true}
                animationsEnabled={animationsEnabled}
              />
            </div>
          </div>

          <PlayerStrip
            color={bottomColor}
            name={nameFor(bottomColor)}
            rating={ratingFor(bottomColor)}
            isYou={bottomColor === currentError.color}
          />

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1f2a25] pt-1.5 text-[10px] text-[#788980]">
            <span className="flex items-center gap-1">
              <span className="h-1 w-4 rounded-full bg-[#f0b232]" /> coup démontré
            </span>
            <span className="ml-auto font-mono text-[#9fb0a7]">
              {browsing && browsePly === 0
                ? "position initiale"
                : browsing && browseMove
                  ? `${movePrefixFor(browseMove)} ${browseMove.san}`
                  : `${movePrefixFor(currentError)} ${currentError.san}`}
            </span>
          </div>

          {/* Navigation bar under the board: browse the whole game at any time. */}
          <div className="mt-2 shrink-0 border-t border-[#242e29] bg-[#0f1513] px-1 py-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => enterBrowse(0)}
                disabled={isTransitioning || (browsing ? browsePly : currentError.ply) <= 0}
                aria-label="Début de la partie"
                title="Début de la partie"
                className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
              >
                <ChevronsLeft size={15} />
              </button>
              <button
                onClick={() => enterBrowse((browsing ? browsePly : currentError.ply) - 1)}
                disabled={isTransitioning || (browsing ? browsePly : currentError.ply) <= 0}
                aria-label="Coup précédent"
                title="Coup précédent"
                className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                onClick={() => enterBrowse((browsing ? browsePly : currentError.ply) + 1)}
                disabled={isTransitioning || (browsing ? browsePly : currentError.ply) >= lastPly}
                aria-label="Coup suivant"
                title="Coup suivant"
                className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
              >
                <ChevronRight size={15} />
              </button>
              <button
                onClick={() => enterBrowse(lastPly)}
                disabled={isTransitioning || (browsing ? browsePly : currentError.ply) >= lastPly}
                aria-label="Fin de la partie"
                title="Fin de la partie"
                className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
              >
                <ChevronsRight size={15} />
              </button>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[9.5px] text-[#7c8f84]">
                {browsing ? `Parcours ${browsePly}/${lastPly}` : `Exercice · coup ${currentError.ply}`}
              </span>
              {browsing ? (
                <button
                  onClick={exitBrowse}
                  className="rounded px-1.5 py-1 text-[9px] font-semibold text-[#9baba2] transition hover:bg-white/[0.04] hover:text-white"
                >
                  Revenir à l'exercice
                </button>
              ) : (
                <span className="text-[9.5px] text-[#7d9187]">Cliquez un coup pour parcourir</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ════════ RIGHT: Bilan panel ════════ */}
      <aside
        id="trainer-bilan"
        aria-label="Panneau Bilan de l'entraînement"
        className="panel flex min-h-0 flex-col overflow-hidden rounded-xl border-[#27312c] bg-[#121817] xl:h-[calc(100vh-92px)]"
      >
        <header className="flex h-[48px] shrink-0 items-center gap-2 border-b border-[#242e29] px-3">
          <button
            onClick={onClose}
            className="focus-ring rounded-md p-1.5 text-[#9caaa2] transition hover:bg-white/[0.05] hover:text-white"
            aria-label="Quitter l'entraînement"
            title="Quitter l'entraînement"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="flex items-center gap-1.5">
            <ChessMark size={20} />
            <h2 className="text-[12px] font-bold tracking-[-0.01em] text-[#eef5f0]">Bilan</h2>
          </div>
          <span className="rounded border border-[#315244] bg-[#13251c] px-1.5 py-[2px] text-[9.5px] font-semibold text-[#84cfa8]">
            Erreur {activePosition} / {remainingCount}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={handleReplay}
              disabled={isTransitioning}
              className="focus-ring rounded-md p-1.5 text-[#81928a] transition hover:bg-white/[0.05] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Rejouer la démonstration"
              title="Rejouer la démonstration"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </header>

        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {message ? (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                message.tone === "success"
                  ? "border-[#2b5c47] bg-[#14251e]"
                  : "border-[#5a302f] bg-[#251514]"
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {message.tone === "success" ? (
                  <Check size={16} className="text-[#65e6a4]" />
                ) : (
                  <XCircle size={16} className="text-[#ff7a76]" />
                )}
              </span>
              <p
                className={`min-w-0 flex-1 text-[11.5px] font-semibold leading-relaxed ${
                  message.tone === "success" ? "text-[#8be8b6]" : "text-[#ff9a96]"
                }`}
              >
                {message.text}
              </p>
              {message.tone === "success" && <CoachAvatar size={28} />}
            </div>
          ) : (
            <div className="flex items-start gap-2">
              <CoachAvatar size={56} />
              <div className="relative min-w-0 flex-1">
                <div className="rounded-xl bg-[#f4f2e9] px-3 py-2.5 text-[#1d2420] shadow-[0_8px_22px_rgba(0,0,0,0.28)]">
                  <span className="absolute -left-1 top-4 h-3 w-3 rotate-45 rounded-[2px] bg-[#f4f2e9]" />
                  <div className="relative flex items-start gap-1.5">
                    <span
                      className="mt-[1px] inline-flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: errorClassificationBadge.iconBg }}
                    >
                      <ClassificationGlyph classification={errorClassificationBadge} size={10} />
                    </span>
                    <span className="min-w-0 flex-1 text-[11.5px] font-extrabold leading-[1.35]">
                      {phase === "showing"
                        ? `${errorClassificationBadge.label} · ${currentError.san}`
                        : coachExplanation?.title ?? "À vous de jouer"}
                    </span>
                    <span className="shrink-0 rounded border border-[#d4d0c1] bg-[#ebe9df] px-1.5 py-[1px] font-mono text-[9px] font-bold text-[#3c453f]">
                      {Math.round(currentError.accuracy)} %
                    </span>
                  </div>
                  <p className="relative mt-1.5 text-[10.5px] leading-[1.55] text-[#3e4842]">
                    {phase === "showing"
                      ? `Observez le coup ${currentError.san}, puis reproduisez le meilleur coup.`
                      : QUESTION_PROMPT}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              onClick={handleExplain}
              aria-expanded={showExplanation}
              aria-controls="trainer-explanation"
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-[9.5px] font-bold transition ${
                showExplanation
                  ? "border-[#3d6a54] bg-[#1a2f25] text-[#b9e8cf]"
                  : "border-[#333d38] bg-[#1c2420] text-[#c5d2cb] hover:bg-[#242e29]"
              }`}
            >
              <Lightbulb size={12} /> Expliquer
            </button>
            <button
              onClick={handleShowBest}
              aria-expanded={showBestMove}
              aria-controls="trainer-best-move"
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-[9.5px] font-bold transition ${
                showBestMove
                  ? "border-[#3d6a54] bg-[#1a2f25] text-[#b9e8cf]"
                  : "border-[#333d38] bg-[#1c2420] text-[#c5d2cb] hover:bg-[#242e29]"
              }`}
            >
              <Star size={12} /> Meilleur
            </button>
            <button
              onClick={handleNextError}
              disabled={!hasNextUnsolved || isTransitioning}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#57d795] py-2 text-[9.5px] font-extrabold text-[#102014]  transition hover:brightness-105 disabled:opacity-40"
            >
              Suivant <ArrowRight size={12} />
            </button>
          </div>

          {showExplanation && coachExplanation && (
            <div
              id="trainer-explanation"
              className="mt-2 rounded-lg border border-[#2d3a34] bg-[#0f1613] p-2.5 animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold text-[#93b7a3]">
                  Explication détaillée
                </span>
                <button
                  onClick={() => setShowExplanation(false)}
                  className="rounded p-2 text-[#6e8076] hover:text-white"
                  aria-label="Fermer l'explication"
                >
                  <XCircle size={11} />
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                <div className="rounded border border-[#222d27] bg-[#121a16] px-2 py-1.5">
                  <div className="text-[9.5px] font-bold text-[#6e9a82]">
                    {coachExplanation.title}
                  </div>
                  <p className="mt-0.5 text-[9px] leading-relaxed text-[#9fb0a7]">
                    {coachExplanation.short}
                  </p>
                </div>
                {[
                  ["Menace", coachExplanation.sections.threat],
                  ["Pièce en prise", coachExplanation.sections.hanging],
                  ["Tactique", coachExplanation.sections.tactic],
                  ["Plan", coachExplanation.sections.plan],
                ].map(([label, text]) => (
                  <div key={label} className="rounded border border-[#222d27] bg-[#121a16] px-2 py-1.5">
                    <div className="text-[9.5px] font-bold text-[#6e9a82]">
                      {label}
                    </div>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-[#9fb0a7]">{text}</p>
                  </div>
                ))}
                {coachExplanation.facts.map((fact, index) => (
                  <div
                    key={`${index}-${fact}`}
                    className="rounded border border-[#222d27] bg-[#121a16] px-2 py-1.5 text-[9px] leading-relaxed text-[#9fb0a7]"
                  >
                    {fact}
                  </div>
                ))}
              </div>
            </div>
          )}

          {showBestMove && (
            <div
              id="trainer-best-move"
              className="mt-2 rounded-lg border border-[#2d4a3b] bg-[#10231a] p-2.5 animate-fade-in"
            >
              <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#7fe0aa]">
                <Star size={11} /> Meilleur coup : <span className="font-mono">{currentError.bestSan}</span>
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-[#9fb0a7]">
                Jouez{" "}
                <span className="font-mono text-[#7fe0aa]">
                  {currentError.bestFrom}
                  {currentError.bestTo}
                </span>{" "}
                pour corriger l'erreur.
              </p>
              {coachExplanation?.sections.plan && (
                <p className="mt-1 text-[9px] leading-relaxed text-[#8fe6b7]">{coachExplanation.sections.plan}</p>
              )}
            </div>
          )}

          <div className="mt-2.5 overflow-hidden rounded-md border border-[#28342e] bg-[#0e1412]">
            <div ref={listRef} className="scroll-thin max-h-[214px] overflow-y-auto py-0.5">
              {allMoves.map((mv) => {
                const numStr = movePrefixFor(mv).replace(/\.\.\.$/, "…");
                const isErrorMove = mv.ply === currentError.ply;
                const isSelected = browsePly === mv.ply;
                const moveBadge = classificationFor(mv.classification.key);

                return (
                  <button
                    key={mv.ply}
                    ref={(element) => {
                      rowRefs.current[mv.ply] = element;
                    }}
                    onClick={() => enterBrowse(mv.ply)}
                    disabled={isTransitioning}
                    className={`flex w-full items-center gap-2 rounded-[3px] px-1.5 py-[5px] text-left font-mono text-[9.5px] transition-colors disabled:cursor-default disabled:opacity-60 ${
                      isSelected
                        ? "bg-[#2a4035] font-bold text-white shadow-[inset_0_0_0_1px_#5a8f6e]"
                        : isErrorMove
                          ? "bg-[#5a302f]/30 text-[#ff9a96] hover:bg-[#5a302f]/45"
                          : "text-[#b9c7bf] hover:bg-white/[0.05] hover:text-white"
                    }`}
                    title={`Aller à ${numStr} ${mv.san}`}
                  >
                    <span className="w-6 shrink-0 text-[9.5px] text-[#8a9a90]">{numStr}</span>
                    <ClassificationBadge
                      classification={moveBadge}
                      className="!px-1 !py-0 !text-[9.5px]"
                    />
                    <span
                      className={`min-w-0 flex-1 truncate ${
                        isSelected || isErrorMove ? "font-semibold" : ""
                      }`}
                    >
                      {mv.san}
                    </span>
                    {isErrorMove && (
                      <span className="shrink-0 text-[9.5px] text-[#ff9a96]">erreur</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-[#242e29] bg-[#0f1513] px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={handlePrevError}
              disabled={!hasPrevUnsolved || isTransitioning}
              aria-label="Erreur précédente"
              title="Erreur précédente"
              className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              onClick={handleReplay}
              disabled={isTransitioning}
              aria-label="Rejouer la démonstration"
              title="Rejouer la démonstration"
              className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
            >
              <RefreshCw size={14} />
            </button>
            <button
              onClick={handleNextError}
              disabled={!hasNextUnsolved || isTransitioning}
              aria-label="Erreur suivante"
              title="Erreur suivante"
              className="flex h-[34px] flex-1 items-center justify-center rounded-md border border-[#333d38] bg-[#1c2420] text-[#c0cec6] transition hover:bg-[#242e29] hover:text-white disabled:cursor-default disabled:opacity-30"
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#202a25] pt-1.5">
            <button
              onClick={handleSkipError}
              disabled={isTransitioning}
              className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[9px] font-semibold text-[#9baba2] transition hover:bg-white/[0.04] hover:text-white disabled:cursor-default disabled:opacity-40"
            >
              Passer
            </button>
            <span className="font-mono text-[9.5px] text-[#7c8f84]">
              {solvedErrors.size} / {errors.length} corrigées
              {skippedErrors.size > 0 ? ` · ${skippedErrors.size} passées` : ""}
            </span>
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[9px] font-semibold text-[#9baba2] transition hover:bg-white/[0.04] hover:text-white"
            >
              Terminer
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
