import {
  attackPreset,
  attackShape,
  validateAttack,
} from "../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import { drawEffects, drawSprite } from "../../engine/artifacts/adjunct-sdk-v1/attack-browser.mjs";
import { prepareAttackArtwork } from "../extensions/attack-play.js";

const numbers = [
  ["damage", "Damage per hit", 0, 1000],
  ["cooldownMs", "Cooldown (ms)", 100, 30000],
  ["animation.durationMs", "Pose (ms)", 50, 5000],
  ["effect.releaseDelayMs", "Release (ms)", 0, 5000],
  ["effect.durationMs", "Effect (ms)", 34, 5000],
  ["effect.angleDegrees", "Arc (°)", 1, 360],
  ["effect.initialRadius", "Start radius (px)", 1, 512],
  ["effect.finalRadius", "End radius (px)", 1, 512],
  ["effect.offsetX", "Forward (px)", -512, 512],
  ["effect.offsetY", "Down (px)", -512, 512],
  ["effect.travelSpeed", "Speed (px/s)", 1, 1600],
  ["effect.travelDistance", "Distance (px)", 1, 4096],
];
const toggles = [
  ["allowMovement", "Allow movement"],
  ["automaticRepeat", "Repeat while held"],
  ["animation.mirror", "Mirror right"],
  ["collision.players", "Hit players"],
  ["collision.passThroughSolids", "Pass through solids"],
  ["collision.passThroughTargets", "Pass through targets"],
];
const read = (o, path) => path.split(".").reduce((obj, k) => obj[k], o);
function write(o, path, v) {
  const keys = path.split(".");
  const k = keys.pop();
  keys.reduce((obj, i) => obj[i], o)[k] = v;
}
let last,
  renderId = 0;
