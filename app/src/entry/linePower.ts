// SPDX-License-Identifier: GPL-3.0-or-later
// R986 (hunt 2026-12-07): in one-line entry x² and xʸ insert a bare caret `\char"5E`, so after a base that ends in a power
// they raised only its exponent (2 x² x² x² was 2^2^2^2 = 65536, while x⁻¹'s `\left(#@\right)^{-1}` and textbook entry
// raise the whole power: ((2²)²)² = 256). The power chain that ends at the cursor is the base those keys put in brackets.
// A `^` typed on a hardware keyboard stays the caret as typed (hwkeys.ts marks it), read right-associative (2^3^2 = 2^9).
import type { MathfieldElement } from "mathlive";
import { atomStart, depthAt, latexAt } from "./boxes.ts";
import { termRange } from "./term.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "lastOffset">;

/** The one-line caret atom (delete.ts reads it so too). */
const LINE_CARET = /^\\char"5E/;

/** R1100: atoms termRange takes for a term that are no base: the caret, `→`, store's `▶`, `∡` and an opening bracket. */
const NO_LINE_BASE = /^(?:[([]|\\char"5E|\\mathbin|\\(?:blacktriangleright|measuredangle|rightarrow|lbrack|lbrace|\{)(?![A-Za-z]))/;

/** R1100 (F675): no term ends at `end` (a box's start, or after an operator, a sign, a separator or a caret): a one-line
 *  caret there would have no base. */
export function noLineBase(mf: Field, end: number): boolean {
  return !termRange(mf, end) || NO_LINE_BASE.test(latexAt(mf, end));
}

/** The caret before the term that starts at `s` on depth `d` (a sign of the exponent, 2^-1, goes with it): its offset. */
function caretBefore(mf: Field, s: number, d: number): number | undefined {
  const at = (o: number): string => (o > 0 && depthAt(mf, o) === d ? latexAt(mf, o) : "");
  if (LINE_CARET.test(at(s))) return s;
  const c = atomStart(mf, s);
  return (at(s) === "-" || at(s) === "+") && LINE_CARET.test(at(c)) ? c : undefined;
}

/**
 * The start (the position before it) of the power chain `base^exp…` whose last term ends at `end`, or undefined where the
 * term there is no power (an exponent of a one-line caret, or a power of its own; then x² and xʸ insert their caret as before).
 */
export function linePowerStart(mf: Field, end: number): number | undefined {
  if (end < 1) return undefined;
  const d = depthAt(mf, end);
  let powered = false;
  for (let o = end; ; ) {
    const r = termRange(mf, o);
    if (!r || r[1] !== o) return undefined; // no term there (a caret after an operator): nothing to bracket
    const c = caretBefore(mf, r[0], d);
    // a term that is itself a power (x⁻¹'s `(2)^{-1}`, 10ˣ, eˣ) is a base that ends in a power too
    if (c === undefined) return powered || latexAt(mf, o).startsWith("^") ? r[0] : undefined;
    powered = true;
    o = atomStart(mf, c); // the base's last atom
    if (o < 1 || depthAt(mf, o) !== d) return undefined;
  }
}
