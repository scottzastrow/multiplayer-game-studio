// Pixel heat is deliberately independent of blocking geometry and render time.
export function pixelHeat(r, g, b, a) {
  if (a === 0 || r <= 64 || r < g || g < b || (r - b) / r < 0.5) return 0;
  return (0.15 + 0.85 * (g - b) / (r - b)) *
    (r - 64) / 191 * (r - b) / r * a / 255;
}

export function heatFrame(animation, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new TypeError("Heat time must be finite and nonnegative.");
  if (animation.frames.length === 1) return { index: 0, until: Infinity };
  const duration = animation.frames.reduce((sum, frame) => sum + frame.duration, 0);
  const cycle = Math.floor((seconds + 1e-10) / duration);
  if (cycle > animation.repeatCount) return { index: animation.frames.length - 1, until: Infinity };
  let end = cycle * duration;
  for (let index = 0; index < animation.frames.length; index++) {
    end += animation.frames[index].duration;
    if (seconds < end - 1e-10) return { index, until: end };
  }
  return heatFrame(animation, end + 1e-9);
}

export function integrateHeat(animation, start, dt, sample) {
  if (!Number.isFinite(dt) || dt < 0) throw new TypeError("Heat elapsed time must be finite and nonnegative.");
  let time = start, result = 0;
  const end = start + dt;
  while (time < end - 1e-10) {
    const { index, until } = heatFrame(animation, time);
    const next = Math.min(end, until);
    result += sample(animation.frames[index]) * (next - time);
    time = next;
  }
  return result;
}

export function pointHeat(frame, bounds, point) {
  const x = Math.floor((point.x - bounds.x) * frame.width / bounds.width);
  const y = Math.floor((point.y - bounds.y) * frame.height / bounds.height);
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return 0;
  const offset = (y * frame.width + x) * 4;
  return pixelHeat(...frame.pixels.subarray(offset, offset + 4));
}

export function shapeHeat(frame, bounds, shape) {
  const box = shape.radius === undefined ? shape : {
    x: shape.x - shape.radius, y: shape.y - shape.radius,
    width: shape.radius * 2, height: shape.radius * 2
  };
  const sx = bounds.width / frame.width, sy = bounds.height / frame.height;
  const left = Math.max(0, Math.floor((box.x - bounds.x) / sx));
  const top = Math.max(0, Math.floor((box.y - bounds.y) / sy));
  const right = Math.min(frame.width, Math.ceil((box.x + box.width - bounds.x) / sx));
  const bottom = Math.min(frame.height, Math.ceil((box.y + box.height - bounds.y) / sy));
  let heat = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (shape.radius !== undefined) {
        const px = Math.max(bounds.x + x * sx, Math.min(shape.x, bounds.x + (x + 1) * sx));
        const py = Math.max(bounds.y + y * sy, Math.min(shape.y, bounds.y + (y + 1) * sy));
        if ((px - shape.x) ** 2 + (py - shape.y) ** 2 >= shape.radius ** 2) continue;
      }
      const offset = (y * frame.width + x) * 4;
      heat = Math.max(heat, pixelHeat(...frame.pixels.subarray(offset, offset + 4)));
      if (heat === 1) return heat;
    }
  }
  return heat;
}
