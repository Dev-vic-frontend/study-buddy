// Backup AIs from other companies, used when every Gemini model is busy. Each one is free to
// sign up for and is only used if its key is set in Vercel:
//   MISTRAL_API_KEY     Mistral (console.mistral.ai, free "Experiment" plan): long PDFs and photos
//   GROQ_API_KEY        Groq (console.groq.com, free plan): fast; also writes down voice notes
//   OPENROUTER_API_KEY  OpenRouter (openrouter.ai, free models): picks a free model that is up
// Models can be changed with MISTRAL_MODEL, GROQ_MODEL and OPENROUTER_MODEL.
// They are tried in that order; the first good answer wins.
import { fixLatex } from "./_math.js";

function providers() {
  return [
    {
      name: "mistral", key: process.env.MISTRAL_API_KEY, url: "https://api.mistral.ai/v1/chat/completions",
      model: process.env.MISTRAL_MODEL || "mistral-small-latest", vision: true, imageUrl: (u) => u,
    },
    {
      name: "groq", key: process.env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1/chat/completions",
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b", vision: false,
    },
    {
      name: "openrouter", key: process.env.OPENROUTER_API_KEY, url: "https://openrouter.ai/api/v1/chat/completions",
      model: process.env.OPENROUTER_MODEL || "openrouter/free", vision: true, imageUrl: (u) => ({ url: u }),
    },
  ].filter((p) => p.key);
}

export const hasBackup = () => providers().length > 0;

export class BackupError extends Error {
  constructor(status, detail) {
    super(`Backup AI error ${status}: ${detail}`);
    this.status = status;
  }
}

async function complete(p, messages, { json = false, maxTokens = 8000, deadline }) {
  const left = deadline - Date.now();
  if (left < 10_000) throw new BackupError(504, "no time left");
  const res = await fetch(p.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
    body: JSON.stringify({
      model: p.model,
      messages,
      max_tokens: maxTokens,
      temperature: 0.3,
      ...(json ? { response_format: { type: "json_object" } } : {}),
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

/** A JSON answer (study set, exam, marking) from the first backup AI whose answer passes check(). */
export function backupJson(instructions, schema, title, text, check, ask, deadline) {
  const system = `${docSystem(instructions, title, text)}\n\nReply with one JSON object only, no other text, using exactly this JSON shape (JSON Schema):\n${JSON.stringify(schema)}`;
  return eachProvider("study set", async (p) => {
    const raw = await complete(p, [{ role: "system", content: system }, { role: "user", content: ask }], { json: true, maxTokens: 16000, deadline });
    return check(parseJson(raw));
  });
}

/** A chat answer (whole, not streamed) from the first backup AI that answers. */
export function backupChat(instructions, title, text, messages, deadline) {
  return eachProvider("chat", (p) => complete(p, [{ role: "system", content: docSystem(instructions, title, text) }, ...messages], { maxTokens: 4000, deadline }));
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
  }, (p) => p.vision);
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
  }, (p) => p.vision);
}
