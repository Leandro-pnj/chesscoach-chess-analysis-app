# ChessCoach

Coach d'échecs **à analyse locale** : analyse de position avec un vrai Stockfish embarqué, coup adapté à un Elo choisi, classification des coups, reconnaissance d'échiquier hors ligne, capture d'écran en direct, **mode Direct (meilleur coup en PiP)**, entraînement et revue de parties Chess.com. L'API publique Chess.com est utilisée en lecture seule ; aucune analyse n'est envoyée à un service cloud.

L'interface et le design existants sont conservés ; les données, les états et les analyses sont réels. Aucune analyse n'est simulée.

## Application iPhone

Le dossier [`ios/`](ios/) contient le portage iPhone : une coque SwiftUI native
(barre d'onglets, en-tête, feuilles iOS, caméra, partage, presse-papiers) qui
embarque le bundle web validé et le sert depuis un serveur local. Aucune règle
d'échecs ni analyse n'est réécrite en Swift. Le mode Direct ajoute une
extension ReplayKit « Broadcast Upload » et une PiP système natives ; le web
reste la source de vérité pour la reconnaissance et l'analyse.

- [ios/README.md](ios/README.md) — démarrage rapide ;
- [ios/ARCHITECTURE.md](ios/ARCHITECTURE.md) — décisions, écrans, pont natif ;
- [ios/SIDESTORE.md](ios/SIDESTORE.md) — IPA non signé, signature et installation ;
- [ANIMATION-OPPORTUNITIES.md](ANIMATION-OPPORTUNITIES.md) — rapport lecture seule sur les animations (non implémenté).

---

## Démarrage

Prérequis : Node.js 20 ou plus récent.

```bash
cd prototype-web
npm install
npm run dev        # http://localhost:5173
```

Production (sert `dist/`) :

```bash
npm run build      # tsc --noEmit && vite build
npm run serve      # http://127.0.0.1:4173  (PORT=… pour changer)
```

Autres commandes :

```bash
npm test           # 316 tests, dont un test avec le vrai Stockfish WASM
npm run typecheck  # tsc --noEmit
npm run train:vision
```

`npm run build` affiche un avertissement de taille de chunk (> 500 kB) : c'est le code de l'application, pas le moteur, qui reste dans `public/engine/`.

---

## Ce que fait l'application

- **Analyse automatique** de la position courante : debounce de 220 ms, annulation de la recherche précédente (`EngineManager.cancel()`), jeton de requête pour ignorer les résultats obsolètes.
- **Meilleur coup absolu** toujours calculé en **pleine force** : `UCI_LimitStrength=false`, Skill 20, MultiPV ≥ 5.
- **Coup adapté à l'Elo** produit par un **moteur bridé séparé** (jamais un filtre sur les variantes du moteur plein) :
  - dans la plage UCI : `UCI_LimitStrength=true`, `UCI_Elo=N` ;
  - sous la plage : Skill 0, `go nodes N`, MultiPV 8, tirage pondéré `exp(−perte/T)` ;
  - sous 600 Elo : coup légal aléatoire, sans recherche UCI ;
  - au-dessus de la plage : force maximale, avec message explicite.
- **Classification** par points attendus (0,50 = position égale, 1,00 = gain quasi certain) : Brillant, Excellent, Meilleur, Très bien, Bon, Imprécision, Erreur, Gaffe, Manqué et Théorique — pour les **deux suggestions** et pour le **coup réellement joué**. Bandes standard : Très bien 0–0,02, Bon 0,02–0,05, Imprécision 0,05–0,10, Erreur 0,10–0,20, Gaffe 0,20–1,00 ; elles se resserrent avec l'Elo. Brillant exige un sacrifice efficace, Excellent un coup unique qui sauve ou gagne, Manqué une chance gagnante laissée après une erreur adverse, et Théorique une ligne d'ouverture reconnue. Chaque catégorie reprend l'icône circulaire et la couleur Chess.com (étoile, pouce, check, livre, croix, etc.). La classification utilise le moteur pleine force avec MultiPV ≥ 5 et `searchmoves`.
- **Mat forcé** : Stockfish signe `score mate` par rapport au camp au trait. L'application le réinterprète selon votre camp (« Mon camp », dans Préférences → Coach & Elo) : un score négatif quand l'adversaire est au trait est donc bien votre mat forcé, et le badge reste `Mat en N détecté` (accord correct pour N = 1). Un simple avantage en centipions n'affiche jamais ce badge. Seul un mat réellement forcé par l'adversaire est présenté en rouge (`Mat adverse en N`). Dans la section adaptée, le coup est comparé au mat optimal : mat conservé (`Mat conservé`, avec la distance réelle), mat ralenti ou mat raté (avec rappel du meilleur coup qui le conservait). Le coup adapté hors MultiPV est réévalué en pleine force avec `searchmoves` pour conserver le score `mate`.
- **Positions terminales** : une position déjà échec et mat ou nulle efface l'analyse précédente, ne lance aucun moteur et affiche un message informatif au lieu d'une erreur.
- **Flèches verte et bleue** avec pastilles de classification. Quand le meilleur coup absolu et le coup adapté sont identiques, une seule flèche violette est affichée avec la légende « Meilleur = adapté ».
- **Retour sur le coup joué** : si le coup ne correspond ni au meilleur coup absolu ni au coup adapté (vous ou adversaire), sa classification apparaît sur l'échiquier pendant 3 secondes, puis disparaît.
- **Animation de déplacement** : la pièce glisse de sa case de départ à sa case d'arrivée (roque et promotion inclus). Seuls les vrais coups sont animés ; un chargement de position, une réinitialisation de la reconnaissance ou un saut d'historique ne déclenche pas de glissement. Le réglage « Animations » la désactive.
- **Glisser-déposer** : faites glisser une pièce vers une case légale (souris, tactile ou stylet), avec aperçu flottant, cases cibles et surbrillance de la case survolée. Le clic-clic reste disponible ; le coup déposé n'est pas rejoué par l'animation.
- **Un seul réglage Elo** (« Mon Elo »), curseur de 100 à 3600 : il pilote à la fois la classification et le coup adapté. **Mon camp** (Blancs/Noirs) détermine la perspective des badges de mat et le repère « Vous » sur l'échiquier.
- **Avertissement** si le temps par coup est inférieur à 1 s.
- **Reconnaissance d'échiquier 100 % hors ligne** (aucun appel réseau, test dédié qui vérifie que `fetch` n'est pas appelé).
- **Sources de position** : photo/capture d'écran, Live écran et **Direct**. L'import PGN et l'éditeur FEN ne sont plus proposés dans le panneau Source.
- **Entraînement** : position courante, position légale aléatoire ou partie enregistrée ; flèches masquées avant la réponse, puis classification réelle du coup joué et statistiques persistées. Les panneaux **Mon profil** et **Derniers résultats** sont cliquables : le profil affiche le compte Chess.com connecté (pseudo, avatar, titre, pays), l'Elo et la profondeur utilisés, les compteurs et une remise à zéro confirmée ; l'historique (40 résultats max) détaille le meilleur coup, la perte en centipions et l'Elo de chaque coup, avec réouverture de la position dans l'analyseur.
- **Live écran 2 Hz** : `getDisplayMedia`, capture de l'onglet/fenêtre, reconnaissance locale, analyse automatique à chaque coup. La lecture « Auto » détecte si l'échiquier est affiché avec les Blancs ou les Noirs en bas ; un contrôle manuel du sens et du trait reste disponible. Si la permission est refusée, l'état « Permission denied » est affiché — aucune capture factice.
- **Direct (meilleur coup en PiP)** : troisième onglet `Direct` à droite de `Live` (`Photo / capture · Live caméra · Direct`). Une capture d'écran continue de l'autre application ou de l'onglet contenant l'échiquier est reconnue à 2 Hz avec le même recognizer, puis la position est chargée dans l'analyseur et Stockfish pleine force est relancé automatiquement. La carte **« Meilleur coup »** reste affichée en continu et se met à jour à chaque coup : grand texte `E2→E4`, pièce SVG de `public/pieces`, badge circulaire blanc avec le symbole de la classification dans sa couleur, fond de la couleur de la classification. Elle affiche le **meilleur coup absolu** (`analysis.best`) et **sa** classification (`analysis.best.classification`), jamais le coup adapté à l'Elo. Sans échiquier détecté, la PiP reste affichée et montre « Recherche de l'échiquier… ». Les changements de position sont stabilisés : un coup légal sûr passe dès la première frame, tandis qu'un retour, une reprise ou une nouvelle position exigent plusieurs frames consécutives ; une flèche, une sélection ou une pièce glissée ne réinitialise plus l'historique, un retour à la position précédente annule le changement, et un reset conserve la session remplacée pour pouvoir la restaurer.
  - **Web** : `getDisplayMedia` ; **Document Picture-in-Picture** (Chrome/Edge) pour la carte, sinon fenêtre flottante interne déplaçable et redimensionnable ;
  - **iPhone** : extension ReplayKit « Broadcast Upload » (capture de l'écran des autres apps), envoi local des images JPEG au serveur HTTP de l'application sur `127.0.0.1:41783` (aucun groupe d'apps requis, compatible signature gratuite SideStore), **PiP système** (`AVPictureInPictureController` + `AVSampleBufferDisplayLayer`) ; la PiP redémarre automatiquement si son démarrage échoue et reprend le dessus si une autre app l'utilise (bouton « Reprendre la PiP » dans le panneau Direct) ; la mini-carte est rendue en PNG depuis un canvas web et envoyée au natif par le pont `chesscoach`. Le flux reste local, rien n'est envoyé.

---

## Chess.com

L'onglet **Chess.com** se connecte à l'API publique (`https://api.chess.com/pub`) avec le pseudo saisi. Aucun mot de passe ni jeton n'est demandé.

- **Profil connecté** : après le chargement du pseudo, le profil public fournit le pseudo exact et l'avatar. Ils remplacent « Mon espace » et le carré d'initiales en bas de la barre latérale, puis restent enregistrés localement (`chesscoach.chesscom.identity.v1`) et sont rafraîchis au démarrage. Sans compte connecté, l'ancien affichage « Mon espace / MO » est conservé.

- **Mes parties** : archives mensuelles (`/games/archives`), trois mois chargés au départ, puis trois mois de plus à la demande. Un filtre sépare bullet, blitz, rapide et quotidien. Les parties **live** (blitz, rapid, bullet en train de se jouer) ne sont pas listées par l'API publique : elles se suivent depuis l'onglet **Analyse de position** et son onglet Live écran.
- **Erreurs réseau** : 404 (utilisateur introuvable), 429 (limitation de l'API), 403, 5xx, timeout, coupure réseau et annulation sont traduits en messages français. Si un mois d'archive échoue, les autres mois déjà reçus restent affichés.
- **PGN et horloges** : le PGN Chess.com est rejoué localement. L'ouverture vient de `ECOUrl`, les horloges de `%clk`, et l'horloge initiale de `TimeControl` (`600` ou `600+5`). Sans `%clk`, les horloges sont masquées plutôt qu'inventées.

### Écran Résumé

Le clic sur une partie ouvre un résumé : échiquier initial, noms, Elo, pays, horloges disponibles, barre d'évaluation verticale, bulle du coach, graphique d'évaluation, tableau de précision et des dix catégories, classement estimé. Depuis les archives, l'analyse démarre immédiatement et le résumé reste affiché pour montrer les totaux dès que Stockfish a terminé ; le bouton **Revoir le bilan** ouvre ensuite la revue. Si l'analyse a échoué ou a été annulée, le bouton **Démarrer le bilan** la relance. L'analyse lance le worker de classification séparé (`EngineManager.reviewPosition`) avec une profondeur de 10 à 12, un temps de 180 à 450 ms par position et MultiPV 2 à 3. La progression est affichée et l'analyse peut être annulée sans arrêter les moteurs de l'analyse de position.

### Écran Revue

La revue coup par coup affiche le coup joué en doré, le meilleur coup en vert sur demande, la classification sur la case d'arrivée, une bulle de coach factuelle, le nom de l'ouverture pour les coups théoriques, la liste des coups en deux colonnes, un mini-graphique cliquable et les commandes `|<`, `<`, `▶`, `>`, `>|`. Raccourcis : `←`, `→`, `Début`, `Fin`, `Espace`. Les boutons **Compétences** (précision ouverture / milieu / finale) et **Partager** (texte ou PNG) restent entièrement locaux.

### Précision

La précision d'un coup suit la formule Chess.com, avec une perte mesurée en points de pourcentage de gain pour le camp qui a joué :

```
acc = 103,1668 × exp(−0,04354 × perte_en_points_de_gain) − 3,1669
```

Le résultat est borné entre 0 et 100 ; une perte nulle donne exactement 100. La précision d'un joueur est la moyenne pondérée de ses coups (les coups théoriques sont exclus), arrondie à une décimale. Le poids utilisé est `1 + min(2, |évaluation avant − après| / 300)`, un proxy transparent de la volatilité de la position.

### Elo estimé

Le classement affiché est une **approximation non officielle**, calculée uniquement à partir de la précision. Les ancres sont interpolées linéairement puis arrondies à la dizaine :

| Précision | 0–35 % | 40 % | 50 % | 60,8 % | 70 % | 80 % | 90 % | 100 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Elo estimé | 300 | 330 | 410 | 550 | 880 | 1320 | 1950 | 2800 |

Ce n'est pas l'Elo Chess.com du joueur et cela ne remplace pas un classement officiel.

Les explications du coach sont générées **uniquement à partir de faits calculables** : capture, pièce en prise, échec, mat, matériel, évaluation, meilleur coup et ouverture. Aucune API cloud, aucun LLM.

---

## Moteur

Le moteur est **Stockfish 19 Lite WASM single-thread**, embarqué dans `public/engine/` :

```
public/engine/stockfish-19-lite-single.js
public/engine/stockfish-19-lite-single.wasm
public/engine/STOCKFISH-GPLv3.txt
```

Il tourne dans un **Web Worker**, sans serveur et sans `SharedArrayBuffer`.

Trois instances UCI indépendantes :

| Instance | Rôle | Réglage |
| --- | --- | --- |
| `full` | meilleur coup, classification | pleine force, MultiPV ≥ 5 |
| `limited` | coup adapté | `UCI_Elo` ou Skill 0 + `go nodes` + MultiPV 8 |
| `classifier` | coup réellement joué | pleine force, MultiPV 5, `searchmoves` |

### Plage UCI réelle

La plage n'est pas codée en dur : elle est **lue dynamiquement** dans les options du moteur. Avec ce build :

```
UCI_Elo min 1320 · max 3190
```

- `1850 demandé → UCI_Elo 1850` est affiché tel quel dans l'interface.
- En dessous de 1320 : mode bas niveau, message « sous la plage UCI ».
- Au-dessus de 3190 : message « au-dessus de la plage », force maximale.
- L'option `Nodes` n'existe pas en UCI : le mode bas niveau envoie bien `go nodes N`.

Détails d'implémentation :

- `lib/engine/uci.ts` : transport Worker, parsing UCI, `stop`/`cancel`, timeouts propres.
- `searchmoves` est **toujours le dernier argument** d'une commande `go` : Stockfish consomme tous les tokens suivants comme des coups, ce qui avalerait `depth`/`movetime`.
- Une FEN légale ne peut pas avoir le roi du camp qui ne joue pas en échec ; `isTurnConsistent()` rejette ces positions avant tout envoi au moteur, et la reconnaissance inverse le trait si nécessaire.
- `lib/engine/manager.ts` : trois moteurs, caches, validation FEN, auto-test réel.
- `lib/engine/classify.ts` : classification par points attendus, sacrifice avec reprise adverse, détection des coups uniques et des occasions manquées.
- `lib/engine/book.ts` : livre d'ouvertures compact pour la catégorie Théorique (lignes courantes indexées par position).
- `lib/engine/mate.ts` : lecture du score `mate` (positif = le camp au trait mate, négatif = il est maté), réinterprétation selon le camp de l'utilisateur (`readMateForUser`), comparaison du coup adapté au mat optimal et libellés français. Aucun mat n'est déduit d'un score en centipions.
- `lib/engine/elo.ts` : plage UCI, `go nodes`, tirage pondéré.

---

## Reconnaissance d'échiquier

Pipeline dans `lib/vision/` :

1. détection de l'échiquier (CNN fenshot) : gradients et recherche de grille 8 × 8, avec correction d'alignement et arbitrage par le classifieur ;
2. découpage en 64 cases et classification par **CNN 13 classes** (modèle ONNX `chess-tiles-v2.onnx`, 1,3 Mo) exécuté dans le navigateur via ONNX Runtime Web (WASM) ;
3. orientation : `resolveOrientation()` (direction des pions) puis `chooseBoardOrientation()` (rangs de départ et position chargée dans l'analyseur) ;
4. composition d'une FEN légale (`recognizedToFen`) avec réparation des droits de roque incohérents ;
5. **repli sur les 12 gabarits** 20 × 20 embarqués dans `lib/vision/model.json` si le modèle est indisponible, si la grille est invraisemblable (`plausible`) ou si la confiance est sous le seuil 0,70 ;
6. **stabilisation des changements** (`lib/vision/stabilizer.ts`) : un coup légal sûr est appliqué dès la première frame (une frame de plus si des cases sont sous le seuil de confiance) ; un retour à une position connue, une reprise de session ou une nouvelle position exigent plusieurs frames consécutives. Un coup légal est appliqué avec la FEN canonique de chess.js (trait, droits de roque, prise en passant), un retour à une position connue est annulé, et un reset garde la session précédente pour un retour éventuel. La PiP et l'analyseur comparent les positions par placement, jamais par un trait, un roque ou une prise en passant devinés par la reconnaissance.

Le modèle et le runtime sont servis par l'application (`public/vision/`, chargés à la demande au premier scan) : aucun service distant n'est interrogé. Le test `tests/vision.test.ts` vérifie explicitement que le moteur gabarits n'appelle jamais `fetch`.

### Gabarits : précision mesurée (moteur de secours)

Le modèle gabarits est entraîné sur `tests/fixtures/real/chesscom-analysis-start.jpeg`, puis testé sur deux captures réelles **distinctes** :

| Capture | Cases correctes |
| --- | --- |
| `chesscom-live-1046347836.jpeg` | **64 / 64** |
| `chesscom-analysis-midgame.jpeg` | **64 / 64** |
| **Total** | **128 / 128 (100 %)** |

Ces chiffres sont aussi enregistrés dans `lib/vision/model.json` (`metrics.accuracy = 1`). La capture de milieu de partie donne 99,5 % de confiance et 0 case douteuse dans l'interface.

Réentraîner le moteur gabarits :

```bash
npm run train:vision
```

Le script reconstruit les gabarits depuis les fixtures réelles et réécrit `model.json`. Limite honnête : ce moteur de secours est entraîné et mesuré sur le thème vert Chess.com ; un autre thème de pièces peut nécessiter de nouvelles captures d'entraînement. Le CNN fenshot couvre, lui, une large variété de jeux de pièces, de thèmes et de diagrammes de livres.

---

## Architecture

```
prototype-web/
├─ App.tsx                  orchestration, auto-analyse, classification, Live, Direct
├─ components/
│  ├─ ChessBoard.tsx        échiquier, flèches, pastilles
│  ├─ AnalysisPanel.tsx     suggestions, coup adapté, coup joué
│  ├─ AnalyzeView.tsx       sources photo, Live et Direct
│  ├─ SourcePanel.tsx       onglets Photo / capture · Live caméra/écran · Direct
│  ├─ DirectCard.tsx        carte « Meilleur coup » (PiP)
│  ├─ DirectPiP.tsx        Document PiP + envoi PNG au natif
│  ├─ FloatingDirectCard.tsx fenêtre flottante interne déplaçable/redimensionnable
│  ├─ chesscom/             résumé, revue, coach, graphique, partage
│  ├─ SettingsModal.tsx     curseur Elo unique, avertissement temps
│  └─ Views.tsx             Moteurs, Entraînement
├─ lib/
│  ├─ engine/               UCI, manager, Elo, classification, notation
│  ├─ chesscom/             API, PGN, précision, revue, compétences, partage
│  ├─ vision/               détection, features, gabarits, modèle, stabilisation
│  ├─ live/                 capture 2 Hz et types Live
│  ├─ direct/               capture Direct, carte PiP, canvas PNG, Document PiP
│  ├─ chess.ts              validateFen, isTurnConsistent, helpers
│  ├─ game.ts               PGN, moveBetween, entraînement, stats
│  ├─ platform.ts           pont natif, copie, partage, Direct (frames/état)
│  └─ settings.ts           préférences persistées
├─ public/engine/           Stockfish WASM + licence GPL
├─ public/pieces/           pièces SVG
├─ tests/                   33 fichiers, 316 tests, fixtures réelles
├─ server.mjs               serveur de production statique
└─ vite.config.ts           configuration Vite
```

---

## Données et vie privée

- Tout est stocké dans `localStorage` (`chesscoach.settings.v2`, `chesscoach.games.v1`, `chesscoach.training.v1`, `chesscoach.chesscom.identity.v1`, `chesscoach.errorreview.v1` — l'ancienne clé `chesscoach.chesscom.username` reste lue en secours).
- Sur iPhone, le mode Direct envoie uniquement les images JPEG de la diffusion à la boucle locale de l'application (`http://127.0.0.1:41783/direct/frame`), dans le processus de l'app. Aucun groupe d'apps n'est nécessaire et aucune image ne quitte l'iPhone.
- Les préférences séparent la profondeur du meilleur coup absolu et celle du coup adapté. Un ancien réglage unique `depth` est migré automatiquement (70 % de sa valeur pour le coup adapté).
- Aucune position, partie ou analyse n'est envoyée à un serveur d'analyse.
- L'onglet Chess.com envoie uniquement le pseudo saisi à l'API publique Chess.com, en lecture seule. Aucune position ni aucun résultat d'analyse n'est transmis. Hors de cet onglet, aucun accès réseau n'est nécessaire : l'analyse Stockfish et la reconnaissance d'échiquier fonctionnent entièrement en local.
- La capture d'écran ne quitte jamais l'appareil : les images sont traitées dans le navigateur.

---

## Tests

```bash
npm test
```

Couverture :

- transport UCI, `searchmoves`, `stop`/`cancel`, timeout ;
- plage `UCI_Elo`, `go nodes`, tirage pondéré ;
- classification par points attendus, sacrifices ;
- lecture et comparaison du score `mate` : mat en 1, mat en 2, mat conservé, ralenti, raté, mat adverse, mat pour l'utilisateur quand l'adversaire est au trait, absence de mat, positions terminales ;
- rejeu PGN et `moveBetween` (Live) ;
- géométrie de l'échiquier, flèche violette des coups identiques et détection des coups recommandés ;
- reconnaissance hors ligne, FEN légale, zéro réseau ;
- réglages, migration de l'ancienne profondeur unique, profondeurs séparées et avertissement de temps ;
- Chess.com : formule de précision, perte en centipions, Elo estimé, PGN et `%clk`, ouverture `ECOUrl`, client API (404, 429, 5xx, réseau, pseudo invalide, archives partielles), coach factuel, résumé texte et précision par phase ;
- entraînement : persistance des compteurs et de l'historique enrichi (meilleur coup, perte, Elo, FEN), compatibilité des anciens résultats, rejet des entrées invalides et limite de 40 résultats ;
- identité Chess.com : normalisation du profil, persistance, clé historique en secours, initiales ;
- mode **Direct** : onglet Direct à droite de Live, carte « Recherche de l'échiquier… » sans échiquier, « Analyse de la position… » avant le résultat, meilleur coup absolu et sa classification (jamais le coup adapté), pièce SVG et rendu de la carte, contrôles Démarrer/Arrêter et permission, état « PiP en pause » et bouton « Reprendre la PiP » quand une autre app utilise la PiP système ;
- **stabilisation de la reconnaissance** : flèche, sélection ou pièce glissée ignorée sur une frame, annulation d'un retour, reprise de la session remplacée par un reset, FEN canonique (trait, roque, prise en passant), reset du trait au début d'une nouvelle partie, carte qui compare les positions par placement ;
- **moteur réel** : Stockfish 19 Lite WASM lancé en Node, meilleur coup, `score mate` positif et négatif, `searchmoves`, arrêt propre.

Suite : **316 tests** répartis sur 33 fichiers, dont les tests dédiés au mode Direct, à la stabilisation de la reconnaissance et au cycle de vie des captures (à confirmer avec `npm test`).

---

## Limites connues

- `UCI_Elo` est une force théorique du moteur : elle ne correspond pas à l'Elo Chess.com. Le même Elo sert à la classification et au coup adapté ; il reste une estimation, pas une garantie.
- L'Elo estimé de la revue Chess.com est calculé à partir de la précision seule : c'est une approximation, pas le classement officiel du joueur.
- L'API Chess.com est publique : les parties privées, les comptes fermés et les données supprimées ne sont pas accessibles. Elle peut limiter les requêtes (429) et certains mois d'archive peuvent être incomplets ; les parties déjà reçues restent affichées.
- Les explications du coach décrivent des faits observables (capture, pièce en prise, échec, mat, matériel, évaluation, meilleur coup, ouverture). Ce n'est pas une analyse tactique exhaustive.
- Le Live écran nécessite l'autorisation de partage d'écran du navigateur ; sans elle, l'application affiche l'erreur réelle et ne simule rien.
- La reconnaissance ne lit pas le trait sur l'image. Pour une position totalement nouvelle sans coup à enchaîner (ou un échiquier sans pions pour le sens), le trait et l'orientation de départ viennent des contrôles « Trait » et « Lecture » ; les coups suivants conservent le trait réel calculé par chess.js. Une flèche, une sélection ou un glissement de pièce ne modifie plus la position, le trait ou l'historique.
- Le mode Direct web nécessite `getDisplayMedia` et, pour la carte au premier plan, l'API **Document Picture-in-Picture** (Chrome/Edge). Sur Safari/Firefox, ou si la fenêtre PiP est refusée/fermée, la carte reste dans une **fenêtre flottante interne** déplaçable et redimensionnable ; le bouton « Rouvrir la PiP » n'apparaît que si l'API est disponible.
- Sur iPhone, le mode Direct nécessite un appareil réel et l'extension **Broadcast Upload** `com.chesscoach.ios.broadcast` embarquée dans l'application. Aucun groupe d'apps n'est requis : l'extension envoie les images à la boucle locale de l'app (`127.0.0.1:41783`), ce qui fonctionne avec la signature gratuite SideStore. Le simulateur ne teste ni la diffusion ReplayKit ni la PiP système. iOS n'autorise qu'une PiP à la fois : une autre app peut suspendre celle de ChessCoach, qui la reprend automatiquement (reprise après un échec de démarrage, redémarrage à la suspension, action « Reprendre la PiP » au retour dans l'app). Si la PiP système reste indisponible, l'application le signale et utilise la fenêtre flottante interne (visible seulement dans l'application). La PiP système est dessinée au-dessus des apps : si ReplayKit l'inclut dans la capture et qu'elle recouvre l'échiquier, déplacez-la hors de l'échiquier.
- Stockfish Lite WASM est single-thread : la profondeur atteinte dépend du temps par coup.
- La classification reste une estimation par points attendus, pas un verdict humain.
- Le retour de 3 s compare le coup à l'analyse de la position précédente. Si cette analyse n'est pas encore disponible (analyse automatique désactivée ou coup joué trop vite), aucun retour n'est affiché.
