// Live quiz battles in a course room: everyone gets the same question at the same moment, the
// database keeps the clock and the answers (supabase/play.sql), and fast right answers earn more points.
// The screen asks the database for the battle's state every second, and counts down smoothly in between.

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const medal = (i) => ["🥇", "🥈", "🥉"][i] || `${i + 1}.`;
const pts = (n) => Number(n || 0).toLocaleString("en-NG");
const POLL_MS = 1000;
const REVEAL = 5; // seconds showing the right answer after each question (as in play.sql)

/**
 * Where the battle is at a moment, worked out like the database does:
 * { phase: "lobby" | "question" | "reveal" | "done", i, left (seconds left in this phase) }.
 */
export function phaseAt({ startsAt, seconds, n }, nowMs) {
  const per = seconds + REVEAL;
  const t = (nowMs - startsAt) / 1000;
  if (t < 0) return { phase: "lobby", i: -1, left: -t };
  if (t >= n * per) return { phase: "done", i: n - 1, left: 0 };
  const i = Math.floor(t / per);
  const into = t - i * per;
  return into < seconds ? { phase: "question", i, left: seconds - into } : { phase: "reveal", i, left: per - into };
}

const clock = (s) => {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

/** The link that opens a battle's invitation (works on the live site's /app and on app.html locally). */
export const battleLink = (code) => `${location.origin}${location.pathname}#b=${code}`;
/** The WhatsApp message for a battle: "Can you beat me in Biology?" */
export function battleInvite({ code, course, title, kind }) {
  const what = course || title || "this quiz";
  return kind === "group"
    ? `⚔️ Live quiz battle in ${what}! Same questions for everyone, fastest right answers win. Join with code ${code}: ${battleLink(code)}`
    : `⚔️ Can you beat me in ${what}? Join my live Study Buddy battle with code ${code}: ${battleLink(code)}`;
}

/**
 * The battle screen. o: { id, rpc(name, args), toast, renderMath, confetti, onDone(state),
 *   joined (already a player: battles made with a code), closeText (the last button) }
 */
export class Battle {
  constructor(o) {
    this.o = o;
    this.offset = 0; // server clock minus this device's clock
    this.key = "";
    this.dlg = el("dialog", { className: "bt-dlg", ariaLabel: "Quiz battle" });
    this.dlg.addEventListener("close", () => this.stop());
    this.body = el("div", { className: "bt-body" });
    const x = el("button", { type: "button", className: "bt-x", ariaLabel: "Close the battle", textContent: "✕" });
    x.addEventListener("click", () => this.dlg.close());
    this.dlg.append(x, this.body);
    document.body.append(this.dlg);
  }

  async open() {
    this.dlg.showModal();
    this.body.replaceChildren(el("div", { className: "bt-center" }, el("div", { className: "sv-spin", ariaHidden: "true" }), el("p", { textContent: "Joining the battle…" })));
    try {
      if (!this.o.joined) await this.o.rpc("battle_join", { b: this.o.id });
    } catch (e) {
      if (!/finished/i.test(e.message)) { this.fail(e); return; } // a finished battle still shows its results
    }
    await this.poll();
    this.tickTimer = setInterval(() => this.tick(), 200);
  }

  stop() {
    clearTimeout(this.pollTimer);
    clearInterval(this.tickTimer);
    this.stopped = true;
    this.dlg.remove();
  }

  fail(e) {
    const close = el("button", { type: "button", className: "btn", textContent: "Close" });
    close.addEventListener("click", () => this.dlg.close());
    this.body.replaceChildren(el("div", { className: "bt-center" }, el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${e.message}` }), close));
  }

  async poll() {
    if (this.stopped) return;
    clearTimeout(this.pollTimer);
    const sent = Date.now();
    try {
      const s = await this.o.rpc("battle_state", { b: this.o.id });
      const back = Date.now();
      this.offset = new Date(s.now).getTime() - (sent + back) / 2;
      this.s = s;
      this.render();
    } catch (e) {
      if (!this.s) { this.fail(e); return; }
    }
    if (this.s?.phase !== "done") this.pollTimer = setTimeout(() => this.poll(), POLL_MS);
  }

  /** Between polls: move the countdown, and ask again as soon as the phase should have changed. */
  tick() {
    if (!this.s) return;
    const at = phaseAt({ startsAt: new Date(this.s.starts_at).getTime(), seconds: this.s.seconds, n: this.s.n }, Date.now() + this.offset);
    if (this.timer) this.timer.textContent = clock(at.left);
    if (this.bar) this.bar.style.width = `${Math.max(0, Math.min(100, (at.left / this.s.seconds) * 100))}%`;
    if ((at.phase !== this.s.phase || at.i !== this.s.i) && this.s.phase !== "done" && !this.soon) {
      this.soon = true;
      setTimeout(() => { this.soon = false; this.poll(); }, 150);
    }
  }

  render() {
    const s = this.s;
    // only redraw when something visible changed (keeps buttons steady while the clock runs)
    const key = JSON.stringify([s.phase, s.i, s.my_pick, s.joined, s.players, s.board, s.my_score, this.starting]);
    if (key === this.key) return;
    this.key = key;
    this.timer = null;
    this.bar = null;
    const tag = s.kind === "duel" ? "⚔️ One-on-one" : s.kind === "group" ? "⚔️ Group battle" : "⚔️ Quiz battle";
    const head = el("div", { className: "bt-head" }, el("span", { className: "bt-tag", textContent: s.course ? `${tag} · ${s.course}` : tag }), el("b", { className: "bt-title", textContent: s.title }));
    if (s.phase === "waiting") return this.waiting(head);
    if (s.phase === "expired") return this.expired(head);
    if (s.phase === "lobby") return this.lobby(head);
    if (s.phase === "done") return this.done(head);
    this.question(head);
  }

  /** Before a code battle starts: the code to share, who's in, and (for the host of a group) the Start button. */
  waiting(head) {
    const s = this.s;
    const duel = s.kind === "duel";
    const link = battleLink(s.code);
    const wa = el("a", { className: "btn ch-btn", href: `https://wa.me/?text=${encodeURIComponent(battleInvite(s))}`, target: "_blank", rel: "noopener", textContent: "📲 Invite on WhatsApp" });
    const copy = el("button", { type: "button", className: "btn btn-ghost", textContent: "🔗 Copy link" });
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(battleInvite(s)); this.o.toast("Invitation copied. Paste it to your friends.", "🔗"); }
      catch { this.o.toast(link, "🔗"); }
    });
    let action;
    if (s.host_me && !duel) {
      const go = el("button", { type: "button", className: "btn", textContent: this.starting ? "Starting…" : `▶ Start the battle (${s.players} players)`, disabled: s.players < 2 || this.starting });
      go.addEventListener("click", async () => {
        this.starting = true; this.key = ""; this.render();
        try { await this.o.rpc("battle_start", { b: this.o.id }); } catch (e) { this.o.toast(e.message); }
        this.starting = false; this.poll();
      });
      action = el("div", { className: "bt-center" }, go, s.players < 2 ? el("p", { className: "bt-sub", textContent: "You can start once at least one friend has joined." }) : "");
    } else {
      action = el("p", { className: "bt-in", textContent: duel ? (s.host_me ? "⏳ Waiting for your friend to join… It starts by itself." : "⏳ Starting…") : `⏳ Waiting for ${s.host} to start the battle…` });
    }
    this.body.replaceChildren(head,
      el("div", { className: "bt-center" },
        el("p", { className: "bt-sub", textContent: `${s.n} questions · ${s.seconds} seconds each · made by ${s.host}` }),
        el("p", { className: "bt-label", textContent: duel ? "Your friend joins with this code" : "Friends join with this code" }),
        el("div", { className: "bt-code", textContent: s.code, ariaLabel: `Battle code ${s.code.split("").join(" ")}` }),
        el("div", { className: "bt-share" }, wa, copy),
        el("p", { className: "bt-sub", textContent: `${s.players} ${s.players === 1 ? "player" : "players"} in` }),
        el("div", { className: "bt-names" }, ...s.board.map((x) => el("span", { className: `rm-badge${x.me ? " ok" : ""}`, textContent: x.name })))),
      action,
      el("p", { className: "sv-note", textContent: "Everyone gets the same questions at the same moment. A right answer earns 500 to 1,000 points: the faster, the more. Keep this screen open." }));
  }

  expired(head) {
    const close = el("button", { type: "button", className: "btn", textContent: "Close" });
    close.addEventListener("click", () => this.dlg.close());
    this.body.replaceChildren(head, el("div", { className: "bt-center" },
      el("p", { textContent: "⌛ Nobody joined in time, so this invitation ran out." }), close));
  }

  lobby(head) {
    const s = this.s;
    this.timer = el("div", { className: "bt-count", textContent: "" });
    this.body.replaceChildren(head,
      el("div", { className: "bt-center" },
        el("p", { className: "bt-sub", textContent: `Started by ${s.host} · ${s.n} questions · ${s.seconds} seconds each` }),
        el("p", { className: "bt-label", textContent: "Starts in" }),
        this.timer,
        el("p", { className: "bt-in", textContent: s.joined ? "✅ You're in! Get ready…" : "Joining…" }),
        el("p", { className: "bt-sub", textContent: `${s.players} ${s.players === 1 ? "player" : "players"} so far` }),
        el("div", { className: "bt-names" }, ...s.board.map((x) => el("span", { className: `rm-badge${x.me ? " ok" : ""}`, textContent: x.name })))),
      el("p", { className: "sv-note", textContent: "Answer fast: a right answer earns 500 to 1,000 points, more the quicker you are. Keep this screen open." }));
    this.tick();
  }

  question(head) {
    const s = this.s;
    const q = s.question;
    const reveal = s.phase === "reveal";
    const picked = s.my_pick;
    const opts = q.o.map((text, k) => {
      const b = el("button", { type: "button", className: "opt bt-opt", disabled: reveal || picked != null || !s.joined },
        el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: text }));
      if (picked === k) b.classList.add("picked");
      if (reveal && k === s.answer) b.classList.add("correct");
      if (reveal && picked === k && k !== s.answer) b.classList.add("wrong");
      b.addEventListener("click", () => this.answer(k, s.i));
      return b;
    });
    this.timer = el("span", { className: "bt-timer" });
    this.bar = el("i");
    let status;
    if (reveal) {
      const got = s.my_points ?? 0;
      status = el("div", { className: `bt-status ${got ? "good" : "bad"}` },
        el("b", { textContent: picked == null ? "⏰ No answer this time" : got ? `✅ +${pts(got)} points` : "❌ Not this time" }),
        s.explanation ? el("p", { textContent: s.explanation }) : "",
        el("small", {}, "Next question in ", this.timer));
    } else if (picked != null) {
      status = el("div", { className: "bt-status" }, el("b", { textContent: "🔒 Answer locked in. Waiting for the others…" }));
    } else if (!s.joined) {
      status = el("div", { className: "bt-status" }, el("b", { textContent: "You joined late: watch this one, the next question is yours." }));
    } else status = "";
    this.body.replaceChildren(head,
      el("div", { className: "bt-qhead" },
        el("span", { className: "q-count", textContent: `Question ${s.i + 1} of ${s.n}` }),
        el("span", { className: "bt-score", textContent: `${pts(s.my_score)} pts · #${s.my_rank}` }),
        reveal ? "" : el("span", { className: "bt-clock" }, "⏱ ", this.timer)),
      reveal ? "" : el("div", { className: "bt-bar", ariaHidden: "true" }, this.bar),
      el("p", { className: "q-text", textContent: q.q }),
      el("div", { className: "options" }, ...opts),
      status,
      reveal ? this.board(s.board.slice(0, 5), "Top 5 so far") : "");
    this.o.renderMath?.(this.body);
    this.tick();
  }

  async answer(k, i) {
    if (this.s.my_pick != null) return;
    this.s = { ...this.s, my_pick: k };
    this.key = "";
    this.render();
    try {
      await this.o.rpc("battle_answer", { b: this.o.id, qi: i, choice: k });
    } catch (e) {
      this.o.toast(e.message);
      this.poll();
    }
  }

  done(head) {
    const s = this.s;
    const close = el("button", { type: "button", className: "btn", textContent: this.o.closeText || "Back to the chat" });
    close.addEventListener("click", () => this.dlg.close());
    if (s.joined && s.my_rank === 1 && s.my_score > 0) this.o.confetti?.();
    this.body.replaceChildren(head,
      el("div", { className: "bt-center" },
        el("div", { className: "sv-big", textContent: "🏆", ariaHidden: "true" }),
        el("h2", { textContent: "Battle over!" }),
        s.joined ? el("p", { className: "bt-sub", textContent: s.kind === "duel" && s.players === 2
          ? `${s.my_rank === 1 && s.my_score > 0 ? (s.board[0].score === s.board[1]?.score ? "🤝 It's a draw!" : "🎉 You won!") : "So close! Ask for a rematch."} ${pts(s.my_score)} points · ${s.my_right ?? 0} of ${s.n} right.`
          : `You came #${s.my_rank} of ${s.players} with ${pts(s.my_score)} points · ${s.my_right ?? 0} of ${s.n} right.` }) : ""),
      this.board(s.board, "Final leaderboard"),
      el("div", { className: "bt-center" }, close));
    this.o.onDone?.(s);
  }

  board(rows, heading) {
    return el("div", { className: "ch-board bt-board" },
      el("div", { className: "ch-board-h", textContent: heading }),
      el("ol", {}, ...rows.map((x, i) => el("li", { className: x.me ? "me" : "" },
        el("span", { className: "ch-medal", textContent: medal(i) }), el("span", { className: "ch-who", textContent: x.name }), el("b", { textContent: pts(x.score) })))));
  }
}
