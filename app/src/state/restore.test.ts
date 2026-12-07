// SPDX-License-Identifier: GPL-3.0-or-later
// R38b (archive/r11-files.md section 3.4, 3.5): the restore's check refuses a file on its first fault, one test per
// refusal (the probe's bad files, tools/probes/backup-file.mjs, plus a validator fault per key), and the restore and its
// Undo write in one transaction.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataText } from "../i18n/enData.ts";
import { BACKUP_KEYS, checkBackup, MAX_BACKUP_BYTES, VALIDATORS, type CheckedBackup, type RefusedBackup } from "./backup.ts";
import { fakeIndexedDb, type FakeIdb } from "./fakeIdb.ts";
import { holdWrites, readUndo, restoreParts, UNDO_KEY, undoRestore } from "./restore.ts";
import { FakeCalc } from "../calc/fake.ts";
import { USER_KEY_IDS, UserKeys } from "../keyboard/userKeys.svelte.ts";
import { HISTORY_LIMIT } from "./results.ts";
import { defaultLook } from "../theme/look.ts";
import { migrateSettings, Session, SETTINGS_SCHEMA } from "./session.svelte.ts";
import { DATA_VERSION, idbKv } from "./storage.ts";

const at = (value: unknown, v = DATA_VERSION): { "@n62": unknown; value: unknown } => ({ "@n62": v, value });
const row = (latex: string, status = "done"): Record<string, unknown> => ({ id: 1, latex, status, resultLatex: "x" });
const parts = (): Record<string, unknown> => ({
  settings: at({ schema: SETTINGS_SCHEMA, ...migrateSettings({ digits: 9, angle: "rad" }).settings }),
  view: at("cas"),
  place: at({ app: null, view: "home" }),
  entry: at(null),
  history: at({ home: [row("1/3"), row("x+", "error")], cas: [row("x^2")] }),
  defs: at([{ name: "A", kind: "var", cmds: ["A:=5"], preview: "5", view: "home", time: 1 }]),
  userKeys: at({ u1: { primary: { label: "Home", action: { special: "home" } }, shift: null } }),
  taps: at({ shift: 1, alpha: 2, presses: 3, since: "2026-10-31" }),
  "app.function": at({ slots: [], win: null }),
  "app.solve": at({ slots: [] }),
});
const good = (): Record<string, unknown> => {
  const p = parts(); // no unitPadCells: a part missing from the file is not a fault
  return { "n62-backup": 1, dataVersion: DATA_VERSION, made: "2026-10-31T12:00:00.000Z", parts: p };
};
const bytes = (f: unknown): Uint8Array => new TextEncoder().encode(typeof f === "string" ? f : JSON.stringify(f));
const refused = (f: unknown): RefusedBackup => {
  const r = checkBackup(f instanceof Uint8Array ? f : bytes(f));
  if (r.ok) throw new Error("accepted");
  return r;
};
const withPart = (key: string, rec: unknown): Record<string, unknown> => {
  const g = good();
  return { ...g, parts: { ...(g["parts"] as object), [key]: rec } };
};

