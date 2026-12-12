// Nora's voice, served by /api/transcribe (the free Vercel plan allows only 12 server functions):
//   POST /api/transcribe { speak: text, gender: "female" | "male" } -> audio/mpeg
//        (signed-in students, while they have questions left today)
//   GET  /api/transcribe?line=0..4&v=female|male -> audio/mpeg for the home page's lines (anyone; cached)
// 501 when Fish Audio isn't set up for that voice: the browser then uses the device's own voice.
import { fail, json } from "./_lib.js";
import { guard } from "./_quota.js";
import { GENDERS, PUBLIC_LINES, VoiceError, fishSpeak, fishVoices, speakable } from "./_voice.js";

async function audio(text, cache, gender) {
  try {
    const res = await fishSpeak(text, { gender });
    return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": cache } });
  } catch (error) {
    console.error("speak error", error);
    const status = error instanceof VoiceError && [402, 429].includes(error.status) ? error.status : 502;
    return fail(status === 429 ? "Nora's voice is busy. Using the device voice." : "Nora's voice isn't available right now.", status);
  }
}

export async function speakLine(request) {
  const q = new URL(request.url).searchParams;
  const gender = GENDERS.includes(q.get("v")) ? q.get("v") : "female";
  if (!fishVoices()[gender]) return fail("That voice isn't set up.", 501);
  let line = PUBLIC_LINES[Number(q.get("line"))];
  if (!line) return fail("Unknown line.", 404);
  if (gender === "male") line = line.replace("I'm Nora", "I'm Kai"); // Kai, the male mentor, introduces himself
  return audio(line, "public, max-age=86400, s-maxage=31536000, immutable", gender);
}

export async function speakText(request, body) {
  if (typeof body?.speak !== "string" || body.speak.length > 2000) return fail("Invalid request.");
  if (body.gender != null && !GENDERS.includes(body.gender)) return fail("Unknown voice.");
  const gender = body.gender || "female";
  if (!fishVoices()[gender]) return fail("That voice isn't set up.", 501);
  const text = speakable(body.speak);
  if (!/[\p{L}\p{N}]/u.test(text)) return fail("Nothing to say.");
  const quota = await guard(request, "chat");
  if (quota.error) return json(quota.error.body, quota.error.status);
  return audio(text, "private, max-age=3600", gender);
}
