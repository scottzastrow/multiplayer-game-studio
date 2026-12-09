import { studioFetch } from "./studio-fetch.js";
import { createLocalGame } from "@multiplayer-game/local-preview";
import {
  ART,
  W,
  H,
  BOX_W,
  BOX_H,
  originalArena,
  validateArena,
  arenaMap,
  ID
} from "../../games/skyriders/src/arena.js";
import { simulation } from "../../games/skyriders/src/simulation.js";
import { painter } from "../../games/skyriders/src/draw.js";
import { flightModule } from "../../games/skyriders/src/module.js";
import { controls, loadArt } from "../../games/skyriders/src/skin.js";

import { platformSpan } from "../extensions/platform-span.js";
import { drawColliderBox } from "./collider-preview.js";
import { renderLayers } from "./layers.js";
import { colliderDragMode } from "../imported-collision.js";
import fields from "./skyriders-fields.html?raw";
import "./skyriders-editor.css";

const urls = import.meta.glob("../../games/skyriders/assets/*.png", {
  eager: true,
  query: "?url",
  import: "default"
});
const $ = (id) => document.getElementById(id);
const canvas = $("map-canvas"),
  ctx = canvas.getContext("2d");
const view = $("editor-view"),
  hint = view.querySelector(".viewport-hint");
const tool = $("editor-tool");
const playerDialog = $("player-settings-dialog"),
  exportDialog = $("export-dialog");
const layers = [
  { id: "ledges", name: "Ledges" },
  { id: "players", name: "Player spawns" }
];
const prefs = { ledges: { visible: true, locked: false }, players: { visible: true, locked: false } };
const editable = (key) => prefs[key].visible && !prefs[key].locked;
const layerOf = (id) => (id > 0 ? "ledges" : "players");
const canEdit = () => editable(layerOf(selection));
function button(id, label, style = "secondary") {
  const el = document.createElement("button");
  el.type = "button";
  el.id = id;
  el.textContent = label;
  el.className = "button " + style;
  return el;
}

function mountFields() {
  document.body.classList.add("skyriders");
  $("studio").dataset.model = "skyriders";
  $("project-name").textContent = "Astraeum Skyriders";
  $("status").textContent = "Opening Skyriders…";
  $("status").classList.remove("error");
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute("aria-label", "Skyriders map editor");
  const template = document.createElement("template");
  template.innerHTML = fields;
  const part = (id) => template.content.querySelector("#sky-" + id).content;
  document.querySelector(".hierarchy section").replaceChildren(part("level"));
  const panel = document.querySelector(".inspector");
  panel.replaceChildren(panel.querySelector(".panel-title"), $("save-error"), part("inspector"));
  playerDialog.replaceChildren(
    $("player-settings-title"),
    part("rules"),
    $("player-settings-close").parentElement
  );
  document.body.append(part("dialogs"));
  $("player-settings").disabled = true;
  $("player-settings").onclick = () => playerDialog.showModal();
  $("player-settings-close").onclick = () => playerDialog.close();
  $("count").onchange = updatePlayerSummary;
  $("stop").before(button("pause", "Pause"));
  $("pause").hidden = true;
  $("export-game").title = "Export or publish your saved copy";
  $("export-dialog-title").textContent = "Export Game";
  $("export-form").querySelector("p").textContent =
    "Export the saved level, player settings and 16 PNGs. Increase the version after making changes.";
  $("export-form").querySelector(".export-fields + p").textContent =
    "The project name and original credits go with every version.";
  $("export-project").readOnly = $("export-author").readOnly = true;
  $("export-submit").before(button("publish", "Publish to Engine"));
  $("export-cancel").onclick = () => exportDialog.close();
  $("export-form").onsubmit = (e) => {
    e.preventDefault();
    release(false);
  };
  $("export-game").onclick = () => {
    $("export-project").value = project.name;
    $("export-author").value = "Anh Nguyen" + (project.credit ? " · " + project.credit : "");
    $("export-message").textContent = "";
    exportDialog.showModal();
  };
  tool.replaceChildren(new Option("Select", "select"), new Option("Paint ledges", "paint"),
    new Option("Tile Paint", "tile-paint"));
  tool.removeAttribute("aria-describedby");
  tool.onchange = () => {
    canvas.classList.toggle("selecting", tool.value === "select");
    refresh();
  };
  $("snap-grid").parentElement.title = "Snap movement and ledge edges to 8 px. Turn off for pixel placement.";
  $("show-grid").onchange = paint;
  $("palette-credit").textContent = "Skyriders · 16 PNGs by Anh Nguyen";
  $("import-assets").title = "Choose an existing artwork slot to replace with a PNG";
  $("import-assets").onclick = () => $("replace").click();
  $("delete-asset").remove();
  $("play").disabled = $("undo").disabled = $("redo").disabled = true;
  $("player-settings").setAttribute("aria-label", "Player Settings");
  $("build-capacity").hidden = false;
  $("build-capacity-meter").max = 31;
}
mountFields();
function updatePlayerSummary() {
  $("player-mode-summary").textContent = $("count").selectedOptions[0].textContent;
}
const reportFailure = (message) => {
  $("save-error").hidden = !message;
  $("save-error").textContent = message;
  if (message) document.querySelector(".inspector").scrollTop = 0;
  if (exportDialog.open) {
    $("export-message").classList.toggle("error", !!message);
    $("export-message").textContent = message;
  }
};
let zoom,
  offsetX = 0,
  offsetY = 0,
  pan,
  space = false;
