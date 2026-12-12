import { attackFrames } from "./attack-frames.js";
import { rgbaPng } from "./tile-package.mjs";
import { gifDimensions } from "../asset-import.js";
export function convertAttackGif(bytes, mediaId, gameplay) {
  gifDimensions(bytes);
  const { width, height, data, sheet } = attackFrames(bytes);
  const stride = width * 4 + 1,
    raster = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++)
    raster.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  gameplay.sheets[mediaId] = sheet;
  return rgbaPng(width, height, raster);
}
