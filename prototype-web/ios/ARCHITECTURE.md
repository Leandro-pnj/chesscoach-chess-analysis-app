# ChessCoach iOS — architecture, écrans et pont natif

Cette note décrit le portage iPhone de l'application web ChessCoach validée
(`prototype-web`). Le principe est volontairement conservateur : **le code web
validé reste la source de vérité métier**, et une coque SwiftUI native apporte
les conventions iOS (barre d'onglets, en-tête, feuilles modales, partage,
caméra, presse-papiers). Aucune règle d'échecs, d'analyse ou d'entraînement
n'est réécrite en Swift.

## 1. Décision d'architecture

### Options examinées

| Approche | Parité fonctionnelle | Risque | Effort |
|---|---|---|---|
| Réécriture SwiftUI complète | Faible au départ : 700 Ko de TypeScript, Stockfish WASM, ONNX, 9 exercices, 263 tests | Très élevé : chaque règle doit être re-testée, divergence probable | Très important |
| WebView + contenu en ligne | Moyenne | Dépend du réseau, origine différente, localStorage et API instables | Faible mais fragile |
| **Coque SwiftUI + WKWebView + serveur HTTP local** | **Élevée : le bundle web validé est embarqué tel quel** | Moyen : limites propres à WKWebView (capture d'écran, WASM, permissions) | Maîtrisé |

L'approche retenue est la troisième. Elle conserve :

- le moteur Stockfish 19 Lite WASM single-thread et son Worker ;
- la reconnaissance d'échiquier ONNX (`@scoriiu/fenshot`) ;
- les règles, classifications, calculs d'Elo, revues Chess.com et tests ;
- le design (palette, Manrope, JetBrains Mono, logo, composants) ;
- les clés `localStorage` existantes.

La coque native remplace uniquement ce qui doit l'être sur iPhone : navigation
par tab bar, en-tête, feuilles modales, partage, presse-papiers et caméra.

### Pourquoi un serveur HTTP local

WKWebView refuse ou dégrade plusieurs fonctions sur `file://` :

- les Web Workers (Stockfish) ;
- `WebAssembly.instantiateStreaming` et le MIME `application/wasm` ;
- les modules ES et certaines polices.

Le bundle est donc servi depuis `http://127.0.0.1:41783/` par un petit serveur
HTTP en lecture seule (`WebAssetServer`, Network.framework). Le port est fixe
pour que l'origine — et donc le `localStorage` — reste stable entre deux
lancements.

## 2. Vue d'ensemble

```
┌──────────────────────────────────────────────────────────────┐
│ ChessCoachApp (SwiftUI)                                      │
│                                                              │
│  RootView                                                    │
│  ├── NativeHeader   logo · état moteur · Guide · Réglages     │
│  ├── WebAppView ── WKWebView ── HTTP 127.0.0.1:41783          │
│  │                                ▲                           │
│  │                                │ WebAssetServer            │
│  │                                │ (bundle Web/)             │
│  └── NativeTabBar   Analyse · Chess.com · Moteurs · Training │
│                                                              │
│  WebBridge  ◄── messages JS : ready / state / copy / share   │
│             ──► événements  : navigate / open-settings / ... │
└──────────────────────────────────────────────────────────────┘
```

Le WKWebView est **unique et persistant**. Changer d'onglet natif ne recharge
pas l'application : il envoie un événement de navigation au routeur React, ce
qui préserve l'état de l'analyse, de la partie Chess.com et des exercices.

## 3. Inventaire des écrans

### Coque native

| Écran | Contenu |
|---|---|
| Splash | Logo, nom, sous-titre, progression ; message d'erreur + « Réessayer » si le bundle ou le serveur manque. |
| En-tête | Logo et titre contextuel, pastille d'état du moteur (détail au toucher), bouton Guide, bouton Réglages, bouton Fermer quand une feuille web est ouverte. |
| Tab bar | Analyse, Chess.com, Moteurs, Entraînement. Icônes SF Symbols, teinte verte, retour haptique. |
| Erreur de chargement | Panneau natif avec message et bouton Recharger. |
| Partage | `UIActivityViewController` pour le PNG du bilan ; le texte passe par le presse-papiers natif. |

### Écrans web embarqués (parité complète)

#### Analyse (`analyse`)

- Échiquier interactif, orientation, sélection, coups légaux, promotion.
- Barre d'évaluation partagée (sigmoïde, mat, ancrage selon l'orientation).
- Panneau source :
  - **Photo / capture** : import d'image, recadrage, reconnaissance ONNX,
    orientation, correction, application au plateau ;
  - **Live caméra** (adaptation iOS de « Live écran ») : caméra arrière,
    aperçu, reconnaissance à 2 Hz, arrêt/démarrage ;
  - **FEN** : saisie/validation, édition via la modale FEN.
