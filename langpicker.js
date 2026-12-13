// The language picker: one button showing the chosen language. Tapping it opens a single list with
// every language, grouped (Nigerian, African, world) with a search box, instead of a row of buttons.
// Keys match api/_summary.js LANGUAGES. On a phone the list opens as a sheet from the bottom.
import { guessCountry } from "./region.js";

/** [key, name in the language itself, name in English] by group. */
export const LANGUAGE_GROUPS = [
  ["English", [["english", "English", "English"]]],
  ["Nigerian languages", [["pidgin", "Naijá", "Pidgin"], ["yoruba", "Yorùbá", "Yoruba"], ["igbo", "Igbo", "Igbo"], ["hausa", "Hausa", "Hausa"]]],
  ["African languages", [["swahili", "Kiswahili", "Swahili"], ["amharic", "አማርኛ", "Amharic"], ["zulu", "isiZulu", "Zulu"], ["afrikaans", "Afrikaans", "Afrikaans"], ["twi", "Twi", "Twi (Akan)"], ["somali", "Soomaali", "Somali"]]],
  ["World languages", [["french", "Français", "French"], ["spanish", "Español", "Spanish"], ["portuguese", "Português", "Portuguese"], ["arabic", "العربية", "Arabic"],
    ["hindi", "हिन्दी", "Hindi"], ["urdu", "اردو", "Urdu"], ["bengali", "বাংলা", "Bengali"], ["chinese", "中文", "Chinese"], ["indonesian", "Bahasa Indonesia", "Indonesian"],
    ["turkish", "Türkçe", "Turkish"], ["german", "Deutsch", "German"], ["russian", "Русский", "Russian"], ["japanese", "日本語", "Japanese"], ["korean", "한국어", "Korean"], ["vietnamese", "Tiếng Việt", "Vietnamese"]]],
];
const ALL = LANGUAGE_GROUPS.flatMap(([, list]) => list);
const BY_KEY = Object.fromEntries(ALL.map((l) => [l[0], l]));
/** The speech code each language is heard and spoken in (speech recognition and device voices). */
export const SPEECH = {
  english: "en-NG", pidgin: "en-NG", yoruba: "yo-NG", igbo: "ig-NG", hausa: "ha-NG",
  swahili: "sw-KE", amharic: "am-ET", zulu: "zu-ZA", afrikaans: "af-ZA", twi: "ak-GH", somali: "so-SO",
  french: "fr-FR", spanish: "es-ES", portuguese: "pt-BR", arabic: "ar-SA", hindi: "hi-IN", urdu: "ur-PK", bengali: "bn-IN",
  chinese: "zh-CN", indonesian: "id-ID", turkish: "tr-TR", german: "de-DE", russian: "ru-RU", japanese: "ja-JP", korean: "ko-KR", vietnamese: "vi-VN",
};
/** [[key, English name]] for every language. */
export const LANGS = ALL.map(([k, , en]) => [k, en === "Yoruba" ? "Yorùbá" : en]);
export const LANG_NAME = Object.fromEntries(LANGS);
export const isLang = (k) => Boolean(BY_KEY[k]);

/** The language a student most likely wants their notes explained in (never English): from the
 *  device's language, then the country, else Pidgin. */
export function likelyLang() {
  const nav = String(globalThis.navigator?.language || "").slice(0, 2).toLowerCase();
  const byNav = { fr: "french", es: "spanish", pt: "portuguese", ar: "arabic", hi: "hindi", ur: "urdu", bn: "bengali", zh: "chinese", id: "indonesian", tr: "turkish", de: "german", ru: "russian", ja: "japanese", ko: "korean", vi: "vietnamese", sw: "swahili", am: "amharic", zu: "zulu", af: "afrikaans", so: "somali", yo: "yoruba", ig: "igbo", ha: "hausa" }[nav];
  if (byNav) return byNav;
  return { ke: "swahili", tz: "swahili", ug: "swahili", et: "amharic", za: "zulu", gh: "twi", in: "hindi", pk: "urdu", eg: "arabic", ae: "arabic", cm: "french", rw: "swahili", my: "indonesian" }[guessCountry()] || "pidgin";
}

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
let uid = 0;

/**
 * A language picker. o: { value, onChange(key), english (offer English, default true), label (shown before the
 * language, e.g. "Explain in"), id (for a <label for>) }. Returns the element; read or set .value on it.
 */
