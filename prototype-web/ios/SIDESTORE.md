# Installer ChessCoach sur iPhone avec SideStore

ChessCoach est livré sous forme d'**IPA non signé**. SideStore le signe avec
votre Apple ID et l'installe sur l'iPhone, sans jailbreak et sans Mac au
quotidien. La signature d'un compte gratuit expire au bout de **7 jours** ;
SideStore la renouvelle.

> L'application cible iOS 17 et versions suivantes, y compris iOS 26. Elle est
> compilée pour tous les iPhone (portrait et paysage). Le simulateur ne permet
> pas de tester la caméra.

## 1. Prérequis

- Un iPhone sous iOS 17 ou plus récent.
- [SideStore](https://sidestore.io/) installé et fonctionnel.
- Le **pairing file** de l'iPhone et **StosVPN** configurés, comme demandé par
  SideStore. Sans cela, SideStore ne peut pas signer sur l'appareil.
- Un identifiant Apple (compte gratuit suffisant).
- Le **mode développeur** activé : Réglages → Confidentialité et sécurité →
  Mode développeur → activer → redémarrer.
- Un PC Windows/macOS pour récupérer l'IPA (le build peut se faire dans
  GitHub Actions, sans Mac local).

### Limites d'un compte Apple gratuit

- signature valable 7 jours (renouvellement SideStore) ;
- 3 applications actives au maximum ;
- 10 identifiants d'app (App IDs) par semaine ;
- certaines fonctions iCloud/notifications ne sont pas disponibles, mais
  ChessCoach n'en dépend pas.

Un compte développeur payant porte la signature à 1 an.

## 2. Obtenir l'IPA

### Option A — GitHub Actions (recommandé, sans Mac)

La racine du dépôt doit être le dossier `build-chesscoach-chess-analysis-app`
(celui qui contient `prototype-web/` et `.github/workflows/ios.yml`).

1. Créer un dépôt vide sur GitHub, puis pousser le projet. Exemple :

   ```bash
   cd build-chesscoach-chess-analysis-app
   git init
   git add .
   git commit -m "ChessCoach web + coque iOS"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/<votre-depot>.git
   git push -u origin main
   ```

   Un dépôt privé fonctionne aussi. Ne pas pousser `node_modules/`, `dist/`
   ni `prototype-web/ios/build/` (le `.gitignore` s'en charge s'il est
   conservé).

2. Ouvrir l'onglet **Actions** → **Build unsigned iOS IPA** → **Run workflow**.
3. Attendre la fin du job (environ 4 à 10 minutes : tests web, build Xcode,
   packaging).
4. Télécharger l'artefact **ChessCoach-unsigned-ipa** : c'est une archive ZIP.
5. Décompresser l'archive : elle contient le fichier **`ChessCoach-unsigned.ipa`**.
   C'est ce fichier `.ipa` qu'il faut donner à SideStore, **pas le ZIP**.

Le workflow :

- installe Node et les dépendances web ;
- exécute `npm run typecheck` et les 270 tests ;
- compile le bundle web et le copie dans `ios/ChessCoach/Web` ;
- génère le projet avec XcodeGen ;
- compile en Release pour `iphoneos` avec `CODE_SIGNING_ALLOWED=NO` ;
- produit un IPA avec `Payload/ChessCoach.app`.

Il utilise le Xcode **stable** le plus récent installé sur le runner macOS
(pas une bêta). Pour bénéficier du SDK iOS 26 (apparence Liquid Glass),
vérifier que le runner dispose de Xcode 26 ; sinon, l'app reste compatible
iOS 26 mais avec l'apparence de la version SDK utilisée.

### Option B — Mac local

