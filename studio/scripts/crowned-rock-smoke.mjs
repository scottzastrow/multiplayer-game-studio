import assert from "node:assert/strict";

export async function exerciseCrownedRock({
  origin, idleProject, click, setValue, evaluate, cdp, waitFor, captureElement, evidence
}) {
  assert.ok(idleProject, "crowned-rock acceptance requires a disposable copy of the saved Joust project");
  const projectUrl = `${origin}/api/projects/${idleProject}`;
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.projectId === idleProject && row.model === "generic-grid-v1");
  assert.ok(map, "the copied database contains the existing Joust level");
  const mapUrl = `${projectUrl}/maps/${map.mapId}`;
  const sectionsUrl = `${projectUrl}/levels/${map.mapId}/sections`;
  const { assets } = await (await fetch(`${projectUrl}/assets`)).json();
  const { document: original } = await (await fetch(mapUrl)).json();
  const asset = assets.find(item => item.assetId ===
    "asset-543dfe2d725e32e54b28dad92efa74ca46254e697d12803280c1d22ef4d3a014");
  assert.ok(asset && asset.width === 458 && asset.height === 156, "use the actual imported crowned-rock PNG");
  const rock = original.objects.find(object => object.assetId === asset.assetId && object.collision);
  assert.ok(rock, "edit an already-saved Solid placement, not a new import or replacement rock");
  assert.deepEqual(rock.collision, { x: 14, y: 62, width: 426, height: 68 });
  assert.equal(rock.attachedColliders, undefined, "this saved fixture needs two disposable attached boulder boxes");
  const originals = original.objects.filter(object => object.type === "collision");
  assert.equal(originals.length, 3, "retain all three existing standalone boulder boxes");
  const fixture = structuredClone(original);
  fixture.movementMode = "side-view";
  fixture.objects.find(object => object.assetId === "generic-player").transform = {
    x: rock.transform.x + 128, y: rock.transform.y - 64
  };
  const spawn = fixture.objects.find(object => object.assetId === "generic-player");
  spawn.transform.x = Math.round(spawn.transform.x / 32) * 32;
  spawn.transform.y = Math.floor(spawn.transform.y / 32) * 32;
  const savedSections = await (await fetch(sectionsUrl)).json();
  assert.equal(savedSections.sections.length, 1, "start with the real single-section saved level");
  const response = await fetch(sectionsUrl, { method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationId: `crowned-${crypto.randomUUID()}`, revision: savedSections.revision,
      sections: savedSections.sections.map(section => ({
        sectionId: section.sectionId, revision: section.revision,
        document: section.mapId === map.mapId ? fixture : section.document
      })),
      archivedSections: savedSections.archivedSections ?? []
    }) });
  assert.equal(response.status, 200, await response.text());
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await click("#open-game");
  await waitFor(`!!document.querySelector('.open-entry[data-project-id="${idleProject}"] input')`);
  await click(`.open-entry[data-project-id="${idleProject}"] input`);
  await click("#open-selected");
  await waitFor(`!document.querySelector("#open-dialog").open &&
    document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)})`);
  const section = await evaluate(`window.__studioTest.sections().find(item => item.mapId === ${JSON.stringify(map.mapId)})`);
  const offset = { x: section.gridX * 2048, y: section.gridY * 2048 };
  const document = () => evaluate("window.__studioTest.document()");
  const draftRock = async () => (await document()).objects.find(object => object.id === rock.id);
  const selectBox = id => click(`#object-collider-list [data-collider-id="${id}"]`);
  const assertSelected = async id => assert.equal(await evaluate(
    `document.querySelector('#object-collider-list [data-collider-id="${id}"]')?.getAttribute("aria-pressed")`), "true");
  const frameRock = (zoom = 1.75) => evaluate(`window.__studioTest.setView({ zoom: ${zoom},
    cameraX: ${offset.x + rock.transform.x - 50}, cameraY: ${offset.y + rock.transform.y - 180} })`);
  const selectRock = async () => {
    const selector = `.tree-item[data-object-id="${rock.id}"]`;
    if (!await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) {
      await click('#object-tree details[data-layer="props"] summary');
    }
    await click(selector);
    if (await evaluate('document.querySelector("#edit-colliders").getAttribute("aria-pressed")') !== "true") {
      await click("#edit-colliders");
    }
    await frameRock();
  };
  const drag = async (from, to) => {
    const point = value => evaluate(`window.__studioTest.worldToClient(
      ${offset.x + rock.transform.x + value.x}, ${offset.y + rock.transform.y + value.y})`);
    const start = await point(from), end = await point(to);
    for (const p of [start, end]) assert.equal(
      await evaluate(`document.elementFromPoint(${p.x}, ${p.y})?.id`), "map-canvas",
      "the real pointer gesture is unobscured");
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...start });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...end, buttons: 1 });
    await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", buttons: 0 });
  };
  const save = async () => {
    await click("#save");
    await waitFor('document.querySelector("#save").disabled && !document.querySelector("#play").disabled && ' +
      'document.querySelector("#save-state").classList.contains("saved")');
    assert.doesNotMatch(await evaluate('document.querySelector("#status").textContent'), /failed|rejected/i);
  };
  const reload = async () => {
    await evaluate("window.crownedReloadToken = true");
    await cdp("Page.reload");
    await waitFor(`!window.crownedReloadToken &&
      document.querySelector("#project-name")?.textContent.includes(${JSON.stringify(map.name)}) &&
      !document.querySelector("#play").disabled`);
  };
  const selectedHandlePixels = box => evaluate(`(() => {
    const canvas = document.querySelector("#map-canvas"), context = canvas.getContext("2d");
    const bounds = canvas.getBoundingClientRect();
    const box = ${JSON.stringify({ ...box,
      x: offset.x + rock.transform.x + box.x, y: offset.y + rock.transform.y + box.y })};
    return [[0,0],[0.5,0],[1,0],[1,0.5],[1,1],[0.5,1],[0,1],[0,0.5]].map(([x,y]) => {
      const point = window.__studioTest.worldToClient(box.x + x * box.width, box.y + y * box.height);
      return [...context.getImageData(Math.floor((point.x - bounds.left) * canvas.width / bounds.width),
        Math.floor((point.y - bounds.top) * canvas.height / bounds.height), 1, 1).data];
    });
  })()`);
  const newTop = 67;
  const firstClickCases = [];
  await setValue("#editor-tool", "select");
  await frameRock();
  assert.deepEqual((await evaluate("window.__studioTest.selection()")).ids, [],
    "start in normal Select with nothing selected, without opening Edit Colliders");
  for (const initialSelection of ["nothing-selected", "artwork-selected"]) {
    if (initialSelection === "artwork-selected") {
      await drag({ x: 64, y: 32 }, { x: 64, y: 32 });
      assert.deepEqual((await evaluate("window.__studioTest.selection()")).ids, [rock.id],
        "click artwork outside all colliders to select the PNG itself");
      assert.equal(await evaluate('document.querySelector("#edit-colliders").getAttribute("aria-pressed")'), "false",
        "the repeat starts in artwork editing, not collider editing");
    }
    const beforeClick = await document();
    const center = { x: rock.collision.x + rock.collision.width / 2,
      y: rock.collision.y + rock.collision.height / 2 };
    await drag(center, center);
    const clickResult = await evaluate(`({
      tool: document.querySelector("#editor-tool").value,
      selection: window.__studioTest.selection().ids,
      colliderEditing: document.querySelector("#edit-colliders").getAttribute("aria-pressed"),
      selectedBox: document.querySelector('#object-collider-list [aria-pressed="true"]')?.dataset.colliderId
    })`);
    assert.deepEqual(clickResult, { tool: "select", selection: [rock.id],
      colliderEditing: "true", selectedBox: "primary" },
    `${initialSelection}: the first canvas click must reach the imported collider, not artwork movement: ${JSON.stringify(clickResult)}`);
    assert.deepEqual(await document(), beforeClick, "selecting the collider changes no geometry");
    const pixels = await selectedHandlePixels(rock.collision);
    assert.deepEqual(pixels, Array.from({ length: 8 }, () => [255, 102, 112, 255]),
      `${initialSelection}: all eight handles appear around the long box on the first click`);
    const screenshot = await captureElement("#editor-view", `crowned-rock-first-click-${initialSelection}.png`);
    await drag({ x: center.x, y: rock.collision.y }, { x: center.x, y: newTop });
    const expected = structuredClone(beforeClick);
    expected.objects.find(object => object.id === rock.id).collision = {
      ...rock.collision, y: newTop, height: rock.collision.y + rock.collision.height - newTop
    };
    assert.deepEqual(await document(), expected,
      `${initialSelection}: only the collider top moves; artwork, sides, bottom and every other box stay fixed`);
    await click("#undo");
    assert.deepEqual(await document(), beforeClick, "one Undo restores the top-edge gesture");
    firstClickCases.push({ initialSelection, clickResult, handlePixels: pixels, screenshot,
      before: rock.collision, after: expected.objects.find(object => object.id === rock.id).collision });
  }
  await selectRock();
  for (const box of [
    { x: 296, y: 14, width: 66, height: 50 },
    { x: 258, y: 40, width: 38, height: 25 }
  ]) {
    await click("#add-box-collider");
    for (const key of ["width", "height", "x", "y"]) await setValue(`#object-collider-${key}`, String(box[key]));
  }
  await save();
  const before = await document();
  const beforeRock = await draftRock();
  assert.equal(beforeRock.attachedColliders.length, 2, "two attached boulder boxes are present before the stock edit");
  await assertSelected("box-2");
  await drag({ x: 128, y: 100 }, { x: 128, y: 100 });
  await assertSelected("primary");
  assert.deepEqual(await document(), before, "directly selecting the long red box does not move it or the PNG");
  await selectBox("box-2");
  await drag({ x: rock.collision.x + rock.collision.width / 2, y: rock.collision.y },
    { x: rock.collision.x + rock.collision.width / 2, y: newTop });
  await assertSelected("primary");
  const after = await document();
  const edited = await draftRock();
  assert.deepEqual(edited, {
    ...beforeRock, collision: { ...rock.collision, y: newTop, height: rock.collision.y + rock.collision.height - newTop }
  }, "only the stock top moves: artwork, both boulder boxes, sides and bottom stay fixed");
  assert.deepEqual(after.objects.filter(object => object.id !== rock.id),
    before.objects.filter(object => object.id !== rock.id), "all other saved placements, including three standalone boxes, stay fixed");
  await click("#undo");
  assert.deepEqual(await document(), before, "one Undo restores only the top-edge gesture");
  await click("#redo");
  assert.deepEqual(await document(), after, "Redo restores exactly the same edited edge");
  await save();
  await reload();
  assert.deepEqual(await document(), after, "Save/reopen preserves the complete document, not only a test-hook copy");
  await selectRock();
  await click("#edit-colliders");
  await setValue("#object-x", String(rock.transform.x + 32));
  assert.deepEqual(await draftRock(), { ...edited, transform: { ...edited.transform, x: edited.transform.x + 32 } },
    "moving the artwork carries all attached boxes without changing their relative shapes");
  assert.deepEqual((await document()).objects.filter(object => object.type === "collision"), originals,
    "moving artwork does not move standalone boxes");
  await click("#undo");
  await frameRock(0.5);
  await drag({ x: asset.width, y: asset.height }, { x: asset.width * 2, y: asset.height * 2 });
  const scaled = await draftRock();
  const twice = box => Object.fromEntries(Object.entries(box).map(([key, value]) => [key, key === "id" ? value : value * 2]));
  assert.deepEqual(scaled.collision, twice(edited.collision), "artwork resizing scales the edited stock box");
  assert.deepEqual(scaled.attachedColliders, edited.attachedColliders.map(twice), "artwork resizing scales both boulder boxes");
  assert.deepEqual(scaled.size, { width: asset.width * 2, height: asset.height * 2 });
  assert.deepEqual((await document()).objects.filter(object => object.type === "collision"), originals,
    "artwork resizing leaves standalone boxes independent");
  await click("#undo");
  assert.deepEqual(await document(), after, "Undo restores native artwork and all three boxes together");
  await click("#edit-colliders");
  await frameRock();
  await assertSelected("primary");
  assert.equal(await evaluate('document.querySelectorAll("#object-collider-list button").length'), 3);
  const handlePixels = await selectedHandlePixels(edited.collision);
  assert.deepEqual(handlePixels, Array.from({ length: 8 }, () => [255, 102, 112, 255]),
    "the actual selected long box visibly has eight red handles");
  const editorScreenshot = await captureElement("#editor-view", "crowned-rock-selected-stock-box.png");
  const results = [];
  for (const connected of [false, true]) {
    if (connected) {
      await click("#edit-colliders");
      await click("#section-add");
      await click('#section-placement [data-direction="east"]');
      await click("#section-confirm");
      await save();
    }
    assert.equal((await evaluate("window.__studioTest.sections()")).length, connected ? 2 : 1);
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing"');
    await click("#play-host canvas");
    await waitFor('JSON.parse(document.querySelector("#play-host canvas").dataset.playerState).grounded');
    const position = await evaluate('JSON.parse(document.querySelector("#play-host canvas").dataset.position)');
    const expectedFootY = offset.y + rock.transform.y + newTop;
    assert.ok(Math.abs(position.y + 8 - expectedFootY) < 0.02,
      `${connected ? "connected" : "single-section"} Play lands the rider at the edited top, not the imported default`);
    assert.ok(position.x > offset.x + rock.transform.x + 64 && position.x < offset.x + rock.transform.x + 230,
      "the rider lands on the exposed long box, away from all small boulder boxes");
    const screenshot = await captureElement("#play-host", `crowned-rock-${connected ? "connected" : "single"}-landing.png`);
    results.push({ connected, position, footY: position.y + 8, expectedFootY, screenshot });
    await click("#stop");
  }
  assert.deepEqual(await draftRock(), edited, "both Play paths preserve the saved artwork and all three attached boxes");
  const { assets: retainedAssets } = await (await fetch(`${projectUrl}/assets`)).json();
  assert.deepEqual(retainedAssets, assets, "no reimport, asset-default mutation or credit changes");
  evidence.crownedRock = { assetId: asset.assetId, placementId: rock.id, original: rock,
    firstClickCases,
    before: beforeRock, after: edited, addedBoulderBoxesOnlyInDisposableCopy: true,
    originalStandaloneBoxes: originals, undoRedo: true, saveReopen: true, artworkMoveAndProportionalResize: true,
    selectedHandlePixels: handlePixels, editorScreenshot, play: results };
}
