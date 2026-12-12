// SPDX-License-Identifier: GPL-3.0-or-later
// G99 (F54, G69's cases): the names an input reads and binds come from Giac's tree (bridge-2), so a quoting command's
// variable that holds a stored ⚠ value lends it nothing. Expected values: Giac quotes the variable (after x:=3,
// product(x,x,1,4) = 24, seq(x^2,x,1,3) = [1,4,9], sum(x^2,x=1..3) = 14; tools/probes/bridge-forms.ts), so the value
// is the one typed fresh (source: derived).
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineHost } from "./host.ts";
import { defaultHomeSettings, precisionFacts, type HomeResult } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { markOf } from "./format.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";

const mark = (r: HomeResult) => markOf(precisionFacts(r), { format: "STD", digits: 12 })?.mark;

describe.skipIf(!giacAvailable())("G99: a bound variable is no read of the stored name", () => {
  let host: EngineHost;
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  beforeAll(async () => {
    host = await nodeHost();
    host.home("x:=BesselJ(1,2)", defaultHomeSettings);
  });

  it("product(x,x,1,4) and seq(x^2,x,1,3) are exact with an unaudited x stored", () => {
    const p = home("product(x,x,1,4)");
    expect([p.display, mark(p), p.facts.warn, p.facts.why]).toEqual(["24", "=", undefined, undefined]);
    const s = home("seq(x^2,x,1,3)");
    expect([s.display, mark(s), s.facts.warn, s.facts.why]).toEqual(["[1,4,9]", "=", undefined, undefined]);
  });

  it("sum(x^2,x=1..3) binds x too: 14, no ⚠", () => {
    const r = home("sum(x^2,x=1..3)");
    expect([r.display, r.facts.warn, r.facts.why]).toEqual(["14", undefined, undefined]);
    expect(mark(r)).not.toBe("⚠");
  });

  it("guards (pass on phase-1): sum(x^2,x,1,10) = 385, int(x^2,x,0,1) ≈ 0.333333333333", () => {
    const s = home("sum(x^2,x,1,10)");
    expect([s.display, mark(s)]).toEqual(["385", "="]);
    const i = home("int(x^2,x,0,1)");
    expect([i.display, mark(i)]).toEqual(["0.333333333333", "≈"]);
  });

  it("guard: diff(x^3,x) keeps ⚠ inherited: x (its result 3*x^2 names x, and Home shows it evaluated)", () => {
    const r = home("diff(x^3,x)");
    // G140: 3*x^2 at P is a C double (x holds one, bridge-3's doubles flag), so its facts are an unaudited double's, and the
    // why names the input's functions off the audited list as well
    expect([mark(r), r.facts.why]).toEqual(["⚠", { unaudited: ["diff"], inherited: ["x"] }]);
  });

  it("guard: CAS evalf(int(x^2,x,0,1)) names int only in its why", () => {
    const r = host.cas("evalf(int(x^2,x,0,1))", defaultCasSettings).result;
    expect(r.numeric?.facts.why).toEqual({ unaudited: ["int"] });
  });

  it("CAS lists a stored variable a bound name hides only where it is read", () => {
    expect(host.cas("product(x,x,1,4)", defaultCasSettings).result.uses).toBeUndefined();
    expect(host.cas("product(x,x,1,4)+x", defaultCasSettings).result.uses?.map((u) => u.name)).toEqual(["x"]);
  });
});

// F80 (G99's Not done): after Home (BesselJ(1,2))=>y, y holds BesselJ(1,2) unevaluated (Home stores at Digits 40) and
// Giac's int(y^2,y,0,1) with that y failed at Digits 40 (Bad Argument Value), so Home showed its float fallback ⚠. Expected
// as for a stored float x (the guard above): ≈ 0.333333333333. Patch 0039 runs the variable as a fresh name.
describe.skipIf(!giacAvailable())("F80: int with a bound name stored by =>", () => {
  it("after (BesselJ(1,2))=>y, int(y^2,y,0,1) is ≈ 0.333333333333, not ⚠", async () => {
    const host = await nodeHost();
    host.home("(BesselJ(1,2))=>y", defaultHomeSettings);
    const r = host.home("int(y^2,y,0,1)", defaultHomeSettings).result;
    expect([r.display, mark(r)]).toEqual(["0.333333333333", "≈"]);
  });

  // Expected: fresh-name answers (source: derived: ∫₀¹y²dy = 1/3, ∫₁⁰ = -1/3, ∫₀^a = a³/3, y²=2 near 1 is √2); y keeps its value.
  it.each([
    ["int(y^2,y,0,1)", "1/3"],
    ["integrate(y^2,y,0,1)", "1/3"],
    ["int(y^2,y,1,0)", "-1/3"],
    ["int(y^2,y,0,a1)", "a1^3/3"],
    ["fsolve(y^2=2,y,1)", "1.4142135623731"],
    ["fsolve(y^2=2,y=1)", "1.4142135623731"],
  ])("patch 0039: at Digits 40 %s runs y as a fresh name, and y keeps BesselJ(1,2)", async (input, want) => {
    const { giac } = await nodeHost();
    giac.eval("Digits:=40");
    expect(giac.eval("(BesselJ(1,2))=>y")).toBe("BesselJ(1,2)");
    expect(giac.eval(input)).toBe(want);
    expect(giac.eval("y")).toBe("BesselJ(1,2)");
    giac.eval("Digits:=12");
    giac.eval("purge(y)");
  });

  // F80's sibling, a wrong value and no error: with a float stored, int(y^2,y,0,a1) gave 0.000… (source: derived, a1³/3).
  it("patch 0039: a stored float no longer turns a symbolic bound's integral into 0", async () => {
    const { giac } = await nodeHost();
    giac.eval("y:=evalf(57672480775687/10^14,15)");
    expect(giac.eval("int(y^2,y,0,a1)")).toBe("a1^3/3");
    expect(giac.eval("y")).toMatch(/^0\.57672480/);
    giac.eval("purge(y)");
  });
});

// G867: patch 0092 writes (x^3)^(1/3) as K*x with a fresh constant K, named " n_odd_k0": the leading space, which no user
// can type, keeps it apart from a user's own n_odd_k0. Values as the g837-cas-int-* golden rows (derived: K*x integrates to
// K*x^2/2 = x*(x^3)^(1/3)/2, and x times it to x^2*(x^3)^(1/3)/3).
describe.skipIf(!giacAvailable())("G867: patch 0092's fresh constant clashes with no name of the user's", () => {
  const CASES: [string, string][] = [
    ["int((x^3)^(1/3),x)", "x*(x^3)^(1/3)/2"],
    ["int(x*(x^3)^(1/3),x)", "x^2*(x^3)^(1/3)/3"],
  ];

  it("gives the same answer twice in one session, and with the user's n_odd_k and n_odd_k0 defined", async () => {
    const { giac } = await nodeHost();
    for (const [input, want] of CASES) expect([giac.eval(input), giac.eval(input)]).toEqual([want, want]);
    giac.eval("n_odd_k:=5");
    giac.eval("n_odd_k0:=7");
    for (const [input, want] of CASES) expect(giac.eval(input)).toBe(want);
    expect([giac.eval("n_odd_k"), giac.eval("n_odd_k0")]).toEqual(["5", "7"]);
    giac.eval("purge(n_odd_k,n_odd_k0)");
  });
});
