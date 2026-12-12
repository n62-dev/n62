// SPDX-License-Identifier: GPL-3.0-or-later
// R128: the backup through the sync folder, the folder port stubbed by a map: the names, the writes on leave, the
// start's offer and the silent restore.
import { describe, expect, it } from "vitest";
import { validName, type FolderFile, type ReadResult, type WriteResult } from "../clipboard/folder.ts";
import { readFileSync } from "node:fs";
import { BACKUP_KEYS, checkBackup, LEFT_OUT, MADE_PARTS, makeBackup, MAX_BACKUP_BYTES, partName, SILENT_PARTS } from "../state/backup.ts";
import { keyboard } from "../keyboard/keyboard.ts";
import { CELL_KEYS } from "../units/userCells.svelte.ts";
import { countsText } from "../state/countsFile.ts";
import { HISTORY_LIMIT } from "../state/results.ts";
import { DATA_VERSION } from "../state/storage.ts";
import type { RawRecord } from "../state/storageRaw.ts";
import type { TapCounts } from "../state/taps.svelte.ts";
import { SyncFolder, type FolderPort, type OtherBackup, type SkippedBackup, type StartUi, type SyncHost } from "./backupSync.ts";
import { deviceSlug, newDeviceName, renameDevice } from "./device.ts";
import { memKv } from "./fakeFolder.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { rowNames } from "../state/fakeRows.ts";
import { NAMES_KEY } from "../state/names.ts";
import type { UserName } from "../engine/defs.ts";
import { leaveNotice } from "./live.ts";
import { readSync, SYNC_KEY } from "./record.ts";
import { partSummary } from "../views/restoreSheet.svelte.ts";

interface Folder extends FolderPort {
  files: Map<string, { text: string; modified: number }>;
  writes: string[];
  reads: string[];
  chosen: boolean;
}
function folder(model = "Pixel 7"): Folder {
  const f: Folder = {
    files: new Map(),
    writes: [],
    reads: [],
    chosen: true,
    name: async () => (f.chosen ? { name: "Sync" } : "unavailable"),
    list: async (): Promise<FolderFile[] | "unavailable"> =>
      f.chosen ? [...f.files].map(([name, v]) => ({ name, size: new TextEncoder().encode(v.text).length, modified: v.modified })) : "unavailable",
    read: async (name): Promise<ReadResult> => {
      f.reads.push(name);
      if (!f.chosen) return "unavailable";
      const v = f.files.get(name);
      return v ? { text: v.text } : "missing";
    },
    write: async (name, text): Promise<WriteResult> => {
      if (!f.chosen) return "unavailable";
      if (!validName(name)) return "failed";
      f.writes.push(name);
      f.files.set(name, { text, modified: Date.now() });
      return "written";
    },
    model: async () => model,
  };
  return f;
}

const rec = (value: unknown): RawRecord => ({ "@n62": DATA_VERSION, value });
const counts = (presses: number): TapCounts => ({ shift: 1, alpha: 0, presses, presets: 0, keys: presses ? { "k:sin": presses } : {}, since: "2026-11-01" });
const LIB = "// n62 library 1\nf(x):=x^2\n";

function host(dir: Folder, store: Map<string, RawRecord> = new Map([["settings", rec({ digits: 12 })]]), more: Partial<SyncHost> = {}): SyncHost & { store: Map<string, RawRecord>; kv: ReturnType<typeof memKv> } {
  let n = 0;
  return {
    folder: dir,
    kv: memKv(),
    store,
    raw: async (k) => store.get(k),
    counts: () => counts(3),
    library: async () => LIB,
    now: () => new Date(Date.UTC(2026, 10, 9, 12, 0, n++)), // this device's leaves: 2026-11-09 12:00, a second apart
    random: () => 0.0425,
    ...more,
  } as SyncHost & { store: Map<string, RawRecord>; kv: ReturnType<typeof memKv> };
}

/** Another device's backup file, made at `made`. */
async function other(made: string, digits = 9): Promise<string> {
  return JSON.stringify(await makeBackup(async (k) => (k === "settings" ? rec({ digits }) : undefined), new Date(made)));
}
const OTHER = "n62-SM-A546B-77aa-backup.json";

function ui(): StartUi & { shown: string[] } {
  const shown: string[] = [];
  return {
    shown,
    offer: (f: OtherBackup) => void shown.push(`offer ${f.device} ${f.made}`),
    apply: async (f: OtherBackup) => void shown.push(`apply ${f.device} ${f.made}`),
    refused: (f: OtherBackup, why: string) => void shown.push(`refused ${f.device}: ${why}`),
    skipped: (f: SkippedBackup, why: string) => void shown.push(`skipped ${f.device}: ${why}`),
    own: (message: string) => void shown.push(`own: ${message}`),
  };
}

