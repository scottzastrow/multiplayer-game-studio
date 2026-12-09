import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { register } from "node:module";
import { join, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createBlankDocument, createDesignObject } from "../../games/astraeum-tower/src/project.js";
import { ASSET_CATALOG } from "../../games/astraeum-tower/src/catalog.js";
import { ASTRAEUM_ARTWORK_PROVENANCE } from "../../games/astraeum-tower/src/package-adapter.js";
import { importedAssetDefinition } from "../project-assets.js";
import { ASTRAEUM_MODEL } from "../project-identity.js";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { sha256 } from "../asset-import.js";

register("./public-runtime-loader.mjs", import.meta.url);
const { unzipSync } = await import("fflate");
const { validateGameCampaign } = await import("@multiplayer-game/theme-sdk");
const { GAME_PACKAGE_SDK_VERSION, GamePackageManifestSchema, calculateThemePackageDigest } =
  await import("@multiplayer-game/theme-sdk/package");

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const data = join(root, "studio", "data");
await mkdir(data, { recursive: true });
const temporary = await mkdtemp(join(data, "export-endpoint-test-"));
const database = join(temporary, "studio.sqlite");
const games = join(temporary, "games");
const projectId = "export-fixture";
const mapId = "export-fixture-level";
let service;
let output = "";

async function freePort() {
  const listener = createServer();
  await new Promise((ok, fail) => listener.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = listener.address().port;
  await new Promise((ok, fail) => listener.close(error => error ? fail(error) : ok()));
  return port;
}

function records() {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    return tables.map(({ name }) => [name, db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all()
      .map(row => JSON.stringify(row)).sort()]);
  } finally {
    db.close();
  }
}

