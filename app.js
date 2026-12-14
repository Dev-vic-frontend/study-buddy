import { renderMarkdown } from "./markdown.js";
import { watchMath, renderMath } from "./math.js";
import { confetti, toast, getStreak, markStudied } from "./fun.js";
import * as auth from "./auth.js";
import * as library from "./library.js";
import { VideoLesson } from "./video.js";
import * as voice from "./voice.js";
import * as scan from "./scan.js";
import * as srs from "./srs.js";
import { ExamMode, scoreOf } from "./exam.js";
import * as pdf from "./pdf.js";
import * as plans from "./plan.js";
import { PastPapers } from "./past.js";
import * as reminder from "./reminder.js";
import { explainBox } from "./explain.js";
import { ProgressPage } from "./progress.js";
import * as xpUi from "./xp-ui.js";
import { PASS, improveXp } from "./xp.js";
import { LecturePage } from "./lecture.js";
import { SummaryViews, LANGS, getLang, setLang } from "./sumviews.js";
import { isLang, languagePicker } from "./langpicker.js";
import { PrepPage } from "./prep.js";
import { ScholarPage } from "./scholar.js";
import { CgpaPage } from "./cgpa.js";
import { RoomsPage, normCode } from "./rooms.js";
import { shareChallenge, ChallengePage } from "./challenge.js";
import { BattleHub } from "./duel.js";
import { StudyRoom } from "./studyroom.js";
import { LearnMap } from "./learnmap.js";
import { Hub, STUDY_TABS, quizRecap, sectionOfTab } from "./hub.js";
import * as sync from "./sync.js";
import { buddy, mentor } from "./buddy.js";
import * as tutor from "./tutor.js";
import * as mood from "./mood.js";
import { TalkTutor } from "./talk.js";
import { useFish } from "./amara-voice.js";

const MAX_CHARS = 400_000; // matches the server limit (~100k tokens)
const MAX_BYTES = 50 * 1024 * 1024;
const STORE = "sb-current";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k);
  return n;
};

let state = null; // { title, text, pages, truncatedAt, set, chat: [{role, content}] }

/* ---------------- views ---------------- */
function show(view) {
  if (view !== "study") { video?.pause(); voice.stopSpeaking(); }
  if (view !== "rooms") roomsPage?.hide();
  if (view !== "sroom") studyRoom?.leave();
  for (const v of ["upload", "work", "study", "progress", "lecture", "cgpa", "rooms", "play", "prep", "scholar", "sroom", "hub"]) $(`view-${v}`).hidden = v !== view;
  window.scrollTo({ top: 0 });
  if (view === "upload") renderLibrary();
  markNav(view);
}

/* ---------------- the nine sections (hub.js): side menu on computers, bottom bar + More on phones ---------------- */
// Which section each screen belongs to, so the right menu item lights up.
const NAV_OF = { upload: "courses", work: "courses", lecture: "courses", progress: "progress", cgpa: "cgpa", rooms: "together", play: "together", sroom: "together", prep: "practice", scholar: "scholar" };
var lastHub = "home"; // eslint-disable-line no-var -- the section a "Back" button returns to
var studyShownFor = null; // eslint-disable-line no-var -- the study set the study screen was drawn for
function navOf(view) {
  if (view === "hub") return hub?.at || "home";
  if (view === "study") return $("view-study").dataset.sec || "learn";
  return NAV_OF[view] || "home";
}
function markNav(view) {
  const at = navOf(view);
  const phoneAt = ["home", "learn", "practice", "tutor"].includes(at) ? at : "more";
  for (const b of document.querySelectorAll("#side-nav [data-go], #bottom-nav [data-go], #more-sheet [data-go]")) {
    const here = b.closest("#bottom-nav") ? b.dataset.go === phoneAt : b.dataset.go === at;
    if (here) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
}
/** Opens a section. tab: a study tab to open inside the current course (e.g. "tab-cards"). */
function go(sec, tab) {
  $("more-sheet").open && $("more-sheet").close();
  const course = Boolean(state?.set);
  if (sec === "courses") { lastHub = "courses"; return show("upload"); }
  if (sec === "progress") return openProgress();
  if (sec === "cgpa") { lastHub = "planner"; cgpaPage.d.tab = "cgpa"; cgpaPage.save(); return openCgpa(); }
  if (sec === "scholar") { lastHub = "planner"; return openScholar(); }
  if (sec === "reminder") {
    lastHub = "planner";
    if (!course) {
      $("rm-body").replaceChildren(reminderCard(null, { general: true }));
      return $("rm-dlg").showModal();
    }
    openSection("planner", "tab-plan");
    setTimeout(() => document.querySelector("#view-study .rm-card")?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    for (const b of document.querySelectorAll("#side-nav [data-go], #more-sheet [data-go]")) if (b.dataset.go === "reminder") b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    return;
  }
  if ((sec === "learn" || sec === "tutor") && course) return openSection(sec, tab);
  if ((sec === "practice" || sec === "planner") && tab) return course ? openSection(sec, tab) : go("courses");
  lastHub = sec;
  show("hub"); // first, so the page knows its width
  hub.show(sec);
  markNav("hub");
}
/** Back from a screen opened from a section: to that section. */
function back() { go(lastHub || "home"); }
/** Shows the current course on a section's tabs (the last tab used there, or its first). */
const lastTab = {};
function openSection(sec, tab) {
  if (studyShownFor !== state || $("view-study").hidden) { if (studyShownFor !== state) openStudy(); else show("study"); }
  selectTab(tab || lastTab[sec] || STUDY_TABS[sec][0]);
}
/** Inside a course: only the tabs (and buttons) of the section you're in. */
function setStudySection(sec) {
  const v = $("view-study");
  v.dataset.sec = sec;
  for (const t of tabs) t.hidden = !STUDY_TABS[sec].includes(t.id);
  tabWrap.classList.toggle("one-tab", STUDY_TABS[sec].length < 2);
  if (!v.hidden) markNav("study");
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#side-nav [data-go], #bottom-nav [data-go], #more-sheet [data-go]");
  if (!b) return;
  if (b.dataset.go === "more") return $("more-sheet").showModal();
  go(b.dataset.go);
});
$("more-close").addEventListener("click", () => $("more-sheet").close());
$("more-sheet").addEventListener("click", (e) => { if (e.target === $("more-sheet")) $("more-sheet").close(); });
// the keyboard needs the room: hide the bar while typing
document.addEventListener("focusin", (e) => { if (e.target.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable]")) document.body.classList.add("typing"); });
document.addEventListener("focusout", () => document.body.classList.remove("typing"));

let syncTimer = null;
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage full: keep working in memory */ }
  // Saved sets also keep their progress (cards mastered, best score, chat) in the account.
  if (state?.id && library.available()) {
    clearTimeout(syncTimer);
    const snapshot = state;
    syncTimer = setTimeout(() => library.saveProgress(snapshot).catch((e) => console.warn("progress not saved", e)), 1500);
  }
}

/** Saves the current study set to the student's account (not the sample). */
let savingNow = null;
async function saveToLibrary() {
  const s = state;
  if (!s?.set || s.id || s.sample || s.set.demo || savingNow === s || !library.available()) return;
  savingNow = s; // only one save per set, even if sign-in and upload finish together
  try {
    s.id = await library.add(s);
    if (state === s) save();
    toast("Saved to My courses", "💾");
  } catch (e) {
    toast(e.message, "⚠️");
  } finally {
    if (savingNow === s) savingNow = null;
  }
}

/* ---------------- My study sets ---------------- */
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
function filterLibrary() {
  const q = $("lib-q").value.trim().toLowerCase();
  let shown = 0;
  for (const li of $("lib-list").children) {
    const hit = !q || li.dataset.find?.includes(q);
    li.hidden = !hit;
    if (hit) shown++;
  }
  $("lib-none").hidden = !q || shown > 0;
}
$("lib-q").addEventListener("input", filterLibrary);
function whenText(iso) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d) / 86400000);
  if (days < 1 && new Date().toDateString() === d.toDateString()) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return dateFmt.format(d);
}

let libraryLoad = 0;
async function renderLibrary() {
  const box = $("library");
  const listEl = $("lib-list");
  if (!library.available()) { box.hidden = true; return; }
  const mine = ++libraryLoad;
  let rows;
  try {
    rows = await library.list();
  } catch (e) {
    if (mine !== libraryLoad) return;
    box.hidden = false;
    listEl.replaceChildren(el("p", { className: "lib-note", textContent: e.message }));
    return;
  }
  if (mine !== libraryLoad) return;
  const onDevice = library.fromDevice ? library.keptIds() : null; // offline: only these open
  $("lib-offline").hidden = !onDevice;
  box.hidden = rows.length === 0;
  $("lib-count").textContent = rows.length ? `(${rows.length})` : "";
  // Cards to review today, across every saved set.
  const dueOf = (r) => {
    if (!r.total) return 0;
    const sched = r.srs || srs.fromMastered(r.mastered || []);
    const c = srs.dueCount(r.total, sched);
    return c.due + c.fresh;
  };
  const withDue = rows.map((r) => ({ r, n: dueOf(r) }));
  const totalDue = withDue.reduce((a, x) => a + x.n, 0);
  const top = withDue.filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  const dueBox = $("due-today");
  dueBox.hidden = !totalDue;
  if (totalDue) {
    const sets = withDue.filter((x) => x.n).length;
    $("due-count").textContent = `${totalDue} card${totalDue === 1 ? "" : "s"} to review today`;
    $("due-sub").textContent = sets > 1 ? `Across ${sets} study sets. Start with "${top.r.title}" (${top.n}).` : `In "${top.r.title}".`;
    $("due-go").onclick = () => openSaved(top.r.id, $("due-go"), "tab-cards");
  }
  // Many courses: a search box (the list is already sorted by the one studied most recently).
  const find = $("lib-find");
  find.hidden = rows.length < 5;
  if (find.hidden) find.querySelector("input").value = "";
  listEl.replaceChildren(...withDue.map(({ r, n }) => {
    const openBtn = el("button", { type: "button", className: "lib-open" },
      el("span", { className: "lib-ico", textContent: "📄", ariaHidden: "true" }),
      el("span", { className: "lib-txt" },
        el("b", { textContent: r.title }),
        el("small", { textContent: [r.files?.length > 1 ? `📚 ${r.files.length} files` : null, `${r.pages} page${r.pages === 1 ? "" : "s"}`, examText(r.exam_date) || `last studied ${whenText(r.updated_at)}`, r.quick ? "⚡ quick version" : null].filter(Boolean).join(" · ") })),
      n ? el("span", { className: "lib-due", textContent: `🃏 ${n} due`, title: `${n} flashcard${n === 1 ? "" : "s"} to review today` }) : "",
      onDevice && !onDevice.has(r.id) ? el("span", { className: "lib-away", textContent: "Needs internet", title: "Not opened on this device yet, so it isn't saved here for offline use" }) : "");
    if (onDevice && !onDevice.has(r.id)) openBtn.classList.add("lib-off");
    openBtn.addEventListener("click", () => openSaved(r.id, openBtn));
    const del = el("button", { type: "button", className: "lib-del", textContent: "Delete", title: `Delete "${r.title}"`, disabled: Boolean(onDevice) });
    del.addEventListener("click", async () => {
      if (!confirm(`Delete "${r.title}" from My courses? This can't be undone.`)) return;
      del.disabled = true;
      try {
        await library.remove(r.id);
        if (state?.id === r.id) { state = null; localStorage.removeItem(STORE); }
        toast("Deleted.", "🗑️");
        renderLibrary();
      } catch (e) {
        del.disabled = false;
        toast(e.message, "⚠️");
      }
    });
    const li = el("li", { className: "lib-item" }, openBtn, del);
    li.dataset.find = [r.title, ...(r.files || []).map((f) => f?.name || f)].join(" ").toLowerCase();
    return li;
  }));
  filterLibrary();
}

async function openSaved(id, btn, tab, question = "") {
  btn.disabled = true;
  try {
    state = await library.open(id);
    save();
    openStudy();
    if (tab) selectTab(tab);
    if (question) { ask.value = question; ask.dispatchEvent(new Event("input")); ask.focus(); }
  } catch (e) {
    toast(e.message, "⚠️");
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- status, sign-in and daily allowance ---------------- */
const EXPIRED = "Your sign-in has expired. Please sign in again to keep using the AI. Your saved study sets are safe.";
let lastCheck = 0;
/** Makes sure a saved sign-in still works; if it has ended, asks to sign in again. */
async function checkSignIn() {
  if (!auth.user()) return;
  lastCheck = Date.now();
  if (!(await auth.verify()) && !dlg.open) openAuth("signin", EXPIRED);
}
// Coming back to the tab after a while: check again.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - lastCheck > 10 * 60 * 1000) checkSignIn().then(renderAccount);
});

let limits = null; // daily allowance, from the server
/** The free allowance, read from the server (it decides the limits), so every place shows the same numbers. */
const freeLine = () => (limits ? `Free account: ${limits.study} AI study sets and ${limits.chat} tutor questions every day.` : "Free account: AI study sets and tutor questions every day.");
let version = null; // the live version when this page was opened

/* A page left open keeps running its old code. Before each upload (and when the student comes back
   to the tab), check whether a newer version is live, and reload to get it while nothing is lost. */
async function newerVersionLive() {
  if (!version || version === "dev") return false;
  try {
    const s = await (await fetch("/api/status", { cache: "no-store" })).json();
    return Boolean(s.version && s.version !== version);
  } catch {
    return false;
  }
}
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible" && !$("view-upload").hidden && (await newerVersionLive())) location.reload();
});
// Offline, use the settings from the last visit, so saved study sets and the sign-in still work.
const ready = fetch("/api/status").then((r) => r.json()).then((s) => {
  try { localStorage.setItem("sb-status", JSON.stringify({ ...s, version: null })); } catch { /* full */ }
  return s;
}).catch(() => {
  try { return JSON.parse(localStorage.getItem("sb-status")); } catch { return null; }
}).then(async (s) => {
  if (!s) return;
  useFish(s.voice === "fish" && (s.voices || true), auth.authFetch); // Nora's real voice when Fish Audio is set up
  $("demo-banner").hidden = !s.demo;
  limits = s.limits || null;
  if (!dlg.open) $("auth-sub").textContent = freeLine(); // the panel shows the real numbers
  version = s.version || null;
  auth.configure(s.auth);
  const link = s.auth ? auth.takeLinkSession() : null;
  if (link === "recovery") openAuth("newpw");
  else if (link === "signin") buddy.signedIn(buddyInfo());
  else if (link?.error) openAuth("signin", link.error);
  else if (s.auth) await checkSignIn();
  renderAccount();
  if (!$("view-upload").hidden) renderLibrary();
  saveToLibrary(); // a set made before this update, or before signing in
  library.sendUnsent(); // progress made offline last time
  sync.syncNow(); // Exam prep, scholarships, CGPA and streak from the account
}).catch(() => {});

// Back online: send progress made offline, and show the full list again.
addEventListener("online", async () => {
  await library.sendUnsent();
  if (!$("view-upload").hidden) renderLibrary();
});
addEventListener("offline", () => { if (!$("view-upload").hidden) renderLibrary(); });

const needsSignIn = () => auth.enabled() && !auth.user();


async function renderAccount() {
  const btn = $("account-btn");
  btn.hidden = !auth.enabled();
  const u = auth.user();
  btn.textContent = u ? "Sign out" : "Sign in";
  btn.classList.toggle("acct-quiet", Boolean(u));
  btn.title = u ? `Signed in as ${u.email}` : "";
  const chip = $("quota");
  chip.hidden = true;
  if (!u) return;
  const q = await auth.usage();
  if (!q) return;
  const studyLimit = limits?.study ?? q.study_limit;
  const chatLimit = limits?.chat ?? q.chat_limit;
  const left = Math.max(0, studyLimit - q.studies);
  chip.textContent = left ? `${left} / ${studyLimit} sets left` : `0 / ${studyLimit} sets left · new ones at midnight`;
  chip.title = `Study sets left today: ${left} of ${studyLimit}. They reset at midnight. Tutor questions left today: ${Math.max(0, chatLimit - q.chats)} of ${chatLimit}`;
  chip.hidden = false;
}
auth.onChange(() => {
  renderAccount();
  battles?.resume(); // they signed in to join or start a battle
  studyRoom?.resume();
  if (!$("view-upload").hidden) renderLibrary();
  if (auth.user()) { saveToLibrary(); sync.syncNow(); }
  else dispatchEvent(new CustomEvent("sb-synced", { detail: ["sb-prep", "sb-scholar", "sb-cgpa"] })); // redraw the "saved where" line
});

$("account-btn").addEventListener("click", async () => {
  if (!auth.user()) return openAuth("signin");
  if (!confirm(`Sign out of ${auth.user().email}?`)) return;
  await library.forgetDevice(); // don't leave your notes on a shared computer
  await auth.signOut();
  // Your study sets stay in your account; don't leave one open on a shared computer.
  if (state?.id) { state = null; localStorage.removeItem(STORE); go("home"); }
  toast("You're signed out.", "👋");
});

