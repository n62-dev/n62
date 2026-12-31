// SPDX-License-Identifier: GPL-3.0-or-later
// R1094 (F668): which keys go into a power's base, and where that base starts. The line is what MathLive's getElementInfo
// gives (signIntoBase.test.ts's way: latex and depth per offset, a power's script after its base).
import { describe, expect, test } from "vitest";
import type { MathfieldElement } from "mathlive";
import { baseKey, fromBase, powerBase } from "./numberBase.ts";

type Atom = [latex: string, depth: number];
/** The field on `atoms` with the caret at `at`. */
function field(atoms: Atom[], at: number, selected = false): MathfieldElement {
  const mf = {
    lastOffset: atoms.length - 1,
    position: at,
    selectionIsCollapsed: !selected,
    getElementInfo: (o: number) => (atoms[o] ? { latex: atoms[o][0], depth: atoms[o][1] } : undefined),
  };
  return mf as unknown as MathfieldElement;
}

/** `12.5²`: the digits and point, then the exponent's parts and its atom. */
const SQ: Atom[] = [["", 0], ["1", 0], ["2", 0], [".", 0], ["5", 0], ["", 1], ["2", 1], ["^2", 0]];

describe("R1094: the number or single atom that is a power's base", () => {
  test("the caret at its end: the offset before its first digit", () => expect(powerBase(field(SQ, 4))).toBe(0));
  test("a number after an operator starts there", () => {
    expect(powerBase(field([["", 0], ["2", 0], ["\\times", 0], ["3", 0], ["", 1], ["2", 1], ["^2", 0]], 3))).toBe(2);
  });
  test("inside the number, a selection or after the power: none", () => {
    expect(powerBase(field(SQ, 2))).toBeUndefined();
    expect(powerBase(field(SQ, 4, true))).toBeUndefined();
    expect(powerBase(field(SQ, 7))).toBeUndefined();
  });
  test("a letter, a Greek letter or a constant: the offset before it (R1094f1)", () => {
    for (const l of ["x", "\\alpha", "\\pi"]) expect(powerBase(field([["", 0], [l, 0], ["", 1], ["2", 1], ["^2", 0]], 1))).toBe(0);
    // (e and i have parts, listed before the atom one level deeper)
    expect(powerBase(field([["", 0], ["2", 0], ["", 1], ["e", 1], ["\\exponentialE", 0], ["", 1], ["2", 1], ["^2", 0]], 4))).toBe(1);
  });
  test("a letter after a letter is part of a name: none; a constant after a letter is a base", () => {
    const run = (l: string): Atom[] => [["", 0], ["x", 0], [l, 0], ["", 1], ["2", 1], ["^2", 0]];
    expect(powerBase(field(run("y"), 2))).toBeUndefined();
    expect(powerBase(field(run("\\pi"), 2))).toBe(1);
  });
  test("a name, a plain number and a subscript: none", () => {
    expect(powerBase(field([["", 0], ["\\operatorname{ab}", 0], ["", 1], ["2", 1], ["^2", 0]], 1))).toBeUndefined();
    expect(powerBase(field([["", 0], ["3", 0]], 1))).toBeUndefined();
    expect(powerBase(field([["", 0], ["3", 0], ["", 1], ["2", 1], ["_{2}", 0]], 1))).toBeUndefined();
  });
  test("a number with an ᴇ part is no plain number", () => {
    expect(powerBase(field([["", 0], ["1", 0], ["\\emark", 0], ["3", 0], ["", 1], ["2", 1], ["^2", 0]], 3))).toBeUndefined();
  });
});

describe("R1094f1: a typed name stays whole", () => {
  const sq: Atom[] = [["", 1], ["2", 1], ["^2", 0]];
  /** The key ran as it is: the mock field has no insert, so a bracket would throw. */
  const typedAsIs = (atoms: Atom[], at: number, kind: "name" | "paren"): boolean => {
    let ran = 0;
    fromBase(field([...atoms, ...sq], at), kind, () => ran++);
    return ran === 1;
  };
  test("point2|d, point2d|( and point2|(: the digits and the letter after them are the name's", () => {
    expect(typedAsIs([["", 0], ["t", 0], ["2", 0]], 2, "name")).toBe(true);
    expect(typedAsIs([["", 0], ["t", 0], ["2", 0]], 2, "paren")).toBe(true);
    expect(typedAsIs([["", 0], ["t", 0], ["2", 0], ["d", 0]], 3, "paren")).toBe(true);
  });
  test("s|in: a letter after a letter is the next one of the name", () => {
    expect(typedAsIs([["", 0], ["s", 0]], 1, "name")).toBe(true);
  });
});

describe("R1094: where a key goes from the base", () => {
  test("a digit, a point, the decimal comma, a space and _ are typed where the caret is", () => {
    for (const text of ["3", ".", " ", "_"]) expect(baseKey({ kind: "type", text })).toBeUndefined();
    expect(baseKey({ kind: "insert", latex: "{,}" })).toBeUndefined();
    expect(baseKey({ kind: "cmd", name: "moveToNextChar" })).toBeUndefined();
  });
  test("an operator, a letter, a template and a power key go into the base", () => {
    for (const text of ["+", "-", "x"]) expect(baseKey({ kind: "type", text })).toBe("in");
    for (const latex of ["\\times", "#@^{2}", "\\sin\\left(#0\\right)", "\\pi", "\\emark"]) expect(baseKey({ kind: "insert", latex })).toBe("in");
  });
  test("a typed function name's ( stays: it takes the name, whose digits (log10) are no number base", () => {
    const paren = { kind: "insert", latex: "\\left(#0\\right)" } as const;
    expect(baseKey({ kind: "insert", latex: "\\log_{10}\\left(#0\\right)", call: { name: "log10", paren } })).toBeUndefined();
    expect(baseKey(paren)).toBe("paren");
  });
  test("a name's letter (a hardware keyboard) goes into a number base only", () => {
    expect(baseKey({ kind: "type", text: "s", name: true })).toBe("name");
    expect(baseKey({ kind: "type", text: "+", name: true })).toBe("in");
  });
  test("a relation goes after the power (R1123: x², x, =, 4 was (x=4)²)", () => {
    for (const text of ["=", "<", ">"]) expect(baseKey({ kind: "type", text })).toBe("out");
    for (const latex of ["<", ">", "\\le", "\\ge", "\\ne", "=="]) expect(baseKey({ kind: "insert", latex })).toBe("out");
  });
  test("a separator, : and Store ▶ go after the power", () => {
    for (const text of [",", ";", ":"]) expect(baseKey({ kind: "type", text })).toBe("out");
    expect(baseKey({ kind: "insert", latex: "\\blacktriangleright" })).toBe("out");
  });
});
