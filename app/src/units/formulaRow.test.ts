// SPDX-License-Identifier: GPL-3.0-or-later
// R347: the unit view draws G387's formula result, and its Home row never leaves without its units (sofia's review of the
// formula-units plan, findings 2, 6 and 15). The view runs on a fake ViewHost whose evaluate gives the FormulaResult G387
// returns for m·v²/2 with m in g and v in km/h (`m*v^2/25920` J: 10⁻³·(1/3.6)²/2 = 1/25920); the letters take their slots
// as R315's stored names with a unit do (R346 gives every letter one). The rest is the real session, row, clipboard and
// Copy as Python code. Expected values: derived (the factor above; the texts are the package's).
import { rowIds } from "../input/unitFormula.ts";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { IndexItem } from "../find/types.ts";
import { nameKey } from "../input/chip-giac.ts";
import type { Chip } from "../input/chips.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import { fakeKv } from "../state/fakeKv.ts";
import type { Kv } from "../state/storage.ts";
import { sessionLine } from "../state/sessionLine.ts";
import { ClipActions } from "../clipboard/actions.svelte.ts";
import type { ClipboardPort } from "../clipboard/port.ts";
import { translateRows, type PyRow } from "../clipboard/python.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import { en } from "../i18n/en.ts";
import { alternatives, type AltSource } from "./alternatives.ts";
import { factorTable } from "./factors.ts";
import { slotText } from "./build.ts";
import type { FormulaShown } from "./formulaShown.ts";
import { loadDraw } from "../state/drawFront.ts";
import { dropLeft, keptBoxes } from "./kept.ts";
import { putRow } from "./row.ts";
import { formulaRow } from "./formulaShown.ts";
import { isFormulaRow } from "./formulaRow.ts";
import { renderNumeric } from "../state/displayMode.ts";
import { slotCatalogue } from "./slot.ts";
import { unitTools } from "./tools.ts";
import type { FormulaResult, Quantity, UnitError, UnitRequest, UnitSlot } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";
import type { AngleUnit } from "../calc/port.ts";

const item = (kind: string, id: string, x: Record<string, string>): IndexItem =>
  ({ id: `${kind}:${id}`, kind, names: [id], title: id, tier: 0, insert: `\\unit{${id}}{\\mathrm{${id}}}`, ...x }) as unknown as IndexItem;
const ITEMS = [
  item("unit", "g", { dim: "kg1", si: "1/1000" }),
  item("unit", "kg", { dim: "kg1", si: "1" }),
  item("unit", "km", { dim: "m1", si: "1000" }),
  item("unit", "h", { dim: "s1", si: "3600" }),
  item("unit", "s", { dim: "s1", si: "1" }),
  item("unit", "m", { dim: "m1", si: "1" }),
  item("unit", "J", { dim: "kg1m2s-2", si: "1" }),
  item("unit", "cal", { dim: "kg1m2s-2", si: "4184/1000" }),
];
const CAT = slotCatalogue(ITEMS);
const TABLE = factorTable(ITEMS);
const G: UnitSlot = { tokens: [{ unit: "g" }] };
const KMH: UnitSlot = { tokens: [{ unit: "km" }, { unit: "h" }], per: 1 };
const J: UnitSlot = { tokens: [{ unit: "J" }] };
const CAL: UnitSlot = { tokens: [{ unit: "cal" }] };
const named = (n: string, text: string, dim: string, slot: UnitSlot): Chip => ({ value: n, exact: true, unit: { text, dim, slot } });
/** m and v stored with a unit (R315): each takes a slot after it, filled with its unit. */
const CHIPS = { [nameKey("m")]: named("m", "g", "kg1", G), [nameKey("v")]: named("v", "km/h", "m1s-1", KMH) };
const LINE = "m\\cdot v^{2}\\div2";

/** G387's answer for m·v²/2, m in g, v in km/h. */
const F: FormulaResult = { expression: "m*v^2/25920", dimension: "kg1m2s-2", dimensionText: "M·L²·T⁻²", unit: "J", shownSlot: J, exact: true, free: [], ms: 1 };
const KEY = "m in g, v in km/h";

/** A host whose evaluate gives `answer` (a FormulaResult) and whose row is the real alternatives() with cal as the unit
 *  tapped last for the dimension. */
