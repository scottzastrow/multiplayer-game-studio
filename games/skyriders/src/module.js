// The same module runs in the Studio preview and on the authoritative server.
import {ID,validateArena,W,H,BOX_W,BOX_H} from "./arena.js";
import {simulation} from "./simulation.js";

export function validInput(action) {
  return !!action && typeof action==="object" && !Array.isArray(action) &&
    Object.keys(action).length===3 && action.type==="flight" &&
    [-1,0,1].includes(action.dir) && typeof action.flap==="boolean";
}
export const flightModule = {
  metadata:{id:ID,version:"1.0.0",stateSchemaVersion:1},
  validateSettings(settings) {
    return !!settings && typeof settings.themeRevision==="string";
  },
  create(context,settings,roster) {
    if(roster.length<1 || roster.length>2 || new Set(roster.map(r=>r.accountId)).size!==roster.length)
      throw new RangeError("Skyriders needs one or two distinct players.");
    const arena=validateArena(context.campaign ? context.campaign.settings.arena : settings.arena);
    const sim=simulation(arena,roster.length,()=>context.random.next());
    const g=sim.game;
    const index=new Map(roster.map((r,i)=>[r.accountId,i]));
    const presence=roster.map(()=>"connected");
    let tick=0, acceptedInputs=0, finished=false,disposed=false;
    function base() {
      return {
        tick,level:1,phase:finished?"complete":"active",acceptedInputs,entities:[],map:{width:W,height:H},
        startingNpcCount:Math.min(2+g.wave,arena.waveCap),livingNpcCount:g.enemies.length,levelStandings:[],
        playerMaxHealth:arena.lives,
        players:g.players.map((p,i)=>({
          accountId:roster[i].accountId,username:roster[i].username,points:p.score,
          position:{x:p.x+BOX_W/2,y:p.y+BOX_H/2},health:p.lives,
          alive:!p.dead&&!p.out,expired:presence[i]==="expired",
          ...(p.dead||p.out?{respawnAtTick:tick+Math.ceil(Math.max(0,p.respawn)/2),respawnBlocked:p.out||p.lives===0}:{})
        }))
      };
    }
    return {
      stateSchemaVersion:1,
      get state(){return base();},
      initialize(){},
      validateInput:validInput,
      setPlayerPresence(accountId,status) {
        const i=index.get(accountId);
        if(i===undefined||disposed||presence[i]==="expired")return;
        presence[i]=status;
        if(status!=="connected")Object.assign(sim.inputs[i],{dir:0,flap:false,tap:false});
        if(status==="expired")Object.assign(g.players[i],{out:true,dead:true,lives:0,respawn:0});
      },
      applyInput(accountId,action) {
        const i=index.get(accountId);
        if(disposed||finished||i===undefined||presence[i]!=="connected"||!validInput(action))return;
        const input=sim.inputs[i];
        // A quick press and release can arrive in the same 30 Hz step.
        input.tap ||= action.flap && !input.flap;
        input.flap=action.flap; input.dir=action.dir; acceptedInputs++;
      },
      step(dt,next) {
        if(disposed||finished)return;
        tick=next;
        if(!presence.includes("connected") && !presence.every(s=>s==="expired"))return;
        sim.step(); sim.step();
        if(g.mode==="over"){
          finished=true;
          context.requestCompletion({kind:"match",reason:"out-of-lives"});
        }
      },
      snapshot(viewer) {
        // Transmit only visible state. Keep future wave order and AI decisions server-side.
        const {tick,mode,wave,banner,players,crystals,popups}=g;
        const enemies=g.enemies.map(({x,y,facing,vx,onGround,anim,tier,rise})=>({x,y,facing,vx,onGround,anim,tier,rise}));
        const particles=g.particles.slice(-40).map(({x,y,life,color})=>({x:Math.round(x),y:Math.round(y),life:Math.round(life),color}));
        return {...base(),viewerAccountId:viewer.accountId,viewerRole:viewer.role,radar:{categories:[],markers:[]},
          skyriders:structuredClone({arena,scene:{tick,mode,wave,banner,players,crystals,popups,
            particles,enemies,queue:{length:g.queue.length}}})};
      },
      results() {
        return {acceptedInputs,finalLevel:1,status:finished?"finished":"running",
          standings:g.players.map((p,i)=>({accountId:roster[i].accountId,points:p.score,kills:p.kills,deaths:p.deaths}))};
      },
      dispose(){disposed=true;index.clear();}
    };
  }
};
