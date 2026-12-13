// Class chat rooms: one room per course per school ("UNILAG · CSC 201"), open to every signed-in student.
// Messages live in Supabase (supabase/rooms.sql). New messages are checked every few seconds while a room is open.
import * as auth from "./auth.js";
import { guessCountry, levelName, levelsFor, PROGRAMMES } from "./region.js";
import { catalogueCourses, programmeOptions } from "./cgpa.js";
import { renderMarkdown } from "./markdown.js";
import { Battle } from "./battle.js";
import { toQuizQuestions } from "./challenge.js";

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
  const m = String(s || "").toUpperCase().replace(/\s+/g, " ").trim().match(/^([A-Z]{2,6})\s*-?\s*(\d{1,4}[A-Z]{0,2})$/);
  return m ? `${m[1]} ${m[2]}` : "";
}
/** "University of Lagos (UNILAG)" → "UNILAG"; a school without a short name keeps its full name. */
/**
 * The room name for a university: its short name ("UNILAG"), or its full name. Outside Nigeria the country
 * is added ("UG (GH)"), so two schools with the same short name in different countries never share rooms.
 */
export function schoolKey(uni, country = "ng") {
  const t = String(uni || "").trim().replace(/\s+/g, " ").replace(/·/g, "-");
  if (!t) return "";
  const m = t.match(/\(([A-Za-z0-9-]{2,15})\)$/);
  const key = (m ? m[1] : t).toUpperCase().slice(0, 80);
  const cc = String(country || "ng").toLowerCase();
  return cc === "ng" || !/^[a-z]{2,5}$/.test(cc) ? key : `${key} (${cc.toUpperCase()})`;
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

/**
 * The topic predictor's numbers: for each topic, the years it came up in (a topic counts once a
 * year, however many papers or questions), from the past papers classmates added.
 * Returns { years: [sorted], topics: [{ topic, years, count, questions, share, recent }] }, most frequent first.
 */
/** The newest battle announced in the last 30 minutes that isn't known to be over, or null. */
export function liveBattle(msgs, now = Date.now(), ended = new Set()) {
  for (let k = msgs.length - 1; k >= 0; k--) {
    const m = msgs[k];
    if (now - new Date(m.created_at).getTime() > 30 * 60_000) break;
    if (m.kind === "battle" && m.battle_id && !m.deleted) return ended.has(m.battle_id) ? null : m;
  }
  return null;
}

export function topicStats(papers) {
  const years = [...new Set(papers.map((p) => p.year))].sort((a, b) => a - b);
  const byKey = new Map();
  for (const p of papers) {
    const inPaper = new Map(); // this paper's question count per topic
    for (const q of p.questions || []) {
      const topic = String(q?.topic || "").trim();
      const key = topic.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!key) continue;
      const seen = inPaper.get(key);
      inPaper.set(key, { topic: seen?.topic || topic, n: (seen?.n || 0) + 1 });
    }
    for (const [key, { topic, n }] of inPaper) {
      const e = byKey.get(key) || { topic, perYear: new Map() };
      e.perYear.set(p.year, Math.max(e.perYear.get(p.year) || 0, n)); // two copies of one year's paper count once
      byKey.set(key, e);
    }
  }
  const last = years.at(-1);
  const topics = [...byKey.values()].map((e) => {
    const ys = [...e.perYear.keys()].sort((a, b) => a - b);
    return { topic: e.topic, years: ys, count: ys.length, questions: [...e.perYear.values()].reduce((a, b) => a + b, 0), share: years.length ? ys.length / years.length : 0, recent: ys.includes(last) };
  }).sort((a, b) => b.count - a.count || b.questions - a.questions || a.topic.localeCompare(b.topic));
  return { years, topics };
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
    return { school: s.school || "", country: s.country || "", uniName: s.uniName || "", prog: s.prog || "", progName: s.progName || "", level: s.level || "", extra: Array.isArray(s.extra) ? s.extra : [], blocked: Array.isArray(s.blocked) ? s.blocked : [], seen: s.seen || {} };
  }
  save() { localStorage.setItem(KEY, JSON.stringify(this.s)); }

  /** The CGPA page's university and courses, so students don't set them up twice. */
  cgpa() {
    try { return JSON.parse(localStorage.getItem("sb-cgpa")) || {}; } catch { return {}; }
  }

  /** Shows the rooms list, or straight into one course's room (it's added to the list if it's new). */
  show(code) {
    this.visible = true;
    this.pendingExam = null;
    if (!this.s.school) { const f = this.cgpa().find || {}; this.s.school = schoolKey(f.uni, f.country || "ng"); this.s.country = f.country || "ng"; }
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
    const ex = this.pendingExam;
    if (ex) return this.openRoom(ex.label, { room: ex.room, back: ex.back });
    if (!this.s.school || !this.s.progName || !this.s.level) return this.schoolForm(); // course of study and level came later: ask once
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

  /** Country, university, course of study and level: the same lists as the CGPA page, for every country it covers. */
  async schoolForm() {
    const f = this.cgpa().find || {};
    const st = this.s;
    let cc = st.country || f.country || (f.uni ? "ng" : guessCountry() || "ng");
    let world = null, cat = null;
    let prog = st.prog || f.prog || "", progName = st.progName || f.progName || "", level = st.level || f.level || "";
    const country = el("select", { className: "cg-input", ariaLabel: "Your country" });
    const input = el("input", { className: "cg-input", value: st.uniName || f.uni || "", ariaLabel: "Your university", autocomplete: "off" });
    input.setAttribute("list", "rm-unis");
    const list = el("datalist", { id: "rm-unis" });
    const progSel = el("select", { className: "cg-input", ariaLabel: "Your course of study" });
    const progIn = el("input", { className: "cg-input", value: progName, placeholder: "e.g. Computer Science", ariaLabel: "Your course of study", autocomplete: "off", maxLength: 60 });
    progIn.setAttribute("list", "rm-progs");
    const progList = el("datalist", { id: "rm-progs" }, ...PROGRAMMES.map((p) => el("option", { value: p })));
    const levelSel = el("select", { className: "cg-input", ariaLabel: "Your level", required: true });
    const field = (label, x) => el("label", { className: "cg-field" }, el("span", { textContent: label }), x);
    const progSelField = field("Your course of study", progSel);
    const progInField = field("Type your course of study", progIn);
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    const save = el("button", { type: "submit", className: "btn", textContent: "Continue" });
    const draw = () => {
      const countries = world?.countries || { ng: { name: "Nigeria" } };
      if (world && !countries[cc]) cc = "ng";
      const ng = cc === "ng";
      country.replaceChildren(...Object.entries(countries).map(([k, c]) => el("option", { value: k, textContent: c.name, selected: k === cc })));
      const unis = ng ? cat?.universities || [] : countries[cc]?.universities || [];
      list.replaceChildren(...unis.map(([name, short]) => el("option", { value: short ? `${name} (${short})` : name })));
      input.placeholder = unis.length ? `Type to search, e.g. ${unis[0][1] || unis[0][0]}` : "Type your university's full name";
      // Nigeria: the national course list (with its required courses) and every other degree; elsewhere: courses by faculty
      progSel.replaceChildren(...programmeOptions(cat, prog, progName, cc));
      progInField.hidden = progSel.value !== "other";
      const levels = levelsFor(cc);
      if (!levels.some(([v]) => v === level)) level = "";
      levelSel.replaceChildren(el("option", { value: "", textContent: "Choose your level" }), ...levels.map(([v, l]) => el("option", { value: v, textContent: l, selected: v === level })));
    };
    country.addEventListener("change", () => { cc = country.value; input.value = ""; prog = ""; progName = ""; progIn.value = ""; level = ""; draw(); input.focus(); });
    progSel.addEventListener("change", () => { prog = progSel.value; progInField.hidden = prog !== "other"; if (!progInField.hidden) progIn.focus(); });
    levelSel.addEventListener("change", () => { level = levelSel.value; });
    const form = el("form", { className: "rm-form" },
      field("Your country", country), field("Your university", input), list, progSelField, progInField, progList, field("Your level", levelSel), err, save);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const key = schoolKey(input.value, cc);
      const ng = cc === "ng";
      const known = ng && cat?.programmes?.[progSel.value];
      const v = progSel.value;
      const name = known ? known.name : v.startsWith("name:") ? v.slice(5) : progIn.value.trim().replace(/\s+/g, " ").replace(/·/g, "-");
      const say = (m, x) => { err.textContent = `⚠️ ${m}`; err.hidden = false; x.focus(); };
      if (key.length < 2) return say("Type or pick your university.", input);
      if (name.length < 2) return say("Pick or type your course of study.", progInField.hidden ? progSel : progIn);
      if (!levelSel.value) return say("Pick your level.", levelSel);
      Object.assign(st, { school: key, country: cc, uniName: input.value.trim(), prog: known ? progSel.value : "", progName: name, level: levelSel.value });
      this.save();
      this.renderHome();
    });
    this.frame(el("div", { className: "card rm-card" }, el("h2", { textContent: "Which class are you in?" }),
      el("p", { className: "cg-sub", textContent: "Your country, university, course of study and level put you in the same rooms as your classmates. Pick from the lists where you can; anything not listed can be typed." }), form));
    draw();
    const [w, c] = await Promise.allSettled([fetch("data/universities.json").then((r) => (r.ok ? r.json() : null)), this.o.loadCatalogue()]);
    world = w.value || null;
    cat = c.value || null;
    if (this.root.contains(form)) draw();
  }

  /** The room for everyone in the student's course of study and level at their school. */
  classRoom() {
    const st = this.s;
    const tag = /^\d{3}$/.test(st.level) ? `${st.level}L` : st.level === "masters" ? "MSC" : st.level.toUpperCase();
    return { room: roomKey(st.school, `${st.progName.toUpperCase().slice(0, 40)} ${tag}`), name: `${st.progName} · ${levelName(st.level, st.country)}` };
  }

  /** The required (core) courses for the student's course of study and level, where the app has the list: Nigeria's CCMAS. */
  async required() {
    const st = this.s;
    if (st.country !== "ng" || !st.prog || !/^\d{3}$/.test(st.level)) return null;
    try {
      const cat = await this.o.loadCatalogue();
      const both = [...catalogueCourses(cat, st.prog, st.level, "1").courses, ...catalogueCourses(cat, st.prog, st.level, "2").courses];
      return new Map(both.map((c) => [normCode(c.code), c.title]).filter(([code]) => code));
    } catch { return null; }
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
    const st = this.s;
    const required = (await this.required()) || new Map();
    if (!this.visible || this.room) return; // they moved on while the course list loaded
    const mine = new Map([...this.codes()].filter(([code]) => !required.has(code) && !st.extra.includes(code)));
    const optional = st.extra.filter((code) => !required.has(code));
    const all = el("div", { className: "rm-rooms" });
    const add = el("input", { className: "cg-input", placeholder: "Course code, e.g. CSC 205", ariaLabel: "Course code", maxLength: 14 });
    const addBtn = el("button", { type: "submit", className: "btn", textContent: "Add room" });
    const addErr = el("p", { className: "xm-err", role: "alert", hidden: true });
    const addForm = el("form", { className: "rm-add" }, add, addBtn);
    addForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const code = normCode(add.value);
      if (!code) { addErr.textContent = "⚠️ Type a course code like CSC 205 or COMP 1511."; addErr.hidden = false; return; }
      if (!required.has(code) && !st.extra.includes(code)) { st.extra.push(code); this.save(); }
      this.openRoom(code);
    });
    const link = (text, fn) => { const b = el("button", { type: "button", className: "linkish", textContent: text }); b.addEventListener("click", fn); return b; };
    const blocked = st.blocked.length;
    const row = (code, title, removable) => {
      const b = el("button", { type: "button", className: "rm-room" },
        el("span", { className: "rm-room-code", textContent: code }),
        el("span", { className: "rm-room-title", textContent: title || "Course room" }),
        el("span", { className: "rm-room-note" }));
      b.dataset.room = roomKey(st.school, code);
      b.addEventListener("click", () => this.openRoom(code));
      if (!removable) return el("div", { className: "rm-room-row" }, b);
      const x = el("button", { type: "button", className: "cg-del", textContent: "✕", ariaLabel: `Remove ${code} from your list`, title: "Remove from your list" });
      x.addEventListener("click", () => { st.extra = st.extra.filter((c) => c !== code); this.save(); this.roomList(); });
      return el("div", { className: "rm-room-row" }, b, x);
    };
    const group = (label, rows, empty) => el("div", { className: "rm-group" }, el("p", { className: "rm-label", textContent: label }),
      rows.length ? el("div", { className: "rm-group-list" }, ...rows) : el("p", { className: "cg-sub", textContent: empty }));
    // the class group: everyone in the same course of study and level at this school
    const cls = this.classRoom();
    const clsBtn = el("button", { type: "button", className: "rm-room rm-class" },
      el("span", { className: "rm-room-code", textContent: "Class" }),
      el("span", { className: "rm-room-title", textContent: cls.name }),
      el("span", { className: "rm-room-note" }));
    clsBtn.dataset.room = cls.room;
    clsBtn.addEventListener("click", () => this.openRoom(cls.name, { room: cls.room, sub: `${st.school} · everyone in ${cls.name}` }));
    const ngList = st.country === "ng" && st.prog && /^\d{3}$/.test(st.level);
    all.append(
      group("Your class group", [el("div", { className: "rm-room-row" }, clsBtn)], ""),
      group("Required courses", [...required].map(([code, title]) => row(code, title, false)),
        ngList ? "We don't have the required courses for this level yet. Add your courses below."
          : st.country === "ng" ? "Your course of study isn't in the national course list yet, so add your courses below, or on the CGPA page."
            : "Universities outside Nigeria don't share one official course list, so nothing is guessed here. Add your courses below or scan your course form on the CGPA page; rooms your classmates start show up here too."),
      mine.size ? group("From your CGPA page", [...mine].map(([code, title]) => row(code, title, false)), "") : "",
      group("Optional courses you added", optional.map((code) => row(code, "", true)), "Taking an elective, or a course not listed above? Add its room below."));
    this.frame(
      el("div", { className: "card rm-card" },
        el("div", { className: "rm-who" },
          el("span", {}, "You're ", el("b", { textContent: this.myName }), " in ", el("b", { textContent: cls.name }), " at ", el("b", { textContent: st.school })),
          link("Change name", () => this.nameForm(true)), link("Change class", () => this.schoolForm()),
          blocked ? link(`Unblock ${blocked} ${blocked > 1 ? "people" : "person"}`, () => { if (confirm("Show messages from everyone you blocked again?")) { st.blocked = []; this.save(); this.roomList(); } }) : ""),
        el("h2", { textContent: "Your rooms" }),
        all,
        el("p", { className: "rm-label", textContent: "Add an optional course" }), addForm, addErr,
        ngList && required.size ? el("p", { className: "sv-note", textContent: "Required courses come from the NUC core curriculum (CCMAS). Your department may add its own; add those as optional courses." }) : ""),
      el("div", { className: "card rm-card rm-rules" },
        el("h2", { textContent: "Room rules" }),
        el("ul", {},
          el("li", { textContent: "Be kind and helpful. No insults, threats or bullying." }),
          el("li", { textContent: "Don't share exam leaks, other people's work to copy, or anything you wouldn't show your lecturer." }),
          el("li", { textContent: "Keep phone numbers and personal details out of rooms: everyone at your school can read them." }),
          el("li", { textContent: "Report messages that break these rules. A message reported by 3 people is hidden." }))));
    // Course rooms classmates at this school have already started: where there's no official list, students build it together.
    try {
      const listed = new Set([...all.querySelectorAll(".rm-room")].map((b) => b.dataset.room));
      const rows = await db(`room_messages?select=room&room=like.${enc(`${st.school} · *`)}&order=id.desc&limit=500`);
      const found = [...new Set((rows || []).map((r) => r.room))].filter((room) => !listed.has(room))
        .map((room) => room.slice(st.school.length + 3)).filter((code) => normCode(code) === code).slice(0, 30);
      if (found.length && this.visible && !this.room) {
        all.append(group("Course rooms classmates at your school use", found.map((code) => {
          const r = row(code, "", false);
          const add = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Add", title: `Add ${code} to your rooms` });
          add.addEventListener("click", () => { if (!st.extra.includes(code)) { st.extra.push(code); this.save(); } this.roomList(); });
          r.append(add);
          return r;
        }), ""));
      }
    } catch {}
    // Latest activity in each room, for "new messages" dots.
    try {
      const keys = [...all.querySelectorAll(".rm-room")].map((b) => b.dataset.room);
      const recent = await db(`room_messages?select=room,id,created_at&room=in.${enc(inList(keys))}&order=id.desc&limit=300`);
      const latest = new Map();
      for (const r of recent || []) if (!latest.has(r.room)) latest.set(r.room, r);
      for (const b of all.querySelectorAll(".rm-room")) {
        const r = latest.get(b.dataset.room);
        const note = b.querySelector(".rm-room-note");
        if (!r) { note.textContent = "No messages yet. Start it!"; continue; }
        const fresh = r.id > (st.seen[b.dataset.room] || 0);
        note.replaceChildren(fresh ? el("span", { className: "rm-dot", ariaHidden: "true" }) : "", `${fresh ? "New messages · " : "Last message "}${when(r.created_at)}`);
      }
    } catch {}
  }

  /* ---------- one room ---------- */
  /** A nationwide exam room ("JAMB · Physics") from the Exam prep page; back() returns there. */
  async showExamRoom(room, label, back) {
    this.visible = true;
    this.pendingExam = { room, label, back };
    await this.renderHome();
  }

  async openRoom(code, x = {}) {
    this.pendingExam = null;
    this.room = x.room || roomKey(this.s.school, code);
    this.code = code;
    this.msgs = [];
    this.pins = [];
    this.replyTo = null;
    this.more = false;
    const back = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "← All rooms" });
    back.addEventListener("click", () => (x.back ? x.back() : this.renderHome()));
    if (x.back) back.textContent = "← Exam prep";
    this.listBox = el("div", { className: "rm-list", role: "log", ariaLive: "polite", ariaLabel: `Messages in ${code}` });
    this.pinBox = el("div", { className: "rm-pins", hidden: true });
    this.composer = this.makeComposer();
    this.predBox = el("div", { className: "card tp", hidden: true });
    const predBtn = el("button", { type: "button", className: "btn btn-sm tp-toggle", textContent: "🔮 Topic predictor", ariaExpanded: "false" });
    predBtn.addEventListener("click", () => {
      const open = this.predBox.hidden;
      this.predBox.hidden = !open;
      predBtn.setAttribute("aria-expanded", String(open));
      if (open) this.loadPredictor();
    });
    const battleBtn = el("button", { type: "button", className: "btn btn-sm", textContent: "⚔️ Quiz battle" });
    battleBtn.addEventListener("click", () => this.battleDialog());
    const lectBtn = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "🎓 Lecturer" });
    lectBtn.addEventListener("click", () => this.lecturerDialog());
    this.battleBar = el("div", { className: "bt-live", hidden: true });
    this.matBox = el("div", { className: "rm-mats", hidden: true });
    this.root.replaceChildren(el("div", { className: "rm-room-head" }, back,
      el("div", { className: "rm-room-name" }, el("h1", { textContent: code }), el("p", { className: "cg-sub", textContent: x.sub || (x.room ? `Students preparing for ${code} everywhere` : `${this.s.school} · everyone at your school taking ${code}`) }))),
    el("div", { className: "rm-tools-row" }, predBtn, battleBtn, lectBtn),
    this.predBox,
    this.battleBar,
    this.matBox,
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
      this.loadMaterials();
      if (this.lecturer == null) db(`lecturers?user_id=eq.${enc(this.me)}&select=user_id`).then((r) => { this.lecturer = r.length > 0; }).catch(() => {});
    } catch (e) {
      this.listBox.replaceChildren(this.errorCard(e, () => this.openRoom(code)));
      return;
    }
    this.draw(true);
    this.schedule();
  }

  /* ---------- the topic predictor ---------- */
  async loadPredictor() {
    const box = this.predBox;
    const room = this.room;
    box.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Counting topics in past papers…"));
    try {
      this.papers = await db(`room_papers?room=eq.${enc(room)}&select=id,year,user_id,name,questions&order=year.desc&limit=300`);
    } catch (e) {
      box.replaceChildren(this.errorCard(e, () => this.loadPredictor()));
      return;
    }
    if (room === this.room) this.drawPredictor();
  }

  drawPredictor() {
    const papers = this.papers || [];
    const { years, topics } = topicStats(papers);
    const add = el("button", { type: "button", className: "btn btn-sm", textContent: "📄 Add a past paper" });
    add.addEventListener("click", () => this.paperDialog(topics.map((t) => t.topic)));
    const head = el("div", { className: "tp-head" }, el("h2", { textContent: "🔮 Topic predictor" }), add);
    if (!papers.length) {
      this.predBox.replaceChildren(head,
        el("p", { textContent: `See which ${this.code} topics come up in the exam most often. Add a photo or PDF of a past question paper: the AI finds the year and each question's topic, and the room counts them across the years.` }),
        el("p", { className: "sv-note", textContent: "The more past papers classmates add, the better it gets. Only the year and topics are kept, not the questions themselves." }));
      return;
    }
    const people = new Set(papers.map((p) => p.user_id)).size;
    const span = years.length > 1 ? `${years[0]}–${years.at(-1)}` : String(years[0]);
    const rows = topics.slice(0, 15).map((t) => el("li", { className: "tp-row" },
      el("div", { className: "tp-top" },
        el("b", { textContent: t.topic }),
        t.count >= 2 && t.share >= 0.6 ? el("span", { className: "rm-badge tp-hot", textContent: "🔥 Comes up often" }) : "",
        t.recent && years.length > 1 ? el("span", { className: "rm-badge", textContent: `In ${years.at(-1)}` }) : ""),
      el("div", { className: "tp-bar", ariaHidden: "true" }, el("i", { style: `width:${Math.max(4, Math.round(t.share * 100))}%` })),
      el("small", { textContent: `${t.count} of ${years.length} year${years.length > 1 ? "s" : ""} (${t.years.join(", ")}) · ${t.questions} question${t.questions > 1 ? "s" : ""}` })));
    const mine = papers.filter((p) => p.user_id === this.me);
    const list = el("p", { className: "tp-papers" }, "Papers: ", ...[...new Map(papers.map((p) => [`${p.year}`, p])).values()].sort((a, b) => b.year - a.year)
      .flatMap((p, i) => [i ? ", " : "", String(p.year)]), ` · added by ${people} classmate${people > 1 ? "s" : ""}`);
    this.predBox.replaceChildren(head,
      el("p", { className: "cg-sub", textContent: `From ${papers.length} past paper${papers.length > 1 ? "s" : ""} covering ${years.length} year${years.length > 1 ? "s" : ""} (${span}).` }),
      el("ol", { className: "tp-list" }, ...rows),
      topics.length > 15 ? el("p", { className: "sv-note", textContent: `And ${topics.length - 15} more topics that came up less often.` }) : "",
      list,
      mine.length ? el("div", { className: "tp-mine" }, el("span", { textContent: "Your papers:" }), ...mine.map((p) => {
        const b = el("button", { type: "button", className: "rm-act", textContent: `${p.year} ✕`, title: `Remove your ${p.year} paper` });
        b.addEventListener("click", async () => {
          if (!confirm(`Remove your ${p.year} past paper from the topic predictor?`)) return;
          try { await db(`room_papers?id=eq.${p.id}`, { method: "DELETE" }); this.loadPredictor(); } catch (e) { this.o.toast(e.message); }
        });
        return b;
      })) : "",
      el("p", { className: "sv-note", textContent: "These are patterns from real past papers, not leaks or guarantees. Lecturers can change their questions, so study every topic, and use this to decide what to practise first." }));
  }

  paperDialog(topics) {
    const dlg = el("dialog", { className: "xp-dlg rm-share tp-dlg" });
    dlg.addEventListener("close", () => dlg.remove());
    const out = el("div", { className: "tp-out", ariaLive: "polite" });
    const file = el("input", { type: "file", accept: "image/*,application/pdf", multiple: true, hidden: true });
    const pick = el("button", { type: "button", className: "btn", textContent: "📷 Choose photos or a PDF of the paper" });
    pick.addEventListener("click", () => file.click());
    const cancel = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Cancel" });
    cancel.addEventListener("click", () => dlg.close());
    dlg.append(el("h2", { textContent: `📄 Add a ${this.code} past paper` }),
      el("p", { className: "cg-sub", textContent: "Up to 4 photos or PDF pages. The AI finds the year and each question's topic (1 of today's AI questions). You check them before anything is saved." }),
      pick, file, out, el("div", { className: "rm-share-btns" }, cancel));
    document.body.append(dlg);
    dlg.showModal();
    file.addEventListener("change", async () => {
      const files = [...file.files];
      file.value = "";
      if (!files.length) return;
      pick.disabled = true;
      out.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Reading the paper… about 20 seconds."));
      try {
        const r = await this.o.readPaper(files, topics.slice(0, 80));
        if (!r.questions?.length) throw new Error("No questions were found. Try clearer, brighter photos of the whole paper.");
        this.reviewPaper(out, r, dlg);
      } catch (e) {
        out.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` }));
      } finally {
        pick.disabled = false;
      }
    });
  }

  reviewPaper(out, r, dlg) {
    const year = el("input", { className: "cg-input", type: "number", min: 1980, max: new Date().getFullYear() + 1, value: r.year || "", placeholder: "e.g. 2022", ariaLabel: "Year of the exam" });
    const save = el("button", { type: "button", className: "btn", textContent: "Save to the topic predictor" });
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    const counts = new Map();
    for (const q of r.questions) counts.set(q.topic, (counts.get(q.topic) || 0) + 1);
    out.replaceChildren(
      el("p", { textContent: `Found ${r.questions.length} question${r.questions.length > 1 ? "s" : ""}${r.demo ? " (demo mode: sample topics)" : ""}:` }),
      el("div", { className: "cg-unsure-list" }, ...[...counts].map(([t, n]) => el("span", { className: "rm-badge", textContent: n > 1 ? `${t} ×${n}` : t }))),
      el("label", { className: "cg-field tp-year" }, el("span", { textContent: r.year ? "Year of the exam (check it)" : "Year of the exam (the AI couldn't see it)" }), year),
      save, err);
    save.addEventListener("click", async () => {
      const y = Number(year.value);
      err.hidden = true;
      if (!(y >= 1980 && y <= new Date().getFullYear() + 1)) { err.textContent = "⚠️ Type the year the exam was written, e.g. 2022."; err.hidden = false; return; }
      save.disabled = true;
      const questions = r.questions.map((q) => ({ n: q.number, topic: q.topic }));
      try {
        try {
          await db("room_papers", { method: "POST", body: { room: this.room, year: y, questions } });
        } catch (e) {
          if (e.status !== 409) throw e;
          if (!confirm(`You already added a ${y} paper to this room. Replace it with this one?`)) { save.disabled = false; return; }
          await db(`room_papers?room=eq.${enc(this.room)}&user_id=eq.${enc(this.me)}&year=eq.${y}`, { method: "DELETE" });
          await db("room_papers", { method: "POST", body: { room: this.room, year: y, questions } });
        }
        dlg.close();
        this.o.toast(`Added the ${y} paper. Thanks for helping your classmates!`);
        this.loadPredictor();
        db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room: this.room, body: `📄 I added the ${y} past paper (${questions.length} questions) to the 🔮 topic predictor.` } })
          .then((rows) => { this.merge(rows); this.draw(true); }).catch(() => {});
      } catch (e) {
        err.textContent = `⚠️ ${e.message}`;
        err.hidden = false;
        save.disabled = false;
      }
    });
  }

  /* ---------- quiz battles ---------- */
  drawBattleBar() {
    if (!this.battleBar) return;
    this.endedBattles ||= new Set();
    const m = liveBattle(this.msgs, Date.now(), this.endedBattles);
    this.battleBar.hidden = !m;
    if (!m) return;
    // ask the database now and then whether it's over (then the bar goes away)
    if (!this.battleChecked || Date.now() - this.battleChecked > 20_000) {
      this.battleChecked = Date.now();
      db("rpc/battle_state", { method: "POST", body: { b: m.battle_id } })
        .then((s) => { if (s.phase === "done") { this.endedBattles.add(m.battle_id); this.drawBattleBar(); } }).catch(() => {});
    }
    const go = el("button", { type: "button", className: "btn btn-sm", textContent: "Join now" });
    go.addEventListener("click", () => this.openBattle(m.battle_id));
    this.battleBar.replaceChildren(el("span", { className: "bt-live-dot", ariaHidden: "true" }),
      el("span", { className: "bt-live-txt" }, el("b", { textContent: "Quiz battle on! " }), m.body.replace(/^⚔️\s*Quiz battle:\s*/, "")), go);
  }

  openBattle(id) {
    const room = this.room;
    const b = new Battle({
      id, toast: this.o.toast, renderMath: this.o.renderMath, confetti: this.o.confetti,
      rpc: (name, args) => db(`rpc/${name}`, { method: "POST", body: args }),
      // the host posts the results in the chat once
      onDone: (s) => {
        (this.endedBattles ||= new Set()).add(id);
        this.drawBattleBar();
        const key = `sb-battle-${id}`;
        if (!s.host_me || localStorage.getItem(key) || !s.board.length) return;
        localStorage.setItem(key, "1");
        const top = s.board.slice(0, 3).map((x, i) => `${["🥇", "🥈", "🥉"][i]} ${x.name} (${x.score.toLocaleString("en-NG")})`).join("  ");
        db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room, body: `🏆 Results of the quiz battle "${s.title}": ${top}. ${s.players} played. Well done, everyone!` } })
          .then((rows) => { if (room === this.room) { this.merge(rows); this.draw(true); } }).catch(() => {});
      },
    });
    b.open();
  }

  async battleDialog() {
    const dlg = el("dialog", { className: "xp-dlg rm-share bt-new" });
    const close = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Cancel" });
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => dlg.remove());
    const box = el("div", { className: "rm-share-list" }, el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), " Loading your study sets…"));
    dlg.append(el("h2", { textContent: "⚔️ Start a quiz battle" }),
      el("p", { className: "cg-sub", textContent: `Everyone in ${this.code} answers the same questions at the same time. Fast right answers win the most points. Pick the study set to use its quiz:` }),
      box, el("div", { className: "rm-share-btns" }, close));
    document.body.append(dlg);
    dlg.showModal();
    let sets;
    try {
      sets = await this.o.listSets();
    } catch (e) {
      box.replaceChildren(el("p", { className: "xm-err", textContent: `⚠️ ${e.message}` }));
      return;
    }
    if (!sets.length) { box.replaceChildren(el("p", { textContent: "You have no saved study sets yet. Make one from your notes first: its quiz becomes the battle." })); return; }
    box.replaceChildren(...sets.map((s) => {
      const b = el("button", { type: "button", className: "rm-share-item", textContent: s.title });
      b.addEventListener("click", () => this.battleSetup(dlg, box, s));
      return b;
    }));
  }

  async battleSetup(dlg, box, set) {
    box.replaceChildren(el("p", { className: "xp-wait" }, el("span", { className: "sv-spin sv-spin-sm", ariaHidden: "true" }), ` Loading the quiz of “${set.title}”…`));
    let qs;
    try {
      qs = toQuizQuestions((await this.o.loadQuiz(set.id)) || [], 15);
    } catch (e) {
      box.replaceChildren(el("p", { className: "xm-err", textContent: `⚠️ ${e.message}` }));
      return;
    }
    if (qs.length < 3) { box.replaceChildren(el("p", { textContent: "This study set's quiz has fewer than 3 questions. Pick another one." })); return; }
    const pick = (label, opts, value) => {
      const s = el("select", { className: "cg-input" }, ...opts.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === value })));
      return [el("label", { className: "cg-field" }, el("span", { textContent: label }), s), s];
    };
    const counts = [5, 10, 15].filter((n) => n < qs.length).concat(qs.length).filter((v, i, a) => a.indexOf(v) === i && v >= 3);
    const [countF, count] = pick("Questions", counts.map((n) => [String(n), `${n} questions`]), String(Math.min(10, qs.length)));
    const [secsF, secs] = pick("Time for each question", [["15", "15 seconds"], ["20", "20 seconds"], ["30", "30 seconds"]], "20");
    const [delayF, delay] = pick("Starts in", [["30", "30 seconds"], ["60", "1 minute"], ["120", "2 minutes"], ["300", "5 minutes"]], "60");
    const start = el("button", { type: "button", className: "btn", textContent: "⚔️ Start the battle" });
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    box.replaceChildren(el("p", {}, "Quiz: ", el("b", { textContent: set.title })), el("div", { className: "bt-opts" }, countF, secsF, delayF), start, err,
      el("p", { className: "sv-note", textContent: "Everyone in the room sees the battle and can join until it ends. Shuffle-free: the questions come in the quiz's order." }));
    start.addEventListener("click", async () => {
      start.disabled = true;
      err.hidden = true;
      try {
        const id = await db("rpc/battle_create", { method: "POST", body: {
          p_room: this.room, p_title: set.title.slice(0, 200), p_questions: qs.slice(0, Number(count.value)), p_seconds: Number(secs.value), p_delay: Number(delay.value) } });
        dlg.close();
        await this.refreshNow();
        this.openBattle(id);
      } catch (e) {
        err.textContent = `⚠️ ${e.message}`;
        err.hidden = false;
        start.disabled = false;
      }
    });
  }

  /* ---------- the lecturer corner ---------- */
  async loadMaterials() {
    const room = this.room;
    try {
      const rows = await db(`room_messages?room=eq.${enc(room)}&kind=eq.set&lecturer=is.true&deleted=is.false&hidden=is.false&set_id=not.is.null&select=id,body,set_id,name&order=id.desc&limit=8`);
      if (room !== this.room) return;
      this.matBox.hidden = !rows.length;
      this.matBox.replaceChildren(el("div", { className: "rm-mats-h" }, "📚 ", el("b", { textContent: "Course materials from your lecturer" })),
        el("div", { className: "rm-mats-list" }, ...rows.map((m) => {
          const b = el("button", { type: "button", className: "rm-mat", title: `Shared by ${m.name}. Tap to add it to your study sets.` }, el("span", { textContent: m.body }), el("small", { textContent: "＋ Add" }));
          b.addEventListener("click", () => this.o.openShared(m.set_id, b));
          return b;
        })));
    } catch { /* the room still works without it */ }
  }

  lecturerDialog() {
    const dlg = el("dialog", { className: "xp-dlg rm-share lt-dlg" });
    const close = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Close" });
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => dlg.remove());
    const box = el("div", { className: "lt-box" });
    dlg.append(el("h2", { textContent: "🎓 Lecturer corner" }), box, el("div", { className: "rm-share-btns" }, close));
    document.body.append(dlg);
    dlg.showModal();
    if (this.lecturer) this.lecturerTools(box, dlg); else this.lecturerVerify(box, dlg);
  }

  lecturerTools(box, dlg) {
    const text = el("textarea", { className: "rm-input", rows: 4, maxLength: MAX_LEN, placeholder: "e.g. The CSC 201 test is on Monday 10am in LT2. Bring your calculators.", ariaLabel: "Notice" });
    const post = el("button", { type: "button", className: "btn", textContent: "📢 Post the notice" });
    post.addEventListener("click", async () => {
      if (!text.value.trim()) return text.focus();
      post.disabled = true;
      try {
        const rows = await db("room_messages?select=*", { method: "POST", prefer: "return=representation", body: { room: this.room, kind: "notice", body: text.value.trim() } });
        this.merge(rows);
        await this.loadPins();
        this.draw(true);
        dlg.close();
        this.o.toast("Notice posted and pinned for 60 days.");
      } catch (e) {
        this.o.toast(e.message);
        post.disabled = false;
      }
    });
    const share = el("button", { type: "button", className: "btn btn-ghost", textContent: "📚 Share course notes as a study set" });
    share.addEventListener("click", () => { dlg.close(); this.shareDialog(); });
    const write = el("button", { type: "button", className: "btn btn-ghost", textContent: "✍️ Write a lecture note with AI first" });
    write.addEventListener("click", () => { dlg.close(); this.o.openLecturer?.(); });
    const battle = el("button", { type: "button", className: "btn btn-ghost", textContent: "⚔️ Run a quiz battle for the class" });
    battle.addEventListener("click", () => { dlg.close(); this.battleDialog(); });
    box.replaceChildren(
      el("p", { className: "lt-ok", textContent: `✅ You're a verified lecturer. Your messages in ${this.code} show a 🎓 Lecturer badge.` }),
      el("h3", { textContent: "Post a notice to the class" }),
      el("p", { className: "cg-sub", textContent: "It stays pinned at the top of the room for 60 days." }),
      text, post,
      el("h3", { textContent: "Course materials" }),
      el("p", { className: "cg-sub", textContent: "Upload your notes in Study Buddy once. Share the study set here and every student gets the summary, flashcards and quiz. It also appears on the room's “Course materials” shelf." }),
      el("div", { className: "lt-btns" }, share, write, battle));
  }

  lecturerVerify(box, dlg) {
    const school = el("input", { className: "cg-input", maxLength: 120, value: this.s.school || "", ariaLabel: "Your school" });
    const note = el("textarea", { className: "rm-input", rows: 3, maxLength: 500, placeholder: "e.g. Dr. A. Okafor, Department of Computer Science. I teach CSC 201.", ariaLabel: "About you" });
    const go = el("button", { type: "button", className: "btn", textContent: "Verify me" });
    const out = el("div", { ariaLive: "polite" });
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        const r = await db("rpc/lecturer_claim", { method: "POST", body: { p_school: school.value.trim(), p_note: note.value.trim() } });
        if (r === "verified") {
          this.lecturer = true;
          this.o.toast("You're verified! Welcome, lecturer. 🎓");
          this.lecturerTools(box, dlg);
          return;
        }
        out.replaceChildren(el("p", { className: "lt-wait", textContent: "📨 Thanks! Your account's email isn't a staff school email, so the Study Buddy team will check your details by hand. Until then you can chat like everyone else." }));
      } catch (e) {
        out.replaceChildren(el("p", { className: "xm-err", textContent: `⚠️ ${e.message}` }));
        go.disabled = false;
      }
    });
    box.replaceChildren(
      el("p", { textContent: "Lecturers get a 🎓 badge, can post notices that stay pinned, and can put course materials on the room's shelf for every student." }),
      el("p", { className: "cg-sub" }, "The quickest way: sign in with your ", el("b", { textContent: "staff school email" }), " (like name@unilag.edu.ng) and confirm it. Then tap Verify me. Otherwise, tell us who you are and we'll check by hand."),
      el("label", { className: "cg-field" }, el("span", { textContent: "Your school" }), school),
      el("label", { className: "cg-field" }, el("span", { textContent: "Your name, department and the courses you teach (only if your email isn't a staff email)" }), note),
      go, out);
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
        this.loadMaterials();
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
    this.drawBattleBar();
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
      const notice = m.kind === "notice";
      const b = el("button", { type: "button", className: `rm-pin${notice ? " rm-pin-notice" : ""}` }, el("span", { textContent: notice ? "📢" : "📌" }), el("span", { className: "rm-pin-txt" }, el("b", { textContent: `${notice ? "Lecturer " : ""}${m.name}: ` }), m.body));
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
      m.lecturer && !ai ? el("span", { className: "rm-badge rm-lect", textContent: "🎓 Lecturer", title: "A verified lecturer" }) : "",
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
    } else if (m.kind === "notice") {
      node.classList.add("rm-notice");
      node.append(el("div", { className: "rm-notice-tag", textContent: "📢 Notice from your lecturer" }), el("p", { className: "rm-body", textContent: m.body }));
    } else if (m.kind === "battle") {
      const go = el("button", { type: "button", className: "btn btn-sm", textContent: "⚔️ Open the battle" });
      go.addEventListener("click", () => this.openBattle(m.battle_id));
      node.classList.add("rm-battle-msg");
      node.append(el("div", { className: "rm-set" }, el("span", { className: "rm-set-ico", textContent: "⚔️" }),
        el("span", {}, el("b", { textContent: m.body.replace(/^⚔️\s*/, "") }), el("small", { textContent: `Started by ${m.name} · everyone in the room can join` })), go));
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
