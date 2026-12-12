// Buddy: Study Buddy's study partner. An open book with reading glasses and a
// bookmark-ribbon tail that lives in the corner of the app. It says hello, cheers
// finished work, picks students up after a low score, gives gentle reminders and
// marks milestones. Calm by design: one short message at a time, and one tap mutes it.

const QUIET = "sb-buddy-quiet";
const SEEN = "sb-buddy-seen"; // { day, welcomed, reminded, streakNudge }
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const today = () => new Date().toLocaleDateString("en-CA");

/** The character as SVG markup. Moods are CSS classes on a parent: m-wave, m-cheer, m-care, m-remind. */
export function art() {
  const ink = "#0d4a3f";
  return `<svg class="bd-art" viewBox="0 0 120 132" aria-hidden="true" focusable="false">
  <ellipse class="bd-shadow" cx="60" cy="125" rx="30" ry="4.5"/>
  <g class="bd-body">
    <g class="bd-ribbon"><path d="M67 97h10v24l-5-5-5 5z" fill="#ffd75e" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/></g>
    <path d="M60 30C47 21 30 18 12 20v76c18-2 35 1 48 10 13-9 30-12 48-10V20c-18-2-35 1-48 10z" fill="${ink}"/>
    <path d="M58 31C46 24 31 22 17 23v67c14-1 29 2 41 9z" fill="#fffdf3" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M62 31c12-7 27-9 41-8v67c-14-1-29 2-41 9z" fill="#fffdf3" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M24 84c9-.6 18 .8 27 4.5M69 88.5c9-3.7 18-5.1 27-4.5" stroke="#e4dfc8" stroke-width="2" stroke-linecap="round" fill="none"/>
    <g class="bd-arm bd-arm-l"><path d="M15 64c-8-1-11-7-10-13" stroke="${ink}" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="5" cy="50" r="4.2" fill="${ink}"/></g>
    <g class="bd-arm bd-arm-r"><path d="M105 64c8-1 11-7 10-13" stroke="${ink}" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="115" cy="50" r="4.2" fill="${ink}"/></g>
    <g class="bd-face">
      <path class="bd-brows" d="M32 41c4-3 9-4 14-3M74 38c5-1 10 0 14 3" stroke="${ink}" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <circle cx="39" cy="55" r="10.5" fill="#fff" stroke="${ink}" stroke-width="2.4"/>
      <circle cx="81" cy="55" r="10.5" fill="#fff" stroke="${ink}" stroke-width="2.4"/>
      <path d="M49.5 53.5c7-4 14-4 21 0" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <g class="bd-eyes"><ellipse cx="40" cy="56" rx="3.3" ry="4.3" fill="#1d1c18"/><ellipse cx="80" cy="56" rx="3.3" ry="4.3" fill="#1d1c18"/><circle cx="41.3" cy="54.3" r="1.2" fill="#fff"/><circle cx="81.3" cy="54.3" r="1.2" fill="#fff"/></g>
      <g class="bd-happy-eyes"><path d="M35 57c3-4 7-4 10 0M75 57c3-4 7-4 10 0" stroke="#1d1c18" stroke-width="2.6" stroke-linecap="round" fill="none"/></g>
      <circle cx="28" cy="71" r="5" fill="#ff7048" opacity=".3"/><circle cx="92" cy="71" r="5" fill="#ff7048" opacity=".3"/>
      <path class="bd-mouth bd-m-smile" d="M52 71c5 5.5 11 5.5 16 0" stroke="#1d1c18" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <path class="bd-mouth bd-m-open" d="M50 69.5c6 11 14 11 20 0z" fill="#1d1c18" stroke="#1d1c18" stroke-width="2" stroke-linejoin="round"/>
      <path class="bd-mouth bd-m-soft" d="M54 73c4 2.2 8 2.2 12 0" stroke="#1d1c18" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <ellipse class="bd-mouth bd-m-o" cx="60" cy="73" rx="3.6" ry="4.2" fill="#1d1c18"/>
    </g>
    <g class="bd-spark"><path d="M14 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M104 6l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"/><circle cx="96" cy="26" r="2.4"/></g>
    <g class="bd-heart"><path d="M100 18c-2.5-4-9-2.5-8 2.5.6 3 4.4 5.6 8 8.2 3.6-2.6 7.4-5.2 8-8.2 1-5-5.5-6.5-8-2.5z" fill="#ff7048"/></g>
    <g class="bd-clock"><circle cx="102" cy="16" r="9" fill="#fffdf3" stroke="${ink}" stroke-width="2.4"/><path d="M102 11v5l3 2.5" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>
  </g>
</svg>`;
}

function seen() {
  try {
    const s = JSON.parse(localStorage.getItem(SEEN));
    return s && s.day === today() ? s : { day: today() };
  } catch { return { day: today() }; }
}
function mark(key) {
  const s = seen(); s[key] = true;
  try { localStorage.setItem(SEEN, JSON.stringify(s)); } catch { /* private mode */ }
}

