// Exam prep for secondary school students around the world: the exams written before university
// (JAMB, WAEC, KCSE, Matric, A Levels, GCSEs, SAT, JEE, IB and more; see REGIONS and EXAMS).
// Pick your exam and subjects, then practise in a CBT-style screen (timer, question grid,
// calculator, keyboard keys), take a daily 10-question challenge and full mock exams.
// The questions are practice questions written by the AI in the style of each exam
// (api/_prep.js), never presented as real past questions. Everything is kept on the device.

import { guessCountry } from "./region.js";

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
const KEY = "sb-prep";
const PART = 25; // questions per request to the server
const LETTERS = "ABCD";

const SCIENCE = ["Mathematics", "Physics", "Chemistry", "Biology", "Agricultural Science", "Geography", "Computer Studies"];
const ARTS = ["Literature in English", "Government", "History", "Christian Religious Studies", "Islamic Studies", "Yoruba", "Igbo", "Hausa", "French", "Arabic", "Fine Arts", "Music"];
const COMMERCIAL = ["Economics", "Commerce", "Principles of Accounts"];
const WAEC_SUBJECTS = ["English Language", "Mathematics", "Further Mathematics", "Civic Education", "Physics", "Chemistry", "Biology", "Agricultural Science", "Economics", "Commerce", "Financial Accounting", "Government", "Literature in English", "Geography", "History", "Christian Religious Studies", "Islamic Studies", "Data Processing", "Computer Studies", "Technical Drawing", "Food and Nutrition", "Yoruba", "Igbo", "Hausa", "French"];

/** Where students write which exams. The first exam of a region is its default. */
export const REGIONS = {
  ng: { name: "Nigeria", exams: ["jamb", "waec", "neco", "gce", "putme"] },
  wa: { name: "Ghana and West Africa", exams: ["wassce_gh", "waec"] },
  ea: { name: "East Africa (Kenya, Uganda, Tanzania)", exams: ["kcse", "uace", "acsee"] },
  sa: { name: "Southern Africa (South Africa, Zimbabwe)", exams: ["nsc", "zimsec"] },
  uk: { name: "United Kingdom and Ireland", exams: ["alevel", "gcse", "highers", "leaving"] },
  us: { name: "United States and Canada", exams: ["sat", "act", "ap"] },
  in: { name: "India and Pakistan", exams: ["jee", "neet", "cbse12", "mdcat"] },
  au: { name: "Australia and New Zealand", exams: ["y12au", "ncea"] },
  cb: { name: "Caribbean", exams: ["cape", "csec"] },
  intl: { name: "International schools (any country)", exams: ["ib", "cie", "igcse", "sat"] },
};
const COUNTRY_REGION = { ng: "ng", gh: "wa", wa: "wa", ke: "ea", ug: "ea", tz: "ea", rw: "ea", et: "ea", za: "sa", zw: "sa", zm: "sa", uk: "uk", ie: "uk", us: "us", ca: "us", in: "in", pk: "in", au: "au", nz: "au", jm: "cb" };
/** The region for a country code from region.js (international schools when unknown). */
export const regionOf = (country) => COUNTRY_REGION[country] || "intl";
/** The region an exam belongs to (its first one), for students who already picked an exam. */
export const examRegion = (exam) => Object.keys(REGIONS).find((r) => REGIONS[r].exams.includes(exam)) || "ng";

/**
 * The exams. pick: how many subjects a student chooses; fixed: subjects everyone takes.
 * together: a mock has all the subjects in one sitting (otherwise a mock is one subject's paper).
 * mock: [questions per subject, minutes] for a full mock, quick: the same for a short one
 * (counts: per-subject numbers when the real exam's sections differ in length).
 * grades: how a paper is graded from its percentage ("waec" A1-F9, "nsc" levels 1-7, "lc" H1-H8),
 * or none, when the real grade boundaries change every year. scaled: a rough exam score estimate.
 * Formats are for practice: a mock follows the exam's usual shape.
 */
