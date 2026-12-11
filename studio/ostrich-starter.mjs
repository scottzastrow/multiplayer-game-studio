// The release owns the starter. Only an explicit, authenticated Open Game action
// creates a project. Repeated requests must never overwrite a user's progress.
import { readFileSync, mkdirSync, rmSync, writeFileSync, lstatSync, renameSync, unlinkSync, rmdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, relative } from "node:path";
import { gunzipSync } from "node:zlib";
import { sha256, parseAssetUpload, validateImportFields } from "./asset-import.js";
import { isProjectMapId } from "./project-identity.js";
import { MODEL } from "../games/generic-grid-v1/src/project.js";

const projectId = "starter-ostrich-v1";
function requireValid(ok, message) {
  if (!ok) throw new Error(message);
}

export function loadStarter(path) {
  let bytes;
  try { bytes = readFileSync(path); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const spec = JSON.parse(gunzipSync(bytes, { maxOutputLength: 512 * 1024 * 1024 }));
  const { project, levels, start, imports, assets, maps } = spec;
  requireValid(spec.version === 1 && project.model === MODEL && project.name.trim() && project.author.trim() &&
    levels.includes(start) && levels.every(isProjectMapId), "Invalid starter description.");
  for (const row of imports) {
    validateImportFields(row);
    row.source_metadata = Buffer.from(row.source_metadata, "base64");
    requireValid(isProjectMapId(row.import_id) && sha256(row.source_metadata) === row.metadata_sha256, "Invalid import metadata.");
  }
  const assetIds = new Set();
  for (const row of assets) {
    row.data = Buffer.from(row.data, "base64");
    requireValid(imports.some(i => i.import_id === row.import_id) && sha256(row.data) === row.sha256 &&
      row.asset_id === "asset-" + row.sha256, "Invalid starter artwork.");
    row.ext = row.source_path.toLowerCase().endsWith(".gif") ? ".gif" : ".png";
    const image = parseAssetUpload("image" + row.ext, row.data).images[0];
    requireValid(image.width === row.width && image.height === row.height, "Starter artwork dimensions changed.");
    assetIds.add(row.asset_id);
  }
  for (const map of maps) {
    requireValid(map.model === MODEL && isProjectMapId(map.map_id), "Invalid starter map.");
    JSON.parse(map.document_json, (_key, value) => {
      if (typeof value === "string" && /^asset-[a-f0-9]{64}$/.test(value)) {
        requireValid(assetIds.has(value), "Missing artwork referenced by a starter level.");
      }
      return value;
    });
  }
  const summary = { projectId, mapId: start, name: project.name, author: project.author,
    levels: levels.length, assets: assets.length };
  const credits = new Map(imports.map(row => [row.import_id, row]));
  const artwork = assets.map(row => ({
    assetId: row.asset_id, name: credits.get(row.import_id).name, file: row.source_path,
    author: credits.get(row.import_id).author
  }));
  return {
    summary, copy: options => copyStarter(spec, options),
    missing: owned => artwork.filter(row => !owned.has(row.assetId)),
    add(database, directory, ids) {
      if (!Array.isArray(ids) || !ids.length || ids.length > assets.length || ids.some(id => !assetIds.has(id))) {
        throw new TypeError("Select artwork from the installed Joust starter.");
      }
      const selected = new Set(ids);
      return updateArtwork(spec, database, directory, selected);
    },
    distribute(database, directory) {
      return updateArtwork(spec, database, directory);
    }
  };
}

// One delivery per content ID keeps a later palette deletion local to its owner.
function deliveryTable(database) {
  database.exec("CREATE TABLE IF NOT EXISTS joust_starter_deliveries (asset_id TEXT PRIMARY KEY)");
}

function recordDeliveries(database, rows) {
  const insert = database.prepare("INSERT OR IGNORE INTO joust_starter_deliveries (asset_id) VALUES (?)");
  for (const row of rows) insert.run(row.asset_id);
}

function updateArtwork(spec, database, directory, selected) {
  const addedFiles = [], addedDirectories = [];
  database.exec("BEGIN IMMEDIATE");
  try {
    let candidates;
    if (selected) {
      candidates = spec.assets.filter(row => selected.has(row.asset_id));
    } else {
      deliveryTable(database);
      const delivered = new Set(database.prepare("SELECT asset_id FROM joust_starter_deliveries").all().map(row => row.asset_id));
      candidates = spec.assets.filter(row => !delivered.has(row.asset_id));
    }
    let count = 0;
    if (candidates.length) {
      const owned = new Set(database.prepare("SELECT asset_id FROM project_assets WHERE project_id=?").all(projectId).map(r => r.asset_id));
      const missing = candidates.filter(row => !owned.has(row.asset_id));
      installArtwork(spec, missing, database, directory, addedFiles, addedDirectories);
      if (!selected) recordDeliveries(database, candidates);
      count = missing.length;
    }
    database.exec("COMMIT");
    return count;
  } catch (error) {
    try {
      for (const file of addedFiles.reverse()) unlinkSync(file);
      for (const dir of addedDirectories.reverse()) rmdirSync(dir);
    } finally { database.exec("ROLLBACK"); }
    throw error;
  }
}

function copyStarter(spec, { database, gamesDirectory, runtime, validate }) {
  const { project, levels, sections, start, maps, assets } = spec;
  const folder = join(gamesDirectory, projectId);
  const createdAt = new Date().toISOString();
  let created = false;
  database.exec("BEGIN IMMEDIATE");
  try {
    const existing = database.prepare("SELECT starting_map_id FROM project_levels WHERE project_id=?").get(projectId);
    if (existing) {
      database.exec("COMMIT");
      return { projectId, mapId: existing.starting_map_id, created: false };
    }
    let name = project.name;
    const taken = database.prepare("SELECT 1 FROM projects WHERE name_key=?");
    const key = () => name.normalize("NFKC").toLowerCase();
    for (let n = 1; taken.get(key()); n++) name = project.name + " (starter " + n + ")";
    mkdirSync(gamesDirectory, { recursive: true });
    mkdirSync(folder);
    created = true;
    const write = (file, bytes) => writeFileSync(file, bytes, { flag: "wx" });
    const meta = { formatVersion: 1, projectId, name, author: project.author, model: MODEL,
      runtimeAdapter: "generic-runtime-v1", mapIds: levels, createdAt };
    write(join(folder, "project.json"), JSON.stringify(meta, null, 2) + "\n");
    mkdirSync(join(folder, "src"));
    const adapter = relative(join(folder, "src"), runtime).replaceAll("\\", "/");
    write(join(folder, "src/runtime.js"), 'export { genericPreview, genericSkin } from ' + JSON.stringify(adapter) + ';\n');
    mkdirSync(join(folder, "assets"));
    const insert = (table, fields, values) => database.prepare(
      `INSERT INTO ${table} (project_id,${fields}) VALUES (?,${values.map(() => "?").join(",")})`).run(projectId, ...values);
    insert("projects", "name,name_key,author,model,created_at", [name, key(), project.author, MODEL, createdAt]);
    installArtwork(spec, assets, database, join(folder, "assets"), [], []);
    deliveryTable(database);
    recordDeliveries(database, assets);
    for (const map of maps) insert("maps", "map_id,document_json,updated_at,model", [map.map_id, map.document_json, createdAt, MODEL]);
    insert("project_levels", "starting_map_id", [start]);
    for (const id of new Set(sections.map(s => s.level_map_id))) insert("level_section_sets", "level_map_id", [id]);
    for (const s of sections) insert("level_sections", "level_map_id,section_id,map_id,grid_x,grid_y",
      [s.level_map_id, s.section_id, s.map_id, s.grid_x, s.grid_y]);
    validate(projectId, maps, levels);
    database.exec("COMMIT");
    return { projectId, mapId: start, created: true };
  } catch (error) {
    try { database.exec("ROLLBACK"); }
    finally { if (created) rmSync(folder, { recursive: true, force: true }); }
    throw error;
  }
}

// Write complete files before publishing their names. A retry may encounter files
// left by a crash or by a palette deletion. Reuse only byte-identical originals.
function installArtwork(spec, selected, database, directory, addedFiles, addedDirectories) {
  if (!selected.length) return;
  function keepFile(path, bytes) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat) {
      requireValid(stat.isFile() && readFileSync(path).equals(bytes), "Existing artwork differs from the starter.");
      return;
    }
    const temporary = join(directory, ".starter-" + randomUUID());
    try {
      writeFileSync(temporary, bytes, { flag: "wx" });
      renameSync(temporary, path);
      addedFiles.push(path);
    } finally { rmSync(temporary, { force: true }); }
  }
  const groups = new Set(selected.map(row => row.import_id));
  const existingImport = database.prepare("SELECT metadata_sha256, archive_sha256 FROM project_asset_imports WHERE project_id=? AND import_id=?");
  const insertImport = database.prepare(`INSERT INTO project_asset_imports
    (project_id, import_id, name, category, author, source, source_filename, source_metadata, metadata_sha256, archive_sha256, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of spec.imports) {
    if (!groups.has(row.import_id)) continue;
    const existing = existingImport.get(projectId, row.import_id);
    const dir = join(directory, row.import_id);
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat) requireValid(stat.isDirectory(), "Expected a real artwork import directory.");
    else { mkdirSync(dir); addedDirectories.push(dir); }
    if (existing) {
      requireValid(existing.metadata_sha256 === row.metadata_sha256 && existing.archive_sha256 === row.archive_sha256,
        "An existing import has different source metadata.");
    } else {
      insertImport.run(projectId, row.import_id, row.name, row.category, row.author, row.source, row.source_filename,
        row.source_metadata, row.metadata_sha256, row.archive_sha256, row.created_at);
    }
    keepFile(join(dir, "source-metadata.json"), row.source_metadata);
  }
  const insertAsset = database.prepare(`INSERT INTO project_assets
    (project_id, asset_id, import_id, source_path, direction, width, height, sha256, collision_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of selected) {
    keepFile(join(directory, row.import_id, row.asset_id + row.ext), row.data);
    insertAsset.run(projectId, row.asset_id, row.import_id, row.source_path, row.direction, row.width, row.height,
      row.sha256, row.collision_json);
  }
}
