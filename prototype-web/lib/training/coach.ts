import { Chess } from "chess.js";
import { START_FEN, type Color } from "../chess";

/**
 * « Apprendre avec l'entraîneur » : five modules, two lessons each. The coach
 * plays one side, comments every move and explains the plans and the
 * alternatives it rejected. Every line and every alternative is validated with
 * chess.js by `coachSteps`, so no illegal move can reach the board.
 */

export type CoachModuleId =
  | "openings"
  | "middlegame"
  | "endgames"
  | "calculation"
  | "pawn-structure";

export interface CoachAlternative {
  san: string;
  /** Why this alternative was not chosen. */
  verdict: string;
}

export interface CoachMove {
  san: string;
  /** Comment shown for every move, including the opponent's. */
  comment: string;
  /** The idea behind a coach move. */
  idea?: string;
  /** The plan that follows. */
  plan?: string;
  /** Legal alternatives the coach considered and rejected. */
  alternatives?: CoachAlternative[];
}

export interface CoachTaskOption {
  id: string;
  label: string;
  correct: boolean;
  feedback: string;
}

export interface CoachTask {
  prompt: string;
  options: CoachTaskOption[];
  explanation: string;
}

export interface CoachLesson {
  id: string;
  moduleId: CoachModuleId;
  title: string;
  objective: string;
  /** Human-readable level, e.g. « 800–1200 ». */
  level: string;
  intro: string;
  startFen: string;
  coachColor: Color;
  moves: CoachMove[];
  keyTakeaway: string;
  task: CoachTask;
}

export interface CoachModule {
  id: CoachModuleId;
  title: string;
  description: string;
  focus: string;
  icon: "book" | "swords" | "crown" | "calculator" | "blocks";
}

export interface CoachStep {
  index: number;
  san: string;
  color: Color;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  comment: string;
  idea?: string;
  plan?: string;
  alternatives?: CoachAlternative[];
}

export const COACH_MODULES: CoachModule[] = [
  {
    id: "openings",
    title: "Ouvertures",
    description: "Comprendre les premières lignes et les idées qui les rendent cohérentes.",
    focus: "Développement, centre, sécurité du roi",
    icon: "book",
  },
  {
    id: "middlegame",
    title: "Milieu de jeu",
    description: "Transformer une ouverture saine en plan concret, sans jouer au hasard.",
    focus: "Plans, ruptures, cases fortes",
    icon: "swords",
  },
  {
    id: "endgames",
    title: "Finales",
    description: "Convertir les finales techniques : roi actif, opposition et mat de base.",
    focus: "Roi actif, opposition, conversion",
    icon: "crown",
  },
  {
    id: "calculation",
    title: "Calcul",
    description: "Calculer jusqu'au mat sans se contenter du premier coup qui semble fort.",
    focus: "Coups forcés, ordre des coups, mat",
    icon: "calculator",
  },
  {
    id: "pawn-structure",
    title: "Structure de pions",
    description: "Lire les chaînes, les pions isolés et les cases faibles avant de pousser.",
    focus: "Chaînes, faiblesses, plans de pions",
    icon: "blocks",
  },
];

