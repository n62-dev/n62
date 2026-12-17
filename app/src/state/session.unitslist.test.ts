// SPDX-License-Identifier: GPL-3.0-or-later
// R1007: Units' own history list (docs/archive/units-place.md 2.3 A). A unit result (units/row.ts unitRow: `units` set, a
// formula row included; an app's row stays in Home) is filed in `units`, a third list beside `home` and `cas`, stored with
// them; a store or a backup from before, with its unit rows in `home`, reads back with them in `units` (order and uids
// kept), its Clear/Delete copy too; the work report, the sync and the restore read the third list.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { workReport, type ReportLook } from "../clipboard/workReport.ts";
import { dataText } from "../i18n/enData.ts";
import { t } from "../i18n/index.ts";
import { hookRows, type Feed } from "../sync/hook.ts";
import { removedHere, sawRows } from "../sync/backupSync.ts";
import { partSummary } from "../views/restoreSheet.svelte.ts";
import { checkBackup } from "./backup.ts";
import { fakeIndexedDb } from "./fakeIdb.ts";
import { fakeKv, type FakeKv } from "./fakeKv.ts";
import { restoreParts } from "./restore.ts";
import { putRow } from "./resultItem.ts";
import { loadRemoved, Session, type HistoryItem } from "./session.svelte.ts";
import { seedSources } from "./names.ts";
import { DATA_VERSION, idbKv } from "./storage.ts";

type Lists = { home?: HistoryItem[]; cas?: HistoryItem[]; units?: HistoryItem[]; undo?: unknown };

/** A stored numbers row of Home. */
const num = (latex: string, uid: string): HistoryItem =>
  ({ id: 0, uid, view: "home", latex, status: "done", resultLatex: latex, text: latex, approximate: false, startedAt: 0 }) as HistoryItem;
/** A stored unit row as unitRow makes it (filed in Home before R1007). */
const unit = (latex: string, uid: string): HistoryItem => ({
  ...num(latex, uid),
  units: { slots: {}, unit: "m", dim: "L", dimText: "L", latex: "\\mathrm{m}", text: " m", input: `${latex} m` },
});
/** An app's row (R368) with a stray `units`: it stays in Home. */
const appRow = (uid: string): HistoryItem =>
  ({ ...unit("9", uid), app: { kind: "solve", equations: ["V=I\\cdot R"], knowns: [{ name: "I", value: "2", mark: "=" }], answers: [{ name: "V", value: "9", mark: "=", chip: { value: "9", exact: true } }] } }) as unknown as HistoryItem;

async function session(kv: FakeKv = fakeKv([], { cloneReads: true })): Promise<Session> {
  const s = new Session(new FakeCalc(), kv);
  await s.restoreHistory();
  await loadRemoved();
  return s;
}
const latexOf = (xs: readonly HistoryItem[]): string[] => xs.map((i) => i.latex);
const uidsOf = (xs: readonly HistoryItem[]): (string | undefined)[] => xs.map((i) => i.uid);
const stored = (kv: FakeKv): Lists => kv.data.get("history") as Lists;

