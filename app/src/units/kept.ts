// SPDX-License-Identifier: GPL-3.0-or-later
// R902, R760: the line the unit view last left with kept slots (units/view.ts keep, which holds the slots), while it stands
// unchanged: entered so in Home, which has no units, its row says the unit was dropped (G392's note); the units key on the
// unchanged line shows the slots again (docs/04 4.3 "The way back"). Any edit, clear or submit of the line drops the record
// (entry/controller.ts, entry/fieldUp.ts; Session.submit takes it; the view opens only on a field that is up), and with it the
// slots, which the view reads only for the line left: a new line with the same text starts empty. Its own module, with no
// imports, in the start chunk.
let left: string | undefined;

/** The unit view left `latex` with slots (undefined: with none, or the line changed). */
export const leaveLine = (latex?: string): void => void (left = latex);
/** The unit view's slots are the line's: it is the line the view left, unchanged. */
export const isLeft = (latex: string): boolean => left === latex;
/** The line changed: no note, and no slots, for what comes next. */
export const dropLeft = (): void => leaveLine();
/** Enter on `latex`: true when it is the line the view left, unchanged; the record goes either way. */
export const takeLeft = (latex: string): boolean => {
  const was = left === latex;
  left = undefined;
  return was;
};
