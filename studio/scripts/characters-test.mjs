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

import { characterDefaults, characterPreset } from "../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
const doc = grid.createDocument("heroes", "Heroes");
const section = { sectionId: "root", mapId: doc.id, gridX: 0, gridY: 0, document: doc };
doc.characters = characterDefaults();
const cast = doc.characters;
const third = characterPreset("players", 2);
third.hp = 180;
third.x = 1104;
third.y = 1040;
third.attack.enabled = true;
cast.players.push(third);
cast.enemies.push({ ...characterPreset("enemies"), x: 1152, y: 1040 });
cast.npcs.push({ ...characterPreset("npcs"), x: 864, y: 1040 });
cast.gravity = 60;
for (const mode of ["side-view", "top-down"]) {
  doc.movementMode = mode;
  for (const connected of [true, false]) {
    const opts = connected
      ? createConnectedPreview(
          [
            section,
            {
              sectionId: "east",
              mapId: "east",
              gridX: 1,
              gridY: 0,
              document: grid.createEmptyLevelDocument("east", "East"),
            },
          ],
          { mapId: doc.id, model: grid.MODEL, playerIndex: 2, assetCatalog: grid.ASSET_CATALOG },
        ).options
      : genericPreview(doc, grid.ASSET_CATALOG, 2);
    const game = await createLocalGame(opts);
    try {
      game.sendInput("player", { type: "move", x: 1, y: 0, attackPressed: true });
      for (let i = 0; i < 6; i++) game.step();
      const actors = game.snapshot.attack.characters;
      assert.equal(actors.length, 3);
      assert.equal(actors[0].maxHp, 180);
      assert.ok(actors[0].x > 1104);
      assert.equal(actors[0].y > 1040, mode === "side-view");
      assert.ok(actors[2].hp < 100);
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
cast.npcs[0].art.walkLeft = row.asset_id;
third.attack.effect.assetId = row.asset_id;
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
assert.equal(settings.attacks[2].effect.assetId, id);
assert.equal(settings.characters.gravity, 60);
assert.equal(settings.characters.npcs[0].art.walkLeft, id);
assert.equal(settings.characters.enemies[0].detection, 512);
assert.equal(campaign.levels[0].map.sections[0].map.spawns.length, 3);
assert.deepEqual(settings.sheets[id].delays, [100, 80]);
console.log(
  "Characters passed in both views, third player, connected preview, NPCs, enemies and GIF export.",
);