describe("Units' own list (R1007)", () => {
  it("a unit row put with putRow(…, 'units') lands in Units' list; Home's list is unchanged", async () => {
    const s = await session();
    await s.submit("1+1");
    const before = latexOf(s.home);
    const id = putRow(s, unit("5", "u-new"), undefined, "units");
    expect(latexOf(s.units)).toEqual(["5"]);
    expect(s.units[0]?.id).toBe(id);
    expect(latexOf(s.home)).toEqual(before);
    putRow(s, unit("6", "u-new"), id, "units"); // a later result of the same visit takes its place
    expect(latexOf(s.units)).toEqual(["6"]);
    expect(latexOf(s.home)).toEqual(before);
  });

  it("the three lists are written and read back", async () => {
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    await s.submit("1");
    s.setView("cas");
    await s.submit("x");
    putRow(s, unit("5", "u1"), undefined, "units");
    expect(Object.keys(stored(kv)).sort()).toEqual(["cas", "home", "units"]);
    const b = await session(kv);
    expect([latexOf(b.home), latexOf(b.cas), latexOf(b.units)]).toEqual([["1"], ["x"], ["5"]]);
  });

  it("an old store with unit rows in Home reads back with them in Units: order and uids kept, Home's numbers rows untouched", async () => {
    const home = [num("1", "n1"), unit("2", "u1"), num("3", "n2"), unit("4", "u2"), appRow("a1")];
    const kv = fakeKv([["history", { home, cas: [num("x", "c1")] }]], { cloneReads: true });
    const s = await session(kv);
    expect(latexOf(s.home)).toEqual(["1", "3", "9"]);
    expect(uidsOf(s.home)).toEqual(["n1", "n2", "a1"]); // an app's row stays in Home
    expect(latexOf(s.units)).toEqual(["2", "4"]);
    expect(uidsOf(s.units)).toEqual(["u1", "u2"]);
    expect(s.units.every((i) => i.units !== undefined)).toBe(true);
    expect(latexOf(s.cas)).toEqual(["x"]);
    // written back in the new shape at once
    expect(uidsOf(stored(kv).home ?? [])).toEqual(["n1", "n2", "a1"]);
    expect(uidsOf(stored(kv).units ?? [])).toEqual(["u1", "u2"]);
  });

  it("Home's unit rows join after a stored Units list (rows filed in Home before R1008)", async () => {
    const kv = fakeKv([["history", { home: [num("1", "n1"), unit("3", "u3")], cas: [], units: [unit("2", "u2")] }]], { cloneReads: true });
    const s = await session(kv);
    expect(uidsOf(s.units)).toEqual(["u2", "u3"]);
    expect(uidsOf(s.home)).toEqual(["n1"]);
  });

  it("a stored Clear copy of Home holding unit rows: Undo in Units puts them back in Units, Undo in Home the rest in Home", async () => {
    // Home was [n1, u1, n2, u2, n3]; Clear took u1, n2 and u2 (at 1, 2, 3 among the stored rows)
    const undo = { view: "home", kind: "clear", rows: [{ at: 1, item: unit("2", "u1") }, { at: 2, item: num("3", "n2") }, { at: 3, item: unit("4", "u2") }] };
    const kv = fakeKv([["history", { home: [num("1", "n1"), num("5", "n3")], cas: [], undo }]], { cloneReads: true });
    const s = await session(kv);
    expect(uidsOf(s.home)).toEqual(["n1", "n3"]);
    expect(s.units).toEqual([]);
    expect(s.undoRemoved()).toBe(true); // Home: n2 back in its place
    expect(uidsOf(s.home)).toEqual(["n1", "n2", "n3"]);
    s.setView("units");
    expect(s.undoCopy?.kind).toBe("clear");
    expect(s.undoRemoved()).toBe(true);
    expect(uidsOf(s.units)).toEqual(["u1", "u2"]);
  });

  it("a Delete copy of one unit row, stored before, puts it back after the Units rows that stood before it", async () => {
    // Home was [u1, n1, u2]; Delete took u2 (at 2)
    const undo = [{ view: "home", kind: "delete", rows: [{ at: 2, item: unit("3", "u2") }] }];
    const kv = fakeKv([["history", { home: [unit("1", "u1"), num("2", "n1")], cas: [], undo }]], { cloneReads: true });
    const s = await session(kv);
    expect(s.undoCopy).toBeNull(); // Home's copy held only the unit row
    s.setView("units");
    expect(s.undoRemoved()).toBe(true);
    expect(uidsOf(s.units)).toEqual(["u1", "u2"]);
  });

  it("Ans in Units is Units' last result; Home's is Home's", async () => {
    const s = await session();
    await s.submit("7");
    putRow(s, { ...unit("5", "u1"), value: { re: { neg: false, digits: "5", exp: 1, sticky: false }, im: { neg: false, digits: "", exp: 0, sticky: false } } } as HistoryItem, undefined, "units");
    expect(s.hasResult("units")).toBe(true);
    expect(s.lastChip("units")).toBe(s.chipFor(s.units[0]!));
    expect(s.hasResult("home")).toBe(true);
  });
});