const SPANISH_CLOSED_MOVES: CoachMove[] = [
  {
    san: "e4",
    comment: "Les Blancs prennent l'espace central et ouvrent les diagonales du fou c1 et de la dame.",
    idea: "Occuper le centre avec un pion.",
    plan: "Développer les pièces derrière e4, puis roquer.",
    alternatives: [
      { san: "d4", verdict: "Très bon aussi, mais mène à des structures plus fermées ; l'Espagnole repose sur e4." },
      { san: "Nf3", verdict: "Développe sans prendre le centre : les Noirs peuvent jouer d5." },
    ],
  },
  { san: "e5", comment: "Les Noirs répondent symétriquement et contestent la case d4." },
  {
    san: "Nf3",
    comment: "Développement naturel et pression sur e5.",
    idea: "Développer en attaquant e5.",
    plan: "Jouer Bb5 ou Bc4 selon la réponse noire.",
    alternatives: [
      { san: "Bc4", verdict: "Giuoco Piano, plus direct mais avec moins de pression sur e5." },
      { san: "d4", verdict: "Ouvre le centre trop tôt, avant que les pièces soient développées." },
    ],
  },
  { san: "Nc6", comment: "Les Noirs défendent e5 et développent un cavalier." },
  {
    san: "Bb5",
    comment: "Le fou met la pression sur c6, défenseur de e5. C'est le coup caractéristique de l'Espagnole.",
    idea: "Attaquer indirectement e5 en visant c6.",
    plan: "Roquer, puis jouer d4 pour ouvrir le centre.",
    alternatives: [
      { san: "Bc4", verdict: "Plus tranquille ; les Noirs égalisent plus facilement." },
      { san: "d3", verdict: "Passif : le fou reste sans pression sur le centre." },
    ],
  },
  { san: "a6", comment: "Les Noirs chassent le fou pour gagner un tempo." },
  {
    san: "Ba4",
    comment: "Le fou recule mais reste sur la diagonale a4–e8 et conserve la pression sur c6.",
    idea: "Garder le fou actif sans l'échanger.",
    plan: "Re1, c3 et d4.",
    alternatives: [
      { san: "Bxc6", verdict: "Échange simple qui aide les Noirs à développer et à défendre e5." },
      { san: "Bd3", verdict: "Perd la pression sur c6 et bloque le pion d." },
    ],
  },
  { san: "Nf6", comment: "Les Noirs développent et attaquent e4." },
  {
    san: "O-O",
    comment: "Le roi blanc est en sécurité avant l'ouverture du centre.",
    idea: "Mettre le roi à l'abri.",
    plan: "Re1 pour soutenir e4, puis c3 et d4.",
    alternatives: [
      { san: "d4", verdict: "Prématuré : le roi resterait au centre pendant que les lignes s'ouvrent." },
      { san: "h3", verdict: "Coup utile mais lent ; les Noirs jouent d6 et consolident e5." },
    ],
  },
  { san: "Be7", comment: "Les Noirs préparent le roque." },
  {
    san: "Re1",
    comment: "La tour soutient e4 et occupe la colonne e.",
    idea: "Protéger e4 et préparer le milieu de jeu.",
    plan: "c3 puis d4.",
    alternatives: [
      { san: "d3", verdict: "Ferme la position et prive le fou b3 de sa grande diagonale." },
      { san: "Nc3", verdict: "Bloque le pion c et retarde c3, donc d4." },
    ],
  },
  { san: "b5", comment: "Les Noirs gagnent de l'espace et attaquent le fou." },
  {
    san: "Bb3",
    comment: "Le fou recule d'une case mais reste sur la diagonale du roi noir.",
    idea: "Conserver le fou sur la diagonale b3–g8.",
    plan: "c3 et d4.",
    alternatives: [
      { san: "d3", verdict: "Ignore l'attaque sur le fou : les Noirs jouent bxa4 et gagnent une pièce." },
      { san: "Nc3", verdict: "Développe mais ignore l'attaque sur le fou : les Noirs jouent bxa4." },
    ],
  },
  { san: "d6", comment: "Les Noirs consolident e5." },
  {
    san: "c3",
    comment: "Les Blancs préparent d4, le coup libérateur.",
    idea: "Soutenir d4.",
    plan: "d4 pour ouvrir le centre.",
    alternatives: [
      { san: "d4", verdict: "Immédiat, mais e5 reste solide et les pièces noires sont déjà prêtes." },
      { san: "Nc3", verdict: "Développe mais empêche c3 et retarde d4." },
    ],
  },
  { san: "O-O", comment: "Les deux rois sont en sécurité ; le centre va s'ouvrir." },
  {
    san: "d4",
    comment: "La rupture centrale intervient au bon moment : le roi est protégé et les pièces sont prêtes.",
    idea: "Ouvrir le centre quand le roi est en sécurité.",
    plan: "Après exd4, reprendre cxd4 et faire pression sur e5.",
    alternatives: [
      { san: "Qe2", verdict: "Renforce e4 mais ne prépare pas l'ouverture du centre ; les Noirs jouent exd4 au moment qui leur convient." },
      { san: "h3", verdict: "Coup utile mais lent ; les Noirs consolident e5 et gardent la tension." },
    ],
  },
  { san: "Bg4", comment: "Les Noirs clouent le cavalier f3 et contestent d4." },
  {
    san: "Be3",
    comment: "Les Blancs défendent d4 et visent c5.",
    idea: "Soutenir d4 et activer le fou.",
    plan: "Prendre en d4, puis utiliser la colonne e et la diagonale b3–g5.",
    alternatives: [
      { san: "Nbd2", verdict: "Développe mais laisse d4 fragile et le fou b3 sans soutien." },
      { san: "h3", verdict: "Perd le fil : les Noirs échangent en f3 et affaiblissent le roi." },
    ],
  },
];

const FRENCH_CHAIN_MOVES: CoachMove[] = [
  {
    san: "e4",
    comment: "Les Blancs prennent le centre.",
    idea: "Occuper e4.",
    plan: "Soutenir le centre avec d4.",
    alternatives: [
      { san: "d4", verdict: "Bon aussi, mais la Française pose des problèmes spécifiques après e4." },
      { san: "Nf3", verdict: "Développe sans prendre l'espace central." },
    ],
  },
  { san: "e6", comment: "La Française : les Noirs préparent d5." },
  {
    san: "d4",
    comment: "Les Blancs occupent le centre avec deux pions.",
    idea: "Construire un centre large.",
    plan: "Répondre à d5 par e5.",
    alternatives: [
      { san: "Nc3", verdict: "Développe mais permet d5 sans que les Blancs puissent jouer e5 aussi facilement." },
      { san: "e5", verdict: "Avance trop tôt et laisse le pion d4 sans soutien." },
    ],
  },
  { san: "d5", comment: "Les Noirs contestent e4." },
  {
    san: "e5",
    comment: "Les Blancs ferment le centre et gagnent de l'espace. Le jeu va se jouer sur les ailes.",
    idea: "Fermer le centre pour attaquer sur les ailes.",
    plan: "Soutenir d4 avec c3 et développer Nf3.",
    alternatives: [
      { san: "exd5", verdict: "Ouvre le jeu et permet aux Noirs de développer facilement." },
      { san: "Nc3", verdict: "Développe mais permet dxe4 et la tension tourne à l'avantage noir." },
    ],
  },
  { san: "c5", comment: "Les Noirs frappent la base de la chaîne, le pion d4." },
  {
    san: "c3",
    comment: "Les Blancs soutiennent d4 et préparent le développement.",
    idea: "Protéger d4.",
    plan: "Nf3, puis a3/b4 pour attaquer c5.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais laisse d4 fragile face à cxd4." },
      { san: "dxc5", verdict: "Échange qui affaiblit le contrôle du centre." },
    ],
  },
  { san: "Nc6", comment: "Les Noirs augmentent la pression sur d4." },
  {
    san: "Nf3",
    comment: "Le cavalier défend d4 et développe.",
    idea: "Défendre d4 en développant.",
    plan: "a3 et b4 pour gagner de l'espace.",
    alternatives: [
      { san: "Be3", verdict: "Développe mais ne défend pas d4." },
      { san: "a3", verdict: "Prématuré : Nf3 est plus utile tout de suite." },
    ],
  },
  { san: "Qb6", comment: "La dame attaque b2 et d4." },
  {
    san: "a3",
    comment: "Les Blancs empêchent Nb4 et préparent b4.",
    idea: "Contrôler b4.",
    plan: "b4 pour attaquer c5.",
    alternatives: [
      { san: "b3", verdict: "Plus lent et laisse la case b4 disponible pour le cavalier noir." },
      { san: "Be3", verdict: "Ignore la pression sur d4 et permet Nb4." },
    ],
  },
  { san: "Bd7", comment: "Les Noirs développent et préparent O-O-O." },
  {
    san: "b4",
    comment: "Les Blancs gagnent de l'espace et attaquent c5, la base de la chaîne noire.",
    idea: "Attaquer c5.",
    plan: "Après cxd4, reprendre cxd4 et garder le centre.",
    alternatives: [
      { san: "Be3", verdict: "Développe mais laisse c5 solide et la pression noire intacte." },
      { san: "b3", verdict: "Trop lent : les Noirs jouent cxd4 et égalisent." },
    ],
  },
  { san: "cxd4", comment: "Les Noirs échangent pour soulager la pression." },
  {
    san: "cxd4",
    comment: "Les Blancs reprennent et gardent un centre solide.",
    idea: "Garder la chaîne de pions.",
    plan: "Développer le fou et roquer.",
    alternatives: [
      { san: "Nxd4", verdict: "Le cavalier est exposé après Nxd4 et les Noirs gagnent des tempi." },
      { san: "Qxd4", verdict: "La dame sort trop tôt et devient une cible." },
    ],
  },
];

