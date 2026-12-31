// SPDX-License-Identifier: GPL-3.0-or-later
// R746: a history result put on the line as its maths (App.svelte insertResult) stays one term, as the chip it replaces
// did (a chip beside a number is refused: "put × between a result and a number"). A × goes between it and a number, a
// closing bracket, a postfix mark or a chip before the cursor, and a number, an opening bracket or a chip after it, so
// 2 then 5/6 is 2×5/6, never the mixed number 2⅚ it would look like. Its own leading minus or top-level sum is
// bracketed by resultToEntry (render/insertable.ts). Loaded with the field (entry/field.ts).
// R937 (owner, 2026-11-28): the same rule for every pick (a lit input, a result's chip, a Paste): asPick below. Text it
// puts on a line that has text is one term, never glued to its neighbours: brackets unless it is one plain term or alone in its
// box, a × beside a neighbour that ends or starts a term (a letter too: `f` and `x+1` is f×(x+1), never a call), bare after ᴇ,
// a store's value part only.
import type { MathfieldElement } from "mathlive";
import { exactMaths } from "../render/exactMaths.ts";
import { drawnSum, moreThanOneTerm, resultToEntry } from "../render/insertable.ts";
import { DIFF, LETTERS, atomAfter, isInfixWord, isName, latexAt } from "./boxes.ts";
import { EMARK } from "./macros.ts";
import { groupEnd } from "../input/tokenize.ts";
import { bareChips } from "../input/unitCarry.ts";
import { undoStep } from "./undoStep.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "selection" | "position" | "lastOffset">;

/** The × the keypad's × key types. */
const TIMES = "\\times";
/** Store ▶ (Shift + ᴇ). */
const STORE = "\\blacktriangleright";
/** An atom that ends a term: a digit, a point, the decimal comma `{,}` (a number's last part, also with its power), a letter,
 *  a bracket group (`\left(…\right)`, its power too), a closing bracket, `!` or `%` after a term, a chip, π or a constant, a
 *  degree mark, a fraction or a root (R937); a bare script with its content, the power of the term before it (`^2`: x² on an
 *  exponent; evaluate-at's bounds; not line entry's lone ^, an operator; R960, F513: 6² then Paste 2.5ᴇ−3 was 6²2.5ᴇ−3). */
const ENDS_TERM = /^(?:[\d.]|[\^_].|\p{L}|\{,\}|[)\]!]|\\%|\\(?:res|ans|const|unit|pfx|pi|imaginaryI|exponentialE|infty|degree|prime|doubleprime|[dt]?frac|sqrt)(?![A-Za-z]))|\\right(?:[)\]|]|\\rbrack|\\rbrace)/u;
/** An atom that starts a term the line would run into: a number's first part, a letter, an opening bracket, a chip, π or a
 *  constant, a fraction, a root. */
