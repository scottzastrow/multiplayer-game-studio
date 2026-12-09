import {ID,ART,W,H} from "./arena.js";
import {painter} from "./draw.js";

export async function loadArt(assets) {
  return Object.fromEntries(await Promise.all(ART.map(async id=>[id,await assets.image(id)])));
}

export function controls(send,localPair=false,target=window) {
  const sets=localPair ? [[["KeyA"],["KeyD"],["KeyW","Space"]],[["ArrowLeft"],["ArrowRight"],["ArrowUp"]]]
    : [[["KeyA","ArrowLeft"],["KeyD","ArrowRight"],["KeyW","Space","ArrowUp"]]];
  const keys=new Set();
  function dispatch(i){
    const [l,r,f]=sets[i].map(group=>group.some(key=>keys.has(key)));
    send(i,{type:"flight",dir:Number(r)-Number(l),flap:f});
  }
  function change(event) {
    const i=sets.findIndex(set=>set.some(group=>group.includes(event.code)));
    if(i<0)return;
    if(event.type==="keydown"){
      if(event.metaKey||event.ctrlKey||event.altKey)return;
      event.preventDefault();
      if(event.repeat)return;
      keys.add(event.code);
    }else if(!keys.delete(event.code)){
      return;
    }
    dispatch(i);
  }
  function clear(){keys.clear();sets.forEach((_,i)=>dispatch(i));}
  target.addEventListener("keydown",change);
  target.addEventListener("keyup",change);
  target.addEventListener("blur",clear);
  return ()=>{target.removeEventListener("keydown",change);target.removeEventListener("keyup",change);target.removeEventListener("blur",clear);};
}

export const flightSkin = {
  metadata:{id:ID+"-skin",version:"1.0.0",acceptedModuleId:ID,acceptedStateSchemaVersions:[1]},
  mount(host,assets) {
    const root=host.slots.get("world"),info=host.slots.get("controls");
    const canvas=document.createElement("canvas");
    canvas.width=W;canvas.height=H;
    canvas.style.cssText="display:block;width:100%;height:100%;object-fit:contain;background:#0b0a1d";
    canvas.setAttribute("aria-label","Astraeum Skyriders arena");
    root.replaceChildren(canvas);
    let disposed=false,draw,latest,last,remove,previous,arrived;
    info.textContent="Loading Skyriders…";
    loadArt(assets).then(images=>{
      if(disposed)return;
      draw=painter(canvas.getContext("2d"),images);
      if(latest)render(performance.now());
    }).catch(()=>{if(!disposed)info.textContent="Skyriders artwork could not be loaded. Check the installed media.";});
    function render(time) {
      if(!latest||!draw||disposed)return;
      const {arena,scene}=latest.skyriders;
      const mix=Math.max(0,Math.min(1,(time-arrived)/67));
      if(last===scene.tick && mix===1)return;
      if(mix===1)last=scene.tick;
      const players=scene.players.map((p,i)=>{
        const old=previous?.players[i];
        if(!old||p.dead||old.dead||Math.abs(p.y-old.y)>80)return p;
        let dx=p.x-old.x;
        if(Math.abs(dx)>W/2)dx-=Math.sign(dx)*W;
        return {...p,x:old.x+dx*mix,y:old.y+(p.y-old.y)*mix};
      });
      draw(arena,{...scene,players});
      canvas.dataset.tick=String(scene.tick);
      canvas.dataset.wave=String(scene.wave);
    }
    return {
      handleSnapshot(snapshot) {
        previous=latest?.skyriders.scene;
        arrived=performance.now();
        latest=snapshot;
        if(snapshot.viewerRole==="player"&&!remove)remove=controls((_,a)=>host.dispatchInput(a));
        const index=snapshot.players.findIndex(p=>p.accountId===snapshot.viewerAccountId);
        const who=snapshot.viewerRole==="spectator"?"Watching":"You are";
        const name=snapshot.skyriders.scene.players[index]?.cfg.name??"a rider";
        info.textContent=who+" "+name+(snapshot.viewerRole==="player"?"   ·   A / D or Left / Right to move   ·   W, Up or Space to flap":"");
      },
      handleEvents(){},handleViewport(){},render,
      dispose(){disposed=true;remove?.();canvas.remove();info.textContent="";}
    };
  }
};
