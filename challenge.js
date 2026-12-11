// Quiz challenges: "I scored 80% on Photosynthesis. Can you beat me?" shared on WhatsApp.
//  - shareChallenge(): after a quiz, saves the questions online (supabase/play.sql) and opens WhatsApp with the link.
//  - ChallengePage: what a friend sees when they open the link. No account needed: they type a name, answer
//    every question, and the database marks the answers (they never see them before), then shows the leaderboard.

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const NAME_KEY = "sb-play-name";
const medal = (i) => ["🥇", "🥈", "🥉"][i] || `${i + 1}.`;

/** The study set's quiz in the shape the database keeps: [{ q, o, a, e }], at most `max` questions. */
export function toQuizQuestions(quiz, max = 20) {
  return (Array.isArray(quiz) ? quiz : [])
    .filter((x) => x && typeof x.question === "string" && x.question.trim() && Array.isArray(x.options) && x.options.length === 4 && Number.isInteger(x.answer_index))
    .slice(0, max)
    .map((x) => ({
      q: x.question.trim().slice(0, 1000),
      o: x.options.map((o) => String(o).trim().slice(0, 400) || "–"),
      a: x.answer_index,
      ...(x.explanation ? { e: String(x.explanation).slice(0, 1500) } : {}),
    }));
}

/** The link that opens a challenge (works on the live site's /app and on app.html locally). */
export const challengeLink = (id) => `${location.origin}${location.pathname}#c=${id}`;

/** The message sent to WhatsApp. */
export function challengeText({ score, title, link }) {
  return `🧠 I scored ${score}% on the "${title}" quiz on Study Buddy. Can you beat me? 😏\n👉 ${link}`;
}

/** Share buttons: WhatsApp, the phone's own share sheet (if any), and copy link. */
function shareButtons(text, link, toast) {
  const wa = el("a", { className: "btn ch-wa", href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener", textContent: "📲 Send on WhatsApp" });
  const copy = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "🔗 Copy link" });
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(link); toast("Link copied. Paste it in any chat.", "🔗"); } catch { prompt("Copy this link:", link); }
  });
  const more = navigator.share ? el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "📤 Other apps" }) : "";
  if (more) more.addEventListener("click", () => navigator.share({ text }).catch(() => {}));
  return el("div", { className: "ch-share" }, wa, el("div", { className: "ch-share-more" }, more, copy));
}

/**
 * After a quiz: asks for the name friends will see, saves the challenge and shows the share buttons.
 * o: { rest (auth.rest), signedIn(), signIn(), myChatName(), toast, title, quiz, score, cache: { get, set } }
 */
export async function shareChallenge(o) {
  if (!o.signedIn()) return o.signIn();
  const qs = toQuizQuestions(o.quiz);
  if (!qs.length) return o.toast("This study set has no quiz questions to share.", "⚠️");
  const dlg = el("dialog", { className: "xp-dlg ch-dlg" });
  dlg.addEventListener("close", () => dlg.remove());
  const close = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "Close" });
  close.addEventListener("click", () => dlg.close());
  const body = el("div", { className: "ch-body" });
  dlg.append(el("h2", { textContent: "📲 Challenge your friends" }), body, el("div", { className: "rm-share-btns" }, close));
  document.body.append(dlg);
  dlg.showModal();

  const ready = (id) => {
    const link = challengeLink(id);
    body.replaceChildren(
      el("p", { textContent: `Your friends answer the same ${qs.length} questions, without seeing the answers first. Everyone who plays shows up on the leaderboard.` }),
      el("blockquote", { className: "ch-preview", textContent: challengeText({ score: o.score, title: o.title, link }) }),
      shareButtons(challengeText({ score: o.score, title: o.title, link }), link, o.toast),
      el("p", { className: "sv-note", textContent: "Friends don't need an account to play." }));
  };
  // the same quiz and score was shared before: reuse that link
  const known = o.cache.get();
  if (known && known.score === o.score) return ready(known.id);

  const name = el("input", { className: "cg-input", maxLength: 30, placeholder: "e.g. Tobi", value: localStorage.getItem(NAME_KEY) || "", ariaLabel: "Your name" });
  const go = el("button", { type: "button", className: "btn", textContent: "Make my challenge" });
  const err = el("p", { className: "xm-err", role: "alert", hidden: true });
  body.replaceChildren(
    el("p", {}, "You scored ", el("b", { textContent: `${o.score}%` }), `. Send this quiz to friends and see who scores higher!`),
    el("label", { className: "cg-field" }, el("span", { textContent: "Your name (friends will see it)" }), name),
    go, err);
  if (!name.value) o.myChatName?.().then((n) => { if (n && !name.value) name.value = n; }).catch(() => {});
  name.focus();
  const make = async () => {
    err.hidden = true;
    if (!name.value.trim()) { err.textContent = "⚠️ Type your name first."; err.hidden = false; return; }
    go.disabled = true;
    go.textContent = "Making it…";
    try {
      const id = await o.rest("rpc/challenge_create", {
        method: "POST", body: { p_name: name.value.trim(), p_title: o.title.slice(0, 200), p_questions: qs, p_score: o.score },
        offline: "Couldn't reach the server. Check your internet connection.", failed: "Couldn't make the challenge. Please try again.",
      });
      localStorage.setItem(NAME_KEY, name.value.trim());
      o.cache.set({ id, score: o.score });
      ready(id);
    } catch (e) {
      err.textContent = `⚠️ ${e.message}`;
      err.hidden = false;
      go.disabled = false;
      go.textContent = "Make my challenge";
    }
  };
  go.addEventListener("click", make);
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") make(); });
}

