// SPDX-License-Identifier: GPL-3.0-or-later
// R348: an equation in the unit view: no end slot (from → Check, a picked row or Tools), and G388's verdict drawn as a result
// whose row has no value, as R347's formula row. The view runs on a fake host whose evaluate gives the UnitCheck G388 returns;
// the rest is the real session, row and clipboard code. Expected values: derived (5 kg · 2 m/s² = 10 N; the words are G388's).
import { beforeEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { ClipActions } from "../clipboard/actions.svelte.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import type { IndexItem } from "../find/types.ts";
import type { Chip } from "../input/chips.ts";
import { slotFormula } from "../input/unitFormula.ts";
import { loadDraw } from "../state/drawFront.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import { dropLeft, keptBoxes } from "./kept.ts";
import { putRow, verdictRow } from "./row.ts";
import { slotCatalogue } from "./slot.ts";
import { unitTools } from "./tools.ts";
import type { UnitCheck, UnitSlot } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";

const item = (kind: string, id: string, x: Record<string, string>): IndexItem =>
  ({ id: `${kind}:${id}`, kind, names: [id], title: id, tier: 0, insert: `\\unit{${id}}{\\mathrm{${id}}}`, ...x }) as unknown as IndexItem;
const CAT = slotCatalogue([item("unit", "N", { dim: "kg1m1s-2", si: "1" }), item("unit", "kg", { dim: "kg1", si: "1" })]);
const N: UnitSlot = { tokens: [{ unit: "N" }] };
const KG: UnitSlot = { tokens: [{ unit: "kg" }] };
const LINE = "10=5\\cdot2";
const WORDS = "Units match: N (values not compared: letters)";
const CHECK: UnitCheck = { kind: "check", dimension: "kg1m1s-2", dimensionText: "M·L·T⁻²", unit: "N", ms: 1 };
const SLOTS = { u1: N, u2: KG };

function fakeHost() {
  const verdicts: UnitCheck[] = [];
  let dead = 0;
  const host: ViewHost = {
    write: () => {},
    evaluate: () => Promise.resolve(CHECK),
    find: () => {},
    format: () => ({ format: "STD", digits: 12 }),
    alternatives: () => Promise.resolve([]),
    remember: () => Promise.resolve(),
    dead: () => void dead++,
    changed: () => {},
    verdict: (c) => void verdicts.push(c),
  };
  return { host, verdicts, dead: () => dead };
}

describe("an equation has no end slot (R348)", () => {
  it("the parser says a line has one top-level =", () => {
    expect(slotFormula(LINE).equation).toBe(true);
    expect(slotFormula("F=m\\cdot a").equation).toBe(true);
    expect(slotFormula("\\left(10=5\\cdot2\\right)").equation).toBe(true);
    expect(slotFormula("m\\cdot a").equation).toBeUndefined();
    expect(slotFormula("10<5").equation).toBeUndefined();
    expect(slotFormula("").equation).toBeUndefined();
  });

  it("no → Check, and none from a seed that has an end slot (a picked row, a kept line) or Tools", () => {
    const h = fakeHost();
    const view = new UnitView(CAT, LINE, {}, h.host, { u1: N, end: N });
    view.start();
    expect(view.canCheck).toBe(false);
    expect(view.checking).toBe(false);
    expect(view.ids).toEqual(["u1", "u2", "u3"]);
    view.setChecking(true);
    view.toEnd();
    expect(view.checking).toBe(false);
    expect(h.dead()).toBe(2);
    const acts = { end() {}, alt() {}, alts() {}, home() {}, store() {}, storeRefused: () => undefined, endRefused: () => view.endRefused };
    expect(unitTools(view.shown, acts).find((t) => t.id === "end")).toEqual({ id: "end", reason: "An equation has no end slot" });
  });

  it("control: a line without = keeps → Check", () => {
    const view = new UnitView(CAT, "5", {}, fakeHost().host);
    expect(view.canCheck).toBe(true);
    expect(view.endRefused).toBeUndefined();
  });
});

describe("the verdict is drawn, with a row (R348)", () => {
  beforeEach(dropLeft);

  it("Eval shows G388's words as a result and hands them to the host", async () => {
    const h = fakeHost();
    const view = new UnitView(CAT, LINE, {}, h.host);
    view.start();
    await view.evaluate();
    expect(view.shown).toEqual({ kind: "verdict", text: WORDS });
    expect(h.verdicts).toEqual([CHECK]);
    const acts = { end() {}, alt() {}, alts() {}, home() {}, store() {}, storeRefused: () => undefined, endRefused: () => view.endRefused };
    expect(unitTools(view.shown, acts).filter((t) => t.run)).toEqual([]);
  });

  const session = async (): Promise<Session> => {
    await loadDraw();
    const s = new Session(new FakeCalc(), fakeKv([], { cloneReads: true }));
    await s.restoreHistory();
    return s;
  };
  const row = () => verdictRow({ line: LINE, chips: {}, slots: SLOTS, input: "10\\,\\mathrm{N}=5\\,\\mathrm{kg}\\cdot2", digits: 12 }, CHECK, WORDS);

  it("the row has no chip and no value; its text and Copy as shown are the words", async () => {
    const s = await session();
    putRow(s, row());
    const it = s.home[0] as HistoryItem;
    expect(it.units).toMatchObject({ slots: SLOTS, latex: "", text: "", input: "10\\,\\mathrm{N}=5\\,\\mathrm{kg}\\cdot2" });
    expect(it.units?.chip).toBeUndefined();
    expect(it.full).toBeUndefined();
    expect(s.mark(it)).toBeNull();
    expect(s.display(it, true).text).toBe(WORDS);
    expect(s.display(it).latex).toBe(`\\text{${WORDS}}`);
    let clip = "";
    const port = { writeText: async (t: string) => ((clip = t), true), readText: async () => clip, share: async () => "failed" as const };
    const c = new ClipActions(s, { app: null, showsEntry: true } as unknown as AppShell, {} as EntryController, { insert() {} }, port);
    await c.copy(it);
    expect(clip).toBe(WORDS);
  });

  it("a pick puts the request back with its slots; Ans right after it is refused", async () => {
    const s = await session();
    putRow(s, row());
    const it = s.home[0] as HistoryItem;
    const entry = {
      value: "",
      get empty() { return this.value === ""; },
      set(latex: string, _chips: Record<string, Chip>) { this.value = latex; },
    };
    new ClipActions(s, { app: null, showsEntry: true } as unknown as AppShell, entry as unknown as EntryController, { insert() {} }).insertResult(it);
    expect(entry.value).toBe(LINE);
    expect(keptBoxes()).toEqual({ latex: LINE, slots: SLOTS });
    expect(s.lastChip()).toBeUndefined();
    await s.submit("\\ans+1");
    const last = s.home.at(-1) as HistoryItem;
    expect(last.status).toBe("error");
    expect(last.text).toBe("The last result is a formula: no value");
  });
});
