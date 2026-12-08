// SPDX-License-Identifier: GPL-3.0-or-later
// R949: a plot sample that is NaN in real doubles is retried once in complex arithmetic; a real result is kept.
import { describe, expect, it } from "vitest";
import { compileDefinition } from "../apps/function/compile.ts";
import { CONST, FN1, jsonToJs } from "./emit-js.ts";
import { CX, jsonToJsComplex } from "./emit-js-complex.ts";
import type { Json } from "./emit.ts";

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
    expect(fnOf("\\ln\\left(x\\right)+10^{10}")(-1)).toBeNaN(); // a large real offset does not hide the imaginary part
    expect(fnOf("\\sqrt{x}+10^{9}")(-0.5)).toBeNaN();
    expect(fnOf("\\ln\\left(x\\right)+10^{16}")(-1)).toBeNaN(); // 1e16 + πi: the bound is the imaginary size, not the result's
  });
  it("a signed zero does not pick the other side of a branch cut (Giac has none)", () => {
    // Home: (i/√2)(i√2) = -1
    expect(fnOf("\\left(\\frac{1}{x}\\right)^{0.5}x^{0.5}")(-2)).toBeCloseTo(-1, 12); // was +1 (wrong sign)
    // Home: 2πi, not real
    expect(fnOf("\\ln\\left(\\frac{1}{x}\\right)+\\ln\\left(x\\right)")(-2)).toBeNaN();
    // Home: -0.645
    expect(fnOf("\\cos\\left(x\\right)^{0.5}\\left(x-3\\right)^{0.5}")(2)).toBeCloseTo(-0.645, 3);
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

// The two emitters walk the same tree by hand; this keeps them one rule (the retry must not drop or differ).
describe("R949: emit-js-complex.ts agrees with emit-js.ts head by head", () => {
  const cases: [string, Json][] = [
    ...Object.keys(FN1).map((h): [string, Json] => [h, [h, "x"]]),
    ...Object.keys(CONST).map((c): [string, Json] => [c, ["Add", "x", c]]),
    ["Add", ["Add", "x", { num: "2" }, "x"]],
    ["Subtract", ["Subtract", "x", { num: "2" }]],
    ["Negate", ["Negate", "x"]],
    ["Multiply", ["Multiply", "x", { num: "3" }, "x"]],
    ["Divide", ["Divide", { num: "1" }, "x"]],
    ["Power", ["Power", "x", { num: "2" }]],
    ["Power frac", ["Power", "x", { num: "2.5" }]],
    ["Power odd root", ["Power", "x", ["Divide", { num: "1" }, { num: "3" }]]],
    ["Power odd root p", ["Power", "x", ["Divide", { num: "2" }, { num: "5" }]]],
    ["Delimiter", ["Delimiter", "x"]],
    ["Degrees", ["Degrees", "x"]],
    ["Root", ["Root", "x", { num: "2" }]],
    ["Root odd", ["Root", "x", { num: "3" }]],
    ["Root odd 5", ["Root", "x", { num: "5" }]],
    ["Log", ["Log", "x"]],
    ["Log base", ["Log", "x", { num: "2" }]],
    ["Max", ["Max", "x", { num: "0.5" }]],
    ["Min", ["Min", "x", { num: "0.5" }]],
    ["Cot", ["Cot", "x"]],
    ["Sec", ["Sec", "x"]],
    ["Csc", ["Csc", "x"]],
  ];
  const close = (a: number, b: number): boolean => a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
  for (const deg of [false, true]) {
    for (const [name, json] of cases) {
      it(`${name} (${deg ? "DEG" : "RAD"})`, () => {
        // every head the real emitter accepts, the complex one accepts too
        const realSrc = jsonToJs(json, ["x"], deg);
        const cxSrc = jsonToJsComplex(json, ["x"], deg);
        const real = new Function("x", `return ${realSrc};`) as (x: number) => number;
        const cplx = new Function("C", "x", `C.begin();return C.keep(${cxSrc});`) as (C: typeof CX, x: number) => number;
        let finite = 0;
        for (const x of [0.3, 0.7, 1.5, 2.5, 30]) {
          const want = real(x);
          if (Number.isNaN(want)) continue;
          finite++;
          const got = cplx(CX, x);
          expect(close(got, want), `${name} at ${x}: ${got} vs ${want}`).toBe(true);
        }
        expect(finite).toBeGreaterThan(0);
      });
    }
  }
});
