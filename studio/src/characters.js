import {
  characterDefaults,
  characterPreset,
  attackPreset,
} from "../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import { syncAttackEditor } from "./attack-editor.js";
const $ = (id) => document.getElementById(id);
const titles = { players: "Player", npcs: "NPC", enemies: "Enemy" };
let group = "players",
  bot = 0,
  previous = "",
  action = "idle";
export function resetRoster() {
  group = "players";
  bot = 0;
  previous = "";
  action = "idle";
}
export function syncRoster(state, root, disabled, refresh, commit, place) {
  const human = group === "players",
    side = root.movementMode === "side-view";
  const c = root.characters ?? characterDefaults();
  const list = c[group];
  const index = human ? state.artworkPlayerIndex : Math.min(bot, list.length - 1);
  const p = list[index],
    primary = human && index < 2;
  const label = titles[group];
  const save = (fn) => {
    if (disabled) return;
    const doc = state.document;
    const cast = structuredClone(doc.characters ?? characterDefaults());
    fn(cast, cast[group][index]);
    try {
      commit({ ...doc, characters: cast });
      $("character-error").textContent = "";
    } catch (e) {
      previous = "";
      refresh();
      $("character-error").textContent = e.message;
    }
  };
  const edit = (key, value) =>
    save((_, profile) => {
      profile[key] = value;
    });
  const select = (i) => {
    if (human) state.artworkPlayerIndex = i;
    else bot = i;
  };
  const panel = $("attack-settings");
  panel.hidden = !p;
  $("player-basic").hidden = !primary;
  $("character-list").hidden = !list.length;
  $("player-preview-group").hidden = !human;
  $("character-bot").hidden = human;
  $("character-add").disabled = disabled || list.length >= (human ? 8 : 16);
  $("character-add").textContent = "+ Add " + label;
  $("character-remove").hidden = !p || primary;
  $("character-remove").disabled = disabled;
  $("character-duplicate").disabled = $("character-add").disabled;
  $("character-duplicate").hidden = !p;
  if (p)
    syncAttackEditor(
      panel,
      primary ? root : { playerAttack: p.attack },
      primary ? index : 0,
      state.importedAssets,
      state.artwork,
      disabled,
      (field, value) => {
        if (!primary) {
          edit("attack", value);
          return;
        }
        const next = { ...state.document };
        if (value) next[field] = value;
        else delete next[field];
        commit(next);
      },
    );
  const signature = JSON.stringify([
    root.id,
    c,
    group,
    index,
    disabled,
    side,
    action,
    state.importedAssets.map((a) => [a.assetId, a.name]),
  ]);
  if (previous === signature) return;
  previous = signature;
  for (const tab of $("character-tabs").children) {
    tab.setAttribute("aria-pressed", String(tab.dataset.role === group));
    tab.onclick = () => {
      group = tab.dataset.role;
      bot = 0;
      refresh();
    };
  }
  const chooser = human ? $("player-sprite-player") : $("character-bot");
  chooser.replaceChildren(...list.map((item, i) => new Option(i + 1 + " · " + item.name, i)));
  chooser.value = String(index);
  if (!human)
    chooser.onchange = () => {
      bot = Number(chooser.value);
      refresh();
    };
  const add = (duplicate) => {
    const n = list.length;
    const next = characterPreset(group, n);
    const start = root.objects.find((o) => o.assetId === "generic-player")?.transform ?? { x: 32, y: 32 };
    const positions = [
      ...c.players.slice(2),
      ...c.npcs,
      ...c.enemies,
      ...root.objects
        .filter((o) => o.type === "spawn")
        .map((o) => ({ x: o.transform.x + 16, y: o.transform.y + 16 })),
    ];
    for (let k = 0; k <= positions.length; k++) {
      next.x = ((start.x + ((k % 8) + 1) * 64) % (root.bounds.width - 16)) + 16;
      next.y = ((start.y + Math.floor(k / 8) * 64) % (root.bounds.height - 16)) + 16;
      if (!positions.some((a) => a.x === next.x && a.y === next.y)) break;
    }
    if (duplicate) {
      const { x, y } = next;
      Object.assign(next, structuredClone(p), { x, y, name: p.name.slice(0, 34) + " copy" });
      if (primary) {
        next.attack = structuredClone(
          (index ? root.player2Attack : null) ?? root.playerAttack ?? attackPreset(),
        );
        const sprites = (index ? root.player2Sprites : null) ?? root.playerSprites ?? {};
        for (const [from, to] of [
          ["idle", "idle"],
          ["walk", "walk"],
          ["flap", "jump"],
          ["airIdle", "fly"],
        ])
          if (sprites[from] && !next.art[to]) next.art[to] = sprites[from];
        const settings = index ? root.player2Lives : root.playerLives;
        if (settings) {
          next.lives = settings.count;
          next.infinite = settings.infinite;
        }
      }
    }
    select(n);
    save((cast) => cast[group].push(next));
  };
  $("character-add").onclick = () => add(false);
  $("character-duplicate").onclick = () => add(true);
  $("character-remove").onclick = () => {
    select(Math.max(0, index - 1));
    save((cast) => cast[group].splice(index, 1));
  };
  const container = $("character-fields");
  const opened = new Set(Array.from(container.querySelectorAll("details[open]"), (d) => d.id));
  container.replaceChildren();
  const node = (parent, tag, txt, cls) => {
    const e = document.createElement(tag);
    if (txt) e.textContent = txt;
    if (cls) e.className = cls;
    parent.append(e);
    return e;
  };
  function field(parent, key, title, options, callback, val = p?.[key]) {
    const l = node(parent, "label", title);
    const select = Array.isArray(options);
    const el = node(l, select ? "select" : "input");
    el.id = "actor-" + key;
    if (select) for (const [id, name] of options) el.add(new Option(name, id));
    else Object.assign(el, options);
    el.value = val;
    el.disabled = disabled;
    el.onchange = () => {
      if (!el.checkValidity() || (!el.value.trim() && !select)) {
        el.value = val;
        return;
      }
      const value = el.type === "number" ? Number(el.value) : el.value.trim();
      if (callback) callback(value);
      else edit(key, value);
    };
    return el;
  }
  function section(id, title) {
    const d = node(container, "details");
    d.id = id;
    d.open = opened.has(id);
    node(d, "summary", title);
    return d;
  }
  function num(parent, key, title, min, max, step = 1) {
    return field(parent, key, title, { type: "number", min, max, step, required: true });
  }
  if (!p) {
    node(
      container,
      "p",
      human
        ? "Select a player."
        : group === "npcs"
          ? "Add a friendly character. NPCs start idle and can follow a player or guard the area."
          : "Add an enemy to patrol and pursue nearby players. Tune its detection and attack below.",
    );
    return;
  }
  const box = node(container, "div", "", "actor-grid");
  field(box, "name", "Name", { type: "text", maxLength: 40, required: true });
  num(box, "hp", "Health", 1, 10000);
  if (side) {
    field(box, "movement", "Movement", [
      ["ground", "Jump / Flap"],
      ["fly", "Free flight"],
    ]);
    num(box, "sideSpeed", "Move speed (%)", 0, 200);
  } else {
    num(box, "speed", "Walk speed (px/s)", 0, 480, 0.5);
    if (human) num(box, "steering", "Steer toward aim (%)", 0, 100);
  }
  num(box, "run", "Run speed (%)", 100, 250);
  if (!primary) {
    num(box, "x", "Start X (px)", 8, root.bounds.width - 8);
    num(box, "y", "Start Y (px)", 8, root.bounds.height - 8);
    field(
      box,
      "infinite",
      "Lives",
      [
        ["yes", "Infinite"],
        ["no", "Limited"],
      ],
      (v) => edit("infinite", v === "yes"),
      p.infinite ? "yes" : "no",
    );
    if (!p.infinite) num(box, "lives", "Starting lives", 1, 9999);
  }
  num(box, "respawn", "Respawn delay (s)", 0, 120);
  if (!primary) {
    const button = node(container, "button", "Place start on map", "button secondary");
    button.type = "button";
    button.disabled = disabled;
    button.id = "character-place";
    button.onclick = () => place((x, y) => save((_, profile) => Object.assign(profile, { x, y })));
  }
  if (!human) {
    const behavior = node(container, "div", "", "actor-grid");
    field(behavior, "behavior", "Behavior", [
      ["idle", "Stand guard"],
      ["patrol", "Patrol"],
      ...(group === "npcs" ? [["follow", "Follow player"]] : []),
      ["attract", "Dots and Squares"],
      ["chase", "Chase and run"],
    ]);
    num(behavior, "detection", "Detection (px)", 0, 2000);
    if (p.behavior === "attract") num(behavior, "attraction", "Attraction (%)", 0, 100);
    num(behavior, "attackRange", "Start attack within (px)", 0, 4096);
    num(behavior, "points", "Points on defeat", 0, 10000);
    node(
      container,
      "p",
      p.behavior === "attract"
        ? "Nearby targets attract enemies more often. Adjust reach, damage and timing in Attack."
        : "The attack distance triggers an attempt. Set actual reach in Attack.",
    );
  }
  const detail = section("direction-art", "Directional artwork · PNG / GIF");
  const grid = node(detail, "div", "", "actor-grid");
  const actions = side ? ["Idle", "Walk", "Run", "Jump", "Fly", "Attack"] : ["Idle", "Walk", "Run", "Attack"];
  if (!actions.some((a) => a.toLowerCase() === action)) action = "idle";
  field(
    grid,
    "action",
    "Action",
    actions.map((a) => [a.toLowerCase(), a]),
    (v) => {
      action = v;
      refresh();
    },
    action,
  );
  const opts = [
    ["", "Use fallback"],
    ...state.importedAssets
      .filter((a) => a.format !== "gif" || a.category === "character")
      .map((a) => [a.assetId, a.name]),
  ];
  for (const direction of [
    "",
    ...(side ? ["Left", "Right", "Up", "Down"] : ["North", "South", "East", "West"]),
  ]) {
    const key = action + direction;
    field(
      grid,
      key,
      direction || "All directions",
      opts,
      (id) =>
        save((_, profile) => {
          if (id) profile.art[key] = id;
          else delete profile.art[key];
        }),
      p.art[key] ?? "",
    );
  }
  node(
    detail,
    "p",
    "A direction overrides All directions for that action. Leave blank to keep the default artwork.",
  );
}