describe("the device name (R128)", () => {
  it("is the model and four hex digits, made once, kept per install, and passes validName", async () => {
    const dir = folder("Pixel 7/Pro: \u0007");
    const h = host(dir);
    await new SyncFolder(h).leave();
    const name = (await readSync(h.kv)).device;
    expect(name).toBe("Pixel-7-Pro-0ae1");
    expect(validName(`n62-${name}-backup.json`)).toBe(true);
    await new SyncFolder({ ...h, random: () => 0.9 }).leave(); // a new page: the kept name, not a new one
    expect((await readSync(h.kv)).device).toBe("Pixel-7-Pro-0ae1");
    expect(newDeviceName("é".repeat(80), () => 0.5)).toMatch(/^é+-8000$/);
    expect(new TextEncoder().encode(newDeviceName("é".repeat(80), () => 0.5)).length).toBeLessThanOrEqual(64);
    expect(newDeviceName(undefined, () => 0)).toBe("device-0000");
    expect(deviceSlug("Pixel-7-Pro-0ae1")).toBe("Pixel-7-Pro-0ae1");
  });
  it("is never a name a file in the folder already starts with", async () => {
    const dir = folder("Pixel 7");
    dir.files.set("n62-Pixel-7-0ae1-backup.json", { text: await other("2026-11-01T00:00:00Z"), modified: 1 });
    let r = 0;
    const h = host(dir, undefined, { random: () => [0.0425, 0.5][r++] ?? 0.5 });
    await new SyncFolder(h).onStart(ui());
    expect((await readSync(h.kv)).device).toBe("Pixel-7-8000");
  });
});

describe("a refused rename (R183f1)", () => {
  it("a leave after it leaves the other device's backup text unchanged", async () => {
    const dir = folder("Pixel 7");
    const text = await other("2026-11-01T00:00:00Z");
    dir.files.set("n62-Pixel-7-77aa-backup.json", { text, modified: 1 });
    const h = host(dir);
    await new SyncFolder(h).leave(); // this device takes a free name
    const mine = (await readSync(h.kv)).device;
    expect(mine).not.toBe("Pixel-7-77aa");
    const names = (await dir.list()) as FolderFile[];
    expect(await renameDevice(h.kv, "Pixel-7-77aa", names.map((f) => f.name))).toBe(mine);
    h.store.set("view", rec("cas"));
    await new SyncFolder(h).leave();
    expect(dir.files.get("n62-Pixel-7-77aa-backup.json")?.text).toBe(text);
    expect(dir.writes.every((w) => w.startsWith(`n62-${mine}-`))).toBe(true);
  });
});

describe("writes on leave (R128)", () => {
  it("writes the backup as Save makes it, the library and the counts, each named n62-<device>-", async () => {
    const dir = folder();
    const h = host(dir);
    expect(await new SyncFolder(h).leave()).toEqual({ written: 3 });
    expect(dir.writes.sort()).toEqual(["n62-Pixel-7-0ae1-backup.json", "n62-Pixel-7-0ae1-counts.json", "n62-Pixel-7-0ae1-library.txt"]);
    const b = JSON.parse(dir.files.get("n62-Pixel-7-0ae1-backup.json")?.text ?? "");
    expect(b).toEqual(await makeBackup(h.raw, new Date(b.made)));
    expect(dir.files.get("n62-Pixel-7-0ae1-counts.json")?.text).toBe(countsText(counts(3)));
    expect(dir.files.get("n62-Pixel-7-0ae1-library.txt")?.text).toBe(LIB);
  });
  it("leaves out the library and the counts while there are none", async () => {
    const dir = folder();
    expect(await new SyncFolder(host(dir, undefined, { counts: () => counts(0), library: async () => undefined })).leave()).toEqual({ written: 1 });
    expect(dir.writes).toEqual(["n62-Pixel-7-0ae1-backup.json"]);
  });
  it("writes once per leave, and only what changed since the last write", async () => {
    const dir = folder();
    const h = host(dir);
    const s = new SyncFolder(h);
    const [a, b] = await Promise.all([s.leave(), s.leave()]); // the hide and the pagehide of one leave
    expect(a).toBe(b);
    expect(dir.writes).toHaveLength(3);
    expect(await s.leave()).toBe("unchanged"); // a new `made`, the same data
    expect(dir.writes).toHaveLength(3);
    h.store.set("view", rec("cas"));
    expect(await s.leave()).toEqual({ written: 1 });
    expect(dir.writes.at(-1)).toBe("n62-Pixel-7-0ae1-backup.json");
  });
  it("after a restart, compares with its own file in the folder before it writes", async () => {
    const dir = folder();
    const h = host(dir);
    await new SyncFolder(h).leave();
    dir.writes.length = 0;
    expect(await new SyncFolder(h).leave()).toBe("unchanged");
    expect(dir.writes).toEqual([]);
  });
  it("never changes another device's files or a name it did not write", async () => {
    const dir = folder();
    const theirs: [string, string][] = [
      [OTHER, await other("2026-11-01T00:00:00Z")],
      ["n62-SM-A546B-77aa-library.txt", "// n62 library 1\ng(x):=1\n"],
      ["n62-SM-A546B-77aa-counts.json", countsText(counts(9))],
      ["library.txt", "mine, by hand"],
    ];
    for (const [n, t] of theirs) dir.files.set(n, { text: t, modified: 1 });
    await new SyncFolder(host(dir)).leave();
    for (const [n, t] of theirs) expect(dir.files.get(n)?.text, n).toBe(t);
    expect(dir.writes.every((n) => n.startsWith("n62-Pixel-7-0ae1-"))).toBe(true);
  });
  it("writes nothing, and makes no name, while no folder is chosen", async () => {
    const dir = folder();
    dir.chosen = false;
    const h = host(dir);
    expect(await new SyncFolder(h).leave()).toBe("unavailable");
    expect(dir.writes).toEqual([]);
    expect(h.kv.data.has(SYNC_KEY)).toBe(false);
  });
});

