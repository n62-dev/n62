// SPDX-License-Identifier: GPL-3.0-or-later
// An entry's LaTeX as plain text (R134): what a shared session and the why line write for people. Its own module so the
// why line (in the tidy chunk) does not pull the copy code of text.ts with it.
import { balanced } from "../engine/giacPrintStart.ts";
import { noGapsOf } from "../entry/macros.ts";
import { GREEK } from "../input/insertSymbol.ts";
import { drawLatex } from "../input/products.ts";
import type { TextOptions } from "./text.ts";

/** In the text: a chip that needs its one pair where `group` writes it (the bare argument of `^` or `_`, R1097f1). */
const PAIR = "\uE003";
/** A fraction part or exponent: bare when it is one token (a bound may still be one command, `\pi`), else in brackets.
 *  The decimal comma's `{,}` is a character of its number (F672), here and in the group rules below. */
const group = (s: string): string => (s.startsWith(PAIR) ? `(${s.slice(1)})` : /^-?(?:(?:[\w.]|\{,\})+|\\[A-Za-z]+)$/.test(s) ? s : `(${s})`);
/** The function names a fraction part may start with and stay bare (`sin(x)/2`): COMMANDS' names and `sqrt`. Any other
 *  letters before a bracket are an implied product (`x(x+1)`), which keeps its brackets: `1/x(x+1)` reads as (1/x)·(x+1). */
const FUNCTIONS = new Set(
  "sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp min max gcd lcm det dim arg sqrt".split(" "),
);
/** A fraction part: a call of a known function (`sin(x)`) is one token there too; anything else is `group`'s. */
const fracPart = (s: string): string => {
  const head = /^([A-Za-z]+)\([^()]*\)$/.exec(s)?.[1];
  return head !== undefined && FUNCTIONS.has(head) ? s : group(s);
};

/** The braces of a list and of a piecewise (R306) while the groups are read: kept apart from LaTeX's `{…}`. */
const OPEN = "\uE000";
const CLOSE = "\uE001";
/** R354: the place of a product of names (input/products.ts) while the text is built; "·" at the end. */
const PRODUCT = "\uE002";

/** The LaTeX commands an entry may hold that are one character or word in plain text: the Greek letters (the Symbols
 *  palette's and the constants' and units' symbols) and its other cells (spec/keyboard.yaml `symbols:`, text.test.ts
 *  checks that every insert is here), π, the arrows. A command not in the table is left as it is. */
const COMMANDS: Readonly<Record<string, string>> = {
  ...GREEK,
  partial: "∂", int: "∫", infty: "∞", degree: "°", prime: "′", doubleprime: "″", AA: "Å", to: " → ", rightarrow: " → ",
  leq: " ≤ ", le: " ≤ ", geq: " ≥ ", ge: " ≥ ", neq: " ≠ ", ne: " ≠ ", approx: " ≈ ", equiv: " ≡ ", measuredangle: "∡", emark: "E",
  // the function names (MathLive writes `\sin`, `\log_{16}`): the name without its backslash
  ...Object.fromEntries([...FUNCTIONS, "sum", "prod", "lim"].filter((n) => n !== "sqrt").map((n) => [n, n])),
};

/** The command names the table holds (for the test that the Symbols palette is covered). */
export const PLAIN_COMMANDS: readonly string[] = Object.keys(COMMANDS);

/** The `{…}` group that starts at `s[i]` (a `{`): its content and the index after its `}`; undefined if it never closes. */
function group1(s: string, i: number): { body: string; end: number } | undefined {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") j++; // an escaped brace (`\{`) is no group
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
  }
  return undefined;
}

/** Every `\name{…}…{…}` with `argc` brace groups (the groups may hold braces), in order: where it starts and ends in `s`
 *  and the groups' text. A macro whose groups do not close is not listed. */
