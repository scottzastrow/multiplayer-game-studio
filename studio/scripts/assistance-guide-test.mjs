import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { createAssistance } from "../extensions/assistance.mjs";
import { prepareGuide } from "../extensions/assistance-guide.mjs";
import { features } from "../extensions/assistance-knowledge.mjs";
import { editorContext, safeContext } from "../extensions/assistance-context.js";
import { heatFixture, solidFrame } from "./heat-field-fixtures.mjs";

const ice = "I have a blue ice platform that I want to damage players when they land on it. I also want it to remain solid. How do I accomplish this without changing the artwork?";
const badIce = "Use a separate heat source on the platform, and keep the platform solid. Select the blue ice platform. " +
  "Use a separate hidden or background heat source instead.";
const grid = { editor: "generic-grid-v1" };
const cases = [
  [ice, "heat", badIce, [/Attach Heat Field/, /Uniform/, /Solid/, /damage per second/, /continuous|continues/]],
  ["How do I make blue ice dangerous?", "heat", "Uniform is unavailable. Use a hidden heat source.", [/Uniform/, /Solid/]],
  ["Can an object be solid and damaging?", "collision", "No, use two objects.", [/PNG/, /Solid/, /Attach Heat Field/]],
  ["Why can't I delete my cobblestone floor?", "terrain", "Delete the asset.", [/Layers/, /unlock/, /Terrain/, /Delete/]],
  ["Why won't my flying game export?", "export", "Just publish it through Skyriders.", [/Generic Grid/, /Side-view/, /Studio Play/, /rejects/]],
  ["How do I build a long platform?", "tile", "Use Fill.", [/Tile Paint/, /Beginning/, /Middle/, /End/, /2048/]]
];

let mockText, last, calls = 0, refuse = false;
const service = createAssistance({ path: ":memory:", secret: "dummy", requestAI: async (_, options) => {
  last = JSON.parse(options.body);
  calls++;
  const type = refuse ? "response.refusal.delta" : "response.output_text.delta";
  const events = [{ type, delta: mockText.slice(0,10) }, { type, delta: mockText.slice(10) }, { type: "response.completed" }];
  return new Response(events.map(event => "data: " + JSON.stringify(event) + "\n\n").join(""));
}});
async function run(question, reply, context, project = "test") {
  mockText = reply;
  const response = new EventEmitter();
  const stream = [];
  response.writeHead = status => { assert.equal(status,200); response.headersSent = true; };
  response.write = chunk => stream.push(JSON.parse(chunk));
  response.end = () => response.emit("close");
  await service.handle("alice",{action:"ask",project,question,context},response,() => assert.fail("unexpected error"));
  assert.ok(stream.at(-1).done);
  const text = stream.map(event => event.delta).join("");
  let saved;
  await service.handle("alice",{action:"load",project},response,(_,code,data) => { saved = data.messages.at(-1); });
  assert.deepEqual({...saved},{question,answer:text});
  return text;
}
for (const [index, [question, topic, incorrect, expected]] of cases.entries()) {
  const guide = prepareGuide(question);
  assert.ok(guide.topics.includes(topic),question);
  assert.ok(guide.check,question);
  const result = await run(question, incorrect, undefined, "scenario-" + index);
  assert.match(result,/^Studio guide/);
  assert.doesNotMatch(result,/use a separate hidden|hidden heat source/i);
  for (const pattern of expected) assert.match(result,pattern);
  assert.ok(last.instructions.includes(features[topic].where));
  assert.equal(calls,index + 1);
}
const good = "Select the solid PNG. Attach Heat Field, select Uniform and set Peak damage per second to 20. Keep the collider.";
assert.equal(await run(ice,good,grid),good);
assert.notEqual(await run(ice,good + " Add a hidden heat source.",grid),good + " Add a hidden heat source.");
refuse = true;
assert.equal(await run(ice,"I can't assist with that.",grid),"I can't assist with that.");
refuse = false;
const sky = prepareGuide("Why can't I delete my floor?",{editor:"skyriders", terrainLocked:true});
assert.deepEqual(sky.topics,["skyriders"]);
assert.match(sky.instructions,/floor is fixed/);
assert.equal(sky.check,undefined);
assert.ok(!prepareGuide("Can I add heat in Astraeum Tower?",grid).topics.includes("heat"));
for (const q of ["How do I stop damage on the ice?", "How can I make the ice damage me only once?",
                 "How do I get the ice to receive heat from the background?", "How does Uniform compare with Color Based?",
                 "Can I heat a blue GIF?", "Why is my unlocked floor still stuck?", "How can I lock my floor?", "How can I make blue ice harmless?", "How do I restore deleted terrain?"]) {
  assert.equal(prepareGuide(q,grid).check,undefined,q);
}
const tabs = readFileSync(new URL("../src/assistance.html",import.meta.url),"utf8");
assert.match(tabs, /id="ai-tab"[^>]*aria-selected="true"/);
assert.match(tabs, /id="inspector-tab"[^>]*aria-selected="false"/);
assert.match(prepareGuide("Where is Inspector in AI Assistance?",grid).instructions, /Select Inspector beside it/);
console.log("AI Assistance default tab and Inspector guidance passed.");
assert.match(prepareGuide("Why did Inspector open when I placed an object?",grid).instructions,
  /Selecting or placing an object opens Inspector/);
