// Amara's real voice, from Fish Audio through /api/transcribe ({ speak } or ?line=N). Used by her messages, the voice tutor and
// the home page. Whenever it isn't available (not set up, signed out, no internet, limit reached),
// callers fall back to the device's own speech voice, so she always says something.

export const fish = {
  on: false, // set from /api/status { voice: "fish" }
  fetcher: (url, opts) => fetch(url, opts), // the app swaps in its signed-in fetch
};

/** Turns Fish Audio on or off for this page (from /api/status). */
export function useFish(on, fetcher) {
  fish.on = !!on;
  if (fetcher) fish.fetcher = fetcher;
}

// Errors that won't fix themselves this visit: stop asking and use the device voice.
const GIVE_UP = new Set([401, 402, 501]);

/** Fetches Amara saying `text` (or a home-page line: { line: 0..4 }). Resolves to an object URL for an <audio>. */
export async function fetchVoice(text, { signal, line } = {}) {
  if (!fish.on) throw new Error("off");
  const res = line != null
    ? await fetch(`/api/transcribe?line=${line}`, { signal })
    : await fish.fetcher("/api/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speak: text }), signal });
  if (!res.ok) {
    const code = res.status === 429 ? (await res.json().catch(() => ({}))).code : "";
    if (GIVE_UP.has(res.status) || code === "limit") fish.on = false; // a daily limit, not just a busy moment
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
