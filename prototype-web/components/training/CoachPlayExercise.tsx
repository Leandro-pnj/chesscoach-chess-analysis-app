import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  Bot,
  ChevronRight,
  Crown,
  Flag,
  Lightbulb,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import {
  PIECE_POINTS,
  START_FEN,
  evalToPercent,
  legalTargets,
  moveFromFen,
  pieceAsset,
  terminalPosition,
  type Color,
  type PieceType,
} from "../../lib/chess";
import { EngineManager } from "../../lib/engine/manager";
import { pickBotCandidate, type BotCandidate, type BotStyle } from "../../lib/engine/bot";
import type { ClassificationKey } from "../../lib/engine/classify";
import { coachMessage, coachPieceName, type CoachCategory, type CoachVars } from "../../lib/coach/messages";
import {
  attemptFeedback,
  bucketFor,
  coachElo,
  coachStyle,
  findPhaseDecision,
  hangingPieces,
  lessonCategory,
  moodForCategory,
  narrationCategory,
  type CoachDifficulty,
  type CoachMood,
} from "../../lib/coach/brain";
import { coachSoundsMuted, playCoachSound, setCoachSoundsMuted } from "../../lib/coach/sounds";
import ChessBoard from "../ChessBoard";
import { Tag } from "../ui";
import TrainingShell from "./TrainingShell";
import CoachMascot from "./CoachMascot";

type Phase = "setup" | "playing" | "over";
type BubblePhase = "typing" | "visible" | "leaving";
type PromptKind = "blunder" | "missed";

interface LastMove {
  from: string;
  to: string;
}

interface MoveRecord {
  san: string;
  from: string;
  to: string;
  color: Color;
  piece: PieceType;
  captured?: PieceType;
}

interface Snapshot {
  fen: string;
  history: MoveRecord[];
  lastMove: LastMove | null;
  evalCp: number;
  capturedByUser: PieceType[];
  capturedByCoach: PieceType[];
}

interface FindPhase {
  expected: { uci: string; san: string; from: string; to: string; evalCpWhite: number };
  /** uci → white-POV centipawns of the near-best alternatives. */
  alternates: Map<string, number>;
  attempts: number;
  revealed: boolean;
}

interface PendingPrompt {
  kind: PromptKind;
  annotation: { from?: string; to?: string } | null;
}

interface Rejection {
  attempt: number;
  evalCpWhite: number | null;
}

interface GameOutcome {
  winner: Color | null;
  reason: string;
}

interface Bubble {
  key: number;
  text: string;
  phase: BubblePhase;
  pinned: boolean;
}

interface CapturedPair {
  user: PieceType[];
  coach: PieceType[];
}

const DIFFICULTIES: Array<{ id: CoachDifficulty; name: string; detail: string }> = [
  {
    id: "casual",
    name: "Décontractée",
    detail: "Le coach pardonne, explique beaucoup et laisse passer des occasions.",
  },
  {
    id: "balanced",
    name: "Équilibrée",
    detail: "Le coach joue correctement, commente et fait payer les erreurs.",
  },
  {
    id: "hard",
    name: "Difficile",
    detail: "Le coach est solide, sobre et impitoyable.",
  },
];

const ELO_CHIPS = [800, 1200, 1600, 2000, 2400, 2800];

function other(color: Color): Color {
  return color === "w" ? "b" : "w";
}

function pieceFromSan(san: string): PieceType {
  switch (san[0]) {
    case "K":
      return "k";
    case "Q":
      return "q";
    case "R":
      return "r";
    case "B":
      return "b";
    case "N":
      return "n";
    default:
      return "p";
  }
}

function whiteCp(candidate: BotCandidate, turn: Color): number {
  return turn === "w" ? candidate.scoreCp : -candidate.scoreCp;
}

function formatCoachEval(cp: number): string {
  const value = cp / 100;
  const rounded = Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(2);
  const withComma = rounded.replace(".", ",");
  return value > 0 ? `+${withComma}` : withComma.replace("-", "−");
}

function colorLabel(color: Color): string {
  return color === "w" ? "Blancs" : "Noirs";
}

function gridOf(square: string, orientation: Color): { col: number; row: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return orientation === "w"
    ? { col: file, row: 8 - rank }
    : { col: 7 - file, row: rank - 1 };
}

/**
 * Horizontal evaluation bar of the coach mode. It uses the very same curve as
 * every other bar of the app, and White's fill is anchored on the side where
 * White's pieces actually sit, so the board and the bar never disagree.
 */
function CoachEvalBar({
  cp,
  bottomColor = "w",
}: {
  cp: number;
  bottomColor?: Color;
}) {
  const isMate = Math.abs(cp) >= 9_000;
  const percent = isMate ? 100 : evalToPercent(cp);
  const label = cp >= 9000 ? "1-0" : cp <= -9000 ? "0-1" : formatCoachEval(cp);
  return (
    <div
      className="relative h-[22px] w-full select-none overflow-hidden rounded-md bg-[#383431]"
      role="img"
      aria-label={`Évaluation ${label}`}
    >
      <div
        className={`absolute inset-y-0 ${
          bottomColor === "w" ? "left-0" : "right-0"
        } bg-white transition-[width] duration-700 ease-out`}
        style={{ width: `${percent}%` }}
      />
      <span
        className={`absolute top-1/2 -translate-y-1/2 font-mono text-[10px] font-bold ${
          bottomColor === "w" ? "left-1.5" : "right-1.5"
        }`}
        style={{ color: percent > 12 ? "#161514" : "#e8e6e3" }}
      >
        {label}
      </span>
    </div>
  );
}

