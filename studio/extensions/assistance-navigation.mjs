// Locations in the shared Studio toolbar and the signed-in Engine header.
const engine = "Click Go to Engine in Studio’s top toolbar, immediately to the right of your game’s name.";
const studio = "Click Go to Studio in the signed-in Engine header, beside Multiplayer Game Engine.";
const logout = "Click Log out in Studio’s top toolbar, beside Go to Engine.";
const clarify = "Which button or feature are you trying to find?";
export const navigationFacts = engine + " " + studio;

const locations = new Map([
  ["log out", logout],
  ["open game", "Click Open Game in Studio’s top toolbar, next to New Game."],
  ["new game", "Click Start a new game on the welcome screen or New Game on the top toolbar. Choose 2D Top-Down or 2D Side View."],
  ["inspector", "Click Inspector beside AI Assistance at the top of the right-hand panel."],
  ["ai assistance", "Click AI Assistance beside Inspector at the top of the right-hand panel."],
  ["export game", "Click Export Game in Studio’s top toolbar, next to Save Level."]
]);

function words(text) {
  return text.toLowerCase().replace(/[’']/g, "").replace(/\bgoto\b/g, "go to").replace(/\bwheres\b/g, "where is")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function destination(name) {
  return name === "studio" ? studio : engine;
}

export function namedEditor(q) {
  if (/\bskyriders\b/i.test(q)) return "skyriders";
  if (/\b(?:generic grid|joust)\b/i.test(q)) return "generic-grid-v1";
  if (/\bastraeum\b/i.test(q)) return "astraeum-floor-v2";
}

const attackPath = "In Generic Grid, open Player Settings on the top toolbar, choose a player and expand Attack. For a separate Player 2 attack, clear Use Player 1 attack. Check Enable Attack.";
const attackInput = "In Generic Grid Play, focus the game and press F, left click to aim and attack, or press RT on a standard controller.";
const towerInput = "In Astraeum Tower Play, attack with Space in Keyboard Only, left click in Keyboard + Mouse, or RT on a standard controller.";
const creatorPath = "Click AI Creator at the top of the right sidebar, beside AI Assistance.";
const creatorScope = "AI Creator needs a single-section Generic Grid game.";
const localTools = "Local Studio shows AI Creator for importing, editing, testing and applying JavaScript. Sign in to hosted Studio for AI Assistance, Generate draft and Revise draft.";
const behaviors = "In Generic Grid, open Player Settings > Attack > Effect behavior. Stationary follows the player at a fixed radius. Expanding grows outward. Traveling moves forward. Click Preview to compare them.";

// Keep shortcuts narrow. A mixed goal, failure or export question needs the guide.
function featureLocation(q, editor, context) {
  const grid = !editor || editor === "generic-grid-v1";
  const task = q.replace(/^how (?:do|can) i /, "");
  if(grid && /^(?:add|create|make) (?:a |an |another |more )?(?:npc|npcs|enemies|enemy|player|players)$/.test(task)){
    const [tab,kind] = /npc/.test(task) ? ["NPCs","NPC"] : /enem/.test(task) ? ["Enemies","Enemy"] : ["Players","Player"];
    return "Open Player Settings on the top toolbar, choose "+tab+" and click + Add "+kind+".";
  }
  if(grid && /^(?:(?:where is|set|change|adjust) (?:the )?)?gravity$/.test(task))
    return "Open Player Settings > View and movement. Choose Side-view Jump / Flap and set Gravity (%).";
  const setup = /^(?:add|set up|enable|turn on|configure|try|preview|use) (?:an? |the )?attack(?:s| mode)?$/.test(task);
  const input = /^(?:how (?:do|can) i attack|attack controls)(?: in play)?$/.test(q) ||
    /^(?:what|which) (?:button|key|control) (?:do i (?:use|press) to attack|(?:is )?(?:for )?attacks?)(?: in play)?$/.test(q);
  const find = q.replace(/^(?:where (?:is|are|can i find|do i find)|how (?:can|do) i (?:find|open|get to)|show me|find) (?:the )?/, "");
  if (grid && /^what are (?:the )?(?:(?:3|three|different) )?attack (?:modes|effects|behaviors)$/.test(q)) return behaviors;
  if (setup || input || /^(?:attack(?: settings| mode| button)?|enable attack)$/.test(find)) {
    if (editor === "skyriders") return "Skyriders has its own Player Settings. The configurable Attack panel is available in Generic Grid.";
    if (!grid) return input ? towerInput : "Astraeum Tower has built-in combat. The configurable Attack panel is in Generic Grid. " + towerInput;
    if (input) {
      if (!editor) return attackInput + " " + towerInput;
      if (context.player1Attack === "off" && ["off", "inherit"].includes(context.player2Attack))
        return "First turn on Enable Attack under Player Settings > Attack. " + attackInput;
      return attackInput;
    }
    if (setup) return attackPath + " Keep Use current pose and Built-in effect, then click Preview. Save Level keeps your settings.";
    return attackPath;
  }
  const create = /^(?:(?:use|get started with) ai creator|generate a draft)$/.test(task);
  if (/^(?:what is ai creator|whats ai creator|what (?:can|does) ai creator do)$/.test(q))
    return "AI Creator drafts small JavaScript rules that award points or end a match. For example, ask it to award five points per hit. You can test and revise the draft before applying it. " + creatorScope;
  if (create || /^ai creator(?: tab)?$/.test(find)) {
    if (!grid || (context.editor === editor && context.activeSections > 1))
      return creatorPath + " " + creatorScope + " Save your work before switching games or levels.";
    if (!create) return creatorPath + " " + creatorScope;
    return "In a single-section Generic Grid game, open AI Creator on the right. Choose New, describe a rule in Feature request and click Generate draft. Review it, click Test draft, then Apply to game and Save Level.";
  }
  if (/^(?:what is|whats) the difference between ai (?:assistance and ai creator|creator and ai assistance)$/.test(q) ||
      /^ai (?:assistance vs ai creator|creator vs ai assistance)$/.test(q))
    return "AI Assistance explains Studio and leaves your game unchanged. AI Creator drafts a game rule you can test, revise and apply. " + creatorScope;
  const local = q.replace(/ (?:locally|(?:on|in) (?:my |the )?local (?:copy|studio))$/, "");
  if (local !== q && (
    /^why (?:cant i see|dont i see|is there no) ai assistance$/.test(local) ||
    /^(?:why (?:do|can) i (?:only )?see|how am i seeing) ai creator$/.test(local) ||
    /^where is (?:the )?ai assistance(?: tab)?$/.test(local) ||
    /^why is (?:generate draft|ai assistance) (?:missing|hidden)$/.test(local)
  )) return localTools;
}

function location(text, editor, context) {
  // A ZIP, asset, or game being sent to Engine is a different task from
  // the person switching apps. Leave compound and publishing questions open.
  let q = words(text).replace(/\s+without (?:having to )?(?:exporting|publishing)(?: (?:a|an|my|the))?(?: (?:zip|game|project))?$/, "");
  const feature = featureLocation(q.replace(/^(?:in (?:studio|generic grid|joust|astraeum tower|skyriders) )/, "")
    .replace(/ in (?:studio|generic grid|joust|astraeum tower|skyriders)$/, ""), editor, context);
  if (feature) return feature;
  const control = q.replace(/^(?:in (?:studio|the editor) )?/, "")
    .replace(/^(?:where (?:is|can i find|do i find)|how (?:do|can) i (?:find|open)|show me|find) (?:the )?/, "")
    .replace(/ (?:tab|button|link)$/, "");
  if (/^(?:(?:how|where) (?:do|can) i |where is (?:the )?)?(?:log ?out|sign ?out)(?: (?:of|from|in) (?:the )?(?:online )?studio)?(?: button)?$/.test(q)) return logout;
  if (locations.has(control)) return locations.get(control);
  if (/\b(?:export\w*|import\w*|publish\w*|upload\w*|zip|deploy\w*|install\w*)\b/.test(q)) return;
  if (/\b(?:switch|go|toggle|move) (?:back and forth )?between (?:the )?(?:studio and (?:the )?engine|engine and (?:the )?studio)$/.test(q)) return navigationFacts;
  if (/\band\b|\b(?:why|error|blocked|missing|broken)\b/.test(q)) return;
  // Match a person navigating, not a game or asset being transferred.
  q = q.replace(/ (?:from|in|when i am in|while im in) (?:the )?(?:game )?(?:engine|studio|here|this screen)$/, "")
    .replace(/ (?:page|button|link|again)$/, "");
  const target = q.match(/(?:^| )(?:(?:the|online|multiplayer|game) )*(engine(?: lobby)?|lobby|studio)$/);
  if (target) {
    const prefix = q.slice(0, target.index).trim().replace(/ from (?:the )?(?:engine|studio) /g, " ");
    if (/\b(?:back to|open|where is|find|reach|(?:button|link) (?:for|to))$/.test(prefix) ||
        /\b(?:get|go|navigate|switch|return|head|jump|move)(?: (?:back|over))? (?:to|into)$/.test(prefix)) {
      return destination(target[1]);
    }
  }
  if (/\b(?:leave|exit|get out of) (?:the )?(?:game )?studio$/.test(q)) return engine;
}

function asksLocation(text) {
  const q = words(text).replace(/^(?:(?:ok|okay|so|but|and|exactly|please) )+/, "")
    .replace(/ (?:exactly|again|please)$/, "");
  return /^(?:what|which) (?:button|link|one|tab|menu|control)(?: (?:is (?:it|that)|do i (?:use|click|press)|where is (?:it|that)))?$/.test(q) ||
    /^where(?: is (?:it|that|the button|that button)| do i (?:click|go)| can i find (?:it|that))?$/.test(q);
}

// Only use the user's own words for a referent. A prior assistant can have
// guessed the wrong task. Stop at a topic change instead of reviving an old one.
export function navigationAnswer(question, previous = [], editor, context = {}) {
  const direct = location(question, editor, context);
  if (direct || !asksLocation(question)) return direct;
  for (const earlier of [...previous].reverse()) {
    if (asksLocation(earlier)) continue;
    return location(earlier, namedEditor(earlier) ?? editor, context);
  }
  return clarify;
}
