// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { decimalFromString, ZERO_VALUE, type ComplexValue } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { parsePastedNumber } from "./paste.ts";
import { complexText } from "./text.ts";

const latex = (s: string, o = {}): string | undefined => parsePastedNumber(s, o)?.latex;

describe("parsePastedNumber", () => {
  it("R950: a bare integer pastes as long as Copy writes it (2^4500's 1355 digits), up to the exact chip's 2 kB; the rest stays at 400", () => {
    const big = (2n ** 4500n).toString();
    expect(big).toHaveLength(1355);
    expect(latex(big)).toBe(big); // the same digits: the exact chip's text
    expect(latex(`-${big}`)).toBe(`-${big}`);
    expect(latex(`  ${big} `)).toBe(big);
    expect(latex("1".repeat(2048))).toBe("1".repeat(2048));
    expect(latex("1".repeat(2049))).toBeUndefined(); // past the exact chip's 2 kB: refused as before
    expect(latex(`${"1".repeat(500)}.5`)).toBeUndefined(); // not a bare integer: 400 characters
    expect(latex(`${"1".repeat(500)}e5`)).toBeUndefined();
    expect(latex(`{${"1".repeat(500)}}`)).toBeUndefined();
    expect(latex(`${"1".repeat(399)}.5`)).toBeUndefined(); // 401 characters
    expect(latex(`${"1".repeat(398)}.5`)).toBe(`${"1".repeat(398)}.5`);
  });
  it("reads a real number as the keyboard's own LaTeX (the exponent as the mark ᴇ, R14)", () => {
    expect(latex("-1.5")).toBe("-1.5");
    expect(latex("  42 ")).toBe("42");
    expect(latex(".5")).toBe("0.5");
    expect(latex("1.5e-3")).toBe("1.5\\emark-3");
    expect(latex("1.5E-3")).toBe("1.5\\emark-3");
    expect(latex("1.5E+22")).toBe("1.5\\emark22");
    expect(latex("1.5ᴇ-3")).toBe("1.5\\emark-3"); // the reference's own mark
    expect(latex("1.5×10^-3")).toBe("1.5\\emark-3");
    expect(latex("6.02 x 10^(23)")).toBe("6.02\\emark23");
    expect(latex("−1.5")).toBe("-1.5");
  });
  it("reads the decimal comma only when the setting is on", () => {
    expect(latex("1,5")).toBeUndefined();
    expect(latex("1,5", { decimalComma: true })).toBe("1{,}5"); // R57: MathLive's decimal comma, not an argument comma
    expect(latex("1.5", { decimalComma: true })).toBeUndefined();
    expect(latex("1,5e-3", { decimalComma: true })).toBe("1{,}5\\emark-3");
  });
  it("R100 (fh-6): with the decimal comma a list is read with ; between the elements; {1,5} stays refused", () => {
    const c = { decimalComma: true };
    expect(latex("{1,5;2,25}", c)).toBe("\\left\\{1{,}5;2{,}25\\right\\}");
    expect(latexToGiac(latex("{1,5;2,25}", c) ?? "")).toBe(latexToGiac("\\left\\{1.5,2.25\\right\\}"));
    expect(latex("{1;2}", c)).toBe("\\left\\{1;2\\right\\}");
    expect(latex("{}", c)).toBe("\\left\\{\\right\\}");
    for (const s of ["{1,5}", "{1,5,2}", "{1.5;2}", "{1,5;}", "{1,5;{2}}"]) expect(parsePastedNumber(s, c), s).toBeNull();
    expect(parsePastedNumber("{1;2}"), "point mode: ; is no list separator").toBeNull();
  });
  // R581 (F361): a grouped number from outside is read when it can mean nothing else; the digit groups are three each.
  it("R581: reads 1,234.5 and 12’345.6 and spaced groups (point setting), as N62 draws and as a datasheet writes them", () => {
    expect(latex("1,234.5")).toBe("1234.5");
    expect(latex("1,234,567.891")).toBe("1234567.891");
    expect(latex("-1,234.5")).toBe("-1234.5");
    expect(latex("1,234.5e3")).toBe("1234.5\\emark3");
    expect(latex("12'345.6")).toBe("12345.6");
    expect(latex("12’345.6")).toBe("12345.6");
    expect(latex("12’345’678")).toBe("12345678"); // an apostrophe is never a decimal mark
    expect(latex("1 234 567.89")).toBe("1234567.89"); // thin spaces, as N62 draws them
    expect(latex("1\u2009234\u2009567.89")).toBe("1234567.89");
    expect(latex("1\u00a0234.5")).toBe("1234.5");
    expect(latex("1 234.5")).toBe("1234.5");
  });
  it("R581: the same with the decimal comma: 1.234,5 and 12’345,6", () => {
    const c = { decimalComma: true };
    expect(latex("1.234,5", c)).toBe("1234{,}5");
    expect(latex("1 234 567,89", c)).toBe("1234567{,}89");
    expect(latex("12’345,6", c)).toBe("12345{,}6");
    expect(latex("12’345’678", c)).toBe("12345678");
    expect(latex("1.234", c)).toBeUndefined(); // could be 1,234 in a point country
    expect(latex("1,234", c)).toBe("1{,}234"); // unchanged: the decimal comma
    expect(latex("1,234.5", c)).toBeUndefined();
  });
  it("R581: refuses a group mark that could be the other setting's decimal mark, and groups that are not three digits", () => {
    for (const s of ["1,234", "1,234,567", "1,23.4", "1,2345.6", "12,34.5", "1 234,5", "1,234.5.6", "1,234,5", "0,123.4", "1,234e5", "1 000", "1,234.5,6", "1’234 567.8"]) expect(parsePastedNumber(s), s).toBeNull();
    expect(parsePastedNumber("1.234", { decimalComma: true })).toBeNull();
  });
  it("reads complex numbers a+b*i", () => {
    expect(latex("1+2*i")).toBe("1+2\\imaginaryI");
    expect(latex("1-2i")).toBe("1-2\\imaginaryI");
    expect(latex("1 + i")).toBe("1+\\imaginaryI");
    expect(latex("2i")).toBe("2\\imaginaryI");
    expect(latex("-i")).toBe("-\\imaginaryI");
    expect(latex("1.25E-7-3.5E-8*i")).toBe("1.25\\emark-7-3.5\\emark-8\\imaginaryI");
  });
  it("refuses anything that is not one number", () => {
    for (const s of ["", "abc", "0xFF", "1e", "1 000", "1\n2", "1..5", "1+", "1++2i", "--1", "sqrt(2)", "1.5 apples", "x".repeat(500)])
      expect(parsePastedNumber(s), JSON.stringify(s)).toBeNull();
  });
  it("keeps a zero mantissa free of an exponent", () => {
    expect(latex("0e5")).toBe("0");
  });
});