assert.match(prepareGuide("Where are the settings when I drop a Heat Field?",grid).instructions,
  /open Inspector at the heat settings/);
assert.ok(!prepareGuide("Why did Inspector open?",grid).topics.includes("heat"));
console.log("Automatic Inspector guidance passed.");
const creatorHelp = prepareGuide("How do I revise an AI Creator adjunct?", grid);
assert.ok(creatorHelp.topics.includes("creator"));
assert.match(creatorHelp.instructions, /Revise draft/);
assert.match(creatorHelp.instructions, /Test draft/);
assert.ok(!prepareGuide("Revise my AI Creator adjunct", {editor:"skyriders"}).topics.includes("creator"));
const sharing = prepareGuide("How can I copy my prompt with the answer?",grid);
assert.ok(sharing.topics.includes("support"));
assert.match(sharing.instructions,/Copy and Download TXT under a reply include your prompt and that answer/);
assert.match(sharing.instructions,/Thread TXT downloads all saved exchanges/);
assert.ok(!prepareGuide("Can I copy my platform?",grid).topics.includes("support"));
const follow = prepareGuide("Will it work on blue?",grid,"How do I add a heat field?");
assert.ok(follow.topics.includes("heat"));
assert.match(follow.instructions,/Color Based/);
const input = { ...grid, tool:"select", layer:"private-name", artwork:"png", colliderCount:2,
  assetId:"private-name", name:"private-name", error:"private-name", peakDps:1e20, activeSections:-2, heatMode:["uniform"] };
assert.deepEqual(safeContext(input),{ ...grid,tool:"select",artwork:"png",colliderCount:2 });
await run("What's wrong with this?", "Check the collider.", input);
assert.doesNotMatch(JSON.stringify(last),/private-name/);
assert.match(last.input.at(-1).content,/colliderCount/);
await run("Try again","Ask about the warning.");
assert.doesNotMatch(JSON.stringify(last.input),/colliderCount|Optional editor context/);
// The last two turns may include old, incorrect advice. Resolve locations
// from the user's question and the actual controls, even with export flags.
const badNavigation = "There isn’t a back to Engine button. Save Level and click Export Game.";
const toEngine = "Click Go to Engine in Studio’s top toolbar, immediately to the right of your game’s name.";
const toStudio = "Click Go to Studio in the signed-in Engine header, beside Multiplayer Game Engine.";
const exportFlags = { ...grid, activeSections: 3, hasPlacedGif: true };
const callsBeforeDirections = calls;
for (const q of ["How do I get back to the Engine?", "Where do I click?", "Which one?", "what button where is it"]) {
  assert.equal(await run(q, badNavigation, exportFlags, "directions"), toEngine, q);
  assert.equal(calls, callsBeforeDirections);
}
assert.equal(await run("How do I go to Studio from Engine?", badNavigation, undefined, "directions"), toStudio);
assert.equal(await run("Which button?", badNavigation, undefined, "directions"), toStudio);
assert.equal(await run("what button where is it", badNavigation, undefined, "new-thread"),
  "Which button or feature are you trying to find?");
