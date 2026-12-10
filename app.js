import { renderMarkdown } from "./markdown.js";
import { watchMath, renderMath } from "./math.js";
import { confetti, toast, getStreak, markStudied } from "./fun.js";
import * as auth from "./auth.js";
import * as library from "./library.js";
import { VideoLesson } from "./video.js";
import * as voice from "./voice.js";
import * as scan from "./scan.js";
import * as srs from "./srs.js";
import { ExamMode } from "./exam.js";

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
  if (view !== "study") video?.pause();
  for (const v of ["upload", "work", "study"]) $(`view-${v}`).hidden = v !== view;
  window.scrollTo({ top: 0 });
  if (view === "upload") renderLibrary();
}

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
    toast("Saved to My study sets", "💾");
  } catch (e) {
    toast(e.message, "⚠️");
  } finally {
    if (savingNow === s) savingNow = null;
  }
}

/* ---------------- My study sets ---------------- */
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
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
  listEl.replaceChildren(...withDue.map(({ r, n }) => {
    const openBtn = el("button", { type: "button", className: "lib-open" },
      el("span", { className: "lib-ico", textContent: "📄", ariaHidden: "true" }),
      el("span", { className: "lib-txt" },
        el("b", { textContent: r.title }),
        el("small", { textContent: [`${r.pages} page${r.pages === 1 ? "" : "s"}`, whenText(r.updated_at), r.quick ? "⚡ quick version" : null].filter(Boolean).join(" · ") })),
      n ? el("span", { className: "lib-due", textContent: `🃏 ${n} due`, title: `${n} flashcard${n === 1 ? "" : "s"} to review today` }) : "");
    openBtn.addEventListener("click", () => openSaved(r.id, openBtn));
    const del = el("button", { type: "button", className: "lib-del", textContent: "Delete", title: `Delete "${r.title}"` });
    del.addEventListener("click", async () => {
      if (!confirm(`Delete "${r.title}" from My study sets? This can't be undone.`)) return;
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
    return el("li", { className: "lib-item" }, openBtn, del);
  }));
}

async function openSaved(id, btn, tab) {
  btn.disabled = true;
  try {
    state = await library.open(id);
    save();
    openStudy();
    if (tab) selectTab(tab);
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
const ready = fetch("/api/status").then((r) => r.json()).then(async (s) => {
  $("demo-banner").hidden = !s.demo;
  limits = s.limits || null;
  version = s.version || null;
  auth.configure(s.auth);
  const link = s.auth ? auth.takeLinkSession() : null;
  if (link === "recovery") openAuth("newpw");
  else if (link === "signin") toast("You're signed in. Happy studying!", "👋");
  else if (link?.error) openAuth("signin", link.error);
  else if (s.auth) await checkSignIn();
  renderAccount();
  if (!$("view-upload").hidden) renderLibrary();
  saveToLibrary(); // a set made before this update, or before signing in
}).catch(() => {});

const needsSignIn = () => auth.enabled() && !auth.user();

async function renderAccount() {
  const btn = $("account-btn");
  btn.hidden = !auth.enabled();
  const u = auth.user();
  btn.textContent = u ? "Sign out" : "Sign in";
  btn.title = u ? `Signed in as ${u.email}` : "";
  const chip = $("quota");
  chip.hidden = true;
  if (!u) return;
  const q = await auth.usage();
  if (!q) return;
  const studyLimit = limits?.study ?? q.study_limit;
  const chatLimit = limits?.chat ?? q.chat_limit;
  const left = Math.max(0, studyLimit - q.studies);
  chip.textContent = `📄 ${left} of ${studyLimit} study sets left today`;
  chip.title = `Tutor questions left today: ${Math.max(0, chatLimit - q.chats)} of ${chatLimit}`;
  chip.hidden = false;
}
auth.onChange(() => {
  renderAccount();
  if (!$("view-upload").hidden) renderLibrary();
  if (auth.user()) saveToLibrary();
});

$("account-btn").addEventListener("click", async () => {
  if (!auth.user()) return openAuth("signin");
  if (!confirm(`Sign out of ${auth.user().email}?`)) return;
  await auth.signOut();
  // Your study sets stay in your account; don't leave one open on a shared computer.
  if (state?.id) { state = null; localStorage.removeItem(STORE); show("upload"); }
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
  $("auth-sub").textContent = why || "Free account: 5 AI study sets and 30 tutor questions every day.";
  if (!dlg.open) dlg.showModal();
  if (MODES[m].seg) renderGoogleButton();
  (m === "newpw" ? $("auth-pw") : $("auth-email")).focus();
}
$("auth-close").addEventListener("click", () => dlg.close());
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
          toast("You're signed in. Happy studying!", "👋");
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
      toast("You're signed in. Happy studying!", "👋");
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
$("new-doc").addEventListener("click", () => {
  // A set saved to the account isn't lost, so no need to ask.
  if (!state?.id && !confirm("Start with a new PDF? Your current study set will be cleared.")) return;
  state = null;
  localStorage.removeItem(STORE);
  $("file").value = "";
  $("photos").value = "";
  show("upload");
});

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
  if (pdfs.length > 1) return uploadError("Please choose one PDF at a time.");
  if (files.some((f) => f.size > MAX_BYTES)) return uploadError("That file is bigger than 50 MB. Try splitting it into smaller parts.");
  if (photos.length) photos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const file = pdfs[0];
  const title = file
    ? file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Untitled"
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
        throw new Error(set.error || "Something went wrong. Please try again.");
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

  state = { title, text: doc.text, pages: doc.pages, truncatedAt: doc.truncatedAt, set, chat: [], ...(preset ? { sample: true } : {}) };
  save();
  openStudy();
  saveToLibrary();
}

/* ---------------- study view ---------------- */
function openStudy() {
  const { title, pages, truncatedAt, set } = state;
  state.mastered ??= [];
  state.best ??= null;
  $("doc-title").textContent = title;
  $("doc-meta").replaceChildren(...[
    `📄 ${pages} page${pages === 1 ? "" : "s"}`,
    truncatedAt ? `✂️ first ${truncatedAt} used` : null,
    `🃏 ${set.flashcards.length} flashcards`,
    `✅ ${set.quiz.length} questions`,
    set.demo ? "🧪 demo mode" : null,
    set.backup ? "⚡ quick version" : null,
  ].filter(Boolean).map((t) => el("span", { className: "chip-sm", textContent: t })));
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
  video.load(title, set.summary);
  cards.start(set.flashcards);
  quiz.start(set.quiz);
  exam.load();
  chat.restore();
  selectTab("tab-summary");
  show("study");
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
    throw new Error(set.error || "Something went wrong.");
  }
  if (set.backup || set.limited) return null;
  return set;
}
function useAISet(set) {
  autoRetry.stop();
  state = { ...state, set, mastered: [], best: null, srs: {}, exams: [] };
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
const video = new VideoLesson($("video"), { onFinish: () => studied() });

/* tabs (with arrow-key support) */
const tabs = [...document.querySelectorAll(".tab")];
function selectTab(id) {
  if (id !== "tab-video") video.pause();
  if (id !== "tab-chat") { voice.stopSpeaking(); mic.cancel(); }
  for (const t of tabs) {
    const on = t.id === id;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
  }
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => selectTab(t.id));
  t.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    selectTab(next.id);
    next.focus();
  });
});

