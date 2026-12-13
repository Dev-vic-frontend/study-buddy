// The voice tutor: the student talks with Nora like sitting with a personal teacher.
// Three ways to practise: ask and discuss, explain a concept back, and a mock oral exam.
// The browser listens (speech recognition, or a recording sent to /api/transcribe where that isn't
// available), the tutor's answer streams from /api/chat, and each sentence is spoken as soon as it arrives.
// Tap (or press Space) to interrupt her at any time; with "Talk over her" on, just start speaking.
import { art, buddy, mentor } from "./buddy.js";
import { devicePitch, fish, fetchVoice, getGender, pickDeviceVoice, playVoice, setGender, voicesFor } from "./amara-voice.js";
import { LANG_NAME, SPEECH, isLang, languagePicker } from "./langpicker.js";
import * as voice from "./voice.js";
import { STYLES, readNotes } from "./tutor.js";
import { isEcho, joinHeard, oralProgress, oralVerdict, readScore, takeSentences } from "./talk-core.js";

const W = window;
const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
const synth = W.speechSynthesis;
export const canListen = !!SR;
export const canTalk = (canListen || voice.canRecord) && (!!synth || typeof Audio !== "undefined");

const pref = (k, fallback) => { try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k);
  return n;
};

const MODES = {
  talk: { icon: "💬", name: "Ask and discuss", line: () => `Ask questions out loud. ${mentor().name} explains, and you can cut in with a follow-up any time.` },
  explain: { icon: "🧠", name: "Explain it back", line: () => `You teach ${mentor().name} a topic in your own words. ${cap(mentor().she)} tells you what you got right and what's missing.` },
  oral: { icon: "🎓", name: "Mock oral exam", line: () => "A calm examiner asks you questions, probes your answers, then gives you a score and feedback." },
};
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const PATIENCE = { talk: 1500, explain: 2600, oral: 2800 }; // how long a pause means "I've finished speaking"

/* ---------- her voice: sentences are queued and spoken one by one as they stream in ---------- */
// With Fish Audio on, each sentence's audio is fetched as soon as it arrives, so the next one is
// usually ready by the time the current one ends. Any sentence that can't be fetched uses the device voice.
class Speaker {
  constructor(onState) { this.onState = onState; this.gen = 0; this.lang = "english"; this.reset(); }
  reset() { this.stop(); this.spoken = ""; }
  get rate() { return Number(pref("sb-talk-rate", "1")) || 1; }
  push(text) {
    this.q.push({ text });
    this.prefetch();
    if (!this.busy) this.next();
  }
  /** Starts fetching the next two sentences' audio (Fish Audio allows only a few requests at once). */
  prefetch() {
    if (!fish.on) return;
    for (const it of this.q.slice(0, 2)) if (!it.url) it.url = fetchVoice(it.text, { signal: this.ctrl.signal }).catch(() => null);
  }
  /** No more sentences are coming: "done" fires once the queue has been spoken. */
  close() { this.closed = true; if (!this.busy) this.next(); }
  async next() {
    const gen = this.gen;
    if (!this.q.length) {
      this.busy = false;
      if (this.closed) { this.closed = false; this.onState("done"); }
      return;
    }
    this.busy = true;
    const item = this.q.shift();
    if (fish.on && !item.url) item.url = fetchVoice(item.text, { signal: this.ctrl.signal }).catch(() => null);
    this.prefetch();
    const { text, url } = item;
    const real = url && await url;
    if (gen !== this.gen) { if (real) URL.revokeObjectURL(real); return; }
    this.spoken += (this.spoken ? " " : "") + text;
    this.onState("sentence", text);
    if (real) {
      this.clip = playVoice(real, { rate: this.rate });
      const ok = await this.clip.done;
      if (gen !== this.gen) return;
      this.clip = null;
      if (ok) return this.next();
    }
    this.device(text, gen);
  }
  /** One sentence in the device's own voice. */
  device(text, gen) {
    const words = voice.toSpeech(text);
    if (!words || !synth) return this.next();
    const u = new SpeechSynthesisUtterance(words);
    const code = SPEECH[this.lang] || "en-NG";
    const v = pickDeviceVoice(getGender(), code);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = code;
    u.rate = 0.98 * this.rate; u.pitch = devicePitch(getGender(), v);
    let moved = false, timer = 0;
    const go = () => { if (moved || gen !== this.gen) return; moved = true; clearTimeout(timer); this.next(); };
    u.onend = u.onerror = go;
    // Some browsers never say the sentence ended: move on after the longest it could take.
    timer = setTimeout(go, 3000 + (words.split(/\s+/).length / (2.2 * u.rate)) * 1000);
    synth.speak(u);
  }
  stop() {
    this.gen++;
    this.ctrl?.abort();
    this.ctrl = new AbortController();
    for (const it of this.q || []) it.url?.then((u) => u && URL.revokeObjectURL(u));
    this.q = [];
    this.busy = false;
    this.closed = false;
    this.clip?.stop();
    this.clip = null;
    if (synth?.speaking || synth?.pending) synth.cancel();
  }
}

