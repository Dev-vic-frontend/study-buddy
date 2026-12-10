import { renderMarkdown } from "./markdown.js";

const MAX_CHARS = 400_000; // matches the server limit (~100k tokens)
const MAX_BYTES = 50 * 1024 * 1024;
const STORE = "sb-current";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k);
  return n;
};

let state = null; // { title, text, pages, truncatedAt, set, chat: [{role, content}] }

/* ---------------- views ---------------- */
function show(view) {
  for (const v of ["upload", "work", "study"]) $(`view-${v}`).hidden = v !== view;
  window.scrollTo({ top: 0 });
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage full: keep working in memory */ }
}

/* ---------------- demo banner ---------------- */
fetch("/api/status").then((r) => r.json()).then((s) => { $("demo-banner").hidden = !s.demo; }).catch(() => {});

/* ---------------- upload ---------------- */
const drop = $("drop");
$("file").addEventListener("change", (e) => e.target.files[0] && handleFile(e.target.files[0]));
for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); });
drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
$("sample").addEventListener("click", async () => {
  const res = await fetch("samples/photosynthesis.pdf");
  handleFile(new File([await res.blob()], "Photosynthesis – study guide.pdf", { type: "application/pdf" }));
});
// The landing page's "Try the sample" button links to app.html#sample.
if (location.hash === "#sample") {
  history.replaceState(null, "", location.pathname);
  queueMicrotask(() => $("sample").click());
}
$("new-doc").addEventListener("click", () => {
  if (!confirm("Start with a new PDF? Your current study set will be cleared.")) return;
  state = null;
  localStorage.removeItem(STORE);
  $("file").value = "";
  show("upload");
});

function uploadError(msg) {
  show("upload");
  $("up-error").textContent = msg;
  $("up-error").hidden = false;
}

function setStep(id, status) {
  const li = $(id);
  li.className = status;
  li.querySelector(".dot").textContent = status === "done" ? "✓" : "";
}

async function extractText(buffer) {
  const pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  let text = "";
  let truncatedAt = null;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((it) => (it.str ?? "") + (it.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ").trim();
    if (text.length + pageText.length > MAX_CHARS) { truncatedAt = i - 1; break; }
    text += `\n\n[Page ${i}]\n${pageText}`;
  }
  return { text: text.trim(), pages: doc.numPages, truncatedAt };
}

async function handleFile(file) {
  $("up-error").hidden = true;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return uploadError("Please choose a PDF file.");
  if (file.size > MAX_BYTES) return uploadError("That PDF is bigger than 50 MB. Try splitting it into smaller parts.");

  const title = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Untitled";
  $("work-file").textContent = file.name;
  ["s-read", "s-ai", "s-done"].forEach((id) => setStep(id, ""));
  setStep("s-read", "active");
  show("work");

  let doc;
  try {
    doc = await extractText(await file.arrayBuffer());
  } catch (err) {
    console.error(err);
    return uploadError(err?.name === "PasswordException" ? "This PDF is password-protected. Remove the password and try again." : "Couldn't read this PDF. It may be damaged.");
  }
  if (doc.text.replace(/\[Page \d+\]/g, "").trim().length < 200) {
    return uploadError("This PDF has almost no selectable text. It's probably a scan or photos. Try a PDF where you can highlight the text.");
  }
  setStep("s-read", "done");
  setStep("s-ai", "active");
  $("work-hint").textContent = doc.truncatedAt
    ? `This PDF is long, so only the first ${doc.truncatedAt} of ${doc.pages} pages will be used.`
    : "Longer documents can take up to a minute.";

  let set;
  try {
    const res = await fetch("/api/study", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, text: doc.text }),
    });
    set = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
    if (!res.ok || set.error) throw new Error(set.error || "Something went wrong. Please try again.");
  } catch (err) {
    return uploadError(err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message);
  }
  setStep("s-ai", "done");
  setStep("s-done", "done");

  state = { title, text: doc.text, pages: doc.pages, truncatedAt: doc.truncatedAt, set, chat: [] };
  save();
  openStudy();
}

/* ---------------- study view ---------------- */
function openStudy() {
  const { title, pages, truncatedAt, set } = state;
  $("doc-title").textContent = title;
  $("doc-meta").replaceChildren(...[
    `📄 ${pages} page${pages === 1 ? "" : "s"}`,
    truncatedAt ? `✂️ first ${truncatedAt} used` : null,
    `🃏 ${set.flashcards.length} flashcards`,
    `✅ ${set.quiz.length} questions`,
    set.demo ? "🧪 demo mode" : null,
  ].filter(Boolean).map((t) => el("span", { className: "chip-sm", textContent: t })));
  renderSummary(set.summary);
  cards.start(set.flashcards);
  quiz.start(set.quiz);
  chat.restore();
  selectTab("tab-summary");
  show("study");
}

/* tabs (with arrow-key support) */
const tabs = [...document.querySelectorAll(".tab")];
function selectTab(id) {
  for (const t of tabs) {
    const on = t.id === id;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
  }
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => selectTab(t.id));
  t.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    selectTab(next.id);
    next.focus();
  });
});