- Panneau d'analyse : profondeur, meilleur coup, variantes MultiPV,
  classification du coup, evaluation, progression, arrêt.
- Liste des coups, navigation, retour au début, game info.
- Import de parties, chargement d'une partie Chess.com, notifications toast.
- Modale **Éditeur FEN**.

#### Chess.com (`chesscom`)

- Connexion par pseudo public (API Chess.com, sans mot de passe).
- Profil : avatar, nom, titre, drapeau, lien externe.
- Archives : filtres bullet/blitz/rapid/daily, chargement, erreurs partielles.
- **Résumé** : joueurs, résultat, précision, classement de la partie,
  ouvertures, phases, progression de l'analyse.
- **Revue** : graphe d'évaluation, navigation pli par pli, coups classés,
  commentaires, erreurs, lecture automatique, retour au résumé.
- Modale **Compétences** : précision par phase (ouverture, milieu, finale).
- Partage : texte du bilan (presse-papiers natif) et image PNG (feuille de
  partage iOS).
- Les parties live ne sont pas exposées par l'API publique : l'écran le
  signale, comme sur le web.

#### Moteurs & niveaux (`moteurs`)

- État du moteur, nom, plage UCI_Elo, options lues dynamiquement
  (`UCI_LimitStrength`, `UCI_Elo`, `Skill Level`, `MultiPV`, `Hash`, `Threads`).
- Test du moteur.
- Table de conversion Elo demandé → configuration UCI.
- Mode bas niveau : explication du comportement sous la plage UCI_Elo.
- Accès aux réglages.

#### Entraînement (`entrainement`)

- Profil d'entraînement, Elo de classification, statistiques, derniers
  résultats, sélection d'une partie importée.
- Menu des 9 exercices :
  1. **Elo** — jouer un coup, Stockfish le classe et montre le meilleur ;
  2. **Tactiques** — mats rapides classiques ;
  3. **Finales** — finale aléatoire à convertir contre le moteur ;
  4. **Ouvertures** — mémoriser les premières lignes ;
  5. **Mes erreurs** — rejouer les erreurs de ses parties Chess.com ;
  6. **Mat en N** — position aléatoire à mater en 1 à 4 coups ;
  7. **Partie libre** — bot calibré, pendule, indices, annulation ;
  8. **Bandes d'erreurs** — erreurs typiques de sa tranche, bilan et drills ;
  9. **Coach** — partie contre Marcel, commentaires, recherche et rejeu des
     erreurs.
- Chaque exercice utilise la coque d'entraînement web (retour, progression,
  coach, notifications) ; la tab bar native reste disponible.

#### Modales transverses

| Modale | Onglets / contenu |
|---|---|
| **Préférences** | Analyse, Coach & Elo, Interface, Données, Erreurs de mes parties. Stockage local (`chesscoach.settings.v2`). |
| **Guide** | Prise en main, sources, moteur, entraînement, Chess.com, confidentialité. |
| **Éditeur FEN** | Validation, orientation, application. |
| **Compétences** | Précision par phase d'une partie revue. |

## 4. Navigation et gestes iOS

- **Tab bar** : 4 destinations, sélection immédiate, état conservé.
- **En-tête** : le logo reste visible ; le titre devient « Préférences »,
  « Guide » ou « Éditeur FEN » quand la feuille correspondante est ouverte.
