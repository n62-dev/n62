// SPDX-License-Identifier: GPL-3.0-or-later
// R279: Select's chain on lines as MathLive 0.111.1 numbers them (offsets, latex, depth; the fixtures follow term.test.ts,
// and selectgrow.spec.ts checks the same steps on the real field). A range is [position before, last atom].
import { describe, expect, test } from "vitest";
import { wholeOp } from "./delete.ts";
import { SelectChain, growRange, type Range } from "./grow.ts";

type Atom = [latex: string, depth: number];
type Field = Parameters<typeof growRange>[0];

function field(atoms: Atom[]): Field {
  return {
    lastOffset: atoms.length - 1,
    getElementInfo: (o: number) => {
      const a = atoms[o];
      return a ? { latex: a[0], depth: a[1] } : undefined;
    },
  } as unknown as Field;
}

/** Every step of Select from the cursor at `at`, up to where it stays. */
function chain(atoms: Atom[], at: number): Range[] {
  const f = field(atoms);
  const out: Range[] = [];
  for (let r: Range | undefined = [at, at]; (r = growRange(f, r)); ) {
    out.push(r);
    if (out.length > 20) throw new Error("no end");
  }
  return out;
}

// 2+3·4: 1 `2`, 2 `+`, 3 `3`, 4 `·`, 5 `4`
const SUM: Atom[] = [["", 0], ["2", 0], ["+", 0], ["3", 0], ["\\cdot", 0], ["4", 0]];
// \frac{1+2}{3}: 1 (numerator), 2 `1`, 3 `+`, 4 `2`, 5 (denominator), 6 `3`, 7 the fraction
const FRAC: Atom[] = [["", 0], ["", 1], ["1", 1], ["+", 1], ["2", 1], ["", 1], ["3", 1], ["\\frac{1+2}{3}", 0]];
// \sqrt{x^2+1}: 1 (radicand), 2 `x`, 3 (exponent), 4 `2`, 5 the power, 6 `+`, 7 `1`, 8 the root
const ROOT: Atom[] = [["", 0], ["", 1], ["x", 1], ["", 2], ["2", 2], ["^2", 1], ["+", 1], ["1", 1], ["\\sqrt{x^2+1}", 0]];
// sin(2x)+1: 1 `\sin`, 2 (body), 3 `2`, 4 `x`, 5 the pair, 6 `+`, 7 `1`
const SIN: Atom[] = [["", 0], ["\\sin", 0], ["", 1], ["2", 1], ["x", 1], ["\\left(2x\\right)", 0], ["+", 0], ["1", 0]];
// 2+Ans-chip×3: 1 `2`, 2 `+`, 3-5 the chip's parts, 6 the chip, 7 `×`, 8 `3`
const CHIP: Atom[] = [["", 0], ["2", 0], ["+", 0], ["", 1], ["", 2], ["\\htmlStyle{}{}", 1], ["\\res{1}", 0], ["\\times", 0], ["3", 0]];
// 2×1.5ᴇ-3: 1 `2`, 2 `×`, 3 `1`, 4 `.`, 5 `5`, 6-9 the mark's parts and the mark, 10 `-`, 11 `3`
const ENUM: Atom[] = [["", 0], ["2", 0], ["\\times", 0], ["1", 0], [".", 0], ["5", 0], ["", 1], ["", 2], ["ᴇ", 2], ["\\mathopen{ᴇ}", 1], ["\\emark", 0], ["-", 0], ["3", 0]];

