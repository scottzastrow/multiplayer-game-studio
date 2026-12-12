import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { changes, draftRequest, gapBrief, proposedItems, testDraft } from "../extensions/creator-draft.js";
import { creatorInput } from "../extensions/creator-generation.mjs";
import { createAssistance } from "../extensions/assistance.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const kit = new URL("../../engine/artifacts/adjunct-sdk-v1/", import.meta.url);
const receipt = JSON.parse(readFileSync(new URL("receipt.json", kit), "utf8"));
for (const [name, sha256] of Object.entries(receipt.files)) {
  assert.equal(
    createHash("sha256")
      .update(readFileSync(new URL(name, kit)))
      .digest("hex"),
    sha256,
  );
}
const draft = {
  declaration: { id: "bonus", events: ["tick"], capabilities: ["score.add"], settings: {}, values: {} },
  source:
    'export function onEvent({event}) { return {commands:event.playerIds.map(id => ({type:"score.add",playerId:id,amount:1}))}; }',
};
let reply = draft;
const requests = [];
const service = createAssistance({
  path: ":memory:",
  secret: "fixture",
  requestAI: async (_url, init) => {
    const args = JSON.parse(init.body);
    assert.equal(args.store, false);
    const sent = JSON.parse(args.input);
    requests.push(sent);
    assert.deepEqual(sent.zones, [{ levelId: "arena", zoneId: "door" }]);
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(reply) }] }],
    });
  },
});
async function invoke(action, account = "alice", extra = {}) {
  let result;
  await service.handle(
    account,
    {
      action,
      project: "creator-test",
      question: "Award a point",
      references: { zones: [{ levelId: "arena", zoneId: "door", hidden: "private" }] },
      ...extra,
    },
    new EventEmitter(),
    (_, status, data) => {
      result = { status, ...data };
    },
  );
  return result;
}
try {
  assert.deepEqual((await invoke("create")).draft, draft);
  assert.equal((await invoke("usage")).used, 1);
  assert.equal((await invoke("usage", "bob")).used, 0);
  assert.deepEqual((await invoke("load")).messages, []);
  reply = { gap: "This feature needs a new animation capability." };
  assert.equal((await invoke("create")).gap, reply.gap);
  reply = { ...draft, source: "unsupported syntax" };
  const invalid = await invoke("create");
  assert.equal(invalid.status, 422);
  assert.equal(invalid.draft, undefined);
  const original = {
    declaration: {
      ...draft.declaration,
      settings: {
        points: { type: "integer", label: "Points", min: 1, max: 10, default: 1 },
      },
      values: { points: 7 },
    },
    source: draft.source.replace("{event}", "{event,settings}").replace("amount:1", "amount:settings.points"),
  };
  const context = {
    current: { ...original, hidden: "private" },
    previous: ["too old", "one", "two"],
    game: { movement: "side-view", attackEnabled: true, existingIds: ["bonus", "goal"], otherSource: "private" },
  };
  reply = {
    declaration: { ...original.declaration, values: {} },
    source: original.source.replace("return", "if(event.tick !== 1) return {}; return"),
  };
  const revised = await invoke("create", "alice", context);
  assert.equal(revised.status, 200);
  const sent = requests.at(-1);
  assert.deepEqual(sent.current, original);
  assert.deepEqual(sent.previous, ["one", "two"]);
  assert.deepEqual(sent.game, { movement: "side-view", attackEnabled: true });
  assert.deepEqual(sent.existingIds, ["bonus", "goal"]);
  assert.doesNotMatch(JSON.stringify(sent), /private|too old|creator-test|alice/);
  assert.deepEqual(revised.draft.declaration.values, { points: 7 });
  assert.match(changes(original, revised.draft), /JavaScript updated/);
  assert.match(testDraft(revised.draft, { images: [], zones: [] }, true), /7 pts.*7 pts/);
  reply = { ...draft, declaration: { ...draft.declaration, id: "other" } };
  assert.match((await invoke("create", "alice", context)).error, /changed the feature ID/);
  reply = draft;
  assert.match((await invoke("create", "alice", { game: context.game })).error, /already exists/);
  const used = (await invoke("usage")).used,
    calls = requests.length;
  for (const source of ["x".repeat(8193), "// sk-" + "x".repeat(24)]) {
    const res = await invoke("create", "alice", { current: { ...original, source } });
    assert.equal(res.status, 400);
  }
  assert.equal(
    (
      await invoke("create", "alice", {
        current: { ...original, declaration: { ...original.declaration, other: 1 } },
      })
    ).status,
    400,
  );
  assert.equal(
    (await invoke("create", "alice", { game: { existingIds: Array.from({ length: 8 }, (_, i) => "file-" + i) } }))
      .status,
    400,
  );
  assert.equal((await invoke("usage")).used, used);
  assert.equal(requests.length, calls);
  assert.deepEqual((await invoke("load")).messages, []);
  assert.equal((await invoke("create", "bob")).status, 200);
  assert.equal(requests.at(-1).current, undefined);
  assert.equal(requests.at(-1).previous, undefined);
  // An unsupported JS file can be sent for repair but only validated code comes back.
  assert.equal(
    (await invoke("create", "alice", { current: { ...original, source: "function incomplete(" } })).status,
    200,
  );
  const zone = { levelId: "arena", zoneId: "door", x: 70, y: 15, width: 24, height: 10 };
  const goal = {
    declaration: {
      id: "goal",
      events: ["zone.enter"],
      capabilities: ["match.complete"],
      values: {},
      settings: {
        target: { type: "ref", kind: "zone", label: "Finish", default: { levelId: "arena", zoneId: "door" } },
      },
    },
    source:
      'export function onEvent({event,settings}) { if(event.zoneId !== settings.target.zoneId) return {}; return {commands:[{type:"match.complete"}]}; }',
  };
  const resources = {
    images: [],
    zones: [...Array.from({ length: 45 }, (_, i) => ({ ...zone, zoneId: "zone-" + i })), zone],
  };
  const game = {
    project: "creator-test",
    selectedZone: "zone-44",
    movement: "side-view",
    attackEnabled: false,
    items: [original, goal],
    resources: () => resources,
    document: () => assert.fail("Full document requested"),
  };
  const req = draftRequest(game, "Make a finish line", goal, ["one", "two", "three"]);
  assert.equal(req.references.zones.length, 32);
  assert.deepEqual(creatorInput(req).selectedZone, { levelId: "arena", zoneId: "zone-44" });
  assert.deepEqual(req.references.zones[1], { levelId: "arena", zoneId: "door" });
  assert.doesNotMatch(JSON.stringify(req), /event.playerIds|width|height/);
  assert.doesNotMatch(JSON.stringify(draftRequest(game, "New", undefined, [])), /onEvent/);
  assert.match(gapBrief(req, "Add checkpoints"), /Add checkpoints/);
  assert.doesNotMatch(gapBrief(req, "Add checkpoints"), /onEvent|creator-test/);
  const updated = proposedItems(game, "bonus", revised.draft);
  assert.deepEqual(updated, [revised.draft, goal]);
  assert.deepEqual(game.items, [original, goal]);
  assert.throws(() => proposedItems(game, "", original), /duplicate/);
  assert.throws(() => proposedItems(game, "gone", original), /removed/);
  assert.match(testDraft(goal, resources, false), /Match completed/);
  assert.throws(() => testDraft(goal, { images: [], zones: [] }, false), /reference/);
  const hit = {
    declaration: { ...draft.declaration, events: ["attack.hit"] },
    source:
      'export function onEvent({event}) { return {commands:[{type:"score.add",playerId:event.playerId,amount:5}]}; }',
  };
  const trial = testDraft(hit, resources, false);
  assert.match(trial, /5 pts.*0 pts/);
  assert.match(trial, /Enable Attack/);
  assert.equal(testDraft(hit, resources, false), trial);
  assert.throws(
    () => testDraft({ ...hit, source: hit.source.replace("amount:5", "amount:0") }, resources, true),
    /Invalid score/,
  );
  assert.throws(() => testDraft({ ...hit, source: "unsupported syntax" }, resources, true));
  console.log(
    "Creator revisions, target identity, Inspector overrides, privacy, quota, simulation and gap briefs passed.",
  );
  console.log("Creator generation, capability gaps, quota sharing, draft validation and SDK checksums passed.");
} finally {
  service.close();
}
