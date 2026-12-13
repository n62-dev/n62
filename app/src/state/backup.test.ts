// SPDX-License-Identifier: GPL-3.0-or-later
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataText } from "../i18n/enData.ts";
import { backupName, BACKUP_KEYS, checkBackup, LEFT_OUT, makeBackup, MAX_BACKUP_BYTES, partName, saveBackup, SETTING_RULES, VALIDATORS } from "./backup.ts";
import { FULL_LIMIT, HISTORY_LIMIT } from "./results.ts";
import { fakeIndexedDb, type FakeIdb } from "./fakeIdb.ts";
import { DATA_VERSION, stamp } from "./storage.ts";
import { kvGetRaw, type RawRecord } from "./storageRaw.ts";

const saveFile = vi.hoisted(() => vi.fn(async () => "saved" as const));
vi.mock("../clipboard/files.ts", () => ({ saveFile }));

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** Every source file of app/src but the tests: path and text. */
function sources(dir = SRC): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.(ts|svelte)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [{ path, text: readFileSync(path, "utf8") }] : [];
  });
}

/**
 * R38af2: the keys the app writes to the store: the first argument of every `kv.set(…)`, `idbKv.set(…)` and `kvSet(…)`
 * in app/src, a string or a named constant (`USER_KEYS`, `TAPS_KEY`, `LINE_KEY`, `UNIT_PAD_CELLS`, …) resolved to its
 * `const NAME = "…"`. storage.ts's own `kvSet(key, …)` (the write-back of a migrated record) is the store, not a key.
 */
function writtenKeys(): { keys: Map<string, string>; unresolved: string[] } {
  const files = sources();
  const consts = new Map<string, Set<string>>();
  for (const f of files)
    for (const m of f.text.matchAll(/\bconst ([A-Z][A-Z0-9_]*)\s*=\s*"([^"]*)"/g)) {
      const name = m[1] as string;
      if (!consts.has(name)) consts.set(name, new Set());
      consts.get(name)?.add(m[2] as string);
    }
  const keys = new Map<string, string>();
  const unresolved: string[] = [];
  for (const f of files) {
    const where = f.path.slice(SRC.length);
    if (where === "bench.ts") continue; // measurement builds only: ?bench=kv (A203) writes its own key, in no user's store
    for (const m of f.text.matchAll(/(?:[kK]v\??\.set|\bkvSet)\(\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))/g)) {
      const literal = m[1] ?? m[2];
      if (literal !== undefined) {
        keys.set(literal, where);
        continue;
      }
      const name = m[3] as string;
      if (where === "state/storage.ts" && name === "key") continue;
      const values = consts.get(name);
      if (values?.size === 1) keys.set([...values][0] as string, `${where} (${name})`);
      else unresolved.push(`${where}: ${name}`);
    }
  }
  return { keys, unresolved };
}

