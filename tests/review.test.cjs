const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(files, globals = {}) {
  const context = vm.createContext({ TextDecoder, URL, ...globals });
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    vm.runInContext(source, context, { filename: file });
  }
  return context;
}
const header = load(["addon/header-text.js", "addon/header/header.js"], {
  document: { addEventListener() {} },
});

test("original header keeps repeated fields, folding and all supported line endings", async () => {
  for (const eol of ["\r\n", "\n", "\r"]) {
    const fields = ["From: Example <person@example.invalid>", "X-Repeat: one", " continuation", "X-Repeat: two"].join(eol);
    const file = new Blob([fields, eol, eol, "body"]);
    assert.equal(header.displayHeader(await header.headerBytes(file)).text, fields);
    assert.equal((await header.headerBytes(new Blob([eol, "body"]))).byteLength, 0);
    assert.equal(header.displayHeader(await header.headerBytes(new Blob([fields]))).text, fields);
  }
});

test("header delimiter can cross any of the four byte positions of a slice", async () => {
  for (const length of [65532, 65533, 65534, 65535, 65536]) {
    const fields = "X-Pad: ".padEnd(length, "a");
    const file = new Blob([fields, "\r\n\r\n", "body"]);
    assert.equal(header.displayHeader(await header.headerBytes(file)).text, fields);
  }
});

test("header inspection reveals controls and preserves non-UTF-8 octets", async () => {
  const text = "X-Name: Müller\u0085x\u2028y\u202ez";
  const result = header.displayHeader(await header.headerBytes(new Blob([text, "\n\nBody"])));
  assert.equal(result.text, "X-Name: Müller[U+0085]x[U+2028]y[U+202E]z");
  assert.equal(result.controls, true);
  assert.equal(result.invalidBytes, false);
  const raw = new Uint8Array([88, 58, 32, 255, 1, 13, 10, 13, 10, 98]);
  const legacy = header.displayHeader(await header.headerBytes(new Blob([raw])));
  assert.equal(legacy.text, "X: [0xFF][U+0001]");
  assert.equal(legacy.invalidBytes, true);
  assert.equal(header.visibleHeaderValue("one\r\n two\nthree\rfour"), "one two[U+000A]three[U+000D]four");
});

const messages = require("../addon/_locales/en/messages.json");
const senderScenarios = require("./sender-scenarios.json");
const suffixList = fs.readFileSync(path.join(__dirname, "../addon/data/public_suffix_list.dat"), "utf8");
test("the distributed suffix list keeps both rule sections and omits contact details", () => {
  for (const section of ["ICANN", "PRIVATE"]) {
    assert.ok(suffixList.includes("// ===BEGIN " + section + " DOMAINS==="));
    assert.ok(suffixList.includes("// ===END " + section + " DOMAINS==="));
  }
  assert.match(suffixList, /^\/\/ COMMIT: [0-9a-f]{40}$/m);
  assert.doesNotMatch(suffixList, /@/);
});

