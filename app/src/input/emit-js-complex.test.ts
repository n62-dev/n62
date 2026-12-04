// SPDX-License-Identifier: GPL-3.0-or-later
// R949: a plot sample that is NaN in real doubles is retried once in complex arithmetic; a real result is kept.
import { describe, expect, it } from "vitest";
import { compileDefinition } from "../apps/function/compile.ts";

const fnOf = (latex: string, angle: "rad" | "deg" = "rad"): ((x: number) => number) => {
  const f = compileDefinition(latex, angle).fn;
  if (!f) throw new Error(`no fn for ${latex}`);
  return f;
};

describe("R949: a real value reached through a complex intermediate is drawn", () => {
  it("|acos x| past 1 is Home's value", () => {
    const f = fnOf("\\left|\\arccos\\left(x\\right)\\right|");
    expect(f(2)).toBeCloseTo(1.3169578969248, 12);
    expect(f(-2)).toBeCloseTo(Math.hypot(Math.PI, 1.3169578969248), 12); // acos(-2) = π - 1.317i
    expect(f(0.5)).toBe(Math.acos(0.5)); // a real sample is the real path's
  });
  it("(√x)² below 0 is x", () => {
    const f = fnOf("\\left(\\sqrt{x}\\right)^2");
    expect(f(-2)).toBeCloseTo(-2, 12);
    expect(f(-0.25)).toBeCloseTo(-0.25, 12);
    expect(f(3)).toBeCloseTo(3, 12);
  });
  it("|√x| and |ln x| below 0", () => {
    expect(fnOf("\\left|\\sqrt{x}\\right|")(-4)).toBeCloseTo(2, 12);
    expect(fnOf("\\left|\\ln\\left(x\\right)\\right|")(-1)).toBeCloseTo(Math.PI, 12);
  });
  it("a value with an imaginary part stays a break", () => {
    expect(fnOf("\\sqrt{x}")(-2)).toBeNaN();
    expect(fnOf("\\ln\\left(x\\right)")(-2)).toBeNaN();
    expect(fnOf("\\arcsin\\left(x\\right)")(2)).toBeNaN();
    expect(fnOf("x^{0.2}")(-32)).toBeNaN();
    expect(fnOf("\\sqrt{x}+1")(-1)).toBeNaN();
  });
  it("0/0 and ∞-∞ stay NaN", () => {
    expect(fnOf("\\frac{x}{x}")(0)).toBeNaN();
    expect(fnOf("\\frac{1}{x}-\\frac{1}{x}")(0)).toBeNaN();
  });
  it("the angle mode applies in the retry", () => {
    expect(fnOf("\\left|\\arccos\\left(x\\right)\\right|", "deg")(2)).toBeCloseTo((1.3169578969248 * 180) / Math.PI, 9);
  });
  it("a function with no NaN sample gives the real path's values exactly", () => {
    const f = fnOf("\\sin\\left(x\\right)");
    for (let i = 0; i < 1000; i++) expect(f(i / 50 - 10)).toBe(Math.sin(i / 50 - 10));
  });
});
