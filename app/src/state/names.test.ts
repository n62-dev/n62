// SPDX-License-Identifier: GPL-3.0-or-later
// G394: the name registry as stored. The seed (the DATA_VERSION 8 step's first start) on the old backup fixture plus rows
// that read every source the design note lists (docs/archive/name-rules.md section 4); a Greek group alone and the alias
// case; the backup's names part (made, restored, refused per reason, the cap); the start's re-check (Giac's free test
// injected); a start that seeds writes only `names`. Expected values: derived from the design note's rules (each name read
// as v0.1.0's parser reads it, input/parse.ts atom, symbol). Giac's own names in the injected free test are the ones the
// engine test (engine/giacFree.test.ts, its GIACS) checks on the real engine: mean, pi, betad.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { allocate, engineOf, displayOf, ownedNote, MAX_SPELLED, NameTable, setOwned, validate, type NamePair } from "../engine/nameRegistry.ts";
import { liveItem } from "../find/liveItem.ts";
import { checkBackup, makeBackup, partName, type CheckedBackup } from "./backup.ts";
import { latexNames, namesOk, namesRefusal, seedNames, seedSources, type SeedSources } from "./names.ts";
import { names as store } from "./nameStore.ts";
import { runJob } from "./jobRun.ts";
import { startNames } from "./namesStart.ts";
import { stamp, type Kv } from "./storage.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";
import type { Calc } from "../calc/port.ts";
import { FakeCalc } from "../calc/fake.ts";
import { EngineCalc } from "../calc/engine.ts";
import { setReadRefusal } from "../calc/readRefusal.ts";
import { refusal } from "./nameStore.ts";
import type { MathEngine } from "../engine/types.ts";
import { parseLatex } from "../input/parse.ts";

type File = { dataVersion: number; parts: Record<string, { "@pascaline"?: number; "@n62"?: number; value: unknown }> };
const fixture = (): File => JSON.parse(readFileSync(new URL("./fixtures/backup-2026-11.json", import.meta.url), "utf8")) as File;
const bytes = (f: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(f));
const checked = (f: unknown): CheckedBackup => {
  const r = checkBackup(bytes(f));
  if (!r.ok) throw new Error(`refused: ${r.message}`);
  return r;
};
/** Giac's free test, injected: Giac holds these (the engine test checks them on the real engine). */
const GIACS = new Set(["mean", "pi", "betad"]);
const free = (ns: readonly string[]): boolean[] => ns.map((n) => !GIACS.has(n));

/** Rows that read every source of section 4, beside the fixture's own parts. */
const extra: Record<string, unknown> = {
  defs: [
    { name: "A", kind: "var", cmds: ["A:=(5)"], preview: "5", view: "home", time: 1, angle: "rad" },
    { name: "beam_w", kind: "var", cmds: ["beam_w:=(2)"], preview: "2", view: "home", time: 2, angle: "rad" },
    { name: "Vmax", kind: "var", cmds: ["Vmax:=(3)"], preview: "3", view: "home", time: 3, angle: "rad" },
    { name: "theta", kind: "var", cmds: ["theta:=(1)"], preview: "1", view: "home", time: 4, angle: "rad" },
  ],
  history: {
    home: [
      { id: 1, view: "home", latex: "\\operatorname{rate}\\cdot2", status: "error", resultLatex: "", text: "", approximate: false, startedAt: 0 },
      { id: 2, view: "home", latex: "\\operatorname{\\Delta T}+1", status: "error", resultLatex: "", text: "", approximate: false, startedAt: 0 },
      { id: 3, view: "home", latex: "T_{1}+x_2", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0 },
      { id: 4, view: "home", latex: "\\operatorname{mean}\\left(1,2\\right)", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0 },
      { id: 5, view: "home", latex: "\\operatorname{\\sigma max}+\\res{2}", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0, chips: { "res:2": { value: "k_B*omega_n*pi", exact: true } } },
    ],
    cas: [],
  },
  entry: { view: "home", latex: "\\operatorname{\\mathrm{gain}}" },
  "app.function": { slots: { latex: ["\\operatorname{Fs}\\cdot x", ""], enabled: [true, true], selected: 0 } },
  "app.solve": { slots: { latex: ["\\operatorname{\\beta d}=2"], enabled: [true], selected: 0 } },
  userKeys: { u1: { primary: { label: "Home", action: { special: "home" } }, shift: { label: "ρ", action: { insert: "\\operatorname{rho0}" } } } },
  presets: { presets: [{ id: 1, name: "p", groups: { keys: { userKeys: { u2: { primary: { label: "q", action: { insert: "\\operatorname{qty}" } } } } } } }], active: null, next: 2 },
  rpn: { levels: [{ uid: "u", shown: "", inputs: [], chip: { value: "volt2*3", exact: true } }] },
};
/** The old fixture's parts (brought up to DATA_VERSION by the check) with the extra rows. */
function oldData(): Record<string, unknown> {
  const parts: Record<string, unknown> = { ...checked(fixture()).parts };
  delete parts["names"]; // (null: the check's seed mark)
  const history = parts["history"] as { home: unknown[]; cas: unknown[] };
  const more = extra["history"] as { home: unknown[] };
  return { ...parts, ...extra, defs: [...(parts["defs"] as unknown[]), ...(extra["defs"] as unknown[]).slice(1)], history: { ...history, home: [...history.home, ...more.home] } };
}
const sorted = (ps: readonly NamePair[]): string[] => ps.map((p) => `${p.display} ${p.engine}${p.alias ? " alias" : ""}`).sort();
const plain = (n: string): string => `${n} ${n}`;

