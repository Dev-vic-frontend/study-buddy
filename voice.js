// Voice questions for the Ask tab: speak a question (speech-to-text) and hear the answer
// (the device's own text-to-speech voice). Both are built into the browser, so they're free.

const W = typeof window !== "undefined" ? window : {};
const synth = "speechSynthesis" in W ? W.speechSynthesis : null;
const Recognition = W.SpeechRecognition || W.webkitSpeechRecognition || null;

export const canListen = !!Recognition;
export const canSpeak = !!synth;

const MALE = /\b(male|david|mark|guy|daniel|alex|fred|george|james|ryan|thomas|brian|christopher|eric|roger|william|liam|andrew|aaron|arthur|oliver|rishi|tom|abeo|davis|tony|jason)\b/i;
const FEMALE = /\b(female|zira|samantha|susan|hazel|aria|jenny|libby|sonia|natasha|michelle|karen|moira|tessa|fiona|victoria|ava|emma|kate|serena|allison|ezinne|clara|nancy|sara|joanna|salli|kimberly|ivy|amy)\b/i;

/** Same voice as the video (the one picked there is remembered), else the best-sounding one. */
function pickVoice() {
  const all = synth.getVoices();
  if (!all.length) return null;
  const saved = all.find((v) => v.voiceURI === localStorage.getItem("sb-voice"));
  if (saved) return saved;
  let pool = all.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  if (!pool.length) pool = all;
  const score = (v) =>
    (MALE.test(v.name) ? 6 : 0) - (FEMALE.test(v.name) ? 6 : 0) + (/natural|neural|online/i.test(v.name) ? 3 : 0) +
    (/^en-(GB|US|NG)/i.test(v.lang) ? 1 : 0) + (v.default ? 0.5 : 0);
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}
if (synth) synth.getVoices(); // starts loading the voice list early

/** Markdown answer -> plain words that sound right when read out. */
export function toSpeech(md) {
  return String(md || "")
    .replace(/```[\s\S]*?```/g, " (see the code on screen) ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*(\d+)[.)]\s+/gm, "$1. ")
    .replace(/[*_~>|]+/g, "")
    .replace(/^⚠️\s*/, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/([.!?:;,])?\s*\n+\s*/g, (_, p) => (p ? p + " " : ". "))
    .replace(/(\.\s*){2,}/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

const sentences = (text) =>
  (text.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || []).map((s) => s.trim()).filter((s) => /\w/.test(s));

let current = null; // the reading in progress: { stop() }

export function stopSpeaking() {
  current?.stop();
  current = null;
}

/**
 * Reads text aloud one sentence at a time (long utterances get cut off in some browsers).
 * onEnd(finished) runs once, when it ends or is stopped.
 */
export function speak(text, onEnd = () => {}) {
  stopSpeaking();
  const parts = sentences(toSpeech(text));
  if (!synth || !parts.length) { onEnd(false); return; }
  let i = 0, stopped = false, timer = 0;
  const done = (finished) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    synth.cancel();
    if (current === me) current = null;
    onEnd(finished);
  };
  const me = { stop: () => done(false) };
  current = me;
  const rate = Number(localStorage.getItem("sb-rate")) || 1;
  const next = () => {
    if (stopped) return;
    if (i >= parts.length) return done(true);
    const u = new SpeechSynthesisUtterance(parts[i++]);
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = rate;
    let moved = false;
    const go = () => { if (!moved) { moved = true; clearTimeout(timer); next(); } };
    u.onend = go;
    u.onerror = go;
    // Some browsers never fire onend: move on after the longest time the sentence could take.
    timer = setTimeout(go, 2500 + (u.text.split(/\s+/).length / (2.2 * rate)) * 1000);
    synth.speak(u);
  };
  synth.cancel();
  setTimeout(next, 60);
}

/**
 * Listens for one spoken question.
 * onText(text, final) is called as words come in; onEnd(text, error) when listening stops.
 * Returns { stop() } to finish early (whatever was heard so far is kept).
 */
export function listen({ onText = () => {}, onEnd = () => {} } = {}) {
  if (!Recognition) { onEnd("", "unsupported"); return { stop() {} }; }
  stopSpeaking();
  const r = new Recognition();
  r.lang = navigator.language || "en-US";
  r.interimResults = true;
  r.continuous = true;
  r.maxAlternatives = 1;
  let finalText = "", interim = "", error = "", ended = false, silence = 0;
  const heard = () => (finalText + " " + interim).replace(/\s+/g, " ").trim();
  // Stop by itself after a short pause once something was said, or after 60 seconds.
  const quiet = () => { clearTimeout(silence); silence = setTimeout(() => r.stop(), heard() ? 2200 : 8000); };
  const cap = setTimeout(() => r.stop(), 60000);
  r.onresult = (e) => {
    interim = "";
    for (let k = e.resultIndex; k < e.results.length; k++) {
      const t = e.results[k][0].transcript;
      if (e.results[k].isFinal) finalText += " " + t; else interim += " " + t;
    }
    onText(heard(), !interim);
    quiet();
  };
  r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") error = e.error; };
  r.onend = () => {
    if (ended) return;
    ended = true;
    clearTimeout(silence);
    clearTimeout(cap);
    onEnd(heard(), error || (heard() ? "" : "no-speech"));
  };
  try { r.start(); quiet(); } catch { ended = true; clearTimeout(cap); onEnd("", "busy"); }
  return { stop: () => { try { r.stop(); } catch { /* already stopped */ } } };
}

/** Friendly words for a listening problem. */
export function listenError(code) {
  return ({
    "not-allowed": "Microphone access is blocked. Allow the microphone for this site (the 🔒 or 🎤 icon in the address bar), then try again.",
    "service-not-allowed": "Microphone access is blocked. Allow the microphone for this site, then try again.",
    "audio-capture": "No microphone was found. Plug one in or check your sound settings.",
    network: "Voice typing needs the internet. Check your connection and try again.",
    "no-speech": "I didn't hear anything. Tap the mic and speak a bit louder.",
    unsupported: "Voice questions don't work in this browser. Try Chrome, Edge or Safari, or type your question.",
    "language-not-supported": "Voice typing doesn't support your device's language. Type your question instead.",
  })[code] || "Voice typing stopped. Tap the mic to try again.";
}
