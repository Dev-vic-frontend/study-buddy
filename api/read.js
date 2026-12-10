// POST /api/read  { title, images: [{ data: base64 JPEG, mimeType }] }  ->  { pages: [text, ...] }
// Reads photos of notes or scanned PDF pages with the AI, so they can become a study set.
// The browser sends a few pages per request. Needs sign-in and a study set left today;
// the study set itself is counted by /api/study.
import { apiErrorMessage, fail, isDemo, json } from "./_lib.js";
import { geminiReadPages } from "./_gemini.js";
import { guard } from "./_quota.js";

export const config = { maxDuration: 120 };

export const MAX_IMAGES = 4; // per request (Vercel takes at most 4.5 MB per request)
const MAX_TOTAL = 4_200_000; // base64 characters in one request
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const DEMO_PAGE = (n) =>
  `Demo mode: no AI is connected, so this is sample text instead of the words in photo ${n}. ` +
  "Photosynthesis is the process plants use to turn light energy into chemical energy. It happens in the chloroplasts, " +
  "which contain the green pigment chlorophyll. Plants take in carbon dioxide and water and, using light, make glucose and oxygen. " +
  "The light-dependent reactions happen in the thylakoids, and the Calvin cycle happens in the stroma.";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request. The photos may be too big: try fewer at a time.");
  }
  const { images, title } = body || {};
  if (!Array.isArray(images) || !images.length || images.length > MAX_IMAGES) return fail("Invalid request.");
  let total = 0;
  for (const img of images) {
    if (!img || typeof img.data !== "string" || img.data.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(img.data) || !TYPES.has(img.mimeType)) {
      return fail("One of the pictures couldn't be read. Try a JPG or PNG photo.");
    }
    total += img.data.length;
  }
  if (total > MAX_TOTAL) return fail("These photos are too big. Try fewer at a time.", 413);
  if (title != null && (typeof title !== "string" || title.length > 200)) return fail("Invalid title.");

  if (isDemo()) return json({ pages: images.map((_, i) => DEMO_PAGE(i + 1)), demo: true });
  if (!process.env.GEMINI_API_KEY) return fail("Reading photos needs the Gemini AI key to be set up.", 501);

  const quota = await guard(request, "study");
  if (quota.error?.body.code === "limit") {
    return fail("You've used your free AI study sets for today, so photos and scans can't be read until tomorrow. PDFs with selectable text still get a quick version.", 429);
  }
  if (quota.error) return json(quota.error.body, quota.error.status);

  try {
    return json({ pages: await geminiReadPages(images, title) });
  } catch (error) {
    console.error("read error", error);
    const [message, status] = apiErrorMessage(error);
    return fail(status === 422 ? "The AI declined to read these pictures." : status === 502 ? "The AI couldn't read these pictures. Please try again." : message, status);
  }
}
