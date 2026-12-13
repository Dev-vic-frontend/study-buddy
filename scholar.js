// Scholarships: real scholarships for Nigerian students (secondary, undergraduate, master's),
// checked on their official websites (data/scholarships.json, with the date each was checked).
// Filter them, save the ones you want with a deadline countdown and a checklist, get AI feedback
// on your own essay, and learn to spot fake scholarships. Saved items stay on the device.

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const btn = (text, cls, fn) => {
  const b = el("button", { type: "button", className: cls, textContent: text });
  if (fn) b.addEventListener("click", fn);
  return b;
};
const KEY = "sb-scholar";
export const LEVELS = { secondary: "Secondary school", undergraduate: "Undergraduate", masters: "Master's" };
export const CHECKLIST = ["Read the official rules and who can apply", "Results or transcript", "Recommendation letter(s)", "Essay or personal statement", "Passport photograph", "ID or birth certificate", "Application submitted"];

const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Whole days from today to "YYYY-MM-DD" (negative once it's past); null without a valid date. */
export function daysTo(date, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return null;
  const [y, m, d] = date.split("-").map(Number);
  return Math.round((new Date(y, m - 1, d) - day(today)) / 86_400_000);
}
const niceDate = (date) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };

/**
 * Where a scholarship stands today: { open, label, tone }. A deadline that has passed means
 * closed, whatever the list says, so an out-of-date list never shows a closed scholarship as open.
 */
export function statusOf(s, today = new Date()) {
  const left = daysTo(s.deadline, today);
  if (left != null && left < 0) return { open: false, label: s.opens ? `Closed · ${s.opens}` : "Closed for this year", tone: "closed" };
  const start = daysTo(s.opensOn, today);
  if (s.status === "upcoming" && start != null && start > 0) {
    return { open: false, label: `Opens ${niceDate(s.opensOn)}${s.deadline ? ` · closes ${niceDate(s.deadline)}` : ""}`, tone: "upcoming" };
  }
  if (s.status === "upcoming" && start != null) s = { ...s, status: "open" }; // its opening day has come
  if (s.status === "open") {
    if (left == null) return { open: true, label: "Open now", tone: "open" };
    return { open: true, label: left === 0 ? "Open · closes today!" : `Open · closes ${niceDate(s.deadline)} (${left} day${left === 1 ? "" : "s"} left)`, tone: left <= 14 ? "soon" : "open" };
  }
  if (s.status === "closed") return { open: false, label: s.opens ? `Closed · ${s.opens}` : "Closed for now", tone: "closed" };
  return { open: false, label: s.opens ? `Check the official site · ${s.opens}` : "Check the official site for dates", tone: "unknown" };
}

/** The scholarships that match the filters, open ones first (soonest deadline first). */
export function filterScholarships(items, { level = "all", openOnly = false, q = "" } = {}, today = new Date()) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((s) => level === "all" || s.level === level)
    .filter((s) => !openOnly || statusOf(s, today).open)
    .filter((s) => {
      const hay = [s.name, s.provider, s.where, ...(s.fields || []), ...(s.eligibility || [])].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .map((s) => ({ s, st: statusOf(s, today), left: daysTo(s.deadline, today) }))
    .sort((a, b) => (b.st.open - a.st.open) || ((a.left ?? 9999) - (b.left ?? 9999)) || a.s.name.localeCompare(b.s.name))
    .map((x) => x.s);
}

/** Only official https links are shown as links. */
export const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; return { saved: s.saved && typeof s.saved === "object" ? s.saved : {} }; } catch { return { saved: {} }; }
}