const STARTS_TERM = /^(?:[\d.]|\p{L}|\{,\}|[([]|\\left(?![A-Za-z])|\\(?:res|ans|const|unit|pfx|pi|imaginaryI|exponentialE|infty|[dt]?frac|sqrt)(?![A-Za-z]))/u;
/** A name that is no operator word and no ∫'s d: it ends and starts a term. A name of letters is boxes.ts's LETTERS (one copy). */
const isNamed = (l: string): boolean => LETTERS.test(l) && !isInfixWord(l) && l !== DIFF;
const endsTerm = (l: string): boolean => ENDS_TERM.test(l) || isNamed(l);
const startsTerm = (l: string): boolean => STARTS_TERM.test(l) || isNamed(l) || isName(l);

/** R1102 (F681): a history result's chip (`\res{k}{shown}`, no other chip) whose drawn value is more than one term: `−1.5²`
 *  reads as −(1.5²), `6.67×10⁻¹⁰` under a power as the power of ten's alone, so what binds to it needs real brackets. A unit
 *  result's label is no second factor: `5 km` reads as its number does, `−5 km` needs them. */
export function chipNeedsBrackets(latex: string): boolean {
  const v = chipValue(latex);
  return v !== undefined && moreThanOneTerm(v);
}

/** The drawn value, unit labels off, of a history result's chip; undefined where `latex` is no such chip. */
function chipValue(latex: string): string | undefined {
  const l = latex.trim();
  if (!l.startsWith("\\res{")) return undefined;
  const one = groupEnd(l, "\\res".length);
  const two = one > 0 ? groupEnd(l, one) : -1;
  return two === l.length ? bareChips(l.slice(one + 1, two - 1)) : undefined;
}

/** R1102: what binds tighter to a value than its own sum or minus: `−`, ÷ and one-line's `^` before it, a power after it. */
const LINE_CARET = '\\char"5E';
const bindsBefore = (l: string): boolean => l === "-" || l === "\\div" || l.startsWith(LINE_CARET);
const bindsAfter = (l: string): boolean => l.startsWith("^") || l.startsWith(LINE_CARET);
const isTimesSign = (l: string): boolean => l === TIMES || l === "\\cdot" || l === "\\div";

/** A Greek letter (Shift + 9) and a matrix are factors with no × too, which the term patterns above do not hold. */
const GREEK: ReadonlySet<string> = new Set("alpha beta gamma Gamma delta Delta epsilon varepsilon zeta eta theta iota kappa lambda Lambda mu nu xi Xi Pi rho sigma Sigma tau upsilon phi varphi Phi chi psi Psi omega Omega".split(" ").map((n) => `\\${n}`));
const unmarked = (l: string): boolean => GREEK.has(l) || l.startsWith("\\begin{");

/** R1102, R1124 (F688): a result chip between the atoms `prev` and `next` ("": none) is drawn in brackets: something there
 *  binds into its drawn value, or × or ÷, written or not, stands beside a sum (`2×3+4i` reads 6+4i). */
export function bracketsBeside(chip: string, prev: string, next: string): boolean {
  const v = chipValue(chip);
  if (v === undefined) return false;
  if ((bindsBefore(prev) || bindsAfter(next) || next === "!") && moreThanOneTerm(v)) return true;
  return (isTimesSign(prev) || isTimesSign(next) || endsTerm(prev) || startsTerm(next) || unmarked(prev) || unmarked(next)) && drawnSum(v);
}

/** R1124: a negative chip right after a term, with no × between them, reads as a difference: `x−1.5` is x×(−1.5). */
export const readsAsDifference = (chip: string, prev: string): boolean => endsTerm(prev) && !!chipValue(chip)?.startsWith("-");

/** R937f1: the text is exactly one chip: `\ans`, or `\res`, `\const`, `\unit` or `\pfx` with its two groups and nothing after
 *  (tokenize.ts's group reader: no second brace walk, P20). `\res{1}{36}+1` starts with a chip but is not one. */
function isWholeChip(l: string): boolean {
  const m = /^\\(res|ans|const|unit|pfx)(?![A-Za-z])/.exec(l);
  if (!m) return false;
  if (m[1] === "ans") return m[0].length === l.length;
  const one = groupEnd(l, m[0].length);
  return one > 0 && groupEnd(l, one) === l.length;
}

/** One plain term: a number, one letter or one whole chip. A power key raises it without brackets; anything else gets them. */
export function isPlainTerm(latex: string): boolean {
  const l = latex.trim();
  return /^[\d.]+$/.test(l) || /^\p{L}$/u.test(l) || isWholeChip(l);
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

/** R985: a stacked fraction (not the mixed-number template's `\tfrac`, nor the ∂ key's derivative, which looks like no mixed
 *  number) stands right after the caret, or after the selection a key replaces: a digit typed there gets a × after it
 *  (field.ts), so `3` before ½ is 3×½, never drawn "3 ½" like the mixed number 3½ and computed as the product. */
const STACKED = /^\\d?frac(?![A-Za-z])(?!\{\\partial(?![A-Za-z]))/;
export const beforeFraction = (mf: Field): boolean => STACKED.test(around(mf).next ?? "");

/** R985f1: the offset of the × right after position `c` when a stacked fraction (beforeFraction's) stands right after it, the × a
 *  digit typed there gains; else undefined. Pass 308: that × goes with its digit (field.ts: an infix key takes its place; delete.ts:
 *  ⌫ or Del on a digit that is the whole number before it takes it too). */
export function fracTimes(mf: Pick<Field, "getElementInfo" | "lastOffset">, c: number): number | undefined {
  const t = atomAfter(mf, c);
  if (t === 0 || latexAt(mf, t) !== TIMES) return undefined;
  const f = atomAfter(mf, t);
  return f !== 0 && STACKED.test(latexAt(mf, f)) ? t : undefined;
}

/** The constant i, as Paste writes it. */
const I = "\\imaginaryI";
/** R988: a pasted list, one bracket group already (clipboard/paste.ts refuses a nested one, so its first closing brace is its own). */
const isList = (l: string): boolean => l.startsWith("\\left\\{") && l.indexOf("\\right\\}") === l.length - "\\right\\}".length;
/** R983: a pasted matrix, one atom already (clipboard/paste.ts writes one pmatrix of numbers, never a nested one). */
const isMatrix = (l: string): boolean => l.startsWith("\\begin{pmatrix}") && l.indexOf("\\end{pmatrix}") === l.length - "\\end{pmatrix}".length;
/** A number as typed: digits, a point or decimal comma, and an ᴇ part. */
const NUMBER = /^[\d.]+(?:\{,\}[\d.]+)?(?:\\emark-?\d+)?$/;

/**
 * R937: a picked history input, a result's chip or a pasted number as it goes on the line at the caret, one term. `latex`
 * is returned as it stands where it is alone on an empty line, else
 * in brackets unless it is one plain term or a number (no second LaTeX reader: P20), with a × beside a neighbour that ends or starts a term; after ᴇ it
 * goes in bare (an integer only: undefined is the refusal, as typing a point there is). A store (`5▶A`) puts its value
 * only, unless the whole line is empty (the recall). R988 (owner, 2026-12-07): a `paste` on the empty line is bracketed
 * too unless it is one plain term, a number, the constant i, a list or a matrix (R983), so the key after it takes the whole value (Paste −3, x² is (−3)²); a recalled input stays as typed.
 * R988f1 (pass 308): alone in a box below the line (an exponent, a denominator, an argument, an index) a pick or a Paste takes the
 * same test, after a store's ▶ part is cut off: 5^□, Paste −3, x² is 5^((−3)²).
 */
export function asPick(mf: Field, latex: string, paste = false): string | undefined {
  const { prev, next, depth, root } = around(mf);
  const alone = (prev === undefined || prev === "") && next === undefined;
  let l = latex.trim();
  // R1102, R1124: a chip is one plain term, but in brackets where the line would read its drawn value as another
  const body = (): string => ((isPlainTerm(l) && !bracketsBeside(l, prev ?? "", next ?? "")) || NUMBER.test(l) ? l : `\\left(${l}\\right)`);
  const term = (): string => (isList(l) || isMatrix(l) || l === I ? l : body()); // alone in its box: i, a list and a matrix bare too (R983)
  if (alone && depth === root) return paste ? term() : l; // an empty line: a recall as it is, a store's ▶ name too
  const at = l.indexOf(STORE);
  if (at > 0) l = l.slice(0, at).trim();
  if (alone) return term(); // R988f1: a box below the line is on a line with text
  if (prev === EMARK) {
    const whole = /^\\res\{\d+\}\{(-?\d+)\}$/.exec(l)?.[1] ?? l; // (a result chip of an integer: its digits)
    return /^-?\d+$/.test(whole) ? whole : undefined;
  }
  return `${prev !== undefined && endsTerm(prev) ? TIMES : ""}${body()}${next !== undefined && startsTerm(next) ? TIMES : ""}`;
}

/** R1107f1: a history result's chip, also in the brackets mendEdge puts round it (R1102). */
const isResultChip = (l: string): boolean => {
  const chip = l.startsWith("\\left(") && l.endsWith("\\right)") ? l.slice("\\left(".length, -"\\right)".length) : l;
  return chip.startsWith("\\res{") && isWholeChip(chip);
};

/** R1107: at the caret, where the atoms on its two sides would read as another value: R1102's brackets round a result chip
 *  that the other side would bind into or cut (bracketsBeside); R1107f1: a × where one side ends a term, the other starts one
 *  and one of them is a result chip (√16 then −1.5 is never drawn √16−1.5; none before a unit or prefix chip); R985's ×
 *  where a term would meet a stacked fraction (3 then ½ is 3×½, never drawn like 3½). */
function mendEdge(mf: MathfieldElement): void {
  const bracket = (chip: string, to: "moveToPreviousChar" | "moveToNextChar"): void => {
    const at = mf.position;
    mf.executeCommand(to); // (a chip is one step)
    mf.selection = { ranges: [[Math.min(at, mf.position), Math.max(at, mf.position)]] };
    mf.insert(`\\left(${chip}\\right)`, { format: "latex", selectionMode: "after" });
    if (to === "moveToNextChar") mf.position = at;
  };
  const { prev: left = "", next: right = "" } = around(mf);
  if (bracketsBeside(right, left, "")) bracket(right, "moveToNextChar");
  if (bracketsBeside(left, "", right)) bracket(left, "moveToPreviousChar");
  const { prev = "", next = "" } = around(mf);
  const unit = next.startsWith("\\unit{") || next.startsWith("\\pfx{");
  const chipBeside = (): boolean => (isResultChip(prev) || isResultChip(next)) && startsTerm(next) && !unit;
  if (endsTerm(prev) && (beforeFraction(mf) || chipBeside())) mf.insert(TIMES, { format: "latex", selectionMode: "after" });
}

/** R1107: a part of a line (cut or copied) pasted back: no term of its own, so it goes in as it was cut (`+4` stays `+4`);
 *  only its two edges are mended (mendEdge). One Undo step; the caret ends after it. */
export function pastePart(mf: MathfieldElement, latex: string): void {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const start = Math.min(a, b);
  undoStep(mf, () => {
    mf.insert(latex, { format: "latex", selectionMode: "after" });
    mendEdge(mf);
    const after = mf.lastOffset - mf.position;
    mf.position = start;
    mendEdge(mf);
    mf.position = mf.lastOffset - after;
  });
}

/** A history result's drawn LaTeX as it goes on the line at the cursor, one term: with `toChip` (an exact result's chip),
 *  as its maths when render/exactMaths.ts reads it so, else as that chip (R937: with a × beside a term, where it was refused);
 *  without, as drawn. Undefined: refused (a chip after ᴇ). */
export function resultOnLine(mf: Field, shown: string, toChip?: (shown: string) => string): string | undefined {
  const maths = toChip ? exactMaths(shown) : resultToEntry(shown);
  if (maths !== undefined) return asOneTerm(mf, maths);
  return toChip ? asPick(mf, toChip(shown)) : shown;
}
