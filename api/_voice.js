// Nora's voice from Fish Audio (fish.audio): text in, MP3 out.
// Needs FISH_API_KEY in Vercel. FISH_VOICE_ID picks the female voice and FISH_VOICE_ID_MALE the male one
// (the id in a fish.audio voice link, https://fish.audio/m/<id>). Students choose which they hear.
// Without FISH_VOICE_ID Fish Audio's default voice is the female one; without FISH_VOICE_ID_MALE the
// male choice uses the device's own male voice.
// FISH_MODEL picks the speech model: "s3-pro-free" (no cost, fair use) unless set, e.g. to "s3-pro".
// Without a key, the browser's own voice is used instead, as before.

export const fishOn = () => Boolean(process.env.FISH_API_KEY);
export const GENDERS = ["female", "male"];
/** Which voices Fish Audio can speak: { female, male }. */
export const fishVoices = () => ({ female: fishOn(), male: fishOn() && Boolean(process.env.FISH_VOICE_ID_MALE) });
const voiceId = (gender) => (gender === "male" ? process.env.FISH_VOICE_ID_MALE : process.env.FISH_VOICE_ID)?.trim();
export const MAX_SPEAK_CHARS = 600;

/** The lines the mentor says on the home page (Kai says his own name): anyone may hear these, so they can be cached. */
export const PUBLIC_LINES = [
  "Good morning, welcome! I'm Nora, and I'll be studying with you. You have 12 flashcards to review today.",
  "90% on the quiz! That's real understanding. Come back in a few days to lock it in.",
  "Not your best score, and that's fine. Mistakes are how you learn. Try the flashcards on what you missed, then retake the quiz.",
  "Your 6-day streak ends at midnight. One short quiz keeps it going.",
  "A full week, every day! Consistency beats cramming every time.",
];

export class VoiceError extends Error {
  constructor(status, detail) {
    super(`Fish Audio error ${status}: ${detail}`);
    this.status = status;
  }
}

/** Plain words for speaking: no Markdown symbols or emojis (they'd be read out or cause odd pauses). */
export function speakable(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#`>|~]+/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SPEAK_CHARS);
}

/** Asks Fish Audio to speak the text. Returns its Response, whose body is the MP3 as it's made. */
export async function fishSpeak(text, { speed = 1, gender = "female" } = {}) {
  const body = { text, format: "mp3", mp3_bitrate: 64, latency: "balanced", normalize: true };
  if (voiceId(gender)) body.reference_id = voiceId(gender);
  if (speed !== 1) body.prosody = { speed: Math.max(0.5, Math.min(2, speed)) };
  const res = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.FISH_API_KEY}`,
      "Content-Type": "application/json",
      model: process.env.FISH_MODEL || "s3-pro-free",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new VoiceError(res.status, (await res.text().catch(() => "")).slice(0, 300));
  return res;
}
