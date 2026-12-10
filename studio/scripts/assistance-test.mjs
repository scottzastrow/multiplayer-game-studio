import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { exchangeText } from "../src/assistance-text.js";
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
const initial = await load("a");
assert.equal(initial.used, 0);
assert.deepEqual(initial.messages, []);
assert.equal(calls, 0);
const first = await invoke("a","ask","How do Layers work?", {
  account: "b", context: { editor: "generic-grid-v1", terrainLocked: true, filename: "PRIVATE" }
});
assert.deepEqual(first.events, [{ used: 1, limit: 100, remaining: 99, shared: false, resetInMs: 86400000 }, { delta: "Café" }, { done: true }]);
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
const history = (await load("a")).messages;
assert.equal(history.length,2);
assert.equal(exchangeText(history[0]), "You\nHow do Layers work?\n\nAI Assistance\nCafé");
assert.equal(exchangeText(history[1]), "You\nwait\n\nAI Assistance\nCafé");
assert.equal(exchangeText({ question: "Line 1\nLine 2", answer: "A\n\nB", context: "private" }),
  "You\nLine 1\nLine 2\n\nAI Assistance\nA\n\nB");
console.log("Prompt and answer formatting passed.");
await invoke("a","clear");
assert.equal((await load("a")).messages.length,0);
assert.equal(failure.data.used,4);
assert.equal((await load("a")).remaining,96);
const usage = async account => (await invoke(account,"usage")).data;
assert.equal((await usage("a")).used,4);
assert.equal((await usage("a")).messages,undefined);
assert.equal(calls,4);
for (let used=5; used<=100; used++) {
  const result = await invoke("a","ask","Tile Paint");
  assert.equal(result.status,200);
  assert.equal(result.events[0].used,used);
  assert.equal(result.events[0].remaining,100-used);
}
assert.equal(last.input.length,5);
const personal = await invoke("a","ask","another",{project:"other"});
assert.equal(personal.status,429);
assert.equal(personal.data.used,100);
assert.equal(personal.data.shared,false);
assert.equal(calls,100);
for (let i=0; i<899; i++) {
  assert.equal((await invoke("user-"+Math.floor(i/100),"ask","help")).status,200);
}
const fresh = await usage("new");
assert.equal(fresh.remaining,1);
assert.equal(fresh.used,0);
assert.equal(fresh.shared,false);
assert.equal((await invoke("user-8","ask","last")).status,200);
const shared = await invoke("new","ask","test");
assert.equal(shared.status,429);
assert.equal(shared.data.shared,true);
assert.equal(shared.data.used,0);
assert.equal(calls,1000);
clock += 86399999;
assert.equal((await usage("a")).resetInMs,1);
clock++;
assert.deepEqual(await usage("a"),{used:0,limit:100,remaining:100,shared:false,resetInMs:86400000});
assert.equal((await load("a")).remaining,100);
await invoke("user-0","ask","next day");
const thread = (await load("user-0")).messages;
assert.equal(thread.length,20);
assert.equal(thread.at(-1).question,"next day");
service.close();
console.log("AI Assistance passed with simulated streaming, isolation, clear, error handling, Daily Usage, 100 per account, 1000 shared and midnight reset.");
