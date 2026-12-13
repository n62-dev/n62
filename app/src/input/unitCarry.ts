// SPDX-License-Identifier: GPL-3.0-or-later
// R1010: the text of what the units key carries to Units' line (units/open.ts; docs/05 3.7). The entry's LaTeX, so it
// lives here (P20: no text reading under units/). Loaded with the unit view.

const ANS = /\\ans(?![A-Za-z])/g;

/** `latex` with each Ans as the result chip `make` gives (none, or no Ans: as it is), in brackets beside a number or a
 *  chip: Ans multiplies what stands beside it unwritten, a result chip does not (parse.ts besideResult). */
export function chipForAns(latex: string, make: () => string | undefined): string {
  const chip = latex.search(ANS) < 0 ? undefined : make();
  if (!chip) return latex;
  return latex.replace(ANS, (ans, at: number) => {
    const beside = /[\d.}]$/.test(latex.slice(0, at).trimEnd()) || /^\s*(?:[\d.]|\\res(?![a-z])|\\ans(?![A-Za-z]))/.test(latex.slice(at + ans.length));
    return beside ? `\\left(${chip}\\right)` : chip;
  });
}

/** An app row's answer as LaTeX (R368): its `E-7` as ×10⁻⁷, as the app's To Home draws it. */
export const appLatex = (value: string): string => value.replace(/E\+?(-?\d+)$/, "\\times10^{$1}");