describe("the seed (the step, G394)", () => {
  it("on the old fixture plus rows: exactly the names old data reaches, each on the engine name v0.1.0 gave it", () => {
    expect(sorted(seedNames(oldData(), free))).toEqual(
      [
        // defs' multi-character names (A one letter, theta a built-in letter: not pairs)
        plain("beam_w"), plain("Vmax"),
        // \operatorname{…} in history (a deleted rate is in; Giac's mean is not), entry, the apps, the keys and presets
        plain("rate"), plain("gain"), plain("Fs"), plain("rho0"), plain("qty"),
        // letters with a subscript
        plain("T_1"), plain("x_2"),
        // the user names in stored chips' Giac text (history chips, rpn levels; Giac's pi is not)
        plain("k_B"), plain("omega_n"), plain("volt2"),
        // a group with a Greek command: its display on the engine name v0.1.0 read (Giac's betad too: the re-check refuses it)
        "ΔT DeltaT", "σmax sigmamax", "βd betad",
      ].sort(),
    );
  });

  it("the seed is a valid registry", () => expect(validate(seedNames(oldData(), free))).toBeUndefined());

  it("a Greek group alone: an old row \\operatorname{\\Delta T}+1 with nothing stored reads DeltaT, never DeltaT_", () => {
    const table = new NameTable(seedNames({ history: { home: [{ latex: "\\operatorname{\\Delta T}+1" }] } }, free));
    expect(engineOf("ΔT", table)).toBe("DeltaT");
    expect(displayOf("DeltaT", table)).toBe("ΔT");
    expect(allocate("ΔT", { table, stored: [], ours: () => false }, () => true)).toEqual({ pair: { display: "ΔT", engine: "DeltaT" }, fresh: false });
  });

  it("the alias case: a pasted \\operatorname{\\Delta T} row and a stored DeltaT both read DeltaT; no new display takes it", () => {
    const pairs = seedNames({ defs: [{ name: "DeltaT" }], history: { home: [{ latex: "\\operatorname{\\Delta T}+1" }] } }, free);
    expect(sorted(pairs)).toEqual(["DeltaT DeltaT", "ΔT DeltaT alias"]);
    const table = new NameTable(pairs);
    expect(engineOf("ΔT", table)).toBe("DeltaT");
    expect(engineOf("DeltaT", table)).toBe("DeltaT");
    expect(displayOf("DeltaT", table)).toBe("DeltaT"); // the plain pair draws it; the alias is read-only
    const taken = { table, stored: ["DeltaT"], ours: () => false };
    expect(allocate("ΔT", taken, () => true)).toEqual({ pair: { display: "ΔT", engine: "DeltaT" }, fresh: false });
    expect(validate([...pairs, { display: "Dt", engine: "DeltaT" }])).toBe("DeltaT twice");
  });

  it("reads no letters inside a chip's key, a unit or a text", () => {
    expect(seedSources({ history: { home: [{ latex: "\\res{a_1}+\\unit{m_e}+\\text{q_r}" }] } }).plain).toEqual([]);
  });
});

