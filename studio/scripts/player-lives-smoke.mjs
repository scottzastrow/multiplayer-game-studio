import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { importedAssetDefinition } from "../project-assets.js";

export async function exercisePlayerLives({ origin, directory, click, setValue, selectFile, evaluate, cdp, waitFor, evidence }) {
  await click("#new-game");
  await setValue("#new-name", "Disposable player lives");
  await setValue("#new-author", "Automated local verification");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  const png = Buffer.from(await evaluate(`(() => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 32;
    const context = canvas.getContext("2d"); context.fillStyle = "#ffff00"; context.fillRect(0,0,32,32);
    return canvas.toDataURL("image/png").split(",")[1];
  })()`), "base64");
  const path = resolve(directory, "lives-hazard.png"); await writeFile(path, png);
  await click("#import-assets"); await selectFile(path);
  await setValue("#asset-import-name", "Lives hazard");
  await setValue("#asset-import-category", "prop");
  await setValue("#asset-import-author", "Automated test");
  await setValue("#asset-import-source", "Generated disposable fixture");
  await click("#asset-import-submit");
  await waitFor('!document.querySelector("#asset-import-dialog").open');
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.name === "Disposable player lives");
  const projectUrl = `${origin}/api/projects/${map.projectId}`;
  const sectionsUrl = `${projectUrl}/levels/${map.mapId}/sections`;
  const assets = (await (await fetch(`${projectUrl}/assets`)).json()).assets;
  const asset = assets.find(row => row.name === "Lives hazard");
  const catalog = { ...generic.ASSET_CATALOG, [asset.assetId]: importedAssetDefinition(asset, generic.MODEL) };
  const seed = structuredClone((await (await fetch(sectionsUrl)).json()).sections[0].document);
  seed.movementMode = "side-view";
  seed.objects = seed.objects.filter(object => object.type === "spawn");
  seed.objects.forEach((object, index) => {
    object.transform = { x: index ? 640 : 960, y: 960 };
    object.health = { maxHp: 100 };
  });
  for (const [index, x] of [960, 640].entries()) seed.objects.push({
    ...generic.createDesignObject(`lethal-${index}`, "generic-heat-field", { x, y: 960 }, 5 + index, catalog),
    size: { width: 64, height: 256 }, heatField: { sourceAssetId: asset.assetId, peakDamagePerSecond: 150 }
  });
  const reload = async () => {
    await evaluate("window.livesReloadToken = true"); await cdp("Page.reload");
    await waitFor('!window.livesReloadToken && window.__studioTest?.document() && !document.querySelector("#play").disabled');
  };
  const writeDesign = async document => {
    const current = await (await fetch(sectionsUrl)).json();
    const response = await fetch(sectionsUrl, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ operationId: `lives-${crypto.randomUUID()}`, revision: current.revision,
        sections: current.sections.map(section => ({ sectionId: section.sectionId, revision: section.revision,
          document: section.mapId === map.mapId ? document : section.document })),
        archivedSections: current.archivedSections ?? [] }) });
    assert.equal(response.status, 200, await response.text());
    await reload();
  };
  await writeDesign(seed);
  const controls = () => evaluate(`({
    number: document.querySelector("#player-starting-lives").value,
    disabled: document.querySelector("#player-starting-lives").disabled,
    infinite: document.querySelector("#player-infinite-lives").checked
  })`);
  const setInfinite = async value => {
    if ((await controls()).infinite !== value) await click("#player-infinite-lives");
  };
  const save = async () => {
    await click("#player-settings-close");
    if (await evaluate('document.querySelector("#save").disabled')) {
      assert.equal(await evaluate('document.querySelector("#save-state").classList.contains("saved")'), true,
        await evaluate('document.querySelector("#status").textContent'));
    } else await click("#save");
    await waitFor('document.querySelector("#save-state").classList.contains("saved")');
  };
  await click("#player-settings");
  assert.deepEqual(await controls(), { number: "3", disabled: false, infinite: false });
  await click("#player-starting-lives");
  for (const [key, code, number] of [["ArrowUp", 38, "4"], ["ArrowDown", 40, "3"]]) {
    for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {
      type, key, code: key, windowsVirtualKeyCode: code
    });
    assert.equal((await controls()).number, number, "native number arrows step the field by exactly one");
  }
  await click("#player-infinite-lives");
  assert.deepEqual(await controls(), { number: "3", disabled: true, infinite: true });
  await setInfinite(false);
  await save();
  const state = () => evaluate(`(() => {
    const canvas = document.querySelector("#play-host canvas");
    return { position: JSON.parse(canvas.dataset.position), state: JSON.parse(canvas.dataset.playerState),
      kind: canvas.dataset.testid, tick: Number(canvas.dataset.tick),
      hud: document.querySelector('[data-testid="heat-health"]').textContent };
  })()`);
  const start = async () => {
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing" || !document.querySelector("#play-error").hidden');
    assert.equal(await evaluate('document.querySelector("#studio").dataset.playState'), "playing",
      await evaluate('document.querySelector("#play-error-message").textContent'));
  };
  const awaitState = async predicate => {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      const current = await state();
      if (predicate(current)) return current;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail(`Lives Play timed out: ${JSON.stringify(await state())}`);
  };
  const results = [];
  for (const connected of [false, true]) {
    if (connected) {
      await click("#section-add"); await click('#section-placement [data-direction="east"]');
      await click("#section-confirm"); await click("#save");
      await waitFor('document.querySelector("#save-state").classList.contains("saved")');
    }
    for (const playerIndex of [0, 1]) for (const count of [1, 3, "infinite"]) {
      await click("#player-settings");
      await setValue("#player-sprite-player", String(playerIndex));
      await setInfinite(false);
      await setValue("#player-starting-lives", String(count === "infinite" ? 7 : count));
      await setInfinite(count === "infinite");
      const expected = { number: String(count === "infinite" ? 7 : count),
        disabled: count === "infinite", infinite: count === "infinite" };
      assert.deepEqual(await controls(), expected);
      await setValue("#player-sprite-player", String(1 - playerIndex));
      await setInfinite(false);
      await setValue("#player-starting-lives", "5");
      await setValue("#player-sprite-player", String(playerIndex));
      assert.deepEqual(await controls(), expected, "artwork inheritance cannot override independent lives");
      await save(); await reload();
      await click("#player-settings");
      await setValue("#player-sprite-player", String(playerIndex));
      assert.deepEqual(await controls(), expected, "Save/reopen retains the number even while Infinite is checked");
      if (count === "infinite") {
        await setInfinite(false);
        assert.deepEqual(await controls(), { number: "7", disabled: false, infinite: false });
        await setInfinite(true);
      }
      await setValue("#player-control-mode", "keyboard-only");
      await save();
      const saved = (await (await fetch(sectionsUrl)).json()).sections.find(section => section.mapId === map.mapId).document;
      assert.deepEqual(generic.playerLivesSettings(saved, playerIndex), {
        count: count === "infinite" ? 7 : count, infinite: count === "infinite"
      });
      assert.deepEqual(generic.playerLivesSettings(saved, 1 - playerIndex), { count: 5, infinite: false });
      await start();
      const first = await state();
      assert.equal(first.kind, connected ? "connected-preview" : "generic-preview");
      assert.equal(first.state.livesRemaining, count, "a new run starts at the configured count");
      let ended;
      if (count === "infinite") {
        ended = await awaitState(current => current.state.deaths >= 4);
        assert.equal(ended.state.gameOver, false);
        assert.equal(ended.state.livesRemaining, "infinite");
        assert.match(ended.hud, /\u221e/);
      } else {
        ended = await awaitState(current => current.state.gameOver);
        assert.equal(ended.state.deaths, count);
        assert.equal(ended.state.livesRemaining, 0);
        assert.equal(ended.state.hp, 0);
        assert.match(ended.hud, /Game over/);
        await click("#play-host canvas");
        for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {
          type, key: " ", code: "Space", windowsVirtualKeyCode: 32
        });
        await awaitState(current => current.tick > ended.tick + 10);
        assert.deepEqual((await state()).state, ended.state, "terminal HP cannot repeatedly spend lives or flap");
        assert.deepEqual((await state()).position, ended.position);
      }
      await click("#stop"); await start();
      assert.equal((await state()).state.livesRemaining, count, "restarting Play resets the configured count");
      await click("#stop");
      results.push({ connected, playerIndex, count, deaths: ended.state.deaths, hud: ended.hud });
    }
    const ledges = structuredClone(seed);
    ledges.playerLives = { count: 3, infinite: false };
    ledges.objects.push({ ...generic.createDesignObject("safe-ledge", asset.assetId, { x: 1056, y: 1056 }, 9, catalog),
      size: { width: 256, height: 32 }, collision: { x: 0, y: 0, width: 256, height: 32 } });
    await writeDesign(ledges);
    await click("#player-settings"); await setValue("#player-sprite-player", "0"); await click("#player-settings-close");
    await start();
    const respawn = await awaitState(current => current.state.deaths === 1);
    assert.deepEqual(respawn.position, { x: 1064, y: 1048 });
    assert.equal(respawn.state.hp, 100);
    assert.equal(respawn.state.livesRemaining, 2);
    assert.equal(respawn.state.grounded, true);
    assert.equal(respawn.state.velocityY, 0);
    await awaitState(current => current.tick >= respawn.tick + 15);
    assert.equal((await state()).state.hp, 100, "respawned rider remains safely supported at full HP");
    await click("#stop"); await writeDesign(seed);
  }
  evidence.playerLives = { results, safeRespawnBothPaths: true, nativeNumberArrows: true, disposable: true };
}
