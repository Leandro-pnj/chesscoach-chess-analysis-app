import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { Chess } from "chess.js";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import AnalyzeView from "./components/AnalyzeView";
import SettingsModal from "./components/SettingsModal";
import GuideModal from "./components/GuideModal";
import { EnginesView, TrainingView } from "./components/Views";
import ChessComView from "./components/chesscom/ChessComView";
import FenEditorModal from "./components/FenEditorModal";
import type { AppView, OrientationMode, SourceTab } from "./types";
import type { Analysis, Color, HistoryEntry } from "./lib/chess";
import {
  DEFAULT_FEN,
  START_FEN,
  createHistory,
  isRecommendedMove,
  legalTargets,
  moveFromFen,
  positionKey,
  positionLabel,
  terminalPosition,
  validateFen,
  type PlayedMoveFeedback,
} from "./lib/chess";
import { thresholdsForElo, type Classification } from "./lib/engine/classify";
import { clampElo } from "./lib/engine/elo";
import {
  CancelledError,
  EngineManager,
  type EngineSelfTest,
  type EngineStatus,
} from "./lib/engine/manager";
import { loadGames, saveGames, type ImportedGame } from "./lib/data";
import { loadSettings, saveSettings, type AppSettings } from "./lib/settings";
import { scrollMainToTop } from "./lib/scroll";
import { playEngineAnalysisSound } from "./lib/coach/sounds";
import { samePlacement, TRAINING_KEY, type GameInfo } from "./lib/game";
import {
  INITIAL_STABILIZER,
  observePosition,
  type PositionDecision,
  type StabilizerState,
} from "./lib/vision/stabilizer";
import { LiveCapture, type LiveFrame } from "./lib/live/capture";
import { EMPTY_LIVE, type LiveUiState } from "./lib/live/types";
import { DirectCapture, type DirectFrame } from "./lib/direct/capture";
import { buildDirectCard } from "./lib/direct/card";
import { EMPTY_DIRECT, type DirectUiState } from "./lib/direct/types";
import {
  closeDocumentPiPWindow,
  isDocumentPiPSupported,
  requestDocumentPiPWindow,
  type DocumentPiPWindow,
} from "./lib/direct/pip";
import DirectPiP from "./components/DirectPiP";
import { ChessComClient } from "./lib/chesscom/api";
import {
  identityFromProfile,
  loadChessComIdentity,
  saveChessComIdentity,
  type ChessComIdentity,
} from "./lib/chesscom/identity";
import {
  hasNativeBridge,
  isIOSNative,
  postToNative,
  sendDirectReclaimPiP,
  type NativeDirectState,
} from "./lib/platform";

const INITIAL_HISTORY = createHistory();
const INITIAL_INDEX = INITIAL_HISTORY.length - 1;

interface ToastState {
  message: string;
  tone: "success" | "error" | "info";
}

const EMPTY_GAME: GameInfo = {
  white: "Blancs",
  black: "Noirs",
  imported: false,
};

/** Session replaced by a recognition reset, kept for a transient rollback. */
interface SessionSnapshot {
  history: HistoryEntry[];
  index: number;
  gameInfo: GameInfo;
  sourceLabel: string;
}

function classificationKey(parentFen: string, uci: string, userElo: number): string {
  return `${positionKey(parentFen)}|${uci}|${userElo}`;
}

function entryUci(entry: HistoryEntry | undefined): string | null {
  if (!entry) return null;
  if (entry.uci) return entry.uci;
  if (entry.from && entry.to) return `${entry.from}${entry.to}`;
  return null;
}

