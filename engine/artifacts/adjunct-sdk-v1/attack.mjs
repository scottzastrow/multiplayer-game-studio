import { validateCharacters } from "./characters.mjs";
// Attack API v1. All distances are world pixels and all timings are milliseconds.
export const behaviors = ["stationary", "expanding", "traveling"];
export const attackEvents = [
  "attack.started",
  "attack.released",
  "attack.hit",
  "attack.expired",
  "attack.ready",
  "player.defeated",
];
export function attackPreset(behavior = "stationary") {
  if (!behaviors.includes(behavior)) throw new TypeError("Unknown Attack behavior");
  const travel = behavior === "traveling",
    expand = behavior === "expanding";
  return {
    apiVersion: 1,
    enabled: false,
    behavior,
    animation: { assetId: null, durationMs: 300, mirror: true },
    effect: {
      assetId: null,
      releaseDelayMs: 100,
      durationMs: travel ? 2000 : expand ? 400 : 200,
      offsetX: expand ? 0 : 24,
      offsetY: 0,
      initialRadius: travel ? 16 : 20,
      finalRadius: travel ? 16 : expand ? 70 : 20,
      angleDegrees: travel ? 360 : expand ? 120 : 90,
      travelDistance: travel ? 800 : 0,
      travelSpeed: travel ? 400 : 0,
    },
    damage: 20,
    cooldownMs: 500,
    allowMovement: true,
    automaticRepeat: false,
    collision: {
      players: true,
      npcs: true,
      destructibleObjects: true,
      self: false,
      friendlyFire: false,
      passThroughSolids: false,
      passThroughTargets: !travel,
      hitsPerTarget: 1,
    },
  };
}
function check(ok, field) {
  if (!ok) throw new TypeError("Invalid Attack " + field);
}
function object(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}
function exact(value, defaults) {
  check(object(value) && Object.keys(value).length === Object.keys(defaults).length, "settings");
  for (const [key, v] of Object.entries(defaults)) {
    check(Object.hasOwn(value, key), key);
    if (object(v)) exact(value[key], v);
    else if (typeof v === "boolean") check(typeof value[key] === "boolean", key);
  }
}
function range(n, min, max, key) {
  check(Number.isInteger(n) && n >= min && n <= max, key + " (" + min + "–" + max + ")");
}
function asset(id, has, role) {
  check(
    id === null || (typeof id === "string" && id.length > 0 && id.length <= 160 && has(id, role)),
    role + " artwork",
  );
}
export function validateAttack(a, has = () => true) {
  exact(a, attackPreset());
  check(a.apiVersion === 1 && behaviors.includes(a.behavior), "version or behavior");
  const e = a.effect,
    travel = a.behavior === "traveling";
  asset(a.animation.assetId, has, "animation");
  asset(e.assetId, has, "effect");
  range(a.animation.durationMs, 50, 5000, "animation duration");
  range(a.damage, 0, 1000, "damage");
  range(a.cooldownMs, 100, 30000, "cooldown");
  range(e.releaseDelayMs, 0, Math.min(a.animation.durationMs, a.cooldownMs), "release delay");
  range(e.durationMs, 34, 5000, "duration");
  for (const key of ["offsetX", "offsetY"]) range(e[key], -512, 512, key);
  range(e.initialRadius, 1, 512, "initial radius");
  range(
    e.finalRadius,
    e.initialRadius,
    a.behavior === "stationary" ? e.initialRadius : 512,
    "final radius",
  );
  range(e.angleDegrees, 1, 360, "angle");
  range(e.travelDistance, travel ? 1 : 0, travel ? 4096 : 0, "travel distance");
  range(e.travelSpeed, travel ? 1 : 0, travel ? 1600 : 0, "travel speed");
  check(a.collision.self === false && a.collision.hitsPerTarget === 1, "hit policy");
  return a;
}
export function validateGameplay(g, has = () => true) {
  if (g === undefined) return;
  check(
    object(g) &&
      Object.keys(g).every((k) =>
        [
          "characters",
          "movementMode",
          "forwardSpeed",
          "bumpOnJump",
          "jumpsPerAirtime",
          "attacks",
          "sprites",
          "sheets",
        ].includes(k),
      ),
    "gameplay",
  );
  if (g.characters !== undefined) validateCharacters(g.characters, has);
  const slots = g.characters?.players.length ?? 2;
  check(["side-view", "top-down"].includes(g.movementMode), "movement mode");
  range(g.forwardSpeed, 25, 200, "forward speed");
  range(g.bumpOnJump, 20, 100, "jump");
  if (g.jumpsPerAirtime !== "unlimited") range(g.jumpsPerAirtime, 1, 100, "jumps");
  check(
    Array.isArray(g.attacks) &&
      g.attacks.length === slots &&
      Array.isArray(g.sprites) &&
      g.sprites.length === slots,
    "player slots",
  );
  for (const a of g.attacks) validateAttack(a, has);
  for (const s of g.sprites) {
    check(
      object(s) && Object.keys(s).every((k) => ["idle", "walk", "flap", "airIdle"].includes(k)),
      "sprite slot",
    );
    for (const id of Object.values(s)) asset(id, has, "sprite");
  }
  check(object(g.sheets) && Object.keys(g.sheets).length <= (g.characters ? 96 : 12), "sheets");
  for (const [id, s] of Object.entries(g.sheets)) {
    asset(id, has, "sheet");
    check(
      object(s) &&
        Array.isArray(s.delays) &&
        s.delays.length >= 2 &&
        s.delays.length <= 256 &&
        Object.keys(s).length === 2,
      "frames",
    );
    range(s.columns, 1, s.delays.length, "sheet columns");
    for (const delay of s.delays) range(delay, 10, 655350, "frame duration");
  }
  return g;
}
export function attackShape(a, origin, age) {
  const e = a.effect,
    t = age - e.releaseDelayMs;
  const x = origin.dx,
    y = origin.dy;
  const d = e.offsetX + Math.min(e.travelDistance, (Math.max(0, t) * e.travelSpeed) / 1000);
  return {
    x: origin.x + x * d - y * e.offsetY,
    y: origin.y + y * d + x * e.offsetY,
    dx: x,
    dy: y,
    radius:
      e.initialRadius + (e.finalRadius - e.initialRadius) * Math.min(1, Math.max(0, t) / e.durationMs),
    angle: e.angleDegrees,
    assetId: e.assetId,
    ageMs: t,
  };
}
function touches(s, p) {
  const x = p.x - s.x,
    y = p.y - s.y,
    d = Math.hypot(x, y);
  if (d > s.radius + p.radius) return false;
  if (d <= p.radius || s.angle === 360) return true;
  const theta = Math.abs(Math.atan2(y * s.dx - x * s.dy, x * s.dx + y * s.dy));
  return theta <= (s.angle * Math.PI) / 360 + Math.asin(p.radius / d);
}
// One instance per match. Only the host supplies profiles, targets and solid geometry.
export function createCombat() {
  const actors = new Map(),
    live = [];
  let serial = 0,
    events = [],
    effects = [],
    poses = [];
  const emit = (type, attack, data = {}) =>
    events.push({ type, playerId: attack.owner, attackId: attack.id, ...data });
  function actor(id) {
    if (!actors.has(id)) actors.set(id, { dx: -1, dy: 0, until: 0, wasHeld: false });
    return actors.get(id);
  }
  return {
    reset(id) {
      actors.delete(id);
      for (let i = live.length - 1; i >= 0; i--) if (live[i].owner === id) live.splice(i, 1);
    },
    begin(now, players) {
      events = [];
      effects = [];
      poses = [];
      const locked = new Set();
      for (const p of players) {
        const state = actor(p.id),
          a = p.attack;
        if (!a?.enabled || p.hp <= 0) continue;
        const len = Math.hypot(p.dx, p.dy);
        if (len > 0) {
          state.dx = p.dx / len;
          state.dy = p.dy / len;
        }
        if (state.last && now >= state.until) {
          emit("attack.ready", state.last);
          state.last = null;
        }
        if ((p.pressed || (p.held && (!state.wasHeld || a.automaticRepeat))) && now >= state.until) {
          const action = { owner: p.id, id: ++serial, a, start: now, hit: new Set() };
          state.last = action;
          state.until = now + a.cooldownMs;
          state.pose = action;
          live.push(action);
          emit("attack.started", action);
        }
        state.wasHeld = p.held;
        if (state.pose && now - state.pose.start < a.animation.durationMs) {
          poses.push({
            owner: p.id,
            assetId: a.animation.assetId,
            ageMs: now - state.pose.start,
            mirror: a.animation.mirror && state.dx > 0,
          });
          if (!a.allowMovement) locked.add(p.id);
        }
      }
      return locked;
    },
    finish(now, targets, blocked = () => false) {
      const lookup = new Map(targets.map((t) => [t.id, t]));
      const hits = [];
      for (const action of [...live]) {
        const { owner, start, hit, a } = action,
          p = lookup.get(owner),
          state = actors.get(owner);
        const e = a.effect,
          c = a.collision,
          age = now - start,
          travel = a.behavior === "traveling";
        const end =
          e.releaseDelayMs +
          Math.min(e.durationMs, travel ? (1000 * e.travelDistance) / e.travelSpeed : Infinity);
        let stop = !p || p.hp <= 0;
        if (!stop && age < e.releaseDelayMs) continue;
        if (!stop) {
          const origin = { x: p.x, y: p.y, dx: state.dx, dy: state.dy };
          if (!action.origin) {
            action.origin = origin;
            emit("attack.released", action);
          }
          const anchor = travel ? action.origin : origin;
          const shape = attackShape(a, anchor, Math.min(age, end));
          const from = travel ? (action.previous ?? anchor) : anchor;
          // Sweep the release offset as well as travel so fast effects cannot skip a wall.
          const steps = Math.max(
            1,
            Math.ceil(Math.hypot(shape.x - from.x, shape.y - from.y) / Math.min(4, shape.radius)),
          );
          for (let i = 1; i <= steps && !stop; i++) {
            const s = {
              ...shape,
              x: from.x + ((shape.x - from.x) * i) / steps,
              y: from.y + ((shape.y - from.y) * i) / steps,
            };
            if (!c.passThroughSolids && blocked(s.x, s.y, travel ? Math.min(s.radius, 4) : 0.5)) {
              stop = true;
              break;
            }
            if (!travel && i < steps) continue;
            for (const target of targets) {
              if (
                target.id === owner ||
                target.hp <= 0 ||
                hit.has(target.id) ||
                !c[target.kind ?? "players"] ||
                (!c.friendlyFire && p.team != null && p.team === target.team) ||
                !touches(s, target)
              )
                continue;
              if (!c.passThroughSolids) {
                const samples = Math.ceil(Math.hypot(target.x - s.x, target.y - s.y) / 4);
                let hidden = false;
                for (let j = 1; j < samples; j++)
                  if (
                    blocked(
                      s.x + ((target.x - s.x) * j) / samples,
                      s.y + ((target.y - s.y) * j) / samples,
                      0.5,
                    )
                  ) {
                    hidden = true;
                    break;
                  }
                if (hidden) continue;
              }
              hit.add(target.id);
              const damage = Math.min(a.damage, target.hp);
              target.hp -= damage;
              const info = { targetId: target.id, damage };
              hits.push({ owner, ...info, defeated: target.hp === 0 });
              emit("attack.hit", action, info);
              if (target.hp === 0 && (!target.kind || target.kind === "players"))
                emit("player.defeated", action, info);
              if (!c.passThroughTargets) {
                stop = true;
                break;
              }
            }
          }
          action.previous = shape;
          if (!stop && age < end) effects.push({ ...shape, owner });
          else stop = true;
        }
        if (stop) {
          emit("attack.expired", action);
          live.splice(live.indexOf(action), 1);
        }
      }
      return { hits, events, view: { effects, poses } };
    },
  };
}

