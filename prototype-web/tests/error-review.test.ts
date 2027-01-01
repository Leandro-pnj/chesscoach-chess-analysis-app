// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  errorReviewKey,
  filterErrorsByClassifications,
  loadErrorReviewStore,
  markErrorResolved,
  resetErrorReviewStore,
  resolvedErrorCount,
  saveErrorReviewStore,
  type ErrorItem,
} from "../lib/chesscom/errorReview";

const STORAGE_KEY = "chesscoach.errorreview.v1";

beforeEach(() => {
  localStorage.clear();
});

describe("error review store", () => {
  it("returns an empty store with resolved keys", () => {
    expect(loadErrorReviewStore()).toEqual({
      reviewedGameIds: [],
      gameErrorCounts: {},
      resolvedErrorKeys: [],
    });
  });

  it("round-trips reviewed games, counts and resolved keys", () => {
    saveErrorReviewStore({
      reviewedGameIds: ["100"],
      gameErrorCounts: { "100": 3 },
      resolvedErrorKeys: [errorReviewKey("100", 4), errorReviewKey("100", 8)],
    });
    const loaded = loadErrorReviewStore();
    expect(loaded.reviewedGameIds).toEqual(["100"]);
    expect(loaded.gameErrorCounts).toEqual({ "100": 3 });
    expect(loaded.resolvedErrorKeys).toEqual(["100:4", "100:8"]);
  });

  it("migrates a legacy store that has no resolvedErrorKeys", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ reviewedGameIds: ["42"], gameErrorCounts: { "42": 1 } })
    );
    expect(loadErrorReviewStore()).toEqual({
      reviewedGameIds: ["42"],
      gameErrorCounts: { "42": 1 },
      resolvedErrorKeys: [],
    });
  });

  it("ignores corrupted entries instead of throwing", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        reviewedGameIds: ["7", 8, null],
        gameErrorCounts: "oops",
        resolvedErrorKeys: ["7:2", 3],
      })
    );
    expect(loadErrorReviewStore()).toEqual({
      reviewedGameIds: ["7"],
      gameErrorCounts: {},
      resolvedErrorKeys: ["7:2"],
    });
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(loadErrorReviewStore().resolvedErrorKeys).toEqual([]);
  });

  it("drops malformed per-game error counts", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        reviewedGameIds: [],
        gameErrorCounts: { "7": "two", "8": -3, "9": 2.6, "10": null },
        resolvedErrorKeys: [],
      })
    );
    expect(loadErrorReviewStore().gameErrorCounts).toEqual({ "9": 3 });
  });

  it("builds unambiguous keys and counts only the matching game", () => {
    expect(errorReviewKey("12", 4)).toBe("12:4");
    const store = {
      reviewedGameIds: [],
      gameErrorCounts: {},
      resolvedErrorKeys: ["12:4", "123:4", "12:8"],
    };
    expect(resolvedErrorCount(store, "12")).toBe(2);
    expect(resolvedErrorCount(store, "123")).toBe(1);
    expect(resolvedErrorCount(store, "9")).toBe(0);
  });

  it("keeps a game eligible until every error is corrected", () => {
    const store = {
      reviewedGameIds: [],
      gameErrorCounts: { "55": 3 },
      resolvedErrorKeys: [] as string[],
    };

    markErrorResolved(store, "55", 4);
    expect(store.resolvedErrorKeys).toEqual(["55:4"]);
    expect(store.reviewedGameIds).toEqual([]);

    markErrorResolved(store, "55", 4); // idempotent
    expect(store.resolvedErrorKeys).toEqual(["55:4"]);

    markErrorResolved(store, "55", 8);
    expect(store.reviewedGameIds).toEqual([]);

    markErrorResolved(store, "55", 12);
    expect(store.reviewedGameIds).toEqual(["55"]);
  });

  it("removes a game from the reviewed list while errors remain", () => {
    const store = {
      reviewedGameIds: ["55"],
      gameErrorCounts: { "55": 3 },
      resolvedErrorKeys: ["55:4"],
    };

    markErrorResolved(store, "55", 8);
    expect(store.reviewedGameIds).toEqual([]);

    markErrorResolved(store, "55", 12);
    expect(store.reviewedGameIds).toEqual(["55"]);
  });

  it("reset clears the persisted store", () => {
    saveErrorReviewStore({
      reviewedGameIds: ["1"],
      gameErrorCounts: { "1": 1 },
      resolvedErrorKeys: ["1:2"],
    });
    resetErrorReviewStore();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(loadErrorReviewStore().reviewedGameIds).toEqual([]);
  });
});

describe("error classification filter", () => {
  const errors = [
    { classificationKey: "blunder" },
    { classificationKey: "mistake" },
    { classificationKey: "missed" },
  ] as unknown as ErrorItem[];

  it("keeps only the error types selected in the preferences", () => {
    expect(
      filterErrorsByClassifications(errors, ["BLUNDER"]).map((error) => error.classificationKey)
    ).toEqual(["blunder"]);
    expect(
      filterErrorsByClassifications(errors, ["MISTAKE", "MISSED"]).map(
        (error) => error.classificationKey
      )
    ).toEqual(["mistake", "missed"]);
  });

  it("does not filter when no classification is selected", () => {
    expect(filterErrorsByClassifications(errors, [])).toHaveLength(3);
  });
});
