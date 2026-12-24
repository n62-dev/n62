// SPDX-License-Identifier: GPL-3.0-or-later
// R354 (K7): the places where the parser multiplies two names, or a name and a digit after it, so a row and Copy can show
// them (`F1(2.5)` with F stored was F·1·2.5 = 25 with nothing on the line to say so). One case table, which R355 reuses.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "./latex-to-giac.ts";
import { PRODUCT_CASES } from "./productCases.ts";
import { drawLatex, productGaps } from "./products.ts";


/** The two sides of each gap, as the LaTeX holds them around it (spacing dropped). */
const sides = (latex: string): [string, string][] =>
  productGaps(latex).map((g) => [latex.slice(g.from, g.at).trim(), latex.slice(g.at, g.to).trim()]);

describe("productGaps (R354)", () => {
  it.each(PRODUCT_CASES)("$latex", ({ latex, gaps }) => {
    expect(sides(latex)).toEqual(gaps);
  });
  it.each(PRODUCT_CASES.filter((c) => c.giac))("$latex: the parser multiplies there too", ({ latex, giac }) => {
    const out = latexToGiac(latex, { userValues: new Set(["rate"]) }).replace(/\s/g, "");
    for (const [a, b] of giac ?? []) expect(out).toMatch(new RegExp(`(^|[^\\w])${a}\\*${b}($|[^\\w])`));
  });
  it("a differential is no product: d x in an integral and in a derivative", () => {
    expect(productGaps("\\int xy\\,dx")).toHaveLength(1);
    expect(sides("\\int xy\\,dx")).toEqual([["x", "y"]]);
    expect(productGaps("\\frac{d}{dx}x^2")).toEqual([]);
    expect(productGaps("\\int_{0}^{1}x\\,\\mathrm{d}x")).toEqual([]);
  });
  it("R1055: an integral with its dx box or its integrand emptied says the box is empty, not a unit-name error", () => {
    for (const latex of ["\\int_0^1x\\,\\mathrm{d}\\placeholder{}", "\\int_0^1\\placeholder{}\\,\\mathrm{d}x"]) {
      expect(() => latexToGiac(latex)).toThrow(/fill the empty box/);
      expect(() => latexToGiac(latex)).not.toThrow(/unsupported name|unit/);
    }
  });
  it("a chip, a matrix's name and a constant's id hold no gap", () => {
    expect(productGaps("\\res{1}{ab}+\\const{me}{m_{e}}+\\begin{pmatrix}a&b\\end{pmatrix}")).toEqual([]);
  });
  it("names in an exponent and a bare argument are products too", () => {
    expect(sides("x^{ab}")).toEqual([["a", "b"]]);
    expect(sides("\\sin xy")).toEqual([["x", "y"]]);
  });
  it("a base literal's prefix and digits are no names; a letter after it is (as the parser reads 0xy)", () => {
    expect(productGaps("0xFF+0b101+0O17")).toEqual([]);
    expect(sides("0xy")).toEqual([["x", "y"]]);
  });
  it("R358: a free word is a name before what follows it, never after; a logic word and a call are none", () => {
    expect(sides("\\operatorname{\\mathrm{RATE}}2")).toEqual([["\\operatorname{\\mathrm{RATE}}", "2"]]);
    expect(productGaps("x\\operatorname{RATE}")).toEqual([]);
    expect(productGaps("x\\operatorname{AND}y+\\operatorname{NOT}\\left(x\\right)+\\operatorname{p}\\left(2\\right)")).toEqual([]);
    expect(productGaps("\\operatorname{\\Delta T}x")).toEqual([]); // (a Greek word is no free word of the lock's: no dot rather than a wrong one)
  });
  it("a LaTeX the tokenizer refuses has none (never throws)", () => {
    expect(productGaps("2.5.3a")).toEqual([]);
  });
});

describe("drawLatex (R354)", () => {
  it("puts the dot macro at each gap and nowhere else", () => {
    expect(drawLatex("ab")).toBe("a\\impprod b");
    expect(drawLatex("F1\\left(2.5\\right)")).toBe("F\\impprod 1\\left(2.5\\right)");
    expect(drawLatex("\\Delta T")).toBe("\\Delta\\impprod  T");
    expect(drawLatex("\\operatorname{\\Delta T}")).toBe("\\operatorname{\\Delta T}");
    expect(drawLatex("2x+\\sin x")).toBe("2x+\\sin x");
  });
});
