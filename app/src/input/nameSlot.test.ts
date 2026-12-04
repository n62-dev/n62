// SPDX-License-Identifier: GPL-3.0-or-later
// R315: in the unit view a stored name with a unit (G371) reads as a result chip: a slot after its first appearance,
// filled with its unit, its σ carried as one input (R115), and its slot id after every number and \res slot of the line
// (sofia's review of the formula-units plan, finding 1: a row's slots are kept by id). Expected values: derived.
import { describe, expect, it } from "vitest";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { nameKey, type Chip } from "./chips.ts";
import { nameChips } from "./nameChips.ts";
import { slotFormula, unitRequest } from "./unitFormula.ts";
import type { UnitSlot } from "../units/types.ts";

const N: UnitSlot = { tokens: [{ unit: "N" }] };
const F: Chip = { value: "F", exact: false, reliableDigits: 12, unit: { text: "N", dim: "kg1m1s-2", slot: N }, unc: "0.7" };
const chips = { [nameKey("F")]: F };
const giac = (latex: string, c = chips): string => latexToGiacInfo(slotFormula(latex, false, c).latex, { units: true, chips: c }).giac;

describe("slotFormula with a stored name that holds a unit (R315)", () => {
  it("F alone: one slot after it, named by the name's chip", () => {
    expect(slotFormula("F", false, chips)).toEqual({ latex: "F\\placeholder[u1]{}", slots: ["u1"], chips: { u1: "name:F" } });
  });
  it("2·F·3: u1 after the 2, u2 after the 3, u3 after F (the ids); the slots in written order", () => {
    const f = slotFormula("2\\cdot F\\cdot3", false, chips);
    expect(f.latex).toBe("2\\placeholder[u1]{}\\cdot F\\placeholder[u3]{}\\cdot3\\placeholder[u2]{}");
    expect(f.slots).toEqual(["u1", "u3", "u2"]);
    expect(f.chips).toEqual({ u3: "name:F" });
  });
  it("a \\res slot keeps its written id among the numbers; the name's comes after both", () => {
    const f = slotFormula("F\\times\\res{3}{42}\\times2", false, chips);
    expect(f.latex).toBe("F\\placeholder[u3]{}\\times\\res{3}{42}\\placeholder[u1]{}\\times2\\placeholder[u2]{}");
    expect(f.chips).toEqual({ u3: "name:F", u1: "res:3" });
  });
  it("F + F: one slot, after the first F; both read one input and the one slot", () => {
    const f = slotFormula("F+F", false, chips);
    expect(f.latex).toBe("F\\placeholder[u1]{}+F");
    expect(f.slots).toEqual(["u1"]);
    expect(giac("F+F")).toBe("pasupm((F),(7/10^1),pasn_F)*pasu1+pasupm((F),(7/10^1),pasn_F)*pasu1");
  });
  it("two names: their ids in the order they first appear, after the numbers'", () => {
    const two = { ...chips, [nameKey("A")]: { value: "A", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } } };
    const f = slotFormula("A\\cdot F\\div2\\cdot A", false, two);
    expect(f.latex).toBe("A\\placeholder[u2]{}\\cdot F\\placeholder[u3]{}\\div2\\placeholder[u1]{}\\cdot A");
    expect(latexToGiacInfo(f.latex, { units: true, chips: two }).units?.slots).toEqual(["u2", "u3", "u1"]);
  });
  it("a subscript, a Greek letter and a stored name of several letters are names too", () => {
    const more: Record<string, Chip> = Object.fromEntries(["F_1", "beta_", "rate"].map((n) => [nameKey(n), { ...F, value: n }]));
    expect(slotFormula("F_{1}", false, more).latex).toBe("F_{1}\\placeholder[u1]{}");
    expect(slotFormula("\\beta\\cdot2", false, more).latex).toBe("\\beta\\placeholder[u2]{}\\cdot2\\placeholder[u1]{}");
    expect(slotFormula("\\operatorname{rate}", false, more).latex).toBe("\\operatorname{rate}\\placeholder[u1]{}");
    expect(latexToGiacInfo(slotFormula("F_{1}\\cdot\\operatorname{rate}", false, more).latex, { units: true, chips: more, userValues: new Set(["rate"]) }).giac).toBe(
      "(pasupm((F_1),(7/10^1),pasn_F_1)*pasu1)*(pasupm((rate),(7/10^1),pasn_rate)*pasu2)",
    );
  });
  it("F's value is the name itself, its σ an input of key pasn_F; an exact name with no σ is the name alone", () => {
    expect(giac("F")).toBe("pasupm((F),(7/10^1),pasn_F)*pasu1");
    const exact = { [nameKey("F")]: { value: "F", exact: true, unit: F.unit } };
    expect(giac("F\\div0.002", exact)).toBe("(F)*pasu1/(0.002*pasu2)"); // (pasu<i>: the parser's order; F's prompt is u2)
    expect(latexToGiacInfo(slotFormula("F\\div0.002", false, exact).latex, { units: true, chips: exact }).units?.slots).toEqual(["u2", "u1"]);
  });
  it("the request: F's slot, filled with its unit, is F's in the request's slots", () => {
    const f = slotFormula("2\\cdot F\\cdot3", false, chips);
    const m: UnitSlot = { tokens: [{ unit: "m" }] };
    const s: UnitSlot = { tokens: [{ unit: "s" }] };
    const req = unitRequest(f, (id) => ({ u1: m, u2: s, u3: N })[id], chips);
    expect(req.slots).toEqual([m, N, s]); // pasu1 the 2's, pasu2 F's, pasu3 the 3's (the parser's order)
  });
  it("a row from before (F\\cdot2 with {u1: m}): u1 stays the 2's, F's slot is u2", () => {
    expect(slotFormula("F\\cdot2", false, chips)).toEqual({ latex: "F\\placeholder[u2]{}\\cdot2\\placeholder[u1]{}", slots: ["u2", "u1"], chips: { u2: "name:F" } });
  });
});

describe("nameChips (R315): the stored names with a unit, as chips", () => {
  const slot = { tokens: [{ unit: "N" }] };
  it("a variable with a checked unit; its σ when nonzero; exact without facts", () => {
    const t = nameChips([
      { name: "F", kind: "var", preview: "686.7", view: "home", time: 0, facts: { exact: false, reliableDigits: 12, uncSigma: "0.7", uncDigits: 4 }, unit: { text: "N", dim: "kg1m1s-2", slot } },
      { name: "A", kind: "var", preview: "5", view: "home", time: 0, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } },
      { name: "B", kind: "var", preview: "5", view: "home", time: 0 },
      { name: "C", kind: "var", preview: "5", view: "home", time: 0, unit: { text: "", dim: "?", slot } },
      { name: "f", kind: "fn", preview: "x", view: "home", time: 0, unit: { text: "N", dim: "kg1m1s-2", slot } },
      { name: "Z", kind: "var", preview: "5", view: "home", time: 0, facts: { exact: false, reliableDigits: 12, uncSigma: "0" }, unit: { text: "N", dim: "kg1m1s-2", slot } },
    ]);
    expect(Object.keys(t)).toEqual(["name:F", "name:A", "name:Z"]);
    expect(t["name:F"]).toMatchObject({ value: "F", exact: false, unc: "0.7", unit: { text: "N" } });
    expect(t["name:A"]).toEqual({ value: "A", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } });
    expect(t["name:Z"]?.unc).toBeUndefined();
  });
});
