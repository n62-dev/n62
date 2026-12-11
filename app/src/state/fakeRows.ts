// SPDX-License-Identifier: GPL-3.0-or-later
// R1001: rows run the session's way for the Vitest files (state/storePairs.test.ts, sync/backupSync.test.ts): each line is
// parsed through the registry (input/entry.ts namedEntry, the allocation) and run by state/jobRun.ts on the fake engine,
// whose stored names after the row are `stores`; then the registry's writes are waited for. A test helper only.
import { FakeCalc } from "../calc/fake.ts";
import type { UserName } from "../engine/defs.ts";
import { namedEntry, type EntryView } from "../input/entry.ts";
import { runJob } from "./jobRun.ts";
import { names } from "./nameStore.ts";
import { startNames } from "./namesStart.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";
import type { Kv } from "./storage.ts";

export interface FakeRow {
  latex: string;
  view: EntryView;
  /** The names the engine holds after the row (a store or a definition adds its own). */
  stores?: UserName[];
}

/** A fake engine whose stored names a test sets. */
class StoringCalc extends FakeCalc {
  held: UserName[] = [];
  override names(): Promise<UserName[]> {
    return Promise.resolve([...this.held]);
  }
}

/** Run `rows` in order on the registry stored in `kv` (`start`: the page's start first, every name free). */
export async function rowNames(kv: Kv, rows: readonly FakeRow[], start = true): Promise<HistoryItem[]> {
  const calc = new StoringCalc();
  const session = { kv, settings: { digits: 12, angle: "rad", format: "std" }, calc, userNames: [] } as unknown as Session;
  await startNames(session); // (once per module: it hands the read refusal over; the registry starts on `kv` below)
  if (start) await names.start(kv, async (ns) => ns.map(() => true));
  const out: HistoryItem[] = [];
  for (const [id, row] of rows.entries()) {
    const p = await namedEntry(row.latex, row.view, {}, calc);
    const live = { id, view: row.view, latex: row.latex, status: "pending", resultLatex: "", text: "", approximate: false, startedAt: 0 } as HistoryItem;
    calc.held = [...calc.held, ...(row.stores ?? [])];
    await runJob(session, live, row.view, p.giac, p.defines, undefined, undefined, p.pairs);
    for (let k = 0; k < 20; k++) await new Promise((r) => setTimeout(r, 0)); // the row's note of its names, off the row's own time
    await names.commit([]); // (after every commit queued before it)
    out.push(live);
  }
  return out;
}
