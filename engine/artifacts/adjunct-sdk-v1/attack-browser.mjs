// Browser adapter. Only intent goes over the wire, never a damage value or hit list.
export function attackControls(canvas, signal, flap = false) {
  const held = new Set();
  let aim,
    pressed = false,
    run = false,
    jump = false;
  function press(key) {
    if (!held.size) pressed = true;
    held.add(key);
  }
  function reset() {
    held.clear();
    aim = null;
    run = pressed = jump = false;
  }
  const on = (target, name, handler) => target.addEventListener(name, handler, { signal });
  on(canvas, "keydown", (e) => {
    if (e.code.startsWith("Shift")) run = true;
    if (e.code === "KeyF" && !e.repeat) {
      press("key");
      e.preventDefault();
    }
    if (flap && e.code === "Space" && !e.repeat) {
      jump = true;
      e.preventDefault();
    }
  });
  on(window, "keyup", (e) => {
    if (e.code.startsWith("Shift")) run = false;
    if (e.code === "KeyF") held.delete("key");
  });
  function point(e) {
    const b = canvas.getBoundingClientRect();
    aim = { x: e.clientX - b.left, y: e.clientY - b.top };
  }
  on(canvas, "pointerdown", (e) => {
    canvas.focus();
    if (e.button === 0) {
      press("pointer");
      point(e);
    }
    if (flap && e.button === 2) jump = true;
  });
  on(canvas, "pointermove", (e) => {
    if (held.has("pointer")) point(e);
  });
  on(window, "pointerup", (e) => {
    if (e.button === 0) held.delete("pointer");
  });
  on(window, "pointercancel", reset);
  on(canvas, "blur", reset);
  on(window, "blur", reset);
  if (flap) on(canvas, "contextmenu", (e) => e.preventDefault());
  return (x, y) => {
    const pad = document.activeElement === canvas && navigator.getGamepads?.()?.[0];
    if (pad?.buttons?.[7]?.pressed) press("pad");
    else held.delete("pad");
    const dx = aim ? aim.x - x : 0,
      dy = aim ? aim.y - y : 0,
      len = Math.hypot(dx, dy) || 1;
    const input = {
      attackHeld: held.size > 0,
      attackPressed: pressed,
      aimDX: dx / len,
      aimDY: dy / len,
      flapPressed: jump,
      run,
    };
    pressed = jump = false;
    if (!held.has("pointer")) aim = null;
    return input;
  };
}
export function drawSprite(ctx, image, sheet, age, x, y, mirror = false, size = 0) {
  if (!image || !image.width) return false;
  let col = 0,
    row = 0,
    w = image.naturalWidth || image.width,
    h = image.naturalHeight || image.height;
  if (sheet) {
    let time = age % sheet.delays.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < sheet.delays.length - 1 && time >= sheet.delays[i]) time -= sheet.delays[i++];
    w /= sheet.columns;
    h /= Math.ceil(sheet.delays.length / sheet.columns);
    col = i % sheet.columns;
    row = Math.floor(i / sheet.columns);
  }
  const scale = size ? size / Math.max(w, h) : Math.min(1, 128 / Math.max(w, h));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(mirror ? -scale : scale, scale);
  ctx.drawImage(image, col * w, row * h, w, h, -w / 2, -h / 2, w, h);
  ctx.restore();
  return true;
}
export function drawEffects(ctx, effects, imageFor, sheets = {}) {
  for (const s of effects) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.dy, s.dx));
    const half = (s.angle * Math.PI) / 360;
    ctx.beginPath();
    if (s.angle !== 360) ctx.moveTo(0, 0);
    ctx.arc(0, 0, s.radius, -half, half);
    ctx.closePath();
    const image = s.assetId && imageFor(s.assetId, s.ageMs);
    if (image) {
      ctx.clip();
      drawSprite(ctx, image, sheets[s.assetId], s.ageMs, 0, 0, false, s.radius * 2);
    } else {
      ctx.fillStyle = "rgba(255,173,60,0.4)";
      ctx.fill();
      ctx.strokeStyle = "#ffdd87";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawComputerCharacters(ctx, view, imageFor, sheets = {}) {
  for (const a of view.characters ?? []) {
    if (a.group === "players" || a.hp <= 0) continue;
    const pose = view.poses.find((p) => p.owner === a.id && p.assetId);
    const id = pose?.assetId || a.image;
    ctx.save();
    const color = a.group === "npcs" ? "#27c2ad" : "#ef555b";
    if (
      !id ||
      !drawSprite(ctx, imageFor(id), sheets[id], pose?.ageMs ?? a.ageMs, a.x, a.y, pose?.mirror ?? a.mirror)
    ) {
      ctx.fillStyle = color;
      ctx.fillRect(a.x - 8, a.y - 8, 16, 16);
    }
    ctx.fillStyle = "#1e222c";
    ctx.fillRect(a.x - 16, a.y - 19, 32, 4);
    ctx.fillStyle = color;
    ctx.fillRect(a.x - 16, a.y - 19, (32 * a.hp) / a.maxHp, 4);
    ctx.textAlign = "center";
    ctx.font = "bold 12px sans-serif";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#171a24";
    ctx.strokeText(a.name, a.x, a.y - 23);
    ctx.fillStyle = "#fff";
    ctx.fillText(a.name, a.x, a.y - 23);
    ctx.restore();
  }
}
