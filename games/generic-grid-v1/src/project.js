export { characterDefaults } from "../../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import { validateCharacters, validateAttack } from "../../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import { drawTilePaint, validateTilePaint } from "../../../studio/extensions/tile-paint.js";
import { isProjectMapId } from "../../../studio/project-identity.js";
import { HEAT_SETTINGS, validateHeatSettings } from "./heat.js";
export { heatAreaBounds } from "./heat.js";
import { panoramaBounds } from "../../../studio/world-coordinates.js";
import { validateScrollingBackground } from "./scrolling-background.js";
import { validatePlayerLives } from "./lives.js";
export { playerLivesSettings } from "./lives.js";
import { importedBounds, isEditablePng, placementColliders, validateAttachedColliders,
  validateStandaloneCollider, validatePlacementCollider, validatePlacementSize } from "../../../studio/imported-collision.js";
export { MAX_ATTACHED_COLLIDERS, placementColliders } from "../../../studio/imported-collision.js";
import {
  appendPlayableBoundaryCollisions,
  boundaryContainsCircle,
  validatePlayableBoundary
} from "../../../studio/playable-boundaries.js";

import { prepareAdjuncts } from "../../../engine/artifacts/adjunct-sdk-v1/index.mjs";

export const MODEL = "generic-grid-v1";
export const MAP_CELL_SIZE = 32;
export const DEFAULT_DIMENSIONS = Object.freeze({ width: 2048, height: 2048 });
export const MAX_MAP_DIMENSION = 2048;
export const MAX_DESIGN_OBJECTS = 4000;
export const DEFAULT_CAMERA_ZOOM = 1;
export const MIN_CAMERA_ZOOM = 0.5;
export const MAX_CAMERA_ZOOM = 2;
export const DESIGN_LAYERS = Object.freeze([
  { id: "terrain", name: "Terrain", order: 0 },
  { id: "walls", name: "Blocks", order: 1 },
  { id: "props", name: "Markers", order: 2 },
  { id: "spawns", name: "Player spawns", order: 3 },
  { id: "collision", name: "Collision boxes", order: 4 }
]);
export const OBJECT_TYPES = Object.freeze({
  "terrain-tile": { label: "Terrain tile", layer: "terrain" },
  wall: { label: "Block", layer: "walls" },
  prop: { label: "Marker", layer: "props" },
  spawn: { label: "Player spawn", layer: "spawns" },
  collision: { label: "Collision box", layer: "collision" }
});
function primitive(label, type, color, { blocking = false, required = false } = {}) {
  return Object.freeze({
    label, type, color, size: { width: 32, height: 32 }, pivot: { x: 0, y: 0 },
    snap: { forced: !["prop", "collision"].includes(type), x: 0, y: 0 },
    collision: blocking ? "required" : "none",
    collisionBox: blocking ? { x: 0, y: 0, width: 32, height: 32 } : null,
    required, unique: required, artwork: null, play: "implemented",
    paint: type === "terrain-tile" ? "terrain" : ["wall", "prop"].includes(type) ? "static" : null,
    details: "Built-in generic shape; no imported artwork.",
    playNote: type === "collision" ? "Invisible blocker in Play." : "Visible in the movement preview."
  });
}
export const ASSET_CATALOG = Object.freeze({
  "generic-tile": primitive("Plain tile", "terrain-tile", "#c5d0d8"),
  "generic-block": primitive("Solid block", "wall", "#52616b", { blocking: true }),
  "generic-marker": primitive("Marker", "prop", "#cf9c42"),
  "generic-player": primitive("Player start", "spawn", "#087f5b", { required: true }),
  "generic-player-2": primitive("Second player start", "spawn", "#287eb4", { required: true }),
  "generic-collision": primitive("Collision box", "collision", "#db7182", { blocking: true }),
  "generic-heat-field": Object.freeze({
    ...primitive("Heat Field", "prop", "#ff7800"), size: { width: 128, height: 128 },
    heatFieldTool: true, paint: null,
    details: "Drop onto a PNG, GIF or platform to attach heat. Drop in empty space to choose a separate source.",
    playNote: "Opt-in pixel heat; does not block movement. Local Studio Play only."
  })
});

