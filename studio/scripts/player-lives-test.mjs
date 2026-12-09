import assert from "node:assert/strict";
import { register } from "node:module";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { createPlayerLives, playerLivesSettings } from "../../games/generic-grid-v1/src/lives.js";
import { createGenericHeat } from "../../games/generic-grid-v1/src/heat.js";
import { createScrollingBackground } from "../../games/generic-grid-v1/src/scrolling-background.js";
import { createGenericCampaign } from "../../games/generic-grid-v1/src/package-adapter.js";
import { importedAssetDefinition } from "../project-assets.js";
import { heatFixture, solidFrame } from "./heat-field-fixtures.mjs";

register("./public-runtime-loader.mjs", import.meta.url);
const { genericPreview } = await import("../../games/generic-grid-v1/src/runtime.js");
const { createConnectedPreview } = await import("../extensions/connected-play.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
const { catalog, design } = heatFixture();
const hot = { frames: [solidFrame(2, 2, [255, 255, 0, 255])], repeatCount: 0 };
const artwork = { heat: { lava: hot } };
const start = { position: { x: 976, y: 976 }, radius: 8 };
assert.deepEqual(playerLivesSettings(design), { count: 3, infinite: false });
assert.deepEqual(playerLivesSettings({ playerLives: { count: 8, infinite: true } }, 1), { count: 3, infinite: false });
for (const value of [null, 3, [], {}, { count: 0, infinite: false }, { count: 1.5, infinite: false },
  { count: "3", infinite: false }, { count: Number.MAX_SAFE_INTEGER + 1, infinite: false },
  { count: 3, infinite: "true" }, { count: 3, infinite: false, extra: true }]) {
  for (const field of ["playerLives", "player2Lives"]) {
    assert.throws(() => generic.validateFloorDocument({ ...design, [field]: value }, catalog), /Starting lives/);
  }
}
for (const count of [1, 3, 1000]) for (const infinite of [false, true]) {
  generic.validateFloorDocument({ ...design, playerLives: { count, infinite } }, catalog);
}
for (const connected of [false, true]) for (const mode of ["top-down", "side-view"]) {
  for (const count of [1, 3, "infinite"]) for (const playerIndex of [0, 1]) {
    const document = structuredClone(design);
    document.movementMode = mode;
    document.playerLives = { count: playerIndex === 0 && count !== "infinite" ? count : 7,
      infinite: playerIndex === 0 && count === "infinite" };
    document.player2Lives = { count: playerIndex === 1 && count !== "infinite" ? count : 9,
      infinite: playerIndex === 1 && count === "infinite" };
    document.objects = document.objects.filter(object => object.type === "spawn");
    const selected = document.objects.find(object => object.assetId === (playerIndex ? "generic-player-2" : "generic-player"));
    selected.transform = { x: 960, y: 960 };
    selected.health = { maxHp: 41 };
    document.objects.push({ ...generic.createDesignObject("lethal", "generic-heat-field", { x: 960, y: 960 }, 5, catalog),
      size: { width: 64, height: 64 }, heatField: { sourceAssetId: "lava", peakDamagePerSecond: 100000 } });
    document.objects.push({ ...structuredClone(document.objects.at(-1)), id: "second-lethal-source", order: 6 });
    const options = connected ? createConnectedPreview([
      { sectionId: "root", mapId: document.id, gridX: -1, gridY: 0, document },
      { sectionId: "east", mapId: "lives-east", gridX: 0, gridY: 0,
        document: generic.createEmptyLevelDocument("lives-east", "East") }
    ], { mapId: document.id, model: generic.MODEL, assetCatalog: catalog, artwork, playerIndex }).options
      : genericPreview(document, catalog, playerIndex, artwork);
    for (let restart = 0; restart < 2; restart++) {
      const game = await createLocalGame(options);
      const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
      const fallback = { x: start.position.x + (connected ? -2048 : 0), y: start.position.y };
      try {
        assert.equal(player().state.livesRemaining, count);
        assert.equal(player().state.hp, 41);
        for (let death = 1; death <= (count === "infinite" ? 6 : count); death++) {
          game.step();
          const over = count !== "infinite" && death === count;
          assert.equal(player().state.livesRemaining, count === "infinite" ? count : count - death);
          assert.equal(player().state.deaths, death, "each death deducts once, never once per damage source");
          assert.equal(player().state.gameOver, over);
          assert.equal(player().state.hp, over ? 0 : 41);
          if (!over) {
            assert.deepEqual(player().position, fallback, "without a safe ledge use that player's authored start");
            assert.equal(player().state.velocityY, 0);
            assert.equal(player().state.jumpsUsed, 0);
          }
        }
        if (count !== "infinite") {
          const ended = structuredClone(player());
          game.sendInput("player", { type: "move", x: 1, y: 1 });
          if (mode === "side-view") game.sendInput("player", { type: "flap" });
          for (let tick = 0; tick < 10; tick++) game.step();
          assert.deepEqual(player(), ended, "an ended run cannot move, flap, revive or keep losing lives");
        }
      } finally { game.dispose(); }
    }
  }
}

function respawn(document, position, { sections = [{ document }], scrolling = null, heat = null,
  walkable = () => true } = {}) {
  let player = { id: "player", position, radius: 8,
    state: { hp: 0, maxHp: 57, livesRemaining: 3, deaths: 0, moving: true, velocityY: 11,
      jumpsUsed: 2, flapUntilTick: 500, wingbeatCount: 4 } };
  const entities = { values: () => [player], update(_id, update) { player = update(player); } };
  const lives = createPlayerLives(sections, catalog, document, 0, start, heat, scrolling, walkable);
  lives.step(entities, 8, () => {});
  assert.equal(player.state.hp, 57);
  assert.equal(player.state.livesRemaining, 2);
  assert.equal(player.state.velocityY, 0);
  assert.equal(player.state.jumpsUsed, 0);
  assert.equal(player.state.flapUntilTick, 8);
  return player;
}
const ledge = (id, x, y, width = 256) => ({
  ...generic.createDesignObject(id, "rock", { x, y }, 3, catalog),
  collision: { x: 0, y: 0, width, height: 32 }, attachedColliders: []
});
const safe = { ...design, objects: [ledge("safe", 992, 1056)] };
assert.deepEqual(respawn(safe, { x: 1030, y: 1000 }).position, { x: 1030, y: 1048 },
  "choose the nearest clear supported point, not just the ledge center");
const blocked = { ...safe, objects: [...safe.objects, {
  ...generic.createDesignObject("ceiling", "generic-collision", { x: 992, y: 1024 }, 5, catalog),
  collision: { x: 0, y: 0, width: 256, height: 24 }
}] };
assert.deepEqual(respawn(blocked, { x: 1030, y: 1000 }).position, start.position, "reject ledges without body clearance");
assert.deepEqual(respawn(safe, { x: 1030, y: 1000 }, { walkable: () => false }).position, start.position,
  "custom boundaries and world geometry also constrain safe ledges");
const hazard = { ...generic.createDesignObject("hot-ledge", "generic-heat-field", { x: 992, y: 1024 }, 4, catalog),
  size: { width: 256, height: 64 }, heatField: { sourceAssetId: "lava", peakDamagePerSecond: 30 } };
const warm = { ...safe, objects: [...safe.objects, hazard, ledge("far-safe", 1312, 1056)] };
const scene = createGenericHeat([{ document: warm }], catalog, artwork);
assert.deepEqual(respawn(warm, { x: 1030, y: 1000 }, { heat: scene }).position, { x: 1320, y: 1048 },
  "a nearer damaging ledge is not a safe respawn");
assert.deepEqual(respawn(design, { x: 1100, y: 1000 }, {
  heat: createGenericHeat([{ document: design }], catalog, artwork)
}).position, start.position, "contact-only heated rock is unsafe even without any area Heat Field");
const east = { ...safe, id: "lives-east", objects: [ledge("east-ledge", 0, 1056)] };
assert.deepEqual(respawn({ ...safe, objects: [] }, { x: 2040, y: 1030 }, {
  sections: [{ document: east, origin: { x: 2048, y: 0 } }]
}).position, { x: 2056, y: 1048 }, "connected section seams do not block ledge selection");
const panoramaCatalog = { ...catalog, lava: importedAssetDefinition({
  name: "Ten panels", width: 1560, height: 156, format: "gif", category: "prop"
}, generic.MODEL) };
const panorama = { ...safe, objects: [ledge("seam-ledge", 0, 1056), {
  ...generic.createDesignObject("panorama", "lava", { x: 0, y: 0 }, 0, panoramaCatalog), scrollingBackground: true
}] };
for (const connected of [false, true]) {
  const document = structuredClone(panorama);
  const players = design.objects.filter(object => object.type === "spawn").map(object => structuredClone(object));
  players[0].transform = { x: 0, y: 960 };
  players[0].health = { maxHp: 9000 };
  document.objects.push(...players);
  document.movementMode = "side-view";
  const source = document.objects.find(object => object.scrollingBackground);
  source.heatField = { sourceAssetId: "lava", peakDamagePerSecond: 100000 };
  const frame = solidFrame(20, 2, [0, 0, 0, 255]);
  for (let y = 0; y < 2; y++) frame.pixels.set([255, 255, 0, 255], (y * 20 + 19) * 4);
  const pixels = { heat: { lava: { frames: [frame], repeatCount: 0 } } };
  const options = connected ? createConnectedPreview([
    { sectionId: "root", mapId: document.id, gridX: -1, gridY: 0, document }
  ], { mapId: document.id, model: generic.MODEL, assetCatalog: panoramaCatalog, artwork: pixels }).options
    : genericPreview(document, panoramaCatalog, 0, pixels);
  const game = await createLocalGame(options);
  const player = () => connected ? game.snapshot.player : game.snapshot.players[0];
  try {
    game.sendInput("player", { type: "move", x: -1, y: 0 });
    for (let tick = 0; tick < 10 && player().state.deaths === 0; tick++) game.step();
    assert.equal(player().state.deaths, 1);
    assert.equal(player().state.livesRemaining, 2);
    assert.equal(player().state.hp, 9000);
    assert.deepEqual(player().position, { x: (connected ? -2048 : 0) + 8, y: 1048 },
      "a death after crossing into panel 10 respawns on the nearer panel 1 ledge in both actual modules");
    game.sendInput("player", { type: "move", x: 0, y: 0 });
    for (let tick = 0; tick < 10; tick++) game.step();
    assert.equal(player().state.hp, 9000);
    assert.equal(player().state.grounded, true);
  } finally { game.dispose(); }
}
for (const origin of [{ x: 0, y: 0 }, { x: -2048, y: -2048 }]) {
  const sections = [{ document: panorama, origin }];
  const scrolling = createScrollingBackground(sections, panoramaCatalog, artwork);
  const player = respawn(panorama, { x: origin.x + 20470, y: origin.y + 1030 }, { sections, scrolling });
  assert.deepEqual(player.position, { x: origin.x + 8, y: origin.y + 1048 },
    "nearest ledge uses shortest horizontal seam distance, including signed connected origins");
  for (const x of [origin.x + 1, origin.x + 20479]) {
    const view = scrolling.view(1200, 800, { x });
    assert.equal((x - view.x) * view.zoom, 600, "rider stays exactly centered at both seam ends");
  }
}
assert.throws(() => createGenericCampaign({ model: generic.MODEL, startingMapId: design.id,
  levels: [{ mapId: design.id, model: generic.MODEL, sections: [{ mapId: design.id, gridX: 0, gridY: 0,
    document: { ...design, player2Lives: { count: 3, infinite: true } } }] }]
}, catalog), /Player lives.*Engine export/);
console.log("Player lives: independent 1/3/Infinite, exactly-once deaths, terminal input, full-health safe respawn, fallback, restart, connected/signed/periodic seams and export refusal passed.");