describe("growRange: each step from the cursor", () => {
  test("2+3·4, cursor at the end: 4, then 3·4 (the operand of +), then the line, where it stays", () => {
    expect(chain(SUM, 5)).toEqual([[4, 5], [2, 5], [0, 5]]);
  });
  test("2+3·4, cursor after the 2: 2, then the line", () => {
    expect(chain(SUM, 1)).toEqual([[0, 1], [0, 5]]);
  });
  test("2+3·4, cursor at the start: the term after it", () => {
    expect(growRange(field(SUM), [0, 0])).toEqual([0, 1]);
  });
  test("\\frac{1+2}{3}, cursor after the 2: 2, 1+2 (the numerator), the fraction (the line)", () => {
    expect(chain(FRAC, 4)).toEqual([[3, 4], [1, 4], [0, 7]]);
  });
  test("\\frac{1+2}{3}, cursor in the denominator: 3, the fraction", () => {
    expect(chain(FRAC, 6)).toEqual([[5, 6], [0, 7]]);
  });
  test("\\frac{1+2}{3}, cursor after it: the fraction, the term x² takes", () => {
    expect(chain(FRAC, 7)).toEqual([[0, 7]]);
  });
  test("\\sqrt{x^2+1}, cursor after x²: x², x²+1 (the radicand), the root", () => {
    expect(chain(ROOT, 5)).toEqual([[1, 5], [1, 7], [0, 8]]);
  });
  test("\\sqrt{x^2+1}, cursor in the exponent: 2, x², x²+1, the root", () => {
    expect(chain(ROOT, 4)).toEqual([[3, 4], [1, 5], [1, 7], [0, 8]]);
  });
  test("sin(2x)+1, cursor after the x: x, 2x (the argument), sin(2x) with its name, the line", () => {
    expect(chain(SIN, 4)).toEqual([[3, 4], [2, 4], [0, 5], [0, 7]]);
  });
  test("sin(2x)+1, cursor after the bracket: the call, the line", () => {
    expect(chain(SIN, 5)).toEqual([[0, 5], [0, 7]]);
  });
  test("a chip is one term: the chip, chip×3, the line", () => {
    expect(chain(CHIP, 6)).toEqual([[2, 6], [2, 8], [0, 8]]);
  });
  test("1.5ᴇ-3 is one term: its − is no operator; then 2×1.5ᴇ-3, the line", () => {
    expect(chain(ENUM, 12)).toEqual([[2, 12], [0, 12]]);
  });
  test("an empty line: nothing to select", () => {
    expect(growRange(field([["", 0]]), [0, 0])).toBeUndefined();
  });
  test("a sign binds first: 2+5·-3, from the 3: 3, -3, the product 5·-3, the line", () => {
    const f: Atom[] = [["", 0], ["2", 0], ["+", 0], ["5", 0], ["\\cdot", 0], ["-", 0], ["3", 0]];
    expect(chain(f, 6)).toEqual([[5, 6], [4, 6], [2, 6], [0, 6]]);
  });
  test("a relation is looser than +: x+1=2, from the 1: 1, x+1, the line", () => {
    const f: Atom[] = [["", 0], ["x", 0], ["+", 0], ["1", 0], ["=", 0], ["2", 0]];
    expect(chain(f, 3)).toEqual([[2, 3], [0, 3], [0, 5]]);
  });
  test("a selection made by hand grows from itself: the 3·4 of 2+3·4 becomes the line", () => {
    expect(growRange(field(SUM), [2, 5])).toEqual([0, 5]);
  });
});

