export const SIDE_VIEW_PHYSICS = Object.freeze({ gravity: 0.35, boost: 5, maxRise: 12, maxFall: 12 });

function horizontalSpeed(percent = 100) {
  // Keep the slow range and default intact. From 100% to 200%, ramp from 4 to 16 px per tick.
  return percent <= 100 ? 4 * percent / 100 : 4 + 12 * (percent - 100) / 100;
}

export function bumpOnJumpLift(percent = 50) {
  return 5 + (percent - 20) * 5 / 80;
}

export function heldMovement(keys) {
  const axis = (negative, positive) => Math.sign(positive.filter(code => keys.has(code)).length -
    negative.filter(code => keys.has(code)).length);
  return { type: "move", x: axis(["ArrowLeft", "KeyA"], ["ArrowRight", "KeyD"]),
    y: axis(["ArrowUp", "KeyW"], ["ArrowDown", "KeyS"]) };
}

export function canFlap(player, tick, duringWingbeat = false) {
  return duringWingbeat || tick >= (player.state.flapUntilTick ?? 0);
}

export function stepSideView(player, input, presses, settings, tick, move, flapTicks = 0,
  duringWingbeat = false) {
  const { gravity, boost, maxRise, maxFall } = SIDE_VIEW_PHYSICS;
  const old = player.state;
  const supported = move(player.position, { x: 0, y: 0.5 }, player.radius).y - player.position.y < 0.01;
  let jumpsUsed = supported && (old.velocityY ?? 0) >= 0 ? 0 : old.jumpsUsed ?? 0;
  let velocityY = supported && (old.velocityY ?? 0) >= 0 ? 0 : old.velocityY ?? 0;
  let flapCount = old.flapCount ?? 0;
  let flapUntilTick = old.flapUntilTick ?? 0;
  let wingbeatCount = old.wingbeatCount ?? 0, wingbeatTick = old.wingbeatTick ?? 0;
  const limit = settings.jumpsPerAirtime ?? 1;
  if (presses > 0 && canFlap(player, tick, duringWingbeat) && (limit === "unlimited" || jumpsUsed < limit)) {
    jumpsUsed++;
    flapCount++;
    const impulse = duringWingbeat ? bumpOnJumpLift(settings.bumpOnJump) : Math.max(boost, gravity * (flapTicks + 2));
    velocityY = Math.max(-maxRise, velocityY - impulse);
    if (!duringWingbeat) {
      flapUntilTick = tick + flapTicks;
      wingbeatCount++;
      wingbeatTick = tick;
    }
  }
  velocityY = Math.min(maxFall, velocityY + gravity);
  const horizontal = move(player.position, { x: input.x * horizontalSpeed(settings.forwardSpeed), y: 0 }, player.radius);
  const position = move(horizontal, { x: 0, y: velocityY }, player.radius);
  const hit = Math.abs(position.y - horizontal.y - velocityY) > 0.01;
  const grounded = hit && velocityY > 0;
  if (hit) velocityY = 0;
  if (grounded) jumpsUsed = 0;
  return {
    position,
    state: { ...old, velocityY, grounded, jumpsUsed, flapCount, flapUntilTick, wingbeatCount, wingbeatTick,
      flapTick: flapCount !== (old.flapCount ?? 0) ? tick : old.flapTick ?? 0,
      facing: input.x ? input.x > 0 ? "east" : "west" : old.facing,
      moving: position.x !== player.position.x }
  };
}

export function handleFlapKey(event, eventName, keys, dispatch, enabled, controlMode = "keyboard-only") {
  if (!enabled || controlMode !== "keyboard-only" || event.code !== "Space") return false;
  event.preventDefault();
  if (eventName === "keydown") {
    if (!event.repeat && !keys.has("Space")) dispatch({ type: "flap" });
    keys.add("Space");
  } else keys.delete("Space");
  return true;
}

export function bindFlapPointer(canvas, keys, dispatch, enabled, getControlMode, signal) {
  if (!enabled) return;
  canvas.addEventListener("contextmenu", event => {
    if (getControlMode() === "keyboard-mouse") event.preventDefault();
  }, { signal });
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 2 || getControlMode() !== "keyboard-mouse") return;
    event.preventDefault();
    canvas.focus();
    if (!keys.has("MouseRight")) dispatch({ type: "flap" });
    keys.add("MouseRight");
  }, { signal });
  window.addEventListener("pointerup", event => {
    if (event.button === 2) keys.delete("MouseRight");
  }, { signal });
}
