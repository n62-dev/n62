// SPDX-License-Identifier: GPL-3.0-or-later
// R1094 (F668; owner, 2026-12-28: "(3+1)², stay in the box"): the caret after the digits of a power's base stands right before
// the exponent's atom (`3‸²`, stops.ts isStop), so a key typed there went in before the exponent, which moved onto the new term:
// x², 3, +, 1 was 3+1². A key that is no digit brackets the number first and types into the bracket, `(3+1)²` (R1002's way with a
// sign). A separator, `:` and Store ▶ are no part of a base: they go after the power. Loaded with the field.
import type { MathfieldElement } from "mathlive";
import { DECIMAL_COMMA, STORE_ARROW, type ActionBody } from "../keyboard/keyboard.ts";
import { depthAt, latexAt } from "./boxes.ts";
import { keyDone } from "./delete.ts";
import { inNumber, isNumberLatex, numberRunStart } from "./numberRun.ts";
import { nextOn, scriptsEnd } from "./stops.ts";
import { undoStep } from "./undoStep.ts";

/** Where a key goes from a base: `in` the base's bracket, or `out`, after the power. Undefined: it stays where it is typed (a
 *  digit or a point extends the number; a space only moves; `_` has its own merge with the exponent; a command). */
export type BaseKey = "in" | "out" | undefined;

const STAYS: ReadonlySet<string> = new Set([..."0123456789. _"]);
const LEAVES: ReadonlySet<string> = new Set([",", ";", ":"]);

export function baseKey(a: ActionBody): BaseKey {
  if (a.kind === "type") return STAYS.has(a.text) ? undefined : LEAVES.has(a.text) ? "out" : "in";
  // (a typed name's `(` takes the name: its digits, log10, are no number base)
  if (a.kind === "insert") return a.call || a.latex === DECIMAL_COMMA ? undefined : a.latex === STORE_ARROW ? "out" : "in";
  return undefined;
}

/** The offset before the first atom of the plain number (digits, a point, the decimal comma) that ends at the caret and is a
 *  power's base, or undefined. A number with an ᴇ part is no plain number. */
export function numberBase(mf: MathfieldElement): number | undefined {
  const e = mf.position;
  if (!mf.selectionIsCollapsed || e < 1 || !isNumberLatex(latexAt(mf, e))) return undefined;
  const q = nextOn(mf, e);
  if (q === undefined || !latexAt(mf, q).startsWith("^")) return undefined;
  const d = depthAt(mf, e);
  const s = numberRunStart(mf, e, d);
  return inNumber(mf, s, d) ? undefined : s;
}

/** Run a key's edit (`key`) where `kind` says it goes from a power's number base; elsewhere as it is. The bracket and the key
 *  are one Undo step, and ⌫ right after takes both back (delete.ts keyDone). */
export function fromBase(mf: MathfieldElement, kind: BaseKey, key: () => void): void {
  const s = kind && numberBase(mf);
  if (s === undefined) return key();
  if (kind === "out") {
    mf.position = scriptsEnd(mf, mf.position);
    return key();
  }
  const digits = mf.getValue(s, mf.position, "latex");
  undoStep(mf, () => {
    mf.selection = { ranges: [[s, mf.position]] };
    mf.insert(`\\left(${digits}\\right)`, { format: "latex", selectionMode: "after" });
    mf.position -= 1; // into the bracket, after the digits
    key();
  });
  keyDone(mf, { bracket: s, digits });
}
