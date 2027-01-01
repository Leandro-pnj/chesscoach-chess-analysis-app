import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ExternalLink,
  Filter,
  Globe2,
  LoaderCircle,
  RefreshCw,
  Search,
  Settings2,
  Swords,
  UserRound,
  X,
} from "lucide-react";
import type { Color } from "../../lib/chess";
import type { AppSettings } from "../../lib/settings";
import { EngineManager } from "../../lib/engine/manager";
import {
  ChessComClient,
  chessComErrorMessage,
} from "../../lib/chesscom/api";
import {
  formatGameDate,
  resultForUser,
  timeClassLabel,
} from "../../lib/chesscom/format";
import {
  gameMoveCount,
  parseChessComPgn,
  userColorForGame,
} from "../../lib/chesscom/pgn";
import {
  analyzeChessComGame,
  CancelledGameError,
} from "../../lib/chesscom/review";
import type {
  ChessComGame,
  ChessComProfile,
  GameReview,
  ParsedChessComGame,
} from "../../lib/chesscom/types";
import {
  identityFromProfile,
  loadChessComIdentity,
  saveChessComIdentity,
  type ChessComIdentity,
} from "../../lib/chesscom/identity";
import { Avatar, Tag } from "../ui";
import GameReviewView from "./GameReview";
import GameSummary, { type SummaryAnalysisState } from "./GameSummary";
import { countryFlag, playerInitials } from "./PlayerStrip";
import { scrollMainToTop } from "../../lib/scroll";

const ARCHIVE_FILTERS = ["all", "bullet", "blitz", "rapid", "daily"] as const;

interface ChessComViewProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
  /** Keeps the sidebar pseudo and avatar in sync with the connected account. */
  onIdentityChange?: (identity: ChessComIdentity) => void;
}

interface Selection {
  game: ChessComGame;
  parsed: ParsedChessComGame;
}

function readStoredUsername(): string {
  return loadChessComIdentity()?.username ?? "";
}

function PlayerLine({
  name,
  rating,
  color,
  isYou,
}: {
  name: string;
  rating?: number;
  color: Color;
  isYou: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span
        className={`h-[7px] w-[7px] shrink-0 rounded-full border ${
          color === "w" ? "border-[#8c9a92] bg-[#f0efe5]" : "border-[#4a5450] bg-[#1d2421]"
        }`}
      />
      <span className={`truncate text-[10px] ${isYou ? "font-bold text-[#dcebe2]" : "text-[#b6c4bc]"}`}>
        {name}
      </span>
      {rating !== undefined && (
        <span className="shrink-0 font-mono text-[10px] text-[#7d9187]">
          {rating.toLocaleString("fr-FR")}
        </span>
      )}
      {isYou && <span className="shrink-0 text-[9.5px] font-bold text-[#65e6a4]">vous</span>}
    </div>
  );
}

function ArchiveGameCard({
  game,
  userColor,
  onOpen,
}: {
  game: ChessComGame;
  userColor: Color;
  onOpen: () => void;
}) {
  const result = resultForUser(game, userColor);
  return (
    <article className="group flex flex-col rounded-xl border border-[#242f2a] bg-[#0f1613] p-3 transition hover:border-[#355346]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] text-[#7d8f85]">
          <CalendarDays size={10} className="text-[#5d8a72]" />
          {formatGameDate(game.endTime)}
        </span>
        <div className="flex items-center gap-1">
          <Tag tone="neutral" className="!py-[1px] !text-[9.5px]">
            {timeClassLabel(game.timeClass)}
          </Tag>
          <Tag
            tone={result.tone === "green" ? "green" : result.tone === "red" ? "red" : "neutral"}
            className="!py-[1px] !text-[9.5px]"
          >
            {result.label}
          </Tag>
        </div>
      </div>
      <div className="mt-2 space-y-1.5">
        <PlayerLine name={game.white.username} rating={game.white.rating} color="w" isYou={userColor === "w"} />
        <PlayerLine name={game.black.username} rating={game.black.rating} color="b" isYou={userColor === "b"} />
      </div>
      <div className="mt-2.5 flex items-end justify-between gap-2 border-t border-[#202b26] pt-2">
        <span className="min-w-0 truncate text-[10px] text-[#6f8178]">
          {game.opening ?? "Ouverture inconnue"} · {gameMoveCount(game)} coups
        </span>
        <button
          onClick={onOpen}
          className="flex shrink-0 items-center gap-1 rounded-md border border-[#333f39] bg-[#18211d] px-2 py-1 text-[9px] font-bold text-[#c6d5cd] transition hover:bg-[#202c26]"
        >
          Bilan <ArrowRight size={10} />
        </button>
      </div>
    </article>
  );
}