/** The keys in the first column of docs/04 section 6.2's table. */
function documentedKeys(): string[] {
  const doc = readFileSync(new URL("../../../docs/04-architecture.md", import.meta.url), "utf8");
  const sec = doc.split("### 6.2")[1]?.split("\n### ")[0] ?? "";
  const keys: string[] = [];
  for (const line of sec.split("\n")) {
    const cell = /^\|([^|]*)\|/.exec(line)?.[1];
    if (cell) for (const m of cell.matchAll(/`([^`]+)`/g)) keys.push(m[1] as string);
  }
  return keys;
}

describe("the backup's keys (R38a)", () => {
  it("every key of docs/04 6.2 is in BACKUP_KEYS or on the left-out list", () => {
    const keys = documentedKeys();
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const k of keys) expect(BACKUP_KEYS.includes(k) || LEFT_OUT.includes(k), k).toBe(true);
    for (const k of BACKUP_KEYS) expect(LEFT_OUT).not.toContain(k);
  });
  it("makeBackup holds only the keys that are present, with their stamps as stored", async () => {
    const store: Record<string, RawRecord> = {
      settings: { "@n62": DATA_VERSION, value: { digits: 12 } },
      defs: { "@n62": 0, value: [] },
      defsStarts: { "@n62": DATA_VERSION, value: 1 },
      view: { "@n62": DATA_VERSION + 1, value: "cas" },
    };
    const b = await makeBackup(async (k) => store[k], new Date("2026-10-31T12:00:00Z"));
    expect(b["n62-backup"]).toBe(1);
    expect(b.dataVersion).toBe(DATA_VERSION);
    expect(b.made).toBe("2026-10-31T12:00:00.000Z");
    expect(Object.keys(b.parts).sort()).toEqual(["defs", "settings", "view"]);
    expect(b.parts["defs"]?.["@n62"]).toBe(0);
    expect(b.parts["view"]?.["@n62"]).toBe(DATA_VERSION + 1);
  });
  it("every key the app writes is in BACKUP_KEYS or on the left-out list (R38af2)", () => {
    const { keys, unresolved } = writtenKeys();
    expect(unresolved, "a key the scan cannot resolve to a string").toEqual([]);
    // The scan itself still finds the keys behind the named constants and the string keys.
    for (const k of ["userKeys", "taps", "entry", "unitPadCells", "settings", "defs"]) expect(keys.has(k), k).toBe(true);
    for (const [k, where] of keys) expect(BACKUP_KEYS.includes(k) || LEFT_OUT.includes(k), `${k} (${where})`).toBe(true);
  });
  it("every key the app writes, kept or left out, is in docs/04 6.2's table (R122: the guard runs both ways)", () => {
    const documented = documentedKeys();
    for (const [k, where] of writtenKeys().keys) expect(documented, `${k} (${where})`).toContain(k);
    for (const k of [...BACKUP_KEYS, ...LEFT_OUT]) expect(documented, k).toContain(k);
  });
  it("leaves the history's Undo copy of Clear and Delete out, and the check refuses a history that holds one (R98)", async () => {
    const row = { id: 1, view: "home", latex: "1", status: "done", resultLatex: "1", text: "1", approximate: false, startedAt: 0 };
    const undo = { view: "home", kind: "clear", rows: [{ at: 0, item: { ...row, latex: "secret" } }] };
    const store: Record<string, RawRecord> = { history: { "@n62": DATA_VERSION, value: { home: [row], cas: [], undo } } };
    const b = await makeBackup(async (k) => store[k], new Date("2026-10-31T12:00:00Z"));
    expect(b.parts["history"]?.value).toEqual({ home: [row], cas: [] });
    expect(JSON.stringify(b)).not.toContain("secret"); // rows the user removed never leave the device
    expect((store["history"]?.value as Record<string, unknown>)["undo"]).toEqual(undo); // the store itself is untouched
    // the audit's case: a copy readCopy would drop at start (`at` not a number) passed the check before
    const bad = { home: [row], undo: { view: "home", kind: "clear", rows: [{ at: "x", item: 3 }] } };
    expect(VALIDATORS["history"]?.(bad)).toBe(false);
    expect(VALIDATORS["history"]?.({ home: [row], undo })).toBe(false);
    expect(VALIDATORS["history"]?.({ home: [row] })).toBe(true);
    const file = (v: unknown): Uint8Array =>
      new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, parts: { history: { "@n62": DATA_VERSION, value: v } } }));
    expect(checkBackup(file(bad)).ok).toBe(false);
    expect(checkBackup(file(b.parts["history"]?.value)).ok).toBe(true); // what makeBackup writes restores
  });
  it("leaves out both views' Undo copies (R119)", async () => {
    const row = { id: 1, view: "home", latex: "1", status: "done", resultLatex: "1", text: "1", approximate: false, startedAt: 0 };
    const undo = [
      { view: "home", kind: "clear", rows: [{ at: 0, item: { ...row, latex: "secretH" } }] },
      { view: "cas", kind: "delete", rows: [{ at: 0, item: { ...row, view: "cas", latex: "secretC" } }] },
    ];
    const store: Record<string, RawRecord> = { history: { "@n62": DATA_VERSION, value: { home: [row], cas: [], undo } } };
    const b = await makeBackup(async (k) => store[k], new Date("2026-11-03T12:00:00Z"));
    expect(b.parts["history"]?.value).toEqual({ home: [row], cas: [] });
    expect(JSON.stringify(b)).not.toMatch(/secret/);
    expect(VALIDATORS["history"]?.({ home: [row], undo })).toBe(false);
  });
  it("names the file by the date", () => {
    expect(backupName(new Date(2026, 9, 5))).toBe("n62-backup-2026-10-05.json");
  });
});

// R38af2: a failed read is not a missing key, so the backup is not saved without the part.
describe("a failed read fails the backup", () => {
  let idb: FakeIdb;
  beforeEach(() => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
    saveFile.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const seed = (key: string, value: unknown): void => {
    if (!idb.stores.has("kv")) idb.stores.set("kv", new Map());
    idb.stores.get("kv")?.set(key, stamp(value));
  };

  it("reads a stored record and a missing key", async () => {
    seed("view", "cas");
    expect(await kvGetRaw("view")).toEqual({ "@n62": DATA_VERSION, value: "cas" });
    expect(await kvGetRaw("history")).toBeUndefined();
  });
  it("kvGetRaw throws when the get fails", async () => {
    seed("history", { home: [] });
    idb.failGets.add("history");
    await expect(kvGetRaw("history")).rejects.toThrow();
  });
  it("kvGetRaw throws when the open fails", async () => {
    vi.stubGlobal("indexedDB", {
      open() {
        const r = { error: new Error("blocked"), onerror: null as (() => void) | null, onsuccess: null, onupgradeneeded: null };
        setTimeout(() => r.onerror?.(), 0);
        return r;
      },
    });
    await expect(kvGetRaw("view")).rejects.toThrow();
  });
  it("saveBackup saves no file and says it could not when a get fails", async () => {
    seed("settings", { digits: 12 });
    seed("history", { home: [] });
    idb.failGets.add("history");
    expect(await saveBackup(new Date(2026, 9, 31))).toBe(dataText("backup.failed"));
    expect(saveFile).not.toHaveBeenCalled();
  });
  it("saveBackup saves the file when every read succeeds", async () => {
    seed("settings", { digits: 12 });
    expect(await saveBackup(new Date(2026, 9, 31))).toBe(dataText("backup.saved"));
    expect(saveFile).toHaveBeenCalledTimes(1);
  });
  it("a saved backup notes its time for Settings › Data (R96); a cancelled or failed one does not", async () => {
    seed("settings", { digits: 12 });
    const at = new Date(2026, 10, 2, 9, 30);
    saveFile.mockResolvedValueOnce("cancelled" as "saved");
    await saveBackup(at);
    expect(idb.stores.get("kv")?.has("backup.last")).toBe(false);
    await saveBackup(at);
    expect(idb.stores.get("kv")?.get("backup.last")).toEqual(stamp(at.toISOString()));
  });
  it("a download the browser only offered (no save picker) is not a saved backup (R122): its time is kept apart", async () => {
    seed("settings", { digits: 12 });
    const at = new Date(2026, 10, 3, 9, 30);
    saveFile.mockResolvedValueOnce("offered" as "saved");
    expect(await saveBackup(at)).toBe(dataText("backup.offered"));
    expect(idb.stores.get("kv")?.has("backup.last")).toBe(false);
    expect(idb.stores.get("kv")?.get("backup.offered")).toEqual(stamp(at.toISOString()));
  });
});

// R978: Save a backup writes a file over the cap all the same and its notice says so, the size and the cap in words.
describe("Save a backup over the cap (R978)", () => {
  let idb: FakeIdb;
  beforeEach(() => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
    saveFile.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const seed = (key: string, value: unknown): void => {
    if (!idb.stores.has("kv")) idb.stores.set("kv", new Map());
    idb.stores.get("kv")?.set(key, stamp(value));
  };
  const at = new Date(2026, 11, 7, 9, 30);
  const written = (): string => (saveFile.mock.calls.at(-1) as unknown as [string, string, string])[2];
  const bytes = (t: string): number => new TextEncoder().encode(t).length;
  const said = (notice: string, size: string): string => `${dataText(notice as "backup.saved")}, but it is ${size} MB, over the ${MAX_BACKUP_BYTES / 2 ** 20} MB a restore reads: it cannot be restored`;

  it("a history whose rows read many stored names: the file is written, and the notice gives its size and the cap", async () => {
    // 200 + 200 rows at their caps, each reading 8 stored names of 2 kB (a row may read up to 40)
    seed("history", { home: Array.from({ length: HISTORY_LIMIT }, (_, i) => capRow(i, "home", 8)), cas: Array.from({ length: HISTORY_LIMIT }, (_, i) => capRow(i, "cas", 8)) });
    const notice = await saveBackup(at);
    expect(saveFile).toHaveBeenCalledTimes(1);
    const size = bytes(written());
    expect(size).toBeGreaterThan(MAX_BACKUP_BYTES);
    expect(checkBackup(new TextEncoder().encode(written())).ok).toBe(false); // what the words warn of
    expect(notice).toBe(said("backup.saved", (Math.ceil((size / 2 ** 20) * 10) / 10).toFixed(1)));
    expect(idb.stores.get("kv")?.get("backup.last")).toEqual(stamp(at.toISOString())); // saved, so noted as saved
  });
  it("a web download only offered says it too; a cancelled one says only that it was cancelled", async () => {
    seed("entry", { view: "home", latex: "x".repeat(MAX_BACKUP_BYTES) });
    saveFile.mockResolvedValueOnce("offered" as "saved");
    expect(await saveBackup(at)).toMatch(new RegExp(`^${dataText("backup.offered")}, but it is 9\\.1 MB, over the 9 MB a restore reads`));
    saveFile.mockResolvedValueOnce("cancelled" as "saved");
    expect(await saveBackup(at)).toBe(dataText("backup.cancelled"));
  });
  it("a file under the cap, and one of exactly the cap, get no words", async () => {
    seed("settings", { digits: 12 });
    expect(await saveBackup(at)).toBe(dataText("backup.saved"));
    seed("entry", { view: "home", latex: "" });
    await saveBackup(at);
    const base = bytes(written());
    seed("entry", { view: "home", latex: "x".repeat(MAX_BACKUP_BYTES - base) });
    const notice = await saveBackup(at);
    expect(bytes(written())).toBe(MAX_BACKUP_BYTES);
    expect(checkBackup(new TextEncoder().encode(written())).ok).toBe(true); // the cap is read back
    expect(notice).toBe(dataText("backup.saved"));
    seed("entry", { view: "home", latex: "x".repeat(MAX_BACKUP_BYTES - base + 1) });
    expect(await saveBackup(at)).toBe(said("backup.saved", "9.1"));
    expect(bytes(written())).toBe(MAX_BACKUP_BYTES + 1);
  });
});

// R38af2: storageRaw.ts repeats storage.ts's database, version, store and stamp field (an export would cost the start
// chunk bytes); the two must agree.
describe("storageRaw.ts opens the same store as storage.ts", () => {
  const facts = (file: string): { db: string; version: string; store: string; stamp: string } => {
    const text = readFileSync(join(SRC, "state", file), "utf8");
    const str = (name: string): string | undefined => new RegExp(`\\bconst ${name}\\s*=\\s*"([^"]*)"`).exec(text)?.[1];
    const value = (arg: string): string => (/^"/.test(arg) ? arg.slice(1, -1) : (str(arg) ?? `unresolved ${arg}`));
    const open = /indexedDB\.open\(\s*([^,\s]+)\s*,\s*(\d+)\s*\)/.exec(text);
    const store = /createObjectStore\(\s*([^)\s]+)\s*\)/.exec(text);
    return {
      db: value(open?.[1] ?? "missing"),
      version: open?.[2] ?? "missing",
      store: value(store?.[1] ?? "missing"),
      stamp: str("STAMP") ?? "missing",
    };
  };
  it("the database name, its version, the store and the stamp field are equal", () => {
    const main = facts("storage.ts");
    expect(main).toEqual({ db: "n62", version: "1", store: "kv", stamp: "@n62" });
    expect(facts("storageRaw.ts")).toEqual(main);
  });
});

