import { validateImageCollider } from "./imported-collision.js";

export function importedAssetDefinition(record, model = "astraeum-floor-v2") {
  const generic = model === "generic-grid-v1";
  const png = (record.format ?? "png") === "png";
  const pivot = generic ? { x: 0, y: 0 } : { x: Math.floor(record.width / 2), y: record.height };
  const rect = validateImageCollider(record.collision ?? null, record);
  const collisionBox = png ? { ...(rect ?? { x: 0, y: 0, width: record.width, height: record.height }),
    x: (rect?.x ?? 0) - pivot.x, y: (rect?.y ?? 0) - pivot.y } : null;
  return Object.freeze({
    type: "prop",
    label: record.name,
    size: Object.freeze({ width: record.width, height: record.height }),
    pivot: Object.freeze(generic ? { x: 0, y: 0 } : { x: Math.floor(record.width / 2), y: record.height }),
    snap: Object.freeze(generic ? { x: 0, y: 0, forced: false } : { x: 16, y: 24, forced: false }),
    collision: png ? "optional" : "none",
    collisionBox,
    defaultCollision: rect ? { ...collisionBox } : null,
    unique: false,
    alpha: 1,
    artwork: null,
    imported: true,
    paint: record.category === "prop" ? "static" : null,
    importedInfo: Object.freeze({
      direction: record.direction,
      category: record.category,
      author: record.author,
      source: record.source,
      sha256: record.sha256,
      importId: record.importId,
      format: record.format
    }),
    play: "implemented",
    playVisible: true,
    playNote: record.format === "gif"
      ? "Animated artwork; Generic Grid can assign character artwork to Walk or Jump / Flap. No automatic collision, AI or combat."
      : "PNG artwork with optional attached rectangular collision; no AI or combat.",
    details: `${record.category} · ${record.width}×${record.height} px` +
      (record.direction ? ` · ${record.direction}` : "") +
      (record.format === "gif" ? " · animated; no collision" : ` · static; ${rect ? "Solid" : "Decorative"} default`)
  });
}
