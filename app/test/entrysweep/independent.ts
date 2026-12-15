// SPDX-License-Identifier: GPL-3.0-or-later
// R954: the entry line read a second way, independent of app/src/input/ (it imports nothing from there): MathLive's own
// serializer (the field's getValue("ascii-math"); "plain-text" gives the very same text, so ascii-math it is) turned into Giac
// text by the small reader below, which follows textbook maths, not the app's parser:
//   a fraction `(a)/(b)` (MathLive writes every fraction so) is one atom, so a power after it raises the whole fraction;
//   a term beside a term is a product (`2pi`, `(1)(2)`, `2sqrt(2)`), but a whole number beside a fraction is the mixed number it
//   looks like (R985: `2(5)/(6)` is 2⅚, so a line drawn 2 ⅚ that computes 2×5/6 is kind d); `-2^2` is −(2²); a power is right-associative;
//   sin cos tan, arcsin arccos arctan, ln, log (base 10), log _b (base b), sqrt, root(n)(x) (the real n-th root, surd),
//   |x|, x!, pi, e, i; `-:` (÷ of the one-line mode) divides as × multiplies; R986: the one-line caret, which ascii-math writes
//   `\char` (its code dropped), is ^, read when the line's LaTeX holds no other `\char`.
// What ascii-math writes without its structure, or what this reader does not take, is not read (a `skip` with the reason):
// a chip, Ans, a unit or a constant (`\htmlStyle`), ᴇ (`undefined`), a `\char` that is no one-line caret, a decimal beside a fraction
// (`2.5(1)/(2)`), a power or ! on a function's bracket (`sin (30)^2`), a
// letter or name, a list, a matrix, `%`, `°′″`, `±`, `≈`, `=`, `,`, an empty box.
import { convertLatexToAsciiMath } from "mathlive/ssr";

/** The line as Giac text, or why it is not read. */
export type Reading = { giac: string } | { skip: string };

type Tok = { t: "num" | "word" | "op"; v: string };

/** The words the reader takes; any other run of letters is a name (not read). */
const WORDS = ["arcsin", "arccos", "arctan", "sqrt", "root", "sin", "cos", "tan", "log", "ln", "pi", "e", "i"];
const FUNCS: Record<string, string> = { sin: "sin", cos: "cos", tan: "tan", arcsin: "asin", arccos: "acos", arctan: "atan", ln: "ln", log: "log10", sqrt: "sqrt" };
const CONSTS: Record<string, string> = { pi: "pi", e: "exp(1)", i: "i" };

class Skip extends Error {}
const skip = (why: string): never => {
  throw new Skip(why);
};

/** What ascii-math writes for a structure it drops: the reason it is not read. */
const DROPPED: [RegExp, string][] = [
  [/\\htmlStyle/, "a chip (a result, Ans, a constant or a unit)"],
  [/undefined/, "ᴇ (ascii-math writes `undefined`)"],
  [/\\char/, "a \\char that is no one-line caret (ascii-math drops its code)"],
];

function tokens(s: string): Tok[] {
  for (const [re, why] of DROPPED) if (re.test(s)) skip(why);
  const cmd = /\\[A-Za-z]+/.exec(s)?.[0];
  if (cmd !== undefined) skip(`the LaTeX command ${cmd} (ascii-math left it as it is)`);
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;
    if (c === " ") {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) {
      if (s[i + num[0].length] === ".") skip("a number with two points");
      out.push({ t: "num", v: num[0] });
      i += num[0].length;
      continue;
    }
    if (/\p{L}/u.test(c)) {
      const run = /^\p{L}+/u.exec(s.slice(i))?.[0] as string;
      let j = 0;
      while (j < run.length) {
        const w = WORDS.find((x) => run.startsWith(x, j));
        if (w === undefined) skip(`the name ${run}`);
        out.push({ t: "word", v: w as string });
        j += (w as string).length;
      }
      i += run.length;
      continue;
    }
    if (s.startsWith("-:", i)) {
      out.push({ t: "op", v: "-:" });
      i += 2;
      continue;
    }
    if (s.startsWith("+-", i)) skip("±");
    if ("+-*/^!|()_".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    skip(`the sign ${c === "\\" ? s.slice(i, i + 2) : c}`); // (a backslash with what it escapes: \{, \,)
  }
  return out;
}

/** A parsed node: its Giac text, and what it is (a number literal, a fraction, a function call, anything else). */
type Node = { g: string; k: "num" | "frac" | "call" | "other" };

