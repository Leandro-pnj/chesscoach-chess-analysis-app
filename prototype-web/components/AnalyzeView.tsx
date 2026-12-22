import { CircleStop, Clock3, History, Settings2, Sparkles } from "lucide-react";
import type { Analysis, Color, HistoryEntry, PlayedMoveFeedback } from "../lib/chess";
import type { Classification } from "../lib/engine/classify";
import type { EngineStatus } from "../lib/engine/manager";
import type { AppSettings } from "../lib/settings";
import type { GameInfo } from "../lib/game";
import type { OrientationMode, SourceTab } from "../types";
import type { LiveUiState } from "../lib/live/types";
import type { DirectUiState } from "../lib/direct/types";
import AnalysisPanel from "./AnalysisPanel";
import BoardArea from "./BoardArea";
import SourcePanel from "./SourcePanel";
import { Tag } from "./ui";

interface AnalyzeViewProps {
  analysis: Analysis | null;
  analysisError: string | null;
  engineStatus: EngineStatus;
  settings: AppSettings;
  analyzing: boolean;
  progress: number;
  sourceTab: SourceTab;
  setSourceTab: (tab: SourceTab) => void;
  currentFen: string;
  sourceLabel: string;
  headerOpening: string;
  headerPhase: string;
  fullmove: number;
  lastMove: { from?: string; to?: string } | null;
  playedClassification: Classification | null;
  playedSan: string | null;
  moveFeedback: PlayedMoveFeedback | null;
  orientation: Color;
  showArrows: boolean;
  selectedSquare: string | null;
  targets: string[];
  history: HistoryEntry[];
  historyIndex: number;
  gameInfo: GameInfo;
  live: LiveUiState;
  /** Camera stream on iOS (screen capture is unavailable in WKWebView). */
  liveStream?: MediaStream | null;
  direct: DirectUiState;
  onSquareClick: (square: string) => void;
  onPieceDrop: (from: string, to: string) => void;
  onNavigateHistory: (index: number) => void;
  onFlip: () => void;
  recognitionOrientation: OrientationMode;
  onSetRecognitionOrientation: (mode: OrientationMode) => void;
  recognitionTurn: Color;
  onSetRecognitionTurn: (turn: Color) => void;
  onToggleArrows: () => void;
  onApplyPosition: (fen: string, label?: string) => void;
  /** Opens the FEN editor with the current position pre-filled. */
  onEditFen: () => void;
  onStartLive: () => void;
  onStopLive: () => void;
  onStartDirect: () => void;
  onStopDirect: () => void;
  onReopenDirectPiP: () => void;
  onReclaimDirectPiP: () => void;
  onAnalyze: () => void;
  onStop: () => void;
  onUserEloChange: (elo: number) => void;
  onOpenSettings: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}

