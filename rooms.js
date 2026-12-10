// Class chat rooms: one room per course per school ("UNILAG · CSC 201"), open to every signed-in student.
// Messages live in Supabase (supabase/rooms.sql). New messages are checked every few seconds while a room is open.
import * as auth from "./auth.js";
import { renderMarkdown } from "./markdown.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const KEY = "sb-rooms";
const POLL_MS = 4000;
const PAGE = 50;
const MAX_LEN = 2000;
const ERR = { offline: "Couldn't reach the class chat. Check your internet connection.", failed: "Couldn't load or send in the class chat. Please try again." };
const db = (path, opts = {}) => auth.rest(path, { ...ERR, ...opts });

/** "csc201", "CSC-201" → "CSC 201"; "" if it isn't a course code. */
export function normCode(s) {
  const m = String(s || "").toUpperCase().replace(/\s+/g, " ").trim().match(/^([A-Z]{2,5})\s*-?\s*(\d{3}[A-Z]?)$/);
  return m ? `${m[1]} ${m[2]}` : "";
}
/** "University of Lagos (UNILAG)" → "UNILAG"; a school without a short name keeps its full name. */
export function schoolKey(uni) {
  const t = String(uni || "").trim().replace(/\s+/g, " ");
  if (!t) return "";
  const m = t.match(/\(([A-Za-z0-9-]{2,15})\)$/);
  return (m ? m[1] : t).toUpperCase().slice(0, 80);
}
export const roomKey = (school, code) => `${school} · ${code}`;
/** True if the text seems to contain a phone number (Nigerian or any long run of digits). */
export const looksLikePhone = (t) => /(?:\+?234|\b0)[\s-]?[789][01](?:[\s-]?\d){8}\b/.test(t) || /(?:\d[\s().-]?){11,}/.test(t);
/** The class chat as context for the AI: "Name: message" lines, newest kept, at most `max` characters. */
export function chatContext(msgs, max = 12000) {
  const lines = [];
  let size = 0;
  for (const m of [...msgs].reverse()) {
    if (m.deleted || m.hidden || m.kind === "set") continue;
    const line = `${m.kind === "ai" ? "Study Buddy (AI)" : m.name}: ${m.body.replace(/\s+/g, " ").slice(0, 800)}`;
    if (size + line.length > max) break;
    lines.unshift(line);
    size += line.length + 1;
  }
  return lines.join("\n");
}

