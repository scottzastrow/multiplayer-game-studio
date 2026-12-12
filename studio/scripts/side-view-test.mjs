import assert from "node:assert/strict";
import { register } from "node:module";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { bindFlapPointer, bumpOnJumpLift, handleFlapKey, heldMovement } from "../../games/generic-grid-v1/src/side-view.js";
import { oneWingbeat } from "../../games/generic-grid-v1/src/flap-animation.js";
import { createGenericCampaign } from "../../games/generic-grid-v1/src/package-adapter.js";
import { importedAssetDefinition } from "../project-assets.js";

register("./public-runtime-loader.mjs", import.meta.url);
const { genericPreview } = await import("../../games/generic-grid-v1/src/runtime.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
const { createConnectedPreview } = await import("../extensions/connected-play.js");
const document = generic.createDocument("flap-test", "Flap test");
document.movementMode = "side-view";
document.objects.push(...Array.from({ length: 16 }, (_, index) =>
  generic.createDesignObject(`platform-${index}`, "generic-block", { x: 768 + index * 32, y: 1088 }, index + 2)));
for (const value of [0, -1, 1.5, 101, "2", null]) {
  assert.throws(() => generic.validateFloorDocument({ ...document, jumpsPerAirtime: value }), /Jumps per airtime/);
}
assert.throws(() => generic.validateFloorDocument({ ...document, movementMode: "invalid" }), /Movement mode/);
for (const value of [19, 101, 50.5, "50", null]) {
  assert.throws(() => generic.validateFloorDocument({ ...document, bumpOnJump: value }), /Bump on Jump/);
}
assert.equal(bumpOnJumpLift(20), 5);
assert.equal(bumpOnJumpLift(), 6.875);
assert.equal(bumpOnJumpLift(100), 10);
assert.deepEqual(heldMovement(new Set(["ArrowLeft", "Space", "MouseRight"])), { type: "move", x: -1, y: 0 });
assert.deepEqual(heldMovement(new Set(["ArrowRight", "Space"])), { type: "move", x: 1, y: 0 });
const keys = new Set(), dispatched = [];
for (const [name, repeat] of [["keydown", false], ["keydown", true], ["keydown", false], ["keyup", false], ["keydown", false]]) {
  handleFlapKey({ code: "Space", repeat, preventDefault() {} }, name, keys, value => dispatched.push(value), true);
}
assert.equal(dispatched.length, 2, "one intent per physical press, not repeat or held keydown");
assert.equal(handleFlapKey({ code: "Space" }, "keydown", keys, () => assert.fail(), false), false,
  "top-down does not consume Space");
assert.equal(handleFlapKey({ code: "Space" }, "keydown", keys, () => assert.fail(), true, "keyboard-mouse"), false,
  "Keyboard + Mouse never flaps on Space");
const originalWindow = globalThis.window;
globalThis.window = new EventTarget();
try {
  for (const enabled of [false, true]) for (const mode of ["keyboard-only", "keyboard-mouse", "game-controller"]) {
    const canvas = new EventTarget(), keys = new Set(), inputs = [], listeners = new AbortController();
    canvas.focus = () => {};
    bindFlapPointer(canvas, keys, value => inputs.push(value), enabled, () => mode, listeners.signal);
    const active = enabled && mode === "keyboard-mouse";
    const menu = new Event("contextmenu", { cancelable: true });
    canvas.dispatchEvent(menu);
    assert.equal(menu.defaultPrevented, active, "context menus change only for side-view Keyboard + Mouse");
    const pointer = (target, type, button) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperty(event, "button", { value: button });
      target.dispatchEvent(event);
    };
    pointer(canvas, "pointerdown", 0);
    assert.equal(inputs.length, 0, "left mouse never flaps");
    pointer(canvas, "pointerdown", 2);
    pointer(canvas, "pointerdown", 2);
    assert.equal(inputs.length, active ? 1 : 0, "one right press, not held/repeated pointerdown");
    pointer(window, "pointerup", 2);
    pointer(canvas, "pointerdown", 2);
    assert.equal(inputs.length, active ? 2 : 0, "fresh right press can flap again");
    listeners.abort();
    pointer(window, "pointerup", 2);
    pointer(canvas, "pointerdown", 2);
    assert.equal(inputs.length, active ? 2 : 0, "Stop removes mouse input and context-menu listeners");
    const afterStop = new Event("contextmenu", { cancelable: true });
    canvas.dispatchEvent(afterStop);
    assert.equal(afterStop.defaultPrevented, false);
  }
} finally { globalThis.window = originalWindow; }

