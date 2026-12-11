import { studioFetch } from "./studio-fetch.js";

export function configureStarterArtwork({ listUrl, refreshPalette, setStatus }) {
  const get = id => document.getElementById("starter-artwork-" + id);
  const dialog = get("dialog"), list = get("list"), status = get("status");
  const all = get("all"), add = get("add"), close = get("close");
  let submitting = false;
  let request = 0;

  function updateSelection() {
    const total = list.childElementCount;
    const count = list.querySelectorAll("input:checked").length;
    all.checked = total > 0 && count === total;
    all.indeterminate = count > 0 && count < total;
    add.disabled = submitting || count === 0;
    add.textContent = count ? `Add selected (${count})` : "Add selected";
  }

  document.getElementById("get-starter-artwork").addEventListener("click", async () => {
    const current = ++request;
    list.replaceChildren();
    get("all-row").hidden = true;
    updateSelection();
    status.textContent = "Checking your palette…";
    dialog.showModal();
    try {
      const response = await studioFetch(listUrl(), { cache: "no-store" });
      const data = await response.json();
      if (!dialog.open || current !== request) return;
      if (!response.ok || !Array.isArray(data.starterArtwork)) throw new Error("Starter artwork is unavailable for this game.");
      for (const row of data.starterArtwork) {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = row.assetId;
        const caption = document.createElement("span");
        caption.textContent = row.name;
        const details = document.createElement("small");
        details.textContent = `${row.file} · ${row.author}`;
        caption.append(details);
        label.append(box, caption);
        list.append(label);
      }
      const count = data.starterArtwork.length;
      get("all-row").hidden = !count;
      status.textContent = count
        ? `Choose from ${count} starter ${count === 1 ? "asset" : "assets"} missing from your palette.`
        : "Your palette contains all the current starter artwork.";
    } catch (error) {
      if (dialog.open && current === request) status.textContent = error.message;
    }
  });

  all.addEventListener("change", () => {
    for (const box of list.querySelectorAll("input")) box.checked = all.checked;
    updateSelection();
  });
  list.addEventListener("change", updateSelection);
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (submitting) event.preventDefault(); });
  add.addEventListener("click", async () => {
    if (submitting || add.disabled) return;
    const assetIds = [...list.querySelectorAll("input:checked")].map(box => box.value);
    submitting = true;
    list.inert = all.disabled = close.disabled = add.disabled = true;
    status.textContent = "Adding artwork to your palette…";
    let saved = false;
    try {
      const response = await studioFetch(import.meta.env.BASE_URL + "api/starters/ostrich/artwork", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assetIds })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not add starter artwork.");
      saved = true;
      await refreshPalette();
      dialog.close();
      setStatus(result.added ? `Added ${result.added} starter ${result.added === 1 ? "asset" : "assets"} to your palette.`
        : "The selected artwork is already in your palette.");
    } catch (error) {
      status.textContent = saved ? "The artwork is saved. Try again to refresh your palette." : error.message;
    } finally {
      submitting = false;
      list.inert = all.disabled = close.disabled = false;
      updateSelection();
    }
  });
}