for (const q of ["where's the Go to Engine link?", "get from Studio back to Engine",
                 "How do I return to the lobby without exporting a ZIP?", "goto engine"]) {
  assert.equal(prepareGuide(q, exportFlags).navigation, toEngine, q);
}
assert.equal(prepareGuide("How do I switch between Studio and Engine?").navigation, toEngine + " " + toStudio);
assert.match(prepareGuide("Where is the Open Game button?", grid, ["back to Engine"]).navigation, /next to New Game/);
assert.equal(prepareGuide("Where is that?", grid, ["back to Engine", "How can I set up a collider?"]).navigation, undefined);
for (const q of ["Can I get my flying game to Engine?", "How do I export my game to Engine?",
                 "How do I get back to Engine and upload a ZIP?", "Does Engine support heat?"]) {
  const guide = prepareGuide(q, grid, ["back to Engine"]);
  assert.ok(guide.topics.includes("export"), q);
  assert.equal(guide.navigation, undefined, q);
}
for (const q of ["How do I log out of Studio?", "where is the logout button?", "sign out"]) {
  assert.equal(prepareGuide(q, grid).navigation, "Click Log out in Studio’s top toolbar, beside Go to Engine.");
}
console.log("Navigation passed for both directions, follow-ups, ambiguous buttons and genuine export questions.");

const beforeFeatureHelp = calls;
const tower = { editor:"astraeum-floor-v2" };
const setup = await run("How do I enable Attack?", badNavigation, grid, "setup");
assert.match(setup,/Player Settings.*Attack.*Enable Attack.*Use current pose.*Built-in effect.*Preview/);
assert.doesNotMatch(setup,/Export|ZIP/);
assert.equal(await run("what button where is it", badNavigation, grid, "setup"),setup);
const controls = await run("What key do I press to attack?", badNavigation, grid, "setup");
assert.match(controls,/press F.*left click.*RT/);
assert.doesNotMatch(controls,/Space|Export/);
assert.match(prepareGuide("How do I attack in Astraeum Tower?",grid).navigation,/Space.*left click.*RT/);
assert.match(prepareGuide("Where is it?",grid,["How do I attack in Astraeum Tower?"]).navigation,/Space/);
assert.match(prepareGuide("How do I attack in Joust?",tower).navigation,/press F/);
assert.match(prepareGuide("What are the three Attack modes?",grid).navigation,/Stationary.*Expanding.*Traveling/);
assert.match(prepareGuide("How do I attack?",{...grid,player1Attack:"off",player2Attack:"inherit"}).navigation,/Enable Attack/);
assert.doesNotMatch(prepareGuide("Where is Attack?",sky.context).navigation,/Enable Attack/);
const start = await run("How do I use AI Creator?", badNavigation, grid, "new-rule");
assert.match(start,/New.*Feature request.*Generate draft.*Test draft.*Apply to game.*Save Level/);
assert.match(prepareGuide("Where is the AI Creator tab?").navigation,/right sidebar.*AI Assistance/);
assert.match(prepareGuide("AI Assistance vs AI Creator?").navigation,/explains.*drafts/);
assert.match(prepareGuide("What can AI Creator do?",grid).navigation,/award points or end a match/);
assert.match(prepareGuide("How am I seeing AI Creator on the local copy?").navigation,/manual|importing/);
assert.match(prepareGuide("Where is AI Assistance locally?").navigation,/Local Studio.*hosted Studio/);
for (const other of [tower,sky.context,exportFlags]) {
  const unavailable = prepareGuide("How do I use AI Creator?",other).navigation;
  assert.match(unavailable,/single-section Generic Grid/);
  assert.doesNotMatch(unavailable,/Generate draft|remove|delete/i);
  assert.equal(prepareGuide("How do I revise an AI Creator adjunct?",other).check,undefined);
}
assert.equal(calls,beforeFeatureHelp);
for (const [q, bad, expected] of [
  ["Can I try an attack without any artwork?", "Import a GIF first.", /Use current pose.*Built-in effect.*Preview/],
  ["How do I revise an AI Creator adjunct?", "Generate a new file.", /Game adjunct.*Revise draft.*Test draft.*Restore draft.*Apply to game.*Save Level/],
  ["How do I give points on each attack hit?", "Attach a Heat Field.", /Hit players.*attack\.hit.*Test draft.*Inspector.*two players/]
]) {
  const reply = await run(q,bad,grid,"guide-replacement");
  assert.match(reply,/^Studio guide/);
  assert.match(reply,expected);
  assert.doesNotMatch(reply,/Heat Field|Export Game/);
}
const goodRevision = "Review Revise draft, run Test draft, click Apply to game and Save Level.";
assert.equal(await run("How do I revise an AI Creator adjunct?",goodRevision,grid,"guide-replacement"),goodRevision);
const both = prepareGuide("How can AI Creator change a score when I hit someone with a traveling attack?",{
  ...grid,heatAttached:true,tool:"tile-paint",movement:"side-view",capacity:"near",layerLocked:true,hasPlacedGif:true
});
assert.deepEqual(both.topics.slice(0,2),["attack","creator"]);
for (const term of ["Stationary", "Expanding", "Traveling", "attack.hit", "player.defeated", "score.add", "match.complete", "Download API request TXT"])
  assert.ok(both.instructions.includes(term),term);
