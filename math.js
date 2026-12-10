// Shows math properly: the AI writes expressions in LaTeX, e.g. \(x^2\), \(\frac{a}{b}\) or
// $$x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}$$, and this turns them into real math (x², fractions,
// roots) with KaTeX. KaTeX is only downloaded when a page actually has math on it.
// It also turns the same LaTeX into words for reading out loud ("x squared").

// $$…$$ and \[…\] are shown on their own line; \(…\) and $…$ inside the sentence.
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;

/** A single-$ pair is only math when it looks like math, so "$5 and $10" stays money. */
function looksLikeMath(inner) {
  if (/^\s|\s$/.test(inner)) return false;
  if (/^\d[\d,.]*$/.test(inner)) return false;
  return /[\\^_=+\-*/<>(){}|]|^[a-zA-Z]$|\d[a-zA-Z]|[a-zA-Z]\d/.test(inner);
}

/** Splits text into plain and math pieces: [{text}|{tex, display}]. */
export function splitMath(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(MATH)) {
    const [whole, dd, brack, paren, single] = m;
    if (single != null && !looksLikeMath(single)) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ tex: (dd ?? brack ?? paren ?? single).trim(), display: dd != null || brack != null, raw: whole });
    at = m.index + whole.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

export const hasMath = (text) => splitMath(text).some((p) => p.tex);

let katex = null;
function loadKatex() {
  katex ??= (async () => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("./vendor/katex/katex.min.css", import.meta.url).href;
    document.head.append(css);
    return (await import("./vendor/katex/katex.mjs")).default;
  })();
  return katex;
}

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);

/** Replaces the math in every text node under root with rendered math. */
export async function renderMath(root) {
  if (!root || !hasMath(root.textContent || "")) return;
  const k = await loadKatex();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      for (let p = n.parentElement; p && p !== root.parentElement; p = p.parentElement) {
        if (SKIP.has(p.tagName) || p.classList.contains("katex") || p.isContentEditable) return NodeFilter.FILTER_REJECT;
      }
      return hasMath(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (!node.isConnected) continue;
    const frag = document.createDocumentFragment();
    for (const part of splitMath(node.data)) {
      if (!part.tex) { frag.append(part.text); continue; }
      const span = document.createElement("span");
      span.className = part.display ? "math math-block" : "math";
      try {
        k.render(part.tex, span, { displayMode: part.display, throwOnError: true, strict: "ignore", output: "htmlAndMathml" });
      } catch {
        span.textContent = part.raw; // not valid LaTeX: show it as it was written
        span.className = "math math-bad";
      }
      frag.append(span);
    }
    node.replaceWith(frag);
  }
}

/** Keeps rendering math in root whenever its content changes (summary, cards, quiz, exam, chat). */
export function watchMath(root) {
  let queued = false;
  const run = () => {
    queued = false;
    renderMath(root).catch(() => {});
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  }).observe(root, { childList: true, subtree: true, characterData: true });
  run();
}

/* ---------------- math as words, for reading out loud ---------------- */

const SYMBOLS = {
  "\\times": " times ", "\\cdot": " times ", "\\div": " divided by ", "\\pm": " plus or minus ", "\\mp": " minus or plus ",
  "\\le": " is less than or equal to ", "\\leq": " is less than or equal to ", "\\ge": " is greater than or equal to ",
  "\\geq": " is greater than or equal to ", "\\neq": " is not equal to ", "\\ne": " is not equal to ", "\\approx": " is about ",
  "\\infty": " infinity ", "\\to": " tends to ", "\\rightarrow": " gives ", "\\Rightarrow": " so ", "\\therefore": " therefore ",
  "\\pi": " pi ", "\\theta": " theta ", "\\alpha": " alpha ", "\\beta": " beta ", "\\gamma": " gamma ", "\\delta": " delta ",
  "\\Delta": " delta ", "\\lambda": " lambda ", "\\mu": " mu ", "\\sigma": " sigma ", "\\Sigma": " the sum of ", "\\sum": " the sum of ",
  "\\int": " the integral of ", "\\omega": " omega ", "\\phi": " phi ", "\\degree": " degrees ", "\\circ": " degrees ", "\\%": " percent ",
  "\\sin": " sine ", "\\cos": " cos ", "\\tan": " tan ", "\\log": " log ", "\\ln": " natural log ", "\\lim": " the limit ",
};
const POWERS = { 2: "squared", 3: "cubed" };

/** Turns one LaTeX expression into words: \frac{1}{2}x^2 → "1 over 2 x squared". */
export function texToWords(tex) {
  let s = ` ${tex} `;
  // innermost first, so nested fractions and roots come out right
  for (let i = 0; i < 6; i++) {
    s = s
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, " $1 over $2 ")
      .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, " the $1th root of $2 ")
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, " the square root of $1 ")
      .replace(/\^\s*\{([^{}]*)\}/g, (_, p) => (POWERS[p.trim()] ? ` ${POWERS[p.trim()]} ` : ` to the power of ${p} `))
      .replace(/_\s*\{([^{}]*)\}/g, " sub $1 ")
      .replace(/\\(?:text|mathrm|mathbf|operatorname|left|right)\s*\{([^{}]*)\}/g, " $1 ");
  }
  s = s
    .replace(/\^\s*([0-9a-zA-Z])/g, (_, p) => (POWERS[p] ? ` ${POWERS[p]} ` : ` to the power of ${p} `))
    .replace(/_\s*([0-9a-zA-Z])/g, " sub $1 ")
    .replace(/\\[a-zA-Z]+|\\%/g, (c) => SYMBOLS[c] ?? " ")
    .replace(/\\left|\\right|\\,|\\;|\\!|\\ /g, " ")
    .replace(/\s*=\s*/g, " equals ")
    .replace(/\s*\+\s*/g, " plus ")
    .replace(/(\S)\s*-\s*/g, "$1 minus ")
    .replace(/^\s*-\s*/, " minus ")
    .replace(/\s*<\s*/g, " is less than ")
    .replace(/\s*>\s*/g, " is greater than ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ");
  return s.trim();
}

/** Replaces every math piece in a text with words. */
export const mathToWords = (text) => splitMath(text).map((p) => (p.tex ? ` ${texToWords(p.tex)} ` : p.text)).join("");
