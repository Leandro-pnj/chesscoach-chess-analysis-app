import fs from "node:fs";

const targets = await fetch("http://127.0.0.1:9223/json/list").then((r) => r.json());
const target = targets.find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m.result);
    pending.delete(m.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    pending.set(++id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expression) =>
  (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: 375,
  height: 667,
  deviceScaleFactor: 2,
  mobile: true,
  screenWidth: 375,
  screenHeight: 667,
});
await send("Page.navigate", { url: "http://localhost:5174/?ios=1" });
await sleep(6000);
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:navigate', { detail: 'entrainement' }))`);
await sleep(1200);

const result = await evaluate(`(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), w: +r.width.toFixed(1), right: +r.right.toFixed(1), scrollW: el.scrollWidth, clientW: el.clientWidth }; };
  const card = document.querySelector('button.panel');
  const grid = card?.parentElement;
  const chain = [];
  let el = card;
  while (el && chain.length < 12) {
    const s = getComputedStyle(el);
    chain.push({
      tag: el.tagName,
      cls: String(el.className).slice(0, 120),
      rect: rect(el),
      display: s.display,
      gridTemplateColumns: s.gridTemplateColumns,
      minWidth: s.minWidth,
      width: s.width,
      overflowX: s.overflowX,
    });
    el = el.parentElement;
  }
  const header = Array.from(document.querySelectorAll('h1')).find((h) => h.textContent.includes('Entra'));
  return {
    card: rect(card),
    grid: rect(grid),
    header: header ? rect(header) : null,
    chain,
    allWide: Array.from(document.querySelectorAll('body *')).filter((e) => e.getBoundingClientRect().width > 380).slice(0, 12).map((e) => ({ tag: e.tagName, cls: String(e.className).slice(0, 100), rect: rect(e) })),
  };
})()`);
console.log(JSON.stringify(result, null, 2));
ws.close();
