import assert from "node:assert/strict";
import { register } from "node:module";
import { attackPreset, validateGameplay } from "../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import * as grid from "../../games/generic-grid-v1/src/project.js";
import {
  createGenericCampaign,
  createGenericPackageTheme,
} from "../../games/generic-grid-v1/src/package-adapter.js";
import { importedAssetDefinition } from "../project-assets.js";
import { convertAttackGif } from "../extensions/attack-sheet.mjs";
import { sha256, pngDimensions } from "../asset-import.js";

register("./public-runtime-loader.mjs", import.meta.url);
const { genericPreview } = await import("../../games/generic-grid-v1/src/runtime.js");
const { createConnectedPreview } = await import("../extensions/connected-play.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
const { buildGamePackage, packageAssetProvenance } = await import("../extensions/game-package.mjs");
const { unzipSync } = await import("fflate");

const doc = grid.createDocument("attack-demo", "Attack demo");
const section = { sectionId: "root", mapId: doc.id, gridX: 0, gridY: 0, document: doc };
for (const movementMode of ["side-view", "top-down"]) {
  doc.movementMode = movementMode;
  for (const behavior of ["stationary", "expanding", "traveling"])
    for (const connected of [false, true]) {
      doc.playerAttack = attackPreset(behavior);
      doc.playerAttack.enabled = true;
      const opts = connected
        ? createConnectedPreview(
            [
              section,
              {
                sectionId: "east",
                mapId: "attack-east",
                gridX: 1,
                gridY: 0,
                document: grid.createEmptyLevelDocument("attack-east", "East"),
              },
            ],
            { mapId: doc.id, model: grid.MODEL, assetCatalog: grid.ASSET_CATALOG },
          ).options
        : genericPreview(doc);
      const game = await createLocalGame(opts);
      try {
        assert.ok(game.sendInput("player", { type: "move", x: 1, y: 0, attackPressed: true }));
        game.sendInput("player", { type: "move", x: 1, y: 0, attackPressed: false });
        for (let i = 0; i < 6; i++) game.step();
        assert.equal(game.snapshot.attack.effects.length, 1);
        assert.equal(game.snapshot.attack.poses.length, 1);
        assert.equal(game.snapshot.attack.effects[0].dx, 1);
        for (let i = 0; i < 70; i++) game.step();
        assert.equal(game.snapshot.attack.effects.length, 0);
      } finally {
        game.dispose();
      }
    }
}
const gif = Buffer.from(
  "R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBCAABACwAAAAAAgACAIEA/wAAAAAAAAAAAAAIBgABCAQQEAA7",
  "base64",
);
const row = {
  asset_id: "asset-flash",
  sha256: sha256(gif),
  source_filename: "flash.gif",
  source_path: "flash.gif",
  author: "Test artist",
  source: "Test frames",
};
const catalog = {
  ...grid.ASSET_CATALOG,
  [row.asset_id]: importedAssetDefinition(
    { format: "gif", category: "character", name: "Flash", width: 2, height: 2 },
    grid.MODEL,
  ),
};
doc.movementMode = "side-view";
doc.playerAttack.animation.assetId = row.asset_id;
doc.playerAttack.effect.assetId = row.asset_id;
doc.playerSprites = { idle: null, walk: row.asset_id };
const saved = grid.validateFloorDocument(JSON.parse(JSON.stringify(doc)), catalog);
assert.deepEqual(saved.playerAttack, doc.playerAttack);
const snapshot = {
  model: grid.MODEL,
  startingMapId: doc.id,
  levels: [{ mapId: doc.id, model: grid.MODEL, sections: [section] }],
};
const { campaign, media } = createGenericCampaign(snapshot, catalog, [row]);
assert.equal(media.size, 1);
const descriptor = [...media.values()][0];
assert.equal(descriptor.animationGif, true);
const id = descriptor.mediaId,
  path = "art/" + id + ".png";
const png = convertAttackGif(gif, id, campaign.settings.gameplay);
assert.equal(pngDimensions(png).width, 4);
const theme = createGenericPackageTheme({
  project: "Attack demo",
  author: "Test artist",
  assets: { required: { [id]: { path, sha256: sha256(png) } }, optional: {} },
  assetProvenance: packageAssetProvenance(media.values()),
});
const { bytes } = buildGamePackage({ model: grid.MODEL, theme, campaign, media: new Map([[path, png]]) });
const files = unzipSync(bytes);
const json = (name) => JSON.parse(Buffer.from(files[name]).toString());
const settings = validateGameplay(json("campaign.json").settings.gameplay, (key) => key === id);
assert.equal(settings.movementMode, "side-view");
assert.equal(settings.attacks[1].animation.assetId, id);
assert.equal(settings.attacks[0].effect.assetId, id);
assert.deepEqual(settings.sheets[id].delays, [100, 80]);
assert.equal(json("theme.json").assetProvenance[id].sourceFilename, "flash.gif");
assert.deepEqual(Buffer.from(files[path]), png);
assert.throws(() => convertAttackGif(gif.subarray(0, 20), id, campaign.settings.gameplay));
console.log(
  "Attack passed in both views, single and connected Play, save/reopen and credited animated ZIP.",
);
