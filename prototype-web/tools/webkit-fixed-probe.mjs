import { webkit, devices } from "playwright";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone SE"], viewport: { width: 375, height: 667 } });
const page = await context.newPage();
await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");
await page.waitForTimeout(1000);

// Scroll the app's main scroll container a little, then open Settings.
const before = await page.evaluate(() => {
  const main = document.querySelector("#main-content");
  if (main) main.scrollTop = 120;
  return {
    windowScrollY: window.scrollY,
    mainScrollTop: main?.scrollTop,
    mainOverflow: main ? getComputedStyle(main).overflowY : null,
  };
});
console.log("BEFORE", before);

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await page.waitForTimeout(500);

const probe = await page.evaluate(() => {
  const overlay = document.querySelector(".modal-overlay");
  const panel = overlay?.querySelector(".modal-panel");
  const chain = [];
  let node = overlay;
  while (node && node !== document.documentElement) {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    chain.push({
      tag: node.tagName,
      id: node.id,
      className: typeof node.className === "string" ? node.className.slice(0, 140) : "",
      position: style.position,
      transform: style.transform,
      filter: style.filter,
      perspective: style.perspective,
      contain: style.contain,
      willChange: style.willChange,
      overflowY: style.overflowY,
      scrollTop: node.scrollTop,
      rect: { top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height) },
    });
    node = node.parentElement;
  }
  return {
    windowScrollY: window.scrollY,
    mainScrollTop: document.querySelector("#main-content")?.scrollTop,
    innerHeight,
    overlay: overlay ? (() => { const r = overlay.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; })() : null,
    panel: panel ? (() => { const r = panel.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; })() : null,
    chain,
  };
});
console.log(JSON.stringify(probe, null, 2));
await browser.close();
