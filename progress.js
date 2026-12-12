// "My progress": every study set at a glance. Streak, cards learned, practice exam scores over
// time (a line per course), the weakest topics across all exams, and each course's status.
import * as srs from "./srs.js";
import { scoreOf } from "./exam.js";
import { daysBetween, dayKey } from "./plan.js";
import { card as xpCard } from "./xp-ui.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kids) if (k != null) n.append(k);
  return n;
};
const MAX_LINES = 4; // courses on the chart (fixed colour slots, never cycled)
const short = (t, n = 22) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const dateText = (t, o = { day: "numeric", month: "short" }) => new Date(t).toLocaleDateString(undefined, o);

/** Topics with the most lost marks across every saved exam (those with their questions kept). */
export function weakTopicsAcross(courses) {
  const m = new Map();
  for (const c of courses) {
    for (const e of c.exams || []) {
      if (!Array.isArray(e.qs) || !Array.isArray(e.answers)) continue;
      e.qs.forEach((q, i) => {
        const s = scoreOf(q, e.answers[i], e.marks?.[i]);
        const key = `${c.id ?? c.title}|${(q.topic || "General").toLowerCase()}`;
        const t = m.get(key) || { topic: q.topic || "General", course: c, asked: 0, lost: 0 };
        t.asked++;
        t.lost += 1 - s;
        m.set(key, t);
      });
    }
  }
  return [...m.values()].filter((t) => t.lost >= 1 && t.lost / t.asked >= 0.34)
    .sort((a, b) => b.lost / b.asked - a.lost / a.asked || b.lost - a.lost).slice(0, 6);
}

/** One course's numbers. */
export function courseStats(c, now = Date.now()) {
  const total = c.total || 0;
  const sched = c.srs || srs.fromMastered(c.mastered || []);
  const learned = srs.learned(sched).length;
  const { due, fresh } = srs.dueCount(total, sched, now);
  const exams = (c.exams || []).filter((e) => Number.isFinite(e.score)).sort((a, b) => a.at - b.at);
  return {
    total, learned, due: total ? due + fresh : 0, exams,
    best: exams.length ? Math.max(...exams.map((e) => e.score)) : null,
    latest: exams.at(-1)?.score ?? null,
    change: exams.length >= 2 ? exams.at(-1).score - exams[0].score : null,
    daysLeft: c.examDate ? daysBetween(dayKey(new Date(now)), c.examDate) : null,
  };
}

