// Both Play paths use the exact movement step shipped with the Attack companion SDK.
export { SIDE_VIEW_PHYSICS, bumpOnJumpLift, heldMovement, canFlap, stepSideView }
  from "../../../engine/artifacts/adjunct-sdk-v1/attack.mjs";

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
