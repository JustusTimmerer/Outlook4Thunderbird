function decodeHeaderBytes(bytes) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    return { text, invalidBytes: false };
  } catch {
    // Keep the original octets inspectable when no UTF-8 interpretation exists.
    let text = "";
    for (const byte of new Uint8Array(bytes)) {
      text += byte < 128 ? String.fromCharCode(byte) : "[0x" + byte.toString(16).toUpperCase() + "]";
    }
    return { text, invalidBytes: true };
  }
}

// Preserve line structure in source view. A value in the summary must occupy
// one logical line even if the field contains unexpected control characters.
function controlMarker(ch) {
  return "[U+" + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "]";
}
function revealHeaderControls(text) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029\p{Cf}]/gu, controlMarker);
}
function visibleHeaderValue(value) {
  const unfolded = value.replace(/\r?\n[ \t]+/g, " ");
  return revealHeaderControls(unfolded).replace(/[\r\n]/g, controlMarker);
}
