/**
 * Original French copy for « Jouer avec l'entraîneur ».
 *
 * Every line below is written for this app: the categories and their
 * triggers were observed (see rapport-observation-mode-entraineur.md) but
 * the wording is entirely original — nothing is copied or translated from
 * the recorded corpus. `coachMessage` picks one variant at random and
 * interpolates the provided variables.
 */

export type CoachCategory =
  | "greeting"
  | "welcome"
  | "praiseGreat"
  | "praiseGood"
  | "praiseCapture"
  | "praiseDodge"
  | "praiseDefense"
  | "lessonPassedPawn"
  | "lessonDoubled"
  | "lessonOpenFile"
  | "lessonCastle"
  | "promptFind"
  | "rejectedFirst"
  | "rejectedAgain"
  | "revealOpportunity"
  | "blunderPrompt"
  | "missedPrompt"
  | "continueChosen"
  | "retryChosen"
  | "userTookBack"
  | "hint"
  | "alertHanging"
  | "alertThreat"
  | "alertMateThreat"
  | "coachCapture"
  | "coachRecapture"
  | "coachCheck"
  | "coachEscapeCheck"
  | "coachCastle"
  | "coachCenter"
  | "coachDevelop"
  | "coachAdvance"
  | "feelingCrushed"
  | "refuseResign"
  | "encourage"
  | "finishWin"
  | "finishLose"
  | "finishDraw"
  | "finishAnalysing";

export interface CoachVars {
  /** French lowercase name of the piece concerned (« dame », « fou »…). */
  piece?: string;
  /** Piece with definite article, gender-aware (« le cavalier », « la dame »…). */
  pieceLe?: string;
  /** Piece with possessive for the player's own pieces (« ton cavalier »…). */
  pieceTon?: string;
  /** Piece with possessive for Marcel's own pieces (« mon cavalier »…). */
  pieceMa?: string;
  /** Square name (« e5 »…). */
  square?: string;
  /** SAN of the move just played (« Dxf7 »…). */
  move?: string;
}

export interface CoachPieceName {
  noun: string;
  le: string;
  ton: string;
  ma: string;
}

export const coachPieceName: Record<string, CoachPieceName> = {
  p: { noun: "pion", le: "le pion", ton: "ton pion", ma: "mon pion" },
  n: { noun: "cavalier", le: "le cavalier", ton: "ton cavalier", ma: "mon cavalier" },
  b: { noun: "fou", le: "le fou", ton: "ton fou", ma: "mon fou" },
  r: { noun: "tour", le: "la tour", ton: "ta tour", ma: "ma tour" },
  q: { noun: "dame", le: "la dame", ton: "ta dame", ma: "ma dame" },
  k: { noun: "roi", le: "le roi", ton: "ton roi", ma: "mon roi" },
};

