import { webkit, devices } from "playwright";
import path from "node:path";

const bundle = "http://127.0.0.1:4174/?ios=1";
const fixture = path.resolve("tests/fixtures/real/chesscom-analysis-start.jpeg");

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));

await page.goto(bundle, { waitUntil: "load" });
await page.waitForSelector("main h1", { timeout: 30000 });
await page.waitForTimeout(2500);

const capabilities = await page.evaluate(() => ({
  secure: window.isSecureContext,
  crossOriginIsolated: window.crossOriginIsolated,
  sharedArrayBuffer: typeof SharedArrayBuffer,
  worker: typeof Worker,
  webAssembly: typeof WebAssembly,
  mediaDevices: typeof navigator.mediaDevices,
  getUserMedia: typeof navigator.mediaDevices?.getUserMedia,
  iosClass: document.documentElement.classList.contains("ios-embed"),
  localStorage: (() => {
    try {
      localStorage.setItem("chesscoach.probe", "1");
      return localStorage.getItem("chesscoach.probe") === "1";
    } catch {
      return false;
    }
  })(),
  viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
  heading: document.querySelector("main h1")?.textContent?.trim(),
}));
console.log("CAPABILITIES", JSON.stringify(capabilities, null, 2));

// Engine: click the primary "Analyser" button, then wait for a real search.
const analyser = page.locator("button", { hasText: /^Analyser/ }).first();
await analyser.click();
let analysis = null;
for (let attempt = 0; attempt < 45; attempt += 1) {
  await page.waitForTimeout(1000);
  analysis = await page.evaluate(() => {
    const text = document.querySelector("main")?.innerText ?? "";
    const depth = text.match(/à profondeur\s+(\d+)/i) ?? text.match(/Profondeur\s+(\d+)/);
    return {
      depth: depth ? Number(depth[1]) : null,
      hasEval: /évaluation/i.test(text),
      hasBest: /meilleur coup absolu/i.test(text),
      hasStop: /arrêter l'analyse|^stop$/im.test(text),
      engineError: /indisponible|erreur du moteur/i.test(text),
    };
  });
  if (analysis.depth && analysis.depth >= 8 && analysis.hasEval) break;
}
console.log("ANALYSIS", JSON.stringify(analysis, null, 2));

await page.screenshot({ path: "tools/webkit-analysis.png", fullPage: false });

// Vision: upload one of the real fixtures used by the unit tests.
await page.getByRole("tab", { name: /Photo/ }).click();
await page.locator('input[type="file"]').setInputFiles(fixture);
await page.waitForSelector("text=Reconnaissance d'échiquier", { timeout: 30000 });

let vision = null;
for (let attempt = 0; attempt < 90; attempt += 1) {
  await page.waitForTimeout(1000);
  vision = await page.evaluate(() => {
    const modal = Array.from(document.querySelectorAll('[role="dialog"], .modal-panel')).find((element) =>
      (element.textContent ?? "").includes("Reconnaissance d'échiquier")
    );
    if (!modal) return { open: false };
    const text = modal.textContent ?? "";
    const fenInput = Array.from(modal.querySelectorAll("input")).find((input) =>
      /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(input.value)
    );
    return {
      open: true,
      running: text.includes("Analyse de l'image"),
      confidence: text.match(/Confiance\s+([\d,\.]+)\s*%/)?.[1] ?? null,
      engine: text.match(/CNN|Gabarits/)?.[0] ?? null,
      error: text.match(/Position non reconnue|Reconnaissance impossible[^.]*/)?.[0] ?? null,
      fen: fenInput?.value ?? null,
      applyEnabled: !Array.from(modal.querySelectorAll("button"))
        .find((button) => (button.textContent ?? "").includes("Ouvrir dans l'analyseur"))
        ?.disabled,
    };
  });
  if (vision.open && vision.fen && !vision.running) break;
  if (vision.open && vision.error) break;
}
console.log("VISION", JSON.stringify(vision, null, 2));

await page.screenshot({ path: "tools/webkit-vision.png", fullPage: false });

// Apply the recognized position if it succeeded, then re-run analysis.
if (vision?.fen && vision.applyEnabled) {
  await page.getByRole("button", { name: /Ouvrir dans l'analyseur/ }).click();
  await page.waitForTimeout(2500);
  const applied = await page.evaluate(() => {
    const text = document.querySelector("main")?.innerText ?? "";
    return { recognizedSource: /Position reconnue/.test(text), heading: document.querySelector("main h1")?.textContent };
  });
  console.log("APPLIED", JSON.stringify(applied, null, 2));
}

console.log("CONSOLE_ERRORS", JSON.stringify(consoleErrors.slice(-10), null, 2));
console.log("PAGE_ERRORS", JSON.stringify(pageErrors.slice(-10), null, 2));

await browser.close();
