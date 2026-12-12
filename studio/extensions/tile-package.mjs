// Engine accepts a normal PNG plus a rectangle. No new runtime object type,
// uploaded derivative or map change is needed when a designer extends a ledge.
import { crc32, deflateSync } from "node:zlib";
import { pngRasterData, sha256 } from "../asset-import.js";
import { forEachTile, TILE_SLOTS } from "./tile-paint.js";

export function tileMedia(object, rows) {
  const parts = TILE_SLOTS.map(slot => {
    const row = rows.get(object.tilePaint[slot]);
    if (!row || !row.source_path?.toLowerCase().endsWith(".png")) {
      throw new TypeError(`Missing Tile Paint PNG for ${slot} on ${object.id}.`);
    }
    return { kind: "imported", assetId: row.asset_id, mediaId: row.asset_id, file: row.source_path,
      provenance: { author: row.author, source: row.source, sourceFilename: row.source_filename } };
  });
  const { width, height } = object.size;
  const hash = sha256(JSON.stringify([width, height, ...parts.map(part => part.assetId)]));
  const mediaId = `tiles-${hash.slice(0, 24)}`;
  const credits = field => [...new Set(parts.map(part => part.provenance[field]))].join(" · ");
  const names = credits("sourceFilename");
  return { mediaId, file: `${mediaId}.png`, kind: "tile-paint", width, height, parts,
    provenance: { author: credits("author"), source: credits("source") + (names.length > 255 ? " · " + names : ""),
      sourceFilename: names.length > 255 ? `${mediaId}.png` : names } };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

// Imported props may use different palettes, bit depths and Adam7 passes.
// Expand each validated source to RGBA8 before copying any columns.
export function decodeTile(bytes) {
  const { width, height, rows, inflated, bitDepth, colorType, channels, palette, transparency } = pngRasterData(bytes);
  const stride = Math.ceil(channels * bitDepth / 8);
  const pixels = Buffer.alloc(width * height * 4);
  const max = (1 << bitDepth) - 1;
  const toByte = value => Math.round(value * 255 / max);
  let offset = 0;
  for (const { rowBytes, passWidth, passHeight, startX, startY, stepX, stepY } of rows) {
    let above = Buffer.alloc(rowBytes);
    for (let y = 0; y < passHeight; y++) {
      const filter = inflated[offset++];
      const row = inflated.subarray(offset, offset + rowBytes);
      offset += rowBytes;
      for (let i = 0; filter && i < rowBytes; i++) {
        const a = row[i - stride] ?? 0, b = above[i], c = above[i - stride] ?? 0;
        row[i] += filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      }
      above = row;
      const sample = i => bitDepth === 8 ? row[i] : bitDepth === 16 ? row.readUInt16BE(i * 2)
        : (row[(i * bitDepth) >> 3] >> (8 - bitDepth - (i * bitDepth % 8))) & max;
      for (let x = 0; x < passWidth; x++) {
        const at = ((startY + y * stepY) * width + startX + x * stepX) * 4;
        const index = x * channels;
        if (colorType === 3) {
          const k = sample(index);
          if (3 * k + 2 >= palette.length) throw new TypeError("Tile Paint PNG has a missing palette entry.");
          pixels[at] = palette[k * 3];
          pixels[at + 1] = palette[k * 3 + 1];
          pixels[at + 2] = palette[k * 3 + 2];
          pixels[at + 3] = transparency?.[k] ?? 255;
        } else {
          const gray = colorType === 0 || colorType === 4;
          const red = sample(index), green = gray ? red : sample(index + 1), blue = gray ? red : sample(index + 2);
          pixels[at] = toByte(red);
          pixels[at + 1] = toByte(green);
          pixels[at + 2] = toByte(blue);
          const clear = transparency && transparency.length === (gray ? 2 : 6) &&
            transparency.readUInt16BE(0) === red && (gray ||
              (transparency.readUInt16BE(2) === green && transparency.readUInt16BE(4) === blue));
          pixels[at + 3] = colorType === 4 || colorType === 6 ? toByte(sample(index + channels - 1)) : clear ? 0 : 255;
        }
      }
    }
  }
  return { width, height, pixels };
}

function chunk(name, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length);
  chunk.write(name, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

export function renderTileMedia({ width, height, parts }, readVerified) {
  const cache = new Map();
  const pieces = parts.map(part => {
    if (!cache.has(part.assetId)) cache.set(part.assetId, decodeTile(readVerified(part)));
    return cache.get(part.assetId);
  });
  const stride = width * 4 + 1;
  const raster = Buffer.alloc(stride * height);
  forEachTile(width, pieces, (i, x, w) => {
    const part = pieces[i];
    if (part.height > height) throw new TypeError("Tile Paint artwork exceeds the platform height.");
    for (let y = 0; y < part.height; y++) {
      const start = y * part.width * 4;
      part.pixels.copy(raster, y * stride + 1 + x * 4, start, start + w * 4);
    }
  });
  return rgbaPng(width, height, raster);
}

export function rgbaPng(width, height, raster) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
    chunk("IDAT", deflateSync(raster)), chunk("IEND", Buffer.alloc(0))]);
}