export function macroCalls(s: string, name: string, argc: number): { start: number; end: number; args: string[] }[] {
  const out: { start: number; end: number; args: string[] }[] = [];
  const head = new RegExp(`\\\\${name}(?![A-Za-z])`, "g");
  for (let m = head.exec(s); m; m = head.exec(s)) {
    const args: string[] = [];
    let at = m.index + m[0].length;
    while (args.length < argc && s[at] === "{") {
      const g = group1(s, at);
      if (!g) break;
      args.push(g.body);
      at = g.end;
    }
    if (args.length === argc) {
      out.push({ start: m.index, end: at, args });
      head.lastIndex = at;
    }
  }
  return out;
}

/** `\name{a}{b}` (and the like) written as its argument number `keep` (through `wrap`); repeated, so a wrapper inside a wrapper goes too. */
function unwrap(s: string, name: string, argc: number, keep: number, wrap = (body: string): string => body): string {
  let out = s;
  for (let n = 0; n < 8; n++) {
    const calls = macroCalls(out, name, argc);
    if (!calls.length) break;
    for (const c of calls.reverse()) out = out.slice(0, c.start) + wrap(c.args[keep] ?? "") + out.slice(c.end);
  }
  return out;
}

/** F672: a chip's value that reads as one term wherever it stands: an unsigned number, one letter or symbol. */
const ONE_TERM = /^(?:\d+(?:(?:\.|\{,\})\d*)?|(?:\.|\{,\})\d+|\p{L}|\\[A-Za-z]+|\\mathrm\{[A-Za-z]\})$/u;

/** A value that one pair of brackets already holds (a list, a vector, a matrix, a bracket): no second pair around it. */
function inBrackets(v: string): boolean {
  if (/^\\begin\{[a-z]*matrix\}(?:(?!\\end\{)[\s\S])*\\end\{[a-z]*matrix\}$/.test(v)) return true;
  const t = v.replace(/\\(?:left|right)(?![A-Za-z])/g, "");
  const pair = /^(?:\(([\s\S]*)\)|\[([\s\S]*)\]|\\\{([\s\S]*)\\\})$/.exec(t);
  return pair !== null && balanced(pair.slice(1).join(""), "printed"); // `(1)+(2)` is two pairs, not one
}

/** The LaTeX beside a chip as its commands and characters, the spacing left out (`\\` is a row's end, never half of `\ `). */
const pieces = (s: string): string[] => (s.match(/\\[A-Za-z]+|\\[\s\S]|[\s\S]/g) ?? []).filter((t) => !/^(?:\\[,;:!\s]|[\s~])$/.test(t));

/** R1097f1: what binds to nothing on either side: a relation, a separator, a cell's or a row's end, ±, an arrow, Store. */
const NEUTRAL = /^(?:[=<>≤≥≠≈≡,;:&±→▶]|\\\\|\\(?:lt|gt|leq?|geq?|neq?|approx|equiv|pm|to|[A-Za-z]*arrow|blacktriangleright))$/;
/** Neutral before a chip only: a plus, an opening bracket or brace (a minus is not: `5-(-1.5)`). */
const OPENS = /^(?:[+([{]|\\(?:\{|lbrace|lbrack|lfloor|lceil))$/;
/** Neutral after a chip only: a plus or minus, a closing bracket or brace, `\right` and its delimiter, an environment's end. */
const CLOSES = /^(?:[-+)\]}]|\\(?:\}|rbrace|rbrack|rfloor|rceil|right|end))$/;

/** Whether nothing before a chip binds to it. A bar opens only after `\left`: a closing one is a factor. */
function neutralBefore(s: string): boolean {
  const p = pieces(s);
  const last = p.at(-1);
  return last === undefined || NEUTRAL.test(last) || OPENS.test(last) || p.at(-2) === "\\left" || /\\begin\{[a-z]*\}\s*$/.test(s);
}

/** Whether nothing after a chip binds to it. */
function neutralAfter(s: string): boolean {
  const next = pieces(s)[0];
  return next === undefined || NEUTRAL.test(next) || CLOSES.test(next);
}

/** `s` with each `\res{k}{shown}` as its value (F672, R1097f1): in brackets unless it is one term, has its own, or stands
 *  between neutral neighbours, so what is written reads as the row computed it: a construct this module does not know costs
 *  a pair too many, never one too few. The bare argument of `^`, `_` or `\sqrt` stays a brace group. */
function chips(s: string, o: { text: boolean; decimalComma?: boolean }): string {
  return macroCalls(s, "res", 2).reduceRight((out, c) => {
    const value = c.args[1] ?? "";
    const v = noGapsOf(value, o.decimalComma);
    const before = s.slice(0, c.start);
    const after = s.slice(c.end);
    const bare = ONE_TERM.test(v) || inBrackets(v);
    const pair = o.text ? `(${value})` : `\\left(${value}\\right)`;
    const derived = o.text && /\\partial\s*$/.test(before) && /^\s*\}/.test(after); // `∂/∂x (f)`: `derivatives` writes f through `group`
    let shown: string;
    if (/(?:(?<!\\)[\^_]|\\sqrt(?:\[[^[\]]*\])?)\s*$/.test(before)) shown = `{${bare || neutralAfter(after) ? value : o.text ? PAIR + value : pair}}`;
    else if (derived) shown = bare ? value : PAIR + value;
    else shown = bare || (neutralBefore(before) && neutralAfter(after)) ? value : pair;
    // a command and a letter after it stay two (`\leq` and `a+b`, `\pi` and `x`)
    if (/\\[A-Za-z]+$/.test(before) && /^[A-Za-z]/.test(shown)) shown = ` ${shown}`;
    if (/\\[A-Za-z]+$/.test(shown) && /^[A-Za-z]/.test(out.slice(c.end))) shown += " ";
    return out.slice(0, c.start) + shown + out.slice(c.end);
  }, s);
}