describe("copy → paste gives the value back (P5)", () => {
  // Each value is copied as text.ts writes it, pasted, and read by our parser: the Giac text must mean the same number.
  const z = (a: string, b = "0"): ComplexValue => ({ re: decimalFromString(a) ?? ZERO_VALUE, im: decimalFromString(b) ?? ZERO_VALUE });
  const cases: [string, ComplexValue][] = [
    ["third", { re: decimalFromRational(1n, 3n), im: ZERO_VALUE }],
    ["negative", z("-2.5")],
    ["small", z("1.25e-7")],
    ["large", z("-6.02214076e23")],
    ["complex", z("1.5", "-2")],
    ["imaginary", z("0", "1")],
  ];
  for (const [name, v] of cases) {
    it(name, () => {
      const copied = complexText(v, 40);
      const pasted = parsePastedNumber(copied);
      expect(pasted, copied).not.toBeNull();
      // the pasted LaTeX parses, and the copy of what it means is the same text
      const giac = latexToGiac(pasted?.latex ?? "");
      expect(giac.length).toBeGreaterThan(0);
      // (the exponent mark reads as a literal with an exponent: 1.25E-7 → 1.25e-7, R14)
      expect(giac, copied).toBe(copied.replace(/E(-?\d+)/g, "e$1"));
    });
  }
});

// R269: Copy on a unit row writes the value, ± σ and the unit. The number reader takes none of these texts: never the
// number alone, the unit and σ dropped. R325 reads them as a result chip with σ and unit (pasteUnit.ts, pasteUnit.test.ts);
// Paste tries it when the number reader gives none. A unit ending in `i` takes the complex branch and must be refused there.
describe("the number reader takes no unit row's Copy text, never the number without its unit (R269, R325)", () => {
  const copied: [string, boolean][] = [
    ["20 m/s", false],
    ["39.488 ± 1.2 m²", false],
    ["39,488 ± 1,2 m²", true],
    ["20 mi", false],
    ["1.5 psi", false],
    ["1,5 psi", true],
    ["0.1570796326794896619 m", false],
  ];
  for (const [text, comma] of copied)
    it(`${text}${comma ? " (decimal comma)" : ""}`, () => {
      expect(parsePastedNumber(text, comma ? { decimalComma: true } : {})).toBeNull();
    });
});

// G109: Copy writes a list with braces (`{1,16}`); the paste reader takes it back as the list key types it
describe("parsePastedNumber, a list in braces", () => {
  it("reads a list of numbers", () => {
    expect(latex("{1,16}")).toBe("\\left\\{1,16\\right\\}");
    expect(latex("{-1.5, 2e-3}")).toBe("\\left\\{-1.5,2\\emark-3\\right\\}");
    expect(latex("{}")).toBe("\\left\\{\\right\\}");
  });
  it("refuses anything else", () => {
    expect(latex("{1/3,2}")).toBeUndefined();
    expect(latex("{[1,2],3}")).toBeUndefined();
    expect(latex("{1,}")).toBeUndefined();
    expect(latex("{1,16}", { decimalComma: true })).toBeUndefined();
  });
});

