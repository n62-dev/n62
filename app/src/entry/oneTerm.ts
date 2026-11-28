// SPDX-License-Identifier: GPL-3.0-or-later
// R746: a history result put on the line as its maths (App.svelte insertResult) stays one term, as the chip it replaces
// did (a chip beside a number is refused: "put × between a result and a number"). A × goes between it and a number, a
// closing bracket, a postfix mark or a chip before the cursor, and a number, an opening bracket or a chip after it, so
// 2 then 5/6 is 2×5/6, never the mixed number 2⅚ it would look like. Its own leading minus or top-level sum is
// bracketed by resultToEntry (render/insertable.ts). Loaded with the field (entry/field.ts).
// R937 (owner, 2026-11-28): the same rule for every pick (a lit input, a result's chip, a Paste): asPick below. Text it
// puts on a line that has text is one term, never glued to its neighbours: brackets unless it is one atom or alone in its
// box, a × beside a neighbour that ends or starts a term (a letter too: `f` and `x+1` is f×(x+1), never a call), bare after ᴇ,
// a store's value part only.
import type { MathfieldElement } from "mathlive";
import { exactMaths } from "../render/exactMaths.ts";
import { resultToEntry } from "../render/insertable.ts";
import { DIFF, isInfixWord, isName } from "./boxes.ts";
import { EMARK, isChipLatex } from "./macros.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "selection" | "position" | "lastOffset">;

/** The × the keypad's × key types. */
const TIMES = "\\times";
/** Store ▶ (Shift + ᴇ). */
const STORE = "\\blacktriangleright";
/** An atom that ends a term: a digit, a point, the decimal comma `{,}` (a number's last part, also with its power), a letter,
 *  a bracket group (`\left(…\right)`, its power too), a closing bracket, `!` or `%` after a term, a chip, π or a constant, a
 *  degree mark, a fraction or a root (R937). */
const ENDS_TERM = /^(?:[\d.]|\p{L}|\{,\}|[)\]!]|\\%|\\(?:res|ans|const|unit|pfx|pi|imaginaryI|exponentialE|infty|degree|prime|doubleprime|[dt]?frac|sqrt)(?![A-Za-z]))|\\right(?:[)\]|]|\\rbrack|\\rbrace)/u;
/** An atom that starts a term the line would run into: a number's first part, a letter, an opening bracket, a chip, π or a
 *  constant, a fraction, a root. */
