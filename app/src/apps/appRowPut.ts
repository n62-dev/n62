// SPDX-License-Identifier: GPL-3.0-or-later
// R368: an app's row put in Home's history (apps/appRow.ts) through the unit view's put path (state/resultItem.ts putRow). Its own
// chunk, loaded by the first row an app writes (apps/shellOpen.ts host), so the app-opening part stays as it was.
import { putRow } from "../state/resultItem.ts";
import type { Session } from "../state/session.svelte.ts";
import { appRowItem, rowCount, type AppRow } from "./appRow.ts";
import { validAppRow } from "../state/storedItem.ts";

/** Put `row` in Home's history in place of the row `id` while that is there (one per visit), else as a new row with the id
 *  `fresh`, above the rows entered since that was taken (R521f1: the answer came before them); the
 *  row's id and its count name (`solve-row`). R369f1: a readout row (a Plot visit goes on across Home) is replaced only while it
 *  is still Home's last row, so nothing was entered at Home since; else a new row, and the row an answer was computed with stays.
 *  A row the start's check would drop is never written: no id, and its count name says so (`solve-row-refused`, R368f1: never
 *  a silent refusal), with a console warning. */
export function putAppRow(s: Session, row: AppRow, id?: number, fresh?: number): { id?: number; count: string } {
  if (!validAppRow(row)) {
    console.warn("app row refused by its check:", row);
    return { count: `${rowCount(row)}-refused` };
  }
  const last = s.home.at(-1)?.id;
  return { id: putRow(s, appRowItem(row), row.kind === "readout" && id !== last ? undefined : id, "home", fresh), count: rowCount(row) };
}
