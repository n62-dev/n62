// SPDX-License-Identifier: GPL-3.0-or-later
// R351: a letter remembers its unit across formulas (`units.letters`, units/letters.ts). The view runs on a fake ViewHost (as
// formulaRow.test.ts) whose `letters` writes the real key into an in-memory store; the next view opens on what it holds, as
// units/open.ts opens it. Expected texts: the package's; G387's answer for m·v²/2 (m in g, v in km/h): derived, as formulaRow.test.ts.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IndexItem } from "../find/types.ts";
import { nameKey } from "../input/chip-giac.ts";
import type { Chip } from "../input/chips.ts";
import { checkBackup, SILENT_PARTS, VALIDATORS } from "../state/backup.ts";
import { fakeKv, type FakeKv } from "../state/fakeKv.ts";
import { fakeIndexedDb } from "../state/fakeIdb.ts";
import { restoreParts } from "../state/restore.ts";
import { idbKv } from "../state/storage.ts";
import { formulaRow, type FormulaShown } from "./formulaShown.ts";
import { slotText } from "./build.ts";
import { factorTable } from "./factors.ts";
import { lettersOk, readLetters, UNIT_LETTERS, writeLetters } from "./letters.ts";
import { slotCatalogue } from "./slot.ts";
import type { FormulaResult, UnitSlot } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";

const item = (id: string, dim: string, si: string, title = id): IndexItem =>
  ({ id: `unit:${id}`, kind: "unit", names: [id], title, tier: 0, insert: `\\unit{${id}}{\\mathrm{${id}}}`, si, dim }) as unknown as IndexItem;
const ITEMS = [item("g", "kg1", "1/1000", "gram"), item("kg", "kg1", "1", "kilogram"), item("km", "m1", "1000"), item("h", "s1", "3600"), item("m", "m1", "1"), item("J", "kg1m2s-2", "1")];
const CAT = slotCatalogue(ITEMS);
const TABLE = factorTable(ITEMS);
const G: UnitSlot = { tokens: [{ unit: "g" }] };
const KG: UnitSlot = { tokens: [{ unit: "kg" }] };
const M: UnitSlot = { tokens: [{ unit: "m" }] };
const KMH: UnitSlot = { tokens: [{ unit: "km" }, { unit: "h" }], per: 1 };
const F: FormulaResult = { expression: "m*v^2/25920", dimension: "kg1m2s-2", dimensionText: "M·L²·T⁻²", unit: "J", shownSlot: { tokens: [{ unit: "J" }] }, exact: true, free: [], ms: 1 };

/** A host whose evaluate answers F, whose `letters` writes `units.letters` into `kv` (as units/open.ts), and that keeps the rows' keys. */
function host(kv: FakeKv, values: readonly string[] = []) {
  const keys: (string | undefined)[] = [];
  const writes: Promise<void>[] = [];
  const h: ViewHost = {
    write: () => {},
    evaluate: () => Promise.resolve(F),
    find: () => {},
    format: () => ({ format: "STD", digits: 12 }),
    alternatives: () => Promise.resolve([]),
    remember: () => Promise.resolve(),
    dead: () => {},
    changed: () => {},
    result: (_q, key) => void keys.push(key),
    angle: () => "deg",
    slotText: (slot) => slotText(slot, TABLE),
    values: () => new Set(values),
    letters: (slots) => void writes.push(writeLetters(kv, slots)),
  };
  return { h, keys, settled: () => Promise.all(writes) };
}

