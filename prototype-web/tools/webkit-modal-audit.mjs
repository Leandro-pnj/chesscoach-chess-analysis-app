import { webkit, devices } from "playwright";
import path from "node:path";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone SE"], viewport: { width: 375, height: 667 } });
const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");

async function audit(label) {
  await page.waitForTimeout(450);
  const result = await page.evaluate(() => {
    const overlay = document.querySelector(".modal-overlay");
    const panel = overlay?.querySelector(".modal-panel");
    if (!overlay || !panel) return { open: false };
    const panelRect = panel.getBoundingClientRect();
    const outOfBounds = Array.from(panel.querySelectorAll("button, input, a"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          text: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
        };
      })
      .filter((rect) => rect.right > innerWidth + 1 || rect.left < -1);
    const footer = panel.lastElementChild?.getBoundingClientRect();
    return {
      open: true,
      title: panel.querySelector("h2")?.textContent,
      panel: {
        left: Math.round(panelRect.left),
        top: Math.round(panelRect.top),
        right: Math.round(panelRect.right),
        bottom: Math.round(panelRect.bottom),
        width: Math.round(panelRect.width),
        height: Math.round(panelRect.height),
        scrollWidth: panel.scrollWidth,
        clientWidth: panel.clientWidth,
      },
      footer: footer ? { top: Math.round(footer.top), bottom: Math.round(footer.bottom), height: Math.round(footer.height) } : null,
      documentWidth: { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth },
      outOfBounds: outOfBounds.slice(0, 20),
    };
  });
  console.log(label, JSON.stringify(result, null, 2));
}

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await audit("SETTINGS");
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(300);

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-guide")));
await audit("GUIDE");
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(300);

const fenButton = page.getByRole("button", { name: /Éditer la position/ }).first();
if (await fenButton.count()) {
  await fenButton.click();
  await audit("FEN");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
} else {
  console.log("FEN button not found");
}

// Vision modal at 375.
await page.getByRole("tab", { name: /Photo/ }).click();
await page.locator('input[type="file"]').setInputFiles(path.resolve("tests/fixtures/real/chesscom-analysis-start.jpeg"));
await page.waitForSelector("text=Reconnaissance d'échiquier");
await page.waitForFunction(() => {
  const modal = document.querySelector(".modal-panel");
  const input = Array.from(modal?.querySelectorAll("input") ?? []).find((item) => /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(item.value));
  return Boolean(input) && !(modal?.textContent ?? "").includes("Analyse de l'image");
}, null, { timeout: 90000 });
await audit("VISION");

console.log("ERRORS", JSON.stringify(errors));
await browser.close();
