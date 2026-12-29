// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's checks (test/entrysweep/checks.ts) on hand-made before/after pairs, one that must fail and one that must
// pass per check; the failing ones come from bug list 5 (2026-11-28): `(3/4)⁻¹ ⌫ ⌫ ⌫` dead presses, `par(520)`, x⁻¹ then ⌫. Also the
// generator (test/entrysweep/gen.ts): the keys come from spec/keyboard.yaml and a seed gives the same sequences. (Here, not beside
// checks.ts: Vitest reads src/ and scripts/, and Playwright would take a *.test.ts under test/ for one of its own.)
import { describe, expect, it } from "vitest";
import {
  badScript, deadPress, digitsDropped, drainLimit, drainProblem, enterProblem, g2Walk, bracketKept, walkBack, gluedDigits, lineProblem, looseSeparators, pasteGlued, powerTaken, separatorLeft, strayLeft, straysOf, sweepDigitsDropped, sweepTyped,
  type Snap,
} from "../test/entrysweep/checks.ts";
import { CLIPS, generate, keysOf, PALETTE, pressName, pressOf, tapsOf } from "../test/entrysweep/gen.ts";
import { GATE_SEED } from "../test/entrysweep/gate.ts";
import { compare, gateScope, shrinkPresses, type Failure, type Known } from "../test/entrysweep/known.ts";

const at = (value: string, pos: number, last = pos, selTex = "", sel = `[[${pos},${pos}]]`): Snap => ({ value, pos, last, sel, selTex });
const PH = "\\placeholder{}";
const BASE = "\\left(\\frac34\\right)^{-1}";
const PAR = (x: string): string => `\\operatorname{par}\\left(${x}\\right)`;

describe("s1: the line parses in MathLive and the caret is inside it", () => {
  it("fails on a half pair and on a caret past the end", () => {
    expect(lineProblem(at("\\left(3", 2))).toMatch(/cannot parse/);
    expect(lineProblem(at("12", 3, 2))).toMatch(/outside/);
  });
  it("passes a line of the keys' own commands (\\exponentialE, which MathLive's SSR build does not know)", () => {
    expect(lineProblem(at("\\exponentialE^{\\placeholder{}}\\times2\\imaginaryI", 2, 6))).toBeUndefined();
  });
});

describe("s2: what Enter adds", () => {
  const e = { line: "\\sin\\left(\\placeholder{}\\right)", bad: true, after: "", rows: 0, rowsAfter: 1, input: "\\sin\\left(\\placeholder{}\\right)" };
  it("fails a result for a line with an empty box, and a row whose input is not the line", () => {
    expect(enterProblem({ ...e, status: "done" })).toMatch(/status done/);
    expect(enterProblem({ ...e, bad: false, line: "5\\times5", input: "5\\times536", status: "done" })).toMatch(/is not the line/);
    expect(enterProblem({ ...e, rowsAfter: 0, after: "" })).toMatch(/no row, but the line changed/);
  });
  it("passes an error row that keeps the line (R154, R899) and a refusal that keeps the line", () => {
    expect(enterProblem({ ...e, status: "error", after: e.line })).toBeUndefined();
    expect(enterProblem({ ...e, rowsAfter: 0, after: e.line })).toBeUndefined();
  });
  it("fails an error row whose line was emptied (R899)", () => {
    expect(enterProblem({ ...e, status: "error" })).toMatch(/not kept/);
  });
});

describe("b1: no dead ⌫ away from the line's edge", () => {
  it("fails the bracket base's stuck ⌫ (bug list 5: (3/4)⁻¹ ⌫ ⌫ ⌫ moved the caret only)", () => {
    expect(deadPress(at(BASE, 11), at(BASE, 7, 11), "deleteBackward")).toMatch(/only moved/);
    expect(deadPress(at(BASE, 7, 11), at(BASE, 7, 11), "deleteBackward")).toMatch(/did nothing/);
  });
  it("passes a ⌫ that changes the line, one that selects a node, and ⌫ at the line's start", () => {
    expect(deadPress(at(BASE, 11), at("\\left(\\frac34\\right)", 7), "deleteBackward")).toBeUndefined();
    expect(deadPress(at(BASE, 11), at(BASE, 11, 11, "\\frac34", "[[1,6]]"), "deleteBackward")).toBeUndefined();
    expect(deadPress(at("12", 0, 2), at("12", 0, 2), "deleteBackward")).toBeUndefined();
  });
});

