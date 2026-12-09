// SPDX-License-Identifier: GPL-3.0-or-later
// The version stamp on stored values (R18f2 verification, 2026-10-14): old records are told apart and migrated.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kvGetRaw } from "./storageRaw.ts";
import { fakeIndexedDb, type FakeIdb } from "./fakeIdb.ts";
import { SETTINGS_SCHEMA } from "./session.svelte.ts";
import { DATA_VERSION, kvGet, kvSet, SETTINGS_SINCE, stamp, STEP_KEYS, unstamp } from "./storage.ts";
import { MIGRATIONS } from "./migrations.ts";

describe("stored values carry a version", () => {
  it("round-trips a stamped value without a write-back", () => {
    expect(unstamp("history", stamp({ home: [1] }), MIGRATIONS)).toEqual({ value: { home: [1] }, upgraded: false });
    expect(unstamp("view", stamp("cas"), MIGRATIONS)).toEqual({ value: "cas", upgraded: false });
  });
  it("reads a value stored before versions as version 0 and writes it back", () => {
    expect(unstamp("defs", [{ name: "a" }], MIGRATIONS)).toEqual({ value: [{ name: "a" }], upgraded: true });
    expect(unstamp("view", "home", MIGRATIONS)).toEqual({ value: "home", upgraded: true });
  });
  it("runs the steps for its key from its version up", () => {
    const steps = { 0: { defs: (v: unknown) => String(v).replace("Psi", "Psi_") } };
    expect(unstamp("defs", "Psi+1", steps).value).toBe("Psi_+1");
    expect(unstamp("view", "Psi", steps).value).toBe("Psi");
    expect(unstamp("defs", stamp("Psi+1"), steps).value).toBe("Psi+1");
  });
  it("keeps a record from a newer version as it is", () => {
    expect(unstamp("view", { "@n62": DATA_VERSION + 1, value: "cas" }, MIGRATIONS)).toEqual({ value: "cas", upgraded: false });
  });
});