- **Feuilles** : les modales web sont transformées en bottom sheets par
  `html.ios-embed .modal-panel` ; la tab bar est masquée pendant l'ouverture,
  l'en-tête propose « Fermer ».
- **Retour** : les exercices et la revue gardent leurs boutons Retour web.
- **Liens externes** : toute navigation hors origine locale est interceptée et
  ouverte dans Safari (profil Chess.com, documentation).
- **Partage** : feuille iOS native ; le texte est copié via `UIPasteboard`.
- **Clavier** : fermeture interactive par glissement ; les champs web gardent
  leur comportement d'origine.
- **Orientation** : portrait et paysage ; le contenu se réorganise via les
  media queries existantes.

## 5. Pont natif

### Web → natif

Handler `window.webkit.messageHandlers.chesscoach`, exposé uniquement dans la
WKWebView de l'application.

| Message | Effet |
|---|---|
| `{type:"ready"}` | Le routeur React est monté ; le splash disparaît. |
| `{type:"state", view, engine, identity, overlays}` | Met à jour l'onglet sélectionné, la pastille moteur et l'état des feuilles. |
| `{type:"copy", text}` | Copie dans le presse-papiers iOS + retour haptique. |
| `{type:"share", items:[{kind:"image", base64, mime, filename}]}` | Ouvre `UIActivityViewController` avec le PNG du bilan. |

### Natif → web

Événements `CustomEvent` sur `window` :

| Événement | Effet |
|---|---|
| `chesscoach:navigate` (`detail`: `analyse`, `chesscom`, `moteurs`, `entrainement`) | Change de vue React, ferme les modales et la sélection. |
| `chesscoach:open-settings` | Ouvre les Préférences. |
| `chesscoach:open-guide` | Ouvre le Guide. |
| `chesscoach:escape` | Ferme toute modale / sélection. |

WKWebView ne présente pas les `alert()` / `confirm()` JavaScript sans
`WKUIDelegate`. Le pont les convertit en alertes UIKit : « Annuler » /
« Confirmer » pour les suppressions de données, « OK » pour les messages. La
permission caméra de `getUserMedia` est accordée par le même délégué pour
l'origine locale uniquement.

Le mode `?ios=1` permet de tester cette coque dans un navigateur de bureau :
il ajoute `ios-embed` et active les mêmes écouteurs, sans pont natif.

### Règles de sécurité

- Le handler n'accepte que les types ci-dessus ; tout le reste est ignoré.
- La navigation WebView est limitée à `127.0.0.1` / `localhost` ; les autres
  schémas `http(s)` et `mailto` partent dans l'application système.
- Aucune donnée utilisateur n'est exposée au serveur local : il ne sert que
  des fichiers statiques du bundle.
- Le serveur est en lecture seule (`GET`/`HEAD`), sans listing de répertoire,
  avec protection contre les traversées de chemin.
- La caméra et les images restent sur l'iPhone ; aucun flux n'est envoyé.

## 6. Données et persistance

