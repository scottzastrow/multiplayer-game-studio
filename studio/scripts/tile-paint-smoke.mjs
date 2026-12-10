import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { register } from "node:module";
import { decodeTile } from "../extensions/tile-package.mjs";

export async function exerciseTilePaint({ origin, click, setValue, evaluate, waitFor, cdp, evidence }) {
  const doc = () => evaluate("window.__studioTest.document()");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 950, deviceScaleFactor: 1, mobile: false });
  await click("#new-game");
  await setValue("#new-name", "Tile Paint fixture");
  await setValue("#new-author", "Disposable test");
  await click("#new-create");
  await waitFor('!document.querySelector("#new-dialog").open');
  const { projectId } = await evaluate("window.__studioTest.identity()");
  const project = origin + "/api/projects/" + projectId;
  const slots = ["beginning", "middle", "end"];
  const recipe = {};
  for (const [index, slot] of slots.entries()) {
    const data = await evaluate(`(() => {
      const canvas = document.createElement("canvas");
      canvas.width = [26, 37, 22][${index}]; canvas.height = 64;
      const context = canvas.getContext("2d");
      context.fillStyle = ["#ff0000", "#00ff00", "#0000ff"][${index}];
      context.fillRect(0, 0, canvas.width, 64);
      if (${index} === 1) context.clearRect(0, 0, 1, 64);
      return canvas.toDataURL().split(",")[1];
    })()`);
    const response = await fetch(project + "/assets", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: slot, category: "prop", author: "Artist " + index, source: "Synthetic",
        filename: slot + ".png", data }) });
    assert.equal(response.status, 201, await response.clone().text());
    recipe[slot] = (await response.json()).assets[0].assetId;
  }
  const reload = async () => {
    await evaluate("window.beforeTileReload = true");
    await cdp("Page.reload", {});
    await waitFor('!window.beforeTileReload && document.querySelector("#play:enabled") && ' +
      'document.querySelector("#project-name").textContent.includes("Tile Paint fixture")');
    await evaluate("window.__studioTest.setView({zoom: 1, cameraX: 800, cameraY: 768})");
  };
  await reload();
  const drag = async (x, y, toX, toY) => {
    for (const [type, px, py] of [["mousePressed", x, y], ["mouseMoved", toX, toY], ["mouseReleased", toX, toY]]) {
      const point = await evaluate(`window.__studioTest.worldToClient(${px + 800},${py + 768})`);
      await cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    }
    await evaluate("new Promise(resolve => requestAnimationFrame(resolve))");
  };
  const initial = (await doc()).objects.length;
  await setValue("#editor-tool", "tile-paint");
  const press = async key => {
    for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", {
      type, key, code: key, text: key === "Enter" && type === "keyDown" ? "\r" : "",
      windowsVirtualKeyCode: { Escape: 27, Enter: 13, ArrowDown: 40 }[key]
    });
  };
  for (const [index, slot] of slots.entries()) {
    const picker = "#tile-" + slot + "-picker", menu = "#tile-" + slot + "-menu";
    await click(picker);
    await waitFor(`document.activeElement.closest("${menu}") !== null`);
    const rows = await evaluate(`[...document.querySelectorAll("${menu} button")].slice(1).map(row => {
      const thumb = row.querySelector("canvas");
      const {left, right} = thumb.getBoundingClientRect();
      return [row.value, row.querySelector("small").textContent.split(" · ")[0],
        right > left && right < row.querySelector("span").getBoundingClientRect().left,
        [...thumb.getContext("2d").getImageData(22, 22, 1, 1).data]];
    })`);
    assert.deepEqual(rows, slots.map((piece, i) => [recipe[piece], piece + ".png", true,
      [i === 0 ? 255 : 0, i === 1 ? 255 : 0, i === 2 ? 255 : 0, 255]]));
    if (!index) {
      await press("ArrowDown");
      await press("Escape");
      await waitFor(`!document.querySelector("${menu}").matches(":popover-open")`);
      assert.equal(await evaluate('document.querySelector("#editor-tool").value'), "tile-paint");
      assert.equal(await evaluate('document.querySelector("#tile-beginning").value'), "");
      await click(picker);
      await waitFor(`document.activeElement.closest("${menu}") !== null`);
      await press("ArrowDown");
      await press("Enter");
    } else {
      await click(menu + ' button[value="' + recipe[slot] + '"] canvas');
    }
    await waitFor(`document.querySelector("${picker} canvas") && !document.querySelector("${menu}").matches(":popover-open")`);
    assert.equal(await evaluate(`document.querySelector("#tile-${slot}").value`), recipe[slot]);
  }
  await drag(416, 384, 96, 402);
  const drawn = await doc();
  assert.equal(drawn.objects.length, initial + 1, await evaluate('document.querySelector("#status").textContent'));
  const platform = drawn.objects.at(-1);
  assert.deepEqual(platform.tilePaint, recipe);
  assert.deepEqual(platform.transform, { x: 896, y: 1152 });
  assert.deepEqual(platform.collision, { x: 0, y: 0, width: 320, height: 64 });
  assert.equal(await evaluate('document.querySelector("#build-capacity-meter").value'), initial + 1);
  await click("#undo");
  assert.equal((await doc()).objects.length, initial);
  await click("#redo");
  await setValue("#editor-tool", "select");
  await drag(210, 405, 210, 405);
  assert.equal(await evaluate('document.querySelector("#edit-colliders").getAttribute("aria-pressed")'), "true");
  await drag(256, 384, 256, 412);
  assert.deepEqual((await doc()).objects.at(-1).collision, { x: 0, y: 32, width: 320, height: 32 });
  await click("#edit-colliders");
  await drag(416, 416, 512, 416);
  const edited = (await doc()).objects.at(-1);
  assert.deepEqual(edited.size, { width: 416, height: 64 });
  assert.deepEqual(edited.collision, { x: 0, y: 32, width: 416, height: 32 });
  await click("#save");
  await waitFor('document.querySelector("#save-state").textContent.includes("Saved")');
  await reload();
  assert.deepEqual((await doc()).objects.at(-1), edited);
  await click("#play");
  await waitFor('document.querySelector("#play-host canvas")?.dataset.position || !document.querySelector("#play-error").hidden');
  assert.equal(await evaluate('document.querySelector("#studio").dataset.playState'), "playing",
    await evaluate('document.querySelector("#play-error").textContent'));
  const colors = await evaluate(`(() => {
    const ctx = document.querySelector("#play-host canvas").getContext("2d");
    return [10, 40, 120, 410].map(x => {
      const point = ctx.getTransform().transformPoint(new DOMPoint(896 + x, 1160));
      return [...ctx.getImageData(Math.floor(point.x), Math.floor(point.y), 1, 1).data];
    });
  })()`);
  assert.deepEqual(colors, [[255,0,0,255], [0,255,0,255], [0,255,0,255], [0,0,255,255]]);
  await click("#stop");
  const response = await fetch(project + "/export-game", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ project: "Tile Paint fixture", author: "Disposable test", version: "1.0.0" }) });
  if (response.status !== 200) throw new Error(await response.text());
  register("./public-runtime-loader.mjs", import.meta.url);
  const { unzipSync } = await import("fflate");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (process.env.STUDIO_TILE_TEST_ZIP) await writeFile(process.env.STUDIO_TILE_TEST_ZIP, bytes, { flag: "wx" });
  const files = unzipSync(bytes);
  const map = JSON.parse(Buffer.from(files["campaign.json"])).levels[0].map.sections[0].map;
  assert.equal(map.collisions.length, 1);
  const box = map.collisions[0];
  assert.deepEqual(box.shape, { type: "rect", width: 416, height: 32 });
  assert.deepEqual(map.objects.find(object => object.id === box.objectId).position, { x: 1104, y: 1200 });
  const art = map.objects.find(object => object.id === edited.id);
  const media = art.properties.mediaId;
  const manifest = JSON.parse(Buffer.from(files["theme.json"]));
  for (const n of [0, 1, 2]) assert.ok(manifest.assetProvenance[media].author.includes("Artist " + n));
  const png = decodeTile(Buffer.from(files[manifest.assets.required[media].path]));
  assert.equal(png.width, 416);
  for (let x = 0; x < png.width; x++) {
    const pixel = x < 26 ? [255, 0, 0, 255] : x >= 394 ? [0, 0, 255, 255]
      : (x - 26) % 37 ? [0, 255, 0, 255] : [0, 0, 0, 0];
    assert.deepEqual([...png.pixels.subarray(x * 4, x * 4 + 4)], pixel, "exported column " + x);
  }
  evidence.tilePaint = { size: edited.size, collision: edited.collision, sections: 1, media, exported: true };
}
