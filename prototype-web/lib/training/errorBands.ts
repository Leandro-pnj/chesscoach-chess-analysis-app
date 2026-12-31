import { Chess } from "chess.js";
import type { Color } from "../chess";
import type { ClassificationKey } from "../engine/classify";
import { winningCaptures } from "./see";

/**
 * Typical mistakes by Elo band, used by the « Erreurs courantes de mon Elo »
 * exercise. The content is curated from three public sources (see
 * `ERROR_BAND_SOURCES`) and every starting position below was validated with
 * chess.js. The diagnosis is based on observable signals in the position
 * (winning captures, loose pieces, king attackers, pawn weaknesses), never on
 * an invented engine score.
 */

export type ErrorBandId = "400-800" | "800-1200" | "1200-1600" | "1600-2000" | "2000+";

export type ErrorCategory =
  | "hanging"
  | "missed-tactics"
  | "king-safety"
  | "structure"
  | "calculation"
  | "endgame"
  | "opening"
  | "plan"
  | "fine";

export type ErrorSeverity = "fine" | "inaccuracy" | "mistake" | "blunder";

export interface ErrorBandSource {
  id: string;
  title: string;
  author: string;
  url: string;
  /** Short, faithful summary of what the source says. */
  finding: string;
}

export interface ErrorBandTypicalError {
  id: string;
  category: ErrorCategory;
  name: string;
  description: string;
  /** How the provoke-style bot tries to create the situation. */
  signal: string;
  fix: string;
  /** Targeted remediation shown in the final report. */
  drill: string;
  sourceIds: string[];
}

export interface ErrorBandStart {
  label: string;
  fen: string;
  /** SAN moves from the initial position, used for the move-list prefix. */
  moves: string[];
  userColor: Color;
}

export interface ErrorBand {
  id: ErrorBandId;
  label: string;
  min: number;
  /** Exclusive upper bound; `null` for the open-ended last band. */
  max: number | null;
  summary: string;
  priority: string;
  errors: ErrorBandTypicalError[];
  start: ErrorBandStart;
  sourceIds: string[];
  /** Used when a diagnosed category has no exact entry in the band. */
  fallbackErrorId: string;
}

export const ERROR_BAND_SOURCES: ErrorBandSource[] = [
  {
    id: "chessmind",
    title: "How to Get Better at Chess: A GM's Plan by Rating",
    author: "GM Mauricio Flores Rios — ChessMind AI",
    url: "https://chessmind.ai/guide/improvement/how-to-get-better-at-chess",
    finding:
      "Sous 800 : pièces en prise. 800–1200 : tactiques de base. 1200–1600 : absence de plans et échanges sans but. 1600–1900 : technique de finale et calcul. 1900+ : ouverture, prophylaxie et évaluation.",
  },
  {
    id: "thechessworld",
    title: "11 Most Common Chess Mistakes by Rating (Explained with Fixes)",
    author: "Prasanna Kumar — TheChessWorld",
    url: "https://thechessworld.com/articles/general-information/most-common-chess-mistakes-by-rating-explained-with-fixes/",
    finding:
      "0–800 : pièces en prise et dame sortie trop tôt. 800–1200 : même pièce jouée plusieurs fois, réflexion à un seul coup, échanges sans but. 1200–1600 : sécurité du roi, faiblesses statiques, plan adverse ignoré. 1600–2000 : attaques prématurées, coups trop tranquilles, finales incomplètes.",
  },
  {
    id: "firechess",
    title: "Chess Skill Levels Explained",
    author: "FireChess",
    url: "https://www.firechess.com/blog/chess-skill-levels-explained",
    finding:
      "Vers 1200 : ACPL ~110, vision tactique, pièces en prise et fourchettes. Vers 1500 : ACPL ~75, erreurs stratégiques, tension et passivité. Vers 1800 : ACPL ~52, profondeur de calcul et technique de finale. Vers 2000 : ACPL ~38, consistance, conversion et ouverture.",
  },
];

export interface BandDivergence {
  topic: string;
  detail: string;
}

/**
 * The three sources do not use identical boundaries. The app keeps five
 * practical bands and states the disagreements instead of hiding them.
 */
export const ERROR_BAND_DIVERGENCES: BandDivergence[] = [
  {
    topic: "Où s'arrêtent les problèmes tactiques ?",
    detail:
      "ChessMind les place surtout entre 800 et 1200, alors que FireChess décrit encore la vision tactique et les pièces en prise vers 1200–1500. TheChessWorld insiste sur les pièces en prise jusqu'à 800. La tranche 800–1200 de l'app travaille donc les motifs tactiques, et la tranche 1200–1600 les reprend lorsqu'ils sont liés à la sécurité du roi.",
  },
  {
    topic: "Plans, structure et sécurité du roi",
    detail:
      "ChessMind situe l'absence de plans vers 1200–1600. TheChessWorld ajoute dans la même tranche la sécurité du roi et les faiblesses statiques, tandis que FireChess parle d'erreurs stratégiques vers 1500. L'app regroupe ces trois symptômes dans 1200–1600.",
  },
  {
    topic: "Technique de finale",
    detail:
      "ChessMind la place en 1600–1900, TheChessWorld en 1600–2000 et FireChess vers 1800. La tranche 1600–2000 de l'app la considère comme une erreur majeure, sans prétendre qu'elle disparaît ensuite.",
  },
  {
    topic: "Frontière du haut niveau",
    detail:
      "ChessMind utilise 1900+, FireChess analyse 2000. La tranche 2000+ de l'app regroupe les deux et met l'accent sur le calcul, la constance et la prophylaxie.",
  },
];

const START_400_800: ErrorBandStart = {
  label: "Italienne – Four Knights",
  fen: "r1bqkb1r/ppp2ppp/2n2n2/3pp1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5",
  moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5"],
  userColor: "w",
};

const START_800_1200: ErrorBandStart = {
  label: "Espagnole – fermée",
  fen: "r1bqk2r/1pppbppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 4 6",
  moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7"],
  userColor: "w",
};

