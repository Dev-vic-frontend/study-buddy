// The XP system on screen: "+20 XP" pop-ups, badge and level-up celebrations, the level chip in the
// progress strip, and the "Level and achievements" part of My progress.
import * as xp from "./xp.js";
import { confetti, toast } from "./fun.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

let pending = 0, popTimer = null, popEl = null;
/** A small "+N XP" chip that floats up from the bottom of the screen. Several quick ones add up. */
function pop(n, note) {
  if (!n) return;
  pending += n;
  if (!popEl) {
    popEl = el("div", { className: "xp-pop", role: "status", ariaLive: "polite" });
    document.body.append(popEl);
  }
  popEl.replaceChildren(el("b", { textContent: `+${pending} XP` }), el("span", { textContent: note }));
  popEl.classList.remove("show"); void popEl.offsetWidth; popEl.classList.add("show");
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { popEl.classList.remove("show"); pending = 0; }, 2200);
}

/**
 * Records a study action and shows what it earned. kind and opts as in xp.award().
 * Returns the award (or null when there's nowhere to save it).
 */
export function earn(kind, opts = {}) {
  const d = xp.load();
  const r = kind === "studied" ? xp.studiedToday(d, opts.streak) : xp.award(d, kind, opts);
  xp.save(d);
  show(r, opts.note || xp.RULES[kind]?.label || "Studied today");
  dispatchEvent(new CustomEvent("sb-xp", { detail: r }));
  return r;
}

function show(r, note) {
  pop(r.xp, note);
  // the bigger moments get a toast each, a little apart so they can be read
  const big = [
    ...r.challenges.map((c) => [`Weekly challenge done: ${c.text}`, c.icon]),
    ...r.badges.map((b) => [`New badge: ${b.name}`, b.icon]),
    ...(r.levelUp ? [[`Level up! You're now level ${r.levelUp.n}, ${r.levelUp.name}`, "⭐"]] : []),
  ];
  big.forEach(([text, icon], i) => setTimeout(() => toast(text, icon), 700 + i * 1600));
  if (big.length) setTimeout(() => confetti({ count: r.levelUp ? 160 : 90 }), 700);
}

/** The level chip in a study set's progress strip. */
export function renderChip(root) {
  if (!root) return;
  const d = xp.load(), lv = xp.levelOf(d.total);
  root.querySelector(".xp-lv").textContent = `Level ${lv.n} · ${d.total.toLocaleString()} XP`;
  root.querySelector(".xp-next").textContent = `${(lv.to - d.total).toLocaleString()} XP to level ${lv.n + 1}`;
  root.querySelector(".xp-bar i").style.width = `${lv.pct}%`;
  root.title = `${lv.name}. ${lv.into} of ${lv.need} XP into this level.`;
}

