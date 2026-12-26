// SPDX-License-Identifier: GPL-3.0-or-later
// G68 (backlog F53, hunt N3): an unknown solved for carries every confirmed digit into the next solve, with its facts.
// G68f1: a known's confirmed digits come from its result's facts, a solve waits for them, and a cancellation is caught
// by a second solve with the knowns moved. Expected values: mpmath at 40 digits (tests/golden/.venv):
// sqrt(2) = 1.41421356237309504880..., sqrt(2)^2 = 2, (sqrt(2) - 1.41421)*10^6 = 3.56237309504880...
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "../../engine/host.ts";
import { defaultHomeSettings } from "../../engine/homeEval.ts";
import { giacAvailable, nodeHost } from "../../engine/nodeGiac.ts";
import type { Calc } from "../../calc/port.ts";
import type { AppHost } from "../types.ts";
import { SolveApp } from "./app.svelte.ts";
import type { IndexItem } from "../../find/types.ts";

/** R521: a hand-made slice of Find's table (the ids, factors and dimension keys of find/factors.yaml). */
const UNIT_ITEMS: IndexItem[] = [
  ["m", "m1"], ["s", "s1"], ["C", "A1s1"], ["V", "A-1kg1m2s-3"], ["F", "A2kg-1m-2s4"], ["kg", "kg1"], ["A", "A1"], ["K", "K1"], ["rad", "rad1"], ["mol", "mol1"],
  ["oC", "K1", "1+5463/20", "°C"], ["oF", "K1", "5/9+45967/180", "°F"],
].map(([id, dim, si = "1", sym = id]) => ({ id: `unit:${id}`, kind: "unit", names: [sym], title: id, si, dim, tier: 0, insert: "" }) as unknown as IndexItem)
  .concat([["c", "1/100"], ["p", "1/1000000000000"], ["k", "1000"], ["m", "1/1000"]].map(([id, si]) => ({ id: `pfx:${id}`, kind: "pfx", names: [id], title: id, si, tier: 0, insert: "" }) as unknown as IndexItem));
const UNIT_INDEX = async (): Promise<readonly IndexItem[]> => UNIT_ITEMS;
const UNIT_SOURCE = { index: UNIT_INDEX, own: [] };

