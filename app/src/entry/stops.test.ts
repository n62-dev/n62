// SPDX-License-Identifier: GPL-3.0-or-later
// R867: runEnd, where a drag step's token ends, on lines as MathLive 0.111.1 numbers them (offsets, latex, depth; the
// fixtures follow grow.test.ts, and trackpadtoken.spec.ts checks the same steps on the real field).
import { describe, expect, test } from "vitest";
import { isStop, runEnd, scriptsEnd, settle } from "./stops.ts";

type Atom = [latex: string, depth: number];
type Field = Parameters<typeof runEnd>[0];

function field(atoms: Atom[]): Field {
  return {
    lastOffset: atoms.length - 1,
    getElementInfo: (o: number) => {
      const a = atoms[o];
      return a ? { latex: a[0], depth: a[1] } : undefined;
    },
  } as unknown as Field;
}

// 12+345: 1 `1`, 2 `2`, 3 `+`, 4 `3`, 5 `4`, 6 `5`
const DIGITS: Atom[] = [["", 0], ["1", 0], ["2", 0], ["+", 0], ["3", 0], ["4", 0], ["5", 0]];
// 0.5+1: 1 `0`, 2 `.`, 3 `5`, 4 `+`, 5 `1`
const POINT: Atom[] = [["", 0], ["0", 0], [".", 0], ["5", 0], ["+", 0], ["1", 0]];
// 3{,}14 (the decimal comma, R57): 1 `3`, 2-3 the comma's parts, 4 the comma, 5 `1`, 6 `4`
const COMMA: Atom[] = [["", 0], ["3", 0], ["", 1], [",", 1], ["{,}", 0], ["1", 0], ["4", 0]];
// 2×1.5ᴇ-3: 1 `2`, 2 `×`, 3 `1`, 4 `.`, 5 `5`, 6-9 the mark's parts, 10 the mark, 11 `-`, 12 `3`
const ENUM: Atom[] = [["", 0], ["2", 0], ["\\times", 0], ["1", 0], [".", 0], ["5", 0], ["", 1], ["", 2], ["ᴇ", 2], ["\\mathopen{ᴇ}", 1], ["\\emark", 0], ["-", 0], ["3", 0]];
// 1ᴇ23 (no sign): 1 `1`, 2-5 the mark's parts, 6 the mark, 7 `2`, 8 `3`
const EBARE: Atom[] = [["", 0], ["1", 0], ["", 1], ["", 2], ["ᴇ", 2], ["\\mathopen{ᴇ}", 1], ["\\emark", 0], ["2", 0], ["3", 0]];
// abc+x2: 1 `a`, 2 `b`, 3 `c`, 4 `+`, 5 `x`, 6 `2`
const LETTERS: Atom[] = [["", 0], ["a", 0], ["b", 0], ["c", 0], ["+", 0], ["x", 0], ["2", 0]];
// \frac{12}{34}56: 1 (numerator), 2 `1`, 3 `2`, 4 (denominator), 5 `3`, 6 `4`, 7 the fraction, 8 `5`, 9 `6`
const FRAC: Atom[] = [["", 0], ["", 1], ["1", 1], ["2", 1], ["", 1], ["3", 1], ["4", 1], ["\\frac{12}{34}", 0], ["5", 0], ["6", 0]];

