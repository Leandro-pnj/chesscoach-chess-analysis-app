import fs from "node:fs";

const targets = await fetch("http://127.0.0.1:9223/json/list").then((r) => r.json());
const target = targets.find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await send("Page.navigate", { url: "http://localhost:5174/?ios=1" });
await sleep(7000);

const before = await evaluate(`(() => {
  const text = document.querySelector('main')?.innerText ?? '';
  return {
    hasAnalyser: Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === 'Analyser'),
    engineLine: text.split('\\n').filter((l) => /Stockfish|moteur|chargement|prêt/i.test(l)).slice(0, 8),
    buttonLabels: Array.from(document.querySelectorAll('button')).map((b) => (b.textContent || '').trim().replace(/\\s+/g, ' ')).filter(Boolean).slice(0, 30),
  };
})()`);
console.log("BEFORE", JSON.stringify(before, null, 2));

await evaluate(`(() => {
  const el = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Analyser');
  if (!el) return false;
  el.click();
  return true;
})()`);

let after = null;
for (let attempt = 0; attempt < 30; attempt += 1) {
  await sleep(1000);
  after = await evaluate(`(() => {
    const text = document.querySelector('main')?.innerText ?? '';
    const depthMatch = text.match(/Profondeur\\s+(\\d+)/);
    return {
      depth: depthMatch ? Number(depthMatch[1]) : null,
      hasStop: text.includes("Arrêter l'analyse"),
      eval: document.querySelector('[aria-label*="valuation"]')?.getAttribute('aria-label') ?? null,
      best: text.includes('Meilleur coup absolu'),
      snippet: text.split('\\n').filter((l) => /Profondeur|Meilleur|avantage|mat|évaluation|valuation/i.test(l)).slice(0, 12),
    };
  })()`);
  if (after.depth && after.depth >= 6) break;
}

const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 74, captureBeyondViewport: false });
fs.writeFileSync("ios-analysis-running.jpeg", Buffer.from(shot.data, "base64"));
console.log("AFTER", JSON.stringify(after, null, 2));
console.log("ERRORS", JSON.stringify(errors.slice(-5)));
ws.close();