const gif = "R0lGODlhAgACAIEAAAAAAP8AAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJBwAAACwAAAAAAgACAAAIBgADABgYEAAh+QQJDQAAACwBAAAAAQABAIEAAAAAAP8AAAAAAAAIBAADBAQAOw==";
const wing = oneWingbeat(`data:image/gif;base64,${gif}`);
assert.equal(wing.ticks, 6, "one cycle keeps 70ms + 130ms frame delays");
assert.equal(Buffer.from(await wing.blob.arrayBuffer()).includes(Buffer.from("NETSCAPE2.0")), false,
  "Jump / Flap GIF cannot loop automatically");
const longGif = Buffer.from(gif, "base64");
longGif[longGif.indexOf(Buffer.from([0x21, 0xf9, 4])) + 4] = 49;
const longSource = `data:image/gif;base64,${longGif.toString("base64")}`;
assert.equal(oneWingbeat(longSource).ticks, 19, "fixture matches current Joust GIF's complete-cycle tick length");
const flapCatalog = { ...generic.ASSET_CATALOG, wing: importedAssetDefinition({
  name: "Wingbeat", width: 2, height: 2, format: "gif", category: "character"
}, generic.MODEL) };
const flapArtwork = { imported: { wing: { src: longSource } } };
const results = [];
for (const connected of [false, true]) {
  async function gameFor(limit, airborne = false, ceiling = false, fullCycle = false, bumpOnJump, forwardSpeed) {
    const design = structuredClone(document);
    design.jumpsPerAirtime = limit;
    if (forwardSpeed !== undefined) design.forwardSpeed = forwardSpeed;
    if (bumpOnJump !== undefined) design.bumpOnJump = bumpOnJump;
    if (fullCycle) design.playerSprites = { idle: null, walk: null, flap: "wing" };
    if (airborne) for (const object of design.objects.filter(object => object.type === "spawn")) object.transform.y = 576;
    if (ceiling) design.objects.push(...Array.from({ length: 16 }, (_, index) =>
      generic.createDesignObject(`ceiling-${index}`, "generic-block", { x: 768 + index * 32, y: 992 }, index + 100)));
    const assetCatalog = fullCycle ? flapCatalog : generic.ASSET_CATALOG;
    const artwork = fullCycle ? flapArtwork : null;
    const options = connected ? createConnectedPreview([
      { sectionId: "root", mapId: design.id, gridX: 0, gridY: 0, document: design },
      { sectionId: "east", mapId: "flap-east", gridX: 1, gridY: 0,
        document: generic.createEmptyLevelDocument("flap-east", "East") }
    ], { mapId: design.id, model: generic.MODEL, assetCatalog, artwork }).options
      : genericPreview(design, assetCatalog, 0, artwork);
    return createLocalGame(options);
  }
  const player = game => connected ? game.snapshot.player : game.snapshot.players[0];
  const step = (game, count) => { for (let i = 0; i < count; i++) game.step(); };
  for (const value of [24, 201, 50.1, null, "100"]) {
    assert.throws(() => generic.validateFloorDocument({ ...document, forwardSpeed: value }), /Forward Speed/);
  }
  const speedCases = [[undefined, 4], [25, 1], [75, 3], [100, 4], [101, 4.12], [125, 7], [150, 10], [175, 13], [200, 16]];
  for (const [speed, distance] of speedCases) for (const direction of [-1, 1]) {
    const flight = await gameFor("unlimited", true, false, true, 50, speed);
    try {
      const x = player(flight).position.x;
      flight.sendInput("player", { type: "move", x: direction, y: 0 });
      flight.sendInput("player", { type: "flap" });
      flight.step();
      assert.ok(Math.abs(player(flight).position.x - x - direction * distance) < 1e-6,
        `Forward Speed ${speed ?? "default"} should move ${direction * distance} pixels per tick`);
      assert.ok(Math.abs(player(flight).state.velocityY - (-7.7 + 0.35)) < 0.001);
    } finally { flight.dispose(); }
  }
  // At maximum speed the rider should still stop against a platform edge.
  const wall = generic.createDesignObject("speed-wall", "generic-block", { x: 1152, y: 1056 }, 200);
  document.objects.push(wall);
  const fast = await gameFor(1, false, false, false, undefined, 200);
  document.objects.pop();
  try {
    step(fast, 30);
    const start = player(fast).position.x;
    assert.equal(player(fast).state.grounded, true);
    fast.sendInput("player", { type: "move", x: 1, y: 0 });
    step(fast, 4);
    assert.equal(player(fast).position.x - start, 64);
    step(fast, 10);
    const stopped = player(fast).position.x;
    assert.ok(stopped > start + 64 && stopped <= wall.transform.x - 8, "maximum speed respects a solid wall");
    fast.sendInput("player", { type: "move", x: -1, y: 0 });
    fast.step();
    assert.equal(player(fast).position.x, stopped - 16);
  } finally { fast.dispose(); }
  for (const percent of [undefined, 20, 50, 100]) for (const direction of [-1, 1]) {
    const diagonal = await gameFor("unlimited", true, false, true, percent);
    try {
      diagonal.sendInput("player", { type: "move", x: direction, y: 0 });
      diagonal.sendInput("player", { type: "flap" }); diagonal.step();
      const initialVelocity = player(diagonal).state.velocityY;
      assert.ok(Math.abs(initialVelocity - (-7.7 + 0.35)) < 0.001, "slider never changes takeoff");
      step(diagonal, 25);
      for (let press = 0; press < 3; press++) {
        const before = player(diagonal);
        diagonal.sendInput("player", { type: "flap", duringWingbeat: true }); diagonal.step();
        const after = player(diagonal);
        assert.ok(Math.abs(after.state.velocityY - (Math.max(-12, before.state.velocityY - bumpOnJumpLift(percent)) + 0.35)) < 0.001);
        assert.equal(after.position.x, before.position.x + direction * 4, "every boost tick retains held steering");
        assert.equal(after.state.facing, direction === 1 ? "east" : "west");
      }
    } finally { diagonal.dispose(); }
  }
  const boosted = await gameFor(3, true, false, true, 100);
  try {
    boosted.sendInput("player", { type: "flap" }); boosted.step();
    assert.ok(Math.abs(player(boosted).state.velocityY - (-7.7 + 0.35)) < 0.001,
      "the existing 19-tick GIF's initial flap strength is unchanged");
    const wingbeat = { count: player(boosted).state.wingbeatCount, tick: player(boosted).state.wingbeatTick,
      cooldown: player(boosted).state.flapUntilTick };
    step(boosted, 25);
    for (let i = 0; i < 2; i++) {
      const before = player(boosted).state.velocityY;
      boosted.sendInput("player", { type: "flap", duringWingbeat: true }); boosted.step();
      assert.ok(Math.abs(player(boosted).state.velocityY - (Math.max(-12, before - 10) + 0.35)) < 0.001,
        "each valid in-cycle press immediately applies exactly 10 units, subject to the existing rise cap");
      assert.equal(player(boosted).state.wingbeatCount, wingbeat.count);
      assert.equal(player(boosted).state.wingbeatTick, wingbeat.tick);
      assert.equal(player(boosted).state.flapUntilTick, wingbeat.cooldown, "in-cycle lift cannot extend the cooldown");
    }
    const exhausted = player(boosted).state.velocityY;
    boosted.sendInput("player", { type: "flap", duringWingbeat: true }); boosted.step();
    assert.equal(player(boosted).state.flapCount, 3, "in-cycle boosts obey jumps per airtime");
    assert.ok(Math.abs(player(boosted).state.velocityY - (exhausted + 0.35)) < 0.001,
      "exhausted inputs add no lift");
    assert.equal(boosted.sendInput("player", { type: "flap", duringWingbeat: "yes" }), false);
  } finally { boosted.dispose(); }
  const locked = await gameFor("unlimited", true, false, true);
  const baseline = await gameFor("unlimited", true, false, true);
  try {
    for (const game of [locked, baseline]) {
      for (let press = 0; press < 30; press++) game.sendInput("player", { type: "flap" });
      game.step();
      assert.equal(player(game).state.flapCount, 1, "same-tick presses collapse to one boost, never queue");
    }
    const acceptedTick = player(locked).state.flapTick;
    for (let i = 0; i < 19; i++) {
      locked.sendInput("player", { type: "flap" });
      for (const game of [locked, baseline]) {
        game.sendInput("player", { type: "move", x: i < 10 ? 1 : -1, y: 0 });
        game.step();
      }
      assert.deepEqual(player(locked), player(baseline), "spam cannot restart, boost or change flight versus no presses");
    }
    assert.equal(player(locked).state.flapTick, acceptedTick);
    locked.sendInput("player", { type: "flap" });
    locked.step();
    assert.equal(player(locked).state.flapCount, 1, "a press during the final locked tick is not queued across unlock");
    step(locked, 3);
    assert.equal(player(locked).state.flapCount, 1, "ignored presses cannot fire later");
    locked.sendInput("player", { type: "flap" }); locked.step();
    assert.equal(player(locked).state.flapCount, 2, "fresh press after the full cycle is accepted");
  } finally { locked.dispose(); baseline.dispose(); }
  const fullCycleFlight = await gameFor("unlimited", true, false, true);
  let flightDrift;
  try {
    step(fullCycleFlight, 10);
    const start = player(fullCycleFlight).position.y;
    for (let tick = 0; tick < 264; tick++) {
      if (tick % 22 === 0) fullCycleFlight.sendInput("player", { type: "flap" });
      fullCycleFlight.step();
      assert.equal(player(fullCycleFlight).state.grounded, false, "full wingbeats sustain flight without landing");
    }
    flightDrift = player(fullCycleFlight).position.y - start;
    assert.equal(player(fullCycleFlight).state.flapCount, 12);
    assert.ok(Math.abs(flightDrift) < 60, `complete 19-tick wingbeats sustain flight: ${flightDrift}`);
  } finally { fullCycleFlight.dispose(); }
  for (const limit of [1, 3]) {
    const game = await gameFor(limit);
    try {
      step(game, 90);
      assert.equal(player(game).state.grounded, true);
      const floor = player(game).position.y;
      assert.ok(Math.abs(floor - 1080) < 0.1, "land on the authored platform, not world bounds");
      for (let i = 0; i < limit; i++) {
        game.sendInput("player", { type: "flap" }); game.step();
      }
      assert.equal(player(game).state.flapCount, limit);
      assert.equal(player(game).state.jumpsUsed, limit);
      const used = player(game).state.flapCount;
      game.sendInput("player", { type: "flap" }); game.step();
      assert.equal(player(game).state.flapCount, used, "exhausted presses do not boost or animate");
      assert.ok(player(game).position.y < floor, "the jump rises above the platform");
      step(game, 180);
      assert.equal(player(game).state.grounded, true);
      assert.equal(player(game).state.jumpsUsed, 0, "landing resets jump budget");
      assert.ok(Math.abs(player(game).position.y - floor) < 0.1);
      game.sendInput("player", { type: "flap" }); game.step();
      assert.equal(player(game).state.flapCount, used + 1, "landing allows a fresh jump");
    } finally { game.dispose(); }
  }
  const ceiling = await gameFor(3, false, true);
  try {
    step(ceiling, 90);
    for (let i = 0; i < 3; i++) { ceiling.sendInput("player", { type: "flap" }); ceiling.step(); }
    let hit = false;
    for (let i = 0; i < 15; i++) {
      ceiling.step();
      if (player(ceiling).state.velocityY === 0 && !player(ceiling).state.grounded) {
        assert.equal(player(ceiling).state.jumpsUsed, 3, "ceiling contact cannot refill the budget");
        assert.ok(player(ceiling).position.y >= 1032, "player does not pass through solid ceiling");
        hit = true;
        break;
      }
    }
    assert.ok(hit, "upward motion hits the authored ceiling");
  } finally { ceiling.dispose(); }
  const cadence = {};
  for (const [name, interval] of [["descend", 24], ["hold", 14], ["climb", 8]]) {
    const game = await gameFor("unlimited", true);
    try {
      step(game, 7);
      const start = player(game).position.y;
      for (let tick = 0; tick < 112; tick++) {
        if (tick % interval === 0) game.sendInput("player", { type: "flap" });
        game.step();
      }
      cadence[name] = player(game).position.y - start;
      assert.ok(player(game).state.flapCount > 3, "unlimited accepts more than finite budget");
    } finally { game.dispose(); }
  }
  assert.ok(cadence.descend > 100, JSON.stringify(cadence));
  assert.ok(Math.abs(cadence.hold) < 60, JSON.stringify(cadence));
  assert.ok(cadence.climb < -100, JSON.stringify(cadence));
  results.push({ connected, singleTapLands: true, finiteExhaustedAndReset: true,
    noQueuedSpam: true, fullCycleFlightDrift: flightDrift, cadence });
}
const top = generic.createDocument("top-test", "Top-down test");
const topGame = await createLocalGame(genericPreview(top));
try {
  const start = { ...topGame.snapshot.players[0].position };
  assert.equal(topGame.sendInput("player", { type: "flap" }), false);
  topGame.sendInput("player", { type: "move", x: 0, y: -1 }); topGame.step();
  assert.equal(topGame.snapshot.players[0].position.y, start.y - 4, "top-down vertical movement is unchanged");
} finally { topGame.dispose(); }
const sideExport = createGenericCampaign({ model: generic.MODEL, startingMapId: document.id,
  levels: [{ mapId: document.id, model: generic.MODEL,
    sections: [{ mapId: document.id, gridX: 0, gridY: 0, document }] }]
}, generic.ASSET_CATALOG);
assert.equal(sideExport.campaign.settings.gameplay.movementMode, "side-view");
console.log(JSON.stringify({ result: "passed", results }, null, 2));