/* sign-in dialog: modes are signin, signup, forgot and newpw (after a reset link) */
const dlg = $("auth-dlg");
let mode = "signin";
const MODES = {
  signin: { title: "Welcome back", submit: "Sign in", seg: true, pw: true, forgot: true },
  signup: { title: "Create your free account", submit: "Create account", seg: true, pw: true, forgot: false },
  forgot: { title: "Reset your password", submit: "Send reset link", seg: false, pw: false, forgot: false },
  newpw: { title: "Choose a new password", submit: "Save new password", seg: false, pw: true, forgot: false },
};
function setMode(m) {
  mode = m;
  const c = MODES[m];
  $("auth-title").textContent = c.title;
  $("auth-submit").textContent = c.submit;
  $("auth-seg").hidden = !c.seg;
  $("email-field").hidden = m === "newpw";
  $("pw-field").hidden = !c.pw;
  $("auth-forgot").hidden = !c.forgot;
  $("google-btn").hidden = !c.seg;
  $("auth-or").hidden = !c.seg;
  $("auth-sub").hidden = m === "newpw";
  $("auth-pw").autocomplete = m === "signin" ? "current-password" : "new-password";
  for (const b of $("auth-seg").children) b.classList.toggle("on", b.dataset.mode === m);
  $("auth-error").hidden = true;
  $("auth-ok").hidden = true;
}
function openAuth(m = "signup", why = "") {
  setMode(m);
  $("auth-sub").textContent = why || freeLine();
  if (!dlg.open) dlg.showModal();
  if (MODES[m].seg) renderGoogleButton();
  (m === "newpw" ? $("auth-pw") : $("auth-email")).focus();
}
$("auth-close").addEventListener("click", () => dlg.close());
$("rm-close").addEventListener("click", () => $("rm-dlg").close());
$("rm-dlg").addEventListener("click", (e) => { if (e.target === $("rm-dlg")) $("rm-dlg").close(); });
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
$("auth-seg").addEventListener("click", (e) => { if (e.target.dataset.mode) setMode(e.target.dataset.mode); });
$("auth-forgot").addEventListener("click", () => setMode("forgot"));

/* Google's own sign-in button (Google Identity Services). It gives us an ID token that
   Supabase checks against the Google client ID, so no client secret is needed. */
let gisReady = null;
function loadGoogle() {
  gisReady ??= new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client";
    sc.async = true;
    sc.onload = resolve;
    sc.onerror = () => { gisReady = null; reject(new Error("Couldn't load Google sign-in.")); };
    document.head.append(sc);
  });
  return gisReady;
}
async function renderGoogleButton() {
  const box = $("google-btn");
  const clientId = auth.googleClientId();
  if (!clientId) { box.hidden = true; $("auth-or").hidden = true; return; }
  try {
    await loadGoogle();
    const nonce = await auth.makeNonce();
    google.accounts.id.initialize({
      client_id: clientId,
      nonce: nonce.hashed,
      use_fedcm_for_button: true,
      callback: async ({ credential }) => {
        $("auth-error").hidden = true;
        try {
          await auth.signInWithGoogleToken(credential, nonce.raw);
          dlg.close();
          buddy.signedIn(buddyInfo());
        } catch (ex) {
          $("auth-error").textContent = ex.message;
          $("auth-error").hidden = false;
          renderGoogleButton(); // a nonce can only be used once
        }
      },
    });
    box.replaceChildren();
    google.accounts.id.renderButton(box, {
      type: "standard", theme: document.documentElement.dataset.theme === "dark" ? "filled_black" : "outline",
      size: "large", text: "continue_with", shape: "pill", logo_alignment: "center",
      width: Math.min(360, box.clientWidth || 360),
    });
  } catch (ex) {
    box.textContent = ex.message;
  }
}
$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("auth-email").value.trim();
  const pw = $("auth-pw").value;
  const err = (m) => { $("auth-error").textContent = m; $("auth-error").hidden = false; };
  $("auth-error").hidden = true;
  if (mode !== "newpw" && !/^\S+@\S+\.\S+$/.test(email)) return err("Please enter your email address.");
  if (MODES[mode].pw && pw.length < 8) return err("Please use a password of at least 8 characters.");
  const submit = $("auth-submit");
  submit.disabled = true;
  try {
    if (mode === "signin") {
      await auth.signIn(email, pw);
      dlg.close();
      buddy.signedIn(buddyInfo());
    } else if (mode === "signup") {
      if (await auth.signUp(email, pw)) {
        dlg.close();
        toast("Your account is ready. Upload a PDF to start!", "🎉");
      } else {
        setMode("signin");
        $("auth-ok").textContent = "Almost done! We sent you an email. Click the link in it, then sign in here.";
        $("auth-ok").hidden = false;
      }
    } else if (mode === "forgot") {
      await auth.sendReset(email);
      $("auth-ok").textContent = "If there's an account with that email, a reset link is on its way. Check your inbox.";
      $("auth-ok").hidden = false;
    } else {
      await auth.setNewPassword(pw);
      dlg.close();
      toast("Your new password is saved.", "🔑");
    }
    $("auth-pw").value = "";
  } catch (ex) {
    err(ex.message);
  } finally {
    submit.disabled = false;
  }
});

/** Opens the sign-in dialog if the server said the user must sign in. Returns true if it did. */
function handleAuthError(body) {
  if (body?.code !== "auth") return false;
  if (auth.user()) { // the saved session is no longer valid
    auth.signOut();
    openAuth("signin", EXPIRED);
  } else openAuth("signup", "Create a free account (or sign in) to use the AI. It only takes a few seconds.");
  return true;
}

/* ---------------- upload ---------------- */
const drop = $("drop");
// Ask people to sign in before they pick a file, not after.
for (const picker of [drop, $("photo-btn")]) {
  picker.addEventListener("click", (e) => {
    if (needsSignIn()) { e.preventDefault(); openAuth("signup", "Create a free account to turn your own PDFs and photos into study sets. The sample works without one."); }
  });
}
$("file").addEventListener("change", (e) => e.target.files.length && handleFiles([...e.target.files]));
$("photos").addEventListener("change", (e) => e.target.files.length && handleFiles([...e.target.files]));
for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); });
drop.addEventListener("drop", (e) => {
  const files = [...e.dataTransfer.files];
  if (!files.length) return;
  if (needsSignIn()) return openAuth("signup", "Create a free account to turn your own PDFs and photos into study sets. The sample works without one.");
  handleFiles(files);
});
// The sample uses a study set made by the AI in advance, so it's instant, free and needs no account.
$("sample").addEventListener("click", async () => {
  const [pdf, set] = await Promise.all([
    fetch("samples/photosynthesis.pdf").then((r) => r.blob()),
    fetch("samples/photosynthesis-set.json").then((r) => r.json()).catch(() => null),
  ]);
  handleFiles([new File([pdf], "Photosynthesis – study guide.pdf", { type: "application/pdf" })], set);
});
// The landing page's "Try the sample" button links to app.html#sample.
if (location.hash === "#sample") {
  history.replaceState(null, "", location.pathname);
  queueMicrotask(() => $("sample").click());
}
function uploadError(msg) {
  show("upload");
  $("file").value = "";
  $("photos").value = "";
  $("up-error").textContent = msg;
  $("up-error").hidden = false;
}

function setStep(id, status) {
  const li = $(id);
  li.className = status;
  li.querySelector(".dot").textContent = status === "done" ? "✓" : "";
}

// A page with only a few words of real text (a header, a page number, "Scanned with …") is a picture to read.
const pageHasRoom = (text) => text.replace(/scanned with \S+|camscanner|page \d+( of \d+)?|\d+/gi, "").trim().length < 120;
const pageCount = (text) => text.replace(/\[Page \d+\]/g, "").trim().length;
const scanLimitNote = (n) => (n > scan.MAX_SCAN_PAGES ? ` Only the first ${scan.MAX_SCAN_PAGES} pages can be read from pictures, so the rest were left out.` : "");

/** Reads a PDF's text. Pages that are pictures (scans, photos) are read by the AI. */
async function extractText(buffer, title, onScanProgress) {
  const pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages = [];
  const pictures = []; // pages that are mostly a picture: scans and photos, maybe with a scanner app's footer
  const IMAGE_OPS = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageXObjectRepeat, pdfjs.OPS.paintImageMaskXObject].filter((x) => x != null));
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const text = scan.pageText((await page.getTextContent()).items);
    pages.push(text);
    if (text.length < 300) {
      const ops = await page.getOperatorList().catch(() => null);
      const img = !ops || ops.fnArray.some((f) => IMAGE_OPS.has(f));
      if (img || text.length < 60) pictures.push({ i: i - 1, img });
    }
  }
  // Read every picture page, unless it's a nearly blank page in a normal PDF (a cover or divider).
  const total = pages.join("").length;
  const mostlyPictures = total < 200 || pictures.length > pages.length * 0.3;
  const scanned = pictures.filter((p) => mostlyPictures || (p.img && pageHasRoom(pages[p.i]))).map((p) => p.i);
  let note = "";
  if (scanned.length) {
    const todo = scanned.slice(0, scan.MAX_SCAN_PAGES);
    note = scanLimitNote(scanned.length);
    onScanProgress(0, todo.length);
    const texts = await scan.readPages(todo.length, async (k) => scan.pdfPageToPage(await doc.getPage(todo[k] + 1)), {
      title, fetcher: auth.authFetch, onProgress: (d) => onScanProgress(d, todo.length), onDevice: readingOnDevice,
    });
    // A page's own typed text is kept only when it's real text, not just a scanner app's footer.
    todo.forEach((p, k) => { pages[p] = pageHasRoom(pages[p]) ? texts[k] : `${pages[p]}\n${texts[k]}`.trim(); });
  }
  return { ...joinPages(pages), pages: doc.numPages, scanned: scanned.length, note };
}

function joinPages(pages) {
  let text = "";
  let truncatedAt = null;
  for (let i = 0; i < pages.length; i++) {
    if (text.length + pages[i].length > MAX_CHARS) { truncatedAt = i; break; }
    text += `\n\n[Page ${i + 1}]\n${pages[i]}`;
  }
  return { text: text.trim(), truncatedAt };
}

/** Photos of notes: the AI reads each one. */
async function readPhotos(files, title, onProgress) {
  const todo = files.slice(0, scan.MAX_SCAN_PAGES);
  const texts = await scan.readPages(todo.length, (k) => scan.photoToPage(todo[k]), { title, fetcher: auth.authFetch, onProgress, onDevice: readingOnDevice });
  return { ...joinPages(texts), pages: todo.length, scanned: todo.length, note: scanLimitNote(files.length) };
}

// No AI can read the pictures right now, so this device reads them itself (slower, printed text works best).
function readingOnDevice() {
  $("work-hint").textContent = "The AI is busy, so your device is reading the pages itself. This is slower (a few seconds per page), and handwriting may not come out well.";
}

function readError(err) {
  console.error(err);
  if (err?.message === "ocr-load") return "The AI is busy and the built-in reader couldn't load. Check your internet connection and try again.";
  if (err?.body && handleAuthError(err.body)) return "Please sign in first, then upload again.";
  if (err?.body) return err.message;
  if (err?.message === "Failed to fetch") return "Couldn't reach the server. Check your internet connection.";
  if (err?.message === "heic") return "This phone photo format (HEIC) can't be opened here. Change your camera to JPG, or take a screenshot of the photo and upload that.";
  if (err?.message === "image") return "One of the pictures couldn't be opened. Try a JPG or PNG photo.";
  if (err?.name === "PasswordException") return "This PDF is password-protected. Remove the password and try again.";
  return "Couldn't read this file. It may be damaged.";
}

async function handleFiles(files, preset = null) {
  $("up-error").hidden = true;
  if (!preset && (await newerVersionLive())) {
    toast("Study Buddy was just updated. Reloading to get the newest version: please choose your file again.", "✨");
    setTimeout(() => location.reload(), 1800);
    return;
  }
  const photos = files.filter(scan.isImage);
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
  if (!photos.length && !pdfs.length) return uploadError("Please choose a PDF or photos of your notes.");
  if (photos.length && pdfs.length) return uploadError("Please choose either one PDF or some photos, not both at once.");
  if (pdfs.length > MAX_COURSE_FILES) return uploadError(`Please choose up to ${MAX_COURSE_FILES} PDFs at a time. You can add more later with "Add PDF".`);
  if (files.some((f) => f.size > MAX_BYTES)) return uploadError("That file is bigger than 50 MB. Try splitting it into smaller parts.");
  if (photos.length) photos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  pdfs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (pdfs.length > 1) return readCourse(pdfs);

  const file = pdfs[0];
  const title = file
    ? fileTitle(file)
    : photos.length === 1 ? photos[0].name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Photo notes"
    : `Photo notes · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  $("work-file").textContent = file ? file.name : `${photos.length} photo${photos.length === 1 ? "" : "s"}`;
  $("s-read-label").textContent = file ? "Reading your PDF" : "Reading your photos";
  $("work-hint").textContent = file ? "Longer documents can take up to a minute." : "The AI is reading your photos. This takes a few seconds per photo.";
  ["s-read", "s-ai", "s-done"].forEach((id) => setStep(id, ""));
  setStep("s-read", "active");
  show("work");

  const progress = (done, total) => {
    $("s-read-label").textContent = `Reading ${file ? "scanned page" : "photo"} ${Math.min(done + 1, total)} of ${total}…`;
    if (done >= total) $("s-read-label").textContent = file ? "Reading your PDF" : "Reading your photos";
  };
  let doc;
  try {
    await ready;
    if (file) {
      doc = await extractText(await file.arrayBuffer(), title, (d, t) => {
        if (d === 0) $("work-hint").textContent = "This PDF is scanned, so the AI is reading the pages. This takes a few seconds per page.";
        progress(d, t);
      });
    } else {
      progress(0, Math.min(photos.length, scan.MAX_SCAN_PAGES));
      doc = await readPhotos(photos, title, progress);
    }
  } catch (err) {
    return uploadError(readError(err));
  }
  if (pageCount(doc.text) < 200) {
    return uploadError(doc.scanned
      ? "The AI couldn't find enough words to study in these pictures. Use clear, bright photos with the page filling the picture."
      : "This PDF has almost no text to study.");
  }
  setStep("s-read", "done");
  setStep("s-ai", "active");
  $("work-hint").textContent = (doc.truncatedAt
    ? `This document is long, so only the first ${doc.truncatedAt} of ${doc.pages} pages will be used.`
    : "Longer documents can take up to a minute.") + doc.note;

  let set = preset ? { demo: false, ...preset } : null;
  if (!set) {
    await ready;
    try {
      const res = await auth.authFetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, text: doc.text }),
      });
      set = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
      if (!res.ok || set.error) {
        if (handleAuthError(set)) return uploadError("Please sign in first, then upload again.");
        throw new Error(set.error || "That didn't work this time. Please try again in a moment.");
      }
    } catch (err) {
      return uploadError(err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message);
    }
    renderAccount();
  } else {
    await new Promise((r) => setTimeout(r, 600)); // let the progress steps show briefly
  }
  setStep("s-ai", "done");
  setStep("s-done", "done");

  state = { title, text: doc.text, pages: doc.pages, truncatedAt: doc.truncatedAt, set, chat: [], ...(preset ? { sample: true } : {}), ...(doc.files ? { files: doc.files } : {}) };
  save();
  openStudy();
  saveToLibrary();
}

/* ---------------- courses: several PDFs in one study set ----------------
   Each file's text starts with a "Part 2: <file name>" line, so the AI (and the quick summary)
   can follow the course file by file. */
const MAX_COURSE_FILES = 10;
const isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const fileTitle = (f) => f.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || "Untitled";

/** A name for a course: the files' shared start ("MAT 222 lecture 1", "MAT 222 lecture 2" → "MAT 222"). */
function courseTitle(names) {
  let common = names[0];
  for (const n of names) while (common && !n.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1);
  common = common.replace(/[\s\d.:,(-]*(lecture|lec|chapter|ch|week|unit|part|note|notes|topic|module|section)?[\s\d.:,(-]*$/i, "").trim();
  return common.length >= 3 ? `${common} (course)` : `${names[0]} + ${names.length - 1} more`;
}

/** Reads each PDF in turn and returns [{ name, text, pages, scanned }]. */
async function readPdfs(pdfs) {
  const docs = [];
  for (const [k, f] of pdfs.entries()) {
    const name = fileTitle(f);
    const label = `File ${k + 1} of ${pdfs.length}`;
    $("s-read-label").textContent = `Reading ${label}: ${f.name}`;
    const d = await extractText(await f.arrayBuffer(), name, (done, total) => {
      if (done === 0) $("work-hint").textContent = `"${f.name}" is scanned, so the pages are being read. This takes a few seconds per page.`;
      $("s-read-label").textContent = done >= total ? `Reading ${label}: ${f.name}` : `${label}: reading scanned page ${Math.min(done + 1, total)} of ${total}…`;
    });
    docs.push({ name, ...d });
  }
  return docs;
}

/** Joins files into course text, numbering parts from `first`; long files are shortened to fit `budget`. */
function courseText(docs, first, budget) {
  const share = Math.floor(budget / docs.length) - 100;
  let cut = false;
  const text = docs.map((d, k) => {
    let t = d.text;
    if (t.length > share) {
      const at = t.lastIndexOf("\n\n[Page", share);
      t = t.slice(0, at > 0 ? at : share);
      cut = true;
    }
    return `Part ${first + k}: ${d.name}\n\n${t}`;
  }).join("\n\n");
  return { text, cut };
}

function startWork(fileLabel, readLabel, hint) {
  $("work-file").textContent = fileLabel;
  $("s-read-label").textContent = readLabel;
  $("work-hint").textContent = hint;
  ["s-read", "s-ai", "s-done"].forEach((id) => setStep(id, ""));
  setStep("s-read", "active");
  show("work");
}

/** Asks the server for a study set; throws with a message the student can read. */
async function requestSet(title, text) {
  let res;
  try {
    res = await auth.authFetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, text }) });
  } catch {
    throw new Error("Couldn't reach the server. Check your internet connection.");
  }
  const set = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
  if (!res.ok || set.error) {
    if (handleAuthError(set)) throw new Error("Please sign in first, then try again.");
    throw new Error(set.error || "That didn't work this time. Please try again in a moment.");
  }
  renderAccount();
  return set;
}

/** Several PDFs chosen at once: one study set for the whole course. */
async function readCourse(pdfs) {
  const names = pdfs.map(fileTitle);
  const title = courseTitle(names);
  startWork(`${pdfs.length} PDFs · one course`, "Reading your PDFs", "Each file is read in turn. Longer files can take up to a minute.");
  let docs;
  try {
    await ready;
    docs = await readPdfs(pdfs);
  } catch (err) {
    return uploadError(readError(err));
  }
  const empty = docs.filter((d) => pageCount(d.text) < 50);
  if (empty.length === docs.length) return uploadError("These PDFs have almost no text to study.");
  const { text, cut } = courseText(docs, 1, MAX_CHARS);
  setStep("s-read", "done");
  setStep("s-ai", "active");
  $("s-read-label").textContent = "Reading your PDFs";
  $("work-hint").textContent = `Making one study set for all ${docs.length} files. This can take up to a minute.` +
    (cut ? " Some files are long, so only the first part of each is used." : "") +
    (empty.length ? ` (${empty.map((d) => `"${d.name}"`).join(", ")} had almost no text.)` : "");
  let set;
  try {
    set = await requestSet(title, text);
  } catch (err) {
    return uploadError(err.message);
  }
  setStep("s-ai", "done");
  setStep("s-done", "done");
  state = { title, text, pages: docs.reduce((a, d) => a + d.pages, 0), truncatedAt: null, set, chat: [], files: names };
  save();
  openStudy();
  saveToLibrary();
}

/** "Add PDF": adds more files to the open study set and makes a new set for the whole course. */
async function addToCourse(files) {
  const pdfs = files.filter(isPdf).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!pdfs.length) return toast("Please choose PDF files to add.", "⚠️");
  if (pdfs.length > MAX_COURSE_FILES) return toast(`Please add up to ${MAX_COURSE_FILES} PDFs at a time.`, "⚠️");
  if (pdfs.some((f) => f.size > MAX_BYTES)) return toast("One of the files is bigger than 50 MB. Try splitting it into smaller parts.", "⚠️");
  const before = state;
  const had = before.files || [before.title];
  const names = pdfs.map(fileTitle);
  if (!confirm(`Add ${names.length === 1 ? `"${names[0]}"` : `${names.length} PDFs`} to "${before.title}"?\n\n` +
    `The app makes a new summary, flashcards and quiz for the whole course (${had.length + names.length} files). This uses 1 of today's study sets.\n` +
    "Your flashcard progress starts again. Your exams and study plan stay.")) return;
  const base = before.files ? before.text : `Part 1: ${before.title}\n\n${before.text}`;
  const budget = MAX_CHARS - base.length - 200;
  if (budget < 5000) return toast("This course already has as much text as the app can study at once. Start a new study set for the next files.", "⚠️");

  startWork(`Adding ${names.length === 1 ? pdfs[0].name : `${names.length} PDFs`}`, "Reading your PDF", "Longer files can take up to a minute.");
  const back = (msg) => { show("study"); toast(msg, "⚠️"); };
  let docs;
  try {
    await ready;
    docs = await readPdfs(pdfs);
  } catch (err) {
    return back(readError(err));
  }
  if (docs.every((d) => pageCount(d.text) < 50)) return back("This PDF has almost no text to study.");
  const { text: more, cut } = courseText(docs, had.length + 1, budget);
  const text = `${base}\n\n${more}`;
  setStep("s-read", "done");
  setStep("s-ai", "active");
  $("work-hint").textContent = `Making a new study set for all ${had.length + names.length} files. This can take up to a minute.` + (cut ? " The new files are long, so only their first part is used." : "");
  let set;
  try {
    set = await requestSet(before.title, text);
  } catch (err) {
    return back(err.message);
  }
  if (state !== before) return; // the student opened something else meanwhile
  setStep("s-ai", "done");
  setStep("s-done", "done");
  state = {
    ...before, text, set, pages: (before.pages || 0) + docs.reduce((a, d) => a + d.pages, 0), truncatedAt: null,
    files: [...had, ...names], mastered: [], srs: {}, best: null,
  };
  if (state.plan) state.plan = plans.remakePlan(state.plan, planInput());
  save();
  openStudy();
  if (state.id) library.replaceDoc(state).catch((e) => toast(e.message, "⚠️"));
  else saveToLibrary();
  toast(`Added! "${state.title}" now has ${state.files.length} files.`, "📚");
}
$("add-doc").addEventListener("click", () => { $("add-file").value = ""; $("add-file").click(); });
$("add-file").addEventListener("change", (e) => { if (e.target.files.length) addToCourse([...e.target.files]); });

