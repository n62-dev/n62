// SPDX-License-Identifier: GPL-3.0-or-later
// R347: which history row is a unit view's formula row (units/row.ts formulaRow): a finished unit row with no chip, no value
// and no `full`. Home reads it as a row with no value: Ans after it is refused (Session.submit), a tap or Enter on it puts
// its request back on the line with its slots, never the formula (clipboard/actions.svelte.ts insertResult). Its own module,
// with type imports only, so the start chunk and the clipboard chunk can ask it.
import type { HistoryItem } from "../state/session.svelte.ts";

export const isFormulaRow = (item: Pick<HistoryItem, "status" | "units" | "value" | "full">): boolean =>
  item.status === "done" && typeof item.units === "object" && item.units !== null && item.units.chip === undefined && item.value === undefined && item.full === undefined;
