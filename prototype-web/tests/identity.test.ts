// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  CHESSCOM_IDENTITY_KEY,
  CHESSCOM_USERNAME_KEY,
  identityFromProfile,
  identityInitials,
  loadChessComIdentity,
  normalizeIdentity,
  saveChessComIdentity,
} from "../lib/chesscom/identity";

beforeEach(() => {
  localStorage.clear();
});

describe("Chess.com identity", () => {
  it("maps a public profile to the sidebar identity", () => {
    expect(
      identityFromProfile({
        username: "erik",
        name: "Erik",
        avatar: "https://images.chesscomfiles.com/uploads/v1/user/41.abc.png",
        title: "IM",
        countryCode: "US",
      })
    ).toEqual({
      username: "erik",
      name: "Erik",
      avatar: "https://images.chesscomfiles.com/uploads/v1/user/41.abc.png",
      title: "IM",
      countryCode: "US",
    });
  });

  it("persists the pseudo and avatar for the sidebar", () => {
    saveChessComIdentity({
      username: "erik",
      name: "Erik",
      avatar: "https://images.chesscomfiles.com/uploads/v1/user/41.abc.png",
    });
    expect(JSON.parse(localStorage.getItem(CHESSCOM_IDENTITY_KEY) ?? "{}")).toMatchObject({
      username: "erik",
      avatar: "https://images.chesscomfiles.com/uploads/v1/user/41.abc.png",
    });
    // The legacy key stays in sync for older builds.
    expect(localStorage.getItem(CHESSCOM_USERNAME_KEY)).toBe("erik");
    expect(loadChessComIdentity()).toMatchObject({
      username: "erik",
      avatar: "https://images.chesscomfiles.com/uploads/v1/user/41.abc.png",
    });
  });

  it("falls back to the legacy username key when no identity is stored", () => {
    localStorage.setItem(CHESSCOM_USERNAME_KEY, "erik");
    expect(loadChessComIdentity()).toEqual({ username: "erik" });
  });

  it("ignores corrupt identity JSON and still reads the legacy username", () => {
    localStorage.setItem(CHESSCOM_IDENTITY_KEY, "{not json");
    localStorage.setItem(CHESSCOM_USERNAME_KEY, "erik");
    expect(loadChessComIdentity()).toEqual({ username: "erik" });
  });

  it("rejects an identity without a username", () => {
    expect(normalizeIdentity({ avatar: "https://example.test/a.png" })).toBeNull();
    expect(normalizeIdentity({ username: "   " })).toBeNull();
    expect(normalizeIdentity(null)).toBeNull();
  });

  it("builds two-letter initials with a fallback", () => {
    expect(identityInitials({ username: "erik" })).toBe("ER");
    expect(identityInitials({ username: "Hikaru" })).toBe("HI");
    expect(identityInitials(null)).toBe("MO");
    expect(identityInitials({ username: "" })).toBe("MO");
  });

  it("clears both keys when the account is removed", () => {
    saveChessComIdentity({ username: "erik" });
    saveChessComIdentity(null);
    expect(localStorage.getItem(CHESSCOM_IDENTITY_KEY)).toBeNull();
    expect(localStorage.getItem(CHESSCOM_USERNAME_KEY)).toBeNull();
    expect(loadChessComIdentity()).toBeNull();
  });
});
