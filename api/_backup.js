// Backup AIs from other companies, used when every Gemini model is busy. Each one is free to
// sign up for and is only used if its key is set in Vercel:
//   MISTRAL_API_KEY     Mistral (console.mistral.ai, free "Experiment" plan): long PDFs and photos
//   GROQ_API_KEY        Groq (console.groq.com, free plan): fast; chat, short notes, a photo or two, voice notes
//   OPENROUTER_API_KEY  OpenRouter (openrouter.ai, free models): picks a free model that is up
// Models can be changed with MISTRAL_MODEL, GROQ_MODEL (a comma list, tried in order) and OPENROUTER_MODEL.
// Groq allows few tokens a minute (GROQ_TPM, 8000 unless set), counted for each model on its own. So every
// request is sized to fit, chat sends only the pages that match the question, and there are several models.
// They are tried in that order; the first good answer wins.
import { fixLatex } from "./_math.js";

const GROQ_MODELS = "openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b";

function groqModels() {
  const tpm = Number(process.env.GROQ_TPM) || 8000;
  return (process.env.GROQ_MODEL || GROQ_MODELS).split(",").map((m) => m.trim()).filter(Boolean).map((model) => ({
    name: "groq", key: process.env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1/chat/completions",
    model, tpm, vision: /qwen3\.8/.test(model), maxImages: 2, imageUrl: (u) => ({ url: u }),
    // Thinking uses up the same small allowance, so keep it short.
    extra: /gpt-oss/.test(model) ? { reasoning_effort: "low" } : /qwen/.test(model) ? { reasoning_effort: "none" } : {},
  }));
}

function providers() {
  return [
    {
      name: "mistral", key: process.env.MISTRAL_API_KEY, url: "https://api.mistral.ai/v1/chat/completions",
      model: process.env.MISTRAL_MODEL || "mistral-small-latest", vision: true, imageUrl: (u) => u,
    },
    ...groqModels(),
    {
      name: "openrouter", key: process.env.OPENROUTER_API_KEY, url: "https://openrouter.ai/api/v1/chat/completions",
      model: process.env.OPENROUTER_MODEL || "openrouter/free", vision: true, imageUrl: (u) => ({ url: u }),
    },
  ].filter((p) => p.key);
}

export const hasBackup = () => providers().length > 0;

const sees = (count) => (p) => p.vision && count <= (p.maxImages ?? Infinity);
/** Is there a backup AI that can look at this many pictures at once? */
export const hasVisionBackup = (count) => providers().some(sees(count));

// A careful guess at the size of a text in tokens (other scripts take more tokens per letter).
const IMAGE_TOKENS = 2048;
export function tokens(text) {
  const other = (text.match(/[^\x00-\x7f]/g) || []).length;
  return Math.ceil((text.length - other) / 3.5 + other / 1.2);
}
const messageTokens = (messages) => messages.reduce((n, m) => n + 8 + (typeof m.content === "string" ? tokens(m.content)
  : m.content.reduce((k, c) => k + (c.type === "text" ? tokens(c.text) : IMAGE_TOKENS), 0)), 0);
const usable = (p) => Math.floor(p.tpm * 0.95);

const words = (t) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);

/**
 * The parts of a document that best match a question, in their order, within `room` tokens.
 * [Page N] markers are kept so the answer can still say which page it came from.
 */
export function excerpt(text, question, room) {
  if (tokens(text) <= room) return text;
  const parts = [];
  let page = "";
  for (const block of text.split(/(?=\[Page \d+\])/)) {
    page = block.match(/^\[Page \d+\]/)?.[0] || page;
    const body = block.replace(/^\[Page \d+\]\s*/, "");
    for (let i = 0; i < body.length; i += 1200) parts.push({ page, body: body.slice(i, i + 1200), at: parts.length });
  }
  const asked = [...words(question)];
  const found = parts.map((p) => words(p.body));
  // A word that is in few parts says more about where the answer is than one that is everywhere.
  const worth = new Map(asked.map((w) => [w, Math.log(1 + parts.length / (1 + found.filter((f) => f.has(w)).length))]));
  const ranked = parts.map((p, i) => ({ ...p, score: asked.reduce((n, w) => n + (found[i].has(w) ? worth.get(w) : 0), 0) }))
    .sort((a, b) => b.score - a.score || a.at - b.at);
  const kept = [];
  for (const p of ranked) {
    const cost = tokens(p.body) + 8;
    if (cost > room) continue;
    room -= cost;
    kept.push(p);
  }
  let last = "";
  return kept.sort((a, b) => a.at - b.at).map((p) => {
    const head = p.page && p.page !== last ? `${p.page}\n` : "";
    last = p.page;
    return head + p.body;
  }).join("\n");
}

export class BackupError extends Error {
  constructor(status, detail) {
    super(`Backup AI error ${status}: ${detail}`);
    this.status = status;
  }
}

