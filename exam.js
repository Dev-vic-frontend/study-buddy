// Practice exam: a timed mock exam with mixed questions (multiple choice, true/false and
// short written answers marked by the AI), then a score, a review and the topics to revise.
// If the AI isn't available, the exam is built from the study set and marked by key words.

import { hasMath, renderMath } from "./math.js";
import * as pdf from "./pdf.js";
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "className" || k === "textContent" || k === "disabled" || k === "type" || k === "value" || k === "title") n[k] = v;
    else if (v != null) n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

/* ---------- quick exam from the study set (no AI) ---------- */

function topicOf(text, terms) {
  const t = text.toLowerCase();
  const hit = terms.find((k) => k.term && t.includes(k.term.toLowerCase()));
  return hit ? hit.term.slice(0, 60) : "Key ideas";
}

/** Builds a mixed exam from the study set's quiz, flashcards and key terms. */
export function localExam(set, count = 10) {
  const terms = set.summary?.key_terms || [];
  const cards = set.flashcards || [];
  const mcq = shuffle((set.quiz || []).map((q) => ({
    type: "mcq", question: q.question, options: q.options, answer_index: q.answer_index, explanation: q.explanation || "",
    topic: topicOf(q.question + " " + q.options[q.answer_index], terms),
  })));
  if (terms.length >= 4) {
    for (const t of terms) {
      const others = shuffle(terms.filter((o) => o !== t)).slice(0, 3).map((o) => o.definition);
      const options = shuffle([t.definition, ...others]);
      mcq.push({ type: "mcq", question: `What does "${t.term}" mean?`, options, answer_index: options.indexOf(t.definition), explanation: `${t.term}: ${t.definition}`, topic: t.term.slice(0, 60) });
    }
  }
  const order = shuffle(cards.map((_, k) => k));
  const half = Math.ceil(order.length / 2);
  const tf = order.slice(0, half).map((k, i) => {
    const c = cards[k];
    const wrong = cards.length > 1 && i % 2 === 1;
    const shown = wrong ? cards[(k + 1 + Math.floor(Math.random() * (cards.length - 1))) % cards.length].back : c.back;
    return {
      type: "tf", question: `${c.front}\n→ ${shown}`, answer_bool: !wrong || shown === c.back,
      explanation: `The right answer is: ${c.back}`, topic: topicOf(c.front + " " + c.back, terms),
    };
  });
  const short = order.slice(half).map((k) => ({
    type: "short", question: cards[k].front, model_answer: cards[k].back, explanation: "", topic: topicOf(cards[k].front + " " + cards[k].back, terms),
  }));
  const want = { mcq: Math.round(count / 2), tf: Math.round(count / 4) };
  want.short = count - want.mcq - want.tf;
  const pick = [...mcq.slice(0, want.mcq), ...tf.slice(0, want.tf), ...short.slice(0, want.short)];
  // Not enough of one type: fill up with the others.
  const rest = [...mcq.slice(want.mcq), ...tf.slice(want.tf), ...short.slice(want.short)];
  while (pick.length < count && rest.length) pick.push(rest.shift());
  return shuffle(pick);
}

const STOP = new Set("about above after again also although among another because been before being below between both cannot could does doing down during each either every from further have having here into itself just more most much must neither only other over same should since some such than that their them then there these they this those through under until upon very were what when where which while whose will with within without would your".split(" "));
const words = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter((w) => !STOP.has(w));

/** Marks a written answer by how many of the model answer's key words it uses. */
export function keywordMark(answer, model) {
  const key = [...new Set(words(model))];
  const mine = words(answer);
  if (!mine.length) return { score: 0, feedback: "No answer given." };
  if (!key.length) return { score: 1, feedback: "" };
  const has = (w) => mine.some((m) => m === w || (m.length >= 5 && w.length >= 5 && m.slice(0, 5) === w.slice(0, 5)));
  const found = key.filter(has);
  const ratio = found.length / key.length;
  const score = ratio >= 0.5 ? 1 : ratio >= 0.25 ? 0.5 : 0;
  const missed = key.filter((w) => !has(w)).slice(0, 5);
  return { score, feedback: score === 1 ? "Good: you used the key ideas." : `Marked by key words (the AI wasn't available).${missed.length ? ` Key words to include: ${missed.join(", ")}.` : ""}` };
}

