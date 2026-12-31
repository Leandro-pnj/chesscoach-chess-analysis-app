import type { Color } from "../chess";
import {
  hasNativeBridge,
  isIOSNative,
  onDirectFrame,
  onDirectNativeState,
  sendDirectStart,
  sendDirectStop,
  type NativeDirectState,
} from "../platform";
import { imageFromUrl, imageFromVideo } from "../vision/browser";
import { recognizePositionAdvanced, warmUpVisionModel } from "../vision/fenshot";
import type { BoardRect, RecognitionResult, RgbaImage } from "../vision/types";
import type { DirectPhase } from "./types";

export interface DirectFrame {
  result: RecognitionResult;
  boardFen: string | null;
  changed: boolean;
  timestamp: number;
}

export interface DirectCaptureState {
  active: boolean;
  phase: DirectPhase;
  fps: number;
  frames: number;
}

export interface DirectCaptureOptions {
  orientation?: Color;
  /** Try both orientations and keep the most plausible mapping. */
  autoOrientation?: boolean;
  /** Side to move for the first recognized frame. */
  turn?: Color;
  /** Current analyser position, used to disambiguate the orientation. */
  referenceFen?: string;
  intervalMs?: number;
  onFrame: (frame: DirectFrame) => void;
  onError: (message: string) => void;
  onState: (state: DirectCaptureState) => void;
  onEnded: (reason: "stopped" | "failed", error?: string) => void;
  /** Optional raw broadcast/PiP state forwarded from the iOS shell. */
  onNativeState?: (state: NativeDirectState) => void;
}

const DEFAULT_INTERVAL = 500;

/** Translate browser permission / capture failures into honest French copy. */
function describeCaptureError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
        return "Permission de partage d'écran refusée.";
      case "NotFoundError":
        return "Aucune source d'écran n'est disponible.";
      case "NotReadableError":
        return "L'écran choisi n'a pas pu être lu.";
      case "AbortError":
        return "Le partage d'écran a été interrompu.";
      case "OverconstrainedError":
        return "Le format du flux d'écran n'est pas compatible.";
      case "InvalidStateError":
        return "Le partage d'écran doit être démarré depuis le bouton Démarrer.";
      case "NotSupportedError":
      case "TypeError":
        return "La capture d'écran n'est pas disponible dans ce navigateur.";
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return "Capture d'écran impossible.";
}

/**
 * Continuous "Direct" capture: a screen recording of another tab/window/app.
 *
 * - Web: `getDisplayMedia`, sampled at 2 Hz and recognized locally.
 * - iPhone: the ReplayKit broadcast extension posts JPEG frames to the app's
 *   loopback HTTP server (127.0.0.1:41783); the native shell forwards them
 *   here. Nothing ever leaves the device, and no App Group is required. The
 *   rest of the pipeline is the same recognizer used by Live
 *   (`recognizePositionAdvanced`, 2 Hz).
 */
export class DirectCapture {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: number | null = null;
  private board: BoardRect | null = null;
  private lastFen: string | null = null;
  private frames = 0;
  private startedAt = 0;
  private orientation: Color;
  private autoOrientation: boolean;
  private turn: Color;
  private referenceFen: string | null;
  private options: DirectCaptureOptions;
  private busy = false;
  private active = false;
  private native = false;
  private unsubscribeFrame: (() => void) | null = null;
  private unsubscribeState: (() => void) | null = null;
  private lastNativeFrameAt = 0;
  /** Incremented on stop/restart so an old async frame cannot leak into a new session. */
  private session = 0;
  /** Bumped when the recognition mapping changes, to drop in-flight frames. */
  private visionVersion = 0;

