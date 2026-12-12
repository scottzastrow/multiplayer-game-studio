import { mountCreator } from "./creator.js";
import { exchangeText } from "./assistance-text.js";
import markup from "./assistance.html?raw";
import "./assistance.css";
import { studioFetch } from "./studio-fetch.js";

const $ = id => document.getElementById(id);
function element(tag, text, className = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "Studio-" + name + ".txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function resizeHandle(grip) {
  const root = document.querySelector(".workspace");
  let width = 360;
  function resize(value) {
    const max = Math.max(260, Math.min(640, root.clientWidth - 470));
    width = Math.round(Math.max(260, Math.min(max, value)));
    root.style.setProperty("--ai-width", width + "px");
    grip.setAttribute("aria-valuemin", "260");
    grip.setAttribute("aria-valuemax", max);
    grip.setAttribute("aria-valuenow", width);
  }
  grip.onpointerdown = e => grip.setPointerCapture(e.pointerId);
  grip.onpointermove = e => {
    if (grip.hasPointerCapture(e.pointerId)) resize(root.getBoundingClientRect().right - e.clientX);
  };
  grip.onkeydown = e => {
    e.stopPropagation();
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      resize(width + (e.key === "ArrowLeft" ? 20 : -20));
    }
  };
  new ResizeObserver(() => resize(width)).observe(root);
}

