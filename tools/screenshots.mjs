// Takes the home page's app screenshots (and the link preview image) from the running app.
// Usage: start the dev server (node dev-server.js), then: node tools/screenshots.mjs
// Needs Chrome or Edge. Writes images/shots/*.webp (light and dark) and images/og.png.
import { spawn } from "node:child_process";
import { mkdirSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = new URL("../images/shots/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const exe = process.env.BROWSER || BROWSERS.find(existsSync);
if (!exe) throw new Error("No Chrome or Edge found. Set BROWSER to its path.");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9333;
const profile = join(tmpdir(), `sb-shots-${Date.now()}`);
const proc = spawn(exe, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--headless=new", "--hide-scrollbars", "--no-first-run", "--mute-audio", "about:blank"], { stdio: "ignore" });

let ws, nextId = 0;
const waiting = new Map();
async function connect() {
  for (let k = 0; k < 50; k++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        ws.onmessage = (m) => {
          const d = JSON.parse(m.data);
          if (d.id && waiting.has(d.id)) { const { res, rej } = waiting.get(d.id); waiting.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
        };
        return;
      }
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error("The browser didn't start.");
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++nextId; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function run(expr) {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n in: ${expr.slice(0, 200)}`);
  return r.result.value;
}

let theme = "light";
const STYLE = `#demo-banner, .toast, #reader-bar { display: none !important; }
  #buddy .bd-bubble, .bd-bubble { display: none !important; }
  *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; caret-color: transparent !important; }`;
async function open(path) {
  await send("Page.navigate", { url: BASE + path });
  await sleep(400);
  for (let k = 0; k < 60 && (await run("return document.readyState")) !== "complete"; k++) await sleep(100);
  await run(`document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    const s = document.createElement("style"); s.textContent = ${JSON.stringify(STYLE)}; document.head.append(s);
    await document.fonts.ready;`);
  await sleep(700);
}
async function viewport(width, height, scale = 2, mobile = false) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
}
/** Saves a screenshot of an element (top `maxH` CSS pixels of it), or the whole viewport. */
/** from: start the picture at this element inside `selector` (to skip a header). */
async function shot(name, selector = null, { maxH = 900, pad = 0, keep = false, from = null } = {}) {
  let clip;
  if (selector) {
    const r = await run(`const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null;
      window.scrollTo(0, 0); const b = e.getBoundingClientRect();
      const f = ${JSON.stringify(from)} && e.querySelector(${JSON.stringify(from)});
      const top = f ? f.getBoundingClientRect().top - 28 : b.top;
      return { x: b.left + scrollX, y: top + scrollY, width: b.width, height: b.bottom - top };`);
    if (!r) throw new Error(`Not found: ${selector}`);
    clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.width + pad * 2, height: Math.min(r.height + pad * 2, maxH), scale: 1 };
  } else if (!keep) {
    await run("window.scrollTo(0, 0)");
  }
  await sleep(250);
  const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 82, captureBeyondViewport: !!clip, ...(clip ? { clip } : {}) });
  const file = new URL(`${name}-${theme}.webp`, OUT);
  writeFileSync(file, Buffer.from(data, "base64"));
  console.log("saved", file.pathname.split("/").slice(-2).join("/"));
}

/* ---------- sample data (the photosynthesis sample set, plus some study history) ---------- */
const DAY = 86400000;
const CHAT = [
  { role: "user", content: "Why do leaves look green?" },
  { role: "assistant", content: "Chlorophyll absorbs **red and blue** light very well, but it reflects **green** light. The green light bounces back to your eyes, so the leaf looks green.\n\nThink of chlorophyll as a sponge that soaks up every colour except green." },
  { role: "user", content: "Quiz me on that" },
  { role: "assistant", content: "Sure! Which colours of light does chlorophyll absorb best?\n\n1. Green and yellow\n2. Red and blue\n3. Only white light\n\nReply with 1, 2 or 3." },
];
const PAPER = {
  name: "BIO 101 past questions (2024)", at: Date.now() - DAY,
  questions: [
    { number: "1", topic: "Overall equation", question: "State the overall equation of photosynthesis and name the organelle where it takes place.",
      steps: ["Write the reactants: carbon dioxide and water, using light energy.", "Write the products: glucose and oxygen.", "Balance the equation: \\(6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2\\)", "Name the site: the chloroplast."],
      answer: "\\(6CO_2 + 6H_2O \\xrightarrow{\\text{light}} C_6H_{12}O_6 + 6O_2\\), in the chloroplast.", tip: "Always name the site as well: it is often worth its own mark." },
    { number: "2a", topic: "Light reactions", question: "Describe what happens during the light-dependent reactions.",
      steps: ["They take place on the thylakoid membranes.", "Light energy splits water (photolysis), releasing oxygen.", "The energy is used to make ATP and NADPH."],
      answer: "On the thylakoids, light splits water to release oxygen, and makes ATP and NADPH for the Calvin cycle.", tip: "Mention all three products: oxygen, ATP and NADPH." },
    { number: "2b", topic: "Calvin cycle", question: "Where does the Calvin cycle take place, and what does it produce?",
      steps: ["It takes place in the stroma.", "It uses ATP and NADPH to fix carbon dioxide.", "It produces glucose (sugar)."],
      answer: "In the stroma; it produces glucose.", tip: "" },
  ],
  practice: [
    { number: "P1", topic: "Overall equation", question: "How many molecules of oxygen are released for each molecule of glucose made?", steps: ["From the balanced equation, 1 glucose comes with 6 \\(O_2\\)."], answer: "6", tip: "" },
  ],
};
function exams() {
  const q = (topic) => ({ type: "tf", question: `About ${topic}`, answer_bool: true, topic, explanation: "" });
  const mk = (daysAgo, score, list) => ({ at: Date.now() - daysAgo * DAY, score, n: list.length, secs: 900, ai: true, got: 0, qs: list.map(([t]) => q(t)), answers: list.map(([, ok]) => ok), marks: [] });
  return [
    mk(12, 45, [["Calvin cycle", false], ["Light reactions", false], ["Chlorophyll", true], ["Calvin cycle", false]]),
    mk(8, 60, [["Calvin cycle", false], ["Light reactions", true], ["Chlorophyll", true], ["Limiting factors", false]]),
    mk(4, 72, [["Calvin cycle", false], ["Light reactions", true], ["Limiting factors", true], ["Chlorophyll", true]]),
    mk(1, 88, [["Calvin cycle", true], ["Light reactions", true], ["Limiting factors", true], ["Chlorophyll", false]]),
  ];
}
const NOTE = {
  title: "Photosynthesis: Light and Dark Reactions",
  overview: "Photosynthesis is the process by which green plants convert light energy into chemical energy stored in **glucose**. It is the foundation of almost every food chain and the source of the oxygen we breathe.",
  objectives: ["Write and balance the overall equation of photosynthesis", "Describe the light-dependent reactions and their products", "Explain how the Calvin cycle fixes carbon dioxide", "Calculate the glucose produced from a given amount of carbon dioxide"],
  prerequisites: ["The structure of a plant cell", "Basic ideas of energy and ATP"],
  sections: [
    { heading: "1. The overall equation", body: "Photosynthesis takes place in the **chloroplasts** of green plant cells. The overall reaction is:\n\n$$6CO_2 + 6H_2O \\xrightarrow{\\text{light}} C_6H_{12}O_6 + 6O_2$$\n\nCarbon dioxide enters the leaf through the stomata, and water is absorbed from the soil by the roots.",
      examples: [{ title: "Example 1.1", problem: "How many moles of glucose are produced from 18 moles of \\(CO_2\\)?", steps: ["From the equation, 6 mol of \\(CO_2\\) gives 1 mol of glucose.", "So 18 mol gives \\(18 \\div 6 = 3\\) mol."], answer: "3 mol of glucose" }],
      figures: ["Figure: a labelled chloroplast showing the thylakoids, grana and stroma"] },
    { heading: "2. The light-dependent reactions", body: "These reactions take place on the **thylakoid membranes**. Light energy absorbed by chlorophyll splits water molecules (photolysis), releasing oxygen as a by-product, and produces ATP and NADPH.", examples: [], figures: [] },
  ],
  summary: ["Photosynthesis converts light energy into chemical energy", "It happens in two stages inside the chloroplast"],
  key_terms: [{ term: "Stroma", definition: "The fluid inside the chloroplast where the Calvin cycle takes place." }],
  exercises: [{ question: "Write the balanced equation for photosynthesis.", answer: "\\(6CO_2+6H_2O \\to C_6H_{12}O_6+6O_2\\)" }],
  review_notes: ["Section 1: your notes had \"5O2\"; it was changed to \"6O2\" to balance the equation."],
};
const EXAM = {
  mcq: [
    { question: "Where does the Calvin cycle take place?", options: ["Thylakoid membrane", "Stroma", "Nucleus", "Cell wall"], answer_index: 1, explanation: "Carbon dioxide is fixed in the stroma.", topic: "Calvin cycle", marks: 1 },
    { question: "How many molecules of \\(CO_2\\) are needed to make one molecule of glucose?", options: ["1", "3", "6", "12"], answer_index: 2, explanation: "From the balanced equation.", topic: "Overall equation", marks: 1 },
    { question: "Which gas is released when water is split during photolysis?", options: ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], answer_index: 0, explanation: "Photolysis releases oxygen.", topic: "Light reactions", marks: 1 },
  ],
  short: [
    { question: "Write the balanced equation for photosynthesis.", answer: "\\(6CO_2+6H_2O \\to C_6H_{12}O_6+6O_2\\)", marks: 2, topic: "Overall equation" },
    { question: "Calculate the moles of glucose produced from 30 mol of \\(CO_2\\).", answer: "\\(30 \\div 6 = 5\\) mol", marks: 3, topic: "Overall equation" },
  ],
  theory: [
    { question: "(a) Describe the light-dependent reactions of photosynthesis. (b) Explain how their products are used in the Calvin cycle.", marks: 12, topic: "Light reactions",
      answer: "(a) On the thylakoids, light splits water, releasing oxygen, and makes ATP and NADPH. (b) ATP and NADPH are used to reduce fixed carbon to sugar in the stroma.",
      scheme: [{ point: "Location: thylakoid membranes", marks: 1 }, { point: "Photolysis of water releasing oxygen", marks: 2 }, { point: "ATP made", marks: 2 }, { point: "NADPH made", marks: 2 }, { point: "ATP and NADPH used to reduce fixed carbon in the stroma", marks: 3 }, { point: "Glucose / sugar formed", marks: 2 }] },
    { question: "Discuss the importance of photosynthesis to life on Earth.", marks: 10, topic: "Overall equation", answer: "Food chains, oxygen, carbon dioxide removal.",
      scheme: [{ point: "Source of food energy for food chains", marks: 4 }, { point: "Source of atmospheric oxygen", marks: 3 }, { point: "Removes carbon dioxide from the air", marks: 3 }] },
  ],
};
const LECTURES = [{ id: "shot", at: Date.now(), files: ["notes.pdf"], note: NOTE,
  course: { code: "BIO 101", title: "Introductory Biology", level: "100 Level", lecturer: "Dr. A. Bello", institution: "Department of Biological Sciences", date: "December 2026" },
  exam: EXAM, examSetup: { counts: { mcq: 3, short: 2, theory: 2 }, difficulty: "mixed", kind: "First Semester Examination", session: "2026/2027 Session", duration: "2 hours", answer: "1" } }];

/** The sample study set, with a chat, a past paper, practice exams and flashcard progress. */
async function loadStudent() {
  await open("/app.html");
  await run(`localStorage.clear(); localStorage.setItem("sb-theme", ${JSON.stringify(theme)});`);
  await open("/app.html");
  await run(`document.getElementById("sample").click();`);
  for (let k = 0; k < 100; k++) {
    if (await run(`return !!JSON.parse(localStorage.getItem("sb-current") || "null")?.set`)) break;
    await sleep(200);
  }
  await run(`const st = JSON.parse(localStorage.getItem("sb-current"));
    const now = Date.now(), day = ${DAY};
    st.chat = ${JSON.stringify(CHAT)};
    st.papers = [${JSON.stringify(PAPER)}];
    st.exams = ${JSON.stringify(exams())};
    st.srs = {}; [0,1,2,3,4,5,6].forEach((k) => st.srs[k] = { ivl: 4, due: now + 3 * day });
    st.mastered = [0,1,2,3,4,5,6];
    st.best = 88;
    delete st.sample; // show it like any study set (the progress page skips the sample)
    localStorage.setItem("sb-current", JSON.stringify(st));
    localStorage.setItem("sb-streak", JSON.stringify({ last: new Date().toLocaleDateString("en-CA"), count: 5 }));`);
  await open("/app.html");
}
const tab = (id) => run(`document.getElementById("tab-${id}").click(); await new Promise(r => setTimeout(r, 400));`);

/** Answers the first quiz question wrongly and opens "Explain my mistake" (with a sample AI answer). */
const QUIZ_EXPLAIN = `const real = window.fetch;
    window.fetch = (u, i) => String(u).includes("/api/explain") ? Promise.resolve(Response.json({
      explanation: "Nitrogen, starch and heat aren't what a plant takes in to make its food. Photosynthesis needs two raw materials, carbon dioxide from the air and water from the soil, plus light for energy and chlorophyll to capture that light.\\n\\nTip: remember it as the equation, carbon dioxide + water + light → glucose + oxygen.",
      similar: { question: "Which of these is a raw material that a plant takes in for photosynthesis?", options: ["Oxygen", "Glucose", "Carbon dioxide", "Starch"], answer_index: 2, explanation: "Carbon dioxide is taken in from the air; glucose and oxygen are the products." } })) : real(u, i);
    if (!document.querySelector("#quiz .xm-btn")) {
      const st = JSON.parse(localStorage.getItem("sb-current")); const q = st.set.quiz[0];
      const wrong = q.options.findIndex((o, k) => k !== q.answer_index && /nitrogen/i.test(o));
      document.querySelectorAll("#quiz .opt")[wrong >= 0 ? wrong : (q.answer_index + 1) % q.options.length].click();
      await new Promise(r => setTimeout(r, 300));
    }
    document.querySelector("#quiz .xm-btn")?.click();
    await new Promise(r => setTimeout(r, 900));`;

/** Goes to a section of the app (the buttons down the side, also there on phones but hidden). */
const section = (name) => run(`document.querySelector('#side-nav [data-go="${name}"]').click(); await new Promise(r => setTimeout(r, 900));`);

/** Opens one activity from the Practice page ("Flashcards", "Quiz", "Mock exam"). */
const practise = async (title) => {
  await section("practice");
  await run(`[...document.querySelectorAll("#view-hub button, #view-hub a")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(title)})).click(); await new Promise(r => setTimeout(r, 900));`);
};

/** Part of the app, cut to the same shape each time so the pictures line up. The page background fills any gap. */
async function area(name, selector, ratio, { width = 0, pad = 16 } = {}) {
  const r = await run(`document.querySelectorAll(".bottom-nav, .buddy").forEach((e) => { e.style.display = "none"; });
    window.scrollTo(0, 0); const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: b.left, y: b.top + scrollY, w: b.width };`);
  await sleep(250);
  const w = width || r.w + pad * 2;
  const clip = { x: Math.max(0, r.x + r.w / 2 - w / 2), y: Math.max(0, r.y - pad), width: w, height: Math.round(w * ratio), scale: 1 };
  const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 80, captureBeyondViewport: true, clip });
  writeFileSync(new URL(`${name}-${theme}.webp`, OUT), Buffer.from(data, "base64"));
  console.log("saved", `${name}-${theme}.webp`);
}

const START_EXAM = `[...document.querySelectorAll("#p-exam button")].find((b) => /start/i.test(b.textContent) && !b.disabled)?.click();
  for (let k = 0; k < 40 && !document.querySelector("#p-exam .opt, #p-exam textarea"); k++) await new Promise(r => setTimeout(r, 200));
  // the questions come in a random order: show the first multiple choice one
  for (let k = 0; k < 9 && !document.querySelector("#p-exam .opt"); k++) { [...document.querySelectorAll("#p-exam button")].find((b) => /^Next/.test(b.textContent.trim()))?.click(); await new Promise(r => setTimeout(r, 200)); }
  await new Promise(r => setTimeout(r, 500));`;

/** The five things one PDF becomes, in the order the home page shows them. */
async function steps(size, ratio, width) {
  const o = { width };
  await section("learn");
  await run(`if (document.getElementById("view-study").hidden) [...document.querySelectorAll("#view-hub button, #view-hub a")].find((b) => /summary/i.test(b.textContent)).click(); await new Promise(r => setTimeout(r, 900));`);
  await area(`${size}-summary`, "#p-summary .card", ratio);
  await practise("Flashcards");
  await area(`${size}-cards`, "#p-cards .flip", ratio, { ...o, pad: 24 });
  await practise("Quiz");
  await run(QUIZ_EXPLAIN);
  await area(`${size}-quiz`, "#quiz", ratio, { ...o, pad: 8 });
  await practise("Mock exam");
  await run(START_EXAM);
  await area(`${size}-exam`, "#p-exam .card", ratio, o);
  await section("tutor");
  await run(`const c = document.querySelector("#p-chat .chat"); c.style.height = "${size === "big" ? 700 : 760}px"; c.style.maxHeight = "none";
    await new Promise(r => setTimeout(r, 300)); const m = document.getElementById("msgs"); m.scrollTop = 0;`);
  await area(`${size}-tutor`, "#msgs", ratio);
}

async function studentShots() {
  // The app's own Home screen, for the top of the page: a laptop, and a phone.
  await viewport(1280, 800, 1.5);
  await loadStudent();
  await shot("app-home");
  await viewport(1180, 1250, 1.5);
  await loadStudent();
  await steps("big", .68, 860);
  await viewport(390, 844, 2, true);
  await loadStudent();
  await shot("app-home-phone");
  await viewport(390, 1200, 2, true);
  await loadStudent();
  await steps("phone", 1.3, 390);
}

async function lecturerShots() {
  await viewport(820, 1000, 2);
  await open("/app.html");
  await run(`localStorage.setItem("sb-lectures", ${JSON.stringify(JSON.stringify(LECTURES))});`);
  await open("/app.html");
  await open("/app.html#lecturer");
  await send("Page.reload");
  await sleep(2500);
  await run(`const s = document.createElement("style"); s.textContent = ".toast, .buddy, .bottom-nav { display: none !important; }"; document.head.append(s);`);
  await run(`[...document.querySelectorAll("#view-lecture button")].find(b => b.textContent.includes("Open")).click(); await new Promise(r => setTimeout(r, 1200));`);
  await shot("f-note", ".ln-doc", { maxH: 900 });
  await run(`[...document.querySelectorAll("#view-lecture button")].find(b => b.textContent.includes("Exam questions")).click(); await new Promise(r => setTimeout(r, 1200));`);
  await shot("f-paper", ".qx-paper", { maxH: 900 });
  await run(`const t = document.querySelector(".qx-scheme h2:last-of-type"); window.__y = t.getBoundingClientRect().top + scrollY;`);
  await shot("f-scheme", ".qx-scheme", { maxH: 900, from: "h2" });
}

/** The 1200 x 630 image shown when the link is shared (WhatsApp, X, LinkedIn…). */
async function ogImage() {
  await viewport(1200, 630, 1);
  await open("/tools/og.html");
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(new URL("../images/og.png", import.meta.url), Buffer.from(data, "base64"));
  console.log("saved images/og.png");
}

try {
  await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  const only = process.argv[2];
  for (theme of ["light", "dark"]) {
    if (!only || only === "student") await studentShots();
    if (!only || only === "lecturer") await lecturerShots();
  }
  theme = "dark";
  if (!only || only === "og") await ogImage();
} finally {
  ws?.close();
  proc.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still locked */ }
}
