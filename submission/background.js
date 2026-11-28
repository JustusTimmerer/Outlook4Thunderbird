const action = messenger.messageDisplayAction;
const t = key => messenger.i18n.getMessage(key);
const inspections = new Map();
let themeRevision = 0;

const palette = {
  colors: {
    frame: "#101010", frame_inactive: "#202020", tab_background_text: "#dfdfdd",
    tab_selected: "#303030", tab_text: "#f3f3f1", tab_line: "#58b8fe",
    toolbar: "#262626", toolbar_text: "#f3f3f1", toolbar_bottom_separator: "#484848",
    toolbar_field: "#191919", toolbar_field_text: "#f3f3f1", toolbar_field_border: "#606060",
    sidebar: "#141414", sidebar_text: "#f3f3f1", sidebar_highlight: "#414141",
    sidebar_highlight_text: "#ffffff", sidebar_border: "#454545",
    popup: "#262626", popup_text: "#f3f3f1", popup_border: "#656565",
    popup_highlight: "#414141", popup_highlight_text: "#ffffff", icons_attention: "#58b8fe",
  },
  properties: { color_scheme: "dark" },
};

// Thunderbird uses the global palette in nested folder and reader panes.
// A global update replaces window overrides, so check every open window.
function hasThemeSettings(theme) {
  // getCurrent can return null sections for the built-in System theme.
  return Object.values(theme ?? {}).some(section => section && Object.values(section).some(value => value != null));
}
async function applySystemPalette() {
  const revision = themeRevision;
  const windows = await messenger.windows.getAll({});
  if (!windows.length) return;
  const themes = await Promise.all(windows.map(async win => {
    // A closing window can disappear between enumeration and the theme query.
    try { return await messenger.theme.getCurrent(win.id); }
    catch (error) {
      if (await messenger.windows.get(win.id).catch(() => null)) throw error;
      return null;
    }
  }));
  if (revision === themeRevision && !themes.some(hasThemeSettings)) await messenger.theme.update(palette);
}
messenger.windows.onCreated.addListener(() => applySystemPalette().catch(console.error));
messenger.theme.onUpdated.addListener(({ theme, windowId }) => {
  themeRevision++;
  if (windowId == null && !hasThemeSettings(theme)) return applySystemPalette().catch(console.error);
});
applySystemPalette().catch(console.error);

function showStatus(tabId, title, label, badge) {
  return Promise.all([
    action.setTitle({ tabId, title }),
    action.setLabel({ tabId, label }),
    action.setBadgeText({ tabId, text: badge }),
  ]);
}

async function inspect(tabId, message) {
  const token = Symbol();
  inspections.set(tabId, token);
  try {
    await showStatus(tabId, t("loading"), t("senderDetails"), "");
    if (message === undefined) message = await messenger.messageDisplay.getDisplayedMessage(tabId);
    if (inspections.get(tabId) !== token) return;
    if (!message) {
      await showStatus(tabId, t("openHeader"), t("senderDetails"), "");
      return;
    }
    const data = await senderDetails(message.id);
    if (inspections.get(tabId) !== token) return;
    const warning = data.warnings.length > 0 || Boolean(data.reportedFailure);
    await showStatus(tabId, data.text + "\n\n" + t("openHeader"),
      t(warning ? "checkSender" : "senderDetails"), warning ? "!" : "");
  } catch {
    if (inspections.get(tabId) === token) {
      // A closed tab is also allowed to disappear during the final UI update.
      await showStatus(tabId, t("unavailable"), t("checkUnavailable"), "?").catch(() => {});
    }
  }
}

messenger.tabs.onRemoved.addListener(tabId => inspections.delete(tabId));
messenger.messageDisplay.onMessageDisplayed.addListener((tab, message) => inspect(tab.id, message));
action.onClicked.addListener(async tab => {
  // Resolve the current message again, even when a previous check is pending.
  const message = await messenger.messageDisplay.getDisplayedMessage(tab.id);
  if (message) await openFullHeader(message.id);
});
action.setBadgeBackgroundColor({ color: "#f4cc76" }).catch(console.error);
action.setBadgeTextColor({ color: "#211900" }).catch(console.error);
messenger.tabs.query({}).then(tabs => Promise.all(tabs
  .filter(tab => tab.type === "mail" || tab.type === "messageDisplay")
  .map(tab => inspect(tab.id)))).catch(console.error);
