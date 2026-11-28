// All header reads and mailbox parsing run in the ordinary extension context.
const headerText = (key, values) => messenger.i18n.getMessage(key, values);
function mailboxDomain(email) {
  return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}
function mailboxKey(email) {
  const at = email.lastIndexOf("@");
  if (at < 0) return email;
  const domain = mailboxDomain(email);
  return email.slice(0, at + 1) + (dnsHostname(domain) ?? domain);
}

// RFC 8601 separates method results with semicolons. A comment or quoted
// reason can itself contain "; dmarc=fail" without reporting that result.
function reportsDmarcFailure(value) {
  let plain = "";
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (depth || quoted) {
      if (ch === "\\") i++;
      else if (quoted) quoted = ch !== '"';
      else if (ch === "(") depth++;
      else if (ch === ")") depth--;
    } else if (ch === "(") {
      depth = 1;
      plain += " ";
    } else if (ch === '"') {
      quoted = true;
      plain += '""';
    } else {
      plain += ch;
    }
  }
  return /;\s*dmarc(?:\s*\/\s*\d+)?\s*=\s*fail(?=[\s;]|$)/i.test(plain);
}

async function readSenderHeaders(messageId) {
  const raw = await messenger.messages.getHeaders(messageId, { decodeHeaders: false });
  return Object.fromEntries(await Promise.all(Object.entries(raw).map(async ([field, entries]) => {
    const values = entries.map(value => {
      // Thunderbird returns undecoded header octets in a binary string.
      if (/[\x80-\xff]/.test(value)) {
        value = decodeHeaderBytes(Uint8Array.from(value, ch => ch.charCodeAt(0))).text;
      }
      return value.replace(/\r?\n(?=[ \t])/g, "");
    });
    // Transport and authentication claims keep their original syntax.
    const trace = ["received", "received-spf", "authentication-results", "arc-authentication-results"].includes(field);
    if (!trace && values.some(value => value.includes("=?"))) {
      return [field, await messenger.messengerUtilities.decodeMimeHeader(field, values)];
    }
    return [field, values];
  })));
}

async function senderDetails(messageId) {
  const headers = await readSenderHeaders(messageId);
  const values = field => (headers[field] ?? []).map(visibleHeaderValue);
  const fields = ["from", "sender", "reply-to", "resent-from", "resent-sender", "return-path"];
  const parsed = {};
  const incomplete = new Set();
  await Promise.all(fields.map(async field => {
    const lists = await Promise.all((headers[field] ?? []).map(value =>
      messenger.messengerUtilities.parseMailboxString(value)));
    const entries = lists.flat();
    parsed[field] = entries.filter(({ email }) => email && email.lastIndexOf("@") > 0 && !email.endsWith("@"));
    if (parsed[field].length !== entries.length || lists.some(list => !list.length)) incomplete.add(field);
  }));
  const from = parsed.from.map(entry => entry.email);
  const authors = new Set(from.map(mailboxKey));
  const domains = [...new Set(from.map(mailboxDomain))];
  const warnings = [];
  const add = (field, key, args = []) => warnings.push({ field, text: headerText(key, args.map(visibleHeaderValue)) });
  if (!authors.size) add("From", "noFrom");
  else if (incomplete.has("from")) add("From", "unreadableEntry", ["From"]);
  if (values("from").length > 1) add("From", "multipleFrom");
  if (values("reply-to").length > 1) add("Reply-To", "multipleReply");
  if (values("sender").length > 1 || (values("sender").length && (parsed.sender.length !== 1 || incomplete.has("sender"))) ||
      (values("from").length === 1 && authors.size > 1 && !parsed.sender.length)) add("Sender", "invalidSender");
  const agents = ["Sender", "Resent-From", "Resent-Sender"];
  for (const field of ["From", "Reply-To", ...agents]) {
    for (const { name, email } of parsed[field.toLowerCase()]) {
      const claims = (name ?? "").match(/[^\s<>()[\]",;:@]+@[^\s<>()[\]",;:@]+/gu) ?? [];
      for (const claimed of claims) {
        if (mailboxKey(claimed) !== mailboxKey(email)) add(field, "nameDiff", [claimed, email, field]);
      }
    }
  }
  if (values("reply-to").length && !parsed["reply-to"].length) add("Reply-To", "noReply");
  else if (incomplete.has("reply-to")) add("Reply-To", "unreadableEntry", ["Reply-To"]);
  if (authors.size) {
    const domainsToCheck = [...agents, "Reply-To", "Return-Path"].flatMap(field =>
      parsed[field.toLowerCase()].map(({ email }) => mailboxDomain(email)));
    const outside = new Set(await unmatchedDomains(domains, domainsToCheck));
    const outsideAddresses = field => parsed[field.toLowerCase()].map(({ email }) => email)
      .filter(email => outside.has(mailboxDomain(email)));
    for (const field of agents) {
      const different = outsideAddresses(field);
      if (different.length) add(field, "senderDiff", [field, different.join(", "), from.join(", ")]);
    }
    const otherReplies = outsideAddresses("Reply-To");
    if (otherReplies.length) add("Reply-To", "replyDiff", [otherReplies.join(", "), from.join(", ")]);
    const otherDomains = [...new Set(outsideAddresses("Return-Path").map(mailboxDomain))];
    if (otherDomains.length) add("Return-Path", "returnDiff", [otherDomains.join(", "), domains.join(", ")]);
  }
  const lines = [];
  const routeFields = ["From", "Sender", "Reply-To", "Return-Path", "To", "Cc", "Bcc", "Resent-Date", "Resent-From",
    "Resent-Sender", "Resent-To", "Resent-Cc", "Resent-Bcc", "Delivered-To", "Envelope-From", "Envelope-To",
    "Original-Recipient", "X-Sender", "X-Original-Sender", "X-Original-From", "X-Original-To",
    "X-Envelope-Sender", "X-Envelope-From", "X-Envelope-To", "Mail-Reply-To", "Mail-Followup-To"];
  const listed = new Set(routeFields.map(field => field.toLowerCase()));
  for (const key of Object.keys(headers)) {
    if (!listed.has(key) && /^(resent-|(?:x-)?(?:forwarded|redirected)-)|^x-.+-original-(?:from|to|sender)$/i.test(key)) {
      routeFields.push(key);
    }
  }
  for (const field of routeFields) {
    for (const value of values(field.toLowerCase())) lines.push(field + ": " + value);
  }
  const route = values("received");
  if (route.length) lines.push("", headerText("route"), ...route.map((value, i) => (i + 1) + ". " + value));
  const authentication = ["Authentication-Results", "ARC-Authentication-Results", "Received-SPF"]
    .flatMap(field => values(field.toLowerCase()).map(value => field + ": " + value));
  if (authentication.length) lines.push("", headerText("auth"), ...authentication);
  lines.push("", headerText("headerNote"));
  const reportedFailure = (headers["authentication-results"] ?? []).some(reportsDmarcFailure)
    ? headerText("dmarcFailure") : "";
  const findings = warnings.map(w => w.text);
  if (reportedFailure) findings.push(reportedFailure);
  return { warnings, reportedFailure, text: [...findings, ...(findings.length ? [""] : []), ...lines].join("\n") };
}

function openFullHeader(messageId) {
  const url = new URL(messenger.runtime.getURL("header/header.html"));
  url.searchParams.set("id", messageId);
  return messenger.windows.create({ type: "popup", url: url.href, width: 820, height: 650 });
}
