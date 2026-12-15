// SPDX-License-Identifier: GPL-3.0-or-later
// G607: a root of an equation with the unknown in an integral's, a sum's or a product's bound is substituted back on
// Home's road (rootAtHome.ts). Expected values, each derived by hand:
//   ∫_{-1}^{x} t⁻² dt diverges for every x ≥ 0 (a non-integrable pole at t = 0); Giac's closed form −1/x − 1 = −2 at x = 1.
//   ∫_{1}^{x} t⁻³ dt = (1 − 1/x²)/2 = 3/8 at x = ±2; for x < 0 the integral crosses the pole at 0 and diverges, so from
//   the guess −1.5 the nearest closed-form root −2 is refused and the search goes on to 2.
//   Σ_{k=1}^{x} k as Home sums it takes the whole k up to x: 1 on [1, 2), 3 on [2, 3), never 2 (Giac's x(x+1)/2 = 2 at
//   x = 1.56); Σ = 3 at x = 2 (also Giac's root).
//   With a known a = −1: ∫_{a}^{x} t⁻² dt = −2 is the first case again.
import { beforeAll, describe, expect, it } from "vitest";
import { atValues, difference, hasBoundUnknown } from "./rootAtHome.ts";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { infoText } from "../i18n/enInfo.ts";

describe("G607: the equation's text with the root put in", () => {
  it.each([
    ["integrate(1/t^2,t,-1,x)=-2", true],
    ["sum(k,k,1,x)-1", true],
    ["product(k,k,x,3)", true],
    ["int(t,t,0,2*x+1)=4", true],
    ["integrate(x*t,t,0,1)=2", false],
    ["sum(x^k,k,1,3)=2", false],
    ["sin(x)=0.5", false],
  ])("%s holds the unknown in a bound: %s", (eq, yes) => {
    expect(hasBoundUnknown(eq, "x")).toBe(yes);
  });

  it.each([
    ["integrate(1/t^2,t,-1,x)", "integrate(1/t^2,t,-1,(1))"],
    ["sum(k,k,1,x)-x", "sum(k,k,1,(1))-(1)"],
    ["integrate(x*t,t,0,x)", "integrate((1)*t,t,0,(1))"], // x free in the body too
    ["diff((integrate(t,t,0,x)),x)", "subst(diff((integrate(t,t,0,x)),x),x=(1))"],
    ["sin(sum(k,k,1,x))", "sin(sum(k,k,1,(1)))"],
    ["integrate(t,t,0,x)+integrate(x,x,0,1)", "integrate(t,t,0,(1))+integrate(x,x,0,1)"],
  ])("%s at 1 is %s", (text, want) => {
    expect(atValues(text, new Map([["x", "1"]]))).toBe(want);
  });

  it("a range bound in the unknown (sum(k,x=1..3)) and a call of it give no text", () => {
    expect(atValues("sum(k,x=1..3)+x", new Map([["x", "1"]]))).toBeNull();
    expect(atValues("x(2)+sum(k,k,1,x)", new Map([["x", "1"]]))).toBeNull();
  });

  it("knowns go in by name beside the root", () => {
    expect(atValues("integrate(1/t^2,t,a,x)=-2", new Map([["a", "(-1)"], ["x", "1"]]))).toBe("integrate(1/t^2,t,((-1)),(1))=-2");
  });

  it("left − right, or the expression itself", () => {
    expect(difference("a=b+1")).toBe("(a)-(b+1)");
    expect(difference("a<=b")).toBe("a<=b");
    expect(difference("f(1)")).toBe("f(1)");
    expect(difference("a=b=c")).toBeNull();
  });
});

describe.skipIf(!giacAvailable())("G607: a root is checked on Home's road", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const s = defaultHomeSettings;
  const one = (eq: string, guess: string, knowns?: { name: string; value: string }[]) =>
    host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: [guess], ...(knowns ? { knowns } : {}) }, s);

  it("∫_{-1}^{x} t⁻² dt = −2 has no root (before: 1, exact root, checked by CAS)", () => {
    const o = one("integrate(1/t^2,t,-1,x)=-2", "0.5");
    expect(o.ok).toBe(false);
    expect(o.error).toBe("no-root");
    expect(infoText(o.info)).toContain("refused as typed");
    // Home's message from the i18n table, never its internal code (fix round 1)
    expect(infoText(o.info)).toContain("The integral does not converge");
    expect(infoText(o.info)).not.toContain("integralDiverges");
  });

  it("with the bound a known: still no root", () => {
    const o = one("integrate(1/t^2,t,a,x)=-2", "0.5", [{ name: "a", value: "-1" }]);
    expect(o.ok).toBe(false);
  });

  it("the search goes on past a refused root: ∫_{1}^{x} t⁻³ dt = 3/8 from −1.5 is 2", () => {
    const o = one("integrate(1/t^3,t,1,x)=3/8", "-1.5");
    expect(o.ok).toBe(true);
    expect(o.roots[0]!.result.display).toBe("2");
  });

  it("Plot ☰ Root of Σ_{k=1}^{x} k − 2 in [0, 5]: none (Home's Σ is 1, then 3)", () => {
    const r = host.analyze({ kind: "root", f: "sum(k,k,1,x)-2", x0: "1.5", lo: "0", hi: "5" }, s);
    expect(r.ok).toBe(false);
  });

  it("controls: Σ_{k=1}^{x} k = 3 is 2; ∫_{1}^{x} t⁻² dt = 1/2 is 2", () => {
    expect(one("sum(k,k,1,x)=3", "1.5").roots[0]?.result.display).toBe("2");
    expect(one("integrate(1/t^2,t,1,x)=0.5", "1.5").roots[0]?.result.display).toBe("2");
  });

  const sys = (eqs: string[], guesses: string[], knowns?: { name: string; value: string }[]) =>
    host.solve({ kind: "equations", equations: eqs, unknowns: ["x", "y"], guesses, ...(knowns ? { knowns } : {}) }, s);

  it("a system: ∫_{-1}^{x} t⁻² dt = y, y = −2 has no solution (before fix round 2: x 1, y −2, no ⚠)", () => {
    const o = sys(["integrate(1/t^2,t,-1,x)=y", "y=-2"], ["0.5", "0"]);
    expect(o.ok).toBe(false);
    expect(o.error).toBe("no-root");
    expect(infoText(o.info)).toContain("no solution found");
    expect(infoText(o.info)).toContain("The integral does not converge");
  });

  it("a system with the bound a known: still no solution", () => {
    const o = sys(["integrate(1/t^2,t,a,x)=y", "y=-2"], ["0.5", "0"], [{ name: "a", value: "-1" }]);
    expect(o.ok).toBe(false);
  });

  it("system controls: ∫_{0}^{x} t dt = y, y = 2 is x 2, y 2; ∫_{1}^{x} t⁻² dt = y, y = 1/2 is x 2", () => {
    const a = sys(["integrate(t,t,0,x)=y", "y=2"], ["1", "1"]);
    expect(a.roots.map((r) => r.result.display)).toEqual(["2", "2"]);
    const b = sys(["integrate(1/t^2,t,1,x)=y", "y=1/2"], ["1.5", "0"]);
    expect(b.roots.map((r) => r.result.display)).toEqual(["2", "0.5"]);
  });

  it("Plot ☰ Intersection of ∫_{-1}^{x} t⁻² dt with −2: none", () => {
    const r = host.analyze({ kind: "intersection", f: "integrate(1/t^2,t,-1,x)", g: "-2", x0: "0.5" }, s);
    expect(r.ok).toBe(false);
  });
});
