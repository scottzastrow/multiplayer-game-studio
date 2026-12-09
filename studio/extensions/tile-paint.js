// A strip is one ordinary PNG placement with a three-piece drawing recipe.
// Share the exact same source rectangles between the preview, Play and ZIP.
export const TILE_SLOTS = ["beginning", "middle", "end"];

export function tileParts(recipe, catalog) {
  if (!recipe || Object.keys(recipe).sort().join(",") !== "beginning,end,middle" ||
      !TILE_SLOTS.every(slot => {
        const asset = catalog[recipe[slot]];
        return typeof recipe[slot] === "string" && asset?.imported && asset.type === "prop" &&
          (asset.importedInfo.format ?? "png") === "png" && asset.importedInfo.category === "prop";
      })) throw new TypeError("Choose a PNG prop for Beginning, Middle and End.");
  const [first, middle, last] = TILE_SLOTS.map(slot => catalog[recipe[slot]].size);
  const minimum = first.width + last.width + 1;
  const height = Math.max(first.height, middle.height, last.height);
  if (minimum > 2048) throw new RangeError("Choose shorter ends to leave room for the middle within 2048 px.");
  return { first, middle, last, minimum, height };
}

export function validateTilePaint(object, catalog) {
  if (object.tilePaint === undefined) return;
  const { minimum, height } = tileParts(object.tilePaint, catalog);
  if (!object.size || object.assetId !== object.tilePaint.middle || object.size.width < minimum ||
      !(object.size.height === height || object.size.height === Math.max(32, height)) ||
      object.scrollingBackground) {
    throw new TypeError(`Tile Paint needs at least ${minimum} px of width and its original ${height} px height.`);
  }
}

export function planTilePaint(recipe, catalog, start, endX, bounds, snap) {
  const { minimum, height: natural } = tileParts(recipe, catalog);
  const step = snap ? 32 : 1;
  const align = n => Math.round(n / step) * step;
  const height = snap ? Math.max(32, natural) : natural;
  const anchor = align(start.x), y = align(start.y);
  const leftward = endX < start.x;
  const available = Math.min(2048, leftward ? anchor : bounds.width - anchor);
  const width = Math.min(Math.floor(available / step) * step,
    Math.max(Math.ceil(minimum / step) * step, Math.abs(align(endX) - anchor)));
  if (width < minimum || anchor < 0 || anchor > bounds.width || y < 0 || y + height > bounds.height) {
    throw new RangeError("The platform needs room for both ends and the middle inside this section.");
  }
  const x = leftward ? anchor - width : anchor;
  const asset = catalog[recipe.middle];
  const pivot = { x: Math.round(asset.pivot.x * width / asset.size.width),
    y: Math.round(asset.pivot.y * height / asset.size.height) };
  return {
    tilePaint: { ...recipe }, size: { width, height },
    transform: { x: x + pivot.x, y: y + pivot.y },
    collision: { x: -pivot.x, y: -pivot.y, width, height: Math.floor(height / step) * step }
  };
}

export function forEachTile(width, [first, middle, last], draw) {
  const stop = width - last.width;
  if (first.width >= stop || !middle.width) throw new RangeError("Tile Paint requires a visible middle.");
  draw(0, 0, first.width);
  for (let x = first.width; x < stop; x += middle.width) draw(1, x, Math.min(middle.width, stop - x));
  draw(2, stop, last.width);
}

export function drawTilePaint(context, images, recipe, bounds) {
  const pieces = TILE_SLOTS.map(slot => images[recipe[slot]]);
  const sizes = pieces.map(image => ({ width: image.naturalWidth, height: image.naturalHeight }));
  forEachTile(bounds.width, sizes, (i, x, width) => {
    const height = sizes[i].height;
    context.drawImage(pieces[i], 0, 0, width, height, bounds.x + x, bounds.y, width, height);
  });
}

// Keep authored insets at both ends, even when the width changes repeatedly.
export function resizeTilePaint(object, catalog, bounds, width, fromLeft = false) {
  const { minimum } = tileParts(object.tilePaint, catalog);
  if (!Number.isInteger(width) || width < minimum || width > 2048) {
    throw new RangeError(`Platform width must be ${minimum}–2048 px.`);
  }
  const asset = catalog[object.assetId];
  const pivot = Math.round(asset.pivot.x * width / asset.size.width);
  const delta = width - bounds.width;
  const resize = box => {
    if (box.width + delta <= 0) throw new RangeError("Leave room for the edited collider.");
    return { ...box, x: box.x + object.transform.x - bounds.x - pivot, width: box.width + delta };
  };
  return { ...object, size: { ...object.size, width },
    transform: { ...object.transform, x: bounds.x + pivot - (fromLeft ? delta : 0) },
    collision: object.collision && resize(object.collision),
    ...(object.attachedColliders ? { attachedColliders: object.attachedColliders.map(resize) } : {}) };
}