  constructor(options: DirectCaptureOptions) {
    this.options = options;
    this.orientation = options.orientation ?? "w";
    this.autoOrientation = options.autoOrientation ?? false;
    this.turn = options.turn ?? "w";
    this.referenceFen = options.referenceFen ?? null;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** The native broadcast path is used only inside the iPhone shell. */
  get usesNativeBridge(): boolean {
    return this.native;
  }

  setOrientation(orientation: Color): void {
    this.orientation = orientation;
    this.board = null;
    this.lastFen = null;
    this.visionVersion += 1;
  }

  setAutoOrientation(enabled: boolean): void {
    if (this.autoOrientation === enabled) return;
    this.autoOrientation = enabled;
    this.lastFen = null;
    this.visionVersion += 1;
  }

  setTurn(turn: Color): void {
    this.turn = turn;
    this.visionVersion += 1;
  }

  setReferenceFen(fen: string): void {
    this.referenceFen = fen;
    this.visionVersion += 1;
  }

  async start(): Promise<void> {
    if (this.active) return;
    this.active = true;
    const session = ++this.session;
    this.visionVersion += 1;
    this.frames = 0;
    this.startedAt = performance.now();
    this.lastNativeFrameAt = 0;
    this.board = null;
    this.lastFen = null;
    this.busy = false;
    warmUpVisionModel();
    this.options.onState({ active: true, phase: "preparing", fps: 0, frames: 0 });

    this.native = isIOSNative() && hasNativeBridge();
    if (this.native) {
      this.unsubscribeFrame = onDirectFrame((base64) => {
        void this.onNativeFrame(base64, session);
      });
      this.unsubscribeState = onDirectNativeState((state) => this.onNativeState(state));
      sendDirectStart();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      this.cleanup();
      throw new Error("La capture d'écran n'est pas disponible dans ce navigateur.");
    }

    let stream: MediaStream;
    try {
      // Call getDisplayMedia synchronously before any await: the click
      // handler still has the transient user activation it requires.
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false,
      });
    } catch (error) {
      if (session === this.session) this.cleanup();
      throw new Error(describeCaptureError(error));
    }
    if (!this.active || session !== this.session) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    this.stream = stream;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    this.video = video;
    try {
      await video.play();
    } catch (error) {
      if (session === this.session) this.cleanup();
      throw new Error(describeCaptureError(error));
    }
    if (!this.active || session !== this.session) {
      this.cleanup();
      return;
    }

    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      // Ignore a late "ended" event from a previous capture session.
      if (session === this.session) this.finish("stopped");
    });
    const interval = this.options.intervalMs ?? DEFAULT_INTERVAL;
    this.timer = window.setInterval(() => void this.tick(session), interval);
    this.options.onState({ active: true, phase: "searching", fps: 0, frames: 0 });
    void this.tick(session);
  }

  /** Stop requested by the UI. Does not notify `onEnded`. */
  stop(): void {
    const wasActive = this.active;
    const wasNative = this.native;
    const frames = this.frames;
    this.cleanup();
    if (wasNative) sendDirectStop();
    if (wasActive) {
      this.options.onState({ active: false, phase: "idle", fps: 0, frames });
    }
  }

  private finish(reason: "stopped" | "failed", error?: string): void {
    if (!this.active) return;
    const wasNative = this.native;
    const frames = this.frames;
    this.cleanup();
    if (wasNative) sendDirectStop();
    this.options.onState({ active: false, phase: "idle", fps: 0, frames });
    this.options.onEnded(reason, error);
  }

  private cleanup(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.busy = false;
    this.session += 1;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.unsubscribeFrame?.();
    this.unsubscribeFrame = null;
    this.unsubscribeState?.();
    this.unsubscribeState = null;
    this.active = false;
    this.native = false;
  }

  private async tick(session: number): Promise<void> {
    if (!this.active || session !== this.session || !this.video || this.busy) return;
    this.busy = true;
    try {
      const image = imageFromVideo(this.video);
      await this.processImage(image, session);
    } catch (error) {
      if (this.active && session === this.session) {
        this.options.onError(
          error instanceof Error ? error.message : "Reconnaissance impossible."
        );
      }
    } finally {
      if (session === this.session) this.busy = false;
    }
  }

  private async onNativeFrame(base64: string, session: number): Promise<void> {
    if (!this.active || session !== this.session || this.busy) return;
    const now = performance.now();
    // The extension already writes at 2 Hz; this guards against bursts while
    // the previous recognition is still running.
    if (now - this.lastNativeFrameAt < 400) return;
    this.lastNativeFrameAt = now;
    this.busy = true;
    try {
      const image = await imageFromUrl(`data:image/jpeg;base64,${base64}`);
      if (!this.active || session !== this.session) return;
      await this.processImage(image, session);
    } catch (error) {
      if (this.active && session === this.session) {
        this.options.onError(
          error instanceof Error ? error.message : "Image de diffusion illisible."
        );
      }
    } finally {
      if (session === this.session) this.busy = false;
    }
  }

  private onNativeState(state: NativeDirectState): void {
    this.options.onNativeState?.(state);
    if (!this.active) return;
    if (state.broadcast === "started" && this.frames === 0) {
      this.options.onState({ active: true, phase: "searching", fps: 0, frames: 0 });
    } else if (state.broadcast === "failed") {
      this.finish("failed", state.message ?? "La diffusion d'écran n'a pas démarré.");
    } else if (state.broadcast === "stopped") {
      this.finish("stopped");
    }
  }

  private async processImage(image: RgbaImage, session: number): Promise<void> {
    const version = this.visionVersion;
    const result = await recognizePositionAdvanced(image, {
      orientation: this.orientation,
      autoOrientation: this.autoOrientation,
      turn: this.turn,
      referenceFen: this.referenceFen ?? undefined,
      previousBoard: this.board,
    });
    if (!this.active || session !== this.session || version !== this.visionVersion) return;
    if (result.board) this.board = result.board;
    const changed = Boolean(result.boardFen && result.boardFen !== this.lastFen);
    if (changed) this.lastFen = result.boardFen ?? null;
    this.frames += 1;
    const elapsed = (performance.now() - this.startedAt) / 1000;
    const fps = elapsed > 0 ? this.frames / elapsed : 0;
    this.options.onState({
      active: true,
      phase: result.ok ? "live" : "searching",
      fps,
      frames: this.frames,
    });
    this.options.onFrame({
      result,
      boardFen: result.boardFen ?? null,
      changed,
      timestamp: Date.now(),
    });
  }
}
