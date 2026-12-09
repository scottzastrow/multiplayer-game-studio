import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseAssetUpload } from "../asset-import.js";
import { importedAssetDefinition } from "../project-assets.js";
import { resizePngPlacement, resizePngPlacementFromHandle, validateImageCollider } from "../imported-collision.js";
import { bindColliderPreview } from "../src/collider-preview.js";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import * as tower from "../../games/astraeum-tower/src/project.js";
import { register } from "node:module";

register(new URL("./public-runtime-loader.mjs", import.meta.url));
const { validateFloorDocument, createDesignObject, ASSET_CATALOG } =
  await import("../../games/generic-grid-v1/src/project.js");
const { genericPlayerRenderer, genericPreview, opaqueImageBottom } =
  await import("../../games/generic-grid-v1/src/runtime.js");
const { createGenericCampaign } = await import("../../games/generic-grid-v1/src/package-adapter.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
const { validateGameCampaign } = await import("@multiplayer-game/theme-sdk");
const { createConnectedPreview } = await import("../extensions/connected-play.js");

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const gif = Buffer.from(
  "R0lGODlhAgACAIEAAAAAAP8AAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJBwAAACwAAAAAAgACAAAIBgADABgYEAAh+QQJDQAAACwBAAAAAQABAIEAAAAAAP8AAAAAAAAIBAADBAQAOw==",
  "base64"
);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEElEQVR4nGP8zwABTFCaAQARJQED72uL6QAAAABJRU5ErkJggg==",
  "base64"
);
const html = await readFile(resolve(root, "studio", "index.html"), "utf8");
assert.match(html, /id="asset-import-file"[^>]*accept="[^"]*image\/gif[^"]*\.gif/);
assert.match(html, /id="asset-collider-preview" aria-label="[^"]*any edge or corner to resize/);
assert.doesNotMatch(html, /id="asset-collider-(?:x|y|width|height)"/);
for (const id of ["generic-player-sprites", "generic-movement-mode", "generic-jumps", "generic-jump-count",
  "player-sprite-player", "player-sprite-inherit", "player-sprite-idle", "player-sprite-walk", "player-sprite-flap",
  "player-sprite-air-idle", "generic-bump-on-jump", "generic-bump-on-jump-value"]) {
  assert.equal([...html.matchAll(new RegExp(`id="${id}"`, "g"))].length, 1, `${id} must exist exactly once`);
}
const parsed = parseAssetUpload("pixel-walk.gif", gif);
assert.deepEqual([parsed.images[0].width, parsed.images[0].height, parsed.animations], [2, 2, 2]);
assert.deepEqual(parsed.images[0].bytes, gif);
for (const invalid of [gif.subarray(0, -1), Buffer.concat([gif, Buffer.from([0])]), Buffer.from("not gif")]) {
  assert.throws(() => parseAssetUpload("broken.gif", invalid), TypeError);
}
assert.throws(() => parseAssetUpload("walk.png", gif), /PNG/);

const paddedRecord = { name: "Padded platform", width: 256, height: 128, format: "png", category: "prop",
  collision: { x: 32, y: 32, width: 192, height: 96 } };
for (const project of [generic, tower]) {
  const model = project === generic ? generic.MODEL : "astraeum-floor-v2";
  const assets = { ...project.ASSET_CATALOG, padded: importedAssetDefinition(paddedRecord, model) };
  const object = project === generic ? project.createDesignObject("padded", "padded", { x: 896, y: 1152 }, 9, assets)
    : project.createDesignObject("padded", "padded", { x: 1024, y: 1280 }, 9, {}, assets);
  const rect = project.collisionRect(object);
  assert.deepEqual(rect, { x: 928, y: 1184, width: 192, height: 96 }, "image coordinates honor each model's pivot");
  const resized = resizePngPlacement(object, assets.padded, { width: 512, height: 256 });
  assert.equal(resized.collision.width, object.collision.width * 2);
  assert.equal(resized.collision.y, object.collision.y * 2);
  assert.deepEqual(assets.padded.defaultCollision, object.collision, "copy resizing does not mutate asset default");
  const baseDocument = project === generic ? project.createDocument("collider", "Collider")
    : project.createFloorDocument();
  const design = { ...baseDocument, bounds: { width: 2048, height: 2048 }, objects: [...baseDocument.objects, object] };
  assert.deepEqual(project.validateFloorDocument(design, assets).objects.find(item => item.id === "padded"), object);
  assert.throws(() => project.validateFloorDocument({ ...design, objects: [...baseDocument.objects,
    { ...object, collision: { ...object.collision, width: 9999 } }] }, assets), /Collider/);
  {
    const { x: px, y: py } = assets.padded.pivot;
    const withExtra = { ...object, attachedColliders: [{ id: "box-1", x: 32 - px, y: -py, width: 64, height: 32 }] };
    const withExtraDocument = { ...design, objects: [...baseDocument.objects, withExtra] };
    assert.deepEqual(project.validateFloorDocument(withExtraDocument, assets).objects.at(-1), withExtra,
      "both models accept independently identified attached PNG colliders");
    assert.deepEqual(project.placementColliders(withExtra).map(({ id, x, y, width, height }) =>
      ({ id, x, y, width, height })), [
      { id: "primary", x: 928, y: 1184, width: 192, height: 96 },
      { id: "box-1", x: 928, y: 1152, width: 64, height: 32 }
    ]);
    assert.deepEqual(resizePngPlacement(withExtra, assets.padded, { width: 512, height: 256 }).attachedColliders,
      [{ id: "box-1", x: (32 - px) * 2, y: -py * 2, width: 128, height: 64 }],
      "proportional artwork resizing scales every extra collider and its offset");
    for (const invalid of [
      [{ id: "box-1", x: 32, y: 0, width: 64, height: 32 }, { id: "box-1", x: 0, y: 0, width: 32, height: 32 }],
      [{ id: "invalid", x: 0, y: 0, width: 32, height: 32 }],
      [{ id: "box-1", x: 240 - px, y: -py, width: 32, height: 32 }]
    ]) {
      assert.throws(() => project.validateFloorDocument({ ...design,
        objects: [...baseDocument.objects, { ...object, attachedColliders: invalid }] }, assets), /Attached collider|Collider/);
    }
    const standalone = project === generic
      ? project.createDesignObject("free-box", "generic-collision", { x: 1409, y: 1301 }, 9)
      : project.createDesignObject("free-box", "collision-box", { x: 1409, y: 1301 }, 9);
    standalone.collision = { x: 0, y: 0, width: 93, height: 45 };
    const withStandalone = { ...design, objects: [...design.objects, standalone] };
    assert.deepEqual(project.validateFloorDocument(withStandalone, assets).objects.at(-1), standalone,
      "standalone off-grid edges do not require a replacement asset or size field");
    assert.deepEqual(project.objectBounds(standalone), { x: 1409, y: 1301, width: 93, height: 45 });
    assert.equal(project.hitTest(withStandalone, { x: 1495, y: 1340 }, () => true, assets)?.id, standalone.id,
      "standalone hit testing covers the complete resized rectangle");
    for (const collision of [null, { x: 0, y: 0, width: 0, height: 45 },
      { x: 0, y: 0, width: Infinity, height: 45 }, { x: 0, y: 0, width: 900, height: 45 }]) {
      assert.throws(() => project.validateFloorDocument({ ...withStandalone,
        objects: [...design.objects, { ...standalone, collision }] }, assets), /collider|Collider/);
    }
  }
}
assert.throws(() => validateImageCollider({ x: 0, y: 0, width: NaN, height: 1 }, paddedRecord), /Collider/);

