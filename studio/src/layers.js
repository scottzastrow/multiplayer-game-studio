export function renderLayers(document, layers, preferences, counts, changed) {
  const list = document.querySelector("#layer-list");
  list.replaceChildren(...layers.map(layer => {
    const prefs = preferences[layer.id];
    const row = document.createElement("div");
    row.className = `layer-row${prefs.locked ? " locked" : ""}${prefs.visible ? "" : " hidden-layer"}`;
    row.dataset.layer = layer.id;
    const name = document.createElement("span");
    name.className = "layer-name";
    name.textContent = `${layer.name}`;
    const count = document.createElement("small");
    count.textContent = String(counts[layer.id]);
    const visible = document.createElement("button");
    visible.type = "button";
    visible.className = `layer-toggle${prefs.visible ? " on" : ""}`;
    visible.dataset.action = "visible";
    visible.setAttribute("aria-pressed", String(prefs.visible));
    visible.setAttribute("aria-label", `${prefs.visible ? "Hide" : "Show"} ${layer.name} layer`);
    visible.title = prefs.visible ? "Visible — click to hide" : "Hidden — click to show";
    visible.textContent = prefs.visible ? "👁" : "◌";
    visible.addEventListener("click", () => {
      prefs.visible = !prefs.visible;
      changed();
    });
    const lock = document.createElement("button");
    lock.type = "button";
    lock.className = `layer-toggle${prefs.locked ? " on" : ""}`;
    lock.dataset.action = "lock";
    lock.setAttribute("aria-pressed", String(prefs.locked));
    lock.setAttribute("aria-label", `${prefs.locked ? "Unlock" : "Lock"} ${layer.name} layer`);
    lock.title = prefs.locked ? "Locked: visible but not selectable — click to unlock" : "Unlocked — click to lock";
    lock.textContent = prefs.locked ? "🔒" : "🔓";
    lock.addEventListener("click", () => {
      prefs.locked = !prefs.locked;
      changed();
    });
    row.append(visible, lock, name, count);
    return row;
  }));
}
