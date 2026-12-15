// SPDX-License-Identifier: GPL-3.0-or-later
// R346: a unit slot after each name, placed by the parser. slotFormula's names are exactly the free names the parser's units
// mode reports (one rule: a call's name, a bound name and a name met only in an exponent take none); number and \res slots
// keep u1…uN, the names' slots take the ids after them; the request says `letters`, `slotted` and `lone`. Expected values:
// derived (the package's list, sofia's review findings 1, 10, 14, 19 and 20).
import { describe, expect, it } from "vitest";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { parseLatexInfo } from "./parse.ts";
import { nameKey } from "./chip-giac.ts";
import type { Chip } from "./chips.ts";
import { filledLatex, slotFormula, unitRequest } from "./unitFormula.ts";
import { currentNames } from "../engine/nameRegistry.ts";
import type { UnitSlot } from "../units/types.ts";

const m: UnitSlot = { tokens: [{ unit: "m" }] };
const s: UnitSlot = { tokens: [{ unit: "s" }] };
const kg: UnitSlot = { tokens: [{ unit: "kg" }] };
/** The names the parser's units mode reports for `latex` (the line with no slot), and where. */
const reported = (latex: string, values?: ReadonlySet<string>) =>
  parseLatexInfo(latex, { units: true, registry: currentNames(), ...(values ? { userValues: values } : {}) }).units?.names;

describe("R346: the parser decides which names take a slot", () => {
  it.each([
    ["x2+x", ["x"], "x\\placeholder[u1]{}2+x"],
    ["f\\left(x\\right)", ["x"], "f\\left(x\\placeholder[u1]{}\\right)"],
    ["x\\left(2+3\\right)", ["x"], "x\\placeholder[u3]{}\\left(2\\placeholder[u1]{}+3\\placeholder[u2]{}\\right)"],
    ["2^{x}\\cdot x", ["x"], "\\left(2\\placeholder[u1]{}\\right)^{x}\\cdot x\\placeholder[u2]{}"], // (R981: the 2 and its slot in brackets)
    ["\\int_0^1 x\\,dx", [], "\\int_0^1 x\\,dx"],
    ["\\sum_{k=1}^{n}k", [], "\\sum_{k=1}^{n}k"],
    ["\\Delta T", ["Delta", "T"], "\\Delta\\placeholder[u1]{} T\\placeholder[u2]{}"],
    ["T_{1}", ["T_1"], "T_{1}\\placeholder[u1]{}"],
    ["\\operatorname{rate}", ["rate"], "\\operatorname{rate}\\placeholder[u1]{}"],
    ["m\\cdot c\\cdot\\operatorname{\\Delta T}", ["m", "c", "DeltaT"], "m\\placeholder[u1]{}\\cdot c\\placeholder[u2]{}\\cdot\\operatorname{\\Delta T}\\placeholder[u3]{}"],
    ["m\\cdot c\\cdot T", ["m", "c", "T"], "m\\placeholder[u1]{}\\cdot c\\placeholder[u2]{}\\cdot T\\placeholder[u3]{}"],
    ["x^{2}+x", ["x"], "\\left(x\\placeholder[u1]{}\\right)^{2}+x"], // (R981f2: x's power with its slot)
    ["2x", ["x"], "2\\placeholder[u1]{}x\\placeholder[u2]{}"],
  ] as const)("%s: slotFormula's names are the parser's free names, each slot right after its name", (line, names, latex) => {
    const f = slotFormula(line, false);
    expect(f.latex).toBe(latex);
    expect(f.names ?? []).toEqual(names);
    expect(reported(line)?.map((n) => n.name)).toEqual(names);
    // the slotted formula read again: every name's slot is the one right after it
    const again = reported(f.latex) ?? [];
    expect(again.map((n) => n.name)).toEqual(names);
    for (const n of again) expect(n.slot).toMatch(/^u\d+$/);
  });
  it("a stored \\operatorname{dT} (a value, no unit) is a name too: one slot", () => {
    const f = slotFormula("\\operatorname{dT}\\cdot2", false);
    expect(f.latex).toBe("\\operatorname{dT}\\placeholder[u2]{}\\cdot2\\placeholder[u1]{}");
    expect(reported("\\operatorname{dT}\\cdot2", new Set(["dT"]))?.map((n) => n.name)).toEqual(["dT"]);
  });
  it("Δ and T typed apart are a product of two names; \\operatorname{\\Delta T} is one name, its engine name from the registry", () => {
    expect(latexToGiacInfo(slotFormula("\\Delta T", false).latex, { units: true }).giac).toBe("(Delta*pasu1)*(T*pasu2)");
    const one = slotFormula("m\\cdot c\\cdot\\operatorname{\\Delta T}", false);
    expect(one.slots).toHaveLength(3);
    expect(one.displays).toEqual({ DeltaT: "ΔT" });
  });
  it("a bound name takes no slot, a free one beside it does: ∫'s x, ∑'s k, d/dx's x, |ₓ₌₃'s x", () => {
    expect(slotFormula("a\\int_0^1 x\\,dx", false).names).toEqual(["a"]);
    expect(slotFormula("x\\cdot\\int_0^1 x\\,dx", false).latex).toBe("x\\placeholder[u1]{}\\cdot\\int_0^1 x\\,dx");
    expect(latexToGiacInfo(slotFormula("x\\cdot\\int_0^1 x\\,dx", false).latex, { units: true }).giac).toBe("(x*pasu1)*integrate(x,x,0,1)");
    expect(slotFormula("\\frac{d}{dx}x^{2}", false).names).toBeUndefined();
    expect(slotFormula("\\left.x^2\\right|_{x=3}", false).names).toBeUndefined();
  });
});

