// Buddy: Study Buddy's study partner. A small hovering robot with a glass screen
// face and the Study Buddy book on its chest, living in the corner of the app. It says
// hello, cheers finished work, picks students up after a low score, gives gentle
// reminders and marks milestones. Calm by design: one short message at a time, one tap mutes it.

const QUIET = "sb-buddy-quiet";
const SEEN = "sb-buddy-seen"; // { day, welcomed, reminded, streakNudge }
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const today = () => new Date().toLocaleDateString("en-CA");

/** The robot as SVG markup. Moods are CSS classes on a parent: m-wave, m-cheer, m-care, m-remind.
    id: a short prefix that keeps its gradients separate when Buddy appears twice on a page. */
export function art(id = "bd") {
  const ink = "#0d4a3f", glow = "#8ff5d2";
  return `<svg class="bd-art" viewBox="0 0 120 140" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f3efe2"/><stop offset="1" stop-color="#d9d2bb"/></linearGradient>
    <linearGradient id="${id}-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".10"/><stop offset=".25" stop-color="#000" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient>
    <linearGradient id="${id}-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14594c"/><stop offset="1" stop-color="#041f1a"/></linearGradient>
    <radialGradient id="${id}-pod" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#2a8a76"/><stop offset="1" stop-color="${ink}"/></radialGradient>
    <radialGradient id="${id}-bulb" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff6c9"/><stop offset=".5" stop-color="#ffd75e"/><stop offset="1" stop-color="#e0a800"/></radialGradient>
    <filter id="${id}-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <ellipse class="bd-shadow" cx="60" cy="134" rx="24" ry="3.6"/>
  <ellipse class="bd-jet" cx="60" cy="129" rx="15" ry="2.6" fill="${glow}"/>
  <g class="bd-body">
    <g class="bd-arm bd-arm-l"><path d="M33 93 22 110" stroke="${ink}" stroke-width="11" stroke-linecap="round"/><path d="M33 93 22 110" stroke="url(#${id}-shell)" stroke-width="6.5" stroke-linecap="round"/><circle cx="21" cy="111.5" r="6.5" fill="url(#${id}-pod)"/></g>
    <g class="bd-arm bd-arm-r"><path d="M87 93 98 110" stroke="${ink}" stroke-width="11" stroke-linecap="round"/><path d="M87 93 98 110" stroke="url(#${id}-shell)" stroke-width="6.5" stroke-linecap="round"/><circle cx="99" cy="111.5" r="6.5" fill="url(#${id}-pod)"/></g>
    <rect x="31" y="84" width="58" height="42" rx="19" fill="url(#${id}-shell)" stroke="${ink}" stroke-width="2.4"/>
    <rect x="31" y="84" width="58" height="42" rx="19" fill="url(#${id}-side)"/>
    <path d="M40 90c6-3 14-4 22-3" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9" fill="none"/>
    <g transform="translate(49 94) scale(.34)"><rect width="64" height="64" rx="15" fill="${ink}"/><path d="M30 22.6C25.5 19.5 19.8 18.1 14 18.5v25.2c5.8-.4 11.5 1 16 4.1z" fill="#fbf8ea"/><path d="M34 22.6c4.5-3.1 10.2-4.5 16-4.1v25.2c-5.8-.4-11.5 1-16 4.1z" fill="#fbf8ea"/><path d="M40 20.3l7-1.5V32l-3.5-2.6L40 32z" fill="#ffd75e"/></g>
    <rect x="51" y="78" width="18" height="9" rx="3" fill="#cfc8b0" stroke="${ink}" stroke-width="2"/>
    <g class="bd-ribbon"><rect x="57.5" y="11" width="5" height="12" rx="2" fill="#cfc8b0" stroke="${ink}" stroke-width="2"/><circle class="bd-bulb" cx="60" cy="8.5" r="5.5" fill="url(#${id}-bulb)" stroke="${ink}" stroke-width="2"/></g>
    <circle cx="19" cy="50" r="8" fill="url(#${id}-pod)" stroke="${ink}" stroke-width="2"/><circle cx="101" cy="50" r="8" fill="url(#${id}-pod)" stroke="${ink}" stroke-width="2"/>
    <rect x="21" y="20" width="78" height="60" rx="25" fill="url(#${id}-shell)" stroke="${ink}" stroke-width="2.4"/>
    <rect x="21" y="20" width="78" height="60" rx="25" fill="url(#${id}-side)"/>
    <ellipse cx="42" cy="26.5" rx="13" ry="3.6" fill="#fff" opacity=".95" transform="rotate(-8 42 26.5)"/>
    <rect x="30" y="31" width="60" height="39" rx="16" fill="url(#${id}-glass)" stroke="${ink}" stroke-width="2"/>
    <path d="M35 39c2-4 6-5.5 12-5.5h14l-3 4H48c-6 0-9 1.5-13 5.5z" fill="#fff" opacity=".13"/>
    <g class="bd-face" filter="url(#${id}-glow)">
      <path class="bd-brows" d="M41.5 39.5l9.5-2.5M78.5 39.5L69 37" stroke="${glow}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <g class="bd-eyes"><rect x="41.5" y="41" width="9.5" height="14" rx="4.75" fill="${glow}"/><rect x="69" y="41" width="9.5" height="14" rx="4.75" fill="${glow}"/></g>
      <g class="bd-happy-eyes"><path d="M41.5 50c3-6.5 6.5-6.5 9.5 0M69 50c3-6.5 6.5-6.5 9.5 0" stroke="${glow}" stroke-width="3" stroke-linecap="round" fill="none"/></g>
      <path class="bd-mouth bd-m-smile" d="M52 60c5 4.5 11 4.5 16 0" stroke="${glow}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <path class="bd-mouth bd-m-open" d="M51 58.5c5 9 13 9 18 0z" fill="${glow}"/>
      <path class="bd-mouth bd-m-soft" d="M54 61.5c4 2 8 2 12 0" stroke="${glow}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <rect class="bd-mouth bd-m-o" x="57" y="58" width="6" height="6.5" rx="3" fill="${glow}"/>
    </g>
    <g class="bd-spark"><path d="M12 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M106 22l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"/><circle cx="98" cy="8" r="2.4"/></g>
    <g class="bd-heart"><path d="M102 14c-2.5-4-9-2.5-8 2.5.6 3 4.4 5.6 8 8.2 3.6-2.6 7.4-5.2 8-8.2 1-5-5.5-6.5-8-2.5z" fill="#ff7048" stroke="${ink}" stroke-width="1.6"/></g>
    <g class="bd-clock"><circle cx="103" cy="14" r="9" fill="#fffdf3" stroke="${ink}" stroke-width="2.4"/><path d="M103 9v5l3 2.5" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>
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
      <button type="button" class="bd-btn" aria-label="Buddy, your study partner. Tap for a tip.">${art("bda")}</button>`;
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
