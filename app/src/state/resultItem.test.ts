// SPDX-License-Identifier: GPL-3.0-or-later
// G919 (F616): a result from an inexact input (a measured constant, an inexact chip or name) keeps no exact rational, so
// there is no "the exact value is" and no Copy as › Exact (docs/04 2.4 and 2.8). The fraction is derived: G's CODATA
// value 6.67430E-11 twice is 133486/10^15 = 66743/500000000000000.
import { describe, expect, it } from "vitest";
import { casItem, homeItem } from "./resultItem.ts";
import { decimalFromString } from "../engine/format.ts";
import { copyFull } from "../clipboard/text.ts";

const TWICE = "66743/500000000000000";
const value = { re: decimalFromString("1.33486e-10")!, im: decimalFromString("0")! };
const home = { ok: true, display: "1.33486E-10", approximate: false, exact: TWICE, value, facts: { exact: true, reliableDigits: null }, full: "1.33486E-10" };
const cas = { ok: true, text: TWICE, facts: { exact: false, reliableDigits: null } };

describe("an inexact input keeps no rational (G919)", () => {
  it("homeItem", () => {
    expect(homeItem(home, true)).not.toHaveProperty("rational");
  });
  it("casItem", () => {
    expect(casItem(cas, true)).not.toHaveProperty("rational");
  });
  it("a result the engine marks approximate (a stored name's inexact facts) has none either", () => {
    expect(homeItem({ ...home, approximate: true, facts: { exact: false, reliableDigits: 40 } }, false)).not.toHaveProperty("rational");
    expect(casItem({ ...cas, approximate: true }, false)).not.toHaveProperty("rational");
  });
  it("Copy full value of a CAS fraction from an inexact input still rounds its 40th digit (2/3: …667)", () => {
    const item = { latex: "", status: "done", text: "2/3", ...casItem({ ...cas, text: "2/3" }, true) };
    expect(copyFull(item)).toBe(`0.${"6".repeat(39)}7`);
  });
  it("Copy full value in DEG, where the text drawn is the fraction and `full` the radian text: the digits", () => {
    // CAS DEG, G*asin(1/2): G's 66743/10^15 × 30 = 200229/10^14 = 2.00229E-9
    const r = { ...cas, text: "200229/100000000000000", full: "66743/1000000000000000*pi/6/(pi/180)" };
    const item = { latex: "", status: "done", text: r.text, ...casItem(r, true) };
    expect(copyFull(item)).toBe("2.00229E-9");
  });
  it("controls: an exact input keeps it", () => {
    const rational = { n: "66743", d: "500000000000000" };
    expect(homeItem(home, false).rational).toEqual(rational);
    expect(casItem(cas, false).rational).toEqual(rational);
  });
});