const START_1200_1600: ErrorBandStart = {
  label: "Gambit dame refusé",
  fen: "rnbq1rk1/ppp1bppp/4pn2/3p2B1/2PP4/2N1P3/PP3PPP/R2QKBNR w KQ - 1 6",
  moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7", "e3", "O-O"],
  userColor: "w",
};

const START_1600_2000: ErrorBandStart = {
  label: "Sicilienne – Najdorf",
  fen: "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6",
  moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"],
  userColor: "w",
};

const START_2000_PLUS: ErrorBandStart = {
  label: "Indienne de la dame",
  fen: "rn1qk2r/pbppbppp/1p2pn2/8/2PP4/5NP1/PP2PPBP/RNBQK2R w KQkq - 3 6",
  moves: ["d4", "Nf6", "c4", "e6", "Nf3", "b6", "g3", "Bb7", "Bg2", "Be7"],
  userColor: "w",
};

export const ERROR_BANDS: ErrorBand[] = [
  {
    id: "400-800",
    label: "400–800",
    min: 400,
    max: 800,
    summary:
      "Les parties se décident souvent sur une pièce en prise, une dame sortie trop tôt ou une capture gagnante non vue.",
    priority: "Vérifier les pièces non défendues et les captures adverses avant chaque coup.",
    sourceIds: ["chessmind", "thechessworld"],
    start: START_400_800,
    fallbackErrorId: "hanging-piece",
    errors: [
      {
        id: "hanging-piece",
        category: "hanging",
        name: "Pièce laissée en prise",
        description:
          "Une pièce non défendue ou insuffisamment défendue peut être prise après un coup d'attaque simple.",
        signal:
          "Le bot laisse des pièces se toucher et crée des captures gratuites, sans annoncer la menace.",
        fix:
          "Avant chaque coup : regarder toutes les captures adverses, puis vérifier si la pièce qui vient de bouger est défendue.",
        drill:
          "Rejouez la position et cherchez toutes les captures adverses avant de choisir votre coup.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "early-queen",
        category: "opening",
        name: "Dame sortie trop tôt",
        description:
          "La dame part en chasse, prend des pions ou attaque seule, puis devient une cible facile.",
        signal:
          "Le bot développe ses pièces et attaque la dame dès qu'elle s'aventure.",
        fix:
          "Développer cavaliers et fous avant la dame. Ne pas prendre de pions avec la dame si cela la retarde.",
        drill:
          "Rejouez l'ouverture en développant une pièce mineure par coup, sans bouger la dame deux fois.",
        sourceIds: ["thechessworld"],
      },
      {
        id: "missed-capture",
        category: "missed-tactics",
        name: "Capture gagnante manquée",
        description:
          "Une pièce adverse est prenable avec un gain matériel, mais le coup joué l'ignore.",
        signal:
          "Le bot laisse des échanges favorables et des pièces mal défendues sur l'échiquier.",
        fix:
          "Scanner toutes les captures, les échecs et les menaces avant de choisir. Le premier candidat n'est pas toujours le bon.",
        drill:
          "Ouvrez l'exercice Tactiques et refaites cinq positions en cherchant d'abord toutes les captures.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "king-in-center",
        category: "king-safety",
        name: "Roi laissé au centre",
        description:
          "Le roi reste au centre, souvent sans roque, et devient la cible dès que les colonnes et les diagonales s'ouvrent.",
        signal:
          "Le bot ouvre le centre et braque ses pièces vers la colonne du roi non roqué.",
        fix:
          "Roquer tôt quand c'est possible. Si le roque est retardé, garder le centre fermé et éviter d'ouvrir des lignes vers le roi.",
        drill:
          "Rejouez l'ouverture et roquez avant le dixième coup, sauf raison tactique précise.",
        sourceIds: ["thechessworld"],
      },
      {
        id: "aimless-moves",
        category: "plan",
        name: "Coups sans but",
        description:
          "Les pièces changent de case sans intention claire : ni menace, ni défense précise, ni case cible. La position ne progresse pas.",
        signal:
          "Le bot améliore ses pièces pendant que le joueur répète des coups neutres.",
        fix:
          "Avant chaque coup, formuler une intention : attaquer une pièce, occuper une case, préparer une poussée ou parer une menace.",
        drill:
          "Rejouez la position et nommez à voix haute l'objectif de votre coup avant de le jouer.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "doubled-pawn-recapture",
        category: "structure",
        name: "Reprise qui double les pions",
        description:
          "La reprise se fait automatiquement avec le mauvais pion : pions doublés ou isolés, sans compensation pour le reste de la partie.",
        signal:
          "Le bot échange au bon moment pour laisser le joueur créer une faiblesse de pions durable.",
        fix:
          "Avant de reprendre, regarder les deux pions possibles et choisir celui qui garde la structure la plus saine.",
        drill:
          "Rejouez la position et comptez les pions doublés et isolés après chaque échange.",
        sourceIds: ["thechessworld", "chessmind"],
      },
      {
        id: "forgot-opponent-reply",
        category: "calculation",
        name: "Réponse adverse oubliée",
        description:
          "Le coup joué ne tient compte que de sa propre idée : l'échec, la capture ou la contre-attaque adverse n'ont pas été vérifiés.",
        signal:
          "Le bot répond par l'échec ou la capture la plus directe dès que le coup joué ignore sa réplique.",
        fix:
          "Avant de valider un coup, vérifier les échecs, captures et menaces de l'adversaire dans la position qui suit.",
        drill:
          "Rejouez la position et listez les échecs et captures adverses avant chaque coup.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "passive-endgame-king",
        category: "endgame",
        name: "Roi passif en finale",
        description:
          "Le roi reste sur sa case de départ ou derrière ses pions alors que la finale demande de l'activer et de marcher vers le centre.",
        signal:
          "Le bot simplifie vers une finale et active son roi avant le joueur.",
        fix:
          "En finale, amener le roi au centre dès que les dames ont disparu. Le roi est une pièce active, pas une pièce à protéger.",
        drill:
          "Ouvrez Finales et mater le roi seul en amenant d'abord votre roi au centre.",
        sourceIds: ["chessmind", "firechess"],
      },
    ],
  },
  {
    id: "800-1200",
    label: "800–1200",
    min: 800,
    max: 1200,
    summary:
      "Les motifs tactiques simples restent fragiles, et beaucoup de coups sont joués sans vérifier la réponse adverse.",
    priority: "Après chaque candidat, calculer la réponse forcée de l'adversaire.",
    sourceIds: ["chessmind", "thechessworld", "firechess"],
    start: START_800_1200,
    fallbackErrorId: "one-move-thinking",
    errors: [
      {
        id: "one-move-thinking",
        category: "calculation",
        name: "Réflexion à un seul coup",
        description:
          "Le joueur joue sa menace sans regarder la réplique, souvent une contre-attaque immédiate.",
        signal:
          "Le bot répond par une contre-attaque concrète dès que la menace ne tient pas.",
        fix:
          "Pour chaque candidat, jouer la réponse adverse dans sa tête avant de valider. Si elle est forte, chercher un autre coup.",
        drill:
          "Rejouez la position et annoncez à voix haute la réponse adverse avant de jouer.",
        sourceIds: ["thechessworld", "firechess"],
      },
      {
        id: "aimless-exchange",
        category: "plan",
        name: "Échange sans but",
        description:
          "Une pièce active est échangée contre une pièce passive, ou un échange aide simplement le développement adverse.",
        signal:
          "Le bot propose des échanges qui semblent naturels mais qui augmentent son activité.",
        fix:
          "N'échanger que si cela améliore la position : activité des pièces, structure de pions ou sécurité du roi.",
        drill:
          "Avant chaque échange, comparez la pièce qui part et celle qui reste : qui est plus active après ?",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "fork-pin",
        category: "missed-tactics",
        name: "Fourchette ou clouage manqué",
        description:
          "Les motifs tactiques de base (fourchette, clouage, attaque double, enfilade) ne sont pas repérés.",
        signal:
          "Le bot aligne ses pièces et crée des fourchettes ou des clouages sans les signaler.",
        fix:
          "Entraîner les motifs séparément, puis les chercher dans chaque position : pièces alignées, rois et dames sur la même ligne.",
        drill:
          "Ouvrez Tactiques et refaites cinq puzzles en nommant le motif avant de jouer.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "loose-piece",
        category: "hanging",
        name: "Pièce oubliée en prise",
        description:
          "Après une série d'échanges ou une attaque, une pièce reste attaquée sans défense suffisante et tombe au coup suivant.",
        signal:
          "Le bot crée des captures simples au milieu des échanges, sans annoncer la menace.",
        fix:
          "Après chaque échange, recompter les pièces attaquées des deux camps avant de choisir le coup suivant.",
        drill:
          "Ouvrez Tactiques et refaites cinq positions en listant d'abord toutes les captures adverses.",
        sourceIds: ["firechess", "chessmind"],
      },
      {
        id: "repeated-piece",
        category: "opening",
        name: "Même pièce jouée plusieurs fois",
        description:
          "Un cavalier ou un fou bouge plusieurs fois pendant que les autres pièces restent sur leur case de départ : le développement prend du retard.",
        signal:
          "Le bot développe toutes ses pièces et prend l'initiative pendant que le joueur répète les mêmes manœuvres.",
        fix:
          "Une pièce, un coup au début de la partie. Ne rejouer une pièce que si elle est attaquée ou si le gain est concret.",
        drill:
          "Rejouez l'ouverture en développant une pièce différente à chaque coup, sans revenir sur vos pas.",
        sourceIds: ["thechessworld"],
      },
      {
        id: "delayed-castling",
        category: "king-safety",
        name: "Roque retardé",
        description:
          "Les pièces sortent mais le roi reste au centre : le roque est repoussé coup après coup et les colonnes finissent par s'ouvrir.",
        signal:
          "Le bot développe rapidement et ouvre le centre pendant que le roi adverse n'a pas roqué.",
        fix:
          "Roquer dès que le développement le permet. Si le roque attend, garder le centre fermé et surveiller les colonnes ouvertes.",
        drill:
          "Rejouez l'ouverture et notez à quel coup vous roquez. Objectif : avant le dixième coup.",
        sourceIds: ["thechessworld"],
      },
      {
        id: "structure-damaging-trade",
        category: "structure",
        name: "Échange qui abîme la structure",
        description:
          "Un échange apparemment anodin laisse des pions doublés, isolés ou arriérés, et la faiblesse se paie en finale.",
        signal:
          "Le bot propose des échanges qui dégradent la structure adverse ou refusent de rendre la sienne saine.",
        fix:
          "Comparer la structure après chaque échange : quels pions restent faibles, et qui en profitera ?",
        drill:
          "Rejouez la position et dessinez la structure de pions après l'échange avant de le jouer.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "basic-endgame-missed",
        category: "endgame",
        name: "Finale élémentaire mal menée",
        description:
          "Roi + dame ou roi + pion ne sont pas convertis : roi mal approché, pion poussé trop tôt ou pat évité de justesse.",
        signal:
          "Le bot échange vers les finales les plus simples et défend avec le roi.",
        fix:
          "Apprendre les finales élémentaires : mat roi + dame, roi + pion contre roi, et la technique du roi qui précède son pion.",
        drill:
          "Ouvrez Finales et convertissez dame contre roi seul, puis tour contre roi seul.",
        sourceIds: ["chessmind", "thechessworld", "firechess"],
      },
    ],
  },
  {
    id: "1200-1600",
    label: "1200–1600",
    min: 1200,
    max: 1600,
    summary:
      "Le calcul progresse, mais le roi, la structure et le plan adverse sont encore souvent négligés.",
    priority: "À chaque coup : que veut faire l'adversaire, et mon roi est-il vraiment en sécurité ?",
    sourceIds: ["chessmind", "thechessworld", "firechess"],
    start: START_1200_1600,
    fallbackErrorId: "ignored-plan",
    errors: [
      {
        id: "king-safety",
        category: "king-safety",
        name: "Roi affaibli",
        description:
          "Des pions poussés devant le roi ou des pièces lourdes éloignées de la défense ouvrent des lignes d'attaque.",
        signal:
          "Le bot ouvre des lignes et masse ses pièces contre le roi, sans annoncer l'attaque.",
        fix:
          "Garder le roi derrière des pions intacts. Ne pas pousser h6/g6 sans raison, et garder une pièce défensive près du roi.",
        drill:
          "Rejouez la position et vérifiez les cases autour du roi avant chaque poussée de pion.",
        sourceIds: ["thechessworld", "firechess"],
      },
      {
        id: "static-weakness",
        category: "structure",
        name: "Faiblesse statique créée",
        description:
          "Un pion doublé, isolé ou une case faible est créé sans compensation suffisante.",
        signal:
          "Le bot fixe les faiblesses et les attaque avec ses pièces, parfois plusieurs coups plus tard.",
        fix:
          "Évaluer la structure avant de pousser un pion. Préférer les poussées qui ouvrent des lignes utiles et gardent les pions connectés.",
        drill:
          "Comptez les pions isolés et doublés après chaque poussée, pour les deux camps.",
        sourceIds: ["thechessworld", "firechess"],
      },
      {
        id: "ignored-plan",
        category: "plan",
        name: "Plan adverse ignoré",
        description:
          "Le joueur poursuit son idée sans répondre au plan adverse, souvent sur l'autre aile.",
        signal:
          "Le bot prépare une attaque ou une rupture pendant que le joueur joue ailleurs.",
        fix:
          "À chaque coup, demander : quelle est la meilleure pièce adverse et que prépare-t-elle ?",
        drill:
          "Rejouez et nommez le plan adverse avant votre coup. Ouvrez ensuite Apprendre avec l'entraîneur pour travailler les plans.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "loose-piece-tension",
        category: "hanging",
        name: "Pièce en l'air dans la tension",
        description:
          "Dans une position tendue, avec des pions qui se touchent et des pièces alignées, une pièce non défendue tombe sur une capture avec échec ou une attaque double.",
        signal:
          "Le bot maintient la tension et frappe la première pièce non défendue ou mal protégée.",
        fix:
          "Avant de maintenir la tension, vérifier chaque pièce non défendue et chaque capture avec échec de l'adversaire.",
        drill:
          "Ouvrez Tactiques et refaites cinq positions tendues en listant les captures adverses avant chaque coup.",
        sourceIds: ["firechess", "chessmind"],
      },
      {
        id: "short-calculation",
        category: "calculation",
        name: "Calcul arrêté trop tôt",
        description:
          "La variante s'arrête au premier coup qui semble bon, sans vérifier la réponse intermédiaire, l'échec ou la capture qui change tout.",
        signal:
          "Le bot place des ressources à deux ou trois coups et des coups intermédiaires dans les lignes.",
        fix:
          "Pousser chaque variante jusqu'à une position calme, en vérifiant à chaque ply les échecs, captures et menaces.",
        drill:
          "Résolvez des tactiques à plusieurs coups dans Tactiques et Mat en N en annonçant la réponse adverse à chaque étape.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "middlegame-tactic-missed",
        category: "missed-tactics",
        name: "Tactique manquée en milieu de partie",
        description:
          "Une fourchette, un clouage ou une attaque double existe après l'ouverture, mais le coup joué reste tranquille.",
        signal:
          "Le bot laisse des pièces alignées et des rois exposés dans des positions à plusieurs menaces.",
        fix:
          "À chaque coup de milieu de partie, vérifier les pièces alignées, les pièces non défendues et les captures avec échec.",
        drill:
          "Ouvrez Tactiques et refaites cinq puzzles en cherchant d'abord les alignements et les pièces non défendues.",
        sourceIds: ["firechess", "chessmind"],
      },
      {
        id: "opposition-endgame",
        category: "endgame",
        name: "Opposition mal gérée",
        description:
          "Dans les finales roi et pion, l'opposition et les cases clés sont manquées : le pion avance au mauvais moment ou le roi perd la course.",
        signal:
          "Le bot simplifie vers roi + pion et joue les temps justes.",
        fix:
          "Étudier l'opposition : le roi doit précéder le pion et prendre les cases clés avant de pousser.",
        drill:
          "Travaillez l'opposition et les cases clés sur l'échiquier d'analyse ; Finales entraîne le mat dame ou tour contre roi seul.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "attack-before-development",
        category: "opening",
        name: "Attaque avant d'avoir développé",
        description:
          "Une attaque est lancée avec la moitié des pièces encore sur leur case de départ, et le retard de développement se paie au centre.",
        signal:
          "Le bot termine son développement et frappe au centre pendant que l'attaque adverse manque de soutien.",
        fix:
          "Terminer le développement avant d'ouvrir les lignes : chaque pièce restée à la maison est un coup de retard.",
        drill:
          "Rejouez l'ouverture et comptez vos pièces développées avant de lancer le premier coup d'attaque.",
        sourceIds: ["thechessworld", "chessmind"],
      },
    ],
  },
  {
    id: "1600-2000",
    label: "1600–2000",
    min: 1600,
    max: 2000,
    summary:
      "Les erreurs deviennent plus stratégiques : attaque prématurée, coup trop tranquille et finale mal convertie.",
    priority: "Comparer le rapport de forces local avant d'attaquer, et convertir les finales avec méthode.",
    sourceIds: ["chessmind", "thechessworld", "firechess"],
    start: START_1600_2000,
    fallbackErrorId: "quiet-move",
    errors: [
      {
        id: "premature-attack",
        category: "calculation",
        name: "Attaque prématurée",
        description:
          "Une attaque est lancée sans supériorité locale ni pièces coordonnées, et se retourne contre le joueur.",
        signal:
          "Le bot garde une défense solide et contre-attaque au centre dès que l'attaque s'essouffle.",
        fix:
          "N'attaquer que lorsque le rapport de forces local est favorable. Compter les attaquants et les défenseurs avant de lancer les pions.",
        drill:
          "Rejouez et comptez les attaquants et défenseurs autour du roi avant chaque sacrifice ou poussée.",
        sourceIds: ["thechessworld", "firechess"],
      },
      {
        id: "quiet-move",
        category: "plan",
        name: "Coup trop tranquille",
        description:
          "Un coup passif est joué dans une position qui demande de l'énergie ou une décision concrète.",
        signal:
          "Le bot prend l'initiative par des menaces concrètes et des échanges favorables.",
        fix:
          "Chercher les coups qui posent un problème immédiat : menace, échange, case forte, rupture centrale.",
        drill:
          "Comparez votre coup avec le meilleur coup du moteur et demandez quelle menace il crée.",
        sourceIds: ["thechessworld", "chessmind"],
      },
      {
        id: "endgame-technique",
        category: "endgame",
        name: "Finale mal convertie",
        description:
          "Roi passif, pion poussé trop tôt ou opposition manquée : la finale n'est pas convertie malgré un avantage.",
        signal:
          "Le bot simplifie vers des finales où chaque tempo et chaque pion comptent.",
        fix:
          "Étudier les finales roi/pion et tour/pion. Activer le roi avant de pousser les pions.",
        drill:
          "Ouvrez Finales et convertissez une finale aléatoire jusqu'au mat, puis travaillez roi + pion sur l'échiquier d'analyse.",
        sourceIds: ["chessmind", "thechessworld", "firechess"],
      },
      {
        id: "opening-to-middlegame",
        category: "opening",
        name: "Sortie de théorie sans plan",
        description:
          "L'ouverture est jouée correctement mais s'arrête sans plan de milieu de partie : les pièces sortent sans cible et l'initiative se dissipe.",
        signal:
          "Le bot termine son développement et pose immédiatement des problèmes concrets pendant que le joueur cherche encore son plan.",
        fix:
          "Préparer la transition : choisir la structure de pions visée et la case forte à occuper avant la sortie de théorie.",
        drill:
          "Rejouez la position et écrivez le plan du milieu de partie avant de jouer le premier coup de la transition.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "permanent-weakness",
        category: "structure",
        name: "Case faible laissée à l'adversaire",
        description:
          "Un trou dans le camp n'est contrôlé par aucune pièce et l'adversaire y installe un cavalier ou une tour pour toute la partie.",
        signal:
          "Le bot repère la case faible et y amène une pièce sans que rien ne la chasse.",
        fix:
          "Contrôler les cases faibles avec un pion ou une pièce avant de les concéder. Éviter les poussées de pions qui créent des trous permanents.",
        drill:
          "Rejouez la position et nommez la case la plus faible des deux camps avant votre coup.",
        sourceIds: ["thechessworld", "chessmind"],
      },
      {
        id: "complication-loose-piece",
        category: "hanging",
        name: "Pièce en prise dans les complications",
        description:
          "Dans une ligne tendue, une pièce reste attaquée sans défense suffisante et tombe au moment où la position s'ouvre.",
        signal:
          "Le bot crée des positions tactiques enchaînées et exploite la première pièce mal défendue.",
        fix:
          "Dans les complications, vérifier chaque pièce attaquée avant de jouer le coup suivant, sans se fier à l'élan de la variante.",
        drill:
          "Ouvrez Tactiques et refaites cinq positions complexes en listant les pièces attaquées des deux camps.",
        sourceIds: ["firechess", "chessmind"],
      },
      {
        id: "decisive-tactic-missed",
        category: "missed-tactics",
        name: "Tactique décisive manquée",
        description:
          "Un coup tactique gagnant existe, mais un coup tranquille est joué et l'occasion ne revient pas.",
        signal:
          "Le bot laisse une fenêtre tactique courte dans une position par ailleurs solide.",
        fix:
          "Avant de choisir un coup tranquille, vérifier systématiquement les échecs, captures et menaces immédiates.",
        drill:
          "Résolvez cinq tactiques dans Tactiques en notant le coup tranquille qui semblait naturel.",
        sourceIds: ["thechessworld", "firechess"],
      },
      {
        id: "exposed-king-transition",
        category: "king-safety",
        name: "Roi exposé après l'ouverture",
        description:
          "La sécurité du roi est négligée au moment où les dames restent sur l'échiquier : un pion poussé ou une colonne ouverte suffit à créer l'attaque.",
        signal:
          "Le bot garde les dames et ouvre des lignes vers le roi dès la transition.",
        fix:
          "À la sortie de l'ouverture, vérifier la sécurité du roi avant toute poussée de pion ou ouverture de colonne.",
        drill:
          "Rejouez la position et vérifiez les cases autour du roi avant chaque échange de dames.",
        sourceIds: ["thechessworld", "firechess"],
      },
    ],
  },
  {
    id: "2000+",
    label: "2000+",
    min: 2000,
    max: null,
    summary:
      "À haut niveau, la différence se joue sur le calcul profond, la constance et la prophylaxie.",
    priority: "Calculer jusqu'à une position stable et couper les plans adverses avant qu'ils ne démarrent.",
    sourceIds: ["chessmind", "firechess"],
    start: START_2000_PLUS,
    fallbackErrorId: "prophylaxis",
    errors: [
      {
        id: "calculation",
        category: "calculation",
        name: "Calcul incomplet",
        description:
          "Les variantes sont calculées trop court, ou une position stable n'est pas atteinte avant de choisir.",
        signal:
          "Le bot crée des positions tactiques à plusieurs coups et des coups intermédiaires.",
        fix:
          "Calculer jusqu'à une position calme. Vérifier les échecs, captures et menaces à chaque ply, y compris les coups intermédiaires.",
        drill:
          "Résolvez des mats en 2 et des tactiques à plusieurs coups dans Mat en N et Tactiques.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "consistency",
        category: "plan",
        name: "Baisse de constance",
        description:
          "Une erreur isolée apparaît dans une partie par ailleurs solide, souvent en fin de partie.",
        signal:
          "Le bot maintient la pression jusqu'au bout et ne relâche pas après les simplifications.",
        fix:
          "Garder une routine de vérification à chaque coup, surtout quand la position semble gagnante.",
        drill:
          "Rejouez la position et refaites le contrôle final : captures, échecs, menaces.",
        sourceIds: ["firechess"],
      },
      {
        id: "prophylaxis",
        category: "plan",
        name: "Prophylaxie insuffisante",
        description:
          "Le joueur ne coupe pas le plan adverse et laisse une pièce ou une rupture devenir trop forte.",
        signal:
          "Le bot prépare une rupture ou une attaque lente, sans menace immédiate.",
        fix:
          "Identifier la meilleure pièce adverse et limiter son activité. Demander : quel coup adverse me gênerait le plus ?",
        drill:
          "Cherchez le coup adverse le plus gênant avant de jouer, puis ouvrez Apprendre avec l'entraîneur.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "conversion-precision",
        category: "endgame",
        name: "Conversion imprécise",
        description:
          "L'avantage est là, mais la finale est convertie sans méthode : roi passif, pion poussé trop tôt ou simplification qui rend la position nulle.",
        signal:
          "Le bot simplifie vers des finales où chaque tempo compte et défend avec précision.",
        fix:
          "Convertir avec méthode : activer le roi, fixer les faiblesses, puis pousser les pions seulement quand le roi adverse ne peut plus revenir.",
        drill:
          "Ouvrez Finales et convertissez une finale aléatoire contre une défense précise, puis rejouez vos fins de partie sur l'échiquier d'analyse.",
        sourceIds: ["firechess", "chessmind"],
      },
      {
        id: "opening-ambition",
        category: "opening",
        name: "Ouverture sans ambition",
        description:
          "L'ouverture est jouée sans venin : aucune pression, aucune case disputée, et l'adversaire obtient facilement l'égalité.",
        signal:
          "Le bot égalise sans difficulté puis cherche l'initiative dès le milieu de partie.",
        fix:
          "Choisir une ligne avec un objectif clair : pression sur une case, retard de développement adverse ou structure favorable.",
        drill:
          "Rejouez votre ouverture et notez la case ou la faiblesse que vous voulez attaquer après la sortie de théorie.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "resource-missed",
        category: "missed-tactics",
        name: "Ressource tactique non exploitée",
        description:
          "Un coup intermédiaire, une déviation ou un sacrifice disponible n'est pas vu, et la position perd son potentiel.",
        signal:
          "Le bot place des ressources tactiques à plusieurs coups dans des positions tendues.",
        fix:
          "Chercher les ressources avant de jouer le coup naturel : coups intermédiaires, déviations et sacrifices de percussion.",
        drill:
          "Résolvez des tactiques à plusieurs coups dans Mat en N et Tactiques en nommant la ressource avant de jouer.",
        sourceIds: ["chessmind", "firechess"],
      },
      {
        id: "structure-evaluation",
        category: "structure",
        name: "Structure mal évaluée",
        description:
          "Une structure est acceptée sans mesurer son avenir : mauvais fou, complexe de cases faibles ou pion arriéré qui condamne la finale.",
        signal:
          "Le bot oriente les échanges vers la structure qui lui convient et exploite la faiblesse en finale.",
        fix:
          "Évaluer la structure à long terme avant les échanges : quel camp aura le meilleur fou, les meilleures cases, la meilleure finale ?",
        drill:
          "Rejouez la position et décrivez la structure finale visée avant chaque échange.",
        sourceIds: ["chessmind", "thechessworld"],
      },
      {
        id: "king-weakness-detail",
        category: "king-safety",
        name: "Faiblesse autour du roi négligée",
        description:
          "Un petit détail près du roi (pion f2/h2 fragile, case de fuite manquante) est sous-estimé et devient décisif dans les lignes forcées.",
        signal:
          "Le bot garde des pièces lourdes prêtes à frapper et exploite la moindre faiblesse autour du roi.",
        fix:
          "Vérifier les cases de fuite et les pions du roi avant d'entrer dans une séquence forcée.",
        drill:
          "Rejouez la position et vérifiez les cases de fuite du roi avant chaque échange de dames.",
        sourceIds: ["chessmind", "firechess"],
      },
    ],
  },
];

