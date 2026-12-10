// The release owns the starter. Only an explicit, authenticated Open Game action
// creates a project. Repeated requests must never overwrite a user's progress.
import { readFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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
  return { summary, copy: options => copyStarter(spec, options) };
}

function copyStarter(spec, { database, gamesDirectory, runtime, validate }) {
  const { project, levels, sections, start, maps, assets, imports } = spec;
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
    for (const row of imports) {
      const dir = join(folder, "assets", row.import_id);
      mkdirSync(dir);
      write(join(dir, "source-metadata.json"), row.source_metadata);
      insert("project_asset_imports", "import_id,name,category,author,source,source_filename,source_metadata,metadata_sha256,archive_sha256,created_at",
        [row.import_id, row.name, row.category, row.author, row.source, row.source_filename, row.source_metadata,
          row.metadata_sha256, row.archive_sha256, row.created_at]);
    }
    for (const row of assets) {
      write(join(folder, "assets", row.import_id, row.asset_id + row.ext), row.data);
      insert("project_assets", "asset_id,import_id,source_path,direction,width,height,sha256,collision_json",
        [row.asset_id, row.import_id, row.source_path, row.direction, row.width, row.height, row.sha256, row.collision_json]);
    }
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
