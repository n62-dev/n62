// SPDX-License-Identifier: GPL-3.0-or-later
// R583 (F363): a unit's symbol drawn as the symbol, never as qalc's id (`s_ton`, `gal_US`).
import { describe, expect, it } from "vitest";
import { unitLatex } from "../input/chipUnit.ts";
import type { IndexItem } from "../find/types.ts";
import { slotCatalogue, SlotModel } from "./slot.ts";
import { keepSymbols, unitRuns, unitSymbolLatex } from "./symbol.ts";

describe("unitSymbolLatex: the inside of a chip's \\mathrm", () => {
  it("draws the symbols whose suffix is a name as the pad's legends say them", () => {
    expect(unitSymbolLatex("s_ton")).toBe("ton");
    expect(unitSymbolLatex("l_ton")).toBe("l\\ ton");
  });
  it("draws every other base_X as the base with X an upright subscript", () => {
    expect(unitSymbolLatex("gal_US")).toBe("\\mathrm{gal}_{\\mathrm{US}}");
    expect(unitSymbolLatex("cal_th")).toBe("\\mathrm{cal}_{\\mathrm{th}}");
    expect(unitSymbolLatex("oz_t")).toBe("\\mathrm{oz}_{\\mathrm{t}}");
    expect(unitSymbolLatex("fl_oz_UK")).toBe("\\mathrm{fl\\ oz}_{\\mathrm{UK}}");
  });
  it("leaves no \\_ in anything", () => {
    for (const s of ["s_ton", "l_ton", "gal_US", "cal_th", "oz_t", "fl_oz_UK", "kcal_th", "m_e\\cdot c^{2}", "R_☉", "gal\\_US"]) expect(unitSymbolLatex(s), s).not.toContain("\\_");
  });
  it("keeps a plain symbol and a compound's structure", () => {
    for (const s of ["kg", "°C", "N·m", "W\\cdot\\,h", "m^{2}"]) expect(unitSymbolLatex(s)).toBe(s);
    expect(unitSymbolLatex("m_e\\cdot c^{2}")).toBe("\\mathrm{m}_{\\mathrm{e}}\\cdot c^{2}");
  });
});

describe("unitLatex: a unit's text after a number (result, history row)", () => {
  it("draws ton by its name and a variant as a subscript, with no \\_", () => {
    expect(unitLatex("s_ton")).toContain("\\text{ton}");
    expect(unitLatex("l_ton")).toContain("\\text{l ton}");
    expect(unitLatex("gal_US")).toContain("\\text{gal}_{\\text{US}}");
    expect(unitLatex("gal_US/min")).toContain("\\text{gal}_{\\text{US}}\\text{/min}");
    for (const t of ["s_ton", "l_ton", "gal_US", "cal_th", "oz_t", "fl_oz_UK", "gal_US/min"]) expect(unitLatex(t), t).not.toContain("\\_");
  });
  it("leaves a plain unit as it was", () => {
    expect(unitLatex("kg")).toBe("\\htmlStyle{color:var(--muted);font-size:smaller}{\\,\\text{kg}}");
    expect(unitLatex("°C")).toContain("\\text{°C}");
    expect(unitLatex("N·m")).toContain("\\text{N·m}");
    expect(unitLatex("m³/(kg·s²)")).toContain("\\text{m³/(kg·s²)}");
  });
});

describe("unitRuns: a unit's text as the panel and the pad's legends draw it", () => {
  it("splits the variant off as a subscript run, the operators staying as they are", () => {
    expect(unitRuns("gal_US/min")).toEqual([{ t: "gal" }, { t: "US", sub: true }, { t: "/" }, { t: "min" }]);
    expect(unitRuns("s_ton")).toEqual([{ t: "ton" }]);
    expect(unitRuns("kg·m²/s")).toEqual([{ t: "kg" }, { t: "·" }, { t: "m" }, { t: "²/" }, { t: "s" }]);
  });
});

// Audit fix: the variant rule is for Find's symbols only. An own unit's name may hold `_` (`bag_of_rice`, ownRecord.ts goodName)
// and is drawn as typed, in the slot, the result, the history row, the panel and a user cell's legend.
describe("an own unit is drawn as typed", () => {
  const find = (id: string, sym: string): IndexItem => ({ id: `unit:${id}`, kind: "unit", names: [id], title: id, tier: 0, insert: `\\unit{${id}}{\\mathrm{${sym}}}` });
  const own: IndexItem = { id: "unit:@bag_of_rice", kind: "unit", names: ["bag_of_rice"], title: "bag_of_rice", tier: 0, insert: "" };
  it("keeps bag_of_rice whole in the slot, beside Find's s_ton and gal_US", () => {
    const cat = slotCatalogue([find("s_ton", "s_ton"), find("gal_US", "gal_US"), own]);
    const m = new SlotModel(cat, { tokens: [{ unit: "@bag_of_rice" }, { unit: "s_ton" }, { unit: "gal_US" }] });
    expect(m.latex).toContain("\\mathrm{bag\\_of\\_rice}");
    expect(m.latex).not.toContain("\\mathrm{bag\\ of}");
    expect(m.latex).toContain("\\mathrm{ton}");
    expect(m.latex).toContain("\\mathrm{gal}_{\\mathrm{US}}");
  });
  it("keeps it whole in the result, the history row, the panel and a legend (the text paths)", () => {
    slotCatalogue([own]);
    expect(unitRuns("bag_of_rice")).toEqual([{ t: "bag_of_rice" }]);
    expect(unitRuns("bag_of_rice/s")).toEqual([{ t: "bag_of_rice" }, { t: "/" }, { t: "s" }]);
    expect(unitLatex("bag_of_rice")).toContain("\\text{bag\\_of\\_rice}");
    expect(unitLatex("bag_of_rice")).not.toContain("_{\\text");
    expect(unitRuns("gal_US")).toEqual([{ t: "gal" }, { t: "US", sub: true }]); // Find's symbols are still drawn as symbols
  });
  it("a user cell that holds it (a legend is its text) is the name as typed", () => {
    slotCatalogue([own]);
    expect(unitRuns("bag_of_rice").some((r) => r.sub)).toBe(false);
    keepSymbols([]);
    expect(unitRuns("bag_of_rice").some((r) => r.sub)).toBe(true); // (control: with no own unit of that name the rule applies)
  });
});
