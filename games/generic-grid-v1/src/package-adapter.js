import { mapCharacterMedia, attackPreset, validateGameplay } from "../../../engine/artifacts/adjunct-sdk-v1/attack.mjs";
import { tileMedia } from "../../../studio/extensions/tile-package.mjs";
import { deflateSync, crc32 } from "node:zlib";
import { boundaryCollisionRectangles } from "../../../studio/playable-boundaries.js";
import { collisionRect, MODEL, objectBounds, validateFloorDocument } from "./project.js";
import { HEAT_SETTINGS } from "./heat.js";

export const GENERIC_PACKAGE_ID = "generic-grid";
export const GENERIC_PACKAGE_VERSION = "1.0.0";

function fail(message) {
  throw new TypeError(message);
}

function pngChunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function primitivePng(asset) {
  const size = Buffer.alloc(13);
  size.writeUInt32BE(32, 0);
  size.writeUInt32BE(32, 4);
  size[8] = 8;
  size[9] = 6;
  const rgb = asset.color ? Buffer.from(asset.color.slice(1), "hex") : Buffer.alloc(3);
  const scanlines = Buffer.alloc(32 * (1 + 32 * 4));
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const offset = y * 129 + 1 + x * 4;
      rgb.copy(scanlines, offset);
      scanlines[offset + 3] = !asset.color ? 0 :
        asset.type === "prop" && (x - 16) ** 2 + (y - 16) ** 2 >= 12 ** 2 ? 0 : 255;
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", size),
    pngChunk("IDAT", deflateSync(scanlines)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

export function createGenericPackageTheme({ project, author, course, slots = 4, version = GENERIC_PACKAGE_VERSION, assets, assetProvenance }) {
  const revision = `${GENERIC_PACKAGE_ID}@${version}`;
  return {
    id: GENERIC_PACKAGE_ID, name: project, version, engineApiMajor: 1,
    module: { id: "generic-grid", version: "1.0.0", stateSchemaVersion: 1 },
    skin: {
      rendererId: "generic-grid-skin", version: "1.0.0",
      acceptedModuleId: "generic-grid", acceptedStateSchemaVersions: [1]
    },
    assetsDigest: "0".repeat(64),
    settingsSchemaVersion: 1,
    settingsSchema: {
      maxPlayers: { type: "integer", minimum: 1, maximum: 32 },
      maxSpectators: { type: "integer", minimum: 0, maximum: 64 },
      initialNpcsPerPlayer: { type: "integer", minimum: 1, maximum: 100 },
      npcPopulationGrowthPercent: { type: "number", minimum: 0, maximum: 100 },
      baseNpcHealth: { type: "integer", minimum: 1, maximum: 100000 },
      npcHealthGrowthPercent: { type: "number", minimum: 0, maximum: 100 },
      respawnDelaySeconds: { type: "number", minimum: 0, maximum: 60 },
      maxLevels: { type: "integer", minimum: 1, maximum: 100 },
      themeRevision: { type: "string", const: revision }
    },
    settingsDefaults: {
      maxPlayers: slots, maxSpectators: 8, initialNpcsPerPlayer: 10,
      npcPopulationGrowthPercent: 20, baseNpcHealth: 100, npcHealthGrowthPercent: 10,
      respawnDelaySeconds: 5, maxLevels: 5, themeRevision: revision
    },
    project, author, ...(course ? { course } : {}), assets, assetProvenance
  };
}

export function createGenericCampaign(snapshot, assetCatalog, importedRows = []) {
  if (snapshot?.model !== MODEL || !Array.isArray(snapshot.levels) || snapshot.levels.length !== 1) {
    fail(`Generic Grid export supports exactly one active level; this project has ${snapshot?.levels?.length ?? 0}. Delete extra active levels before exporting.`);
  }
  const level = snapshot.levels[0];
  if (snapshot.startingMapId !== level.mapId) fail("Generic Grid's only active level must be the saved starting level.");
  if (level.model !== MODEL || level.sections?.length !== 1) {
    fail(`Generic Grid export supports exactly one active section in level ${level.mapId}; found ${level.sections?.length ?? 0}. Remove extra active sections before exporting.`);
  }
  const section = level.sections[0];
  const document = validateFloorDocument(section.document, assetCatalog);
  if (!document.characters && (document.playerLives !== undefined || document.player2Lives !== undefined)) {
    fail("Player lives and safe respawn are local Studio-only; the selected Engine export contract does not support them.");
  }
  if (document.objects.some(object => object.scrollingBackground)) {
    fail("Scrolling backgrounds are a local Studio Play experiment; the selected Engine export contract does not support them.");
  }
  if (document.objects.some(object => HEAT_SETTINGS.some(field => object[field] !== undefined))) {
    fail("Heat Fields, heat backgrounds and health are local Studio Play experiments; the selected Engine export contract does not support them. Remove these settings before Engine ZIP export.");
  }
  if (section.mapId !== level.mapId || document.id !== level.mapId) {
    fail(`Level ${level.mapId} must have its root document in its only active section.`);
  }
  if (section.gridX !== 0 || section.gridY !== 0) {
    fail(`Level ${level.mapId} has a displaced section; Generic Grid export requires its only section at the world origin.`);
  }
  const imported = new Map(importedRows.map(row => [row.asset_id, row]));
  const media = new Map();
  const objects = [];
  const collisions = [];
  const spawns = [];
  const objectIds = new Set(document.objects.map(object => object.id));
  const collisionIds = new Set();
  const addCollision = (id, rect, objectId) => {
    if (rect.width % 32 || rect.height % 32) fail(`Collision ${id} is not a multiple of 32 pixels; the Engine cannot represent this authored blocker exactly.`);
    let collisionId = `collision-${id}`;
    while (collisionIds.has(collisionId)) collisionId += "-x";
    collisionIds.add(collisionId);
    collisions.push({ id: collisionId, objectId, shape: { type: "rect", width: rect.width, height: rect.height } });
  };
  const mediaFor = (object, actor = false) => {
    const asset = assetCatalog[object.assetId];
    if (object.tilePaint) {
      const descriptor = tileMedia(object, imported);
      media.set(descriptor.mediaId, descriptor);
      return descriptor.mediaId;
    }
    if (asset.imported) {
      const row = imported.get(object.assetId);
      if (!row) fail(`Object ${object.id} references missing imported artwork ${object.assetId}.`);
      const gif = row.source_path?.toLowerCase().endsWith(".gif") ||
        row.source_filename?.toLowerCase().endsWith(".gif");
      if (gif && !actor) {
        fail(`Object ${object.id} uses GIF artwork; Engine ZIP export supports PNG only. Remove the GIF placement before exporting.`);
      }
      const mediaId = `imported-${row.sha256.slice(0, 24)}`;
      const descriptor = {
        mediaId, file: `${mediaId}.png`, kind: "imported", assetId: row.asset_id, ...(gif ? { animationGif: true } : {}),
        provenance: { author: row.author, source: row.source, sourceFilename: row.source_filename }
      };
      const previous = media.get(mediaId);
      if (previous && JSON.stringify(previous) !== JSON.stringify(descriptor)) fail(`Artwork ${mediaId} has conflicting attribution.`);
      media.set(mediaId, descriptor);
      return mediaId;
    }
    const mediaId = `generic-${object.assetId}`;
    if (!media.has(mediaId)) {
      media.set(mediaId, {
        mediaId, file: `${mediaId}.png`, kind: "generated", bytes: primitivePng(asset),
        provenance: {
          author: "Studio Generic Grid", source: "Studio Generic Grid primitive catalog",
          sourceFilename: `${mediaId}.png`
        }
      });
    }
    return mediaId;
  };
  let gameplay;
  const sprites = [document.playerSprites, document.player2Sprites ?? document.playerSprites];
  if (document.characters || document.playerAttack || document.player2Attack || document.movementMode === "side-view" ||
      sprites.some(s => Object.values(s ?? {}).some(Boolean)) ||
      (document.forwardSpeed ?? 100) !== 100 || (document.bumpOnJump ?? 50) !== 50) {
    const actorMedia = assetId => assetId ? mediaFor({ assetId, id: "player" }, true) : null;
    const first = document.playerAttack ?? attackPreset();
    const characters = document.characters && mapCharacterMedia(document.characters,actorMedia);
    const attacks = [first, document.player2Attack ?? first];
    if (characters) {
      for (const [i,profile] of characters.players.entries()) {
        if (i>=2) sprites.push({});
        else {
          const lives = i===0 ? document.playerLives : document.player2Lives;
          if (lives) { profile.lives=lives.count; profile.infinite=lives.infinite; }
        }
      }
    }
    gameplay = validateGameplay({
      ...(characters ? {characters} : {}),
      movementMode: document.movementMode ?? "top-down", forwardSpeed: document.forwardSpeed ?? 100,
      jumpsPerAirtime: document.jumpsPerAirtime ?? 1, bumpOnJump: document.bumpOnJump ?? 50,
      sprites: sprites.map(s => Object.fromEntries(Object.entries(s ?? {}).map(([k,v]) => [k,actorMedia(v)]))),
      attacks: attacks.map(a => ({
        ...a, animation: { ...a.animation, assetId:actorMedia(a.animation.assetId) },
        effect: { ...a.effect, assetId:actorMedia(a.effect.assetId) }
      })).concat(characters?.players.slice(2).map(p=>p.attack)??[]), sheets: {}
    }, id => media.has(id));
  }
  for (const object of document.objects) {
    if (object.type === "spawn") {
      spawns.push({
        id: object.id, kind: "player",
        position: { x: object.transform.x + 16, y: object.transform.y + 16 }, radius: 8
      });
      continue;
    }
    const asset = assetCatalog[object.assetId];
    const bounds = objectBounds(object, assetCatalog);
    const rect = collisionRect(object);
    const center = rect && object.type === "collision"
      ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      : { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    objects.push({
      id: object.id, typeId: "artwork", position: center,
      properties: {
        assetId: "custom-art", sourceAssetId: object.assetId, mediaId: mediaFor(object),
        displaySize: object.type === "collision"
          ? { width: rect.width, height: rect.height } : { width: bounds.width, height: bounds.height },
        order: object.order, alpha: object.type === "collision" ? 0 : 1, rotation: 0
      }
    });
    if (rect) {
      if (center.x !== rect.x + rect.width / 2 || center.y !== rect.y + rect.height / 2) {
        let id = `attached-${object.id}`;
        while (objectIds.has(id)) id += "-x";
        objectIds.add(id);
        objects.push({ id, typeId: "artwork",
          position: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
          properties: { assetId: "custom-art", sourceAssetId: "generic-collision",
            mediaId: mediaFor({ assetId: "generic-collision" }),
            displaySize: { width: rect.width, height: rect.height }, order: object.order, alpha: 0, rotation: 0 } });
        addCollision(object.id, rect, id);
      } else {
        addCollision(object.id, rect, object.id);
      }
    }
    for (const [index, collider] of (object.attachedColliders ?? []).entries()) {
      const attachedRect = {
        x: object.transform.x + collider.x, y: object.transform.y + collider.y,
        width: collider.width, height: collider.height
      };
      let id = `attached-${object.id}-${index + 1}`;
      while (objectIds.has(id)) id += "-x";
      objectIds.add(id);
      objects.push({
        id, typeId: "artwork",
        position: { x: attachedRect.x + attachedRect.width / 2, y: attachedRect.y + attachedRect.height / 2 },
        properties: {
          assetId: "custom-art", sourceAssetId: "generic-collision",
          mediaId: mediaFor({ assetId: "generic-collision" }),
          displaySize: { width: attachedRect.width, height: attachedRect.height },
          order: object.order, alpha: 0, rotation: 0
        }
      });
      addCollision(`${object.id}-${collider.id}`, attachedRect, id);
    }
  }
  for (const [index, rect] of (document.playableBoundary
    ? boundaryCollisionRectangles(document.playableBoundary, document) : []).entries()) {
    let id = `playable-boundary-${index}`;
    while (objectIds.has(id)) id += "-x";
    objectIds.add(id);
    objects.push({
      id, typeId: "artwork",
      position: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      properties: {
        assetId: "custom-art", sourceAssetId: "generic-collision",
        mediaId: mediaFor({ assetId: "generic-collision" }),
        displaySize: { width: rect.width, height: rect.height }, order: document.objects.length + index,
        alpha: 0, rotation: 0
      }
    });
    addCollision(id, rect, id);
  }
  if (spawns.length < 2) fail("Generic Grid export requires at least two player starts in its active section.");
  const cast=document.characters;
  if (cast) {
    const first=document.objects.find(o=>o.assetId==="generic-player");
    spawns.sort((a,b)=>Number(b.id===first?.id)-Number(a.id===first?.id));
    for(const [i,p] of cast.players.slice(2).entries()) {
      spawns.push({id:"character-player-"+(i+3),kind:"player",position:{x:p.x,y:p.y},radius:8});
    }
  }
  const bots=cast ? [...cast.npcs,...cast.enemies].map(p=>({id:p.name,position:p,radius:8})) : [];
  for (const spawn of [...spawns,...bots]) {
    const blocked = collisions.some(collision => {
      const object = objects.find(candidate => candidate.id === collision.objectId);
      const { width, height } = collision.shape;
      const dx = Math.max(Math.abs(spawn.position.x - object.position.x) - width / 2, 0);
      const dy = Math.max(Math.abs(spawn.position.y - object.position.y) - height / 2, 0);
      return dx * dx + dy * dy < spawn.radius ** 2;
    });
    if (blocked || spawn.position.x < spawn.radius || spawn.position.y < spawn.radius ||
        spawn.position.x + spawn.radius > document.bounds.width ||
        spawn.position.y + spawn.radius > document.bounds.height) {
      fail(`Character start ${spawn.id} is blocked or outside the playable map; move it before exporting.`);
    }
  }
  if (new Set([...spawns,...bots].map(spawn => `${spawn.position.x},${spawn.position.y}`)).size !== spawns.length+bots.length) {
    fail("Generic Grid player starts must occupy distinct positions. Check NPCs and enemies too.");
  }
  return {
    campaign: {
      schemaVersion: 1, startingLevelId: level.mapId, startingSectionId: section.sectionId,
      settings: { playerSpeed: 2, ...(gameplay ? { gameplay } : {}) },
      levels: [{
        id: level.mapId, name: document.name,
        map: {
          formatVersion: 1, id: level.mapId, name: document.name, cellSize: 32,
          sections: [{
            id: section.sectionId, origin: { x: 0, y: 0 },
            map: { bounds: { ...document.bounds }, cellSize: 32, objects, collisions, spawns }
          }]
        },
        boundary: { x: 0, y: 0, ...document.bounds },
        camera: { x: document.bounds.width / 2, y: document.bounds.height / 2, zoom: document.cameraZoom },
        exits: []
      }]
    },
    media
  };
}