describe("checkBackup (r11 section 3.4)", () => {
  it("accepts a good file and gives each part's value, brought up to DATA_VERSION", () => {
    const r = checkBackup(bytes(good())) as CheckedBackup;
    expect(r.ok).toBe(true);
    expect(r.made).toBe("2026-10-31T12:00:00.000Z");
    expect(r.dataVersion).toBe(DATA_VERSION);
    expect(Object.keys(r.parts).sort()).toEqual([...Object.keys(good()["parts"] as object), ...("names" in (good()["parts"] as object) ? [] : ["names"])].sort()); // G394
    expect(r.parts["view"]).toBe("cas");
    expect((r.parts["history"] as { home: unknown[] }).home).toHaveLength(2);
  });
  it("R156: a settings part whose look has Key shadows, or lacks it (an older file), restores; a wrong type is refused", () => {
    const withLook = (look: Record<string, unknown>) => withPart("settings", at({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings, look }));
    const old = { family: "n62", brightness: "system", contrast: false, plain: false };
    const off = checkBackup(bytes(withLook({ ...defaultLook(), shadow: false }))) as CheckedBackup;
    expect(off.ok).toBe(true);
    expect(migrateSettings(off.parts["settings"]).settings.look.shadow).toBe(false);
    const older = checkBackup(bytes(withLook(old))) as CheckedBackup;
    expect(older.ok).toBe(true);
    expect(migrateSettings(older.parts["settings"]).settings.look.shadow).toBe(true); // a missing field: on
    expect(refused(withLook({ ...defaultLook(), shadow: "no" })).part).toBe("settings");
  });
  it("R163: a settings part whose look has Key pop-ups, or lacks it (an older file), restores; a wrong type is refused", () => {
    const withLook = (look: Record<string, unknown>) => withPart("settings", at({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings, look }));
    const off = checkBackup(bytes(withLook({ ...defaultLook(), pops: false }))) as CheckedBackup;
    expect(off.ok).toBe(true);
    expect(migrateSettings(off.parts["settings"]).settings.look.pops).toBe(false);
    const older = checkBackup(bytes(withLook({ family: "n62", brightness: "system", contrast: false, plain: false, shadow: true }))) as CheckedBackup;
    expect(older.ok).toBe(true);
    expect(migrateSettings(older.parts["settings"]).settings.look.pops).toBe(true); // a missing field: on
    expect(refused(withLook({ ...defaultLook(), pops: "no" })).part).toBe("settings");
  });
  it("R932: a settings part whose look has Find opens full screen, or lacks it (an older file), restores; a wrong type is refused", () => {
    const withLook = (look: Record<string, unknown>) => withPart("settings", at({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings, look }));
    const on = checkBackup(bytes(withLook({ ...defaultLook(), findFull: true }))) as CheckedBackup;
    expect(on.ok).toBe(true);
    expect(migrateSettings(on.parts["settings"]).settings.look.findFull).toBe(true);
    const older = checkBackup(bytes(withLook({ family: "n62", brightness: "system", contrast: false, plain: false, shadow: true, pops: true }))) as CheckedBackup;
    expect(older.ok).toBe(true);
    expect(migrateSettings(older.parts["settings"]).settings.look.findFull).toBe(false); // a missing field: off
    expect(refused(withLook({ ...defaultLook(), findFull: "yes" })).part).toBe("settings");
  });
  it("R781: a settings part whose look has Hand Left restores it; an older file without it reads Right; a wrong value is refused", () => {
    const withLook = (look: Record<string, unknown>) => withPart("settings", at({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings, look }));
    const left = checkBackup(bytes(withLook({ ...defaultLook(), hand: "left" }))) as CheckedBackup;
    expect(left.ok).toBe(true);
    expect(migrateSettings(left.parts["settings"]).settings.look.hand).toBe("left");
    const older = checkBackup(bytes(withLook({ family: "n62", brightness: "system", contrast: false, plain: false, shadow: true, pops: true, findFull: false }))) as CheckedBackup;
    expect(older.ok).toBe(true);
    expect(migrateSettings(older.parts["settings"]).settings.look.hand).toBe("right"); // a missing field: Right
    expect(refused(withLook({ ...defaultLook(), hand: "up" })).part).toBe("settings");
  });
  it("R884: a settings part with Uncertainty Rounded to σ restores it; an older one without the field reads as the default", () => {
    const { uncertainty: _u, ...older } = migrateSettings({}).settings;
    const round = checkBackup(bytes(withPart("settings", at({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings, uncertainty: "round" })))) as CheckedBackup;
    expect(round.ok).toBe(true);
    expect(migrateSettings(round.parts["settings"]).settings.uncertainty).toBe("round");
    const old = checkBackup(bytes(withPart("settings", at({ schema: SETTINGS_SCHEMA, ...older })))) as CheckedBackup;
    expect(old.ok).toBe(true);
    expect(migrateSettings(old.parts["settings"]).settings.uncertainty).toBe("sigma");
  });
  it("accepts a record stored before versions (stamp 0) and a byte order mark", () => {
    const r = checkBackup(bytes("﻿" + JSON.stringify(withPart("view", at("home", 0)))));
    expect(r.ok && r.parts["view"]).toBe("home");
  });
  it("runs a part through the migration steps of a stored value (defs 2 → 3: pasexp goes, G46)", () => {
    const r = checkBackup(bytes(withPart("defs", at([{ name: "f", kind: "fn", cmds: ["f(x):=pasexp(x)"], preview: "", view: "home", time: 0 }], 2))));
    expect(r.ok).toBe(true);
    if (r.ok) expect(JSON.stringify(r.parts["defs"])).not.toContain("pasexp");
  });
  it("every key the backup holds has a validator", () => {
    for (const k of BACKUP_KEYS) expect(VALIDATORS[k], k).toBeTypeOf("function");
  });
  it("a key without a validator is refused", () => {
    const { view: _view, ...rest } = VALIDATORS;
    const r = checkBackup(bytes(good()), rest);
    expect(r.ok === false && r.part).toBe("view");
  });

  // one bad file per refusal, in the order of r11 section 3.4
  it("1. over 4 MB, before anything is decoded", () => {
    expect(refused(new Uint8Array(MAX_BACKUP_BYTES + 1)).message).toBe(dataText("refuse.size", { mb: MAX_BACKUP_BYTES / 2 ** 20 }));
  });
  it("1. not UTF-8", () => {
    expect(refused(new Uint8Array([0x7b, 0xff, 0x7d])).message).toBe(dataText("refuse.utf8"));
  });
  it("1. not JSON: a library file says where libraries go", () => {
    const r = refused("// n62 library 3\nf(x):=x^2");
    expect(r.message).toBe("Not a backup; a library is imported under Settings › Data");
  });
  it("2. no n62-backup field (an object, an array, a number)", () => {
    for (const f of [{ parts: {} }, [1], 3, null]) expect(refused(f).message).toBe(dataText("refuse.envelope"));
  });
  it("2. a format number that is not an integer ≥ 1", () => {
    for (const n of ["1", 0, 1.5, -1, null]) expect(refused({ ...good(), "n62-backup": n }).message, String(n)).toBe(dataText("refuse.format"));
  });
  it("2. a newer format", () => {
    expect(refused({ ...good(), "n62-backup": 2 }).message).toBe("Made by a newer N62 (backup format 2; this one reads up to 1)");
  });
  it("3. parts missing or not an object", () => {
    for (const p of [undefined, [], "x", null]) expect(refused({ ...good(), parts: p }).message).toBe(dataText("refuse.parts"));
  });
  it("3. an unknown part, the left-out keys included", () => {
    for (const k of ["defsStarts", UNDO_KEY, "units.pad"]) {
      const r = refused(withPart(k, at(0)));
      expect(r.part).toBe(k);
      expect(r.message).toBe(`${k}: a part this version does not know`);
    }
  });
  it("4. a part without a stamp or without a value", () => {
    expect(refused(withPart("view", "home"))).toEqual({ ok: false, part: "view", message: "Open view: no version stamp or no value" });
    expect(refused(withPart("view", { "@n62": DATA_VERSION })).part).toBe("view");
    expect(refused(withPart("view", { value: "home" })).part).toBe("view");
  });
  it("4. a broken stamp (text, negative, a fraction)", () => {
    for (const v of ["3", -1, 1.5]) expect(refused(withPart("view", at("home", v as number))).message).toBe("Open view: a broken version stamp");
  });
  it("4. a part newer than DATA_VERSION, with its message and name, even when another part is also broken", () => {
    const f = withPart("defs", at([], DATA_VERSION + 1));
    (f["parts"] as Record<string, unknown>)["history"] = at({ home: [row("1", "pending")] });
    expect(refused(f)).toEqual({ ok: false, part: "defs", message: `Definitions: made by a newer N62 (version ${DATA_VERSION + 1}; this one reads up to ${DATA_VERSION})` });
  });
  it("2 before 3: a newer format with an unknown part is refused for its format", () => {
    expect(refused({ ...withPart("defsStarts", at(0)), "n62-backup": 2 }).message).toContain("backup format 2");
  });

  // 5. the key's validator: a row or field the start would drop is a fault
  const invalid: [string, unknown][] = [
    ["history", { home: [row("1/3"), row("2", "pending")] }], // restoreHistory drops an unfinished row
    ["history", { home: [row("1"), { status: "done" }] }], // ... and one without its LaTeX
    ["history", { home: [null] }],
    ["history", { home: Array.from({ length: 201 }, () => row("1")) }], // ... and keeps at most 200
    ["history", { home: "rows" }],
    ["history", []],
    ["settings", { angle: "grad" }], // migrateSettings would reset the field
    ["settings", { digits: "12" }],
    ["settings", "std"],
    ["defs", [{ name: "A", kind: "var", cmds: [] }]], // validDefs drops it
    ["defs", { A: 5 }],
    ["userKeys", { u99: { primary: { label: "x", action: { special: "home" } } } }],
    ["userKeys", { u1: { primary: { label: "", action: { special: "home" } } } }],
    ["userKeys", { u1: { hold: null } }],
    ["userKeys", { u1: { primary: { label: "X", action: { special: "nope" } } } }], // parseAction refuses it
    ["userKeys", { u1: { primary: { label: "X", action: { foo: 1 } } } }],
    ["userKeys", { u1: { primary: { label: "X", action: { insert: "x", type: "y" } } } }],
    ["unitPadCells", { nope: { tap: { unit: "m" } } }],
    ["taps", { shift: -1, alpha: 0, since: "" }],
    ["view", "plot"],
    ["entry", { view: "home" }],
    ["place", "home"],
    ["app.function", 3],
  ];
  it.each(invalid)("5. %s: a value its validator rejects (%j)", (key, value) => {
    const r = refused(withPart(key, at(value)));
    expect(r.part).toBe(key);
    expect(r.message).toMatch(/: holds data this version cannot read$/);
  });
});

