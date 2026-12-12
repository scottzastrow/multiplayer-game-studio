import { features } from "./assistance-knowledge.mjs";

// Only check focused setup requests. A comparison, a different editor, a
// request to remove an effect or a multi-feature diagnosis needs a free reply.
const checks = {
  defaultArt: {
    required: [/use current pose/i, /built-in effect/i, /preview/i],
    conflicts: /(?:must|need to|have to) (?:import|upload|draw|create) /i,
    answer: "You can preview an attack without making any artwork. In Generic Grid, open Player Settings, select Player 1, expand Attack and check Enable Attack. Leave Use current pose and Built-in effect selected. Click Preview. In Play, press F to try it."
  },
  revision: {
    required: [/revise draft/i, /test draft/i, /apply to game/i, /save level/i],
    conflicts: /(?:choose|click|select) new\b|(?:create|generate) a new (?:file|adjunct)|automatically (?:saves|applies)/i,
    answer: "In hosted Studio, open AI Creator in your single-section Generic Grid game. Keep the current draft open or select its file under Game adjunct. Describe the change and click Revise draft. Review the changes and click Test draft. Use Restore draft to step back, or choose Apply to game and Save Level to keep the revision."
  },
  hitPoints: {
    required: [/ai creator/i, /attack\.hit/i, /test draft/i, /apply to game/i, /save level/i],
    conflicts: /heat field|player\.defeated instead|automatically (?:saves|applies)/i,
    answer: "In a single-section Generic Grid game, enable Attack in Player Settings and check Hit players. In hosted AI Creator, choose New and ask “Award the attacker points on each attack.hit. Make the points per hit editable.” Choose Generate draft, then Test draft. Review the sample scores, choose Apply to game, set the points in Inspector and Save Level. Test real hits with two players in Engine."
  },
  ice: {
    required: [/\buniform\b/i, /attach heat field/i, /solid|collid|collision/i, /damage per second|dps/i],
    conflicts: /(?:use|add|place|need|require|create|put|import) (?:a |an )?(?:separate|hidden|second|another|extra|background) (?:image|heat|source|png|artwork)|(?:cannot|can't|can't use|cannot use|avoid|disable|not use) (?:the )?uniform|turn (?:off|down) (?:the )?(?:solid|collis)|(?:choose|select|use|switch to) color based/i,
    answer: `In Generic Grid, use Uniform heat on the platform itself. Color Based ignores blue pixels.

1. Select the imported PNG and keep its Solid collider enabled.
2. In Inspector, check Attach Heat Field and choose Heat mode > Uniform.
3. Set Peak damage per second above zero. Try 20 for a test.
4. Use Edit Heat Area to align the orange handles with the top of the collider. Leave Receive heat from background off to avoid tinting the ice.

In Play, check the player's HP while standing on it. Damage continues during contact, including contact with the sides of the field. This isn't a one-time landing trigger. Heat is local to Studio Play.`
  },
  terrain: {
    required: [/layers/i, /terrain/i, /unlock|padlock|lock icon/i],
    conflicts: /permanently locked|clear level contents|delete (?:the )?asset/i,
    answer: `In Astraeum Tower or Generic Grid, open Layers and find Terrain. Show it with the eye and click its padlock to unlock it. Choose Select, click the floor tile on the map or in Hierarchy and press Delete. Ctrl+Z undoes it. The Skyriders floor is fixed.`
  },
  solid: {
    required: [/solid|collider|collision/i, /attach heat field/i, /uniform/i],
    conflicts: /(?:can't|cannot|never) (?:be |have |use )?both|need (?:a )?separate (?:object|image|heat source)/i,
    answer: `Yes. In Generic Grid, select a placed PNG. Keep Solid enabled and check Attach Heat Field. Choose Uniform for damage regardless of color or Color Based to sample warm pixels. Set Peak damage per second. Edit Heat Area changes the damage region independently of the red collider. Heat works in Studio Play only.`
  },
  tile: {
    required: [/tile paint/i, /beginning/i, /middle/i, /end\b/i, /png/i],
    conflicts: /unlimited length|no length limit/i,
    answer: `In Generic Grid or Astraeum Tower, import three static PNGs as Prop artwork. Choose Tool > Tile Paint. Set Beginning, Middle and End, then drag horizontally. The middle repeats to fill the length. Each stroke fits inside one section or panorama and spans up to 2048 px. Press Esc and use the gold handles to resize it.`
  },
  flying: {
    required: [/generic grid/i, /side[ -]view|jump\s*\/\s*flap/i, /local|preview|studio play/i, /unsupported|reject|cannot|can't|not (?:yet )?support|won't|block|doesn't support|not (?:currently )?export/i],
    conflicts: /rejects? side-view|side-view (?:is )?(?:unsupported|local only)|convert (?:it|this|your game) to skyriders|publish (?:it|this) (?:via|through) skyriders/i,
    answer: `Generic Grid supports Side-view Jump / Flap in Studio Play and export to the matching Engine branch. Engine ZIP export still rejects scrolling backgrounds, heat, placed GIF objects and legacy custom lives without character profiles. Check for one level, one section, two open player starts and compatible animation sheets.`
  }
};

export function answerCheck(question, editor, context) {
  const q = question.toLowerCase().replaceAll("’", "'");
  if (!/\b(how|why|can|want|make|need|does|could|should|is|do|what)\b/.test(q) ||
      /\b(compare|versus|vs|difference|explain|translate|code|script|instead of|skyriders|api key)\b/.test(q) ||
      editor === "skyriders" || q.length > 350 || (q.match(/\?/g) ?? []).length > 1) return;
  const attack = features.attack.match.test(q);
  const creator = features.creator.match.test(q);
  if (attack || creator) {
    if (editor === "astraeum-floor-v2" || /\b(export\w*|publish\w*|engine|zip|local\w*|broken|error|fail\w*|why|prevent|stop|disable|remove)\b/.test(q)) return;
    if (attack && !creator && /\b(?:try|test|preview|use)\b/.test(q) &&
        /\bwithout (?:\w+ ){0,3}(?:artwork|art|pngs?|gifs?|sprites?|assets?)\b/.test(q)) return checks.defaultArt;
    if (context.activeSections > 1) return;
    if (creator && !attack && /^(?:how (?:do|can) i|can i) (?:revise|edit|update|change) (?:an? |my |the )?(?:existing |applied )?(?:ai creator )?(?:adjunct|draft|game rule)\??$/.test(q)) return checks.revision;
    if (attack && /\b(?:award|give|earn|add|score)\b.{0,30}\bpoints?\b/.test(q) &&
        /\b(?:per hit|on (?:each |every |an? )?(?:attack[. ])?hit|when (?:an? |my )?attack hits)\b/.test(q) &&
        !/\b(?:only|once|instead|bonus|combo|extra|zone|defeat\w*|miss\w*|without)\b/.test(q)) return checks.hitPoints;
    return;
  }
  if (/\b(export\w*|publish\w*|engine|online|multiplayer|zip)\b/.test(q)) {
    if (editor !== "astraeum-floor-v2" && /\b(fly\w*|flight|side[ -](view|scroll\w*)|flap\w*)\b/.test(q) &&
        /\b(why|can|could|won't|fail\w*)\b/.test(q)) return checks.flying;
    return;
  }
  const damage = /\b(heat|hurt\w*|damag\w*|danger\w*|harm\w*|burn\w*|hazard\w*|dps)\b/.test(q);
  if (damage && editor !== "astraeum-floor-v2" &&
      !["gif", "heat-field", "built-in"].includes(context.artwork) &&
      !/\b(?:remove|stop|avoid|disable|prevent|safe|harmless|immune|negate|reduce|only|once|one[ -]time|gif|background|invisible|no damage|without (?:damage|heat|hurting|damaging)|don't want|not (?:solid|damage|hurt|deal)|doesn't (?:deal|hurt)|non-solid|turn off)\b/.test(q)) {
    if (/\b(ice|icy|blue|gray|grey|green|cool|unchanged|without (?:changing|recoloring))\b/.test(q) &&
        /\b(platform\w*|ledge\w*|ice|floor|solid|block\w*|rock\w*)\b/.test(q)) return checks.ice;
    if (/\b(can|could)\b/.test(q) && /\b(solid|collision|collider)\b/.test(q) && /\b(both|also|and|with)\b/.test(q)) return checks.solid;
  }
  if (damage || /\b(?:save|crash|undo|recover|restore|how (?:do|can) i lock)\b/.test(q)) return;
  if (/\b(terrain|floor|cob+le ?stone)\b/.test(q) && /\b(locked|unlock\w*|delet\w*|eras\w*|remove)\b/.test(q) &&
      !/\b(keep|relock|already|unlocked|prevent|protect)\b/.test(q) && context.terrainLocked !== false) return checks.terrain;
  if (/\b(long|longer|extend\w*|repeat\w*|three (?:piece\w*|pngs?))\b/.test(q) &&
      /\b(platform\w*|bridge\w*|ledge\w*)\b/.test(q) && /\b(build|create|make|paint|draw)\b/.test(q)) return checks.tile;
}

export function checkedAnswer(check, text) {
  const normalized = text.replaceAll("’", "'").replace(/[*_`]/g, "").replace(/\s+/g, " ");
  if (check.required.every(pattern => pattern.test(normalized)) && !check.conflicts.test(normalized)) return text;
  return "Studio guide\n\n" + check.answer;
}