function exact(value, keys, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) {
    throw new TypeError(`${label} must contain exactly ${keys.join(", ")}.`);
  }
}
export function validateCreation(input) {
  const hasView = Object.hasOwn(input ?? {}, "movementMode");
  exact(input, ["name", "author", "width", "height", "model", ...(hasView ? ["movementMode"] : [])], "New game");
  if (hasView && !["top-down","side-view"].includes(input.movementMode)) throw new TypeError("Choose 2D Top-Down or 2D Side View.");
  if (input.model !== MODEL) throw new TypeError("Select the supported Generic Grid v1 model.");
  for (const [key, max] of [["name", 64], ["author", 128]]) {
    if (typeof input[key] !== "string" || !input[key].trim() || input[key].trim().length > max ||
        /[\u0000-\u001f\u007f]/.test(input[key])) {
      throw new TypeError(`${key === "name" ? "Game name" : "Author/credits"} must be nonblank and at most ${max} characters, without control characters.`);
    }
  }
  if (input.width !== DEFAULT_DIMENSIONS.width || input.height !== DEFAULT_DIMENSIONS.height) {
    throw new TypeError(`New games use a fixed map size of ${DEFAULT_DIMENSIONS.width} × ${DEFAULT_DIMENSIONS.height} pixels.`);
  }
  return { ...input, name: input.name.trim(), author: input.author.trim() };
}
export function validateDimensions({ width, height }) {
  for (const [key, value] of Object.entries({ width, height })) {
    if (!Number.isInteger(value) || value < MAP_CELL_SIZE * 2 ||
        value > MAX_MAP_DIMENSION || value % MAP_CELL_SIZE !== 0) {
      throw new TypeError(`Map ${key} must be a multiple of ${MAP_CELL_SIZE} between ${MAP_CELL_SIZE * 2} and ${MAX_MAP_DIMENSION} pixels.`);
    }
  }
}
export function createDesignObject(id, assetId, transform, order, assetCatalog = ASSET_CATALOG, options = {}) {
  const asset = assetCatalog[assetId];
  if (!asset) throw new TypeError(`Unknown generic asset ${assetId}.`);
  const collision = isEditablePng(asset)
    ? options.collision === undefined ? asset.defaultCollision : options.collision ? asset.collisionBox : null
    : asset.collisionBox;
  return { id, type: asset.type, assetId, layer: OBJECT_TYPES[asset.type].layer, order,
    transform: { ...transform }, collision: collision ? { ...collision } : null,
    ...(asset.heatFieldTool ? { heatField: { sourceAssetId: null, peakDamagePerSecond: 25 } } : {}) };
}
export function createDocument(id, name, bounds = DEFAULT_DIMENSIONS) {
  validateDimensions(bounds);
  const x = Math.floor(bounds.width / 64) * 32;
  const y = Math.floor(bounds.height / 64) * 32;
  return validateFloorDocument({
    formatVersion: 1, id, name, cellSize: 32, bounds: { ...bounds }, cameraZoom: DEFAULT_CAMERA_ZOOM,
    layers: DESIGN_LAYERS.map(layer => ({ ...layer })),
    objects: [
      createDesignObject("player-start", "generic-player", { x, y }, 0),
      createDesignObject("player-start-2", "generic-player-2", { x: x - 32, y }, 1)
    ]
  });
}
export function createEmptyLevelDocument(id, name, bounds = DEFAULT_DIMENSIONS) {
  validateDimensions(bounds);
  return validateFloorDocument({
    formatVersion: 1, id, name, cellSize: MAP_CELL_SIZE, bounds: { ...bounds },
    cameraZoom: DEFAULT_CAMERA_ZOOM,
    layers: DESIGN_LAYERS.map(layer => ({ ...layer })),
    objects: []
  });
}
export function validateFloorDocument(document, assetCatalog = ASSET_CATALOG) {
  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new TypeError("Generic document must be an object.");
  }
  const keys = ["formatVersion", "id", "name", "cellSize", "bounds", "cameraZoom", "layers", "objects",
    "playableBoundary", "playerSprites", "player2Sprites", "movementMode", "jumpsPerAirtime", "bumpOnJump", "forwardSpeed",
    "playerLives", "player2Lives", "characters", "adjuncts", "playerAttack", "player2Attack"];
  const unknown = Object.keys(document).filter(key => !keys.includes(key));
  if (unknown.length || keys.some(key => !["cameraZoom", "playableBoundary", "playerSprites", "player2Sprites",
    "movementMode", "jumpsPerAirtime", "bumpOnJump", "forwardSpeed", "playerLives", "player2Lives", "characters", "adjuncts", "playerAttack", "player2Attack"].includes(key) && !Object.hasOwn(document, key))) {
    throw new TypeError("Generic document has missing or unknown fields.");
  }
  if (document.adjuncts !== undefined) prepareAdjuncts(document.adjuncts,"generic-grid");
  if (document.characters !== undefined) {
    validateCharacters(document.characters, id=>Object.hasOwn(assetCatalog,id) && assetCatalog[id]?.imported);
  }
  for (const field of ["playerLives", "player2Lives"]) {
    if (document[field] !== undefined) validatePlayerLives(document[field]);
  }
  for (const field of ["playerAttack", "player2Attack"]) {
    if (document[field] !== undefined) validateAttack(document[field], (id,role) => {
      const asset = assetCatalog[id];
      return asset?.imported && (asset.importedInfo.format === "gif"
        ? role === "effect" || asset.importedInfo.category === "character"
        : (asset.importedInfo.format ?? "png") === "png");
    });
  }
  for (const field of ["playerSprites", "player2Sprites"]) {
    if (document[field] === undefined || (field === "player2Sprites" && document[field] === null)) continue;
    const sprites = document[field];
    exact(sprites, ["idle", "walk", ...["flap", "airIdle"].filter(slot => Object.hasOwn(sprites ?? {}, slot))], "Player sprites");
    for (const [slot, format] of [["idle", "png"], ["walk", "gif"], ["flap", "gif"], ["airIdle", "png"]]) {
      if (["flap", "airIdle"].includes(slot) && !Object.hasOwn(sprites, slot)) continue;
      const id = document[field][slot];
      if (id !== null && (typeof id !== "string" || !assetCatalog[id]?.imported ||
          (format === "gif" && assetCatalog[id].importedInfo.category !== "character") ||
          (assetCatalog[id].importedInfo.format ?? "png") !== format)) {
        throw new TypeError(format === "png" ? `${slot === "idle" ? "Idle" : "Air Idle"} requires an imported PNG.`
          : `${slot === "walk" ? "Walk" : "Jump / Flap"} requires an imported character GIF.`);
      }
    }
  }
  if (document.movementMode !== undefined && !["top-down", "side-view"].includes(document.movementMode)) {
    throw new TypeError("Movement mode must be top-down or side-view.");
  }
  if (document.forwardSpeed !== undefined &&
      (!Number.isInteger(document.forwardSpeed) || document.forwardSpeed < 25 || document.forwardSpeed > 200)) {
    throw new TypeError("Forward Speed must be a whole percentage from 25 to 200.");
  }
  if (document.bumpOnJump !== undefined &&
      (!Number.isInteger(document.bumpOnJump) || document.bumpOnJump < 20 || document.bumpOnJump > 100)) {
    throw new TypeError("Bump on Jump must be an integer percentage from 20 to 100.");
  }
  if (document.jumpsPerAirtime !== undefined && document.jumpsPerAirtime !== "unlimited" &&
      (!Number.isInteger(document.jumpsPerAirtime) || document.jumpsPerAirtime < 1 || document.jumpsPerAirtime > 100)) {
    throw new TypeError("Jumps per airtime must be an integer from 1 to 100, or unlimited.");
  }
  const playableBoundary = Object.hasOwn(document, "playableBoundary")
    ? validatePlayableBoundary(document.playableBoundary) : undefined;
  const cameraZoom = document.cameraZoom ?? DEFAULT_CAMERA_ZOOM;
  if (!Number.isFinite(cameraZoom) || cameraZoom < MIN_CAMERA_ZOOM ||
      cameraZoom > MAX_CAMERA_ZOOM || Math.round(cameraZoom * 10) !== cameraZoom * 10) {
    throw new TypeError(`Gameplay camera zoom must be between ${MIN_CAMERA_ZOOM} and ${MAX_CAMERA_ZOOM} in 0.1 increments.`);
  }
  if (document.formatVersion !== 1 || document.cellSize !== 32 || !isProjectMapId(document.id) ||
      typeof document.name !== "string" || !document.name.trim() || document.name.length > 64) {
    throw new TypeError("Invalid Generic Grid v1 document identity or version.");
  }
  exact(document.bounds, ["width", "height"], "Bounds");
  validateDimensions(document.bounds);
  if (JSON.stringify(document.layers) !== JSON.stringify(DESIGN_LAYERS)) throw new TypeError("Invalid generic layers.");
  if (!Array.isArray(document.objects) || document.objects.length > MAX_DESIGN_OBJECTS) {
    throw new TypeError(`At most ${MAX_DESIGN_OBJECTS} objects are allowed.`);
  }
  const span = panoramaBounds(document, assetCatalog);
  if (span && document.objects.filter(object => object?.scrollingBackground === true).length > 1) {
    throw new TypeError("Only one scrolling background is allowed.");
  }
  const ids = new Set();
  const unique = new Set();
  const terrain = new Set();
  for (const object of document.objects) {
    exact(object, ["id", "type", "assetId", "layer", "order", "transform", "collision",
      ...(Object.hasOwn(object, "tilePaint") ? ["tilePaint"] : []),
      ...(Object.hasOwn(object, "size") ? ["size"] : []),
      ...(Object.hasOwn(object, "attachedColliders") ? ["attachedColliders"] : []),
      ...(Object.hasOwn(object, "scrollingBackground") ? ["scrollingBackground"] : []),
      ...HEAT_SETTINGS.filter(field => Object.hasOwn(object, field))], "Object");
    const asset = assetCatalog[object.assetId];
    if (!asset || object.type !== asset.type || object.layer !== OBJECT_TYPES[asset.type].layer ||
        !isProjectMapId(object.id) || ids.has(object.id) || !Number.isSafeInteger(object.order) || object.order < 0) {
      throw new TypeError("Invalid or duplicate generic object identity, asset, layer or order.");
    }
    ids.add(object.id);
    if (asset.heatFieldTool && object.size !== undefined) {
      exact(object.size, ["width", "height"], "Heat Field size");
      if (![object.size.width, object.size.height].every(value => Number.isInteger(value) && value >= 1 && value <= 2048)) {
        throw new TypeError("Heat Field width and height must be 1-2048 whole pixels.");
      }
    } else validatePlacementSize(object.size, asset);
    validateTilePaint(object, assetCatalog);
    validateScrollingBackground(object, asset);
    exact(object.transform, ["x", "y"], "Transform");
    const { x, y } = object.transform;
    const limit = object.scrollingBackground || !span ? document.bounds : span;
    validateHeatSettings(object, asset, assetCatalog, limit);
    if (object.type === "collision") validateStandaloneCollider(object, limit);
    validateAttachedColliders(object, asset);
    const bounds = objectBounds(object, assetCatalog);
    if (![x, y].every(Number.isInteger) || bounds.x < 0 || bounds.y < 0 ||
        bounds.x + bounds.width > limit.width || bounds.y + bounds.height > limit.height ||
        (asset.snap.forced && (x % 32 || y % 32))) throw new TypeError(`Invalid transform for ${object.id}.`);
    if (isEditablePng(asset)) {
      validatePlacementCollider(object, asset);
    } else if (object.type !== "collision") {
      if (JSON.stringify(object.collision) !== JSON.stringify(asset.collisionBox)) {
        throw new TypeError(`Invalid generic collision for ${object.id}.`);
      }
    }
    if (asset.unique) {
      if (unique.has(object.assetId)) throw new TypeError(`Only one ${asset.label} is allowed.`);
      unique.add(object.assetId);
    }
    if (object.type === "terrain-tile") {
      const cell = `${x},${y}`;
      if (terrain.has(cell)) throw new TypeError("Duplicate terrain cell.");
      terrain.add(cell);
    }
  }
  for (const [id, asset] of Object.entries(ASSET_CATALOG)) {
    if (asset.required && asset.type !== "spawn" && !unique.has(id)) throw new TypeError(`${asset.label} is required.`);
  }
  return { ...document, cameraZoom, ...(playableBoundary ? { playableBoundary } : {}) };
}
export function adjunctResources(design, catalog) {
  const zones = [], images = new Set();
  for (const o of design.objects) {
    if (o.type === "spawn") continue;
    const asset = catalog[o.assetId];
    const rect = o.type === "collision" ? collisionRect(o) : objectBounds(o,catalog);
    if (rect) zones.push({levelId:design.id,zoneId:o.id,...rect});
    if (!o.tilePaint && !asset.imported) images.add(`generic-${o.assetId}`);
    if (!o.tilePaint && asset.importedInfo?.sha256 && asset.importedInfo.format !== "gif") images.add(`imported-${asset.importedInfo.sha256.slice(0,24)}`);
  }
  return {zones,images:[...images]};
}

