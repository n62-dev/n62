// SPDX-License-Identifier: GPL-3.0-or-later
// R1000: the one LaTeX group scanner, over the cases of its callers (tokenize.ts, entry/cursorFn.ts, unitFormula.ts).
import { describe, expect, it } from "vitest";
import { groupClose } from "./groupClose.ts";

/** [line, start, kind, the closer's index or -1] */
const CASES: [string, number, "{" | "[", number][] = [
  ["{a}b", 0, "{", 2],
  ["{a", 0, "{", -1],
  ["[a", 0, "[", -1],
  ["[a[b]c]", 0, "[", 6], // the outer ]
  ["\\frac{a}{b}", 5, "{", 7], // a command's groups
  ["\\frac{a}{b}", 8, "{", 10],
  ["\\frac{a}{b}", 0, "{", -1], // no group opens at the command
  ["{a{b}c}", 0, "{", 6],
  ["{\\}}", 0, "{", 3], // escaped braces do not count
  ["[\\]]", 0, "[", 3],
  ["[{]}]x", 0, "[", 4], // a ] inside braces
  ["[{[}]", 0, "[", 4], // and a [
  ["[a}]", 0, "[", -1], // the group the [ stands in ends first
  ["{]}", 0, "{", 2],
  ["[2]", 0, "{", -1], // the other kind
  ["{2}", 0, "[", -1],
  ["x", 1, "{", -1], // off the line
];

describe("groupClose (R1000)", () => {
  it.each(CASES)("%s at %i (%s) -> %i", (s, i, open, want) => {
    expect(groupClose(s, i, open)).toBe(want);
  });
});
