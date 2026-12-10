// "My study sets": saved to the student's account in Supabase, so they're there on any device.
import * as auth from "./auth.js";
import * as offline from "./offline.js";

const LIST_FIELDS = "id,title,pages,updated_at,quick:study->backup,srs:progress->srs,total:progress->total,mastered:progress->mastered,exam_date:progress->plan->>examDate,files:progress->files";

export const available = () => auth.enabled() && Boolean(auth.user());

/* ---------- copies on this device, for studying offline ----------
   Every set opened here is kept on the device (the newest KEEP of them). Progress made offline
   is kept too, and sent to the account when the internet is back. */
const KEEP = 20;
const me = () => auth.user()?.email || "";
const setKey = (id) => `set:${me()}:${id}`;
const readJson = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };
const kept = () => readJson(`sb-kept:${me()}`, []); // ids, newest first
const unsent = () => readJson(`sb-unsent:${me()}`, []); // ids with progress not yet in the account
const markUnsent = (id, on) => writeJson(`sb-unsent:${me()}`, [...unsent().filter((x) => x !== id), ...(on ? [id] : [])]);

/** Keeps a copy of this set on the device. */
export async function keep(s) {
  if (!s?.id || !me()) return;
  const ids = [s.id, ...kept().filter((x) => x !== s.id)];
  writeJson(`sb-kept:${me()}`, ids.slice(0, KEEP));
  for (const old of ids.slice(KEEP)) { offline.del(setKey(old)); markUnsent(old, false); }
  await offline.set(setKey(s.id), JSON.parse(JSON.stringify(s))).catch(() => {});
}

/** Ids of the sets that open with no internet. */
export const keptIds = () => new Set(kept());

/** True when the last list came from the device because the internet was off. */
export let fromDevice = false;

/** A list from the account; offline, the last one seen, with the device's newer progress. */
async function cachedList(name, path) {
  const key = `sb-${name}:${me()}`;
  try {
    const rows = (await auth.rest(path)) || [];
    writeJson(key, rows);
    fromDevice = false;
    return withLocalProgress(rows);
  } catch (e) {
    const rows = readJson(key, null);
    if (!rows || navigator.onLine !== false && !/internet/.test(e.message)) throw e;
    fromDevice = true;
    return withLocalProgress(rows);
  }
}

async function withLocalProgress(rows) {
  const waiting = unsent();
  if (!waiting.length) return rows;
  return Promise.all(rows.map(async (r) => {
    if (!waiting.includes(r.id)) return r;
    const s = await offline.get(setKey(r.id));
    return s ? { ...r, srs: s.srs ?? r.srs, mastered: s.mastered ?? r.mastered, exams: s.exams ?? r.exams } : r;
  }));
}

export const list = () => cachedList("list", `study_sets?select=${LIST_FIELDS}&order=updated_at.desc&limit=100`);

/** Everything the progress page needs, for every saved set. */
export const progressList = () => cachedList("progress", "study_sets?select=id,title,updated_at,total:progress->total,srs:progress->srs,mastered:progress->mastered,exams:progress->exams,best:progress->best,exam_date:progress->plan->>examDate&order=updated_at.desc&limit=100");

export async function open(id) {
  const local = await offline.get(setKey(id));
  if (local && unsent().includes(id)) { // studied offline: the device has the newest progress
    sendUnsent();
    return local;
  }
  let rows;
  try {
    rows = await auth.rest(`study_sets?id=eq.${encodeURIComponent(id)}&select=*`);
  } catch (e) {
    if (local) return local;
    if (navigator.onLine === false || /internet/.test(e.message)) throw new Error("You're offline, and this study set hasn't been opened on this device before. Open it once with internet to study it offline.");
    throw e;
  }
  const r = rows?.[0];
  if (!r) throw new Error("This study set isn't there any more.");
  const p = r.progress || {};
  const s = {
    id: r.id, title: r.title, text: r.doc_text, pages: r.pages, truncatedAt: r.truncated_at,
    set: r.study, chat: p.chat || [], mastered: p.mastered || [], best: p.best ?? null,
    ...(p.srs ? { srs: p.srs } : {}), exams: p.exams || [], plan: p.plan || null, papers: p.papers || [], ...(p.files ? { files: p.files } : {}),
  };
  keep(s);
  return s;
}

const progressOf = (s) => ({
  chat: s.chat || [], mastered: s.mastered || [], best: s.best ?? null,
  srs: s.srs || null, total: s.set?.flashcards?.length || 0, exams: (s.exams || []).slice(-20),
  plan: s.plan || null, files: s.files || null, papers: (s.papers || []).slice(0, 6),
});

/** Saves a new study set and returns its id. */
export async function add(s) {
  const rows = await auth.rest("study_sets?select=id", {
    method: "POST",
    prefer: "return=representation",
    body: {
      title: (s.title || "Untitled").slice(0, 300), pages: s.pages || 0, truncated_at: s.truncatedAt || null,
      doc_text: s.text, study: s.set, progress: progressOf(s),
    },
  });
  const id = rows?.[0]?.id;
  if (id) keep({ ...s, id });
  return id;
}

/** Saves progress to the account. Offline, it's kept on the device and sent later. */
export async function saveProgress(s) {
  await keep(s);
  try {
    await auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, { method: "PATCH", body: { progress: progressOf(s) } });
    markUnsent(s.id, false);
  } catch (e) {
    markUnsent(s.id, true);
    throw e;
  }
}

/** Sends progress made offline to the account. */
let sending = null;
export function sendUnsent() {
  if (!available() || !unsent().length || navigator.onLine === false) return Promise.resolve();
  sending ||= (async () => {
    for (const id of unsent()) {
      const s = await offline.get(setKey(id));
      if (!s) { markUnsent(id, false); continue; }
      await auth.rest(`study_sets?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: { progress: progressOf(s) } });
      markUnsent(id, false);
    }
  })().catch(() => {}).finally(() => { sending = null; });
  return sending;
}

/** Removes this person's copies from the device (on sign-out). */
export async function forgetDevice() {
  const who = me();
  for (const id of kept()) await offline.del(setKey(id));
  for (const k of ["kept", "unsent", "list", "progress"]) localStorage.removeItem(`sb-${k}:${who}`);
}

export const replaceSet = (s) => auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, { method: "PATCH", body: { study: s.set, progress: progressOf(s) } }).then((r) => { keep(s); return r; });

/** A course got more files: its text, pages and study set all change. */
export const replaceDoc = (s) => auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, {
  method: "PATCH",
  body: { title: (s.title || "Untitled").slice(0, 300), pages: s.pages || 0, truncated_at: null, doc_text: s.text, study: s.set, progress: progressOf(s) },
}).then((r) => { keep(s); return r; });

export async function remove(id) {
  await auth.rest(`study_sets?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  await offline.del(setKey(id));
  writeJson(`sb-kept:${me()}`, kept().filter((x) => x !== id));
  markUnsent(id, false);
}