assert.ok(prepareGuide("What about Player 2?",grid,["Can I change attack damage?"]).topics.includes("attack"));
const hit = prepareGuide("Can my attack damage players and pass through a solid collider?",grid);
assert.equal(hit.check,undefined);
assert.ok(!hit.topics.includes("heat"));
assert.match(hit.instructions,/Damage per hit/);
const transfer = prepareGuide("Can I export my attack GIF and AI Creator file in a side-view game?",grid);
assert.equal(transfer.navigation,undefined);
assert.equal(transfer.check,undefined);
assert.deepEqual(transfer.topics.slice(0,3),["attack","creator","export"]);
assert.match(transfer.instructions,/Download draft ZIP is a handoff/);
assert.doesNotMatch(prepareGuide("Can I change attack damage in Astraeum Tower?",grid).instructions,/Use Player 1 attack/);
assert.deepEqual(safeContext({player1Attack:"secret",player2Attack:"private",adjunctCount:9,adjuncts:[{source:"code"}]}),{});
const root = {
  objects:[], playerAttack:{enabled:true,behavior:"traveling",effect:{assetId:"secret"}},
  adjuncts:[{source:"secret",declaration:{id:"secret"}}]
};
const state = {model:grid.editor, document:root, selectedIds:new Set(), layers:{}, sections:[{document:root}],levels:[]};
const shared = editorContext(state,root,{},()=>false);
assert.equal(shared.player1Attack,"traveling");
assert.equal(shared.player2Attack,"inherit");
assert.equal(shared.adjunctCount,1);
root.player2Attack = {enabled:false,behavior:"stationary"};
assert.equal(editorContext(state,root,{},()=>false).player2Attack,"off");
await run("Which attack mode is set?", "Traveling.",shared,"privacy");
assert.match(last.input.at(-1).content,/"player1Attack":"traveling".*"adjunctCount":1/);
assert.doesNotMatch(JSON.stringify(last.input),/secret|source|declaration/);
await run("Check again","Share context if you want me to check.",undefined,"privacy");
assert.doesNotMatch(JSON.stringify(last.input),/player1Attack|adjunctCount|Optional editor context/);
console.log("Attack and Creator help passed for control locations, combined rules, revisions, editor scope and opt-in context.");
service.close();

