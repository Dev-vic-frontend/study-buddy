// Builds a study set from the document with simple text heuristics (no AI). Used in demo mode
// (no AI key yet) and as the quick backup when the AI is busy or fails.

const STOP = new Set(("a an the and or but if then else of to in on at by for with from as is are was were be been being " +
  "this that these those it its into than too very can could should would may might must will shall do does did done " +
  "not no yes so such there their they them he she his her we our you your i me my also which who whom whose what when " +
  "where why how all any each few more most other some only own same both just about over under again further once here " +
  "has have had having up down out off between through during before after above below while because until against " +
  "one two three use used using within without however therefore thus et al e g i e fig figure table page").split(" "));

function sentences(text) {
  // Short lines with no closing punctuation are headings: keep them out of sentences.
  const body = text
    .replace(/\[Page \d+\]/g, "\n")
    .split(/\n/)
    .map((line) => line.trim())
    .map((line) => (line.length < 70 && !/[.!?:;,]$/.test(line) && /^[A-Z0-9]/.test(line) ? "\u0000" : line))
    .join(" ");
  return body
    .split("\u0000")
    .flatMap((part) => part.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 320 && /[a-z]/.test(s) && (s.match(/\d/g) || []).length < s.length / 6);
}

function words(s) {
  return (s.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || []).filter((w) => !STOP.has(w));
}

function frequencies(text) {
  const freq = new Map();
  for (const w of words(text)) freq.set(w, (freq.get(w) || 0) + 1);
  return freq;
}

function rankSentences(sents, freq) {
  return sents
    .map((s, i) => {
      const ws = words(s);
      const score = ws.reduce((a, w) => a + Math.log(1 + (freq.get(w) || 0)), 0) / Math.max(6, ws.length);
      return { s, i, score };
    })
    .sort((a, b) => b.score - a.score);
}

