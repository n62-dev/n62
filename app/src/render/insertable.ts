// SPDX-License-Identifier: GPL-3.0-or-later
// L5: a history result put back on the entry line. The result's display LaTeX is turned into what our
// keyboard would have typed (constants as MathLive writes them), and wrapped in brackets when it is a sum
// or difference, so that 2× then a tapped x+1 means 2(x+1), or starts with a minus (R746), so that a tapped −5/6
// then x² means (−5/6)².

/** Top-level + or − after the first character, or a leading − (outside every group and bracket). */
function hasTopLevelSum(s: string): boolean {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") {
      // a command name (\left, \right, \frac ...); the bracket after \left( / \right) is counted below
      const at = i;
      while (i + 1 < s.length && /[A-Za-z]/.test(s[i + 1] as string)) i++;
      const name = s.slice(at + 1, i + 1);
      if (name === "begin") depth++; // R746: a matrix's cells (`\mathrm{-2} & 1`) are inside it
      else if (name === "end") depth--;
    } else if (s[i] === "{" || s[i] === "(" || s[i] === "[") depth++; // R746: a vector's elements are inside it
    else if (s[i] === "}" || s[i] === ")" || s[i] === "]") depth--;
    else if (depth === 0 && (i > 0 || s[i] === "-") && (s[i] === "+" || s[i] === "-")) return true; // 10^{-7}: inside braces
  }
  return false;
}

/**
 * R580: the drawn series remainder `O\left(x^{7}\right)` goes back on the line as Giac's term, `x^{7}\operatorname{order\_size}\left(x\right)`
 * (the line reads O as a letter: O·(x⁷) would be a wrong value). The base is the one letter, or the bracket of an expansion about a point.
 */
function orderTerms(s: string): string {
  const head = "O\\left(";
  let out = "";
  let i = 0;
  for (let at = s.indexOf(head); at >= 0; at = s.indexOf(head, i)) {
    if (at > 0 && /[A-Za-z\\]/.test(s.charAt(at - 1))) {
      out += s.slice(i, at + head.length);
      i = at + head.length;
      continue;
    }
    let depth = 1;
    let j = at + head.length;
    for (; j < s.length && depth > 0; j++) {
      if (s.startsWith("\\left(", j)) depth++;
      else if (s.startsWith("\\right)", j) && --depth === 0) break;
    }
    const inner = depth === 0 ? s.slice(at + head.length, j) : "";
    const m = /^(?:([A-Za-z])|\\left\((.+)\\right\))(?:\^\{[^{}]*\})?$/.exec(inner);
    if (!m) {
      out += s.slice(i, at + head.length);
      i = at + head.length;
      continue;
    }
    out += `${s.slice(i, at)}${inner}\\operatorname{order\\_size}\\left(${m[1] ?? m[2]}\\right)`;
    i = j + "\\right)".length;
  }
  return out + s.slice(i);
}

export function resultToEntry(latex: string): string {
  const s = orderTerms(latex.trim())
    .replace(/\\mathrm\{i\}/g, "\\imaginaryI")
    .replace(/\\mathrm\{e\}/g, "\\exponentialE")
    .replace(/\\mathrm\{(-?\d+)\}/g, "$1"); // R746: Giac's `\frac{\mathrm{-5}}{6}` is the number −5, not a name
  return hasTopLevelSum(s) ? `\\left(${s}\\right)` : s;
}

