import { changes, draftRequest, gapBrief, proposedItems, testDraft } from "../extensions/creator-draft.js";
import { studioFetch } from "./studio-fetch.js";
const example = {
  declaration: {
    id: "time-bonus",
    events: ["tick"],
    capabilities: ["score.add"],
    settings: { interval: { type: "integer", label: "Seconds between bonuses", min: 1, max: 120, default: 10 } },
    values: {},
  },
  source: `export function onEvent({ event, settings }) {
  const interval = settings.interval * event.ticksPerSecond;
  if (event.tick % interval !== 0) return {};
  return {commands:event.playerIds.map(playerId => ({type:"score.add",playerId,amount:1}))};
}
`,
};
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? "" });
function labelled(parent, title, control) {
  const label = node("label", title);
  label.append(control);
  parent.append(label);
  return control;
}
function renderSettings(game, panel) {
  panel.replaceChildren(node("h3", "AI Creator settings"));
  for (const { declaration: d } of game.items) {
    panel.append(node("h4", d.id));
    for (const [key, s] of Object.entries(d.settings)) {
      const value = Object.hasOwn(d.values, key) ? d.values[key] : s.default;
      const input = node(s.type === "choice" || s.type === "ref" ? "select" : "input");
      let parse;
      if (input.tagName === "SELECT") {
        const choices =
          s.type === "choice"
            ? s.options
            : s.kind === "image"
              ? game.resources().images
              : game.resources().zones.map(({ levelId, zoneId }) => ({ levelId, zoneId }));
        for (const ch of choices)
          input.add(new Option(typeof ch === "string" ? ch : ch.levelId + " / " + ch.zoneId, JSON.stringify(ch)));
        input.value = JSON.stringify(value);
        parse = () => JSON.parse(input.value);
      } else if (s.type === "boolean") {
        input.type = "checkbox";
        input.checked = value;
        parse = () => input.checked;
      } else {
        input.type = "number";
        input.min = s.min;
        input.max = s.max;
        input.step = 1;
        input.value = value;
        parse = () => input.valueAsNumber;
      }
      labelled(panel, s.label, input);
      input.onchange = () => {
        try {
          const updated = game.items.map((item) =>
            item.declaration.id === d.id
              ? { ...item, declaration: { ...d, values: { ...d.values, [key]: parse() } } }
              : item,
          );
          game.apply(updated);
        } catch (e) {
          input.setCustomValidity(e.message);
          input.reportValidity();
          input.setCustomValidity("");
        }
      };
    }
  }
}