describe("on start (R128)", () => {
  it("offers the newest other backup by its made, once; Not now asks again only for a newer file", async () => {
    const dir = folder();
    dir.files.set(OTHER, { text: await other("2026-11-10T08:00:00Z"), modified: 9 });
    dir.files.set("n62-Tab-1234-backup.json", { text: await other("2026-11-12T08:00:00Z"), modified: 1 }); // newer, older mtime
    const h = host(dir);
    const u = ui();
    expect(await new SyncFolder(h).onStart(u)).toBe("offered");
    expect(u.shown).toEqual(["offer Tab-1234 2026-11-12T08:00:00.000Z"]);
    expect(await new SyncFolder(h).onStart(u)).toBe("none"); // Not now: the same file is not offered again
    dir.files.set(OTHER, { text: await other("2026-11-13T08:00:00Z"), modified: 9 });
    expect(await new SyncFolder(h).onStart(u)).toBe("offered");
    expect(u.shown.at(-1)).toBe("offer SM-A546B-77aa 2026-11-13T08:00:00.000Z");
  });
  it("never offers this device's own backup, and nothing without a folder", async () => {
    const dir = folder();
    const h = host(dir);
    await new SyncFolder(h).leave();
    expect(await new SyncFolder(h).onStart(ui())).toBe("none");
    dir.chosen = false;
    dir.files.set(OTHER, { text: await other("2026-11-13T08:00:00Z"), modified: 9 });
    expect(await new SyncFolder(h).onStart(ui())).toBe("none");
  });
  it("Restore silently: applies the file only while its own backup in the folder holds its state, else offers", async () => {
    const dir = folder();
    const h = host(dir);
    await h.kv.set(SYNC_KEY, { mode: "silent" });
    dir.files.set(OTHER, { text: await other("2026-11-10T08:00:00Z"), modified: 9 });
    const u = ui();
    expect(await new SyncFolder(h).onStart(u)).toBe("offered"); // no own file yet: the state is in no folder
    await new SyncFolder(h).leave();
    h.store.set("view", rec("cas")); // changed since the last leave
    dir.files.set(OTHER, { text: await other("2026-11-11T08:00:00Z"), modified: 9 });
    expect(await new SyncFolder(h).onStart(u)).toBe("offered");
    await new SyncFolder(h).leave(); // the leave wrote it
    dir.files.set(OTHER, { text: await other("2026-11-12T08:00:00Z"), modified: 9 });
    expect(await new SyncFolder(h).onStart(u)).toBe("applied");
    expect(u.shown).toEqual(["offer SM-A546B-77aa 2026-11-10T08:00:00.000Z", "offer SM-A546B-77aa 2026-11-11T08:00:00.000Z", "apply SM-A546B-77aa 2026-11-12T08:00:00.000Z"]);
  });
  it("a file the check refuses is never applied, and says why, once", async () => {
    const dir = folder();
    const h = host(dir);
    await h.kv.set(SYNC_KEY, { mode: "silent" });
    await new SyncFolder(h).leave();
    const bad = JSON.parse(await other("2026-11-12T08:00:00Z"));
    bad.parts.settings.value.digits = 99;
    dir.files.set(OTHER, { text: JSON.stringify(bad), modified: 9 });
    const u = ui();
    expect(await new SyncFolder(h).onStart(u)).toBe("refused");
    expect(u.shown).toHaveLength(1);
    expect(u.shown[0]).toMatch(/^refused SM-A546B-77aa: .*Settings/);
    expect(await new SyncFolder(h).onStart(u)).toBe("none");
  });
});

describe("on start, against this device's own file (R128f1)", () => {
  for (const mode of ["silent", "offer"] as const) {
    it(`${mode}: another device's file made before this device's own leave is marked read, never offered or applied`, async () => {
      const dir = folder();
      const h = host(dir);
      await h.kv.set(SYNC_KEY, { mode });
      dir.files.set(OTHER, { text: await other("2026-11-09T10:00:00Z"), modified: 9 }); // A left at 10:00
      await new SyncFolder(h).leave(); // B leaves at 12:00, then is closed
      const u = ui();
      expect(await new SyncFolder(h).onStart(u)).toBe("none");
      expect(u.shown).toEqual([]);
      expect((await readSync(h.kv)).read).toEqual({ name: OTHER, made: "2026-11-09T10:00:00.000Z" });
      dir.files.set(OTHER, { text: await other("2026-11-09T13:00:00Z"), modified: 9 }); // A's later work: as before
      expect(await new SyncFolder(h).onStart(u)).toBe(mode === "silent" ? "applied" : "offered");
      expect(u.shown).toEqual([`${mode === "silent" ? "apply" : "offer"} SM-A546B-77aa 2026-11-09T13:00:00.000Z`]);
    });
  }
  it("a file that holds this device's own parts is marked read and shows nothing", async () => {
    const dir = folder();
    const h = host(dir);
    await h.kv.set(SYNC_KEY, { mode: "silent" });
    await new SyncFolder(h).leave();
    // A restored B's backup and left: B's parts, a later made
    const mine = JSON.parse(dir.files.get("n62-Pixel-7-0ae1-backup.json")?.text ?? "");
    dir.files.set(OTHER, { text: JSON.stringify({ ...mine, made: "2026-11-10T08:00:00.000Z" }), modified: 9 });
    const u = ui();
    expect(await new SyncFolder(h).onStart(u)).toBe("none");
    expect(u.shown).toEqual([]);
    expect((await readSync(h.kv)).read?.made).toBe("2026-11-10T08:00:00.000Z");
    await h.kv.set(SYNC_KEY, { mode: "offer" });
    dir.files.set(OTHER, { text: JSON.stringify({ ...mine, made: "2026-11-11T08:00:00.000Z" }), modified: 9 });
    expect(await new SyncFolder(h).onStart(u)).toBe("none");
    expect(u.shown).toEqual([]);
  });
});

