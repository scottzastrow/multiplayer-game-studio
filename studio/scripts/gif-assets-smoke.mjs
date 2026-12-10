import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { register } from "node:module";
import { relative, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { backup, DatabaseSync } from "node:sqlite";
import { oneWingbeat } from "../../games/generic-grid-v1/src/flap-animation.js";
import { exerciseHeat } from "./heat-field-smoke.mjs";
import { exerciseCrownedRock } from "./crowned-rock-smoke.mjs";
import { exerciseScrollingBackground } from "./scrolling-background-smoke.mjs";
import { exerciseTilePaint } from "./tile-paint-smoke.mjs";
import { exerciseSkyriders } from "./skyriders-workspace-smoke.mjs";
import { exercisePlayerLives } from "./player-lives-smoke.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const directory = await mkdtemp(resolve(root, "studio", "data", "gif-smoke-"));
const children = [];
const pending = new Map();
const errors = [];
const evidence = {};
let socket;
let sessionId;
let sequence = 0;
let fullWingbeatId, fullWingbeat;
const liveOrigin = process.env.STUDIO_LIVE_ORIGIN;
const idleProject = process.env.STUDIO_GIF_IDLE_PROJECT;
const screenshotDirectory = process.env.STUDIO_PNG_EVIDENCE_DIR
  ? resolve(process.env.STUDIO_PNG_EVIDENCE_DIR) : null;

async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  await new Promise((ok, fail) => server.close(error => error ? fail(error) : ok()));
  return port;
}
function start(file, args, env = {}) {
  let output = "";
  const child = spawn(file, args, {
    cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", data => { output += data; });
  child.stderr.on("data", data => { output += data; });
  child.on("error", error => { output += error.message; });
  children.push(child);
  return { child, output: () => output };
}
async function ready(url, service) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (service.child.exitCode !== null) throw new Error(service.output());
    try { if ((await fetch(url)).ok) return; }
    catch (error) { if (error.cause?.code !== "ECONNREFUSED") throw error; }
    await delay(100);
  }
  throw new Error(`Not ready: ${url}\n${service.output()}`);
}
function cdp(method, params = {}, session = sessionId) {
  return new Promise((resolvePromise, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(
      `CDP timeout: ${method} ${params.expression ?? ""}\n${JSON.stringify(errors)}`)); }, 15000);
    pending.set(id, { resolve: resolvePromise, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
}
async function evaluate(expression) {
  const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "Browser evaluation failed.");
  return result.result.value;
}
async function captureElement(selector, fileName) {
  if (!screenshotDirectory) return null;
  const clip = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing screenshot target: " + ${JSON.stringify(selector)});
    const rect = element.getBoundingClientRect();
    return {x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1};
  })()`);
  const { data } = await cdp("Page.captureScreenshot", { format: "png", clip });
  await mkdir(screenshotDirectory, { recursive: true });
  const path = resolve(screenshotDirectory, fileName);
  await writeFile(path, Buffer.from(data, "base64"));
  return path;
}
async function waitFor(expression) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`Browser condition timed out: ${expression}\n${await evaluate('document.querySelector("#status")?.textContent')}`);
}
async function click(selector) {
  const point = await evaluate(`(async () => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.disabled) throw new Error("Missing/disabled control: " + ${JSON.stringify(selector)});
    element.scrollIntoView({block: "center"});
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = element.getBoundingClientRect();
    const point = {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2};
    if (!element.contains(document.elementFromPoint(point.x, point.y)))
      throw new Error("Control is obscured: " + ${JSON.stringify(selector)});
    return point;
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
  await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
}
async function setValue(selector, value) {
  await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    element.value = ${JSON.stringify(value)};
    element.dispatchEvent(new Event("change", {bubbles: true}));
  })()`);
}
async function selectFile(path) {
  const document = await cdp("DOM.getDocument");
  const input = await cdp("DOM.querySelector", { nodeId: document.root.nodeId, selector: "#asset-import-file" });
  await cdp("DOM.setFileInputFiles", { nodeId: input.nodeId, files: [path] });
  await waitFor(`!document.querySelector("#asset-import-preview").hidden ||
    document.querySelector("#asset-import-message").textContent.startsWith("Could not")`);
  assert.equal(await evaluate('document.querySelector("#asset-import-preview").hidden'), false,
    await evaluate('document.querySelector("#asset-import-message").textContent'));
  await evaluate('document.querySelector("#asset-preview-images img").decode()');
}
async function load(origin) {
  await cdp("Page.navigate", { url: origin });
  await waitFor(`Number(document.querySelector("#map-canvas")?.dataset.objectCount) > 0 ||
    document.querySelector("#status")?.textContent.startsWith("Could not open")`);
  assert.doesNotMatch(await evaluate('document.querySelector("#status").textContent'), /Could not open/);
}
async function liveSnapshot() {
  const projects = await (await fetch(`${liveOrigin}/api/projects`)).json();
  const snapshot = { projects, sections: {}, assets: {} };
  for (const map of projects.maps) {
    snapshot.sections[`${map.projectId}/${map.mapId}`] = await (await fetch(
      `${liveOrigin}/api/projects/${map.projectId}/levels/${map.mapId}/sections`)).json();
    if (!snapshot.assets[map.projectId]) {
      snapshot.assets[map.projectId] = await (await fetch(`${liveOrigin}/api/projects/${map.projectId}/assets`)).json();
    }
  }
  return snapshot;
}
async function controls() {
  await click("#player-settings");
  const result = await evaluate(`({
    ambient: !document.querySelector("#level-ambient-control").hidden,
    sprites: !document.querySelector("#generic-player-sprites").hidden,
    idleDisabled: document.querySelector("#player-sprite-idle").disabled,
    walkDisabled: document.querySelector("#player-sprite-walk").disabled
  })`);
  await click("#player-settings-close");
  return result;
}
async function visibleGifFrames(selector) {
  const frames = new Set();
  for (let i = 0; i < 16; i++) {
    const clip = await evaluate(`(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1};
    })()`);
    frames.add((await cdp("Page.captureScreenshot", { format: "png", clip })).data);
    if (frames.size > 1) break;
    await delay(29 + i * 7);
  }
  assert.ok(frames.size > 1, `${selector} visibly advances GIF frames in browser screenshots`);
  return frames.size;
}
async function exercisePlay(label, sample = { x: -0.5, y: -0.5, rgba: [255, 0, 0, 255] }) {
  await click("#play");
  await waitFor('document.querySelector("#studio").dataset.playState === "playing" || !document.querySelector("#play-error").hidden');
  assert.equal(await evaluate('document.querySelector("#studio").dataset.playState'), "playing",
    await evaluate('document.querySelector("#play-error").textContent'));
  const position = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
  const idlePixel = (mirrored = false) => evaluate(`(() => {
    const canvas = document.querySelector("#play-host canvas");
    const ctx = canvas.getContext("2d");
    const position = JSON.parse(canvas.dataset.position);
    const point = ctx.getTransform().transformPoint(new DOMPoint(
      position.x + ${sample.x * (mirrored ? -1 : 1)}, position.y + ${sample.y}));
    return [...ctx.getImageData(Math.floor(point.x), Math.floor(point.y), 1, 1).data];
  })()`);
  await delay(150);
  const idle = await idlePixel();
  assert.deepEqual(idle, sample.rgba, "the standing PNG is drawn on the actual Play canvas");
  const start = await position();
  await click("#play-host canvas");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await waitFor('document.querySelector("#play-host img")?.style.transform === "none"');
  await delay(160);
  const left = await position();
  assert.ok(left.x < start.x, "left input moves the player left");
  await evaluate('document.querySelector("#play-host img").decode()');
  if (sample.walkSource) assert.equal(await evaluate('document.querySelector("#play-host img").src'),
    sample.walkSource, "the preview uses the selected player's Walk GIF");
  const frames = await visibleGifFrames("#play-host img");
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await waitFor('!document.querySelector("#play-host img")');
  await delay(100);
  assert.deepEqual(await idlePixel(), idle, "stopping after left shows unmirrored Idle");
  if (label !== "existingProjectPlay") assert.notDeepEqual(await idlePixel(true), idle,
    "the asymmetric Idle fixture distinguishes mirrored from unmirrored pixels");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await waitFor('document.querySelector("#play-host img")?.style.transform === "none"');
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await waitFor('document.querySelector("#play-host img")?.style.transform === "scaleX(-1)"');
  const rightStart = await position();
  await delay(160);
  const right = await position();
  assert.ok(right.x > rightStart.x, "right input moves the player right");
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await waitFor('!document.querySelector("#play-host img")');
  await delay(100);
  assert.deepEqual(await idlePixel(true), idle, "stopping after right keeps Idle mirrored");
  if (label !== "existingProjectPlay") assert.notDeepEqual(await idlePixel(), idle,
    "right-facing Idle does not revert to the unmirrored fixture");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await waitFor('document.querySelector("#play-host img")?.style.transform === "scaleX(-1)"');
  await delay(100);
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await waitFor('!document.querySelector("#play-host img")');
  await delay(100);
  const stopped = await position();
  await delay(160);
  assert.deepEqual(await position(), stopped, "release stops movement");
  assert.deepEqual(await idlePixel(true), idle, "vertical movement and stop retain right-facing Idle");
  await click("#stop");
  await waitFor('document.querySelector("#studio").dataset.playState === "idle"');
  assert.equal(await evaluate('document.querySelector("#play-host img")'), null);
  evidence[label] = { start, left, right, stopped, visibleGifFrames: frames, idlePixel: idle,
    leftStopUnmirrored: true, rightStopMirrored: true, verticalRetainsFacing: true };
}

async function existingIdle(origin) {
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(map => map.projectId === idleProject && map.model === "generic-grid-v1");
  assert.ok(map, "the disposable database contains the requested Generic Grid project");
  const assetsUrl = `${origin}/api/projects/${idleProject}/assets`;
  const { assets } = await (await fetch(assetsUrl)).json();
  const idle = assets.find(asset => asset.name === process.env.STUDIO_GIF_IDLE_ASSET && asset.format === "png");
  assert.ok(idle, "the requested PNG is already imported; no reimport or category change");
  const mapUrl = `${origin}/api/projects/${idleProject}/maps/${map.mapId}`;
  const before = await (await fetch(mapUrl)).json();
  assert.ok(before.document.playerSprites?.walk, "the saved level already has a Walk assignment");
  await click("#open-game");
  const entry = `.open-entry[data-project-id="${idleProject}"] input`;
  await waitFor(`!!document.querySelector(${JSON.stringify(entry)})`);
  await click(entry);
  await click("#open-selected");
  await waitFor('!document.querySelector("#open-dialog").open');
  await click("#player-settings");
  assert.equal(await evaluate('document.querySelector("#player-sprite-walk").value'),
    before.document.playerSprites.walk);
  assert.ok(await evaluate(`Array.from(document.querySelector("#player-sprite-idle").options)
    .some(option => option.value === ${JSON.stringify(idle.assetId)} && option.textContent === ${JSON.stringify(idle.name)})`));
  await setValue("#player-sprite-idle", idle.assetId);
  assert.equal(await evaluate('document.querySelector("#player-sprite-walk").value'),
    before.document.playerSprites.walk, "selecting Idle preserves Walk in the editor");
  await click("#player-settings-close");
  if (!await evaluate('document.querySelector("#save").disabled')) {
    await click("#save");
    await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && document.querySelector("#save").disabled');
  }
  const saved = await (await fetch(mapUrl)).json();
  assert.deepEqual(saved.document, { ...before.document,
    playerSprites: { ...before.document.playerSprites, idle: idle.assetId } },
  "only Idle changes in the saved document");
  assert.deepEqual((await (await fetch(assetsUrl)).json()).assets, assets, "import records and categories are unchanged");
  await evaluate("window.gifReloadToken = true");
  await cdp("Page.reload");
  await waitFor(`!window.gifReloadToken && document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)}) &&
    !document.querySelector("#play").disabled`);
  await click("#player-settings");
  const assignments = await evaluate(`({
    idle: document.querySelector("#player-sprite-idle").value,
    walk: document.querySelector("#player-sprite-walk").value,
    ${Object.hasOwn(saved.document.playerSprites, "flap") ? 'flap: document.querySelector("#player-sprite-flap").value || null,' : ""}
    ${Object.hasOwn(saved.document.playerSprites, "airIdle") ? 'airIdle: document.querySelector("#player-sprite-air-idle").value || null,' : ""}
  })`);
  assert.deepEqual(assignments, saved.document.playerSprites, "reopen restores all existing artwork assignments");
  if (saved.document.movementMode === "side-view" && saved.document.playerSprites.flap) {
    const response = await fetch(`${assetsUrl}/${saved.document.playerSprites.flap}`);
    assert.equal(response.status, 200);
    fullWingbeat = oneWingbeat(`data:image/gif;base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`);
    fullWingbeatId = saved.document.playerSprites.flap;
    await click("#player-settings-close");
    await exerciseWingbeatControls("joustKeyboardInCycleLift", "keyboard-only");
    await exerciseWingbeatControls("joustMouseInCycleLift", "keyboard-mouse");
    await exerciseBumpSettings(mapUrl);
    await click("#player-settings");
  }
  if (saved.document.movementMode === "side-view") {
    await setValue("#generic-movement-mode", "top-down");
  }
  await click("#player-settings-close");
  if (saved.document.movementMode === "side-view") {
    await click("#save");
    await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && !document.querySelector("#play").disabled');
  }
  const sample = await evaluate(`(async () => {
    const image = new Image();
    image.src = ${JSON.stringify(`${assetsUrl}/${idle.assetId}`)};
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      const offset = (y * canvas.width + x) * 4;
      if (pixels[offset + 3] === 255) return {
        x: x - canvas.width / 2 + 0.5, y: y - canvas.height / 2 + 0.5,
        rgba: Array.from(pixels.slice(offset, offset + 4))
      };
    }
    throw new Error("The Idle acceptance fixture needs an opaque pixel.");
  })()`);
  await exercisePlay("existingProjectPlay", sample);
  evidence.existingIdle = { name: idle.name, category: idle.category, assignments, originalWalk: before.document.playerSprites.walk };
}

async function exerciseFlap(label, airColor, groundColor) {
  const state = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState)');
  const position = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
  const until = expression => evaluate(`new Promise(resolve => {
    const deadline = performance.now() + 12000;
    function check() {
      if (${expression}) resolve(true);
      else if (performance.now() > deadline) resolve(false);
      else requestAnimationFrame(check);
    } check();
  })`).then(async result => assert.ok(result, result ? expression : `${expression}\n${await evaluate(`JSON.stringify({
    position: document.querySelector("#play-host canvas").dataset.position,
    state: document.querySelector("#play-host canvas").dataset.playerState,
    animation: document.querySelector("#play-host img")?.dataset.animation,
    focus: document.activeElement?.tagName
  })`)}`));
  const ticks = async count => {
    const tick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
    await until(`Number(document.querySelector("#play-host canvas").dataset.tick) >= ${tick + count}`);
  };
  const space = (type, repeat = false) => cdp("Input.dispatchKeyEvent", {
    type, key: " ", code: "Space", windowsVirtualKeyCode: 32, autoRepeat: repeat
  });
  const tap = async () => { await space("keyDown"); await space("keyUp"); };
  const arrow = (type, direction) => cdp("Input.dispatchKeyEvent", {
    type, key: `Arrow${direction}`, code: `Arrow${direction}`, windowsVirtualKeyCode: direction === "Right" ? 39 : 37
  });
  const poseCheck = color => `(() => {
    const canvas = document.querySelector("#play-host canvas");
    const state = JSON.parse(canvas.dataset.playerState), position = JSON.parse(canvas.dataset.position);
    const ctx = canvas.getContext("2d");
    const point = ctx.getTransform().transformPoint(new DOMPoint(
      position.x + (state.facing === "east" ? 0.5 : -0.5), position.y - 0.5));
    const pixel = [...ctx.getImageData(Math.floor(point.x), Math.floor(point.y), 1, 1).data];
    return JSON.stringify(pixel) === ${JSON.stringify(JSON.stringify(color))};
  })()`;
  async function settings(budget) {
    await click("#player-settings");
    await setValue("#player-control-mode", "keyboard-only");
    await setValue("#generic-movement-mode", "side-view");
    await setValue("#generic-jumps", budget);
    if (budget === "fixed") await setValue("#generic-jump-count", "3");
    await click("#player-settings-close");
  }
  async function start() {
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
    await click("#play-host canvas");
    await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
    assert.ok(Math.abs((await position()).y - 1080) < 0.1, "the preview lands on the test platform");
  }
  await settings("one");
  await start();
  const floor = (await position()).y;
  await space("keyDown");
  await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).flapCount === 1');
  await until('document.querySelector("#play-host img")?.dataset.animation === "flap"');
  await evaluate('document.querySelector("#play-host img").decode()');
  const oneShot = await evaluate(`(async () => {
    const response = await fetch(document.querySelector("#play-host img").src);
    return { type: response.headers.get("content-type"),
      loops: new TextDecoder().decode(await response.arrayBuffer()).includes("NETSCAPE2.0") };
  })()`);
  assert.equal(oneShot.type, "image/gif");
  assert.equal(oneShot.loops, false);
  assert.ok((await position()).y < floor, "one Space press boosts upward");
  await arrow("keyDown", "Right");
  await until(`!document.querySelector("#play-host img") &&
    !JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded && ${poseCheck(airColor)}`);
  assert.equal((await state()).moving, true, "soaring pose takes priority over horizontal Walk");
  await arrow("keyUp", "Right");
  await space("keyDown", true);
  await ticks(75);
  assert.equal((await state()).flapCount, 1, "holding Space does not jump again after landing");
  assert.equal((await state()).grounded, true);
  assert.equal((await state()).jumpsUsed, 0);
  assert.equal(await evaluate(poseCheck(groundColor)), true, "landing restores the grounded Idle PNG");
  assert.equal(await evaluate('!!document.querySelector("#play-host img[data-animation=flap]")'), false,
    "one wingbeat ends instead of looping");
  await space("keyUp");
  await tap();
  await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).flapCount === 2');
  await click("#stop");
  await settings("fixed");
  await start();
  for (let i = 0; i < 3; i++) {
    if (i) await until('!document.querySelector("#play-host img[data-animation=flap]")');
    await tap(); await ticks(2);
  }
  assert.equal((await state()).flapCount, 3);
  const animation = await evaluate('document.querySelector("#play-host img")?.src');
  await tap(); await ticks(1);
  assert.equal((await state()).flapCount, 3, "finite jumps run out");
  assert.equal(await evaluate('document.querySelector("#play-host img")?.src'), animation,
    "a rejected press does not restart the wingbeat");
  await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
  assert.equal((await state()).jumpsUsed, 0);
  await click("#stop");
  await start();
  await arrow("keyDown", "Right");
  const ledge = await evaluate(`new Promise(resolve => {
    const deadline = performance.now() + 10000;
    function check() {
      const state = JSON.parse(document.querySelector("#play-host canvas").dataset.playerState);
      if (!state.grounded) resolve({ ...state, airPose: ${poseCheck(airColor)},
        hasAnimation: !!document.querySelector("#play-host img") });
      else if (performance.now() > deadline) resolve(null);
      else requestAnimationFrame(check);
    } check();
  })`);
  assert.ok(ledge, "walk off the authored platform");
  assert.equal(ledge.flapCount, 0, "walk off without any flap");
  assert.equal(ledge.moving, true);
  assert.equal(ledge.facing, "east");
  assert.equal(ledge.airPose, true, "the first airborne rendered frame uses mirrored Air Idle");
  assert.equal(ledge.hasAnimation, false, "Walk disappears on the first airborne rendered frame");
  await ticks(8);
  await arrow("keyUp", "Right");
  await arrow("keyDown", "Left");
  await until(`JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).facing === "west" &&
    ${poseCheck(airColor)}`);
  await arrow("keyUp", "Left");
  await click("#stop");
  await settings("unlimited");
  const cadence = {};
  for (const [name, interval] of [["descend", 24], ["hold", 14], ["climb", 8]]) {
    await start();
    // Gain clearance, then begin each cadence while falling at about half a boost.
    for (let i = 0; i < 10; i++) { await tap(); await ticks(10); }
    await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).velocityY >= 2.4');
    const before = (await position()).y;
    if (name === "hold") {
      const startTick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
      while (await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)') < startTick + 112) {
        const offset = (await position()).y - before;
        const threshold = Math.max(0.5, Math.min(4.5, 2.5 - offset * 0.08));
        if ((await state()).velocityY >= threshold) await tap();
        await ticks(1);
      }
    } else if (name === "climb") {
      const startTick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
      while (await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)') < startTick + 112) {
        await until('!document.querySelector("#play-host img[data-animation=flap]")');
        await tap(); await ticks(1);
      }
    } else for (let tick = 0; tick < 112; tick += interval) {
      await tap(); await ticks(Math.min(interval, 112 - tick));
    }
    cadence[name] = (await position()).y - before;
    await click("#stop");
  }
  assert.ok(cadence.descend > 100, JSON.stringify(cadence));
  assert.ok(Math.abs(cadence.hold) < 30, JSON.stringify(cadence));
  assert.ok(cadence.climb < -100, JSON.stringify(cadence));
  evidence[label] = { singleTapLands: true, heldSpaceDoesNotRepeat: true, oneWingbeat: true,
    finiteJumpsExhaustAndReset: true, flapSoarLand: true, walkOffLedgeImmediate: true,
    airIdleMirrorsBothDirections: true, cadence };
  await click("#player-settings");
  await setValue("#generic-movement-mode", "top-down");
  await click("#player-settings-close");
}

async function exercisePngCollider(origin) {
  const selectObject = async id => {
    const selector = `[data-object-id="${id}"]`;
    if (!await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) {
      await click('#object-tree details[data-layer="props"] summary');
      await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`);
    }
    await click(selector);
  };
  await click("#new-game");
  await setValue("#new-name", "PNG collider browser fixture");
  await setValue("#new-author", "Disposable test");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  const png = await evaluate(`(() => {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const ctx = c.getContext("2d"); ctx.fillStyle = "#8b6653";
    ctx.fillRect(32, 32, 192, 64); ctx.fillStyle = "#ffffff"; ctx.fillRect(32, 32, 192, 2);
    ctx.fillStyle = "#6b5142"; ctx.fillRect(128, 16, 48, 48);
    return c.toDataURL("image/png").split(",")[1];
  })()`);
  const path = resolve(directory, "padded-platform.png");
  await writeFile(path, Buffer.from(png, "base64"));
  await click("#import-assets");
  await selectFile(path);
  assert.equal(await evaluate(`(() => {
    const item = document.querySelector(".asset-preview-item");
    const filename = item.querySelector("strong");
    return filename.textContent === "padded-platform.png" &&
      item.querySelector("img").getBoundingClientRect().right < filename.getBoundingClientRect().left;
  })()`), true, "Import preview shows the image to the left of its filename");
  assert.equal(await evaluate('document.querySelector("#asset-import-collision").value'), "decorative");
  await setValue("#asset-import-collision", "solid");
  await evaluate(`document.querySelector("#asset-collider-preview").scrollIntoView({ block: "center" });
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  const dragPreview = async (x, y, dx, dy) => {
    const point = await evaluate(`(() => {
    const r = document.querySelector("#asset-collider-preview").getBoundingClientRect();
    return { x: r.x + ${x} * r.width / 256, y: r.y + ${y} * r.height / 128, unit: r.width / 256 };
  })()`);
    assert.equal(await evaluate(`document.elementFromPoint(${point.x}, ${point.y})?.id`), "asset-collider-preview",
      "native drag point must be on visible canvas");
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x + dx * point.unit,
      y: point.y + dy * point.unit, buttons: 1 });
    await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x + dx * point.unit,
      y: point.y + dy * point.unit, button: "left", buttons: 0 });
  };
  await dragPreview(1, 64, 32, 0);
  await dragPreview(255, 64, -32, 0);
  await dragPreview(128, 1, 0, 32);
  await dragPreview(128, 127, 0, -32);
  await dragPreview(128, 64, 8, 0);
  await dragPreview(136, 64, -8, 0);
  assert.equal(await evaluate('document.querySelector("#asset-import-collider-fields") === null'), true,
    "import preview has no numeric collider controls");
  await setValue("#asset-import-name", "Padded rock test");
  await setValue("#asset-import-author", "Disposable canvas fixture");
  await setValue("#asset-import-source", "Generated test PNG; not user artwork");
  await click("#asset-import-submit");
  await waitFor('!document.querySelector("#asset-import-dialog").open');
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.name === "PNG collider browser fixture");
  const mapUrl = `${origin}/api/projects/${map.projectId}/maps/${map.mapId}`;
  const assetsUrl = `${origin}/api/projects/${map.projectId}/assets`;
  const assets = (await (await fetch(assetsUrl)).json()).assets;
  const asset = assets.find(row => row.name === "Padded rock test");
  const rect = { x: 32, y: 32, width: 192, height: 64 };
  assert.deepEqual(asset.collision, rect, "import persists asset default");
  await click(`.asset-card[data-asset-id="${asset.assetId}"]`);
  const placementPoint = await evaluate(`(() => {
    window.__studioTest.setView({ zoom: 0.5, cameraX: 384, cameraY: 640 });
    return window.__studioTest.worldToClient(1024, 1152);
  })()`);
  assert.equal(await evaluate(`document.elementFromPoint(${placementPoint.x}, ${placementPoint.y})?.id`), "map-canvas");
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...placementPoint });
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...placementPoint, button: "left", buttons: 1, clickCount: 1 });
  await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...placementPoint, button: "left", buttons: 0, clickCount: 1 });
  await waitFor('!document.querySelector("#save").disabled');
  await setValue("#editor-tool", "select"); await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  const placed = (await (await fetch(mapUrl)).json()).document.objects.find(row => row.assetId === asset.assetId);
  assert.ok(placed, "native Paint placement creates imported artwork");
  assert.deepEqual(placed.collision, rect, "native placement inherits asset default");
  await selectObject(placed.id);
  await waitFor('!document.querySelector("#object-inspector").hidden');
  assert.equal(await evaluate('document.querySelector("#object-collision").checked'), true);
  assert.equal(await evaluate('document.querySelector("#object-collider-y").value'), "32");
  const objectId = await evaluate('document.querySelector("#object-id").value');
  await setValue("#object-x", "896"); await setValue("#object-y", "1152");
  const dragMap = async (from, to) => {
    const start = await evaluate(`window.__studioTest.worldToClient(${from.x}, ${from.y})`);
    const end = await evaluate(`window.__studioTest.worldToClient(${to.x}, ${to.y})`);
    assert.equal(await evaluate(`document.elementFromPoint(${start.x}, ${start.y})?.id`), "map-canvas",
      `map drag starts on the canvas at ${JSON.stringify({ from, start })}`);
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...start });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...end, buttons: 1 });
    await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", buttons: 0 });
  };
  await dragMap({ x: 1152, y: 1280 }, { x: 1280, y: 1344 });
  let handleResize = await evaluate(`window.__studioTest.document().objects.find(row => row.id === ${JSON.stringify(objectId)})`);
  assert.deepEqual(handleResize.size, { width: 384, height: 192 }, "map corner handle resizes artwork proportionally");
  assert.deepEqual(handleResize.collision, { x: 48, y: 48, width: 288, height: 96 },
    "map handle scales the attached collider and offset");
  await click("#undo");
  handleResize = await evaluate(`window.__studioTest.document().objects.find(row => row.id === ${JSON.stringify(objectId)})`);
  assert.equal(handleResize.size, undefined, "one Undo restores the prior artwork size");
  assert.deepEqual(handleResize.collision, rect, "one Undo restores the attached collider");
  await setValue("#object-collider-width", "160");
  await setValue("#object-collider-y", "40");
  await setValue("#object-width", "512"); await setValue("#object-height", "256");
  assert.equal(await evaluate('document.querySelector("#object-collider-width").value'), "320");
  assert.equal(await evaluate('document.querySelector("#object-collider-y").value'), "80");
  await click("#duplicate-selection");
  assert.notEqual(await evaluate('document.querySelector("#object-id").value'), objectId);
  assert.equal(await evaluate('document.querySelector("#object-collider-width").value'), "320");
  await click("#delete-object");
  await selectObject(objectId);
  await setValue("#object-width", "256"); await setValue("#object-height", "128");
  await setValue("#object-collider-width", "192"); await setValue("#object-collider-y", "32");
  await click("#duplicate-selection");
  const decorativeId = await evaluate('document.querySelector("#object-id").value');
  assert.notEqual(decorativeId, objectId, "second duplicate selects a separate Decorative copy");
  await click("#object-collision");
  await setValue("#object-x", "1312"); await setValue("#object-y", "1152");
  await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  let saved = (await (await fetch(mapUrl)).json()).document;
  assert.equal(saved.objects.filter(row => row.assetId === asset.assetId).length, 2, "delete removes artwork and attached collider");
  assert.deepEqual(saved.objects.find(row => row.id === objectId).collision, rect);
  assert.equal(saved.objects.find(row => row.id === decorativeId).collision, null);
  assert.deepEqual((await (await fetch(assetsUrl)).json()).assets.find(row => row.assetId === asset.assetId).collision,
    rect, "Inspector overrides never mutate default");
  await evaluate("window.pngReloadToken = true"); await cdp("Page.reload");
  await waitFor('!window.pngReloadToken && document.querySelector("#play") && !document.querySelector("#play").disabled');
  await selectObject(objectId);
  assert.equal(await evaluate('document.querySelector("#object-collider-y").value'), "32", "reopen restores placement rectangle");
  const exported = await fetch(`${origin}/api/projects/${map.projectId}/export-game`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "PNG collision test", version: "1.0.0", author: "Fixture" }) });
  assert.equal(exported.status, 200, "supported top-down single-section PNG level exports");
  register("./public-runtime-loader.mjs", import.meta.url);
  const { unzipSync } = await import("fflate");
  const files = unzipSync(new Uint8Array(await exported.arrayBuffer()));
  const campaignEntry = Object.entries(files).find(([name]) => name.endsWith("campaign.json"));
  assert.ok(campaignEntry);
  const campaign = JSON.parse(Buffer.from(campaignEntry[1]).toString("utf8"));
  const shapes = campaign.levels[0].map.sections[0].map;
  assert.ok(shapes.collisions.some(row => row.shape.width === 192 && row.shape.height === 64));
  if (idleProject) {
    const sourceMap = maps.find(row => row.projectId === idleProject);
    assert.ok(sourceMap, "source rider project exists in the disposable backup");
    const source = await (await fetch(`${origin}/api/projects/${idleProject}/maps/${sourceMap.mapId}`)).json();
    const sourceAssets = (await (await fetch(`${origin}/api/projects/${idleProject}/assets`)).json()).assets;
    const rider = sourceAssets.find(row => row.assetId === source.document.playerSprites.idle);
    assert.ok(rider, "Joust has saved Idle artwork");
    const image = await fetch(`${origin}/api/projects/${idleProject}/assets/${rider.assetId}`);
    assert.equal(image.status, 200);
    const riderPath = resolve(directory, "disposable-rider.png");
    await writeFile(riderPath, Buffer.from(await image.arrayBuffer()));
    await click("#import-assets"); await selectFile(riderPath);
    await setValue("#asset-import-name", "Disposable rider copy");
    await setValue("#asset-import-category", "character");
    await setValue("#asset-import-author", rider.author); await setValue("#asset-import-source", rider.source);
    await click("#asset-import-submit"); await waitFor('!document.querySelector("#asset-import-dialog").open');
    await click("#player-settings");
    await setValue("#player-sprite-idle", rider.assetId);
    await click("#player-settings-close"); await click("#save");
    await waitFor('document.querySelector("#save").disabled');
    evidence.riderSource = { projectId: idleProject, assetId: rider.assetId, disposableCopy: true };
  }
  const results = [];
  const reload = async () => {
    await evaluate("window.pngReloadToken = true"); await cdp("Page.reload");
    await waitFor('!window.pngReloadToken && document.querySelector("#play") && !document.querySelector("#play").disabled');
  };
  const writeDesign = async document => {
    const url = `${origin}/api/projects/${map.projectId}/levels/${map.mapId}/sections`;
    const current = await (await fetch(url)).json();
    const response = await fetch(url, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ operationId: `png-${crypto.randomUUID()}`, revision: current.revision,
        sections: current.sections.map(section => ({ sectionId: section.sectionId, revision: section.revision,
          document: section.mapId === map.mapId ? document : section.document })),
        archivedSections: current.archivedSections ?? [] }) });
    assert.equal(response.status, 200, await response.text()); await reload();
  };
  const waitTicks = count => evaluate(`new Promise(resolve => {
    const start = Number(document.querySelector("#play-host canvas").dataset.tick);
    function check() { if (Number(document.querySelector("#play-host canvas").dataset.tick) >= start + ${count})
      resolve(); else requestAnimationFrame(check); } check();
  })`);
  const position = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
  for (const connected of [false, true]) {
    if (connected) {
      await click("#section-add"); await click('#section-placement [data-direction="east"]');
      await click("#section-confirm"); await click("#save");
      await waitFor('document.querySelector("#save").disabled');
    }
    for (const scenario of ["landing", "solid-side", "decorative"]) {
      saved = (await (await fetch(mapUrl)).json()).document;
      saved.movementMode = "side-view"; saved.jumpsPerAirtime = "unlimited";
      saved.objects.find(row => row.assetId === "generic-player").transform = scenario === "landing"
        ? { x: 1024, y: 1024 } : scenario === "solid-side" ? { x: 864, y: 1152 } : { x: 1280, y: 1152 };
      await writeDesign(saved);
      await click("#play");
      await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
      await click("#play-host canvas");
      if (scenario === "landing") {
        await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
        assert.equal((await position()).y, 1184 - 8, "rider feet land exactly at padded PNG collider top");
      } else {
        await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
        await waitTicks(12);
        const p = await position();
        if (scenario === "solid-side") assert.ok(Math.abs(p.x - (928 - 8)) < 0.1, "cannot pass the Solid side");
        else assert.ok(p.x >= 1344, "can fly past the matching Decorative copy's left edge");
        await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      }
      results.push({ connected, scenario, position: await position() });
      await click("#stop");
    }
  }
  evidence.pngCollider = { previewDrag: true, previewResize: true, nativePlacement: true, importDefault: rect, inspectorOverride: true,
    resizeDuplicateDelete: true, saveReopen: true, supportedZipIncludesCollider: true, results };
  const sections = await evaluate("window.__studioTest.sections()");
  const rootSection = sections.find(section => section.mapId === map.mapId);
  await setValue("#section-select", rootSection.sectionId);
  await selectObject(objectId);
  await evaluate("window.__studioTest.setView({ zoom: 0.5, cameraX: 768, cameraY: 900 })");
  await click("#edit-colliders");
  const draftObject = id => evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(id)})`);
  const stockBefore = await draftObject(objectId);
  await dragMap({ x: 1024, y: 1184 }, { x: 1024, y: 1216 });
  let editedRock = await draftObject(objectId);
  assert.deepEqual(editedRock.collision, { x: 32, y: 64, width: 192, height: 32 },
    "stock top moves independently with its bottom fixed");
  await click("#undo");
  assert.deepEqual((await draftObject(objectId)).collision, stockBefore.collision);
  await click("#redo");
  await dragMap({ x: 1120, y: 1248 }, { x: 1104, y: 1264 });
  const stockEdited = { x: 32, y: 64, width: 176, height: 48 };
  assert.deepEqual((await draftObject(objectId)).collision, stockEdited,
    "stock corner changes both dimensions with the opposite corner fixed");
  await click("#add-box-collider");
  await dragMap({ x: 1152, y: 1280 }, { x: 1088, y: 1232 });
  await dragMap({ x: 896, y: 1192 }, { x: 1024, y: 1192 });
  await dragMap({ x: 1056, y: 1152 }, { x: 1056, y: 1168 });
  await dragMap({ x: 1088, y: 1232 }, { x: 1072, y: 1208 });
  editedRock = await draftObject(objectId);
  assert.deepEqual(editedRock.collision, stockEdited, "raised-boulder editing leaves the stock ledge box unchanged");
  assert.deepEqual(editedRock.attachedColliders,
    [{ id: "box-1", x: 128, y: 16, width: 48, height: 40 }], "raised boulder gets its own fitted box");
  await click('#object-collider-list [data-collider-id="primary"]');
  await dragMap({ x: 1000, y: 1232 }, { x: 1008, y: 1232 });
  assert.equal((await draftObject(objectId)).collision.x, 40, "Inspector-selected stock box moves inside overlapping artwork");
  assert.deepEqual((await draftObject(objectId)).attachedColliders, editedRock.attachedColliders);
  await click("#undo");
  await click("#edit-colliders");
  await click('.asset-card[data-asset-id="generic-collision"]');
  await evaluate("window.__studioTest.setView({ zoom: 0.5, cameraX: 1280, cameraY: 900 })");
  await dragMap({ x: 1616, y: 1232 }, { x: 1616, y: 1232 });
  const standalone = await evaluate('window.__studioTest.document().objects.find(object => object.assetId === "generic-collision")');
  assert.ok(standalone, `standalone box is placed from Game Assets: ${JSON.stringify(await evaluate(`({
    status: document.querySelector("#status").textContent, tool: document.querySelector("#editor-tool").value,
    view: window.__studioTest.view(), selection: window.__studioTest.selection(),
    objects: window.__studioTest.document().objects.map(object => [object.id, object.assetId, object.transform])
  })`))}`);
  await setValue("#editor-tool", "select");
  await dragMap({ x: 1616, y: 1232 }, { x: 1616, y: 1232 });
  assert.equal(await evaluate('document.querySelector("#object-id").value'), standalone.id);
  await dragMap({ x: 1632, y: 1248 }, { x: 1744, y: 1280 });
  await dragMap({ x: 1600, y: 1248 }, { x: 1608, y: 1248 });
  await dragMap({ x: 1676, y: 1216 }, { x: 1676, y: 1200 });
  await dragMap({ x: 1676, y: 1280 }, { x: 1676, y: 1272 });
  await dragMap({ x: 1676, y: 1236 }, { x: 1680, y: 1240 });
  const standaloneEdited = await draftObject(standalone.id);
  assert.deepEqual(standaloneEdited.transform, { x: 1612, y: 1204 });
  assert.deepEqual(standaloneEdited.collision, { x: 0, y: 0, width: 136, height: 72 },
    "standalone uses the same fixed-opposite-edge and interior movement controls");
  await click("#undo");
  assert.deepEqual((await draftObject(standalone.id)).transform, { x: 1608, y: 1200 });
  await click("#redo");
  await dragMap({ x: 1550, y: 1350 }, { x: 1550, y: 1350 });
  await dragMap({ x: 1728, y: 1252 }, { x: 1728, y: 1252 });
  assert.equal(await evaluate('document.querySelector("#object-id").value'), standalone.id,
    "standalone is selectable far outside its original 32px footprint");
  assert.deepEqual(await draftObject(objectId), editedRock, "standalone edits leave both rock boxes and artwork unchanged");
  await selectObject(objectId);
  await evaluate("window.__studioTest.setView({ zoom: 0.5, cameraX: 768, cameraY: 900 })");
  await setValue("#object-x", "832");
  const movedRock = await draftObject(objectId);
  assert.equal(movedRock.transform.x, editedRock.transform.x - 64);
  assert.deepEqual(movedRock.collision, editedRock.collision);
  assert.deepEqual(movedRock.attachedColliders, editedRock.attachedColliders);
  assert.deepEqual(await draftObject(standalone.id), standaloneEdited);
  await click("#undo");
  await dragMap({ x: 1152, y: 1280 }, { x: 1280, y: 1344 });
  const scaledRock = await draftObject(objectId);
  assert.deepEqual(scaledRock.size, { width: 384, height: 192 });
  assert.deepEqual(scaledRock.collision, { x: 48, y: 96, width: 264, height: 72 });
  assert.deepEqual(scaledRock.attachedColliders,
    [{ id: "box-1", x: 192, y: 24, width: 72, height: 60 }]);
  assert.deepEqual(await draftObject(standalone.id), standaloneEdited, "artwork resizing does not attach standalone geometry");
  await click("#undo");
  await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  await reload();
  assert.deepEqual(await draftObject(objectId), editedRock, "Save/reopen retains each rock box independently");
  assert.deepEqual(await draftObject(standalone.id), standaloneEdited, "Save/reopen retains standalone position and size");
  await selectObject(objectId);
  await click("#edit-colliders");
  assert.equal(await evaluate('document.querySelectorAll("#object-collider-list button").length'), 2);
  await evaluate("window.__studioTest.setView({ zoom: 0.5, cameraX: 768, cameraY: 900 })");
  evidence.threeBoxEditorScreenshot = await captureElement("#editor-view", "three-box-editor.png");
  const boxes = [
    { id: "stock", x: 928, y: 1216, width: 176, height: 48, landingX: 976 },
    { id: "raised-boulder", x: 1024, y: 1168, width: 48, height: 40, landingX: 1040 },
    { id: "standalone", x: 1612, y: 1204, width: 136, height: 72, landingX: 1648 }
  ];
  const threeBoxResults = [];
  for (const connected of [true, false]) {
    if (!connected) {
      const neighbor = (await evaluate("window.__studioTest.sections()")).find(section => section.mapId !== map.mapId);
      await setValue("#section-select", neighbor.sectionId);
      await click("#section-remove"); await click("#section-remove-confirm");
      await click("#save"); await waitFor('document.querySelector("#save").disabled');
    }
    for (const box of boxes) {
      const design = (await (await fetch(mapUrl)).json()).document;
      design.objects.find(object => object.assetId === "generic-player").transform = { x: box.landingX - 16, y: 1024 };
      await writeDesign(design);
      await click("#play");
      await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
      await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
      const p = await position();
      assert.equal(p.y, box.y - 8, `${box.id} ${connected ? "connected" : "single"} Play lands exactly on edited top`);
      threeBoxResults.push({ connected, id: box.id, landingY: p.y, expectedY: box.y - 8 });
      await click("#stop");
    }
    const box = boxes[2];
    for (const side of ["left", "right", "top", "bottom"]) {
      const design = (await (await fetch(mapUrl)).json()).document;
      design.movementMode = "top-down";
      const center = { x: 1680, y: 1232 };
      const start = side === "left" ? { x: 1552, y: center.y }
        : side === "right" ? { x: 1808, y: center.y }
        : side === "top" ? { x: center.x, y: 1136 } : { x: center.x, y: 1328 };
      design.objects.find(object => object.assetId === "generic-player").transform = { x: start.x - 16, y: start.y - 16 };
      await writeDesign(design);
      await click("#play"); await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
      await click("#play-host canvas");
      const code = { left: "ArrowRight", right: "ArrowLeft", top: "ArrowDown", bottom: "ArrowUp" }[side];
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: code, code });
      await waitTicks(45);
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: code, code });
      const p = await position();
      const axis = ["left", "right"].includes(side) ? "x" : "y";
      const expected = side === "left" ? box.x - 8 : side === "right" ? box.x + box.width + 8
        : side === "top" ? box.y - 8 : box.y + box.height + 8;
      assert.equal(p[axis], expected, `standalone ${side} blocks at its edited edge without grid rounding`);
      threeBoxResults.push({ connected, id: "standalone", side, position: p[axis], expected });
      await click("#stop");
    }
    if (connected) {
      const design = (await (await fetch(mapUrl)).json()).document;
      design.movementMode = "side-view";
      await writeDesign(design);
    }
  }
  evidence.threeBoxEditing = { stockAndAttached: editedRock, standalone: standaloneEdited,
    undoRedo: true, saveReopen: true, artworkOwnership: true, play: threeBoxResults };
}