describe("b2: at most one typed digit per press", () => {
  it("fails two digits for one ⌫", () => expect(digitsDropped(at("5\\times123", 6), at("5\\times1", 4), sweepTyped)).toMatch(/2 typed digits/));
  it("passes one digit, a selection deleted, and a 10ˣ's own 10", () => {
    expect(digitsDropped(at("123", 3), at("12", 2), sweepTyped)).toBeUndefined();
    expect(digitsDropped(at("123", 3, 3, "123", "[[0,3]]"), at("", 0), sweepTyped)).toBeUndefined();
    expect(digitsDropped(at("5\\times10^{\\placeholder{}}", 6), at("5", 1), sweepTyped)).toBeUndefined();
  });
  it("in the sweep, passes a 6 typed between 10ˣ's 10 and its power and deleted (106^□ to 10^□), and fails 2 typed digits", () => {
    expect(sweepDigitsDropped(at("106^{\\placeholder{}}", 3), at("10^{\\placeholder{}}", 2))).toBeUndefined();
    expect(sweepDigitsDropped(at("5\\times123", 6), at("5\\times1", 4))).toMatch(/2 typed digits/);
  });
});

describe("b3: no digits of two boxes side by side", () => {
  it("fails par(520) (bug list 5: par(5,20) ⌫ at the 2)", () => expect(gluedDigits(PAR("5,20"), PAR("520"))).toMatch(/5 and 20/));
  it("passes a box emptied, and MathLive's \\frac38 for \\frac{3}{8} (its one-character boxes lose their braces)", () => {
    expect(gluedDigits("\\frac{5}{2}", "\\frac{5}{\\placeholder{}}")).toBeUndefined();
    expect(gluedDigits("\\frac{3}{8\\begin{pmatrix}\\placeholder{}\\end{pmatrix}}", "\\frac38")).toBeUndefined();
    expect(gluedDigits("\\frac{1}{1\\emark}", "\\frac11")).toBeUndefined();
    expect(gluedDigits("\\frac{3}{8}", "38")).toMatch(/3 and 8/);
  });
  // R973: ∫'s `\,` read as par's comma made night 298's `0∫□d□4` ⌫ → 04 a glue, though 04 is the line the user typed before the key
  const INT = (a: string, b: string): string => `\\int_{${PH}}^{${PH}}${a}\\,\\mathrm{d}${b}`;
  it("fails ∫'s integrand and variable glued (5 d 3 to 53), passes a whole ∫ taken back from between two digits of the line (R973)", () => {
    expect(gluedDigits(INT("5", "3"), "53")).toMatch(/5 and 3/);
    expect(gluedDigits(`0${INT(PH, PH)}4`, "04")).toBeUndefined();
    expect(gluedDigits(`0${INT("5", PH)}4`, "04")).toBeUndefined();
  });
  // R989 (night 303): a table's `\\` and `&` read as par's comma made `3(□;□)3` ⌫ → 33 a glue, though 33 is the line before the key;
  // and a list's typed comma, which ⌫ right after it deletes as any leaf (rule 1), as a box mark
  it("fails two cells glued (5;3 to 53), passes a whole table taken back from between two digits of the line (R989)", () => {
    const VEC = (a: string, b: string): string => `\\begin{pmatrix}${a}\\\\ ${b}\\end{pmatrix}`;
    const M22 = `\\begin{pmatrix}${PH} & ${PH}\\\\ ${PH} & ${PH}\\end{pmatrix}`;
    expect(gluedDigits(VEC("5", "3"), VEC("53", PH))).toMatch(/5 and 3/);
    expect(gluedDigits(`\\begin{pmatrix}5 & 3\\end{pmatrix}`, `\\begin{pmatrix}53\\end{pmatrix}`)).toMatch(/5 and 3/);
    expect(gluedDigits(`3${VEC(PH, PH)}3`, "33")).toBeUndefined();
    expect(gluedDigits(`6${M22}4`, "64")).toBeUndefined();
  });
  it("fails par's comma deleted (par(1,16) to par(116)), passes a list's comma deleted ({1,16} to {116}) (R989)", () => {
    expect(gluedDigits(PAR("1,16"), PAR("116"))).toMatch(/1 and 16/);
    expect(gluedDigits("\\left\\{1,16\\right\\}", "\\left\\{116\\right\\}")).toBeUndefined();
    expect(gluedDigits("\\left\\{\\operatorname{par}\\left(1,16\\right)\\right\\}", "\\left\\{\\operatorname{par}\\left(116\\right)\\right\\}")).toMatch(/1 and 16/);
  });
});