/** Score for each question (0, 0.5 or 1). Written answers need marks[i] from the AI or keywordMark. */
export function scoreOf(q, answer, mark) {
  if (answer == null || answer === "") return 0;
  if (q.type === "mcq") return answer === q.answer_index ? 1 : 0;
  if (q.type === "tf") return answer === q.answer_bool ? 1 : 0;
  return mark?.score ?? 0;
}

/** Topics where marks were lost, most lost first. */
export function weakTopics(qs, scores) {
  const lost = new Map();
  qs.forEach((q, i) => { if (scores[i] < 1) lost.set(q.topic, (lost.get(q.topic) || 0) + (1 - scores[i])); });
  return [...lost.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

/* ---------- the exam screen ---------- */

export class ExamMode {
  /**
   * opts: getState() -> the open study set's state; fetcher: fetch with sign-in;
   * onDone(attempt) after an exam is marked; onStudied(); onNeedSignIn(body) -> true if it handled it;
   * goTo(tabId); celebrate().
   */
  constructor(root, opts) {
    this.root = root;
    this.o = opts;
    this.count = 10;
    this.minutes = 10;
    this.minutesPicked = false;
    this.timer = 0;
    this.phase = "setup";
  }

  /** A study set was opened: back to the start screen. */
  load() {
    this.stopTimer();
    this.phase = "setup";
    this.render();
  }

  stopTimer() { clearInterval(this.timer); this.timer = 0; }
  get busy() { return this.phase === "exam" || this.phase === "loading" || this.phase === "marking"; }

  render() {
    if (this.phase === "setup") return this.renderSetup();
    if (this.phase === "loading") return this.renderWait("✍️", "Writing your exam…", "The AI is writing new questions from your document. This takes about 20 seconds.");
    if (this.phase === "marking") return this.renderWait("🧑‍🏫", "Marking your answers…", "The AI is reading your written answers.");
    if (this.phase === "exam") return this.renderQuestion();
    if (this.phase === "results") return this.renderResults();
  }

  renderWait(icon, title, text) {
    this.root.replaceChildren(el("div", { className: "card exam-wait" }, el("div", { className: "exam-spin", "aria-hidden": "true", textContent: icon }), el("h2", { textContent: title }), el("p", { textContent: text })));
  }

  seg(label, values, current, fmt, onPick) {
    const g = el("div", { className: "seg-pick", role: "radiogroup", "aria-label": label });
    for (const v of values) {
      const b = el("button", { type: "button", className: v === current ? "on" : "", role: "radio", "aria-checked": String(v === current), textContent: fmt(v) });
      b.addEventListener("click", () => { onPick(v); this.renderSetup(); });
      g.append(b);
    }
    return el("div", { className: "exam-opt" }, el("span", { className: "exam-opt-label", textContent: label }), g);
  }

  renderSetup() {
    const st = this.o.getState();
    const start = el("button", { className: "btn", type: "button", textContent: "Start exam →" });
    start.addEventListener("click", () => this.begin());
    const all = st.exams || [];
    const history = all.map((e, i) => ({ e, i })).reverse();
    const best = all.length ? Math.max(...all.map((e) => e.score)) : null;
    const diff = all.length > 1 ? all[all.length - 1].score - all[0].score : 0;
    const trend = all.length > 1 ? el("p", { className: "exam-trend" },
      `First exam ${all[0].score}% → latest ${all[all.length - 1].score}% `,
      diff ? el("b", { className: diff > 0 ? "up" : "down", textContent: diff > 0 ? `▲ up ${diff}%` : `▼ down ${-diff}%` }) : "(same)") : "";
    const item = ({ e, i }) => {
      const li = el("li", {},
        el("span", { textContent: new Date(e.at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) }),
        el("span", { className: "eh-bar" }, el("i", { style: `width:${e.score}%` })),
        el("b", { textContent: `${e.score}%` }),
        el("small", { className: e.qs ? "eh-open" : "", textContent: e.qs ? "Review →" : `${e.n} questions` }));
      if (e.qs) {
        li.className = "has-review";
        li.tabIndex = 0;
        li.setAttribute("role", "button");
        li.setAttribute("aria-label", `Review your exam from ${new Date(e.at).toLocaleString()}, score ${e.score}%`);
        const open = () => this.showPast(i);
        li.addEventListener("click", open);
        li.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(); } });
      }
      return li;
    };
    this.root.replaceChildren(el("div", { className: "card exam-setup" },
      el("div", { className: "exam-badge", "aria-hidden": "true", textContent: "📝" }),
      el("h2", { textContent: "Practice exam" }),
      el("p", { className: "exam-lead", textContent: "A timed mock exam with new questions: multiple choice, true/false and short written answers that the AI marks and explains. At the end you'll see your score and the topics to revise." }),
      this.seg("Questions", [10, 20, 30], this.count, (v) => `${v}`, (v) => { this.count = v; if (!this.minutesPicked) this.minutes = v; }),
      this.seg("Time", [0, 10, 20, 30], this.minutes, (v) => (v ? `${v} min` : "No limit"), (v) => { this.minutes = v; this.minutesPicked = true; }),
      el("div", { className: "exam-go" }, start),
      el("p", { className: "exam-note", textContent: "Uses 1 of your daily AI questions. If the AI is busy, your exam is built from your study set instead." }),
      history.length ? el("div", { className: "exam-history" },
        el("h3", { textContent: `Your exams (${all.length})${best != null ? ` · best ${best}%` : ""}` }),
        trend,
        el("ol", {}, ...history.map(item))) : ""));
  }

  /** Opens a saved exam again: its questions, your answers, the marks and the corrections. */
  showPast(i) {
    const e = (this.o.getState().exams || [])[i];
    if (!e?.qs) return;
    this.past = e;
    this.qs = e.qs;
    this.answers = e.answers || [];
    this.marks = e.marks || [];
    this.scores = this.qs.map((q, k) => scoreOf(q, this.answers[k], this.marks[k]));
    this.got = e.got ?? this.scores.reduce((a, b) => a + b, 0);
    this.pct = e.score;
    this.secs = e.secs || 0;
    this.ai = e.ai;
    this.note = "";
    this.phase = "results";
    this.render();
    this.root.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async begin() {
    const st = this.o.getState();
    this.phase = "loading";
    this.render();
    let qs = null;
    this.ai = false;
    this.note = "";
    this.past = null;
    try {
      const res = await this.o.fetcher("/api/exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: st.title, text: st.text, count: this.count }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (this.o.onNeedSignIn(body)) { this.phase = "setup"; return this.render(); }
        throw new Error(body.error || "fallback");
      }
      if (body.questions?.length) { qs = body.questions; this.ai = true; }
      else if (body.why === "limit") this.note = "You've used your free AI questions for today, so this exam was built from your study set.";
      else if (body.why === "busy") this.note = "The AI was busy, so this exam was built from your study set.";
    } catch (e) {
      if (e.message !== "fallback" && e.message !== "Failed to fetch") this.note = e.message;
      else this.note = "The AI couldn't be reached, so this exam was built from your study set.";
    }
    if (!qs) qs = localExam(st.set, this.count);
    if (!qs.length) { this.phase = "setup"; this.render(); return this.o.toast("This study set has no questions to make an exam from.", "⚠️"); }
    this.qs = qs;
    this.answers = new Array(qs.length).fill(null);
    this.i = 0;
    this.started = Date.now();
    this.limit = this.minutes * 60;
    this.warned = false;
    this.phase = "exam";
    this.stopTimer();
    if (this.limit) this.timer = setInterval(() => this.tick(), 1000);
    this.o.onStudied();
    this.render();
  }

  left() { return this.limit - Math.floor((Date.now() - this.started) / 1000); }

  tick() {
    const t = this.root.querySelector(".exam-timer");
    const s = this.left();
    if (t) { t.textContent = `⏱ ${clock(s)}`; t.classList.toggle("low", s <= 60); }
    if (s <= 0) { this.stopTimer(); this.o.toast("Time's up! Marking your exam.", "⏰"); this.submit(); }
  }

  answer(v) {
    this.answers[this.i] = v;
    this.warned = false;
    this.renderQuestion();
  }

  renderQuestion() {
    const q = this.qs[this.i];
    const a = this.answers[this.i];
    const n = this.qs.length;
    const answered = this.answers.filter((x) => x != null && x !== "").length;
    const head = el("div", { className: "exam-head" },
      el("span", { className: "exam-count", textContent: `Question ${this.i + 1} of ${n}` }),
      el("span", { className: "exam-type", textContent: q.type === "mcq" ? "Multiple choice" : q.type === "tf" ? "True or false" : "Short answer" }),
      this.limit ? el("span", { className: "exam-timer" + (this.left() <= 60 ? " low" : ""), role: "timer", textContent: `⏱ ${clock(this.left())}` }) : el("span", { className: "exam-timer", textContent: "No time limit" }));
    const grid = el("div", { className: "exam-grid", "aria-label": "Jump to a question" }, ...this.qs.map((_, k) => {
      const done = this.answers[k] != null && this.answers[k] !== "";
      const b = el("button", { type: "button", className: (k === this.i ? "now " : "") + (done ? "done" : ""), textContent: String(k + 1), "aria-label": `Question ${k + 1}${done ? ", answered" : ""}` });
      b.addEventListener("click", () => { this.save(); this.i = k; this.renderQuestion(); });
      return b;
    }));
    let body;
    if (q.type === "mcq") {
      body = el("div", { className: "options" }, ...q.options.map((o, k) => {
        const b = el("button", { className: "opt" + (a === k ? " picked" : ""), type: "button", "aria-pressed": String(a === k) }, el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: o }));
        b.addEventListener("click", () => this.answer(k));
        return b;
      }));
    } else if (q.type === "tf") {
      body = el("div", { className: "options tf" }, ...[true, false].map((v) => {
        const b = el("button", { className: "opt" + (a === v ? " picked" : ""), type: "button", "aria-pressed": String(a === v) }, el("span", { className: "letter", textContent: v ? "T" : "F" }), el("span", { textContent: v ? "True" : "False" }));
        b.addEventListener("click", () => this.answer(v));
        return b;
      }));
    } else {
      const ta = el("textarea", { className: "exam-write", rows: "5", maxlength: "2000", placeholder: "Write your answer in 1-3 sentences…", "aria-label": "Your answer" });
      ta.value = a || "";
      ta.addEventListener("input", () => { this.answers[this.i] = ta.value; });
      ta.addEventListener("change", () => this.renderGridOnly());
      body = ta;
      // Math questions get a row of math keys, so answers like x² or √2 are easy to type.
      if (hasMath(`${q.question} ${q.model_answer || ""}`)) {
        ta.placeholder = "Write your working and the answer…";
        const keys = ["²", "³", "^", "√", "π", "±", "×", "÷", "/", "≤", "≥", "≠", "°", "(", ")"];
        const pad = el("div", { className: "math-keys", role: "group", "aria-label": "Math symbols" }, ...keys.map((k) => {
          const b = el("button", { className: "math-key", type: "button", textContent: k, "aria-label": `Type ${k}` });
          b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the cursor in the answer box
          b.addEventListener("click", () => {
            const at = ta.selectionStart ?? ta.value.length;
            ta.setRangeText(k, at, ta.selectionEnd ?? at, "end");
            ta.focus();
            ta.dispatchEvent(new Event("input"));
          });
          return b;
        }));
        body = el("div", { className: "exam-write-wrap" }, ta, pad);
      }
    }
    const prev = el("button", { className: "btn btn-ghost", type: "button", textContent: "← Previous", disabled: this.i === 0 });
    prev.addEventListener("click", () => { this.save(); this.i--; this.renderQuestion(); });
    const next = el("button", { className: "btn btn-ghost", type: "button", textContent: "Next →", disabled: this.i === n - 1 });
    next.addEventListener("click", () => { this.save(); this.i++; this.renderQuestion(); });
    const unanswered = n - answered;
    const submit = el("button", { className: "btn exam-submit", type: "button", textContent: this.warned ? `Submit with ${unanswered} unanswered` : "Submit exam" });
    submit.addEventListener("click", () => {
      this.save();
      const left = this.answers.filter((x) => x == null || x === "").length;
      if (left && !this.warned) { this.warned = true; return this.renderQuestion(); }
      this.submit();
    });
    this.root.replaceChildren(el("div", { className: "card exam-card" },
      head,
      el("div", { className: "exam-progress" }, el("i", { style: `width:${(answered / n) * 100}%` })),
      grid,
      el("p", { className: "q-text exam-q", textContent: q.question }),
      body,
      this.warned ? el("p", { className: "exam-warn", role: "alert", textContent: `You haven't answered ${unanswered} question${unanswered === 1 ? "" : "s"} yet. Tap the numbers above to go back, or submit anyway.` }) : "",
      el("div", { className: "exam-nav" }, prev, next, submit),
      el("p", { className: "keyhint", textContent: q.type === "short" ? "Your answer is kept when you move between questions." : "Keyboard: A-D or T/F to answer · ← → to move" })));
    if (q.type === "short") this.root.querySelector("textarea").focus();
  }

  save() {
    const ta = this.root.querySelector(".exam-write");
    if (ta) this.answers[this.i] = ta.value;
  }

  renderGridOnly() {
    this.root.querySelectorAll(".exam-grid button").forEach((b, k) => b.classList.toggle("done", this.answers[k] != null && this.answers[k] !== ""));
  }

  key(e) {
    if (this.phase !== "exam" || /TEXTAREA|INPUT|SELECT/.test(document.activeElement?.tagName)) return;
    const q = this.qs[this.i];
    const k = e.key.toLowerCase();
    if (q.type === "mcq" && "abcd".includes(k) && k.length === 1) this.answer("abcd".indexOf(k));
    else if (q.type === "tf" && (k === "t" || k === "f")) this.answer(k === "t");
    else if (e.key === "ArrowRight" && this.i < this.qs.length - 1) { this.i++; this.renderQuestion(); }
    else if (e.key === "ArrowLeft" && this.i > 0) { this.i--; this.renderQuestion(); }
  }

  async submit() {
    if (this.phase !== "exam") return;
    this.stopTimer();
    this.secs = Math.round((Date.now() - this.started) / 1000);
    const st = this.o.getState();
    const written = this.qs.map((q, i) => (q.type === "short" && String(this.answers[i] || "").trim() ? i : -1)).filter((i) => i >= 0);
    this.marks = [];
    if (written.length) {
      this.phase = "marking";
      this.render();
      let results = null;
      try {
        const res = await this.o.fetcher("/api/mark", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: st.title, answers: written.map((i) => ({ question: this.qs[i].question, model_answer: this.qs[i].model_answer, answer: String(this.answers[i]).slice(0, 2000) })) }),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(body.results)) results = body.results;
      } catch { /* mark by key words below */ }
      written.forEach((i, k) => {
        this.marks[i] = results?.[k] ? { ...results[k], ai: true } : keywordMark(this.answers[i], this.qs[i].model_answer);
      });
    }
    this.scores = this.qs.map((q, i) => scoreOf(q, this.answers[i], this.marks[i]));
    const got = this.scores.reduce((a, b) => a + b, 0);
    this.pct = Math.round((got / this.qs.length) * 100);
    this.got = got;
    this.phase = "results";
    // the whole exam is kept, so it can be opened again later from "Your exams"
    const attempt = {
      at: new Date().toISOString(), score: this.pct, n: this.qs.length, secs: this.secs, ai: this.ai, got,
      qs: this.qs, answers: this.answers, marks: this.marks,
    };
    this.o.onDone(attempt);
    this.render();
    if (this.pct >= 80) this.o.celebrate();
  }

  renderResults() {
    const n = this.qs.length;
    const msg = this.pct >= 80 ? "Excellent! You're ready for this." : this.pct >= 50 ? "Good effort! Revise the topics below and try again." : "Keep going! Review the flashcards, then take another exam.";
    const topics = weakTopics(this.qs, this.scores).slice(0, 6);
    const again = el("button", { className: "btn", type: "button", textContent: this.past ? "← All my exams" : "Take another exam" });
    again.addEventListener("click", () => { this.past = null; this.phase = "setup"; this.render(); });
    const save = el("button", { className: "btn btn-ghost", type: "button", textContent: "⬇️ Download as PDF" });
    save.addEventListener("click", () => pdf.fromButton(save, () => this.savePdf(), this.o.toast));
    const cards = el("button", { className: "btn btn-ghost", type: "button", textContent: "Review flashcards" });
    cards.addEventListener("click", () => this.o.goTo("tab-cards"));
    const ask = el("button", { className: "btn btn-ghost", type: "button", textContent: "Ask the tutor about it" });
    ask.addEventListener("click", () => this.o.goTo("tab-chat", topics.length ? `Explain these topics simply, I got them wrong in my practice exam: ${topics.join(", ")}` : ""));
    const answerText = (q, a) => {
      if (a == null || a === "") return "No answer";
      if (q.type === "mcq") return q.options[a];
      if (q.type === "tf") return a ? "True" : "False";
      return a;
    };
    const right = (q) => (q.type === "mcq" ? q.options[q.answer_index] : q.type === "tf" ? (q.answer_bool ? "True" : "False") : q.model_answer);
    const review = this.qs.map((q, i) => {
      const s = this.scores[i];
      const m = this.marks[i];
      return el("div", { className: s === 1 ? "ok" : s > 0 ? "part" : "no" },
        el("strong", { textContent: `${s === 1 ? "✅" : s > 0 ? "🟡" : "❌"} ${i + 1}. ${q.question}` }),
        el("p", { className: "rv-line" }, el("span", { textContent: "Your answer: " }), answerText(q, this.answers[i])),
        s < 1 || q.type === "short" ? el("p", { className: "rv-line" }, el("span", { textContent: q.type === "short" ? "Model answer: " : "Correct answer: " }), right(q)) : "",
        m?.feedback ? el("p", { className: "rv-fb", textContent: `${m.ai ? "🧑‍🏫 " : ""}${m.feedback}` }) : "",
        q.explanation && s < 1 ? el("p", { className: "rv-ex", textContent: q.explanation }) : "",
        el("small", { className: "rv-mark", textContent: `${s} / 1 mark · ${q.topic}` }),
        s < 1 && this.o.explain ? this.o.explain({
          kind: q.type, question: q.question, options: q.type === "mcq" ? q.options : undefined, correct: right(q),
          picked: this.answers[i] == null || this.answers[i] === "" ? "" : String(answerText(q, this.answers[i])),
          explanation: q.explanation || "",
        }) : "");
    });
    const ring = el("div", { className: "ring", style: "--p:0" }, el("b", { textContent: `${this.pct}%` }));
    const when = this.past ? new Date(this.past.at) : null;
    this.root.replaceChildren(el("div", { className: "card score exam-results" },
      when ? el("p", { className: "exam-past", textContent: `📅 Your exam from ${when.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` }) : "",
      ring,
      el("h2", { textContent: msg }),
      el("p", { className: "exam-sum", textContent: `${Number.isInteger(this.got) ? this.got : this.got.toFixed(1)} of ${n} marks · ${clock(this.secs)} taken${this.ai ? "" : " · quick exam"}` }),
      this.note ? el("p", { className: "exam-note", textContent: this.note }) : "",
      topics.length ? el("div", { className: "exam-topics" }, el("h3", { textContent: "📌 Topics to revise" }), el("div", { className: "chips" }, ...topics.map((t) => el("span", { className: "chip-sm", textContent: t })))) : el("p", { className: "exam-topics", textContent: "🌟 Full marks: nothing to revise!" }),
      el("div", { className: "hero-actions", style: "justify-content:center" }, again, cards, ask, save),
      el("div", { className: "review" }, ...review)));
    let p = 0;
    const tick = () => { p = Math.min(this.pct, p + 2); ring.style.setProperty("--p", p); if (p < this.pct) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  /** Saves this exam (score, topics to revise, every question with your answer and the correction) as a PDF. */
  async savePdf() {
    await renderMath(this.root);
    const st = this.o.getState();
    const results = this.root.querySelector(".exam-results");
    const topics = results.querySelector(".exam-topics");
    const date = new Date(this.past?.at || Date.now()).toLocaleString(undefined, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const body = `<h2>Practice exam</h2>
      <p class="score"><b>Score: ${this.pct}%</b> · ${pdf.esc(results.querySelector(".exam-sum")?.textContent || "")}</p>
      <p class="muted">Taken ${pdf.esc(date)}</p>
      ${topics ? topics.outerHTML.replace(/class="chips"/, 'class="muted"').replace(/<\/span><span/g, "</span> · <span") : ""}
      <h2>Your answers</h2>
      ${[...results.querySelectorAll(".review > div")].map((d) => {
        const c = d.cloneNode(true);
        c.querySelectorAll(".xm").forEach((x) => x.remove()); // the "Explain my mistake" button isn't printed
        return `<div class="box ${d.className}">${c.innerHTML}</div>`;
      }).join("")}`;
    await pdf.savePdf({ title: st.title || "Study set", kind: "Exam results", body, toast: this.o.toast });
  }
}