/* ---------------- study view ---------------- */
function openStudy() {
  const { title, pages, truncatedAt, set } = state;
  state.mastered ??= [];
  state.best ??= null;
  $("doc-title").textContent = title;
  $("doc-meta").replaceChildren(...[
    state.files?.length > 1 ? `📚 ${state.files.length} files` : null,
    `📄 ${pages} page${pages === 1 ? "" : "s"}`,
    truncatedAt ? `✂️ first ${truncatedAt} used` : null,
    `🃏 ${set.flashcards.length} flashcards`,
    `✅ ${set.quiz.length} questions`,
    set.demo ? "🧪 demo mode" : null,
    set.backup ? "⚡ quick version" : null,
  ].filter(Boolean).map((t) => el("span", { className: "chip-sm", textContent: t })));
  if (state.files?.length > 1) $("doc-meta").firstChild.title = state.files.map((f, i) => `${i + 1}. ${f}`).join("\n");
  $("doc-meta").append(planChip);
  $("backup-banner").hidden = !set.backup;
  $("backup-title").textContent = set.limited
    ? "✅ Your summary is ready. You've used today's AI study sets, so the app made it itself."
    : "✅ Your summary is ready. The AI was busy, so the app made it itself.";
  $("backup-text").textContent = set.limited
    ? "It's built from your PDF's own sentences. Tomorrow you can get the full AI version."
    : "It's built from your PDF's own sentences. For a full AI study set, try again in a minute.";
  $("retry-ai").hidden = Boolean(set.limited);
  $("retry-ai").textContent = "Try the AI again";
  $("retry-msg").hidden = true;
  autoRetry.start();
  renderProgress();
  renderSummary(set.summary);
  sumViews.reset();
  video.load(title, set.summary);
  cards.start(set.flashcards);
  quiz.start(set.quiz);
  exam.load();
  pastQs.load();
  renderPlan();
  chat.restore();
  selectTab("tab-summary");
  studyShownFor = state;
  show("study");
  dispatchEvent(new Event("sb-study-open")); // the check-in card updates its steps
}

/* Quick (no-AI) set: ask the AI again and swap in its set if it answers this time.
   The app also keeps asking by itself in the background (after 20 s, 1 min and 3 min), and
   offers the full AI version as soon as it's ready, without throwing away the quick one first. */
async function askAIAgain({ quiet = false } = {}) {
  const res = await auth.authFetch("/api/study", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: state.title, text: state.text }),
  });
  const set = await res.json().catch(() => ({ error: "The server sent an unexpected answer." }));
  if (!res.ok || set.error) {
    if (!quiet && handleAuthError(set)) throw new Error("Please sign in first.");
    throw new Error(set.error || "That didn't work this time. Please try again.");
  }
  if (set.backup || set.limited) return null;
  return set;
}
function useAISet(set) {
  autoRetry.stop();
  state = { ...state, set, mastered: [], best: null, srs: {}, exams: [], map: null, mapProgress: null };
  if (state.plan) state.plan = plans.remakePlan(state.plan, planInput());
  save();
  openStudy();
  if (state.id) library.replaceSet(state).catch((e) => toast(e.message, "⚠️"));
  renderAccount();
  toast("Here's the full AI summary, chapter by chapter.", "✨");
}
const autoRetry = {
  timer: null, tries: 0, forState: null, ready: null,
  start() {
    this.stop();
    if (!state?.set?.backup || state.set.limited || state.set.demo) return;
    this.forState = state; this.tries = 0;
    this.schedule();
  },
  stop() { clearTimeout(this.timer); this.timer = null; this.ready = null; },
  schedule() {
    const waits = [20_000, 60_000, 180_000];
    if (this.tries >= waits.length) {
      $("backup-text").textContent = "It's built from your PDF's own sentences. The AI is still busy: tap \"Try the AI again\" in a few minutes.";
      return;
    }
    $("backup-text").textContent = "It's built from your PDF's own sentences. We'll keep asking the AI in the background and let you know when the full version is ready.";
    this.timer = setTimeout(() => this.run(), waits[this.tries++]);
  },
  async run() {
    if (state !== this.forState || !state.set.backup) return;
    let set = null;
    try { set = await askAIAgain({ quiet: true }); } catch { /* still busy or offline: try later */ }
    if (state !== this.forState) return;
    if (!set) return this.schedule();
    this.ready = set;
    $("backup-title").textContent = "✨ The full AI summary is ready!";
    $("backup-text").textContent = "It explains your PDF chapter by chapter, with flashcards and a quiz written by the AI.";
    $("retry-ai").textContent = "Show the AI version";
    toast("The full AI summary is ready. Tap \"Show the AI version\" at the top.", "✨");
  },
};

$("retry-ai").addEventListener("click", async () => {
  if (autoRetry.ready) return useAISet(autoRetry.ready);
  const btn = $("retry-ai");
  const msg = $("retry-msg");
  btn.disabled = true;
  btn.textContent = "Asking the AI…";
  msg.hidden = true;
  try {
    const set = await askAIAgain();
    if (!set) throw new Error("The AI is still busy. Your quick version is still here, and we'll keep trying in the background.");
    useAISet(set);
  } catch (err) {
    msg.textContent = " " + (err.message === "Failed to fetch" ? "Couldn't reach the server." : err.message);
    msg.hidden = false;
  } finally {
    btn.disabled = false;
    if (!autoRetry.ready) btn.textContent = "Try the AI again";
  }
});

/* video summary: Mr. Sam reads and explains the summary out loud */
/* interactive learning map: the topic as a map of branches to explore */
var learnMap = new LearnMap($("p-map"), { // var: selectTab() may run before this line
  fetcher: auth.authFetch,
  getState: () => state,
  save: () => save(),
  toast,
  renderMath: (root) => renderMath(root),
  onNeedSignIn: (body) => handleAuthError(body),
  onUsed: () => renderAccount(),
  ask: (question) => { selectTab("tab-chat"); ask.value = question; ask.dispatchEvent(new Event("input")); ask.focus(); },
  onExplored: () => studied(),
  onUnderstood: (b, tries) => {
    xpUi.earn("lesson", { note: `Understood in a guided lesson: ${b.title}`.slice(0, 80) });
    remember((d) => win(d, b.title));
    if (tries > 1) toast("Explaining it again until it clicks: that's how it sticks.", "🎓");
  },
  onMissed: (b) => remember((d) => tutor.addMiss(d, b.title)),
  onQuizDone: (b, right, total) => { if (right === total) xpUi.earn("mapTopic", { note: `Mastered a map topic: ${b.title}`.slice(0, 80) }); },
});
const video = new VideoLesson($("video"), { onFinish: () => { studied(); xpUi.earn("lesson", { note: "Watched the video lesson" }); } });

/* tabs (with arrow-key support; on phones also ‹ › buttons and swiping) */
const tabs = [...document.querySelectorAll(".tab")];
const tabBar = document.querySelector(".tabs");
const tabWrap = el("div", { className: "tabs-wrap" });
const tabPrev = el("button", { type: "button", className: "tabs-arrow tabs-prev", ariaLabel: "Earlier tabs", textContent: "‹" });
const tabNext = el("button", { type: "button", className: "tabs-arrow tabs-next", ariaLabel: "More tabs", textContent: "›" });
tabBar.replaceWith(tabWrap);
tabWrap.append(tabPrev, tabBar, tabNext);
function tabArrows() {
  const more = tabBar.scrollWidth - tabBar.clientWidth;
  tabWrap.classList.toggle("can-prev", more > 2 && tabBar.scrollLeft > 2);
  tabWrap.classList.toggle("can-next", more > 2 && tabBar.scrollLeft < more - 2);
}
tabBar.addEventListener("scroll", tabArrows, { passive: true });
// "stuck" while the tab bar sits at the top of the screen (phones give it a solid backdrop then)
addEventListener("scroll", () => {
  if ($("view-study").hidden) return;
  tabWrap.classList.toggle("stuck", tabWrap.getBoundingClientRect().top <= parseFloat(getComputedStyle(tabWrap).top) + 1);
}, { passive: true });
addEventListener("resize", tabArrows);
new ResizeObserver(tabArrows).observe(tabBar);
tabPrev.addEventListener("click", () => tabBar.scrollBy({ left: -tabBar.clientWidth * 0.7, behavior: "smooth" }));
tabNext.addEventListener("click", () => tabBar.scrollBy({ left: tabBar.clientWidth * 0.7, behavior: "smooth" }));
const shownTabs = () => tabs.filter((t) => !t.hidden && t.offsetParent !== null);

/** The next or previous tab (d = 1 or -1), sliding the new panel in from that side. */
function stepTab(d) {
  const list = shownTabs();
  const i = list.findIndex((t) => t.getAttribute("aria-selected") === "true");
  const next = list[i + d];
  if (!next) return;
  selectTab(next.id);
  const panel = $(next.getAttribute("aria-controls"));
  panel.classList.remove("slide-from-left", "slide-from-right");
  void panel.offsetWidth;
  panel.classList.add(d > 0 ? "slide-from-right" : "slide-from-left");
}
// swipe left or right on a study panel to change tab (not on text being selected, inputs, or things that scroll sideways)
{
  let start = null;
  const panels = $("view-study");
  panels.addEventListener("touchstart", (e) => {
    const t = e.target;
    start = null;
    if (e.touches.length !== 1 || !t.closest(".panel") || t.closest("input, textarea, select, video, iframe, canvas, [contenteditable], .no-swipe, dialog")) return;
    for (let n = t; n && n !== panels; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return;
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() };
  }, { passive: true });
  panels.addEventListener("touchend", (e) => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
    const quick = Date.now() - start.at < 700;
    start = null;
    if (!quick || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || String(getSelection() || "").trim()) return;
    stepTab(dx < 0 ? 1 : -1);
  }, { passive: true });
}

function selectTab(id) {
  const sec = sectionOfTab(id);
  lastTab[sec] = id;
  setStudySection(sec);
  if (id !== "tab-video") video.pause();
  if (id !== "tab-map") learnMap?.stopAnim();
  if (id !== tabs.find((t) => t.getAttribute("aria-selected") === "true")?.id) voice.stopSpeaking();
  if (id !== "tab-chat") mic.cancel();
  for (const t of tabs) {
    const on = t.id === id;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
    // phones: the tab bar scrolls sideways, so keep the open tab in view
    if (on && tabBar.scrollWidth > tabBar.clientWidth) {
      tabBar.scrollTo({ left: t.offsetLeft - tabBar.offsetLeft - (tabBar.clientWidth - t.offsetWidth) / 2, behavior: "smooth" });
    }
  }
  // far down a long tab? start the new one at its top, just under the tab bar
  const top = tabWrap.getBoundingClientRect().bottom;
  const panel = $(tabs.find((t) => t.id === id).getAttribute("aria-controls"));
  const gap = panel.getBoundingClientRect().top - top;
  if (gap < -4 && !$("view-study").hidden) window.scrollBy({ top: gap - 8 });
  if (id === "tab-map") learnMap?.show(); // after the panel is shown, so the map knows its width
  requestAnimationFrame(tabArrows);
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => selectTab(t.id));
  t.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const shown = tabs.filter((x) => !x.hidden);
    const next = shown[(shown.indexOf(t) + d + shown.length) % shown.length];
    selectTab(next.id);
    next.focus();
  });
});

/* summary */
/** A chapter title without its own leading number ("1. Cells" -> "Cells"): the list numbers it already. */
const chTitle = (t) => String(t).replace(/^\s*\d+\s*[.):-]\s+/, "");

function renderSummary(s) {
  $("overview").textContent = s.overview;
  const chs = s.chapters || [];
  $("chapters-card").hidden = !chs.length;
  $("ch-toc").replaceChildren(...chs.map((c, i) => {
    const a = el("a", { href: `#ch-${i}`, textContent: chTitle(c.title) });
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const d = $(`ch-${i}`);
      d.open = true;
      d.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return el("li", {}, a);
  }));
  $("chapters").replaceChildren(...chs.map((c, i) => {
    const d = el("details", { className: "chapter", id: `ch-${i}`, open: true },
      el("summary", {}, el("span", { className: "ch-num", textContent: String(i + 1) }), el("span", { className: "ch-title", textContent: chTitle(c.title) }), chapterListen(i)),
      el("div", { className: "ch-body" },
        ...c.summary.split(/\n{2,}/).map((para) => el("p", { textContent: para.trim() })),
        c.points.length ? el("ul", { className: "ch-points" }, ...c.points.map((p) => el("li", { textContent: p }))) : "",
        ...(c.worked_examples || []).map((w, k, all) => el("div", { className: "worked" },
          el("div", { className: "worked-tag", textContent: all.length > 1 ? `✏️ Worked example ${k + 1}` : "✏️ Worked example" }),
          el("p", { className: "worked-q", textContent: w.problem }),
          w.steps.length ? el("ol", { className: "worked-steps" }, ...w.steps.map((s) => el("li", { textContent: s }))) : "",
          el("p", { className: "worked-a" }, el("strong", { textContent: "Answer: " }), w.answer)))));
    d.addEventListener("toggle", syncChToggle);
    return d;
  }));
  syncChToggle();
  $("points").replaceChildren(...s.key_points.map((p) => el("li", {}, el("span", { textContent: p }))));
  const formulas = s.formulas || [];
  $("formulas-card").hidden = !formulas.length;
  // Each formula is shown on its own line as real math (any delimiters the AI added are removed first).
  const bare = (f) => f.trim().replace(/^(\$\$|\\\[|\\\(|\$)/, "").replace(/(\$\$|\\\]|\\\)|\$)$/, "").trim();
  $("formulas").replaceChildren(...formulas.map((f) => el("div", { className: "formula" },
    el("div", { className: "formula-name", textContent: f.name }),
    el("div", { className: "formula-tex", textContent: `$$${bare(f.formula)}$$` }),
    f.meaning ? el("div", { className: "formula-meaning", textContent: f.meaning }) : "")));
  $("terms-card").hidden = !s.key_terms.length;
  $("terms").replaceChildren(...s.key_terms.map((t) => el("div", {}, el("dt", { textContent: t.term }), el("dd", { textContent: t.definition }))));
}

