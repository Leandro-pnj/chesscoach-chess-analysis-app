import { useEffect, useState } from "react";
import {
  Check,
  Database,
  Gauge,
  Info,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Target,
} from "lucide-react";
import type { AppSettings } from "../lib/settings";
import { DEFAULT_SETTINGS, timeLimitWarning } from "../lib/settings";
import {
  APP_ELO_MAX,
  APP_ELO_MIN,
  formatElo,
  planEngineLevel,
} from "../lib/engine/elo";
import type { EngineStatus } from "../lib/engine/manager";
import { Modal, Keycap } from "./ui";

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  engineStatus: EngineStatus;
  onClose: () => void;
  onApply: (settings: AppSettings) => void;
  onClearCache: () => void;
  onClearGames: () => void;
  onClearTraining: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}

type SettingsTab = "analyse" | "coach" | "interface" | "data" | "error-correction";

const tabs: { id: SettingsTab; label: string; icon: typeof Gauge }[] = [
  { id: "analyse", label: "Analyse", icon: SlidersHorizontal },
  { id: "coach", label: "Coach & Elo", icon: Gauge },
  { id: "interface", label: "Interface", icon: Monitor },
  { id: "data", label: "Données", icon: Database },
  { id: "error-correction", label: "Erreurs de mes parties", icon: Target },
];