class Buddy {
  constructor() { this.root = null; this.timer = 0; this.moodTimer = 0; this.fallback = null; }

  /** Puts Buddy in the corner. fallback(text) shows a plain toast when messages are muted. */
  mount({ fallback } = {}) {
    if (this.root) return;
    this.fallback = fallback;
    const root = document.createElement("div");
    root.className = "buddy m-idle";
    root.innerHTML = `
      <div class="bd-bubble" role="status" aria-live="polite" hidden>
        <button type="button" class="bd-x" aria-label="Close message">&times;</button>
        <b class="bd-name">Buddy</b>
        <p class="bd-text"></p>
        <div class="bd-acts"></div>
        <button type="button" class="bd-quiet"></button>
      </div>
      <button type="button" class="bd-btn" aria-label="Buddy, your study partner. Tap for a tip.">${art()}</button>`;
    document.body.append(root);
    this.root = root;
    this.bubble = root.querySelector(".bd-bubble");
    root.querySelector(".bd-x").addEventListener("click", () => this.hide());
    // Don't close a message while someone is reading it.
    this.bubble.addEventListener("pointerenter", () => clearTimeout(this.timer));
    this.bubble.addEventListener("pointerleave", () => { if (this.ms && !this.bubble.hidden) this.timer = setTimeout(() => this.hide(), 4000); });
    root.querySelector(".bd-btn").addEventListener("click", () => {
      if (!this.bubble.hidden) return this.hide();
      this.onTap?.();
    });
    root.querySelector(".bd-quiet").addEventListener("click", () => {
      this.setQuiet(!this.quiet);
      this.say(this.quiet ? "Okay, I'll stay quiet. Tap me any time you want a tip." : "I'm back. I'll keep my messages short.", { mood: "wave", force: true, ms: 4000 });
    });
    this.blink();
  }

  get quiet() { try { return localStorage.getItem(QUIET) === "1"; } catch { return false; } }
  setQuiet(on) { try { on ? localStorage.setItem(QUIET, "1") : localStorage.removeItem(QUIET); } catch { /* ignore */ } }

  mood(name, ms = 2600) {
    if (!this.root) return;
    clearTimeout(this.moodTimer);
    this.root.className = `buddy m-${name}${this.bubble.hidden ? "" : " talking"}`;
    if (name !== "idle") this.moodTimer = setTimeout(() => this.mood("idle"), ms);
  }

  /** Shows one short message. force: show it even when messages are muted (the student asked). */
  say(text, { mood = "wave", ms = 7000, actions = [], force = false } = {}) {
    if (!this.root) return;
    if (this.quiet && !force) { this.mood(mood); this.fallback?.(text); return; }
    // Two moments at once (a streak and a quiz score): give the first a few seconds before the next.
    const wait = (this.busyUntil || 0) - Date.now();
    if (wait > 0 && !force) {
      this.busyUntil += 4500;
      setTimeout(() => this.show(text, mood, ms, actions), wait);
      return;
    }
    this.busyUntil = Date.now() + 4500;
    this.show(text, mood, ms, actions);
  }