/* ---------------- download the summary, flashcards or quiz as a PDF ---------------- */
async function summaryBody() {
  await renderMath($("p-summary")); // make sure every formula is drawn before copying
  const section = (heading, id) => `<h2>${heading}</h2>${$(id).cloneNode(true).outerHTML}`;
  let body = section("In a nutshell", "overview");
  const chs = [...document.querySelectorAll("#chapters details.chapter")];
  if (chs.length) {
    body += `<h2>Contents</h2><ol class="toc">${chs.map((d) => `<li>${d.querySelector(".ch-title").innerHTML}</li>`).join("")}</ol>`;
    body += "<h2>Chapter by chapter</h2>";
    body += chs.map((d, i) => `<h3>${i + 1}. ${d.querySelector(".ch-title").innerHTML}</h3>${d.querySelector(".ch-body").innerHTML}`).join("");
  }
  body += section("Key points", "points");
  if (!$("formulas-card").hidden) body += section("Formula sheet", "formulas");
  if (!$("terms-card").hidden) body += section("Key terms", "terms");
  return body;
}
const pdfTitle = () => state.title || "Study set";
$("sum-pdf").addEventListener("click", (e) => pdf.fromButton(e.currentTarget, async () => {
  const alt = await sumViews.pdfBody(); // the 1-page sheet or detailed summary, when one is shown
  return pdf.savePdf({ title: pdfTitle(), kind: alt?.kind || "Summary", body: alt?.body || (await summaryBody()), css: alt?.css || "", toast });
}, toast));

/* the summary in three lengths, and "Explain this part" */
const sumViews = new SummaryViews({
  root: $("p-summary"),
  normal: $("sum-normal"),
  alt: $("sum-alt"),
  switcher: $("sum-mode"),
  fetcher: (...a) => auth.authFetch(...a),
  getState: () => state,
  save: () => save(),
  persist: (s) => { if (s.id && library.available()) library.replaceSet(s).catch((e) => console.warn("summary not saved", e)); },
  onNeedSignIn: (body) => handleAuthError(body),
  onUsed: () => renderAccount(),
  renderMath: (root) => renderMath(root),
  toast,
  askTutor: (question) => {
    selectTab("tab-chat");
    ask.value = question;
    ask.dispatchEvent(new Event("input"));
    ask.focus();
  },
  onMode: (mode) => {
    $("sum-listen").hidden = mode !== "normal" || !voice.canSpeak;
    if (mode !== "normal" && /^(summary|chapter-)/.test(reading?.kind || "")) voice.stopSpeaking();
    $("sum-pdf").textContent = mode === "sheet" ? "⬇️ Download sheet as PDF" : "⬇️ Download summary as PDF";
  },
});
$("cards-pdf").addEventListener("click", (e) => pdf.fromButton(e.currentTarget, async () =>
  pdf.savePdf({ title: pdfTitle(), kind: "Flashcards", body: await pdf.flashcardsBody(state.set.flashcards), toast }), toast));
$("quiz-pdf").addEventListener("click", (e) => pdf.fromButton(e.currentTarget, async () =>
  pdf.savePdf({ title: pdfTitle(), kind: "Quiz", body: await pdf.quizBody(state.set.quiz), toast }), toast));

function syncChToggle() {
  const all = [...document.querySelectorAll("#chapters details")];
  $("ch-toggle").textContent = all.some((d) => d.open) ? "Close all" : "Open all";
}
$("ch-toggle").addEventListener("click", () => {
  const all = [...document.querySelectorAll("#chapters details")];
  const open = !all.some((d) => d.open);
  all.forEach((d) => { d.open = open; });
});

/* ---------------- study plan: exam countdown and a day-by-day plan ---------------- */
const planInput = () => ({
  chapters: (state.set.summary.chapters || []).map((c) => c.title),
  cards: state.set.flashcards.length,
  formulas: Boolean(state.set.summary.formulas?.length),
});
const leftText = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
function examText(date) {
  if (!date) return "";
  const n = plans.daysBetween(plans.dayKey(), date);
  return n < 0 ? "" : `📅 exam ${leftText(n)}`;
}
let planAllOpen = false; // keep "Your whole plan" open while ticking tasks
const planChip = el("button", { type: "button", className: "chip-sm plan-chip" });
planChip.addEventListener("click", () => selectTab("tab-plan"));

function planTick(kind) {
  if (!state?.plan || !plans.tick(state.plan, kind)) return;
  save();
  renderPlan();
  toast("Ticked off in your study plan.", "✅");
}

/** Takes the student to the place in the app where a task is done. */
function goToTask(t) {
  if (t.kind === "read" || t.kind === "review") {
    selectTab("tab-summary");
    const target = t.kind === "read" && t.ch != null ? $(`ch-${t.ch}`) : $("points");
    if (target?.tagName === "DETAILS") target.open = true;
    requestAnimationFrame(() => target?.scrollIntoView({ behavior: "smooth", block: "start" }));
  } else if (t.kind === "cards") selectTab("tab-cards");
  else if (t.kind === "quiz") selectTab("tab-quiz");
  else if (t.kind === "exam") selectTab("tab-exam");
  else if (t.kind === "weak") {
    const all = state.exams || [];
    const last = all.map((e, i) => ({ e, i })).reverse().find((x) => x.e.qs);
    selectTab("tab-exam");
    if (last) exam.showPast(last.i);
  }
}

function datePicker(value, onPick, label) {
  const input = el("input", { type: "date", className: "plan-date", min: plans.dayKey(), value: value || "", required: true });
  input.setAttribute("aria-label", "Exam date");
  const go = el("button", { className: "btn", type: "button", textContent: label });
  const pick = () => {
    if (!input.value) { input.focus(); return toast("Choose the date of your exam first.", "📅"); }
    if (input.value < plans.dayKey()) return toast("That date has already passed.", "📅");
    onPick(input.value);
  };
  go.addEventListener("click", pick);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") pick(); });
  return el("div", { className: "plan-pick" }, input, go);
}

function renderPlan() {
  const box = $("plan");
  const p = state.plan;
  const today = plans.dayKey();
  planChip.hidden = !p;
  if (p) {
    const n = plans.daysBetween(today, p.examDate);
    planChip.textContent = n < 0 ? "📅 exam done" : n === 0 ? "📅 exam today" : `📅 exam ${leftText(n)}`;
  }
  if (!p) {
    box.replaceChildren(el("div", { className: "card plan-setup" },
      el("div", { className: "exam-badge", "aria-hidden": "true", textContent: "📅" }),
      el("h2", { textContent: "Make a study plan" }),
      el("p", { className: "exam-lead", textContent: "Tell us when your exam is. You'll get a plan for every day until then: which chapters to read, flashcards, the quiz and practice exams, and a light review the day before. Tasks tick off by themselves as you do them." }),
      el("label", { className: "plan-q", textContent: "When is your exam?" }),
      datePicker("", (date) => {
        state.plan = plans.makePlan({ ...planInput(), examDate: date });
        save();
        renderPlan();
        toast("Your study plan is ready!", "📅");
      }, "Make my plan")), reminderCard(null));
    return;
  }

  const st = plans.stats(p, today);
  const examDay = plans.niceDate(p.examDate, { weekday: "long", day: "numeric", month: "long" });
  const change = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "Change date" });
  const del = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "Delete plan" });
  const pickBox = el("div", { hidden: true });
  change.addEventListener("click", () => {
    pickBox.hidden = !pickBox.hidden;
    if (!pickBox.hidden) pickBox.replaceChildren(datePicker(p.examDate, (date) => {
      state.plan = plans.remakePlan(p, { ...planInput(), examDate: date });
      save();
      renderPlan();
      toast("Your plan is updated for the new date.", "📅");
    }, "Update plan"));
  });
  del.addEventListener("click", () => {
    if (!confirm("Delete your study plan?")) return;
    state.plan = null;
    save();
    renderPlan();
  });
  const big = st.left < 0
    ? el("div", { className: "plan-count" }, el("b", { textContent: "🎉" }), el("span", { textContent: `Your exam was on ${examDay}. Well done for preparing!` }))
    : st.left === 0
      ? el("div", { className: "plan-count" }, el("b", { textContent: "🍀" }), el("span", { textContent: "Today is your exam day. Good luck, you've got this!" }))
      : el("div", { className: "plan-count" }, el("b", { textContent: String(st.left) }), el("span", { textContent: `day${st.left === 1 ? "" : "s"} to your exam · ${examDay}` }));
  const head = el("div", { className: "card plan-head" },
    big,
    el("div", { className: "ps-bar plan-bar" }, el("i", { style: `width:${st.total ? (st.done / st.total) * 100 : 0}%` })),
    el("p", { className: "plan-sum", textContent: `${st.done} of ${st.total} tasks done` }),
    el("div", { className: "plan-btns" }, change, del),
    pickBox);
  if (st.left < 0) {
    const again = el("button", { className: "btn btn-sm", type: "button", textContent: "Plan for another exam" });
    again.addEventListener("click", () => { state.plan = null; save(); renderPlan(); });
    head.querySelector(".plan-btns").prepend(again);
  }

  const row = (t, from) => {
    const check = el("input", { type: "checkbox", checked: t.done });
    check.addEventListener("change", () => {
      plans.setDone(state.plan, t.id, check.checked);
      if (check.checked && !t.xp) { t.xp = 1; xpUi.earn("task", { note: `Plan task: ${t.label}`.slice(0, 80) }); } // once per task
      save();
      renderPlan();
      if (check.checked && plans.stats(state.plan).done === plans.stats(state.plan).total) { confetti(); buddy.done("plan"); }
    });
    const go = t.kind === "rest" ? "" : el("button", { className: "btn btn-ghost btn-sm plan-go", type: "button", textContent: "Go →" });
    if (go) go.addEventListener("click", () => goToTask(t));
    return el("li", { className: t.done ? "done" : "" },
      el("label", {}, check, el("span", { textContent: t.label }), from ? el("small", { className: "plan-late", textContent: `from ${from}` }) : ""),
      go);
  };
  const todays = plans.todayTasks(p, today);
  const todayCard = st.left >= 0 ? el("div", { className: "card plan-today" },
    el("h2", { textContent: `Today · ${plans.niceDate(today)}` }),
    todays.length
      ? el("ul", { className: "plan-tasks" }, ...todays.map((t) => row(t, t.date < today ? plans.niceDate(t.date) : "")))
      : el("p", { className: "plan-free", textContent: st.left === 0 ? "No tasks today. Breathe, and do your best!" : "Nothing planned for today. Enjoy your break!" })) : "";

  const days = el("ol", { className: "plan-days" }, ...p.days.map((d) => el("li", { className: d.date < today ? "past" : d.date === today ? "now" : "" },
    el("div", { className: "plan-day" }, el("b", { textContent: d.date === today ? "Today" : plans.niceDate(d.date) }), el("small", { textContent: `${d.tasks.filter((t) => t.done).length}/${d.tasks.length}` })),
    el("ul", {}, ...d.tasks.map((t) => el("li", { className: t.done ? "done" : "", textContent: `${t.done ? "✓" : "○"} ${t.label}` }))))),
    el("li", { className: "exam-day" }, el("div", { className: "plan-day" }, el("b", { textContent: plans.niceDate(p.examDate) })), el("ul", {}, el("li", { textContent: "🎯 Exam day. Good luck!" }))));
  const all = el("details", { className: "card plan-all", open: planAllOpen }, el("summary", {}, el("h2", { textContent: "Your whole plan" }), el("small", { textContent: `${p.days.length} study day${p.days.length === 1 ? "" : "s"}` })), days);
  all.addEventListener("toggle", () => { planAllOpen = all.open; });
  box.replaceChildren(head, todayCard, st.left > 0 ? reminderCard(p) : "", all);
}

/** The last reminder the student added, so the card can say so ({ title, time, on }). */
const lastReminder = () => { try { return JSON.parse(localStorage.getItem("sb-remind-added")) || null; } catch { return null; } };
/** "Daily reminder": the phone's own calendar reminds the student every day at the time they pick.
 *  general: a reminder for all their studying, when no course is open. */