const ITALIAN_MOVES: CoachMove[] = [
  {
    san: "e4",
    comment: "Les Blancs prennent le centre.",
    idea: "Occuper e4.",
    plan: "Développer rapidement et préparer d4.",
    alternatives: [
      { san: "d4", verdict: "Bon aussi, mais l'Italienne repose sur un développement rapide après e4." },
      { san: "Nf3", verdict: "Développe sans prendre l'espace central." },
    ],
  },
  { san: "e5", comment: "Les Noirs répondent au centre." },
  {
    san: "Nf3",
    comment: "Développement et pression sur e5.",
    idea: "Développer en attaquant e5.",
    plan: "Jouer Bc4 pour viser f7.",
    alternatives: [
      { san: "Bc4", verdict: "Possible tout de suite, mais Nf3 est plus souple." },
      { san: "Nc3", verdict: "Développe sans attaquer e5." },
    ],
  },
  { san: "Nc6", comment: "Les Noirs défendent e5." },
  {
    san: "Bc4",
    comment: "Le fou vise f7, la case faible des Noirs.",
    idea: "Développer en visant f7.",
    plan: "c3 et d4 pour ouvrir le centre.",
    alternatives: [
      { san: "Bb5", verdict: "Espagnole : plus de pression sur e5, mais un jeu différent." },
      { san: "d3", verdict: "Passif et sans pression sur f7." },
    ],
  },
  { san: "Bc5", comment: "Les Noirs développent le fou et visent f2." },
  {
    san: "c3",
    comment: "Les Blancs préparent d4 et soutiennent le centre.",
    idea: "Préparer d4.",
    plan: "d4 pour ouvrir la position.",
    alternatives: [
      { san: "d3", verdict: "Plus lent et ferme la position." },
      { san: "Nc3", verdict: "Développe mais ne prépare pas d4." },
    ],
  },
  { san: "Nf6", comment: "Les Noirs développent et attaquent e4." },
  {
    san: "d4",
    comment: "La rupture centrale : les Blancs ouvrent la position avant que les Noirs ne roquent.",
    idea: "Ouvrir le centre.",
    plan: "Après exd4, reprendre avec cxd4.",
    alternatives: [
      { san: "O-O", verdict: "Plus prudent, mais les Noirs roquent et égalisent." },
      { san: "d3", verdict: "Ferme le jeu et laisse le fou c4 sans soutien central." },
    ],
  },
  { san: "exd4", comment: "Les Noirs prennent le pion central." },
  {
    san: "cxd4",
    comment: "Les Blancs reprennent avec un centre puissant.",
    idea: "Reconstruire le centre.",
    plan: "Développer le cavalier en c3 et roquer.",
    alternatives: [
      { san: "Nxd4", verdict: "Le cavalier est exposé après Nxd4." },
      { san: "Qxd4", verdict: "La dame sort trop tôt et devient une cible." },
    ],
  },
  { san: "Bb4+", comment: "Les Noirs donnent un échec pour ralentir le développement." },
  {
    san: "Nc3",
    comment: "Le cavalier bloque l'échec, développe une pièce et défend d4.",
    idea: "Bloquer l'échec en développant.",
    plan: "Roquer et jouer Be3.",
    alternatives: [
      { san: "Bd2", verdict: "Bloque l'échec mais enterre le fou et retarde le roque." },
      { san: "Nbd2", verdict: "Ne bloque pas l'échec : le roi reste exposé." },
    ],
  },
];

