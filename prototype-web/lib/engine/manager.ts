import { validateFen, type Analysis, type Color, type MoveHint, type PieceType } from "../chess";
import { isBookMove } from "./book";
import { classifyMove, classifySuggestion, isSacrifice, type Classification } from "./classify";
import {
  clampElo,
  pickWeightedMove,
  planEngineLevel,
  randomLegalMove,
  temperatureForElo,
  type EngineLevelPlan,
  type EloRange,
} from "./elo";
import {
  botCandidateFromUci,
  botCandidatesFromLegalMoves,
  type BotCandidate,
  type BotCandidateSet,
  type BotCandidatesOptions,
} from "./bot";
import { formatNodes, pvToSan, uciToMove } from "./notation";
import { scoreToCp, UciEngine, WorkerTransport, type UciInfo, type UciSearchResult } from "./uci";

export class CancelledError extends Error {
  constructor() {
    super("Analyse annulée");
    this.name = "CancelledError";
  }
}

/** Reject illegal placements before they reach a UCI engine. */
function requireValidFen(fen: string): string {
  const result = validateFen(fen);
  if (!result.ok || !result.fen) throw new Error(result.error ?? "Position illégale.");
  return result.fen;
}

interface RawLine {
  multipv: number;
  uci: string;
  scoreSide: number;
  mate?: number;
  pv: string[];
}

interface FullBase {
  fen: string;
  turn: Color;
  lines: RawLine[];
  bestSideCp: number;
  depth: number;
  nodes: number;
  timeMs: number;
  bestMoveUci: string;
}

export interface EngineStatus {
  ready: boolean;
  loading: boolean;
  name: string;
  range: EloRange | null;
  error: string | null;
  enginePath: string;
}

export interface AnalyzePositionOptions {
  fen: string;
  /** Elo used for classification thresholds. */
  userElo: number;
  /** Elo used by the limited engine for the adapted move (same as `userElo`). */
  adaptedElo: number;
  /** Target depth for the full-strength best-move search. */
  bestDepth: number;
  /** Target depth for the limited engine and the adapted-move re-evaluation. */
  adaptedDepth: number;
  /** Search time per position, in milliseconds. */
  movetime: number;
  multipv: number;
  force?: boolean;
  /** Classification of the move that led to this position, when already known. */
  playedClassification?: Classification | null;
  onProgress?: (progress: number, depth: number, nodes: number) => void;
}

export interface EngineSelfTest {
  name: string;
  bestmove: string;
  depth: number;
  nodes: number;
  timeMs: number;
  lines: number;
  range: EloRange | null;
}

export interface PlayedMoveAnalysis {
  classification: Classification;
  played: MoveHint;
  best: MoveHint;
  lossCp: number;
}

export interface ReviewPosition {
  fen: string;
  turn: Color;
  /** White point of view. */
  evalCp: number;
  /** Mate distance from the side to move, when forced. */
  mate?: number;
  best: MoveHint;
  top: MoveHint[];
  depth: number;
  nodes: number;
  timeMs: number;
}

export interface ReviewPositionOptions {
  fen: string;
  depth: number;
  movetime: number;
  multipv: number;
  elo: number;
}