Prérequis : Xcode 16 ou 26, [XcodeGen](https://github.com/yonaskolb/XcodeGen),
Node.js 22.

```bash
cd prototype-web
npm ci
npm run build

# Copie du bundle web dans la cible iOS
bash ios/scripts/prepare-web.sh

cd ios
xcodegen generate
xcodebuild \
  -project ChessCoach.xcodeproj \
  -scheme ChessCoach \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  DEVELOPMENT_TEAM="" \
  build

APP="build/Build/Products/Release-iphoneos/ChessCoach.app"
rm -rf Payload ChessCoach-unsigned.ipa
mkdir Payload
cp -R "$APP" Payload/ChessCoach.app
ditto -c -k --sequesterRsrc --keepParent Payload ChessCoach-unsigned.ipa
```

Sous Windows, utiliser `ios/scripts/prepare-web.ps1` puis un runner macOS /
GitHub Actions pour la partie Xcode.

> **Important** : `ChessCoach.app` doit contenir le dossier `Web/` avec
> `Web/index.html`. Sans lui, le splash affiche « Le bundle web est absent ».
> C'est le rôle de `prepare-web`.

## 3. Installer avec SideStore

1. Ouvrir SideStore, s'assurer que StosVPN est connecté et que le pairing file
   est valide.
2. Onglet **My Apps** → bouton **+** → sélectionner
   `ChessCoach-unsigned.ipa`.
3. Choisir son identifiant Apple et signer.
4. Laisser le bundle ID `com.chesscoach.ios`. En cas de conflit avec une autre
   app, ajouter un suffixe (par exemple `com.votrepseudo.chesscoach`) dans
   SideStore ou dans `ios/project.yml` (`PRODUCT_BUNDLE_IDENTIFIER`) puis
   reconstruire.
5. Lancer l'installation. SideStore peut demander de garder l'app au premier
   plan ; ne pas verrouiller l'iPhone.
6. Si iOS refuse le développeur : Réglages → Général → VPN et gestion de
   l'appareil → Apple Development : votre identifiant → **Faire confiance**.
7. Ouvrir ChessCoach. Accorder l'accès à la caméra au premier usage du Live.

## 4. Premier lancement

1. Le splash affiche « Préparation du moteur local… ».
2. L'écran Analyse apparaît ; la pastille moteur passe au vert après le
   chargement de Stockfish.
3. Ouvrir **Réglages** pour vérifier l'Elo, la profondeur et les options.
4. Tester une analyse, puis **Chess.com** avec un pseudo public.
5. Tester **Live caméra** sur un échiquier réel : l'aperçu s'affiche, la
   reconnaissance tourne à environ 2 images/s.

Le premier chargement peut être plus lent : le WASM Stockfish (environ 1,8 Mo)
et le modèle de vision sont chargés depuis le bundle local, pas depuis Internet.

## 5. Renouveler la signature (tous les 7 jours)

- Garder StosVPN actif.
- Ouvrir SideStore → **My Apps** → ChessCoach → **Refresh** (ou laisser le
  rafraîchissement automatique en arrière-plan).
- Ne pas supprimer l'app : une désinstallation efface aussi les données
  locales (réglages, parties, historique d'entraînement).
- Si SideStore affiche « Unable to refresh », vérifier le pairing file, StosVPN
  et la connexion ; relancer SideStore.

## 6. Dépannage

| Symptôme | Cause probable / solution |
|---|---|
| « Le bundle web est absent » | `prepare-web` n'a pas été exécuté avant le build, ou `Web/index.html` n'est pas dans l'IPA. Reconstruire. |
| Écran blanc après le splash | Le serveur local n'a pas démarré (port 41783 occupé) ou un asset manque. Fermer l'app, relancer ; si cela persiste, reconstruire et vérifier les logs Xcode. |
| Moteur bloqué sur « chargement » | Le Worker/WASM n'a pas été servi. Vérifier que `Web/engine/stockfish-19-lite-single.js` et `.wasm` sont présents et que le build web est à jour. |
| Caméra refusée | Réglages → ChessCoach → Caméra. La simulation n'a pas de caméra. |
| Partage indisponible | Utiliser le bouton Partager du bilan ; la feuille iOS doit s'ouvrir. Sinon, copier le texte et vérifier que l'app n'est pas en mode restreint. |
| « Unable to install » | Bundle ID déjà utilisé, limite de 3 apps, ou certificat expiré. Changer le bundle ID ou rafraîchir. |
| SideStore refuse le fichier / « Invalid IPA » | L'artefact GitHub est un ZIP. Le décompresser et importer le `.ipa` qu'il contient, pas le ZIP. |
| L'app se ferme au lancement | Signature invalide/expirée, ou IPA corrompu. Réinstaller via SideStore ; vérifier que l'IPA contient bien le dossier `Web/` (environ 17 Mo). |
| Les données ont disparu | L'app a été supprimée/réinstallée, ou le port/origine a changé. Garder le port fixe et mettre à jour sans désinstaller. |
| iOS 26 : style inattendu | Reconstruire avec Xcode 26 pour le SDK iOS 26 ; sinon l'app reste fonctionnelle avec l'apparence du SDK précédent. |

## 7. Confidentialité

- Aucun compte Chess.com n'est demandé ; seules les archives publiques sont
  lues.
- Les réglages, parties importées et résultats restent dans le conteneur de
  l'app (`WKWebsiteDataStore`).
- Stockfish et la reconnaissance d'échiquier s'exécutent sur l'iPhone.
- Les images de la caméra ne sont ni envoyées ni stockées par le serveur
  local ; le serveur ne sert que les fichiers statiques du bundle.
- Les seules requêtes réseau sortantes concernent l'API publique Chess.com et
  les avatars associés.

## 8. Désinstallation

Supprimer l'app depuis l'écran d'accueil (ou SideStore). Cela supprime le
conteneur et donc les réglages, parties et historiques. Pour conserver les
données, toujours **mettre à jour** avec le même bundle ID plutôt que
désinstaller/réinstaller.
