// "CGPA and exam timetable": a helper page for students, all on the device (no AI, works offline).
//  - My CGPA: this semester's GPA, the new CGPA, the class of degree, and what grades are needed
//    to reach the CGPA the student wants.
//  - Exam timetable: a revision timetable across all courses up to the last exam, giving more
//    time to courses with more units, that are less ready, or whose exam is sooner.
import { addDays, dayKey, daysBetween, niceDate } from "./plan.js";
import { guessCountry, levelName, levelsFor, PROGRAMME_GROUPS, PROGRAMMES } from "./region.js";

let worldList = null; // data/universities.json, loaded once
const loadWorld = () => (worldList ||= fetch("data/universities.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("no list")))).catch((e) => { worldList = null; throw e; }));

/* ---------------- the maths (exported for the tests) ---------------- */

export const SCALES = {
  5: {
    name: "5-point scale (A = 5), Nigeria",
    grades: [["A", 5, "70–100"], ["B", 4, "60–69"], ["C", 3, "50–59"], ["D", 2, "45–49"], ["E", 1, "40–44"], ["F", 0, "0–39"]],
    classes: [[4.5, "First Class"], [3.5, "Second Class Upper (2:1)"], [2.4, "Second Class Lower (2:2)"], [1.5, "Third Class"], [1.0, "Pass"]],
  },
  4: {
    name: "4-point scale (A = 4), Nigeria",
    grades: [["A", 4, "70–100"], ["B", 3, "60–69"], ["C", 2, "50–59"], ["D", 1, "40–49"], ["F", 0, "0–39"]],
    classes: [[3.5, "First Class"], [3.0, "Second Class Upper (2:1)"], [2.5, "Second Class Lower (2:2)"], [2.0, "Third Class"], [1.0, "Pass"]],
  },
  half4: {
    name: "4-point scale with half grades (A = 80+), Ghana",
    grades: [["A", 4, "80–100"], ["B+", 3.5, "75–79"], ["B", 3, "70–74"], ["C+", 2.5, "65–69"], ["C", 2, "60–64"], ["D+", 1.5, "55–59"], ["D", 1, "50–54"], ["E", 0.5, "45–49"], ["F", 0, "0–44"]],
    classes: [[3.6, "First Class"], [3.0, "Second Class Upper (2:1)"], [2.5, "Second Class Lower (2:2)"], [2.0, "Third Class"], [1.0, "Pass"]],
  },
  ug5: {
    name: "5-point scale with half grades (A = 80+), Uganda",
    grades: [["A", 5, "80–100"], ["B+", 4.5, "75–79"], ["B", 4, "70–74"], ["C+", 3.5, "65–69"], ["C", 3, "60–64"], ["D+", 2.5, "55–59"], ["D", 2, "50–54"], ["F", 0, "0–49"]],
    classes: [[4.4, "First Class"], [3.6, "Second Class Upper (2:1)"], [2.8, "Second Class Lower (2:2)"], [2.0, "Pass"]],
  },
  tz5: {
    name: "5-point scale (A = 70+), Tanzania",
    grades: [["A", 5, "70–100"], ["B+", 4, "60–69"], ["B", 3, "50–59"], ["C", 2, "40–49"], ["D", 1, "35–39"], ["E", 0, "0–34"]],
    classes: [[4.4, "First Class"], [3.5, "Upper Second Class"], [2.7, "Lower Second Class"], [2.0, "Pass"]],
  },
  us4: {
    name: "4.0 GPA (A, A−, B+…), USA, Canada and many others",
    grades: [["A", 4, "93–100"], ["A-", 3.7, "90–92"], ["B+", 3.3, "87–89"], ["B", 3, "83–86"], ["B-", 2.7, "80–82"], ["C+", 2.3, "77–79"], ["C", 2, "73–76"], ["C-", 1.7, "70–72"], ["D+", 1.3, "67–69"], ["D", 1, "63–66"], ["D-", 0.7, "60–62"], ["F", 0, "0–59"]],
    classes: [[3.9, "Summa cum laude range"], [3.7, "Magna cum laude range"], [3.5, "Cum laude range"], [2.0, "Good standing"]],
    below: "Below 2.0 (academic probation at many schools)",
  },
  in10: {
    name: "10-point CGPA (O = 10), India",
    grades: [["O", 10, "90–100"], ["A+", 9, "80–89"], ["A", 8, "70–79"], ["B+", 7, "60–69"], ["B", 6, "50–59"], ["C", 5, "45–49"], ["P", 4, "40–44"], ["F", 0, "0–39"]],
    classes: [[7.5, "First Class with Distinction"], [6.0, "First Class"], [5.0, "Second Class"], [4.0, "Pass"]],
  },
  au7: {
    name: "7-point GPA (HD = 7), Australia",
    grades: [["HD", 7, "85–100"], ["D", 6, "75–84"], ["C", 5, "65–74"], ["P", 4, "50–64"], ["F", 0, "0–49"]],
    classes: [[6.0, "Distinction average"], [5.0, "Credit average"], [4.0, "Pass average"]],
  },
  pct: {
    name: "Percentage marks (UK, Ireland, Kenya, Zimbabwe…)", pct: true,
    classes: [[70, "First Class"], [60, "Upper Second (2:1)"], [50, "Lower Second (2:2)"], [40, "Third Class / Pass"]],
  },
  "pct-za": {
    name: "Percentage marks, South Africa", pct: true,
    classes: [[75, "First Class (distinction)"], [70, "Upper Second"], [60, "Lower Second"], [50, "Third / Pass"]],
  },
};
const MAX = (scale) => (SCALES[scale].pct ? 100 : SCALES[scale].grades[0][1]);
/** The points for a grade (or, on a percentage scale, the mark itself); null when there's none. */
export const point = (scale, grade) => {
  if (!SCALES[scale].pct) return SCALES[scale].grades.find((g) => g[0] === grade)?.[1] ?? null;
  if (grade === "" || grade == null) return null;
  const n = Number(grade);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
const round2 = (n) => Math.round(n * 100) / 100;
/** Words and number format for a scale: a GPA (3.85) or, on a percentage scale, an average mark (65.4%). */
export function words(scale) {
  const pct = Boolean(SCALES[scale].pct);
  return {
    pct,
    gpa: pct ? "average mark" : "GPA", cgpa: pct ? "overall average" : "CGPA",
    Gpa: pct ? "Average mark" : "GPA", Cgpa: pct ? "Overall average" : "CGPA",
    fmt: (n) => (pct ? `${round2(n).toFixed(1)}%` : n.toFixed(2)),
    top: pct ? "full marks" : `straight ${SCALES[scale].grades[0][0]}'s`,
  };
}

/** This semester: total units, quality points and GPA, from the courses that have a grade. */
export function semester(courses, scale) {
  let units = 0;
  let points = 0;
  for (const c of courses) {
    const p = point(scale, c.grade);
    const u = Number(c.units) || 0;
    if (p == null || u <= 0) continue;
    units += u;
    points += p * u;
  }
  return { units, points, gpa: units ? round2(points / units) : null };
}

/** The CGPA after this semester, counting the CGPA and units from earlier semesters. */
export function cgpaAfter({ prevCgpa = 0, prevUnits = 0 }, sem) {
  const units = (Number(prevUnits) || 0) + sem.units;
  if (!units) return null;
  return round2(((Number(prevCgpa) || 0) * (Number(prevUnits) || 0) + sem.points) / units);
}

export function degreeClass(cgpa, scale) {
  if (cgpa == null) return "";
  return SCALES[scale].classes.find(([min]) => cgpa >= min - 1e-9)?.[1] || SCALES[scale].below || "Below a pass";
}

/**
 * What GPA this semester (with `units` units) takes the CGPA to `target`.
 * Returns { need, possible, extraSemesters, mix } where mix suggests grades, e.g. "A in 12 units and B in 8".
 */
export function needed({ prevCgpa = 0, prevUnits = 0, units, target, scale }) {
  prevCgpa = Number(prevCgpa) || 0;
  prevUnits = Number(prevUnits) || 0;
  if (!units || !target) return null;
  const max = MAX(scale);
  const need = (target * (prevUnits + units) - prevCgpa * prevUnits) / units;
  if (need <= 0) return { need: 0, possible: true, mix: null };
  if (SCALES[scale].pct && need <= max + 1e-9) return { need: round2(need), possible: true, mix: `an average mark of ${Math.ceil(need - 1e-9)}% across your ${units} units` };
  if (need > max + 1e-9) {
    // Not this semester: how many more semesters of straight A's (same units each) would it take?
    let n = 1;
    while (n < 20 && (prevCgpa * prevUnits + max * units * (n + 1)) / (prevUnits + units * (n + 1)) < target - 1e-9) n++;
    const reachable = target <= max - 1e-9 || prevUnits === 0;
    return { need: round2(need), possible: false, extraSemesters: reachable && n < 20 ? n : null, mix: null };
  }
  const grades = SCALES[scale].grades; // best grade first
  const hi = [...grades].reverse().find((g) => g[1] >= need - 1e-9); // the lowest grade that is enough on its own
  const lo = grades[grades.indexOf(hi) + 1]; // the grade just below it
  let mix = `${hi[0]} in every course`;
  if (lo && need < hi[1]) {
    // units at the higher grade so that the average reaches `need`
    const hiUnits = Math.min(units, Math.ceil(((need - lo[1]) * units) / (hi[1] - lo[1]) - 1e-9));
    mix = hiUnits >= units ? `${hi[0]} in every course` : `${hi[0]} in at least ${hiUnits} of your ${units} units, and ${lo[0]} in the rest`;
  }
  return { need: round2(need), possible: true, mix };
}

/* ---------------- predicted grades, from practice in the study sets ---------------- */

/** The grade a percentage gets on this scale (70+ is A, and so on). */
export function gradeFromScore(scale, pct) {
  if (SCALES[scale].pct) return String(Math.round(pct));
  for (const g of SCALES[scale].grades) if (pct >= parseInt(g[2], 10)) return g[0];
  return SCALES[scale].grades.at(-1)[0];
}

/**
 * Where a student is heading in a course, from their practice exams (the latest 3, newer ones
 * counting more) or, with none yet, their best quiz score. { pct, basis } or null.
 */
export function predictScore({ exams = [], best = null } = {}) {
  const scores = exams.filter((e) => Number.isFinite(e?.score)).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-3).map((e) => e.score);
  if (scores.length) {
    const w = scores.map((_, i) => i + 1);
    const pct = Math.round(scores.reduce((a, s, i) => a + s * w[i], 0) / w.reduce((a, b) => a + b, 0));
    return { pct, basis: scores.length === 1 ? "your practice exam" : `your last ${scores.length} practice exams` };
  }
  return Number.isFinite(best) ? { pct: Math.round(best), basis: "your best quiz score" } : null;
}

const codeOf = (s) => {
  const m = String(s || "").toUpperCase().match(/^\s*([A-Z]{2,5})\s*-?\s*(\d{3}[A-Z]?)\b/);
  return m ? `${m[1]} ${m[2]}` : "";
};

/**
 * Predicted grades for the courses: each course uses the study set linked to it on the timetable
 * tab, or else a study set whose title starts with the course code ("CSC 201 lecture notes").
 * Returns Map(course id -> { pct, grade, basis, set }).
 */
export function predictions(courses, sets, scale) {
  const out = new Map();
  for (const c of courses) {
    const code = codeOf(c.name);
    const set = sets.find((s) => c.setId && s.id === c.setId) || (code && sets.find((s) => codeOf(s.title) === code));
    const p = set && predictScore(set);
    if (p) out.set(c.id, { ...p, grade: gradeFromScore(scale, p.pct), set: set.title });
  }
  return out;
}

/** This semester's GPA counting real grades where there are some, and predicted grades elsewhere. */
export function predictedSemester(courses, preds, scale) {
  let used = 0;
  const mixed = courses.map((c) => {
    if (point(scale, c.grade) != null || !preds.has(c.id)) return c;
    used++;
    return { ...c, grade: preds.get(c.id).grade };
  });
  return { ...semester(mixed, scale), used };
}

const READY = { none: 3, some: 2, most: 1 }; // how much revision a course still needs
const PER_DAY = { none: 3, some: 2, most: 1 }; // the most sessions of one course in a day (one more the day before its exam)

/**
 * A revision timetable from `start` to the last exam.
 * courses: [{ id, name, units, exam: "YYYY-MM-DD", ready: "none"|"some"|"most" }]
 * Returns [{ day, exams: [names], sessions: [{ id, name, final }], free }], one entry per day
 * (free: sessions left over, for rest or catching up).
 */
export function timetable(courses, { start = dayKey(), perDay = 3 } = {}) {
  const list = courses.filter((c) => c.name && c.exam && c.exam >= start);
  if (!list.length) return [];
  const last = list.reduce((a, c) => (c.exam > a ? c.exam : a), start);
  const weight = (c) => (READY[c.ready] || 2) * Math.max(1, Math.min(6, Number(c.units) || 2));
  const done = new Map(list.map((c) => [c.id, 0]));
  const days = [];
  for (let day = start; day <= last; day = addDays(day, 1)) {
    const exams = list.filter((c) => c.exam === day);
    const left = list.filter((c) => c.exam > day); // still to be written after today
    const slots = Math.max(0, perDay - (exams.length ? 1 : 0)); // an exam day has less time
    const sessions = [];
    // The day before an exam: start with a final review of that course.
    for (const c of left.filter((x) => daysBetween(day, x.exam) === 1)) {
      if (sessions.length < slots) { sessions.push({ id: c.id, name: c.name, final: true }); done.set(c.id, done.get(c.id) + 1); }
    }
    while (sessions.length < slots && left.length) {
      let best = null;
      let bestScore = -Infinity;
      for (const c of left) {
        const daysLeft = daysBetween(day, c.exam);
        const today = sessions.filter((s) => s.id === c.id).length;
        if (today >= (PER_DAY[c.ready] || 2) + (daysLeft === 1 ? 1 : 0)) continue; // enough of this course today
        // more weight, sooner exam and fewer sessions so far score higher; repeats on one day score lower
        const score = (weight(c) / Math.sqrt(daysLeft)) / (1 + done.get(c.id) * 0.35) / (1 + today * 2.5);
        if (score > bestScore) { bestScore = score; best = c; }
      }
      if (!best) break; // the rest of the day is free
      sessions.push({ id: best.id, name: best.name, final: false });
      done.set(best.id, done.get(best.id) + 1);
    }
    days.push({ day, exams: exams.map((c) => c.name), sessions, free: slots - sessions.length });
  }
  return days;
}

/* ---------------- the page ---------------- */

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const KEY = "sb-cgpa";
const uid = () => Math.random().toString(36).slice(2, 9);
const blankCourse = () => ({ id: uid(), name: "", title: "", units: 3, grade: "", exam: "", ready: "some", setId: "" });
const LEVELS = ["100", "200", "300", "400", "500"];

/**
 * Which semester a course code points to: most Nigerian universities number first-semester courses
 * with an odd last digit (MTH 101) and second-semester ones with an even digit (MTH 102).
 * CCMAS doesn't fix the semester, so this is a guess the page tells students about.
 */
export function semesterFromCode(code) {
  const digits = String(code).split("/")[0].match(/\d{3}/);
  if (!digits) return "";
  return Number(digits[0][2]) % 2 ? "1" : "2";
}

/**
 * The courses for one programme, level and semester, from the catalogue (data/ccmas.json):
 * the general courses everyone takes (GST, ENT) and the programme's own core courses.
 * Courses with a known semester are used as they are; the others are placed by their code number.
 * Returns { courses: [{ code, title, units }], guessed } (guessed: some semesters came from the code).
 */
export function catalogueCourses(cat, prog, level, sem) {
  const rows = (block) => {
    if (!block) return { list: [], guessed: false };
    const known = (block[sem] || []);
    const placed = (block.unknown_semester || []).filter(([code]) => semesterFromCode(code) === sem);
    return { list: [...known, ...placed], guessed: placed.length > 0 };
  };
  const g = rows(cat?.general?.[level]);
  const own = rows(cat?.programmes?.[prog]?.levels?.[level]);
  const seen = new Set();
  const courses = [...g.list, ...own.list].map(([code, title, units]) => ({ code, title, units })).filter((c) => !seen.has(c.code) && seen.add(c.code));
  return { courses, guessed: g.guessed || own.guessed };
}

/**
 * The course-of-study choices for Nigeria: those with their core courses in the catalogue first (value: the key),
 * then every other degree course by discipline (value: "name:<course>"), then "Another course (type it)".
 */
export function programmeOptions(cat, chosen = "", chosenName = "", country = "ng") {
  const opt = (value, text) => { const o = document.createElement("option"); o.value = value; o.textContent = text; o.selected = value === chosen || (value === `name:${chosenName}` && !!chosenName); return o; };
  const group = (label, kids) => { const g = document.createElement("optgroup"); g.label = label; g.append(...kids); return g; };
  const ng = country === "ng";
  // outside Nigeria there are no course lists: every course of study is picked by name
  const listed = ng ? Object.entries(cat?.programmes || {}).sort((a, b) => a[1].name.localeCompare(b[1].name)) : [];
  const more = Object.entries(ng ? cat?.more_programmes?.groups || {} : PROGRAMME_GROUPS);
  const known = (name) => listed.some(([, p]) => p.name === name) || more.some(([, ns]) => ns.includes(name));
  return [opt("", "Choose your course of study"),
    ...(listed.length ? [group("Required courses filled in", listed.map(([k, p]) => opt(k, p.name)))] : []),
    ...more.map(([g, names]) => group(g, names.map((n) => opt(`name:${n}`, n)))),
    opt("other", "Another course (type it)")].map((x) => {
    if (x.value === "other" && chosenName && !known(chosenName) && !cat?.programmes?.[chosen]) x.selected = true;
    return x;
  });
}

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.courses)) return { scale: 5, prevCgpa: "", prevUnits: "", target: "", perDay: 3, tab: "cgpa", ...d };
  } catch { /* fresh start */ }
  return { scale: 5, prevCgpa: "", prevUnits: "", target: "", perDay: 3, tab: "cgpa", courses: [blankCourse(), blankCourse(), blankCourse()] };
}

