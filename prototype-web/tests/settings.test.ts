// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  loadSettings,
  normalizeSettings,
  saveSettings,
  timeLimitWarning,
  type AppSettings,
} from "../lib/settings";

beforeEach(() => {
  localStorage.clear();
});

describe("settings normalization", () => {
  it("keeps the required defaults: Elo 100–3600 and MultiPV ≥ 5", () => {
    expect(DEFAULT_SETTINGS.userElo).toBeGreaterThanOrEqual(100);
    expect(DEFAULT_SETTINGS.userElo).toBeLessThanOrEqual(3600);
    expect(DEFAULT_SETTINGS.multipv).toBeGreaterThanOrEqual(5);
    expect(DEFAULT_SETTINGS.autoAnalyze).toBe(true);
  });

  it("clamps the best-move and adapted-move depths independently", () => {
    const normalized = normalizeSettings({
      bestDepth: 2,
      adaptedDepth: 99,
      timeLimit: 0.01,
      threads: 99,
      hash: 1,
      multipv: 2,
      userElo: 12,
    });
    expect(normalized.bestDepth).toBe(6);
    expect(normalized.adaptedDepth).toBe(40);
    expect(normalized.timeLimit).toBe(0.2);
    expect(normalized.threads).toBe(16);
    expect(normalized.hash).toBe(16);
    expect(normalized.multipv).toBe(5);
    expect(normalized.userElo).toBe(100);
  });

  it("migrates the legacy single depth into the two independent depths", () => {
    const normalized = normalizeSettings({ depth: 20 } as unknown as Partial<AppSettings>);
    expect(normalized.bestDepth).toBe(20);
    // The old code re-evaluated the adapted move at 70 % of the main depth.
    expect(normalized.adaptedDepth).toBe(14);
  });

  it("keeps MultiPV between 5 and 10", () => {
    expect(normalizeSettings({ multipv: 5 }).multipv).toBe(5);
    expect(normalizeSettings({ multipv: 10 }).multipv).toBe(10);
    expect(normalizeSettings({ multipv: 11 }).multipv).toBe(10);
  });

  it("defaults the user's side to White and accepts Black", () => {
    expect(DEFAULT_SETTINGS.userColor).toBe("w");
    expect(normalizeSettings({ userColor: "b" }).userColor).toBe("b");
    expect(normalizeSettings({ userColor: "x" } as unknown as Partial<AppSettings>).userColor).toBe("w");
  });

  it("drops the legacy adapted Elo and calibration fields", () => {
    const legacy = {
      userElo: 1850,
      adaptedElo: 2400,
      calibration: 300,
    } as unknown as Partial<AppSettings>;
    const normalized = normalizeSettings(legacy);
    expect(normalized.userElo).toBe(1850);
    expect(normalized).not.toHaveProperty("adaptedElo");
    expect(normalized).not.toHaveProperty("calibration");
  });

  it("falls back to defaults for null or non-finite stored values", () => {
    const normalized = normalizeSettings({
      timeLimit: null,
      threads: "many",
      hash: null,
      multipv: null,
      autoAnalyze: null,
      showArrows: null,
      errorReplayDuration: null,
      errorGameCount: Number.NaN,
    } as unknown as Partial<AppSettings>);
    expect(normalized.timeLimit).toBe(DEFAULT_SETTINGS.timeLimit);
    expect(normalized.threads).toBe(DEFAULT_SETTINGS.threads);
    expect(normalized.hash).toBe(DEFAULT_SETTINGS.hash);
    expect(normalized.multipv).toBe(DEFAULT_SETTINGS.multipv);
    expect(normalized.autoAnalyze).toBe(DEFAULT_SETTINGS.autoAnalyze);
    expect(normalized.showArrows).toBe(DEFAULT_SETTINGS.showArrows);
    expect(normalized.errorReplayDuration).toBe(DEFAULT_SETTINGS.errorReplayDuration);
    expect(normalized.errorGameCount).toBe(DEFAULT_SETTINGS.errorGameCount);
  });

  it("keeps half-second error replay durations across persistence", () => {
    const normalized = normalizeSettings({ errorReplayDuration: 1.5 });
    expect(normalized.errorReplayDuration).toBe(1.5);
    expect(normalizeSettings({ errorReplayDuration: 0.2 }).errorReplayDuration).toBe(1);
    expect(normalizeSettings({ errorReplayDuration: 12 }).errorReplayDuration).toBe(10);
    saveSettings({ ...DEFAULT_SETTINGS, errorReplayDuration: 2.5 });
    expect(loadSettings().errorReplayDuration).toBe(2.5);
  });

  it("keeps the three error types the trainer can replay", () => {
    expect(DEFAULT_SETTINGS.errorClassifications).toEqual(["BLUNDER", "MISTAKE", "MISSED"]);
    expect(
      normalizeSettings({ errorClassifications: ["BLUNDER", "MISTAKE", "INACCURACY"] })
        .errorClassifications
    ).toEqual(["BLUNDER", "MISTAKE", "MISSED"]);
    expect(
      normalizeSettings({
        errorClassifications: ["MISSED", "MISSED", "BLUNDER", "nope", 3],
      } as unknown as Partial<AppSettings>).errorClassifications
    ).toEqual(["MISSED", "BLUNDER"]);
    expect(normalizeSettings({ errorClassifications: [] }).errorClassifications).toEqual([
      "BLUNDER",
      "MISTAKE",
      "MISSED",
    ]);
  });
});

describe("time-per-move warning", () => {
  it("warns below one second and stays silent at 1 s or more", () => {
    expect(timeLimitWarning({ ...DEFAULT_SETTINGS, timeLimit: 0.9 })).toMatch(/inférieur à 1 s/);
    expect(timeLimitWarning({ ...DEFAULT_SETTINGS, timeLimit: 1 })).toBeNull();
    expect(timeLimitWarning({ ...DEFAULT_SETTINGS, timeLimit: 2.5 })).toBeNull();
  });
});

describe("localStorage persistence", () => {
  it("round-trips the settings", () => {
    const settings = { ...DEFAULT_SETTINGS, userElo: 2100, multipv: 7 };
    saveSettings(settings);
    expect(localStorage.getItem(SETTINGS_KEY)).toContain("2100");
    expect(loadSettings()).toEqual(settings);
  });

  it("returns defaults for missing or corrupted data", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem(SETTINGS_KEY, "{not json");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("normalizes values read from storage and removes legacy Elo fields", () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ userElo: 99999, multipv: 1, depth: 24, adaptedElo: 1200, calibration: 300 })
    );
    const loaded = loadSettings();
    expect(loaded.userElo).toBe(3600);
    expect(loaded.multipv).toBe(5);
    expect(loaded.bestDepth).toBe(24);
    expect(loaded.adaptedDepth).toBe(17);
    expect(loaded).not.toHaveProperty("depth");
    expect(loaded).not.toHaveProperty("adaptedElo");
    expect(loaded).not.toHaveProperty("calibration");
  });
});
