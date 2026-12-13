// The app's interface language: the foundation for translated menus and buttons.
// English stays the source: it is written in the HTML and the code, and every string is shown in English
// until a translation exists for it. A translation file is i18n/<language>.json: { "key": "text", ... }.
// Elements opt in with data-i18n="key" (their text) or data-i18n-attr="placeholder:key; aria-label:key2".
// A language is only offered once its file has been written and checked by a native speaker: add it to UI_LANGS then.

/** Interface languages that are ready, as { key: [native name, text direction] }. English is always available. */
export const UI_LANGS = {
  english: ["English", "ltr"],
};

const KEY = "sb-ui-lang";
let dict = {};

/** The chosen interface language, or English when none is chosen or that language isn't ready yet. */
export function uiLang() {
  try { const l = localStorage.getItem(KEY); return l && UI_LANGS[l] ? l : "english"; } catch { return "english"; }
}

/** The text for `key` in the interface language, or the English text. {name} placeholders are filled from vars. */
export function t(key, english, vars = {}) {
  const s = typeof dict[key] === "string" && dict[key] ? dict[key] : english;
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** Puts the translations into every marked element under root. Elements with no translation keep their English. */
export function applyI18n(root = document) {
  for (const n of root.querySelectorAll("[data-i18n]")) {
    const s = dict[n.dataset.i18n];
    if (typeof s === "string" && s) n.textContent = s;
  }
  for (const n of root.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of n.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":").map((x) => x.trim());
      if (attr && typeof dict[key] === "string" && dict[key]) n.setAttribute(attr, dict[key]);
    }
  }
}

/** Uses these translations (for tests, or after loading a file). */
export function useDictionary(d) { dict = d && typeof d === "object" ? d : {}; }

/** Switches the interface language: loads its file, marks the page's language and direction, and translates it. */
export async function setUiLang(lang) {
  if (!UI_LANGS[lang]) lang = "english";
  try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  if (lang === "english") useDictionary({});
  else {
    const res = await fetch(`/i18n/${lang}.json`).catch(() => null);
    useDictionary(res?.ok ? await res.json().catch(() => ({})) : {});
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang === "english" ? "en" : lang;
    document.documentElement.dir = UI_LANGS[lang][1];
    applyI18n();
  }
  return lang;
}

// On load: a student who chose a ready language sees it straight away.
if (typeof document !== "undefined" && uiLang() !== "english") setUiLang(uiLang());