/* ---------- her ears: speech recognition with a pause detector ---------- */
/**
 * Listens until the student pauses for `patience` ms (or stop() is called), then onDone(text).
 * barge: while she is speaking, a function giving what she is saying; the listener waits until it hears
 * words that aren't her own voice, calls onBarge(), and from then on listens as normal.
 */
function listen({ patience, barge, onBarge, onText, onDone, onError, lang = "en-NG" }) {
  const r = new SR();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = true;
  let finals = [], interim = "", base = 0, over = false, barging = !!barge, timer = 0;
  const text = () => `${joinHeard(finals)} ${interim}`.replace(/\s+/g, " ").trim();
  const quiet = () => { clearTimeout(timer); timer = setTimeout(() => finish(true), barging ? 60000 : 10000); };
  const finish = (send) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    try { r.stop(); } catch { /* already stopped */ }
    onDone(send ? text() : "");
  };
  r.onresult = (e) => {
    if (over) return;
    if (barging) {
      const last = e.results[e.results.length - 1];
      if (isEcho(last[0].transcript, barge())) return;
      barging = false;
      base = e.results.length - 1; // what she said before this isn't the student's
      onBarge();
    }
    finals = []; interim = "";
    for (let i = base; i < e.results.length; i++) {
      const x = e.results[i];
      if (x.isFinal) finals.push(x[0].transcript); else interim += x[0].transcript;
    }
    if (!text()) return;
    onText(text());
    clearTimeout(timer);
    timer = setTimeout(() => finish(true), patience);
  };
  r.onerror = (e) => {
    if (over || e.error === "aborted") return;
    if (e.error === "no-speech") return; // onend follows; handled there
    over = true;
    clearTimeout(timer);
    onError(e.error);
  };
  r.onend = () => {
    if (over) return;
    if (barging) { try { r.start(); } catch { /* ended for good */ } return; } // keep listening while she talks
    finish(true);
  };
  r.start();
  quiet();
  return {
    stop: () => finish(true),
    abort: () => { over = true; clearTimeout(timer); try { r.abort(); } catch { /* ignore */ } },
    get barging() { return barging; },
  };
}

const LISTEN_ERRORS = {
  "not-allowed": "Microphone access is blocked. Allow the microphone for this site (the 🔒 icon in the address bar), then tap the button again.",
  "service-not-allowed": "This browser won't let me listen right now. Try Chrome or Edge, or type below.",
  "audio-capture": "No microphone was found. Plug one in, or type below.",
  network: "Speech recognition needs the internet. Check your connection, or type below.",
  "language-not-supported": "Your browser can't listen live in this language. Tap the button to record your answer instead, or type below.",
};

