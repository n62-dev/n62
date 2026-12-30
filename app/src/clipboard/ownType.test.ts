// SPDX-License-Identifier: GPL-3.0-or-later
// R1107: our own clipboard type: what it keeps, and what it refuses to read as LaTeX.
import { describe, expect, test } from "vitest";
import { readOwn, writeOwn } from "./ownType.ts";

const chip = { value: "1/3", exact: true };

describe("R1107: our clipboard type", () => {
  test("the line comes back with the chips it refers to, and no other", () => {
    const data = writeOwn("\\res{2}{x}+1", { "res:1": chip, "res:2": chip }, false, false);
    expect(readOwn(data, false)).toEqual({ latex: "\\res{2}{x}+1", chips: { "res:2": chip }, part: false });
  });
  test("a part of a line says so", () => {
    expect(readOwn(writeOwn("+4", {}, false, true), false)).toEqual({ latex: "+4", chips: {}, part: true });
  });
  test("Ans stays live: it needs no chip", () => {
    expect(readOwn(writeOwn("\\ans+1", {}, false, false), false)).toEqual({ latex: "\\ans+1", chips: {}, part: false });
  });
  test("a chip without its value is refused: its number would name another value", () => {
    expect(readOwn(writeOwn("\\res{2}{x}", {}, false, false), false)).toBeNull();
  });
  test("another decimal mark: refused, the line's marks would read otherwise", () => {
    expect(readOwn(writeOwn("1.5", {}, false, false), true)).toBeNull();
    expect(readOwn(writeOwn("1,5", {}, true, false), false)).toBeNull();
  });
  test("what is not ours is null", () => {
    for (const data of ["", "x^2", "null", "{}", '{"latex":""}', '{"latex":5}']) expect(readOwn(data, false)).toBeNull();
  });
});
