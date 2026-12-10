// Sign-in with Supabase Auth (email + password), using its REST API directly.
// The session is kept in localStorage and refreshed before it expires.

const KEY = "sb-auth";
let cfg = null; // { url, key } from /api/status, or null when sign-in is off
let session = load();
const listeners = new Set();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
function store(s) {
  session = s;
  if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn(user()));
}
function fromResponse(d) {
  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
    email: d.user?.email || "",
  };
}

export function configure(auth) { cfg = auth; }
export const enabled = () => Boolean(cfg);
export const user = () => (session ? { email: session.email } : null);
export const onChange = (fn) => listeners.add(fn);

async function call(path, body, token) {
  let res;
  try {
    res = await fetch(`${cfg.url}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach the sign-in service. Check your internet connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendly(data));
  return data;
}

function friendly(d) {
  const msg = d.msg || d.message || d.error_description || d.error || "";
  if (/invalid login credentials/i.test(msg)) return "That email and password don't match. Check them and try again.";
  if (/already registered|already exists/i.test(msg)) return "There's already an account with this email. Sign in instead.";
  if (/password.*(at least|short|characters)/i.test(msg)) return "Please use a password of at least 8 characters.";
  if (/weak/i.test(msg)) return "That password is too easy to guess. Try a longer one.";
  if (/email.*invalid|invalid.*email/i.test(msg)) return "That doesn't look like a valid email address.";
  if (/rate limit|too many/i.test(msg)) return "Too many tries. Please wait a few minutes and try again.";
  if (/not confirmed/i.test(msg)) return "Please confirm your email first. Check your inbox.";
  return msg || "Something went wrong. Please try again.";
}

export async function signIn(email, password) {
  store(fromResponse(await call("token?grant_type=password", { email, password })));
}

/** Returns true when signed in straight away, false when the user must confirm their email first. */
export async function signUp(email, password) {
  const d = await call("signup", { email, password });
  if (d.access_token) { store(fromResponse(d)); return true; }
  return false;
}

export async function sendReset(email) {
  await call("recover", { email, redirect_to: `${location.origin}/app.html` });
}

export async function setNewPassword(password) {
  const token = await getToken();
  if (!token) throw new Error("This reset link has expired. Ask for a new one.");
  const res = await fetch(`${cfg.url}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(friendly(await res.json().catch(() => ({}))));
}

export async function signOut() {
  const token = session?.access_token;
  store(null);
  if (token && cfg) call("logout", {}, token).catch(() => {});
}

/** A valid access token, refreshed if it's about to expire; null if signed out. */
export async function getToken() {
  if (!session || !cfg) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  try {
    const d = await call("token?grant_type=refresh_token", { refresh_token: session.refresh_token });
    store({ ...fromResponse(d), email: d.user?.email || session.email });
    return session.access_token;
  } catch {
    store(null);
    return null;
  }
}

/** fetch() with the user's sign-in token attached. */
export async function authFetch(url, opts = {}) {
  const token = await getToken();
  return fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
}

/** Today's usage, read straight from the database (only the user's own row is visible). */
export async function usage() {
  const token = await getToken();
  if (!token) return null;
  const res = await fetch(`${cfg.url}/rest/v1/rpc/quota_check`, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "study" }),
  }).catch(() => null);
  return res?.ok ? res.json() : null;
}

export const googleClientId = () => cfg?.google || null;

/**
 * Makes a one-time random value for Google sign-in. Google gets its SHA-256 hash inside the
 * ID token; Supabase gets the raw value and checks they match, so a token can't be replayed.
 */
export async function makeNonce() {
  const raw = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return { raw, hashed: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

/** Signs in with the ID token from Google's own sign-in button (no client secret needed). */
export async function signInWithGoogleToken(idToken, rawNonce) {
  store(fromResponse(await call("token?grant_type=id_token", { provider: "google", id_token: idToken, nonce: rawNonce })));
}

/**
 * Handles the session Supabase puts in the address after Google sign-in or a password-reset
 * email (#access_token=…). Returns "recovery", "signin", { error } or null if there was none.
 */
export function takeLinkSession() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get("error")) {
    history.replaceState(null, "", location.pathname);
    return { error: (p.get("error_description") || "Sign-in didn't work. Please try again.").replace(/\+/g, " ") };
  }
  if (!p.get("access_token")) return null;
  history.replaceState(null, "", location.pathname);
  store({
    access_token: p.get("access_token"),
    refresh_token: p.get("refresh_token"),
    expires_at: Number(p.get("expires_at")) || Math.floor(Date.now() / 1000) + Number(p.get("expires_in") || 3600),
    email: "",
  });
  // The link doesn't include the email, so look it up for the header.
  fetch(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.key, Authorization: `Bearer ${session.access_token}` } })
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => { if (u?.email && session) store({ ...session, email: u.email }); })
    .catch(() => {});
  return p.get("type") === "recovery" ? "recovery" : "signin";
}

/** Calls the database's REST API as the signed-in user. Row level security limits it to their own rows. */
export async function rest(path, { method = "GET", body, prefer } = {}) {
  const token = await getToken();
  if (!token) throw new Error("Please sign in first.");
  let res;
  try {
    res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Couldn't reach your saved study sets. Check your internet connection.");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.message || "";
    throw new Error(/up to 100 study sets/.test(msg) ? msg : "Couldn't save or load your study sets. Please try again.");
  }
  return data;
}
