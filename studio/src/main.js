Warning: truncated output (original token count: 53411)
Total output lines: 4589

import { createLocalGame, mountLocalPreview } from "@multiplayer-game/local-preview";
import { ARTWORK_CREDIT } from "../../games/astraeum-tower/src/catalog.js";
import * as towerProject from "../../games/astraeum-tower/src/project.js";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { genericPreview, genericSkin } from "../../games/generic-grid-v1/src/runtime.js";
import { createConnectedPreview, connectedSkin } from "../extensions/connected-play.js";
const {
  MAP_CELL_SIZE,
  artworkReplacementAssets,
  assignArtworkToCollision,
  createFloorDocument,
  keepCollisionBox,
  planArtworkReplacement
} = towerProject;
let {
  ASSET_CATALOG,
  DESIGN_LAYERS,
  FLOOR1_BOUNDS,
  OBJECT_TYPES,
  clampTransform,
  collisionRect,
  createDesignObject,
  createFloorMap,
  floorDocumentGrid,
  hitTest,
  isUnresolvedCollision,
  objectBounds,
  playStartProblems,
  snapTransform,
  transformAtPoint,
  validateFloorDocument
} = towerProject;
import * as towerRender from "../../games/astraeum-tower/src/design-render.js";
let { drawAsset, drawDesign } = towerRender;
import {
  createTowerGameModule,
  createTowerInteractionState,
  towerSettings,
  towerEncounterTuning
} from "../../games/astraeum-tower/src/game.js";
import { towerLightingSettings } from "../../games/astraeum-tower/src/lighting/tower-lighting.js";
import { towerSkinFactory } from "../../games/astraeum-tower/src/skin.js";
import {
  MAX_MAP_DIMENSION as RUNTIME_MAX_MAP_DIMENSION,
  MAP_CELL_SIZE as RUNTIME_MAP_CELL_SIZE,
  readStandardGamepad
} from "@multiplayer-game/theme-sdk";
import { ASTRAEUM_PROJECT_ID, ASTRAEUM_FLOOR_1_MAP_ID, ASTRAEUM_MODEL } from "../project-identity.js";
import { importedAssetDefinition } from "../project-assets.js";
import { sectionOrigin, worldToSection } from "../world-coordinates.js";
import {
  boundaryEdges,
  createGridRectangleBoundary,
  createPolygonBoundary,
  defaultBoundaryCells,
  playableBoundaryCells,
  validatePlayableBoundaryForSections
} from "../playable-boundaries.js";
import { extendTerrainStroke, terrainBrushFootprint,
  isTerrainBrushAsset } from "../world-terrain.js";
import { fillRectangle, isBorderAsset, isRepeatableAsset, planFill } from "../world-fill.js";
import { isPaintBrushAsset, planPaintStroke } from "../world-paint.js";
import "./styles.css";

const CELL = MAP_CELL_SIZE;
const MIN_MAP_DIMENSION = RUNTIME_MAP_CELL_SIZE * 2;
const mapUrl = ({ projectId, mapId }) => `${import.meta.env.BASE_URL}api/projects/${encodeURIComponent(projectId)}/maps/${encodeURIComponent(mapId)}`;
const projectAssetsUrl = projectId => `${import.meta.env.BASE_URL}api/projects/${encodeURIComponent(projectId)}/assets`;
const LAYER_PREFS_KEY = "web-studio.astraeum.layers.v1";
const layerPrefsKey = model => model === generic.MODEL ? "web-studio.generic-grid-v1.layers.v1" : LAYER_PREFS_KEY;
const PALETTE_VIEW_KEY = "web-studio.palette-view.v1";
const PLAYER_CONTROL_MODE_KEY = "web-studio.player-control-mode.v1";
const PLAYER_CONTROL_MODES = Object.freeze({
  "keyboard-only": { label: "Keyboard Only", bindings: "WASD: Move · Arrow keys: Dodge · Space: Attack · H: Use herb · Chests open automatically nearby." },
  "keyboard-mouse": { label: "Keyboard + Mouse", bindings: "Arrow keys move · Pointer aims · Left click attacks · Hold right mouse + arrow to dodge · H: Use herb · Chests open automatically nearby." },
  "game-controller": { label: "Game Controller", bindings: "Left stick moves · Right stick aims · RT attacks · Hold B/Circle + left-stick direction to dodge · Y: Use herb · Chests open automatically nearby." }
});
const PALETTE_VIEWS = Object.freeze({
  large: { label: "Large", thumb: 72 },
  medium: { label: "Medium", thumb: 44 },
  small: { label: "Small", thumb: 28 },
  list: { label: "List", thumb: 0 }
});
const UNRESOLVED_LABEL = "Unresolved collision";
const HISTORY_LIMIT = 100;
const NUDGE_PX = 5;
const PLAY_BADGES = Object.freeze({
  implemented: { text: "In Play", className: "badge play" },
  partial: { text: "Partial in Play", className: "badge partial" },
  "editor-only": { text: "Editor only", className: "badge editor-only" }
});
const CLEAR_CATEGORIES = Object.freeze([
  { id: "terrain", label: "Terrain", type: "terrain-tile" },
  { id: "walls", label: "Walls", type: "wall" },
  { id: "props", label: "Props", type: "prop" },
  { id: "items", label: "Items", type: "item" },
  { id: "collision", label: "Collision boxes", type: "collision" },
  { id: "spawns", label: "Spawns", type: "spawn" }
]);
const SECTION_DIRECTIONS = Object.freeze({
  north: { x: 0, y: -1 }, east: { x: 1, y: 0 },
  south: { x: 0, y: 1 }, west: { x: -1, y: 0 }
});
const $ = selector => document.querySelector(selector);
const studio = $("#studio");
const canvas = $("#map-canvas");
const context = canvas.getContext("2d", { alpha: false });
const editorView = $("#editor-view");
const playHost = $("#play-host");
let playerSettingsReturnFocus = null;
let playerControllerStatusTimer = null;
const state = {
  document: null,
  loadedPayload: null,
  mapSizeDraft: null,
  identity: { projectId: ASTRAEUM_PROJECT_ID, mapId: ASTRAEUM_FLOOR_1_MAP_ID },
  saving: false,
  exporting: false,
  saveError: null,
  switching: false,
  creating: false,
  levelBusy: false,
  levels: [],
  startingMapId: null,
  levelAction: null,
  persisted: false,
  model: ASTRAEUM_MODEL,
  openSelection: null,
  pendingSave: false,
  pendingSectionSave: null,
  openRequest: 0,
  importedAssets: [],
  assetCatalog: towerProject.ASSET_CATALOG,
  savedJson: "",
  artwork: null,
  selectedId: null,
  selectedIds: new Set(),
  inspectedDecoration: null,
  sections: [],
  archivedSections: [],
  activeSectionId: null,
  sectionRevision: 0,
  sectionPlacementDirection: null,
  sectionRemovalId: null,
  sectionBaseline: "",
  boundaryDraft: null,
  boundaryMode: "grid",
  fillPreview: null,
  fillSettings: { gapX: 0, gapY: 0, overlap: "skip", borderAssetId: null, collision: false },
  tool: "select",
  placeAssetId: null,
  paintBrushSize: 1,
  paintDensity: 100,
  paintSpacing: 0,
  paintSeed: 1,
  paintCursor: null,
  preview: null,
  showGrid: true,
  snap: true,
  zoom: 1,
  cameraX: 0,
  cameraY: 0,
  viewportWidth: 1,
  viewportHeight: 1,
  pixelRatio: 1,
  undo: [],
  redo: [],
  spaceDown: false,
  pointerMode: null,
  pointerStart: null,
  paletteDrag: null,
  layers: loadLayerPrefs(),
  paletteView: loadPaletteView(),
  playerControlMode: loadPlayerControlMode(),
  openGroups: new Set(),
  hierarchyKey: "",
  scene: { document: null, key: "", canvas: null },
  play: { phase: "idle", game: null, mount: null, timer: null, view: null, resizeObserver: null }
};

// Temporary, bounded, in-memory observation of the user's real Fill workflow.
const FILL_DIAGNOSTIC_BUILD = "fill-live-2026-11-15-r1";
const fillDiagnostics = {
  loaded: new Date().toISOString(), events: [], sequence: 0,
  documents: new WeakMap(), nextDocument: 0, redraws: 0, sceneBuilds: 0,
  lastRedraw: null, validation: "not run", applying: false, lastApplyEnabled: null
};

function fillDiagnosticDocuments() {
  return state.sections.map(section => {
    const design = section.document;
    if (!fillDiagnostics.documents.has(design)) {
      fillDiagnostics.documents.set(design, ++fillDiagnostics.nextDocument);
    }
    return { section: section.sectionId, ref: fillDiagnostics.documents.get(design),
      objects: design.objects.length, cached: section.scene?.document === design };
  });
}

function fillDiagnosticSnapshot() {
  const fill = state.pointerStart?.mode === "fill" ? state.pointerStart : state.fillPreview;
  const asset = ASSET_CATALOG[state.placeAssetId];
  const layer = asset && state.layers[OBJECT_TYPES[asset.type].layer];
  return {
    tool: state.tool, asset: state.placeAssetId, label: asset?.label ?? null,
    gestureAsset: fill?.assetId ?? null,
    pointer: state.pointerMode, rectangle: fill?.rectangle ?? null,
    preview: { exists: Boolean(state.fillPreview), count: fill?.plan?.count ?? null,
      placements: fill?.plan?.placements?.length ?? null, skipped: fill?.plan?.skipped ?? null,
      overlaps: fill?.plan?.overlaps ?? null, seamSkipped: fill?.plan?.seamSkipped ?? null,
      updates: fill?.plan?.updates?.length ?? null, error: fill?.error ?? null },
    applyEnabled: !$("#fill-apply").disabled,
    panelInert: Boolean($("#fill-apply").closest("[inert]")),
    saving: state.saving, play: state.play.phase, switching: state.switching,
    creating: state.creating, levelBusy: state.levelBusy,
    settings: { ...state.fillSettings }, layer: layer ? { ...layer } : null,
    activeSection: state.activeSectionId, documents: fillDiagnosticDocuments(),
    undo: state.undo.length, redo: state.redo.length,
    validation: fillDiagnostics.validation, redraw: fillDiagnostics.lastRedraw,
    status: $("#status").textContent
  };
}

