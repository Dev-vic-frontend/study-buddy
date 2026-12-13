// The home page's feature reel: plays like a short video, flipping through every part of the app
// one after another, each with a small animated picture of that screen. Tap ‹ › or swipe to move,
// ⏸ to pause. It only plays while it's on screen, and stays still for people who turn off motion.
(function () {
  const box = document.getElementById("reel");
  if (!box) return;

  const d = (s) => `style="--d:${s}s"`;
  const bar = (w, s, extra = "") => `<span class="rl-fill ${extra}" style="--w:${w}%;--d:${s}s"><i></i></span>`;

  const SLIDES = [
    {
      ico: "📤", title: "Drop in your notes", href: "app.html", go: "Upload a PDF",
      text: "A PDF, slides, a textbook chapter or photos of your handwritten notes. In about a minute it's ready to study.",
      screen: `
        <div class="rl-file rv" ${d(.2)}><span>📄</span><div><b>BIO 101 · Photosynthesis.pdf</b>${bar(100, .5, "long")}</div></div>
        <ul class="rl-checks">
          <li class="rv" ${d(2)}>✅ Summary</li><li class="rv" ${d(2.4)}>✅ Flashcards</li>
          <li class="rv" ${d(2.8)}>✅ Quiz questions</li><li class="rv" ${d(3.2)}>✅ Practice exam</li>
        </ul>`,
    },
    {
      ico: "📝", title: "A clear summary", href: "app.html#sample", go: "See a sample",
      text: "The big picture first, then chapter by chapter with the key points and terms. Listen to it read aloud or save it as a PDF.",
      screen: `
        <h4 class="rv" ${d(.2)}>Photosynthesis in one page</h4>
        <p class="rl-line rv" ${d(.6)}>Plants turn light, water and carbon dioxide into glucose and oxygen.</p>
        <ul class="rl-points"><li class="rv" ${d(1.2)}>Happens in the chloroplasts</li><li class="rv" ${d(1.6)}>Two stages: light reactions and the Calvin cycle</li><li class="rv" ${d(2)}>Chlorophyll absorbs red and blue light</li></ul>
        <div class="rl-chips"><span class="rv" ${d(2.6)}>chlorophyll</span><span class="rv" ${d(2.8)}>stomata</span><span class="rv" ${d(3)}>ATP</span><span class="rv rl-chip-alt" ${d(3.4)}>🔊 Read aloud</span></div>`,
    },
    {
      ico: "🌍", title: "In your own language", href: "app.html#sample", go: "Try it",
      text: "Still confused? Get any part explained in Pidgin, Yorùbá, Igbo or Hausa, and ask the tutor in them too.",
      screen: `
        <div class="rl-chips rl-langs"><span class="rv" ${d(.2)}>English</span><span class="rv rl-pick" ${d(.4)}>Pidgin</span><span class="rv" ${d(.6)}>Yorùbá</span><span class="rv" ${d(.8)}>Igbo</span><span class="rv" ${d(1)}>Hausa</span></div>
        <div class="rl-bubble ai rv" ${d(1.6)}><b>🌍 For Pidgin</b>Na so plant dey take sunlight, water and air make im own food for inside leaf. The green thing wey dey do am na chlorophyll.</div>`,
    },
    {
      ico: "🃏", title: "Flashcards that remember", href: "app.html#sample", go: "Try the flashcards",
      text: "Spaced repetition brings each card back just before you'd forget it, so what you learn sticks.",
      screen: `
        <div class="rl-card3d rv" ${d(.2)}><div class="rl-flipc" ${d(1.8)}><div class="f">What gas do plants take in?</div><div class="b">Carbon dioxide (CO₂)</div></div></div>
        <div class="rl-row"><span class="rl-btn ghost rv" ${d(2.8)}>↺ Still learning</span><span class="rl-btn good rv rl-press" ${d(3)}>✓ Got it</span></div>
        <p class="rl-note rv" ${d(3.8)}>Next time you'll see this card: in 3 days</p>`,
    },
    {
      ico: "✅", title: "Quizzes that explain mistakes", href: "app.html#sample", go: "Take a quiz",
      text: "Get one wrong and the AI explains why in simple words, then gives you a similar question to try.",
      screen: `
        <p class="rl-q rv" ${d(.2)}>Where do the light reactions happen?</p>
        <div class="rl-opt rv rl-wrong" ${d(.6)}>A. In the stroma</div>
        <div class="rl-opt rv rl-right" ${d(.8)}>B. In the thylakoid membranes</div>
        <div class="rl-opt rv" ${d(1)}>C. In the cell wall</div>
        <div class="rl-explain rv" ${d(2.4)}><b>💡 Why?</b> The stroma is where the Calvin cycle happens. The light reactions need the chlorophyll in the thylakoids.</div>`,
    },
    {
      ico: "📄", title: "Past questions, solved", href: "app.html", go: "Upload a past paper",
      text: "Upload an old exam paper. Every question is solved step by step, and you get new questions like them to practise.",
      screen: `
        <p class="rl-q rv" ${d(.2)}>Q3. Explain the light reactions of photosynthesis. <em>(10 marks)</em></p>
        <ol class="rl-steps"><li class="rv" ${d(1)}>Light hits chlorophyll in the thylakoids</li><li class="rv" ${d(1.7)}>Water is split: oxygen is released</li><li class="rv" ${d(2.4)}>ATP and NADPH are made for the Calvin cycle</li></ol>
        <span class="rl-tag rv" ${d(3.2)}>➕ 5 new practice questions</span>`,
    },
    {
      ico: "🎯", title: "JAMB, WAEC, A Level and SAT practice", href: "app.html#prep", go: "Start practising",
      text: "For secondary school students: practise in a CBT-style screen with a timer, take full mock exams and a daily challenge, and see your estimated score.",
      screen: `
        <div class="rl-row between rv" ${d(.1)}><span class="rl-tag">JAMB MOCK · PHYSICS</span><b class="rl-pts">⏱️ 1:58:20</b></div>
        <p class="rl-q rv" ${d(.3)}>A body moving in a circle at constant speed has…</p>
        <div class="rl-opt rv" ${d(.5)}>A. no acceleration</div>
        <div class="rl-opt rv rl-right" ${d(.6)}>B. an acceleration towards the centre</div>
        <div class="rl-score rv" ${d(2.4)}><b class="rl-num" data-to="268" data-d="2.4">0</b><span>out of 400 · estimated UTME score</span></div>
        <div class="rl-chips"><span class="rv" ${d(3.2)}>🔥 12-day streak</span><span class="rv" ${d(3.4)}>🎯 Target: 250 ✓</span></div>`,
    },
    {
      ico: "🎓", title: "Scholarships, checked on official sites", href: "app.html#scholarships", go: "Find scholarships",
      text: "Secondary school, undergraduate and master's scholarships, each with its official link. Save the ones you want, tick off what to prepare, and get feedback on your essay.",
      screen: `
        <div class="rl-chips"><span class="rv rl-pick" ${d(.1)}>Undergraduate</span><span class="rv" ${d(.2)}>Master's</span><span class="rv" ${d(.3)}>Secondary school</span></div>
        <div class="rl-set rv" style="margin:0;--d:.6s">🎓 <b>An undergraduate scholarship</b><span>Open now · official website ↗ · ☆ Save</span></div>
        <ul class="rl-checks"><li class="rv" ${d(1.4)}>✅ Results</li><li class="rv" ${d(1.7)}>✅ Letters</li><li class="rv" ${d(2)}>✅ Essay</li><li class="rv" ${d(2.3)}>⬜ Submit</li></ul>
        <p class="rl-note rv" ${d(3)}>✍️ Essay tip: add a real example with numbers.</p>`,
    },
    {
      ico: "💬", title: "Your own AI tutor", href: "app.html#sample", go: "Ask the tutor",
      text: "Ask anything about your notes, by typing or with your voice, and get a clear answer.",
      screen: `
        <div class="rl-bubble me rv" ${d(.2)}>Why are leaves green?</div>
        <div class="rl-bubble ai rl-typing rv" ${d(.9)}><span class="rl-dots"><i></i><i></i><i></i></span></div>
        <div class="rl-bubble ai rv" ${d(2.2)}>Chlorophyll absorbs red and blue light, but reflects green light. That reflected green light is what your eyes see.</div>
        <div class="rl-mic rv" ${d(3.2)}>🎤 Hold to ask with your voice</div>`,
    },
    {
      ico: "📲", title: "Challenge friends on WhatsApp", href: "app.html#sample", go: "Take a quiz",
      text: "Share your quiz score as a link. Friends play the same quiz with no account, and everyone lands on one leaderboard.",
      screen: `
        <div class="rl-score rv" ${d(.2)}><b>80%</b><span>Your quiz score</span></div>
        <span class="rl-btn wa rv rl-press" ${d(.8)}>📲 Challenge friends on WhatsApp</span>
        <div class="rl-wa rv" ${d(1.6)}>🧠 I scored 80% on the Photosynthesis quiz. Can you beat me? 😏</div>
        <ol class="rl-board"><li class="rv" ${d(2.6)}>🥇 Ada <b>90%</b></li><li class="rv me" ${d(2.9)}>🥈 You <b>80%</b></li><li class="rv" ${d(3.2)}>🥉 Tobi <b>60%</b></li></ol>`,
    },
    {
      ico: "👥", title: "A chat room for every course", href: "app.html#rooms", go: "Open the chat",
      text: "Talk with everyone at your school taking the same course. Ask questions, share study sets, ask the AI in the room.",
      screen: `
        <div class="rl-room rv" ${d(.1)}><b>CSC 201</b><span>UNILAG · everyone taking CSC 201</span></div>
        <div class="rl-msg rv" ${d(.6)}><i style="--c:#f59e0b">A</i><p><b>Ada</b>Who understands recursion? 😩</p></div>
        <div class="rl-msg rv" ${d(1.4)}><i style="--c:#10b981">T</i><p><b>Tobi</b>I made a study set from the lecture slides 👇</p></div>
        <div class="rl-set rv" ${d(2.1)}>📚 <b>Recursion · Lecture 4</b><span>Summary, flashcards and quiz · ＋ Add</span></div>
        <div class="rl-msg rv" ${d(3)}><i style="--c:#8b5cf6">🤖</i><p><b>Study Buddy AI</b>Recursion is a function calling itself on a smaller problem…</p></div>`,
    },
    {
      ico: "⚔️", title: "Live quiz battles", href: "app.html#rooms", go: "Start a battle",
      text: "The whole class answers the same question at the same moment. Right and fast wins the most points.",
      screen: `
        <div class="rl-row between rv" ${d(.1)}><span class="rl-tag">QUESTION 2 OF 10</span><b class="rl-pts">⏱️ 20s</b></div>
        ${bar(0, .2, "timer")}
        <p class="rl-q rv" ${d(.3)}>What is the base case in recursion?</p>
        <div class="rl-opt rv" ${d(.5)}>A. The first call</div>
        <div class="rl-opt rv rl-right" ${d(.6)}>B. The case that stops the calls</div>
        <div class="rl-plus rv" ${d(2.2)}>✅ Right! +870 points</div>
        <ol class="rl-board"><li class="rv me" ${d(3)}>🥇 You <b>1,740</b></li><li class="rv" ${d(3.2)}>🥈 Ada <b>1,520</b></li></ol>`,
    },
    {
      ico: "🔮", title: "Topic predictor", href: "app.html#rooms", go: "Open your course room",
      text: "Add past papers to your course room and see which topics come up most often. A guide to what to revise first, not a leak.",
      screen: `
        <h4 class="rv" ${d(.1)}>Topics in 6 past CSC 201 papers</h4>
        <div class="rl-topic rv" ${d(.4)}><span>Recursion 🔥</span>${bar(100, .6)}<b>6 of 6</b></div>
        <div class="rl-topic rv" ${d(.6)}><span>Sorting</span>${bar(83, .8)}<b>5 of 6</b></div>
        <div class="rl-topic rv" ${d(.8)}><span>Linked lists</span>${bar(50, 1)}<b>3 of 6</b></div>
        <div class="rl-topic rv" ${d(1)}><span>Big-O</span>${bar(33, 1.2)}<b>2 of 6</b></div>`,
    },
    {
      ico: "🎓", title: "Lecturer corner", href: "app.html#rooms", go: "Open the chat",
      text: "Verified lecturers get a 🎓 badge, post notices that stay pinned, and put course materials on a shelf for the whole class.",
      screen: `
        <div class="rl-pin rv" ${d(.2)}>📢 <b>Dr. Bello:</b> The CSC 201 test is on Monday, 10am in LT2.</div>
        <div class="rl-shelf rv" ${d(1)}><b>📚 Course materials from your lecturer</b><span class="rv" ${d(1.4)}>Lecture 3: Recursion</span><span class="rv" ${d(1.7)}>Lecture 4: Sorting</span></div>
        <div class="rl-msg rv" ${d(2.4)}><i style="--c:#6366f1">B</i><p><b>Dr. Bello <span class="rl-lect">🎓 Lecturer</span></b>Bring your calculators. Good luck, everyone!</p></div>`,
    },
    {
      ico: "🧑‍🏫", title: "Lecture notes and exams, for lecturers", href: "app.html#lecturer", go: "Open the lecturer page",
      text: "Rough notes or photos of handwriting in, a polished lecture note out. Then an exam paper and its marking scheme.",
      screen: `
        <div class="rl-flow"><span class="rv" ${d(.2)}>📸 Rough notes</span><b class="rv" ${d(.8)}>→</b><span class="rv rl-pick" ${d(1.2)}>📘 Lecture note</span></div>
        <div class="rl-doc rv" ${d(1.8)}><b>BIO 101: Photosynthesis</b><i></i><i></i><i class="s"></i></div>
        <div class="rl-chips"><span class="rv" ${d(2.6)}>📝 Exam paper</span><span class="rv" ${d(2.9)}>🔑 Marking scheme</span><span class="rv" ${d(3.2)}>📄 PDF</span></div>`,
    },
    {
      ico: "🧮", title: "CGPA and predicted grades", href: "app.html#cgpa", go: "Check your CGPA",
      text: "Work out your CGPA on the 5-point scale, and see the grade your practice scores are heading for in each course.",
      screen: `
        <div class="rl-cg rv" ${d(.2)}><span>CSC 201</span><b class="rl-grade a">A</b><em>3 units</em></div>
        <div class="rl-cg rv" ${d(.5)}><span>MTH 201</span><b class="rl-grade b">B</b><em>3 units</em></div>
        <div class="rl-cg rv" ${d(.8)}><span>BIO 101</span><b class="rl-grade c">C → B</b><em>predicted</em></div>
        <div class="rl-score rv" ${d(1.4)}><b class="rl-num" data-to="4.21" data-dec="2" data-d="1.4">0.00</b><span>Your CGPA (first class is 4.50)</span></div>`,
    },
    {
      ico: "📅", title: "A study plan and reminders", href: "app.html", go: "Make a plan",
      text: "Enter your exam dates and get a day-by-day plan. A reminder tells you when it's time to revise.",
      screen: `
        <div class="rl-week">${["Mon", "Tue", "Wed", "Thu", "Fri"].map((x, k) => `<div class="rv" ${d(.2 + k * .25)}><b>${x}</b><span>${["CSC 201", "MTH 201", "Rest", "BIO 101", "Exam 🎯"][k]}</span></div>`).join("")}</div>
        <div class="rl-notify rv" ${d(2.2)}><span>⏰</span><p><b>Study Buddy</b>Time to revise CSC 201: 20 flashcards are due.</p></div>`,
    },
    {
      ico: "⏱️", title: "Timed practice exams", href: "app.html#sample", go: "Try a practice exam",
      text: "Sit a timed exam made from your notes, then see your score, the topics you missed and what to study next.",
      screen: `
        <div class="rl-row between rv" ${d(.1)}><span class="rl-tag">PRACTICE EXAM</span><b class="rl-pts">⏱️ 29:59</b></div>
        ${bar(0, .2, "timer")}
        <div class="rl-score rv" ${d(1.6)}><b class="rl-num" data-to="78" data-suf="%" data-d="1.6">0%</b><span>Your score</span></div>
        <p class="rl-note rv" ${d(2.8)}>Work on next: 🔁 the Calvin cycle</p>`,
    },
    {
      ico: "📊", title: "See your progress", href: "app.html#progress", go: "See your progress",
      text: "Your study streak, exam scores over time, the topics you miss most, and all your courses on one page.",
      screen: `
        <div class="rl-row rv" ${d(.1)}><span class="rl-stat">🔥 <b>7</b> day streak</span><span class="rl-stat">🃏 <b>124</b> cards learned</span></div>
        <div class="rl-chart">${[42, 55, 51, 64, 72, 78, 85].map((h, k) => `<i class="rv" style="--h:${h}%;--d:${.4 + k * .18}s"></i>`).join("")}</div>
        <p class="rl-note rv" ${d(2)}>Exam scores over time</p>`,
    },
    {
      ico: "📱", title: "Install it. Study with no data.", href: "#install", go: "How to install",
      text: "Add it to your phone like an app. Your study sets open even with no internet, in light or dark mode.",
      screen: `
        <div class="rl-phone rv" ${d(.2)}><div class="rl-ic">📚</div><b>Study Buddy</b></div>
        <div class="rl-chips"><span class="rv" ${d(1.2)}>📶 Works offline</span><span class="rv" ${d(1.5)}>🌙 Dark mode</span><span class="rv" ${d(1.8)}>🔒 Private to you</span></div>`,
    },
  ];

  const N = SLIDES.length;
  const MS = 5600;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  box.innerHTML = `
    <div class="rl-segs" aria-hidden="true">${SLIDES.map(() => "<span><i></i></span>").join("")}</div>
    <div class="rl-stage">
      <div class="rl-track" aria-live="polite">
        ${SLIDES.map((s, k) => `
          <article class="rl-slide" aria-roledescription="slide" aria-label="${k + 1} of ${N}: ${s.title}" ${k ? "hidden" : ""}>
            <div class="rl-screen" aria-hidden="true"><div class="rl-top"><i></i><i></i><i></i><span>${s.ico} ${s.title}</span></div><div class="rl-body">${s.screen}</div></div>
            <div class="rl-copy">
              <span class="rl-count">${k + 1} / ${N}</span>
              <h3><span aria-hidden="true">${s.ico}</span> ${s.title}</h3>
              <p>${s.text}</p>
              <a class="btn btn-sm" href="${s.href}">${s.go} →</a>
            </div>
          </article>`).join("")}
      </div>
    </div>
    <div class="rl-ctrl">
      <button type="button" class="rl-prev" aria-label="Previous feature">‹</button>
      <button type="button" class="rl-play" aria-label="Pause">⏸</button>
      <button type="button" class="rl-next" aria-label="Next feature">›</button>
      <div class="rl-jump" role="group" aria-label="Jump to a feature">${SLIDES.map((s, k) => `<button type="button" title="${s.title}" aria-label="${s.title}">${s.ico}</button>`).join("")}</div>
    </div>`;

  const slides = [...box.querySelectorAll(".rl-slide")];
  const segs = [...box.querySelectorAll(".rl-segs span")];
  const jumps = [...box.querySelectorAll(".rl-jump button")];
  const playBtn = box.querySelector(".rl-play");
  let i = 0, playing = !still, visible = false, start = 0, spent = 0, raf = 0, numTimers = [];

  // count a number up (a CGPA, a score), so the picture moves like a video
  const countUp = (slide) => {
    numTimers.forEach(clearTimeout);
    numTimers = [];
    slide.querySelectorAll(".rl-num").forEach((el) => {
      const to = +el.dataset.to, dec = +(el.dataset.dec || 0), suf = el.dataset.suf || "";
      const fmt = (v) => v.toFixed(dec) + suf;
      if (still) { el.textContent = fmt(to); return; }
      el.textContent = fmt(0);
      const t0 = +(el.dataset.d || 0) * 1000, steps = 24;
      for (let s = 1; s <= steps; s++) numTimers.push(setTimeout(() => { el.textContent = fmt(to * (1 - (1 - s / steps) ** 3)); }, t0 + s * 40));
    });
  };

  const show = (n, user) => {
    i = (n + N) % N;
    slides.forEach((s, k) => {
      const on = k === i;
      s.hidden = !on;
      s.classList.remove("on");
      if (on) { void s.offsetWidth; s.classList.add("on"); countUp(s); }
    });
    segs.forEach((s, k) => s.className = k < i ? "done" : "");
    jumps.forEach((b, k) => b.setAttribute("aria-pressed", k === i));
    const j = jumps[i], row = j.parentElement;
    if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: j.offsetLeft - (row.clientWidth - j.offsetWidth) / 2, behavior: "smooth" });
    spent = 0;
    start = performance.now();
    if (user && !playing) segs[i].firstChild.style.width = "0%";
  };

  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    if (!playing || !visible || document.hidden) { start = t - spent; return; }
    spent = t - start;
    segs[i].firstChild.style.width = Math.min(100, (spent / MS) * 100) + "%";
    if (spent >= MS) { segs[i].firstChild.style.width = ""; show(i + 1); }
  };

  const setPlay = (p) => {
    playing = p;
    playBtn.textContent = p ? "⏸" : "▶";
    playBtn.setAttribute("aria-label", p ? "Pause" : "Play");
    box.classList.toggle("paused", !p);
  };
  const step = (n) => { segs.forEach((s) => s.firstChild.style.width = ""); show(n, true); };

  box.querySelector(".rl-prev").addEventListener("click", () => step(i - 1));
  box.querySelector(".rl-next").addEventListener("click", () => step(i + 1));
  playBtn.addEventListener("click", () => { setPlay(!playing); start = performance.now() - spent; });
  jumps.forEach((b, k) => b.addEventListener("click", () => step(k)));
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") step(i + 1);
    else if (e.key === "ArrowLeft") step(i - 1);
  });

  // swipe left and right on phones
  let sx = 0, sy = 0, st = 0;
  const stage = box.querySelector(".rl-stage");
  stage.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
  stage.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - st < 800) step(i + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // only play while it can be seen
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: .35 }).observe(box);

  setPlay(playing);
  show(0);
  raf = requestAnimationFrame(loop);
})();