/* summary */
function renderSummary(s) {
  $("overview").textContent = s.overview;
  $("points").replaceChildren(...s.key_points.map((p) => el("li", { textContent: p })));
  $("terms-card").hidden = !s.key_terms.length;
  $("terms").replaceChildren(...s.key_terms.map((t) => el("div", {}, el("dt", { textContent: t.term }), el("dd", { textContent: t.definition }))));
}

/* ---------------- flashcards ---------------- */
const cards = {
  all: [], deck: [], i: 0, flipped: false, learning: new Set(),
  start(list, subset) {
    this.all = list;
    this.deck = subset ?? list.map((_, k) => k);
    this.i = 0; this.flipped = false; this.learning = new Set();
    this.render();
  },
  render() {
    const root = $("fc");
    if (!this.all.length) { root.replaceChildren(el("div", { className: "card fc-done" }, el("p", { textContent: "No flashcards were made for this document." }))); return; }
    if (this.i >= this.deck.length) return this.renderDone(root);
    const card = this.all[this.deck[this.i]];
    const pct = (this.i / this.deck.length) * 100;
    const flip = el("button", { className: "flip" + (this.flipped ? " flipped" : ""), type: "button", ariaLabel: this.flipped ? "Show question" : "Show answer" },
      el("div", { className: "flip-inner" },
        el("div", { className: "face front", ariaHidden: String(this.flipped) }, el("span", { className: "tag", textContent: "Question" }), el("div", { className: "txt", textContent: card.front }), el("span", { className: "tap", textContent: "Tap to see the answer" })),
        el("div", { className: "face back", ariaHidden: String(!this.flipped) }, el("span", { className: "tag", textContent: "Answer" }), el("div", { className: "txt", textContent: card.back }))));
    flip.addEventListener("click", () => this.flip());
    const shuffle = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "🔀 Shuffle" });
    shuffle.addEventListener("click", () => { this.deck.sort(() => Math.random() - 0.5); this.i = 0; this.flipped = false; this.render(); });
    const back = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "← Back", disabled: this.i === 0 });
    back.addEventListener("click", () => this.move(-1));
    const no = el("button", { className: "btn btn-ghost btn-sm know-no", type: "button", textContent: "Still learning" });
    no.addEventListener("click", () => { this.learning.add(this.deck[this.i]); this.move(1); });
    const yes = el("button", { className: "btn btn-ghost btn-sm know-yes", type: "button", textContent: "Got it ✓" });
    yes.addEventListener("click", () => { this.learning.delete(this.deck[this.i]); this.move(1); });
    root.replaceChildren(
      el("div", { className: "fc-top" }, el("span", { textContent: `Card ${this.i + 1} of ${this.deck.length}` }), shuffle),
      el("div", { className: "fc-bar" }, el("i", { style: `width:${pct}%` })),
      flip,
      el("div", { className: "fc-actions" }, back, el("div", { className: "mid" }, no, yes)),
      el("p", { className: "keyhint", textContent: "Keyboard: Space to flip · ← → to move" }),
    );
  },
  renderDone(root) {
    const n = this.learning.size;
    const again = el("button", { className: "btn", type: "button", textContent: `Review the ${n} I'm still learning` });
    again.addEventListener("click", () => this.start(this.all, [...this.learning]));
    const restart = el("button", { className: "btn btn-ghost", type: "button", textContent: "Start over" });
    restart.addEventListener("click", () => this.start(this.all));
    root.replaceChildren(el("div", { className: "card fc-done" },
      el("div", { className: "big", textContent: n ? "💪" : "🎉" }),
      el("h2", { textContent: n ? "Nice work! Keep going." : "You know them all!" }),
      el("p", { textContent: n ? `${this.deck.length - n} of ${this.deck.length} cards marked "Got it".` : `All ${this.deck.length} cards marked "Got it".` }),
      el("div", { className: "hero-actions", style: "justify-content:center" }, ...(n ? [again, restart] : [restart]))));
  },
  flip() { this.flipped = !this.flipped; this.render(); document.querySelector(".flip")?.focus(); },
  move(d) { this.i = Math.max(0, this.i + d); this.flipped = false; this.render(); },
};
document.addEventListener("keydown", (e) => {
  if ($("p-cards").hidden || $("view-study").hidden || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === " " && cards.i < cards.deck.length) { e.preventDefault(); cards.flip(); }
  else if (e.key === "ArrowRight" && cards.i < cards.deck.length && document.activeElement?.role !== "tab") cards.move(1);
  else if (e.key === "ArrowLeft" && cards.i > 0 && document.activeElement?.role !== "tab") cards.move(-1);
});

