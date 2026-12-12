// SPDX-License-Identifier: GPL-3.0-or-later
// R63: a unit-view result as a Home history row (units/row.ts), saved and read back by the session: its chip is R61's
// quantityChip, its number Home's, its slots come back checked. The Quantity is the evaluator's own (real Giac; skipped
// without a build, see nodeGiac.ts) on a hand-made slice of Find's factor table, as units/chip.test.ts.
import { beforeAll, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings } from "../engine/homeEval.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import type { IndexItem } from "../find/types.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import type { Kv } from "../state/storage.ts";
import { buildJob } from "./build.ts";
import { quantityChip } from "./chip.ts";
import { factorTable } from "./factors.ts";
import { unitLatex } from "../input/chipUnit.ts";
import { putRow, rowSlots, unitRow } from "./row.ts";
import { readsAngleOf } from "../state/resultItem.ts";
import { isUnitError, type Quantity, type UnitRequest } from "./types.ts";
import { fakeKv } from "../state/fakeKv.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import { ClipActions } from "../clipboard/actions.svelte.ts";
import { sessionLatex } from "../clipboard/text.ts";
import { loadTidy } from "../state/tidyLoad.ts";
import type { ClipboardPort } from "../clipboard/port.ts";
import type { EntryController } from "../entry/controller.ts";
import { frozenInput } from "../entry/ansForm.ts";
import { drawnInput } from "../state/pickRows.ts";
import { sessionLine } from "../state/sessionLine.ts";
import { translateRows, type PyRow } from "../clipboard/python.ts";

const item = (kind: string, id: string, x: Record<string, string>): IndexItem =>
  ({ id: `${kind}:${id}`, kind, names: [id], title: id, tier: 0, insert: "", ...x }) as unknown as IndexItem;
const TABLE = factorTable([item("unit", "m", { dim: "m1", si: "1" }), item("pfx", "m", { si: "1/1000" })]);
const MM = { tokens: [{ prefix: "m", unit: "m" }] };
const M = { tokens: [{ unit: "m" }] };

const session = async (kv: Kv): Promise<Session> => {
  const s = new Session(new FakeCalc(), kv);
  await s.restoreHistory();
  return s;
};

describe("unitLatex (R63)", () => {
  it("sets the unit apart (smaller, muted, upright) and escapes what text mode would read", () => {
    expect(unitLatex("m")).toBe("\\htmlStyle{color:var(--muted);font-size:smaller}{\\,\\text{m}}");
    expect(unitLatex("%")).toContain("\\text{\\%}");
    expect(unitLatex("a{b}\\c")).toContain("\\text{a\\{b\\}c}");
  });
});