describe("Restore silently only over rows the file has seen (R363)", () => {
  const T0 = Date.UTC(2026, 10, 1, 8); // A's first row: 2026-11-01 08:00; its rows a minute apart
  const row = (ms: number, id: number) => ({ id, uid: `${ms.toString(36)}-${id}`, view: "home", latex: `${id}+1`, status: "done", text: `${id + 1}`, approximate: false });
  const rows = (n: number, from = T0, id0 = 1) => Array.from({ length: n }, (_, i) => row(from + i * 60_000, id0 + i));
  type Row = ReturnType<typeof row>;
  const store = (home: Row[], digits = 12) => new Map([["settings", rec({ digits })], ["history", rec({ home, cas: [] })]]);
  const homeOf = (s: Map<string, RawRecord>): Row[] => (s.get("history")?.value as { home: Row[] }).home;

  /** A: used, Restore silently, left at 2026-11-09 12:00 (its own file current). */
  async function deviceA(home: Row[], mode: "silent" | "offer" = "silent") {
    const dir = folder();
    const a = host(dir, store(home));
    await a.kv.set(SYNC_KEY, { mode });
    await new SyncFolder(a).leave();
    return { dir, a };
  }
  /** B: another device on the same folder; its leave is made an hour after A's. */
  const deviceB = (dir: Folder, s: Map<string, RawRecord>) => host({ ...dir, model: async () => "Tab S9" }, s, { now: () => new Date("2026-11-09T13:00:00Z") });
  /** The start's outcome as live.ts shows it: an offer (with the sheet's part summary), or the parts written over A's. */
  function shown(a: ReturnType<typeof host>) {
    const said: string[] = [];
    const u: StartUi = {
      offer: (f, checked) => void said.push(`offer ${f.device}: ${partSummary("history", checked.parts["history"])}`),
      apply: async (f, checked) => {
        said.push(`apply ${f.device}`);
        for (const [k, v] of Object.entries(checked.parts)) a.store.set(k, rec(v));
      },
      refused: (f, why) => void said.push(`refused ${f.device}: ${why}`),
      skipped: (f, why) => void said.push(`skipped ${f.device}: ${why}`),
      own: (message) => void said.push(message),
    };
    return { said, u };
  }

  it("(a) a fresh device's first leave is offered, never applied over A's history", async () => {
    const { dir, a } = await deviceA(rows(2));
    await new SyncFolder(deviceB(dir, new Map([["settings", rec({ digits: 12 })], ["history", rec({ home: [], cas: [] })]]))).leave();
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("offered");
    expect(said).toEqual(["offer Tab-S9-0ae1: Home 0 · CAS 0 · Units 0 rows"]);
    expect(homeOf(a.store)).toEqual(rows(2));
  });
  it("(b) a newer file with rows of its own that A never had is offered", async () => {
    const { dir, a } = await deviceA(rows(3));
    await new SyncFolder(deviceB(dir, store(rows(4, Date.UTC(2026, 9, 20), 50), 10))).leave(); // B's own rows, from 2026-10-20
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("offered");
    expect(said).toEqual(["offer Tab-S9-0ae1: Home 4 · CAS 0 · Units 0 rows"]);
    expect(homeOf(a.store)).toEqual(rows(3));
  });
  it("(c) a file that restored A's backup and added a row and a setting is applied silently", async () => {
    const { dir, a } = await deviceA(rows(3));
    const more = [...rows(3), row(Date.UTC(2026, 10, 9, 12, 30), 1)]; // B's own row: its id 1, its own clock
    await new SyncFolder(deviceB(dir, store(more, 10))).leave();
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("applied");
    expect(said).toEqual(["apply Tab-S9-0ae1"]);
    expect(homeOf(a.store)).toEqual(more);
  });
  it("(d) Offer: the fresh device's file is still offered, the sheet saying it holds no rows", async () => {
    const { dir, a } = await deviceA(rows(2), "offer");
    await new SyncFolder(deviceB(dir, new Map([["settings", rec({ digits: 12 })], ["history", rec({ home: [], cas: [] })]]))).leave();
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("offered");
    expect(said).toEqual(["offer Tab-S9-0ae1: Home 0 · CAS 0 · Units 0 rows"]);
  });
  it("(e) at the cap: the file dropped A's oldest row for its own and is applied silently", async () => {
    const full = rows(HISTORY_LIMIT);
    const { dir, a } = await deviceA(full);
    const more = [...full.slice(1), row(Date.UTC(2026, 10, 9, 12, 30), 1)];
    await new SyncFolder(deviceB(dir, store(more, 10))).leave();
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("applied");
    expect(said).toEqual(["apply Tab-S9-0ae1"]);
  });
  it("(f) a device that never restored A, with rows all newer than A's, is offered", async () => {
    const { dir, a } = await deviceA(rows(3));
    const b = deviceB(dir, new Map([["settings", rec({ digits: 12 })]]));
    const nb = shown(b);
    expect(await new SyncFolder(b).onStart(nb.u)).toBe("offered"); // B's start: A's file offered; Not now
    b.store.set("history", rec({ home: rows(5, Date.UTC(2026, 10, 9, 12, 10), 1), cas: [] }));
    await new SyncFolder(b).leave();
    const { said, u } = shown(a);
    expect(await new SyncFolder(a).onStart(u)).toBe("offered");
    expect(said).toEqual(["offer Tab-S9-0ae1: Home 5 · CAS 0 · Units 0 rows"]);
    expect(homeOf(a.store)).toEqual(rows(3));
  });
  it("per view, and a row with no readable time counts as old", async () => {
    // A's CAS rows only; the file holds them and Home rows of its own: seen
    const cas = rows(2).map((r) => ({ ...r, view: "cas" }));
    const { dir, a } = await deviceA([]);
    a.store.set("history", rec({ home: [], cas }));
    await new SyncFolder(a).leave();
    const b = deviceB(dir, new Map([["settings", rec({ digits: 10 })], ["history", rec({ home: rows(1, Date.UTC(2026, 10, 9, 12, 30)), cas })]]));
    await new SyncFolder(b).leave();
    expect(await new SyncFolder(a).onStart(shown(a).u)).toBe("applied");
    // an old row without a time the file lacks: A's newest and every row from the file's oldest are in it
    const { dir: d2, a: a2 } = await deviceA([{ ...row(T0, 9), uid: "old" }, ...rows(2, T0 + 3_600_000)]);
    await new SyncFolder(deviceB(d2, store([...rows(2, T0 + 3_600_000), row(Date.UTC(2026, 10, 9, 12, 30), 1)], 10))).leave();
    expect(await new SyncFolder(a2).onStart(shown(a2).u)).toBe("applied");
  });
});

