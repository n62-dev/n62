// SPDX-License-Identifier: GPL-3.0-or-later
// Chips (docs/04 2.8, 3.6): value conversion, the inexact flag and the chip table helpers. The round trips through
// Giac are in tests/golden/parser.yaml (group "chips").
import { describe, expect, it } from "vitest";
import { basisOf } from "../engine/constBasis.ts";
import { chipToGiac } from "./chip-giac.ts";
import { pruneChips, validChips, type Chip, type ChipTable } from "./chips.ts";
import { SerializeError } from "./emit.ts";
import { EQ_INEXACT_FLAG } from "../engine/ourNames.ts";
import { latexToGiac, latexToGiacInfo } from "./latex-to-giac.ts";
import { chipSlot, chipUnit } from "./chipUnit.ts";
import { slotFormula, unitRequest } from "./unitFormula.ts";

/** Exact SI 2019 constants (derived: exact by definition) and G with an uncertainty: a stand-in until G4's index. */
const SI: ChipTable = {
  "const:c": { value: "299792458", exact: true },
  "const:h": { value: "6.62607015E-34", exact: true },
  "const:e": { value: "1.602176634E-19", exact: true },
  "const:k_B": { value: "1.380649E-23", exact: true },
  "const:N_A": { value: "6.02214076E23", exact: true },
  "const:G": { value: "6.67430E-11", exact: false, unc: "0.00015E-11" },
};

