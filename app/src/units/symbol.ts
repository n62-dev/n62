// SPDX-License-Identifier: GPL-3.0-or-later
// R583 (F363): a unit's symbol as it is drawn. The Find index takes qalc's symbols, which write a variant or a region as a
// suffix after an underscore (`gal_US`, `oz_t`, `cal_th`) or a name (`s_ton`, `l_ton`); the screen draws the symbol: the
// ones whose suffix is a name as the pad's legends say them (ton, l ton), every other `base_X` as the base with X upright and
// lowered. The slot, the result, the history row and the pad's legends all read this one function. Pure; only erasable TypeScript.

/** Symbols whose suffix is a name, not a variant, as the pad's legends spell them (spec/unit-pad.yaml `label`). */
const NAMED: Readonly<Record<string, string>> = { s_ton: "ton", l_ton: "l ton", l_cwt: "l cwt" };

/** The names of the user's own units (units/slot.ts slotCatalogue sets them from the Find items under OWN_PREFIX): drawn as
 *  typed, never cut at an inner `_` (`bag_of_rice` is one name, not "bag of" with "rice"). Only a unit's own name can be here. */
let OWN = new Set<string>();
export const keepSymbols = (names: Iterable<string>): void => void (OWN = new Set(names));

/** A run of a drawn symbol: plain text, or `sub` text (the variant, upright and lowered). */
export interface SymbolRun { readonly t: string; readonly sub?: true }

/** `text` cut into pieces: each maximal run of characters outside `seps` is a symbol (`sym` true), what lies between is not. */
function pieces(text: string, seps: string): { s: string; sym: boolean }[] {
  const out: { s: string; sym: boolean }[] = [];
  for (const ch of text) {
    const sym = !seps.includes(ch);
    if (out.at(-1)?.sym === sym) out.at(-1)!.s += ch;
    else out.push({ s: ch, sym });
  }
  return out;
}

/** One symbol (no operator, space or power in it) as runs: the named ones whole, `base_X` as the base (an inner `_` a
 *  space: `fl_oz_UK` is "fl oz" with UK), anything else as it is. */
export function symbolRuns(sym: string): SymbolRun[] {
  const name = NAMED[sym];
  if (OWN.has(sym)) return [{ t: sym }];
  if (name !== undefined) return [{ t: name }];
  let i = -1;
  for (let j = 0; j < sym.length; j++) if (sym[j] === "_") i = j; // (no pattern, G88: the last `_`)
  if (i < 1 || i === sym.length - 1) return [{ t: sym }];
  return [{ t: sym.slice(0, i).replaceAll("_", " ") }, { t: sym.slice(i + 1), sub: true }];
}

/** A unit's text ("gal_US/min", "N·m", "s_ton") as runs: each symbol in it drawn by `symbolRuns`, what lies between them
 *  (spaces, · / ( ) and powers) as it is. */
export function unitRuns(text: string): SymbolRun[] {
  return pieces(text, " ·⋅/∕()×*⁰¹²³⁴⁵⁶⁷⁸⁹⁻").flatMap((p) => (p.sym ? symbolRuns(p.s) : [{ t: p.s }]));
}

/** The symbol of a Find chip (`s_ton`, `gal_US`, `m_e\cdot c^{2}`: the inside of its `\mathrm{…}`) as LaTeX for that
 *  place: the inside of a `\mathrm{…}`, no `\_` in it, each symbol in it drawn by `symbolRuns`. A symbol with no `_` is unchanged. */
export function unitSymbolLatex(sym: string): string {
  return pieces(sym.replaceAll("\\_", "_"), " \t\n\\{}^,()")
    .map((p) => {
      if (!p.sym) return p.s;
      const [a, b] = symbolRuns(p.s);
      const base = (a?.t ?? p.s).replaceAll(" ", "\\ ");
      return b ? `\\mathrm{${base}}_{\\mathrm{${b.t}}}` : base;
    })
    .join("");
}

/** A unit's text in LaTeX text mode, the pieces joined for `\text{…}` (chipUnit.ts unitLatex gives each its escapes): the
 *  runs as `\text{base}_{\text{X}}\text{rest}`. `esc` escapes one run's LaTeX specials. */
export function unitTextLatex(text: string, esc: (s: string) => string): string {
  return unitRuns(text).map((r) => (r.sub ? `}_{\\text{${esc(r.t)}}}\\text{` : esc(r.t))).join("").replaceAll("\\text{}", "");
}