// backup.ts repeats the rules of the start's readers that live in the start chunk (an import would split it); these
// tests run both on the same values.
describe("the repeated rules agree with the start's readers", () => {
  const canon = (v: unknown): string =>
    JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const samples: Record<string, unknown[]> = {
    angle: ["rad", "deg", "grad", "", null, 1],
    format: ["std", "sci", "eng", "pfx", "fix", "frac", "STD"],
    entry: ["textbook", "line", "math"],
    decimalMark: ["point", "comma", "dot"],
    digits: [1, 12, 30, 31, 0, -1, 12.5, "12", 1e3],
    fixDecimals: [0, 4, 12, 13, -1, 2.5, "4"],
    uncertainty: ["sigma", "muted", "round", "concise", 1, null], // R40, R884
    marks: ["muted", "colour", "reason", "color", "", 1, null], // R124
    groupSep: ["thin", "apos", "comma", "'", ",", "", 1, null], // R125
    barSlot: ["cas", "function", "solve", "nosuchapp", "home", "", 1, null], // R782
    fmtCycle: [["std", "sci", "eng"], ["std"], ["sci", "std"], [], ["std", "std"], ["frac"], ["std", "frac"], "std", ["pfx", "fix"], ["fix", "pfx"]],
    haptics: [
      { on: true, strength: 50, ms: 15 },
      { on: false, strength: 0, ms: 5 },
      { on: false, strength: 100, ms: 100 },
      { on: "yes", strength: 50, ms: 15 },
      { on: true, strength: 101, ms: 15 },
      { on: true, strength: 50, ms: 4 },
      { on: true, strength: 50 },
      { on: true, strength: 50, ms: 15, x: 1 },
      { on: true, strength: 50, ms: 15, click: true }, // A66
      { on: false, strength: 50, ms: 15, click: false },
      { on: true, strength: 50, ms: 15, click: "yes" },
      { click: true },
      { on: true, strength: 50.5, ms: 15 },
      { ms: 20 },
      {},
      { on: true, ms: 200 },
      null,
      "on",
    ],
    look: [defaultLook(), defaultLook(true, true), { ...defaultLook(), shadow: false }, { shadow: "no" }, { ...defaultLook(), pops: false }, { pops: 1 }, { ...defaultLook(), findFull: true }, { findFull: "yes" }, { ...defaultLook(), family: "nope" }, {}, "dark", { plain: true }, { family: "nord", dim: 1 }, { contrast: "yes" }, { family: "nord", toString: 1 }],
  };
  // R122: a nested group (haptics, look) passes when migrateSettings keeps every field it holds; one it lacks is filled.
  const keepsAll = (read: unknown, v: unknown): boolean =>
    canon(read) === canon(v) ||
    (!!v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).every(([k, x]) => canon((read as Record<string, unknown>)[k]) === canon(x)));
  it("settings: a field passes exactly when migrateSettings keeps it, and of a nested group each field it holds, as it is", () => {
    const fields = Object.keys(migrateSettings({}).settings).sort();
    expect(Object.keys(samples).sort()).toEqual(fields); // a new settings field needs its rule (and samples here)
    for (const [f, values] of Object.entries(samples))
      for (const v of values) {
        const keeps = keepsAll((migrateSettings({ [f]: v }).settings as unknown as Record<string, unknown>)[f], v);
        expect(VALIDATORS["settings"]?.({ [f]: v }), `${f}: ${JSON.stringify(v)}`).toBe(keeps);
      }
    expect(VALIDATORS["settings"]?.({ schema: SETTINGS_SCHEMA, ...migrateSettings({}).settings })).toBe(true);
  });
  it("history: a part passes exactly when restoreHistory keeps every row", async () => {
    const restored = async (hist: unknown): Promise<number | "throws"> => {
      const s = new Session(new FakeCalc(), { get: async <T>() => hist as T, set: async () => {} });
      try {
        await s.restoreHistory();
      } catch {
        return "throws";
      }
      return s.home.length + s.cas.length;
    };
    const many = (n: number): unknown[] => Array.from({ length: n }, () => row("1"));
    const cases: unknown[][] = [
      [row("1")],
      [row("1", "error")],
      [row("1", "pending")],
      [row("1", "cancelled")],
      [row("1", "note")],
      [{ status: "done" }],
      [{ status: "done", latex: 3 }],
      [null],
      many(HISTORY_LIMIT),
      many(HISTORY_LIMIT + 1),
    ];
    for (const rows of cases) {
      const n = await restored({ home: rows });
      expect(VALIDATORS["history"]?.({ home: rows }), JSON.stringify(rows).slice(0, 80)).toBe(n === rows.length);
    }
  });
  it("your keys: the same key ids and layers as UserKeys", () => {
    for (const id of USER_KEY_IDS) expect(VALIDATORS["userKeys"]?.({ [id]: { primary: null } }), id).toBe(true);
    for (const id of ["u0", "u99", "sin", "U1"]) expect(VALIDATORS["userKeys"]?.({ [id]: {} }), id).toBe(false);
  });
  it("your keys: a binding passes exactly when UserKeys keeps it", async () => {
    const bindings: unknown[] = [
      { label: "Home", action: { special: "home" } },
      { label: "s", action: { insert: "\\sinh\\left(#0\\right)" } },
      { label: "x", action: { type: "x" } },
      { label: "c", action: { cmd: "cursorLeft" } },
      { label: "x", action: { type: "x", line: { type: "y" } } },
      { label: "X", action: { special: "nope" } },
      { label: "X", action: { foo: 1 } },
      { label: "X", action: { insert: "x", type: "y" } },
      { label: "X", action: { type: 3 } },
      { label: "X", action: {} },
      { label: "X", action: "home" },
      { label: "X" },
      { label: "", action: { special: "home" } },
      { label: 3, action: { special: "home" } },
      { action: { special: "home" } },
    ];
    for (const b of bindings) {
      const record = { [USER_KEY_IDS[0] as string]: { primary: b } };
      const keys = new UserKeys({ get: async <T>() => record as T, set: async () => {} });
      await keys.restore();
      const kept = keys.labelOf(USER_KEY_IDS[0] as string, "primary") !== undefined;
      expect(VALIDATORS["userKeys"]?.(record), JSON.stringify(b)).toBe(kept);
    }
  });
});

