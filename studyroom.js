// Virtual study rooms: friends join a private room with a code and study together. A shared Pomodoro timer,
// group flashcards, live quizzes, a group goal, a session chat and a quiet mode, so nobody studies alone.
// The database keeps the room (supabase/studyrooms.sql); this screen asks for its state every 2 seconds.
import { Battle } from "./battle.js";
import { battleQuestions } from "./duel.js";
import { looksLikePhone } from "./rooms.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const NAME_KEY = "sb-play-name", ROOM_KEY = "sb-study-room", QUIET_KEY = "sb-room-quiet";
const POLL_MS = 2000;

/** Seconds left on the shared timer at a moment (0 when it has run out or is stopped). */
export function timerLeft({ mode, started_at: startedAt, secs }, nowMs) {
  if (mode === "idle" || !startedAt) return 0;
  return Math.max(0, secs - (nowMs - new Date(startedAt).getTime()) / 1000);
}
export const mmss = (s) => { const v = Math.ceil(s); return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; };
/** "You", "You and Ada", "You, Ada and Tobi", "You, Ada and 3 others": who is studying here right now. */
export function together(members) {
  const here = members.filter((m) => m.here);
  const others = here.filter((m) => !m.me).map((m) => m.name);
  if (!others.length) return "You're the first one here. Invite your friends with the code!";
  const names = others.length <= 2 ? others : [...others.slice(0, 1), `${others.length - 1} others`];
  return `You${names.length === 1 ? " and " : ", "}${names.length === 1 ? names[0] : `${names[0]} and ${names[1]}`} are studying together right now.`;
}
/** Flashcards from a study set in the shape the room keeps: [{ f, b }], at most 60. */
export const roomDeck = (cards) => (Array.isArray(cards) ? cards : [])
  .filter((c) => c && String(c.front || "").trim() && String(c.back || "").trim()).slice(0, 60)
  .map((c) => ({ f: String(c.front).trim().slice(0, 600), b: String(c.back).trim().slice(0, 1200) }));
export const roomLink = (code) => `${location.origin}${location.pathname}#r=${code}`;
const invite = (s) => `📚 Come and study with me in "${s.title}" on Study Buddy! Shared timer, flashcards and quizzes. Room code ${s.code}: ${roomLink(s.code)}`;

const GOALS = { focus: "focus sessions together", cards: "flashcards known (everyone's)", custom: "" };

/**
 * o: { root, rpc(name, args), signedIn(), signIn(why), myName(), getSet() -> { title, quiz, flashcards } | null,
 *      toast, renderMath, confetti, onBack(), onFocusDone(), onGoal() }
 */
export class StudyRoom {
  constructor(o) { this.o = o; this.root = o.root; }

  get name() { return localStorage.getItem(NAME_KEY) || ""; }

