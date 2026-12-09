import { webkit, devices } from "playwright";
import path from "node:path";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");
await page.waitForTimeout(800);

async function audit(label) {
  await page.waitForTimeout(600);
  const result = await page.evaluate(() => {
    const panel = document.querySelector(".modal-panel");
    if (!panel) return { open: false };
    const rect = panel.getBoundingClientRect();
    const footer = panel.lastElementChild;
    const footerRect = footer?.getBoundingClientRect();
    const controls = Array.from(panel.querySelectorAll("button, input, textarea, select, a"))
      .map((element) => {
        const bounds = element.getBoundingClientRect();
        return {
          label: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 42),
          left: Math.round(bounds.left),
          right: Math.round(bounds.right),
          top: Math.round(bounds.top),
          bottom: Math.round(bounds.bottom),
        };
      });
    const clipped = controls.filter(
      (control) =>
        control.right > innerWidth + 1 ||
        control.left < -1 ||
        (control.bottom > innerHeight + 1 && control.top < innerHeight)
    );
    return {
      open: true,
      title: panel.querySelector("h2")?.textContent?.trim(),
      panel: {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        scrollWidth: panel.scrollWidth,
        clientWidth: panel.clientWidth,
      },
      footer: footerRect
        ? {
            top: Math.round(footerRect.top),
            bottom: Math.round(footerRect.bottom),
            height: Math.round(footerRect.height),
            buttonCount: footer?.querySelectorAll("button").length,
          }
        : null,
      viewport: { width: innerWidth, height: innerHeight },
      document: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
      clipped: clipped.slice(0, 12),
    };
  });
  console.log(label, JSON.stringify(result));
  await page.screenshot({ path: `tools/audit390-${label.toLowerCase()}.png` });
}

async function escape() {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
  await page.waitForTimeout(500);
}

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await audit("SETTINGS");
await escape();

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-guide")));
await audit("GUIDE");
await escape();

await page.getByRole("button", { name: /Éditer la position/ }).first().click();
await audit("FEN");
await escape();

await page.getByRole("tab", { name: /Photo/ }).click();
await page.locator('input[type="file"]').setInputFiles(path.resolve("tests/fixtures/real/chesscom-analysis-start.jpeg"));
await page.waitForSelector("text=Reconnaissance d'échiquier");
await page.waitForFunction(() => {
  const modal = document.querySelector(".modal-panel");
  const input = Array.from(modal?.querySelectorAll("input") ?? []).find((item) => /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(item.value));
  return Boolean(input) && !(modal?.textContent ?? "").includes("Analyse de l'image");
}, null, { timeout: 90000 });
await audit("VISION");

const visionButtons = await page.evaluate(() => {
  const panel = document.querySelector(".modal-panel");
  return Array.from(panel?.querySelectorAll("button") ?? [])
    .filter((button) => /Changer d'image|Relancer|Ouvrir dans/.test(button.textContent ?? ""))
    .map((button) => {
      const rect = button.getBoundingClientRect();
      return {
        text: (button.textContent ?? "").trim(),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
      };
    });
});
console.log("VISION_FOOTER_BUTTONS", JSON.stringify(visionButtons));
console.log("ERRORS", JSON.stringify(errors));
await browser.close();
