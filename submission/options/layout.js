const applyLayout = document.getElementById("apply-layout");
applyLayout.addEventListener("click", async () => {
  applyLayout.disabled = true;
  const status = document.getElementById("layout-status");
  status.textContent = "";
  try {
    const tabs = await messenger.mailTabs.query({});
    if (!tabs.length) {
      status.textContent = messenger.i18n.getMessage("noMailTabs");
      return;
    }
    let applied = false;
    let failed = false;
    for (const { id } of tabs) {
      try {
        // Layout is global. Reread each tab before changing its folder modes.
        const tab = await messenger.mailTabs.get(id);
        const modes = [...new Set(["favorite", "all", ...tab.folderModesEnabled])];
        const changes = {};
        if (tab.layout !== "vertical") changes.layout = "vertical";
        if (modes.join() !== tab.folderModesEnabled.join()) changes.folderModesEnabled = modes;
        if (Object.keys(changes).length) await messenger.mailTabs.update(id, changes);
        applied = true;
      } catch {
        if (await messenger.tabs.get(id).catch(() => null)) failed = true;
      }
    }
    const result = failed ? "layoutFailed" : applied ? "layoutSaved" : "noMailTabs";
    status.textContent = messenger.i18n.getMessage(result);
  } catch {
    status.textContent = messenger.i18n.getMessage("layoutFailed");
  } finally {
    applyLayout.disabled = false;
  }
});
