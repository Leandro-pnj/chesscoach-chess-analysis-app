import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cpu,
  LayoutGrid,
  Menu,
  Settings2,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import type { EngineStatus } from "../lib/engine/manager";
import { formatElo, planEngineLevel } from "../lib/engine/elo";
import type { AppSettings } from "../lib/settings";
import type { AppView } from "../types";
import { Tag } from "./ui";

interface TopbarProps {
  view: AppView;
  engineStatus: EngineStatus;
  settings: AppSettings;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onOpenMobile: () => void;
  onNavigate: (view: AppView) => void;
}

const viewLabels: Record<AppView, string> = {
  analyse: "Analyse de position",
  chesscom: "Chess.com",
  moteurs: "Moteurs & niveaux",
  entrainement: "Entraînement",
};

export default function Topbar({
  view,
  engineStatus,
  settings,
  onOpenSettings,
  onOpenGuide,
  onOpenMobile,
  onNavigate,
}: TopbarProps) {
  const [engineOpen, setEngineOpen] = useState(false);
  const range = engineStatus.range;
  const rangeLabel = range ? `${formatElo(range.min)}–${formatElo(range.max)}` : "non lue";
  const statusLabel = engineStatus.ready ? "Prêt" : engineStatus.error ? "Erreur" : "Chargement";
  const dotClass = engineStatus.ready
    ? "bg-[#65e6a4]"
    : engineStatus.error
    ? "bg-[#e58b87]"
    : "bg-[#e7b775]";
  const plan = planEngineLevel(settings.userElo, range);
  const forceLabel = plan.mode === "max" ? `Skill 20 · sans limite` : plan.mode === "uci" ? `UCI_Elo ${plan.uciElo ?? settings.userElo}` : `Skill ${plan.skill} · ${plan.nodes} nœuds`;

  return (
    <header className="relative z-20 flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-[#1b252a] bg-[#0a1013] px-3.5 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <button
          onClick={onOpenMobile}
          className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg border border-[#26323a] bg-[#11191d] p-0 text-[#95a39c] lg:hidden"
          aria-label="Ouvrir la navigation"
        >
          <Menu size={16} />
        </button>
        <span className="hidden h-7 w-7 items-center justify-center rounded-md border border-[#253138] bg-[#121a1e] text-[#81918a] sm:flex">
          <LayoutGrid size={13} />
        </span>
        <div className="min-w-0">
          <div className="hidden items-center gap-1.5 text-[9px] font-semibold text-[#53645d] sm:flex">
            Espace de travail <ChevronRight size={9} /> {view === "analyse" ? "Session" : "Outils"}
          </div>
          <div className="mt-0.5 flex items-center gap-2 truncate text-[12px] font-semibold text-[#b8c6c0]">
            {viewLabels[view]}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          onClick={onOpenGuide}
          className="focus-ring hidden h-9 w-9 items-center justify-center rounded-lg p-0 text-[#73837c] transition hover:bg-white/[0.04] hover:text-[#cbd7d1] sm:flex"
          aria-label="Aide et raccourcis"
          title="Aide & raccourcis"
        >
          <CircleHelp size={16} />
        </button>
        <button
          onClick={onOpenSettings}
          className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg p-0 text-[#73837c] transition hover:bg-white/[0.04] hover:text-[#cbd7d1]"
          aria-label="Préférences"
          title="Préférences"
        >
          <Settings2 size={16} />
        </button>

        <div className="relative">
          <button
            onClick={() => setEngineOpen((open) => !open)}
            className="focus-ring flex h-[38px] items-center gap-2 rounded-lg border border-[#29363d] bg-[#10181c] px-2.5 text-left transition hover:border-[#394a52] hover:bg-[#141e23]"
            aria-haspopup="dialog"
            aria-expanded={engineOpen}
          >
            <span className="relative flex h-6 w-6 items-center justify-center rounded-md border border-[#2d493b] bg-[#14231c]">
              <Cpu size={12} className="text-[#73d6a3]" />
              <span className={`absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full border border-[#10181c] ${dotClass}`} />
            </span>
            <span className="hidden min-w-0 sm:block">
              <span className="block text-[9.5px] font-bold text-[#687a72]">
                Moteur d'analyse
              </span>
              <span className="block max-w-[196px] truncate text-[11px] font-semibold text-[#d2dfd8]">
                {engineStatus.name}{" "}
                <span className="font-mono font-normal text-[#7d9388]">{range ? `· ${rangeLabel}` : ""}</span>
              </span>
            </span>
            <span className="text-[11px] font-semibold text-[#d2dfd8] sm:hidden">
              {engineStatus.ready ? "Stockfish" : statusLabel}
            </span>
            <ChevronDown
              size={13}
              className={`ml-1 text-[#6f827a] transition-transform ${engineOpen ? "rotate-180" : ""}`}
            />
          </button>

          {engineOpen && (
            <>
              <button
                className="fixed inset-0 z-30 cursor-default"
                onClick={() => setEngineOpen(false)}
                aria-label="Fermer le panneau moteur"
              />
              <div className="animate-scale-in absolute right-0 top-[44px] z-40 w-[320px] overflow-hidden rounded-xl border border-[#2a383f] bg-[#10181c] p-2 shadow-[0_22px_55px_rgba(0,0,0,0.55)]">
                <div className="flex items-center justify-between px-1.5 py-1.5">
                  <span className="text-[9px] font-extrabold text-[#7d9187]">
                    Moteur UCI embarqué
                  </span>
                  <Tag tone={engineStatus.ready ? "green" : engineStatus.error ? "red" : "amber"} dot>
                    {statusLabel}
                  </Tag>
                </div>

                <div className="rounded-lg border border-[#29373d] bg-[#0b1216] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#335846] bg-[#173023] text-[#78e4aa]">
                      <Cpu size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11.5px] font-semibold text-[#d3dfd9]">{engineStatus.name}</div>
                      <div className="truncate font-mono text-[9.5px] text-[#65796d]">{engineStatus.enginePath}</div>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]">
                    <span className="text-[#7d9187]">Plage UCI_Elo</span>
                    <span className="text-right font-mono text-[#9eb2a8]">{rangeLabel}</span>
                    <span className="text-[#7d9187]">Recherche pleine force</span>
                    <span className="text-right font-mono text-[#9eb2a8]">{forceLabel}</span>
                    <span className="text-[#7d9187]">Exécution</span>
                    <span className="text-right font-mono text-[#9eb2a8]">WASM · {settings.threads} thread{settings.threads > 1 ? "s" : ""}</span>
                  </div>
                </div>

                {engineStatus.error && (
                  <div className="mt-1.5 flex items-start gap-1.5 rounded-md border border-[#5b3432] bg-[#211615] px-2 py-1.5 text-[10px] leading-relaxed text-[#e1a19d]">
                    <TriangleAlert size={11} className="mt-0.5 shrink-0" />
                    {engineStatus.error}
                  </div>
                )}

                <div className="mt-1.5 flex items-center gap-1 border-t border-[#243138] px-1 pt-1.5">
                  <button
                    onClick={() => {
                      onNavigate("moteurs");
                      setEngineOpen(false);
                    }}
                    className="flex flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10.5px] text-[#93a49c] hover:bg-white/[0.04] hover:text-white"
                  >
                    <SlidersHorizontal size={12} />
                    Gérer les moteurs
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
