import fs from "node:fs";

const targets = await fetch("http://127.0.0.1:9223/json/list").then((r) => r.json());
const target = targets.find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));

let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.method === "Runtime.exceptionThrown") {
    errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? "exception");
  }
  if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
    errors.push(message.params.entry.text);
  }
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message.result);
    pending.delete(message.id);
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

async function clickText(text, selector = "button") {
  return evaluate(`(() => {
    const el = Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
      .find((node) => (node.textContent || "").replace(/\\s+/g, " ").trim().includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.scrollIntoView({ block: "center" });
    el.click();
    return true;
  })()`);
}

const probe = `(() => {
  const scroller = (el) => {
    let p = el.parentElement;
    while (p) {
      const s = getComputedStyle(p);
      if (s.overflowX === "auto" || s.overflowX === "scroll") return true;
      p = p.parentElement;
    }
    return false;
  };
  const nodes = Array.from(document.querySelectorAll("body *")).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !scroller(el);
  });
  const dialog = document.querySelector("[role=dialog]");
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1) };
  };
  return {
    heading: document.querySelector("main h1")?.textContent?.trim().slice(0, 60) ?? null,
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    main: (() => { const m = document.querySelector("main"); return m ? [m.scrollWidth, m.clientWidth, m.scrollHeight, m.clientHeight] : null; })(),
    unexpected: nodes.slice(0, 10).map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 90), text: (el.textContent || "").trim().slice(0, 60), right: +el.getBoundingClientRect().right.toFixed(1) })),
    dialog: rect(dialog),
    sheet: document.documentElement.classList.contains("ios-embed"),
  };
})()`;

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

const viewport = { width: 375, height: 667 };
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

const report = { views: {}, exercises: {}, modals: {}, errors: [] };

for (const view of ["analyse", "chesscom", "moteurs", "entrainement"]) {
  await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:navigate', { detail: ${JSON.stringify(view)} }))`);
  await sleep(1100);
  report.views[view] = await evaluate(probe);
}

const cards = await evaluate(`Array.from(document.querySelectorAll("main h2")).map((h) => h.textContent.trim())`);
report.cards = cards;

for (const name of cards) {
  const clicked = await clickText(name, "main h2");
  await sleep(1300);
  report.exercises[name] = await evaluate(probe);
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: false });
  fs.writeFileSync(`ios-exercise-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.jpeg`, Buffer.from(shot.data, "base64"));
  await clickText("Retour au menu");
  await sleep(500);
}

await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-settings'))`);
await sleep(800);
report.modals.settingsOpen = await evaluate(probe);
for (const tab of ["Coach & Elo", "Interface", "Données", "Erreurs de mes parties"]) {
  const ok = await clickText(tab);
  await sleep(350);
  report.modals[`settings-${tab}`] = { ok, ...(await evaluate(probe)) };
}
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);
await sleep(400);

await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-guide'))`);
await sleep(800);
report.modals.guide = await evaluate(probe);
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);
await sleep(400);

const falcon = await evaluate(`(() => {
  const el = document.querySelector('[aria-label^="diter la position"], [aria-label*="diter la position"]');
  if (!el) return false;
  el.click();
  return true;
})()`);
await sleep(700);
report.modals.fenEditor = { opened: falcon, ...(await evaluate(probe)) };
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:escape'))`);

report.errors = errors.slice(-20);
console.log(JSON.stringify(report, null, 2));
ws.close();
