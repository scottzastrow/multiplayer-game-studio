export const SECTION_SIZE = 2048;

export function sectionOrigin(gridX, gridY) {
  if (!Number.isSafeInteger(gridX) || !Number.isSafeInteger(gridY)) {
    throw new RangeError("Section grid coordinates must be safe integers.");
  }
  const x = gridX * SECTION_SIZE;
  const y = gridY * SECTION_SIZE;
  if (![x, y, x + SECTION_SIZE, y + SECTION_SIZE].every(Number.isSafeInteger)) {
    throw new RangeError("Section bounds exceed safe integer coordinates.");
  }
  return { x, y };
}

export function worldToSection(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError("World coordinates must be finite.");
  const gridX = Math.floor(x / SECTION_SIZE);
  const gridY = Math.floor(y / SECTION_SIZE);
  const origin = sectionOrigin(gridX, gridY);
  return { gridX, gridY, x: x - origin.x, y: y - origin.y };
}

export function sectionToWorld(gridX, gridY, x, y) {
  const origin = sectionOrigin(gridX, gridY);
  if (![x, y].every(value => Number.isFinite(value) && value >= 0 && value < SECTION_SIZE)) {
    throw new RangeError("Local coordinates must be within the section.");
  }
  return { x: origin.x + x, y: origin.y + y };
}

// A height-fitted panorama owns one continuous coordinate system. Its panel
// guides are visual only. The saved section and SDK grid keep their base size.
export function panoramaBounds(design, catalog) {
  const background = design?.objects?.find(object => object?.scrollingBackground === true);
  const size = catalog?.[background?.assetId]?.size;
  if (!background || !size) return null;
  const height = design.bounds.height;
  return { width: height * size.width / size.height, height };
}

export function authoringSpace(sections, catalog) {
  const single = sections.length === 1 ? sections[0] : null;
  const span = panoramaBounds(single?.document, catalog);
  const boundsOf = section => span ?? section.document.bounds;
  if (!span) return { locate: worldToSection, boundsOf };
  const { gridX, gridY } = single;
  const origin = sectionOrigin(gridX, gridY);
  return { boundsOf, locate(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError("World coordinates must be finite.");
    x -= origin.x;
    y -= origin.y;
    if (x < 0 || y < 0 || x >= span.width || y >= span.height) {
      // Keep out-of-span positions distinct even for a narrow panorama.
      return { gridX: null, gridY: null, x, y, outside: true };
    }
    return { gridX, gridY, x, y };
  } };
}
