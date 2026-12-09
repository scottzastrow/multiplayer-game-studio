import { studioFetch } from "./studio-fetch.js";
import { createLocalGame } from "@multiplayer-game/local-preview";
import { ART,W,H,BOX_W,BOX_H,originalArena,validateArena,arenaMap,ID } from "../../games/skyriders/src/arena.js";
import { simulation } from "../../games/skyriders/src/simulation.js";
import { painter } from "../../games/skyriders/src/draw.js";
import { flightModule } from "../../games/skyriders/src/module.js";
import { controls,loadArt } from "../../games/skyriders/src/skin.js";

const urls=import.meta.glob("../../games/skyriders/assets/*.png",{eager:true,query:"?url",import:"default"});
const $=id=>document.getElementById(id);
const canvas=document.querySelector("canvas"), ctx=canvas.getContext("2d");
const defaults=originalArena();
const scene=simulation(defaults,2,()=>0.4).game;
const rules=["forwardSpeed","lives","waveCap","gravity","flapPower","respawnTicks","shieldTicks"];
const undo=[], redo=[];
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
let project,arena,revision,saved,draw,selection=1,busy=false,drag,game,detach,paused,frame;
let originals,art={},savedArt=art,activeAsset=ART[0];
const images=new WeakMap();
const dirty=()=>arena && (art!==savedArt||JSON.stringify(arena)!==saved);
const assetName=id=>id.replace(/^(dragon|rider)-/,"").replace("-"," ").replace(/^./,c=>c.toUpperCase());
const assetURL=png=>"data:image/png;base64,"+png;
function showArt(){
  const current={...originals};
  for(const [id,value] of Object.entries(art))current[id]=images.get(value);
  draw=painter(ctx,current);
  for(const id of ART){
    const button=$("slot-"+id);
    button.setAttribute("aria-pressed",String(id===activeAsset));
    if(button.firstChild.src!==current[id].src)button.firstChild.src=current[id].src;
  }
  const img=current[activeAsset];
  $("asset-info").textContent=assetName(activeAsset)+" · "+img.naturalWidth+" × "+img.naturalHeight+" · "+
    (art[activeAsset]?.author??"Anh Nguyen");
  $("download").href=img.src;
  $("download").download=activeAsset+".png";
  $("reset-art").disabled=!art[activeAsset];
}
function setupGallery(){
  for(const id of ART){
    const b=document.createElement("button"), thumb=new Image();
    thumb.alt="";thumb.className=id.startsWith("dragon-")?"strip":"";
    b.id="slot-"+id;b.title=id+".png";b.append(thumb,assetName(id));
    b.onclick=()=>{activeAsset=id;showArt();};
    $("gallery").append(b);
  }
}
$("levelName").onchange=e=>change(()=>{arena.levelName=e.target.value.trim()||"Tower sky";});
$("forwardSpeed").oninput=e=>{$("speed-value").textContent=e.target.value+"%";};
$("reset-art").onclick=()=>change(()=>{art={...art};delete art[activeAsset];showArt();});
$("replace").onclick=()=>{
  const img=originals[activeAsset];
  $("art-form").reset();
  $("replace-title").textContent="Replace "+assetName(activeAsset);
  $("dimensions").textContent="Use a "+img.naturalWidth+" × "+img.naturalHeight+" PNG"+
    (activeAsset.startsWith("dragon-")?" with nine equal frames in one row.":".");
  $("art-author").value=art[activeAsset]?.author??project.credit??"";
  $("art-error").textContent="";
  $("art-dialog").showModal();
};
$("cancel-art").onclick=()=>$("art-dialog").close();
$("art-form").onsubmit=async e=>{
  e.preventDefault();
  const id=activeAsset, file=$("art-file").files[0], author=$("art-author").value.trim();
  const submit=e.submitter;
  submit.disabled=true;
  try{
    if(!author)throw new Error("Enter the artist credit.");
    if(!file||file.type!=="image/png"||file.size>4194304)throw new Error("Select a PNG up to 4 MB.");
    const png=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(",")[1]);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(file);
    });
    const img=new Image();img.src=assetURL(png);await img.decode();
    if(img.naturalWidth!==originals[id].naturalWidth||img.naturalHeight!==originals[id].naturalHeight)
      throw new Error($("dimensions").textContent);
    if(!$("art-dialog").open||id!==activeAsset)return;
    const value={png,author};
    images.set(value,img);
    change(()=>{art={...art,[id]:value};showArt();});
    $("art-dialog").close();
  }catch(e){$("art-error").textContent=e.message;}finally{submit.disabled=false;}
};
const err=e=>$("error").textContent=e?.message??"";
const name=i=>i===-1?"Aries start":i===-2?"Leo start":"Ledge "+i;
const current=()=>selection>0?arena.ledges[selection]:arena.starts[-selection-1];
const bounds=()=>selection>0?current():{x:current()[0],y:current()[1]-BOX_H,w:BOX_W,h:BOX_H};
function paint(){
  if(game||!arena)return;
  scene.players.forEach((p,i)=>Object.assign(p,{x:arena.starts[i][0],y:arena.starts[i][1]-BOX_H,shield:0}));
  draw(arena,scene,true);
  const {x,y,w,h}=bounds();
  ctx.save();ctx.strokeStyle="#ffd687";ctx.lineWidth=2;ctx.strokeRect(x-2,y-2,w+4,h+4);
  if(selection>0){
    ctx.fillStyle="#ffd687";
    for(const edge of [x,x+w])ctx.fillRect(edge-4,y+h/2-5,8,10);
  }
  ctx.restore();
}
function refresh(){
  const locked=!!game||busy;
  $("inspector").disabled=$("rules").disabled=$("count").disabled=$("version").disabled=locked;
  $("project").disabled=$("artwork").disabled=locked;
  $("levelName").value=arena.levelName??"Tower sky";
  $("speed-value").textContent=(arena.forwardSpeed??100)+"%";
  $("copy").disabled=locked;
  $("version").disabled=locked||!project.id;
  $("save").disabled=locked||!project.id||!dirty();
  $("publish").disabled=$("export").disabled=locked||dirty()||!project.id;
  $("undo").disabled=locked||!undo.length;$("redo").disabled=locked||!redo.length;
  $("add").disabled=locked||arena.ledges.length>=32;
  $("play").disabled=busy;
  $("play").textContent=game?"Stop":"Play";
  $("pause").hidden=!game;
  $("pause").textContent=paused?"Resume":"Pause";
  $("status").textContent=busy?"Working…":dirty()?"Unsaved":revision?"Saved":"Original arena";
  $("hint").textContent=game?"Hold to flap. P pauses, R restarts the preview.":"Drag a rider or ledge. Pull a gold handle to resize. Arrow keys move by 1 px.";
  if(selection>=arena.ledges.length)selection=1;
  const ids=[-1,-2,...arena.ledges.slice(1).map((_,i)=>i+1)];
  $("object").replaceChildren(...ids.map(i=>new Option(name(i),String(i),false,selection===i)));
  const platform=selection>0, item=current();
  $("platform").hidden=!platform;
  $("note").textContent=platform?"Coordinates use the upper left corner.":"X is the left edge of the rider. Y is the height of their feet from the top.";
  $("yLabel").querySelector("span").textContent=platform?"Y":"Feet Y";
  $("x").value=platform?item.x:item[0];$("y").value=platform?item.y:item[1];
  if(platform){
    $("w").value=item.w;$("h").value=item.h;
    $("portal").checked=item.rune!==null;$("candles").value=item.candles.length;
    $("remove").disabled=arena.ledges.length<=2;
  }
  for(const k of rules)$(k).value=(arena[k]??100)/(k.endsWith("Ticks")?60:1);
  try{validateArena(arena);err();}catch(e){err(e);$("copy").disabled=$("save").disabled=$("play").disabled=true;}
  paint();
}
const snapshot=()=>({data:structuredClone(arena),selection,art});
function change(fn,prior=snapshot()){
  fn();
  if(prior.art!==art||JSON.stringify(prior.data)!==JSON.stringify(arena)){
    undo.push(prior);if(undo.length>100)undo.shift();redo.length=0;
  }
  refresh();
}
function restore(from,to){
  if(!from.length||busy||game||drag)return;
  to.push(snapshot());const prev=from.pop();arena=prev.data;selection=prev.selection;art=prev.art;showArt();refresh();
}
$("undo").onclick=()=>restore(undo,redo);
$("redo").onclick=()=>restore(redo,undo);
$("restore").onclick=()=>change(()=>{arena=originalArena();selection=1;});
$("object").onchange=e=>{selection=Number(e.target.value);refresh();};
$("remove").onclick=()=>change(()=>{arena.ledges.splice(selection,1);selection=1;});
$("add").onclick=()=>{
  for(let y=80;y<=465;y+=24)for(let x=20;x<W-120;x+=40){
    const ledge={x,y,w:120,h:18,candles:[],rune:null};
    try{validateArena({...arena,ledges:[...arena.ledges,ledge]});}catch{continue;}
    change(()=>{selection=arena.ledges.push(ledge)-1;});return;
  }
  err(new Error("Check the arena and clear space for a 120 px ledge."));
};
function resize(item,width){
  const scale=width/item.w;
  if(item.rune!==null)item.rune=clamp(Math.round(item.rune*scale),20,width-20);
  item.candles=item.candles.map(c=>clamp(Math.round(c*scale),0,width-18));
  item.w=width;
}
function place(x,y){
  const item=current();
  if(selection>0){
    item.x=clamp(x,0,W-item.w);item.y=clamp(y,72,500-item.h);
  }else{item[0]=clamp(x,0,W-BOX_W);item[1]=clamp(y,72,500);}
}
for(const k of ["x","y","w","h","candles","portal",...rules]){
  $(k).onchange=e=>change(()=>{
    const input=e.target;
    if(k!=="portal"&&(input.value===""||!input.validity.valid))return;
    const n=input.valueAsNumber, item=current();
    if(rules.includes(k))arena[k]=k.endsWith("Ticks")?Math.round(n*60):n;
    else if(k==="w")resize(item,Math.min(n,W-item.x));
    else if(k==="h")item.h=Math.min(n,500-item.y);
    else if(k==="portal")item.rune=input.checked?Math.round(item.w/2):null;
    else if(k==="candles")item.candles=Array.from({length:n},(_,i)=>Math.round((item.w-18)*(i+1)/(n+1)));
    else if(k==="x")place(n,Number($("y").value));
    else place(Number($("x").value),n);
  });
}
function point(e){
  const r=canvas.getBoundingClientRect();
  return [Math.round((e.clientX-r.left)*W/r.width),Math.round((e.clientY-r.top)*H/r.height)];
}
canvas.onpointerdown=e=>{
  if(!arena||busy||game||drag||e.button!==0)return;
  const [x,y]=point(e), box=bounds();
  let edge;
  if(selection>0 && Math.abs(y-box.y-box.h/2)<=10){
    if(Math.abs(x-box.x)<=8)edge="left";
    else if(Math.abs(x-box.x-box.w)<=8)edge="right";
  }
  if(!edge){
    const hero=arena.starts.findIndex(([u,v])=>x>=u && x<=u+BOX_W && y>=v-BOX_H && y<=v);
    const ledge=arena.ledges.findIndex((l,i)=>i>0&&x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h);
    if(hero===-1&&ledge===-1)return;
    selection=hero>=0?-1-hero:ledge;
  }
  drag={x,y,edge,box:bounds(),prior:snapshot()};
  canvas.setPointerCapture(e.pointerId);refresh();
};
canvas.onpointermove=e=>{
  if(!drag)return;
  const [x,y]=point(e), {box,edge,prior}=drag, dx=x-drag.x,dy=y-drag.y;
  arena=structuredClone(prior.data);
  if(edge==="left"){
    const right=box.x+box.w;
    current().x=clamp(box.x+dx,0,right-40);resize(current(),right-current().x);
  }else if(edge==="right")resize(current(),clamp(box.w+dx,40,W-box.x));
  else place(box.x+dx,box.y+dy+(selection<0?BOX_H:0));
  $("x").value=bounds().x;$("y").value=selection<0?current()[1]:current().y;
  $("w").value=bounds().w;paint();
};
canvas.onpointerup=()=>{if(drag){const {prior}=drag;drag=null;change(()=>{},prior);}};
canvas.onpointercancel=canvas.onlostpointercapture=()=>{if(drag){arena=drag.prior.data;drag=null;refresh();}};
async function request(method="GET",data,exporting=false,id=null){
  const suffix=exporting?"/export":id?"?id="+encodeURIComponent(id):"";
  const res=await studioFetch(import.meta.env.BASE_URL+"api/skyriders"+suffix,{
    method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store"});
  if(!res.ok)throw new Error((await res.json()).error??"Studio request failed.");
  if(!exporting)return res.json();
  return {blob:await res.blob(),next:res.headers.get("x-next-version")};
}
async function load(record,reset=true){
  const loaded=reset?(record.art??{}):art;
  await Promise.all(Object.values(loaded).map(async item=>{
    if(images.has(item))return;
    const img=new Image();img.src=assetURL(item.png);await img.decode();images.set(item,img);
  }));
  savedArt=art=loaded;
  showArt();
  arena=validateArena(record.arena);revision=record.revision;saved=JSON.stringify(arena);project=record;
  if(reset){undo.length=redo.length=0;selection=1;}
  $("project").replaceChildren(new Option("Astraeum Skyriders · Sample",""),
    ...record.copies.map(c=>new Option(c.name,c.id)));
  $("project").value=record.id??"";
  $("notice").textContent="";
  $("identity").textContent=record.id
    ? "Private draft"+(record.exported?" · Last export "+record.exported:" · Ready for first export")
    : "Original sample · Edit freely, then save a copy to publish.";
  $("version").value=record.version??"1.0.0";
  $("version").placeholder="1.0.0";
  $("publish").hidden=import.meta.env.BASE_URL!=="/studio/";
  const url=new URL(location.href);
  if(record.id)url.searchParams.set("id",record.id);else url.searchParams.delete("id");
  history.replaceState(null,"",url);
}
async function run(work,{preview=false}={}){
  if(busy||drag)return;
  busy=true;refresh();
  // Selection, validation and local Play must preserve a failed save or export.
  let failure;
  try{await work();}catch(e){failure=e;}finally{
    busy=false;
    refresh();
    if(!preview)$("request-error").textContent=failure?.message??"";
    else if(failure)err(failure);
  }
}
$("project").onchange=e=>{
  const id=e.target.value;
  e.target.value=project.id??"";
  if(dirty()&&!confirm("Discard your unsaved edits and switch arenas?"))return;
  run(async()=>load(await request("GET",undefined,false,id)));
};
$("copy").onclick=()=>{
  $("copy-name").value=project.id?project.name.split(" · ").slice(0,-1).join(" · "):"My Skyriders arena";
  $("credit").value=project.credit??"";
  $("copy-dialog").showModal();$("copy-name").select();
};
$("cancel-copy").onclick=()=>$("copy-dialog").close();
$("copy-form").onsubmit=e=>{
  e.preventDefault();
  const name=$("copy-name").value.trim(),credit=$("credit").value.trim();
  if(!name){$("copy-name").focus();return;}
  $("copy-dialog").close();
  run(async()=>load(await request("POST",{arena,name,credit,art})));
};
$("save").onclick=()=>run(async()=>load(await request("PUT",{arena,revision,id:project.id,art}),false));
function release(publish){
  const version=$("version").value.trim();
  if(publish&&!confirm("Publish "+project.name+" version "+version+" to the Engine lobby under your signed-in account?"))return;
  run(async()=>{
    $("notice").textContent="";
    const {blob,next}=await request("POST",{revision,id:project.id,version},true);
    if(publish){
      const res=await fetch("/api/v1/games/upload",{method:"POST",headers:{"Content-Type":"application/zip"},body:blob});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error?.message??"Check your Engine session and try again.");
      if(data.theme?.id!==project.id||data.theme?.version!==version)throw new Error("Unexpected upload response. Check the lobby.");
      $("notice").textContent=(data.alreadyInstalled?"Already installed ":"Published ")+project.name+" "+version;
    }else{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);link.download=project.id+"-"+version+".zip";link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      $("notice").textContent="Downloaded version "+version+". Upload the ZIP through Engine.";
    }
    $("version").value=next||version;
    $("identity").textContent="Private draft · Last export "+version;
  });
}
$("export").onclick=()=>release(false);
$("publish").onclick=()=>release(true);
function stop(){
  cancelAnimationFrame(frame);detach?.();game?.dispose();game=detach=undefined;paused=false;
  delete canvas.dataset.playing;delete canvas.dataset.tick;
}
function play(){
  return run(async()=>{
    stop();
    const count=Number($("count").value);
    const roster=["Aries","Leo"].slice(0,count).map((username,joinedOrder)=>({accountId:username.toLowerCase(),username,joinedOrder}));
    game=await createLocalGame({moduleFactory:flightModule,settings:{arena,themeRevision:ID+"@1.0.0"},
      map:arenaMap(arena),roster,viewer:{accountId:"aries",role:"player"},seed:2412});
    detach=controls((i,a)=>game.sendInput(roster[i].accountId,a),count===2);
    canvas.dataset.playing="true";canvas.focus();
    let prev=performance.now(),elapsed=0;
    function render(now){
      if(!paused)elapsed+=Math.min(100,now-prev);
      prev=now;
      while(elapsed>=1000/30 && game.snapshot.phase!=="complete"){game.step();elapsed-=1000/30;}
      const scene=game.snapshot.skyriders.scene;
      canvas.dataset.tick=String(scene.tick);
      draw(arena,{...scene,paused});
      if(scene.mode!=="over")frame=requestAnimationFrame(render);
      else{$("pause").hidden=true;$("hint").textContent="Game over. Press R to restart or Stop to edit.";}
    }
    frame=requestAnimationFrame(render);
  },{preview:true});
}
$("play").onclick=()=>{if(game){stop();refresh();}else play();};
$("pause").onclick=()=>{paused=!paused;$("pause").textContent=paused?"Resume":"Pause";canvas.focus();};
window.addEventListener("keydown",e=>{
  if(!arena||busy||drag||e.target.matches("input,select"))return;
  if(game){
    if(!e.repeat&&e.code==="KeyP"&&!e.ctrlKey&&!e.metaKey)$("pause").click();
    if(!e.repeat&&e.code==="KeyR"&&!e.ctrlKey&&!e.metaKey)play();
    return;
  }
  if((e.ctrlKey||e.metaKey)&&["KeyZ","KeyY"].includes(e.code)){
    e.preventDefault();$(e.shiftKey||e.code==="KeyY"?"redo":"undo").click();return;
  }
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.code];
  if(d&&e.target===canvas){
    e.preventDefault();change(()=>place(Number($("x").value)+d[0],Number($("y").value)+d[1]));
  }
});
window.addEventListener("beforeunload",e=>{if(dirty()){e.preventDefault();e.returnValue="";}});
async function init(){
  const id=new URL(location.href).searchParams.get("id");
  const [record,images]=await Promise.all([request("GET",undefined,false,id).catch(async e=>{
    if(!id)throw e;
    const sample=await request();sample.warning=e.message;return sample;
  }),loadArt({image:async id=>{
    const im=new Image();im.src=urls["../../games/skyriders/assets/"+id+".png"];await im.decode();return im;
  }})]);
  $("gem").src=images.amethyst.src;
  originals=images;setupGallery();
  await load(record);
  refresh();
  if(record.warning)$("request-error").textContent=record.warning;
}
init().catch(e=>{$("status").textContent="Could not open arena";$("request-error").textContent=e.message;});