/* ---------------- quiz ---------------- */
const quiz = {
  qs: [], i: 0, picks: [],
  start(qs) { this.qs = qs; this.i = 0; this.picks = []; this.render(); },
  render() {
    const root = $("quiz");
    if (!this.qs.length) { root.replaceChildren(el("p", { textContent: "No quiz questions were made for this document." })); return; }
    if (this.i >= this.qs.length) return this.renderScore(root);
    const q = this.qs[this.i];
    const picked = this.picks[this.i];
    const answered = picked !== undefined;
    const opts = q.options.map((o, k) => {
      const b = el("button", { className: "opt", type: "button", disabled: answered }, el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: o }));
      if (answered && k === q.answer_index) b.classList.add("correct");
      if (answered && k === picked && picked !== q.answer_index) b.classList.add("wrong");
      b.addEventListener("click", () => { this.picks[this.i] = k; this.render(); });
      return b;
    });
    const kids = [
      el("div", { className: "q-count", textContent: `Question ${this.i + 1} of ${this.qs.length}` }),
      el("p", { className: "q-text", textContent: q.question }),
      el("div", { className: "options" }, ...opts),
    ];
    if (answered) {
      const right = picked === q.answer_index;
      kids.push(el("div", { className: "explain", role: "status" }, el("strong", { textContent: right ? "✅ Correct! " : "❌ Not quite. " }), q.explanation));
      const next = el("button", { className: "btn", type: "button", textContent: this.i + 1 < this.qs.length ? "Next question →" : "See my score" });
      next.addEventListener("click", () => { this.i++; this.render(); });
      kids.push(el("div", { className: "q-nav" }, next));
    }
    root.replaceChildren(...kids);
    if (answered) root.querySelector(".q-nav .btn").focus();
  },
  renderScore(root) {
    const right = this.qs.filter((q, k) => this.picks[k] === q.answer_index).length;
    const pct = Math.round((right / this.qs.length) * 100);
    const msg = pct >= 80 ? "Excellent! You really know this." : pct >= 50 ? "Good effort! Review the ones you missed." : "Keep going! Try the flashcards, then retake the quiz.";
    const retake = el("button", { className: "btn", type: "button", textContent: "Retake quiz" });
    retake.addEventListener("click", () => this.start(this.qs));
    const review = this.qs.map((q, k) => {
      const ok = this.picks[k] === q.answer_index;
      return el("div", { className: ok ? "ok" : "no" }, el("strong", { textContent: `${ok ? "✅" : "❌"} ${q.question}` }), el("br"), `Answer: ${q.options[q.answer_index]}`);
    });
    root.replaceChildren(el("div", { className: "score" },
      el("div", { className: "ring", style: `--p:${pct}` }, el("b", { textContent: `${right}/${this.qs.length}` })),
      el("h2", { textContent: `${pct}%: ${msg}` }),
      retake,
      el("div", { className: "review" }, ...review)));
  },
};

/* ---------------- chat ---------------- */
const chat = {
  busy: false,
  restore() {
    $("msgs").replaceChildren($("chat-empty"));
    $("chat-empty").hidden = state.chat.length > 0;
    $("suggest").hidden = state.chat.length > 0;
    for (const m of state.chat) this.bubble(m.role, m.content);
  },
  bubble(role, content) {
    $("chat-empty").hidden = true;
    const b = el("div", { className: `msg ${role === "user" ? "user" : "bot"}` });
    if (role === "user") b.textContent = content; else b.innerHTML = renderMarkdown(content);
    $("msgs").append(b);
    $("msgs").scrollTop = $("msgs").scrollHeight;
    return b;
  },
  async send(question) {
    question = question.trim();
    if (!question || this.busy) return;
    this.busy = true;
    $("send").disabled = true;
    $("suggest").hidden = true;
    state.chat.push({ role: "user", content: question });
    this.bubble("user", question);
    const bot = this.bubble("assistant", "");
    bot.classList.add("typing");
    let answer = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: state.title, text: state.text, messages: state.chat.slice(-40) }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        bot.innerHTML = renderMarkdown(answer);
        $("msgs").scrollTop = $("msgs").scrollHeight;
      }
    } catch (err) {
      answer = `⚠️ ${err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message}`;
      bot.innerHTML = renderMarkdown(answer);
      state.chat.pop(); // drop the unanswered question so the conversation stays valid
      bot.classList.remove("typing");
      this.busy = false;
      $("send").disabled = false;
      save();
      return;
    }
    bot.classList.remove("typing");
    state.chat.push({ role: "assistant", content: answer || "…" });
    save();
    this.busy = false;
    $("send").disabled = false;
  },
};
const ask = $("ask");
$("composer").addEventListener("submit", (e) => { e.preventDefault(); const q = ask.value; ask.value = ""; ask.style.height = ""; chat.send(q); });
ask.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("composer").requestSubmit(); } });
ask.addEventListener("input", () => { ask.style.height = "auto"; ask.style.height = Math.min(ask.scrollHeight, 140) + "px"; });
$("suggest").addEventListener("click", (e) => { if (e.target.tagName === "BUTTON") chat.send(e.target.textContent); });

/* ---------------- start ---------------- */
try { state = JSON.parse(localStorage.getItem(STORE)); } catch { state = null; }
if (state?.set) openStudy(); else show("upload");
