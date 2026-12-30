// SPDX-License-Identifier: GPL-3.0-or-later
// R1107: our own clipboard type beside the plain text of a Ctrl+C or Ctrl+X on the line (entry/fieldUp.ts): the line's
// LaTeX with the values of its chips, which a system paste reads first (clipboard/actions.svelte.ts). Only this type is
// ever read as LaTeX; a text from outside goes to the number reader.
import { ANS_KEY, chipKeysIn, pruneChips, validChips, type ChipTable } from "../input/chips.ts";

export const OWN_TYPE = "application/x-n62-latex";

/** `latex` (the line, or a `part` of it that is not all of it) as our type holds it: with the chips of `table` it refers to,
 *  and the decimal mark it was written with. */
export const writeOwn = (latex: string, table: ChipTable, comma: boolean, part: boolean): string =>
  JSON.stringify({ latex, chips: pruneChips(table, latex), comma, part });

/** Our type read back; null when it is none of ours (empty, broken, a chip without its value: its number would name
 *  another value on this line), or written under the other decimal mark (its `,` would read otherwise). */
export function readOwn(data: string, comma: boolean): { latex: string; chips: ChipTable; part: boolean } | null {
  let d: { latex?: unknown; chips?: unknown; comma?: unknown; part?: unknown };
  try {
    d = JSON.parse(data) as typeof d;
  } catch {
    return null;
  }
  const latex = d?.latex;
  if (typeof latex !== "string" || latex === "" || d.comma !== comma) return null;
  const chips = validChips(d.chips) ?? {};
  return [...chipKeysIn(latex)].every((k) => k === ANS_KEY || Object.hasOwn(chips, k)) ? { latex, chips, part: d.part === true } : null;
}
