// SPDX-License-Identifier: GPL-3.0-or-later
// R1094 (F668; owner, 2026-12-28: "(3+1)², stay in the box"): the caret after a power's base stands right before the exponent's
// atom (`3‸²`, stops.ts isStop), so a key typed there went in before the exponent, which moved onto the new term: x², 3, +, 1
// was 3+1². A key that is no digit brackets the base first and types into the bracket, `(3+1)²` (R1002's way with a sign). The
// base is a plain number, or one letter, Greek letter or constant (R1094f1: x², x, +, 1 is (x+1)²). A separator, `:`, Store ▶ and
// (R1123: x², x, =, 4 was (x=4)²) a relation are no part of a base: they go after the power. A name typed on a hardware keyboard stays whole (`sin(`, `point2d(`): its
// letter after a letter, and its letters and `(` after digits that follow a letter, stay where they are typed. Loaded with
// the field.
import type { MathfieldElement } from "mathlive";
import { DECIMAL_COMMA, STORE_ARROW, type ActionBody } from "../keyboard/keyboard.ts";
import { depthAt, latexAt } from "./boxes.ts";
import { keyDone } from "./delete.ts";
import { inNumber, isNumberLatex, numberRunStart } from "./numberRun.ts";
import { nextOn, prevOn, scriptsEnd } from "./stops.ts";
import { undoStep } from "./undoStep.ts";

/** Where a key goes from a base: `in` the base's bracket, `out` after the power; `name` (a typed name's letter) and `paren`
 *  (the ( ) key or a typed `(`) in too, unless a name goes on with them (nameGoesOn). Undefined: it stays where it is typed (a digit or a point extends the number; a space only moves; `_` has its own merge with
 *  the exponent; a command). */
export type BaseKey = "in" | "name" | "paren" | "out" | undefined;

const STAYS: ReadonlySet<string> = new Set([..."0123456789. _"]);
// typed characters and inserts: the separators and `:`, then the relations (`=` key, hardware `<` `>`, the palettes' inserts)
const LEAVES: ReadonlySet<string> = new Set([",", ";", ":", "=", "<", ">", "\\le", "\\ge", "\\ne", "==", STORE_ARROW]);
const LETTER = /^[A-Za-z]$/;
const isLetter = (latex: string): boolean => LETTER.test(latex);
const PAREN = "\\left(#0\\right)"; // (the ( ) key's insert, spec/keyboard.yaml `paren`)
/** A base of one atom: a letter, a Greek letter or a constant (π, e, i). */
const ONE = /^(?:[A-Za-z]|\\(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|imaginaryI|exponentialE))$/;

export function baseKey(a: ActionBody): BaseKey {
  if (a.kind === "type") return STAYS.has(a.text) ? undefined : LEAVES.has(a.text) ? "out" : a.name && isLetter(a.text) ? "name" : "in";
  // (a typed name's `(` takes the name: its digits, log10, are no number base)
  if (a.kind !== "insert" || a.call || a.latex === DECIMAL_COMMA) return undefined;
  return LEAVES.has(a.latex) ? "out" : a.latex === PAREN ? "paren" : "in";
}

/** The offset before the first atom of the base that ends at the caret and has a power: a plain number (digits, a point, the
 *  decimal comma) or one letter or constant; else undefined. A number with an ᴇ part is no plain number, and a letter after a
 *  letter is part of a longer name. */
export function powerBase(mf: MathfieldElement): number | undefined {
  const e = mf.position;
  if (!mf.selectionIsCollapsed || e < 1) return undefined;
  const last = latexAt(mf, e);
  const number = isNumberLatex(last);
  if (!number && !ONE.test(last)) return undefined;
  const q = nextOn(mf, e);
  if (q === undefined || !latexAt(mf, q).startsWith("^")) return undefined;
  const d = depthAt(mf, e);
  if (number) {
    const s = numberRunStart(mf, e, d);
    return inNumber(mf, s, d) ? undefined : s;
  }
  const s = prevOn(mf, e);
  return isLetter(last) && depthAt(mf, s) === d && isLetter(latexAt(mf, s)) ? undefined : s;
}

/** Whether a typed name takes the key at the base that starts after `s`: a hardware letter after a letter (s‸in), and a
 *  letter or `(` after a name with a digit in it (point2‸d, point2d‸(). */
function nameGoesOn(mf: MathfieldElement, kind: "name" | "paren", s: number): boolean {
  const last = latexAt(mf, mf.position);
  if (kind === "name" && isLetter(last)) return true;
  if (!isNumberLatex(last) && !isLetter(last)) return false; // (π or a Greek letter is no part of such a name)
  return isLetter(latexAt(mf, numberRunStart(mf, s, depthAt(mf, s)))); // a letter before the base and the digits before it
}

/** Run a key's edit (`key`) where `kind` says it goes from a power's base; elsewhere as it is. The bracket and the key
 *  are one Undo step, and ⌫ right after takes both back (delete.ts keyDone). */
export function fromBase(mf: MathfieldElement, kind: BaseKey, key: () => void): void {
  const s = kind && powerBase(mf);
  if (s === undefined || ((kind === "name" || kind === "paren") && nameGoesOn(mf, kind, s))) return key();
  if (kind === "out") {
    mf.position = scriptsEnd(mf, mf.position);
    return key();
  }
  const atoms = mf.getValue(s, mf.position, "latex");
  undoStep(mf, () => {
    mf.selection = { ranges: [[s, mf.position]] };
    mf.insert(`\\left(${atoms}\\right)`, { format: "latex", selectionMode: "after" });
    mf.position -= 1; // into the bracket, after the base
    key();
  });
  keyDone(mf, { bracket: s, atoms });
}
