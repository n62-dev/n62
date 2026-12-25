// SPDX-License-Identifier: GPL-3.0-or-later
// R1010: the text of what the units key carries to Units' line (units/open.ts; docs/05 3.7). The entry's LaTeX, so it
// lives here (P20: no text reading under units/). Loaded with the unit view. `appShown` is also the row bar's insert
// (clipboard/actions.svelte.ts), so an app row's answer goes on either line drawn the same.
import { commaResult } from "../state/displayMode.ts";
import type { Chip } from "./chips.ts";
import { unitLatex } from "./chipUnit.ts";
import { groupClose } from "./groupClose.ts";

const ANS = /\\ans(?![A-Za-z])/g;

export const hasAns = (latex: string): boolean => latex.search(ANS) >= 0;

/** unitLatex's opening, up to the group that holds the unit's text. */
const UNIT = unitLatex("").slice(0, unitLatex("").indexOf("{\\,"));

/** R1060 (F592): `latex` with each result chip drawn as its number (and σ) alone: on a Units line a chip's unit is in its
 *  box (chipUnit.ts chipSlot), so what is drawn is what computes, and a box emptied or changed leaves no unit behind. The
 *  chip keeps its unit in the chip table. Only unitLatex writes this wrapper on a line. */
export function bareChips(latex: string): string {
  let out = latex;
  for (let at = out.indexOf(UNIT); at >= 0; at = out.indexOf(UNIT)) {
    const end = groupClose(out, at + UNIT.length);
    if (end < 0) break;
    out = out.slice(0, at) + out.slice(end + 1);
  }
  return out;
}

/** `latex` with each Ans as the result chip `make` gives (none, or no Ans: as it is), in brackets beside a number or a
 *  chip: Ans multiplies what stands beside it unwritten, a result chip does not (parse.ts besideResult). */
export function chipForAns(latex: string, make: () => string | undefined): string {
  const chip = hasAns(latex) ? make() : undefined;
  if (!chip) return latex;
  return latex.replace(ANS, (ans, at: number) => {
    const beside = /[\d.}]$/.test(latex.slice(0, at).trimEnd()) || /^\s*(?:[\d.]|\\res(?![a-z])|\\ans(?![A-Za-z]))/.test(latex.slice(at + ans.length));
    return beside ? `\\left(${chip}\\right)` : chip;
  });
}

/** R368: what an app row's (first) answer is drawn as on a line, as the app's To Home draws it (apps/toHome.ts
 *  answerShown): `E-7` as ×10⁻⁷, in the decimal mark, or the bare ⚠ when no digit is confirmed; then its unit's text (R521),
 *  any the chip carries (R521f1: a ratio too, which chipUnit refuses; none on a chip without one, so what is drawn goes in).
 *  Read from the row's own parts, not through apps/appRow.ts, so no chunk joins the start's preload list. */
export function appShown(a: { value: string; unit?: string; chip: Chip }, decimalComma: boolean): string {
  const unit = a.unit && a.chip.unit ? unitLatex(a.unit) : "";
  if (a.chip.reliableDigits === 0 && !a.chip.warn) return `⚠${unit}`;
  const latex = a.value.replace(/E\+?(-?\d+)$/, "\\times10^{$1}");
  return (decimalComma ? commaResult(latex, true) : latex) + unit;
}
