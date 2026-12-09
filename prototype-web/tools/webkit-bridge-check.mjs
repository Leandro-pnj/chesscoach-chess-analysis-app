import { webkit, devices } from "playwright";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
await context.addInitScript(() => {
  window.__CHESSCOACH_IOS__ = true;
  window.__nativeMessages = [];
  const handler = {
    postMessage(message) {
      window.__nativeMessages.push(JSON.parse(JSON.stringify(message)));
    },
  };
  const existing = window.webkit;
  if (existing && typeof existing === "object") {
    existing.messageHandlers = { ...(existing.messageHandlers ?? {}), chesscoach: handler };
  } else {
    Object.defineProperty(window, "webkit", {
      configurable: true,
      value: { messageHandlers: { chesscoach: handler } },
    });
  }
});

const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto("http://127.0.0.1:4174/", { waitUntil: "load" });
await page.waitForSelector("main h1");
await page.waitForTimeout(1200);

const initial = await page.evaluate(() => ({
  bridgeType: typeof window.webkit?.messageHandlers?.chesscoach?.postMessage,
  iosClass: document.documentElement.classList.contains("ios-embed"),
  messages: window.__nativeMessages.slice(0, 5),
}));
console.log("INITIAL", JSON.stringify(initial, null, 2));

// Copy the current FEN through the native bridge.
const copyButton = page.getByRole("button", { name: /Copier la FEN/ }).first();
await copyButton.click();
await page.waitForTimeout(300);
const copyMessage = await page.evaluate(() => window.__nativeMessages.filter((item) => item.type === "copy").at(-1) ?? null);
console.log("COPY", JSON.stringify(copyMessage, null, 2));

// Simulate the native Settings and Guide buttons.
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await page.waitForTimeout(500);
const settingsState = await page.evaluate(() => window.__nativeMessages.filter((item) => item.type === "state").at(-1) ?? null);
console.log("SETTINGS_STATE", JSON.stringify(settingsState?.overlays ?? null));

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(400);
const closedState = await page.evaluate(() => window.__nativeMessages.filter((item) => item.type === "state").at(-1) ?? null);
console.log("CLOSED_STATE", JSON.stringify(closedState?.overlays ?? null));

// Simulate the native tab bar.
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:navigate", { detail: "entrainement" })));
await page.waitForTimeout(700);
const navigation = await page.evaluate(() => ({
  heading: document.querySelector("main h1")?.textContent?.trim(),
  state: window.__nativeMessages.filter((item) => item.type === "state").at(-1) ?? null,
}));
console.log("NAVIGATION", JSON.stringify(navigation, null, 2));

console.log("ERRORS", JSON.stringify(errors));
await browser.close();
