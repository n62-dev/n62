// SPDX-License-Identifier: GPL-3.0-or-later
// R902, R760: the line the unit view last left with kept slots (units/view.ts keep, which holds the slots), while it stands
// unchanged: entered so in Home, which has no units, its row says the unit was dropped (G392's note); the units key on the
// unchanged line shows the slots again (docs/04 4.3 "The way back"). Any edit, clear or submit of the line drops the record
// (entry/controller.ts, entry/fieldUp.ts; Session.submit takes it; the view opens only on a field that is up), and with it the
// slots, which the view reads only for the line left: a new line with the same text starts empty. R347: a formula row put back
// on the line (clipboard/actions.svelte.ts insertResult) leaves it the same way, with the row's slots. Its own module, with no
// imports but a type, in the start chunk.
import type { UnitSlot } from "./types.ts";

let left: string | undefined;
let slots: Readonly<Record<string, UnitSlot>> | undefined;

/** The unit view left `latex` with `kept` slots (undefined: with none, or the line changed). */
export const leaveLine = (latex?: string, kept?: Readonly<Record<string, UnitSlot>>): void => void ((left = latex), (slots = latex === undefined ? undefined : kept));
/** The unit view's slots are the line's: it is the line the view left, unchanged. */
export const isLeft = (latex: string): boolean => left === latex;
/** R760: the slots the line `latex` was left with, while it stands unchanged; undefined for any other line. */
export const keptSlots = (latex: string): Readonly<Record<string, UnitSlot>> | undefined => (left === latex ? slots : undefined);
/** The line changed: no note, and no slots, for what comes next. */
export const dropLeft = (): void => leaveLine();
/** Enter on `latex`: true when it is the line the view left, unchanged; the record goes either way. */
export const takeLeft = (latex: string): boolean => {
  const was = left === latex;
  left = slots = undefined;
  return was;
};
