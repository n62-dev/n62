// SPDX-License-Identifier: GPL-3.0-or-later
// Solve and Function analysis mechanics against the real Giac build. Expected values come from
// tests/golden/ (oracle/derived); the golden gate checks the maths, these tests check the plumbing.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, precisionFacts } from "./homeEval.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { isZero, markOf } from "./format.ts";
import type { Giac } from "./numeric.ts";
import { solveRequest } from "./solve.ts";
import { asExact } from "./solve1.ts";
import { analyze } from "./analysis.ts";
import { mathJsonToGiac } from "../input/emit.ts";
import { parseLatex } from "../input/parse.ts";
import { DEFAULT_USER_FUNCTIONS } from "../input/latex-to-giac.ts";
import { infoText } from "../i18n/enInfo.ts";

describe.skipIf(!giacAvailable())("Solve and analysis plumbing (real Giac)", () => {
  let host: EngineHost;
  const s = defaultHomeSettings;
  beforeAll(async () => {
    host = (await nodeHost());
  });

  it("info line shows search points without binary noise (regression: 1.6400000000000001)", () => {
    const r = host.solve({ kind: "equations", equations: ["x*exp(x)=5"], unknowns: ["x"], guesses: ["1"] }, s);
    expect(r.roots[0]!.result.display).toBe("1.32672466524"); // oracle lambertw(5): solve.yaml lambert-xexp
    expect(infoText(r.info)).toBe("sign change in [1.32, 1.64]"); // derived: guess 1, steps 0.01·2^k on both sides
  });

  it("a root's full value carries the digits a second polish at W+20 confirms (decisions M4-8)", () => {
    const r = host.solve({ kind: "equations", equations: ["x^2=2"], unknowns: ["x"], guesses: ["1"] }, s);
    const root = r.roots[0]!.result;
    expect(root.display).toBe("1.41421356237"); // oracle sqrt(2): solve.yaml sqrt2-pos
    expect(root.facts.reliableDigits).toBeGreaterThanOrEqual(28); // W = 30 against W+20 = 50
    expect(root.full.startsWith("1.4142135623730950488016887")).toBe(true); // oracle sqrt(2) to 26 digits
    expect(root.full.length).toBeGreaterThan(28);
  });

  it("a root that cancellation leaves right to fewer digits than asked is ⚠ n, with only those shown (M4-8)", () => {
    const s30 = { ...s, digits: 30 };
    const r = host.solve({ kind: "equations", equations: ["expand(product(x-k/7,k,1,25))=0"], unknowns: ["x"], guesses: ["3.4"] }, s30);
    const root = r.roots[0]!.result;
    expect(root.facts.reliableDigits).toBeLessThan(30);
    expect(markOf(precisionFacts(root), { format: "STD", digits: 30 })?.mark).toBe("⚠");
    // derived: the root is 24/7; every digit shown is right
    expect("3.42857142857142857142857142857".startsWith(root.display.slice(0, -1))).toBe(true);
  });

  it("SB1: a root of the expanded Wilkinson-type polynomial is found at 12 digits (rounding noise of f is not a residual)", () => {
    const r = host.solve({ kind: "equations", equations: ["expand(product(x-k/7,k,1,25))=0"], unknowns: ["x"], guesses: ["3.4"] }, s);
    expect(r.error).toBeUndefined();
    const root = r.roots[0]!.result;
    expect(root.display).toBe("3.42857142857"); // derived: 24/7
    expect(markOf(precisionFacts(root), { format: "STD", digits: 12 })?.mark).not.toBe("⚠"); // right to 15 digits or more
  });

  it("SB2: a quadruple root is found with fewer confirmed digits and ⚠, never = and never no root", () => {
    const r = host.solve({ kind: "equations", equations: ["expand((x-1/3)^4)=0"], unknowns: ["x"], guesses: ["0.5"] }, s);
    expect(r.error).toBeUndefined();
    const root = r.roots[0]!.result;
    const m = markOf(precisionFacts(root), { format: "STD", digits: 12 });
    expect(m?.mark).toBe("⚠");
    expect(m?.n).toBeLessThan(12);
    expect(root.display).toBe("0.3333333"); // derived: 1/3; the plateau of f at W = 30 is 1e-8 wide, so 7 digits are confirmed
  });

  it("subscripted unknowns x_1, x_2 are found and solved (regression: IDENT rejected the underscore)", () => {
    const eqs = ["x_1+x_2=3", "x_1-x_2=1"];
    expect(host.unknowns(eqs)).toEqual(["x_1", "x_2"]);
    const r = host.solve({ kind: "equations", equations: eqs, unknowns: ["x_1", "x_2"], guesses: ["0", "0"] }, s);
    expect(r.roots.map((x) => x.result.display)).toEqual(["2", "1"]); // derived: add and subtract the equations
  });

  it("a user's values of the unknowns are put back, Home Ans is left alone", () => {
    host.home("Y:=0.25", s);
    const r = host.solve({ kind: "equations", equations: ["Y^2=2"], unknowns: ["Y"], guesses: ["1"] }, s);
    expect(r.roots[0]!.result.display).toBe("1.41421356237"); // oracle sqrt(2)
    expect(host.home("Y", s).result.display).toBe("0.25");
    host.home("1/3", s);
    host.table({ fns: ["x^2"], xs: ["3"] }, s);
    expect(host.home("pasans*3", s).result.display).toBe("1"); // derived: Ans is still 1/3
  });

  it("known variables are substituted from the request, not from Giac", () => {
    host.home("a:=100", s);
    const r = host.solve({ kind: "equations", equations: ["X^2=a"], unknowns: ["X"], guesses: ["1"], knowns: [{ name: "a", value: "2" }] }, s);
    expect(r.roots[0]!.result.display).toBe("1.41421356237"); // oracle sqrt(2)
    expect(host.home("a", s).result.display).toBe("100");
  });

  it("unknowns: in order of appearance, constants excluded", () => {
    expect(host.unknowns(["X^2+a*Y=sin(Z)+pi+e", "Y=exp(X)"])).toEqual(["X", "a", "Y", "Z"]);
  });

  it("rejects mismatched systems and bad names without touching Giac state", () => {
    expect(host.solve({ kind: "equations", equations: ["X+Y=1"], unknowns: ["X", "Y"], guesses: ["0", "0"] }, s).error).toBe("bad-input");
    expect(host.solve({ kind: "poly", equation: "X^2=1", unknown: "X)" }, s).error).toBe("bad-input");
  });

  it("every root comes with its value for re-formatting and the residual", () => {
    const r = host.solve({ kind: "poly", equation: "X^2+1=0", unknown: "X" }, s);
    expect(r.roots.map((x) => x.result.display)).toEqual(["-i", "i"]); // derived: ±i
    expect(r.roots[0]!.result.value?.im.neg).toBe(true);
    expect(r.residualRel).toBeLessThan(1e-25);
    expect(r.method).toBe("proot");
  });

  it("G600 (F400): a double root is found on the square-free factor: two real roots, confirmed, no ⚠", () => {
    // derived: X^2-2.4X+1.44 = (X-1.2)^2 (solve.yaml g600-double-1.2). Before G600: 1+3E-17*i, 1-3E-17*i, ⚠ 0
    const r = host.solve({ kind: "poly", equation: "X^2-2.4*X+1.44=0", unknown: "X" }, s);
    expect(r.error).toBeUndefined();
    expect(r.warn).toBe(false);
    expect(r.roots.map((x) => x.result.display)).toEqual(["1.2", "1.2"]);
    for (const { result } of r.roots) {
      expect(result.value && isZero(result.value.im)).toBe(true);
      expect(result.facts.reliableDigits).toBeGreaterThanOrEqual(12);
      expect(markOf(precisionFacts(result), { format: "STD", digits: 12 })?.mark).not.toBe("⚠");
    }
  });

  it("G608 (F412): a constant in a coefficient: proot and horner see floats at W, the roots are right to W", () => {
    // Giac without patch 0070 (G804) computed horner with a symbolic coefficient in double precision: X^2-pi had
    // ±1.7724538509055 at 20 digits, 29 digits confirmed. The engine now hides it, so the lists are checked directly.
    const symbolic: string[] = [];
    const g = host.giac;
    const spy: Giac = Object.assign(Object.create(g) as Giac, {
      eval: (x: string): string => {
        for (const [, name] of x.matchAll(/\b(?:proot|horner)\((pas\w+)[,)]/g)) {
          // real (a float), integer, rational, complex: a number horner computes at W; expression, identifier: symbolic
          const types = g.eval(`map(${name},type)`).slice(1, -1).split(",");
          if (types.some((t) => !["real", "integer", "rational", "complex"].includes(t))) symbolic.push(`${name}: ${g.eval(name!)}`);
        }
        return g.eval(x);
      },
    });
    const r = solveRequest(spy, { kind: "poly", equation: "X^2-pi=0", unknown: "X" }, s);
    expect(symbolic).toEqual([]);
    expect(r.error).toBeUndefined();
    expect(r.roots.map((x) => x.result.display)).toEqual(["-1.77245385091", "1.77245385091"]); // oracle ±sqrt(pi): solve.yaml g608-sqrt-pi-20
    const sqrtPi = "1.772453850905516027298167483"; // oracle mp.sqrt(mp.pi) = 1.7724538509055160272981674833, 28 digits
    for (const { result } of r.roots) expect(result.full.replace("-", "").startsWith(sqrtPi.slice(0, 26))).toBe(true); // 25 digits
  });

  it("G605 (F408): a computed point enters Giac by its digits, never snapped to a nearby fraction", () => {
    // derived: (x-1)^2-10^-20 has the roots 1 ± 10^-10, exactly (function.yaml g605-near-double). From 0.99 Brent finds
    // nothing in [0.99, 1] and bisection runs. Before G605 exact() snapped every point within ~1E-10 of 1 to 1: the sign
    // tests saw f(1) < 0 there, bisection ended at 0.999999999068681, setX made that 1 too, where f' = 0, so the
    // polish stayed at 1: x 1, y 0, 28 confirmed digits.
    const sent: string[] = [];
    const g = host.giac;
    const spy: Giac = Object.assign(Object.create(g) as Giac, { eval: (x: string): string => (sent.push(x), g.eval(x)) });
    const r = analyze(spy, { kind: "root", f: "(x-1)^2-10^(-20)", x0: "0.99" }, s);
    expect(r.ok).toBe(true);
    expect(r.x!.display).toBe("0.9999999999");
    expect(r.x!.full.startsWith("0.9999999999")).toBe(true); // derived: 1 - 10^-10
    expect(r.x!.facts.reliableDigits).toBeGreaterThanOrEqual(12);
    expect(sent.filter((x) => x.includes("exact("))).toEqual([]); // no Giac exact() of a computed number
    // The point phase-1's bisection ended at keeps its digits at W (Giac's exact() gave 1 here).
    expect(asExact("0.999999999068681")).toBe("(999999999068681/10^15)");
    g.eval("Digits:=30");
    expect(g.eval(`evalf(${asExact("0.999999999068681")},30)`).startsWith("0.999999999068681000000000")).toBe(true);
    expect(asExact("-0.7271360844912-0.43001428832972*i")).toBe("-(7271360844912/10^13)-(43001428832972/10^14)*i"); // proot's text
    expect(asExact("0.333333333333333333333333333333e-25")).toBe("(333333333333333333333333333333/10^55)");
    g.eval(`Digits:=${s.digits}`);
  });

  it("G341 (F210): an equation with a free pasx never reaches solve1, whose root is pasx", async () => {
    // phase-1: the parse passed (`pasx(1)+x=3`) and Solve read its own pasx: no root on a fresh engine, 2 after an
    // earlier Solve left pasx at 1 (probe 2026-11-13)
    const h = await nodeHost();
    const solveTyped = (latex: string) => {
      // Solve's compile step (apps/solve/app.svelte.ts compileEquation), then the engine's Solve
      const eq = mathJsonToGiac(parseLatex(latex, { userFunctions: DEFAULT_USER_FUNCTIONS }), { realOddRoots: true, userFunctions: DEFAULT_USER_FUNCTIONS });
      return h.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: ["1"] }, s);
    };
    expect(() => solveTyped("\\operatorname{pasx}\\left(1\\right)+x=3")).toThrow(/pasx starts with pas, which n62 keeps for its own names/);
    expect(h.eval("pasx").output).toBe("pasx"); // solve1 never ran: its root is unset
    // the same path still solves (derived: 2+x = 3 at x = 1)
    expect(solveTyped("2+x=3").roots[0]!.result.display).toBe("1");
  });

  it("the pole of 1/X is not a root: no root found, with the reason in the info line", () => {
    const r = host.solve({ kind: "equations", equations: ["1/X=0"], unknowns: ["X"], guesses: ["1"] }, s);
    expect(r).toMatchObject({ ok: false, error: "no-root" });
    expect(infoText(r.info)).toMatch(/sign change/);
  });

  // G524: a pole of a scaled tan passed SB1's noise test (the rounding of X/1000 at W digits is as large as the
  // distance to the pole, so f_W and f_{W+20} differ by about f itself). Before G524 each gave the pole, ok, 28 digits.
  // Now the pole is rejected and the search goes on, as for tan(X) (golden tan-pole).
  it.each([
    ["tan(X/1000)=0", "1400", "0"], // derived: tan(0) = 0; the pole 1000·π/2 = 1570.79632679 was shown
    ["tan(X/100)=0", "140", "0"], // derived: tan(0) = 0; the pole 100·π/2 = 157.079632679 was shown
    ["tan(1000*X)=0", "0.0014", "0"], // derived: tan(0) = 0, nearer 0.0014 than π/1000 (G843; before: -8π/1000, a step of 0.01 past both); the pole π/400 was shown
  ])("G524: the pole of a scaled tan is no root: %s from %s gives %s", (eq, guess, root) => {
    const r = host.solve({ kind: "equations", equations: [eq], unknowns: ["X"], guesses: [guess] }, s);
    expect(r.error).toBeUndefined();
    expect(r.roots[0]!.result.display).toBe(root);
  });

  it("G524: a scaled function with poles and no root is refused, the info names the poles", () => {
    // derived: 1/cos never reaches 0; before G524 the pole 1000·π/2 = 1570.79632679 was the root
    const r = host.solve({ kind: "equations", equations: ["1/cos(X/1000)=0"], unknowns: ["X"], guesses: ["1400"] }, s);
    expect(r).toMatchObject({ ok: false, error: "no-root" });
    expect(infoText(r.info)).toMatch(/sign change\(s\) without a root \(pole, jump or underflow\)/);
  });

  // G823: sin(x)/x-1 is exactly 0 at 30 digits for |x| < 1e-15 and looked like a double root there (Newton: -8E-34, ok);
  // (e^x-1)/x-1 changes sign only through its hole at 0. derived: both sides agree only in the limit x -> 0.
  it.each([
    ["sin(X)/X=1", "0.1"], // Newton path; before G823 ok, root -8E-34
    ["(exp(X)-1)/X=1", "0.1"], // bracket path; before G823 "1 sign change(s) without a root (pole, …)"
  ])("G823: a removable singularity is no root, and the info says so: %s from %s", (eq, guess) => {
    const r = host.solve({ kind: "equations", equations: [eq], unknowns: ["X"], guesses: [guess] }, s);
    expect(r).toMatchObject({ ok: false, error: "no-root" });
    expect(infoText(r.info)).toMatch(/^no root \(removable singularity at 0\)/);
  });

  it("G823: Plot's Root reads the hole of sin(x)/x-1 as no root", () => {
    const r = analyze(host.giac, { kind: "root", f: "sin(x)/x-1", x0: "0.1" }, s);
    expect(r.ok).toBe(false);
  });

  it("G823: a tiny root under cancellation noise is found, with only the digits W confirms", () => {
    // oracle log1p(1e-20) = 1E-20 (solve.yaml g823-expm1-20); at W = 30 the noise of e^x-1 is 1e-30, so ~10 digits
    const r = host.solve({ kind: "equations", equations: ["exp(X)-1=10^-20"], unknowns: ["X"], guesses: ["0.1"] }, s);
    expect(r.error).toBeUndefined();
    const root = r.roots[0]!.result;
    expect(root.display).toBe("1E-20");
    expect(root.facts.reliableDigits).toBeGreaterThanOrEqual(8);
    expect(markOf(precisionFacts(root), { format: "STD", digits: 12 })?.mark).toBe("⚠");
  });

  it("G524 control: a real root of the same scaled tan is still found", () => {
    const r = host.solve({ kind: "equations", equations: ["tan(X/1000)=0"], unknowns: ["X"], guesses: ["3000"] }, s);
    expect(r.error).toBeUndefined();
    expect(r.roots[0]!.result.display).toBe("3141.59265359"); // oracle 1000*mp.pi: solve.yaml g524-tan-div-root
  });
});

