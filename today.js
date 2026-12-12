/* The moving bar at the top of the page: a greeting and today's date, always the
   visitor's own date. It fills <div class="datebar" data-datebar> and keeps itself
   right past midnight. */
(function () {
  "use strict";
  function text() {
    const now = new Date();
    const h = now.getHours();
    const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return { greet, date };
  }
  let last = "";
  function fill() {
    const bar = document.querySelector("[data-datebar]");
    if (!bar) return;
    const { greet, date } = text();
    const key = greet + date;
    if (key === last) return;
    last = key;
    const item = () => {
      const s = document.createElement("span");
      s.className = "datebar-item";
      const b = document.createElement("b");
      b.textContent = greet;
      s.append(b, ` · Today is ${date} · Keep going, one topic at a time`);
      return s;
    };
    // Two identical halves, so the loop is seamless.
    const half = () => { const g = document.createElement("div"); g.className = "datebar-half"; for (let i = 0; i < 4; i++) g.append(item()); return g; };
    const track = document.createElement("div");
    track.className = "datebar-track";
    track.setAttribute("aria-hidden", "true");
    track.append(half(), half());
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = `${greet}. Today is ${date}.`;
    bar.replaceChildren(sr, track);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fill); else fill();
  setInterval(fill, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) fill(); });
})();
