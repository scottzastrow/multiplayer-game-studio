import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function exerciseScrollingBackground({
  origin, idleProject, click, setValue, selectFile, evaluate, cdp, waitFor, captureElement, evidence
}) {
  assert.ok(idleProject, "use a disposable copy of the saved game");
  const projectUrl = `${origin}/api/projects/${idleProject}`;
  let { assets } = await (await fetch(`${projectUrl}/assets`)).json();
  const original = assets.find(asset => asset.width / asset.height === 10 && asset.format === "gif");
  assert.ok(original, "preserve the existing ten-panel panorama and its credits");
  const { maps } = await (await fetch(`${origin}/api/projects`)).json();
  const map = maps.find(row => row.projectId === idleProject);
  const sectionsUrl = `${projectUrl}/levels/${map.mapId}/sections`;
  const saved = await (await fetch(sectionsUrl)).json();
  assert.equal(saved.sections.length, 1);
  const open = async () => {
    await click("#open-game");
    await waitFor(`!!document.querySelector('.open-entry[data-project-id="${idleProject}"] input')`);
    await click(`.open-entry[data-project-id="${idleProject}"] input`);
    await click("#open-selected");
    await waitFor('!document.querySelector("#open-dialog").open && !document.querySelector("#play").disabled');
  };
  await open();
  let lava = assets.find(asset => asset.width === 1560 && asset.height === 156 && asset.format === "gif");
  if (!lava) {
    assert.ok(process.env.STUDIO_SCROLLING_GIF, "set STUDIO_SCROLLING_GIF to the authorized 1560x156 test copy");
    await click("#import-assets");
    await selectFile(process.env.STUDIO_SCROLLING_GIF);
    await setValue("#asset-import-name", "Disposable 1560 heat panorama");
    await setValue("#asset-import-category", "prop");
    await setValue("#asset-import-author", original.author);
    await setValue("#asset-import-source", `${original.source}; disposable 1560x156 copy of ${original.assetId}`);
    await click("#asset-import-submit");
    await waitFor('!document.querySelector("#asset-import-dialog").open');
    ({ assets } = await (await fetch(`${projectUrl}/assets`)).json());
    lava = assets.find(asset => asset.width === 1560 && asset.height === 156 && asset.format === "gif");
  }
  assert.ok(lava, "verification uses exactly 1560x156, not the original 1920x192 asset");
  const decoded = await evaluate(`(async () => {
    const { pixelHeat } = await import("/extensions/heat-field.js");
    const response = await fetch(${JSON.stringify(`${projectUrl}/assets/${lava.assetId}`)});
    const decoder = new ImageDecoder({ data: await response.arrayBuffer(), type: "image/gif" });
    const frames = [];
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const canvas = document.createElement("canvas"); canvas.width = 1560; canvas.height = 156;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      for (let index = 0; index < track.frameCount; index++) {
        const { image } = await decoder.decode({ frameIndex: index, completeFramesOnly: true });
        context.clearRect(0,0,1560,156); context.drawImage(image,0,0);
        frames.push({ width: 1560, height: 156, duration: image.duration / 1000000,
          pixels: context.getImageData(0,0,1560,156).data });
        image.close();
      }
      let best = { row: 0, heat: 0 };
      const x = Math.floor(2000 * 156 / 2048);
      for (let y = 50; y < 146; y++) {
        const offset = (y*1560+x)*4;
        const heat = frames.reduce((sum, frame) => sum + pixelHeat(...frame.pixels.subarray(offset,offset+4)),0);
        if (heat > best.heat) best = { row: y, heat };
      }
      window.scrollingReference = { frames, repeatCount: track.repetitionCount };
      return { width: canvas.width, height: canvas.height, frames: frames.length,
        durations: frames.map(frame => frame.duration), infiniteLoop: track.repetitionCount === Infinity, best };
    } finally { decoder.close(); }
  })()`);
  assert.equal(decoded.frames, 64);
  assert.deepEqual(decoded.durations, Array(64).fill(0.1));
  assert.equal(decoded.infiniteLoop, true);
  assert.ok(decoded.best.heat > 0);
  const fixture = structuredClone(saved.sections[0].document);
  const background = fixture.objects.find(object => object.assetId === original.assetId);
  const rock = fixture.objects.find(object => object.collision &&
    assets.some(asset => asset.assetId === object.assetId && asset.width === 458 && asset.height === 156));
  assert.ok(background && rock, "reuse the copied placement identities");
  background.assetId = lava.assetId;
  background.transform = { x: 0, y: 0 };
  delete background.scrollingBackground;
  background.heatField = { sourceAssetId: lava.assetId, peakDamagePerSecond: 25 };
  fixture.movementMode = "side-view";
  fixture.jumpsPerAirtime = "unlimited";
  fixture.objects = fixture.objects.filter(object => object.type === "spawn" || object === background || object === rock);
  rock.transform = { x: 1568, y: Math.round((decoded.best.row + 0.5) * 2048 / 156) - rock.collision.y };
  const start = fixture.objects.find(object => object.assetId === "generic-player");
  start.transform = { x: 1984, y: Math.floor((rock.transform.y - 160) / 32) * 32 };
  start.health = { maxHp: 100000 };
  const response = await fetch(sectionsUrl, { method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ operationId: `scrolling-${crypto.randomUUID()}`, revision: saved.revision,
      sections: saved.sections.map(section => ({ sectionId: section.sectionId, revision: section.revision,
        document: fixture })), archivedSections: saved.archivedSections ?? [] }) });
  assert.equal(response.status, 200, await response.text());
  await evaluate("window.scrollingReloadToken = true");
  await cdp("Page.reload");
  await waitFor(`!window.scrollingReloadToken && window.__studioTest?.document()?.objects.some(object =>
    object.id === ${JSON.stringify(background.id)} && object.assetId === ${JSON.stringify(lava.assetId)}) &&
    !document.querySelector("#play").disabled`);
  const draft = () => evaluate("window.__studioTest.document()");
  const select = async id => {
    const selector = `.tree-item[data-object-id="${id}"]`;
    if (!await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) {
      const object = (await draft()).objects.find(object => object.id === id);
      await click(`#object-tree details[data-layer="${object.layer}"] summary`);
    }
    await click(selector);
  };
  await select(background.id);
  await click("#scrolling-background");
  assert.equal((await draft()).objects.find(object => object.id === background.id).scrollingBackground, true,
    await evaluate('document.querySelector("#status").textContent'));
  await click("#undo");
  assert.equal((await draft()).objects.find(object => object.id === background.id).scrollingBackground, undefined);
  await click("#redo");
  if (!await evaluate('document.querySelector("#heat-background").checked')) await click("#heat-background");
  await select(rock.id);
  if (!await evaluate('document.querySelector("#heat-receiver").checked')) await click("#heat-receiver");
  await setValue("#heat-background-source", JSON.stringify({ mapId: map.mapId, objectId: background.id }));
  await setValue("#heat-contact-dps", "30");
  await click("#player-settings");
  await setValue("#player-control-mode", "keyboard-only");
  await click("#player-settings-close");
  await click("#save");
  await waitFor('document.querySelector("#save").disabled && document.querySelector("#save-state").classList.contains("saved")');
  const authored = await draft();
  await cdp("Page.reload");
  await waitFor(`window.__studioTest?.document()?.objects.some(object =>
    object.id === ${JSON.stringify(background.id)} && object.scrollingBackground) &&
    !document.querySelector("#play").disabled`);
  assert.deepEqual(await draft(), authored);
  await select(background.id);
  assert.equal(await evaluate('document.querySelector("#scrolling-background").checked'), true);
  const exported = await fetch(`${projectUrl}/export-game`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({
      project: "Scrolling verification", version: "1.0.0", author: "Disposable fixture" }) });
  assert.equal(exported.status, 400);
  assert.match(await exported.text(), /Scrolling backgrounds.*Engine export/);
  const key = async (direction, down) => cdp("Input.dispatchKeyEvent", {
    type: down ? "keyDown" : "keyUp", key: direction, code: direction,
    windowsVirtualKeyCode: direction === "ArrowRight" ? 39 : direction === "ArrowLeft" ? 37 : 32
  });
  const flap = async () => { await key("Space", true); await key("Space", false); };
  const state = () => evaluate(`(() => {
    const canvas = document.querySelector("#play-host canvas");
    return { tick: Number(canvas.dataset.tick), position: JSON.parse(canvas.dataset.position),
      viewportWidth: canvas.clientWidth,
      player: JSON.parse(canvas.dataset.playerState), scroll: JSON.parse(canvas.dataset.scrollingBackground),
      heat: JSON.parse(canvas.dataset.heat), cameraX: Number(canvas.dataset.cameraX),
      cameraY: Number(canvas.dataset.cameraY), zoom: Number(canvas.dataset.cameraZoom),
      worldWidth: Number(canvas.dataset.worldWidth), worldHeight: Number(canvas.dataset.worldHeight) };
  })()`);
  const until = async (predicate, timeout = 20000, steer = null) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const current = await state();
      if (predicate(current)) return current;
      if (steer) await steer(current);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail(`Timed out in scrolling Play: ${JSON.stringify(await state())}`);
  };
  const pixels = () => evaluate(`(async () => {
    const { heatFrame } = await import("/extensions/heat-field.js");
    if (!window.scrollingReference) {
      const response = await fetch(${JSON.stringify(`${projectUrl}/assets/${lava.assetId}`)});
      const decoder = new ImageDecoder({data: await response.arrayBuffer(), type: "image/gif"});
      const frames = [];
      try {
        await decoder.tracks.ready;
        const surface = document.createElement("canvas"); surface.width = 1560; surface.height = 156;
        const source = surface.getContext("2d", {willReadFrequently: true});
        for (let i = 0; i < decoder.tracks.selectedTrack.frameCount; i++) {
          const {image} = await decoder.decode({frameIndex:i,completeFramesOnly:true});
          source.clearRect(0,0,1560,156); source.drawImage(image,0,0);
          frames.push({width:1560,height:156,duration:image.duration/1000000,
            pixels:source.getImageData(0,0,1560,156).data}); image.close();
        }
        window.scrollingReference = {frames,repeatCount:decoder.tracks.selectedTrack.repetitionCount};
      } finally {decoder.close();}
    }
    const canvas = document.querySelector("#play-host canvas"), context = canvas.getContext("2d");
    const snapshot = JSON.parse(canvas.dataset.scrollingBackground), transform = context.getTransform();
    const index = heatFrame(window.scrollingReference,snapshot.seconds).index;
    const frame = window.scrollingReference.frames[index];
    const samples = [];
    for (const fraction of [0.05,0.2,0.35,0.5,0.65,0.8,0.95]) {
      const px = Math.floor(canvas.width*fraction), py = Math.floor(1950*transform.d+transform.f);
      const worldX = (((px+0.5-transform.e)/transform.a)%20480+20480)%20480, worldY = (py+0.5-transform.f)/transform.d;
      if (worldX >= 1568 && worldX < 2026 && worldY >= ${rock.transform.y} && worldY < ${rock.transform.y+156}) continue;
      const x = Math.floor(worldX*156/2048), y = Math.floor(worldY*156/2048);
      const offset = (y*1560+x)*4, rgba = frame.pixels.subarray(offset,offset+4), alpha = rgba[3]/255;
      samples.push({x,y,actual:[...context.getImageData(px,py,1,1).data],
        expected:[...rgba.subarray(0,3)].map((value,i)=>Math.round(value*alpha+[238,244,247][i]*(1-alpha))).concat(255)});
    }
    return {index,samples,seconds:snapshot.seconds,scaleX:transform.a,scaleY:transform.d};
  })()`);
  const checkPixels = async () => {
    const result = await pixels();
    assert.equal(result.scaleX, result.scaleY, "the image is never stretched");
    assert.ok(result.samples.length >= 3, "sample scenery, not the overlaid rock artwork");
    for (const sample of result.samples) assert.deepEqual(sample.actual, sample.expected,
      `canvas matches the independently decoded panorama pixel: ${JSON.stringify(sample)}`);
    return result;
  };
  const play = async () => {
    await click("#play");
    await waitFor('document.querySelector("#studio").dataset.playState === "playing" || !document.querySelector("#play-error").hidden');
    assert.equal(await evaluate('document.querySelector("#studio").dataset.playState'), "playing",
      await evaluate('document.querySelector("#play-error-message").textContent'));
    await click("#play-host canvas");
  };
  await play();
  await until(current => current.player.grounded);
  const stopped = await state();
  const centered = current => assert.ok(Math.abs((current.position.x-current.cameraX)*current.zoom -
    current.viewportWidth/2) < 1e-6, "rider stays horizontally centered, including at the seam");
  centered(stopped);
  assert.equal(stopped.worldWidth, 20480);
  assert.equal(stopped.worldHeight, 2048);
  const stoppedPixels = await checkPixels();
  const afterStop = await until(current => current.tick >= stopped.tick + 30);
  assert.deepEqual(afterStop.position, stopped.position);
  assert.equal(afterStop.cameraX, stopped.cameraX);
  assert.equal(afterStop.cameraY, stopped.cameraY);
  assert.ok(afterStop.scroll.seconds > stopped.scroll.seconds);
  assert.ok(afterStop.player.hp < stopped.player.hp);
  const alignment = await evaluate(`(async () => {
    const {integrateHeat,pointHeat,shapeHeat} = await import("/extensions/heat-field.js");
    const before = ${JSON.stringify(stopped)}, after = ${JSON.stringify(afterStop)};
    const bounds = {x:0,y:0,width:20480,height:2048}, animation = window.scrollingReference;
    const area = 25*integrateHeat(animation,before.heat.seconds,after.heat.seconds-before.heat.seconds,
      frame => shapeHeat(frame,bounds,{...before.position,radius:8}));
    const contact = 30*integrateHeat(animation,before.heat.seconds,after.heat.seconds-before.heat.seconds,
      frame => pointHeat(frame,bounds,{x:before.position.x,y:before.position.y+8}));
    return {area,contact,actual:before.player.hp-after.player.hp};
  })()`);
  assert.ok(alignment.contact > 0);
  assert.ok(Math.abs(alignment.actual-alignment.area-alignment.contact) < 1e-6,
    `stationary contact and area heat match the visible animated pixel: ${JSON.stringify(alignment)}`);
  let animatedPixels = await checkPixels();
  for (let attempt = 0; attempt < 12 && animatedPixels.samples.every((sample,i) =>
    JSON.stringify(sample.actual) === JSON.stringify(stoppedPixels.samples[i].actual)); attempt++) {
    const before = await state();
    await until(current => current.tick > before.tick + 3);
    animatedPixels = await checkPixels();
  }
  assert.notDeepEqual(animatedPixels.samples.map(sample => sample.actual), stoppedPixels.samples.map(sample => sample.actual),
    "native background pixels keep animating while scenery displacement is held");
  const stoppedScreenshot = await captureElement("#play-host", "scrolling-lava-stopped.png");
  await flap();
  await key("ArrowRight", true);
  const maintainFlight = async current => {
    if (current.position.y > 700 && current.player.velocityY > 0) await flap();
  };
  const panel10 = await until(current => current.position.x > 18432 && current.position.x < 19000,
    200000, maintainFlight);
  assert.equal(panel10.player.grounded, false);
  centered(panel10);
  assert.ok(panel10.cameraX > 2048, "the camera and rider traverse beyond the authored first panel");
  const panel10Pixels = await checkPixels();
  const panel10Screenshot = await captureElement("#play-host", "scrolling-lava-panel-10.png");
  await until(current => current.position.x > 20380, 30000, maintainFlight);
  const crossing = async direction => {
    let previous = await state(), pair;
    await until(current => {
      if (direction > 0 ? current.position.x < previous.position.x : current.position.x > previous.position.x) {
        pair = {before:previous,after:current}; return true;
      }
      if (current.tick > previous.tick) previous = current;
      return false;
    });
    const {before,after} = pair, ticks = after.tick-before.tick;
    centered(before); centered(after);
    assert.ok(ticks > 0 && ticks <= 3);
    const distance = ((after.position.x-before.position.x)*direction+20480)%20480;
    assert.ok(Math.abs(distance-ticks*4) < 1e-7, "the seam preserves horizontal speed and overshoot");
    let y = before.position.y, velocity = before.player.velocityY;
    for (let tick = 0; tick < ticks; tick++) { velocity = Math.min(12,velocity+0.35); y += velocity; }
    assert.ok(Math.abs(after.position.y-y) < 1e-7, "wrapping does not teleport height or reset vertical speed");
    assert.ok(Math.abs(after.player.velocityY-velocity) < 1e-7);
    assert.equal(after.player.grounded, false);
    const damage = await evaluate(`(async () => {
      const {integrateHeat,shapeHeat} = await import("/extensions/heat-field.js");
      const before = ${JSON.stringify(before)}, after = ${JSON.stringify(after)};
      const bounds = {x:0,y:0,width:20480,height:2048};
      let expected=0, y=before.position.y, velocity=before.player.velocityY;
      for(let tick=1;tick<=after.tick-before.tick;tick++) {
        velocity=Math.min(12,velocity+0.35);y+=velocity;
        const x=(before.position.x+${direction}*4*tick+20480)%20480;
        expected+=25*integrateHeat(window.scrollingReference,before.heat.seconds+(tick-1)/30,1/30,
          frame=>Math.max(...[-20480,0,20480].map(offset=>shapeHeat(frame,bounds,{x:x+offset,y,radius:8}))));
      }
      return {expected,actual:before.player.hp-after.player.hp};
    })()`);
    assert.ok(Math.abs(damage.expected-damage.actual) < 1e-6, "area heat matches the panorama on both sides of the seam");
    return {...pair,damage};
  };
  const rightWrap = await crossing(1);
  await until(current => current.position.x > 128 && current.position.x < 256, 20000, maintainFlight);
  await key("ArrowRight", false);
  await key("ArrowLeft", true);
  const leftWrap = await crossing(-1);
  await until(current => current.position.x < 20352 && current.position.x > 20224, 20000, maintainFlight);
  await key("ArrowLeft", false);
  const leftWrapPixels = await checkPixels();
  await key("ArrowRight", true);
  await crossing(1);
  await key("ArrowRight", false);
  const panel1Pixels = await checkPixels();
  const panel1Screenshot = await captureElement("#play-host", "scrolling-lava-panel-1-after-wrap.png");
  await click("#stop");
  assert.deepEqual(await draft(), authored, "Play never changes saved scenery or artwork");
  await select(start.id);
  await setValue("#object-x", "0");
  await setValue("#object-y", "1984");
  await click("#save");
  await waitFor('document.querySelector("#save").disabled && document.querySelector("#save-state").classList.contains("saved")');
  const hotAuthored = await draft();
  await play();
  await flap();
  await until(current => current.player.wingbeatCount === 1 && !current.player.grounded);
  await key("ArrowLeft", true);
  const hotLeftWrap = await crossing(-1);
  assert.ok(hotLeftWrap.damage.actual > 0, "flight through the visible lava samples nonzero heat into panel 10");
  await until(current => current.position.x < 20448 && current.position.x > 20352);
  await key("ArrowLeft", false);
  await key("ArrowRight", true);
  const hotRightWrap = await crossing(1);
  assert.ok(hotRightWrap.damage.actual > 0, "the same visible lava damages the rider crossing back into panel 1");
  await key("ArrowRight", false);
  const hotSeamPixels = await checkPixels();
  await click("#stop");
  assert.deepEqual(await draft(), hotAuthored);
  evidence.scrollingBackground = { assetId: lava.assetId, placementId: background.id, decoded,
    source: process.env.STUDIO_SCROLLING_GIF ? {path:process.env.STUDIO_SCROLLING_GIF,
      sha256:createHash("sha256").update(await readFile(process.env.STUDIO_SCROLLING_GIF)).digest("hex")} : "existing 1560x156 import",
    saveReopen: true, stopped, afterStop, alignment, stoppedPixels, animatedPixels, panel10,
    panel10Pixels, rightWrap, leftWrap, leftWrapPixels, panel1Pixels, hotLeftWrap, hotRightWrap, hotSeamPixels,
    stoppedScreenshot, panel10Screenshot, panel1Screenshot };
}
