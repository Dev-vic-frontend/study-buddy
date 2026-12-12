// Interactive learning maps: the study set as a map instead of one long summary. The main topic sits in the
// middle with its big ideas around it (e.g. the circulatory system: the heart, blood vessels, circulation,
// diseases). Tapping one opens its explanation, an animation of how it works, and a short quiz.
// A map is made straight away from the study set itself; the AI can then draw a richer one (api/_map.js).
import { GuidedLesson } from "./teach.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
const STOP = new Set("the a an and or of to in on for with by is are was were be as at from that this it its their they which what how why when into than then also can does do".split(" "));
const words = (t) => new Set(String(t || "").toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
const chTitle = (t) => String(t || "").replace(/^\s*\d+[.):]\s+/, "").trim();
/** A few words to name a step, cut at a sensible place ("Photolysis means splitting…"). */
export function shortLabel(p) {
  const clause = String(p).split(/[,.;:(]/)[0].trim();
  const w = clause.split(/\s+/);
  return w.length <= 4 ? clause : `${w.slice(0, 3).join(" ")}…`;
}
const paras = (t) => String(t || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

// an icon that fits a branch, from words in its title (the AI picks its own)
const ICONS = [
  [/heart|cardi/, "❤️"], [/blood|vessel|arter|vein|capillar/, "🩸"], [/disease|infect|illness|disorder|virus|bacteri|patholog/, "🦠"],
  [/brain|nerv|neuro/, "🧠"], [/lung|breath|respirat/, "🫁"], [/cell|tissue|organel/, "🔬"], [/gene|dna|chromos|inherit/, "🧬"],
  [/plant|leaf|leaves|photosynth|chloro/, "🌿"], [/light|sun|energy/, "☀️"], [/water|ocean|river/, "💧"], [/cycle|circulat/, "🔄"],
  [/chemi|reaction|acid|molecul|atom|bond/, "⚗️"], [/force|motion|physic|newton/, "🧲"], [/electr|current|circuit/, "⚡"],
  [/math|equation|formula|calcul|algebra|number/, "➗"], [/money|econom|market|price|trade/, "💰"], [/law|legal|court|right/, "⚖️"],
  [/history|war|empire|colon/, "🏛️"], [/computer|program|code|software|data|algorithm/, "💻"], [/earth|climate|weather|environment/, "🌍"],
  [/food|nutri|digest|stomach/, "🍎"], [/factor|limit|rate/, "📈"], [/use|importan|why|matter/, "⭐"], [/stage|step|process|phase/, "🪜"],
];
const iconFor = (t, i) => ICONS.find(([re]) => re.test(String(t).toLowerCase()))?.[1] || ["📘", "📗", "📙", "📕", "📒", "📓", "📔", "📚"][i % 8];

/** How a branch's points are best animated: going round, two things side by side, or steps in order. */
export function animationKind(text) {
  const t = String(text || "").toLowerCase();
  if (/\bcycle\b|circulat|goes round|repeats|recycl/.test(t)) return "cycle";
  if (/\bvs\.?\b|versus|difference between|compared? (to|with)/.test(t)) return "compare";
  return "steps";
}

/**
 * A learning map made from the study set itself, with no AI: a branch per chapter, its points as the animation's
 * steps, key terms found in it as its smaller parts, and the quiz questions that match it best.
 */
export function mapFromSet(set, title = "") {
  const s = set?.summary || {};
  const chapters = (Array.isArray(s.chapters) ? s.chapters : []).filter((c) => c && chTitle(c.title));
  const source = chapters.length >= 2 ? chapters
    : (s.key_points || []).slice(0, 6).map((p, i) => ({ title: String(p).split(/[,.:;]/)[0].split(" ").slice(0, 4).join(" ") || `Idea ${i + 1}`, summary: p, points: [p] }));
  const quiz = (Array.isArray(set?.quiz) ? set.quiz : []).filter((q) => q && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.answer_index));
  const terms = Array.isArray(s.key_terms) ? s.key_terms : [];
  const branches = source.slice(0, 8).map((c, i) => {
    const t = chTitle(c.title);
    const text = `${t} ${c.summary || ""} ${(c.points || []).join(" ")}`;
    const lower = text.toLowerCase();
    const children = terms.filter((k) => k?.term && lower.includes(String(k.term).toLowerCase())).slice(0, 4).map((k) => ({ title: String(k.term).slice(0, 60), explanation: String(k.definition || "").slice(0, 500) }));
    const points = (c.points || []).filter(Boolean).map(String);
    const kind = animationKind(text);
    const steps = points.slice(0, kind === "compare" ? 2 : 6).map((p) => {
      const m = p.match(/^([^:–—]{2,40})[:–—]\s*(.+)$/);
      if (m && m[1].trim().split(/\s+/).length <= 6) return { label: m[1].trim(), detail: m[2].trim().slice(0, 200) };
      return { label: shortLabel(p), detail: p.slice(0, 200) };
    });
    return {
      title: t.slice(0, 60), icon: iconFor(t, i), summary: String(c.summary || "").split(/(?<=[.!?])\s/)[0].slice(0, 200),
      explanation: String(c.summary || points.join(" ")).slice(0, 2000), points: points.slice(0, 5), children,
      animation: steps.length >= 2 ? { kind: kind === "compare" && steps.length < 2 ? "steps" : kind, steps } : null,
      quiz: [], words: words(`${t} ${t} ${c.summary || ""} ${points.join(" ")}`),
    };
  });
  // each question goes to the branch it shares the most words with (at most 3 a branch; a question that
  // matches none goes to a branch with the fewest)
  for (const q of quiz) {
    const qw = [...words(`${q.question} ${q.options[q.answer_index]}`)];
    const open = branches.filter((b) => b.quiz.length < 3);
    if (!open.length) break;
    const scored = open.map((b) => ({ b, s: qw.filter((x) => b.words.has(x)).length }));
    const best = Math.max(...scored.map((x) => x.s));
    (best > 0 ? scored.find((x) => x.s === best) : scored.sort((a, c) => a.b.quiz.length - c.b.quiz.length)[0]).b.quiz.push(q);
  }
  for (const b of branches) delete b.words;
  const main = chTitle(title).replace(/\s*[-–—|:]\s*(study guide|notes?|lecture.*|summary)$/i, "") || "Your topic";
  return { title: main.slice(0, 80), summary: String(s.overview || "").split(/(?<=[.!?])\s/)[0].slice(0, 300), branches, source: "notes" };
}

/** Where each branch sits around the centre of a w × h map: evenly round a circle (an ellipse on wide screens), starting at the top. */
export function radialLayout(n, w, h) {
  const cx = w / 2, cy = h / 2, rx = w / 2 - 100, ry = h / 2 - 56;
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) };
  });
}

