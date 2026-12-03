// SPDX-License-Identifier: GPL-3.0-or-later
// Tidy-up of Giac's latex() output so it reads like textbook maths (D4): implicit products, sized
// brackets, no redundant parentheses in fractions, matrices as pmatrix. The string is then drawn by
// MathLive's static renderer; raw engine text is never shown as the result.
// R40: the result row's muted digits and σ line ride in this chunk (R124: and a ⚠ row's reason line) (tidyLoad.ts onTidy tells the session): it loads
// when idle and beside each job, so they need no loader of their own in the start chunk (docs/04 8.3).
export { muter } from "./uncMute.ts";
export { sigmaOf } from "../state/sigmaLine.ts";
// R885: a unit row's value and σ drawn by one rule (Session.displayContext)
export { sigmaRow, withSigma } from "./sigmaForm.ts";
// R124: a ⚠ row's reason line (R36's words; R886: and a unit row σ's ⚠ reason) rides here too: the chunk is in before the first result, so the line is
// drawn with its row; until then its place is kept (Session.reason)
export { reasonLine as reason } from "../clipboard/whyLine.ts";

/** Index of the delimiter closing the group opened at `open` (a "{" or "\left(" or "("), or -1. */
function matchBrace(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

/** Plain ( ) become \left( \right) so brackets grow with fractions. Unbalanced input is left alone. */
function sizeBrackets(s: string): string {
  let out = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === "\\") {
      const m = /^\\(left|right)\s*(\\[{}|]|[()[\]|.])/.exec(s.slice(i));
      if (m) {
        out += m[0];
        i += m[0].length - 1;
      } else {
        const cmd = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(i))?.[0] ?? c;
        out += cmd;
        i += cmd.length - 1;
      }
    } else if (c === "(") {
      depth++;
      out += "\\left(";
    } else if (c === ")") {
      if (--depth < 0) return s;
      out += "\\right)";
    } else out += c;
  }
  return depth === 0 ? out : s;
}

/** `\frac{\left(A\right)}{...}`: the parentheses around a whole numerator or denominator are redundant. */
function stripFracParens(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const at = s.indexOf("\\frac{", i);
    if (at < 0) break;
    out += s.slice(i, at);
    const aOpen = at + 5;
    const aClose = matchBrace(s, aOpen);
    const bOpen = aClose + 1;
    const bClose = s[bOpen] === "{" ? matchBrace(s, bOpen) : -1;
    if (aClose < 0 || bClose < 0) {
      out += s.slice(at, at + 6);
      i = at + 6;
      continue;
    }
    const arg = (g: string): string => stripFracParens(unparen(g));
    out += `\\frac{${arg(s.slice(aOpen + 1, aClose))}}{${arg(s.slice(bOpen + 1, bClose))}}`;
    i = bClose + 1;
  }
  return out + s.slice(i);
}

/** "\left(X\right)" -> "X" when the parentheses enclose the whole string. */
function unparen(g: string): string {
  const t = g.trim();
  if (!t.startsWith("\\left(") || !t.endsWith("\\right)")) return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t.startsWith("\\left(", i)) depth++;
    else if (t.startsWith("\\right)", i) && --depth === 0 && i + 7 < t.length) return t;
  }
  return t.slice(6, -7).trim();
}

/**
 * R18f3: an == test that stays as typed comes back from latex() with each compound side in brackets,
 * `\left(xy\right)==2`; == binds more loosely than any side, so the brackets go (drawn xy==2, as a≠b is).
 */
function equalitySides(s: string): string {
  let depth = 0;
  let at = -1;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("\\left(", i)) {
      depth++;
      i += 5;
    } else if (s.startsWith("\\right)", i)) {
      depth--;
      i += 6;
    } else if (s[i] === "\\") i++;
    else if ("{[".includes(s.charAt(i))) depth++;
    else if ("}]".includes(s.charAt(i))) depth--;
    else if (depth === 0 && s.startsWith("==", i)) {
      if (at >= 0) return s;
      at = i++;
    }
  }
  return at < 0 ? s : `${unparen(s.slice(0, at))}==${unparen(s.slice(at + 2))}`;
}

