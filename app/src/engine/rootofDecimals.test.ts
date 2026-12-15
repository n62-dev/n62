// SPDX-License-Identifier: GPL-3.0-or-later
// G624 (F441): a CAS answer that holds Giac's rootof is drawn with each root's decimal beside it; the text, full and facts stay
// Giac's exact ones. Values: mpmath, 20 digits (T6b's probe), in Giac's order.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultCasSettings, type CasSettings } from "./types.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { rootofDrawn } from "./rootofDecimals.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("a CAS answer that holds rootof is drawn with its decimals (G624, F441)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const cas = (i: string) => host.cas(i, defaultCasSettings).result;

  it("three real roots: ≈ and each decimal after its own rootof, in Giac's order; text, full and mark are Giac's", () => {
    const r = cas("solve(x^3-3*x+1=0,x)");
    const at = ["-1.87938524157", "0.347296355334", "1.53208888624"].map((d) => r.latex.indexOf(`\\approx ${d}`));
    expect(at.every((k) => k > 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(r.latex.split("\\approx").length).toBe(4);
    expect(r.text).toBe("{1/54*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]]),1/27*rootof([[-3,0,45,0,-108],[1,0,-18,0,81,0,-81]]),1/54*rootof([[3,0,-45,27,108],[1,0,-18,0,81,0,-81]])}");
    expect(r.full).toMatch(/^list\[1\/54\*rootof/);
    expect(r.numeric).toBeUndefined();
    expect(r.approximate).toBeUndefined();
    expect(r.facts).toEqual({ exact: false, reliableDigits: null });
  });

  it("one root, and a matrix's three eigenvalues", () => {
    expect(cas("solve(x^3-x-1=0,x)").latex).toContain("\\approx 1.32471795724");
    expect(cas("eigenvals([[1,2,3],[4,5,6],[7,8,10]])").latex.split("\\approx").length).toBe(4);
  });

  it("controls: no rootof, no decimals; approx of the list as today", () => {
    expect(cas("solve(x^2=2,x)").latex).not.toContain("\\approx");
    expect(cas("factor(x^4-1)").latex).not.toContain("\\approx");
    expect(cas("approx(solve(x^3-3*x+1=0,x))").text).toBe("{-1.87938524157,0.347296355334,1.53208888624}");
  });

  // Evaluating a rootof's decimals must leave Giac as it was (evalf at Digits d leaves epsilon at 10^-d): the same input gives
  // the same text whatever ran before it (family 2).
  const fresh = async (): Promise<EngineHost> => {
    const L = await loadNodeGiac();
    return new EngineHost(engineGiac(L), L.bridge);
  };
  const settings: CasSettings[] = [
    { ...defaultCasSettings, angle: "rad", digits: 12 },
    { ...defaultCasSettings, angle: "deg", digits: 12 },
    { ...defaultCasSettings, angle: "rad", digits: 30 },
    { ...defaultCasSettings, angle: "deg", digits: 30 },
  ];

  it("sequence: a later answer's text is the same after a rootof answer, in every setting", async () => {
    for (const s of settings) {
      const alone = (await fresh()).cas("simplify((i^(1/3))^(1/3))", s).result.text;
      expect(alone).toContain("rootof");
      const h = await fresh();
      expect(h.cas("solve(x^3-3*x+1=0,x)", s).result.latex).toContain("\\approx");
      expect(h.cas("simplify((i^(1/3))^(1/3))", s).result.text).toBe(alone);
    }
  }, 120000);

  // G624f1: the decimals asked Giac's symbolic re() and im() of a rootof (numeric.ts splitParts), which draws from Giac's
  // random generator; normald_icdf(10^-300)'s newton restarts at random, so after five solve(x^3-x-1=0,x) answers it gave
  // undef (noValue) in CAS, where phase-1 gives the value. Oracle: mpmath, -37.04709629936119923722296250786.
  it("a rootof answer draws nothing from Giac's random generator", async () => {
    for (const s of settings) {
      const before = (await fresh()).giac.eval("rand(10^9)");
      for (const input of ["solve(x^3-x-1=0,x)", "solve(x^3-2*x-5=0,x)", "solve(x^3-3*x+1=0,x)"]) {
        const h = await fresh();
        expect(h.cas(input, s).result.latex).toContain("\\approx");
        expect(h.giac.eval("rand(10^9)")).toBe(before);
      }
    }
  }, 120000);

  it("sequence: normald_icdf(10^-300) in DEG after five rootof answers has its value", async () => {
    for (const [digits, want] of [[12, "-37.0470962994"], [30, "-37.0470962993611992372229625079"]] as const) {
      const s = { ...defaultCasSettings, angle: "deg" as const, digits };
      const h = await fresh();
      for (let k = 0; k < 5; k++) expect(h.cas("solve(x^3-x-1=0,x)", s).result.latex).toContain("\\approx 1.32471795724");
      const r = h.cas("normald_icdf(10^-300)", s).result;
      expect(r.text).toBe(want);
      expect(r.numeric?.facts.warn).toBeUndefined();
    }
  }, 120000);

  it("control: Home's r:=solve(x^3-3*x+1=0,x) is as today, also after a CAS rootof answer", async () => {
    const h = await fresh();
    h.cas("solve(x^3-3*x+1=0,x)", defaultCasSettings);
    const r = h.home("rr:=solve(x^3-3*x+1=0,x)", defaultHomeSettings).result;
    expect(r.display).toBe("{-1.87938524157,0.347296355334,1.53208888624}");
    expect(r.facts.warn).toBeUndefined();
    expect(r.facts.exact).toBe(false);
  });

  it("a value with no confirmed digit is drawn ⚠, never ≈ (the three roots sum to exactly 0)", async () => {
    const h = await fresh();
    h.cas("a:=solve(x^3-3*x+1=0,x)", defaultCasSettings);
    const r = h.cas("[a[0]+a[1]+a[2]]", defaultCasSettings).result;
    expect(r.latex).toContain("\\text{⚠}");
    expect(r.latex).not.toContain("\\approx");
  });

  it("the degree factor: a text that holds it is drawn as latexShown draws it, with no decimals added", async () => {
    const h = await fresh();
    const s = { ...defaultCasSettings, angle: "deg" as const };
    const r = h.cas("[solve(x^3-3*x+1=0,x)[0],sin(90)]", s).result;
    expect(r.latex).not.toContain("\\approx");
    expect(r.latex).not.toContain("180");
    // rootofDrawn itself: a list [rootof, number] whose text names pasdeg is left to the caller
    const g = h.giac;
    g.eval("pcz:=[solve(x^3-3*x+1=0,x)[0],pasdeg]");
    const text = g.eval("pcz");
    expect(text).toContain("rootof");
    expect(rootofDrawn(g, "pcz", text, 12)).toContain("\\approx");
    expect(rootofDrawn(g, "pcz", `${text.slice(0, -1)},pasdeg*1]`, 12)).toBeNull();
  }, 120000);
});
