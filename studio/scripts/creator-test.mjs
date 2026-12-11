import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createAssistance } from "../extensions/assistance.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const kit = new URL("../../engine/artifacts/adjunct-sdk-v1/", import.meta.url);
const receipt = JSON.parse(readFileSync(new URL("receipt.json", kit), "utf8"));
for (const [name, sha256] of Object.entries(receipt.files)) {
    assert.equal(createHash("sha256").update(readFileSync(new URL(name, kit))).digest("hex"), sha256);
}
const draft = { declaration: { id: "bonus", events: ["tick"], capabilities: ["score.add"], settings: {}, values: {} },
    source: 'export function onEvent({event}) { return {commands:event.playerIds.map(id => ({type:"score.add",playerId:id,amount:1}))}; }' };
let reply = draft;
const service = createAssistance({ path: ":memory:", secret: "fixture", requestAI: async (_url, init) => {
        const args = JSON.parse(init.body);
        assert.equal(args.store, false);
        assert.deepEqual(JSON.parse(args.input).zones, [{ levelId: "arena", zoneId: "door" }]);
        return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(reply) }] }] });
    } });
async function invoke(action, account = "alice") {
    let result;
    await service.handle(account, { action, project: "creator-test", question: "Award a point",
        references: { zones: [{ levelId: "arena", zoneId: "door", hidden: "private" }] } }, new EventEmitter(), (_, status, data) => { result = { status, ...data }; });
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
    console.log("Creator generation, capability gaps, quota sharing, draft validation and SDK checksums passed.");
}
finally {
    service.close();
}
