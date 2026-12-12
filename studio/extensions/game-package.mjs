import { adjunctPath, campaignResources, prepareAdjuncts } from "../../engine/artifacts/adjunct-sdk-v1/index.mjs";
import { extname } from "node:path";
import { zipSync } from "fflate";
import { MAX_GAME_CAMPAIGN_BYTES, validateGameCampaign } from "@multiplayer-game/theme-sdk";
import {
  GAME_PACKAGE_SDK_VERSION, AssetProvenanceMapSchema,
  GamePackageManifestSchema, calculateThemeAssetHash, calculateThemePackageDigest,
  MAX_THEME_ARCHIVE_BYTES, MAX_THEME_ARCHIVE_ENTRIES, MAX_THEME_EXTRACTED_BYTES,
  MAX_THEME_MANIFEST_BYTES, MAX_THEME_PATH_BYTES, validateThemePackageAssets
} from "@multiplayer-game/theme-sdk/package";

const registrations = Object.freeze({
  "dots-and-squares": {
    adapterId: "dots-and-squares",
    error: "Dots and Squares requires the Engine's registered default module and skin 1.0.0 (state schema 4).",
    module: { id: "default", version: "1.0.0", stateSchemaVersion: 4 },
    skin: { rendererId: "default", version: "1.0.0", acceptedModuleId: "default", stateSchemaVersion: 4 }
  },
  "astraeum-floor-v2": {
    adapterId: "astraeum-tower",
    error: "Astraeum requires the Engine's registered Astraeum module and skin 1.0.0 (state schema 1).",
    module: { id: "astraeum-tower", version: "1.0.0", stateSchemaVersion: 1 },
    skin: {
      rendererId: "astraeum-tower-skin", version: "1.0.0",
      acceptedModuleId: "astraeum-tower", stateSchemaVersion: 1
    }
  },
  "astraeum-skyriders": {
    adapterId: "astraeum-skyriders",
    error: "Skyriders requires its registered 1.0.0 module and skin.",
    module: { id: "astraeum-skyriders", version: "1.0.0", stateSchemaVersion: 1 },
    skin: { rendererId: "astraeum-skyriders-skin", version: "1.0.0", acceptedModuleId: "astraeum-skyriders", stateSchemaVersion: 1 }
  },
  "generic-grid-v1": {
    adapterId: "generic-grid",
    error: "Generic Grid requires the Engine's registered generic-grid module and generic-grid-skin 1.0.0 (state schema 1).",
    module: { id: "generic-grid", version: "1.0.0", stateSchemaVersion: 1 },
    skin: {
      rendererId: "generic-grid-skin", version: "1.0.0",
      acceptedModuleId: "generic-grid", stateSchemaVersion: 1
    }
  }
});
const mediaExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".woff2", ".ogg", ".mp3", ".wav"]);
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");

export function packageAssetProvenance(descriptors) {
  const entries = Object.create(null);
  for (const descriptor of descriptors) {
    if (Object.hasOwn(entries, descriptor.mediaId)) {
      throw new TypeError(`Artwork attribution for ${descriptor.mediaId} is ambiguous.`);
    }
    entries[descriptor.mediaId] = descriptor.provenance;
  }
  const result = AssetProvenanceMapSchema.safeParse(entries);
  if (!result.success) {
    throw new TypeError(`The selected Engine kit cannot represent the required artwork attribution: ${result.error.message}`);
  }
  return result.data;
}

function validateMediaPath(path) {
  if (Buffer.byteLength(path) > MAX_THEME_PATH_BYTES ||
      /[\\:\u0000-\u001f\u007f]/.test(path) ||
      path.split("/").some(part => !part || part === "." || part === "..") ||
      !mediaExtensions.has(extname(path))) {
    throw new TypeError(`Invalid game package media path: ${JSON.stringify(path)}.`);
  }
}