function updateFillDiagnostics(force = false) {
  const report = $("#fill-diagnostic-report");
  $("#fill-diagnostics").hidden = state.tool !== "fill";
  $("#fill-diagnostic-build").textContent = `Served build: ${FILL_DIAGNOSTIC_BUILD}`;
  if (!force && document.activeElement === report) return;
  const text = [
    `Fill diagnostics | served build=${FILL_DIAGNOSTIC_BUILD}`,
    `loaded=${fillDiagnostics.loaded} | module=${import.meta.url}`,
    `model=${state.model} | level=${state.identity.mapId}`,
    `current ${JSON.stringify(fillDiagnosticSnapshot())}`,
    ...fillDiagnostics.events.map(entry => JSON.stringify(entry))
  ].join("\n");
  if (report.value !== text) report.value = text;
}

function traceFill(event, detail = {}) {
  fillDiagnostics.events.push({ n: ++fillDiagnostics.sequence, at: new Date().toISOString(),
    event, tool: state.tool, asset: state.placeAssetId, pointer: state.pointerMode,
    applyEnabled: !$("#fill-apply").disabled, ...detail });
  if (fillDiagnostics.events.length > 32) fillDiagnostics.events.shift();
  updateFillDiagnostics();
}

function traceFillPointer(event, source) {
  traceFill(`${source}:${event.type}`, {
    id: event.pointerId, button: event.button, client: [event.clientX, event.clientY],
    world: worldPointFromClient(event.clientX, event.clientY),
    captured: canvas.hasPointerCapture(event.pointerId),
    previewExists: Boolean(state.fillPreview), documentLoaded: Boolean(state.document)
  });
}

async function copyFillDiagnostics() {
  updateFillDiagnostics(true);
  const report = $("#fill-diagnostic-report");
  try {
    await navigator.clipboard.writeText(report.value);
    $("#fill-diagnostic-copy-status").textContent = "Report copied.";
  } catch (error) {
    report.focus();
    report.select();
    $("#fill-diagnostic-copy-status").textContent = `Clipboard unavailable (${error.message}); press Ctrl+C to copy the selected report.`;
  }
}

function loadPlayerControlMode() {
  try {
    const stored = localStorage.getItem(PLAYER_CONTROL_MODE_KEY);
    return Object.hasOwn(PLAYER_CONTROL_MODES, stored) ? stored : "keyboard-mouse";
  } catch {
    return "keyboard-mouse";
  }
}

function savePlayerControlMode(mode) {
  if (!Object.hasOwn(PLAYER_CONTROL_MODES, mode)) return;
  state.playerControlMode = mode;
  try {
    localStorage.setItem(PLAYER_CONTROL_MODE_KEY, mode);
  } catch {
    // Player controls are optional preferences, separate from the game design.
  }
  updatePlayerSettings();
  window.dispatchEvent(new CustomEvent("studio:player-settings-mode-change", { detail: { mode } }));
}

function updatePlayerSettings() {
  const selected = PLAYER_CONTROL_MODES[state.playerControlMode];
  $("#player-mode-summary").textContent = selected.label;
  $("#player-control-mode").value = state.playerControlMode;
  $("#player-control-bindings").textContent = selected.bindings;
  const cameraZoom = $("#camera-zoom");
  if (cameraZoom && document.activeElement !== cameraZoom) {
    cameraZoom.value = String(state.document?.cameraZoom ?? towerProject.DEFAULT_CAMERA_ZOOM);
  }
  $("#camera-zoom-value").textContent = `${Number(cameraZoom?.value ?? towerProject.DEFAULT_CAMERA_ZOOM).toFixed(1)}×`;
  if (cameraZoom) cameraZoom.disabled = !state.document || isPlaying() || state.saving || state.switching ||
    Boolean(state.fillPreview || state.boundaryDraft || state.pointerMode);
  const ambient = $("#level-ambient");
  $("#level-ambient-control").hidden = state.model === generic.MODEL;
  ambient.disabled = state.model === generic.MODEL || cameraZoom.disabled;
  if (document.activeElement !== ambient) {
    ambient.value = String((rootSection()?.document.ambientBrightness ?? towerLightingSettings.ambientBrightness) * 100);
  }
  $("#player-settings-note").textContent = state.model === generic.MODEL
    ? "Generic Grid supports WASD and arrow-key movement. Camera zoom is saved with the current level."
    : "Camera zoom is saved with the current level; control mode remains a local browser preference.";
}

function updatePlayerControllerStatus(status, id = "") {
  const output = $("#player-controller-status");
  output.dataset.status = status;
  if (status === "connected") {
    output.textContent = `Connected · Standard mapping${id ? ` · ${id}` : ""}`;
  } else if (status === "unsupported") {
    output.textContent = "Connected · Standard mapping unavailable";
  } else if (status === "invalid") {
    output.textContent = `Connected · Standard mapping · Invalid input${id ? ` · ${id}` : ""}`;
  } else if (status === "unavailable") {
    output.textContent = "Gamepad access unavailable";
  } else {
    output.textContent = "Disconnected · Standard mapping required";
  }
}

function refreshPlayerControllerStatus() {
  const gamepads = navigator.getGamepads?.() ?? null;
  const input = readStandardGamepad(gamepads);
  updatePlayerControllerStatus(input.status, input.id ?? "");
}

function loadLayerPrefs(model = ASTRAEUM_MODEL) {
  const layers = model === generic.MODEL ? generic.DESIGN_LAYERS : towerProject.DESIGN_LAYERS;
  const defaults = Object.fromEntries(layers.map(layer => [layer.id,
    { visible: true, locked: layer.id === "terrain" }]));
  try {
    const stored = JSON.parse(localStorage.getItem(layerPrefsKey(model)) ?? "null");
    if (stored && typeof stored === "object") {
      for (const layer of layers) {
        const value = stored[layer.id];
        if (value && typeof value.visible === "boolean" && typeof value.locked === "boolean") {
          defaults[layer.id] = { visible: value.visible, locked: value.locked };
        }
      }
    }
  } catch {
    // Ignore unreadable editor preferences; they are not part of the design.
  }
  return defaults;
}

function loadPaletteView() {
  try {
    const stored = localStorage.getItem(PALETTE_VIEW_KEY);
    return Object.hasOwn(PALETTE_VIEWS, stored) ? stored : "medium";
  } catch {
    return "medium";
  }
}

function saveLayerPrefs() {
  try {
    localStorage.setItem(layerPrefsKey(state.model), JSON.stringify(state.layers));
  } catch {
    // Preferences are optional.
  }
}

async function loadProjectAssets(projectId, model) {
  const response = await fetch(projectAssetsUrl(projectId));
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `Asset catalog failed (${response.status}).`);
  const baseCatalog = model === generic.MODEL ? generic.ASSET_CATALOG : towerProject.ASSET_CATALOG;
  const catalog = { ...baseCatalog };
  const images = {};
  for (const record of payload.assets) {
    if (record.projectId !== projectId || !/^asset-[a-f0-9]{64}$/.test(record.assetId)) {
      throw new Error("The imported asset catalog contains an invalid project identity.");
    }
    catalog[record.assetId] = importedAssetDefinition(record, model);
    const imageResponse = await fetch(`${projectAssetsUrl(projectId)}/${record.assetId}`);
    if (!imageResponse.ok) throw new Error(`Could not load imported image ${record.name}.`);
    const image = new Image();
    const imageUrl = URL.createObjectURL(await imageResponse.blob());
    image.src = imageUrl;
    try {
      await image.decode();
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
    if (image.naturalWidth !== record.width || image.naturalHeight !== record.height) {
      throw new Error(`Imported image ${record.name} dimensions do not match its catalog.`);
    }
    images[record.assetId] = image;
  }
  return { catalog, images, records: payload.assets };
}

const isPlaying = () => state.play.phase !== "idle";
const selectedObject = () => state.document?.objects.find(object => object.id === state.selectedId) ?? null;
const selectedObjects = () => state.document?.objects.filter(object => state.selectedIds.has(object.id)) ?? [];
const isSelectable = object => state.layers[object.layer].visible && !state.layers[object.layer].locked;
const layerName = id => DESIGN_LAYERS.find(layer => layer.id === id).name;
const mapBounds = () => state.document?.bounds ?? FLOOR1_BOUNDS;
function levelBounds() {
  if (!state.sections.length) return mapBounds();
  const points = state.sections.map(section => {
    const origin = sectionOrigin(section.gridX, section.gridY);
    return { left: origin.x, top: origin.y,
      right: origin.x + Math.max(2048, section.document.bounds.width),
      bottom: origin.y + Math.max(2048, section.document.bounds.height) };
  });
  return { x: Math.min(...points.map(point => point.left)), y: Math.min(...points.map(point => point.top)),
    width: Math.max(...points.map(point => point.right)) - Math.min(...points.map(point => point.left)),
    height: Math.max(...points.map(point => point.bottom)) - Math.min(...points.map(point => point.top)) };
}

