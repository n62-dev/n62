// SPDX-License-Identifier: GPL-3.0-or-later
// G841: a definite integral of an identically zero integrand is exactly 0 in Home, never a time-out. Found by the hunts of
// 2026-12-07, verified by sofia on 87ee3bf8b (source: derived: the integrand is 0 by the identities sin²+cos² = 1,
// tan = sin/cos, cosh²−sinh² = 1, cos 2x = cos²−sin²; stock Giac and N62's CAS give 0). On phase-1 Giac's integrator spent
// Home's step budget on each of the four and Home showed ERR timeout (path float-timeout).
import { beforeAll, describe, expect, it } from "vitest";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { defaultHomeSettings, type HomeResult } from "./homeEval.ts";
import { markOf } from "./format.ts";
import type { EngineHost } from "./host.ts";
import { zeroIntegral, wholeIntegral } from "./zeroIntegral.ts";
import type { Giac } from "./numeric.ts";

const ZERO_INTEGRALS = [
  "int(sin(x)^2+cos(x)^2-1,x,0,1)",
  "int(tan(x)-sin(x)/cos(x),x,0,1)",
  "int(cosh(x)^2-sinh(x)^2-1,x,0,1)",
  "int(cos(2*x)-cos(x)^2+sin(x)^2,x,0,1)",
];

const mark = (r: HomeResult) => markOf({ ...r.facts, ...(r.value ? { value: r.value } : {}) }, { format: "STD", digits: defaultHomeSettings.digits });

describe.skipIf(!giacAvailable())("G841: Home, an integral of an identically zero integrand", () => {
  let h: EngineHost;
  beforeAll(async () => {
    h = await nodeHost();
  });

  it.each(ZERO_INTEGRALS)("%s = 0 exactly, no time-out", (input) => {
    const r = h.home(input, defaultHomeSettings).result;
    expect(r.error).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(r.display).toBe("0");
    expect(r.facts.exact).toBe(true);
    expect(mark(r)?.mark).toBe("=");
    // Ans is that 0
    expect(h.eval("pasans").output).toBe("0");
  });

  it("in DEG too (the degree factor in the integrand)", () => {
    const deg = { ...defaultHomeSettings, angle: "deg" as const };
    h.home("1", deg);
    const r = h.home("int(sin(x)^2+cos(x)^2-1,x,0,1)", deg).result;
    expect(r.ok).toBe(true);
    expect(r.display).toBe("0");
    h.home("1", defaultHomeSettings);
  });

  it("stored: a:=int(…) holds 0", () => {
    const r = h.home("g841a:=int(cosh(x)^2-sinh(x)^2-1,x,0,1)", defaultHomeSettings).result;
    expect(r.display).toBe("0");
    expect(h.home("g841a+2", defaultHomeSettings).result.display).toBe("2");
  });

  it("control: int(sin(x)^2+cos(x)^2,x,0,1) = 1", () => {
    const r = h.home("int(sin(x)^2+cos(x)^2,x,0,1)", defaultHomeSettings).result;
    expect(r.display).toBe("1");
    expect(r.facts.exact).toBe(true);
  });

  it("control: ∫₀¹ 10^-20 dx is 1E-20, never 0", () => {
    const r = h.home("int(10^-20,x,0,1)", defaultHomeSettings).result;
    expect(r.ok).toBe(true);
    expect(r.display).toBe("1E-20");
  });

  it("control: a tiny non-zero integral whose exact run times out is never shown as 0", () => {
    const r = h.home("int(sin(x)^2+cos(x)^2-1+10^-20,x,0,1)", defaultHomeSettings).result;
    expect(r.display).not.toBe("0");
    expect(r.value === undefined || r.value.re.digits !== "").toBe(true);
  });
});

describe("G841: wholeIntegral reads the input's one definite integral", () => {
  it.each([
    ["int(f(x),x,0,1)", { f: "f(x)", x: "x", a: "0", b: "1" }],
    [" ( int(sin(t)-sin(t),t,-1,2) ) ", { f: "sin(t)-sin(t)", x: "t", a: "-1", b: "2" }],
    ["integrate(0,x,0,inf)", { f: "0", x: "x", a: "0", b: "inf" }],
  ])("%s", (input, parts) => {
    expect(wholeIntegral(input)).toEqual(parts);
  });
  it.each(["int(x,x)", "1+int(x-x,x,0,1)", "int(int(y-y,y,0,1),x,0,1)", "int(sum(k-k,k,1,3),x,0,1)", "int(x-x,x^2,0,1)", "[int(x-x,x,0,1)]"])("%s: none", (input) => {
    expect(wholeIntegral(input)).toBeNull();
  });
});

/** A stand-in Giac whose simplify answers `simplified` and whose romberg answers `atP`, `atP20` by the Digits set. */
function standIn(simplified: string, atP: string, atP20: string): Giac {
  let digits = 12;
  return {
    eval: (t) => {
      const set = /^Digits:=(\d+)$/.exec(t);
      if (set) return String((digits = Number(set[1])));
      if (t.startsWith("simplify(")) return simplified;
      if (t.includes("romberg(")) return digits === 40 ? atP : atP20;
      if (t.startsWith("when(type(evalf(")) return "1";
      return "0";
    },
    value: () => ({ kind: "error", text: "GIAC_ERROR: not used" }),
  };
}

describe("G841: zeroIntegral's two checks", () => {
  const INPUT = "int(sin(x)^2+cos(x)^2-1,x,0,1)";
  it("simplify 0 and the numeric integral 0 within its bound at P and P + 20: proved", () => {
    expect(zeroIntegral(standIn("0", "-0.196e-40", "-0.579e-61"), INPUT, 40, 12)).toBe(true);
  });
  it("a simplify that says 0 for a non-zero integrand: the numeric integral contradicts it, no proof", () => {
    expect(zeroIntegral(standIn("0", "0.3", "0.3"), INPUT, 40, 12)).toBe(false);
  });
  it("a value that stays the same at P and P + 20 (1E-45, below P's bound alone) is no zero", () => {
    expect(zeroIntegral(standIn("0", "0.1e-44", "0.1e-44"), INPUT, 40, 12)).toBe(false);
  });
  it("a numeric integral that does not converge (Giac's pair) or fails: no proof", () => {
    expect(zeroIntegral(standIn("0", "[0.1,0.2]", "[0.1,0.2]"), INPUT, 40, 12)).toBe(false);
    expect(zeroIntegral(standIn("0", "GIAC_ERROR: x", "GIAC_ERROR: x"), INPUT, 40, 12)).toBe(false);
  });
  it("simplify leaves something: no proof", () => {
    expect(zeroIntegral(standIn("1/100000000000000000000", "0.1e-19", "0.1e-19"), INPUT, 40, 12)).toBe(false);
  });
});
