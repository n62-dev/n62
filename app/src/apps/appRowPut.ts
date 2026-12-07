// SPDX-License-Identifier: GPL-3.0-or-later
// R368: an app's row put in Home's history (apps/appRow.ts) through the unit view's put path (state/resultItem.ts putRow). Its own
// chunk, loaded by the first row an app writes (apps/shellOpen.ts host), so the app-opening part stays as it was.
import { putRow } from "../state/resultItem.ts";
import type { Session } from "../state/session.svelte.ts";
import { appRowItem, rowCount, type AppRow } from "./appRow.ts";
import { validAppRow } from "../state/storedItem.ts";

/** Put `row` in Home's history in place of the row `id` while that is there (one per visit), else as a new last row; the
 *  row's id and its count name (`solve-row`). A row the start's check would drop is never written (undefined). */
export function putAppRow(s: Session, row: AppRow, id?: number): { id: number; count: string } | undefined {
  if (!validAppRow(row)) return undefined;
  return { id: putRow(s, appRowItem(row), id), count: rowCount(row) };
}
