// Smart flashcard review (spaced repetition, like Anki's SM-2): after each card the student
// says how well they knew it, and the card comes back sooner (hard) or much later (easy).
// Each card's schedule: { due: ms timestamp, ivl: days between reviews, ease, reps, lapses }.

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
export const RATINGS = [
  { id: 1, label: "Again", key: "1" },
  { id: 2, label: "Hard", key: "2" },
  { id: 3, label: "Good", key: "3" },
  { id: 4, label: "Easy", key: "4" },
];
/** A card due again within this time is shown again in the same sitting. */
export const SAME_SESSION = 20 * MIN;

/** The card's next schedule after a rating (1 Again, 2 Hard, 3 Good, 4 Easy). */
export function grade(card, rating, now = Date.now()) {
  const c = { ivl: 0, ease: 2.5, reps: 0, lapses: 0, ...(card || {}) };
  const isNew = !c.reps || c.ivl < 1;
  let ivl;
  let wait;
  if (rating === 1) {
    if (!isNew) c.lapses += 1;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.reps = 0;
    ivl = 0;
    wait = MIN;
  } else if (isNew) {
    // Still learning: hard comes back in 10 minutes, good tomorrow, easy in 4 days.
    ivl = rating === 2 ? 0 : rating === 3 ? 1 : 4;
    wait = rating === 2 ? 10 * MIN : ivl * DAY;
    if (rating === 4) c.ease += 0.15;
    c.reps += rating === 2 ? 0 : 1;
  } else {
    if (rating === 2) { ivl = Math.max(1, c.ivl * 1.2); c.ease = Math.max(1.3, c.ease - 0.15); }
    else if (rating === 3) ivl = Math.max(c.ivl + 1, c.ivl * c.ease);
    else { ivl = Math.max(c.ivl + 2, c.ivl * c.ease * 1.3); c.ease += 0.15; }
    ivl = Math.min(365, Math.round(ivl));
    wait = ivl * DAY;
    c.reps += 1;
  }
  c.ivl = ivl;
  c.ease = Math.round(c.ease * 100) / 100;
  c.due = now + wait;
  return c;
}

/** "1m", "10m", "1d", "3w", "2mo": how long until the card comes back with this rating. */
export function nextLabel(card, rating, now = Date.now()) {
  const ms = grade(card, rating, now).due - now;
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))}m`;
  const d = Math.round(ms / DAY);
  if (d < 1) return `${Math.round(ms / (60 * MIN))}h`;
  if (d < 14) return `${d}d`;
  if (d < 60) return `${Math.round(d / 7)}w`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${Math.round(d / 365)}y`;
}

const endOfToday = (now) => { const d = new Date(now); d.setHours(23, 59, 59, 999); return d.getTime(); };

/** Which cards to study now: cards due today first (most overdue first), then new ones. */
export function dueCards(total, srs = {}, now = Date.now()) {
  const cut = endOfToday(now);
  const due = [];
  const fresh = [];
  for (let k = 0; k < total; k++) {
    const c = srs[k];
    if (!c) fresh.push(k);
    else if (c.due <= cut) due.push(k);
  }
  due.sort((a, b) => srs[a].due - srs[b].due);
  return { due, fresh, queue: [...due, ...fresh] };
}

/** Counts for the home screen. */
export function dueCount(total, srs = {}, now = Date.now()) {
  const { due, fresh } = dueCards(total, srs, now);
  return { due: due.length, fresh: fresh.length };
}

/** When the next card comes up, if none are due today. */
export function nextDue(srs = {}) {
  const times = Object.values(srs).map((c) => c.due).filter(Boolean);
  return times.length ? Math.min(...times) : null;
}

/** Cards learned for now (seen and not due again until at least tomorrow). */
export const learned = (srs = {}) => Object.keys(srs).filter((k) => srs[k].ivl >= 1).map(Number);

/** Older saved sets only had a "mastered" list: treat those as known, due again tomorrow. */
export function fromMastered(mastered = [], now = Date.now()) {
  const srs = {};
  for (const k of mastered) srs[k] = { ivl: 1, ease: 2.5, reps: 1, lapses: 0, due: now + DAY };
  return srs;
}
