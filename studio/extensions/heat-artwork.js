import { drawTilePaint } from "./tile-paint.js";
import { openVisualMaster } from "./panorama-visual.js";
export const MAX_HEAT_PIXELS = 16 * 1024 * 1024;

export async function decodeHeatArtwork(image, format, maxPixels = MAX_HEAT_PIXELS) {
  const width = image.naturalWidth, height = image.naturalHeight;
  const frames = [];
  const capture = (source, duration) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas pixel access is required for Heat Fields.");
    context.drawImage(source, 0, 0, width, height);
    frames.push({ width, height, duration, canvas, pixels: context.getImageData(0, 0, width, height).data });
  };
  let repeatCount = 0;
  if (format !== "gif") {
    if (width * height > maxPixels) throw new Error("Artwork exceeds the decoded pixel limit.");
    capture(image, 1);
  } else {
    if (!globalThis.ImageDecoder || !await ImageDecoder.isTypeSupported("image/gif")) {
      throw new Error("Animated Heat Fields require a browser with ImageDecoder GIF support (current Chrome or Edge).");
    }
    const response = await fetch(image.src);
    if (!response.ok) throw new Error("Could not read the assigned Heat Field GIF.");
    const decoder = new ImageDecoder({ data: await response.arrayBuffer(), type: "image/gif" });
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      if (!track || !track.frameCount || width * height * track.frameCount > maxPixels ||
          track.frameCount > 512) {
        throw new Error(`Heat/background GIFs require 1-512 frames and at most ${maxPixels / 1048576} million decoded pixels.`);
      }
      repeatCount = track.repetitionCount;
      for (let index = 0; index < track.frameCount; index++) {
        const { image: frame } = await decoder.decode({ frameIndex: index, completeFramesOnly: true });
        try {
          capture(frame, frame.duration >= 20000 ? frame.duration / 1000000 : 0.1);
        } finally { frame.close(); }
      }
    } finally { decoder.close(); }
  }
  return { frames, repeatCount };
}

export async function prepareHeatArtwork(sections, assetCatalog, artwork) {
  const platforms = new Map();
  const ids = new Set();
  const scrollingIds = new Set();
  for (const { document } of sections) {
    for (const object of document.objects) {
      const colorField = object.heatField && object.heatField.mode !== "uniform";
      if (object.tilePaint) {
        if (colorField || object.heatBackground || object.heatReceiver) {
          platforms.set(`${document.id}/${object.id}`, object);
        }
        continue;
      }
      const source = object.heatField?.sourceAssetId;
      // Static Uniform artwork can use normal rendering. Keep animated visuals
      // on the simulation timeline and always prepare contact heat separately.
      if (source && (colorField || assetCatalog[source]?.importedInfo?.format === "gif")) ids.add(source);
      if (object.heatBackground || object.heatReceiver) ids.add(object.assetId);
      if (object.scrollingBackground) {
        ids.add(object.assetId);
        scrollingIds.add(object.assetId);
      }
    }
  }
  const heat = {};
  let pixels = 0;
  for (const id of ids) {
    const image = artwork.imported[id], asset = assetCatalog[id];
    if (!image || !asset?.imported) throw new Error(`Heat artwork ${id} is missing; select imported PNG/GIF artwork.`);
    const animation = scrollingIds.has(id) ? await preparePanorama(id, image, asset)
      : await decodeHeatArtwork(image, asset.importedInfo.format ?? "png");
    pixels += animation.frames.reduce((sum, frame) => sum + frame.width * frame.height, 0);
    if (pixels > MAX_HEAT_PIXELS * 2) throw new Error("This level exceeds the 32-million decoded Heat Field pixel budget.");
    heat[id] = animation;
  }
  for (const [key, object] of platforms) {
    const { width, height } = object.size;
    pixels += width * height;
    if (pixels > MAX_HEAT_PIXELS * 2) throw new Error("This level exceeds the 32-million decoded Heat Field pixel budget.");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    drawTilePaint(context, artwork.imported, object.tilePaint, { x: 0, y: 0, width, height });
    heat[key] = { frames: [{ width, height, duration: 1, canvas,
      pixels: context.getImageData(0, 0, width, height).data }], repeatCount: 0 };
  }
  return { ...artwork, heat };
}

// Share the same decoded panorama between the editor and Play. A different
// source image (including a reopened project) receives a new cache entry.
let panoramas = new WeakMap();
export function preparePanorama(id, image, asset) {
  if (!panoramas.has(image)) {
    // Imported images stay live while the palette is open. Only the current
    // panorama should retain a full set of decoded canvases and pixel arrays.
    panoramas = new WeakMap();
    const pending = decodeHeatArtwork(image, asset.importedInfo.format ?? "png", MAX_HEAT_PIXELS * 2)
      .then(async animation => {
        try { animation.visual = await openVisualMaster(id, animation); }
        catch (error) { console.warn("Using the GIF for scenery.", error); }
        return animation;
      });
    panoramas.set(image, pending);
    pending.catch(() => { if (panoramas.get(image) === pending) panoramas.delete(image); });
  }
  return panoramas.get(image);
}