describe("Restore silently only while the parts the user makes agree (R964)", () => {
  const T0 = Date.UTC(2026, 10, 1, 8);
  const row = (ms: number, id: number) => ({ id, uid: `${ms.toString(36)}-${id}`, view: "home", latex: `${id}+1`, status: "done", text: `${id + 1}`, approximate: false });
  const rows = [row(T0, 1), row(T0 + 60_000, 2)];
  const bRow = row(Date.UTC(2026, 10, 9, 12, 30), 1); // B's own row, after A's leave
  const userKey = keyboard.keys.find((k) => k.user)?.id ?? "";
  const def = (name: string) => ({ name, kind: "var", cmds: [`${name}:=1`] });
  const unit = (name: string) => ({ name, factor: "1.5e-3", of: { tokens: [{ prefix: "k", unit: "m", power: "2" }, { unit: "h" }], per: 1 } });
  /** Per part the user makes: its value on A (after A's edit) and in B's file (A's old one, B restored it). */
  const MADE: readonly [string, unknown, unknown][] = [
    ["app.function", { F1: "x^2+1", F2: "x" }, { F1: "x^2", F2: "x" }],
    ["app.solve", { E1: "x=2" }, { E1: "x=1" }],
    ["units.own", { units: [unit("areaflow")] }, { units: [unit("areaflow"), unit("pipeflow")] }],
    ["unitPadCells", { [CELL_KEYS[0] ?? ""]: { tap: null } }, { [CELL_KEYS[0] ?? ""]: { tap: { unit: "m" } } }],
    ["userKeys", { [userKey]: { primary: null } }, { [userKey]: { primary: { label: "Settings", action: { special: "settings" } } } }],
    ["userKeysAlpha", true, false],
    ["presets", { presets: [{ id: 1, name: "Lab", groups: { angle: {} } }], active: 1, next: 2 }, { presets: [{ id: 1, name: "Lab", groups: { angle: {} } }], active: null, next: 2 }],
    ["defs", [def("a")], [def("a"), def("b")]], // a Memory delete on A
    ["rpn", { levels: [] }, { levels: [{ uid: "u1", shown: "2", chip: {}, inputs: ["2"] }] }],
    ["names", [{ display: "ΔT", engine: "DeltaT" }], [{ display: "ΔT", engine: "DeltaT" }, { display: "ΔP", engine: "DeltaP" }]], // G394: B spelled ΔP
  ];
  /** A's store with every part the user makes at B's value (`at`: A's own where it edited). */
  const base = (home: unknown[], at: Record<string, unknown> = {}) =>
    new Map<string, RawRecord>([
      ["settings", rec({ digits: 12 })],
      ["view", rec("home")],
      ["history", rec({ home, cas: [] })],
      ...MADE.map(([k, , file]): [string, RawRecord] => [k, rec(k in at ? at[k] : file)]),
    ]);
  async function run(aStore: Map<string, RawRecord>, bStore: Map<string, RawRecord>, mode: "silent" | "offer" = "silent") {
    const dir = folder();
    const a = host(dir, aStore);
    await a.kv.set(SYNC_KEY, { mode });
    await new SyncFolder(a).leave(); // A left at 12:00 after its edit
    await new SyncFolder(host({ ...dir, model: async () => "Tab S9" }, bStore, { now: () => new Date("2026-11-09T13:00:00Z") })).leave();
    const said: string[] = [];
    const u: StartUi = {
      offer: (f, _c, differs = []) => void said.push(`offer ${f.device}: ${differs.map(partName).join(", ")}`),
      apply: async (f, checked) => {
        said.push(`apply ${f.device}`);
        for (const [k, v] of Object.entries(checked.parts)) aStore.set(k, rec(v));
      },
      refused: (f, why) => void said.push(`refused ${f.device}: ${why}`),
      skipped: (f, why) => void said.push(`skipped ${f.device}: ${why}`),
      own: (message) => void said.push(message),
    };
    return { result: await new SyncFolder(a).onStart(u), said };
  }

  for (const [key, mine, theirs] of MADE) {
    it(`A's own ${key} after B restored A's backup: offered, the offer naming it; A's value stays`, async () => {
      expect(checkBackup(new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, dataVersion: DATA_VERSION, made: "2026-11-09T12:00:00Z", parts: { [key]: rec(mine) } }))).ok, key).toBe(true);
      const aStore = base(rows, { [key]: mine });
      const { result, said } = await run(aStore, base([...rows, bRow]));
      expect(result).toBe("offered");
      expect(said).toEqual([`offer Tab-S9-0ae1: ${partName(key)}`]);
      expect(aStore.get(key)?.value).toEqual(mine);
      expect(theirs).not.toEqual(mine);
    });
  }
  it("A cleared its history after B restored A's backup: offered, the offer naming History", async () => {
    const aStore = base([]);
    const { result, said } = await run(aStore, base([...rows, bRow]));
    expect(result).toBe("offered");
    expect(said).toEqual([`offer Tab-S9-0ae1: ${partName("history")}`]);
    expect(aStore.get("history")?.value).toEqual({ home: [], cas: [] });
  });
  it("control: only B's new row, every part the user makes the same (key order not counted): applied", async () => {
    const b = base([...rows, bRow]);
    b.set("app.function", rec({ F2: "x", F1: "x^2" })); // the same object, its keys in another order
    const aStore = base(rows);
    expect((await run(aStore, b)).result).toBe("applied");
    expect((aStore.get("history")?.value as { home: unknown[] }).home).toHaveLength(3);
  });
  /** R1001: B's file after B's own row `latex` ran through the registry (state/fakeRows.ts), every other part A's. */
  async function bAfter(latex: string, stores: UserName[] = []): Promise<Map<string, RawRecord>> {
    const file = MADE.find(([k]) => k === NAMES_KEY)?.[2];
    const kv = fakeKv([[NAMES_KEY, file]]);
    await rowNames(kv, [{ latex, view: "home", stores }]);
    const b = base([...rows, { ...bRow, latex }]);
    b.set(NAMES_KEY, rec(kv.data.get(NAMES_KEY)));
    return b;
  }
  it("only B's new row that reads a name and stores nothing (T_1+1, R1001): applied, A's names as they were", async () => {
    const aStore = base(rows);
    expect((await run(aStore, await bAfter("T_{1}+1"))).result).toBe("applied");
    expect(aStore.get(NAMES_KEY)?.value).toEqual(MADE.find(([k]) => k === NAMES_KEY)?.[2]);
  });
  it("control: B's new row stores a name (T_1:=5, R1001): offered, the offer naming Names", async () => {
    const stored: UserName = { name: "T_1", kind: "var", preview: "5", view: "home", time: 1 };
    const { result, said } = await run(base(rows), await bAfter("T_{1}:=5", [stored]));
    expect(result).toBe("offered");
    expect(said).toEqual([`offer Tab-S9-0ae1: ${partName(NAMES_KEY)}`]);
  });
  it("control: a file that differs only in the open view, the open app and the entry line: applied", async () => {
    const b = base([...rows, bRow]);
    b.set("view", rec("cas"));
    b.set("place", rec({ app: "function" }));
    b.set("entry", rec({ view: "cas", latex: "x+1" }));
    expect((await run(base(rows), b)).result).toBe("applied");
  });
  it("control: a settings-only or a counts-only difference: applied", async () => {
    const s = base([...rows, bRow]);
    s.set("settings", rec({ digits: 10 }));
    expect((await run(base(rows), s)).result).toBe("applied");
    const t = base([...rows, bRow]);
    t.set("taps", rec({ shift: 4, alpha: 1, since: "2026-11-01" }));
    expect((await run(base(rows), t)).result).toBe("applied");
  });
  it("control: a part A never made, held in B's file, replaces nothing of A's: applied", async () => {
    const aStore = base(rows);
    aStore.delete("app.solve");
    expect((await run(aStore, base([...rows, bRow]))).result).toBe("applied");
    expect(aStore.get("app.solve")?.value).toEqual({ E1: "x=1" });
  });
  it("control: Offer mode is unchanged, the offer naming the parts that differ", async () => {
    const same = await run(base(rows), base([...rows, bRow]), "offer");
    expect(same).toEqual({ result: "offered", said: ["offer Tab-S9-0ae1: "] });
    const fn = await run(base(rows, { "app.function": { F1: "x^3" } }), base([...rows, bRow]), "offer");
    expect(fn).toEqual({ result: "offered", said: [`offer Tab-S9-0ae1: ${partName("app.function")}`] });
  });
  describe("a row deleted here after B's copy (R994)", () => {
    const three = [...rows, row(T0 + 120_000, 3)];
    const [r1, r2, r3] = three as [unknown, unknown, unknown];
    const offeredHistory = async (aHome: unknown[], aCas: unknown[] = [], fileCas: unknown[] = []) => {
      const aStore = base(aHome);
      aStore.set("history", rec({ home: aHome, cas: aCas }));
      const b = base([...three, bRow]);
      b.set("history", rec({ home: [...three, bRow], cas: fileCas }));
      const out = await run(aStore, b);
      expect(aStore.get("history")?.value).toEqual({ home: aHome, cas: aCas });
      return out;
    };
    it("A deleted its last row r3, B made a row: offered, the offer naming History", async () => {
      expect(await offeredHistory([r1, r2])).toEqual({ result: "offered", said: [`offer Tab-S9-0ae1: ${partName("history")}`] });
    });
    it("A deleted a middle row r2: offered, the offer naming History", async () => {
      expect(await offeredHistory([r1, r3])).toEqual({ result: "offered", said: [`offer Tab-S9-0ae1: ${partName("history")}`] });
    });
    it("per view: A deleted a CAS row, Home as in the file: offered", async () => {
      const cas = [row(T0 + 10_000, 7), row(T0 + 20_000, 8)].map((r) => ({ ...r, view: "cas" }));
      expect((await offeredHistory(three, cas.slice(0, 1), cas)).result).toBe("offered");
    });
    it("control: rows older than A's oldest (A's cap trimmed them, R363), B's new row: applied", async () => {
      const aStore = base([r2, r3]);
      expect((await run(aStore, base([...three, bRow]))).result).toBe("applied");
      expect((aStore.get("history")?.value as { home: unknown[] }).home).toHaveLength(4);
    });
    it("control: only B's new rows, made after A's file: applied", async () => {
      expect((await run(base(three), base([...three, bRow, row(Date.UTC(2026, 10, 9, 12, 40), 2)]))).result).toBe("applied");
    });
  });
  it("every backup key is in MADE_PARTS, in SILENT_PARTS or is the history; the table holds MADE_PARTS", () => {
    for (const k of BACKUP_KEYS) expect([...MADE_PARTS, ...SILENT_PARTS, "history"].filter((x) => x === k), k).toHaveLength(1);
    expect([...MADE_PARTS, ...SILENT_PARTS, "history"].sort()).toEqual([...BACKUP_KEYS].sort());
    expect(MADE.map(([k]) => k).sort()).toEqual([...MADE_PARTS].sort());
  });
});