export function bandForElo(elo: number): ErrorBand {
  const value = Number.isFinite(elo) ? elo : 1600;
  if (value < 800) return ERROR_BANDS[0];
  if (value < 1200) return ERROR_BANDS[1];
  if (value < 1600) return ERROR_BANDS[2];
  if (value < 2000) return ERROR_BANDS[3];
  return ERROR_BANDS[4];
}

export function bandById(id: ErrorBandId): ErrorBand {
  return ERROR_BANDS.find((band) => band.id === id) ?? ERROR_BANDS[2];
}

export function sourceById(id: string): ErrorBandSource | undefined {
  return ERROR_BAND_SOURCES.find((source) => source.id === id);
}

export function typicalErrorFor(
  band: ErrorBand,
  category: ErrorCategory
): ErrorBandTypicalError | null {
  if (category === "fine") return null;
  return (
    band.errors.find((error) => error.category === category) ??
    band.errors.find((error) => error.id === band.fallbackErrorId) ??
    band.errors[0] ??
    null
  );
}

export interface ErrorDiagnosisInput {
  bandId: ErrorBandId;
  beforeFen: string;
  afterFen: string;
  uci: string;
  playedSan: string;
  bestSan: string;
  lossCp: number;
  classification: ClassificationKey;
}

export interface ErrorDiagnosis {
  category: ErrorCategory;
  label: string;
  explanation: string;
  severity: ErrorSeverity;
  typicalErrorId: string | null;
  drill: string;
  bestSan: string;
  playedSan: string;
  lossCp: number;
}