const STARTS_TERM = /^(?:[\d.]|\p{L}|\{,\}|[([]|\\left(?![A-Za-z])|\\(?:res|ans|const|unit|pfx|pi|imaginaryI|exponentialE|infty|[dt]?frac|sqrt)(?![A-Za-z]))/u;
/** A user function's or variable's name as one atom (a name of more than one letter). */
const NAME_ATOM = /^\\(?:operatorname|mathrm)\{/;
/** A name that is no operator word and no ∫'s d: it ends and starts a term. */
const isNamed = (l: string): boolean => NAME_ATOM.test(l) && !isInfixWord(l) && l !== DIFF;
const endsTerm = (l: string): boolean => ENDS_TERM.test(l) || isNamed(l);
const startsTerm = (l: string): boolean => STARTS_TERM.test(l) || isNamed(l) || isName(l);

/** One plain term: a number, one letter or a chip. A power key raises it without brackets; anything else gets them. */
export function isPlainTerm(latex: string): boolean {
  const l = latex.trim();
  return /^[\d.]+$/.test(l) || /^\p{L}$/u.test(l) || isChipLatex(l);
}

/** The atom before the caret and the one after it (at its depth), and the line's own depth: what stands beside a selection
 *  that is about to be replaced. `prev`: "" at a box's start, undefined at the line's start; `next`: undefined where the box ends. */
function around(mf: Field): { prev: string | undefined; next: string | undefined; depth: number; root: number } {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  const info = (o: number): { latex: string; depth: number } => {
    const i = mf.getElementInfo(o);
    return { latex: i?.latex ?? "", depth: i?.depth ?? 0 };
  };
  // the atom before the cursor (a box's first, empty one at a box's start)
  const prev = start > 0 ? info(start).latex : undefined;
  // the atom after it, at its depth: an atom's parts are listed before the atom itself, one level deeper
  const d = info(end).depth;
  let o = end + 1;
  while (o <= mf.lastOffset && info(o).depth > d) o++;
  const next = o <= mf.lastOffset && info(o).depth === d ? info(o).latex : undefined;
  return { prev, next, depth: d, root: info(0).depth };
}

/** `latex` with a × before and after where the line beside the cursor (or the selection it replaces) would run into it. */
export function asOneTerm(mf: Field, latex: string): string {
  const { prev, next } = around(mf);
  const before = prev !== undefined && endsTerm(prev) ? TIMES : "";
  const after = next !== undefined && startsTerm(next) ? TIMES : "";
  return `${before}${latex}${after}`;
}

/** The index after the `{…}` group (or `[…]`) that starts at `i`, braces paired and `\{` `\}` skipped; -1 if there is none. */
function groupEnd(l: string, i: number): number {
  const open = l[i];
  const close = open === "{" ? "}" : open === "[" ? "]" : "";
  if (!close) return -1;
  let depth = 0;
  for (let k = i; k < l.length; k++) {
    if (l[k] === "\\") k++;
    else if (l[k] === open) depth++;
    else if (l[k] === close && --depth === 0) return k + 1;
  }
  return -1;
}

/** One atom as MathLive keeps it: a fraction or root with its groups, a bracket pair, a matrix, a name, π or a constant. */
function isOneAtom(l: string): boolean {
  if (/^\\(?:pi|imaginaryI|exponentialE|infty)$/.test(l)) return true;
  if (/^\\(?:operatorname|mathrm)\{[\p{L}][\p{L}\d]*\}$/u.test(l)) return true;
  let m = /^\\(?:(?:[dt]?frac)|sqrt)(?![A-Za-z])/.exec(l);
  if (m) {
    // its arguments: a fraction's two, a root's one after an optional index; each a {…} group or one character (`\frac13`)
    let i = m[0].length;
    const arg = (): boolean => {
      if (i >= l.length || /\s/.test(l[i] as string)) return false;
      const e = l[i] === "{" ? groupEnd(l, i) : l[i] === "\\" ? -1 : i + 1;
      if (e < 0) return false;
      i = e;
      return true;
    };
    if (m[0].endsWith("sqrt") && l[i] === "[") {
      i = groupEnd(l, i);
      if (i < 0) return false;
    }
    const n = m[0].endsWith("sqrt") ? 1 : 2;
    for (let k = 0; k < n; k++) if (!arg()) return false;
    return i === l.length;
  }
  if (l.startsWith("\\left(") || l.startsWith("\\left[")) {
    let depth = 0;
    for (let i = 0; i < l.length; i++) {
      if (l.startsWith("\\left", i)) depth++;
      else if (l.startsWith("\\right", i) && --depth === 0) return i + 7 === l.length;
    }
    return false;
  }
  m = /^\\begin\{([a-z]*matrix)\}/.exec(l);
  if (m) {
    let depth = 0;
    for (let i = 0; i < l.length; i++) {
      if (l.startsWith("\\begin{", i)) depth++;
      else if (l.startsWith("\\end{", i) && --depth === 0) return l.indexOf("}", i) + 1 === l.length;
    }
  }
  return false;
}

/** A number as typed: digits, a point or decimal comma, and an ᴇ part. */
const NUMBER = /^[\d.]+(?:\{,\}[\d.]+)?(?:\\emark-?\d+)?$/;

/**
 * R937: a picked history input, a result's chip or a pasted number as it goes on the line at the caret, one term. `latex`
 * is returned as it stands where it is alone in its box (an empty line, argument, exponent, denominator or index), else
 * in brackets unless it is one plain term or one atom, with a × beside a neighbour that ends or starts a term; after ᴇ it
 * goes in bare (an integer only: undefined is the refusal, as typing a point there is). A store (`5▶A`) puts its value
 * only, unless the whole line is empty (the recall).
 */
export function asPick(mf: Field, latex: string): string | undefined {
  const { prev, next, depth, root } = around(mf);
  const alone = (prev === undefined || prev === "") && next === undefined;
  let l = latex.trim();
  if (alone && depth === root) return l; // an empty line: as it is, a store's ▶ name too (the recall)
  const at = l.indexOf(STORE);
  if (at > 0) l = l.slice(0, at).trim();
  if (alone) return l;
  if (prev === EMARK) {
    const whole = /^\\res\{\d+\}\{(-?\d+)\}$/.exec(l)?.[1] ?? l; // (a result chip of an integer: its digits)
    return /^-?\d+$/.test(whole) ? whole : undefined;
  }
  const body = isPlainTerm(l) || NUMBER.test(l) || isOneAtom(l) ? l : `\\left(${l}\\right)`;
  return `${prev !== undefined && endsTerm(prev) ? TIMES : ""}${body}${next !== undefined && startsTerm(next) ? TIMES : ""}`;
}

/** A history result's drawn LaTeX as it goes on the line at the cursor, one term: with `toChip` (an exact result's chip),
 *  as its maths when render/exactMaths.ts reads it so, else as that chip (R937: with a × beside a term, where it was refused);
 *  without, as drawn. Undefined: refused (a chip after ᴇ). */
export function resultOnLine(mf: Field, shown: string, toChip?: (shown: string) => string): string | undefined {
  const maths = toChip ? exactMaths(shown) : resultToEntry(shown);
  if (maths !== undefined) return asOneTerm(mf, maths);
  return toChip ? asPick(mf, toChip(shown)) : shown;
}