describe("the folder's own files decide what a leave writes, never the page's map (R364)", () => {
  /** One port over two folders, swapped under the same SyncFolder as Choose folder swaps the plugin's folder. */
  function two(): { port: FolderPort; x: Folder; y: Folder; choose(f: Folder): void } {
    const x = folder();
    const y = folder();
    let at = x;
    const port: FolderPort = { name: () => at.name(), list: () => at.list(), read: (n) => at.read(n), write: (n, t) => at.write(n, t), model: () => at.model() };
    return { port, x, y, choose: (f) => void (at = f) };
  }
  const MINE = ["n62-Pixel-7-0ae1-backup.json", "n62-Pixel-7-0ae1-counts.json", "n62-Pixel-7-0ae1-library.txt"];
  it("folder X, then folder Y in the same page: the leave into Y writes every file there", async () => {
    const d = two();
    const s = new SyncFolder(host(d.x, undefined, { folder: d.port }));
    expect(await s.leave()).toEqual({ written: 3 });
    d.choose(d.y);
    expect(await s.leave()).toEqual({ written: 3 });
    expect([...d.y.files.keys()].sort()).toEqual(MINE);
    expect(await s.leave()).toBe("unchanged"); // then Write now: Y holds them
  });
  it("a file deleted from the folder by hand is written again at the next leave", async () => {
    const dir = folder();
    const s = new SyncFolder(host(dir));
    await s.leave();
    dir.files.delete("n62-Pixel-7-0ae1-library.txt");
    expect(await s.leave()).toEqual({ written: 1 });
    expect([...dir.files.keys()].sort()).toEqual(MINE);
  });
});