describe.skipIf(!giacAvailable())("G68: Solve's knowns carry every confirmed digit", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = (await nodeHost());
  });
  const make = (): SolveApp => {
    const settings = { ...defaultHomeSettings, digits: 12 };
    const calc = {
      ready: async () => undefined,
      solve: async (req: Parameters<EngineHost["solve"]>[0]) => host.solve(req, settings),
      unknowns: async (eqs: string[]) => host.unknowns(eqs),
    } as unknown as Calc;
    const h = { calc, settings, kv: { get: async () => undefined, set: async () => undefined }, userNames: [], setEntry: () => undefined, copy: () => undefined } as unknown as AppHost;
    return new SolveApp(h);
  };
  it("y = x^2 with x = sqrt(2) known gives 2, and the shifted difference its digits", async () => {
    const app = make();
    app.unknowns = ["x"];
    app.values = { x: "1" };
    app.slots.fromJSON({ latex: ["x^2=2"], on: [true], selected: 0 } as never);
    app.giac = ["x^2=2"];
    app.selected = "x";
    await app.solve();
    // no wait for the full value: the next solve must wait for it itself (F53)
    expect(app.value("x")).toMatch(/^1\.4142135623[67]/);

    for (const [eq, want] of [
      ["y=x^2", "2"],
      ["y=(x-1.41421)*10^6", "3.56237309505"],
    ] as const) {
      app.slots.fromJSON({ latex: [eq], on: [true], selected: 0 } as never);
      app.giac = [eq];
      app.unknowns = ["y", "x"];
      app.values = { ...app.values, y: "0" };
      app.selected = "y";
      await app.solve();
      expect(Number(app.value("y")), eq).toBeCloseTo(Number(want), 10);
      expect(app.value("y"), eq).toMatch(new RegExp(`^${want.slice(0, 11).replace(".", "\\.")}`));
      expect(app.warned["y"], eq).toBe(false);
    }
    expect(app.known("x").facts?.reliableDigits).toBeGreaterThan(20);
  });
  it("a ⚠ root used as a known passes its ⚠ on", async () => {
    const app = make();
    app.unknowns = ["y", "x"];
    app.values = { x: "2", y: "0" };
    app.copies = { x: "2" }; // 5 confirmed digits only
    app.confirmed = { x: 5 };
    app.warned = { x: true };
    app.slots.fromJSON({ latex: ["y=x^2"], on: [true], selected: 0 } as never);
    app.giac = ["y=x^2"];
    app.selected = "y";
    await app.solve();
    expect(app.warned["y"]).toBe(true);
    expect(app.report?.warn).toBe(true);
  });
  it("an exact root (x^2=4 from 1) is a known with every digit: y=sqrt(x) shows ≈ 1.41421356237, no ⚠", async () => {
    const app = make();
    app.unknowns = ["x"];
    app.values = { x: "1" };
    app.slots.fromJSON({ latex: ["x^2=4"], on: [true], selected: 0 } as never);
    app.giac = ["x^2=4"];
    app.selected = "x";
    await app.solve();
    expect(app.value("x")).toBe("2");
    expect(await app.fullOf("x")).toBe("2"); // the copy is there (the race is the first test's), and has no trailing zeros
    app.slots.fromJSON({ latex: ["y=\\sqrt{x}"], on: [true], selected: 0 } as never);
    app.giac = ["y=sqrt(x)"];
    app.unknowns = ["y", "x"];
    app.values = { ...app.values, y: "1" };
    app.selected = "y";
    await app.solve();
    expect(app.value("y")).toBe("1.41421356237");
    expect(app.warned["y"]).toBe(false);
  });
  it("a ⚠ 14 known near sqrt(2): (x-1.41421)*10^6 cancels, so ⚠ with at most 8 digits, each right", async () => {
    const app = make();
    app.unknowns = ["y", "x"];
    app.values = { x: "1.41421356237", y: "0" };
    app.copies = { x: "1.4142135623731" }; // sqrt(2) to its 14 confirmed digits
    app.confirmed = { x: 14 };
    app.warned = { x: true };
    app.slots.fromJSON({ latex: ["y=(x-1.41421)*10^6"], on: [true], selected: 0 } as never);
    app.giac = ["y=(x-1.41421)*10^6"];
    app.selected = "y";
    await app.solve();
    expect(app.warned["y"]).toBe(true);
    const shown = app.value("y");
    const n = shown.replace(/\D/g, "").length;
    expect(n).toBeLessThanOrEqual(8);
    // every shown digit is a digit of the true value 3.5623730950488... (rounded there)
    expect(Number(shown)).toBe(Number((3.5623730950488).toPrecision(n)));
  });
  it("two ⚠ 14 knowns that cancel: y=(x-z)*10^6 is checked with each moved alone, so at most 8 digits", async () => {
    const app = make();
    app.unknowns = ["y", "x", "z"];
    app.values = { x: "1.41422356237", z: "1.41421356237", y: "0" };
    app.copies = { x: "1.4142235623731", z: "1.414213562373" }; // 14 confirmed digits each (z's last is a 0)
    app.confirmed = { x: 14, z: 14 };
    app.warned = { x: true, z: true };
    app.slots.fromJSON({ latex: ["y=(x-z)*10^6"], on: [true], selected: 0 } as never);
    app.giac = ["y=(x-z)*10^6"];
    app.selected = "y";
    await app.solve();
    await app.fullOf("y");
    // by hand: (1.4142235623731 - 1.4142135623730) * 10^6 = 10.0000000001; one unit of x moves y by 10^-7
    expect(app.warned["y"]).toBe(true);
    expect(app.confirmed["y"]).toBeLessThanOrEqual(8);
    expect(app.value("y")).toBe("10");
  });
  it("a copy saved before G68f1 (no confirmed entry) is not an exact known after a reload", async () => {
    const app = make();
    const stored = { slots: { latex: ["y=x"], on: [true], selected: 0 }, values: { x: "1.41421356237", y: "0" }, selected: "y", warned: {}, copies: { x: "1.4142135623730950488" } };
    (app as unknown as { host: AppHost }).host.kv.get = (async () => stored) as never;
    await app.restore();
    expect(app.copies["x"]).toBe("1.41421356237"); // the old full copy is dropped; the shown value stands in
    expect(app.known("x").facts?.reliableDigits).toBe(12); // the shown digits, each confirmed
    stored.copies = { x: "2" };
    (stored as Record<string, unknown>)["confirmed"] = { x: "exact" };
    stored.values.x = "2";
    await app.restore();
    expect(app.known("x")).toEqual({ name: "x", value: "2" });
  });
});