/** A view opened as units/open.ts opens it: the letters read from the store first. */
const open = async (kv: FakeKv, line: string, opts: { chips?: Record<string, Chip>; seed?: Record<string, UnitSlot>; values?: string[] } = {}) => {
  const x = host(kv, opts.values);
  const view = new UnitView(CAT, line, opts.chips ?? {}, x.h, opts.seed, await readLetters(kv));
  view.start();
  return { view, ...x };
};
/** The slot id of name `n` in the view's formula. */
const idOf = (view: UnitView, n: string): string => {
  const names = view.formula.names ?? [];
  return `u${view.formula.slots.length - names.length + names.indexOf(n) + 1}`;
};
/** Fill the slot of `n` with `slot` (a pad press per token, as the units/pad.ts emits them). */
const fill = (view: UnitView, n: string, slot: UnitSlot): void => {
  view.goTo(idOf(view, n));
  if (!view.model(idOf(view, n))?.empty) view.clear(); // (Clear on an empty slot empties every slot)
  for (const t of slot.tokens) view.apply({ do: "unit", id: t.unit });
  expect(view.model(idOf(view, n))?.slot.tokens.map((t) => t.unit)).toEqual(slot.tokens.map((t) => t.unit));
};
/** m·v²/2 with m in g and v in km/h, evaluated: the store then remembers both. */
async function firstFormula(kv: FakeKv): Promise<void> {
  const { view, settled } = await open(kv, "m\\cdot v^{2}\\div2", { seed: { u2: G, u3: KMH } });
  expect(view.formula.names).toEqual(["m", "v"]);
  await view.evaluate();
  await settled();
}

describe("R351: a letter remembers its unit across formulas", () => {
  it("after m·v²/2 (m in g, v in km/h), m·c·h opens with g in m's slot, read \"m: gram (last used)\"; h's slot is empty", async () => {
    const kv = fakeKv();
    await firstFormula(kv);
    expect(kv.data.get(UNIT_LETTERS)).toEqual({ m: G, v: KMH });
    const { view } = await open(kv, "m\\cdot c\\cdot h");
    expect(view.model(idOf(view, "m"))?.slot).toEqual(G);
    expect(view.model(idOf(view, "h"))?.empty).toBe(true);
    view.goTo(idOf(view, "m"));
    expect(view.reading.text).toBe("m: gram (last used)");
    expect(view.lastUsed(idOf(view, "m"))).toBe(true);
    view.goTo(idOf(view, "h"));
    expect(view.reading.text).toBe("h: no unit");
  });

  it("the key line marks a remembered unit \"(last used)\", in the panel and in the row; a unit given here is not marked", async () => {
    const kv = fakeKv();
    await firstFormula(kv);
    const { view, keys } = await open(kv, "m\\cdot v\\cdot h");
    fill(view, "h", { tokens: [{ unit: "h" }] });
    await view.evaluate();
    const key = "m in g (last used), v in km/h (last used), h in h";
    expect((view.shown as FormulaShown).key).toBe(key);
    expect(keys).toEqual([key]);
    // the row keeps the key it was made with (units/formulaShown.ts formulaRow)
    const row = formulaRow({ line: view.line, chips: {}, key, slots: view.filled(), input: view.drawn(), digits: 12, job: { angle: "deg", formula: "m*v*h" } }, F);
    expect(JSON.stringify(row)).toContain(key);
  });

  it("changing m's slot to kg ends the mark, and evaluating remembers kg", async () => {
    const kv = fakeKv();
    await firstFormula(kv);
    const { view, settled } = await open(kv, "m\\cdot h");
    fill(view, "m", KG);
    expect(view.lastUsed(idOf(view, "m"))).toBe(false);
    expect(view.reading.text).toBe("m: kilogram");
    await view.evaluate();
    await settled();
    expect(kv.data.get(UNIT_LETTERS)).toEqual({ m: KG, v: KMH });
    expect((await open(kv, "m\\cdot2")).view.model("u2")?.slot).toEqual(KG);
  });

  it("a picked row's own slots win over the remembered ones, and a name stored with a unit (R315) wins over both", async () => {
    const kv = fakeKv();
    await firstFormula(kv);
    const picked = await open(kv, "m\\cdot v", { seed: { u1: KG } });
    expect(picked.view.model("u1")?.slot).toEqual(KG);
    expect(picked.view.lastUsed("u1")).toBe(false);
    expect(picked.view.model("u2")?.slot).toEqual(KMH); // (the row has no slot for v: the remembered one)
    const stored: Chip = { value: "m", exact: true, unit: { text: "m", dim: "m1", slot: M } };
    const s = await open(kv, "m\\cdot v", { chips: { [nameKey("m")]: stored } });
    expect(s.view.model("u1")?.slot).toEqual(M);
    expect(s.view.lastUsed("u1")).toBe(false);
  });

  it("a name that holds a value is never seeded nor remembered", async () => {
    const kv = fakeKv([[UNIT_LETTERS, { m: G }]]);
    const empty = await open(kv, "m\\cdot v", { values: ["m"] });
    expect(empty.view.model(idOf(empty.view, "m"))?.empty).toBe(true);
    const { view, settled } = await open(kv, "m\\cdot v", { seed: { u1: KG, u2: KMH }, values: ["m"] });
    expect(view.lastUsed("u1")).toBe(false);
    await view.evaluate();
    await settled();
    expect(kv.data.get(UNIT_LETTERS)).toEqual({ m: G, v: KMH });
  });

  it("control: a number's slot never starts filled", async () => {
    const kv = fakeKv([[UNIT_LETTERS, { m: G, u1: G }]]);
    const { view } = await open(kv, "2\\cdot m");
    expect(view.model("u1")?.empty).toBe(true);
    expect(view.model("u2")?.slot).toEqual(G);
  });
});