try {
  const port = await freePort();
  service = spawn(process.execPath, ["--no-warnings", join(root, "studio", "server.mjs")], {
    cwd: root,
    env: { ...process.env, STUDIO_API_PORT: String(port), STUDIO_DATABASE_PATH: relative(root, database),
      STUDIO_GAMES_PATH: relative(root, games) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  service.stdout.on("data", chunk => { output += chunk; });
  service.stderr.on("data", chunk => { output += chunk; });
  service.on("error", error => { output += `\n${error.stack}`; });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (service.exitCode !== null || service.signalCode !== null) throw new Error(`Service exited:\n${output}`);
    try {
      if ((await fetch(`${origin}/api/projects`)).ok) { ready = true; break; }
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
    await delay(100);
  }
  assert.ok(ready, `Service did not start:\n${output}`);

  const artwork = await readFile(join(root, "games", "astraeum-tower", "assets", "herb.png"));
  const hash = sha256(artwork);
  const assetId = `asset-${hash}`;
  const importId = "fixture-import";
  const mediaId = `imported-${hash.slice(0, 24)}`;
  const record = { name: "Fixture artwork", category: "prop", width: artwork.readUInt32BE(16),
    height: artwork.readUInt32BE(20), author: "Fixture artist", source: "Fixture source",
    sourceFilename: "fixture.png", sha256: hash, importId };
  const catalog = { ...ASSET_CATALOG, [assetId]: importedAssetDefinition(record) };
  const document = createBlankDocument(mapId, "Export fixture");
  document.objects.push(createDesignObject("fixture-art", assetId, { x: 320, y: 320 }, 2000, {}, catalog));
  const mediaDirectory = join(games, projectId, "assets", importId);
  await mkdir(mediaDirectory, { recursive: true });
  const mediaFile = join(mediaDirectory, `${assetId}.png`);
  await writeFile(mediaFile, artwork);
  await writeFile(join(mediaDirectory, "not-exported.txt"), "not package media");

  const db = new DatabaseSync(database);
  try {
    db.exec("BEGIN");
    db.prepare("INSERT INTO maps (project_id, map_id, document_json, updated_at, model) VALUES (?, ?, ?, ?, ?)")
      .run(projectId, mapId, JSON.stringify(document), "2026-01-01", ASTRAEUM_MODEL);
    db.prepare("INSERT INTO project_levels (project_id, starting_map_id) VALUES (?, ?)").run(projectId, mapId);
    db.prepare(`INSERT INTO project_asset_imports
      (project_id, import_id, name, category, author, source, source_filename, source_metadata,
       metadata_sha256, archive_sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(projectId, importId, record.name, record.category, record.author, record.source,
        record.sourceFilename, Buffer.from("{}"), sha256(Buffer.from("{}")), hash, "2026-01-01");
    db.prepare(`INSERT INTO project_assets (project_id, asset_id, import_id, source_path, direction, width, height, sha256)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(projectId, assetId, importId, "fixture.png", null, record.width, record.height, hash);
    db.exec("COMMIT");
  } finally {
    db.close();
  }
  const before = records();
  const exportGame = (overrides = {}) => fetch(`${origin}/api/projects/${projectId}/export-game`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ project: "Fixture project", version: "1.0.1", author: "Fixture author", ...overrides })
  });
  const response = await exportGame();
  assert.equal(response.status, 200, await response.clone().text());
  assert.match(response.headers.get("content-type"), /^application\/zip/);
  assert.match(response.headers.get("content-disposition"), /astraeum-game\.zip/);
  const zipBytes = new Uint8Array(await response.arrayBuffer());
  const entries = unzipSync(zipBytes);
  const manifest = GamePackageManifestSchema.parse(JSON.parse(Buffer.from(entries["theme.json"]).toString("utf8")));
  const campaign = validateGameCampaign(JSON.parse(Buffer.from(entries["campaign.json"]).toString("utf8")));
  assert.equal(manifest.project, "Fixture project");
  assert.equal(manifest.name, "Fixture project");
  assert.equal(manifest.id, "astraeum");
  assert.equal(manifest.version, "1.0.1");
  assert.equal(`${manifest.id}@${manifest.version}`, "astraeum@1.0.1");
  assert.equal(manifest.settingsSchema.themeRevision.const, "astraeum@1.0.1");
  assert.equal(manifest.settingsDefaults.themeRevision, "astraeum@1.0.1");
  assert.equal(manifest.author, "Fixture author");
  assert.equal(manifest.course, undefined);
  assert.equal(manifest.gamePackage.adapter.id, "astraeum-tower");
  assert.equal(manifest.gamePackage.adapter.version, "1.0.0");
  assert.equal(manifest.module.version, "1.0.0");
  assert.equal(manifest.skin.version, "1.0.0");
  assert.equal(manifest.gamePackage.campaign.sha256, sha256(entries["campaign.json"]));
  const { assetsDigest, ...unsigned } = manifest;
  assert.equal(assetsDigest, calculateThemePackageDigest(unsigned));
  assert.equal(campaign.startingLevelId, mapId);
  assert.ok(campaign.levels[0].map.sections[0].map.objects.some(object => object.id === "fixture-art"));
  assert.deepEqual(manifest.assetProvenance[mediaId], {
    author: record.author, source: record.source, sourceFilename: record.sourceFilename
  });
  assert.deepEqual(Buffer.from(entries[manifest.assets.required[mediaId].path]), artwork);
  const expectedPaths = ["theme.json", "campaign.json"];
  for (const [id, declaration] of Object.entries(manifest.assets.required)) {
    expectedPaths.push(declaration.path);
    assert.ok(entries[declaration.path], `Missing ZIP artwork ${id}`);
    assert.equal(sha256(entries[declaration.path]), declaration.sha256);
    if (id !== mediaId) {
      const source = ASTRAEUM_ARTWORK_PROVENANCE[manifest.assetProvenance[id].sourceFilename];
      assert.ok(source, `Missing built-in artwork provenance for ${id}`);
      assert.equal(declaration.sha256, source.sha256);
      assert.deepEqual(Buffer.from(entries[declaration.path]),
        await readFile(join(root, "games", "astraeum-tower", "assets", source.file)));
    }
  }
  assert.deepEqual(Object.keys(entries).sort(), expectedPaths.sort(), "ZIP contains only declared media");
  assert.equal(manifest.assets.required[mediaId].sha256, hash);
  assert.equal(manifest.assets.required["aries-idle"].sha256, ASTRAEUM_ARTWORK_PROVENANCE["aries-idle.png"].sha256);
  assert.deepEqual(records(), before, "successful export must not change database records");

  const renamed = await exportGame({ project: "Renamed game" });
  assert.equal(renamed.status, 200, await renamed.clone().text());
  const renamedEntries = unzipSync(new Uint8Array(await renamed.arrayBuffer()));
  const renamedManifest = GamePackageManifestSchema.parse(JSON.parse(Buffer.from(renamedEntries["theme.json"]).toString("utf8")));
  assert.equal(renamedManifest.name, "Renamed game");
  assert.equal(renamedManifest.project, "Renamed game");
  assert.equal(renamedManifest.id, manifest.id);
  assert.equal(renamedManifest.settingsDefaults.themeRevision, "astraeum@1.0.1");
  assert.deepEqual(renamedManifest.assetProvenance, manifest.assetProvenance);
  for (const version of ["", "1.0", "1.0.1+build", 101]) {
    const invalid = await exportGame({ version });
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /Version must use/);
  }
  const legacy = await exportGame({ version: undefined, course: "Fixture course" });
  assert.equal(legacy.status, 200, await legacy.clone().text());
  const legacyEntries = unzipSync(new Uint8Array(await legacy.arrayBuffer()));
  const legacyManifest = GamePackageManifestSchema.parse(JSON.parse(Buffer.from(legacyEntries["theme.json"]).toString("utf8")));
  assert.equal(legacyManifest.version, "1.0.0");
  assert.equal(legacyManifest.settingsDefaults.themeRevision, "astraeum@1.0.0");
  assert.equal(legacyManifest.course, "Fixture course");
  assert.deepEqual(records(), before, "renamed and invalid exports must not change database records");

  await rm(mediaFile);
  const missing = await exportGame();
  assert.equal(missing.status, 400);
  assert.match(missing.headers.get("content-type"), /^application\/json/);
  assert.match((await missing.json()).error, new RegExp(`Required package artwork ${mediaId} is missing`));
  assert.deepEqual(records(), before, "missing media must not change database records");

  await writeFile(mediaFile, Buffer.concat([artwork, Buffer.from("changed")]));
  const mismatch = await exportGame();
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.headers.get("content-type"), /^application\/json/);
  assert.match((await mismatch.json()).error, new RegExp(`Required package artwork ${mediaId}.*SHA-256`));
  assert.deepEqual(records(), before, "hash mismatch must not change database records");
  await writeFile(mediaFile, artwork);
  const recovered = await exportGame();
  assert.equal(recovered.status, 200, await recovered.clone().text());
  assert.deepEqual(new Uint8Array(await recovered.arrayBuffer()), zipBytes,
    "restoring artwork produces the identical package after failed requests");
  assert.deepEqual(records(), before, "recovery export must not change database records");
  const jsonRequest = (url, body, method = "POST") => fetch(`${origin}${url}`, {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
  const created = await jsonRequest("/api/projects", {
    name: "Generic Export Fixture", author: "Fixture author", width: 2048, height: 2048, model: generic.MODEL
  });
  assert.equal(created.status, 201, await created.clone().text());
  const { projectId: genericProjectId, mapId: genericMapId, document: genericDocument } = await created.json();
  const assetsUrl = `/api/projects/${genericProjectId}/assets`;
  const importArtwork = () => jsonRequest(assetsUrl, {
    name: "Fixture PNG", category: "prop", author: "Fixture artist", source: "Studio test fixture",
    filename: "fixture.png", data: artwork.toString("base64")
  });
  const imported = await importArtwork();
  assert.equal(imported.status, 201, await imported.clone().text());
  const genericAssetId = `asset-${hash}`;
  const deleteArtwork = () => fetch(`${origin}${assetsUrl}/${genericAssetId}`, { method: "DELETE" });
  assert.equal((await deleteArtwork()).status, 204, "unused imported asset can be deleted");
  assert.deepEqual(await (await fetch(`${origin}${assetsUrl}`)).json(), { assets: [] });
  assert.equal((await fetch(`${origin}${assetsUrl}/${genericAssetId}`)).status, 404);
  assert.equal((await importArtwork()).status, 201, "deleted image can be imported again");
  const genericCatalog = {
    ...generic.ASSET_CATALOG, [genericAssetId]: importedAssetDefinition({
      name: "Fixture PNG", category: "prop", width: record.width, height: record.height,
      author: "Fixture artist", source: "Studio test fixture", sha256: hash
    }, generic.MODEL)
  };
  genericDocument.objects.find(object => object.id === "player-start").transform = { x: 256, y: 352 };
  genericDocument.objects.find(object => object.id === "player-start-2").transform = { x: 480, y: 448 };
  genericDocument.objects.push(
    generic.createDesignObject("pixel-lab-art", genericAssetId, { x: 320, y: 352 }, 2, genericCatalog),
    generic.createDesignObject("solid-block", "generic-block", { x: 416, y: 352 }, 3, genericCatalog),
    generic.createDesignObject("collision-box", "generic-collision", { x: 320, y: 352 }, 4, genericCatalog),
    generic.createDesignObject("second-collision-box", "generic-collision", { x: 480, y: 352 }, 5, genericCatalog)
  );
  const savedGeneric = await jsonRequest(`/api/projects/${genericProjectId}/maps/${genericMapId}`, {
    projectId: genericProjectId, model: generic.MODEL, document: genericDocument
  }, "PUT");
  assert.equal(savedGeneric.status, 200, await savedGeneric.clone().text());
  const blockedDelete = await deleteArtwork();
  assert.equal(blockedDelete.status, 409);
  assert.match((await blockedDelete.json()).error, /still used in a saved level/);
  const genericExport = () => jsonRequest(`/api/projects/${genericProjectId}/export-game`, {
    project: "Generic Export Fixture", version: "1.0.0", author: "Fixture author"
  });
  const genericResponse = await genericExport();
  assert.equal(genericResponse.status, 200, await genericResponse.clone().text());
  assert.match(genericResponse.headers.get("content-disposition"), /generic-grid-game\.zip/);
  const genericZipBytes = new Uint8Array(await genericResponse.arrayBuffer());
  const genericZip = unzipSync(genericZipBytes);
  const genericManifest = GamePackageManifestSchema.parse(JSON.parse(Buffer.from(genericZip["theme.json"]).toString("utf8")));
  const genericCampaign = validateGameCampaign(JSON.parse(Buffer.from(genericZip["campaign.json"]).toString("utf8")));
  assert.deepEqual(genericManifest.gamePackage.adapter, { id: "generic-grid", version: "1.0.0" });
  assert.equal(genericManifest.gamePackage.sdkVersion, "0.4.0");
  assert.deepEqual(genericCampaign.settings, { playerSpeed: 2 });
  const genericMap = genericCampaign.levels[0].map.sections[0].map;
  assert.equal(genericMap.objects.length, 4);
  assert.equal(genericMap.spawns.length, 2);
  assert.deepEqual(genericMap.collisions.map(collision => collision.objectId),
    ["solid-block", "collision-box", "second-collision-box"]);
  assert.equal(genericMap.objects.find(object => object.id === "pixel-lab-art").properties.alpha, 1);
  assert.equal(genericMap.objects.find(object => object.id === "solid-block").properties.alpha, 1);
  assert.equal(genericMap.objects.find(object => object.id === "collision-box").properties.alpha, 0);
  const overlaidArt = genericMap.objects.find(object => object.id === "pixel-lab-art");
  const invisibleBox = genericMap.objects.find(object => object.id === "collision-box");
  assert.ok(Math.abs(overlaidArt.position.x - invisibleBox.position.x) <
    (overlaidArt.properties.displaySize.width + invisibleBox.properties.displaySize.width) / 2);
  assert.ok(Math.abs(overlaidArt.position.y - invisibleBox.position.y) <
    (overlaidArt.properties.displaySize.height + invisibleBox.properties.displaySize.height) / 2);
  assert.deepEqual(genericMap.collisions.find(collision => collision.objectId === "collision-box").shape,
    { type: "rect", width: 32, height: 32 });
  assert.deepEqual(genericMap.objects.find(object => object.id === "pixel-lab-art").properties.displaySize,
    { width: record.width, height: record.height });
  assert.deepEqual(genericMap.objects.find(object => object.id === "pixel-lab-art").position,
    { x: 320 + record.width / 2, y: 352 + record.height / 2 });
  const genericMediaId = `imported-${hash.slice(0, 24)}`;
  assert.deepEqual(Buffer.from(genericZip[genericManifest.assets.required[genericMediaId].path]), artwork);
  assert.deepEqual(genericManifest.assetProvenance[genericMediaId], {
    author: "Fixture artist", source: "Studio test fixture", sourceFilename: "fixture.png"
  });
  for (const [mediaId, declaration] of Object.entries(genericManifest.assets.required)) {
    assert.equal(sha256(genericZip[declaration.path]), declaration.sha256, mediaId);
  }
  const genericDb = new DatabaseSync(database);
  try {
    const extra = generic.createEmptyLevelDocument("extra-generic-level", "Extra");
    genericDb.prepare("INSERT INTO maps (project_id, map_id, document_json, updated_at, model) VALUES (?, ?, ?, ?, ?)")
      .run(genericProjectId, extra.id, JSON.stringify(extra), "2026-01-02", generic.MODEL);
    const unsupported = await genericExport();
    assert.equal(unsupported.status, 400);
    assert.match((await unsupported.json()).error, /exactly one active level/);
    genericDb.prepare("DELETE FROM maps WHERE project_id = ? AND map_id = ?").run(genericProjectId, extra.id);
  } finally {
    genericDb.close();
  }
  assert.equal((await genericExport()).status, 200);
  const sectionState = await fetch(`${origin}/api/projects/${genericProjectId}/levels/${genericMapId}/sections`);
  assert.equal(sectionState.status, 200);
  const { revision: sectionRevision } = await sectionState.json();
  const secondSection = await jsonRequest(`/api/projects/${genericProjectId}/levels/${genericMapId}/sections`, {
    gridX: 1, gridY: 0, revision: sectionRevision
  });
  assert.equal(secondSection.status, 201, await secondSection.clone().text());
  const unsupportedSections = await genericExport();
  assert.equal(unsupportedSections.status, 400);
  assert.match((await unsupportedSections.json()).error, /exactly one active section/);
  if (process.env.STUDIO_ENGINE_CHECKOUT) {
    const engine = resolve(process.env.STUDIO_ENGINE_CHECKOUT);
    const enginePort = await freePort();
    const engineOrigin = `http://127.0.0.1:${enginePort}`;
    const engineStorage = await mkdtemp(join(tmpdir(), "studio-grid-engine-"));
    const engineDatabase = join(engineStorage, "engine.sqlite");
    const engineService = spawn(process.execPath, ["--import", "tsx", join(engine, "apps/server/src/main.ts")], {
      cwd: engine,
      env: { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(enginePort),
        PUBLIC_ORIGIN: engineOrigin, DATABASE_PATH: engineDatabase },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let engineOutput = "";
    engineService.stdout.on("data", chunk => { engineOutput += chunk; });
    engineService.stderr.on("data", chunk => { engineOutput += chunk; });
    try {
      let online = false;
      for (let attempt = 0; attempt < 150; attempt++) {
        if (engineService.exitCode !== null || engineService.signalCode !== null) {
          throw new Error(`Local Engine exited:\n${engineOutput}`);
        }
        try {
          await fetch(`${engineOrigin}/api/v1/auth/register`);
          online = true;
          break;
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
        }
        await delay(100);
      }
      assert.ok(online, `Local Engine did not start:\n${engineOutput}`);
      const enginePost = (url, body, cookie) => fetch(`${engineOrigin}${url}`, {
        method: "POST",
        headers: { origin: engineOrigin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body)
      });
      const users = [];
      for (const username of ["StudioGridHost", "StudioGridGuest"]) {
        const password = "test-only password with sufficient length";
        const registered = await enginePost("/api/v1/auth/register",
          { username, password, controlMode: "keyboard-mouse" });
        assert.equal(registered.status, 201, await registered.clone().text());
        const login = await enginePost("/api/v1/auth/login", { username, password });
        assert.equal(login.status, 200, await login.clone().text());
        users.push({ cookie: login.headers.get("set-cookie").split(";", 1)[0] });
      }
      const uploaded = await fetch(`${engineOrigin}/api/v1/games/upload`, {
        method: "POST",
        headers: { origin: engineOrigin, "content-type": "application/zip", cookie: users[0].cookie },
        body: genericZipBytes
      });
      assert.equal(uploaded.status, 201, await uploaded.clone().text());
      const { theme: installed } = await uploaded.json();
      const downloaded = await fetch(`${engineOrigin}/api/v1/themes/generic-grid/1.0.0/assets/${genericMediaId}?digest=${installed.digest}`, {
        headers: { cookie: users[0].cookie }
      });
      assert.equal(downloaded.status, 200, await downloaded.clone().text());
      assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), artwork);
      const createdMatch = await enginePost("/api/v1/sessions", {
        settings: {
          maxPlayers: 2, maxSpectators: 8, initialNpcsPerPlayer: 10,
          npcPopulationGrowthPercent: 20, baseNpcHealth: 100, npcHealthGrowthPercent: 10,
          respawnDelaySeconds: 5, maxLevels: 5, themeRevision: "generic-grid@1.0.0"
        }
      }, users[0].cookie);
      assert.equal(createdMatch.status, 201, await createdMatch.clone().text());
      const matchId = (await createdMatch.json()).session.id;
      const joined = await enginePost(`/api/v1/sessions/${matchId}/join`, {}, users[1].cookie);
      assert.equal(joined.status, 200, await joined.clone().text());
      const started = await enginePost(`/api/v1/sessions/${matchId}/start`, { expectedRevision: 0 }, users[0].cookie);
      assert.equal(started.status, 200, await started.clone().text());
      const { WebSocket } = createRequire(join(engine, "package.json"))("ws");
      const socket = new WebSocket(`${engineOrigin.replace("http", "ws")}/ws?sessionId=${matchId}`, {
        headers: { origin: engineOrigin, cookie: users[0].cookie }
      });
      try {
        await new Promise((ok, reject) => {
          socket.once("open", ok);
          socket.once("error", reject);
        });
        const snapshotWhere = (connection, predicate) => new Promise((ok, reject) => {
          const timeout = setTimeout(() => {
            connection.off("message", onMessage);
            reject(new Error("Timed out waiting for an Engine match snapshot."));
          }, 8000);
          const onMessage = bytes => {
            const message = JSON.parse(bytes.toString("utf8"));
            if (message.type === "server.error") {
              clearTimeout(timeout);
              connection.off("message", onMessage);
              reject(new Error(JSON.stringify(message.payload)));
            } else if (message.type === "server.snapshot" && predicate(message)) {
              clearTimeout(timeout);
              connection.off("message", onMessage);
              ok(message);
            }
          };
          connection.on("message", onMessage);
        });
        const initial = await snapshotWhere(socket, message => message.payload.players?.length === 2);
        assert.deepEqual(initial.payload.players.map(player => player.position), [
          { x: 272, y: 376 }, { x: 496, y: 472 }
        ]);
        assert.ok(initial.payload.astraeum.map.objects.some(object =>
          object.assetId === "custom-art" && object.mediaId === genericMediaId));
        assert.equal(initial.payload.astraeum.map.objects.find(object => object.id === "pixel-lab-art").alpha, 1);
        assert.equal(initial.payload.astraeum.map.objects.find(object => object.id === "collision-box").alpha, 0);
        assert.equal(initial.payload.astraeum.map.objects.find(object => object.id === "solid-block").alpha, 1);
        socket.send(JSON.stringify({
          v: 1, type: "client.input",
          payload: { sequence: 0, action: { type: "move", moveX: 1, moveY: 0 } }
        }));
        const moved = await snapshotWhere(socket, message => message.tick >= initial.tick + 65);
        const host = moved.payload.players.find(player => player.position.y === initial.payload.players[0].position.y);
        assert.ok(host.position.x > 272, "The host should move toward the star.");
        assert.ok(host.position.x <= 316,
          `The invisible collision box over the star should stop the moving player; position ${JSON.stringify(host.position)}, ` +
          `collisions ${JSON.stringify(genericMap.collisions)}.`);
        const guestSocket = new WebSocket(`${engineOrigin.replace("http", "ws")}/ws?sessionId=${matchId}`, {
          headers: { origin: engineOrigin, cookie: users[1].cookie }
        });
        try {
          await new Promise((ok, reject) => {
            guestSocket.once("open", ok);
            guestSocket.once("error", reject);
          });
          const guestInitial = await snapshotWhere(guestSocket, message => message.payload.players?.length === 2);
          guestSocket.send(JSON.stringify({
            v: 1, type: "client.input",
            payload: { sequence: 0, action: { type: "move", moveX: 0, moveY: -1 } }
          }));
          const guestMoved = await snapshotWhere(guestSocket, message => message.tick >= guestInitial.tick + 65);
          const guest = guestMoved.payload.players.find(player => player.position.x === 496);
          assert.ok(guest.position.y < 472 && guest.position.y >= 388,
            `The authored collision box should stop the second player; position ${JSON.stringify(guest.position)}.`);
        } finally {
          guestSocket.close();
        }
        console.log("Local Engine: regular-user upload, PNG asset/snapshot, two spawns and blocked movement passed.");
      } finally {
        socket.close();
      }
    } finally {
      if (engineService.exitCode === null && engineService.signalCode === null) {
        const exited = once(engineService, "exit");
        engineService.kill("SIGTERM");
        await exited;
      }
      await rm(engineStorage, { recursive: true, force: true });
    }
  }
  for (const [brightness, version] of [[0.2, "1.0.2"], [0.4, "1.0.3"]]) {
    const databaseWriter = new DatabaseSync(database);
    try {
      databaseWriter.prepare("UPDATE maps SET document_json = ? WHERE project_id = ? AND map_id = ?")
        .run(JSON.stringify({ ...document, ambientBrightness: brightness }), projectId, mapId);
    } finally {
      databaseWriter.close();
    }
    const savedRecords = records();
    const litExport = await exportGame({ version });
    if (GAME_PACKAGE_SDK_VERSION === "0.3.0") {
      assert.equal(litExport.status, 400);
      assert.match((await litExport.json()).error, /level lighting requires an Engine kit/);
    } else {
      assert.equal(litExport.status, 200, await litExport.clone().text());
      const litEntries = unzipSync(new Uint8Array(await litExport.arrayBuffer()));
      const litCampaign = validateGameCampaign(JSON.parse(Buffer.from(litEntries["campaign.json"]).toString("utf8")));
      assert.equal(litCampaign.levels[0].lighting.ambientBrightness, brightness);
    }
    assert.deepEqual(records(), savedRecords, "lighting export must not change the saved level");
  }

  console.log("Export endpoint: ZIP manifest, artwork, database preservation, missing media and hash mismatch passed.");
} finally {
  if (service && service.exitCode === null && service.signalCode === null) {
    const exited = once(service, "exit");
    service.kill("SIGTERM");
    await exited;
  }
  await rm(temporary, { recursive: true, force: true });
}
