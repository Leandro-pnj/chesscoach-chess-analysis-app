import { imageFromVideo } from "../vision/browser";
import { recognizePositionAdvanced, warmUpVisionModel } from "../vision/fenshot";
import type { BoardRect, RecognitionResult } from "../vision/types";
import type { Color } from "../chess";
import { isIOSNative } from "../platform";

export interface LiveFrame {
  result: RecognitionResult;
  boardFen: string | null;
  changed: boolean;
  timestamp: number;
}

export interface LiveCaptureOptions {
  orientation?: Color;
  /** Try both orientations and keep the most plausible mapping. */
  autoOrientation?: boolean;
  /** Side to move for the first recognized frame. */
  turn?: Color;
  /** Current analyser position, used to disambiguate the orientation. */
  referenceFen?: string;
  intervalMs?: number;
  onFrame: (frame: LiveFrame) => void;
  onError: (message: string) => void;
  onState: (state: { active: boolean; fps: number }) => void;
}

/**
 * Screen capture at 2 Hz. The video stream never leaves the page: frames are
 * drawn on a local canvas and passed to the offline recognizer.
 */
export class LiveCapture {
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
  private options: LiveCaptureOptions;
  private busy = false;
  private running = false;
  private starting = false;
  /** Incremented on stop/restart so an old async frame cannot leak into a new session. */
  private session = 0;
  /** Bumped when the recognition mapping changes, to drop in-flight frames. */
  private visionVersion = 0;

  constructor(options: LiveCaptureOptions) {
    this.options = options;
    this.orientation = options.orientation ?? "w";
    this.autoOrientation = options.autoOrientation ?? false;
    this.turn = options.turn ?? "w";
    this.referenceFen = options.referenceFen ?? null;
  }

  get active(): boolean {
    return this.running || this.starting;
  }

  /** Exposed so the iOS UI can show the rear-camera preview. */
  get previewStream(): MediaStream | null {
    return this.stream;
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

  private cleanup(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.busy = false;
    this.running = false;
    this.starting = false;
    this.session += 1;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
  }

  async start(): Promise<void> {
    if (this.active) return;
    this.starting = true;
    const session = ++this.session;
    this.visionVersion += 1;
    const useCamera = isIOSNative();
    let stream: MediaStream | null = null;
    try {
      if (useCamera) {
        // iOS never exposes getDisplayMedia to third-party apps: a broadcast
        // extension would be required to capture another app. The validated
        // offline recognizer is therefore fed by the rear camera instead.
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("La caméra n'est pas disponible dans cette application.");
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
      } else {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error("La capture d'écran n'est pas disponible dans ce navigateur.");
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 2 },
          audio: false,
        });
      }
      if (!stream) {
        this.cleanup();
        return;
      }
      if (!this.starting || session !== this.session) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      this.stream = stream;
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (!this.starting || session !== this.session) {
        video.srcObject = null;
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      this.video = video;
      this.running = true;
      this.starting = false;
      this.frames = 0;
      this.startedAt = performance.now();
      this.board = null;
      this.lastFen = null;
      this.busy = false;
      warmUpVisionModel();
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        // Ignore a late "ended" event from a previous capture session.
        if (session === this.session) this.stop();
      });
      const interval = this.options.intervalMs ?? 500;
      this.timer = window.setInterval(() => void this.tick(), interval);
      this.options.onState({ active: true, fps: 1000 / interval });
      void this.tick();
    } catch (error) {
      if (session === this.session) this.cleanup();
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      throw error;
    }
  }

  private async tick(): Promise<void> {
    if (!this.running || !this.video || !this.stream || this.busy) return;
    const session = this.session;
    const version = this.visionVersion;
    this.busy = true;
    try {
      const image = imageFromVideo(this.video);
      const result = await recognizePositionAdvanced(image, {
        orientation: this.orientation,
        autoOrientation: this.autoOrientation,
        turn: this.turn,
        referenceFen: this.referenceFen ?? undefined,
        previousBoard: this.board,
      });
      // A stop, a restart, or an orientation/reference change while the scan
      // was running makes this frame obsolete.
      if (!this.running || session !== this.session || version !== this.visionVersion) return;
      if (result.board) this.board = result.board;
      const changed = Boolean(result.boardFen && result.boardFen !== this.lastFen);
      if (changed) this.lastFen = result.boardFen ?? null;
      this.frames += 1;
      const elapsed = (performance.now() - this.startedAt) / 1000;
      if (elapsed > 0 && this.frames % 10 === 0) {
        this.options.onState({ active: true, fps: this.frames / elapsed });
      }
      this.options.onFrame({ result, boardFen: result.boardFen ?? null, changed, timestamp: Date.now() });
    } catch (error) {
      if (this.running && session === this.session) {
        this.options.onError(error instanceof Error ? error.message : "Erreur de capture");
      }
    } finally {
      if (session === this.session) this.busy = false;
    }
  }

  stop(): void {
    const wasActive = this.active;
    this.cleanup();
    if (wasActive) this.options.onState({ active: false, fps: 0 });
  }
}
