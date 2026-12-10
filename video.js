// Video summary: an animated tutor, Mr. Sam, explains the study set out loud, slide by slide,
// with captions. It uses the device's own text-to-speech voice, so it's free: no AI call, no upload.
import { mathToWords } from "./math.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null) n.append(k);
  return n;
};

const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
const PAUSE_LINE = 380; // ms between sentences
const PAUSE_SLIDE = 900; // ms before a new slide is read
const WPM = 165; // speaking speed at 1x, used for the length estimate and silent captions

const MALE = /\b(male|david|mark|guy|daniel|alex|fred|george|james|ryan|thomas|brian|christopher|eric|roger|william|liam|andrew|aaron|arthur|oliver|rishi|tom|abeo|davis|tony|jason)\b/i;
const FEMALE = /\b(female|zira|samantha|susan|hazel|aria|jenny|libby|sonia|natasha|michelle|karen|moira|tessa|fiona|victoria|ava|emma|kate|serena|allison|ezinne|clara|nancy|sara|joanna|salli|kimberly|ivy|amy)\b/i;

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const spoken = (n) => NUMBERS[n - 1] || String(n);
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const sentencesOf = (text) =>
  (String(text || "").replace(/\s+/g, " ").match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || []).map((s) => s.trim()).filter((s) => s.length > 1);
