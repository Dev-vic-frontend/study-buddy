// Math support shared by the AI endpoints: how the AI must write math (LaTeX, shown as real
// math in the app), and a repair for LaTeX that got mangled by JSON escaping.

export const MATH_RULES = String.raw`Math and formulas:
- Whenever you write a mathematical expression, equation, formula or calculation, write it in LaTeX: inside a sentence as \( ... \), and an equation on its own line as $$ ... $$. The app shows it as real math.
- Examples: \(x^2 - 5x + 6 = 0\), \(\frac{3}{4}\), \(\sqrt{b^2 - 4ac}\), \(a_n = a_1 + (n-1)d\), \(2 \times 10^{3}\), \(45^\circ\), \(\pi r^2\), $$x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$$
- Every expression must be inside \( \) or $$ $$, also in quiz options, flashcard backs, formula fields and short answers: write \(e^{3x}\), never bare e^{3x} or \frac{a}{b}.
- Never write math as plain text such as x^2, x2, x**2, sqrt(x) or "x raised to 2". Write money as "USD 5" or "5 dollars", never with a $ sign.
- The document's text was copied out of a PDF, so its math may look broken: powers may appear as x^2, x^(n+1) or even x2, subscripts as a_n or an, fractions as 1/2, and some symbols may be missing. Work out what the author meant and write it correctly.`;

// In JSON, "\t", "\f", "\b", "\r" and "\n" are escapes, so LaTeX like \times, \frac, \beta,
// \right or \neq can arrive as a tab, form feed, backspace, return or new line plus letters.
function fixString(s) {
  return s
    .replace(/\f/g, "\\f")
    .replace(/\x08/g, "\\b")
    .replace(/\t(?=[a-zA-Z])/g, "\\t")
    .replace(/\r(?=[a-zA-Z])/g, "\\r")
    .replace(/\n(?=(?:eq|abla|u|ot|exists|eg|leq|geq|parallel)(?![a-zA-Z]))/g, "\\n");
}

/** Repairs LaTeX in every string of a parsed AI reply. */
export function fixLatex(value) {
  if (typeof value === "string") return fixString(value);
  if (Array.isArray(value)) return value.map(fixLatex);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixLatex(v)]));
  return value;
}
