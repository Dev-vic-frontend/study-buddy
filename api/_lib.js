// Shared helpers for the API routes. Files starting with "_" are not routes on Vercel.
import Anthropic from "@anthropic-ai/sdk";
import { geminiErrorMessage } from "./_gemini.js";

export const MODEL = "claude-opus-5-5";
export const MAX_DOC_CHARS = 400_000; // ~100k tokens; the browser trims longer PDFs and tells the user
export const MAX_QUESTION_CHARS = 2_000;
export const MAX_CHAT_TURNS = 30;

/** Which AI is used: Claude if its key is set, else free Gemini, else demo mode. */
export function provider() {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "demo";
}

export function isDemo() {
  return provider() === "demo";
}

let client;
export function claude() {
  client ??= new Anthropic();
  return client;
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(message, status = 400) {
  return json({ error: message }, status);
}

/** Validates the document part of a request body. Returns an error string or null. */
export function checkDocument(body) {
  if (!body || typeof body !== "object") return "Invalid request.";
  if (typeof body.text !== "string" || body.text.trim().length < 200) {
    return "This PDF has too little readable text. If it's a scan or photos, try a PDF with selectable text.";
  }
  if (body.text.length > MAX_DOC_CHARS) return "This document is too long.";
  if (body.title != null && (typeof body.title !== "string" || body.title.length > 200)) return "Invalid title.";
  return null;
}

/**
 * The document goes in the system prompt, after the fixed instructions, with a cache
 * breakpoint, so follow-up chat questions on the same document reuse the cached prefix.
 */
export function documentSystem(instructions, title, text) {
  return [
    { type: "text", text: instructions },
    {
      type: "text",
      text: `<document title="${escapeAttr(title || "Untitled")}">\n${text}\n</document>`,
      cache_control: { type: "ephemeral" },
    },
  ];
}

function escapeAttr(s) {
  return String(s).replace(/[<>"&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", '"': "&quot;", "&": "&amp;" })[c]);
}

/** Maps SDK errors to a message that is safe and useful to show to a student. */
export function apiErrorMessage(error) {
  const gemini = geminiErrorMessage(error);
  if (gemini) return gemini;
  if (error instanceof Anthropic.RateLimitError) return ["The AI is busy right now. Please try again in a minute.", 429];
  if (error instanceof Anthropic.AuthenticationError) return ["The AI service isn't set up correctly (bad API key).", 500];
  if (error instanceof Anthropic.BadRequestError) return ["The AI couldn't process this document. Try a shorter PDF.", 400];
  if (error instanceof Anthropic.APIConnectionError) return ["Couldn't reach the AI service. Please try again.", 502];
  if (error instanceof Anthropic.APIError) return ["The AI service had a problem. Please try again.", 502];
  return ["Something went wrong. Please try again.", 500];
}
