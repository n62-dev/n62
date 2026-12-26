// SPDX-License-Identifier: GPL-3.0-or-later
// R125: the digit groups of Solve's and Function's readouts, with the separator of Settings › Numbers › Digit groups, and
// (R579) their signs as Home draws them.
// Drawn text only: Copy, the entry line, the stored values and the cells' data-text stay plain.
import { groupSepFor } from "../render/home.ts";
import { groupMarked } from "../render/groupText.ts";
import type { AppHost } from "./types.ts";

/** R579: a readout's signs as Home draws them (complexToLatex): the true minus, `a − b i` for `a-b*i`. An exponent's
 *  sign stays on its E. Drawn text only, as the groups: Copy and the stored values keep the engine's `-` and `*i`. */
export function homeSigns(text: string): string {
  // the binary sign before the imaginary part is spaced, its `*` is a gap; then every hyphen is a minus
  const spaced = text.replace(/(?<=[^E])[-+](?=i$|(?:[^-+]|E-)*\*i$)|\*(?=i$)/g, (m) => (m === "*" ? "\u2009" : ` ${m} `));
  return spaced.replaceAll("-", "\u2212");
}

/** A readout's text (already with the decimal comma when that is the mark) in groups, as Home's row draws them. */
export function drawnGroups(text: string, settings: AppHost["settings"]): string {
  const comma = settings.decimalMark === "comma";
  return homeSigns(groupMarked(text, groupSepFor(settings.groupSep, comma), comma));
}
