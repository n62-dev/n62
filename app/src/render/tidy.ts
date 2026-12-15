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
import { names } from "../engine/giacPrintStart.ts";
import { pairLatex } from "../engine/nameRegistryStart.ts";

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
 * R580: a series ends in Giac's remainder, `x^n*order_size(x)`: the term O(xⁿ). One rule in three dialects: the latex
 * tidyGiacLatex draws, the text Copy as shown gives (orderText), and the way back from the drawn latex to the line
 * (orderBack). `head` opens the call, `open`/`close` bracket a base, `pow` finds an exponent at the end of the factor.
 */
interface OrderDialect {
  head: string;
  open: string;
  close: string;
  pow: RegExp;
  of: (base: string, n: string | undefined) => string;
}
/** Drawn: the name as subscriptNames has left it, the brackets sized. The O is `\mathit{O}` (italic as a letter is): the mark orderBack reads. */
const ORDER_DRAWN: OrderDialect = {
  head: String.raw`\mathrm{order}_{size}\left(`, open: String.raw`\left(`, close: String.raw`\right)`, pow: /\^\{([^{}]*)\}$/,
  of: (b, n) => String.raw`\mathit{O}\left(${b}${n ? `^{${n}}` : ""}\right)`,
};
const ORDER_TEXT: OrderDialect = { head: "order_size(", open: "(", close: ")", pow: /\^(\d+)$/, of: (b, n) => `O(${b}${n ? `^${n}` : ""})` };

/** Where the term holding index `at` starts: after the last + or − at its own bracket depth. */
function termStart(s: string, at: number): number {
  const starts = [0];
  for (let i = 0; i < at; i++) {
    const c = s.charAt(i);
    if (c === "\\") i += /^[A-Za-z]+/.exec(s.slice(i + 1))?.[0].length ?? 1;
    else if ("{([".includes(c)) starts.push(i + 1);
    else if ("})]".includes(c)) starts.length > 1 && starts.pop();
    else if (c === "+" || c === "-") starts[starts.length - 1] = i + 1;
  }
  return starts[starts.length - 1] ?? 0;
}

/**
 * The term `coefficient · base^n · order_size(base)` (the base is one letter, or the bracket of an expansion about a point)
 * becomes O(base^n): O absorbs any coefficient, whatever its shape, back to the term's own sign. Other uses of the name stay.
 */
function orderTerms(s: string, d: OrderDialect): string {
  for (let at = s.indexOf(d.head); at >= 0; at = s.indexOf(d.head, at + 1)) {
    let depth = 1;
    let i = at + d.head.length;
    for (; i < s.length && depth > 0; i++) {
      if (s.startsWith(d.open, i)) depth++;
      else if (s.startsWith(d.close, i) && --depth === 0) break;
    }
    if (depth !== 0) continue;
    const arg = s.slice(at + d.head.length, i);
    const from = termStart(s, at);
    const term = s.slice(from, at).replace(/\s*(?:\\cdot|\*)?\s*$/, "");
    const pm = d.pow.exec(term);
    const rest = pm ? term.slice(0, pm.index) : term;
    const base = /^[A-Za-z]$/.test(arg) ? arg : `${d.open}${arg}${d.close}`;
    if (!rest.endsWith(base) || /[A-Za-z0-9.\\]/.test(rest.charAt(rest.length - base.length - 1))) continue;
    const start = from + (/^\s*/.exec(s.slice(from))?.[0].length ?? 0);
    s = `${s.slice(0, start)}${d.of(base, pm?.[1])}${s.slice(i + d.close.length)}`;
    at = start;
  }
  return s;
}

/** R580: Giac's text with each series remainder as O(xⁿ) (Copy as shown); Ans and a tapped result keep Giac's text, which Giac reads back. */
export const orderText = (s: string): string => orderTerms(s, ORDER_TEXT);

/**
 * R356 (G393's drawer outside the registry): a registry pair spelled differently (σmax `sigmamax`, ΔT `DeltaT`) as its
 * display's LaTeX. The names are the printed text's (its name walk, giacPrint.ts names: strings skipped, P20), never read
 * off the LaTeX; Giac's latex() draws each one whole as `\mathrm{…}` with `\_` for `_`, which is replaced. The built-in
 * letters stay as greekNames and constantsAndLetters draw them.
 */
function pairNames(s: string, printed: string): string {
  for (const name of new Set(Array.from(names(printed, "printed"), (n) => n.name))) {
    const pair = pairLatex(name);
    if (pair !== null) s = s.split(`\\mathrm{${name.replace(/_/g, "\\_")}}`).join(pair);
  }
  return s;
}

/** Giac's latex() as drawn; `printed` (R356): the result's printed text, whose registry pairs are drawn as their displays. */
export function tidyGiacLatex(raw: string, printed?: string): string {
  let s = raw.trim();
  s = constantsAndLetters(s);
  if (printed !== undefined) s = pairNames(s, printed);
  s = notEqualCalls(s);
  s = greekNames(s);
  s = subscriptNames(s);
  // matrices
  s = s.replace(/\\left\(\\begin\{array\}\{[a-z|]*\}([\s\S]*?)\\end\{array\}\\right\)/g, (_, body: string) =>
    `\\begin{pmatrix}${body.trim()}\\end{pmatrix}`);
  s = s.replace(/\\mathrm\{(asin|acos|atan|asinh|acosh|atanh)\}/g, (_, f: string) => GIAC_FUNCS[f] as string);
  s = s.replace(/\\mathrm\{factorial\}\\left\(([^()]*)\\right\)/g, "\\left($1\\right)!");
  s = sizeBrackets(s);
  s = orderTerms(s, ORDER_DRAWN);
  s = equalitySides(s);
  s = stripFracParens(s);
  s = s.replace(/\*/g, "\\cdot ");
  s = implicitProducts(s);
  return s.replace(/\s+/g, " ").trim();
}