/** The page a friend opens from the link. o: { rest, renderMath, toast, onStart (go to the app's start page) } */
export class ChallengePage {
  constructor(root, o) {
    this.root = root;
    this.o = o;
  }

  async show(id) {
    this.id = id;
    this.root.replaceChildren(el("div", { className: "card ch-card", role: "status" }, el("div", { className: "sv-spin", ariaHidden: "true" }), el("p", { textContent: "Loading the challenge…" })));
    try {
      this.c = await this.o.rest("rpc/challenge_get", { method: "POST", anon: true, body: { cid: id },
        offline: "Couldn't load the challenge. Check your internet connection.", failed: "Couldn't load this challenge. The link may be wrong." });
    } catch (e) {
      const home = el("button", { type: "button", className: "btn", textContent: "Go to Study Buddy" });
      home.addEventListener("click", () => this.o.onStart());
      this.root.replaceChildren(el("div", { className: "card ch-card" }, el("div", { className: "sv-big", textContent: "😕" }), el("p", { textContent: e.message }), home));
      return;
    }
    this.intro();
  }

  intro() {
    const c = this.c;
    const name = el("input", { className: "cg-input", maxLength: 30, placeholder: "e.g. Ada", value: localStorage.getItem(NAME_KEY) || "", ariaLabel: "Your name" });
    const go = el("button", { type: "button", className: "btn ch-go", textContent: "Start the challenge →" });
    const err = el("p", { className: "xm-err", role: "alert", hidden: true });
    const start = () => {
      if (!name.value.trim()) { err.textContent = "⚠️ Type your name first, so it shows on the leaderboard."; err.hidden = false; name.focus(); return; }
      localStorage.setItem(NAME_KEY, name.value.trim());
      this.player = name.value.trim();
      this.picks = [];
      this.ask(0);
    };
    go.addEventListener("click", start);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") start(); });
    this.root.replaceChildren(el("div", { className: "card ch-card" },
      el("div", { className: "ch-eyebrow", textContent: "⚔️ Quiz challenge" }),
      el("h1", {}, el("span", { textContent: c.name }), " scored ", el("span", { className: "grad-text", textContent: `${c.score}%` })),
      el("p", { className: "ch-sub" }, "on ", el("b", { textContent: `“${c.title}”` }), ` · ${c.questions.length} questions. Can you beat them?`),
      el("label", { className: "cg-field ch-name" }, el("span", { textContent: "Your name" }), name),
      go, err,
      c.board.length > 1 ? this.board(c.board, "Leaderboard so far") : "",
      el("p", { className: "sv-note", textContent: `${c.players} ${c.players === 1 ? "person has" : "people have"} played. No account needed: answers are checked at the end.` })));
  }