/** R346's lines (the package's list and the bound names), and R346f1's evaluate-at line with a free name after x=. */
const LINES = ["x2+x", "f\\left(x\\right)", "x\\left(2+3\\right)", "2^{x}\\cdot x", "\\int_0^1 x\\,dx", "\\sum_{k=1}^{n}k", "\\Delta T", "T_{1}",
  "\\operatorname{rate}", "\\operatorname{dT}\\cdot2", "m\\cdot c\\cdot\\operatorname{\\Delta T}", "m\\cdot c\\cdot T", "x^{2}+x", "2x", "a\\int_0^1 x\\,dx",
  "x\\cdot\\int_0^1 x\\,dx", "\\frac{d}{dx}x^{2}", "\\left.x^2\\right|_{x=3}", "\\left.x^{2}\\right|_{x=a}", "a\\cdot\\lim_{x\\to a}x"];

describe("R346f1: each prompt where the parser said", () => {
  it.each(LINES)("%s: the slot formula read again has each reported name's prompt right after it", (line) => {
    const f = slotFormula(line, false);
    const again = reported(f.latex) ?? [];
    expect(again.map((n) => n.name)).toEqual(reported(line)?.map((n) => n.name));
    for (const n of again) expect(f.latex.slice(n.at)).toMatch(new RegExp(`^\\\\placeholder\\[${n.slot ?? "none"}\\]\\{\\}`));
  });
  it("\\left.x^{2}\\right|_{x=a}: a after x= is read in the subscript, as ∫'s bounds are: no names, and the line evaluates", () => {
    const line = "\\left.x^{2}\\right|_{x=a}";
    expect(reported(line)).toEqual([]);
    const f = slotFormula(line, false);
    expect(f).toEqual({ latex: line, slots: [] });
    expect(unitRequest(f, () => undefined, {}).formula).toBe(latexToGiacInfo(line).giac);
  });
  it("2\\tfrac{x}{3}: x inside the mixed number the scan copies whole gets no slot, never one moved after it; the request names it free", () => {
    const line = "2\\tfrac{x}{3}";
    expect(reported(line)?.map((n) => n.name)).toEqual(["x"]);
    const f = slotFormula(line, false);
    expect(f).toEqual({ latex: "2\\tfrac{x}{3}\\placeholder[u1]{}", slots: ["u1"] });
    expect(unitRequest(f, (id) => ({ u1: m })[id], {})).toMatchObject({ letters: true, slotted: [], slots: [m] });
  });
  it("a\\cdot\\lim_{x\\to a}x: the a in the limit's target reads a's slot too, never limit(x,x,a) beside a*pasu1", () => {
    const line = "a\\cdot\\lim_{x\\to a}x";
    const f = slotFormula(line, false);
    expect(f.latex).toBe("a\\placeholder[u1]{}\\cdot\\lim_{x\\to a}x");
    expect(unitRequest(f, (id) => ({ u1: m })[id], {}).formula).toBe("(a*pasu1)*limit(x,x,a*pasu1)");
    // controls: a number, a direction and a lone target keep their requests
    expect(latexToGiacInfo("\\lim_{x\\to a^{+}}x", { units: true }).giac).toBe("limit(x,x,a,1)");
    expect(latexToGiacInfo("\\lim_{x\\to2}x").giac).toBe("limit(x,x,2)");
    expect(latexToGiacInfo("\\lim_{x\\to-\\infty}x").giac).toBe("limit(x,x,-inf)");
  });
});