function reminderCard(p, { general = false } = {}) {
  const title = general ? "my studies" : state.title || "My study set";
  const added = el("p", { className: "rm-added", role: "status" });
  const showAdded = () => {
    const r = lastReminder();
    added.hidden = !r;
    if (r) added.textContent = `✓ You added a reminder for ${r.time} on ${plans.niceDate(r.on, { day: "numeric", month: "short" })}${r.title ? ` (${r.title})` : ""}. To change the time, add a new one and delete the old one in your calendar.`;
  };
  const note = (time) => { try { localStorage.setItem("sb-remind-added", JSON.stringify({ title: general ? "" : state.title || "", time, on: new Date().toLocaleDateString("en-CA") })); } catch { /* full */ } showAdded(); };
  const saved = localStorage.getItem("sb-remind-time");
  const time = el("input", { type: "time", value: reminder.goodTime(saved) ? saved : "18:00", className: "rm-time" });
  time.addEventListener("change", () => { if (reminder.goodTime(time.value)) localStorage.setItem("sb-remind-time", time.value); });
  const opts = () => ({ title, url: `${location.origin}/app`, time: reminder.goodTime(time.value) ? time.value : "18:00", plan: p });
  const google = el("button", { className: "btn btn-primary btn-sm", type: "button", textContent: "📅 Add to Google Calendar" });
  google.addEventListener("click", () => {
    window.open(reminder.googleLink(opts()), "_blank", "noopener");
    note(opts().time);
    toast("In Google Calendar, tap Save. You'll get a notification every day at that time.", "🔔");
  });
  const other = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "⬇️ Other calendars (iPhone, Samsung, Outlook)" });
  other.addEventListener("click", () => {
    const blob = new Blob([reminder.icsFile(opts())], { type: "text/calendar;charset=utf-8" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `${(general ? "study" : state.title || "study").replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim() || "study"} reminders.ics` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    note(opts().time);
    toast("Open the downloaded file and add it to your calendar.", "🔔");
  });
  const until = p ? `every day until your exam (${plans.niceDate(p.examDate, { day: "numeric", month: "short" })})` : "every day for the next 30 days";
  showAdded();
  return el("div", { className: "card rm-card" },
    el("h2", { textContent: "🔔 Daily reminder" }),
    el("p", { className: "rm-lead", textContent: `Your phone's calendar will remind you to study ${until}.` + (p ? " The file for other calendars lists each day's tasks from your plan." : "") }),
    el("ol", { className: "rm-steps" },
      el("li", {}, el("label", { className: "rm-row" }, el("span", { textContent: "Pick a time" }), time)),
      el("li", {}, el("span", { className: "rm-step-t", textContent: "Add it to your calendar" }), el("div", { className: "rm-btns" }, google, other))),
    added,
    el("p", { className: "rm-note", textContent: `Your calendar sends the notification, so Study Buddy doesn't need notification permission or your phone number. ${p ? "If you change your exam date, add the reminder again." : general ? "Open a course and make a study plan to get reminders that list each day's tasks." : "Make a study plan above to get reminders that list each day's tasks."}` }));
}

/* ---------------- progress: streak, mastery, best score ---------------- */
function renderProgress() {
  const s = getStreak();
  $("ps-streak").textContent = `${s.count} day${s.count === 1 ? "" : "s"}`;
  const total = state.set.flashcards.length;
  const done = state.mastered.length;
  $("ps-mastered").textContent = `${done} / ${total}`;
  const { due, fresh } = srs.dueCount(total, state.srs || {});
  $("ps-due").textContent = due + fresh ? `${due + fresh} to review today` : "all caught up today";
  $("ps-bar").style.width = total ? `${(done / total) * 100}%` : "0";
  $("ps-best").textContent = state.best == null ? "–" : `${state.best}%`;
  xpUi.renderChip($("ps-xp"));
  if (!due && !fresh && total) planTick("cards"); // nothing left to review today
  // Buddy marks the moment every card in a set is learned (not when a finished set is opened).
  if (masteredSeen.title === state.title && masteredSeen.done < total && done === total && total) { confetti(); buddy.done("mastered", total); }
  masteredSeen = { title: state.title, done };
}
var masteredSeen = {}; // eslint-disable-line no-var -- read by renderProgress, which can run early
function studied() {
  const s = markStudied();
  if (!s) return;
  xpUi.earn("studied", { streak: s.count });
  renderProgress();
  buddy.streak(s.count);
  const ico = document.querySelector(".streak-ico");
  ico.classList.remove("pop"); void ico.offsetWidth; ico.classList.add("pop");
}

/* ---------------- flashcards ----------------
   Smart review (spaced repetition): after each card the student says how well they knew it
   (Again, Hard, Good, Easy). Hard cards come back soon, easy ones days or weeks later. */
const dayWord = (t) => {
  const days = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "later today" : days === 1 ? "tomorrow" : days < 7 ? `in ${days} days` : `on ${new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
};
const cards = {
  all: [], queue: [], flipped: false, cram: false, done: 0, again: new Set(),
  start(list, { cram = false } = {}) {
    this.credited = false;
    this.all = list;
    state.srs ??= srs.fromMastered(state.mastered);
    this.cram = cram;
    this.queue = cram ? list.map((_, k) => k) : srs.dueCards(list.length, state.srs).queue;
    this.done = 0; this.flipped = false; this.again = new Set();
    this.render();
  },
  render() {
    const root = $("fc");
    if (!this.all.length) { root.replaceChildren(el("div", { className: "card fc-done" }, el("p", { textContent: "No flashcards were made for this document." }))); return; }
    if (!this.queue.length) return this.renderDone(root);
    const k = this.queue[0];
    const card = this.all[k];
    const sched = state.srs[k];
    const left = new Set(this.queue).size;
    const pct = (this.done / (this.done + left)) * 100;
    const tag = this.again.has(k) ? "Question · again" : !sched ? "Question · new" : "Question · review";
    const flip = el("button", { className: "flip" + (this.flipped ? " flipped" : ""), type: "button", ariaLabel: this.flipped ? "Show question" : "Show answer" },
      el("div", { className: "flip-inner" },
        el("div", { className: "face front", ariaHidden: String(this.flipped) }, el("span", { className: "tag", textContent: tag }), el("div", { className: "txt", textContent: card.front }), el("span", { className: "tap", textContent: "Tap to see the answer" })),
        el("div", { className: "face back", ariaHidden: String(!this.flipped) }, el("span", { className: "tag", textContent: "Answer" }), el("div", { className: "txt", textContent: card.back }))));
    flip.addEventListener("click", () => this.flip());
    const shuffle = el("button", { className: "btn btn-ghost btn-sm", type: "button", textContent: "🔀 Shuffle" });
    shuffle.addEventListener("click", () => { this.queue.sort(() => Math.random() - 0.5); this.flipped = false; this.render(); });
    const { due, fresh } = srs.dueCount(this.all.length, state.srs);
    const top = this.cram ? "Practice round: your schedule isn't changed" : `${left} card${left === 1 ? "" : "s"} to go · ${due} due · ${fresh} new`;
    let actions;
    if (!this.flipped) {
      const show = el("button", { className: "btn fc-show", type: "button" }, el("span", { textContent: "Show answer" }), el("kbd", { textContent: "Space" }));
      show.addEventListener("click", () => this.flip());
      actions = el("div", { className: "fc-actions" }, show);
    } else {
      actions = el("div", { className: "fc-rate", role: "group", "aria-label": "How well did you know it?" }, ...srs.RATINGS.map((r) => {
        const b = el("button", { className: `btn btn-ghost rate-${r.id}`, type: "button" },
          el("b", { textContent: r.label }), el("small", { textContent: this.cram && r.id > 1 && !this.isDue(k) ? "–" : srs.nextLabel(sched, r.id) }), el("kbd", { textContent: r.key }));
        b.addEventListener("click", () => this.answer(r.id));
        return b;
      }));
    }
    root.replaceChildren(
      el("div", { className: "fc-top" }, el("span", { textContent: top }), shuffle),
      el("div", { className: "fc-bar", title: "This sitting" }, el("i", { style: `width:${pct}%` })),
      flip,
      this.flipped ? el("p", { className: "fc-ask", textContent: "How well did you know it?" }) : "",
      actions,
      el("p", { className: "keyhint", textContent: this.flipped ? "Keyboard: 1 Again · 2 Hard · 3 Good · 4 Easy" : "Keyboard: Space to see the answer" }),
    );
  },
  isDue(k) { const c = state.srs[k]; return !c || c.due <= Date.now() + srs.SAME_SESSION; },
  answer(rating) {
    if (!this.flipped) return;
    const k = this.queue.shift();
    studied();
    xpUi.earn("card");
    // A practice round only changes the schedule for cards you got wrong (or that are due anyway).
    if (!this.cram || rating === 1 || this.isDue(k)) state.srs[k] = srs.grade(state.srs[k], rating);
    if (rating === 1) this.again.add(k); else this.again.delete(k);
    if (state.srs[k].due - Date.now() <= srs.SAME_SESSION) {
      this.queue.splice(Math.min(rating === 1 ? 3 : 6, this.queue.length), 0, k); // comes back a few cards later
    } else this.done++;
    state.mastered = srs.learned(state.srs);
    save();
    renderProgress();
    this.flipped = false;
    this.render();
    document.querySelector(".flip")?.classList.add(rating >= 3 ? "slide-yes" : "slide-no");
  },
  renderDone(root) {
    const total = this.all.length;
    const next = srs.nextDue(state.srs);
    const nextCount = next ? Object.values(state.srs).filter((c) => dayWord(c.due) === dayWord(next)).length : 0;
    if (this.done) { confetti(); buddy.done("deck"); }
    if (this.done >= 5 && !this.credited) { this.credited = true; xpUi.earn("deck", { note: `Finished a round of ${this.done} flashcards` }); }
    const cram = el("button", { className: "btn btn-ghost", type: "button", textContent: "Practise all cards anyway" });
    cram.addEventListener("click", () => this.start(this.all, { cram: true }));
    const quizBtn = el("button", { className: "btn", type: "button", textContent: "Take a practice exam →" });
    quizBtn.addEventListener("click", () => selectTab("tab-exam"));
    root.replaceChildren(el("div", { className: "card fc-done" },
      el("div", { className: "big", textContent: this.done ? "🎉" : "✅" }),
      el("h2", { textContent: this.done ? "All caught up for today!" : "Nothing due right now" }),
      el("p", { textContent: `${state.mastered.length} of ${total} cards learned.` + (next ? ` Next review ${dayWord(next)} (${nextCount} card${nextCount === 1 ? "" : "s"}). Coming back then keeps them in your memory.` : "") }),
      el("div", { className: "hero-actions", style: "justify-content:center" }, quizBtn, cram)));
  },
  flip() { this.flipped = !this.flipped; this.render(); document.querySelector(this.flipped ? ".fc-rate .rate-3" : ".flip")?.focus(); },
};
document.addEventListener("keydown", (e) => {
  if ($("p-cards").hidden || $("view-study").hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if (!cards.queue.length) return;
  if (e.key === " " && !cards.flipped) { e.preventDefault(); cards.flip(); }
  else if (cards.flipped && "1234".includes(e.key) && e.key.length === 1) cards.answer(Number(e.key));
});

/* ---------------- quiz ---------------- */
const quiz = {
  all: [], qs: [], i: 0, picks: [], combo: 0,
  start(qs, subset) {
    this.all = qs;
    this.qs = subset ?? qs;
    this.i = 0; this.picks = []; this.combo = 0;
    this.render();
  },
  pick(k) {
    const q = this.qs[this.i];
    this.picks[this.i] = k;
    studied();
    const right = k === q.answer_index;
    this.combo = right ? this.combo + 1 : 0;
    this.render();
    if (right) {
      const b = $("quiz").querySelector(".opt.correct");
      const r = b?.getBoundingClientRect();
      if (this.combo >= 3) { confetti({ count: 60, origin: r && { x: r.left + r.width / 2, y: r.top } }); }
    }
  },
  render() {
    const root = $("quiz");
    if (!this.qs.length) { root.replaceChildren(el("p", { textContent: "No quiz questions were made for this document." })); return; }
    if (this.i >= this.qs.length) return this.renderScore(root);
    const q = this.qs[this.i];
    const picked = this.picks[this.i];
    const answered = picked !== undefined;
    const opts = q.options.map((o, k) => {
      const b = el("button", { className: "opt", type: "button", disabled: answered }, el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: o }));
      if (answered && k === q.answer_index) b.classList.add("correct");
      if (answered && k === picked && picked !== q.answer_index) b.classList.add("wrong");
      b.addEventListener("click", () => this.pick(k));
      return b;
    });
    const dots = el("div", { className: "q-dots", ariaHidden: "true" }, ...this.qs.map((qq, k) => el("i", {
      className: k === this.i ? "now" : this.picks[k] === undefined ? "" : this.picks[k] === qq.answer_index ? "ok" : "no" })));
    const head = el("div", { className: "q-head" },
      el("div", { className: "q-count", textContent: `Question ${this.i + 1} of ${this.qs.length}` }),
      this.combo >= 2 ? el("span", { className: "combo", textContent: `🔥 ${this.combo} in a row` }) : "");
    const kids = [head, dots, el("p", { className: "q-text", textContent: q.question }), el("div", { className: "options" }, ...opts)];
    if (answered) {
      const right = picked === q.answer_index;
      kids.push(el("div", { className: "explain " + (right ? "good" : "bad"), role: "status" }, el("strong", { textContent: right ? "✅ Correct! " : "❌ Not quite. " }), q.explanation));
      if (!right) kids.push(explainBox(explainOpts, { kind: "mcq", question: q.question, options: q.options, correct: q.options[q.answer_index], picked: q.options[picked], explanation: q.explanation || "" }));
      const next = el("button", { className: "btn", type: "button", textContent: this.i + 1 < this.qs.length ? "Next question →" : "See my score" });
      next.addEventListener("click", () => { this.i++; this.render(); });
      kids.push(el("div", { className: "q-nav" }, next));
    } else {
      kids.push(el("p", { className: "keyhint", textContent: "Keyboard: press A, B, C or D" }));
    }
    root.replaceChildren(...kids);
    if (answered) root.querySelector(".q-nav .btn").focus();
  },
  renderScore(root) {
    const right = this.qs.filter((q, k) => this.picks[k] === q.answer_index).length;
    const pct = Math.round((right / this.qs.length) * 100);
    const full = this.qs === this.all;
    if (full) planTick("quiz");
    if (full && (state.best == null || pct > state.best)) {
      const first = state.best == null;
      state.best = pct; save(); renderProgress();
    }
    if (pct >= 80) confetti();
    if (full && this.qs.length >= 3 && this.creditedFor !== this.qs) {
      this.creditedFor = this.qs; // once per attempt
      if (pct >= PASS) xpUi.earn("quizPass", { note: `Passed the quiz with ${pct}%` });
      if (pct >= 80) xpUi.earn("quizGreat", { note: `Quiz score of ${pct}%` });
      if (pct === 100) xpUi.earn("perfect");
    }
    buddy.result(pct, { kind: "quiz", wrong: this.qs.filter((q, k) => this.picks[k] !== q.answer_index).length });
    remember((d) => this.qs.forEach((q, k) => (this.picks[k] === q.answer_index ? win(d, quizTopic(q)) : tutor.addMiss(d, quizTopic(q), state.title))));
    const msg = pct >= 80 ? "Excellent! You really know this." : pct >= 50 ? "Good effort! Review the ones you missed." : "Keep going! Try the flashcards, then retake the quiz.";
    const wrong = this.qs.filter((q, k) => this.picks[k] !== q.answer_index);
    const retake = el("button", { className: wrong.length ? "btn btn-ghost" : "btn", type: "button", textContent: "Retake full quiz" });
    retake.addEventListener("click", () => this.start(this.all));
    const retry = el("button", { className: "btn", type: "button", textContent: `Retry the ${wrong.length} I missed` });
    retry.addEventListener("click", () => this.start(this.all, wrong));
    const review = this.qs.map((q, k) => {
      const ok = this.picks[k] === q.answer_index;
      return el("div", { className: ok ? "ok" : "no" }, el("strong", { textContent: `${ok ? "✅" : "❌"} ${q.question}` }), el("br"), `Answer: ${q.options[q.answer_index]}`);
    });
    const ring = el("div", { className: "ring", style: "--p:0" }, el("b", { textContent: `${right}/${this.qs.length}` }));
    root.replaceChildren(el("div", { className: "score" },
      ring,
      el("h2", { textContent: `${pct}%: ${msg}` }),
      recapBox(this.qs, this.picks),
      el("div", { className: "hero-actions", style: "justify-content:center" }, ...(wrong.length ? [retry, retake] : [retake])),
      full ? el("div", { className: "ch-after" }, el("span", { textContent: `Think your friends can beat ${pct}%?` }), el("div", { className: "ch-after-btns" }, battleBtn(), challengeBtn(pct))) : "",
      el("div", { className: "review" }, ...review)));
    // animate the ring filling up
    let p = 0;
    const tick = () => { p = Math.min(pct, p + 2); ring.style.setProperty("--p", p); if (p < pct) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  },
};
document.addEventListener("keydown", (e) => {
  if ($("p-quiz").hidden || $("view-study").hidden || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const k = "abcd".indexOf(e.key.toLowerCase());
  if (k >= 0 && quiz.i < quiz.qs.length && quiz.picks[quiz.i] === undefined && k < quiz.qs[quiz.i].options.length) quiz.pick(k);
});

/* ---------------- practice exam ---------------- */
/* "Explain my mistake" under wrong quiz and exam answers */
const explainOpts = {
  fetcher: auth.authFetch,
  getState: () => state,
  onNeedSignIn: (body) => handleAuthError(body),
  onUsed: () => renderAccount(),
};

const exam = new ExamMode($("exam"), {
  explain: (q) => explainBox(explainOpts, q),
  getState: () => state,
  fetcher: auth.authFetch,
  onNeedSignIn: (body) => handleAuthError(body),
  onStudied: () => studied(),
  toast,
  celebrate: () => confetti(),
  goTo: (tab, question) => {
    selectTab(tab);
    if (question) { ask.value = question; ask.dispatchEvent(new Event("input")); ask.focus(); }
  },
  onDone: (attempt) => {
    const prevBest = state.best;
    xpUi.earn("exam", { note: `Practice exam: ${attempt.score}%` });
    if (prevBest != null && attempt.score > prevBest) {
      const gain = attempt.score - prevBest;
      xpUi.earn("improve", { xp: improveXp(gain), note: `Beat your best score: ${prevBest}% → ${attempt.score}%` });
      if (gain >= 20) xpUi.earn("bigLeap");
    }
    const all = [...(state.exams || []), attempt].slice(-20);
    state.exams = all.map((e, i) => (i < all.length - 10 && e.qs ? { at: e.at, score: e.score, n: e.n, secs: e.secs, ai: e.ai } : e));
    if (state.best == null || attempt.score > state.best) state.best = attempt.score;
    planTick("exam");
    buddy.result(attempt.score, { kind: "exam" });
    remember((d) => {
      const lost = new Map();
      attempt.qs.forEach((q, i) => { if (q.topic) lost.set(q.topic, Math.max(lost.get(q.topic) || 0, 1 - scoreOf(q, attempt.answers[i], attempt.marks?.[i]))); });
      for (const [t, l] of lost) if (l >= 0.5) tutor.addMiss(d, t, state.title); else if (l === 0) win(d, t);
    });
    save();
    renderProgress();
    renderAccount();
  },
});
document.addEventListener("keydown", (e) => {
  if (!$("p-exam").hidden && !$("view-study").hidden) exam.key(e);
});

/* ---------------- the personal tutor: teaching style and memory ---------------- */
function tutorMem() { return tutor.load(); }
/** Changes the tutor's memory and saves it (which also syncs it). Returns what fn returned. */
/** The student got a remembered topic right: XP when it was still a weak spot, more when it's now fixed. */
function win(d, topic) {
  const it = tutor.addWin(d, topic);
  if (it && it.wins - 1 < it.misses) {
    const name = it.topic.length > 50 ? `${it.topic.slice(0, 48)}…` : it.topic;
    xpUi.earn("revise", { note: `Got a hard topic right: ${name}` });
    if (tutor.overcome(it)) xpUi.earn("fixed", { note: `Fixed a weak topic: ${name}` });
  }
  return it;
}
function remember(fn) {
  const d = tutor.load();
  const out = fn(d);
  tutor.save(d);
  renderTutor();
  return out;
}
/** "Session complete": what went well, what to revisit, and one next step. */
function recapBox(questions, picks) {
  const r = quizRecap({ questions, picks, terms: (state.set?.summary?.key_terms || []).map((t) => t.term) });
  const go = { exam: () => openSection("practice", "tab-exam"), cards: () => openSection("practice", "tab-cards") }[r.next.id];
  const nextBtn = el("button", { type: "button", className: "btn btn-sm", textContent: `${r.next.text} →` });
  nextBtn.addEventListener("click", go);
  return el("div", { className: "recap", role: "group", ariaLabel: "Session recap" },
    el("span", { className: "recap-kicker", textContent: "Session complete" }),
    el("p", { className: "recap-line", textContent: `You got ${r.right} of ${r.total} right.` }),
    r.strong.length ? el("p", {}, el("b", { textContent: "You did well on: " }), r.strong.join(", ")) : "",
    r.weak.length ? el("p", {}, el("b", { textContent: "Worth another look: " }), r.weak.join(", ")) : "",
    el("div", { className: "recap-next" }, el("small", { textContent: r.next.why }), nextBtn));
}
/** The small label under a tutor answer: which page of the notes it came from, or that it's general knowledge. */
function sourceTag({ source, fromNotes }) {
  const text = fromNotes ? (/^your notes$/i.test(source) ? "From your notes" : `From your notes · ${source.replace(/^pages?/i, (w) => w.toLowerCase())}`) : "General knowledge, not from your notes";
  const pages = fromNotes ? tutor.notesPages(state?.text, source) : [];
  if (!pages.length) return el("p", { className: `msg-src${fromNotes ? "" : " general"}`, textContent: text, title: fromNotes ? "Check this in your notes" : "Your notes don't cover this, so check it with your lecturer or textbook" });
  const b = el("button", { type: "button", className: "msg-src-btn", textContent: `${text} · Open ${pages.length > 1 ? "pages" : "page"}` });
  b.addEventListener("click", () => openNotesPages(pages));
  return el("p", { className: "msg-src" }, b);
}
/** Shows the text of the cited pages, as the app read it from the student's notes. */
function openNotesPages(pages) {
  const one = pages.length === 1;
  $("page-title").textContent = one ? `Page ${pages[0].page} of your notes` : `Pages ${pages.map((p) => p.page).join(", ")} of your notes`;
  $("page-part").textContent = pages[0].part ? pages[0].part : state.title || "";
  $("page-body").replaceChildren(...pages.map((p) => el("section", { className: "page-sec" },
    one ? "" : el("h3", { textContent: `Page ${p.page}` }),
    ...tutor.reflow(p.text).split("\n").filter(Boolean).map((para) => el("p", { textContent: para })))));
  $("page-dlg").showModal();
  $("page-body").scrollTop = 0;
}
$("page-close").addEventListener("click", () => $("page-dlg").close());
$("page-dlg").addEventListener("click", (e) => { if (e.target === $("page-dlg")) $("page-dlg").close(); });
function quizTopic(q) {
  const t = q.question.replace(/\s+/g, " ").trim();
  return t.length <= 110 ? t : `${t.slice(0, 106).replace(/\s+\S*$/, "")}…`;
}
function renderTutor() {
  const d = tutorMem();
  const style = tutor.STYLES.find((x) => x.id === d.style);
  $("tutor-styles").replaceChildren(...tutor.STYLES.map((x) => {
    const b = el("button", { type: "button", role: "radio", className: "tutor-style", textContent: x.name, title: x.line });
    b.setAttribute("aria-checked", String(x.id === d.style));
    b.addEventListener("click", () => setStyle(x.id));
    return b;
  }));
  $("tutor-line").textContent = style.line;
  $("chat-hello").textContent = style.hello;
  const active = tutor.forPrompt(d);
  $("tutor-mem").textContent = active.length ? `What I remember (${active.length})` : "What I remember";
  const tips = [...style.suggest];
  if (active.length) tips[2] = active[0].topic.length > 60 ? "Help me with what I got wrong last time" : `Help me with ${active[0].topic}`;
  $("suggest").replaceChildren(...tips.map((t) => el("button", { type: "button", textContent: t })));
  if (!$("tutor-mem-panel").hidden) renderMemory();
}
function setStyle(id) {
  if (id === tutorMem().style) return;
  remember((d) => { d.style = id; });
  const name = tutor.STYLES.find((x) => x.id === id).name;
  if (state.chat.length) {
    $("msgs").append(el("p", { className: "tutor-switch", textContent: `Now teaching as: ${name}` }));
    $("msgs").scrollTop = $("msgs").scrollHeight;
  }
}
function renderMemory() {
  const d = tutorMem();
  const now = Date.now();
  const ago = (t) => { const n = Math.floor((now - t) / 86400000); return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`; };
  const row = (it) => {
    const forget = el("button", { type: "button", className: "tm-forget", textContent: "Forget" });
    forget.setAttribute("aria-label", `Forget ${it.topic}`);
    forget.addEventListener("click", () => remember((m) => tutor.forget(m, it.topic)));
    const practise = el("button", { type: "button", className: "tm-go", textContent: "Practise" });
    practise.addEventListener("click", () => {
      $("tutor-mem-panel").hidden = true;
      $("tutor-mem").setAttribute("aria-expanded", "false");
      chat.send(`Help me with this. I found it hard before: ${it.topic}`);
    });
    return el("li", {},
      el("div", { className: "tm-topic" }, el("b", { textContent: it.topic }),
        el("span", { textContent: `${it.course ? it.course + " · " : ""}found hard ${it.misses}×${it.wins ? `, right ${it.wins}×` : ""} · ${ago(it.last)}` })),
      tutor.overcome(it) ? el("span", { className: "tm-done", textContent: "Got it now" }) : practise, forget);
  };
  const working = d.items.filter((x) => !tutor.overcome(x)), done = d.items.filter(tutor.overcome);
  const kids = [el("p", { className: "tm-lead", textContent: d.items.length
    ? "I learn from your quizzes, exams and our chats. I go slower on these topics and bring them back now and then."
    : "Nothing yet. When you miss quiz or exam questions, or tell me something is confusing, I'll remember it here and adapt how I teach you." })];
  if (working.length) kids.push(el("h4", { textContent: "Still working on" }), el("ul", { className: "tm-list" }, ...working.map(row)));
  if (done.length) kids.push(el("h4", { textContent: "You've overcome" }), el("ul", { className: "tm-list" }, ...done.map(row)));
  if (d.items.length) {
    const all = el("button", { type: "button", className: "tm-forget tm-all", textContent: "Forget everything" });
    all.addEventListener("click", () => { if (confirm("Forget everything the tutor remembers about you?")) remember((m) => { m.items = []; }); });
    kids.push(all);
  }
  $("tutor-mem-panel").replaceChildren(...kids);
}
$("tutor-mem").addEventListener("click", () => {
  const p = $("tutor-mem-panel");
  p.hidden = !p.hidden;
  $("tutor-mem").setAttribute("aria-expanded", String(!p.hidden));
  if (!p.hidden) renderMemory();
});
addEventListener("storage", (e) => { if (e.key === tutor.KEY) renderTutor(); });