/* summary */
function renderSummary(s) {
  $("overview").textContent = s.overview;
  const chs = s.chapters || [];
  $("chapters-card").hidden = !chs.length;
  $("ch-toc").replaceChildren(...chs.map((c, i) => {
    const a = el("a", { href: `#ch-${i}`, textContent: c.title });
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
      el("summary", {}, el("span", { className: "ch-num", textContent: String(i + 1) }), el("span", { className: "ch-title", textContent: c.title })),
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

/* ---------------- download the summary as a PDF ----------------
   Builds a clean, printable copy of the whole summary (all chapters open, real math) in a hidden
   frame and opens the browser's print window, where "Save as PDF" saves it as a PDF file. */
const PDF_CSS = `
  @page { size: A4; margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  body { font: 11.5pt/1.55 "Segoe UI", Roboto, Arial, sans-serif; color: #1a1a2e; margin: 0; }
  header { border-bottom: 3px solid #8b5cf6; padding-bottom: 8px; margin-bottom: 18px; }
  header h1 { font-size: 22pt; margin: 0 0 4px; }
  header p { margin: 0; color: #666; font-size: 9.5pt; }
  h2 { font-size: 14pt; color: #6d28d9; margin: 22px 0 8px; break-after: avoid; }
  h3 { font-size: 12.5pt; margin: 18px 0 6px; break-after: avoid; }
  p { margin: 0 0 8px; }
  ul, ol { margin: 0 0 10px; padding-left: 22px; }
  li { margin-bottom: 4px; }
  .toc li { margin-bottom: 2px; }
  .worked { border: 1px solid #ddd6fe; background: #f5f3ff; border-radius: 8px; padding: 10px 12px; margin: 10px 0; break-inside: avoid; }
  .worked-tag { font-weight: 700; color: #6d28d9; margin-bottom: 4px; }
  .formula { border-bottom: 1px solid #eee; padding: 8px 0; break-inside: avoid; }
  .formula-name { font-weight: 700; }
  .formula-meaning { color: #555; font-size: 10pt; }
  dt { font-weight: 700; margin-top: 8px; }
  dd { margin: 0 0 4px; }
  .math-block, .katex-display { margin: 6px 0; overflow: visible; }
  footer { margin-top: 26px; padding-top: 8px; border-top: 1px solid #eee; color: #888; font-size: 9pt; text-align: center; }
`;

async function downloadSummaryPdf() {
  const btn = $("sum-pdf");
  btn.disabled = true;
  try {
    const panel = $("p-summary");
    await renderMath(panel); // make sure every formula is drawn before copying
    const title = state.title || "Study summary";
    const part = (id) => $(id).cloneNode(true);
    const section = (heading, node) => `<h2>${heading}</h2>${node.outerHTML}`;
    let body = section("In a nutshell", part("overview"));

    const chs = [...document.querySelectorAll("#chapters details.chapter")];
    if (chs.length) {
      body += `<h2>Contents</h2><ol class="toc">${chs.map((d) => `<li>${d.querySelector(".ch-title").innerHTML}</li>`).join("")}</ol>`;
      body += "<h2>Chapter by chapter</h2>";
      body += chs.map((d, i) => `<h3>${i + 1}. ${d.querySelector(".ch-title").innerHTML}</h3>${d.querySelector(".ch-body").innerHTML}`).join("");
    }
    body += section("Key points", part("points"));
    if (!$("formulas-card").hidden) body += section("Formula sheet", part("formulas"));
    if (!$("terms-card").hidden) body += section("Key terms", part("terms"));

    const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${location.origin}/">
      <title>${esc(title)} - Summary</title>
      <link rel="stylesheet" href="vendor/katex/katex.min.css"><style>${PDF_CSS}</style></head>
      <body><header><h1>${esc(title)}</h1><p>Summary made with Study Buddy · ${date}</p></header>${body}
      <footer>Made with Study Buddy · ${esc(location.host)}</footer></body></html>`;

    document.getElementById("pdf-frame")?.remove();
    const frame = el("iframe", { id: "pdf-frame", title: "Summary PDF" });
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    // wait for the math fonts and styles, then open the print window ("Save as PDF")
    await new Promise((r) => (doc.readyState === "complete" ? r() : frame.addEventListener("load", r, { once: true })));
    await Promise.race([doc.fonts?.ready, new Promise((r) => setTimeout(r, 4000))]);
    const old = document.title;
    document.title = `${title} - Summary`; // some browsers name the PDF after the main page
    toast('In the window that opens, choose "Save as PDF" to download your summary.', "📄");
    frame.contentWindow.focus();
    frame.contentWindow.print();
    document.title = old;
  } catch {
    toast("Couldn't prepare the PDF. Please try again.", "⚠️");
  } finally {
    btn.disabled = false;
  }
}
$("sum-pdf").addEventListener("click", downloadSummaryPdf);

function syncChToggle() {
  const all = [...document.querySelectorAll("#chapters details")];
  $("ch-toggle").textContent = all.some((d) => d.open) ? "Close all" : "Open all";
}
$("ch-toggle").addEventListener("click", () => {
  const all = [...document.querySelectorAll("#chapters details")];
  const open = !all.some((d) => d.open);
  all.forEach((d) => { d.open = open; });
});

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
}
function studied() {
  const s = markStudied();
  if (!s) return;
  renderProgress();
  toast(s.count > 1 ? `${s.count}-day study streak! Keep it going.` : "Day 1 of your study streak. Nice start!", "🔥");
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
    if (this.done) confetti();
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
    if (full && (state.best == null || pct > state.best)) {
      const first = state.best == null;
      state.best = pct; save(); renderProgress();
      if (!first) toast(`New best score: ${pct}%!`, "🏆");
    }
    if (pct >= 80) confetti();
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
      el("div", { className: "hero-actions", style: "justify-content:center" }, ...(wrong.length ? [retry, retake] : [retake])),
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
const exam = new ExamMode($("exam"), {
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
    state.exams = [...(state.exams || []), attempt].slice(-20);
    if (state.best == null || attempt.score > state.best) state.best = attempt.score;
    save();
    renderProgress();
    renderAccount();
  },
});
document.addEventListener("keydown", (e) => {
  if (!$("p-exam").hidden && !$("view-study").hidden) exam.key(e);
});

/* ---------------- chat ---------------- */
const chat = {
  busy: false,
  restore() {
    $("msgs").replaceChildren($("chat-empty"));
    $("chat-empty").hidden = state.chat.length > 0;
    $("suggest").hidden = state.chat.length > 0;
    for (const m of state.chat) {
      const b = m.voice ? this.voiceBubble(null, m.seconds, m.content) : this.bubble(m.role, m.content);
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
        body: JSON.stringify({ title: state.title, text: state.text, messages: state.chat.slice(-40) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (handleAuthError(body)) throw new Error("Please sign in to ask the AI tutor. It's free.");
        throw new Error(body.error || "Something went wrong.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        bot.innerHTML = renderMarkdown(answer);
        $("msgs").scrollTop = $("msgs").scrollHeight;
      }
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
    state.chat.push({ role: "assistant", content: answer || "…" });
    this.listenButton(bot, answer);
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
        body: JSON.stringify({ title: state.title, audio, mimeType: "audio/wav" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (handleAuthError(body)) throw new Error("Please sign in to send voice notes to the AI tutor. It's free.");
        throw new Error(body.error || "Something went wrong.");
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

/* ---------------- start ---------------- */
try { state = JSON.parse(localStorage.getItem(STORE)); } catch { state = null; }
watchMath($("view-study")); // shows x², fractions and roots as real math everywhere in the study screen
if (state?.set) openStudy(); else show("upload");