const CATEGORY_LABELS: Record<ErrorCategory, string> = {
  hanging: "Pièce laissée en prise",
  "missed-tactics": "Tactique manquée",
  "king-safety": "Sécurité du roi",
  structure: "Faiblesse de structure",
  calculation: "Erreur de calcul",
  endgame: "Technique de finale",
  opening: "Erreur d'ouverture",
  plan: "Plan imprécis",
  fine: "Coup correct",
};

const CATEGORY_EXPLANATIONS: Record<ErrorCategory, string> = {
  hanging:
    "Après votre coup, l'adversaire dispose d'une capture qui gagne du matériel.",
  "missed-tactics":
    "Une capture gagnante ou un motif tactique était disponible avant votre coup.",
  "king-safety":
    "Votre roi reste exposé : plusieurs pièces adverses l'attaquent ou une capture avec échec est disponible.",
  structure:
    "Ce coup crée ou aggrave une faiblesse de pions (pion doublé, isolé ou case faible).",
  calculation:
    "Le coup perd du matériel ou une séquence forcée que le calcul permettait d'éviter.",
  endgame:
    "En finale, chaque tempo compte : le roi, l'opposition ou le pion passé ont été mal gérés.",
  opening:
    "Le coup s'écarte trop tôt des principes de développement et de sécurité du roi.",
  plan:
    "Le coup ne sert pas de plan concret et laisse l'initiative à l'adversaire.",
  fine: "Aucune erreur significative n'a été détectée sur ce coup.",
};