describe("R1021: the seed reads a Greek letter with a subscript", () => {
  const read = (latex: string): SeedSources => {
    const s: SeedSources = { stored: [], plain: [], greek: [] };
    latexNames(latex, s);
    return s;
  };
  it.each([
    ["\\omega_{n}\\cdot2", [{ display: "ω_n", engine: "omega_n" }]],
    ["\\omega_n+1", [{ display: "ω_n", engine: "omega_n" }]],
    ["\\beta_{2}", [{ display: "β_2", engine: "beta_2" }]],
    ["\\Delta_{max}", [{ display: "Δ_max", engine: "Delta_max" }]],
    ["\\varphi_{0}", [{ display: "φ_0", engine: "phi_0" }]],
  ])("%s", (latex, greek) => expect(read(latex)).toEqual({ stored: [], plain: [], greek, letters: greek.map((g) => g.engine) }));

  it.each(["\\Delta T", "\\omega\\cdot2", "\\pi_{1}", "\\sin_{1}", "\\sum_{k}", "\\omega_{n+1}", "\\text{\\omega_{n}}"])("%s reads no name, as before", (latex) =>
    expect(read(latex)).toEqual({ stored: [], plain: [], greek: [] }),
  );

  it("x_{1} stays a plain name", () => expect(read("x_{1}")).toEqual({ stored: [], plain: ["x_1"], greek: [] }));

  it("beside a stored omega_n (from before R997) ω_n is its read-only alias: the plain pair draws it", () => {
    const pairs = seedNames({ defs: [{ name: "omega_n" }], history: { home: [{ latex: "\\omega_{n}+1" }] } }, free);
    expect(sorted(pairs)).toEqual(["omega_n omega_n", "ω_n omega_n alias"]);
  });
});

/** R258's stored values as a parser option that holds every name: the parser reads each `\operatorname{…}` as a stored
 *  value, so its engine name comes back as the parse (the other names of a source are read as they are). */
class EveryName extends Set<string> {
  override has(): boolean {
    return true;
  }
}
/** The engine names the real parser reads in `latex`: the strings of its parse that are no head of a call. */
function parserNames(latex: string): string[] {
  const out: string[] = [];
  const walk = (j: unknown): void => {
    if (typeof j === "string") out.push(j);
    else if (Array.isArray(j)) j.slice(1).forEach(walk);
  };
  walk(parseLatex(latex, { userValues: new EveryName() }));
  return out.sort();
}
const seedEngines = (latex: string): string[] => {
  const s = seedSources({ entry: { view: "home", latex } });
  return [...s.plain, ...s.greek.map((p) => p.engine)].sort();
};

describe("the seed reads each name as the parser does (G394f1)", () => {
  // the seed fixture's LaTeX sources, one by one, and a Greek group with a subscript
  it.each(["\\operatorname{\\Delta T}", "\\operatorname{\\sigma max}", "\\operatorname{\\mathrm{gain}}", "T_{1}", "x_2", "\\operatorname{\\Delta_T}", "T_{1}+x_2", "\\omega_{n}"])("%s", (latex) => {
    expect(seedEngines(latex)).toEqual(parserNames(latex));
  });
});

