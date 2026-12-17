// SPDX-License-Identifier: GPL-3.0-or-later
// G505: Solve's and the Function app's analysis give their info as codes ({ code, args }, engine/infoCodes.ts), never as a sentence;
// the views word them (i18n/enInfo.ts). One case per branch of the info strings, on the real Giac (the words themselves are
// pinned in i18n/enInfo.test.ts), and a source check that none of the table's English is left in the three engine files.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { fakeGiac } from "./fakeGiac.ts";
import { info, type Info } from "./infoCodes.ts";
import { solve1 } from "./solve1.ts";
import { enInfo } from "../i18n/enInfo.ts";
import type { AnalysisRequest } from "./types.ts";

const CODES = new Set<string>(Object.keys(enInfo));
const s = defaultHomeSettings;
/** The codes of an info line, nested ones included; fails on anything that is not a part of the closed union. */
function codesOf(parts: Info): string[] {
  expect(Array.isArray(parts)).toBe(true);
  return parts.flatMap((p) => {
    expect(typeof p).toBe("object");
    expect(CODES.has(p.code), p.code).toBe(true);
    const nested = Object.values(p.args ?? {}).filter((v): v is Info => Array.isArray(v) && v.length > 0 && typeof v[0] === "object");
    return [p.code, ...nested.flatMap(codesOf)];
  });
}
const top = (parts: Info): string[] => parts.map((p) => p.code);

