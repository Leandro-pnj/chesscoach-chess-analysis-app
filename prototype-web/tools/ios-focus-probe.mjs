const targets = await fetch("http://127.0.0.1:9223/json/list").then((r) => r.json());
const target = targets.find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await send("Runtime.enable");
await evaluate(`window.dispatchEvent(new CustomEvent('chesscoach:open-settings'))`);
await sleep(500);
const style = await evaluate(`(() => {
  const d = document.querySelector('[role=dialog]');
  const s = getComputedStyle(d);
  return {
    outline: s.outline, outlineColor: s.outlineColor, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth,
    border: s.border, borderColor: s.borderColor,
    active: document.activeElement === d,
    focusVisible: d.matches(':focus-visible'),
    activeTag: document.activeElement.tagName + '.' + document.activeElement.className,
  };
})()`);
console.log(JSON.stringify(style, null, 2));
ws.close();
