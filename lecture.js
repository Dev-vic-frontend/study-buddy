// For lecturers: upload rough notes (PDFs, scans or photos of handwriting), add the course
// details, and the AI writes a professional lecture note. It can be edited in place, downloaded
// as a PDF to share with students, or turned into a study set. Notes are kept on this device.

import * as pdf from "./pdf.js";
import { renderMath } from "./math.js";
import { renderMarkdown } from "./markdown.js";

const STORE = "sb-lectures";
const MAX_SAVED = 12;
const LEVELS = ["", "100 Level", "200 Level", "300 Level", "400 Level", "500 Level", "Postgraduate", "Diploma / ND", "HND", "Secondary school"];

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const btn = (text, cls, onClick) => {
  const b = el("button", { type: "button", className: cls, textContent: text });
  if (onClick) b.addEventListener("click", onClick);
  return b;
};
const esc = pdf.esc;
const md = (t) => renderMarkdown(t);

/** The lecture note as plain text (to make a study set from it). */
export function noteText(n, c = {}) {
  const out = [[c.code, c.title].filter(Boolean).join(": "), n.title, n.overview,
    n.objectives.length ? `Learning objectives:\n${n.objectives.map((o) => `- ${o}`).join("\n")}` : ""];
  n.sections.forEach((s) => {
    out.push(s.heading, s.body);
    s.examples.forEach((e) => out.push(`${e.title}: ${e.problem}\n${e.steps.join("\n")}\nAnswer: ${e.answer}`));
  });
  if (n.summary.length) out.push(`Summary:\n${n.summary.map((s) => `- ${s}`).join("\n")}`);
  if (n.key_terms.length) out.push(`Key terms:\n${n.key_terms.map((t) => `${t.term}: ${t.definition}`).join("\n")}`);
  return out.filter(Boolean).join("\n\n");
}