const CARLSBAD_MOVES: CoachMove[] = [
  {
    san: "d4",
    comment: "Les Blancs prennent le centre.",
    idea: "Occuper d4.",
    plan: "Soutenir le centre avec c4.",
    alternatives: [
      { san: "Nf3", verdict: "Développe sans prendre l'espace central." },
      { san: "e4", verdict: "Bon aussi, mais mène à une autre structure." },
    ],
  },
  { san: "d5", comment: "Les Noirs contestent le centre." },
  {
    san: "c4",
    comment: "Le gambit dame : les Blancs attaquent d5 et gagnent de l'espace.",
    idea: "Attaquer d5 et construire un centre large.",
    plan: "Développer Nc3 et Bg5.",
    alternatives: [
      { san: "Nf3", verdict: "Plus souple, mais c4 est l'idée directrice du gambit dame." },
      { san: "e3", verdict: "Ferme le fou c1 et retarde la pression sur d5." },
    ],
  },
  { san: "e6", comment: "Les Noirs défendent d5 et ouvrent la diagonale du fou f8." },
  {
    san: "Nc3",
    comment: "Le cavalier soutient c4 et contrôle d5/e4.",
    idea: "Développer en contrôlant le centre.",
    plan: "Bg5 pour clouer le cavalier f6.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais laisse c4 moins soutenu." },
      { san: "cxd5", verdict: "Échange trop tôt et donne aux Noirs un jeu facile." },
    ],
  },
  { san: "Nf6", comment: "Les Noirs développent et contrôlent e4." },
  {
    san: "cxd5",
    comment: "Les Blancs échangent pour fixer la structure : le pion noir restera isolé sur d5.",
    idea: "Créer une structure de Carlsbad.",
    plan: "Bg5, e3 et Bd3 pour attaquer d5 plus tard.",
    alternatives: [
      { san: "Bg5", verdict: "Garde la tension, mais les Noirs peuvent échanger en c4." },
      { san: "e3", verdict: "Solide, mais l'échange en d5 est l'idée de la variante." },
    ],
  },
  { san: "exd5", comment: "Les Noirs reprennent avec un pion isolé sur d5." },
  {
    san: "Bg5",
    comment: "Le fou cloue le cavalier f6 et augmente la pression sur d5.",
    idea: "Clouer le défenseur de d5.",
    plan: "e3 et Bd3 pour viser le roi noir.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais laisse le cavalier f6 libre." },
      { san: "e3", verdict: "Solide, mais Bg5 est plus actif." },
    ],
  },
  { san: "Be7", comment: "Les Noirs brisent le clouage et préparent le roque." },
  {
    san: "e3",
    comment: "Les Blancs ouvrent la diagonale du fou f1 et préparent le roque.",
    idea: "Développer le fou et sécuriser le roi.",
    plan: "Bd3, Qc2 et Nf3.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais bloque la dame et retarde e3." },
      { san: "f4", verdict: "Trop ambitieux : affaiblit le roi avant le roque." },
    ],
  },
  { san: "c6", comment: "Les Noirs consolident d5 et préparent le développement." },
  {
    san: "Bd3",
    comment: "Le fou vise h7 et soutient l'attaque sur l'aile roi.",
    idea: "Placer le fou sur la diagonale b1–h7.",
    plan: "Qc2, Nf3 et roquer.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais le fou reste passif en f1." },
      { san: "Qc2", verdict: "Possible, mais Bd3 est plus souple." },
    ],
  },
  { san: "Nbd7", comment: "Les Noirs développent et défendent d5." },
  {
    san: "Qc2",
    comment: "La dame soutient le centre et prépare la pression sur l'aile roi.",
    idea: "Coordonner la dame avec le fou d3.",
    plan: "Nf3, O-O et éventuellement Ne5.",
    alternatives: [
      { san: "Nf3", verdict: "Développe mais la dame reste moins active." },
      { san: "f4", verdict: "Affaiblit le roi avant le roque." },
    ],
  },
  { san: "O-O", comment: "Les Noirs mettent leur roi en sécurité." },
  {
    san: "Nf3",
    comment: "Le cavalier complète le développement et contrôle e5.",
    idea: "Développer la dernière pièce mineure.",
    plan: "Roquer et jouer Ne5 ou Rfe1.",
    alternatives: [
      { san: "Bxf6", verdict: "Échange le bon fou et aide les Noirs à défendre leur pion isolé." },
      { san: "h3", verdict: "Coup utile mais non urgent ; Nf3 reste le développement naturel." },
    ],
  },
  { san: "Re8", comment: "Les Noirs centralisent la tour et soutiennent e4." },
];

const KING_PAWN_MOVES: CoachMove[] = [
  {
    san: "Kd6",
    comment: "Le roi prend l'opposition et escorte le pion.",
    idea: "Activer le roi et prendre l'opposition.",
    plan: "Avancer le pion quand le roi contrôle la case de promotion.",
    alternatives: [
      { san: "Kf6", verdict: "Le roi s'éloigne du pion et laisse le roi noir revenir." },
      { san: "Kf5", verdict: "Le roi s'écarte du pion et perd l'opposition." },
    ],
  },
  { san: "Kd8", comment: "Le roi noir recule." },
  {
    san: "e6",
    comment: "Le pion avance quand le roi contrôle la case de promotion.",
    idea: "Faire avancer le pion protégé.",
    plan: "e7, puis promotion.",
    alternatives: [
      { san: "Kc5", verdict: "Le roi reste actif mais le pion n'avance pas." },
      { san: "Kd5", verdict: "Le roi s'écarte et laisse le roi noir approcher." },
    ],
  },
  { san: "Ke8", comment: "Le roi noir revient devant le pion." },
  {
    san: "e7",
    comment: "Le pion force le roi noir.",
    idea: "Pousser le pion jusqu'à la promotion.",
    plan: "Kd7 pour contrôler e8.",
    alternatives: [
      { san: "Ke5", verdict: "Trop lent : le roi noir peut revenir." },
      { san: "Kd5", verdict: "Le roi noir bloque le pion." },
    ],
  },
  { san: "Kf7", comment: "Le roi noir attaque le pion." },
  {
    san: "Kd7",
    comment: "Le roi blanc contrôle e8 et protège le pion.",
    idea: "Contrôler la case de promotion.",
    plan: "Promouvoir en e8.",
    alternatives: [
      { san: "Ke5", verdict: "Le roi noir prend le pion." },
      { san: "Kd5", verdict: "Le pion reste sans protection." },
    ],
  },
  { san: "Kf6", comment: "Le roi noir s'éloigne." },
  {
    san: "e8=Q",
    comment: "Promotion : la dame termine la conversion.",
    idea: "Promouvoir avec le roi qui contrôle la case.",
    plan: "Convertir la dame contre le roi seul.",
    alternatives: [
      { san: "e8=R", verdict: "Gagne aussi, mais la dame est plus simple à convertir." },
    ],
  },
];

