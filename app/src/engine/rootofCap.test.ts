// SPDX-License-Identifier: GPL-3.0-or-later
// G616 (F425): Giac evaluates a rootof to at most 307 digits, so the agreement climb of a text holding one stops at
// ROOTOF_DIGITS (`clamp`), and an element it stops short of the digits asked is unchecked as past the cap. The levels
// here are the shape of r[0]+r[1]+r[2] for the three roots of x^3-3x+1 (an exact 0): noise that differs at every level up
// to 307 digits, then the same clamped value at every level past it.
import { describe, expect, it } from "vitest";
import { agreedFacts, holdsRootof, ROOTOF_DIGITS, type Parts } from "./numeric.ts";
import { decimalFromString } from "./format.ts";

const P = 40;
const CLAMPED = "4.55695126222274843256879660509676352352e-305";

const part = (s: string): Parts => ({ re: decimalFromString(s, P + 2)!, im: decimalFromString("0", P + 2)! });

/** The climb's levels and the precisions it asked for; `agreeFrom`: two levels at or past it agree to 5 digits. */
function climb(agreeFrom = Infinity): { at: (prec: number) => Parts[]; asked: number[] } {
  const asked: number[] = [];
  const at = (prec: number): Parts[] => {
    asked.push(prec);
    if (prec > ROOTOF_DIGITS) return [part(CLAMPED)];
    if (prec >= agreeFrom) return [part(`1.2345${prec}e-100`)];
    return [part(`${(prec % 9) + 1}.${prec}7e-${prec}`)];
  };
  return { at, asked };
}

describe("G616: the climb of a rootof stops below the 307 digits Giac gives it", () => {
  it("without the clamp, the two levels past 307 agree on the clamped value (the bug the clamp guards)", () => {
    const { at, asked } = climb();
    const [f] = agreedFacts([null], 12, P, P, at)!;
    expect(Math.max(...asked)).toBeGreaterThan(307);
    expect(f!.reliableDigits).toBeGreaterThanOrEqual(12);
  });

  it("with the clamp, no level passes ROOTOF_DIGITS and nothing is confirmed", () => {
    const { at, asked } = climb();
    const [f] = agreedFacts([null], 12, P, P, at, undefined, true, ROOTOF_DIGITS)!;
    expect(Math.max(...asked)).toBeLessThanOrEqual(ROOTOF_DIGITS);
    expect(f!.exact).toBe(false);
    expect(f!.reliableDigits).toBeLessThanOrEqual(0);
  });

  it("an element the clamp stops with some digits but fewer than asked is unchecked, marked pastCap", () => {
    const { at } = climb(120);
    const [f] = agreedFacts([null], 12, P, P, at, undefined, true, ROOTOF_DIGITS)!;
    expect(f!.reliableDigits).toBeGreaterThan(0);
    expect(f!.reliableDigits).toBeLessThan(12);
    expect(f!.warn).toBe("unchecked");
    expect(f!.pastCap).toBe(true);
  });

  it("an element confirmed below the clamp keeps its count and no warn", () => {
    const at = (): Parts[] => [part("-1.879385241571816768108218554649462939872")];
    const [f] = agreedFacts([null], 12, P, P, at, undefined, true, ROOTOF_DIGITS)!;
    expect(f!.reliableDigits).toBeGreaterThanOrEqual(12);
    expect(f!.warn).toBeUndefined();
  });

  it("holdsRootof reads Giac's print, not a name that contains the word", () => {
    expect(holdsRootof("1/54*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])+1")).toBe(true);
    expect(holdsRootof("myrootof(2)+1")).toBe(false);
    expect(holdsRootof("sqrt(2)-1")).toBe(false);
  });
});
