/**
 * Minimal, strict UCI client used by ChessCoach.
 *
 * The production transport is a Web Worker running the embedded Stockfish
 * WASM build. Tests can inject any transport that speaks UCI lines, which
 * makes the parser and the search lifecycle testable without a browser.
 */

export interface UciOption {
  name: string;
  type: string;
  defaultValue?: string;
  min?: number;
  max?: number;
}

export interface UciInfo {
  depth: number;
  seldepth?: number;
  multipv: number;
  /** Score in centipawns from the side to move. */
  scoreCp?: number;
  /** Mate distance from the side to move (positive = mating). */
  mate?: number;
  nodes?: number;
  nps?: number;
  timeMs?: number;
  hashfull?: number;
  pv: string[];
  currMove?: string;
}

export interface UciSearchResult {
  bestmove: string | null;
  ponder?: string;
  /** Latest info line for each MultiPV index, ordered by multipv. */
  lines: UciInfo[];
  /** Every info line observed, useful for progress and diagnostics. */
  history: UciInfo[];
  /** True when the search was interrupted by stop(). */
  stopped: boolean;
}

export interface UciTransport {
  send(command: string): void;
  onLine(handler: (line: string) => void): () => void;
  terminate(): void;
}

export interface AnalyzeOptions {
  fen: string;
  /** MultiPV count. Defaults to 1. */
  multipv?: number;
  depth?: number;
  /** Search time in milliseconds. */
  movetime?: number;
  /** Node limit, used by the low-level Elo mode. */
  nodes?: number;
  /** Restrict the search to these UCI moves (searchmoves). */
  searchmoves?: string[];
  /** Override the watchdog timeout (tests and diagnostics). */
  timeoutMs?: number;
  onInfo?: (info: UciInfo, all: UciInfo[]) => void;
  onBestmove?: (result: UciSearchResult) => void;
}

const STARTUP_TIMEOUT_MS = 30_000;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function parseInfoLine(line: string): UciInfo | null {
  if (!line.startsWith("info ") || line.startsWith("info string")) return null;
  const depthMatch = line.match(/\bdepth (\d+)/);
  if (!depthMatch) return null;
  const info: UciInfo = {
    depth: Number(depthMatch[1]),
    multipv: Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1),
    pv: [],
  };
  const seldepth = line.match(/\bseldepth (\d+)/);
  if (seldepth) info.seldepth = Number(seldepth[1]);
  const cp = line.match(/\bscore cp (-?\d+)/);
  if (cp) info.scoreCp = Number(cp[1]);
  const mate = line.match(/\bscore mate (-?\d+)/);
  if (mate) info.mate = Number(mate[1]);
  const nodes = line.match(/\bnodes (\d+)/);
  if (nodes) info.nodes = Number(nodes[1]);
  const nps = line.match(/\bnps (\d+)/);
  if (nps) info.nps = Number(nps[1]);
  const time = line.match(/\btime (\d+)/);
  if (time) info.timeMs = Number(time[1]);
  const hashfull = line.match(/\bhashfull (\d+)/);
  if (hashfull) info.hashfull = Number(hashfull[1]);
  const curr = line.match(/\bcurrmove ([a-h][1-8][a-h][1-8][qrbn]?)/);
  if (curr) info.currMove = curr[1];
  const pvIndex = line.indexOf(" pv ");
  if (pvIndex >= 0) {
    info.pv = line
      .slice(pvIndex + 4)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  return info;
}

export function parseUciOption(line: string): UciOption | null {
  const match = line.match(/^option name (.+?) type (\w+)(?: default (.*?))?(?: min (-?\d+))?(?: max (-?\d+))?$/);
  if (!match) return null;
  const option: UciOption = { name: match[1], type: match[2] };
  if (match[3] !== undefined) option.defaultValue = match[3];
  if (match[4] !== undefined) option.min = Number(match[4]);
  if (match[5] !== undefined) option.max = Number(match[5]);
  return option;
}

/** Convert a UCI score to centipawns, keeping mate scores far outside normal evals. */
export function scoreToCp(info: UciInfo): number {
  if (info.mate !== undefined) {
    const distance = Math.min(1000, Math.abs(info.mate));
    return info.mate >= 0 ? 100_000 - distance : -100_000 + distance;
  }
  return info.scoreCp ?? 0;
}

/** Format a UCI info line compactly for logs. */
export function formatInfo(info: UciInfo): string {
  const score = info.mate !== undefined ? `#${info.mate}` : `${info.scoreCp ?? 0}cp`;
  return `d${info.depth} mpv${info.multipv} ${score} ${info.pv.slice(0, 5).join(" ")}`;
}

/**
 * A browser Web Worker transport. The worker must post UCI lines as strings.
 */
export class WorkerTransport implements UciTransport {
  private worker: Worker;
  private handlers = new Set<(line: string) => void>();
  private terminated = false;

