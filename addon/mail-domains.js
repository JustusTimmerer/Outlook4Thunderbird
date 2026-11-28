// Compare sending agents and reply and bounce destinations with the authors in From.
function dnsHostname(value) {
  const domain = value.replace(/[\u3002\uff0e\uff61]/gu, ".").replace(/\.$/, "");
  if (!/^[\p{L}\p{M}\p{N}.-]+$/u.test(domain)) return null;
  try {
    const host = new URL("https://" + domain).hostname;
    if (host.length > 253 || /\.\d+$/.test(host)) return null;
    return host.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? host : null;
  } catch {
    return null;
  }
}

function parseSuffixRules(text) {
  const rules = new Set();
  for (const line of text.split("\n")) {
    const rule = line.trim();
    if (!rule || rule.startsWith("//")) continue;
    const prefix = rule.startsWith("!") ? "!" : rule.startsWith("*.") ? "*." : "";
    const label = rule.slice(prefix.length);
    const ascii = /^[a-z0-9.-]+$/.test(label) ? label : dnsHostname(label);
    if (ascii) rules.add(prefix + ascii);
  }
  return rules;
}

function registrableDomain(host, rules) {
  if (!host) return null;
  const labels = host.split(".");
  let suffixLength = 0;
  for (let i = 0; i < labels.length; i++) {
    const suffix = labels.slice(i).join(".");
    if (rules.has("!" + suffix)) return suffix;
    const length = labels.length - i;
    if (rules.has(suffix)) suffixLength = Math.max(suffixLength, length);
    if (i > 0 && rules.has("*." + suffix)) suffixLength = Math.max(suffixLength, length + 1);
  }
  // Unlisted suffixes and suffixes by themselves cannot establish a shared
  // registration. Their mail domains still get the exact-match check below.
  return suffixLength && labels.length > suffixLength ? labels.slice(-suffixLength - 1).join(".") : null;
}

let suffixRules;
function bundledSuffixRules() {
  if (!suffixRules) {
    suffixRules = fetch(messenger.runtime.getURL("data/public_suffix_list.dat"))
      .then(response => {
        if (!response.ok) throw new Error("Could not read the packaged Public Suffix List");
        return response.text();
      })
      .then(parseSuffixRules)
      .catch(() => new Set()); // A missing list must never suppress a difference.
  }
  return suffixRules;
}

async function unmatchedDomains(fromDomains, destinationDomains) {
  const authors = new Set(fromDomains.map(dnsHostname).filter(Boolean));
  const different = [...new Set(destinationDomains)].filter(domain => !fromDomains.includes(domain) && !authors.has(dnsHostname(domain)));
  if (!different.length) return [];
  const rules = await bundledSuffixRules();
  const registered = new Set([...authors].map(host => registrableDomain(host, rules)).filter(Boolean));
  return different.filter(domain => !registered.has(registrableDomain(dnsHostname(domain), rules)));
}