function layout() {
  const scale = game
    ? Math.min(view.clientWidth / W, view.clientHeight / H)
    : (zoom ?? Math.max(0.1, Math.min(1, (view.clientWidth - 28) / W, (view.clientHeight - 88) / H)));
  const width = W * scale,
    height = H * scale;
  offsetX = clamp(offsetX, -(view.clientWidth + width) / 2 + 64, (view.clientWidth + width) / 2 - 64);
  offsetY = clamp(offsetY, -(view.clientHeight + height) / 2 + 64, (view.clientHeight + height) / 2 - 64);
  Object.assign(canvas.style, {
    width: width + "px",
    height: height + "px",
    left: (view.clientWidth - width) / 2 + (game ? 0 : offsetX) + "px",
    top: (view.clientHeight - height) / 2 + (game ? 0 : offsetY) + "px"
  });
  $("zoom-label").textContent = Math.round(100 * scale) + "%";
  return scale;
}
function magnify(factor, event) {
  if (game || drag || pan) return;
  const was = layout(),
    r = view.getBoundingClientRect();
  zoom = clamp(was * factor, 0.1, 5);
  const dx = event ? event.clientX - r.left - r.width / 2 : 0,
    dy = event ? event.clientY - r.top - r.height / 2 : 0;
  offsetX = dx + ((offsetX - dx) * zoom) / was;
  offsetY = dy + ((offsetY - dy) * zoom) / was;
  layout();
}
$("zoom-in").onclick = () => magnify(1.2);
$("zoom-out").onclick = () => magnify(1 / 1.2);
$("zoom-label").title = "Double-click to fit the level";
$("zoom-label").ondblclick = () => {
  zoom = undefined;
  offsetX = offsetY = 0;
  layout();
};
view.onwheel = (e) => {
  if (!e.ctrlKey) {
    e.preventDefault();
    magnify(e.deltaY > 0 ? 1 / 1.12 : 1.12, e);
  }
};
view.addEventListener(
  "pointerdown",
  (e) => {
    if (game || drag || pan || !(e.button === 1 || (space && e.button === 0))) return;
    e.preventDefault();
    e.stopPropagation();
    pan = { id: e.pointerId, x: e.clientX - offsetX, y: e.clientY - offsetY };
    view.setPointerCapture(e.pointerId);
  },
  true
);
view.onpointermove = (e) => {
  if (pan?.id !== e.pointerId) return;
  offsetX = e.clientX - pan.x;
  offsetY = e.clientY - pan.y;
  layout();
};
view.onlostpointercapture = (e) => {
  if (e.pointerId === pan?.id) pan = null;
};
window.addEventListener("keyup", (e) => {
  if (e.code === "Space") space = false;
});
window.addEventListener("blur", () => {
  space = false;
  pan = null;
});
const defaults = originalArena();
const scene = simulation(defaults, 2, () => 0.4).game;
const rules = ["forwardSpeed", "lives", "waveCap", "gravity", "flapPower", "respawnTicks", "shieldTicks"];
const undo = [],
  redo = [];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
let project,
  arena,
  revision,
  saved,
  draw,
  selection = 1,
  busy = false,
  drag,
  game,
  detach,
  paused,
  frame;
let originals,
  art = {},
  savedArt = art,
  activeAsset = "stone",
  lastSelection;
const images = new WeakMap();
export const dirty = () => arena && (art !== savedArt || JSON.stringify(arena) !== saved);
const assetName = (id) =>
  id
    .replace(/^(dragon|rider)-/, "")
    .replace("-", " ")
    .replace(/^./, (c) => c.toUpperCase());
