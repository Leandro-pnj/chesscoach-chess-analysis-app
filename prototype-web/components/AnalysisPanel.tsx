import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CircleStop,
  Copy,
  Cpu,
  Gauge,
  Info,
  LineChart,
  RefreshCw,
  Settings2,
  Sparkles,
  Target,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import {
  formatEval,
  isSameMove,
  mateToWhitePov,
  type Analysis,
  type Color,
  type MoveHint,
} from "../lib/chess";
import { APP_ELO_MAX, APP_ELO_MIN, formatElo, planEngineLevel, type EloRange } from "../lib/engine/elo";
import type { EngineStatus } from "../lib/engine/manager";
import {
  compareAdaptedMate,
  formatAdverseMateLabel,
  formatMateDistance,
  formatMateLabel,
  readMateForUser,
  type AdaptedMateStatus,
} from "../lib/engine/mate";
import type { AppSettings } from "../lib/settings";
import { copyText } from "../lib/platform";
import { ClassificationBadge } from "./ClassificationBadge";
import { Tag } from "./ui";

interface AnalysisPanelProps {
  analysis: Analysis | null;
  analysisError: string | null;
  engineStatus: EngineStatus;
  settings: AppSettings;
  analyzing: boolean;
  progress: number;
  playedSan?: string;
  onAnalyze: () => void;
  onStop: () => void;
  onUserEloChange: (elo: number) => void;
  onOpenSettings: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}

function EvalMeter({ value }: { value: number }) {
  const width = 50 + 50 * Math.tanh(value / 420);
  return (
    <div className="relative h-[5px] w-full overflow-hidden rounded-full bg-[#273138]">
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#c7c9bf] to-[#f0f1e7] transition-[width] duration-700"
        style={{ width: `${width}%` }}
      />
      <div className="absolute inset-y-0 left-1/2 w-px bg-[#0e1518]" />
    </div>
  );
}

function EloControl({
  label,
  value,
  tone,
  onChange,
}: {
  label: string;
  value: number;
  tone: "green" | "blue";
  onChange: (elo: number) => void;
}) {
  const accent = tone === "green" ? "accent-[#65e6a4]" : "accent-[#75a8ff]";
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-[#7d9187]">{label}</span>
        <span className={`font-mono text-[9.5px] ${tone === "green" ? "text-[#a9e7c6]" : "text-[#b7cdf5]"}`}>
          {formatElo(value)} Elo
        </span>
      </div>
      <input
        type="range"
        min={APP_ELO_MIN}
        max={APP_ELO_MAX}
        step={25}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
        aria-valuetext={`${formatElo(value)} Elo`}
        className={`mt-2 w-full cursor-pointer ${accent}`}
      />
      <div className="mt-0.5 flex justify-between font-mono text-[9.5px] text-[#52655b]">
        <span>{APP_ELO_MIN}</span>
        <span>{formatElo(APP_ELO_MAX)}</span>
      </div>
    </div>
  );
}

