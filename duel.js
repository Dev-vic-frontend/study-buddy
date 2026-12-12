// Live study battles: challenge a friend one-on-one ("Can you beat your friend in Biology?"), run a group
// battle for your study group, join one with a code, and see this week's leaderboard for every course.
// The database (supabase/battles.sql) keeps the clock, the answers and the scores; the battle screen is battle.js.
import { Battle } from "./battle.js";
import { toQuizQuestions } from "./challenge.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const NAME_KEY = "sb-play-name", COURSE_KEY = "sb-battle-course";
export const MAX_QUESTIONS = 10;
const pts = (n) => Number(n || 0).toLocaleString("en-NG");
const medal = (r) => ["🥇", "🥈", "🥉"][r - 1] || `${r}.`;

/** Up to 10 questions for a battle from a study set's quiz, mixed so it isn't the order the host just practised. */
export function battleQuestions(quiz, rand = Math.random) {
  const qs = toQuizQuestions(quiz, 40);
  for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
  return qs.slice(0, MAX_QUESTIONS);
}
/** A course name for the battle: a course code in the set's title ("BIO 101 notes" → "BIO 101"), or the last one used. */
export function guessCourse(title = "", last = "") {
  const m = String(title).toUpperCase().match(/\b([A-Z]{2,5})\s*-?\s*(\d{3}[A-Z]?)\b/);
  return m ? `${m[1]} ${m[2]}` : last;
}
/** "abc 234" → "ABC234": the code as the database keeps it. */
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

/**
 * o: { rpc(name, args), signedIn(), signIn(why), myName() -> Promise<string>, getSet() -> { title, quiz } | null,
 *      toast, renderMath, confetti, onResult(state) }
 */
export class BattleHub {
  constructor(o) { this.o = o; }

  /** tab: "duel" | "group" | "join" | "board"; code: a code from an invitation link. */
  async open(tab = "duel", code = "") {
    if (!this.o.signedIn()) {
      this.o.signIn(code ? "Create a free account (or sign in) to join the battle. It takes a few seconds." : "Create a free account to battle your friends live.");
      this.after = { tab, code };
      return;
    }
    this.close();
    const d = el("dialog", { className: "xp-dlg bh-dlg", ariaLabel: "Live study battles" });
    d.addEventListener("close", () => d.remove());
    const x = el("button", { type: "button", className: "bt-x", ariaLabel: "Close", textContent: "✕" });
    x.addEventListener("click", () => d.close());
    this.tabs = el("div", { className: "bh-tabs", role: "tablist" });
    this.box = el("div", { className: "bh-box" });
    d.append(x, el("h2", { textContent: "⚔️ Live study battles" }),
      el("p", { className: "bh-lead", textContent: "Same questions, same moment. The fastest right answers win." }), this.tabs, this.box);
    document.body.append(d);
    this.dlg = d;
    d.showModal();
    this.name = localStorage.getItem(NAME_KEY) || (await this.o.myName().catch(() => "")) || "";
    this.code = cleanCode(code);
    this.show(tab);
  }
  /** Picks up where the student was going before they had to sign in. */
  resume() { if (this.after && this.o.signedIn()) { const a = this.after; this.after = null; this.open(a.tab, a.code); } }
  close() { this.dlg?.open && this.dlg.close(); }

  show(tab) {
    const TABS = [["duel", "🤝 Challenge a friend"], ["group", "👥 Group battle"], ["join", "🔑 Join"], ["board", "🏆 Leaderboard"]];
    this.tabs.replaceChildren(...TABS.map(([id, label]) => {
      const b = el("button", { type: "button", role: "tab", className: "bh-tab", textContent: label, ariaSelected: String(id === tab) });
      b.addEventListener("click", () => this.show(id));
      return b;
    }));
    if (tab === "join") return this.joinForm();
    if (tab === "board") return this.board();
    return this.makeForm(tab);
  }

  nameInput() {
    return el("input", { className: "cg-input", maxLength: 30, placeholder: "e.g. Ada", value: this.name, ariaLabel: "Your name in the battle", autocomplete: "nickname" });
  }
  err() { return el("p", { className: "xm-err", role: "alert", hidden: true }); }
  fail(err, e, btn) { err.textContent = `⚠️ ${e.message || e}`; err.hidden = false; if (btn) btn.disabled = false; }