  /** The lobby: make a room or join one with a code. */
  async start(code = "") {
    this.leave();
    if (!this.o.signedIn()) {
      this.after = code;
      this.o.signIn("Create a free account (or sign in) to study with friends. It takes a few seconds.");
      return;
    }
    const name = el("input", { className: "cg-input", maxLength: 30, placeholder: "e.g. Ada", value: this.name || (await this.o.myName().catch(() => "")), ariaLabel: "Your name" });
    const title = el("input", { className: "cg-input", maxLength: 80, placeholder: "e.g. BIO 101 exam squad", value: this.o.getSet()?.title?.slice(0, 80) || "", ariaLabel: "Room name" });
    const codeIn = el("input", { className: "cg-input bh-code-in", maxLength: 7, placeholder: "ABC234", value: code, ariaLabel: "Room code", autocomplete: "off" });
    codeIn.addEventListener("input", () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); });
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    const fail = (e, b) => { err.textContent = `⚠️ ${e.message || e}`; err.hidden = false; if (b) b.disabled = false; };
    const make = el("button", { type: "button", className: "btn", textContent: "＋ Open a new study room" });
    const join = el("button", { type: "button", className: "btn", textContent: "Join the room" });
    const remember = () => { try { localStorage.setItem(NAME_KEY, name.value.trim()); } catch { /* ignore */ } };
    make.addEventListener("click", async () => {
      if (!name.value.trim()) return fail("Type your name first.");
      make.disabled = true; err.hidden = true;
      try { const r = await this.o.rpc("sroom_create", { p_title: title.value, p_name: name.value }); remember(); this.enter(r.id); }
      catch (e) { fail(e, make); }
    });
    join.addEventListener("click", async () => {
      if (codeIn.value.length !== 6) return fail("The room code has 6 letters and numbers.");
      if (!name.value.trim()) return fail("Type your name first.");
      join.disabled = true; err.hidden = true;
      try { const id = await this.o.rpc("sroom_join", { p_code: codeIn.value, p_name: name.value }); remember(); this.enter(id); }
      catch (e) { fail(e, join); }
    });
    const last = JSON.parse(localStorage.getItem(ROOM_KEY) || "null");
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Back" });
    back.addEventListener("click", () => this.o.onBack());
    let again = "";
    if (last?.code && !code) {
      again = el("button", { type: "button", className: "btn btn-ghost", textContent: `↩ Back to “${last.title}” (${last.code})` });
      again.addEventListener("click", () => { codeIn.value = last.code; join.click(); });
    }
    this.root.replaceChildren(
      el("div", { className: "pg-head" }, back, el("h1", { textContent: "👥 Study rooms" })),
      el("p", { className: "sr-lead", textContent: "Study with friends, wherever they are. A shared focus timer, flashcards you go through together, live quizzes, a group goal and a chat for the breaks." }),
      el("label", { className: "bh-field sr-name" }, el("span", { textContent: "Your name in the room" }), name),
      el("div", { className: "sr-lobby" },
        el("div", { className: "card sr-lobby-card" }, el("h2", { textContent: "Join friends" }),
          el("label", { className: "bh-field" }, el("span", { textContent: "Room code" }), codeIn), join, again),
        el("div", { className: "card sr-lobby-card" }, el("h2", { textContent: "Start a room" }),
          el("label", { className: "bh-field" }, el("span", { textContent: "Room name" }), title), make,
          el("p", { className: "sv-note", textContent: "You'll get a code to share on WhatsApp. Up to 12 people." }))),
      err);
    (code ? name : codeIn).focus?.();
    if (code && name.value) join.click();
  }
  /** After signing in, carry on to the room they were opening. */
  resume() { if (this.after != null && this.o.signedIn()) { const c = this.after; this.after = null; this.start(c); } }

  leave() {
    clearTimeout(this.pollTimer);
    clearInterval(this.tickTimer);
    if (this.s) document.title = "Study | Study Buddy";
    this.id = null;
    this.s = null;
  }

  /* ---------- in the room ---------- */
  enter(id) {
    this.leave();
    this.id = id;
    this.since = 0;
    this.msgs = [];
    this.keys = {};
    this.offset = 0;
    this.quiet = localStorage.getItem(QUIET_KEY) === "1";
    this.build();
    this.poll();
    this.tickTimer = setInterval(() => this.tick(), 250);
  }

  async rpc(name, args) {
    try { return await this.o.rpc(name, { r: this.id, ...args }); }
    catch (e) { this.o.toast(e.message || "That didn't work this time. Please try again."); throw e; }
  }

  async poll() {
    const id = this.id;
    if (!id) return;
    clearTimeout(this.pollTimer);
    const sent = Date.now();
    try {
      const s = await this.o.rpc("sroom_state", { r: id, since: this.since });
      if (id !== this.id) return;
      this.offset = new Date(s.now).getTime() - (sent + Date.now()) / 2;
      if (this.s && s.sessions > this.s.sessions) { this.chime(); this.o.onFocusDone?.(); }
      if (this.s && s.goal.target && s.goal.done >= s.goal.target && this.s.goal.done < s.goal.target) { this.o.confetti?.(); this.o.onGoal?.(); }
      for (const m of s.messages) if (m.id > this.since) { this.msgs.push(m); this.since = m.id; }
      this.msgs = this.msgs.slice(-150);
      try { localStorage.setItem(ROOM_KEY, JSON.stringify({ code: s.code, title: s.title })); } catch { /* ignore */ }
      const first = !this.s;
      this.s = s;
      this.render(!first && s.messages.some((m) => !m.me && m.kind === "msg"));
    } catch (e) {
      if (!this.s) { this.root.replaceChildren(el("div", { className: "card" }, el("p", { className: "xm-err", textContent: `⚠️ ${e.message}` }))); this.id = null; return; }
    }
    this.pollTimer = setTimeout(() => this.poll(), document.hidden ? POLL_MS * 4 : POLL_MS);
  }

  /** A soft two-note chime when a focus session or break ends (not in quiet mode). */
  chime() {
    if (this.quiet) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        const t = ac.currentTime + i * 0.25;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.start(t); o.stop(t + 0.65);
      });
      setTimeout(() => ac.close(), 1500);
    } catch { /* no sound on this device */ }
  }

  build() {
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Leave" });
    back.addEventListener("click", () => { this.leave(); this.o.onBack(); });
    this.ui = {
      title: el("h1", { className: "sr-title" }),
      code: el("div", { className: "sr-code" }),
      people: el("div", { className: "sr-people" }),
      together: el("p", { className: "sr-together", role: "status" }),
      quietBtn: el("button", { type: "button", className: "btn btn-sm sr-quiet-btn" }),
      quietNote: el("p", { className: "sr-quiet-note", hidden: true, textContent: "🤫 Quiet study mode: the chat is hidden and sounds are off. Your friends see that you're heads-down." }),
      timer: el("div", { className: "card sr-timer" }),
      goal: el("div", { className: "card sr-goal" }),
      tabs: el("div", { className: "bh-tabs", role: "tablist" }),
      pane: el("div", { className: "sr-pane" }),
    };
    this.ui.quietBtn.addEventListener("click", () => this.setQuiet(!this.quiet));
    this.tab = this.tab || "cards";
    this.root.replaceChildren(
      el("div", { className: "sr-top" }, back, el("div", { className: "sr-top-main" }, this.ui.title, this.ui.code), this.ui.quietBtn),
      el("div", { className: "card sr-presence" }, this.ui.together, this.ui.people),
      this.ui.quietNote,
      el("div", { className: "sr-grid" },
        el("div", { className: "sr-side" }, this.ui.timer, this.ui.goal),
        el("div", { className: "card sr-main" }, this.ui.tabs, this.ui.pane)));
  }

  async setQuiet(on) {
    this.quiet = on;
    try { localStorage.setItem(QUIET_KEY, on ? "1" : "0"); } catch { /* ignore */ }
    if (on && this.tab === "chat") this.tab = "cards";
    this.keys = {};
    this.render();
    await this.rpc("sroom_status", { p_status: on ? "quiet" : "studying" }).catch(() => {});
    this.poll();
  }

  /** Redraws only the parts whose data changed (keeps typing and buttons steady). */
  render(newChat) {
    const s = this.s;
    if (!s || !this.ui) return;
    const part = (k, data, fn) => { const key = JSON.stringify(data); if (this.keys[k] !== key) { this.keys[k] = key; fn(); } };
    part("head", [s.title, s.code, this.quiet], () => {
      this.ui.title.textContent = s.title;
      const wa = el("a", { className: "btn btn-sm ch-btn", href: `https://wa.me/?text=${encodeURIComponent(invite(s))}`, target: "_blank", rel: "noopener", textContent: "📲 Invite" });
      const copy = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "🔗 Copy" });
      copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(invite(s)); this.o.toast("Invitation copied.", "🔗"); } catch { this.o.toast(roomLink(s.code), "🔗"); } });
      this.ui.code.replaceChildren(el("span", {}, "Room code ", el("b", { className: "sr-code-v", textContent: s.code })), wa, copy);
      this.ui.quietBtn.textContent = this.quiet ? "🔔 Leave quiet mode" : "🤫 Quiet mode";
      this.ui.quietBtn.setAttribute("aria-pressed", String(this.quiet));
      this.ui.quietNote.hidden = !this.quiet;
      this.root.classList.toggle("sr-is-quiet", this.quiet);
    });
    part("people", s.members, () => {
      this.ui.together.textContent = together(s.members);
      this.ui.people.replaceChildren(...s.members.map((m) => el("span", { className: `sr-person${m.here ? " here" : ""}${m.status === "quiet" ? " quiet" : ""}`, title: m.here ? (m.status === "quiet" ? `${m.name} is in quiet mode` : `${m.name} is here`) : `${m.name} stepped away` },
        el("i", { className: "sr-dot", ariaHidden: "true" }), m.me ? `${m.name} (you)` : m.name, m.status === "quiet" ? " 🤫" : "", m.knew ? el("small", { textContent: ` · ${m.knew} 🃏` }) : "")));
    });
    part("timer", [s.mode, s.started_at, s.focus_min, s.break_min, s.sessions], () => this.drawTimer());
    part("goal", s.goal, () => this.drawGoal());
    part("tabs", [this.tab, this.quiet, this.unread || 0], () => this.drawTabs());
    if (newChat && this.tab !== "chat" && !this.quiet) { this.unread = (this.unread || 0) + 1; this.keys.tabs = ""; this.drawTabs(); }
    if (this.tab === "cards") part("pane", ["cards", s.deck_n, s.card, s.flipped, s.front, s.back, s.deck_title], () => this.drawCards());
    if (this.tab === "quiz") part("pane", ["quiz", s.battle], () => this.drawQuiz());
    if (this.tab === "chat") part("pane", ["chat", this.since], () => this.drawChat());
  }

  tick() {
    const s = this.s;
    if (!s || !this.ui?.clock) return;
    const left = timerLeft(s, Date.now() + this.offset);
    this.ui.clock.textContent = mmss(s.mode === "idle" ? s.focus_min * 60 : left);
    if (this.ui.ring) this.ui.ring.style.setProperty("--p", s.mode === "idle" ? 0 : 1 - left / s.secs);
    document.title = s.mode === "idle" ? "Study room | Study Buddy" : `${mmss(left)} ${s.mode === "focus" ? "Focus" : "Break"} | Study room`;
    if (s.mode !== "idle" && left <= 0 && this.doneFor !== s.started_at) {
      this.doneFor = s.started_at;
      this.o.rpc("sroom_timer_done", { r: this.id, p_started: s.started_at }).catch(() => {}).finally(() => this.poll());
    }
  }

  drawTimer() {
    const s = this.s;
    const label = { idle: "Ready when you are", focus: "🎯 Focus time, everyone", break: "☕ Break time" }[s.mode];
    this.ui.clock = el("div", { className: "sr-clock", role: "timer", ariaLive: "off" });
    this.ui.ring = el("div", { className: `sr-ring sr-${s.mode}` }, this.ui.clock);
    const btn = (text, mode, cls = "btn") => {
      const b = el("button", { type: "button", className: cls, textContent: text });
      b.addEventListener("click", () => this.rpc("sroom_timer", { p_mode: mode, p_focus: Number(len.value), p_break: Number(brk.value) }).then(() => this.poll(), () => {}));
      return b;
    };
    const len = el("select", { className: "cg-input", ariaLabel: "Focus minutes" }, ...[15, 25, 45, 50].map((m) => el("option", { value: m, textContent: `${m} min focus`, selected: m === s.focus_min })));
    const brk = el("select", { className: "cg-input", ariaLabel: "Break minutes" }, ...[5, 10, 15].map((m) => el("option", { value: m, textContent: `${m} min break`, selected: m === s.break_min })));
    this.ui.timer.replaceChildren(
      el("div", { className: "sr-timer-h" }, el("h2", { textContent: "Shared focus timer" }), el("small", { textContent: s.sessions ? `${s.sessions} session${s.sessions === 1 ? "" : "s"} done together` : "Everyone sees the same clock" })),
      this.ui.ring,
      el("p", { className: "sr-mode", textContent: label }),
      el("div", { className: "sr-timer-btns" },
        s.mode === "focus" ? btn("⏹ Stop", "idle", "btn btn-ghost") : btn(`▶ Start focus`, "focus"),
        s.mode === "idle" ? btn("☕ Break", "break", "btn btn-ghost") : s.mode === "break" ? btn("⏹ End break", "idle", "btn btn-ghost") : ""),
      el("div", { className: "sr-timer-set" }, len, brk));
    this.tick();
  }

  drawGoal() {
    const g = this.s.goal;
    const box = this.ui.goal;
    if (this.editGoal || !g.target) {
      const kind = el("select", { className: "cg-input", ariaLabel: "Kind of goal" },
        el("option", { value: "focus", textContent: "Focus sessions together", selected: g.kind === "focus" }),
        el("option", { value: "cards", textContent: "Flashcards we know", selected: g.kind === "cards" }),
        el("option", { value: "custom", textContent: "Our own goal (tick it by hand)", selected: g.kind === "custom" }));
      const text = el("input", { className: "cg-input", maxLength: 120, placeholder: "e.g. Finish chapter 3 before the test", value: g.text, ariaLabel: "Goal" });
      const target = el("input", { className: "cg-input", type: "number", min: 1, max: 500, value: g.target || 4, ariaLabel: "Target" });
      const save = el("button", { type: "button", className: "btn btn-sm", textContent: "Set the goal" });
      save.addEventListener("click", () => this.rpc("sroom_goal", { p_kind: kind.value, p_text: text.value, p_target: Number(target.value) })
        .then(() => { this.editGoal = false; this.keys.goal = ""; this.poll(); }, () => {}));
      box.replaceChildren(el("h2", { textContent: "🎯 Group goal" }),
        el("p", { className: "sv-note", textContent: "Pick something to reach together today." }),
        kind, text, el("label", { className: "sr-target" }, el("span", { textContent: "Target" }), target), save);
      return;
    }
    const pct = Math.min(100, Math.round((g.done / g.target) * 100));
    const edit = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Change" });
    edit.addEventListener("click", () => { this.editGoal = true; this.keys.goal = ""; this.drawGoal(); });
    const add = g.kind === "custom" && g.done < g.target ? el("button", { type: "button", className: "btn btn-sm", textContent: "✅ +1" }) : "";
    if (add) add.addEventListener("click", () => this.rpc("sroom_goal_add", {}).then(() => this.poll(), () => {}));
    box.replaceChildren(
      el("div", { className: "sr-timer-h" }, el("h2", { textContent: "🎯 Group goal" }), edit),
      el("p", { className: "sr-goal-text", textContent: g.text || `${g.target} ${GOALS[g.kind]}` }),
      el("div", { className: "xp-bar big", role: "progressbar", ariaValueMin: "0", ariaValueMax: String(g.target), ariaValueNow: String(g.done) }, el("i", { style: `width:${pct}%` })),
      el("p", { className: "pg-note", textContent: g.done >= g.target ? "🏆 Goal reached! Amazing teamwork." : `${g.done} of ${g.target} ${GOALS[g.kind] || "done"}` }),
      add);
  }

  drawTabs() {
    const T = [["cards", "🃏 Flashcards"], ["quiz", "⚔️ Live quiz"], ...(this.quiet ? [] : [["chat", `💬 Chat${this.unread ? ` (${this.unread})` : ""}`]])];
    this.ui.tabs.replaceChildren(...T.map(([id, label]) => {
      const b = el("button", { type: "button", role: "tab", className: "bh-tab", textContent: label, ariaSelected: String(id === this.tab) });
      b.addEventListener("click", () => { this.tab = id; if (id === "chat") this.unread = 0; this.keys.pane = ""; this.keys.tabs = ""; this.render(); });
      return b;
    }));
  }

  shareDeckBtn(text = "🃏 Share flashcards from my study set") {
    const set = this.o.getSet();
    const deck = roomDeck(set?.flashcards);
    const b = el("button", { type: "button", className: "btn", textContent: text, disabled: !deck.length });
    b.addEventListener("click", () => this.rpc("sroom_deck", { p_title: set.title, p_cards: deck }).then(() => this.poll(), () => {}));
    return deck.length ? b : el("p", { className: "sv-note", textContent: "Open one of your study sets first (in another tab, or before entering the room), then share its flashcards here." });
  }

  drawCards() {
    const s = this.s;
    if (!s.deck_n) {
      this.ui.pane.replaceChildren(el("div", { className: "bh-empty" },
        el("p", { textContent: "Go through flashcards together: everyone sees the same card, and anyone can flip it or move on." }),
        this.shareDeckBtn()));
      return;
    }
    const act = (action, knew = false) => this.o.rpc("sroom_card", { r: this.id, p_action: action, p_at: s.card, p_knew: knew }).then(() => this.poll(), (e) => this.o.toast(e.message));
    const card = el("button", { type: "button", className: `sr-card${s.flipped ? " flipped" : ""}`, ariaLabel: s.flipped ? "Answer shown. Tap to see the question" : "Tap to show the answer" },
      el("small", { textContent: s.flipped ? "Answer" : "Question" }), el("p", { textContent: s.flipped ? s.back : s.front }));
    card.addEventListener("click", () => act("flip"));
    const prev = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Back", disabled: s.card === 0 });
    prev.addEventListener("click", () => act("prev"));
    const no = el("button", { type: "button", className: "btn btn-ghost", textContent: "Not yet" });
    no.addEventListener("click", () => act("next", false));
    const yes = el("button", { type: "button", className: "btn", textContent: "✓ I knew it" });
    yes.addEventListener("click", () => act("next", true));
    this.ui.pane.replaceChildren(
      el("div", { className: "sr-card-h" }, el("span", { textContent: `${s.deck_title} · card ${s.card + 1} of ${s.deck_n}` }), prev),
      card,
      s.flipped ? el("div", { className: "sr-card-btns" }, no, yes) : el("p", { className: "sv-note", textContent: "Say your answer out loud (or in the chat), then flip. Moving the card moves it for everyone." }),
      el("details", { className: "sr-more" }, el("summary", { textContent: "Use different flashcards" }), this.shareDeckBtn("🃏 Share my open study set's flashcards instead")));
    this.o.renderMath?.(this.ui.pane);
  }

  drawQuiz() {
    const s = this.s, b = s.battle;
    const open = (id, joined) => new Battle({ id, joined, closeText: "Back to the room", rpc: this.o.rpc, toast: this.o.toast, renderMath: this.o.renderMath, confetti: this.o.confetti }).open();
    if (b && !b.over) {
      const join = el("button", { type: "button", className: "btn battle-btn", textContent: b.waiting ? "⚔️ Join the live quiz" : "⚔️ Watch the live quiz" });
      join.addEventListener("click", async () => {
        try {
          if (b.waiting) await this.o.rpc("battle_join_code", { p_code: b.code, p_name: s.me.name });
          open(b.id, b.waiting);
        } catch (e) { if (/already|joined/i.test(e.message)) open(b.id, true); else this.o.toast(e.message); }
      });
      this.ui.pane.replaceChildren(el("div", { className: "bt-center" },
        el("div", { className: "sv-big", textContent: "⚔️", ariaHidden: "true" }),
        el("h3", { textContent: `Live quiz: ${b.title}` }),
        el("p", { className: "bt-sub", textContent: b.waiting ? "Waiting for players. The person who started it presses Start when everyone is in." : "It's on now! You can watch, and join the next one from the start." }),
        join));
      return;
    }
    const set = this.o.getSet();
    const qs = set ? battleQuestions(set.quiz) : [];
    const go = el("button", { type: "button", className: "btn battle-btn", textContent: "⚔️ Start a live quiz for the room", disabled: qs.length < 3 });
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        const r = await this.o.rpc("battle_host", { p_kind: "group", p_title: set.title.slice(0, 200), p_course: "", p_questions: qs, p_seconds: 20, p_name: s.me.name });
        await this.o.rpc("sroom_quiz", { r: this.id, b: r.id });
        this.poll();
        open(r.id, true);
      } catch (e) { this.o.toast(e.message); go.disabled = false; }
    });
    this.ui.pane.replaceChildren(el("div", { className: "bt-center" },
      el("p", { textContent: b?.over ? "🏁 The last quiz is over. Ready for another one?" : "Quiz each other live: everyone gets the same questions at the same moment, and the fastest right answers win." }),
      qs.length >= 3 ? go : el("p", { className: "sv-note", textContent: "Open one of your study sets first: its quiz becomes the room's live quiz." }),
      qs.length >= 3 ? el("p", { className: "sv-note", textContent: `${qs.length} questions from “${set.title}”, 20 seconds each. Points count on the weekly battle leaderboard.` }) : ""));
  }

  drawChat() {
    const list = el("ol", { className: "sr-chat", ariaLive: "polite" }, ...this.msgs.map((m) => el("li", { className: `sr-msg ${m.kind}${m.me ? " me" : ""}` },
      m.kind === "msg" ? el("b", { textContent: m.me ? "You" : m.name }) : "",
      el("span", { textContent: m.body }),
      el("small", { textContent: new Date(m.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) }))));
    const box = this.ui.pane.querySelector(".sr-say input");
    const keep = box ? { value: box.value, focus: document.activeElement === box } : { value: "", focus: false };
    const input = el("input", { className: "cg-input", maxLength: 500, placeholder: this.s.mode === "focus" ? "Focus time: keep it short 😉" : "Say something to the room…", ariaLabel: "Message", value: keep.value });
    const send = el("button", { type: "submit", className: "btn btn-sm", textContent: "Send" });
    const form = el("form", { className: "sr-say" }, input, send);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      if (looksLikePhone(v)) return this.o.toast("For everyone's safety, phone numbers can't be shared in study rooms.", "🔒");
      send.disabled = true;
      try { await this.rpc("sroom_say", { p_body: v }); input.value = ""; this.poll(); } catch { /* toast shown */ }
      send.disabled = false;
      input.focus();
    });
    this.ui.pane.replaceChildren(list, form);
    list.scrollTop = list.scrollHeight;
    if (keep.focus) input.focus();
  }
}
