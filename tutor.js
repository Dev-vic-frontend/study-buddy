// The personal tutor's side in the browser: the teaching style the student picked, and what the
// tutor remembers about where they've struggled (from quizzes, exams and tutor chats).
// Saved in localStorage "sb-tutor" and synced to the student's account like their other progress.

export const KEY = "sb-tutor";
export const STYLES = [
  { id: "patient", name: "Patient teacher", line: "Explains everything slowly, one small step at a time.", hello: "Take your time. Ask me anything about your document and we'll go through it step by step.",
    suggest: ["Walk me through the main idea step by step", "Explain the hardest part slowly", "Check if I understood the basics"] },
  { id: "friend", name: "Friendly friend", line: "Explains things casually, like a classmate.", hello: "Hey! Ask me anything about your document. I'll keep it simple and relaxed.",
    suggest: ["What's this document really about?", "What's most likely to be on the exam?", "Quiz me with one question"] },
  { id: "examiner", name: "Strict examiner", line: "Challenges you with questions and marks your answers.", hello: "Name a topic and I'll test you on it. I'll mark your answers the way an examiner would.",
    suggest: ["Test me on the main topic", "Give me an exam question and mark my answer", "What would an examiner ask about this?"] },
  { id: "professor", name: "Professor", line: "Gives detailed, academic explanations.", hello: "Ask about any part of your document and I'll give you the full academic explanation.",
    suggest: ["Give me a detailed explanation of the main concept", "How does this connect to the wider subject?", "What are the common misconceptions here?"] },
  { id: "simplifier", name: "Simplifier", line: "Turns hard topics into everyday language.", hello: "Send me the part that confuses you. I'll explain it in everyday words, with a comparison.",
    suggest: ["Explain the main idea in everyday words", "Give me a simple comparison for the hardest part", "What does all this jargon mean?"] },
];
export const DEFAULT_STYLE = "friend";
const MAX_KEEP = 40, MAX_SEND = 12, DAY = 86400000;

const norm = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
const tidy = (t, n) => String(t || "").replace(/\s+/g, " ").trim().slice(0, n);

export function blank() { return { style: DEFAULT_STYLE, items: [] }; }

