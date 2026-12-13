// POST /api/transcribe  { title, audio: base64 WAV, mimeType }  ->  { text }
// Also Nora's voice (Fish Audio): POST { speak: text } and GET ?line=N -> audio/mpeg (see _speak.js).
// Turns a student's voice note into words, which the browser then sends to /api/chat.
// Needs sign-in and a question left today; the question itself is counted by /api/chat.
import { fail, isDemo, json, apiErrorMessage } from "./_lib.js";
import { geminiTranscribe } from "./_gemini.js";
import { LANGUAGES } from "./_summary.js";
import { guard } from "./_quota.js";
import { speakLine, speakText } from "./_speak.js";

export const config = { maxDuration: 60 };

const MAX_AUDIO = 3_000_000; // base64 characters (~2.2 MB of audio: a bit over a minute of 16 kHz WAV)
const TYPES = new Set(["audio/wav", "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/aac"]);

export const GET = speakLine;

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request.");
  }
  if (body && "speak" in body) return speakText(request, body);
  const { audio, mimeType = "audio/wav", title, language } = body || {};
  if (typeof audio !== "string" || audio.length < 200 || !/^[A-Za-z0-9+/=]+$/.test(audio)) return fail("That voice note is empty. Please record it again.");
  if (audio.length > MAX_AUDIO) return fail("That voice note is too long. Keep it under a minute.", 413);
  if (!TYPES.has(mimeType)) return fail("That voice note format isn't supported.");
  if (title != null && (typeof title !== "string" || title.length > 200)) return fail("Invalid title.");
  if (language != null && !LANGUAGES[language]) return fail("Unknown language.");

  if (isDemo()) {
    return json({ text: "What is the main idea of this document?", demo: true });
  }
  if (!process.env.GEMINI_API_KEY) return fail("Voice notes need the Gemini AI key to be set up.", 501);

  const quota = await guard(request, "chat");
  if (quota.error?.body.code === "limit") {
    return fail("You've used your free AI questions for today, so voice notes are paused until tomorrow. You can still type a question.", 429);
  }
  if (quota.error) return json(quota.error.body, quota.error.status);

  try {
    const text = await geminiTranscribe(audio, mimeType, title, LANGUAGES[language]);
    if (!text) return fail("I couldn't hear any words in that voice note. Please try again, a bit closer to the mic.", 422);
    return json({ text: text.slice(0, 2000) });
  } catch (error) {
    console.error("transcribe error", error);
    const [message, status] = apiErrorMessage(error);
    return fail(message.replace("this document", "this voice note"), status);
  }
}
