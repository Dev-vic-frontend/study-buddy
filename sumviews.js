// The summary in three lengths, and "Explain this part".
//  - 📄 1-page sheet: only what matters most, for the night before the exam (made by the AI once, then kept).
//  - 📘 Normal: the study set's own summary (app.js draws it).
//  - 📚 Detailed: a deeper explanation of every chapter, with real-life examples, common mistakes and exam tips.
//  - Highlight any part of the summary and tap "Explain this" to get just that part in simpler words.

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const MAX_TEXT = 150_000; // enough of the document for one highlighted part
const MAX_PASSAGE = 1500;
const bare = (f) => f.trim().replace(/^(\$\$|\\\[|\\\(|\$)/, "").replace(/(\$\$|\\\]|\\\)|\$)$/, "").trim();
const chTitle = (t) => t.replace(/^\s*\d+[.):]\s+/, "");

// how the 1-page sheet and the detailed summary look in the PDF
const PDF_CSS = `.sheet-head h2{display:none}.sheet-head small{display:none}.sheet-grid{columns:2;column-gap:12px;font-size:9.5pt;line-height:1.35}
.sheet-box{break-inside:avoid;display:inline-block;width:100%;box-sizing:border-box;border:1px solid #d9d6f5;border-radius:8px;padding:7px 10px;margin:0 0 8px}
.sheet-box h3{margin:0 0 4px;font-size:10.5pt}.sheet-box ol,.sheet-box ul{margin:0;padding-left:16px}.sheet-must{background:#f4f2ff}
.sheet-formula small{display:block;color:#555}.sheet-defs dt{font-weight:700;display:inline}.sheet-defs dt:after{content:": "}.sheet-defs dd{display:inline;margin:0}
.sheet-defs dl>div{margin-bottom:3px}.dv-box{border:1px solid #ddd;border-radius:8px;padding:6px 10px;margin:8px 0;break-inside:avoid}.dv-tag{font-weight:700}
.dv>h2{display:none}details>summary{list-style:none;font-weight:700;font-size:13pt;margin-top:14px}.ch-num:after{content:". "}`;

const MODES = {
  sheet: { label: "1-page revision sheet", wait: "Writing your 1-page revision sheet… about 30 seconds.", pdf: "Revision sheet" },
  detailed: { label: "detailed summary", wait: "Writing your detailed summary, chapter by chapter… this can take up to 2 minutes for long notes.", pdf: "Detailed summary" },
};

/**
 * o: { root, normal, alt, switcher, fetcher, getState, save, persist, onNeedSignIn, onUsed, renderMath, toast, askTutor, onMode }
 */
export class SummaryViews {
  constructor(o) {
    this.o = o;
    this.mode = "normal";
    this.pending = new Map(); // "setKey:mode" -> request in progress
    this.buttons = [...o.switcher.querySelectorAll("[data-mode]")];
    for (const b of this.buttons) b.addEventListener("click", () => this.setMode(b.dataset.mode));
    o.switcher.addEventListener("keydown", (e) => {
      const i = this.buttons.findIndex((b) => b.dataset.mode === this.mode);
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = this.buttons[(i + step + this.buttons.length) % this.buttons.length];
      this.setMode(next.dataset.mode);
      next.focus();
    });
    this.explainer = new Explainer(o);
  }

  /** A new study set was opened: start on the normal summary. */
  reset() {
    this.setMode("normal");
  }

  setMode(mode) {
    this.mode = mode;
    for (const b of this.buttons) {
      const on = b.dataset.mode === mode;
      b.setAttribute("aria-checked", on);
      b.tabIndex = on ? 0 : -1;
    }
    this.o.normal.hidden = mode !== "normal";
    this.o.alt.hidden = mode === "normal";
    this.o.onMode?.(mode);
    if (mode !== "normal") this.renderAlt();
  }

  extra() {
    const st = this.o.getState();
    st.set.extra ||= {};
    return st.set.extra;
  }

