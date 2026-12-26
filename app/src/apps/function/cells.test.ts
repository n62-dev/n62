// SPDX-License-Identifier: GPL-3.0-or-later
// R1073 (F607): which answers are no number, and the names Num says it of. The engine's part (a symbolic answer has no
// value and no kind) is held by function.spec.ts's R1073 row on the real Giac.
import { describe, expect, it } from "vitest";
import { cellText, csvCell, judged, numNotes } from "./cells.ts";
import type { Cell } from "./engineApi.ts";
import type { NameRead } from "./stored.ts";

const facts = { exact: false, reliableDigits: null } as const;
/** An answer with no `value`: the engine's print of a symbol, a list or a quantity. */
const print = (display: string): Cell => ({ ok: true, display, facts });
const settings = { digits: 12, angle: "rad", format: "std" } as const;
const reads: ReadonlyMap<string, NameRead> = new Map<string, NameRead>([
  ["Y", { why: "noValue" }],
  ["L", { why: "notReal" }],
  ["C", { value: 3, unit: "m" }],
  ["A", { value: 2 }],
]);
const text = (c: Cell): string => cellText(c, settings);

describe("R1073: a cell is a number or says why not", () => {
  it("a print of an unset name or a list says not a number, with no name read too", () => {
    for (const [uses, shown] of [[["Y"], "Y*3/10"], [["L"], "[0.3,0.6]"], [["A", "Y"], "2+Y"], [[], "[0.3,2]"]] as const)
      expect(text(judged(print(shown), uses, reads))).toBe("not a number");
  });
  it("its print is in no CSV row and no copy", () => {
    expect(csvCell(judged(print("Y*3/10"), ["Y"], reads), () => "Y*3/10", {}, (s) => s)).toBe("");
  });
  it("a value with a unit keeps its print, but not beside an unset name", () => {
    expect(text(judged(print("(9/10)_m"), ["C"], reads))).toBe("(9/10)_m");
    expect(text(judged(print("(9/10)_m*Y"), ["C", "Y"], reads))).toBe("not a number");
  });
  it("a pole, a refused cell and a number are as before", () => {
    expect(text(judged({ ...print("∞?"), kind: "infinity" }, [], reads))).toBe("NaN");
    expect(text(judged({ ...print("x"), ok: false }, ["Y"], reads))).toBe("undefined");
    expect(judged({ ...print("3"), value: {} as NonNullable<Cell["value"]> }, ["Y"], reads).noNumber).toBeUndefined();
  });
  it("Num names each name once, over two columns", () => {
    const cell = judged(print("Y"), ["Y"], reads);
    const rows = new Map([["1", [cell, cell, judged(print("[1,2]"), ["L"], reads)]]]);
    expect(numNotes([0, 1, 2], rows, [{ uses: ["Y"] }, { uses: ["Y", "A"] }, { uses: ["L"] }], reads)).toEqual([
      "Y: not a number, it holds no value",
      "L: not a number, its value is not a real number",
    ]);
  });
});