describe("a backup too big to read, on start (R364)", () => {
  it("is never read and never silent: the look names it, then goes on with the others", async () => {
    const dir = folder();
    const big = await other("2026-11-14T08:00:00Z");
    dir.files.set("n62-Tab-1234-backup.json", { text: big.replace(/\}$/, `,"pad":"${"x".repeat(MAX_BACKUP_BYTES)}"}`), modified: 9 });
    dir.files.set(OTHER, { text: await other("2026-11-10T08:00:00Z"), modified: 9 });
    const u = ui();
    expect(await new SyncFolder(host(dir)).onStart(u)).toBe("offered");
    expect(u.shown).toEqual([`skipped Tab-1234: too big to read (over ${MAX_BACKUP_BYTES / 2 ** 20} MB)`, "offer SM-A546B-77aa 2026-11-10T08:00:00.000Z"]);
    expect(dir.reads).not.toContain("n62-Tab-1234-backup.json");
  });
  it("a read that fails (the plugin's cap, an I/O fault) is named too, then the others are looked at", async () => {
    const dir = folder();
    dir.files.set("n62-Tab-1234-backup.json", { text: await other("2026-11-14T08:00:00Z"), modified: 9 });
    dir.files.set(OTHER, { text: await other("2026-11-10T08:00:00Z"), modified: 9 });
    const read = dir.read;
    dir.read = async (name) => (name === "n62-Tab-1234-backup.json" ? "failed" : read(name));
    const u = ui();
    expect(await new SyncFolder(host(dir)).onStart(u)).toBe("offered");
    expect(u.shown).toEqual(["skipped Tab-1234: the file could not be read", "offer SM-A546B-77aa 2026-11-10T08:00:00.000Z"]);
  });
  it("the Android plugin reads every file up to the cap: its READ_MAX is MAX_BACKUP_BYTES", () => {
    const java = readFileSync(new URL("../../../android/app/src/main/java/dev/n62/calc/N62FilesPlugin.java", import.meta.url), "utf8");
    const m = /static final int READ_MAX = ([\d *]+);/.exec(java);
    expect(m).not.toBeNull();
    expect((m?.[1] ?? "0").split("*").reduce((p, x) => p * Number(x.trim()), 1)).toBe(MAX_BACKUP_BYTES);
  });
});

describe("Write now's notice (R128f1)", () => {
  it("says one file in the singular, more in the plural", () => {
    expect(leaveNotice({ written: 1 })).toBe("Written to the sync folder: 1 file");
    expect(leaveNotice({ written: 3 })).toBe("Written to the sync folder: 3 files");
    expect(leaveNotice("unchanged")).toBe("Nothing changed since the last write");
  });
});

