// SPDX-License-Identifier: GPL-3.0-or-later
// L5: a history result put back on the entry line. The result's display LaTeX is turned into what our
// keyboard would have typed (constants as MathLive writes them), and wrapped in brackets when it is more than one
// term: a sum or difference, so that 2× then a tapped x+1 means 2(x+1); a leading minus (R746), so that a tapped −5/6
// then x² means (−5/6)²; or a product (R1096), so that a tapped 2×10⁻⁹ then x² means (2×10⁻⁹)².

/** Commands that draw no factor: the factor before them stays the last one. */
const NO_FACTOR = new Set(["", "right", "end", "text", "class", "circ", "degree", "prime", "doubleprime"]);
/** Commands that draw a function's name: a bracket after one is its argument, not a second factor. */
const NAMES = new Set(["operatorname", "mathrm", "Gamma", "ln", "log", "exp", "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "coth"]);
/** Commands between two terms: what follows is not beside what came before. */
const BETWEEN = new Set(["ne", "le", "ge", "neq", "leq", "geq", "pm", "to", "rightarrow", "approx"]);

/**
 * Whether the drawn LaTeX is more than one term, outside every group and bracket: a top-level + or − after the first
 * character or a leading − (R746), or a product (R1096: × or ·, or factors side by side, as 3√2 and 2x²), of which the
 * next key would take the last factor only. Digits and a fraction right after them are a mixed number, one term.
 * `sigma`: a ± is a sum too (R1102: a chip's value under a power is all of `1.5±0.1`, not its 0.1).
 * `sum` (R1124): only a sum counts, a + or − between two terms or a ±; a product does not.
 */
function needsBrackets(s: string, sigma = false, sum = false): boolean {
  let depth = 0;
  /** The last thing read outside every group: nothing, a number's digits, a name's command, or another factor. */
  let last: "none" | "number" | "name" | "factor" = "none";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === "\\") {
      // a command name (\left, \right, \frac ...); the bracket after \left( / \right) is counted below
      const at = i;
      while (i + 1 < s.length && /[A-Za-z]/.test(s[i + 1] as string)) i++;
      const name = s.slice(at + 1, i + 1);
      if (!name && !"{}".includes(s[i + 1] ?? "")) i++; // a space (`\,`, a digit group's), `\%` or a row's end
      if (depth === 0) {
        const times = name === "times" || name === "cdot";
        if ((times && !sum) || (sigma && name === "pm")) return true;
        // (in a sum, the − after ×, · or ∡, drawn `\mathbin{\measuredangle}`, is that factor's sign)
        if (BETWEEN.has(name) || times || (sum && (name === "measuredangle" || name === "mathbin"))) last = "none";
        else if (!NO_FACTOR.has(name)) {
          const argument = last === "name" && name === "left";
          const mixed = last === "number" && /^[dt]?frac$/.test(name);
          if (!sum && last !== "none" && !argument && !mixed) return true;
          last = NAMES.has(name) ? "name" : "factor";
        }
      }
      if (name === "begin" || name === "left") depth++; // R746: a matrix's cells (`\mathrm{-2} & 1`) are inside it; |x| too
      else if (name === "end" || name === "right") depth--;
    } else if (c === "{" || c === "(" || c === "[") depth++; // R746: a vector's elements are inside it
    else if (c === "}" || c === ")" || c === "]") depth--;
    else if (c === "^" || c === "_") {
      if (depth === 0 && last === "number") last = "factor"; // 2^{x}\frac{1}{3} is a product, no mixed number
      if (s[i + 1] !== "{" && s[i + 1] !== "\\") i++; // a script of one character
    } else if (depth === 0) {
      if ((sum ? last !== "none" : i > 0 || c === "-") && (c === "+" || c === "-")) return true; // 10^{-7}: inside braces
      if (/\d/.test(c)) {
        if (!sum && last !== "none" && last !== "number") return true;
        last = "number";
      } else if (/[A-Za-z]/.test(c)) {
        if (!sum && last !== "none") return true;
        last = "factor";
      } else if (c === "," || c === "=" || c === "<" || c === ">") last = "none";
    }
  }
  return false;
}

/**
 * R580: the way back for a drawn series remainder `\mathit{O}\left(x^{7}\right)` (render/tidy.ts ORDER_DRAWN puts the \mathit on it; a user's own
 * O(x) has none and stays as it is): Giac's term `x^{7}\operatorname{order\_size}\left(x\right)`, which the line reads back (it would read O as a
 * letter). The base is a letter or the bracket of an expansion about a point. Here, not in tidy.ts: that chunk is lazy and the start chunk's pin
 * counts every name that joins a preload list (render/orderTerm.test.ts holds both sides to one table).
 */
function orderBack(s: string): string {
  return s.replace(/\\mathit\{O\}\\left\((?:([A-Za-z])|\\left\((.+?)\\right\))(\^\{[^{}]*\})?\\right\)/g, (_m, l: string | undefined, br: string | undefined, pow = "") =>
    `${l ?? `\\left(${br}\\right)`}${pow}\\operatorname{order\\_size}\\left(${l ?? br}\\right)`);
}

export function resultToEntry(latex: string): string {
  const s = typed(latex);
  return needsBrackets(s) ? `\\left(${s}\\right)` : s;
}

/** A drawn result's LaTeX with its letters and numbers as our keys write them. */
function typed(latex: string): string {
  return orderBack(latex.trim())
    .replace(/\\mathrm\{i\}/g, "\\imaginaryI")
    .replace(/\\mathrm\{e\}/g, "\\exponentialE")
    .replace(/\\mathrm\{(-?\d+)\}/g, "$1"); // R746: Giac's `\frac{\mathrm{-5}}{6}` is the number −5, not a name
}

/** R1102: a drawn value that reads as more than one term (the rule above, for a chip's symbol: entry/oneTerm.ts). */
export const moreThanOneTerm = (latex: string): boolean => needsBrackets(typed(latex), true);

/** R1124: a drawn value that is a sum, which × or ÷ beside it would cut: `3+4i`, `1.5±0.1`; not `−1.5` or `2×10⁻⁹`. */
export const drawnSum = (latex: string): boolean => needsBrackets(typed(latex), true, true);