async function exerciseJoustLongRock(origin) {
  if (!idleProject) return;
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.projectId === idleProject && row.model === "generic-grid-v1");
  assert.ok(map, "disposable database contains the original Joust project");
  const assetsUrl = `${origin}/api/projects/${idleProject}/assets`;
  const { assets } = await (await fetch(assetsUrl)).json();
  const rockAsset = assets.find(asset => asset.name === "Joust platform long" &&
    asset.format === "png" && asset.width === 778 && asset.height === 153);
  assert.ok(rockAsset, "Joust long rock is already imported in the disposable project");
  assert.deepEqual(rockAsset.collision, { x: 10, y: 42, width: 767, height: 99 },
    "long rock keeps its saved authored collider");
  const sectionsUrl = `${origin}/api/projects/${idleProject}/levels/${map.mapId}/sections`;
  const mapUrl = `${origin}/api/projects/${idleProject}/maps/${map.mapId}`;
  const source = await (await fetch(mapUrl)).json();
  const rockId = "smoke-joust-long-rock";
  const baseDocument = structuredClone(source.document);
  baseDocument.objects = baseDocument.objects.filter(object => object.id !== rockId);
  const order = Math.max(-1, ...baseDocument.objects.filter(object => object.layer === "props")
    .map(object => object.order)) + 1;
  baseDocument.objects.push({
    id: rockId, type: "prop", assetId: rockAsset.assetId, layer: "props", order,
    transform: { x: 300, y: 1000 }, collision: { ...rockAsset.collision }
  });
  baseDocument.movementMode = "side-view";
  const playerStart = baseDocument.objects.find(object => object.assetId === "generic-player");
  const secondStart = baseDocument.objects.find(object => object.assetId === "generic-player-2");
  assert.ok(playerStart && secondStart && baseDocument.playerSprites?.flap,
    "Joust retains its existing two starts and flap artwork");
  secondStart.transform = { x: 1536, y: 512 };
  const rootSection = () => evaluate(`window.__studioTest.sections().find(section => section.mapId === ${JSON.stringify(map.mapId)})`);
  const writeDocument = async (document, reload = true) => {
    const current = await (await fetch(sectionsUrl)).json();
    const response = await fetch(sectionsUrl, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        operationId: `rock-${crypto.randomUUID()}`, revision: current.revision,
        sections: current.sections.map(section => ({
          sectionId: section.sectionId, revision: section.revision,
          document: section.mapId === map.mapId ? document : section.document
        })),
        archivedSections: current.archivedSections ?? []
      }) });
    assert.equal(response.status, 200, await response.text());
    if (reload) {
      await evaluate("window.joustReloadToken = true");
      await cdp("Page.reload");
      await waitFor(`!window.joustReloadToken &&
        document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)}) &&
        !document.querySelector("#play").disabled`);
    }
  };
  const setPlayerStart = async (transform, mutate = () => {}) => {
    const current = await (await fetch(mapUrl)).json();
    const document = structuredClone(current.document);
    document.objects.find(object => object.assetId === "generic-player").transform = transform;
    mutate(document);
    await writeDocument(document);
    return document;
  };
  await writeDocument(baseDocument, false);
  await click("#open-game");
  const entry = `.open-entry[data-project-id="${idleProject}"] input`;
  await waitFor(`!!document.querySelector(${JSON.stringify(entry)})`);
  await click(entry);
  await click("#open-selected");
  await waitFor(`!document.querySelector("#open-dialog").open &&
    document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)})`);
  const run = async (label, start, connected) => {
    const design = await setPlayerStart(start);
    const section = await rootSection();
    const offsetX = section.gridX * 2048, offsetY = section.gridY * 2048;
    const rock = design.objects.find(object => object.id === rockId);
    const collider = {
      x: offsetX + rock.transform.x + rock.collision.x,
      y: offsetY + rock.transform.y + rock.collision.y,
      width: rock.collision.width, height: rock.collision.height
    };
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
    await click("#play-host canvas");
    let result;
    if (start.x === 640) {
      await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
      const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
      assert.ok(Math.abs(position.y - (collider.y - 8)) < 0.02,
        `${label} ${connected ? "connected" : "single"} Play lands at exact authored top: ${JSON.stringify({ position, collider })}`);
      result = { landingY: position.y, expectedY: collider.y - 8 };
    } else {
      const targetX = collider.x - 8;
      const tick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      await waitFor(`Math.abs(JSON.parse(document.querySelector("#play-host canvas").dataset.position).x - ${targetX}) < 0.02 ||
        Number(document.querySelector("#play-host canvas").dataset.tick) >= ${tick + 45}`);
      const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      assert.ok(Math.abs(position.x - targetX) < 0.02,
        `${label} ${connected ? "connected" : "single"} Play blocks at exact authored side: ${JSON.stringify({ position, targetX })}`);
      result = { sideX: position.x, expectedX: targetX };
    }
    await click("#stop");
    evidence.joustLongRockChecks.push({ size: rock.size ?? { width: 778, height: 153 },
      connected, mode: start.x === 640 ? "landing" : "side-block", ...result });
  };
  const colliderGeometry = async () => {
    const section = await rootSection();
    const document = await evaluate("window.__studioTest.document()");
    const rock = document.objects.find(object => object.id === rockId);
    const offsetX = section.gridX * 2048, offsetY = section.gridY * 2048;
    const boxes = [
      ...(rock.collision ? [{ id: "primary", ...rock.collision }] : []),
      ...(rock.attachedColliders ?? [])
    ].map(box => ({
      id: box.id,
      x: offsetX + rock.transform.x + box.x,
      y: offsetY + rock.transform.y + box.y,
      width: box.width,
      height: box.height
    }));
    return { document, rock, section, offsetX, offsetY, boxes };
  };
  const idleAsset = assets.find(asset => asset.assetId === source.document.playerSprites?.idle);
  assert.ok(idleAsset, "Joust has its assigned idle PNG for visible-foot verification");
  const idleImageUrl = `${origin}/api/projects/${idleProject}/assets/${idleAsset.assetId}`;
  const rockImageUrl = `${origin}/api/projects/${idleProject}/assets/${rockAsset.assetId}`;
  const idleImageMetrics = await evaluate(`(async () => {
    const response = await fetch(${JSON.stringify(idleImageUrl)});
    const image = new Image();
    image.src = URL.createObjectURL(await response.blob());
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", {willReadFrequently: true});
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let bottom = 0, probes = [];
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++)
      if (pixels[(y * canvas.width + x) * 4 + 3]) bottom = Math.max(bottom, y + 1);
    for (let x = 0; x < canvas.width; x++) if (pixels[((bottom - 1) * canvas.width + x) * 4 + 3])
      probes.push({x, rgba: [...pixels.slice(((bottom - 1) * canvas.width + x) * 4,
        ((bottom - 1) * canvas.width + x) * 4 + 4)]});
    URL.revokeObjectURL(image.src);
    return {width: canvas.width, height: canvas.height, opaqueBottom: bottom,
      bottomProbe: probes[Math.floor(probes.length / 2)]};
  })()`);
  assert.equal(idleImageMetrics.opaqueBottom, idleImageMetrics.height,
    "the assigned Idle PNG has opaque pixels on its final row");
  const pixelNear = (actual, expected, tolerance = 72) =>
    actual.length === 4 && expected.length === 4 &&
    actual.every((channel, index) => Math.abs(channel - expected[index]) <= tolerance);
  const detailedRun = async (scenario, connected, label) => {
    const { rock, offsetX, offsetY, boxes } = await colliderGeometry();
    const box = scenario === "extra-landing" ? boxes.find(item => item.id !== "primary")
      : boxes.find(item => item.id === "primary");
    assert.ok(box, `${scenario} has its expected collider`);
    const primaryBackup = scenario === "extra-landing" ? structuredClone(rock.collision) : null;
    const center = (() => {
      if (scenario === "landing" || scenario === "extra-landing") return { x: Math.floor(box.x + box.width / 2), y: 512 };
      if (scenario === "side-left") return { x: box.x - 48, y: box.y + box.height - 12 };
      if (scenario === "side-right") return { x: box.x + box.width + 48, y: box.y + box.height - 12 };
      if (scenario === "underside") return { x: box.x + box.width / 2, y: box.y + box.height + 8 + 24 };
      return { x: box.x + box.width - 12, y: box.y - 8 };
    })();
    const start = scenario === "side-left" ? { x: Math.floor((box.x - 40) / 32) * 32, y: 1056 }
      : scenario === "side-right" ? { x: Math.ceil((box.x + box.width + 8) / 32) * 32, y: 1056 }
        : { x: Math.floor((center.x - offsetX - 16) / 32) * 32,
          y: Math.floor((center.y - offsetY - 16) / 32) * 32 };
    const spawnPosition = { x: offsetX + start.x + 16, y: offsetY + start.y + 16 };
    await setPlayerStart(start, current => {
      if (scenario === "extra-landing") current.objects.find(object => object.id === rockId).collision = null;
    });
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
    await click("#play-host canvas");
    let result;
    if (scenario === "landing" || scenario === "extra-landing") {
      await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
      const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
      const visibleFootY = position.y + 8;
      assert.ok(Math.abs(visibleFootY - box.y) < 0.02,
        `${label} ${connected ? "connected" : "single"} ${scenario} aligns rider feet with collider top`);
      const rockSize = rock.size ?? { width: rockAsset.width, height: rockAsset.height };
      const footPixels = await evaluate(`(() => {
        const canvas = document.querySelector("#play-host canvas"), context = canvas.getContext("2d");
        const t = context.getTransform(), p = JSON.parse(canvas.dataset.position);
        const screen = (x, y) => [Math.floor(t.a * x + t.c * y + t.e), Math.floor(t.b * x + t.d * y + t.f)];
        const color = (x, y) => {
          const [sx, sy] = screen(x, y);
          if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) return null;
          return [...context.getImageData(sx, sy, 1, 1).data];
        };
        const idleSourceX = ${idleImageMetrics.bottomProbe.x};
        const footX = p.x - ${idleImageMetrics.width / 2} + idleSourceX;
        const above = color(footX, ${box.y} - 0.5);
        const below = color(footX, ${box.y} + 0.5);
        const rockX = Math.floor((footX - ${rock.transform.x + offsetX}) /
          (${rockSize.width} / ${rockAsset.width}));
        const rockY = Math.floor((${box.y} - (${rock.transform.y + offsetY})) /
          (${rockSize.height} / ${rockAsset.height}));
        return {above, below, rockX, rockY, position: p};
      })()`);
      const rockSourcePixel = await evaluate(`(async () => {
        const response = await fetch(${JSON.stringify(rockImageUrl)});
        const image = new Image(); image.src = URL.createObjectURL(await response.blob());
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", {willReadFrequently: true});
        context.drawImage(image, 0, 0);
        const pixel = [...context.getImageData(${footPixels.rockX}, ${footPixels.rockY}, 1, 1).data];
        URL.revokeObjectURL(image.src);
        return pixel;
      })()`);
      assert.ok(pixelNear(footPixels.above, idleImageMetrics.bottomProbe.rgba),
        `the pixel immediately above the collider edge is the Idle PNG's opaque foot row: ${JSON.stringify(footPixels)}`);
      assert.ok(pixelNear(footPixels.below, rockSourcePixel),
        `the pixel immediately below the collider edge is the rock surface: ${JSON.stringify({ footPixels, rockSourcePixel })}`);
      result = { centerY: position.y, visibleFootY, colliderTop: box.y,
        idleOpaqueBottom: idleImageMetrics.opaqueBottom, footPixel: footPixels.above,
        rockSurfacePixel: footPixels.below, rockSourcePixel };
      if (scenario === "landing" && !connected && label === "Native") {
        evidence.joustPlayScreenshot = await captureElement("#play-host", "joust-play-rider-on-collider.png");
      }
    } else if (scenario === "side-left" || scenario === "side-right") {
      const targetX = scenario === "side-left" ? box.x - 8 : box.x + box.width + 8;
      const direction = scenario === "side-left" ? "ArrowRight" : "ArrowLeft";
      const tick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: direction, code: direction,
        windowsVirtualKeyCode: direction === "ArrowRight" ? 39 : 37 });
      await waitFor(`Math.abs(JSON.parse(document.querySelector("#play-host canvas").dataset.position).x - ${targetX}) < 0.02 ||
        Number(document.querySelector("#play-host canvas").dataset.tick) >= ${tick + 60}`);
      const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: direction, code: direction,
        windowsVirtualKeyCode: direction === "ArrowRight" ? 39 : 37 });
      assert.ok(Math.abs(position.x - targetX) < 0.02,
        `${label} ${connected ? "connected" : "single"} ${scenario} blocks at the exact side: ${
          JSON.stringify({ position, targetX, box, start, spawnPosition })}`);
      result = { sideX: position.x, expectedX: targetX };
    } else if (scenario === "underside") {
      await click("#player-settings");
      await setValue("#player-control-mode", "keyboard-only");
      await click("#player-settings-close");
      await click("#play-host canvas");
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
      const targetY = box.y + box.height + 8;
      const tick = await evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
      const observed = await evaluate(`new Promise(resolve => {
        const canvas = document.querySelector("#play-host canvas");
        let minY = Infinity, latest = null;
        function sample() {
          latest = JSON.parse(canvas.dataset.position);
          minY = Math.min(minY, latest.y);
          if (Number(canvas.dataset.tick) >= ${tick + 45}) resolve({minY, latest});
          else requestAnimationFrame(sample);
        }
        sample();
      })`);
      assert.ok(Math.abs(observed.minY - targetY) < 0.02,
        `${label} ${connected ? "connected" : "single"} underside blocks upward movement: ${
          JSON.stringify({ observed, targetY, start, spawnPosition })}`);
      result = { minY: observed.minY, finalY: observed.latest.y, expectedY: targetY };
    } else {
      const initialY = spawnPosition.y;
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      await waitFor(`JSON.parse(document.querySelector("#play-host canvas").dataset.position).x > ${box.x + box.width + 12} &&
        JSON.parse(document.querySelector("#play-host canvas").dataset.position).y > ${initialY + 24}`);
      const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      assert.ok(position.y > initialY + 24, `${label} ${connected ? "connected" : "single"} walking off an end produces a fall`);
      result = { walkedOffX: position.x, fallY: position.y, initialY };
    }
    evidence.joustLongRockChecks.push({ size: rock.size ?? { width: rockAsset.width, height: rockAsset.height },
      connected, scenario, colliderId: box.id, ...result });
    await click("#stop");
    if (primaryBackup) {
      const current = await (await fetch(mapUrl)).json();
      current.document.objects.find(object => object.id === rockId).collision = primaryBackup;
      await writeDocument(current.document);
    }
  };
  evidence.joustLongRockChecks = [];
  await run("Native", { x: 640, y: 512 }, false);
  await run("Native", { x: 256, y: 1056 }, false);

  await click("#section-add");
  await click('#section-placement [data-direction="east"]');
  await click("#section-confirm");
  await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  await run("Native", { x: 640, y: 512 }, true);
  await run("Native", { x: 256, y: 1056 }, true);

  const root = await rootSection();
  await setValue("#section-select", root.sectionId);
  const objectSelector = `.tree-item[data-object-id="${rockId}"]`;
  if (!await evaluate(`!!document.querySelector(${JSON.stringify(objectSelector)})`)) {
    await click('#object-tree details[data-layer="props"] summary');
    await waitFor(`!!document.querySelector(${JSON.stringify(objectSelector)})`);
  }
  await click(objectSelector);
  const rootOrigin = { x: root.gridX * 2048, y: root.gridY * 2048 };
  const nativeCollider = { x: 10, y: 44, width: 767, height: 97 };
  await evaluate(`window.__studioTest.setView({ zoom: 1,
    cameraX: ${rootOrigin.x}, cameraY: ${rootOrigin.y + 500} })`);
  const dragMap = async (from, to) => {
    const start = await evaluate(`window.__studioTest.worldToClient(${rootOrigin.x + from.x}, ${rootOrigin.y + from.y})`);
    const end = await evaluate(`window.__studioTest.worldToClient(${rootOrigin.x + to.x}, ${rootOrigin.y + to.y})`);
    assert.equal(await evaluate(`document.elementFromPoint(${start.x}, ${start.y})?.id`), "map-canvas",
      "long-rock handle is visible in the editor canvas");
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...start });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...end, buttons: 1 });
    await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", buttons: 0 });
  };
  const getRockDraft = () => evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  const selectCollider = id => click(`#object-collider-list [data-collider-id="${id}"]`);
  const initialRock = await getRockDraft();
  await click("#edit-colliders");
  assert.equal(await evaluate('document.querySelector("#collider-edit-help").hidden'), false,
    "Edit Colliders reveals independent box handles and instructions");
  await evaluate(`(() => {
    window.__colliderPointerTrace = [];
    const canvas = document.querySelector("#map-canvas");
    for (const type of ["pointerdown", "pointermove", "pointerup"]) canvas.addEventListener(type, event => {
      const rect = canvas.getBoundingClientRect(), view = window.__studioTest.view();
      window.__colliderPointerTrace.push({type, x: (event.clientX - rect.left) / view.zoom + view.cameraX,
        y: (event.clientY - rect.top) / view.zoom + view.cameraY, button: event.button, buttons: event.buttons});
    }, true);
  })()`);
  await dragMap({ x: 300 + 10 + 767 / 2, y: 1000 + 42 },
    { x: 300 + 10 + 767 / 2, y: 1000 + 44 });
  let editedRock = await getRockDraft();
  const topEdgeDiagnostics = await evaluate(`(async () => {
    const object = window.__studioTest.document().objects.find(item => item.id === ${JSON.stringify(rockId)});
    const colliders = [
      ...(object.collision ? [{id: "primary", ...object.collision}] : []),
      ...(object.attachedColliders ?? [])
    ].map(box => ({...box, x: object.transform.x + box.x, y: object.transform.y + box.y}));
    return {view: window.__studioTest.view(), selection: window.__studioTest.selection(),
      object, colliders, pointer: window.__colliderPointerTrace,
      colliderList: [...document.querySelectorAll("#object-collider-list button")]
        .map(button => ({id: button.dataset.colliderId, selected: button.getAttribute("aria-pressed")}))};
  })()`);
  assert.deepEqual(editedRock.collision, nativeCollider,
    `dragging the primary top edge moves only that edge: ${JSON.stringify(topEdgeDiagnostics)}`);
  assert.deepEqual(editedRock.transform, initialRock.transform, "collider editing leaves the artwork fixed");
  await click("#undo");
  assert.deepEqual((await getRockDraft()).collision, { x: 10, y: 42, width: 767, height: 99 },
    "Undo restores the primary box edge");
  await click("#redo");
  assert.deepEqual((await getRockDraft()).collision, nativeCollider, "Redo reapplies the primary edge edit");
  await evaluate(`window.__studioTest.setView({ zoom: 0.75,
    cameraX: ${rootOrigin.x + 170}, cameraY: ${rootOrigin.y + 850} })`);
  await click("#add-box-collider");
  editedRock = await getRockDraft();
  assert.equal(editedRock.attachedColliders.length, 1, "Add Box Collider creates an independent attached box");
  await click("#undo");
  assert.equal((await getRockDraft()).attachedColliders, undefined, "Undo removes a newly added box");
  assert.equal(await evaluate('document.querySelector("#remove-box-collider").disabled'), false,
    "selected-collider state falls back safely after Undo");
  await click("#redo");
  assert.equal((await getRockDraft()).attachedColliders.length, 1, "Redo restores the added box");
  await selectCollider("box-1");
  await dragMap({ x: 1078, y: 1153 }, { x: 684, y: 1088 });
  let extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ x: 300 + extra.x, y: 1000 + extra.y, width: extra.width, height: extra.height },
    { x: 300, y: 1000, width: 384, height: 88 }, "corner drag moves two adjoining box edges");
  await click("#undo");
  extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ x: 300 + extra.x, y: 1000 + extra.y, width: extra.width, height: extra.height },
    { x: 300, y: 1000, width: 778, height: 153 }, "Undo restores both corner edges together");
  await click("#redo");
  await dragMap({ x: 300, y: 1044 }, { x: 600, y: 1044 });
  extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ x: 300 + extra.x, width: extra.width }, { x: 600, width: 84 },
    "left-edge drag moves only the selected edge");
  await dragMap({ x: 642, y: 1000 }, { x: 642, y: 1040 });
  extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ y: 1000 + extra.y, height: extra.height }, { y: 1040, height: 48 },
    "top-edge drag moves only the selected edge");
  await dragMap({ x: 684, y: 1064 }, { x: 680, y: 1064 });
  extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ x: 300 + extra.x, y: 1000 + extra.y, width: extra.width, height: extra.height },
    { x: 600, y: 1040, width: 80, height: 48 }, "right-edge drag resizes independently");
  await dragMap({ x: 640, y: 1064 }, { x: 640, y: 1068 });
  extra = (await getRockDraft()).attachedColliders[0];
  assert.deepEqual({ x: 300 + extra.x, y: 1000 + extra.y, width: extra.width, height: extra.height },
    { x: 600, y: 1044, width: 80, height: 48 }, "interior drag moves the whole extra box");
  await selectCollider("primary");
  evidence.joustEditorScreenshot = await captureElement("#editor-view", "joust-editor-collider.png");
  await selectCollider("box-1");
  assert.equal(await evaluate(`document.querySelector('#object-collider-list [data-collider-id="box-1"]')?.getAttribute("aria-pressed")`),
    "true", "Box 2 is selected before its independent removal");
  await click("#remove-box-collider");
  editedRock = await getRockDraft();
  assert.equal(editedRock.attachedColliders, undefined,
    `removing Box 2 leaves the primary box intact: ${JSON.stringify({
      collision: editedRock.collision,
      selected: await evaluate('[...document.querySelectorAll("#object-collider-list button")].map(button => [button.dataset.colliderId, button.getAttribute("aria-pressed")])'),
      status: await evaluate('document.querySelector("#status").textContent')
    })}`);
  await click("#undo");
  assert.equal((await getRockDraft()).attachedColliders.length, 1, "Undo restores the removed extra box");
  await click("#redo");
  assert.equal((await getRockDraft()).attachedColliders, undefined, "Redo removes only the extra box");
  await click("#undo");
  await selectCollider("primary");
  await click("#remove-box-collider");
  editedRock = await getRockDraft();
  assert.equal(editedRock.collision, null, "primary box can be removed independently");
  assert.equal(editedRock.attachedColliders.length, 1, "removing the primary preserves Box 2");
  await click("#undo");
  editedRock = await getRockDraft();
  assert.deepEqual(editedRock.collision, nativeCollider, "Undo restores the primary box without replacing Box 2");
  assert.equal(editedRock.attachedColliders.length, 1);
  await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  await evaluate("window.joustColliderReloadToken = true"); await cdp("Page.reload");
  await waitFor(`!window.joustColliderReloadToken &&
    document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)}) &&
    !document.querySelector("#play").disabled`);
  const reopenedRock = (await (await fetch(mapUrl)).json()).document.objects.find(object => object.id === rockId);
  assert.deepEqual(reopenedRock.collision, nativeCollider, "Save/reopen retains the edited primary box");
  assert.deepEqual(reopenedRock.attachedColliders, editedRock.attachedColliders,
    "Save/reopen retains the independent extra box");
  if (!await evaluate(`!!document.querySelector(${JSON.stringify(objectSelector)})`)) {
    await click('#object-tree details[data-layer="props"] summary');
    await waitFor(`!!document.querySelector(${JSON.stringify(objectSelector)})`);
  }
  await click(objectSelector);
  await click("#edit-colliders");
  await selectCollider("primary");
  await evaluate(`window.__studioTest.setView({ zoom: 0.75,
    cameraX: ${rootOrigin.x + 170}, cameraY: ${rootOrigin.y + 850} })`);
  assert.equal(await evaluate('document.querySelector("#object-collider-y").value'), "44",
    "reopened Inspector selects the persisted primary box");
  assert.equal(await evaluate('document.querySelectorAll("#object-collider-list [data-collider-id]").length'), 2,
    "reopened Inspector lists both saved boxes");
  evidence.joustEditorScreenshot = await captureElement("#editor-view", "joust-editor-collider.png");
  await click("#edit-colliders");
  const removeConnectedSection = async () => {
    const sections = await evaluate("window.__studioTest.sections()");
    const connectedSection = sections.find(section => section.mapId !== map.mapId);
    if (!connectedSection) return;
    await setValue("#section-select", connectedSection.sectionId);
    await click("#section-remove");
    await click("#section-remove-confirm");
    await click("#save");
    await waitFor('document.querySelector("#save").disabled');
  };
  const addConnectedSection = async () => {
    await click("#section-add");
    await click('#section-placement [data-direction="east"]');
    await click("#section-confirm");
    await click("#save");
    await waitFor('document.querySelector("#save").disabled');
  };
  const detailedScenarios = ["landing", "extra-landing", "side-left", "side-right", "underside", "walk-off"];
  await removeConnectedSection();
  for (const scenario of detailedScenarios) await detailedRun(scenario, false, "Native");
  await addConnectedSection();
  for (const scenario of detailedScenarios) await detailedRun(scenario, true, "Native");
  if (!await evaluate(`!!document.querySelector(${JSON.stringify(objectSelector)})`)) {
    await click('#object-tree details[data-layer="props"] summary');
    await waitFor(`!!document.querySelector(${JSON.stringify(objectSelector)})`);
  }
  await click(objectSelector);
  await evaluate(`window.__studioTest.setView({ zoom: 0.5,
    cameraX: ${rootOrigin.x}, cameraY: ${rootOrigin.y + 500} })`);
  await dragMap({ x: 1078, y: 1076.5 }, { x: 1178, y: 1076.5 });
  let sideResized = await evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  assert.deepEqual(sideResized.size, { width: 878, height: 173 }, "side handle resizes artwork proportionally");
  assert.ok(Math.abs(sideResized.transform.y + sideResized.size.height / 2 - 1076.5) <= 0.01,
    "side handle keeps the opposite axis centered");
  assert.ok(Math.abs(sideResized.collision.width / nativeCollider.width - 878 / 778) < 0.002,
    "side handle scales the attached collider");
  await click("#undo");
  const sideUndo = await evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  assert.equal(sideUndo.size, undefined, "one Undo restores side-handle artwork size");
  assert.deepEqual(sideUndo.collision, nativeCollider, "one Undo restores side-handle collider");
  assert.deepEqual(sideUndo.attachedColliders, reopenedRock.attachedColliders,
    "one Undo restores every attached box with the artwork");
  await dragMap({ x: 1078, y: 1153 }, { x: 901, y: 1118 });
  let resized = await evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  assert.deepEqual(resized.size, { width: 601, height: 118 }, "map handle creates the requested off-grid test size");
  const resizedCollider = { ...resized.collision };
  assert.ok(Math.abs(resizedCollider.width / nativeCollider.width - 601 / 778) < 0.002 &&
    Math.abs(resizedCollider.height / nativeCollider.height - 118 / 153) < 0.002,
  "map handle scales the authored collider and its offset with the long rock");
  const nativeExtra = reopenedRock.attachedColliders[0];
  const resizedExtra = resized.attachedColliders[0];
  assert.ok(Math.abs(resizedExtra.x / nativeExtra.x - 601 / 778) < 0.002 &&
    Math.abs(resizedExtra.width / nativeExtra.width - 601 / 778) < 0.002 &&
    Math.abs(resizedExtra.y / nativeExtra.y - 118 / 153) < 0.002 &&
    Math.abs(resizedExtra.height / nativeExtra.height - 118 / 153) < 0.002,
  "artwork resizing scales every attached box and its offset proportionally");
  await click("#undo");
  const undoRock = await evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  assert.equal(undoRock.size, undefined, "one Undo restores native artwork dimensions");
  assert.deepEqual(undoRock.collision, nativeCollider, "one Undo restores the native collider");
  assert.deepEqual(undoRock.attachedColliders, reopenedRock.attachedColliders,
    "Undo restores all attached boxes with native artwork");
  await click("#redo");
  resized = await evaluate(`window.__studioTest.document().objects.find(object => object.id === ${JSON.stringify(rockId)})`);
  assert.deepEqual(resized.size, { width: 601, height: 118 });
  await click("#save");
  await waitFor('document.querySelector("#save").disabled');
  await evaluate("window.joustReloadToken = true");
  await cdp("Page.reload");
  await waitFor(`!window.joustReloadToken &&
    document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)}) &&
    !document.querySelector("#play").disabled`);
  const savedDocument = (await (await fetch(mapUrl)).json()).document;
  const savedRock = savedDocument.objects.find(object => object.id === rockId);
  assert.deepEqual(savedRock.size, { width: 601, height: 118 }, "reopen restores off-grid size");
  assert.deepEqual(savedRock.collision, resized.collision, "reopen restores attached collider and offset");
  assert.deepEqual(savedRock.attachedColliders, resized.attachedColliders,
    "reopen restores the resized independent extra box");
  evidence.joustLongRockResize = { native: { width: 778, height: 153 }, resized: savedRock.size,
    collider: savedRock.collision, attachedColliders: savedRock.attachedColliders,
    sideAndCornerHandles: true, undoRestoredBoth: true, saveReopen: true };

  await run("Off-grid resized", { x: 640, y: 512 }, true);
  await run("Off-grid resized", { x: 256, y: 1056 }, true);
  for (const scenario of detailedScenarios) await detailedRun(scenario, true, "Off-grid resized");
  await removeConnectedSection();
  await run("Off-grid resized", { x: 640, y: 512 }, false);
  await run("Off-grid resized", { x: 256, y: 1056 }, false);
  for (const scenario of detailedScenarios) await detailedRun(scenario, false, "Off-grid resized");
  if (screenshotDirectory) {
    assert.ok(evidence.joustEditorScreenshot, "editor screenshot was captured");
    assert.ok(evidence.joustPlayScreenshot, "landed rider screenshot was captured");
  }
  evidence.joustLongRock = { assetId: rockAsset.assetId, originalSize: { width: 778, height: 153 },
    resizedSize: savedRock.size, visibleFootAlignment: true, multipleIndependentBoxes: true,
    singleAndConnected: true, screenshots: { editor: evidence.joustEditorScreenshot, play: evidence.joustPlayScreenshot },
    checks: evidence.joustLongRockChecks };
}