describe("SelectChain: Deselect walks the chain back", () => {
  test("Grow, Grow, Shrink, Shrink: 4, 3·4, back to 4, then the cursor where it was", () => {
    const f = field(SUM);
    const c = new SelectChain();
    expect(c.grow(f, [5, 5])).toEqual([4, 5]);
    expect(c.grow(f, [4, 5])).toEqual([2, 5]);
    expect(c.shrink([2, 5])).toEqual([4, 5]);
    expect(c.shrink([4, 5])).toEqual([5, 5]);
    expect(c.shrink([5, 5])).toBeUndefined(); // no chain: Deselect does nothing
  });
  test("at the whole line Select stays, and Shrink still goes back one step", () => {
    const f = field(SUM);
    const c = new SelectChain();
    c.grow(f, [1, 1]);
    c.grow(f, [0, 1]);
    expect(c.grow(f, [0, 5])).toBeUndefined();
    expect(c.shrink([0, 5])).toEqual([0, 1]);
  });
  test("a selection that is no longer the last step (a tap, a key) drops the chain", () => {
    const f = field(SUM);
    const c = new SelectChain();
    c.grow(f, [5, 5]);
    expect(c.shrink([2, 3])).toBeUndefined();
    c.grow(f, [5, 5]);
    c.end(); // any other key
    expect(c.shrink([4, 5])).toBeUndefined();
  });
  test("a Select after a tap starts a new chain from there", () => {
    const f = field(SUM);
    const c = new SelectChain();
    c.grow(f, [5, 5]);
    expect(c.grow(f, [1, 1])).toEqual([0, 1]);
    expect(c.shrink([0, 1])).toEqual([1, 1]);
  });
});

// R1019: the caret in an empty box is its □ selected (MathLive); the lines a palette key leaves, the □ named H.
const H = "\\placeholder{}";
// \sum_{□=□}^{□}(□): 1 (lower), 2 □, 3 `=`, 4 □, 5 (upper), 6 □, 7 the sum, 8 (body), 9 □, 10 the pair
const SIGMA: Atom[] = [["", 0], ["", 1], [H, 1], ["=", 1], [H, 1], ["", 1], [H, 1], ["\\sum_{}^{}", 0], ["", 1], [H, 1], ["\\left(\\right)", 0]];
// \lim_{□\to□}(□)
const LIM: Atom[] = [["", 0], ["", 1], [H, 1], ["\\to", 1], [H, 1], ["\\lim_{}", 0], ["", 1], [H, 1], ["\\left(\\right)", 0]];
// \left.□\right|_{□=□}: 1 (body), 2 □, 3 the pair, 4 (subscript), 5 □, 6 `=`, 7 □, 8 the subscript
const EVAL: Atom[] = [["", 0], ["", 1], [H, 1], ["\\left.\\right|", 0], ["", 1], [H, 1], ["=", 1], [H, 1], ["_{}", 0]];
// sin(□): 1 `\sin`, 2 (body), 3 □, 4 the pair
const SINE: Atom[] = [["", 0], ["\\sin", 0], ["", 1], [H, 1], ["\\left(\\right)", 0]];
// \operatorname{par}(□,□): 1 the name, 2 (body), 3 □, 4 `,`, 5 □, 6 the pair
const PAR: Atom[] = [["", 0], ["\\operatorname{par}", 0], ["", 1], [H, 1], [",", 1], [H, 1], ["\\left(\\right)", 0]];
// \int_□^□ □ d□: 1 (lower), 2 □, 3 (upper), 4 □, 5 the ∫, 6 □, 7 `\,`, 8 d, 9 □
const INTEGRAL: Atom[] = [["", 0], ["", 1], [H, 1], ["", 1], [H, 1], ["\\int_{}^{}", 0], [H, 0], ["\\,", 0], ["\\mathrm{d}", 0], [H, 0]];
// \frac{□}{□}
const HOLES: Atom[] = [["", 0], ["", 1], [H, 1], ["", 1], [H, 1], ["\\frac{}{}", 0]];

/** The first Select from the caret in the empty box whose □ is at offset `p`, then the next one. */
function two(atoms: Atom[], p: number): (Range | undefined)[] {
  const f = field(atoms);
  const c = new SelectChain();
  const first = c.grow(f, [p - 1, p]);
  return [first, first && c.grow(f, first)];
}