async function complete(p, messages, { json = false, maxTokens = 8000, minTokens = 1000, deadline }) {
  if (p.tpm) {
    // Groq turns away a request that is bigger than its limit, so don't send one that can't fit.
    const left = usable(p) - messageTokens(messages);
    if (left < minTokens) throw new BackupError(413, `${p.name}: too long for its free limit`);
    maxTokens = Math.min(maxTokens, left);
  }
  const left = deadline - Date.now();
  if (left < 10_000) throw new BackupError(504, "no time left");
  const res = await fetch(p.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
    body: JSON.stringify({
      model: p.model,
      messages,
      [p.name === "groq" ? "max_completion_tokens" : "max_tokens"]: maxTokens,
      temperature: 0.3,
      ...(json ? { response_format: { type: "json_object" } } : {}),
      ...p.extra,
    }),
    signal: AbortSignal.timeout(Math.min(150_000, left)),
  });
  if (!res.ok) throw new BackupError(res.status, `${p.name}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new BackupError(502, `${p.name}: empty answer`);
  return text;
}

/** Tries each backup in turn. run(provider) returns a result or null (unusable); errors move on to the next. */
async function eachProvider(what, run, filter = () => true) {
  let last = new BackupError(503, "no backup AI is set up");
  for (const p of providers().filter(filter)) {
    try {
      const out = await run(p);
      if (out != null) {
        console.error(`${what}: answered by backup AI ${p.name} (${p.model})`);
        return out;
      }
      last = new BackupError(502, `${p.name}: unusable answer`);
    } catch (e) {
      last = e;
    }
    console.error(`${what}: backup AI ${p.name} failed:`, last.message.slice(0, 300));
  }
  throw last;
}

const docSystem = (instructions, title, text) =>
  `${instructions}\n\n<document title="${String(title || "Untitled").replace(/"/g, "'")}">\n${text}\n</document>`;

function parseJson(raw) {
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    let obj = JSON.parse(raw.slice(a, b + 1));
    if (obj && !obj.summary && !obj.questions && !obj.results) {
      const inner = Object.values(obj).find((v) => v && typeof v === "object" && v.summary);
      if (inner) obj = inner;
    }
    return fixLatex(obj);
  } catch {
    return null;
  }
}

/**
 * A JSON answer (study set, exam, marking) from the first backup AI whose answer passes check().
 * pick: the answer only needs the parts of the document that match `ask`, so a small AI may get just those.
 */
export function backupJson(instructions, schema, title, text, check, ask, deadline, pick = false) {
  const shape = `\n\nReply with one JSON object only, no other text, using exactly this JSON shape (JSON Schema):\n${JSON.stringify(schema)}`;
  const need = 2500;
  return eachProvider("study set", async (p) => {
    const part = p.tpm && pick ? excerpt(text, ask, usable(p) - need - 50 - tokens(docSystem(instructions, title, "") + shape + ask)) : text;
    const system = docSystem(instructions, title, part) + shape;
    const raw = await complete(p, [{ role: "system", content: system }, { role: "user", content: ask }], { json: true, maxTokens: 16000, minTokens: need, deadline });
    return check(parseJson(raw));
  });
}

/** A chat answer (whole, not streamed) from the first backup AI that answers. */
export function backupChat(instructions, title, text, messages, deadline) {
  return eachProvider("chat", (p) => {
    if (!p.tpm) return complete(p, [{ role: "system", content: docSystem(instructions, title, text) }, ...messages], { maxTokens: 4000, deadline });
    // A small allowance: the last few messages, and the pages that match what was asked.
    const recent = messages.slice(-3).map((m, i, all) => ({ role: m.role, content: i === all.length - 1 ? m.content : m.content.slice(-800) }));
    const asked = messages.filter((m) => m.role === "user").slice(-2).map((m) => m.content).join(" ");
    const note = "\nThe document may be shortened to the parts that match the question. If the answer isn't in them, say you couldn't find it in the part you can see.";
    const reply = 1500;
    const room = usable(p) - reply - 50 - messageTokens([{ content: docSystem(instructions + note, title, "") }, ...recent]);
    return complete(p, [{ role: "system", content: docSystem(instructions + note, title, excerpt(text, asked, room)) }, ...recent], { maxTokens: reply, deadline });
  });
}

/** Reads photos of pages with a backup AI that can see images. Returns one text per image. */
export function backupReadPages(images, prompt, deadline) {
  return eachProvider("read", async (p) => {
    const content = [{ type: "text", text: prompt }];
    images.forEach((img, i) => {
      content.push({ type: "text", text: `Image ${i + 1}:` });
      content.push({ type: "image_url", image_url: p.imageUrl(`data:${img.mimeType};base64,${img.data}`) });
    });
    const raw = await complete(p, [{ role: "user", content }], { json: true, maxTokens: 16000, deadline });
    const pages = parseJson(raw)?.pages;
    return Array.isArray(pages) ? pages.map((t) => String(t ?? "")) : null;
  }, sees(images.length));
}

/** Writes down a voice note with Groq's free Whisper model. */
export async function backupTranscribe(audioBase64, mimeType, title) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new BackupError(503, "no backup for voice notes");
  const form = new FormData();
  const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : "webm";
  form.append("file", new Blob([Buffer.from(audioBase64, "base64")], { type: mimeType }), `note.${ext}`);
  form.append("model", process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo");
  form.append("response_format", "json");
  if (title) form.append("prompt", `A student's question about "${String(title).slice(0, 150)}".`);
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(40_000),
  });
  if (!res.ok) throw new BackupError(res.status, `groq whisper: ${(await res.text()).slice(0, 300)}`);
  console.error("transcribe: answered by backup AI groq whisper");
  return String((await res.json()).text || "").trim();
}

/** A JSON answer about some pictures (marking a photo of working) from a backup AI that can see images. */
export function backupVisionJson(images, prompt, schema, check, deadline) {
  return eachProvider("vision", async (p) => {
    const content = [{ type: "text", text: `${prompt}\n\nReply with one JSON object only, using exactly this JSON shape (JSON Schema):\n${JSON.stringify(schema)}` }];
    images.forEach((img, i) => {
      content.push({ type: "text", text: `Photo ${i + 1}:` });
      content.push({ type: "image_url", image_url: p.imageUrl(`data:${img.mimeType};base64,${img.data}`) });
    });
    return check(parseJson(await complete(p, [{ role: "user", content }], { json: true, maxTokens: 8000, deadline })));
  }, sees(images.length));
}