export default function AnalyzeView({
  analysis,
  analysisError,
  engineStatus,
  settings,
  analyzing,
  progress,
  sourceTab,
  setSourceTab,
  currentFen,
  sourceLabel,
  headerOpening,
  headerPhase,
  fullmove,
  lastMove,
  playedClassification,
  playedSan,
  moveFeedback,
  orientation,
  showArrows,
  selectedSquare,
  targets,
  history,
  historyIndex,
  gameInfo,
  live,
  liveStream,
  direct,
  onSquareClick,
  onPieceDrop,
  onNavigateHistory,
  onFlip,
  recognitionOrientation,
  onSetRecognitionOrientation,
  recognitionTurn,
  onSetRecognitionTurn,
  onToggleArrows,
  onApplyPosition,
  onEditFen,
  onStartLive,
  onStopLive,
  onStartDirect,
  onStopDirect,
  onReopenDirectPiP,
  onReclaimDirectPiP,
  onAnalyze,
  onStop,
  onUserEloChange,
  onOpenSettings,
  onNotify,
}: AnalyzeViewProps) {
  return (
    <div className="animate-fade-in">
      <div className="mb-3.5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-extrabold text-[#7d9187]">
              Session d'analyse
            </span>
            <span className="h-px w-5 bg-[#2b3933]" />
            <Tag tone="neutral" dot className="!border-[#29363d] !bg-transparent !py-0 !text-[9.5px]">
              {sourceLabel}
            </Tag>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <h1 className="text-[23px] font-bold tracking-[-0.035em] text-[#f0f5f2] sm:text-[25px]">
              Analyse de position
            </h1>
            <span className="hidden text-[10.5px] text-[#697d72] sm:inline">
              {headerOpening} <span className="mx-1 text-[#3d5047]">·</span> {headerPhase}
              <span className="mx-1 text-[#3d5047]">·</span> coup {fullmove}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={onOpenSettings}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#2a373d] bg-[#11191d] text-[#81938a] transition hover:border-[#394b52] hover:text-[#d0ddd7]"
            aria-label="Paramètres d'analyse"
          >
            <Settings2 size={14} />
          </button>
          {analyzing ? (
            <button
              onClick={onStop}
              className="flex h-[34px] items-center gap-1.5 rounded-lg border border-[#6b3c39] bg-[#271816] px-3.5 text-[11px] font-bold text-[#f5a5a0] transition hover:bg-[#33201e]"
            >
              <CircleStop size={13} />
              Stop
            </button>
          ) : (
            <button
              onClick={onAnalyze}
              className="btn-primary flex h-[34px] items-center gap-1.5 rounded-lg px-3.5 text-[11px] font-extrabold"
            >
              <Sparkles size={13} />
              Analyser
              <span className="ml-1 hidden rounded border border-[#0f4934]/40 bg-[#0c3c2b]/15 px-1 py-0.5 font-mono text-[9.5px] font-semibold text-[#124a35] sm:inline">
                Ctrl ↵
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(402px,458px)]">
        <div className="flex min-w-0 flex-col gap-3">
          <SourcePanel
            activeTab={sourceTab}
            setActiveTab={setSourceTab}
            currentFen={currentFen}
            orientation={orientation}
            recognitionOrientation={recognitionOrientation}
            onSetRecognitionOrientation={onSetRecognitionOrientation}
            recognitionTurn={recognitionTurn}
            onSetRecognitionTurn={onSetRecognitionTurn}
            onApplyPosition={onApplyPosition}
            live={live}
            liveStream={liveStream}
            direct={direct}
            onStartLive={onStartLive}
            onStopLive={onStopLive}
            onStartDirect={onStartDirect}
            onStopDirect={onStopDirect}
            onReopenDirectPiP={onReopenDirectPiP}
            onReclaimDirectPiP={onReclaimDirectPiP}
            onNotify={onNotify}
          />
          <BoardArea
            fen={currentFen}
            analysis={analysis}
            game={gameInfo}
            classification={playedClassification}
            moveFeedback={moveFeedback}
            orientation={orientation}
            userColor={settings.userColor}
            onFlip={onFlip}
            selectedSquare={selectedSquare}
            targets={targets}
            onSquareClick={onSquareClick}
            onPieceDrop={onPieceDrop}
            showArrows={showArrows}
            showCoordinates={settings.showCoordinates}
            onToggleArrows={onToggleArrows}
            history={history}
            historyIndex={historyIndex}
            onNavigateHistory={onNavigateHistory}
            onNotify={onNotify}
            onEditFen={onEditFen}
            sourceLabel={sourceLabel}
            lastMove={lastMove}
            animationsEnabled={settings.animations}
          />
          <div className="hidden items-center justify-between rounded-lg border border-[#1e2a2f] bg-[#0b1215]/80 px-3 py-1.5 text-[9px] text-[#7d9187] xl:flex">
            <span className="flex items-center gap-1.5">
              <History size={10} />
              Navigation coup par coup · glissez une pièce ou cliquez pour jouer un coup
            </span>
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <Clock3 size={9} /> {settings.timeLimit.toFixed(1)} s / coup
              </span>
              <span className="font-mono">Ctrl</span>
              <span>+</span>
              <span className="font-mono">↵</span>
              <span className="text-[#42544b]">analyser</span>
            </span>
          </div>
        </div>

        <AnalysisPanel
          analysis={analysis}
          analysisError={analysisError}
          engineStatus={engineStatus}
          settings={settings}
          analyzing={analyzing}
          progress={progress}
          playedSan={playedSan ?? undefined}
          onAnalyze={onAnalyze}
          onStop={onStop}
          onUserEloChange={onUserEloChange}
          onOpenSettings={onOpenSettings}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
}
