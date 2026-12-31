/**
 * iOS host bridge.
 *
 * The validated web application is embedded in a native SwiftUI shell (see
 * `ios/`). The shell injects `window.__CHESSCOACH_IOS__ = true` at document
 * start, and exposes a `chesscoach` WKScriptMessageHandler. `?ios=1` is only a
 * development fallback so the embedded chrome can be tested in a browser.
 *
 * Every call is a no-op when the app runs in a normal browser.
 */

type MessageHandler = { postMessage: (payload: unknown) => void };

interface NativeWebkit {
  webkit?: {
    messageHandlers?: {
      chesscoach?: MessageHandler;
    };
  };
}

declare global {
  interface Window {
    __CHESSCOACH_IOS__?: boolean;
  }
}

export function isIOSNative(): boolean {
  if (typeof window === "undefined") return false;
  if (window.__CHESSCOACH_IOS__ === true) return true;
  try {
    return new URLSearchParams(window.location.search).has("ios");
  } catch {
    return false;
  }
}

/** Fire-and-forget message to the native shell. */
export function postToNative(message: Record<string, unknown>): void {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.postMessage(message);
  } catch {
    // The web view is being torn down; losing a cosmetic message is fine.
  }
}

function nativeBridge(): MessageHandler | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & NativeWebkit).webkit?.messageHandlers?.chesscoach;
}

export function hasNativeBridge(): boolean {
  return nativeBridge() !== undefined;
}

/**
 * Copy text through the native pasteboard when available. WKWebView can reject
 * `navigator.clipboard` outside a direct user gesture, so the shell is the
 * reliable path on iOS. The `?ios=1` preview has no bridge and keeps using the
 * browser clipboard.
 */
export async function copyText(text: string): Promise<void> {
  if (isIOSNative() && hasNativeBridge()) {
    postToNative({ type: "copy", text });
    return;
  }
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    throw new Error("Copie impossible dans ce navigateur.");
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    throw new Error("Copie refusée par le navigateur.");
  }
}

/** Hand a locally rendered PNG to the iOS share sheet. */
export async function shareImage(blob: Blob, filename: string): Promise<boolean> {
  if (!isIOSNative() || !hasNativeBridge()) return false;
  const base64 = await blobToBase64(blob);
  postToNative({
    type: "share",
    items: [{ kind: "image", base64, mime: blob.type || "image/png", filename }],
  });
  return true;
}

export type NativeBroadcastState = "waiting" | "started" | "stopped" | "failed";
export type NativePipState = "inactive" | "active" | "suspended" | "unavailable";

export interface NativeDirectState {
  broadcast?: NativeBroadcastState;
  pip?: NativePipState;
  message?: string;
}

/**
 * Ask the iOS shell to present the ReplayKit broadcast picker and open the
 * system PiP. The extension posts local frames to the app's loopback server;
 * the web app has already rendered its first "Recherche de l'échiquier…" card
 * when this is sent.
 */
export function sendDirectStart(): void {
  postToNative({ type: "direct-start" });
}

export function sendDirectStop(): void {
  postToNative({ type: "direct-stop" });
}

/** Ask the iOS shell to take the system PiP back (e.g. after another app). */
export function sendDirectReclaimPiP(): void {
  postToNative({ type: "direct-pip-reclaim" });
}

/** Send the mini-card (rendered from a canvas) to the system PiP on iPhone. */
export function sendDirectCard(pngBase64: string, width: number, height: number): void {
  postToNative({ type: "direct-card", png: pngBase64, width, height });
}

/** Frames forwarded by the native broadcast reader (JPEG, base64, local only). */
export function onDirectFrame(handler: (base64: string) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (typeof detail === "string" && detail.length > 0) handler(detail);
  };
  window.addEventListener("chesscoach:direct-frame", listener);
  return () => window.removeEventListener("chesscoach:direct-frame", listener);
}

const BROADCAST_STATES: NativeBroadcastState[] = ["waiting", "started", "stopped", "failed"];
const PIP_STATES: NativePipState[] = ["inactive", "active", "suspended", "unavailable"];

/** Broadcast / PiP lifecycle reported by the iOS shell. */
export function onDirectNativeState(handler: (state: NativeDirectState) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    let raw: unknown = detail;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        return;
      }
    }
    if (!raw || typeof raw !== "object") return;
    const value = raw as Record<string, unknown>;
    const state: NativeDirectState = {};
    if (
      typeof value.broadcast === "string" &&
      (BROADCAST_STATES as string[]).includes(value.broadcast)
    ) {
      state.broadcast = value.broadcast as NativeBroadcastState;
    }
    if (typeof value.pip === "string" && (PIP_STATES as string[]).includes(value.pip)) {
      state.pip = value.pip as NativePipState;
    }
    if (typeof value.message === "string" && value.message) state.message = value.message;
    if (state.broadcast || state.pip || state.message) handler(state);
  };
  window.addEventListener("chesscoach:direct-state", listener);
  return () => window.removeEventListener("chesscoach:direct-state", listener);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(blob);
  });
}
