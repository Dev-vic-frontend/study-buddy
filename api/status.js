// GET /api/status -> { demo, ai, auth } so the page knows which AI is on and whether sign-in is needed.
// The Supabase URL and publishable key are public by design (the browser uses them to sign in).
import { isDemo, json, provider } from "./_lib.js";
import { authOn } from "./_quota.js";

export function GET() {
  const auth = authOn() && !isDemo()
    ? { url: process.env.SUPABASE_URL.replace(/\/$/, ""), key: process.env.SUPABASE_ANON_KEY }
    : null;
  return json({ demo: isDemo(), ai: provider(), auth });
}