const TEMPLATES: Record<CoachCategory, string[]> = {
  greeting: [
    "Salut, moi c'est Marcel ! Quand tu es prêt, on joue une partie et je t'explique tout au fil de l'eau.",
    "Content de te voir ! Installe-toi confortablement : on joue, on discute, on progresse.",
    "Bienvenue ! Ici on joue ET on apprend. Choisis tes réglages, je m'occupe du reste.",
  ],
  welcome: [
    "C'est parti ! Montre-moi ton premier coup.",
    "À toi de commencer. Je regarde ça avec beaucoup d'attention.",
    "Que la partie commence ! Joue naturellement, je commenterai au fil de l'eau.",
  ],
  praiseGreat: [
    "Whaou, {move} ! C'est exactement le coup que je voyais.",
    "Excellent, {move} ! La partie avance ton chemin.",
    "Ça, c'est du solide. {move} ne fait rien dire.",
    "Bien joué, {move} ! On sent le joueur confirmé.",
  ],
  praiseGood: [
    "Propre, {move}. Pas grand-chose à redire.",
    "Oui, {move} tient la route.",
    "Bien. Simple et efficace, j'aime ça.",
  ],
  praiseCapture: [
    "Bien vu ! {pieceMa} traînait sans protection, et tu as frappé au bon moment.",
    "Tu as flairé le coup : {pieceMa} tombe, et c'est mérité.",
    "{pieceLe} adverse était en l'air. Bien frappé !",
  ],
  praiseDodge: [
    "Bien vu le piège : tu l'as esquivé avec élégance.",
    "Tu as senti la menace arriver avant qu'elle frappe. Chapeau.",
    "Rien à signaler : la menace est neutralisée. Continue comme ça.",
  ],
  praiseDefense: [
    "Bien défendu : {pieceLe} respire de nouveau.",
    "{pieceLe} est de nouveau en sécurité. Solide !",
  ],
  lessonPassedPawn: [
    "Ce pion passé peut devenir une star : pense à l'accompagner quand tu peux.",
    "Un pion passé, ça se nourrit. Garde une pièce derrière lui, il fera le reste.",
  ],
  lessonDoubled: [
    "Pions doublés en vue : gare aux cases faibles qu'ils laissent derrière eux.",
    "Tes pions doublés sont un peu seuls : attention aux trous autour.",
  ],
  lessonOpenFile: [
    "Ta tour sur la colonne ouverte, c'est du beau travail. Elle domine.",
    "Colonne ouverte + tour = bonheur. Profites-en !",
  ],
  lessonCastle: [
    "Le roque est toujours possible de ton côté : est-ce le bon moment ?",
    "Ton roi peut encore filer au chaud. Pèse le pour et le contre.",
    "Le roque est disponible. Une question de timing, ça.",
  ],
  promptFind: [
    "Il y a un coup qui rapporte ici. Prends ton temps et cherche.",
    "Une occasion se cache sur l'échiquier. À toi de la trouver !",
    "Regarde bien : quelque chose de juteux t'attend.",
    "Il y a une menace dans l'air… ou une occasion. Cherche !",
  ],
  rejectedFirst: [
    "Pas tout à fait le coup que j'attendais. Cherche encore !",
    "Mmh, ce n'est pas ça. Regarde sous un autre angle.",
    "Presque ! Mais il y a mieux, je t'assure.",
  ],
  rejectedAgain: [
    "Toujours pas ! Encore un essai.",
    "Non plus. Concentre-toi, c'est là quelque part.",
    "Pas celui-là non plus. Une dernière chance !",
  ],
  revealOpportunity: [
    "Allez, je te montre : la flèche rouge donne la solution. Retiens bien l'idée.",
    "Bon, je te donne la solution : le coup à jouer suit la flèche rouge.",
    "Regarde la flèche rouge : c'était ça, l'occasion. Il fallait frapper !",
  ],
  blunderPrompt: [
    "Oups : ce coup laisse filer beaucoup de matériel. La flèche rouge montre ce qu'il fallait jouer. Tu veux rejouer ?",
    "Je peux te montrer un truc ? La flèche rouge indique une bien meilleure idée. On annule ?",
    "Attention, ce coup coûte cher ! Regarde la flèche rouge vers {square} : il y avait mieux. Veux-tu rejouer ?",
  ],
  missedPrompt: [
    "Attends : il y avait bien mieux à jouer. On remet ça ?",
    "Un truc important t'a échappé. Tu veux annuler et retenter ?",
    "Grosse occasion manquée ! Je te laisse une seconde chance ?",
  ],
  continueChosen: [
    "D'accord, pas de souci, on continue.",
    "Très bien, on garde et on avance.",
    "Assumé ! La partie continue.",
  ],
  retryChosen: [
    "On remet les choses au propre. À toi de rejouer.",
    "Voilà qui est mieux. Retente ta chance.",
    "Coup effacé. Reprends ton idée.",
  ],
  userTookBack: [
    "Bien vu de reprendre : c'est le bon réflexe.",
    "Coup retiré. On ne va pas se mentir : c'était sage.",
    "Tu as annulé ? Parfois la sagesse, c'est exactement ça.",
  ],
  hint: [
    "Un coup de pouce : la flèche verte montre mon idée.",
    "Regarde la flèche verte. Ça devrait t'inspirer.",
  ],
  alertHanging: [
    "Aïe : {pieceTon} sur {square} est sans protection ! Je pourrais frapper, là.",
    "{pieceTon} est en l'air sur {square}. Fais attention !",
    "Euh… {pieceTon} sur {square} attend son coupeur. Méfie-toi.",
  ],
  alertThreat: [
    "Il se trame quelque chose sur l'échiquier. Tu le vois, toi ?",
    "Une menace plane quelque part. Prends une seconde pour la repérer.",
    "J'ai une idée derrière la tête… tu vas la deviner ?",
  ],
  alertMateThreat: [
    "Aïe aïe aïe : tu me prépares un mat ! Il va falloir que je réagisse vite.",
    "Ce plan de mat est carrément féroce. Je fais quoi, moi, maintenant ?",
  ],
  coachCapture: [
    "J'en profite : {pieceTon} était libre d'accès, je frappe. Rien de personnel !",
    "Hop, {pieceTon} tombe. Merci bien !",
    "Je prends {pieceTon} : question réglée !",
  ],
  coachRecapture: [
    "Je reprends, évidemment. On ne laisse rien traîner.",
    "Récupération immédiate : c'est la règle du jeu.",
    "Je me fais rembourser. Reprise !",
  ],
  coachCheck: [
    "Petit échec pour la forme. À toi de me répondre !",
    "Échec ! Regarde où en est ton roi.",
    "Je fais trembler ton roi, juste un peu. Échec !",
  ],
  coachEscapeCheck: [
    "Pas question que mon roi reste sous le feu. Je me mets à l'abri.",
    "Bon, ce roi, il bouge tout de suite.",
    "Mon roi n'aime pas ça. Il se déplace !",
  ],
  coachCastle: [
    "Le roi se met au chaud, la tour entre en jeu. Roque !",
    "Je roque : la sécurité d'abord, la politique ensuite.",
    "Roi à l'abri, tours connectées. La base est saine.",
  ],
  coachCenter: [
    "Je m'implante au centre, tranquillement.",
    "Le centre, c'est la vie : j'y vais.",
    "Un pas au centre pour contrôler les colonnes.",
  ],
  coachDevelop: [
    "Je sors une pièce de plus. Simple et solide.",
    "Une pièce active de plus, ça ne se refuse pas.",
    "Je développe calmement. Rien de spectaculaire.",
  ],
  coachAdvance: [
    "Ce pion avance : il veut se faire entendre.",
    "Petit pas de pion, grande ambition.",
    "Le pion pousse, la position respire.",
  ],
  feelingCrushed: [
    "Aïe, ça se passe vraiment mal pour moi. Tu me mets la pression !",
    "Je ne vais pas te mentir : la position pèse lourd contre moi.",
    "Tu es en train de me rouler dessus. Respect !",
  ],
  refuseResign: [
    "Je devrais abandonner, mais je suis trop têtu. Continue !",
    "On ne désarme pas si vite ! Montre-moi comment tu termines.",
    "Perdu d'avance ? Peut-être. Mais je ne lâche rien.",
  ],
  encourage: [
    "C'est bien parti pour toi : continue comme ça !",
    "Tu tiens un beau plan. Ne lâche rien !",
    "Allez, on finit proprement. Le mat n'est pas loin.",
  ],
  finishWin: [
    "Et voilà ! Tu m'as eu proprement. Chapeau !",
    "Bien joué, c'est mérité. On remet ça bientôt ?",
    "Fini. Tu as joué une vraie belle partie.",
  ],
  finishLose: [
    "Cette fois c'est pour moi. Tu as bien lutté : on rejoue quand tu veux.",
    "Gagné ! Mais je t'ai vu trouver de bonnes choses. La revanche sera belle.",
  ],
  finishDraw: [
    "Égalité parfaite. Ni vainqueur ni vaincu, on est quitte !",
    "Nulle ! Partie équilibrée, on a bien joué tous les deux.",
  ],
  finishAnalysing: [
    "Je relis notre partie… un instant.",
    "Laisse-moi repasser la partie en revue…",
  ],
};

const FALLBACKS: Record<keyof CoachVars, string> = {
  piece: "pièce",
  pieceLe: "la pièce",
  pieceTon: "ta pièce",
  pieceMa: "ma pièce",
  square: "cette case",
  move: "ce coup",
};

/** Every category, in declaration order. Exposed for tests. */
export const COACH_CATEGORIES = Object.keys(TEMPLATES) as CoachCategory[];

/** One variant of `category`, with `{piece}` / `{square}` / `{move}` filled in. */
export function coachMessage(
  category: CoachCategory,
  vars: CoachVars = {},
  random: () => number = Math.random
): string {
  const pool = TEMPLATES[category];
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[index].replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = vars[key as keyof CoachVars];
    return value === undefined ? FALLBACKS[key as keyof CoachVars] ?? "" : value;
  });
}
