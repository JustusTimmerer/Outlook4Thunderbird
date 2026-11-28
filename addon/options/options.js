document.documentElement.lang = messenger.i18n.getMessage("pageLanguage");
document.documentElement.dir = messenger.i18n.getMessage("@@bidi_dir");
for (const element of document.querySelectorAll("[data-i18n]")) {
  element.textContent = messenger.i18n.getMessage(element.dataset.i18n);
}
const select = document.getElementById("mail-font");
observeMailFont(font => {
  select.value = font;
  applyPageFont(font);
});
select.addEventListener("change", () => {
  localStorage.setItem(FONT_KEY, select.value);
  applyPageFont(select.value);
});