function fakeHost(answer: (req: UnitRequest) => FormulaResult | Quantity | UnitError, angle: AngleUnit = "deg") {
  const requests: UnitRequest[] = [];
  const results: [FormulaResult | Quantity, string | undefined][] = [];
  const sources: AltSource[] = [];
  const host: ViewHost = {
    write: () => {},
    evaluate: (req) => (requests.push(req), Promise.resolve(answer(req))),
    find: () => {},
    format: () => ({ format: "STD", digits: 12 }),
    alternatives: (q, req) => (sources.push(q), Promise.resolve(alternatives(q, { table: TABLE, pad: [{ key: "E", legs: [{ unit: "J" }] }], user: [], req, target: CAL }))),
    remember: () => Promise.resolve(),
    dead: () => {},
    changed: () => {},
    result: (q, key) => void results.push([q, key]),
    angle: () => angle,
    slotText: (slot) => slotText(slot, TABLE),
  };
  return { host, requests, results, sources };
}

async function shownFor(f: FormulaResult, line = LINE, chips: Record<string, Chip> = CHIPS, angle: AngleUnit = "deg") {
  const h = fakeHost(() => f, angle);
  const view = new UnitView(CAT, line, chips, h.host);
  view.start();
  await view.evaluate();
  return { view, h, s: view.shown as FormulaShown };
}

describe("the unit view's formula result (R347)", () => {
  it("draws the formula, the unit J set apart, the dimension and the key line", async () => {
    const { s } = await shownFor(F);
    expect(s.kind).toBe("formula");
    expect(s.latex).toBe("m\\cdot v^2/25920");
    expect(s.latex).toContain("m\\cdot v^2/25920");
    expect(s.text).toBe("m*v^2/25920");
    expect(s.unit).toBe("J");
    expect(s.dim).toBe("M·L²·T⁻²");
    expect(s.key).toBe(KEY);
  });

  it("the mark: = when exact, ≈ otherwise; R1005: a free name (its slot empty) gets no note, a constant's σ keeps its own", async () => {
    expect((await shownFor(F)).s).toMatchObject({ mark: "=", markText: "=", notes: [] });
    const one = (await shownFor({ ...F, exact: false, free: ["k"] })).s;
    expect(one).toMatchObject({ mark: "≈", notes: [] });
    expect((await shownFor({ ...F, free: ["k", "beta_"] })).s.notes).toEqual([]);
    expect((await shownFor({ ...F, exact: false, free: ["k"], sigmaConsts: ["G"] })).s.notes).toEqual(["G's σ needs values"]);
  });

  it("the row of other units: SI and the unit tapped last, no SI with a prefix; a tap sets the end slot and asks again", async () => {
    const { view, h, s } = await shownFor(F);
    expect(h.sources[0]?.siPrefixed).toBe("");
    expect(s.alts.map((a) => [a.kind, a.text])).toEqual([["target", "cal"]]); // (J is shown: SI is left out as the unit shown)
    const { s: kj } = await shownFor({ ...F, unit: "kJ", shownSlot: { tokens: [{ prefix: "k", unit: "J" }] } });
    expect(kj.alts.map((a) => a.kind)).toEqual(["si", "target"]);
    expect(kj.alts.some((a) => a.kind === "siPrefixed")).toBe(false);
    await view.pick(0);
    expect(h.requests).toHaveLength(2);
    expect(h.requests[1]?.end).toEqual(CAL);
    expect(view.shown.kind).toBe("formula");
  });

  it("its Home row is made with its key", async () => {
    const { h } = await shownFor(F);
    expect(h.results).toEqual([[F, KEY]]);
  });

  it("Tools › the number into Home and Store are disabled with \"needs a number\"", async () => {
    const { s } = await shownFor(F);
    const acts = { end() {}, alt() {}, alts() {}, home() {}, store() {}, storeRefused: () => undefined };
    const tools = unitTools(s, acts);
    expect(tools.find((t) => t.id === "number")).toEqual({ id: "number", reason: "needs a number" });
    expect(tools.find((t) => t.id === "store")?.run).toBeUndefined();
  });
});

const session = async (kv: Kv): Promise<Session> => {
  await loadDraw(); // (R965: the rows are drawn once the draw chunk is in; the history's read waits for it)
  const s = new Session(new FakeCalc(), kv);
  await s.restoreHistory();
  return s;
};
const SLOTS = { u2: G, u3: KMH };
const row = (f: FormulaResult = F, key = KEY, angle: AngleUnit = "deg") =>
  formulaRow({ line: LINE, chips: CHIPS, key, slots: SLOTS, input: "m\\,\\mathrm{g}\\cdot v\\,\\mathrm{km/h}^{2}\\div2", digits: 12, job: { angle, formula: "m*pasu2*(v*pasu3)^2/2" } }, f);