/**
 * The Map tab. o: { fetcher, getState(), save(), toast, renderMath(root), onNeedSignIn(body), onUsed(),
 *   ask(question) (opens the tutor), onExplored(branch), onQuizDone(branch, right, total) }
 */
export class LearnMap {
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.sel = null;
    addEventListener("resize", () => { if (this.root.offsetParent && this.map) { clearTimeout(this.rt); this.rt = setTimeout(() => this.drawMap(), 150); } });
  }

  /** Shows the map of the open study set (making it from the set the first time). */
  show() {
    const st = this.o.getState();
    if (!st?.set) return;
    if (!st.map) { st.map = mapFromSet(st.set, st.title); st.mapProgress = { explored: {}, quiz: {} }; this.o.save(); }
    st.mapProgress ||= { explored: {}, quiz: {} };
    if (this.forSet !== st.map) { this.forSet = st.map; this.sel = null; this.lessons = {}; }
    st.mapProgress.taught ||= {};
    this.map = st.map;
    this.prog = st.mapProgress;
    this.render();
  }

  render() {
    const m = this.map;
    const done = m.branches.filter((_, i) => this.prog.explored[i]).length;
    const taught = m.branches.filter((_, i) => this.prog.taught[i]).length;
    const guided = el("button", { type: "button", className: "btn btn-sm", textContent: taught ? `🎓 Continue the guided lesson (${taught}/${m.branches.length})` : "🎓 Start a guided lesson" });
    guided.addEventListener("click", () => this.teachNext(-1));
    if (taught === m.branches.length) guided.textContent = "🎓 Guided lesson finished. Go again";
    const ai = m.source !== "ai" ? el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "✨ Make a richer map with AI" }) : "";
    if (ai) ai.addEventListener("click", () => this.makeWithAI(ai));
    this.canvas = el("div", { className: "lm-canvas" });
    this.panel = el("div", { className: "card lm-panel", hidden: this.sel == null, tabIndex: -1 });
    this.root.replaceChildren(
      el("div", { className: "lm-head" },
        el("div", {}, el("h2", { textContent: "🗺️ Learning map" }),
          el("p", { className: "lm-sub", textContent: `Tap a topic to explore it, or take the guided lesson: I teach each topic and we only move on when you've got it. ${done} of ${m.branches.length} explored.` })),
        el("div", { className: "lm-head-btns" }, guided, ai)),
      el("div", { className: "lm-bar", role: "progressbar", ariaLabel: "Topics explored", ariaValueMin: "0", ariaValueMax: String(m.branches.length), ariaValueNow: String(done) },
        el("i", { style: `width:${Math.round((done / m.branches.length) * 100)}%` })),
      el("div", { className: "lm-wrap" }, this.canvas, this.panel));
    this.drawMap();
    if (this.sel != null) this.open(this.sel, false);
  }

  drawMap() {
    const m = this.map, box = this.canvas;
    if (!box) return;
    const W = box.clientWidth || 700;
    const wide = W >= 620 && this.sel == null || W >= 760;
    box.classList.toggle("lm-list", !wide);
    const node = (b, i) => {
      const n = el("button", { type: "button", className: `lm-node${this.sel === i ? " on" : ""}${this.prog.explored[i] ? " seen" : ""}`, ariaLabel: `${b.title}. ${b.summary}${this.prog.explored[i] ? ". Explored" : ""}`, title: b.summary },
        el("span", { className: "lm-ico", textContent: b.icon, ariaHidden: "true" }),
        el("span", { className: "lm-t" }, el("b", { textContent: b.title }), wide ? "" : el("small", { textContent: b.summary })),
        this.prog.taught[i] ? el("span", { className: "lm-star lm-cap", textContent: "🎓", title: "Understood in the guided lesson" })
          : this.prog.quiz[i] != null && this.prog.quiz[i] === b.quiz.length && b.quiz.length ? el("span", { className: "lm-star", textContent: "★", title: "Quiz aced" }) : this.prog.explored[i] ? el("span", { className: "lm-tick", textContent: "✓" }) : "");
      n.addEventListener("click", () => this.open(i));
      return n;
    };
    const centre = el("div", { className: "lm-centre" }, el("b", { textContent: m.title }), m.summary && !wide ? el("small", { textContent: m.summary }) : "");
    if (!wide) { box.style.height = ""; box.replaceChildren(centre, el("div", { className: "lm-rail" }, ...m.branches.map(node))); return; }
    const H = Math.max(380, Math.min(560, 300 + m.branches.length * 30));
    box.style.height = `${H}px`;
    const pos = radialLayout(m.branches.length, W, H);
    const lines = svg("svg", { class: "lm-lines", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    pos.forEach((p, i) => lines.append(svg("path", { d: `M${W / 2},${H / 2} Q${(W / 2 + p.x) / 2},${(H / 2 + p.y) / 2 + (i % 2 ? 18 : -18)} ${p.x},${p.y}`, class: `lm-line${this.sel === i ? " on" : ""}${this.prog.explored[i] ? " seen" : ""}` })));
    centre.style.left = `${W / 2}px`; centre.style.top = `${H / 2}px`;
    box.replaceChildren(lines, centre, ...m.branches.map((b, i) => { const n = node(b, i); n.style.left = `${pos[i].x}px`; n.style.top = `${pos[i].y}px`; return n; }));
  }

  /** Opens a branch: its explanation first, then the animation and the quiz. */
  open(i, focus = true) {
    const b = this.map.branches[i];
    const first = this.sel !== i;
    this.sel = i;
    if (first) this.view = "learn";
    if (!this.prog.explored[i]) { this.prog.explored[i] = true; this.o.save(); this.o.onExplored?.(b); this.render(); return this.reveal(); }
    this.drawMap();
    const close = el("button", { type: "button", className: "bt-x lm-x", ariaLabel: "Close this topic", textContent: "✕" });
    close.addEventListener("click", () => { this.sel = null; this.stopAnim(); this.render(); });
    const T = [["learn", "📖 Explain"], ["teach", this.prog.taught[i] ? "🎓 Teach me ✓" : "🎓 Teach me"], ...(b.animation ? [["anim", "🎞️ Animation"]] : []), ...(b.quiz.length ? [["quiz", `✅ Quiz (${b.quiz.length})`]] : [])];
    if (!T.some(([k]) => k === this.view)) this.view = "learn";
    const tabs = el("div", { className: "bh-tabs", role: "tablist" }, ...T.map(([k, label]) => {
      const t = el("button", { type: "button", role: "tab", className: "bh-tab", textContent: label, ariaSelected: String(k === this.view) });
      t.addEventListener("click", () => { this.view = k; this.open(i); });
      return t;
    }));
    this.stopAnim();
    const body = el("div", { className: "lm-body" });
    const nav = el("div", { className: "lm-nav" });
    const prev = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Previous topic", disabled: i === 0 });
    prev.addEventListener("click", () => { this.view = "learn"; this.open(i - 1); });
    const next = el("button", { type: "button", className: "btn btn-sm", textContent: i === this.map.branches.length - 1 ? "Back to the map" : "Next topic →" });
    next.addEventListener("click", () => { this.view = "learn"; if (i === this.map.branches.length - 1) { this.sel = null; this.render(); } else this.open(i + 1); });
    nav.append(prev, next);
    this.panel.hidden = false;
    this.panel.replaceChildren(close,
      el("div", { className: "lm-p-head" }, el("span", { className: "lm-ico big", textContent: b.icon, ariaHidden: "true" }), el("h3", { textContent: b.title })),
      tabs, body, nav);
    if (this.view === "learn") this.learn(b, body);
    if (this.view === "anim") this.anim(b, body);
    if (this.view === "quiz") this.quiz(b, i, body);
    if (this.view === "teach") { body.append(this.lesson(i).root); nav.hidden = !this.prog.taught[i] && !this.lessons[i]?.done; }
    this.o.renderMath?.(this.panel);
    if (focus) this.reveal();
  }

  /** Focuses the open topic; on a phone (map above, topic below) also scrolls to its top. */
  reveal() {
    this.panel.focus({ preventScroll: true });
    if (this.panel.offsetTop > this.canvas.offsetTop + 40) this.panel.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  learn(b, body) {
    const ask = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "💬 Ask the tutor about this" });
    ask.addEventListener("click", () => this.o.ask(`Explain "${b.title}" to me simply, with an example.`));
    body.append(
      ...paras(b.explanation).map((p) => el("p", { textContent: p })),
      b.points.length ? el("div", { className: "lm-points" }, el("b", { textContent: "Remember" }), el("ul", {}, ...b.points.map((p) => el("li", { textContent: p })))) : "",
      b.children.length ? el("div", { className: "lm-kids" }, el("b", { textContent: "Explore its parts" }),
        ...b.children.map((c) => el("details", { className: "lm-kid" }, el("summary", { textContent: c.title }), el("p", { textContent: c.explanation || "—" })))) : "",
      el("div", { className: "lm-actions" }, this.goBtn("🎓 Teach me step by step", "teach"), b.animation ? this.goBtn("🎞️ See it animated", "anim") : "", b.quiz.length ? this.goBtn("✅ Quiz me on this", "quiz") : "", ask));
  }
  goBtn(text, view) {
    const g = el("button", { type: "button", className: "btn btn-sm", textContent: text });
    g.addEventListener("click", () => { this.view = view; this.open(this.sel); });
    return g;
  }

  /** The guided lesson for branch i (kept while the map is open, so switching tabs doesn't lose it). */
  lesson(i) {
    const b = this.map.branches[i];
    this.lessons ||= {};
    return (this.lessons[i] ||= new GuidedLesson({
      ...this.o, branch: b,
      onUnderstood: (tries) => {
        const first = !this.prog.taught[i];
        this.prog.taught[i] = true;
        this.prog.explored[i] = true;
        this.o.save();
        this.drawMap();
        if (first) this.o.onUnderstood?.(b, tries);
      },
      onMissed: () => this.o.onMissed?.(b),
      onLater: () => { this.o.toast(`"${b.title}" is saved for later. Come back to it any time.`, "📌"); this.teachNext(i); },
      onNext: () => this.teachNext(i),
    }));
  }

  /** Opens the guided lesson on the next topic after i that isn't understood yet (or the map when all are). */
  teachNext(i) {
    const n = this.map.branches.length;
    let k = [...Array(n).keys()].map((x) => (i + 1 + x) % n).find((x) => !this.prog.taught[x]);
    if (k == null) {
      if (i >= 0) { this.sel = null; this.render(); return this.o.toast("You've understood every topic on this map. Brilliant!", "🎉"); }
      this.prog.taught = {}; // "go again"
      this.o.save();
      this.lessons = {};
      k = 0;
    }
    this.view = "teach";
    this.sel = k;
    this.render();
    this.reveal();
  }

  stopAnim() { clearInterval(this.animTimer); this.animTimer = null; }

  /** The animation: steps light up in turn (in a row, or round a circle for a cycle), or two things slide in side by side. */
  anim(b, body) {
    const { kind, steps } = b.animation;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (kind === "compare") {
      const cols = steps.map((s, k) => el("div", { className: `lm-cmp lm-cmp-${k}` }, el("b", { textContent: s.label }),
        el("ul", {}, ...s.detail.split(/;|\. |, (?=[a-z])/).map((x) => x.trim()).filter(Boolean).map((x) => el("li", { textContent: x })))));
      const row = el("div", { className: `lm-compare${calm ? " in" : ""}` }, cols[0], el("span", { className: "lm-vs", textContent: "vs" }), cols[1]);
      const again = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "↻ Replay" });
      again.addEventListener("click", () => { row.classList.remove("in"); void row.offsetWidth; row.classList.add("in"); });
      body.append(row, el("div", { className: "lm-anim-ctl" }, again));
      requestAnimationFrame(() => requestAnimationFrame(() => row.classList.add("in")));
      return;
    }
    let at = 0;
    const cycle = kind === "cycle";
    const nodes = steps.map((s, k) => el("div", { className: "lm-step", style: `--k:${k};--n:${steps.length}` }, el("span", { className: "lm-step-n", textContent: String(k + 1) }), el("b", { textContent: s.label })));
    const stage = el("div", { className: cycle ? "lm-cycle" : "lm-steps" }, ...nodes);
    if (cycle) stage.append(el("div", { className: "lm-cycle-arrow", ariaHidden: "true", textContent: "↻" }));
    const detail = el("p", { className: "lm-detail", ariaLive: "polite" });
    const count = el("span", { className: "lm-count" });
    const play = el("button", { type: "button", className: "btn btn-sm" });
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "‹", ariaLabel: "Previous step" });
    const fwd = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "›", ariaLabel: "Next step" });
    const show = () => {
      nodes.forEach((n, k) => { n.classList.toggle("on", k === at); n.classList.toggle("past", cycle ? false : k < at); });
      const d = steps[at].detail || "", lab = steps[at].label.replace(/…$/, "");
      detail.replaceChildren(...(d.toLowerCase().startsWith(lab.toLowerCase()) ? [d] : [el("b", { textContent: `${steps[at].label}: ` }), d]));
      count.textContent = `Step ${at + 1} of ${steps.length}${cycle ? " · then round again" : ""}`;
      play.textContent = this.animTimer ? "⏸ Pause" : "▶ Play";
      this.o.renderMath?.(detail);
    };
    const step = (d) => { at = cycle ? (at + d + steps.length) % steps.length : Math.max(0, Math.min(steps.length - 1, at + d)); show(); };
    const run = () => {
      if (this.animTimer) { this.stopAnim(); return show(); }
      if (!cycle && at === steps.length - 1) at = -1;
      this.animTimer = setInterval(() => { if (!cycle && at >= steps.length - 1) { this.stopAnim(); return show(); } step(1); }, 2400);
      step(1);
    };
    play.addEventListener("click", run);
    back.addEventListener("click", () => { this.stopAnim(); step(-1); });
    fwd.addEventListener("click", () => { this.stopAnim(); step(1); });
    nodes.forEach((n, k) => n.addEventListener("click", () => { this.stopAnim(); at = k; show(); }));
    body.append(stage, detail, el("div", { className: "lm-anim-ctl" }, back, play, fwd, count));
    show();
    if (!calm) { at = -1; run(); }
  }

  quiz(b, i, body) {
    const picks = [];
    const result = el("div", { className: "lm-result", ariaLive: "polite" });
    const finish = () => {
      const right = b.quiz.filter((q, k) => picks[k] === q.answer_index).length;
      const before = this.prog.quiz[i];
      this.prog.quiz[i] = Math.max(before ?? 0, right);
      this.o.save();
      result.replaceChildren(el("b", { textContent: right === b.quiz.length ? `★ ${right} of ${b.quiz.length}: you've got this topic!` : `${right} of ${b.quiz.length} right. Read the explanation again, then retry.` }));
      if (right < b.quiz.length) {
        const again = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "↻ Try again" });
        again.addEventListener("click", () => this.open(i));
        result.append(" ", again);
      }
      if (before == null || (right === b.quiz.length && before < right)) this.o.onQuizDone?.(b, right, b.quiz.length);
      this.drawMap();
    };
    body.append(...b.quiz.map((q, k) => {
      const box = el("div", { className: "lm-q" }, el("p", { className: "q-text", textContent: `${k + 1}. ${q.question}` }));
      const opts = el("div", { className: "options" }, ...q.options.map((o, j) => {
        const btn = el("button", { type: "button", className: "opt" }, el("span", { className: "letter", textContent: "ABCD"[j] }), el("span", { textContent: o }));
        btn.addEventListener("click", () => {
          if (picks[k] != null) return;
          picks[k] = j;
          opts.querySelectorAll("button").forEach((x, z) => { x.disabled = true; if (z === q.answer_index) x.classList.add("correct"); else if (z === j) x.classList.add("wrong"); });
          box.append(el("div", { className: `explain ${j === q.answer_index ? "good" : "bad"}`, role: "status" }, el("strong", { textContent: j === q.answer_index ? "✅ Correct! " : "❌ Not quite. " }), q.explanation || ""));
          this.o.renderMath?.(box);
          if (picks.filter((x) => x != null).length === b.quiz.length) finish();
        });
        return btn;
      }));
      box.append(opts);
      return box;
    }), result);
  }

  async makeWithAI(btn) {
    const st = this.o.getState();
    btn.disabled = true;
    btn.textContent = "✨ Drawing your map… (up to a minute)";
    try {
      const res = await this.o.fetcher("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "map", title: st.title, text: (st.text || "").slice(0, 150_000) }) });
      const data = await res.json().catch(() => ({ error: "The server sent an unexpected answer." }));
      if (!res.ok) { if (this.o.onNeedSignIn?.(data)) return; throw new Error(data.error || "The AI is busy. Please try again."); }
      if (data.demo || !data.map) { this.o.toast("Demo mode: connect the AI for a richer map. This map is made from your study set.", "🧪"); btn.disabled = false; btn.textContent = "✨ Make a richer map with AI"; return; }
      st.map = { ...data.map, source: "ai" };
      st.mapProgress = { explored: {}, quiz: {} };
      this.o.save();
      this.o.onUsed?.();
      this.o.toast("Your new learning map is ready.", "🗺️");
      this.show();
    } catch (e) {
      this.o.toast(e.message);
      btn.disabled = false;
      btn.textContent = "✨ Make a richer map with AI";
    }
  }
}