/* ---------- the screen ---------- */
export class TalkTutor {
  /**
   * ctx: { doc() -> {title, text, terms[]} | null, send(body, signal) -> Response (POST /api/chat),
   *        transcribe(blob) -> text, params() -> {style, memory, mood?, language?}, setStyle(id),
   *        authError(body) -> bool, weak() -> [topic], onNote(note) -> topic shown or "" }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.mode = "talk";
    this.questions = Number(pref("sb-talk-qs", "5")) || 5;
    this.topic = "";
    this.speaker = new Speaker((what, text) => this.onSpeech(what, text));
  }

  build() {
    if (this.dlg) return;
    const d = el("dialog", { className: "talk", id: "talk" });
    d.setAttribute("aria-labelledby", "talk-title");
    d.innerHTML = `
      <div class="talk-top">
        <h2 id="talk-title"></h2>
        <span class="talk-doc"></span>
        <button type="button" class="talk-x" aria-label="Close the voice tutor">&times;</button>
      </div>
      <section class="talk-pick">
        <p class="talk-lead">Speak, listen and think out loud, like sitting with your own teacher. How do you want to practise?</p>
        <div class="talk-modes" role="radiogroup" aria-label="Way to practise"></div>
        <div class="talk-setup"></div>
        <div class="talk-voice"><span class="talk-field-l">Voice</span><div class="talk-chips" role="radiogroup" aria-label="Voice"></div></div>
        <div class="talk-lang"><span class="talk-field-l">Language</span><div class="talk-lang-box"></div><p class="talk-lang-note"></p></div>
        <button type="button" class="btn talk-start">Start talking</button>
        <p class="talk-note"></p>
      </section>
      <section class="talk-live" hidden>
        <div class="talk-stage">
          <div class="talk-face m-idle">${art()}</div>
          <div class="talk-words">
            <p class="talk-progress"></p>
            <p class="talk-status" role="status" aria-live="polite"></p>
            <p class="talk-caption" aria-hidden="true"></p>
          </div>
        </div>
        <div class="talk-result" hidden></div>
        <ol class="talk-log" aria-label="What you both said"></ol>
        <div class="talk-controls">
          <button type="button" class="talk-mic"><span class="talk-mic-ico" aria-hidden="true"></span><span class="talk-mic-label"></span></button>
          <form class="talk-type"><input type="text" maxlength="1500" placeholder="Or type here" aria-label="Type instead of speaking"><button type="submit" class="btn">Send</button></form>
          <div class="talk-opts">
            <label><input type="checkbox" class="opt-hands"> Hands-free</label>
            <label class="opt-barge-l" title="Start speaking and your mentor stops to listen. Works best with headphones."><input type="checkbox" class="opt-barge"> <span class="opt-barge-t"></span></label>
            <label>Voice <select class="opt-gender"><option value="female">Female</option><option value="male">Male</option></select></label>
            <label>Speed <select class="opt-rate"><option value="0.85">Slow</option><option value="1">Normal</option><option value="1.15">Fast</option></select></label>
            <button type="button" class="talk-end">End session</button>
          </div>
        </div>
      </section>`;
    document.body.append(d);
    this.dlg = d;
    const q = (s) => d.querySelector(s);
    this.ui = {
      pick: q(".talk-pick"), live: q(".talk-live"), modes: q(".talk-modes"), setup: q(".talk-setup"), note: q(".talk-note"),
      face: q(".talk-face"), progress: q(".talk-progress"), status: q(".talk-status"), caption: q(".talk-caption"),
      log: q(".talk-log"), result: q(".talk-result"), mic: q(".talk-mic"), micLabel: q(".talk-mic-label"), micIco: q(".talk-mic-ico"),
      type: q(".talk-type"), doc: q(".talk-doc"),
    };
    q(".talk-x").addEventListener("click", () => d.close());
    d.addEventListener("close", () => this.halt());
    d.addEventListener("cancel", (e) => { if (this.phase === "listening") { e.preventDefault(); this.listener?.abort(); this.listener = null; this.setPhase("idle"); } });
    q(".talk-start").addEventListener("click", () => this.start());
    q(".talk-end").addEventListener("click", () => this.showPick());
    this.ui.mic.addEventListener("click", () => this.tap());
    this.ui.type.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = this.ui.type.querySelector("input");
      const t = input.value.trim();
      if (!t || this.phase === "ended") return;
      input.value = "";
      const cut = (this.phase === "thinking" || this.phase === "speaking") && this.interrupt();
      this.listener?.abort(); this.listener = null; this.rec?.cancel();
      this.reply(t, { interrupted: cut });
    });
    d.addEventListener("keydown", (e) => {
      if (e.code !== "Space" || e.repeat || /INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) || this.ui.live.hidden) return;
      e.preventDefault();
      this.tap();
    });
    const hands = q(".opt-hands"), barge = q(".opt-barge"), rate = q(".opt-rate");
    hands.checked = pref("sb-talk-hands", "1") === "1";
    barge.checked = pref("sb-talk-barge", "0") === "1";
    rate.value = ["0.85", "1", "1.15"].includes(pref("sb-talk-rate", "1")) ? pref("sb-talk-rate", "1") : "1";
    q(".opt-barge-l").hidden = !canListen;
    hands.addEventListener("change", () => setPref("sb-talk-hands", hands.checked ? "1" : "0"));
    barge.addEventListener("change", () => setPref("sb-talk-barge", barge.checked ? "1" : "0"));
    rate.addEventListener("change", () => setPref("sb-talk-rate", rate.value));
    const gender = q(".opt-gender");
    gender.value = getGender();
    gender.addEventListener("change", () => setGender(gender.value)); // the other mentor takes over from the next sentence
    addEventListener("sb-voice-gender", () => { gender.value = getGender(); this.dress(); });
  }
  /** Puts the current mentor's name, face and pronouns on the screen. */
  dress() {
    const m = mentor();
    this.dlg.querySelector("#talk-title").textContent = `Talk with ${m.name}`;
    this.dlg.querySelector(".opt-barge-t").textContent = `Talk over ${m.her}`;
    const keep = [...this.ui.face.classList].filter((c) => c.startsWith("m-") || c === "speaking");
    this.ui.face.className = ["talk-face", ...keep].join(" ");
    this.ui.face.innerHTML = art();
    if (this.phase && this.phase !== "off" && this.ui.status) this.setPhase(this.phase === "ended" ? "ended" : this.phase);
  }