describe("b4: the presses to the empty line", () => {
  it("fails more than the last offset + 1, and a line that never empties", () => {
    expect(drainProblem(9, 5, true)).toMatch(/at most 6/);
    expect(drainProblem(8, 5, false)).toMatch(/never reached/);
  });
  it("passes within the bound", () => expect(drainProblem(6, 5, true)).toBeUndefined());
  it("a long line (last offset 70) gets at least 71 presses, and 71 on an empty line passes", () => {
    expect(drainLimit(70)).toBeGreaterThanOrEqual(71);
    expect(drainProblem(71, 70, true)).toBeUndefined();
  });
});

describe("b5: a separator goes only with its node", () => {
  it("counts the loose separators", () => {
    expect(looseSeparators(PAR("5,20"))).toBe(0);
    expect(looseSeparators(`1,2+${PAR("3;4")}`)).toBe(1);
    expect(looseSeparators("\\left\\{1,2\\right\\}")).toBe(1);
  });
  it("fails par's separator left behind (par(5,20) to 5,20)", () => expect(separatorLeft(at(PAR("5,20"), 3), at("5,20", 1))).toMatch(/left its node/));
  it("passes a typed comma deleted and par's own kept", () => {
    expect(separatorLeft(at("1,2", 2), at("1,", 2))).toBeUndefined();
    expect(separatorLeft(at(PAR("5,20"), 6), at(PAR("5,2"), 5))).toBeUndefined();
  });
});

describe("b7: no stray left by a ⌫ (R958)", () => {
  it("reads a □ base beside a filled one (F506) and a caret without its base (F502)", () => {
    for (const l of [`8${PH}^{-1}`, `10\\ans${PH}^{${PH}}`, `\\log\\left(\\left(${PH}\\right)${PH}^{-1}\\right)`]) expect(straysOf(l)).toContain("a □ base beside a filled one");
    expect(straysOf(`\\sin\\left(\\char"5E \\right)`)).toContain("a caret ^ without a base");
    // (a matrix's first cell is its own base; a □ after the whole matrix stands beside it)
    expect(straysOf(`\\begin{pmatrix}${PH}^2\\end{pmatrix}`)).toEqual([]);
    expect(straysOf(`\\begin{pmatrix}5\\end{pmatrix}${PH}^2`)).toContain("a □ base beside a filled one");
  });
  it("passes a □ base after an operator, a box's start or an empty box", () => {
    for (const l of [`2\\cdot${PH}^{2}`, `2+${PH}^{2}`, `\\left|${PH}^{2}\\right|`, `\\frac{1}{${PH}}^{2}`, `${PH}^{${PH}}`, `${PH}${PH}^{2}`]) expect(straysOf(l)).toEqual([]);
  });
  it("fails only a stray the line before did not have", () => {
    expect(strayLeft(at("8D^{-1}", 2), at(`8${PH}^{-1}`, 2))).toMatch(/beside a filled one/);
    expect(strayLeft(at(`\\sin\\left(\\left(${PH}\\right)\\char"5E \\right)`, 4), at(`\\sin\\left(\\char"5E \\right)`, 2))).toMatch(/caret/);
    expect(strayLeft(at(`8${PH}^{-1}`, 2), at(`8${PH}^{-1}`, 1))).toBeUndefined();
    expect(strayLeft(at("8D^{-1}", 2), at("8^{-1}", 1))).toBeUndefined();
    // (R1020: ⌫ right after asin brings back the lone ^ that stood before it; a ^ that line had not alone still counts)
    const asin = at(`\\arcsin\\left(${PH}\\right)\\char"5E `, 1);
    expect(strayLeft(asin, at('\\char"5E ', 0), at('\\char"5E ', 0))).toBeUndefined();
    expect(strayLeft(asin, at('\\char"5E ', 0), at("", 0))).toMatch(/caret/);
    expect(strayLeft(asin, at('\\char"5E ', 0))).toMatch(/caret/);
  });
  // R973: nights 296 and 298 read a typed = and the unit day as a template's mark (`\tfrac{0=}{□}`, the unit line's `1\mathrm{d}`)
  it("fails a template's = or → without its box, passes a typed = at a box's edge (R973)", () => {
    for (const l of [`\\sum_{k=}^{${PH}}\\left(${PH}\\right)`, `\\left.2\\right|_{=${PH}}`, `\\lim_{x\\to}\\left(${PH}\\right)`, `\\lim_{\\to 0}x`, `\\sum_{k==1}^{2}k`])
      expect(straysOf(l)).toContain("a box lost next to →, = or }");
    expect(strayLeft(at(`5\\tfrac{0=\\begin{pmatrix}${PH}\\end{pmatrix}}{${PH}}`, 9), at(`5\\tfrac{0=}{${PH}}`, 7))).toBeUndefined();
    expect(straysOf(`\\frac{=2}{${PH}}`)).toEqual([]);
  });
  it("fails ∫'s d without its variable, passes the unit day (R973)", () => {
    for (const l of [`\\int_{1}^{2}x\\,\\mathrm{d}`, `\\frac{\\int_{1}^{2}x\\,\\mathrm{d}}{2}`]) expect(straysOf(l)).toContain("∂ or d without its box");
    expect(strayLeft(at(`1\\frac{\\mathrm{d}}{\\class{pas-empty}{\\square}}`, 2), at("1\\mathrm{d}", 2))).toBeUndefined();
  });
});

