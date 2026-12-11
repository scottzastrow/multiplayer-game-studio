// Hosted Studio shares the Engine session. Finish the editor's save/discard
// decision before revoking it, while the current user can still save.
export function mountLogout({ hasChanges, busy, save, leave }) {
  const button = document.getElementById("studio-logout");
  const dialog = document.getElementById("logout-dialog");
  const message = document.getElementById("logout-message");
  const cancel = document.getElementById("logout-cancel");
  const saveButton = document.getElementById("logout-save");
  const confirm = document.getElementById("logout-confirm");
  let pending = false;

  function choices(text) {
    const dirty = Boolean(hasChanges());
    pending = false;
    cancel.disabled = false;
    saveButton.hidden = !dirty;
    saveButton.disabled = document.getElementById("save").disabled;
    confirm.disabled = false;
    confirm.textContent = dirty ? "Discard and log out" : "Log out";
    message.textContent = text;
    cancel.focus();
  }

  async function finish(saveFirst) {
    if (pending) return;
    pending = true;
    cancel.disabled = confirm.disabled = saveButton.disabled = true;
    if (saveFirst) {
      message.textContent = "Saving changes…";
      try {
        if (!await save() || hasChanges()) {
          choices(document.getElementById("save-error").textContent || "Your changes are still open. Save them before logging out.");
          return;
        }
      } catch {
        choices("Could not save your changes. You can cancel and return to the editor.");
        return;
      }
    }
    message.textContent = "Logging out…";
    try {
      const response = await fetch("/api/v1/auth/logout", {
        method: "POST", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(15000)
      });
      if (response.status !== 204) throw new Error("Logout failed");
    } catch {
      choices("Could not confirm logout. Check your connection and try again.");
      return;
    }
    leave();
  }

  button.hidden = false;
  button.addEventListener("click", () => {
    if (dialog.open) return;
    dialog.showModal();
    if (busy()) {
      dialog.close();
      document.getElementById("status").textContent = "An editor operation is in progress. Log out when it finishes.";
    } else if (hasChanges()) {
      choices("This game has unsaved changes. Save them, discard them, or cancel to stay in Studio.");
    } else {
      finish(false);
    }
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (pending) event.preventDefault(); });
  saveButton.addEventListener("click", () => finish(true));
  confirm.addEventListener("click", () => finish(false));
}