describe("the formula row in Home (R347)", () => {
  beforeEach(dropLeft);

  it("draws the request and the formula with its unit and key; its text and Copy as shown are the same", async () => {
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, row());
    const it = s.home[0] as HistoryItem;
    expect(it.latex).toBe(LINE);
    expect(it.full).toBeUndefined();
    expect(it.units?.chip).toBeUndefined();
    expect(s.display(it, true).text).toBe("m*v^2/25920 J (m in g, v in km/h)");
    expect(s.display(it).latex).toContain("m\\cdot v^2/25920");
    expect(s.display(it).latex).toContain("m in g, v in km/h");
    let clip = "";
    const port: ClipboardPort = { writeText: async (t) => ((clip = t), true), readText: async () => clip, share: async () => "failed" };
    const c = new ClipActions(s, { app: null, showsEntry: true } as unknown as AppShell, {} as EntryController, { insert() {} }, port);
    await c.copyShown(it);
    expect(clip).toBe("m*v^2/25920 J (m in g, v in km/h)");
  });

  it("a tap (or Enter on its pick) puts the request line back with its slots, never the formula", async () => {
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, row());
    const it = s.home[0] as HistoryItem;
    const calls: string[] = [];
    const entry = {
      value: "",
      get empty() { return this.value === ""; },
      set(latex: string, chips: Record<string, Chip>) { calls.push("set"); this.value = latex; expect(chips).toEqual(CHIPS); },
      insert() { calls.push("insert"); },
      insertResult() { calls.push("insertResult"); },
      insertRecalled() { calls.push("insertRecalled"); },
    };
    const c = new ClipActions(s, { app: null, showsEntry: true } as unknown as AppShell, entry as unknown as EntryController, { insert() {} });
    c.insertResult(it);
    expect(calls).toEqual(["set"]);
    expect(entry.value).toBe(LINE);
    expect(keptBoxes()).toEqual({ latex: LINE, slots: SLOTS }); // the units key opens on them (units/view.ts)
    // R346 fix round 2: the row, read back, carries `letters`, so the units key on it keeps its ids (no R315 remap)
    expect(it.units?.letters).toBe(true);
    expect(rowIds(it.units, LINE, CHIPS)).toEqual(SLOTS);
    // text on the line: the request at the caret, as a lit input's Enter
    c.insertResult(it);
    expect(calls).toEqual(["set", "insertRecalled"]);
  });

  it("Ans right after a formula row is refused, and never falls back to the older row", async () => {
    const s = await session(fakeKv([], { cloneReads: true }));
    s.home.push({ id: s.newId(), view: "home", latex: "5", status: "done", resultLatex: "5", text: "5", approximate: false, full: "5", fullExact: true, startedAt: 0 });
    putRow(s, row());
    expect(s.lastChip()).toBeUndefined();
    await s.submit("\\ans+1");
    const last = s.home.at(-1) as HistoryItem;
    expect(last.status).toBe("error");
    expect(last.text).toBe("The last result is a formula: no value");
    expect(en["error.ansFormula"]).toBe(last.text);
  });

  it("Copy as Python: not translated (a formula with letters), and binds nothing", async () => {
    const s = await session(fakeKv([], { cloneReads: true }));
    putRow(s, row());
    const line = JSON.parse(sessionLine(s.home[0] as HistoryItem, { t: new Date(0), app: "0.1.0" }) ?? "null") as PyRow;
    const py = translateRows([line], { app: "0.1.0" });
    expect(py).toContain("# n62 NOT TRANSLATED (a formula with letters): ");
    expect(py).not.toMatch(/^_1\w* = /m);
  });
});

