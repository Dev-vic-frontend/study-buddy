// The app's nine sections, so the main actions are obvious and the advanced tools sit inside the section
// they belong to:
//   Home (welcome and today's goals) · My Tutor · My Courses · Learn · Practice · Study Together ·
//   My Progress · Achievements · My Planner
// Computers get a side menu with all nine; phones get five buttons at the bottom (Home, Learn, Practice,
// Tutor, More) and the rest under More. This file draws the section pages that aren't screens of their own
// (Home, Practice, Study Together, Achievements, My Planner, and the course picker for Learn and Tutor).
import * as xp from "./xp.js";
import { card as xpCard } from "./xp-ui.js";
import { addDays, dayKey, daysBetween, niceDate, todayTasks } from "./plan.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const SECTIONS = [
  { id: "home", icon: "🏠", name: "Home", line: "Your welcome and today's goals" },
  { id: "tutor", icon: "💬", name: "My Tutor", short: "Tutor", line: "Ask your AI teacher anything" },
  { id: "courses", icon: "📚", name: "My Courses", short: "Courses", line: "All your subjects and notes" },
  { id: "learn", icon: "📖", name: "Learn", line: "Lessons, maps and videos" },
  { id: "practice", icon: "✅", name: "Practice", line: "Quizzes, flashcards and exams" },
  { id: "together", icon: "👥", name: "Study Together", short: "Together", line: "Friends, battles and study rooms" },
  { id: "progress", icon: "📊", name: "My Progress", short: "Progress", line: "How ready you are" },
  { id: "achieve", icon: "🏆", name: "Achievements", line: "XP, badges and milestones" },
  { id: "planner", icon: "📅", name: "My Planner", short: "Planner", line: "Timetable, reminders and exam countdown" },
];
export const PHONE = ["home", "learn", "practice", "tutor"]; // plus "More"
export const MORE = SECTIONS.map((s) => s.id).filter((id) => !PHONE.includes(id));
export const section = (id) => SECTIONS.find((s) => s.id === id);

/** The study set's tabs, grouped by section: inside a course you only see the tabs of the section you're in. */
export const STUDY_TABS = {
  learn: ["tab-summary", "tab-map", "tab-video"],
  practice: ["tab-cards", "tab-quiz", "tab-exam", "tab-past"],
  tutor: ["tab-chat"],
  planner: ["tab-plan"],
};
export const sectionOfTab = (id) => Object.keys(STUDY_TABS).find((k) => STUDY_TABS[k].includes(id)) || "learn";

