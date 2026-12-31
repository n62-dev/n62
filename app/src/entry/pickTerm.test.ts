// SPDX-License-Identifier: GPL-3.0-or-later
// R937 (owner, 2026-11-28; sandra and sofia's one-term rule): a pick or a Paste on a line with text goes in as one term. The
// lines are what MathLive's getElementInfo gave for offsets 0…lastOffset (latex and depth; an atom's parts come before it, one
// level deeper, each box from its empty sentinel), the caret in `at` (a range: a selection). Expected strings are derived.
import { describe, expect, test } from "vitest";
import { asPick, bracketsBeside, resultOnLine } from "./oneTerm.ts";
import { putText } from "./field.ts";
import type { EntryController } from "./controller.ts";

type Atom = [latex: string, depth: number];
type Field = Parameters<typeof asPick>[0];

function field(atoms: Atom[], at: number | [number, number]): Field {
  const [a, b] = typeof at === "number" ? [at, at] : at;
  return {
    lastOffset: atoms.length - 1,
    position: b,
    selection: { ranges: a === b ? [] : [[a, b]] },
    getElementInfo: (o: number) => {
      const x = atoms[o];
      return x ? { latex: x[0], depth: x[1] } : undefined;
    },
  } as unknown as Field;
}

const L = (l: string): string => `\\left(${l}\\right)`;
const FIVE_FIVE: Atom[] = [["", 0], ["5", 0], ["\\times", 0], ["5", 0]];

