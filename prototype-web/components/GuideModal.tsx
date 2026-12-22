import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Cast,
  Check,
  Cpu,
  Globe2,
  Keyboard,
  Layers,
  Sparkles,
} from "lucide-react";
import { Keycap, Modal, Tag } from "./ui";

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideTab = "demarrage" | "sources" | "vision" | "moteurs" | "limites";

const tabs: { id: GuideTab; label: string; icon: typeof BookOpen }[] = [
  { id: "demarrage", label: "Prise en main", icon: Sparkles },
  { id: "sources", label: "Sources de position", icon: Globe2 },
  { id: "vision", label: "Reconnaissance", icon: Camera },
  { id: "moteurs", label: "Moteurs & Elo", icon: Cpu },
  { id: "limites", label: "Limites connues", icon: AlertTriangle },
];

function InfoCard({ title, children, icon: Icon }: { title: string; children: React.ReactNode; icon: typeof BookOpen }) {
  return (
    <div className="rounded-xl border border-[#26343a] bg-[#0c1418] p-3">
      <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#c8d8d0]">
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#2c4036] bg-[#13211b]">
          <Icon size={12} className="text-[#7bc79f]" />
        </span>
        {title}
      </div>
      <div className="mt-2 text-[9.5px] leading-[1.7] text-[#84978d]">{children}</div>
    </div>
  );
}

