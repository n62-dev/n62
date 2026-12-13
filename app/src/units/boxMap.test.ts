// SPDX-License-Identifier: GPL-3.0-or-later
// R1009: the kept units mapped onto an edited formula by its numbers and names (units/boxMap.ts), never by position alone.
import { describe, expect, it } from "vitest";
import { slotFormula } from "../input/unitFormula.ts";
import { drawnOrder, mapBoxes } from "./boxMap.ts";

const [A, B, C] = [{ tokens: [{ unit: "kg" }] }, { tokens: [{ unit: "m" }] }, { tokens: [{ unit: "s" }] }];
/** The units of `to`'s boxes left to right ("-": empty), kept from `from` with `units` left to right. */
function mapped(from: string, units: (typeof A | undefined)[], to: string): string {
  const old = drawnOrder(slotFormula(from));
  const slots = Object.fromEntries(old.flatMap((id, i) => (units[i] ? [[id, units[i] as typeof A]] : [])));
  const now = slotFormula(to);
  const got = mapBoxes({ latex: from, slots }, to, now, {});
  return drawnOrder(now).map((id) => got?.[id]?.tokens[0]?.unit ?? "-").join(" ");
}

describe("mapBoxes (R1009)", () => {
  const two = "1200\\times2.5";
  it.each([
    ["the same line", two, [A, B], two, "kg m"],
    ["a number changed", two, [A, B], "1200\\times2.6", "kg m"],
    ["the first changed", two, [A, B], "1300\\times2.5", "kg m"],
    ["one added", two, [A, B], "1200\\times2.5\\times3", "kg m -"],
    ["one inserted in front", two, [A, B], "3\\times1200\\times2.5", "- kg m"],
    ["one inserted between", two, [A, B], "1200\\times9\\times2.5", "kg - m"],
    ["the middle one deleted", "2\\times3\\times4", [A, B, C], "2\\times4", "kg s"],
    ["the first deleted", "2\\times3\\times4", [A, B, C], "3\\times4", "m s"],
    ["a number again: the earlier one keeps it", "2", [A], "2\\times2", "kg -"],
    ["into a fraction", two, [A, B], "\\frac{1200}{2.5}", "kg m"],
    ["a name is its own", "v\\times2", [A, B], "w\\times2", "- m"],
    ["a name moved past a new number", "v\\times2", [A, B], "3\\times v\\times2", "- kg m"],
    ["from an empty line", "", [A], "72", "-"],
  ])("%s", (_, from, units, to, want) => {
    expect(mapped(from as string, units as (typeof A)[], to as string)).toBe(want);
  });

  it("the end slot's unit stays", () => {
    const got = mapBoxes({ latex: two, slots: { end: C } }, "1200", slotFormula("1200"), {});
    expect(got).toEqual({ end: C });
  });

  it("the walk order is the drawn one: a name before the number after it", () => {
    expect(drawnOrder(slotFormula("v\\times2"))).toEqual(["u2", "u1"]);
  });
});
