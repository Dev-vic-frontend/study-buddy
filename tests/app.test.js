import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

delete process.env.ANTHROPIC_API_KEY; // run the API in demo mode

const sample = await readFile(new URL("../samples/photosynthesis.html", import.meta.url), "utf8");
const TEXT = sample.replace(/<style[\s\S]*?<\/style>/, "").replace(/<\/(p|h1|h2)>/g, "\n").replace(/<[^>]+>/g, "").trim();

const post = (body) => new Request("http://x/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

test("demo study set has a summary, flashcards and a valid quiz", async () => {
  const { POST } = await import("../api/study.js");
  const res = await POST(post({ title: "Photosynthesis", text: TEXT }));
  assert.equal(res.status, 200);
  const set = await res.json();
  assert.equal(set.demo, true);
  assert.ok(set.summary.key_points.length >= 5);
  assert.ok(set.summary.key_terms.some((t) => t.term === "Chlorophyll"));
  assert.ok(set.flashcards.length >= 5);
  assert.ok(set.quiz.length >= 4);
  for (const q of set.quiz) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4, "options are distinct");
    assert.ok(q.answer_index >= 0 && q.answer_index < 4);
  }
});

test("study rejects bad input", async () => {
  const { POST } = await import("../api/study.js");
  assert.equal((await POST(post("not json"))).status, 400);
  assert.equal((await POST(post({ text: "short" }))).status, 400);
  assert.equal((await POST(post({ text: "x".repeat(400_001) }))).status, 400);
});

test("demo chat streams an answer with matching passages", async () => {
  const { POST } = await import("../api/chat.js");
  const res = await POST(post({ title: "P", text: TEXT, messages: [{ role: "user", content: "Where does the Calvin cycle happen?" }] }));
  assert.equal(res.status, 200);
  const answer = await res.text();
  assert.match(answer, /Demo mode/);
  assert.match(answer, /stroma/);
});

test("chat rejects malformed conversations", async () => {
  const { POST } = await import("../api/chat.js");
  const bad = [
    [],
    [{ role: "assistant", content: "hi" }],
    [{ role: "user", content: "a" }, { role: "assistant", content: "b" }],
    [{ role: "user", content: "x".repeat(2001) }],
  ];
  for (const messages of bad) assert.equal((await POST(post({ text: TEXT, messages }))).status, 400);
});

test("markdown renderer escapes HTML", async () => {
  const { renderMarkdown } = await import("../markdown.js");
  const html = renderMarkdown("**Bold** <img src=x onerror=alert(1)>\n\n- one\n- two\n\n> quote");
  assert.ok(html.includes("<strong>Bold</strong>"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("<ul><li>one</li><li>two</li></ul>"));
  assert.ok(html.includes("<blockquote>quote</blockquote>"));
});
