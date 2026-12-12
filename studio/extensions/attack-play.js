import { createCombat } from "../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import {
  attackControls,
  drawEffects,
  drawSprite,
} from "../../engine/artifacts/adjunct-sdk-v1/attack-browser.mjs";
import { attackFrames } from "./attack-frames.js";
export const attackFor = (doc, index) =>
  index === 1 ? (doc?.player2Attack ?? doc?.playerAttack) : doc?.playerAttack;
const atlasCache = new WeakMap();
async function decode(image) {
  const response = await fetch(image.src);
  if (!response.ok) throw new Error("Cannot read the assigned Attack GIF.");
  const { data, width, height, sheet } = attackFrames(new Uint8Array(await response.arrayBuffer()));
  const atlas = document.createElement("canvas");
  atlas.width = width;
  atlas.height = height;
  atlas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
  return { atlas, sheet };
}
export async function prepareAttackArtwork(attack, artwork, assets) {
  if (!attack?.enabled) return artwork;
  const attackSheets = {},
    attackImages = {};
  for (const id of new Set([attack.animation.assetId, attack.effect.assetId])) {
    if (!id) continue;
    const image = artwork?.imported?.[id];
    if (!image) throw new Error("Missing Attack artwork. Check Player Settings → Attack.");
    if (assets.find((a) => a.assetId === id)?.format === "gif") {
      if (!atlasCache.has(image)) atlasCache.set(image, decode(image));
      const { atlas, sheet } = await atlasCache.get(image);
      attackImages[id] = atlas;
      attackSheets[id] = sheet;
    } else attackImages[id] = image;
  }
  return { ...artwork, attackImages, attackSheets };
}
export function attackPreview(doc, index, context, scrolling, rects) {
  const attack = attackFor(doc, index);
  if (!attack?.enabled) return null;
  const combat = createCombat();
  let control = {},
    now = 0,
    view = { effects: [], poses: [] },
    events = [];
  function body(player) {
    return {
      id: "player",
      ...player.position,
      radius: player.radius ?? 8,
      hp: player.state.gameOver ? 0 : 1,
    };
  }
  function blocked(x, y, r) {
    if (scrolling) return !scrolling.isWalkable({ x, y }, r);
    return (
      !context.geometry.isWalkable(x, y, r) ||
      rects.some(
        (b) =>
          Math.hypot(Math.max(b.x - x, 0, x - b.x - b.width), Math.max(b.y - y, 0, y - b.y - b.height)) < r,
      )
    );
  }
  return {
    input(value) {
      if (!control.attackPressed || value.attackPressed) control = value;
      else control = { ...control, attackHeld: value.attackHeld };
    },
    begin(tick, dt, player, input) {
      now = tick * dt * 1000;
      const pointer = control.aimDX || control.aimDY;
      const locked = combat.begin(now, [
        {
          ...body(player),
          attack,
          pressed: control.attackPressed,
          held: control.attackHeld,
          dx: pointer ? control.aimDX : input.x,
          dy: pointer ? control.aimDY : doc.movementMode === "side-view" ? 0 : input.y,
        },
      ]);
      control = { ...control, attackPressed: false };
      return locked.has("player");
    },
    finish(player) {
      ({ view, events } = combat.finish(now, [body(player)], blocked));
    },
    reset() {
      combat.reset("player");
      control = {};
      view = { effects: [], poses: [] };
      events = [];
    },
    get view() {
      return view;
    },
    get events() {
      return events;
    },
  };
}
export function attackPlayer(canvas, signal, doc, index, artwork) {
  if (!attackFor(doc, index)?.enabled) return null;
  const read = attackControls(canvas, signal);
  let x = 0,
    y = 0;
  return {
    intent() {
      return read(x, y);
    },
    draw(ctx, renderer, player, camera, zoom, snapshot) {
      x = (player.position.x - camera.x) * zoom;
      y = (player.position.y - camera.y) * zoom;
      const view = snapshot.attack,
        pose = view?.poses[0];
      if (pose?.assetId) {
        renderer.dispose();
        drawSprite(
          ctx,
          artwork.attackImages[pose.assetId],
          artwork.attackSheets[pose.assetId],
          pose.ageMs,
          player.position.x,
          player.position.y,
          pose.mirror,
        );
      } else renderer.draw(ctx, player, camera, zoom, snapshot.tick);
      drawEffects(
        ctx,
        view?.effects ?? [],
        (id) => artwork?.attackImages?.[id] ?? artwork?.imported?.[id],
        artwork?.attackSheets,
      );
      canvas.dataset.activeEffects = String(view?.effects.length ?? 0);
    },
  };
}