function MoveRow({
  move,
  rank,
  isBest,
  isAdapted,
  turn,
  onHover,
}: {
  move: MoveHint;
  rank: number;
  isBest: boolean;
  isAdapted: boolean;
  turn: Color;
  onHover?: (move: MoveHint | null) => void;
}) {
  return (
    <div
      onMouseEnter={() => onHover?.(move)}
      onMouseLeave={() => onHover?.(null)}
      className={`group flex items-center gap-2 rounded-md px-1.5 py-[5px] transition ${
        isBest ? "bg-[#14231c]/70" : isAdapted ? "bg-[#131d29]/65" : "hover:bg-white/[0.03]"
      }`}
    >
      <span
        className={`flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] text-[9px] font-bold ${
          isBest
            ? "border border-[#326d50] bg-[#153424] text-[#85eab5]"
            : isAdapted
            ? "border border-[#35557b] bg-[#142338] text-[#9dc0ff]"
            : "border border-[#2a353b] bg-[#141c20] text-[#778982]"
        }`}
      >
        {rank}
      </span>
      <span
        className={`w-[48px] shrink-0 font-mono text-[12px] font-semibold ${
          isBest ? "text-[#b5f4d1]" : isAdapted ? "text-[#bbd3ff]" : "text-[#d4ded9]"
        }`}
      >
        {move.san}
      </span>
      {move.classification && <ClassificationBadge classification={move.classification} />}
      <div className="min-w-0 flex-1">
        <div className="h-[3px] overflow-hidden rounded-full bg-[#212b30]">
          <div
            className={`h-full rounded-full ${isBest ? "bg-[#5edb9c]" : isAdapted ? "bg-[#73a5f6]" : "bg-[#5c7268]"}`}
            style={{ width: `${Math.max(12, Math.min(100, 52 + move.evalCp / 5))}%` }}
          />
        </div>
      </div>
      <span className={`w-[40px] text-right font-mono text-[10px] ${move.evalCp >= 0 ? "text-[#d4ded8]" : "text-[#c6a49e]"}`}>
        {formatEval(move.evalCp, true, mateToWhitePov(move.mate, turn))}
      </span>
      <span className="w-[23px] text-right font-mono text-[10px] text-[#56675f]">{move.uci.slice(2)}</span>
    </div>
  );
}

function PlanNote({ analysis, range }: { analysis: Analysis; range: EloRange | null }) {
  const plan = analysis.plan;
  const rangeLabel = range ? `${range.min}–${range.max}` : "indisponible";
  if (plan.mode === "max") {
    return (
      <div className="rounded-md border border-[#5b462a] bg-[#211a10] px-2 py-1.5 text-[9px] leading-relaxed text-[#e2bd83]">
        <span className="font-semibold">Au-dessus de la plage UCI_Elo ({rangeLabel}).</span> {plan.message}
      </div>
    );
  }
  if (plan.mode === "low") {
    return (
      <div className="rounded-md border border-[#5b462a] bg-[#211a10] px-2 py-1.5 text-[9px] leading-relaxed text-[#e2bd83]">
        <span className="font-semibold">Sous la plage UCI_Elo ({rangeLabel}).</span> Mode bas niveau : Skill 0,{" "}
        <span className="font-mono">go nodes {plan.nodes}</span>, MultiPV {plan.multipv}, tirage pondéré{" "}
        <span className="font-mono">exp(−perte/T)</span>.
      </div>
    );
  }
  if (plan.mode === "random") {
    return (
      <div className="rounded-md border border-[#5b462a] bg-[#211a10] px-2 py-1.5 text-[9px] leading-relaxed text-[#e2bd83]">
        <span className="font-semibold">Elo &lt; 600.</span> Coup légal aléatoire, sans recherche UCI.
      </div>
    );
  }
  return (
    <div className="rounded-md border border-[#2b493a] bg-[#12231b] px-2 py-1.5 text-[9px] leading-relaxed text-[#9cc4ae]">
      <span className="font-semibold text-[#b9e7cd]">{plan.message}</span>
      <span className="ml-1 text-[#7e9c8b]">
        · UCI_LimitStrength=true · plage réelle {rangeLabel}
      </span>
    </div>
  );
}

/**
 * Stockfish only emits `score mate` once the mate is proven. The badge is
 * therefore driven by the mate score itself, never by a centipawn advantage.
 */
function MateNotice({
  mate,
  adverse = false,
  detail,
}: {
  mate: number;
  adverse?: boolean;
  detail: string;
}) {
  return (
    <div
      role="status"
      className={`relative mt-2 flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[9.5px] font-semibold ${
        adverse
          ? "border-[#633b38] bg-[#211514] text-[#f0aaa4]"
          : "border-[#35634a] bg-[#11251a] text-[#a9ecc5]"
      }`}
    >
      {adverse ? <TriangleAlert size={10} className="shrink-0" /> : <Target size={10} className="shrink-0" />}
      <span>{adverse ? formatAdverseMateLabel(mate) : formatMateLabel(mate)}</span>
      <span className={`ml-auto text-[9.5px] font-normal ${adverse ? "text-[#b97c76]" : "text-[#6f9c81]"}`}>
        {detail}
      </span>
    </div>
  );
}