function setSelection(ids, preferredId = null) {
  state.inspectedDecoration = null;
  const available = new Set(state.document?.objects.map(object => object.id) ?? []);
  state.selectedIds = new Set([...ids].filter(id => available.has(id)));
  state.selectedId = preferredId && state.selectedIds.has(preferredId)
    ? preferredId : [...state.selectedIds].at(-1) ?? null;
  for (const object of selectedObjects()) state.openGroups.add(object.layer);
}

function toggleSelection(id) {
  const next = new Set(state.selectedIds);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  setSelection(next, next.has(id) ? id : [...next].at(-1) ?? null);
}

function currentMapSizeDraft() {
  const bounds = mapBounds();
  const identity = `${state.identity.projectId}/${state.identity.mapId}`;
  const draft = state.mapSizeDraft;
  if (!draft || draft.identity !== identity ||
      draft.baseWidth !== bounds.width || draft.baseHeight !== bounds.height) {
    state.mapSizeDraft = {
      identity,
      baseWidth: bounds.width,
      baseHeight: bounds.height,
      width: String(bounds.width),
      height: String(bounds.height)
    };
  }
  return state.mapSizeDraft;
}

function mapSizeDraftChanged(draft) {
  const bounds = mapBounds();
  return Number(draft.width) !== bounds.width || Number(draft.height) !== bounds.height;
}

function updateMapSettings() {
  const bounds = mapBounds();
  const draft = currentMapSizeDraft();
  const width = $("#map-width");
  const height = $("#map-height");
  width.value = draft.width;
  height.value = draft.height;
  for (const [field, current] of [[width, bounds.width], [height, bounds.height]]) {
    field.min = String(current);
    field.max = String(RUNTIME_MAX_MAP_DIMENSION);
    field.step = String(RUNTIME_MAP_CELL_SIZE);
  }
  const next = { width: Number(draft.width), height: Number(draft.height) };
  const message = $("#map-size-error");
  if (state.sections.length > 1) {
    message.textContent = "Section dimensions are fixed; use Add Section to expand this level.";
    width.disabled = true;
    height.disabled = true;
    $("#apply-map-size").disabled = true;
    $("#cancel-map-size").disabled = true;
    return;
  }
  const valid = [next.width, next.height].every((value, index) =>
    Number.isInteger(value) && value >= [bounds.width, bounds.height][index] &&
    value <= RUNTIME_MAX_MAP_DIMENSION && value % RUNTIME_MAP_CELL_SIZE === 0);
  message.textContent = valid ? "" : `Expand only, in ${RUNTIME_MAP_CELL_SIZE} px increments, up to ${RUNTIME_MAX_MAP_DIMENSION} px.`;
  const unavailable = !state.document || isPlaying() || state.saving || state.switching || state.creating || state.levelBusy;
  width.disabled = unavailable;
  height.disabled = unavailable;
  $("#apply-map-size").disabled = unavailable || !valid || !mapSizeDraftChanged(draft);
  $("#cancel-map-size").disabled = unavailable || !mapSizeDraftChanged(draft);
}

function expandMap() {
  const current = mapBounds();
  const draft = currentMapSizeDraft();
  const bounds = { width: Number(draft.width), height: Number(draft.height) };
  const valid = [bounds.width, bounds.height].every((value, index) =>
    Number.isInteger(value) && value >= [current.width, current.height][index] &&
    value >= MIN_MAP_DIMENSION && value <= RUNTIME_MAX_MAP_DIMENSION &&
    value % RUNTIME_MAP_CELL_SIZE === 0);
  if (!valid) {
    $("#map-size-error").textContent = `Map dimensions can only expand in ${RUNTIME_MAP_CELL_SIZE} px increments up to ${RUNTIME_MAX_MAP_DIMENSION} px.`;
    return;
  }
  if (bounds.width === current.width && bounds.height === current.height) return;
  try {
    const next = validateFloorDocument({ ...state.document, bounds });
    state.mapSizeDraft = null;
    commitDocument(next);
    setStatus(`Map expanded to ${bounds.width} × ${bounds.height} px. Existing content was not moved or scaled; added space is empty. Undo with Ctrl+Z.`);
  } catch (error) {
    $("#map-size-error").textContent = `Could not apply map dimensions: ${error.message}`;
  }
}

function cancelMapSizeDraft() {
  state.mapSizeDraft = null;
  updateMapSettings();
}

const activeSection = () => state.sections.find(section => section.sectionId === state.activeSectionId) ?? null;
const allSections = () => [...state.sections, ...state.archivedSections];
const rootSection = () => allSections().find(section => section.mapId === state.identity.mapId);
const usesConnectedPreview = () => state.sections.length > 0 && (state.sections.length > 1 ||
  (state.model === ASTRAEUM_MODEL && state.sections.some(section =>
    section.document.objects.some(object => object.assetId === "prop-stairs-rune"))) ||
  !state.sections.some(section => section.mapId === state.identity.mapId));
const sectionDocuments = () => state.sections.map(section => section.document);
function boundarySections() {
  return state.sections.map(({ gridX, gridY, document }) => ({ gridX, gridY, document }));
}
function levelBoundary() {
  const root = rootSection();
  return root?.document.playableBoundary ?? null;
}
function dirty() {
  if (state.pendingSectionSave) return true;
  return state.sections.length
    ? allSections().some(section => section.isNew ||
      JSON.stringify(section.document) !== section.savedJson ||
      Boolean(section.savedArchived) !== state.archivedSections.includes(section))
    : JSON.stringify(state.document) !== state.savedJson;
}

function setStatus(message, isError = false) {
  const status = $("#status");
  status.textContent = message;
  status.classList.toggle("error", isError);
  if (state.tool === "fill" || fillDiagnostics.applying) {
    traceFill("status", { message, error: isError });
  }
}

// ---------------------------------------------------------------- history

function pushUndo(before) {
  const documents = allSections().map(section => ({
    sectionId: section.sectionId,
    document: section.sectionId === state.activeSectionId ? before : section.document
  }));
  state.undo.push({ documents, selection: [...state.selectedIds], sectionId: state.activeSectionId });
  if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
  state.redo.length = 0;
}

function restoreHistory(entry) {
  if (entry.membership?.kind === "draft-add") {
    const { sectionId, present } = entry.membership;
    const activeIndex = state.sections.findIndex(section => section.sectionId === sectionId);
    const archivedIndex = state.archivedSections.findIndex(section => section.sectionId === sectionId);
    const section = activeIndex >= 0 ? state.sections[activeIndex]
      : archivedIndex >= 0 ? state.archivedSections[archivedIndex] : entry.membership.section;
    if (present) {
      if (state.sections.some(item => item.sectionId !== sectionId &&
          item.gridX === section.gridX && item.gridY === section.gridY)) {
        throw new Error("The section position is occupied. Remove the occupying section before undoing.");
      }
      if (archivedIndex >= 0) state.archivedSections.splice(archivedIndex, 1);
      if (activeIndex < 0) state.sections.push(section);
      state.sections.sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX);
    } else {
      if (state.sections.length <= 1) throw new Error("A level must retain at least one section.");
      if (activeIndex < 0) throw new Error("The section is no longer available in this history state.");
      if (section.isNew && state.pendingSectionSave?.sections.some(item => item.sectionId === sectionId)) {
        throw new Error("Retry the pending save before removing this newly added section.");
      }
      if (!section.isNew && archivedIndex < 0 && state.archivedSections.length >= 16) {
        throw new Error("The retained archive is full. Save or recover archived sections before undoing this addition.");
      }
      state.sections.splice(activeIndex, 1);
      if (!section.isNew && archivedIndex < 0) state.archivedSections.push(section);
    }
  } else if (entry.membership) {
    const { sectionId, restore } = entry.membership;
    const source = restore ? state.archivedSections : state.sections;
    const target = restore ? state.sections : state.archivedSections;
    const index = source.findIndex(section => section.sectionId === sectionId);
    if (index < 0) throw new Error("The section is no longer available in this history state.");
    const section = source[index];
    if (restore && state.sections.some(item => item.gridX === section.gridX && item.gridY === section.gridY)) {
      throw new Error("The section position is occupied. Remove the occupying section before undoing.");
    }
    if (!restore && state.sections.length <= 1) throw new Error("A level must retain at least one section.");
    if (!restore && state.archivedSections.length >= 16) {
      throw new Error("The retained archive is full. History was not changed.");
    }
    source.splice(index, 1);
    target.push(section);
    state.sections.sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX);
  }
  for (const saved of entry.documents ?? []) {
    const section = allSections().find(item => item.sectionId === saved.sectionId);
    if (section) section.document = saved.document;
  }
  state.activeSectionId = state.sections.some(section => section.sectionId === entry.sectionId)
    ? entry.sectionId : state.sections[0].sectionId;
  state.document = activeSection().document;
  setSelection(entry.selection.filter(id => state.document.objects.some(object => object.id === id) &&
    isSelectable(state.document.objects.find(object => object.id === id))));
  state.scene.document = null;
  state.hierarchyKey = "";
  refreshChrome();
}

/** Documents are never mutated in place, so history can keep references. */
function commitDocument(next, before = state.document) {
  state.document = validateFloorDocument(next);
  if (activeSection()) activeSection().document = state.document;
  pushUndo(before);
  refreshChrome();
}

function replaceObject(document, id, patch) {
  return { ...document, objects: document.objects.map(object => object.id === id ? { ...object, ...patch } : object) };
}

function undo() {
  if (!state.undo.length || isPlaying() || state.saving || state.switching || state.creating || state.levelBusy ||
      state.fillPreview || state.boundaryDraft || state.pointerMode) return;
  applyHistory(state.undo, state.redo, "Undone.");
}

function redo() {
  if (!state.redo.length || isPlaying() || state.saving || state.switching || state.creating || state.levelBusy ||
      state.fillPreview || state.boundaryDraft || state.pointerMode) return;
  applyHistory(state.redo, state.undo, "Redone.");
}

