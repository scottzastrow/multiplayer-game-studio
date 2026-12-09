import assert from "node:assert/strict";

// Use the existing disposable browser harness and its actual Open Game picker.
// The same target must own every step, including returning to the first game.
export async function exerciseSkyriders({ cdp, click, setValue, evaluate, waitFor, evidence }) {
  const read = (selector) => evaluate("document.querySelector(" + JSON.stringify(selector) + ").value");
  const ready = () =>
    waitFor(
      'document.querySelector("#studio")?.dataset.model === "skyriders" && !!document.querySelector("#row-1:enabled")'
    );
  async function choose(id) {
    await click("#open-game");
    const entry = '[data-project-id="' + id + '"] input';
    await waitFor("!!document.querySelector(" + JSON.stringify(entry) + ")");
    await click(entry);
    await click("#open-selected");
  }
  // The harness may open an unsaved first-run map. Create a durable return target.
  await click("#new-game");
  await setValue("#new-name", "Switch target");
  await setValue("#new-author", "Disposable test");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  const other = await evaluate("window.__studioTest.identity().projectId");
  await choose("astraeum-skyriders");
  await ready();
  assert.equal(await evaluate('document.querySelectorAll("#asset-list .asset-card").length'), 21);
  assert.equal(await evaluate('document.querySelectorAll("#object-tree .tree-item").length'), 9);
  assert.equal(await evaluate('document.querySelector("#export-game").disabled'), true);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 950, deviceScaleFactor: 1, mobile: false });
  const count = () => evaluate('document.querySelector("#object-count").textContent');
  const selected = async () => Promise.all(["x", "y", "w", "h"].map(async k => Number(await read("#" + k))));
  const stroke = async (from, to, cancel = false) => {
    const rect = await evaluate('document.querySelector("#map-canvas").getBoundingClientRect().toJSON()');
    const mouse = (type, [x, y]) => cdp("Input.dispatchMouseEvent", {
      type, x: rect.left + x * rect.width / 960, y: rect.top + y * rect.height / 540,
      button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1
    });
    await mouse("mousePressed", from);
    await mouse("mouseMoved", to);
    if (cancel) {
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
    }
    await mouse("mouseReleased", to);
  };
  await setValue("#editor-tool", "tile-paint");
  if (!await evaluate('document.querySelector("#snap-grid").checked')) await click("#snap-grid");
  for (const action of ["lock", "visible"]) {
    const toggle = '#layer-list [data-layer="ledges"] [data-action="' + action + '"]';
    await click(toggle);
    await stroke([242, 223], [515, 291]);
    assert.equal(await count(), "9");
    assert.match(await evaluate('document.querySelector("#status").textContent'), /unlock/);
    await click(toggle);
  }
  await stroke([242, 223], [515, 291]);
  assert.deepEqual(await selected(), [240, 224, 272, 18]);
  await click("#undo");
  await stroke([240, 224], [560, 224], true);
  assert.equal(await count(), "9");
  assert.equal(await evaluate('document.querySelector("#undo").disabled'), true);
  await stroke([320, 304], [560, 304]);
  assert.match(await evaluate('document.querySelector("#status").textContent'), /overlap/);
  assert.equal(await count(), "9");
  await stroke([240, 248], [512, 248]);
  assert.match(await evaluate('document.querySelector("#status").textContent'), /above every rune/);
  assert.equal(await count(), "9");
  await click("#snap-grid");
  await stroke([560, 226], [280, 226]);
  assert.equal(await count(), "10");
  assert.deepEqual(await selected(), [280, 226, 280, 18]);
  await click("#undo");
  assert.equal(await count(), "9");
  await click("#redo");
  assert.equal(await count(), "10");
  await setValue("#editor-tool", "select");
  await stroke([560, 244], [624, 252]);
  assert.deepEqual(await selected(), [280, 226, 344, 26]);
  await stroke([452, 252], [452, 280]);
  assert.match(await evaluate('document.querySelector("#status").textContent'), /above every rune/);
  assert.deepEqual(await selected(), [280, 226, 344, 26], "blocked rune rolls the resize back");
  await stroke([280, 239], [210, 239]);
  assert.deepEqual(await selected(), [210, 226, 414, 26]);
  await click("#undo");
  assert.deepEqual(await selected(), [280, 226, 344, 26]);
  await click("#redo");
  await click("#slot-ledge");
  assert.equal(await count(), "11");
  await click("#undo");
  await click("#row-1");
  await setValue("#w", "207");
  await click("#player-settings");
  await setValue("#lives", "5");
  await setValue("#forwardSpeed", "143");
  await click("#player-settings-close");
  await choose(other);
  await click("#switch-cancel");
  await click("#open-cancel");
  assert.equal(await read("#w"), "207");
  await click("#save");
  await setValue("#copy-name", "Studio regression");
  await click('#copy-form button[type="submit"]');
  await waitFor('!!document.querySelector("#export-game:enabled")');
  const id = await evaluate('new URL(location.href).searchParams.get("skyriders")');
  assert.match(id, /^astraeum-skyriders-[a-z0-9]+$/);
  for (const count of ["1", "2"]) {
    await click("#player-settings");
    await setValue("#count", count);
    await click("#player-settings-close");
    await click("#play");
    await waitFor('Number(document.querySelector("#map-canvas").dataset.tick) > 3');
    await click("#stop");
  }
  await setValue("#levelName", "Cloud level");
  await choose(other);
  await click("#switch-save");
  await waitFor('!!document.querySelector("#level-select:enabled")');
  await choose(id);
  await ready();
  assert.equal(await read("#w"), "207");
  assert.equal(await read("#levelName"), "Cloud level");
  assert.equal(await read("#lives"), "5");
  assert.equal(await read("#forwardSpeed"), "143");
  assert.equal(await count(), "10");
  await click("#row-8");
  assert.deepEqual(await selected(), [210, 226, 414, 26]);
  await choose("astraeum-skyriders");
  await waitFor('location.search === "?skyriders=sample"');
  await ready();
  assert.equal(await count(), "9");
  assert.equal(await read("#w"), "190");
  evidence.ledge = { x: 210, y: 226, w: 414, h: 26, cancel: true, overlapRejected: true, reopened: true };
  assert.equal(await read("#lives"), "3");
  evidence.skyriders = { sharedWorkspace: true, privateCopy: true, players: [1, 2], sampleIntact: true };
}