/** The note as HTML (the same for the screen and the PDF). Text is escaped; math is drawn afterwards. */
export function noteHtml(n, c = {}, { answers = "details" } = {}) {
  const head = `<header class="ln-cover">
    ${c.institution ? `<p class="ln-inst">${esc(c.institution)}</p>` : ""}
    ${c.code || c.title ? `<p class="ln-course">${esc([c.code, c.title].filter(Boolean).join(": "))}</p>` : ""}
    <h1>${esc(n.title)}</h1>
    <p class="ln-meta">${[c.level, c.lecturer ? `Lecturer: ${c.lecturer}` : "", c.date].filter(Boolean).map(esc).join(" · ")}</p>
  </header>`;
  const list = (items, tag = "ul") => `<${tag}>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</${tag}>`;
  let h = head;
  if (n.overview) h += `<h2>Overview</h2>${md(n.overview)}`;
  if (n.objectives.length) h += `<h2>Learning objectives</h2><p>By the end of this lecture, students should be able to:</p>${list(n.objectives, "ol")}`;
  if (n.prerequisites.length) h += `<h2>Before this lecture</h2><p>Students should already know:</p>${list(n.prerequisites)}`;
  for (const s of n.sections) {
    h += `<h2>${esc(s.heading)}</h2>${md(s.body)}`;
    for (const f of s.figures) h += `<div class="ln-figure">🖼️ ${esc(f)}</div>`;
    for (const e of s.examples) {
      h += `<div class="ln-example"><div class="ln-ex-title">${esc(e.title)}</div><p>${esc(e.problem)}</p>` +
        `${e.steps.length ? `<p class="ln-sol">Solution</p><ol>${e.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}` +
        `<p><b>Answer:</b> ${esc(e.answer)}</p></div>`;
    }
  }
  if (n.summary.length) h += `<h2>Summary</h2>${list(n.summary)}`;
  if (n.key_terms.length) h += `<h2>Key terms</h2><dl class="ln-terms">${n.key_terms.map((t) => `<dt>${esc(t.term)}</dt><dd>${esc(t.definition)}</dd>`).join("")}</dl>`;
  if (n.exercises.length) {
    h += `<h2>Tutorial questions</h2><ol class="ln-ex">${n.exercises.map((e) => `<li>${esc(e.question)}</li>`).join("")}</ol>`;
    const key = `<ol class="ln-ex">${n.exercises.map((e) => `<li>${esc(e.answer)}</li>`).join("")}</ol>`;
    h += answers === "page" ? `<div class="key"><h2>Answers to the tutorial questions</h2>${key}</div>`
      : answers === "details" ? `<details class="ln-answers"><summary>Answers to the tutorial questions</summary>${key}</details>` : "";
  }
  return h;
}

const PDF_CSS = `
  .ln-cover { text-align: center; border-bottom: 3px solid #6d28d9; padding-bottom: 14px; margin-bottom: 18px; }
  .ln-cover h1 { font-size: 22pt; margin: 6px 0; }
  .ln-inst { text-transform: uppercase; letter-spacing: .12em; font-size: 10pt; color: #555; margin: 0; }
  .ln-course { font-weight: 700; font-size: 13pt; margin: 4px 0 0; }
  .ln-meta { color: #555; font-size: 10pt; margin: 0; }
  .ln-figure { border: 1.5px dashed #a78bfa; border-radius: 8px; padding: 18px 12px; margin: 10px 0; color: #555; text-align: center; break-inside: avoid; }
  .ln-example { border: 1px solid #ddd6fe; background: #f5f3ff; border-radius: 8px; padding: 10px 12px; margin: 10px 0; break-inside: avoid; }
  .ln-ex-title { font-weight: 700; color: #6d28d9; }
  .ln-sol { font-weight: 700; margin: 6px 0 2px; }
  .ln-terms dt { font-weight: 700; margin-top: 6px; }
  .ln-ex li { margin-bottom: 8px; }
`;

export class LecturePage {
  /**
   * o: { readFiles(files, onProgress) -> { text, names }, fetcher, onNeedSignIn(body), toast,
   *      onBack(), makeStudySet(title, text), onUsed() }
   */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.busy = false;
    this.files = [];
  }

  get saved() {
    try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch { return []; }
  }
  set saved(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, MAX_SAVED))); } catch { this.o.toast("Your device's storage is full, so this note couldn't be kept. Download it as a PDF.", "⚠️"); }
  }

  show() {
    if (!this.busy) this.renderHome();
  }

  head(title, onBack, backText) {
    return el("div", { className: "ln-head" }, btn(backText, "btn btn-ghost btn-sm", onBack), el("h1", { textContent: title }));
  }

  renderHome(error = "") {
    const last = JSON.parse(localStorage.getItem("sb-lecturer") || "{}");
    const field = (id, label, ph, value = "") => el("label", { className: "ln-field" }, el("span", { textContent: label }),
      el("input", { id, type: "text", placeholder: ph, value, maxLength: 200, autocomplete: "off" }));
    const level = el("select", { id: "ln-level" }, ...LEVELS.map((l) => el("option", { value: l, textContent: l || "Choose…", selected: l === (last.level || "") })));
    const detail = el("div", { className: "seg-pick", role: "group" });
    let detailV = last.detail || "standard";
    for (const [v, t] of [["standard", "Standard"], ["detailed", "Detailed"]]) {
      const b = btn(t, v === detailV ? "on" : "", () => { detailV = v; [...detail.children].forEach((x) => x.classList.toggle("on", x === b)); });
      detail.append(b);
    }
    const ex = el("input", { type: "checkbox", checked: last.exercises !== false });
    const files = el("input", { type: "file", accept: "application/pdf,.pdf,image/*", multiple: true, className: "sr-only", tabIndex: -1 });
    const chosen = el("p", { className: "ln-chosen" });
    const showChosen = () => {
      chosen.textContent = this.files.length ? `✅ ${this.files.length} file${this.files.length === 1 ? "" : "s"}: ${this.files.map((f) => f.name).join(", ")}` : "";
    };
    files.addEventListener("change", () => { this.files = [...files.files]; showChosen(); });
    showChosen();
    const pick = btn("📤 Choose your notes (PDF or photos)", "btn btn-ghost", () => { files.value = ""; files.click(); });
    const go = btn("✨ Make my lecture note", "btn btn-primary btn-lg", () => {
      const course = {
        code: $v("ln-code"), title: $v("ln-title"), level: level.value, lecturer: $v("ln-lecturer"), institution: $v("ln-inst"), topic: $v("ln-topic"),
      };
      localStorage.setItem("sb-lecturer", JSON.stringify({ lecturer: course.lecturer, institution: course.institution, level: course.level, detail: detailV, exercises: ex.checked }));
      if (!this.files.length) return this.o.toast("Please choose your notes first.", "📄");
      this.make(course, { detail: detailV, exercises: ex.checked });
    });
    const $v = (id) => this.root.querySelector(`#${id}`).value.trim();

    const notes = this.saved.map((s, i) => {
      const open = btn("Open →", "btn btn-ghost btn-sm", () => this.renderNote(i));
      const del = btn("✕", "btn btn-ghost btn-sm", () => {
        if (!confirm(`Delete "${s.note.title}" from this device?`)) return;
        const list = this.saved;
        list.splice(i, 1);
        this.saved = list;
        this.renderHome();
      });
      del.setAttribute("aria-label", `Delete ${s.note.title}`);
      return el("li", {}, el("div", { className: "ln-li-main" }, el("b", { textContent: s.note.title }),
        el("small", { textContent: [s.course.code, s.course.title, new Date(s.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })].filter(Boolean).join(" · ") })), open, del);
    });

    this.root.replaceChildren(
      this.head("🎓 For lecturers", () => this.o.onBack(), "← Back"),
      el("div", { className: "card ln-card" },
        el("h2", { textContent: "Turn your rough notes into a professional lecture note" }),
        el("p", { className: "ln-lead", textContent: "Upload your notes: typed, scanned, or photos of handwriting. The AI keeps your content and turns it into a clear, well-structured lecture note with learning objectives, worked examples, a summary and tutorial questions. You check it, edit anything, and download it as a PDF for your students." }),
        error ? el("p", { className: "pq-error", role: "alert", textContent: `⚠️ ${error}` }) : "",
        el("div", { className: "ln-grid" },
          field("ln-code", "Course code", "e.g. MAT 222"),
          field("ln-title", "Course title", "e.g. Differential Equations"),
          field("ln-topic", "This note's topic (optional)", "e.g. First-order ODEs"),
          el("label", { className: "ln-field" }, el("span", { textContent: "Level" }), level),
          field("ln-lecturer", "Lecturer's name (optional)", "e.g. Dr. A. Bello", last.lecturer || ""),
          field("ln-inst", "Institution / department (optional)", "e.g. Department of Mathematics", last.institution || "")),
        el("div", { className: "ln-opts" },
          el("div", { className: "ln-opt" }, el("span", { textContent: "Length" }), detail),
          el("label", { className: "ln-opt ln-check" }, ex, el("span", { textContent: "Add tutorial questions with answers" }))),
        el("div", { className: "ln-files" }, pick, files, chosen),
        el("p", { className: "ln-small", textContent: "Up to 10 PDFs or 50 photos at a time. Uses 1 of your daily study sets. Please don't upload private or personal information." }),
        go),
      notes.length ? el("div", { className: "card ln-card" }, el("h3", { textContent: "My lecture notes (on this device)" }), el("ul", { className: "pq-list ln-list" }, ...notes)) : "",
    );
  }

  status(title, line) {
    this.root.replaceChildren(this.head("🎓 For lecturers", () => {}, "…"),
      el("div", { className: "card pq-work", role: "status" }, el("div", { className: "spinner", ariaHidden: "true" }), el("h3", { textContent: title }), el("p", { className: "muted", textContent: line })));
    this.root.querySelector(".ln-head .btn").disabled = true;
  }

  async make(course, opts) {
    if (this.busy) return;
    this.busy = true;
    this.status("Reading your notes…", "Scanned pages and photos take a few seconds each.");
    let read;
    try {
      read = await this.o.readFiles(this.files, (line) => this.status("Reading your notes…", line));
    } catch (e) {
      this.busy = false;
      return this.renderHome(e.message || "Couldn't read these files.");
    }
    this.status("Writing your lecture note…", "The AI is structuring and writing up your notes. This can take 1 to 3 minutes. Please keep this page open.");
    let res, data;
    try {
      res = await this.o.fetcher("/api/lecture", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: read.text, course, ...opts }),
      });
      data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
      if (!res.ok && !data.error) data.error = "Something went wrong. Please try again.";
    } catch {
      data = { error: "Couldn't reach the server. Check your internet connection." };
    }
    this.busy = false;
    if (data.error) {
      if (this.o.onNeedSignIn(data)) data.error = "Please sign in first, then try again.";
      return this.renderHome(data.error);
    }
    const entry = { id: Date.now().toString(36), at: Date.now(), course: { ...course, date: new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" }) }, files: read.names, note: data.note };
    this.saved = [entry, ...this.saved];
    this.files = [];
    if (!data.note.demo) this.o.onUsed?.();
    this.renderNote(0);
    this.o.toast("Your lecture note is ready. Please read it through before sharing.", "✅");
  }

  renderNote(i) {
    const s = this.saved[i];
    if (!s) return this.renderHome();
    const doc = el("article", { className: "card ln-doc" });
    doc.innerHTML = s.html || noteHtml(s.note, s.course);
    renderMath(doc);
    doc.addEventListener("paste", (e) => { // paste as plain text only
      if (!doc.isContentEditable) return;
      e.preventDefault();
      document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    });
    const edit = btn("✏️ Edit text", "btn btn-ghost btn-sm");
    edit.addEventListener("click", async () => {
      if (!doc.isContentEditable) {
        await renderMath(doc);
        doc.querySelectorAll(".math, .katex").forEach((m) => { m.contentEditable = "false"; });
        doc.contentEditable = "true";
        doc.classList.add("editing");
        edit.textContent = "✅ Save my changes";
        doc.focus();
      } else {
        doc.contentEditable = "false";
        doc.classList.remove("editing");
        edit.textContent = "✏️ Edit text";
        const list = this.saved;
        list[i] = { ...list[i], html: doc.innerHTML };
        this.saved = list;
        this.o.toast("Changes saved on this device.", "💾");
        this.renderNote(i);
      }
    });
    const save = btn("⬇️ Download as PDF", "btn btn-primary btn-sm");
    save.addEventListener("click", () => pdf.fromButton(save, () => this.savePdf(s, doc), this.o.toast));
    const study = btn("📚 Make a study set from it", "btn btn-ghost btn-sm", () =>
      this.o.makeStudySet([s.course.code, s.note.title].filter(Boolean).join(" · "), noteText(s.note, s.course)));
    study.title = "Summary, flashcards, quiz and exam from this note (uses 1 study set)";
    const reset = s.html ? btn("↺ Undo my edits", "btn btn-ghost btn-sm", () => {
      if (!confirm("Go back to the AI's version and lose your edits?")) return;
      const list = this.saved;
      delete list[i].html;
      this.saved = list;
      this.renderNote(i);
    }) : "";
    const review = s.note.review_notes.length ? el("div", { className: "ln-review" },
      el("b", { textContent: "⚠️ Please check these before sharing" }),
      el("ul", {}, ...s.note.review_notes.map((r) => el("li", { textContent: r }))),
      el("small", { textContent: "This list isn't in the PDF." })) : "";
    this.root.replaceChildren(
      this.head("🎓 Lecture note", () => this.renderHome(), "← My lecture notes"),
      el("div", { className: "ln-tools" }, edit, save, study, reset),
      s.note.demo ? el("p", { className: "muted", textContent: "🧪 Demo mode: the AI isn't connected, so this is only your own text in sections." }) : "",
      review,
      doc,
    );
    window.scrollTo({ top: 0 });
  }

  /** The PDF: the note with the tutorial answers on their own page, without Study Buddy branding. */
  async savePdf(s, doc) {
    let body;
    if (s.html) {
      const c = doc.cloneNode(true);
      c.querySelectorAll("details.ln-answers").forEach((d) => {
        d.replaceWith(Object.assign(document.createElement("div"), { className: "key", innerHTML: `<h2>${d.querySelector("summary").textContent}</h2>${d.querySelector("ol")?.outerHTML || ""}` }));
      });
      body = c.innerHTML;
    } else {
      body = await pdf.withMath(noteHtml(s.note, s.course, { answers: "page" }));
    }
    await pdf.savePdf({ title: [s.course.code, s.note.title].filter(Boolean).join(" - "), kind: "Lecture note", body, toast: this.o.toast, bare: true, css: PDF_CSS });
  }
}
