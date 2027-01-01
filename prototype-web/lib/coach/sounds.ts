/**
 * Tiny WebAudio sound kit for « Jouer avec l'entraîneur ».
 *
 * All sounds are synthesised on the fly (no assets, fully offline). The mute
 * choice is persisted in localStorage so it survives a reload. Every entry
 * point is guarded: an audio failure must never break the game.
 */

export type CoachSoundName = "move" | "capture" | "check" | "prompt" | "win" | "lose";

const STORAGE_KEY = "coachplay-muted";

function readMuted(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

let muted = readMuted();
let context: AudioContext | null = null;

export function coachSoundsMuted(): boolean {
  return muted;
}

export function setCoachSoundsMuted(value: boolean): void {
  muted = value;
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    /* private mode: keep the in-memory choice */
  }
}

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!context) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
    }
    if (context.state === "suspended") {
      void context.resume().catch(() => undefined);
    }
    return context;
  } catch {
    return null;
  }
}

interface ToneSpec {
  freq: number;
  /** Optional glide target. */
  end?: number;
  type?: OscillatorType;
  /** Delay before the tone starts, in seconds. */
  at?: number;
  dur: number;
  gain: number;
}

function tone(ctx: AudioContext, spec: ToneSpec): void {
  const start = ctx.currentTime + (spec.at ?? 0);
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();
  oscillator.type = spec.type ?? "sine";
  oscillator.frequency.setValueAtTime(spec.freq, start);
  if (spec.end) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, spec.end), start + spec.dur);
  }
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(spec.gain, start + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + spec.dur);
  oscillator.connect(envelope);
  envelope.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + spec.dur + 0.03);
}

export function playCoachSound(name: CoachSoundName): void {
  if (muted) return;
  const ctx = audioContext();
  if (!ctx) return;
  try {
    switch (name) {
      case "move":
        tone(ctx, { freq: 250, end: 160, type: "triangle", dur: 0.09, gain: 0.09 });
        break;
      case "capture":
        tone(ctx, { freq: 190, end: 90, type: "sine", dur: 0.16, gain: 0.13 });
        tone(ctx, { freq: 320, end: 140, type: "triangle", at: 0.02, dur: 0.08, gain: 0.05 });
        break;
      case "check":
        tone(ctx, { freq: 640, type: "square", dur: 0.07, gain: 0.045 });
        tone(ctx, { freq: 850, type: "square", at: 0.09, dur: 0.07, gain: 0.045 });
        break;
      case "prompt":
        tone(ctx, { freq: 470, type: "sine", dur: 0.08, gain: 0.05 });
        tone(ctx, { freq: 620, type: "sine", at: 0.1, dur: 0.09, gain: 0.05 });
        break;
      case "win":
        [523, 659, 784, 1046].forEach((freq, index) =>
          tone(ctx, { freq, type: "triangle", at: index * 0.13, dur: 0.16, gain: 0.06 })
        );
        break;
      case "lose":
        [392, 311, 247].forEach((freq, index) =>
          tone(ctx, { freq, type: "sine", at: index * 0.16, dur: 0.2, gain: 0.06 })
        );
        break;
    }
  } catch {
    /* audio failures must never break the game */
  }
}

/** Short confirmation chime for the « Son du moteur » preference. */
export function playEngineAnalysisSound(): void {
  const ctx = audioContext();
  if (!ctx) return;
  try {
    tone(ctx, { freq: 660, type: "sine", dur: 0.1, gain: 0.05 });
    tone(ctx, { freq: 880, type: "sine", at: 0.11, dur: 0.12, gain: 0.04 });
  } catch {
    /* audio failures must never break the analysis */
  }
}
