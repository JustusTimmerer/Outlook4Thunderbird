const { ExtensionCommon } = ChromeUtils.importESModule("resource://gre/modules/ExtensionCommon.sys.mjs");
const { ExtensionSupport } = ChromeUtils.importESModule("resource:///modules/ExtensionSupport.sys.mjs");
const { getState, storeState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
const { getDefaultItemIdsForSpace } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");

const MAIN = "chrome://messenger/content/messenger.xhtml";
const MESSAGE_WINDOW = "chrome://messenger/content/messageWindow.xhtml";
const BACKUP = "extensions.classic-mail.originalSettings";
// mailTabs.update() persists these values. Its background page is already gone
// on disable, and there may be no mail window on quit. Keep the exact native
// originals (including an unset pref) for that synchronous teardown only.
const LAYOUT = "mail.pane_config.dynamic";
const CARD_VIEW = "mail.threadpane.listview";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const treeValue = key => Services.xulStore.getValue(MAIN, "folderTree", key);
const savedInt = key => Services.prefs.prefHasUserValue(key) ? Services.prefs.getIntPref(key) : null;
const saveState = state => Services.prefs.setStringPref(BACKUP, JSON.stringify(state));
const storedFolderModes = value => value ? value.split(",") : ["all"];

function readSettings() {
  const strings = value => Array.isArray(value) && value.every(item => typeof item === "string");
  const integerPref = value => value === null || Number.isInteger(value);
  try {
    if (!Services.prefs.prefHasUserValue(BACKUP)) return {};
    const state = JSON.parse(Services.prefs.getStringPref(BACKUP));
    if (state && typeof state === "object" && !Array.isArray(state) &&
        (state.skip === undefined || strings(state.skip))) {
      if (Object.keys(state).every(key => key === "skip")) return state;
      if (state.prefs && integerPref(state.prefs[LAYOUT]) && integerPref(state.prefs[CARD_VIEW]) &&
          (!("mail.threadpane.cardsview.rowcount" in state.prefs) || integerPref(state.prefs["mail.threadpane.cardsview.rowcount"])) &&
          (state.layoutRequested === undefined || typeof state.layoutRequested === "boolean") &&
          typeof state.modes === "string" && typeof state.compact === "string" &&
          typeof state.applyCompact === "boolean" && (state.toolbar === null || strings(state.toolbar)) &&
          strings(state.appliedToolbar) && (state.appliedModes === null || strings(state.appliedModes))) return state;
    }
  } catch {
    // Do not overwrite the only record of the user's original settings.
  }
  console.warn("Classic Mail could not read its settings backup. Native layout preferences will be left alone.");
  return null;
}

function restoreInt(key, original) {
  if (original === null) Services.prefs.clearUserPref(key);
  else Services.prefs.setIntPref(key, original);
}

function restoreTreeValue(key, original) {
  if (original) Services.xulStore.setValue(MAIN, "folderTree", key, original);
  else Services.xulStore.removeValue(MAIN, "folderTree", key);
}

function installDefaults(state) {
  state.skip ??= [];
  if (state.prefs) {
    // A previous session ended before cleanup, or 0.1.0 left its snapshot.
    const legacyRowCount = "mail.threadpane.cardsview.rowcount";
    if (legacyRowCount in state.prefs) {
      if (Services.prefs.getIntPref(legacyRowCount) === 3) restoreInt(legacyRowCount, state.prefs[legacyRowCount]);
      delete state.prefs[legacyRowCount];
      state.layoutRequested = true;
    }
    if (state.layoutRequested && Services.prefs.getIntPref(LAYOUT) !== 2) state.skip.push("layout");
    if (state.appliedModes && treeValue("mode") !== state.appliedModes.join(",")) state.skip.push("modes");
    state.skip = [...new Set(state.skip)];
    saveState(state);
    return state;
  }

  const toolbar = getState();
  const buttons = ["write-message", "get-messages"];
  const items = toolbar.mail ?? getDefaultItemIdsForSpace("mail");
  const modes = treeValue("mode");
  Object.assign(state, {
    prefs: { [LAYOUT]: savedInt(LAYOUT), [CARD_VIEW]: savedInt(CARD_VIEW) },
    layoutRequested: false,
    modes, appliedModes: null,
    compact: treeValue("compact"),
    applyCompact: !state.skip.includes("compact") &&
      modes.split(",").every(mode => ["", "all", "favorite"].includes(mode)),
    toolbar: toolbar.mail ?? null,
    appliedToolbar: [...buttons, ...items.filter(id => !buttons.includes(id))],
  });
  saveState(state);
  if (!state.skip.includes("cards")) Services.prefs.setIntPref(CARD_VIEW, 0);
  if (state.applyCompact) Services.xulStore.setValue(MAIN, "folderTree", "compact", "true");
  if (!state.skip.includes("toolbar")) storeState({ ...toolbar, mail: state.appliedToolbar });
  return state;
}

function restoreDefaults(state, paneModes, panes, quitting, keepChoices) {
  const skip = new Set(state.skip);
  if (state.layoutRequested && !skip.has("layout")) {
    if (Services.prefs.getIntPref(LAYOUT) === 2) restoreInt(LAYOUT, state.prefs[LAYOUT]);
    else skip.add("layout");
  }
  if (!skip.has("cards")) {
    if (Services.prefs.getIntPref(CARD_VIEW) === 0) restoreInt(CARD_VIEW, state.prefs[CARD_VIEW]);
    else skip.add("cards");
  }
  const toolbar = getState();
  if (!skip.has("toolbar")) {
    if (same(toolbar.mail, state.appliedToolbar)) {
      if (state.toolbar === null) delete toolbar.mail;
      else toolbar.mail = state.toolbar;
      storeState(toolbar);
    } else {
      skip.add("toolbar");
    }
  }

  const currentModes = treeValue("mode");
  const restoreModes = state.appliedModes && !skip.has("modes") && currentModes === state.appliedModes.join(",");
  const restoreCompact = state.applyCompact && treeValue("compact") === "true";
  if (state.appliedModes && !restoreModes) skip.add("modes");
  if (state.applyCompact && !restoreCompact) skip.add("compact");
  // Every native tab's setter also writes the shared XUL store. Put the saved
  // global value back last, including when an open tab had a different order.
  if (!quitting) {
    for (const win of panes) {
      if (!win.folderPane) continue;
      if (restoreCompact) win.folderPane.isCompact = state.compact === "true";
      const entry = paneModes.get(win);
      const applied = entry?.applied ?? state.appliedModes;
      const original = entry?.original ?? storedFolderModes(state.modes);
      if (!state.skip.includes("modes") && applied && !same(applied, original) && same(win.folderPane.activeModes, applied)) {
        win.folderPane.activeModes = original;
      }
    }
  }
  if (state.appliedModes) restoreTreeValue("mode", restoreModes ? state.modes : currentModes);
  if (restoreCompact) restoreTreeValue("compact", state.compact);
  // An incompatible next version cannot call us. Leave only the user's own
  // settings on disk, and remember any choices to respect on a compatible run.
  if (keepChoices && skip.size) saveState({ skip: [...skip] });
  else Services.prefs.clearUserPref(BACKUP);
}

const GROUP_HEADER = 0x20000000; // MSG_VIEW_FLAG_DUMMY.

function applyDefaultDateGrouping(win, wrapper) {
  const folder = wrapper.displayedFolder;
  const key = "outlookClassicDateGrouping";
  // Record the default once per folder so later choices in Thunderbird's
  // sort menu survive reopening the folder and restarting the app.
  if (folder.getStringProperty(key) === "true") return;
  if (!wrapper.showGroupedBySort) {
    win.sortController.groupBySort();
    win.goDoCommand("cmd_expandAllThreads");
  }
  folder.setStringProperty(key, "true");
}

function observeDateSettings(update) {
  const topics = ["intl:app-locales-changed", "intl:system-locales-changed"];
  const prefs = ["intl.date_time.", "intl.regional_prefs."];
  let active = true, scheduled = false;
  const changed = () => {
    if (scheduled) return;
    scheduled = true;
    // The native formatter also observes these preferences. Let it discard
    // its cached pattern before constructing the formatter for the new value.
    Services.tm.dispatchToMainThread(() => {
      scheduled = false;
      if (active) update();
    });
  };
  for (const topic of topics) Services.obs.addObserver(changed, topic);
  for (const pref of prefs) Services.prefs.addObserver(pref, changed);
  return () => {
    active = false;
    for (const topic of topics) Services.obs.removeObserver(changed, topic);
    for (const pref of prefs) Services.prefs.removeObserver(pref, changed);
  };
}

// Thunderbird 161 virtualizes the message list in equal-height slots. Its
// date buckets are few, even in a large folder. Account for their shorter
// rows in the two spacers and in the tree's index-based navigation.
class DateGroupRows {
  constructor(tree) {
    this.tree = tree;
    this.headers = [];
    this.undo = [];
    const replace = (object, name, method) => {
      const own = Object.getOwnPropertyDescriptor(object, name);
      const original = object[name];
      const wrapped = (...args) => {
        if (!this.view || tree.view !== this.view) return original.apply(object, args);
        // Expansion, filtering and new mail can change the row count before
        // the next paint. Navigation in that same event needs the new offsets.
        if (this.rowCount !== this.view.rowCount) this.readHeaders(this.view);
        return method(...args);
      };
      object[name] = wrapped;
      this.undo.push(() => {
        if (object[name] !== wrapped) return;
        if (own) Object.defineProperty(object, name, own);
        else delete object[name];
      });
    };
    const { spacerTop, spacerBottom } = tree.table;
    const setTop = spacerTop.setHeight.bind(spacerTop);
    const setBottom = spacerBottom.setHeight.bind(spacerBottom);
    replace(spacerTop, "setHeight", pixels => setTop(this.offset(pixels / this.cardHeight)));
    replace(spacerBottom, "setHeight", pixels => {
      const end = this.view.rowCount;
      setBottom(Math.max(0, this.offset(end) - this.offset(end - pixels / this.cardHeight)));
    });
    replace(tree, "getFirstVisibleIndex", () => this.indexAt(tree.scrollTop));
    replace(tree, "getLastVisibleIndex", () => {
      // clientHeight rounds to a whole CSS pixel. Include the fractional
      // part of the scrollport when the last card is only partly visible.
      const height = tree.clientHeight + (tree.getBoundingClientRect().height - tree.offsetHeight);
      return this.indexAt(tree.scrollTop + height - 0.01);
    });
    replace(tree, "_calculateVisibleRowCount", () => tree.clientHeight
      ? tree.getLastVisibleIndex() - tree.getFirstVisibleIndex() + 1 : 0);
    replace(tree, "scrollToIndex", (index, instant = false) => {
      if (!this.view.rowCount) return tree.scrollTo({ top: 0, behavior: "instant" });
      if (index < 0 || index >= this.view.rowCount) return;
      const top = this.offset(index);
      const bottom = this.offset(index + 1);
      const here = tree.scrollTop;
      const target = top < here ? top : Math.max(here, bottom - tree.clientHeight);
      tree.scrollTo({ top: target, behavior: instant ? "instant" : "auto" });
    });
    replace(tree, "scrollExpandedRowIntoView", (index, added, retry, first = index) => {
      const last = Math.min(first + added + 1, this.view.rowCount);
      const bottom = this.offset(last);
      if (bottom > tree.scrollTop + tree.clientHeight) {
        const top = Math.min(this.offset(index), bottom - tree.clientHeight);
        if (retry) tree.scrollTo({ top: 0, behavior: "instant" });
        tree.scrollTo({ top, behavior: "auto" });
      }
    });
  }

  offset(index) {
    let top = index * this.cardHeight;
    for (const header of this.headers) {
      if (header >= index) break;
      top -= this.cardHeight - this.groupHeight;
    }
    return top;
  }

  indexAt(y) {
    for (const header of this.headers) {
      const top = header * this.cardHeight;
      if (y < top) break;
      if (y < top + this.groupHeight) return header;
      y += this.cardHeight - this.groupHeight;
    }
    return Math.max(0, Math.min(this.view.rowCount - 1, Math.floor(y / this.cardHeight)));
  }

  readHeaders(view) {
    const headers = [];
    this.rowCount = view.rowCount;
    // An expanded date thread includes its own header in numChildren. Skip
    // straight to the next bucket without enumerating messages or their bodies.
    for (let i = 0; i < this.rowCount;) {
      if (!(view.getFlagsAt(i) & GROUP_HEADER)) break;
      headers.push(i);
      i += view.isContainerOpen(i) ? Math.max(1, view.getThreadContainingIndex(i).numChildren) : 1;
    }
    this.headers = headers;
  }

  update(view, cardHeight, groupHeight) {
    this.view = view;
    this.readHeaders(view);
    this.cardHeight = cardHeight;
    this.groupHeight = groupHeight;
    const tree = this.tree;
    tree.setAttribute("data-classic-date-groups", "");
    tree.style.setProperty("--classic-date-height", groupHeight + "px");
    // Native buffer calculations divide scrollTop by the regular card height.
    // Include the space saved by the headers so a jump paints every visible
    // row immediately. Exposed scroll offsets are still real device-independent pixels.
    tree._height = tree.clientHeight && tree.clientHeight + this.headers.length * (cardHeight - groupHeight);
    const { body, spacerTop, spacerBottom } = tree.table;
    spacerTop.setHeight((body.firstElementChild?.index ?? 0) * cardHeight);
    spacerBottom.setHeight((view.rowCount - 1 - (body.lastElementChild?.index ?? -1)) * cardHeight);
  }

  close() {
    for (const undo of this.undo) undo();
    this.tree.removeAttribute("data-classic-date-groups");
    this.tree.style.removeProperty("--classic-date-height");
    this.tree._height = this.tree.clientHeight;
  }
}

// The tree virtualizes its rows. Reconcile visible cards against the current DB
// view after native row fills, scrolling, folder switches and viewport changes.
// A late read only populates the cache. It never holds or writes an old row.
class Cards {
  constructor(win, extension, request) {
    this.win = win;
    this.tree = win.threadTree;
    this.manager = extension.messageManager;
    this.request = request;
    this.ids = new WeakMap();
    this.senderNames = new Map();
    this.changedSenders = new WeakMap();
    this.cache = new Map();
    this.pending = new Set();
    this.checkedGrouping = new WeakSet();
    this.frame = 0;
    this.closed = false;
    this.cardClass = win.customElements.get("thread-card");
    this.observer = new win.MutationObserver(changes => {
      if (changes.some(change => !change.target.classList?.contains("classic-excerpt"))) {
        this.schedule();
      }
    });
    this.observer.observe(this.tree, {
      subtree: true, childList: true, attributes: true, attributeFilter: ["data-properties", "rows"],
    });
    this.resize = new win.ResizeObserver(this.schedule);
    this.resize.observe(this.tree);
    this.tree.addEventListener("scroll", this.schedule, { passive: true });
    this.tree.addEventListener("rowcountchange", this.schedule);
    win.document.addEventListener("visibilitychange", this.schedule);
    win.addEventListener("folderURIChanged", this.schedule);
    win.addEventListener("online", this.retry);
    this.schedule();
  }

  schedule = () => {
    if (!this.closed && !this.frame) {
      this.frame = this.win.requestAnimationFrame(() => {
        this.frame = 0;
        this.render();
      });
    }
  };

  retry = () => {
    for (const [id, entry] of this.cache) {
      if (entry.expires) this.cache.delete(id);
    }
    this.schedule();
  };

  async formatSender(sender) {
    const address = sender?.title;
    if (!address?.includes("<") || sender.textContent !== address) return;
    if (!this.senderNames.has(address)) {
      // One lookup per formatted address. A recycled row will use the name
      // matching its current title on the next render.
      this.senderNames.set(address, null);
      const name = await this.request({ formattedSender: address }).catch(() => null);
      if (this.closed) return;
      this.senderNames.set(address, name || address);
      if (this.senderNames.size > 256) this.senderNames.delete(this.senderNames.keys().next().value);
      this.schedule();
    } else {
      const name = this.senderNames.get(address);
      if (name && name !== address) {
        this.changedSenders.set(sender, { address, name });
        sender.textContent = name;
      }
    }
  }

  render() {
    const { win, tree } = this;
    const { byDate, byReceived } = Ci.nsMsgViewSortType;
    const cardView = tree.getAttribute("rows") === "thread-card";
    const wrapper = win.gViewWrapper;
    const sort = win.gDBView?.sortType;
    const dateSort = sort === byDate || sort === byReceived;
    if (cardView && dateSort && !win.document.hidden && wrapper?.displayedFolder && !this.checkedGrouping.has(wrapper)) {
      this.checkedGrouping.add(wrapper);
      try {
        applyDefaultDateGrouping(win, wrapper);
      } catch (error) {
        Cu.reportError(error);
      }
    }
    const view = win.gDBView; // Grouping can replace the native view.
    const groupedDates = view && cardView && dateSort && wrapper?.showGroupedBySort;
    if (this.groups && !groupedDates) {
      this.groups.close();
      this.groups = null;
      tree.reset();
    }
    if (!view || win.document.hidden || !cardView) return;
    const bounds = tree.getBoundingClientRect();
    if (!bounds.height || !bounds.width) return;
    // The same metric drives both visible rows and the virtual scroll spacers.
    const fontSize = parseFloat(win.getComputedStyle(win.document.documentElement).fontSize);
    const compact = tree.classList.contains("cards-row-compact");
    const height = compact ? Math.max(54, Math.ceil(fontSize * 3.65)) : Math.max(69, Math.ceil(fontSize * 4.7));
    if (groupedDates) {
      this.groups ??= new DateGroupRows(tree);
      this.groups.update(view, height, Math.max(24, Math.round(fontSize * 1.6)));
    }
    if (this.cardClass.ROW_HEIGHT !== height) {
      this.cardClass.ROW_HEIGHT = height;
      tree.reset();
      return;
    }
    for (const row of tree.querySelectorAll("tr.card-layout")) {
      if (row.view !== view || !Number.isInteger(row.index) || row.index < 0 || row.index >= view.rowCount || !row.dataset.properties) continue;
      const box = row.getBoundingClientRect();
      if (box.bottom <= bounds.top || box.top >= bounds.bottom) continue;
      const card = row.querySelector(".card-container");
      if (!card?.lastElementChild) continue;
      let excerpt = card.querySelector(".classic-excerpt");
      if (view.getFlagsAt(row.index) & GROUP_HEADER) {
        excerpt?.remove();
        continue;
      }
      const header = view.getMsgHdrAt(row.index);
      if (!header) continue;
      this.formatSender(row.senderLine);
      if (compact) {
        excerpt?.remove();
        continue;
      }
      let id = this.ids.get(header);
      if (id === undefined) {
        id = this.manager.convert(header, { skipFolder: true }).id;
        this.ids.set(header, id);
      }
      if (!excerpt) {
        excerpt = win.document.createElement("span");
        excerpt.className = "classic-excerpt";
        excerpt.dir = "auto";
        card.lastElementChild.append(excerpt);
      }
      const entry = this.cache.get(id);
      const text = entry?.text ?? "";
      if (excerpt.textContent !== text) excerpt.textContent = text;
      if (!(header.flags & Ci.nsMsgMessageFlags.Partial) &&
          (!entry || entry.expires && entry.expires <= Date.now()) &&
          this.pending.size < 3 && !this.pending.has(id)) {
        this.fetch(id);
      }
    }
  }

  async fetch(id) {
    this.pending.add(id);
    let result;
    try {
      result = await this.request({ messageId: id });
    } catch {
      // The extension context or folder can disappear while a read is pending.
    }
    this.pending.delete(id);
    if (this.closed) return;
    const ok = typeof result === "string";
    this.cache.set(id, { text: ok ? result : "", expires: ok ? 0 : Date.now() + 60000 });
    if (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
    this.schedule();
  }

  close(unloading) {
    this.closed = true;
    this.observer.disconnect();
    this.resize.disconnect();
    this.win.cancelAnimationFrame(this.frame);
    this.tree.removeEventListener("scroll", this.schedule);
    this.tree.removeEventListener("rowcountchange", this.schedule);
    this.win.document.removeEventListener("visibilitychange", this.schedule);
    this.win.removeEventListener("folderURIChanged", this.schedule);
    this.win.removeEventListener("online", this.retry);
    for (const el of this.tree.querySelectorAll(".classic-excerpt")) el.remove();
    for (const el of this.tree.querySelectorAll(".sender[title]")) {
      const change = this.changedSenders.get(el);
      if (change && el.title === change.address && el.textContent === change.name) el.textContent = change.address;
    }
    this.cache.clear();
    this.pending.clear();
    this.senderNames.clear();
    this.groups?.close();
    if (!unloading) this.win.threadPane.updateThreadItemSize();
  }
}

function addSheet(win, uri) {
  const utils = win.windowUtils;
  utils.loadSheetUsingURIString(uri, utils.AUTHOR_SHEET);
  return () => utils.removeSheetUsingURIString(uri, utils.AUTHOR_SHEET);
}

function attachFolderSearch(win, extension) {
  const doc = win.document;
  const tabmail = doc.getElementById("tabmail");
  const toolbar = doc.getElementById("unifiedToolbar");
  const field = doc.createElementNS("http://www.w3.org/1999/xhtml", "input");
  field.id = "classic-folder-search";
  field.type = "search";
  field.placeholder = extension.localizeMessage("filterCurrentView");
  field.setAttribute("aria-label", field.placeholder);

  let pane;
  let paneListeners;
  const nativeField = () => pane?.document.getElementById("qfb-qs-textbox");
  function reflectText() {
    field.value = pane?.quickFilterBar?.filterer.visible ? nativeField()?.value ?? "" : "";
  }
  function refresh() {
    const about3Pane = tabmail.currentAbout3Pane;
    const current = about3Pane?.document.documentURI === "about:3pane" ? about3Pane : null;
    if (pane !== current) {
      paneListeners?.abort();
      pane = current;
      if (pane) {
        paneListeners = new win.AbortController();
        const options = { signal: paneListeners.signal, capture: true };
        pane.addEventListener("folderURIChanged", refresh, options);
        pane.addEventListener("qfbtoggle", reflectText, options);
        pane.addEventListener("autocomplete", event => {
          if (event.target === nativeField()) reflectText();
        }, options);
      }
    }
    const globalSearch = toolbar.querySelector("#unifiedToolbarContent global-search-bar");
    if (globalSearch && pane?.gViewWrapper?.search && nativeField()?.shadowRoot) {
      if (field.nextElementSibling !== globalSearch) globalSearch.before(field);
      reflectText();
    } else {
      field.remove();
    }
  }

  function applyText() {
    const value = field.value;
    const bar = pane.quickFilterBar;
    if (!bar.filterer.visible) bar._showFilterBar(true, true); // Keep keyboard focus here.
    // Let Thunderbird debounce the search and use its selected text predicates.
    if (nativeField().overrideSearchTerm(value)) {
      // Opening the bar can finish a previous view refresh before the debounce.
      // Keep that refresh from reflecting an empty filter back into both fields.
      bar.filterer.filterValues.text.text = value || null;
    }
    field.value = value;
  }
  field.addEventListener("input", applyText);
  field.addEventListener("keydown", event => {
    if (event.key === "Escape" && field.value) {
      field.value = "";
      applyText();
      event.preventDefault();
      event.stopPropagation();
    }
  });
  const listeners = new win.AbortController();
  const options = { signal: listeners.signal, capture: true };
  doc.getElementById("key_quickSearchFocus").addEventListener("command", event => {
    if (field.getClientRects().length && !tabmail.globalOverlay) {
      event.stopImmediatePropagation();
      event.preventDefault();
      field.focus();
      field.select();
    }
  }, options);
  tabmail.tabContainer.addEventListener("TabSelect", refresh, options);
  win.addEventListener("DOMContentLoaded", event => {
    if (event.target.documentURI === "about:3pane") refresh();
  }, options);
  // Toolbar customization can replace the search widget while a folder is open.
  const toolbarObserver = new win.MutationObserver(refresh);
  toolbarObserver.observe(toolbar, { childList: true, subtree: true });
  refresh();
  return () => {
    toolbarObserver.disconnect();
    listeners.abort();
    paneListeners?.abort();
    field.remove();
  };
}

function attachReader(win, extension, request) {
  const doc = win.document;
  const header = doc.getElementById("messageHeader");
  const fromBox = doc.getElementById("expandedfromBox");
  const make = tag => doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
  const label = (key, args) => extension.localizeMessage(key, args);
  const darkToggle = doc.getElementById("darkReaderToggle");
  const togglePosition = doc.createComment("Original dark reader switch position");
  darkToggle.replaceWith(togglePosition);
  // Keep the checkbox outside the XUL toolbar's arrow-key and Space handlers.
  doc.getElementById("header-view-toolbar").before(darkToggle);
  const nativeDate = doc.getElementById("dateLabel");
  const date = make("time");
  date.className = "classic-message-date";
  function updateDate() {
    // Thunderbird keeps the previous datetime attribute when it hides an invalid date.
    const timestamp = nativeDate.hidden ? NaN : Date.parse(nativeDate.dateTime);
    if (!Number.isFinite(timestamp)) {
      date.hidden = true;
      date.removeAttribute("datetime");
      date.textContent = "";
      return;
    }
    date.dateTime = nativeDate.dateTime;
    date.textContent = new Services.intl.DateTimeFormat(undefined, {
      dateStyle: "full", timeStyle: "short",
    }).format(timestamp);
    date.hidden = false;
  }
  const dateObserver = new win.MutationObserver(updateDate);
  const stopObservingDates = observeDateSettings(updateDate);
  dateObserver.observe(nativeDate, { attributes: true, attributeFilter: ["datetime", "hidden"] });
  updateDate();
  const avatar = make("button");
  avatar.type = "button";
  avatar.className = "classic-sender-avatar";
  avatar.setAttribute("aria-label", label("senderDetails") + " · " + label("openHeader"));
  const warning = make("button");
  warning.type = "button";
  warning.className = "classic-sender-warning";
  warning.hidden = true;
  const tip = make("div");
  tip.id = "classic-sender-tooltip";
  tip.setAttribute("popover", "manual");
  tip.setAttribute("role", "tooltip");
  const tipText = make("div");
  const tipAction = make("strong");
  tipAction.textContent = label("openHeader");
  tip.append(tipText, " ", tipAction);
  header.append(avatar, date, warning);
  doc.body.append(tip);
  header.setAttribute("data-classic-reader", "");
  let sequence = 0, message = null, messageId = null, timer = 0, anchor = null;
  const closeTip = () => {
    anchor = null;
    if (tip.matches(":popover-open")) tip.hidePopover();
  };
  const hideSoon = () => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      if (![avatar, warning, tip].some(el => el.matches(":hover, :focus-visible")) &&
          !fromBox.matches(":hover, :focus-within")) closeTip();
    }, 150);
  };
  const positionTip = () => {
    if (!anchor || !tip.matches(":popover-open")) return;
    const box = anchor.getBoundingClientRect();
    const rect = tip.getBoundingClientRect();
    tip.style.left = Math.max(4, Math.min(box.left, win.innerWidth - rect.width - 6)) + "px";
    const y = box.bottom + 4 + rect.height <= win.innerHeight ? box.bottom + 4 : box.top - rect.height - 4;
    tip.style.top = Math.max(4, Math.min(y, win.innerHeight - rect.height - 4)) + "px";
  };
  const tipResize = new win.ResizeObserver(positionTip);
  tipResize.observe(tip);
  const showTip = event => {
    win.clearTimeout(timer);
    if (!message || win.gMessage !== message) return;
    anchor = event.currentTarget;
    tip.showPopover();
    positionTip();
  };
  const open = () => {
    closeTip();
    if (messageId !== null && win.gMessage === message) request(messageId, "open").catch(Cu.reportError);
  };
  for (const button of [avatar, warning]) {
    button.setAttribute("aria-describedby", tip.id);
    button.addEventListener("mouseenter", showTip);
    button.addEventListener("focus", showTip);
    button.addEventListener("mouseleave", hideSoon);
    button.addEventListener("blur", hideSoon);
    button.addEventListener("click", open);
  }
  const listeners = new win.AbortController();
  const options = { signal: listeners.signal };
  fromBox.addEventListener("mouseenter", showTip, options);
  fromBox.addEventListener("focusin", showTip, options);
  fromBox.addEventListener("mouseleave", hideSoon, options);
  fromBox.addEventListener("focusout", hideSoon, options);
  fromBox.addEventListener("click", closeTip, options); // Keep the native contact menu.
  tip.addEventListener("mouseleave", hideSoon);
  tip.addEventListener("click", open);
  const keydown = e => { if (e.key === "Escape") closeTip(); };
  win.addEventListener("keydown", keydown);

  const clear = () => {
    ++sequence;
    message = messageId = null;
    avatar.replaceChildren();
    warning.hidden = true;
    warning.textContent = "";
    tipText.textContent = label("loading");
    closeTip();
    for (const name of header.querySelectorAll(".classic-sender-line")) name.remove();
  };
  function updateIdentity() {
    const senders = header.querySelectorAll("#expandedfromBox .header-recipient");
    for (const sender of senders) {
      const stripControls = text => (text || "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\p{Cf}]/gu, "�");
      const name = stripControls(sender.displayName);
      const email = stripControls(sender.emailAddress);
      const line = make("span");
      line.className = "classic-sender-line";
      const named = name && name !== email;
      if (named) {
        const bdi = make("bdi");
        bdi.textContent = name;
        line.append(bdi, " ");
      }
      const address = make("bdi");
      address.dir = "ltr";
      address.textContent = named && email ? "<" + email + ">" : email;
      line.append(address);
      sender.insertBefore(line, sender.abIndicator);
      if (sender !== senders[0]) continue;
      const photo = sender.querySelector(".recipient-avatar.has-avatar img");
      if (photo) {
        const copy = photo.cloneNode(false);
        copy.alt = "";
        avatar.append(copy);
      } else {
        const words = (name || email.split("@")[0]).match(/[\p{L}\p{N}]+/gu) ?? [];
        avatar.textContent = (Array.from(words[0] ?? "")[0] ?? "") +
          (words.length > 1 ? Array.from(words.at(-1))[0] : "");
        avatar.textContent = avatar.textContent.toLocaleUpperCase() || "?";
      }
    }
    if (!senders.length) avatar.textContent = "?";
  }
  async function refresh() {
    clear();
    const token = sequence;
    message = win.gMessage;
    if (!message) return;
    updateIdentity();
    try {
      messageId = extension.messageManager.convert(message, { skipFolder: true }).id;
      const data = await request(messageId, "summary");
      if (token !== sequence || win.gMessage !== message) return;
      tipText.textContent = data.text;
      if (data.warnings.length || data.reportedFailure) {
        const fields = [...new Set(data.warnings.map(w => w.field))].join(", ");
        const messages = [];
        if (fields) messages.push(label("mismatch", [fields, data.warnings[0].text]));
        if (data.reportedFailure) messages.push(data.reportedFailure);
        warning.textContent = "⚠ " + messages.join(" ");
        warning.hidden = false;
      }
    } catch {
      if (token !== sequence || win.gMessage !== message) return;
      tipText.textContent = warning.textContent = label("unavailable");
      warning.hidden = false;
    }
  }
  win.addEventListener("MsgLoading", clear);
  win.addEventListener("MsgLoaded", refresh);
  if (win.msgLoaded) refresh();
  return () => {
    dateObserver.disconnect();
    stopObservingDates();
    tipResize.disconnect();
    listeners.abort();
    win.removeEventListener("MsgLoading", clear);
    win.removeEventListener("MsgLoaded", refresh);
    win.removeEventListener("keydown", keydown);
    win.clearTimeout(timer);
    clear();
    header.removeAttribute("data-classic-reader");
    togglePosition.replaceWith(darkToggle);
    avatar.remove();
    date.remove();
    warning.remove();
    tip.remove();
  };
}