describe("R502: a Num row's unit in the record", () => {
  const s = { tokens: [{ unit: "s" }] };
  const make = (stored?: unknown) => {
    let written: unknown;
    const kv = { get: async () => stored, set: async (_k: string, v: unknown) => void (written = v) };
    const calc = { ready: async () => undefined, unknowns: async () => [] } as unknown as Calc;
    const h = { calc, settings: { ...defaultHomeSettings, digits: 12 }, kv, userNames: [], setEntry: () => undefined, copy: () => undefined, notice: () => undefined } as unknown as AppHost;
    const app = new SolveApp(h);
    app.unknowns = ["X", "T"];
    app.selected = "T";
    return { app, written: () => written as { units?: unknown; values: Record<string, string> } };
  };
  const set = (app: SolveApp, line: string, unit: { slot: typeof s; text: string } | null) => app.unitRow("num", line)!.set(unit);

  it("keeps units: { T: <slot> } with the value, and reads it back", () => {
    const { app, written } = make();
    set(app, "2", { slot: s, text: "s" });
    app.flush();
    expect(written().units).toEqual({ T: s });
    expect(written().values).toEqual({ T: "2" });
    expect(app.unitRow("num", "")!.slot).toEqual(s);
  });
  it("restores the unit and its text", async () => {
    const { app, written } = make();
    set(app, "2", { slot: s, text: "s" });
    app.flush();
    const again = make(written());
    await again.app.restore();
    expect(again.app.units["T"]).toEqual({ slot: s, text: "s" });
  });
  it("an old record restores with none; a malformed unit is dropped", async () => {
    const slots = { latex: ["X\\cdot T=6"], on: [true], selected: 0 };
    const old = make({ slots, values: { T: "2" }, selected: "T" });
    await old.app.restore();
    expect(old.app.units).toEqual({});
    const bad = make({ slots, values: { T: "2" }, selected: "T", units: { T: { tokens: [] }, X: s }, unitTexts: { T: "s", X: "s" } });
    await bad.app.restore();
    expect(bad.app.units).toEqual({});
  });
  it.each([
    ["per past the tokens", { tokens: [{ unit: "m" }], per: 5 }],
    ["a negative per", { tokens: [{ unit: "m" }], per: -1 }],
    ["a power that is no number", { tokens: [{ unit: "m", power: "x" }] }],
    ["a prefix with braces", { tokens: [{ unit: "m", prefix: "{k}" }] }],
  ])("a damaged slot restores no unit: %s", async (_why, slot) => {
    const slots = { latex: ["X\\cdot T=6"], on: [true], selected: 0 };
    const { app } = make({ slots, values: { T: "2" }, selected: "T", units: { T: slot }, unitTexts: { T: "m" } });
    await app.restore();
    expect(app.units).toEqual({});
  });
  it("only the fields of a slot that are read are kept", async () => {
    const slots = { latex: ["X\\cdot T=6"], on: [true], selected: 0 };
    const { app } = make({ slots, values: { T: "2" }, selected: "T", units: { T: { tokens: [{ unit: "s", junk: 1 }], more: true } }, unitTexts: { T: "s" } });
    await app.restore();
    expect(app.units["T"]).toStrictEqual({ slot: { tokens: [{ unit: "s" }] }, text: "s" });
  });
  it("an empty box removes the unit", () => {
    const { app } = make();
    set(app, "2", { slot: s, text: "s" });
    set(app, "", null);
    expect(app.units).toEqual({});
    expect(app.value("T")).toBe("2");
  });
  it("Clear (☰) of the last equation keeps the value and its unit, after a save and a restore too", async () => {
    const { app, written } = make();
    app.define(0, "X\\cdot T=6");
    set(app, "2", { slot: s, text: "s" });
    app.clearSlot();
    expect(app.values).toEqual({ T: "2" });
    expect(app.units).toEqual({ T: { slot: s, text: "s" } });
    app.flush();
    const again = make(written());
    await again.app.restore();
    expect(again.app.value("T")).toBe("2");
    expect(again.app.units["T"]).toEqual({ slot: s, text: "s" });
  });
  it("Undo on E1 after Clear leaves what was entered since, and T = 2 s", () => {
    const { app } = make();
    app.define(0, "X\\cdot T=6");
    set(app, "2", { slot: s, text: "s" });
    app.clearSlot();
    app.define(1, "A+B=3");
    app.unknowns = ["A", "B"];
    app.selected = "A";
    app.enter("num", "1");
    app.selectSlot(0);
    app.undo("symb");
    expect(app.values).toEqual({ T: "2", A: "1" });
    expect(app.units).toEqual({ T: { slot: s, text: "s" } });
  });
  it("Clear of one of two equations keeps them", () => {
    const { app } = make();
    app.define(0, "X\\cdot T=6");
    app.define(1, "X+T=5");
    set(app, "2", { slot: s, text: "s" });
    app.clearSlot();
    expect(app.units["T"]?.text).toBe("s");
  });
  describe("the unit goes with the value or the value stays", () => {
    const m = { tokens: [{ unit: "m" }] };
    const row = (copied: string[], chips: unknown[]) => {
      const calc = { ready: async () => undefined } as unknown as Calc;
      const h = { calc, settings: { ...defaultHomeSettings, digits: 12 }, kv: { get: async () => undefined, set: async () => undefined }, userNames: [], setEntry: () => undefined, copy: (t: string) => void copied.push(t), toHome: (_s: string, c: unknown) => void chips.push(c) } as unknown as AppHost;
      const app = new SolveApp(h);
      app.unknowns = ["X", "T"];
      app.selected = "X";
      app.values = { X: "3", T: "2" };
      app.copies = { X: "3" };
      app.confirmed = { X: "exact" };
      return app;
    };
    const toHomeRow = (app: SolveApp) => app.menu("num").find((i) => i.id === "tohome")!;
    it("R521: To Home on a solved row with a unit: the chip carries it (R61's ChipUnit); without the unit, a plain chip", async () => {
      const chips: unknown[] = [];
      const app = row([], chips);
      app.unitSource = UNIT_SOURCE;
      app.unitRow("num", "")!.set({ slot: m, text: "m" });
      expect(app.units["X"]?.text).toBe("m");
      expect(toHomeRow(app).disabled).toBe(false);
      await app.toHome("X");
      expect(chips).toEqual([{ value: "3", exact: true, unit: { text: "m", dim: "m1", slot: m } }]);
      app.unitRow("num", "")!.set(null);
      await app.toHome("X");
      expect(chips[1]).toEqual({ value: "3", exact: true });
    });
    it("Copy of a known with a unit writes the unit, as shown too", async () => {
      const copied: string[] = [];
      const app = row(copied, []);
      app.selected = "T";
      app.unitRow("num", "")!.set({ slot: s, text: "s" });
      await app.copyValue("T");
      await app.copyValue("T", true);
      expect(copied).toEqual(["2 s", "2 s"]);
    });
    it("Copy of a solved row with a unit writes the unit (a hold on the row)", async () => {
      const copied: string[] = [];
      const app = row(copied, []);
      app.unitRow("num", "")!.set({ slot: m, text: "m" });
      await app.copyValue("X");
      expect(copied).toEqual(["3 m"]);
    });
  });
  it("there is no box outside Num", () => {
    expect(make().app.unitRow("symb", "2")).toBeUndefined();
  });
});

