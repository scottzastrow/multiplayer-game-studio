import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readOstrichStarter } from "../../tools/read-ostrich-starter.mjs";
import { gunzipSync } from "node:zlib";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";

const directory = mkdtempSync(resolve("studio/data", "hosted-test-"));
const origin = "https://engine.example";
const accounts = new Map([["first", "account-a"], ["second", "account-b"]]);
const engine = createServer((request, response) => {
  assert.equal(request.url, "/api/v1/me");
  const id = accounts.get(request.headers.cookie);
  response.writeHead(id ? 200 : 401, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ account: { id } }));
});

let studio;
try {
  engine.listen(8082, "127.0.0.1");
  await once(engine, "listening");
  const starterPath = resolve(directory, "starter.json.gz");
  async function launch() {
    studio = spawn(process.execPath, ["studio/server.mjs"], {
      env: {
        ...process.env,
        STUDIO_PUBLIC_ORIGIN: origin,
        STUDIO_WORKSPACES_PATH: resolve(directory, "accounts"),
        STUDIO_OSTRICH_STARTER: starterPath,
        STUDIO_DATABASE_PATH: resolve(directory, "studio.sqlite"),
        STUDIO_API_PORT: "0"
      },
      stdio: ["ignore", "pipe", "inherit"]
    });
    return new Promise((resolve, reject) => {
      studio.stdout.on("data", chunk => {
        const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (url) resolve(url);
      });
      studio.once("exit", code => reject(new Error(`Studio exited (${code}) before listening`)));
    });
  }
  let address = await launch();
  const api = (path, cookie, options = {}) => fetch(address + path, {
    ...options,
    headers: { Cookie: cookie, ...options.headers }
  });
  const projects = "/api/projects";
  assert.equal((await api(projects, "unknown")).status, 401);
  const first = await api(projects, "first");
  const second = await api(projects, "second");
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const workspace = first.headers.get("X-Studio-Workspace");
  assert.notEqual(workspace, second.headers.get("X-Studio-Workspace"));
  assert.ok((await first.json()).maps.some(map => map.projectId === "astraeum-tower"));

  const post = (path, cookie, payload, requestOrigin = origin) => api(path, cookie, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: requestOrigin, "X-Studio-Workspace": workspace },
    body: JSON.stringify(payload)
  });
  const project = { name: "Private game", author: "Test", width: 2048, height: 2048, model: "generic-grid-v1" };
  assert.equal((await post(projects, "second", project)).status, 403);
  assert.equal((await post(projects, "first", project, "https://other.example")).status, 403);
  const created = await post(projects, "first", project);
  assert.equal(created.status, 201);
  const { projectId } = await created.json();
  const assets = `${projects}/${projectId}/assets`;
  const uploaded = await post(assets, "first", {
    filename: "candle.png",
    data: readFileSync("games/astraeum-tower/assets/candle.png").toString("base64"),
    name: "Candle", category: "item", author: "Test", source: "Fixture"
  });
  assert.equal(uploaded.status, 201);
  const { assetId } = (await uploaded.json()).assets[0];
  assert.equal((await api(`${assets}/${assetId}`, "first")).status, 200);
  assert.equal((await api(`${assets}/${assetId}`, "second")).status, 404);
  assert.ok((await (await api(projects, "first")).json()).maps.some(map => map.projectId === projectId));
  assert.ok(!(await (await api(projects, "second")).json()).maps.some(map => map.projectId === projectId));
  // Build an operator snapshot from just the new game in a disposable account.
  const copy = "/api/starters/ostrich/copy";
  assert.equal((await post(copy, "first", {})).status, 404);
  studio.kill();
  await once(studio, "exit");
  const source = resolve(directory, "accounts", workspace);
  const local = resolve(directory, "local");
  mkdirSync(resolve(local, "studio/data"), { recursive: true });
  cpSync(resolve(source, "studio.sqlite"), resolve(local, "studio/data/studio.sqlite"));
  cpSync(resolve(source, "games"), resolve(local, "games"), { recursive: true });
  const snapshot = readOstrichStarter(local, projectId);
  const spec = JSON.parse(gunzipSync(snapshot.data));
  assert.equal(spec.maps.length, 1);
  assert.equal(spec.assets.length, 1);
  assert.equal(spec.imports[0].author, "Test");
  assert.ok(!JSON.stringify(spec).includes("astraeum-tower-floor-1"));
  rmSync(resolve(local, "games", projectId, "assets"), { recursive: true });
  assert.throws(() => readOstrichStarter(local, projectId));
  writeFileSync(starterPath, snapshot.data);
  address = await launch();
  const listed = await (await api(projects, "first")).json();
  assert.equal(listed.starter.author, "Test");
  assert.equal(listed.starter.name, project.name);
  const id = listed.starter.projectId;
  assert.ok(!listed.maps.some(m => m.projectId === id));
  assert.equal((await post(copy, "unknown", {})).status, 401);
  assert.equal((await post(copy, "second", {})).status, 403);
  assert.equal((await post(copy, "first", {}, "https://other.example")).status, 403);
  assert.equal((await api(copy, "first")).status, 405);
  assert.equal((await post(copy, "first", {})).status, 201);
  assert.equal((await post(copy, "first", {})).status, 200);
  const after = (await (await api(projects, "first")).json()).maps;
  assert.equal(after.filter(m => m.projectId === id).length, 1);
  assert.equal(after.find(m => m.projectId === id).project.name, "Private game (starter 1)");
  assert.ok(after.find(m => m.projectId === projectId).supported);
  const art = projects + "/" + id + "/assets/" + assetId;
  assert.equal((await api(art, "first")).status, 200);
  assert.equal((await api(art, "second")).status, 404);
  const other = second.headers.get("X-Studio-Workspace");
  const copied = await api(copy, "second", { method: "POST", headers: { Origin: origin, "X-Studio-Workspace": other } });
  assert.equal(copied.status, 201);
  const change = await api(art, "first", { method: "DELETE", headers: { Origin: origin, "X-Studio-Workspace": workspace } });
  assert.equal(change.status, 204);
  assert.equal((await post(copy, "first", {})).status, 200);
  assert.equal((await api(art, "first")).status, 404);
  assert.equal((await api(art, "second")).status, 200);
  assert.deepEqual(readFileSync(starterPath), snapshot.data);
  console.log("Protected starter, isolated copies, name conflict, missing art and repeat opens passed.");
  // Upgrade the installed starter after both accounts already own a copy.
  const extra = await post(assets, "first", {
    filename: "crate.png", data: readFileSync("games/astraeum-tower/assets/crate.png").toString("base64"),
    name: "Crate", category: "prop", author: "Fixture artist", source: "Test fixture",
    collision: { x: 1, y: 1, width: 8, height: 8 }
  });
  assert.equal(extra.status, 201);
  const crate = (await extra.json()).assets[0];
  const update = "/api/starters/ostrich/artwork";
  const palette = projects + "/" + id + "/assets";
  const owned = async who => (await api(palette, who)).json();
  const select = { assetIds: [crate.assetId] };
  const personal = await post(palette, "first", {
    filename: "barrel.png", data: readFileSync("games/astraeum-tower/assets/barrel.png").toString("base64"),
    name: "My barrel", category: "prop", author: "My credit", source: "My own import",
    collision: { x: 2, y: 2, width: 5, height: 5 }
  });
  assert.equal(personal.status, 201);
  const custom = (await personal.json()).assets[0];
  const sections = async () => {
    const res = await api(projects + "/" + id + "/levels/" + spec.start + "/sections", "first");
    assert.equal(res.status, 200);
    return res.json();
  };
  const existingCrateResponse = await api(palette, "second", {
    method: "POST", headers: { Origin: origin, "X-Studio-Workspace": other, "Content-Type": "application/json" },
    body: JSON.stringify({ filename: "crate.png", data: readFileSync("games/astraeum-tower/assets/crate.png").toString("base64"),
      name: "My crate", category: "prop", author: "Other artist", source: "Private import",
      collision: { x: 2, y: 2, width: 4, height: 4 } })
  });
  assert.equal(existingCrateResponse.status, 201);
  const existingCrate = (await existingCrateResponse.json()).assets[0];
  const before = await sections();
  studio.kill();
  await once(studio, "exit");
  cpSync(resolve(source, "studio.sqlite"), resolve(local, "studio/data/studio.sqlite"));
  cpSync(resolve(source, "games", projectId), resolve(local, "games", projectId), { recursive: true });
  writeFileSync(starterPath, readOstrichStarter(local, projectId).data);
  // Older deployed copies predate delivery receipts. This account already owns the
  // newly published image with its own credit and collider.
  const secondDb = new DatabaseSync(resolve(directory, "accounts", other, "studio.sqlite"));
  try { secondDb.exec("DROP TABLE joust_starter_deliveries"); } finally { secondDb.close(); }
  address = await launch();

  assert.equal((await post(copy, "first", {})).status, 200);
  // Read individual images before opening the palette: startup delivered to the offline copy.
  assert.equal((await api(palette + "/" + crate.assetId, "first")).status, 200);
  assert.equal((await owned("first")).starterArtwork.length, 1);
  assert.equal((await post(update, "unknown", select)).status, 401);
  assert.equal((await post(update, "second", select)).status, 403);
  assert.equal((await post(update, "first", select, "https://other.example")).status, 403);
  assert.equal((await post(update, "first", { assetIds: [crate.assetId, "invalid"] })).status, 400);
  assert.equal((await owned("first")).assets.length, 2);
  const add = await post(update, "first", select);
  assert.deepEqual(await add.json(), { added: 0 });
  assert.equal((await api(art, "first")).status, 404);
  const result = await owned("first");
  assert.deepEqual(result.starterArtwork.map(a => a.assetId), [assetId]);
  const installed = result.assets.find(row => row.assetId === crate.assetId);
  assert.deepEqual(installed.collision, crate.collision);
  assert.equal(installed.author, crate.author);
  assert.deepEqual(Buffer.from(await (await api(palette + "/" + crate.assetId, "first")).arrayBuffer()),
    readFileSync("games/astraeum-tower/assets/crate.png"));
  assert.deepEqual(await (await post(update, "first", select)).json(), { added: 0 });
  assert.deepEqual(await sections(), before);
  assert.deepEqual((await owned("first")).assets.find(row => row.assetId === custom.assetId), custom);
  assert.equal((await owned("second")).assets.length, 2);
  assert.deepEqual((await owned("second")).assets.find(row => row.assetId === crate.assetId), existingCrate);
  assert.equal((await api(palette + "/" + crate.assetId, "second")).status, 200);
  assert.deepEqual(await (await post(update, "first", { assetIds: [assetId] })).json(), { added: 1 });
  assert.deepEqual((await owned("first")).starterArtwork, []);
  accounts.set("third", "new-account-after-publication");
  const newWorkspace = await api(projects, "third");
  const newCopy = await api(copy, "third", { method: "POST", headers: { Origin: origin, "X-Studio-Workspace": newWorkspace.headers.get("X-Studio-Workspace") } });
  assert.equal(newCopy.status, 201);
  assert.equal((await owned("third")).assets.length, 2);
  assert.deepEqual((await owned("third")).starterArtwork, []);
  assert.equal((await api(palette + "/" + custom.assetId, "third")).status, 404);
  console.log("New and existing accounts received published Joust artwork automatically.");
  console.log("Starter upgrades passed: opt-in selection, original bytes and colliders, retries, preserved maps and isolated accounts.");
  accounts.delete("first");
  assert.equal((await api(projects, "first")).status, 401);
  console.log("Hosted workspaces passed: private projects and artwork, wrong-origin writes, stale tabs and revocation.");
} finally {
  if (studio && studio.exitCode === null && studio.signalCode === null) {
    studio.kill();
    await once(studio, "exit");
  }
  await new Promise(resolve => engine.close(resolve));
  rmSync(directory, { recursive: true, force: true });
}