// R983 (F527): Copy writes a matrix `[[1,2],[3,4]]` and a vector `[1,2]` (format.ts itemsText); Paste reads them back as the
// [ ] key and the Tmpl matrices type them, each cell through the number reader.
describe("parsePastedNumber, a matrix in brackets (R983)", () => {
  it("reads a matrix and a row as Copy writes them", () => {
    expect(latex("[[1,2],[3,4]]")).toBe("\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}");
    expect(latex("[1,2]")).toBe("\\begin{pmatrix}1 & 2\\end{pmatrix}");
    expect(latex("[[1,2]]")).toBe("\\begin{pmatrix}1 & 2\\end{pmatrix}");
    expect(latex("[[1],[2]]")).toBe("\\begin{pmatrix}1\\\\ 2\\end{pmatrix}");
    expect(latex("[5]")).toBe("\\begin{pmatrix}5\\end{pmatrix}");
    expect(latex(" [ [-1.5, 2e-3] , [1+2*i, −4] ] ")).toBe("\\begin{pmatrix}-1.5 & 2\\emark-3\\\\ 1+2\\imaginaryI & -4\\end{pmatrix}");
  });
  it("the pasted LaTeX means what was copied", () => {
    expect(latexToGiac(latex("[[1,2],[3,4]]") ?? "")).toBe(latexToGiac("\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}"));
    expect(latexToGiac(latex("[[1,2],[3,4]]") ?? "")).toBe("[[1,2],[3,4]]");
  });
  it("with the decimal comma reads the `;` form Copy writes, and refuses a comma with no `;`", () => {
    const c = { decimalComma: true };
    expect(latex("[[1,5;2];[3;4,25]]", c)).toBe("\\begin{pmatrix}1{,}5 & 2\\\\ 3 & 4{,}25\\end{pmatrix}");
    expect(latex("[1;2]", c)).toBe("\\begin{pmatrix}1 & 2\\end{pmatrix}");
    expect(latexToGiac(latex("[[1,5;2];[3;4]]", c) ?? "")).toBe(latexToGiac("\\begin{pmatrix}1.5 & 2\\\\ 3 & 4\\end{pmatrix}"));
    for (const s of ["[1,5]", "[[1,5],[2,5]]", "[[1,2],[3,4]]", "[[1.5;2];[3;4]]"]) expect(parsePastedNumber(s, c), s).toBeNull();
    expect(parsePastedNumber("[1;2]"), "point mode: ; is no separator").toBeNull();
  });
  it("refuses ragged rows, an empty cell, a non-number cell, nesting and more than 400 characters", () => {
    for (const s of [
      "[[1,2],[3]]", "[[1],[2,3]]", "[[1,],[3,4]]", "[[1,2],[,4]]", "[]", "[[]]", "[[1,2],[]]", "[[1,2],[x,4]]", "[[1/3,2],[3,4]]",
      "[[1,2],[3,4]", "[[1,2],3]", "[1,[2]]", "[[[1]]]", "[{1},2]", "[(1),2]", "[[1,2]][[3,4]]", "[[1,2],[3,4]]x", "[1,2", "1,2]",
      `[${Array.from({ length: 200 }, () => "1").join(",")}]`,
    ])
      expect(parsePastedNumber(s), s).toBeNull();
    expect(`[${Array.from({ length: 200 }, () => "1").join(",")}]`.length).toBeGreaterThan(400);
    expect(parsePastedNumber("[[1\t2],[3\t4]]")).toBeNull();
    expect(parsePastedNumber("1\t2\n3\t4")).toBeNull(); // a tab grid stays refused
  });
});

describe("R1075 (F609): parsePastedNumber, an exact fraction as Copy writes it", () => {
  it("reads p/q as the stacked fraction, with the decimal comma too", () => {
    expect(latex("2/3")).toBe("\\frac{2}{3}");
    expect(latex("-7/4")).toBe("-\\frac{7}{4}");
    expect(latex("−7/4")).toBe("-\\frac{7}{4}");
    expect(latex("2/3", { decimalComma: true })).toBe("\\frac{2}{3}");
    expect(latexToGiac(latex("-7/4") ?? "")).toBe(latexToGiac("-\\frac{7}{4}"));
  });
  it("refuses what is no fraction of two integers", () => {
    for (const s of ["2/x", "x/3", "1/0", "2/", "/3", "1.5/3", "1/2/3", "1/-3", "(1/3)", "1/3 m"]) expect(latex(s), s).toBeUndefined();
    expect(latex("1,5/3", { decimalComma: true })).toBeUndefined();
  });
});
