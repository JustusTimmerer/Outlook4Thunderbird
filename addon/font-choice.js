// Only extension-owned pages load this script. Their shared origin stores
// this preference locally and notifies other open pages when it changes.
const FONT_KEY = "mailFont";
function observeMailFont(apply) {
  const read = () => {
    const saved = localStorage.getItem(FONT_KEY);
    apply(["heros", "outlook", "noto"].includes(saved) ? saved : "heros");
  };
  window.addEventListener("storage", event => {
    if (event.storageArea === localStorage && (event.key === FONT_KEY || event.key === null)) read();
  });
  read();
}
function applyPageFont(font) {
  document.documentElement.setAttribute("data-classic-font", font);
}
