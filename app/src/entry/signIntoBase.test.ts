// SPDX-License-Identifier: GPL-3.0-or-later
// R1002 (owner, 2026-12-09: "sign into the box"): x² on an empty line leaves `□²` with the □ selected; a sign typed then goes into the
// box, bracketed, so `x², (−), 3` is (−3)² = 9 and not −3² = −9 (R989 put it before the box). Another operator typed there still goes
// before it (R989). The line is what MathLive's getElementInfo gives for `\placeholder{}^2` (pickTerm.test.ts's way: latex and depth
// per offset, a power's script after its base); the field records what it is asked to insert and run.
import { describe, expect, test } from "vitest";
import type { MathfieldElement } from "mathlive";
import { runOnField } from "./field.ts";

type Atom = [latex: string, depth: number];
const PH = "\\placeholder{}";
/** `□²` (x² on an empty line) and `□⁻¹` (Shift + ÷): the base's □ at offset 1, the script atom after the exponent. */
const SQ: Atom[] = [["", 0], [PH, 0], ["", 1], ["2", 1], ["^2", 0]];
const INV: Atom[] = [["", 0], [PH, 0], ["", 1], ["-", 1], ["1", 1], ["^{-1}", 0]];

/** The field on `atoms` with [a, b] selected; `done` lists every insert (its latex) and command, in order. */
function field(atoms: Atom[], [a, b]: [number, number]): { mf: MathfieldElement; done: string[] } {
  const done: string[] = [];
  const mf = {
    mode: "math",
    lastOffset: atoms.length - 1,
    position: b,
    selection: { ranges: [[a, b]] },
    selectionIsCollapsed: a === b,
    getElementInfo: (o: number) => {
      const x = atoms[o];
      return x ? { latex: x[0], depth: x[1] } : undefined;
    },
    getValue: () => atoms.map(([l]) => l).join(""),
    insert: (latex: string) => void done.push(latex),
    executeCommand: (c: string) => void done.push(`<${c}>`),
    focus: () => {},
  };
  return { mf: mf as unknown as MathfieldElement, done };
}

describe("R1002: a sign typed on a power's selected □ base goes into it, bracketed", () => {
  for (const [what, atoms] of [["x²", SQ], ["x⁻¹", INV]] as const)
    for (const sign of ["-", "+"]) {
      test(`${what}, then ${sign}: (${sign}□) in the base's place, the □ after the sign taken so the caret stays after it`, () => {
        const { mf, done } = field(atoms, [0, 1]);
        runOnField(mf, { kind: "type", text: sign });
        expect(done).toEqual([`\\left(${sign}${PH}\\right)`, "<deleteBackward>"]);
      });
    }
  test("another operator there still goes before the □, the □ selected (R989)", () => {
    const { mf, done } = field(SQ, [0, 1]);
    runOnField(mf, { kind: "type", text: "\\times" });
    expect(done).toEqual([`\\times${PH}`]);
  });
  // R1002f1: the × key is an insert of \times (spec/keyboard.yaml), not a typed character; so is one-line ÷ (\div) and the dot product
  for (const latex of ["\\times", "\\div", "\\cdot"])
    for (const [what, atoms] of [["x²", SQ], ["x⁻¹", INV]] as const)
      test(`${what}, then the key that inserts ${latex}: before the □, the □ selected (R1002f1)`, () => {
        const { mf, done } = field(atoms, [0, 1]);
        runOnField(mf, { kind: "insert", latex });
        expect(done).toEqual([`${latex}${PH}`]);
      });
});
