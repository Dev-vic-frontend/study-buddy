// Nora (or Kai, for students who choose the male voice): Study Buddy's study mentor (the code calls
// the mentor "buddy"). A friendly professional who lives in the corner of the app and speaks aloud.
// She welcomes students, cheers finished work, picks them up after a low score,
// gives gentle reminders and marks milestones. Calm by design: one short message at
// a time, and one tap turns off her voice or her messages.

import { devicePitch, fish, fetchVoice, getGender, pickDeviceVoice, playVoice, setGender } from "./amara-voice.js";

export const NAME = "Nora"; // the default mentor; use mentor().name for the one the student has
const VOICE = "sb-buddy-voice"; // "off" turns her voice off
const QUIET = "sb-buddy-quiet";
const SEEN = "sb-buddy-seen"; // { day, welcomed, reminded, streakNudge }
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const today = () => new Date().toLocaleDateString("en-CA");

/** The two mentors. Students who choose the male voice get Kai; everyone else gets Nora. */
export const MENTORS = {
  female: { name: "Nora", she: "she", her: "her", hers: "her" },
  male: { name: "Kai", she: "he", her: "him", hers: "his" },
};
/** The mentor the student has now: { name, she, her, hers }. */
export const mentor = () => MENTORS[getGender()];

/** Each mentor's portrait (a cropped photo, kept small for phones). */
export const PHOTOS = { female: "/images/mentor-nora.jpg", male: "/images/mentor-kai.jpg" };
let clips = 0;

/** The mentor as SVG markup (who: "female" for Nora, "male" for Kai; the student's choice if left out):
    a round portrait. Moods are CSS classes on a parent (m-wave, m-cheer, m-care, m-remind: a tilt, a little
    jump, a heart, a clock), and "speaking" shows a glowing ring and moving sound bars while the voice plays. */
