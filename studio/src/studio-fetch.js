let workspace;

export async function studioFetch(address, options = {}) {
  const headers = new Headers(options.headers);
  if (workspace) headers.set("X-Studio-Workspace", workspace);
  const response = await fetch(address, { ...options, headers });
  const current = response.headers.get("X-Studio-Workspace");
  if (current) {
    if (workspace && workspace !== current) {
      throw new Error("The signed-in account changed. Reopen Studio to switch workspaces.");
    }
    workspace = current;
  }
  return response;
}
