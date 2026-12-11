# ChessCoach iOS

Portage iPhone de l'application web ChessCoach validée. Le cœur React,
Stockfish WASM, la vision ONNX et les 263 tests restent inchangés ; une coque
SwiftUI native fournit la navigation, l'en-tête, les feuilles iOS, la caméra,
le partage et le presse-papiers.

## Démarrage rapide

```powershell
# 1. Depuis prototype-web
npm ci
npm run typecheck
npm run test
npm run build

# 2. Copier le bundle web dans la cible iOS
powershell -ExecutionPolicy Bypass -File ios/scripts/prepare-web.ps1

# 3. Générer et ouvrir le projet Xcode (macOS)
cd ios
xcodegen generate
open ChessCoach.xcodeproj
```

Sur macOS/Linux, remplacer l'étape 2 par `bash ios/scripts/prepare-web.sh`.

Choisir son équipe de signature dans Xcode, puis lancer sur un iPhone iOS 17+.
Pour installer sans Mac local, utiliser le workflow GitHub Actions
`.github/workflows/ios.yml` et suivre [SIDESTORE.md](SIDESTORE.md).
Le workflow `.github/workflows/ios-simulator.yml` compile et lance l'app dans
un simulateur iPhone pour vérifier le démarrage, sans signature.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — décision, écrans, pont, données,
  limites iOS, vérifications.
- [SIDESTORE.md](SIDESTORE.md) — build IPA, signature, installation,
  renouvellement 7 jours, dépannage.

## Structure

```
ios/
├── project.yml                  # projet XcodeGen
├── ChessCoach/
│   ├── App/                     # SwiftUI, en-tête, tab bar, modèle
│   ├── Shell/                   # serveur local, pont WKWebView
│   ├── Resources/               # Info.plist, polices, icône, logo
│   └── Web/                     # bundle web copié (généré)
└── scripts/                     # préparation du bundle, icône
```

## Notes

- Le port local est fixe (`41783`) pour conserver l'origine du `localStorage`.
- `Live écran` devient `Live caméra` : WKWebView n'expose pas
  `getDisplayMedia` à une app tierce.
- Le PNG du bilan passe par la feuille de partage iOS au lieu d'un
  téléchargement.
- Le simulateur ne teste ni la caméra ni les performances WASM réelles.
