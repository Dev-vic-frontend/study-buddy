// Free AI option: Google Gemini through its REST API (no extra package needed).
// Used when GEMINI_API_KEY is set and ANTHROPIC_API_KEY is not.

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
// "gemini-flash-latest" always points at Google's current Flash model, which has a free tier.
// Set GEMINI_MODEL in Vercel to pin a specific model instead.
const model = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

export class GeminiError extends Error {
  constructor(status, detail) {
    super(`Gemini error ${status}: ${detail}`);
    this.status = status;
  }
}

function request(instructions, title, text, messages) {
  return {
    systemInstruction: {
      parts: [{ text: `${instructions}\n\n<document title="${String(title || "Untitled").replace(/"/g, "'")}">\n${text}\n</document>` }],
    },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
  };
}

// Free-tier models are sometimes overloaded (503) or rate limited (429): retry once,
// then fall back to the lighter Flash-Lite model before giving up.
const FALLBACK = "gemini-flash-lite-latest";
const RETRY = new Set([429, 500, 503]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, body) {
  const models = [...new Set([model(), FALLBACK])];
  let last;
  for (const m of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${BASE}/${m}:${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
      });
      if (res.ok) return res;
      last = new GeminiError(res.status, (await res.text()).slice(0, 300));
      if (!RETRY.has(res.status)) throw last;
      if (attempt === 0) await sleep(1500);
    }
  }
  throw last;
}

const partsText = (data) => (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");

/** Returns the study set as a parsed object. */
export async function geminiStudySet(instructions, schemaText, title, text) {
  const body = request(`${instructions}\n\nReply with JSON only, in exactly this shape:\n${schemaText}`, title, text, [
    { role: "user", content: "Create my study set for this document." },
  ]);
  body.generationConfig = { responseMimeType: "application/json", maxOutputTokens: 16000 };
  const data = await (await call("generateContent", body)).json();
  const reason = data.candidates?.[0]?.finishReason;
  if (!data.candidates?.length || reason === "SAFETY" || reason === "PROHIBITED_CONTENT") throw new GeminiError(422, "blocked");
  if (reason === "MAX_TOKENS") throw new GeminiError(413, "too long");
  return JSON.parse(partsText(data).replace(/^```(?:json)?\s*|\s*```$/g, ""));
}

/** Streams the chat answer, calling write() with each piece of text. */
export async function geminiChat(instructions, title, text, messages, write) {
  const body = request(instructions, title, text, messages);
  body.generationConfig = { maxOutputTokens: 4000 };
  const res = await call("streamGenerateContent?alt=sse", body);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      try {
        const piece = partsText(JSON.parse(line.slice(5)));
        if (piece) write(piece);
      } catch {
        // ignore a partial or non-JSON line
      }
    }
  }
}

export function geminiErrorMessage(error) {
  if (!(error instanceof GeminiError)) return null;
  if (error.status === 429 || error.status === 503) return ["The free AI is busy right now (too many requests). Please try again in a minute.", 429];
  if (error.status === 400 || error.status === 401 || error.status === 403) return ["The AI service isn't set up correctly (check the Gemini key).", 500];
  if (error.status === 422) return ["The AI declined to work with this document.", 422];
  if (error.status === 413) return ["The study set came out too long. Try a shorter PDF.", 422];
  return ["The AI service had a problem. Please try again.", 502];
}
