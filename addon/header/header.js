// Scan bounded slices for the first empty line, including an empty first
// line. CRLF is one line ending even when it crosses a slice boundary.
async function headerBytes(file) {
  const chunkSize = 64 * 1024;
  let lineStart = true, afterCR = false, lastFieldEnd = 0;
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const chunk = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    for (let i = 0; i < chunk.length; i++) {
      const byte = chunk[i];
      if (byte === 10 && afterCR) {
        afterCR = false;
        continue;
      }
      afterCR = byte === 13;
      if (afterCR || byte === 10) {
        if (lineStart) return file.slice(0, lastFieldEnd).arrayBuffer();
        lineStart = true;
      } else {
        lastFieldEnd = offset + i + 1;
        lineStart = false;
      }
    }
  }
  return file.arrayBuffer();
}

function displayHeader(bytes) {
  const { text: raw, invalidBytes } = decodeHeaderBytes(bytes);
  const text = revealHeaderControls(raw);
  return { text, controls: raw !== text, invalidBytes };
}

async function readHeader() {
  const t = key => messenger.i18n.getMessage(key);
  document.documentElement.lang = t("pageLanguage");
  document.documentElement.dir = t("@@bidi_dir");
  document.title = document.querySelector("h1").textContent = t("headerTitle");
  const status = document.getElementById("status");
  status.textContent = t("loading");
  observeMailFont(applyPageFont);
  try {
    const id = Number(new URLSearchParams(location.search).get("id"));
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid message ID");
    const file = await messenger.messages.getRaw(id, { data_format: "File", decrypt: false });
    const { text, controls, invalidBytes } = displayHeader(await headerBytes(file));
    document.getElementById("source").textContent = text;
    status.textContent = [controls && t("controlNote"), invalidBytes && t("byteNote")].filter(Boolean).join(" ");
  } catch {
    status.textContent = t("unavailable");
  }
}
document.addEventListener("DOMContentLoaded", readHeader, { once: true });
