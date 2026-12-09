import { importedAssetDefinition } from "../project-assets.js";
import * as generic from "../../games/generic-grid-v1/src/project.js";

export function explosionGif() {
  const bytes = [...Buffer.from("GIF89a"), 8, 0, 8, 0, 0x81, 0, 0,
    0, 0, 0, 255, 255, 0, 255, 128, 0, 255, 0, 0,
    0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1, 0, 0, 0];
  for (let frame = 0; frame < 4; frame++) {
    bytes.push(0x21, 0xf9, 4, 9, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 8, 0, 8, 0, 0, 2);
    const codes = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const index = frame === 0 ? (x >= 3 && x <= 4 && y >= 3 && y <= 4 ? 1 : 0)
        : frame === 1 ? 1 : frame === 2 ? 3 : 0;
      codes.push(4, index);
    }
    codes.push(5);
    const data = [];
    let value = 0, bits = 0;
    for (const code of codes) {
      value |= code << bits;
      bits += 3;
      if (bits >= 8) { data.push(value & 255); value >>= 8; bits -= 8; }
    }
    if (bits) data.push(value);
    bytes.push(data.length, ...data, 0);
  }
  return Buffer.from([...bytes, 0x3b]);
}

export function heatFixture() {
  const catalog = { ...generic.ASSET_CATALOG,
    lava: importedAssetDefinition({ name: "Heat background", width: 256, height: 128,
      category: "prop", format: "png" }, generic.MODEL),
    rock: importedAssetDefinition({ name: "Rock", width: 256, height: 64,
      category: "prop", format: "png", collision: { x: 0, y: 0, width: 256, height: 64 } }, generic.MODEL),
    explosion: importedAssetDefinition({ name: "Explosion", width: 8, height: 8,
      category: "prop", format: "gif" }, generic.MODEL)
  };
  const design = generic.createDocument("heat-fixture", "Heat fixture");
  design.movementMode = "side-view";
  design.objects[0].transform = { x: 1120, y: 960 };
  design.objects[1].transform = { x: 640, y: 960 };
  design.objects.push(
    { ...generic.createDesignObject("lava", "lava", { x: 992, y: 992 }, 2, catalog), heatBackground: true },
    { ...generic.createDesignObject("rock", "rock", { x: 992, y: 1056 }, 3, catalog),
      collision: { x: 0, y: 0, width: 256, height: 64 },
      attachedColliders: [{ id: "box-1", x: 0, y: 0, width: 256, height: 64 }],
      heatReceiver: { background: { mapId: design.id, objectId: "lava" }, peakDamagePerSecond: 30 } });
  return { catalog, design };
}

export function solidFrame(width, height, rgba, duration = 0.1) {
  return { width, height, duration, pixels: Uint8ClampedArray.from(
    Array.from({ length: width * height }, () => rgba).flat()) };
}
