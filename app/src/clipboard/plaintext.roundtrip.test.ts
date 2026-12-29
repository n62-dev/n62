// SPDX-License-Identifier: GPL-3.0-or-later
// R1097f1 (F672): what an export writes for a picked chip is what the row computed. For each chip value beside each construct
// that may bind to it, the app's own parser reads the exported LaTeX as it reads the line with the chip written in brackets.
// Where both neighbours are neutral (a sum, a relation, a bracket) the chip stays bare: plaintext.test.ts holds those rows.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { exportLatex } from "./plaintext.ts";

const VALUES = ["-1.5", "3+4\\imaginaryI", "a+b", "6.67\\times10^{-10}", "ab x"];
const CARET = '\\char"5E ';
const POLAR = "\\mathbin{\\measuredangle}";

/** [the line before the chip, the line after it] */
const BOUND: readonly (readonly [string, string])[] = [
  // after the chip
  ["", "^{2}"], ["", `${CARET}2`], ["", "!"], ["", "\\%"], ["", "\u2030"], ["", "\\times2"], ["", "\\cdot2"], ["", "\\div2"], ["", "/2"],
  ["", "\\bmod7"], ["", `${POLAR}30`], ["", "\\left|-2\\right|"], ["", "\\left(y+1\\right)"], ["", "y"], ["", "\\pi"], ["", "\\sqrt{2}"], ["", "\\frac{1}{3}"],
  ["", "\\sin\\left(y\\right)"], ["", "\\int_{0}^{1}t\\,\\mathrm{d}t"], ["", "\\sum_{k=1}^{3}k"], ["", "\\prod_{k=1}^{3}k"], ["", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}"],
  // before the chip
  ["5-", ""], ["-", ""], ["5\\times", ""], ["5\\cdot", ""], ["5\\div", ""], ["5/", ""], ["5\\bmod", ""], [`5${POLAR}`, ""], [`5${CARET}`, ""],
  ["\\left|-2\\right|", ""], ["\\left(y+1\\right)", ""], ["y", ""], ["\\pi", ""], ["\\sqrt{2}", ""], ["\\frac{1}{3}", ""], ["y^{2}", ""], ["3!", ""], ["3\\%", ""],
  ["\\int_{0}^{1}", "\\,\\mathrm{d}t"], ["\\sum_{k=1}^{3}", ""],
  // both sides, the one-line entry's caret between two powers, and a neutral neighbour on one side only
  [`2${CARET}`, `${CARET}2`], ["5-", "^{2}"], ["5\\div", "!"], ["1+", "\\times2"], ["y=", "^{2}"], ["5-", "+1"], ["\\left(", "^{2}\\right)"], ["\\left|", "!\\right|"],
];

describe("an exported chip reads back as the row computed it (F672)", () => {
  it.each(VALUES)("%s beside every construct that may bind to it", (v) => {
    for (const [before, after] of BOUND) {
      const line = `${before}\\res{1}{${v}}${after}`;
      expect(latexToGiac(exportLatex(line)), line).toBe(latexToGiac(`${before}\\left(${v}\\right)${after}`));
    }
  });

  it.each(VALUES)("%s as the bare argument of a power or a root", (v) => {
    for (const [before, after] of [["2^", ""], ["2^", "!"], ["2^", "+1"], ["\\sqrt", ""], ["\\sqrt", "^{2}"], ["\\sqrt[3]", "y"]] as const) {
      const line = `${before}\\res{1}{${v}}${after}`;
      // the same brackets where the export writes them; a group alone says the same
      const written = [`${before}{${v}}${after}`, `${before}{\\left(${v}\\right)}${after}`].map((s) => latexToGiac(s));
      expect(written, line).toContain(latexToGiac(exportLatex(line)));
    }
  });
});