const assetURL = (png) => "data:image/png;base64," + png;
function showArt() {
  const current = { ...originals };
  for (const [id, value] of Object.entries(art)) current[id] = images.get(value);
  draw = painter(ctx, current);
  for (const id of ART) {
    const button = $("slot-" + id);
    button.classList.toggle("active", id === activeAsset);
    button.setAttribute("aria-pressed", String(id === activeAsset));
    if (button.firstChild.src !== current[id].src) button.firstChild.src = current[id].src;
  }
  for (const button of $("asset-list").querySelectorAll("[data-image]")) {
    button.firstChild.src = current[button.dataset.image].src;
  }
  const img = current[activeAsset];
  $("asset-info").textContent =
    assetName(activeAsset) +
    " · " +
    img.naturalWidth +
    " × " +
    img.naturalHeight +
    " · " +
    (art[activeAsset]?.author ?? "Anh Nguyen");
  $("download").href = img.src;
  $("download").download = activeAsset + ".png";
  $("reset-art").disabled = !art[activeAsset];
}
function setupGallery() {
  const groups = new Map();
  function card(group, id, title, help) {
    if (!groups.has(group)) {
      const row = document.createElement("div"),
        label = document.createElement("span");
      row.className = "asset-group";
      label.className = "asset-group-title";
      label.textContent = group;
      row.append(label);
      $("asset-list").append(row);
      groups.set(group, row);
    }
    const b = button("slot-" + id, ""),
      thumb = new Image(),
      copy = document.createElement("span");
    b.className = "asset-card";
    b.dataset.assetId = id;
    thumb.alt = "";
    thumb.className = "asset-thumb" + (id.startsWith("dragon-") ? " strip" : "");
    thumb.draggable = false;
    copy.className = "asset-copy";
    const heading = document.createElement("strong"),
      desc = document.createElement("small");
    heading.textContent = title;
    desc.textContent = help;
    copy.append(heading, desc);
    b.append(thumb, copy);
    groups.get(group).append(b);
    return b;
  }
  const entries = [
    ["ledge", "Ledge", "stone", "Drag to place"],
    ["aries", "Aries start", "rider-aries", "Move Player 1"],
    ["leo", "Leo start", "rider-leo", "Move Player 2"],
    ["portal", "Rune portal", "rune", "Drop on a ledge"],
    ["light", "Candle", "candle", "Drop on a ledge"]
  ];
  for (const [id, title, image, help] of entries) {
    const b = card("Objects", id, title, help);
    b.dataset.image = image;
    b.draggable = true;
    b.ondragstart = (e) => e.dataTransfer.setData("application/x-studio-skyriders", id);
    b.onclick = () => {
      if (id === "ledge") $("add").click();
      else if (id === "aries" || id === "leo") select(id === "aries" ? -1 : -2);
      else if (selection > 0) attach(id, selection, current().x + current().w / 2);
      else err(new Error("Select a ledge first or drag this item onto a ledge."));
    };
  }
  for (const id of ART) {
    const group = id.startsWith("dragon-") ? "Dragons" : id.startsWith("rider-") ? "Riders" : "Scenery";
    const b = card(group, id, assetName(id), id.startsWith("dragon-") ? "9 frames" : "PNG");
    b.title = "Inspect or replace " + id + ".png";
    b.onclick = () => {
      activeAsset = id;
      showArt();
      $("artwork").scrollIntoView({ block: "nearest" });
    };
  }
}
function select(id) {
  if (!editable(layerOf(id))) return err(new Error("Show and unlock the target layer first."));
  if (busy || game || drag) return;
  tool.value = "select";
  canvas.classList.add("selecting");
  selection = id;
  refresh();
  canvas.focus();
}
function updateTree() {
  const tree = $("object-tree");
  const expanded = new Map([...tree.children].map((group) => [group.dataset.layer, group.open]));
  tree.replaceChildren();
  const ids = { ledges: arena.ledges.slice(1).map((_, i) => i + 1), players: [-1, -2] };
  $("object-count").textContent = ids.ledges.length + 2;
  renderLayers(document, layers, prefs, { ledges: ids.ledges.length, players: 2 }, refresh);
  for (const layer of layers) {
    const group = document.createElement("details"),
      title = document.createElement("summary");
    group.className = "tree-group";
    group.dataset.layer = layer.id;
    group.open = expanded.get(layer.id) ?? true;
    title.textContent = layer.name + " (" + ids[layer.id].length + ")";
    group.append(title);
    for (const id of ids[layer.id]) {
      const row = button("row-" + id, name(id));
      row.className = "tree-item" + (selection === id && canEdit() ? " selected" : "");
      row.setAttribute("role", "treeitem");
      row.setAttribute("aria-selected", String(selection === id && canEdit()));
      row.disabled = !editable(layer.id) || busy || !!game;
      row.onclick = () => select(id);
      group.append(row);
    }
    tree.append(group);
  }
}
$("levelName").onchange = (e) =>
  change(() => {
    arena.levelName = e.target.value.trim() || "Tower sky";
  });
$("forwardSpeed").oninput = (e) => {
  $("speed-value").textContent = e.target.value + "%";
};
$("reset-art").onclick = () =>
  change(() => {
    art = { ...art };
    delete art[activeAsset];
    showArt();
  });
