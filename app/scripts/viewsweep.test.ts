// SPDX-License-Identifier: GPL-3.0-or-later
// G63: the comparison of the view sweep on fixed values (tools/probes/sweep/views.ts). F56: Area refused ∫₀¹ ln x where Home shows −1.
// G812: the sweep's references on a stand-in engine (tools/probes/sweep/viewrun.ts).
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { compileDefinition, definitionAt } from "../src/apps/function/compile.ts";
import { viewSweep, type ViewFailure, type ViewSweepResult } from "../../tools/probes/sweep/viewrun.ts";
import { compareViews, comparePlot, decimalToNumber, numView, type View } from "../../tools/probes/sweep/views.ts";

const num = (v: number, claim: number | null = 12): View => ({ kind: "num", v, claim });
const refused: View = { kind: "refused" };

describe("compareViews", () => {
  it("F56: a refusal against Home's −1 is a difference, both ways round", () => {
    expect(compareViews(refused, num(-1))).toMatch(/refuses/);
    expect(compareViews(num(-1), refused)).toMatch(/refuses/);
  });
  it("a matching value, two refusals and a view that is not a real number are not differences", () => {
    expect(compareViews(num(-1), num(-1))).toBeNull();
    expect(compareViews(num(0.972770752471), num(0.972770752472))).toBeNull(); // one unit of the 12th digit
    expect(compareViews(refused, refused)).toBeNull();
    expect(compareViews({ kind: "other" }, num(3))).toBeNull();
  });
  it("a value off by more than the claimed digits is a difference; a bare ⚠ claims none", () => {
    expect(compareViews(num(1.00000001), num(1))).toMatch(/12 digits/);
    expect(compareViews(num(1.01, 4), num(1, 12))).toMatch(/4 digits/);
    expect(compareViews(num(1.001, 3), num(1, 12))).toBeNull();
    expect(compareViews(num(5, null), num(1))).toBeNull();
    expect(compareViews(num(0), num(3e-30))).not.toBeNull();
  });
  it("G326: prints an exponent whole (6.31e-30 was printed 6.31e-3) and still drops a mantissa's trailing zeros", () => {
    expect(compareViews(num(0), num(6.3108872417681e-30))).toBe("0 against 6.3108872417681e-30 (claims 12 digits)");
    expect(compareViews(num(2.5e10), num(1e20))).toBe("25000000000 against 1e+20 (claims 12 digits)");
    expect(compareViews(num(1.5), num(2))).toBe("1.5 against 2 (claims 12 digits)");
  });
});

describe("comparePlot", () => {
  it("10⁻⁹ relative where Home's value is real (G812: Home is the reference), or Home's claimed digits when it claims fewer", () => {
    expect(comparePlot(2.0000000001, num(2))).toBeNull();
    expect(comparePlot(2.00001, num(2))).toBe("plot evaluator 2.00001 against Home 2");
    expect(comparePlot(2.00001, num(2, 4))).toBeNull();
    expect(comparePlot(NaN, num(2))).toMatch(/NaN/);
    expect(comparePlot(NaN, refused)).toBeNull(); // Home refuses (a hole): not compared
    expect(comparePlot(NaN, { kind: "other" })).toBeNull(); // Home's value is complex: not compared
    expect(comparePlot(3, num(2, null))).toBeNull(); // a bare ⚠ claims no digit
    expect(comparePlot(1e-17, num(0))).toBeNull();
  });
});

describe("numView", () => {
  it("reads a real value, calls a complex one other", () => {
    const re = { neg: true, digits: "125", exp: 0, sticky: false }; // −1.25
    expect(decimalToNumber(re)).toBe(-1.25);
    const z = { digits: "", neg: false, exp: 0, sticky: false };
    expect(numView({ re, im: z }, 12)).toEqual({ kind: "num", v: -1.25, claim: 12 });
    expect(numView({ re, im: { ...re, neg: false } }, 12)).toEqual({ kind: "other" });
  });
});

