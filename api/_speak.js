// Amara's voice, served by /api/transcribe (the free Vercel plan allows only 12 server functions):
//   POST /api/transcribe { speak: text } -> audio/mpeg (signed-in students, while they have questions left today)
//   GET  /api/transcribe?line=0..4 -> audio/mpeg for the home page's lines (anyone; cached)
// 501 when Fish Audio isn't set up: the browser then uses the device's own voice.
import { fail, json } from "./_lib.js";
import { guard } from "./_quota.js";
import { PUBLIC_LINES, VoiceError, fishOn, fishSpeak, speakable } from "./_voice.js";

async function audio(text, cache) {
  try {
    const res = await fishSpeak(text);
    return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": cache } });
  } catch (error) {
    console.error("speak error", error);
    const status = error instanceof VoiceError && [402, 429].includes(error.status) ? error.status : 502;
    return fail(status === 429 ? "Amara's voice is busy. Using the device voice." : "Amara's voice isn't available right now.", status);
  }
}

export async function speakLine(request) {
  if (!fishOn()) return fail("Amara's voice isn't set up.", 501);
  const line = PUBLIC_LINES[Number(new URL(request.url).searchParams.get("line"))];
  if (!line) return fail("Unknown line.", 404);
  return audio(line, "public, max-age=86400, s-maxage=31536000, immutable");
}

export async function speakText(request, body) {
  if (!fishOn()) return fail("Amara's voice isn't set up.", 501);
  if (typeof body?.speak !== "string" || body.speak.length > 2000) return fail("Invalid request.");
  const text = speakable(body.speak);
  if (!/[\p{L}\p{N}]/u.test(text)) return fail("Nothing to say.");
  const quota = await guard(request, "chat");
  if (quota.error) return json(quota.error.body, quota.error.status);
  return audio(text, "private, max-age=3600");
}
