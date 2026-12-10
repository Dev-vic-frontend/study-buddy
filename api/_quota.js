// Sign-in and daily limits through Supabase. Needs SUPABASE_URL and SUPABASE_ANON_KEY
// (the public "publishable" key: safe in the browser). The user's own sign-in token is
// passed to the quota_check / quota_use database functions, which check it themselves,
// so no secret Supabase key is needed on the server.

// Daily allowance per signed-in user. Change it here, or with STUDY_LIMIT / CHAT_LIMIT in Vercel;
// the database only counts what each user has used.
export const limits = () => ({
  study: Number(process.env.STUDY_LIMIT) || 20,
  chat: Number(process.env.CHAT_LIMIT) || 60,
});

export const authOn = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);

const LIMIT_MESSAGE = {
  study: (n) => `You've used your ${n} free study sets for today. Come back tomorrow, or keep studying the set you have.`,
  chat: (n) => `You've asked your ${n} free questions for today. Come back tomorrow for more.`,
};

class QuotaError extends Error {
  constructor(status, body) {
    super(body.error);
    this.status = status;
    this.body = body;
  }
}

async function rpc(name, kind, token) {
  let res;
  try {
    res = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ kind }),
    });
  } catch {
    throw new QuotaError(503, { error: "The sign-in service can't be reached. Please try again." });
  }
  if (res.status === 401 || res.status === 403) {
    throw new QuotaError(401, { error: "Please sign in to use the AI. It's free.", code: "auth" });
  }
  if (!res.ok) {
    console.error("quota error", name, res.status, (await res.text()).slice(0, 300));
    throw new QuotaError(503, { error: "The sign-in service had a problem. Please try again." });
  }
  return res.status === 204 ? null : res.json().catch(() => null);
}

const bearer = (request) => (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1];

/**
 * Checks the signed-in user still has allowance for this kind of request.
 * Returns null when allowed (or when sign-in is off), else an error { status, body }.
 * Call record() after the AI call succeeded, so failed attempts don't count.
 */
export async function guard(request, kind) {
  if (!authOn()) return { error: null, record: async () => {} };
  const token = bearer(request);
  if (!token) return { error: { status: 401, body: { error: "Please sign in to use the AI. It's free.", code: "auth" } } };
  try {
    const q = await rpc("quota_check", kind, token);
    const limit = limits()[kind];
    const used = Number(kind === "study" ? q?.studies : q?.chats) || 0;
    if (!q || used >= limit) {
      return { error: { status: 429, body: { error: LIMIT_MESSAGE[kind](limit), code: "limit" } } };
    }
  } catch (e) {
    if (e instanceof QuotaError) return { error: { status: e.status, body: e.body } };
    throw e;
  }
  return {
    error: null,
    record: async () => {
      try {
        await rpc("quota_use", kind, token);
      } catch (e) {
        console.error("quota_use failed", e.message);
      }
    },
  };
}
