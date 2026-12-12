/* The moving bar at the top of the page: a greeting, today's date and the time,
   always from the visitor's own clock. It fills <div class="datebar" data-datebar>.
   The text is updated in place, so the bar keeps moving smoothly while the clock ticks. */
(function () {
  "use strict";
  const COPIES = 8; // per half; two identical halves make the loop seamless
  let parts = null;

  function now() {
    const d = new Date();
    const h = d.getHours();
    return {
      greet: h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening",
      date: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      time: d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    };
  }

  function build(bar) {
    parts = { greet: [], date: [], time: [] };
    const item = () => {
      const s = document.createElement("span");
      s.className = "datebar-item";
      const g = document.createElement("b");
      const dt = document.createElement("span");
      const tm = document.createElement("span");
      tm.className = "datebar-time";
      s.append(g, " · ", dt, " · ", tm);
      parts.greet.push(g); parts.date.push(dt); parts.time.push(tm);
      return s;
    };
    const half = () => {
      const g = document.createElement("div");
      g.className = "datebar-half";
      for (let i = 0; i < COPIES; i++) g.append(item());
      return g;
    };
    const track = document.createElement("div");
    track.className = "datebar-track";
    track.setAttribute("aria-hidden", "true");
    track.append(half(), half());
    const sr = document.createElement("span");
    sr.className = "sr-only";
    parts.sr = sr;
    bar.replaceChildren(sr, track);
  }

  let last = {};
  function tick() {
    const bar = document.querySelector("[data-datebar]");
    if (!bar) return;
    if (!parts) build(bar);
    const n = now();
    for (const k of ["greet", "date", "time"]) {
      if (n[k] !== last[k]) parts[k].forEach((el) => { el.textContent = n[k]; });
    }
    if (n.date !== last.date || n.greet !== last.greet) parts.sr.textContent = `${n.greet}. Today is ${n.date}.`;
    last = n;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick); else tick();
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
})();