describe.skipIf(!giacAvailable())("the unit row (R63, real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  const units = (req: UnitRequest): Quantity => {
    const job = buildJob(req, TABLE);
    if (isUnitError(job)) throw new Error(JSON.stringify(job));
    const q = host.units(job, defaultHomeSettings);
    if (isUnitError(q)) throw new Error(JSON.stringify(q));
    return q;
  };
  /** t04 with the view: 2π·25 mm shown in m (the m alternative is the end slot). */
  const t04 = (): Quantity => units({ formula: "2*pi*25*pasu1", slots: [MM], end: M });
  const t04row = (q: Quantity) =>
    unitRow({ line: "2\\times\\pi\\times25", chips: {}, q, slots: { u2: MM, end: M }, input: "2\\times\\pi\\times25\\,\\mathrm{mm}\\to\\,\\mathrm{m}", digits: 12 });

  it("t04: Home's number and facts, the request, the summary and R61's chip", () => {
    const q = t04();
    const row = t04row(q);
    expect(row).toMatchObject({ view: "home", status: "done", latex: "2\\times\\pi\\times25", text: "0.157079632679" });
    expect(row.units).toEqual({
      slots: { u2: MM, end: M },
      unit: "m",
      dim: "m1",
      dimText: "L",
      latex: unitLatex("m"),
      text: " m",
      input: "2\\times\\pi\\times25\\,\\mathrm{mm}\\to\\,\\mathrm{m}",
      chip: quantityChip(q),
    });
    expect(row.units?.chip).toMatchObject({ exact: true, unit: { text: "m", dim: "m1", slot: M } });
    expect(row.inexactInput).toBeUndefined();
  });

  it("R915: the row keeps its request's angle; it reads the angle (R265's tag) only when the Giac text holds the degree factor", () => {
    const q = t04();
    const unitRowOf = (formula: string) => unitRow({ line: "", chips: {}, q, slots: {}, input: "", digits: 12, job: { angle: "rad", formula } });
    expect(unitRowOf("sin(pasdeg*30)")).toMatchObject({ angle: "rad", readsAngle: true });
    const plain = unitRowOf("2*pi*25*pasu1");
    expect(plain.angle).toBe("rad");
    expect(plain.readsAngle).toBeUndefined();
    expect(t04row(q).readsAngle).toBeUndefined(); // no job given: neither
  });

  it("R346 fix round 2: a row keeps its request's `letters` (a name slot on the line), the mark that its ids are R346's", () => {
    const q = t04();
    expect(unitRow({ line: "", chips: {}, q, slots: {}, input: "", digits: 12, job: { angle: "rad", formula: "x*pasu1", letters: true } }).units?.letters).toBe(true);
    expect(unitRow({ line: "", chips: {}, q, slots: {}, input: "", digits: 12, job: { angle: "rad", formula: "2*pasu1" } }).units?.letters).toBeUndefined();
  });

  it("R915: a unit row and a line row of the same Giac text get the same tag (one rule, state/resultItem.ts readsAngleOf)", async () => {
    const q = t04();
    for (const formula of ["sin(pasdeg*30)", "2*pi*25*pasu1", "cos(pasdeg*x)+1"]) {
      const s = await session(fakeKv());
      await s.submit("x", formula);
      const unit = unitRow({ line: "", chips: {}, q, slots: {}, input: "", digits: 12, job: { angle: "rad", formula } });
      expect([formula, unit.readsAngle === true]).toEqual([formula, s.home[0]?.readsAngle === true]);
      expect([formula, unit.readsAngle === true]).toEqual([formula, readsAngleOf(formula)]);
    }
  });

  it("is saved with the history and read back: the same chip, the number with its unit, the slots checked", async () => {
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    const q = t04();
    const id = putRow(s, t04row(q));
    expect(putRow(s, t04row(q), id)).toBe(id); // a later result of the same visit takes the row's place
    expect(s.home).toHaveLength(1);
    s.flushHistory();
    const r = await session(kv);
    expect(r.home).toEqual([]); // R1007: read back into Units' list
    const back = r.units[0] as HistoryItem;
    expect(r.chipFor(back)).toEqual(quantityChip(q));
    expect(r.lastChip("units")).toEqual(quantityChip(q)); // Ans after a unit result is the same chip
    expect(r.display(back)).toEqual({ text: "0.157079632679 m", latex: `0.157079632679${unitLatex("m")}` });
    expect(r.mark(back)?.mark).toBe("≈");
    expect(rowSlots(back)).toEqual({ u2: MM, end: M });
  });

  it("t10: never =, σ drawn after the number, the chip keeps σ", async () => {
    const q = units({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [M, M] });
    const row = unitRow({ line: "12.34\\pm0.05\\times3.2\\pm0.1", chips: {}, q, slots: { u1: M, u2: M }, input: "", digits: 12 });
    expect(row.inexactInput).toBe(true);
    expect(row.units?.unc).toMatchObject({ text: "1.2", shown: "39.5 ± 1.2", expanded: "2.5", relative: "3.2", short: "39.5(12)" });
    expect(row.units?.latex).toBe(`\\pm1.2${unitLatex("m²")}`);
    expect(row.units?.text).toBe(" ± 1.2 m²"); // R63f1: Copy as shown and the row's data-text keep σ and the unit
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, row);
    const it = s.home[0] as HistoryItem;
    expect(s.mark(it)?.mark).not.toBe("=");
    // σ = 1.2 (R61's uncDigits, uncDigitsOf: exp 1 − exp 0), as the row worked out from the chip carries it: the digits
    // of 39.488 past σ's first are not confirmed (R40 mutes them from this fact); kept across a relaunch
    expect(it.facts?.uncDigits).toBe(1);
    // R883: σ itself too, as a constant's row has it (R40's muter, σ line and Store read it): sqrt(1548381)/1000
    expect(Number(it.facts?.uncSigma)).toBeCloseTo(1.2443396, 6);
    const kv = fakeKv([], { cloneReads: true });
    const s2 = await session(kv);
    putRow(s2, row);
    s2.flushHistory();
    expect((await session(kv)).units[0]?.facts?.uncDigits).toBe(1); // (R1007: read back into Units' list)
    expect(s.chipFor(it)).toMatchObject({ value: "4936/125", exact: false, unc: "sqrt(1548381)/1000" });
    expect(s.display(it).text).toBe("39.488 ± 1.2 m²");
    s.setDecimalMark("comma");
    expect(s.display(it).latex).toContain("\\pm1{,}2");
    expect(s.display(it).text).toBe("39,488 ± 1,2 m²");
  });

  // R886 (h3 #6): ln(1 ± 0.5)'s σ has the view's ⚠ (G41 singular): the row draws it before σ, keeps the view's reason for
  // its reason line (Session.reason), and the LaTeX export writes it as \triangle
  it("R886: a σ with ⚠ keeps it and its reason in the row; a σ without one keeps neither", async () => {
    await loadTidy(); // the reason line and the σ rule ride in the tidy chunk, as on the screen
    const q = units({ formula: "ln(pasupm(1,0.5))", slots: [] });
    expect(q.unc?.why).toBe("singular");
    const row = unitRow({ line: "\\ln(1\\pm0.5)", chips: {}, q, slots: {}, input: "", digits: 12 });
    expect(row.units?.text).toBe(" ± ⚠0.64");
    expect(row.units?.latex).toBe("\\pm⚠0.64");
    expect(row.units?.why).toBe("the interval reaches a singular point");
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, row);
    const it = s.home[0] as HistoryItem;
    expect(s.display(it).text).toMatch(/ ± ⚠0\.64$/);
    expect(s.reason(it)).toContain("the interval reaches a singular point");
    s.settings.marks = "colour";
    expect(s.reason(it)).toBeNull();
    s.settings.marks = "reason";
    expect(sessionLatex([it], {}, s.displayContext(), "t")).toContain("\\pm\\triangle 0.64");
    const plain = unitRow({ line: "", chips: {}, q: units({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [M, M] }), slots: { u1: M, u2: M }, input: "", digits: 12 });
    expect(plain.units?.text).toBe(" ± 1.2 m²");
    expect(plain.units?.why).toBeUndefined();
    putRow(s, plain);
    expect(s.reason(s.home[1] as HistoryItem)).toBeNull();
  });

  // G273: the row keeps everything of σ but its HomeResult (the strings, the terms, the second-order part), through a JSON
  // round trip, and a row stored before G273 (text and shown only) is still read
  it("t10: the row keeps σ's expanded, relative, short form, terms and second-order part, and no value (G273)", async () => {
    const q = units({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [M, M] });
    const row = unitRow({ line: "", chips: {}, q, slots: { u1: M, u2: M }, input: "", digits: 12 });
    const unc = row.units?.unc;
    expect(unc).toMatchObject({ expanded: "2.5", relative: "3.2", short: "39.5(12)", terms: q.unc?.terms, second: q.unc?.second });
    expect(unc?.terms).toHaveLength(2);
    expect(unc).not.toHaveProperty("value");
    expect(JSON.parse(JSON.stringify(row.units))).toEqual(row.units);
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    putRow(s, row);
    s.flushHistory();
    expect((await session(kv)).units[0]?.units?.unc).toEqual(unc);
  });

  it("a row stored before G273 (σ's text and shown only) is still read", async () => {
    const q = units({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [M, M] });
    const row = unitRow({ line: "", chips: {}, q, slots: { u1: M, u2: M }, input: "", digits: 12 });
    const old = { ...row, units: { ...row.units!, unc: { text: "1.2", shown: "39.5 ± 1.2" } } };
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    putRow(s, old);
    s.flushHistory();
    const back = (await session(kv)).units[0] as HistoryItem;
    expect(back.units?.unc).toEqual({ text: "1.2", shown: "39.5 ± 1.2" });
    expect((await session(kv)).display(back).text).toBe("39.488 ± 1.2 m²");
  });

  // R269: the Copy key and Copy as shown (☰ → Copy as → As shown, which reads Session.display) write the same unit part
  // for t10's row, in point and in comma mode; the real Session and ClipActions, only the clipboard is a fake
  it("t10: Copy and Copy as shown agree on the value, σ and unit (R269)", async () => {
    const q = units({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [M, M] });
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, unitRow({ line: "12.34\\pm0.05\\times3.2\\pm0.1", chips: {}, q, slots: { u1: M, u2: M }, input: "", digits: 12 }));
    const it = s.home[0] as HistoryItem;
    let clip = "";
    const port: ClipboardPort = { writeText: async (t) => ((clip = t), true), readText: async () => clip, share: async () => false };
    const shell = { app: null, showsEntry: true } as unknown as AppShell;
    const c = new ClipActions(s, shell, {} as EntryController, { insert() {} }, port);
    const both = async (): Promise<[string, string]> => {
      await c.copy(it);
      const copied = clip;
      await c.copyShown(it);
      return [copied, clip];
    };
    expect(await both()).toEqual(["39.488 ± 1.2 m²", "39.488 ± 1.2 m²"]);
    s.setDecimalMark("comma");
    expect(await both()).toEqual(["39,488 ± 1,2 m²", "39,488 ± 1,2 m²"]);
  });

  it("a stored row that lost its shape gives no chip and no slots, never a wrong one", async () => {
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    putRow(s, t04row(t04()));
    s.flushHistory();
    const hist = kv.data.get("history") as { home: Record<string, unknown>[] };
    const units = hist.home[0]?.["units"] as Record<string, unknown>;
    units["chip"] = { value: "pi/20", exact: true, unc: "1" }; // exact with a σ: not ours (R61)
    units["slots"] = { u2: { tokens: [{ unit: "m m" }] }, end: "m", x9: M };
    units["text"] = 5; // not a string: the text adds nothing, the drawn unit stays (R63f1)
    const r = await session(kv);
    const back = r.units[0] as HistoryItem;
    expect(r.chipFor(back)).toBeUndefined();
    expect(rowSlots(back)).toBeUndefined();
    expect(r.display(back)).toEqual({ text: "0.157079632679", latex: `0.157079632679${unitLatex("m")}` });
  });

  // R963 (bu-3): Home 5, then Ans×2 with the units key and m (10 m), then 7: the unit row keeps the Ans it read (the snapshot the
  // view's opening took, units/open.ts: Session.ansOf), as a Home row does; derived: Ans was 5. The view's own wiring (from
  // Home and from CAS) is app/test/ansunit.spec.ts.
  it("R963: a unit row that read Ans keeps `\\ansv{5}` after 7 Enter, through the store, and Copy as Python writes 5", async () => {
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    await s.submit("5");
    const src = s.home[0] as HistoryItem;
    const ans = s.ansOf(src, s.chipFor(src)!);
    const q = units({ formula: "5*2*pasu1", slots: [M] }); // Ans×2 with m in its slot (the slot after 2, input/unitFormula.ts)
    putRow(s, unitRow({ line: "\\ans\\times2", chips: {}, q, slots: { u1: M }, input: "\\ans\\times2\\,\\mathrm{m}", digits: 12, ans }));
    await s.submit("7");
    const look = { groupSep: s.settings.groupSep };
    const drawn = (r: HistoryItem): string => frozenInput(drawnInput(r, (i) => s.input(i)), r.ans, look);
    expect(s.home[1]?.ans).toMatchObject({ value: "5", shown: "5", from: src.uid });
    expect(drawn(s.home[1] as HistoryItem)).toBe("\\ansv{5}\\times2\\,\\mathrm{m}");
    s.flushHistory();
    const back = (await session(kv)).units[0] as HistoryItem; // (R1007: Units' list; Home keeps 5 and 7)
    expect(back.ans).toEqual(s.home[1]?.ans);
    expect(drawn(back)).toBe("\\ansv{5}\\times2\\,\\mathrm{m}");
    const rows = [s.home[0], back].map((r) => JSON.parse(sessionLine(r as HistoryItem, { t: new Date(0), app: "0.1.0" }) ?? "null") as PyRow);
    const py = translateRows(rows, { app: "0.1.0" });
    expect(py).not.toContain("NOT TRANSLATED");
    expect(py).toContain("_2 = _1*(2*ureg.m)  # N62: = 10 m");
    // control: Ans read from that unit row is its Quantity (R61's chip, with its unit) in the view; no number to write
    const unitAns = s.ansOf(back, s.chipFor(back)!);
    expect(unitAns.unit).toBeDefined();
    const again = unitRow({ line: "\\ans\\times2", chips: {}, q, slots: { u1: M }, input: "\\ans\\times2\\,\\mathrm{m}", digits: 12, ans: unitAns });
    const line = JSON.parse(sessionLine({ ...again, id: 9, uid: "r9" } as HistoryItem, { t: new Date(0), app: "0.1.0" }) ?? "null") as PyRow;
    expect(line.ans).toBeUndefined();
    expect(translateRows([...rows, line], { app: "0.1.0" })).toContain("# N62 NOT TRANSLATED (Ans: this line does not keep its value)");
  });
});
