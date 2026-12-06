import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const chromePath = process.env.STUDIO_CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const profile = await mkdtemp(join(tmpdir(), "studio-capacity-layout-"));
const chrome = spawn(chromePath, ["--headless=new", "--disable-gpu", "--no-first-run",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
{ stdio: "ignore" });
let socket;
try {
  let portFile;
  for (let i = 0; i < 150 && !portFile; i++) {
    if (chrome.exitCode !== null && chrome.exitCode !== 0) throw new Error(`Chrome exited: ${chrome.exitCode}`);
    try { portFile = await readFile(join(profile, "DevToolsActivePort"), "utf8"); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      await delay(100);
    }
  }
  if (!portFile) throw new Error("Chrome did not expose a debugging endpoint.");
  const [port, browserPath] = portFile.trim().split(/\r?\n/);
  socket = new WebSocket(`ws://127.0.0.1:${port}${browserPath}`);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const target = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId: target.targetId, flatten: true });
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  const staticHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace("</head>", `<style>${css}</style></head>`);
  const expression = `(() => {
    document.open(); document.write(${JSON.stringify(staticHtml)}); document.close();
    const capacity = document.querySelector("#build-capacity");
    capacity.hidden = false;
    capacity.classList.add("over-limit");
    const meter = document.querySelector("#build-capacity-meter");
    meter.value = 4096;
    meter.setAttribute("aria-valuetext", "4,100 / 4,096 — Over limit");
    document.querySelector("#build-capacity-status").textContent = meter.getAttribute("aria-valuetext");
    const toolbar = document.querySelector(".toolbar").getBoundingClientRect();
    const controls = [...document.querySelectorAll(".toolbar button, .toolbar select, .toolbar input, #build-capacity")]
      .filter(element => element.getClientRects().length && !element.closest("dialog"))
      .map(element => {
        const rect = element.getBoundingClientRect();
        return { id: element.id || element.tagName, left: rect.left, right: rect.right,
          top: rect.top, bottom: rect.bottom };
      });
    const label = document.querySelector("#build-capacity-label");
    const dropdown = document.querySelector("#editor-tool");
    return { width: innerWidth, toolbar: { left: toolbar.left, right: toolbar.right, top: toolbar.top, bottom: toolbar.bottom },
      labelFits: label.scrollWidth <= label.clientWidth, label: label.textContent,
      fontSize: parseFloat(getComputedStyle(label).fontSize), meterHeight: meter.getBoundingClientRect().height,
      dropdownHeight: dropdown.getBoundingClientRect().height,
      visibleCapacityChildren: [...capacity.children].filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 2 && rect.height > 2;
      }).map(element => element.id), valueText: meter.getAttribute("aria-valuetext"), controls };
  })()`;
  for (const viewport of [1920, 882]) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: viewport, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  const result = await cdp("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  const { width, toolbar, controls, labelFits, label, fontSize, meterHeight, dropdownHeight,
    visibleCapacityChildren, valueText } = result.result.value;
  assert.equal(width, viewport);
  assert.ok(controls.some(control => control.id === "build-capacity"));
  assert.ok(labelFits, "capacity label is not clipped");
  assert.equal(label, "Build Capacity");
  assert.ok(fontSize > 13, "label is larger");
  assert.equal(meterHeight, dropdownHeight, "meter matches the toolbar dropdown height");
  assert.deepEqual(visibleCapacityChildren, ["build-capacity-label", "build-capacity-meter"]);
  assert.equal(valueText, "4,100 / 4,096 — Over limit");
  if (viewport === 882) assert.ok(new Set(controls.map(control => Math.round(control.top))).size > 1, "toolbar wraps onto multiple rows");
  for (const control of controls) {
    assert.ok(control.left >= toolbar.left && control.right <= toolbar.right &&
      control.top >= toolbar.top && control.bottom <= toolbar.bottom &&
      control.left >= 0 && control.right <= width, `${control.id} fits within the toolbar and viewport`);
  }
  for (const [index, control] of controls.entries()) {
    for (const other of controls.slice(index + 1)) {
      assert.ok(control.right <= other.left || other.right <= control.left ||
        control.bottom <= other.top || other.bottom <= control.top, `${control.id} does not overlap ${other.id}`);
    }
  }
  const accessibility = await cdp("Accessibility.getFullAXTree", {}, sessionId);
  const progress = accessibility.nodes.find(node => node.role?.value === "progressbar");
  assert.equal(progress?.name?.value, "Build Capacity");
  assert.equal(progress.description?.value, "4,100 / 4,096 — Over limit");
  console.log(`${viewport}px native Chrome layout: ${controls.length} visible controls fit; accessible meter name and value confirmed.`);
  }
  await cdp("Browser.close");
} finally {
  socket?.close();
  if (chrome.exitCode === null && chrome.signalCode === null) {
    chrome.kill("SIGTERM");
    await Promise.race([new Promise(resolve => chrome.once("exit", resolve)), delay(5000)]);
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