$("replace").onclick = () => {
  $("art-form").reset();
  $("art-target").replaceChildren(...ART.map((id) => new Option(assetName(id), id, false, id === activeAsset)));
  describeTarget();
  $("art-dialog").showModal();
};
$("art-target").onchange = describeTarget;
function describeTarget() {
  const id = $("art-target").value,
    img = originals[id];
  $("art-file").value = "";
  $("replace-title").textContent = "Replace " + assetName(id);
  $("dimensions").textContent =
    "Use a " +
    img.naturalWidth +
    " × " +
    img.naturalHeight +
    " PNG" +
    (id.startsWith("dragon-") ? " with nine equal frames in one row." : ".");
  $("art-author").value = art[id]?.author ?? project.credit ?? "";
  $("art-error").textContent = "";
}
$("cancel-art").onclick = () => $("art-dialog").close();
$("art-form").onsubmit = async (e) => {
  e.preventDefault();
  const id = $("art-target").value,
    file = $("art-file").files[0],
    author = $("art-author").value.trim();
  const submit = e.submitter;
  submit.disabled = true;
  try {
    if (!author) throw new Error("Enter the artist credit.");
    if (!file || file.type !== "image/png" || file.size > 4194304) throw new Error("Select a PNG up to 4 MB.");
    const png = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const img = new Image();
    img.src = assetURL(png);
    await img.decode();
    if (img.naturalWidth !== originals[id].naturalWidth || img.naturalHeight !== originals[id].naturalHeight)
      throw new Error($("dimensions").textContent);
    if (!$("art-dialog").open || id !== $("art-target").value || file !== $("art-file").files[0]) return;
    activeAsset = id;
    const value = { png, author };
    images.set(value, img);
    change(() => {
      art = { ...art, [id]: value };
      showArt();
    });
    $("art-dialog").close();
  } catch (e) {
    $("art-error").textContent = e.message;
  } finally {
    submit.disabled = false;
  }
};
function err(e) {
  $("status").textContent = e?.message ?? "";
  $("status").classList.toggle("error", !!e);
}
const name = (i) => (i === -1 ? "Aries start" : i === -2 ? "Leo start" : "Ledge " + i);
const current = () => (selection > 0 ? arena.ledges[selection] : arena.starts[-selection - 1]);
const bounds = () =>
  selection > 0 ? current() : { x: current()[0], y: current()[1] - BOX_H, w: BOX_W, h: BOX_H };
function paint() {
  if (game || !arena) return;
  scene.players.forEach((p, i) =>
    Object.assign(p, { x: arena.starts[i][0], y: arena.starts[i][1] - BOX_H, shield: 0 })
  );
  const preview = drag?.preview;
  const visible = prefs.ledges.visible ? arena : { ...arena, ledges: arena.ledges.slice(0, 1) };
  draw(
    preview ? { ...visible, ledges: [...visible.ledges, preview] } : visible,
    prefs.players.visible ? scene : { ...scene, players: [] },
    true
  );
  ctx.save();
  if ($("show-grid").checked) {
    ctx.fillStyle = "rgba(190,210,255,.095)";
    for (let x = 0; x < W; x += 32) ctx.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 32) ctx.fillRect(0, y, W, 1);
  }
  if (preview || (canEdit() && selection > 0)) {
    const { x, y, w, h } = preview ?? bounds();
    drawColliderBox(ctx, { x, y, width: w, height: h }, {
      selected: !preview, zoom: canvas.getBoundingClientRect().width / W || 1
    });
  } else if (canEdit()) {
    const { x, y, w, h } = bounds();
    ctx.strokeStyle = "#ffcf59";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}
function refresh() {
  const locked = !!game || busy;
  if (selection >= arena.ledges.length) selection = 1;
  const platform = selection > 0,
    item = current();
  if (lastSelection !== selection) {
    activeAsset = platform ? "stone" : selection === -1 ? "rider-aries" : "rider-leo";
    lastSelection = selection;
    showArt();
  }
  document.body.classList.toggle("is-playing", !!game);
  $("studio").dataset.playState = game ? "playing" : "idle";
  $("inspector").disabled = locked || !canEdit();
  $("rules").disabled = $("artwork").disabled = tool.disabled = locked;
  for (const id of [
    "count",
    "levelName",
    "waveCap",
    "copy",
    "player-settings",
    "export-version",
    "import-assets",
    "restore",
    "open-game",
    "new-game"
  ]) {
    $(id).disabled = locked;
  }
  $("asset-list").inert = locked;
  $("layer-list").inert = locked;
  $("levelName").value = arena.levelName ?? "Tower sky";
  canvas.dataset.objectCount = String(arena.ledges.length + 1);
  $("speed-value").textContent = (arena.forwardSpeed ?? 100) + "%";
  $("save").disabled = locked || (!!project.id && !dirty());
  $("copy").hidden = !project.id;
  $("save").textContent = project.id ? "Save Level" : "Save a copy";
  $("publish").disabled =
    $("export-submit").disabled =
    $("export-game").disabled =
      locked || dirty() || !project.id;
  $("export-game").title = !project.id
    ? "Save a private copy to export or publish."
    : dirty()
      ? "Save this level before exporting."
      : "Export your saved level";
  $("undo").disabled = locked || !undo.length;
  $("redo").disabled = locked || !redo.length;
  $("add").disabled = locked || !editable("ledges") || arena.ledges.length >= 32;
  $("duplicate-selection").disabled = $("add").disabled || !platform;
  $("play").disabled = busy;
  $("stop").hidden = $("pause").hidden = !game;
  $("pause").textContent = paused ? "Resume" : "Pause";
  $("save-state").textContent = busy ? "Working…" : dirty() ? "Unsaved" : project.id ? "Saved" : "Sample";
  $("save-state").className = "save-state " + (dirty() ? "dirty" : "saved");
  hint.textContent = game
    ? "A / D move · W flaps · P pauses · R restarts" +
      ($("count").value === "2" ? " · P2 uses the arrow keys" : "")
    : tool.value === "paint"
      ? "Click to place a ledge · Escape returns to Select"
      : tool.value === "tile-paint"
        ? "Drag left or right to lay stone with one collider · Escape cancels a drag or returns to Select"
        : "Drag to move · Pull edges or corners to resize · Middle/Space-drag pans · Arrows nudge 1 px";
  updatePlayerSummary();
  updateTree();
  $("object-heading").textContent = name(selection);
  $("platform").hidden = !platform;
  $("note").textContent = !canEdit()
    ? "Show and unlock this layer to edit it."
    : platform
      ? "One collider follows the stone. Drag sides or corners to resize both."
      : "X is the left edge. Feet Y is measured from the top.";
  $("yLabel").querySelector("span").textContent = platform ? "Y" : "Feet Y";
  $("x").value = platform ? item.x : item[0];
  $("y").value = platform ? item.y : item[1];
  if (platform) {
    $("w").value = item.w;
    $("h").value = item.h;
    $("portal").checked = item.rune !== null;
    $("candles").value = item.candles.length;
    $("remove").disabled = arena.ledges.length <= 2;
  }
  for (const k of rules) $(k).value = (arena[k] ?? 100) / (k.endsWith("Ticks") ? 60 : 1);
  const meter = $("build-capacity-meter");
  meter.value = arena.ledges.length - 1;
  meter.title = $("build-capacity-status").textContent = meter.value + " of 31 ledges";
  try {
    validateArena(arena);
    err();
  } catch (e) {
    err(e);
    $("copy").disabled = $("save").disabled = $("play").disabled = true;
  }
  layout();
  paint();
}
const snapshot = () => ({ data: structuredClone(arena), selection, art });
function change(fn, prior = snapshot()) {
  fn();
  if (prior.art !== art || JSON.stringify(prior.data) !== JSON.stringify(arena)) {
    undo.push(prior);
    if (undo.length > 100) undo.shift();
    redo.length = 0;
  }
  refresh();
}
function restore(from, to) {
  if (!from.length || busy || game || drag) return;
  to.push(snapshot());
  const prev = from.pop();
  arena = prev.data;
  selection = prev.selection;
  art = prev.art;
  showArt();
  refresh();
}
$("undo").onclick = () => restore(undo, redo);
$("redo").onclick = () => restore(redo, undo);
$("restore").onclick = () => {
  if (confirm("Reset this level and its rules to the original layout? Your PNG replacements will stay.")) {
    change(() => {
      arena = originalArena();
      selection = 1;
    });
  }
};
$("remove").onclick = () =>
  change(() => {
    arena.ledges.splice(selection, 1);
    selection = 1;
  });
