// SPDX-License-Identifier: GPL-3.0-or-later
// R1060: what a parsed line's facts write on its history row (Session.finish, through entry.ts), in the parser's chunk.
// The entry's LaTeX, so it lives here (P20). Not in unitCarry.ts: that file takes the draw code (state/displayMode.ts)
// with it, which the parser never waits for.
import { chipKeysIn, resKey, type ChipTable } from "./chips.ts";
import { UNIT_OPEN, unitLatex } from "./chipUnit.ts";
import { groupClose } from "./groupClose.ts";

/** unitCarry.ts bareChips's inverse, for a line sent from Units without its boxes (▶, :=): the chip stores its own unit
 *  (G371), so each bare result chip is drawn with that unit again and the row reads what was stored. */
export function unitChips(latex: string, chips: ChipTable): string {
  let out = latex;
  for (const key of chipKeysIn(latex)) {
    const text = chips[key]?.unit?.text; // (a stored chip's unit is unchecked: chips.ts validChips)
    if (typeof text !== "string") continue; // (only a result chip has one)
    const open = `\\res{${key.slice(resKey("").length)}}{`;
    for (let at = out.indexOf(open); at >= 0; at = out.indexOf(open, at + open.length)) {
      const end = groupClose(out, at + open.length - 1);
      if (end >= 0 && !out.slice(at, end).includes(UNIT_OPEN)) out = out.slice(0, end) + unitLatex(text) + out.slice(end);
    }
  }
  return out;
}

/** `units`: the row is Units'. R63: a chip's unit (Ans's too) dropped is noted (G782: a ratio's never is); not by a
 *  store in Units, which keeps it. */
export function parsedOnRow(
  row: { latex: string; inexactInput?: boolean; unitDropped?: true },
  p: { inexact: boolean; unitDropped?: true; unitStored?: true },
  chips: ChipTable,
  units: boolean,
): void {
  if (p.inexact) row.inexactInput = true;
  if (units) row.latex = unitChips(row.latex, chips);
  if (p.unitDropped && !(units && p.unitStored)) row.unitDropped = true;
}
