// SPDX-License-Identifier: GPL-3.0-or-later
// A204: closureOf gives the doubles `new Function` gave for the sources the two plot emitters write. Expected values:
// derived (JavaScript's own evaluation of the same source).
import { describe, expect, it } from "vitest";
import type { Json } from "./emit.ts";
import { CONST, FN1, jsonToJs } from "./emit-js.ts";
import { CX, jsonToJsComplex, withComplexRetry } from "./emit-js-complex.ts";
import { closureOf } from "./jsClosure.ts";

const n = (num: string): Json => ({ num });
const cases: Json[] = [
  ...Object.keys(FN1).map((h): Json => [h, "x"]),
  ...Object.keys(CONST).map((c): Json => ["Add", "x", c]),
  ["Add", "x", n("2"), ["Negate", "x"], n("1.5e-7")],
  ["Subtract", "x", ["Subtract", "x", n(".5")]],
  ["Divide", ["Multiply", "x", n("3."), "x"], ["Subtract", "x", n("1")]],
  ["Negate", ["Power", "x", n("2")]],
  ["Power", "x", ["Divide", n("2"), n("5")]],
  ["Power", ["Negate", "x"], ["Negate", n("0.5")]],
  ["Root", "x", n("3")],
  ["Root", "x", n("4")],
  ["Root", "x", n("5")],
  ["Log", "x", n("2")],
  ["Max", "x", n("0.5"), ["Sqrt", "x"]],
  ["Min", "x", ["Abs", ["Ln", "x"]]],
  ["Cot", "x"],
  ["Degrees", ["Sec", "x"]],
  ["Add", "x", "a"],
];
const values = new Map([["a", -2.5e21]]);
const xs = [-8, -2, -0.5, -0, 0, 0.3, 1, 2.5, 30, 1e300, Infinity, NaN];

describe("closureOf computes what new Function computed", () => {
  for (const deg of [false, true])
    it.each(cases.map((c) => [JSON.stringify(c), c] as const))(`%s (${deg ? "DEG" : "RAD"})`, (_, json) => {
      const realSrc = jsonToJs(json, ["x"], deg, values);
      const cxSrc = jsonToJsComplex(json, ["x"], deg, values);
      const native = new Function("x", `return ${realSrc};`) as (x: number) => number;
      const nativeBoth = new Function("C", `return function(x){const y=${realSrc};if(y===y)return y;C.begin();return C.keep(${cxSrc});};`)(CX) as (x: number) => number;
      const mine = closureOf(realSrc, "x", { Math, Infinity }) as (x: number) => number;
      const mineBoth = withComplexRetry(realSrc, cxSrc);
      for (const x of xs) {
        expect(Object.is(mine(x), native(x)), `${realSrc} at ${x}: ${mine(x)} vs ${native(x)}`).toBe(true);
        expect(Object.is(mineBoth(x), nativeBoth(x)), `${cxSrc} at ${x}: ${mineBoth(x)} vs ${nativeBoth(x)}`).toBe(true);
      }
    });

  it("reaches nothing but the names it is given and their own members", () => {
    for (const src of ["globalThis", "Math.constructor", "Math.sin.constructor(1)", "x.constructor", "Math.max(x).re.constructor", "x;1", "x=1", "x[0]", "x x", "(x"])
      expect(() => closureOf(src, "x", { Math }), src).toThrow();
  });
});
