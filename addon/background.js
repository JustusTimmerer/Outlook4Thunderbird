messenger.classicMail.onHeaderRequest.addListener(async (messageId, action) => {
  if (action === "open") {
    await openFullHeader(messageId);
    return;
  }
  return senderDetails(messageId);
});

messenger.classicMail.onCardTextNeeded.addListener(async details => {
  try {
    if ("formattedSender" in details) {
      const addresses = await messenger.messengerUtilities.parseMailboxString(details.formattedSender);
      return addresses.length === 1 ? addresses[0].name : null;
    }
    // Only three-line cards request a body excerpt. Reading it never selects the message.
    const parts = await messenger.messages.listInlineTextParts(details.messageId);
    const plain = parts.find(part => part.contentType === "text/plain" && part.content.trim());
    const html = parts.find(part => part.contentType === "text/html" && part.content.trim());
    const body = plain?.content ?? (html
      ? await messenger.messengerUtilities.convertToPlainText(html.content)
      : "");
    const text = body.replace(/[\s\u200b\ufeff]+/gu, " ").trim();
    const prefix = Array.from(text.slice(0, 362));
    return prefix.length > 180 ? prefix.slice(0, 179).join("").trimEnd() + "…" : text;
  } catch {
    // An IMAP body may be unavailable offline. Allow a later attempt.
    return null;
  }
});

// Mail tab layout is global. New tabs inherit Thunderbird's saved folder modes.
// Configure the already-open tabs once, including any opened during startup,
// then leave subsequent changes to Thunderbird and the user.
let setupQueue = Promise.resolve();
let viewInitialized = false;
function scheduleViewSetup() {
  setupQueue = setupQueue.then(async () => {
    if (viewInitialized) return;
    const seen = new Set();
    let configured = false;
    let layoutChecked = false;
    for (;;) {
      const tabs = (await messenger.tabs.query({ type: "mail" })).filter(tab => !seen.has(tab.id));
      if (!tabs.length) break;
      for (const { id } of tabs) {
        seen.add(id);
        try {
          const tab = await messenger.mailTabs.get(id);
          const original = tab.folderModesEnabled;
          const modes = [...new Set(["favorite", "all", ...original])];
          const policy = await messenger.classicMail.prepareView(id, original, modes);
          if (!layoutChecked && policy.layout && tab.layout !== "vertical") {
            await messenger.mailTabs.update(id, { layout: "vertical" });
          }
          layoutChecked = true;
          if (policy.folderModes && modes.join() !== original.join()) {
            await messenger.mailTabs.update(id, { folderModesEnabled: modes });
          }
          configured = true;
        } catch (error) {
          // A tab can close between enumeration and its update.
          if (await messenger.tabs.get(id).catch(() => null)) console.error("Outlook Classic Style view", error);
        }
      }
    }
    if (configured) {
      viewInitialized = true;
      messenger.tabs.onCreated.removeListener(onTabCreated);
    }
  }).catch(error => console.error("Outlook Classic Style startup", error));
}
function onTabCreated(tab) {
  if (tab.type === "mail") scheduleViewSetup();
}
messenger.tabs.onCreated.addListener(onTabCreated);
scheduleViewSetup();

let readerColors = false;
let messageSheet = "skin/message.css";
const readers = new Map();
messenger.tabs.onRemoved.addListener(id => readers.delete(id));
function styleDisplayedMessage(tabId) {
  let reader = readers.get(tabId);
  if (!reader) {
    reader = { pending: Promise.resolve(), documentId: null, sheet: null };
    readers.set(tabId, reader);
  }
  // Serialize font changes and the dark-reader switch for this tab. Pin the
  // CSS operation to its document so rapid navigation cannot affect the next mail.
  reader.pending = reader.pending.then(async () => {
    const [frame] = await messenger.scripting.executeScript({ target: { tabId }, func: () => true });
    if (!frame) return;
    if (frame.documentId !== reader.documentId) {
      reader.documentId = frame.documentId;
      reader.sheet = null;
    }
    const sheet = readerColors ? messageSheet : null;
    if (sheet === reader.sheet) return;
    const target = { tabId, documentIds: [frame.documentId] };
    if (reader.sheet) {
      await messenger.scripting.removeCSS({ target, files: [reader.sheet] });
      reader.sheet = null;
    }
    if (sheet) {
      await messenger.scripting.insertCSS({ target, files: [sheet] });
      reader.sheet = sheet;
    }
  }).catch(() => {}); // The message can be closed or replaced during navigation.
  return reader.pending;
}

messenger.messageDisplay.onMessageDisplayed.addListener(tab => {
  if (readerColors) styleDisplayedMessage(tab.id);
});
async function refreshReaders() {
  const tabs = await messenger.tabs.query({});
  await Promise.all(tabs.filter(tab => tab.type === "mail" || tab.type === "messageDisplay").map(async tab => {
    try {
      if (await messenger.messageDisplay.getDisplayedMessage(tab.id)) await styleDisplayedMessage(tab.id);
    } catch {
      // A tab may have closed or switched to a folder summary.
    }
  }));
}
observeMailFont(font => {
  messenger.classicMail.setFont(font);
  messageSheet = font === "heros" ? "skin/message.css" : `skin/message-${font}.css`;
  if (readerColors) refreshReaders();
});
messenger.classicMail.onReaderColorsChanged.addListener(enabled => {
  readerColors = enabled;
  return refreshReaders();
});
