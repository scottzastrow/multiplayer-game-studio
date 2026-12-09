// Studio chooses the signed-in account's database before routing this request.
// Only server-generated copy IDs can be saved. The supplied sample stays read-only.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { pngDimensions } from "../../studio/asset-import.js";
import { ART,ID,originalArena,validateArena } from "./src/arena.js";
import { exportArena } from "./package.mjs";

const prefix=ID+"-";
const validId=id=>typeof id==="string" && /^astraeum-skyriders-[0-9a-f]{16}$/.test(id);
function clean(input,limit,required=true){
  if(typeof input!=="string" || (required && !input.trim()) || input.trim().length>limit ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(input))
    throw new TypeError("Use a single line of up to "+limit+" characters.");
  return input.trim();
}
function sourceDocument(input){
  const arena=validateArena(input.arena);
  const art={};
  let total=0;
  if(input.art!==undefined){
    if(!input.art||typeof input.art!=="object"||Array.isArray(input.art))throw new TypeError("Invalid artwork.");
    for(const [id,item] of Object.entries(input.art)){
      if(!ART.includes(id)||typeof item?.png!=="string")throw new TypeError("Unknown artwork slot.");
      const png=Buffer.from(item.png,"base64");
      total+=png.length;
      if(total>4*1024*1024 || png.toString("base64")!==item.png)throw new TypeError("Use up to 4 MB of replacement PNGs.");
      const original=readFileSync(new URL("./assets/"+id+".png",import.meta.url));
      const {width,height}=pngDimensions(png);
      if(width!==original.readUInt32BE(16)||height!==original.readUInt32BE(20))
        throw new TypeError("Match the original dimensions of "+id+".");
      art[id]={png:item.png,author:clean(item.author,64)};
    }
  }
  return JSON.stringify({arena,art});
}
function compare(a,b){
  const x=a.split(".").map(Number),y=b.split(".").map(Number);
  return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];
}
export async function skyridersRequest({path,request,response,send,readJson,database}){
  const failure=(code,error)=>send(response,code,{error});
  try{
    const exporting=path==="/api/skyriders/export";
    const method=request.method;
    if(exporting ? method!=="POST" : !["GET","PUT","POST"].includes(method))return failure(405,"Method not allowed.");
    const get=method==="GET";
    const input=get?{}:await readJson(request,exporting?65536:6*1024*1024);
    const id=get?new URL(request.url,"http://localhost").searchParams.get("id"):input?.id;
    const create=!exporting && method==="POST";
    if(!get && !/^application\/json(?:;|$)/i.test(request.headers["content-type"]??""))
      return failure(415,"Send a JSON document.");
    if(!create && !(get && id===null) && !validId(id))return failure(400,"Save a copy before updating or exporting.");
    const exists=()=>!!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='skyriders_copies'").get();
    function view(selected){
      const copies=exists()?database.prepare("SELECT id,name FROM skyriders_copies ORDER BY updated DESC,rowid DESC").all():[];
      if(!selected)return {id:null,name:"Astraeum Skyriders",revision:0,arena:originalArena(),copies};
      const row=exists()&&database.prepare("SELECT * FROM skyriders_copies WHERE id=?").get(selected);
      if(!row)return null;
      const source=JSON.parse(row.document);
      return {id:row.id,name:row.name,credit:row.credit,revision:row.revision,arena:validateArena(source.arena??source),art:source.art??{},
        version:row.version,exported:row.exported,exportRevision:row.export_revision,copies};
    }
    if(get){
      const result=view(id);
      return result?send(response,200,result):failure(404,"Copy not found in this workspace.");
    }
    if(create){
      const source=sourceDocument(input);
      const newId=prefix+randomBytes(8).toString("hex");
      const name=clean(input.name,46)+" · "+newId.slice(-8);
      const credit=clean(input.credit??"",45,false);
      database.exec(`CREATE TABLE IF NOT EXISTS skyriders_copies(
        id TEXT PRIMARY KEY, name TEXT NOT NULL, credit TEXT NOT NULL, revision INTEGER NOT NULL,
        document TEXT NOT NULL, version TEXT NOT NULL, exported TEXT, export_revision INTEGER,
        updated INTEGER NOT NULL)`);
      database.prepare("INSERT INTO skyriders_copies VALUES (?,?,?,1,?,'1.0.0',NULL,NULL,?)")
        .run(newId,name,credit,source,Date.now());
      return send(response,201,view(newId));
    }
    const current=view(id);
    if(!current)return failure(404,"Copy not found in this workspace.");
    const stale=()=>failure(409,"A newer save exists. Save a separate copy or reopen the project.");
    if(input.revision!==current.revision)return stale();
    if(!exporting){
      const json=sourceDocument(input);
      const write=database.prepare("UPDATE skyriders_copies SET document=?,revision=revision+1,updated=? WHERE id=? AND revision=?")
        .run(json,Date.now(),id,current.revision);
      if(!write.changes)return stale();
      return send(response,200,view(id));
    }
    const version=input.version;
    const {bytes}=exportArena(current.arena,version,current);
    if(current.exported && (compare(version,current.exported)<0 ||
      (compare(version,current.exported)===0 && current.revision!==current.exportRevision)))
      return failure(409,"This version has already been exported. Increase the version for changed content.");
    const [major,minor,patch]=version.split(".").map(Number);
    const next=patch<999999?[major,minor,patch+1]:minor<999999?[major,minor+1,0]:[major+1,0,0];
    const suggested=next[0]<=999999?next.join("."):version;
    const written=database.prepare(`UPDATE skyriders_copies SET version=?,exported=?,export_revision=?
      WHERE id=? AND revision=? AND exported IS ?`).run(suggested,version,current.revision,id,current.revision,current.exported);
    if(!written.changes)return stale();
    response.writeHead(200,{"content-type":"application/zip","content-length":bytes.length,
      "content-disposition":'attachment; filename="'+id+'-'+version+'.zip"',
      "cache-control":"no-store","x-content-type-options":"nosniff","x-next-version":suggested});
    return response.end(bytes);
  }catch(e){
    const invalid=e instanceof TypeError||e instanceof SyntaxError||e instanceof RangeError||e.name==="ZodError";
    if(!invalid)console.error("Skyriders workspace error",e);
    return failure(invalid?400:500,invalid?e.message:"Studio could not access this copy or its artwork.");
  }
}
