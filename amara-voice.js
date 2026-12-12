// Amara's real voice, from Fish Audio through /api/transcribe ({ speak } or ?line=N). Used by her messages, the voice tutor and
// the home page. Students pick a female or male voice. Whenever Fish Audio isn't available (not set up,
// signed out, no internet, limit reached), callers fall back to the device's own voice of the same kind.

const GENDER = "sb-voice-gender"; // "female" (default) or "male"
export function getGender() { try { return localStorage.getItem(GENDER) === "male" ? "male" : "female"; } catch { return "female"; } }
export function setGender(g) {
  try { g === "male" ? localStorage.setItem(GENDER, "male") : localStorage.removeItem(GENDER); } catch { /* ignore */ }
  dispatchEvent(new CustomEvent("sb-voice-gender", { detail: getGender() }));
}

const voices = { female: false, male: false }; // which Fish Audio voices the server has (from /api/status)
const dead = { female: false, male: false }; // gave up on this visit (no credit, not set up, signed out)
export const fish = {
  /** True when the chosen voice can come from Fish Audio. */
  get on() { const g = getGender(); return voices[g] && !dead[g]; },
  fetcher: (url, opts) => fetch(url, opts), // the app swaps in its signed-in fetch
};

/** From /api/status: which Fish Audio voices exist ({ female, male }, or true/false for both). */
export function useFish(on, fetcher) {
  const v = typeof on === "object" && on ? on : { female: !!on, male: !!on };
  voices.female = !!v.female; voices.male = !!v.male;
  if (fetcher) fish.fetcher = fetcher;
}

// Errors that won't fix themselves this visit: stop asking and use the device voice.
const GIVE_UP = new Set([401, 402, 501]);

const MALE = /\b(male|david|mark|guy|daniel|alex|fred|george|james|ryan|thomas|brian|christopher|eric|roger|william|liam|andrew|aaron|arthur|oliver|rishi|tom|abeo|davis|tony|jason)\b/i;
const FEMALE = /\b(female|zira|samantha|susan|hazel|aria|jenny|libby|sonia|natasha|michelle|karen|moira|tessa|fiona|victoria|ava|emma|kate|serena|allison|ezinne|clara|nancy|sara|joanna|salli|kimberly|ivy|amy)\b/i;

/** The best device voice of the chosen kind: a Nigerian English voice first, natural-sounding ones next. */
export function pickDeviceVoice(gender = getGender()) {
  const all = (globalThis.speechSynthesis?.getVoices() || []).filter((v) => /^en/i.test(v.lang));
  if (!all.length) return null;
  const want = gender === "male" ? MALE : FEMALE, avoid = gender === "male" ? FEMALE : MALE;
  const score = (v) => (/en-NG/i.test(v.lang) ? 8 : 0) + (/natural|online|neural/i.test(v.name) ? 3 : 0)
    + (want.test(v.name) && !(gender === "male" && /female/i.test(v.name)) ? 5 : 0) - (avoid.test(v.name) ? 5 : 0)
    + (/^en-(GB|NG)/i.test(v.lang) ? 1 : 0);
  return all.slice().sort((a, b) => score(b) - score(a))[0];
}

/** Fetches Amara saying `text` (or a home-page line: { line: 0..4 }). Resolves to an object URL for an <audio>. */
export async function fetchVoice(text, { signal, line } = {}) {
  if (!fish.on) throw new Error("off");
  const gender = getGender();
  const res = line != null
    ? await fetch(`/api/transcribe?line=${line}&v=${gender}`, { signal })
    : await fish.fetcher("/api/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speak: text, gender }), signal });
  if (!res.ok) {
    const code = res.status === 429 ? (await res.json().catch(() => ({}))).code : "";
    if (res.status === 501) dead[gender] = true; // that voice isn't set up
    else if (GIVE_UP.has(res.status) || code === "limit") dead.female = dead.male = true; // a daily limit, not just a busy moment
    throw new Error(`speak ${res.status}`);
  }
  const blob = await res.blob();
  if (!blob.size) throw new Error("empty");
  return URL.createObjectURL(blob);
}

/**
 * Plays a fetched voice. Returns { stop(), done }: done resolves true when it played to the end,
 * false if it was stopped or couldn't play. onStart runs when the sound begins.
 */
export function playVoice(url, { rate = 1, onStart } = {}) {
  const audio = new Audio(url);
  audio.playbackRate = rate;
  audio.preservesPitch = true;
  let settle;
  const done = new Promise((r) => { settle = r; });
  let over = false;
  const finish = (ok) => {
    if (over) return;
    over = true;
    audio.pause();
    URL.revokeObjectURL(url);
    settle(ok);
  };
  audio.onplaying = () => onStart?.();
  audio.onended = () => finish(true);
  audio.onerror = () => finish(false);
  audio.play().catch(() => finish(false));
  return { stop: () => finish(false), done, audio };
}