  constructor(workerUrl: string) {
    this.worker = new Worker(workerUrl);
    this.worker.onmessage = (event: MessageEvent) => {
      if (typeof event.data !== "string") return;
      for (const handler of this.handlers) handler(event.data);
    };
    this.worker.onerror = (event) => {
      const message = event.message || "Erreur du worker Stockfish";
      for (const handler of this.handlers) handler(`info string worker error: ${message}`);
    };
  }

  send(command: string): void {
    if (this.terminated) return;
    this.worker.postMessage(command);
  }

  onLine(handler: (line: string) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.handlers.clear();
    this.worker.terminate();
  }
}

/**
 * UCI engine wrapper. It serializes searches: a new analyze() stops the
 * previous search and waits for its bestmove before sending the next `go`.
 */
export class UciEngine {
  private transport: UciTransport;
  private lines: string[] = [];
  private listeners = new Set<(line: string) => void>();
  private waiters = new Set<{ predicate: (line: string) => boolean; resolve: (line: string) => void }>();
  private disposed = false;
  private readyPromise: Promise<void> | null = null;
  private currentSearch: Promise<UciSearchResult> | null = null;
  /** Resolves once a timed-out search has answered its pending `stop`. */
  private draining: Promise<void> | null = null;
  private resolveDraining: (() => void) | null = null;
  private drainTimeout: ReturnType<typeof setTimeout> | null = null;
  private stopRequested = false;
  private startedAt = 0;

  name = "Stockfish";
  author = "";
  options = new Map<string, UciOption>();
  initialized = false;

  constructor(transport: UciTransport) {
    this.transport = transport;
    this.transport.onLine((line) => this.handleLine(line));
  }

