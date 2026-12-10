import { authoringSpace, SECTION_SIZE, worldToSection, sectionOrigin } from "./world-coordinates.js";

export const TERRAIN_CELL_SIZE = 32;
export const MAX_STROKE_CELLS = 2 * (SECTION_SIZE / TERRAIN_CELL_SIZE) ** 2;

export function terrainRectangle(start, end) {
  const first = worldToSection(start.x, start.y);
  const last = worldToSection(end.x, end.y);
  const x = Math.floor(Math.min(start.x, end.x) / TERRAIN_CELL_SIZE) * TERRAIN_CELL_SIZE;
  const y = Math.floor(Math.min(start.y, end.y) / TERRAIN_CELL_SIZE) * TERRAIN_CELL_SIZE;
  const right = Math.floor(Math.max(start.x, end.x) / TERRAIN_CELL_SIZE) * TERRAIN_CELL_SIZE;
  const bottom = Math.floor(Math.max(start.y, end.y) / TERRAIN_CELL_SIZE) * TERRAIN_CELL_SIZE;
  const columns = (right - x) / TERRAIN_CELL_SIZE + 1;
  const rows = (bottom - y) / TERRAIN_CELL_SIZE + 1;
  const cellCount = columns * rows;
  const sectionCount = (Math.abs(first.gridX - last.gridX) + 1) * (Math.abs(first.gridY - last.gridY) + 1);
  if (![x, y, right, bottom, cellCount, sectionCount].every(Number.isSafeInteger)) {
    throw new RangeError("Rectangle exceeds safe world coordinates.");
  }
  return { x, y, columns, rows, cellCount, sectionCount };
}

export function* terrainRectangleCells(rectangle) {
  if (rectangle.cellCount > MAX_STROKE_CELLS) {
    throw new RangeError("Rectangle exceeds the two-section working set.");
  }
  for (let row = 0; row < rectangle.rows; row++) {
    for (let column = 0; column < rectangle.columns; column++) {
      yield { x: rectangle.x + column * TERRAIN_CELL_SIZE, y: rectangle.y + row * TERRAIN_CELL_SIZE };
    }
  }
}

export function isTerrainBrushAsset(asset) {
  return asset?.type === "terrain-tile" && !asset.unique &&
    asset.size?.width === TERRAIN_CELL_SIZE && asset.size?.height === TERRAIN_CELL_SIZE &&
    [asset.pivot?.x, asset.pivot?.y].every(Number.isSafeInteger) &&
    (!asset.snap?.forced || ((asset.snap.x - asset.pivot.x) % TERRAIN_CELL_SIZE === 0 &&
      (asset.snap.y - asset.pivot.y) % TERRAIN_CELL_SIZE === 0));
}

// Scale both axes from the horizontal section span. A scrolling panel is
// one map height wide. Limit the side once so the brush always stays square.
export function levelBrushScale(bounds, panorama = false, objectLimit = MAX_STROKE_CELLS) {
  const unit = panorama ? bounds.height : SECTION_SIZE;
  return {
    width: Math.max(1, bounds.width / unit),
    maxSide: Math.max(1, Math.floor(Math.min(bounds.width / TERRAIN_CELL_SIZE, bounds.height / TERRAIN_CELL_SIZE,
      Math.sqrt(Math.min(objectLimit, MAX_STROKE_CELLS)))))
  };
}

export function terrainBrushDimensions(size, scale) {
  if (![1, 2, 4, 8].includes(size)) throw new RangeError("Brush size must be one of the four listed presets.");
  const side = scale ? Math.min(Math.round(size * scale.width), scale.maxSide) : size;
  if (!Number.isSafeInteger(side) || side < 1) throw new RangeError("Invalid brush dimensions.");
  return { columns: side, rows: side };
}

export function terrainBrushFootprint(point, size = 1, scale) {
  worldToSection(point.x, point.y);
  const { columns } = terrainBrushDimensions(size, scale);
  const offset = Math.floor((columns - 1) / 2);
  const start = n => (Math.floor(n / TERRAIN_CELL_SIZE) - offset) * TERRAIN_CELL_SIZE;
  const side = columns * TERRAIN_CELL_SIZE;
  return { x: start(point.x), y: start(point.y), width: side, height: side };
}