describe("the taps part with the per-key counts (R127)", () => {
  const base = { shift: 1, alpha: 2, presses: 3, presets: 0, since: "2026-11-05" };
  it("is accepted with or without keys", () => {
    expect(VALIDATORS["taps"]?.(base)).toBe(true);
    expect(VALIDATORS["taps"]?.({ ...base, keys: {} })).toBe(true);
    expect(VALIDATORS["taps"]?.({ ...base, keys: { "d7:primary": 2, "screen:row": 1 } })).toBe(true);
  });
  it("refuses a keys field that is not a map of counts", () => {
    for (const keys of [[], "x", 3, null, { a: -1 }, { a: 1.5 }, { a: "2" }]) expect(VALIDATORS["taps"]?.({ ...base, keys }), JSON.stringify(keys)).toBe(false);
  });
});

describe("the rpn part (R252)", () => {
  const level = { uid: "u1", chip: { value: "2", exact: true }, shown: "2", inputs: [] };
  const file = (v: unknown): Uint8Array =>
    new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, parts: { rpn: { "@n62": DATA_VERSION, value: v } } }));
  it("is a backup key, left out of nothing", () => {
    expect(BACKUP_KEYS).toContain("rpn");
    expect(LEFT_OUT).not.toContain("rpn");
  });
  it("a good part passes the check, and so does an empty stack", () => {
    expect(checkBackup(file({ levels: [level, { ...level, uid: "u2", inputs: ["row:u2"] }] })).ok).toBe(true);
    expect(checkBackup(file({ levels: [] })).ok).toBe(true);
  });
  it("a part whose levels is not an array is refused, naming the part", () => {
    const r = checkBackup(file({ levels: 3 }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.part).toBe("rpn");
      expect(r.message).toContain(partName("rpn"));
    }
  });
  it("a level that is not an object, or lacks a string uid or shown, a chip object or an inputs array of strings, is refused", () => {
    for (const bad of [3, { ...level, uid: 4 }, { ...level, shown: 1 }, { ...level, chip: 5 }, { ...level, chip: null }, { ...level, inputs: "row:u1" }, { ...level, inputs: [1] }, { uid: "u" }])
      expect(VALIDATORS["rpn"]?.({ levels: [bad] }), JSON.stringify(bad)).toBe(false);
    expect(VALIDATORS["rpn"]?.([])).toBe(false);
  });
});