export const EXAMS = {
  jamb: {
    name: "JAMB UTME", short: "JAMB", fixed: ["Use of English"], pick: 3, together: true,
    subjects: [...SCIENCE, ...COMMERCIAL, ...ARTS, "Home Economics", "Physical and Health Education"],
    target: { label: "Your target JAMB score", min: 120, max: 400, def: 250 },
    scaled: { lo: 0, hi: 100, n: 4, label: "estimated UTME score" },
  },
  waec: { name: "WAEC (WASSCE)", short: "WAEC", fixed: [], pick: 9, subjects: WAEC_SUBJECTS, grades: "waec", mock: [50, 60], quick: [25, 30] },
  neco: { name: "NECO (SSCE)", short: "NECO", fixed: [], pick: 9, subjects: WAEC_SUBJECTS, grades: "waec", mock: [50, 60], quick: [25, 30] },
  gce: { name: "GCE", short: "GCE", fixed: [], pick: 9, subjects: WAEC_SUBJECTS, grades: "waec", mock: [50, 60], quick: [25, 30] },
  putme: {
    name: "Post-UTME", short: "Post-UTME", fixed: [], pick: 4, together: true, mock: [25, 60], quick: [10, 20],
    subjects: ["English Language", ...SCIENCE, ...COMMERCIAL, ...ARTS, "Current Affairs", "General Knowledge"],
    target: { label: "Your target Post-UTME score (%)", min: 30, max: 100, def: 60 },
  },
  wassce_gh: {
    name: "WASSCE (Ghana)", short: "WASSCE", fixed: [], pick: 8, grades: "waec", mock: [50, 60], quick: [25, 30],
    subjects: ["English Language", "Core Mathematics", "Integrated Science", "Social Studies", "Elective Mathematics", "Physics", "Chemistry", "Biology", "Economics", "Geography", "Government", "History", "Literature in English", "Business Management", "Financial Accounting", "Cost Accounting", "Christian Religious Studies", "Islamic Religious Studies", "French", "Information and Communication Technology", "Agricultural Science", "Food and Nutrition", "Management in Living", "Visual Arts"],
  },
  kcse: {
    name: "KCSE (Kenya)", short: "KCSE", fixed: [], pick: 8,
    subjects: ["English", "Kiswahili", "Mathematics", "Biology", "Chemistry", "Physics", "History and Government", "Geography", "Christian Religious Education", "Islamic Religious Education", "Business Studies", "Agriculture", "Computer Studies", "Home Science", "French", "German", "Arabic", "Art and Design", "Music"],
  },
  uace: {
    name: "UACE A Level (Uganda)", short: "UACE", fixed: [], pick: 5,
    subjects: ["General Paper", "Mathematics", "Subsidiary Mathematics", "Subsidiary ICT", "Physics", "Chemistry", "Biology", "Economics", "Geography", "History", "Literature in English", "Divinity", "Islamic Religious Education", "Entrepreneurship Education", "Agriculture", "Fine Art"],
  },
  acsee: {
    name: "ACSEE A Level (Tanzania)", short: "ACSEE", fixed: [], pick: 5,
    subjects: ["General Studies", "Advanced Mathematics", "Basic Applied Mathematics", "Physics", "Chemistry", "Biology", "Geography", "History", "Economics", "Commerce", "Accountancy", "Kiswahili", "English Language"],
  },
  nsc: {
    name: "NSC Matric (South Africa)", short: "Matric", fixed: [], pick: 7, grades: "nsc",
    subjects: ["English Home Language", "English First Additional Language", "Afrikaans First Additional Language", "isiZulu Home Language", "Mathematics", "Mathematical Literacy", "Physical Sciences", "Life Sciences", "Accounting", "Business Studies", "Economics", "Geography", "History", "Life Orientation", "Information Technology", "Computer Applications Technology", "Agricultural Sciences", "Tourism", "Consumer Studies", "Engineering Graphics and Design"],
  },
  zimsec: {
    name: "ZIMSEC A Level (Zimbabwe)", short: "ZIMSEC", fixed: [], pick: 4,
    subjects: ["Pure Mathematics", "Statistics", "Physics", "Chemistry", "Biology", "Accounting", "Business Studies", "Economics", "Geography", "History", "Literature in English", "Computer Science", "Family and Religious Studies", "Shona", "Ndebele"],
  },
  alevel: {
    name: "A Level (UK)", short: "A Level", fixed: [], pick: 4,
    subjects: ["Mathematics", "Further Mathematics", "Physics", "Chemistry", "Biology", "Psychology", "Economics", "Business", "English Literature", "English Language", "History", "Geography", "Sociology", "Politics", "Law", "Computer Science", "Religious Studies", "French", "Spanish", "German", "Art and Design"],
  },
  gcse: {
    name: "GCSE (UK)", short: "GCSE", fixed: [], pick: 10,
    subjects: ["English Language", "English Literature", "Mathematics", "Combined Science", "Biology", "Chemistry", "Physics", "Geography", "History", "Religious Studies", "Computer Science", "French", "Spanish", "German", "Business", "Economics", "Design and Technology", "Art and Design", "Music", "Physical Education", "Sociology", "Psychology"],
  },
  highers: {
    name: "Highers (Scotland)", short: "Highers", fixed: [], pick: 5,
    subjects: ["English", "Mathematics", "Physics", "Chemistry", "Biology", "Human Biology", "History", "Geography", "Modern Studies", "Business Management", "Accounting", "Computing Science", "Psychology", "French", "Spanish"],
  },
  leaving: {
    name: "Leaving Certificate (Ireland)", short: "Leaving Cert", fixed: [], pick: 7, grades: "lc",
    subjects: ["English", "Irish", "Mathematics", "Applied Mathematics", "Physics", "Chemistry", "Biology", "Agricultural Science", "Accounting", "Business", "Economics", "Geography", "History", "French", "German", "Spanish", "Home Economics", "Art", "Music", "Design and Communication Graphics", "Computer Science"],
  },
  sat: {
    name: "SAT", short: "SAT", fixed: ["Reading and Writing", "Math"], pick: 0, subjects: [], together: true,
    counts: { "Reading and Writing": [54, 27], Math: [44, 22] }, mock: [0, 134], quick: [0, 67],
    target: { label: "Your target SAT score", min: 400, max: 1600, def: 1200 },
    scaled: { lo: 200, hi: 800, n: 2, round: 10, label: "rough SAT score estimate" },
  },
  act: {
    name: "ACT", short: "ACT", fixed: ["English", "Mathematics", "Reading", "Science"], pick: 0, subjects: [], together: true,
    counts: { English: [50, 15], Mathematics: [45, 15], Reading: [36, 10], Science: [40, 10] }, mock: [0, 165], quick: [0, 50],
    target: { label: "Your target ACT score", min: 1, max: 36, def: 24 },
    scaled: { lo: 1, hi: 36, n: 4, average: true, label: "rough ACT composite estimate" },
  },
  ap: {
    name: "AP exams", short: "AP", fixed: [], pick: 6,
    subjects: ["Calculus AB", "Calculus BC", "Statistics", "Biology", "Chemistry", "Physics 1", "Physics 2", "Environmental Science", "Psychology", "Macroeconomics", "Microeconomics", "US History", "World History", "European History", "US Government and Politics", "English Language and Composition", "English Literature and Composition", "Computer Science A", "Computer Science Principles", "Human Geography"],
  },
  jee: {
    name: "JEE Main (India)", short: "JEE", fixed: ["Physics", "Chemistry", "Mathematics"], pick: 0, subjects: [], together: true,
    mock: [25, 180], quick: [10, 60],
  },
  neet: {
    name: "NEET UG (India)", short: "NEET", fixed: ["Physics", "Chemistry", "Biology"], pick: 0, subjects: [], together: true,
    counts: { Physics: [45, 15], Chemistry: [45, 15], Biology: [90, 30] }, mock: [0, 180], quick: [0, 60],
  },
  cbse12: {
    name: "CBSE Class 12 (India)", short: "CBSE", fixed: [], pick: 5,
    subjects: ["Physics", "Chemistry", "Mathematics", "Biology", "English Core", "Accountancy", "Business Studies", "Economics", "Computer Science", "Informatics Practices", "History", "Political Science", "Geography", "Psychology", "Hindi Core", "Physical Education"],
  },
  mdcat: {
    name: "MDCAT (Pakistan)", short: "MDCAT", fixed: ["Biology", "Chemistry", "Physics", "English", "Logical Reasoning"], pick: 0, subjects: [], together: true,
    counts: { Biology: [68, 20], Chemistry: [54, 15], Physics: [54, 15], English: [18, 6], "Logical Reasoning": [6, 4] }, mock: [0, 210], quick: [0, 70],
  },
  y12au: {
    name: "Year 12: HSC, VCE, QCE (Australia)", short: "Year 12", fixed: [], pick: 6,
    subjects: ["English Advanced", "English Standard", "Mathematics Advanced", "Mathematics Extension 1", "Mathematical Methods", "Specialist Mathematics", "General Mathematics", "Physics", "Chemistry", "Biology", "Economics", "Business Studies", "Legal Studies", "Modern History", "Ancient History", "Geography", "Psychology", "Health and Physical Education"],
  },
  ncea: {
    name: "NCEA Level 3 (New Zealand)", short: "NCEA", fixed: [], pick: 5,
    subjects: ["Calculus", "Statistics", "Physics", "Chemistry", "Biology", "English", "History", "Geography", "Economics", "Accounting"],
  },
  cape: {
    name: "CAPE (Caribbean)", short: "CAPE", fixed: [], pick: 4,
    subjects: ["Caribbean Studies", "Communication Studies", "Pure Mathematics", "Physics", "Chemistry", "Biology", "Accounting", "Economics", "Management of Business", "Computer Science", "Sociology", "Law", "Literatures in English", "History"],
  },
  csec: {
    name: "CSEC (Caribbean)", short: "CSEC", fixed: [], pick: 8,
    subjects: ["English A", "Mathematics", "Biology", "Chemistry", "Physics", "Integrated Science", "Principles of Accounts", "Principles of Business", "Economics", "Geography", "Caribbean History", "Social Studies", "Information Technology", "Spanish", "French"],
  },
  ib: {
    name: "IB Diploma", short: "IB", fixed: [], pick: 6,
    subjects: ["Mathematics Analysis and Approaches", "Mathematics Applications and Interpretation", "Physics", "Chemistry", "Biology", "Computer Science", "Economics", "Business Management", "Psychology", "Geography", "History", "English A Literature", "English A Language and Literature", "French B", "Spanish B", "Environmental Systems and Societies", "Visual Arts"],
  },
  cie: {
    name: "Cambridge International A Level", short: "Cambridge A Level", fixed: [], pick: 4,
    subjects: ["Mathematics", "Further Mathematics", "Physics", "Chemistry", "Biology", "Computer Science", "Economics", "Business", "Accounting", "Psychology", "Sociology", "English General Paper", "Literature in English", "History", "Geography", "Law"],
  },
  igcse: {
    name: "Cambridge IGCSE", short: "IGCSE", fixed: [], pick: 9,
    subjects: ["First Language English", "English as a Second Language", "Mathematics", "Additional Mathematics", "Physics", "Chemistry", "Biology", "Combined Science", "Computer Science", "Information and Communication Technology", "Business Studies", "Economics", "Accounting", "Geography", "History", "Literature in English", "French", "Global Perspectives"],
  },
};
for (const e of Object.values(EXAMS)) {
  e.region = examRegion(Object.keys(EXAMS).find((k) => EXAMS[k] === e));
  if (!e.target && !e.grades) e.target = { label: "Your target score (%)", min: 30, max: 100, def: 70 };
}
/** A one-subject paper (WAEC, A Level, AP…), not one sitting with all subjects (JAMB, SAT…). */
const isSchoolCert = (exam) => !EXAMS[exam]?.together;