/** A template's `_` or `^` argument at `s[i]`: a brace group or one character; undefined when there is none. */
function scriptArg(s: string, i: number, mark: "_" | "^"): { body: string; end: number } | undefined {
  if (s[i] !== mark) return undefined;
  if (s[i + 1] === "{") {
    const g = group1(s, i + 1);
    return g && { body: g.body, end: g.end };
  }
  return /\w/.test(s[i + 1] ?? "") ? { body: s[i + 1] as string, end: i + 2 } : undefined;
}

/** `\sum_{k=1}^{10}`, `\prod_{…}^{…}`, `\lim_{x\to0}` and `\int_{a}^{b}` as `sum(k=1..10) `, `prod(…) `, `lim(x→0) `,
 *  `int(a..b) ` (R199, F180, R306; the `\,\mathrm{d}x` after an integrand reads ` dx`); a limit without its subscript is
 *  left for the function names, an integral without bounds is `∫`. The bounds stay LaTeX for the rules after it. */
function bigOperators(s: string): string {
  let out = "";
  let at = 0;
  const head = /\\(sum|prod|lim|int)(?![A-Za-z])/g;
  for (let m = head.exec(s); m; m = head.exec(s)) {
    const lo = scriptArg(s, head.lastIndex, "_");
    if (!lo) continue;
    const hi = scriptArg(s, lo.end, "^");
    const name = m[1] as string;
    const low = lo.body.replace(/\\(?:to|rightarrow)(?![A-Za-z])/g, "→");
    const from = name === "int" ? group(low) : low; // an integral's bound is a value; a sum's is `k=1`
    const call = name === "lim" || !hi ? `${name}(${from}) ` : `${name}(${from}..${group(hi.body)}) `;
    const end = name === "lim" || !hi ? lo.end : hi.end;
    out += s.slice(at, m.index) + call;
    at = end;
    head.lastIndex = end;
  }
  return out + s.slice(at);
}