  renderAlt() {
    const mode = this.mode;
    const have = this.extra()[mode];
    if (have) return this.draw(mode, have);
    const key = `${this.o.getState().id || this.o.getState().title}:${mode}`;
    if (this.pending.has(key)) return this.waiting(mode);
    // Nothing yet: say what it is and make it on a tap (it uses one of the day's AI questions).
    const go = el("button", { type: "button", className: "btn", textContent: mode === "sheet" ? "📄 Make my 1-page sheet" : "📚 Make my detailed summary" });
    go.addEventListener("click", () => this.make(mode));
    this.o.alt.replaceChildren(el("div", { className: "card sv-start" },
      el("div", { className: "sv-big", textContent: mode === "sheet" ? "📄" : "📚", ariaHidden: "true" }),
      el("h2", { textContent: mode === "sheet" ? "A 1-page revision sheet" : "A detailed summary" }),
      el("p", { textContent: mode === "sheet"
        ? "Only what matters most, on one page: must-know facts, each topic in a few words, formulas, definitions and exam tips. Perfect for the night before the exam. Print it or save it as a PDF."
        : "A deeper explanation of every chapter, with real-life examples, worked examples, common mistakes and exam tips. Best when a topic is new or hard for you." }),
      go,
      el("p", { className: "sv-note", textContent: "Uses 1 of today's AI questions. It's saved with your study set, so you only make it once." })));
  }

  waiting(mode) {
    this.o.alt.replaceChildren(el("div", { className: "card sv-start", role: "status" },
      el("div", { className: "sv-spin", ariaHidden: "true" }),
      el("p", { textContent: MODES[mode].wait })));
  }

  async make(mode) {
    const st = this.o.getState();
    const key = `${st.id || st.title}:${mode}`;
    if (this.pending.has(key)) return;
    this.waiting(mode);
    const job = (async () => {
      let data;
      try {
        const res = await this.o.fetcher("/api/summary", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, title: st.title, text: st.text || "" }),
        });
        data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
        if (!res.ok && !data.error) data.error = "Something went wrong. Please try again.";
      } catch {
        data = { error: "Couldn't reach the server. Check your internet connection." };
      }
      return data;
    })();
    this.pending.set(key, job);
    const data = await job;
    this.pending.delete(key);
    if (data.error) {
      const msg = this.o.onNeedSignIn(data) ? "Please sign in first, then try again." : data.error;
      if (this.o.getState() === st && this.mode === mode) {
        const again = el("button", { type: "button", className: "btn", textContent: "Try again" });
        again.addEventListener("click", () => this.make(mode));
        this.o.alt.replaceChildren(el("div", { className: "card sv-start" }, el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${msg}` }), again));
      } else this.o.toast(msg, "⚠️");
      return;
    }
    st.set.extra ||= {};
    st.set.extra[mode] = { ...data[mode], ...(data.demo ? { demo: true } : {}) };
    if (!data.demo) this.o.onUsed?.();
    if (this.o.getState() === st) {
      this.o.save();
      this.o.persist(st);
      if (this.mode === mode) this.draw(mode, st.set.extra[mode]);
      else this.o.toast(`Your ${MODES[mode].label} is ready.`, "✨");
    }
  }

  draw(mode, data) {
    const content = mode === "sheet" ? sheetView(data, this.o.getState().title) : detailedView(data);
    const redo = el("button", { type: "button", className: "linklike sv-redo no-pdf", textContent: "↻ Write it again" });
    redo.addEventListener("click", () => {
      if (!confirm(`Write the ${MODES[mode].label} again? It uses 1 of today's AI questions.`)) return;
      delete this.extra()[mode];
      this.make(mode);
    });
    this.o.alt.replaceChildren(content,
      data.demo ? el("p", { className: "sv-note no-pdf", textContent: "🧪 Demo mode: built from your notes' own sentences. With the AI on, it's written for you." }) : "",
      el("div", { className: "sv-foot no-pdf" }, redo));
    this.o.renderMath(this.o.alt);
  }

  /** For "Download as PDF": the 1-page sheet or detailed summary, or null on the normal summary. */
  async pdfBody() {
    if (this.mode === "normal" || !this.extra()[this.mode]) return null;
    await this.o.renderMath(this.o.alt);
    const copy = this.o.alt.cloneNode(true);
    copy.querySelectorAll(".no-pdf").forEach((n) => n.remove());
    copy.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
    return { kind: MODES[this.mode].pdf, body: copy.innerHTML, css: PDF_CSS };
  }
}

