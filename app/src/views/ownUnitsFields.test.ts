// SPDX-License-Identifier: GPL-3.0-or-later
// G233, R1085: the Your units form's factor, read from the text of the entry line (the fields themselves: ownunitsheet.spec.ts).
import { describe, expect, it } from "vitest";
import { factorText } from "./ownUnitsFields.ts";

const why = (r: ReturnType<typeof factorText>): string => (r.ok ? "ok" : r.message);
const no = {
  factor: "is not a number",
  zero: "above 0",
  fraction: "is a fraction",
} as const;

describe("the factor as typed (G233): stored with a point, whatever the decimal mark", () => {
  it("the comma mark: 201,168 is 201.168", () => {
    expect(factorText("201,168", "comma")).toEqual({ ok: true, text: "201.168" });
    expect(factorText(" 2,5E-3 ", "comma")).toEqual({ ok: true, text: "2.5E-3" });
  });
  it("the point mark: 201.168 as it is, and a comma is refused (never read as a group separator)", () => {
    expect(factorText("201.168", "point")).toEqual({ ok: true, text: "201.168" });
    expect(why(factorText("201,168", "point"))).toContain(no.factor);
  });
  it("the other mark is refused in either setting (1.000,5 is no number we guess at)", () => {
    expect(why(factorText("201.168", "comma"))).toContain(no.factor);
    expect(why(factorText("1.000,5", "comma"))).toContain(no.factor);
    expect(why(factorText("0", "point"))).toContain(no.zero);
  });
});

describe("R1085: the factor takes the ᴇ form and names its real reason", () => {
  it("2ᴇ3 is stored as 2e3, the eV's 1.602176634ᴇ-19 too, whatever the minus sign", () => {
    expect(factorText("2ᴇ3", "point")).toEqual({ ok: true, text: "2e3" });
    expect(factorText("1.602176634ᴇ−19", "point")).toEqual({ ok: true, text: "1.602176634e-19" });
    expect(factorText("1,602176634ᴇ-19", "comma")).toEqual({ ok: true, text: "1.602176634e-19" });
  });
  it("-1 and −2,5 are refused as not above 0, not as no number", () => {
    expect(why(factorText("-1", "point"))).toContain(no.zero);
    expect(why(factorText("−2,5", "comma"))).toContain(no.zero);
    expect(why(factorText("-x", "point"))).toContain(no.factor);
  });
  it("a fraction is refused with its reason", () => {
    expect(why(factorText("1/3", "point"))).toContain(no.fraction);
    expect(why(factorText("1,5/3", "comma"))).toContain(no.fraction);
    expect(why(factorText("a/b", "point"))).toContain(no.factor);
  });
});