// R1050 (F577): Home `tan 3 EQ ⌫ ( ) ⌫ , 6 ◀ ⌫` leaves `tan(3,)`: the typed comma is no box mark (R973), only EQ's and ∥'s own is
describe("b7: a typed comma next to a bracket is no lost box (R1050)", () => {
  const EQ = (x: string): string => `\\operatorname{EQ}\\left(${x}\\right)`;
  it("passes the typed comma Del or ⌫ leaves in a bracket or a list", () => {
    expect(strayLeft(at("\\tan\\left(3,6\\right)", 4), at("\\tan\\left(3,\\right)", 4))).toBeUndefined();
    expect(strayLeft(at("\\left(1,2\\right)", 4), at("\\left(1,\\right)", 4))).toBeUndefined();
    expect(strayLeft(at("\\left\\{1,2\\right\\}", 4), at("\\left\\{1,\\right\\}", 4))).toBeUndefined();
    expect(strayLeft(at("\\left(1,2\\right)", 2), at("\\left(,2\\right)", 2))).toBeUndefined();
  });
  it("still fails EQ's and ∥'s comma without its box, a lost box included", () => {
    expect(strayLeft(at(EQ("3,4"), 8), at(EQ("3,"), 8))).toMatch(/EQ without a box/);
    expect(strayLeft(at(PAR("1,2"), 8), at(PAR(",2"), 8))).toMatch(/EQ without a box/);
    expect(strayLeft(at(EQ("1,2"), 8), at(EQ(","), 8))).toMatch(/EQ without a box/);
    expect(strayLeft(at(EQ("1,2"), 8), at(`${EQ(",")}+\\left(1,\\right)`, 8))).toMatch(/EQ without a box/);
    expect(straysOf(EQ(`${PH},${PH}`))).toEqual([]);
  });
});