let previewRect = { x: 20, y: 20, width: 100, height: 60 };
const previewHandlers = new Map();
const previewCanvas = {
  width: 256, height: 128,
  addEventListener(name, handler) { previewHandlers.set(name, handler); },
  getBoundingClientRect() { return { x: 0, y: 0, width: 256, height: 128 }; },
  setPointerCapture() {}
};
bindColliderPreview(previewCanvas, () => ({ rect: previewRect }), rect => { previewRect = rect; });
const previewPointer = (name, x, y) => previewHandlers.get(name)({
  button: 0, pointerId: 1, clientX: x, clientY: y, preventDefault() {}
});
const dragPreview = (fromX, fromY, toX, toY) => {
  previewPointer("pointerdown", fromX, fromY);
  previewPointer("pointermove", toX, toY);
  previewPointer("pointerup", toX, toY);
};
dragPreview(120, 50, 130, 50);
assert.deepEqual(previewRect, { x: 20, y: 20, width: 110, height: 60 }, "right edge changes only width");
dragPreview(20, 50, 25, 50);
assert.deepEqual(previewRect, { x: 25, y: 20, width: 105, height: 60 }, "left edge keeps opposite edge fixed");
dragPreview(70, 20, 70, 25);
assert.deepEqual(previewRect, { x: 25, y: 25, width: 105, height: 55 }, "top edge keeps opposite edge fixed");
dragPreview(70, 80, 70, 85);
assert.deepEqual(previewRect, { x: 25, y: 25, width: 105, height: 60 }, "bottom edge changes only height");
dragPreview(80, 50, 90, 55);
assert.deepEqual(previewRect, { x: 35, y: 30, width: 105, height: 60 }, "dragging inside moves the whole collider");
dragPreview(140, 90, 145, 95);
assert.deepEqual(previewRect, { x: 35, y: 30, width: 110, height: 65 }, "corner drag resizes both edges");

const longRockRecord = { name: "Joust platform long", width: 778, height: 153, format: "png", category: "prop",
  collision: { x: 10, y: 42, width: 767, height: 99 } };
const longRockCatalog = { ...ASSET_CATALOG, longRock: importedAssetDefinition(longRockRecord, generic.MODEL) };
const towerLongRockCatalog = { ...tower.ASSET_CATALOG,
  longRock: importedAssetDefinition(longRockRecord, "astraeum-floor-v2") };
const towerLongRock = tower.createDesignObject("imported-long-rock", "longRock", { x: 400, y: 800 }, 9000, {},
  towerLongRockCatalog);
const towerBase = tower.createFloorDocument();
const towerDesign = { ...towerBase, bounds: { width: 2048, height: 2048 },
  objects: [...towerBase.objects, towerLongRock] };
const towerMap = tower.createFloorSection(towerDesign, towerLongRockCatalog);
assert.equal(towerMap.collisions.some(collision => collision.objectId === towerLongRock.id), false,
  "Astraeum omits arbitrary-size PNGs from the SDK navigation/physics map");
assert.deepEqual(tower.collisionRects(towerDesign, towerLongRockCatalog).at(-1), tower.collisionRect(towerLongRock),
  "Astraeum keeps the PNG's exact authored rectangle for runtime collision");
const longRockBounds = { width: 2048, height: 2048 };
const resizeAsset = importedAssetDefinition(paddedRecord, generic.MODEL);
const resizeCatalog = { ...ASSET_CATALOG, padded: resizeAsset };
const resizeObject = createDesignObject("padded-resize", "padded", { x: 896, y: 1152 }, 9, resizeCatalog);
const cornerResize = resizePngPlacementFromHandle(resizeObject, resizeAsset, { x: 1, y: 1 },
  { x: 1408, y: 1408 }, generic.objectBounds(resizeObject, resizeCatalog), longRockBounds);