/* The voice tutor: a spoken conversation with Nora (ask, explain it back, mock oral exam). */
const talkTutor = new TalkTutor({
  doc: () => state && { title: state.title, text: state.text, terms: (state.set?.summary?.key_terms || []).map((t) => t.term).filter(Boolean) },
  send: (body, signal) => auth.authFetch("/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ title: state.title, text: state.text, ...body }),
  }),
  params: () => ({ style: tutorMem().style, memory: tutor.forPrompt(tutorMem()), ...(mood.todayMood() ? { mood: mood.todayMood() } : {}), ...(chatLang() !== "english" ? { language: chatLang() } : {}) }),
  setStyle: (id) => setStyle(id),
  chatLang: () => chatLang(),
  weak: () => tutor.forPrompt(tutorMem()).map((x) => x.topic),
  authError: (body) => handleAuthError(body),
  onNote: (n) => remember((d) => (n.kind === "difficulty" ? tutor.addMiss(d, n.topic, state.title) : win(d, n.topic)))?.topic || "",
  onLesson: (mode) => xpUi.earn("lesson", { note: mode === "oral" ? "Finished a mock oral exam" : mode === "explain" ? "Explained a topic out loud" : "Finished a spoken lesson" }),
  async transcribe(blob, language) {
    const audio = await voice.toWavBase64(blob).catch(() => { throw new Error("That recording couldn't be read. Please try again."); });
    const res = await auth.authFetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: state.title, audio, mimeType: "audio/wav", ...(language && language !== "english" ? { language } : {}) }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (handleAuthError(body)) throw new Error("Please sign in to talk with your tutor. It's free.");
      throw new Error(body.error || "That didn't work this time. Please try again.");
    }
    return body.text || "";
  },
});
$("tutor-talk").addEventListener("click", () => talkTutor.open());
/** Nora or Kai on the Tutor tab's talk button and tip. */
function nameMentor() {
  $("tutor-talk").textContent = `🎙️ Talk with ${mentor().name}`;
  const tip = document.querySelector(".voice-tip b");
  if (tip) tip.textContent = `Talk with ${mentor().name}`;
}
nameMentor();
addEventListener("sb-voice-gender", nameMentor);

/* ---------------- chat ---------------- */
const chat = {
  busy: false,
  restore() {
    $("msgs").replaceChildren($("chat-empty"));
    $("chat-empty").hidden = state.chat.length > 0;
    $("suggest").hidden = state.chat.length > 0;
    renderTutor();
    for (const m of state.chat) {
      const b = m.voice ? this.voiceBubble(null, m.seconds, m.content) : this.bubble(m.role, m.content);
      if (m.role !== "user" && m.source) b.append(sourceTag(tutor.splitSource(`x\nSource: ${m.source}`)));
      if (m.role !== "user") this.listenButton(b, m.content);
    }
  },
  /** A voice note in the chat: a play button (while the recording is still in this page) and the words heard. */
  voiceBubble(url, seconds, words) {
    $("chat-empty").hidden = true;
    const b = el("div", { className: "msg user voice-note" });
    const head = el("div", { className: "vn-head" });
    if (url) {
      const audio = el("audio", { src: url, preload: "metadata" });
      const play = el("button", { type: "button", className: "vn-play", textContent: "▶" });
      play.setAttribute("aria-label", "Play voice note");
      play.addEventListener("click", () => (audio.paused ? (voice.stopSpeaking(), audio.play()) : audio.pause()));
      audio.onplay = () => { play.textContent = "❚❚"; play.setAttribute("aria-label", "Pause voice note"); };
      audio.onpause = audio.onended = () => { play.textContent = "▶"; play.setAttribute("aria-label", "Play voice note"); };
      head.append(play, audio);
    } else head.append(el("span", { className: "vn-icon", textContent: "🎤" }));
    head.append(el("span", { className: "vn-bars" }, ...Array.from({ length: 18 }, () => el("i"))),
      el("span", { className: "vn-len", textContent: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` }));
    const said = el("div", { className: "vn-text" });
    if (words) said.textContent = `“${words}”`;
    else { said.textContent = "Listening to your voice note…"; said.classList.add("pending"); }
    b.append(head, said);
    $("msgs").append(b);
    $("msgs").scrollTop = $("msgs").scrollHeight;
    return b;
  },
  /** A "Listen" button under an answer; reads it aloud, or stops if it's already reading. */
  listenButton(b, content, autoplay = false) {
    if (!voice.canSpeak || !content || content.startsWith("⚠️")) return;
    const btn = el("button", { type: "button", className: "listen" });
    const idle = () => { btn.textContent = "🔊 Listen"; btn.setAttribute("aria-label", "Read this answer aloud"); btn.classList.remove("on"); };
    const play = () => {
      document.querySelectorAll(".listen.on").forEach((x) => x.click());
      btn.textContent = "⏹ Stop";
      btn.setAttribute("aria-label", "Stop reading");
      btn.classList.add("on");
      voice.speak(content, idle);
    };
    idle();
    btn.addEventListener("click", () => (btn.classList.contains("on") ? voice.stopSpeaking() : play()));
    b.append(btn);
    if (autoplay) play();
  },
  bubble(role, content) {
    $("chat-empty").hidden = true;
    const b = el("div", { className: `msg ${role === "user" ? "user" : "bot"}` });
    if (role === "user") b.textContent = content; else b.innerHTML = renderMarkdown(content);
    $("msgs").append(b);
    $("msgs").scrollTop = $("msgs").scrollHeight;
    return b;
  },
  async send(question, { note } = {}) {
    question = question.trim();
    if (!question || (this.busy && !note)) return;
    this.busy = true;
    $("send").disabled = true;
    $("mic").disabled = true;
    $("suggest").hidden = true;
    voice.stopSpeaking();
    state.chat.push(note ? { role: "user", content: question, voice: true, seconds: note.seconds } : { role: "user", content: question });
    if (!note) this.bubble("user", question);
    const bot = this.bubble("assistant", "");
    bot.classList.add("typing");
    let answer = "";
    try {
      const res = await auth.authFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: state.title, text: state.text, messages: state.chat.slice(-40), style: tutorMem().style, memory: tutor.forPrompt(tutorMem()), ...(mood.todayMood() ? { mood: mood.todayMood() } : {}), ...(chatLang() !== "english" ? { language: chatLang() } : {}) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (handleAuthError(body)) throw new Error("Please sign in to ask the AI tutor. It's free.");
        throw new Error(body.error || "That didn't work this time. Please try again.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        bot.innerHTML = renderMarkdown(tutor.readNotes(answer).text);
        $("msgs").scrollTop = $("msgs").scrollHeight;
      }
      const read = tutor.readNotes(answer);
      const src = tutor.splitSource(read.text);
      answer = src.text;
      bot.innerHTML = renderMarkdown(answer);
      this.source = src.source;
      if (src.source) bot.append(sourceTag(src));
      this.notes = read.notes;
    } catch (err) {
      answer = `⚠️ ${err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message}`;
      bot.innerHTML = renderMarkdown(answer);
      state.chat.pop(); // drop the unanswered question so the conversation stays valid
      bot.classList.remove("typing");
      this.busy = false;
      $("send").disabled = false;
      $("mic").disabled = false;
      save();
      return;
    }
    bot.classList.remove("typing");
    state.chat.push(this.source ? { role: "assistant", content: answer || "…", source: this.source } : { role: "assistant", content: answer || "…" });
    this.source = "";
    this.listenButton(bot, answer);
    for (const n of this.notes || []) {
      const it = remember((d) => (n.kind === "difficulty" ? tutor.addMiss(d, n.topic, state.title) : win(d, n.topic)));
      if (it) bot.append(el("p", { className: "tutor-noted", textContent: n.kind === "difficulty" ? `Noted for next time: ${it.topic}` : `Nice, you've got ${it.topic} now.` }));
    }
    this.notes = null;
    save();
    renderAccount();
    this.busy = false;
    $("send").disabled = false;
    $("mic").disabled = false;
  },
};
const ask = $("ask");
$("composer").addEventListener("submit", (e) => { e.preventDefault(); if (mic.rec) return mic.finish(); const q = ask.value; ask.value = ""; ask.style.height = ""; chat.send(q); });
ask.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("composer").requestSubmit(); } });
ask.addEventListener("input", () => { ask.style.height = "auto"; ask.style.height = Math.min(ask.scrollHeight, 140) + "px"; });
$("suggest").addEventListener("click", (e) => { if (e.target.tagName === "BUTTON") chat.send(e.target.textContent); });

/* Voice notes: tap the mic, speak, tap send. The AI writes down what you said and replies in writing. */
const mic = {
  rec: null,
  status(text, kind = "") {
    const s = $("voice-status");
    s.hidden = !text;
    s.textContent = text || "";
    s.className = `voice-status ${kind}`;
  },
  recording(on) {
    $("composer").classList.toggle("recording", on);
    $("rec-bar").hidden = !on;
    ask.hidden = on;
    $("mic").hidden = on;
    $("send").setAttribute("aria-label", on ? "Send voice note" : "Send");
  },
  async start() {
    if (chat.busy || this.rec) return;
    this.status("");
    $("rec-time").textContent = "0:00";
    let rec;
    try {
      this.rec = "starting";
      rec = await voice.record({
        onTick: (s) => { $("rec-time").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (s === voice.MAX_SECONDS - 10) this.status("10 seconds left. It sends by itself at one minute."); },
      });
    } catch (e) {
      this.rec = null;
      return this.status(e.message, "err");
    }
    this.rec = rec;
    this.recording(true);
    const note = await rec.done;
    this.rec = null;
    this.recording(false);
    this.status("");
    if (note) this.send(note);
  },
  finish() { if (this.rec && this.rec !== "starting") this.rec.stop(); },
  cancel() { if (this.rec && this.rec !== "starting") this.rec.cancel(); },
  async send({ blob, seconds }) {
    if (seconds < 1 || blob.size < 1500) return this.status("That voice note was too short. Hold on a moment longer and speak.", "err");
    chat.busy = true;
    $("send").disabled = true;
    $("mic").disabled = true;
    $("suggest").hidden = true;
    const b = chat.voiceBubble(URL.createObjectURL(blob), seconds);
    const said = b.querySelector(".vn-text");
    try {
      const audio = await voice.toWavBase64(blob);
      const res = await auth.authFetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: state.title, audio, mimeType: "audio/wav", ...(chatLang() !== "english" ? { language: chatLang() } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (handleAuthError(body)) throw new Error("Please sign in to send voice notes to the AI tutor. It's free.");
        throw new Error(body.error || "That didn't work this time. Please try again.");
      }
      said.textContent = `“${body.text}”`;
      said.classList.remove("pending");
      await chat.send(body.text, { note: { seconds } });
    } catch (err) {
      said.classList.remove("pending");
      said.classList.add("failed");
      said.textContent = `⚠️ ${err.message === "Failed to fetch" ? "Couldn't reach the server. Check your internet connection." : err.message.startsWith("Unable to decode") || err.name === "EncodingError" ? "That recording couldn't be read. Please try again." : err.message}`;
      chat.busy = false;
      $("send").disabled = false;
      $("mic").disabled = false;
    }
  },
};
$("mic").addEventListener("click", () => mic.start());
$("rec-cancel").addEventListener("click", () => mic.cancel());
if (!voice.canRecord) $("mic").title = "Voice notes don't work in this browser";

/* ---------------- read aloud: the summary, a chapter, all flashcards ---------------- */
let reading = null; // { kind, token } of the long reading shown in the bar at the bottom
let readToken = 0;
const rbSpeed = $("rb-speed");
rbSpeed.value = String([0.8, 1, 1.2, 1.5].reduce((a, b) => (Math.abs(b - (Number(localStorage.getItem("sb-rate")) || 1)) < Math.abs(a - (Number(localStorage.getItem("sb-rate")) || 1)) ? b : a)));
rbSpeed.addEventListener("change", () => localStorage.setItem("sb-rate", rbSpeed.value)); // used from the next sentence
$("rb-stop").addEventListener("click", () => voice.stopSpeaking());
if (!voice.canSpeak) $("sum-listen").hidden = $("cards-listen").hidden = true;

function syncReadButtons() {
  $("sum-listen").textContent = reading?.kind === "summary" ? "⏹ Stop reading" : "🔊 Read summary aloud";
  $("cards-listen").textContent = reading?.kind === "cards" ? "⏹ Stop listening" : "🎧 Listen to all cards";
  // a clear "playing" look on the button that is reading right now
  for (const [id, kind] of [["sum-listen", "summary"], ["cards-listen", "cards"]]) {
    $(id).classList.toggle("on", reading?.kind === kind);
    $(id).setAttribute("aria-pressed", String(reading?.kind === kind));
  }
  for (const b of document.querySelectorAll(".ch-listen")) {
    const on = reading?.kind === `chapter-${b.dataset.i}`;
    b.textContent = on ? "⏹" : "🔊";
    b.classList.toggle("on", on);
    b.setAttribute("aria-label", on ? "Stop reading" : "Listen to this chapter");
  }
}

