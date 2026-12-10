import assert from "node:assert/strict";
import { register } from "node:module";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { prepareHeatArtwork } from "../extensions/heat-artwork.js";
import { createGenericHeat } from "../../games/generic-grid-v1/src/heat.js";
import { heatFrame, integrateHeat, pixelHeat, pointHeat, shapeHeat } from "../extensions/heat-field.js";
import { createGenericCampaign } from "../../games/generic-grid-v1/src/package-adapter.js";
import { heatFixture, solidFrame } from "./heat-field-fixtures.mjs";
import { createScrollingBackground } from "../../games/generic-grid-v1/src/scrolling-background.js";
import { importedAssetDefinition } from "../project-assets.js";

register("./public-runtime-loader.mjs", import.meta.url);
const { genericPreview } = await import("../../games/generic-grid-v1/src/runtime.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
const { createConnectedPreview } = await import("../extensions/connected-play.js");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
assert.equal(pixelHeat(255, 255, 0, 255), 1);
near(pixelHeat(255, 128, 0, 255), 0.15 + 0.85 * 128 / 255);
near(pixelHeat(255, 0, 0, 255), 0.15);
for (const pixel of [[0, 0, 0, 255], [64, 0, 0, 255], [255, 255, 0, 0],
  [255, 255, 255, 255], [0, 255, 0, 255], [0, 0, 255, 255]]) assert.equal(pixelHeat(...pixel), 0);
near(pixelHeat(255, 255, 0, 128), 128 / 255);
const sequence = { repeatCount: Infinity, frames: [
  solidFrame(2, 2, [0, 0, 0, 0]), solidFrame(2, 2, [255, 255, 0, 255]),
  solidFrame(2, 2, [255, 0, 0, 255]), solidFrame(2, 2, [0, 0, 0, 0])
] };
assert.equal(heatFrame(sequence, 0.1).index, 1);
assert.equal(heatFrame(sequence, 0.4).index, 0);
assert.equal(heatFrame({ ...sequence, repeatCount: 0 }, 3).index, 3);
const heat = frame => pixelHeat(...frame.pixels.subarray(0, 4));
near(integrateHeat(sequence, 0, 4, heat), 1.15);
let split = 0;
for (let index = 0; index < 120; index++) split += integrateHeat(sequence, index / 30, 1 / 30, heat);
near(split, 1.15);
assert.throws(() => integrateHeat(sequence, 0, NaN, heat), /finite/);
const bounds = { x: -2048, y: 100, width: 128, height: 128 };
assert.equal(pointHeat(sequence.frames[1], bounds, { x: -2048, y: 100 }), 1);
assert.equal(pointHeat(sequence.frames[1], bounds, { x: -1920, y: 100 }), 0);
assert.equal(shapeHeat(sequence.frames[1], bounds, { x: -2049, y: 99, radius: 2 }), 1);
assert.equal(shapeHeat(sequence.frames[1], bounds, { x: -2049, y: 99, radius: 1 }), 0);

const { catalog, design } = heatFixture();
generic.validateFloorDocument(design, catalog);
assert.equal(createGenericHeat([{ document: generic.createDocument("old-map", "Old") }], catalog, null), null,
  "old placements need no reimport/migration and remain harmless");
assert.throws(() => createGenericHeat([{ document: design }], catalog, null), /not prepared/);
const lava = solidFrame(256, 128, [0, 0, 0, 255]);
for (let y = 0; y < 128; y++) for (let x = 128; x < 256; x++) lava.pixels.set([255, 255, 0, 255], (y * 256 + x) * 4);
const artwork = { heat: { lava: { frames: [lava], repeatCount: 0 },
  rock: { frames: [solidFrame(256, 64, [128, 128, 128, 255])], repeatCount: 0 }, explosion: sequence } };
for (const bad of [NaN, -1, 100001, "10"]) {
  const invalid = structuredClone(design);
  invalid.objects.at(-1).heatReceiver.peakDamagePerSecond = bad;
  assert.throws(() => generic.validateFloorDocument(invalid, catalog), /Peak damage/);
}
const missing = structuredClone(design);
missing.objects.at(-1).heatReceiver.background.objectId = "deleted";
assert.throws(() => createGenericHeat([{ document: missing }], catalog, artwork), /active heat background/);
const noSolid = structuredClone(design);
noSolid.objects.at(-1).collision = null;
delete noSolid.objects.at(-1).attachedColliders;
assert.throws(() => createGenericHeat([{ document: noSolid }], catalog, artwork), /solid collider/);
for (const connected of [false, true]) {
  for (const safe of [false, true]) {
    const document = structuredClone(design);
    if (safe) document.objects[0].transform.x = 1024;
    const sections = [
      { sectionId: "root", mapId: document.id, gridX: connected ? -1 : 0, gridY: 0, document },
      { sectionId: "east", mapId: "heat-east", gridX: 0, gridY: 0,
        document: generic.createEmptyLevelDocument("heat-east", "East") }
    ];
    const options = connected ? createConnectedPreview(sections, {
      mapId: document.id, model: generic.MODEL, assetCatalog: catalog, artwork
    }).options : genericPreview(document, catalog, 0, artwork);
    const game = await createLocalGame(options);
    const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
    try {
      for (let i = 0; i < 80 && !player().state.grounded; i++) game.step();
      assert.equal(player().state.grounded, true);
      const before = player().state.hp;
      for (let i = 0; i < 30; i++) game.step();
      near(before - player().state.hp, safe ? 0 : 30);
      assert.equal(game.sendInput("player", { type: "flap" }), true);
      const takeoffHp = player().state.hp;
      game.step();
      assert.equal(player().state.grounded, false);
      near(player().state.hp, takeoffHp);
      for (let i = 0; i < 10; i++) game.step();
      near(player().state.hp, takeoffHp);
    } finally { game.dispose(); }
  }
}

function entitiesAt(x, grounded = false) {
  const entity = { id: "player", position: { x, y: 1048 }, radius: 8,
    state: { hp: 100, maxHp: 100, grounded } };
  return { values: () => [entity], update(_id, update) { Object.assign(entity, update(entity)); } };
}
// A dropped field belongs to one placement, regardless of how many solid
// boxes it owns. A legacy source-free overlay can be recovered without saving.
{
  const level = structuredClone(design);
  const rock = level.objects.at(-1);
  delete rock.heatReceiver;
  const overlay = generic.createDesignObject("unassigned", "generic-heat-field", { x: 992, y: 1024 }, 9, catalog);
  overlay.heatField.peakDamagePerSecond = 17;
  level.objects.push(overlay);
  const before = structuredClone(level);
  assert.equal(generic.underlyingArtwork(level, overlay, catalog), rock);
  assert.equal(generic.underlyingArtwork(level, overlay, catalog, () => false), null);
  const repaired = generic.resolveHeatOverlays(level, catalog);
  const target = repaired.objects.at(-1);
  assert.deepEqual(level, before);
  assert.equal(repaired.objects.length, level.objects.length - 1);
  assert.deepEqual(target.heatField, { sourceAssetId: "rock", peakDamagePerSecond: 17 });
  assert.deepEqual(target.collision, rock.collision);
  assert.deepEqual(target.attachedColliders, rock.attachedColliders);
  assert.deepEqual(generic.attachHeat(repaired, target), repaired);
  const source = { heat: { ...artwork.heat, rock: { frames: [solidFrame(256, 64, [255, 255, 0, 255])], repeatCount: 0 } } };
  target.heatField.area = { x: 128, y: 0, width: 128, height: 64 };
  generic.validateFloorDocument(repaired, catalog);
  const scene = createGenericHeat([{ document: repaired }], catalog, source);
  for (const x of [1050, 1180]) {
    const player = entitiesAt(x, true);
    scene.step(1, player);
    near(player.values()[0].state.hp, x === 1050 ? 100 : 83);
  }
  for (const area of [null, { x: -1000, y: 0, width: 8, height: 8 }, { x: 0, y: 0, width: 0, height: 1 },
    { x: 0, y: 0, width: 5.5, height: 1 }, { x: 0, y: 0, width: 2, height: 1, extra: true }]) {
    target.heatField.area = area;
    assert.throws(() => generic.validateFloorDocument(repaired, catalog), /heat area/i);
  }
  overlay.transform = { x: 0, y: 0 };
  assert.throws(() => generic.resolveHeatOverlays(level, catalog), /unassigned.*Source artwork/);
  overlay.heatField.sourceAssetId = "explosion";
  assert.equal(generic.resolveHeatOverlays(level, catalog), level);
}
// Background contact survives either choice. The stronger effect wins on
// one placement, even when more than one of its boxes touches the player.
{
  const level = structuredClone(design);
  const rock = level.objects.at(-1);
  rock.heatField = { sourceAssetId: rock.assetId, peakDamagePerSecond: 18 };
  for (const bad of ["background", "", null, 1, false]) {
    rock.heatField.mode = bad;
    assert.throws(() => generic.validateFloorDocument(level, catalog), /Color Based or Uniform/);
  }
  for (const mode of ["color", "uniform"]) {
    rock.heatField.mode = mode;
    generic.validateFloorDocument(level, catalog);
    for (const x of [1040, 1160]) {
      const scene = createGenericHeat([{ document: level }], catalog, artwork);
      const player = entitiesAt(x, true);
      scene.step(1, player);
      near(player.values()[0].state.hp, x === 1160 ? 70 : mode === "uniform" ? 82 : 100);
    }
  }
  delete rock.heatReceiver;
  delete level.objects.find(o => o.id === "lava").heatBackground;
  rock.heatField.area = { x: 128, y: -32, width: 128, height: 32 };
  const sections = [{ document: level }];
  const prepared = await prepareHeatArtwork(sections, catalog, { imported: {} });
  assert.deepEqual(prepared.heat, {}, "uniform gray PNG needs no pixel decoding");
  const scene = createGenericHeat(sections, catalog, prepared);
  assert.ok(scene.isSafe({ x: 1040, y: 1048 }, 8));
  assert.ok(!scene.isSafe({ x: 1160, y: 1048 }, 8));
  const player = entitiesAt(1160);
  scene.step(0.5, player);
  near(player.values()[0].state.hp, 91);
}
{
  const level = generic.createDocument("invisible", "Invisible heat");
  const field = generic.createDesignObject("zone", "generic-heat-field", { x: 992, y: 992 }, 2, catalog);
  field.heatField.mode = "uniform";
  level.objects.push(field, { ...generic.createDesignObject("target", "rock", { x: 992, y: 1024 }, 3, catalog),
    health: { maxHp: 100 } });
  generic.validateFloorDocument(level, catalog);
  assert.equal(generic.underlyingArtwork(level, field, catalog), null);
  assert.equal(generic.resolveHeatOverlays(level, catalog), level, "a uniform zone remains independent over artwork");
  for (const sourceAssetId of [null, "explosion"]) {
    field.heatField.sourceAssetId = sourceAssetId;
    const scene = createGenericHeat([{ document: level }], catalog, artwork);
    const player = entitiesAt(1048);
    for (let i = 0; i < 30; i++) scene.step(1 / 30, player);
    near(player.values()[0].state.hp, 75);
    near(scene.snapshot().objects[0].hp, 75);
  }
}
console.log("Color Based and Uniform heat, invisible fields, background contact and custom bounds passed.");
const dtResults = [];
for (const updates of [1, 30, 120]) {
  const doc = structuredClone(design);
  doc.objects.push({ ...generic.createDesignObject("blast", "generic-heat-field", { x: 1000, y: 1000 }, 9, catalog),
    size: { width: 128, height: 128 }, heatField: { sourceAssetId: "explosion", peakDamagePerSecond: 40 } });
  doc.objects.push({ ...generic.createDesignObject("target", "rock", { x: 1000, y: 1000 }, 10, catalog),
    health: { maxHp: 100 }, collision: { x: 0, y: 0, width: 64, height: 64 },
    attachedColliders: [{ id: "box-1", x: 0, y: 0, width: 64, height: 64 }] });
  const scene = createGenericHeat([{ document: doc }], catalog, artwork);
  const entities = entitiesAt(1048);
  for (let index = 0; index < updates; index++) scene.step(0.4 / updates, entities);
  const amount = 40 * 0.115;
  near(entities.values()[0].state.hp, 100 - amount);
  near(scene.snapshot().objects[0].hp, 100 - amount);
  dtResults.push(entities.values()[0].state.hp);
}
assert.throws(() => createGenericCampaign({
  model: generic.MODEL, startingMapId: design.id, levels: [{ mapId: design.id, model: generic.MODEL,
    sections: [{ mapId: design.id, gridX: 0, gridY: 0, document: design }] }]
}, catalog), /Heat Fields.*Engine export/);
const lethal = createGenericHeat([{ document: design }], catalog, artwork);
const target = entitiesAt(1152, true);
lethal.step(20, target);
assert.equal(target.values()[0].state.hp, 0, "0 HP clamps without removing or disabling the target");
near(createGenericHeat([{ document: design }], catalog, artwork).playerHealth(design.objects[0]).hp, 100);
const west = generic.createEmptyLevelDocument("heat-west", "West");
west.objects.push({ ...generic.createDesignObject("seam-heat", "generic-heat-field", { x: 2020, y: 1032 }, 0, catalog),
  size: { width: 28, height: 32 }, heatField: { sourceAssetId: "lava", peakDamagePerSecond: 30 } });
generic.validateFloorDocument(west, catalog);
const seam = createGenericHeat([{ document: west, origin: { x: -2048, y: 0 } },
  { document: generic.createEmptyLevelDocument("heat-east", "East") }], catalog, artwork);
const seamTarget = entitiesAt(4);
seam.step(1, seamTarget);
near(seamTarget.values()[0].state.hp, 70, "negative-origin pixel heat reaches a circle straddling a section seam");
console.log("Heat pixels/timing, opt-in schema, local contact/takeoff, deduplication, HP targets, signed connected Play and export refusal passed.", dtResults);

const panoramaCatalog = { ...catalog, lava: importedAssetDefinition({
  name: "Ten square panels", width: 1560, height: 156, format: "gif", category: "prop"
}, generic.MODEL) };
const panorama = structuredClone(design);
const scenery = panorama.objects.find(object => object.id === "lava");
scenery.transform = { x: 0, y: 0 };
scenery.scrollingBackground = true;
generic.validateFloorDocument(panorama, panoramaCatalog);
const panoramaArtwork = { heat: { ...artwork.heat, lava: { repeatCount: Infinity, frames: [
  solidFrame(20, 2, [255, 255, 0, 255]), solidFrame(20, 2, [0, 0, 0, 255])
] } } };
for (const value of [false, "true", 1]) {
  const invalid = structuredClone(panorama);
  invalid.objects.find(object => object.id === "lava").scrollingBackground = value;
  assert.throws(() => generic.validateFloorDocument(invalid, panoramaCatalog), /scrolling background/);
}
assert.equal(createScrollingBackground([{ document: { ...panorama,
  bounds: { width: 2048, height: 1024 } } }], panoramaCatalog, panoramaArtwork).period, 10240,
  "the level height, not a square viewport or authored width, determines the panorama scale");
assert.throws(() => createScrollingBackground([{ document: panorama }, { document: design }],
  panoramaCatalog, panoramaArtwork), /one playable section/);
assert.throws(() => createScrollingBackground([{ document: { ...panorama,
  objects: [...panorama.objects, { ...scenery, id: "second-panorama" }] } }], panoramaCatalog, panoramaArtwork),
  /one background/);
assert.throws(() => createScrollingBackground([{ document: { ...panorama, playableBoundary: {} } }],
  panoramaCatalog, panoramaArtwork), /Reset the custom playable boundary/);
const projection = createScrollingBackground([{ document: panorama }], panoramaCatalog, panoramaArtwork);
assert.equal(projection.period, 20480, "1560x156 fits the level height without changing proportions");
assert.deepEqual(projection.view(1200, 800, { x: 1000 }), { zoom: 800 / 2048, x: -536, y: 0 });
assert.deepEqual(projection.view(1200, 800, { x: 10000 }), { zoom: 800 / 2048, x: 8464, y: 0 });
assert.deepEqual(projection.view(1200, 800, { x: 20479 }), { zoom: 800 / 2048, x: 18943, y: 0 });
const striped = solidFrame(20, 2, [0, 0, 0, 255]);
for (let y = 0; y < 2; y++) striped.pixels.set([255, 255, 0, 255], (y * 20 + 19) * 4);
assert.equal(projection.sample(striped, { x: 20476, y: 1000 }), 1);
assert.equal(projection.sample(striped, { x: 512, y: 1000 }), 0,
  "panel 1 does not sample the heat at panel 10");
assert.equal(projection.sample(striped, { x: -4, y: 1000 }), 1);
assert.equal(projection.sampleShape(striped, { x: 4, y: 1000, radius: 8 }), 1,
  "a player straddling panel 1 samples panel 10 across the seam");
assert.equal(projection.sampleShape(striped, { x: 12, y: 1000, radius: 8 }), 0);
{
  const level = structuredClone(panorama);
  level.objects.push({ ...generic.createDesignObject("zone", "generic-heat-field", { x: 20452, y: 1032 }, 8, panoramaCatalog),
    size: { width: 28, height: 32 }, heatField: { mode: "uniform", sourceAssetId: null, peakDamagePerSecond: 12 } });
  generic.validateFloorDocument(level, panoramaCatalog);
  const scene = createGenericHeat([{ document: level }], panoramaCatalog, panoramaArtwork);
  const player = entitiesAt(4);
  scene.step(1, player);
  near(player.values()[0].state.hp, 88);
}
const firstHot = solidFrame(20, 2, [0, 0, 0, 255]);
for (let y = 0; y < 2; y++) firstHot.pixels.set([255, 255, 0, 255], y * 20 * 4);
assert.equal(projection.sampleShape(firstHot, { x: 20476, y: 1000, radius: 8 }), 1);
const seamBlock = structuredClone(panorama);
seamBlock.objects = [scenery, { ...generic.createDesignObject("seam-block", "generic-collision", { x: 0, y: 960 }),
  collision: { x: 0, y: 0, width: 32, height: 64 } }];
const blockedProjection = createScrollingBackground([{ document: seamBlock }], panoramaCatalog, panoramaArtwork);
assert.equal(blockedProjection.moveCircle({ x: 20470, y: 1000 }, { x: 4, y: 0 }, 8).x, 20472,
  "an authored left-edge collider also blocks a body approaching across the right seam");
assert.equal(blockedProjection.isWalkable({ x: 20476, y: 1000 }, 8), false);
assert.deepEqual(projection.moveCircle({ x: 20479, y: 900 }, { x: 4, y: -3 }, 8), { x: 3, y: 897 });
assert.deepEqual(projection.moveCircle({ x: 3, y: 897 }, { x: -4, y: 3 }, 8), { x: 20479, y: 900 });
const onlyScenery = structuredClone(panorama);
for (const object of onlyScenery.objects) for (const field of ["heatBackground", "heatReceiver"]) delete object[field];
assert.throws(() => createGenericCampaign({
  model: generic.MODEL, startingMapId: onlyScenery.id, levels: [{ mapId: onlyScenery.id, model: generic.MODEL,
    sections: [{ mapId: onlyScenery.id, gridX: 0, gridY: 0, document: onlyScenery }] }]
}, panoramaCatalog), /Scrolling backgrounds.*Engine export/);
{
  const document = { ...onlyScenery, objects: onlyScenery.objects.filter(object =>
    object.type === "spawn" || object.scrollingBackground) };
  const preview = createConnectedPreview([
    { sectionId: "root", mapId: document.id, gridX: -1, gridY: 0, document }
  ], { mapId: document.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: panoramaArtwork });
  const clips = [], fills = [], images = [], translations = [];
  preview.drawWorld({
    save() {}, restore() {}, beginPath() {}, clip() {},
    translate(...args) { translations.push(args); },
    rect(...args) { clips.push(args); },
    fillRect(...args) { fills.push(args); },
    drawImage(...args) { images.push(args); }
  }, panoramaArtwork, 0, { seconds: 0 });
  assert.deepEqual(translations, [[-2048, 0], [0, 0]]);
  assert.deepEqual(clips, [[0, 0, 20480, 2048], [0, 0, 20480, 2048], [0, 0, 20480, 2048]],
    "connected drawing clips to the complete panorama, not the original section width");
  assert.deepEqual(fills, [[0, 0, 20480, 2048]]);
  assert.deepEqual(images[0].slice(1), [0, 0, 20480, 2048]);
  preview.scrolling.view(1200, 800, { x: -2044, y: 900 });
  translations.length = clips.length = fills.length = images.length = 0;
  preview.drawWorld({
    save() {}, restore() {}, beginPath() {}, clip() {},
    translate(...args) { translations.push(args); }, rect(...args) { clips.push(args); },
    fillRect(...args) { fills.push(args); }, drawImage(...args) { images.push(args); }
  }, panoramaArtwork, 0, { seconds: 0 });
  assert.deepEqual(translations, [[-2048, 0], [-20480, 0], [0, 0]]);
  assert.deepEqual(clips[0], [-1532, 0, 3072, 2048], "the seam viewport includes both neighboring periods");
  assert.equal(images.length, 2, "centered seam drawing repeats the whole scene, not just its background");
}
for (const connected of [false, true]) for (const mode of ["top-down", "side-view"]) {
  const document = structuredClone(panorama);
  document.movementMode = mode;
  document.objects = document.objects.filter(object => object.type === "spawn" || object.scrollingBackground);
  const startX = document.objects[0].transform.x + 16;
  const options = connected ? createConnectedPreview([
    { sectionId: "root", mapId: document.id, gridX: -1, gridY: 0, document }
  ], { mapId: document.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: panoramaArtwork }).options
    : genericPreview(document, panoramaCatalog, 0, panoramaArtwork);
  const game = await createLocalGame(options);
  const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
  const originX = connected ? -2048 : 0;
  try {
    game.sendInput("player", { type: "move", x: 1, y: 0 });
    for (let index = 0; index < 5122; index++) game.step();
    near(player().position.x, originX + startX + 8);
    game.sendInput("player", { type: "move", x: -1, y: 0 });
    for (let index = 0; index < 5124; index++) game.step();
    near(player().position.x, originX + startX - 8);
    game.sendInput("player", { type: "move", x: 0, y: 0 });
    const stopped = game.snapshot.scrollingBackground;
    const position = player().position;
    for (let index = 0; index < 30; index++) game.step();
    assert.deepEqual(player().position, position);
    near(game.snapshot.scrollingBackground.seconds - stopped.seconds, 1);
  } finally { game.dispose(); }
}
for (const connected of [false, true]) {
  const document = structuredClone(panorama);
  document.objects = document.objects.filter(object => object.type === "spawn" || object.scrollingBackground);
  document.objects[0].transform.x = 0;
  document.jumpsPerAirtime = "unlimited";
  const options = connected ? createConnectedPreview([
    { sectionId: "root", mapId: document.id, gridX: 0, gridY: 0, document }
  ], { mapId: document.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: panoramaArtwork }).options
    : genericPreview(document, panoramaCatalog, 0, panoramaArtwork);
  const game = await createLocalGame(options);
  const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
  try {
    game.sendInput("player", { type: "move", x: -1, y: 0 });
    game.sendInput("player", { type: "flap" });
    let previous = player();
    for (let tick = 0; tick < 7; tick++) {
      game.step();
      const current = player();
      near(current.position.x, (previous.position.x - 4 + 20480) % 20480);
      near(current.position.y, previous.position.y + current.state.velocityY);
      assert.equal(current.state.grounded, false);
      previous = current;
    }
    game.sendInput("player", { type: "move", x: 1, y: 0 });
    for (let tick = 0; tick < 7; tick++) {
      game.step();
      const current = player();
      near(current.position.x, (previous.position.x + 4) % 20480);
      near(current.position.y, previous.position.y + current.state.velocityY);
      assert.equal(current.state.grounded, false);
      previous = current;
    }
    near(player().position.x, 16);
    assert.equal(player().state.flapCount, 1, "the seam does not reset or retrigger flight");
  } finally { game.dispose(); }
}
for (const connected of [false, true]) {
  const document = structuredClone(panorama);
  document.movementMode = "top-down";
  document.objects = document.objects.filter(object => object.type === "spawn" || object.scrollingBackground);
  document.objects[0].transform.x = 0;
  const source = document.objects.find(object => object.scrollingBackground);
  source.heatField = { sourceAssetId: "lava", peakDamagePerSecond: 30 };
  generic.validateFloorDocument(document, panoramaCatalog);
  const pixels = { heat: { lava: { frames: [striped], repeatCount: Infinity } } };
  const options = connected ? createConnectedPreview([
    { sectionId: "root", mapId: document.id, gridX: 0, gridY: 0, document }
  ], { mapId: document.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: pixels }).options
    : genericPreview(document, panoramaCatalog, 0, pixels);
  const game = await createLocalGame(options);
  const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
  try {
    game.sendInput("player", { type: "move", x: -1, y: 0 });
    for (let index = 0; index < 7; index++) game.step();
    near(player().position.x, 20468);
    near(player().state.hp, 95, "area heat samples both sides of the wrap, not the old artwork footprint");
    game.sendInput("player", { type: "move", x: 1, y: 0 });
    for (let index = 0; index < 7; index++) game.step();
    near(player().position.x, 16);
    near(player().state.hp, 91);
  } finally { game.dispose(); }
}
console.log("Scrolling panorama: height-fit span/camera, both seam directions, periodic collision/area heat, stopped animation, schema and export refusal passed in both runtime paths.");

// Reproduce editing in panel ten, including a selection that spans a guide.
{
  const { authoringSpace, panoramaBounds } = await import("../world-coordinates.js");
  const { planPaintStroke } = await import("../world-paint.js");
  const { planFill } = await import("../world-fill.js");
  const doc = structuredClone(panorama);
  doc.movementMode = "top-down";
  doc.objects[0].transform = { x: 19264, y: 1024 };
  doc.objects[1].transform = { x: 19520, y: 1024 };
  doc.objects.find(o => o.id === "rock").transform = { x: 18304, y: 1440 };
  const [p1, p2] = doc.objects;
  const section = { sectionId: "root", mapId: doc.id, gridX: -1, gridY: 0, document: doc };
  const space = authoringSpace([section], panoramaCatalog);
  assert.deepEqual(panoramaBounds(doc, panoramaCatalog), { width: 20480, height: 2048 });
  assert.deepEqual(space.locate(17200, 5), { gridX: -1, gridY: 0, x: 19248, y: 5 });
  assert.deepEqual(doc.bounds, { width: 2048, height: 2048 });
  assert.equal(generic.hitTest(doc, { x: 18440, y: 1442 }, () => true, panoramaCatalog)?.id, "rock");
  assert.equal(generic.hitTest(doc, { x: 40, y: 40 }, () => true, panoramaCatalog), null);
  assert.deepEqual(generic.playStartProblems(doc, panoramaCatalog), []);
  assert.throws(() => generic.validateFloorDocument({ ...doc, objects: doc.objects.filter(o => !o.scrollingBackground) },
    panoramaCatalog), /Invalid transform/);
  const config = {
    assetId: "generic-block", assetCatalog: panoramaCatalog,
    validate: design => generic.validateFloorDocument(design, panoramaCatalog),
    layers: { terrain: { visible: true }, walls: { visible: true } },
    createObject: (id, asset, transform, order, options) =>
      generic.createDesignObject(id, asset, transform, order, panoramaCatalog, options)
  };
  const stroke = planPaintStroke([section], [{ x: 19328 - 2048, y: 1024 }], config);
  assert.equal(stroke.updates[0].document.objects.at(-1).transform.x, 19328);
  const tiles = planFill([section], { x: 18432 - 2048 - 32, y: 768, width: 64, height: 32 },
    { ...config, assetId: "generic-tile", overlap: "skip" });
  assert.deepEqual(tiles.updates[0].document.objects.slice(-2).map(o => o.transform.x), [18400, 18432]);
  const late = structuredClone(stroke.updates[0].document);
  late.objects.push(generic.createDesignObject("late-box", "generic-collision", { x: 20448, y: 512 }, 22));
  config.validate(late);
  assert.throws(() => config.validate({ ...late, objects: [...late.objects,
    generic.createDesignObject("outside", "generic-collision", { x: 20480, y: 512 }, 23)] }));
  for (const connected of [false, true]) for (const playerIndex of [0, 1]) {
    const options = connected ? createConnectedPreview([{ ...section, document: late }], {
      mapId: doc.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: panoramaArtwork, playerIndex
    }).options : genericPreview(late, panoramaCatalog, playerIndex, panoramaArtwork);
    const game = await createLocalGame(options);
    try {
      const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
      const origin = connected ? -2048 : 0;
      near(player().position.x, origin + [p1, p2][playerIndex].transform.x + 16);
      game.sendInput("player", { type: "move", x: 1, y: 0 });
      for (let i = 0; i < 16; i++) game.step();
      near(player().position.x, origin + (playerIndex ? 19600 : 19320));
    } finally { game.dispose(); }
  }
  console.log("Panel 10: paint, fill across guides, signed origins, both starts, collision and bounds passed.");
}