describe("b9: one exponent, on a base (R1094)", () => {
  it("fails on a key typed between a digit and its exponent (F668)", () => {
    expect(badScript(at("3^2", 1), at("3+^2", 2))).toMatch(/without a base/);
    expect(badScript(at("3^2", 1), at("3\\times^2", 2))).toMatch(/without a base/);
    expect(badScript(at("3^2", 1), at("3^2^2", 2))).toMatch(/two exponents/);
    expect(badScript(at("3^{-1}", 1), at("3^{2}^{-1}", 2))).toMatch(/two exponents/);
  });
  it("passes a bracketed base, a □ base, a power in an exponent, the one-line caret with a base and a line that had it", () => {
    expect(badScript(at("3^2", 1), at("\\left(3+1\\right)^2", 3))).toBeUndefined();
    expect(badScript(at("", 0), at("\\times\\placeholder{}^2", 1))).toBeUndefined();
    expect(badScript(at("3^2", 1), at("3^{2^2}", 2))).toBeUndefined();
    expect(badScript(at("3{,}^2", 1), at("3{,}5^2", 2))).toBeUndefined();
    expect(badScript(at("+^2", 1), at("+^21", 2))).toBeUndefined();
  });
  it("fails on a key that leaves a one-line caret with no base, and passes one with a base (R1100, F675)", () => {
    const C = '\\char"5E ';
    for (const line of [`2-${C}2`, `${C}2`, `2+${C}`, `2\\times${C}2`, `2\\div${C}2`, `2=${C}2`, `2,${C}2`, `2${C}${C}2`, `\\left(${C}2\\right)`, `x\\rightarrow${C}2`, `5\\mathbin{\\blacktriangleright}${C}2`])
      expect(badScript(at("", 0), at(line, 1)), line).toMatch(/without a base/);
    for (const line of [`2${C}2`, `2-\\left(${PH}\\right)${C}2`, `${PH}${C}2`, `a${C}`, `5!${C}2`, `30\\degree${C}2`, `\\pi${C}2`, `\\sin\\left(2\\right)${C}2`, `3{,}${C}2`, `\\frac12${C}2`])
      expect(badScript(at("", 0), at(line, 1)), line).toBeUndefined();
  });
});

describe("b8: a bracket keeps its power (R1059)", () => {
  const PW = "\\left(-3\\right)^2";
  it("fails on a key that made itself the power's base (F591)", () => {
    expect(powerTaken(at(PW, 4), at("\\left(-3\\right)+^2", 5))).toMatch(/lost its power/);
    expect(powerTaken(at("\\sin\\left(1\\right)^{2}", 4), at("\\sin\\left(1\\right)7^2", 5))).toMatch(/lost its power/);
  });
  it("passes a key in the bracket, in the exponent or after the power, a plain digit base, and a replaced selection", () => {
    expect(powerTaken(at(PW, 3), at("\\left(-37\\right)^2", 4))).toBeUndefined();
    expect(powerTaken(at(PW, 5), at("\\left(-3\\right)^{72}", 6))).toBeUndefined();
    expect(powerTaken(at(PW, 7), at("\\left(-3\\right)^2+1", 9))).toBeUndefined();
    expect(powerTaken(at("3^2", 1), at("35^2", 2))).toBeUndefined();
    expect(powerTaken(at(PW, 7, 7, PW, "[[0,7]]"), at("7", 1))).toBeUndefined();
  });
  it("b8 (R1059f1): a matrix, piecewise, a root or a fraction keeps its power too", () => {
    const taken: [string, string][] = [
      ["\\begin{pmatrix}1\\end{pmatrix}^2", "\\begin{pmatrix}1\\end{pmatrix}5^2"],
      ["\\begin{cases}1&\\text{if }x\\end{cases}^{2}", "\\begin{cases}1&\\text{if }x\\end{cases}+1^{2}"],
      ["\\sqrt2^2", "\\sqrt25^2"],
      ["\\sqrt[3]{\\sqrt2}^2", "\\sqrt[3]{\\sqrt2}5^2"],
      ["\\frac12^2", "\\frac125^2"],
      ["\\tfrac{\\pi}{\\sqrt{2}}_1^2", "\\tfrac{\\pi}{\\sqrt{2}}5_1^2"],
      ["\\frac\\pi{2}^{\\placeholder{}}", "\\frac\\pi{2}5^{\\placeholder{}}"],
    ];
    for (const [b, a] of taken) expect(powerTaken(at(b, 1), at(a, 2)), b).toMatch(/lost its power/);
    // kept: the key went into the box, or wrapped the box with its power; no power to lose
    expect(powerTaken(at("\\sqrt2^2", 1), at("\\sqrt{25}^2", 2))).toBeUndefined();
    expect(powerTaken(at("\\frac12^2", 1), at("\\frac{\\frac12^2}{\\placeholder{}}", 2))).toBeUndefined();
    expect(powerTaken(at("\\sqrt{x^2}", 1), at("\\sqrt{x^2}5", 2))).toBeUndefined();
    expect(powerTaken(at("\\frac12", 1), at("\\frac125^2", 2))).toBeUndefined();
  });
});

