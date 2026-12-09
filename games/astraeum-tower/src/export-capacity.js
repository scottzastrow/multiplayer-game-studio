import { floorDocumentGrid, MAP_CELL_SIZE } from "./project.js";
import { blockedSectionCells, cellRectangles, defaultBoundaryCells, playableBoundaryCells } from "../../../studio/playable-boundaries.js";
import { sectionOrigin } from "../../../studio/world-coordinates.js";

export function exportObjectKind(object) {
  if (object.assetId === "spawn-aries") return "player-spawn";
  if (object.assetId === "collision-box") return "collision";
  return object.collision ? "colliding-object" : "object";
}

export function exportSectionBlockers(section, playable, assetCatalog) {
  const origin = sectionOrigin(section.gridX, section.gridY);
  const grid = floorDocumentGrid(section.document, assetCatalog);
  const blocked = blockedSectionCells(section.document.bounds, origin, playable, grid);
  const rectangles = cellRectangles(blocked)
    .map(rectangle => ({
      x: rectangle.x * MAP_CELL_SIZE,
      y: rectangle.y * MAP_CELL_SIZE,
      width: rectangle.width * MAP_CELL_SIZE,
      height: rectangle.height * MAP_CELL_SIZE
    }));
  return { blocked, rectangles };
}

export function countSectionExportObjects(section, sections, boundary, assetCatalog) {
  const positions = sections.map(({ gridX, gridY, document }) => ({ gridX, gridY, document }));
  const playable = boundary ? playableBoundaryCells(boundary, positions) : defaultBoundaryCells(positions);
  let count = exportSectionBlockers(section, playable, assetCatalog).rectangles.length;
  for (const object of section.document.objects) {
    const kind = exportObjectKind(object);
    if (kind === "collision") count += 1;
    else if (kind === "colliding-object") count += 2;
    else if (kind === "object") count += 1;
    count += object.attachedColliders?.length ?? 0;
  }
  return count;
}