const ROOK_MATE_MOVES: CoachMove[] = [
  {
    san: "Ra8",
    comment: "La tour coupe le roi sur la 8e rangée.",
    idea: "Couper le roi avec la tour.",
    plan: "Attendre que le roi noir monte, puis mater sur la rangée.",
    alternatives: [
      { san: "Rh1+", verdict: "Échec immédiat, mais le roi noir s'échappe vers g6." },
    ],
  },
  { san: "Kh6", comment: "Le roi noir monte." },
  {
    san: "Rh8#",
    comment: "La tour mate sur la rangée du roi, protégée par le roi blanc en f6.",
    idea: "Mater avec la tour soutenue par le roi.",
    plan: "La finale est terminée.",
    alternatives: [
      { san: "Ra6+", verdict: "Échec, mais le roi noir s'échappe en h5." },
    ],
  },
];

const MATE_QUEEN_ROOK_MOVES: CoachMove[] = [
  {
    san: "Qg8",
    comment: "La dame se place sur la 8e rangée et prépare le mat.",
    idea: "Couper le roi noir sur la 8e rangée.",
    plan: "Après Ka6, mater avec Qa8.",
    alternatives: [
      { san: "Qf7", verdict: "Ne mate pas : le roi noir peut aller en a6." },
      { san: "Rb8", verdict: "Échec, mais le roi noir s'échappe en a6." },
    ],
  },
  { san: "Ka6", comment: "Le roi noir cherche une case." },
  {
    san: "Qa8#",
    comment: "La dame mate sur la 8e rangée, contrôlée par la tour b2.",
    idea: "Utiliser la tour pour contrôler la rangée.",
    plan: "La finale est terminée.",
    alternatives: [
      { san: "Qb8", verdict: "Ne mate pas : le roi noir peut aller en a5." },
    ],
  },
];

const MATE_TWO_ROOKS_MOVES: CoachMove[] = [
  {
    san: "Ree7",
    comment: "La tour e6 se place en e7 et coupe la 7e rangée.",
    idea: "Couper le roi sur la 7e rangée avec une tour.",
    plan: "Après Kb8, mater avec Rd8.",
    alternatives: [
      { san: "Rd8+", verdict: "Échec, mais le roi noir s'échappe en b7." },
      { san: "Re8+", verdict: "Échec, mais le roi noir va en b7." },
    ],
  },
  { san: "Kb8", comment: "Le roi noir recule." },
  {
    san: "Rd8#",
    comment: "La tour d7 mate sur la 8e rangée, la 7e étant contrôlée par la tour e7.",
    idea: "Mater avec les deux tours.",
    plan: "La finale est terminée.",
    alternatives: [
      { san: "Re8+", verdict: "Échec, mais le roi noir peut aller en b7." },
    ],
  },
];