  private handleLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;
    this.lines.push(line);
    if (this.lines.length > 2000) this.lines.splice(0, 1000);
    for (const listener of this.listeners) listener(line);
    for (const waiter of [...this.waiters]) {
      if (waiter.predicate(line)) {
        this.waiters.delete(waiter);
        waiter.resolve(line);
      }
    }
  }

  onLine(handler: (line: string) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  private waitFor(predicate: (line: string) => boolean, timeoutMs = STARTUP_TIMEOUT_MS, label = "UCI"): Promise<string> {
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve: (line: string) => {
          clearTimeout(timer);
          resolve(line);
        },
      };
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(new Error(`${label} timeout (${timeoutMs} ms)`));
      }, timeoutMs);
      this.waiters.add(waiter);
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = (async () => {
      const uciOk = this.waitFor((line) => line === "uciok", STARTUP_TIMEOUT_MS, "uciok");
      this.transport.send("uci");
      await uciOk;
      await this.isReady();
      this.initialized = true;
    })();
    try {
      await this.readyPromise;
    } catch (error) {
      this.readyPromise = null;
      throw error;
    }
  }

  private async isReady(timeoutMs = STARTUP_TIMEOUT_MS): Promise<void> {
    const ready = this.waitFor((line) => line === "readyok", timeoutMs, "readyok");
    this.transport.send("isready");
    await ready;
  }

  private async collectHandshake(): Promise<void> {
    // init() waits for uciok before we parse the option lines. They are in
    // this.lines by then.
    for (const line of this.lines) {
      if (line.startsWith("id name ")) this.name = line.slice(8);
      else if (line.startsWith("id author ")) this.author = line.slice(10);
      else if (line.startsWith("option name ")) {
        const option = parseUciOption(line);
        if (option) this.options.set(option.name, option);
      }
    }
  }

  async start(): Promise<void> {
    await this.init();
    await this.collectHandshake();
  }

  getOption(name: string): UciOption | undefined {
    return this.options.get(name);
  }

  getEloRange(): { min: number; max: number } | null {
    const option = this.options.get("UCI_Elo");
    if (!option || option.min === undefined || option.max === undefined) return null;
    return { min: option.min, max: option.max };
  }

  async setOption(name: string, value: string | number | boolean): Promise<void> {
    await this.init();
    const serialized = typeof value === "boolean" ? (value ? "true" : "false") : String(value);
    this.transport.send(`setoption name ${name} value ${serialized}`);
  }

  async setOptions(options: Record<string, string | number | boolean>): Promise<void> {
    for (const [name, value] of Object.entries(options)) {
      await this.setOption(name, value);
    }
  }

  async newGame(): Promise<void> {
    await this.init();
    this.transport.send("ucinewgame");
    await this.isReady();
  }

  /** Ask the engine to stop the current search. The promise resolves on bestmove. */
  stop(): void {
    if (!this.currentSearch || this.stopRequested) return;
    this.stopRequested = true;
    this.transport.send("stop");
  }

  async cancel(): Promise<void> {
    if (this.currentSearch) {
      this.stop();
      try {
        await this.currentSearch;
      } catch {
        // A cancelled search is not an application error.
      }
    }
    if (this.draining) await this.draining;
  }

  /** Drop the drain state once the timed-out search has really stopped. */
  private finishDrain(): void {
    if (this.drainTimeout) {
      clearTimeout(this.drainTimeout);
      this.drainTimeout = null;
    }
    this.currentSearch = null;
    this.stopRequested = false;
    const resolve = this.resolveDraining;
    this.resolveDraining = null;
    this.draining = null;
    resolve?.();
  }

  isSearching(): boolean {
    return this.currentSearch !== null;
  }

  /**
   * Start a search. If another search is running it is stopped and awaited
   * first, so callers never interleave `position`/`go` commands.
   */
  async analyze(options: AnalyzeOptions): Promise<UciSearchResult> {
    await this.start();
    // A previous search that timed out is still draining its `bestmove`; sending
    // `go` before that line arrived would make the new search consume the old
    // result. Wait for the engine to become idle first.
    if (this.draining) await this.draining;
    if (this.currentSearch) {
      this.stop();
      try {
        await this.currentSearch;
      } catch {
        // Ignore a failed previous search; the new one is authoritative.
      }
    }

    const multipv = Math.max(1, Math.min(64, Math.round(options.multipv ?? 1)));
    await this.setOption("MultiPV", multipv);
    this.transport.send(`position fen ${options.fen}`);

    const parts = ["go"];
    // Stockfish accepts several limits at once and stops at the first one
    // reached. The low-level mode combines its node budget with the adapted
    // depth target instead of ignoring one of them.
    if (options.depth !== undefined) parts.push("depth", String(Math.max(1, Math.round(options.depth))));
    if (options.movetime !== undefined) parts.push("movetime", String(Math.max(1, Math.round(options.movetime))));
    if (options.nodes !== undefined) parts.push("nodes", String(Math.max(1, Math.round(options.nodes))));
    // Stockfish's UCI parser consumes every token after `searchmoves` as a
    // move, so this option must always be last. Putting it first silently
    // swallows the depth/movetime and the search never stops.
    if (options.searchmoves?.length) {
      parts.push("searchmoves", ...options.searchmoves);
    }
    const goCommand = parts.join(" ");

    this.stopRequested = false;
    this.startedAt = now();
    const history: UciInfo[] = [];
    const latest = new Map<number, UciInfo>();

    let resolveSearch: (result: UciSearchResult) => void = () => undefined;
    let rejectSearch: (error: Error) => void = () => undefined;
    const search = new Promise<UciSearchResult>((resolve, reject) => {
      resolveSearch = resolve;
      rejectSearch = reject;
    });
    // Publish the search before sending `go`: a very fast engine (or a test
    // transport) can answer before this method returns.
    this.currentSearch = search;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: () => void = () => undefined;
    let settled = false;
    let timedOut = false;

    const finish = (result: UciSearchResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      unsubscribe();
      this.currentSearch = null;
      this.stopRequested = false;
      options.onBestmove?.(result);
      resolveSearch(result);
    };

    const timeoutMs =
      options.timeoutMs !== undefined
        ? Math.max(1, Math.round(options.timeoutMs))
        : options.nodes !== undefined
          ? 120_000
          : Math.max(30_000, (options.movetime ?? 0) * 4 + (options.depth ?? 0) * 2_000);
    timer = setTimeout(() => {
      if (settled || this.currentSearch !== search) return;
      timedOut = true;
      if (timer) clearTimeout(timer);
      // Ask the engine to stop but keep listening: its late `bestmove` must be
      // consumed before the next search is allowed to send `go`.
      this.stop();
      this.draining = new Promise<void>((resolve) => {
        this.resolveDraining = resolve;
      });
      this.drainTimeout = setTimeout(() => {
        this.drainTimeout = null;
        unsubscribe();
        this.finishDrain();
      }, 5_000);
      rejectSearch(new Error(`Recherche UCI interrompue après ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);

    unsubscribe = this.onLine((line) => {
      if (line.startsWith("info ")) {
        const info = parseInfoLine(line);
        if (!info) return;
        history.push(info);
        const previous = latest.get(info.multipv);
        if (!previous || info.depth >= previous.depth || (info.pv.length && !previous.pv.length)) {
          latest.set(info.multipv, info);
        }
        options.onInfo?.(info, [...latest.values()].sort((a, b) => a.multipv - b.multipv));
        return;
      }
      if (line.startsWith("bestmove ")) {
        if (timedOut) {
          // Drain the timed-out search: reject already happened, just release
          // the engine for the next `go`.
          settled = true;
          unsubscribe();
          this.finishDrain();
          return;
        }
        const tokens = line.split(/\s+/);
        const bestmove = tokens[1] && tokens[1] !== "(none)" ? tokens[1] : null;
        const ponder = tokens[3] && tokens[3] !== "(none)" ? tokens[3] : undefined;
        finish({
          bestmove,
          ponder,
          lines: [...latest.values()].sort((a, b) => a.multipv - b.multipv),
          history,
          stopped: this.stopRequested,
        });
      }
    });

    this.transport.send(goCommand);
    return search;
  }

  /** Send quit and terminate the worker. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.finishDrain();
    try {
      this.transport.send("quit");
    } catch {
      // ignore
    }
    this.transport.terminate();
  }

  /** Last raw lines, useful for diagnostics. */
  getLog(): string[] {
    return [...this.lines];
  }

  getElapsedMs(): number {
    return this.startedAt ? Math.round(now() - this.startedAt) : 0;
  }
}
