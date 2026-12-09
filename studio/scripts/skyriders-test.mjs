import {register} from "node:module";
import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {originalArena,validateArena,arenaMap,ID,BOX_H,BOX_W} from "../../games/skyriders/src/arena.js";
import {flightModule,validInput} from "../../games/skyriders/src/module.js";
import {simulation} from "../../games/skyriders/src/simulation.js";
import {controls} from "../../games/skyriders/src/skin.js";

// Releasing a held key during a shortcut must also release it in the simulation.
for(const modifier of ["ctrlKey","altKey","metaKey"]){
  const target=new EventTarget(), inputs=[];
  const detach=controls((player,action)=>inputs.push([player,action.dir,action.flap]),true,target);
  const key=(type,code,modified=false)=>target.dispatchEvent(
    Object.assign(new Event(type,{cancelable:true}),{code,[modifier]:modified}));
  assert(key("keydown","KeyD",true));
  key("keyup","KeyD",true);
  assert.equal(inputs.length,0);
  key("keydown","KeyD");
  key("keydown","ArrowUp");
  key("keyup","KeyD",true);
  key("keyup","ArrowUp",true);
  assert.deepEqual(inputs,[[0,1,false],[1,0,true],[0,0,false],[1,0,false]]);
  detach();
  key("keydown","KeyD");
  assert.equal(inputs.length,4);
}
register("./public-runtime-loader.mjs",import.meta.url);
const {createLocalGame}=await import("@multiplayer-game/local-preview");
const {exportArena}=await import("../../games/skyriders/package.mjs");
const a=originalArena();
assert.equal(arenaMap({...a,levelName:"Rooftop"}).name,"Rooftop");
for (const forwardSpeed of [24,201,NaN,32.4,"50",null]) assert.throws(()=>validateArena({...a,forwardSpeed}));
for (const dir of [-1,1]) for (const forwardSpeed of [25,100,175,200]) {
  const run = speed => {
    const sim=simulation({...a,forwardSpeed:speed},1,()=>0.4);
    Object.assign(sim.inputs[0],{dir,flap:true});
    sim.step();
    return sim.game.players[0];
  };
  const standard=run(100), tuned=run(forwardSpeed);
  assert.ok(Math.abs(tuned.vx-standard.vx*forwardSpeed/100)<1e-6);
  assert.equal(tuned.vy,standard.vy);
}
assert.throws(()=>validateArena({...a,starts:[[80,400],[730,460]]}));
assert.throws(()=>validateArena({...a,ledges:a.ledges.map(l=>({...l,rune:null}))}));
assert.throws(()=>exportArena(a,"../bad"));
const {manifest,bytes}=exportArena(a,"1.0.0");
assert.equal(manifest.gamePackage.adapter.id,ID);
assert.equal(Object.keys(manifest.assets.required).length,16);
assert.deepEqual(bytes,exportArena(a,"1.0.0").bytes);
// A painted ledge stays one rectangle all the way through the ZIP and Play.
const painted=originalArena();
const ledge={x:210,y:226,w:414,h:26,candles:[],rune:null};
painted.ledges.push(ledge);
const {unzipSync}=await import("fflate");
const archive=unzipSync(exportArena(painted,"1.0.1").bytes);
const campaign=JSON.parse(Buffer.from(archive["campaign.json"]));
const exported=campaign.levels[0].map.sections[0].map.objects;
assert.equal(exported.length,painted.ledges.length);
assert.deepEqual(exported.at(-1).position,{x:ledge.x,y:ledge.y});
assert.deepEqual(exported.at(-1).properties,{w:414,h:26,candles:[],rune:null});
for(const [x,lands] of [[210-BOX_W,false],[211-BOX_W,true],[623,true],[624,false]]){
  const match=simulation(campaign.settings.arena,1,()=>0.4);
  const rider=match.game.players[0];
  Object.assign(rider,{x,y:ledge.y-BOX_H-1,vy:2});
  match.step();
  assert.equal(rider.onGround,lands,"painted ledge contact at x="+x);
  if(lands)assert.equal(rider.y+BOX_H,ledge.y);
}
if(process.argv[2])writeFileSync(process.argv[2],bytes);
const roster=["aries","leo"].map((accountId,joinedOrder)=>({accountId,username:accountId,joinedOrder}));
const fly={type:"flight",dir:1,flap:true};
assert(!validInput({...fly,accountId:"leo"}));
for (const count of [1,2]){
  const opts={moduleFactory:flightModule,map:arenaMap(a),settings:{themeRevision:ID+"@1.0.0",arena:a},
    seed:2412,roster:roster.slice(0,count),viewer:{accountId:"aries",role:"player"}};
  const g=await createLocalGame(opts), other=await createLocalGame(opts);
  for(const game of [g,other]){
    assert.equal(game.sendInput("unknown",fly),false);
    assert.equal(game.sendInput("aries",fly),true);
    game.sendInput("aries",{...fly,flap:false});
    assert.equal(game.sendInput("leo",{...fly,dir:-1}),count===2);
    const {snapshot:s}=game.step();
    assert(s.players[0].position.x>210 && s.skyriders.scene.players[0].flapTimer>0);
    if(count===2)assert(s.players[1].position.x<750);
    for(let i=0;i<100;i++)game.step();
    assert(game.snapshot.skyriders.scene.enemies.length>0);
  }
  assert.deepEqual(g.snapshot,other.snapshot);
  g.dispose();other.dispose();
}
const sim=simulation(a,2,()=>0.4);
const [p1,p2]=sim.game.players;
Object.assign(p1,{shield:0,x:360,y:130});
sim.game.enemies.push({...p1,y:145,rise:0,tier:0,wanderTimer:50,wander:1,speedUp:1});
sim.step();
assert.equal(p1.score,500);assert.equal(sim.game.crystals.length,1);
Object.assign(sim.game.crystals[0],{wait:0,x:p1.x+10,y:p1.y+10});
sim.step(); assert.equal(p1.score,1000);
Object.assign(p2,{...p1,index:1,score:0});
sim.step();assert.equal(p1.lives,3);assert.equal(p2.lives,3);
// Isolate a loss in mid-air. The other player keeps flying during the countdown.
const match=simulation({...a,respawnTicks:6,shieldTicks:30},2,()=>.5);
const lead=match.game.players[0];
Object.assign(lead,{x:511,y:146,shield:0});
match.game.enemies.push({...lead,y:128,rise:0,tier:0,wanderTimer:50,wander:1,speedUp:1});
match.step();
assert(lead.dead && lead.lives===2 && lead.deaths===1);
match.inputs[1].dir=-1;
for(let i=0;i<6;i++)match.step();
assert(lead.shield===30 && !lead.dead && lead.lives===2);
assert(match.game.players[1].x<a.starts[1][0]);
Object.assign(lead,{x:959,y:36,vx:3,vy:0});
match.step(); assert(lead.x>=0 && lead.x<3);
Object.assign(lead,{x:-39,y:36,vx:-3,vy:0});
match.step(); assert(lead.x>915 && lead.x<921);
const last=simulation({...a,lives:1,respawnTicks:2,shieldTicks:0},1,()=>.5);
Object.assign(last.game.players[0],{x:511,y:146});
last.game.enemies.push({...last.game.players[0],y:128,rise:0,tier:0,wanderTimer:50,wander:1,speedUp:1});
for(let i=0;i<4;i++)last.step();
assert.equal(last.game.mode,"over");assert.equal(last.game.players[0].deaths,1);
const next=simulation({...a,waveCap:2},1,()=>.5);
next.game.queue.length=0;
next.step();
assert.equal(next.game.wave,2);assert.equal(next.game.players[0].score,1000);
assert.equal(next.game.queue.length,2);
let ended=0;
const instance=flightModule.create({random:{next:()=>.4},requestCompletion:r=>{assert.equal(r.kind,"match");ended++;}},
  {arena:a},roster);
instance.setPlayerPresence("aries","expired");
instance.setPlayerPresence("leo","expired");
instance.step(1/30,1);instance.step(1/30,2);
assert.equal(ended,1);assert.equal(instance.results().status,"finished");
console.log("Skyriders validated. Solo, pair, replay, clash, crystals, co-op, respawn, wrap, waves, completion, ZIP and 16 assets passed.");
