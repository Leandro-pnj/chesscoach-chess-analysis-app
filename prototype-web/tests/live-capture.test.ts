// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DirectCapture } from "../lib/direct/capture";
import { LiveCapture } from "../lib/live/capture";

vi.mock("../lib/vision/fenshot", () => ({
  recognizePositionAdvanced: vi.fn(async () => ({
    ok: false,
    board: null,
    orientation: "w",
    squares: [],
    lowConfidence: [],
    confidence: 0,
    error: "Échiquier introuvable",
  })),
  warmUpVisionModel: vi.fn(),
}));
vi.mock("../lib/vision/browser", () => ({
  imageFromVideo: vi.fn(() => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) })),
  imageFromUrl: vi.fn(async () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) })),
}));

function fakeStream() {
  const listeners = new Map<string, Set<() => void>>();
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    }),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  const fireEnded = () => {
    for (const listener of listeners.get("ended") ?? []) listener();
  };
  return { stream, track, fireEnded };
}

function installDisplayMedia(promise: Promise<MediaStream>) {
  const getDisplayMedia = vi.fn(() => promise);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getDisplayMedia },
  });
  return getDisplayMedia;
}

beforeEach(() => {
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
    configurable: true,
    writable: true,
    value: null,
  });
  delete (window as Window & { __CHESSCOACH_IOS__?: boolean }).__CHESSCOACH_IOS__;
});

describe("capture lifecycle", () => {
  it("cancels a pending screen capture without starting it later", async () => {
    let resolveMedia: (stream: MediaStream) => void = () => undefined;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveMedia = resolve;
    });
    installDisplayMedia(pending);
    const { stream, track } = fakeStream();
    const onState = vi.fn();
    const capture = new LiveCapture({
      intervalMs: 500,
      onFrame: vi.fn(),
      onError: vi.fn(),
      onState,
    });

    const start = capture.start();
    expect(capture.active).toBe(true);
    capture.stop();
    expect(capture.active).toBe(false);

    resolveMedia(stream);
    await start;
    expect(track.stop).toHaveBeenCalled();
    expect(capture.active).toBe(false);
    expect(capture.previewStream).toBeNull();
    expect(onState).toHaveBeenLastCalledWith({ active: false, fps: 0 });
  });

  it("does not start twice when the permission prompt is still pending", async () => {
    let resolveMedia: (stream: MediaStream) => void = () => undefined;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveMedia = resolve;
    });
    const getDisplayMedia = installDisplayMedia(pending);
    const { stream, track } = fakeStream();
    const capture = new LiveCapture({
      intervalMs: 500,
      onFrame: vi.fn(),
      onError: vi.fn(),
      onState: vi.fn(),
    });

    const first = capture.start();
    const second = capture.start();
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);
    resolveMedia(stream);
    await Promise.all([first, second]);
    expect(capture.active).toBe(true);

    capture.stop();
    expect(track.stop).toHaveBeenCalled();
    expect(capture.active).toBe(false);
  });

  it("cancels a pending Direct capture cleanly", async () => {
    let resolveMedia: (stream: MediaStream) => void = () => undefined;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveMedia = resolve;
    });
    installDisplayMedia(pending);
    const { stream, track } = fakeStream();
    const onState = vi.fn();
    const capture = new DirectCapture({
      intervalMs: 500,
      onFrame: vi.fn(),
      onError: vi.fn(),
      onState,
      onEnded: vi.fn(),
    });

    const start = capture.start();
    expect(capture.isActive).toBe(true);
    capture.stop();
    resolveMedia(stream);
    await start;
    expect(track.stop).toHaveBeenCalled();
    expect(capture.isActive).toBe(false);
    expect(onState).toHaveBeenLastCalledWith(
      expect.objectContaining({ active: false, phase: "idle", fps: 0 })
    );
  });

  it("ignores a late ended event from a previous Live stream", async () => {
    const first = fakeStream();
    installDisplayMedia(Promise.resolve(first.stream));
    const onState = vi.fn();
    const capture = new LiveCapture({
      intervalMs: 60_000,
      onFrame: vi.fn(),
      onError: vi.fn(),
      onState,
    });
    await capture.start();
    capture.stop();

    const second = fakeStream();
    installDisplayMedia(Promise.resolve(second.stream));
    await capture.start();
    first.fireEnded();
    expect(capture.active).toBe(true);
    expect(onState).toHaveBeenLastCalledWith({ active: true, fps: expect.any(Number) });
    capture.stop();
  });

  it("ignores a late ended event from a previous Direct stream", async () => {
    const first = fakeStream();
    installDisplayMedia(Promise.resolve(first.stream));
    const onEnded = vi.fn();
    const capture = new DirectCapture({
      intervalMs: 60_000,
      onFrame: vi.fn(),
      onError: vi.fn(),
      onState: vi.fn(),
      onEnded,
    });
    await capture.start();
    capture.stop();

    const second = fakeStream();
    installDisplayMedia(Promise.resolve(second.stream));
    await capture.start();
    first.fireEnded();
    expect(capture.isActive).toBe(true);
    expect(onEnded).not.toHaveBeenCalled();
    capture.stop();
  });
});