export const COACH_LESSONS: CoachLesson[] = [
  {
    id: "openings-spanish",
    moduleId: "openings",
    title: "Espagnole fermée — construire le centre",
    objective: "Comprendre pourquoi les Blancs jouent Bb5, puis préparent d4.",
    level: "800–1200",
    intro:
      "L'Espagnole n'est pas une suite de coups à mémoriser : chaque coup prépare la rupture d4. Suivez la partie et regardez comment le roi est sécurisé avant l'ouverture du centre.",
    startFen: START_FEN,
    coachColor: "w",
    moves: SPANISH_CLOSED_MOVES,
    keyTakeaway: "Roquer, soutenir e4 avec Re1, puis ouvrir le centre avec d4 quand le roi est en sécurité.",
    task: {
      prompt: "Après avoir roqué et joué c3, quel coup libère le centre blanc ?",
      options: [
        { id: "d4", label: "d4", correct: true, feedback: "Oui : d4 ouvre le centre alors que le roi est déjà en sécurité." },
        { id: "dxe5", label: "dxe5", correct: false, feedback: "Cela simplifie trop et ne pose pas de problème aux Noirs." },
        { id: "Nbd2", label: "Nbd2", correct: false, feedback: "C'est un développement utile, mais le coup libérateur est d4." },
      ],
      explanation: "d4 est le coup libérateur : il ouvre la position au moment où le roi blanc est protégé et où les pièces sont prêtes.",
    },
  },
  {
    id: "openings-italian",
    moduleId: "openings",
    title: "Italienne — développer avant d'attaquer",
    objective: "Voir comment c3 et d4 ouvrent le centre, puis comment Nc3 bloque un échec utilement.",
    level: "400–800",
    intro:
      "L'Italienne apprend à développer toutes les pièces avant de lancer une attaque. Ici, le fou vise f7, mais le vrai objectif est la rupture d4.",
    startFen: START_FEN,
    coachColor: "w",
    moves: ITALIAN_MOVES,
    keyTakeaway: "Développer, préparer d4, puis bloquer les échecs en développant une pièce plutôt qu'en reculant.",
    task: {
      prompt: "Après ...Bb4+, pourquoi Nc3 est-il le meilleur coup ?",
      options: [
        {
          id: "block",
          label: "Il bloque l'échec, développe un cavalier et défend d4.",
          correct: true,
          feedback: "Exact : un seul coup règle l'échec, développe et soutient le centre.",
        },
        {
          id: "pawn",
          label: "Il gagne un pion.",
          correct: false,
          feedback: "Non, Nc3 ne gagne aucun pion : il bloque l'échec et développe.",
        },
        {
          id: "king",
          label: "Il met le roi à l'abri.",
          correct: false,
          feedback: "Le roi n'est pas déplacé ; c'est le cavalier qui bloque l'échec.",
        },
      ],
      explanation: "Nc3 est le coup le plus économique : il bloque l'échec, développe une pièce et défend d4 en même temps.",
    },
  },
  {
    id: "middlegame-french",
    moduleId: "middlegame",
    title: "Française — jouer contre la chaîne e5/d4",
    objective: "Comprendre comment les Blancs attaquent la base c5 et utilisent l'espace.",
    level: "1200–1600",
    intro:
      "Dans la Française, les Blancs ferment le centre avec e5. Le jeu se déplace alors sur les ailes : les Blancs attaquent c5, la base de la chaîne noire.",
    startFen: START_FEN,
    coachColor: "w",
    moves: FRENCH_CHAIN_MOVES,
    keyTakeaway: "Quand le centre est fermé, attaquer la base de la chaîne adverse et gagner de l'espace sur l'aile.",
    task: {
      prompt: "Pourquoi les Blancs jouent-ils b4 dans cette Française ?",
      options: [
        {
          id: "space",
          label: "Pour gagner de l'espace et attaquer c5, la base de la chaîne noire.",
          correct: true,
          feedback: "Oui : b4 fixe et attaque c5, pendant que le centre reste fermé.",
        },
        {
          id: "king",
          label: "Pour attaquer directement le roi noir.",
          correct: false,
          feedback: "Le roi noir est encore au centre ; b4 vise c5, pas le roi.",
        },
        {
          id: "queen",
          label: "Pour échanger les dames.",
          correct: false,
          feedback: "b4 ne force aucun échange de dames : il attaque la chaîne de pions.",
        },
      ],
      explanation: "b4 gagne de l'espace et attaque c5, la base de la chaîne noire. C'est le plan typique quand le centre est fermé.",
    },
  },
  {
    id: "middlegame-spanish-plan",
    moduleId: "middlegame",
    title: "Espagnole — le plan d4 et la case c5",
    objective: "Relier l'ouverture au milieu de jeu : d4, puis la case c5.",
    level: "1600–2000",
    intro:
      "La même Espagnole, lue cette fois comme un plan de milieu de jeu. Après d4, les Blancs veulent ouvrir la colonne e et utiliser la case c5.",
    startFen: START_FEN,
    coachColor: "w",
    moves: SPANISH_CLOSED_MOVES,
    keyTakeaway: "Une ouverture n'a de valeur que si elle mène à un plan : ici d4, la colonne e et la case c5.",
    task: {
      prompt: "Quelle case les Blancs veulent-ils utiliser après la rupture d4 ?",
      options: [
        { id: "c5", label: "c5", correct: true, feedback: "Oui : c5 est une case forte, souvent occupée par un cavalier ou contrôlée par le fou." },
        { id: "f5", label: "f5", correct: false, feedback: "f5 est loin du plan : les Blancs jouent au centre et sur la colonne e." },
        { id: "h5", label: "h5", correct: false, feedback: "h5 n'a rien à voir avec le plan d4 et la pression sur e5." },
      ],
      explanation: "Après d4, les Blancs cherchent à ouvrir la colonne e et à utiliser c5, une case forte au cœur du dispositif noir.",
    },
  },
  {
    id: "endgames-king-pawn",
    moduleId: "endgames",
    title: "Roi + pion — l'opposition",
    objective: "Convertir roi + pion en promotion en utilisant l'opposition.",
    level: "1200–1600",
    intro:
      "Une finale roi + pion se gagne avec le roi devant le pion. L'opposition et le contrôle de la case de promotion comptent plus que la vitesse.",
    startFen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    coachColor: "w",
    moves: KING_PAWN_MOVES,
    keyTakeaway: "Le roi doit contrôler la case de promotion avant que le pion n'avance.",
    task: {
      prompt: "Pourquoi Kd7 est-il essentiel avant la promotion ?",
      options: [
        {
          id: "control",
          label: "Il contrôle e8 et protège le pion.",
          correct: true,
          feedback: "Oui : sans ce contrôle, le roi noir bloquerait ou prendrait le pion.",
        },
        {
          id: "attack",
          label: "Il attaque le roi noir.",
          correct: false,
          feedback: "Le roi noir n'est pas attaqué ; Kd7 contrôle surtout la case de promotion.",
        },
        {
          id: "castle",
          label: "Il prépare le roque.",
          correct: false,
          feedback: "Le roque n'existe plus en finale : il s'agit de contrôler e8.",
        },
      ],
      explanation: "Kd7 contrôle e8 et protège le pion e7. La promotion devient alors possible sans perdre le pion.",
    },
  },
  {
    id: "endgames-rook-mate",
    moduleId: "endgames",
    title: "Tour contre roi — couper puis mater",
    objective: "Mater avec la tour en utilisant le roi pour couvrir les cases de fuite.",
    level: "800–1200",
    intro:
      "La tour seule ne mate pas : il faut le roi pour couvrir les cases de fuite. Ici, la tour coupe la 8e rangée, puis mate quand le roi noir est assez haut.",
    startFen: "8/7k/5K2/8/8/8/8/R7 w - - 0 1",
    coachColor: "w",
    moves: ROOK_MATE_MOVES,
    keyTakeaway: "La tour coupe une rangée, le roi couvre les cases de fuite, puis la tour mate sur la rangée du roi.",
    task: {
      prompt: "Pourquoi Rh8 est-il mat ?",
      options: [
        {
          id: "mate",
          label: "La tour contrôle la 8e rangée et le roi noir n'a aucune case ni capture.",
          correct: true,
          feedback: "Oui : le roi blanc couvre g6/g7 et la tour contrôle la rangée.",
        },
        {
          id: "check",
          label: "Le roi blanc est en échec.",
          correct: false,
          feedback: "Non, c'est le roi noir qui est en échec et mat.",
        },
        {
          id: "capture",
          label: "La tour prend la dame noire.",
          correct: false,
          feedback: "Il n'y a pas de dame noire : la tour mate sur la rangée.",
        },
      ],
      explanation: "Rh8 mate : la tour contrôle la 8e rangée, le roi blanc couvre g6/g7, et le roi noir n'a ni case de fuite ni capture de la tour.",
    },
  },
  {
    id: "calculation-queen-rook",
    moduleId: "calculation",
    title: "Mat en 2 — dame et tour",
    objective: "Calculer un mat en 2 en utilisant la tour pour contrôler la rangée.",
    level: "1600–2000",
    intro:
      "Le premier coup n'est pas toujours un échec. Ici, la dame se place d'abord, puis mate sur la rangée grâce au contrôle de la tour.",
    startFen: "5Q2/k7/8/8/K7/8/1R6/8 w - - 0 1",
    coachColor: "w",
    moves: MATE_QUEEN_ROOK_MOVES,
    keyTakeaway: "Chercher le coup qui prépare le mat, même s'il n'est pas un échec immédiat.",
    task: {
      prompt: "Pourquoi Qg8 est-il le premier coup du mat en 2 ?",
      options: [
        {
          id: "prepare",
          label: "Il place la dame sur la 8e rangée et prépare Qa8#.",
          correct: true,
          feedback: "Oui : après Ka6, Qa8 mate grâce au contrôle de la tour b2.",
        },
        {
          id: "check",
          label: "Il donne échec et force le roi en a6.",
          correct: false,
          feedback: "Qg8 n'est pas un échec : il prépare le mat sur la rangée.",
        },
        {
          id: "capture",
          label: "Il gagne un pion.",
          correct: false,
          feedback: "Il n'y a pas de pion à prendre : l'objectif est le mat.",
        },
      ],
      explanation: "Qg8 place la dame sur la 8e rangée. Après Ka6, Qa8 mate : la tour b2 contrôle la rangée et le roi blanc couvre les cases de fuite.",
    },
  },
  {
    id: "calculation-two-rooks",
    moduleId: "calculation",
    title: "Mat en 2 — deux tours",
    objective: "Coordonner deux tours pour couper puis mater.",
    level: "2000+",
    intro:
      "Avec deux tours, une tour coupe la rangée et l'autre mate. L'ordre des coups est crucial : un échec trop tôt laisse le roi s'échapper.",
    startFen: "2k5/3R4/4R3/6K1/8/8/8/8 w - - 0 1",
    coachColor: "w",
    moves: MATE_TWO_ROOKS_MOVES,
    keyTakeaway: "Couper la rangée avec une tour, puis mater avec l'autre : ne pas donner l'échec trop tôt.",
    task: {
      prompt: "Pourquoi Ree7 est-il préférable à un échec immédiat ?",
      options: [
        {
          id: "cut",
          label: "Il coupe la 7e rangée et prépare Rd8#.",
          correct: true,
          feedback: "Oui : après Kb8, Rd8 mate car la 7e rangée est contrôlée.",
        },
        {
          id: "check",
          label: "Il donne échec et force le roi en b8.",
          correct: false,
          feedback: "Ree7 n'est pas un échec : il coupe la rangée avant de mater.",
        },
        {
          id: "trade",
          label: "Il échange une tour.",
          correct: false,
          feedback: "Il n'y a pas d'échange : les deux tours restent sur l'échiquier.",
        },
      ],
      explanation: "Ree7 coupe la 7e rangée. Après Kb8, Rd8 mate : la tour e7 contrôle la 7e rangée et la tour d7 mate sur la 8e.",
    },
  },
  {
    id: "pawn-structure-french",
    moduleId: "pawn-structure",
    title: "Française — lire la chaîne e5/d4",
    objective: "Identifier la base d'une chaîne de pions et le plan qui l'attaque.",
    level: "1200–1600",
    intro:
      "La chaîne blanche e5/d4 fait face à la chaîne noire d5/c5. La base blanche est d4, la base noire est c5. Comprendre cela donne le plan.",
    startFen: START_FEN,
    coachColor: "w",
    moves: FRENCH_CHAIN_MOVES,
    keyTakeaway: "Dans une chaîne fermée, attaquer la base adverse et défendre sa propre base.",
    task: {
      prompt: "Quelle est la base de la chaîne noire dans cette Française ?",
      options: [
        { id: "c5", label: "c5", correct: true, feedback: "Oui : c5 est la base de la chaîne noire, et b4 la cible." },
        { id: "d5", label: "d5", correct: false, feedback: "d5 est le sommet de la chaîne, pas sa base." },
        { id: "e6", label: "e6", correct: false, feedback: "e6 soutient d5 mais n'est pas la base de la chaîne." },
      ],
      explanation: "La chaîne noire est d5/c5 : c5 est la base, car c'est le pion le plus arriéré. Les Blancs jouent b4 pour l'attaquer.",
    },
  },
  {
    id: "pawn-structure-carlsbad",
    moduleId: "pawn-structure",
    title: "Carlsbad — le pion isolé sur d5",
    objective: "Reconnaître la structure de Carlsbad et le plan contre le pion isolé.",
    level: "1600–2000",
    intro:
      "Après l'échange en d5, les Noirs gardent un pion isolé. Les Blancs veulent le bloquer, le fixer et l'attaquer, tout en préparant l'attaque sur l'aile roi.",
    startFen: START_FEN,
    coachColor: "w",
    moves: CARLSBAD_MOVES,
    keyTakeaway: "Un pion isolé doit être bloqué et attaqué ; les pièces lourdes et les mineures se coordonnent contre lui.",
    task: {
      prompt: "Pourquoi le pion d5 noir est-il une cible durable ?",
      options: [
        {
          id: "isolated",
          label: "Il est isolé : aucun pion noir ne peut le défendre.",
          correct: true,
          feedback: "Oui : un pion isolé reste une faiblesse tant que les pièces ne peuvent pas le soutenir.",
        },
        {
          id: "passed",
          label: "C'est un pion passé prêt à promouvoir.",
          correct: false,
          feedback: "Il n'est pas passé : le pion blanc c4 a disparu, mais le pion d5 reste bloqué et attaquable.",
        },
        {
          id: "doubled",
          label: "Il est doublé.",
          correct: false,
          feedback: "Il n'est pas doublé : c'est un pion isolé sur la colonne d.",
        },
      ],
      explanation: "Le pion d5 est isolé : aucun pion noir ne peut le défendre. Les Blancs le bloquent avec e3/Bd3 et l'attaquent avec les pièces.",
    },
  },
];