const ENGINE_URL = "/engine/stockfish-19-lite-single.js";
const DEFAULT_ENGINE_NAME = "Stockfish 19 Lite WASM";

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function turnOf(fen: string): Color {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

function toWhiteCp(cpSide: number, turn: Color): number {
  return turn === "w" ? cpSide : -cpSide;
}

function moveHint(
  fen: string,
  line: RawLine,
  rank: number,
  bestSideCp: number,
  turn: Color,
  elo: number,
  secondBestSideCp?: number
): MoveHint {
  const move = uciToMove(fen, line.uci);
  const evalCp = toWhiteCp(line.scoreSide, turn);
  const bestWhite = toWhiteCp(bestSideCp, turn);
  const isBest = Math.abs(line.scoreSide - bestSideCp) < 0.5 && rank === 1;
  return {
    san: move?.san ?? line.uci,
    from: line.uci.slice(0, 2),
    to: line.uci.slice(2, 4),
    uci: line.uci,
    evalCp,
    rank,
    pv: pvToSan(fen, line.pv),
    piece: move?.piece as PieceType | undefined,
    captured: (move?.captured as PieceType | undefined) ?? undefined,
    mate: line.mate,
    lossCp: Math.max(0, Math.round(bestSideCp - line.scoreSide)),
    classification: classifySuggestion(bestWhite, evalCp, turn, elo, isBest, {
      isBook: isBookMove(fen, line.uci),
      isSacrifice: isSacrifice(fen, line.uci, turn),
      secondBestCp: secondBestSideCp === undefined ? undefined : toWhiteCp(secondBestSideCp, turn),
    }),
  };
}

function lineFromInfo(info: UciInfo): RawLine | null {
  if (!info.pv.length) return null;
  return {
    multipv: info.multipv,
    uci: info.pv[0],
    scoreSide: scoreToCp(info),
    mate: info.mate,
    pv: info.pv,
  };
}

function buildBase(fen: string, result: UciSearchResult): FullBase {
  const lines = result.lines
    .map(lineFromInfo)
    .filter((line): line is RawLine => Boolean(line))
    .sort((a, b) => a.multipv - b.multipv);
  if (!lines.length) throw new Error("Le moteur n'a renvoyé aucune variante.");
  const bestSideCp = Math.max(...lines.map((line) => line.scoreSide));
  const best = lines.find((line) => line.scoreSide === bestSideCp) ?? lines[0];
  const deepest = result.lines.reduce(
    (bestInfo, info) => (info.depth > bestInfo.depth ? info : bestInfo),
    result.lines[0]
  );
  return {
    fen,
    turn: turnOf(fen),
    lines,
    bestSideCp,
    depth: deepest?.depth ?? 0,
    nodes: deepest?.nodes ?? 0,
    timeMs: deepest?.timeMs ?? 0,
    bestMoveUci: result.bestmove ?? best.uci,
  };
}

export class EngineManager {
  private static shared: EngineManager | null = null;

  static get(): EngineManager {
    if (!EngineManager.shared) EngineManager.shared = new EngineManager();
    return EngineManager.shared;
  }

  private full: UciEngine | null = null;
  private limited: UciEngine | null = null;
  private classifier: UciEngine | null = null;
  private initPromise: Promise<void> | null = null;
  private status: EngineStatus = {
    ready: false,
    loading: false,
    name: DEFAULT_ENGINE_NAME,
    range: null,
    error: null,
    enginePath: ENGINE_URL,
  };
  private listeners = new Set<(status: EngineStatus) => void>();
  private fullQueue: Promise<unknown> = Promise.resolve();
  private limitedQueue: Promise<unknown> = Promise.resolve();
  private classifierQueue: Promise<unknown> = Promise.resolve();
  private fullGeneration = 0;
  private limitedGeneration = 0;
  private classifierGeneration = 0;
  private baseCache = new Map<string, FullBase>();
  private evalCache = new Map<string, RawLine>();
  private adaptedCache = new Map<string, RawLine>();
  private classifierBaseCache = new Map<string, FullBase>();
  private classifierEvalCache = new Map<string, RawLine>();
  private resourceOptions = { threads: 1, hash: 64 };

  onStatus(handler: (status: EngineStatus) => void): () => void {
    this.listeners.add(handler);
    handler(this.status);
    return () => this.listeners.delete(handler);
  }

  getStatus(): EngineStatus {
    return { ...this.status };
  }

  getEloRange(): EloRange | null {
    return this.status.range;
  }

  private setStatus(partial: Partial<EngineStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const listener of this.listeners) listener(this.status);
  }

  async init(): Promise<void> {
    if (this.status.ready) return;
    if (this.initPromise) return this.initPromise;
    if (typeof Worker === "undefined") {
      const error = "Les Web Workers ne sont pas disponibles dans cet environnement.";
      this.setStatus({ error, loading: false, ready: false });
      throw new Error(error);
    }
    this.setStatus({ loading: true, error: null });
    this.initPromise = (async () => {
      const full = new UciEngine(new WorkerTransport(ENGINE_URL));
      const limited = new UciEngine(new WorkerTransport(ENGINE_URL));
      const classifier = new UciEngine(new WorkerTransport(ENGINE_URL));
      try {
        await full.start();
        const range = full.getEloRange();
        await full.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 20,
          MultiPV: 5,
          ...this.engineResourceOptions(full, 64),
        });
        await limited.start();
        await limited.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 20,
          MultiPV: 8,
          ...this.engineResourceOptions(limited, 32),
        });
        await classifier.start();
        await classifier.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 20,
          MultiPV: 5,
          ...this.engineResourceOptions(classifier, 32),
        });
        this.full = full;
        this.limited = limited;
        this.classifier = classifier;
        this.setStatus({
          ready: true,
          loading: false,
          name: full.name || DEFAULT_ENGINE_NAME,
          range,
          error: null,
        });
        // Threads/Hash changed while the workers were starting are applied now.
        void this.applyResourceOptions();
      } catch (error) {
        full.dispose();
        limited.dispose();
        classifier.dispose();
        this.full = null;
        this.limited = null;
        this.classifier = null;
        const message = error instanceof Error ? error.message : "Initialisation du moteur impossible";
        this.setStatus({
          ready: false,
          loading: false,
          error: `Stockfish n'a pas démarré : ${message}`,
        });
        throw new Error(`Stockfish n'a pas démarré : ${message}`);
      }
    })();
    try {
      await this.initPromise;
    } catch (error) {
      this.initPromise = null;
      throw error;
    }
  }

  /** Stop both searches and invalidate every queued task. */
  cancel(): void {
    this.fullGeneration += 1;
    this.limitedGeneration += 1;
    this.full?.stop();
    this.limited?.stop();
  }

  clearCache(): void {
    this.baseCache.clear();
    this.evalCache.clear();
    this.adaptedCache.clear();
    this.classifierBaseCache.clear();
    this.classifierEvalCache.clear();
  }

  /**
   * Apply the user's Threads/Hash preferences to every UCI worker. Options are
   * stored even before init and are re-applied before each search, so a change
   * made while the engine is busy is not lost.
   */
  setResourceOptions(options: { threads?: number; hash?: number }): void {
    if (typeof options.threads === "number" && Number.isFinite(options.threads)) {
      this.resourceOptions.threads = Math.max(1, Math.min(16, Math.round(options.threads)));
    }
    if (typeof options.hash === "number" && Number.isFinite(options.hash)) {
      this.resourceOptions.hash = Math.max(16, Math.min(2048, Math.round(options.hash)));
    }
    void this.applyResourceOptions();
  }

  private engineResourceOptions(
    engine: UciEngine,
    defaultHash: number
  ): Record<string, number> {
    const options: Record<string, number> = {};
    if (engine.getOption("Hash")) {
      options.Hash = this.resourceOptions.hash || defaultHash;
    }
    const threadsOption = engine.getOption("Threads");
    if (threadsOption) {
      const maxThreads = threadsOption.max ?? 1;
      options.Threads = Math.max(1, Math.min(this.resourceOptions.threads, maxThreads));
    }
    return options;
  }

  private async applyResourceOptions(): Promise<void> {
    const workers: Array<[UciEngine | null, number]> = [
      [this.full, 64],
      [this.limited, 32],
      [this.classifier, 32],
    ];
    await Promise.all(
      workers.map(async ([engine, defaultHash]) => {
        if (!engine || engine.isSearching()) return;
        try {
          await engine.setOptions(this.engineResourceOptions(engine, defaultHash));
        } catch {
          // An unsupported resource option must not stop the analysis engine.
        }
      })
    );
  }

  private enqueueFull<T>(task: () => Promise<T>): Promise<T> {
    const generation = this.fullGeneration;
    const run = this.fullQueue.then(async () => {
      if (generation !== this.fullGeneration) throw new CancelledError();
      const result = await task();
      if (generation !== this.fullGeneration) throw new CancelledError();
      return result;
    });
    this.fullQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private enqueueLimited<T>(task: () => Promise<T>): Promise<T> {
    const generation = this.limitedGeneration;
    const run = this.limitedQueue.then(async () => {
      if (generation !== this.limitedGeneration) throw new CancelledError();
      const result = await task();
      if (generation !== this.limitedGeneration) throw new CancelledError();
      return result;
    });
    this.limitedQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Classification runs on its own full-strength engine. This keeps a move
   * classification alive when the position analysis is cancelled by a new
   * position, which is exactly what happens after every played move.
   */
  private enqueueClassifier<T>(task: () => Promise<T>): Promise<T> {
    const generation = this.classifierGeneration;
    const run = this.classifierQueue.then(async () => {
      if (generation !== this.classifierGeneration) throw new CancelledError();
      const result = await task();
      if (generation !== this.classifierGeneration) throw new CancelledError();
      return result;
    });
    this.classifierQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Cancel a full-game review without touching the main analysis workers.
   * The classifier worker is shared with move classification, so a review
   * cancellation also stops a classification in flight; the next call simply
   * starts a fresh generation.
   */
  cancelReview(): void {
    this.classifierGeneration += 1;
    this.classifier?.stop();
  }

  private async analyzeClassifierBase(
    fen: string,
    multipv: number,
    depth: number,
    movetime: number
  ): Promise<FullBase> {
    await this.init();
    if (!this.classifier) throw new Error("Moteur de classification indisponible.");
    const key = `c|${this.baseKey(fen, multipv, depth, movetime)}`;
    const cached = this.classifierBaseCache.get(key);
    if (cached) return cached;
    const engine = this.classifier;
    const base = await this.enqueueClassifier(async () => {
      await engine.setOptions({
        UCI_LimitStrength: false,
        "Skill Level": 20,
        MultiPV: multipv,
        ...this.engineResourceOptions(engine, 32),
      });
      const result = await engine.analyze({ fen, multipv, depth, movetime });
      return buildBase(fen, result);
    });
    this.classifierBaseCache.set(key, base);
    if (this.classifierBaseCache.size > 80) {
      const first = this.classifierBaseCache.keys().next().value;
      if (first) this.classifierBaseCache.delete(first);
    }
    return base;
  }

  private async evaluateMoveClassifier(
    fen: string,
    uci: string,
    depth: number,
    movetime: number
  ): Promise<RawLine> {
    await this.init();
    if (!this.classifier) throw new Error("Moteur de classification indisponible.");
    const key = `${fen}|${uci}|d${depth}|t${movetime}`;
    const cached = this.classifierEvalCache.get(key);
    if (cached !== undefined) return cached;
    const engine = this.classifier;
    const line = await this.enqueueClassifier(async () => {
      await engine.setOptions({
        UCI_LimitStrength: false,
        "Skill Level": 20,
        MultiPV: 1,
        ...this.engineResourceOptions(engine, 32),
      });
      const result = await engine.analyze({
        fen,
        multipv: 1,
        depth,
        movetime,
        searchmoves: [uci],
      });
      const evaluated = result.lines.map(lineFromInfo).find((item): item is RawLine => Boolean(item));
      if (!evaluated) throw new Error("Évaluation du coup joué impossible.");
      return evaluated;
    });
    this.classifierEvalCache.set(key, line);
    if (this.classifierEvalCache.size > 120) {
      const first = this.classifierEvalCache.keys().next().value;
      if (first) this.classifierEvalCache.delete(first);
    }
    return line;
  }

  private baseKey(fen: string, multipv: number, depth: number, movetime: number): string {
    return `${fen}|mpv${multipv}|d${depth}|t${movetime}`;
  }

  private async analyzeFullBase(
    fen: string,
    multipv: number,
    depth: number,
    movetime: number,
    force: boolean,
    onProgress?: AnalyzePositionOptions["onProgress"]
  ): Promise<FullBase> {
    await this.init();
    const key = this.baseKey(fen, multipv, depth, movetime);
    const cached = !force ? this.baseCache.get(key) : undefined;
    if (cached) {
      onProgress?.(100, cached.depth, cached.nodes);
      return cached;
    }
    if (!this.full) throw new Error("Moteur pleine force indisponible.");
    const engine = this.full;
    const startedAt = now();
    const base = await this.enqueueFull(async () => {
      await engine.setOptions({
        UCI_LimitStrength: false,
        "Skill Level": 20,
        MultiPV: multipv,
        ...this.engineResourceOptions(engine, 64),
      });
      const result = await engine.analyze({
        fen,
        multipv,
        depth,
        movetime,
        onInfo: (info, all) => {
          const elapsed = now() - startedAt;
          const depthProgress = depth > 0 ? (info.depth / depth) * 100 : 0;
          const timeProgress = movetime > 0 ? (elapsed / movetime) * 100 : 0;
          const progress = Math.max(depthProgress, timeProgress);
          const nodes = all.reduce((max, line) => Math.max(max, line.nodes ?? 0), 0);
          onProgress?.(Math.min(94, progress), info.depth, nodes);
        },
      });
      return buildBase(fen, result);
    });
    this.baseCache.set(key, base);
    if (this.baseCache.size > 80) {
      const first = this.baseCache.keys().next().value;
      if (first) this.baseCache.delete(first);
    }
    onProgress?.(100, base.depth, base.nodes);
    return base;
  }

  private async evaluateMoveFull(
    fen: string,
    uci: string,
    depth: number,
    movetime: number
  ): Promise<RawLine> {
    await this.init();
    if (!this.full) throw new Error("Moteur pleine force indisponible.");
    const key = `${fen}|${uci}|d${depth}|t${movetime}`;
    const cached = this.evalCache.get(key);
    if (cached) return cached;
    const engine = this.full;
    const line = await this.enqueueFull(async () => {
      await engine.setOptions({
        UCI_LimitStrength: false,
        "Skill Level": 20,
        MultiPV: 1,
        ...this.engineResourceOptions(engine, 64),
      });
      const result = await engine.analyze({
        fen,
        multipv: 1,
        depth,
        movetime,
        searchmoves: [uci],
      });
      const evaluated = result.lines.map(lineFromInfo).find((item): item is RawLine => Boolean(item));
      if (!evaluated) throw new Error("Évaluation du coup joué impossible.");
      return evaluated;
    });
    this.evalCache.set(key, line);
    if (this.evalCache.size > 120) {
      const first = this.evalCache.keys().next().value;
      if (first) this.evalCache.delete(first);
    }
    return line;
  }

  private async adaptedSearch(
    fen: string,
    plan: EngineLevelPlan,
    depth: number,
    movetime: number,
    force = false
  ): Promise<RawLine | null> {
    if (plan.mode === "random") return null;
    await this.init();
    if (!this.limited) throw new Error("Moteur bridé indisponible.");
    const engine = this.limited;
    const key = `${fen}|${plan.mode}|${plan.uciElo ?? "x"}|${plan.requestedElo}|n${plan.nodes ?? 0}|d${depth}|t${movetime}`;
    const cached = this.adaptedCache.get(key);
    if (cached && !force) return cached;

    const candidates = await this.enqueueLimited(async () => {
      const resource = this.engineResourceOptions(engine, 32);
      if (plan.mode === "low") {
        await engine.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 0,
          MultiPV: 8,
          ...resource,
        });
        const result = await engine.analyze({
          fen,
          multipv: 8,
          depth,
          nodes: plan.nodes ?? 1000,
        });
        return result.lines
          .map(lineFromInfo)
          .filter((line): line is RawLine => Boolean(line))
          .sort((a, b) => b.scoreSide - a.scoreSide);
      }
      if (plan.mode === "uci") {
        await engine.setOptions({
          UCI_LimitStrength: true,
          UCI_Elo: plan.uciElo ?? plan.requestedElo,
          "Skill Level": 20,
          MultiPV: 8,
          ...resource,
        });
      } else {
        await engine.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 20,
          MultiPV: 8,
          ...resource,
        });
      }
      const result = await engine.analyze({
        fen,
        multipv: 8,
        depth,
        movetime,
      });
      return result.lines
        .map(lineFromInfo)
        .filter((line): line is RawLine => Boolean(line))
        .sort((a, b) => b.scoreSide - a.scoreSide);
    });

    if (!candidates.length) return null;
    const normalized = Math.max(0, Math.min(1, (plan.requestedElo - 600) / 3000));
    const temperature =
      plan.mode === "low" ? temperatureForElo(plan.requestedElo) : 22 + 45 * (1 - normalized);
    const chosen = pickWeightedMove(
      candidates.map((candidate) => ({
        uci: candidate.uci,
        scoreCp: candidate.scoreSide,
        multipv: candidate.multipv,
      })),
      temperature
    );
    const line = candidates.find((candidate) => candidate.uci === chosen?.uci) ?? candidates[0];
    this.adaptedCache.set(key, line);
    if (this.adaptedCache.size > 80) {
      const first = this.adaptedCache.keys().next().value;
      if (first) this.adaptedCache.delete(first);
    }
    return line;
  }

  private explanation(
    best: MoveHint,
    adapted: MoveHint,
    plan: EngineLevelPlan,
    elo: number,
    range: EloRange | null
  ): string {
    const loss = Math.max(0, adapted.lossCp ?? 0);
    const pawns = (loss / 100).toFixed(2).replace(".", ",");
    const rangeText = range ? `plage UCI_Elo ${range.min}–${range.max}` : "plage UCI_Elo indisponible";
    if (plan.mode === "random") {
      return adapted.uci === best.uci
        ? `À ${elo} Elo, le coup est tiré au hasard parmi les coups légaux : le tirage a désigné ${adapted.san}, qui se trouve être aussi le meilleur coup. Aucun moteur bridé n'intervient.`
        : `À ${elo} Elo, ${adapted.san} est tiré au hasard parmi les coups légaux, sans recherche UCI ni moteur bridé. ${best.san} reste le meilleur coup selon Stockfish pleine force.`;
    }
    if (adapted.uci === best.uci) {
      return `À ${elo} Elo, le moteur bridé choisit aussi ${best.san}, qui reste le meilleur coup. ${plan.message}.`;
    }
    const cost =
      loss > 0
        ? `Il concède environ ${pawns} pion${loss >= 200 ? "s" : ""} d'évaluation face à ${best.san}.`
        : `Il reste très proche de ${best.san}.`;
    return `À ${elo} Elo, ${adapted.san} est proposé par le moteur bridé (${rangeText}) plutôt que ${best.san}. ${cost} ${plan.message}.`;
  }

  private buildAnalysis(
    fen: string,
    base: FullBase,
    adaptedLine: RawLine | null,
    adaptedUci: string | null,
    adaptedFromLimited: boolean,
    plan: EngineLevelPlan,
    userElo: number,
    range: EloRange | null,
    multipv: number,
    bestDepth: number,
    adaptedDepth: number,
    playedClassification?: Classification | null
  ): Analysis {
    const turn = base.turn;
    const bestLine = base.lines.find((line) => line.scoreSide === base.bestSideCp) ?? base.lines[0];
    const secondBestSideCp = base.lines
      .filter((line) => line.uci !== bestLine.uci)
      .reduce<number | undefined>(
        (max, line) => (max === undefined ? line.scoreSide : Math.max(max, line.scoreSide)),
        undefined
      );
    const allHints = base.lines.map((line, index) =>
      moveHint(fen, line, index + 1, base.bestSideCp, turn, userElo, secondBestSideCp)
    );
    const top = allHints.slice(0, Math.max(5, Math.min(multipv, base.lines.length)));
    const best = allHints.find((hint) => hint.uci === bestLine.uci) ?? top[0];
    let adapted = best;
    if (adaptedUci) {
      const existing = allHints.find((hint) => hint.uci === adaptedUci);
      if (existing) {
        adapted = existing;
      } else if (adaptedLine) {
        adapted = moveHint(
          fen,
          adaptedLine,
          allHints.length + 1,
          base.bestSideCp,
          turn,
          userElo,
          secondBestSideCp
        );
      }
    }
    const alternatives = allHints.filter((hint) => hint.uci !== best.uci && hint.uci !== adapted.uci);
    const engineLabel =
      plan.mode === "max"
        ? `${this.status.name} · force maximale`
        : plan.mode === "uci"
        ? `${this.status.name} · UCI_Elo ${plan.uciElo}`
        : plan.mode === "low"
        ? `${this.status.name} · bas niveau (Skill 0)`
        : `${this.status.name} · coup aléatoire`;
    return {
      fen,
      turn,
      best,
      adapted,
      top,
      alternatives,
      evalCp: best.evalCp,
      depth: base.depth,
      bestDepth,
      adaptedDepth,
      nodes: formatNodes(base.nodes),
      nodesValue: base.nodes,
      timeMs: base.timeMs,
      explanation: this.explanation(best, adapted, plan, plan.requestedElo, range),
      userElo,
      engineLabel,
      calibrated: plan.requestedElo !== userElo,
      multipv,
      plan,
      uciRange: range,
      engineName: this.status.name,
      adaptedFromLimited,
      playedClassification: playedClassification ?? null,
      updatedAt: Date.now(),
    };
  }

  async analyzePosition(options: AnalyzePositionOptions): Promise<Analysis> {
    await this.init();
    const {
      fen,
      userElo,
      adaptedElo,
      bestDepth,
      adaptedDepth,
      movetime,
      multipv,
      force = false,
      playedClassification,
      onProgress,
    } = options;
    const safeFen = requireValidFen(fen);
    const plan = planEngineLevel(adaptedElo, this.status.range);
    const effectiveMulti = Math.max(5, Math.min(10, Math.round(multipv)));

    const fullPromise = this.analyzeFullBase(safeFen, effectiveMulti, bestDepth, movetime, force, onProgress);
    const limitedPromise: Promise<RawLine | null> =
      plan.mode === "random"
        ? Promise.resolve(null)
        : this.adaptedSearch(safeFen, plan, adaptedDepth, Math.max(300, Math.min(movetime, 1200)), force).catch((error) => {
            if (error instanceof CancelledError) throw error;
            console.warn("[ChessCoach] moteur bridé indisponible:", error);
            return null;
          });

    const [base, limitedLine] = await Promise.all([fullPromise, limitedPromise]);
    let adaptedUci: string | null = limitedLine?.uci ?? null;
    let adaptedFromLimited = Boolean(limitedLine) && plan.mode !== "random";
    if (plan.mode === "random") {
      adaptedUci = randomLegalMove(safeFen);
      adaptedFromLimited = false;
    }
    if (!adaptedUci) {
      adaptedUci = base.bestMoveUci;
      adaptedFromLimited = false;
    }

    let adaptedLine = limitedLine;
    const inBase = base.lines.some((line) => line.uci === adaptedUci);
    if (!inBase && adaptedUci) {
      // The limited engine often proposes a move outside the full MultiPV
      // window. The requirement is explicit: classification uses the full
      // engine, so evaluate that exact move with `searchmoves`. Keep the
      // original mate score too: a centipawn conversion cannot prove a mate.
      const hasForcedMate = base.lines.some((line) => line.mate !== undefined && line.mate > 0);
      adaptedLine = await this.evaluateMoveFull(
        safeFen,
        adaptedUci,
        hasForcedMate ? Math.max(8, base.depth) : Math.max(6, adaptedDepth),
        hasForcedMate ? Math.max(500, movetime) : Math.max(250, Math.min(movetime, 900))
      );
    }
    const analysis = this.buildAnalysis(
      safeFen,
      base,
      adaptedLine,
      adaptedUci,
      adaptedFromLimited,
      plan,
      userElo,
      this.status.range,
      effectiveMulti,
      bestDepth,
      adaptedDepth,
      playedClassification
    );
    return analysis;
  }

  /**
   * Classify the move that led to a position. The evaluation before the move
   * comes from a full-strength MultiPV analysis; if the played move is not in
   * the top lines it is evaluated exactly with `searchmoves`.
   */
  async classifyPlayedMove(
    parentFen: string,
    uci: string,
    userElo: number,
    depth: number,
    movetime: number,
    options: { opponentError?: boolean } = {}
  ): Promise<PlayedMoveAnalysis> {
    await this.init();
    const safeParent = requireValidFen(parentFen);
    const base = await this.analyzeClassifierBase(safeParent, 5, depth, movetime);
    const turn = base.turn;
    let playedLine = base.lines.find((line) => line.uci === uci);
    if (!playedLine) {
      const evaluated = await this.evaluateMoveClassifier(
        safeParent,
        uci,
        Math.max(8, Math.round(depth * 0.7)),
        Math.max(250, Math.min(movetime, 900))
      );
      playedLine = { ...evaluated, multipv: 99 };
    }
    const playedSide = playedLine.scoreSide;
    const best = base.lines.find((line) => line.scoreSide === base.bestSideCp) ?? base.lines[0];
    const secondBestSideCp = base.lines
      .filter((line) => line.uci !== best.uci)
      .reduce<number | undefined>(
        (max, line) => (max === undefined ? line.scoreSide : Math.max(max, line.scoreSide)),
        undefined
      );
    const bestHint = moveHint(safeParent, best, 1, base.bestSideCp, turn, userElo, secondBestSideCp);
    const playedHint = moveHint(
      safeParent,
      playedLine ?? best,
      2,
      base.bestSideCp,
      turn,
      userElo,
      secondBestSideCp
    );
    const isBest = uci === best.uci;
    const missedMate =
      best.mate !== undefined &&
      best.mate > 0 &&
      !(playedLine?.mate !== undefined && playedLine.mate > 0);
    const sacrifice = isSacrifice(safeParent, uci, turn);
    const beforeCp = toWhiteCp(base.bestSideCp, turn);
    const afterCp = toWhiteCp(playedSide, turn);
    const classification = classifyMove({
      beforeCp,
      afterCp,
      mover: turn,
      elo: userElo,
      isBest,
      isSacrifice: sacrifice,
      missedMate,
      isBook: isBookMove(safeParent, uci),
      secondBestCp: secondBestSideCp === undefined ? undefined : toWhiteCp(secondBestSideCp, turn),
      opponentError: options.opponentError ?? false,
    });
    return {
      classification,
      played: { ...playedHint, classification },
      best: bestHint,
      lossCp: Math.max(0, Math.round(base.bestSideCp - playedSide)),
    };
  }

  /**
   * Analyse one position for the full-game review. It uses the dedicated
   * classifier worker and MultiPV so the caller can classify the played move
   * and show the best alternative without running the limited engine.
   */
  async reviewPosition(options: ReviewPositionOptions): Promise<ReviewPosition> {
    await this.init();
    const safeFen = requireValidFen(options.fen);
    const multipv = Math.max(2, Math.min(5, Math.round(options.multipv)));
    const depth = Math.max(6, Math.round(options.depth));
    const movetime = Math.max(100, Math.round(options.movetime));
    const base = await this.analyzeClassifierBase(safeFen, multipv, depth, movetime);
    const bestLine = base.lines.find((line) => line.scoreSide === base.bestSideCp) ?? base.lines[0];
    const secondBestSideCp = base.lines
      .filter((line) => line.uci !== bestLine.uci)
      .reduce<number | undefined>(
        (max, line) => (max === undefined ? line.scoreSide : Math.max(max, line.scoreSide)),
        undefined
      );
    const top = base.lines.map((line, index) =>
      moveHint(
        safeFen,
        line,
        index + 1,
        base.bestSideCp,
        base.turn,
        options.elo,
        secondBestSideCp
      )
    );
    const bestHint = top.find((hint) => hint.uci === bestLine.uci) ?? top[0];
    return {
      fen: safeFen,
      turn: base.turn,
      evalCp: bestHint?.evalCp ?? 0,
      mate: bestLine.mate,
      best: bestHint,
      top,
      depth: base.depth,
      nodes: base.nodes,
      timeMs: base.timeMs,
    };
  }

  /**
   * Candidate moves for the training bots. The limited engine provides real
   * MultiPV evaluations; below its UCI_Elo range the legal moves are returned
   * with neutral scores so the caller can still choose a plausible move.
   */
  async botCandidates(options: BotCandidatesOptions): Promise<BotCandidateSet> {
    await this.init();
    const safeFen = requireValidFen(options.fen);
    const elo = clampElo(options.elo);
    const plan = planEngineLevel(elo, this.getEloRange());
    const depth = Math.max(6, Math.round(options.depth ?? 12));
    const movetime = Math.max(100, Math.round(options.movetime ?? 800));
    const turn: Color = turnOf(safeFen);

    if (plan.mode === "random") {
      return {
        fen: safeFen,
        turn,
        plan,
        candidates: botCandidatesFromLegalMoves(safeFen),
        depth: 0,
        nodes: 0,
        timeMs: 0,
      };
    }

    if (!this.limited) throw new Error("Moteur bridé indisponible.");
    const engine = this.limited;
    const result = await this.enqueueLimited(async () => {
      const resource = this.engineResourceOptions(engine, 32);
      if (plan.mode === "low") {
        await engine.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 0,
          MultiPV: 8,
          ...resource,
        });
        return engine.analyze({
          fen: safeFen,
          multipv: 8,
          depth,
          nodes: plan.nodes ?? 1000,
        });
      }
      if (plan.mode === "uci") {
        await engine.setOptions({
          UCI_LimitStrength: true,
          UCI_Elo: plan.uciElo ?? plan.requestedElo,
          "Skill Level": 20,
          MultiPV: 8,
          ...resource,
        });
      } else {
        await engine.setOptions({
          UCI_LimitStrength: false,
          "Skill Level": 20,
          MultiPV: 8,
          ...resource,
        });
      }
      return engine.analyze({
        fen: safeFen,
        multipv: 8,
        depth,
        movetime,
      });
    });

    const candidates = result.lines
      .map((line) => {
        if (!line.pv.length) return null;
        return botCandidateFromUci(
          safeFen,
          line.pv[0],
          scoreToCp(line),
          line.multipv
        );
      })
      .filter((candidate): candidate is BotCandidate => Boolean(candidate))
      .sort((a, b) => b.scoreCp - a.scoreCp);

    const deepest = result.lines.reduce(
      (best, info) => (info.depth > best.depth ? info : best),
      result.lines[0]
    );

    return {
      fen: safeFen,
      turn,
      plan,
      candidates,
      depth: deepest?.depth ?? depth,
      nodes: deepest?.nodes ?? 0,
      timeMs: deepest?.timeMs ?? 0,
    };
  }

  /** Run a real, short search to prove the engine is alive and configured. */
  async testEngine(depth = 10): Promise<EngineSelfTest> {
    await this.init();
    if (!this.full) throw new Error("Moteur pleine force indisponible.");
    const engine = this.full;
    const result = await this.enqueueFull(async () => {
      await engine.setOptions({
        UCI_LimitStrength: false,
        "Skill Level": 20,
        MultiPV: 1,
        ...this.engineResourceOptions(engine, 64),
      });
      return engine.analyze({
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        multipv: 1,
        depth,
      });
    });
    const info = result.lines[0];
    return {
      name: this.status.name,
      bestmove: result.bestmove ?? "(none)",
      depth: info?.depth ?? 0,
      nodes: info?.nodes ?? 0,
      timeMs: info?.timeMs ?? 0,
      lines: result.lines.length,
      range: this.status.range,
    };
  }

  dispose(): void {
    this.cancel();
    this.full?.dispose();
    this.limited?.dispose();
    this.classifier?.dispose();
    this.full = null;
    this.limited = null;
    this.classifier = null;
    this.initPromise = null;
    this.setStatus({ ready: false, loading: false, range: null });
  }
}
