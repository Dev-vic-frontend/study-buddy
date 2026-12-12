// Nora (or Kai, for students who choose the male voice): Study Buddy's study mentor (the code calls
// the mentor "buddy"). A friendly professional who lives in the corner of the app and speaks aloud.
// She welcomes students, cheers finished work, picks them up after a low score,
// gives gentle reminders and marks milestones. Calm by design: one short message at
// a time, and one tap turns off her voice or her messages.

import { fish, fetchVoice, getGender, pickDeviceVoice, playVoice, setGender } from "./amara-voice.js";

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

/** The mentor as SVG markup (who: "female" for Nora, "male" for Kai; the student's choice if left out).
    Drawn as a person, not a mascot: natural proportions, eyelids, two-tone lips, a blazer.
    Moods are CSS classes on a parent: m-wave, m-cheer, m-care, m-remind, plus "speaking" while the voice
    plays. Both drawings share the same moving parts, so every mood works for both. */
export function art(who = getGender()) {
  const male = who === "male";
  const skin = male ? "#8a5530" : "#9a6233", shade = male ? "#6f411f" : "#7d4b24", line = "#4e2c14";
  const hair = "#1c120d", ink = "#0d4a3f", lip = male ? "#5b2d1c" : "#6a2b22", eye = "#2a160c";
  const eyes = `
      <g class="bd-eyes">
        <path d="M53.5 62.8c1.6-2.6 3.6-3.6 5.6-3.6s4 1 5.4 3.6c-1.4 2.2-3.4 3.1-5.4 3.1s-4-.9-5.6-3.1z" fill="#f7f1e6"/>
        <path d="M75.5 62.8c1.4-2.6 3.4-3.6 5.4-3.6s4 1 5.6 3.6c-1.6 2.2-3.6 3.1-5.6 3.1s-4-.9-5.4-3.1z" fill="#f7f1e6"/>
        <circle cx="59.2" cy="62.6" r="2.6" fill="#4a2a17"/><circle cx="80.8" cy="62.6" r="2.6" fill="#4a2a17"/>
        <circle cx="59.2" cy="62.6" r="1.25" fill="#120a06"/><circle cx="80.8" cy="62.6" r="1.25" fill="#120a06"/>
        <circle cx="60.1" cy="61.7" r=".6" fill="#fff"/><circle cx="81.7" cy="61.7" r=".6" fill="#fff"/>
        <path d="M53 62.5c1.8-3.2 4-4.3 6.1-4.3s4.3 1.1 5.9 4.1M75 62.3c1.6-3 3.8-4.1 5.9-4.1s4.3 1.1 6.1 4.3" stroke="${eye}" stroke-width="${male ? 1.5 : 1.8}" stroke-linecap="round" fill="none"/>
        ${male ? "" : `<path d="M53.2 62.3l-1.7-1.3M86.8 62.3l1.7-1.3" stroke="${eye}" stroke-width="1.2" stroke-linecap="round"/>`}
        <path d="M54.5 64.6c2.6 1.5 6.4 1.6 9 .2M75.5 64.8c2.6 1.4 6.4 1.3 9-.2" stroke="${shade}" stroke-width=".9" fill="none" opacity=".7"/>
      </g>
      <g class="bd-happy-eyes"><path d="M53.5 63.5c3.5-4 7.5-4 11 0M75.5 63.5c3.5-4 7.5-4 11 0" stroke="${eye}" stroke-width="2" stroke-linecap="round" fill="none"/></g>`;
  const w = male ? 1.25 : 1; // his brows are a little heavier
  const brows = `
      <g class="bd-brows" fill="${hair}"><path d="M52 54.5c3-2.8 8-3.6 13-2.2l-.4 ${1.6 * w}c-4.4-.9-8.6-.3-12 ${1.6 * w}z"/><path d="M88 54.5c-3-2.8-8-3.6-13-2.2l.4 ${1.6 * w}c4.4-.9 8.6-.3 12 ${1.6 * w}z"/></g>
      <g class="bd-brows-care" fill="${hair}"><path d="M52 55c3.6-.6 8.4-2.2 12.8-4.6l.5 ${1.5 * w}c-4.2 2.6-8.8 4-12.9 4.6z"/><path d="M88 55c-3.6-.6-8.4-2.2-12.8-4.6l-.5 ${1.5 * w}c4.2 2.6 8.8 4 12.9 4.6z"/></g>`;
  const face = `
      <path d="M44 61c-3.4-.6-5 2-4.2 5.4.8 3.4 3 5.4 5.4 5" fill="${skin}" stroke="${line}" stroke-width="1" stroke-opacity=".5"/>
      <path d="M96 61c3.4-.6 5 2 4.2 5.4-.8 3.4-3 5.4-5.4 5" fill="${skin}" stroke="${line}" stroke-width="1" stroke-opacity=".5"/>
      <path d="M42.6 64.5c.8-.9 2-.9 2.6.6M97.4 64.5c-.8-.9-2-.9-2.6.6" stroke="${shade}" stroke-width="1" fill="none"/>
      <path d="M70 33c18 0 27 13 27 30 0 20-12 33-27 33S43 83 43 63c0-17 9-30 27-30z" fill="${skin}" stroke="${line}" stroke-width="1.1" stroke-opacity=".55"/>
      <path d="M86 38c7 5 11 14 11 25 0 20-12 33-27 33 11-6 18-18 18-33 0-10-1-18-2-25z" fill="${shade}" opacity=".22"/>
      <path d="M69.4 64c-.4 3.8-1.4 6.4-2.8 8.2" stroke="${shade}" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".55"/>
      <path d="M65.3 73.4c1.3 1.5 2.8 2 4.7 2s3.4-.5 4.7-2" stroke="${shade}" stroke-width="1.5" stroke-linecap="round" fill="none"/>
      <ellipse cx="67.2" cy="73.1" rx="1.1" ry=".7" fill="${line}" opacity=".6"/><ellipse cx="72.8" cy="73.1" rx="1.1" ry=".7" fill="${line}" opacity=".6"/>`;
  const head = male ? `${face}
      <path d="M44 58c-1.6-16 9.4-27.4 26-27.4S97.6 42 96 58c-1.4-5.6-4.4-9.2-8-10.8-5.4 1.4-11.4 2-18 2s-12.6-.6-18-2c-3.6 1.6-6.6 5.2-8 10.8z" fill="${hair}"/>
      <path d="M44.6 57.5c.6-3.4 1.8-6.2 3.6-8.3l.6 9.6M95.4 57.5c-.6-3.4-1.8-6.2-3.6-8.3l-.6 9.6" fill="${hair}" opacity=".45"/>
      <path d="M51 41c5-3 12-4.4 19-4.4s14 1.4 19 4.4" stroke="#3b2a22" stroke-width="1" stroke-dasharray="1.5 2.2" fill="none" opacity=".7"/>
      <path d="M45.5 70c1 13 11 25.5 24.5 25.5S93.5 83 94.5 70c-2 8-7.6 14-13.6 16.2-3-2-7-3-10.9-3s-7.9 1-10.9 3C53.1 84 47.5 78 45.5 70z" fill="${hair}" opacity=".2"/>
      <path d="M63.5 78.4c2.2-1 4.4-1.4 6.5-1.4s4.3.4 6.5 1.4" stroke="${hair}" stroke-width="1.7" stroke-linecap="round" fill="none" opacity=".5"/>
      ${brows}${eyes}` : `
      <ellipse cx="70" cy="24" rx="17" ry="12" fill="${hair}"/>
      <path d="M40.5 62c-3-22 11.5-35 29.5-35s32.5 13 29.5 35c.8 5-.4 9.6-3 12.4L91 62H49l-5.5 12.4c-2.6-2.8-3.8-7.4-3-12.4z" fill="${hair}"/>
      ${face}
      <circle cx="43.4" cy="71.4" r="1.7" fill="#e8c35a" stroke="#a8811f" stroke-width=".6"/><circle cx="96.6" cy="71.4" r="1.7" fill="#e8c35a" stroke="#a8811f" stroke-width=".6"/>
      <path d="M43.5 60c-1.4-17 10-29.4 27-29.4S98 42 96.6 59c-3-8.4-9.4-13.6-17.6-15.6-6 3.4-14.6 5.4-22.6 5.4-6 2-10.6 5.6-12.9 11.2z" fill="${hair}"/>
      <path d="M57 44c5-1 11-3 16-6.2M62 19c4-2 9-2.2 13 0M56 24c2-3 5-5 8-6" stroke="#3b2a22" stroke-width="1" stroke-linecap="round" fill="none" opacity=".8"/>
      ${brows}${eyes}`;
  const shirt = male ? `
    <path d="M59 104.5l11 10 11-10 3.4 9.2-8.6 6-5.8-4.4-5.8 4.4-8.6-6z" fill="#fbf8ea" stroke="#08332b" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M70 114.5v35" stroke="#d9d3c0" stroke-width="1"/>` : `
    <path d="M58 105.5c3 6 7 9.4 12 9.4s9-3.4 12-9.4c-3.6-1.2-7.6-1.8-12-1.8s-8.4.6-12 1.8z" fill="#fbf8ea" stroke="#d9d3c0" stroke-width="1"/>
    <path d="M62.5 110.5c2.2 2 4.8 3 7.5 3s5.3-1 7.5-3" stroke="#e8c35a" stroke-width="1.2" fill="none"/>`;
  return `<svg class="bd-art" viewBox="0 0 140 150" aria-hidden="true" focusable="false">
  <ellipse class="bd-shadow" cx="70" cy="147" rx="42" ry="3.5"/>
  <g class="bd-body">
    <path d="M18 150c0-29 20-44 52-44s52 15 52 44z" fill="${ink}"/>
    <path d="M57 106 70 128 83 106c-4-1.6-8.5-2.4-13-2.4s-9 .8-13 2.4z" fill="#fbf8ea"/>
    <path d="M61 87v17c3 4.5 15 4.5 18 0V87z" fill="${shade}"/>
    <path d="M61 92c3 3 15 3 18 0v-2c-3 3-15 3-18 0z" fill="${line}" opacity=".25"/>
    ${shirt}
    <path d="M57 106l-9 6.5 9.5 5.5-4 4.5L70 129z" fill="#0a3b32" stroke="#08332b" stroke-width="1" stroke-linejoin="round"/>
    <path d="M83 106l9 6.5-9.5 5.5 4 4.5L70 129z" fill="#0a3b32" stroke="#08332b" stroke-width="1" stroke-linejoin="round"/>
    <circle cx="66" cy="139" r="1.5" fill="#c9a43a"/><circle cx="66" cy="146" r="1.5" fill="#c9a43a"/>
    <g class="bd-head">${head}
      <g class="bd-mouth bd-m-smile"><path d="M62 79.6c2.8 1.3 5 1.1 8 1.7 3-.6 5.2-.4 8-1.7-1.8 3.6-4.6 5.5-8 5.5s-6.2-1.9-8-5.5z" fill="${lip}"/><path d="M62.6 80.2c2.4 1.7 4.8 2.5 7.4 2.5s5-.8 7.4-2.5" stroke="#2e120a" stroke-width="1" stroke-linecap="round" fill="none"/><path d="M59.8 77.8c-.9 1.5-.9 3 .2 4.4M80.2 77.8c.9 1.5.9 3-.2 4.4" stroke="${shade}" stroke-width="1" stroke-linecap="round" fill="none" opacity=".55"/></g>
      <g class="bd-mouth bd-m-open"><path d="M61.5 79.8c4 9 13 9 17 0z" fill="#3a140c"/><path d="M62.8 80.2h14.4c-.8 2.2-3.6 2.8-7.2 2.8s-6.4-.6-7.2-2.8z" fill="#fff"/><path d="M61.5 79.8c4 9 13 9 17 0" stroke="${lip}" stroke-width="1.6" fill="none"/></g>
      <g class="bd-mouth bd-m-soft"><path d="M64 81.6c2 .6 4 .2 6 .7 2-.5 4-.1 6-.7-1.6 1.8-3.6 2.6-6 2.6s-4.4-.8-6-2.6z" fill="${lip}"/><path d="M64.4 82c1.9.7 3.8 1 5.6 1s3.7-.3 5.6-1" stroke="#2e120a" stroke-width=".9" fill="none"/></g>
      <ellipse class="bd-mouth bd-m-o" cx="70" cy="82.5" rx="2.8" ry="3.3" fill="#3a140c" stroke="${lip}" stroke-width="1.2"/>
      <ellipse class="bd-mouth bd-m-talk" cx="70" cy="82" rx="4.8" ry="3" fill="#3a140c" stroke="${lip}" stroke-width="1.3"/>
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
    this.say(`${hi}! How are you feeling about studying today? Pick one at the top, and I'll plan today's session around it.`, { mood: "wave", ms: 9000 });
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