describe("b6g: ⌫ after a key, the G2 way (R957)", () => {
  /** A walk: the lines after each ⌫, all checked in turn; the first failure. */
  const walk = (before: Snap, key: Snap, ...steps: Snap[]): string | undefined => {
    for (let i = 1; i <= steps.length; i++) {
      const why = g2Walk(before, key, steps.slice(0, i));
      if (why !== undefined) return why;
    }
    return undefined;
  };
  it("passes the G2 walks: 5 x² (into the exponent, 2, □, 5), 5 x⁻¹ (1, then −), 7 10ˣ (the power, then ×), ᴇ, line entry 5 x⁻¹ (the key's bracket stays, A4)", () => {
    expect(walk(at("5", 1), at("5^2", 4), at("5^2", 3), at(`5^{${PH}}`, 3, 4, PH, "[[2,3]]"), at("5", 1))).toBeUndefined();
    expect(walk(at("5", 1), at("5^{-1}", 5), at("5^{-1}", 4), at("5^{-}", 3), at(`5^{${PH}}`, 3, 4, PH, "[[2,3]]"), at("5", 1))).toBeUndefined();
    expect(walk(at("7", 1), at(`7\\times10^{${PH}}`, 5, 6, PH, "[[4,5]]"), at("7\\times", 2), at("7", 1))).toBeUndefined();
    expect(walk(at("", 0), at("1\\emark", 2), at("1", 1), at("", 0))).toBeUndefined();
    expect(walk(at("5", 1), at("\\left(5\\right)^{-1}", 7), at("\\left(5\\right)^{-1}", 6), at("\\left(5\\right)^{-}", 5), at(`\\left(5\\right)^{${PH}}`, 5, 6, PH, "[[4,5]]"), at("\\left(5\\right)", 3))).toBeUndefined();
  });
  it("fails a forged orphan step (an exponent left with no base, a caret ^ alone), a deleted 5 that stood before the key, and a walk past its bound", () => {
    expect(walk(at("5", 1), at("5^2", 4), at("^2", 2))).toMatch(/without a base/);
    expect(walk(at("5", 1), at("5\\char\"5E 2", 3), at("5\\char\"5E", 2), at("\\char\"5E", 1))).toMatch(/caret \^ without a base/);
    expect(walk(at("5", 1), at("5^2", 4), at(`${PH}^2`, 1, 4, PH, "[[0,1]]"))).toMatch(/exponent on a □ base/);
    expect(walk(at("5", 1), at("5^2", 4), at("5^2", 3), at(`5^{${PH}}`, 3, 4, PH, "[[2,3]]"), at("", 0))).toMatch(/deleted 5/);
    expect(walk(at(`${PH}^{${PH}}`, 3, 4, PH, "[[2,3]]"), at(`\\left(${PH}\\right)^{${PH}}^{${PH}}`, 9), at("", 0))).toMatch(/deleted \^/);
    expect(walk(at("5", 1), at("5^2", 4), ...Array.from({ length: 5 }, () => at("5^2", 3)))).toMatch(/5 ⌫ after the key left 5\^2 .*at most 5 presses/);
  });
  it("is not asked after a key that took a selection or left the line as it was, and keeps a matrix's □ cell as an empty one", () => {
    expect(walk(at("\\frac34", 5, 5, "\\frac34", "[[0,5]]"), at("\\left(\\frac34\\right)^{-1}", 11), at("\\left(3\\right)", 3))).toBeUndefined();
    expect(walk(at("4", 1), at("4", 1), at("", 0))).toBeUndefined();
    const M = (c: string): string => `\\begin{pmatrix}1 & ${c}\\end{pmatrix}`;
    expect(walk(at(M(""), 3), at(M("-"), 4), at(M(PH), 4))).toBeUndefined();
  });
  // R1053: Shift + Space at a box's start types `_{}` (a script with no base); ⌫ shows an emptied script as `_{□}`: one line
  it("walkBack: a baseless script's empty box is `_{}` and `_{□}` alike, a filled one is not back", () => {
    expect(walkBack(at("_{}", 1), at("_{}", 1))).toBe(true);
    expect(walkBack(at("_{}", 1), at(`_{${PH}}`, 1, 2, PH, "[[1,2]]"))).toBe(true);
    expect(walkBack(at(`_{${PH}}`, 1), at("_{}", 1))).toBe(true);
    expect(walkBack(at("_{}", 1), at("_{7}", 2))).toBe(false);
    expect(walkBack(at("_{}", 1), at("_7", 2))).toBe(false);
  });
  // F596: xʸ after + types a ^ with no base; ⌫ of the base typed before it leaves the base's □, or takes an empty ^ too
  it("walkBack: a base-less one-line ^ given a base is back with a □ there, or gone when it was empty", () => {
    const C = String.raw`\char"5E`;
    expect(walkBack(at(`1+${C} 2`, 1), at(`1+${PH}${C} 2`, 1))).toBe(true);
    expect(walkBack(at(`1+${C} `, 1), at("1+", 1))).toBe(true);
    expect(walkBack(at(`1+x${C} 2`, 1), at(`1+${PH}${C} 2`, 1))).toBe(false);
    expect(walkBack(at(`1+${C} 2`, 1), at("1+", 1))).toBe(false);
  });
  it("bracketKept: the key's bracket round a part of the line, never a bracket that changes what stood there", () => {
    expect(bracketKept("3\\times1+2", "3\\times\\left(1+2\\right)")).toBe(true);
    expect(bracketKept("3\\times\\left(1+2\\right)", "3\\times1+2")).toBe(false);
  });
});