describe("the third list in the backup, the restore, the sync and the work report (R1007)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const file = (history: Lists): Uint8Array =>
    new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, dataVersion: DATA_VERSION, made: "2026-12-12T10:00:00.000Z", parts: { history: { "@n62": DATA_VERSION, value: history } } }));

  it("a backup from before, with unit rows in Home, is never refused; one with Units' list is checked as the others", () => {
    expect(checkBackup(file({ home: [num("1", "n1"), unit("2", "u1")], cas: [] })).ok).toBe(true);
    expect(checkBackup(file({ home: [], cas: [], units: [unit("2", "u1")] })).ok).toBe(true);
    expect(checkBackup(file({ home: [], cas: [], units: [{ ...unit("2", "u1"), status: "pending" }] })).ok).toBe(false);
    expect(checkBackup(file({ home: [], cas: [], units: "x" as unknown as HistoryItem[] })).ok).toBe(false);
  });

  it("an old backup restored and read by the next start has its unit rows in Units, Home's numbers rows in Home", async () => {
    const idb = fakeIndexedDb();
    idb.stores.set("kv", new Map());
    vi.stubGlobal("indexedDB", idb.factory);
    const c = checkBackup(file({ home: [num("1", "n1"), unit("2", "u1"), num("3", "n2")], cas: [] }));
    if (!c.ok) throw new Error(c.message);
    await restoreParts({ history: c.parts["history"] }, 1);
    const s = new Session(new FakeCalc(), idbKv);
    await s.restoreHistory();
    expect([uidsOf(s.home), uidsOf(s.units)]).toEqual([["n1", "n2"], ["u1"]]);
  });

  it("the restore sheet counts Units' rows, an old file's unit rows in Home among them", () => {
    expect(partSummary("history", { home: [num("1", "n1"), unit("2", "u1")], cas: [] })).toBe(dataText("restore.rows", { home: 1, cas: 0, units: 1 }));
    expect(partSummary("history", { home: [], cas: [], units: [unit("2", "u1"), unit("3", "u2")] })).toBe(dataText("restore.rows", { home: 0, cas: 0, units: 2 }));
  });

  it("Restore silently compares Units' rows: an old device's file with them in Home has seen this store's", () => {
    const store = { home: [num("1", "n1")], cas: [], units: [unit("2", "u1")] };
    expect(sawRows(store, { home: [num("1", "n1"), unit("2", "u1")], cas: [] })).toBe(true);
    expect(sawRows(store, { home: [num("1", "n1")], cas: [], units: [] })).toBe(false);
    expect(removedHere({ home: [], cas: [], units: [] }, { home: [unit("2", "u1")], cas: [] }, "2099-01-01T00:00:00.000Z")).toBe(true);
  });

  it("the name registry's seed reads Units' rows", () => {
    const row = { ...unit("2", "u1"), latex: "\\operatorname{mass}" };
    expect(seedSources({ history: { home: [], cas: [], units: [row] } })).toEqual(seedSources({ history: { home: [row], cas: [] } }));
  });

  it("the sync hands a row filed in Units", async () => {
    const s = await session();
    const rows: HistoryItem[] = [];
    const feed: Feed = { add: async (r) => void rows.push(r), flush: async () => {} };
    const flush = hookRows(s, { stamp: () => () => true, writer: async () => true, chosen: async () => true, kept: async () => true, feed: async () => feed });
    putRow(s, unit("5", "u1"), undefined, "units");
    await flush();
    expect(uidsOf(rows)).toEqual([s.units[0]?.uid]);
  });

  it("the work report of Units names the place", () => {
    const look = {
      settings: { digits: 12, angle: "rad", format: "std", decimalMark: "point" },
      decimalComma: false,
      display: (i: HistoryItem) => ({ latex: i.resultLatex, text: i.text }),
      mark: () => null,
      input: (i: HistoryItem) => i.latex,
    } as unknown as ReportLook;
    const text = workReport([num("5", "u1")], look, { version: "0.0.0", now: new Date(2026, 11, 12), view: "units" });
    expect(text).toContain(`: ${t("view.units")}\n`);
  });
});
