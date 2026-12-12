// Shared by the editor preview and the authoritative server. All speeds are px/s.
import { attackPreset, validateAttack, createCombat, horizontalSpeed, stepSideView } from "./attack.mjs";
const groups = ["players", "npcs", "enemies"];
export function characterPreset(group, index = 0) {
  const human = group === "players",
    enemy = group === "enemies";
  const attack = attackPreset();
  if (enemy) {
    attack.enabled = true;
    attack.damage = 10;
    attack.cooldownMs = 1000;
  }
  return {
    name: ["Player", "NPC", "Enemy"][groups.indexOf(group)] + " " + (index + 1),
    hp: 100,
    steering: 40,
    speed: human ? 180 : 67.5,
    run: 150,
    sideSpeed: human ? 100 : 60,
    movement: "ground",
    art: {},
    respawn: human ? 0 : 5,
    lives: 3,
    infinite: !human,
    ...(human && index < 2
      ? {}
      : {
          x: 144 + (index % 8) * 64,
          y: 112 + groups.indexOf(group) * 96 + 64 * Math.floor(index / 8),
          attack,
        }),
    ...(human
      ? {}
      : {
          behavior: enemy ? "attract" : "idle",
          detection: 512,
          attackRange: 36,
          attraction: 100,
          points: enemy ? 10 : 0,
        }),
  };
}
export function characterDefaults() {
  return {
    version: 1,
    gravity: 100,
    players: [characterPreset("players"), characterPreset("players", 1)],
    npcs: [],
    enemies: [],
  };
}
function ensure(ok, what) {
  if (!ok) throw new TypeError("Invalid character " + what);
}
const record = (v) => v && typeof v === "object" && !Array.isArray(v);
const shape = (actual, expected) =>
  record(actual) && Object.keys(actual).sort().join("|") === Object.keys(expected).sort().join("|");
