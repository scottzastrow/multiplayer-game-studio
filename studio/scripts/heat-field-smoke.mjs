import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { importedAssetDefinition } from "../project-assets.js";
import { explosionGif } from "./heat-field-fixtures.mjs";

export async function exerciseHeat({ origin, directory, click, setValue, selectFile, evaluate, cdp, waitFor, evidence }) {
  await click("#new-game");
  await setValue("#new-name", "Disposable Heat Field cases");
  await setValue("#new-author", "Automated heat verification");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  const png = async (width, height, paint) => Buffer.from(await evaluate(`(() => {
    const canvas = document.createElement("canvas"); canvas.width = ${width}; canvas.height = ${height};
    const context = canvas.getContext("2d"); ${paint}
    return canvas.toDataURL("image/png").split(",")[1];
  })()`), "base64");
  const importImage = async (name, bytes, extension = "png") => {
    const path = resolve(directory, `${name}.${extension}`);
    await writeFile(path, bytes);
    await click("#import-assets");
    await selectFile(path);
    await setValue("#asset-import-name", name);
    await setValue("#asset-import-category", "prop");
    await setValue("#asset-import-author", "Automated test");
    await setValue("#asset-import-source", "Generated disposable fixture");
    await click("#asset-import-submit");
    await waitFor('!document.querySelector("#asset-import-dialog").open');
  };
  await importImage("Lava", await png(256, 128, `
    context.fillStyle = "#000000"; context.fillRect(0,0,256,128);
    context.fillStyle = "#ffff00"; context.fillRect(128,0,128,128);`));
  await importImage("Rock", await png(256, 64, 'context.fillStyle = "#808080"; context.fillRect(0,0,256,64);'));
  await importImage("PNG blast", await png(128, 128, 'context.fillStyle = "#ffff00"; context.fillRect(0,0,128,128);'));
  await importImage("GIF blast", explosionGif(), "gif");
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.name === "Disposable Heat Field cases");
  const assetsUrl = `${origin}/api/projects/${map.projectId}/assets`;
  const assets = (await (await fetch(assetsUrl)).json()).assets;
  const asset = name => assets.find(row => row.name === name).assetId;
  const catalog = { ...generic.ASSET_CATALOG, ...Object.fromEntries(assets.map(row =>
    [row.assetId, importedAssetDefinition(row, generic.MODEL)])) };
  const sectionsUrl = `${origin}/api/projects/${map.projectId}/levels/${map.mapId}/sections`;
  const mapUrl = `${origin}/api/projects/${map.projectId}/maps/${map.mapId}`;
  const reload = async () => {
    await evaluate("window.heatReloadToken = true"); await cdp("Page.reload");
    await waitFor('!window.heatReloadToken && document.querySelector("#play") && !document.querySelector("#play").disabled');
  };
  const writeDesign = async document => {
    const current = await (await fetch(sectionsUrl)).json();
    const response = await fetch(sectionsUrl, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ operationId: `heat-${crypto.randomUUID()}`, revision: current.revision,
        sections: current.sections.map(section => ({ sectionId: section.sectionId, revision: section.revision,
          document: section.mapId === map.mapId ? document : section.document })),
        archivedSections: current.archivedSections ?? [] }) });
    assert.equal(response.status, 200, await response.text());
    await reload();
  };
  const draft = () => evaluate("window.__studioTest.document()");
  const select = async id => {
    const object = (await draft()).objects.find(object => object.id === id);
    const selector = `.tree-item[data-object-id="${id}"]`;
    if (!await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) {
      await click(`#object-tree details[data-layer="${object.layer}"] summary`);
    }
    await click(selector);
  };
  const seed = (await (await fetch(mapUrl)).json()).document;
  seed.movementMode = "side-view";
  seed.objects[0].transform = { x: 1120, y: 960 };
  seed.objects[1].transform = { x: 640, y: 960 };
  seed.objects.push(
    generic.createDesignObject("lava", asset("Lava"), { x: 992, y: 992 }, 2, catalog),
    { ...generic.createDesignObject("rock", asset("Rock"), { x: 992, y: 1056 }, 3, catalog),
      collision: { x: 0, y: 0, width: 256, height: 64 },
      attachedColliders: [{ id: "box-1", x: 0, y: 0, width: 256, height: 64 }] },
    generic.createDesignObject("png-blast", asset("PNG blast"), { x: 1648, y: 928 }, 4, catalog),
    generic.createDesignObject("gif-attached", asset("GIF blast"), { x: 1868, y: 972 }, 5, catalog),
    generic.createDesignObject("dummy", "generic-marker", { x: 1384, y: 936 }, 6, catalog));
  await writeDesign(seed);
  const world = (x, y) => evaluate(`window.__studioTest.worldToClient(${x},${y})`);
  const drag = async (from, to) => {
    for (const [type, point] of [["mousePressed", from], ["mouseMoved", to], ["mouseReleased", to]]) {
      await cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    }
  };
  const dropHeat = async (x, y) => {
    const card = await evaluate(`(async () => {
      const card = document.querySelector('.asset-card[data-asset-id="generic-heat-field"]');
      card.scrollIntoView({ block: "center" });
      await new Promise(resolve => requestAnimationFrame(resolve));
      const r = card.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await drag(card, await world(x, y));
  };
  await evaluate("window.__studioTest.setView({ zoom: 1, cameraX: 880, cameraY: 840 })");
  const rockBefore = seed.objects.find(o => o.id === "rock");
  const getRock = async () => (await draft()).objects.find(o => o.id === "rock");
  await dropHeat(1100, 1080);
  assert.deepEqual((await getRock()).heatField, { sourceAssetId: asset("Rock"), peakDamagePerSecond: 25 });
  assert.equal((await draft()).objects.length, seed.objects.length);
  assert.equal(await evaluate('document.querySelector("#edit-heat").getAttribute("aria-pressed")'), "true");
  await drag(await world(1248, 1120), await world(1200, 1104));
  const resized = await getRock();
  assert.deepEqual(resized.heatField.area, { x: 0, y: 0, width: 208, height: 48 });
  assert.deepEqual({ ...rockBefore, heatField: resized.heatField }, resized, "both boxes and artwork are unchanged");
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...await world(992, 1056), button: "left", buttons: 1, clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...await world(1016, 1072), button: "left", buttons: 1 });
  assert.notDeepEqual(await getRock(), resized);
  for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape" });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...await world(1016, 1072), button: "left", buttons: 0 });
  assert.deepEqual(await getRock(), resized, "Escape restores the previous heat area");
  await drag(await world(1096, 1056), await world(1096, 1040));
  assert.deepEqual((await getRock()).heatField.area, { x: 0, y: -16, width: 208, height: 64 });
  await click("#undo"); assert.deepEqual(await getRock(), resized);
  await click("#redo");
  await dropHeat(1096, 1070);
  assert.equal((await draft()).objects.length, seed.objects.length);
  assert.equal((await getRock()).heatField.area.y, -16, "a repeated drop preserves the edited area");
  assert.equal(await evaluate('document.querySelector("#heat-mode").value'), "color");
  await setValue("#heat-mode", "uniform");
  assert.equal((await getRock()).heatField.mode, "uniform");
  await click("#undo"); assert.equal((await getRock()).heatField.mode, undefined);
  await click("#redo");
  await click("#save"); await waitFor('document.querySelector("#save").disabled');
  await reload();
  assert.equal((await getRock()).heatField.area.y, -16);
  await select("rock");
  assert.equal(await evaluate('document.querySelector("#heat-mode").value'), "uniform");
  await setValue("#heat-mode", "color");
  assert.equal((await getRock()).heatField.mode, undefined);
  await click("#edit-heat"); await click("#heat-fit");
  assert.equal((await getRock()).heatField.area, undefined);
  await click("#heat-attach");
  assert.deepEqual(await getRock(), rockBefore);
  await click("#save"); await waitFor('document.querySelector("#save").disabled');
  await reload();

  await click("#player-settings");
  await setValue("#player-control-mode", "keyboard-only");
  await click("#player-settings-close");
  await select("lava"); await click("#heat-background");
  assert.equal((await draft()).objects.find(object => object.id === "lava").heatBackground, true);
  await click("#undo");
  assert.equal((await draft()).objects.find(object => object.id === "lava").heatBackground, undefined);
  await click("#redo");
  await select("rock"); await click("#heat-receiver"); await setValue("#heat-contact-dps", "30");
  const receiver = (await getRock()).heatReceiver;
  await click("#heat-attach");
  await setValue("#heat-mode", "uniform");
  await setValue("#heat-peak-dps", "18");
  assert.deepEqual((await getRock()).heatReceiver, receiver);
  await select("png-blast"); await click("#heat-attach"); await setValue("#heat-peak-dps", "18");
  await setValue("#heat-peak-dps", "");
  assert.equal((await draft()).objects.find(object => object.id === "png-blast").heatField.peakDamagePerSecond, 18);
  assert.match(await evaluate('document.querySelector("#status").textContent'), /rejected.*Enter a number/);
  await select("gif-attached"); await click("#heat-attach"); await setValue("#heat-peak-dps", "36");
  await select("dummy"); await click("#object-health"); await setValue("#object-max-hp", "180");
  await click('.asset-card[data-asset-id="generic-heat-field"]');
  const point = await evaluate(`(() => {
    window.__studioTest.setView({ zoom: 0.5, cameraX: 1000, cameraY: 800 });
    return window.__studioTest.worldToClient(1440,1056);
  })()`);
  assert.equal(await evaluate(`document.elementFromPoint(${point.x}, ${point.y})?.id`), "map-canvas");
  for (const type of ["mousePressed", "mouseReleased"]) {
    await cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
  await setValue("#editor-tool", "select");
  const field = (await draft()).objects.find(object => object.assetId === "generic-heat-field");
  assert.ok(field, "Game Assets places a standalone non-solid Heat Field");
  await select(field.id);
  await evaluate("window.__studioTest.setView({ zoom: 0.5, cameraX: 1000, cameraY: 800 })");
  await drag(await world(field.transform.x + 128, field.transform.y + 64),
    await world(field.transform.x + 160, field.transform.y + 64));
  assert.equal((await draft()).objects.find(o => o.id === field.id).size.width, 160);
  await click("#undo");
  await setValue("#heat-source", asset("GIF blast"));
  await setValue("#heat-peak-dps", "24");
  await setValue("#heat-width", "128"); await setValue("#heat-height", "384");
  await setValue("#object-x", "1376"); await setValue("#object-y", "928");
  await click("#undo");
  assert.notEqual((await draft()).objects.find(object => object.id === field.id).transform.y, 928);
  await click("#redo");
  await click("#save"); await waitFor('document.querySelector("#save").disabled');
  const saved = (await (await fetch(mapUrl)).json()).document;
  await reload();
  assert.deepEqual(await draft(), saved, "all heat, source, dimensions and health settings save/reopen");
  const deletion = await fetch(`${assetsUrl}/${asset("GIF blast")}`, { method: "DELETE" });
  assert.equal(deletion.status, 409, "standalone source artwork is protected by saved nested asset references");
  const exported = await fetch(`${origin}/api/projects/${map.projectId}/export-game`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({
      project: "Heat verification", version: "1.0.0", author: "Fixture" }) });
  assert.equal(exported.status, 400);
  assert.match(await exported.text(), /Heat Fields.*Engine export/);
  const duplicate = await fetch(`${origin}/api/projects/${map.projectId}/levels`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({
      action: "duplicate", mapId: map.mapId, name: "Heat copy" }) });
  assert.equal(duplicate.status, 200, await duplicate.clone().text());
  const copyId = (await duplicate.json()).mapId;
  const copy = await (await fetch(`${origin}/api/projects/${map.projectId}/maps/${copyId}`)).json();
  assert.equal(copy.document.objects.find(object => object.id === "rock").heatReceiver.background.mapId, copyId,
    "level duplication retargets internal background references without sharing live placement state");
  const decoded = await evaluate(`(async () => {
    const {decodeHeatArtwork} = await import("/extensions/heat-artwork.js");
    const {shapeHeat} = await import("/extensions/heat-field.js");
    const image = new Image();
    const bytes = await (await fetch(${JSON.stringify(`${assetsUrl}/${asset("GIF blast")}`)})).arrayBuffer();
    image.src = "data:image/gif;base64," + btoa(String.fromCharCode(...new Uint8Array(bytes)));
    await image.decode();
    const animation = await decodeHeatArtwork(image, "gif");
    return {durations: animation.frames.map(frame => frame.duration),
      samples: animation.frames.map(frame => shapeHeat(frame,
        {x: 0, y: 0, width: 128, height: 128}, {x: 8, y: 8, width: 16, height: 16})),
      alpha: animation.frames.map(frame => frame.pixels[3])};
  })()`);
  assert.deepEqual(decoded.durations, [0.1, 0.1, 0.1, 0.1]);
  assert.deepEqual(decoded.samples, [0, 1, 0.15, 0], "GIF disposal, growth, fading and alpha use actual composited frames");
  await evaluate("window.heatSavedDecoder = window.ImageDecoder; window.ImageDecoder = undefined;");
  await click("#play");
  await waitFor('!document.querySelector("#play-error").hidden');
  assert.match(await evaluate('document.querySelector("#play-error-message").textContent'), /ImageDecoder GIF support/);
  assert.equal(await evaluate('document.querySelector("#studio").inert'), false, "decoder failure unlocks the preserved editor");
  assert.deepEqual(await draft(), saved, "decoder failure does not alter settings or discard the draft");
  await evaluate("window.ImageDecoder = window.heatSavedDecoder; delete window.heatSavedDecoder;");
  const playState = () => evaluate(`(() => {
    const c = document.querySelector("#play-host canvas");
    return {tick: Number(c.dataset.tick), position: JSON.parse(c.dataset.position),
      state: JSON.parse(c.dataset.playerState), heat: JSON.parse(c.dataset.heat)};
  })()`);
  const waitTicks = count => evaluate(`new Promise(resolve => {
    const canvas = document.querySelector("#play-host canvas"), start = Number(canvas.dataset.tick);
    const frame = () => Number(canvas.dataset.tick) >= start + ${count} ? resolve() : requestAnimationFrame(frame);
    frame();
  })`);
  const start = async () => {
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing" || !document.querySelector("#play-error").hidden');
    assert.equal(await evaluate('document.querySelector("#studio").dataset.playState'), "playing",
      await evaluate('document.querySelector("#play-error-message").textContent'));
    assert.match(await evaluate('document.querySelector("[data-testid=heat-health]").textContent'), /Health: \d+ \/ 100 HP/);
  };
  const pixel = (x, y) => evaluate(`(() => {
    const c = document.querySelector("#play-host canvas"), ctx = c.getContext("2d"), t = ctx.getTransform();
    return [...ctx.getImageData(Math.floor(t.a * ${x} + t.e), Math.floor(t.d * ${y} + t.f), 1, 1).data];
  })()`);
  const results = [];
  for (const connected of [false, true]) {
    if (connected) {
      await click("#section-add"); await click('#section-placement [data-direction="east"]');
      await click("#section-confirm"); await click("#save");
      await waitFor('document.querySelector("#save").disabled');
    }
    for (const scenario of ["hot", "safe", "uniform", "uniform-hot", "gif-air", "png-air", "gif-attached-air"]) {
      const current = structuredClone(saved);
      const grounded = ["hot", "safe", "uniform", "uniform-hot"].includes(scenario);
      if (!scenario.startsWith("uniform")) delete current.objects.find(o => o.id === "rock").heatField.mode;
      current.objects[0].transform = { x: scenario.endsWith("hot") ? 1120 : grounded ? 1024
        : scenario === "gif-air" ? 1344 : scenario === "png-air" ? 1632 : 1856, y: 960 };
      await writeDesign(current);
      await start();
      assert.equal(await evaluate('document.querySelector("#play-host canvas").dataset.testid'),
        connected ? "connected-preview" : "generic-preview");
      if (grounded) {
        await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
        const before = await playState();
        await waitTicks(20);
        const after = await playState();
        const dps = scenario.endsWith("hot") ? 30 : scenario === "uniform" ? 18 : 0;
        assert.ok(Math.abs(before.state.hp - after.state.hp - dps * (after.tick - before.tick) / 30) < 1e-6,
          "background and field damage use the stronger rate on the same rock");
        assert.deepEqual(await pixel(1040, 1080), [128, 128, 128, 255], "safe end keeps untinted rock pixels");
        assert.deepEqual(await pixel(1200, 1080), [211, 194, 45, 255], "hot end tints from its own local background pixel");
        if (!connected && scenario === "hot") {
          const colors = await evaluate(`new Promise((resolve, reject) => {
            const colors = {}, canvas = document.querySelector("#play-host canvas");
            let attempts = 0;
            function sample() {
              const time = JSON.parse(canvas.dataset.heat).seconds;
              const index = Math.floor(((time + 1e-8) % 0.4) / 0.1);
              const ctx = canvas.getContext("2d"), t = ctx.getTransform();
              colors[index] = [...ctx.getImageData(Math.floor(t.a * 1464 + t.e), Math.floor(t.d * 944 + t.f), 1, 1).data];
              if (Object.keys(colors).length === 4) resolve(colors);
              else if (++attempts > 150) reject(new Error("Heat animation did not render all simulation frames."));
              else requestAnimationFrame(sample);
            }
            sample();
          })`);
          assert.deepEqual(colors, { 0: [238, 244, 247, 255], 1: [255, 255, 0, 255],
            2: [255, 0, 0, 255], 3: [238, 244, 247, 255] },
          "the displayed GIF growth/fade matches simulation time, including transparent disposal frames");
          evidence.heatAnimationColors = colors;
        }
        await click("#play-host canvas");
        for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {
          type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
        await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded === false');
        const takeoff = await playState();
        await waitTicks(8);
        assert.equal((await playState()).state.hp, takeoff.state.hp, "taking off stops contact damage");
        results.push({ connected, scenario, damage: before.state.hp - after.state.hp,
          ticks: after.tick - before.tick, airborneDamage: 0 });
      } else {
        await click("#play-host canvas");
        await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
        await waitTicks(40);
        const during = await playState();
        assert.equal(during.state.grounded, false, "area heat hits an airborne target");
        assert.ok(during.state.hp < 100, "PNG/GIF area heat damages before any landing");
        assert.ok(during.position.x > (scenario === "gif-air" ? 1504 : scenario === "png-air" ? 1776 : 1876),
          "heat does not add blocking collision");
        assert.ok(during.heat.objects[0].hp < 180, "GIF heat also damages the health-enabled static object");
        await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
        results.push({ connected, scenario, hp: during.state.hp, objectHp: during.heat.objects[0].hp,
          position: during.position, airborne: true });
      }
      await click("#stop");
      assert.deepEqual(await draft(), current, "Stop restores the authored draft, not damaged runtime state");
    }
  }
  evidence.heat = { saveReopen: true, undoRedo: true, standalonePalettePlacement: true,
    nestedAssetProtection: true, exportRefused: true, decoded, results };
}