// R978: the leave writes a backup over the cap all the same, and Write now's notice says so once, size and cap in words.
describe("a backup over the cap, on leave (R978)", () => {
  /** A finished row that reads `n` stored names of 2 kB each (a row may read up to 40). */
  const row = (i: number, n: number) => ({ uid: `${(Date.UTC(2026, 11, 1) + i).toString(36)}-${i}`, status: "done", latex: "M_{0}+M_{1}", reads: Array.from({ length: n }, (_, k) => ({ name: `M${k}`, value: "1".repeat(2000), exact: true })) });
  const many = (): Map<string, RawRecord> => new Map([["settings", rec({ digits: 12 })], ["history", rec({ home: Array.from({ length: 120 }, (_, i) => row(i, 40)), cas: [] })]]);
  const mine = "n62-Pixel-7-0ae1-backup.json";
  const size = (dir: Folder): number => new TextEncoder().encode(dir.files.get(mine)?.text ?? "").length;
  const words = (n: number): string => `, but it is ${(Math.ceil((n / 2 ** 20) * 10) / 10).toFixed(1)} MB, over the ${MAX_BACKUP_BYTES / 2 ** 20} MB a restore reads: it cannot be restored`;

  it("writes it, and the leave's notice gives its size and the cap, once", async () => {
    const dir = folder();
    const r = await new SyncFolder(host(dir, many())).leave();
    expect(dir.writes).toContain(mine);
    expect(size(dir)).toBeGreaterThan(MAX_BACKUP_BYTES);
    expect(r).toEqual({ written: 3, overCap: size(dir) });
    const notice = leaveNotice(r);
    expect(notice).toBe(`Written to the sync folder: 3 files${words(size(dir))}`);
    expect(notice.split("a restore reads").length).toBe(2); // once per leave
    expect(leaveNotice({ written: 1, overCap: size(dir) })).toBe(`Written to the sync folder: 1 file${words(size(dir))}`);
  });
  it("another device's start look still names it too big to read, unread", async () => {
    const dir = folder();
    await new SyncFolder(host(dir, many())).leave();
    const theirs = host(dir, undefined, { random: () => 0.9 });
    const u = ui();
    expect(await new SyncFolder(theirs).onStart(u)).toBe("none");
    expect(u.shown).toEqual([`skipped Pixel-7-0ae1: too big to read (over ${MAX_BACKUP_BYTES / 2 ** 20} MB)`]);
    expect(dir.reads).not.toContain(mine);
  });
  // R978f1: a leave on a hide shows no notice, so this device's own next start looks name the file.
  it("this device's own start look names it too, once a look, unread", async () => {
    const dir = folder();
    const h = host(dir, many());
    await new SyncFolder(h).leave();
    dir.reads.length = 0;
    const own = `own: This device's backup is in the sync folder${words(size(dir))}`;
    const u = ui();
    expect(await new SyncFolder(h).onStart(u)).toBe("none");
    expect(u.shown).toEqual([own]);
    const again = ui();
    await new SyncFolder(h).onStart(again);
    expect(again.shown).toEqual([own]);
    expect(dir.reads).toEqual([]);
  });
  it("this device's own file of exactly the cap, or under it, is not named", async () => {
    for (const bytes of [MAX_BACKUP_BYTES, MAX_BACKUP_BYTES - 1]) {
      const dir = folder();
      dir.files.set(mine, { text: "x".repeat(bytes), modified: 9 });
      const h = host(dir);
      await h.kv.set(SYNC_KEY, { device: "Pixel-7-0ae1" });
      const u = ui();
      expect(await new SyncFolder(h).onStart(u)).toBe("none");
      expect(u.shown).toEqual([]);
    }
  });
  it("a file under the cap, and one of exactly the cap, get no words", async () => {
    const measure = folder();
    const entry = (latex: string): Map<string, RawRecord> => new Map([["settings", rec({ digits: 12 })], ["entry", rec({ view: "home", latex })]]);
    await new SyncFolder(host(measure, entry(""))).leave();
    const dir = folder();
    const r = await new SyncFolder(host(dir, entry("x".repeat(MAX_BACKUP_BYTES - size(measure))))).leave();
    expect(size(dir)).toBe(MAX_BACKUP_BYTES);
    expect(r).toEqual({ written: 3 });
    expect(leaveNotice(r)).toBe("Written to the sync folder: 3 files");
    const over = folder();
    const r2 = await new SyncFolder(host(over, entry("x".repeat(MAX_BACKUP_BYTES - size(measure) + 1)))).leave();
    expect(r2).toEqual({ written: 3, overCap: MAX_BACKUP_BYTES + 1 });
    expect(leaveNotice(r2)).toBe(`Written to the sync folder: 3 files${words(MAX_BACKUP_BYTES + 1)}`);
  });
});

describe("the page's own record (R128)", () => {
  it("is per install: left out of a backup, never in one", async () => {
    expect(LEFT_OUT).toContain(SYNC_KEY);
    expect(BACKUP_KEYS).not.toContain(SYNC_KEY);
    const dir = folder();
    const h = host(dir);
    h.store.set(SYNC_KEY, rec({ mode: "silent", device: "x-0000" }));
    await new SyncFolder(h).leave();
    expect(Object.keys(JSON.parse(dir.files.get("n62-Pixel-7-0ae1-backup.json")?.text ?? "").parts)).not.toContain(SYNC_KEY);
  });
});
