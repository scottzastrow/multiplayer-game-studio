// Enhance the existing select. Its value, eligibility and change event still belong to Tile Paint.
export function attachTilePicker(field, menu, thumbnail) {
  const label = field.labels[0];
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "tile-trigger";
  trigger.id = field.id + "-picker";
  trigger.popoverTargetElement = menu;
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-labelledby", label.id + " " + trigger.id);
  field.after(trigger);
  label.htmlFor = trigger.id;
  field.hidden = true;

  function render(button, option) {
    const title = document.createElement("span");
    title.textContent = option.label;
    button.replaceChildren(title);
    button.title = option.label;
    if (!option.value) return;
    const image = thumbnail(option.value, 44);
    image.setAttribute("aria-hidden", "true");
    const details = document.createElement("small");
    details.textContent = option.dataset.details;
    title.append(details);
    button.prepend(image);
    button.title += " · " + details.textContent;
  }

  let lastOption;
  field.refreshPicker = () => {
    trigger.disabled = field.disabled;
    const option = field.selectedOptions[0];
    if (option !== lastOption) {
      render(trigger, option);
      lastOption = option;
    }
    if (trigger.disabled) dismiss();
  };

  let search = "", lastKey = 0;
  menu.addEventListener("beforetoggle", event => {
    if (event.newState !== "open") return;
    search = "";
    menu.replaceChildren(...Array.from(field.options, option => {
      const item = document.createElement("button");
      item.type = "button";
      item.value = option.value;
      item.tabIndex = -1;
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(option.selected));
      render(item, option);
      return item;
    }));
    const rect = trigger.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = below < 300 && rect.top > below;
    menu.style.maxHeight = Math.min(380, (above ? rect.top : below) - 12) + "px";
    menu.style.right = Math.max(8, Math.min(innerWidth - rect.right, innerWidth - 368)) + "px";
    menu.style.top = above ? "auto" : rect.bottom + 4 + "px";
    menu.style.bottom = above ? innerHeight - rect.top + 4 + "px" : "auto";
  });
  menu.addEventListener("toggle", event => {
    if (event.newState === "open") {
      menu.children[field.selectedIndex].focus();
    } else {
      menu.replaceChildren();
    }
  });
  menu.addEventListener("click", event => {
    const item = event.target.closest("button");
    if (!item) return;
    menu.hidePopover();
    field.value = item.value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    trigger.focus({ preventScroll: true });
  });
  trigger.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!menu.matches(":popover-open")) trigger.click();
    }
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Tab") {
      menu.hidePopover();
      trigger.focus({ preventScroll: true });
      return;
    }
    const items = Array.from(menu.children);
    const current = items.indexOf(event.target);
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "ArrowDown") next = (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = (current + items.length - 1) % items.length;
    else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      search = (event.timeStamp - lastKey < 700 ? search : "") + event.key.toLowerCase();
      lastKey = event.timeStamp;
      next = items.findIndex(item => item.value && item.textContent.toLowerCase().startsWith(search));
    } else return;
    event.preventDefault();
    items[next]?.focus();
  });
  function dismiss() { if (menu.matches(":popover-open")) menu.hidePopover(); }
  window.addEventListener("resize", dismiss);
  field.closest("#tool-settings").addEventListener("scroll", dismiss);
}
