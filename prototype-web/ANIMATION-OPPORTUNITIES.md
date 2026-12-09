# Opportunités d'animation — ChessCoach

Passe `find-animation-opportunities` (lecture seule). Le code n'a pas été modifié.
Périmètre : application web validée et son emballage iPhone (`?ios=1`), 4 vues,
9 exercices, modales Réglages/Guide/FEN, Chess.com et analyse Stockfish.

Vocabulaire existant : une seule courbe, `cubic-bezier(0.22, 1, 0.36, 1)`
(`scale-in` 0.22 s, `fade-up` 0.45 s, `ios-sheet-in` 0.3 s) ; glissement des
pièces ; bulles du coach ; bascule globale « Animations » → `.no-animations`
(`App.tsx:935`, `index.css:185-202`). Aucune requête `prefers-reduced-motion`
n'existe aujourd'hui : chaque recette ci-dessous doit être doublée par cette
préférence système, en conservant les fondus et en supprimant les transformations.

## 1. Opportunités retenues

| # | Emplacement | Aujourd'hui | Objectif | Fréquence | Mouvement proposé |
| --- | --- | --- | --- | --- | --- |
| 1 | `components/ui.tsx:256` et `:271` ; `index.css:423-438` | La modale entre en `scale-in` 0,22 s, mais le voile apparaît d'un coup et `if (!open) return null` la démonte instantanément à la fermeture. En mode iOS, la feuille glisse depuis le bas puis disparaît sans sortie. | Cohérence spatiale / éviter une rupture | Occasionnelle (Réglages, Guide, FEN) | Voile : `opacity 0 → 1`, 180 ms. Panneau : sortie `opacity 1 → 0` + `scale(1) → scale(0.98)`, 180 ms, même courbe ; en `ios-embed`, `translateY(0) → translateY(16px)` pour repartir par le bas. Garder le nœud monté jusqu'à la fin de la transition, puis restaurer le focus. |
| 2 | `index.css:122-145` ; boutons icônes `components/Topbar.tsx:62-66`, `components/Sidebar.tsx:314`, `components/chesscom/GameReview.tsx:423` | Seul `.btn-primary:active` réagit (`translateY(1px)`). `.btn-ghost`, les boutons icônes et les entrées de navigation n'ont que des états `:hover` : au doigt, aucun retour de pression. | Retour tactile | Dizaines de fois/jour | Sur les contrôles de chrome uniquement (jamais les cases de l'échiquier) : `:active { transform: scale(0.97) }`, `transition: transform 120ms cubic-bezier(0.22, 1, 0.36, 1)`. En `prefers-reduced-motion`, remplacer l'échelle par `opacity: 0.88`. |
| 3 | `App.tsx:992-1015` ; minuterie `App.tsx:144-148` | Le toast entre en `fade-up` 0,45 s, puis `setToast(null)` le retire d'un coup après 3,8 s. | Cohérence spatiale (même bord à l'entrée et à la sortie) | Occasionnelle (copie, import, préférences) | Sortie 180 ms : `opacity 1 → 0` + `translateY(0) → translateY(8px)`, même courbe, depuis le bord inférieur droit. Conserver `role="status"` et le bouton de fermeture. |
| 4 | `components/training/MateExercise.tsx:397-401` ; `components/training/EndgamesExercise.tsx:334-346` ; `components/chesscom/ErrorTrainer.tsx:539-550` | Le bandeau « Puzzle résolu », le bilan de finale et l'écran « Toutes les erreurs corrigées ! » apparaissent sans transition. | Indication d'état + plaisir (moment rare) | Rare | Entrée succès uniquement : `opacity 0 → 1` + `scale(0.96) → scale(1)`, 220 ms, même courbe. Ne pas animer les messages d'erreur ou d'information. En `prefers-reduced-motion` : fondu seul. |
| 5 | `components/Topbar.tsx:127-134` | Le panneau « Moteur UCI embarqué » entre en `scale-in` depuis le centre et se ferme instantanément, alors qu'il est ancré sous le bouton à droite. | Cohérence spatiale | Occasionnelle | `transform-origin: top right` ; entrée `scale(0.96) → 1` + `opacity 0 → 1`, 160 ms ; sortie 140 ms, même courbe. |

## 2. Candidats écartés

- `components/ChessBoard.tsx:552` — sélection de case et surbrillance du dernier coup. **Écarté : interaction centrale, 100+ fois par session ; la lecture de la position doit rester instantanée.** Le glissement existant des pièces (`piece-slide`) suffit.
- `components/training/TrainingMenu.tsx:98` — grille des 9 exercices. **Écarté : menu revisité des dizaines de fois par jour ; un stagger de 30-80 ms retarderait l'accès et relèverait de la décoration.**
- `components/AnalysisPanel.tsx:708-718` — accordéon « Détails du calcul ». **Écarté : une animation de hauteur déplacerait les données voisines pendant la lecture, et le panneau est déjà dense.** L'ouverture en fondu suffit.
- `components/chesscom/ChessComView.tsx:408-413` — cartes d'archives après chargement. **Écarté : données que l'utilisateur vient scanner ; un fondu d'entrée retarderait la lecture sans apporter d'information.**
- `index.css:63` — barre d'évaluation (largeur animée 700 ms). **Écarté : déjà animée ; en ajouter serait décorer une donnée fonctionnelle.**

## 3. Verdict

L'interface possède déjà un vocabulaire d'animation cohérent et une bascule
globale ; le manque n'est pas à l'entrée mais à la sortie. Les trois fermetures
instantanées (modale, toast, popover) sont les ruptures les plus visibles, et la
sortie de modale est le gain de perception le plus fort sur iPhone. Le retour de
pression vient ensuite, parce qu'il couvre tous les taps de chrome sans toucher
à l'échiquier. Le budget « plaisir » se limite au moment rare de réussite d'un
exercice.

Pour transformer une ligne en plan d'implémentation :
`improve-animations plan <description de la ligne>`.