/**
 * o: { onBack(), listSets(): Promise<[{id, title}]>, openSet(id, btn), savePdf({title, kind, body}) }
 */
export class CgpaPage {
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.d = load();
    this.sets = [];
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch { /* storage full */ }
  }

  /** Picks up data that arrived from the student's account. Returns true if the page can be redrawn now. */
  reload() {
    if (this.root.contains(document.activeElement) && document.activeElement.matches("input, select, textarea")) return false; // they're typing
    this.d = load();
    return true;
  }

  async show() {
    this.render();
    this.sets = await this.o.listSets().catch(() => []);
    if (this.d.tab === "time") this.render();
  }

  render() {
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Back" });
    back.addEventListener("click", () => this.o.onBack());
    const tab = (id, label) => {
      const b = el("button", { type: "button", role: "tab", className: "cg-tab", textContent: label, id: `cg-t-${id}` });
      b.setAttribute("aria-selected", this.d.tab === id);
      b.addEventListener("click", () => { this.d.tab = id; this.save(); this.render(); });
      return b;
    };
    const tabs = el("div", { className: "cg-tabs", role: "tablist", ariaLabel: "CGPA or exam timetable" }, tab("cgpa", "📊 My CGPA"), tab("time", "📅 Exam timetable"));
    tabs.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      this.d.tab = this.d.tab === "cgpa" ? "time" : "cgpa";
      this.save();
      this.render();
      document.getElementById(`cg-t-${this.d.tab}`)?.focus();
    });
    const panel = el("div", { className: "cg-panel", role: "tabpanel" });
    panel.setAttribute("aria-labelledby", `cg-t-${this.d.tab}`);
    this.root.replaceChildren(
      el("div", { className: "cg-head" }, back),
      el("div", { className: "cg-hero" },
        el("h1", { textContent: "CGPA and exam timetable" }),
        el("p", { textContent: "Work out your GPA and CGPA, see what grades you need for the CGPA you want, and plan your revision for every course up to the last exam. It works offline too." }),
        el("p", { className: "pp-sync", textContent: this.o.syncNote?.() || "" })),
      tabs, panel);
    if (this.d.tab === "cgpa") this.renderCgpa(panel); else this.renderTimetable(panel);
  }

  /* ---------- My CGPA ---------- */
  renderCgpa(panel) {
    const d = this.d;
    if (!SCALES[d.scale]) d.scale = 5;
    const w = words(d.scale);
    const scaleSel = el("select", { className: "cg-input" }, ...Object.entries(SCALES).map(([k, s]) => el("option", { value: k, textContent: s.name, selected: String(d.scale) === k })));
    scaleSel.addEventListener("change", () => {
      const v = scaleSel.value;
      const wasPct = Boolean(SCALES[d.scale]?.pct);
      d.scale = /^\d+$/.test(v) ? Number(v) : v;
      if (wasPct !== Boolean(SCALES[d.scale].pct)) { d.prevCgpa = ""; d.target = ""; } // a GPA isn't a percentage
      for (const c of d.courses) if (c.grade && point(d.scale, c.grade) == null) c.grade = "";
      this.save();
      this.render();
    });
    const num = (key, props) => {
      const i = el("input", { className: "cg-input", type: "number", inputMode: "decimal", value: d[key], ...props });
      i.addEventListener("input", () => { d[key] = i.value; this.save(); this.updateResults(); });
      return i;
    };
    const field = (label, input, hint) => el("label", { className: "cg-field" }, el("span", { textContent: label }), input, hint ? el("small", { textContent: hint }) : "");

    const rows = el("div", { className: "cg-rows" }, ...d.courses.map((c) => this.courseRow(c)));
    const add = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "＋ Add a course" });
    add.addEventListener("click", () => {
      const c = blankCourse();
      d.courses.push(c);
      this.save();
      rows.append(this.courseRow(c));
      rows.lastChild.querySelector("input").focus();
    });
    this.results = el("div", { className: "cg-results", ariaLive: "polite" });
    this.predOut = el("div", { className: "cg-pred", ariaLive: "polite" });
    this.preds = new Map();
    this.o.progressSets?.().then((sets) => {
      this.preds = predictions(d.courses, sets, d.scale);
      this.sets = sets;
      for (const row of rows.querySelectorAll(".cg-row")) row.dispatchEvent(new Event("cg-pred"));
      this.updateResults();
    }).catch(() => {});

    this.summary = el("div", { className: "card cg-summary", ariaLive: "polite" });
    panel.append(
      this.summary,
      el("div", { className: "card cg-card" },
        el("h2", { textContent: "1. Your results so far" }),
        el("div", { className: "cg-grid3" },
          field("Grading scale", scaleSel, w.pct ? "Type your mark out of 100 for each course" : SCALES[d.scale].grades.map((g) => `${g[0]} ${g[2]}`).join(" · ")),
          field(`${w.Cgpa} so far`, num("prevCgpa", { min: 0, max: MAX(d.scale), step: w.pct ? "0.1" : "0.01", placeholder: w.pct ? "e.g. 64.5" : `e.g. ${(MAX(d.scale) * 0.77).toFixed(2)}` }), "Leave empty if this is your first semester"),
          field("Units (credits) done so far", num("prevUnits", { min: 0, max: 600, step: "1", placeholder: "e.g. 48" }), "All your units before this semester"))),
      el("div", { className: "card cg-card" },
        el("h2", { textContent: "2. This semester's courses" }),
        this.finder(),
        el("p", { className: "cg-sub", textContent: w.pct ? "Type the mark you got, or the mark you expect. Courses without a mark aren't counted yet." : "Pick the grade you got, or the grade you expect. Courses without a grade aren't counted yet." }),
        el("div", { className: "cg-row cg-row-head", ariaHidden: "true" }, el("span", { textContent: "Course" }), el("span", { textContent: "Units" }), el("span", { textContent: w.pct ? "Mark (%)" : "Grade" }), el("span")),
        rows, add),
      el("div", { className: "card cg-card" },
        el("h2", { textContent: "3. Your results" }),
        this.results,
        this.predOut,
        el("div", { className: "cg-target" },
          field(`The ${w.cgpa} I want after this semester`, num("target", { min: 0, max: MAX(d.scale), step: w.pct ? "0.1" : "0.01", placeholder: w.pct ? "e.g. 70" : `e.g. ${(MAX(d.scale) * 0.9).toFixed(2)}` })),
          this.targetOut = el("div", { className: "cg-need", ariaLive: "polite" }))),
      el("p", { className: "sv-note", textContent: "Grading scales and degree classes differ between schools. Check your student handbook if yours is different." }));
    this.updateResults();
  }

  /* ---------- fill in the courses: pick university, programme, level and semester, or scan the form ---------- */
  finder() {
    const d = this.d;
    d.find ||= { uni: "", prog: "", level: "", sem: "" };
    const f = d.find;
    // students who used the page before this choice existed were all at Nigerian universities
    f.country ||= f.uni || f.prog ? "ng" : guessCountry() || "ng";
    const box = el("div", { className: "cg-find" });
    const status = el("div", { className: "cg-find-out", ariaLive: "polite" });
    let world = null;
    const draw = (cat) => {
      // until the list loads, show the chosen country by itself (don't switch it back to Nigeria)
      const countries = world?.countries || { ng: { name: "Nigeria", scale: "5" }, ...(f.country !== "ng" ? { [f.country]: { name: "…", universities: [] } } : {}) };
      if (world && !countries[f.country]) f.country = "ng";
      const ng = f.country === "ng";
      const field = (label, input) => el("label", { className: "cg-field" }, el("span", { textContent: label }), input);
      const country = el("select", { className: "cg-input", ariaLabel: "Country" },
        ...Object.entries(countries).map(([k, c]) => el("option", { value: k, textContent: c.name, selected: k === f.country })));
      country.addEventListener("change", () => {
        f.country = country.value;
        f.uni = ""; f.prog = ""; f.progName = ""; f.level = "";
        const sc = countries[f.country]?.scale;
        const scale = /^\d+$/.test(sc) ? Number(sc) : sc;
        if (SCALES[scale] && scale !== d.scale) {
          if (Boolean(SCALES[scale].pct) !== Boolean(SCALES[d.scale]?.pct)) { d.prevCgpa = ""; d.target = ""; }
          d.scale = scale;
          for (const c of d.courses) if (c.grade && point(d.scale, c.grade) == null) c.grade = "";
        }
        this.save();
        this.render();
      });
      const names = ng ? cat?.universities || [] : countries[f.country]?.universities || [];
      const progs = Object.entries(cat?.programmes || {}).sort((a, b) => a[1].name.localeCompare(b[1].name));
      const uniList = el("datalist", { id: "cg-unis" }, ...names.map(([name, short]) => el("option", { value: short ? `${name} (${short})` : name })));
      const example = names.find((u) => u[1])?.[1] || names[0]?.[0] || "your university";
      const uni = el("input", { className: "cg-input", value: f.uni, placeholder: `Type to search, e.g. ${example}`, ariaLabel: "University", autocomplete: "off" });
      uni.setAttribute("list", "cg-unis");
      uni.addEventListener("change", () => { f.uni = uni.value.trim(); this.save(); });
      const prog = el("select", { className: "cg-input", ariaLabel: "Programme" }, ...programmeOptions(cat, f.prog, f.progName, f.country));
      // a course of study with no list: typed (with common ones to pick from)
      const progList = el("datalist", { id: "cg-progs" }, ...PROGRAMMES.map((p) => el("option", { value: p })));
      const progName = el("input", { className: "cg-input", value: f.progName || "", placeholder: "e.g. Computer Science", ariaLabel: "Course of study", autocomplete: "off", maxLength: 60 });
      progName.setAttribute("list", "cg-progs");
      progName.addEventListener("change", () => { f.progName = progName.value.trim().replace(/\s+/g, " "); this.save(); });
      const levelsOf = () => LEVELS.filter((l) => cat?.programmes?.[prog.value]?.levels?.[l] || cat?.general?.[l]);
      const level = el("select", { className: "cg-input", ariaLabel: "Level" });
      const fillLevels = () => {
        const ls = !ng ? levelsFor(f.country).map(([v]) => v) : cat?.programmes?.[prog.value] ? levelsOf() : levelsFor("ng").map(([v]) => v);
        level.replaceChildren(el("option", { value: "", textContent: "Level" }), ...ls.map((l) => el("option", { value: l, textContent: levelName(l, f.country), selected: f.level === l })));
      };
      fillLevels();
      const sem = el("select", { className: "cg-input", ariaLabel: "Semester" }, el("option", { value: "", textContent: "Semester" }),
        el("option", { value: "1", textContent: "First semester", selected: f.sem === "1" }), el("option", { value: "2", textContent: "Second semester", selected: f.sem === "2" }));
      const go = el("button", { type: "button", className: "btn", textContent: "Fill in my courses" });
      const noList = el("p", { className: "sv-note", hidden: true, textContent: "We don't have the core courses for this course of study yet, so scan your course registration form or type your courses below." });
      const sync = () => {
        f.prog = prog.value; f.level = level.value; f.sem = sem.value;
        if (prog.value.startsWith("name:")) f.progName = prog.value.slice(5);
        this.save();
        go.disabled = !cat?.programmes?.[prog.value] || !level.value || !sem.value;
        noList.hidden = !prog.value.startsWith("name:") && prog.value !== "other";
      };
      const progOther = field("Your course of study", progName);
      progOther.hidden = prog.value !== "other";
      prog.addEventListener("change", () => { fillLevels(); sync(); progOther.hidden = prog.value !== "other"; if (!progOther.hidden) progName.focus(); });
      level.addEventListener("change", sync);
      sem.addEventListener("change", sync);
      sync();
      go.addEventListener("click", () => {
        const { courses, guessed } = catalogueCourses(cat, f.prog, f.level, f.sem);
        if (!courses.length) {
          status.replaceChildren(el("p", { className: "cg-warn-box", textContent: "We don't have the core courses for this level and semester yet. Scan your course registration form or type your courses below." }));
          return;
        }
        if (!this.fill(courses)) return;
        const name = cat.programmes[f.prog].name;
        status.replaceChildren(
          el("p", { className: "cg-ok-box", textContent: `✅ Added ${courses.length} courses (${courses.reduce((a, c) => a + c.units, 0)} units) for ${name}, ${f.level} level, ${f.sem === "1" ? "first" : "second"} semester. Now pick a grade for each.` }),
          guessed ? el("p", { className: "sv-note", textContent: "ℹ️ The national curriculum lists courses by level, not semester, so we placed them by course number (odd numbers like 101 are usually first semester, even numbers like 102 second semester). If a course is in the other semester at your school, remove it or add it there." }) : "");
      });
      const scan = el("button", { type: "button", className: "btn btn-ghost", textContent: "📷 Scan my course registration form" });
      const file = el("input", { type: "file", accept: "image/*,application/pdf", multiple: true, hidden: true });
      scan.addEventListener("click", () => file.click());
      file.addEventListener("change", async () => {
        const files = [...file.files];
        file.value = "";
        if (!files.length) return;
        scan.disabled = true;
        scan.textContent = "Reading your form…";
        status.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Reading your course form. This takes about 20 seconds."));
        try {
          const r = await this.o.scanForm(files);
          if (!r.courses.length) throw new Error("No courses were found in that picture. Try a clearer, brighter photo of the whole form.");
          if (!this.fill(r.courses)) { status.replaceChildren(); return; }
          if (r.level) f.level = r.level;
          if (r.semester) f.sem = r.semester;
          this.save();
          status.replaceChildren(el("p", { className: "cg-ok-box", textContent: `✅ Read ${r.courses.length} courses (${r.courses.reduce((a, c) => a + c.units, 0)} units) from your form. Check them, then pick a grade for each.${r.demo ? " (Demo mode: sample courses.)" : ""}` }));
        } catch (e) {
          status.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` }));
        } finally {
          scan.disabled = false;
          scan.textContent = "📷 Scan my course registration form";
        }
      });
      if (!ng) {
        box.replaceChildren(
          el("div", { className: "cg-find-title", textContent: "🎓 Fill in your courses" }),
          uniList, progList,
          el("div", { className: "cg-find-grid" }, field("Country", country), field("University", uni), field("Course of study", prog), progOther, field("Level", level)),
          el("div", { className: "cg-find-btns" }, scan, file),
          status,
          el("p", { className: "sv-note", textContent: "We don't have course lists for universities in this country yet, so nothing is guessed: scan your course registration form, timetable or transcript and the courses and their credits are filled in for you, or type them below. Scanning uses 1 of today's AI questions. Not on the list? Type your university's name. Grading differs between universities, so check the scale in step 1 against your student handbook." }));
        return;
      }
      box.replaceChildren(
        el("div", { className: "cg-find-title", textContent: "🎓 Fill in your courses automatically" }),
        uniList, progList,
        el("div", { className: "cg-find-grid" }, field("Country", country), field("University", uni), field("Course of study", prog), progOther, field("Level", level), field("Semester", sem)),
        el("div", { className: "cg-find-btns" }, go, el("span", { className: "cg-or", textContent: "or" }), scan, file),
        noList,
        status,
        el("p", { className: "sv-note", textContent: "Courses come from the NUC core curriculum (CCMAS) that every Nigerian university follows, and the general courses (GST, ENT). Your department may add electives or use different codes or units, so check them against your course form. You can edit, add or remove any course. Scanning your form uses 1 of today's AI questions." }));
    };
    let cat = null;
    draw(null);
    loadWorld().then((w) => { world = w; draw(cat); }).catch(() => {});
    this.o.loadCatalogue().then((c) => { cat = c; draw(c); }).catch(() => {
      box.prepend(el("p", { className: "xm-err", textContent: "⚠️ Couldn't load the course lists. Check your internet connection, or type your courses below." }));
    });
    return box;
  }

  /** Puts these courses in the list (asks first if there are courses already). Returns false if the student says no. */
  fill(courses) {
    const d = this.d;
    const filled = d.courses.filter((c) => c.name.trim());
    if (filled.length && !confirm(`Replace your ${filled.length} course${filled.length > 1 ? "s" : ""} in the list with these ${courses.length}?`)) return false;
    // keep exam dates and links for courses that stay
    const old = new Map(filled.map((c) => [c.name.trim().toUpperCase(), c]));
    d.courses = courses.map((c) => {
      const was = old.get(c.code.toUpperCase());
      return { ...blankCourse(), ...(was ? { id: was.id, grade: was.grade, exam: was.exam, ready: was.ready, setId: was.setId } : {}), name: c.code, title: c.title || "", units: c.units };
    });
    this.save();
    const rows = this.root.querySelector(".cg-rows");
    rows.replaceChildren(...d.courses.map((c) => this.courseRow(c)));
    this.updateResults();
    return true;
  }

  courseRow(c) {
    const d = this.d;
    const name = el("input", { className: "cg-input", value: c.name, placeholder: "e.g. BIO 101", ariaLabel: "Course" });
    const units = el("input", { className: "cg-input", type: "number", inputMode: "numeric", min: 0, max: 60, value: c.units, ariaLabel: "Units" });
    const nameCell = c.title ? el("div", { className: "cg-name" }, name, el("small", { textContent: c.title })) : name;
    const grade = SCALES[d.scale].pct
      ? el("input", { className: "cg-input", type: "number", inputMode: "decimal", min: 0, max: 100, step: "0.1", value: c.grade, placeholder: "Mark", ariaLabel: "Mark out of 100" })
      : el("select", { className: "cg-input", ariaLabel: "Grade" }, el("option", { value: "", textContent: "No grade yet" }),
        ...SCALES[d.scale].grades.map((g) => el("option", { value: g[0], textContent: `${g[0]} (${g[1]})`, selected: c.grade === g[0] })));
    const del = el("button", { type: "button", className: "cg-del", textContent: "✕", ariaLabel: "Remove this course", title: "Remove this course" });
    const row = el("div", { className: "cg-row" }, nameCell, units, grade, del);
    // "On track for B": the predicted grade from practice, shown until a real grade is picked
    const chip = el("button", { type: "button", className: "cg-pred-chip", hidden: true });
    row.append(chip);
    const showPred = () => {
      const p = this.preds?.get(c.id);
      chip.hidden = !p || Boolean(c.grade);
      if (!p) return;
      chip.textContent = SCALES[d.scale].pct ? `🔮 On track for about ${p.pct}%` : `🔮 On track for ${p.grade} (${p.pct}%)`;
      chip.title = `From ${p.basis} in “${p.set}”. Tap to use it as your expected grade.`;
    };
    chip.addEventListener("click", () => {
      const p = this.preds.get(c.id);
      c.grade = p.grade;
      grade.value = p.grade;
      this.save();
      showPred();
      this.updateResults();
    });
    row.addEventListener("cg-pred", showPred);
    grade.addEventListener("change", showPred);
    showPred();
    name.addEventListener("input", () => { c.name = name.value; this.save(); });
    name.addEventListener("change", () => this.updateResults()); // a new course code may match a study set
    units.addEventListener("input", () => { c.units = units.value; this.save(); this.updateResults(); });
    grade.addEventListener(SCALES[d.scale].pct ? "input" : "change", () => { c.grade = grade.value; this.save(); this.updateResults(); });
    del.addEventListener("click", () => {
      d.courses = d.courses.filter((x) => x !== c);
      this.save();
      row.remove();
      this.updateResults();
    });
    return row;
  }

  updateResults() {
    const d = this.d;
    const sem = semester(d.courses, d.scale);
    const cg = cgpaAfter(d, sem);
    const w = words(d.scale);
    const tile = (big, label, small) => el("div", { className: "cg-tile" }, el("b", { textContent: big }), el("span", { textContent: label }), small ? el("small", { textContent: small }) : "");
    this.results.replaceChildren(
      tile(sem.gpa == null ? "–" : w.fmt(sem.gpa), `${w.Gpa} this semester`, sem.units ? `${sem.units} units counted` : `Add ${w.pct ? "marks" : "grades"} to see it`),
      tile(cg == null ? "–" : w.fmt(cg), Number(d.prevUnits) ? `New ${w.cgpa}` : w.Cgpa, cg == null ? "" : degreeClass(cg, d.scale)),
      tile(String((Number(d.prevUnits) || 0) + sem.units), "Total units", ""));
    this.drawPredictions(sem);
    this.drawSummary(sem, cg);
    if (!this.targetOut) return;
    const target = Number(d.target);
    const units = d.courses.reduce((a, c) => a + (Number(c.units) || 0), 0);
    if (!target) { this.targetOut.replaceChildren(); return; }
    if (target > MAX(d.scale)) { this.targetOut.replaceChildren(el("p", { textContent: `The highest ${w.cgpa} on this scale is ${w.fmt(MAX(d.scale))}.` })); return; }
    if (!units) { this.targetOut.replaceChildren(el("p", { textContent: "Add this semester's courses and units above first." })); return; }
    const n = needed({ prevCgpa: d.prevCgpa, prevUnits: d.prevUnits, units, target, scale: d.scale });
    if (n.possible && n.need === 0) {
      this.targetOut.replaceChildren(el("p", { className: "cg-good", textContent: `🎉 You're already there: you'd stay at or above ${w.fmt(target)} with any ${w.pct ? "marks" : "grades"} this semester. Aim high anyway!` }));
    } else if (n.possible) {
      this.targetOut.replaceChildren(
        el("p", {}, `You need ${w.pct ? "an average mark" : "a GPA"} of `, el("b", { textContent: w.fmt(n.need) }), ` this semester (across ${units} units).`),
        w.pct ? "" : el("p", { className: "cg-mix", textContent: `For example: ${n.mix}.` }),
        el("p", { className: "sv-note", textContent: `That's ${degreeClass(target, d.scale)} territory. Use the exam timetable tab to plan your revision.` }));
    } else {
      this.targetOut.replaceChildren(
        el("p", { className: "cg-warn", textContent: `Even ${w.top} this semester won't reach ${w.fmt(target)} (you'd need ${w.fmt(n.need)}).` }),
        el("p", { textContent: n.extraSemesters ? `With ${w.top}, you could reach it in about ${n.extraSemesters + 1} semesters of ${units} units. Keep going, every good result moves it up.` : `Try a slightly lower target for now. Every good result moves your ${w.cgpa} up.` }));
    }
  }

  /** The three numbers a student comes for, at the top: CGPA now, after this semester, and the target. */
  drawSummary(sem, cg) {
    if (!this.summary) return;
    const d = this.d;
    const now = Number(d.prevCgpa) && Number(d.prevUnits) ? Number(d.prevCgpa) : null;
    const target = Number(d.target) || null;
    const units = d.courses.reduce((a, c) => a + (Number(c.units) || 0), 0);
    const n = target && units && target <= MAX(d.scale) ? needed({ prevCgpa: d.prevCgpa, prevUnits: d.prevUnits, units, target, scale: d.scale }) : null;
    const w = words(d.scale);
    const item = (label, big, small) => el("div", { className: "cgs-item" }, el("span", { textContent: label }), el("b", { textContent: big }), small ? el("small", { textContent: small }) : "");
    const next = !target ? "Set a target in step 3"
      : !n ? "Add this semester's units"
        : n.need === 0 ? "You're already there"
          : n.possible ? `Needs ${w.pct ? `a ${w.fmt(n.need)} average` : `a ${n.need.toFixed(2)} GPA`} this semester` : "Not reachable this semester";
    this.summary.replaceChildren(
      item(`${w.Cgpa} now`, now == null ? "–" : w.fmt(now), now == null ? "Add it in step 1" : `${Number(d.prevUnits)} units`),
      el("span", { className: "cgs-arrow", ariaHidden: "true", textContent: "→" }),
      item("After this semester", cg == null ? "–" : w.fmt(cg), cg == null ? `Add ${w.pct ? "marks" : "grades"} in step 2` : degreeClass(cg, d.scale)),
      el("span", { className: "cgs-arrow", ariaHidden: "true", textContent: "→" }),
      item("Your target", target ? w.fmt(target) : "–", next));
  }

  /** "If you keep studying like this": GPA and CGPA with predicted grades, and the courses that need work. */
  drawPredictions(sem) {
    const d = this.d;
    if (!this.predOut) return;
    const named = d.courses.filter((c) => c.name.trim());
    if (this.sets) {
      this.preds = predictions(d.courses, this.sets, d.scale);
      for (const row of this.root.querySelectorAll(".cg-row")) row.dispatchEvent(new Event("cg-pred"));
    }
    const preds = this.preds || new Map();
    const open = named.filter((c) => !c.grade && preds.has(c.id));
    if (!named.length) { this.predOut.replaceChildren(); return; }
    if (!preds.size) {
      this.predOut.replaceChildren(el("p", { className: "sv-note", textContent: "🔮 See your predicted grades: start a study set's title with the course code (e.g. “CSC 201 notes”), or link a study set to the course on the Exam timetable tab, then take its practice exam." }));
      return;
    }
    const ps = predictedSemester(d.courses, preds, d.scale);
    const w = words(d.scale);
    const cg = cgpaAfter(d, ps);
    const weak = named.filter((c) => preds.has(c.id) && !c.grade)
      .map((c) => ({ c, p: preds.get(c.id) })).filter((x) => x.p.pct < 60).sort((a, b) => a.p.pct - b.p.pct).slice(0, 3);
    this.predOut.replaceChildren(
      el("div", { className: "cg-pred-box" },
        el("div", { className: "cg-pred-title", textContent: "🔮 If you keep studying like this" }),
        open.length
          ? el("p", {}, `Predicted ${w.gpa} `, el("b", { textContent: ps.gpa == null ? "–" : w.fmt(ps.gpa) }),
            cg == null ? "" : `, ${w.cgpa} `, cg == null ? "" : el("b", { textContent: w.fmt(cg) }), cg == null ? "" : ` (${degreeClass(cg, d.scale)})`,
            `, counting predicted grades for ${open.length} course${open.length > 1 ? "s" : ""} without a grade yet.`)
          : el("p", { textContent: "Every course with a prediction already has a grade picked." }),
        weak.length
          ? el("p", {}, "Focus on: ", ...weak.flatMap((x, i) => [i ? ", " : "", el("b", { textContent: x.c.name.trim() }), w.pct ? ` (heading for ${x.p.pct}%)` : ` (heading for ${x.p.grade}, ${x.p.pct}%)`]), ". Lifting these protects your CGPA the most.")
          : open.length ? el("p", { textContent: "You're heading for 60% or more in every course with practice. Keep it up! 💪" }) : "",
        el("p", { className: "sv-note", textContent: "Predictions come from your practice exams and quizzes in Study Buddy. Your real exam can differ, so use them to decide where to focus." })));
  }

  /* ---------- Exam timetable ---------- */
  renderTimetable(panel) {
    const d = this.d;
    const named = d.courses.filter((c) => c.name.trim());
    const rows = el("div", { className: "cg-rows" });
    const draw = () => rows.replaceChildren(...d.courses.map((c) => this.examRow(c, () => this.updatePlan())));
    draw();
    const add = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "＋ Add a course" });
    add.addEventListener("click", () => {
      d.courses.push(blankCourse());
      this.save();
      draw();
      rows.lastChild.querySelector("input").focus();
    });
    const per = el("select", { className: "cg-input" }, ...[1, 2, 3, 4, 5, 6].map((n) => el("option", { value: n, textContent: `${n} session${n > 1 ? "s" : ""} (about ${n} hour${n > 1 ? "s" : ""})`, selected: Number(d.perDay) === n })));
    per.addEventListener("change", () => { d.perDay = Number(per.value); this.save(); this.updatePlan(); });
    this.planOut = el("div", { className: "cg-plan", ariaLive: "polite" });
    const pdfBtn = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "⬇️ Download timetable as PDF" });
    pdfBtn.addEventListener("click", () => this.pdf(pdfBtn));
    this.pdfBtn = pdfBtn;
    panel.append(
      el("div", { className: "card cg-card" },
        el("h2", { textContent: "1. Your exams" }),
        el("p", { className: "cg-sub", textContent: named.length ? "Add each exam date, and how ready you feel. Your courses come from the CGPA tab." : "Add your courses with their exam dates, and how ready you feel." }),
        el("div", { className: "cg-row cg-row-exam cg-row-head", ariaHidden: "true" }, el("span", { textContent: "Course" }), el("span", { textContent: "Exam date" }), el("span", { textContent: "How ready?" }), el("span")),
        rows, add,
        el("label", { className: "cg-field cg-per" }, el("span", { textContent: "Study time each day" }), per)),
      el("div", { className: "card cg-card" },
        el("div", { className: "cg-plan-head" }, el("h2", { textContent: "2. Your revision timetable" }), pdfBtn),
        el("p", { className: "cg-sub", textContent: "More time goes to courses with more units, that you feel less ready for, or whose exam is sooner. The day before each exam starts with a final review." }),
        this.planOut));
    this.updatePlan();
  }

  examRow(c, changed) {
    const d = this.d;
    const name = el("input", { className: "cg-input", value: c.name, placeholder: "e.g. BIO 101", ariaLabel: "Course" });
    const exam = el("input", { className: "cg-input", type: "date", value: c.exam || "", min: dayKey(), ariaLabel: "Exam date" });
    const ready = el("select", { className: "cg-input", ariaLabel: "How ready do you feel?" },
      ...[["none", "😟 Not started"], ["some", "🙂 A bit ready"], ["most", "😎 Mostly ready"]].map(([v, t]) => el("option", { value: v, textContent: t, selected: (c.ready || "some") === v })));
    const del = el("button", { type: "button", className: "cg-del", textContent: "✕", ariaLabel: "Remove this course", title: "Remove this course" });
    const kids = [name, exam, ready, del];
    const row = el("div", { className: "cg-row cg-row-exam" }, ...kids);
    if (this.sets.length) {
      const link = el("select", { className: "cg-input cg-link", ariaLabel: "Study set for this course" }, el("option", { value: "", textContent: "📚 Link a study set (optional)" }),
        ...this.sets.map((s) => el("option", { value: s.id, textContent: s.title, selected: c.setId === s.id })));
      link.addEventListener("change", () => { c.setId = link.value; this.save(); changed(); });
      row.append(link);
    }
    name.addEventListener("input", () => { c.name = name.value; this.save(); changed(); });
    exam.addEventListener("change", () => { c.exam = exam.value; this.save(); changed(); });
    ready.addEventListener("change", () => { c.ready = ready.value; this.save(); changed(); });
    del.addEventListener("click", () => { d.courses = d.courses.filter((x) => x !== c); this.save(); row.remove(); changed(); });
    return row;
  }

  plan() {
    return timetable(this.d.courses.map((c) => ({ ...c, name: c.name.trim() })), { perDay: Number(this.d.perDay) || 3 });
  }

  updatePlan() {
    const days = this.plan();
    this.pdfBtn.hidden = !days.length;
    if (!days.length) {
      this.planOut.replaceChildren(el("p", { className: "cg-empty", textContent: "📅 Add at least one course with an exam date from today on, and your timetable appears here." }));
      return;
    }
    const today = dayKey();
    const byId = new Map(this.d.courses.map((c) => [c.id, c]));
    const count = new Map();
    for (const day of days) for (const s of day.sessions) count.set(s.name, (count.get(s.name) || 0) + 1);
    this.planOut.replaceChildren(
      el("div", { className: "cg-summary" }, ...[...count.entries()].map(([n, k]) => el("span", { className: "chip-sm", textContent: `${n}: ${k} session${k > 1 ? "s" : ""}` }))),
      el("ol", { className: "cg-days" }, ...days.map((day) => {
        const when = day.day === today ? "Today" : day.day === addDays(today, 1) ? "Tomorrow" : niceDate(day.day);
        return el("li", { className: `cg-day${day.day === today ? " today" : ""}${day.exams.length ? " exam" : ""}` },
          el("div", { className: "cg-date" }, el("b", { textContent: when }), day.day === today || day.day === addDays(today, 1) ? el("small", { textContent: niceDate(day.day) }) : ""),
          el("div", { className: "cg-items" },
            ...day.exams.map((n) => el("span", { className: "cg-exam", textContent: `📝 Exam: ${n}` })),
            ...day.sessions.map((s) => {
              const c = byId.get(s.id);
              const label = `${s.final ? "🔁 Final review" : "📖 Revise"}: ${s.name}`;
              if (!c?.setId) return el("span", { className: `cg-sess${s.final ? " final" : ""}`, textContent: label });
              const b = el("button", { type: "button", className: `cg-sess cg-go${s.final ? " final" : ""}`, textContent: `${label} →`, title: "Open the study set" });
              b.addEventListener("click", () => this.o.openSet(c.setId, b, s.final ? "tab-quiz" : "tab-cards"));
              return b;
            }),
            !day.exams.length && !day.sessions.length ? el("span", { className: "cg-rest", textContent: "☕ Rest day" })
              : day.free > 0 && day.sessions.length ? el("span", { className: "cg-rest", textContent: "☕ Free time: rest or catch up" }) : ""));
      })));
  }

  async pdf(btn) {
    const days = this.plan();
    const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
    const body = `<table class="tt"><thead><tr><th>Day</th><th>Exams</th><th>Revision</th><th>Done</th></tr></thead><tbody>${days.map((day) =>
      `<tr><td>${esc(niceDate(day.day, { weekday: "short", day: "numeric", month: "short" }))}</td><td>${day.exams.map((n) => `<b>${esc(n)}</b>`).join("<br>")}</td><td>${
        day.sessions.map((s) => `${s.final ? "Final review" : "Revise"}: ${esc(s.name)}`).join("<br>") || (day.exams.length ? "" : "Rest")}</td><td>☐</td></tr>`).join("")}</tbody></table>`;
    btn.disabled = true;
    try {
      await this.o.savePdf({ title: "My exam timetable", kind: "Revision timetable", body, css: ".tt{width:100%;border-collapse:collapse;font-size:10.5pt}.tt th,.tt td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}.tt th{background:#f1effd}.tt td:last-child{text-align:center;width:40px}" });
    } finally {
      btn.disabled = false;
    }
  }
}
