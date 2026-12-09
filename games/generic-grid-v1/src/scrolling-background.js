import { panoramaBounds } from "../../../studio/world-coordinates.js";
import { heatFrame, pointHeat, shapeHeat } from "../../../studio/extensions/heat-field.js";
import { placementColliders } from "../../../studio/imported-collision.js";
import { createCircleMover } from "./exact-collision.js";

const wrap = (value, period) => ((value % period) + period) % period;

export function validateScrollingBackground(object, asset) {
  if (object.scrollingBackground === undefined) return;
  if (object.scrollingBackground !== true || !asset.imported) {
    throw new TypeError("A scrolling background requires imported PNG/GIF artwork.");
  }
}

export function createScrollingBackground(sections, catalog, artwork) {
  const backgrounds = sections.flatMap(section => section.document.objects
    .filter(object => object.scrollingBackground).map(object => ({ section, object })));
  if (!backgrounds.length) return null;
  const { section, object } = backgrounds[0];
  const { document, origin = { x: 0, y: 0 } } = section;
  if (backgrounds.length !== 1 || sections.length !== 1) {
    throw new Error("Scrolling backgrounds require exactly one background in one playable section.");
  }
  if (document.playableBoundary) {
    throw new Error("Reset the custom playable boundary before Play: the scrolling panorama defines the playable span.");
  }
  const animation = artwork?.heat?.[object.assetId];
  if (!animation) throw new Error("Scrolling background artwork is not prepared. Assign an imported PNG/GIF before Play.");
  const bounds = { ...origin, ...panoramaBounds(document, catalog) };
  const period = bounds.width;
  const colliders = document.objects.flatMap(placementColliders).flatMap(rect =>
    [-period, 0, period].map(offset => ({
      ...rect, x: rect.x + origin.x + offset, y: rect.y + origin.y
    })));
  const move = createCircleMover((position, delta, radius) => ({
    x: position.x + delta.x,
    y: Math.max(bounds.y + radius, Math.min(bounds.y + bounds.height - radius, position.y + delta.y))
  }), colliders);
  // The public entity store is section-bounded; panorama actors belong to this periodic world.
  const actors = new Map();
  let seconds = 0;
  let viewport = { x: 0, width: period };
  return {
    bounds, period,
    authoredSpawn(spawn) {
      const start = document.objects.find(candidate => candidate.type === "spawn" && candidate.id === spawn.id);
      if (!start) throw new Error("Missing panorama player start.");
      return { ...spawn, position: { x: origin.x + start.transform.x + 16, y: origin.y + start.transform.y + 16 } };
    },
    get viewport() { return viewport; },
    wrapX(x) { return bounds.x + wrap(x - bounds.x, period); },
    nearestX(x, around) { return x + Math.round((around - x) / period) * period; },
    entities: {
      add(entity) {
        if (actors.has(entity.id)) throw new Error(`Duplicate panorama actor: ${entity.id}.`);
        actors.set(entity.id, entity);
      },
      get(id) { return actors.get(id); },
      values() { return [...actors.values()]; },
      update(id, update) {
        if (!actors.has(id)) throw new Error(`Missing panorama actor: ${id}.`);
        actors.set(id, update(actors.get(id)));
      }
    },
    matches(candidate, design) { return candidate.id === object.id && design.id === document.id; },
    isWalkable(position, radius) {
      return position.x >= bounds.x && position.x < bounds.x + period &&
        position.y >= bounds.y + radius && position.y <= bounds.y + bounds.height - radius &&
        !colliders.some(rect => {
          const x = Math.max(rect.x, Math.min(position.x, rect.x + rect.width));
          const y = Math.max(rect.y, Math.min(position.y, rect.y + rect.height));
          return (position.x - x) ** 2 + (position.y - y) ** 2 < radius ** 2;
        });
    },
    moveCircle(position, delta, radius) {
      const next = move(position, delta, radius);
      return { ...next, x: bounds.x + wrap(next.x - bounds.x, period) };
    },
    step(dt) { seconds += dt; },
    snapshot() { return { seconds }; },
    restore(snapshot) { ({ seconds } = snapshot); },
    sample(frame, point, sourceBounds = bounds) {
      const x = sourceBounds.x + wrap(point.x - sourceBounds.x, period);
      return Math.max(...[-period, 0, period].map(offset =>
        pointHeat(frame, sourceBounds, { ...point, x: x + offset })));
    },
    sampleShape(frame, shape, sourceBounds = bounds) {
      const x = sourceBounds.x + wrap(shape.x - sourceBounds.x, period);
      return Math.max(...[-period, 0, period].map(offset => shapeHeat(frame, sourceBounds, { ...shape, x: x + offset })));
    },
    drawCopies(context, draw) {
      for (let index = Math.floor(viewport.x / period); index < Math.ceil((viewport.x + viewport.width) / period); index++) {
        context.save();
        context.translate(index * period, 0);
        draw();
        context.restore();
      }
    },
    draw(context) {
      const index = heatFrame(animation, seconds).index;
      const frame = animation.frames[index];
      context.save();
      context.beginPath();
      context.rect(0, 0, bounds.width, bounds.height);
      context.clip();
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(animation.visual?.frame(index) ?? frame.canvas, 0, 0, period, bounds.height);
      context.restore();
    },
    view(width, height, position) {
      const zoom = height / bounds.height;
      const visibleWidth = width / zoom;
      const x = position.x - visibleWidth / 2;
      viewport = { x: x - bounds.x, width: visibleWidth };
      return { zoom, x, y: bounds.y };
    }
  };
}
