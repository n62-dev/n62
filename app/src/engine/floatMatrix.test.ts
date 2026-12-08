// SPDX-License-Identifier: GPL-3.0-or-later
// G832 (F521): Home's float path after an exact time-out read a matrix literal with a typed decimal at W and W + 20.
// Giac's arithmetic on a vector mixing floats and exact entries runs in doubles at every Digits, so both reads shared
// those doubles and ≈ confirmed 38 digits of inv(sin(M)) where 13 are right (mpmath inverse(sinm(M)) at 60 and 100
// digits: [1,1] -83.9553963893328597354…, [1,2] 0.000172246591593290…; phase-1 showed …3335678… and 0.000172246591592).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { floatBesideVector } from "./numericRead.ts";

const M = "[[0.1,12,12],[factorial(7),factorial(10),12],[3,1,3]]/10^3";

describe("G832: floatBesideVector", () => {
  it("reads a vector literal beside a typed decimal", () => {
    expect(floatBesideVector(`inv(sin(${M}))`)).toBe(true);
    expect(floatBesideVector("[1,2]/3.1")).toBe(true);
    expect(floatBesideVector("exp(10^-14*[[pi,2E3],[1,7]])")).toBe(true);
    expect(floatBesideVector("[[1,2],[3,4]]^-1*0.5")).toBe(true);
  });
  it("G832f1: reads a typed list (the parser writes braces as list[…]) as a literal", () => {
    expect(floatBesideVector("list[0.1,1]/3")).toBe(true);
    expect(floatBesideVector("mylist[0]*0.5")).toBe(false); // a name that ends in list indexes
    expect(floatBesideVector("l[0]*0.5")).toBe(false);
  });
  it("reads no vector in an index, and no float in a string or a name", () => {
    expect(floatBesideVector("l[0]*0.5")).toBe(false);
    expect(floatBesideVector("f(x)[1]+2.5")).toBe(false);
    expect(floatBesideVector('["a 2.5",1]/3')).toBe(false);
    expect(floatBesideVector("[x1e5,2]/3")).toBe(false); // x1e5 and a2E3 are names: their digits are no typed float
    expect(floatBesideVector("[a2E3,1]/3")).toBe(false);
    expect(floatBesideVector("[x1e5,2]/3.5")).toBe(true); // the control: a real decimal beside the same vector
    expect(floatBesideVector('"a]"[0]*0.5')).toBe(false); // a string indexed, not a literal
    expect(floatBesideVector(`inv(sin(${M.replace("0.1", "1/10")}))`)).toBe(false);
  });
});

describe.skipIf(!giacAvailable())("G832: the float path's shared doubles", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const home = (input: string, digits: number) => host.home(input, { ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) }).result;

  it("confirms no digit of inv(sin(M)) at 30 or 12 digits (it confirmed 38)", () => {
    for (const digits of [30, 12]) {
      const r = home(`inv(sin(${M}))`, digits);
      expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true });
      expect(r.facts).toMatchObject({ exact: false, reliableDigits: null, warn: "unchecked" });
    }
  });

  it("confirms no digit of one entry either (a number whose input holds the matrix)", () => {
    const r = home(`inv(sin(${M}))[0][1]`, 12);
    expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true });
    expect(r.facts).toMatchObject({ reliableDigits: null, warn: "unchecked" });
  });

  it("G832f1: confirms no digit when the matrix is typed as a list of lists (braces, list[…])", () => {
    const r = home(`inv(sin(${M.replace(/\[/g, "list[")}))`, 12);
    expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true });
    expect(r.facts).toMatchObject({ reliableDigits: null, warn: "unchecked" });
  });

  it("leaves sin(M) on the exact path, with its own ⚠ (pastCap)", () => {
    const r = home(`sin(${M})[1][1]`, 12);
    expect(r).toMatchObject({ ok: true, path: "exact", display: "-0.25756542746" });
    expect(r.facts.why).toMatchObject({ pastCap: true });
  });
});
