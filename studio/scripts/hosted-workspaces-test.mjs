import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
  studio = spawn(process.execPath, ["studio/server.mjs"], {
    env: {
      ...process.env,
      STUDIO_PUBLIC_ORIGIN: origin,
      STUDIO_DATABASE_PATH: resolve(directory, "studio.sqlite"),
      STUDIO_API_PORT: "0"
    },
    stdio: ["ignore", "pipe", "inherit"]
  });
  const address = await new Promise((resolve, reject) => {
    studio.stdout.on("data", chunk => {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) resolve(url);
    });
    studio.once("exit", code => reject(new Error(`Studio exited (${code}) before listening`)));
  });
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