export default function ChessComView({
  settings,
  onOpenSettings,
  onNotify,
  onIdentityChange,
}: ChessComViewProps) {
  const client = useMemo(() => new ChessComClient(), []);
  const [username, setUsername] = useState(readStoredUsername);
  const [draft, setDraft] = useState(readStoredUsername);
  const [profile, setProfile] = useState<ChessComProfile | null>(null);
  const [archiveGames, setArchiveGames] = useState<ChessComGame[]>([]);
  const [archiveErrors, setArchiveErrors] = useState<string[]>([]);
  const [months, setMonths] = useState(3);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeFilter, setTimeFilter] = useState<(typeof ARCHIVE_FILTERS)[number]>("all");
  const [selected, setSelected] = useState<Selection | null>(null);
  const [profiles, setProfiles] = useState<Record<string, ChessComProfile>>({});
  const [screen, setScreen] = useState<"list" | "summary" | "review">("list");
  useEffect(() => {
    scrollMainToTop();
  }, [screen]);
  const [review, setReview] = useState<GameReview | null>(null);
  const [reviewPly, setReviewPly] = useState(1);
  const [analysisState, setAnalysisState] = useState<SummaryAnalysisState>("idle");
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("Préparation de l'analyse…");
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const profilesAbortRef = useRef<AbortController | null>(null);
  const selectedRef = useRef<Selection | null>(null);
  const loadTokenRef = useRef(0);
  const cancelRef = useRef(false);
  const analysisRunningRef = useRef(false);
  const analysisRunRef = useRef(0);
  const lastRequestedRef = useRef("");
  const didAutoLoadRef = useRef(false);
  const onIdentityChangeRef = useRef(onIdentityChange);
  onIdentityChangeRef.current = onIdentityChange;

  const userColor: Color = selected
    ? userColorForGame(selected.game, username) ?? "w"
    : "w";

  const load = useCallback(
    async (name: string, options: { months?: number; append?: boolean } = {}) => {
      const clean = name.trim();
      if (!clean) {
        setError("Entrez votre pseudo Chess.com pour charger vos parties.");
        return;
      }
      lastRequestedRef.current = clean;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = ++loadTokenRef.current;
      const targetMonths = options.months ?? months;
      if (options.append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
        // Never leave a previous account's profile or games on screen while
        // the new request is running (or if it fails).
        setProfile(null);
        setArchiveGames([]);
        setArchiveErrors([]);
      }
      try {
        const loadedProfile = await client.getPlayer(clean, controller.signal);
        if (token !== loadTokenRef.current) return;
        setProfile(loadedProfile);
        // Update the sidebar as soon as the profile arrives, even if the game
        // archives are slow or partially unavailable.
        setUsername(loadedProfile.username);
        setDraft(loadedProfile.username);
        const identity = identityFromProfile(loadedProfile);
        saveChessComIdentity(identity);
        onIdentityChangeRef.current?.(identity);
        const archiveResult = await client.getArchiveSlice(clean, targetMonths, controller.signal);
        if (token !== loadTokenRef.current || controller.signal.aborted) return;

        setArchiveGames(archiveResult.games);
        setArchiveErrors(archiveResult.errors);
        setError(null);
      } catch (caught) {
        if (controller.signal.aborted || token !== loadTokenRef.current) return;
        setError(chessComErrorMessage(caught));
      } finally {
        if (token === loadTokenRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [client, months]
  );

  // Load the saved account once, like the rest of the app restores its settings.
  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    const saved = readStoredUsername();
    if (saved) void load(saved, { months: 3 });
  }, [load]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      profilesAbortRef.current?.abort();
      if (analysisRunningRef.current) {
        analysisRunRef.current += 1;
        analysisRunningRef.current = false;
        cancelRef.current = true;
        EngineManager.get().cancelReview();
      }
    };
  }, []);

  const submitUsername = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = draft.trim();
    if (!clean) {
      setError("Entrez votre pseudo Chess.com pour charger vos parties.");
      return;
    }
    setMonths(3);
    void load(clean, { months: 3 });
  };

  const refresh = () => {
    const clean = (lastRequestedRef.current || username).trim();
    if (clean) void load(clean, { months });
  };

  const loadMore = () => {
    const clean = (lastRequestedRef.current || username).trim();
    if (!clean || loadingMore) return;
    const nextMonths = months + 3;
    setMonths(nextMonths);
    void load(clean, { months: nextMonths, append: true });
  };

  const openGame = (
    game: ChessComGame,
    options: { autoStart?: boolean } = {}
  ) => {
    try {
      const parsed = parseChessComPgn(game);
      const selection: Selection = { game, parsed };
      selectedRef.current = selection;
      setSelected(selection);
      setScreen("summary");
      setReview(null);
      setAnalysisState("idle");
      setAnalysisError(null);
      setProgress(0);
      setProgressLabel("Préparation de l'analyse…");
      setProfiles(profile ? { [profile.username.toLowerCase()]: profile } : {});
      profilesAbortRef.current?.abort();
      const controller = new AbortController();
      profilesAbortRef.current = controller;
      void client
        .getProfiles([game.white.username, game.black.username], controller.signal)
        .then((result) => {
          if (selectedRef.current?.game.id === game.id) {
            setProfiles((current) => ({ ...current, ...result }));
          }
        })
        .catch(() => undefined);
      if (options.autoStart) {
        // Clicking an archived game is already an explicit request to review
        // it: start Stockfish now instead of waiting for a second click.
        void startAnalysis(selection, { openReviewOnDone: false });
      }
    } catch (caught) {
      onNotify(
        caught instanceof Error ? caught.message : "Cette partie Chess.com est illisible.",
        "error"
      );
    }
  };

  const startAnalysis = async (
    selectionOverride?: Selection,
    options: { openReviewOnDone?: boolean } = {}
  ) => {
    const selection = selectionOverride ?? selectedRef.current;
    if (!selection) return;
    if (analysisRunningRef.current) {
      // A previous review is still unwinding (cancelled or replaced): stop it
      // so it cannot post stale progress or results for this selection.
      cancelRef.current = true;
      EngineManager.get().cancelReview();
    }
    const runToken = ++analysisRunRef.current;
    cancelRef.current = false;
    analysisRunningRef.current = true;
    const isCurrent = () =>
      runToken === analysisRunRef.current &&
      !cancelRef.current &&
      selectedRef.current?.game.id === selection.game.id;
    setAnalysisState("running");
    setAnalysisError(null);
    setProgress(0);
    setProgressLabel("Préparation de l'analyse…");
    try {
      const result = await analyzeChessComGame(EngineManager.get(), selection.game, {
        depth: Math.max(10, Math.min(12, settings.bestDepth)),
        movetime: Math.max(180, Math.min(450, Math.round(settings.timeLimit * 200))),
        multipv: Math.max(2, Math.min(3, settings.multipv)),
        userElo: settings.userElo,
        userColor: userColorForGame(selection.game, username) ?? "w",
        onProgress: (value, label) => {
          if (!isCurrent()) return;
          setProgress(value);
          setProgressLabel(label);
        },
        isCancelled: () => cancelRef.current || runToken !== analysisRunRef.current,
      });
      if (!isCurrent()) return;
      setReview(result);
      setAnalysisState("done");
      setReviewPly(1);
      // A game opened from the archive already starts its analysis. Keeping the
      // summary visible lets the classification totals appear as soon as the
      // engine finishes; "Revoir le bilan" then opens the move-by-move review.
      if (options.openReviewOnDone ?? true) setScreen("review");
      onNotify("Bilan prêt", "success");
    } catch (caught) {
      if (runToken !== analysisRunRef.current) return;
      if (caught instanceof CancelledGameError) {
        setAnalysisState("idle");
        setProgress(0);
        setProgressLabel("Préparation de l'analyse…");
        onNotify("Analyse annulée", "info");
        return;
      }
      if (cancelRef.current || selectedRef.current?.game.id !== selection.game.id) return;
      const message = caught instanceof Error ? caught.message : "Analyse de la partie impossible.";
      setAnalysisState("error");
      setAnalysisError(message);
      onNotify(message, "error");
    } finally {
      if (runToken === analysisRunRef.current) analysisRunningRef.current = false;
    }
  };

  const cancelAnalysis = () => {
    if (!analysisRunningRef.current) return;
    analysisRunningRef.current = false;
    analysisRunRef.current += 1;
    cancelRef.current = true;
    EngineManager.get().cancelReview();
    setAnalysisState("idle");
    setProgress(0);
    setProgressLabel("Préparation de l'analyse…");
    onNotify("Analyse annulée", "info");
  };

  const backToList = () => {
    cancelAnalysis();
    profilesAbortRef.current?.abort();
    selectedRef.current = null;
    setSelected(null);
    setScreen("list");
    setReview(null);
    setAnalysisState("idle");
    setProfiles({});
  };

  const backToSummary = () => {
    setScreen("summary");
  };

  const openReview = (ply = 1) => {
    if (!review) return;
    setReviewPly(Math.max(0, Math.min(review.moves.length, ply)));
    setScreen("review");
  };

  const filteredArchives = useMemo(
    () =>
      timeFilter === "all"
        ? archiveGames
        : archiveGames.filter((game) => game.timeClass === timeFilter),
    [archiveGames, timeFilter]
  );

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: archiveGames.length };
    for (const game of archiveGames) {
      const key = game.timeClass ?? "unknown";
      result[key] = (result[key] ?? 0) + 1;
    }
    return result;
  }, [archiveGames]);

  if (screen === "summary" && selected) {
    return (
      <GameSummary
        parsed={selected.parsed}
        profiles={profiles}
        userColor={userColor}
        review={review}
        analysisState={analysisState}
        progress={progress}
        progressLabel={progressLabel}
        analysisError={analysisError}
        onStart={() => void startAnalysis()}
        onCancel={cancelAnalysis}
        onOpenReview={openReview}
        onBack={backToList}
        onOpenSettings={onOpenSettings}
      />
    );
  }

  if (screen === "review" && review && selected) {
    return (
      <GameReviewView
        key={`${review.game.id}-${reviewPly}`}
        review={review}
        userColor={userColor}
        profiles={profiles}
        initialPly={reviewPly}
        onBack={backToSummary}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-3">
      <section className="panel overflow-hidden rounded-xl">
        <div className="relative border-b border-[#202b26] bg-[#101814] px-4 py-4">
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3c7a5d] bg-[#1a3226] shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
                <Swords size={20} className="text-[#7fe4b1]" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-[19px] font-extrabold tracking-[-0.03em] text-[#f0f7f2]">Chess.com</h1>
                  <Tag tone={username ? "green" : "neutral"} dot className="!py-[2px] !text-[9.5px]">
                    {username ? "En ligne" : "Hors ligne"}
                  </Tag>
                </div>
                <p className="mt-1 max-w-[620px] text-[10px] leading-relaxed text-[#84968c]">
                  Archives publiques de vos parties. Les parties{" "}
                  <span className="font-semibold text-[#a9c4b5]">live</span> ne sont pas exposées par l'API
                  publique.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={refresh}
                disabled={!username || loading}
                className="flex items-center gap-1.5 rounded-lg border border-[#2f3d36] bg-[#16201b] px-2.5 py-2 text-[10px] font-semibold text-[#b8c8bf] transition hover:bg-[#1d2a23] disabled:opacity-40"
              >
                <RefreshCw size={11} className={loading ? "animate-spin" : ""} /> Actualiser
              </button>
              <button
                onClick={onOpenSettings}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2f3d36] bg-[#16201b] p-0 text-[#b8c8bf] transition hover:bg-[#1d2a23]"
                aria-label="Préférences"
              >
                <Settings2 size={13} />
              </button>
            </div>
          </div>

          <form onSubmit={submitUsername} className="relative mt-3 flex flex-wrap items-center gap-2">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-[#33423a] bg-[#0b1210] px-2.5 py-2 focus-within:border-[#4c7d63]">
              <UserRound size={13} className="shrink-0 text-[#6f9b83]" />
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Votre pseudo Chess.com (ex. hikaru)"
                className="min-w-0 flex-1 bg-transparent text-[10.5px] text-[#e3ede7] outline-none placeholder:text-[#5d6f65]"
                aria-label="Nom d'utilisateur Chess.com"
                autoComplete="username"
              />
              {draft && (
                <button
                  type="button"
                  onClick={() => setDraft("")}
                  className="shrink-0 text-[#5d6f65] hover:text-white"
                  aria-label="Effacer"
                >
                  <X size={12} />
                </button>
              )}
            </label>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg bg-[#57d795] px-3.5 py-2 text-[10px] font-extrabold text-[#102014]  transition hover:brightness-105 disabled:opacity-50"
            >
              {loading ? <LoaderCircle size={12} className="animate-spin" /> : <Search size={12} />}
              Charger
            </button>
          </form>

          {profile && (
            <div className="relative mt-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-[#2a3a32] bg-[#0e1713]/80 px-2.5 py-2">
              <Avatar
                initials={playerInitials(profile.username)}
                size={30}
                image={profile.avatar}
                ring
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[10.5px] font-bold text-[#dcebe2]">
                    {profile.name ?? profile.username}
                  </span>
                  {profile.title && <Tag tone="amber" className="!py-[0px] !text-[9px]">{profile.title}</Tag>}
                  {profile.countryCode && <span className="text-[10px]">{countryFlag(profile.countryCode)}</span>}
                </div>
                <div className="text-[10px] text-[#7d9187]">@{profile.username}</div>
              </div>
              <a
                href={profile.url ?? `https://www.chess.com/member/${encodeURIComponent(profile.username)}`}
                target="_blank"
                rel="noreferrer"
                className="ml-auto flex items-center gap-1 text-[10px] font-semibold text-[#79b99a] hover:text-[#a8e4c4]"
              >
                Profil Chess.com <ExternalLink size={9} />
              </a>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-[#26332d] bg-[#0b1210] px-2.5 py-1.5 text-[9.5px] font-bold text-[#b9edd0]">
            <CalendarDays size={10} />
            Mes parties
            <span className="font-mono text-[9.5px] text-[#7d9187]">{archiveGames.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Filter size={10} className="mr-0.5 text-[#5d7066]" />
            {ARCHIVE_FILTERS.map((filter) => (
              <button
                key={filter}
                onClick={() => setTimeFilter(filter)}
                className={`min-h-[32px] rounded border px-2 py-1 text-[9.5px] font-semibold transition ${
                  timeFilter === filter
                    ? "border-[#3f6a54] bg-[#1a2c23] text-[#a9e3c4]"
                    : "border-[#29352f] bg-[#101713] text-[#71847a] hover:text-[#b7c7be]"
                }`}
              >
                {filter === "all" ? "Toutes" : timeClassLabel(filter)}
                <span className="ml-1 font-mono text-[9px] opacity-60">{counts[filter] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-[#5a3633] bg-[#1f1413] px-3 py-2.5 text-[10px] leading-relaxed text-[#e7aaa5]">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
          <button
            onClick={refresh}
            className="shrink-0 rounded border border-[#6b403c] bg-[#2a1a18] px-2 py-1 text-[10px] font-bold text-[#f0b5b0] hover:bg-[#35201d]"
          >
            Réessayer
          </button>
        </div>
      )}

      {archiveErrors.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-[#54442a] bg-[#1d1810] px-3 py-2.5 text-[9.5px] leading-relaxed text-[#d9bd8a]">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1">
            Certains mois n'ont pas pu être chargés. Les parties disponibles sont affichées.
            <span className="mt-0.5 block text-[10px] text-[#a98f63]">{archiveErrors.join(" · ")}</span>
          </span>
        </div>
      )}

      {loading ? (
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="h-[132px] animate-pulse rounded-xl border border-[#232f29] bg-[#0f1613]" />
          ))}
        </div>
      ) : !username ? (
        <section className="panel flex flex-col items-center justify-center rounded-xl px-6 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2f4438] bg-[#142019]">
            <Globe2 size={24} className="text-[#6fc79a]" />
          </span>
          <h2 className="mt-3 text-[14px] font-bold text-[#e3eee8]">Connectez votre compte Chess.com</h2>
          <p className="mt-1.5 max-w-[420px] text-[10px] leading-relaxed text-[#81948a]">
            Entrez votre pseudo pour retrouver vos archives publiques. Aucun mot de
            passe n'est demandé : l'API Chess.com est publique.
          </p>
          <button
            onClick={() => document.querySelector<HTMLInputElement>('input[aria-label="Nom d\'utilisateur Chess.com"]')?.focus()}
            className="mt-4 flex items-center gap-1.5 rounded-lg bg-[#57d795] px-3.5 py-2 text-[10px] font-extrabold text-[#102014]"
          >
            <Search size={12} /> Charger mes parties
          </button>
        </section>
      ) : filteredArchives.length ? (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredArchives.map((game) => (
              <ArchiveGameCard
                key={game.id}
                game={game}
                userColor={userColorForGame(game, username) ?? "w"}
                onOpen={() => openGame(game, { autoStart: true })}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#24302a] bg-[#0f1613] px-3 py-2.5">
            <span className="text-[10px] text-[#6f8178]">
              {archiveGames.length} partie{archiveGames.length > 1 ? "s" : ""} sur les {months} derniers
              mois d'archives.
            </span>
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="flex items-center gap-1.5 rounded-md border border-[#33423a] bg-[#17221c] px-2.5 py-1.5 text-[9px] font-bold text-[#b9cac0] transition hover:bg-[#1e2b24] disabled:opacity-50"
            >
              {loadingMore ? <LoaderCircle size={11} className="animate-spin" /> : <RefreshCw size={11} />}
              Charger 3 mois de plus
            </button>
          </div>
        </div>
      ) : (
        <section className="panel flex flex-col items-center justify-center rounded-xl px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2c3c34] bg-[#111b16]">
            <CalendarDays size={20} className="text-[#6f9b83]" />
          </span>
          <h2 className="mt-3 text-[12.5px] font-bold text-[#dce9e2]">
            {timeFilter === "all" ? "Aucune partie archivée" : `Aucune partie ${timeClassLabel(timeFilter).toLowerCase()}`}
          </h2>
          <p className="mt-1 max-w-[400px] text-[9.5px] leading-relaxed text-[#7c8f84]">
            Les archives publiques des {months} derniers mois sont chargées. Essayez une autre catégorie ou
            chargez davantage de mois.
          </p>
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-[#355346] bg-[#16241d] px-3 py-1.5 text-[9.5px] font-bold text-[#b7e3cb]"
          >
            {loadingMore ? <LoaderCircle size={11} className="animate-spin" /> : <RefreshCw size={11} />}
            Charger 3 mois de plus
          </button>
        </section>
      )}

      <div className="flex flex-wrap items-start gap-2 rounded-xl border border-[#242f2a] bg-[#0d1411] px-3 py-2.5 text-[10px] leading-relaxed text-[#7d9187]">
        <Globe2 size={11} className="mt-0.5 shrink-0 text-[#5d8a72]" />
        <span className="min-w-0 flex-1">
          API publique Chess.com : les parties privées et les comptes fermés ne sont pas accessibles.
          L'API peut limiter les requêtes ; en cas d'erreur 429, patientez une minute. Le PGN et les
          horloges <span className="font-mono">%clk</span> sont lus tels quels, puis analysés.
        </span>
      </div>
    </div>
  );
}