describe.skipIf(!giacAvailable())("G505: the info lines are codes (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const one = (eq: string, guess: string, knowns?: { name: string; value: string }[]) =>
    host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: [guess], ...(knowns ? { knowns } : {}) }, s);
  const sys = (eqs: string[], guesses: string[]) => host.solve({ kind: "equations", equations: eqs, unknowns: ["x", "y"], guesses }, s);
  const poly = (equation: string) => host.solve({ kind: "poly", equation, unknown: "x" }, s);
  const an = (r: AnalysisRequest) => host.analyze(r, s);

  describe("Solve: one equation (solve1)", () => {
    it("a sign change: the search points as the texts they are", () => {
      expect(one("x*exp(x)=5", "1").info).toEqual([info("signChange", { a: "1.32", b: "1.64" })]);
    });
    it("f is 0 at the first point; a root the CAS proves is exact", () => {
      expect(one("x-1=0", "1").info).toEqual([info("exactZero", { at: "1" }), info("exactRoot")]);
      expect(top(one("x^2-4=0", "1").info)).toEqual(["signChange", "exactRoot"]);
    });
    it("no sign change: Newton and polish", () => {
      expect(top(one("x^2=0", "1").info)).toEqual(["newtonRoot", "exactRoot"]);
    });
    it("x²+1=0 from a guess: no sign change, Newton did not converge", () => {
      const o = one("x^2+1=0", "0");
      expect(o.ok).toBe(false);
      expect(o.error).toBe("no-root");
      expect(o.info).toEqual([info("noSignChange")]);
    });
    it("a guess that is not a real number is a code, and the error follows from it", () => {
      const o = one("x^2=4", "abc");
      expect(o.error).toBe("bad-input");
      expect(o.info).toEqual([info("guessNotReal")]);
    });
    it("a removable singularity, then the other sign changes; a pole", () => {
      // G844: no "2 sign change(s)" after it: those were points where f is 0 only at W digits (cancellation), no sign change
      expect(one("sin(x)/x=1", "0.1").info).toEqual([info("removableSingularity", { at: "0" })]);
      expect(one("1/x=0", "1").info).toEqual([info("signChangesNoRoot", { n: 1 })]);
    });
    it("a bracket narrowed on the signs of f (G838): f a double, f′ without a number", () => {
      expect(top(one("chisquare_cdf(3,x)=0.5", "2").info)).toEqual(["signChange", "narrowedDouble"]);
      expect(top(one("Gamma(x)=100", "5").info)).toEqual(["signChange", "narrowedNoDerivative"]);
    });
    it("a root of Giac's closed form that Home refuses as typed (G607): the refusals' words stay Home's", () => {
      const o = one("integrate(1/t^2,t,-1,x)=-2", "0.5");
      expect(o.ok).toBe(false);
      const refused = o.info.find((p) => p.code === "closedFormRootsRefused");
      expect(refused?.args).toEqual({ why: [expect.stringContaining("The integral does not converge")] });
    });
    it("a bad equation (Giac's error) is the code, its own text a giacError", () => {
      const giac = fakeGiac((t) => (t.startsWith("pasf:=") ? "GIAC_ERROR: bad" : "0"));
      const r = solve1(giac, "x+1=0", "x", "0");
      expect(r.ok).toBe(false);
      expect(r.info).toEqual([info("badEquation")]);
      expect(r.why).toEqual(info("giacError", { text: "GIAC_ERROR: bad" }));
    });
  });

  describe("Solve: systems, polynomials and the request", () => {
    it("a system: the method that solved it, as a code", () => {
      expect(sys(["x^2+y^2=4", "y=exp(x)"], ["-1", "1"]).info).toEqual([info("solvedVia", { via: "hybridsj" })]);
    });
    it("a system with no solution: what each method tried, as codes inside noSolutionFromGuesses", () => {
      const o = sys(["x^2+y^2=-1", "y=x"], ["1", "1"]);
      expect(o.error).toBe("no-root");
      expect(top(o.info)).toEqual(["noSolutionFromGuesses"]);
      expect(codesOf(o.info)).toEqual(["noSolutionFromGuesses", "triedResidual", "triedResidual", "triedNoResult"]);
    });
    it("a system whose closed form Home refuses: the refusal is a part of what was tried (G607)", () => {
      const o = sys(["integrate(1/t^2,t,-1,x)=y", "y=-2"], ["0.5", "0"]);
      expect(codesOf(o.info)).toContain("closedFormRefused");
    });
    it("a polynomial: all the roots; not a polynomial; a constant", () => {
      expect(poly("x^3-2*x+1=0").info).toEqual([info("allRoots", { count: 3, deg: 3 })]);
      expect(poly("sin(x)=0").info).toEqual([info("notPolynomial", { name: "x" })]);
      expect(poly("3=0").info).toEqual([info("constantNoRoots")]);
    });
    it("the request: a bad name, a name that is known and unknown, too few guesses, guesses that are not numbers", () => {
      const eq = (unknowns: string[], guesses: string[], knowns?: { name: string; value: string }[]) =>
        host.solve({ kind: "equations", equations: ["x=1"], unknowns, guesses, ...(knowns ? { knowns } : {}) }, s).info;
      expect(eq(["1x"], ["0"])).toEqual([info("badVariable", { name: "1x" })]);
      expect(eq(["x"], ["0"], [{ name: "x", value: "1" }])).toEqual([info("knownAndUnknown")]);
      expect(eq(["x", "y"], ["0"])).toEqual([info("needAsMany")]);
      expect(sys(["x+y=1", "x-y=a"], ["z", "1"]).info).toEqual([info("guessesNotReal")]);
    });
  });

  describe("Function analysis", () => {
    it("the area, Romberg converged: Romberg, then the exact integral, then the check against Gauss quadrature", () => {
      expect(an({ kind: "area", f: "x^2", a: "0", b: "1" }).info).toEqual([info("romberg"), info("exactIntegral"), info("matchesGauss")]);
    });
    it("the area, Romberg did not converge (∫₀¹ 1/√x): the exact integral", () => {
      const r = an({ kind: "area", f: "1/sqrt(x)", a: "0", b: "1" });
      expect(r.ok).toBe(true);
      expect(r.info).toEqual([info("rombergNoConverge"), info("exactIntegral"), info("matchesGauss")]);
    });
    it("the area, no exact integral: Gauss quadrature in doubles; then Home's integral, unverified", () => {
      expect(an({ kind: "area", f: "sqrt(abs(sin(x)))", a: "0", b: "3" }).info).toEqual([info("rombergNoConverge"), info("gaussDouble")]);
      expect(an({ kind: "area", f: "1/x^0.99", a: "0", b: "1" }).info).toEqual([info("rombergNoConverge"), info("homeIntegralUnverified")]);
    }, 30_000);
    it("the area refused: the integral does not converge; no value", () => {
      const r = an({ kind: "area", f: "1/x", a: "-1", b: "1" });
      expect(r.ok).toBe(false);
      expect(r.info).toEqual([info("integralDiverges")]);
      expect(an({ kind: "area", f: "besselJ(0,x)", a: "0", b: "1" }).info).toEqual([info("noValue")]);
    });
    it("the area: equal bounds, bounds that are not numbers", () => {
      expect(an({ kind: "area", f: "x", a: "1", b: "1" }).info).toEqual([info("equalBounds")]);
      const r = an({ kind: "area", f: "sin(x)", a: "q", b: "1" });
      expect(r.error).toBe("bad-input");
      expect(r.info).toEqual([info("boundsNotReal")]);
    });
    it("the extremum: f′=0 wraps the root's info; an inflection is a part after it", () => {
      const e = an({ kind: "extremum", f: "x^2", x0: "1" });
      expect(top(e.info)).toEqual(["derivZero"]);
      expect(codesOf(e.info)).toEqual(["derivZero", "signChange", "exactRoot"]);
      expect(top(an({ kind: "extremum", f: "x^3", x0: "1" }).info)).toEqual(["derivZero", "inflection"]);
    });
    it("the slope: matches a central difference; not defined at a kink; x not a number", () => {
      expect(an({ kind: "slope", f: "x^2", x0: "1" }).info).toEqual([info("derivMatches")]);
      expect(an({ kind: "slope", f: "abs(x)", x0: "0" }).info).toEqual([info("derivNotDefined", { text: "undef" })]);
      expect(an({ kind: "slope", f: "x^2", x0: "q" }).info).toEqual([info("xNotReal")]);
    });
    it("a root: the window that is not real; a guess that is not a number (bad-input); no sign change; a bad name", () => {
      expect(an({ kind: "root", f: "x^2-2", x0: "1", lo: "q" }).info).toEqual([info("windowNotReal")]);
      const g = an({ kind: "root", f: "x^2-2", x0: "abc" });
      expect(g.error).toBe("bad-input");
      expect(g.info).toEqual([info("guessNotReal")]);
      const n = an({ kind: "root", f: "x^2+1", x0: "1" });
      expect(n.error).toBe("no-root");
      expect(n.info).toEqual([info("noSignChange")]);
      expect(an({ kind: "root", f: "x", x0: "1", variable: "1x" }).info).toEqual([info("badVariable", { name: "1x" })]);
    });
  });
});

describe("G505: the three engine files hold none of the table's English", () => {
  /** The string and template literals of a source, its comments taken out. */
  const literals = (file: string): string[] => {
    const src = readFileSync(new URL(`./${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
    return [...src.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0]);
  };
  /** The words of the table that are ours (a template's text between its `{values}`), at least 5 characters. */
  const fragments = [...new Set(Object.values(enInfo).flatMap((w) => w.split(/\{\w+\}/).map((f) => f.trim())))].filter((f) => f.length >= 5);

  it.each(["analysis.ts", "solve.ts", "solve1.ts"])("%s", (file) => {
    const lits = literals(file);
    expect(lits.length).toBeGreaterThan(0);
    const found = fragments.filter((f) => lits.some((l) => l.includes(f)));
    expect(found).toEqual([]);
  });
});