export const objectBounds = (object, assetCatalog = ASSET_CATALOG) => {
  const asset = assetCatalog[object.assetId];
  return importedBounds(object, asset);
};
export const collisionRect = object => object.collision
  ? { x: object.transform.x + object.collision.x, y: object.transform.y + object.collision.y,
    width: object.collision.width, height: object.collision.height }
  : null;
export const transformAtPoint = (assetId, point, assetCatalog = ASSET_CATALOG) => {
  const asset = assetCatalog[assetId];
  return { x: Math.round(point.x - asset.size.width / 2 + asset.pivot.x),
    y: Math.round(point.y - asset.size.height / 2 + asset.pivot.y) };
};
export const snapTransform = (assetId, point, assetCatalog = ASSET_CATALOG) => {
  const snap = assetCatalog[assetId].snap;
  return { x: Math.round((point.x - snap.x) / 32) * 32 + snap.x,
    y: Math.round((point.y - snap.y) / 32) * 32 + snap.y };
};
export const clampTransform = (assetId, point, bounds, assetCatalog = ASSET_CATALOG) => {
  const asset = assetCatalog[assetId];
  return {
    x: Math.max(asset.pivot.x, Math.min(bounds.width - asset.size.width + asset.pivot.x, point.x)),
    y: Math.max(asset.pivot.y, Math.min(bounds.height - asset.size.height + asset.pivot.y, point.y))
  };
};
function ordered(document) {
  return [...document.objects].sort((a, b) =>
    Number(Boolean(b.scrollingBackground)) - Number(Boolean(a.scrollingBackground)) ||
    Number(Boolean(b.heatBackground)) - Number(Boolean(a.heatBackground)) ||
    DESIGN_LAYERS.find(layer => layer.id === a.layer).order - DESIGN_LAYERS.find(layer => layer.id === b.layer).order ||
    a.order - b.order);
}
export function hitTest(document, point, selectable, assetCatalog = ASSET_CATALOG) {
  return ordered(document).reverse().find(object => {
    if (object.scrollingBackground || !selectable(object)) return false;
    const bounds = objectBounds(object, assetCatalog);
    return point.x >= bounds.x && point.x < bounds.x + bounds.width &&
      point.y >= bounds.y && point.y < bounds.y + bounds.height;
  }) ?? null;
}
// For an existing unassigned field, prefer the topmost imported placement
// under its center. Otherwise use the largest overlap, breaking ties by z-order.
export function underlyingArtwork(document, field, assetCatalog, selectable = () => true) {
  if (!assetCatalog[field.assetId]?.heatFieldTool || field.heatField?.sourceAssetId ||
      field.heatField?.mode === "uniform") return null;
  const box = objectBounds(field, assetCatalog);
  let best = null, bestArea = 0;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  for (const candidate of ordered(document).reverse()) {
    if (!assetCatalog[candidate.assetId]?.imported || candidate.scrollingBackground || !selectable(candidate)) continue;
    const r = objectBounds(candidate, assetCatalog);
    if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return candidate;
    const area = Math.max(0, Math.min(box.x + box.width, r.x + r.width) - Math.max(box.x, r.x)) *
      Math.max(0, Math.min(box.y + box.height, r.y + r.height) - Math.max(box.y, r.y));
    if (area > bestArea) { bestArea = area; best = candidate; }
  }
  return best;
}