function sheetView(s, title) {
  const box = (cls, heading, ...kids) => el("section", { className: `sheet-box ${cls}` }, el("h3", { textContent: heading }), ...kids);
  return el("div", { className: "card sheet" },
    el("div", { className: "sheet-head" }, el("h2", { textContent: "📄 1-page revision sheet" }), el("small", { textContent: title || "" })),
    el("div", { className: "sheet-grid" },
      box("sheet-must", "⭐ Must know", el("ol", {}, ...s.must_know.map((t) => el("li", { textContent: t })))),
      s.topics.length ? box("sheet-topics", "🧩 Topic by topic", ...s.topics.map((t) => el("div", { className: "sheet-topic" },
        el("b", { textContent: chTitle(t.title) }), el("ul", {}, ...t.points.map((p) => el("li", { textContent: p })))))) : "",
      s.formulas.length ? box("sheet-formulas", "🧮 Formulas", ...s.formulas.map((f) => el("div", { className: "sheet-formula" },
        el("span", { className: "sf-name", textContent: `${f.name}: ` }), el("span", { textContent: `\\(${bare(f.formula)}\\)` }),
        f.note ? el("small", { textContent: f.note }) : ""))) : "",
      s.definitions.length ? box("sheet-defs", "📖 Definitions", el("dl", {}, ...s.definitions.map((t) => el("div", {}, el("dt", { textContent: t.term }), el("dd", { textContent: t.definition }))))) : "",
      s.exam_tips.length ? box("sheet-tips", "🎯 Exam tips", el("ul", {}, ...s.exam_tips.map((t) => el("li", { textContent: t })))) : ""));
}

function detailedView(d) {
  const toc = el("ol", { className: "ch-toc no-pdf" }, ...d.chapters.map((c, i) => {
    const a = el("a", { href: `#dch-${i}`, textContent: chTitle(c.title) });
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const ch = document.getElementById(`dch-${i}`);
      ch.open = true;
      ch.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return el("li", {}, a);
  }));
  const list = (cls, heading, items) => (items.length ? el("div", { className: `dv-box ${cls}` }, el("div", { className: "dv-tag", textContent: heading }), el("ul", {}, ...items.map((t) => el("li", { textContent: t })))) : "");
  return el("div", { className: "card dv" },
    el("h2", { textContent: "📚 Detailed summary" }),
    toc,
    el("div", { className: "chapters" }, ...d.chapters.map((c, i) => el("details", { className: "chapter", id: `dch-${i}`, open: true },
      el("summary", {}, el("span", { className: "ch-num", textContent: String(i + 1) }), el("span", { className: "ch-title", textContent: chTitle(c.title) })),
      el("div", { className: "ch-body" },
        ...c.explanation.split(/\n{2,}/).map((p) => el("p", { textContent: p.trim() })),
        list("dv-life", "🌍 In real life", c.examples),
        ...c.worked_examples.map((w, k, all) => el("div", { className: "worked" },
          el("div", { className: "worked-tag", textContent: all.length > 1 ? `✏️ Worked example ${k + 1}` : "✏️ Worked example" }),
          el("p", { className: "worked-q", textContent: w.problem }),
          w.steps.length ? el("ol", { className: "worked-steps" }, ...w.steps.map((s) => el("li", { textContent: s }))) : "",
          el("p", { className: "worked-a" }, el("strong", { textContent: "Answer: " }), w.answer))),
        list("dv-mistakes", "⚠️ Common mistakes", c.common_mistakes),
        list("dv-tips", "🎯 Exam tips", c.exam_tips))))));
}

