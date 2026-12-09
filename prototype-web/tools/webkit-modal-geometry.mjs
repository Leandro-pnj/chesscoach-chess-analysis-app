import { webkit, devices } from "playwright";
import path from "node:path";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();
await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");

await page.getByRole("tab", { name: /Photo/ }).click();
await page.locator('input[type="file"]').setInputFiles(path.resolve("tests/fixtures/real/chesscom-analysis-start.jpeg"));
await page.waitForSelector("text=Reconnaissance d'échiquier");
await page.waitForFunction(() => {
  const modal = document.querySelector(".modal-panel");
  const input = Array.from(modal?.querySelectorAll("input") ?? []).find((item) => /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(item.value));
  const running = (modal?.textContent ?? "").includes("Analyse de l'image");
  return Boolean(input) && !running;
}, null, { timeout: 90000 });

const geometry = await page.evaluate(() => {
  const overlay = document.querySelector(".modal-overlay");
  const panel = overlay?.querySelector(".modal-panel");
  const footer = panel?.lastElementChild;
  const body = panel?.querySelector(".overflow-y-auto");
  const buttons = Array.from(panel?.querySelectorAll("button") ?? []).map((button) => {
    const rect = button.getBoundingClientRect();
    return { text: (button.textContent ?? "").trim().slice(0, 40), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });
  const measure = (element) => {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      overflowY: style.overflowY,
      alignItems: style.alignItems,
      maxHeight: style.maxHeight,
    };
  };
  const dvh = document.createElement("div");
  dvh.style.cssText = "position:fixed;height:100dvh;width:1px;top:0;left:0;visibility:hidden";
  document.body.appendChild(dvh);
  const dvhHeight = dvh.getBoundingClientRect().height;
  dvh.remove();
  return {
    innerHeight,
    visualViewport: window.visualViewport?.height,
    dvhHeight,
    scrollY,
    documentScrollWidth: document.documentElement.scrollWidth,
    documentClientWidth: document.documentElement.clientWidth,
    overlay: measure(overlay),
    panel: measure(panel),
    body: measure(body),
    footer: measure(footer),
    buttons,
    bodyScrollable: body ? body.scrollHeight > body.clientHeight : null,
  };
});
console.log(JSON.stringify(geometry, null, 2));
await browser.close();