// Splits the document at its chapter headings ("Chapter 2: Cells", "Unit 3", "Section 1.2 …").
// Without headings it cuts the text into equal parts. Each part keeps its best sentences.
const HEADING = /^(chapter|unit|section|part|lesson|topic|module|week)\s+[\divxlc]+[\w.]*\b.{0,80}$/i;
const NUMBERED = /^\d{1,2}(\.\d{1,2})?[.)]?\s+[A-Z][^.!?:;,]{2,70}$/;
export function quickChapters(text, freq) {
  const lines = text.replace(/\[Page \d+\]/g, "\n").split(/\n/).map((l) => l.trim());
  const parts = [];
  let cur = { title: "", lines: [] };
  for (const line of lines) {
    if (line.length <= 90 && (HEADING.test(line) || NUMBERED.test(line))) {
      if (cur.title || cur.lines.join(" ").trim().length > 200) parts.push(cur);
      cur = { title: line.replace(/\s+/g, " "), lines: [] };
    } else cur.lines.push(line);
  }
  parts.push(cur);
  let chapters = parts.filter((p) => p.lines.join(" ").trim().length > 150);
  if (chapters.filter((p) => p.title).length < 2) {
    // No usable headings: equal parts by sentence count.
    const all = sentences(text);
    const n = Math.max(1, Math.min(6, Math.round(all.length / 25)));
    const size = Math.ceil(all.length / n);
    chapters = Array.from({ length: n }, (_, i) => ({ title: `Part ${i + 1}`, sents: all.slice(i * size, (i + 1) * size) }));
  } else {
    chapters = chapters.slice(0, 30).map((p, i) => ({ title: p.title || (i === 0 ? "Introduction" : `Part ${i + 1}`), sents: sentences(p.lines.join("\n")) }));
  }
  return chapters
    .map((c) => {
      const best = rankSentences(c.sents, freq).slice(0, 8).sort((a, b) => a.i - b.i).map((r) => r.s);
      return { title: c.title, summary: best.slice(0, 3).join(" "), points: best.slice(3) };
    })
    .filter((c) => c.summary);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const trimEnd = (s) => s.replace(/[\s,;:]+$/, "");

export function demoStudySet(title, text, quick = false) {
  const sents = sentences(text);
  const freq = frequencies(text);
  const ranked = rankSentences(sents, freq);
  const top = ranked.slice(0, 7).sort((a, b) => a.i - b.i).map((r) => r.s);
  const topWords = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).filter((w) => w.length > 3);

  // Definitions like "X is/are/refers to/means Y" become flashcards and key terms.
  const defs = [];
  const seen = new Set();
  for (const s of sents) {
    const m = s.match(/^(?:An?|The)?\s*([A-Za-z][\w\s()-]{2,50}?)\s+(is|are|refers to|means|is defined as|describes)\s+(.{20,220})$/);
    if (!m) continue;
    const term = m[1].trim();
    const key = term.toLowerCase();
    const termWords = term.split(/\s+/);
    // A term is 1-3 content words ("Chlorophyll", "Calvin cycle"), not a clause ("Inside each chloroplast").
    if (seen.has(key) || termWords.length > 3 || termWords.some((w) => STOP.has(w.toLowerCase()))) continue;
    if (/^(also|therefore|usually|often|very|well|then|now|still)\b/i.test(m[3])) continue;
    if (/^\w+(ing|ed)\b/i.test(m[3])) continue; // "is studying…", "is limited…" are not definitions
    seen.add(key);
    defs.push({ term: cap(term), definition: cap(trimEnd(m[3]).replace(/\.$/, "")) + "." });
    if (defs.length >= 12) break;
  }

  const flashcards = defs.slice(0, 10).map((d) => ({ front: `What is meant by “${d.term}”?`, back: d.definition }));
  // Top up with fill-in-the-blank cards from key sentences.
  for (const r of ranked) {
    if (flashcards.length >= 10) break;
    const w = words(r.s).sort((a, b) => (freq.get(b) || 0) - (freq.get(a) || 0))[0];
    if (!w) continue;
    const re = new RegExp(`\\b${w}\\b`, "i");
    if (!re.test(r.s)) continue;
    flashcards.push({ front: `Fill in the blank: ${r.s.replace(re, "_____")}`, back: w });
  }

  const quiz = [];
  for (const r of ranked) {
    if (quiz.length >= 8) break;
    const candidates = words(r.s).filter((w) => w.length > 4).sort((a, b) => (freq.get(b) || 0) - (freq.get(a) || 0));
    const answer = candidates[0];
    if (!answer) continue;
    const re = new RegExp(`\\b${answer}\\b`, "i");
    if (!re.test(r.s)) continue;
    const distractors = topWords.filter((w) => w !== answer && !r.s.toLowerCase().includes(w)).slice(quiz.length * 3, quiz.length * 3 + 3);
    if (distractors.length < 3) continue;
    const options = [answer, ...distractors];
    const shift = (r.i * 7 + quiz.length) % 4; // deterministic shuffle
    const rotated = options.slice(shift).concat(options.slice(0, shift));
    quiz.push({
      question: `Which word completes this sentence from the document? "${r.s.replace(re, "_____")}"`,
      options: rotated,
      answer_index: rotated.indexOf(answer),
      explanation: `The document says: "${r.s}"`,
    });
  }

  if (quick) {
    // Backup for a busy AI: a short overview from the document's own key sentences.
    const best = ranked.slice(0, 10).sort((a, b) => a.i - b.i).map((r) => r.s);
    return {
      demo: false,
      backup: true,
      summary: {
        overview: best.slice(0, 3).join(" ") || `Key ideas from "${title || "your document"}".`,
        chapters: quickChapters(text, freq),
        key_points: best.slice(3).length ? best.slice(3) : best,
        key_terms: defs.slice(0, 8),
      },
      flashcards,
      quiz,
    };
  }

  return {
    demo: true,
    summary: {
      overview:
        `Demo mode: this summary was put together by picking the most important-looking sentences from "${title || "your document"}", ` +
        `not written by AI. Add an API key to get a real AI summary in your own words.`,
      chapters: quickChapters(text, freq),
      key_points: top,
      key_terms: defs.slice(0, 8),
    },
    flashcards,
    quiz,
  };
}

/** Demo chat: returns the passages that share the most words with the question. */
export function demoAnswer(text, question) {
  const q = new Set(words(question));
  const best = sentences(text)
    .map((s) => ({ s, hits: words(s).filter((w) => q.has(w)).length }))
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3)
    .map((r) => `> ${r.s}`);
  if (!best.length) {
    return "**Demo mode** (no AI connected yet). I couldn't find a passage in the document that matches your question. Try using words that appear in the document.";
  }
  return `**Demo mode** (no AI connected yet). Here are the passages that best match your question:\n\n${best.join("\n\n")}\n\nWith AI connected, I'll explain the answer in plain words instead.`;
}

/** Study set made on our own server, without AI, for when the AI is busy. */
export function quickStudySet(title, text) {
  return demoStudySet(title, text, true);
}

/** Chat answer without AI, for when the AI is busy: the passages that best match the question. */
export function quickAnswer(text, question, why = "busy") {
  const q = new Set(words(question));
  const best = sentences(text)
    .map((s) => ({ s, hits: words(s).filter((w) => q.has(w)).length }))
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3)
    .map((r) => `> ${r.s}`);
  const note = why === "limit"
    ? "⚡ *You've used your free AI questions for today, so this quick answer was taken straight from your PDF. Tomorrow the AI tutor is back.*"
    : "⚡ *The AI tutor is busy right now, so this quick answer was taken straight from your PDF. Ask again in a minute for a full explanation.*";
  if (!best.length) return `${note}\n\nI couldn't find a part of your PDF that matches this question. Try using words that appear in the document.`;
  return `${note}\n\nHere is what your PDF says about it:\n\n${best.join("\n\n")}`;
}
