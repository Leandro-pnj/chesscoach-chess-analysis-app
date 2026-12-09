import { webkit, devices } from "playwright";
import path from "node:path";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone SE"], viewport: { width: 375, height: 667 } });
const page = await context.newPage();
await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await page.waitForTimeout(900);
await page.screenshot({ path: "tools/audit-settings-375.png" });
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(500);

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-guide")));
await page.waitForTimeout(900);
await page.screenshot({ path: "tools/audit-guide-375.png" });
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(500);

await page.getByRole("button", { name: /Éditer la position/ }).first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: "tools/audit-fen-375.png" });
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(500);

await page.getByRole("tab", { name: /Photo/ }).click();
await page.locator('input[type="file"]').setInputFiles(path.resolve("tests/fixtures/real/chesscom-analysis-start.jpeg"));
await page.waitForFunction(() => {
  const modal = document.querySelector(".modal-panel");
  const input = Array.from(modal?.querySelectorAll("input") ?? []).find((item) => /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(item.value));
  return Boolean(input) && !(modal?.textContent ?? "").includes("Analyse de l'image");
}, null, { timeout: 90000 });
await page.waitForTimeout(700);
await page.screenshot({ path: "tools/audit-vision-375.png" });
await browser.close();