describe("the Entry setting's third value (R253)", () => {
  it("SETTING_RULES.entry keeps textbook, line and rpn, and nothing else", () => {
    for (const v of ["textbook", "line", "rpn"]) expect(SETTING_RULES["entry"]?.(v), v).toBe(true);
    expect(SETTING_RULES["entry"]?.("nope")).toBe(false);
  });
  it("a backup whose settings hold entry rpn passes the check", () => {
    const file = (entry: string): Uint8Array =>
      new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, parts: { settings: { "@n62": DATA_VERSION, value: { entry } } } }));
    expect(checkBackup(file("rpn")).ok).toBe(true);
    expect(checkBackup(file("nope")).ok).toBe(false);
  });
});

describe("the view part (R1008)", () => {
  const file = (v: unknown): Uint8Array =>
    new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, parts: { view: { "@n62": DATA_VERSION, value: v } } }));
  it("a backup made while in Units (view \"units\") passes checkBackup; an unknown view is refused, naming the part", () => {
    for (const v of ["home", "cas", "units"]) expect(checkBackup(file(v)).ok, v).toBe(true);
    const r = checkBackup(file("function"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.part).toBe("view");
  });
});

describe("the userKeysAlpha part (R821)", () => {
  it("every backup part has a name of its own, never the raw key (R821 fix)", () => {
    for (const k of BACKUP_KEYS) expect(partName(k), k).not.toBe(k);
    expect(partName("userKeysAlpha")).toBe("Your keys' third layer (Alpha)");
  });
  const file = (v: unknown): Uint8Array =>
    new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, parts: { userKeysAlpha: { "@n62": DATA_VERSION, value: v } } }));
  it("is a backup key, left out of nothing", () => {
    expect(BACKUP_KEYS).toContain("userKeysAlpha");
    expect(LEFT_OUT).not.toContain("userKeysAlpha");
  });
  it("a boolean passes the check; anything else is refused, naming the part", () => {
    expect(checkBackup(file(true)).ok).toBe(true);
    expect(checkBackup(file(false)).ok).toBe(true);
    for (const v of ["true", 1, 0, null, {}, []]) {
      const r = checkBackup(file(v));
      expect(r.ok, JSON.stringify(v)).toBe(false);
      if (!r.ok) expect(r.part).toBe("userKeysAlpha");
    }
  });
});

