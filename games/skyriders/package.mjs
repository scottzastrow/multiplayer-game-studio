// Reuse Studio's public-kit package builder. Only media and data enter the ZIP.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createGenericPackageTheme } from "../generic-grid-v1/src/package-adapter.js";
import { buildGamePackage } from "../../studio/extensions/game-package.mjs";
import { ART, ID, campaignFor, validatePackage } from "./src/arena.js";
import { flightModule } from "./src/module.js";
import { flightSkin } from "./src/skin.js";

export function exportArena(arena, version, copy=null) {
  const gameId=copy?.id??ID;
  const project=copy?.name??"Astraeum Skyriders";
  const author=copy?.credit ? copy.credit+" (remix) · Anh Nguyen (original)" : "Anh Nguyen";
  if (typeof version!=="string" || !/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(version))
    throw new TypeError("Enter a version such as 1.0.0.");
  const media=new Map(), assets={required:{},optional:{}},assetProvenance={};
  for(const id of ART){
    const filename=id+".png", path="media/"+filename;
    const replacement=copy?.art?.[id];
    const bytes=replacement?Buffer.from(replacement.png,"base64"):readFileSync(new URL("./assets/"+filename,import.meta.url));
    media.set(path,bytes);
    assets.required[id]={path,sha256:createHash("sha256").update(bytes).digest("hex")};
    assetProvenance[id]=replacement?
      {author:replacement.author,source:"Studio remix",sourceFilename:filename}:
      {author:"Anh Nguyen",source:"PixelLab · Astraeum Tower / Astraeum Skyriders",sourceFilename:filename};
  }
  const theme=createGenericPackageTheme({project,author,course:"SEIS 606",version,assets,assetProvenance});
  theme.id=gameId;
  theme.module=flightModule.metadata;
  const {id:rendererId,...skin}=flightSkin.metadata;
  theme.skin={rendererId,...skin};
  theme.settingsSchema.themeRevision.const=gameId+"@"+version;
  theme.settingsSchema.maxPlayers.maximum=2;
  Object.assign(theme.settingsDefaults,{themeRevision:gameId+"@"+version,maxPlayers:2,maxLevels:1,respawnDelaySeconds:arena.respawnTicks/60});
  const campaign=campaignFor(arena);
  validatePackage(campaign,assets,assetProvenance);
  return buildGamePackage({model:ID,theme,campaign,media});
}