function AdaptedMateNote({
  status,
  bestSan,
  bestMate,
}: {
  status: AdaptedMateStatus;
  bestSan: string;
  bestMate: number;
}) {
  const bestDistance = formatMateDistance(bestMate);
  let tone = "border-[#5b3432] bg-[#211615] text-[#e1a19d]";
  let title = "Mat raté.";
  let body: string;

  switch (status.kind) {
    case "keeps":
      tone = "border-[#2f5a43] bg-[#11231a] text-[#a8e8c2]";
      title = "Mat conservé.";
      body = `Vous réalisez le mat en ${formatMateDistance(status.in)} avec ce coup adapté.`;
      break;
    case "delays":
      tone = "border-[#5b4a2b] bg-[#211b10] text-[#e2c58f]";
      title = "Mat ralenti.";
      body = `Ce coup vous fait rater le mat en ${bestDistance} : il ne mate qu'en ${formatMateDistance(
        status.in
      )}. Le meilleur coup, ${bestSan}, gardait le mat en ${bestDistance}.`;
      break;
    case "reversed":
      body = `Ce coup vous fait rater le mat en ${bestDistance} : l'adversaire a un mat forcé en ${formatMateDistance(
        status.in
      )}.`;
      break;
    default:
      body = `Ce coup vous fait rater le mat en ${bestDistance} : aucun mat forcé n'est conservé. Le meilleur coup, ${bestSan}, le gardait.`;
      break;
  }

  return (
    <div className={`relative mt-2 rounded-md border px-2 py-1.5 text-[9px] leading-[1.5] ${tone}`}>
      <span className="font-semibold">{title}</span> {body}
    </div>
  );
}