// Expects a registered model's already-adapted campaign and exact saved media bytes,
// not editor documents, a directory, or caller-supplied executable code.
export function buildGamePackage({ model, theme, campaign: input, media, adjuncts = [] }) {
  const registration = registrations[model];
  if (!registration) {
    throw new TypeError(`No Engine campaign adapter registered for Studio model "${model}".`);
  }
  if (model === "generic-grid-v1" && GAME_PACKAGE_SDK_VERSION !== "0.4.0") {
    throw new TypeError("Generic Grid export requires game-package SDK 0.4.0 in the selected Engine kit.");
  }
  if (input?.levels?.some?.(level => level.lighting) && GAME_PACKAGE_SDK_VERSION === "0.3.0") {
    throw new TypeError("Exporting level lighting requires an Engine kit with game-package SDK 0.4.0 or newer.");
  }
  const campaign = validateGameCampaign(input);
  const campaignBytes = encode(campaign);
  if (campaignBytes.length > MAX_GAME_CAMPAIGN_BYTES) throw new RangeError("Campaign exceeds the package byte limit.");
  const declaration = { path: "campaign.json", sha256: calculateThemeAssetHash(campaignBytes) };
  const manifest = GamePackageManifestSchema.parse({
    ...theme,
    assetsDigest: "0".repeat(64),
    gamePackage: {
      schemaVersion: 1, sdkVersion: GAME_PACKAGE_SDK_VERSION,
      adapter: { id: registration.adapterId, version: "1.0.0" },
      campaign: declaration }
  });
  if (manifest.engineApiMajor !== 1 || manifest.module.id !== registration.module.id ||
      manifest.module.version !== registration.module.version ||
      manifest.module.stateSchemaVersion !== registration.module.stateSchemaVersion ||
      manifest.skin.rendererId !== registration.skin.rendererId ||
      manifest.skin.version !== registration.skin.version ||
      manifest.skin.acceptedModuleId !== registration.skin.acceptedModuleId ||
      !manifest.skin.acceptedStateSchemaVersions.includes(registration.skin.stateSchemaVersion)) {
    throw new TypeError(registration.error);
  }
  if (!(media instanceof Map)) throw new TypeError("Game package media must be a Map of declared paths to bytes.");

  const paths = new Set();
  for (const { path } of [...Object.values(manifest.assets.required), ...Object.values(manifest.assets.optional)]) {
    validateMediaPath(path);
    if (paths.has(path.toLowerCase())) throw new TypeError(`Duplicate game package media path: ${path}.`);
    paths.add(path.toLowerCase());
  }
  const resources = campaignResources(campaign,manifest.assets);
  const artwork = {...manifest.assets.required,...manifest.assets.optional};
  resources.images = resources.images.filter(id => media.has(artwork[id].path));
  prepareAdjuncts(adjuncts,registration.adapterId,resources);
  if (media.size + adjuncts.length + 2 > MAX_THEME_ARCHIVE_ENTRIES) throw new RangeError("Game package exceeds the ZIP entry limit.");
  const hashes = new Map([[declaration.path, declaration]]);
  const entries = Object.create(null);
  entries[declaration.path] = campaignBytes;
  let extractedBytes = campaignBytes.length;
  for (const [path, bytes] of media) {
    if (typeof path !== "string" || !(bytes instanceof Uint8Array)) {
      throw new TypeError("Game package media entries must contain a path and bytes.");
    }
    validateMediaPath(path);
    extractedBytes += bytes.length;
    if (extractedBytes > MAX_THEME_EXTRACTED_BYTES) throw new RangeError("Game package exceeds the extracted byte limit.");
    hashes.set(path, { sha256: calculateThemeAssetHash(bytes) });
    entries[path] = bytes;
  }
  const payloads = [declaration];
  const items = adjuncts.map(({declaration:item,source}) => {
    const path = adjunctPath(item.id), bytes = Buffer.from(source,"utf8");
    if (bytes.toString("utf8") !== source) throw new TypeError(`${item.id}: invalid UTF-8 source.`);
    const sha256 = calculateThemeAssetHash(bytes);
    entries[path] = bytes;
    hashes.set(path,{sha256});
    payloads.push({path,sha256});
    extractedBytes += bytes.length;
    return {...item,sha256};
  });
  validateThemePackageAssets(manifest, hashes, payloads);
  if (items.length) Object.assign(manifest.gamePackage, {
    schemaVersion:2,sdkVersion:"0.5.0",adjuncts:{apiVersion:1,items}
  });
  const { assetsDigest: _, ...unsigned } = manifest;
  manifest.assetsDigest = calculateThemePackageDigest(unsigned);
  const manifestBytes = encode(manifest);
  if (manifestBytes.length > MAX_THEME_MANIFEST_BYTES || extractedBytes + manifestBytes.length > MAX_THEME_EXTRACTED_BYTES) {
    throw new RangeError("Game package manifest exceeds the available byte budget.");
  }
  entries["theme.json"] = manifestBytes;
  const bytes = zipSync(entries, { level: 6, mtime: new Date(1980, 0, 1) });
  if (bytes.length > MAX_THEME_ARCHIVE_BYTES) throw new RangeError("Game package exceeds the ZIP byte limit.");
  return { manifest, bytes };
}
