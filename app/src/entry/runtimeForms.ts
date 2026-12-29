// SPDX-License-Identifier: GPL-3.0-or-later
// R941: the templates `field.ts` builds at run time from a key's insert, in one place and plain TypeScript (no
// MathLive), so the ⌫ grid (test/bksp-grid.spec.ts) enumerates the very strings the field inserts: a new key or a new
// run-time form is in the grid by construction. Each function returns the string `field.ts` used to build inline.

/** The literal caret of the one-line mode, as MathLive serialises it (the parser reads it as a power). */
export const CARET = '\\char"5E ';

/** A power key's template (R17): x², xʸ and x⁻¹ (`#@^…`), or the bare caret of the one-line mode. */
export const isPowerInsert = (latex: string): boolean => latex.startsWith("#@^") || latex.startsWith(CARET);

/** DMS (Tmpl palette, R27a): its degrees are the key's argument (`#@`), as a power's base is. */
export const isDmsInsert = (latex: string): boolean => latex.startsWith("#@\\degree");

/** What follows the key's `#@` (the whole insert where it has none): the `rest` of {@link wrapForm}. */
export const wrapRest = (latex: string): string => (latex.startsWith("#@") ? latex.slice(2) : latex);

/** The 10ˣ key's insert (Shift + LOG). */
export const TEN_POW = "10^{#0}";

/** The eˣ key's insert (Shift + LN). */
export const E_POW = "\\exponentialE^{#0}";

/** R1051: eˣ or 10ˣ, the two keys that are a power of their own (no `#@`, so no base to take). */
export const isExpKeyInsert = (latex: string): boolean => latex === E_POW || latex === TEN_POW;

/** R585 (F365): ∥ right after a value takes it in, `par(value, □)`: the key's `#0` gets the separator (the `,` key's
 *  own, `;` with the decimal comma, R57) and a box for the second argument. */
export function infixForm(latex: string, decimalComma: boolean): string {
  return latex.replace("#0", `#0${decimalComma ? ";" : ","}#?`);
}

/** R17: a power or DMS key on a selection (or a compound term, L9): the selection is the key's `#@`, in brackets
 *  unless it is one plain term (`bare`). `rest` is the key's insert without its leading `#@`. */
export function wrapForm(rest: string, bare: boolean): string {
  return (bare ? "#@" : "\\left(#@\\right)") + rest;
}

/** R1069 (F603), R1100 (F675): one-line x² and xʸ on an empty line with no Ans, or with no term before the caret: no base,
 *  so a bracketed box as x⁻¹'s one-line form; xʸ's bare caret gets a box for its exponent too, `(□)^□`. `box`: `#?` on a
 *  line with text, where `#@` would take a `^` before the caret, `(2^)^2`. */
export function emptyLineForm(latex: string, box: "#@" | "#?" = "#@"): string {
  return wrapForm(latex, false).replace("#@", box) + (latex === CARET ? "#?" : "");
}

/** R27a (F22): after a digit the 10ˣ key's 10 would join the number (5 10ˣ 2 was 510²), so the line says 5×10². */
export function tenPowAfterDigit(latex: string = TEN_POW): string {
  return `\\times${latex}`;
}

/** R958 (F508): a power or DMS key on a power's empty base □ fills that box: the key's whole template, in the bracket a power's
 *  base needs (`□^{□}` then xʸ is `(□^{□})^{□}`, not the double script `(□)^{□}^{□}`). */
export function baseForm(rest: string): string {
  return `\\left(#@${rest}\\right)`;
}

/** R1051 (F577): eˣ or 10ˣ on a power's empty base □ fills that box, in R958's bracket and with the key's own `#0`:
 *  `\\left(\\exponentialE^{#0}\\right)`, so ^2 stays the base's (the key has no `#@`, {@link baseForm} cannot take it). */
export function keyBaseForm(latex: string): string {
  return `\\left(${latex}\\right)`;
}

/** R1054 (F577): eˣ or 10ˣ at the end of a power's base that holds atoms: the `base` (its LaTeX) and the key's power in one
 *  bracket, `(83×10^□)`, the key's box `#?` and the × R27a puts after a digit (`afterDigit`) as on a plain line. */
export function contentBaseForm(base: string, latex: string, afterDigit: boolean): string {
  const key = latex.replace("#0", "#?");
  return `\\left(${base}${afterDigit ? tenPowAfterDigit(key) : key}\\right)`;
}