assert.deepEqual(cornerResize.transform, resizeObject.transform, "southeast handle preserves the opposite corner");
assert.ok(Math.abs(cornerResize.size.width / cornerResize.size.height - 2) < 0.01,
  "corner handles preserve aspect ratio");
assert.ok(Math.abs(cornerResize.collision.width / resizeObject.collision.width -
  cornerResize.size.width / resizeAsset.size.width) < 0.01, "corner handle scales collider with artwork");
const eastResize = resizePngPlacementFromHandle(resizeObject, resizeAsset, { x: 1, y: 0 },
  { x: 1408, y: 1216 }, generic.objectBounds(resizeObject, resizeCatalog), longRockBounds);
assert.equal(eastResize.size.width, 512, "side handle uses horizontal drag to scale proportionally");
assert.equal(eastResize.size.height, 256);
assert.ok(Math.abs(eastResize.transform.y + eastResize.size.height / 2 - 1216) <= 1,
  "side handle centers the perpendicular axis");
async function playLongRock(size, side = false, connected = false) {
  const design = generic.createDocument("long-rock", "Joust long rock");
  design.movementMode = "side-view";
  design.playerSprites = { idle: null, walk: null };
  const rock = createDesignObject("long-rock", "longRock", { x: 300, y: 1000 }, 9, longRockCatalog);
  const placement = size ? resizePngPlacement(rock, longRockCatalog.longRock, size) : rock;
  const rect = generic.collisionRect(placement);
  design.objects.push(placement);
  design.objects.find(object => object.assetId === "generic-player").transform = side
    ? { x: 256, y: 1056 }
    : { x: 384, y: 704 };
  design.objects.find(object => object.assetId === "generic-player-2").transform = { x: 1536, y: 512 };
  const navigationMap = generic.createFloorMap(design, longRockCatalog);
  assert.equal(navigationMap.collisions.some(collision => collision.objectId === placement.id), false,
    "off-grid PNG collision is kept out of the SDK's shared nav/physics geometry");
  assert.deepEqual(generic.collisionRect(placement), rect, "authored bounds remain exact");
  const offsetX = connected ? -2048 : 0;
  const options = connected ? createConnectedPreview([
    { sectionId: "root", mapId: design.id, gridX: -1, gridY: 0, document: design },
    { sectionId: "east", mapId: "empty", gridX: 0, gridY: 0,
      document: generic.createEmptyLevelDocument("empty", "Empty") }
  ], { mapId: design.id, model: generic.MODEL, assetCatalog: longRockCatalog }).options
    : genericPreview(design, longRockCatalog);
  const game = await createLocalGame(options);
  return { game, rect, offsetX, player: () => connected ? game.snapshot.player : game.snapshot.players[0] };
}
for (const size of [undefined, { width: 601, height: 118 }]) for (const connected of [false, true]) {
  const { game, rect, player } = await playLongRock(size, false, connected);
  try {
    for (let tick = 0; tick < 110; tick += 1) game.step();
    assert.ok(Math.abs(player().position.y - (rect.y - 8)) < 0.000001,
      `${connected ? "connected " : ""}${size ? "off-grid resized" : "native-size"} Joust rock lands at its authored top edge`);
  } finally { game.dispose(); }
  const side = await playLongRock(size, true, connected);
  try {
    const start = { ...side.player().position };
    const targetX = side.rect.x + side.offsetX - 8;
    side.game.sendInput("player", { type: "move", x: 1, y: 0 });
    for (let tick = 0; tick < 30 && side.player().position.x < targetX; tick += 1) {
      side.game.step();
    }
    assert.ok(Math.abs(side.player().position.x - targetX) < 0.000001,
      `${connected ? "connected " : ""}${size ? "off-grid resized" : "native-size"} Joust rock blocks at its authored side edge`);
    assert.ok(start.x < targetX);
  } finally { side.game.dispose(); }
}
const paddedCatalog = { ...ASSET_CATALOG, padded: importedAssetDefinition(paddedRecord, generic.MODEL) };
const platform = createDesignObject("padded", "padded", { x: 896, y: 1152 }, 9, paddedCatalog);
for (const connected of [false, true]) for (const solid of [true, false]) {
  const makeGame = (sideView, sideStart = false) => {
    const design = generic.createDocument("png-platform", "PNG platform");
    if (sideView) design.movementMode = "side-view";
    if (sideStart) design.objects[0].transform = { x: 864, y: 1184 };
    design.objects.push({ ...platform, collision: solid ? platform.collision : null });
    const options = connected ? createConnectedPreview([
      { sectionId: "root", mapId: design.id, gridX: -1, gridY: 0, document: design },
      { sectionId: "east", mapId: "empty", gridX: 0, gridY: 0,
        document: generic.createEmptyLevelDocument("empty", "Empty") }
    ], { mapId: design.id, model: generic.MODEL, assetCatalog: paddedCatalog }).options
      : genericPreview(design, paddedCatalog);
    return createLocalGame(options);
  };
  const player = game => connected ? game.snapshot.player : game.snapshot.players[0];
  const ox = connected ? -2048 : 0;
  const landing = await makeGame(true);
  try {
    for (let i = 0; i < 110; i++) landing.step();
    assert.equal(player(landing).position.y, solid ? 1184 - 8 : 2048 - 8,
      `${connected ? "connected" : "single"}: rider lands on collider top, or passes Decorative image`);
  } finally { landing.dispose(); }
  const side = await makeGame(false, true);
  try {
    side.sendInput("player", { type: "move", x: 1, y: 0 });
    for (let i = 0; i < 80; i++) side.step();
    assert.equal(player(side).position.x, ox + (solid ? 928 - 8 : 880 + 80 * 4),
      "solid side blocks; Decorative copy is traversable");
  } finally { side.dispose(); }
}
const exportDesign = generic.createDocument("png-export", "PNG export");
exportDesign.objects.push(platform);
const exported = createGenericCampaign({ model: generic.MODEL, startingMapId: exportDesign.id,
  levels: [{ mapId: exportDesign.id, model: generic.MODEL,
    sections: [{ sectionId: "root", mapId: exportDesign.id, gridX: 0, gridY: 0, document: exportDesign }] }]
}, paddedCatalog, [{ asset_id: "padded", sha256: "a".repeat(64), source_path: "padded.png",
  source_filename: "padded.png", author: "Test", source: "Disposable fixture" }]);
