// Operator-side snapshot. Never ship the local SQLite file, editor history or project code.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

export function readOstrichStarter(root, id) {
  const need = (ok, message) => { if (!ok) throw new Error(message); };
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  const folder = join(root, "games", id);
  need(/^[a-z0-9-]+$/.test(id), "Invalid source project.");
  const checked = (path, directory = false) => {
    const stat = lstatSync(path);
    need(directory ? stat.isDirectory() : stat.isFile(), "Unexpected link or special file in the source project.");
    return path;
  };
  checked(folder, true);
  const db = new DatabaseSync(checked(join(root, "studio", "data", "studio.sqlite")), { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; BEGIN");
    const all = sql => db.prepare(sql).all(id);
    const project = all("SELECT name, author, model FROM projects WHERE project_id = ?")[0];
    need(project?.model === "generic-grid-v1" && project.author.trim(), "The selected Studio database has no matching saved Generic Grid project with an author.");
    const start = all("SELECT starting_map_id AS id FROM project_levels WHERE project_id = ?")[0]?.id;
    const levels = all(`SELECT map_id AS id FROM maps m WHERE project_id=? AND deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM world_sections w WHERE w.project_id=m.project_id AND w.map_id=m.map_id)
      AND NOT EXISTS (SELECT 1 FROM level_sections s WHERE s.project_id=m.project_id AND s.map_id=m.map_id AND s.level_map_id!=s.map_id)
      AND NOT EXISTS (SELECT 1 FROM level_section_archives a WHERE a.project_id=m.project_id AND a.map_id=m.map_id AND a.level_map_id!=a.map_id)
      ORDER BY updated_at, map_id`).map(row => row.id);
    need(levels.includes(start), "Save a playable starting level in the local project first.");
    const sections = all("SELECT level_map_id, section_id, map_id, grid_x, grid_y FROM level_sections WHERE project_id=?")
      .filter(row => levels.includes(row.level_map_id));
    for (const level of levels) {
      const members = sections.filter(row => row.level_map_id === level);
      need(!members.length || members.some(row => row.map_id === level), "A root section is archived. Restore it before sharing this starter.");
    }
    const ids = new Set([...levels, ...sections.map(row => row.map_id)]);
    const maps = all("SELECT map_id, document_json, model FROM maps WHERE project_id=? AND deleted_at IS NULL ORDER BY updated_at, map_id")
      .filter(row => ids.has(row.map_id));
    need(maps.length === ids.size && maps.every(m => m.model === project.model), "Incomplete or mixed-model level data.");
    const assets = all(`SELECT asset_id, import_id, source_path, direction, width, height, sha256, collision_json
      FROM project_assets WHERE project_id=? ORDER BY asset_id`);
    const imports = all(`SELECT import_id, name, category, author, source, source_filename, source_metadata,
      metadata_sha256, archive_sha256, created_at FROM project_asset_imports i WHERE project_id=?
      AND EXISTS (SELECT 1 FROM project_assets a WHERE a.project_id=i.project_id AND a.import_id=i.import_id)`);
    for (const row of imports) {
      need(digest(row.source_metadata) === row.metadata_sha256, "Imported metadata changed.");
      row.source_metadata = Buffer.from(row.source_metadata).toString("base64");
    }
    for (const asset of assets) {
      need(/^[a-z0-9-]+$/.test(asset.import_id) && /^asset-[0-9a-f]{64}$/.test(asset.asset_id), "Invalid artwork ID.");
      const dir = checked(join(checked(join(folder, "assets"), true), asset.import_id), true);
      const ext = asset.source_path.toLowerCase().endsWith(".gif") ? ".gif" : ".png";
      const bytes = readFileSync(checked(join(dir, asset.asset_id + ext)));
      need(digest(bytes) === asset.sha256 && asset.asset_id === "asset-" + asset.sha256, "Artwork changed. Check " + asset.source_path);
      asset.data = bytes.toString("base64");
    }
    const snapshot = { version: 1, project, start, levels, sections, maps, imports, assets };
    const data = gzipSync(JSON.stringify(snapshot));
    return { name: project.name, author: project.author, levels: levels.length, maps: maps.length, assets: assets.length, data };
  } finally {
    db.close();
  }
}