function applyHistory(from, to, message) {
  const entry = from.at(-1);
  const membership = entry.membership?.kind === "draft-add"
    ? { ...entry.membership, present: !entry.membership.present,
      section: allSections().find(section => section.sectionId === entry.membership.sectionId) ??
        entry.membership.section }
    : entry.membership ? { ...entry.membership, restore: !entry.membership.restore } : null;
  const previous = { sections: [...state.sections], archivedSections: [...state.archivedSections],
    documents: allSections().map(section => ({ section, document: section.document })),
    sectionId: state.activeSectionId, selection: [...state.selectedIds], from: [...from], to: [...to] };
  const inverse = { documents: allSections().map(section => ({ sectionId: section.sectionId, document: section.document })),
    selection: [...state.selectedIds], sectionId: state.activeSectionId,
    ...(membership ? { membership } : {}) };
  try {
    restoreHistory(entry);
    from.pop();
    to.push(inverse);
    refreshChrome();
    setStatus(message);
  } catch (error) {
    state.sections = previous.sections;
    state.archivedSections = previous.archivedSections;
    from.splice(0, from.length, ...previous.from);
    to.splice(0, to.length, ...previous.to);
    for (const saved of previous.documents) saved.section.document = saved.document;
    state.activeSectionId = previous.sectionId;
    state.document = activeSection().document;
    setSelection(previous.selection);
    state.scene.document = null;
    state.hierarchyKey = "";
    setStatus(`History could not be restored: ${error.message}`, true);
    refreshAfterOperation();
  }
}

// ---------------------------------------------------------------- chrome

function refreshChrome({ structure = true } = {}) {
  if (activeSection() && activeSection().document !== state.document) activeSection().document = state.document;
  const loaded = Boolean(state.document);
  const isDirty = loaded && (dirty() || !state.persisted);
  updatePlayerSettings();
  updateMapSettings();
  $("#save-state").textContent = state.saveError ? "Save failed - unsaved" :
    !loaded ? "Not loaded" : isDirty ? "● Unsaved changes" : "✓ Saved";
  $("#save-state").className = `save-state ${isDirty || !loaded ? "dirty" : "saved"}`;
  $("#save-state").classList.toggle("error", Boolean(state.saveError));
  $("#save-error").textContent = state.saveError ?? "";
  $("#save-error").hidden = !state.saveError;
  $("#save").disabled = !loaded || (!isDirty && state.persisted) || isPlaying() || Boolean(state.fillPreview);
  $("#save").disabled ||= state.saving;
  const pendingGesture = Boolean(state.fillPreview || state.boundaryDraft || state.pointerMode);
  $("#export-game").disabled = !loaded || state.model !== ASTRAEUM_MODEL || isPlaying() ||
    state.saving || state.exporting || state.switching || state.creating || state.levelBusy || pendingGesture;
  $("#export-game").title = state.model !== ASTRAEUM_MODEL
    ? "Export Game is available for Astraeum Floor campaigns."
    : pendingGesture ? "Apply or cancel the current edit before exporting."
    : "Export the saved Astraeum campaign as a ZIP.";
  $("#open-game").disabled = isPlaying() || state.saving || state.switching || !state.artwork;
  $("#new-game").disabled = isPlaying() || state.saving || state.switching || state.creating || !state.artwork;
  $("#import-assets").disabled = !loaded || isPlaying() || state.saving || state.switching || state.creating;
  for (const id of ["open-game", "new-game", "import-assets", "save"]) $(`#${id}`).disabled ||= pendingGesture;
  $("#play").disabled = !loaded || isPlaying() || state.saving || !state.artwork || pendingGesture;
  $("#play").title = usesConnectedPreview()
    ? state.model === ASTRAEUM_MODEL
      ? "Play all sections with combat and authored stairs exits. Doors are decorative."
      : "Play all sections of this level (movement, camera and collision only)."
    : pendingGesture ? "Apply or cancel the current edit before Play." : "Play this level.";
  $("#play-limitation").hidden = !usesConnectedPreview();
  for (const id of ["save", "play", "open-game", "new-game", "import-assets"]) {
    $(`#${id}`).disabled ||= state.levelBusy || state.switching;
  }
  const levelDisabled = !loaded || isPlaying() || state.saving || state.switching || state.creating || state.levelBusy || pendingGesture;
  $(".workspace").inert = state.switching || state.creating || state.levelBusy;
  $(".hierarchy").inert = Boolean(state.fillPreview || state.boundaryDraft);
  $(".inspector").inert = Boolean(state.fillPreview || state.boundaryDraft);
  $("#asset-list").inert = state.switching || state.creating || state.levelBusy || Boolean(state.fillPreview || state.boundaryDraft);
  for (const action of ["add", "duplicate", "rename", "start", "delete"]) {
    $(`#level-${action}`).disabled = levelDisabled ||
      (action === "start" && state.startingMapId === state.identity.mapId) ||
      (action === "delete" && state.levels.filter(level => !level.deletedAt).length <= 1);
  }
  $("#level-select").disabled = levelDisabled;
  $("#level-recovery").inert = levelDisabled;
  $("#undo").disabled = state.undo.length === 0 || levelDisabled;
  $("#redo").disabled = state.redo.length === 0 || levelDisabled;
  $("#duplicate-selection").disabled = !loaded || !selectedObjects().length || isPlaying() ||
    state.saving || state.switching || state.creating || state.levelBusy || pendingGesture;
  $("#clear-level-contents").disabled = !loaded || isPlaying() || state.saving ||
    state.switching || state.creating || state.levelBusy || pendingGesture;
  $("#zoom-label").textContent = `${Math.round(state.zoom * 100)}%`;
  $("#editor-tool").value = state.tool;
  canvas.dataset.tool = state.tool;
  $("#editor-tool").disabled = levelDisabled;
  $("#tool-settings").hidden = state.tool === "select";
  $("#paint-options").hidden = state.tool !== "paint";
  $("#fill-actions").hidden = state.tool !== "fill";
  $("#fill-options").hidden = state.tool !== "fill";
  $("#boundary-options").hidden = state.tool !== "boundary";
  $("#boundary-mode").value = state.boundaryMode;
  $("#boundary-mode").disabled = levelDisabled || pendingGesture;
  const asset = ASSET_CATALOG[state.placeAssetId];
  const paintTool = isPaintBrushAsset(asset);
  const targetLayer = asset && state.layers[OBJECT_TYPES[asset.type].layer];
  if (state.tool === "paint") refreshPaintSettings(asset, levelDisabled || Boolean(state.pointerMode));
  refreshFillSettings(asset);
  $("#tool-hint").textContent = state.fillPreview
    ? state.fillPreview.error ? `Fill preview rejected: ${state.fillPreview.error}. Cancel to try again.`
      : fillSummary(state.fillPreview.plan)
    : state.tool === "boundary"
      ? "Drag a grid area or draw a lasso polygon. The preview shows the playable cells; Apply or Cancel before editing."
    : !asset ? state.tool === "fill" ? "Choose a fill asset from the palette" : "Choose an asset from the palette."
    : state.tool === "fill" && !isRepeatableAsset(asset) ? "Rectangle Fill repeats static terrain, walls and props only; not spawns or unique gameplay objects."
    : (paintTool || state.tool === "fill") && (!targetLayer.visible || targetLayer.locked)
      ? `${asset.label}: Target layer is ${targetLayer.locked ? "locked. Unlock" : "hidden. Show"} it in Layers before painting or filling.`
    : `${asset.label}: ${state.tool === "fill" ? "Drag a rectangle, then Apply or Cancel."
      : paintTool ? "Drag to paint; preview shows the actual proposed placements." : "Click to place; drag from the palette to position."}`;
  $("#fill-apply").disabled = !state.fillPreview || state.fillPreview.error || state.saving || isPlaying();
  $("#fill-cancel").disabled = state.tool !== "fill" || state.saving || isPlaying();
  if (state.tool === "fill" || !$("#fill-diagnostics").hidden) {
    const enabled = !$("#fill-apply").disabled;
    if (fillDiagnostics.lastApplyEnabled !== enabled) {
      fillDiagnostics.lastApplyEnabled = enabled;
      traceFill("apply-enabled-state", { enabled, previewError: state.fillPreview?.error ?? null });
    } else updateFillDiagnostics();
  }
  $("#boundary-apply").disabled = !state.boundaryDraft || state.boundaryDraft.error || state.saving || isPlaying();
  $("#boundary-cancel").disabled = !state.boundaryDraft || state.saving || isPlaying();
  $("#boundary-reset").disabled = !levelBoundary() || pendingGesture || levelDisabled;
  $("#boundary-status").textContent = state.boundaryDraft
    ? state.boundaryDraft.error
      ? `Preview rejected: ${state.boundaryDraft.error}`
      : `${state.boundaryDraft.cells.size} playable grid cell(s) previewed. Apply or Cancel.`
    : levelBoundary() ? "Custom boundary is active; Reset restores the section union."
      : "Default boundary is the union of existing sections.";
  $("#section-select").disabled = levelDisabled;
  $("#section-add").disabled = levelDisabled || !state.persisted || state.sections.length >= 16 || Boolean(state.pendingSectionSave);
  $("#section-add").title = !state.persisted ? "Save this initial level before adding sections."
    : state.pendingSectionSave ? "Retry the pending save before adding another section."
    : state.sections.length >= 16 ? "This level reached the 16-section limit." : "Choose a side of the selected section.";
  const archiveFull = state.archivedSections.length >= 16 && !activeSection()?.isNew;
  $("#section-remove").disabled = levelDisabled || state.sections.length <= 1 || archiveFull;
  $("#section-remove").title = state.sections.length <= 1 ? "A level must retain at least one section."
    : archiveFull ? "The level has reached its 16-section retained archive limit."
    : "Review removal of the selected section.";
  $("#section-remove-confirm").disabled = levelDisabled || !state.sectionRemovalId ||
    state.sectionRemovalId !== state.activeSectionId || Boolean(sectionRemovalProblem(activeSection()));
  $("#section-remove-cancel").disabled = levelDisabled;
  if (state.sectionRemovalId && !$("#section-removal").hidden) updateSectionRemoval();
  $("#section-cancel").disabled = levelDisabled;
  updateSectionPicker(levelDisabled);
  canvas.classList.toggle("selecting", state.tool === "select");
  canvas.classList.toggle("boundary-tool", state.tool === "boundary");
  for (const card of $("#asset-list").querySelectorAll(".asset-card")) {
    card.classList.toggle("active", state.tool !== "select" && card.dataset.assetId === state.placeAssetId);
  }
  if (loaded) {
    updateInspector();
    if (structure) {
      updateLayers();
      updateHierarchy();
    }
  }
  render();
}