export function art(who = getGender()) {
  const id = `bd-clip-${++clips}`, ink = "#101c2c";
  const bars = [0, 1, 2, 3, 4].map((k) => `<rect class="bd-bar" x="${57 + k * 6}" y="131" width="3.2" height="10" rx="1.6" fill="#fff" style="animation-delay:${[0, .18, .36, .1, .27][k]}s"/>`).join("");
  return `<svg class="bd-art bd-photo" viewBox="0 0 140 150" aria-hidden="true" focusable="false">
  <defs><clipPath id="${id}"><circle cx="70" cy="74" r="58"/></clipPath></defs>
  <ellipse class="bd-shadow" cx="70" cy="146" rx="40" ry="3.5"/>
  <g class="bd-body">
    <g class="bd-head">
      <circle class="bd-ring" cx="70" cy="74" r="65" fill="none" stroke="#b89a63" stroke-width="4"/>
      <circle cx="70" cy="74" r="61" fill="#f5f2ea" stroke="${ink}" stroke-width="3.5"/>
      <image href="${PHOTOS[who === "male" ? "male" : "female"]}" x="12" y="16" width="116" height="116" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>
    </g>
    <g class="bd-wave"><rect x="50" y="127" width="40" height="18" rx="9" fill="${ink}" stroke="#b89a63" stroke-width="1.5"/>${bars}</g>
    <g class="bd-spark"><path d="M14 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M126 30l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"/><circle cx="116" cy="10" r="2.4"/></g>
    <g class="bd-heart"><path d="M122 16c-2.5-4-9-2.5-8 2.5.6 3 4.4 5.6 8 8.2 3.6-2.6 7.4-5.2 8-8.2 1-5-5.5-6.5-8-2.5z" fill="#ff7048" stroke="${ink}" stroke-width="1.4"/></g>
    <g class="bd-clock"><circle cx="18" cy="22" r="9" fill="#fffdf3" stroke="${ink}" stroke-width="2.4"/><path d="M18 17v5l3 2.5" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>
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

  /** Puts Nora in the corner. fallback(text) shows a plain toast when messages are muted. */
  mount({ fallback } = {}) {
    if (this.root) return;
    this.fallback = fallback;
    const root = document.createElement("div");
    root.className = "buddy m-idle";
    root.innerHTML = `
      <div class="bd-bubble" role="status" aria-live="polite" hidden>
        <button type="button" class="bd-x" aria-label="Close message">&times;</button>
        <b class="bd-name">${mentor().name}</b>
        <p class="bd-text"></p>
        <div class="bd-acts"></div>
        <div class="bd-foot"><button type="button" class="bd-listen">Listen</button><button type="button" class="bd-voice"></button><button type="button" class="bd-gender"></button><button type="button" class="bd-quiet"></button></div>
      </div>
      <button type="button" class="bd-btn" aria-label="${mentor().name}, your study mentor. Tap for a tip.">${art()}</button>`;
    document.body.append(root);
    this.root = root;
    this.bubble = root.querySelector(".bd-bubble");
    root.querySelector(".bd-x").addEventListener("click", () => this.hide());
    // Escape closes a message, unless a dialog is open (Escape belongs to the dialog then).
    addEventListener("keydown", (e) => { if (e.key === "Escape" && !this.bubble.hidden && !document.querySelector("dialog[open]")) this.hide(); });
    // Don't close a message while someone is reading it.
    this.bubble.addEventListener("pointerenter", () => clearTimeout(this.timer));
    this.bubble.addEventListener("pointerleave", () => { if (this.ms && !this.bubble.hidden) this.timer = setTimeout(() => this.hide(), 4000); });
    root.querySelector(".bd-btn").addEventListener("click", () => {
      if (!this.bubble.hidden) return this.hide();
      this.onTap?.();
    });
    root.querySelector(".bd-listen").addEventListener("click", () => this.speak(this.root.querySelector(".bd-text").textContent, true));
    root.querySelector(".bd-voice").addEventListener("click", () => {
      this.setVoice(!this.voiceOn);
      this.footer();
      if (this.voiceOn) this.speak("My voice is back on.", true); else this.stopVoice();
    });
    root.querySelector(".bd-gender").addEventListener("click", () => {
      setGender(getGender() === "male" ? "female" : "male"); // swaps the mentor too (see swap())
      const hi = getGender() === "male" ? "Hi, I'm Kai. I'll be your study mentor from now on." : "Hi, I'm Nora. I'll be your study mentor from now on.";
      this.show(hi, "wave", 6000, []);
    });
    root.querySelector(".bd-quiet").addEventListener("click", () => {
      this.setQuiet(!this.quiet);
      if (this.quiet) this.stopVoice();
      this.say(this.quiet ? "Okay, I'll stay quiet. Tap me any time you want a tip." : "I'm back. I'll keep my messages short.", { mood: "wave", force: true, ms: 4000 });
    });
    addEventListener("sb-voice-gender", () => this.swap()); // the student chose the other voice
    this.blink();
    if (this.early) { const [t, o] = this.early; this.early = null; setTimeout(() => this.say(t, o), 1400); }
  }

  /** The other mentor takes over: new face, name and voice, same place and settings. */
  swap() {
    if (!this.root) return;
    this.stopVoice();
    const btn = this.root.querySelector(".bd-btn");
    btn.innerHTML = art();
    btn.setAttribute("aria-label", `${mentor().name}, your study mentor. Tap for a tip.`);
    this.root.querySelector(".bd-name").textContent = mentor().name;
    this.footer();
  }

  get voiceOn() { try { return localStorage.getItem(VOICE) !== "off"; } catch { return true; } }
  setVoice(on) { try { on ? localStorage.removeItem(VOICE) : localStorage.setItem(VOICE, "off"); } catch { /* ignore */ } }
  footer() {
    this.root.querySelector(".bd-quiet").textContent = this.quiet ? "Turn my messages back on" : `Mute ${mentor().name}`;
    this.root.querySelector(".bd-voice").textContent = this.voiceOn ? "Voice off" : "Voice on";
    const g = this.root.querySelector(".bd-gender");
    g.textContent = getGender() === "male" ? "Switch to Nora (female voice)" : "Switch to Kai (male voice)";
    g.title = "Choose your mentor: Nora speaks with a female voice, Kai with a male voice";
    this.root.querySelector(".bd-listen").hidden = !fish.on && !("speechSynthesis" in window);
  }

  /* ---------- her voice ---------- */
  /** The device voice to use when Fish Audio isn't available: female or male, as the student chose. */
  pickVoice() { return pickDeviceVoice(getGender()); }
  /** Speaks text in her voice. asked: the student pressed Listen, so speak even if her voice is off. */
  speak(text, asked = false) {
    if (!text || (!fish.on && !("speechSynthesis" in window))) return;
    if (!asked && (!this.voiceOn || this.quiet)) return;
    if (!asked && window.speechSynthesis?.speaking && !this.utter) return; // the app is reading a summary aloud; don't talk over it
    // Browsers only allow sound after the student has tapped or typed on the page. Until then, wait for that.
    if (!asked && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      this.pending = text;
      if (!this.waiting) {
        this.waiting = true;
        const go = () => {
          ["pointerdown", "keydown"].forEach((e) => removeEventListener(e, go, true));
          this.waiting = false;
          const t = this.pending; this.pending = null;
          if (t && !this.bubble.hidden && this.root.querySelector(".bd-text").textContent === t) setTimeout(() => this.speak(t), 50);
        };
        ["pointerdown", "keydown"].forEach((e) => addEventListener(e, go, true));
      }
      return;
    }
    this.stopVoice();
    const gen = this.gen;
    if (fish.on) { // her real voice (Fish Audio); the device voice if that fails
      this.utter = { fish: true };
      fetchVoice(text).then((url) => {
        if (gen !== this.gen) { URL.revokeObjectURL(url); return; }
        this.clip = playVoice(url, { onStart: () => this.root?.classList.add("speaking") });
        return this.clip.done.then(() => {
          if (gen !== this.gen) return;
          this.clip = null; this.utter = null;
          this.root?.classList.remove("speaking");
        });
      }).catch(() => { if (gen === this.gen) { this.utter = null; this.deviceSpeak(text); } });
      return;
    }
    this.deviceSpeak(text);
  }
  /** The device's own speech voice (no internet needed). */
  deviceSpeak(text) {
    if (!("speechSynthesis" in window)) return;
    // One sentence at a time: some browsers cut off a long single utterance part-way.
    const parts = text.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) || [text];
    const v = this.pickVoice();
    let u;
    for (const part of parts) {
      u = new SpeechSynthesisUtterance(part);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
      u.rate = 0.98; u.pitch = devicePitch(getGender(), v);
      u.onstart = () => this.root.classList.add("speaking");
      speechSynthesis.speak(u);
    }
    const last = u;
    last.onend = last.onerror = () => { if (this.utter === last) { this.utter = null; this.root.classList.remove("speaking"); } };
    this.utter = last;
  }
  stopVoice() {
    this.gen = (this.gen || 0) + 1;
    this.clip?.stop();
    this.clip = null;
    if (this.utter && !this.utter.fish && "speechSynthesis" in window) speechSynthesis.cancel();
    this.utter = null;
    this.root?.classList.remove("speaking");
  }

  get quiet() { try { return localStorage.getItem(QUIET) === "1"; } catch { return false; } }
  setQuiet(on) { try { on ? localStorage.setItem(QUIET, "1") : localStorage.removeItem(QUIET); } catch { /* ignore */ } }

  mood(name, ms = 2600) {
    if (!this.root) return;
    clearTimeout(this.moodTimer);
    [...this.root.classList].filter((c) => c.startsWith("m-")).forEach((c) => this.root.classList.remove(c));
    this.root.classList.add(`m-${name}`); // keeps "speaking", "talking" and "blink"
    if (name !== "idle") this.moodTimer = setTimeout(() => this.mood("idle"), ms);
  }

  /** Shows one short message. force: show it even when messages are muted (the student asked). */
  say(text, { mood = "wave", ms = 7000, actions = [], force = false } = {}) {
    if (!this.root) { this.early = [text, { mood, ms, actions, force }]; return; } // shown once she's on the page
    if (this.quiet && !force) { this.mood(mood); this.fallback?.(text); return; }
    // Two moments at once (a streak and a quiz score): give the first a few seconds before the next.
    // A message that is still being spoken is never cut off by the next one.
    const talkTime = (t) => Math.max(4500, t.length * 80);
    const wait = (this.busyUntil || 0) - Date.now();
    if ((wait > 0 || this.utter) && !force) {
      this.busyUntil = Math.max(this.busyUntil || 0, Date.now()) + talkTime(text);
      const later = () => (this.utter ? setTimeout(later, 500) : this.show(text, mood, ms, actions));
      setTimeout(later, Math.max(wait, 0));
      return;
    }
    this.busyUntil = Date.now() + talkTime(text);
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
    this.footer();
    this.bubble.hidden = false;
    this.root.classList.add("talking");
    this.mood(mood, Math.min(ms, 3200));
    if (actions.length) ms = Math.max(ms, 15000); // time to read it and tap the button
    this.speak(text);
    this.ms = ms;
    if (ms) {
      // Close the bubble when its time is up, but let her finish speaking first (at most 30s more).
      const until = Date.now() + ms + 30000;
      const close = () => (this.utter && Date.now() < until ? (this.timer = setTimeout(close, 500)) : this.hide());
      this.timer = setTimeout(close, ms);
    }
  }

  hide() {
    if (!this.root) return;
    clearTimeout(this.timer);
    this.stopVoice();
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
      if (!info.hasSet) text = `${hi}! I'm ${mentor().name}, your study mentor. Upload your notes and I'll help you turn them into something you can actually revise.`;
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

  /** The day's first visit: asks how they're feeling (the check-in card shows the choices). */
  checkIn() {
    mark("welcomed");
    const h = new Date().getHours();
    const hi = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    this.say(`${hi}! How are you feeling about studying today? Pick a mood on your Home page and I'll plan today around it.`, { mood: "wave", ms: 7000 });
  }

  /** Right after a student signs in. */
  signedIn(info) {
    mark("welcomed");
    const h = new Date().getHours();
    const hi = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const next = info.due > 0 ? ` You have ${info.due} flashcard${info.due === 1 ? "" : "s"} to review today.` : info.hasSet ? " Let's pick up where you left off." : " Upload your notes and let's get started.";
    this.say(`${hi}, welcome! I'm ${mentor().name}, and I'll be studying with you.${next}`, { mood: "wave", ms: 9000 });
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
