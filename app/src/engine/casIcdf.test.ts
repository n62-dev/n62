// SPDX-License-Identifier: GPL-3.0-or-later
// G828: CAS answers an inverse distribution function Giac gives as ±infinity or undef by Home's rule (G44f1, G44f2), the one
// function icdf.ts icdfAnswer: the polished value with its facts, Giac's infinity exact at the end of the support, else ⚠.
// Values: the oracles of tests/golden/precision.yaml (prec-g44f2-chisquare_icdf-3-1-1e-30-*, prec-g44f1-fisher_icdf-3-4-1-1e-20-*).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultCasSettings } from "./types.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { ICDF_DEFINITIONS, icdfAnswer, icdfPolished } from "./icdf.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { decimalFromString } from "./format.ts";
import type { ElementFacts } from "./numeric.ts";

describe.skipIf(!giacAvailable())("CAS: an inverse distribution function Giac gives as infinity, as Home (G828)", () => {
  const fresh = async (): Promise<EngineHost> => {
    const L = await loadNodeGiac();
    return new EngineHost(engineGiac(L), L.bridge);
  };
  let host: EngineHost;
  beforeAll(async () => {
    host = await fresh();
  });
  const cas = (i: string, digits = 12) => host.cas(i, { ...defaultCasSettings, digits }).result;
  // A polish cut by Home's step budget shows the warning (host.test.ts G44f1): Home's side of the comparison sets its own.
  const home = (i: string, digits = 12) => host.home(i, { ...defaultHomeSettings, digits, budgetSteps: 20 * defaultHomeSettings.budgetSteps }).result;

  it("the polished value, ≈ with its facts, at 12 and 30 digits; Home shows the same", () => {
    const cases = [
      ["chisquare_icdf(3,1-10^-30)", 12, "142.677986223"],
      ["chisquare_icdf(3,1-10^-30)", 30, "142.677986223460944867593432741"],
      ["fisher_icdf(3,4,1-10^-20)", 12, "18257418581.9"],
      ["fisher_icdf(3,4,1-10^-20)", 30, "18257418581.9499815596696704306"],
    ] as const;
    for (const [input, digits, want] of cases) {
      const r = cas(input, digits);
      expect([r.ok, r.text, r.latex, r.numeric?.display]).toEqual([true, want, want, want]);
      expect(r.facts.warn).toBeUndefined();
      expect(r.facts.exact).toBe(false);
      expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(digits);
      expect(home(input, digits).display).toBe(want);
    }
  });

  it("an assignment stores the polished value, not Giac's infinity", () => {
    expect(cas("g828a:=chisquare_icdf(3,1-10^-30)").text).toBe("142.677986223");
    expect(cas("g828a").text).toBe("142.677986223");
  });

  it("control: p = 0 or 1 is the end of the support, Giac's infinity exact and unmarked, as Home", () => {
    for (const [input, want] of [["normald_icdf(0)", "-infinity"], ["fisher_icdf(3,4,1)", "+infinity"]] as const) {
      const r = cas(input);
      expect([r.text, r.approximate, r.facts]).toEqual([want, undefined, { exact: false, reliableDigits: null }]);
      const h = home(input);
      expect([h.display, h.facts.warn, h.approximate]).toEqual([want, undefined, false]);
    }
  });

  it("control: a finite Giac value is polished as before (oracle: mpmath)", () => {
    const r = cas("normald_icdf(10^-300)");
    expect([r.text, r.facts.warn]).toEqual(["-37.0470962994", undefined]);
  });

  it("a polish that refuses keeps Giac's infinity with ⚠ unaudited, never unmarked (Home's G44f1 input)", () => {
    const r = cas("fisher_icdf(3,4,1-10^-400)");
    expect([r.text, r.approximate, r.facts.warn, r.facts.why]).toEqual(["+infinity", true, "unaudited", { unaudited: ["fisher_icdf"] }]);
    const h = home("fisher_icdf(3,4,1-10^-400)");
    expect([h.display, h.approximate, h.facts.warn, h.facts.why]).toEqual(["+infinity", true, "unaudited", { unaudited: ["fisher_icdf"] }]);
  });

  it("a polish that converges at P but not at P + 20 leaves Giac's infinity with ⚠, as Home's G44f1 fix 1", async () => {
    const h = await fresh();
    icdfPolished(h.giac, "");
    h.giac.eval(ICDF_DEFINITIONS.pasicdf!.replace(/^pasicdf\(/, "pasicdf0("));
    h.giac.eval("pasicdf(k,a,b,p,x0):={ if (Digits>=60) { pasicdff:=1; return x0; } return pasicdf0(k,a,b,p,x0); }");
    const r = h.cas("fisher_icdf(3,4,1-10^-20)", defaultCasSettings).result;
    expect([r.text, r.approximate, r.facts.warn, r.facts.why]).toEqual(["+infinity", true, "unaudited", { unaudited: ["fisher_icdf"] }]);
  });

  it("the step leaves Giac as it found it: Digits, epsilon, the polish's names, and no draw from the random generator", async () => {
    const start = await fresh();
    const want = { rand: start.giac.eval("rand(10^9)") };
    for (const input of ["chisquare_icdf(3,1-10^-30)", "fisher_icdf(3,4,1-10^-20)", "fisher_icdf(3,4,1-10^-400)", "normald_icdf(0)"]) {
      for (const digits of [12, 30]) {
        const h = await fresh();
        h.cas("1+1", { ...defaultCasSettings, digits }); // the mode's own Digits and epsilon, set by any CAS answer
        const before = [h.giac.eval("Digits"), h.giac.eval("epsilon")];
        h.cas(input, { ...defaultCasSettings, digits });
        expect([h.giac.eval("Digits"), h.giac.eval("epsilon")]).toEqual(before);
        expect([h.giac.eval("pasicdff"), h.giac.eval("pasicdfd"), h.giac.eval("pasicdfr")]).toEqual(["pasicdff", "pasicdfd", "pasicdfr"]);
        expect(h.giac.eval("rand(10^9)")).toBe(want.rand);
      }
    }
  }, 120000);

  it("icdfAnswer: the rule itself, an undef included (Giac's normald_icdf(10^-30) from about the third call)", () => {
    const g = host.giac;
    let asked = 0;
    const kind = (k: "undef" | "infinity" | undefined) => () => (asked++, k);
    const facts: ElementFacts[] = [{ value: { re: decimalFromString("1", 40)!, im: decimalFromString("0", 40)! }, exact: false, reliableDigits: 40, big: false }];
    // no inverse function called: the kind is not even asked
    expect(icdfAnswer(g, "1/0", kind("infinity"), 12, false, () => null)).toBeNull();
    expect(asked).toBe(0);
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind(undefined), 12, false, () => null)).toBeNull();
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind("undef"), 12, false, () => facts)).toEqual({ facts });
    // the polish refused and p is inside (0, 1): Giac's word with ⚠
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind("undef"), 12, false, () => null)).toBe("unaudited");
    expect(icdfAnswer(g, "normald_icdf(1)", kind("infinity"), 12, false, () => null)).toBe("end");
    // an input that runs once is not polished, nor called exact
    expect(icdfAnswer(g, "normald_icdf(1)", kind("infinity"), 12, true, () => { throw new Error("polished once"); })).toBe("unaudited");
  });
});
