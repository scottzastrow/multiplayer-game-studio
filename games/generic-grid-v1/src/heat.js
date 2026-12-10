import { importedBounds, isEditablePng, placementColliders } from "../../../studio/imported-collision.js";
import { isProjectMapId } from "../../../studio/project-identity.js";
import { heatFrame, integrateHeat, pointHeat, shapeHeat } from "../../../studio/extensions/heat-field.js";
import { createScrollingBackground } from "./scrolling-background.js";

export const HEAT_SETTINGS = ["heatBackground", "heatReceiver", "heatField", "health"];
// One full-intensity sample stretches across the field. Reuse the exact
// circle/box, contact, panorama wrapping and time rules of a color field.
// Rendering and background receivers still use the original artwork.
const uniformHeat = { frames: [{ width: 1, height: 1, pixels: new Uint8ClampedArray([255, 255, 0, 255]) }] };
const key = (mapId, objectId) => `${mapId}/${objectId}`;
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).sort().join(",") === [...keys].sort().join(",");
const damage = value => Number.isFinite(value) && value >= 0 && value <= 100000;

export function mountHeatHud(slot) {
  const output = document.createElement("output");
  output.dataset.testid = "heat-health";
  output.setAttribute("aria-label", "Player health and lives");
  Object.assign(output.style, { position: "absolute", top: "12px", left: "12px", zIndex: "2",
    padding: "6px 10px", color: "#ffffff", background: "#18222be6", pointerEvents: "none" });
  slot.append(output);
  return {
    update(player) {
      const lives = player.state.livesRemaining === "infinite" ? "\u221e" : player.state.livesRemaining;
      output.dataset.lives = String(lives);
      output.dataset.gameOver = String(player.state.gameOver);
      output.textContent = `Health: ${Math.ceil(player.state.hp)} / ${player.state.maxHp} HP | Lives: ${lives}` +
        (player.state.gameOver ? " | Game over - restart Play" : "");
    },
    dispose() { output.remove(); }
  };
}

// Custom areas follow the placement. Without an override the field follows
// the full artwork, including subsequent artwork and Tile Paint resizes.
export function heatAreaBounds(object, bounds) {
  const area = object.heatField?.area;
  return area ? { ...area, x: bounds.x + area.x, y: bounds.y + area.y } : bounds;
}

export function validateHeatSettings(object, asset, catalog, limit) {
  if (object.health !== undefined && (!exact(object.health, ["maxHp"]) ||
      !Number.isInteger(object.health.maxHp) || object.health.maxHp < 1 || object.health.maxHp > 1000000)) {
    throw new TypeError("Maximum health must be 1-1000000 whole HP.");
  }
  if (object.heatBackground !== undefined && (object.heatBackground !== true || !asset.imported)) {
    throw new TypeError("A heat background must be imported PNG/GIF artwork.");
  }
  if (object.heatField !== undefined) {
    const field = object.heatField;
    const custom = field && Object.hasOwn(field, "area");
    const hasMode = field && Object.hasOwn(field, "mode");
    if (hasMode && !["color", "uniform"].includes(field.mode)) {
      throw new TypeError("Choose Color Based or Uniform for the Heat Field.");
    }
    if ((!asset.imported && !asset.heatFieldTool) ||
        !exact(field, ["sourceAssetId", "peakDamagePerSecond", ...(custom ? ["area"] : []), ...(hasMode ? ["mode"] : [])]) ||
        !damage(field.peakDamagePerSecond) ||
        (field.sourceAssetId !== null && !catalog[field.sourceAssetId]?.imported) ||
        (!asset.heatFieldTool && field.sourceAssetId !== object.assetId)) {
      throw new TypeError("Check the Heat Field artwork and settings. Peak damage per second must be between 0 and 100000.");
    }
    if (custom) {
      const area = field.area;
      if (!asset.imported || object.scrollingBackground || !exact(area, ["x", "y", "width", "height"]) ||
          ![area.x, area.y, area.width, area.height].every(Number.isSafeInteger) ||
          ![area.width, area.height].every(n => n > 0 && n <= 2048)) {
        throw new TypeError("Heat area requires a PNG/GIF placement and whole dimensions from 1 to 2048 px.");
      }
      const rect = heatAreaBounds(object, importedBounds(object, asset));
      if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > limit.width || rect.y + rect.height > limit.height) {
        throw new TypeError("Keep the heat area inside the map. Resize the field or fit it to the artwork.");
      }
    }
  } else if (asset.heatFieldTool) throw new TypeError("A standalone Heat Field requires its settings.");
  if (object.heatReceiver !== undefined) {
    const receiver = object.heatReceiver;
    if (!isEditablePng(asset) ||
        !exact(receiver, ["background", "peakDamagePerSecond"]) || !damage(receiver.peakDamagePerSecond) ||
        (receiver.background !== null && (!exact(receiver.background, ["mapId", "objectId"]) ||
          !isProjectMapId(receiver.background.mapId) || !isProjectMapId(receiver.background.objectId)))) {
      throw new TypeError("Receive heat requires a solid PNG, a background reference and Peak damage per second between 0 and 100000.");
    }
  }
}

