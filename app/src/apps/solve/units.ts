// SPDX-License-Identifier: GPL-3.0-or-later
// R502: the units of Solve's Num rows as the app keeps them: each row's slot (units/types.ts UnitSlot, what the unit box
// holds) with its text as written when it was set (units/build.ts slotText), so the table draws it without the units' index.
import { validSlot } from "../../input/chipUnit.ts";
import type { UnitSlot } from "../../units/types.ts";
import type { SolveApp } from "./app.svelte.ts";

export interface RowUnit {
  readonly slot: UnitSlot;
  readonly text: string;
}

/** The units of a stored record, checked: a row with a value, a readable slot and its text; a record from before R502 has none. */
export function restoredUnits(units: unknown, texts: unknown, values: Readonly<Record<string, string>>): Record<string, RowUnit> {
  const out: Record<string, RowUnit> = {};
  if (!units || typeof units !== "object" || !texts || typeof texts !== "object") return out;
  for (const [name, stored] of Object.entries(units as Record<string, unknown>)) {
    const text = (texts as Record<string, unknown>)[name];
    const slot = validSlot(stored);
    if (name in values && slot && typeof text === "string" && text !== "") out[name] = { slot, text };
  }
  return out;
}

/** ☰ Clear of the last equation: the Num rows' values go, their units with them. Returns what puts them back (Undo). */
export function clearedRows(app: SolveApp): () => void {
  const { values, units, warned, copies, confirmed, entered } = app;
  [app.values, app.units, app.warned, app.copies, app.confirmed, app.entered] = [{}, {}, {}, {}, {}, {}];
  return () => {
    [app.values, app.units, app.warned, app.copies, app.confirmed, app.entered] = [values, units, warned, copies, confirmed, entered];
  };
}
