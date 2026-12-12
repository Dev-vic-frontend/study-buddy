// GET /api/status -> { demo, ai, voice, auth, limits } so the page knows which AI is on and whether sign-in is needed.
// The Supabase URL, publishable key and Google client ID are public by design (the browser uses them to sign in).
import { isDemo, json, provider } from "./_lib.js";
import { authOn, limits } from "./_quota.js";
import { fishOn, fishVoices } from "./_voice.js";

export function GET() {
  const auth = authOn() && !isDemo()
    ? {
        url: process.env.SUPABASE_URL.replace(/\/$/, ""),
        key: process.env.SUPABASE_ANON_KEY,
        google: process.env.GOOGLE_CLIENT_ID || null, // public OAuth client ID for the Google button
      }
    : null;
  return json({ demo: isDemo(), ai: provider(), voice: fishOn() ? "fish" : "device", voices: fishVoices(), auth, limits: limits(), version: process.env.VERCEL_DEPLOYMENT_ID || "dev" });
}