function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-5 py-3">
      <div className="min-w-0">
        <div className="text-[11.5px] font-semibold text-[#d4dfd9]">{label}</div>
        {hint && <div className="mt-0.5 text-[9.5px] leading-relaxed text-[#7d9187]">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function NumberBox({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  ariaLabel?: string;
}) {
  // Keep the raw text while typing so multi-digit values such as 12 or 40
  // remain editable. Clamping happens on blur or Enter, not on each keypress.
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = (raw: string) => {
    if (!raw.trim()) {
      setText(String(value));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    const rounded = Math.round(parsed);
    const next = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, rounded));
    setText(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div className="flex h-[30px] items-center overflow-hidden rounded-md border border-[#2c393f] bg-[#0a1014]">
      <input
        type="number"
        value={text}
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        onChange={(event) => setText(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commit(event.currentTarget.value);
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            setText(String(value));
            event.currentTarget.blur();
          }
        }}
        className="h-full w-[64px] bg-transparent px-2 text-right font-mono text-[11px] text-[#d5e1db] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && <span className="pr-2 font-mono text-[9px] text-[#7d9187]">{suffix}</span>}
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative h-[30px] w-[48px] rounded-full border transition-colors ${
        checked ? "border-[#4b9d76] bg-[#2f7557]" : "border-[#344148] bg-[#1b2429]"
      }`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
    >
      <span
        className={`absolute top-[2px] h-[24px] w-[24px] rounded-full transition-all ${
          checked ? "left-[21px] bg-[#dffbed]" : "left-[2px] bg-[#7c8b86]"
        }`}
      />
    </button>
  );
}

function SideChoice({
  value,
  onChange,
}: {
  value: "w" | "b";
  onChange: (color: "w" | "b") => void;
}) {
  return (
    <div className="flex h-[34px] overflow-hidden rounded-md border border-[#2c393f] bg-[#0a1014]">
      {(["w", "b"] as const).map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          aria-pressed={value === color}
          className={`px-3 text-[10px] font-semibold transition ${
            value === color ? "bg-[#24405f] text-[#d8e8ff]" : "text-[#7893ad] hover:bg-white/[0.04]"
          }`}
        >
          {color === "w" ? "Blancs" : "Noirs"}
        </button>
      ))}
    </div>
  );
}

function EloField({
  label,
  hint,
  value,
  onChange,
  tone,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
  tone: "green" | "blue";
}) {
  const accent = tone === "green" ? "text-[#b9f0d2]" : "text-[#c3d9f1]";
  const accentRange = tone === "green" ? "accent-[#65e6a4]" : "accent-[#75a8ff]";
  return (
    <div className="rounded-lg border border-[#27383f] bg-[#0b1317] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9.5px] font-bold text-[#7d9187]">{label}</span>
        <span className={`font-mono text-[12px] font-semibold ${accent}`}>{formatElo(value)}</span>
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
        className={`mt-2 w-full cursor-pointer ${accentRange}`}
      />
      <div className="mt-0.5 flex justify-between font-mono text-[9.5px] text-[#52655b]">
        <span>{APP_ELO_MIN}</span>
        <span>{formatElo(APP_ELO_MAX)}</span>
      </div>
      <div className="mt-1.5 text-[10px] leading-relaxed text-[#62766c]">{hint}</div>
    </div>
  );
}

export default function SettingsModal({
  open,
  settings,
  engineStatus,
  onClose,
  onApply,
  onClearCache,
  onClearGames,
  onClearTraining,
  onNotify,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>("analyse");
  const [draft, setDraft] = useState<AppSettings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  const patch = (partial: Partial<AppSettings>) => setDraft((current) => ({ ...current, ...partial }));

  const apply = () => {
    onApply(draft);
    onClose();
  };

  const plan = planEngineLevel(draft.userElo, engineStatus.range);
  const rangeLabel = engineStatus.range
    ? `${formatElo(engineStatus.range.min)}–${formatElo(engineStatus.range.max)}`
    : "non lue";
  const warning = timeLimitWarning(draft);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Préférences"
      subtitle="Stockfish, coach et interface — enregistrés localement sur cet appareil."
      width="max-w-3xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => {
              setDraft(DEFAULT_SETTINGS);
              onNotify("Préférences réinitialisées — cliquez sur Enregistrer pour appliquer", "info");
            }}
            className="flex min-h-[34px] items-center gap-1.5 px-1 text-[10px] font-medium text-[#7d9187] transition hover:text-[#bccdc4]"
          >
            <RotateCcw size={11} aria-hidden="true" /> Réinitialiser
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="btn-ghost rounded-lg px-3 py-2 text-[11px] font-semibold">
              Annuler
            </button>
            <button onClick={apply} className="btn-primary flex items-center gap-1.5 rounded-lg px-4 py-2 text-[11px] font-bold">
              <Check size={12} aria-hidden="true" /> Enregistrer
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5 sm:flex-row">
        <nav className="flex shrink-0 flex-row flex-wrap gap-1 sm:w-[142px] sm:flex-col" role="tablist" aria-label="Réglages">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                role="tab"
                aria-selected={active}
                aria-controls={`settings-tabpanel-${item.id}`}
                id={`settings-tab-${item.id}`}
                tabIndex={active ? 0 : -1}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-semibold transition sm:flex-none sm:px-2.5 ${
                  active
                    ? "bg-[#17251f] text-[#b6eed1]"
                    : "text-[#84968d] hover:bg-white/[0.035] hover:text-[#cad7d0]"
                }`}
              >
                <Icon size={13} className={active ? "text-[#6fe0a3]" : "text-[#6a7d73]"} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 flex-1 rounded-xl border border-[#222f35] bg-[#0b1216]/80 p-4">
          {tab === "analyse" && (
            <div role="tabpanel" id="settings-tabpanel-analyse" aria-labelledby="settings-tab-analyse" className="animate-fade-in">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[13px] font-bold text-[#e4eee8]">Moteur Stockfish</h3>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                    Le meilleur coup absolu utilise toujours la force maximale. Les deux recherches ont leur propre
                    profondeur cible ; les limites d'Elo s'appliquent au coup adapté et à la classification.
                  </p>
                </div>
                <span
                  className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                    engineStatus.ready
                      ? "border-[#345843] bg-[#14251c] text-[#93dfb5]"
                      : engineStatus.error
                      ? "border-[#5b3432] bg-[#211615] text-[#e1a19d]"
                      : "border-[#4c422c] bg-[#1d1a11] text-[#d8bd8a]"
                  }`}
                >
                  {engineStatus.ready ? "Prêt" : engineStatus.error ? "Erreur" : "Chargement"}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg border border-[#28363b] bg-[#0c1417] p-2 text-[10px]">
                <span className="text-[#7d9187]">Moteur</span>
                <span className="text-right font-mono text-[#9eb2a8]">{engineStatus.name}</span>
                <span className="text-[#7d9187]">Plage UCI_Elo</span>
                <span className="text-right font-mono text-[#9eb2a8]">{rangeLabel}</span>
                <span className="text-[#7d9187]">Build</span>
                <span className="text-right font-mono text-[#9eb2a8]">WASM · {draft.threads} thread{draft.threads > 1 ? "s" : ""}</span>
              </div>

              <div className="my-3 h-px bg-[#202c32]" />
              <FieldRow label="Profondeur du meilleur coup" hint="Recherche pleine force du meilleur coup absolu">
                <NumberBox
                  value={draft.bestDepth}
                  onChange={(bestDepth) => patch({ bestDepth })}
                  min={6}
                  max={40}
                  suffix="plies"
                  ariaLabel="Profondeur du meilleur coup"
                />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Profondeur du coup adapté" hint="Recherche du moteur bridé et réévaluation du coup adapté">
                <NumberBox
                  value={draft.adaptedDepth}
                  onChange={(adaptedDepth) => patch({ adaptedDepth })}
                  min={6}
                  max={40}
                  suffix="plies"
                  ariaLabel="Profondeur du coup adapté"
                />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Temps par coup" hint="Le premier des deux critères atteint arrête la recherche">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.2}
                    max={10}
                    step={0.1}
                    value={draft.timeLimit}
                    onChange={(event) => patch({ timeLimit: Number(event.target.value) })}
                    className="w-[94px] accent-[#65e6a4]"
                  />
                  <span className="w-[46px] text-right font-mono text-[10px] text-[#b8cbc1]">{draft.timeLimit.toFixed(1)} s</span>
                </div>
              </FieldRow>
              {warning && (
                <div className="mb-2 flex items-start gap-2 rounded-md border border-[#5b462a] bg-[#211a10] px-2.5 py-2 text-[9px] leading-relaxed text-[#e2bd83]">
                  <TriangleAlert size={12} className="mt-0.5 shrink-0" />
                  {warning}
                </div>
              )}
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="MultiPV" hint="Minimum 5 variantes : nécessaire pour classer les suggestions et le coup joué">
                <NumberBox value={draft.multipv} onChange={(multipv) => patch({ multipv })} min={5} max={10} ariaLabel="MultiPV" />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Threads" hint="Nombre de threads UCI utilisés par le moteur">
                <NumberBox value={draft.threads} onChange={(threads) => patch({ threads })} min={1} max={16} ariaLabel="Threads" />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Hash" hint="Mémoire interne du moteur, en Mo">
                <NumberBox value={draft.hash} onChange={(hash) => patch({ hash })} min={16} max={2048} ariaLabel="Hash" />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Analyse automatique" hint="Relance l'analyse à chaque coup et à chaque changement de réglage">
                <Switch label="Analyse automatique" checked={draft.autoAnalyze} onChange={(autoAnalyze) => patch({ autoAnalyze })} />
              </FieldRow>

              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#273d32] bg-[#111d17] p-2.5">
                <Info size={13} className="mt-0.5 shrink-0 text-[#66a886]" />
                <p className="text-[9px] leading-relaxed text-[#86a595]">
                  « Stop » envoie <span className="font-mono">stop</span> et attend <span className="font-mono">bestmove</span>{" "}
                  avant d'ignorer le résultat. Une nouvelle position annule la recherche précédente.
                </p>
              </div>
            </div>
          )}

          {tab === "coach" && (
            <div role="tabpanel" id="settings-tabpanel-coach" aria-labelledby="settings-tab-coach" className="animate-fade-in">
              <h3 className="text-[13px] font-bold text-[#e4eee8]">Votre niveau</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Un seul Elo pilote à la fois les seuils de classification et la force du moteur bridé qui propose le coup
                adapté.
              </p>
              <div className="my-3 h-px bg-[#202c32]" />

              <EloField
                label="Mon Elo"
                hint="Utilisé pour les points attendus, les seuils de classification et le coup adapté."
                value={draft.userElo}
                onChange={(userElo) => patch({ userElo })}
                tone="green"
              />

              <div className="my-3 h-px bg-[#202c32]" />
              <FieldRow
                label="Mon camp"
                hint="Perspective des badges de mat : « pour vous » ou « adverse »."
              >
                <SideChoice value={draft.userColor} onChange={(userColor) => patch({ userColor })} />
              </FieldRow>

              <div className="mt-3 rounded-lg border border-[#2b493a] bg-[#12231b] px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#326c50] bg-[#173324]">
                      <Gauge size={14} className="text-[#87e3b5]" />
                    </span>
                    <div>
                      <div className="text-[9px] font-bold text-[#6f9b85]">Cible du moteur bridé</div>
                      <div className="text-[10px] text-[#98b9a8]">Même Elo que la classification</div>
                    </div>
                  </div>
                  <span className="font-mono text-[19px] font-semibold text-[#c2f6da]">{formatElo(draft.userElo)}</span>
                </div>
                <div className="mt-2 rounded-md border border-[#274536] bg-[#0d1a14] px-2 py-1.5 font-mono text-[9px] text-[#a7cdb8]">
                  {plan.message}
                </div>
                {plan.mode === "max" && (
                  <div className="mt-2 text-[10px] leading-relaxed text-[#e2bd83]">
                    Au-dessus de la plage UCI_Elo ({rangeLabel}) : le coup adapté utilise la force maximale.
                  </div>
                )}
                {plan.mode === "low" && (
                  <div className="mt-2 text-[10px] leading-relaxed text-[#e2bd83]">
                    Sous la plage UCI_Elo ({rangeLabel}) : Skill 0, <span className="font-mono">go nodes {plan.nodes}</span>,
                    MultiPV {plan.multipv}, tirage pondéré <span className="font-mono">exp(−perte/T)</span>.
                  </div>
                )}
                {plan.mode === "random" && (
                  <div className="mt-2 text-[10px] leading-relaxed text-[#e2bd83]">
                    Elo inférieur à 600 : coup légal aléatoire, sans recherche UCI.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "interface" && (
            <div role="tabpanel" id="settings-tabpanel-interface" aria-labelledby="settings-tab-interface" className="animate-fade-in">
              <h3 className="text-[13px] font-bold text-[#e4eee8]">Confort visuel</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Personnalisez l'affichage de l'échiquier et les retours visuels.
              </p>
              <div className="my-3 h-px bg-[#202c32]" />
              <FieldRow label="Flèches d'analyse" hint="Verte : meilleur coup · Bleue : coup adapté, avec pastilles de classification">
                <Switch label="Flèches d'analyse" checked={draft.showArrows} onChange={(showArrows) => patch({ showArrows })} />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Coordonnées" hint="Afficher les lettres et chiffres sur l'échiquier">
                <Switch label="Coordonnées" checked={draft.showCoordinates} onChange={(showCoordinates) => patch({ showCoordinates })} />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Animations" hint="Glissement des pièces, transitions et apparitions des panneaux">
                <Switch label="Animations" checked={draft.animations} onChange={(animations) => patch({ animations })} />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Son du moteur" hint="Joue un bip à la fin de chaque analyse">
                <Switch label="Son du moteur" checked={draft.engineSound} onChange={(engineSound) => patch({ engineSound })} />
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />
              <FieldRow label="Conserver les journaux" hint="Garde les sorties du moteur pour les diagnostics">
                <Switch label="Conserver les journaux" checked={draft.keepLogs} onChange={(keepLogs) => patch({ keepLogs })} />
              </FieldRow>
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#2b3b42] bg-[#101b20] p-2.5">
                <Monitor size={13} className="mt-0.5 shrink-0 text-[#7898a4]" />
                <p className="text-[9px] leading-relaxed text-[#92a6ae]">
                  Thème sombre actif. L'interface supporte le redimensionnement de 900 × 620 px à 4K et la navigation au
                  clavier.
                </p>
              </div>
            </div>
          )}

          {tab === "data" && (
            <div role="tabpanel" id="settings-tabpanel-data" aria-labelledby="settings-tab-data" className="animate-fade-in">
              <h3 className="text-[13px] font-bold text-[#e4eee8]">Données</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Parties, réglages et statistiques d'entraînement restent dans le stockage du navigateur.
              </p>
              <div className="my-3 h-px bg-[#202c32]" />
              <div className="space-y-2">
                {[
                  { label: "Réglages", value: "localStorage · chesscoach.settings.v2" },
                  { label: "Parties importées", value: "localStorage · chesscoach.games.v1" },
                  { label: "Entraînement", value: "localStorage · chesscoach.training.v1" },
                  { label: "Moteur", value: "/engine/stockfish-19-lite-single.wasm" },
                  { label: "Modèle de reconnaissance", value: "lib/vision/model.json · 12 gabarits" },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-[#28343a] bg-[#0d1519] px-3 py-2">
                    <div className="text-[9px] font-bold text-[#7d9187]">{item.label}</div>
                    <div className="mt-0.5 truncate font-mono text-[9.5px] text-[#9eb1a7]">{item.value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-1">
                <button
                  onClick={() => {
                    onClearCache();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[10.5px] text-[#94a69d] transition hover:bg-white/[0.03] hover:text-[#cfdbd5]"
                >
                  <Trash2 size={13} aria-hidden="true" /> Vider le cache moteur
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("Supprimer toutes les parties importées ?")) onClearGames();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[10.5px] text-[#94a69d] transition hover:bg-white/[0.03] hover:text-[#cfdbd5]"
                >
                  <Trash2 size={13} aria-hidden="true" /> Effacer les parties importées
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("Supprimer les statistiques d'entraînement ?")) onClearTraining();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[10.5px] text-[#a88d89] transition hover:bg-[#261a19]"
                >
                  <Trash2 size={13} aria-hidden="true" /> Effacer les statistiques d'entraînement
                </button>
              </div>
              <div className="mt-2 rounded-lg border border-[#2a373c] bg-[#0d1417] px-3 py-2 text-[10px] text-[#62766c]">
                Raccourcis : <Keycap>Ctrl</Keycap> + <Keycap>↵</Keycap> analyser · <Keycap>F</Keycap> retourner ·{" "}
                <Keycap>←</Keycap> / <Keycap>→</Keycap> naviguer
              </div>
            </div>
          )}

          {tab === "error-correction" && (
            <div role="tabpanel" id="settings-tabpanel-error-correction" aria-labelledby="settings-tab-error-correction" className="animate-fade-in">
              <h3 className="text-[13px] font-bold text-[#e4eee8]">Erreurs de mes parties</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Réglages de l'exercice « Erreurs de mes parties » dans l'onglet Entraînement.
              </p>
              <div className="my-3 h-px bg-[#202c32]" />
              
              <FieldRow label="Durée du replay" hint="Temps de démonstration de chaque coup à corriger">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={draft.errorReplayDuration}
                    onChange={(event) => patch({ errorReplayDuration: Number(event.target.value) })}
                    className="w-[94px] accent-[#65e6a4]"
                  />
                  <span className="w-[46px] text-right font-mono text-[10px] text-[#b8cbc1]">{draft.errorReplayDuration}s</span>
                </div>
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />

              <FieldRow label="Classifications à rejouer" hint="Types d'erreurs inclus dans l'exercice (au moins un)">
                <div className="space-y-2">
                  {[
                    { id: "BLUNDER", label: "Gaffe", color: "text-[#ef5350]" },
                    { id: "MISTAKE", label: "Erreur", color: "text-[#f39c12]" },
                    { id: "MISSED", label: "Occasion manquée", color: "text-[#e57373]" },
                  ].map((classification) => (
                    <label key={classification.id} className="flex items-center gap-3 rounded-lg border border-[#28363b] bg-[#0c1417] px-3 py-2 text-[10px] transition hover:bg-white/[0.02]">
                      <input
                        type="checkbox"
                        checked={draft.errorClassifications.includes(classification.id)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          const current = draft.errorClassifications;
                          // Never leave the exercise with no error type at all.
                          if (!checked && current.length === 1) return;
                          const next = checked
                            ? [...current, classification.id]
                            : current.filter((c) => c !== classification.id);
                          patch({ errorClassifications: next });
                        }}
                        className="h-4 w-4 rounded border-[#344148] bg-[#0a1014] accent-[#65e6a4]"
                      />
                      <div className="flex items-center gap-2">
                        <div className={`h-6 w-6 rounded-md border border-[#3f4a4f] bg-[#1a2226] flex items-center justify-center ${classification.color}`}>
                          <span className="font-bold text-[10px]">
                            {classification.id === "BLUNDER" ? "!!" : classification.id === "MISTAKE" ? "!" : "×"}
                          </span>
                        </div>
                        <span className="text-[#d4dfd9]">{classification.label}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </FieldRow>
              <div className="h-px bg-[#1b262b]" />

              <FieldRow label="Nombre de parties" hint="Nombre de parties à analyser pour trouver des erreurs">
                <NumberBox
                  value={draft.errorGameCount}
                  onChange={(errorGameCount) => patch({ errorGameCount })}
                  min={1}
                  max={50}
                  suffix="parties"
                  ariaLabel="Nombre de parties à analyser"
                />
              </FieldRow>

              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#2b493a] bg-[#12231b] px-3 py-2.5">
                <Target size={13} className="mt-0.5 shrink-0 text-[#66a886]" />
                <p className="text-[9px] leading-relaxed text-[#86a595]">
                  L'exercice « Erreurs de mes parties » (Entraînement) analyse vos dernières parties Chess.com et rejoue les gaffes, erreurs et occasions manquées sélectionnées. Chaque erreur est présentée avec un replay de la situation et vous permet de trouver le meilleur coup.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