describe("runEnd: a token's end from a position inside it", () => {
  test("digits: inside a run it goes to the run's end, each way; at an edge it stays", () => {
    const f = field(DIGITS);
    expect(runEnd(f, 1, 1)).toBe(2);
    expect(runEnd(f, 1, -1)).toBe(0);
    expect(runEnd(f, 4, 1)).toBe(6);
    expect(runEnd(f, 5, -1)).toBe(3);
    expect(runEnd(f, 2, 1)).toBe(2); // 12|+: the operator is no part
    expect(runEnd(f, 3, -1)).toBe(3);
    expect(runEnd(f, 0, 1)).toBe(0);
    expect(runEnd(f, 6, 1)).toBe(6);
  });
  test("a point is part of the number", () => {
    const f = field(POINT);
    expect(runEnd(f, 1, 1)).toBe(3);
    expect(runEnd(f, 2, -1)).toBe(0);
  });
  test("the decimal comma {,} is part of the number; its own parts are skipped", () => {
    const f = field(COMMA);
    expect(runEnd(f, 1, 1)).toBe(6);
    expect(runEnd(f, 5, -1)).toBe(0);
    expect(runEnd(f, 4, -1)).toBe(0);
  });
  test("ᴇ with a sign: the mantissa, ᴇ-, the exponent's digits are three tokens", () => {
    const f = field(ENUM);
    expect(runEnd(f, 3, 1)).toBe(5); // stops before the mark
    expect(runEnd(f, 10, 1)).toBe(11); // the mark goes with its sign
    expect(runEnd(f, 11, 1)).toBe(11); // the sign and the digits are two tokens
    expect(runEnd(f, 10, -1)).toBe(5); // back over ᴇ- to the mantissa's end
    expect(runEnd(f, 4, -1)).toBe(2);
  });
  test("ᴇ with no sign: the mark is a token of its own", () => {
    const f = field(EBARE);
    expect(runEnd(f, 1, 1)).toBe(1);
    expect(runEnd(f, 6, 1)).toBe(6);
    expect(runEnd(f, 7, 1)).toBe(8);
    expect(runEnd(f, 7, -1)).toBe(6);
  });
  test("a run of single letters; a letter and a digit are two tokens", () => {
    const f = field(LETTERS);
    expect(runEnd(f, 1, 1)).toBe(3);
    expect(runEnd(f, 2, -1)).toBe(0);
    expect(runEnd(f, 5, 1)).toBe(5); // x|2
  });
  test("a box's edge ends a token: the walk stays in the box", () => {
    const f = field(FRAC);
    expect(runEnd(f, 2, 1)).toBe(3); // to the numerator's end, not into the denominator
    expect(runEnd(f, 2, -1)).toBe(1); // to the numerator's start
    expect(runEnd(f, 5, 1)).toBe(6);
    expect(runEnd(f, 6, 1)).toBe(6); // the denominator's end
    expect(runEnd(f, 7, 1)).toBe(7); // after the fraction: the 5 is no part of it
    expect(runEnd(f, 8, 1)).toBe(9);
  });
});

// R1059 (F591): MathLive keeps a bracket and its exponent as two atoms; the offset between them is no box.
// (-3)^2: 1 (body), 2 `-`, 3 `3`, 4 the pair, 5 (exponent), 6 `2`, 7 `^2`
const POWER: Atom[] = [["", 0], ["", 1], ["-", 1], ["3", 1], ["\\left(-3\\right)", 0], ["", 1], ["2", 1], ["^2", 0]];
// sin(1)^2: 1 `\sin`, 2 (body), 3 `1`, 4 the pair, 5 (exponent), 6 `2`, 7 `^2`
const SIN: Atom[] = [["", 0], ["\\sin", 0], ["", 1], ["1", 1], ["\\left(1\\right)", 0], ["", 1], ["2", 1], ["^2", 0]];
// (2)+1: a pair with no power keeps its stop after it: 1 (body), 2 `2`, 3 the pair, 4 `+`, 5 `1`
const PLAIN: Atom[] = [["", 0], ["", 1], ["2", 1], ["\\left(2\\right)", 0], ["+", 0], ["1", 0]];

/** `field` as `isStop` takes it: it only reads the atoms. */
const reads = (atoms: Atom[]): Parameters<typeof isStop>[0] => field(atoms) as Parameters<typeof isStop>[0];

/** A field whose ◀ ▶ move one offset. */
function walker(atoms: Atom[], at: number): Parameters<typeof settle>[0] {
  const mf = { ...field(atoms), position: at, selectionIsCollapsed: true } as unknown as { position: number; lastOffset: number; executeCommand: (c: string) => void };
  mf.executeCommand = (c) => void (mf.position = Math.max(0, Math.min(mf.lastOffset, mf.position + (c === "moveToNextChar" ? 1 : -1))));
  return mf as unknown as Parameters<typeof settle>[0];
}