// R521 (S45 rsu-2): Solve solves with the rows' units, through G500's builder on the real engine. Expected values derived:
// d = v·t = (2 m/s)(3 s) = 6 m = 600 cm; V = Q/C = 3 pC / 1 pF = 3 V; C = Q/V = 1 pF.
describe.skipIf(!giacAvailable())("R521: Solve with the rows' units", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const slot = (unit: string, prefix?: string) => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit }] });
  const MS = { tokens: [{ unit: "m" }, { unit: "s" }], per: 1 };
  const make = (over: Partial<typeof defaultHomeSettings> = {}) => {
    const settings = { ...defaultHomeSettings, digits: 12, ...over };
    const sent: Parameters<EngineHost["solve"]>[0][] = [];
    const copied: string[] = [];
    const chips: unknown[] = [];
    const rows: unknown[] = [];
    const calc = {
      ready: async () => undefined,
      solve: async (req: Parameters<EngineHost["solve"]>[0]) => (sent.push(req), host.solve(req, settings)),
      unknowns: async (eqs: string[]) => host.unknowns(eqs),
      unitDims: async (e: string[], u: string[]) => host.unitDims(e, u),
    } as unknown as Calc;
    const h = {
      calc, settings, kv: { get: async () => undefined, set: async () => undefined }, userNames: [], setEntry: () => undefined, notice: () => undefined,
      copy: (t: string) => void copied.push(t), toHome: (_s: string, c: unknown) => void chips.push(c), appRow: (r: unknown) => void rows.push(r),
    } as unknown as AppHost;
    const app = new SolveApp(h);
    app.unitSource = UNIT_SOURCE;
    return { app, sent, copied, chips, rows };
  };
  /** E1 `latex`, the rows' values and units, `sel` selected. */
  const setUp = (app: SolveApp, latex: string, unknowns: string[], values: Record<string, string>, units: Record<string, { slot: { tokens: { unit: string; prefix?: string }[]; per?: number }; text: string }>, sel: string) => {
    app.slots.fromJSON({ latex: [latex], on: [true], selected: 0 } as never);
    app.unknowns = unknowns;
    app.values = values;
    app.units = units;
    app.selected = sel;
  };

  it("a product: d = v·t with v = 2 m/s, t = 3 s gives d = 6 m; with d's slot cm, d = 600 cm, and 500 typed on it is 500 cm", async () => {
    const { app } = make();
    setUp(app, "d=v\\cdot t", ["d", "v", "t"], { d: "0", v: "2", t: "3" }, { v: { slot: MS, text: "m/s" }, t: { slot: slot("s"), text: "s" } }, "d");
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.value("d")).toBe("6");
    expect(app.units["d"]).toEqual({ slot: slot("m"), text: "m" });
    app.units = { ...app.units, d: { slot: slot("m", "c"), text: "cm" } };
    await app.solve();
    expect(app.value("d")).toBe("600");
    expect(app.units["d"]?.text).toBe("cm");
    app.enter("num", "500");
    expect(app.value("d")).toBe("500");
    expect(app.units["d"]?.text).toBe("cm");
  });

  it("an answer in coherent SI takes the prefix that puts it from 1 to 999: d = v·t with v = 2 m/s, t = 3000 s gives 6 km", async () => {
    const { app } = make();
    setUp(app, "d=v\\cdot t", ["d", "v", "t"], { d: "0", v: "2", t: "3000" }, { v: { slot: MS, text: "m/s" }, t: { slot: slot("s"), text: "s" } }, "d");
    await app.solve();
    expect(app.value("d")).toBe("6");
    expect(app.units["d"]).toEqual({ slot: slot("m", "k"), text: "km" });
  });

  it("an answer in an SI product, which takes no prefix, keeps its unit: v = d/t with d = 600 cm, t = 3 s gives 2 m/s; d from it as a known: 600 cm", async () => {
    const { app, sent, copied, chips, rows } = make();
    setUp(app, "d=v\\cdot t", ["d", "v", "t"], { d: "600", v: "1", t: "3" }, { d: { slot: slot("m", "c"), text: "cm" }, t: { slot: slot("s"), text: "s" } }, "v");
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.value("v")).toBe("2");
    expect(app.units["v"]).toEqual({ slot: MS, text: "m/s" });
    await app.copyValue("v");
    expect(copied).toEqual(["2 m/s"]);
    await app.toHome("v");
    expect(chips).toEqual([expect.objectContaining({ value: "2", unit: { text: "m/s", dim: "m1s-1", slot: MS } })]);
    await expect.poll(() => rows.length).toBe(1);
    expect((rows[0] as { answers: { name: string; unit?: string }[] }).answers.map((a) => [a.name, a.unit])).toEqual([["v", "m/s"]]);
    app.values = { ...app.values, d: "1" };
    app.selected = "d";
    await app.solve();
    expect(sent).toHaveLength(2);
    expect(app.value("d")).toBe("600");
    expect(app.units["d"]?.text).toBe("cm");
  });

  it("an answer whose SI unit has only negative powers is typed and solved again: X = B/A with B = 2, A = 4 m gives 0.5 1/m, twice; then A from X: 4 m", async () => {
    const { app } = make();
    const PER_M = { tokens: [{ unit: "m", power: "-1" }] }; // as the slot model gives 1/m (units/slot.ts): no ÷ place
    setUp(app, "B=X\\cdot A", ["B", "X", "A"], { B: "2", X: "1", A: "4" }, { A: { slot: slot("m"), text: "m" } }, "X");
    for (const _ of [1, 2]) {
      await app.solve();
      expect(app.report?.ok).toBe(true);
      expect(app.value("X")).toBe("0.5");
      expect(app.units["X"]).toEqual({ slot: PER_M, text: "1/m" });
    }
    app.values = { ...app.values, A: "1" };
    app.selected = "A";
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.value("A")).toBe("4");
    expect(app.units["A"]?.text).toBe("m");
  });

  // R521f1: the unit view's rule gives K the typed 1/s (units/build.ts shownOf), whose slot had a ÷ with nothing above it
  it.each([
    ["s", "1/s"],
    ["mol", "1/mol"],
  ])("an answer that takes a typed unit with only negative powers is typed and solved again: K = A+B with 2 and 3 in 1/%s gives 5, twice; then A from K: 2", async (id, text) => {
    const { app } = make();
    const PER = { tokens: [{ unit: id, power: "-1" }] };
    setUp(app, "K=A+B", ["K", "A", "B"], { K: "1", A: "2", B: "3" }, { A: { slot: PER, text }, B: { slot: PER, text } }, "K");
    for (const _ of [1, 2]) {
      await app.solve();
      expect(app.report?.ok, app.report?.lead).toBe(true);
      expect(app.value("K")).toBe("5");
      expect(app.units["K"]).toEqual({ slot: PER, text });
    }
    app.values = { ...app.values, A: "1" };
    app.selected = "A";
    await app.solve();
    expect(app.report?.ok, app.report?.lead).toBe(true);
    expect(app.value("A")).toBe("2");
    expect(app.units["A"]).toEqual({ slot: PER, text });
  });

  it("an answer in 1/s² keeps the power below the ÷: X = B/(T·T) with B = 8, T = 2 s gives 2 1/s², twice", async () => {
    const { app } = make();
    setUp(app, "B=X\\cdot T\\cdot T", ["B", "X", "T"], { B: "8", X: "1", T: "2" }, { T: { slot: slot("s"), text: "s" } }, "X");
    for (const _ of [1, 2]) {
      await app.solve();
      expect(app.report?.ok).toBe(true);
      expect(app.value("X")).toBe("2");
      expect(app.units["X"]).toEqual({ slot: { tokens: [{ unit: "s", power: "-2" }] }, text: "1/s²" });
    }
  });

  it.each(["rad", "deg"] as const)("an answer in rad keeps it: X = W·T with W = 2 rad/s, T = 3 s gives 6 rad (%s mode)", async (angle) => {
    const { app } = make({ angle });
    const RADS = { tokens: [{ unit: "rad" }, { unit: "s" }], per: 1 };
    setUp(app, "X=W\\cdot T", ["X", "W", "T"], { X: "1", W: "2", T: "3" }, { W: { slot: RADS, text: "rad/s" }, T: { slot: slot("s"), text: "s" } }, "X");
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.value("X")).toBe("6");
    expect(app.units["X"]).toEqual({ slot: slot("rad"), text: "rad" });
  });

  it("Q = C·V with C = 1 pF, Q = 3 pC: V = 3 V, no ⚠; then C from V's answer as a known: C = 1 pF, V moved as G68f1 moves it", async () => {
    const { app, sent } = make();
    setUp(app, "Q=C\\cdot V", ["Q", "C", "V"], { Q: "3", C: "1", V: "1" }, { C: { slot: slot("F", "p"), text: "pF" }, Q: { slot: slot("C", "p"), text: "pC" } }, "V");
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.report?.warn).toBe(false);
    expect(app.value("V")).toBe("3");
    expect(app.units["V"]).toEqual({ slot: slot("V"), text: "V" });
    expect(app.warned["V"]).toBe(false);
    await app.fullOf("V");
    const v = app.known("V");
    expect(v.slot).toEqual(slot("V"));
    app.values = { ...app.values, C: "2" };
    app.selected = "C";
    await app.solve();
    expect(app.value("C")).toBe("1");
    expect(app.units["C"]?.text).toBe("pF");
    expect(app.warned["C"]).toBe(false);
    // V went in as its answer, with its facts: the engine moves it by one unit in its last confirmed digit (checkByKnowns)
    const k = sent.at(-1)!.knowns!.find((x) => x.name === "V")!;
    expect(k.value).toBe(v.value);
    expect(k.facts).toEqual(v.facts);
  });

  it.each([
    ["oC", "°C", "26.85"],
    ["oF", "°F", "80.33"],
  ])("an absolute temperature unknown is solved in its row's unit: T = U with U = 300 K, T's slot %s (%s): T = %s", async (unit, text, want) => {
    const { app } = make();
    setUp(app, "T=U", ["T", "U"], { T: "20", U: "300" }, { U: { slot: slot("K"), text: "K" }, T: { slot: slot(unit), text } }, "T");
    await app.solve();
    expect(app.report?.ok).toBe(true);
    expect(app.value("T")).toBe(want); // 300 − 273.15; 300·9/5 − 459.67 (derived)
    expect(app.units["T"]?.text).toBe(text);
  });

  it.each([
    ["X+A=B", { A: "3", B: "5" }, { A: "m", B: "s" }, "Units don't match in E1: L vs T"],
    ["X\\cdot A=X\\cdot B", { A: "2", B: "3" }, { A: "m", B: "m" }, "E1 does not fix the unit of X: give X a unit in its row"],
    ["\\exp\\left(\\frac{X}{A}\\right)=2", { A: "2" }, { A: "m" }, "X sits inside exp(): give X a unit in its row"],
  ])("the refusal of %s on the report line, in G500's words; X stays", async (latex, values, units, words) => {
    const { app, sent } = make();
    const held = Object.fromEntries(Object.entries(units).map(([n, u]) => [n, { slot: slot(u), text: u }]));
    setUp(app, latex, ["X", ...Object.keys(values)], { X: "1", ...values }, held, "X");
    await app.solve();
    expect(app.report?.lead).toBe(words);
    expect(app.report?.ok).toBe(false);
    expect(app.value("X")).toBe("1");
    expect(sent).toEqual([]);
  });

  it("Copy of d = 600 cm gives 600 cm; To Home sends R61's chip of 600 with its unit; the history row keeps each unit text", async () => {
    const { app, copied, chips, rows } = make();
    setUp(app, "d=v\\cdot t", ["d", "v", "t"], { d: "0", v: "2", t: "3" }, { v: { slot: MS, text: "m/s" }, t: { slot: slot("s"), text: "s" }, d: { slot: slot("m", "c"), text: "cm" } }, "d");
    await app.solve();
    await app.copyValue("d");
    expect(copied).toEqual(["600 cm"]);
    await app.toHome("d");
    expect(chips).toEqual([expect.objectContaining({ value: "600", unit: { text: "cm", dim: "m1", slot: slot("m", "c") } })]);
    await expect.poll(() => rows.length).toBe(1);
    const r = rows[0] as { knowns: { name: string; unit?: string }[]; answers: { name: string; unit?: string; chip: { unit?: unknown } }[] };
    expect(r.knowns.map((k) => [k.name, k.unit])).toEqual([["v", "m/s"], ["t", "s"]]);
    expect(r.answers.map((a) => [a.name, a.unit])).toEqual([["d", "cm"]]);
    expect(r.answers[0]!.chip.unit).toEqual({ text: "cm", dim: "m1", slot: slot("m", "c") });
  });

  it("control: a unit on a row the equations do not use leaves the request as today's", async () => {
    const { app, sent } = make();
    setUp(app, "x^2=2", ["x"], { x: "1", Z: "4" }, { Z: { slot: slot("m"), text: "m" } }, "x");
    await app.solve();
    expect(sent).toEqual([{ kind: "equations", equations: ["x^2=2"], unknowns: ["x"], guesses: ["1"], knowns: [] }]);
    expect(app.value("x")).toBe("1.41421356237");
    expect(app.units["x"]).toBeUndefined();
  });

  it("control: Polynomial roots with a unit on a row keeps R502's line until G501", async () => {
    const { app, sent } = make();
    setUp(app, "d=v\\cdot t", ["d", "v", "t"], { d: "0", v: "2", t: "3" }, { v: { slot: MS, text: "m/s" } }, "d");
    await app.polyRoots();
    expect(app.report?.lead).toBe("Units in Solve come with the next step");
    expect(sent).toEqual([]);
  });
});
