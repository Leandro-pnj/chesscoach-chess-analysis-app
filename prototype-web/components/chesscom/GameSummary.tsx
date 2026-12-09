import {
  ArrowLeft,
  BarChart3,
  Clock3,
  LoaderCircle,
  Play,
  RotateCcw,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import type { Color } from "../../lib/chess";
import {
  classificationFor,
  type Classification,
  type ClassificationKey,
} from "../../lib/engine/classify";
import {
  CLASSIFICATION_ORDER,
  formatGameDate,
  timeClassLabel,
} from "../../lib/chesscom/format";
import type {
  ChessComProfile,
  GameReview,
  ParsedChessComGame,
} from "../../lib/chesscom/types";
import ChessBoard from "../ChessBoard";
import { ClassificationGlyph } from "../ClassificationBadge";
import { ChessMark, Progress } from "../ui";
import CoachAvatar from "./CoachAvatar";
import EvalGraph from "./EvalGraph";
import ReviewEvalBar from "./EvalBar";
import { PlayerChip, PlayerStrip } from "./PlayerStrip";

export type SummaryAnalysisState = "idle" | "running" | "error" | "done";

interface GameSummaryProps {
  parsed: ParsedChessComGame;
  profiles: Record<string, ChessComProfile>;
  userColor: Color;
  review: GameReview | null;
  analysisState: SummaryAnalysisState;
  progress: number;
  progressLabel: string;
  analysisError: string | null;
  onStart: () => void;
  onCancel: () => void;
  onOpenReview: (ply?: number) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

function profileFor(
  profiles: Record<string, ChessComProfile>,
  name: string
): ChessComProfile | undefined {
  return profiles[name.toLowerCase()];
}

function ClassificationIcon({ classification }: { classification: Classification }) {
  return (
    <span
      className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-white shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
      style={{ backgroundColor: classification.iconBg }}
      title={`${classification.label} · ${classification.detail}`}
    >
      <ClassificationGlyph classification={classification} size={9} />
    </span>
  );
}

function SummaryRow({
  label,
  white,
  black,
  icon,
  strong = false,
  boxed = false,
}: {
  label: string;
  white: string | number;
  black: string | number;
  icon?: Classification;
  strong?: boolean;
  boxed?: boolean;
}) {
  const cellClass = boxed
    ? "mx-auto flex min-w-[48px] items-center justify-center rounded-[3px] bg-[#f1f0e6] px-1.5 py-1 font-mono text-[10px] font-extrabold text-[#1c221f]"
    : `text-center font-mono text-[10px] ${strong ? "font-bold text-[#e7f1eb]" : "text-[#b8c5be]"}`;
  return (
    <div className="grid grid-cols-[82px_minmax(0,1fr)_28px_minmax(0,1fr)] items-center gap-x-1.5 border-b border-[#242e29] py-[7px] last:border-b-0">
      <span className={`text-[9.5px] leading-tight ${strong ? "font-bold text-[#dce8e1]" : "text-[#93a39a]"}`}>
        {label}
      </span>
      <span className={cellClass}>{white}</span>
      <span className="flex justify-center">{icon ? <ClassificationIcon classification={icon} /> : null}</span>
      <span className={cellClass}>{black}</span>
    </div>
  );
}

export default function GameSummary({
  parsed,
  profiles,
  userColor,
  review,
  analysisState,
  progress,
  progressLabel,
  analysisError,
  onStart,
  onCancel,
  onOpenReview,
  onBack,
  onOpenSettings,
}: GameSummaryProps) {
  const topColor: Color = userColor === "w" ? "b" : "w";
  const whiteProfile = profileFor(profiles, parsed.game.white.username);
  const blackProfile = profileFor(profiles, parsed.game.black.username);
  const topProfile = topColor === "w" ? whiteProfile : blackProfile;
  const bottomProfile = userColor === "w" ? whiteProfile : blackProfile;
  const whiteStats = review?.white;
  const blackStats = review?.black;
  const notable = review
    ? review.moves
        .filter((move) =>
          ["brilliant", "great", "inaccuracy", "mistake", "blunder", "missed"].includes(
            move.classification.key
          )
        )
        .map((move) => move.ply)
    : [];
  const precision = (value?: number) =>
    value === undefined ? "—" : `${value.toFixed(1).replace(".", ",")} %`;
  const ranking = (value?: number) => (value === undefined ? "—" : `${value}`);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_405px]">
      <section className="panel flex min-h-0 flex-col justify-center rounded-xl px-3 py-2">
        <div className="mx-auto flex w-full flex-col justify-center" style={{ maxWidth: "min(100%, 720px)" }}>
          <PlayerStrip
            color={topColor}
            name={topColor === "w" ? parsed.info.white : parsed.info.black}
            rating={topColor === "w" ? parsed.info.whiteElo : parsed.info.blackElo}
            countryCode={topProfile?.countryCode}
            avatar={topProfile?.avatar}
            clock={parsed.initialClock[topColor]}
            showClock={parsed.hasClocks}
            active={false}
            isYou={topColor === userColor}
          />
          <div className="flex items-stretch gap-2">
            <ReviewEvalBar
                cp={review?.evalSeries[0]?.cp ?? null}
                mate={review?.evalSeries[0]?.mate}
                bottomColor={userColor}
                className="py-0.5"
              />
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={parsed.history[0]?.fen ?? ""}
                orientation={userColor}
                interactive={false}
                showArrows={false}
                showCoordinates
              />
            </div>
          </div>
          <PlayerStrip
            color={userColor}
            name={userColor === "w" ? parsed.info.white : parsed.info.black}
            rating={userColor === "w" ? parsed.info.whiteElo : parsed.info.blackElo}
            countryCode={bottomProfile?.countryCode}
            avatar={bottomProfile?.avatar}
            clock={parsed.initialClock[userColor]}
            showClock={parsed.hasClocks}
            active={false}
            isYou
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1f2a25] pt-1.5 text-[9px] text-[#788980]">
            <span className="flex items-center gap-1">
              <Clock3 size={9} className="text-[#5d8a72]" />
              {timeClassLabel(parsed.game.timeClass)}
            </span>
            <span>{formatGameDate(parsed.game.endTime ?? parsed.game.startTime)}</span>
            {parsed.openingName && <span className="truncate">Ouverture : {parsed.openingName}</span>}
          </div>
        </div>
      </section>

      <aside className="panel flex min-h-0 flex-col overflow-hidden rounded-xl border-[#27312c] bg-[#121817] xl:h-[calc(100vh-92px)]">
        <header className="flex h-[48px] shrink-0 items-center gap-2 border-b border-[#242e29] px-3">
          <button
            onClick={onBack}
            className="focus-ring rounded-md p-1.5 text-[#9caaa2] transition hover:bg-white/[0.05] hover:text-white"
            aria-label="Retour à la liste des parties"
            title="Retour"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="flex items-center gap-1.5">
            <ChessMark size={20} />
            <span className="text-[12px] font-bold tracking-[-0.01em] text-[#eef5f0]">Bilan</span>
          </div>
          <div className="ml-auto flex items-center gap-1">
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
            <div className="relative flex-1 rounded-xl bg-[#f4f2e9] px-3 py-2.5 text-[#1d2420] shadow-[0_8px_22px_rgba(0,0,0,0.28)]">
              <span className="absolute -left-1 top-4 h-3 w-3 rotate-45 rounded-[2px] bg-[#f4f2e9]" />
              <p className="relative text-[11px] font-medium leading-[1.55]">
                Passons en revue quelques moments clés de votre partie.
              </p>
              {review && (
                <p className="relative mt-1 text-[9.5px] leading-relaxed text-[#68746d]">
                  Bilan prêt : {precision(whiteStats?.accuracy)} pour les Blancs,{" "}
                  {precision(blackStats?.accuracy)} pour les Noirs.
                </p>
              )}
            </div>
          </div>

          <div className="mt-3">
            <EvalGraph
              series={review?.evalSeries ?? []}
              currentPly={review ? Math.max(0, review.evalSeries.length - 1) : 0}
              keyPlies={notable}
              onSeek={review ? (ply) => onOpenReview(ply) : undefined}
              labelForPly={
                review
                  ? (ply) => {
                      if (ply <= 0) return "Position initiale";
                      const move = review.moves[ply - 1];
                      if (!move) return `Coup ${Math.ceil(ply / 2)}`;
                      return `${Math.ceil(move.ply / 2)}${move.color === "w" ? "." : "..."} ${move.san}`;
                    }
                  : undefined
              }
              placeholder={!review}
              height={62}
              showCursor={false}
            />
          </div>

          <div className="mt-2.5">
            <div className="grid grid-cols-[82px_minmax(0,1fr)_28px_minmax(0,1fr)] items-center gap-x-1.5 pb-1.5">
              <span className="text-[9.5px] font-semibold text-[#8d9d94]">Joueurs</span>
              <PlayerChip
                name={parsed.info.white}
                rating={parsed.info.whiteElo}
                countryCode={whiteProfile?.countryCode}
                avatar={whiteProfile?.avatar}
                isYou={userColor === "w"}
                active={userColor === "w"}
              />
              <span />
              <PlayerChip
                name={parsed.info.black}
                rating={parsed.info.blackElo}
                countryCode={blackProfile?.countryCode}
                avatar={blackProfile?.avatar}
                isYou={userColor === "b"}
                active={userColor === "b"}
              />
            </div>

            <SummaryRow
              label="Précision"
              white={precision(whiteStats?.accuracy)}
              black={precision(blackStats?.accuracy)}
              icon={classificationFor("best")}
              strong
            />
            {CLASSIFICATION_ORDER.map((key: ClassificationKey) => {
              const classification = classificationFor(key);
              return (
                <SummaryRow
                  key={key}
                  label={classification.label}
                  white={whiteStats ? whiteStats.counts[key] : "—"}
                  black={blackStats ? blackStats.counts[key] : "—"}
                  icon={classification}
                />
              );
            })}
            <SummaryRow
              label="Classement de la partie"
              white={ranking(whiteStats?.estimatedElo)}
              black={ranking(blackStats?.estimatedElo)}
              boxed
            />
          </div>

          <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-[#2a3530] bg-[#0e1412] px-2.5 py-2 text-[10px] leading-relaxed text-[#77877e]">
            <Sparkles size={11} className="mt-0.5 shrink-0 text-[#5f9d7d]" />
            <span>
              La précision suit la formule Chess.com et l'Elo estimé est une approximation, pas un classement
              officiel.
            </span>
          </div>
        </div>

        <div className="shrink-0 border-t border-[#242e29] bg-[#0f1513] px-3 py-2.5">
          {analysisState === "running" ? (
            <div className="rounded-lg border border-[#2c3b33] bg-[#111914] p-2.5">
              <div className="flex items-center justify-between gap-2 text-[9px]">
                <span className="flex min-w-0 items-center gap-1.5 text-[#a9c5b6]">
                  <LoaderCircle size={11} className="animate-spin text-[#65e6a4]" />
                  <span className="truncate">{progressLabel}</span>
                </span>
                <span className="font-mono font-semibold text-[#d9e8df]">
                  {Math.round(Math.max(0, Math.min(1, progress)) * 100)} %
                </span>
              </div>
              <Progress value={progress * 100} label="Progression de l'analyse" />
              <button
                onClick={onCancel}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-[#3a3f3c] bg-[#1a211e] py-1.5 text-[9.5px] font-semibold text-[#c4d0c9] transition hover:bg-[#232c27]"
              >
                <X size={11} /> Annuler l'analyse
              </button>
            </div>
          ) : analysisState === "error" ? (
            <div className="rounded-lg border border-[#553633] bg-[#1d1413] p-2.5">
              <p className="text-[9px] leading-relaxed text-[#e7aaa5]">
                {analysisError ?? "L'analyse a échoué. Réessayez."}
              </p>
              <button
                onClick={onStart}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-[#2f6f52] py-1.5 text-[9.5px] font-bold text-white transition hover:bg-[#388664]"
              >
                <RotateCcw size={11} /> Réessayer
              </button>
            </div>
          ) : review ? (
            <div className="space-y-1.5">
              <button
                onClick={() => onOpenReview(1)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#57d795] py-2.5 text-[12px] font-extrabold text-[#102014]  transition hover:brightness-105"
              >
                <BarChart3 size={14} /> Revoir le bilan
              </button>
              <p className="text-center text-[9.5px] text-[#6e8076]">
                Cliquez sur le graphique pour ouvrir un moment précis.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                onClick={onStart}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#57d795] py-2.5 text-[12px] font-extrabold text-[#102014]  transition hover:brightness-105"
              >
                <Play size={14} fill="currentColor" /> Démarrer le bilan
              </button>
              <p className="text-center text-[9.5px] text-[#6e8076]">
                {parsed.game.status === "en-cours"
                  ? "Les coups déjà joués seront analysés."
                  : "L'analyse complète peut prendre quelques minutes."}
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
