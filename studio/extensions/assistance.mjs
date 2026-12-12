import { creatorInput, generateAdjunct } from "./creator-generation.mjs";
import { DatabaseSync } from "node:sqlite";
import { checkedAnswer } from "./assistance-checks.mjs";
import { prepareGuide } from "./assistance-guide.mjs";
import { isProjectMapId } from "../project-identity.js";

const perAccount = 100, perServer = 1000, historyLimit = 20;

// The upstream stream uses SSE. Forward only visible text, never the raw
// event, headers, internal error details or upstream response identifiers.
async function* replyText(stream) {
  let pending = "";
  for await (const chunk of stream.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") throw new Error("Missing completion event");
      const event = JSON.parse(data);
      if (event.type === "response.completed") return;
      if (["error", "response.failed", "response.incomplete"].includes(event.type)) throw new Error("Incomplete reply");
      if (["response.output_text.delta", "response.refusal.delta"].includes(event.type) &&
          typeof event.delta === "string") yield event;
    }
    if (pending.length > 256000) break;
  }
  throw new Error("Incomplete reply");
}

export function createAssistance({ path, secret, requestAI = fetch, now = Date.now }) {
  const active = new Set();
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, account TEXT, project TEXT, question TEXT, answer TEXT
    );
    CREATE INDEX IF NOT EXISTS thread ON messages(account,project,id);
    CREATE TABLE IF NOT EXISTS usage(day TEXT, account TEXT, count INTEGER, PRIMARY KEY(day,account));`);
  const history = db.prepare("SELECT question,answer FROM messages WHERE account=? AND project=? ORDER BY id");
  const daily = db.prepare("SELECT coalesce(sum(count),0) AS total,coalesce(sum(count) FILTER(WHERE account=?),0) AS used FROM usage WHERE day=?");
  function limits(account, timestamp = now()) {
    const day = new Date(timestamp).toISOString().slice(0, 10);
    const { total, used } = daily.get(account, day);
    // Keep the personal bar independent of the remaining shared capacity.
    return {
      used, limit: perAccount, shared: total >= perServer,
      remaining: Math.max(0, Math.min(perAccount - used, perServer - total)),
      resetInMs: 86_400_000 - timestamp % 86_400_000
    };
  }

  async function handle(account, body, response, send) {
    const fail = (status, error) => send(response, status, { error, ...limits(account) });
    const { action, project, question, context } = body ?? {};
    if (!isProjectMapId(project)) return fail(400, "Reopen the game to start a chat.");
    const timestamp = now();
    const day = new Date(timestamp).toISOString().slice(0, 10);
    const quota = limits(account, timestamp);
    if (action === "usage") return send(response, 200, quota);
    if (action === "load") return send(response, 200, { messages: history.all(account,project), ...quota });
    if (active.has(account)) return fail(409, "A reply is already in progress for this account.");
    if (action === "clear") {
      db.prepare("DELETE FROM messages WHERE account=? AND project=?").run(account,project);
      return send(response, 200, { messages: [], ...quota });
    }
    if (!["ask","create"].includes(action) || typeof question !== "string" || !question.trim() || question.length > 2000) {
      return fail(400, "Ask a question using 1 to 2,000 characters.");
    }
    if (/\bsk-[a-z0-9_-]{16,}/i.test(question)) return fail(400, "Remove the API key before sending.");
    if (!quota.remaining) return fail(429, (quota.shared ? "Studio's shared" : "Your") + " daily AI limit was reached. Try again after midnight UTC.");
    if (active.size >= 4) return fail(429, "Studio is answering other questions. Try again shortly.");
    if (response.destroyed) return;
    let creator;
    if (action === "create") {
      try { creator = creatorInput(body); }
      catch (error) { return fail(400, error.message); }
    }
    const prompt = question.trim();
    // The hosted server is a single Node process. Reserve synchronously,
    // before awaiting the network. Stop and failed attempts count too.
    db.prepare("DELETE FROM usage WHERE day<>?").run(day);
    db.prepare("INSERT INTO usage VALUES(?,?,1) ON CONFLICT(day,account) DO UPDATE SET count=count+1").run(day,account);
    active.add(account);
    const cancel = new AbortController();
    const timer = setTimeout(() => cancel.abort(), 45000);
    response.once("close", () => cancel.abort());
    const emit = event => response.write(JSON.stringify(event) + "\n");
    try {
      if (action === "create") {
        try {
          const draft = await generateAdjunct(requestAI,secret,cancel.signal,creator);
          return send(response,200,{...draft,...limits(account)});
        } catch (error) {
          return fail(422,"Draft could not be prepared: " + error.message);
        }
      }
      const thread = history.all(account, project);
      const guide = prepareGuide(prompt, context, thread.map(turn => turn.question));
      // Verified control locations can be answered immediately. All prompts use
      // the same account limits, thread persistence and response format.
      let upstream;
      if (!guide.navigation) {
        const input = thread.slice(-2).flatMap(({question,answer}) => [
          { role: "user", content: question.slice(0,800) }, { role: "assistant", content: answer.slice(0,1400) }
        ]);
        const summary = Object.keys(guide.context).length ? "Optional editor context " + JSON.stringify(guide.context) + "\n" : "";
        input.push({ role: "user", content: summary + prompt });
        const params = { model: "gpt-5.4-mini", instructions: guide.instructions, input,
          max_output_tokens: 900, store: false, stream: true };
        upstream = await requestAI("https://api.openai.com/v1/responses", {
          method: "POST", redirect: "error", signal: cancel.signal,
          headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
          body: JSON.stringify(params)
        });
        if (!upstream.ok) {
          await upstream.body?.cancel();
          if ([401,403].includes(upstream.status)) return fail(503, "AI access needs an administrator to check the Studio key and permissions.");
          if (upstream.status === 429) return fail(503, "The AI provider reached a usage limit. Try later or contact the administrator.");
          return fail(503, "AI Assistance is temporarily unavailable. Try again later.");
        }
      }
      response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff" });
      emit(limits(account));
      let answer = guide.navigation ?? "";
      if (upstream) {
        // Hold only focused, checkable replies until validation. Never expose
        // incorrect partial advice or replace an upstream refusal with guidance.
        let refused = false;
        for await (const { type, delta } of replyText(upstream.body)) {
          if (type === "response.refusal.delta") refused = true;
          answer += delta;
          if (answer.length > 12000 || cancel.signal.aborted) throw new Error("Reply stopped");
          if (!guide.check) emit({ delta });
        }
        if (!answer.trim() || response.destroyed || cancel.signal.aborted) throw new Error("No complete answer");
        if (guide.check && !refused) answer = checkedAnswer(guide.check, answer);
      }
      if (guide.navigation || guide.check) emit({ delta: answer });
      db.exec("BEGIN");
      try {
        db.prepare("INSERT INTO messages(account,project,question,answer) VALUES(?,?,?,?)").run(account,project,prompt,answer);
        db.prepare(`DELETE FROM messages WHERE account=? AND project=? AND id NOT IN
          (SELECT id FROM messages WHERE account=? AND project=? ORDER BY id DESC LIMIT ?)`)
          .run(account,project,account,project,historyLimit);
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      emit({ done: true });
      response.end();
    } catch {
      if (response.destroyed) return;
      const error = "Reply interrupted. Your question is ready to retry.";
      if (!response.headersSent) return fail(503,error);
      emit({ error });
      response.end();
    } finally {
      clearTimeout(timer);
      cancel.abort();
      active.delete(account);
    }
  }
  return { handle, close: () => db.close() };
}