export class ScholarPage {
  /** o: { fetcher, onNeedSignIn(body), onUsed(), toast(msg, icon) } */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.s = load();
    this.items = null;
    this.f = { level: "all", openOnly: false, q: "" };
    this.tab = "all";
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* storage full */ }
  }

  /** Picks up data that arrived from the student's account. Returns true if the page can be redrawn now. */
  reload() {
    this.s = load();
    return this.tab !== "essay"; // don't wipe an essay being typed
  }

  async show(tab) {
    if (tab) this.tab = tab;
    if (!this.items) {
      this.root.replaceChildren(el("div", { className: "sc-page" }, el("div", { className: "card" }, el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Loading scholarships…"))));
      try {
        const d = await (await fetch("/data/scholarships.json")).json();
        this.items = (d.items || []).filter((s) => s && s.id && s.name && LEVELS[s.level] && safeUrl(s.url));
        this.checked = d.checked || "";
      } catch {
        this.root.replaceChildren(el("div", { className: "sc-page" }, el("div", { className: "card" }, el("p", { className: "xm-err", textContent: "⚠️ Couldn't load the scholarships. Check your internet connection and try again." }), btn("Try again", "btn btn-ghost", () => this.show()))));
        return;
      }
    }
    this.render();
  }

  render() {
    const saved = Object.keys(this.s.saved).filter((id) => this.items.some((s) => s.id === id)).length;
    const tabs = [["all", "🔎 All scholarships"], ["mine", `⭐ My applications${saved ? ` (${saved})` : ""}`], ["essay", "✍️ Essay helper"], ["scams", "🚩 Avoid scams"]];
    const bar = el("div", { className: "sc-tabs", role: "tablist", ariaLabel: "Scholarships" }, ...tabs.map(([k, t]) => {
      const b = btn(t, `sc-tab${k === this.tab ? " on" : ""}`, () => { this.tab = k; this.render(); });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", k === this.tab);
      return b;
    }));
    const body = { all: () => this.list(), mine: () => this.mine(), essay: () => this.essay(), scams: () => this.scams() }[this.tab]();
    this.root.replaceChildren(el("div", { className: "sc-page" },
      el("div", { className: "card sc-hero" },
        el("h1", { textContent: "🎓 Scholarships" }),
        el("p", { className: "cg-sub", textContent: "Real scholarships for Nigerian students, checked on their official websites. Always confirm the details and dates on the official site before you apply." }),
        this.checked ? el("small", { className: "sc-checked", textContent: `List last checked: ${niceDate(this.checked)}` }) : ""),
      bar, body));
  }

  /* ---------- the list ---------- */
  list() {
    const box = el("div", { className: "sc-list" });
    const count = el("p", { className: "cg-sub sc-count", ariaLive: "polite" });
    const draw = () => {
      const found = filterScholarships(this.items, this.f);
      count.textContent = `${found.length} scholarship${found.length === 1 ? "" : "s"}${this.f.openOnly ? " open now" : ""}`;
      box.replaceChildren(...found.map((s) => this.card(s)));
      if (!found.length) box.append(el("div", { className: "card" }, el("p", { className: "cg-sub", textContent: this.f.openOnly ? "None of these are open right now. Untick \"Open now\" to see when they usually open." : "No scholarships match. Try another word." })));
    };
    const levels = el("div", { className: "pp-chips" }, ...[["all", "All levels"], ...Object.entries(LEVELS)].map(([k, t]) => {
      const b = btn(t, `pp-chip${this.f.level === k ? " on" : ""}`, () => {
        this.f.level = k;
        levels.querySelectorAll(".pp-chip").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
        draw();
      });
      b.setAttribute("aria-pressed", this.f.level === k);
      return b;
    }));
    const open = el("input", { type: "checkbox", checked: this.f.openOnly });
    open.addEventListener("change", () => { this.f.openOnly = open.checked; draw(); });
    const q = el("input", { type: "search", className: "cg-input", placeholder: "Search: engineering, UK, Shell…", value: this.f.q, ariaLabel: "Search scholarships" });
    q.addEventListener("input", () => { this.f.q = q.value; draw(); });
    draw();
    return el("div", { className: "sc-wrap" },
      el("div", { className: "card sc-filters" }, levels, el("div", { className: "sc-frow" }, q, el("label", { className: "pp-check" }, open, " Open now")), count),
      box);
  }

  card(s) {
    const st = statusOf(s);
    const saved = Boolean(this.s.saved[s.id]);
    const star = btn(saved ? "★ Saved" : "☆ Save", `btn btn-sm ${saved ? "" : "btn-ghost"}`, () => {
      if (this.s.saved[s.id]) delete this.s.saved[s.id];
      else { this.s.saved[s.id] = { done: [], deadline: "", note: "", at: Date.now() }; this.o.toast("Saved to My applications. Tick off each step as you go.", "⭐"); }
      this.save();
      this.render();
    });
    star.setAttribute("aria-pressed", saved);
    const link = el("a", { className: "btn btn-sm", href: safeUrl(s.url), target: "_blank", rel: "noopener noreferrer", textContent: "Official website ↗" });
    return el("article", { className: "card sc-card" },
      el("div", { className: "sc-top" }, el("span", { className: `sc-st ${st.tone}`, textContent: st.label })),
      el("h3", { textContent: s.name }),
      el("p", { className: "sc-prov", textContent: `${s.provider} · ${LEVELS[s.level]} · ${s.where || ""}` }),
      s.gives ? el("p", { className: "sc-gives" }, el("b", { textContent: "💰 " }), s.gives) : "",
      el("dl", { className: "sc-facts" },
        el("dt", { textContent: "Deadline" }), el("dd", { textContent: s.deadline ? niceDate(s.deadline) : s.opens || "Check the official site" })),
      s.eligibility?.length ? el("div", { className: "sc-elig" }, el("b", { textContent: "Who can apply" }),
        el("ul", {}, ...s.eligibility.slice(0, 2).map((x) => el("li", { textContent: x }))),
        s.eligibility.length > 2 ? el("details", {}, el("summary", { textContent: `${s.eligibility.length - 2} more requirement${s.eligibility.length === 3 ? "" : "s"}` }), el("ul", {}, ...s.eligibility.slice(2).map((x) => el("li", { textContent: x })))) : "") : "",
      s.fields?.length && !(s.fields.length === 1 && /^any$/i.test(s.fields[0])) ? el("div", { className: "sc-fields" }, ...s.fields.map((f) => el("span", { textContent: f }))) : "",
      s.note ? el("p", { className: "sc-note", textContent: `ℹ️ ${s.note}` }) : "",
      el("div", { className: "sc-btns" }, link, star),
      el("small", { className: "sc-checked", textContent: `Details last checked on the official site: ${s.checked ? niceDate(s.checked) : "unknown"}${s.confidence === "medium" ? " · some dates are from last year: confirm on the official site" : ""}` }));
  }

  /* ---------- my applications ---------- */
  mine() {
    const list = Object.entries(this.s.saved).map(([id, a]) => ({ s: this.items.find((x) => x.id === id), a })).filter((x) => x.s);
    if (!list.length) return el("div", { className: "card" }, el("h2", { className: "pp-h", textContent: "Nothing saved yet" }),
      el("p", { className: "cg-sub", textContent: "Tap ☆ Save on a scholarship to keep track of it here, with a countdown to its deadline and a checklist of what to prepare." }),
      btn("See all scholarships", "btn", () => { this.tab = "all"; this.render(); }));
    const when = (x) => daysTo(x.s.deadline || x.a.deadline) ?? 9999;
    list.sort((a, b) => when(a) - when(b));
    return el("div", { className: "sc-list" }, el("p", { className: "pp-sync", textContent: this.o.syncNote?.() || "" }), ...list.map(({ s, a }) => {
      const deadline = s.deadline || a.deadline;
      const left = daysTo(deadline);
      const done = new Set(a.done || []);
      const pct = Math.round((done.size / CHECKLIST.length) * 100);
      const barI = el("i", { style: `width:${pct}%` });
      const prog = el("span", { textContent: `${done.size} of ${CHECKLIST.length} done` });
      const checks = el("ul", { className: "sc-checks" }, ...CHECKLIST.map((c, k) => {
        const box = el("input", { type: "checkbox", checked: done.has(k) });
        box.addEventListener("change", () => {
          if (box.checked) done.add(k); else done.delete(k);
          a.done = [...done];
          this.save();
          barI.style.width = `${Math.round((done.size / CHECKLIST.length) * 100)}%`;
          prog.textContent = `${done.size} of ${CHECKLIST.length} done`;
          if (done.size === CHECKLIST.length) this.o.toast("Every step done. Good luck! 🍀", "🎉");
        });
        return el("li", {}, el("label", {}, box, ` ${c}`));
      }));
      const own = el("input", { type: "date", className: "cg-input", value: a.deadline || "", ariaLabel: "Your deadline" });
      own.addEventListener("change", () => { a.deadline = own.value; this.save(); this.render(); });
      const note = el("textarea", { className: "cg-input sc-notes", rows: 2, maxLength: 1000, placeholder: "Notes: who's writing your letter, your login, what's left…", value: a.note || "" });
      note.addEventListener("change", () => { a.note = note.value; this.save(); });
      return el("article", { className: "card sc-card" },
        el("div", { className: "sc-count-big" + (left != null && left >= 0 && left <= 14 ? " soon" : "") },
          el("b", { textContent: left == null ? "–" : left < 0 ? "Closed" : String(left) }),
          el("span", { textContent: left == null ? "No deadline yet" : left < 0 ? `Closed ${niceDate(deadline)}` : `day${left === 1 ? "" : "s"} left · ${niceDate(deadline)}` })),
        el("h3", { textContent: s.name }),
        el("p", { className: "sc-prov", textContent: `${s.provider} · ${statusOf(s).label}` }),
        el("div", { className: "sc-progress" }, prog, el("span", { className: "pp-bar" }, barI)),
        checks,
        s.deadline ? "" : el("label", { className: "cg-field" }, el("span", { textContent: "Deadline (from the official site, when it's announced)" }), own),
        note,
        el("div", { className: "sc-btns" }, el("a", { className: "btn btn-sm", href: safeUrl(s.url), target: "_blank", rel: "noopener noreferrer", textContent: "Official website ↗" }),
          btn("✍️ Get essay feedback", "btn btn-ghost btn-sm", () => { this.essayFor = s.id; this.tab = "essay"; this.render(); }),
          btn("Remove", "btn btn-ghost btn-sm", () => { delete this.s.saved[s.id]; this.save(); this.render(); })));
    }));
  }

  /* ---------- essay helper ---------- */
  essay() {
    const pick = el("select", { className: "cg-input", ariaLabel: "Scholarship" }, el("option", { value: "", textContent: "Not sure yet / another scholarship" }),
      ...this.items.map((s) => el("option", { value: s.id, textContent: s.name, selected: s.id === this.essayFor })));
    const question = el("input", { className: "cg-input", maxLength: 600, placeholder: "e.g. Why do you deserve this scholarship? (optional)", ariaLabel: "Essay question" });
    const text = el("textarea", { className: "cg-input sc-essay", rows: 12, maxLength: 12000, placeholder: "Paste your essay or personal statement here…", ariaLabel: "Your essay" });
    const words = el("small", { className: "cg-sub", textContent: "0 words" });
    text.addEventListener("input", () => { const n = text.value.trim() ? text.value.trim().split(/\s+/).length : 0; words.textContent = `${n} word${n === 1 ? "" : "s"}`; });
    const out = el("div", { className: "sc-feedback", ariaLive: "polite" });
    const go = btn("Get feedback", "btn", async () => {
      const s = this.items.find((x) => x.id === pick.value);
      go.disabled = true;
      out.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Reading your essay…"));
      let data;
      try {
        const res = await this.o.fetcher("/api/questions", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "essay", essay: text.value, question: question.value || undefined, scholarship: s ? `${s.name} (${s.provider})` : undefined, level: s?.level }),
        });
        data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
        if (!res.ok && !data.error) data.error = "That didn't work this time. Please try again in a moment.";
      } catch {
        data = { error: "Couldn't reach the server. Check your internet connection." };
      }
      go.disabled = false;
      if (data.error) {
        if (this.o.onNeedSignIn(data)) data.error = "Please sign in first, then try again.";
        return out.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${data.error}` }));
      }
      if (!data.feedback.demo) this.o.onUsed?.();
      out.replaceChildren(this.feedback(data.feedback));
      out.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return el("div", { className: "sc-wrap" },
      el("div", { className: "card" },
        el("h2", { className: "pp-h", textContent: "✍️ Make your essay stronger" }),
        el("p", { className: "cg-sub", textContent: "Paste your own essay and get honest feedback on what to improve. The AI won't write it for you: many scholarships reject essays written by someone else, and your own story is what wins." }),
        el("label", { className: "cg-field" }, el("span", { textContent: "Scholarship" }), pick),
        el("label", { className: "cg-field" }, el("span", { textContent: "The essay question" }), question),
        el("label", { className: "cg-field" }, el("span", { textContent: "Your essay" }), text),
        el("div", { className: "sc-frow" }, words, go),
        el("p", { className: "sv-note", textContent: "🔒 Leave out your phone number, address and ID numbers. Uses 1 of your daily AI questions." })),
      out);
  }

  feedback(f) {
    const sec = (title, ...kids) => el("div", { className: "sc-fb" }, el("h3", { textContent: title }), ...kids);
    return el("div", { className: "card" },
      el("div", { className: "sc-rating" }, el("span", { textContent: "Overall:" }), el("b", { textContent: f.rating })),
      el("p", { textContent: f.overall }),
      f.strengths.length ? sec("✅ What works", el("ul", {}, ...f.strengths.map((x) => el("li", { textContent: x })))) : "",
      sec("🔧 What to improve", el("ol", {}, ...f.improve.map((x) => el("li", {}, el("b", { textContent: x.point }), el("br"), x.how)))),
      f.edits.length ? sec("✏️ Small wording fixes", el("ul", { className: "sc-edits" }, ...f.edits.map((x) => el("li", {}, el("s", { textContent: x.original }), " → ", el("b", { textContent: x.better }))))) : "",
      f.checklist.length ? sec("📋 Before you submit", el("ul", {}, ...f.checklist.map((x) => el("li", { textContent: x })))) : "");
  }

  /* ---------- avoiding scams ---------- */
  scams() {
    const tips = [
      ["💸", "Be very careful with fees.", "Almost all real scholarships are free to apply for. A few have an official application fee, stated on their own website (for example UWC). Never pay a \"processing\" or \"release\" fee to claim a scholarship, and never pay into a person's account."],
      ["🔗", "Apply only on the official website.", "Use the link on the organisation's own site. Be careful with links sent on WhatsApp, Telegram or Facebook, even from friends."],
      ["🔑", "Never share passwords or BVN.", "No scholarship needs your bank PIN, BVN, card details or email password."],
      ["⏰", "\"Apply in 24 hours!\" is a warning.", "Scammers rush you so you don't check. Real deadlines are published weeks ahead."],
      ["🎁", "You can't win what you didn't apply for.", "A message saying you've \"won\" a scholarship you never applied for is fake."],
      ["📧", "Check the email address.", "Official emails come from the organisation's own domain, not a free Gmail or Yahoo address."],
      ["🧑‍🏫", "Ask someone you trust.", "Not sure? Show it to a teacher, lecturer or your school's scholarship office before you send anything."],
    ];
    return el("div", { className: "card" },
      el("h2", { className: "pp-h", textContent: "🚩 How to spot a fake scholarship" }),
      el("ul", { className: "sc-tips" }, ...tips.map(([i, t, d]) => el("li", {}, el("span", { className: "sc-tip-i", textContent: i, ariaHidden: "true" }), el("div", {}, el("b", { textContent: t }), el("p", { textContent: d }))))));
  }
}