const GIAC_FUNCS: Record<string, string> = {
  asin: "\\arcsin", acos: "\\arccos", atan: "\\arctan", asinh: "\\operatorname{arsinh}", acosh: "\\operatorname{arcosh}",
  atanh: "\\operatorname{artanh}",
};

/**
 * A product sign between a factor and a letter, command or bracket is implicit in textbook maths.
 * The left factor is a whole token: a \command (\pi, \alpha, \infty), a digit, a single letter that is not
 * the tail of a command, "}" or "\right)". A command followed by a letter keeps a space (\pi x).
 * A digit keeps its sign before a fraction: 2\frac{\pi}{7} reads as the mixed number 2 + π/7 (Home draws mixed
 * fractions that way), so it stays 2\cdot\frac{\pi}{7} (R18f3).
 */
function implicitProducts(s: string): string {
  const left = String.raw`(\\[A-Za-z]+|\d|(?<!\\[A-Za-z]*)[A-Za-z]|\}|\\right\))`;
  const right = String.raw`(?=(\\left\(|\\(?!cdot|times)[A-Za-z]+|[A-Za-z]))`;
  return s.replace(new RegExp(`${left}\\s*\\\\cdot\\s*${right}`, "g"), (m: string, l: string, r: string) =>
    /^\d$/.test(l) && r === "\\frac" ? m : l.startsWith("\\") && l !== "\\right)" && /^[A-Za-z]/.test(r) ? `${l} ` : l);
}

/**
 * Giac prints a subscripted name x_1 as `\mathrm{x\_1}` (an upright name with an escaped underscore);
 * textbook form is an italic base with a subscript, `x_{1}`. A multi-letter base stays upright.
 */
function subscriptNames(s: string): string {
  return s.replace(/\\mathrm\{([A-Za-z][A-Za-z0-9]*)\\_([A-Za-z0-9]+)\}/g, (_, base: string, sub: string) =>
    `${base.length === 1 ? base : `\\mathrm{${base}}`}_{${sub}}`);
}

/**
 * R18: the Greek names that would clash in Giac are entered as beta_, gamma_, Gamma_, epsilon_, Pi_ (input/parse.ts GREEK);
 * Giac draws them as `\beta_`, a letter with a stray subscript mark. They are the letters again, and ε and φ take the
 * shapes the palette shows (\varepsilon, \varphi).
 */