export function mountAssistance(getContext, getGame = () => null, hosted = true) {
  const sidebar = document.querySelector(".inspector");
  const inspector = document.createElement("div");
  inspector.id = "inspector-panel";
  inspector.setAttribute("role", "tabpanel");
  inspector.setAttribute("aria-labelledby", "inspector-tab");
  const heading = sidebar.querySelector(".panel-title");
  // Move existing controls intact. Save failures remain visible in both tabs.
  inspector.append(...[...sidebar.children].filter(el => el !== heading && el.id !== "save-error"));
  const template = document.createElement("template");
  template.innerHTML = markup;
  heading.replaceWith(template.content);
  sidebar.append(inspector);
  const pane = $("ai-panel"), grip = $("ai-grip"), log = $("ai-log"), output = $("ai-messages");
  const question = $("ai-question"), submit = $("ai-send"), status = $("ai-status");
  const welcome = $("ai-welcome"), clear = $("ai-clear"), save = $("ai-download");
  const creator = $("creator-panel");
  const refreshCreator = mountCreator(creator, inspector, getGame, hosted, download, data => {
    usageVersion++;
    quota(data);
  });
  const tabs = [$("inspector-tab"), $("ai-tab"), $("creator-tab")];
  tabs[1].hidden=!hosted;
  let project, busy, loaded = false, messages = [], scroll = 0;
  const drafts = new Map();
  let blocked = false, resetTimer, usageVersion = 0;
  resizeHandle(grip);

  function showTab(index) {
    if (!inspector.hidden) scroll = sidebar.scrollTop;
    tabs.forEach((tab,i) => {
      tab.setAttribute("aria-selected", String(index === i));
      tab.tabIndex = index === i ? 0 : -1;
    });
    inspector.hidden = index !== 0;
    creator.hidden = index !== 2;
    if (index===2) refreshCreator();
    pane.hidden = index !== 1;
    grip.hidden = index === 0;
    sidebar.classList.toggle("ai-open", index !== 0);
    sidebar.scrollTop = index ? 0 : scroll;
    if (index === 1 && !loaded && !busy) request("load");
    else if (index === 1) refreshUsage();
  }
  function showInspector(targetId) {
    if (inspector.hidden) {
      showTab(0);
      sidebar.scrollTop = 0;
    }
    // Scroll only this panel. Keep the canvas, keyboard focus and chat draft intact.
    const target = targetId && $(targetId);
    if (target && inspector.contains(target) && target.getClientRects().length) {
      const header = tabs[0].parentElement;
      sidebar.scrollTop += target.getBoundingClientRect().top - header.getBoundingClientRect().bottom - 8;
    }
  }
  tabs.forEach((tab,i) => {
    tab.onclick = () => showTab(i);
    tab.onkeydown = e => {
      e.stopPropagation();
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const visible=tabs.filter(t=>!t.hidden);
        const offset=visible.indexOf(tab)+(e.key==="ArrowLeft" ? -1 : 1);
        const next=tabs.indexOf(e.key==="Home" ? visible[0] : e.key==="End" ? visible.at(-1) : visible[(offset+visible.length)%visible.length]);
        tabs[next].focus();
        showTab(next);
      }
    };
  });
  function sync() {
    const asking = busy?.action === "ask";
    welcome.hidden = !!messages.length || !!busy || !loaded;
    submit.textContent = asking ? "Stop" : loaded ? "Send" : "Retry";
    submit.disabled = busy ? !asking : loaded && (blocked || !question.value.trim());
    question.disabled = !loaded || !!busy;
    clear.disabled = !!busy || !messages.length;
    save.disabled = !messages.length;
    status.classList.toggle("processing", !!busy);
  }
  function pair(prompt, answer) {
    const text = element("div", answer, "ai-answer");
    output.append(element("div", prompt, "ai-user"), element("strong", "AI Assistance"), text);
    return text;
  }
  function render(follow = true) {
    const offset = log.scrollTop;
    output.replaceChildren();
    for (const message of messages) {
      pair(message.question, message.answer);
      const actions = element("div", "", "ai-links");
      const copy = element("button", "Copy"), txt = element("button", "Download TXT");
      copy.title = "Copy your prompt and this answer";
      txt.title = "Download your prompt and this answer";
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(exchangeText(message)); copy.textContent = "Copied"; }
        catch { copy.textContent = "Use Download TXT"; }
        setTimeout(() => { copy.textContent = "Copy"; }, 2500);
      };
      txt.onclick = () => download(exchangeText(message), "Answer");
      actions.append(copy, txt);
      output.append(actions);
    }
    log.scrollTop = follow ? log.scrollHeight : offset;
  }
  function quota(data) {
    clearTimeout(resetTimer);
    const bar = $("ai-usage"), notice = $("ai-usage-notice");
    bar.max = data?.limit ?? 100;
    bar.value = data?.used ?? 0;
    const full = bar.value === bar.max;
    const warning = !full && bar.position > 0.9;
    bar.dataset.state = full ? "full" : warning ? "warning" : "normal";
    blocked = full || Boolean(data?.shared);
    notice.dataset.blocked = String(blocked);
    notice.textContent = full ? "Daily limit reached. Resets at midnight UTC."
      : blocked ? "Studio’s shared limit was reached. Resets at midnight UTC."
      : warning ? "Nearly full. Resets at midnight UTC." : "";
    notice.hidden = !notice.textContent;
    if (data?.resetInMs) resetTimer = setTimeout(refreshUsage, data.resetInMs + 250);
    sync();
  }
  function post(body, signal) {
    return studioFetch(import.meta.env.BASE_URL + "api/assistance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      signal, cache: "no-store", redirect: "error"
    });
  }
  // Refresh only counters. Never reload the conversation or discard a draft.
  async function refreshUsage() {
    if (!loaded || pane.hidden || document.hidden) return;
    if (busy) {
      clearTimeout(resetTimer);
      resetTimer = setTimeout(refreshUsage, 2000);
      return;
    }
    const version = ++usageVersion;
    try {
      const response = await post({ action: "usage", project }, AbortSignal.timeout(8000));
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (version === usageVersion) quota(data);
    } catch {
      if (version !== usageVersion) return;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(refreshUsage, 60000);
    }
  }
  window.addEventListener("focus", refreshUsage);
  document.addEventListener("visibilitychange", refreshUsage);
  async function request(action) {
    if (busy) return;
    const task = { action, controller: new AbortController(), follow: true };
    busy = task;
    usageVersion++;
    const asking = action === "ask";
    const prompt = question.value.trim();
    const body = { action, project };
    status.textContent = asking ? "Processing…" : action === "load" ? "Loading…" : "Clearing…";
    sync();
    let answer;
    if (asking) {
      body.question = prompt;
      answer = pair(prompt, "");
      question.value = "";
      log.scrollTop = log.scrollHeight;
    }
    try {
      if (asking && $("ai-context").checked) body.context = getContext();
      const response = await post(body, task.controller.signal);
      if (busy !== task) return;
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (busy !== task) return;
        if ([401, 403].includes(response.status)) {
          messages = [];
          loaded = false;
          quota(null);
        } else if (data.limit) quota(data);
        task.error = data.error || "Sign into Studio again, then retry.";
        throw new Error();
      }
      if (!asking) {
        const data = await response.json();
        if (busy !== task) return;
        messages = data.messages;
        loaded = true;
        quota(data);
        status.textContent = action === "clear" ? "Thread cleared" : "Ready";
      } else {
        let pending = "", done = false;
        for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
          if (busy !== task) return;
          const lines = (pending + chunk).split("\n");
          pending = lines.pop();
          for (const line of lines) {
            const event = JSON.parse(line);
            if (event.error) { task.error = event.error; throw new Error(); }
            if (event.limit) quota(event);
            if (event.delta) {
              task.follow = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
              answer.append(event.delta);
              if (task.follow) log.scrollTop = log.scrollHeight;
            }
            if (event.done) done = true;
          }
        }
        if (busy !== task) return;
        if (!done || !answer.textContent) throw new Error();
        messages = [...messages, { question: prompt, answer: answer.textContent }].slice(-20);
        status.textContent = "Done";
      }
    } catch {
      if (busy !== task) return;
      if (asking && loaded) question.value = prompt;
      status.textContent = task.controller.signal.aborted ? "Stopped" :
        task.error || "Could not reach AI Assistance. Check your sign-in and try again.";
    } finally {
      if (busy === task) {
        busy = null;
        sync();
        render(task.follow);
        if (asking && !task.error && question.value) refreshUsage();
        if (asking && !pane.hidden && [document.body, submit].includes(document.activeElement)) question.focus();
      }
    }
  }
  clear.onclick = () => {
    if (confirm("Clear your saved AI conversation for this game?")) request("clear");
  };
  save.onclick = () => download(messages.map(exchangeText).join("\n\n"), "Thread");
  for (const button of welcome.querySelectorAll("button")) {
    button.onclick = () => { question.value = button.textContent; sync(); question.focus(); };
  }
  submit.onclick = () => busy ? busy.controller.abort() : request(loaded ? "ask" : "load");
  question.oninput = sync;
  pane.onkeydown = e => {
    e.stopPropagation();
    if (e.target === question && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!busy && !submit.disabled) request("ask");
    }
  };
  pane.onkeyup = e => e.stopPropagation();
  function switchProject(next) {
    if (project === next) return;
    if (project) drafts.set(project, question.value);
    busy?.controller.abort();
    busy = null;
    project = next;
    loaded = false;
    messages = [];
    question.value = drafts.get(next) ?? "";
    $("ai-context").checked = false;
    status.textContent = "";
    usageVersion++;
    quota(null);
    render();
    // Use the template default on startup and the user's selection on later switches.
    showTab(tabs.findIndex(tab => tab.getAttribute("aria-selected") === "true"));
  }
  if (!hosted) showTab(0);
  return { switchProject, showInspector, refreshCreator };
}