export function moduleById(id: CoachModuleId): CoachModule {
  return COACH_MODULES.find((module) => module.id === id) ?? COACH_MODULES[0];
}

export function lessonsForModule(id: CoachModuleId): CoachLesson[] {
  return COACH_LESSONS.filter((lesson) => lesson.moduleId === id);
}

export function lessonById(id: string): CoachLesson | undefined {
  return COACH_LESSONS.find((lesson) => lesson.id === id);
}

/**
 * Replay a lesson with chess.js. Throws when a move or a rejected alternative
 * is illegal: the content is curated and must be valid before it reaches the UI.
 */
export function coachSteps(lesson: CoachLesson): CoachStep[] {
  const game = new Chess(lesson.startFen);
  const steps: CoachStep[] = [];
  for (const [index, move] of lesson.moves.entries()) {
    const fenBefore = game.fen();
    const color = game.turn();
    let played;
    try {
      played = game.move(move.san);
    } catch {
      throw new Error(
        `Coup illégal « ${move.san} » dans la leçon ${lesson.id} (position ${fenBefore}).`
      );
    }
    if (!played) {
      throw new Error(
        `Coup illégal « ${move.san} » dans la leçon ${lesson.id} (position ${fenBefore}).`
      );
    }
    if (color === lesson.coachColor && move.alternatives) {
      for (const alternative of move.alternatives) {
        try {
          const clone = new Chess(fenBefore);
          clone.move(alternative.san);
        } catch {
          throw new Error(
            `Alternative illégale « ${alternative.san} » dans la leçon ${lesson.id} (position ${fenBefore}).`
          );
        }
      }
    }
    steps.push({
      index: index + 1,
      san: played.san,
      color,
      from: played.from,
      to: played.to,
      promotion: played.promotion,
      fenBefore,
      fenAfter: game.fen(),
      comment: move.comment,
      idea: move.idea,
      plan: move.plan,
      alternatives: move.alternatives,
    });
  }
  return steps;
}

