export const MAX_ATTACHED_COLLIDERS = 16;

export function placementColliders(object) {
  return [
    ...(object.collision ? [{ id: "primary", ...object.collision,
      x: object.transform.x + object.collision.x, y: object.transform.y + object.collision.y }] : []),
    ...(object.attachedColliders ?? []).map(collider => ({
      ...collider, x: object.transform.x + collider.x, y: object.transform.y + collider.y
    }))
  ];
}

export function validateAttachedColliders(object, asset) {
  if (!Object.hasOwn(object, "attachedColliders")) return;
  if (!isEditablePng(asset) || !Array.isArray(object.attachedColliders) ||
      object.attachedColliders.length > MAX_ATTACHED_COLLIDERS) {
    throw new TypeError(`Attached colliders require a PNG placement and at most ${MAX_ATTACHED_COLLIDERS} boxes.`);
  }
  const bounds = importedBounds(object, asset);
  const ids = new Set();
  for (const collider of object.attachedColliders) {
    if (!collider || Object.keys(collider).sort().join(",") !== "height,id,width,x,y" ||
        typeof collider.id !== "string" || !/^box-[1-9]\d*$/.test(collider.id) || ids.has(collider.id)) {
      throw new TypeError("Attached collider IDs must be unique box-number identifiers.");
    }
    ids.add(collider.id);
    validateImageCollider({ x: collider.x + object.transform.x - bounds.x,
      y: collider.y + object.transform.y - bounds.y, width: collider.width, height: collider.height }, bounds);
  }
}

export function validateStandaloneCollider(object, bounds) {
  const rect = object.collision;
  if (!rect || Object.keys(rect).sort().join(",") !== "height,width,x,y") {
    throw new TypeError("A standalone collider requires a positive rectangle inside the map.");
  }
  return validateImageCollider({ ...rect, x: rect.x + object.transform.x,
    y: rect.y + object.transform.y }, bounds, "map");
}

export function isEditablePng(asset) {
  return Boolean(asset?.imported && (asset.importedInfo.format ?? "png") === "png");
}

export function validateImageCollider(rect, size, label = "PNG") {
  if (rect === null) return null;
  if (!rect || typeof rect !== "object" || Array.isArray(rect) ||
      Object.keys(rect).sort().join(",") !== "height,width,x,y" ||
      ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
      rect.x < 0 || rect.y < 0 || rect.width <= 0 || rect.height <= 0 ||
      rect.x + rect.width > size.width + 0.000001 ||
      rect.y + rect.height > size.height + 0.000001) {
    throw new TypeError(`Collider must be a positive rectangle inside the ${label} bounds.`);
  }
  return { ...rect };
}

export function importedBounds(object, asset) {
  if (asset.type === "collision" && object.collision) {
    return { ...object.collision, x: object.transform.x + object.collision.x,
      y: object.transform.y + object.collision.y };
  }
  const size = object.size ?? asset.size;
  if (object.tilePaint) return { ...size,
    x: object.transform.x - Math.round(asset.pivot.x * size.width / asset.size.width),
    y: object.transform.y - Math.round(asset.pivot.y * size.height / asset.size.height) };
  return { x: object.transform.x - asset.pivot.x * size.width / asset.size.width,
    y: object.transform.y - asset.pivot.y * size.height / asset.size.height, ...size };
}

export function validatePlacementSize(size, asset) {
  if (size === undefined) return;
  if (!isEditablePng(asset) || !size || Object.keys(size).sort().join(",") !== "height,width" ||
      ![size.width, size.height].every(value => Number.isInteger(value) && value >= 1 && value <= 2048)) {
    throw new TypeError("Only imported PNGs support placement sizes of 1-2048 whole pixels.");
  }
}

export function validatePlacementCollider(object, asset) {
  const bounds = importedBounds(object, asset);
  return validateImageCollider(object.collision === null ? null : {
    ...object.collision, x: object.collision.x + object.transform.x - bounds.x,
    y: object.collision.y + object.transform.y - bounds.y
  }, bounds);
}

export function colliderDragMode(rect, point, tolerance) {
  if (![rect?.x, rect?.y, rect?.width, rect?.height, point?.x, point?.y, tolerance].every(Number.isFinite) ||
      rect.width <= 0 || rect.height <= 0 || tolerance < 0) {
    throw new TypeError("Collider drag geometry must be finite and positive.");
  }
  const left = rect.x, right = rect.x + rect.width;
  const top = rect.y, bottom = rect.y + rect.height;
  const corners = [
    { x: left, y: top, direction: { x: -1, y: -1 } },
    { x: right, y: top, direction: { x: 1, y: -1 } },
    { x: right, y: bottom, direction: { x: 1, y: 1 } },
    { x: left, y: bottom, direction: { x: -1, y: 1 } }
  ];
  const corner = corners
    .map(candidate => ({ ...candidate, distance: Math.hypot(point.x - candidate.x, point.y - candidate.y) }))
    .filter(candidate => candidate.distance <= tolerance)
    .sort((a, b) => a.distance - b.distance)[0];
  if (corner) return { kind: "resize", direction: corner.direction };

  const withinVerticalEdge = point.y >= top - tolerance && point.y <= bottom + tolerance;
  const withinHorizontalEdge = point.x >= left - tolerance && point.x <= right + tolerance;
  const edges = [
    ...(withinVerticalEdge ? [
      { distance: Math.abs(point.x - left), direction: { x: -1, y: 0 } },
      { distance: Math.abs(point.x - right), direction: { x: 1, y: 0 } }
    ] : []),
    ...(withinHorizontalEdge ? [
      { distance: Math.abs(point.y - top), direction: { x: 0, y: -1 } },
      { distance: Math.abs(point.y - bottom), direction: { x: 0, y: 1 } }
    ] : [])
  ].filter(edge => edge.distance <= tolerance).sort((a, b) => a.distance - b.distance)[0];
  if (edges) return { kind: "resize", direction: edges.direction };

  if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) {
    return { kind: "move", direction: { x: 0, y: 0 } };
  }
  return null;
}

