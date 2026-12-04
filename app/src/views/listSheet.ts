// SPDX-License-Identifier: GPL-3.0-or-later
// R330 (docs/04 5.1, docs/06 3b): Shift + 7, the list sheet, as Shift + 4's matrix sheet is built (matrixSheet.ts). Its rows
// 1 to 7 are the list functions of Find (find/functions.yaml), in this order and with a fixed digit each (docs/05 3.1;
// docs/06 3b: a fixed row keeps its digit); the rows are Find's items, titled by the sheet, and a pick goes in by Find's
// route (finder.ts putOnLine). The user's stored lists follow (G109: a name whose value is a Giac list[]): their list
// changes, so they come last (docs/06 3b growth rule 2), the one stored last first; a pick inserts the name. A list's sum
// and sort have no curated Find item yet (only Giac's own `sum` and `sort`, tier 1): when they get one, they join after
// row 7, never in a gap. A chunk of its own, loaded by finder.ts showLists on the first Shift + 7.
import type { MenuItem } from "../apps/types.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { UserName } from "../engine/defs.ts";
import type { EntryController } from "../entry/controller.ts";
import { itemRow, putOnLine, type FindIndex } from "../find/finder.ts";
import { nameLatex } from "../find/names.svelte.ts";
import { findText as t, type FindMessageKey } from "../i18n/enFind.ts";
import type { FindItem } from "../find/types.ts";

/** The fixed rows: the Find item ids and the sheet's title of each (i18n/enFind.ts `list.<name>`). */
export const LIST_ROWS: readonly { readonly id: string; readonly title: FindMessageKey }[] = [
  { id: "fn:stats1", title: "list.stats1" },
  { id: "fn:linreg", title: "list.linreg" },
  { id: "fn:mean", title: "list.mean" },
  { id: "fn:median", title: "list.median" },
  { id: "fn:stddevp", title: "list.stddevp" },
  { id: "fn:stddev", title: "list.stddev" },
  { id: "fn:sem", title: "list.sem" },
];

/** A stored list's row id: `list:<name>`. */
export const LIST_PREFIX = "list:";

/** The sheet's function rows. `row` makes the sheet row of a Find item (finder.ts itemRow with the pick). An id missing
 *  from the index leaves its row out (a functions-only or old index never loses the others). */
export function listItems(byId: ReadonlyMap<string, FindItem>, row: (it: FindItem) => MenuItem): MenuItem[] {
  return LIST_ROWS.flatMap(({ id, title }) => {
    const it = byId.get(id);
    return it === undefined ? [] : [{ ...row(it), label: t(title) }];
  });
}

/** The user's variables that hold a list (UserName.shape, R818), the one stored last first. */
export function storedLists(names: readonly UserName[]): UserName[] {
  return names.filter((n) => n.kind === "var" && n.shape === "list").sort((a, b) => b.time - a.time);
}

/** The whole sheet: the function rows (1 to 7), then the stored lists in the order given; `pick` puts a list's name on the line. */
export function listRows(byId: ReadonlyMap<string, FindItem>, row: (it: FindItem) => MenuItem, stored: readonly UserName[], pick: (n: UserName) => void): MenuItem[] {
  return [...listItems(byId, row), ...stored.map((n): MenuItem => ({ id: `${LIST_PREFIX}${n.name}`, label: n.name, value: n.preview, run: () => pick(n) }))];
}

/** What the sheet needs of the route's context: the shell (its names) and the entry line (a pick goes on it). */
export interface ListCtx {
  readonly shell: AppShell;
  readonly entry: EntryController;
}

/** Shift + 7 (finder.ts showLists): the sheet, whole at once (the stored lists come from the definitions log, no engine call). */
export function showLists(c: ListCtx, index: FindIndex): void {
  const { shell, entry } = c;
  const row = (it: FindItem): MenuItem => itemRow(it, (p) => putOnLine(entry, p));
  const pick = (n: UserName): void => entry.run({ kind: "insert", latex: nameLatex(n.name) });
  shell.showMenu(t("list.title"), listRows(index.byId, row, storedLists(shell.userNames()), pick), { remember: false });
}