  makeForm(kind) {
    const set = this.o.getSet();
    const qs = set ? battleQuestions(set.quiz) : [];
    if (qs.length < 3) {
      this.box.replaceChildren(el("div", { className: "bh-empty" },
        el("p", { textContent: "Open a study set first: its quiz becomes the battle's questions." }),
        el("p", { className: "sv-note", textContent: "Got a code from a friend? Use the 🔑 Join tab." })));
      return;
    }
    const course = el("input", { className: "cg-input", maxLength: 60, placeholder: "e.g. Biology or BIO 101", value: guessCourse(set.title, localStorage.getItem(COURSE_KEY) || ""), ariaLabel: "Course" });
    const name = this.nameInput();
    const secs = el("select", { className: "cg-input", ariaLabel: "Seconds for each question" },
      ...[[15, "15 seconds (fast)"], [20, "20 seconds"], [30, "30 seconds (relaxed)"]].map(([v, t]) => el("option", { value: v, textContent: t, selected: v === 20 })));
    const err = this.err();
    const go = el("button", { type: "button", className: "btn", textContent: kind === "duel" ? "⚔️ Create the challenge" : "⚔️ Create the group battle" });
    go.addEventListener("click", async () => {
      if (!name.value.trim()) return this.fail(err, "Type your name first.");
      go.disabled = true; err.hidden = true;
      try {
        const r = await this.o.rpc("battle_host", { p_kind: kind, p_title: set.title.slice(0, 200), p_course: course.value, p_questions: qs, p_seconds: Number(secs.value), p_name: name.value });
        this.remember(name.value, course.value);
        this.play(r.id);
      } catch (e) { this.fail(err, e, go); }
    });
    this.box.replaceChildren(
      el("p", { className: "bh-what" }, kind === "duel"
        ? "Challenge one friend. You both get the same "
        : "Battle your study group or class (up to 50 people). Everyone gets the same ",
      el("b", { textContent: `${qs.length} questions` }), ` from “${set.title}”.`),
      el("label", { className: "bh-field" }, el("span", { textContent: "Course" }), course),
      el("label", { className: "bh-field" }, el("span", { textContent: "Your name" }), name),
      el("label", { className: "bh-field" }, el("span", { textContent: "Time per question" }), secs),
      err, go,
      el("p", { className: "sv-note", textContent: kind === "duel"
        ? "You'll get a code and a WhatsApp link. The battle starts as soon as your friend joins."
        : "You'll get a code and a WhatsApp link. Start the battle when everyone is in. Points count towards this week's leaderboard for the course." }));
  }

  joinForm() {
    const code = el("input", { className: "cg-input bh-code-in", maxLength: 7, placeholder: "ABC234", value: this.code, ariaLabel: "Battle code", autocapitalize: "characters", autocomplete: "off" });
    code.addEventListener("input", () => { code.value = cleanCode(code.value); });
    const name = this.nameInput();
    const err = this.err();
    const go = el("button", { type: "button", className: "btn", textContent: "⚔️ Join the battle" });
    go.addEventListener("click", async () => {
      if (cleanCode(code.value).length !== 6) return this.fail(err, "The code has 6 letters and numbers.");
      if (!name.value.trim()) return this.fail(err, "Type your name first.");
      go.disabled = true; err.hidden = true;
      try {
        const id = await this.o.rpc("battle_join_code", { p_code: cleanCode(code.value), p_name: name.value });
        this.remember(name.value);
        this.play(id);
      } catch (e) { this.fail(err, e, go); }
    });
    this.box.replaceChildren(
      el("label", { className: "bh-field" }, el("span", { textContent: "Battle code" }), code),
      el("label", { className: "bh-field" }, el("span", { textContent: "Your name" }), name),
      err, go);
    (this.code ? name : code).focus();
  }

  remember(name, course) {
    this.name = name.trim();
    try { localStorage.setItem(NAME_KEY, this.name); if (course != null) localStorage.setItem(COURSE_KEY, course.trim()); } catch { /* ignore */ }
  }

  play(id) {
    this.close();
    new Battle({
      id, joined: true, closeText: "Done", rpc: this.o.rpc, toast: this.o.toast, renderMath: this.o.renderMath, confetti: this.o.confetti,
      onDone: (s) => this.o.onResult?.({ ...s, id }),
    }).open();
  }

  async board(course = this.course ?? (localStorage.getItem(COURSE_KEY) || "")) {
    this.course = course;
    this.box.replaceChildren(el("div", { className: "bt-center" }, el("div", { className: "sv-spin", ariaHidden: "true" }), el("p", { textContent: "Loading this week's leaderboard…" })));
    let r;
    try { r = await this.o.rpc("battle_leaderboard", { p_course: course }); }
    catch (e) { this.box.replaceChildren(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` })); return; }
    const chip = (label, value) => {
      const b = el("button", { type: "button", className: "chip-sm bh-chip", textContent: label, ariaPressed: String((r.course || "") === value) });
      b.addEventListener("click", () => this.board(value));
      return b;
    };
    const courses = [...new Set([...(r.course ? [r.course] : []), ...r.courses])];
    const find = el("input", { className: "cg-input", maxLength: 60, placeholder: "Another course, e.g. Chemistry", ariaLabel: "Find a course" });
    find.addEventListener("keydown", (e) => { if (e.key === "Enter" && find.value.trim()) this.board(find.value); });
    const ends = new Date(new Date(r.week_start).getTime() + 7 * 864e5);
    const row = (x) => el("li", { className: x.me ? "me" : "" },
      el("span", { className: "ch-medal", textContent: medal(x.rank) }),
      el("span", { className: "ch-who" }, x.name, el("small", { textContent: `${x.battles} battle${x.battles === 1 ? "" : "s"} · ${x.wins} win${x.wins === 1 ? "" : "s"}` })),
      el("b", { textContent: pts(x.points) }));
    const mine = r.me && !r.rows.some((x) => x.me) ? el("ol", { className: "bh-mine" }, row(r.me)) : "";
    this.box.replaceChildren(
      el("div", { className: "bh-chips" }, chip("All courses", ""), ...courses.map((c) => chip(c, c))),
      find,
      el("div", { className: "ch-board bt-board" },
        el("div", { className: "ch-board-h", textContent: `${r.course ? `${r.course} · ` : ""}This week · new week ${ends.toLocaleDateString(undefined, { weekday: "long" })}` }),
        r.rows.length ? el("ol", {}, ...r.rows.map(row)) : el("p", { className: "bh-none", textContent: r.course ? `No battles in ${r.course} yet this week. Start one and take the top spot!` : "No battles yet this week. Start one and take the top spot!" }),
        mine),
      el("p", { className: "sv-note", textContent: "Points from every live battle this week (one-on-one, group and class chat). Only battles with two or more players count." }));
  }
}