class Reader {
  private i = 0;
  private abs = 0;
  private readonly ts: Tok[];
  constructor(ts: Tok[]) {
    this.ts = ts;
  }
  private peek(): Tok | undefined {
    return this.ts[this.i];
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t?.t === "op" && t.v === v;
  }
  private take(v: string): void {
    if (!this.isOp(v)) skip(`no ${v} where one belongs`);
    this.i++;
  }
  read(): string {
    if (this.ts.length === 0) skip("an empty line");
    const n = this.expr();
    if (this.i < this.ts.length) skip(`the ${this.peek()?.v} after a whole expression`);
    return n.g;
  }
  private expr(): Node {
    let a = this.term();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.ts[this.i++] as Tok).v;
      a = { g: `(${a.g})${op}(${this.term().g})`, k: "other" };
    }
    return a;
  }
  /** Can the token start a factor written beside the one before (a product)? */
  private startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.t !== "op") return true;
    return t.v === "(" || (t.v === "|" && this.abs === 0);
  }
  private term(): Node {
    let a = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("-:") || this.isOp("/")) {
        const op = (this.ts[this.i++] as Tok).v === "*" ? "*" : "/";
        a = { g: `(${a.g})${op}(${this.unary().g})`, k: "other" };
      } else if (this.startsFactor()) {
        const b = this.power();
        if (b.k === "frac" && a.k === "num") skip("a decimal beside a fraction (2.5(1)/(2))");
        a = { g: `(${a.g})*(${b.g})`, k: "other" };
      } else return a;
    }
  }
  /** `bare`: a bare exponent or log base, where no factor starts (see primary). */
  private unary(bare = false): Node {
    if (this.isOp("-") || this.isOp("+")) {
      const op = (this.ts[this.i++] as Tok).v;
      const b = this.unary(bare);
      return { g: op === "-" ? `-(${b.g})` : b.g, k: "other" };
    }
    return this.power(bare);
  }
  private power(bare = false): Node {
    const base = this.postfix(bare);
    if (!this.isOp("^")) return base;
    if (base.k === "call") skip("a power on a function's bracket (sin (30)^2: of the bracket or of the function?)");
    this.i++;
    const exp = this.unary(true); // right-associative: 2^3^2 is 2^(3^2); 2^-1 is 2^(-1)
    return { g: `(${base.g})^(${exp.g})`, k: "other" };
  }
  private postfix(bare = false): Node {
    let a = this.primary(bare);
    while (this.isOp("!")) {
      if (a.k === "call") skip("a ! on a function's bracket");
      this.i++;
      a = { g: `(${a.g})!`, k: "other" };
    }
    return a;
  }
  private group(): string {
    this.take("(");
    if (this.isOp(")")) skip("an empty box");
    const e = this.expr();
    this.take(")");
    return e.g;
  }
  private primary(bare = false): Node {
    const t = this.peek();
    if (!t) return skip("an operator with nothing after it");
    if (t.t === "num") {
      this.i++;
      const v = t.v.startsWith(".") ? `0${t.v}` : t.v.endsWith(".") ? t.v.slice(0, -1) : t.v;
      // R985: a whole number written beside a fraction is the mixed number it looks like (2(5)/(6) is 2⅚), one atom as the
      // template's is: a sign before it and a power after it take all of it. Only where a factor starts: a bare exponent or log
      // base ends at its number (`3^2(1)/(2)` is 3²×½, the exponent box's 2 then the fraction beside the power)
      if (!bare && /^\d+$/.test(t.v) && this.isOp("(")) {
        const back = this.i;
        const a = this.group();
        if (this.isOp("/") && this.ts[this.i + 1]?.v === "(") {
          this.i++;
          return { g: `(${v}+(${a})/(${this.group()}))`, k: "other" };
        }
        this.i = back;
      }
      return { g: v, k: "num" };
    }
    if (t.t === "word") {
      this.i++;
      const c = CONSTS[t.v];
      if (c !== undefined) return { g: c, k: "other" };
      if (t.v === "root") {
        const n = this.group();
        return { g: `surd(${this.group()},${n})`, k: "other" };
      }
      if (t.v === "log" && this.isOp("_")) {
        this.i++;
        const b = this.isOp("(") ? this.group() : this.primary(true).g;
        return { g: `ln(${this.group()})/ln(${b})`, k: "call" };
      }
      if (!this.isOp("(")) skip(`${t.v} without its bracket`);
      const arg = this.group();
      return { g: `${FUNCS[t.v] as string}(${arg})`, k: t.v === "sqrt" ? "other" : "call" };
    }
    if (t.v === "(") {
      const a = this.group();
      if (this.isOp("/") && this.ts[this.i + 1]?.v === "(") {
        this.i++;
        return { g: `(${a})/(${this.group()})`, k: "frac" };
      }
      return { g: a, k: "other" };
    }
    if (t.v === "|") {
      this.i++;
      this.abs++;
      const e = this.expr();
      this.abs--;
      this.take("|");
      return { g: `abs(${e.g})`, k: "other" };
    }
    return skip(`the ${t.v} where a term belongs`);
  }
}

/** A letter e or i of the LaTeX itself (not of a command): ascii-math writes the letter e as it writes ℯ (`\exponentialE`), and the
 *  letter i as `\imaginaryI` (a CAS line's typed e is the name e_, nightly 2026-12-02). */
const LETTER_EI = (latex: string): boolean => /[ei]/.test(latex.replace(/\\[A-Za-z]+/g, ""));

/** R986: every `\char` of the LaTeX is the one-line caret `\char"5E`, so ascii-math's `\char` is ^ (none: nothing to read). */
const onlyCarets = (latex: string): boolean => /\\char"5E/.test(latex) && !/\\char(?!"5E)/.test(latex);

/** ascii-math (the field's getValue("ascii-math")) as Giac text, or why it is not read. `latex`: the line's own LaTeX, read only to
 *  say a letter e or i is no constant and a `\char` is the one-line caret (no value is read from it). `comma` (R955): the decimal
 *  comma is on, so a `,` is the decimal mark (MathLive's `3{,}5` is ascii-math's `3,5`; the `,` key types `;` then, the argument
 *  separator, runtimeForms.ts infixForm). */
export function giacOfAscii(ascii: string, latex = "", comma = false): Reading {
  try {
    if (LETTER_EI(latex)) skip("the letter e or i (ascii-math writes it as ℯ or i)");
    const read = comma ? ascii.replace(/,/g, ".") : ascii;
    return { giac: new Reader(tokens(onlyCarets(latex) ? read.replace(/\\char/g, "^") : read)).read() };
  } catch (e) {
    if (e instanceof Skip) return { skip: e.message };
    throw e;
  }
}

/** A LaTeX text (a history row's drawn input) read the same way: MathLive's serializer, then the reader. */
export const asciiOf = (latex: string): string => convertLatexToAsciiMath(latex);
export const readLatex = (latex: string, comma = false): Reading => giacOfAscii(asciiOf(latex), latex, comma);
