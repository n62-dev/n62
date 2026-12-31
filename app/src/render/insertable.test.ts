// SPDX-License-Identifier: GPL-3.0-or-later
// L5: results put back on the entry line must parse to the same value (derived).
import { describe, expect, it } from "vitest";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { exactMaths } from "./exactMaths.ts";
import { chipNeedsBrackets } from "../entry/oneTerm.ts";
import { unitLatex } from "../input/chipUnit.ts";
import { drawnSum, resultToEntry } from "./insertable.ts";
import { tidyGiacLatex } from "./tidy.ts";

const cases: [string, string, string][] = [
  // display latex, entry latex, Giac text our parser makes of it
  ["0.333333333333", "0.333333333333", "0.333333333333"],
  ["1.5\\times10^{-7}", "\\left(1.5\\times10^{-7}\\right)", "(1.5*10^(-7))"], // R1096: a product is one term too
  ["-2.5", "\\left(-2.5\\right)", "(-2.5)"], // R746: a leading minus is one term too: (−2.5)², 2·(−2.5)
  ["-\\frac{5}{6}", "\\left(-\\frac{5}{6}\\right)", "(-5/6)"],
  ["2+3\\mathrm{i}", "\\left(2+3\\imaginaryI\\right)", "(2+3*i)"],
  ["\\frac{1}{2}", "\\frac{1}{2}", "1/2"],
  ["x_{1}+2x_{2}", "\\left(x_{1}+2x_{2}\\right)", "(x_1+2*x_2)"],
  ["\\frac{\\mathrm{e}^{x}}{x}", "\\frac{\\exponentialE^{x}}{x}", "exp(x)/x"],
  ["2\\sqrt{2}", "\\left(2\\sqrt{2}\\right)", "(2*sqrt(2))"],
  // R1096 (F671): a product, by ×, · or factors side by side, comes bracketed, so the next key takes all of it
  ["2\\times10^{-9}", "\\left(2\\times10^{-9}\\right)", "(2*10^(-9))"],
  ["4.7\\times10^{-6}", "\\left(4.7\\times10^{-6}\\right)", "(4.7*10^(-6))"],
  ["3\\times10^{3}", "\\left(3\\times10^{3}\\right)", "(3*10^3)"],
  ["3\\sqrt{2}", "\\left(3\\sqrt{2}\\right)", "(3*sqrt(2))"],
  ["2x^{2}", "\\left(2x^{2}\\right)", "(2*x^2)"],
  // a number with a power before a fraction is no mixed number (tidy drops the dot there)
  ["2^{x}\\frac{1}{3}", "\\left(2^{x}\\frac{1}{3}\\right)", "(2^x*(1/3))"],
  ["2^{x}\\frac{\\pi}{7}", "\\left(2^{x}\\frac{\\pi}{7}\\right)", "(2^x*(pi/7))"],
  ["2^x\\frac{1}{3}", "\\left(2^x\\frac{1}{3}\\right)", "(2^x*(1/3))"],
  ["2\\pi", "\\left(2\\pi\\right)", "(2*pi)"],
  ["x\\cdot y", "\\left(x\\cdot y\\right)", "(x*y)"],
  ["\\frac{1}{2}x", "\\left(\\frac{1}{2}x\\right)", "((1/2)*x)"],
  ["2\\left(x+1\\right)", "\\left(2\\left(x+1\\right)\\right)", "(2*(x+1))"],
  ["x\\left(x+1\\right)", "\\left(x\\left(x+1\\right)\\right)", "(x*(x+1))"],
  // R67: a CAS result drawn by tidy keeps the constant i, and the letters e and i stay the names e_ and i_
  [tidyGiacLatex("2+3*i"), "\\left(2+3\\imaginaryI\\right)", "(2+3*i)"],
  [tidyGiacLatex("\\mathrm{e\\_}\\cdot 2+e^{1}"), "\\left(e\\cdot 2+\\exponentialE^{1}\\right)", "(e_*2+exp(1))"],
  [tidyGiacLatex("\\mathrm{i\\_}\\cdot i"), "\\left(i\\imaginaryI\\right)", "(i_*i)"],
];