const GRADES = {
  waec: { pass: "credit (C6) or better", list: [[75, "A1"], [70, "B2"], [65, "B3"], [60, "C4"], [55, "C5"], [50, "C6"], [45, "D7"], [40, "E8"], [0, "F9"]], ok: /^(A1|B2|B3|C4|C5|C6)$/, how: "graded A1 to F9" },
  nsc: { pass: "level 4 (50%) or better", list: [[80, "Level 7"], [70, "Level 6"], [60, "Level 5"], [50, "Level 4"], [40, "Level 3"], [30, "Level 2"], [0, "Level 1"]], ok: /^Level [4-7]$/, how: "given an achievement level from 1 to 7" },
  lc: { pass: "H5 (50%) or better", list: [[90, "H1"], [80, "H2"], [70, "H3"], [60, "H4"], [50, "H5"], [40, "H6"], [30, "H7"], [0, "H8"]], ok: /^H[1-5]$/, how: "graded H1 to H8 (Higher Level)" },
};
/** The grade for a percentage on an exam's scale ("" for exams without fixed percentage grades). */
export function examGrade(exam, pct) {
  const g = GRADES[EXAMS[exam]?.grades];
  return g ? g.list.find(([min]) => pct >= min)[1] : "";
}
/** The grade for a percentage, on the A1-F9 guide most schools use for WAEC, NECO and GCE. */
export const certGrade = (pct) => examGrade("waec", pct);
export const isCredit = (grade, exam = "waec") => Boolean(GRADES[EXAMS[exam]?.grades]?.ok.test(grade));

/** Marks a test: per subject { name, n, correct, pct, score (out of 100), grade }, plus the totals. */
export function markTest(test, answers) {
  const subs = test.subjects.map((name) => ({ name, n: 0, correct: 0 }));
  test.qs.forEach((q, k) => {
    const s = subs.find((x) => x.name === q.subject) || subs[0];
    s.n++;
    if (answers[k] === q.answer_index) s.correct++;
  });
  const used = subs.filter((s) => s.n);
  for (const s of used) {
    s.pct = Math.round((s.correct / s.n) * 100);
    s.score = s.pct;
    s.grade = examGrade(test.exam, s.pct);
  }
  const correct = used.reduce((a, s) => a + s.correct, 0);
  const n = used.reduce((a, s) => a + s.n, 0);
  const out = { subjects: used, correct, n, pct: n ? Math.round((correct / n) * 100) : 0 };
  // a rough exam score for a full-subject mock: JAMB (each subject out of 100, added up out of 400),
  // SAT (200-800 a section, out of 1600), ACT (1-36 a section, the composite is their average)
  const sc = EXAMS[test.exam]?.scaled;
  if (sc && test.kind === "mock" && used.length === sc.n) {
    const each = used.map((s) => sc.lo + ((sc.hi - sc.lo) * s.pct) / 100);
    const total = sc.average ? each.reduce((a, b) => a + b, 0) / sc.n : each.reduce((a, b) => a + b, 0);
    out.utme = sc.round ? Math.round(total / sc.round) * sc.round : Math.round(total);
    out.outOf = sc.average ? sc.hi : sc.hi * sc.n;
    for (const [k, s] of used.entries()) s.scaled = sc.round ? Math.round(each[k] / sc.round) * sc.round : Math.round(each[k]);
  }
  return out;
}

/** The topics answered wrong most often: [{ subject, topic, wrong }] */
export function weakTopics(test, answers, max = 6) {
  const m = new Map();
  test.qs.forEach((q, k) => {
    if (answers[k] === q.answer_index) return;
    const key = `${q.subject}\u0000${q.topic}`;
    m.set(key, (m.get(key) || 0) + 1);
  });
  return [...m].map(([key, wrong]) => { const [subject, topic] = key.split("\u0000"); return { subject, topic, wrong }; })
    .sort((a, b) => b.wrong - a.wrong).slice(0, max);
}

/** Splits { subject: count } into requests of at most PART questions each. */
export function planParts(counts) {
  const parts = [];
  for (const [subject, n] of Object.entries(counts)) {
    const of = Math.ceil(n / PART);
    for (let k = 0; k < of; k++) parts.push({ subject, n: Math.min(PART, n - k * PART), ...(of > 1 ? { part: [k + 1, of] } : {}) });
  }
  return parts;
}

/** The mock exam's shape for this exam: { counts, minutes }. */
export function mockShape(exam, subjects, quick) {
  const e = EXAMS[exam];
  if (exam === "jamb") {
    const counts = Object.fromEntries(subjects.map((s) => [s, quick ? 15 : s === "Use of English" ? 60 : 40]));
    return { counts, minutes: quick ? 40 : 120 };
  }
  const [per, minutes] = (quick ? e.quick : e.mock) || (quick ? [20, 30] : [40, 60]);
  const n = (s) => (e.counts?.[s] ? e.counts[s][quick ? 1 : 0] : per);
  // a one-subject paper (WAEC, A Level…) is the first subject given; otherwise all subjects in one sitting
  const list = e.together ? subjects : subjects.slice(0, 1);
  return { counts: Object.fromEntries(list.map((s) => [s, n(s)])), minutes };
}

