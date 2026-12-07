// SPDX-License-Identifier: GPL-3.0-or-later
// R63, R368: the put path of a row another view writes into Home's history, one per visit: the unit view's (units/row.ts)
// and an app's (apps/appRow.ts, through the shell's host, apps/shellOpen.ts). Split out of units/row.ts by R368 so the apps
// do not load the unit view's code; loaded with them (never in the start chunk).
import { HISTORY_LIMIT } from "./results.ts";
import { placed } from "./resultItem.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";

/** Put `row` in Home's history: in place of the row `id` while that is still there, else as a new last row. Saved
 *  with the history. Returns the row's id. G211: the row it replaces gives its uid (one per visit; resultItem.ts placed). */
export function putRow(s: Session, row: Omit<HistoryItem, "id">, id?: number): number {
  const list = s.home;
  const k = id === undefined ? -1 : list.findIndex((i) => i.id === id);
  const item = placed(s, row, list[k]);
  if (k < 0) list.push(item);
  else list[k] = item;
  if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
  s.saveHistory();
  return item.id;
}
