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
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m.result);
    pending.delete(m.id);
  }
});
const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
const clickInDialog = (text) => evaluate(`(() => {
  const dialog = document.querySelector('[role=dialog]');
  if (!dialog) return false;
  const el = Array.from(dialog.querySelectorAll('button')).find((b) => (b.textContent || '').replace(/\\s+/g, ' ').includes(${JSON.stringify(text)}));
  if (!el) return false;
  el.click();
  return true;
})()`);
const modalProbe = `(() => {
  const d = document.querySelector('[role=dialog]');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const panel = d.querySelector('.modal-panel') ?? d.firstElementChild;
  const pr = panel?.getBoundingClientRect();
  const scrollables = Array.from(d.querySelectorAll('*')).filter((el) => {
    const s = getComputedStyle(el);
    return (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
  }).length;
  const overflowing = Array.from(d.querySelectorAll('*')).filter((el) => {
    const b = el.getBoundingClientRect();
    if (!(b.width > 0 && (b.right > innerWidth + 1 || b.left < -1))) return false;
    let p = el.parentElement;
    while (p) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'auto' || s.overflowX === 'scroll') return false;
      p = p.parentElement;
    }
    return true;
  }).slice(0, 8).map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 70), text: (el.textContent || '').trim().slice(0, 40), right: +el.getBoundingClientRect().right.toFixed(1) }));
  const nav = d.querySelector('[role=tablist]');
  const navStyle = nav ? { scrollWidth: nav.scrollWidth, clientWidth: nav.clientWidth, overflowX: getComputedStyle(nav).overflowX } : null;
  return {
    dialog: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1) },
    panel: pr ? { w: +pr.width.toFixed(1), h: +pr.height.toFixed(1), y: +pr.y.toFixed(1), bottom: +pr.bottom.toFixed(1) } : null,
    title: d.querySelector('h2, h3')?.textContent?.trim(),
    scrollables,
    overflowing,
    nav: navStyle,
  };
})()`;

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 2, mobile: true, screenWidth: 375, screenHeight: 667 });
await send("Page.navigate", { url: "http://localhost:5174/?ios=1" });
await sleep(6000);

const report = { settings: {}, guide: {}, fen: {}, errors: [] };

await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-settings'))`);
await sleep(700);
report.settings.open = await evaluate(modalProbe);
for (const tab of ["Coach & Elo", "Interface", "Données", "Erreurs de mes parties"]) {
  const clicked = await clickInDialog(tab);
  await sleep(350);
  report.settings[tab] = { clicked, probe: await evaluate(modalProbe) };
}
const settingsShot = await send("Page.captureScreenshot", { format: "jpeg", quality: 74, captureBeyondViewport: false });
fs.writeFileSync("ios-settings.jpeg", Buffer.from(settingsShot.data, "base64"));
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);
await sleep(400);

await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-guide'))`);
await sleep(700);
report.guide.open = await evaluate(modalProbe);
const guideShot = await send("Page.captureScreenshot", { format: "jpeg", quality: 74, captureBeyondViewport: false });
fs.writeFileSync("ios-guide.jpeg", Buffer.from(guideShot.data, "base64"));
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);
await sleep(400);

const fenOpened = await evaluate(`(() => {
  const el = document.querySelector('button[aria-label*="diter la position"], button[title*="diter la position"]');
  if (!el) return false;
  el.click();
  return true;
})()`);
await sleep(600);
report.fen = { opened: fenOpened, probe: await evaluate(modalProbe) };
const fenShot = await send("Page.captureScreenshot", { format: "jpeg", quality: 74, captureBeyondViewport: false });
fs.writeFileSync("ios-fen.jpeg", Buffer.from(fenShot.data, "base64"));

report.errors = errors;
console.log(JSON.stringify(report, null, 2));
ws.close();
