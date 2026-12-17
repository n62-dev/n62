// SPDX-License-Identifier: GPL-3.0-or-later
// G842: the sign test past double range and the bisection on the ordered doubles (no engine needed).
import { describe, expect, it } from "vitest";
import { num, signedNum } from "./solve1.ts";
import { ordMid } from "./orderedDoubles.ts";

describe("signedNum (G842)", () => {
  it("keeps the sign of a value past double range, where num has none", () => {
    expect(num("0.501187233627272285001554186886e329")).toBeUndefined();
    expect(signedNum("0.501187233627272285001554186886e329")).toBe(Infinity);
    expect(signedNum("-0.5e400")).toBe(-Infinity);
    expect(signedNum("2.5")).toBe(2.5);
  });
  it("reads Giac's signed infinities, never the unsigned one of a pole", () => {
    expect(signedNum("-infinity")).toBe(-Infinity);
    expect(signedNum("+infinity")).toBe(Infinity);
    expect(signedNum("infinity")).toBeUndefined();
    expect(signedNum("undef")).toBeUndefined();
    expect(signedNum("1+2*i")).toBeUndefined();
  });
});

describe("ordMid (G842)", () => {
  it("halves the doubles between its ends: toward 0 it falls by orders of magnitude, not by halves", () => {
    const m = ordMid(0.18, 0);
    expect(m).toBeGreaterThan(0);
    expect(m).toBeLessThan(1e-100);
    expect(ordMid(-0.28, 0.36)).toBeGreaterThanOrEqual(0);
  });
  it("stays inside its ends, and gives an end back when they are adjacent doubles", () => {
    const m = ordMid(1, 2);
    expect(m > 1 && m < 2).toBe(true);
    const next = 1 + Number.EPSILON;
    expect([1, next]).toContain(ordMid(1, next));
    expect(ordMid(-3, -2) < -2 && ordMid(-3, -2) > -3).toBe(true);
  });
  it("reaches any double between its ends in at most 64 steps", () => {
    let [good, bad] = [0.5, 0]; // the edge 0; look for the first double below 1E-304
    let i = 0;
    for (; i < 64 && good >= 1e-304; i++) {
      const m = ordMid(good, bad);
      if (m >= 1e-304) good = m;
      else bad = m;
      const n = ordMid(good, bad);
      if (n === good || n === bad) break;
    }
    expect(i).toBeLessThan(64);
    expect(bad).toBeLessThan(1e-304);
    expect(bad).toBeGreaterThan(0);
  });
});