describe("a formula row and the angle mode (R347, finding 6)", () => {
  const SIN_DEG: FormulaResult = { expression: "sin(pi*t/180)", dimension: "", dimensionText: "1", unit: "", exact: true, free: ["t"], trig: true, ms: 1 };
  const SIN_RAD: FormulaResult = { ...SIN_DEG, expression: "sin(t)" };

  it("made in DEG from sin(t): sin(π·t/180), the same after a switch to RAD and after a relaunch", async () => {
    const { s: shown } = await shownFor(SIN_DEG, "\\sin(t)", {}, "deg");
    expect(shown.latex).toContain("\\pi");
    expect(shown.latex).toContain("180");
    expect(shown.key).toBe("");
    const kv = fakeKv([], { cloneReads: true });
    const s = await session(kv);
    putRow(s, formulaRow({ line: "\\sin(t)", chips: {}, key: shown.key, slots: {}, input: "\\sin(t)", digits: 12, job: { angle: "deg", formula: "sin(t)" } }, SIN_DEG));
    const drawn = s.display(s.home[0] as HistoryItem);
    expect(drawn.text).toBe("sin(pi*t/180)");
    s.setAngle("rad");
    expect(s.display(s.home[0] as HistoryItem)).toEqual(drawn);
    s.flushHistory();
    const back = await session(kv);
    expect(back.display(back.units[0] as HistoryItem)).toEqual(drawn); // (R1007: read back into Units' list)
  });

  it("made in RAD from sin(t): sin(t), its key says angles in rad, the same after a switch to DEG", async () => {
    const { s: shown } = await shownFor(SIN_RAD, "\\sin(t)", {}, "rad");
    expect(shown.text).toBe("sin(t)");
    expect(shown.key).toBe("angles in rad");
    const s = await session(fakeKv([], { cloneReads: true }));
    s.setAngle("rad");
    putRow(s, formulaRow({ line: "\\sin(t)", chips: {}, key: shown.key, slots: {}, input: "\\sin(t)", digits: 12, job: { angle: "rad", formula: "sin(t)" } }, SIN_RAD));
    const drawn = s.display(s.home[0] as HistoryItem);
    expect(drawn.text).toBe("sin(t) (angles in rad)");
    s.setAngle("deg");
    expect(s.display(s.home[0] as HistoryItem)).toEqual(drawn);
  });

  it("a formula with no sin, cos or tan has no angle key in RAD", async () => {
    expect((await shownFor(F, LINE, CHIPS, "rad")).s.key).toBe(KEY);
  });

  it("the key reads the result's trig (the bridge's heads, evaluate.ts formulaOf), never Giac's print", async () => {
    // (fix round 2, P20) a print that calls sin with no trig from the bridge says nothing of angles; trig with no sin in the print does
    expect((await shownFor({ ...SIN_RAD, trig: undefined }, "\\sin(t)", {}, "rad")).s.key).toBe("");
    expect((await shownFor({ ...F, trig: true }, LINE, CHIPS, "rad")).s.key).toBe(`${KEY}, angles in rad`);
  });
});

describe("one rule for a formula row (R347 fix round 2)", () => {
  beforeEach(dropLeft);
  const formula = (): Omit<HistoryItem, "id"> => row();
  /** A unit row with its chip and no value: no formula row (its chip is Ans). */
  const chipped = (): Omit<HistoryItem, "id"> => {
    const r = row();
    return { ...r, units: { ...r.units!, chip: { value: "5", exact: true } } };
  };
  /** A unit row with its number. */
  const numeric = (): Omit<HistoryItem, "id"> => {
    const r = row();
    return { ...r, text: "5", resultLatex: "5", full: "5", fullExact: true, units: { ...r.units!, chip: { value: "5", exact: true } } };
  };

  for (const [name, make, is] of [["the formula row", formula, true], ["a unit row with its chip", chipped, false], ["a unit row with its number", numeric, false]] as const) {
    it(`${name}: the session, the drawing and the session line give the predicate's answer (${is})`, async () => {
      const s = await session(fakeKv([], { cloneReads: true }));
      putRow(s, make());
      const it = s.home[0] as HistoryItem;
      expect(isFormulaRow(it)).toBe(is);
      // the drawing (displayMode.ts renderPoint): a formula row is drawn as its text
      const drawn = renderNumeric(it, undefined, s.displayContext());
      expect(drawn?.text === it.text && it.value === undefined).toBe(is);
      // the session line (sessionLine.ts), which Copy as Python reads
      const line = JSON.parse(sessionLine(it, { t: new Date(0), app: "0.1.0" }) ?? "null") as PyRow;
      expect(line.formula === true).toBe(is);
      // Ans after it (Session.submit)
      await s.submit("\\ans+1");
      expect((s.home.at(-1) as HistoryItem).text === en["error.ansFormula"]).toBe(is);
    });
  }
});
