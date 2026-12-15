// SPDX-License-Identifier: GPL-3.0-or-later
// G527 (HUNT-2's rule C): a solve answer with fewer real elements than nops(realroot(p)) is refused. The counts are
// derived: realroot's exact count (HUNT-2 section 4; smoke on phase-1), and the answers as Giac gives them.
import { beforeAll, describe, expect, it } from "vitest";
import { rootCountCall, rootsLost, rootsLostIn, solveLostRoots, solveOf } from "./rootCount.ts";
import type { Giac } from "./numeric.ts";
import { engineGiac, giacAvailable, loadNodeGiac, type EngineGiac } from "./nodeGiac.ts";

/** A stand-in engine: each rule call answered from a table by its equation; records what it was asked. */
function standIn(answers: Record<string, string>): Giac & { asked: string[] } {
  const asked: string[] = [];
  const byCall = new Map(Object.entries(answers).map(([eq, out]) => [rootCountCall(eq, "x", "pasans"), out]));
  return {
    asked,
    eval: (t: string) => (asked.push(t), byCall.get(t) ?? "GIAC_ERROR: unknown"),
    value: () => ({ kind: "error", text: "GIAC_ERROR: not used" }),
  };
}

describe("solveOf: the rule's inputs", () => {
  it("takes a whole solve(eq,x) with one = or none", () => {
    expect(solveOf("solve(x^3-3*x+1=0,x)")).toEqual({ eq: "x^3-3*x+1=0", v: "x" });
    expect(solveOf("solve(x^2-2,x)")).toEqual({ eq: "x^2-2", v: "x" });
  });
  it("leaves the x=a..b form, an inequality, a system, a solve inside another call and a solve without its unknown", () => {
    expect(solveOf("solve(x^2=2,x=0..5)")).toBeNull();
    expect(solveOf("solve(x^3-x-1<0,x)")).toBeNull();
    expect(solveOf("solve(x^2>=2,x)")).toBeNull();
    expect(solveOf("solve([x+y=1,x-y=0],[x,y])")).toBeNull();
    expect(solveOf("size(solve(x^3-3*x+2=0,x))")).toBeNull();
    expect(solveOf("solve(x^2=2)")).toBeNull();
    expect(solveOf("fsolve(x^2=2,x)")).toBeNull();
  });
});

describe("rootsLost with a stand-in engine", () => {
  it("refuses an answer of 2 reals against a count of 3", () => {
    const g = standIn({ "x^3-3*x+2-10^-30=0": "[true,true,true,0,3,3,2]" });
    expect(rootsLost(g, "x^3-3*x+2-10^-30=0", "x", "pasans")).toBe(true);
    expect(g.asked).toHaveLength(1); // one Giac call
  });
  it("passes 3 against 3, and 0 against 0", () => {
    expect(rootsLost(standIn({ "x^3-3*x+1=0": "[true,true,true,0,3,3,3]" }), "x^3-3*x+1=0", "x", "pasans")).toBe(false);
    expect(rootsLost(standIn({ "x^2+x+1=0": "[true,true,true,0,2,0,0]" }), "x^2+x+1=0", "x", "pasans")).toBe(false);
  });
  it("says nothing outside its scope (realroot not asked: -1) or on an error", () => {
    expect(rootsLostIn("[true,true,true,1,2,-1,0]")).toBe(false); // a float coefficient
    expect(rootsLostIn("[true,true,false,1,2,-1,0]")).toBe(false); // a free parameter
    expect(rootsLostIn("[true,false,false,1,0,-1,0]")).toBe(false); // not a polynomial
    expect(rootsLostIn("[true,true,true,0,31,-1,0]")).toBe(false); // degree above 30
    expect(rootsLostIn("[false,true,true,0,2,-1,0]")).toBe(false); // an assumption on the unknown
    expect(rootsLostIn("[true,true,true,0,31,5,0]")).toBe(false); // out of scope even with a count
    expect(rootsLost(standIn({}), "x^2=2", "x", "pasans")).toBe(false);
  });
  it("reads Giac's print by its list, spaces or not, and a print of another shape as nothing (G527 fix round 1)", () => {
    expect(rootsLostIn("[ true, true, true, 0, 3, 3, 2 ]")).toBe(true);
    expect(rootsLostIn("[1,1,1,0,3,3,2]")).toBe(true);
    expect(rootsLostIn("[true,true,true,0,3,3]")).toBe(false); // six elements
    expect(rootsLostIn("[true,true,true,0,3,3,x]")).toBe(false); // a count that is no integer
    expect(rootsLostIn("[true,true,maybe,0,3,3,2]")).toBe(false); // a test that is no boolean
    expect(rootsLostIn("[true,true,true,0,3,3,]")).toBe(false); // an empty element
  });
  it("asks Giac nothing for an input that is no whole solve(eq,x)", () => {
    const g = standIn({});
    expect(solveLostRoots(g, "solve(x^2=2,x=0..5)", "pasans")).toBe(false);
    expect(solveLostRoots(g, "1+2", "pasans")).toBe(false);
    expect(g.asked).toEqual([]);
  });
});