describe("b1 and A1: the one press that only moves", () => {
  it("passes ⌫ right after a power that puts the caret at its exponent's end (A1), fails the same move anywhere else", () => {
    expect(deadPress(at("5^2", 4, 4), { ...at("5^2", 3, 4), expEnd: true }, "deleteBackward")).toBeUndefined();
    expect(deadPress(at("5^2", 4, 4), at("5^2", 3, 4), "deleteBackward")).toMatch(/only moved/);
    expect(deadPress(at("5^2", 3, 4), { ...at("5^2", 3, 4), expEnd: true }, "deleteBackward")).toMatch(/did nothing/);
  });
});

describe("s3: a Paste is one term", () => {
  it("fails bug list 5's 5×5 then Paste 36 that gave 5×536, and 12 Paste 7 that gave 127", () => {
    expect(pasteGlued("5\\times5", "5\\times536", "36")).toMatch(/made the number 536/);
    expect(pasteGlued("12", "127", "7")).toMatch(/127/);
  });
  it("passes the number as its own term, a list, an E part, and a Paste that splits a number", () => {
    expect(pasteGlued("5\\times5", "5\\times5\\times36", "36")).toBeUndefined();
    expect(pasteGlued("", "\\left\\lbrace1,16\\right\\rbrace", "{1,16}")).toBeUndefined();
    expect(pasteGlued("2+", "2+2.5\\emark-3", "2.5E-3")).toBeUndefined();
    expect(pasteGlued("1234", "12\\times36\\times34", "36")).toBeUndefined();
  });
});