describe("the backup's names part (G394)", () => {
  const read = (parts: Record<string, unknown>) => async (k: string) => (k in parts ? (stamp(parts[k]) as { "@n62": number; value: unknown }) : undefined);
  const file = (value: unknown): unknown => ({ "n62-backup": 1, dataVersion: 8, made: "", parts: { names: stamp(value) } });

  it("a backup made now has the part and restores it", async () => {
    const pairs: NamePair[] = [{ display: "rate", engine: "rate" }, { display: "ΔT", engine: "DeltaT" }];
    const b = await makeBackup(read({ names: pairs, view: "home" }), new Date(0));
    expect(b.parts["names"]?.value).toEqual(pairs);
    expect(checked(b).parts["names"]).toEqual(pairs);
  });

  it("the old fixture (no part) restores through the seed: names null, seeded at the next start", () => {
    expect(checked(fixture()).parts["names"]).toBeNull();
  });

  it("a file made now without the part (unticked, the AI format's keys alone) leaves the registry as it is", async () => {
    expect(checked(await makeBackup(read({ view: "home" }), new Date(0))).parts).not.toHaveProperty("names");
    // a record read lazily (Solve's, the unit view's) keeps its old stamp in a file made now: the envelope decides
    const lazy = { "n62-backup": 1, dataVersion: 8, made: "", parts: { view: stamp("home"), "app.solve": stamp({ slots: {} }, 7) } };
    expect(checked(lazy).parts).not.toHaveProperty("names");
    expect(checked({ ...lazy, dataVersion: 7 }).parts["names"]).toBeNull();
  });

  it.each([
    ["a duplicate display", [{ display: "ΔT", engine: "DeltaT" }, { display: "ΔT", engine: "DeltaT_" }], "display"],
    ["a duplicate engine name", [{ display: "ΔT", engine: "DeltaT" }, { display: "δT", engine: "DeltaT" }], "engine"],
    ["a non-ASCII engine name", [{ display: "ΔT", engine: "ΔT" }], "ascii"],
    ["an engine name pas…", [{ display: "ΔT", engine: "pasT" }], "ours"],
    ["a display outside the grammar", [{ display: "2x", engine: "x2" }], "grammar"],
    ["an alias of no plain pair", [{ display: "ΔT", engine: "DeltaT", alias: true }], "alias"],
    ["a field the record has not got", [{ display: "rate", engine: "rate", kind: "var" }], "shape"],
  ])("refuses %s as the backup's names part", (_, value, why) => {
    expect(namesRefusal(value)).toBe(why);
    const r = checkBackup(bytes(file(value)));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.part).toBe("names");
    expect(!r.ok && r.message).toBe(`${partName("names")}: holds data this version cannot read`);
  });

  /** n displays spelled differently (Δ1 Delta1, …). */
  const greek = (n: number): NamePair[] => Array.from({ length: n }, (_, k) => ({ display: `Δ${k + 1}`, engine: `Delta${k + 1}` }));

  it("refuses more than 1,000 pairs spelled differently with the cap's words", () => {
    expect(namesOk(greek(MAX_SPELLED))).toBe(true);
    expect(namesRefusal(greek(MAX_SPELLED + 1))).toBe("cap");
    const r = checkBackup(bytes(file(greek(MAX_SPELLED + 1))));
    expect(!r.ok && r.message).toBe(`${partName("names")}: holds more than 1,000 names spelled differently from their letters`);
  });

  it("the cap: a seed of 1,200 old plain names passes the validator and its backup restores; the 1,001st Greek display is refused", async () => {
    const defs = Array.from({ length: 1200 }, (_, k) => ({ name: `v${k + 1}` }));
    const pairs = seedNames({ defs }, free);
    expect(pairs).toHaveLength(1200);
    expect(namesOk(pairs)).toBe(true);
    expect(checked(await makeBackup(read({ names: pairs }), new Date(0))).parts["names"]).toEqual(pairs);
    const table = new NameTable([...pairs, ...greek(MAX_SPELLED)]);
    expect(allocate("Δx", { table, stored: [], ours: () => false }, () => true)).toEqual({ refused: { key: "parse.nameCap", name: "Δx" } });
    // the seed leaves a Greek group past the cap out, never aliased or renamed
    const rows = [...greek(MAX_SPELLED + 1)].map((p) => ({ latex: `\\operatorname{\\Delta ${p.engine.slice(5)}}` }));
    expect(seedNames({ history: { home: rows } }, free).filter((p) => p.display !== p.engine)).toHaveLength(MAX_SPELLED);
  });
});

/** An in-memory store (JSON copies, as IndexedDB keeps them). */
function memKv(init: Record<string, unknown>): Kv & { data: Map<string, string> } {
  const data = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    data,
    get: async <T>(k: string) => (data.has(k) ? (JSON.parse(data.get(k) as string) as T) : undefined),
    set: async (k: string, v: unknown) => void data.set(k, JSON.stringify(v)),
  };
}