export function languagePicker({ value = "english", onChange = () => {}, english = true, label = "", id } = {}) {
  const n = ++uid;
  const groups = LANGUAGE_GROUPS.map(([name, list]) => [name, list.filter(([k]) => english || k !== "english")]).filter(([, list]) => list.length);
  if (!BY_KEY[value] || (!english && value === "english")) value = groups[0][1][0][0];

  const wrap = el("div", { className: "lp" });
  const btn = el("button", { type: "button", className: "lp-btn", id: id || `lp-${n}` });
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  const show = () => {
    const [, native, en] = BY_KEY[value];
    btn.replaceChildren(
      el("span", { className: "lp-globe", ariaHidden: "true", textContent: "🌍" }),
      label ? el("span", { className: "lp-label", textContent: `${label} ` }) : "",
      el("b", { className: "lp-value", textContent: native }),
      native !== en ? el("span", { className: "lp-en", textContent: en }) : "",
      el("span", { className: "lp-caret", ariaHidden: "true" }));
    btn.setAttribute("aria-label", `${label || "Language"}: ${en}. Change language`);
  };
  show();
  wrap.append(btn);

  let pop = null;
  const close = (focus = true) => {
    if (!pop) return;
    pop.remove();
    pop = null;
    btn.setAttribute("aria-expanded", "false");
    removeEventListener("pointerdown", outside, true);
    removeEventListener("resize", place);
    removeEventListener("scroll", onScroll, true);
    if (focus) btn.focus();
  };
  const onScroll = (e) => { if (pop && !pop.contains(e.target)) place(); };
  const outside = (e) => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(false); };
  const place = () => {
    if (!pop) return;
    if (matchMedia("(max-width: 600px)").matches) { pop.classList.add("lp-sheet"); pop.style.cssText = ""; return; }
    pop.classList.remove("lp-sheet");
    const r = btn.getBoundingClientRect();
    const w = Math.min(340, innerWidth - 24);
    const below = innerHeight - r.bottom - 16;
    const up = below < 300 && r.top > below;
    const max = Math.max(220, Math.min(440, (up ? r.top - 12 : below) - 8));
    pop.style.cssText = `width:${w}px;left:${Math.max(12, Math.min(r.left, innerWidth - w - 12))}px;max-height:${max}px;${up ? `bottom:${innerHeight - r.top + 6}px` : `top:${r.bottom + 6}px`}`;
  };
  const pick = (k) => {
    value = k;
    show();
    close();
    onChange(k);
  };

  const open = () => {
    if (pop) return close();
    const search = el("input", { type: "search", className: "lp-search", placeholder: "Search languages", ariaLabel: "Search languages", autocomplete: "off" });
    const list = el("div", { className: "lp-list", role: "listbox", id: `lp-list-${n}` });
    list.setAttribute("aria-label", "Languages");
    const empty = el("p", { className: "lp-none", textContent: "No language matches that.", hidden: true });
    const opts = [];
    for (const [name, items] of groups) {
      const g = el("div", { className: "lp-group", role: "group" });
      if (name) { g.append(el("div", { className: "lp-group-name", textContent: name, id: `lp-g-${n}-${opts.length}` })); g.setAttribute("aria-labelledby", `lp-g-${n}-${opts.length}`); }
      for (const [k, native, en] of items) {
        const o = el("div", { className: "lp-opt", role: "option", id: `lp-o-${n}-${k}`, tabIndex: -1 },
          el("span", { className: "lp-native", textContent: native, lang: k === "english" ? "en" : undefined }),
          native !== en ? el("span", { className: "lp-opt-en", textContent: en }) : "",
          el("span", { className: "lp-tick", ariaHidden: "true", textContent: k === value ? "✓" : "" }));
        o.setAttribute("aria-selected", String(k === value));
        o.dataset.find = `${native} ${en} ${k}`.toLowerCase();
        o.addEventListener("click", () => pick(k));
        opts.push(o);
        g.append(o);
      }
      list.append(g);
    }
    const visible = () => opts.filter((o) => !o.hidden);
    const focusOpt = (o) => { if (!o) return; opts.forEach((x) => x.classList.toggle("lp-active", x === o)); o.scrollIntoView({ block: "nearest" }); search.setAttribute("aria-activedescendant", o.id); };
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-controls", list.id);
    search.setAttribute("aria-expanded", "true");
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      // match the start of any word ("fr" finds Français and French, not Afrikaans)
      for (const o of opts) o.hidden = Boolean(q) && !o.dataset.find.split(/\s+/).some((w) => w.startsWith(q)) && !o.dataset.find.startsWith(q);
      for (const g of list.children) g.hidden = ![...g.querySelectorAll(".lp-opt")].some((o) => !o.hidden);
      empty.hidden = visible().length > 0;
      focusOpt(visible()[0]);
    });
    search.addEventListener("keydown", (e) => {
      const v = visible();
      const at = v.findIndex((o) => o.classList.contains("lp-active"));
      if (e.key === "ArrowDown") { e.preventDefault(); focusOpt(v[Math.min(v.length - 1, at + 1)]); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusOpt(v[Math.max(0, at - 1)]); }
      else if (e.key === "Enter") { e.preventDefault(); const o = v[at] || v[0]; if (o) o.click(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === "Tab") close(false);
    });
    pop = el("div", { className: "lp-pop" },
      el("div", { className: "lp-head" }, el("b", { textContent: label ? `${label}…` : "Choose a language" }),
        el("button", { type: "button", className: "lp-close", ariaLabel: "Close", textContent: "✕", onclick: () => close() })),
      search, list, empty);
    // on the page itself (or the open dialog), so no transformed parent can shift where it shows
    (btn.closest("dialog[open]") || document.body).append(pop);
    btn.setAttribute("aria-expanded", "true");
    place();
    addEventListener("pointerdown", outside, true);
    addEventListener("resize", place);
    addEventListener("scroll", onScroll, true);
    const cur = opts.find((o) => o.getAttribute("aria-selected") === "true");
    focusOpt(cur);
    search.focus({ preventScroll: true });
  };
  btn.addEventListener("click", open);

  Object.defineProperty(wrap, "value", { get: () => value, set: (k) => { if (BY_KEY[k]) { value = k; show(); } } });
  return wrap;
}
