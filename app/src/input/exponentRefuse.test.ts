// SPDX-License-Identifier: GPL-3.0-or-later
// R1099 (F674): a relation at the top level of an exponent is refused in words that name ▶, and a unit or prefix chip
// after a complete term reads the same line as the chip alone. x^{2=4} was read as x^(2=4); −x^{2=−4} then solved to 1.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "./latex-to-giac.ts";

const why = (sign: string): string => `${sign} cannot stand in an exponent: press ▶ first`;

describe("R1099: a relation in an exponent is refused", () => {
  it.each([
    ["x^{2=4}", "="],
    ["-x^{2=-4}", "="],
    ["x^{x^{2=4}}", "="], // nested
    ["x^{{2=4}}", "="],
    ["x^{1+a=4}+1", "="],
    ["\\sin^{2=1}\\left(x\\right)", "="], // a function's power
    ["\\ln^{2=1}x", "="],
    ["x^{2<4}", "<"],
    ["x^{2>4}", ">"],
    ["x^{a\\ne1}", "≠"],
    ["x^{a\\le1}", "≤"],
    ["x^{a\\ge1}", "≥"],
    ['2\\char"5E {x=4}', "="], // the one-line caret
    ['2\\char"5E -{x<4}', "<"],
  ])("%s", (latex, sign) => {
    expect(() => latexToGiac(latex)).toThrow(why(sign));
  });

  it.each([
    ["x^2=4", "x^2=4"],
    ["x^{2}=4", "x^2=4"],
    ["x^{\\left(a=1\\right)}", "x^(a=1)"], // the user's own brackets
    ["x^{\\sum_{n=1}^{3}n}", "x^sum(n,n,1,3)"], // Σ's n=1 is the template's
  ])("control: %s", (latex, giac) => {
    expect(latexToGiac(latex)).toBe(giac);
  });

  it.each([
    "x^{\\begin{cases}1&\\text{if }x=1\\\\2&\\text{if }x<1\\end{cases}}",
    "x^{\\operatorname{when}\\left(x=1,2,3\\right)}",
    "x^{a==1}", // R18: a test, a value
  ])("control: a test inside an exponent is read: %s", (latex) => {
    expect(() => latexToGiac(latex)).not.toThrow();
  });
});

const F = "\\unit{F}{\\mathrm{F}}";
const k = "\\pfx{k}{\\mathrm{k}}";
const unit = (name: string): string => `${name} is a unit: units come with the unit view`;

describe("R1099: a unit or prefix chip after a complete term reads the unit line", () => {
  it.each([
    `2${F}`,
    `x^2${F}`,
    `\\frac{1}{2}${F}`,
    `5\\%${F}`,
    `1/2${F}`,
    `\\left(2+3\\right)${F}`,
    `\\sin x${F}`,
    `\\sin\\left(2${F}\\right)`,
    `x^{2${F}}`,
    `\\int_{0}^{1}x${F}dx`,
    `2\\measuredangle30${F}`,
  ])("%s", (latex) => {
    expect(() => latexToGiac(latex)).toThrow(unit("F"));
  });
  it("a prefix", () => expect(() => latexToGiac(`2${k}`)).toThrow(unit("k")));
  it("control: the chip alone and after ×, as before", () => {
    expect(() => latexToGiac(F)).toThrow(unit("F"));
    expect(() => latexToGiac(`2\\times${F}`)).toThrow(unit("F"));
  });
});