export function mountCreator(pane, inspector, getGame, hosted, download, onQuota) {
  const $ = (sel) => pane.querySelector(sel);
  const panel = node("section");
  panel.id = "adjunct-settings";
  inspector.prepend(panel);
  const status = $(".creator-status"),
    source = $(".creator-source"),
    descriptor = $(".creator-declaration");
  const selector = $(".creator-list"),
    prompt = $(".creator-prompt"),
    generate = $(".creator-generate");
  const result = $(".creator-result"),
    review = $(".creator-review"),
    restore = $(".creator-restore");
  const fix = $(".creator-fix");
  const history = $(".creator-history"),
    brief = $(".creator-brief"),
    reload = $(".creator-reload");
  const fileInput = $(".creator-file"),
    apply = $(".creator-apply"),
    test = $(".creator-test");
  let identity,
    selected = "",
    base,
    previousItems,
    task,
    revision = false,
    conflict = false;
  const versions = [];
  $(".creator-provider").hidden = !hosted;
  function notice(message, warn = false) {
    status.textContent = message;
    status.dataset.warn = String(warn);
  }
  // HTML textareas normalize line endings. Retain the original module bytes
  // when reviewing a file or changing only its declaration.
  let originalSource = "";
  function loadSource(text) {
    source.value = text;
    originalSource = text;
  }
  function currentSource() {
    const displayed = originalSource.replace(/\r\n?/g, "\n");
    if (source.value === displayed) return originalSource;
    return originalSource.includes("\r\n") ? source.value.replace(/\n/g, "\r\n") : source.value;
  }
  const selectedItem = (game) => game.items.find((item) => item.declaration.id === selected);
  const formatted = (item) => JSON.stringify(item.declaration, null, 2);
  function dirty() {
    const item = base ?? example;
    return currentSource() !== item.source || descriptor.value !== formatted(item);
  }
  function current() {
    let declaration;
    try {
      declaration = JSON.parse(descriptor.value);
    } catch {
      throw new Error("Check the JSON in Declaration and settings.");
    }
    return { source: currentSource(), declaration };
  }
  function clearFeedback() {
    result.hidden = review.hidden = brief.hidden = fix.hidden = true;
    fix.onclick = null;
    brief.onclick = null;
    notice("");
  }
  function sync() {
    const busy = !!task;
    generate.textContent = busy ? "Stop" : revision ? "Revise draft" : "Generate draft";
    generate.disabled = !busy && (conflict || !prompt.value.trim());
    $(".creator-label").textContent = revision ? "What should change?" : "Feature request";
    prompt.placeholder = revision
      ? "Make the bonus worth five points…"
      : "Give each player a point every ten seconds…";
    $(".creator-privacy").textContent = revision
      ? "Revise sends this code, settings, up to two previous requests and game context to OpenAI. Remove secrets first."
      : "Sends your request, movement, Attack status and reference IDs to OpenAI. No artwork is sent.";
    selector.disabled = prompt.disabled = source.readOnly = descriptor.readOnly = fileInput.disabled = busy;
    $(".creator-new").disabled = busy;
    $(".creator-handoff").disabled = busy;
    $(".creator-remove").disabled = busy || !selected || conflict;
    test.disabled = apply.disabled = busy || conflict;
    reload.hidden = !conflict;
    restore.hidden = !versions.length || !versions.at(-1).before;
    restore.disabled = busy || conflict;
    history.hidden = !versions.length;
    history.querySelector("div").replaceChildren(...versions.map((v) => node("p", v.question)));
  }
  function readDraft(item) {
    descriptor.value = formatted(item);
    loadSource(item.source);
  }
  function cancel() {
    task?.abort();
    task = undefined;
  }
  function load(game, id = "") {
    cancel();
    selected = id;
    base = selectedItem(game);
    revision = !!base;
    conflict = false;
    versions.length = 0;
    history.open = false;
    prompt.value = "";
    readDraft(base ?? example);
    clearFeedback();
    sync();
  }
  function refresh(force = false) {
    const game = getGame(),
      changed = identity !== game?.key;
    $(".creator-editor").hidden = !game;
    $(".creator-unavailable").hidden = !!game;
    panel.hidden = !game?.items.length;
    if (changed) {
      identity = game?.key;
      load(game ?? { items: [] });
    }
    if (!game) {
      previousItems = undefined;
      panel.replaceChildren();
      return;
    }
    if (!changed && !force && previousItems === game.items) return;
    previousItems = game.items;
    const applied = selectedItem(game);
    if (selected && JSON.stringify(applied) !== JSON.stringify(base)) {
      // Undo and Inspector both change the applied document independently.
      cancel();
      if (dirty()) {
        conflict = true;
        clearFeedback();
        notice(
          "The game changed while you were editing. Download your draft before reloading the applied version.",
          true,
        );
      } else {
        const unsent = prompt.value;
        load(game, applied ? selected : "");
        if (applied) prompt.value = unsent;
        notice("The applied feature changed. The editor has been refreshed.");
      }
    } else if (conflict) {
      conflict = false;
      notice("");
    }
    selector.replaceChildren(
      new Option("New adjunct", ""),
      ...game.items.map(({ declaration: d }) => new Option(d.id, d.id)),
    );
    if (selected && !applied) selector.add(new Option(selected + " (removed)", selected));
    selector.value = selected;
    renderSettings(game, panel);
    sync();
  }
  function switchTo(id) {
    const game = getGame();
    if (!game) return;
    if ((dirty() || prompt.value.trim()) && !confirm("Discard unapplied changes and the unsent request?")) {
      selector.value = selected;
      return;
    }
    load(game, id);
    refresh(true);
  }
  selector.onchange = () => switchTo(selector.value);
  $(".creator-new").onclick = () => switchTo("");
  reload.onclick = () => switchTo(selectedItem(getGame()) ? selected : "");
  function edited() {
    revision = true;
    clearFeedback();
    if (conflict) notice("The applied version changed. Download this draft before reloading.", true);
    sync();
  }
  source.oninput = descriptor.oninput = edited;
  prompt.oninput = () => {
    generate.disabled = conflict || !prompt.value.trim();
  };
  fileInput.onchange = async () => {
    const file = fileInput.files[0],
      key = identity,
      id = selected;
    if (!file) return;
    try {
      if (file.size > 8192) throw new Error("Choose a .js file of at most 8192 bytes.");
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
      if (key !== identity || id !== selected || task) return;
      if (dirty() && !confirm("Replace the JavaScript in this draft?")) return;
      loadSource(text);
      versions.length = 0;
      const name = file.name.replace(/\.js$/i, "");
      if (!selected && /^[a-z][a-z0-9-]{0,63}$/.test(name)) {
        try {
          descriptor.value = JSON.stringify({ ...JSON.parse(descriptor.value), id: name }, null, 2);
        } catch {
          /* Preserve the editable declaration if it is incomplete. */
        }
      }
      edited();
      notice("Loaded locally. Check the declaration before applying.");
    } catch (err) {
      if (key === identity && id === selected) notice(err.message, true);
    } finally {
      fileInput.value = "";
    }
  };
  test.onclick = () => {
    result.hidden = fix.hidden = brief.hidden = true;
    try {
      const game = getGame(),
        item = current();
      proposedItems(game, selected, item);
      result.textContent = testDraft(item, game.resources(), game.attackEnabled);
      result.hidden = false;
      notice("Simulation finished. The game is unchanged.");
    } catch (error) {
      notice(error.message, true);
      // A local test never starts a provider request on its own.
      if (!hosted || !revision) return;
      try {
        current();
      } catch {
        return;
      }
      const hint = "Fix this draft test error and preserve unrelated behavior. " + error.message.slice(0, 400);
      fix.hidden = false;
      fix.onclick = () => {
        const text = [prompt.value.trim(), hint].filter(Boolean).join("\n");
        if (text.length > prompt.maxLength) return notice("Shorten your request to include the test error.", true);
        prompt.value = text;
        sync();
        fix.hidden = true;
        notice("Review the request, then choose Revise draft.");
        prompt.focus();
      };
    }
  };
  apply.onclick = () => {
    const game = getGame();
    if (!game || conflict || task) return;
    try {
      const item = current(),
        items = proposedItems(game, selected, item);
      // Applying refreshes the Inspector synchronously. Mark this change as ours.
      const old = { selected, base };
      base = item;
      selected = item.declaration.id;
      try {
        game.apply(items);
      } catch (error) {
        selected = old.selected;
        base = old.base;
        throw error;
      }
      revision = true;
      readDraft(item);
      clearFeedback();
      refresh(true);
      notice("Applied " + selected + ".js. Adjust settings in Inspector and use Save Level to keep this version.");
    } catch (error) {
      notice(error.message, true);
    }
  };
  $(".creator-remove").onclick = () => {
    const game = getGame();
    if (!game || !selected || (dirty() && !confirm("Remove this adjunct and discard its unapplied changes?"))) return;
    try {
      game.apply(game.items.filter((item) => item.declaration.id !== selected));
      load(game);
      refresh(true);
      notice("Removed. Undo restores the adjunct.");
    } catch (error) {
      notice(error.message, true);
    }
  };
  $(".creator-handoff").onclick = async () => {
    const game = getGame(),
      key = identity;
    if (!game) return;
    try {
      const response = await studioFetch(
        import.meta.env.BASE_URL + "api/projects/" + encodeURIComponent(game.project) + "/creator-draft",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ document: game.document(), source: currentSource(), declaration: descriptor.value }),
        },
      );
      if (!response.ok) throw new Error((await response.json()).error);
      const file = await response.blob();
      if (identity !== key) return;
      const url = URL.createObjectURL(file),
        link = node("a");
      link.href = url;
      link.download = "studio-draft.zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (identity === key) notice("Draft downloaded for handoff. Use Export Game for a playable Engine package.");
    } catch (e) {
      if (identity === key) notice(e.message);
    }
  };
  restore.onclick = () => {
    const previous = versions.at(-1);
    if (!previous?.before || task) return;
    if (
      (prompt.value.trim() ||
        currentSource() !== previous.after.source ||
        descriptor.value !== formatted(previous.after)) &&
      !confirm("Replace your edits with the previous draft?")
    )
      return;
    versions.pop();
    readDraft(previous.before);
    prompt.value = previous.question;
    clearFeedback();
    notice("Previous draft restored. Apply to game to use it.");
    sync();
  };
  generate.onclick = async () => {
    if (task) {
      cancel();
      notice("Stopped. The request may count toward Daily Usage.");
      sync();
      return;
    }
    const game = getGame(),
      question = prompt.value.trim();
    if (!game || conflict || !question) return;
    const controller = new AbortController();
    task = controller;
    clearFeedback();
    sync();
    notice(revision ? "Revising draft…" : "Generating draft…");
    try {
      const before = revision ? current() : undefined;
      const request = draftRequest(
        game,
        question,
        before,
        versions.map((v) => v.question),
      );
      const response = await studioFetch(import.meta.env.BASE_URL + "api/assistance", {
        method: "POST",
        signal: controller.signal,
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const reply = await response.json();
      const active = getGame();
      if (task !== controller || active?.key !== game.key) return;
      if (reply.limit) onQuota(reply);
      if (!response.ok) throw new Error(reply.error || "Draft generation failed.");
      if (reply.gap) {
        notice(reply.gap, true);
        brief.hidden = false;
        brief.onclick = () => download(gapBrief(request, reply.gap), "Creator-API-Request");
        return;
      }
      if (before && before.declaration.id !== reply.draft?.declaration?.id)
        throw new Error("The reply changed the feature ID. Your draft is unchanged.");
      proposedItems(active, selected, reply.draft);
      const summary = changes(before, reply.draft);
      versions.push({ question, before, after: reply.draft });
      if (versions.length > 5) versions.shift();
      readDraft(reply.draft);
      revision = true;
      prompt.value = "";
      review.textContent = summary;
      review.hidden = false;
      notice("Review " + reply.draft.declaration.id + ".js before applying. You can request another change.");
    } catch (error) {
      if (task === controller) notice(error.message, true);
    } finally {
      if (task === controller) {
        task = undefined;
        sync();
      }
    }
  };
  for (const name of ["keydown", "keyup"]) pane.addEventListener(name, (e) => e.stopPropagation());
  refresh(true);
  return refresh;
}
