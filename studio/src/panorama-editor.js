import { preparePanorama } from "../extensions/heat-artwork.js";
import { pixelHeat, pointHeat } from "../extensions/heat-field.js";

function heatOverlay(frame) {
  const canvas = document.createElement("canvas");
  canvas.width = frame.width;
  canvas.height = frame.height;
  const ctx = canvas.getContext("2d");
  const output = ctx.createImageData(frame.width, frame.height);
  const p = frame.pixels;
  for (let i = 0; i < p.length; i += 4) {
    const heat = pixelHeat(p[i], p[i + 1], p[i + 2], p[i + 3]);
    // Darken cool regions. Highlight even weak sources, preserving zero.
    output.data[i] = heat ? 255 : 10;
    output.data[i + 1] = heat ? Math.round(230 * heat) : 23;
    output.data[i + 2] = heat ? 24 : 42;
    output.data[i + 3] = heat ? 220 : 155;
  }
  ctx.putImageData(output, 0, 0);
  return canvas;
}

// A frozen frame makes fine placement repeatable. Scrub to compare an
// eruption with its heat at exactly the same simulation frame.
export function panoramaEditor(redraw, query) {
  const el = id => query("#" + id);
  const bar = el("panorama-tools"), scrub = el("panorama-frame"), heat = el("panorama-heat");
  let source, animation, frame, mask, bounds, index = 0, point, error;
  function readout() {
    const inside = point && bounds && point.x >= 0 && point.y >= 0 && point.x < bounds.width && point.y < bounds.height;
    el("panorama-point").textContent = inside
      ? `X ${Math.floor(point.x)}  Y ${Math.floor(point.y)}` +
        (frame && heat.checked ? `  ·  ${(100 * pointHeat(frame, { x: 0, y: 0, ...bounds }, point)).toFixed(1)}% heat` : "")
      : bounds ? `${Math.round(bounds.width)} × ${bounds.height}` : "";
  }
  scrub.addEventListener("input", () => { index = Number(scrub.value); redraw(); });
  heat.addEventListener("change", redraw);
  return {
    reset() {
      source = animation = mask = frame = bounds = point = error = null;
      index = 0;
      heat.checked = false;
      bar.hidden = true;
    },
    point(value) { point = value; readout(); },
    projection(design, span, catalog, artwork) {
      bounds = span;
      const bg = design.objects.find(o => o.scrollingBackground);
      const image = artwork.imported[bg.assetId];
      if (source !== image) {
        source = image;
        frame = mask = animation = error = null;
        index = 0;
        if (image) preparePanorama(bg.assetId, image, catalog[bg.assetId]).then(result => {
          if (source === image) { animation = result; redraw(); }
        }).catch(reason => {
          if (source === image) { error = reason.message; redraw(); }
        });
      }
      const next = animation?.frames[index];
      if (frame !== next) { mask = null; frame = next; }
      const visual = animation?.visual?.frame(index, redraw);
      const count = animation?.frames.length ?? 0;
      scrub.max = String(Math.max(0, count - 1));
      scrub.value = String(index);
      scrub.disabled = count < 2;
      heat.disabled = !frame;
      el("panorama-counter").textContent = count ? `${index + 1}/${count}` : "—";
      const info = el("panorama-info");
      info.textContent = error ? "Heat unavailable ⓘ" : !frame ? "Loading…" :
        visual ? `${visual.width} × ${visual.height} HD` : `${frame.width} × ${frame.height}`;
      info.title = error ?? "Source resolution. Heat is sampled from the imported image.";
      readout();
      return {
        bounds, period: bounds.width, matches: candidate => candidate.id === bg.id,
        draw(ctx) {
          if (!image) return;
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(visual ?? frame?.canvas ?? image, 0, 0, span.width, span.height);
          if (heat.checked && frame) {
            ctx.imageSmoothingEnabled = false;
            mask ??= heatOverlay(frame);
            ctx.drawImage(mask, 0, 0, span.width, span.height);
          }
          ctx.restore();
        }
      };
    }
  };
}

export function panelGuides(ctx, span, origin, zoom, cameraX, viewportWidth) {
  const step = span.height;
  if (step * zoom < 34) return;
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.lineWidth = 1 / zoom;
  ctx.font = `600 ${12 / zoom}px system-ui`;
  ctx.strokeStyle = "#ffda86ba";
  ctx.setLineDash([6 / zoom, 5 / zoom]);
  const start = Math.max(0, Math.floor((cameraX - origin.x) / step));
  for (let i = start; i * step < Math.min(span.width, cameraX - origin.x + viewportWidth / zoom); i++) {
    const x = i * step;
    if (i) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, span.height); ctx.stroke();
    }
    ctx.fillStyle = "#162134dc";
    ctx.fillRect(x + 4 / zoom, 4 / zoom, 27 / zoom, 20 / zoom);
    ctx.fillStyle = "#ffe0a4";
    ctx.fillText(String(i + 1).padStart(2, "0"), x + 9 / zoom, 18 / zoom);
  }
  ctx.restore();
}
