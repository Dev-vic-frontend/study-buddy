// Guided lessons: the tutor teaches one topic in stages instead of handing over a summary.
//   1. explains the idea  2. gives a real-life example  3. asks a question  4. checks the answer,
//   names any misconception, and explains again in a different way with a new question if needed.
// The lesson only moves on when the student shows they understand. With the AI on, the explanations,
// questions and marking come from api/_teach.js; without it, the lesson uses the study set's own
// explanations and quiz questions (checked here).

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const paras = (t) => String(t || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => el("p", { textContent: p }));
export const STAGES = ["Learn", "Example", "Your turn", "Check"];
export const GIVE_UP_AFTER = 2; // wrong tries before "come back to this later" shows

/** The offline lesson's "explain again" for try n: a different view of the same notes each time. */
export function offlineReteach(branch, n) {
  const ways = [];
  if (branch.points?.length) ways.push({ approach: "The key facts, one at a time", list: branch.points });
  if (branch.children?.length) ways.push({ approach: "Its parts, one by one", list: branch.children.map((c) => `${c.title}: ${c.explanation}`) });
  if (branch.animation?.steps?.length) ways.push({ approach: "Step by step", list: branch.animation.steps.map((s) => `${s.label}: ${s.detail}`.replace(/: $/, "")) });
  ways.push({ approach: "The explanation again, slowly", text: branch.explanation });
  return ways[(n - 1) % ways.length];
}

/** Marks an offline (multiple-choice) answer. */
export function offlineCheck(q, picked) {
  const right = picked === q.answer_index;
  return {
    verdict: right ? "understood" : "not_yet",
    feedback: right ? `Yes: "${q.options[q.answer_index]}". ${q.explanation || ""}`.trim() : `Not quite. The answer is "${q.options[q.answer_index]}".`,
    misconception: right ? "" : `You picked "${q.options[picked]}". ${q.explanation || ""}`.trim(),
  };
}

/**
 * One guided lesson on one topic. o: { fetcher, getState(), branch, onNeedSignIn(body), onUsed(), toast,
 *   renderMath(root), onUnderstood(), onMissed(), onLater(), onNext() }
 */
export class GuidedLesson {
  constructor(o) {
    this.o = o;
    this.log = el("div", { className: "gl-log", ariaLive: "polite" });
    this.stepper = el("ol", { className: "gl-steps" }, ...STAGES.map((s) => el("li", { textContent: s })));
    this.root = el("div", { className: "gl" }, this.stepper, this.log);
    this.attempt = 0;
    this.approaches = [];
    this.done = false;
    this.offline = null; // null until we know, then true (no AI) or false
    this.qi = 0; // the next offline question
    this.intro();
  }