function refreshAfterOperation() {
  try {
    refreshChrome();
  } catch (error) {
    setStatus(`${$("#status").textContent} Editor refresh failed: ${error.message}`, true);
  }
}

function updateLayers() {
  const list = $("#layer-list");
  const counts = layerCounts();
  list.replaceChildren(...DESIGN_LAYERS.map(layer => {
    const prefs = state.layers[layer.id];
    const row = document.createElement("div");
    row.className = `layer-row${prefs.locked ? " locked" : ""}${prefs.visible ? "" : " hidden-layer"}`;
    row.dataset.layer = layer.id;
    const name = document.createElement("span");
    name.className = "layer-name";
    name.textContent = `${layer.name}`;
    const count = document.createElement("small");
    count.textContent = String(counts[layer.id]);
    const visible = document.createElement("button");
    visible.type = "button";
    visible.className = `layer-toggle${prefs.visible ? " on" : ""}`;
    visible.dataset.action = "visible";
    visible.setAttribute("aria-pressed", String(prefs.visible));
    visible.setAttribute("aria-label", `${prefs.visible ? "Hide" : "Show"} ${layer.name} layer`);
    visible.title = prefs.visible ? "Visib…33411 tokens truncated…= generic.MODEL ? "Generic Grid v1" : "Astraeum Floor model"}${author}`
        : canAdopt
          ? `${count} · Untyped compatible starting level — explicit Astraeum assignment required${author}`
          : `${count} · ${disabledReason}`;
      text.append(title, details);
      label.append(radio, text);
      radio.addEventListener("change", () => {
        state.openSelection = { projectId, mapId: starting.mapId, canAdopt };
        $("#open-selected").disabled = false;
        openMessage("");
      });
      $("#open-list").append(label);
    }
    openMessage(projects.size ? "Select a supported saved game." : "No saved games yet.");
  } catch (error) {
    if ($("#open-dialog").open && requestId === state.openRequest) {
      openMessage(`Could not list saved games: ${error.message}`, true);
    }
  }
}

function requestSwitch(saveFirst = false) {
  if (state.openSelection?.canAdopt) {
    state.pendingSave = saveFirst;
    $("#open-confirm").hidden = true;
    $("#open-actions").hidden = true;
    $("#open-model-confirm").hidden = false;
    $("#open-list").inert = true;
  } else {
    switchToSelected(saveFirst);
  }
}

const levelsUrl = projectId => `${import.meta.env.BASE_URL}api/projects/${encodeURIComponent(projectId)}/levels`;

async function refreshLevels() {
  const projectId = state.identity.projectId;
  const response = await fetch(levelsUrl(projectId));
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "Could not load levels.");
  if (state.identity.projectId !== projectId) return;
  state.levels = payload.levels;
  state.startingMapId = payload.startingMapId;
  $("#level-message").textContent = "";
  $("#level-select").replaceChildren();
  $("#level-recovery").replaceChildren();
  for (const level of state.levels) {
    if (!level.deletedAt) {
      const option = new Option(`${level.name}${level.starting ? " (Start)" : ""}`, level.mapId);
      option.dataset.mapId = level.mapId;
      option.disabled = !level.supported;
      option.title = level.reason ?? level.mapId;
      $("#level-select").append(option);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "level-entry";
    button.dataset.mapId = level.mapId;
    button.textContent = `${level.name}${level.starting ? " (Start)" : ""}${level.deletedAt ? " - Recover" : ""}`;
    button.disabled = !level.supported;
    button.title = level.reason ?? level.mapId;
    button.addEventListener("click", () => {
      runLevelAction("recover", { mapId: level.mapId });
    });
    $("#level-recovery").append(button);
  }
  if (!state.persisted && !state.levels.length && state.document) {
    $("#level-select").append(new Option(`${state.document.name} (not yet saved)`, state.identity.mapId));
  }
  $("#level-select").value = state.identity.mapId;
  refreshChrome({ structure: false });
}

function configureLevels() {
  $("#level-select").addEventListener("change", () => {
    const mapId = $("#level-select").value;
    $("#level-select").value = state.identity.mapId;
    const level = state.levels.find(level => level.mapId === mapId && !level.deletedAt && level.supported);
    if (!level || mapId === state.identity.mapId) return;
    state.openSelection = { projectId: state.identity.projectId, mapId };
    $("#open-list").replaceChildren();
    openMessage(`Open ${level.name}`);
    showSwitchConfirmation(dirty());
    $("#open-dialog").showModal();
    if (!dirty()) requestSwitch();
  });
  for (const action of ["add", "duplicate", "rename", "delete"]) {
    $(`#level-${action}`).addEventListener("click", () => {
      $("#level-menu").open = false;
      state.levelAction = action;
      const deleting = action === "delete";
      $("#level-title").textContent = { add: "Add Level", duplicate: "Duplicate level", rename: "Rename level", delete: "Delete level?" }[action];
      $("#level-description").textContent = deleting
        ? "The saved design stays in SQLite and can be recovered from Deleted levels."
        : action === "add" ? "Creates a separate level in this game with one empty 2048 x 2048 section. No terrain, walls, props, enemies, items, exits or starts are generated or copied. The starting level is unchanged."
        : action === "duplicate" ? "Creates an independent saved design with a new stable map ID." : "Changes this level's name, not its ID.";
      $("#level-name-field").hidden = deleting;
      $("#level-name").disabled = deleting;
      $("#level-name").value = action === "add" ? "New level" : action === "duplicate"
        ? `${state.document.name.slice(0, 59)} copy` : state.document.name;
      const needsReplacement = deleting && state.startingMapId === state.identity.mapId;
      $("#level-replacement-field").hidden = !needsReplacement;
      $("#level-replacement").disabled = !needsReplacement;
      $("#level-replacement").replaceChildren(new Option("Choose a replacement", ""),
        ...state.levels.filter(level => !level.deletedAt && level.supported && level.mapId !== state.identity.mapId)
          .map(level => new Option(level.name, level.mapId)));
      $("#level-unsaved").hidden = !dirty();
      $("#level-discard").hidden = !dirty();
      $("#level-submit").textContent = dirty() ? "Save Level and Continue" : deleting ? "Confirm delete" : "Continue";
      $("#level-error").textContent = "";
      $("#level-dialog").showModal();
    });
  }
  $("#level-start").addEventListener("click", () => {
    $("#level-menu").open = false;
    runLevelAction("start");
  });
  $("#level-cancel").addEventListener("click", () => $("#level-dialog").close());
  $("#level-dialog").addEventListener("cancel", event => {
    if (state.levelBusy) event.preventDefault();
  });
  $("#level-form").addEventListener("submit", event => {
    event.preventDefault();
    submitLevelAction(true);
  });
  $("#level-discard").addEventListener("click", () => {
    if ($("#level-form").reportValidity()) submitLevelAction(false);
  });
}

function submitLevelAction(saveFirst) {
  runLevelAction(state.levelAction, {
    name: $("#level-name").value,
    replacementMapId: $("#level-replacement").disabled ? undefined : $("#level-replacement").value
  }, saveFirst);
}

async function runLevelAction(action, values = {}, saveFirst = false) {
  if (state.levelBusy || state.saving || state.switching || isPlaying()) return;
  try {
    state.levelBusy = true;
    $("#level-form").inert = true;
    refreshChrome({ structure: false });
    if ((!state.persisted || (saveFirst && dirty())) && !(await save())) {
      throw new Error("Could not save the current design; it remains open.");
    }
    const response = await fetch(levelsUrl(state.identity.projectId), {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, mapId: state.identity.mapId, ...values })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Level operation failed.");
    if (!["start", "recover"].includes(action)) {
      const mapId = action === "delete"
        ? result.startingMapId : result.mapId;
      const identity = { projectId: state.identity.projectId, mapId };
      const { payload, document: design, assets, sectionData } = await fetchDesign(identity);
      applyDesign(identity, payload, design, assets, sectionData);
    }
    await refreshLevels();
    $("#level-dialog").close();
    setStatus(action === "recover" ? "Level recovered with its saved ID and design." : "Level changes saved in SQLite.");
  } catch (error) {
    $("#level-error").textContent = error.message;
    $("#level-message").textContent = error.message;
    setStatus(`Level operation failed: ${error.message}`, true);
  } finally {
    state.levelBusy = false;
    $("#level-form").inert = false;
    refreshAfterOperation();
  }
}

function newGameValues() {
  return generic.validateCreation({
    name: $("#new-name").value, author: $("#new-author").value,
    model: $("#new-model").value,
    ...generic.DEFAULT_DIMENSIONS
  });
}

function configureNewGame() {
  $("#new-game").addEventListener("click", () => {
    if (state.saving || state.switching || state.creating || isPlaying()) return;
    $("#new-form").reset();
    $("#new-message").textContent = "";
    $("#new-confirm").hidden = true;
    $("#new-create").hidden = false;
    $("#new-dialog").showModal();
    $("#new-name").focus();
  });
  $("#new-cancel").addEventListener("click", () => $("#new-dialog").close());
  $("#new-dialog").addEventListener("cancel", event => {
    if (state.creating) event.preventDefault();
  });
  $("#new-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      newGameValues();
      $("#new-message").textContent = "";
      if (state.document && dirty()) {
        $("#new-confirm").hidden = false;
        $("#new-create").hidden = true;
      } else createNewGame();
    } catch (error) {
      $("#new-message").textContent = error.message;
    }
  });
  $("#new-save").addEventListener("click", () => createNewGame(true));
  $("#new-discard").addEventListener("click", () => createNewGame());
}