describe("the start (G394)", () => {
  it("seeds once from the old records and rewrites nothing else, byte for byte", async () => {
    const old = oldData();
    const kv = memKv(old);
    const before = new Map(kv.data);
    await store.start(kv, async (ns) => free(ns));
    expect([...kv.data.keys()].sort()).toEqual([...before.keys(), "names"].sort());
    for (const [k, v] of before) expect(kv.data.get(k), k).toBe(v);
    expect(sorted(JSON.parse(kv.data.get("names") as string) as NamePair[])).toEqual(sorted(seedNames(old, free)));
    // a second start reads the record: no seed (a stored rate no longer in any row stays)
    kv.data.set("names", JSON.stringify([{ display: "rate", engine: "rate" }]));
    await store.start(kv, async (ns) => free(ns));
    expect(JSON.parse(kv.data.get("names") as string)).toEqual([{ display: "rate", engine: "rate" }]);
    // R1001f1: the history's rows' pairs are held for the page (ΔT, T_1); nothing else old data reaches (defs, entry)
    expect(store.table.byDisplay.get("ΔT")).toBe("DeltaT");
    expect(store.table.byDisplay.get("T_1")).toBe("T_1");
    for (const n of ["beam_w", "gain", "βd"]) expect(store.table.byDisplay.has(n), n).toBe(false);
  });

  it("a null record (a restored backup made before the registry) is seeded", async () => {
    const kv = memKv({ names: null, history: { home: [{ latex: "\\operatorname{\\Delta T}" }] } });
    await store.start(kv, async (ns) => free(ns));
    expect(JSON.parse(kv.data.get("names") as string)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  });

  it("after a store row by key text, the display joins the registry (ΔT on DeltaT) and is kept", async () => {
    const kv = memKv({ names: [] });
    await store.start(kv, async (ns) => free(ns));
    await store.noteRow("5\\blacktriangleright\\operatorname{\\Delta T}", [{ name: "DeltaT", kind: "var", preview: "5", view: "home", time: 1 }]);
    expect(JSON.parse(kv.data.get("names") as string)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    expect(displayOf("DeltaT")).toBe("ΔT");
  });

  it("the re-check: a stored pair whose engine name Giac no longer holds free is drawn ⚠ in Vars and refused on read", async () => {
    const kv = memKv({ names: [{ display: "rate", engine: "rate" }, { display: "gain", engine: "gain" }, { display: "ΔT", engine: "DeltaT" }] });
    const home = vi.fn(async () => ({ ok: false, display: "the engine ran it" }));
    const session = { kv, settings: { digits: 12, angle: "rad", format: "std" }, calc: { home, cas: home, ready: async () => undefined } as unknown as Calc } as unknown as Session;
    await startNames(session); // the session's start (no engine here: every name free), which hands the rows' check over
    expect(ownedNote("rate")).toBeUndefined();
    await store.start(kv, async (ns) => ns.map((n) => n !== "rate" && n !== "DeltaT")); // Giac took rate and DeltaT (simulated)
    expect(ownedNote("rate")).toBe("⚠ rate is now Giac's own name");
    // a Greek pair's note names its display, as Vars and Find draw it, never the engine name
    expect(ownedNote("DeltaT")).toBe("⚠ ΔT is now Giac's own name");
    expect(liveItem({ name: "DeltaT", kind: "var", preview: "5", view: "home", time: 1 }).desc).toBe("⚠ ΔT is now Giac's own name");
    expect(ownedNote("gain")).toBeUndefined();
    expect(liveItem({ name: "rate", kind: "var", preview: "5", view: "home", time: 1 }).desc).toBe("⚠ rate is now Giac's own name");
    expect(liveItem({ name: "gain", kind: "var", preview: "2", view: "home", time: 1 }).desc).toBe("2");
    const live = { id: 1, view: "home", latex: "", status: "pending", resultLatex: "", text: "", approximate: false, startedAt: 0 } as HistoryItem;
    await runJob(session, live, "home", "rate*2");
    expect(live.status).toBe("error");
    expect(live.text).toBe("⚠ rate is now Giac's own name");
    expect(home).not.toHaveBeenCalled();
    // the names come from Giac's tree of words (giacPrint.ts): a string's word and a number's exponent are no names
    for (const giac of ['string("rate")', "1e5+2"]) {
      const row = { ...live, status: "pending", text: "" } as HistoryItem;
      await runJob(session, row, "home", giac);
      expect(row.text, giac).toBe("the engine ran it");
    }
    expect(home).toHaveBeenCalledTimes(2);
    setOwned(new Map());
  });

  it("a row's Greek group whose engine name Giac holds (βd: betad) is refused on read from then on; a stored one after a relaunch too", async () => {
    setOwned(new Map());
    const kv = memKv({ names: [] });
    await store.start(kv, async (ns) => free(ns));
    await store.noteRow("\\operatorname{\\beta d}\\left(1,2,0.5\\right)", []);
    expect(store.table.byEngine.get("betad")).toBe("βd");
    expect(ownedNote("betad")).toBe("⚠ βd is now Giac's own name");
    // R1001: a row that only reads it keeps no pair: the relaunch has none to refuse
    await store.start(kv, async (ns) => free(ns));
    expect(ownedNote("betad")).toBeUndefined();
    // a store keeps it: the relaunch's re-check says the same
    await store.commit([{ display: "βd", engine: "betad" }]);
    await store.start(kv, async (ns) => free(ns));
    expect(ownedNote("betad")).toBe("⚠ βd is now Giac's own name");
    setOwned(new Map());
  });

  it("the read refusal is the Calc port's: Solve, the Function app, its table and the unit view are refused too", async () => {
    setReadRefusal(Promise.resolve(refusal));
    setOwned(new Map([["rate", "⚠ rate is now Giac's own name"]]));
    const called = vi.fn(async () => {
      throw new Error("sent to the engine");
    });
    const engine = { solve: called, analyze: called, table: called, home: called, cas: called, units: called } as unknown as MathEngine;
    const calc = new EngineCalc(engine, { findIndex: async () => [] });
    const s = { digits: 12, angle: "rad", format: "std" } as const;
    const note = "⚠ rate is now Giac's own name";
    expect(await calc.solve({ kind: "equations", equations: ["rate*x-(10)"], unknowns: ["x"], guesses: ["1"] }, s)).toMatchObject({ ok: false, info: [{ code: "note", args: { text: note } }] });
    expect(await calc.analyze({ kind: "root", f: "rate*x-1", x0: "0" }, s)).toMatchObject({ ok: false, info: [{ code: "note", args: { text: note } }] });
    expect((await calc.table({ fns: ["rate*x"], xs: ["0", "1"] }, s)).flat().map((c) => c.display)).toEqual([note, note]);
    expect(await calc.units({ formula: "rate*2", slots: [] }, s)).toEqual({ error: "owned", note });
    expect(await calc.home("rate+1", s)).toMatchObject({ ok: false, display: note });
    expect(await calc.cas("rate+1", s)).toMatchObject({ ok: false, text: note });
    expect(called).not.toHaveBeenCalled();
    // Memory's Delete of the name is the way out of the note, never refused
    await expect(calc.home("purge(rate)", s)).rejects.toThrow();
    expect(called).toHaveBeenCalledTimes(1);
    setReadRefusal(Promise.resolve(undefined));
    setOwned(new Map());
  });

  it("the Calc port's allocate: a candidate Giac holds is skipped, the free test asked once for all of them", async () => {
    const kv = memKv({ names: [] });
    const free = vi.fn(async (ns: readonly string[]) => ns.map((n) => n !== "DeltaT")); // Giac holds DeltaT (simulated)
    await store.start(kv, free);
    free.mockClear();
    expect(await new FakeCalc().allocate("ΔT")).toEqual({ pair: { display: "ΔT", engine: "DeltaT_" }, fresh: true });
    expect(free).toHaveBeenCalledTimes(1);
    const asked = free.mock.calls[0]![0];
    expect(asked).toHaveLength(64);
    expect(asked.slice(0, 3)).toEqual(["DeltaT", "DeltaT_", "DeltaT__"]);
  });
});