describe("resultToEntry", () => {
  for (const [display, entry, giac] of cases)
    it(display, () => {
      expect(resultToEntry(display)).toBe(entry);
      expect(latexToGiac(entry).replace(/\s/g, "")).toBe(giac);
    });
});

// R1096: one term already: no bracket is added (and none twice: `-\frac{5}{6}` above has one pair)
const oneFactor = [
  "5", "0.75", "4\\,700\\,000", "12\\text{'}345", "4{,}5", "\\pi", "x", "\\frac{5}{6}", "\\sqrt{2}", "\\sqrt[3]{2}", "x^{2}", "x^2", "10^{3}", "x_{1}^{2}",
  "\\exponentialE^{2}", "\\left(x+1\\right)^{2}", "\\left|2x\\right|", "\\begin{pmatrix}2x & 1 \\\\ 3 & 4\\end{pmatrix}", "[1,2]", "[\\frac{1}{2},2\\sqrt{2}]",
  "2\\frac{5}{6}", "\\log_{2}\\left(8\\right)", "\\sin^{2}\\left(x\\right)", "\\ln\\left(2\\right)", "\\arcsin\\left(x\\right)", "\\operatorname{gamma}\\left(x\\right)^{2}", "\\mathrm{ab}", "5!", "30^{\\circ}", "\\frac{1}{2},\\frac{1}{3}",
  "4.7\\,\\class{pfx}{\\mathrm{k}}",
  // Giac's latex() of one function call (probe 2026-12-28): erf, max, Γ, sec
  "\\mathrm{erf}\\left(x\\right)", "\\mathrm{max}\\left(x,y\\right)", "\\Gamma\\left(x\\right)", "\\sec\\left(x\\right)",
];

describe("resultToEntry, one term", () => {
  for (const drawn of oneFactor) it(`${drawn} gets no bracket`, () => expect(resultToEntry(drawn)).toBe(drawn));
});

// R746: an exact result drawn as a fraction, root, power or matrix goes on the line as its maths; the drawn LaTeX
// (as the probe of 2026-11-19 read it from Session.display) must parse to the chip's exact value (derived).
const plain: [string, string, string][] = [
  // drawn, entry latex, Giac text our parser makes of it
  ["\\frac{5}{6}", "\\frac{5}{6}", "5/6"],
  ["-\\frac{5}{6}", "\\left(-\\frac{5}{6}\\right)", "(-5/6)"], // Home's fraction form
  ["\\frac{\\mathrm{-5}}{6}", "\\frac{-5}{6}", "(-5)/6"], // CAS
  ["\\frac{1}{300000000000000000000}", "\\frac{1}{300000000000000000000}", "1/300000000000000000000"],
  ["2\\sqrt{2}", "\\left(2\\sqrt{2}\\right)", "(2*sqrt(2))"],
  ["3\\times10^{3}", "\\left(3\\times10^{3}\\right)", "(3*10^3)"],
  ["2x^{2}", "\\left(2x^{2}\\right)", "(2*x^2)"],
  ["\\mathrm{e}^{2}", "\\exponentialE^{2}", "exp(2)"],
  ["x^{2}+1", "\\left(x^{2}+1\\right)", "(x^2+1)"],
  ["\\frac{1+2\\mathrm{i}}{2}", "\\frac{1+2\\imaginaryI}{2}", "(1+2*i)/2"],
  ["\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}", "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}", "[[1,2],[3,4]]"],
  [
    "\\begin{pmatrix}\\mathrm{-2} & 1 \\\\ \\frac{3}{2} & \\frac{\\mathrm{-1}}{2}\\end{pmatrix}",
    "\\begin{pmatrix}-2 & 1 \\\\ \\frac{3}{2} & \\frac{-1}{2}\\end{pmatrix}",
    "[[-2,1],[3/2,(-1)/2]]",
  ],
  // a CAS vector (Giac's latex([1/2,1/3]), latex([-1/2,sqrt(2)]), latex([x^2,1/2])): a bracket group the caret enters
  ["[\\frac{1}{2},\\frac{1}{3}]", "\\left[\\frac{1}{2},\\frac{1}{3}\\right]", "[1/2,1/3]"],
  ["[\\frac{\\mathrm{-1}}{2},\\sqrt{2}]", "\\left[\\frac{-1}{2},\\sqrt{2}\\right]", "[(-1)/2,sqrt(2)]"],
  ["[x^{2}-1,\\frac{1}{2}]", "\\left[x^{2}-1,\\frac{1}{2}\\right]", "[x^2-1,1/2]"],
  ["[1,2]", "\\left[1,2\\right]", "[1,2]"],
];
// a chip still: no structure, a rounded or mixed drawing, a name or anything outside the plain maths
const chip = ["5", "0.833333333333", "\\pi", "2\\frac{5}{6}", "-2\\frac{5}{6}", "\\frac{ab}{2}", "\\sqrt{\\mathrm{undef}}", "\\ln\\left(2\\right)^{2}", "[[1,2],[3,4]]", "\\frac{1}{2},\\frac{1}{3}", "[\\frac{1}{2},\\ln\\left(2\\right)]", "[1,]"];