// Check the advice against the same editor labels and local physics used in Play.
const ui = readFileSync(new URL("../index.html",import.meta.url),"utf8");
const attackUI = readFileSync(new URL("../src/attack-editor.js",import.meta.url),"utf8");
const creatorUI = readFileSync(new URL("../src/creator.js",import.meta.url),"utf8");
for (const label of ["Enable Attack","Use Player 1 attack","Use current pose","Built-in effect","Effect behavior","Hit players","Preview"])
  assert.ok(attackUI.includes(label),label);
for (const label of ["Feature request","Game adjunct","Generate draft","Revise draft","Restore draft","Test draft","Apply to game","Download API request TXT"])
  assert.ok(tabs.includes(label) || creatorUI.includes(label),label);
assert.ok(tabs.includes("How do I enable Attack?") && tabs.includes("How do I use AI Creator?"));
assert.match(ui, /id="project-name"[^<]*>[^<]*<\/span><\/div>\s*<a id="game-engine-link"[^>]*href="\/"[^>]*>Go to Engine<\/a>/);
for (const label of ["Attach Heat Field","Heat mode","Uniform","Color Based","Edit Heat Area","Peak damage per second","Tile Paint","Side-view Jump / Flap"]) {
  assert.ok(ui.includes(label),label);
}
for (const feature of Object.values(features)) {
  for (const name of ["where","steps","combines","limit","engine"]) assert.ok(feature[name].length);
}
register("./public-runtime-loader.mjs",import.meta.url);
const { genericPreview } = await import("../../games/generic-grid-v1/src/runtime.js");
const { createLocalGame } = await import("@multiplayer-game/local-preview");
for (const mode of ["color","uniform"]) {
  const {catalog,design} = heatFixture();
  const platform = design.objects.at(-1);
  delete platform.heatReceiver;
  design.objects = design.objects.filter(o => !o.heatBackground);
  platform.heatField = { mode, sourceAssetId:platform.assetId, peakDamagePerSecond:20 };
  const state = {model:grid.editor, document:design, selectedIds:new Set([platform.id]), selectedId:platform.id,
    layers:{terrain:{locked:true},props:{locked:false,visible:true}}, sections:[{document:design}], levels:[{}]};
  const context = editorContext(state,design,catalog,()=>false);
  assert.equal(context.heatMode,mode);
  assert.equal(context.peakDps,20);
  assert.equal(context.colliderCount,2);
  assert.equal(context.solid,true);
  assert.equal(context.hasHeatOrHealth,true);
  assert.equal(context.movement,"side-view");
  const diagnosis = prepareGuide("Why isn't this working?",context);
  for (const key of ["heat","collision","export","movement"]) assert.ok(diagnosis.topics.includes(key));
  const blue = solidFrame(256,64,[0,0,255,255]);
  const original = blue.pixels.slice();
  const art = {heat:{rock:{frames:[blue],repeatCount:0}}};
  const game = await createLocalGame(genericPreview(design,catalog,0,art));
  const player = () => game.snapshot.players[0];
  try {
    for (let i=0;i<80 && !player().state.grounded;i++) game.step();
    assert.equal(player().state.grounded,true);
    const hp = player().state.hp;
    for (let i=0;i<30;i++) game.step();
    assert.equal(player().state.grounded,true);
    assert.ok(Math.abs(hp-player().state.hp-(mode === "uniform" ? 20 : 0)) < 1e-6);
    assert.deepEqual(blue.pixels,original);
  } finally { game.dispose(); }
}
console.log("Studio guidance passed for ice physics, collision, layers, Tile Paint, export, scope, refusals and context privacy.");