function insert(ledge) {
  if ($("add").disabled) return false;
  try {
    validateArena({ ...arena, ledges: [...arena.ledges, ledge] });
  } catch (e) {
    err(e);
    return false;
  }
  change(() => {
    selection = arena.ledges.push(ledge) - 1;
  });
  return true;
}
function addFree(source) {
  for (let y = 80; y <= 500 - source.h; y += 8)
    for (let x = 0; x <= W - source.w; x += 8) {
      const ledge = { ...structuredClone(source), x, y };
      if (arena.ledges.some((l) => x < l.x + l.w && x + ledge.w > l.x && y < l.y + l.h && y + ledge.h > l.y))
        continue;
      if (insert(ledge)) return;
    }
  err(new Error("Check the level and clear space for another ledge."));
}
const newLedge = () => ({ w: 120, h: 18, candles: [], rune: null });
$("add").onclick = () => addFree(newLedge());
$("duplicate-selection").onclick = () => addFree(current());
const snap = (v) => ($("snap-grid").checked ? Math.round(v / 8) * 8 : Math.round(v));
function attach(id, i, x) {
  if (!editable("ledges")) return err(new Error("Show and unlock the Ledges layer first."));
  const ledge = arena.ledges[i];
  if (!ledge || i === 0) return err(new Error("Drop this item onto a floating ledge."));
  if (id === "light" && ledge.candles.length >= 4) return err(new Error("Each ledge holds up to four candles."));
  change(() => {
    selection = i;
    if (id === "portal") ledge.rune = clamp(Math.round(x - ledge.x), 20, ledge.w - 20);
    else ledge.candles.push(clamp(Math.round(x - ledge.x - 9), 0, ledge.w - 18));
  });
}
function drop(id, x, y) {
  const spawn = id === "aries" || id === "leo";
  if (!editable(spawn ? "players" : "ledges")) return err(new Error("Show and unlock the target layer first."));
  if (id === "ledge") {
    if ($("add").disabled) return err(new Error("The level has reached its ledge limit."));
    insert({ ...newLedge(), x: clamp(snap(x - 60), 0, W - 120), y: clamp(snap(y), 72, 482) });
  } else if (spawn) {
    change(() => {
      selection = id === "aries" ? -1 : -2;
      place(snap(x - BOX_W / 2), snap(y));
    });
  } else if (id === "light" || id === "portal") {
    const index = arena.ledges.findIndex(
      (l, i) => i > 0 && x >= l.x && x <= l.x + l.w && y >= l.y - 12 && y <= l.y + l.h
    );
    attach(id, index, x);
  }
}
const dragType = "application/x-studio-skyriders";
canvas.ondragover = (e) => {
  if (e.dataTransfer.types.includes(dragType)) e.preventDefault();
};
canvas.ondrop = (e) => {
  e.preventDefault();
  if (!busy && !game && !drag) drop(e.dataTransfer.getData(dragType), ...point(e));
};
function resize(item, width) {
  const scale = width / item.w;
  if (item.rune !== null) item.rune = clamp(Math.round(item.rune * scale), 20, width - 20);
  item.candles = item.candles.map((c) => clamp(Math.round(c * scale), 0, width - 18));
  item.w = width;
}
function place(x, y) {
  const item = current();
  if (selection > 0) {
    item.x = clamp(x, 0, W - item.w);
    item.y = clamp(y, 72, 500 - item.h);
  } else {
    item[0] = clamp(x, 0, W - BOX_W);
    item[1] = clamp(y, 72, 500);
  }
}
for (const k of ["x", "y", "w", "h", "candles", "portal", ...rules]) {
  $(k).onchange = (e) =>
    change(() => {
      const input = e.target;
      if (k !== "portal" && (input.value === "" || !input.validity.valid)) return;
      const n = input.valueAsNumber,
        item = current();
      if (rules.includes(k)) arena[k] = k.endsWith("Ticks") ? Math.round(n * 60) : n;
      else if (k === "w") resize(item, Math.min(n, W - item.x));
      else if (k === "h") item.h = Math.min(n, 500 - item.y);
      else if (k === "portal") item.rune = input.checked ? Math.round(item.w / 2) : null;
      else if (k === "candles")
        item.candles = Array.from({ length: n }, (_, i) => Math.round(((item.w - 18) * (i + 1)) / (n + 1)));
      else if (k === "x") place(n, Number($("y").value));
      else place(Number($("x").value), n);
    });
}
function point(e) {
  const r = canvas.getBoundingClientRect();
  return [Math.round(((e.clientX - r.left) * W) / r.width), Math.round(((e.clientY - r.top) * H) / r.height)];
}
function hit(x, y) {
  if (!canEdit() || selection < 0) return;
  const b = bounds(),
    tolerance = Math.min(b.h / 3, (6 * W) / canvas.getBoundingClientRect().width);
  return colliderDragMode({ x: b.x, y: b.y, width: b.w, height: b.h }, { x, y }, tolerance);
}
// Skyriders stores a ledge and its collision as the same rectangle. Keep a
// stroke out of the arena until insert() validates it and commits one edit.
function previewLedge(x) {
  const span = platformSpan(drag.anchor, x, {
    direction: x < drag.x ? -1 : 1, limit: W, minimum: 40, step: drag.step
  });
  drag.preview = span && { ...newLedge(), x: span.x, y: drag.y, w: span.width };
  hint.textContent = span
    ? "Stone ledge · " + span.width + " × " + drag.preview.h + " px · Release to place · Escape cancels"
    : "Drag toward the inside of the arena to fit a ledge.";
  try {
    if (drag.preview) validateArena({ ...arena, ledges: [...arena.ledges, drag.preview] });
    err();
  } catch (error) {
    err(error);
  }
  paint();
}
function cancelGesture() {
  const { id, prior } = drag;
  if (prior) arena = prior.data;
  drag = null;
  if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  refresh();
}
canvas.onpointerdown = (e) => {
  if (!arena || busy || game || drag || e.button !== 0) return;
  const [x, y] = point(e);
  canvas.focus();
  if (tool.value === "paint") return drop("ledge", x, y);
  if (tool.value === "tile-paint") {
    if (!editable("ledges")) return err(new Error("Show and unlock the ledges layer to paint."));
    if (arena.ledges.length >= 32) return err(new Error("The arena already has 31 ledges."));
    drag = { kind: "tile-paint", x, anchor: snap(x), y: clamp(snap(y), 72, 500 - newLedge().h),
      step: $("snap-grid").checked ? 8 : 1, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    previewLedge(x);
    return;
  }
  const mode = hit(x, y);
  if (mode?.kind !== "resize") {
    const hero = editable("players")
      ? arena.starts.findIndex(([u, v]) => x >= u && x <= u + BOX_W && y >= v - BOX_H && y <= v)
      : -1;
    const ledge = editable("ledges")
      ? arena.ledges.findIndex((l, i) => i > 0 && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h)
      : -1;
    if (hero === -1 && ledge === -1) return;
    selection = hero >= 0 ? -1 - hero : ledge;
  }
  drag = {
    x,
    y,
    edge: mode?.kind === "resize" ? mode.direction : null,
    box: bounds(),
    prior: snapshot(),
    id: e.pointerId
  };
  canvas.setPointerCapture(e.pointerId);
  refresh();
};
canvas.onpointermove = (e) => {
  if (!arena || busy || game || pan) return;
  const [x, y] = point(e);
  if (!drag) {
    const mode = hit(x, y),
      d = mode?.direction;
    canvas.style.cursor =
      tool.value !== "select"
        ? "crosshair"
        : !d
          ? ""
          : mode.kind === "move"
            ? "move"
            : (!d.x ? "ns" : !d.y ? "ew" : d.x === d.y ? "nwse" : "nesw") + "-resize";
    return;
  }
  if (drag.id !== e.pointerId) return;
  if (drag.kind === "tile-paint") return previewLedge(x);
  const { box, edge, prior } = drag,
    dx = x - drag.x,
    dy = y - drag.y;
  const move = (start, delta) => (delta ? snap(start + delta) : start);
  arena = structuredClone(prior.data);
  if (edge) {
    const item = current(),
      right = box.x + box.w,
      bottom = box.y + box.h;
    if (edge.x && dx) {
      const left = edge.x < 0;
      const span = platformSpan(left ? right : box.x, move(left ? box.x : right, dx), {
        direction: edge.x, limit: W, minimum: 40
      });
      if (span && span.width !== box.w) {
        item.x = span.x;
        resize(item, span.width);
      }
    }
    if (edge.y < 0) {
      item.y = clamp(move(box.y, dy), Math.max(72, bottom - 64), bottom - 8);
      item.h = bottom - item.y;
    }
    if (edge.y > 0) item.h = clamp(move(bottom, dy) - box.y, 8, Math.min(64, 500 - box.y));
  } else place(move(box.x, dx), move(box.y + (selection < 0 ? BOX_H : 0), dy));
  $("x").value = bounds().x;
  $("y").value = selection < 0 ? current()[1] : current().y;
  $("w").value = bounds().w;
  $("h").value = bounds().h;
  paint();
};
canvas.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return;
  if (drag.kind === "tile-paint") {
    previewLedge(point(e)[0]);
    const { preview } = drag;
    drag = null;
    refresh();
    if (preview) insert(preview);
    else err(new Error("Leave at least 40 px for the ledge inside the arena."));
    return;
  }
  const { prior, edge } = drag;
  drag = null;
  if (edge) {
    try {
      validateArena(arena);
    } catch (error) {
      arena = prior.data;
      refresh();
      err(error);
      return;
    }
  }
  change(() => {}, prior);
};
canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) cancelGesture();
};
async function request(method = "GET", data, exporting = false, id = null) {
  const suffix = exporting ? "/export" : id ? "?id=" + encodeURIComponent(id) : "";
  const res = await studioFetch(import.meta.env.BASE_URL + "api/skyriders" + suffix, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store"
  });
  if (!res.ok) throw new Error((await res.json()).error ?? "Studio request failed.");
  if (!exporting) return res.json();
  return { blob: await res.blob(), next: res.headers.get("x-next-version") };
}
async function load(record, reset = true) {
  const loaded = reset ? (record.art ?? {}) : art;
  await Promise.all(
    Object.values(loaded).map(async (item) => {
      if (images.has(item)) return;
      const img = new Image();
      img.src = assetURL(item.png);
      await img.decode();
      images.set(item, img);
    })
  );
  savedArt = art = loaded;
  showArt();
  arena = validateArena(record.arena);
  revision = record.revision;
  saved = JSON.stringify(arena);
  project = record;
  if (reset) {
    undo.length = redo.length = 0;
    selection = 1;
  }
  $("project-name").textContent = record.name;
  $("project-name").title = record.name;
  document.title = "Web Studio — " + record.name;
  $("status").textContent = "";
  $("identity").textContent = record.id
    ? "Private draft" + (record.exported ? " · Last export " + record.exported : " · Ready for first export")
    : "Original 1.0.0 · Save a copy to keep your edits.";
  $("export-version").value = record.version ?? "1.0.0";
  $("export-version").placeholder = "1.0.0";
  $("publish").hidden = import.meta.env.BASE_URL !== "/studio/";
  const url = new URL(location.href);
  url.searchParams.set("skyriders", record.id || "sample");
  history.replaceState(null, "", url);
}
async function run(work, { preview = false } = {}) {
  if (busy || drag) return;
  busy = true;
  refresh();
  // Selection, validation and local Play must preserve a failed save or export.
  let failure;
  try {
    await work();
  } catch (e) {
    failure = e;
  } finally {
    busy = false;
    refresh();
    if (!preview) reportFailure(failure?.message ?? "");
    else if (failure) err(failure);
  }
  return !failure;
}
export function isCurrent(entry) {
  return !!project && entry.skyriders && (entry.id ?? null) === (project.id ?? null);
}
function saveCopy() {
  $("copy-name").value = project.id ? project.name.split(" · ").slice(0, -1).join(" · ") : "My Skyriders arena";
  $("credit").value = project.credit ?? "";
  const dialog = $("copy-dialog");
  dialog.returnValue = "";
  dialog.showModal();
  $("copy-name").select();
  return new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      async () => {
        if (dialog.returnValue !== "create") return resolve(false);
        const name = $("copy-name").value.trim(),
          credit = $("credit").value.trim();
        resolve(await run(async () => load(await request("POST", { arena, name, credit, art }))));
      },
      { once: true }
    )
  );
}
$("copy").onclick = saveCopy;
$("cancel-copy").onclick = () => $("copy-dialog").close();
$("copy-form").onsubmit = (e) => {
  e.preventDefault();
  if (!$("copy-name").value.trim()) return $("copy-name").focus();
  $("copy-dialog").close("create");
};
export function save() {
  if ($("save").disabled) return false;
  if (!project.id) return saveCopy();
  return run(async () => load(await request("PUT", { arena, revision, id: project.id, art }), false));
}
$("save").onclick = save;
function release(publish) {
  if ($("export-submit").disabled) return;
  const version = $("export-version").value.trim();
  if (
    publish &&
    !confirm(
      "Publish " + project.name + " version " + version + " to the Engine lobby under your signed-in account?"
    )
  )
    return;
  let message;
  run(async () => {
    $("status").textContent = "";
    const { blob, next } = await request("POST", { revision, id: project.id, version }, true);
    if (publish) {
      const res = await fetch("/api/v1/games/upload", {
        method: "POST",
        headers: { "Content-Type": "application/zip" },
        body: blob
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? "Check your Engine session and try again.");
      if (data.theme?.id !== project.id || data.theme?.version !== version)
        throw new Error("Unexpected upload response. Check the lobby.");
      message = (data.alreadyInstalled ? "Already installed " : "Published ") + project.name + " " + version;
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = project.id + "-" + version + ".zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      message = "Downloaded version " + version + ". Upload the ZIP through Engine.";
    }
    $("export-version").value = next || version;
    $("identity").textContent = "Private draft · Last export " + version;
  }).then((ok) => {
    if (ok) {
      exportDialog.close();
      $("status").textContent = message;
    }
  });
}
$("publish").onclick = () => release(true);
function stop() {
  cancelAnimationFrame(frame);
  detach?.();
  game?.dispose();
  game = detach = undefined;
  paused = false;
  delete canvas.dataset.playing;
  delete canvas.dataset.tick;
}
function play() {
  return run(
    async () => {
      stop();
      const count = Number($("count").value);
      const roster = ["Aries", "Leo"]
        .slice(0, count)
        .map((username, joinedOrder) => ({ accountId: username.toLowerCase(), username, joinedOrder }));
      game = await createLocalGame({
        moduleFactory: flightModule,
        settings: { arena, themeRevision: ID + "@1.0.0" },
        map: arenaMap(arena),
        roster,
        viewer: { accountId: "aries", role: "player" },
        seed: 2412
      });
      detach = controls((i, a) => game.sendInput(roster[i].accountId, a), count === 2);
      canvas.dataset.playing = "true";
      canvas.focus();
      let prev = performance.now(),
        elapsed = 0;
      function render(now) {
        if (!paused) elapsed += Math.min(100, now - prev);
        prev = now;
        while (elapsed >= 1000 / 30 && game.snapshot.phase !== "complete") {
          game.step();
          elapsed -= 1000 / 30;
        }
        const scene = game.snapshot.skyriders.scene;
        canvas.dataset.tick = String(scene.tick);
        draw(arena, { ...scene, paused });
        if (scene.mode !== "over") frame = requestAnimationFrame(render);
        else {
          $("pause").hidden = true;
          hint.textContent = "Game over. Press R to restart or Stop to edit.";
        }
      }
      frame = requestAnimationFrame(render);
    },
    { preview: true }
  );
}
$("play").onclick = play;
$("stop").onclick = () => {
  stop();
  refresh();
  canvas.focus();
};
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "Resume" : "Pause";
  canvas.focus();
};
window.addEventListener("keydown", (e) => {
  if (drag && e.code === "Escape") {
    e.preventDefault();
    cancelGesture();
    return;
  }
  if (!arena || busy || drag || document.querySelector("dialog[open]")) return;
  if (e.target.matches("input,select,textarea")) return;
  if (game) {
    if (!e.repeat && e.code === "KeyP" && !e.ctrlKey && !e.metaKey) $("pause").click();
    if (!e.repeat && e.code === "KeyR" && !e.ctrlKey && !e.metaKey) play();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") {
    e.preventDefault();
    $("save").click();
    return;
  }
  if (e.code === "Space" && !e.target.matches("button")) {
    space = true;
    e.preventDefault();
    return;
  }
  if (e.code === "Escape") {
    tool.value = "select";
    tool.onchange();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyD") {
    e.preventDefault();
    $("duplicate-selection").click();
    return;
  }
  if (e.code === "Delete" && e.target === canvas && selection > 0 && canEdit()) {
    $("remove").click();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && ["KeyZ", "KeyY"].includes(e.code)) {
    e.preventDefault();
    $(e.shiftKey || e.code === "KeyY" ? "redo" : "undo").click();
    return;
  }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (d && e.target === canvas && canEdit()) {
    e.preventDefault();
    change(() => place(Number($("x").value) + d[0], Number($("y").value) + d[1]));
  }
});
export async function init() {
  new ResizeObserver(() => layout()).observe(view);
  const selected = new URL(location.href).searchParams.get("skyriders");
  const id = selected === "sample" ? null : selected;
  const [record, images] = await Promise.all([
    request("GET", undefined, false, id).catch(async (e) => {
      if (!id) throw e;
      const sample = await request();
      sample.warning = e.message;
      return sample;
    }),
    loadArt({
      image: async (id) => {
        const im = new Image();
        im.src = urls["../../games/skyriders/assets/" + id + ".png"];
        await im.decode();
        return im;
      }
    })
  ]);
  originals = images;
  setupGallery();
  await load(record);
  refresh();
  if (record.warning) reportFailure(record.warning);
}
