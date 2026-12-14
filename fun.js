// Small "delight" helpers shared by the app and the home page:
// confetti, toasts and a daily study streak. No libraries.

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- confetti ---------- */
export function confetti({ count = 140, origin } = {}) {
  if (reduced()) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  c.setAttribute("aria-hidden", "true");
  document.body.append(c);
  const ctx = c.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
  const colors = ["#5b4ce6", "#a855f7", "#ec4899", "#22c55e", "#f59e0b", "#38bdf8"];
  const ox = (origin?.x ?? innerWidth / 2) * dpr, oy = (origin?.y ?? innerHeight / 3) * dpr;
  const bits = Array.from({ length: count }, () => {
    const a = Math.random() * Math.PI * 2, s = (4 + Math.random() * 9) * dpr;
    return { x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6 * dpr, w: (5 + Math.random() * 6) * dpr, h: (8 + Math.random() * 8) * dpr,
      r: Math.random() * 6, vr: (Math.random() - .5) * .3, color: colors[(Math.random() * colors.length) | 0] };
  });
  let t = 0;
  (function frame() {
    t++;
    ctx.clearRect(0, 0, W, H);
    for (const b of bits) {
      b.vy += .32 * dpr; b.vx *= .985; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r);
      ctx.globalAlpha = Math.max(0, 1 - t / 150);
      ctx.fillStyle = b.color; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r)));
      ctx.restore();
    }
    if (t < 150) requestAnimationFrame(frame); else c.remove();
  })();
}

/* ---------- toast ---------- */
export function toast(text, icon = "✨") {
  let host = document.querySelector(".toasts");
  if (!host) { host = document.createElement("div"); host.className = "toasts"; host.setAttribute("aria-live", "polite"); document.body.append(host); }
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<span class="t-ico"></span><span class="t-txt"></span>`;
  // an icon name ("party") draws the line icon; anything else is shown as given
  if (/^[a-z-]+$/.test(icon) && window.sbIcon) t.querySelector(".t-ico").append(window.sbIcon(icon));
  else t.querySelector(".t-ico").textContent = icon;
  t.querySelector(".t-txt").textContent = text;
  host.append(t);
  setTimeout(() => t.classList.add("out"), 2600);
  setTimeout(() => t.remove(), 3100);
}

/* ---------- daily streak ---------- */
const KEY = "sb-streak";
const day = (d = new Date()) => d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
export function getStreak() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || { last: null, count: 0 };
    const yesterday = day(new Date(Date.now() - 864e5));
    return s.last === day() || s.last === yesterday ? s : { last: s.last, count: 0 };
  } catch { return { last: null, count: 0 }; }
}
// Call when the user actually studies. Returns true the first time each day.
export function markStudied() {
  const s = getStreak();
  if (s.last === day()) return false;
  const next = { last: day(), count: s.count + 1 };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}