function greekNames(s: string): string {
  return s
    .replace(/\\(beta|gamma|Gamma|epsilon|Phi|Psi)_(?![A-Za-z0-9{])(?=([A-Za-z]?))/g, (_, n: string, letter: string) =>
      `\\${n === "epsilon" ? "varepsilon" : n}${letter ? " " : ""}`)
    .replace(/\\phi(?![A-Za-z])/g, "\\varphi")
    // R725: Π is the name Pi_ (Giac's Pi is π) and υ the name upsilon: Giac draws both as upright words
    .replace(/\\mathrm\{(Pi\\_|upsilon)\}(?=([A-Za-z]?))/g, (_, n: string, letter: string) => `${n === "upsilon" ? "\\upsilon" : "\\Pi"}${letter ? " " : ""}`);
}

/**
 * R67: Giac's constants are drawn upright, `\mathrm{e}^{x}` and `\mathrm{i}`, as Home draws them; latex() writes them
 * as a plain `e^` and `i` (latex(2+3*i) is `2+3*i`). The upright form keeps them apart from the letters e and i, which
 * are the names e_ and i_ (input/parse.ts LETTER_NAMES): Giac draws those `\mathrm{e\_}` and `\mathrm{i\_}`, and
 * they become the plain letters. So a result put back on the line (render/insertable.ts) reads each one as it was.
 * Must run before every rule that writes \mathrm{…} or a plain letter; text inside \mathrm{…} is skipped.
 */
function constantsAndLetters(s: string): string {
  return s
    .replace(/\\mathrm\{[^{}]*\}|(?<![A-Za-z\\])e(?=\^)|(?<![A-Za-z\\])i(?![A-Za-z])/g, (m: string) =>
      m === "e" || m === "i" ? `\\mathrm{${m}}` : m)
    .replace(/\\mathrm\{([ei])\\_\}/g, "$1");
}

/**
 * R18f1: a ≠ test that stays as typed comes back from latex() as a call, `\mathrm{!=}\left(a,b\right)`; drawn a≠b.
 * The comma that splits it is the one outside every bracket.
 */
function notEqualCalls(s: string): string {
  const head = "\\mathrm{!=}\\left(";
  for (let at = s.indexOf(head); at >= 0; at = s.indexOf(head, at + 1)) {
    let depth = 0;
    let comma = 0;
    let i = at + head.length;
    for (; i < s.length && depth >= 0; i++) {
      const c = s.charAt(i);
      depth += "([{".includes(c) ? 1 : ")]}".includes(c) ? -1 : 0;
      if (c === "," && !depth && !comma) comma = i;
    }
    // i is just past the ")" of the closing \right)
    if (depth < 0 && comma) s = `${s.slice(0, at)}${s.slice(at + head.length, comma)}\\ne ${s.slice(comma + 1, i - 7)}${s.slice(i)}`;
  }
  return s;
}

/**
 * R580: a series ends in Giac's remainder `x^{7} \mathrm{order\_size}\left(x\right)`, the term O(x⁷); drawn so
 * (`O\left(x^{7}\right)`). The base is the argument (a bare x, or `\left(x-4\right)^{6}` for an expansion about 4);
 * a coefficient before it goes: O absorbs it. Any other use of the name order_size is left as it is. Runs on the
 * sized brackets, before the products rule.
 */
function orderTerms(s: string): string {
  const head = "\\mathrm{order}_{size}\\left("; // as subscriptNames has drawn the name
  for (let at = s.indexOf(head); at >= 0; at = s.indexOf(head, at + 1)) {
    let depth = 1;
    let i = at + head.length;
    for (; i < s.length && depth > 0; i++) {
      if (s.startsWith("\\left(", i)) depth++;
      else if (s.startsWith("\\right)", i) && --depth === 0) break;
    }
    if (depth !== 0) continue;
    const arg = s.slice(at + head.length, i);
    const esc = arg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const base = /^[A-Za-z]$/.test(arg) ? esc : `\\\\left\\(${esc}\\\\right\\)`;
    const coeff = String.raw`(?:(?:\d+(?:\.\d+)?|\\frac\{[^{}]*\}\{[^{}]*\})\s*(?:\\cdot|\*)?\s*)?`;
    const m = new RegExp(`(?<![A-Za-z0-9.\\\\])${coeff}(${base})(?:\\^\\{([^{}]*)\\})?\\s*(?:\\\\cdot|\\*)?\\s*$`).exec(s.slice(0, at));
    if (!m) continue;
    const b = m[1] as string;
    const o = `O\\left(${m[2] ? `${b}^{${m[2]}}` : b}\\right)`;
    const end = i + "\\right)".length;
    s = `${s.slice(0, m.index)}${o}${s.slice(end)}`;
    at = m.index;
  }
  return s;
}

export function tidyGiacLatex(raw: string): string {
  let s = raw.trim();
  s = constantsAndLetters(s);
  s = notEqualCalls(s);
  s = greekNames(s);
  s = subscriptNames(s);
  // matrices
  s = s.replace(/\\left\(\\begin\{array\}\{[a-z|]*\}([\s\S]*?)\\end\{array\}\\right\)/g, (_, body: string) =>
    `\\begin{pmatrix}${body.trim()}\\end{pmatrix}`);
  s = s.replace(/\\mathrm\{(asin|acos|atan|asinh|acosh|atanh)\}/g, (_, f: string) => GIAC_FUNCS[f] as string);
  s = s.replace(/\\mathrm\{factorial\}\\left\(([^()]*)\\right\)/g, "\\left($1\\right)!");
  s = sizeBrackets(s);
  s = orderTerms(s);
  s = equalitySides(s);
  s = stripFracParens(s);
  s = s.replace(/\*/g, "\\cdot ");
  s = implicitProducts(s);
  return s.replace(/\s+/g, " ").trim();
}
