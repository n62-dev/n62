// SPDX-License-Identifier: GPL-3.0-or-later
// G624 (F441): a CAS answer that holds Giac's rootof (solve of a cubic with three real roots, eigenvals) is drawn with each
// such element's decimal beside it, `1/54·rootof(…) ≈ -1.87938524157`: nobody can read a root from the rootof alone. Only
// the drawing: the text, `full` and Ans stay Giac's exact text, so approx(Ans) keeps working, and the row's own mark is
// unchanged (an exact answer has none). The decimals are Home's exact-path check of the same value (exactFacts: P against
// P + 20, confirmed digits only), so they equal what Home shows for the same list. Only erasable TypeScript syntax.
import { hasAngleFactor } from "./angles.ts";
import { isError, unquote } from "./giacPrint.ts";
import { defaultHomeSettings } from "./homeDefaults.ts";
import { resultFromFacts } from "./homeResult.ts";
import { exactFacts, holdsRootof, numberLatex, shapeOfValue, type Giac } from "./numeric.ts";

/** The drawn LaTeX of the exact result in `slot` (Giac's text `text`) with the decimal after each element that holds a
 *  rootof; `tex` is Giac's own latex() of it, the fallback. Null: nothing to add (no rootof, or the value is no number, a
 *  list of numbers or a matrix of numbers), so the caller keeps `tex`. */
export function rootofDrawn(giac: Giac, slot: string, text: string, digits: number): string | null {
  // R64: a text with the degree factor is drawn by latexShown without it; a cell drawn here would show it (π/180)
  if (!holdsRootof(text) || hasAngleFactor(text, "printed")) return null;
  const v = giac.value(slot, []);
  const shape = shapeOfValue(v);
  const els = v.elements;
  if (!shape || v.kind === "error" || (shape.kind !== "scalar" && !els)) return null;
  // no re() and im(): Giac's re() of a rootof draws from its random generator, and a later answer that restarts at random
  // (normald_icdf(10^-300)'s newton) changed with it (G624f1); a rootof's parts are no rationals, so the decimals are the same
  const facts = exactFacts(giac, slot, shape, digits, defaultHomeSettings.maxExactDigits, text, v, undefined, 0, false);
  if (!facts) return null;
  const built = resultFromFacts(facts, shape, digits, "exact", false);
  const shows = (k: number): boolean => (shape.kind === "scalar" ? true : holdsRootof(els![k]!)) && !facts[k]!.exact;
  const cell = (k: number, at: string): string | null => {
    const tex = giac.eval(`latex(${at})`);
    if (isError(tex) || tex === "undef") return null;
    const own = built.items?.[k] ?? built;
    // a decimal with no confirmed digit, or one the two evaluations do not agree on, is ⚠, not ≈
    const sign = own.facts.warn || own.facts.reliableDigits === 0 ? "\\text{⚠}" : "\\approx";
    return shows(k) ? `${unquote(tex)} ${sign} ${numberLatex(own.display)}` : unquote(tex);
  };
  if (shape.kind === "scalar") return cell(0, slot);
  const at = (k: number): string => (shape.kind === "list" ? `${slot}[${k}]` : `${slot}[${Math.floor(k / shape.cols)}][${k % shape.cols}]`);
  const out: string[] = [];
  for (let k = 0; k < facts.length; k++) {
    const c = cell(k, at(k));
    if (c === null) return null;
    out.push(c);
  }
  if (shape.kind === "matrix") {
    const rows = Array.from({ length: shape.rows }, (_, r) => out.slice(r * shape.cols, (r + 1) * shape.cols).join("&"));
    return `\\begin{pmatrix}${rows.join("\\\\")}\\end{pmatrix}`;
  }
  return shape.braces ? `\\{${out.join(",")}\\}` : `\\left[${out.join(",")}\\right]`;
}