  ask(i) {
    const q = this.c.questions[i];
    const n = this.c.questions.length;
    const opts = q.o.map((text, k) => {
      const b = el("button", { type: "button", className: "opt", ariaPressed: "false" }, el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: text }));
      b.addEventListener("click", () => {
        this.picks[i] = k;
        for (const x of opts) { x.classList.remove("picked"); x.setAttribute("aria-pressed", "false"); x.disabled = true; }
        b.classList.add("picked");
        b.setAttribute("aria-pressed", "true");
        setTimeout(() => (i + 1 < n ? this.ask(i + 1) : this.submit()), 350);
      });
      return b;
    });
    const back = el("button", { type: "button", className: "linklike", textContent: "← Previous question", hidden: i === 0 });
    back.addEventListener("click", () => this.ask(i - 1));
    this.root.replaceChildren(el("div", { className: "card ch-card ch-q" },
      el("div", { className: "q-head" }, el("div", { className: "q-count", textContent: `Question ${i + 1} of ${n}` }), el("span", { className: "ch-vs", textContent: `To beat: ${this.c.score}%` })),
      el("div", { className: "ch-bar", ariaHidden: "true" }, el("i", { style: `width:${Math.round((i / n) * 100)}%` })),
      el("p", { className: "q-text", textContent: q.q }),
      el("div", { className: "options" }, ...opts),
      back));
    if (this.picks[i] != null) opts[this.picks[i]].classList.add("picked");
    this.o.renderMath?.(this.root);
    window.scrollTo({ top: 0 });
  }

  async submit() {
    this.root.replaceChildren(el("div", { className: "card ch-card", role: "status" }, el("div", { className: "sv-spin", ariaHidden: "true" }), el("p", { textContent: "Checking your answers…" })));
    let r;
    try {
      r = await this.o.rest("rpc/challenge_play", { method: "POST", anon: true, body: { cid: this.id, player: this.player, picks: this.c.questions.map((_, k) => this.picks[k] ?? -1) },
        offline: "Couldn't reach the server. Check your internet connection.", failed: "Couldn't check your answers. Please try again." });
    } catch (e) {
      const again = el("button", { type: "button", className: "btn", textContent: "Try again" });
      again.addEventListener("click", () => this.submit());
      this.root.replaceChildren(el("div", { className: "card ch-card" }, el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` }), again));
      return;
    }
    this.result(r);
  }

  result(r) {
    const won = r.score > r.to_beat, tie = r.score === r.to_beat;
    const head = won ? `🏆 You beat ${r.name}!` : tie ? `🤝 A tie with ${r.name}!` : `So close! ${r.name} wins this time.`;
    if (won) this.o.confetti?.();
    const link = challengeLink(this.id);
    const text = `${won ? "🏆" : "🧠"} I scored ${r.score}% on the "${this.c.title}" quiz challenge on Study Buddy${won ? ` and beat ${r.name}` : ""}. Your turn 👉 ${link}`;
    const again = el("button", { type: "button", className: "btn btn-ghost btn-sm", textContent: "↻ Play again" });
    again.addEventListener("click", () => { this.picks = []; this.ask(0); });
    const study = el("button", { type: "button", className: "btn", textContent: "📚 Make flashcards & quizzes from my notes (free)" });
    study.addEventListener("click", () => this.o.onStart());
    const review = this.c.questions.map((q, k) => {
      const ok = this.picks[k] === r.answers[k].a;
      return el("div", { className: ok ? "ok" : "no" },
        el("strong", { textContent: `${ok ? "✅" : "❌"} ${q.q}` }), el("br"),
        ok ? "" : el("span", { textContent: `You said: ${q.o[this.picks[k]] ?? "nothing"}. ` }),
        el("span", { textContent: `Answer: ${q.o[r.answers[k].a]}` }),
        r.answers[k].e ? el("small", { className: "ch-why", textContent: r.answers[k].e }) : "");
    });
    this.root.replaceChildren(
      el("div", { className: "card ch-card ch-result" },
        el("div", { className: "ch-scores" },
          el("div", {}, el("small", { textContent: "You" }), el("b", { textContent: `${r.score}%` })),
          el("span", { className: "ch-vs-big", textContent: "vs" }),
          el("div", {}, el("small", { textContent: r.name }), el("b", { textContent: `${r.to_beat}%` }))),
        el("h2", { textContent: head }),
        el("p", { className: "ch-sub", textContent: `${r.correct} of ${r.n} right · you're number ${r.rank} on the leaderboard` }),
        shareButtons(text, link, this.o.toast),
        this.board(r.board, "🏆 Leaderboard", this.player),
        el("div", { className: "hero-actions", style: "justify-content:center" }, again)),
      el("div", { className: "card ch-card" }, el("h3", { textContent: "Check your answers" }), el("div", { className: "review" }, ...review)),
      el("div", { className: "card ch-card ch-cta" },
        el("h3", { textContent: "Want to score higher next time?" }),
        el("p", { textContent: "Study Buddy turns your lecture notes, textbooks and past questions into summaries, flashcards and quizzes in about a minute." }),
        study));
    this.o.renderMath?.(this.root);
    window.scrollTo({ top: 0 });
  }

  board(rows, heading, me) {
    return el("div", { className: "ch-board" },
      el("div", { className: "ch-board-h", textContent: heading }),
      el("ol", {}, ...rows.map((x, i) => el("li", { className: me && x.name.toLowerCase() === me.toLowerCase() ? "me" : "" },
        el("span", { className: "ch-medal", textContent: medal(i) }), el("span", { className: "ch-who", textContent: x.name }), el("b", { textContent: `${x.score}%` })))));
  }
}