/* ---------- "Explain this part": highlight text in the summary ---------- */
class Explainer {
  constructor(o) {
    this.o = o;
    this.done = new Map(); // passage -> answer, so the same part isn't asked twice
    this.btn = el("button", { type: "button", className: "xp-float", textContent: "💡 Explain this" });
    this.btn.hidden = true;
    document.body.append(this.btn);
    // pointerdown + preventDefault keeps the highlight while the button is pressed
    this.btn.addEventListener("pointerdown", (e) => e.preventDefault());
    this.btn.addEventListener("click", () => this.open());
    let t = null;
    document.addEventListener("selectionchange", () => {
      clearTimeout(t);
      t = setTimeout(() => this.sync(), 250); // wait until the phone's selection handles stop moving
    });
    addEventListener("resize", () => this.sync());
  }

  passage() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const inside = (node.nodeType === 1 ? node : node.parentElement)?.closest?.("#p-summary");
    if (!inside || this.o.root.hidden) return null;
    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (text.length < 3) return null;
    return { text, range };
  }

  sync() {
    const p = this.passage();
    if (!p) { this.btn.hidden = true; return; }
    const r = p.range.getBoundingClientRect();
    this.btn.hidden = false;
    const w = this.btn.offsetWidth;
    // Below the highlight (a phone's copy menu sits above it), kept on screen.
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 8);
    const below = r.bottom + 10 + 44 < innerHeight;
    this.btn.style.left = `${left + scrollX}px`;
    this.btn.style.top = `${(below ? r.bottom + 10 : Math.max(8, r.top - 54)) + scrollY}px`;
    this.text = p.text;
  }

  dialog() {
    if (this.dlg) return this.dlg;
    this.dlg = el("dialog", { className: "xp-dlg", ariaLabel: "Explain this part" });
    this.dlg.addEventListener("click", (e) => { if (e.target === this.dlg) this.dlg.close(); });
    document.body.append(this.dlg);
    return this.dlg;
  }

  async open() {
    let text = this.text || "";
    this.btn.hidden = true;
    if (!text) return;
    const long = text.length > MAX_PASSAGE;
    if (long) text = `${text.slice(0, MAX_PASSAGE - 1)}…`;
    const d = this.dialog();
    const body = el("div", { className: "xp-body", role: "status" });
    const close = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Close" });
    close.addEventListener("click", () => d.close());
    const more = el("button", { type: "button", className: "btn btn-sm", textContent: "💬 Ask the tutor more" });
    more.addEventListener("click", () => {
      d.close();
      this.o.askTutor(`Can you explain more about this part of my notes: "${text.length > 300 ? `${text.slice(0, 300)}…` : text}"`);
    });
    d.replaceChildren(
      el("div", { className: "xp-title", textContent: "💡 Explain this part" }),
      el("blockquote", { className: "xp-quote", textContent: text }),
      long ? el("p", { className: "sv-note", textContent: `Only the first ${MAX_PASSAGE} letters are explained. Highlight a smaller part for a closer look.` }) : "",
      body,
      el("div", { className: "xp-actions" }, close, more));
    d.showModal();
    getSelection()?.removeAllRanges();
    if (this.done.has(text)) return this.show(body, this.done.get(text));
    body.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Thinking…"));
    const st = this.o.getState();
    let data;
    try {
      const res = await this.o.fetcher("/api/summary", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "explain", title: st.title, text: (st.text || "").slice(0, MAX_TEXT), passage: text }),
      });
      data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
      if (!res.ok && !data.error) data.error = "Something went wrong. Please try again.";
    } catch {
      data = { error: "Couldn't reach the server. Check your internet connection." };
    }
    if (data.error) {
      const msg = this.o.onNeedSignIn(data) ? "Please sign in first, then try again." : data.error;
      body.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${msg}` }));
      return;
    }
    this.done.set(text, data);
    if (!data.demo) this.o.onUsed?.();
    this.show(body, data);
  }

  show(body, r) {
    body.replaceChildren(
      ...r.explanation.split(/\n{2,}/).map((p) => el("p", { textContent: p.trim() })),
      r.example ? el("div", { className: "dv-box dv-life" }, el("div", { className: "dv-tag", textContent: "🌍 For example" }), el("p", { textContent: r.example })) : "",
      r.demo ? el("p", { className: "sv-note", textContent: "🧪 Demo mode: connect the AI for a real explanation." }) : "");
    this.o.renderMath(body);
  }
}