  stage(n) { [...this.stepper.children].forEach((li, k) => { li.className = k < n ? "done" : k === n ? "on" : ""; }); }
  add(...nodes) {
    for (const n of nodes) if (n) this.log.append(n);
    this.o.renderMath?.(this.log);
    const last = this.log.lastElementChild;
    if (last && this.started) requestAnimationFrame(() => last.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  card(kind, icon, title, ...body) { return el("div", { className: `gl-card gl-${kind}` }, el("div", { className: "gl-tag" }, el("span", { textContent: icon, ariaHidden: "true" }), title), ...body); }
  btn(text, fn, ghost = false) { const b = el("button", { type: "button", className: `btn btn-sm${ghost ? " btn-ghost" : ""}`, textContent: text }); b.addEventListener("click", fn); return b; }
  actions(...b) { return el("div", { className: "gl-actions" }, ...b); }
  /** Removes the last row of buttons (so old choices can't be pressed again). */
  clearActions() { this.log.querySelectorAll(".gl-actions, .gl-answer").forEach((n) => n.remove()); }

  intro() {
    this.stage(-1);
    this.add(this.card("intro", "🎓", "Learn this step by step",
      el("p", { textContent: `I'll explain "${this.o.branch.title}", show you a real-life example, then ask you a question. If something isn't clear yet, I'll explain it a different way. We only move on when you've got it.` }),
      this.actions(this.btn("Start the lesson", () => this.start()))));
  }

  async ask(body) {
    const st = this.o.getState();
    const b = this.o.branch;
    const res = await this.o.fetcher("/api/explain", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: st.title, text: (st.text || "").slice(0, 150_000), topic: { title: b.title, explanation: b.explanation.slice(0, 4000), points: b.points.slice(0, 10) }, ...body }),
    });
    const data = await res.json().catch(() => ({ error: "The server sent an unexpected answer." }));
    if (!res.ok) { if (this.o.onNeedSignIn?.(data)) throw Object.assign(new Error(""), { quiet: true }); throw new Error(data.error || "The AI is busy. Please try again."); }
    if (data.demo) this.offline = true;
    else { this.offline = false; this.o.onUsed?.(); }
    return data;
  }
  thinking(text) { const n = this.card("wait", "⏳", text, el("div", { className: "gl-dots" }, el("i"), el("i"), el("i"))); this.add(n); return n; }
  failed(e, retry) {
    if (e.quiet) return;
    this.add(this.card("error", "⚠️", "That didn't work", el("p", { textContent: e.message }), this.actions(this.btn("Try again", retry))));
  }

  async start() {
    this.started = true;
    this.clearActions();
    this.log.querySelector(".gl-intro")?.remove();
    const wait = this.thinking("Preparing your lesson…");
    let data;
    try { data = await this.ask({ mode: "teach" }); } catch (e) { wait.remove(); return this.failed(e, () => this.start()); }
    wait.remove();
    const b = this.o.branch;
    if (this.offline) {
      this.stage(0);
      this.add(el("p", { className: "gl-note", textContent: "🧪 Demo mode: this lesson uses your study set's own explanations and quiz questions. With the AI on, you get a real-life example, open questions and answers marked for understanding." }),
        this.card("learn", "📖", "The idea", ...paras(b.explanation)),
        this.actions(this.btn("I've read it. Ask me a question", () => this.offlineQuestion())));
      return;
    }
    this.lesson = data.lesson;
    this.stage(0);
    this.add(this.card("learn", "📖", "The idea", ...paras(data.lesson.explanation)),
      this.actions(this.btn("Show me a real-life example", () => this.example())));
  }

  example() {
    this.clearActions();
    this.stage(1);
    this.add(this.card("example", "🌍", "A real-life example", ...paras(this.lesson.example || "—")),
      this.actions(this.btn("I'm ready for a question", () => this.question(this.lesson.question, this.lesson.expected))));
  }

  /** Asks an open question and waits for the student's answer. */
  question(q, expected) {
    this.clearActions();
    this.stage(2);
    this.q = { q, expected };
    const box = el("textarea", { className: "gl-input", rows: 3, maxLength: 2000, placeholder: "Answer in your own words. A sentence or two is enough." });
    const send = this.btn("Check my answer", () => { if (!box.value.trim()) { box.focus(); return this.o.toast("Write your answer first, or tap \"I don't know\"."); } this.check(box.value.trim()); });
    box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send.click(); });
    this.add(this.card("question", "❓", this.attempt ? "Try this one" : "Your turn", el("p", { className: "gl-q", textContent: q })),
      el("div", { className: "gl-answer" }, box, this.actions(send, this.btn("I don't know", () => this.check("I don't know"), true), this.laterBtn())));
    setTimeout(() => box.focus({ preventScroll: true }), 50);
  }

  async check(answer) {
    this.clearActions();
    this.stage(3);
    this.attempt += 1;
    this.add(el("div", { className: "gl-mine" }, el("b", { textContent: "You: " }), answer));
    const wait = this.thinking("Checking your answer…");
    let data;
    try {
      data = await this.ask({ mode: "teachcheck", question: this.q.q, expected: this.q.expected, answer, attempt: Math.min(this.attempt, 8), approaches: this.approaches.slice(-7) });
    } catch (e) {
      wait.remove();
      this.attempt -= 1;
      this.log.lastElementChild?.remove();
      return this.failed(e, () => this.question(this.q.q, this.q.expected));
    }
    wait.remove();
    const c = data.check;
    if (c.approach_key) this.approaches.push(c.approach_key);
    this.verdict(c, () => this.question(c.question, c.expected), c.reteach && this.card("reteach", "🔁", `Another way to see it${c.reteach.approach ? `: ${c.reteach.approach}` : ""}`,
      ...paras(c.reteach.explanation), c.reteach.example ? el("p", { className: "gl-eg" }, el("b", { textContent: "Example: " }), c.reteach.example) : ""));
  }

  /** Shows the marking. Moves on only when understood; otherwise explains again and asks again. */
  verdict(c, askAgain, reteach) {
    const label = { understood: ["good", "✅", "You've got it!"], partly: ["part", "🟡", "Almost there"], not_yet: ["bad", "💡", "Not yet. Let's look again"] }[c.verdict];
    this.add(this.card(`verdict ${label[0]}`, label[1], label[2], el("p", { textContent: c.feedback })));
    if (c.misconception) { this.add(this.card("mix", "⚠️", "A common mix-up", el("p", { textContent: c.misconception }))); this.o.onMissed?.(); }
    if (c.verdict === "understood") {
      this.done = true;
      this.stage(4);
      this.o.onUnderstood?.(this.attempt);
      return this.add(this.card("done", "🎉", "Topic understood", el("p", { textContent: this.attempt === 1 ? "Right first time. Well done!" : `You got there in ${this.attempt} tries. That's how real learning works.` })),
        this.actions(this.btn("Next topic →", () => this.o.onNext())));
    }
    this.add(reteach || "", this.actions(this.btn("Ask me again", askAgain), this.laterBtn()));
  }

  laterBtn() {
    if (this.attempt < GIVE_UP_AFTER) return "";
    return this.btn("Come back to this later", () => { this.o.onLater?.(); }, true);
  }

  /** Offline: one of the topic's quiz questions, as buttons. */
  offlineQuestion() {
    this.clearActions();
    const qs = this.o.branch.quiz || [];
    if (!qs.length) {
      this.stage(2);
      return this.add(this.card("question", "❓", "Your turn", el("p", { textContent: "This topic has no quiz questions yet. Close your notes and explain it out loud in your own words. Could you do it?" })),
        this.actions(this.btn("Yes, I could explain it", () => this.verdict({ verdict: "understood", feedback: "Great. Being able to explain it in your own words is the best sign you understand it." })),
          this.btn("Not yet", () => { this.attempt += 1; this.verdict({ verdict: "not_yet", feedback: "No problem. Here it is another way." }, () => this.offlineQuestion(), this.offlineAgain()); }, true)));
    }
    const q = qs[this.qi % qs.length];
    this.qi += 1;
    this.stage(2);
    const opts = el("div", { className: "options gl-answer" }, ...q.options.map((o, j) => {
      const b = el("button", { type: "button", className: "opt" }, el("span", { className: "letter", textContent: "ABCD"[j] }), el("span", { textContent: o }));
      b.addEventListener("click", () => {
        opts.querySelectorAll("button").forEach((x, z) => { x.disabled = true; if (z === q.answer_index) x.classList.add("correct"); else if (z === j) x.classList.add("wrong"); });
        this.stage(3);
        this.attempt += 1;
        const c = offlineCheck(q, j);
        opts.classList.remove("gl-answer"); // keep the marked options on screen
        this.verdict(c, () => this.offlineQuestion(), c.verdict === "understood" ? null : this.offlineAgain());
      });
      return b;
    }));
    this.add(this.card("question", "❓", this.attempt ? "Try this one" : "Your turn", el("p", { className: "gl-q", textContent: q.question })), opts);
  }
  offlineAgain() {
    const r = offlineReteach(this.o.branch, this.attempt);
    return this.card("reteach", "🔁", `Another way to see it: ${r.approach}`, r.list ? el("ol", {}, ...r.list.map((x) => el("li", { textContent: x }))) : el("div", {}, ...paras(r.text)));
  }
}