/** "Level and achievements" for the My progress page: level, this week's challenges, badges, recent XP. */
export function card(now = Date.now()) {
  const d = xp.load();
  const lv = xp.levelOf(d.total);
  const week = xp.weekOf(now);
  const wk = d.week.id === week ? d.week : { n: {}, done: [], days: [] };
  const left = xp.daysLeftInWeek(now);

  const level = el("div", { className: "xp-level" },
    el("div", { className: "xp-medal", ariaHidden: "true" }, el("b", { textContent: String(lv.n) }), el("small", { textContent: "level" })),
    el("div", { className: "xp-level-main" },
      el("h2", { textContent: `Level ${lv.n}: ${lv.name}` }),
      el("div", { className: "xp-bar big", role: "progressbar", ariaValueMin: "0", ariaValueMax: String(lv.need), ariaValueNow: String(lv.into), ariaLabel: `Progress to level ${lv.n + 1}` }, el("i", { style: `width:${lv.pct}%` })),
      el("p", { className: "pg-note", textContent: `${d.total.toLocaleString()} XP in total · ${(lv.to - d.total).toLocaleString()} XP to level ${lv.n + 1}${(wk.n.xp || 0) ? ` · ${wk.n.xp} XP this week` : ""}` })));

  const chal = xp.challengesFor(week).map((c) => {
    const have = Math.min(c.goal, wk.n[c.n] || 0), done = wk.done.includes(c.id);
    return el("li", { className: done ? "done" : "" },
      el("span", { className: "xp-c-ico", ariaHidden: "true", textContent: done ? "✅" : c.icon }),
      el("div", { className: "xp-c-main" },
        el("b", { textContent: c.text }),
        el("div", { className: "xp-bar", role: "img", ariaLabel: `${have} of ${c.goal}` }, el("i", { style: `width:${Math.round((have / c.goal) * 100)}%` })),
        el("small", { textContent: done ? `Done · +${xp.RULES.challenge.xp} XP` : `${have} / ${c.goal} · +${xp.RULES.challenge.xp} XP` })));
  });
  const all = wk.done.includes("all");
  const challenges = el("div", { className: "xp-sec" },
    el("h3", { textContent: "This week's challenges" }),
    el("p", { className: "pg-note", textContent: all ? `🏆 All three done. Weekly champion! New challenges on Monday.` : `${plural(left, "day")} left. Finish all three for a ${xp.RULES.champion.xp} XP bonus.` }),
    el("ul", { className: "xp-challenges" }, ...chal));

  const got = xp.BADGES.filter((b) => d.badges[b.id]).length;
  const badges = el("div", { className: "xp-sec" },
    el("h3", { textContent: `Badges (${got} of ${xp.BADGES.length})` }),
    el("ul", { className: "xp-badges" }, ...xp.BADGES.map((b) => {
      const at = d.badges[b.id];
      return el("li", { className: at ? "got" : "", title: at ? `${b.how}. Earned ${new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : b.how },
        el("span", { className: "xp-b-ico", ariaHidden: "true", textContent: at ? b.icon : "🔒" }),
        el("b", { textContent: b.name }), el("small", { textContent: b.how }));
    })));

  const days = xp.recentDays(d, 7, now), top = Math.max(1, ...days.map((x) => x.xp));
  const chart = el("div", { className: "xp-week", role: "img", ariaLabel: `XP over the last 7 days: ${days.map((x) => `${new Date(`${x.day}T12:00`).toLocaleDateString(undefined, { weekday: "short" })} ${x.xp}`).join(", ")}` },
    ...days.map((x) => el("div", { className: "xp-day", title: `${x.xp} XP` },
      el("small", { className: "xp-day-n", textContent: x.xp ? String(x.xp) : "" }),
      el("i", { style: `height:${Math.max(x.xp ? 6 : 2, Math.round((x.xp / top) * 64))}px` }),
      el("small", { textContent: new Date(`${x.day}T12:00`).toLocaleDateString(undefined, { weekday: "narrow" }) }))));
  const log = d.log.slice(0, 8);
  const recent = el("div", { className: "xp-sec" },
    el("h3", { textContent: "XP in the last 7 days" }), chart,
    log.length ? el("ul", { className: "xp-log" }, ...log.map((e) => el("li", {},
      el("span", { textContent: e.times > 1 ? `${e.note} ×${e.times}` : e.note }),
      el("b", { textContent: `+${e.xp}` })))) : "");

  const how = el("details", { className: "xp-how" }, el("summary", { textContent: "How to earn XP" }),
    el("ul", {}, ...[
      ["Review a flashcard", `${xp.RULES.card.xp} XP`], ["Finish a flashcard round or a lesson", `${xp.RULES.deck.xp} / ${xp.RULES.lesson.xp} XP`],
      ["Tick off a study plan task", `${xp.RULES.task.xp} XP`], [`Pass a quiz (${xp.PASS}% or more)`, `${xp.RULES.quizPass.xp} XP, +${xp.RULES.quizGreat.xp} at 80%`],
      ["Finish a practice exam", `${xp.RULES.exam.xp} XP`], ["Beat your previous exam score", "3 XP a point, up to 90"],
      ["Get a topic right that you used to get wrong", `${xp.RULES.revise.xp} XP, ${xp.RULES.fixed.xp} when it's fixed`],
      ["Finish a focus session in a study room", `${xp.RULES.focus.xp} XP`],
      ["Play a live battle, and win it", `${xp.RULES.battle.xp} XP, +${xp.RULES.battleWin.xp} for a win`],
      ["Study today, and keep your streak", `${xp.RULES.day.xp} XP, bonuses at 3, 7, 14 and 30 days`],
    ].map(([a, b]) => el("li", {}, el("span", { textContent: a }), el("b", { textContent: b })))),
    el("p", { className: "pg-note", textContent: "Each kind of XP has a daily limit, so steady learning earns more than repeating one easy thing." }));

  return el("div", { className: "card pg-card xp-card" }, level, challenges, badges, recent, how);
}
