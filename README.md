# Study Buddy

Turn any PDF into a study session: a plain-English **summary**, **flashcards**, a **practice quiz** with explanations, and an **AI tutor** you can ask questions about the document.

## Features

- **Upload a PDF** (drag and drop, up to 50 MB). The text is read in the browser with [PDF.js](https://mozilla.github.io/pdf.js/); the file itself is never uploaded.
- **Summary:** overview, key points in order, and key terms with definitions.
- **Flashcards:** flip with a tap or the space bar, mark "Got it" / "Still learning", then review only the cards you're still learning. Shuffle.
- **Quiz:** multiple choice with instant feedback, an explanation for each answer, a score and a review list.
- **Ask:** a streaming chat tutor that answers from your document, explains simply, and can quiz you.
- Works on phones, dark mode, and keyboard friendly. Your current study set is kept on your device.

## How it works

```
Browser (PDF.js extracts text) ──► /api/study ──► Claude (structured JSON: summary, flashcards, quiz)
                               └─► /api/chat  ──► Claude (streamed answer, document cached between questions)
```

- `api/study.js`: one Claude request with a JSON schema (structured outputs), so the response always has the right shape.
- `api/chat.js`: streams the answer as it's written. The document sits in a cached system-prompt block, so follow-up questions about the same PDF cost much less.
- Model: `claude-opus-5-5`, with server-side refusal fallbacks turned on.

### Demo mode

With no `ANTHROPIC_API_KEY` set, the app runs in **demo mode**: the summary, flashcards and quiz are built from sentences in the PDF with simple text rules, and the chat returns the most relevant passages. A banner says so. Everything else works the same, so the whole app can be tried for free.

## Run locally

```bash
npm install
npm run dev        # http://127.0.0.1:3000 (demo mode)
npm test
```

To use real AI locally, set `ANTHROPIC_API_KEY` before `npm run dev`.

## Deploy (Vercel)

```bash
vercel deploy --prod
```

Then add `ANTHROPIC_API_KEY` in the Vercel project's **Settings → Environment Variables** and redeploy. Never put the key in the code.

Optional backup AIs, used when every Gemini model is busy (each has a free plan; add only the keys you have):

| Key | Service | Used for |
|---|---|---|
| `MISTRAL_API_KEY` | Mistral (console.mistral.ai) | study sets, exams, chat, photos and scans |
| `GROQ_API_KEY` | Groq (console.groq.com) | chat, voice notes, explaining mistakes, study sets and exams from short notes (a few pages), one or two photos |
| `OPENROUTER_API_KEY` | OpenRouter (openrouter.ai) | study sets, exams, chat, photos and scans |

If no AI is available at all, the app still works: it builds a quick study set from the PDF's own sentences, and reads photos and scans on the student's device.

## Cost (with AI on)

Roughly $0.10–0.30 to build a study set from a 20-page PDF, and about 1–3 cents per chat question (less when the document is cached).

## Project structure

```
index.html        landing page
app.html, app.js  the study app (upload, summary, flashcards, quiz, chat)
markdown.js       safe Markdown rendering for chat answers
styles.css        design (light and dark)
api/              serverless functions (study, chat, status) + demo-mode helpers
vendor/           PDF.js (Apache-2.0)
samples/          sample PDF used by "Try a sample"
tests/            node --test checks
dev-server.js     local server that mimics Vercel
```

## License

MIT. PDF.js is © Mozilla, Apache-2.0 (see `vendor/pdfjs-LICENSE`).