export function syncAttackEditor(panel, root, index, assets, artwork, disabled, save) {
  if (!root) return;
  const field = index === 1 ? "player2Attack" : "playerAttack",
    inherited = index === 1 && !root.player2Attack;
  const source = root[field] ?? root.playerAttack;
  if (
    last &&
    last.panel === panel &&
    last.source === source &&
    last.index === index &&
    last.assets === assets &&
    last.disabled === disabled &&
    last.inherited === inherited &&
    last.artwork === artwork
  )
    return;
  last = { panel, source, index, assets, disabled, inherited, artwork };
  const id = ++renderId;
  let a = structuredClone(source ?? attackPreset());
  const locked = disabled || inherited;
  const travel = a.behavior === "traveling",
    staticSize = a.behavior === "stationary";
  panel.innerHTML = `<summary>Attack <span>${inherited ? "Player 1 · " : ""}${a.enabled ? a.behavior : "Off"}</span></summary>
 ${index === 1 ? '<label><input type="checkbox" id="attack-inherit"> Use Player 1 attack</label>' : ""}
 <fieldset ${locked ? "disabled" : ""}>
 <label><input data-key="enabled" type="checkbox"> Enable Attack</label>
 <div ${a.enabled ? "" : "hidden"}>
 <p>F, left click or controller RT. Click to aim. Art faces left for the player and right for effects.</p>
 <label>Effect behavior<select data-key="behavior"><option value="stationary">Stationary · follow player</option><option value="expanding">Expanding · grow outward</option><option value="traveling">Traveling · move forward</option></select></label>
 <label>Player attack · PNG or character GIF<select data-key="animation.assetId"></select></label>
 <label>Effect · PNG or GIF<select data-key="effect.assetId"></select></label>
 <canvas width="720" height="316" aria-label="Attack preview facing right"></canvas>
 <div class="attack-time"><button type="button">Preview</button><button type="button" class="attack-zoom" title="Switch between the full path and a close view of the release">Zoom</button><input aria-label="Preview time" type="range" min="0" step="1"><output></output></div>
 <p>Drag the blue origin, gold radius${travel ? ", green distance" : ""} or purple arc. Save Level keeps the changes.</p>
 <div class="attack-grid">
 ${numbers
   .filter(([k]) => (travel || !k.includes("travel")) && (!staticSize || k !== "effect.finalRadius"))
   .map(
     ([k, label, min, max]) =>
       `<label>${label}<input type="number" data-key="${k}" min="${min}" max="${max}" step="1" required></label>`,
   )
   .join("")}
 </div>
 <div class="attack-grid">${toggles.map(([k, label]) => `<label><input type="checkbox" data-key="${k}"> ${label}</label>`).join("")}</div>
 </div></fieldset><p role="alert"></p>`;
  const $ = (s) => panel.querySelector(s),
    error = $('[role="alert"]');
  if (index === 1) {
    const inherit = $("#attack-inherit");
    inherit.disabled = disabled;
    inherit.checked = inherited;
    inherit.onchange = () => save(field, inherit.checked ? null : a);
  }
  function commit() {
    try {
      validateAttack(a);
      save(field, structuredClone(a));
    } catch (e) {
      error.textContent = e.message;
    }
  }
  for (const el of panel.querySelectorAll("[data-key]")) {
    const key = el.dataset.key;
    if (key.endsWith(".assetId")) {
      el.add(new Option(key.startsWith("animation") ? "Use current pose" : "Built-in effect", ""));
      for (const asset of assets) {
        if (key.startsWith("animation") && asset.format === "gif" && asset.category !== "character")
          continue;
        el.add(new Option(asset.name, asset.assetId));
      }
    }
    if (el.type === "checkbox") el.checked = read(a, key);
    else el.value = read(a, key) ?? "";
    el.onchange = () => {
      if (!el.reportValidity()) return;
      if (key === "behavior") {
        const preset = attackPreset(el.value);
        a.behavior = preset.behavior;
        a.effect = { ...preset.effect, assetId: a.effect.assetId, releaseDelayMs: a.effect.releaseDelayMs };
        a.collision.passThroughTargets = preset.collision.passThroughTargets;
      } else
        write(
          a,
          key,
          el.type === "checkbox" ? el.checked : el.type === "number" ? el.valueAsNumber : el.value || null,
        );
      if (staticSize && key === "effect.initialRadius") a.effect.finalRadius = a.effect.initialRadius;
      commit();
    };
  }
  const canvas = $("canvas"),
    ctx = canvas.getContext("2d"),
    range = $('[type="range"]'),
    time = $("output");
  const e = a.effect;
  range.max = Math.max(
    a.animation.durationMs,
    e.releaseDelayMs +
      Math.min(e.durationMs, travel ? (1000 * e.travelDistance) / e.travelSpeed : Infinity),
  );
  range.value = e.releaseDelayMs + Math.min(e.durationMs, (Number(range.max) - e.releaseDelayMs) * 0.6);
  const left = Math.min(-44, e.offsetX - e.finalRadius - 16),
    right = Math.max(44, e.offsetX + e.travelDistance + e.finalRadius + 16);
  const fit = Math.min(710 / (right - left), 146 / Math.max(40, Math.abs(e.offsetY) + e.finalRadius));
  let scale = fit;
  const origin = { x: 360 / scale - (left + right) / 2, y: 158 / scale, dx: 1, dy: 0 };
  const zoomButton = $(".attack-zoom");
  zoomButton.hidden = fit >= 2;
  zoomButton.onclick = () => {
    start = 0;
    scale = scale === fit ? 2 : fit;
    zoomButton.textContent = scale === fit ? "Zoom" : "Fit";
    origin.x = scale === fit ? 360 / scale - (left + right) / 2 : 180 - e.offsetX;
    origin.y = scale === fit ? 158 / scale : 79 - e.offsetY;
    if (scale !== fit) range.value = e.releaseDelayMs;
    draw();
  };
  let images = artwork,
    handles = [];
  const C = ["#61caff", "#ffdb74", "#73e5ad", "#da97ff"];
  function draw() {
    const age = Number(range.value),
      s = attackShape(a, origin, age);
    time.textContent = age + " ms";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#161c25";
    ctx.fillRect(0, 0, 720, 316);
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = false;
    const p = age < a.animation.durationMs ? a.animation.assetId : null;
    if (
      !p ||
      !drawSprite(
        ctx,
        images?.attackImages?.[p],
        images?.attackSheets?.[p],
        age,
        origin.x,
        origin.y,
        a.animation.mirror,
      )
    ) {
      ctx.fillStyle = "#70c9f4";
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 8, 0, 2 * Math.PI);
      ctx.fill();
    }
    if (
      s.ageMs >= 0 &&
      s.ageMs <= e.durationMs &&
      (!travel || (s.ageMs * e.travelSpeed) / 1000 <= e.travelDistance)
    )
      drawEffects(ctx, [s], (k) => images?.attackImages?.[k], images?.attackSheets);
    const x = origin.x + e.offsetX,
      y = origin.y + e.offsetY,
      r = Math.max(e.finalRadius, 30 / scale),
      angle = (e.angleDegrees * Math.PI) / 360;
    handles = [
      [x, y],
      [x, y - r],
      travel ? [x + e.travelDistance, y] : null,
      [x + r * Math.cos(angle), y + r * Math.sin(angle)],
    ];
    ctx.strokeStyle = "#8fabcc";
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(x, y);
    ctx.lineTo(x + e.travelDistance, y);
    ctx.stroke();
    ctx.setLineDash([5 / scale, 6 / scale]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - r);
    ctx.moveTo(x, y);
    ctx.lineTo(...handles[3]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!locked)
      handles.forEach((h, i) => {
        if (!h) return;
        ctx.fillStyle = C[i];
        ctx.beginPath();
        ctx.arc(...h, 9 / scale, 0, 2 * Math.PI);
        ctx.fill();
      });
  }
  let start = 0,
    drag = -1,
    radiusStart = 0;
  const point = (ev) => {
    const b = canvas.getBoundingClientRect();
    return [
      ((ev.clientX - b.left) * 720) / b.width / scale,
      ((ev.clientY - b.top) * 316) / b.height / scale,
    ];
  };
  const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  canvas.onpointerdown = (ev) => {
    if (locked) return;
    const [x, y] = point(ev);
    drag = handles.findIndex((h) => h && Math.hypot(h[0] - x, h[1] - y) * scale <= 16);
    if (drag !== -1) {
      canvas.setPointerCapture(ev.pointerId);
      start = 0;
      radiusStart = e.finalRadius - Math.hypot(x - handles[0][0], y - handles[0][1]);
    }
  };
  canvas.onpointermove = (ev) => {
    if (drag < 0) return;
    const [x, y] = point(ev),
      dx = x - handles[0][0],
      dy = y - handles[0][1];
    if (drag === 0) {
      e.offsetX = limit(x - origin.x, -512, 512);
      e.offsetY = limit(y - origin.y, -512, 512);
    }
    if (drag === 1) {
      e.finalRadius = limit(Math.hypot(dx, dy) + radiusStart, staticSize ? 1 : e.initialRadius, 512);
      if (staticSize) e.initialRadius = e.finalRadius;
    }
    if (drag === 2) e.travelDistance = limit(dx, 1, 4096);
    if (drag === 3) e.angleDegrees = limit((Math.abs(Math.atan2(dy, dx)) * 360) / Math.PI, 1, 360);
    draw();
  };
  canvas.onpointerup = () => {
    if (drag >= 0) {
      drag = -1;
      commit();
    }
  };
  canvas.onpointercancel = () => {
    drag = -1;
    a = structuredClone(source ?? attackPreset());
    last = null;
    syncAttackEditor(panel, root, index, assets, artwork, disabled, save);
  };
  range.oninput = () => {
    start = 0;
    draw();
  };
  $("button").onclick = () => {
    start = performance.now();
    const frame = (now) => {
      if (!start || renderId !== id) return;
      range.value = now - start;
      draw();
      if (now - start < Number(range.max)) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  draw();
  if (a.enabled && artwork)
    prepareAttackArtwork(a, artwork, assets)
      .then((result) => {
        if (renderId === id) {
          images = result;
          draw();
        }
      })
      .catch((err) => (error.textContent = err.message));
}
