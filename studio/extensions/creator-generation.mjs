import { prepareAdjuncts } from "../../engine/artifacts/adjunct-sdk-v1/index.mjs";
const instructions = `You are AI Creator in Multiplayer Game Studio. Produce one game-owned adjunct for the Generic Grid v1 adapter. Return JSON only: {"declaration":{"id":"kebab-case","events":["tick"],"capabilities":["score.add"],"settings":{},"values":{}},"source":"export function onEvent({ event, settings, state }) { ... }"}. If the request needs another capability, return {"gap":"short specific explanation"} instead. Never pretend a missing capability exists.
Events: tick {tick,ticksPerSecond,playerIds}, zone.enter {tick,levelId,zoneId,playerId}, both with type. Generic Grid games with Attack enabled also support attack.started, attack.released, attack.hit, attack.expired, attack.ready and player.defeated with tick, playerId (attacker), and attackId. Hit and defeat include targetId and damage. Engine resolves damage. Use these events only for existing commands such as awarding points. Subscribe to zone.enter with a ref setting of kind zone. Configure its default from the supplied references. Commands: {type:"score.add",playerId,amount} with a positive integer, or {type:"match.complete"}. Return {} or {state:{...}, commands:[...]}. State begins as {}. Settings: integer with min/max/default, boolean with default, choice with options/default, or ref with kind image or zone/default. Every setting needs a label. Exact keys only. Zone defaults are {levelId,zoneId}. Images use a supplied media ID.
Use only const, if/else, return, object and array literals, read-only dot properties, numbers, double-quoted strings, booleans, null, numeric arithmetic, strict equality, logical operators and array.map(item => expression). End const and return statements with semicolons. No assignment, loops, imports, globals, helpers, timers, Math, template strings, optional chaining or ternary. Use named export onEvent only. A timed bonus can return {commands:event.playerIds.map(playerId => ({type:"score.add",playerId,amount:1}))};. Limit source to 8192 bytes. Use literal-text labels. The creator reviews and applies the draft.`;
export async function generateAdjunct(requestAI, secret, signal, question, refs) {
    // Send just IDs supplied by the editor, bounded independently of the request body.
    const images = (Array.isArray(refs?.images) ? refs.images : []).filter(s => typeof s === "string" && s.length <= 160).slice(0, 32);
    const zones = (Array.isArray(refs?.zones) ? refs.zones : []).filter(z => [z?.levelId, z?.zoneId].every(s => typeof s === "string" && s.length <= 160)).slice(0, 32)
        .map(({ levelId, zoneId }) => ({ levelId, zoneId }));
    const response = await requestAI("https://api.openai.com/v1/responses", {
        method: "POST", redirect: "error", signal,
        headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-5.4-mini", instructions, store: false, max_output_tokens: 2300,
            input: JSON.stringify({ request: question, images, zones }), text: { format: { type: "json_object" } } })
    });
    if (!response.ok)
        throw new Error("AI Creator could not reach the provider.");
    const result = await response.json();
    if (result.status !== "completed")
        throw new Error("The provider did not finish the draft.");
    const parts = result.output?.flatMap(item => item.type === "message" ? item.content : []) ?? [];
    const reply = parts.filter(part => part.type === "output_text").map(part => part.text).join("");
    if (!reply || reply.length > 24000)
        throw new Error("The provider did not return a usable draft.");
    const draft = JSON.parse(reply);
    if (typeof draft?.gap === "string" && draft.gap.trim())
        return { gap: draft.gap.slice(0, 1000) };
    prepareAdjuncts([draft], "generic-grid", { images, zones });
    return { draft: { source: draft.source, declaration: draft.declaration } };
}
