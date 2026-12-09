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
  const scroller = (el) => {
    let p = el.parentElement;
    while (p) {
      const s = getComputedStyle(p);
      if (s.overflowX === "auto" || s.overflowX === "scroll") return p.className;
      p = p.parentElement;
    }
    return null;
  };
  const items = Array.from(document.querySelectorAll("body *"))
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; })
    .map((el) => ({
      tag: el.tagName,
      cls: String(el.className).slice(0, 100),
      text: (el.textContent || "").trim().slice(0, 50),
      right: +el.getBoundingClientRect().right.toFixed(1),
      scroller: scroller(el),
    }));
  return {
    inner: [innerWidth, innerHeight],
    docScroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    main: (() => { const m = document.querySelector("main"); return { scrollWidth: m.scrollWidth, clientWidth: m.clientWidth, scrollHeight: m.scrollHeight, clientHeight: m.clientHeight }; })(),
    total: items.length,
    intentional: items.filter((i) => i.scroller).length,
    unexpected: items.filter((i) => !i.scroller).slice(0, 25),
  };
})()`);
console.log(JSON.stringify(result, null, 2));
const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 78, captureBeyondViewport: false });
fs.writeFileSync("ios-training-se.jpeg", Buffer.from(shot.data, "base64"));
ws.close();
