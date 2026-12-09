// SPDX-License-Identifier: GPL-3.0-or-later
// R346 fix round 2: a picked unit row's slots by today's ids (input/unitFormula.ts rowIds). A row saved under R315 gave a slot
// only to a name stored with a unit (slotNames[k] at u(N+k+1)); R346 gives every free name one, so the view reads such a
// row's units by name, never onto another name's slot (C·Q saved as {u1: A} would draw A after C and Eval A²).
import { describe, expect, it } from "vitest";
import type { IndexItem } from "../find/types.ts";
import type { ChipTable } from "../input/chips.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { rowIds } from "../input/unitFormula.ts";
import { slotCatalogue } from "./slot.ts";
import { UnitView, type ViewHost } from "./view.ts";

const unit = (id: string, si: string, dim: string): IndexItem =>
  ({ id: `unit:${id}`, kind: "unit", names: [id], title: id, tier: 0, insert: `\\unit{${id}}{\\mathrm{${id}}}`, si, dim }) as unknown as IndexItem;
const CAT = slotCatalogue([unit("A", "1", "A1"), unit("m", "1", "m1"), unit("s", "1", "s1")]);
const HOST: ViewHost = {
  write: () => {},
  evaluate: () => new Promise(() => {}),
  find: () => {},
  format: () => ({ format: "STD", digits: 12 }),
  alternatives: () => Promise.resolve([]),
  remember: () => Promise.resolve(),
  dead: () => {},
  changed: () => {},
};
const A = { tokens: [{ unit: "A" }] };
const M = { tokens: [{ unit: "m" }] };
const S = { tokens: [{ unit: "s" }] };

/** A picked row as history holds it, and the view opened on it, seeded as units/open.ts seeds it. */
const row = (latex: string, units: Record<string, unknown>): HistoryItem => ({ id: 1, view: "home", latex, status: "done", units }) as unknown as HistoryItem;
const open = (latex: string, chips: ChipTable, item: HistoryItem): UnitView => new UnitView(CAT, latex, chips, HOST, rowIds(item.units, latex, chips));

describe("R346 fix round 2: a row saved under R315 keeps its units on its names", () => {
  it("C·Q, Q stored with A, saved as {u1: A} and slotNames [Q]: A on Q's slot (u2), C's slot (u1) empty", () => {
    const chips: ChipTable = { "name:Q": { value: "Q", exact: true } };
    const view = open("C\\cdot Q", chips, row("C\\cdot Q", { slots: { u1: A }, slotNames: ["Q"] }));
    expect(view.formula.names).toEqual(["C", "Q"]);
    expect(view.model("u1")?.empty).toBe(true);
    expect(view.filled()).toEqual({ u2: A });
  });
  it("a number's slot and the end slot keep their ids; a name the line no longer slots drops its unit", () => {
    const units = { slots: { u1: M, u2: A, end: S }, slotNames: ["Q"] };
    expect(rowIds(units, "2\\cdot Q", { "name:Q": { value: "Q", exact: true } })).toEqual({ u1: M, u2: A, end: S });
    expect(rowIds(units, "2", {})).toEqual({ u1: M, end: S });
  });
  it("a row written from R346 on (its request's letters) keeps its ids as saved", () => {
    const view = open("C\\cdot Q", {}, row("C\\cdot Q", { slots: { u1: A }, letters: true }));
    expect(view.filled()).toEqual({ u1: A });
  });
  it("control: R292's A·2 saved with {u1: m} restores m on the 2", () => {
    const view = open("A\\cdot2", {}, row("A\\cdot2", { slots: { u1: M, end: S } }));
    expect(view.formula.latex).toBe("A\\placeholder[u2]{}\\cdot2\\placeholder[u1]{}\\to\\placeholder[end]{}");
    expect(view.filled()).toEqual({ u1: M, end: S });
  });
});