describe("asPick: a pick on a line with text is one term (R937)", () => {
  test("5×5 + 6×6 is bracketed after the line; at its start the × follows; in the middle of 12 both", () => {
    expect(asPick(field(FIVE_FIVE, 3), "6\\times6")).toBe(`\\times${L("6\\times6")}`);
    expect(asPick(field(FIVE_FIVE, 0), "6\\times6")).toBe(`${L("6\\times6")}\\times`);
    expect(asPick(field(FIVE_FIVE, 0), "2+3")).toBe(`${L("2+3")}\\times`);
    expect(asPick(field([["", 0], ["1", 0], ["2", 0]], 1), "5")).toBe("\\times5\\times");
  });
  test("a plain term or a number goes in bare, a × beside a term: 5 + 36, 0.333…, a chip", () => {
    const five: Atom[] = [["", 0], ["5", 0]];
    expect(asPick(field(five, 1), "36")).toBe("\\times36");
    expect(asPick(field(five, 1), "0.3333333333")).toBe("\\times0.3333333333");
    expect(asPick(field(five, 1), "\\res{3}{36}")).toBe("\\times\\res{3}{36}");
  });
  test("anything that is not a plain term or a number is bracketed, a fraction or a matrix too; a plain term is not", () => {
    const five: Atom[] = [["", 0], ["5", 0]];
    for (const bare of ["7", "x", "\\res{3}{36}"]) expect(asPick(field(five, 1), bare), bare).toBe(`\\times${bare}`);
    for (const two of ["\\frac13", "\\sqrt[3]{8}", "\\left(1\\right)^2", "\\frac13+1", "\\frac{1}{3}x", "\\operatorname{abc}", "\\pi", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}"])
      expect(asPick(field(five, 1), two), two).toBe(`\\times${L(two)}`);
  });
  test("R937f1: an input that only starts with a chip is bracketed, a whole chip stays bare", () => {
    const times: Atom[] = [["", 0], ["5", 0], ["\\times", 0]];
    for (const two of ["\\ans+1", "\\res{1}{36}+1", "\\const{c}{c}^2-1", "\\res{1}{36}\\times\\res{2}{4}"]) expect(asPick(field(times, 2), two), two).toBe(L(two));
    for (const one of ["\\ans", "\\res{1}{36}", "\\const{c}{c}", "\\unit{m}{\\mathrm{m}}", "\\pfx{k}{k}"]) expect(asPick(field(times, 2), one), one).toBe(one);
  });
  test("a sum, a negative number or a product is bracketed: 5 + −3, 2−5, 2+, 2×", () => {
    const five: Atom[] = [["", 0], ["5", 0]];
    expect(asPick(field(five, 1), "-3")).toBe(`\\times${L("-3")}`);
    expect(asPick(field(five, 1), "2-5")).toBe(`\\times${L("2-5")}`);
    expect(asPick(field(five, 1), "x+1")).toBe(`\\times${L("x+1")}`);
    const twoPlus: Atom[] = [["", 0], ["2", 0], ["+", 0]];
    expect(asPick(field(twoPlus, 2), "3\\times4")).toBe(L("3\\times4"));
    const twoTimes: Atom[] = [["", 0], ["2", 0], ["\\times", 0]];
    expect(asPick(field(twoTimes, 2), "3+4")).toBe(L("3+4"));
    expect(asPick(field([["", 0], ["5", 0], ["^", 0]], 2), "2+1")).toBe(L("2+1"));
  });
  test("a letter or a name before the caret is no call: f + x+1 is f×(x+1); a letter after it gets its ×", () => {
    expect(asPick(field([["", 0], ["f", 0]], 1), "x+1")).toBe(`\\times${L("x+1")}`);
    expect(asPick(field([["", 0], ["\\operatorname{abc}", 0]], 1), "3")).toBe("\\times3");
    expect(asPick(field([["", 0], ["x", 0]], 0), "2")).toBe("2\\times");
    expect(asPick(field([["", 0], ["\\pi", 0]], 1), "2")).toBe("\\times2");
    expect(asPick(field([["", 0], ["\\frac{1}{2}", 0]], 1), "2")).toBe("\\times2");
    expect(asPick(field([["", 0], ["5", 0], ["\\%", 0]], 2), "2")).toBe("\\times2");
    expect(asPick(field([["", 0], ["5", 0], ["!", 0]], 2), "2")).toBe("\\times2");
  });
  test("alone on the empty line a pick goes in as it is (the recall)", () => {
    expect(asPick(field([["", 0]], 0), "3+4")).toBe("3+4");
  });
  test("R988f1: alone in a box below the line (denominator, argument, exponent, index) a pick or Paste is one term, as on the empty line", () => {
    const over = field([["", 0], ["", 1], ["2", 1], ["", 1], ["\\frac{2}{}", 0]], 3); // 2÷□
    const sin = field([["", 0], ["\\sin", 0], ["", 1], ["\\left(\\right)", 0]], 2); // sin(□)
    const pow = field([["", 0], ["5", 0], ["", 1], ["^{}", 0]], 2); // 5^□
    const index = field([["", 0], ["", 1], ["", 1], ["\\sqrt[]{}", 0]], 2); // ⁿ√ index
    expect(asPick(over, "3+4")).toBe(L("3+4"));
    expect(asPick(sin, "3+4")).toBe(L("3+4"));
    expect(asPick(pow, "2+1")).toBe(L("2+1"));
    expect(asPick(pow, "2-5")).toBe(L("2-5")); // a picked input
    expect(asPick(index, "-3")).toBe(L("-3"));
    for (const v of ["-3", "-1.5", "1+2\\imaginaryI", "\\frac{1}{3}", "\\ans+1"]) expect(asPick(pow, v, true), v).toBe(L(v));
    for (const v of ["36", "2.5", "1{,}5", "2.5\\emark-3", "x", "\\res{1}{-3}", "\\imaginaryI", "\\left\\{1{,}5;2{,}25\\right\\}", "\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}"])
      for (const f of [over, sin, pow, index]) expect(asPick(f, v, true), v).toBe(v);
    expect(asPick(pow, "2+3\\blacktriangleright A")).toBe(L("2+3")); // a store: its value part, then the rule
    expect(asPick(pow, "5\\blacktriangleright A")).toBe("5");
  });
  test("R988: a Paste on an empty line is one term: a sign, a sum or a complex in brackets, a number bare; a recall as it is", () => {
    const empty = field([["", 0]], 0);
    for (const v of ["-3", "-1.5", "1+2\\imaginaryI", "\\frac{1}{3}"]) expect(asPick(empty, v, true), v).toBe(L(v));
    for (const v of ["36", "2.5", "1{,}5", "2.5\\emark-3", "\\res{1}{36}", "\\imaginaryI", "\\left\\{1{,}5;2{,}25\\right\\}", "\\left\\{\\right\\}", "\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}", "\\begin{pmatrix}1 & 2\\end{pmatrix}"]) expect(asPick(empty, v, true), v).toBe(v); // R983: a matrix bare
    expect(asPick(field(FIVE_FIVE, [0, 3]), "-3", true)).toBe(L("-3")); // a whole-line selection leaves an empty line
    expect(asPick(empty, "-\\imaginaryI", true)).toBe(L("-\\imaginaryI"));
    expect(asPick(empty, "-3")).toBe("-3"); // a recalled input: as typed
    expect(asPick(field([["", 0], ["5", 0]], 1), "-3", true)).toBe(`\\times${L("-3")}`); // a line with text: as before
  });
  test("a whole-line selection leaves nothing: 6×6 goes in as it is", () => {
    expect(asPick(field(FIVE_FIVE, [0, 3]), "6\\times6")).toBe("6\\times6");
  });
  test("a selection inside a line is replaced: its neighbours decide", () => {
    // 2×5×3 with the 5 selected: × both sides already
    const l: Atom[] = [["", 0], ["2", 0], ["\\times", 0], ["5", 0], ["\\times", 0], ["3", 0]];
    expect(asPick(field(l, [2, 3]), "4+1")).toBe(L("4+1"));
  });
  test("one-line mode has no boxes: 1÷ + 2π and 3^ + 2π are bracketed", () => {
    expect(asPick(field([["", 0], ["1", 0], ["\\div", 0]], 2), "2\\pi")).toBe(L("2\\pi"));
    expect(asPick(field([["", 0], ["3", 0], ['\\char"5E ', 0]], 2), "2\\pi")).toBe(L("2\\pi"));
  });
  test("CAS: 2 + x+1 is 2×(x+1); a matrix is bracketed too", () => {
    expect(asPick(field([["", 0], ["2", 0]], 1), "x+1")).toBe(`\\times${L("x+1")}`);
    const m = "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}";
    expect(asPick(field([["", 0], ["2", 0]], 1), m)).toBe(`\\times${L(m)}`);
  });
  test("a store puts its value only on a line with text; on an empty line the recall keeps ▶ name", () => {
    const two: Atom[] = [["", 0], ["2", 0], ["\\times", 0]];
    expect(asPick(field(two, 2), "5\\blacktriangleright A")).toBe("5");
    expect(asPick(field([["", 0]], 0), "5\\blacktriangleright A")).toBe("5\\blacktriangleright A");
    expect(asPick(field(FIVE_FIVE, 3), "2+3\\blacktriangleright A")).toBe(`\\times${L("2+3")}`);
  });
  test("after ᴇ it goes in bare, an integer only: 1.5ᴇ + −3 is 1.5ᴇ−3, 1.5ᴇ + 0.5 is refused", () => {
    const e: Atom[] = [["", 0], ["1", 0], [".", 0], ["5", 0], ["\\emark", 0]];
    expect(asPick(field(e, 4), "-3")).toBe("-3");
    expect(asPick(field(e, 4), "12")).toBe("12");
    expect(asPick(field(e, 4), "\\res{3}{-3}")).toBe("-3"); // an integer result's chip: its digits
    expect(asPick(field(e, 4), "\\res{3}{0.5}")).toBeUndefined();
    expect(asPick(field(e, 4), "0.5")).toBeUndefined();
    expect(asPick(field(e, 4), "2+3")).toBeUndefined();
  });
  test("R960 (F513): after a bare script atom (x² on an exponent, evaluate-at's bounds) the × goes in: 6² + 2.5ᴇ−3 is 6²×2.5ᴇ−3, not 6²2.5ᴇ−3", () => {
    // (the atoms MathLive gave for 6, xʸ, ◀, x², the evaluate-at template, ◀: the caret after the bare ^2, before the template)
    const line: Atom[] = [["", 0], ["6", 0], ["", 1], ["2", 1], ["^2", 0], ["", 1], ["\\placeholder{}", 1], ["\\left.\\placeholder{}\\right|", 0]];
    expect(asPick(field(line, 4), "2.5\\emark-3")).toBe("\\times2.5\\emark-3\\times");
    const bar: Atom[] = [["", 0], ["\\left.\\placeholder{}\\right|", 0], ["_{1}", 0], ["^{2}", 0]];
    expect(asPick(field(bar, 3), "36")).toBe("\\times36"); // (after evaluate-at's upper bound: the template ended its term)
  });
  test("a result chip beside a term gets the × the refusal asked for (e)", () => {
    const five: Atom[] = [["", 0], ["5", 0]];
    expect(resultOnLine(field(five, 1), "36", (s) => `\\res{1}{${s}}`)).toBe("\\times\\res{1}{36}");
    expect(resultOnLine(field([["", 0]], 0), "36", (s) => `\\res{1}{${s}}`)).toBe("\\res{1}{36}");
  });
});

describe("putText on an app's line: a pick is not run through asOneTerm as well (R937f1)", () => {
  const table = { "const:c": { value: "299792458", exact: true } };
  const run = (atoms: Atom[], at: number, latex: string): string | undefined => {
    let out: string | undefined;
    const mf = Object.assign(field(atoms, at), { insert: (l: string) => void (out = l), focus: () => undefined });
    const c = { field: mf, shell: { app: "solve", view: "symb", clip: { say: () => undefined } }, table, onDead: () => undefined, chip: (s: string) => s };
    putText(c as unknown as EntryController, latex, "pick");
    return out;
  };
  test("2 + a recalled input holding a constant chip, in Solve: 2×299792458, one ×", () => {
    expect(run([["", 0], ["2", 0]], 1, "\\const{c}{c}")).toBe("\\times299792458");
  });
  test("2 + a recalled input x+\\const chip: one bracket, one ×", () => {
    expect(run([["", 0], ["2", 0]], 1, "x+\\const{c}{c}")).toBe("\\times\\left(x+299792458\\right)");
  });
});

// R1124 (F688): which chip beside which atoms is drawn in brackets
describe("bracketsBeside", () => {
  const SUM = "\\res{1}{3+4\\mathrm{i}}";
  test.each(["\\times", "\\cdot", "\\div", "x", "\\right)"])("a sum after %s", (prev) => expect(bracketsBeside(SUM, prev, "")).toBe(true));
  test.each(["\\lambda", "\\Delta", "\\Theta", "\\vartheta", "\\begin{pmatrix}1\\end{pmatrix}"])("a sum beside %s, a factor with no ×", (l) => {
    expect(bracketsBeside(SUM, l, "")).toBe(true);
    expect(bracketsBeside(SUM, "", l)).toBe(true);
  });
  test.each(["\\times", "\\div", "x", "\\left("])("a sum before %s", (next) => expect(bracketsBeside(SUM, "", next)).toBe(true));
  test("a sum before ∫, which the parser multiplies it by; before ∫'s own d it is the integrand", () => {
    expect(bracketsBeside(SUM, "", "\\int_{0}^{1}")).toBe(true);
    expect(bracketsBeside(SUM, "", "\\mathrm{d}")).toBe(false);
    expect(bracketsBeside(SUM, "\\int_{0}^{1}", "")).toBe(false);
  });
  test("a sum alone, beside + or =, or before %, stays bare", () => {
    for (const [prev, next] of [["", ""], ["+", ""], ["", "+"], ["=", ""], ["", "\\%"]] as const) expect(bracketsBeside(SUM, prev, next)).toBe(false);
  });
  test("a negative, a ×10ⁿ, a number, a unit number, a constant and Ans stay bare beside ×", () => {
    for (const chip of ["\\res{1}{-1.5}", "\\res{1}{2\\times10^{-10}}", "\\res{1}{2}", "\\res{1}{5\\,\\text{km}}", "\\const{const:c}{c}", "\\ans"])
      expect(bracketsBeside(chip, "\\times", "\\times")).toBe(false);
  });
});
