// SPDX-License-Identifier: GPL-3.0-or-later
// R963 (bu-1): a row's frozen Ans (G642, R836) is kept in one fixed form, the point and no digit groups, and drawn, copied and
// spoken through the decimal mark and the groups in force at that time, as a unit row's number is (Session.display): a
// switch of the mark never turns 12,345 into 12345 or the reverse. `fixed` stamps the form ("grouped": the screen drew the
// value with digit groups, so its drawing has them in today's separator). A snapshot stored before R963 has no stamp: the
// store's reader gives it one (entry/ansLegacy.ts, in storedItem.ts's lazy chunk), so every row in memory is stamped.
import { GROUP_LATEX, groupSepFor, type GroupSep } from "../render/home.ts";
import { commaResult } from "../state/displayMode.ts";
import { freezeAns } from "./macros.ts";

/** The stamp of a fixed `shown`: "plain" drawn as it stands, "grouped" with the digit groups in force. */
export type AnsFixed = "plain" | "grouped";

/** What a frozen Ans keeps of its drawing. */
export interface FrozenAns {
  shown?: string;
  fixed?: AnsFixed;
}

/** The look of the moment: the decimal comma, and `groupSep` for a drawing with groups (the screen's row); without it none
 *  (Copy and the text writers, which drop groups anyway). */
export interface AnsLook {
  decimalComma?: boolean;
  groupSep?: GroupSep;
}

/** A thin-space digit group (render/home.ts groupDigits), also before R40's muted tail (`\class{unc}{…}`). */
export const THIN_GAP = /(?<=\d)\\,(?=\d|\\class\{unc\}\{\d)/g;

/** The fixed form of a value drawn in point mode with thin-space groups (Session.ansOf): the groups dropped, and the stamp. */
export function fixedShown(latex: string): { shown: string; fixed: AnsFixed } {
  const shown = latex.replace(THIN_GAP, "");
  return { shown, fixed: shown === latex ? "plain" : "grouped" };
}

/** A LaTeX value's digits in groups of three, as groupDigits draws a mantissa: from the decimal mark outward, on a side with
 *  five or more digits; `both` false (the apostrophe, the comma) groups only the digits before the mark. */
export const groupLatex = (s: string, sep: string, both: boolean): string =>
  s.replace(/(\.|\{,\})?(\d{5,})/g, (m, mark: string | undefined, d: string) =>
    mark ? (both ? mark + d.replace(/(\d{3})(?=\d)/g, (g) => g + sep) : m) : d.replace(/\B(?=(\d{3})+$)/g, () => sep));

/** The value Ans had, as LaTeX in `look`; undefined when the snapshot kept no drawing (the word Ans stays). */
export function ansShown(a: FrozenAns | undefined, look: AnsLook): string | undefined {
  if (a?.shown === undefined) return undefined;
  if (!a.fixed) return a.shown; // no stamp (never in memory once read, storedItem.ts): as it was drawn, as before R963
  const s = look.decimalComma ? commaResult(a.shown, true) : a.shown;
  if (a.fixed !== "grouped" || look.groupSep === undefined) return s;
  const sep = groupSepFor(look.groupSep, look.decimalComma);
  return groupLatex(s, GROUP_LATEX[sep], sep === "thin");
}

/** A row's input with each `\ans` as `\ansv{the value Ans had}` in `look` (freezeAns). */
export const frozenInput = (latex: string, a: FrozenAns | undefined, look: AnsLook): string => {
  const shown = ansShown(a, look);
  return shown === undefined ? latex : freezeAns(latex, { shown });
};