export default function App() {
  const [view, setView] = useState<AppView>("analyse");
  const [fenEditorOpen, setFenEditorOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sourceTab, setSourceTab] = useState<SourceTab>("photo");
  const [history, setHistory] = useState<HistoryEntry[]>(INITIAL_HISTORY);
  const [historyIndex, setHistoryIndex] = useState(INITIAL_INDEX);
  const [sourceLabel, setSourceLabel] = useState("Position initiale");
  const [gameInfo, setGameInfo] = useState<GameInfo>(EMPTY_GAME);
  const [orientation, setOrientation] = useState<"w" | "b">("w");
  const [recognitionOrientation, setRecognitionOrientation] = useState<OrientationMode>("auto");
  const [recognitionTurn, setRecognitionTurn] = useState<Color>("w");
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [chesscomIdentity, setChesscomIdentity] = useState<ChessComIdentity | null>(() =>
    loadChessComIdentity()
  );
  const [showArrows, setShowArrows] = useState(() => settings.showArrows);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(() => EngineManager.get().getStatus());
  const [classifications, setClassifications] = useState<Record<string, Classification>>({});
  const [games, setGames] = useState<ImportedGame[]>(() => loadGames());
  const [live, setLive] = useState<LiveUiState>(EMPTY_LIVE);
  const [direct, setDirect] = useState<DirectUiState>(EMPTY_DIRECT);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [moveFeedback, setMoveFeedback] = useState<PlayedMoveFeedback | null>(null);
  const [pendingMoveFeedback, setPendingMoveFeedback] = useState<{
    key: string;
    san: string;
    color?: Color;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [trainingRevision, setTrainingRevision] = useState(0);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [directPipWindow, setDirectPipWindow] = useState<DocumentPiPWindow | null>(null);

  /** The validated UI runs unchanged inside the native iOS shell. */
  const iosEmbed = useMemo(() => isIOSNative(), []);

  const currentFen = history[historyIndex]?.fen ?? DEFAULT_FEN;
  const currentTurn = currentFen.split(" ")[1] === "b" ? "b" : "w";
  const currentFullmove = Number(currentFen.split(" ")[5] || 1) || 1;
  const targets = legalTargets(currentFen, selectedSquare);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const historyRef = useRef(history);
  historyRef.current = history;
  const historyIndexRef = useRef(historyIndex);
  historyIndexRef.current = historyIndex;

  const analysisToken = useRef(0);
  const analysisRef = useRef<Analysis | null>(analysis);
  analysisRef.current = analysis;
  const toastTimer = useRef<number | null>(null);
  const moveFeedbackTimer = useRef<number | null>(null);
  const classificationInFlight = useRef(new Map<string, Promise<Classification | null>>());
  const liveRef = useRef<LiveCapture | null>(null);
  const liveHandlerRef = useRef<(frame: LiveFrame) => void>(() => undefined);
  const liveForceRef = useRef(false);
  const directRef = useRef<DirectCapture | null>(null);
  const directHandlerRef = useRef<(frame: DirectFrame) => void>(() => undefined);
  const directGenerationRef = useRef(0);
  const directPipRequestRef = useRef(0);
  const directPipWindowRef = useRef<DocumentPiPWindow | null>(null);
  const sourceLabelRef = useRef(sourceLabel);
  sourceLabelRef.current = sourceLabel;
  const gameInfoRef = useRef(gameInfo);
  gameInfoRef.current = gameInfo;
  const liveStabilizerRef = useRef<StabilizerState>(INITIAL_STABILIZER);
  const directStabilizerRef = useRef<StabilizerState>(INITIAL_STABILIZER);
  const liveSeenBoardRef = useRef(false);
  const directSeenBoardRef = useRef(false);
  const livePreviousRef = useRef<SessionSnapshot | null>(null);
  const directPreviousRef = useRef<SessionSnapshot | null>(null);

  /**
   * Keep the refs in sync immediately: recognition can deliver another frame
   * before React has rendered the previous state update. Without this, the
   * next frame would read a stale FEN/history and could replay or wipe a move.
   */
  const commitHistory = (nextHistory: HistoryEntry[], nextIndex: number) => {
    historyRef.current = nextHistory;
    historyIndexRef.current = nextIndex;
    setHistory(nextHistory);
    setHistoryIndex(nextIndex);
  };

  const notify = useCallback((message: string, tone: "success" | "error" | "info" = "success") => {
    setToast({ message, tone });
    if (tone === "error") console.warn("[ChessCoach] " + message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (moveFeedbackTimer.current) window.clearTimeout(moveFeedbackTimer.current);
      liveRef.current?.stop();
      directRef.current?.stop();
      const pipWindow = directPipWindowRef.current;
      directPipWindowRef.current = null;
      if (pipWindow) closeDocumentPiPWindow(pipWindow);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = EngineManager.get().onStatus(setEngineStatus);
    return () => {
      unsubscribe();
    };
  }, []);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => {
    EngineManager.get().setResourceOptions({
      threads: settings.threads,
      hash: settings.hash,
    });
  }, [settings.threads, settings.hash]);
  useEffect(() => {
    scrollMainToTop();
  }, [view]);

  // Native iOS shell: listen to the SwiftUI tab bar / toolbar and report the
  // state the native chrome needs. The HTML application itself is unchanged;
  // only its desktop sidebar and top bar are hidden by the shell.
  useEffect(() => {
    if (!iosEmbed) return;
    document.documentElement.classList.add("ios-embed");

    const isView = (value: unknown): value is AppView =>
      value === "analyse" || value === "chesscom" || value === "moteurs" || value === "entrainement";

    const onNavigate = (event: Event) => {
      const target = (event as CustomEvent<unknown>).detail;
      if (!isView(target)) return;
      setView(target);
      setSettingsOpen(false);
      setGuideOpen(false);
      setFenEditorOpen(false);
      setMobileOpen(false);
      setSelectedSquare(null);
    };
    const onOpenSettings = () => {
      setSettingsOpen(true);
      setGuideOpen(false);
      setFenEditorOpen(false);
    };
    const onOpenGuide = () => {
      setGuideOpen(true);
      setSettingsOpen(false);
      setFenEditorOpen(false);
    };
    const onEscape = () => {
      setSettingsOpen(false);
      setGuideOpen(false);
      setFenEditorOpen(false);
      setSelectedSquare(null);
    };

    window.addEventListener("chesscoach:navigate", onNavigate);
    window.addEventListener("chesscoach:open-settings", onOpenSettings);
    window.addEventListener("chesscoach:open-guide", onOpenGuide);
    window.addEventListener("chesscoach:escape", onEscape);
    postToNative({ type: "ready" });

    return () => {
      window.removeEventListener("chesscoach:navigate", onNavigate);
      window.removeEventListener("chesscoach:open-settings", onOpenSettings);
      window.removeEventListener("chesscoach:open-guide", onOpenGuide);
      window.removeEventListener("chesscoach:escape", onEscape);
      document.documentElement.classList.remove("ios-embed");
    };
  }, [iosEmbed]);

  useEffect(() => {
    if (!iosEmbed) return;
    postToNative({
      type: "state",
      view,
      engine: {
        ready: engineStatus.ready,
        name: engineStatus.name,
        error: engineStatus.error,
        range: engineStatus.range ? { min: engineStatus.range.min, max: engineStatus.range.max } : null,
      },
      identity: chesscomIdentity
        ? {
            username: chesscomIdentity.username,
            name: chesscomIdentity.name ?? null,
            avatar: chesscomIdentity.avatar ?? null,
          }
        : null,
      overlays: {
        settings: settingsOpen,
        guide: guideOpen,
        fen: fenEditorOpen,
      },
    });
  }, [
    iosEmbed,
    view,
    engineStatus,
    chesscomIdentity,
    settingsOpen,
    guideOpen,
    fenEditorOpen,
  ]);

  // Refresh the persisted Chess.com avatar once on startup so the sidebar does
  // not keep a stale picture until the Chess.com tab is opened.
  useEffect(() => {
    const stored = loadChessComIdentity();
    if (!stored) return;
    const controller = new AbortController();
    new ChessComClient()
      .getPlayer(stored.username, controller.signal)
      .then((profile) => {
        const identity = identityFromProfile(profile);
        saveChessComIdentity(identity);
        setChesscomIdentity(identity);
      })
      .catch(() => {
        // Offline or API hiccup: keep the persisted pseudo and avatar.
      });
    return () => controller.abort();
  }, []);

  const handleChessComIdentity = useCallback((identity: ChessComIdentity) => {
    setChesscomIdentity(identity);
  }, []);

  const runAnalysis = useCallback(
    async (fen: string, options: { force?: boolean } = {}) => {
      const token = ++analysisToken.current;
      const manager = EngineManager.get();
      manager.cancel();
      const terminal = terminalPosition(fen);
      if (terminal) {
        setAnalysis(null);
        setAnalysisError(null);
        setAnalyzing(false);
        setProgress(0);
        notify(
          terminal === "checkmate"
            ? "Position déjà échec et mat : aucune analyse à lancer."
            : "Position déjà nulle : aucune analyse à lancer.",
          "info"
        );
        return;
      }
      const s = settingsRef.current;
      setAnalyzing(true);
      setAnalysisError(null);
      setProgress(3);
      try {
        const next = await manager.analyzePosition({
          fen,
          userElo: s.userElo,
          // The adapted move uses exactly the same Elo as the classification.
          adaptedElo: s.userElo,
          bestDepth: s.bestDepth,
          adaptedDepth: s.adaptedDepth,
          movetime: Math.max(200, Math.round(s.timeLimit * 1000)),
          multipv: s.multipv,
          force: options.force ?? false,
          onProgress: (value) => {
            if (token === analysisToken.current) setProgress(Math.max(3, Math.min(99, Math.round(value))));
          },
        });
        if (token !== analysisToken.current) return;
        setAnalysis(next);
        setProgress(100);
        if (settingsRef.current.engineSound) playEngineAnalysisSound();
      } catch (error) {
        if (error instanceof CancelledError || token !== analysisToken.current) return;
        const message = error instanceof Error ? error.message : "Analyse impossible.";
        setAnalysisError(message);
        notify(message, "error");
      } finally {
        if (token === analysisToken.current) {
          setAnalyzing(false);
          window.setTimeout(() => {
            if (token === analysisToken.current) setProgress(0);
          }, 260);
        }
      }
    },
    [notify]
  );

  const stopAnalysis = useCallback(() => {
    analysisToken.current += 1;
    EngineManager.get().cancel();
    setAnalyzing(false);
    setProgress(0);
    notify("Analyse arrêtée · recherche UCI interrompue proprement", "info");
  }, [notify]);

  // Automatic analysis: after every position change and after every setting
  // change that affects the search. Live capture always forces it, as required.
  useEffect(() => {
    const forced = liveForceRef.current;
    if (!settings.autoAnalyze && !forced) return;
    const timer = window.setTimeout(() => {
      liveForceRef.current = false;
      void runAnalysis(currentFen);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    currentFen,
    settings.autoAnalyze,
    settings.bestDepth,
    settings.adaptedDepth,
    settings.timeLimit,
    settings.multipv,
    settings.userElo,
    runAnalysis,
  ]);

  const classifyEntry = useCallback(
    (parentFen: string, uci: string, opponentError = false): Promise<Classification | null> => {
      const s = settingsRef.current;
      const key = classificationKey(parentFen, uci, s.userElo);
      const running = classificationInFlight.current.get(key);
      if (running) return running;

      const task = (async () => {
        try {
          const result = await EngineManager.get().classifyPlayedMove(
            parentFen,
            uci,
            s.userElo,
            Math.max(8, Math.round(s.bestDepth * 0.65)),
            Math.max(300, Math.min(Math.round(s.timeLimit * 1000), 1800)),
            { opponentError }
          );
          setClassifications((current) => ({ ...current, [key]: result.classification }));
          return result.classification;
        } catch (error) {
          if (!(error instanceof CancelledError)) {
            console.warn("[ChessCoach] classification impossible:", error);
          }
          return null;
        } finally {
          classificationInFlight.current.delete(key);
        }
      })();

      classificationInFlight.current.set(key, task);
      return task;
    },
    []
  );

  // Classify the move that led to the current position, even when the user
  // navigates an imported game move by move.
  useEffect(() => {
    if (historyIndex <= 0) return;
    const entry = history[historyIndex];
    const parent = history[historyIndex - 1];
    const uci = entryUci(entry);
    if (!uci || !parent) return;
    const key = classificationKey(parent.fen, uci, settings.userElo);
    if (classifications[key]) return;

    let cancelled = false;

    const run = async () => {
      // Miss detection needs the opponent's previous move to have been an
      // error. Wait for that classification instead of assuming it is ready.
      let opponentError = false;
      if (historyIndex >= 2) {
        const previous = history[historyIndex - 1];
        const previousParent = history[historyIndex - 2];
        const previousUci = entryUci(previous);
        if (previousUci) {
          const previousKey = classificationKey(previousParent.fen, previousUci, settings.userElo);
          let previousClassification: Classification | undefined = classifications[previousKey];
          if (!previousClassification) {
            previousClassification = (await classifyEntry(previousParent.fen, previousUci)) ?? undefined;
          }
          if (cancelled) return;
          // Any previous move that lost at least the mistake threshold counts
          // as an opponent error. This works even when that move was itself a
          // missed chance, whose label depends on the move before it.
          opponentError =
            previousClassification !== undefined &&
            previousClassification.key !== "book" &&
            previousClassification.pointsLost >= thresholdsForElo(settings.userElo).mistake;
        }
      }
      if (cancelled) return;
      await classifyEntry(parent.fen, uci, opponentError);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [history, historyIndex, classifications, settings.userElo, classifyEntry]);

  const clearMoveFeedback = useCallback(() => {
    if (moveFeedbackTimer.current) {
      window.clearTimeout(moveFeedbackTimer.current);
      moveFeedbackTimer.current = null;
    }
    setMoveFeedback(null);
    setPendingMoveFeedback(null);
  }, []);

  // Reveal the classification as soon as it is ready, then keep it on screen
  // for three seconds. The pending entry is created only for a move that is
  // neither the best move nor the adapted move.
  useEffect(() => {
    if (!pendingMoveFeedback) return;
    const classification = classifications[pendingMoveFeedback.key];
    if (!classification) return;
    setPendingMoveFeedback(null);
    setMoveFeedback({
      classification,
      san: pendingMoveFeedback.san,
      color: pendingMoveFeedback.color,
    });
    if (moveFeedbackTimer.current) window.clearTimeout(moveFeedbackTimer.current);
    moveFeedbackTimer.current = window.setTimeout(() => {
      setMoveFeedback(null);
      moveFeedbackTimer.current = null;
    }, 3000);
  }, [pendingMoveFeedback, classifications]);

  const updateUserElo = (elo: number) => {
    clearMoveFeedback();
    setSettings((current) => ({ ...current, userElo: clampElo(elo) }));
  };

  const navigateHistory = (index: number) => {
    clearMoveFeedback();
    const safeIndex = Math.max(0, Math.min(history.length - 1, index));
    historyIndexRef.current = safeIndex;
    setHistoryIndex(safeIndex);
    setSelectedSquare(null);
  };

  const appendMove = (
    move: { san: string; fen: string; from: string; to: string; uci: string; captured?: HistoryEntry["captured"]; color?: "w" | "b" },
    label = "Coups joués"
  ) => {
    const base = historyRef.current;
    const index = historyIndexRef.current;
    const parentFen = base[index]?.fen;
    const parentAnalysis = analysisRef.current;
    clearMoveFeedback();
    // Only flag the move when the recommendations for the position before it
    // are known and the move matches neither of them.
    if (
      parentFen &&
      parentAnalysis &&
      positionKey(parentAnalysis.fen) === positionKey(parentFen) &&
      !isRecommendedMove(move.uci, parentAnalysis)
    ) {
      setPendingMoveFeedback({
        key: classificationKey(parentFen, move.uci, settingsRef.current.userElo),
        san: move.san,
        color: move.color,
      });
    }
    const nextHistory = [
      ...base.slice(0, index + 1),
      {
        san: move.san,
        fen: move.fen,
        from: move.from,
        to: move.to,
        uci: move.uci,
        captured: move.captured,
        color: move.color,
      },
    ];
    commitHistory(nextHistory, nextHistory.length - 1);
    setSelectedSquare(null);
    setSourceLabel(label);
    setGameInfo((current) => ({ ...current, imported: current.imported }));
    // The classification effect runs after the history update and knows the
    // previous move's result, which is required to detect a missed chance.
  };

  const playMove = (from: string, to: string) => {
    const result = moveFromFen(currentFen, from, to);
    if (!result.ok || !result.fen) {
      notify(result.error ?? "Coup illégal.", "error");
      return;
    }
    appendMove({
      san: result.san ?? "",
      fen: result.fen,
      from: result.from ?? from,
      to: result.to ?? to,
      uci: result.uci ?? `${from}${to}`,
      captured: result.captured,
      color: currentTurn,
    });
  };

  const handleSquareClick = (square: string) => {
    let game: Chess;
    try {
      game = new Chess(currentFen);
    } catch {
      return;
    }

    if (!selectedSquare) {
      const moves = game.moves({ square: square as never, verbose: true });
      if (moves.length) setSelectedSquare(square);
      return;
    }

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    if (!targets.includes(square)) {
      const candidateMoves = game.moves({ square: square as never, verbose: true });
      setSelectedSquare(candidateMoves.length ? square : null);
      return;
    }

    playMove(selectedSquare, square);
  };

  const applyPosition = (fen: string, label = "Position personnalisée") => {
    const validation = validateFen(fen);
    if (!validation.ok || !validation.fen) {
      notify(validation.error ?? "FEN invalide.", "error");
      return;
    }
    const normalized = validation.fen;
    clearMoveFeedback();
    commitHistory([{ san: label, fen: normalized }], 0);
    setSelectedSquare(null);
    setSourceLabel(label);
    setGameInfo({ ...EMPTY_GAME, imported: false });
    setView("analyse");
  };

  const applyStableDecision = (
    decision: PositionDecision,
    label: "Live écran" | "Direct",
    previousRef: { current: SessionSnapshot | null }
  ): { fen: string; placement: string } | null => {
    const base = historyRef.current;
    const index = historyIndexRef.current;

    if (decision.kind === "move") {
      liveForceRef.current = true;
      if (index === base.length - 1) {
        appendMove(decision.move, label);
      } else {
        clearMoveFeedback();
        commitHistory([{ san: label, fen: decision.fen }], 0);
        setSelectedSquare(null);
        setSourceLabel(label);
        setGameInfo({ ...EMPTY_GAME, imported: false });
      }
      return { fen: decision.fen, placement: decision.placement };
    }

    if (decision.kind === "rollback") {
      const snapshot = decision.source === "previous" ? previousRef.current : null;
      const sourceHistory = decision.source === "previous" ? snapshot?.history : base;
      if (!sourceHistory) return null;
      if (decision.index < 0 || decision.index >= sourceHistory.length) return null;
      const entry = sourceHistory[decision.index];
      if (!entry) return null;
      liveForceRef.current = true;
      clearMoveFeedback();
      // Drop the transient positions after the restored one (a fake drag move
      // or a misread reset) instead of wiping the whole session.
      const nextHistory = sourceHistory.slice(0, decision.index + 1);
      commitHistory(nextHistory, nextHistory.length - 1);
      setSelectedSquare(null);
      if (snapshot) {
        setSourceLabel(snapshot.sourceLabel);
        setGameInfo(snapshot.gameInfo);
        previousRef.current = null;
      }
      return { fen: entry.fen, placement: decision.placement };
    }

    if (decision.kind === "resume") {
      const snapshot = previousRef.current;
      if (!snapshot) return null;
      const restored = snapshot.history.slice(0, decision.index + 1);
      if (!restored.length) return null;
      liveForceRef.current = true;
      clearMoveFeedback();
      // Continue the real session that the misread reset replaced, with the
      // move that was actually played on the board.
      const nextHistory: HistoryEntry[] = [
        ...restored,
        {
          san: decision.move.san,
          fen: decision.move.fen,
          from: decision.move.from,
          to: decision.move.to,
          uci: decision.move.uci,
          captured: decision.move.captured,
          color: decision.move.color,
        },
      ];
      commitHistory(nextHistory, nextHistory.length - 1);
      setSelectedSquare(null);
      setSourceLabel(label);
      setGameInfo(snapshot.gameInfo);
      previousRef.current = null;
      return { fen: decision.move.fen, placement: decision.placement };
    }

    if (decision.kind === "reset") {
      // Keep the replaced session: when an arrow or selection disappears and
      // the real position comes back, the move history can be restored.
      previousRef.current = {
        history: base,
        index,
        gameInfo: gameInfoRef.current,
        sourceLabel: sourceLabelRef.current,
      };
      liveForceRef.current = true;
      clearMoveFeedback();
      commitHistory([{ san: label, fen: decision.fen }], 0);
      setSelectedSquare(null);
      setSourceLabel(label);
      setGameInfo({ ...EMPTY_GAME, imported: false });
      return { fen: decision.fen, placement: decision.placement };
    }

    return null;
  };

  const handleLiveFrame = (frame: LiveFrame) => {
    const historyNow = historyRef.current;
    const indexNow = historyIndexRef.current;
    const currentFen = historyNow[indexNow]?.fen ?? START_FEN;
    const snapshot = livePreviousRef.current;
    const { state: nextState, decision } = observePosition(liveStabilizerRef.current, {
      currentFen,
      history: historyNow,
      historyIndex: indexNow,
      previous: snapshot ? { history: snapshot.history, index: snapshot.index } : null,
      observation: {
        ok: frame.result.ok,
        fen: frame.result.fen ?? null,
        lowConfidence: frame.result.lowConfidence,
      },
    });
    liveStabilizerRef.current = nextState;

    if (decision.kind === "unavailable") {
      const hidden = decision.searching || !liveSeenBoardRef.current;
      setLive((current) => ({
        ...current,
        frames: current.frames + 1,
        confidence: frame.result.confidence,
        lowConfidence: frame.result.lowConfidence,
        error: frame.result.error ?? "Échiquier non reconnu",
        fen: hidden ? null : currentFen,
        boardFen: hidden ? null : currentFen.split(" ")[0],
      }));
      return;
    }

    liveSeenBoardRef.current = true;
    let displayFen = decision.fen;
    let displayPlacement = decision.placement;
    if (
      decision.kind === "move" ||
      decision.kind === "rollback" ||
      decision.kind === "resume" ||
      decision.kind === "reset"
    ) {
      const applied = applyStableDecision(decision, "Live écran", livePreviousRef);
      if (applied) {
        displayFen = applied.fen;
        displayPlacement = applied.placement;
      } else {
        displayFen = currentFen;
        displayPlacement = currentFen.split(" ")[0];
      }
    }
    if (decision.kind !== "pending") {
      // Restore the orientation reference after the first accepted frame,
      // including when a manual orientation change invalidated it.
      liveRef.current?.setReferenceFen(displayFen);
    }
    setLive((current) => ({
      ...current,
      frames: current.frames + 1,
      confidence: frame.result.confidence,
      lowConfidence: frame.result.lowConfidence,
      error: null,
      fen: displayFen,
      boardFen: displayPlacement,
      orientation: decision.kind === "pending" ? current.orientation : frame.result.orientation,
    }));
  };
  liveHandlerRef.current = handleLiveFrame;

  const handleSetRecognitionOrientation = (mode: OrientationMode) => {
    setRecognitionOrientation(mode);
    // Keep the old, useful behaviour: choosing a manual orientation also flips
    // the analysis board. "Auto" leaves the display untouched.
    if (mode !== "auto") setOrientation(mode);
    // The current position may have been produced by the previous (possibly
    // wrong) mapping. Do not let it vote on the next auto-detection: the next
    // frame uses the home-rank heuristic, then its corrected FEN becomes the
    // new reference (restored by the frame handlers once accepted).
    liveRef.current?.setReferenceFen("");
    directRef.current?.setReferenceFen("");
    liveStabilizerRef.current = INITIAL_STABILIZER;
    directStabilizerRef.current = INITIAL_STABILIZER;
    livePreviousRef.current = null;
    directPreviousRef.current = null;
  };

  const handleSetRecognitionTurn = (turn: Color) => {
    const liveActive = Boolean(liveRef.current?.active);
    const directActive = Boolean(directRef.current?.isActive);
    const active = liveActive || directActive;
    const label = directActive && !liveActive ? "Direct" : "Live écran";
    if (active) {
      const current = historyRef.current[historyIndexRef.current];
      if (current && current.fen.split(" ")[1] !== turn) {
        const parts = current.fen.split(" ");
        parts[1] = turn;
        const validation = validateFen(parts.join(" "));
        if (!validation.ok || !validation.fen) {
          notify("Trait impossible : le roi adverse serait en échec.", "error");
          return;
        }
        const entry = { ...current, fen: validation.fen };
        // The move that led here is now described by the new side to move;
        // drop its metadata so classification cannot use a stale turn.
        delete entry.from;
        delete entry.to;
        delete entry.uci;
        delete entry.color;
        delete entry.captured;
        const nextHistory = [...historyRef.current.slice(0, historyIndexRef.current), entry];
        commitHistory(nextHistory, nextHistory.length - 1);
        liveForceRef.current = true;
        setSourceLabel(label);
      }
    }
    setRecognitionTurn(turn);
    liveRef.current?.setTurn(turn);
    directRef.current?.setTurn(turn);
    if (active) notify(`Trait aux ${turn === "w" ? "Blancs" : "Noirs"} appliqué`, "info");
  };

  const handleDirectFrame = (frame: DirectFrame) => {
    const { result } = frame;
    const historyNow = historyRef.current;
    const indexNow = historyIndexRef.current;
    const currentFen = historyNow[indexNow]?.fen ?? START_FEN;
    const snapshot = directPreviousRef.current;
    const { state: nextState, decision } = observePosition(directStabilizerRef.current, {
      currentFen,
      history: historyNow,
      historyIndex: indexNow,
      previous: snapshot ? { history: snapshot.history, index: snapshot.index } : null,
      observation: {
        ok: result.ok,
        fen: result.fen ?? null,
        lowConfidence: result.lowConfidence,
      },
    });
    directStabilizerRef.current = nextState;

    if (decision.kind === "unavailable") {
      // A single failed frame must not hide the last best move; the card
      // switches to « Recherche de l'échiquier… » after the grace period.
      const searching = decision.searching || !directSeenBoardRef.current;
      setDirect((current) => {
        if (!current.active) return current;
        return {
          ...current,
          confidence: result.confidence,
          lowConfidence: result.lowConfidence,
          error: result.error ?? current.error ?? null,
          phase: searching ? "searching" : current.phase === "preparing" ? "live" : current.phase,
          fen: searching ? null : currentFen,
          boardFen: searching ? null : currentFen.split(" ")[0],
        };
      });
      return;
    }

    directSeenBoardRef.current = true;
    let displayFen = decision.fen;
    let displayPlacement = decision.placement;
    if (
      decision.kind === "move" ||
      decision.kind === "rollback" ||
      decision.kind === "resume" ||
      decision.kind === "reset"
    ) {
      const applied = applyStableDecision(decision, "Direct", directPreviousRef);
      if (applied) {
        displayFen = applied.fen;
        displayPlacement = applied.placement;
      } else {
        displayFen = currentFen;
        displayPlacement = currentFen.split(" ")[0];
      }
    }
    if (decision.kind !== "pending") {
      directRef.current?.setReferenceFen(displayFen);
    }
    setDirect((current) => {
      if (!current.active) return current;
      return {
        ...current,
        confidence: result.confidence,
        lowConfidence: result.lowConfidence,
        error: null,
        phase: "live",
        fen: displayFen,
        boardFen: displayPlacement,
        orientation: decision.kind === "pending" ? current.orientation : result.orientation,
      };
    });
  };
  directHandlerRef.current = handleDirectFrame;

  const handleDirectPipClosed = useCallback(() => {
    directPipWindowRef.current = null;
    setDirectPipWindow(null);
    setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
  }, []);

  const releaseDirectPipWindow = useCallback(() => {
    directPipRequestRef.current += 1;
    const win = directPipWindowRef.current;
    directPipWindowRef.current = null;
    setDirectPipWindow(null);
    if (win) closeDocumentPiPWindow(win);
  }, []);

  const handleDirectNativeState = useCallback((state: NativeDirectState) => {
    setDirect((current) => {
      if (!current.active) return current;
      if (state.pip === "active") {
        return current.pip === "native" ? current : { ...current, pip: "native" };
      }
      if (state.pip === "suspended") {
        return current.pip === "suspended" ? current : { ...current, pip: "suspended" };
      }
      if (state.pip === "unavailable" || state.pip === "inactive") {
        return current.pip === "floating" ? current : { ...current, pip: "floating" };
      }
      return current;
    });
  }, []);

  const handleDirectEnded = useCallback(
    (reason: "stopped" | "failed", error?: string) => {
      directGenerationRef.current += 1;
      directRef.current = null;
      releaseDirectPipWindow();
      if (reason === "failed") {
        const message = error ?? "La diffusion directe s'est arrêtée.";
        setDirect({ ...EMPTY_DIRECT, phase: "error", error: message });
        notify(message, "error");
      } else {
        setDirect(EMPTY_DIRECT);
        notify("Diffusion directe arrêtée", "info");
      }
    },
    [notify, releaseDirectPipWindow]
  );

  const stopDirect = useCallback(() => {
    directGenerationRef.current += 1;
    const capture = directRef.current;
    directRef.current = null;
    capture?.stop();
    releaseDirectPipWindow();
    setDirect(EMPTY_DIRECT);
    notify("Direct arrêté", "info");
  }, [notify, releaseDirectPipWindow]);

  const reopenDirectPiP = useCallback(() => {
    if (!directRef.current?.isActive) return;
    if (!isDocumentPiPSupported()) {
      setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
      return;
    }
    directPipRequestRef.current += 1;
    const generation = directPipRequestRef.current;
    const promise = requestDocumentPiPWindow();
    if (!promise) {
      setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
      return;
    }
    void promise
      .then((win) => {
        if (generation !== directPipRequestRef.current || !directRef.current?.isActive) {
          closeDocumentPiPWindow(win);
          return;
        }
        directPipWindowRef.current = win;
        setDirectPipWindow(win);
        setDirect((current) => (current.active ? { ...current, pip: "document" } : current));
      })
      .catch(() => {
        if (generation !== directPipRequestRef.current) return;
        setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
      });
  }, []);

  const reclaimDirectPiP = useCallback(() => {
    if (!directRef.current?.isActive) return;
    if (isIOSNative() && hasNativeBridge()) {
      // Native reports active/inactive/suspended as the reclaim proceeds; once
      // native is active again the web card effect sends the current PNG.
      sendDirectReclaimPiP();
      return;
    }
    reopenDirectPiP();
  }, [reopenDirectPiP]);

  const startLive = async () => {
    if (liveRef.current?.active) return;
    if (directRef.current?.isActive) stopDirect();
    liveStabilizerRef.current = INITIAL_STABILIZER;
    liveSeenBoardRef.current = false;
    livePreviousRef.current = null;
    setLive({ ...EMPTY_LIVE, active: true });
    const capture = new LiveCapture({
      orientation: recognitionOrientation === "auto" ? orientation : recognitionOrientation,
      autoOrientation: recognitionOrientation === "auto",
      turn: recognitionTurn,
      referenceFen: currentFen,
      intervalMs: 500,
      onFrame: (frame) => liveHandlerRef.current(frame),
      onError: (message) => {
        setLive((current) => ({ ...current, error: message }));
        notify(message, "error");
      },
      onState: ({ active, fps }) => {
        setLive((current) => ({ ...current, active, fps }));
      },
    });
    liveRef.current = capture;
    try {
      await capture.start();
      if (liveRef.current !== capture) return;
      setLiveStream(capture.previewStream);
      notify(
        isIOSNative()
          ? "Caméra live démarrée · reconnaissance à 2 Hz"
          : "Capture écran démarrée · reconnaissance à 2 Hz",
        "info"
      );
    } catch (error) {
      if (liveRef.current !== capture) return;
      liveRef.current = null;
      setLiveStream(null);
      const message = error instanceof Error ? error.message : "Capture écran impossible.";
      setLive({ ...EMPTY_LIVE, error: message });
      notify(message, "error");
    }
  };

  const stopLive = () => {
    liveRef.current?.stop();
    liveRef.current = null;
    liveStabilizerRef.current = INITIAL_STABILIZER;
    liveSeenBoardRef.current = false;
    livePreviousRef.current = null;
    setLiveStream(null);
    setLive(EMPTY_LIVE);
    notify("Capture arrêtée", "info");
  };

  const startDirect = async () => {
    if (directRef.current?.isActive) return;
    if (liveRef.current?.active) stopLive();
    directStabilizerRef.current = INITIAL_STABILIZER;
    directSeenBoardRef.current = false;
    directPreviousRef.current = null;
    const generation = ++directGenerationRef.current;
    const nativeDirect = isIOSNative() && hasNativeBridge();
    setDirect({
      ...EMPTY_DIRECT,
      active: true,
      phase: "preparing",
      pip: nativeDirect ? "native" : isDocumentPiPSupported() ? "pending" : "floating",
    });
    const capture = new DirectCapture({
      orientation: recognitionOrientation === "auto" ? orientation : recognitionOrientation,
      autoOrientation: recognitionOrientation === "auto",
      turn: recognitionTurn,
      referenceFen: currentFen,
      intervalMs: 500,
      onFrame: (frame) => {
        if (generation === directGenerationRef.current) directHandlerRef.current(frame);
      },
      onError: (message) => {
        if (generation !== directGenerationRef.current) return;
        setDirect((current) => (current.active ? { ...current, error: message } : current));
        notify(message, "error");
      },
      onState: (state) => {
        if (generation !== directGenerationRef.current || !state.active) return;
        setDirect((current) => {
          if (!current.active) return current;
          // Per-frame capture state used to toggle "live"/"searching"; the
          // stabilizer now decides after the failure grace period.
          const phase =
            state.phase === "preparing"
              ? "preparing"
              : state.frames === 0 && state.phase === "searching"
              ? "searching"
              : current.phase;
          return { ...current, phase, fps: state.fps, frames: state.frames };
        });
      },
      onEnded: (reason, error) => {
        if (generation !== directGenerationRef.current) return;
        handleDirectEnded(reason, error);
      },
      onNativeState: (state) => {
        if (generation !== directGenerationRef.current) return;
        handleDirectNativeState(state);
      },
    });
    directRef.current = capture;
    let startPromise: Promise<void>;
    try {
      // On the web this calls getDisplayMedia synchronously, before the
      // Document PiP request below, so both share the click's user activation.
      startPromise = capture.start();
    } catch (error) {
      startPromise = Promise.reject(error);
    }
    if (!nativeDirect && isDocumentPiPSupported()) {
      directPipRequestRef.current += 1;
      const pipGeneration = directPipRequestRef.current;
      const pipPromise = requestDocumentPiPWindow();
      if (pipPromise) {
        void pipPromise
          .then((win) => {
            if (
              generation !== directGenerationRef.current ||
              pipGeneration !== directPipRequestRef.current
            ) {
              closeDocumentPiPWindow(win);
              return;
            }
            directPipWindowRef.current = win;
            setDirectPipWindow(win);
            setDirect((current) => (current.active ? { ...current, pip: "document" } : current));
          })
          .catch(() => {
            if (
              generation !== directGenerationRef.current ||
              pipGeneration !== directPipRequestRef.current
            ) {
              return;
            }
            setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
          });
      } else {
        setDirect((current) => (current.active ? { ...current, pip: "floating" } : current));
      }
    }
    try {
      await startPromise;
    } catch (error) {
      if (generation !== directGenerationRef.current) return;
      directGenerationRef.current += 1;
      directRef.current = null;
      releaseDirectPipWindow();
      const message = error instanceof Error ? error.message : "Capture d'écran impossible.";
      setDirect({ ...EMPTY_DIRECT, phase: "error", error: message });
      notify(message, "error");
      return;
    }
    if (generation !== directGenerationRef.current) return;
    notify(
      nativeDirect
        ? "Direct prêt · choisissez ChessCoach dans la feuille de diffusion"
        : "Capture directe démarrée · reconnaissance à 2 Hz",
      "info"
    );
  };

  // Keep every running capture in sync with the recognition controls. The
  // orientation used to flip only the preview, while LiveCapture kept its
  // initial White-bottom mapping and recognized every Black-bottom board
  // upside down.
  useEffect(() => {
    const apply = (capture: LiveCapture | DirectCapture | null) => {
      if (!capture) return;
      if (recognitionOrientation === "auto") {
        capture.setAutoOrientation(true);
      } else {
        capture.setAutoOrientation(false);
        capture.setOrientation(recognitionOrientation);
      }
    };
    apply(liveRef.current);
    apply(directRef.current);
  }, [recognitionOrientation]);

  useEffect(() => {
    liveRef.current?.setReferenceFen(currentFen);
    directRef.current?.setReferenceFen(currentFen);
    // Keep the displayed recognized position canonical: the recognizer cannot
    // infer the turn, castling rights or en-passant square, so when its
    // placement is the board shown by the analyser, display the analyser's FEN.
    setLive((current) =>
      current.fen && current.fen !== currentFen && samePlacement(current.fen, currentFen)
        ? { ...current, fen: currentFen, boardFen: currentFen.split(" ")[0] }
        : current
    );
    setDirect((current) =>
      current.fen && current.fen !== currentFen && samePlacement(current.fen, currentFen)
        ? { ...current, fen: currentFen, boardFen: currentFen.split(" ")[0] }
        : current
    );
  }, [currentFen]);

  useEffect(() => {
    liveRef.current?.setTurn(currentTurn);
    directRef.current?.setTurn(currentTurn);
    setRecognitionTurn(currentTurn);
  }, [currentTurn]);

  // Stop path safety net: when Direct becomes inactive, its browser PiP
  // window must not linger. (The normal stop/ended handlers already close it.)
  useEffect(() => {
    if (direct.active) return;
    const win = directPipWindowRef.current;
    if (!win) return;
    directPipRequestRef.current += 1;
    directPipWindowRef.current = null;
    setDirectPipWindow(null);
    closeDocumentPiPWindow(win);
  }, [direct.active]);

  const applySettings = (next: AppSettings) => {
    clearMoveFeedback();
    settingsRef.current = next;
    setSettings(next);
    setShowArrows(next.showArrows);
    notify("Préférences enregistrées");
  };

  const testEngine = async (): Promise<EngineSelfTest> => {
    return EngineManager.get().testEngine(10);
  };

  const clearEngineCache = () => {
    EngineManager.get().clearCache();
    notify("Cache moteur vidé", "info");
  };

  const clearGames = () => {
    setGames([]);
    saveGames([]);
    notify("Parties importées effacées", "info");
  };

  const clearTraining = () => {
    try {
      localStorage.removeItem(TRAINING_KEY);
    } catch {
      // ignore
    }
    // TrainingView is still mounted behind the Preferences modal: remount it
    // so the displayed counters reload from the now-empty storage.
    setTrainingRevision((current) => current + 1);
    notify("Statistiques d'entraînement effacées", "info");
  };

  const historyView = useMemo(() => {
    return history.map((entry, index) => {
      if (index === 0) return entry;
      const uci = entryUci(entry);
      const parent = history[index - 1];
      if (!uci || !parent) return entry;
      const classification = classifications[classificationKey(parent.fen, uci, settings.userElo)];
      return classification ? { ...entry, classification } : entry;
    });
  }, [history, classifications, settings.userElo]);

  const playedClassification = historyIndex > 0 ? historyView[historyIndex]?.classification ?? null : null;
  const analysisView = useMemo(
    () =>
      // Only ever show an analysis for the position it was computed on: a
      // cancelled or still running search must not paint the previous verdict
      // on the board the user is looking at.
      analysis && positionKey(analysis.fen) === positionKey(currentFen)
        ? { ...analysis, playedClassification: playedClassification ?? analysis.playedClassification }
        : null,
    [analysis, currentFen, playedClassification]
  );

  const directCard = useMemo(
    () =>
      buildDirectCard({
        active: direct.active,
        phase: direct.phase,
        fen: direct.fen,
        analysis: analysisView,
        error: direct.error,
      }),
    [direct.active, direct.phase, direct.fen, direct.error, analysisView]
  );

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // The Chess.com tab owns its review shortcuts; do not navigate the
      // hidden position analysis behind it.
      if (view !== "analyse") return;
      // A modal owns the keyboard while it is open.
      if (settingsOpen || guideOpen || fenEditorOpen) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        if (analyzing) stopAnalysis();
        else void runAnalysis(currentFen, { force: true });
        return;
      }
      if (typing) return;
      // Browser shortcuts such as Ctrl/Cmd+F must not flip the board.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key.toLowerCase() === "f") {
        setOrientation((current) => (current === "w" ? "b" : "w"));
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigateHistory(historyIndex - 1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigateHistory(historyIndex + 1);
      }
      if (event.key === "Escape") {
        setSelectedSquare(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const renderView = () => {
    if (view === "analyse") {
      return (
        <AnalyzeView
          analysis={analysisView}
          analysisError={analysisError}
          engineStatus={engineStatus}
          settings={settings}
          analyzing={analyzing}
          progress={progress}
          sourceTab={sourceTab}
          setSourceTab={setSourceTab}
          currentFen={currentFen}
          sourceLabel={sourceLabel}
          headerOpening={gameInfo.event || sourceLabel}
          headerPhase={positionLabel(currentFen)}
          fullmove={currentFullmove}
          lastMove={
            history[historyIndex]?.from && history[historyIndex]?.to
              ? { from: history[historyIndex].from, to: history[historyIndex].to }
              : null
          }
          playedClassification={playedClassification}
          playedSan={historyIndex > 0 ? history[historyIndex]?.san ?? null : null}
          moveFeedback={moveFeedback}
          orientation={orientation}
          showArrows={showArrows}
          selectedSquare={selectedSquare}
          targets={targets}
          history={historyView}
          historyIndex={historyIndex}
          gameInfo={gameInfo}
          live={live}
          liveStream={liveStream}
          direct={direct}
          onSquareClick={handleSquareClick}
          onPieceDrop={playMove}
          onNavigateHistory={navigateHistory}
          onFlip={() => setOrientation((current) => (current === "w" ? "b" : "w"))}
          recognitionOrientation={recognitionOrientation}
          onSetRecognitionOrientation={handleSetRecognitionOrientation}
          recognitionTurn={recognitionTurn}
          onSetRecognitionTurn={handleSetRecognitionTurn}
          onToggleArrows={() => setShowArrows((current) => !current)}
          onEditFen={() => setFenEditorOpen(true)}
          onApplyPosition={applyPosition}
          onStartLive={() => void startLive()}
          onStopLive={stopLive}
          onStartDirect={() => void startDirect()}
          onStopDirect={stopDirect}
          onReopenDirectPiP={reopenDirectPiP}
          onReclaimDirectPiP={reclaimDirectPiP}
          onAnalyze={() => void runAnalysis(currentFen, { force: true })}
          onStop={stopAnalysis}
          onUserEloChange={updateUserElo}
          onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
          onNotify={notify}
        />
      );
    }
    if (view === "chesscom") {
      return (
        <ChessComView
          settings={settings}
          onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
          onNotify={notify}
          onIdentityChange={handleChessComIdentity}
        />
      );
    }
    if (view === "moteurs") {
      return (
        <EnginesView
          status={engineStatus}
          onTest={testEngine}
          onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
          onNotify={notify}
        />
      );
    }
    return (
      <TrainingView
        key={trainingRevision}
        userElo={settings.userElo}
        settings={settings}
        currentFen={currentFen}
        currentLabel={sourceLabel}
        games={games}
        identity={chesscomIdentity}
        onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
        onOpenChessCom={() => setView("chesscom")}
        onAnalyzePosition={(fen, label) => {
          applyPosition(fen, label);
          setView("analyse");
        }}
        onUserEloChange={updateUserElo}
        onNotify={notify}
      />
    );
  };

  return (
    <div className={`app-bg flex h-screen overflow-hidden text-[#edf2ef] ${settings.animations ? "" : "no-animations"}`}>
      {!iosEmbed && (
        <Sidebar
          view={view}
          onNavigate={setView}
          onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
          onOpenGuide={() => { setGuideOpen(true); setSettingsOpen(false); }}
          userElo={settings.userElo}
          threads={settings.threads}
          engineStatus={engineStatus}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
          identity={chesscomIdentity}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {!iosEmbed && (
          <Topbar
            view={view}
            engineStatus={engineStatus}
            settings={settings}
            onOpenSettings={() => { setSettingsOpen(true); setGuideOpen(false); }}
            onOpenGuide={() => { setGuideOpen(true); setSettingsOpen(false); }}
            onOpenMobile={() => setMobileOpen(true)}
            onNavigate={setView}
          />
        )}
        <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 z-50 focus:ring-2 focus:ring-[#64e5a4] focus:bg-[#0d1418] px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white">
          Aller au contenu principal
        </a>
        <main id="main-content" className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4 sm:py-3.5 xl:px-5">
          <div className="mx-auto w-full max-w-[1560px]">{renderView()}</div>
        </main>
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        engineStatus={engineStatus}
        onClose={() => setSettingsOpen(false)}
        onApply={applySettings}
        onClearCache={clearEngineCache}
        onClearGames={clearGames}
        onClearTraining={clearTraining}
        onNotify={notify}
      />
      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <FenEditorModal
        open={fenEditorOpen}
        currentFen={currentFen}
        onClose={() => setFenEditorOpen(false)}
        onApplyPosition={applyPosition}
        onNotify={notify}
      />

      <DirectPiP
        active={direct.active}
        mode={direct.pip}
        card={directCard}
        pipWindow={directPipWindow}
        onDocumentClosed={handleDirectPipClosed}
      />

      {toast && (
        <div
          className={`animate-fade-up fixed bottom-4 right-4 z-[70] flex max-w-[340px] items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[11px] leading-relaxed shadow-[0_18px_50px_rgba(0,0,0,0.45)] ${
            toast.tone === "error"
              ? "border-[#663c39] bg-[#241614] text-[#f3b4b0]"
              : toast.tone === "info"
              ? "border-[#34464e] bg-[#111b20] text-[#b4c8d0]"
              : "border-[#345a45] bg-[#12231b] text-[#b9e9cf]"
          }`}
          role="status"
        >
          {toast.tone === "error" ? (
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
          ) : toast.tone === "info" ? (
            <Info size={15} className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button onClick={() => setToast(null)} className="mt-0.5 shrink-0 opacity-60 hover:opacity-100" aria-label="Fermer la notification">
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  );
}