/** Reads steps aloud with the bar at the bottom (stop button and speed). */
function readAloud(kind, steps, { label, onStep, onEnd } = {}) {
  if (!voice.canSpeak) return toast("Reading aloud doesn't work in this browser. Try Chrome or Edge.", "⚠️");
  const token = ++readToken;
  voice.speakSteps(steps, {
    onStep: (i) => { $("rb-text").textContent = label(i); onStep?.(i); },
    onEnd: (finished) => {
      if (reading?.token !== token) return;
      reading = null;
      $("reader-bar").hidden = true;
      document.querySelectorAll(".chapter.reading").forEach((d) => d.classList.remove("reading"));
      syncReadButtons();
      onEnd?.(finished);
    },
  });
  reading = { kind, token };
  $("reader-bar").hidden = false;
  syncReadButtons();
}
const toggleReading = (kind, start) => (reading?.kind === kind ? voice.stopSpeaking() : start());

/** "Chapter 2: Cells" stays as it is; a plain "Cells" becomes "Chapter 2: Cells". */
const chapterName = (c, i) => (/^(chapter|part|unit|section|topic|lecture|week)\b/i.test(c.title) ? c.title : `Chapter ${i + 1}: ${chTitle(c.title)}`);
const chapterSpeech = (c, i) => [
  `${chapterName(c, i)}.`,
  c.summary,
  c.points.length ? `Key points. ${c.points.join("\n")}` : "",
  ...(c.worked_examples || []).map((w) => `Worked example. ${w.problem}\n${w.steps.join("\n")}\nThe answer is: ${w.answer}`),
].filter(Boolean).join("\n");

