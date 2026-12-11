import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Account directories are named with the hash of the authenticated Engine account ID.
export function distributeHostedArtwork(workspaces, starter) {
  let copies = 0, added = 0;
  const failures = [];
  const root = resolve(workspaces);
  if (!lstatSync(root, { throwIfNoEntry: false })) return { copies, added, failures };
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[0-9a-f]{64}$/.test(entry.name)) continue;
    const directory = join(root, entry.name);
    const path = join(directory, "studio.sqlite");
    let database;
    try {
      const file = lstatSync(path, { throwIfNoEntry: false });
      if (!file) continue;
      if (!file.isFile()) throw new Error("Expected a regular workspace database.");
      database = new DatabaseSync(path);
      database.exec("PRAGMA busy_timeout=5000");
      if (!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_levels'").get()) continue;
      const id = starter.summary.projectId;
      if (!database.prepare("SELECT 1 FROM project_levels WHERE project_id=?").get(id)) continue;
      const assets = join(directory, "games", id, "assets");
      if (realpathSync(assets) !== assets || !lstatSync(assets).isDirectory()) throw new Error("Expected the saved copy’s artwork directory.");
      added += starter.distribute(database, assets);
      copies++;
    } catch (error) {
      failures.push(entry.name + ": " + error.message);
    } finally { database?.close(); }
  }
  return { copies, added, failures };
}