async function createNewGame(saveFirst = false) {
  if (state.creating || state.saving || isPlaying()) return;
  let values;
  try {
    if (!$("#new-form").reportValidity()) return;
    values = newGameValues();
  } catch (error) {
    $("#new-message").textContent = error.message;
    return;
  }
  try {
    state.creating = true;
    $("#new-fields").disabled = true;
    refreshChrome({ structure: false });
    if (saveFirst && !(await save())) throw new Error("Could not save the current map; it remains open.");
    const response = await fetch(`${import.meta.env.BASE_URL}api/projects`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values)
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? `Creation failed (${response.status}).`);
    if (payload.model !== generic.MODEL || payload.document?.id !== payload.mapId) {
      throw new Error("The new game response has an invalid identity. Check Open Game before retrying.");
    }
    const design = generic.validateFloorDocument(payload.document);
    const assets = await loadProjectAssets(payload.projectId, payload.model);
    applyDesign({ projectId: payload.projectId, mapId: payload.mapId }, payload, design, assets, {
      revision: 0, sections: [{ sectionId: `section-${payload.mapId}`, mapId: payload.mapId,
        gridX: 0, gridY: 0, revision: 0, document: design }]
    });
    $("#new-dialog").close();
    setStatus(`Created ${payload.project.name}. Saved in SQLite; ready to edit.`);
  } catch (error) {
    $("#new-message").textContent = `Could not create game: ${error.message}`;
  } finally {
    state.creating = false;
    $("#new-fields").disabled = false;
    refreshAfterOperation();
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function defaultAssetName(filename) {
  const stem = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return stem ? stem[0].toLocaleUpperCase() + stem.slice(1) : "Imported artwork";
}

function showAssetImportMessage(message, success = false) {
  const element = $("#asset-import-message");
  element.textContent = message;
  element.classList.toggle("success", success);
}

async function previewAssetUpload(file) {
  state.pendingAssetUpload = null;
  $("#asset-import-preview").hidden = true;
  $("#asset-import-submit").disabled = true;
  $("#asset-preview-images").replaceChildren();
  if (!file) return;
  const maximum = file.name.toLowerCase().endsWith(".zip") ? 16 * 1024 * 1024 : 4 * 1024 * 1024;
  if (file.size > maximum) {
    showAssetImportMessage(`File exceeds the ${Math.round(maximum / 1024 / 1024)} MB limit.`);
    return;
  }
  showAssetImportMessage("Validating and previewing image metadata…");
  try {
    const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
    const response = await fetch(`${projectAssetsUrl(state.identity.projectId)}/preview`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: file.name, data })
    });
    const preview = await response.json();
    if (!response.ok) throw new Error(preview.error ?? `Preview failed (${response.status}).`);
    if (!$("#asset-import-dialog").open) return;
    state.pendingAssetUpload = { filename: file.name, data };
    $("#asset-import-name").value = defaultAssetName(file.name);
    $("#asset-import-category").value = preview.archive && preview.states.length ? "character" : "prop";
    $("#asset-import-author").value = "";
    $("#asset-import-source").value = preview.archive ? "PixelLab ZIP export" : "";
    const descriptions = preview.states.map(stateInfo =>
      `${stateInfo.name}: ${stateInfo.width}×${stateInfo.height}, ${stateInfo.directions.length} directions, ` +
      `${stateInfo.animations.length} animation frames`).join("; ");
    $("#asset-import-summary").textContent = preview.archive
      ? `${descriptions || `${preview.images.length} static images`}. ${preview.animations} animation frames; no animation will be generated.`
      : `${preview.images[0].width}×${preview.images[0].height} PNG. Static visual only; no animation.`;
    for (const image of preview.images) {
      const item = document.createElement("div");
      item.className = "asset-preview-item";
      const element = document.createElement("img");
      element.alt = `${image.stateName ? `${image.stateName} ` : ""}${image.direction ?? ""} preview`;
      element.src = `data:image/png;base64,${image.data}`;
      const caption = document.createElement("span");
      caption.textContent = `${image.direction ? `${image.direction} · ` : ""}${image.width}×${image.height}`;
      item.append(element, caption);
      $("#asset-preview-images").append(item);
    }
    $("#asset-import-preview").hidden = false;
    $("#asset-import-submit").disabled = false;
    showAssetImportMessage("Preview verified. Add author/source credits before importing.");
  } catch (error) {
    showAssetImportMessage(`Could not preview image: ${error.message}`);
  }
}

function configureAssetImport() {
  $("#import-assets").addEventListener("click", () => {
    if (!state.document || isPlaying() || state.saving || state.switching) return;
    $("#asset-import-form").reset();
    $("#asset-import-preview").hidden = true;
    $("#asset-import-submit").disabled = true;
    $("#asset-preview-images").replaceChildren();
    showAssetImportMessage("");
    state.pendingAssetUpload = null;
    $("#asset-import-dialog").showModal();
  });
  $("#asset-import-cancel").addEventListener("click", () => $("#asset-import-dialog").close());
  $("#asset-import-file").addEventListener("change", event => previewAssetUpload(event.target.files[0]));
  $("#asset-import-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!state.pendingAssetUpload || !$("#asset-import-form").reportValidity()) return;
    const submit = $("#asset-import-submit");
    submit.disabled = true;
    $("#asset-import-file").disabled = true;
    showAssetImportMessage("Importing validated images…");
    try {
      const response = await fetch(projectAssetsUrl(state.identity.projectId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...state.pendingAssetUpload,
          name: $("#asset-import-name").value,
          category: $("#asset-import-category").value,
          author: $("#asset-import-author").value,
          source: $("#asset-import-source").value
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? `Import failed (${response.status}).`);
      const assets = await loadProjectAssets(state.identity.projectId, state.model);
      activateAssetCatalog(state.model, assets);
      state.scene.document = null;
      configurePalette();
      refreshChrome();
      $("#asset-import-dialog").close();
      setStatus(`Imported ${result.assets.length} static image${result.assets.length === 1 ? "" : "s"} into this project. Visual only; no collision or behavior.`);
    } catch (error) {
      showAssetImportMessage(`Import failed: ${error.message}`);
    } finally {
      $("#asset-import-file").disabled = false;
      submit.disabled = !state.pendingAssetUpload;
    }
  });
}

async function fetchDesign(identity, allowTemplate = false) {
  const response = await fetch(mapUrl(identity));
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `Local map service responded ${response.status}.`);
  if (payload.projectId !== identity.projectId || payload.mapId !== identity.mapId ||
      (payload.document && (![ASTRAEUM_MODEL, generic.MODEL].includes(payload.model) || payload.document.id !== identity.mapId))) {
    throw new Error("The loaded design identity or model did not match the requested project and map.");
  }
  if (!payload.document && !allowTemplate) throw new Error("The selected saved map no longer exists.");
  const modelId = payload.model ?? ASTRAEUM_MODEL;
  const model = modelId === generic.MODEL ? generic : towerProject;
  const assets = await loadProjectAssets(identity.projectId, modelId);
  const document = model.validateFloorDocument(payload.document ?? createFloorDocument(), assets.catalog);
  let sectionData;
  if (payload.document) {
    const response = await fetch(`${import.meta.env.BASE_URL}api/projects/${encodeURIComponent(identity.projectId)}/levels/${encodeURIComponent(identity.mapId)}/sections`);
    const result = await response.json();
    if (response.ok) {
      if (result.projectId !== identity.projectId || result.levelMapId !== identity.mapId ||
          result.model !== modelId || !Array.isArray(result.sections) || !result.sections.length) {
        throw new Error("The loaded level section set did not match the requested project, level, or model.");
      }
      const positions = new Set();
      const ids = new Set();
      for (const section of [...result.sections, ...(result.archivedSections ?? [])]) {
        const key = `${section.gridX},${section.gridY}`;
        if ((result.sections.includes(section) && positions.has(key)) ||
            ids.has(section.sectionId) || section.document?.id !== section.mapId) {
          throw new Error("The loaded level contains duplicate section identities or positions.");
        }
        if (result.sections.includes(section)) positions.add(key);
        ids.add(section.sectionId);
      }
      if (![...result.sections, ...(result.archivedSections ?? [])].some(section => section.mapId === identity.mapId)) {
        throw new Error("The loaded level section set does not include its original map.");
      }
      sectionData = result;
    }
    else if (response.status !== 404) throw new Error(result.error ?? `Level sections failed (${response.status}).`);
  }
  sectionData ??= { revision: 0, sections: [{
    sectionId: `section-${identity.mapId}`, mapId: identity.mapId, gridX: 0, gridY: 0, revision: 0, document
  }] };
  sectionData.sections = sectionData.sections.map(section => ({
    ...section, document: model.validateFloorDocument(section.document, assets.catalog),
    savedJson: JSON.stringify(model.validateFloorDocument(section.document, assets.catalog)), savedArchived: false
  }));
  sectionData.archivedSections = (sectionData.archivedSections ?? []).map(section => ({
    ...section, document: model.validateFloorDocument(section.document, assets.catalog),
    savedJson: JSON.stringify(model.validateFloorDocument(section.document, assets.catalog)), savedArchived: true
  }));
  const root = [...sectionData.sections, ...sectionData.archivedSections].find(section => section.mapId === identity.mapId);
  if (!root) throw new Error("The level boundary owner is missing from its section set.");
  if (root.document.playableBoundary) {
    validatePlayableBoundaryForSections(root.document.playableBoundary, sectionData.sections);
  }
  return { payload, assets, document, sectionData };
}