describe("R351: the key `units.letters`", () => {
  it("read with a bad record gives {} (as readTargets); an entry that is no slot is left out", async () => {
    for (const bad of [null, 3, "m", [G], undefined]) expect(await readLetters(fakeKv(bad === undefined ? [] : [[UNIT_LETTERS, bad]]))).toEqual({});
    expect(await readLetters(fakeKv([[UNIT_LETTERS, { m: G, v: { tokens: [] }, h: "s" }]]))).toEqual({ m: G });
  });
  it("its validator refuses a non-object, and an entry the read would drop; it takes {} and slots", () => {
    for (const bad of [null, 3, "m", [G], { m: "g" }, { m: { tokens: [{ unit: 3 }] } }]) expect(lettersOk(bad), JSON.stringify(bad)).toBe(false);
    expect(lettersOk({})).toBe(true);
    expect(lettersOk({ m: G, v: KMH })).toBe(true);
    expect(VALIDATORS[UNIT_LETTERS]).toBe(lettersOk);
    expect(SILENT_PARTS).toContain(UNIT_LETTERS); // (as units.targets: two devices' last units differ)
  });
  it("control: units.targets keeps its validator", () => {
    expect(VALIDATORS["units.targets"]?.({ L: M })).toBe(true);
    expect(VALIDATORS["units.targets"]?.(null)).toBe(false);
  });
});

describe("R351: an older backup restores with nothing remembered", () => {
  beforeEach(() => {
    const idb = fakeIndexedDb();
    idb.stores.set("kv", new Map());
    vi.stubGlobal("indexedDB", idb.factory);
  });
  afterEach(() => vi.unstubAllGlobals());
  it("backup-2026-11.json (made by the app before the key) holds no units.letters; restored, no letter is remembered", async () => {
    const f = JSON.parse(readFileSync(new URL("../state/fixtures/backup-2026-11.json", import.meta.url), "utf8")) as { parts: Record<string, unknown> };
    expect(Object.keys(f.parts)).not.toContain(UNIT_LETTERS);
    const r = checkBackup(new TextEncoder().encode(JSON.stringify(f)));
    if (!r.ok) throw new Error(r.message);
    expect(Object.keys(r.parts)).not.toContain(UNIT_LETTERS);
    await restoreParts(r.parts, 1);
    expect(await readLetters(idbKv)).toEqual({});
    expect(await idbKv.get("settings")).toMatchObject({ digits: 9 }); // control: the other parts restore as before
  });
});
