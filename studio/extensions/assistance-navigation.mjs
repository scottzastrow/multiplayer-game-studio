// Locations in the shared Studio toolbar and the signed-in Engine header.
const engine = "Click Go to Engine in Studio’s top toolbar, immediately to the right of your game’s name.";
const studio = "Click Go to Studio in the signed-in Engine header, beside Multiplayer Game Engine.";
const logout = "Click Log out in Studio’s top toolbar, beside Go to Engine.";
const clarify = "Which button or feature are you trying to find?";
export const navigationFacts = engine + " " + studio;

const locations = new Map([
  ["log out", logout],
  ["open game", "Click Open Game in Studio’s top toolbar, next to New Game."],
  ["new game", "Click New Game in Studio’s top toolbar, next to Open Game."],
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

function location(text) {
  // A ZIP, asset, or game being sent to Engine is a different task from
  // the person switching apps. Leave compound and publishing questions open.
  let q = words(text).replace(/\s+without (?:having to )?(?:exporting|publishing)(?: (?:a|an|my|the))?(?: (?:zip|game|project))?$/, "");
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
export function navigationAnswer(question, previous = []) {
  const direct = location(question);
  if (direct || !asksLocation(question)) return direct;
  for (const earlier of [...previous].reverse()) {
    if (asksLocation(earlier)) continue;
    return location(earlier);
  }
  return clarify;
}
