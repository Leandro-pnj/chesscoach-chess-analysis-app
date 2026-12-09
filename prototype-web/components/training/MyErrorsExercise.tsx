import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Globe2,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import type { AppSettings } from "../../lib/settings";
import type { ChessComIdentity } from "../../lib/chesscom/identity";
import { ChessComClient, chessComErrorMessage } from "../../lib/chesscom/api";
import { userColorForGame } from "../../lib/chesscom/pgn";
import { analyzeChessComGame, CancelledGameError } from "../../lib/chesscom/review";
import {
  errorReviewKey,
  errorsFromReview,
  filterErrorsByClassifications,
  loadErrorReviewStore,
  markErrorResolved,
  resetErrorReviewStore,
  saveErrorReviewStore,
  type ErrorItem,
} from "../../lib/chesscom/errorReview";
import { EngineManager } from "../../lib/engine/manager";
import { Progress } from "../ui";
import ErrorTrainer from "../chesscom/ErrorTrainer";
import TrainingShell from "./TrainingShell";

export default function MyErrorsExercise({
  settings,
  identity,
  onOpenChessCom,
  onNotify,
  onBack,
}: {
  settings: AppSettings;
  identity?: ChessComIdentity | null;
  onOpenChessCom?: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
  onBack: () => void;
}) {
  const [username, setUsername] = useState(identity?.username ?? "");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [trainerErrors, setTrainerErrors] = useState<ErrorItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!username && identity?.username) setUsername(identity.username);
  }, [identity, username]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const closeTrainer = () => {
    setTrainerErrors([]);
    setProgress(0);
    setProgressLabel("");
  };

  const handleErrorResolved = (gameId: string, ply: number) => {
    saveErrorReviewStore(markErrorResolved(loadErrorReviewStore(), gameId, ply));
  };

  const analyze = async (options: { reset?: boolean } = {}) => {
    const clean = username.trim();
    if (!clean || loading) return;
    if (options.reset) resetErrorReviewStore();

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setEmptyMessage(null);
    setTrainerErrors([]);
    setProgress(0);
    setProgressLabel("Chargement de vos archives Chess.com…");

    try {
      const client = new ChessComClient();
      const slice = await client.getArchiveSlice(clean, 3, controller.signal);
      if (controller.signal.aborted) return;
      if (!slice.games.length) {
        setError("Aucune partie trouvée dans les trois derniers mois de votre archive.");
        return;
      }

      const store = loadErrorReviewStore();
      const reviewed = new Set(store.reviewedGameIds);
      const resolved = new Set(store.resolvedErrorKeys);
      const gamesToAnalyze = slice.games
        .slice(0, settings.errorGameCount)
        .filter((game) => !reviewed.has(game.id));

      if (!gamesToAnalyze.length) {
        setEmptyMessage(
          `Toutes vos ${settings.errorGameCount} dernières parties ont déjà été analysées et corrigées.`
        );
        return;
      }

      const allErrors: ErrorItem[] = [];
      let filteredOut = 0;
      let failed = 0;

      for (let index = 0; index < gamesToAnalyze.length; index += 1) {
        if (controller.signal.aborted) return;
        const game = gamesToAnalyze[index];
        setProgress((index / gamesToAnalyze.length) * 100);
        setProgressLabel(`Analyse de la partie ${index + 1}/${gamesToAnalyze.length}…`);

        try {
          const userColor = userColorForGame(game, clean) ?? "w";
          const review = await analyzeChessComGame(EngineManager.get(), game, {
            depth: Math.max(10, Math.min(12, settings.bestDepth)),
            movetime: Math.max(180, Math.min(450, Math.round(settings.timeLimit * 200))),
            multipv: Math.max(2, Math.min(3, settings.multipv)),
            userElo: settings.userElo,
            userColor,
            onProgress: (value, label) => {
              if (controller.signal.aborted) return;
              setProgress(((index + value) / gamesToAnalyze.length) * 100);
              setProgressLabel(
                `Partie ${index + 1}/${gamesToAnalyze.length} · ${label}`
              );
            },
            isCancelled: () => controller.signal.aborted,
          });
          if (controller.signal.aborted) return;

          const errors = errorsFromReview(review, userColor);
          const pending = errors.filter(
            (item) => !resolved.has(errorReviewKey(game.id, item.ply))
          );
          // The full pending set drives the progress store: a game is only
          // marked as reviewed when every error is corrected, even the types
          // temporarily hidden by the classification filter. That way,
          // widening the filter later surfaces them again.
          const selectedPending = filterErrorsByClassifications(
            pending,
            settings.errorClassifications
          );
          filteredOut += pending.length - selectedPending.length;
          allErrors.push(...selectedPending);

          const currentStore = loadErrorReviewStore();
          currentStore.gameErrorCounts[game.id] = errors.length;
          if (pending.length === 0) {
            if (!currentStore.reviewedGameIds.includes(game.id)) {
              currentStore.reviewedGameIds.push(game.id);
            }
          } else {
            currentStore.reviewedGameIds = currentStore.reviewedGameIds.filter(
              (id) => id !== game.id
            );
          }
          saveErrorReviewStore(currentStore);
        } catch (gameError) {
          if (gameError instanceof CancelledGameError) return;
          failed += 1;
          if (import.meta.env.DEV) {
            console.error(`Erreur analyse partie ${game.id}:`, gameError);
          }
        }
      }

      if (controller.signal.aborted) return;
      setProgress(100);
      setProgressLabel("Analyse terminée.");

      const severityOrder: Record<string, number> = {
        blunder: 0,
        missed: 1,
        mistake: 2,
      };
      allErrors.sort((a, b) => {
        const severity =
          (severityOrder[a.classificationKey] ?? 9) - (severityOrder[b.classificationKey] ?? 9);
        return severity !== 0 ? severity : b.lossCp - a.lossCp;
      });

      const failedSuffix =
        failed > 0 ? ` (${failed} partie${failed > 1 ? "s" : ""} non analysée${failed > 1 ? "s" : ""})` : "";

      if (!allErrors.length) {
        if (filteredOut > 0) {
          setEmptyMessage(
            `Aucune erreur des classifications sélectionnées dans les ${gamesToAnalyze.length} partie${
              gamesToAnalyze.length > 1 ? "s" : ""
            } analysée${gamesToAnalyze.length > 1 ? "s" : ""}${failedSuffix}. Élargissez les classifications dans Préférences → Erreurs de mes parties.`
          );
          onNotify("Aucune erreur des classifications sélectionnées.", "info");
          return;
        }
        setEmptyMessage(
          `Aucune erreur à corriger dans les ${gamesToAnalyze.length} partie${
            gamesToAnalyze.length > 1 ? "s" : ""
          } analysée${gamesToAnalyze.length > 1 ? "s" : ""}${failedSuffix}.`
        );
        onNotify("Aucune erreur trouvée dans les parties analysées.", "info");
        return;
      }

      setTrainerErrors(allErrors);
      onNotify(
        `${allErrors.length} erreur${allErrors.length > 1 ? "s" : ""} à corriger${failedSuffix}.`,
        "success"
      );
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(chessComErrorMessage(cause));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  if (trainerErrors.length > 0) {
    return (
      <TrainingShell
        eyebrow="Vos parties"
        title="Erreurs de mes parties"
        subtitle="La position revient au moment de l'erreur. Rejouez le meilleur coup ; chaque correction est enregistrée pour ne plus vous la reproposer."
        icon={TriangleAlert}
        onBack={onBack}
        actions={
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {trainerErrors.length} erreur{trainerErrors.length > 1 ? "s" : ""}
          </span>
        }
      >
        <ErrorTrainer
          errors={trainerErrors}
          onClose={closeTrainer}
          onErrorResolved={handleErrorResolved}
          animationsEnabled={settings.animations}
          errorReplayDuration={settings.errorReplayDuration}
        />
      </TrainingShell>
    );
  }

  return (
    <TrainingShell
      eyebrow="Vos parties"
      title="Erreurs de mes parties"
      subtitle="Analysez vos dernières parties Chess.com et rejouez les gaffes, erreurs et occasions manquées repérées par Stockfish. Les erreurs déjà corrigées sont ignorées."
      icon={TriangleAlert}
      onBack={onBack}
      actions={
        identity ? (
          <span className="rounded-lg border border-[#2b5c47] bg-[#14251e] px-2.5 py-1.5 text-[9px] font-bold text-[#8be8b6]">
            {identity.username}
          </span>
        ) : undefined
      }
    >
      <div className="mx-auto max-w-2xl">
        <section className="panel rounded-xl p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
              <TriangleAlert size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[14px] font-bold text-[#e6f1ea]">Analyser mes dernières parties</h2>
              <p className="mt-1 text-[10px] leading-relaxed text-[#85938e]">
                Les {settings.errorGameCount} dernières parties de l'archive sont analysées
                localement par Stockfish. Rien n'est envoyé à un serveur.
              </p>
            </div>
          </div>

          <div className="mt-4">
            <label
              htmlFor="error-username"
              className="text-[9px] font-bold text-[#6f9d85]"
            >
              Pseudo Chess.com
            </label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input
                id="error-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void analyze();
                }}
                placeholder="Votre pseudo Chess.com"
                className="h-[36px] min-w-0 flex-1 rounded-lg border border-[#2c3a34] bg-[#0f1713] px-3 text-[11px] text-[#e6f1ea] outline-none transition focus:border-[#3d6a52]"
              />
              <button
                type="button"
                onClick={() => void analyze()}
                disabled={loading || !username.trim()}
                className="flex h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[#57d795] px-4 text-[10.5px] font-extrabold text-[#102014]  transition hover:brightness-105 disabled:cursor-default disabled:opacity-40"
              >
                {loading ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <ArrowRight size={13} />
                )}
                {loading ? "Analyse…" : "Analyser mes parties"}
              </button>
            </div>
          </div>

          {loading && (
            <div className="mt-4 rounded-lg border border-[#2a373e] bg-[#0f1613] p-3">
              <div className="flex items-center justify-between gap-2 text-[9px] text-[#9fb0a7]">
                <span className="truncate">{progressLabel || "Analyse en cours…"}</span>
                <span className="font-mono text-[#8be8b6]">{Math.round(progress)} %</span>
              </div>
              <div className="mt-2">
                <Progress value={progress} label="Progression de l'analyse" />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[#6f8178]">
                La première analyse charge le moteur WASM. Gardez cet onglet ouvert.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-[#5a302f] bg-[#251514] px-3 py-2 text-[10px] font-semibold leading-relaxed text-[#ff9a96]">
              {error}
            </div>
          )}

          {emptyMessage && !loading && (
            <div className="mt-4 rounded-lg border border-[#4b3d2a] bg-[#211a10] px-3 py-2 text-[10px] leading-relaxed text-[#e2bd83]">
              <p>{emptyMessage}</p>
              <button
                type="button"
                onClick={() => void analyze({ reset: true })}
                className="mt-2 flex items-center gap-1.5 rounded-md border border-[#5b462a] bg-[#2a2114] px-2.5 py-1.5 text-[9px] font-bold text-[#e2bd83] transition hover:bg-[#332817]"
              >
                <RefreshCw size={11} /> Réinitialiser et relancer
              </button>
            </div>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-[#28342e] bg-[#0e1412] p-3">
              <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#8be8b6]">
                <ShieldCheck size={12} /> Analyse locale
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Les coups sont évalués par le moteur embarqué, puis les erreurs sont classées par
                gravité.
              </p>
            </div>
            <div className="rounded-lg border border-[#28342e] bg-[#0e1412] p-3">
              <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#8be8b6]">
                <TriangleAlert size={12} /> Progression conservée
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
                Une erreur corrigée n'est plus proposée lors des prochaines analyses.
              </p>
            </div>
          </div>

          {!identity && onOpenChessCom && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#28342e] bg-[#0e1412] px-3 py-2.5">
              <span className="text-[9px] text-[#85938e]">
                Aucun compte connecté dans l'application. Vous pouvez saisir votre pseudo ci-dessus
                ou ouvrir l'onglet Chess.com.
              </span>
              <button
                type="button"
                onClick={onOpenChessCom}
                className="flex items-center gap-1.5 rounded-md border border-[#33423a] bg-[#17221c] px-2.5 py-1.5 text-[9px] font-bold text-[#b9cac0] transition hover:bg-[#1e2b24]"
              >
                <Globe2 size={11} /> Ouvrir Chess.com
              </button>
            </div>
          )}
        </section>

        <p className="mt-3 text-[10px] leading-relaxed text-[#7d9187]">
          L'analyse réutilise exactement le pipeline de l'onglet Chess.com : mêmes seuils, mêmes
          explications et mêmes corrections enregistrées. Les réglages de l'exercice (replay,
          classifications et nombre de parties) se trouvent dans Préférences → Erreurs de mes parties.
        </p>
      </div>
    </TrainingShell>
  );
}