describe("restore and Undo, each in one transaction (r11 section 3.5)", () => {
  let idb: FakeIdb;
  const kv = (): Map<string, unknown> => idb.stores.get("kv") as Map<string, unknown>;
  beforeEach(() => {
    idb = fakeIndexedDb();
    idb.stores.set("kv", new Map());
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("replaces the ticked keys, keeps their records as stored, sets defsStarts to 0; Undo brings them back exactly", async () => {
    const before = { settings: at({ digits: 7 }), history: { home: [] } /* stored before versions */, view: at("home"), defsStarts: at(2) };
    for (const [k, v] of Object.entries(before)) kv().set(k, v);
    await restoreParts({ settings: { digits: 9 }, history: { home: [row("1")] }, userKeys: { u1: {} } }, 1234);
    expect(kv().get("settings")).toEqual(at({ digits: 9 }));
    expect(kv().get("history")).toEqual(at({ home: [row("1")] }));
    expect(kv().get("userKeys")).toEqual(at({ u1: {} }));
    expect(kv().get("view")).toEqual(at("home")); // not ticked: untouched
    expect(kv().get("defsStarts")).toEqual(at(0));
    expect(await readUndo()).toEqual({ time: 1234, records: { settings: before.settings, history: before.history }, absent: ["userKeys"] });

    await undoRestore();
    expect(kv().get("settings")).toEqual(before.settings);
    expect(kv().get("history")).toEqual(before.history); // as stored: still without a stamp
    expect(kv().has("userKeys")).toBe(false); // it had none before the restore
    expect(kv().has(UNDO_KEY)).toBe(false);
    expect(await readUndo()).toBeUndefined();
  });
  it("Undo with no kept copy fails and writes nothing", async () => {
    kv().set("settings", at({ digits: 7 }));
    await expect(undoRestore()).rejects.toThrow();
    expect([...kv().entries()]).toEqual([["settings", at({ digits: 7 })]]);
  });
  it("holdWrites stops the session's writes until released", async () => {
    await idbKv.set("view", "cas");
    const release = holdWrites();
    await idbKv.set("view", "home");
    expect(kv().get("view")).toEqual(at("cas"));
    release();
    await idbKv.set("view", "home");
    expect(kv().get("view")).toEqual(at("home"));
  });
});
