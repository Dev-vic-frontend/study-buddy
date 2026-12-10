// Saves parts of a study set as a PDF: builds a clean, printable page (real math, light colours)
// in a hidden frame and opens the browser's print window, where "Save as PDF" saves the file.
import { renderMath } from "./math.js";

const CSS = `
  @page { size: A4; margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  body { font: 11.5pt/1.55 "Segoe UI", Roboto, Arial, sans-serif; color: #1a1a2e; margin: 0; }
  header { border-bottom: 3px solid #8b5cf6; padding-bottom: 8px; margin-bottom: 18px; }
  header h1 { font-size: 22pt; margin: 0 0 4px; }
  header p { margin: 0; color: #666; font-size: 9.5pt; }
  h2 { font-size: 14pt; color: #6d28d9; margin: 22px 0 8px; break-after: avoid; }
  h3 { font-size: 12.5pt; margin: 18px 0 6px; break-after: avoid; }
  p { margin: 0 0 8px; }
  ul, ol { margin: 0 0 10px; padding-left: 22px; }
  li { margin-bottom: 4px; }
  .toc li { margin-bottom: 2px; }
  .worked { border: 1px solid #ddd6fe; background: #f5f3ff; border-radius: 8px; padding: 10px 12px; margin: 10px 0; break-inside: avoid; }
  .worked-tag { font-weight: 700; color: #6d28d9; margin-bottom: 4px; }
  .formula { border-bottom: 1px solid #eee; padding: 8px 0; break-inside: avoid; }
  .formula-name { font-weight: 700; }
  .formula-meaning { color: #555; font-size: 10pt; }
  dt { font-weight: 700; margin-top: 8px; }
  dd { margin: 0 0 4px; }
  .math-block, .katex-display { margin: 6px 0; overflow: visible; }
  .box { border: 1px solid #ddd; border-radius: 8px; padding: 10px 12px; margin: 0 0 10px; break-inside: avoid; }
  .box .num { font-weight: 700; color: #6d28d9; }
  .fc-a { border-top: 1px dashed #ccc; margin-top: 8px; padding-top: 8px; color: #333; }
  .opts { list-style: none; padding-left: 4px; margin: 6px 0 0; }
  .opts li { margin-bottom: 3px; }
  .key { break-before: page; }
  .key .box { padding: 7px 12px; }
  .ok { border-left: 5px solid #22c55e; } .part { border-left: 5px solid #f59e0b; } .no { border-left: 5px solid #ef4444; }
  .score { font-size: 13pt; margin-bottom: 12px; }
  .muted { color: #666; font-size: 10pt; }
  footer { margin-top: 26px; padding-top: 8px; border-top: 1px solid #eee; color: #888; font-size: 9pt; text-align: center; }
`;

export const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Draws the math in a piece of HTML (made from the AI's text) and returns the result. */
export async function withMath(html) {
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:760px";
  box.innerHTML = html;
  document.body.append(box);
  try {
    await renderMath(box);
    return box.innerHTML;
  } finally {
    box.remove();
  }
}

/**
 * Opens the print window for a PDF.
 * title: the document's title; kind: "Summary", "Flashcards"…; body: HTML with math already drawn.
 * bare: no Study Buddy header or footer (a lecturer's own document); css: extra styles.
 */
export async function savePdf({ title, kind, body, toast, bare = false, css = "" }) {
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${location.origin}/">
    <title>${esc(title)} - ${esc(kind)}</title>
    <link rel="stylesheet" href="vendor/katex/katex.min.css"><style>${CSS}${css}</style></head>
    <body>${bare ? "" : `<header><h1>${esc(title)}</h1><p>${esc(kind)} made with Study Buddy · ${date}</p></header>`}${body}
    ${bare ? "" : `<footer>Made with Study Buddy · ${esc(location.host)}</footer>`}</body></html>`;

  document.getElementById("pdf-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "pdf-frame";
  frame.title = `${kind} PDF`;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  // wait for the math fonts and styles, then open the print window
  await new Promise((r) => (doc.readyState === "complete" ? r() : frame.addEventListener("load", r, { once: true })));
  await Promise.race([doc.fonts?.ready, new Promise((r) => setTimeout(r, 4000))]);
  const old = document.title;
  document.title = `${title} - ${kind}`; // some browsers name the PDF after the main page
  toast?.('In the window that opens, choose "Save as PDF" to download it.', "📄");
  frame.contentWindow.focus();
  frame.contentWindow.print();
  document.title = old;
}

/** Runs a PDF download from a button: the button is disabled while it works. */
export async function fromButton(btn, make, toast) {
  btn.disabled = true;
  try {
    await make();
  } catch (e) {
    console.warn(e);
    toast?.("Couldn't prepare the PDF. Please try again.", "⚠️");
  } finally {
    btn.disabled = false;
  }
}

const LETTERS = "ABCDEFGH";

/** Flashcards: each card's question with its answer under it. */
export async function flashcardsBody(cards) {
  return withMath(`<h2>Flashcards (${cards.length})</h2>` + cards.map((c, i) =>
    `<div class="box"><div><span class="num">${i + 1}.</span> ${esc(c.front)}</div><div class="fc-a"><b>Answer:</b> ${esc(c.back)}</div></div>`).join(""));
}

/** Quiz: the questions to answer on paper, then the answer key on a new page. */
export async function quizBody(qs) {
  const questions = qs.map((q, i) =>
    `<div class="box"><div><span class="num">${i + 1}.</span> ${esc(q.question)}</div><ul class="opts">${q.options.map((o, k) => `<li>${LETTERS[k]}. ${esc(o)}</li>`).join("")}</ul></div>`).join("");
  const key = qs.map((q, i) =>
    `<div class="box"><b>${i + 1}. ${LETTERS[q.answer_index]}</b> · ${esc(q.options[q.answer_index])}${q.explanation ? `<div class="muted">${esc(q.explanation)}</div>` : ""}</div>`).join("");
  return withMath(`<h2>Quiz (${qs.length} questions)</h2><p class="muted">Write down your answers, then check them with the answer key at the end.</p>${questions}<div class="key"><h2>Answer key</h2>${key}</div>`);
}