function activateAssetCatalog(modelId, assets) {
  const model = modelId === generic.MODEL ? generic : towerProject;
  const assetCatalog = assets.catalog;
  ASSET_CATALOG = assetCatalog;
  DESIGN_LAYERS = model.DESIGN_LAYERS;
  OBJECT_TYPES = model.OBJECT_TYPES;
  clampTransform = (assetId, point, bounds = mapBounds()) =>
    model.clampTransform(assetId, point, bounds, assetCatalog);
  collisionRect = model.collisionRect;
  createDesignObject = generic.MODEL === modelId
    ? (id, assetId, transform, order) => model.createDesignObject(id, assetId, transform, order, assetCatalog)
    : (id, assetId, transform, order, options) => model.createDesignObject(id, assetId, transform, order, options, assetCatalog);
  createFloorMap = document => model.createFloorMap(document, assetCatalog);
  floorDocumentGrid = document => model.floorDocumentGrid(document, assetCatalog);
  hitTest = (document, point, selectable) => model.hitTest(document, point, selectable, assetCatalog);
  isUnresolvedCollision = model.isUnresolvedCollision;
  objectBounds = object => model.objectBounds(object, assetCatalog);
  playStartProblems = document => model.playStartProblems(document, assetCatalog);
  snapTransform = (assetId, point) => model.snapTransform(assetId, point, assetCatalog);
  transformAtPoint = (assetId, point) => model.transformAtPoint(assetId, point, assetCatalog);
  validateFloorDocument = document => model.validateFloorDocument(document, assetCatalog);
  const renderer = modelId === generic.MODEL ? generic : towerRender;
  drawAsset = (context, artwork, assetId, transform, options = {}) =>
    renderer.drawAsset(context, artwork, assetId, transform, { ...options, assetCatalog });
  drawDesign = (context, artwork, design, options = {}) =>
    renderer.drawDesign(context, artwork, design, { ...options, assetCatalog });
  state.assetCatalog = assetCatalog;
  state.importedAssets = assets.records;
  state.artwork = { ...state.artwork, imported: assets.images };
}

function applyDesign(identity, payload, design, assets, sectionData) {
  const previous = { ...state, scene: { ...state.scene } };
  try {
    installDesign(identity, payload, design, assets, sectionData);
  } catch (error) {
    Object.assign(state, previous);
    state.scene.document = null;
    state.hierarchyKey = "";
    if (previous.document) {
      activateAssetCatalog(previous.model, {
        catalog: previous.assetCatalog,
        records: previous.importedAssets,
        images: previous.artwork.imported ?? {}
      });
      try {
        updateDesignChrome(previous.loadedPayload);
        configurePalette();
        refreshChrome();
      } catch (recoveryError) {
        throw new Error(`${error.message} Restoring the editor view also failed: ${recoveryError.message}`);
      }
    }
    throw error;
  }
}

function updateDesignChrome(payload) {
  const { identity, document: design } = state;
  const migration = describeMigrations(payload.migrations);
  $("#migration-notice").hidden = !migration;
  $("#migration-history").open = Boolean(migration?.error);
  if (migration) {
    $("#migration-text").textContent = migration.text;
    $("#migration-notice").classList.toggle("error", migration.error);
  }
  $("#project-name").textContent = payload.project
    ? payload.project.name === design.name ? payload.project.name : `${payload.project.name} · ${design.name}`
    : identity.projectId === ASTRAEUM_PROJECT_ID && identity.mapId === ASTRAEUM_FLOOR_1_MAP_ID && design.name === "Damp Corridors"
      ? "Astraeum Tower · Floor 1" : `${identity.projectId} · ${identity.mapId} · ${design.name}`;
  $("#project-name").title = payload.project ? `Author/credits: ${payload.project.author}\n${identity.projectId} / ${identity.mapId}\n${state.model}` : state.model;
  document.title = `Web Studio - ${$("#project-name").textContent}`;
  canvas.setAttribute("aria-label", `${$("#project-name").textContent} map editor`);
  $("#palette-credit").textContent = state.model === generic.MODEL
    ? `Built-in generic shapes${state.importedAssets.length ? ` · ${state.importedAssets.length} imported images` : ""}`
    : `Floor 1 artwork by Anh Nguyen (PixelLab)${state.importedAssets.length ? ` · ${state.importedAssets.length} imported images` : ""}`;
}

function updateSectionPicker(disabled = false) {
  const select = $("#section-select");
  const keys = state.sections.map(section => section.sectionId).join("|");
  if (select.dataset.sections !== keys) {
    select.replaceChildren(...state.sections.map((section, index) =>
      new Option(`Section ${index + 1}${section.mapId === state.identity.mapId ? " (original)" : ""}`, section.sectionId)));
    select.dataset.sections = keys;
  }
  select.value = state.activeSectionId ?? "";
  const selected = activeSection();
  for (const button of $("#section-placement").querySelectorAll("[data-direction]")) {
    const direction = SECTION_DIRECTIONS[button.dataset.direction];
    let reason = !selected ? "Select an existing section first."
      : state.sections.length >= 16 ? "This level reached the 16-section limit." : "";
    if (selected && !reason) {
      const gridX = selected.gridX + direction.x, gridY = selected.gridY + direction.y;
      if (state.sections.some(section => section.gridX === gridX && section.gridY === gridY)) {
        reason = "Occupied by an existing section.";
      } else {
        try { sectionOrigin(gridX, gridY); }
        catch (error) { reason = error.message; }
      }
    }
    button.disabled = disabled || Boolean(reason);
    if (reason && state.sectionPlacementDirection === button.dataset.direction) state.sectionPlacementDirection = null;
    button.setAttribute("aria-pressed", String(state.sectionPlacementDirection === button.dataset.direction));
    button.title = reason || `Add an empty section to the ${button.dataset.direction}.`;
    button.textContent = `${button.dataset.direction[0].toUpperCase()}${button.dataset.direction.slice(1)}${reason.startsWith("Occupied") ? " (occupied)" : ""}`;
  }
  const direction = SECTION_DIRECTIONS[state.sectionPlacementDirection];
  $("#section-confirm").disabled = disabled || !direction;
  $("#section-placement-preview").textContent = direction && selected
    ? `Add an empty section ${state.sectionPlacementDirection} at (${selected.gridX + direction.x}, ${selected.gridY + direction.y})?`
    : "Select an available side. Nothing is created until you confirm.";
}

function sectionRemovalProblem(section) {
  if (!section || state.sections.length <= 1) return "A level must retain at least one section.";
  if (section.isNew && state.pendingSectionSave?.sections.some(item => item.sectionId === section.sectionId)) {
    return "Retry the pending save before removing this newly added section.";
  }
  if (!section.isNew && state.archivedSections.length >= 16) {
    return "The level has reached its 16-section retained archive limit.";
  }
  if (!levelBoundary()) return "";
  try {
    validatePlayableBoundaryForSections(levelBoundary(),
      state.sections.filter(item => item.sectionId !== section.sectionId));
    return "";
  } catch (error) {
    return `The custom boundary includes this section. Edit or reset the boundary before removal; it will not be reshaped. (${error.message})`;
  }
}

function closeSectionRemoval() {
  state.sectionRemovalId = null;
  $("#section-removal").hidden = true;
}

function showSectionRemoval() {
  const section = activeSection();
  if (!section || state.sections.length <= 1) return;
  state.sectionRemovalId = section.sectionId;
  $("#section-placement").hidden = true;
  state.sectionPlacementDirection = null;
  $("#section-removal").hidden = false;
  updateSectionRemoval();
  refreshChrome({ structure: false });
  (sectionRemovalProblem(section) ? $("#section-remove-cancel") : $("#section-remove-confirm")).focus();
}

function updateSectionRemoval() {
  const section = activeSection();
  if (!section || section.sectionId !== state.sectionRemovalId) {
    closeSectionRemoval();
    return;
  }
  const starts = section.document.objects.filter(object =>
    ["spawn-aries", "generic-player", "generic-player-2"].includes(object.assetId)).length;
  const otherSpawns = section.document.objects.filter(object => object.type === "spawn").length - starts;
  $("#section-removal-details").textContent =
    `Section ${state.sections.indexOf(section) + 1}: ${section.document.name} — position (${section.gridX}, ${section.gridY}), ${section.document.objects.length} object(s).`;
  const problem = sectionRemovalProblem(section);
  $("#section-removal-warning").textContent = [
    starts ? `This section contains ${starts} player start(s); they will not be moved.` : "",
    otherSpawns ? `This section also contains ${otherSpawns} other spawn(s).` : "",
    problem || (levelBoundary() ? "A custom boundary is present and will be preserved unchanged." : ""),
    section.isNew
      ? "Removal is undoable. Save to persist the current draft."
      : "Removal is undoable. Save to persist it; the removed content is retained."
  ].filter(Boolean).join(" ");
}