describe.skipIf(!giacAvailable())("rootsLost on the real Giac (the call's own reading)", () => {
  let giac: EngineGiac;
  beforeAll(async () => {
    giac = engineGiac(await loadNodeGiac());
  });
  const lost = (input: string, answer: string): boolean => {
    giac.eval(`pasans:=${answer}`);
    return solveLostRoots(giac, input, "pasans");
  };

  it("refuses the two-element list of HUNT-2's cubic (realroot: 3) and passes the three", () => {
    giac.eval("pasans:=[-2,1]");
    expect(giac.eval(rootCountCall("x^3-3*x+2-10^-30=0", "x", "pasans"))).toBe("[true,true,true,0,3,3,2]");
    expect(lost("solve(x^3-3*x+2-10^-30=0,x)", "[-2,1]")).toBe(true);
    expect(lost("solve(x^3-3*x+2-10^-30=0,x)", "[-2.0,1.0,1.0]")).toBe(false);
    expect(lost("solve(x^5-5*x+4-10^-30=0,x)", "[-1.65062919144,1.0]")).toBe(true);
    expect(lost("solve((x-1)*(x^3-x-1)=0,x)", "[1]")).toBe(true);
  });
  it("counts the real elements only: a complex element does not stand in for a lost real one", () => {
    expect(lost("solve(x^3-1=0,x)", "[1,-1/2+i*sqrt(3)/2]")).toBe(false); // one real root, one shown
    expect(lost("solve(x^3-x=0,x)", "[0,1,i]")).toBe(true); // three real roots, two real shown
  });
  it("controls: the answers Giac gives pass", () => {
    expect(lost("solve(x^2=2,x)", "solve(x^2=2,x)")).toBe(false);
    expect(lost("solve(x^3-x-1=0,x)", "solve(x^3-x-1=0,x)")).toBe(false);
    expect(lost("solve(x^2+x+1=0,x)", "[]")).toBe(false);
    expect(lost("solve(x^3-3*x+1=0,x)", "solve(x^3-3*x+1=0,x)")).toBe(false);
  });
  it("controls of a wide spread of roots (fix round 2): the realness bound scales with the answer's largest element", () => {
    // roots ±1e11 and 1e-22; Giac's own answer, three rootofs over a degree-6 polynomial with coefficients up to 4e66
    expect(lost("solve(x^3-10^22*x+1=0,x)", "solve(x^3-10^22*x+1=0,x)")).toBe(false);
    // an element whose im is noise below 10^-20 of the largest root counts as real, though far above 10^-20 of itself
    expect(lost("solve((x-10^11)*(x-10^-22)=0,x)", "[10^11,10^-22+10^-12*i]")).toBe(false);
    // …and one whose im is not noise of the largest stays complex
    expect(lost("solve((x-10^11)*(x-10^-22)=0,x)", "[10^11,10^-22+i]")).toBe(true);
    // Giac's own solve drops the roots ±1e-15 at Digits 30 and above (realroot: 4); the rule refuses it
    giac.eval("Digits:=40");
    try {
      expect(lost("solve(x^4-10^30*x^2+1=0,x)", "solve(x^4-10^30*x^2+1=0,x)")).toBe(true);
    } finally {
      giac.eval("Digits:=12");
    }
  });
  it("says nothing where the rule says nothing, even on an empty answer", () => {
    expect(lost("solve(x^2-2.5=0,x)", "[]")).toBe(false); // a float coefficient
    expect(lost("solve(x^2=a,x)", "[]")).toBe(false); // a free parameter
    expect(lost("solve(sin(x)=0,x)", "[]")).toBe(false); // not a polynomial
    expect(lost("solve((x^2-1)/(x-1)=0,x)", "[-1]")).toBe(false); // a rational function: {-1} is right
    expect(lost("solve(x^31-2=0,x)", "[]")).toBe(false); // degree above 30
    giac.eval("assume(x>0)");
    try {
      expect(lost("solve(x^2=2,x)", "[sqrt(2)]")).toBe(false); // an assumption on the unknown: {sqrt(2)} is right
    } finally {
      giac.eval("purge(x)");
    }
    expect(lost("solve(x^2=2,x)", "[sqrt(2)]")).toBe(true); // the same answer without it lost -sqrt(2)
  });
});
