// SPDX-License-Identifier: GPL-3.0-or-later
// R583 (F363): a unit's symbol as it is drawn. The Find index takes qalc's symbols, which write a variant or a region as a
// suffix after an underscore (`gal_US`, `oz_t`, `cal_th`) or a name (`s_ton`, `l_ton`); the screen draws the symbol: the
// ones whose suffix is a name as the pad's legends say them (ton, l ton), every other `base_X` as the base with X upright and
// lowered. The slot, the result, the history row and the pad's legends all read this one function. Pure; only erasable TypeScript.

/** Symbols whose suffix is a name, not a variant, as the pad's legends spell them (spec/unit-pad.yaml `label`). */
const NAMED: Readonly<Record<string, string>> = { s_ton: "ton", l_ton: "l ton", l_cwt: "l cwt" };

/** A run of a drawn symbol: plain text, or `sub` text (the variant, upright and lowered). */
export interface SymbolRun { readonly t: string; readonly sub?: true }

/** One symbol (no operator, space or power in it) as runs: the named ones whole, `base_X` as the base (an inner `_` a
 *  space: `fl_oz_UK` is "fl oz" with UK), anything else as it is. */
export function symbolRuns(sym: string): SymbolRun[] {
  const name = NAMED[sym];
  if (name !== undefined) return [{ t: name }];
  const i = sym.lastIndexOf("_");
  if (i < 1 || i === sym.length - 1) return [{ t: sym }];
  return [{ t: sym.slice(0, i).replace(/_/g, " ") }, { t: sym.slice(i + 1), sub: true }];
}

/** A unit's text ("gal_US/min", "N·m", "s_ton") as runs: each symbol in it drawn by `symbolRuns`, what lies between them
 *  (spaces, · / ( ) and powers) as it is. */
export function unitRuns(text: string): SymbolRun[] {
  const out: SymbolRun[] = [];
  for (const [i, part] of text.split(/([^\s·⋅/∕()×*⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/).entries()) {
    if (part === "") continue;
    if (i % 2) out.push(...symbolRuns(part));
    else out.push({ t: part });
  }
  return out;
}

/** The symbol of a Find chip (`s_ton`, `gal_US`, `m_e\cdot c^{2}`: the inside of its `\mathrm{…}`) as LaTeX for that
 *  place: the inside of a `\mathrm{…}`, no `\_` in it. A symbol with no `_` is unchanged. */
export function unitSymbolLatex(sym: string): string {
  const s = sym.replace(/\\_/g, "_");
  const named = NAMED[s];
  if (named !== undefined) return named.replace(/ /g, "\\ ");
  if (!s.includes("_")) return s;
  const runs = /^[^\s\\{}^_]+(?:_[^\s\\{}^_]+)*$/.test(s) ? symbolRuns(s) : undefined;
  if (runs?.length === 2) return `\\mathrm{${runs[0]?.t.replace(/ /g, "\\ ")}}_{\\mathrm{${runs[1]?.t}}}`;
  return s.replace(/_([^\s\\{}^_,()]+)/g, "_{\\mathrm{$1}}"); // (a compound: m_e\cdot c^{2})
}

/** A unit's text in LaTeX text mode, the pieces joined for `\text{…}` (chipUnit.ts unitLatex gives each its escapes): the
 *  runs as `\text{base}_{\text{X}}\text{rest}`. `esc` escapes one run's LaTeX specials. */
export function unitTextLatex(text: string, esc: (s: string) => string): string {
  return unitRuns(text).map((r) => (r.sub ? `}_{\\text{${esc(r.t)}}}\\text{` : esc(r.t))).join("").replace(/\\text\{\}/g, "");
}
