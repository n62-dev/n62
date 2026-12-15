// SPDX-License-Identifier: GPL-3.0-or-later
// R1007: Units' own history list (docs/archive/units-place.md 2.3 A). A unit row is one units/row.ts unitRow (or formulaRow,
// R347) made: `units` set; a row with `app` (R368) is an app's and stays in Home. Before R1007 every unit row was a Home
// row: a history record read back (the store's at the start, a backup's in the restore's check, the sync's compare) has
// Home's unit rows moved to the end of `units`, order and rows kept, and a Clear/Delete copy of Home's split so each row's
// Undo puts it back in its own list at its place. A record with no unit row in `home` is returned as it is, so the move
// runs on every read and changes nothing the second time. No imports: the stored reader's chunk, the backup's check, the
// restore sheet and the sync share it.

/** The places a history record holds rows for (state/session.svelte.ts View). */
export const PLACES = ["home", "cas", "units"] as const;

/** The mark unitRow puts on its row: `units` set, and no app's row. */
export function isUnitRow(row: unknown): boolean {
  if (typeof row !== "object" || row === null) return false;
  const r = row as { units?: unknown; app?: unknown };
  return typeof r.units === "object" && r.units !== null && r.app === undefined;
}

type Copy = { view?: unknown; kind?: unknown; rows?: unknown };
type Taken = { at: number; item: unknown };

/** Whether a Home copy among the Undo copies (one, or a list: R119) holds a unit row. */
const copyHolds = (undo: unknown): boolean =>
  (Array.isArray(undo) ? undo : [undo]).some((c: Copy | null) => c?.view === "home" && Array.isArray(c.rows) && c.rows.some((r: { item?: unknown } | null) => isUnitRow(r?.item)));

/** `hist` with Home's unit rows moved to the end of `units` (and its Undo copies with them); `hist` itself when neither
 *  Home nor its copy holds one. */
export function movedUnits<T>(hist: T): T {
  const h = hist as { home?: unknown; units?: unknown; undo?: unknown } | null;
  if (typeof h !== "object" || h === null || !Array.isArray(h.home) || !(h.home.some(isUnitRow) || copyHolds(h.undo))) return hist;
  const had: unknown[] = Array.isArray(h.units) ? h.units : [];
  const out: Record<string, unknown> = { ...h, home: h.home.filter((r) => !isUnitRow(r)), units: [...had, ...h.home.filter(isUnitRow)] };
  if (h.undo !== undefined) out["undo"] = movedCopies(h.home, had.length, h.undo);
  return out as T;
}

/** The Undo copies (one, or a list: R119) with Home's split in two: its numbers rows stay Home's, its unit rows are Units',
 *  each at its place among the rows of its own list (Units' after the `before` rows it held already). A copy of another
 *  place, or one whose places are not whole numbers (the reader drops it), is kept as it is; Units' own copy comes first. */
function movedCopies(home: readonly unknown[], before: number, undo: unknown): unknown[] {
  const kept: unknown[] = [];
  const split: unknown[] = [];
  for (const one of Array.isArray(undo) ? undo : [undo]) {
    const c = (typeof one === "object" && one !== null ? one : {}) as Copy;
    const rows = c.rows as { at?: unknown; item?: unknown }[] | undefined;
    if (c.view !== "home" || !Array.isArray(rows) || !rows.every((r) => Number.isInteger(r?.at) && (r.at as number) >= 0)) {
      kept.push(one);
      continue;
    }
    // Home as it stood before the act: the stored rows with the copy's put back at their places (removedRows.ts putBack)
    const was: { item: unknown; taken: boolean }[] = home.map((item) => ({ item, taken: false }));
    for (const r of rows) was.splice(Math.min(r.at as number, was.length), 0, { item: r.item, taken: true });
    const at = { home: 0, units: before };
    const by: { home: Taken[]; units: Taken[] } = { home: [], units: [] };
    for (const w of was) {
      const place = isUnitRow(w.item) ? "units" : "home";
      if (w.taken) by[place].push({ at: at[place], item: w.item });
      at[place]++;
    }
    for (const place of ["home", "units"] as const) if (by[place].length) split.push({ ...c, view: place, rows: by[place] });
  }
  return [...kept, ...split];
}