describe("chipToGiac", () => {
  it("turns decimals into exact rational literals of their digits", () => {
    expect(chipToGiac("0.25")).toBe("(25/10^2)");
    expect(chipToGiac("-0.0012")).toBe("(-12/10^4)");
    expect(chipToGiac("6.62607015E-34")).toBe("(662607015/10^42)");
    expect(chipToGiac("6.02214076e23")).toBe("(602214076*10^15)");
    expect(chipToGiac("299792458")).toBe("(299792458)");
    expect(chipToGiac("12.")).toBe("(12)");
    expect(chipToGiac(".5")).toBe("(5/10^1)");
    expect(chipToGiac("0.000")).toBe("0");
  });
  it("keeps exact engine text, in brackets", () => {
    expect(chipToGiac("1/3")).toBe("(1/3)");
    expect(chipToGiac("sqrt(2)/2")).toBe("(sqrt(2)/2)");
    expect(chipToGiac("x+1")).toBe("(x+1)");
  });
  it("carries an open == or ≠ test as the value test again, never as Giac's structural == (R18f3)", () => {
    for (const v of ["(x==2)", "((x*y)==2)", "((cos(pi/7)-cos(2*pi/7)+cos(3*pi/7))==(1/2))", "x<>2", "(x*y)<>(2)"]) {
      const g = chipToGiac(v);
      expect(g, v).toContain(`sto(1,${EQ_INEXACT_FLAG})`);
      expect(g, v).toMatch(v.includes("<>") ? /'\(.*\)!=\(.*\)'/ : /'\(.*\)==\(.*\)'/);
    }
    expect(chipToGiac("((x*y)==2)")).toContain("'((x*y))==(2)'");
  });
  it("carries every test inside a list, an and or a sum, and leaves the rest as it is (R18f3)", () => {
    const tests = (g: string): number => g.split(`sto(1,${EQ_INEXACT_FLAG})`).length - 1;
    for (const [v, n] of [["[((x*y)==2),1]", 1], ["[(x+1)<>2,(x==y)]", 2], ["((x<>2) and ((y==3)))", 2], ["not((x==2))", 1], ["(x==2)+1", 1], ["[[(x==2)]]", 1], ["(x==2)=y", 1]] as const) {
      const g = chipToGiac(v);
      expect(tests(g), v).toBe(n);
      expect(g, v).not.toMatch(/(^|[^'])\((x|\(x\*y\))==/); // no == left outside the quoted kept form
    }
    expect(chipToGiac("[((x*y)==2),1]")).toMatch(/^\(\[\(\(\(a_,b_\)->.*\),1\]\)$/);
  });
  it("refuses a test it cannot carry as typed", () => {
    expect(() => chipToGiac("x<>2=y")).toThrow(SerializeError); // beside another relation
    expect(() => chipToGiac('["a",(x==2)]')).toThrow(SerializeError); // a string
    expect(() => chipToGiac("(x==2")).toThrow(SerializeError); // unbalanced
    expect(() => chipToGiac("(==2)")).toThrow(SerializeError); // a missing side
  });
  it("refuses statements", () => {
    expect(() => chipToGiac("1;purge(a)")).toThrow(SerializeError);
    expect(() => chipToGiac("a:=2")).toThrow(SerializeError);
    expect(() => chipToGiac(" ")).toThrow(SerializeError);
  });
});

describe("chips in the parser", () => {
  it("reports an inexact chip, so the result cannot be marked =", () => {
    expect(latexToGiacInfo("\\const{c}{c}\\times2", { chips: SI }).inexact).toBe(false);
    expect(latexToGiacInfo("\\const{G}{G}\\times2", { chips: SI }).inexact).toBe(true);
    expect(latexToGiacInfo("\\res{1}{0.33}", { chips: { "res:1": { value: "0.33333", exact: false } } }).inexact).toBe(true);
    expect(latexToGiacInfo("1+2").inexact).toBe(false);
  });
  it("uses the table, never the digits shown", () => {
    expect(latexToGiac("\\res{1}{0.333333333333}", { chips: { "res:1": { value: "1/3", exact: true } } })).toBe("(1/3)");
    expect(latexToGiac("\\const{N_A}{N_{A}}", { chips: SI })).toBe("(602214076*10^15)");
  });
  it("is an error without the chip's value", () => {
    expect(() => latexToGiac("\\res{1}{2}")).toThrow(/missing/);
    expect(() => latexToGiac("\\ans")).toThrow(/Ans/);
    expect(() => latexToGiac("\\const{c}{c}")).toThrow(SerializeError);
  });
  it("reads 0x, 0b and 0o literals as numbers, so one beside a result chip is refused as a number is (R191, F25)", () => {
    expect(latexToGiac("0xFF")).toBe("255");
    expect(() => latexToGiac("0xFF\\res{1}{0.5}", { chips: { "res:1": { value: "1/2", exact: true } } })).toThrow(/between a result and a number/);
    expect(latexToGiac("0x+1")).toBe("0*x+1");
  });
  // G782 (G369): a chip in one ratio unit goes in as its pure number, exact as its value is; derived: 0.42 % = 0.42/100
  describe("a chip in one ratio unit is its pure number (G782)", () => {
    const u = (text: string, ...tokens: Record<string, string>[]) => ({ text, dim: tokens.length === 1 && !tokens[0]!.unit!.startsWith("m") ? "" : "m1", slot: { tokens } as never });
    const chip = (value: string, unit: ReturnType<typeof u>, more: Partial<Chip> = {}): ChipTable => ({ "res:1": { value, exact: true, unit, ...more } });
    const ratios = [["%", "percent", "(42/10^4)"], ["‰", "permille", "(42/10^5)"], ["ppm", "ppm", "(42/10^8)"], ["ppb", "ppb", "(42/10^11)"]] as const;
    it("%, ‰, ppm, ppb: the value over 100, 1000, 10⁶, 10⁹; no unit dropped, in Home and CAS", () => {
      for (const [text, id, giac] of ratios) {
        const c = chip("0.42", u(text, { unit: id }));
        expect(latexToGiac("\\res{1}{0.42}", { chips: c })).toBe(giac);
        expect(latexToGiacInfo("\\res{1}{0.42}", { chips: c, chipNames: true })).toEqual({ giac, inexact: false });
      }
      expect(latexToGiac("\\res{1}{35}\\times10^6", { chips: chip("35", u("ppm", { unit: "ppm" })) })).toBe("(35/10^6)*10^6");
      expect(latexToGiac("\\res{1}{x}", { chips: chip("21/50", u("%", { unit: "percent" })) })).toBe("((21/50)/10^2)");
    });
    it("Ans in a ratio unit too; an inexact chip goes by name with its pure value and facts", () => {
      expect(latexToGiac("\\ans\\times100", { chips: { ans: { value: "0.42", exact: true, unit: u("%", { unit: "percent" }) } } })).toBe("(42/10^4)*100");
      const c = chip("3.5E1", u("ppm", { unit: "ppm" }), { exact: false, reliableDigits: 2 });
      const r = latexToGiacInfo("\\res{1}{35}", { chips: c, chipNames: true });
      expect(r.named).toEqual({ "1": { value: "3.5E-5", exact: false, reliableDigits: 2 } });
      expect(r.unitDropped).toBeUndefined();
    });
    it("a σ chip, 0.42 ± 0.01 %: 0.0042 ± 0.0001", () => {
      const r = latexToGiacInfo("\\res{1}{0.42}", { chips: chip("0.42", u("%", { unit: "percent" }), { exact: false, unc: "0.01" }), chipNames: true });
      expect(r.giac).toBe("pasr_1");
      expect(r.named).toEqual({ "1": { value: "0.0042", exact: false, unc: "0.0001" } });
    });
    it("any other unit keeps today's rule: the number shown, the unit dropped (%·m, m, k%, %², rev)", () => {
      for (const unit of [u("%·m", { unit: "percent" }, { unit: "m" }), u("m", { unit: "m" }), u("k%", { prefix: "k", unit: "percent" }), u("%²", { unit: "percent", power: "2" }), u("rev", { unit: "rev" })]) {
        const c = chip("0.42", unit);
        expect(latexToGiac("\\res{1}{0.42}", { chips: c })).toBe("(42/10^2)");
        expect(latexToGiacInfo("\\res{1}{0.42}", { chips: c }).unitDropped).toBe(true);
      }
      expect(latexToGiacInfo("\\res{1}{0.42}", { chips: chip("0.42", u("m", { unit: "m" })), chipNames: true }).named?.["1"]?.unit?.text).toBe("m");
      expect(latexToGiacInfo("\\res{1}{0.42}", { chips: chip("0.42", { text: "%", dim: "", slot: { tokens: [{ unit: "percent" }], per: 0 } as never }) }).unitDropped).toBe(true);
    });
    // R1060 (F592): a store of a unit chip alone keeps its unit (G371), and the parse says so
    it("a store of a unit chip alone is unitStored; a product stored, or a bare line, is not", () => {
      const c = chip("5", u("m", { unit: "m" }));
      const stored = (line: string) => latexToGiacInfo(line, { chips: c, chipNames: true }).unitStored;
      for (const line of ["\\res{1}{5}\\blacktriangleright A", "A:=\\res{1}{5}"]) expect(stored(line), line).toBe(true);
      for (const line of ["\\res{1}{5}\\times2\\blacktriangleright A", "\\res{1}{5}"]) expect(stored(line), line).toBeUndefined();
      // a unit with no dimension (rev) is not one a name keeps: its store still says it was dropped
      const rev = chip("5", u("rev", { unit: "rev" }));
      const r = latexToGiacInfo("\\res{1}{5}\\blacktriangleright A", { chips: { ...rev, "res:1": { ...rev["res:1"]!, unit: { ...rev["res:1"]!.unit!, dim: "" } } }, chipNames: true });
      expect([r.unitDropped, r.unitStored]).toEqual([true, undefined]);
    });
    it("the unit view keeps the chip as it is (its slot holds the unit, R63)", () => {
      expect(latexToGiac("\\res{1}{0.42}", { chips: chip("0.42", u("%", { unit: "percent" })), units: true })).toBe("(42/10^2)");
    });
    // G782f1: the slot after a ratio chip starts with its ratio unit (before, empty: 0.42 % × 200 m was 84 m, derived 0.84 m)
    it("G782f1: the unit view's slot after a %, ‰, ppm or ppb chip starts with that unit; rev, k%, %² chips none; %·m, m as R63", () => {
      for (const [text, id] of ratios) expect(chipSlot(chip("0.42", u(text, { unit: id }))["res:1"])).toEqual({ tokens: [{ unit: id }] });
      for (const unit of [u("k%", { prefix: "k", unit: "percent" }), u("%²", { unit: "percent", power: "2" }), u("rev", { unit: "rev" })])
        expect(chipSlot(chip("0.42", unit)["res:1"])).toBeUndefined();
      for (const unit of [u("%·m", { unit: "percent" }, { unit: "m" }), u("m", { unit: "m" })]) expect(chipSlot(chip("0.42", unit)["res:1"])).toEqual(unit.slot); // R63, as before
      expect(chipSlot(undefined)).toBeUndefined();
    });
    it("G782f1: % chip × 200 with m: the request keeps the chip's % slot (G369 drops it beside m); a σ chip goes in as pasupm", () => {
      const m = { tokens: [{ unit: "m" }] };
      const req = (c: ChipTable) => unitRequest(slotFormula("\\res{1}{0.42}\\times200", false), (id) => (id === "u1" ? chipSlot(c["res:1"]) : m), c);
      expect(req(chip("21/50", u("%", { unit: "percent" })))).toEqual({ formula: "((21/50)*pasu1)*(200*pasu2)", slots: [{ tokens: [{ unit: "percent" }] }, m] });
      expect(req(chip("35", u("ppm", { unit: "ppm" }))).slots[0]).toEqual({ tokens: [{ unit: "ppm" }] });
      const sigma = req(chip("0.42", u("%", { unit: "percent" }), { exact: false, unc: "0.01" }));
      expect(sigma.formula).toBe("(pasupm((42/10^2),(1/10^2),pasr_1)*pasu1)*(200*pasu2)");
      expect(sigma.slots[0]).toEqual({ tokens: [{ unit: "percent" }] });
    });
  });
});

describe("chip table", () => {
  it("keeps only the chips still on the line, never Ans", () => {
    const t: ChipTable = { "res:1": { value: "1", exact: true }, "res:2": { value: "2", exact: true }, ans: { value: "3", exact: true } };
    expect(pruneChips(t, "\\res{2}{2}+\\ans")).toEqual({ "res:2": { value: "2", exact: true } });
  });
  it("reads back only well-formed stored chips", () => {
    expect(validChips({ "res:1": { value: "1/3", exact: true }, "res:x": { value: "1", exact: true }, "const:c": { value: 3 } })).toEqual({
      "res:1": { value: "1/3", exact: true },
    });
    expect(validChips(null)).toBeUndefined();
    expect(validChips({})).toBeUndefined();
  });
  it("G81: a constant's basis is kept with its leaves; a malformed leaf keeps today's path (basisOf refuses it)", () => {
    const leaves = { fine_structure: { value: "7.29735256434E-3", unc: "1.13E-12" } };
    const mu = { value: "1.25663706127E-6", exact: false, unc: "2.0E-16", basis: "2*pasl_fine_structure", basisLeaves: leaves };
    expect(validChips({ "const:mu_0": mu })).toEqual({ "const:mu_0": mu });
    expect(basisOf(validChips({ "const:mu_0": mu })!["const:mu_0"]!)).toBe(mu.basis);
    for (const basisLeaves of [{ fine_structure: { value: 7 } }, { fine_structure: null }, "x", 5, {}]) {
      const back = validChips({ "const:mu_0": { ...mu, basisLeaves } })!["const:mu_0"]!;
      expect(back).toMatchObject({ value: mu.value, exact: false, unc: mu.unc });
      expect(basisOf(back)).toBeUndefined();
    }
    expect(basisOf(validChips({ "const:mu_0": { ...mu, basis: 3 } })!["const:mu_0"]!)).toBeUndefined();
    expect(validChips({ "const:mu_0": { value: mu.value, exact: false, unc: mu.unc } })).toEqual({ "const:mu_0": { value: mu.value, exact: false, unc: mu.unc } });
    // an exact chip's basis is never read
    expect(basisOf(validChips({ "const:c": { value: "299792458", exact: true, basis: "pasl_x", basisLeaves: { x: { value: "1", unc: "1" } } } })!["const:c"]!)).toBeUndefined();
  });
  // R61: a unit result's chip keeps its σ and its unit (label and slot) across a restart.
  const T10 = {
    value: "4936/125",
    exact: false,
    reliableDigits: null,
    unc: "sqrt(1548381)/1000",
    unit: { text: "m²", dim: "m2", slot: { tokens: [{ unit: "m", power: "2" }] } },
  };
  const KMH = { value: "72", exact: true, unit: { text: "km/h", dim: "m1s-1", slot: { tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }], per: 1 } } };
  it("R61: a result chip with unit and unc round-trips", () => {
    const stored = JSON.parse(JSON.stringify({ "res:1": T10, "res:2": KMH })) as unknown;
    expect(validChips(stored)).toStrictEqual({ "res:1": T10, "res:2": KMH });
  });
  it("R61: a bad unit is dropped, not thrown; the chip stays", () => {
    const slot = KMH.unit.slot;
    const bad: unknown[] = [
      "km/h",
      null,
      { text: "x".repeat(41), dim: "m1s-1", slot },
      { text: "", dim: "m1s-1", slot },
      { text: "km/h", dim: "m 1", slot },
      { text: "km/h", dim: 3, slot },
      { text: "km/h", dim: "m1s-1" },
      { text: "km/h", dim: "m1s-1", slot: { tokens: "km" } },
      { text: "km/h", dim: "m1s-1", slot: { tokens: [{ unit: "" }] } },
      { text: "km/h", dim: "m1s-1", slot: { tokens: [{ unit: "m", prefix: 3 }] } },
      { text: "km/h", dim: "m1s-1", slot: { tokens: [{ unit: "m", power: "x" }] } },
      { text: "km/h", dim: "m1s-1", slot: { tokens: [{ unit: "m" }], per: 5 } },
      { text: "km/h", dim: "m1s-1", slot: { tokens: [{ unit: "m{}" }] } },
    ];
    // the loader keeps the chip and its unit as stored (no check at start, R91's pin); chipUnit drops a bad one
    for (const unit of bad) {
      const back = validChips({ "res:2": { ...KMH, unit }, "res:3": KMH })!;
      expect(back["res:2"], JSON.stringify(unit)).toMatchObject({ value: "72", exact: true });
      expect(chipUnit(back["res:2"]), JSON.stringify(unit)).toBeUndefined();
      expect(back["res:3"]).toStrictEqual(KMH);
      expect(chipUnit(back["res:3"])).toStrictEqual(KMH.unit);
    }
    // R521f1: a dimension with a fraction is one (√m): refused, the chip's box in Units was empty and 50 m^(1/2) read as 50
    const root = { text: "m^(1/2)", dim: "m1/2", slot: { tokens: [{ unit: "m", power: "1/2" }] } };
    expect(chipUnit({ ...KMH, unit: root })).toStrictEqual(root);
    expect(chipSlot({ ...KMH, unit: root })).toStrictEqual(root.slot);
    for (const dim of ["m1/", "m/2", "m1/2/3"]) expect(chipUnit({ ...KMH, unit: { ...root, dim } }), dim).toBeUndefined();
    // a unit that is no object is not kept; a constant chip has none
    for (const unit of ["km/h", null, 3]) expect(validChips({ "res:2": { ...KMH, unit } })).toStrictEqual({ "res:2": { value: "72", exact: true } });
    expect(validChips({ "const:G": { value: "1", exact: true, unit: KMH.unit } })).toStrictEqual({ "const:G": { value: "1", exact: true } });
    // a token's other keys are not read
    expect(chipUnit({ ...KMH, unit: { ...KMH.unit, slot: { tokens: [{ unit: "m", x: 1 } as never] } } })).toStrictEqual({ ...KMH.unit, slot: { tokens: [{ unit: "m" }] } });
  });
  it("R61: an exact chip with an uncertainty is refused", () => {
    expect(validChips({ "res:1": { ...T10, exact: true } })).toBeUndefined();
    expect(validChips({ "const:G": { value: "6.67430E-11", exact: true, unc: "0.00015E-11" } })).toBeUndefined();
  });
});

describe("bracket messages (F10)", () => {
  it("a \\left. closed by a real bracket is an unmatched bracket, not a missing evaluate-at bar", () => {
    expect(() => latexToGiac("\\log\\left.2\\right)")).toThrow(/unmatched bracket/);
    expect(() => latexToGiac("\\left.\\right)")).toThrow(/unmatched bracket/);
    expect(() => latexToGiac("\\left.x^2\\right|")).toThrow(/evaluate-at bar/);
  });
});