// A50: a downgrade (A49's kill switch, an older APK, the night's device between builds) never overwrites newer data,
// and no migration step changes what it already migrated.
describe("an older build never overwrites newer data (A50)", () => {
  let idb: FakeIdb;
  beforeEach(() => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const stored = (key: string): unknown => idb.stores.get("kv")?.get(key);
  const seed = async (key: string, record: unknown): Promise<void> => {
    await kvSet("seed", 0); // opens the database and makes the store
    idb.stores.get("kv")!.set(key, record);
  };
  /** kvGet's write-back is not awaited: wait until it lands. It takes several fake-IDB hops (setTimeout 0 each), so a
   *  fixed 20 ms wait lost the race under a loaded host (run 1668: the raw record still stored). */
  const landed = (key: string, record: unknown): Promise<void> =>
    vi.waitFor(() => expect(stored(key)).toEqual(record), { timeout: 5000, interval: 5 });

  it("a record stamped DATA_VERSION + 1 survives a save of the same key from today's code", async () => {
    const newer = { "@n62": DATA_VERSION + 1, value: { home: ["from a newer build"] } };
    await seed("history", newer);
    expect(await kvGet("history")).toEqual({ kind: "value", value: { home: ["from a newer build"] } });
    await kvSet("history", { home: ["today's session"] });
    expect(stored("history")).toEqual(newer);
  });

  it("a record of today's version or older is still written over", async () => {
    await seed("view", stamp("home"));
    await kvSet("view", "cas");
    expect(stored("view")).toEqual(stamp("cas"));
    await seed("defs", []); // stored before versions
    await kvSet("defs", [{ name: "a" }]);
    expect(stored("defs")).toEqual(stamp([{ name: "a" }]));
    await kvSet("fresh", 1);
    expect(stored("fresh")).toEqual(stamp(1));
  });

  it("every step of MIGRATIONS applied to its own output changes nothing", () => {
    for (const [v, byKey] of Object.entries(MIGRATIONS)) {
      for (const [key, step] of Object.entries(byKey)) {
        expect(SAMPLES[key], `a sample for the ${v} → ${Number(v) + 1} step of ${key}`).toBeDefined();
        const once = step(structuredClone(SAMPLES[key]));
        expect(step(structuredClone(once)), `${key}, step ${v}`).toEqual(once);
      }
    }
  });

  it("a record without a stamp goes through every step exactly once", async () => {
    const ran: string[] = [];
    const steps = Object.fromEntries(
      Array.from({ length: DATA_VERSION }, (_, v) => [v, { defs: (x: unknown) => (ran.push(`${v}`), [...(x as string[]), `${v}`]) }]),
    );
    const { value, upgraded } = unstamp("defs", ["typed"], steps);
    expect(upgraded).toBe(true);
    expect(ran).toEqual(Array.from({ length: DATA_VERSION }, (_, v) => `${v}`));
    expect(unstamp("defs", stamp(value), steps).value).toEqual(value);
    expect(ran).toHaveLength(DATA_VERSION);
    // through the store: read (migrated, written back), saved by the session, read again: the value is migrated once
    await seed("defs", SAMPLES["defs"]);
    const read = await kvGet("defs");
    const first = read.kind === "value" ? read.value : undefined;
    await landed("defs", stamp(first));
    await kvSet("defs", first);
    expect(await kvGet("defs")).toEqual({ kind: "value", value: first });
    expect(JSON.stringify(first)).toContain("D:=(sin((pi/180)*(1)))");
  });
});

// R103: the steps (state/migrations.ts, with the angle rewrite) are a lazy chunk: a read loads them only for a record
// stamped below DATA_VERSION whose key has a step on the way up.
describe("the migration steps load only for a record that needs one (R103)", () => {
  let idb: FakeIdb;
  let loads = 0;
  let s: typeof import("./storage.ts");
  beforeEach(async () => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
    loads = 0;
    vi.resetModules();
    vi.doMock("./migrations.ts", async (original) => {
      loads++;
      return await original();
    });
    s = await import("./storage.ts");
    await s.kvSet("seed", 0); // opens the database and makes the store
  });
  afterEach(() => {
    vi.doUnmock("./migrations.ts");
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  const put = (key: string, record: unknown): void => void idb.stores.get("kv")!.set(key, record);
  /** Waits for the write-back of `key` (a read writes it back without waiting, `void kvSet`): polled up to 2 s, since a
   *  fixed 20 ms lost the race under the full suite's load (run 987: the record was still the version-2 one). */
  const written = async (key: string): Promise<unknown> => {
    for (let t = 0; t < 100; t++) {
      const v = idb.stores.get("kv")?.get(key);
      if (typeof v === "object" && v !== null && (v as Record<string, unknown>)["@n62"] === DATA_VERSION) return v;
      await new Promise((r) => setTimeout(r, 20));
    }
    return idb.stores.get("kv")?.get(key);
  };

  it("STEP_KEYS lists exactly the keys of MIGRATIONS, step by step", () => {
    for (let v = 0; v < DATA_VERSION; v++) expect([...(STEP_KEYS[v] ?? [])].sort(), `step ${v} → ${v + 1}`).toEqual(Object.keys(MIGRATIONS[v] ?? {}).sort());
  });

  it("a current record, an older one with no step for its key, and one past its key's steps load no steps", async () => {
    put("defs", s.stamp([{ name: "a" }]));
    put("view", "cas"); // before versions, but view has no step
    put("library", { "@n62": 3, value: "f(x):=pasexp(x)" }); // past the 2 → 3 step: kept as it is
    expect(await s.kvGet("defs")).toEqual({ kind: "value", value: [{ name: "a" }] });
    expect(await s.kvGet("view")).toEqual({ kind: "value", value: "cas" });
    expect(await s.kvGet("library")).toEqual({ kind: "value", value: "f(x):=pasexp(x)" });
    expect(await written("view")).toEqual(s.stamp("cas")); // the stamp is still brought up to date
    expect(loads).toBe(0);
  });

  it("a version-2 record loads the steps, migrates and is written back stamped today", async () => {
    put("defs", { "@n62": 2, value: [{ name: "f", kind: "fn", cmds: ["f(x):=pasexp(i*x)+sin(x)"], preview: "", view: "home", time: 0 }] });
    const r = await s.kvGet<{ cmds: string[] }[]>("defs");
    expect(loads).toBe(1);
    expect(r.kind === "value" ? r.value[0]!.cmds : []).toEqual(["f(x):=exp(i*x)+sin(pasdeg*(x))"]);
    expect(await written("defs")).toEqual(s.stamp(r.kind === "value" ? r.value : null));
  });

  it("needsSteps: only a key with a step between its stamp and DATA_VERSION", () => {
    expect(s.needsSteps("defs", { "@n62": 2, value: [] })).toBe(true);
    expect(s.needsSteps("defs", [])).toBe(true); // before versions
    expect(s.needsSteps("library", { "@n62": 2, value: "" })).toBe(true);
    expect(s.needsSteps("defs", { "@n62": 3, value: [] })).toBe(false);
    expect(s.needsSteps("defs", s.stamp([]))).toBe(false);
    expect(s.needsSteps("history", { "@n62": 0, value: {} })).toBe(false);
    expect(s.needsSteps("defs", { "@n62": DATA_VERSION + 1, value: [] })).toBe(false);
  });
});

// A203: one connection per tab, not one open per call; forgotten when it fails, closes or another tab wants a schema step.
describe("one kept connection (A203)", () => {
  let idb: FakeIdb;
  beforeEach(() => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  // a fresh module each: the kept connection is module state
  const fresh = async (): Promise<typeof import("./storage.ts")> => {
    vi.resetModules();
    return await import("./storage.ts");
  };

  it("10 kvSet then 10 kvGet call indexedDB.open once", async () => {
    const s = await fresh();
    for (let i = 0; i < 10; i++) await s.kvSet(`k${i}`, i);
    for (let i = 0; i < 10; i++) expect(await s.kvGet(`k${i}`)).toEqual({ kind: "value", value: i });
    expect(idb.opens).toBe(1);
  });

  it("a failed open is forgotten: the next call opens again, and the one after reuses that", async () => {
    const s = await fresh();
    idb.failOpens = 1;
    expect(await s.kvGet("a")).toEqual({ kind: "failed" });
    await s.kvSet("a", 1);
    expect(await s.kvGet("a")).toEqual({ kind: "value", value: 1 });
    await s.kvSet("b", 2);
    expect(idb.opens).toBe(2);
  });

  it("a versionchange closes the kept connection and the next call opens again", async () => {
    const s = await fresh();
    await s.kvSet("a", 1);
    const first = [...idb.live];
    expect(first).toHaveLength(1);
    idb.versionChange();
    expect(idb.live.size).toBe(0); // closed, so another tab's schema step is not blocked
    await s.kvSet("b", 2);
    expect(await s.kvGet("a")).toEqual({ kind: "value", value: 1 });
    expect(idb.opens).toBe(2);
    expect([...idb.live]).toHaveLength(1);
  });

  it("a connection the browser dropped (onclose) is forgotten too", async () => {
    const s = await fresh();
    await s.kvSet("a", 1);
    idb.dropConnections();
    await s.kvSet("a", 2);
    expect(await s.kvGet("a")).toEqual({ kind: "value", value: 2 });
    expect(idb.opens).toBe(2);
  });

  it("the old connection's close does not drop the newer one", async () => {
    const s = await fresh();
    await s.kvSet("a", 1);
    const [old] = [...idb.live] as Array<{ onclose: (() => void) | null }>;
    idb.versionChange();
    await s.kvSet("b", 2);
    old!.onclose?.(); // a late close event of the first connection
    await s.kvSet("c", 3);
    expect(idb.opens).toBe(2);
  });
});

/** One stored value per migrated key that takes every branch of its steps (a new step's key needs one here). */
const SAMPLES: Record<string, unknown> = {
  defs: [
    { name: "f", kind: "fn", cmds: ["f(x):=sin(x)+asin(x)+pasexp(i*x)"], preview: "", view: "home", time: 0 },
    { name: "g", kind: "fn", cmds: ["g(x):=(pi/180)^angle_radian()*x"], preview: "", view: "home", time: 0 },
    { name: "", kind: "other", cmds: ["(A:=cos(60))+1"], preview: "", view: "home", time: 0 },
    { name: "D", kind: "var", cmds: ["D:=(sin(1))"], angle: "deg", preview: "", view: "home", time: 0 },
    { name: "E", kind: "var", cmds: ["E:=(atan(3/4)+polar_coordinates([1,1]))"], angle: "deg", preview: "", view: "home", time: 0 },
    { name: "R", kind: "var", cmds: ["R:=(sin(1))"], angle: "rad", preview: "", view: "home", time: 0 },
    { name: "S", kind: "var", cmds: ["S:=(sin(x))"], early: true, preview: "", view: "home", time: 0 },
    { name: "T", kind: "var", cmds: ["T:=(atan(3/4))"], preview: "36.8698976458", view: "home", time: 0 },
    { name: "P", kind: "var", cmds: ["P:=(pasexp(1))"], preview: "", view: "home", time: 0 },
  ],
  library: "f(x):=pasexp(i*x)+sin(x)",
};

// R38a: the backup reads each record as stored, with its true stamp.
describe("each settings schema raises DATA_VERSION (R94)", () => {
  // A build that knows only the stamp (kvSet's A50 guard) refuses to write over a newer settings schema only when that
  // schema came with a newer stamp: a schema raised alone would be written back without the fields it added.
  it("the current settings schema has its data version, at most DATA_VERSION", () => {
    expect(SETTINGS_SINCE[SETTINGS_SCHEMA]).toBeDefined();
    expect(SETTINGS_SINCE[SETTINGS_SCHEMA]).toBeLessThanOrEqual(DATA_VERSION);
    expect(Math.max(...Object.keys(SETTINGS_SINCE).map(Number))).toBe(SETTINGS_SCHEMA);
  });
  it("no two settings schemas share a data version, and every one has a step in MIGRATIONS", () => {
    const pairs = Object.entries(SETTINGS_SINCE).map(([s, v]) => [Number(s), v] as const).sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < pairs.length; k++) expect(pairs[k]![1], `schema ${pairs[k]![0]}`).toBeGreaterThan(pairs[k - 1]![1]);
    for (const [, v] of pairs) if (v > 0) expect(MIGRATIONS[v - 1], `step ${v - 1} → ${v}`).toBeDefined();
  });
});

describe("kvGetRaw returns the record as stored (R38a)", () => {
  let idb: FakeIdb;
  beforeEach(() => {
    idb = fakeIndexedDb();
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("tells version 0, the current and a newer version apart, and writes nothing back", async () => {
    await kvSet("seed", 0);
    const store = idb.stores.get("kv")!;
    store.set("old", [{ name: "a" }]);
    store.set("now", stamp({ home: [1] }));
    store.set("newer", { "@n62": DATA_VERSION + 1, value: "from a newer build" });
    expect(await kvGetRaw("old")).toEqual({ "@n62": 0, value: [{ name: "a" }] });
    expect(await kvGetRaw("now")).toEqual({ "@n62": DATA_VERSION, value: { home: [1] } });
    expect(await kvGetRaw("newer")).toEqual({ "@n62": DATA_VERSION + 1, value: "from a newer build" });
    expect(await kvGetRaw("missing")).toBeUndefined();
    await new Promise((r) => setTimeout(r, 20));
    expect(store.get("old")).toEqual([{ name: "a" }]); // no migration write-back
  });
});
