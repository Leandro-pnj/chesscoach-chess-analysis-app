import fs from "node:fs";

const endpoint = "http://127.0.0.1:9223";
const targets = await fetch(`${endpoint}/json/list`).then((r) => r.json());
const target = targets.find((t) => t.type === "page");
if (!target) throw new Error("no page target");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.method === "Runtime.exceptionThrown") {
    errors.push(message.params.exceptionDetails?.text ?? "exception");
  }
  if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
    errors.push(message.params.entry.text);
  }
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const evaluate = async (expression) => {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return result.result.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

const probeExpression = `(() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
  };
  const overflow = Array.from(document.querySelectorAll("body *"))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1);
    })
    .slice(0, 12)
    .map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 80), text: (el.textContent || "").trim().slice(0, 50), right: +el.getBoundingClientRect().right.toFixed(1) }));
  const main = document.querySelector("main");
  const board = document.querySelector(".board-size");
  const panel = board?.closest("section");
  const sidebar = document.querySelector("#root > div > aside");
  return {
    inner: [innerWidth, innerHeight],
    scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    main: rect(main),
    mainScroll: main ? [main.scrollWidth, main.scrollHeight, main.clientWidth, main.clientHeight] : null,
    board: rect(board),
    panel: rect(panel),
    sidebar: !!sidebar,
    topbar: !!document.querySelector("#root > div > div > header"),
    iosClass: document.documentElement.classList.contains("ios-embed"),
    overflow,
    resources: performance.getEntriesByType("resource")
      .map((r) => r.name)
      .filter((n) => /ort|onnx|stockfish|vision/i.test(n))
      .slice(-10),
    errors: [],
  };
})()`;

const viewports = [
  { name: "se", width: 375, height: 667 },
  { name: "standard", width: 390, height: 844 },
  { name: "max", width: 430, height: 932 },
  { name: "landscape", width: 844, height: 390 },
];

for (const viewport of viewports) {
  await send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: viewport.width,
    screenHeight: viewport.height,
  });
  await send("Page.navigate", { url: "http://localhost:5174/?ios=1" });
  await sleep(6500);
  errors.length = 0;
  const base = await evaluate(probeExpression);
  base.errors = [...errors];

  await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-settings'))`);
  await sleep(700);
  const modal = await evaluate(`(() => {
    const dialog = document.querySelector('[role=dialog]');
    if (!dialog) return null;
    const r = dialog.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), x: +r.x.toFixed(1), y: +r.y.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), title: dialog.querySelector('h2')?.textContent };
  })()`);
  await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);
  await sleep(300);

  await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:navigate', { detail: 'entrainement' }))`);
  await sleep(1000);
  const training = await evaluate(`(() => ({
    text: document.querySelector('main')?.innerText.slice(0, 180),
    overflow: Array.from(document.querySelectorAll('body *')).filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }).length,
  }))()`);

  await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:navigate', { detail: 'analyse' }))`);
  await sleep(500);

  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 78, captureBeyondViewport: false });
  fs.writeFileSync(`ios-${viewport.name}.jpeg`, Buffer.from(shot.data, "base64"));

  console.log(JSON.stringify({ viewport, base, modal, training }, null, 2));
}

ws.close();
