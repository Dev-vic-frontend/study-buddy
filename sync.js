// Keeps Exam prep, saved scholarships, the CGPA calculator, the study streak, tutor memory and XP in the
// student's account (table user_progress, see supabase/progress.sql), so they follow
// the student to any phone they sign in on.
//
// Each page still saves to localStorage as before. This module notices those saves,
// stamps when each one changed, and sends the newest copy to the account a moment later.
// - Normal use: for each kind of data, the most recent change wins.
// - The first time a phone syncs with an account, its data is merged with the account's,
//   so nothing made before signing in is lost.
// - If a different person signs in on the same phone, the previous person's data is
//   replaced by the new person's, never mixed into their account.
import * as auth from "./auth.js";
import { merge as mergeTutor } from "./tutor.js";
import { merge as mergeXp } from "./xp.js";

export const KEYS = ["sb-prep", "sb-scholar", "sb-cgpa", "sb-streak", "sb-tutor", "sb-xp"];
const AT = "sb-sync-at"; // { key: time it last changed }
const OWNER = "sb-sync-owner"; // the account this phone's data belongs to

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// The database stores object keys in its own order, so compare with the keys sorted.
const canon = (v) => (Array.isArray(v) ? v.map(canon)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v ?? null);
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/* ---------- merging (used the first time a phone joins an account) ---------- */

const blankCgpa = (d) => !d?.courses?.some((c) => c.name || c.title || c.grade) && !d?.prevCgpa;

/** Merges two copies of one kind of data. a and b are the two copies, aAt and bAt when each changed. */
export function mergeKey(key, a, b, aAt = 0, bAt = 0) {
  if (a == null) return b ?? null;
  if (b == null) return a;
  const [newer, older] = aAt >= bAt ? [a, b] : [b, a];
  if (key === "sb-prep") {
    const settings = newer.exam ? newer : older;
    const seen = new Set();
    const hist = [...(newer.hist || []), ...(older.hist || [])]
      .filter((h) => { const id = `${h.at}|${h.title}`; return !seen.has(id) && seen.add(id); })
      .sort((x, y) => y.at - x.at).slice(0, 60);
    return { ...settings, hist, days: { ...(older.days || {}), ...(newer.days || {}) } };
  }
  if (key === "sb-scholar") return { ...newer, saved: { ...(older.saved || {}), ...(newer.saved || {}) } };
  if (key === "sb-tutor") return mergeTutor(newer, older);
  if (key === "sb-xp") return mergeXp(a, b);
  if (key === "sb-cgpa") return blankCgpa(newer) && !blankCgpa(older) ? older : newer;
  if (key === "sb-streak") {
    if ((a.last || "") !== (b.last || "")) return (a.last || "") > (b.last || "") ? a : b;
    return (a.count || 0) >= (b.count || 0) ? a : b;
  }
  return newer;
}

/**
 * Works out the copy to keep for every key.
 * local/remote: { key: value }, localAt/remoteAt: { key: time }.
 * mode: "first" (merge), "other" (another person's data is on this phone: take the account's), or "normal".
 */
export function plan(local, remote, localAt, remoteAt, mode, now = Date.now()) {
  const data = {}, at = {};
  for (const k of KEYS) {
    const l = local[k] ?? null, r = remote[k] ?? null, la = localAt[k] || 0, ra = remoteAt[k] || 0;
    if (mode === "other") { data[k] = r; at[k] = ra; }
    else if (mode === "first") { data[k] = mergeKey(k, l, r, la, ra); at[k] = same(data[k], r) ? ra : now; }
    else if (la > ra || r == null) { data[k] = l; at[k] = la; }
    else { data[k] = r; at[k] = ra; }
  }
  return { data, at };
}

/* ---------- syncing ---------- */

let quiet = false; // true while this module writes, so its own writes aren't stamped as changes
let timer = null;
let running = null;
let again = false;
let lastPull = 0;

function writeLocal(k, v) {
  quiet = true;
  try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }
  catch { /* storage full */ }
  finally { quiet = false; }
}

/** Pulls the account's copy, merges, saves on this phone and sends back what changed. */
export function syncNow() {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await syncOnce(); } while (again);
    } catch (e) {
      console.warn("progress sync:", e.message);
    } finally { running = null; }
  })();
  return running;
}

async function syncOnce() {
  const uid = auth.user() && auth.userId();
  if (!uid) return;
  const opts = { offline: "offline", failed: "Couldn't sync your progress." };
  const rows = await auth.rest("user_progress?select=data", opts);
  lastPull = Date.now();
  const remoteAll = rows?.[0]?.data || {};
  const remoteAt = remoteAll._at || {};
  const owner = localStorage.getItem(OWNER);
  const mode = owner === uid ? "normal" : owner ? "other" : "first";
  const local = Object.fromEntries(KEYS.map((k) => [k, read(k)]));
  const { data, at } = plan(local, remoteAll, read(AT) || {}, remoteAt, mode);

  const changed = KEYS.filter((k) => !same(data[k], local[k]));
  for (const k of changed) writeLocal(k, data[k]);
  writeLocal(AT, at);
  writeLocal(OWNER, uid);
  if (changed.length) dispatchEvent(new CustomEvent("sb-synced", { detail: changed }));

  if (KEYS.some((k) => !same(data[k], remoteAll[k]))) {
    await auth.rest("user_progress?on_conflict=user_id", {
      ...opts, method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { data: { ...Object.fromEntries(KEYS.filter((k) => data[k] != null).map((k) => [k, data[k]])), _at: at } },
    });
  }
}

/** Sends changes a moment after the last save, so a burst of saves goes as one. */
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(syncNow, 2500);
}

/**
 * Starts watching saves. Call once, before the pages save anything.
 * The pages keep calling localStorage.setItem as before; saves to the synced keys
 * are stamped with the time and sent to the account.
 */
export function start() {
  const raw = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    raw.call(this, k, v);
    if (this === localStorage && !quiet && KEYS.includes(k)) {
      quiet = true;
      try { raw.call(this, AT, JSON.stringify({ ...(read(AT) || {}), [k]: Date.now() })); } catch { /* full */ } finally { quiet = false; }
      if (auth.user()) schedule();
    }
  };
  // Coming back to the app: fetch changes made on another phone (at most every 30 seconds).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && auth.user() && Date.now() - lastPull > 30_000) syncNow();
    if (document.visibilityState === "hidden" && timer) { clearTimeout(timer); timer = null; syncNow(); }
  });
  addEventListener("online", () => { if (auth.user()) syncNow(); });
}

/** One line for the pages: where their data is kept. */
export const note = () => auth.user()
  ? "☁️ Saved to your account, so it's on any phone you sign in on."
  : "💾 Saved on this phone only. Sign in to keep it on any phone.";