export function createGenericHeat(sections, catalog, artwork,
  scrolling = createScrollingBackground(sections, catalog, artwork)) {
  const entries = sections.flatMap(({ document, origin = { x: 0, y: 0 } }) =>
    document.objects.map(object => {
      const bounds = importedBounds(object, catalog[object.assetId]);
      return { object, id: key(document.id, object.id), mapId: document.id, origin,
        bounds: { ...bounds, x: bounds.x + origin.x, y: bounds.y + origin.y },
        colliders: placementColliders(object).map(box => ({ ...box, x: box.x + origin.x, y: box.y + origin.y })) };
    }));
  if (!entries.some(entry => HEAT_SETTINGS.some(field => entry.object[field] !== undefined))) return null;
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const animation = id => {
    const value = artwork?.heat?.[id];
    if (!value) throw new Error(`Heat artwork ${id ?? "(unassigned)"} is not prepared. Assign a PNG/GIF source or choose Uniform for a field without artwork.`);
    return value;
  };
  const fields = entries.filter(entry => entry.object.heatField).map(entry => ({
    ...entry, bounds: heatAreaBounds(entry.object, entry.bounds),
    animation: entry.object.heatField.mode === "uniform" ? uniformHeat
      : animation(entry.object.tilePaint ? entry.id : entry.object.heatField.sourceAssetId),
    peak: entry.object.heatField.peakDamagePerSecond
  }));
  const receivers = entries.filter(entry => entry.object.heatReceiver).map(entry => {
    if (!entry.colliders.length) throw new Error(`Receive heat requires a solid collider on ${entry.object.id}.`);
    const reference = entry.object.heatReceiver.background;
    const background = reference && byId.get(key(reference.mapId, reference.objectId));
    if (!background?.object.heatBackground) {
      throw new Error(`Choose an active heat background for ${entry.object.id} before Play.`);
    }
    return { ...entry, background, animation: animation(background.object.tilePaint ? background.id : background.object.assetId),
      peak: entry.object.heatReceiver.peakDamagePerSecond };
  });
  const targets = entries.filter(entry => entry.object.health && entry.object.type !== "spawn").map(entry => ({
    ...entry, hp: entry.object.health.maxHp, maxHp: entry.object.health.maxHp
  }));
  const tintCache = new Map();
  const backgroundHeat = (receiver, frame, point) => scrolling?.matches(receiver.background.object,
    { id: receiver.background.mapId }) ? scrolling.sample(frame, point)
    : scrolling ? scrolling.sample(frame, point, receiver.background.bounds) : pointHeat(frame, receiver.background.bounds, point);
  let seconds = 0;
  const targetDamage = (id, shapes, feet, grounded, start, dt) => {
    const sources = new Map();
    for (const field of fields) {
      if (field.id === id) continue;
      const amount = field.peak * integrateHeat(field.animation, start, dt,
        frame => Math.max(...shapes.map(shape => {
          // Solid surfaces stop the player exactly at the edge. Count contact
          // using the same tolerance as grounded heat, once per source.
          const sample = field.colliders.length && shape.radius !== undefined
            ? { ...shape, radius: shape.radius + 0.02 } : shape;
          return scrolling?.matches(field.object, { id: field.mapId })
            ? scrolling.sampleShape(frame, sample) : scrolling
              ? scrolling.sampleShape(frame, sample, field.bounds) : shapeHeat(frame, field.bounds, sample);
        })));
      sources.set(field.id, amount);
    }
    if (grounded) for (const receiver of receivers) {
      if (receiver.id === id) continue;
      const touching = feet.filter(foot => receiver.colliders.some(box => {
        const x = scrolling ? scrolling.nearestX(foot.x, box.x + box.width / 2) : foot.x;
        return x >= box.x && x < box.x + box.width && Math.abs(foot.y - box.y) < 0.02;
      }));
      if (!touching.length) continue;
      const amount = receiver.peak * integrateHeat(receiver.animation, start, dt,
        frame => Math.max(...touching.map(foot => backgroundHeat(receiver, frame, foot))));
      sources.set(receiver.id, Math.max(sources.get(receiver.id) ?? 0, amount));
    }
    return [...sources.values()].reduce((sum, value) => sum + value, 0);
  };
  return {
    isSafe(position, radius) {
      return targetDamage("respawn", [{ ...position, radius }],
        [{ x: position.x, y: position.y + radius }], true, seconds, 1 / 30) === 0;
    },
    playerHealth(start) {
      const maxHp = start.health?.maxHp ?? 100;
      return { hp: maxHp, maxHp };
    },
    step(dt, entities) {
      if (!Number.isFinite(dt) || dt < 0) throw new TypeError("Heat elapsed time must be finite and nonnegative.");
      for (const entity of entities.values()) {
        if (!Number.isFinite(entity.state?.hp) || entity.state.gameOver) continue;
        const shape = { ...entity.position, radius: entity.radius };
        const amount = targetDamage(entity.id, [shape],
          [{ x: shape.x, y: shape.y + shape.radius }], entity.state.grounded === true, seconds, dt);
        entities.update(entity.id, current => ({ ...current,
          state: { ...current.state, hp: Math.max(0, current.state.hp - amount) } }));
      }
      for (const target of targets) {
        const shapes = target.colliders.length ? target.colliders : [target.bounds];
        const feet = shapes.map(box => ({ x: box.x + box.width / 2, y: box.y + box.height }));
        target.hp = Math.max(0, target.hp - targetDamage(target.id, shapes, feet, true, seconds, dt));
      }
      seconds += dt;
    },
    snapshot() {
      return { seconds, objects: targets.map(({ id, hp, maxHp }) => ({ id, hp, maxHp })) };
    },
    drawObject(context, object, design, time) {
      const entry = byId.get(key(design.id, object.id));
      const receiver = receivers.find(candidate => candidate.id === entry.id);
      const sourceId = object.tilePaint ? entry.id : object.heatField?.sourceAssetId ?? object.assetId;
      const source = artwork?.heat?.[sourceId];
      if (!source) return false;
      const sourceIndex = heatFrame(source, time).index;
      const frame = source.frames[sourceIndex];
      let canvas = frame.canvas;
      if (receiver) {
        const backgroundIndex = heatFrame(receiver.animation, time).index;
        const cached = tintCache.get(entry.id);
        if (cached?.sourceIndex === sourceIndex && cached.backgroundIndex === backgroundIndex) canvas = cached.canvas;
        else {
          canvas = document.createElement("canvas");
          canvas.width = frame.width;
          canvas.height = frame.height;
          const tint = canvas.getContext("2d");
          if (!tint) throw new Error("Could not render heated platform tint.");
          const pixels = tint.createImageData(frame.width, frame.height);
          pixels.data.set(frame.pixels);
          const background = receiver.animation.frames[backgroundIndex];
          for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
            const offset = (y * frame.width + x) * 4;
            if (!pixels.data[offset + 3]) continue;
            const heat = backgroundHeat(receiver, background, {
              x: entry.bounds.x + (x + 0.5) * entry.bounds.width / frame.width,
              y: entry.bounds.y + (y + 0.5) * entry.bounds.height / frame.height
            });
            for (const [channel, color] of [255, 80 + 150 * heat, 0].entries()) {
              pixels.data[offset + channel] = Math.round(pixels.data[offset + channel] * (1 - 0.65 * heat) + color * 0.65 * heat);
            }
          }
          tint.putImageData(pixels, 0, 0);
          tintCache.set(entry.id, { sourceIndex, backgroundIndex, canvas });
        }
      }
      const bounds = importedBounds(object, catalog[object.assetId]);
      context.drawImage(canvas, bounds.x, bounds.y, bounds.width, bounds.height);
      return true;
    },
    drawHealth(context, snapshot) {
      context.save();
      context.font = "12px sans-serif";
      context.textAlign = "center";
      for (const target of snapshot.objects) {
        const entry = byId.get(target.id);
        context.fillStyle = "#101820";
        context.fillText(`${Math.ceil(target.hp)} / ${target.maxHp} HP`,
          entry.bounds.x + entry.bounds.width / 2, entry.bounds.y - 6);
      }
      context.restore();
    }
  };
}