/** tools/probes/backup-file.mjs's worst row: every text at its cap, with `giac`, `ans` and `reads` entries (one by
 *  default; R978: up to 40) at FULL_LIMIT. */
const pad = (s: string, n: number): string => (s.length >= n ? s.slice(0, n) : s + "x".repeat(n - s.length));
const capRow = (i: number, view: "home" | "cas", reads = 1) => ({
  id: i, uid: `r${i}`, view, latex: pad("\\frac{\\sin\\left(x\\right)}{x}+", 400), status: "done",
  resultLatex: pad("1.41421356237", 600), text: pad("1.41421356237", 600), approximate: true,
  facts: { exact: false, reliableDigits: 12 }, full: pad("5.0926390649634", FULL_LIMIT), fullExact: false,
  chips: { a: { value: pad("3", 200), exact: true } }, uses: [{ name: "a", preview: pad("3", 200), view }],
  giac: pad("evalf(", FULL_LIMIT), ans: { value: pad("7", FULL_LIMIT), exact: false },
  reads: Array.from({ length: reads }, (_, k) => ({ name: `M${k}`, value: pad("[[1,2]", FULL_LIMIT), exact: true })),
});

describe("the size cap against today's rows (R364)", () => {
  const row = (i: number, view: "home" | "cas") => capRow(i, view);
  it("a backup of 200 + 200 such rows, over 4 MiB, passes checkBackup", async () => {
    const history = { home: Array.from({ length: HISTORY_LIMIT }, (_, i) => row(i, "home")), cas: Array.from({ length: HISTORY_LIMIT }, (_, i) => row(i, "cas")) };
    const b = await makeBackup(async (k) => (k === "history" ? { "@n62": DATA_VERSION, value: history } : undefined), new Date("2026-11-16T09:00:00Z"));
    const bytes = new TextEncoder().encode(JSON.stringify(b));
    expect(bytes.length).toBeGreaterThan(4 * 2 ** 20); // the cap before R364
    expect(checkBackup(bytes).ok).toBe(true);
  });
  it("the refusal names the cap in MB", () => {
    const r = checkBackup(new Uint8Array(MAX_BACKUP_BYTES + 1));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toBe(`Not a backup: the file is over ${MAX_BACKUP_BYTES / 2 ** 20} MB`);
  });
});