export function dragCollider(rect, delta, mode, bounds) {
  if (![rect?.x, rect?.y, rect?.width, rect?.height, delta?.x, delta?.y,
    bounds?.x, bounds?.y, bounds?.width, bounds?.height].every(Number.isFinite) ||
      rect.width <= 0 || rect.height <= 0 || bounds.width <= 0 || bounds.height <= 0 ||
      !["move", "resize"].includes(mode?.kind) ||
      ![-1, 0, 1].includes(mode.direction?.x) || ![-1, 0, 1].includes(mode.direction?.y) ||
      (mode.kind === "resize" && !mode.direction.x && !mode.direction.y)) {
    throw new TypeError("Collider drag update must have finite bounds and a valid direction.");
  }
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  if (mode.kind === "move") {
    return {
      ...rect,
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.width - rect.width, rect.x + delta.x)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.height - rect.height, rect.y + delta.y))
    };
  }
  let left = rect.x, edgeRight = right, top = rect.y, edgeBottom = bottom;
  if (mode.direction.x < 0) left = Math.max(bounds.x, Math.min(right - 1, left + delta.x));
  if (mode.direction.x > 0) edgeRight = Math.max(left + 1,
    Math.min(bounds.x + bounds.width, edgeRight + delta.x));
  if (mode.direction.y < 0) top = Math.max(bounds.y, Math.min(bottom - 1, top + delta.y));
  if (mode.direction.y > 0) edgeBottom = Math.max(top + 1,
    Math.min(bounds.y + bounds.height, edgeBottom + delta.y));
  return { ...rect, x: left, y: top, width: edgeRight - left, height: edgeBottom - top };
}

export function resizePngPlacement(object, asset, size) {
  validatePlacementSize(size, asset);
  const old = object.size ?? asset.size;
  const sx = size.width / old.width, sy = size.height / old.height;
  return { ...object, size: { ...size }, collision: object.collision ? {
    x: object.collision.x * sx, y: object.collision.y * sy,
    width: object.collision.width * sx, height: object.collision.height * sy
  } : null,
  ...(object.attachedColliders ? {
    attachedColliders: object.attachedColliders.map(collider => ({
      ...collider, x: collider.x * sx, y: collider.y * sy,
      width: collider.width * sx, height: collider.height * sy
    }))
  } : {}) };
}

export function resizePngPlacementFromHandle(object, asset, handle, point, bounds, mapBounds) {
  if (!handle || ![-1, 0, 1].includes(handle.x) || ![-1, 0, 1].includes(handle.y) ||
      (!handle.x && !handle.y) ||
      ![point?.x, point?.y, bounds?.x, bounds?.y, bounds?.width, bounds?.height,
        mapBounds?.width, mapBounds?.height].every(Number.isFinite)) {
    throw new TypeError("PNG resize handle, pointer and bounds must be finite.");
  }
  const old = object.size ?? asset.size;
  const anchorX = handle.x < 0 ? bounds.x + bounds.width
    : handle.x > 0 ? bounds.x : bounds.x + bounds.width / 2;
  const anchorY = handle.y < 0 ? bounds.y + bounds.height
    : handle.y > 0 ? bounds.y : bounds.y + bounds.height / 2;
  let scale;
  if (handle.x && handle.y) {
    const vectorX = handle.x * bounds.width, vectorY = handle.y * bounds.height;
    scale = ((point.x - anchorX) * vectorX + (point.y - anchorY) * vectorY) /
      (vectorX * vectorX + vectorY * vectorY);
  } else if (handle.x) {
    scale = (point.x - anchorX) / (handle.x * bounds.width);
  } else {
    scale = (point.y - anchorY) / (handle.y * bounds.height);
  }

  const maxWidth = Math.min(2048, handle.x < 0 ? anchorX
    : handle.x > 0 ? mapBounds.width - anchorX : 2 * Math.min(anchorX, mapBounds.width - anchorX));
  const maxHeight = Math.min(2048, handle.y < 0 ? anchorY
    : handle.y > 0 ? mapBounds.height - anchorY : 2 * Math.min(anchorY, mapBounds.height - anchorY));
  const minScale = Math.max(1 / old.width, 1 / old.height);
  const maxScale = Math.min(maxWidth / old.width, maxHeight / old.height);
  if (maxScale < minScale) throw new RangeError("PNG cannot be resized to fit within the map.");
  scale = Math.max(minScale, Math.min(maxScale, scale));
  const size = {
    width: Math.max(1, Math.min(2048, Math.round(old.width * scale))),
    height: Math.max(1, Math.min(2048, Math.round(old.height * scale)))
  };
  const left = handle.x < 0 ? anchorX - size.width
    : handle.x > 0 ? anchorX : anchorX - size.width / 2;
  const top = handle.y < 0 ? anchorY - size.height
    : handle.y > 0 ? anchorY : anchorY - size.height / 2;
  const pivotX = asset.pivot.x * size.width / asset.size.width;
  const pivotY = asset.pivot.y * size.height / asset.size.height;
  const transform = {
    x: Math.max(Math.ceil(pivotX), Math.min(Math.floor(mapBounds.width - size.width + pivotX),
      Math.round(left + pivotX))),
    y: Math.max(Math.ceil(pivotY), Math.min(Math.floor(mapBounds.height - size.height + pivotY),
      Math.round(top + pivotY)))
  };
  return { ...resizePngPlacement(object, asset, size), transform };
}