/** A safe calculator: + - × ÷, brackets, decimals and %. Returns NaN for anything else. */
export function calc(expr) {
  const src = String(expr).replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  let i = 0;
  const peek = () => src[i];
  const num = () => {
    const m = src.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
    if (!m) throw 0;
    i += m[0].length;
    let v = parseFloat(m[0]);
    if (peek() === "%") { i++; v /= 100; }
    return v;
  };
  const factor = () => {
    if (peek() === "-") { i++; return -factor(); }
    if (peek() === "+") { i++; return factor(); }
    if (peek() === "(") { i++; const v = sum(); if (peek() !== ")") throw 0; i++; return v; }
    return num();
  };
  const product = () => {
    let v = factor();
    while (peek() === "*" || peek() === "/") v = src[i++] === "*" ? v * factor() : v / factor();
    return v;
  };
  const sum = () => {
    let v = product();
    while (peek() === "+" || peek() === "-") v = src[i++] === "+" ? v + product() : v - product();
    return v;
  };
  try {
    if (!src) return NaN;
    const v = sum();
    return i === src.length && Number.isFinite(v) ? v : NaN;
  } catch { return NaN; }
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Days in a row with a daily challenge done, ending today (or yesterday, if today's isn't done yet). */
export function streak(days, today = new Date()) {
  const d = new Date(today);
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
/** Whole days from today to the exam date ("YYYY-MM-DD"); null without a date. */
export function daysLeft(date, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return null;
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(y, m - 1, d) - t) / 86_400_000);
}
/** Today's subject to focus on: the subjects take turns, one a day. */
export const focusSubject = (subjects, today = new Date()) => subjects[Math.floor(new Date(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000) % subjects.length];

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
// The AI marks "the underlined word" in English questions with <u>…</u>. Show those as real
// underlining (built from text nodes, so no other HTML can get in) and drop any other tag.
export function underlined(text) {
  const parts = String(text ?? "").split(/<u>([\s\S]*?)<\/u>/i);
  return parts.map((p, i) => {
    const clean = p.replace(/<\/?[a-z][^>]*>/gi, "");
    return i % 2 ? el("u", { textContent: clean }) : document.createTextNode(clean);
  });
}

const whenText = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    return { exam: s.exam || "", subjects: Array.isArray(s.subjects) ? s.subjects : [], date: s.date || "", target: s.target || null, hist: Array.isArray(s.hist) ? s.hist : [], days: s.days || {} };
  } catch { return { exam: "", subjects: [], date: "", target: null, hist: [], days: {} }; }
}