export function load(store = globalThis.localStorage) {
  try {
    const d = JSON.parse(store.getItem(KEY));
    if (d && Array.isArray(d.items)) return { style: STYLES.some((s) => s.id === d.style) ? d.style : DEFAULT_STYLE, items: d.items };
  } catch { /* fall through */ }
  return blank();
}
export function save(d, store = globalThis.localStorage) {
  try { store.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
}

/** True once the student has got a topic right at least as often as they got it wrong. */
export const overcome = (it) => it.wins >= it.misses;

/** Records that the student found a topic hard. Returns the item. */
export function addMiss(d, topic, course = "", now = Date.now()) {
  topic = tidy(topic, 120);
  if (!norm(topic)) return null;
  let it = d.items.find((x) => norm(x.topic) === norm(topic));
  if (!it) { it = { topic, course: tidy(course, 80), misses: 0, wins: 0, first: now, last: now }; d.items.push(it); }
  it.misses += 1;
  it.last = now;
  if (course && !it.course) it.course = tidy(course, 80);
  d.items.sort((a, b) => b.last - a.last);
  d.items.length = Math.min(d.items.length, MAX_KEEP);
  return it;
}

/** Records that the student got a remembered topic right. Unknown topics are ignored. */
export function addWin(d, topic, now = Date.now()) {
  const it = d.items.find((x) => norm(x.topic) === norm(topic));
  if (!it) return null;
  it.wins += 1;
  it.won = now;
  return it;
}

export function forget(d, topic) { d.items = d.items.filter((x) => norm(x.topic) !== norm(topic)); }

/** What to send the AI: the topics still being worked on, hardest and most recent first. */
export function forPrompt(d, now = Date.now()) {
  return d.items.filter((it) => !overcome(it))
    .sort((a, b) => (b.misses - b.wins) - (a.misses - a.wins) || b.last - a.last)
    .slice(0, MAX_SEND)
    .map((it) => ({ topic: it.topic, course: it.course || "", misses: it.misses, wins: it.wins, days: Math.max(0, Math.floor((now - it.last) / DAY)) }));
}

const MARK = /^[ \t]*<<\s*(difficulty|understood)\s*:\s*([^>\n]{1,120}?)\s*>>[ \t]*$/gim;
/**
 * Takes the tutor's hidden memory notes out of an answer.
 * Returns { text, notes: [{ kind, topic }] }. While streaming, a half-written note at the end is hidden too.
 */
/**
 * Takes the tutor's closing "Source: page 6" line off an answer, so it shows as a small label instead of
 * text (and isn't read aloud). Returns { text, source, fromNotes }; source is "" when the answer has none.
 */
export function splitSource(answer = "") {
  const m = String(answer).match(/\n[ \t]*[*_]*Source:?[*_]*:?[ \t]*([^\n]+?)[*_.]*[ \t]*$/i);
  if (!m) return { text: answer, source: "", fromNotes: false };
  const source = m[1].replace(/[*_]/g, "").trim();
  return { text: answer.slice(0, m.index).trimEnd(), source, fromNotes: !/^general knowledge/i.test(source) };
}

/**
 * The pages a source line points to, from the course text the app read ("Part 2: name" and "[Page 6]" markers).
 * Returns [{ page, part, text }] for the pages that exist; [] when there's nothing to show.
 */
export function notesPages(text = "", source = "") {
  if (!text || !/\bpages?\b/i.test(source)) return [];
  const partNo = Number(source.match(/\bpart\s+(\d+)/i)?.[1]) || null;
  const afterPage = source.slice(source.search(/\bpages?\b/i)).replace(/,?\s*plus general knowledge.*$/i, "");
  const nums = [];
  for (const m of afterPage.matchAll(/(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/g)) {
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    for (let n = a; n <= Math.min(b, a + 4); n++) if (!nums.includes(n)) nums.push(n);
  }
  let body = text, part = "";
  if (partNo) {
    const at = text.search(new RegExp(`(^|\\n)Part ${partNo}: `));
    if (at < 0) return [];
    body = text.slice(at).replace(/^\n/, "");
    part = body.match(/^Part \d+: ([^\n]*)/)?.[1] || "";
    const end = body.search(/\n\nPart \d+: /);
    if (end > 0) body = body.slice(0, end);
  }
  const out = [];
  for (const n of nums.slice(0, 5)) {
    const at = body.indexOf(`[Page ${n}]`);
    if (at < 0) continue;
    const rest = body.slice(at + `[Page ${n}]`.length);
    const end = rest.search(/\[Page \d+\]|\n\nPart \d+: /);
    const t = (end < 0 ? rest : rest.slice(0, end)).trim();
    if (t) out.push({ page: n, part, text: t });
  }
  return out;
}

/**
 * Joins the hard line breaks a PDF puts inside sentences back into paragraphs, keeping real breaks:
 * blank lines, and new lines that start a heading, list item or new sentence after a full stop.
 */
export function reflow(text = "") {
  const out = [];
  let heading = false; // the line before was a short heading: what follows starts a new paragraph
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line) { if (out.length && out.at(-1) !== "") out.push(""); heading = false; continue; }
    const prev = out.at(-1);
    const startsBlock = /^(\d+[.)]|[-•*]|[A-Z][^a-z]{0,40}$)/.test(line);
    if (prev && !heading && !startsBlock && !/[.:?!]$/.test(prev)) out[out.length - 1] = `${prev} ${line}`;
    else out.push(line);
    heading = startsBlock && line.length < 60 && !/[.:?!]$/.test(line);
  }
  return out.filter((x, i) => x || (i && out[i - 1])).join("\n").trim();
}

export function readNotes(answer) {
  const notes = [];
  let text = String(answer).replace(MARK, (_, kind, topic) => { notes.push({ kind: kind.toLowerCase(), topic: topic.trim() }); return ""; });
  text = text.replace(/\n?[ \t]*<<[^>\n]*>?$/, "").replace(/\n{3,}/g, "\n\n").trimEnd();
  return { text, notes };
}

/** Merges two copies (from two devices): every topic from both, the larger counts winning. */
export function merge(a, b) {
  if (!a) return b; if (!b) return a;
  const map = new Map();
  for (const it of [...b.items, ...a.items]) {
    const k = norm(it.topic), had = map.get(k);
    map.set(k, had ? { ...had, ...it, misses: Math.max(had.misses, it.misses), wins: Math.max(had.wins, it.wins), last: Math.max(had.last || 0, it.last || 0) } : it);
  }
  return { style: a.style || b.style, items: [...map.values()].sort((x, y) => y.last - x.last).slice(0, MAX_KEEP) };
}