describe("R346: the ids and the factors", () => {
  it("2x: u1 after the 2, u2 after x", () => {
    const f = slotFormula("2x", false);
    expect(f.slots).toEqual(["u1", "u2"]);
    expect(latexToGiacInfo(f.latex, { units: true }).giac).toBe("(2*pasu1)*(x*pasu2)");
  });
  it("x²+x: one slot before the power, and both x read x*pasu1", () => {
    expect(latexToGiacInfo(slotFormula("x^{2}+x", false).latex, { units: true }).giac).toBe("(x*pasu1)^2+x*pasu1");
  });
  it("2^x·x: the slot on the x outside the power, which the x in it reads too", () => {
    expect(latexToGiacInfo(slotFormula("2^{x}\\cdot x", false).latex, { units: true }).giac).toBe("(2*pasu1)^(x*pasu2)*(x*pasu2)");
  });
});

describe("R346: old ids", () => {
  it("digits right after a letter keep today's rule: x2's 2 has no number slot, x's slot goes before it", () => {
    expect(slotFormula("x2", false)).toEqual({ latex: "x\\placeholder[u1]{}2", slots: ["u1"], names: ["x"] });
    expect(slotFormula("\\frac{x2}{3}", false).latex).toBe("\\frac{x\\placeholder[u2]{}2}{3\\placeholder[u1]{}}");
    expect(slotFormula("A\\cdot2", false).latex).toBe("A\\placeholder[u2]{}\\cdot2\\placeholder[u1]{}");
  });
  it("control: a row of \\frac{x2}{3} saved with {u1: s} restores s on the 3", () => {
    const f = slotFormula("\\frac{x2}{3}", false);
    expect(filledLatex(f, (id) => id === "u1")).toBe("\\frac{x2}{3\\placeholder[u1]{}}");
    expect(unitRequest(f, (id) => ({ u1: s })[id], {})).toMatchObject({ formula: "x*2/(3*pasu1)", slots: [s] });
  });
  it("control (R292's row A·2, {u1: m}; its fixture is not on phase-1 yet): m stays on the 2", () => {
    expect(unitRequest(slotFormula("A\\cdot2", false), (id) => ({ u1: m })[id], {})).toMatchObject({ formula: "A*(2*pasu1)", slots: [m] });
  });
});

describe("R346: the request", () => {
  it("letters: true with a name slot, filled or not (finding 14); slotted names the filled ones", () => {
    const f = slotFormula("m\\cdot c\\cdot T", false);
    expect(unitRequest(f, () => undefined, {})).toMatchObject({ letters: true });
    expect(unitRequest(f, () => undefined, {}).slotted).toEqual([]);
    const r = unitRequest(f, (id) => ({ u1: kg, u3: s })[id], {});
    expect(r).toMatchObject({ formula: "((m*pasu1)*c)*(T*pasu2)", letters: true, slotted: ["m", "T"], slots: [kg, s] });
    expect(r.lone).toBeUndefined();
  });
  it("lone: k when the whole line is one name and its slot", () => {
    const f = slotFormula("T", false);
    expect(unitRequest(f, (id) => ({ u1: s })[id], {})).toMatchObject({ formula: "T*pasu1", letters: true, slotted: ["T"], lone: 0 });
    expect(unitRequest(slotFormula("2T", false), (id) => ({ u2: s })[id], {}).lone).toBeUndefined();
    expect(unitRequest(slotFormula("-T", false), (id) => ({ u1: s })[id], {}).lone).toBeUndefined();
  });
  it("a line with no name sends no letters (control)", () => {
    expect(unitRequest(slotFormula("2", false), (id) => ({ u1: m })[id], {}).letters).toBeUndefined();
  });
  it("R315: a stored name with a unit keeps its chip and its key in `names`; a free letter is not among them", () => {
    const N: UnitSlot = { tokens: [{ unit: "N" }] };
    const F: Chip = { value: "F", exact: true, unit: { text: "N", dim: "kg1m1s-2", slot: N } };
    const chips = { [nameKey("F")]: F };
    const f = slotFormula("F\\cdot x", false, chips);
    expect(f).toMatchObject({ latex: "F\\placeholder[u1]{}\\cdot x\\placeholder[u2]{}", chips: { u1: "name:F" }, names: ["F", "x"] });
    expect(unitRequest(f, (id) => ({ u1: N, u2: m })[id], chips)).toMatchObject({ formula: "((F)*pasu1)*(x*pasu2)", names: ["F"], slotted: ["F", "x"] });
  });
});