export class PrepPage {
  /**
   * o: { fetcher, onNeedSignIn(body) → true if sign-in is needed, onUsed(), renderMath(root), toast(msg, icon), confetti(),
   *      challenge({ title, quiz, score }), openRoom(room, label), getLang(), setLang(lang), langs: [[key, name]] }
   */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.s = load();
    this.active = null; // the test being taken
    document.addEventListener("keydown", (e) => this.key(e));
    addEventListener("beforeunload", (e) => { if (this.active && !this.active.done) { e.preventDefault(); e.returnValue = ""; } });
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* storage full */ }
  }

  /** Picks up data that arrived from the student's account. Returns true if the page can be redrawn now. */
  reload() {
    this.s = load();
    return !(this.active && !this.active.done);
  }

  show() {
    if (this.active && !this.active.done) return; // a test is going on: carry on with it
    if (!this.s.exam || !this.s.subjects.length) return this.setup();
    this.home();
  }

  frame(...kids) {
    this.root.replaceChildren(el("div", { className: "pp-page" }, ...kids));
    scrollTo({ top: 0 });
  }

  /* ---------- pick the exam and subjects ---------- */
  setup() {
    let region = this.s.exam && EXAMS[this.s.exam] ? examRegion(this.s.exam) : regionOf(guessCountry());
    let exam = this.s.exam && EXAMS[this.s.exam] ? this.s.exam : REGIONS[region].exams[0];
    const chosen = new Set(this.s.subjects);
    const regionSel = el("select", { className: "cg-input pp-region", ariaLabel: "Where you are studying" },
      ...Object.entries(REGIONS).map(([k, r]) => el("option", { value: k, textContent: r.name, selected: k === region })));
    const examRow = el("div", { className: "pp-chips", role: "radiogroup", ariaLabel: "Your exam" });
    const subBox = el("div", { className: "pp-subs" });
    const note = el("p", { className: "cg-sub" });
    const date = el("input", { type: "date", className: "cg-input", value: this.s.date || "", ariaLabel: "Exam date" });
    const target = el("input", { type: "number", className: "cg-input", inputMode: "numeric" });
    const targetField = el("label", { className: "cg-field" }, el("span"), target);
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    const drawSubs = () => {
      const e = EXAMS[exam];
      for (const s of [...chosen]) if (!e.subjects.includes(s) || e.fixed.includes(s)) chosen.delete(s);
      note.textContent = exam === "jamb" ? "Use of English is compulsory. Pick your other 3 subjects."
        : !e.pick ? `${e.name} has these sections. They're all included.` : e.fixed.length ? `Pick up to ${e.pick} more subjects.` : `Pick up to ${e.pick} subjects.`;
      subBox.replaceChildren(...e.fixed.map((s) => el("span", { className: "pp-sub on fixed", textContent: `✓ ${s}` })), ...e.subjects.map((s) => {
        const b = btn(s, `pp-sub${chosen.has(s) ? " on" : ""}`, () => {
          if (chosen.has(s)) chosen.delete(s);
          else if (chosen.size >= e.pick) return this.o.toast(exam === "jamb" ? "JAMB has 3 subjects besides Use of English. Untick one first." : `You can pick up to ${e.pick}.`, "⚠️");
          else chosen.add(s);
          b.classList.toggle("on", chosen.has(s));
          b.setAttribute("aria-pressed", chosen.has(s));
        });
        b.setAttribute("aria-pressed", chosen.has(s));
        return b;
      }));
      targetField.hidden = !e.target;
      if (e.target) {
        targetField.firstChild.textContent = e.target.label;
        Object.assign(target, { min: e.target.min, max: e.target.max, value: this.s.exam === exam && this.s.target ? this.s.target : e.target.def });
      }
    };
    const drawExams = () => {
      examRow.replaceChildren(...REGIONS[region].exams.map((k) => {
        const b = btn(EXAMS[k].name, `pp-chip${k === exam ? " on" : ""}`, () => {
          exam = k;
          examRow.querySelectorAll(".pp-chip").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
          drawSubs();
        });
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", k === exam);
        return b;
      }));
    };
    regionSel.addEventListener("change", () => {
      region = regionSel.value;
      if (!REGIONS[region].exams.includes(exam)) exam = REGIONS[region].exams[0];
      drawExams();
      drawSubs();
    });
    drawExams();
    drawSubs();
    const go = btn("Save and start →", "btn", () => {
      const e = EXAMS[exam];
      const subjects = [...e.fixed, ...e.subjects.filter((s) => chosen.has(s))];
      err.hidden = true;
      if (exam === "jamb" && chosen.size !== 3) { err.textContent = "⚠️ Pick exactly 3 subjects besides Use of English."; err.hidden = false; return; }
      if (!subjects.length) { err.textContent = "⚠️ Pick at least one subject."; err.hidden = false; return; }
      const t = Math.round(Number(target.value));
      Object.assign(this.s, { exam, subjects, date: date.value, target: e.target ? Math.min(e.target.max, Math.max(e.target.min, t || e.target.def)) : null });
      this.save();
      this.home();
    });
    this.frame(
      el("div", { className: "card pp-hero" }, el("h1", { textContent: "🎯 Exam prep" }),
        el("p", { className: "cg-sub", textContent: "Practise for the exam you write before university, wherever you are: JAMB, WAEC, KCSE, Matric, A Levels, GCSEs, the SAT, JEE, the IB and more. A CBT-style screen, a daily challenge, mock exams and a study plan." })),
      el("div", { className: "card" },
        el("h2", { className: "pp-h", textContent: "1. Which exam are you writing?" }),
        el("label", { className: "cg-field pp-where" }, el("span", { textContent: "Where you're studying" }), regionSel), examRow,
        el("h2", { className: "pp-h", textContent: "2. Your subjects" }), note, subBox,
        el("h2", { className: "pp-h", textContent: "3. Your goal" }),
        el("div", { className: "pp-goal" }, el("label", { className: "cg-field" }, el("span", { textContent: "Exam date (if you know it)" }), date), targetField),
        err, go));
  }

  /* ---------- the dashboard ---------- */
  home() {
    const e = EXAMS[this.s.exam];
    const left = daysLeft(this.s.date);
    const today = dayKey();
    const done = this.s.days[today];
    const run = streak(this.s.days);
    const focus = focusSubject(this.s.subjects);
    const weak = this.lastWeak(focus);
    const mocks = this.s.hist.filter((h) => h.kind === "mock");
    const lastMock = mocks[0];
    const sinceMock = lastMock ? Math.floor((Date.now() - lastMock.at) / 86_400_000) : null;

    const head = el("div", { className: "card pp-hero" },
      el("div", { className: "pp-hero-top" }, el("h1", { textContent: `🎯 ${e.name} prep` }), btn("Change", "btn btn-ghost btn-sm", () => this.setup())),
      el("div", { className: "pp-chips" }, ...this.s.subjects.map((s) => el("span", { className: "pp-tag", textContent: s }))),
      el("div", { className: "pp-stats" },
        el("div", { className: "pp-stat" }, el("b", { textContent: left == null ? "–" : left < 0 ? "Done" : String(left) }), el("span", { textContent: left == null ? "Set your exam date in Change" : left === 1 ? "day to your exam" : left < 0 ? "Your exam date has passed" : "days to your exam" })),
        el("div", { className: "pp-stat" }, el("b", { textContent: `🔥 ${run}` }), el("span", { textContent: run === 1 ? "day streak" : "days streak" })),
        this.targetStat()));

    const step = (n, title, sub, action) => el("li", { className: "pp-step" }, el("span", { className: "pp-n", textContent: n }), el("div", {}, el("b", { textContent: title }), el("small", { textContent: sub })), action);
    const plan = el("div", { className: "card" },
      el("h2", { className: "pp-h", textContent: "📅 Today's plan" }),
      el("ol", { className: "pp-plan" },
        step("1", "Daily challenge", done ? `Done today: ${done.pct}% ✓` : "10 quick questions from your subjects. Keep your streak going!",
          done ? btn("Again", "btn btn-ghost btn-sm", () => this.daily()) : btn("Start", "btn btn-sm", () => this.daily())),
        step("2", `Focus: ${focus}`, weak.length ? `Work on what you missed: ${weak.slice(0, 2).join(", ")}` : "Practise 20 questions in today's subject",
          btn("Practise", "btn btn-sm", () => this.start({ kind: "practice", title: `${focus} practice`, counts: { [focus]: 20 }, minutes: 15, topic: weak.join(", ") }))),
        step("3", "Mock exam", sinceMock == null ? "Sit your first mock to see where you stand" : sinceMock >= 7 ? `Your last mock was ${sinceMock} days ago. Time for another!` : "Take one mock a week, like the real exam",
          btn("Mock", "btn btn-ghost btn-sm", () => this.mockDialog()))));

    const lang = el("select", { className: "cg-input pp-lang", ariaLabel: "Language for explanations" },
      ...this.o.langs.map(([k, name]) => el("option", { value: k, textContent: name, selected: k === this.o.getLang("english") })));
    lang.addEventListener("change", () => this.o.setLang(lang.value));

    const tools = el("div", { className: "pp-tools" },
      this.tool("📝", "Practise a subject", "Pick a subject, how many questions and a topic", () => this.practiceDialog()),
      this.tool("⏱️", "Mock exam", isSchoolCert(this.s.exam) ? "A full objective paper, timed" : "All your subjects, timed like the real thing", () => this.mockDialog()),
      this.tool("⚡", "Daily challenge", "10 questions a day for your streak", () => this.daily()));

    const rooms = el("div", { className: "card" },
      el("h2", { className: "pp-h", textContent: "💬 Exam rooms" }),
      el("p", { className: "cg-sub", textContent: `Chat with students preparing for ${e.short} everywhere, ask questions and start quiz battles.` }),
      el("div", { className: "pp-chips" }, ...this.s.subjects.map((s) => btn(`${e.short} · ${s}`, "pp-chip", () => this.o.openRoom(`${e.short} · ${s}`, `${e.short} ${s}`)))));

    const hist = el("div", { className: "card" }, el("h2", { className: "pp-h", textContent: "📊 Your results" }));
    if (!this.s.hist.length) hist.append(el("p", { className: "cg-sub", textContent: "Your scores show up here after your first test." }));
    else hist.append(el("ul", { className: "pp-hist" }, ...this.s.hist.slice(0, 8).map((h) => el("li", {},
      el("span", { textContent: whenText(h.at) }), el("b", { textContent: h.title }),
      el("em", { textContent: h.utme != null ? `${h.utme}/${h.outOf || 400}` : `${h.pct}%${h.grade ? ` · ${h.grade}` : ""}` })))));

    this.frame(head, plan, tools,
      this.o.openScholar ? el("button", { type: "button", className: "sample-card scholar-card pp-scholar", onclick: () => this.o.openScholar() },
        el("span", { className: "sc-ico", ariaHidden: "true", textContent: "🎓" }),
        el("span", { className: "sc-txt" }, el("b", { textContent: "Scholarships for secondary school students" }), el("small", { textContent: "And for when you get into university" })),
        el("span", { className: "sc-go", ariaHidden: "true", textContent: "→" })) : "",
      el("div", { className: "card pp-langbox" }, el("label", { className: "cg-field" }, el("span", { textContent: "🌍 Explain answers in" }), lang)),
      rooms, hist,
      el("p", { className: "pp-sync", textContent: this.o.syncNote?.() || "" }),
      el("p", { className: "pp-honest", textContent: "ℹ️ These are multiple-choice practice questions written by AI in the style of each exam. They are not real past questions, and an AI can sometimes make a mistake. Many exams also have written papers: practise those with your teacher, and use this for the knowledge behind them. Scores and grades here are a rough guide, since real grade boundaries change from year to year. Got real past papers? Upload them on the Home page and the app solves them step by step." }));
  }

  tool(ico, title, sub, fn) {
    const b = el("button", { type: "button", className: "pp-tool" }, el("span", { className: "pp-tool-i", textContent: ico, ariaHidden: "true" }), el("b", { textContent: title }), el("small", { textContent: sub }));
    b.addEventListener("click", fn);
    return b;
  }

  targetStat() {
    const e = EXAMS[this.s.exam];
    let have, need, label, shown;
    if (e.scaled) {
      // a rough exam score (JAMB out of 400, SAT out of 1600, ACT out of 36)
      have = Math.max(0, ...this.s.hist.filter((h) => h.utme != null && (h.outOf || 400) === (e.scaled.average ? e.scaled.hi : e.scaled.hi * e.scaled.n)).map((h) => h.utme));
      need = this.s.target || e.target.def;
      label = `best mock of your ${need} target`;
      shown = String(have);
    } else if (e.grades) {
      // passes: each subject's latest mock grade
      need = this.s.subjects.length;
      have = this.s.subjects.filter((s) => {
        const h = this.s.hist.find((x) => x.kind === "mock" && x.subject === s);
        return h && isCredit(h.grade, this.s.exam);
      }).length;
      label = `subjects at ${GRADES[e.grades].pass} in your mocks`;
      shown = `${have} / ${need}`;
    } else {
      have = Math.max(0, ...this.s.hist.filter((h) => h.kind === "mock").map((h) => h.pct));
      need = this.s.target || e.target.def;
      label = `best mock of your ${need}% target`;
      shown = `${have}%`;
    }
    const pct = Math.min(100, Math.round((have / Math.max(1, need)) * 100));
    return el("div", { className: "pp-stat pp-target" }, el("b", { textContent: shown }), el("span", { textContent: label }),
      el("span", { className: "pp-bar", ariaHidden: "true" }, el("i", { style: `width:${pct}%` })));
  }

  /** The topics most often missed in a subject, from recent tests. */
  lastWeak(subject) {
    const m = new Map();
    for (const h of this.s.hist.slice(0, 10)) for (const w of h.weak || []) if (w.subject === subject) m.set(w.topic, (m.get(w.topic) || 0) + w.wrong);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
  }

  /* ---------- choosing a test ---------- */
  daily() {
    // up to 4 subjects a day (the server takes 4 at a time): they take turns
    let subs = this.s.subjects;
    if (subs.length > 4) { const k = Math.floor(Date.now() / 86_400_000) % subs.length; subs = [...subs, ...subs].slice(k, k + 4); }
    this.start({ kind: "daily", title: "Daily challenge", together: subs, count: 10, minutes: 8 });
  }

  dialog(title, ...kids) {
    const dlg = el("dialog", { className: "xp-dlg pp-dlg" });
    dlg.addEventListener("close", () => dlg.remove());
    dlg.append(el("h2", { textContent: title }), ...kids, el("div", { className: "rm-share-btns" }, btn("Cancel", "btn btn-ghost btn-sm", () => dlg.close())));
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }

  practiceDialog(subject, topic = "") {
    const sub = el("select", { className: "cg-input", ariaLabel: "Subject" }, ...this.s.subjects.map((s) => el("option", { value: s, textContent: s, selected: s === subject })));
    const count = el("select", { className: "cg-input", ariaLabel: "Number of questions" }, ...[10, 20, 40].map((n) => el("option", { value: n, textContent: `${n} questions`, selected: n === 20 })));
    const top = el("input", { className: "cg-input", maxLength: 200, value: topic, placeholder: "e.g. Motion, Quadratic equations (optional)", ariaLabel: "Topic" });
    const timed = el("input", { type: "checkbox", checked: true });
    const dlg = this.dialog("📝 Practise a subject",
      el("label", { className: "cg-field" }, el("span", { textContent: "Subject" }), sub),
      el("label", { className: "cg-field" }, el("span", { textContent: "How many" }), count),
      el("label", { className: "cg-field" }, el("span", { textContent: "Topic (leave empty for a mix)" }), top),
      el("label", { className: "pp-check" }, timed, " Timed, at exam speed (45 seconds a question)"),
      btn("Start →", "btn", () => {
        dlg.close();
        const n = Number(count.value);
        this.start({ kind: "practice", title: `${sub.value}${top.value.trim() ? `: ${top.value.trim()}` : ""} practice`, counts: { [sub.value]: n }, minutes: timed.checked ? Math.ceil((n * 45) / 60) : 0, topic: top.value.trim() });
      }));
  }

  mockDialog() {
    const e = EXAMS[this.s.exam];
    const school = isSchoolCert(this.s.exam);
    const sub = el("select", { className: "cg-input", ariaLabel: "Subject" }, ...this.s.subjects.map((s) => el("option", { value: s, textContent: s })));
    const describe = (quick) => {
      const m = mockShape(this.s.exam, school ? [sub.value] : this.s.subjects, quick);
      const n = Object.values(m.counts).reduce((a, b) => a + b, 0);
      return { m, n, text: `${n} questions in ${m.minutes} minutes` };
    };
    const pick = (quick) => {
      dlg.close();
      const { m } = describe(quick);
      const title = school ? `${e.short} ${sub.value} mock${quick ? " (short)" : ""}` : `${e.short} mock${quick ? " (short)" : ""}`;
      this.start({ kind: "mock", title, counts: m.counts, minutes: m.minutes, subject: school ? sub.value : null });
    };
    const full = btn("", "pp-tool", () => pick(false));
    const quick = btn("", "pp-tool", () => pick(true));
    const draw = () => {
      full.replaceChildren(el("span", { className: "pp-tool-i", textContent: "🏁" }), el("b", { textContent: school ? "Full paper" : "Full mock" }), el("small", { textContent: describe(false).text }));
      quick.replaceChildren(el("span", { className: "pp-tool-i", textContent: "⚡" }), el("b", { textContent: "Short mock" }), el("small", { textContent: describe(true).text }));
    };
    sub.addEventListener("change", draw);
    draw();
    const dlg = this.dialog("⏱️ Mock exam",
      el("p", { className: "cg-sub", textContent: this.s.exam === "jamb" ? "Like the real UTME: all 4 subjects, each scored out of 100, added up out of 400."
        : school ? `A multiple-choice paper for one subject${e.grades ? `, ${GRADES[e.grades].how}` : ""}.` : e.scaled ? `All the sections in one sitting, with a ${e.scaled.label}.` : "All your subjects in one sitting, timed." }),
      school ? el("label", { className: "cg-field" }, el("span", { textContent: "Subject" }), sub) : "",
      el("div", { className: "pp-tools two" }, full, quick),
      el("p", { className: "sv-note", textContent: "The AI writes your questions first: about 1 to 2 minutes for a short mock and 3 to 4 minutes for a full one. Each part uses one of your daily AI questions." }));
  }

  /* ---------- getting the questions ---------- */
  async start(t) {
    const parts = t.together ? [{ subjects: t.together, n: t.count }] : planParts(t.counts).map((p) => ({ subjects: [p.subject], n: p.n, part: p.part }));
    const subjects = t.together || Object.keys(t.counts);
    const bar = el("span", { className: "pp-bar big" }, el("i", { style: "width:4%" }));
    const msg = el("p", { className: "cg-sub", textContent: `Part 0 of ${parts.length} ready` });
    let stop = false;
    this.frame(el("div", { className: "card pp-wait" },
      el("span", { className: "sv-spin", ariaHidden: "true" }),
      el("h2", { textContent: "Writing your questions…" }), bar, msg,
      el("p", { className: "sv-note", textContent: parts.length > 1 ? "This takes a minute or more, so keep this page open." : "This takes about a minute." }),
      el("p", { className: "sv-note", textContent: "Practice questions in the style of the exam, written by AI just for you. Not real past questions." }),
      btn("Cancel", "btn btn-ghost btn-sm", () => { stop = true; this.home(); })));

    const lang = this.o.getLang("english");
    let ready = 0;
    let needSignIn = false;
    let lastError = "";
    const fetchPart = async (p) => {
      for (let attempt = 0; attempt < 2 && !stop && !needSignIn; attempt++) {
        try {
          const res = await this.o.fetcher("/api/questions", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "prep", exam: this.s.exam, subjects: p.subjects, count: p.n, topic: t.topic || undefined, part: t.topic ? undefined : p.part, language: lang }),
          });
          const data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
          if (res.ok && data.questions) {
            ready++;
            msg.textContent = `Part ${ready} of ${parts.length} ready`;
            bar.firstChild.style.width = `${Math.max(4, (ready / parts.length) * 100)}%`;
            if (!data.demo) this.o.onUsed?.();
            return data;
          }
          lastError = data.error || "That didn't work this time. Please try again in a moment.";
          if (this.o.onNeedSignIn(data)) { needSignIn = true; lastError = "Please sign in first, then try again."; }
          if (res.status === 400 || res.status === 429) return null; // asking again won't help
        } catch {
          lastError = "Couldn't reach the server. Check your internet connection.";
        }
      }
      return null;
    };
    // up to 5 parts at a time: each takes the AI about a minute, and more at once would flood it
    const results = new Array(parts.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(5, parts.length) }, async () => {
      while (next < parts.length && !stop) { const k = next++; results[k] = await fetchPart(parts[k]); }
    }));
    if (stop) return;
    const seen = new Set();
    const qs = [];
    for (const r of results) for (const q of r?.questions || []) {
      const key = q.question.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      qs.push(q);
    }
    // keep the subjects in order, as in the real exam
    qs.sort((a, b) => subjects.indexOf(a.subject) - subjects.indexOf(b.subject));
    const want = parts.reduce((a, p) => a + p.n, 0);
    const test = { ...t, exam: this.s.exam, subjects: subjects.filter((s) => qs.some((q) => q.subject === s)), qs, demo: results.some((r) => r?.demo) };
    if (qs.length >= Math.max(1, Math.ceil(want * 0.6))) {
      if (qs.length < want) this.o.toast(`${want - qs.length} questions couldn't be written, so this test has ${qs.length}.`, "ℹ️");
      if (t.minutes && qs.length < want) test.minutes = Math.max(1, Math.round((t.minutes * qs.length) / want));
      return this.begin(test);
    }
    const again = btn("Try again", "btn", () => this.start(t));
    this.frame(el("div", { className: "card pp-wait" }, el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${lastError || "The questions couldn't be written. Please try again."}` }),
      el("div", { className: "rm-share-btns" }, again, btn("Back", "btn btn-ghost", () => this.home()))));
  }

  /* ---------- the CBT screen ---------- */
  begin(test) {
    const a = { test, answers: new Array(test.qs.length).fill(null), i: 0, started: Date.now(), done: false };
    a.end = test.minutes ? a.started + test.minutes * 60_000 : 0;
    this.active = a;
    this.timerEl = el("b", { className: "pp-timer", role: "timer" });
    this.tabsEl = el("div", { className: "pp-subtabs", role: "tablist", ariaLabel: "Subjects" });
    this.qEl = el("div", { className: "card pp-q" });
    this.gridEl = el("div", { className: "pp-grid", role: "group", ariaLabel: "Questions" });
    const submit = btn("Submit", "btn btn-sm pp-submit", () => this.confirmSubmit());
    this.frame(el("div", { className: "pp-cbt" },
      el("div", { className: "pp-cbt-head" }, el("div", {}, el("small", { textContent: test.demo ? "DEMO" : EXAMS[test.exam].short + " PRACTICE" }), el("b", { textContent: test.title })), this.timerEl, submit),
      this.tabsEl, this.qEl,
      el("div", { className: "pp-cbt-foot" }, this.gridEl,
        el("div", { className: "pp-cbt-tools" }, btn("🧮 Calculator", "btn btn-ghost btn-sm", () => this.calculator()),
          el("small", { className: "pp-keys", textContent: "Keys: A B C D to answer · N next · P previous" })))));
    clearInterval(this.tick);
    this.tick = setInterval(() => this.drawTimer(), 1000);
    this.drawTimer();
    this.drawQ();
  }

  drawTimer() {
    const a = this.active;
    if (!a || a.done) return clearInterval(this.tick);
    if (!a.end) { this.timerEl.textContent = `⏱️ ${clock(Math.round((Date.now() - a.started) / 1000))}`; return; }
    const left = Math.round((a.end - Date.now()) / 1000);
    this.timerEl.textContent = `⏱️ ${clock(left)}`;
    this.timerEl.classList.toggle("low", left <= 300);
    if (left <= 0) { this.o.toast("Time's up! Your answers have been submitted.", "⏰"); this.finish(); }
  }

  drawQ() {
    const a = this.active;
    const { qs, subjects } = a.test;
    const q = qs[a.i];
    const subQs = qs.map((x, k) => [x, k]).filter(([x]) => x.subject === q.subject);
    const pos = subQs.findIndex(([, k]) => k === a.i);
    this.tabsEl.hidden = subjects.length < 2;
    this.tabsEl.replaceChildren(...subjects.map((s) => {
      const ks = qs.map((x, k) => (x.subject === s ? k : -1)).filter((k) => k >= 0);
      const b = btn(`${s} ${ks.filter((k) => a.answers[k] != null).length}/${ks.length}`, `pp-subtab${s === q.subject ? " on" : ""}`, () => { a.i = ks.find((k) => a.answers[k] == null) ?? ks[0]; this.drawQ(); });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", s === q.subject);
      return b;
    }));
    const opts = q.options.map((o, k) => {
      const b = el("button", { type: "button", className: `pp-opt${a.answers[a.i] === k ? " on" : ""}` }, el("span", { className: "pp-l", textContent: LETTERS[k] }), el("span", { className: "pp-o" }, ...underlined(o)));
      b.setAttribute("aria-pressed", a.answers[a.i] === k);
      b.addEventListener("click", () => this.pick(k));
      return b;
    });
    const prev = btn("‹ Previous", "btn btn-ghost", () => this.move(-1));
    const next = btn(a.i === qs.length - 1 ? "Finish ✓" : "Next ›", "btn", () => (a.i === qs.length - 1 ? this.confirmSubmit() : this.move(1)));
    prev.disabled = a.i === 0;
    this.qEl.replaceChildren(
      el("div", { className: "pp-qnum" }, el("span", { textContent: `${subjects.length > 1 ? `${q.subject} · ` : ""}Question ${pos + 1} of ${subQs.length}` })),
      el("p", { className: "pp-qtext" }, ...underlined(q.question)),
      el("div", { className: "pp-opts" }, ...opts),
      el("div", { className: "pp-nav" }, prev, next));
    this.o.renderMath(this.qEl);
    this.gridEl.replaceChildren(...subQs.map(([, k], n) => {
      const b = btn(String(n + 1), `pp-gn${a.answers[k] != null ? " done" : ""}${k === a.i ? " now" : ""}`, () => { a.i = k; this.drawQ(); });
      b.setAttribute("aria-label", `Question ${n + 1}${a.answers[k] != null ? ", answered" : ""}`);
      return b;
    }));
  }

  pick(k) {
    const a = this.active;
    a.answers[a.i] = k;
    this.drawQ();
  }

  move(d) {
    const a = this.active;
    a.i = Math.min(a.test.qs.length - 1, Math.max(0, a.i + d));
    this.drawQ();
  }

  key(e) {
    const a = this.active;
    if (!a || a.done || this.root.closest("[hidden]") || this.root.hidden || document.querySelector("dialog[open]")) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
    const k = e.key.toUpperCase();
    if ("ABCD".includes(k) && k.length === 1) { e.preventDefault(); this.pick("ABCD".indexOf(k)); }
    else if (k === "N" || e.key === "ArrowRight") { e.preventDefault(); this.move(1); }
    else if (k === "P" || e.key === "ArrowLeft") { e.preventDefault(); this.move(-1); }
  }

  confirmSubmit() {
    const a = this.active;
    const left = a.answers.filter((x) => x == null).length;
    const dlg = this.dialog("Submit your answers?",
      el("p", { textContent: left ? `You haven't answered ${left} question${left === 1 ? "" : "s"}. Unanswered questions get no marks.` : "You've answered every question. Ready to see your score?" }),
      btn("Yes, submit", "btn", () => { dlg.close(); this.finish(); }));
  }

  calculator() {
    const screen = el("output", { className: "pp-calc-out", textContent: "0" });
    let expr = "";
    const show = () => { screen.textContent = expr || "0"; };
    const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "%", "+", "(", ")", "C", "="];
    const press = (k) => {
      if (k === "C") expr = "";
      else if (k === "=") { const v = calc(expr); expr = Number.isNaN(v) ? "" : String(+v.toPrecision(12)); if (Number.isNaN(v)) { screen.textContent = "Error"; return; } }
      else expr += k;
      show();
    };
    const pad = el("div", { className: "pp-calc" }, ...keys.map((k) => btn(k, `pp-ck${"÷×−+=".includes(k) ? " op" : ""}`, () => press(k))));
    const back = btn("⌫", "btn btn-ghost btn-sm", () => { expr = expr.slice(0, -1); show(); });
    this.dialog("🧮 Calculator", el("div", { className: "pp-calc-top" }, screen, back), pad);
  }

  /* ---------- the result ---------- */
  finish() {
    const a = this.active;
    if (!a || a.done) return;
    a.done = true;
    clearInterval(this.tick);
    const { test, answers } = a;
    const r = markTest(test, answers);
    const weak = weakTopics(test, answers);
    const used = Math.round((Date.now() - a.started) / 1000);
    const entry = { at: Date.now(), kind: test.kind, title: test.title, pct: r.pct, utme: r.utme ?? null, ...(r.outOf ? { outOf: r.outOf } : {}), weak };
    if (test.kind === "mock" && test.subject) { entry.subject = test.subject; entry.grade = examGrade(test.exam, r.pct); }
    if (!test.demo) {
      this.s.hist = [entry, ...this.s.hist].slice(0, 60);
      if (test.kind === "daily") this.s.days[dayKey()] = { pct: r.pct };
      this.save();
    }
    this.results(test, answers, r, weak, used);
    this.active = null;
  }

  results(test, answers, r, weak, used) {
    const e = EXAMS[test.exam];
    const school = isSchoolCert(test.exam);
    const grade = school ? examGrade(test.exam, r.pct) : "";
    const big = r.utme != null ? `${r.utme}` : `${r.pct}%`;
    const bigSub = r.utme != null ? `out of ${r.outOf} (${e.scaled.label})` : `${r.correct} of ${r.n} right${grade ? ` · ${grade}` : ""}`;
    let goal = "";
    if (test.kind === "mock" && r.utme != null) {
      const t = this.s.target || e.target.def;
      goal = r.utme >= t ? `🎉 You beat your target of ${t}!` : `${t - r.utme} more marks to reach your target of ${t}.`;
    }
    const rows = el("div", { className: "pp-rows" }, ...r.subjects.map((s) => el("div", { className: "pp-row" },
      el("span", { textContent: s.name }),
      el("span", { className: "pp-bar", ariaHidden: "true" }, el("i", { style: `width:${s.pct}%` })),
      el("b", { textContent: r.utme != null ? `${s.scaled}/${e.scaled.hi}` : s.grade ? `${s.pct}% · ${s.grade}` : `${s.pct}%` }))));
    const weakBox = el("div", { className: "card" }, el("h2", { className: "pp-h", textContent: "🔁 Work on these next" }));
    if (!weak.length) weakBox.append(el("p", { className: "cg-sub", textContent: "Nothing! You got every question right. 🌟" }));
    else {
      weakBox.append(el("ul", { className: "pp-weak" }, ...weak.map((w) => el("li", {}, el("b", { textContent: w.topic }), el("span", { textContent: `${w.subject} · ${w.wrong} wrong` })))));
      const bySub = [...new Set(weak.map((w) => w.subject))];
      weakBox.append(el("div", { className: "pp-chips" }, ...bySub.map((s) => btn(`Practise my weak ${s} topics`, "btn btn-sm", () =>
        this.start({ kind: "practice", title: `${s}: weak topics`, counts: { [s]: 20 }, minutes: 15, topic: weak.filter((w) => w.subject === s).map((w) => w.topic).join(", ") })))));
    }
    const review = el("div", { className: "pp-review" });
    const drawReview = (wrongOnly) => {
      review.replaceChildren(...test.qs.map((q, k) => [q, k]).filter(([q, k]) => !wrongOnly || answers[k] !== q.answer_index).map(([q, k]) => {
        const mine = answers[k];
        const right = mine === q.answer_index;
        return el("div", { className: `pp-rv ${right ? "good" : "bad"}` },
          el("small", { textContent: `${q.subject} · ${q.topic}` }),
          el("p", { className: "pp-qtext" }, `${k + 1}. `, ...underlined(q.question)),
          el("ul", {}, ...q.options.map((o, j) => el("li", { className: j === q.answer_index ? "right" : j === mine ? "wrong" : "" }, `${LETTERS[j]}. `, ...underlined(o), j === q.answer_index ? " ✓" : j === mine ? " ✗ your answer" : ""))),
          mine == null ? el("p", { className: "pp-skip", textContent: "You didn't answer this one." }) : "",
          q.explanation ? el("p", { className: "pp-why" }, el("b", { textContent: "💡 Why: " }), q.explanation) : "");
      }));
      if (!review.children.length) review.append(el("p", { className: "cg-sub", textContent: "No wrong answers to show. 🌟" }));
      this.o.renderMath(review);
    };
    const wrongBtn = btn("Show wrong answers only", "btn btn-ghost btn-sm", () => {
      const only = wrongBtn.dataset.only !== "1";
      wrongBtn.dataset.only = only ? "1" : "";
      wrongBtn.textContent = only ? "Show all answers" : "Show wrong answers only";
      drawReview(only);
    });
    drawReview(false);
    const share = btn("📲 Challenge friends on WhatsApp", "btn ch-btn", () => this.o.challenge({
      title: test.title, score: r.pct,
      quiz: test.qs.map((q) => ({ question: q.question, options: q.options, answer_index: q.answer_index, explanation: q.explanation })),
    }));
    share.hidden = test.demo;
    this.frame(
      el("div", { className: "card pp-score" },
        el("small", { textContent: test.title }),
        el("b", { className: "pp-big", textContent: big }), el("span", { textContent: bigSub }),
        goal ? el("p", { className: "pp-goalmsg", textContent: goal }) : "",
        el("p", { className: "cg-sub", textContent: `Time: ${clock(used)}${test.demo ? " · Demo questions: not saved to your results" : ""}` }),
        rows,
        el("div", { className: "pp-chips pp-after" }, share, btn("Back to Exam prep", "btn btn-ghost", () => this.home()))),
      weakBox,
      el("div", { className: "card" }, el("div", { className: "pp-hero-top" }, el("h2", { className: "pp-h", textContent: "✅ Check your answers" }), wrongBtn), review));
    if (r.pct >= 70) this.o.confetti?.();
  }
}