describe("exactMaths", () => {
  for (const [drawn, entry, giac] of plain)
    it(drawn, () => {
      expect(exactMaths(drawn)).toBe(entry);
      expect(latexToGiac(entry).replace(/\s/g, "")).toBe(giac);
    });
  for (const drawn of chip) it(`${drawn} stays a chip`, () => expect(exactMaths(drawn)).toBeUndefined());
});

// R1102 (F681): which picked chips a key puts in brackets when it raises them
describe("chipNeedsBrackets", () => {
  const chip = (shown: string): string => `\\res{1}{${shown}}`;
  for (const shown of ["-1.5", "3+4\\mathrm{i}", "4\\mathrm{i}", "6.67\\times10^{-10}", "\\mathrm{ab}\\,x^{2}", "-2\\tfrac{1}{2}", "-1{,}5", "1.5\\pm0.1", `-5${unitLatex("km")}`, `39.5\\pm1.2${unitLatex("m²")}`])
    it(`${shown} needs them`, () => expect(chipNeedsBrackets(chip(shown))).toBe(true));
  for (const shown of ["1.5", "1\\,234.5", "1{,}5", "\\pi", "x", "2\\tfrac{1}{2}", "\\left(x+1\\right)^{2}", "\\begin{pmatrix}-1 & 2\\end{pmatrix}", `5${unitLatex("km")}`, `4.7\\,\\class{pfx}{\\mathrm{k}}${unitLatex("Ω")}`])
    it(`${shown} reads as one term`, () => expect(chipNeedsBrackets(chip(shown))).toBe(false));
  for (const other of ["\\const{G}{G}", "\\ans", "\\unit{m}{\\mathrm{m}}", "-", "7", `${chip("-1")}+1`])
    it(`${other} is no result chip`, () => expect(chipNeedsBrackets(other)).toBe(false));
});

// R1124 (F688): what × or ÷ beside a chip would cut
describe("drawnSum", () => {
  it.each(["3+4\\mathrm{i}", "-1.5\\pm0.1", "1.5\\pm0.1", "x+1", "\\frac{1}{2}-\\sqrt{2}", "2\\times10^{-10}+1", "-3+4\\,\\mathrm{i}"])("%s is a sum", (s) => {
    expect(drawnSum(s)).toBe(true);
  });
  it.each(["-1.5", "2\\times10^{-10}", "2\\times-3", "3\\sqrt{2}", "\\mathrm{-5}", "\\frac{1+x}{2}", "\\left(1+x\\right)^{2}", "5\\measuredangle-0.9", "5\\mathbin{\\measuredangle}-0.9", "5\\mathbin{\\measuredangle}0.9", "10^{-7}"])("%s is no sum", (s) => {
    expect(drawnSum(s)).toBe(false);
  });
});