/** `\sqrt[n]{x}` as `root(n, x)`; the index is LaTeX still. */
function nthRoots(s: string): string {
  let out = "";
  let at = 0;
  const head = /\\sqrt\[((?:[^\]{}]|\{,\})*)\]/g;
  for (let m = head.exec(s); m; m = head.exec(s)) {
    const i = head.lastIndex;
    const g = s[i] === "{" ? group1(s, i) : /\w/.test(s[i] ?? "") ? { body: s[i] as string, end: i + 1 } : undefined;
    if (!g) continue;
    out += `${s.slice(at, m.index)}root(${m[1]}, ${g.body})`;
    at = g.end;
    head.lastIndex = g.end;
  }
  return out + s.slice(at);
}

/** `\begin{pmatrix}…\end{pmatrix}` (also `bmatrix`, `matrix`; rows `\\`, cells `&`) as `[[1,2],[3,4]]`, the matrix as
 *  Giac and people type it, and `\begin{cases}…\end{cases}` as `{x if x=0; 1 if x=1}` (R306), innermost first. `sep`
 *  is `;` with the decimal comma (R100: `1{,}5` is one number), as Copy writes a list then. The cells stay LaTeX. */
function environments(s: string, sep: string): string {
  const env = /\\begin\{(pmatrix|bmatrix|matrix|cases)\}((?:(?!\\begin\{)[\s\S])*?)\\end\{\1\}/g;
  let out = s;
  for (let n = 0; n < 8; n++) {
    const was = out;
    out = out.replace(env, (_m, name: string, body: string) => {
      const rows = body.split(/\\\\/).map((r) => r.split(/(?<!\\)&/).map((c) => c.trim()));
      if (rows.length > 1 && rows[rows.length - 1]!.every((c) => c === "")) rows.pop(); // a closing `\\`
      if (name === "cases") return `${OPEN}${rows.map((r) => r.filter((c) => c !== "").join(" ")).join("; ")}${CLOSE}`;
      return `[${rows.map((r) => `[${r.join(sep)}]`).join(sep)}]`;
    });
    if (out === was) break;
  }
  return out;
}

/** The evaluate-at template `\left.f\right|_{x=3}` as `(f | x=3)`: in brackets, so what follows is not read into it. A
 *  `\right|_` takes the nearest open `\left.` before it (a template inside a template closes first). */
function evaluateAt(s: string): string {
  const edits: { at: number; end: number; text: string }[] = [];
  const open: number[] = [];
  const mark = /\\left\.|\\right\|(?=_)/g;
  for (let m = mark.exec(s); m; m = mark.exec(s)) {
    if (m[0] === "\\left.") {
      open.push(m.index);
      continue;
    }
    const arg = scriptArg(s, mark.lastIndex, "_");
    const from = open.pop();
    if (from === undefined || !arg) continue;
    edits.push({ at: from, end: from + 6, text: "(" }, { at: m.index, end: arg.end, text: ` | ${arg.body})` });
    mark.lastIndex = arg.end;
  }
  let out = s;
  for (const e of edits.sort((x, y) => y.at - x.at)) out = out.slice(0, e.at) + e.text + out.slice(e.end);
  return out.replace(/\\(?:left|right)\./g, ""); // an empty delimiter left over
}

/** The derivative template `\frac{\partial f}{\partial x}` as `∂/∂x (f)`. */
function derivatives(s: string): string {
  let out = s;
  for (const c of macroCalls(s, "frac", 2).reverse()) {
    const f = /^\s*\\partial(?![A-Za-z])\s*([\s\S]+)$/.exec(c.args[0] ?? "")?.[1];
    const x = /^\s*\\partial(?![A-Za-z])\s*([\s\S]+)$/.exec(c.args[1] ?? "")?.[1];
    if (f !== undefined && x !== undefined) out = `${out.slice(0, c.start)}∂/∂${x.trim()} ${group(f.trim())}${out.slice(c.end)}`;
  }
  return out;
}

/** `s` with each `\ansv{…}` (R836) written by `f`: its value in, text out. */
export const mapAnsv = (s: string, f: (shown: string) => string): string =>
  macroCalls(s, "ansv", 1).reduceRight((o, c) => o.slice(0, c.start) + f(c.args[0] ?? "") + o.slice(c.end), s);

/** R836: a history row's frozen Ans (`\ansv{shown}`) as the value the row showed: its group gaps dropped (`0.333 333` is one number
 *  in text), and a value that is not a plain unsigned number in brackets, so `^2` after it reads as the row computed it. */
const ansValueText = (shown: string, decimalComma?: boolean): string => {
  const v = noGapsOf(shown, decimalComma);
  return /^\d[\d.]*$/.test(v) ? v : `(${v})`;
};

/** An entry as plain text for a shared session: the LaTeX as typed (the parser's output is for the engine, not for people).
 *  Wrappers and chips first (a chip's symbol is LaTeX too), then the commands, then `\mathrm`, so `\to\mathrm{m}` is
 *  read as `\to` and `m`, never `\tom`. */
export function entryText(latex: string, o: TextOptions = {}): string {
  const sep = o.decimalComma === true ? ";" : ","; // the decimal comma setting: `;` between elements, as Copy writes a list (R100)
  let s = mapAnsv(drawLatex(latex, PRODUCT), (v) => ansValueText(v, o.decimalComma === true)).replace(/\\char"5E\s?/g, "^"); // the one-line caret; R836: Ans as the value it had
  s = chips(unwrap(unwrap(s, "class", 2, 1), "htmlStyle", 2, 1), { text: true, decimalComma: o.decimalComma === true }); // before `\left` goes: it tells an opening bar from a closing one
  s = evaluateAt(s);
  s = s.replace(/\\(?:left|right)(?![A-Za-z])/g, "");
  s = environments(s, sep).replace(/\\\{/g, OPEN).replace(/\\\}/g, CLOSE); // a list's braces, R306
  s = s.replace(/(\d)\\tfrac(?![A-Za-z])/g, "$1 \\tfrac"); // the mixed number: `2\tfrac12` is "2 1/2", not "21/2"
  s = derivatives(nthRoots(bigOperators(unwrap(unwrap(s, "mathbin", 1, 0), "mathrel", 1, 0))));
  s = unwrap(unwrap(unwrap(s, "const", 2, 1), "unit", 2, 1), "pfx", 2, 1);
  s = s.replace(/\\([_&%])/g, "$1").replace(/\\([A-Za-z]+)/g, (m, name: string) => COMMANDS[name] ?? m);
  // \mathrm after the commands (so `\to\mathrm{m}` is not `\tom`); a symbol like `deg^{2}` holds braces
  // R354: a name entered as one (`\operatorname{\Delta T}`) is one word, its space dropped
  s = unwrap(unwrap(unwrap(s, "mathrm", 1, 0), "operatorname", 1, 0, (b) => b.replace(/\s+/g, "")), "text", 1, 0);
  s = s.replace(/\\(?:t|d)?frac(?!\{)(\w)(\w)/g, "\\frac{$1}{$2}"); // MathLive writes \frac13 for 1/3
  s = s.replace(/\\sqrt\s*(\\(?!(?:t|d)?frac|sqrt|left|right|begin)[A-Za-z]+|\w|[^\x00-\x7F])/g, "\\sqrt{$1}"); // and \sqrt2, \sqrt\imaginaryI for √2, √i (R584): one token (a command too) is the group
  // the groups with no brace inside, innermost first: repeated, so `\frac{\mathrm{M}m^{2}}{s}` gets its exponent first
  for (let n = 0; n < 6; n++) {
    const was = s;
    s = s
      .replace(/\\(?:t|d)?frac\{((?:[^{}]|\{,\})*)\}\{((?:[^{}]|\{,\})*)\}/g, (_m, a: string, b: string) => `${fracPart(a)}/${fracPart(b)}`)
      .replace(/\\sqrt\{((?:[^{}]|\{,\})*)\}/g, "sqrt($1)")
      .replace(/\^\{((?:[^{}]|\{,\})*)\}/g, (_m, a: string) => `^${group(a)}`)
      .replace(/_\{((?:[^{}]|\{,\})*)\}/g, (_m, a: string) => `_${a.startsWith(PAIR) ? group(a) : a}`);
    if (s === was) break;
  }
  return s
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\div/g, "÷")
    .replace(/\\imaginaryI/g, "i")
    .replace(/\\exponentialE/g, "e")
    .replace(/\\blacktriangleright/g, "▶")
    .replace(/\\pm(?![A-Za-z])/g, "±")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\s*\uE002\s*/g, "·") // PRODUCT
    .replace(/\\ans(?![A-Za-z])/g, "Ans")
    .replace(/[{}\uE003]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll(OPEN, "{")
    .replaceAll(CLOSE, "}");
}

/** F621: an ᴇ number with a whole exponent: what may bind to it from the left (÷, /), its mantissa, its exponent and what may
 *  bind to it from the right (!, %, °, a power: TeX refuses a second superscript). */
const E_NUMBER = /((?:\\div(?![A-Za-z])|\/)\s*-?\s*)?((?:\d+(?:(?:\.|\{,\})\d*)?|(?:\.|\{,\})\d+))(?:\\emark(?![A-Za-z])|\u1D07)\s*([+-]?\d+)(?![\d.]|\{,\})(\s*(?:!|\\%|\^|\\char"5E|\\degree(?![A-Za-z])))?/g;

/** `aᴇb` as `a\times10^{b}`, in brackets where the product would bind otherwise than the one number did. */
const tenPowers = (s: string): string =>
  s.replace(E_NUMBER, (_m, before: string | undefined, a: string, b: string, after: string | undefined) => {
    const n = `${a}\\times10^{${b}}`;
    return `${before ?? ""}${before || after ? `\\left(${n}\\right)` : n}${after ?? ""}`;
  });

/** G232: LaTeX for a `.tex` file: N62's own and KaTeX's macros are not LaTeX. `\class` and `\htmlStyle` (the unit label, PFX,
 *  the muted digits, a rare pair) keep only their body; each chip keeps the symbol it draws (its second argument; a
 *  constant's upright, as the field draws it); `\ans` is `\mathrm{Ans}`, and `\exponentialE`, `\imaginaryI` and
 *  `\blacktriangleright` are their plain forms; an ᴇ number is `a\times10^{b}` (F621; a mark with no whole exponent stays
 *  `\mathrm{E}`); a product of names takes `dot`, its `\cdot` (R354; "" for a result, which the screen draws without one, G931). */
export function exportLatex(latex: string, dot = "\\cdot "): string {
  let s = unwrap(unwrap(mapAnsv(drawLatex(latex, dot), (v) => (/^\d[\d.\\,;:! ]*$/.test(v) ? v : `\\left(${v}\\right)`)), "class", 2, 1), "htmlStyle", 2, 1); // R836: a frozen Ans as its value
  s = unwrap(unwrap(chips(s, { text: false }), "unit", 2, 1), "pfx", 2, 1);
  return tenPowers(unwrap(s, "const", 2, 1, (b) => `\\mathrm{${b}}`))
    .replace(/\\ans(?![A-Za-z])/g, "\\mathrm{Ans}")
    .replace(/\\exponentialE(?![A-Za-z])/g, "\\mathrm{e}")
    .replace(/\\imaginaryI(?![A-Za-z])/g, "\\mathrm{i}")
    .replace(/\\emark(?![A-Za-z])/g, "\\mathrm{E}")
    .replace(/\\blacktriangleright(?![A-Za-z])/g, "\\rightarrow");
}
