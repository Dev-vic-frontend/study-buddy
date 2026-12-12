// Voice notes for the Ask tab: record a question (the AI writes down what was said and answers
// in writing), and an optional "Listen" button that reads an answer aloud with the device's own voice.
import { mathToWords } from "./math.js";
import { getGender } from "./amara-voice.js";

const W = typeof window !== "undefined" ? window : {};
const synth = "speechSynthesis" in W ? W.speechSynthesis : null;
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
  const sign = getGender() === "male" ? 1 : -1; // the voice the student chose: female or male
  const score = (v) =>
    sign * ((MALE.test(v.name) && !/female/i.test(v.name) ? 6 : 0) - (FEMALE.test(v.name) ? 6 : 0)) + (/natural|neural|online/i.test(v.name) ? 3 : 0) +
    (/^en-(GB|US|NG)/i.test(v.lang) ? 1 : 0) + (v.default ? 0.5 : 0);
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}
if (synth) synth.getVoices(); // starts loading the voice list early

/** Markdown answer -> plain words that sound right when read out. */
export function toSpeech(md) {
  return mathToWords(String(md || ""))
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

/** Reads text aloud one sentence at a time; returns { stop() }. Doesn't touch `current`. */
function say(text, onEnd) {
  const parts = sentences(toSpeech(text));
  if (!synth || !parts.length) { onEnd(false); return { stop() {} }; }
  let i = 0, stopped = false, timer = 0;
  const done = (finished) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    synth.cancel();
    onEnd(finished);
  };
  const next = () => {
    if (stopped) return;
    if (i >= parts.length) return done(true);
    const u = new SpeechSynthesisUtterance(parts[i++]);
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    const rate = Number(localStorage.getItem("sb-rate")) || 1;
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
  return { stop: () => done(false) };
}

/**
 * Reads text aloud one sentence at a time (long utterances get cut off in some browsers).
 * onEnd(finished) runs once, when it ends or is stopped.
 */
export function speak(text, onEnd = () => {}) {
  speakSteps([{ text }], { onEnd });
}

/**
 * Reads several pieces in turn, with a pause after each (time to think before a flashcard's answer).
 * steps: [{ text, pause (ms) }]. onStep(i) runs as each piece starts; onEnd(finished) once at the end.
 */
export function speakSteps(steps, { onStep = () => {}, onEnd = () => {} } = {}) {
  stopSpeaking();
  let i = 0, inner = null, timer = 0, over = false;
  const finish = (finished) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    inner?.stop();
    if (current === me) current = null;
    onEnd(finished);
  };
  const me = { stop: () => finish(false) };
  current = me;
  if (!synth) { finish(false); return; }
  const next = () => {
    if (over) return;
    if (i >= steps.length) return finish(true);
    const s = steps[i];
    onStep(i++);
    inner = say(s.text, () => {
      inner = null;
      if (!over) timer = setTimeout(next, s.pause || 0);
    });
  };
  next();
}

/** True while something is being read aloud. */
export const speaking = () => current != null;

export const canRecord = !!(W.navigator?.mediaDevices?.getUserMedia && W.MediaRecorder);
export const MAX_SECONDS = 60;

/**
 * Records a voice note. onTick(seconds) runs every second; it stops by itself at MAX_SECONDS.
 * Returns a promise for { stop(), cancel(), done }, where done resolves to { blob, seconds } (null if cancelled).
 * Rejects with a friendly message if the microphone can't be used.
 */
export async function record({ onTick = () => {} } = {}) {
  if (!canRecord) throw new Error(recordError("unsupported"));
  stopSpeaking();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    throw new Error(recordError(e?.name));
  }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  let cancelled = false;
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const tick = setInterval(() => {
    onTick(seconds());
    if (seconds() >= MAX_SECONDS && rec.state === "recording") rec.stop();
  }, 250);
  const done = new Promise((resolve) => {
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      resolve(cancelled || !chunks.length ? null : { blob: new Blob(chunks, { type: rec.mimeType || type || "audio/webm" }), seconds: Math.max(1, seconds()) });
    };
  });
  rec.start(250);
  const stop = () => { if (rec.state !== "inactive") rec.stop(); };
  return { stop, cancel: () => { cancelled = true; stop(); }, done };
}

/** Any recording -> 16 kHz mono WAV (small, and a format the AI reads everywhere), as base64. */
export async function toWavBase64(blob) {
  const AC = W.AudioContext || W.webkitAudioContext;
  const ctx = new AC();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close?.();
  }
  const rate = 16000;
  const frames = Math.max(1, Math.ceil(decoded.duration * rate));
  const off = new OfflineAudioContext(1, frames, rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  // Turn the volume up if it was recorded quietly, so the words are clearer.
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  const gain = peak > 0.01 && peak < 0.5 ? 0.9 / peak : 1;
  const buf = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, t) => { for (let i = 0; i < t.length; i++) buf.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); buf.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE");
  str(12, "fmt "); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
  str(36, "data"); buf.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * gain)) * 0x7fff, true);
  const bytes = new Uint8Array(buf.buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Friendly words for a microphone problem. */
export function recordError(code) {
  return ({
    NotAllowedError: "Microphone access is blocked. Allow the microphone for this site (the 🔒 icon in the address bar), then try again.",
    SecurityError: "Microphone access is blocked. Allow the microphone for this site, then try again.",
    NotFoundError: "No microphone was found. Plug one in or check your sound settings.",
    NotReadableError: "Your microphone is being used by another app. Close it and try again.",
    unsupported: "Voice notes don't work in this browser. Update it or try Chrome, and you can still type your question.",
  })[code] || "The microphone couldn't start. Please try again.";
}
