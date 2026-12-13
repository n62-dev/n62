// SPDX-License-Identifier: GPL-3.0-or-later
// R1009 (R760 before): the boxes of Units' formula, kept beside its line: the text the unit view last left and its units by
// prompt id (units/view.ts keep). They stay through edits of the line: the view that opens next maps them to the new text by
// its numbers and names (input/unitBoxes.ts). They go with the line when it is cleared (Esc, Shift + Esc, Store ▶), and Undo
// brings both back; a whole other line (a recall, a picked row, a place switch: entry.set) or an Enter that sends it
// (Session.submit) drops them. R347: a formula row put back on the line (clipboard/actions.svelte.ts insertResult) leaves
// them the same way, with the row's slots. R1008: Units' line is its own (main.ts sets it aside with its boxes on a
// switch). Its own module, with no imports but a type, in the start chunk.
import type { UnitSlot } from "./types.ts";

export interface Boxes {
  latex: string;
  slots: Readonly<Record<string, UnitSlot>>;
  /** The line was cleared: nothing reads them until an Undo brings the line back. */
  cleared?: boolean;
  /** The line a clear took, when it was edited since `latex`: its Undo brings the boxes back too. */
  gone?: string;
}

let left: Boxes | undefined;

/** The unit view left `latex` with these units in its boxes (undefined: with none). */
export const leaveLine = (latex?: string, slots?: Boxes["slots"]): void => void (left = latex === undefined || !slots ? undefined : { latex, slots });
/** A whole other line, or the line was sent: no boxes for what comes next. */
export const dropLeft = (): void => leaveLine();
/** Esc, Clear: the boxes go with the line `gone`. */
export const clearLeft = (gone?: string): void => void (left && !left.cleared && Object.assign(left, { cleared: true, gone }));
/** The line is now `line` after an edit, `undone` by Undo or Redo. An edit that empties it (⌫) clears it as Esc does. After
 *  a clear, only the Undo that brings the line back revives them, and any other edit is a new line's; a Redo of that clear
 *  takes them again. */
export function lineEdited(line: string | undefined, undone: boolean): void {
  if (!left) return;
  if (undone) left.cleared = line !== left.latex && line !== left.gone && (left.cleared || line === "");
  else if (left.cleared) left = undefined;
  else if (line === "") Object.assign(left, { cleared: true, gone: undefined });
}
/** The boxes of the line, to map onto its text; none once it was cleared. */
export const keptBoxes = (): Boxes | undefined => (left?.cleared ? undefined : left);
/** The record as it is, for the line that is set aside (R1008), and back. */
export const takeBoxes = (): Boxes | undefined => left;
export const putBoxes = (b: Boxes | undefined): void => void (left = b);