function pieceCount(fen: string): number {
  return (fen.split(" ")[0].match(/[pnbrqkPNBRQK]/g) ?? []).length;
}

function fullmove(fen: string): number {
  return Number(fen.split(" ")[5] ?? 1);
}

function pawnWeaknesses(fen: string, color: Color): number {
  try {
    const game = new Chess(fen);
    const files = "abcdefgh";
    const counts = new Array(8).fill(0);
    for (const row of game.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== color || piece.type !== "p") continue;
        const file = files.indexOf(piece.square[0]);
        if (file >= 0) counts[file] += 1;
      }
    }
    let weaknesses = 0;
    for (let file = 0; file < 8; file += 1) {
      if (counts[file] > 1) weaknesses += counts[file] - 1;
      if (counts[file] > 0) {
        const left = file > 0 ? counts[file - 1] : 0;
        const right = file < 7 ? counts[file + 1] : 0;
        if (left === 0 && right === 0) weaknesses += 1;
      }
    }
    return weaknesses;
  } catch {
    return 0;
  }
}

function kingAttackers(fen: string, color: Color): number {
  try {
    const game = new Chess(fen);
    const king = game.findPiece({ type: "k", color });
    if (king.length !== 1) return 0;
    const enemy: Color = color === "w" ? "b" : "w";
    return game.attackers(king[0], enemy).length;
  } catch {
    return 0;
  }
}

