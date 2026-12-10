import { colliderDragMode, dragCollider } from "../imported-collision.js";

export function boxResizeHandles(bounds) {
  return [
    { x: bounds.x, y: bounds.y, direction: { x: -1, y: -1 } },
    { x: bounds.x + bounds.width / 2, y: bounds.y, direction: { x: 0, y: -1 } },
    { x: bounds.x + bounds.width, y: bounds.y, direction: { x: 1, y: -1 } },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2, direction: { x: 1, y: 0 } },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height, direction: { x: 1, y: 1 } },
    { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height, direction: { x: 0, y: 1 } },
    { x: bounds.x, y: bounds.y + bounds.height, direction: { x: -1, y: 1 } },
    { x: bounds.x, y: bounds.y + bounds.height / 2, direction: { x: -1, y: 0 } }
  ];
}

export function drawColliderBox(context, rect, { selected = false, zoom = 1, heat = false } = {}) {
  const unit = 1 / zoom;
  const color = heat ? "#ffab38" : "#ff6670";
  context.save();
  context.setLineDash([]);
  context.fillStyle = heat ? "#ff890032" : "#db718240";
  context.strokeStyle = color;
  context.lineWidth = (selected ? 2 : 1) * unit;
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);
  if (selected) {
    const handle = 8 * unit;
    context.lineWidth = unit;
    for (const { x, y } of boxResizeHandles(rect)) {
      context.fillStyle = "#111820";
      context.fillRect(x - handle / 2 - unit, y - handle / 2 - unit, handle + 2 * unit, handle + 2 * unit);
      context.strokeRect(x - handle / 2 - unit, y - handle / 2 - unit, handle + 2 * unit, handle + 2 * unit);
      context.fillStyle = color;
      context.fillRect(x - handle / 2, y - handle / 2, handle, handle);
    }
  }
  context.restore();
}

export function bindColliderPreview(canvas, getState, setRect) {
  let drag;
  const point = event => {
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.x) * canvas.width / bounds.width,
      y: (event.clientY - bounds.y) * canvas.height / bounds.height };
  };
  canvas.addEventListener("pointerdown", event => {
    const { rect } = getState();
    if (event.button !== 0 || !rect) return;
    const p = point(event), handle = 10 * canvas.width / canvas.getBoundingClientRect().width;
    const mode = colliderDragMode(rect, p, handle);
    if (!mode) return;
    event.preventDefault();
    drag = { point: p, rect: { ...rect }, mode };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!drag) return;
    const p = point(event), dx = Math.round(p.x - drag.point.x), dy = Math.round(p.y - drag.point.y);
    const rect = dragCollider(drag.rect, { x: dx, y: dy }, drag.mode,
      { x: 0, y: 0, width: canvas.width, height: canvas.height });
    setRect(rect);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(name, () => { drag = null; });
  }
}

export function drawColliderPreview(canvas, image, rect) {
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0);
  if (!rect) return;
  drawColliderBox(context, rect, { selected: true,
    zoom: (canvas.getBoundingClientRect().width || canvas.width) / canvas.width });
}