export default function AnalysisPanel({
  analysis,
  analysisError,
  engineStatus,
  settings,
  analyzing,
  progress,
  playedSan,
  onAnalyze,
  onStop,
  onUserEloChange,
  onOpenSettings,
  onNotify,
}: AnalysisPanelProps) {
  const [hoveredMove, setHoveredMove] = useState<MoveHint | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  useEffect(() => {
    // A hovered row from the previous analysis must not keep its PV on screen.
    setHoveredMove(null);
  }, [analysis]);
  const range = analysis?.uciRange ?? engineStatus.range;
  // A single Elo drives both the classification and the limited engine.
  const requestedElo = settings.userElo;
  const previewPlan = planEngineLevel(requestedElo, range);
  const fullmove = analysis ? Number(analysis.fen.split(" ")[5] || 1) : 1;

  if (!analysis) {
    return (
      <aside className="panel flex min-h-[420px] flex-col overflow-hidden rounded-xl">
        <div className="border-b border-[#202b31] bg-[#101815] px-4 pb-3.5 pt-3.5">
          <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#7d9187]">
            <span className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#315244] bg-[#14251d]">
              <Cpu size={8} className="text-[#78d7a5]" />
            </span>
            Analyse du moteur
          </div>
          <div className="mt-1 flex items-center gap-2">
            <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[#edf5f0]">
              {engineStatus.loading ? "Chargement de Stockfish…" : analyzing ? "Calcul en cours…" : "Aucune analyse"}
            </h2>
            {engineStatus.ready && !analyzing && <Tag tone="green" dot className="!text-[9px]">Moteur prêt</Tag>}
            {engineStatus.error && <Tag tone="red" dot className="!text-[9px]">Erreur</Tag>}
          </div>
          <p className="mt-1 text-[9.5px] leading-relaxed text-[#7e9187]">
            {engineStatus.error
              ? engineStatus.error
              : engineStatus.loading
              ? "Initialisation du Worker Stockfish 19 Lite WASM et lecture de la plage UCI_Elo."
              : "Lancez une analyse pour obtenir les variantes, le coup adapté et la classification."}
          </p>
          {analyzing && (
            <div className="mt-2 h-[2px] overflow-hidden rounded bg-[#17231e]">
              <div className="h-full bg-[#65e6a4] transition-[width] duration-300" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2b3d35] bg-[#111d18]">
            <Sparkles size={20} className="text-[#6cc79a]" />
          </span>
          <div className="max-w-[280px] text-[10px] leading-relaxed text-[#7d9187]">
            {analysisError
              ? analysisError
              : "Le moteur réel est embarqué dans l'application. Aucune analyse n'est simulée."}
          </div>
          {analysisError && (
            <div className="flex items-start gap-2 rounded-md border border-[#5b3432] bg-[#211615] px-2.5 py-2 text-left text-[9px] text-[#e1a19d]">
              <TriangleAlert size={12} className="mt-0.5 shrink-0" />
              <span>{analysisError}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={onAnalyze}
              className="btn-primary flex h-[32px] items-center gap-1.5 rounded-lg px-4 text-[10.5px] font-extrabold"
            >
              <Sparkles size={12} /> Analyser maintenant
            </button>
            <button
              onClick={onOpenSettings}
              className="flex h-[32px] items-center gap-1.5 rounded-lg border border-[#2a373d] bg-[#11191d] px-2.5 text-[10px] font-semibold text-[#93a69c]"
            >
              <Settings2 size={11} /> Réglages
            </button>
          </div>
        </div>
      </aside>
    );
  }

  const best = analysis.best;
  const adapted = analysis.adapted;
  const sameMove = isSameMove(best, adapted);
  const userColor = settings.userColor;
  const userColorLabel = userColor === "w" ? "Blancs" : "Noirs";
  const opponentColorLabel = userColor === "w" ? "Noirs" : "Blancs";
  // Stockfish signs `mate` relative to the side to move. Reinterpret it from
  // the user's side so a negative score while the opponent is to move is
  // correctly shown as the user's forced mate.
  const bestMate = readMateForUser(best.mate, analysis.turn, userColor);
  const adaptedMateStatus = compareAdaptedMate(
    best.mate,
    adapted.uci === best.uci ? best.mate : adapted.mate,
    analysis.turn,
    userColor
  );
  const mateDetail = bestMate
    ? bestMate.forUser
      ? `mat forcé pour vous (${userColorLabel})`
      : `l'adversaire (${opponentColorLabel}) force le mat`
    : "";
  const evalLabel = formatEval(analysis.evalCp, true, mateToWhitePov(best.mate, analysis.turn));
  const direction = analysis.turn === "w" ? 1 : -1;
  const moveCost = Math.max(0, Math.round((best.evalCp - adapted.evalCp) * direction));
  const advantageText =
    analysis.evalCp > 120
      ? "Les blancs ont un avantage net"
      : analysis.evalCp > 25
      ? "Les blancs sont légèrement mieux"
      : analysis.evalCp < -120
      ? "Les noirs ont un avantage net"
      : analysis.evalCp < -25
      ? "Les noirs sont légèrement mieux"
      : "Position sensiblement équilibrée";
  const pv = (hoveredMove ?? best).pv;
  const played = analysis.playedClassification ?? null;

  return (
    <aside className="panel flex min-h-0 flex-col overflow-hidden rounded-xl">
      <div className="relative border-b border-[#202b31] bg-[#101815] px-4 pb-3 pt-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#7d9187]">
              <span className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#315244] bg-[#14251d]">
                <Cpu size={8} className="text-[#78d7a5]" />
              </span>
              Analyse du moteur
            </div>
            <div className="mt-1 flex items-center gap-2">
              <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[#edf5f0]">
                {analyzing ? "Calcul en cours…" : "Position analysée"}
              </h2>
              {!analyzing && (
                <Tag tone={engineStatus.ready ? "green" : "amber"} dot className="!text-[9px]">
                  {engineStatus.ready ? "Prêt" : "Moteur"}
                </Tag>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {analyzing ? (
              <button
                onClick={onStop}
                className="flex items-center gap-1 rounded-md border border-[#6d3b38] bg-[#261715] px-2 py-1.5 text-[10px] font-semibold text-[#ffaba6] transition hover:bg-[#34201e]"
              >
                <CircleStop size={12} /> Stop
              </button>
            ) : (
              <span className="rounded-md border border-[#2a383e] bg-[#10181c] px-2 py-1 text-[9px] font-medium text-[#8fa098]">
                Profondeur <span className="font-mono text-[#d0dcd6]">{analysis.depth}</span>
              </span>
            )}
            <button
              onClick={onOpenSettings}
              className="focus-ring rounded-md border border-[#29363c] bg-[#10181c] p-1.5 text-[#75877f] transition hover:text-[#d3e0da]"
              aria-label="Paramètres d'analyse"
            >
              <Settings2 size={12} />
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-[#243137] bg-[#0b1316]/70 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`font-mono text-[18px] font-semibold tracking-[-0.04em] ${analysis.evalCp >= 0 ? "text-[#eff3e9]" : "text-[#e1b0a8]"}`}>
              {evalLabel}
            </span>
            <div className="min-w-0">
              <div className="text-[9px] font-bold text-[#7d9187]">Évaluation</div>
              <div className="truncate text-[9.5px] text-[#8e9f97]">{advantageText}</div>
            </div>
          </div>
          <div className="w-[82px] shrink-0">
            <EvalMeter value={analysis.evalCp} />
            <div className="mt-1 flex justify-between font-mono text-[7px] text-[#51635b]">
              <span>BLANCS</span>
              <span>NOIRS</span>
            </div>
          </div>
        </div>

        {analyzing && (
          <div className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-[#17231e]">
            <div className="h-full bg-[#65e6a4] transition-[width] duration-300" style={{ width: `${progress}%` }} />
            <div className="analyzing-sweep absolute inset-y-0 w-1/3 bg-[#65e6a4]/20 opacity-30" />
          </div>
        )}
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <div className="flex items-center gap-3">
            {sameMove ? (
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#a98bd8]">
                <span className="h-1.5 w-[13px] rounded-full bg-[#b98cff]" /> Meilleur = adapté
              </span>
            ) : (
              <>
                <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#83958b]">
                  <span className="h-1.5 w-[13px] rounded-full bg-[#5fe3a0]" /> Meilleur
                </span>
                <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#83958b]">
                  <span className="h-1.5 w-[13px] rounded-full bg-[#75a8ff]" /> Coup adapté
                </span>
              </>
            )}
          </div>
          <span className="flex items-center gap-1 text-[9.5px] text-[#566960]">
            <Activity size={9} /> {analysis.nodes} nœuds · {Math.round(analysis.timeMs)} ms
          </span>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-[#2b5943] bg-[linear-gradient(145deg,#15251e,#0e1714)] p-3 shadow-[0_6px_24px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.035)]">
          <div className="absolute -right-2 -top-5 h-[95px] w-[115px] rounded-full bg-[#5bdd9a]/[0.055] blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[9px] font-extrabold text-[#81cda7]">
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-md border border-[#367253] bg-[#193928]">
                <Sparkles size={10} className="text-[#8df0ba]" />
              </span>
              Meilleur coup absolu
            </span>
            <span className="rounded border border-[#305843] bg-[#13261c] px-1.5 py-0.5 font-mono text-[9.5px] text-[#7cbd99]">
              FORCE MAX
            </span>
          </div>
          {bestMate && <MateNotice mate={bestMate.in} adverse={!bestMate.forUser} detail={mateDetail} />}
          <div className="relative mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-[10px] text-[#658778]">{fullmove}.</span>
                <span className="font-mono text-[25px] font-semibold leading-none tracking-[-0.055em] text-[#c9ffdf]">
                  {best.san}
                </span>
                {best.classification && <ClassificationBadge classification={best.classification} showLabel />}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="rounded border border-[#2c4738] bg-[#101c17] px-1.5 py-[2px] font-mono text-[10px] text-[#87aa98]">
                  UCI {best.uci}
                </span>
                <span className="text-[10px] text-[#607d6e]">
                  {best.captured ? "capture favorable" : "coup de position"}
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className={`font-mono text-[17px] font-semibold leading-none ${best.evalCp >= 0 ? "text-[#dff9ea]" : "text-[#e7ada5]"}`}>
                {formatEval(best.evalCp, true, mateToWhitePov(best.mate, analysis.turn))}
              </div>
              <div className="mt-1 text-[9.5px] text-[#5d806d]">à profondeur {analysis.depth}</div>
            </div>
          </div>
          <div className="relative mt-2 flex items-center justify-between border-t border-[#284434]/70 pt-2">
            <div className="flex min-w-0 items-center gap-1 overflow-hidden font-mono text-[10px] text-[#7f9b8c]">
              <span className="shrink-0 font-sans text-[9.5px] font-bold text-[#547365]">PV</span>
              {best.pv.slice(0, 4).map((token, index) => (
                <span key={`${token}-${index}`} className={index === 0 ? "font-semibold text-[#b2d8c2]" : ""}>
                  {index > 0 && <span className="mx-[2px] text-[#3b5548]">·</span>}
                  {token}
                </span>
              ))}
              {best.pv.length > 4 && <span className="text-[#4e6a5a]">…</span>}
            </div>
            <ArrowUpRight size={12} className="ml-2 shrink-0 text-[#4f8469]" />
          </div>
        </div>

        <div className="mt-2.5 relative overflow-hidden rounded-xl border border-[#2c4668] bg-[linear-gradient(145deg,#151f2b,#0e151c)] p-3 shadow-[0_6px_24px_rgba(0,0,0,0.14),inset_0_1px_0_rgba(255,255,255,0.03)]">
          <div className="absolute -right-2 -top-4 h-[90px] w-[110px] rounded-full bg-[#6a9df6]/[0.06] blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[9px] font-extrabold text-[#91b3ef]">
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-md border border-[#34527b] bg-[#18273b]">
                <Target size={10} className="text-[#9cbfff]" />
              </span>
              Coup adapté à votre Elo
            </span>
            <span className="rounded border border-[#354c66] bg-[#101b27] px-1.5 py-0.5 font-mono text-[9.5px] text-[#8ba9ca]">
              {analysis.adaptedFromLimited ? "MOTEUR BRIDÉ" : analysis.plan.mode === "random" ? "ALÉATOIRE" : "PLEINE FORCE"}
            </span>
          </div>
          {bestMate && <MateNotice mate={bestMate.in} adverse={!bestMate.forUser} detail={mateDetail} />}
          {adaptedMateStatus && bestMate && (
            <AdaptedMateNote
              status={adaptedMateStatus}
              bestSan={best.san}
              bestMate={bestMate.in}
            />
          )}

          <div className="relative mt-2 rounded-lg border border-[#263b52]/80 bg-[#0b1620]/60 p-2">
            <EloControl label="Mon Elo" value={settings.userElo} tone="green" onChange={onUserEloChange} />
            <div className="mt-1.5 border-t border-[#223447] pt-1.5 text-[10px] text-[#6f8aa5]">
              Classification et coup adapté utilisent ce même Elo.
            </div>
          </div>

          <div className="relative mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-[10px] text-[#657f9d]">{fullmove}.</span>
                <span className="font-mono text-[25px] font-semibold leading-none tracking-[-0.055em] text-[#dceaff]">
                  {adapted.san}
                </span>
                {adapted.classification && <ClassificationBadge classification={adapted.classification} showLabel />}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="rounded border border-[#2c4059] bg-[#0f1822] px-1.5 py-[2px] font-mono text-[10px] text-[#7f9bbd]">
                  UCI {adapted.uci}
                </span>
                <span className="text-[10px] text-[#5f7b96]">
                  {analysis.plan.mode === "random" ? "tirage aléatoire légal" : `plausible · choix n° ${adapted.rank}`}
                </span>
              </div>
            </div>
            {analysis.plan.mode === "random" ? (
              <div className="text-right">
                <div className="font-mono text-[13px] font-semibold leading-none text-[#d7e7fb]">aléatoire</div>
                <div className="mt-1 text-[9.5px] text-[#5c7894]">aucun coût moteur</div>
              </div>
            ) : (
              <div className="text-right">
                <div className="font-mono text-[17px] font-semibold leading-none text-[#d7e7fb]">
                  {moveCost === 0 ? "0,00" : `−${(moveCost / 100).toFixed(2).replace(".", ",")}`}
                </div>
                <div className="mt-1 flex items-center justify-end gap-1 text-[9.5px] text-[#5c7894]">
                  <Gauge size={8} /> coût vs meilleur
                </div>
              </div>
            )}
          </div>

          <div className="relative mt-2 rounded-md border border-[#263b52]/80 bg-[#0b1620]/70 px-2 py-1.5 text-[9.5px] leading-[1.55] text-[#91a9c0]">
            <span className="mr-1 font-semibold text-[#bad3ee]">Pourquoi ce coup&nbsp;?</span>
            {analysis.explanation}
          </div>

          <div className="relative mt-2">
            <PlanNote analysis={analysis} range={range} />
          </div>

          <div className="relative mt-2 flex items-center gap-1.5 overflow-hidden">
            <span className="shrink-0 text-[9.5px] font-bold text-[#526f8a]">Aussi</span>
            <div className="flex gap-1 overflow-hidden">
              {analysis.alternatives
                .filter((move) => move.uci !== adapted.uci && move.uci !== best.uci)
                .slice(0, 3)
                .map((move) => (
                  <span
                    key={move.uci}
                    className="shrink-0 rounded border border-[#2b3e52] bg-[#0f1922] px-1.5 py-[2px] font-mono text-[10px] text-[#87a1ba]"
                  >
                    {move.san}
                    <span className="ml-1 text-[9px] text-[#57728d]">{formatEval(move.evalCp, true, mateToWhitePov(move.mate, analysis.turn))}</span>
                  </span>
                ))}
            </div>
          </div>
        </div>

        {played && (
          <div className="mt-2.5 rounded-lg border border-[#2b3740] bg-[#0d1519]/80 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#7d9187]">
                <TrendingUp size={11} className="text-[#6f9a85]" />
                Coup réellement joué
              </div>
              <ClassificationBadge classification={played} showLabel />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[15px] font-semibold text-[#d9e5df]">{playedSan ?? "—"}</span>
              <span className="text-right text-[10px] text-[#70857a]">
                {played.detail}
                {played.key === "best" && " · identique au meilleur coup"}
              </span>
            </div>
          </div>
        )}

        <div className="mt-2.5 rounded-lg border border-[#222e34] bg-[#0c1316]/75 p-2">
          <div className="flex items-center justify-between px-0.5 pb-1.5">
            <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#7d9187]">
              <TrendingUp size={11} className="text-[#639077]" /> Top {analysis.top.length}
              <span className="rounded border border-[#29373d] bg-[#131b1f] px-1 py-[1px] font-mono text-[7px] font-normal normal-case tracking-normal text-[#62746b]">
                MultiPV {analysis.multipv}
              </span>
            </div>
            <button
              onClick={() => setAdvancedOpen((value) => !value)}
              className="flex items-center gap-1 text-[9.5px] text-[#7d9187] hover:text-[#a3b4ac]"
            >
              Détails <ChevronRight size={9} />
            </button>
          </div>
          <div className="space-y-0">
            {analysis.top.map((move, index) => (
              <MoveRow
                key={`${move.uci}-${index}`}
                move={move}
                rank={index + 1}
                isBest={move.uci === best.uci}
                isAdapted={move.uci === adapted.uci}
                turn={analysis.turn}
                onHover={setHoveredMove}
              />
            ))}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 border-t border-[#202b30] px-1.5 pt-1.5">
            <span className="shrink-0 font-mono text-[9.5px] text-[#53675d]">
              PV · {hoveredMove ? hoveredMove.san : best.san}
            </span>
            <span className="min-w-0 truncate font-mono text-[10px] text-[#80978c]">{pv.join(" ")}</span>
            <button
              onClick={() => {
                void copyText(pv.join(" ")).then(
                  () => onNotify("Ligne principale copiée"),
                  () => onNotify("Copie impossible dans ce navigateur.", "error")
                );
              }}
              className="ml-auto shrink-0 rounded p-0.5 text-[#51645b] hover:text-[#adc0b6]"
              aria-label="Copier la variante"
            >
              <Copy size={9} />
            </button>
          </div>
        </div>

        <button
          onClick={() => setAdvancedOpen((value) => !value)}
          className="mt-2 flex w-full items-center justify-between rounded-md px-1.5 py-1 text-[10px] text-[#667a70] transition hover:bg-white/[0.02] hover:text-[#a5b8af]"
        >
          <span className="flex items-center gap-1.5">
            <LineChart size={10} /> Détails du calcul
          </span>
          <ChevronDown size={10} className={`transition-transform ${advancedOpen ? "rotate-180" : ""}`} />
        </button>
        {advancedOpen && (
          <div className="animate-fade-in mt-1 grid grid-cols-2 gap-1.5 rounded-md border border-[#232f35] bg-[#0c1316] p-2 text-[10px]">
            <span className="text-[#7d9187]">Moteur</span>
            <span className="text-right font-mono text-[#9eb2a8]">{analysis.engineName}</span>
            <span className="text-[#7d9187]">Niveau</span>
            <span className="text-right text-[#9eb2a8]">{analysis.engineLabel}</span>
            <span className="text-[#7d9187]">Plage UCI_Elo</span>
            <span className="text-right font-mono text-[#9eb2a8]">
              {range ? `${range.min}–${range.max}` : "indisponible"}
            </span>
            <span className="text-[#7d9187]">Conversion</span>
            <span className="text-right text-[#9eb2a8]">{previewPlan.message}</span>
            <span className="text-[#7d9187]">Elo (classif. + coup)</span>
            <span className="text-right font-mono text-[#9eb2a8]">{settings.userElo}</span>
            <span className="text-[#7d9187]">Profondeur meilleur</span>
            <span className="text-right font-mono text-[#9eb2a8]">{analysis.bestDepth} plis</span>
            <span className="text-[#7d9187]">Profondeur coup adapté</span>
            <span className="text-right font-mono text-[#9eb2a8]">{analysis.adaptedDepth} plis</span>
            <span className="text-[#7d9187]">Nœuds / temps</span>
            <span className="text-right font-mono text-[#9eb2a8]">
              {analysis.nodes} / {Math.round(analysis.timeMs)} ms
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-[#202b31] bg-[#0b1215] px-3 py-2.5">
        <div className="mb-2 flex items-center gap-1.5 text-[10px] text-[#7d9187]">
          <Info size={10} className="shrink-0 text-[#b29462]" />
          L'Elo UCI est théorique et ne correspond pas à l'Elo Chess.com.
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenSettings}
            className="flex h-[30px] items-center gap-1.5 rounded-md border border-[#29363c] bg-[#11191d] px-2 text-[9.5px] text-[#8da096] transition hover:bg-[#172126] hover:text-[#d3ded9]"
          >
            <Settings2 size={11} />
            <span className="hidden sm:inline">Profondeur</span> <span className="font-mono text-[#b8c8bf]">{analysis.depth}</span>
          </button>
          <span className="hidden items-center gap-1 font-mono text-[10px] text-[#566a60] md:flex">
            <RefreshCw size={9} /> {analysis.plan.mode === "uci" ? `UCI_Elo ${analysis.plan.uciElo}` : analysis.plan.mode}
          </span>
          {analyzing ? (
            <button
              onClick={onStop}
              className="ml-auto flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-md border border-[#6b3c39] bg-[#261716] text-[10px] font-semibold text-[#f0a29d] transition hover:bg-[#311c1b] sm:flex-none sm:px-4"
            >
              <CircleStop size={12} /> Arrêter l'analyse
            </button>
          ) : (
            <button
              onClick={onAnalyze}
              className="btn-primary ml-auto flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-md text-[10px] font-extrabold sm:flex-none sm:px-4"
            >
              <Sparkles size={11} /> Analyser
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
