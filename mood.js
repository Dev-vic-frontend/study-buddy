// Daily check-in: "How are you feeling about studying today?" The answer shapes today's
// session: how long it is, what to do first, how Amara talks and how the tutor teaches.
// Saved on this device only (localStorage "sb-mood"); it's personal and isn't synced.

export const KEY = "sb-mood";
export const MOODS = [
  { id: "motivated", short: "Motivated", label: "I'm motivated!" },
  { id: "tired", short: "Tired", label: "I'm tired." },
  { id: "confused", short: "Confused", label: "I'm confused." },
  { id: "stressed", short: "Stressed about exams", label: "I'm stressed about exams." },
  { id: "lost", short: "Not sure where to start", label: "I don't know where to start." },
];

const today = (d = new Date()) => d.toLocaleDateString("en-CA");

export function load(store = globalThis.localStorage) {
  try { const d = JSON.parse(store.getItem(KEY)); if (d && typeof d === "object") return { day: d.day || "", mood: d.mood || "", hidden: d.hidden || "", hist: Array.isArray(d.hist) ? d.hist : [] }; } catch { /* fall through */ }
  return { day: "", mood: "", hidden: "", hist: [] };
}
/** Today's mood, or "" if the student hasn't checked in today. */
export function todayMood(store, now = new Date()) {
  const d = load(store);
  return d.day === today(now) && MOODS.some((m) => m.id === d.mood) ? d.mood : "";
}
export function setMood(mood, store = globalThis.localStorage, now = new Date()) {
  const d = load(store), day = today(now);
  d.hist = [{ day, mood }, ...d.hist.filter((h) => h.day !== day)].slice(0, 60);
  d.day = day; d.mood = mood; d.hidden = "";
  try { store.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
}
/** Asked once a day; "skipped" counts as answered so it doesn't keep popping up. */
export function skip(store = globalThis.localStorage, now = new Date()) {
  const d = load(store);
  d.day = today(now); d.mood = "skipped";
  try { store.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
}
export const askedToday = (store, now = new Date()) => load(store).day === today(now);

/**
 * Today's session for a mood. info: { hasSet, due, examIn, weak } (weak: a topic the tutor remembers, or "").
 * Returns { title, minutes, note, steps: [{ label, go }], amara: { text, face }, tutorStyle }.
 * go is one of: upload, cards, summary, quiz, exam, plan, tutor:<style>[|question].
 */
export function plan(mood, info = {}) {
  const { hasSet = false, due = 0, examIn = null, weak = "" } = info;
  const upload = { label: "Upload your notes", go: "upload" };
  const cards = (n) => ({ label: due ? `Review ${Math.min(due, n)} flashcard${Math.min(due, n) === 1 ? "" : "s"}` : "Flip through your flashcards", go: "cards" });
  const examSoon = examIn != null && examIn >= 0 && examIn <= 14;
  const weakStep = weak ? { label: `Go over what you found hard: ${weak.length > 48 ? weak.slice(0, 46).replace(/\s+\S*$/, "") + "…" : weak}`, go: `tutor:patient|Help me with this. I found it hard before: ${weak}` } : null;
  const s = (...xs) => xs.filter(Boolean);
  switch (mood) {
    case "motivated":
      return {
        title: "Let's make the most of it", minutes: 45, tutorStyle: "examiner",
        note: "You've got energy today, so this session stretches you a little.",
        steps: hasSet ? s(due && cards(20), { label: "Take a timed practice exam", go: "exam" }, { label: "Let the Strict examiner test you", go: "tutor:examiner|Test me on the hardest part of this document." }) : [upload],
        amara: { text: "Love that energy! Let's use it. I've lined up a proper session for you: cards, then a practice exam.", face: "cheer" },
      };
    case "tired":
      return {
        title: "A short, gentle session", minutes: 10, tutorStyle: "patient",
        note: "Ten easy minutes still count. Stop when the timer's up, and get some rest.",
        steps: hasSet ? s(cards(5), { label: "Read your 1-page summary", go: "summary" }) : [upload],
        amara: { text: "Thanks for being honest. Let's keep it light today: ten minutes, five cards, then rest. Showing up tired still counts.", face: "care" },
      };
    case "confused":
      return {
        title: "Let's clear things up", minutes: 20, tutorStyle: "simplifier",
        note: "Confusion is the step right before understanding. We'll go slower and simpler.",
        steps: hasSet ? s({ label: "Ask the Simplifier to explain it in everyday words", go: "tutor:simplifier|Explain the main idea of this document in everyday words, with a simple comparison." }, weakStep, { label: "Read your 1-page summary", go: "summary" }) : [upload],
        amara: { text: "That's okay, everyone gets stuck. Let's untangle it together. Start by asking the Simplifier, it explains things in plain words.", face: "care" },
      };
    case "stressed":
      return {
        title: "One small step at a time", minutes: 15, tutorStyle: "patient",
        note: "Before you start: breathe in for 4 seconds, out for 6. Do it three times. Then just one small task.",
        steps: hasSet ? s(cards(8), examSoon ? { label: "Check your study plan", go: "plan" } : { label: "Make a calm study plan", go: "plan" }, weakStep) : [upload],
        amara: { text: examSoon ? `Your exam is close, and feeling stressed means you care. Let's breathe first, then do one small task. Small wins add up.` : "Exams can feel huge. Let's shrink them. Breathe out slowly, then just one small task. You don't have to do it all today.", face: "care" },
      };
    case "lost":
    default: {
      const first = !hasSet ? upload : due ? cards(10) : { label: "Read your 1-page summary", go: "summary" };
      return {
        title: "Here's where to start", minutes: 15, tutorStyle: "friend",
        note: "Just do the first step. The next one will feel easier.",
        steps: hasSet ? [first, { label: "Then take the quiz", go: "quiz" }] : [first],
        amara: { text: hasSet ? "No problem, I'll choose for you. Do just the first step on the list. That's all for now." : "Let's start simple: upload your lecture notes or a chapter, and I'll turn them into something you can revise.", face: "remind" },
      };
    }
  }
}
