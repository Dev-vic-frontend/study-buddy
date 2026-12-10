// Past questions: upload an old exam paper (PDF or photos) or type its questions. The AI solves
// every question step by step, then writes new practice questions in the same style.
// Solved papers are kept with the study set (the last few), to open again or download as a PDF.

import * as pdf from "./pdf.js";

export const MAX_PAPERS = 6;
const MAX_PAPER_CHARS = 60_000; // matches api/past.js

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const btn = (text, cls = "btn btn-ghost", onClick) => {
  const b = el("button", { type: "button", className: cls, textContent: text });
  if (onClick) b.addEventListener("click", onClick);
  return b;
};

/** What a question and its solution sound like, read aloud. */
export function solutionSpeech(q, label) {
  return [
    `${label}. ${q.question}`,
    q.steps.length ? `Solution. ${q.steps.map((s, i) => `Step ${i + 1}. ${s}`).join(" ")}` : "",
    `The answer is: ${q.answer}`,
    q.tip ? `Tip. ${q.tip}` : "",
  ].filter(Boolean).join("\n");
}

export class PastPapers {
  /**
   * o: { getState, save, fetcher, readFiles(files, onProgress) -> { name, text },
   *      onNeedSignIn(body), toast, listenButton(getText) -> button, onUsed() }
   */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.open = null; // index of the paper on screen
    this.view = "solutions";
    this.busy = false;
  }

  get papers() {
    const st = this.o.getState();
    st.papers ??= [];
    return st.papers;
  }

  load() {
    this.open = null;
    this.busy = false;
    this.render();
  }

  render() {
    if (this.busy) return;
    if (this.open != null && this.papers[this.open]) return this.renderPaper(this.papers[this.open]);
    this.open = null;
    this.renderSetup();
  }

  renderSetup(error = "") {
    const file = el("input", { type: "file", accept: "application/pdf,.pdf,image/*", multiple: true, className: "sr-only", tabIndex: -1 });
    file.addEventListener("change", () => { if (file.files.length) this.fromFiles([...file.files]); });
    const up = btn("📤 Upload a past paper", "btn btn-primary", () => { file.value = ""; file.click(); });
    const typed = el("textarea", { className: "pq-text", rows: 6, placeholder: "1. Solve dy/dx = 2xy, given y(0) = 1.\n2. Find the general solution of y'' - 3y' + 2y = 0." });
    const typeBox = el("div", { className: "pq-type", hidden: true },
      el("label", { textContent: "Type or paste the questions:" }), typed,
      btn("Solve these questions", "btn btn-primary", () => {
        const text = typed.value.trim();
        if (text.length < 20) return this.o.toast("Please type at least one full question.", "⚠️");
        this.solve("Typed questions", text);
      }));
    const typeBtn = btn("⌨️ Type the questions instead", "btn btn-ghost", () => { typeBox.hidden = !typeBox.hidden; if (!typeBox.hidden) typed.focus(); });

    const list = this.papers.map((p, i) => {
      const openB = btn("Open →", "btn btn-ghost btn-sm", () => { this.open = i; this.view = "solutions"; this.render(); });
      const del = btn("✕", "btn btn-ghost btn-sm pq-del", () => {
        if (!confirm(`Delete "${p.name}" and its solutions?`)) return;
        this.papers.splice(i, 1);
        this.o.save();
        this.render();
      });
      del.title = "Delete";
      del.setAttribute("aria-label", `Delete ${p.name}`);
      const when = new Date(p.at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
      return el("li", {},
        el("div", { className: "pq-li-main" }, el("b", { textContent: p.name }),
          el("small", { textContent: `${p.questions.length} solved · ${p.practice.length} to practise · ${when}${p.demo ? " · demo" : ""}` })),
        openB, del);
    });

    this.root.replaceChildren(
      el("div", { className: "card pq-setup" },
        el("h2", { textContent: "📄 Past questions" }),
        el("p", { textContent: "Upload an old exam paper for this course. The AI solves every question step by step, then writes new questions in the same style for you to practise." }),
        el("p", { className: "muted", textContent: "A PDF or photos of the paper work (choose several photos for several pages). Each paper uses 1 of your daily study sets." }),
        error ? el("p", { className: "pq-error", role: "alert", textContent: error }) : "",
        el("div", { className: "hero-actions" }, up, typeBtn, file),
        typeBox),
      list.length ? el("div", { className: "card pq-list" }, el("h3", { textContent: "Your past papers" }), el("ul", {}, ...list)) : "",
    );
  }

  status(title, line) {
    this.root.replaceChildren(el("div", { className: "card pq-work", role: "status" },
      el("div", { className: "spinner", ariaHidden: "true" }), el("h3", { textContent: title }), el("p", { className: "muted", textContent: line })));
  }

  async fromFiles(files) {
    if (this.busy) return;
    this.busy = true;
    this.status("Reading your past paper…", "Scanned pages and photos take a few seconds each.");
    let read;
    try {
      read = await this.o.readFiles(files, (line) => this.status("Reading your past paper…", line));
    } catch (e) {
      this.busy = false;
      return this.renderSetup(e.message || "Couldn't read this file.");
    }
    this.busy = false;
    if (!read.text || read.text.replace(/\[Page \d+\]/g, "").trim().length < 20) {
      return this.renderSetup("No questions could be read from this file. Try clearer photos, or type the questions in.");
    }
    this.solve(read.name, read.text);
  }

  async solve(name, paper) {
    if (this.busy) return;
    const st = this.o.getState();
    let cut = false;
    if (paper.length > MAX_PAPER_CHARS) { paper = paper.slice(0, MAX_PAPER_CHARS); cut = true; }
    this.busy = true;
    this.status("Solving your past paper…", "The AI is working through every question and writing practice questions. This can take 1 to 2 minutes.");
    let res, data;
    try {
      res = await this.o.fetcher("/api/past", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: st.title, paper, notes: st.text || "" }),
      });
      data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
    } catch {
      data = { error: "Couldn't reach the server. Check your internet connection." };
    }
    this.busy = false;
    if (!res?.ok || data.error) {
      if (this.o.onNeedSignIn(data)) return this.renderSetup("Please sign in first, then try again.");
      return this.renderSetup(data.error || "Something went wrong. Please try again.");
    }
    const entry = { name: name.slice(0, 120), at: Date.now(), questions: data.questions, practice: data.practice || [], ...(data.demo ? { demo: true } : {}), ...(cut ? { cut: true } : {}) };
    this.papers.unshift(entry);
    this.papers.splice(MAX_PAPERS);
    this.o.save();
    this.o.onUsed?.();
    this.open = 0;
    this.view = "solutions";
    this.render();
    this.o.toast(`${entry.questions.length} question${entry.questions.length === 1 ? "" : "s"} solved.`, "✅");
  }

  /** One question: the question, then (after "Show solution") the steps, answer and tip. */
  item(q, label, startOpen) {
    const sol = el("div", { className: "pq-sol", hidden: !startOpen },
      q.steps.length ? el("ol", { className: "worked-steps" }, ...q.steps.map((s) => el("li", { textContent: s }))) : "",
      el("p", { className: "worked-a" }, el("strong", { textContent: "Answer: " }), q.answer),
      q.tip ? el("p", { className: "pq-tip", textContent: `💡 ${q.tip}` }) : "");
    const show = btn(startOpen ? "Hide solution" : "Show solution", "btn btn-ghost btn-sm", () => {
      sol.hidden = !sol.hidden;
      show.textContent = sol.hidden ? "Show solution" : "Hide solution";
    });
    return el("div", { className: "card pq-item" },
      el("div", { className: "pq-head" }, el("span", { className: "pq-num", textContent: label }), el("span", { className: "chip-sm", textContent: q.topic })),
      el("p", { className: "pq-q", textContent: q.question }),
      el("div", { className: "pq-actions" }, show, this.o.listenButton(() => solutionSpeech(q, label))),
      sol);
  }

  renderPaper(p) {
    const back = btn("← All past papers", "btn btn-ghost btn-sm", () => { this.open = null; this.render(); });
    const save = btn("⬇️ Download as PDF", "btn btn-ghost btn-sm");
    save.addEventListener("click", () => pdf.fromButton(save, () => this.savePdf(p), this.o.toast));
    const seg = el("div", { className: "seg pq-seg", role: "group" },
      ...[["solutions", `Solutions (${p.questions.length})`], ["practice", `Practise (${p.practice.length})`]].map(([v, t]) => {
        const b = btn(t, "seg-btn" + (this.view === v ? " on" : ""), () => { this.view = v; this.renderPaper(p); });
        b.setAttribute("aria-pressed", String(this.view === v));
        return b;
      }));
    const items = this.view === "solutions"
      ? p.questions.map((q) => this.item(q, `Question ${q.number}`, true))
      : p.practice.map((q, i) => this.item(q, `Practice ${i + 1}`, false));
    this.root.replaceChildren(
      el("div", { className: "card pq-top" },
        el("div", { className: "pq-top-row" }, back, save),
        el("h2", { textContent: `📄 ${p.name}` }),
        el("p", { className: "muted", textContent: this.view === "solutions"
          ? "Every question in the paper, solved step by step. Try one yourself first, then check the working."
          : "New questions in the same style as this paper. Solve them on paper, then tap Show solution to check." }),
        p.cut ? el("p", { className: "muted", textContent: "This paper was very long, so only its first part was solved." }) : "",
        p.demo ? el("p", { className: "muted", textContent: "🧪 Demo mode: the AI isn't connected, so the questions aren't really solved." }) : "",
        seg),
      ...(items.length ? items : [el("div", { className: "card" }, el("p", { textContent: "No practice questions were made for this paper." }))]),
    );
  }

  /** The solved paper, then the practice questions, with their answers on a new page. */
  async savePdf(p) {
    const st = this.o.getState();
    const esc = pdf.esc;
    const sol = (q) => `${q.steps.length ? `<ol>${q.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}<p><b>Answer:</b> ${esc(q.answer)}</p>${q.tip ? `<p class="muted">Tip: ${esc(q.tip)}</p>` : ""}`;
    const qText = (q) => esc(q.question).replace(/\n/g, "<br>");
    let body = `<h2>Past paper: ${esc(p.name)}</h2><p class="muted">Every question solved step by step.</p>` +
      p.questions.map((q) => `<div class="box"><div><span class="num">Question ${esc(q.number)}.</span> ${qText(q)}</div><div class="fc-a">${sol(q)}</div></div>`).join("");
    if (p.practice.length) {
      body += `<h2 style="break-before:page">Practice questions (${p.practice.length})</h2><p class="muted">New questions in the same style. Solve them, then check the answers at the end.</p>` +
        p.practice.map((q, i) => `<div class="box"><span class="num">${i + 1}.</span> ${qText(q)}</div>`).join("") +
        `<div class="key"><h2>Practice answers</h2>${p.practice.map((q, i) => `<div class="box"><b>${i + 1}.</b>${sol(q)}</div>`).join("")}</div>`;
    }
    await pdf.savePdf({ title: st.title || "Study set", kind: "Past questions", body: await pdf.withMath(body), toast: this.o.toast });
  }
}