describe("the generator", () => {
  const keys = keysOf();
  it("reads the keys from spec/keyboard.yaml: templates, typed keys, the moves, ⌫, Del, Paste, Enter", () => {
    const names = new Set(keys.map(pressName));
    for (const n of ["sq", "shift+div", "pow", "shift+pow", "shift+sq", "paren", "shift+paren", "shift+neg", "sin", "shift+log", "div", "left", "right", "select", "shift+select", "bksp", "shift+bksp", "shift+deselect", "enter", "d5", "alpha+x"]) {
      expect(names.has(n), n).toBe(true);
    }
    expect(names.has("shift+emark"), "Store ▶ opens a prompt: not swept").toBe(false);
    expect(keys.find((k) => pressName(k) === "sq")).toMatchObject({ kind: "template", takes: true });
  });
  it("reads the Tmpl palette's cells too, DMS among them, pressed through the palette", () => {
    const dms = keys.find((k) => k.key === `${PALETTE}dms`);
    expect(dms).toMatchObject({ kind: "template", takes: true, layer: "primary" });
    expect(tapsOf(dms!)).toEqual(["tmpl"]);
    expect(keys.filter((k) => k.key.startsWith(PALETTE)).length).toBeGreaterThan(10);
  });
  it("gives each sequence a clipboard from CLIPS, from a stream of its own", () => {
    const a = generate(7, 60, keys);
    for (const s of a) expect(CLIPS).toContain(s.clip);
    expect(new Set(a.map((s) => s.clip)).size).toBeGreaterThan(3);
  });
  // F596: in line entry, xʸ and x² are followed half the time by ◀ (x²: ◀ ◀) and ⌫, which takes the power's base
  it("steps into a caret's base after xʸ and x², in line entry only", () => {
    const power = keys.filter((k) => (k.key === "sq" || k.key === "pow") && k.layer === "primary");
    const into = generate(7, 200, [...power, ...keys.filter((k) => k.kind === "bksp")]).filter((s) =>
      s.presses.some((p, i) => p.key === "left" && s.presses[i + 1]?.key !== undefined && /^(?:left|bksp)$/.test(s.presses[i + 1]!.key)),
    );
    expect(into.length).toBeGreaterThan(20);
    // (the steps in count in the 25)
    expect(Math.max(...into.map((s) => s.presses.length))).toBe(25);
    expect(new Set(into.map((s) => s.entry))).toEqual(new Set(["line"]));
  });
  it("gives the same sequences for a seed, 3 to 25 presses each, in both views and modes", () => {
    const a = generate(7, 60, keys);
    expect(generate(7, 60, keys)).toEqual(a);
    for (const s of a) expect(s.presses.length >= 3 && s.presses.length <= 25, s.id).toBe(true);
    expect(new Set(a.map((s) => `${s.view} ${s.entry}`)).size).toBe(4);
    expect(pressOf("shift+div")).toEqual({ key: "div", layer: "shift" });
  });
});

describe("the known rows and the shrinker (test/entrysweep/known.ts)", () => {
  const press = (n: string) => pressOf(n);
  const fail = (names: string[], check = "b6"): Failure => ({
    seq: "1:0", view: "home", entry: "textbook", check, index: names.length - 1, detail: "d", before: "", after: "",
    shrunk: names.map(press), clip: "36", small: "s",
  });
  const known: Known[] = [
    { id: "home textbook: sq bksp", check: "b6", package: "F500", gate: 3 },
    { id: "home textbook: emark bksp", check: "b6", package: "F501" }, // a night's finding: no gate index
    { id: "home textbook: pow bksp", check: "b6", package: "F502", gate: 140 },
  ];
  it("in gate mode asks only for the rows with a gate index the run reached: a row without one is out of scope", () => {
    const scope = gateScope(GATE_SEED, GATE_SEED, 150);
    expect(scope(known[1] as Known)).toBe(false);
    const v = compare([fail(["sq", "bksp"]), fail(["pow", "bksp"])], known, scope);
    expect(v.ok, v.lines.join("\n")).toBe(true);
    // the gate row no failure met any more is NOW PASSING; a gate index past the run, or another seed, is not asked for
    const gone = compare([fail(["sq", "bksp"])], known, scope);
    expect(gone.ok).toBe(false);
    expect(gone.lines.filter((l) => l.startsWith("NOW PASSING"))).toEqual([expect.stringContaining("pow bksp")]);
    expect(compare([fail(["sq", "bksp"])], known, gateScope(GATE_SEED, GATE_SEED, 100)).ok).toBe(true);
    expect(compare([], known, gateScope(7, GATE_SEED, 150)).ok).toBe(true);
  });
  it("stops shrinking once the deadline has passed, keeping the presses shrunk so far", async () => {
    const start = ["d5", "mul", "d5", "sq", "bksp"].map(press);
    let runs = 0;
    const fails = async (p: unknown[]): Promise<boolean> => (runs++, p.length >= 2);
    expect(await shrinkPresses(start, fails, performance.now() - 1)).toEqual(start);
    expect(runs).toBe(0);
    // the clock passes the deadline during the second run (the tail of two, which fails): that tail is kept, nothing more is run
    let clock = 0;
    let calls = 0;
    const slow = async (p: unknown[]): Promise<boolean> => (calls++, (clock += 10), p.length >= 2);
    expect(await shrinkPresses(start, slow, 15, () => clock)).toEqual(start.slice(-2));
    expect(calls).toBe(2);
    // with time to spare it shrinks as far as the check allows
    expect(await shrinkPresses(start, fails)).toHaveLength(2);
  });
});