  show(text, mood, ms, actions) {
    clearTimeout(this.timer);
    this.root.querySelector(".bd-text").textContent = text;
    const acts = this.root.querySelector(".bd-acts");
    acts.replaceChildren(...actions.map((a) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-sm"; b.textContent = a.label;
      b.addEventListener("click", () => { this.hide(); a.run(); });
      return b;
    }));
    acts.hidden = !actions.length;
    this.root.querySelector(".bd-quiet").textContent = this.quiet ? "Turn my messages back on" : "Mute Buddy";
    this.bubble.hidden = false;
    this.root.classList.add("talking");
    this.mood(mood, Math.min(ms, 3200));
    if (actions.length) ms = Math.max(ms, 15000); // time to read it and tap the button
    this.ms = ms;
    if (ms) this.timer = setTimeout(() => this.hide(), ms);
  }

  hide() {
    if (!this.root) return;
    clearTimeout(this.timer);
    this.bubble.hidden = true;
    this.root.classList.remove("talking");
  }

  blink() {
    if (reduced()) return;
    const next = () => setTimeout(() => {
      this.root?.classList.add("blink");
      setTimeout(() => { this.root?.classList.remove("blink"); next(); }, 160);
    }, 2800 + Math.random() * 3200);
    next();
  }

  /* ---------- what Buddy says, and when ---------- */

  /** Once a day, when the app opens. info: { streak, due, examIn, hasSet, studiedToday } */
  welcome(info) {
    const s = seen();
    const h = new Date().getHours();
    if (!s.welcomed) {
      mark("welcomed");
      const hi = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
      let text;
      if (!info.hasSet) text = `${hi}! I'm Buddy, your study partner. Upload your notes and I'll help you turn them into something you can actually revise.`;
      else if (info.examIn != null && info.examIn >= 0 && info.examIn <= 7) text = `${hi}. Your exam is ${info.examIn === 0 ? "today. You've prepared for this. Read your 1-page sheet once more and go well" : info.examIn === 1 ? "tomorrow. A light review today, then a good night's sleep" : `in ${info.examIn} days. A practice exam today will show you exactly what to revise`}.`;
      else if (info.due > 0) text = `${hi}. You have ${info.due} flashcard${info.due === 1 ? "" : "s"} to review today. Ten minutes now saves an hour of cramming later.`;
      else if (info.streak > 1) text = `${hi}. Day ${info.streak + (info.studiedToday ? 0 : 1)} of your streak is waiting. Pick up where you left off.`;
      else text = `${hi}. Good to see you. What are we studying today?`;
      const actions = info.hasSet && info.due > 0 ? [{ label: "Review cards", run: () => this.onAction?.("cards") }] : [];
      return this.say(text, { mood: "wave", actions, ms: 9000 });
    }
    // Later visits the same day: a gentle nudge in the evening if the streak is at risk.
    if (info.streak > 0 && !info.studiedToday && h >= 18 && !s.streakNudge) {
      mark("streakNudge");
      this.say(`Your ${info.streak}-day streak ends at midnight. One short quiz keeps it going.`, { mood: "remind", ms: 9000,
        actions: info.hasSet ? [{ label: "Quick quiz", run: () => this.onAction?.("quiz") }] : [] });
    }
  }

  /** The first study of the day. */
  streak(count) {
    const big = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
    if (big.includes(count)) {
      this.onCelebrate?.();
      return this.say(count === 3 ? "3 days in a row! This is how habits start." : count === 7 ? "A full week, every day! Consistency beats cramming every time."
        : count >= 30 ? `${count} days in a row. That's discipline most people never build. Proud of you.` : `${count} days in a row! You're making this a habit.`, { mood: "cheer", ms: 8000 });
    }
    this.say(count > 1 ? `Day ${count} of your streak. Nice, keep it going.` : "Day 1 of your study streak. Every streak starts here.", { mood: "wave", ms: 5000 });
  }

  /** A finished quiz or practice exam. kind: "quiz" | "exam", wrong: questions missed. */
  result(pct, { kind = "quiz", wrong = 0 } = {}) {
    const what = kind === "exam" ? "practice exam" : "quiz";
    if (pct === 100) return this.say(`100% on the ${what}. Every single one. You know this inside out.`, { mood: "cheer", ms: 8000 });
    if (pct >= 80) return this.say(`${pct}% on the ${what}! That's real understanding. Come back in a few days to lock it in.`, { mood: "cheer", ms: 8000 });
    if (pct >= 50) return this.say(`${pct}% is a solid base. ${wrong ? `Go over the ${wrong} you missed while they're fresh.` : "Review the ones you missed while they're fresh."}`, { mood: "wave", ms: 8000 });
    this.say(kind === "exam"
      ? `That was a tough one, and that's okay. Every mistake here is one you won't make in the real exam. Look at your weak topics, then try again tomorrow.`
      : `Not your best score, and that's fine. Mistakes are how you learn. Try the flashcards on what you missed, then retake the ${what}.`,
    { mood: "care", ms: 10000, actions: kind === "quiz" ? [{ label: "Go to flashcards", run: () => this.onAction?.("cards") }] : [] });
  }

  /** Other things worth celebrating (the caller adds any confetti). */
  done(what, n) {
    const lines = {
      deck: "That's every card due today. Your memory will thank you tomorrow.",
      plan: "Every task in your study plan is done. You're ready. Go and show them.",
      mastered: `You've learned all ${n} cards in this set. That's a milestone.`,
    };
    this.say(lines[what], { mood: "cheer", ms: 8000 });
  }

  /** Tapping Buddy: something useful right now, or a study tip. */
  tip(info = {}) {
    if (info.due > 0) return this.say(`You have ${info.due} flashcard${info.due === 1 ? "" : "s"} due today. A few minutes now is worth it.`, { mood: "wave", force: true, actions: [{ label: "Review cards", run: () => this.onAction?.("cards") }] });
    const tips = [
      "Test yourself before you feel ready. Trying to remember beats reading it again.",
      "Short sessions every day beat one long night before the exam.",
      "Explain a topic out loud as if you're teaching a friend. The gaps show up fast.",
      "Stuck on a sentence? Highlight it in the summary and tap Explain this.",
      "Sleep is part of studying. Your brain files away what you learned overnight.",
      "Got a past paper? Upload it under Past Qs and see which topics keep coming up.",
      "Mix your topics when you practise. It feels harder, and that's why it works.",
    ];
    this.tipAt = ((this.tipAt ?? Math.floor(Math.random() * tips.length)) + 1) % tips.length;
    this.say(tips[this.tipAt], { mood: "wave", force: true, ms: 8000 });
  }
}

export const buddy = new Buddy();
