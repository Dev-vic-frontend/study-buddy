// Study plan: the student gives their exam date and the app spreads the work over the days left:
// read the chapters first (with their flashcards), then practise (quiz, practice exams, weak
// topics), and a light review the day before the exam. Tasks tick off by themselves when the
// student does them in the app (finishes the quiz or an exam, clears the flashcards), or by hand.

/** A date as "YYYY-MM-DD" in the student's own time zone. */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDay = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);
export const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };

const task = (kind, label, extra = {}) => ({ kind, label, done: false, ...extra });

/**
 * Makes the plan. chapters: chapter titles; cards: number of flashcards; formulas: has a formula sheet.
 * Returns { examDate, made, days: [{ date, tasks: [{ id, kind, label, ch?, done }] }] }.
 */
export function makePlan({ chapters = [], cards = 0, formulas = false, examDate, today = dayKey() }) {
  const n = Math.max(0, daysBetween(today, examDate)); // study days before the exam day
  const chs = chapters.length ? chapters : ["the summary"];
  const read = (i) => task("read", `Read ${/^the /.test(chs[i]) ? chs[i] : `"${chs[i]}"`}`, { ch: chapters.length ? i : null });
  const final = () => [
    task("review", formulas ? "Go over the key points and the formula sheet" : "Go over the key points"),
    task("cards", "Review your flashcards"),
    task("rest", "Rest well and sleep early 😴"),
  ];
  const days = [];

  if (n === 0) {
    // the exam is today: a quick last look
    days.push({ date: today, tasks: [task("review", "Quick look at the key points" + (formulas ? " and formulas" : "")), task("cards", "Run through your flashcards"), task("quiz", "Take the quiz once")] });
  } else if (n === 1) {
    days.push({ date: today, tasks: [...chs.map((_, i) => read(i)), task("cards", "Learn your flashcards"), task("quiz", "Take the quiz")] });
  } else {
    const rest = n - 1; // the last day before the exam is for a light review
    const learn = rest <= 2 ? rest : Math.max(1, Math.min(Math.round(rest * 0.6), chs.length * 2));
    const perDay = cards ? Math.ceil(cards / learn) : 0;
    for (let d = 0; d < learn; d++) {
      const mine = chs.map((_, i) => i).filter((i) => Math.floor((i * learn) / chs.length) === d);
      const tasks = mine.length ? mine.map(read) : [task("read", `Read "${chs[Math.min(chs.length - 1, Math.floor((d * chs.length) / learn))]}" again and try its examples`, { ch: chapters.length ? Math.min(chs.length - 1, Math.floor((d * chs.length) / learn)) : null })];
      if (cards) tasks.push(task("cards", d === 0 ? `Start your flashcards (about ${Math.min(perDay, cards)} cards)` : `Flashcards: about ${Math.min(perDay, cards)} new cards and today's reviews`));
      if (d === learn - 1) tasks.push(task("quiz", "Take the quiz"));
      days.push({ date: addDays(today, d), tasks });
    }
    for (let d = learn; d < rest; d++) {
      const k = d - learn;
      const tasks = k % 2 === 0
        ? [task("exam", "Take a practice exam"), task("cards", "Review your flashcards")]
        : [task("weak", "Revise the topics you got wrong in your last exam"), task("quiz", "Take the quiz again"), task("cards", "Review your flashcards")];
      days.push({ date: addDays(today, d), tasks });
    }
    days.push({ date: addDays(today, rest), tasks: final() });
  }
  days.forEach((day) => day.tasks.forEach((t, k) => { t.id = `${day.date}-${k}`; }));
  return { examDate, made: today, days };
}

/** Same plan for a new study set (new chapters), keeping the exam date and what was already done. */
export function remakePlan(old, opts) {
  const done = new Set(old.days.flatMap((d) => d.tasks.filter((t) => t.done).map((t) => t.id)));
  const plan = makePlan({ ...opts, examDate: opts.examDate ?? old.examDate, today: opts.today ?? dayKey() });
  // days already gone stay as they were
  const past = old.days.filter((d) => d.date < plan.days[0].date);
  plan.days = [...past, ...plan.days];
  plan.made = old.made;
  plan.days.forEach((d) => d.tasks.forEach((t) => { if (done.has(t.id)) t.done = true; }));
  return plan;
}

const allTasks = (plan) => plan.days.flatMap((d) => d.tasks.map((t) => ({ ...t, date: d.date })));

/** Today's tasks plus any not done from earlier days (to catch up). */
export function todayTasks(plan, today = dayKey()) {
  return allTasks(plan).filter((t) => t.date === today || (t.date < today && !t.done && t.kind !== "rest"));
}

/** Ticks the first open task of this kind due by today. Returns true if one was ticked. */
export function tick(plan, kind, today = dayKey(), ch = null) {
  for (const d of plan.days) {
    if (d.date > today) break;
    const t = d.tasks.find((x) => x.kind === kind && !x.done && (ch == null || x.ch === ch));
    if (t) { t.done = true; return true; }
  }
  return false;
}

export function setDone(plan, id, done) {
  for (const d of plan.days) for (const t of d.tasks) if (t.id === id) t.done = done;
}

export function stats(plan, today = dayKey()) {
  const all = allTasks(plan);
  return { done: all.filter((t) => t.done).length, total: all.length, left: daysBetween(today, plan.examDate) };
}

/** A day written for people, like "Mon 22 Dec". */
export function niceDate(k, opts = { weekday: "short", day: "numeric", month: "short" }) {
  return parseDay(k).toLocaleDateString(undefined, opts);
}