// R1070 (F604): only a root the CAS proved, written whole, is exact. Expected values derived.
describe.skipIf(!giacAvailable())("R1070: exact facts of a CAS-checked root (real Giac)", () => {
  let host: EngineHost;
  const s = defaultHomeSettings;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const solved = (equation: string, guess: string, knowns: { name: string; value: string; facts?: { exact: boolean; reliableDigits: number | null; warn?: "unchecked" } }[] = []) =>
    host.solve({ kind: "equations", equations: [equation], unknowns: ["x"], guesses: [guess], knowns }, s).roots[0]!.result;
  const mark = (r: ReturnType<typeof solved>) => markOf(precisionFacts(r), { format: "STD", digits: 12 })?.mark;

  it("an integer root the CAS proved is =: a double root, a linear one, 0", () => {
    for (const [eq, guess, root] of [["(x-1)^2=0", "3", "1"], ["x-25=0", "1", "25"], ["3*x^2=0", "1", "0"], ["x+4=0", "1", "-4"]] as const) {
      const r = solved(eq, guess);
      expect([eq, r.display, r.facts.exact, mark(r)]).toEqual([eq, root, true, "="]);
    }
    const gamma = solved("Gamma(x)=24", "4"); // derived: Gamma(5) = 4! = 24
    expect([gamma.display, mark(gamma)]).toEqual(["5", "="]);
    expect(solved("x-I*R=0", "1", [{ name: "I", value: "2" }, { name: "R", value: "4700" }]).facts).toEqual({ exact: true, reliableDigits: null });
  });

  it("any other root stays ≈ or ⚠: irrational, a fraction, next to an integer, an inexact or ⚠ known", () => {
    expect(mark(solved("x^2=2", "1"))).toBe("≈");
    expect(mark(solved("2*x=1", "1"))).toBe("≈"); // the CAS check is of integers only
    expect(mark(solved("x=1+10^(-20)", "1"))).toBe("≈"); // shown "1", not the value
    expect(mark(solved("x-a=0", "1", [{ name: "a", value: "2", facts: { exact: false, reliableDigits: 15 } }]))).toBe("≈");
    expect(mark(solved("x-a=0", "1", [{ name: "a", value: "2", facts: { exact: false, reliableDigits: null } }]))).toBe("≈");
    expect(mark(solved("x-a=0", "1", [{ name: "a", value: "2", facts: { exact: true, reliableDigits: null, warn: "unchecked" } }]))).not.toBe("=");
    host.home("p(x):=x+evalf(1)", s);
    expect(mark(solved("p(x)=3", "1"))).toBe("≈"); // a float in the function's body
    // a function that is a double only at the integer. derived: student_cdf(5,2) = 0.949030260585070821… (precision.yaml)
    // and chisquare_cdf(2,2) = 1 − 1/e = 0.632120558828557678…, so neither root is the integer 2
    expect(mark(solved("student_cdf(5,x)=0.94903026058507", "1"))).not.toBe("=");
    expect(mark(solved("chisquare_cdf(2,x)=0.63212055882856", "1"))).not.toBe("=");
  });
});