export function greeting(hour = new Date().getHours()) {
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/**
 * Upcoming exams from the exam timetable (CGPA page) and the study sets' exam dates, soonest first,
 * one per course name, at most 120 days away. cgpaCourses: [{ name, exam }]; sets: [{ title, examDate }].
 */
export function nextExams({ cgpaCourses = [], sets = [], today = dayKey() } = {}) {
  const seen = new Set(), out = [];
  const add = (name, day) => {
    if (!name || !day || day < today) return;
    const days = daysBetween(today, day);
    const key = String(name).trim().toLowerCase();
    if (days > 120 || seen.has(key)) return;
    seen.add(key);
    out.push({ name: String(name).trim(), day, days });
  };
  for (const c of cgpaCourses) add(c.name, c.exam);
  for (const s of sets) add(s.title, s.examDate);
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** This week's first weekly challenge that isn't finished yet (or null when all three are done). */
export function openChallenge(d, now = Date.now()) {
  const week = xp.weekOf(now);
  const wk = d.week?.id === week ? d.week : { n: {}, done: [] };
  const list = xp.challengesFor(week).map((c) => ({ ...c, have: Math.min(c.goal, wk.n[c.n] || 0), done: wk.done.includes(c.id) }));
  return { next: list.find((c) => !c.done) || null, doneCount: list.filter((c) => c.done).length };
}

/**
 * Today's goals for Home. info: { hasSet, title, streak, studiedToday, due, dueTitle, plan: { left, done } | null,
 * challenge: { next, doneCount }, exam: { name, days } | null }. Each goal: { id, icon, text, sub, done, info?, go }.
 */
export function todayGoals(info) {
  const g = [];
  g.push({
    id: "streak", icon: "🔥", go: "learn", done: info.studiedToday,
    text: info.studiedToday ? `You've studied today` : info.streak ? `Study today to keep your ${info.streak}-day streak` : "Study for 10 minutes to start a streak",
    sub: info.studiedToday ? `${plural(info.streak, "day")} in a row. Keep it going tomorrow.` : "A lesson, a quiz or a few flashcards all count.",
  });
  if (info.due > 0) g.push({ id: "due", icon: "🃏", go: "review", done: false, text: `Review ${plural(info.due, "flashcard")}`, sub: info.dueTitle ? `Start with "${info.dueTitle}".` : "Spaced review keeps them in your memory." });
  else if (info.hasSet) g.push({ id: "due", icon: "🃏", go: "practice", done: true, text: "Flashcards all caught up", sub: "Nothing due to review today." });
  if (info.plan && info.plan.left + info.plan.done > 0) {
    const all = info.plan.left + info.plan.done;
    g.push({ id: "plan", icon: "📅", go: "plan", done: info.plan.left === 0, text: info.plan.left ? `${plural(info.plan.left, "plan task")} left today` : "Today's plan is done", sub: `${info.plan.done} of ${all} done for "${info.title}".` });
  }
  const c = info.challenge?.next;
  if (c) g.push({ id: "challenge", icon: c.icon, go: "achieve", done: false, text: c.text, sub: `Weekly challenge · ${c.have} of ${c.goal} so far` });
  else if (info.challenge) g.push({ id: "challenge", icon: "🏆", go: "achieve", done: true, text: "All weekly challenges done", sub: "You're this week's champion. New ones on Monday." });
  if (info.exam) g.push({ id: "exam", icon: "⏳", go: "planner", info: true, done: false, text: info.exam.days === 0 ? `${info.exam.name} exam is today. Good luck!` : `${info.exam.name} exam in ${plural(info.exam.days, "day")}`, sub: niceDate(addDays(dayKey(), info.exam.days)) });
  return g;
}

/**
 * Draws the section pages that live in <section id="view-hub">.
 * o: { getState(), streak(), listSets(): Promise<rows>, openSet(id, btn, tab), go(section, tab?), cgpaCourses(),
 *   dueAcross(): Promise<{ due, top }>, userName(): Promise<string>, signedIn(), addNotes(), sample(),
 *   openPrep(), openBattles(tab), openRooms(), openStudyRoom(), openCgpa(tab), openScholar(), openLecturer() }
 */
export class Hub {
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.at = null;
  }

  show(id) {
    this.at = id;
    const draw = { home: () => this.home(), practice: () => this.practice(), together: () => this.together(), achieve: () => this.achieve(), planner: () => this.planner(), learn: () => this.pick("learn"), tutor: () => this.pick("tutor") }[id];
    this.root.dataset.section = id;
    draw?.();
  }
  refresh() { if (this.at && !this.root.hidden) this.show(this.at); }

  head(id, sub) {
    const s = section(id);
    return el("div", { className: "hb-head" }, el("h1", {}, el("span", { className: "hb-ico", textContent: s.icon, ariaHidden: "true" }), ` ${s.name}`), el("p", { textContent: sub || s.line }));
  }
  tile(icon, title, sub, fn, extra = "") {
    const b = el("button", { type: "button", className: `hb-tile${extra ? ` ${extra}` : ""}` },
      el("span", { className: "hb-t-ico", textContent: icon, ariaHidden: "true" }),
      el("span", { className: "hb-t-txt" }, el("b", { textContent: title }), sub ? el("small", { textContent: sub }) : ""),
      el("span", { className: "hb-t-go", textContent: "→", ariaHidden: "true" }));
    b.addEventListener("click", () => fn(b));
    return b;
  }
  btn(text, fn, ghost = false) { const b = el("button", { type: "button", className: `btn btn-sm${ghost ? " btn-ghost" : ""}`, textContent: text }); b.addEventListener("click", () => fn(b)); return b; }

  /** The current course, or null (the sample counts: it's what a new student is trying). */
  course() { const st = this.o.getState(); return st?.set ? st : null; }

  /* ---------- Home: welcome and today's goals ---------- */
  home() {
    const st = this.course();
    const hello = el("h1", { className: "hb-hello", textContent: `${greeting()}.` });
    this.o.userName?.().then((n) => { if (n && this.at === "home") hello.textContent = `${greeting()}, ${n.split(" ")[0]}.`; }).catch(() => {});
    const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const goalsBox = el("div", { className: "card hb-goals" });
    const drawGoals = (due = null) => {
      const s = this.o.streak();
      const plan = st?.plan ? todayTasks(st.plan) : null;
      const exams = nextExams({ cgpaCourses: this.o.cgpaCourses(), sets: st?.plan?.examDate ? [{ title: st.title, examDate: st.plan.examDate }] : [] });
      const goals = todayGoals({
        hasSet: Boolean(st), title: st?.title || "", streak: s.count, studiedToday: s.last === dayKey(new Date()) || s.last === new Date().toLocaleDateString("en-CA"),
        due: due?.due || 0, dueTitle: due?.top?.title || "",
        plan: plan ? { left: plan.filter((t) => !t.done).length, done: plan.filter((t) => t.done).length } : null,
        challenge: openChallenge(xp.load()), exam: exams[0] || null,
      });
      const checks = goals.filter((x) => !x.info);
      const done = checks.filter((x) => x.done).length;
      goalsBox.replaceChildren(
        el("div", { className: "hb-goals-head" }, el("h2", { textContent: "Today's goals" }), el("span", { className: "hb-count", textContent: `${done} of ${checks.length} done` })),
        el("div", { className: "xp-bar big", role: "progressbar", ariaLabel: "Today's goals done", ariaValueMin: "0", ariaValueMax: String(checks.length), ariaValueNow: String(done) }, el("i", { style: `width:${checks.length ? Math.round((done / checks.length) * 100) : 0}%` })),
        el("ul", { className: "hb-goal-list" }, ...goals.map((x) => {
          const b = el("button", { type: "button", className: `hb-goal${x.done ? " done" : ""}${x.info ? " info" : ""}` },
            el("span", { className: "hb-check", textContent: x.done ? "✓" : x.info ? x.icon : "", ariaHidden: "true" }),
            el("span", { className: "hb-g-txt" }, el("b", {}, x.info ? "" : el("span", { className: "hb-g-ico", textContent: `${x.icon} `, ariaHidden: "true" }), x.text), el("small", { textContent: x.sub })),
            x.done ? "" : el("span", { className: "hb-t-go", textContent: "→", ariaHidden: "true" }));
          b.setAttribute("aria-label", `${x.done ? "Done: " : ""}${x.text}. ${x.sub}`);
          b.addEventListener("click", () => this.goal(x, due, b));
          return el("li", {}, b);
        })));
    };
    drawGoals();
    this.o.dueAcross().then((d) => { if (this.at === "home") drawGoals(d); }).catch(() => {});

    const go = (sec, tab) => () => this.o.go(sec, tab);
    const cont = st
      ? el("div", { className: "card hb-continue" },
        el("span", { className: "kicker", textContent: "Continue studying" }),
        el("h2", { textContent: st.title || "Your study set" }),
        el("div", { className: "hb-quick" },
          this.quick("📖", "Learn", "Lessons, map, video", go("learn")), this.quick("✅", "Practise", "Cards, quiz, exam", go("practice")), this.quick("💬", "Ask my tutor", "Any question", go("tutor"))))
      : el("div", { className: "card hb-start" },
        el("span", { className: "hb-big-ico", textContent: "📚", ariaHidden: "true" }),
        el("h2", { textContent: "Add your first notes" }),
        el("p", { textContent: "Upload a PDF or snap photos of your notes. You'll get lessons, a learning map, flashcards, quizzes and a tutor who knows your course." }),
        el("div", { className: "hb-btns" }, this.btn("📄 Add my notes", () => this.o.addNotes()), this.btn("🌿 Try a sample", (b) => this.o.sample(b), true)));

    const recent = el("div", { className: "hb-recent", hidden: true });
    this.o.listSets().then((rows) => {
      const others = rows.filter((r) => r.id !== st?.id).slice(0, 3);
      if (!others.length || this.at !== "home") return;
      recent.hidden = false;
      recent.replaceChildren(el("div", { className: "hb-row-head" }, el("h3", { textContent: "Your other courses" }), this.btn("All my courses →", () => this.o.go("courses"), true)),
        ...others.map((r) => this.tile("📄", r.title, r.exam_date ? `Exam ${niceDate(r.exam_date)}` : "", (b) => this.o.openSet(r.id, b))));
    }).catch(() => {});

    this.root.replaceChildren(
      el("div", { className: "hb-welcome" }, hello, el("p", { textContent: `${today} · Here's your space to make today count.` })),
      cont, goalsBox, this.o.checkin || "", recent);
  }
  quick(icon, title, sub, fn) {
    const b = el("button", { type: "button", className: "hb-q" }, el("span", { className: "hb-q-ico", textContent: icon, ariaHidden: "true" }), el("b", { textContent: title }), el("small", { textContent: sub }));
    b.addEventListener("click", fn);
    return b;
  }
  goal(x, due, btn) {
    if (x.go === "review" && due?.top?.id) return this.o.openSet(due.top.id, btn, "tab-cards");
    if (x.go === "review") return this.o.go("practice", "tab-cards");
    if (x.go === "plan") return this.o.go("planner", "tab-plan");
    if (x.go === "learn" && !this.course()) return this.o.go("courses");
    this.o.go(x.go);
  }

  /* ---------- Practice ---------- */
  practice() {
    const st = this.course();
    const go = (tab) => () => this.o.go("practice", tab);
    const dueN = st ? this.o.dueHere() : 0;
    const mine = st
      ? el("div", { className: "card hb-sec" },
        el("div", { className: "hb-row-head" }, el("h2", { textContent: st.title }), this.btn("Change course", () => this.o.go("courses"), true)),
        el("div", { className: "hb-grid" },
          this.tile("🃏", "Flashcards", dueN ? `${plural(dueN, "card")} to review today` : "Spaced review", go("tab-cards")),
          this.tile("✅", "Quiz", "Quick questions with explanations", go("tab-quiz")),
          this.tile("📝", "Mock exam", "Timed, marked like the real thing", go("tab-exam")),
          this.tile("📄", "Past questions", "Solve and practise past papers", go("tab-past")),
          this.tile("⚔️", "Battle a friend", "Same questions, live. Fastest right answers win", () => this.o.openBattles("duel"))))
      : this.pickCard("practice");
    this.root.replaceChildren(this.head("practice", "Test yourself until you're exam-ready."), mine,
      el("div", { className: "card hb-sec" }, el("h2", { textContent: "Exam prep" }),
        el("div", { className: "hb-grid" }, this.tile("🎯", "JAMB, WAEC, NECO and Post-UTME", "CBT-style practice, mock exams and a daily challenge", () => this.o.openPrep()))));
  }

  /* ---------- Study Together ---------- */
  together() {
    this.root.replaceChildren(this.head("together", "You're not studying alone."),
      el("div", { className: "hb-grid hb-grid-big" },
        this.tile("💬", "Class chat", "A room for each of your courses: ask classmates and help others", () => this.o.openRooms()),
        this.tile("👥", "Study rooms", "A shared focus timer, group flashcards, live quizzes and a group goal", () => this.o.openStudyRoom()),
        this.tile("⚔️", "Live battles", "Challenge a friend or your study group to the same 10 questions", () => this.o.openBattles(this.course() ? "duel" : "join")),
        this.tile("🏆", "Weekly leaderboard", "This week's top battlers, for every course", () => this.o.openBattles("board"))));
  }

  /* ---------- Achievements ---------- */
  achieve() {
    this.root.replaceChildren(this.head("achieve", "Every bit of studying earns XP. Here's what you've unlocked."), xpCard());
  }

  /* ---------- My Planner ---------- */
  planner() {
    const st = this.course();
    const exams = nextExams({ cgpaCourses: this.o.cgpaCourses(), sets: st?.plan?.examDate ? [{ title: st.title, examDate: st.plan.examDate }] : [] });
    const countdown = el("div", { className: "card hb-sec" }, el("h2", { textContent: "⏳ Exam countdown" }),
      exams.length
        ? el("ul", { className: "hb-exams" }, ...exams.slice(0, 6).map((x) => el("li", { className: x.days <= 7 ? "soon" : "" },
          el("b", { className: "hb-days" }, el("span", { textContent: String(x.days) }), el("small", { textContent: x.days === 1 ? "day" : "days" })),
          el("span", {}, el("b", { textContent: x.name }), el("small", { textContent: niceDate(x.day, { weekday: "long", day: "numeric", month: "long" }) })))))
        : el("p", { className: "hb-empty", textContent: "No exam dates yet. Add them in the exam timetable to see a countdown here." }),
      el("div", { className: "hb-btns" }, this.btn("🗓️ Exam timetable", () => this.o.openCgpa("time"), !exams.length ? false : true)));
    let plan;
    if (st?.plan) {
      const tasks = todayTasks(st.plan);
      const left = tasks.filter((t) => !t.done).length;
      plan = el("div", { className: "card hb-sec" }, el("div", { className: "hb-row-head" }, el("h2", { textContent: "📅 Today's study plan" }), el("small", { className: "hb-count", textContent: st.title })),
        tasks.length ? el("ul", { className: "hb-tasks" }, ...tasks.map((t) => el("li", { className: t.done ? "done" : "", textContent: `${t.done ? "✓" : "○"} ${t.text || t.label || t.title || ""}` }))) : el("p", { className: "hb-empty", textContent: "Nothing planned for today. Enjoy the rest, or get ahead." }),
        el("div", { className: "hb-btns" }, this.btn(left ? `Open my plan (${left} left today)` : "Open my plan", () => this.o.go("planner", "tab-plan"))));
    } else {
      plan = el("div", { className: "card hb-sec" }, el("h2", { textContent: "📅 Study plan" }),
        el("p", { className: "hb-empty", textContent: st ? `Pick your exam date and get a day-by-day plan for "${st.title}", with a daily reminder on your phone.` : "Open a course to make a day-by-day study plan and a daily reminder." }),
        el("div", { className: "hb-btns" }, st ? this.btn("Make my study plan", () => this.o.go("planner", "tab-plan")) : this.btn("Choose a course", () => this.o.go("courses"))));
    }
    this.root.replaceChildren(this.head("planner"), countdown, plan,
      el("div", { className: "card hb-sec" }, el("h2", { textContent: "More planning tools" }),
        el("div", { className: "hb-grid" },
          this.tile("🧮", "CGPA calculator", "Your CGPA, and the grades you need for your target", () => this.o.openCgpa("cgpa")),
          this.tile("🔔", "Daily reminder", "Your phone's calendar reminds you to study", () => (st ? this.o.go("planner", "tab-plan") : this.o.go("courses"))),
          this.tile("🎓", "Scholarships", "Deadlines for secondary, undergraduate and master's scholarships", () => this.o.openScholar()))));
  }

  /* ---------- Learn and My Tutor with no course open: choose one ---------- */
  pick(id) {
    this.root.replaceChildren(this.head(id, id === "tutor" ? "Your tutor teaches from your own notes. Choose a course to start." : "Choose a course to learn."), this.pickCard(id));
  }
  pickCard(id) {
    const list = el("div", { className: "hb-grid" }, el("p", { className: "hb-empty", textContent: "Loading your courses…" }));
    const tab = { learn: "tab-summary", practice: "tab-cards", tutor: "tab-chat" }[id];
    this.o.listSets().then((rows) => {
      list.replaceChildren(...rows.slice(0, 8).map((r) => this.tile("📄", r.title, r.exam_date ? `Exam ${niceDate(r.exam_date)}` : "", (b) => this.o.openSet(r.id, b, tab))));
      if (!rows.length) list.replaceChildren(el("p", { className: "hb-empty", textContent: this.o.signedIn() ? "No courses yet." : "Sign in to see your saved courses, or add notes to start." }));
    }).catch(() => list.replaceChildren(el("p", { className: "hb-empty", textContent: "Couldn't load your courses. Check your internet connection." })));
    return el("div", { className: "card hb-sec" }, el("h2", { textContent: "Your courses" }), list,
      el("div", { className: "hb-btns" }, this.btn("📄 Add new notes", () => this.o.addNotes()), this.btn("🌿 Try a sample", (b) => this.o.sample(b), true)));
  }
}