this.classicMail = class extends ExtensionCommon.ExtensionAPI {
  getSettings() {
    if (!this.settings) {
      const saved = readSettings();
      this.previousAppliedModes = saved?.appliedModes;
      this.settings = saved ? installDefaults(saved) : {};
      this.paneModes = new WeakMap();
    }
    return this.settings;
  }

  getAPI(context) {
    return {
      classicMail: {
        setFont: font => {
          this.mailFont = font;
          for (const doc of this.docs?.keys() ?? []) {
            doc.documentElement.setAttribute("data-classic-font", font);
          }
        },
        onHeaderRequest: new ExtensionCommon.EventManager({
          context, name: "classicMail.onHeaderRequest",
          register: fire => {
            const request = (id, action) => fire.async(id, action);
            this.headerRequest = request;
            return () => { if (this.headerRequest === request) this.headerRequest = null; };
          },
        }).api(),
        prepareView: (tabId, originalModes, themedModes) => {
          if (this.finished) return { layout: false, folderModes: false };
          const state = this.getSettings();
          if (!state.prefs) return { layout: false, folderModes: false };
          const layout = !state.skip.includes("layout");
          const folderModes = !state.skip.includes("modes");
          const pane = this.extension.tabManager.get(tabId).nativeTab.chromeBrowser.contentWindow;
          const nativeMode = mode => mode === "unified" ? "smart" : mode;
          if (folderModes) {
            const original = originalModes.map(nativeMode);
            const applied = themedModes.map(nativeMode);
            // A legacy or interrupted session may have left its applied order
            // in place. Retain its pre-install order when disabling this run.
            const before = same(original, this.previousAppliedModes) ? storedFolderModes(state.modes) : original;
            this.paneModes.set(pane, { original: before, applied });
            if (!same(original, applied) || (!state.appliedModes && treeValue("mode") === applied.join(","))) {
              state.appliedModes = applied;
            }
          }
          state.layoutRequested = layout;
          saveState(state);
          return { layout, folderModes };
        },
        onReaderColorsChanged: new ExtensionCommon.EventManager({
          context, name: "classicMail.onReaderColorsChanged",
          register: fire => {
            const key = "mail.dark-reader.enabled";
            const notify = () => fire.async(Services.prefs.getBoolPref(key, true));
            Services.prefs.addObserver(key, notify);
            notify();
            return () => Services.prefs.removeObserver(key, notify);
          },
        }).api(),
        onCardTextNeeded: new ExtensionCommon.EventManager({
          context, name: "classicMail.onCardTextNeeded",
          register: fire => {
            const request = details => fire.async(details);
            this.cardRequest = request;
            if (!this.docs) this.start(async details => this.cardRequest?.(details) ?? null);
            return () => { if (this.cardRequest === request) this.cardRequest = null; };
          },
        }).api(),
      },
    };
  }

  start(request) {
    const { extension } = this;
    const asset = file => extension.rootURI.resolve("skin/" + file);
    this.getSettings();
    this.docs = new Map();
    this.onQuit = () => this.restore(true);
    Services.obs.addObserver(this.onQuit, "quit-application-granted");
    const attach = win => {
      const doc = win.document;
      const url = doc.documentURI;
      if (this.docs.has(doc) || !doc.nodePrincipal.isSystemPrincipal ||
          ![MAIN, MESSAGE_WINDOW, "about:3pane", "about:message"].includes(url)) return;
      const cleanup = [];
      const detach = event => {
        if (!this.docs.delete(doc)) return;
        for (const fn of cleanup.reverse()) {
          try { fn(event?.type === "unload"); } catch (error) { Cu.reportError(error); }
        }
      };
      this.docs.set(doc, detach);
      doc.documentElement.setAttribute("data-classic-font", this.mailFont ?? "heros");
      cleanup.push(() => doc.documentElement.removeAttribute("data-classic-font"));
      win.addEventListener("unload", detach, { once: true });
      cleanup.push(() => win.removeEventListener("unload", detach));
      if (url === MAIN || url === MESSAGE_WINDOW) {
        if (url === MAIN) {
          cleanup.push(addSheet(win, asset("window.css")));
          cleanup.push(attachFolderSearch(win, extension));
        }
        const loaded = event => {
          const child = event.target;
          if (child?.defaultView && child !== doc) attach(child.defaultView);
        };
        win.addEventListener("DOMContentLoaded", loaded, true);
        cleanup.push(() => win.removeEventListener("DOMContentLoaded", loaded, true));
      } else if (url === "about:3pane") {
        cleanup.push(addSheet(win, asset("mail.css")));
        win.hasDOMContentLoaded.promise.then(() => {
          if (this.finished || !this.docs.has(doc)) return;
          if (this.settings.applyCompact && treeValue("compact") === "true") win.folderPane.isCompact = true;
          const cards = new Cards(win, extension, request);
          cleanup.push(unloading => cards.close(unloading));
        }).catch(Cu.reportError);
      } else {
        cleanup.push(addSheet(win, asset("reader.css")));
        cleanup.push(attachReader(win, extension, async (id, action) => {
          if (!this.headerRequest) throw new Error("Sender details listener unavailable");
          return this.headerRequest(id, action);
        }));
      }
      // Pick up tabs and message readers that were open at installation time.
      for (const browser of doc.querySelectorAll("browser")) {
        if (["about:3pane", "about:message"].includes(browser.currentURI?.spec) &&
            browser.contentDocument?.readyState !== "loading" && browser.contentWindow) {
          attach(browser.contentWindow);
        }
      }
    };
    ExtensionSupport.registerWindowListener(extension.id, { chromeURLs: [MAIN, MESSAGE_WINDOW], onLoadWindow: attach });
  }

  restore(quitting) {
    if (this.finished || !this.settings) return;
    this.finished = true;
    if (!this.settings.prefs) return;
    const panes = [...(this.docs?.keys() ?? [])].filter(doc => doc.documentURI === "about:3pane").map(doc => doc.defaultView);
    const updating = ["ADDON_UPGRADE", "ADDON_DOWNGRADE"].includes(this.extension.shutdownReason);
    restoreDefaults(this.settings, this.paneModes, panes, quitting, quitting || updating);
  }

  onShutdown(isAppShutdown) {
    try {
      this.restore(isAppShutdown);
    } finally {
      if (this.onQuit) Services.obs.removeObserver(this.onQuit, "quit-application-granted");
      if (this.docs) ExtensionSupport.unregisterWindowListener(this.extension.id);
      if (!isAppShutdown) {
        for (const detach of this.docs?.values() ?? []) detach();
        Services.obs.notifyObservers(null, "startupcache-invalidate");
      }
    }
  }
};