export function rasterizeTerrainSegment(start, end) {
  worldToSection(start.x, start.y);
  worldToSection(end.x, end.y);
  const size = TERRAIN_CELL_SIZE;
  let x = Math.floor(start.x / size);
  let y = Math.floor(start.y / size);
  const endX = Math.floor(end.x / size);
  const endY = Math.floor(end.y / size);
  if (Math.abs(endX - x) + Math.abs(endY - y) + 1 > MAX_STROKE_CELLS) {
    throw new RangeError("Stroke exceeds the 8,192-cell working set. Use a smaller brush or a shorter stroke.");
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const deltaX = dx ? size / Math.abs(dx) : Infinity;
  const deltaY = dy ? size / Math.abs(dy) : Infinity;
  let nextX = dx ? ((x + (sx > 0 ? 1 : 0)) * size - start.x) / dx : Infinity;
  let nextY = dy ? ((y + (sy > 0 ? 1 : 0)) * size - start.y) / dy : Infinity;
  const cells = [];
  const add = (cx, cy) => cells.push({ x: cx * size, y: cy * size });
  add(x, y);
  while (x !== endX || y !== endY) {
    const tx = x === endX ? Infinity : nextX;
    const ty = y === endY ? Infinity : nextY;
    if (tx === ty) {
      // Include both side cells at a corner so a fast diagonal stays connected.
      add(x + sx, y);
      add(x, y + sy);
      x += sx;
      y += sy;
      nextX += deltaX;
      nextY += deltaY;
    } else if (tx < ty) {
      x += sx;
      nextX += deltaX;
    } else {
      y += sy;
      nextY += deltaY;
    }
    add(x, y);
    if (cells.length > MAX_STROKE_CELLS) throw new RangeError("Stroke exceeds the 8,192-cell working set. Use a smaller brush or a shorter stroke.");
  }
  return cells;
}

export function extendTerrainStroke(stroke, point) {
  if (stroke.error) return;
  try {
    for (const cell of rasterizeTerrainSegment(stroke.last ?? point, point)) {
      const footprint = terrainBrushFootprint(cell, stroke.brushSize ?? 1, stroke.scale);
      if (footprint.width * footprint.height > MAX_STROKE_CELLS * TERRAIN_CELL_SIZE ** 2) {
        throw new RangeError("Brush exceeds 8,192 cells. Choose a smaller size or turn off Scale with level.");
      }
      for (let y = footprint.y; y < footprint.y + footprint.height; y += TERRAIN_CELL_SIZE) {
        for (let x = footprint.x; x < footprint.x + footprint.width; x += TERRAIN_CELL_SIZE) {
          stroke.cells.set(`${x},${y}`, { x, y });
          if (stroke.cells.size > MAX_STROKE_CELLS) throw new RangeError("Stroke exceeds the 8,192-cell working set. Use a smaller brush or a shorter stroke.");
        }
      }
    }
    stroke.last = point;
  } catch (error) {
    stroke.error = error.message;
  }
}

export function planTerrainStroke(sections, cells, { assetId, assetCatalog, layerState, createObject, validate }) {
  const asset = assetCatalog[assetId];
  if (!isTerrainBrushAsset(asset)) throw new TypeError("Select a compatible single-cell terrain asset.");
  const { locate, boundsOf: extent } = authoringSpace(sections, assetCatalog);
  const byPosition = new Map();
  const ids = new Set();
  for (const section of sections) {
    sectionOrigin(section.gridX, section.gridY);
    const key = `${section.gridX},${section.gridY}`;
    if (byPosition.has(key) || ids.has(section.sectionId)) throw new TypeError("Duplicate world section membership.");
    byPosition.set(key, section);
    ids.add(section.sectionId);
  }
  const targets = new Map();
  for (const cell of cells) {
    if (![cell.x, cell.y].every(value => Number.isSafeInteger(value) && value % TERRAIN_CELL_SIZE === 0)) {
      throw new RangeError("Stroke cells must be on the continuous 32px world grid.");
    }
    const local = locate(cell.x, cell.y);
    const section = byPosition.get(`${local.gridX},${local.gridY}`);
    const label = `Section (${local.gridX}, ${local.gridY})`;
    if (!section?.document) throw new TypeError(`${label} is missing or unloaded; no sections were changed.`);
    if (layerState.locked || !layerState.visible) {
      throw new TypeError(`${label}: Terrain is ${layerState.locked ? "locked; unlock it" : "hidden; show it"} before painting.`);
    }
    if (!targets.has(section)) targets.set(section, new Map());
    targets.get(section).set(`${local.x},${local.y}`, local);
  }
  const updates = [];
  for (const [section, locations] of targets) {
    try {
      const original = section.document;
      if (original.id !== section.mapId || original.cellSize !== TERRAIN_CELL_SIZE ||
          ![original.bounds.width, original.bounds.height].every(size =>
            Number.isInteger(size) && size >= 2 * TERRAIN_CELL_SIZE &&
            size <= SECTION_SIZE && size % TERRAIN_CELL_SIZE === 0)) {
        throw new TypeError("Incompatible section identity or dimensions.");
      }
      validate(structuredClone(original));
      for (const local of locations.values()) {
        if (local.x + TERRAIN_CELL_SIZE > extent(section).width ||
            local.y + TERRAIN_CELL_SIZE > original.bounds.height) {
          throw new RangeError("Terrain cell is outside the saved map bounds; expand the map explicitly before painting there.");
        }
      }
      const next = structuredClone(original);
      const occupied = new Map(next.objects.filter(object => object.type === "terrain-tile").map(object => {
        const definition = assetCatalog[object.assetId];
        return [`${object.transform.x - definition.pivot.x},${object.transform.y - definition.pivot.y}`, object];
      }));
      const objectIds = new Set(next.objects.map(object => object.id));
      let order = Math.max(-1, ...next.objects.filter(object => object.layer === "terrain").map(object => object.order)) + 1;
      let number = 1;
      for (const [key, local] of locations) {
        const existing = occupied.get(key);
        if (existing?.assetId === assetId) continue;
        let id = existing?.id;
        if (!id) {
          while (objectIds.has(`terrain-brush-${number}`)) number++;
          id = `terrain-brush-${number++}`;
          objectIds.add(id);
        }
        const object = createObject(id, assetId, {
          x: local.x + asset.pivot.x, y: local.y + asset.pivot.y
        }, existing ? existing.order : order++);
        if (existing) next.objects[next.objects.indexOf(existing)] = object;
        else next.objects.push(object);
      }
      const document = validate(next);
      if (new TextEncoder().encode(JSON.stringify(document)).byteLength > 2_000_000) {
        throw new RangeError("Section exceeds the 2 MB document limit.");
      }
      if (JSON.stringify(document) !== JSON.stringify(original)) updates.push({ sectionId: section.sectionId, document });
    } catch (error) {
      throw new TypeError(`Section (${section.gridX}, ${section.gridY}): ${error.message}`);
    }
  }
  return updates;
}
