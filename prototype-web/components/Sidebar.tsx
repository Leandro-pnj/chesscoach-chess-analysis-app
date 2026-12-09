import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  Cpu,
  Crosshair,
  Gauge,
  Globe2,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import type { EngineStatus } from "../lib/engine/manager";
import { formatElo } from "../lib/engine/elo";
import { identityInitials, type ChessComIdentity } from "../lib/chesscom/identity";
import type { AppView } from "../types";
import { Avatar, ChessMark } from "./ui";

interface SidebarProps {
  view: AppView;
  onNavigate: (view: AppView) => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  userElo: number;
  threads: number;
  engineStatus: EngineStatus;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Connected Chess.com account, used for the pseudo and the avatar. */
  identity?: ChessComIdentity | null;
}

interface NavItem {
  id: AppView;
  label: string;
  icon: LucideIcon;
  hint?: string;
}

const workspaceItems: NavItem[] = [
  { id: "analyse", label: "Analyser une position", icon: Crosshair },
  { id: "chesscom", label: "Chess.com", icon: Globe2 },
];

const toolItems: NavItem[] = [
  { id: "moteurs", label: "Moteurs & niveaux", icon: Cpu },
  { id: "entrainement", label: "Entraînement", icon: Gauge },
];

function NavButton({
  item,
  active,
  onClick,
  collapsed,
}: {
  item: NavItem;
  active: boolean;
  onClick: () => void;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      title={item.label}
      className={`focus-ring group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[9px] text-left text-[12.5px] font-medium transition-colors ${
        collapsed ? "lg:justify-center lg:gap-0 lg:px-0" : ""
      } ${
        active
          ? "bg-[#172420] text-[#e4f4eb]"
          : "text-[#8b9a94] hover:bg-white/[0.035] hover:text-[#d3ddd8]"
      }`}
    >
      {active && <span className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r bg-[#61e6a3]" />}
      <Icon
        size={15}
        strokeWidth={active ? 2 : 1.7}
        className={active ? "text-[#70e8aa]" : "text-[#74837d] group-hover:text-[#a4b4ad]"}
      />
      <span className={`flex-1 truncate ${collapsed ? "lg:hidden" : ""}`}>{item.label}</span>
      {item.hint && (
        <span className={`font-mono text-[10px] text-[#7d9187] ${collapsed ? "lg:hidden" : ""}`}>
          {item.hint}
        </span>
      )}
    </button>
  );
}

export default function Sidebar({
  view,
  onNavigate,
  onOpenSettings,
  onOpenGuide,
  userElo,
  threads,
  engineStatus,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapsed,
  identity,
}: SidebarProps) {
  const navigation = (target: AppView) => {
    onNavigate(target);
    onCloseMobile();
  };

  const range = engineStatus.range;
  const rangeLabel = range ? `${formatElo(range.min)}–${formatElo(range.max)}` : "non lue";
  const ready = engineStatus.ready;
  const failed = Boolean(engineStatus.error);

  return (
    <>
      {mobileOpen && (
        <button
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          aria-label="Fermer le menu"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[232px] shrink-0 flex-col overflow-hidden border-r border-[#1b252a] bg-[#0a1013] transition-[width,transform] duration-200 lg:static lg:translate-x-0 ${
          collapsed ? "lg:w-[68px]" : "lg:w-[232px]"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div
          className={`flex h-[62px] items-center gap-2.5 border-b border-[#1a2328] px-4 ${
            collapsed ? "lg:justify-center lg:px-2" : ""
          }`}
        >
          {collapsed && (
            <button
              className="hidden rounded p-1.5 text-[#65766f] transition hover:bg-white/[0.04] hover:text-white lg:block"
              onClick={onToggleCollapsed}
              title="Déplier la barre latérale"
              aria-label="Déplier la barre latérale"
            >
              <PanelLeftOpen size={16} />
            </button>
          )}
          <div className={`flex min-w-0 flex-1 items-center gap-2.5 ${collapsed ? "lg:hidden" : ""}`}>
            <ChessMark size={33} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-extrabold tracking-[-0.03em] text-[#f2f7f3]">ChessCoach</span>
                <span className="rounded border border-[#2b3a34] bg-[#121c18] px-1 py-[1px] text-[9.5px] font-bold text-[#7eaa95]">
                  1.0
                </span>
              </div>
              <div className="text-[9px] font-medium text-[#5f7069]">COACH D'ÉCHECS</div>
            </div>
          </div>
          <button
            className="rounded p-1 text-[#65766f] transition hover:bg-white/[0.04] hover:text-white lg:hidden"
            onClick={onCloseMobile}
            aria-label="Fermer"
          >
            <X size={15} />
          </button>
          {!collapsed && (
            <button
              className="hidden rounded p-1 text-[#4f6059] transition hover:bg-white/[0.04] hover:text-[#aab8b2] lg:block"
              onClick={onToggleCollapsed}
              title="Replier la barre latérale"
              aria-label="Replier la barre latérale"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>

        <div
          className={`scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 pt-5 ${
            collapsed ? "lg:px-1.5" : ""
          }`}
        >
          <div
            className={`mb-2 px-2 text-[10.5px] font-semibold text-[#7d9187] ${
              collapsed ? "lg:hidden" : ""
            }`}
          >
            Espace de travail
          </div>
          <nav className="space-y-0.5">
            {workspaceItems.map((item) => (
              <NavButton
                key={item.id}
                item={item}
                active={view === item.id}
                collapsed={collapsed}
                onClick={() => navigation(item.id)}
              />
            ))}
          </nav>

          <div
            className={`mb-2 mt-6 px-2 text-[10.5px] font-semibold text-[#7d9187] ${
              collapsed ? "lg:hidden" : ""
            }`}
          >
            Moteur & progression
          </div>
          <nav className={`space-y-0.5 ${collapsed ? "lg:mt-3" : ""}`}>
            {toolItems.map((item) => (
              <NavButton
                key={item.id}
                item={item}
                active={view === item.id}
                collapsed={collapsed}
                onClick={() => navigation(item.id)}
              />
            ))}
          </nav>

          <div
            className={`mt-6 rounded-xl border border-[#21312b] bg-[#111a16] p-3 ${
              collapsed ? "lg:hidden" : ""
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#9cd7b9]">
                {failed ? (
                  <TriangleAlert size={10} className="text-[#e0a37c]" />
                ) : (
                  <span className={`h-1.5 w-1.5 rounded-full ${ready ? "pulse-dot bg-[#65e6a4]" : "bg-[#e7b775]"}`} />
                )}
                {ready ? "Moteur prêt" : failed ? "Moteur indisponible" : "Chargement du moteur"}
              </div>
              <Cpu size={13} className="text-[#4f7d69]" />
            </div>
            <div className="truncate text-[11px] font-semibold text-[#dae9df]">{engineStatus.name}</div>
            <div className="mt-0.5 text-[9.5px] leading-relaxed text-[#70837a]">
              UCI_Elo <span className="font-mono">{rangeLabel}</span> · WASM {threads} thread{threads > 1 ? "s" : ""}
            </div>
          </div>

          <div
            className={`mt-3 rounded-xl border border-[#1e292f] bg-[#0d1418]/80 px-3 py-2.5 ${
              collapsed ? "lg:hidden" : ""
            }`}
          >
            <div className="flex items-center gap-2 text-[10.5px] font-semibold text-[#bccac4]">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#19261f]">
                <Gauge size={11} className="text-[#73c79b]" />
              </span>
              Niveau Elo
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-[10px] text-[#74857d]">Mon Elo</span>
              <span className="font-mono text-[12px] font-semibold text-[#dfece4]">{formatElo(userElo)}</span>
            </div>
            <div className="mt-1 text-[10px] leading-relaxed text-[#62766c]">
              Classification et coup adapté utilisent ce même Elo.
            </div>
          </div>

          <div className={`mt-auto pt-4 ${collapsed ? "lg:hidden" : ""}`}>
            <button
              onClick={onOpenGuide}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-[#7d8d86] transition hover:bg-white/[0.03] hover:text-[#cbd6d1]"
            >
              <BookOpen size={14} />
              Guide & limites
              <ChevronRight size={12} className="ml-auto text-[#4a5a53]" />
            </button>
            <button
              onClick={onOpenGuide}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-[#7d8d86] transition hover:bg-white/[0.03] hover:text-[#cbd6d1]"
            >
              <CircleHelp size={14} />
              Aide & raccourcis
            </button>
          </div>
        </div>

        <div className={`border-t border-[#1b252a] p-3 ${collapsed ? "lg:px-1.5" : ""}`}>
          <div
            className={`flex items-center gap-2.5 rounded-lg px-1 py-1 ${
              collapsed ? "lg:flex-col lg:gap-2 lg:px-0" : ""
            }`}
          >
            <Avatar
              initials={identityInitials(identity)}
              size={31}
              ring
              image={identity?.avatar}
            />
            <button
              onClick={onOpenSettings}
              className={`focus-ring min-w-0 flex-1 rounded text-left ${collapsed ? "lg:hidden" : ""}`}
            >
              <div className="truncate text-[11.5px] font-bold text-[#dbe6e0]">
                {identity?.username ?? "Mon espace"}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-[#75867e]">
                <span className="font-mono">{formatElo(userElo)} Elo</span>
                {identity && (
                  <>
                    <span className="h-2 w-px bg-[#314038]" />
                    <span>Chess.com</span>
                  </>
                )}
              </div>
            </button>
            <button
              onClick={onOpenSettings}
              className="flex h-9 w-9 items-center justify-center rounded-md p-0 text-[#65766f] transition hover:bg-white/[0.05] hover:text-[#c6d4cd]"
              aria-label="Préférences"
            >
              <Settings2 size={14} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