const wordCount = (s) => (s.match(/\S+/g) || []).length;
const looksEnglish = (text) => {
  const w = (text.toLowerCase().match(/[a-z']+/g) || []);
  const common = w.filter((x) => ["the", "and", "is", "of", "to", "in", "a", "it", "that", "are", "for"].includes(x)).length;
  return w.length > 0 && common / w.length > 0.08;
};

/** Turns a study set's summary into slides, each with the lines Mr. Sam says. */
export function buildLesson(title, summary) {
  const name = (title || "your document").trim();
  const slides = [];
  slides.push({
    kicker: "Video summary",
    heading: name,
    intro: true,
    items: [],
    lines: [
      { say: "Hi! I'm Mr. Sam, your study buddy." },
      { say: `Today I'll walk you through ${name}, in just a few minutes.` },
      { say: "Listen closely. Let's begin!" },
    ],
  });

  const overview = sentencesOf(summary.overview).slice(0, 6);
  chunk(overview, 2).forEach((group, g) => {
    slides.push({
      kicker: "In a nutshell",
      heading: g === 0 ? "The big picture" : "The big picture (continued)",
      items: group.map((t) => ({ main: t })),
      lines: [
        ...(g === 0 ? [{ say: "First, the big picture.", reveal: 0 }] : []),
        ...group.map((t, i) => ({ say: t, reveal: i + 1 })),
      ],
    });
  });

  const points = (summary.key_points || []).filter(Boolean);
  const pointGroups = chunk(points, 3);
  pointGroups.forEach((group, g) => {
    slides.push({
      kicker: pointGroups.length > 1 ? `Key points · ${g + 1} of ${pointGroups.length}` : "Key points",
      heading: "The key points",
      numbered: g * 3 + 1,
      items: group.map((t) => ({ main: t })),
      lines: [
        ...(g === 0 ? [{ say: "Now, let's go through the key points.", reveal: 0 }] : []),
        ...group.map((t, i) => {
          const n = g * 3 + i + 1;
          const lead = n === points.length && n > 1 ? "And finally, point" : "Point";
          return { say: `${lead} ${spoken(n)}. ${t}`, reveal: i + 1 };
        }),
      ],
    });
  });

  const terms = (summary.key_terms || []).filter((t) => t?.term && t?.definition);
  const termGroups = chunk(terms, 3);
  termGroups.forEach((group, g) => {
    slides.push({
      kicker: termGroups.length > 1 ? `Words to know · ${g + 1} of ${termGroups.length}` : "Words to know",
      heading: "Words to know",
      items: group.map((t) => ({ main: t.term, sub: t.definition })),
      lines: [
        ...(g === 0 ? [{ say: "Here are some important words you should know.", reveal: 0 }] : []),
        ...group.map((t, i) => ({ say: `${t.term}. ${t.definition}`, reveal: i + 1 })),
      ],
    });
  });

  const covered = [
    overview.length ? "The big picture" : null,
    points.length ? `${points.length} key point${points.length === 1 ? "" : "s"}` : null,
    terms.length ? `${terms.length} word${terms.length === 1 ? "" : "s"} to know` : null,
  ].filter(Boolean);
  const coveredSaid = covered.map((c) => c.toLowerCase());
  const list = coveredSaid.length > 1 ? `${coveredSaid.slice(0, -1).join(", ")} and ${coveredSaid.at(-1)}` : coveredSaid[0];
  slides.push({
    kicker: "Recap",
    heading: "Well done!",
    outro: true,
    check: true,
    items: covered.map((c) => ({ main: c })),
    lines: [
      { say: `That's the summary of ${name}.`, reveal: 0 },
      ...(list ? [{ say: `You've covered ${list}.`, reveal: covered.length }] : []),
      { say: "Now try the flashcards and the quiz to lock it in. See you next time!", reveal: covered.length },
    ],
  });
  return slides;
}

const TEACHER_SVG = `
<svg class="teacher" viewBox="0 0 220 300" aria-hidden="true" focusable="false">
  <g class="t-body">
    <path d="M24 300 C26 238 58 212 110 207 C162 212 194 238 196 300 Z" fill="#3949ab"/>
    <path d="M110 207 L90 215 L110 252 L130 215 Z" fill="#f4f6ff"/>
    <path d="M110 219 L102 228 L107 235 L103 276 L110 285 L117 276 L113 235 L118 228 Z" fill="#f08c00"/>
    <path d="M90 215 L110 252 L84 236 Z M130 215 L110 252 L136 236 Z" fill="#2f3c94"/>
    <rect x="133" y="256" width="20" height="5" rx="2" fill="#f4f6ff" opacity=".9"/>
  </g>
  <rect x="97" y="176" width="26" height="38" rx="11" fill="#8a5a3b"/>
  <g class="t-head">
    <ellipse cx="57" cy="118" rx="9" ry="14" fill="#7d5034"/>
    <ellipse cx="163" cy="118" rx="9" ry="14" fill="#7d5034"/>
    <ellipse cx="110" cy="114" rx="53" ry="63" fill="#8f5e3e"/>
    <path d="M57 106 C53 62 82 42 112 42 C144 42 168 62 163 106 C158 84 142 70 112 70 C86 70 64 82 57 106 Z" fill="#1c1c22"/>
    <path d="M70 150 C78 178 96 186 110 186 C124 186 142 178 150 150 C140 168 126 174 110 174 C94 174 80 168 70 150 Z" fill="#1c1c22" opacity=".85"/>
    <g class="t-brows" stroke="#1c1c22" stroke-width="4.5" stroke-linecap="round" fill="none">
      <path d="M77 90 q12 -8 25 -3"/><path d="M118 87 q13 -5 25 3"/>
    </g>
    <g class="t-eyes">
      <ellipse cx="90" cy="110" rx="9" ry="7.5" fill="#fff"/><circle class="t-pupil" cx="91" cy="110.5" r="4.4" fill="#1c1c22"/>
      <ellipse cx="130" cy="110" rx="9" ry="7.5" fill="#fff"/><circle class="t-pupil" cx="131" cy="110.5" r="4.4" fill="#1c1c22"/>
    </g>
    <g stroke="#1c1c22" stroke-width="3" fill="none">
      <rect x="73" y="97" width="34" height="26" rx="10" fill="rgba(255,255,255,.08)"/>
      <rect x="113" y="97" width="34" height="26" rx="10" fill="rgba(255,255,255,.08)"/>
      <path d="M107 108 q3 -4 6 0"/><path d="M73 105 l-14 -3"/><path d="M147 105 l14 -3"/>
    </g>
    <path d="M109 116 q-7 15 -1 19 q5 2 9 -1" stroke="#6b4129" stroke-width="3" fill="none" stroke-linecap="round"/>
    <g class="t-mouth">
      <path class="m-closed" d="M95 148 q15 11 30 0" stroke="#4a1f12" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      <g class="m-open">
        <ellipse cx="110" cy="150" rx="13" ry="9" fill="#4a1414"/>
        <rect x="100" y="142" width="20" height="4" rx="2" fill="#fff"/>
        <ellipse cx="110" cy="155" rx="7" ry="3" fill="#d9625e"/>
      </g>
    </g>
  </g>
  <g class="t-arm">
    <path d="M168 238 C186 222 196 204 202 184" stroke="#3949ab" stroke-width="24" stroke-linecap="round" fill="none"/>
    <circle cx="203" cy="174" r="12" fill="#8f5e3e"/>
    <path d="M199 163 v-12 M205 162 v-14 M211 165 v-10" stroke="#8f5e3e" stroke-width="5.5" stroke-linecap="round"/>
  </g>
</svg>`;

export class VideoLesson {
  constructor(root, { onFinish } = {}) {
    this.root = root;
    this.onFinish = onFinish;
    this.slides = [];
    this.s = 0; // slide
    this.l = 0; // line within the slide
    this.shown = 0; // board items revealed
    this.playing = false;
    this.run = 0; // bumps on every pause/jump so old speech callbacks are ignored
    this.rate = Number(localStorage.getItem("sb-rate")) || 1;
    this.voice = null;
    this.english = true;
    this.build();
    if (synth) {
      this.loadVoices();
      synth.onvoiceschanged = () => this.loadVoices();
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.pause(); });
    window.addEventListener("pagehide", () => synth?.cancel());
  }

  build() {
    const $ = (cls) => this.root.querySelector(cls);
    this.root.classList.add("video");
    this.root.innerHTML = `
      <div class="vid-stage">
        <div class="vid-scene">
          <div class="vid-teacher">${TEACHER_SVG}<span class="vid-name">Mr. Sam</span></div>
          <div class="vid-board">
            <div class="vb-kicker"></div>
            <h3 class="vb-heading"></h3>
            <ol class="vb-items"></ol>
          </div>
        </div>
        <div class="vid-caption" aria-hidden="true"></div>
        <button class="vid-cover" type="button">
          <span class="vc-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="34" height="34"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>
          <span class="vc-txt"><b>Watch the video summary</b><small></small></span>
        </button>
      </div>
      <div class="vid-controls">
        <button class="vid-btn vid-prev" type="button" aria-label="Previous slide"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" fill="currentColor"/></svg></button>
        <button class="vid-btn vid-play" type="button" aria-label="Play"><svg viewBox="0 0 24 24" width="22" height="22"><path class="ic-play" d="M8 5v14l11-7z" fill="currentColor"/><path class="ic-pause" d="M6 5h4v14H6zm8 0h4v14h-4z" fill="currentColor"/></svg></button>
        <button class="vid-btn vid-next" type="button" aria-label="Next slide"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" fill="currentColor"/></svg></button>
        <div class="vid-progress" role="group" aria-label="Slides"></div>
        <span class="vid-count"></span>
        <label class="vid-sel"><span class="sr-only">Speed</span><select class="vid-rate" title="Speed">
          <option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option>
        </select></label>
        <label class="vid-sel vid-voice-wrap"><span class="sr-only">Voice</span><select class="vid-voice" title="Voice"></select></label>
        <button class="vid-btn vid-full" type="button" aria-label="Full screen"><svg viewBox="0 0 24 24" width="19" height="19"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg></button>
      </div>
      <p class="vid-note" hidden></p>
      <p class="sr-only vid-live" aria-live="polite"></p>`;
    this.el = {
      stage: $(".vid-stage"), board: $(".vid-board"), kicker: $(".vb-kicker"), heading: $(".vb-heading"), items: $(".vb-items"),
      caption: $(".vid-caption"), cover: $(".vid-cover"), coverSub: $(".vc-txt small"), coverTitle: $(".vc-txt b"),
      play: $(".vid-play"), prev: $(".vid-prev"), next: $(".vid-next"), progress: $(".vid-progress"), count: $(".vid-count"),
      rate: $(".vid-rate"), voice: $(".vid-voice"), voiceWrap: $(".vid-voice-wrap"), full: $(".vid-full"), note: $(".vid-note"), live: $(".vid-live"),
    };
    const e = this.el;
    e.rate.value = String(this.rate);
    e.cover.addEventListener("click", () => this.play(true));
    e.play.addEventListener("click", () => (this.playing ? this.pause() : this.play()));
    e.prev.addEventListener("click", () => this.goto(this.s - 1));
    e.next.addEventListener("click", () => this.goto(this.s + 1));
    e.rate.addEventListener("change", () => {
      this.rate = Number(e.rate.value);
      localStorage.setItem("sb-rate", e.rate.value);
      this.restartLine();
      this.updateLength();
    });
    e.voice.addEventListener("change", () => {
      this.voice = this.voices.find((v) => v.voiceURI === e.voice.value) || null;
      if (this.voice) localStorage.setItem("sb-voice", this.voice.voiceURI);
      this.restartLine();
    });
    e.full.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else e.stage.requestFullscreen?.().catch(() => {});
    });
    e.stage.addEventListener("dblclick", () => e.full.click());
    this.root.addEventListener("keydown", (ev) => {
      if (ev.target.closest("select")) return;
      if (ev.key === " " || ev.key === "k") { ev.preventDefault(); this.playing ? this.pause() : this.play(); }
      if (ev.key === "ArrowRight") this.goto(this.s + 1);
      if (ev.key === "ArrowLeft") this.goto(this.s - 1);
    });
    if (!synth) {
      e.note.textContent = "This browser can't read aloud, so the video plays with captions only. Try Chrome, Edge or Safari for the voice.";
      e.note.hidden = false;
      e.voiceWrap.hidden = true;
    }
  }

  loadVoices() {
    const all = synth.getVoices();
    if (!all.length) return;
    const lang = this.english ? "en" : (navigator.language || "en").slice(0, 2);
    let pool = all.filter((v) => v.lang?.toLowerCase().startsWith(lang));
    if (!pool.length) pool = all;
    const score = (v) =>
      (MALE.test(v.name) ? 6 : 0) - (FEMALE.test(v.name) ? 6 : 0) + (/natural|neural|online/i.test(v.name) ? 3 : 0) +
      (/^en-(GB|US|NG)/i.test(v.lang) ? 1 : 0) + (v.default ? 0.5 : 0);
    this.voices = [...pool].sort((a, b) => score(b) - score(a));
    const saved = this.voices.find((v) => v.voiceURI === localStorage.getItem("sb-voice"));
    this.voice = saved || this.voices[0];
    this.el.voice.replaceChildren(...this.voices.map((v) =>
      el("option", { value: v.voiceURI, textContent: v.name.replace(/^(Microsoft|Google)\s+/, "").replace(/\s*-\s*.*$/, "").slice(0, 34) + ` (${v.lang})` })));
    this.el.voice.value = this.voice.voiceURI;
  }

  /** Loads a study set. Stops anything playing. */
  load(title, summary) {
    this.stop();
    this.slides = buildLesson(title, summary);
    const text = this.slides.flatMap((s) => s.lines.map((l) => l.say)).join(" ");
    this.english = looksEnglish(text);
    if (synth) this.loadVoices();
    this.words = wordCount(text);
    this.el.progress.replaceChildren(...this.slides.map((s, i) => {
      const b = el("button", { type: "button", className: "vid-seg", title: s.kicker === "Video summary" ? "Start" : s.kicker });
      b.setAttribute("aria-label", `Go to slide ${i + 1}: ${b.title}`);
      b.append(el("i"));
      b.addEventListener("click", () => this.goto(i));
      return b;
    }));
    this.s = 0;
    this.l = 0;
    this.renderSlide(true);
    this.el.coverTitle.textContent = "Watch the video summary";
    this.updateLength();
    this.el.cover.hidden = false;
    this.caption("");
  }

  updateLength() {
    const mins = Math.max(1, Math.round(this.words / (WPM * this.rate) + this.slides.length * 0.03));
    this.el.coverSub.textContent = `Mr. Sam explains it in about ${mins} minute${mins === 1 ? "" : "s"}${synth ? " · turn your sound on 🔊" : ""}`;
  }

  renderSlide(showAll = false) {
    const slide = this.slides[this.s];
    if (!slide) return;
    const e = this.el;
    e.board.classList.toggle("is-intro", Boolean(slide.intro));
    e.board.classList.toggle("is-terms", slide.items.some((i) => i.sub));
    e.board.classList.toggle("is-check", Boolean(slide.check));
    const chars = slide.items.reduce((n, i) => n + i.main.length + (i.sub?.length || 0), 0);
    e.board.style.setProperty("--fit", chars > 560 ? 0.74 : chars > 420 ? 0.84 : chars > 300 ? 0.93 : 1);
    e.kicker.textContent = slide.kicker;
    e.heading.textContent = slide.heading;
    e.items.start = slide.numbered || 1;
    e.items.classList.toggle("numbered", Boolean(slide.numbered));
    e.items.replaceChildren(...slide.items.map((it) =>
      el("li", {}, el("span", { className: "vb-main", textContent: it.main }), it.sub ? el("span", { className: "vb-sub", textContent: it.sub }) : null)));
    // Replay the board's entrance animation.
    e.board.classList.remove("enter");
    void e.board.offsetWidth;
    e.board.classList.add("enter");
    this.shown = 0;
    this.reveal(showAll ? slide.items.length : 0, showAll);
    [...e.progress.children].forEach((b, i) => {
      b.classList.toggle("done", i < this.s);
      b.classList.toggle("now", i === this.s);
      b.querySelector("i").style.width = i < this.s ? "100%" : "0";
    });
    e.count.textContent = `${this.s + 1} / ${this.slides.length}`;
    e.prev.disabled = this.s === 0;
    e.next.disabled = this.s >= this.slides.length - 1;
  }

  reveal(n, quiet = false) {
    this.shown = Math.max(this.shown, n);
    [...this.el.items.children].forEach((li, i) => {
      li.classList.toggle("on", i < this.shown);
      li.classList.toggle("current", !quiet && i === n - 1);
    });
  }

  caption(text) {
    this.el.caption.textContent = text;
    this.el.caption.hidden = !text;
  }

  talk(on) {
    this.root.classList.toggle("talking", on);
  }

  setPlaying(on) {
    this.playing = on;
    this.root.classList.toggle("playing", on);
    this.el.play.setAttribute("aria-label", on ? "Pause" : "Play");
    this.el.live.textContent = on ? "Playing" : "Paused";
  }

  play(fromCover = false) {
    if (!this.slides.length) return;
    if (this.finished || (fromCover && this.s === this.slides.length - 1 && this.l >= this.slides[this.s].lines.length)) {
      this.s = 0;
      this.l = 0;
      this.finished = false;
      this.renderSlide();
    } else if (this.l === 0) {
      this.renderSlide();
    }
    this.el.cover.hidden = true;
    synth?.cancel();
    this.setPlaying(true);
    const run = ++this.run;
    this.step(run);
  }

  pause() {
    if (!this.playing) return;
    this.run++;
    this.setPlaying(false);
    synth?.cancel();
    clearTimeout(this.timer);
    this.talk(false);
  }

  stop() {
    this.pause();
    this.finished = false;
  }

  /** After a voice or speed change: say the current sentence again with the new setting. */
  restartLine() {
    if (!this.playing) return;
    this.run++;
    synth?.cancel();
    clearTimeout(this.timer);
    const run = ++this.run;
    this.step(run);
  }

  goto(i) {
    if (i < 0 || i >= this.slides.length) return;
    const wasPlaying = this.playing;
    this.run++;
    synth?.cancel();
    clearTimeout(this.timer);
    this.talk(false);
    this.s = i;
    this.l = 0;
    this.finished = false;
    this.el.cover.hidden = true;
    this.renderSlide(!wasPlaying);
    if (wasPlaying) {
      const run = ++this.run;
      this.timer = setTimeout(() => this.step(run), 250);
    } else {
      this.caption("");
    }
  }

  step(run) {
    if (run !== this.run || !this.playing) return;
    const slide = this.slides[this.s];
    if (this.l >= slide.lines.length) {
      if (this.s >= this.slides.length - 1) return this.finish();
      this.s++;
      this.l = 0;
      this.renderSlide();
      this.caption("");
      this.timer = setTimeout(() => this.step(run), PAUSE_SLIDE / this.rate);
      return;
    }
    const line = slide.lines[this.l];
    if (line.reveal != null) this.reveal(line.reveal);
    this.caption(line.say);
    const seg = this.el.progress.children[this.s]?.querySelector("i");
    if (seg) seg.style.width = `${(this.l / slide.lines.length) * 100}%`;
    this.say(line.say, run, () => {
      this.l++;
      if (seg) seg.style.width = `${(this.l / slide.lines.length) * 100}%`;
      this.timer = setTimeout(() => this.step(run), PAUSE_LINE / this.rate);
    });
  }

  say(text, run, done) {
    const estimate = (wordCount(text) / (WPM * this.rate)) * 60000;
    if (!synth) {
      // Captions only: show each sentence for about as long as it would take to say.
      this.talk(true);
      this.timer = setTimeout(() => { this.talk(false); if (run === this.run) done(); }, estimate + 600);
      return;
    }
    const u = new SpeechSynthesisUtterance(mathToWords(text));
    if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang; }
    u.rate = this.rate;
    u.pitch = 0.95;
    let over = false;
    // Some browsers never fire "end": move on anyway after a generous wait.
    const watchdog = setTimeout(() => finish(), estimate * 2.5 + 4000);
    const finish = (cancelled = false) => {
      if (over) return;
      over = true;
      clearTimeout(watchdog);
      this.talk(false);
      if (!cancelled && run === this.run) done();
    };
    u.onstart = () => { if (run === this.run) this.talk(true); };
    u.onend = () => finish();
    u.onerror = (ev) => finish(ev.error === "interrupted" || ev.error === "canceled");
    synth.speak(u);
    if (synth.paused) synth.resume();
  }

  finish() {
    this.setPlaying(false);
    this.talk(false);
    this.finished = true;
    this.caption("");
    [...this.el.progress.children].forEach((b) => { b.classList.add("done"); b.querySelector("i").style.width = "100%"; });
    this.el.coverTitle.textContent = "Watch again";
    this.el.cover.hidden = false;
    this.onFinish?.();
  }
}