/** A capture that gives check and wins material is a concrete king-safety signal. */
function hasWinningCheck(fen: string): boolean {
  const captures = winningCaptures(fen).filter((capture) => capture.gain >= 100);
  for (const capture of captures) {
    try {
      const game = new Chess(fen);
      game.move({
        from: capture.from,
        to: capture.to,
        promotion: capture.promotion,
      });
      if (game.isCheck()) return true;
    } catch {
      // Ignore malformed captures: they cannot happen with winningCaptures.
    }
  }
  return false;
}

function severityFor(
  _lossCp: number,
  classification: ClassificationKey
): ErrorSeverity {
  // The classification already uses Elo-calibrated thresholds. Trusting it
  // avoids calling a 60 cp loss a mistake at 600 Elo when the app classifies
  // it as a good move for that level.
  if (classification === "blunder") return "blunder";
  if (classification === "mistake" || classification === "missed") return "mistake";
  if (classification === "inaccuracy") return "inaccuracy";
  return "fine";
}

/**
 * Diagnose one played move with concrete signals. The category is deliberately
 * conservative: when no signal is present, the move is reported as `fine`
 * rather than inventing a tactical explanation.
 */
export function diagnoseError(input: ErrorDiagnosisInput): ErrorDiagnosis {
  const band = bandById(input.bandId);
  const severity = severityFor(input.lossCp, input.classification);
  const base = {
    bestSan: input.bestSan,
    playedSan: input.playedSan,
    lossCp: Math.max(0, Math.round(input.lossCp)),
  };

  if (severity === "fine") {
    return {
      ...base,
      category: "fine",
      label: CATEGORY_LABELS.fine,
      explanation: CATEGORY_EXPLANATIONS.fine,
      severity,
      typicalErrorId: null,
      drill: "Continuez : ce coup ne présente pas d'erreur significative.",
    };
  }

  const playerColor: Color = input.beforeFen.split(" ")[1] === "b" ? "b" : "w";
  let category: ErrorCategory;

  const winningBefore = winningCaptures(input.beforeFen);
  const missedCapture =
    winningBefore.length > 0 &&
    winningBefore[0].gain >= 120 &&
    !winningBefore.some((capture) => capture.uci === input.uci);

  const winningAfter = winningCaptures(input.afterFen);
  const hangingAfter = winningAfter.some((capture) => capture.gain >= 120);

  const kingExposed =
    kingAttackers(input.afterFen, playerColor) >= 2 || hasWinningCheck(input.afterFen);

  const structureWorse =
    pawnWeaknesses(input.afterFen, playerColor) >
    pawnWeaknesses(input.beforeFen, playerColor);

  if (hangingAfter) {
    category = "hanging";
  } else if (missedCapture) {
    category = "missed-tactics";
  } else if (kingExposed && input.lossCp >= 100) {
    category = "king-safety";
  } else if (structureWorse && input.lossCp >= 50) {
    category = "structure";
  } else if (pieceCount(input.beforeFen) <= 12 && input.lossCp >= 100) {
    category = "endgame";
  } else if (fullmove(input.beforeFen) <= 10 && input.lossCp >= 50) {
    category = "opening";
  } else if (input.lossCp >= 200) {
    category = "calculation";
  } else {
    category = "plan";
  }

  const typical = typicalErrorFor(band, category);
  const fallbackDrill =
    category === "endgame"
      ? "Ouvrez Finales et convertissez une finale aléatoire jusqu'au mat."
      : category === "opening"
        ? "Ouvrez Ouvertures et rejouez la ligne en développant une pièce par coup."
        : category === "missed-tactics" || category === "hanging"
          ? "Ouvrez Tactiques et cherchez toutes les captures de la position."
          : "Rejouez la position et comparez votre coup avec le meilleur coup du moteur.";

  return {
    ...base,
    category,
    label: CATEGORY_LABELS[category],
    explanation: CATEGORY_EXPLANATIONS[category],
    severity,
    typicalErrorId: typical?.id ?? null,
    drill: typical?.drill ?? fallbackDrill,
  };
}

