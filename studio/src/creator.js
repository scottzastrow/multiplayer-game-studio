import { prepareAdjuncts } from "../../engine/artifacts/adjunct-sdk-v1/index.mjs";
import { studioFetch } from "./studio-fetch.js";
const example = {
    declaration: { id: "time-bonus", events: ["tick"], capabilities: ["score.add"],
        settings: { interval: { type: "integer", label: "Seconds between bonuses", min: 1, max: 120, default: 10 } }, values: {} },
    source: `export function onEvent({ event, settings }) {
  const interval = settings.interval * event.ticksPerSecond;
  if (event.tick % interval !== 0) return {};
  return {commands:event.playerIds.map(playerId => ({type:"score.add",playerId,amount:1}))};
}
`
};
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? "" });
function labelled(parent, title, control) {
    const label = node("label", title);
    label.append(control);
    parent.append(label);
    return control;
}
export function mountCreator(pane, inspector, getGame, hosted) {
    const $ = sel => pane.querySelector(sel);
    const panel = node("section");
    panel.id = "adjunct-settings";
    inspector.prepend(panel);
    const status = $(".creator-status"), source = $(".creator-source"), descriptor = $(".creator-declaration");
    const selector = $(".creator-list"), prompt = $(".creator-prompt");
    let identity, selected = "", pending = false, previousItems;
    const notice = msg => { status.textContent = msg; };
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
    function readDraft(item) {
        descriptor.value = JSON.stringify(item.declaration, null, 2);
        loadSource(item.source);
    }
    function refresh(force = false) {
        const game = getGame(), changed = identity !== game?.key;
        if (changed) {
            identity = game?.key;
            selected = "";
            prompt.value = "";
            notice("");
            readDraft(example);
        }
        $(".creator-editor").hidden = !game;
        $(".creator-unavailable").hidden = !!game;
        panel.hidden = !game?.items.length;
        if (!game) {
            previousItems = undefined;
            return;
        }
        if (!changed && !force && previousItems === game.items)
            return;
        previousItems = game.items;
        selector.replaceChildren(new Option("New adjunct", ""), ...game.items.map(({ declaration: d }) => new Option(d.id, d.id)));
        if (!game.items.some(i => i.declaration.id === selected))
            selected = "";
        selector.value = selected;
        $(".creator-remove").disabled = !selected;
        panel.replaceChildren(node("h3", "AI Creator settings"));
        for (const { declaration: d } of game.items) {
            panel.append(node("h4", d.id));
            for (const [key, s] of Object.entries(d.settings)) {
                const value = Object.hasOwn(d.values, key) ? d.values[key] : s.default;
                const input = node(s.type === "choice" || s.type === "ref" ? "select" : "input");
                let parse;
                if (input.tagName === "SELECT") {
                    const choices = s.type === "choice" ? s.options : s.kind === "image" ? game.resources().images :
                        game.resources().zones.map(({ levelId, zoneId }) => ({ levelId, zoneId }));
                    for (const ch of choices)
                        input.add(new Option(typeof ch === "string" ? ch : ch.levelId + " / " + ch.zoneId, JSON.stringify(ch)));
                    input.value = JSON.stringify(value);
                    parse = () => JSON.parse(input.value);
                }
                else if (s.type === "boolean") {
                    input.type = "checkbox";
                    input.checked = value;
                    parse = () => input.checked;
                }
                else {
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
                        const updated = game.items.map(item => item.declaration.id === d.id ?
                            { ...item, declaration: { ...d, values: { ...d.values, [key]: parse() } } } : item);
                        game.apply(updated);
                        if (selected === d.id)
                            readDraft(updated.find(i => i.declaration.id === d.id));
                    }
                    catch (e) {
                        input.setCustomValidity(e.message);
                        input.reportValidity();
                        input.setCustomValidity("");
                    }
                };
            }
        }
    }
    selector.onchange = () => {
        selected = selector.value;
        readDraft(getGame()?.items.find(i => i.declaration.id === selected) ?? example);
        notice("");
        refresh(true);
    };
    $(".creator-file").onchange = async (e) => {
        const file = e.target.files[0], key = identity;
        if (!file)
            return;
        try {
            if (file.size > 8192)
                throw new Error("Choose a .js file of at most 8192 bytes.");
            const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
            if (identity === key) {
                loadSource(text);
                const id = file.name.replace(/\.js$/i, "");
                if (!selected && /^[a-z][a-z0-9-]{0,63}$/.test(id)) {
                    try {
                        const current = JSON.parse(descriptor.value);
                        current.id = id;
                        descriptor.value = JSON.stringify(current, null, 2);
                    }
                    catch { }
                }
                notice("Source loaded. Review the declaration before applying.");
            }
        }
        catch (err) {
            notice(err.message);
        }
        e.target.value = "";
    };
    $(".creator-apply").onclick = () => {
        try {
            const game = getGame(), item = { declaration: JSON.parse(descriptor.value), source: currentSource() };
            if (!game)
                return;
            const items = selected ? game.items.map(old => old.declaration.id === selected ? item : old) : [...game.items, item];
            game.apply(items);
            selected = item.declaration.id;
            refresh(true);
            notice("Applied. Adjust settings in Inspector and use Save Level to keep this version.");
        }
        catch (e) {
            notice(e.message);
        }
    };
    $(".creator-remove").onclick = () => {
        const game = getGame();
        if (!game || !selected)
            return;
        game.apply(game.items.filter(item => item.declaration.id !== selected));
        selected = "";
        readDraft(example);
        refresh(true);
        notice("Removed. Undo restores the adjunct.");
    };
    $(".creator-handoff").onclick = async () => {
        const game = getGame();
        if (!game)
            return;
        try {
            const response = await studioFetch(import.meta.env.BASE_URL + "api/projects/" + encodeURIComponent(game.project) + "/creator-draft", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ document: game.document(), source: currentSource(), declaration: descriptor.value })
            });
            if (!response.ok)
                throw new Error((await response.json()).error);
            const url = URL.createObjectURL(await response.blob()), link = node("a");
            link.href = url;
            link.download = "studio-draft.zip";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            notice("Draft downloaded for handoff. Use Export Game for a playable Engine package.");
        }
        catch (e) {
            notice(e.message);
        }
    };
    const generate = $(".creator-generate");
    $(".creator-provider").hidden = !hosted;
    generate.onclick = async () => {
        const game = getGame(), key = identity;
        if (!game || pending || !prompt.value.trim())
            return;
        generate.disabled = pending = true;
        notice("Generating a draft…");
        try {
            const refs = game.resources();
            const response = await studioFetch(import.meta.env.BASE_URL + "api/assistance", { method: "POST",
                headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", project: game.project, question: prompt.value,
                    references: { images: refs.images.slice(0, 32), zones: refs.zones.slice(0, 32).map(({ levelId, zoneId }) => ({ levelId, zoneId })) } }) });
            const reply = await response.json();
            if (identity !== key)
                return;
            if (!response.ok)
                throw new Error(reply.error || "Draft generation failed.");
            if (reply.gap)
                return notice(reply.gap);
            prepareAdjuncts([reply.draft], "generic-grid", game.resources());
            selected = "";
            refresh(true);
            readDraft(reply.draft);
            notice("Review the draft, then apply it to your game.");
        }
        catch (e) {
            if (identity === key)
                notice(e.message);
        }
        finally {
            generate.disabled = pending = false;
        }
    };
    for (const name of ["keydown", "keyup"])
        pane.addEventListener(name, e => e.stopPropagation());
    refresh(true);
    return refresh;
}