// G812 (nightly 259, chunk D S1, S2, B'): the plot's reference is Home's value at that x, not evalf(subst(f,x=x0),20), which keeps typed
// decimals as doubles and simplifies with x free; Solve's residual is the engine's, not the plot evaluator's (doubles); a real point with
// non-real values on both sides cannot be drawn and is skipped with its reason. A stand-in host (viewsweep-standin.ts) gives the answers
// the engine gave on 2026-11-29 (x/x at 0: Home "Division by zero", the old reference 1; x^5+(10×0.1) at -1: Home 0, the old reference
// -3.5527136788e-15) or the oracle's (D-report: DEG cos(x+2ᴇ22) root 70, residual -9.8e-42; (acos x)^x at 2 is -1.73437810227, complex at
// 2.1).
describe("the view sweep's references (G812)", () => {
  const standIn = resolve(dirname(fileURLToPath(import.meta.url)), "viewsweep-standin.ts");
  const hole = "\\frac{x}{x}";
  const tenth = "x^{5}+\\left(10\\times 0.1\\right)";
  const huge = "\\cos\\left(x+2ᴇ22\\right)";
  const acos = "\\left(\\arccos\\left(x\\right)\\right)^{x}";
  const line = "x-1";
  const sqrt = "\\sqrt{x-3}"; // R949: (acos x)^x at 2 now draws (the retry in complex finds the real -1.734), so the skip needs a NaN that stays
  const g = (latex: string, angle: "rad" | "deg" = "rad"): string => compileDefinition(latex, angle).giac;
  const answers: Record<string, string | number> = {
    [`eval evalf(subst(${g(hole)},x=(0)),20)`]: "1.0000000000000000000",
    [`x=0 ${g(hole)}`]: "refused",
    [`eval evalf(subst(${g(tenth)},x=(-1)),20)`]: "-3.5527136788e-15",
    [`x=-1 ${g(tenth)}`]: 0,
    [`x=2 ${g(tenth)}`]: 99, // a false Home value: the plot (33) is compared with it
    [`solve (${g(huge, "deg")})=0`]: 70,
    [definitionAt(huge, "70")]: -9.8e-42,
    [`subst(diff(${g(huge, "deg")},x),x=(70))`]: 0.0174532925199,
    [`solve (${g(line)})=0`]: 1,
    [definitionAt(line, "1")]: 0.5, // a false residual: Solve's residual is asked of the engine, which says 0.5
    [`eval evalf(subst(${g(acos)},x=(2)),20)`]: "-1.7343781022700000000",
    [`x=2 ${g(acos)}`]: -1.73437810227,
    [definitionAt(acos, "1.999998")]: "complex",
    [definitionAt(acos, "2.000002")]: "complex",
    [`x=2 ${g(sqrt)}`]: 0.5, // a false Home value: the plot's NaN (√-1) is compared with it
    [definitionAt(sqrt, "1.999998")]: "complex",
    [definitionAt(sqrt, "2.000002")]: "complex",
  };
  const cases = [hole, tenth, huge, acos, line, sqrt].map((latex) => ({ latex, mp: "", angle: latex === huge }));
  let r: ViewSweepResult;
  beforeAll(async () => {
    r = await viewSweep(1, 0, { roots: 10, slopes: 0, areas: 0 }, { logDir: null, host: standIn, hostArg: { answers }, cases });
  }, 60_000);
  const of = (check: string, id: string): ViewFailure | undefined => r.failures.find((f) => f.check === check && f.id === id);
  it("x/x at 0 is not compared (Home refuses: one sample at a hole is no visible claim)", () => {
    expect(of("plot", `rad 0 ${hole}`)).toBeUndefined();
  });
  it("x^5+(10×0.1) at -1 has the reference 0, and the plot is compared with Home's value", () => {
    expect(of("plot", `rad -1 ${tenth}`)).toBeUndefined();
    expect(of("plot", `rad 2 ${tenth}`)?.detail).toBe("plot evaluator 33 against Home 99");
  });
  it("DEG cos(x+2ᴇ22)=0: the root 70 passes, Solve's residual being the engine's", () => {
    expect(of("solve", `deg solve ${huge}`)).toBeUndefined(); // f(70) = -9.8e-42 by the engine; the plot evaluator's doubles say 0.998
    expect(of("solve", `rad solve ${line}`)?.detail).toMatch(/^f\(1\) = 5\.00e-1, tolerance /);
  });
  it("an isolated real point is skipped with its reason", () => {
    expect(of("plot", `rad 2 ${sqrt}`)).toBeUndefined();
    expect(r.skipped).toEqual([{ id: `rad 2 ${sqrt}`, check: "plot", detail: "an isolated real point (0.5): Home is not real at 1.999998 and 2.000002, so no curve shows it" }]);
  });
  it("(acos x)^x at 2, real through a complex intermediate, is drawn as Home has it (R949)", () => {
    expect(of("plot", `rad 2 ${acos}`)).toBeUndefined();
    expect(r.skipped.some((k) => k.id === `rad 2 ${acos}`)).toBe(false);
  });
});

// G907 (nightly 347, F573 (3)): Home refuses exp(ln 0), but the limit there is exactly 0, and G838's decision calls such a point a root
// (the continuous extension). The check asks `limit(f,x,root)` of Home where Home refuses f; only a 0 passes.
describe("the view sweep's Root and Solve where Home refuses f at the root (G907)", () => {
  const standIn = resolve(dirname(fileURLToPath(import.meta.url)), "viewsweep-standin.ts");
  const eln = "\\exponentialE^{\\ln\\left(x\\right)}";
  const giac = compileDefinition(eln, "rad").giac;
  const run = async (limit: string | number): Promise<ViewSweepResult> => {
    const answers: Record<string, string | number> = {
      [`root ${giac}`]: 0,
      [`solve (${giac})=0`]: 0,
      [definitionAt(eln, "0")]: "refused",
      [`limit(${giac},x,0)`]: limit,
    };
    return viewSweep(1, 0, { roots: 10, slopes: 0, areas: 0 }, { logDir: null, host: standIn, hostArg: { answers }, cases: [{ latex: eln, mp: "", angle: false }] });
  };
  const of = (r: ViewSweepResult, check: string): ViewFailure | undefined => r.failures.find((f) => f.check === check && f.id === `rad ${check} ${eln}`);
  it("a limit of exactly 0 is no finding", async () => {
    const r = await run(0);
    expect(of(r, "root")).toBeUndefined();
    expect(of(r, "solve")).toBeUndefined();
  }, 60_000);
  it("a limit of 1 is still a finding", async () => {
    const r = await run(1);
    expect(of(r, "root")?.detail).toMatch(/^Home refuses f\(0\)|^f\(0\) = /);
    expect(of(r, "solve")?.detail).toMatch(/^Home refuses f\(0\)|^f\(0\) = /);
  }, 60_000);
  it("a refused limit is still a finding", async () => {
    const r = await run("refused");
    expect(of(r, "root")?.detail).toBe("Home refuses f(0)");
    expect(of(r, "solve")?.detail).toBe("Home refuses f(0)");
  }, 60_000);
});
