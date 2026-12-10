import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createAssistance } from "../extensions/assistance.mjs";

const project = "astraeum-tower";
let clock = Date.UTC(2026, 11, 10);
let calls = 0, last, unlock;
async function fake(url, options) {
  calls++;
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(options.headers.Authorization, "Bearer simulated");
  const params = last = JSON.parse(options.body);
  assert.equal(params.stream, true);
  assert.equal(params.store, false);
  assert.equal(params.max_output_tokens, 900);
  assert.equal(params.tools, undefined);
  const text = params.input.at(-1).content;
  if (text === "deny") return new Response("private upstream diagnostic", { status: 401 });
  if (text === "wait") await new Promise(resolve => { unlock = resolve; });
  const encoder = new TextEncoder();
  const data = encoder.encode('data: {"type":"response.output_text.delta","delta":"Café"}\r\n\r\n' +
    (text === "incomplete" ? 'data: {"type":"response.incomplete"}\n\n' : 'data: {"type":"response.completed"}\n\n'));
  return new Response(new ReadableStream({ start(controller) {
    for (const byte of data) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } }));
}
const service = createAssistance({ path: ":memory:", secret: "simulated", requestAI: fake, now: () => clock });
async function invoke(account, action, question, extra = {}) {
  const response = new EventEmitter();
  const events = [];
  let status, data;
  response.writeHead = code => { status = code; response.headersSent = true; };
  response.write = chunk => events.push(JSON.parse(chunk));
  response.end = () => response.emit("close");
  await service.handle(account, { project, action, question, ...extra }, response,
    (_,code,json) => { status = code; data = json; });
  return { status, events, data };
}
const load = async (account, extra) => (await invoke(account, "load", null, extra)).data;
for (const invalid of [" ", "x".repeat(2001), "sk-" + "x".repeat(33)]) {
  assert.equal((await invoke("a","ask",invalid)).status, 400);
}
assert.equal(calls, 0);
const first = await invoke("a","ask","Why is my floor locked?", {
  account: "b", context: { editor: "generic-grid-v1", terrainLocked: true, filename: "PRIVATE" }
});
assert.deepEqual(first.events, [{ remaining: 19, shared: false }, { delta: "Café" }, { done: true }]);
assert.match(last.instructions, /Layers/);
assert.match(last.input[0].content, /terrainLocked/);
assert.doesNotMatch(JSON.stringify(last), /PRIVATE|simulated/);
assert.equal((await load("b")).messages.length,0);
assert.equal((await load("a",{project:"other"})).messages.length,0);
const waiting = invoke("a","ask","wait");
assert.equal(last.input[1].content, "Café");
assert.equal((await invoke("a","ask","second")).status, 409);
assert.equal((await invoke("a","clear")).status, 409);
unlock();
await waiting;
assert.ok((await invoke("a","ask","incomplete")).events.at(-1).error);
const failure = await invoke("a","ask","deny");
assert.equal(failure.status,503);
assert.doesNotMatch(JSON.stringify(failure),/private upstream diagnostic/);
assert.equal((await load("a")).messages.length,2);
await invoke("a","clear");
assert.equal((await load("a")).messages.length,0);
assert.equal((await load("a")).remaining,16);
for (let i=0; i<16; i++) assert.equal((await invoke("a","ask","Tile Paint")).status,200);
assert.equal(last.input.length,5);
assert.equal((await invoke("a","ask","another",{project:"other"})).status,429);
for (let i=0; i<180; i++) assert.equal((await invoke("user-"+Math.floor(i/20),"ask","help")).status,200);
assert.equal((await invoke("new","ask","test")).status,429);
assert.equal(calls,200);
clock += 86400000;
assert.equal((await load("a")).remaining,20);
await invoke("user-0","ask","next day");
const thread = (await load("user-0")).messages;
assert.equal(thread.length,20);
assert.equal(thread.at(-1).question,"next day");
service.close();
console.log("AI Assistance passed with simulated streaming, isolation, clear, error handling, quotas and reset.");
