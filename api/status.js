// GET /api/status -> { demo, ai } so the page can show a "demo mode" banner.
import { isDemo, json, provider } from "./_lib.js";

export function GET() {
  return json({ demo: isDemo(), ai: provider() });
}