/** The module that best matches the player's Elo. */
export function recommendedCoachModule(elo: number): CoachModuleId {
  if (elo < 800) return "calculation";
  if (elo < 1200) return "openings";
  if (elo < 1600) return "middlegame";
  if (elo < 2000) return "endgames";
  return "pawn-structure";
}

export interface CoachProgress {
  completed: string[];
  quiz: Record<string, { correct: boolean; at: number }>;
}

export const COACH_PROGRESS_KEY = "chesscoach.coach.v1";

export function emptyCoachProgress(): CoachProgress {
  return { completed: [], quiz: {} };
}

export function normalizeCoachProgress(input: unknown): CoachProgress {
  if (!input || typeof input !== "object") return emptyCoachProgress();
  const raw = input as Partial<CoachProgress>;
  const completed = Array.isArray(raw.completed)
    ? raw.completed.filter((id): id is string => typeof id === "string")
    : [];
  const quiz: CoachProgress["quiz"] = {};
  if (raw.quiz && typeof raw.quiz === "object") {
    for (const [id, value] of Object.entries(raw.quiz)) {
      if (
        value &&
        typeof value === "object" &&
        typeof (value as { correct?: unknown }).correct === "boolean"
      ) {
        quiz[id] = {
          correct: (value as { correct: boolean }).correct,
          at: typeof (value as { at?: unknown }).at === "number" ? (value as { at: number }).at : 0,
        };
      }
    }
  }
  return { completed, quiz };
}

export function loadCoachProgress(): CoachProgress {
  if (typeof localStorage === "undefined") return emptyCoachProgress();
  try {
    const raw = localStorage.getItem(COACH_PROGRESS_KEY);
    if (!raw) return emptyCoachProgress();
    return normalizeCoachProgress(JSON.parse(raw));
  } catch {
    return emptyCoachProgress();
  }
}

export function saveCoachProgress(progress: CoachProgress): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(COACH_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Storage can be unavailable in private mode; the lesson still works.
  }
}

export function markLessonComplete(
  progress: CoachProgress,
  lessonId: string,
  correct: boolean
): CoachProgress {
  const completed = correct
    ? Array.from(new Set([...progress.completed, lessonId]))
    : progress.completed;
  return {
    completed,
    quiz: {
      ...progress.quiz,
      [lessonId]: { correct, at: Date.now() },
    },
  };
}

export function isLessonComplete(progress: CoachProgress, lessonId: string): boolean {
  return progress.completed.includes(lessonId);
}

export function moduleProgress(
  progress: CoachProgress,
  moduleId: CoachModuleId
): { done: number; total: number; percent: number } {
  const lessons = lessonsForModule(moduleId);
  const done = lessons.filter((lesson) => isLessonComplete(progress, lesson.id)).length;
  return {
    done,
    total: lessons.length,
    percent: lessons.length ? (done / lessons.length) * 100 : 0,
  };
}
