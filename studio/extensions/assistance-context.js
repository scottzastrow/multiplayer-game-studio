// The browser and the API use the same closed vocabulary. Never accept arbitrary
// strings (names, filenames, asset IDs, messages or document content) as context.
import { placementColliders, isEditablePng } from "../imported-collision.js";

const attacks = ["off", "stationary", "expanding", "traveling"];
const enums = {
  editor: ["generic-grid-v1", "astraeum-floor-v2", "skyriders"],
  tool: ["paint", "tile-paint", "select", "fill", "boundary"],
  selection: ["terrain-tile", "wall", "prop", "item", "spawn", "collision", "ledges", "players", "multiple", "none"],
  layer: ["terrain", "walls", "props", "items", "spawns", "collision", "ledges", "players"],
  artwork: ["png", "gif", "tiled", "built-in", "heat-field"],
  movement: ["top-down", "side-view"],
  player1Attack: attacks,
  player2Attack: ["inherit", ...attacks],
  heatMode: ["uniform", "color"],
  capacity: ["near", "over"]
};
const flags = [
  "terrainLocked", "layerLocked", "layerHidden", "unresolvedCollision", "solid",
  "heatAttached", "customHeatArea", "missingHeatSource", "receivesBackgroundHeat",
  "saveFailed", "playFailed", "unsaved", "savedCopy", "hasHeatOrHealth", "hasScrolling",
  "hasPlacedGif", "hasPlayerArt", "hasCustomLives", "hasMovementTuning", "offGridCollider"
];
const ranges = { colliderCount: 17, peakDps: 100000, activeSections: 16, activeLevels: 10000, localPlayers: 2, adjunctCount: 8 };

export function safeContext(input) {
  const result = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return result;
  for (const [name, allowed] of Object.entries(enums)) {
    if (allowed.includes(input[name])) result[name] = input[name];
  }
  for (const name of flags) if (typeof input[name] === "boolean") result[name] = input[name];
  for (const [name, max] of Object.entries(ranges)) {
    const n = input[name];
    if (Number.isFinite(n) && n >= 0 && n <= max && (name === "peakDps" || Number.isInteger(n))) {
      result[name] = n;
    }
  }
  return result;
}

// Read the draft at send time. Counts and warnings are hints, never an export verdict.
export function editorContext(state, root, catalog, unresolved) {
  const objects = state.document.objects;
  const single = state.selectedIds.size === 1;
  const object = single && objects.find(item => item.id === state.selectedId);
  const result = {
    editor: state.model, tool: state.tool, terrainLocked: state.layers.terrain?.locked,
    selection: object?.type || (state.selectedIds.size ? "multiple" : "none"),
    unresolvedCollision: objects.some(unresolved),
    saveFailed: Boolean(state.saveError), activeSections: state.sections.length,
    activeLevels: state.levels.length ? state.levels.filter(level => !level.deletedAt).length : undefined
  };
  if (object) {
    const asset = catalog[object.assetId];
    const layer = state.layers[object.layer];
    const boxes = placementColliders(object);
    const field = object.heatField;
    Object.assign(result, {
      layer: object.layer, layerLocked: layer?.locked, layerHidden: layer?.visible === false,
      artwork: object.tilePaint ? "tiled" : asset?.heatFieldTool ? "heat-field" :
        isEditablePng(asset) ? "png" : asset?.importedInfo?.format === "gif" ? "gif" : "built-in",
      solid: boxes.length > 0, colliderCount: boxes.length,
      offGridCollider: boxes.some(box => box.width % 32 || box.height % 32),
      heatAttached: Boolean(field), heatMode: field && (field.mode ?? "color"),
      peakDps: field?.peakDamagePerSecond, customHeatArea: Boolean(field?.area),
      receivesBackgroundHeat: Boolean(object.heatReceiver)
    });
  }
  if (state.model === "generic-grid-v1" && root) {
    const any = test => state.sections.some(section => section.document.objects.some(test));
    const attackMode = attack => attack?.enabled ? attack.behavior : "off";
    Object.assign(result, {
      movement: root.movementMode ?? "top-down",
      player1Attack: attackMode(root.playerAttack),
      player2Attack: root.player2Attack ? attackMode(root.player2Attack) : "inherit",
      adjunctCount: root.adjuncts?.length ?? 0,
      hasHeatOrHealth: any(o => o.heatField || o.heatReceiver || o.heatBackground || o.health),
      missingHeatSource: any(o => o.heatField && o.heatField.mode !== "uniform" && !o.heatField.sourceAssetId),
      hasScrolling: any(o => o.scrollingBackground),
      hasPlacedGif: any(o => catalog[o.assetId]?.importedInfo?.format === "gif"),
      hasCustomLives: root.playerLives !== undefined || root.player2Lives !== undefined,
      hasPlayerArt: [root.playerSprites, root.player2Sprites].some(s => s?.idle || s?.walk || s?.flap || s?.airIdle),
      hasMovementTuning: (root.forwardSpeed ?? 100) !== 100 || (root.bumpOnJump ?? 50) !== 50
    });
  }
  return safeContext(result);
}
