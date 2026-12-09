import { webkit, devices } from "playwright";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone SE"], viewport: { width: 375, height: 667 } });
const page = await context.newPage();
await page.goto("http://127.0.0.1:4174/?ios=1", { waitUntil: "load" });
await page.waitForSelector("main h1");
await page.waitForTimeout(800);

async function read(label) {
  await page.waitForTimeout(700);
  const data = await page.evaluate(() => {
    const panel = document.querySelector(".modal-panel");
    if (!panel) return null;
    const style = getComputedStyle(panel);
    const rect = panel.getBoundingClientRect();
    return {
      rect: { top: rect.top, bottom: rect.bottom, height: rect.height },
      transform: style.transform,
      translate: style.translate,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
      top: style.top,
      bottom: style.bottom,
      position: style.position,
      animationName: style.animationName,
      animationDuration: style.animationDuration,
      animationFillMode: style.animationFillMode,
      animationPlayState: style.animationPlayState,
      animations: panel.getAnimations().map((animation) => ({
        playState: animation.playState,
        currentTime: animation.currentTime,
        effect: animation.effect?.getComputedTiming(),
      })),
    };
  });
  console.log(label, JSON.stringify(data, null, 2));
}

await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-settings")));
await read("SETTINGS");
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:escape")));
await page.waitForTimeout(500);
await page.evaluate(() => window.dispatchEvent(new CustomEvent("chesscoach:open-guide")));
await read("GUIDE");
await browser.close();