export function attachHeat(document, target, field = null) {
  const heatField = target.heatField ?? {
    sourceAssetId: target.assetId, peakDamagePerSecond: field?.heatField.peakDamagePerSecond ?? 25
  };
  return { ...document, objects: document.objects.filter(o => o !== field)
    .map(o => o === target ? { ...o, heatField } : o) };
}

// Repair older source-free overlays in the Play snapshot only. Never change
// the saved draft or stack a second effect on an already heated placement.
export function resolveHeatOverlays(document, catalog) {
  let result = document;
  for (const field of document.objects) {
    if (!catalog[field.assetId]?.heatFieldTool || field.heatField?.sourceAssetId ||
        field.heatField?.mode === "uniform") continue;
    const target = underlyingArtwork(result, field, catalog);
    if (!target) throw new Error(`Heat Field ${field.id} has no source. Move it over a PNG/GIF, choose Source artwork, or set Heat mode to Uniform.`);
    if (field.health) {
      result = { ...result, objects: result.objects.map(o => o === field ?
        { ...field, heatField: { ...field.heatField, sourceAssetId: target.assetId } } : o) };
    } else result = attachHeat(result, target, field);
  }
  return result;
}

export const isUnresolvedCollision = () => false;
export const floorDocumentGrid = () => null;
export function playStartProblems(document, assetCatalog = ASSET_CATALOG) {
  const blocks = document.objects.flatMap(object =>
    placementColliders(object).map(rect => ({ object, rect })));
  const spawns = document.objects.filter(object => object.type === "spawn");
  const problems = spawns.filter(spawn => blocks.some(({ rect }) => {
    const dx = Math.max(rect.x - (spawn.transform.x + 16), 0, spawn.transform.x + 16 - rect.x - rect.width);
    const dy = Math.max(rect.y - (spawn.transform.y + 16), 0, spawn.transform.y + 16 - rect.y - rect.height);
    return dx * dx + dy * dy < 64;
  })).map(spawn => `${assetCatalog[spawn.assetId].label} is blocked; move the spawn or blocker.`);
  const span = panoramaBounds(document, assetCatalog);
  for (const spawn of spawns) {
    if (!span && !boundaryContainsCircle(document.playableBoundary, document,
      { x: spawn.transform.x + 16, y: spawn.transform.y + 16 }, 8)) {
      problems.push(`${assetCatalog[spawn.assetId].label} lies outside the playable boundary. Move the start inside or edit/reset the boundary.`);
    }
  }
  for (const [assetId, asset] of Object.entries(assetCatalog)) {
    if (asset.required && asset.type === "spawn" &&
        !document.objects.some(object => object.assetId === assetId)) {
      problems.push(`${asset.label} is missing; add it from the palette or undo clearing spawns before Play.`);
    }
  }
  if (spawns.length >= 2 && spawns[0].transform.x === spawns[1].transform.x &&
      spawns[0].transform.y === spawns[1].transform.y) {
    problems.push("Player starts must occupy distinct cells; move one start.");
  }
  return problems;
}
export function createFloorMap(document, assetCatalog = ASSET_CATALOG) {
  return appendPlayableBoundaryCollisions(createFloorSection(document, assetCatalog), document);
}
export function createFloorSection(document, assetCatalog = ASSET_CATALOG) {
  validateFloorDocument(document, assetCatalog);
  // In a periodic level the SDK only hosts the simulation. The panorama
  // mover uses all authored solids and restores both real starts by ID.
  const periodic = Boolean(panoramaBounds(document, assetCatalog));
  const blocks = periodic ? [] : document.objects.filter(object => object.collision && object.type !== "collision" &&
    !isEditablePng(assetCatalog[object.assetId]));
  const map = {
    formatVersion: 1, id: document.id, name: document.name, bounds: { ...document.bounds }, cellSize: 32,
    objects: blocks.map(object => {
      const rect = collisionRect(object);
      return { id: object.id, typeId: "generic-block",
        position: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } };
    }),
    collisions: blocks.map(object => ({ id: object.id, objectId: object.id,
      shape: { type: "rect", width: object.collision.width, height: object.collision.height } })),
    spawns: document.objects.filter(object => object.type === "spawn").map((object, index) => ({
      id: object.id, kind: "player", position: periodic ? { x: 16 + index * 32, y: 16 }
        : { x: object.transform.x + 16, y: object.transform.y + 16 }, radius: 8
    }))
  };
  return map;
}
export function drawAsset(context, artwork, assetId, transform, { alpha = 1, assetCatalog = ASSET_CATALOG, size, collision, heatField, tilePaint } = {}) {
  const asset = assetCatalog[assetId];
  const bounds = objectBounds({ assetId, transform, size, collision, tilePaint }, assetCatalog);
  context.save();
  context.globalAlpha = alpha;
  if (tilePaint) drawTilePaint(context, artwork.imported, tilePaint, bounds);
  else if (asset.imported || (asset.heatFieldTool && heatField?.sourceAssetId)) {
    const image = artwork.imported[asset.heatFieldTool ? heatField.sourceAssetId : assetId];
    context.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight,
      bounds.x, bounds.y, bounds.width, bounds.height);
  } else if (asset.heatFieldTool) {
    context.fillStyle = "#ff780033";
    context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
    context.strokeStyle = asset.color;
    context.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
    context.fillStyle = "#8b3900";
    context.font = "12px sans-serif";
    context.fillText(heatField?.mode === "uniform" ? "Uniform heat" : "Heat Field", bounds.x + 4, bounds.y + 16);
  } else {
    context.fillStyle = asset.color;
    if (asset.type === "spawn" || asset.type === "prop") {
      context.beginPath();
      context.arc(transform.x + 16, transform.y + 16, asset.type === "spawn" ? 8 : 12, 0, Math.PI * 2);
      context.fill();
    } else context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  }
  context.restore();
  return bounds;
}
export function drawDesign(context, artwork, document, {
  mode = "editor", visible = {}, assetCatalog = ASSET_CATALOG, heatScene = null, heatSeconds = 0,
  scrollingBackground = null
} = {}) {
  const draw = () => {
    if (scrollingBackground) {
      context.save();
      context.beginPath();
      context.rect(0, 0, scrollingBackground.period, document.bounds.height);
      context.clip();
    }
    context.fillStyle = "#eef4f7";
    context.fillRect(0, 0, scrollingBackground?.bounds.width ?? document.bounds.width, document.bounds.height);
    for (const object of ordered(document)) {
      if (visible[object.layer] === false || (mode === "play" && ["spawn", "collision"].includes(object.type))) continue;
      // The orange box for a field with no artwork is an editor guide only.
      if (mode === "play" && object.heatField?.mode === "uniform" && !object.heatField.sourceAssetId) continue;
      if (scrollingBackground?.matches(object, document)) {
        scrollingBackground.draw(context);
        continue;
      }
      if (heatScene?.drawObject(context, object, document, heatSeconds)) continue;
      drawAsset(context, artwork, object.assetId, object.transform, {
        alpha: object.type === "collision" ? 0.5 : 1, assetCatalog, size: object.size,
        collision: object.collision, heatField: object.heatField, tilePaint: object.tilePaint
      });
    }
    if (document.characters && mode!=="play" && visible.spawns!==false) {
      const c=document.characters;
      context.save();
      context.textAlign="center"; context.font="bold 14px sans-serif"; context.lineWidth=3;
      for (const [list,color] of [[c.players.slice(2),"#176fbf"],[c.npcs,"#168373"],[c.enemies,"#bd2940"]]) {
        for (const p of list) {
          context.fillStyle=color;context.strokeStyle="#fff";
          context.fillRect(p.x-9,p.y-9,18,18);context.strokeRect(p.x-9,p.y-9,18,18);
          context.strokeText(p.name,p.x,p.y-16);context.fillText(p.name,p.x,p.y-16);
        }
      }
      context.restore();
    }
    if (scrollingBackground) context.restore();
  };
  if (mode === "play" && scrollingBackground) scrollingBackground.drawCopies(context, draw);
  else draw();
}