function translate(key, args = []) {
  const { message, placeholders } = messages[key];
  return message.replace(/\$(\w+)\$/g, (_, name) => args[Number(placeholders[name.toLowerCase()].content.slice(1)) - 1]);
}
async function inspectFields(headers) {
  const code = load(["addon/header-text.js", "addon/mail-domains.js", "addon/sender-details.js"], {
    fetch: async () => ({ ok: true, text: async () => suffixList }),
    messenger: {
      runtime: { getURL: file => file },
      i18n: { getMessage: translate },
      messages: { getHeaders: async (id, { decodeHeaders }) => {
        assert.equal(decodeHeaders, false);
        return Object.fromEntries(Object.entries(headers).map(([field, values]) =>
          [field, values.map(value => Buffer.from(value, "utf8").toString("latin1"))]));
      } },
      messengerUtilities: {
        // The fixtures store Thunderbird's results for MIME words and structured mailboxes.
        decodeMimeHeader: async (field, values) => values.map(value => {
          if (!value.includes("=?")) return value;
          assert.ok(Object.hasOwn(senderScenarios.decodedMimeHeaders, value), field + ": " + value);
          return senderScenarios.decodedMimeHeaders[value];
        }),
        parseMailboxString: async value => {
          if (Object.hasOwn(senderScenarios.parsedMailboxes, value)) return senderScenarios.parsedMailboxes[value];
          assert.doesNotMatch(value, /[<>"():;]/);
          return value.split(",").map(item => item.trim()).filter(Boolean).map(email => ({ email }));
        },
      },
    },
  });
  return code.senderDetails(17);
}

for (const scenario of senderScenarios.cases) {
  test(scenario.name, async () => {
    const result = await inspectFields(scenario.headers);
    assert.deepEqual(Array.from(result.warnings, warning => warning.field), scenario.fields);
    assert.equal(Boolean(result.reportedFailure), scenario.reportedFailure ?? false);
    for (const value of scenario.textIncludes ?? []) assert.ok(result.text.includes(value), value);
    for (const address of scenario.reasonIncludes ?? []) {
      assert.ok(result.warnings.some(warning => warning.text.includes(address)), address);
    }
  });
}

test("reply and bounce destinations are evaluated independently of every reported DMARC outcome", async () => {
  for (const outsideReply of [false, true]) {
    for (const outsideBounce of [false, true]) {
      for (const report of ["absent", "pass", "fail"]) {
        const headers = {
          from: ["notify@mg.example.org"],
          "reply-to": [outsideReply ? "help@example.org.example.net" : "help@example.org"],
          "return-path": [outsideBounce ? "bounce@different.example.net" : "bounce+ticket@mailer.example.org"],
        };
        if (report !== "absent") headers["authentication-results"] = ["mx.example; dmarc=" + report];
        const result = await inspectFields(headers);
        const expected = [outsideReply && "Reply-To", outsideBounce && "Return-Path"].filter(Boolean);
        const inputs = JSON.stringify(headers);
        assert.deepEqual(Array.from(result.warnings, warning => warning.field), expected, inputs);
        assert.equal(Boolean(result.reportedFailure), report === "fail", inputs);
        if (result.reportedFailure) assert.match(result.reportedFailure, /unverified/);
        assert.ok(result.text.includes(messages.headerNote.message));
      }
    }
  }
});
test("the Return-Path comparison respects registration, label boundaries and private hosting tenants", async () => {
  let reads = 0;
  const code = load(["addon/mail-domains.js"], {
    messenger: { runtime: { getURL: file => "local:" + file } },
    fetch: async url => {
      assert.equal(url, "local:data/public_suffix_list.dat");
      reads++;
      return { ok: true, text: async () => suffixList };
    },
  });
  const cases = [
    ["firefox.com", "firefox.com", true],
    ["firefox.com", "MAIL.Firefox.Com.", true],
    ["accounts.firefox.com", "mail.firefox.com", true],
    ["firefox.com", "firefox.com.ajadhfjadh.hk", false],
    ["firefox.com", "notfirefox.com", false],
    ["firefox.com", "fіrefox.com", false], // U+0456, Cyrillic small letter i.
    ["shop.example.co.uk", "bounce.example.co.uk", true],
    ["example.co.uk", "elsewhere.co.uk", false],
    ["github.io", "someone.github.io", false],
    ["alice.github.io", "bounce.alice.github.io", true],
    ["alice.github.io", "bob.github.io", false],
    ["www.city.kawasaki.jp", "mail.city.kawasaki.jp", true],
    ["a.test.kawasaki.jp", "b.test.kawasaki.jp", false],
    ["bücher.de", "mail.xn--bcher-kva.de", true],
    ["a.internal-zone", "b.internal-zone", false],
  ];
  for (const [from, bounce, aligned] of cases) {
    assert.equal((await code.unmatchedDomains([from], [bounce])).length === 0, aligned, from + " / " + bounce);
  }
  assert.equal(reads, 1);
});
test("a related bounce address remains visible and does not clear a different reply address or a reported failure", async () => {
  const details = await inspectFields({ from: ["accounts@firefox.com"], "return-path": ["bounce@mail.firefox.com"],
    "reply-to": ["help@elsewhere.example"], "authentication-results": ["mx; dmarc=fail"] });
  assert.deepEqual(Array.from(details.warnings, w => w.field), ["Reply-To"]);
  assert.match(details.text, /Return-Path: bounce@mail\.firefox\.com/);
  assert.match(details.reportedFailure, /DMARC/);
  const mixed = await inspectFields({ from: ["accounts@firefox.com"], "return-path": ["bounce@mail.firefox.com", "bounce@firefox.com.ajadhfjadh.hk"] });
  assert.deepEqual(Array.from(mixed.warnings, w => w.field), ["Return-Path"]);
  assert.match(mixed.warnings[0].text, /firefox\.com\.ajadhfjadh\.hk/);
  assert.doesNotMatch(mixed.warnings[0].text, /mail\.firefox\.com/);
});
test("an unavailable suffix list falls back to exact matching", async () => {
  const code = load(["addon/mail-domains.js"], {
    messenger: { runtime: { getURL: file => file } }, fetch: async () => ({ ok: false }),
  });
  assert.equal((await code.unmatchedDomains(["firefox.com"], ["mail.firefox.com"])).length, 1);
  assert.equal((await code.unmatchedDomains(["firefox.com"], ["firefox.com"])).length, 0);
});
test("Reply-To accepts other mailboxes at the same registered domain and shows their full addresses", async () => {
  const from = "gitlab@mg.gitlab.com";
  for (const reply of ["noreply@gitlab.com", "support@MG.GITLAB.COM", "issues@notifications.gitlab.com",
    "noreply@gitlab.com, issues@notifications.gitlab.com"]) {
    const details = await inspectFields({ from: [from], "reply-to": [reply] });
    assert.equal(details.warnings.length, 0, reply);
    assert.ok(details.text.includes("From: " + from));
    assert.ok(details.text.includes("Reply-To: " + reply));
  }
});
test("Reply-To reports each outside destination even alongside matching domains", async () => {
  const aligned = "noreply@gitlab.com";
  const outside = ["reply@gitlab.com.example.net", "help@notgitlab.com"];
  const reply = [aligned, ...outside].join(", ");
  const details = await inspectFields({ from: ["gitlab@mg.gitlab.com"], "reply-to": [reply] });
  assert.deepEqual(Array.from(details.warnings, w => w.field), ["Reply-To"]);
  for (const address of outside) assert.ok(details.warnings[0].text.includes(address));
  assert.ok(!details.warnings[0].text.includes(aligned));
  assert.ok(details.text.includes("Reply-To: " + reply));
});
test("Reply-To keeps hosting tenants separate and leaves independent findings visible", async () => {
  const separate = await inspectFields({ from: ["updates@alice.github.io"], "reply-to": ["help@bob.github.io"] });
  assert.deepEqual(Array.from(separate.warnings, w => w.field), ["Reply-To"]);
  const aligned = await inspectFields({ from: ["gitlab@mg.gitlab.com"], "reply-to": ["noreply@gitlab.com"],
    sender: ["other@mg.gitlab.com.example.net"], "authentication-results": ["mx; dmarc=fail"] });
  assert.deepEqual(Array.from(aligned.warnings, w => w.field), ["Sender"]);
  assert.match(aligned.reportedFailure, /DMARC/);
});
test("DMARC reports distinguish method results from comments and quoted reasons", async () => {
  for (const value of ['mx; spf=pass (nested (note; dmarc=fail))', 'mx; spf=fail reason="as reported; dmarc=fail"', "mx; dmarc=pass"]) {
    assert.equal((await inspectFields({ from: ["a@example.invalid"], "authentication-results": [value] })).reportedFailure, "");
  }
  const failure = await inspectFields({ from: ["a@example.invalid"], "authentication-results": ["mx; dmarc=fail"] });
  assert.match(failure.reportedFailure, /unverified/);
  assert.doesNotMatch(failure.reportedFailure, /From domain/);
});
test("multiple authors, malformed Sender and conflicting reply fields get distinct findings", async () => {
  const from = ["a@example.invalid, b@example.invalid"];
  const matching = await inspectFields({ from, sender: ["a@example.invalid"], "reply-to": ["b@EXAMPLE.invalid, a@example.invalid"] });
  assert.equal(matching.warnings.length, 0);
  const ambiguous = await inspectFields({ from, "reply-to": ["a@example.invalid", "b@example.invalid"] });
  assert.deepEqual(Array.from(ambiguous.warnings, w => w.field).sort(), ["Reply-To", "Sender"]);
  const unreadable = await inspectFields({ "reply-to": [""] });
  assert.deepEqual(Array.from(unreadable.warnings, w => w.field), ["From", "Reply-To"]);
});

test("switching mail and closing tabs invalidate older public toolbar checks", async () => {
  let onClick, removed, opened;
  const pending = new Map();
  const visible = {};
  const store = (key, field) => async details => { visible[key] = details[field]; };
  const code = load(["submission/background.js"], {
    messenger: {
      i18n: { getMessage: key => key }, theme: { onUpdated: { addListener() {} } },
      windows: { getAll: async () => [], onCreated: { addListener() {} } },
      tabs: { query: async () => [], onRemoved: { addListener: fn => { removed = fn; } } },
      messageDisplay: { onMessageDisplayed: { addListener() {} }, getDisplayedMessage: async () => ({ id: 31 }) },
      messageDisplayAction: {
        setTitle: store("title", "title"), setLabel: store("label", "label"), setBadgeText: store("badge", "text"),
        setBadgeBackgroundColor: async () => {}, setBadgeTextColor: async () => {},
        onClicked: { addListener: fn => { onClick = fn; } },
      },
    },
    senderDetails: id => new Promise(resolve => pending.set(id, resolve)),
    openFullHeader: id => { opened = id; },
  });
  const old = code.inspect(8, { id: 20 });
  await new Promise(setImmediate);
  const current = code.inspect(8, { id: 21 });
  await new Promise(setImmediate);
  pending.get(21)({ text: "new", warnings: [], reportedFailure: "" });
  await current;
  pending.get(20)({ text: "old", warnings: [{}], reportedFailure: "" });
  await old;
  assert.equal(visible.title, "new\n\nopenHeader");
  assert.equal(visible.badge, "");
  const closing = code.inspect(8, { id: 22 });
  await new Promise(setImmediate);
  removed(8);
  pending.get(22)({ text: "closed", warnings: [{}], reportedFailure: "" });
  await closing;
  assert.equal(visible.title, "loading");
  await onClick({ id: 8 });
  assert.equal(opened, 31);
});

test("the public palette preserves any selected theme before applying a global palette", async () => {
  const updated = [];
  let created, changed;
  const windows = [{ id: 1 }, { id: 2 }];
  const themes = new Map([[2, { properties: { color_scheme: "light" } }]]);
  const event = { addListener() {} };
  load(["submission/background.js"], { messenger: {
    windows: { getAll: async () => windows, onCreated: { addListener: listener => { created = listener; } } },
    theme: {
      getCurrent: async id => themes.get(id) ?? { colors: null, images: null, properties: null },
      update: async palette => { updated.push(palette); for (const win of windows) themes.set(win.id, palette); },
      onUpdated: { addListener: listener => { changed = listener; } },
    },
    tabs: { query: async () => [], onRemoved: event }, messageDisplay: { onMessageDisplayed: event },
    messageDisplayAction: { onClicked: event, setBadgeBackgroundColor: async () => {}, setBadgeTextColor: async () => {} },
  } });
  await new Promise(setImmediate);
  assert.equal(updated.length, 0);
  await created({ id: 4 });
  assert.equal(updated.length, 0);
  themes.delete(2);
  await changed({ theme: { colors: null, images: null, properties: null } });
  assert.equal(updated.length, 1);
  assert.equal(updated[0].colors.sidebar, "#141414");
});

test("submission sources can use only the public APIs needed for the theme and mail inspection", () => {
  const full = require("../addon/manifest.json");
  const candidate = require("../submission/manifest.json");
  assert.notEqual(full.browser_specific_settings.gecko.id, candidate.browser_specific_settings.gecko.id);
  assert.deepEqual(candidate.permissions.toSorted(), ["messagesRead", "theme"]);
  assert.equal(candidate.experiment_apis, undefined);
  assert.equal(candidate.theme_experiment, undefined);
  assert.equal(candidate.web_accessible_resources, undefined);
  for (const edition of ["addon", "submission"]) {
    const en = require("../" + edition + "/_locales/en/messages.json");
    const de = require("../" + edition + "/_locales/de/messages.json");
    assert.deepEqual(Object.keys(en).sort(), Object.keys(de).sort());
    for (const key of Object.keys(en)) assert.deepEqual(en[key].placeholders, de[key].placeholders);
  }
});

test("settings recovery accepts old snapshots and preserves damaged snapshots for recovery", () => {
  let stored;
  const code = load(["addon/experiment/mail.js"], {
    ChromeUtils: { importESModule: () => ({ ExtensionCommon: { ExtensionAPI: class {} } }) },
    Services: { prefs: { prefHasUserValue: () => true, getStringPref: () => stored } },
    console: { warn() {} },
  });
  for (const invalid of ["{", "null", "[]", '{"skip":"modes"}', '{"prefs":{}}']) {
    stored = invalid;
    assert.equal(code.readSettings(), null);
  }
  stored = '{"skip":["layout","modes"]}';
  assert.deepEqual(Array.from(code.readSettings().skip), ["layout", "modes"]);
  const legacy = {
    prefs: { "mail.pane_config.dynamic": null, "mail.threadpane.listview": 1, "mail.threadpane.cardsview.rowcount": null },
    modes: "", appliedModes: ["favorite", "all"], compact: "", applyCompact: true,
    toolbar: null, appliedToolbar: ["get-messages"],
  };
  stored = JSON.stringify(legacy);
  assert.equal(JSON.stringify(code.readSettings()), stored);
});