function readChapters(kind, from, to) {
  const s = state.set.summary;
  const chs = s.chapters || [];
  const steps = [];
  const at = []; // which chapter each step is (-1: not a chapter)
  if (from === 0 && to === chs.length) { steps.push({ text: `In a nutshell. ${s.overview}`, pause: 700 }); at.push(-1); }
  for (let i = from; i < to; i++) { steps.push({ text: chapterSpeech(chs[i], i), pause: 900 }); at.push(i); }
  if (from === 0 && to === chs.length && s.key_points.length) { steps.push({ text: `The key points. ${s.key_points.join("\n")}`, pause: 0 }); at.push(-1); }
  readAloud(kind, steps, {
    label: (k) => (at[k] >= 0 ? chapterName(chs[at[k]], at[k]) : k === 0 ? "In a nutshell" : "Key points"),
    onStep: (k) => {
      document.querySelectorAll(".chapter.reading").forEach((d) => d.classList.remove("reading"));
      const d = at[k] >= 0 ? $(`ch-${at[k]}`) : null;
      if (d) {
        d.classList.add("reading");
        d.open = true;
        if (!$("p-summary").hidden) d.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
  });
}
$("sum-listen").addEventListener("click", () => toggleReading("summary", () => readChapters("summary", 0, (state.set.summary.chapters || []).length)));

/** The 🔊 button on a chapter's title row. */
function chapterListen(i) {
  if (!voice.canSpeak) return "";
  const b = el("button", { type: "button", className: "ch-listen", textContent: "🔊", title: "Listen to this chapter" });
  b.dataset.i = i;
  b.setAttribute("aria-label", "Listen to this chapter");
  b.addEventListener("click", (e) => {
    e.preventDefault(); // don't open or close the chapter
    e.stopPropagation();
    toggleReading(`chapter-${i}`, () => readChapters(`chapter-${i}`, i, i + 1));
  });
  return b;
}

/** Hands-free flashcards: each question, a pause to think, then the answer. */
function listenToCards() {
  const all = state.set.flashcards;
  if (!all.length) return;
  const box = el("div", { className: "card fc-listen" });
  const show = (k, back) => box.replaceChildren(
    el("p", { className: "fcl-top", textContent: `🎧 Card ${k + 1} of ${all.length}` }),
    el("div", { className: "fcl-q", textContent: all[k].front }),
    el("div", { className: "fcl-a" + (back ? "" : " wait"), textContent: back ? all[k].back : "Think of the answer…" }),
    el("p", { className: "muted", textContent: "Each question is read, then there's a short pause to think before the answer. Keep this page open while you listen." }));
  $("fc").replaceChildren(box);
  const steps = all.flatMap((c, k) => [{ text: `Card ${k + 1}. ${c.front}`, pause: 3500 }, { text: `Answer. ${c.back}`, pause: 1500 }]);
  readAloud("cards", steps, {
    label: (i) => `Flashcard ${Math.floor(i / 2) + 1} of ${all.length}`,
    onStep: (i) => show(Math.floor(i / 2), i % 2 === 1),
    onEnd: (finished) => { cards.render(); if (finished) toast("You've listened to all your flashcards.", "🎧"); },
  });
}
$("cards-listen").addEventListener("click", () => toggleReading("cards", listenToCards));

/** A small "Listen" button for one piece of text (a past-paper solution). */
function listenButton(getText) {
  if (!voice.canSpeak) return "";
  const b = el("button", { type: "button", className: "listen" });
  const idle = () => { b.textContent = "🔊 Listen"; b.classList.remove("on"); };
  idle();
  b.addEventListener("click", () => {
    if (b.classList.contains("on")) return voice.stopSpeaking();
    voice.speak(getText(), idle);
    b.textContent = "⏹ Stop";
    b.classList.add("on");
  });
  return b;
}

/* ---------------- past questions ---------------- */
/** Reads a past paper: one PDF (typed or scanned) or photos of its pages. */
async function readPaperFiles(files, onProgress) {
  await ready;
  const pdfs = files.filter(isPdf);
  const photos = files.filter(scan.isImage);
  if (!pdfs.length && !photos.length) throw new Error("Please choose a PDF or photos of the paper.");
  if (files.some((f) => f.size > MAX_BYTES)) throw new Error("This file is bigger than 50 MB.");
  try {
    if (pdfs.length) {
      const f = pdfs[0];
      const d = await extractText(await f.arrayBuffer(), fileTitle(f), (done, total) =>
        onProgress(done >= total ? "Reading the text…" : `Reading scanned page ${Math.min(done + 1, total)} of ${total}…`));
      return { name: fileTitle(f), text: d.text };
    }
    const d = await readPhotos(photos, "Past paper", (done) => onProgress(`Reading photo ${Math.min(done + 1, photos.length)} of ${photos.length}…`));
    const name = photos.length === 1 ? photos[0].name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Past paper" : `Past paper (${photos.length} photos)`;
    return { name, text: d.text };
  } catch (err) {
    throw new Error(readError(err));
  }
}

const pastQs = new PastPapers($("past"), {
  getState: () => state,
  save: () => save(),
  fetcher: auth.authFetch,
  readFiles: readPaperFiles,
  onNeedSignIn: (body) => handleAuthError(body),
  toast,
  listenButton,
  onUsed: () => { studied(); renderAccount(); },
  photoToPage: (f) => scan.photoToPage(f),
});

/* ---------------- my progress: every study set at a glance ---------------- */
let beforeProgress = "upload";
const courseOf = (s) => ({ id: s.id, title: s.title || "Study set", total: s.set?.flashcards?.length || 0, srs: s.srs, mastered: s.mastered, exams: s.exams || [], examDate: s.plan?.examDate || null });
const progressPage = new ProgressPage($("view-progress"), {
  streak: () => getStreak(),
  async load() {
    const local = state?.set && !state.sample ? courseOf(state) : null;
    if (!library.available()) return local ? [local] : [];
    const rows = (await library.progressList()).map((r) => ({ id: r.id, title: r.title, total: r.total || 0, srs: r.srs, mastered: r.mastered, exams: r.exams || [], examDate: r.exam_date || null }));
    if (!local) return rows;
    // the open set's own numbers are the newest (its progress is saved to the account a moment later)
    const i = rows.findIndex((r) => r.id === local.id);
    if (i >= 0) rows[i] = local; else rows.unshift(local);
    return rows;
  },
  onBack: () => (beforeProgress === "study" && state?.set ? show("study") : back()),
  onOpen: (course, tab, question, btn) => {
    if (course.id && course.id !== state?.id) return openSaved(course.id, btn, tab, question);
    show("study");
    selectTab(tab);
    if (question) { ask.value = question; ask.dispatchEvent(new Event("input")); ask.focus(); }
  },
});
function openProgress() {
  beforeProgress = !$("view-study").hidden ? "study" : "upload";
  show("progress");
  progressPage.show();
}
$("ps-xp").addEventListener("click", () => go("achieve"));
addEventListener("sb-xp", () => { xpUi.renderChip($("ps-xp")); if (!$("view-progress").hidden) progressPage.render(); });

/* ---------------- for lecturers: rough notes -> a professional lecture note ---------------- */
/** Reads a lecturer's notes: several PDFs (in name order) and/or photos, joined in order. */
async function readLectureFiles(files, onProgress) {
  await ready;
  const pdfs = files.filter(isPdf).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const photos = files.filter(scan.isImage);
  if (!pdfs.length && !photos.length) throw new Error("Please choose PDFs or photos of your notes.");
  if (pdfs.length > MAX_COURSE_FILES) throw new Error(`Please choose up to ${MAX_COURSE_FILES} PDFs at a time.`);
  if (files.some((f) => f.size > MAX_BYTES)) throw new Error("One of the files is bigger than 50 MB. Try splitting it into smaller parts.");
  const docs = [];
  try {
    for (const [k, f] of pdfs.entries()) {
      const label = pdfs.length > 1 ? `File ${k + 1} of ${pdfs.length}` : f.name;
      onProgress(`Reading ${label}…`);
      const d = await extractText(await f.arrayBuffer(), fileTitle(f), (done, total) =>
        onProgress(`${label}: reading scanned page ${Math.min(done + 1, total)} of ${total}…`));
      docs.push({ name: fileTitle(f), ...d });
    }
    if (photos.length) {
      const d = await readPhotos(photos, "Lecture notes", (done) => onProgress(`Reading photo ${Math.min(done + 1, photos.length)} of ${photos.length}…`));
      docs.push({ name: photos.length === 1 ? "Photo of notes" : `${photos.length} photos of notes`, ...d });
    }
  } catch (err) {
    throw new Error(readError(err));
  }
  const text = docs.length === 1 ? docs[0].text : courseText(docs, 1, MAX_CHARS).text;
  return { text, names: docs.map((d) => d.name) };
}

/** A study set straight from text (a lecturer's finished note). */
async function studyFromText(title, text) {
  startWork(title, "Reading the lecture note", "Making a study set from your lecture note. This can take up to a minute.");
  setStep("s-read", "done");
  setStep("s-ai", "active");
  let set;
  try {
    await ready;
    set = await requestSet(title, text);
  } catch (err) {
    return uploadError(err.message);
  }
  setStep("s-ai", "done");
  setStep("s-done", "done");
  state = { title, text, pages: 1, truncatedAt: null, set, chat: [] };
  save();
  openStudy();
  saveToLibrary();
}

const lecturePage = new LecturePage($("view-lecture"), {
  readFiles: readLectureFiles,
  fetcher: auth.authFetch,
  onNeedSignIn: (body) => handleAuthError(body),
  toast,
  onBack: () => back(),
  makeStudySet: (title, text) => studyFromText(title, text),
  onUsed: () => renderAccount(),
});
function openLecturer() {
  show("lecture");
  lecturePage.show();
}
$("lecturer-btn").addEventListener("click", openLecturer);

/* ---------------- CGPA and exam timetable ---------------- */
let beforeCgpa = "upload";
sync.start();
const cgpaPage = new CgpaPage($("view-cgpa"), {
  syncNote: sync.note,
  onBack: () => (beforeCgpa === "study" && state?.set ? show("study") : back()),
  async listSets() {
    await ready;
    if (library.available()) return (await library.list()).map((r) => ({ id: r.id, title: r.title }));
    return state?.set && !state.sample && state.id ? [{ id: state.id, title: state.title }] : [];
  },
  openSet: (id, btn, tab) => (id === state?.id ? (show("study"), selectTab(tab)) : openSaved(id, btn, tab)),
  savePdf: (o) => pdf.savePdf({ ...o, toast }),
  loadCatalogue: () => cgpaCatalogue(),
  scanForm: (files) => readCourseForm(files),
  async progressSets() {
    await ready;
    const local = state?.set && !state.sample ? { id: state.id, title: state.title, exams: state.exams || [], best: state.best } : null;
    if (!library.available()) return local ? [local] : [];
    const rows = (await library.progressList()).map((r) => ({ id: r.id, title: r.title, exams: r.exams || [], best: r.best ?? null }));
    const i = local ? rows.findIndex((r) => r.id === local.id) : -1;
    if (i >= 0) rows[i] = local; else if (local) rows.unshift(local);
    return rows;
  },
});
let catalogue = null; // the NUC course lists, loaded the first time the CGPA page or class chat needs them
function cgpaCatalogue() {
  return (catalogue ||= fetch("data/ccmas.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("no list")))).catch((e) => { catalogue = null; throw e; }));
}

/** Reads a course registration form (photos or a PDF, up to 4 pages) with the AI. */
const readCourseForm = (files) => readPicturesWithAI(files, { mode: "courses" }, "your course registration form");
/** Reads a past exam paper's year and topics for the class topic predictor. */
const readPastPaper = (files, topics) => readPicturesWithAI(files, { mode: "paper", topics }, "the past paper");

/** Sends up to 4 pictures (photos, or a PDF's pages) to /api/read with `body`. */
async function readPicturesWithAI(files, body, what) {
  const images = [];
  for (const f of files) {
    if (images.length >= 4) break;
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
      const pdfjs = await import("./vendor/pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
      for (let i = 1; i <= doc.numPages && images.length < 4; i++) images.push(await scan.pdfPageToPage(await doc.getPage(i)));
    } else {
      try {
        images.push(await scan.photoToPage(f));
      } catch (e) {
        throw new Error(e?.message === "heic" ? "This phone photo format (HEIC) can't be opened here. Change your camera to JPG, or take a screenshot of it instead." : "This picture couldn't be opened. Try a JPG or PNG photo.");
      }
    }
  }
  if (!images.length) throw new Error(`Choose a photo or PDF of ${what}.`);
  let res;
  try {
    res = await auth.authFetch("/api/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, images }) });
  } catch {
    throw new Error("Couldn't reach the server. Check your internet connection.");
  }
  const data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
  if (!res.ok || data.error) {
    if (handleAuthError(data)) throw new Error("Please sign in first, then try again.");
    throw new Error(data.error || "That didn't work this time. Please try again in a moment.");
  }
  if (!data.demo) renderAccount();
  return data;
}
function openCgpa() {
  beforeCgpa = !$("view-study").hidden ? "study" : "upload";
  show("cgpa");
  cgpaPage.show();
}

/* ---------------- the tutor's language ---------------- */
// the tutor's answer language: one picker with every language (langpicker.js)
const chatLangPicker = languagePicker({
  value: isLang(localStorage.getItem("sb-chat-lang")) ? localStorage.getItem("sb-chat-lang") : "english",
  label: "Tutor answers in",
  onChange: (l) => localStorage.setItem("sb-chat-lang", l),
});
$("chat-lang-box").append(chatLangPicker);
const chatLang = () => chatLangPicker.value;

/* ---------------- quiz challenges on WhatsApp ---------------- */
function challengeFriends(score) {
  const s = state;
  return shareChallenge({
    rest: auth.rest,
    signedIn: () => Boolean(auth.user()),
    signIn: () => openAuth("signup", "Create a free account to challenge your friends. They can play without one."),
    myChatName: async () => (await auth.rest(`chat_names?user_id=eq.${encodeURIComponent(auth.userId())}&select=name`))?.[0]?.name || "",
    toast, title: s.title || "Quiz", quiz: s.set.quiz, score,
    cache: { get: () => s.challenge, set: (c) => { s.challenge = c; if (state === s) save(); } },
  });
}
/* ---------------- exam prep: the exams before university, around the world (prep.js) ---------------- */
let prepChallenge = null;
const prepPage = new PrepPage($("view-prep"), {
  syncNote: sync.note,
  fetcher: auth.authFetch,
  onNeedSignIn: (body) => handleAuthError(body),
  onUsed: () => renderAccount(),
  renderMath: (root) => renderMath(root), toast, confetti,
  langs: LANGS, getLang, setLang,
  challenge: ({ title, quiz, score }) => shareChallenge({
    rest: auth.rest,
    signedIn: () => Boolean(auth.user()),
    signIn: () => openAuth("signup", "Create a free account to challenge your friends. They can play without one."),
    myChatName: async () => (await auth.rest(`chat_names?user_id=eq.${encodeURIComponent(auth.userId())}&select=name`))?.[0]?.name || "",
    toast, title, quiz, score,
    cache: { get: () => (prepChallenge?.quiz === quiz ? prepChallenge.c : null), set: (c) => { prepChallenge = { quiz, c }; } },
  }),
  openScholar: () => openScholar(),
  openRoom: (room, label) => {
    show("rooms");
    ready.then(() => roomsPage.showExamRoom(room, label, () => openPrep()));
  },
});
function openPrep() {
  show("prep");
  prepPage.show();
}

/* ---------------- scholarships ---------------- */
const scholarPage = new ScholarPage($("view-scholar"), {
  syncNote: sync.note,
  fetcher: auth.authFetch,
  onNeedSignIn: (body) => handleAuthError(body),
  onUsed: () => renderAccount(),
  toast,
});
// Progress arrived from the student's account (another phone): redraw the page that shows it.
addEventListener("sb-synced", (e) => {
  const keys = e.detail || [];
  if (keys.includes("sb-prep") && prepPage.reload() && !$("view-prep").hidden) prepPage.show();
  if (keys.includes("sb-scholar") && scholarPage.reload() && !$("view-scholar").hidden) scholarPage.show();
  if (keys.includes("sb-cgpa") && cgpaPage.reload() && !$("view-cgpa").hidden) cgpaPage.show();
  if (keys.includes("sb-streak") && state?.set) renderProgress();
});
function openScholar(tab) {
  show("scholar");
  scholarPage.show(tab);
}

/* ---------------- live study battles: one-on-one, groups, courses, weekly leaderboard ---------------- */
var battles = new BattleHub({ // eslint-disable-line no-var -- used by auth.onChange above
  rpc: (name, body) => auth.rest(`rpc/${name}`, { method: "POST", body, offline: "Couldn't reach the battle. Check your internet connection.", failed: "Something went wrong with the battle. Please try again." }),
  signedIn: () => Boolean(auth.user()),
  signIn: (why) => openAuth("signup", why),
  myName: async () => (await auth.rest(`chat_names?user_id=eq.${encodeURIComponent(auth.userId())}&select=name`))?.[0]?.name || "",
  getSet: () => (state?.set ? { title: state.title || "Quiz", quiz: state.set.quiz } : null),
  toast, confetti, renderMath: (root) => renderMath(root),
  onResult: (s) => {
    if (!s.joined || s.players < 2 || localStorage.getItem(`sb-battle-xp-${s.id}`)) return;
    try { localStorage.setItem(`sb-battle-xp-${s.id}`, "1"); } catch { /* ignore */ }
    xpUi.earn("battle", { note: `Played a live battle${s.course ? ` in ${s.course}` : ""}` });
    if (s.my_rank === 1 && s.my_score > 0) xpUi.earn("battleWin", { note: `Won a live battle${s.course ? ` in ${s.course}` : ""}` });
  },
});
$("battle-btn").addEventListener("click", () => battles.open("duel"));
$("quiz-battle").addEventListener("click", () => battles.open("duel"));
/* ---------------- virtual study rooms: study together with friends ---------------- */
let beforeSroom = "upload";
var studyRoom = new StudyRoom({ // eslint-disable-line no-var -- used by show() and auth.onChange above
  root: $("view-sroom"),
  rpc: (name, body) => auth.rest(`rpc/${name}`, { method: "POST", body, offline: "Couldn't reach the study room. Check your internet connection.", failed: "Something went wrong in the study room. Please try again." }),
  signedIn: () => Boolean(auth.user()),
  signIn: (why) => openAuth("signup", why),
  myName: async () => (await auth.rest(`chat_names?user_id=eq.${encodeURIComponent(auth.userId())}&select=name`))?.[0]?.name || "",
  getSet: () => (state?.set ? { title: state.title || "Study set", quiz: state.set.quiz, flashcards: state.set.flashcards } : null),
  toast, confetti, renderMath: (root) => renderMath(root),
  onBack: () => (beforeSroom === "study" && state?.set ? show("study") : back()),
  onFocusDone: () => { studied(); xpUi.earn("focus", { note: "Focus session in a study room" }); },
  onGoal: () => xpUi.earn("groupGoal", { note: "Reached a group goal together" }),
});
function openStudyRoom(code = "") {
  if (!$("view-study").hidden) beforeSroom = "study"; else if ($("view-sroom").hidden) beforeSroom = "upload";
  show("sroom");
  ready.then(() => studyRoom.start(code));
}
const roomCode = () => location.hash.match(/^#r=([A-Za-z0-9]{6})$/)?.[1];
function openRoomLink() {
  const code = roomCode();
  if (!code) return;
  history.replaceState(null, "", location.pathname);
  openStudyRoom(code.toUpperCase());
}
addEventListener("hashchange", openRoomLink);

const battleCode = () => location.hash.match(/^#b=([A-Za-z0-9]{6})$/)?.[1];
function openBattleLink() {
  const code = battleCode();
  if (!code) return;
  history.replaceState(null, "", location.pathname);
  ready.then(() => battles.open("join", code));
}
addEventListener("hashchange", openBattleLink);

function battleBtn() {
  const b = el("button", { type: "button", className: "btn battle-btn", textContent: "⚔️ Battle a friend live" });
  b.addEventListener("click", () => battles.open("duel"));
  return b;
}
function challengeBtn(score) {
  const b = el("button", { type: "button", className: "btn ch-btn", textContent: "📲 Challenge friends on WhatsApp" });
  b.addEventListener("click", () => challengeFriends(score));
  return b;
}
$("quiz-challenge").addEventListener("click", () => {
  if (state?.best == null) return toast("Take the quiz first, so your friends have a score to beat!", "✅");
  challengeFriends(state.best);
});
const challengePage = new ChallengePage($("view-play"), {
  rest: auth.rest, renderMath, toast, confetti,
  onStart: () => { history.replaceState(null, "", location.pathname); go("home"); },
});
function openChallenge(id) {
  show("play");
  ready.then(() => challengePage.show(id));
}
addEventListener("hashchange", () => {
  const m = location.hash.match(/^#c=([0-9a-f-]{36})$/i);
  if (m) openChallenge(m[1]);
});

/* ---------------- class chat rooms ---------------- */
let beforeRooms = "upload";
var roomsPage = new RoomsPage($("view-rooms"), {
  onBack: () => (beforeRooms === "study" && state?.set ? show("study") : back()),
  signIn: () => openAuth("signup", "Create a free account to chat with your classmates."),
  loadCatalogue: () => cgpaCatalogue(),
  toast: (msg) => toast(msg, "💬"),
  readPaper: (files, topics) => readPastPaper(files, topics),
  renderMath, confetti,
  openLecturer: () => openLecturer(),
  async loadQuiz(id) { return (await library.open(id)).set?.quiz || []; },
  async listSets() {
    await ready;
    return (await library.list()).map((r) => ({ id: r.id, title: r.title }));
  },
  async shareSet(id) {
    const s = await library.open(id);
    const rows = await auth.rest("shared_sets?select=id", {
      method: "POST", prefer: "return=representation",
      body: { title: s.title.slice(0, 300), pages: s.pages || 0, doc_text: s.text || "", study: s.set },
      offline: "Couldn't reach the class chat. Check your internet connection.", failed: "Couldn't share this study set. Please try again.",
    });
    return rows[0].id;
  },
  async openShared(setId, btn) {
    btn.disabled = true;
    try {
      const r = (await auth.rest(`shared_sets?id=eq.${encodeURIComponent(setId)}&select=*`, { failed: "Couldn't open the shared study set." }))?.[0];
      if (!r) throw new Error("This study set isn't shared any more.");
      const id = await library.add({ title: r.title, text: r.doc_text, pages: r.pages, set: r.study });
      toast("Added to My courses", "📚");
      await openSaved(id, btn);
    } catch (e) {
      toast(e.message, "⚠️");
      btn.disabled = false;
    }
  },
  async askAI({ title, text, question }) {
    let res;
    try {
      res = await auth.authFetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "room", title, text, messages: [{ role: "user", content: question }] }),
      });
    } catch {
      throw new Error("Couldn't reach the server. Check your internet connection.");
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (handleAuthError(body)) throw new Error("Please sign in to ask Study Buddy. It's free.");
      throw new Error(body.error || "That didn't work this time. Please try again in a moment.");
    }
    const answer = await res.text();
    renderAccount();
    return answer;
  },
});
/** Opens class chat; with a course code (e.g. from a study set's title), straight into that course's room. */
function openRooms(code) {
  if ($("view-rooms").hidden) beforeRooms = !$("view-study").hidden ? "study" : "upload";
  localStorage.setItem("sb-chat-seen", "1");
  $("chat-new").hidden = true;
  $("bn-chat-new").hidden = true;
  show("rooms");
  ready.then(() => roomsPage.show(typeof code === "string" ? code : undefined));
}
$("discuss-btn").addEventListener("click", () => openRooms(normCode((state?.title || "").match(/^[A-Za-z]{2,5}\s*-?\s*\d{3}[A-Za-z]?\b/)?.[0])));
// Let people know class chat exists: a NEW tag on its button until they open it, and one notice.
if (!localStorage.getItem("sb-chat-seen")) {
  $("chat-new").hidden = false;
  $("bn-chat-new").hidden = false;
  if (location.hash !== "#rooms" && location.hash !== "#prep" && location.hash !== "#scholarships" && !location.hash.startsWith("#c=")) setTimeout(() => toast("New: everything is now in clear sections. Class chat, study rooms and battles are in 👥 Study Together.", "🆕"), 2500);
}

/* ---------------- the section pages: Home, Practice, Study Together, Achievements, My Planner ---------------- */
var checkinEl = $("checkin"); // eslint-disable-line no-var -- the mood check-in, shown inside Home
const dueOfRow = (r) => {
  if (!r.total) return 0;
  const c = srs.dueCount(r.total, r.srs || srs.fromMastered(r.mastered || []));
  return c.due + c.fresh;
};
const dueHere = () => {
  const total = state?.set?.flashcards?.length || 0;
  if (!total) return 0;
  const c = srs.dueCount(total, state.srs || {});
  return c.due + c.fresh;
};
var hub = new Hub($("view-hub"), { // eslint-disable-line no-var -- markNav() reads it
  getState: () => state,
  streak: () => getStreak(),
  checkin: checkinEl,
  signedIn: () => Boolean(auth.user()),
  listSets: async () => (library.available() ? library.list() : []),
  openSet: (id, btn, tab) => (id === state?.id ? openSection(sectionOfTab(tab || "tab-summary"), tab) : openSaved(id, btn, tab)),
  go: (sec, tab) => go(sec, tab),
  cgpaCourses: () => { try { return JSON.parse(localStorage.getItem("sb-cgpa"))?.courses || []; } catch { return []; } },
  dueHere,
  async dueAcross() {
    const here = { due: dueHere(), top: state?.set ? { id: state.id || null, title: state.title } : null };
    if (!library.available()) return here.due ? here : { due: 0, top: null };
    const rows = (await library.list()).map((r) => (r.id === state?.id ? { r, n: here.due } : { r, n: dueOfRow(r) }));
    if (state?.set && !rows.some((x) => x.r.id === state.id)) rows.push({ r: { id: null, title: state.title }, n: here.due });
    const top = rows.filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
    return { due: rows.reduce((a, x) => a + x.n, 0), top: top ? { id: top.r.id, title: top.r.title } : null };
  },
  userName: async () => (auth.user() ? (await auth.rest(`chat_names?user_id=eq.${encodeURIComponent(auth.userId())}&select=name`))?.[0]?.name || "" : ""),
  addNotes: () => go("courses"),
  sample: () => $("sample").click(),
  openPrep: () => openPrep(),
  openBattles: (tab) => battles.open(tab),
  openRooms: () => openRooms(),
  openStudyRoom: () => openStudyRoom(),
  openCgpa: (tab) => { cgpaPage.d.tab = tab; cgpaPage.save(); openCgpa(); },
  openScholar: () => openScholar(),
});
addEventListener("sb-xp", () => { if (hub.at === "home" || hub.at === "achieve") hub.refresh(); });

/* ---------------- start ---------------- */
try { state = JSON.parse(localStorage.getItem(STORE)); } catch { state = null; }
watchMath($("view-study")); // shows x², fractions and roots as real math everywhere in the study screen
const challengeId = location.hash.match(/^#c=([0-9a-f-]{36})$/i)?.[1];
const invited = Boolean(battleCode() || roomCode());
if (challengeId) openChallenge(challengeId); // a friend's quiz challenge link
else if (roomCode()) openRoomLink(); // a friend's study room invitation
else if (battleCode()) openBattleLink(); // a friend's live battle invitation
else if (location.hash === "#lecturer") openLecturer(); // the home page's "For lecturers" link
else if (location.hash === "#progress") openProgress(); // the installed app's shortcut
else if (location.hash === "#cgpa") openCgpa(); // the home page's guide and the installed app's shortcut
else if (location.hash === "#rooms") openRooms(); // the installed app's shortcut
else if (location.hash === "#prep") openPrep(); // the home page's "Exam prep" links
else if (location.hash === "#scholarships") openScholar(); // the home page's "Scholarships" links
else go("home"); // Home: welcome, today's goals and "Continue studying"

/* ---------------- Buddy, the study partner ---------------- */
function buddyInfo() {
  const s = getStreak();
  const total = state?.set?.flashcards?.length || 0;
  const { due = 0, fresh = 0 } = total ? srs.dueCount(total, state.srs || {}) : {};
  return {
    hasSet: Boolean(state?.set),
    streak: s.count,
    studiedToday: s.last === new Date().toLocaleDateString("en-CA"),
    due: due + fresh,
    examIn: state?.plan?.examDate ? plans.daysBetween(plans.dayKey(), state.plan.examDate) : null,
  };
}
buddy.mount();
buddy.onCelebrate = () => confetti();
buddy.onTap = () => buddy.tip(buddyInfo());
buddy.onAction = (what) => {
  if (!state?.set) return show("upload");
  if ($("view-study").hidden) openStudy();
  selectTab(what === "quiz" ? "tab-quiz" : "tab-cards");
};

/* ---------------- daily check-in: how are you feeling about studying today? ---------------- */
const checkin = {
  timer: null,
  info() {
    const b = buddyInfo();
    const weak = tutor.forPrompt(tutor.load())[0]?.topic || "";
    return { ...b, weak };
  },
  render() {
    const box = checkinEl;
    const m = mood.todayMood();
    if (!m && mood.askedToday()) { box.hidden = true; return; }
    box.hidden = false;
    if (!m) return this.renderAsk(box);
    if (mood.load().hidden === mood.load().day) { box.hidden = true; return; }
    this.renderPlan(box, m);
  },
  renderAsk(box) {
    const choices = mood.MOODS.map((x) => {
      const b = el("button", { type: "button", className: `ci-mood ci-${x.id}`, textContent: x.label });
      b.addEventListener("click", () => this.pick(x.id));
      return b;
    });
    const skip = el("button", { type: "button", className: "ci-link", textContent: "Skip for today" });
    skip.addEventListener("click", () => { mood.skip(); this.render(); });
    box.replaceChildren(
      el("p", { className: "ci-kicker", textContent: "Daily check-in" }),
      el("h2", { id: "ci-q", textContent: "How are you feeling about studying today?" }),
      el("div", { className: "ci-moods" }, ...choices),
      skip,
    );
  },
  renderPlan(box, m) {
    const p = mood.plan(m, this.info());
    const label = mood.MOODS.find((x) => x.id === m).short;
    const steps = p.steps.map((st, i) => {
      const b = el("button", { type: "button", className: "ci-step" }, el("span", { className: "ci-n", textContent: String(i + 1) }), el("span", { textContent: st.label }));
      b.addEventListener("click", () => this.go(st.go));
      return b;
    });
    const change = el("button", { type: "button", className: "ci-link", textContent: "Change how I feel" });
    change.addEventListener("click", () => { clearInterval(this.timer); this.timer = null; this.renderAsk(box); });
    const close = el("button", { type: "button", className: "ci-x", textContent: "×" });
    close.setAttribute("aria-label", "Hide today's session");
    close.addEventListener("click", () => { const d = mood.load(); d.hidden = d.day; localStorage.setItem(mood.KEY, JSON.stringify(d)); box.hidden = true; });
    const timer = el("button", { type: "button", className: "ci-timer", textContent: `Start a ${p.minutes}-minute timer` });
    timer.onclick = () => this.startTimer(timer, p.minutes);
    box.replaceChildren(
      close,
      el("p", { className: "ci-kicker", textContent: `Today: ${label} · about ${p.minutes} minutes` }),
      el("h2", { textContent: p.title }),
      el("p", { className: "ci-note", textContent: p.note }),
      el("div", { className: "ci-steps" }, ...steps),
      el("div", { className: "ci-foot" }, timer, change),
    );
  },
  pick(m) {
    mood.setMood(m);
    const p = mood.plan(m, this.info());
    this.render();
    buddy.say(p.amara.text, { mood: p.amara.face, ms: 10000, force: false });
  },
  go(where) {
    if (where === "upload") return show("upload");
    if (!state?.set) return show("upload");
    if ($("view-study").hidden) openStudy();
    if (where.startsWith("tutor:")) {
      const [style, question] = where.slice(6).split("|");
      if (tutor.STYLES.some((x) => x.id === style)) setStyle(style);
      selectTab("tab-chat");
      if (question) { ask.value = question; ask.dispatchEvent(new Event("input")); ask.focus(); }
      return;
    }
    selectTab(`tab-${where}`);
    $("view-study").scrollIntoView({ block: "start" });
  },
  startTimer(btn, minutes) {
    clearInterval(this.timer);
    const end = Date.now() + minutes * 60000;
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
      btn.textContent = `${mm}:${String(ss).padStart(2, "0")} left · Stop`;
      if (!left) {
        clearInterval(this.timer); this.timer = null;
        btn.textContent = "Session done ✓";
        btn.disabled = true;
        const m = mood.todayMood();
        buddy.say(m === "tired" || m === "stressed" ? "Time's up. That's a real session done. Now go and rest, you've earned it." : "Time's up! Great focus. Take a short break before you do more.", { mood: "cheer", force: true, ms: 9000 });
      }
    };
    btn.onclick = () => { clearInterval(this.timer); this.timer = null; btn.textContent = `Start a ${minutes}-minute timer`; btn.onclick = () => this.startTimer(btn, minutes); };
    tick();
    this.timer = setInterval(tick, 1000);
  },
};
checkin.render();
addEventListener("sb-study-open", () => checkin.render());
if (!challengeId && !invited) setTimeout(() => (mood.askedToday() ? buddy.welcome(buddyInfo()) : buddy.checkIn()), 1400);