export default function CoachPlayExercise({
  settings,
  userElo,
  onBack,
}: {
  settings: AppSettings;
  userElo: number;
  onBack: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [difficulty, setDifficulty] = useState<CoachDifficulty>("balanced");
  const [adaptiveElo, setAdaptiveElo] = useState(true);
  const [manualElo, setManualElo] = useState(() => Math.max(600, Math.min(2800, userElo)));
  const [colorChoice, setColorChoice] = useState<"w" | "b" | "random">("w");

  const [userColor, setUserColor] = useState<Color>("w");
  const [fen, setFen] = useState(START_FEN);
  const [history, setHistory] = useState<MoveRecord[]>([]);
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const [lastMoveAccent, setLastMoveAccent] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [evalCp, setEvalCp] = useState(0);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [captured, setCaptured] = useState<CapturedPair>({ user: [], coach: [] });
  const [thinking, setThinking] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [mood, setMood] = useState<CoachMood>("neutral");
  const [findPhase, setFindPhase] = useState<FindPhase | null>(null);
  const [threatSquare, setThreatSquare] = useState<string | null>(null);
  const [threatArrow, setThreatArrow] = useState<{ from?: string; to?: string } | null>(null);
  const [prompt, setPrompt] = useState<PendingPrompt | null>(null);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [score, setScore] = useState({ best: 0, good: 0, missed: 0 });
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [modalStage, setModalStage] = useState<0 | 1 | 2>(0);
  const [muted, setMuted] = useState(() => coachSoundsMuted());
  const [notice, setNotice] = useState<string | null>(null);

  const fenRef = useRef(fen);
  const phaseRef = useRef(phase);
  const historyRef = useRef(history);
  const lastMoveRef = useRef(lastMove);
  const evalRef = useRef(evalCp);
  const capturesRef = useRef(captured);
  const promptRef = useRef(prompt);
  const rejectionRef = useRef(rejection);
  const findRef = useRef(findPhase);
  const eloRef = useRef(1400);
  const styleRef = useRef<BotStyle>("provoke");
  const lastPromptAtRef = useRef(0);
  const lastFindAtRef = useRef(Number.POSITIVE_INFINITY);
  const coachTokenRef = useRef(0);
  const classifyTokenRef = useRef(0);
  const hintTokenRef = useRef(0);
  const findTokenRef = useRef(0);
  const bubbleTokenRef = useRef(0);
  const bubbleTimersRef = useRef<number[]>([]);
  const rejectionTimerRef = useRef<number | null>(null);
  const findTimerRef = useRef<number | null>(null);
  const modalTimersRef = useRef<number[]>([]);

  useEffect(() => {
    fenRef.current = fen;
  }, [fen]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);
  useEffect(() => {
    lastMoveRef.current = lastMove;
  }, [lastMove]);
  useEffect(() => {
    evalRef.current = evalCp;
  }, [evalCp]);
  useEffect(() => {
    capturesRef.current = captured;
  }, [captured]);
  useEffect(() => {
    promptRef.current = prompt;
  }, [prompt]);
  useEffect(() => {
    rejectionRef.current = rejection;
  }, [rejection]);
  useEffect(() => {
    findRef.current = findPhase;
  }, [findPhase]);

  const clearBubbleTimers = () => {
    for (const timer of bubbleTimersRef.current) window.clearTimeout(timer);
    bubbleTimersRef.current = [];
  };

  const clearAllTimers = () => {
    clearBubbleTimers();
    if (rejectionTimerRef.current !== null) {
      window.clearTimeout(rejectionTimerRef.current);
      rejectionTimerRef.current = null;
    }
    if (findTimerRef.current !== null) {
      window.clearTimeout(findTimerRef.current);
      findTimerRef.current = null;
    }
    for (const timer of modalTimersRef.current) window.clearTimeout(timer);
    modalTimersRef.current = [];
  };

  useEffect(() => clearAllTimers, []);

  const say = (
    category: CoachCategory,
    vars: CoachVars = {},
    options: { pin?: boolean; immediate?: boolean; mood?: CoachMood } = {}
  ) => {
    const token = ++bubbleTokenRef.current;
    clearBubbleTimers();
    const text = coachMessage(category, vars);
    setMood(options.mood ?? moodForCategory(category));
    setBubble({ key: token, text, phase: "typing", pinned: Boolean(options.pin) });
    const typingMs = options.immediate ? 700 : 900 + Math.random() * 900;
    const first = window.setTimeout(() => {
      if (token !== bubbleTokenRef.current) return;
      setBubble((current) => (current?.key === token ? { ...current, phase: "visible" } : current));
      if (options.pin) return;
      const holdMs = Math.min(6500, 2600 + text.length * 38);
      const second = window.setTimeout(() => {
        if (token !== bubbleTokenRef.current) return;
        setBubble((current) => (current?.key === token ? { ...current, phase: "leaving" } : current));
        const third = window.setTimeout(() => {
          if (token !== bubbleTokenRef.current) return;
          setBubble(null);
        }, 950);
        bubbleTimersRef.current.push(third);
      }, holdMs);
      bubbleTimersRef.current.push(second);
    }, typingMs);
    bubbleTimersRef.current.push(first);
  };

  const pushSnapshot = () => {
    const snapshot: Snapshot = {
      fen: fenRef.current,
      history: [...historyRef.current],
      lastMove: lastMoveRef.current ? { ...lastMoveRef.current } : null,
      evalCp: evalRef.current,
      capturedByUser: [...capturesRef.current.user],
      capturedByCoach: [...capturesRef.current.coach],
    };
    setSnapshots((previous) => [...previous, snapshot]);
  };

  const playMoveSound = (fenAfter: string, capturedPiece?: PieceType) => {
    try {
      const game = new Chess(fenAfter);
      if (game.isCheck()) playCoachSound("check");
      else if (capturedPiece) playCoachSound("capture");
      else playCoachSound("move");
    } catch {
      /* ignore */
    }
  };

  const endGame = (result: GameOutcome) => {
    coachTokenRef.current += 1;
    classifyTokenRef.current += 1;
    hintTokenRef.current += 1;
    findTokenRef.current += 1;
    setPhase("over");
    phaseRef.current = "over";
    setThinking(false);
    setHintLoading(false);
    setHint(null);
    setOutcome(result);
    setSelected(null);
    setPrompt(null);
    promptRef.current = null;
    setFindPhase(null);
    findRef.current = null;
    setRejection(null);
    rejectionRef.current = null;
    setThreatSquare(null);
    setThreatArrow(null);
    const userWon = result.winner === userColor;
    if (result.winner) {
      const terminalEval = result.winner === "w" ? 10000 : -10000;
      evalRef.current = terminalEval;
      setEvalCp(terminalEval);
    }
    playCoachSound(userWon ? "win" : result.winner ? "lose" : "prompt");
    say(
      userWon ? "finishWin" : result.winner ? "finishLose" : "finishDraw",
      {},
      {
        pin: true,
        immediate: true,
        mood: userWon ? "happy" : result.winner ? "worried" : "neutral",
      }
    );
    const first = window.setTimeout(() => setModalStage(1), 1600);
    const second = window.setTimeout(() => setModalStage(2), 3800);
    modalTimersRef.current.push(first, second);
  };

  const restoreSnapshot = (snapshot: Snapshot, remaining: Snapshot[]) => {
    coachTokenRef.current += 1;
    classifyTokenRef.current += 1;
    findTokenRef.current += 1;
    fenRef.current = snapshot.fen;
    setFen(snapshot.fen);
    historyRef.current = snapshot.history;
    setHistory(snapshot.history);
    lastMoveRef.current = snapshot.lastMove;
    setLastMove(snapshot.lastMove);
    evalRef.current = snapshot.evalCp;
    setEvalCp(snapshot.evalCp);
    capturesRef.current = {
      user: [...snapshot.capturedByUser],
      coach: [...snapshot.capturedByCoach],
    };
    setCaptured({ user: [...snapshot.capturedByUser], coach: [...snapshot.capturedByCoach] });
    setSnapshots(remaining);
    setSelected(null);
    setHint(null);
    setThinking(false);
    setRejection(null);
    rejectionRef.current = null;
    setThreatArrow(null);
    setThreatSquare(null);
    setFindPhase(null);
    findRef.current = null;
  };

  const praiseAfterMove = (
    classification: ClassificationKey,
    san: string,
    capturedHangingPiece: { type: PieceType } | null,
    wasFind: boolean,
    fenAfter: string
  ) => {
    if (wasFind) {
      say("praiseGreat", { move: san });
      return;
    }
    if (capturedHangingPiece && Math.random() < 0.7) {
      const capturedName = coachPieceName[capturedHangingPiece.type];
      say("praiseCapture", { pieceMa: capturedName.ma, pieceLe: capturedName.le });
      return;
    }
    const roll = Math.random();
    if (classification === "brilliant" || classification === "great") {
      say("praiseGreat", { move: san });
      return;
    }
    if (classification === "best" && roll < 0.5) {
      say("praiseGreat", { move: san });
      return;
    }
    if ((classification === "excellent" || classification === "good") && roll < 0.25) {
      say("praiseGood", { move: san });
      return;
    }
    if (roll < 0.16) {
      const lesson = lessonCategory(fenAfter, userColor);
      if (lesson) say(lesson);
    }
  };

  const classifyUserMove = async (
    parentFen: string,
    uci: string,
    san: string,
    fenAfter: string,
    wasFind: boolean
  ) => {
    const token = ++classifyTokenRef.current;
    try {
      const verdict = await EngineManager.get().classifyPlayedMove(
        parentFen,
        uci,
        Math.max(400, Math.min(2800, userElo)),
        Math.max(8, Math.round(settings.adaptedDepth * 0.8)),
        Math.max(300, Math.min(900, Math.round(settings.timeLimit * 1000)))
      );
      if (
        token !== classifyTokenRef.current ||
        phaseRef.current !== "playing" ||
        fenRef.current !== fenAfter
      ) {
        return;
      }
      const bucket = bucketFor(verdict.classification.key);
      setScore((previous) => ({ ...previous, [bucket]: previous[bucket] + 1 }));
      evalRef.current = verdict.played.evalCp;
      setEvalCp(verdict.played.evalCp);
      const loss = verdict.lossCp;
      const isBlunder =
        verdict.classification.key === "blunder" || (bucket === "missed" && loss >= 250);
      const isMistake =
        verdict.classification.key === "mistake" || (bucket === "missed" && loss >= 130);
      const promptAllowed = historyRef.current.length - lastPromptAtRef.current >= 6;
      if (isBlunder) {
        const annotation = { from: verdict.best.from, to: verdict.best.to };
        promptRef.current = { kind: "blunder", annotation };
        setPrompt({ kind: "blunder", annotation });
        setThreatArrow(annotation);
        setThinking(false);
        lastPromptAtRef.current = historyRef.current.length;
        playCoachSound("prompt");
        say("blunderPrompt", { square: verdict.best.to }, { pin: true, immediate: true });
        return;
      }
      if (isMistake && promptAllowed && Math.random() < 0.6) {
        promptRef.current = { kind: "missed", annotation: null };
        setPrompt({ kind: "missed", annotation: null });
        setThinking(false);
        lastPromptAtRef.current = historyRef.current.length;
        playCoachSound("prompt");
        say("missedPrompt", {}, { pin: true, immediate: true });
        return;
      }
      const hangingBefore = hangingPieces(parentFen, other(userColor));
      const capturedSquare = uci.slice(2, 4);
      const capturedHanging = hangingBefore.find((piece) => piece.square === capturedSquare) ?? null;
      praiseAfterMove(verdict.classification.key, san, capturedHanging, wasFind, fenAfter);
    } catch {
      /* engine unavailable: the game continues without classification */
    }
  };

  const commitUserMove = (
    parentFen: string,
    result: { fen: string; san: string; uci?: string; captured?: PieceType },
    from: string,
    to: string,
    wasFind: boolean
  ) => {
    pushSnapshot();
    const record: MoveRecord = {
      san: result.san,
      from,
      to,
      color: userColor,
      piece: pieceFromSan(result.san),
      captured: result.captured,
    };
    const nextHistory = [...historyRef.current, record];
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    if (result.captured) {
      capturesRef.current = {
        ...capturesRef.current,
        user: [...capturesRef.current.user, result.captured],
      };
      setCaptured({ ...capturesRef.current });
    }
    fenRef.current = result.fen;
    setFen(result.fen);
    lastMoveRef.current = { from, to };
    setLastMove({ from, to });
    setSelected(null);
    setHint(null);
    setThreatArrow(null);
    setThreatSquare(null);
    playMoveSound(result.fen, result.captured);
    const terminal = terminalPosition(result.fen);
    if (terminal === "checkmate") {
      endGame({ winner: userColor, reason: "par échec et mat" });
      return;
    }
    if (terminal === "draw") {
      endGame({ winner: null, reason: "partie nulle" });
      return;
    }
    void classifyUserMove(
      parentFen,
      result.uci ?? `${from}${to}`,
      result.san,
      result.fen,
      wasFind
    );
  };

  const handleRejection = (
    find: FindPhase,
    parentFen: string,
    result: { fen: string; san: string; captured?: PieceType },
    uci: string
  ) => {    const attempt = find.attempts + 1;
    const nextFind = { ...find, attempts: attempt };
    findRef.current = nextFind;
    setFindPhase(nextFind);
    const previousHistory = historyRef.current;
    const previousLastMove = lastMoveRef.current;
    const previousEval = evalRef.current;
    setSelected(null);
    setHint(null);
    fenRef.current = result.fen;
    setFen(result.fen);
    lastMoveRef.current = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
    setLastMove({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    const record: MoveRecord = {
      san: result.san,
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      color: userColor,
      piece: pieceFromSan(result.san),
      captured: result.captured,
    };
    const nextHistory = [...previousHistory, record];
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    const swing = find.alternates.get(uci);
    const swingValue = swing ?? null;
    if (swingValue !== null) {
      evalRef.current = swingValue;
      setEvalCp(swingValue);
    }
    const rejectionState = { attempt, evalCpWhite: swingValue };
    setRejection(rejectionState);
    rejectionRef.current = rejectionState;
    playMoveSound(result.fen, result.captured);
    const holdMs = 1200 + Math.random() * 1200;
    rejectionTimerRef.current = window.setTimeout(() => {
      if (fenRef.current !== result.fen || phaseRef.current !== "playing") return;
      fenRef.current = parentFen;
      setFen(parentFen);
      historyRef.current = previousHistory;
      setHistory(previousHistory);
      lastMoveRef.current = previousLastMove;
      setLastMove(previousLastMove);
      evalRef.current = previousEval;
      setEvalCp(previousEval);
      setRejection(null);
      rejectionRef.current = null;
      const category = attemptFeedback(attempt);
      if (attempt >= 3) {
        const revealed: FindPhase = { ...nextFind, revealed: true };
        findRef.current = revealed;
        setFindPhase(revealed);
        setThreatSquare(null);
        setThreatArrow({ from: find.expected.from, to: find.expected.to });
        say("revealOpportunity", {}, { mood: "neutral" });
        return;
      }
      if (attempt === 2) setThreatSquare(find.expected.to);
      say(category, {}, { mood: "neutral" });
    }, holdMs);
  };

  const handleMove = (from: string, to: string) => {
    if (!canPlay) return;
    const parentFen = fenRef.current;
    const result = moveFromFen(parentFen, from, to);
    if (!result.ok || !result.fen || !result.san) return;
    // Property narrowing only applies to direct reads: capture the fields
    // once so the typed shape can be passed to the helpers below.
    const uci = result.uci ?? `${from}${to}`;
    const played = { fen: result.fen, san: result.san, uci, captured: result.captured };
    const find = findRef.current;
    if (find && !find.revealed) {
      const altCp = find.alternates.get(uci);
      const success =
        uci === find.expected.uci ||
        (altCp !== undefined && altCp >= find.expected.evalCpWhite - 60);
      if (!success) {
        handleRejection(find, parentFen, played, uci);
        return;
      }
      findRef.current = null;
      setFindPhase(null);
      setThreatSquare(null);
      commitUserMove(parentFen, played, from, to, true);
      return;
    }
    if (find?.revealed) {
      findRef.current = null;
      setFindPhase(null);
      setThreatArrow(null);
    }
    commitUserMove(parentFen, played, from, to, false);
  };

  const decideCoachMessage = (
    fenAfter: string,
    pick: BotCandidate,
    userHangingBefore: ReturnType<typeof hangingPieces>,
    isRecapture: boolean,
    bestWhite: number
  ) => {
    const coachColor = other(userColor);
    const coachCp = coachColor === "w" ? bestWhite : -bestWhite;
    const tookHanging = userHangingBefore.some((piece) => piece.square === pick.to);
    const roll = Math.random();
    if (tookHanging) {
      if (roll < 0.8) {
        const target = userHangingBefore.find((piece) => piece.square === pick.to);
        say(
          "coachCapture",
          { pieceTon: target ? coachPieceName[target.type].ton : "ta pièce" },
          { mood: "happy" }
        );
        return;
      }
    } else if (pick.isCheck && roll < 0.6) {
      say("coachCheck", {}, {});
      return;
    }
    const hangingNow = hangingPieces(fenAfter, userColor);
    if (hangingNow.length && Math.random() < 0.5) {
      say(
        "alertHanging",
        { pieceTon: coachPieceName[hangingNow[0].type].ton, square: hangingNow[0].square },
        { mood: "worried" }
      );
      return;
    }
    if (coachCp <= -600 && roll < 0.4) {
      say(roll < 0.2 ? "feelingCrushed" : "refuseResign", {}, { mood: "worried" });
      return;
    }
    const narrativeRoll = Math.random();
    if (narrativeRoll < 0.5) {
      const category = narrationCategory({
        san: pick.san,
        isCapture: pick.isCapture,
        isCheck: pick.isCheck,
        isCastle: pick.isCastle,
        isPromotion: pick.isPromotion,
        file: pick.to.charCodeAt(0) - 97,
        rank: Number(pick.to[1]),
        isRecapture,
      });
      if (category) {
        say(category, {}, {});
        return;
      }
      say("coachDevelop", {}, {});
      return;
    }
    if (narrativeRoll < 0.68) {
      const lesson = lessonCategory(fenAfter, userColor);
      if (lesson) {
        say(lesson, {}, {});
      }
    }
  };

  const scheduleFindPhase = (fenAfter: string) => {
    if (findTimerRef.current !== null) window.clearTimeout(findTimerRef.current);
    findTimerRef.current = window.setTimeout(() => {
      findTimerRef.current = null;
      if (phaseRef.current !== "playing" || fenRef.current !== fenAfter) return;
      if (promptRef.current || rejectionRef.current || findRef.current) return;
      void (async () => {
        const token = ++findTokenRef.current;
        try {
          const userCandidates = await EngineManager.get().botCandidates({
            fen: fenAfter,
            elo: Math.max(400, Math.min(2800, userElo)),
            depth: Math.max(8, Math.round(settings.adaptedDepth * 0.8)),
            movetime: Math.max(300, Math.min(900, Math.round(settings.timeLimit * 1000))),
          });
          if (token !== findTokenRef.current || fenRef.current !== fenAfter || phaseRef.current !== "playing") {
            return;
          }
          if (promptRef.current || rejectionRef.current || findRef.current) return;
          const turn = (fenAfter.split(" ")[1] === "b" ? "b" : "w") as Color;
          const movesSinceLast =
            lastFindAtRef.current === Number.POSITIVE_INFINITY
              ? Number.POSITIVE_INFINITY
              : historyRef.current.length - lastFindAtRef.current;
          const start = findPhaseDecision(userCandidates.candidates, {
            difficulty,
            movesSinceLast,
            busy: false,
          });
          if (!start) return;
          const top = userCandidates.candidates[0];
          const alternates = new Map(
            userCandidates.candidates.slice(0, 4).map((candidate) => [candidate.uci, whiteCp(candidate, turn)])
          );
          const next: FindPhase = {
            expected: {
              uci: top.uci,
              san: top.san,
              from: top.from,
              to: top.to,
              evalCpWhite: whiteCp(top, turn),
            },
            alternates,
            attempts: 0,
            revealed: false,
          };
          findRef.current = next;
          setFindPhase(next);
          lastFindAtRef.current = historyRef.current.length;
          setThreatSquare(null);
          say("promptFind", {}, { mood: "neutral" });
        } catch {
          /* the find phase simply does not start */
        }
      })();
    }, 2600);
  };

  const coachReply = async (fenAtTurn: string, candidates: BotCandidate[]) => {
    const coachColor = other(userColor);
    if (!candidates.length) {
      setThinking(false);
      endGame({ winner: null, reason: "partie nulle" });
      return;
    }
    const pick =
      pickBotCandidate(candidates, { elo: eloRef.current, style: styleRef.current }) ?? candidates[0];
    const applied = moveFromFen(fenAtTurn, pick.from, pick.to, pick.promotion ?? "q");
    if (!applied.ok || !applied.fen || !applied.san) {
      setThinking(false);
      setNotice("Le coach n'a pas pu jouer son coup. Utilisez « Nouvelle partie » pour repartir.");
      return;
    }
    pushSnapshot();
    const userHangingBefore = hangingPieces(fenAtTurn, userColor);
    const lastRecord = historyRef.current[historyRef.current.length - 1];
    const isRecapture = Boolean(
      pick.isCapture &&
        lastRecord &&
        lastRecord.color === userColor &&
        lastRecord.captured &&
        lastRecord.to === pick.to
    );
    const record: MoveRecord = {
      san: applied.san,
      from: pick.from,
      to: pick.to,
      color: coachColor,
      piece: pieceFromSan(applied.san),
      captured: applied.captured,
    };
    const nextHistory = [...historyRef.current, record];
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    if (applied.captured) {
      capturesRef.current = {
        ...capturesRef.current,
        coach: [...capturesRef.current.coach, applied.captured],
      };
      setCaptured({ ...capturesRef.current });
    }
    fenRef.current = applied.fen;
    setFen(applied.fen);
    lastMoveRef.current = { from: pick.from, to: pick.to };
    setLastMove({ from: pick.from, to: pick.to });
    setThinking(false);
    setHint(null);
    playMoveSound(applied.fen, applied.captured);
    const turn = (fenAtTurn.split(" ")[1] === "b" ? "b" : "w") as Color;
    const bestWhite = whiteCp(candidates[0], turn);
    evalRef.current = bestWhite;
    setEvalCp(bestWhite);
    const terminal = terminalPosition(applied.fen);
    if (terminal === "checkmate") {
      endGame({ winner: coachColor, reason: "par échec et mat" });
      return;
    }
    if (terminal === "draw") {
      endGame({ winner: null, reason: "partie nulle" });
      return;
    }
    decideCoachMessage(applied.fen, pick, userHangingBefore, isRecapture, bestWhite);
    scheduleFindPhase(applied.fen);
  };

  // The coach answers automatically when it is its turn.
  useEffect(() => {
    if (phase !== "playing") return;
    if (terminalPosition(fen)) return;
    const side = (fen.split(" ")[1] === "b" ? "b" : "w") as Color;
    if (side === userColor) return;
    if (promptRef.current || rejectionRef.current) return;
    const token = ++coachTokenRef.current;
    let cancelled = false;
    setThinking(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const candidates = await EngineManager.get().botCandidates({
            fen,
            elo: eloRef.current,
            depth: Math.max(8, Math.round(settings.adaptedDepth * 0.9)),
            movetime: Math.max(300, Math.min(1100, Math.round(settings.timeLimit * 1000))),
          });
          if (
            cancelled ||
            token !== coachTokenRef.current ||
            phaseRef.current !== "playing" ||
            fenRef.current !== fen
          ) {
            return;
          }
          if (promptRef.current || rejectionRef.current) {
            setThinking(false);
            return;
          }
          await coachReply(fen, candidates.candidates);
        } catch (cause) {
          if (cancelled || token !== coachTokenRef.current) return;
          setThinking(false);
          setNotice(
            cause instanceof Error
              ? `Le coach n'a pas pu réfléchir : ${cause.message}`
              : "Le coach n'a pas pu réfléchir. Vérifiez que le moteur est disponible."
          );
        }
      })();
    }, 1100 + Math.random() * 1400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // `coachReply` reads the live position through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, phase, userColor, prompt]);

  // Fresh → aged → cleared highlight of the last move, as observed.
  useEffect(() => {
    if (!lastMove) {
      setLastMoveAccent(null);
      return;
    }
    setLastMoveAccent("#C7C564");
    const aged = window.setTimeout(() => setLastMoveAccent("#9B9F46"), 2000);
    const cleared = window.setTimeout(() => setLastMoveAccent(null), 4600);
    return () => {
      window.clearTimeout(aged);
      window.clearTimeout(cleared);
    };
  }, [lastMove]);

  const turn = (fen.split(" ")[1] === "b" ? "b" : "w") as Color;
  const canPlay = phase === "playing" && turn === userColor && !thinking && !prompt && !rejection;
  const targets = canPlay ? legalTargets(fen, selected) : [];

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
      handleMove(selected, square);
      return;
    }
    setSelected(legalTargets(fen, square).length ? square : null);
  };

  const resolveContinue = () => {
    if (!promptRef.current) return;
    promptRef.current = null;
    setPrompt(null);
    setThreatArrow(null);
    say("continueChosen", {}, { immediate: true });
  };

  const resolveRetry = () => {
    if (!promptRef.current) return;
    promptRef.current = null;
    setPrompt(null);
    setThreatArrow(null);
    if (snapshots.length) {
      const stack = [...snapshots];
      const snapshot = stack.pop();
      if (snapshot) restoreSnapshot(snapshot, stack);
    }
    say("retryChosen", {}, { immediate: true });
  };

  const undo = () => {
    if (phase !== "playing" || thinking || snapshots.length === 0) return;
    if (findRef.current) {
      findRef.current = null;
      setFindPhase(null);
      setThreatSquare(null);
    }
    const stack = [...snapshots];
    let snapshot = stack.pop();
    while (snapshot && snapshot.fen.split(" ")[1] !== userColor && stack.length) {
      snapshot = stack.pop();
    }
    if (!snapshot) return;
    restoreSnapshot(snapshot, stack);
    say("userTookBack", {}, { immediate: true });
  };

  const showHint = async () => {
    if (!canPlay || hintLoading) return;
    if (findRef.current && !findRef.current.revealed) {
      setThreatSquare(findRef.current.expected.to);
      say("hint", {}, { immediate: true });
      return;
    }
    const token = ++hintTokenRef.current;
    const hintFen = fen;
    setHintLoading(true);
    try {
      const review = await EngineManager.get().reviewPosition({
        fen: hintFen,
        depth: Math.max(8, Math.round(settings.adaptedDepth * 0.8)),
        movetime: Math.max(350, Math.min(1600, Math.round(settings.timeLimit * 1000))),
        multipv: 2,
        elo: Math.max(400, Math.min(2800, userElo)),
      });
      if (token !== hintTokenRef.current || fenRef.current !== hintFen) return;
      setHint({ from: review.best.from, to: review.best.to });
      say("hint", {}, { immediate: true });
    } catch {
      if (token === hintTokenRef.current) setNotice("Indice indisponible : le moteur n'a pas répondu.");
    } finally {
      if (token === hintTokenRef.current) setHintLoading(false);
    }
  };

  const resign = () => {
    if (phase !== "playing") return;
    endGame({ winner: other(userColor), reason: "par abandon" });
  };

  const startGame = () => {
    const resolved = colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    coachTokenRef.current += 1;
    classifyTokenRef.current += 1;
    hintTokenRef.current += 1;
    findTokenRef.current += 1;
    clearAllTimers();
    eloRef.current = adaptiveElo
      ? coachElo(difficulty, userElo)
      : Math.max(600, Math.min(3200, manualElo));
    styleRef.current = coachStyle(difficulty);
    lastPromptAtRef.current = 0;
    lastFindAtRef.current = Number.POSITIVE_INFINITY;
    setUserColor(resolved);
    fenRef.current = START_FEN;
    setFen(START_FEN);
    historyRef.current = [];
    setHistory([]);
    lastMoveRef.current = null;
    setLastMove(null);
    setSelected(null);
    evalRef.current = 0;
    setEvalCp(0);
    setSnapshots([]);
    capturesRef.current = { user: [], coach: [] };
    setCaptured({ user: [], coach: [] });
    setThinking(false);
    setFindPhase(null);
    findRef.current = null;
    setThreatSquare(null);
    setThreatArrow(null);
    setPrompt(null);
    promptRef.current = null;
    setRejection(null);
    rejectionRef.current = null;
    setHint(null);
    setHintLoading(false);
    setScore({ best: 0, good: 0, missed: 0 });
    setOutcome(null);
    setModalStage(0);
    setNotice(null);
    setPhase("playing");
    phaseRef.current = "playing";
    say("welcome", {}, { immediate: true });
  };

  const movePairs: Array<{ number: number; white?: MoveRecord; black?: MoveRecord }> = [];
  for (let index = 0; index < history.length; index += 2) {
    movePairs.push({ number: index / 2 + 1, white: history[index], black: history[index + 1] });
  }
  const currentUserIndex = history.length - 1;

  const materialEdge =
    captured.user.reduce((sum, piece) => sum + (PIECE_POINTS[piece] ?? 0), 0) -
    captured.coach.reduce((sum, piece) => sum + (PIECE_POINTS[piece] ?? 0), 0);
  const coachColor = other(userColor);

  const endBadges = useMemo(() => {
    if (!outcome || outcome.reason !== "par échec et mat") return null;
    try {
      const game = new Chess(fen);
      const loser: Color = outcome.winner === "w" ? "b" : "w";
      const winner: Color = other(loser);
      const findKing = (color: Color): string | null => {
        for (const row of game.board()) {
          for (const piece of row) {
            if (piece && piece.type === "k" && piece.color === color) return piece.square;
          }
        }
        return null;
      };
      const matedKing = findKing(loser);
      const winnerKing = findKing(winner);
      if (!matedKing || !winnerKing) return null;
      return { matedKing, winnerKing };
    } catch {
      return null;
    }
  }, [outcome, fen]);

  const renderMoveCell = (record: MoveRecord | undefined, isUser: boolean) => {
    if (!record) return null;
    const isCurrent = history[currentUserIndex] === record;
    const content = (
      <span
        className={`inline-flex items-center gap-1 ${
          isUser ? "font-bold text-[#eff5f1]" : "text-[#9fb0a7]"
        }`}
      >
        {!isUser && (
          <img
            src={pieceAsset({ color: coachColor, type: record.piece })}
            alt=""
            className="h-3 w-3"
            draggable={false}
          />
        )}
        {record.san}
      </span>
    );
    return isCurrent ? (
      <span className="inline-flex rounded bg-[#302E2D] px-1.5 py-0.5">{content}</span>
    ) : (
      content
    );
  };

  if (phase === "setup") {
    return (
      <TrainingShell
        eyebrow="Jouer avec l'entraîneur"
        title="Jouer avec l'entraîneur"
        subtitle="Une partie complète contre Marcel : il commente vos coups, rejette vos essais quand une occasion se cache et vous propose de rejouer vos erreurs."
        icon={Bot}
        onBack={onBack}
      >
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="panel rounded-xl p-4">
            <h2 className="text-[13px] font-bold text-[#e6f1ea]">Difficulté du coach</h2>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
              {DIFFICULTIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDifficulty(item.id)}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    difficulty === item.id
                      ? "border-[#7EA956] bg-[#253036]"
                      : "border-[#293a32] bg-[#111d18] hover:border-[#33444d]"
                  }`}
                >
                  <span
                    className={`block text-[11px] font-bold ${
                      difficulty === item.id ? "text-[#b7e9a5]" : "text-[#c5d2cb]"
                    }`}
                  >
                    {item.name}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-[#7d9187]">
                    {item.detail}
                  </span>
                </button>
              ))}
            </div>

            <h2 className="mt-5 text-[13px] font-bold text-[#e6f1ea]">Force du coach</h2>
            <div className="mt-2 inline-flex rounded-lg border border-[#293a32] bg-[#0d1418] p-0.5">
              {[
                { id: true, label: "Adaptatif" },
                { id: false, label: "Tous les niveaux" },
              ].map((option) => (
                <button
                  key={String(option.id)}
                  type="button"
                  onClick={() => setAdaptiveElo(option.id)}
                  className={`rounded-md px-3 py-1.5 text-[10px] font-bold transition ${
                    adaptiveElo === option.id
                      ? "bg-[#183026] text-[#9df1c4]"
                      : "text-[#7d9187] hover:text-[#c5d2cb]"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {adaptiveElo ? (
              <p className="mt-2 text-[9.5px] text-[#7d9187]">
                Le coach se cale sur votre Elo actuel, avec un léger avantage selon la difficulté
                (≈ {coachElo(difficulty, userElo)} Elo).
              </p>
            ) : (
              <div className="mt-3">
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={600}
                    max={3200}
                    step={100}
                    value={manualElo}
                    onChange={(event) => setManualElo(Number(event.target.value))}
                    className="h-1.5 flex-1 accent-[#65e6a4]"
                    aria-label="Elo du coach"
                  />
                  <Tag tone="green" dot>
                    {manualElo} Elo
                  </Tag>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ELO_CHIPS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setManualElo(value)}
                      className={`rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                        manualElo === value
                          ? "border-[#4c8a6d] bg-[#183026] text-[#9df1c4]"
                          : "border-[#293a32] bg-[#111d18] text-[#7d9187] hover:text-[#c5d2cb]"
                      }`}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <h2 className="mt-5 text-[13px] font-bold text-[#e6f1ea]">Votre couleur</h2>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {[
                { id: "w" as const, label: "Blancs", asset: pieceAsset({ color: "w", type: "k" }) },
                { id: "b" as const, label: "Noirs", asset: pieceAsset({ color: "b", type: "k" }) },
                { id: "random" as const, label: "Aléatoire", asset: null },
              ].map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setColorChoice(option.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[10px] font-bold transition ${
                    colorChoice === option.id
                      ? "border-[#4c8a6d] bg-[#183026] text-[#9df1c4]"
                      : "border-[#29343a] bg-[#0d1418] text-[#85938e] hover:text-[#d5deda]"
                  }`}
                >
                  {option.asset ? (
                    <img src={option.asset} alt="" className="h-4 w-4" draggable={false} />
                  ) : (
                    <Sparkles size={12} />
                  )}
                  {option.label}
                </button>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startGame}
                className="btn-primary flex h-9 items-center gap-1.5 rounded-lg px-4 text-[10.5px] font-bold"
              >
                <Sparkles size={13} /> Jouer
              </button>
              <span className="text-[9px] text-[#7d9187]">
                Indice et annulation restent disponibles pendant la partie.
              </span>
            </div>
          </section>

          <aside className="panel rounded-xl p-4">
            <div className="flex items-start gap-3">
              <CoachMascot mood="neutral" size={72} />
              <div className="relative flex-1 rounded-2xl bg-white px-3 py-2.5 text-[10.5px] font-medium leading-relaxed text-[#26251f]">
                <span className="absolute -left-1.5 top-4 h-3 w-3 rotate-45 bg-white" aria-hidden="true" />
                {coachMessage("greeting")}
              </div>
            </div>
            <ul className="mt-3 space-y-2 text-[9.5px] leading-relaxed text-[#85938e]">
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Il commente.</strong> Environ un message tous les
                deux coups : narration, leçon, alerte ou félicitation.
              </li>
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Il fait chercher.</strong> Quand une occasion se
                cache, il peut refuser votre essai : le coup s'affiche puis s'annule.
              </li>
              <li className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2.5 py-2">
                <strong className="text-[#c5d2cb]">Il propose de rejouer.</strong> Sur une erreur :
                flèche rouge + « Continuer » ou « Reprendre », à vous de choisir.
              </li>
            </ul>
          </aside>
        </div>
      </TrainingShell>
    );
  }

  const statusLine =
    phase === "over"
      ? "Partie terminée"
      : thinking
        ? "Marcel réfléchit…"
        : prompt
          ? "À vous de choisir"
          : rejection
            ? "Le coach examine votre essai…"
            : findPhase
              ? "À vous de jouer : trouvez le coup"
              : turn === userColor
                ? "À vous de jouer"
                : "Trait à Marcel";

  return (
    <TrainingShell
      eyebrow="Jouer avec l'entraîneur"
      title={`Vous (${colorLabel(userColor)}) contre Marcel (${eloRef.current} Elo)`}
      subtitle={DIFFICULTIES.find((item) => item.id === difficulty)?.name ?? ""}
      icon={Bot}
      onBack={onBack}
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setCoachSoundsMuted(next);
            }}
            className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
            aria-label={muted ? "Activer les sons" : "Couper les sons"}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            {muted ? "Son coupé" : "Son activé"}
          </button>
          <Tag tone={phase === "over" ? "neutral" : "green"} dot>
            {phase === "over" ? "Terminée" : thinking ? "Marcel…" : "En cours"}
          </Tag>
        </>
      }
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel rounded-xl p-3">
          <div className="mx-auto max-w-[560px]">
            <CoachEvalBar cp={evalCp} bottomColor={userColor} />
            <div className="mt-2">
              <ChessBoard
                fen={fen}
                orientation={userColor}
                interactive={canPlay}
                onSquareClick={handleSquareClick}
                onPieceDrop={(from, to) => handleMove(from, to)}
                selectedSquare={selected}
                targets={targets}
                lastMove={lastMove}
                lastMoveAccent={lastMoveAccent}
                bestAlternativeMove={hint ? { from: hint.from, to: hint.to } : null}
                showArrows={settings.showArrows || Boolean(hint) || Boolean(threatArrow)}
                showCoordinates={settings.showCoordinates}
                animationsEnabled={settings.animations}
                threatMove={threatArrow}
                threatSquare={threatSquare}
                targetAccent={{ light: "#78AFBE", dark: "#3A6F91" }}
                overlays={
                  endBadges ? (
                    <div className="pointer-events-none absolute inset-0 z-[7]">
                      {(
                        [
                          { square: endBadges.matedKing, tone: "mate" as const },
                          { square: endBadges.winnerKing, tone: "winner" as const },
                        ] as const
                      ).map((badge) => {
                        const grid = gridOf(badge.square, userColor);
                        return (
                          <div
                            key={badge.tone}
                            className="absolute flex flex-col items-center"
                            style={{
                              left: `${grid.col * 12.5}%`,
                              top: `${grid.row * 12.5}%`,
                              width: "12.5%",
                              height: "12.5%",
                            }}
                          >
                            <span
                              className="coach-badge-pop flex h-[58%] w-[58%] items-center justify-center rounded-full shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
                              style={{ backgroundColor: badge.tone === "mate" ? "#D63B2F" : "#709846" }}
                            >
                              {badge.tone === "mate" ? (
                                <span className="text-[min(4vw,26px)] leading-none text-white">♚</span>
                              ) : (
                                <Crown size={20} className="text-white" fill="#ffffff" />
                              )}
                            </span>
                            <span
                              className="mt-[6%] whitespace-nowrap rounded-full bg-white px-1.5 py-0.5 text-[9px] font-extrabold sm:text-[10px]"
                              style={{ color: badge.tone === "mate" ? "#D63B2F" : "#6DA641" }}
                            >
                              {badge.tone === "mate" ? "Échec et mat" : "Vainqueur"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null
                }
              />
            </div>
          </div>
          <div className="mx-auto mt-2 flex max-w-[560px] items-center justify-between gap-2 border-t border-[#1f2a25] pt-2 text-[10px] text-[#788980]">
            <span className="flex items-center gap-1.5">
              {thinking && <LoaderCircle size={11} className="animate-spin text-[#65e6a4]" />}
              {statusLine}
            </span>
            <span className="font-mono text-[#9fb0a7]">
              {history.length} coup{history.length > 1 ? "s" : ""} · trait aux{" "}
              {colorLabel(turn).toLowerCase()}
            </span>
          </div>

          <div className="mx-auto mt-2 max-w-[560px]">
            {prompt ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={resolveContinue}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#39393B] text-[11px] font-bold text-white transition hover:bg-[#424244]"
                >
                  <ChevronRight size={14} /> Continuer
                </button>
                <button
                  type="button"
                  onClick={resolveRetry}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#5fae50] text-[11px] font-bold text-white transition hover:brightness-105"
                >
                  <RotateCcw size={14} /> Reprendre
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={resign}
                  disabled={phase !== "playing"}
                  className="btn-ghost flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Flag size={13} /> Abandonner
                </button>
                <button
                  type="button"
                  onClick={() => void showHint()}
                  disabled={!canPlay || hintLoading}
                  className="btn-ghost flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {hintLoading ? <LoaderCircle size={13} className="animate-spin" /> : <Lightbulb size={13} />}
                  Indice…
                </button>
                <button
                  type="button"
                  onClick={undo}
                  disabled={phase !== "playing" || thinking || snapshots.length === 0}
                  className="btn-ghost flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 size={13} /> Annuler
                </button>
              </div>
            )}
            {notice && <p className="mt-2 text-[9px] text-[#ff9a96]">{notice}</p>}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <section className="panel rounded-xl p-3">
            <div className="flex items-start gap-2.5">
              <CoachMascot mood={mood} size={58} />
              <div className="relative min-h-[64px] flex-1">
                {bubble ? (
                  bubble.phase === "typing" ? (
                    <div
                      key={bubble.key}
                      className="coach-bubble-in absolute inset-0 flex items-center rounded-2xl bg-[#323230] px-4 py-3"
                    >
                      <span className="coach-typing-dot h-1.5 w-1.5 rounded-full bg-[#242220]" />
                      <span
                        className="coach-typing-dot ml-1 h-1.5 w-1.5 rounded-full bg-[#242220]"
                        style={{ animationDelay: "140ms" }}
                      />
                      <span
                        className="coach-typing-dot ml-1 h-1.5 w-1.5 rounded-full bg-[#242220]"
                        style={{ animationDelay: "280ms" }}
                      />
                    </div>
                  ) : (
                    <div
                      key={bubble.key}
                      className={`${
                        bubble.phase === "leaving" ? "coach-bubble-out" : "coach-bubble-in"
                      } relative rounded-2xl bg-white px-3.5 py-2.5 text-[11px] font-medium leading-relaxed text-[#26251f] shadow-[0_6px_18px_rgba(0,0,0,0.35)]`}
                    >
                      <span className="absolute -left-1.5 top-5 h-3 w-3 rotate-45 bg-white" aria-hidden="true" />
                      {bubble.text}
                    </div>
                  )
                ) : (
                  <div className="absolute inset-0 flex items-center text-[9.5px] text-[#71847a]">
                    Marcel observe la partie…
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="panel rounded-xl p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold text-[#7d9187]">
                Matériel
              </span>
              <span className="font-mono text-[9px] text-[#9fb0a7]">
                {materialEdge === 0
                  ? "Équilibre"
                  : materialEdge > 0
                    ? `Vous +${materialEdge}`
                    : `Marcel +${-materialEdge}`}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["user", "coach"] as const).map((side) => {
                const list = captured[side];
                const isUser = side === "user";
                return (
                  <div key={side} className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-1.5">
                    <p className="text-[9.5px] font-bold text-[#7d9187]">
                      {isUser ? "Vous avez pris" : "Marcel a pris"}
                    </p>
                    <div className="mt-1 flex min-h-[16px] flex-wrap items-center gap-0.5">
                      {list.length === 0 ? (
                        <span className="text-[10px] text-[#4d5f55]">—</span>
                      ) : (
                        <>
                          {list.slice(-10).map((piece, index) => (
                            <img
                              key={`${piece}-${index}`}
                              src={pieceAsset({ color: isUser ? coachColor : userColor, type: piece })}
                              alt=""
                              className="h-3.5 w-3.5"
                              draggable={false}
                            />
                          ))}
                          {isUser && materialEdge > 0 && (
                            <span className="ml-0.5 text-[9px] font-bold text-[#c5d2cb]">+{materialEdge}</span>
                          )}
                          {!isUser && materialEdge < 0 && (
                            <span className="ml-0.5 text-[9px] font-bold text-[#c5d2cb]">+{-materialEdge}</span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel flex min-h-0 flex-1 flex-col rounded-xl p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-extrabold text-[#7d9187]">
                Coups joués
              </h2>
              <span className="text-[10px] text-[#7d9187]">{history.length}</span>
            </div>
            <div className="scroll-thin mt-2 max-h-[280px] min-h-[80px] overflow-y-auto pr-1">
              {movePairs.length === 0 ? (
                <p className="text-[9px] text-[#7d9187]">La partie commence.</p>
              ) : (
                <ol className="space-y-0.5 font-mono text-[9.5px]">
                  {movePairs.map((pair) => (
                    <li
                      key={pair.number}
                      className="grid grid-cols-[26px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 odd:bg-white/[0.02]"
                    >
                      <span className="text-[#7d9187]">{pair.number}.</span>
                      <span>{renderMoveCell(pair.white, pair.white?.color === userColor)}</span>
                      <span>{renderMoveCell(pair.black, pair.black?.color === userColor)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </aside>
      </div>

      {modalStage > 0 && outcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#050807]/90" aria-hidden="true" />
          <div className="animate-scale-in panel relative w-full max-w-md rounded-2xl p-5">
            <h2 className="text-[16px] font-bold text-[#eff5f1]">
              {outcome.winner === userColor
                ? "Vous avez battu Marcel !"
                : outcome.winner
                  ? "Marcel l'a emporté"
                  : "Partie nulle"}
            </h2>
            <p className="mt-0.5 text-[11px] text-[#85938e]">{outcome.reason}</p>
            <div className="mt-4 flex items-start gap-3">
              <CoachMascot mood={outcome.winner === userColor ? "happy" : "worried"} size={52} />
              <div className="relative flex-1 rounded-2xl bg-white px-3 py-2.5 text-[10.5px] font-medium leading-relaxed text-[#26251f]">
                <span className="absolute -left-1.5 top-4 h-3 w-3 rotate-45 bg-white" aria-hidden="true" />
                {modalStage === 1
                  ? coachMessage("finishAnalysing")
                  : bubble?.text ?? coachMessage("finishAnalysing")}
              </div>
            </div>
            {modalStage >= 2 && (
              <>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-2">
                    <p className="text-[13px] font-bold text-[#9bd44f]">★ {score.best}</p>
                    <p className="text-[10px] text-[#85938e]">Meilleur</p>
                  </div>
                  <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-2">
                    <p className="text-[13px] font-bold text-[#93b8fb]">👍 {score.good}</p>
                    <p className="text-[10px] text-[#85938e]">Très bien</p>
                  </div>
                  <div className="rounded-lg border border-[#24322c] bg-[#0e1713] px-2 py-2">
                    <p className="text-[13px] font-bold text-[#ff9a96]">✕ {score.missed}</p>
                    <p className="text-[10px] text-[#85938e]">Coup manqué</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setModalStage(0)}
                    className="flex h-10 items-center justify-center rounded-lg bg-[#70A248] text-[11px] font-bold text-white transition hover:bg-[#7cae50]"
                  >
                    Bilan de la partie
                  </button>
                  <button
                    type="button"
                    onClick={startGame}
                    className="flex h-10 items-center justify-center rounded-lg bg-[#3A3835] text-[11px] font-bold text-white transition hover:bg-[#454340]"
                  >
                    Nouvelle partie
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </TrainingShell>
  );
}
