// SPDX-License-Identifier: GPL-3.0-or-later
// R579: the signs of a Solve or Function readout as Home draws them.
import { describe, expect, it } from "vitest";
import { drawnGroups, homeSigns } from "./grouped.ts";

describe("homeSigns (R579)", () => {
  it.each([
    ["-1.5", "−1.5"],
    ["1.5E-7", "1.5E−7"],
    ["-2*i", "−2\u2009i"],
    ["-i", "−i"],
    ["1+i", "1 + i"],
    ["1-2*i", "1 − 2\u2009i"],
    ["1E-5-2E-3*i", "1E−5 − 2E−3\u2009i"],
    ["-1,5+2*i", "−1,5 + 2\u2009i"],
    ["-4.7\u2009k", "−4.7\u2009k"],
    ["2*pi", "2*pi"],
    ["NaN", "NaN"],
  ])("%s", (text, drawn) => expect(homeSigns(text)).toBe(drawn));

  it("after the digit groups, as a readout draws it", () => {
    const settings = { decimalMark: "point", groupSep: "thin" } as Parameters<typeof drawnGroups>[1];
    expect(drawnGroups("-1.04727574077-1.13593988909*i", settings)).toBe("−1.047\u2009275\u2009740\u200977 − 1.135\u2009939\u2009889\u200909\u2009i");
  });
});