describe("R1019: the first Select on an empty box takes that box, never its owner", () => {
  test("Σ's lower limit: □=□ (both of its boxes), then the sum", () => {
    expect(two(SIGMA, 2)).toEqual([[1, 4], [0, 10]]);
    expect(two(SIGMA, 4)).toEqual([[1, 4], [0, 10]]);
  });
  test("lim's lower box: □→□, then the limit", () => {
    expect(two(LIM, 2)).toEqual([[1, 4], [0, 8]]);
  });
  test("Σ's upper limit and body: the □, then the sum", () => {
    expect(two(SIGMA, 6)).toEqual([[5, 6], [0, 10]]);
    expect(two(SIGMA, 9)).toEqual([[8, 9], [0, 10]]);
  });
  test("evaluate-at: the body's □, the value's □=□, then the whole template", () => {
    expect(two(EVAL, 2)[0]).toEqual([1, 2]);
    expect(two(EVAL, 5)[0]).toEqual([4, 7]);
  });
  test("sin(□): the □, then the call", () => {
    expect(two(SINE, 3)).toEqual([[2, 3], [0, 4]]);
  });
  test("par(□,□): its first box, its second box", () => {
    expect(growRange(field(PAR), [2, 3], true)).toEqual([2, 3]);
    expect(growRange(field(PAR), [4, 5], true)).toEqual([4, 5]);
  });
  test("∫: the limits, the integrand and the variable", () => {
    for (const p of [2, 4, 6, 9]) expect(growRange(field(INTEGRAL), [p - 1, p], true)).toEqual([p - 1, p]);
  });
  test("a fraction's boxes, and a lone □ line", () => {
    for (const p of [2, 4]) expect(two(HOLES, p)).toEqual([[p - 1, p], [0, 5]]);
    expect(two([["", 0], [H, 0]], 1)).toEqual([[0, 1], undefined]);
  });
  test("a power's empty base: the □, then the power", () => {
    // x² on an empty line, □^2: 1 □, 2 (exponent), 3 `2`, 4 the power
    expect(two([["", 0], [H, 0], ["", 1], ["2", 1], ["^2", 0]], 1)).toEqual([[0, 1], [0, 4]]);
  });
  test("a □ beside other content is no box of its own: 2+□ grows to the line", () => {
    expect(growRange(field([["", 0], ["2", 0], ["+", 0], [H, 0]]), [2, 3], true)).toEqual([0, 3]);
  });
});

describe("R1019: a digit on all of a box that opens with its template's mark keeps the mark", () => {
  /** wholeOp for a typed digit on `r`: whether it moved the selection, and the selection it left. */
  function typed(atoms: Atom[], r: Range): [boolean, Range] {
    const mf = { ...field(atoms), position: r[1], selection: { ranges: [r] } };
    const moved = wholeOp(mf, true);
    return [moved, mf.selection.ranges[0] as Range];
  }
  test("∂'s numerator ∂□ and a filled denominator ∂x: from after the ∂", () => {
    // \frac{\partial□}{\partial x}: 1 (numerator), 2 ∂, 3 □, 4 (denominator), 5 ∂, 6 x, 7 the fraction
    const DERIV: Atom[] = [["", 0], ["", 1], ["\\partial", 1], [H, 1], ["", 1], ["\\partial", 1], ["x", 1], ["\\frac{}{}", 0]];
    expect(typed(DERIV, [1, 3])).toEqual([true, [2, 3]]);
    expect(typed(DERIV, [4, 6])).toEqual([true, [5, 6]]);
  });
  test("a piecewise condition cell: from after its `if`", () => {
    // \begin{cases}□ & \text{if }□\end{cases}: 1 (value), 2 □, 3 (condition), 4-6 `if `, 7 □, 8 the table
    const PIECES: Atom[] = [["", 0], ["", 1], [H, 1], ["", 1], ["\\text{i}", 1], ["\\text{f}", 1], ["\\text{ }", 1], [H, 1], ["\\begin{cases}\\end{cases}", 0]];
    expect(typed(PIECES, [3, 7])).toEqual([true, [6, 7]]);
    expect(typed(PIECES, [1, 2])).toEqual([false, [1, 2]]);
  });
});
