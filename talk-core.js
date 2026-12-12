// The voice tutor's small helpers, with no page or browser in them (so the tests can check them):
// cutting a streamed answer into sentences to speak, tidying what speech recognition heard,
// telling the student's voice apart from the tutor's own voice, and reading oral-exam progress.

/**
 * Finds the whole sentences in text after `from`, so they can be spoken while the rest is still arriving.
 * Returns { parts, next }: next is where the unspoken rest starts. With end=true the rest is spoken too.
 */
export function takeSentences(text, from = 0, end = false) {
  const parts = [];
  let i = from, start = from;
  const re = /(?:[^.!?\n]|[.!?](?=[^\s.!?"')\]]))*?(?:[.!?]+["')\]]*(?=\s)|\n+)/y;
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(text);
    if (!m || m.index !== i || !m[0]) break;
    i = re.lastIndex;
    const s = text.slice(start, i).trim();
    if (ABBR.test(s)) continue; // "Dr." or "e.g." isn't the end of a sentence
    if (/\w/.test(s)) parts.push(s);
    start = i;
  }
  i = start;
  // A very long sentence with no full stop yet: speak up to the last comma so the voice doesn't stall.
  const rest = text.slice(i);
  if (!end && rest.length > 220) {
    const cut = rest.lastIndexOf(", ", 200);
    if (cut > 60) { parts.push(rest.slice(0, cut + 1).trim()); i += cut + 2; }
  }
  if (end) {
    const last = text.slice(i).trim();
    if (/\w/.test(last)) parts.push(last);
    i = text.length;
  }
  return { parts, next: i };
}

const ABBR = /(?:^|\s)(?:dr|mr|mrs|ms|prof|st|vs|etc|no|fig|eq|e\.g|i\.e)\.$/i;

const words = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean);

/**
 * Joins the finished pieces speech recognition heard. Some phones send each piece again with the
 * earlier words repeated in front ("what is", "what is photosynthesis"); those repeats are dropped.
 */
export function joinHeard(finals) {
  const out = [];
  for (const raw of finals) {
    const f = String(raw).trim();
    if (!f) continue;
    const prev = out.at(-1);
    if (prev && words(f).join(" ").startsWith(words(prev).join(" "))) out[out.length - 1] = f;
    else if (prev && words(prev).join(" ").startsWith(words(f).join(" "))) continue;
    else out.push(f);
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}

/**
 * True when what the microphone heard is most likely the tutor's own voice coming out of the speaker,
 * not the student talking over her. Short sounds (under 3 words) never count as an interruption.
 */
export function isEcho(heard, spoken) {
  const h = words(heard);
  if (h.length < 3) return true;
  const said = new Set(words(spoken));
  const known = h.filter((w) => said.has(w)).length;
  return known / h.length >= 0.6;
}

/** The highest "Question N." the examiner has asked so far (0 before the first). */
export function oralProgress(messages) {
  let n = 0;
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    for (const x of String(m.content).matchAll(/\bQuestion\s+(\d{1,2})\b/gi)) n = Math.max(n, Number(x[1]));
  }
  return n;
}

const SCORE = /^[ \t]*<<\s*score\s*:\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*>>[ \t]*$/im;

/** Takes the examiner's hidden "<<score: 7/10>>" line out of an answer. Returns { text, score: {got, of} | null }. */
export function readScore(answer) {
  let score = null;
  const text = String(answer).replace(SCORE, (_, a, b) => {
    const got = Number(a), of = Number(b);
    if (of > 0 && got <= of) score = { got, of };
    return "";
  }).replace(/\n{3,}/g, "\n\n").trimEnd();
  return { text, score };
}

/** Kind words for an oral exam result. */
export function oralVerdict({ got, of }, name = "your mentor") {
  const p = got / of;
  if (p >= 0.8) return "Excellent. You'd do well in the real one.";
  if (p >= 0.6) return "Good. A little more revision and you're there.";
  if (p >= 0.4) return `A fair start. Revise the points ${name} mentioned and try again.`;
  return "This one was hard. Go over the topic with the tutor, then take the exam again.";
}
