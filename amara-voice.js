// Nora's real voice, from Fish Audio through /api/transcribe ({ speak } or ?line=N). Used by her messages, the voice tutor and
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

// Device voices by name. Laptops say the name ("Microsoft David"); iPhones use first names (Daniel, Gordon);
// Android phones often only give a code ("en-us-x-iom-local") or just the language ("English United States").
const MALE = /\b(male|man|david|mark|guy|daniel|alex|fred|george|james|ryan|thomas|brian|christopher|eric|roger|william|liam|andrew|aaron|arthur|oliver|rishi|tom|abeo|davis|tony|jason|gordon|martin|reed|rocko|eddy|grandpa|albert|ralph|junior|nathan|evan|malcolm|ravi|prabhat|steffan|connor|mitchell|prakash|paul|henri|claude|jacques|mathieu|remy|pablo|jorge|diego|raul|alvaro|antonio|hans|stefan|conrad|killian|hemant|madhur|kenji|ichiro|keita|takumi|yunyang|kangkang|yunxi|pavel|dmitry|hamed|naayf|rafiki|hoang|injoon|ahmet|ardi|asad|bashkar)\b/i;
const FEMALE = /\b(female|woman|zira|samantha|susan|hazel|aria|jenny|libby|sonia|natasha|michelle|karen|moira|tessa|fiona|victoria|ava|emma|kate|serena|allison|ezinne|clara|nancy|sara|joanna|salli|kimberly|ivy|amy|nicky|catherine|martha|sandy|shelley|flo|grandma|kathy|vicki|stephanie|zoe|heera|neerja|sally|olivia|isla|maisie|hortense|julie|denise|eloise|celine|amelie|helena|laura|elvira|dalia|paulina|monica|sabina|katja|hedda|kalpana|swara|ayumi|haruka|nanami|huihui|yaoyao|xiaoxiao|irina|svetlana|ekaterina|salma|zariyah|hoda|zuri|sunhi|hoaimy|emel|gadis|uzma|tanishaa)\b/i;
// Google's Android voices: the letters after "x-" say which speaker it is.
const ANDROID_MALE = /-x-(iol|iom|tpd|gbb|gbd|rjs|aub|aud|end|ene|ahp-male)\b/i;
const ANDROID_FEMALE = /-x-(sfg|iob|iog|tpc|tpf|gba|gbc|gbg|aua|auc|afh|ena|enc|ahp)\b/i;

/** "male", "female" or "" (can't tell) for a device voice, from its name and id. */
export function voiceKind(v) {
  const id = `${v?.name || ""} ${v?.voiceURI || ""}`;
  if (/\bfemale\b/i.test(id) || ANDROID_FEMALE.test(id)) return "female";
  if (ANDROID_MALE.test(id)) return "male";
  if (FEMALE.test(id)) return "female";
  if (MALE.test(id)) return "male";
  return "";
}

/** The device voices for a speech code like "fr-FR" (same language; any region). */
export function voicesFor(code = "en-NG") {
  const want = String(code).slice(0, 2).toLowerCase();
  return (globalThis.speechSynthesis?.getVoices() || []).filter((v) => String(v.lang).slice(0, 2).toLowerCase() === want);
}

/**
 * The best device voice of the chosen kind, in the language of `code` ("en-NG", "fr-FR"…): a voice from that
 * exact region first (a Nigerian English voice for English), natural-sounding ones next. With no voice in that
 * language on the device, the best English voice (it reads the words as well as it can).
 */
export function pickDeviceVoice(gender = getGender(), code = "en-NG") {
  let all = voicesFor(code);
  if (!all.length) { all = voicesFor("en-NG"); code = "en-NG"; }
  if (!all.length) return null;
  const region = String(code).toLowerCase();
  const score = (v) => { const k = voiceKind(v);
    return (k === gender ? 10 : k ? -10 : 0) + (String(v.lang).toLowerCase().replace("_", "-") === region ? 4 : 0) + (/natural|online|neural|network/i.test(v.name + v.voiceURI) ? 3 : 0)
      + (/^en-(GB|NG)/i.test(v.lang) ? 1 : 0); };
  return all.slice().sort((a, b) => score(b) - score(a))[0];
}

/** How high the device voice speaks. Many phones only have a woman's voice: for Kai it then speaks much lower,
 *  so he still sounds like a man. */
export function devicePitch(gender = getGender(), v = null) {
  if (gender !== "male") return 1.05;
  return voiceKind(v) === "male" ? 1 : 0.7;
}

/** Fetches Nora saying `text` (or a home-page line: { line: 0..4 }). Resolves to an object URL for an <audio>. */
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
