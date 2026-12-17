// SPDX-License-Identifier: GPL-3.0-or-later
// R502: the units of Solve's Num rows as the app keeps them: each row's slot (units/types.ts UnitSlot, what the unit box
// holds) with its text as written when it was set (units/build.ts slotText), so the table draws it without the units' index.
import type { UnitSlot } from "../../units/types.ts";
import type { SolveApp } from "./app.svelte.ts";

export interface RowUnit {
  readonly slot: UnitSlot;
  readonly text: string;
}

function validSlot(x: unknown): x is UnitSlot {
  if (!x || typeof x !== "object") return false;
  const { tokens, per } = x as { tokens?: unknown; per?: unknown };
  if (!Array.isArray(tokens) || tokens.length === 0 || (per !== undefined && !Number.isInteger(per))) return false;
  return tokens.every((t: unknown) => {
    if (!t || typeof t !== "object") return false;
    const { unit, prefix, power } = t as Record<string, unknown>;
    return typeof unit === "string" && unit !== "" && (prefix === undefined || typeof prefix === "string") && (power === undefined || typeof power === "string");
  });
}

/** The units of a stored record, checked: a row with a value, a readable slot and its text; a record from before R502 has none. */
export function restoredUnits(units: unknown, texts: unknown, values: Readonly<Record<string, string>>): Record<string, RowUnit> {
  const out: Record<string, RowUnit> = {};
  if (!units || typeof units !== "object" || !texts || typeof texts !== "object") return out;
  for (const [name, slot] of Object.entries(units as Record<string, unknown>)) {
    const text = (texts as Record<string, unknown>)[name];
    if (name in values && validSlot(slot) && typeof text === "string" && text !== "") out[name] = { slot, text };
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
