// GET /api/status -> { demo } so the page can show a "demo mode" banner.
import { isDemo, json } from "./_lib.js";

export function GET() {
  return json({ demo: isDemo() });
}