/** Map a diagnosis category to the exercise that best remediates it. */
export function remediationExercise(
  category: ErrorCategory
): "tactics" | "endgames" | "openings" | "mate-n" | "coach" {
  switch (category) {
    case "hanging":
    case "missed-tactics":
      return "tactics";
    case "king-safety":
      return "mate-n";
    case "structure":
      return "openings";
    case "endgame":
      return "endgames";
    case "opening":
      return "openings";
    case "calculation":
      return "mate-n";
    case "plan":
    case "fine":
      return "coach";
  }
}

export interface ErrorBandSessionMove {
  /** Position before the player's move. */
  fenBefore: string;
  /** Position after the player's move. */
  fenAfter: string;
  uci: string;
  san: string;
}

export interface ErrorBandSessionRecord {
  id: string;
  at: number;
  bandId: ErrorBandId;
  userElo: number;
  moves: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  errors: number;
  categories: Partial<Record<ErrorCategory, number>>;
  corrected: number;
}

export interface ErrorBandProfile {
  sessions: ErrorBandSessionRecord[];
  totals: Partial<Record<ErrorCategory, number>>;
}

export const ERROR_BAND_PROFILE_KEY = "chesscoach.errorBands.v1";

export function emptyErrorBandProfile(): ErrorBandProfile {
  return { sessions: [], totals: {} };
}