describe("R1059: no stop between a bracket and its power", () => {
  test.each([["(-3)²", POWER], ["sin(1)²", SIN]] as const)("%s: the offset after the bracket is no stop", (_, atoms) => {
    const f = reads([...atoms]);
    expect(isStop(f, 4)).toBe(false);
    for (const c of [3, 5, 6, 7]) expect(isStop(f, c)).toBe(true);
  });
  test("a bracket without a power keeps its stop after it", () => {
    expect(isStop(reads(PLAIN), 3)).toBe(true);
  });
  test.each([["(-3)²", POWER], ["sin(1)²", SIN]] as const)("%s: ▶ from the bracket goes into the exponent, ◀ back into the bracket", (_, atoms) => {
    const right = walker([...atoms], 4);
    settle(right, "moveToNextChar");
    expect(right.position).toBe(5);
    const left = walker([...atoms], 4);
    settle(left, "moveToPreviousChar");
    expect(left.position).toBe(3);
  });
  test("scriptsEnd: past the power of the pair, itself where it has none", () => {
    expect(scriptsEnd(field(POWER), 4)).toBe(7);
    expect(scriptsEnd(field(PLAIN), 3)).toBe(3);
  });
});

// R1059f1: a matrix, a root and a fraction keep their power in an atom of its own too (atoms as MathLive 0.111.1 numbers them).
// [1]^2: 1 (cell), 2 `1`, 3 the matrix, 4 (exponent), 5 `2`, 6 `^2`; √2^2 and piecewise likewise
const boxed = (atom: string): Atom[] => [["", 0], ["", 1], ["1", 1], [atom, 0], ["", 1], ["2", 1], ["^2", 0]];
// (1/2)^2: 1 (numerator), 2 `1`, 3 (denominator), 4 `2`, 5 the fraction, 6 (exponent), 7 `2`, 8 `^2`
const halves = (atom: string): Atom[] => [["", 0], ["", 1], ["1", 1], ["", 1], ["2", 1], [atom, 0], ["", 1], ["2", 1], ["^2", 0]];
const BOXES: [string, Atom[], number][] = [
  ["a matrix", boxed("\\begin{pmatrix}1\\end{pmatrix}"), 3],
  ["a bracketed matrix", boxed("\\begin{bmatrix}1\\end{bmatrix}"), 3],
  ["piecewise", boxed("\\begin{cases}1 & \\text{if }x\\end{cases}"), 3],
  ["a square root", boxed("\\sqrt2"), 3],
  ["an indexed root", boxed("\\sqrt[3]{2}"), 3],
  ["a fraction", halves("\\frac12"), 5],
  ["a mixed number's fraction", halves("\\tfrac12"), 5],
];

describe("R1059f1: no stop between a matrix, a root or a fraction and its power", () => {
  test.each(BOXES)("%s with a power: the offset after it is no stop, and ▶ ◀ step over it", (_, atoms, gap) => {
    const f = reads(atoms);
    expect(isStop(f, gap)).toBe(false);
    expect(isStop(f, gap - 1)).toBe(true);
    expect(isStop(f, gap + 1)).toBe(true);
    const right = walker(atoms, gap);
    settle(right, "moveToNextChar");
    expect(right.position).toBe(gap + 1);
    const left = walker(atoms, gap);
    settle(left, "moveToPreviousChar");
    expect(left.position).toBe(gap - 1);
  });
  test("without a power they keep the stop after them", () => {
    expect(isStop(reads([["", 0], ["", 1], ["2", 1], ["\\sqrt2", 0], ["+", 0]]), 3)).toBe(true);
  });
  test("the limits of an integral and a sum keep their stops", () => {
    // ∫₀¹: 1 (lower), 2 `0`, 3 (upper), 4 `1`, 5 the operator with its limits in its own latex
    for (const op of ["\\int_0^1", "\\sum_{n=1}^5"]) {
      const f = reads([["", 0], ["", 1], ["0", 1], ["", 1], ["1", 1], [op, 0], ["x", 0]]);
      for (const c of [1, 2, 3, 4, 5]) expect(isStop(f, c)).toBe(true);
    }
  });
});
