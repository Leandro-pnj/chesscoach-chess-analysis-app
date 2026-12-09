import fs from "node:fs";

const targets = await fetch("http://127.0.0.1:9223/json/list").then((r) => r.json());
const target = targets.find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
const errors = [];
const failed = [];
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(m.params.entry.text);
  if (m.method === "Network.loadingFailed") failed.push({ url: m.params.requestId, error: m.params.errorText });
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await send("Page.navigate", { url: "http://127.0.0.1:4174/?ios=1" });
await sleep(9000);

const probe = await evaluate(`(() => {
  const resources = performance.getEntriesByType('resource').map((r) => ({ name: r.name.replace(location.origin, ''), size: r.transferSize, status: r.responseStatus }));
  return {
    url: location.href,
    title: document.title,
    heading: document.querySelector('main h1')?.textContent,
    ios: document.documentElement.classList.contains('ios-embed'),
    resources: resources.filter((r) => /vision|ort|stockfish|engine/i.test(r.name)),
    errorsOnPage: Array.from(document.querySelectorAll('body *')).filter((el) => /erreur|impossible|échec/i.test(el.textContent || '')).slice(0, 5).map((el) => el.textContent.trim().slice(0, 120)),
  };
})()`);
console.log(JSON.stringify(probe, null, 2));
console.log("CONSOLE ERRORS", JSON.stringify(errors.slice(-10), null, 2));
console.log("FAILED", JSON.stringify(failed.slice(-10), null, 2));
const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 74, captureBeyondViewport: false });
fs.writeFileSync("ios-production-bundle.jpeg", Buffer.from(shot.data, "base64"));
ws.close();
