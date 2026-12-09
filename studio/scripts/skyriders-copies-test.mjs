// Uses temporary, independent account stores. Never opens a saved workspace.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {register} from "node:module";
register("./public-runtime-loader.mjs",import.meta.url);
const {skyridersRequest}=await import("../../games/skyriders/workspace.mjs");
const {unzipSync}=await import("fflate");
const one=new DatabaseSync(":memory:"), two=new DatabaseSync(":memory:");
async function call(database,method="GET",data={},suffix=""){
  const path="/api/skyriders"+(suffix==="/export"?suffix:"");
  const request={url:"/api/skyriders"+suffix,method,headers:{"content-type":"application/json"}};
  let status,body;
  const response={writeHead(code){status=code;},end(bytes){body=bytes;}};
  const send=(_,code,result)=>{status=code;body=result;};
  await skyridersRequest({database,request,path,response,send,readJson:async()=>data});
  return {status,body};
}
try {
  const sample=(await call(one)).body;
  assert.equal(sample.id,null);
  assert.equal((await call(one,"PUT",sample)).status,400);
  const source={name:"Star relay",credit:"Test",arena:{...sample.arena,levelName:"Rooftop",forwardSpeed:175}};
  const png=name=>readFileSync(new URL("../../games/skyriders/assets/"+name+".png",import.meta.url)).toString("base64");
  const slot={author:"Test artist",png:png("stone-top")};
  for(const art of [{rune:slot},{garbage:slot},{stone:{...slot,author:""}},{stone:{...slot,png:"AAAA"}}]){
    assert.equal((await call(one,"POST",{...source,art})).status,400);
  }
  const created=await call(one,"POST",{...source,art:{stone:slot}});
  assert.equal(created.status,201);
  const copy=created.body;
  assert.notEqual(copy.name,(await call(two,"POST",source)).body.name);
  assert.equal((await call(two,"GET",{},"?id="+copy.id)).status,404);
  const r=await call(one,"POST",{...copy,version:"1.0.0"},"/export");
  assert.equal(r.status,200);
  const files=unzipSync(r.body);
  assert.equal(Buffer.from(files["media/stone.png"]).toString("base64"),slot.png);
  assert.equal(JSON.parse(Buffer.from(files["campaign.json"]).toString()).settings.arena.forwardSpeed,175);
  const saved=await call(one,"PUT",{...copy,arena:{...copy.arena,lives:6}});
  assert.equal(saved.status,200);
  assert.equal((await call(one,"PUT",copy)).status,409);
  assert.equal((await call(one,"POST",{...saved.body,version:"1.0.0"},"/export")).status,409);
  assert.equal((await call(one,"POST",{...saved.body,version:"1.0.1"},"/export")).status,200);
  assert.deepEqual((await call(one)).body.arena,sample.arena);
  console.log("Original protection, two accounts, PNG dimensions, credits, saved speed, concurrent edits and version checks passed.");
}finally{one.close();two.close();}