function when(iso) {
  const d = new Date(iso);
  const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${t}`;
}
const enc = (v) => encodeURIComponent(v);
const inList = (vals) => `(${vals.map((v) => `"${v.replace(/"/g, "")}"`).join(",")})`;

export class RoomsPage {
  /**
   * o: { onBack, signIn, loadCatalogue, askAI({ title, text, question }) → answer text,
   *      listSets() → [{ id, title }], shareSet(id) → shared set id, openShared(setId, btn), toast(msg) }
   */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.s = this.load();
    this.room = null;
    this.msgs = [];
    this.timer = null;
    this.visible = false;
    this.me = null;
    this.myName = null;
    this.replyTo = null;
    this.polls = 0;
    document.addEventListener("visibilitychange", () => this.schedule(true));
  }

  load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
    return { school: s.school || "", extra: Array.isArray(s.extra) ? s.extra : [], blocked: Array.isArray(s.blocked) ? s.blocked : [], seen: s.seen || {} };
  }
  save() { localStorage.setItem(KEY, JSON.stringify(this.s)); }

  /** The CGPA page's university and courses, so students don't set them up twice. */
  cgpa() {
    try { return JSON.parse(localStorage.getItem("sb-cgpa")) || {}; } catch { return {}; }
  }

  /** Shows the rooms list, or straight into one course's room (it's added to the list if it's new). */
  show(code) {
    this.visible = true;
    if (!this.s.school) this.s.school = schoolKey(this.cgpa().find?.uni);
    code = normCode(code);
    if (code && this.s.school && auth.user()) {
      if (!this.codes().has(code)) { this.s.extra.push(code); this.save(); }
      this.openRoom(code);
    } else {
      this.renderHome();
    }
  }
  hide() {
    this.visible = false;
    clearTimeout(this.timer);
  }

  frame(...kids) {
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← Back" });
    back.addEventListener("click", () => this.o.onBack());
    this.root.replaceChildren(
      el("div", { className: "rm-head" }, back,
        el("h1", { textContent: "💬 Class chat" }),
        el("p", { className: "cg-sub", textContent: "A room for each of your courses, shared with everyone at your school taking it. Ask when you're stuck, help others, share study sets, and type @StudyBuddy for an AI answer." })),
      ...kids);
  }

  /* ---------- home: sign in, name, school, then the list of rooms ---------- */
  async renderHome() {
    this.room = null;
    clearTimeout(this.timer);
    if (!auth.enabled()) return this.frame(el("div", { className: "card rm-card" }, el("p", { textContent: "Class chat needs accounts, and they aren't switched on in this copy of the app (demo mode)." })));
    if (!auth.user()) {
      const b = el("button", { type: "button", className: "btn", textContent: "Sign in or create a free account" });
      b.addEventListener("click", () => this.o.signIn());
      return this.frame(el("div", { className: "card rm-card" }, el("h2", { textContent: "Sign in to chat with your classmates" }),
        el("p", { textContent: "Class chat is for signed-in students, so everyone in a room has an account and can be reported if they misbehave." }), b));
    }
    this.frame(el("div", { className: "card rm-card" }, el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Opening class chat…")));
    try {
      this.me = auth.userId();
      if (this.myName == null) this.myName = (await db(`chat_names?user_id=eq.${enc(this.me)}&select=name`))?.[0]?.name || "";
    } catch (e) {
      return this.frame(this.errorCard(e, () => this.renderHome()));
    }
    if (!this.myName) return this.nameForm();
    if (!this.s.school) return this.schoolForm();
    this.roomList();
  }

  errorCard(e, retry) {
    const b = el("button", { type: "button", className: "btn btn-ghost", textContent: "Try again" });
    b.addEventListener("click", retry);
    const setup = e?.status === 404 || /relation|does not exist|schema cache/i.test(e?.message || "");
    return el("div", { className: "card rm-card" }, el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${setup ? "Class chat isn't set up on the server yet." : e.message}` }), b);
  }

  nameForm(change = false) {
    const input = el("input", { className: "cg-input", value: this.myName || "", maxLength: 40, placeholder: "e.g. Tobi A. or Ada from 200L", ariaLabel: "Your chat name" });
    const save = el("button", { type: "submit", className: "btn", textContent: "Save my name" });
    const out = el("p", { className: "xm-err", role: "alert", hidden: true });
    const form = el("form", { className: "rm-form" }, el("label", { className: "cg-field" }, el("span", { textContent: "Your name in class chat" }), input), save, out);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const name = input.value.trim().replace(/\s+/g, " ");
      out.hidden = true;
      if (name.length < 2) { out.textContent = "⚠️ Use at least 2 letters."; out.hidden = false; return; }
      save.disabled = true;
      try {
        if (this.myName) await db(`chat_names?user_id=eq.${enc(this.me)}`, { method: "PATCH", body: { name } });
        else await db("chat_names", { method: "POST", body: { name } });
        this.myName = name;
        this.renderHome();
      } catch (e) {
        out.textContent = `⚠️ ${e.message}`;
        out.hidden = false;
        save.disabled = false;
      }
    });
    this.frame(el("div", { className: "card rm-card" },
      el("h2", { textContent: change ? "Change your chat name" : "Choose your chat name" }),
      el("p", { className: "cg-sub", textContent: "Classmates see this name next to your messages. Your email is never shown. New messages use the new name." }),
      form));
    input.focus();
  }

  async schoolForm() {
    const input = el("input", { className: "cg-input", value: this.cgpa().find?.uni || "", placeholder: "Type to search, e.g. UNILAG", ariaLabel: "Your university", autocomplete: "off" });
    input.setAttribute("list", "rm-unis");
    const list = el("datalist", { id: "rm-unis" });
    const save = el("button", { type: "submit", className: "btn", textContent: "Continue" });
    const form = el("form", { className: "rm-form" }, el("label", { className: "cg-field" }, el("span", { textContent: "Your university" }), input), list, save);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const key = schoolKey(input.value);
      if (key.length < 2) return input.focus();
      this.s.school = key;
      this.save();
      this.renderHome();
    });
    this.frame(el("div", { className: "card rm-card" }, el("h2", { textContent: "Which school are you in?" }),
      el("p", { className: "cg-sub", textContent: "You'll join the rooms for your courses at this school. Pick it from the list so you land in the same rooms as your classmates." }), form));
    try {
      const cat = await this.o.loadCatalogue();
      list.replaceChildren(...cat.universities.map(([name, short]) => el("option", { value: short ? `${name} (${short})` : name })));
    } catch {}
  }

  /** Course codes for the rooms list: the CGPA page's courses, then rooms the student added. */
  codes() {
    const titles = new Map();
    for (const c of this.cgpa().courses || []) {
      const code = normCode(c.name);
      if (code && !titles.has(code)) titles.set(code, c.title || "");
    }
    for (const code of this.s.extra) if (!titles.has(code)) titles.set(code, "");
    return titles;
  }

  async roomList() {
    const codes = this.codes();
    const list = el("div", { className: "rm-rooms" });
    const add = el("input", { className: "cg-input", placeholder: "Course code, e.g. CSC 201", ariaLabel: "Course code", maxLength: 12 });
    const addBtn = el("button", { type: "submit", className: "btn", textContent: "Open room" });
    const addErr = el("p", { className: "xm-err", role: "alert", hidden: true });
    const addForm = el("form", { className: "rm-add" }, add, addBtn);
    addForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const code = normCode(add.value);
      if (!code) { addErr.textContent = "⚠️ Type a course code like CSC 201."; addErr.hidden = false; return; }
      if (!codes.has(code)) { this.s.extra.push(code); this.save(); }
      this.openRoom(code);
    });
    const link = (text, fn) => { const b = el("button", { type: "button", className: "linkish", textContent: text }); b.addEventListener("click", fn); return b; };
    const blocked = this.s.blocked.length;
    this.frame(
      el("div", { className: "card rm-card" },
        el("div", { className: "rm-who" },
          el("span", {}, "You're ", el("b", { textContent: this.myName }), " at ", el("b", { textContent: this.s.school })),
          link("Change name", () => this.nameForm(true)), link("Change school", () => { this.s.school = ""; this.save(); this.schoolForm(); }),
          blocked ? link(`Unblock ${blocked} ${blocked > 1 ? "people" : "person"}`, () => { if (confirm("Show messages from everyone you blocked again?")) { this.s.blocked = []; this.save(); this.roomList(); } }) : ""),
        el("h2", { textContent: "Your course rooms" }),
        codes.size ? list : el("p", { className: "cg-sub", textContent: "Add your courses on the CGPA page and their rooms appear here, or open a room by course code below." }),
        el("p", { className: "rm-label", textContent: "Open another course's room" }), addForm, addErr),
      el("div", { className: "card rm-card rm-rules" },
        el("h2", { textContent: "Room rules" }),
        el("ul", {},
          el("li", { textContent: "Be kind and helpful. No insults, threats or bullying." }),
          el("li", { textContent: "Don't share exam leaks, other people's work to copy, or anything you wouldn't show your lecturer." }),
          el("li", { textContent: "Keep phone numbers and personal details out of rooms: everyone at your school can read them." }),
          el("li", { textContent: "Report messages that break these rules. A message reported by 3 people is hidden." }))));
    if (!codes.size) return;
    const rows = [...codes].map(([code, title]) => {
      const b = el("button", { type: "button", className: "rm-room" },
        el("span", { className: "rm-room-code", textContent: code }),
        el("span", { className: "rm-room-title", textContent: title || "Course room" }),
        el("span", { className: "rm-room-note" }));
      b.dataset.room = roomKey(this.s.school, code);
      b.addEventListener("click", () => this.openRoom(code));
      if (this.s.extra.includes(code)) {
        const x = el("button", { type: "button", className: "cg-del", textContent: "✕", ariaLabel: `Remove ${code} from your list`, title: "Remove from your list" });
        x.addEventListener("click", () => { this.s.extra = this.s.extra.filter((c) => c !== code); this.save(); this.roomList(); });
        return el("div", { className: "rm-room-row" }, b, x);
      }
      return el("div", { className: "rm-room-row" }, b);
    });
    list.replaceChildren(...rows);
    // Latest activity in each room, for "new messages" dots.
    try {
      const keys = [...codes.keys()].map((c) => roomKey(this.s.school, c));
      const recent = await db(`room_messages?select=room,id,created_at&room=in.${enc(inList(keys))}&order=id.desc&limit=300`);
      const latest = new Map();
      for (const r of recent || []) if (!latest.has(r.room)) latest.set(r.room, r);
      for (const b of list.querySelectorAll(".rm-room")) {
        const r = latest.get(b.dataset.room);
        const note = b.querySelector(".rm-room-note");
        if (!r) { note.textContent = "No messages yet. Start it!"; continue; }
        const fresh = r.id > (this.s.seen[b.dataset.room] || 0);
        note.replaceChildren(fresh ? el("span", { className: "rm-dot", ariaHidden: "true" }) : "", `${fresh ? "New messages · " : "Last message "}${when(r.created_at)}`);
      }
    } catch {}
  }

  /* ---------- one room ---------- */
  async openRoom(code) {
    this.room = roomKey(this.s.school, code);
    this.code = code;
    this.msgs = [];
    this.pins = [];
    this.replyTo = null;
    this.more = false;
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← All rooms" });
    back.addEventListener("click", () => this.renderHome());
    this.listBox = el("div", { className: "rm-list", role: "log", ariaLive: "polite", ariaLabel: `Messages in ${code}` });
    this.pinBox = el("div", { className: "rm-pins", hidden: true });
    this.composer = this.makeComposer();
    this.root.replaceChildren(el("div", { className: "rm-room-head" }, back,
      el("div", {}, el("h1", { textContent: code }), el("p", { className: "cg-sub", textContent: `${this.s.school} · everyone at your school taking ${code}` }))),
    el("div", { className: "card rm-chat" }, this.pinBox, this.listBox, this.composer));
    this.listBox.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Loading messages…"));
    try {
      this.me ||= auth.userId();
      if (!this.myName) this.myName = (await db(`chat_names?user_id=eq.${enc(this.me)}&select=name`))?.[0]?.name || "";
      if (!this.myName) return this.nameForm();
      const rows = await db(`room_messages?room=eq.${enc(this.room)}&select=*&order=id.desc&limit=${PAGE}`);
      this.more = rows.length === PAGE;
      this.msgs = rows.reverse();
      await this.loadPins();
    } catch (e) {
      this.listBox.replaceChildren(this.errorCard(e, () => this.openRoom(code)));
      return;
    }
    this.draw(true);
    this.schedule();
  }

  async loadPins() {
    this.pins = await db(`room_messages?room=eq.${enc(this.room)}&pinned_until=gt.${enc(new Date().toISOString())}&select=*&order=id.desc&limit=3`);
    this.drawPins();
  }

  schedule(now = false) {
    clearTimeout(this.timer);
    if (!this.room || !this.visible || document.hidden) return;
    this.timer = setTimeout(() => this.poll().finally(() => this.schedule()), now ? 200 : POLL_MS);
  }

  async poll() {
    const room = this.room;
    if (!room) return;
    try {
      const last = this.msgs.at(-1)?.id || 0;
      const fresh = await db(`room_messages?room=eq.${enc(room)}&id=gt.${last}&select=*&order=id.asc&limit=100`);
      if (room !== this.room) return;
      this.polls++;
      let changed = false;
      if (fresh.length) { this.merge(fresh); changed = true; }
      // Every ~30 seconds, pick up changes to recent messages: deletions, answers chosen, reports, pins.
      if (this.polls % 8 === 0 && this.msgs.length) {
        const recent = await db(`room_messages?room=eq.${enc(room)}&id=gte.${this.msgs.at(-Math.min(PAGE, this.msgs.length)).id}&select=*&order=id.asc`);
        if (room !== this.room) return;
        const cut = this.msgs.at(-Math.min(PAGE, this.msgs.length)).id;
        this.msgs = [...this.msgs.filter((m) => m.id < cut), ...recent];
        await this.loadPins();
        changed = true;
      }
      if (changed) this.draw();
    } catch {
      // offline or a hiccup: try again next time
    }
  }

  merge(rows) {
    const byId = new Map(this.msgs.map((m) => [m.id, m]));
    for (const r of rows) byId.set(r.id, r);
    this.msgs = [...byId.values()].sort((a, b) => a.id - b.id);
  }

  /** Redraws the messages, keeping the reader's place unless they were at the bottom. */
  draw(toBottom = false) {
    const box = this.listBox;
    const atBottom = toBottom || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const byId = new Map(this.msgs.map((m) => [m.id, m]));
    const answered = new Map(); // answer id → question
    for (const m of this.msgs) if (m.answer_id) answered.set(m.answer_id, m);
    const kids = [];
    if (this.more) {
      const older = el("button", { type: "button", className: "btn btn-ghost btn-sm rm-older", textContent: "Load earlier messages" });
      older.addEventListener("click", () => this.loadOlder(older));
      kids.push(older);
    }
    const shown = this.msgs.filter((m) => !this.s.blocked.includes(m.user_id));
    if (!shown.length) kids.push(el("div", { className: "rm-empty" }, el("p", { textContent: `No messages in ${this.code} yet.` }), el("p", { className: "cg-sub", textContent: "Ask the first question, or say hello to your classmates. 👋" })));
    for (const m of shown) kids.push(this.msgNode(m, byId, answered));
    box.replaceChildren(...kids);
    if (atBottom) box.scrollTop = box.scrollHeight;
    const last = this.msgs.at(-1)?.id || 0;
    if (last > (this.s.seen[this.room] || 0)) { this.s.seen[this.room] = last; this.save(); }
  }

  async loadOlder(btn) {
    btn.disabled = true;
    try {
      const first = this.msgs[0]?.id || 0;
      const rows = await db(`room_messages?room=eq.${enc(this.room)}&id=lt.${first}&select=*&order=id.desc&limit=${PAGE}`);
      this.more = rows.length === PAGE;
      const box = this.listBox;
      const fromBottom = box.scrollHeight - box.scrollTop;
      this.msgs = [...rows.reverse(), ...this.msgs];
      this.draw();
      box.scrollTop = box.scrollHeight - fromBottom;
    } catch (e) {
      btn.disabled = false;
      this.o.toast(e.message);
    }
  }

  drawPins() {
    const pins = (this.pins || []).filter((m) => !this.s.blocked.includes(m.user_id));
    this.pinBox.hidden = !pins.length;
    this.pinBox.replaceChildren(...pins.map((m) => {
      const b = el("button", { type: "button", className: "rm-pin" }, el("span", { textContent: "📌" }), el("span", { className: "rm-pin-txt" }, el("b", { textContent: `${m.name}: ` }), m.body));
      b.addEventListener("click", () => this.jump(m.id));
      return b;
    }));
  }

  jump(id) {
    const n = this.listBox.querySelector(`[data-id="${id}"]`);
    if (!n) return this.o.toast("That message is further back. Tap “Load earlier messages”.");
    n.scrollIntoView({ block: "center", behavior: "smooth" });
    n.classList.add("rm-flash");
    setTimeout(() => n.classList.remove("rm-flash"), 1600);
  }

  msgNode(m, byId, answered) {
    const mine = m.user_id === this.me;
    const ai = m.kind === "ai";
    const node = el("div", { className: `rm-msg${mine && !ai ? " mine" : ""}${ai ? " ai" : ""}` });
    node.dataset.id = m.id;
    const meta = el("div", { className: "rm-meta" },
      el("b", { textContent: ai ? "🤖 Study Buddy" : m.name }),
      ai ? el("span", { className: "rm-sub", textContent: `AI answer for ${m.name}` }) : "",
      el("time", { dateTime: m.created_at, textContent: when(m.created_at) }));
    if (m.answer_id && !m.deleted) {
      const s = el("button", { type: "button", className: "rm-badge ok", textContent: "✅ Solved · see answer" });
      s.addEventListener("click", () => this.jump(m.answer_id));
      meta.append(s);
    }
    if (answered.has(m.id)) meta.append(el("span", { className: "rm-badge ok", textContent: "✅ Answer" }));
    if (m.pinned_until && new Date(m.pinned_until) > new Date()) meta.append(el("span", { className: "rm-badge", textContent: "📌 Pinned" }));
    node.append(meta);
    const parent = m.reply_to && byId.get(m.reply_to);
    if (m.reply_to) {
      const q = el("button", { type: "button", className: "rm-quote" }, "↪ ", parent ? el("b", { textContent: `${parent.kind === "ai" ? "Study Buddy" : parent.name}: ` }) : "",
        parent ? (parent.deleted ? "deleted message" : parent.body.slice(0, 120)) : "an earlier message");
      q.addEventListener("click", () => this.jump(m.reply_to));
      node.append(q);
    }
    if (m.deleted) {
      node.append(el("p", { className: "rm-gone", textContent: "This message was deleted." }));
      return node;
    }
    if (m.hidden) node.append(el("p", { className: "rm-gone", textContent: "Hidden after reports from classmates. Only you can see it." }));
    if (ai) {
      const body = el("div", { className: "rm-body md" });
      body.innerHTML = renderMarkdown(m.body);
      node.append(body, el("p", { className: "rm-ai-note", textContent: "AI can make mistakes. Check important facts with your lecturer or textbook." }));
    } else if (m.kind === "set") {
      const open = el("button", { type: "button", className: "btn btn-sm", textContent: "Add to my study sets" });
      open.addEventListener("click", () => this.o.openShared(m.set_id, open));
      node.append(el("div", { className: "rm-set" }, el("span", { className: "rm-set-ico", textContent: "📚" }),
        el("span", {}, el("b", { textContent: m.body }), el("small", { textContent: m.set_id ? "Shared study set: summary, flashcards and quiz" : "No longer shared" })),
        m.set_id ? open : ""));
    } else {
      node.append(el("p", { className: "rm-body", textContent: m.body }));
    }
    node.append(this.actions(m, mine, byId, answered));
    return node;
  }

  actions(m, mine, byId) {
    const acts = el("div", { className: "rm-acts" });
    const act = (text, fn, label) => {
      const b = el("button", { type: "button", className: "rm-act", textContent: text, ...(label ? { ariaLabel: label } : {}) });
      b.addEventListener("click", () => fn(b));
      acts.append(b);
    };
    if (m.hidden) return acts;
    act("↩ Reply", () => this.setReply(m));
    const q = m.reply_to && byId.get(m.reply_to);
    if (q && q.user_id === this.me && q.kind === "msg" && !q.deleted) {
      const chosen = q.answer_id === m.id;
      act(chosen ? "Unmark answer" : "✅ This answered my question", (b) => this.rpc(b, "room_mark_answer", { question: q.id, answer: chosen ? null : m.id }));
    }
    if (mine && m.kind === "msg") {
      const pinned = m.pinned_until && new Date(m.pinned_until) > new Date();
      act(pinned ? "Unpin" : "📌 Pin", (b) => this.rpc(b, "room_pin", { msg: m.id, pin: !pinned }), pinned ? "Unpin this message" : "Pin this message to the top of the room for 14 days");
    }
    if (mine) act("Delete", (b) => this.remove(m, b));
    if (!mine) {
      act("Report", (b) => this.report(m, b));
      act("Block", () => this.block(m));
    }
    return acts;
  }

  async rpc(btn, name, args) {
    btn.disabled = true;
    try {
      await db(`rpc/${name}`, { method: "POST", body: args });
      await this.refreshNow();
    } catch (e) {
      this.o.toast(e.message);
      btn.disabled = false;
    }
  }

  async refreshNow() {
    this.polls = 7; // the next poll refreshes recent messages and pins
    await this.poll();
  }

  async remove(m, btn) {
    if (!confirm("Delete this message for everyone? This can't be undone.")) return;
    btn.disabled = true;
    try {
      await db(`room_messages?id=eq.${m.id}`, { method: "PATCH", body: { deleted: true } });
      Object.assign(m, { deleted: true, body: "", set_id: null, pinned_until: null });
      this.pins = this.pins.filter((p) => p.id !== m.id);
      this.drawPins();
      this.draw();
    } catch (e) {
      this.o.toast(e.message);
      btn.disabled = false;
    }
  }

  async report(m, btn) {
    const reason = prompt(`Report this message from ${m.name}? Say what's wrong (optional), then press OK.`, "");
    if (reason == null) return;
    btn.disabled = true;
    try {
      await db("room_reports", { method: "POST", body: { message_id: m.id, reason: reason.trim().slice(0, 300) } });
      this.o.toast("Thanks. The message was reported. If 3 people report it, it's hidden.");
    } catch (e) {
      this.o.toast(e.status === 409 ? "You've already reported this message." : e.message);
    }
    btn.textContent = "Reported";
  }

  block(m) {
    if (!confirm(`Block ${m.name}? You won't see their messages in any room on this device. You can unblock them from the rooms list.`)) return;
    this.s.blocked.push(m.user_id);
    this.save();
    this.drawPins();
    this.draw();
  }

  setReply(m) {
    this.replyTo = m;
    this.replyChip.hidden = false;
    this.replyChip.querySelector(".rm-reply-txt").textContent = `Replying to ${m.kind === "ai" ? "Study Buddy" : m.name}: ${m.body.slice(0, 80)}`;
    this.input.focus();
  }

  makeComposer() {
    const input = el("textarea", { className: "rm-input", rows: 2, maxLength: MAX_LEN, placeholder: "Write a message… Type @StudyBuddy to also get an AI answer.", ariaLabel: "Message" });
    const send = el("button", { type: "submit", className: "btn", textContent: "Send" });
    const ask = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "🤖 Ask Study Buddy", title: "Send your question and get an AI answer in the room (uses 1 of today's AI questions)" });
    const share = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "📚 Share a study set" });
    const cancel = el("button", { type: "button", className: "rm-act", textContent: "✕", ariaLabel: "Cancel reply" });
    const chip = el("div", { className: "rm-reply", hidden: true }, el("span", { className: "rm-reply-txt" }), cancel);
    cancel.addEventListener("click", () => { this.replyTo = null; chip.hidden = true; });
    const form = el("form", { className: "rm-compose" }, chip, el("div", { className: "rm-row" }, input, send), el("div", { className: "rm-tools" }, ask, share));
    form.addEventListener("submit", (ev) => { ev.preventDefault(); this.send(false); });
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && matchMedia("(pointer: fine)").matches) { ev.preventDefault(); this.send(false); }
    });
    ask.addEventListener("click", () => this.send(true));
    share.addEventListener("click", () => this.shareDialog());
    this.input = input;
    this.sendBtn = send;
    this.replyChip = chip;
    return form;
  }

  async send(forceAI) {
    const text = this.input.value.trim();
    if (!text) { if (forceAI) this.o.toast("Type your question first, then tap Ask Study Buddy."); this.input.focus(); return; }
    if (looksLikePhone(text) && !confirm("This looks like it has a phone number. Everyone at your school taking this course can read it. Send anyway?")) return;
    const wantsAI = forceAI || /@study\s?buddy\b/i.test(text);
    this.sendBtn.disabled = true;
    try {
      const rows = await db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room: this.room, body: text, reply_to: this.replyTo?.id ?? null } });
      this.input.value = "";
      this.replyTo = null;
      this.replyChip.hidden = true;
      this.merge(rows);
      this.draw(true);
      if (wantsAI) this.askAI(rows[0]);
    } catch (e) {
      this.o.toast(e.message);
    } finally {
      this.sendBtn.disabled = false;
    }
  }

  async askAI(q) {
    const typing = el("div", { className: "rm-msg ai rm-typing" }, el("div", { className: "rm-meta" }, el("b", { textContent: "🤖 Study Buddy" })),
      el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Thinking about your question…"));
    this.listBox.append(typing);
    this.listBox.scrollTop = this.listBox.scrollHeight;
    try {
      const question = q.body.replace(/@study\s?buddy\b[,:]?/gi, "").trim() || q.body;
      const answer = (await this.o.askAI({ title: this.room, text: chatContext(this.msgs.filter((m) => m.id !== q.id)), question })).trim();
      if (!answer) throw new Error("The AI didn't answer. Please try again.");
      const rows = await db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room: q.room, kind: "ai", body: answer.slice(0, 6000), reply_to: q.id } });
      typing.remove();
      if (q.room === this.room) { this.merge(rows); this.draw(true); }
    } catch (e) {
      typing.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` }));
      setTimeout(() => typing.remove(), 8000);
    }
  }

  async shareDialog() {
    const dlg = el("dialog", { className: "xp-dlg rm-share" });
    const close = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Cancel" });
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => dlg.remove());
    const list = el("div", { className: "rm-share-list" }, el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Loading your study sets…"));
    dlg.append(el("h2", { textContent: "📚 Share a study set" }),
      el("p", { className: "cg-sub", textContent: "Classmates get a copy of the summary, flashcards, quiz and the notes' text, and can add it to their own study sets. Your progress and chats aren't shared." }),
      list, el("div", { className: "rm-share-btns" }, close));
    document.body.append(dlg);
    dlg.showModal();
    try {
      const sets = await this.o.listSets();
      if (!sets.length) { list.replaceChildren(el("p", { textContent: "You have no saved study sets yet. Make one from a PDF first." })); return; }
      list.replaceChildren(...sets.map((s) => {
        const b = el("button", { type: "button", className: "rm-share-item", textContent: s.title });
        b.addEventListener("click", async () => {
          for (const x of list.querySelectorAll("button")) x.disabled = true;
          b.textContent = `Sharing “${s.title}”…`;
          try {
            const setId = await this.o.shareSet(s.id);
            const rows = await db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room: this.room, kind: "set", body: s.title.slice(0, 300), set_id: setId } });
            this.merge(rows);
            this.draw(true);
            dlg.close();
          } catch (e) {
            this.o.toast(e.message);
            dlg.close();
          }
        });
        return b;
      }));
    } catch (e) {
      list.replaceChildren(el("p", { className: "xm-err", textContent: `⚠️ ${e.message}` }));
    }
  }
}