  get handsFree() { return pref("sb-talk-hands", "1") === "1"; }
  get bargeIn() { return this.live && pref("sb-talk-barge", "0") === "1"; }
  /** Live listening (speech recognition), unless this browser can't do it in the chosen language. */
  get live() { return canListen && !this.recordOnly; }
  /** The language the student and the mentor speak in this session. */
  get lang() { const l = pref("sb-talk-lang", ""); return isLang(l) ? l : this.ctx.chatLang?.() || "english"; }

  /** Opens the voice tutor. mode: "talk" | "explain" | "oral" to preselect one. */
  open(mode) {
    this.build();
    voice.stopSpeaking();
    buddy.stopVoice();
    if (mode && MODES[mode]) this.mode = mode;
    const doc = this.ctx.doc();
    this.ui.doc.textContent = doc?.title ? `on ${doc.title}` : "";
    this.dress();
    this.showPick();
    if (!this.dlg.open) this.dlg.showModal();
  }

  showPick() {
    this.halt();
    this.ui.live.hidden = true;
    this.ui.pick.hidden = false;
    this.dlg.classList.remove("is-live");
    this.ui.modes.replaceChildren(...Object.entries(MODES).map(([id, m]) => {
      const b = el("button", { type: "button", className: "talk-mode" },
        el("span", { className: "tm-ico", textContent: m.icon, ariaHidden: "true" }),
        el("b", { textContent: m.name }), el("span", { className: "tm-line", textContent: m.line() }));
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(id === this.mode));
      b.addEventListener("click", () => { this.mode = id; this.showPick(); });
      return b;
    }));
    this.renderSetup();
    this.renderVoice();
    this.renderLang();
    this.ui.note.textContent = !canTalk
      ? "This browser can't speak or listen. Open Study Buddy in Chrome or Edge to talk with your tutor."
      : this.live ? `Tip: ${mentor().name} listens until you pause. Tap the big button or press Space to interrupt ${mentor().her} any time.`
        : "Your browser can't listen live, so you'll record each answer: tap to start, tap again when you're done.";
    this.dlg.querySelector(".talk-start").disabled = !canTalk;
  }

  renderSetup() {
    const box = this.ui.setup;
    if (this.mode === "talk") {
      const sel = el("select", { className: "talk-style" }, ...STYLES.map((s) => el("option", { value: s.id, textContent: `${s.name}: ${s.line}` })));
      sel.value = this.ctx.params().style;
      sel.addEventListener("change", () => this.ctx.setStyle(sel.value));
      box.replaceChildren(el("label", { className: "talk-field" }, el("span", { textContent: `How should ${mentor().she} teach you?` }), sel));
    } else if (this.mode === "explain") {
      const doc = this.ctx.doc();
      const ideas = [...new Set([...this.ctx.weak().slice(0, 2), ...(doc?.terms || []).slice(0, 5)])].filter((t) => t.length <= 70).slice(0, 6);
      const input = el("input", { type: "text", maxLength: 120, placeholder: `Leave empty and ${mentor().name} picks one`, value: this.topic });
      input.addEventListener("input", () => { this.topic = input.value.trim(); chips.querySelectorAll("button").forEach((c) => c.setAttribute("aria-pressed", String(c.textContent === this.topic))); });
      const chips = el("div", { className: "talk-chips" }, ...ideas.map((t) => {
        const c = el("button", { type: "button", textContent: t });
        c.setAttribute("aria-pressed", String(t === this.topic));
        c.addEventListener("click", () => { this.topic = this.topic === t ? "" : t; input.value = this.topic; input.dispatchEvent(new Event("input")); });
        return c;
      }));
      box.replaceChildren(el("label", { className: "talk-field" }, el("span", { textContent: "What will you explain?" }), input), ideas.length ? chips : "");
    } else {
      const chips = el("div", { className: "talk-chips", role: "radiogroup" }, ...[3, 5, 8].map((n) => {
        const c = el("button", { type: "button", textContent: `${n} questions · ~${n * 2} min` });
        c.setAttribute("role", "radio");
        c.setAttribute("aria-checked", String(n === this.questions));
        c.addEventListener("click", () => { this.questions = n; setPref("sb-talk-qs", String(n)); this.renderSetup(); });
        return c;
      }));
      box.replaceChildren(el("span", { className: "talk-field-l", textContent: "How long?" }), chips);
    }
  }

  /** Female or male voice: the same choice as in Nora's messages. */
  renderVoice() {
    const box = this.dlg.querySelector(".talk-voice .talk-chips");
    box.replaceChildren(...[["female", "Female"], ["male", "Male"]].map(([g, label]) => {
      const c = el("button", { type: "button", textContent: label });
      c.setAttribute("role", "radio");
      c.setAttribute("aria-checked", String(getGender() === g));
      c.addEventListener("click", () => { setGender(g); this.showPick(); }); // the mentor changes with the voice
      return c;
    }));
  }

  /** The language for the conversation: the mentor listens, thinks and speaks in it. */
  renderLang() {
    const box = this.dlg.querySelector(".talk-lang-box");
    const note = this.dlg.querySelector(".talk-lang-note");
    const m = mentor();
    const tell = () => {
      const l = this.lang;
      const noVoice = l !== "english" && l !== "pidgin" && !fish.on && synth?.getVoices().length > 0 && !voicesFor(SPEECH[l]).length;
      note.textContent = l === "english" ? `Speak in any language and ${m.name} answers in the same one.`
        : `${m.name} listens and answers in ${LANG_NAME[l]}. Switch language mid-conversation and ${m.she} follows you.`
          + (noVoice ? ` This device has no ${LANG_NAME[l]} voice, so ${m.she} may read with an English accent: the words are shown on screen too.` : "");
    };
    box.replaceChildren(languagePicker({ value: this.lang, label: "Speak in", onChange: (l) => { setPref("sb-talk-lang", l); this.recordOnly = false; tell(); } }));
    tell();
  }

  /* ---------- a session ---------- */
  start() {
    if (!this.ctx.doc()) return;
    this.speaker.lang = this.lang;
    this.msgs = [];
    this.ended = false;
    this.credited = false;
    this.ui.pick.hidden = true;
    this.ui.live.hidden = false;
    this.dlg.classList.add("is-live");
    this.ui.log.replaceChildren();
    this.ui.result.hidden = true;
    this.ui.mic.hidden = false;
    this.ui.progress.textContent = this.mode === "oral" ? `Mock oral exam · ${this.questions} questions` : MODES[this.mode].name;
    this.face("idle");
    if (this.mode === "talk") {
      const hi = `Hi! I'm listening. Ask me anything about ${this.ctx.doc().title || "your document"}, and cut in whenever you like.`;
      this.say(hi);
    } else if (this.mode === "explain") {
      this.reply(this.topic ? `I'd like to practise explaining this: ${this.topic}` : "Please pick one concept from my document for me to explain to you.", { hidden: "Practice started" });
    } else {
      this.reply("I'm ready for my mock oral exam.", { hidden: "Exam started" });
    }
  }

  /** Something she says that isn't from the AI (her hello): spoken and shown, but not sent as history. */
  say(text) {
    this.answer = text;
    this.bubble = this.line("amara", text);
    this.speaker.reset();
    this.setPhase("speaking");
    takeSentences(text, 0, true).parts.forEach((p) => this.speaker.push(p));
    this.speaker.close();
  }

  line(who, text) {
    const li = el("li", { className: `tl-${who}` });
    if (who !== "sys") li.append(el("b", { textContent: who === "you" ? "You" : mentor().name }));
    li.append(el("span", { textContent: text }));
    this.ui.log.append(li);
    this.ui.log.scrollTop = this.ui.log.scrollHeight;
    return li.querySelector("span");
  }

  async reply(userText, { interrupted = false, hidden = "" } = {}) {
    this.msgs.push({ role: "user", content: interrupted ? `(I interrupted you) ${userText}` : userText });
    if (hidden) this.line("sys", hidden); else this.line("you", userText);
    this.ui.caption.textContent = "";
    this.setPhase("thinking");
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.answer = "";
    this.bubble = null;
    this.speaker.reset();
    let raw = "", from = 0, shown = "", pend = "";
    const show = (end) => {
      const { text } = readScore(readNotes(raw).text);
      shown = text;
      this.answer = text;
      if (text && !this.bubble) this.bubble = this.line("amara", "");
      if (this.bubble) { this.bubble.textContent = text; this.ui.log.scrollTop = this.ui.log.scrollHeight; }
      const { parts, next } = takeSentences(text, from, end);
      from = next;
      // Short sentences ("Question 1.") are joined to the next, so her voice flows and fewer requests are made.
      for (const p of parts) {
        pend = pend ? `${pend} ${p}` : p;
        if (pend.length >= 60) { this.speaker.push(pend); pend = ""; }
      }
      if (end && pend) { this.speaker.push(pend); pend = ""; }
    };
    try {
      const body = { ...this.ctx.params(), talk: this.mode, messages: this.msgs.slice(-40) };
      // the session's own language (the tutor tab's language is only the starting choice)
      delete body.language;
      if (this.lang !== "english") body.language = this.lang;
      if (this.mode === "oral") body.questions = this.questions;
      if (this.mode === "explain" && this.topic) body.topic = this.topic;
      const res = await this.ctx.send(body, ctrl.signal);
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        if (this.ctx.authError(b)) throw new Error("Please sign in to talk with your tutor. It's free.");
        throw new Error(b.error || "Something went wrong.");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        raw += dec.decode(value, { stream: true });
        show(false);
      }
      show(true);
    } catch (err) {
      if (ctrl.signal.aborted) return; // interrupted: interrupt() already tidied up
      this.ctrl = null;
      this.msgs.pop();
      this.speaker.stop();
      const msg = err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message;
      this.line("sys", `⚠️ ${msg}`);
      this.setPhase("idle", msg);
      return;
    }
    this.ctrl = null;
    const { notes } = readNotes(raw);
    const { score } = readScore(readNotes(raw).text);
    this.msgs.push({ role: "assistant", content: shown || "…" });
    for (const n of notes) {
      const topic = this.ctx.onNote(n);
      if (topic) this.line("sys", n.kind === "difficulty" ? `Noted for next time: ${topic}` : `Nice, you've got ${topic} now.`);
    }
    if (this.mode === "oral") {
      const n = oralProgress(this.msgs);
      if (n && !score) this.ui.progress.textContent = `Question ${Math.min(n, this.questions)} of ${this.questions}`;
    }
    if (score) this.score = score;
    this.speaker.close();
  }

  /** The speaker's news: a sentence started, or everything queued has been said. */
  onSpeech(what, text) {
    if (what === "sentence") {
      this.ui.caption.textContent = text;
      this.ui.face.classList.add("speaking");
      if (this.phase !== "speaking") this.setPhase("speaking");
      return;
    }
    this.ui.face.classList.remove("speaking");
    this.barger?.abort();
    this.barger = null;
    if (this.score) { const s = this.score; this.score = null; return this.showResult(s); }
    this.setPhase("idle");
    if (this.handsFree && this.dlg.open && !this.ended) setTimeout(() => { if (this.phase === "idle" && this.dlg.open) this.hear(); }, 350);
  }

  /** The big button (or Space): talk, finish talking, or interrupt her. */
  tap() {
    if (this.transcribing) return;
    if (this.phase === "idle") return this.hear();
    if (this.phase === "listening") { if (this.rec) this.rec.stop(); else this.listener?.stop(); return; }
    if (this.phase === "thinking" || this.phase === "speaking") this.hear({ interrupted: this.interrupt() });
  }

  /**
   * Stops her mid-answer and keeps the conversation honest: only what she actually said is kept.
   * Returns true if an AI answer was cut short (so the next message says the student interrupted).
   */
  interrupt() {
    this.barger?.abort();
    this.barger = null;
    const asking = !!this.ctrl;
    this.ctrl?.abort();
    this.ctrl = null;
    const said = this.speaker.spoken;
    this.speaker.stop();
    this.ui.face.classList.remove("speaking");
    this.score = null;
    let cut = false;
    if (asking) { this.msgs.push({ role: "assistant", content: said ? `${said} …` : "…" }); cut = true; }
    else if (this.msgs?.at(-1)?.role === "assistant" && said.length < this.msgs.at(-1).content.length) { this.msgs.at(-1).content = said ? `${said} …` : "…"; cut = true; }
    if (this.bubble && (cut || !this.msgs?.length)) { this.bubble.textContent = said ? `${said} …` : "…"; this.bubble.parentElement.classList.add("cut"); }
    return cut;
  }

  async hear({ interrupted = false } = {}) {
    if (this.ended) return;
    this.setPhase("listening");
    this.ui.caption.textContent = "";
    const got = (t) => {
      this.listener = null;
      if (!this.dlg.open) return;
      if (!t) { this.setPhase("idle", "I didn't catch that. Tap the button and try again."); return; }
      this.reply(t, { interrupted });
    };
    if (this.live) {
      this.listener = listen({
        lang: SPEECH[this.lang] || "en-NG",
        patience: PATIENCE[this.mode],
        onText: (t) => { this.ui.caption.textContent = `“${t}”`; },
        onDone: got,
        onError: (code) => {
          this.listener = null;
          // this browser can't listen live in this language: record each answer and have the AI write it down
          if (code === "language-not-supported" && voice.canRecord) this.recordOnly = true;
          this.setPhase("idle", LISTEN_ERRORS[code] || "I couldn't hear you. Tap the button to try again, or type below.");
        },
      });
      return;
    }
    // No live listening in this browser: record the answer, then have the AI write it down.
    try {
      this.rec = await voice.record({ onTick: (s) => { this.ui.caption.textContent = `Recording… ${s}s`; } });
    } catch (e) {
      this.rec = null;
      return this.setPhase("idle", e.message);
    }
    const note = await this.rec.done;
    this.rec = null;
    if (!note || !this.dlg.open) return this.setPhase("idle");
    this.setPhase("thinking", "Writing down what you said…");
    this.transcribing = true;
    let words = "";
    try {
      words = await this.ctx.transcribe(note.blob, this.lang);
    } catch (e) {
      this.transcribing = false;
      return this.setPhase("idle", e.message);
    }
    this.transcribing = false;
    got(words);
  }

  /** While she speaks, listen for the student starting to talk over her. */
  watchForBarge() {
    if (!this.bargeIn || this.barger || this.listener) return;
    let interruptedNow = false, cut = false;
    this.barger = listen({
      patience: PATIENCE[this.mode],
      barge: () => this.answer,
      onBarge: () => {
        interruptedNow = true;
        const b = this.barger;
        this.barger = null;
        cut = this.interrupt();
        this.listener = b;
        this.setPhase("listening");
      },
      onText: (t) => { this.ui.caption.textContent = `“${t}”`; },
      onDone: (t) => {
        if (!interruptedNow) return;
        this.listener = null;
        if (t && this.dlg.open) this.reply(t, { interrupted: cut }); else this.setPhase("idle");
      },
      onError: () => { this.barger = null; },
    });
  }

  setPhase(p, message) {
    this.phase = p;
    const u = this.ui;
    u.live.dataset.phase = p;
    const labels = {
      idle: ["Tap to talk", "🎤", message || (this.mode === "oral" ? "Your turn. Tap the button and give your answer." : "Your turn. Tap the button and speak.")],
      listening: [this.live ? "I'm done" : "Stop recording", "■", this.live ? "Listening… I'll answer when you pause." : "Recording… tap the button when you're done."],
      thinking: ["Stop", "■", message || `${mentor().name} is thinking…`],
      speaking: ["Interrupt", "✋", this.bargeIn ? `${mentor().name} is speaking. Just start talking, or tap to interrupt.` : `${mentor().name} is speaking. Tap or press Space to interrupt.`],
      ended: ["", "", message || ""],
    };
    const [label, ico, status] = labels[p];
    u.micLabel.textContent = label;
    u.micIco.textContent = ico;
    u.mic.setAttribute("aria-label", label);
    u.status.textContent = status;
    u.mic.hidden = p === "ended";
    this.face(p === "listening" ? "listen" : p === "thinking" ? "think" : "idle");
    if (p === "speaking") this.watchForBarge();
  }

  face(m) {
    const f = this.ui.face;
    [...f.classList].filter((c) => c.startsWith("m-")).forEach((c) => f.classList.remove(c));
    f.classList.add(`m-${m}`);
  }

  showResult(score) {
    this.ended = true;
    this.setPhase("ended", "Exam over.");
    this.face(score.got / score.of >= 0.6 ? "cheer" : "care");
    this.ui.progress.textContent = "Mock oral exam · finished";
    const again = el("button", { type: "button", className: "btn", textContent: "Take another exam" });
    again.addEventListener("click", () => this.start());
    const practise = el("button", { type: "button", className: "btn btn-ghost", textContent: "Practise explaining" });
    practise.addEventListener("click", () => { this.mode = "explain"; this.topic = ""; this.start(); });
    this.ui.result.replaceChildren(
      el("div", { className: "tr-score" }, el("b", { textContent: `${score.got}` }), el("span", { textContent: `/ ${score.of}` })),
      el("p", { className: "tr-verdict", textContent: oralVerdict(score, mentor().name) }),
      el("div", { className: "tr-acts" }, again, practise));
    this.ui.result.hidden = false;
  }

  /** Stops listening, speaking and any answer on its way (closing, or going back to the modes). */
  halt() {
    // a real spoken lesson (three or more answers from the student) counts as a finished lesson
    if (!this.credited && (this.msgs || []).filter((m) => m.role === "user").length >= 3) { this.credited = true; this.ctx.onLesson?.(this.mode); }
    this.ctrl?.abort(); this.ctrl = null;
    this.listener?.abort(); this.listener = null;
    this.barger?.abort(); this.barger = null;
    this.rec?.cancel(); this.rec = null;
    this.speaker.stop();
    this.score = null;
    this.phase = "off";
    this.ui?.face.classList.remove("speaking");
  }
}