export const SIDE_VIEW_PHYSICS = Object.freeze({ gravity: 0.35, boost: 5, maxRise: 12, maxFall: 12 });

export function horizontalSpeed(percent = 100) {
  // Keep the slow range and default intact. From 100% to 200%, ramp from 4 to 16 px per tick.
  return percent <= 100 ? (4 * percent) / 100 : 4 + (12 * (percent - 100)) / 100;
}

export function bumpOnJumpLift(percent = 50) {
  return 5 + ((percent - 20) * 5) / 80;
}

export function heldMovement(keys) {
  const axis = (negative, positive) =>
    Math.sign(
      positive.filter((code) => keys.has(code)).length - negative.filter((code) => keys.has(code)).length,
    );
  return {
    type: "move",
    x: axis(["ArrowLeft", "KeyA"], ["ArrowRight", "KeyD"]),
    y: axis(["ArrowUp", "KeyW"], ["ArrowDown", "KeyS"]),
  };
}

export function canFlap(player, tick, duringWingbeat = false) {
  return duringWingbeat || tick >= (player.state.flapUntilTick ?? 0);
}

export function stepSideView(
  player,
  input,
  presses,
  settings,
  tick,
  move,
  flapTicks = 0,
  duringWingbeat = false,
) {
  const { boost, maxRise, maxFall } = SIDE_VIEW_PHYSICS;
  const gravity = SIDE_VIEW_PHYSICS.gravity * ((settings.characters?.gravity ?? 100) / 100);
  const old = player.state;
  const supported = move(player.position, { x: 0, y: 0.5 }, player.radius).y - player.position.y < 0.01;
  let jumpsUsed = supported && (old.velocityY ?? 0) >= 0 ? 0 : (old.jumpsUsed ?? 0);
  let velocityY = supported && (old.velocityY ?? 0) >= 0 ? 0 : (old.velocityY ?? 0);
  let flapCount = old.flapCount ?? 0;
  let flapUntilTick = old.flapUntilTick ?? 0;
  let wingbeatCount = old.wingbeatCount ?? 0,
    wingbeatTick = old.wingbeatTick ?? 0;
  const limit = settings.jumpsPerAirtime ?? 1;
  if (
    presses > 0 &&
    canFlap(player, tick, duringWingbeat) &&
    (limit === "unlimited" || jumpsUsed < limit)
  ) {
    jumpsUsed++;
    flapCount++;
    const impulse = duringWingbeat
      ? bumpOnJumpLift(settings.bumpOnJump)
      : Math.max(boost, gravity * (flapTicks + 2));
    velocityY = Math.max(-maxRise, velocityY - impulse);
    if (!duringWingbeat) {
      flapUntilTick = tick + flapTicks;
      wingbeatCount++;
      wingbeatTick = tick;
    }
  }
  velocityY = Math.min(maxFall, velocityY + gravity);
  const horizontal = move(
    player.position,
    { x: input.x * horizontalSpeed(settings.forwardSpeed) * (settings.pace ?? 1), y: 0 },
    player.radius,
  );
  const position = move(horizontal, { x: 0, y: velocityY }, player.radius);
  const hit = Math.abs(position.y - horizontal.y - velocityY) > 0.01;
  const grounded = hit && velocityY > 0;
  if (hit) velocityY = 0;
  if (grounded) jumpsUsed = 0;
  return {
    position,
    state: {
      ...old,
      velocityY,
      grounded,
      jumpsUsed,
      flapCount,
      flapUntilTick,
      wingbeatCount,
      wingbeatTick,
      flapTick: flapCount !== (old.flapCount ?? 0) ? tick : (old.flapTick ?? 0),
      facing: input.x ? (input.x > 0 ? "east" : "west") : old.facing,
      moving: position.x !== player.position.x,
    },
  };
}

export * from "./characters.mjs";
