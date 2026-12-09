// Astraeum Skyriders. Original game and art by Anh Nguyen, SEIS 606.
// The arena is 960 × 540. The SDK navigation envelope rounds up to 544.
// Exact ledge rectangles and rider feet are the game's own collision geometry.
export const W = 960, H = 540, BOX_W = 40, BOX_H = 46;
export const ID = "astraeum-skyriders";
export const ART = ["dragon-ember", "dragon-gold", "dragon-shade", "dragon-frost", "dragon-void",
  "rider-aries", "rider-leo", "rider-scorpio", "rider-capricorn", "rider-aquarius",
  "stone", "stone-top", "amethyst", "sapphire", "candle", "rune"];
export const PLAYERS = [
  { name: "Aries", dragon: "dragon-ember", rider: "rider-aries", color: "#ff8a5c" },
  { name: "Leo", dragon: "dragon-gold", rider: "rider-leo", color: "#ffd54a" }
];
export const TIERS = [
  { dragon: "dragon-shade", rider: "rider-scorpio", speed: 2.2, flapEvery: 24, aim: 0.5 },
  { dragon: "dragon-frost", rider: "rider-aquarius", speed: 2.8, flapEvery: 17, aim: 0.75 },
  { dragon: "dragon-void", rider: "rider-capricorn", speed: 3.3, flapEvery: 12, aim: 0.95 }
];
export function originalArena() {
  return {
    lives: 3, respawnTicks: 180, shieldTicks: 150, gravity: 0.2, flapPower: 3.9, waveCap: 9,
    starts: [[190,460], [730,474]],
    ledges: [
      [0,500,960,40,null,[]], [70,395,190,18,95,[15,170]],
      [610,410,250,18,null,[15,230]], [335,300,190,18,95,[15,170]],
      [0,205,150,18,null,[20]], [880,205,80,18,null,[]],
      [690,180,170,18,85,[10]], [285,110,140,18,70,[15]]
    ].map(([x,y,w,h,rune,candles]) => ({x,y,w,h,rune,candles}))
  };
}
export function scenery(arena) {
  return {
    LEDGES: arena.ledges,
    RUNES: arena.ledges.filter(l=>l.rune!==null).map(l=>({x:l.x+l.rune,y:l.y})),
    CANDLES: arena.ledges.flatMap(l=>l.candles.map(c=>[l.x+c,l.y]))
  };
}
function check(value, message) {
  if (!value) throw new TypeError(message);
}
function keys(obj, fields) {
  return obj && typeof obj==="object" && !Array.isArray(obj) &&
    Object.keys(obj).length===fields.length && fields.every(k=>Object.hasOwn(obj,k));
}
const integer = (x,lo,hi) => Number.isSafeInteger(x) && x>=lo && x<=hi;
export function validateArena(a) {
  const optional=["forwardSpeed","levelName"].filter(key=>a && Object.hasOwn(a,key));
  check(keys(a,[...Object.keys(originalArena()),...optional]), "Invalid Skyriders arena fields.");
  if (optional.includes("forwardSpeed")) check(integer(a.forwardSpeed,25,200), "Set Forward Speed between 25% and 200%.");
  if (optional.includes("levelName")) check(typeof a.levelName==="string" && a.levelName.trim() && a.levelName.length<=48 &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(a.levelName), "Enter a level name of up to 48 characters.");
  check(integer(a.lives,1,9), "Choose between 1 and 9 lives.");
  check(integer(a.waveCap,1,9), "Choose a wave limit from 1 to 9 enemies.");
  check(integer(a.respawnTicks,1,600) && integer(a.shieldTicks,0,600), "Invalid respawn or shield time.");
  check(Number.isFinite(a.gravity) && a.gravity>=0.05 && a.gravity<=0.6 &&
    Number.isFinite(a.flapPower) && a.flapPower>=1 && a.flapPower<=8, "Invalid flight settings.");
  check(Array.isArray(a.ledges) && a.ledges.length>=2 && a.ledges.length<=32, "Use 1–31 platforms above the floor.");
  for(const [i,l] of a.ledges.entries()){
    check(keys(l,["x","y","w","h","rune","candles"]) && integer(l.w,40,W) &&
      integer(l.h,8,64) && integer(l.x,0,W-l.w) && integer(l.y,72,H-l.h), "Keep ledge "+i+" inside the arena.");
    check(i ? l.y+l.h<=500 : l.x===0 && l.y===500 && l.w===960 && l.h===40, "Keep the floor fixed and other ledges above it.");
    check(l.rune===null || integer(l.rune,20,l.w-20), "Move the rune onto its ledge.");
    check(Array.isArray(l.candles) && l.candles.length<=4 && l.candles.every(x=>integer(x,0,l.w-18)), "Move candles onto their ledge.");
    for(const prev of a.ledges.slice(0,i)) check(l.x+l.w<=prev.x || prev.x+prev.w<=l.x ||
      l.y+l.h<=prev.y || prev.y+prev.h<=l.y,"Ledges overlap. Move one clear before saving.");
  }
  const {RUNES}=scenery(a);
  check(RUNES.length, "At least one portal is required.");
  const clear=(x,y)=>!a.ledges.some(l=>x+BOX_W>l.x && x<l.x+l.w && y>l.y && y-BOX_H<l.y+l.h);
  check(RUNES.every(r=>clear(r.x-BOX_W/2,r.y)),"There must be room above every rune for a rider.");
  check(Array.isArray(a.starts) && a.starts.length===2 && a.starts.every(p=>Array.isArray(p) && p.length===2 &&
    integer(p[0],0,W-BOX_W) && integer(p[1],72,500) && clear(...p)), "Both riders need an unobstructed start.");
  const [[x,y],[u,v]]=a.starts, dx=Math.abs(x-u);
  check(Math.min(dx,W-dx)>=BOX_W || Math.abs(y-v)>=BOX_H,"Separate the two player starts.");
  return a;
}
export function arenaMap(a) {
  validateArena(a);
  const grid=n=>Math.floor(n/32)*32+16;
  return {formatVersion:1,id:"skyriders",name:a.levelName??"Tower sky",bounds:{width:960,height:544},cellSize:32,
    objects:a.ledges.map(({x,y,w,h,rune,candles},i)=>({id:"ledge-"+i,typeId:"skyriders-ledge",position:{x,y},properties:{w,h,rune,candles}})),
    collisions:[],spawns:a.starts.map(([x,y],i)=>({id:"rider-"+(i+1),kind:"player",
      position:{x:grid(x+BOX_W/2),y:grid(y-BOX_H/2)},radius:8}))};
}
export function campaignFor(arena) {
  const {formatVersion,id,name,cellSize,...map}=arenaMap(arena);
  return {schemaVersion:1,startingLevelId:id,startingSectionId:"tower",settings:{arena},
    levels:[{id,name,map:{formatVersion,id,name,cellSize,sections:[{id:"tower",origin:{x:0,y:0},map:{cellSize,...map}}]},
      boundary:{x:0,y:0,...map.bounds},camera:{x:480,y:270,zoom:1},exits:[]}]};
}
export function validSettings(value) {
  try { return !!(keys(value,["arena"]) && validateArena(value.arena)); } catch { return false; }
}
function same(a,b) {
  if (a===b) return true;
  return !!(a && b && typeof a==="object" && typeof b==="object" && Array.isArray(a)===Array.isArray(b) &&
    Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
}
export function validatePackage(campaign,assets,provenance) {
  check(same(campaignFor(campaign.settings.arena),campaign),"Skyriders geometry and settings disagree.");
  check(keys(assets.required,ART) && !Object.keys(assets.optional).length &&
    ART.every(id=>assets.required[id].path==="media/"+id+".png" && provenance?.[id]?.author?.trim()),
    "Skyriders requires all 16 credited PNGs.");
}
