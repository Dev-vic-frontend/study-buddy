// Amara: Study Buddy's study mentor (the code calls her "buddy"). A friendly young
// student mentor who lives in the corner of the app and speaks her messages aloud.
// She welcomes students, cheers finished work, picks them up after a low score,
// gives gentle reminders and marks milestones. Calm by design: one short message at
// a time, and one tap turns off her voice or her messages.

import { fish, fetchVoice, getGender, pickDeviceVoice, playVoice, setGender } from "./amara-voice.js";

export const NAME = "Amara";
const VOICE = "sb-buddy-voice"; // "off" turns her voice off
const QUIET = "sb-buddy-quiet";
const SEEN = "sb-buddy-seen"; // { day, welcomed, reminded, streakNudge }
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const today = () => new Date().toLocaleDateString("en-CA");

/** Amara as SVG markup. Moods are CSS classes on a parent: m-wave, m-cheer, m-care, m-remind,
    plus "speaking" while her voice plays. id is kept for callers; the drawing needs no gradients. */
export function art() {
  const skin = "#9a6233", shade = "#7d4b24", hair = "#1f1410", ink = "#0d4a3f", lip = "#5a2a1a", eye = "#2b1a10";
  return `<svg class="bd-art" viewBox="0 0 140 150" aria-hidden="true" focusable="false">
  <ellipse class="bd-shadow" cx="70" cy="147" rx="42" ry="3.5"/>
  <g class="bd-body">
    <path d="M20 150c0-30 19-45 50-45s50 15 50 45z" fill="${ink}"/>
    <path d="M56 106.5 70 129l14-22.5c-4-2-9-2.8-14-2.8s-10 .8-14 2.8z" fill="#fbf8ea"/>
    <path d="M56 106.5 70 129l14-22.5" stroke="#08332b" stroke-width="2" fill="none" stroke-linejoin="round"/>
    <circle cx="70" cy="137" r="1.6" fill="#ffd75e"/><circle cx="70" cy="145" r="1.6" fill="#ffd75e"/>
    <path d="M61 87v16c3 4.5 15 4.5 18 0V87z" fill="${shade}"/>
    <g class="bd-head">
      <circle cx="70" cy="19" r="13" fill="${hair}"/>
      <path d="M38 60c-4-24 13-38 32-38s36 14 32 38c3 8 2 16-3 21H41c-5-5-6-13-3-21z" fill="${hair}"/>
      <ellipse cx="43.5" cy="65" rx="5" ry="7" fill="${shade}"/><ellipse cx="96.5" cy="65" rx="5" ry="7" fill="${shade}"/>
      <circle cx="43.5" cy="74" r="2.3" fill="#ffd75e" stroke="${shade}" stroke-width=".8"/><circle cx="96.5" cy="74" r="2.3" fill="#ffd75e" stroke="${shade}" stroke-width=".8"/>
      <path d="M70 33c18 0 27 13 27 30 0 20-12 33-27 33S43 83 43 63c0-17 9-30 27-30z" fill="${skin}"/>
      <path d="M86 38c7 5 11 14 11 25 0 20-12 33-27 33 11-6 18-18 18-33 0-10-1-18-2-25z" fill="${shade}" opacity=".28"/>
      <path d="M44 57c0-18 12-27 26-27s26 9 26 27c-4-10-12-15-26-15s-22 5-26 15z" fill="${hair}"/>
      <path d="M45.5 48c7-10 42-10 49 0l-1.6 4c-8-9-37.8-9-45.8 0z" fill="#ffd75e" stroke="#c99a1a" stroke-width=".8"/>
      <g class="bd-brows"><path d="M52.5 53.5c4-2.6 8.5-2.8 12.5-1M75 52.5c4-1.8 8.5-1.6 12.5 1" stroke="${hair}" stroke-width="2.6" stroke-linecap="round" fill="none"/></g>
      <g class="bd-brows-care"><path d="M52.5 54c4-.8 8.5-2.6 12.5-4.2M75 49.8c4 1.6 8.5 3.4 12.5 4.2" stroke="${hair}" stroke-width="2.6" stroke-linecap="round" fill="none"/></g>
      <g class="bd-eyes">
        <ellipse cx="59" cy="62.5" rx="5.6" ry="3.9" fill="#fff"/><ellipse cx="81" cy="62.5" rx="5.6" ry="3.9" fill="#fff"/>
        <circle cx="59.6" cy="62.5" r="2.9" fill="${eye}"/><circle cx="81.6" cy="62.5" r="2.9" fill="${eye}"/>
        <circle cx="60.6" cy="61.4" r=".95" fill="#fff"/><circle cx="82.6" cy="61.4" r=".95" fill="#fff"/>
      </g>
      <g class="bd-happy-eyes"><path d="M53.5 63.5c3.5-4.5 7.5-4.5 11 0M75.5 63.5c3.5-4.5 7.5-4.5 11 0" stroke="${eye}" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>
      <g fill="#fff" fill-opacity=".1" stroke="#1d1c18" stroke-width="1.9"><circle cx="59" cy="62.5" r="9"/><circle cx="81" cy="62.5" r="9"/></g>
      <path d="M68 61.5c1.3-1.6 2.7-1.6 4 0M50 61l-6-1.5M90 61l6-1.5" stroke="#1d1c18" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <path d="M70.5 65c-2 6.5-2.6 8.5-.6 9.6 1.6.9 3.3.5 4.4-.4" stroke="${shade}" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <circle cx="51" cy="76" r="5" fill="#ff7048" opacity=".16"/><circle cx="89" cy="76" r="5" fill="#ff7048" opacity=".16"/>
      <path class="bd-mouth bd-m-smile" d="M62 81c5 5 11 5 16 0" stroke="${lip}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <g class="bd-mouth bd-m-open"><path d="M61 79.5c4 9.5 14 9.5 18 0z" fill="${lip}"/><path d="M62.6 80h14.8c-.8 2.4-3.6 3-7.4 3s-6.6-.6-7.4-3z" fill="#fff"/></g>
      <path class="bd-mouth bd-m-soft" d="M64 82c4 2.4 8 2.4 12 0" stroke="${lip}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <ellipse class="bd-mouth bd-m-o" cx="70" cy="82.5" rx="3" ry="3.6" fill="${lip}"/>
      <ellipse class="bd-mouth bd-m-talk" cx="70" cy="82" rx="5" ry="3.2" fill="${lip}"/>
    </g>
    <g class="bd-book"><path d="M24 128l30-6 5 24-30 6z" fill="${ink}" stroke="#08332b" stroke-width="1.6" stroke-linejoin="round"/><path d="M29 129l23-4.6" stroke="#ffd75e" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="49" cy="131" rx="7" ry="5.5" fill="${skin}" stroke="${shade}" stroke-width="1"/></g>
    <g class="bd-arm bd-hand-wave"><path d="M108 132 116 92" stroke="${ink}" stroke-width="13" stroke-linecap="round"/><path d="M110 76c0-6 3-9 7-9s7 3 7 9v8c0 5-3 8-7 8s-7-3-7-8z" fill="${skin}" stroke="${shade}" stroke-width="1.2"/><path d="M110.5 84c-3-1-5-3-5-6" stroke="${shade}" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>
    <g class="bd-arm bd-hand-heart"><path d="M112 136 92 127" stroke="${ink}" stroke-width="13" stroke-linecap="round"/><ellipse cx="85" cy="124" rx="8.5" ry="6.5" fill="${skin}" stroke="${shade}" stroke-width="1.2"/></g>
    <g class="bd-arm bd-hand-point"><path d="M108 134 114 98" stroke="${ink}" stroke-width="13" stroke-linecap="round"/><circle cx="114.5" cy="91" r="6.5" fill="${skin}" stroke="${shade}" stroke-width="1.2"/><rect x="112.2" y="74" width="4.6" height="15" rx="2.3" fill="${skin}" stroke="${shade}" stroke-width="1.2"/></g>
    <g class="bd-spark"><path d="M16 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M122 30l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"/><circle cx="112" cy="12" r="2.4"/></g>
    <g class="bd-heart"><path d="M118 16c-2.5-4-9-2.5-8 2.5.6 3 4.4 5.6 8 8.2 3.6-2.6 7.4-5.2 8-8.2 1-5-5.5-6.5-8-2.5z" fill="#ff7048" stroke="${ink}" stroke-width="1.4"/></g>
    <g class="bd-clock"><circle cx="20" cy="22" r="9" fill="#fffdf3" stroke="${ink}" stroke-width="2.4"/><path d="M20 17v5l3 2.5" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>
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

  /** Puts Amara in the corner. fallback(text) shows a plain toast when messages are muted. */
  mount({ fallback } = {}) {
    if (this.root) return;
    this.fallback = fallback;
    const root = document.createElement("div");
    root.className = "buddy m-idle";
    root.innerHTML = `
      <div class="bd-bubble" role="status" aria-live="polite" hidden>
        <button type="button" class="bd-x" aria-label="Close message">&times;</button>
        <b class="bd-name">${NAME}</b>
        <p class="bd-text"></p>
        <div class="bd-acts"></div>
        <div class="bd-foot"><button type="button" class="bd-listen">Listen</button><button type="button" class="bd-voice"></button><button type="button" class="bd-gender"></button><button type="button" class="bd-quiet"></button></div>
      </div>
      <button type="button" class="bd-btn" aria-label="${NAME}, your study mentor. Tap for a tip.">${art()}</button>`;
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
    root.querySelector(".bd-listen").addEventListener("click", () => this.speak(this.root.querySelector(".bd-text").textContent, true));
    root.querySelector(".bd-voice").addEventListener("click", () => {
      this.setVoice(!this.voiceOn);
      this.footer();
      if (this.voiceOn) this.speak("My voice is back on.", true); else this.stopVoice();
    });
    root.querySelector(".bd-gender").addEventListener("click", () => {
      setGender(getGender() === "male" ? "female" : "male");
      this.footer();
      this.speak(getGender() === "male" ? "Okay, I'll speak with a male voice now." : "Okay, I'll speak with a female voice now.", true);
    });
    root.querySelector(".bd-quiet").addEventListener("click", () => {
      this.setQuiet(!this.quiet);
      if (this.quiet) this.stopVoice();
      this.say(this.quiet ? "Okay, I'll stay quiet. Tap me any time you want a tip." : "I'm back. I'll keep my messages short.", { mood: "wave", force: true, ms: 4000 });
    });
    addEventListener("sb-voice-gender", () => this.footer()); // chosen elsewhere (the voice tutor)
    this.blink();
    if (this.early) { const [t, o] = this.early; this.early = null; setTimeout(() => this.say(t, o), 1400); }
  }

  get voiceOn() { try { return localStorage.getItem(VOICE) !== "off"; } catch { return true; } }
  setVoice(on) { try { on ? localStorage.removeItem(VOICE) : localStorage.setItem(VOICE, "off"); } catch { /* ignore */ } }
  footer() {
    this.root.querySelector(".bd-quiet").textContent = this.quiet ? "Turn my messages back on" : `Mute ${NAME}`;
    this.root.querySelector(".bd-voice").textContent = this.voiceOn ? "Voice off" : "Voice on";
    const g = this.root.querySelector(".bd-gender");
    g.textContent = getGender() === "male" ? "Use female voice" : "Use male voice";
    g.title = "Choose the voice you hear: female or male";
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
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
    u.rate = 0.98; u.pitch = getGender() === "male" ? 1 : 1.05;
    u.onstart = () => this.root.classList.add("speaking");
    u.onend = u.onerror = () => { if (this.utter === u) { this.utter = null; this.root.classList.remove("speaking"); } };
    this.utter = u;
    speechSynthesis.speak(u);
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
    this.footer();
    this.bubble.hidden = false;
    this.root.classList.add("talking");
    this.mood(mood, Math.min(ms, 3200));
    if (actions.length) ms = Math.max(ms, 15000); // time to read it and tap the button
    this.speak(text);
    this.ms = ms;
    if (ms) this.timer = setTimeout(() => this.hide(), ms);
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
      if (!info.hasSet) text = `${hi}! I'm Amara, your study mentor. Upload your notes and I'll help you turn them into something you can actually revise.`;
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
    this.say(`${hi}! How are you feeling about studying today? Pick one at the top, and I'll plan today's session around it.`, { mood: "wave", ms: 9000 });
  }

  /** Right after a student signs in. */
  signedIn(info) {
    mark("welcomed");
    const h = new Date().getHours();
    const hi = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const next = info.due > 0 ? ` You have ${info.due} flashcard${info.due === 1 ? "" : "s"} to review today.` : info.hasSet ? " Let's pick up where you left off." : " Upload your notes and let's get started.";
    this.say(`${hi}, welcome! I'm ${NAME}, and I'll be studying with you.${next}`, { mood: "wave", ms: 9000 });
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