export function validateCharacters(c, has = () => true) {
  ensure(shape(c, characterDefaults()) && c.version === 1, "settings");
  ensure(Number.isInteger(c.gravity) && c.gravity >= 0 && c.gravity <= 300, "gravity");
  for (const group of groups) {
    const human = group === "players",
      list = c[group];
    ensure(Array.isArray(list) && (human ? list.length >= 2 && list.length <= 8 : list.length <= 16), group);
    for (const [i, p] of list.entries()) {
      ensure(shape(p, characterPreset(group, i)), group + " fields");
      ensure(
        typeof p.name === "string" && p.name.trim() && p.name.length <= 40 && !/[\u0000-\u001f]/.test(p.name),
        "name",
      );
      function num(k, min, max) {
        ensure(Number.isInteger(p[k]) && p[k] >= min && p[k] <= max, k);
      }
      num("hp", 1, 10000);
      num("steering", 0, 100);
      num("sideSpeed", 0, 200);
      num("run", 100, 250);
      num("respawn", 0, 120);
      num("lives", 1, 9999);
      ensure(typeof p.infinite === "boolean" && ["ground", "fly"].includes(p.movement), "movement or lives");
      ensure(Number.isFinite(p.speed) && p.speed >= 0 && p.speed <= 480, "walk speed");
      if (!human || i >= 2) {
        num("x", 8, 1000000);
        num("y", 8, 1000000);
        validateAttack(p.attack, has);
      }
      if (!human) {
        ensure(["idle", "patrol", "follow", "attract", "chase"].includes(p.behavior), "behavior");
        num("detection", 0, 2000);
        num("attackRange", 0, 4096);
        num("attraction", 0, 100);
        num("points", 0, 10000);
      }
      ensure(record(p.art), "artwork");
      for (const [k, id] of Object.entries(p.art)) {
        ensure(
          /^(idle|walk|run|jump|fly|attack)(North|South|East|West|Left|Right|Up|Down)?$/.test(k) &&
            typeof id === "string" &&
            id.length > 0 &&
            id.length <= 160 &&
            has(id, "sprite"),
          "artwork for " + k,
        );
      }
    }
  }
  const starts = [...c.players.slice(2), ...c.npcs, ...c.enemies];
  ensure(
    new Set(starts.map((p) => p.x + "," + p.y)).size === starts.length,
    "starts. Give each character a distinct position.",
  );
  return c;
}
export function mapCharacterMedia(c, media) {
  const copy = structuredClone(c);
  for (const group of groups)
    for (const p of copy[group]) {
      for (const key of Object.keys(p.art)) p.art[key] = media(p.art[key]);
      if (p.attack)
        for (const part of [p.attack.animation, p.attack.effect])
          if (part.assetId) part.assetId = media(part.assetId);
    }
  return copy;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function direction(x, y, side) {
  return Math.abs(y) > Math.abs(x)
    ? y < 0
      ? side
        ? "Up"
        : "North"
      : side
        ? "Down"
        : "South"
    : x
      ? x < 0
        ? side
          ? "Left"
          : "West"
        : side
          ? "Right"
          : "East"
      : null;
}
// Dots and Squares attraction bands. A stable roll keeps clients and tests reproducible.
function steer(a, targets, tick, side, hz) {
  const p = a.profile;
  let target = null,
    d = Infinity;
  for (const t of targets) {
    const gap = distance(a, t);
    if (gap <= p.detection && gap < d && t.hp > 0) {
      target = t;
      d = gap;
    }
  }
  const band = d <= p.detection / 3 ? 0 : d <= (2 * p.detection) / 3 ? 1 : 2;
  if (!target || a.target !== target.id) {
    a.target = target?.id;
    a.engaged = false;
    a.retry = 0;
  }
  if (target && !a.engaged && (tick >= a.retry || band < a.band)) {
    const roll = Math.abs(Math.sin((a.seed + 1) * 123.11 + tick * 71.3) * 43758.5453) % 1;
    a.engaged = roll < ([1, 0.5, 0.2][band] * p.attraction) / 100;
    a.retry = tick + 3 * hz;
    a.band = band;
  }
  const pursue =
    target && (p.behavior === "chase" || p.behavior === "follow" || (p.behavior === "attract" && a.engaged));
  const strike = target && d <= p.attackRange && p.attack.enabled && (p.behavior !== "attract" || a.engaged);
  const phase = Math.floor(tick / (hz * 2)) + a.seed;
  let x = 0,
    y = 0;
  if (pursue && d > (p.behavior === "follow" ? 48 : Math.max(16, Math.min(32, p.attackRange * 0.65)))) {
    x = (target.x - a.x) / d;
    y = (target.y - a.y) / d;
  } else if (!pursue && (p.behavior === "patrol" || p.behavior === "attract")) {
    x = phase % 2 ? 0.5 : -0.5;
    if (!side && p.behavior === "attract") y = phase % 4 < 2 ? 0.25 : -0.25;
  }
  return {
    moveX: x,
    moveY: y,
    run: p.behavior === "chase" && !!pursue,
    attackPressed: !!strike,
    aimDX: target ? target.x - a.x : 0,
    aimDY: target ? target.y - a.y : 0,
    flapPressed: !!pursue && y < -0.15 && tick % Math.max(1, Math.round(hz * 0.6)) === 0,
  };
}
export function createCharacterWorld(gameplay) {
  const c = gameplay.characters,
    side = gameplay.movementMode === "side-view",
    combat = createCombat();
  const memory = new Map(),
    bots = [];
  for (const group of ["npcs", "enemies"])
    for (const [i, p] of c[group].entries()) {
      bots.push({
        id: "bot:" + group + ":" + i,
        group,
        seed: bots.length,
        profile: p,
        x: p.x,
        y: p.y,
        hp: p.hp,
        remaining: p.lives,
        team: group === "enemies" ? "red" : "blue",
        kind: "npcs",
        radius: 8,
      });
    }
  function reset(id) {
    memory.delete(id);
    combat.reset(id);
  }
  function step(tick, hz, inputs, move, blocked) {
    const now = (tick * 1000) / hz;
    const humans = inputs
      .filter((input) => input.hp > 0)
      .map((input) => ({
        ...input,
        group: "players",
        profile: c.players[input.slot],
        kind: "players",
        radius: 8,
        control: input,
        team: bots.length ? "blue" : undefined,
      }));
    for (const a of bots)
      if (a.hp <= 0 && tick >= a.returnAt && (a.profile.infinite || a.remaining > 0)) {
        a.x = a.profile.x;
        a.y = a.profile.y;
        a.hp = a.profile.hp;
        a.target = null;
      }
    const alive = bots.filter((b) => b.hp > 0);
    for (const a of alive) {
      const targets = a.group === "enemies" ? humans : alive.filter((b) => b.group === "enemies");
      a.control = steer(
        a,
        a.profile.behavior === "follow" && a.group === "npcs" ? humans : targets,
        tick,
        side,
        hz,
      );
      if (a.group === "npcs" && a.profile.behavior === "follow") a.control.attackPressed = false;
    }
    const all = [...humans, ...alive];
    const locked = combat.begin(
      now,
      all.map((a) => {
        const u = a.control,
          p = a.profile;
        const dx = u.aimDX || u.aimDY ? u.aimDX : u.moveX;
        const dy = u.aimDX || u.aimDY ? u.aimDY : side && p.movement !== "fly" ? 0 : u.moveY;
        const attack = a.kind === "players" ? gameplay.attacks[a.slot] : p.attack;
        const dir = direction(dx, dy, side) || memory.get(a.id)?.direction || (side ? "Left" : "South");
        const id = p.art["attack" + dir] || p.art.attack;
        return {
          ...a,
          dx,
          dy,
          attack: id ? { ...attack, animation: { ...attack.animation, assetId: id, mirror: false } } : attack,
          pressed: !!u.attackPressed,
          held: !!u.attackHeld,
        };
      }),
    );
    const actors = [];
    for (const a of all) {
      const p = a.profile,
        u = a.control,
        state = memory.get(a.id) ?? {};
      let x = locked.has(a.id) ? 0 : u.moveX,
        y = locked.has(a.id) ? 0 : u.moveY;
      // Apply Dots and Squares' shortest-angle facing blend only to steered input.
      if (!side && (x || y) && (u.aimDX || u.aimDY) && p.steering) {
        const turn = Math.atan2(x * u.aimDY - y * u.aimDX, x * u.aimDX + y * u.aimDY);
        const angle = Math.atan2(y, x) + (p.steering / 100) * turn;
        const magnitude = Math.hypot(x, y);
        x = Math.cos(angle) * magnitude;
        y = Math.sin(angle) * magnitude;
      }
      const run = u.run ? p.run / 100 : 1,
        origin = { x: a.x, y: a.y };
      const sprites = a.kind === "players" ? gameplay.sprites[a.slot] : {};
      const flying = side && (p.movement === "fly" || !c.gravity);
      if (side && !flying) {
        const sheet = gameplay.sheets[sprites.flap];
        const ticks = sheet ? Math.ceil((sheet.delays.reduce((n, t) => n + t, 0) * hz) / 1000) + 1 : 0;
        const next = stepSideView(
          { position: origin, radius: 8, state: state.air ?? {} },
          { x },
          !locked.has(a.id) && u.flapPressed ? 1 : 0,
          { ...gameplay, pace: (run * p.sideSpeed) / 100 },
          tick,
          move,
          ticks,
          tick < (state.air?.flapUntilTick ?? 0),
        );
        state.air = next.state;
        Object.assign(a, next.position);
      } else {
        const v =
          ((side ? (horizontalSpeed(gameplay.forwardSpeed) * p.sideSpeed) / 100 : p.speed / hz) * run) /
          Math.max(1, Math.hypot(x, y));
        Object.assign(a, move(origin, { x: x * v, y: y * v }, 8));
      }
      const moving = distance(origin, a) > 0.001;
      state.direction =
        direction(x, side && !flying ? state.air.velocityY / 5 : y, side) ||
        state.direction ||
        (side ? "Left" : "South");
      if (x) state.east = x > 0;
      const action = flying
        ? "fly"
        : side && !state.air.grounded
          ? state.air.velocityY < 0
            ? "jump"
            : "fly"
          : moving
            ? u.run
              ? "run"
              : "walk"
            : "idle";
      if (action !== state.action) state.start = tick;
      state.action = action;
      memory.set(a.id, state);
      const pick = (k) => p.art[k + state.direction] || p.art[k];
      const fallback =
        side && tick < state.air?.flapUntilTick
          ? sprites.flap
          : action === "fly"
            ? sprites.airIdle
            : moving
              ? sprites.walk
              : null;
      const art = pick(action) || (action === "run" && pick("walk")) || (!fallback && pick("idle"));
      actors.push({
        id: a.id,
        group: a.group,
        name: p.name,
        x: a.x,
        y: a.y,
        hp: a.hp,
        maxHp: p.hp,
        moving,
        image: art || fallback || sprites.idle || null,
        mirror: !art && !!state.east,
        ageMs:
          ((tick - (!art && fallback && fallback === sprites.flap ? state.air.wingbeatTick : state.start)) *
            1000) /
          hz,
      });
    }
    const { view, hits, events } = combat.finish(now, all, blocked);
    for (const [i, a] of all.entries()) {
      actors[i].hp = a.hp;
      if (a.hp <= 0) {
        reset(a.id);
        if (a.kind === "npcs") {
          a.remaining--;
          a.returnAt = tick + Math.max(1, hz * a.profile.respawn);
        }
      }
    }
    for (const hit of hits)
      hit.points = hit.defeated ? (bots.find((a) => a.id === hit.targetId)?.profile.points ?? 0) : 0;
    return { actors, view, hits, events: events.filter((e) => humans.some((h) => h.id === e.playerId)) };
  }
  return { step, reset };
}
