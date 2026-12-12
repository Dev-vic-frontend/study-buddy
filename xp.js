// XP, levels, badges and weekly challenges. They reward learning, not just opening the app:
// XP comes from reviewing cards, passing quizzes, beating your own exam scores, getting topics
// right that you used to get wrong, finishing lessons and plan tasks, and studying day after day.
// Daily caps stop the same easy action from being repeated for points.
// Saved in localStorage "sb-xp" and synced to the student's account like their other progress.

export const KEY = "sb-xp";
const DAY = 86400000;

/** Local calendar day, YYYY-MM-DD. */
export const dayOf = (t = Date.now()) => new Date(t).toLocaleDateString("en-CA");

/** The week a time falls in, as "YYYY-Www" (ISO weeks start on Monday). */
export function weekOf(t = Date.now()) {
  const d = new Date(t);
  const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const wd = u.getUTCDay() || 7;
  u.setUTCDate(u.getUTCDate() + 4 - wd); // the Thursday of this week decides its year
  const y = u.getUTCFullYear();
  const n = Math.ceil(((u - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return `${y}-W${String(n).padStart(2, "0")}`;
}
/** Days left in this week, today included (Monday 7 … Sunday 1). */
export const daysLeftInWeek = (t = Date.now()) => 8 - (new Date(t).getDay() || 7);

/* ---------- what earns XP ---------- */

// xp: points each time; cap: the most XP this kind can earn in one day (null = no cap).
export const RULES = {
  card: { xp: 2, cap: 80, label: "Flashcard reviewed" },
  deck: { xp: 20, cap: 60, label: "Finished a flashcard round" },
  lesson: { xp: 15, cap: 60, label: "Finished a lesson" },
  task: { xp: 10, cap: 60, label: "Study plan task done" },
  quizPass: { xp: 30, cap: 120, label: "Passed a quiz" },
  quizGreat: { xp: 20, cap: 80, label: "Scored 80% or more" },
  exam: { xp: 40, cap: 120, label: "Finished a practice exam" },
  improve: { xp: 0, cap: 200, label: "Beat your previous score" }, // 3 XP a point, up to 90
  bigLeap: { xp: 0, cap: null, label: "Raised a score by 20 points" }, // counts only (for the badge)
  perfect: { xp: 0, cap: null, label: "Perfect score" }, // counts only (for the badge)
  revise: { xp: 10, cap: 100, label: "Got a hard topic right" },
  fixed: { xp: 40, cap: 160, label: "Fixed a weak topic" },
  battle: { xp: 15, cap: 60, label: "Played a live battle" },
  battleWin: { xp: 25, cap: 100, label: "Won a live battle" },
  focus: { xp: 20, cap: 100, label: "Focus session in a study room" },
  groupGoal: { xp: 30, cap: 90, label: "Reached a group goal together" },
  mapTopic: { xp: 10, cap: 60, label: "Mastered a map topic" },
  day: { xp: 10, cap: 10, label: "Studied today" },
  streak: { xp: 0, cap: null, label: "Streak bonus" },
  challenge: { xp: 50, cap: null, label: "Weekly challenge done" },
  champion: { xp: 100, cap: null, label: "All weekly challenges done" },
};
export const PASS = 60; // a quiz is passed at 60%
export const STREAK_BONUS = { 3: 30, 7: 75, 14: 150, 30: 300, 60: 500, 100: 1000 };
export const improveXp = (gain) => Math.min(90, Math.max(0, Math.round(gain)) * 3);

/* ---------- levels ---------- */

export const LEVELS = ["Starter", "Learner", "Reader", "Thinker", "Scholar", "Achiever", "Expert", "Master", "Genius", "Legend"];
/** XP needed to reach level n (1-based): 0, 100, 300, 600, 1000, 1500 … */
export const levelStart = (n) => 50 * n * (n - 1);
export function levelOf(total) {
  let n = 1;
  while (total >= levelStart(n + 1)) n++;
  const from = levelStart(n), to = levelStart(n + 1);
  return { n, name: LEVELS[Math.min(n, LEVELS.length) - 1], from, to, into: total - from, need: to - from, pct: Math.round(((total - from) / (to - from)) * 100) };
}

/* ---------- badges ---------- */

// Each badge is earned when test(counts) is true. counts are lifetime totals (see blank()).
export const BADGES = [
  { id: "first", icon: "🌱", name: "First steps", how: "Earn your first XP", test: (c, d) => d.total > 0 },
  { id: "cards100", icon: "🃏", name: "Card collector", how: "Review 100 flashcards", test: (c) => c.card >= 100 },
  { id: "cards500", icon: "🗂️", name: "Card master", how: "Review 500 flashcards", test: (c) => c.card >= 500 },
  { id: "quiz1", icon: "✅", name: "Quiz passer", how: "Pass a quiz (60% or more)", test: (c) => c.quizPass >= 1 },
  { id: "quiz10", icon: "🎯", name: "Quiz pro", how: "Pass 10 quizzes", test: (c) => c.quizPass >= 10 },
  { id: "perfect", icon: "💯", name: "Perfect score", how: "Get 100% on a quiz", test: (c) => c.perfect >= 1 },
  { id: "exam1", icon: "📝", name: "Exam ready", how: "Finish a practice exam", test: (c) => c.exam >= 1 },
  { id: "comeback", icon: "📈", name: "Comeback", how: "Beat a previous exam score", test: (c) => c.improve >= 1 },
  { id: "leap", icon: "🚀", name: "Big leap", how: "Raise an exam score by 20 points or more", test: (c) => c.bigLeap >= 1 },
  { id: "fixed1", icon: "🩹", name: "Weak spot fixed", how: "Turn a weak topic into a strong one", test: (c) => c.fixed >= 1 },
  { id: "fixed5", icon: "🧠", name: "Topic tamer", how: "Fix 5 weak topics", test: (c) => c.fixed >= 5 },
  { id: "lessons10", icon: "📚", name: "Steady learner", how: "Finish 10 lessons or plan tasks", test: (c) => c.lesson + c.task >= 10 },
  { id: "battle1", icon: "⚔️", name: "Challenger", how: "Play a live battle with a friend", test: (c) => c.battle >= 1 },
  { id: "win1", icon: "🥇", name: "First win", how: "Win a live battle", test: (c) => c.battleWin >= 1 },
  { id: "together", icon: "👥", name: "Study buddies", how: "Finish a focus session in a study room", test: (c) => c.focus >= 1 },
  { id: "team", icon: "🤝", name: "Team player", how: "Reach a group goal with friends", test: (c) => c.groupGoal >= 1 },
  { id: "streak3", icon: "🔥", name: "On a roll", how: "Study 3 days in a row", test: (c) => c.bestStreak >= 3 },
  { id: "streak7", icon: "🗓️", name: "One full week", how: "Study 7 days in a row", test: (c) => c.bestStreak >= 7 },
  { id: "streak30", icon: "🏅", name: "Habit builder", how: "Study 30 days in a row", test: (c) => c.bestStreak >= 30 },
  { id: "champion", icon: "🏆", name: "Weekly champion", how: "Finish all three weekly challenges", test: (c) => c.champion >= 1 },
  { id: "level5", icon: "⭐", name: "Scholar", how: "Reach level 5", test: (c, d) => levelOf(d.total).n >= 5 },
];

/* ---------- weekly challenges ---------- */

// Every student gets the same three challenges each week, picked from this list by the week number.
// n is the weekly counter the goal is measured on.
export const CHALLENGES = [
  { id: "cards60", icon: "🃏", text: "Review 60 flashcards", n: "card", goal: 60 },
  { id: "quiz2", icon: "✅", text: "Pass 2 quizzes", n: "quizPass", goal: 2 },
  { id: "days4", icon: "📅", text: "Study on 4 different days", n: "days", goal: 4 },
  { id: "revise3", icon: "🩹", text: "Get 3 hard topics right", n: "revise", goal: 3 },
  { id: "exam1", icon: "📝", text: "Finish a practice exam", n: "exam", goal: 1 },
  { id: "improve1", icon: "📈", text: "Beat one of your exam scores", n: "improve", goal: 1 },
  { id: "lessons4", icon: "📚", text: "Finish 4 lessons or plan tasks", n: "lessons", goal: 4 },
  { id: "xp300", icon: "⚡", text: "Earn 300 XP", n: "xp", goal: 300 },
  { id: "great1", icon: "🎯", text: "Score 80% or more on a quiz", n: "quizGreat", goal: 1 },
];
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
/** This week's three challenges: always the same three for a given week, never two alike. */
export function challengesFor(week) {
  const pool = [...CHALLENGES], out = [];
  let h = hash(week);
  while (out.length < 3) { out.push(pool.splice(h % pool.length, 1)[0]); h = hash(`${h}`); }
  return out;
}

/* ---------- state ---------- */

const COUNTS = ["focus", "groupGoal", "battle", "battleWin", "card", "deck", "lesson", "task", "quizPass", "quizGreat", "perfect", "exam", "improve", "bigLeap", "revise", "fixed", "champion", "bestStreak"];
export function blank() {
  return { total: 0, days: {}, counts: Object.fromEntries(COUNTS.map((k) => [k, 0])), today: { day: null, by: {} }, week: { id: null, n: {}, days: [], done: [] }, badges: {}, log: [] };
}
export function load(store = globalThis.localStorage) {
  try {
    const d = JSON.parse(store.getItem(KEY));
    if (d && Number.isFinite(d.total)) {
      const b = blank();
      return { ...b, ...d, days: d.days || {}, counts: { ...b.counts, ...d.counts }, today: d.today || b.today, week: { ...b.week, ...d.week }, badges: d.badges || {}, log: Array.isArray(d.log) ? d.log : [] };
    }
  } catch { /* fall through */ }
  return blank();
}
export function save(d, store = globalThis.localStorage) {
  try { store.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
}

/** Two copies of the same student's XP (two phones): keep the one with more XP, and every badge either earned. */
export function merge(a, b) {
  const [hi, lo] = (a?.total || 0) >= (b?.total || 0) ? [a, b] : [b, a];
  if (!lo) return hi;
  return { ...hi, badges: { ...(lo.badges || {}), ...(hi.badges || {}) } };
}

function roll(d, now) {
  const today = dayOf(now), week = weekOf(now);
  if (d.today.day !== today) d.today = { day: today, by: {} };
  if (d.week.id !== week) d.week = { id: week, n: {}, days: [], done: [] };
}

/**
 * Records something the student did. kind is a key of RULES; opts.xp overrides the points
 * (improve, streak), opts.note is shown in the history, opts.count (default 1) adds to the counters.
 * Returns { xp, levelUp, badges, challenges } with everything newly earned, for the pop-ups.
 */
export function award(d, kind, opts = {}, now = Date.now()) {
  const rule = RULES[kind];
  if (!rule) throw new Error(`Unknown XP kind: ${kind}`);
  roll(d, now);
  const before = levelOf(d.total).n;
  const out = { xp: 0, levelUp: null, badges: [], challenges: [] };
  const count = opts.count ?? 1;

  // counters (lifetime and this week) move even when the day's XP cap is reached
  if (kind in d.counts) d.counts[kind] += count;
  const wk = d.week.n;
  const bump = (k, by = 1) => { wk[k] = (wk[k] || 0) + by; };
  bump(kind, count);
  if (kind === "lesson" || kind === "task" || kind === "deck") bump("lessons", count);
  const today = dayOf(now);
  if (!d.week.days.includes(today)) d.week.days.push(today);
  wk.days = d.week.days.length;

  let xp = opts.xp ?? rule.xp * count;
  if (rule.cap != null) xp = Math.max(0, Math.min(xp, rule.cap - (d.today.by[kind] || 0)));
  if (xp > 0) give(d, kind, xp, opts.note || rule.label, now, out);

  // weekly challenges
  const set = challengesFor(d.week.id);
  for (const c of set) {
    if (d.week.done.includes(c.id) || (wk[c.n] || 0) < c.goal) continue;
    d.week.done.push(c.id);
    out.challenges.push(c);
    give(d, "challenge", RULES.challenge.xp, `Weekly challenge: ${c.text}`, now, out);
  }
  if (out.challenges.length && set.every((c) => d.week.done.includes(c.id)) && !d.week.done.includes("all")) {
    d.week.done.push("all");
    d.counts.champion++;
    give(d, "champion", RULES.champion.xp, RULES.champion.label, now, out);
  }

  // badges
  for (const b of BADGES) {
    if (d.badges[b.id] || !b.test(d.counts, d)) continue;
    d.badges[b.id] = now;
    out.badges.push(b);
  }
  const after = levelOf(d.total);
  if (after.n > before) out.levelUp = after;
  return out;
}

function give(d, kind, xp, note, now, out) {
  d.total += xp;
  d.today.by[kind] = (d.today.by[kind] || 0) + xp;
  d.week.n.xp = (d.week.n.xp || 0) + xp;
  const day = dayOf(now);
  d.days[day] = (d.days[day] || 0) + xp;
  for (const k of Object.keys(d.days)) if (now - new Date(`${k}T12:00`).getTime() > 21 * DAY) delete d.days[k]; // keep three weeks
  out.xp += xp;
  const last = d.log[0];
  // a run of the same small action (cards) shows as one line
  if (last && last.kind === kind && kind === "card" && now - last.at < 30 * 60000) { last.xp += xp; last.at = now; last.times = (last.times || 1) + 1; }
  else d.log.unshift({ at: now, kind, xp, note: String(note).slice(0, 90) });
  d.log.length = Math.min(d.log.length, 60);
}

/** Records the day's streak; gives the first-study-of-the-day XP and any streak milestone bonus. */
export function studiedToday(d, streak, now = Date.now()) {
  const out = award(d, "day", {}, now);
  if (streak > (d.counts.bestStreak || 0)) d.counts.bestStreak = streak;
  const bonus = STREAK_BONUS[streak];
  if (bonus && out.xp > 0) {
    const more = award(d, "streak", { xp: bonus, note: `${streak}-day streak bonus`, count: 0 }, now);
    return { xp: out.xp + more.xp, levelUp: more.levelUp || out.levelUp, badges: [...out.badges, ...more.badges], challenges: [...out.challenges, ...more.challenges] };
  }
  // the bestStreak badges are checked on the next award; check them now too
  const late = award(d, "streak", { xp: 0, count: 0 }, now);
  return { ...out, badges: [...out.badges, ...late.badges] };
}

/** XP earned on each of the last n days, oldest first: [{ day, xp }]. */
export function recentDays(d, n = 7, now = Date.now()) {
  return Array.from({ length: n }, (_, i) => { const day = dayOf(now - (n - 1 - i) * DAY); return { day, xp: d.days?.[day] || 0 }; });
}