export default function GuideModal({ open, onClose }: GuideModalProps) {
  const [tab, setTab] = useState<GuideTab>("demarrage");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Guide ChessCoach"
      subtitle="Tout ce qu'il faut savoir pour analyser et reconnaître une position."
      width="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="ml-auto flex items-center gap-2">
            <button onClick={onClose} className="btn-primary rounded-lg px-4 py-2 text-[10.5px] font-bold">
              J'ai compris
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <nav className="flex shrink-0 flex-row flex-wrap gap-1 sm:w-[160px] sm:flex-col" role="tablist" aria-label="Guide">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                role="tab"
                aria-selected={active}
                aria-controls={`guide-tabpanel-${item.id}`}
                id={`guide-tab-${item.id}`}
                tabIndex={active ? 0 : -1}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[10.5px] font-semibold transition ${
                  active ? "bg-[#17251f] text-[#b9edd0]" : "text-[#81948a] hover:bg-white/[0.035] hover:text-[#cdd9d3]"
                }`}
              >
                <Icon size={12} className={active ? "text-[#6fe0a3]" : "text-[#64786e]"} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="min-w-0 flex-1">
          {tab === "demarrage" && (
            <div role="tabpanel" id="guide-tabpanel-demarrage" aria-labelledby="guide-tab-demarrage" className="animate-fade-in">
              <h3 className="text-[14px] font-bold text-[#e9f2ed]">Trois étapes, un seul écran</h3>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#83968c]">
                ChessCoach confronte deux regards sur la même position : le meilleur coup absolu du moteur, puis le coup
                le plus utile pour <em>votre</em> niveau. Les flèches sur l'échiquier rendent la différence immédiatement
                lisible : <span className="font-semibold text-[#8fe6b7]">verte pour le meilleur coup</span>,{" "}
                <span className="font-semibold text-[#93b8f7]">bleue pour le coup adapté</span>.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {[
                  { n: "01", title: "Charger", text: "Photo de l'échiquier ou capture d'écran en direct." },
                  { n: "02", title: "Analyser", text: "Stockfish calcule dans un thread séparé, sans bloquer l'UI." },
                  { n: "03", title: "Comprendre", text: "Comparez le meilleur coup et celui adapté à votre Elo, avec la PV." },
                ].map((item) => (
                  <div key={item.n} className="rounded-lg border border-[#28363b] bg-[#0d1519] p-2.5">
                    <div className="font-mono text-[9px] text-[#5d9176]">{item.n}</div>
                    <div className="mt-1 text-[10.5px] font-bold text-[#cfddd6]">{item.title}</div>
                    <div className="mt-1 text-[9px] leading-relaxed text-[#788b81]">{item.text}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 rounded-xl border border-[#2b3a3f] bg-[#0c1418] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[9px] font-bold text-[#7d9187]">
                  <Keyboard size={12} aria-hidden="true" /> Raccourcis clavier
                </div>
                <div className="grid gap-x-5 gap-y-1.5 text-[9.5px] text-[#8fa298] sm:grid-cols-2">
                  <div className="flex items-center justify-between">Analyser <span><Keycap>Ctrl</Keycap> + <Keycap>↵</Keycap></span></div>
                  <div className="flex items-center justify-between">Retourner l'échiquier <Keycap>F</Keycap></div>
                  <div className="flex items-center justify-between">Coup précédent / suivant <span><Keycap>←</Keycap> <Keycap>→</Keycap></span></div>
                  <div className="flex items-center justify-between">Coller une capture <span><Keycap>Ctrl</Keycap> + <Keycap>V</Keycap></span></div>
                  <div className="flex items-center justify-between">Fermer une fenêtre <Keycap>Esc</Keycap></div>
                  <div className="flex items-center justify-between">Annuler la sélection <Keycap>Esc</Keycap></div>
                </div>
              </div>
            </div>
          )}

          {tab === "sources" && (
            <div role="tabpanel" id="guide-tabpanel-sources" aria-labelledby="guide-tab-sources" className="animate-fade-in space-y-2">
              <h3 className="text-[14px] font-bold text-[#e9f2ed]">Trois sources, une seule position</h3>
              <InfoCard title="Photo ou capture d'écran" icon={Camera}>
                Glissez-déposez une image, utilisez <span className="font-mono">Ctrl+V</span> ou ouvrez un fichier. La
                grille est détectée par couleurs dominantes et composante connexe, découpée en 64 cases, puis reconnue
                principalement par un modèle CNN/ONNX (chess-tiles-v2). Un jeu de 12 gabarits JSON reste en secours si le
                runtime est indisponible ou si le CNN manque de confiance. La FEN détectée reste modifiable avant l'analyse.
              </InfoCard>
              <InfoCard title="Live écran" icon={Camera}>
                Partagez l'onglet ou la fenêtre du site d'échecs : la capture est lue à 2 Hz, reconnue, puis la
                position est analysée automatiquement à chaque coup. L'analyse précédente est annulée. Aucune image ne
                quitte l'appareil ; sans autorisation du navigateur, l'erreur réelle est affichée.
              </InfoCard>
              <InfoCard title="Direct (meilleur coup en PiP)" icon={Cast}>
                Capturez l'écran d'une autre app ou d'un onglet contenant l'échiquier : la position est reconnue à 2 Hz,
                chargée dans l'analyseur, puis Stockfish pleine force relance l'analyse. La PiP affiche le meilleur coup
                absolu et sa classification, reste ouverte sans échiquier (« Recherche de l'échiquier… ») et reste
                locale. Sur le web, la PiP est une fenêtre Document Picture-in-Picture ou, à défaut, une fenêtre
                flottante interne ; sur iPhone, c'est la PiP système alimentée par l'extension ReplayKit.
              </InfoCard>
            </div>
          )}

          {tab === "vision" && (
            <div role="tabpanel" id="guide-tabpanel-vision" aria-labelledby="guide-tab-vision" className="animate-fade-in space-y-2">
              <h3 className="text-[14px] font-bold text-[#e9f2ed]">Une reconnaissance corrigeable</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoCard title="Détection & segmentation" icon={Layers}>
                  L'échiquier est détecté par ses deux couleurs dominantes et une composante connexe, puis découpé en
                  64 cases. Aucun redressement de perspective n'est nécessaire sur une capture d'écran nette.
                </InfoCard>
                <InfoCard title="Classifieur CNN + gabarits" icon={Cpu}>
                  Reconnaissance principale par un modèle CNN/ONNX (chess-tiles-v2.onnx) avec le runtime WASM, qui gère
                  les pièces, thèmes, captures d'écran et diagrammes de livre. Un jeu de 12 gabarits JSON (20 × 20
                  features, seuil d'encre) reste en fallback. Les cases à faible confiance sont surlignées en orange.
                </InfoCard>
                <InfoCard title="Correction manuelle" icon={Sparkles}>
                  La FEN détectée reste modifiable avant de l'ouvrir dans l'analyseur. Pour améliorer le modèle, ajoutez
                  des captures et relancez l'entraînement.
                </InfoCard>
                <InfoCard title="Entraînement" icon={Check}>
                  <span className="font-mono">npm run train:vision</span> reconstruit les 12 gabarits depuis les captures
                  réelles de <span className="font-mono">tests/fixtures/real/</span> et réécrit{" "}
                  <span className="font-mono">lib/vision/model.json</span>. Aucune donnée ne quitte la machine.
                </InfoCard>
              </div>
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-[#453c29] bg-[#1e1a11] p-2.5 text-[9.5px] leading-relaxed text-[#c8af80]">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#dbb16e]" />
                Précision mesurée : 128 / 128 cases correctes (100 %) sur deux captures réelles Chess.com. Le modèle est
                entraîné sur le thème vert ; le sens de l'échiquier est détecté séparément (Auto), donc une capture avec
                les Noirs en bas est lue correctement. Un autre thème peut nécessiter de nouvelles captures.
              </div>
            </div>
          )}

          {tab === "moteurs" && (
            <div role="tabpanel" id="guide-tabpanel-moteurs" aria-labelledby="guide-tab-moteurs" className="animate-fade-in space-y-2">
              <h3 className="text-[14px] font-bold text-[#e9f2ed]">Comprendre les deux coups</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-[#2b5943] bg-[#111e18] p-3">
                  <Tag tone="green" dot>Meilleur coup absolu</Tag>
                  <p className="mt-2 text-[9.5px] leading-relaxed text-[#8ba795]">
                    Recherche Stockfish à force maximale, MultiPV activé. C'est la référence objective en centipions ou en
                    mat, avec profondeur, nœuds et ligne principale.
                  </p>
                </div>
                <div className="rounded-xl border border-[#2c4668] bg-[#101923] p-3">
                  <Tag tone="blue" dot>Coup pour votre Elo</Tag>
                  <p className="mt-2 text-[9.5px] leading-relaxed text-[#8ba0ba]">
                    Le moteur est bridé pour produire un coup plausible : force réduite, MultiPV, puis sélection dans les
                    variantes crédibles. Le coût en centipions et les alternatives sont affichés.
                  </p>
                </div>
              </div>
              <InfoCard title="Niveaux limités" icon={Cpu}>
                Entre <span className="font-mono">UCI_Elo</span> minimum et maximum (lus dynamiquement sur ce moteur :
                1320–3190), on utilise <span className="font-mono">UCI_LimitStrength=true</span> +{" "}
                <span className="font-mono">UCI_Elo</span>. En dessous, ChessCoach passe à Skill 0 avec{" "}
                <span className="font-mono">go nodes N</span> et MultiPV 8, puis tire un coup pondéré par{" "}
                <span className="font-mono">exp(−perte/T)</span>. Sous 600 Elo, le coup est légal et aléatoire.
              </InfoCard>
              <div className="flex items-start gap-2 rounded-lg border border-[#4e4029] bg-[#211b11] p-2.5 text-[9.5px] leading-relaxed text-[#cfb383]">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#dfb573]" />
                L'Elo UCI affiché est théorique. Il n'est pas équivalent à l'Elo Chess.com. Le même Elo sert à la
                classification et au coup adapté ; considérez toujours le coup proposé comme une aide, pas une vérité.
              </div>
            </div>
          )}

          {tab === "limites" && (
            <div role="tabpanel" id="guide-tabpanel-limites" aria-labelledby="guide-tab-limites" className="animate-fade-in space-y-2">
              <h3 className="text-[14px] font-bold text-[#e9f2ed]">Limites et transparence</h3>
              {[
                {
                  title: "Correspondance Elo approximative",
                  text: "L'Elo UCI est une limite interne à Stockfish. Il varie selon la position, le temps, le matériel et le niveau réel. Le même Elo pilote la classification et le coup adapté ; c'est une aide, pas une garantie.",
                },
                {
                  title: "Reconnaissance photo",
                  text: "Bonne sur captures d'écran nettes et thèmes calibrés, plus fragile sur photos inclinées, reflets, pièces masquées ou thèmes exotiques. La FEN détectée reste modifiable avant analyse.",
                },
                {
                  title: "Modèle et données",
                  text: "La reconnaissance principale utilise un modèle CNN/ONNX (chess-tiles-v2.onnx) avec le runtime WASM. Un jeu de 12 gabarits JSON reste en fallback si le runtime est indisponible, le cliché est incomplet ou le CNN manque de confiance. L'entraînement se fait avec npm run train:vision ; l'application finale n'embarque ni PyTorch ni Python.",
                },
                {
                  title: "Parties Chess.com",
                  text: "Les parties et profils viennent de l'API publique Chess.com, en lecture seule. Les parties privées, les comptes fermés et les données supprimées ne sont pas accessibles. L'API peut limiter les requêtes (429) ou renvoyer des mois incomplets : les parties déjà reçues restent affichées.",
                },
                {
                  title: "Précision et Elo estimé",
                  text: "La précision par coup suit la formule Chess.com (103,1668 × exp(−0,04354 × perte en points de gain) − 3,1669, bornée à 0–100). La précision du joueur est une moyenne pondérée. L'Elo estimé est une approximation déterministe, pas un classement officiel.",
                },
              ].map((limit) => (
                <div key={limit.title} className="rounded-xl border border-[#2a363b] bg-[#0c1418] p-3">
                  <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#c9d7d1]">
                    <AlertTriangle size={12} className="text-[#c8a86c]" />
                    {limit.title}
                  </div>
                  <p className="mt-1.5 text-[9.5px] leading-[1.7] text-[#82958b]">{limit.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