| Donnée | Clé / emplacement |
|---|---|
| Réglages | `localStorage` → `chesscoach.settings.v2` |
| Parties importées | `localStorage` → `chesscoach.games.v1` |
| Entraînement | `localStorage` → `chesscoach.training.v1` |
| Identité Chess.com | `localStorage` → `chesscoach.chesscom.username` (+ cache d'identité) |
| Stockage WebKit | `WKWebsiteDataStore.default()` |

L'origine est **stable** (`http://127.0.0.1:41783`). C'est la raison pour
laquelle le port est fixe : changer de port créerait une nouvelle origine et
donnerait l'impression d'une perte de données. Si le port est occupé, le splash
affiche une erreur explicite ; fermer l'application qui le bloque puis
relancer suffit.

Aucun compte Chess.com n'est demandé : seules les archives publiques sont
interrogées. Les réglages, parties et résultats restent dans le conteneur de
l'application. Supprimer l'application supprime ces données (une mise à jour
SideStore avec le même bundle ID les conserve).

## 7. Moteur, vision et performances

- **Stockfish 19 Lite** : Worker single-thread, WASM 1,8 Mo, aucun
  `SharedArrayBuffer` ni en-tête COOP/COEP nécessaire.
- **Vision** : ONNX Runtime Web + modèle `chess-tiles-v2.onnx` + gabarits
  `lib/vision/model.json`. Le runtime et le modèle sont servis depuis
  `vision/` avec les bons types MIME.
- **Premier lancement** : la compilation WASM et le chargement du modèle
  peuvent prendre quelques secondes ; le splash reste affiché jusqu'à
  `ready`.
- **Arrière-plan** : iOS suspend les Workers ; au retour, WebKit reprend. Si
  le processus web est tué, le délégué recharge la page. Les données
  `localStorage` sont conservées.
- **Mémoire** : le bundle pèse environ 16,7 Mo (dont 12,4 Mo de runtime ONNX,
  1,8 Mo de Stockfish et 1,2 Mo de modèle de vision). Le serveur streame les
  fichiers par blocs de 512 Ko pour éviter un pic mémoire.

## 8. Adaptations et limites assumées

1. **Live écran → Live caméra.** `getDisplayMedia` n'existe pas pour une app
   tierce dans WKWebView. La capture d'un autre onglet ou d'une autre app
   nécessiterait une extension de diffusion ReplayKit et un groupe d'apps.
   L'écran utilise donc la caméra arrière, ce qui couvre le cas d'usage
   « filmer un échiquier réel ». L'interface, les messages et l'icône changent
   en conséquence ; aucune image ne quitte l'iPhone.
2. **Téléchargement PNG → feuille de partage.** iOS ne propose pas de
   « Télécharger » dans une WebView. Le PNG est remis à `UIActivityViewController`
   (Enregistrer l'image, Messages, Mail, AirDrop…).
3. **Presse-papiers via le pont.** `navigator.clipboard` peut être refusé hors
   geste utilisateur ; le pont natif est plus fiable.
4. **Zoom web désactivé.** Le viewport verrouille le zoom pour éviter les
   doubles-taps sur l'échiquier. La coque native reste lisible ; le contenu web
   conserve ses tailles validées.
5. **Dynamic Type.** Les libellés natifs utilisent Manrope à taille fixe pour
   rester fidèles au design ; le contenu web n'hérite pas de Dynamic Type.
   VoiceOver lit les contrôles natifs et les rôles ARIA du web.
6. **iOS 26.** La cible de déploiement est iOS 17 ; le projet se compile avec
   le SDK disponible (Xcode 26 recommandé). Les matériaux natifs
   (`ultraThinMaterial`) adoptent automatiquement l'apparence système, sans
   API réservée à iOS 26, ce qui garde une seule cible pour tous les iPhone
   compatibles iOS 17 à 26.
7. **Signature 7 jours.** C'est une contrainte SideStore / compte Apple gratuit,
   pas une limite de l'app. Voir `SIDESTORE.md`.

## 9. Fichiers livrés

```
prototype-web/
├── App.tsx                         # mode embarqué, événements, état natif
├── index.html                      # viewport iOS, mode app, flag natif
├── index.css                       # feuilles iOS, palette
├── lib/platform.ts                 # pont, copie, partage
├── lib/live/capture.ts             # caméra arrière sur iOS
├── lib/chesscom/share.ts           # PNG → feuille de partage
├── components/SourcePanel.tsx      # onglet Live caméra + aperçu
├── components/AnalyzeView.tsx      # passage du flux caméra
├── components/chesscom/GameReview.tsx
└── ios/
    ├── project.yml                 # projet XcodeGen
    ├── README.md
    ├── ARCHITECTURE.md             # ce document
    ├── SIDESTORE.md                # installation
    ├── ChessCoach/
    │   ├── App/
    │   │   ├── ChessCoachApp.swift
    │   │   ├── RootView.swift
    │   │   ├── NativeChrome.swift
    │   │   ├── WebShellModel.swift
    │   │   └── AppTheme.swift
    │   ├── Shell/
    │   │   ├── WebAssets.swift
    │   │   ├── WebAssetServer.swift
    │   │   └── WebBridge.swift
    │   ├── Resources/
    │   │   ├── Info.plist
    │   │   ├── Fonts/              # Manrope + JetBrains Mono statiques
    │   │   └── Assets.xcassets/    # icône, logo, couleurs
    │   └── Web/                    # bundle web copié (généré)
    └── scripts/
        ├── prepare-web.ps1
        ├── prepare-web.sh
        └── make-app-icon.mjs
.github/workflows/ios.yml           # build IPA non signé
```

## 10. Build et vérifications

### Web

```powershell
cd prototype-web
npm ci
npm run typecheck
npm run test          # 24 fichiers, 263 tests
npm run build
```

### Bundle iOS

```powershell
cd prototype-web
powershell -ExecutionPolicy Bypass -File ios/scripts/prepare-web.ps1
cd ios
xcodegen generate
```

Puis ouvrir `ios/ChessCoach.xcodeproj`, choisir son équipe de signature et
lancer sur un iPhone (iOS 17+). Le simulateur permet de tester l'interface,
mais **pas** la caméra ni les performances WASM réelles.

### Vérifications réalisées

- `npm run typecheck` : propre.
- `npm run test` : 24 fichiers, 263 tests passés.
- Mode `?ios=1` : sidebar et topbar masquées, navigation par événements,
  modales en feuille, viewport mobile sans débordement horizontal.
- Test WebKit (Playwright, iPhone 13) sur le bundle de production : Stockfish
  jusqu'à la profondeur 12 avec évaluation et meilleur coup, reconnaissance CNN
  à 95,6 % sur une capture Chess.com réelle, application de la position dans
  l'analyseur, aucune erreur console.
- Test du pont natif dans WebKit : messages `ready`, `state`, `copy` et
  navigation par événements, fermeture des feuilles et changement d'onglet.
- Géométrie des modales à 375×667 et 390×664 : aucun contrôle hors écran, les
  footers se replient sur deux lignes quand nécessaire.
- Revue des chemins d'assets : `engine/`, `vision/`, `pieces/`, `assets/`
  servis avec les bons MIME.

### À vérifier sur appareil

1. Premier lancement : splash puis analyse, moteur qui se charge.
2. Analyse d'une position, profondeur, meilleur coup, arrêt.
3. Import photo + reconnaissance + orientation.
4. Live caméra : autorisation, aperçu, reconnaissance, arrêt.
5. Chess.com : pseudo public, archives, résumé, revue, compétences.
6. Partage PNG et copie du texte.
7. Les 9 exercices, en particulier Mat en N et Coach.
8. Réglages : modification, fermeture, réouverture, persistance après
   relance.
9. Rotation portrait/paysage, clavier dans FEN, retour arrière.
10. Mise en arrière-plan puis retour ; relance ; données conservées.

## 11. Évolutions possibles

- **Capture d'écran réelle** : extension ReplayKit « Broadcast Upload » +
  groupe d'apps + cible supplémentaire. Coût et complexité notables ; à faire
  seulement si le besoin est confirmé.
- **Coque 100 % native** : possible écran par écran, en réutilisant les
  modules TypeScript comme spécification et les tests comme filet. La coque
  actuelle permet justement de valider l'usage avant un tel investissement.
- **Port dynamique avec migration de stockage** : si le port fixe devenait
  problématique, migrer les clés `chesscoach.*` vers un stockage natif ou
  utiliser un scheme stable avec un handler dédié (plus risqué pour les
  Workers).
- **Dynamic Type / accessibilité avancée** : injecter une échelle de police
  CSS depuis les réglages iOS, ou passer à des composants natifs pour les
  écrans critiques.

---

**Principe directeur** : aucune fonctionnalité web n'est supprimée. Les deux
adaptations visibles — caméra au lieu de la capture d'écran, feuille de partage
au lieu du téléchargement — sont imposées par iOS et signalées dans
l'interface. Le reste est le comportement validé, servi localement et piloté
par une coque native.
