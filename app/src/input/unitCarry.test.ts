// SPDX-License-Identifier: GPL-3.0-or-later
// R1010: the text the units key carries to Units' line. appShown is the one rule for how an app row's answer is drawn on
// a line: the row bar's insert (clipboard/actions.svelte.ts) and the units key (units/open.ts) both call it.
import { describe, expect, it } from "vitest";
import { unitLatex } from "./chipUnit.ts";
import { ANS_KEY, resKey } from "./chips.ts";
import { parseLatex } from "./parse.ts";
import { appShown, bareChips, chipForAns } from "./unitCarry.ts";

const chip = (value: string, reliableDigits: number | null = null) => ({ value, exact: false, reliableDigits });

// Ans multiplies what stands beside it unwritten, a result chip does not (parse.ts besideResult refuses it): the carried
// line must still parse, and as the product the Ans line is.
describe("chipForAns", () => {
  const ans = { value: "7", exact: true };
  const five = { value: "5", exact: true };
  /** The parse without its bracket nodes: the product alone. */
  const bare = (j: unknown): unknown => (!Array.isArray(j) ? j : j[0] === "Delimiter" ? bare(j[1]) : j.map(bare));
  for (const line of ["2\\ans", "\\ans2", ".5\\ans", "\\ans\\ans", "\\res{1}{5}\\ans", "\\ans\\times2"]) {
    it(`${line}: the chip in Ans's place parses as the same product`, () => {
      const carried = chipForAns(line, () => "\\res{9}{7}");
      expect(carried).not.toContain("\\ans");
      const was = bare(parseLatex(line, { chips: { [ANS_KEY]: ans, [resKey(1)]: five } }));
      // (parseLatex throws parse.timesResultNumber or parse.timesBetweenResults on a chip left bare beside one)
      expect(bare(parseLatex(carried, { chips: { [resKey(9)]: ans, [resKey(1)]: five } }))).toEqual(was);
    });
  }
});

// R1060 (F592): a Units line's chip is its number (and σ); the unit is in its box only
describe("bareChips", () => {
  it("takes every chip's drawn unit off, keeps the number, σ and the rest of the line", () => {
    const line = `\\frac{\\res{1}{9.810\\pm0.010${unitLatex("m/s²")}}}{\\res{2}{3${unitLatex("gal_US")}}}+2`;
    expect(bareChips(line)).toBe("\\frac{\\res{1}{9.810\\pm0.010}}{\\res{2}{3}}+2");
    expect(bareChips(`\\res{1}{⚠${unitLatex("m")}}`)).toBe("\\res{1}{⚠}");
  });
  it("leaves a line with no unit drawn as it is", () => {
    for (const line of ["", "\\res{1}{5}\\times\\const{c}{c}", "\\htmlStyle{color:red}{x}+1"]) expect(bareChips(line)).toBe(line);
  });
});

describe("appShown (R368)", () => {
  it("draws E±n as ×10ⁿ, in the decimal mark", () => {
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7") }, false)).toBe("1.5\\times10^{-7}");
    expect(appShown({ value: "2E+3", chip: chip("2e3") }, false)).toBe("2\\times10^{3}");
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7") }, true)).toContain("1{,}5");
  });

  const cm = { text: "cm", dim: "m1", slot: { tokens: [{ prefix: "c", unit: "m" }] } };
  it("R521: draws the unit on the answer after the number, as To Home does; none without one (a readout, a row from before R521)", () => {
    expect(appShown({ value: "600", unit: "cm", chip: { value: "600", exact: true, unit: cm } }, false)).toBe(`600${unitLatex("cm")}`);
    expect(appShown({ value: "1.5E-7", unit: "cm", chip: { ...chip("1.5e-7"), unit: cm } }, true)).toBe(`1{,}5\\times10^{-7}${unitLatex("cm")}`);
    expect(appShown({ value: "600", chip: { value: "600", exact: true } }, false)).toBe("600");
  });
  // R521f1: a ratio's dimension key is "" and a root's has a fraction; both were drawn bare, while Home takes 50 % as 0.50
  it.each([
    ["%", "", { tokens: [{ unit: "percent" }] }],
    ["ppm", "", { tokens: [{ unit: "ppm" }] }],
    ["m^(1/2)", "m1/2", { tokens: [{ unit: "m", power: "1/2" }] }],
  ])("R521f1: an answer in %s is drawn with it", (text, dim, slot) => {
    expect(appShown({ value: "50", unit: text, chip: { value: "50", exact: true, unit: { text, dim, slot } } }, false)).toBe(`50${unitLatex(text)}`);
  });
  it("R521f1: a chip that carries no unit (a text over its 40 characters) is drawn bare: what is drawn is what goes in", () => {
    expect(appShown({ value: "50", unit: "m".repeat(41), chip: { value: "50", exact: true } }, false)).toBe("50");
  });

  it("is the bare ⚠ when no digit is confirmed", () => {
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7", 0) }, false)).toBe("⚠");
  });
});