async function exerciseBumpSettings(mapUrl) {
  const until = async expression => {
    assert.ok(await evaluate(`new Promise(resolve => {
      const deadline = performance.now() + 12000;
      function check() {
        if (${expression}) resolve(true);
        else if (performance.now() > deadline) resolve(false);
        else requestAnimationFrame(check);
      } check();
    })`), expression);
  };
  const state = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState)');
  const arrow = (type, direction) => cdp("Input.dispatchKeyEvent", {
    type, key: direction === -1 ? "ArrowLeft" : "ArrowRight",
    code: direction === -1 ? "ArrowLeft" : "ArrowRight", windowsVirtualKeyCode: direction === -1 ? 37 : 39
  });
  const before = (await (await fetch(mapUrl)).json()).document;
  const results = [];
  for (const percent of [20, 50, 100]) {
    await click("#player-settings");
    if (percent === 20) assert.equal(await evaluate('document.querySelector("#generic-bump-on-jump").value'), "50",
      "legacy Joust defaults to 50% without changing its saved artwork");
    await setValue("#generic-bump-on-jump", String(percent));
    await setValue("#generic-jumps", "unlimited");
    await click("#player-settings-close");
    await click("#save");
    await until('document.querySelector("#status").textContent === "Map saved to the local Studio database." && !document.querySelector("#play").disabled');
    const saved = (await (await fetch(mapUrl)).json()).document;
    assert.equal(saved.bumpOnJump, percent);
    assert.deepEqual(saved.playerSprites, before.playerSprites, "bump slider preserves Joust artwork");
    await evaluate("window.bumpReloadToken = true");
    await cdp("Page.reload");
    await waitFor('!window.bumpReloadToken && document.querySelector("#play") && !document.querySelector("#play").disabled');
    await click("#player-settings");
    assert.equal(await evaluate('document.querySelector("#generic-bump-on-jump").value'), String(percent));
    assert.equal(await evaluate('document.querySelector("#generic-bump-on-jump-value").textContent'), `${percent}%`);
    await click("#player-settings-close");
    for (const [mode, direction] of [["keyboard-only", -1], ["keyboard-only", 1],
      ["keyboard-mouse", -1], ["keyboard-mouse", 1]]) {
      await click("#player-settings");
      await setValue("#player-control-mode", mode);
      await click("#player-settings-close");
      await click("#play");
      await until('document.querySelector("#studio").dataset.playState === "playing"');
      await click("#play-host canvas");
      await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
      const point = await evaluate(`(() => {
        const r = document.querySelector("#play-host canvas").getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      const press = async () => {
        if (mode === "keyboard-only") for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent",
          { type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
        else for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent",
          { type, ...point, button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
      };
      await arrow("keyDown", direction);
      await evaluate(`window.diagonalFrames = []; window.diagonalWatching = true;
        (function sample() {
          if (!window.diagonalWatching) return;
          const c = document.querySelector("#play-host canvas");
          window.diagonalFrames.push({ tick: Number(c.dataset.tick),
            ...JSON.parse(c.dataset.position), ...JSON.parse(c.dataset.playerState),
            source: document.querySelector("#play-host img[data-animation=flap]")?.src });
          requestAnimationFrame(sample);
        })();`);
      await press();
      await until('document.querySelector("#play-host img")?.dataset.animation === "flap"');
      await until('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).velocityY >= -3.8');
      await press();
      await until(`JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).flapCount > 1`);
      const framesAtComparison = await evaluate('window.diagonalFrames');
      const firstBoost = framesAtComparison.findIndex(frame => frame.flapCount === 2);
      // Wait one presentation frame if the input has not been sampled yet.
      if (firstBoost < 0) await until('window.diagonalFrames.some(frame => frame.flapCount === 2)');
      const comparison = await evaluate(`(() => {
        const index = window.diagonalFrames.findIndex(frame => frame.flapCount === 2);
        return { before: window.diagonalFrames[index - 1], after: window.diagonalFrames[index] };
      })()`);
      const impulse = 5 + (percent - 20) * 5 / 80;
      const dt = comparison.after.tick - comparison.before.tick;
      assert.ok(dt >= 1 && dt <= 3, "compare adjacent simulation ticks without a scheduling gap");
      const expected = Math.max(-12, comparison.before.velocityY - impulse) + 0.35 * dt;
      assert.ok(Math.abs(comparison.after.velocityY - expected) < 0.8,
        JSON.stringify({ percent, comparison, expected }));
      const source = await evaluate('document.querySelector("#play-host img").src');
      for (let i = 0; i < 3; i++) {
        if (!await evaluate('!!document.querySelector("#play-host img[data-animation=flap]")')) break;
        await press();
        assert.equal(await evaluate('document.querySelector("#play-host img")?.src'), source,
          "repeated diagonal boosts never restart the wingbeat");
      }
      await until('!document.querySelector("#play-host img[data-animation=flap]")');
      await evaluate('window.diagonalWatching = false');
      const frames = await evaluate('window.diagonalFrames');
      const distinct = frames.filter((frame, i) => i > 0 && frame.tick > frames[i - 1].tick);
      for (const frame of distinct) {
        const previous = frames[frames.indexOf(frame) - 1];
        assert.ok(Math.abs(frame.x - previous.x - direction * 4 * (frame.tick - previous.tick)) < 0.01,
          `held steering on every tick including boost: ${JSON.stringify({ percent, mode, direction, previous, frame })}`);
      }
      assert.ok(frames.at(-1).y < frames[0].y, "holding a direction and flapping moves diagonally upward");
      await arrow("keyUp", direction);
      results.push({ percent, mode, direction, lift: impulse, measuredVelocity: comparison.after.velocityY,
        diagonalEveryTick: true, wingbeatUninterrupted: true });
      await click("#stop");
    }
  }
  evidence.joustBumpOnJump = { saveReopen: true, results };
}

async function exerciseWingbeatControls(label, mode) {
  const waitFor = async expression => {
    const result = await evaluate(`new Promise(resolve => {
      const deadline = performance.now() + 12000;
      function check() {
        if (${expression}) resolve(true);
        else if (performance.now() > deadline) resolve(false);
        else requestAnimationFrame(check);
      } check();
    })`);
    assert.ok(result, expression);
  };
  const state = () => evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState)');
  const tick = () => evaluate('Number(document.querySelector("#play-host canvas").dataset.tick)');
  const waitTicks = async count => {
    const target = await tick() + count;
    await waitFor(`Number(document.querySelector("#play-host canvas").dataset.tick) >= ${target}`);
  };
  await click("#player-settings");
  const previous = await evaluate(`({ flap: document.querySelector("#player-sprite-flap").value,
    mode: document.querySelector("#generic-movement-mode").value,
    jumps: document.querySelector("#generic-jumps").value })`);
  await setValue("#player-control-mode", mode);
  await setValue("#generic-movement-mode", "side-view");
  assert.match(await evaluate('document.querySelector("#player-control-bindings").textContent'),
    mode === "keyboard-only" ? /Space/ : /Right-click/);
  await setValue("#generic-jumps", "unlimited");
  await setValue("#player-sprite-flap", fullWingbeatId);
  await click("#player-settings-close");
  await click("#play");
  await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
  await click("#play-host canvas");
  await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
  const space = type => cdp("Input.dispatchKeyEvent", {
    type, key: " ", code: "Space", windowsVirtualKeyCode: 32
  });
  const point = await evaluate(`(() => {
    const r = document.querySelector("#play-host canvas").getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  const right = type => cdp("Input.dispatchMouseEvent", { type, ...point, button: "right",
    buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
  const press = async () => {
    if (mode === "keyboard-only") { await space("keyDown"); await space("keyUp"); }
    else { await right("mousePressed"); await right("mouseReleased"); }
  };
  await click("#player-settings");
  await setValue("#player-control-mode", mode === "keyboard-only" ? "keyboard-mouse" : "keyboard-only");
  await click("#player-settings-close");
  await press();
  await waitTicks(2);
  assert.equal((await state()).flapCount, 0, "switching modes during Play immediately disables the previous flap input");
  await click("#player-settings");
  await setValue("#player-control-mode", mode);
  await click("#player-settings-close");
  if (mode === "keyboard-mouse") {
    await space("keyDown"); await space("keyUp");
    await waitTicks(2);
    assert.equal((await state()).flapCount, 0, "Space does not flap in Keyboard + Mouse");
    assert.equal(await evaluate(`!document.querySelector("#play-host canvas").dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }))`), true,
    "canvas context menu is suppressed");
  } else {
    await right("mousePressed"); await right("mouseReleased");
    await waitTicks(2);
    assert.equal((await state()).flapCount, 0, "right-click does not flap in Keyboard Only");
  }
  await press();
  await waitFor('document.querySelector("#play-host img")?.dataset.animation === "flap"');
  const first = await state();
  const source = await evaluate('document.querySelector("#play-host img").src');
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  const startX = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position).x');
  const startY = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position).y');
  const screenshots = new Set();
  const started = Date.now();
  let spam = 0;
  while (await tick() < first.flapUntilTick - 1) {
    await press(); spam++;
    const current = await state();
    assert.equal(current.wingbeatCount, first.wingbeatCount, "extra lift must not start another visual cycle");
    assert.equal(current.wingbeatTick, first.wingbeatTick, "extra lift must not restart the visual cycle clock");
    assert.equal(current.flapUntilTick, first.flapUntilTick, "extra lift preserves the existing cooldown");
    assert.equal(await evaluate('document.querySelector("#play-host img")?.src'), source,
      "spam never replaces the playing one-shot GIF");
    const clip = await evaluate(`(() => {
      const r = document.querySelector("#play-host img").getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 };
    })()`);
    screenshots.add((await cdp("Page.captureScreenshot", { format: "png", clip })).data);
  }
  assert.ok(spam >= 2, "multiple rapid presses exercised within a full wingbeat");
  assert.ok((await state()).flapCount > first.flapCount, "valid repeated presses apply lift while the wingbeat plays");
  const gainedAltitude = startY - await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position).y');
  assert.ok(gainedAltitude > 40, `repeated in-cycle presses visibly gain altitude: ${gainedAltitude}`);
  assert.ok(screenshots.size >= 2, "native Joust wingbeat visibly advances without restarting");
  assert.ok(await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position).x') > startX,
    "horizontal steering stays responsive while the wingbeat runs");
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await waitFor('!document.querySelector("#play-host img[data-animation=flap]")');
  assert.ok(Date.now() - started >= fullWingbeat.durationMs - 100, "the native GIF gets its complete frame-delay duration");
  await waitTicks(3);
  assert.equal((await state()).wingbeatCount, first.wingbeatCount, "extra lift cannot queue a visual cycle at completion");
  assert.equal(await evaluate('!!document.querySelector("#play-host img[data-animation=flap]")'), false);
  assert.equal((await state()).grounded, false, "full wingbeat transitions to airborne soaring");
  const beforeNext = (await state()).flapCount;
  await press();
  await waitFor(`JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).flapCount === ${beforeNext + 1}`);
  const flight = [];
  for (let cycle = 0; cycle < 10; cycle++) {
    await waitFor('!document.querySelector("#play-host img[data-animation=flap]")');
    assert.equal((await state()).grounded, false,
      `consecutive complete Joust wingbeats remain airborne: ${JSON.stringify({ label, cycle, tick: await tick(),
        state: await state(), flight })}`);
    const before = await state();
    flight.push(await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position).y'));
    await press();
    await waitFor(`JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).flapCount === ${before.flapCount + 1}`);
  }
  await waitFor('!document.querySelector("#play-host img[data-animation=flap]")');
  assert.equal((await state()).grounded, false, "the last accepted wingbeat also finishes while airborne");
  assert.ok(flight.at(-1) < flight[0] + 30, "repeated complete Joust wingbeats sustain flight instead of sinking");
  evidence[label] = { mode, completeCycleTicks: fullWingbeat.ticks, inCyclePresses: spam, gainedAltitude,
    immediateInCycleLift: true, noVisualRestartOrQueue: true, liveModeSwitch: true, nativeFramesObserved: screenshots.size, steeringDuringWingbeat: true,
    sustainedFullWingbeats: flight.length, flightDisplacement: flight.at(-1) - flight[0] };
  await click("#stop");
  await click("#player-settings");
  await setValue("#player-sprite-flap", previous.flap);
  await setValue("#generic-movement-mode", previous.mode);
  await setValue("#generic-jumps", previous.jumps);
  await setValue("#player-control-mode", "keyboard-only");
  await click("#player-settings-close");
}

let liveBefore;
try {
  if (process.env.STUDIO_GIF_SEED_DATABASE) {
    const source = new DatabaseSync(resolve(root, process.env.STUDIO_GIF_SEED_DATABASE), { readOnly: true });
    try { await backup(source, resolve(directory, "studio.sqlite")); }
    finally { source.close(); }
  }
  if (idleProject) {
    assert.ok(process.env.STUDIO_GIF_SEED_DATABASE, "existing Idle acceptance requires a disposable database backup");
    assert.match(idleProject, /^[a-z0-9][a-z0-9-]+$/);
    await cp(resolve(root, "games", idleProject), resolve(directory, "games", idleProject), { recursive: true });
  }
  const apiPort = await freePort(), webPort = await freePort();
  const env = {
    STUDIO_API_PORT: String(apiPort), STUDIO_WEB_PORT: String(webPort),
    STUDIO_DATABASE_PATH: relative(root, resolve(directory, "studio.sqlite")),
    STUDIO_GAMES_PATH: relative(root, resolve(directory, "games"))
  };
  const api = start(process.execPath, ["--no-warnings", resolve(root, "studio", "server.mjs")], env);
  const web = start(process.execPath, [
    resolve(root, "games", "sample", "node_modules", "vite", "bin", "vite.js"), "--config", "studio/vite.config.js"
  ], env);
  await Promise.all([ready(`http://127.0.0.1:${apiPort}/api/projects`, api), ready(`http://127.0.0.1:${webPort}`, web)]);
  const profile = resolve(directory, "chrome");
  const chrome = start(process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--window-size=1280,900", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"
  ]);
  let debugPort;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (chrome.child.exitCode !== null) throw new Error(chrome.output());
    try { debugPort = (await readFile(resolve(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch (error) { if (!["ENOENT", "EBUSY"].includes(error.code)) throw error; await delay(100); }
  }
  assert.ok(debugPort, chrome.output());
  const version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
  evidence.browser = version.Browser;
  socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.addEventListener("open", ok, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const request = pending.get(message.id);
      clearTimeout(request.timer);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown" ||
        (message.method === "Runtime.consoleAPICalled" && message.params.type === "error")) errors.push(message.params);
  });
  const target = await cdp("Target.createTarget", { url: "about:blank" }, null);
  sessionId = (await cdp("Target.attachToTarget", { targetId: target.targetId, flatten: true }, null)).sessionId;
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  if (liveOrigin) {
    liveBefore = await liveSnapshot();
    await load(liveOrigin);
    evidence.floor1 = await evaluate(`({
      name: document.querySelector("#project-name").textContent,
      objects: Number(document.querySelector("#map-canvas").dataset.objectCount),
      status: document.querySelector("#status").textContent
    })`);
    assert.match(evidence.floor1.name, /Astraeum Tower.*Floor 1/);
    assert.deepEqual(await controls(), { ambient: true, sprites: false, idleDisabled: true, walkDisabled: true });
  }
  const origin = `http://127.0.0.1:${webPort}`;
  await load(origin);
  if (!liveOrigin) {
    evidence.floor1 = await evaluate(`({
      name: document.querySelector("#project-name").textContent,
      objects: Number(document.querySelector("#map-canvas").dataset.objectCount),
      status: document.querySelector("#status").textContent
    })`);
    assert.match(evidence.floor1.name, /Astraeum Tower.*Floor 1/);
  }
  assert.deepEqual(await controls(), { ambient: true, sprites: false, idleDisabled: true, walkDisabled: true });
  if (process.argv.includes("--tile-paint-only")) {
    await exerciseTilePaint({ origin, click, setValue, evaluate, waitFor, cdp, evidence });
  } else if (process.argv.includes("--skyriders-only")) {
    await exerciseSkyriders({ click, setValue, evaluate, waitFor, evidence });
  } else if (process.argv.includes("--player-lives-only")) {
    await exercisePlayerLives({ origin, directory, click, setValue, selectFile, evaluate, cdp, waitFor, evidence });
  } else if (process.argv.includes("--heat-only")) {
    await exerciseHeat({ origin, directory, click, setValue, selectFile, evaluate, cdp, waitFor, evidence });
  } else if (process.argv.includes("--scrolling-background-only")) {
    await exerciseScrollingBackground({
      origin, idleProject, click, setValue, selectFile, evaluate, cdp, waitFor, captureElement, evidence
    });
  } else if (process.argv.includes("--crowned-rock-only")) {
    await exerciseCrownedRock({ origin, idleProject, click, setValue, evaluate, cdp, waitFor, captureElement, evidence });
  } else if (process.env.STUDIO_PNG_COLLIDER_ONLY) {
    await exercisePngCollider(origin);
    await exerciseJoustLongRock(origin);
  } else {
  if (idleProject) await existingIdle(origin);
  await click("#new-game");
  await setValue("#new-name", "GIF browser fixture");
  await setValue("#new-author", "Automated test");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  assert.deepEqual(await controls(), { ambient: false, sprites: true, idleDisabled: false, walkDisabled: false });
  const gifPath = resolve(directory, "walk.gif"), pngPath = resolve(directory, "idle.png");
  await writeFile(gifPath, Buffer.from("R0lGODlhAgACAIEAAAAAAP8AAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJBwAAACwAAAAAAgACAAAIBgADABgYEAAh+QQJDQAAACwBAAAAAQABAIEAAAAAAP8AAAAAAAAIBAADBAQAOw==", "base64"));
  const png = await evaluate(`(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ff0000";
    context.fillRect(0, 0, 2, 2);
    context.fillStyle = "#0000ff";
    context.fillRect(1, 0, 1, 2);
    return canvas.toDataURL("image/png").split(",")[1];
  })()`);
  await writeFile(pngPath, Buffer.from(png, "base64"));
  const secondPngPath = resolve(directory, "idle2.png"), secondGifPath = resolve(directory, "walk2.gif");
  const secondPng = await evaluate(`(async () => {
    const image = new Image(); image.src = "data:image/png;base64,${png}"; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 2;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    context.fillStyle = "#00ff00"; context.fillRect(0, 0, 1, 2);
    return canvas.toDataURL("image/png").split(",")[1];
  })()`);
  await writeFile(secondPngPath, Buffer.from(secondPng, "base64"));
  const secondGif = Buffer.from(await readFile(gifPath));
  secondGif[17] = 255;
  await writeFile(secondGifPath, secondGif);
  for (const [path, name] of [[gifPath, "Walk fixture"], [pngPath, "Idle fixture"],
    [secondPngPath, "Idle two"], [secondGifPath, "Walk two"]]) {
    await click("#import-assets");
    assert.match(await evaluate('document.querySelector("#asset-import-file").accept'), /image\/gif.*\.gif/);
    await selectFile(path);
    if (path === gifPath) {
      evidence.preview = await evaluate(`({
        summary: document.querySelector("#asset-import-summary").textContent,
        mime: document.querySelector("#asset-preview-images img").src.split(";")[0],
        category: document.querySelector("#asset-import-category").value
      })`);
      assert.match(evidence.preview.summary, /2 frames/);
      assert.equal(evidence.preview.mime, "data:image/gif");
      assert.equal(evidence.preview.category, "character");
      evidence.preview.visibleGifFrames = await visibleGifFrames("#asset-preview-images img");
    }
    await setValue("#asset-import-name", name);
    await setValue("#asset-import-category", path.endsWith(".gif") ? "character" : "prop");
    await setValue("#asset-import-author", "Automated test");
    await setValue("#asset-import-source", "Generated test fixture");
    await click("#asset-import-submit");
    await waitFor('!document.querySelector("#asset-import-dialog").open');
  }
  await click("#player-settings");
  for (const [slot, name] of [["idle", "Idle fixture"], ["walk", "Walk fixture"]]) {
    const assetId = await evaluate(`Array.from(document.querySelector("#player-sprite-${slot}").options)
      .find(option => option.textContent === ${JSON.stringify(name)})?.value`);
    assert.ok(assetId, `${slot} offers the imported artwork in its original category`);
    await setValue(`#player-sprite-${slot}`, assetId);
  }
  await click("#player-settings-close");
  await click("#save");
  await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && document.querySelector("#save").disabled');
  await evaluate("window.gifReloadToken = true");
  await cdp("Page.reload");
  await waitFor('!window.gifReloadToken && document.querySelector("#project-name")?.textContent.includes("GIF browser fixture") && !document.querySelector("#play").disabled');
  await click("#player-settings");
  evidence.assignments = await evaluate(`({
    idle: document.querySelector("#player-sprite-idle").selectedOptions[0].textContent,
    walk: document.querySelector("#player-sprite-walk").selectedOptions[0].textContent
  })`);
  assert.deepEqual(evidence.assignments, { idle: "Idle fixture", walk: "Walk fixture" });
  await click("#player-settings-close");
  await exercisePlay("singleSection");
  await click("#player-settings");
  await setValue("#player-sprite-player", "1");
  assert.equal(await evaluate('document.querySelector("#player-sprite-inherit").checked'), true);
  assert.equal(await evaluate('document.querySelector("#player-sprite-idle").disabled'), true);
  await click("#player-settings-close");
  await exercisePlay("player2Inherited");
  await click("#player-settings");
  await click("#player-sprite-inherit");
  for (const [slot, name] of [["idle", "Idle two"], ["walk", "Walk two"]]) {
    const id = await evaluate(`Array.from(document.querySelector("#player-sprite-${slot}").options)
      .find(option => option.textContent === ${JSON.stringify(name)}).value`);
    await setValue(`#player-sprite-${slot}`, id);
  }
  await click("#player-settings-close");
  await click("#save");
  await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && document.querySelector("#save").disabled');
  await evaluate("window.gifReloadToken = true");
  await cdp("Page.reload");
  await waitFor('!window.gifReloadToken && document.querySelector("#project-name")?.textContent.includes("GIF browser fixture") && !document.querySelector("#play").disabled');
  await click("#player-settings");
  const savedPlayerIds = [];
  for (const [index, idle, walk] of [["0", "Idle fixture", "Walk fixture"], ["1", "Idle two", "Walk two"]]) {
    await setValue("#player-sprite-player", index);
    assert.deepEqual(await evaluate(`({
      idle: document.querySelector("#player-sprite-idle").selectedOptions[0].textContent,
      walk: document.querySelector("#player-sprite-walk").selectedOptions[0].textContent
    })`), { idle, walk }, `Player ${Number(index) + 1} assignments survive reopening`);
    savedPlayerIds.push(await evaluate(`({
      idle: document.querySelector("#player-sprite-idle").value,
      walk: document.querySelector("#player-sprite-walk").value
    })`));
  }
  await click("#player-settings-close");
  for (const [index, sprites] of savedPlayerIds.entries()) for (const id of Object.values(sprites)) {
    await click(`.asset-card[data-asset-id="${id}"]`);
    await click("#delete-asset");
    assert.equal(await evaluate('document.querySelector("#asset-delete-dialog").open'), false,
      `deletion dialog is blocked for Player ${index + 1}'s assigned artwork`);
    assert.match(await evaluate('document.querySelector("#status").textContent'), /Player Settings/);
  }
  evidence.twoPlayerAssignments = savedPlayerIds;
  evidence.deletionBlockedForBothPlayers = true;
  const secondSample = { x: -0.5, y: -0.5, rgba: [0, 255, 0, 255],
    walkSource: `data:image/gif;base64,${secondGif.toString("base64")}` };
  await exercisePlay("player2SingleSection", secondSample);
  assert.equal(evidence.player2SingleSection.start.x, evidence.singleSection.start.x - 32,
    "Player 2 previews its own start");
  const projectMaps = await (await fetch(`${origin}/api/projects`)).json();
  const testMap = projectMaps.maps.find(map => map.name === "GIF browser fixture");
  assert.ok(testMap);
  const testMapUrl = `${origin}/api/projects/${testMap.projectId}/maps/${testMap.mapId}`;
  const testSaved = await (await fetch(testMapUrl)).json();
  const originalFlap = evidence.existingIdle?.assignments.flap;
  let fullGif;
  if (originalFlap) {
    const response = await fetch(`${origin}/api/projects/${idleProject}/assets/${originalFlap}`);
    assert.equal(response.status, 200);
    fullGif = Buffer.from(await response.arrayBuffer());
  } else {
    fullGif = Buffer.from(await readFile(gifPath));
    fullGif[fullGif.indexOf(Buffer.from([0x21, 0xf9, 4])) + 4] = 49;
  }
  fullWingbeat = oneWingbeat(`data:image/gif;base64,${fullGif.toString("base64")}`);
  const fullGifPath = resolve(directory, "full-wingbeat.gif");
  await writeFile(fullGifPath, fullGif);
  await click("#import-assets");
  await selectFile(fullGifPath);
  await setValue("#asset-import-name", "Full wingbeat flight test");
  await setValue("#asset-import-category", "character");
  await setValue("#asset-import-author", "Disposable test copy; original credits retained in source project");
  await setValue("#asset-import-source", originalFlap ? `Read-only copy of ${idleProject}/${originalFlap}` : "Generated test fixture");
  await click("#asset-import-submit");
  await waitFor('!document.querySelector("#asset-import-dialog").open');
  await click("#player-settings");
  fullWingbeatId = await evaluate(`Array.from(document.querySelector("#player-sprite-flap").options)
    .find(option => option.textContent === "Full wingbeat flight test").value`);
  await click("#player-settings-close");
  evidence.fullWingbeatSource = { originalAsset: originalFlap ?? "synthetic", bytes: fullGif.length,
    ticks: fullWingbeat.ticks, durationMs: fullWingbeat.durationMs };
  const platformDocument = structuredClone(testSaved.document);
  const { createDesignObject } = await import("../../games/generic-grid-v1/src/project.js");
  platformDocument.objects.push(...Array.from({ length: 16 }, (_, index) =>
    createDesignObject(`flap-platform-${index}`, "generic-block", { x: 768 + 32 * index, y: 1088 }, index + 10)));
  const platformSave = await fetch(testMapUrl, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ projectId: testMap.projectId, model: "generic-grid-v1", document: platformDocument })
  });
  assert.equal(platformSave.status, 200);
  await evaluate("window.gifReloadToken = true");
  await cdp("Page.reload");
  await waitFor('!window.gifReloadToken && document.querySelector("#project-name")?.textContent.includes("GIF browser fixture") && !document.querySelector("#play").disabled');
  await click("#player-settings");
  for (const [index, walkName] of [["0", "Walk fixture"], ["1", "Walk two"]]) {
    await setValue("#player-sprite-player", index);
    const flapId = await evaluate(`Array.from(document.querySelector("#player-sprite-flap").options)
      .find(option => option.textContent === ${JSON.stringify(walkName)}).value`);
    await setValue("#player-sprite-flap", flapId);
    await setValue("#player-sprite-air-idle", savedPlayerIds[index === "0" ? 1 : 0].idle);
  }
  await setValue("#generic-movement-mode", "side-view");
  await setValue("#generic-jumps", "fixed");
  await setValue("#generic-jump-count", "3");
  await click("#player-settings-close");
  await click("#save");
  await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && document.querySelector("#save").disabled');
  const flapSaved = await (await fetch(testMapUrl)).json();
  assert.equal(flapSaved.document.movementMode, "side-view");
  assert.equal(flapSaved.document.jumpsPerAirtime, 3);
  assert.equal(flapSaved.document.playerSprites.flap, savedPlayerIds[0].walk);
  assert.equal(flapSaved.document.player2Sprites.flap, savedPlayerIds[1].walk);
  assert.deepEqual(flapSaved.document.playerSprites, { ...savedPlayerIds[0], flap: savedPlayerIds[0].walk,
    airIdle: savedPlayerIds[1].idle },
    "adding Jump / Flap preserves Player 1 Idle and Walk");
  assert.deepEqual(flapSaved.document.player2Sprites, { ...savedPlayerIds[1], flap: savedPlayerIds[1].walk,
    airIdle: savedPlayerIds[0].idle },
    "adding Jump / Flap preserves Player 2 Idle and Walk");
  await evaluate("window.gifReloadToken = true");
  await cdp("Page.reload");
  await waitFor('!window.gifReloadToken && document.querySelector("#project-name")?.textContent.includes("GIF browser fixture") && !document.querySelector("#play").disabled');
  await click("#player-settings");
  assert.equal(await evaluate('document.querySelector("#generic-movement-mode").value'), "side-view");
  assert.equal(await evaluate('document.querySelector("#generic-jump-count").value'), "3");
  for (const [index, sprites] of savedPlayerIds.entries()) {
    await setValue("#player-sprite-player", String(index));
    assert.equal(await evaluate('document.querySelector("#player-sprite-flap").value'), sprites.walk,
      `Player ${index + 1} Jump / Flap restores on reopen`);
    assert.equal(await evaluate('document.querySelector("#player-sprite-air-idle").value'), savedPlayerIds[1 - index].idle,
      `Player ${index + 1} Air Idle restores on reopen`);
  }
  await click("#player-sprite-inherit");
  assert.equal(await evaluate('document.querySelector("#player-sprite-air-idle").disabled'), true);
  assert.equal(await evaluate('document.querySelector("#player-sprite-air-idle").value'), savedPlayerIds[1].idle,
    "Player 2 inherits Player 1 Air Idle");
  await click("#player-sprite-inherit");
  await setValue("#player-sprite-air-idle", savedPlayerIds[0].idle);
  await setValue("#player-sprite-idle", savedPlayerIds[1].idle);
  await setValue("#player-sprite-walk", savedPlayerIds[1].walk);
  await setValue("#player-sprite-flap", savedPlayerIds[1].walk);
  await setValue("#player-sprite-player", "0");
  await click("#player-settings-close");
  evidence.airIdleSaveReopenAndInheritance = true;
  await exerciseFlap("singleSectionFlap", [0, 255, 0, 255], [255, 0, 0, 255]);
  await exerciseWingbeatControls("singleKeyboardWingbeat", "keyboard-only");
  await exerciseWingbeatControls("singleMouseWingbeat", "keyboard-mouse");
  await click("#section-add");
  await click('#section-placement [data-direction="east"]');
  await click("#section-confirm");
  await click("#player-settings");
  await setValue("#player-sprite-player", "1");
  await click("#player-settings-close");
  await exerciseFlap("connectedFlap", [255, 0, 0, 255], [0, 255, 0, 255]);
  await exerciseWingbeatControls("connectedKeyboardWingbeat", "keyboard-only");
  await exerciseWingbeatControls("connectedMouseWingbeat", "keyboard-mouse");
  await exercisePlay("player2ConnectedSections", secondSample);
  await click("#player-settings");
  await setValue("#player-sprite-player", "0");
  await click("#player-settings-close");
  await exercisePlay("connectedSections");
  await click("#save");
  await waitFor('document.querySelector("#status").textContent === "Map saved to the local Studio database." && document.querySelector("#save").disabled');
  }
  assert.deepEqual(errors, [], "no startup, event-binding, import or Play browser errors");
  if (liveBefore) {
    assert.deepEqual(await liveSnapshot(), liveBefore, "live saved games, including Joust, remain unchanged");
    evidence.liveSavedDataUnchanged = true;
  }
  if (process.env.STUDIO_GIF_EVIDENCE_FILE) {
    await writeFile(process.env.STUDIO_GIF_EVIDENCE_FILE, JSON.stringify(evidence, null, 2));
  }
  console.log(JSON.stringify(evidence, null, 2));
  console.log(process.argv.includes("--tile-paint-only")
    ? "Tile Paint drag, one placement, Undo/Redo, direct collider editing, retiling, save/reopen and ZIP pixels passed."
    : process.argv.includes("--skyriders-only")
    ? "Skyriders shared workspace, copy protection, solo/pair preview and same-tab save/switch/reopen passed."
    : process.argv.includes("--player-lives-only")
    ? "Real-browser Starting lives 1/3/Infinite, native number arrows, independent Player 2, Save/reopen, restart and safe full-health respawn passed in both Play paths using disposable storage."
    : process.argv.includes("--heat-only")
    ? "Real-browser Heat Field authoring, save/reopen, animated pixels, HP, local tint/contact/takeoff and non-solid PNG/GIF heat passed in both Play paths using disposable storage."
    : process.argv.includes("--scrolling-background-only")
    ? "Real-browser 1560x156 panorama authoring/reopen, height-fit span, centered seam camera, panel 10/1 flight in both directions and stationary animated contact/area heat passed in disposable storage."
    : process.argv.includes("--crowned-rock-only")
    ? "Real-browser existing crowned-rock selection, isolated stock edit, Undo/Redo, Save/reopen, artwork transforms and single/connected landing passed in disposable storage."
    : process.env.STUDIO_PNG_COLLIDER_ONLY
    ? "Real-browser PNG import/preview, placement, Inspector, save/reopen, collision in both Play paths and supported export passed in disposable storage."
    : "Real-browser GIF import/preview, Idle/Walk save/reopen, left/right/stop and connected Play passed in disposable storage.");
} finally {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  for (const child of children.reverse()) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const exited = new Promise(ok => child.once("exit", ok));
    child.kill("SIGTERM");
    await exited;
  }
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