function removeSection() {
  const section = activeSection();
  if (!section || state.sectionRemovalId !== section.sectionId || state.saving || state.switching ||
      state.creating || state.levelBusy || isPlaying() || state.fillPreview || state.boundaryDraft || state.pointerMode) return;
  const problem = sectionRemovalProblem(section);
  if (problem) {
    $("#section-removal-warning").textContent = problem;
    return;
  }
  const previous = { sections: [...state.sections], archivedSections: [...state.archivedSections],
    undo: [...state.undo], redo: [...state.redo], selection: [...state.selectedIds] };
  const removeNewSection = Boolean(section.isNew);
  state.undo.push({ documents: allSections().map(item => ({ sectionId: item.sectionId, document: item.document })),
    selection: [...state.selectedIds], sectionId: section.sectionId,
    membership: removeNewSection
      ? { kind: "draft-add", sectionId: section.sectionId, present: true, section }
      : { sectionId: section.sectionId, restore: true } });
  if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
  state.redo.length = 0;
  try {
    state.sections = state.sections.filter(item => item !== section);
    if (!removeNewSection) state.archivedSections.push(section);
    state.activeSectionId = state.sections[0].sectionId;
    state.document = activeSection().document;
    setSelection([]);
    state.scene.document = null;
    state.hierarchyKey = "";
    refreshChrome();
    closeSectionRemoval();
    setStatus("Section removed as one undoable edit. Save to persist; its content is retained.");
  } catch (error) {
    state.sections = previous.sections;
    state.archivedSections = previous.archivedSections;
    state.undo = previous.undo;
    state.redo = previous.redo;
    state.activeSectionId = section.sectionId;
    state.document = section.document;
    setSelection(previous.selection);
    state.scene.document = null;
    state.hierarchyKey = "";
    setStatus(`Section removal failed: ${error.message}`, true);
    refreshAfterOperation();
  }
}

function activateSection(section) {
  if (!section || section.sectionId === state.activeSectionId) return;
  if (activeSection()) activeSection().document = state.document;
  state.sectionPlacementDirection = null;
  closeSectionRemoval();
  state.activeSectionId = section.sectionId;
  state.document = section.document;
  state.preview = null;
  setSelection([]);
  state.scene.document = null;
  state.hierarchyKey = "";
  refreshChrome();
}

async function addSection(directionName) {
  if (!state.document || state.saving || state.switching || state.levelBusy || isPlaying()) return;
  const direction = SECTION_DIRECTIONS[directionName];
  try {
    if (state.fillPreview || state.boundaryDraft || state.pointerMode) throw new Error("Finish or cancel the current edit before adding a section.");
    if (state.pendingSectionSave) throw new Error("Retry the pending save before adding another section.");
    if (!direction || !activeSection()) throw new Error("Choose a side of an existing section.");
    const gridX = activeSection().gridX + direction.x, gridY = activeSection().gridY + direction.y;
    sectionOrigin(gridX, gridY);
    if (state.sections.some(section => section.gridX === gridX && section.gridY === gridY)) {
      throw new Error("That side is occupied by an existing section.");
    }
    const mapId = `map-${crypto.randomUUID()}`;
    const sectionId = `section-${crypto.randomUUID()}`;
    const name = `${activeSection().document.name} section`.slice(0, 64);
    const document = state.model === generic.MODEL
      ? generic.createDocument(mapId, name) : towerProject.createBlankDocument(mapId, name);
    document.objects = [];
    const section = { sectionId, mapId, gridX, gridY, revision: 0, document,
      savedJson: "", savedArchived: false, isNew: true };
    state.undo.push({ documents: allSections().map(item => ({ sectionId: item.sectionId, document: item.document })),
      selection: [...state.selectedIds], sectionId: state.activeSectionId,
      membership: { kind: "draft-add", sectionId, present: false, section } });
    if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
    state.redo.length = 0;
    state.sections.push(section);
    state.sections.sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX);
    state.document = activeSection().document;
    $("#section-placement").hidden = true;
    state.sectionPlacementDirection = null;
    $("#section-status").textContent = `Added an empty section to the ${directionName} as an unsaved draft. Save to persist. Pan and zoom are unchanged.`;
    $("#section-status").classList.remove("error");
  } catch (error) {
    $("#section-status").textContent = error.message;
    $("#section-status").classList.add("error");
  } finally {
    refreshAfterOperation();
  }
}

function installDesign(identity, payload, design, assets, sectionData) {
  state.model = payload.model ?? ASTRAEUM_MODEL;
  activateAssetCatalog(state.model, assets);
  state.layers = loadLayerPrefs(state.model);
  state.placeAssetId = null;
  state.paletteDrag = null;
  state.pointerMode = null;
  state.pointerStart = null;
  state.spaceDown = false;
  document.body.classList.remove("dragging-asset");
  state.scene.document = null;
  const migration = describeMigrations(payload.migrations);
  state.identity = identity;
  state.loadedPayload = payload;
  state.persisted = Boolean(payload.document);
  state.levels = [];
  state.startingMapId = null;
  state.sections = sectionData.sections;
  state.archivedSections = sectionData.archivedSections ?? [];
  state.pendingSectionSave = null;
  state.saveError = null;
  state.fillPreview = null;
  state.sectionPlacementDirection = null;
  closeSectionRemoval();
  state.boundaryDraft = null;
  state.boundaryMode = "grid";
  state.fillSettings = { gapX: 0, gapY: 0, overlap: "skip", borderAssetId: null, collision: false };
  $("#section-placement").hidden = true;
  $("#section-status").textContent = "";
  $("#section-status").classList.remove("error");
  for (const section of state.sections) {
    if (typeof section.savedJson !== "string") section.savedJson = JSON.stringify(section.document);
  }
  state.sectionRevision = sectionData.revision;
  state.activeSectionId = state.sections.find(section => section.mapId === identity.mapId)?.sectionId ??
    state.sections[0]?.sectionId;
  state.document = state.sections.find(section => section.sectionId === state.activeSectionId)?.document ?? design;
  state.sectionBaseline = JSON.stringify(sectionDocuments());
  state.savedJson = JSON.stringify(state.document);
  setSelection([]);
  state.undo = [];
  state.redo = [];
  state.tool = "select";
  state.preview = null;
  state.hierarchyKey = "";
  $("#play-error").hidden = true;
  studio.dataset.playState = "idle";
  updateDesignChrome(payload);
  configurePalette();
  centerCamera();
  updateSectionPicker();
  refreshChrome();
  setStatus(payload.document
    ? migration && !migration.error && payload.migrations[0].createdAt && Date.now() - Date.parse(payload.migrations[0].createdAt) < 60_000
      ? "Reopened Floor 1 — upgraded to the object format (see Inspector)."
      : "Reopened the locally saved design."
    : "Opened the original Floor 1 map (not yet saved).");
  refreshLevels().catch(error => {
    $("#level-message").textContent = `Could not load levels: ${error.message}`;
  });
}

async function switchToSelected(saveFirst = false) {
  if (state.switching || !state.openSelection) return;
  const { projectId, mapId, canAdopt } = state.openSelection;
  const identity = { projectId, mapId };
  try {
    state.switching = true;
    $("#open-dialog").querySelectorAll("button, input").forEach(element => { element.disabled = true; });
    refreshChrome({ structure: false });
    if (saveFirst && !(await save())) throw new Error("Could not save the current map; it remains open.");
    if (canAdopt) {
      const response = await fetch(`${mapUrl(identity)}/model/${ASTRAEUM_MODEL}`, { method: "POST" });
      const result = await response.json();
      if (!response.ok || result.projectId !== identity.projectId || result.mapId !== identity.mapId ||
          result.model !== ASTRAEUM_MODEL) {
        throw new Error(result.error ?? "Could not assign the Astraeum model.");
      }
    }
    const { payload, document: design, assets, sectionData } = await fetchDesign(identity);
    applyDesign(identity, payload, design, assets, sectionData);
    $("#open-dialog").close();
  } catch (error) {
    openMessage(`Could not open map: ${error.message}`, true);
  } finally {
    state.switching = false;
    $("#open-dialog").querySelectorAll("button").forEach(element => { element.disabled = false; });
    $("#open-list").querySelectorAll("input").forEach(element => {
      element.disabled = element.closest(".unsupported") !== null;
    });
    $("#open-selected").disabled = !state.openSelection;
    refreshAfterOperation();
  }
}

async function openFloor() {
  state.artwork = await towerRender.loadArtwork();
  configurePalette();
  configurePaletteView();
  configureResolveActions();
  configureEvents();
  await nextFrame();
  resize();
  refreshChrome();
  if (import.meta.env?.DEV) {
    window.__studioTest = Object.freeze({
      document: () => structuredClone(state.document),
      identity: () => ({ ...state.identity }),
      sections: () => structuredClone(state.sections.map(({ sectionId, mapId, gridX, gridY, revision, document }) =>
        ({ sectionId, mapId, gridX, gridY, revision, document }))),
      boundary: () => structuredClone(levelBoundary()),
      worldToClient(x, y) {
        const rect = canvas.getBoundingClientRect();
        return { x: rect.left + (x - state.cameraX) * state.zoom, y: rect.top + (y - state.cameraY) * state.zoom };
      },
      view: () => ({ zoom: state.zoom, cameraX: state.cameraX, cameraY: state.cameraY }),
      selection: () => ({ sectionId: state.activeSectionId, ids: [...state.selectedIds] }),
      setView(view) {
        Object.assign(state, view);
        render();
      }
    });
  }
  const { payload, document: design, assets, sectionData } = await fetchDesign(state.identity, true);
  applyDesign(state.identity, payload, design, assets, sectionData);
}

openFloor().catch(error => {
  $("#save-state").textContent = "Not loaded";
  $("#save-state").className = "save-state dirty";
  setStatus(`Could not open Floor 1: ${error.message}`, true);
});