export class ProgressPage {
  /** o: { load() -> courses, onBack(), onOpen(course, tab, question), streak() -> { count } } */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.courses = [];
    window.addEventListener("resize", () => {
      if (this.root.offsetParent && this.chartBox) {
        clearTimeout(this.rt);
        this.rt = setTimeout(() => this.drawChart(), 150);
      }
    });
  }

  async show() {
    this.root.replaceChildren(this.header(), el("div", { className: "card pg-loading", role: "status" }, el("div", { className: "spinner" }), el("p", { textContent: "Loading your progress…" })));
    try {
      this.courses = await this.o.load();
    } catch (e) {
      this.root.replaceChildren(this.header(), el("div", { className: "card" }, el("p", { textContent: `⚠️ ${e.message || "Couldn't load your progress."}` })));
      return;
    }
    this.render();
  }

  header() {
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Back" });
    back.addEventListener("click", () => this.o.onBack());
    return el("div", { className: "pg-head" }, back, el("h1", { textContent: "📊 My progress" }));
  }

  render() {
    const cs = this.courses.map((c) => ({ c, s: courseStats(c) }));
    if (!cs.length) {
      this.root.replaceChildren(this.header(), xpCard(), el("div", { className: "card pg-empty" },
        el("div", { className: "big", textContent: "🌱" }), el("h2", { textContent: "Nothing to show yet" }),
        el("p", { textContent: "Make a study set and take a practice exam, and your progress shows up here." })));
      return;
    }
    const cards = cs.reduce((a, x) => a + x.s.total, 0);
    const learned = cs.reduce((a, x) => a + x.s.learned, 0);
    const due = cs.reduce((a, x) => a + x.s.due, 0);
    const exams = cs.flatMap((x) => x.s.exams);
    const lastScores = cs.filter((x) => x.s.latest != null).map((x) => x.s.latest);
    const next = cs.filter((x) => x.s.daysLeft != null && x.s.daysLeft >= 0).sort((a, b) => a.s.daysLeft - b.s.daysLeft)[0];
    const streak = this.o.streak().count;

    const tile = (ico, big, label, sub) => el("div", { className: "pg-tile" }, el("span", { className: "pg-ico", textContent: ico, ariaHidden: "true" }),
      el("div", {}, el("b", { textContent: big }), el("small", { textContent: label }), sub ? el("small", { className: "pg-sub", textContent: sub }) : ""));
    const tiles = el("div", { className: "pg-tiles" },
      tile("🔥", `${streak} day${streak === 1 ? "" : "s"}`, "study streak"),
      tile("🧠", `${learned} / ${cards}`, "flashcards learned", due ? `${due} to review today` : "all caught up today"),
      tile("📝", String(exams.length), `practice exam${exams.length === 1 ? "" : "s"} taken`, lastScores.length ? `latest average ${Math.round(lastScores.reduce((a, b) => a + b, 0) / lastScores.length)}%` : ""),
      tile("📅", next ? (next.s.daysLeft === 0 ? "Today" : `${next.s.daysLeft} day${next.s.daysLeft === 1 ? "" : "s"}`) : "–", next ? `to ${short(next.c.title, 26)}` : "no exam date set", next ? "" : "Set one in a study set's Plan tab"));

    // exam scores chart
    this.series = cs.filter((x) => x.s.exams.length).sort((a, b) => b.s.exams.at(-1).at - a.s.exams.at(-1).at).slice(0, MAX_LINES);
    const hidden = cs.filter((x) => x.s.exams.length).length - this.series.length;
    this.chartBox = el("div", { className: "pg-chart" });
    const legend = el("div", { className: "pg-legend" }, ...this.series.map((x, i) => el("span", {}, el("i", { className: `s${i + 1}` }), short(x.c.title, 28))));
    const table = el("details", { className: "pg-table" }, el("summary", { textContent: "Show the scores as a table" }),
      el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Date" }), el("th", { textContent: "Course" }), el("th", { textContent: "Score" }))),
        el("tbody", {}, ...cs.flatMap((x) => x.s.exams.map((e) => ({ e, t: x.c.title }))).sort((a, b) => b.e.at - a.e.at)
          .map(({ e, t }) => el("tr", {}, el("td", { textContent: dateText(e.at) }), el("td", { textContent: t }), el("td", { textContent: `${e.score}%` }))))));
    const chartCard = el("div", { className: "card pg-card" },
      el("h2", { textContent: "Practice exam scores over time" }),
      exams.length >= 2
        ? el("div", {}, this.series.length > 1 ? legend : "", this.chartBox,
          hidden > 0 ? el("p", { className: "pg-note", textContent: `Showing your ${MAX_LINES} most recent courses. All scores are in the table.` }) : "", table)
        : el("p", { className: "pg-note", textContent: exams.length ? "Take one more practice exam to see how your score changes." : "Take a practice exam (📝 Exam tab) and your scores will show here." }));

    // weakest topics
    const weak = weakTopicsAcross(this.courses);
    const weakCard = el("div", { className: "card pg-card" },
      el("h2", { textContent: "Topics to work on" }),
      weak.length
        ? el("ul", { className: "pg-weak" }, ...weak.map((t) => {
          const go = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Ask the tutor →" });
          go.addEventListener("click", () => this.o.onOpen(t.course, "tab-chat", `Explain "${t.topic}" simply, step by step. I keep getting it wrong in my practice exams.`, go));
          const pct = Math.round((t.lost / t.asked) * 100);
          return el("li", {},
            el("div", { className: "pg-weak-main" }, el("b", { textContent: t.topic }),
              el("small", { textContent: `${short(t.course.title, 30)} · ${pct}% of marks missed in ${t.asked} question${t.asked === 1 ? "" : "s"}` }),
              el("div", { className: "pg-bar no", role: "img", ariaLabel: `${pct}% missed` }, el("i", { style: `width:${pct}%` }))),
            go);
        }))
        : el("p", { className: "pg-note", textContent: exams.length ? "🌟 No weak topics right now. Keep taking practice exams to stay sharp." : "Take practice exams and the topics you miss most will show here." }));

    // each course
    const list = el("ul", { className: "pg-courses" }, ...cs.map(({ c, s }) => {
      const open = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Open →" });
      open.addEventListener("click", () => this.o.onOpen(c, s.due ? "tab-cards" : "tab-summary", "", open));
      const pct = s.total ? Math.round((s.learned / s.total) * 100) : 0;
      const trend = s.change == null ? "" : s.change > 0 ? ` ▲ up ${s.change}%` : s.change < 0 ? ` ▼ down ${-s.change}%` : " · steady";
      return el("li", {},
        el("div", { className: "pg-c-main" },
          el("b", { textContent: c.title }),
          el("div", { className: "pg-bar", role: "img", ariaLabel: `${pct}% of flashcards learned` }, el("i", { style: `width:${pct}%` })),
          el("small", { textContent: [
            `🧠 ${s.learned}/${s.total} cards learned`,
            s.due ? `🃏 ${s.due} due today` : null,
            s.latest != null ? `📝 latest ${s.latest}%${trend}` : "📝 no exam yet",
            s.daysLeft != null && s.daysLeft >= 0 ? `📅 exam ${s.daysLeft === 0 ? "today" : s.daysLeft === 1 ? "tomorrow" : `in ${s.daysLeft} days`}` : null,
          ].filter(Boolean).join(" · ") })),
        open);
    }));

    this.root.replaceChildren(this.header(), tiles, xpCard(), chartCard, weakCard,
      el("div", { className: "card pg-card" }, el("h2", { textContent: `Your courses (${cs.length})` }), list));
    if (exams.length >= 2) this.drawChart();
  }

  /** A line per course: x = date, y = score 0-100%. Dots have a hover/tap tooltip. */
  drawChart() {
    const box = this.chartBox;
    if (!box) return;
    const W = Math.max(280, box.clientWidth || 600), H = W < 480 ? 220 : 260;
    const m = { l: 40, r: 46, t: 12, b: 28 };
    const pts = this.series.flatMap((x) => x.s.exams.map((e) => e.at));
    let t0 = Math.min(...pts), t1 = Math.max(...pts);
    if (t1 - t0 < 86400000) { t0 -= 43200000; t1 += 43200000; }
    const X = (t) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - v / 100) * (H - m.t - m.b);
    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": "Practice exam scores over time, one line per course. The same numbers are in the table below." });
    for (const v of [0, 50, 100]) {
      g.append(svg("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "pg-grid" }),
        svg("text", { x: m.l - 8, y: Y(v) + 4, class: "pg-axis", "text-anchor": "end" }, `${v}%`));
    }
    const ticks = W < 480 ? 3 : 4;
    for (let i = 0; i < ticks; i++) {
      const t = t0 + ((t1 - t0) * i) / (ticks - 1);
      g.append(svg("text", { x: X(t), y: H - 8, class: "pg-axis", "text-anchor": i === 0 ? "start" : i === ticks - 1 ? "end" : "middle" }, dateText(t)));
    }
    const tip = el("div", { className: "pg-tip", hidden: true });
    const ends = [];
    this.series.forEach((x, i) => {
      const es = x.s.exams;
      const cls = `s${i + 1}`;
      if (es.length > 1) g.append(svg("polyline", { points: es.map((e) => `${X(e.at)},${Y(e.score)}`).join(" "), class: `pg-line ${cls}` }));
      for (const e of es) {
        const dot = svg("circle", { cx: X(e.at), cy: Y(e.score), r: 4, class: `pg-dot ${cls}` });
        const hit = svg("circle", { cx: X(e.at), cy: Y(e.score), r: 13, class: "pg-hit", tabindex: 0, "aria-label": `${x.c.title}, ${dateText(e.at)}: ${e.score}%` });
        const on = () => {
          dot.setAttribute("r", 6);
          tip.replaceChildren(el("b", { textContent: `${e.score}%` }), el("span", { textContent: ` · ${short(x.c.title, 30)}` }), el("small", { textContent: `${dateText(e.at, { weekday: "short", day: "numeric", month: "short" })} · ${e.n || "?"} questions` }));
          tip.hidden = false;
          const left = Math.min(Math.max(X(e.at) - 70, 0), W - 150);
          tip.style.left = `${left}px`;
          tip.style.top = `${Math.max(Y(e.score) - 62, 0)}px`;
        };
        const off = () => { dot.setAttribute("r", 4); tip.hidden = true; };
        hit.addEventListener("pointerenter", on);
        hit.addEventListener("pointerleave", off);
        hit.addEventListener("focus", on);
        hit.addEventListener("blur", off);
        g.append(dot, hit);
      }
      const last = es.at(-1);
      ends.push({ y: Y(last.score), x: X(last.at), text: `${last.score}%` });
    });
    // labels at each line's end, nudged apart so they don't overlap
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    for (const e of ends) g.append(svg("text", { x: e.x + 8, y: e.y + 4, class: "pg-end" }, e.text));
    box.replaceChildren(g, tip);
  }
}
