// SPDX-License-Identifier: GPL-3.0-or-later
// R347: which history row is a unit view's formula row (units/row.ts formulaRow): a finished unit row with no chip, no value
// and no `full`. Home reads it as a row with no value: Ans after it is refused (Session.submit), a tap or Enter on it puts
// its request back on the line with its slots, never the formula (clipboard/actions.svelte.ts insertResult), Home draws it as
// its text (state/displayMode.ts renderPoint) and the session line says so (state/sessionLine.ts `formula`, which Copy as
// Python refuses). Its own module, with no imports, so the start chunk, the draw chunk and the clipboard chunk ask the one rule.

/** What the rule reads of a row (a HistoryItem; a drawn row, fmtModes.ts NumericResult). */
export interface FormulaRowFacts {
  status?: string;
  units?: { chip?: unknown } | null;
  value?: unknown;
  full?: unknown;
}

export const isFormulaRow = (item: FormulaRowFacts): boolean =>
  item.status === "done" && !!item.units && item.units.chip === undefined && item.value === undefined && item.full === undefined;