function isErrorCategory(value: string): value is ErrorCategory {
  return Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, value);
}

function isErrorBandId(value: unknown): value is ErrorBandId {
  return typeof value === "string" && ERROR_BANDS.some((band) => band.id === value);
}

function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

function sanitizeCategories(input: unknown): Partial<Record<ErrorCategory, number>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const categories: Partial<Record<ErrorCategory, number>> = {};
  for (const [category, value] of Object.entries(input as Record<string, unknown>)) {
    if (!isErrorCategory(category)) continue;
    const count = safeCount(value);
    if (count > 0) categories[category] = count;
  }
  return categories;
}

function tallyTotals(sessions: ErrorBandSessionRecord[]): Partial<Record<ErrorCategory, number>> {
  const totals: Partial<Record<ErrorCategory, number>> = {};
  for (const session of sessions) {
    for (const [category, count] of Object.entries(session.categories ?? {})) {
      if (!isErrorCategory(category) || typeof count !== "number") continue;
      if (!Number.isFinite(count) || count <= 0) continue;
      totals[category] = (totals[category] ?? 0) + count;
    }
  }
  return totals;
}

export function normalizeErrorBandProfile(input: unknown): ErrorBandProfile {
  if (!input || typeof input !== "object") return emptyErrorBandProfile();
  const raw = input as Record<string, unknown>;
  const sessions: ErrorBandSessionRecord[] = [];
  if (Array.isArray(raw.sessions)) {
    for (const item of raw.sessions) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      const bandId = entry.bandId;
      const moves = entry.moves;
      if (!id || !isErrorBandId(bandId)) continue;
      if (typeof moves !== "number" || !Number.isFinite(moves)) continue;
      sessions.push({
        id,
        at:
          typeof entry.at === "number" && Number.isFinite(entry.at) && entry.at > 0
            ? entry.at
            : 0,
        bandId,
        userElo:
          typeof entry.userElo === "number" && Number.isFinite(entry.userElo)
            ? Math.max(0, Math.round(entry.userElo))
            : 0,
        moves: Math.max(0, Math.round(moves)),
        inaccuracies: safeCount(entry.inaccuracies),
        mistakes: safeCount(entry.mistakes),
        blunders: safeCount(entry.blunders),
        errors: safeCount(entry.errors),
        categories: sanitizeCategories(entry.categories),
        corrected: safeCount(entry.corrected),
      });
    }
  }
  const limited = sessions.slice(-60);
  return { sessions: limited, totals: tallyTotals(limited) };
}

export function loadErrorBandProfile(): ErrorBandProfile {
  if (typeof localStorage === "undefined") return emptyErrorBandProfile();
  try {
    const raw = localStorage.getItem(ERROR_BAND_PROFILE_KEY);
    if (!raw) return emptyErrorBandProfile();
    return normalizeErrorBandProfile(JSON.parse(raw));
  } catch {
    return emptyErrorBandProfile();
  }
}

export function saveErrorBandProfile(profile: ErrorBandProfile): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ERROR_BAND_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Storage can be unavailable in private mode; the session still works.
  }
}

export function recordErrorBandSession(
  profile: ErrorBandProfile,
  session: ErrorBandSessionRecord
): ErrorBandProfile {
  const sessions = [...profile.sessions, session].slice(-60);
  return { sessions, totals: tallyTotals(sessions) };
}

export function updateSessionCorrected(
  profile: ErrorBandProfile,
  sessionId: string,
  corrected: number
): ErrorBandProfile {
  const nextCorrected =
    typeof corrected === "number" && Number.isFinite(corrected) ? Math.max(0, corrected) : 0;
  return {
    ...profile,
    sessions: profile.sessions.map((session) =>
      session.id === sessionId
        ? { ...session, corrected: Math.max(session.corrected, nextCorrected) }
        : session
    ),
  };
}

export interface RecurringError {
  category: ErrorCategory;
  label: string;
  count: number;
}

export function recurringErrors(
  profile: ErrorBandProfile,
  limit = 4
): RecurringError[] {
  return Object.entries(profile.totals)
    .filter((entry): entry is [ErrorCategory, number] => {
      const [category, count] = entry;
      return (
        isErrorCategory(category) &&
        category !== "fine" &&
        typeof count === "number" &&
        Number.isFinite(count) &&
        count > 0
      );
    })
    .map(([category, count]) => ({
      category,
      label: CATEGORY_LABELS[category],
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export interface BandTrendPoint {
  at: number;
  errorsPerTenMoves: number;
  moves: number;
  errors: number;
}

export function bandTrend(
  profile: ErrorBandProfile,
  bandId: ErrorBandId,
  limit = 6
): BandTrendPoint[] {
  return profile.sessions
    .filter((session) => session.bandId === bandId)
    .slice(-limit)
    .map((session) => ({
      at: session.at,
      moves: session.moves,
      errors: session.errors,
      errorsPerTenMoves:
        session.moves > 0 ? (session.errors / session.moves) * 10 : 0,
    }));
}