validateGameCampaign(exported.campaign);
const exportedMap = exported.campaign.levels[0].map.sections[0].map;
const attached = exportedMap.collisions.find(collision => collision.id === "collision-padded");
assert.deepEqual(attached.shape, { type: "rect", width: 192, height: 96 });
assert.deepEqual(exportedMap.objects.find(object => object.id === attached.objectId).position, { x: 1024, y: 1232 });
assert.equal(exportedMap.objects.find(object => object.id === attached.objectId).properties.alpha, 0,
  "offset collider exports as its own invisible Engine shape without moving artwork");

const testDir = await mkdtemp(resolve(root, "studio", "data", "gif-test-"));
let service;
try {
  const listener = createServer();
  await new Promise((ok, fail) => listener.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = listener.address().port;
  await new Promise((ok, fail) => listener.close(error => error ? fail(error) : ok()));
  let output = "";
  service = spawn(process.execPath, ["--no-warnings", resolve(root, "studio", "server.mjs")], {
    cwd: root,
    env: { ...process.env, STUDIO_API_PORT: String(port),
      STUDIO_DATABASE_PATH: relative(root, resolve(testDir, "studio.sqlite")),
      STUDIO_GAMES_PATH: relative(root, resolve(testDir, "games")) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  service.stdout.on("data", data => { output += data; });
  service.stderr.on("data", data => { output += data; });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (service.exitCode !== null) throw new Error(`Studio API exited during GIF test: ${output}`);
    try { if ((await fetch(`${origin}/api/projects`)).ok) { ready = true; break; } }
    catch (error) { if (error.cause?.code !== "ECONNREFUSED") throw error; }
    await delay(100);
  }
  assert.ok(ready, `Studio API must start: ${output}`);
  const post = async (path, body) => fetch(`${origin}${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
  const projectResponse = await post("/api/projects", {
    name: "GIF test", author: "Test", width: 2048, height: 2048, model: "generic-grid-v1"
  });
  assert.equal(projectResponse.status, 201);
  const { projectId, mapId, document: initialDocument } = await projectResponse.json();
  const base = `/api/projects/${projectId}/assets`;
  const payload = { filename: "pixel-walk.gif", data: gif.toString("base64"),
    name: "Pixel Walk", category: "character", author: "Test", source: "GIF fixture" };
  const previewResponse = await post(`${base}/preview`, payload);
  assert.equal(previewResponse.status, 200);
  const preview = await previewResponse.json();
  assert.equal(preview.images[0].format, "gif");
  assert.equal(preview.animations, 2);
  assert.deepEqual(Buffer.from(preview.images[0].data, "base64"), gif);
  const importedResponse = await post(base, payload);
  assert.equal(importedResponse.status, 201);
  const record = (await importedResponse.json()).assets[0];
  assert.equal(record.format, "gif");
  assert.deepEqual(await readFile(resolve(testDir, "games", projectId, "assets",
    record.importId, `${record.assetId}.gif`)), gif);
  const served = await fetch(`${origin}${base}/${record.assetId}`);
  assert.equal(served.headers.get("content-type"), "image/gif");
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), gif);
  assert.equal((await post(base, payload)).status, 409);

  const pngPayload = { ...payload, filename: "pixel-idle.png", data: png.toString("base64"),
    name: "Pixel Idle", category: "prop", collision: { x: 0, y: 1, width: 2, height: 1 } };
  for (const collision of [{ x: -1, y: 0, width: 1, height: 1 },
    { x: 0, y: 0, width: 0, height: 1 }, { x: 1, y: 0, width: 2, height: 1 },
    { x: 0, y: 0, width: 1, height: 1, extra: true }]) {
    assert.equal((await post(base, { ...pngPayload, collision })).status, 400, "invalid asset collider rejected before publishing");
  }
  assert.equal((await post(base, { ...payload, collision: pngPayload.collision })).status, 400, "GIF cannot declare PNG collision");
  const pngResponse = await post(base, pngPayload);
  assert.equal(pngResponse.status, 201);
  const idle = (await pngResponse.json()).assets[0];
  assert.equal(idle.format, "png");
  assert.deepEqual(idle.collision, pngPayload.collision);
  assert.deepEqual((await (await fetch(`${origin}${base}`)).json()).assets.find(row => row.assetId === idle.assetId).collision,
    pngPayload.collision, "asset collider restores from SQLite listing");
  assert.deepEqual(Buffer.from(await (await fetch(`${origin}${base}/${idle.assetId}`)).arrayBuffer()), png);
  const catalog = { ...ASSET_CATALOG,
    [record.assetId]: importedAssetDefinition(record, "generic-grid-v1"),
    [idle.assetId]: importedAssetDefinition(idle, "generic-grid-v1") };
  assert.deepEqual(createDesignObject("solid-png", idle.assetId, { x: 200, y: 200 }, 5, catalog).collision,
    pngPayload.collision, "new placements copy default");
  assert.equal(createDesignObject("legacy-png", "legacy", { x: 200, y: 200 }, 5,
    { ...catalog, legacy: importedAssetDefinition({ ...idle, collision: undefined }, "generic-grid-v1") }).collision,
    null, "legacy import stays Decorative");
  const design = validateFloorDocument({
    ...initialDocument, playerSprites: { idle: idle.assetId, walk: record.assetId }
  }, catalog);
  assert.deepEqual(design.playerSprites, { idle: idle.assetId, walk: record.assetId });
  for (const category of ["prop", "item", "character"]) {
    const categoryCatalog = { ...catalog,
      [idle.assetId]: importedAssetDefinition({ ...idle, category }, "generic-grid-v1") };
    assert.deepEqual(validateFloorDocument(design, categoryCatalog).playerSprites, design.playerSprites,
      `Idle accepts imported ${category} PNGs without changing Walk`);
    const soaring = { ...design, playerSprites: { ...design.playerSprites, airIdle: idle.assetId } };
    assert.deepEqual(validateFloorDocument(soaring, categoryCatalog).playerSprites, soaring.playerSprites,
      `Air Idle accepts imported ${category} PNGs without changing existing slots`);
  }
  const legacyCatalog = { ...catalog,
    [idle.assetId]: importedAssetDefinition({ ...idle, format: undefined }, "generic-grid-v1") };
  assert.deepEqual(validateFloorDocument(design, legacyCatalog).playerSprites, design.playerSprites,
    "legacy imported PNG records without format remain selectable");
  assert.throws(() => validateFloorDocument({ ...design,
    playerSprites: { ...design.playerSprites, idle: "generic-player" }
  }, catalog), /Idle requires an imported PNG/);
  assert.throws(() => validateFloorDocument(design, { ...catalog,
    [record.assetId]: importedAssetDefinition({ ...record, category: "prop" }, "generic-grid-v1")
  }), /Walk requires an imported character GIF/);
  assert.throws(() => validateFloorDocument({
    ...design, playerSprites: { idle: record.assetId, walk: idle.assetId }
  }, catalog), /Idle requires/);
  assert.throws(() => validateFloorDocument({
    ...design, playerSprites: { idle: idle.assetId, walk: idle.assetId }
  }, catalog), /Walk requires/);
  const saved = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ projectId, model: "generic-grid-v1", document: design })
  });
  assert.equal(saved.status, 200, JSON.stringify(await saved.json()));
  const reopened = await (await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`)).json();
  assert.deepEqual(reopened.document.playerSprites, design.playerSprites, "Save and reopen retain both assignments");
  assert.equal((await (await fetch(`${origin}${base}`)).json()).assets
    .find(asset => asset.assetId === idle.assetId).category, "prop", "assigning Idle does not recategorize the import");
  for (const player2Sprites of [null, { ...design.playerSprites }, { idle: idle.assetId, walk: null }]) {
    const twoPlayers = validateFloorDocument({ ...design, player2Sprites }, catalog);
    const result = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, model: "generic-grid-v1", document: twoPlayers })
    });
    assert.equal(result.status, 200);
    const loaded = await (await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`)).json();
    assert.deepEqual(loaded.document.player2Sprites, player2Sprites);
    assert.deepEqual(loaded.document.playerSprites, design.playerSprites, "Player 2 saves preserve legacy Player 1");
  }
  for (const playerLives of [{ count: 1, infinite: false }, { count: 3, infinite: false }, { count: 7, infinite: true }]) {
    const player2Lives = { count: playerLives.count + 1, infinite: !playerLives.infinite };
    const document = validateFloorDocument({ ...design, playerLives, player2Lives }, catalog);
    const result = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, model: "generic-grid-v1", document })
    });
    assert.equal(result.status, 200);
    const loaded = await (await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`)).json();
    assert.deepEqual(loaded.document.playerLives, playerLives);
    assert.deepEqual(loaded.document.player2Lives, player2Lives, "both independent choices and retained numbers survive Save/reopen");
  }
  for (const player of [1, 2]) {
    const referenced = { ...initialDocument,
      playerSprites: player === 1 ? design.playerSprites : { idle: null, walk: null },
      player2Sprites: player === 2 ? design.playerSprites : null };
    const result = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, model: "generic-grid-v1", document: referenced })
    });
    assert.equal(result.status, 200);
    for (const assetId of [idle.assetId, record.assetId]) assert.equal(
      (await fetch(`${origin}${base}/${assetId}`, { method: "DELETE" })).status, 409,
      `deletion blocked when only Player ${player} references the asset`);
    const flapOnly = { idle: null, walk: null, flap: record.assetId };
    const flapDocument = { ...initialDocument, movementMode: "side-view", jumpsPerAirtime: "unlimited", bumpOnJump: 50,
      playerSprites: player === 1 ? flapOnly : { idle: null, walk: null },
      player2Sprites: player === 2 ? flapOnly : null };
    assert.throws(() => validateFloorDocument({ ...flapDocument,
      playerSprites: { ...flapOnly, flap: idle.assetId } }, catalog), /Jump \/ Flap requires/);
    const flapSave = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, model: "generic-grid-v1", document: flapDocument })
    });
    assert.equal(flapSave.status, 200);
    assert.deepEqual((await (await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`)).json()).document,
      flapDocument, "mode, limit and each player's optional flap survive Save/reopen");
    assert.equal((await fetch(`${origin}${base}/${record.assetId}`, { method: "DELETE" })).status, 409,
      `deletion blocked by Player ${player}'s flap-only reference`);
    const airOnly = { idle: null, walk: null, airIdle: idle.assetId };
    const airDocument = { ...initialDocument,
      playerSprites: player === 1 ? airOnly : { idle: null, walk: null },
      player2Sprites: player === 2 ? airOnly : null };
    for (const invalid of [record.assetId, "generic-player", "missing", 42]) {
      assert.throws(() => validateFloorDocument({ ...airDocument,
        playerSprites: { ...airOnly, airIdle: invalid } }, catalog), /Air Idle requires an imported PNG/);
    }
    const airSave = await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, model: "generic-grid-v1", document: airDocument })
    });
    assert.equal(airSave.status, 200);
    assert.deepEqual((await (await fetch(`${origin}/api/projects/${projectId}/maps/${mapId}`)).json()).document,
      airDocument, "each player's optional Air Idle survives Save/reopen");
    assert.equal((await fetch(`${origin}${base}/${idle.assetId}`, { method: "DELETE" })).status, 409,
      `deletion blocked by Player ${player}'s Air Idle-only reference`);
    assert.throws(() => createGenericCampaign({ model: "generic-grid-v1", startingMapId: mapId,
      levels: [{ mapId, model: "generic-grid-v1", sections: [{ mapId, gridX: 0, gridY: 0, document: airDocument }] }]
    }, catalog), /local Studio-only/, "export must not drop Air Idle-only artwork");
  }
  const secondGame = await createLocalGame(genericPreview(design, catalog, 1));
  assert.deepEqual(secondGame.snapshot.players[0].position, {
    x: initialDocument.objects[1].transform.x + 16, y: initialDocument.objects[1].transform.y + 16
  }, "Player 2 preview uses Player 2's authored start");
  secondGame.dispose();
  const snapshot = { model: "generic-grid-v1", startingMapId: mapId,
    levels: [{ mapId, model: "generic-grid-v1",
      sections: [{ mapId, gridX: 0, gridY: 0, document: design }] }] };
  const exportBase = generic.createDocument("multi-collider-export", "Multi-collider export");
  const exportPng = createDesignObject("padded-export", "padded", { x: 512, y: 512 }, 2, resizeCatalog);
  const exportDesign = validateFloorDocument({ ...exportBase, objects: [...exportBase.objects, {
    ...exportPng, attachedColliders: [{ id: "box-1", x: 32, y: 0, width: 64, height: 32 }]
  }] }, resizeCatalog);
  const multiColliderCampaign = createGenericCampaign({
    model: generic.MODEL, startingMapId: exportDesign.id,
    levels: [{ mapId: exportDesign.id, model: generic.MODEL,
      sections: [{ mapId: exportDesign.id, gridX: 0, gridY: 0, document: exportDesign }] }]
  }, resizeCatalog, [{
    asset_id: "padded", sha256: "a".repeat(64), source_path: "padded.png",
    source_filename: "padded.png", author: "Fixture artist", source: "Fixture"
  }]);
  const exportedMulti = multiColliderCampaign.campaign.levels[0].map.sections[0].map;
  const exportedAttached = exportedMulti.collisions.filter(collision =>
    ["padded-export", "attached-padded-export", "attached-padded-export-1"].includes(collision.objectId));
  assert.equal(exportedAttached.length, 2, "both attached PNG boxes export as independent collision objects");
  assert.deepEqual(exportedAttached.map(collision => collision.shape).sort((a, b) => a.width - b.width), [
    { type: "rect", width: 64, height: 32 }, { type: "rect", width: 192, height: 96 }
  ]);
  assert.equal(new Set(exportedAttached.map(collision => collision.objectId)).size, 2,
    "public map validation's one-collider-per-object constraint is preserved");
  assert.throws(() => createGenericCampaign(snapshot, catalog), /local Studio-only/);
  assert.throws(() => createGenericCampaign({ ...snapshot, levels: [{
    ...snapshot.levels[0], sections: [{ ...snapshot.levels[0].sections[0],
      document: { ...initialDocument, bumpOnJump: 20 } }]
  }] }, catalog), /Bump on Jump.*local Studio-only/, "export must not silently drop nondefault movement tuning");
  assert.throws(() => createGenericCampaign({ ...snapshot, levels: [{
    ...snapshot.levels[0], sections: [{ ...snapshot.levels[0].sections[0],
      document: { ...initialDocument, player2Sprites: design.playerSprites } }]
  }] }, catalog), /local Studio-only/, "export must not drop Player 2-only artwork");
  const gifDesign = validateFloorDocument({ ...initialDocument,
    objects: [...initialDocument.objects,
      createDesignObject("gif-placement", record.assetId, { x: 64, y: 64 }, 2, catalog)]
  }, catalog);
  const gifSnapshot = { ...snapshot, levels: [{ ...snapshot.levels[0],
    sections: [{ ...snapshot.levels[0].sections[0], document: gifDesign }] }] };
  assert.throws(() => createGenericCampaign(gifSnapshot, catalog, [{
    asset_id: record.assetId, source_path: "pixel-walk.gif"
  }]), /GIF artwork.*PNG only/);
  const game = await createLocalGame(genericPreview(design, catalog));
  try {
    const start = game.snapshot.players[0].position.x;
    game.sendInput("player", { type: "move", x: -1, y: 0 });
    game.step();
    assert.equal(game.snapshot.players[0].state.facing, "west");
    assert.equal(game.snapshot.players[0].state.moving, true);
    assert.ok(game.snapshot.players[0].position.x < start);
    game.sendInput("player", { type: "move", x: 1, y: 0 });
    game.step();
    assert.equal(game.snapshot.players[0].state.facing, "east");
    assert.equal(game.snapshot.players[0].state.moving, true);
    game.sendInput("player", { type: "move", x: 0, y: 1 });
    game.step();
    assert.equal(game.snapshot.players[0].state.facing, "east", "vertical movement retains horizontal facing");
    game.sendInput("player", { type: "move", x: 0, y: 0 });
    game.step();
    assert.equal(game.snapshot.players[0].state.moving, false);
    assert.equal(game.snapshot.players[0].state.facing, "east", "stop retains horizontal facing");
  } finally { game.dispose(); }

  const children = [];
  const slot = { append(child) { children.push(child); child.remove = () => {
    children.splice(children.indexOf(child), 1);
  }; } };
  const originalDocument = globalThis.document;
  const originalPerformance = globalThis.performance;
  let playbackTime = 0;
  globalThis.performance = { now: () => playbackTime };
  globalThis.document = { createElement: name => name === "canvas" ? {
    width: 0, height: 0,
    getContext() {
      let source;
      return {
        drawImage(image) { source = image; },
        getImageData(_x, y, width, height) {
          const pixels = new Uint8ClampedArray(width * height * 4);
          const bottom = source.mockOpaqueBottom ?? source.naturalHeight;
          for (let row = 0; row < height; row++) {
            if (y + row < bottom) for (let column = 0; column < width; column++) {
              pixels[(row * width + column) * 4 + 3] = 255;
            }
          }
          return { data: pixels };
        }
      };
    }
  } : ({ style: {}, dataset: {} }) };
  try {
    const artwork = { imported: {
      [record.assetId]: { src: `data:image/gif;base64,${payload.data}`, naturalWidth: 2, naturalHeight: 2 },
      [idle.assetId]: { naturalWidth: 2, naturalHeight: 2, mockOpaqueBottom: 2 }
    } };
    const draws = [];
    const scales = [];
    const renderer = genericPlayerRenderer(slot, design, artwork);
    const context = { drawImage: (...args) => draws.push(args),
      save() {}, restore() {}, translate() {}, scale: (...args) => scales.push(args) };
    const player = (moving, facing) => ({ position: { x: 16, y: 16 }, state: { moving, facing } });
    renderer.draw(context, player(false, "west"), { x: 0, y: 0 }, 1);
    assert.equal(draws.length, 1, "idle draws the standing PNG");
    assert.deepEqual(scales.at(-1), [1, 1], "left-facing Idle is unmirrored");
    renderer.draw(context, player(true, "west"), { x: 0, y: 0 }, 1);
    assert.equal(children.length, 1, "left movement plays the GIF element");
    assert.equal(children[0].style.transform, "none");
    renderer.draw(context, player(true, "east"), { x: 0, y: 0 }, 1);
    assert.equal(children.length, 1, "direction changes do not restart the loop");
    assert.equal(children[0].style.transform, "scaleX(-1)");
    renderer.draw(context, player(false, "east"), { x: 0, y: 0 }, 1);
    assert.equal(children.length, 0, "stopping removes the animation");
    assert.equal(draws.length, 2, "stopping restores the Idle PNG");
    assert.deepEqual(scales.at(-1), [-1, 1], "right-facing Idle stays mirrored");
    const airImage = { naturalWidth: 4, naturalHeight: 4, mockOpaqueBottom: 2 };
    assert.equal(opaqueImageBottom(airImage), 2, "visible PNG bounds exclude transparent bottom padding");
    renderer.draw(context, player(false, "west"), { x: 0, y: 0 }, 1);
    assert.deepEqual(scales.at(-1), [1, 1], "turning left restores unmirrored Idle");
    renderer.draw(context, player(true, "east"), { x: 0, y: 0 }, 1);
    renderer.dispose();
    assert.equal(children.length, 0, "Stop disposes an active animation");
    const secondRenderer = genericPlayerRenderer(slot, { ...design, player2Sprites: null }, artwork, 1);
    secondRenderer.draw(context, player(false, "west"), { x: 0, y: 0 }, 1);
    assert.equal(draws.at(-1)[0], artwork.imported[idle.assetId], "Player 2 defaults to Player 1 artwork");
    secondRenderer.dispose();
    const flapRenderer = genericPlayerRenderer(slot, { ...design, movementMode: "side-view",
      playerSprites: { ...design.playerSprites, flap: record.assetId } }, artwork);
    const flapPlayer = (count, tick) => ({ ...player(false, "east"), state: {
      moving: false, facing: "east", grounded: false, flapCount: count, flapTick: tick } });
    flapRenderer.draw(context, flapPlayer(1, 1), { x: 0, y: 0 }, 1, 1);
    assert.equal(children[0].dataset.animation, "flap");
    const firstWingbeat = children[0].src;
    flapRenderer.draw(context, flapPlayer(1, 1), { x: 0, y: 0 }, 1, 2);
    assert.equal(children[0].src, firstWingbeat, "unchanged accepted count cannot restart animation");
    for (let count = 2; count < 5; count++) {
      flapRenderer.draw(context, { ...flapPlayer(count, count), state: {
        ...flapPlayer(count, count).state, wingbeatCount: 1, wingbeatTick: 1 } }, { x: 0, y: 0 }, 1, count);
      assert.equal(children[0].src, firstWingbeat, "extra accepted lift never restarts the current visual cycle");
    }
    playbackTime = 300;
    flapRenderer.draw(context, { ...flapPlayer(4, 4), state: {
      ...flapPlayer(4, 4).state, wingbeatCount: 1, wingbeatTick: 1 } }, { x: 0, y: 0 }, 1, 9);
    assert.equal(children.length, 0, "in-cycle presses cannot queue a visual cycle at completion");
    flapRenderer.draw(context, { ...flapPlayer(4, 4), state: {
      ...flapPlayer(4, 4).state, wingbeatCount: 1, wingbeatTick: 1 } }, { x: 0, y: 0 }, 1, 10);
    assert.equal(children.length, 0, "the finished renderer waits for a new valid press");
    flapRenderer.draw(context, flapPlayer(2, 10), { x: 0, y: 0 }, 1, 10);
    assert.notEqual(children[0].src, firstWingbeat, "a new accepted press starts a fresh one-shot GIF");
    playbackTime = 600;
    flapRenderer.draw(context, flapPlayer(2, 10), { x: 0, y: 0 }, 1, 17);
    assert.equal(children.length, 0, "a complete wingbeat plus presentation tick restores Idle without looping");
    flapRenderer.dispose();
    const airArtwork = { imported: { ...artwork.imported, soaring: airImage } };
    const airDesign = { ...design, movementMode: "side-view",
      playerSprites: { ...design.playerSprites, flap: record.assetId, airIdle: "soaring" } };
    for (const playerIndex of [0, 1]) {
      const soaringRenderer = genericPlayerRenderer(slot, { ...airDesign, player2Sprites: null }, airArtwork, playerIndex);
      const draw = (state, tick = 10) => {
        playbackTime += 40;
        soaringRenderer.draw(context,
          { ...player(true, "east"), state: { moving: true, facing: "east", ...state } }, { x: 0, y: 0 }, 1, tick);
      };
      draw({ grounded: false });
      assert.equal(children.length, 0, "walking off a ledge skips Walk immediately without any prior flap");
      assert.equal(draws.at(-1)[0], airImage, "both players inherit the airborne pose");
      assert.equal(draws.at(-1)[2], 6, "side-view Air Idle's visible bottom aligns with the physics feet");
      assert.deepEqual(scales.at(-1), [-1, 1], "Air Idle mirrors the retained right-facing direction");
      draw({ grounded: false, facing: "west" });
      assert.deepEqual(scales.at(-1), [1, 1], "Air Idle is unmirrored facing left");
      draw({ grounded: false, flapCount: 1, flapTick: 10 });
      assert.equal(children[0].dataset.animation, "flap");
      playbackTime += 300;
      draw({ grounded: false, flapCount: 1, flapTick: 10 }, 17);
      assert.equal(children.length, 0);
      assert.equal(draws.at(-1)[0], airImage, "flap ends in Air Idle even during horizontal motion");
      draw({ grounded: true });
      assert.equal(children[0].dataset.animation, "walk", "landing while moving restores Walk");
      draw({ grounded: true, moving: false });
      assert.equal(draws.at(-1)[0], artwork.imported[idle.assetId], "landing at rest restores Idle");
      draw({ grounded: false, flapCount: 2, flapTick: 20 }, 20);
      assert.equal(children[0].dataset.animation, "flap");
      draw({ grounded: true, flapCount: 2, flapTick: 20 }, 21);
      assert.equal(children[0].dataset.animation, "flap", "even early landing cannot truncate a wingbeat");
      draw({ grounded: false, flapCount: 2, flapTick: 20 }, 40);
      assert.equal(children[0].dataset.animation, "flap", "slow presentation gets the full wall-clock cycle, not just simulation ticks");
      playbackTime += 300;
      draw({ grounded: false, flapCount: 2, flapTick: 20 }, 41);
      assert.equal(children.length, 0, "leaving a ledge after completion cannot resurrect a wingbeat");
      assert.equal(draws.at(-1)[0], airImage);
      soaringRenderer.dispose();
    }
    const fallbackRenderer = genericPlayerRenderer(slot, { ...airDesign,
      playerSprites: { ...airDesign.playerSprites, airIdle: null } }, airArtwork);
    fallbackRenderer.draw(context, { ...player(true, "east"), state: {
      moving: true, grounded: false, facing: "east" } }, { x: 0, y: 0 }, 1, 10);
    assert.equal(children.length, 0, "airborne fallback must not use Walk");
    assert.equal(draws.at(-1)[0], artwork.imported[idle.assetId], "unassigned Air Idle falls back to Idle");
    fallbackRenderer.dispose();
    const topRenderer = genericPlayerRenderer(slot, { ...airDesign, movementMode: "top-down" }, airArtwork);
    topRenderer.draw(context, { ...player(true, "west"), state: {
      moving: true, grounded: false, facing: "west", flapCount: 1, flapTick: 10 } }, { x: 0, y: 0 }, 1, 10);
    assert.equal(children[0].dataset.animation, "walk", "top-down ignores Air Idle and flap state");
    topRenderer.dispose();
  } finally { globalThis.document = originalDocument; globalThis.performance = originalPerformance; }
  console.log("GIF picker/controls, preview, exact storage/serving, duplicate rejection, sprite validation and idle/left/right renderer checks passed.");
} finally {
  if (service && service.exitCode === null && service.signalCode === null) {
    await new Promise(resolve => { service.once("exit", resolve); service.kill("SIGTERM"); });
  }
  await rm(testDir, { recursive: true, force: true });
}
