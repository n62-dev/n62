// SPDX-License-Identifier: GPL-3.0-or-later
// R1054 (F577): eˣ and 10ˣ pressed with the caret at the end of a power's base that already holds atoms (`x²`, then 8 3 ×, then 10ˣ).
// MathLive keeps the exponent as an atom of its own after the base (boxes.ts), so the key's own `10^{□}` went in before it and
// the line read `83×10^□^2`, a script right after a script that Enter refuses. The base is one bracketed term instead,
// `(83×10^□)²` (R958's rule: a key never leaves a ^ behind another ^; R1051 did the lone □ base). Loaded with the field.
import type { MathfieldElement } from "mathlive";
import { depthAt, isScript, latexAt } from "./boxes.ts";
import { isNumberLatex } from "./numberRun.ts";
import { level, termRange } from "./term.ts";
import { contentBaseForm, TEN_POW } from "./runtimeForms.ts";

/** The operators a base's content can end on: the term before them goes with them (`83×`, the key follows). */
const JOINS: ReadonlySet<string> = new Set(["\\times", "\\div", "\\cdot"]);

/**
 * Where the base of the power that follows the caret starts, when the caret is at the end of a base that holds content (not a lone □:
 * R1051's branch): the start of the last term before the caret, with the operator after it when the caret stands right after one
 * (`2+83×|^2` is 83×; the 2 + before it stays outside). Undefined for a caret anywhere else, a selection, or a base that is only an
 * operator.
 */
export function contentBase(mf: MathfieldElement): number | undefined {
  const e = mf.position;
  if (!mf.selectionIsCollapsed || e < 1) return undefined;
  const d = depthAt(mf, e);
  let q = e + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d || !latexAt(mf, q).startsWith("^")) return undefined; // (the next atom is the power's)
  const row = level(mf, e);
  const i = row.indexOf(e);
  if (i < 0 || isScript(mf, e)) return undefined;
  const k = JOINS.has(latexAt(mf, e)) ? i - 1 : i; // the term before an operator the caret follows
  const o = row[k];
  if (o === undefined) return undefined;
  return termRange(mf, o)?.[0];
}

/** The key's insert for the base that starts at `from` (contentBase): `(` the base's own LaTeX, the key's power `)`; it replaces the
 *  base. After a digit 10ˣ keeps R27a's ×. The base is written out, not `#@`: MathLive leaves `#@` as text for a base that ends
 *  on an operator. */
export function inBaseForm(mf: MathfieldElement, from: number, latex: string): string {
  const e = mf.position;
  return contentBaseForm(mf.getValue(from, e, "latex"), latex, latex === TEN_POW && isNumberLatex(latexAt(mf, e)));
}
