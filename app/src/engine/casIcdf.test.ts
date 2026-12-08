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
import type { GiacValue } from "./bridge.ts";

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
        expect(h.giac.eval("pasicdfn")).toBe("pasicdfn");
        expect(h.giac.eval("rand(10^9)")).toBe(want.rand);
      }
    }
  }, 120000);

  it("icdfAnswer: the rule itself, an undef included (Giac's normald_icdf(10^-30) from about the third call)", () => {
    const g = host.giac;
    let asked = 0;
    const kind = (k: "undef" | "infinity" | undefined) => (): GiacValue => (asked++, { kind: k ?? "float", text: "" });
    const facts: ElementFacts[] = [{ value: { re: decimalFromString("1", 40)!, im: decimalFromString("0", 40)! }, exact: false, reliableDigits: 40, big: false }];
    // no inverse function called: the kind is not even asked
    expect(icdfAnswer(g, "1/0", kind("infinity"), "+infinity", 12, false, () => null)).toBeNull();
    expect(asked).toBe(0);
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind(undefined), "-11.46", 12, false, () => null)).toBeNull();
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind("undef"), "undef", 12, false, () => facts)).toEqual({ facts });
    // the polish refused and p is inside (0, 1): Giac's word with ⚠
    expect(icdfAnswer(g, "normald_icdf(10^-30)", kind("undef"), "undef", 12, false, () => null)).toBe("unaudited");
    expect(icdfAnswer(g, "normald_icdf(1)", kind("infinity"), "+infinity", 12, false, () => null)).toBe("end");
    // an input that runs once is not polished, nor called exact
    expect(icdfAnswer(g, "normald_icdf(1)", kind("infinity"), "+infinity", 12, true, () => { throw new Error("polished once"); })).toBe("unaudited");
  });
});

// G835: gammad_icdf and betad_icdf. Giac answers an exact 0, 1 or +infinity below 1E-13 and above 1 − 1E-13, so icdfAnswer
// takes those too. Values: the oracles of the g835 cases in tests/golden/precision.yaml (mpmath).
describe.skipIf(!giacAvailable())("gamma and beta inverses (G835)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const cas = (i: string, digits = 12) => host.cas(i, { ...defaultCasSettings, digits }).result;
  const home = (i: string, digits = 12) => host.home(i, { ...defaultHomeSettings, digits, budgetSteps: 20 * defaultHomeSettings.budgetSteps }).result;
  const both = (i: string) => [home(i).display, cas(i).text];

  it("a list of p is polished element by element, a cut element beside floats too", () => {
    const cases = [
      ["gammad_icdf(2,3,[10^-13,1/2,1-10^-14])", "[1.49071220722E-7,0.559448996672,11.9476176507]"],
      ["gammad_icdf(2,3,[10^-13,10^-20])", "[1.49071220722E-7,4.71404520813E-11]"],
      ["betad_icdf(2,3,[1/2,1-10^-15])", "[0.385727568132,0.999993700385]"],
      ["[gammad_icdf(2,3,10^-13),1]", "[1.49071220722E-7,1]"],
      // the ends of the support stay exact, gamma's upper one is +infinity
      ["gammad_icdf(2,3,[0,1])", "[0,+infinity]"],
      ["betad_icdf(2,3,[0,1])", "[0,1]"],
    ] as const;
    for (const [input, want] of cases) expect(both(input), input).toEqual([want, want]);
  });

  it("an exact answer built on a cut value is the polished one's (mathematics: x > 0 and 1/∞ = 0)", () => {
    expect(both("sign(gammad_icdf(2,3,10^-13))")).toEqual(["1", "1"]);
    expect(both("1/gammad_icdf(2,3,1)")).toEqual(["0", "0"]);
  });

  it("the two-p form is icdf(q) − icdf(p): both cut ends polished", () => {
    // 11.9476176506663595… − 1.4907122072221275…E-7 (the oracle rows' values)
    expect(both("gammad_icdf(2,3,10^-13,1-10^-14)")).toEqual(["11.9476175016", "11.9476175016"]);
  });

  it("an exact answer that is right stays Giac's: an end of the support inside an expression", () => {
    for (const input of ["sqrt(2)+gammad_icdf(2,3,0)", "sqrt(2)+betad_icdf(2,3,0)"]) {
      const r = cas(input);
      expect([r.text, r.approximate, r.facts.warn]).toEqual(["sqrt(2)", undefined, undefined]);
    }
  });

  it("a call Giac keeps (a definition, quote) is left as it is: no mark, and none of our names", () => {
    const quoted = cas("quote(gammad_icdf(2,3,1/2))");
    expect([quoted.text, quoted.facts.warn]).toEqual(["gammad_icdf(2,3,1/2)", undefined]);
    expect(cas("string(quote(betad_icdf(2,3,1/2)))").text).not.toContain("pas");
    const defined = cas("g835f(x):=gammad_icdf(2,3,x)");
    expect([defined.ok, defined.facts.warn]).toEqual([true, undefined]);
    expect(home("g835g(x):=betad_icdf(2,3,x)").facts.warn).toBeUndefined();
  });

  // The audit's input: betad_icdf and gammad_icdf below 1E-13 are not 0 (mpmath 1.49071220722E-7), so a 0 shown beside a
  // call Giac keeps carries ⚠.
  it("a call Giac keeps does not carry the cut 0 beside it: Giac's text with ⚠, in Home and CAS", () => {
    const cases = [
      ["[quote(gammad_icdf(2,3,1/2)),gammad_icdf(2,3,10^-13)]", "[gammad_icdf(2,3,1/2),0]"],
      ["[[quote(gammad_icdf(2,3,1/2)),gammad_icdf(2,3,10^-13)],[1,2]]", "[[gammad_icdf(2,3,1/2),0],[1,2]]"],
      // Giac adds its cut 0 away: only the call is left, and the value is not that call's
      ["quote(gammad_icdf(2,3,1/2))+gammad_icdf(2,3,10^-13)", "gammad_icdf(2,3,1/2)"],
      // a kept call beside gamma's upper end, +infinity, which Giac gives as 1
      ["[quote(gammad_icdf(2,3,1/2)),gammad_icdf(2,3,1)]", "[gammad_icdf(2,3,1/2),1]"],
    ] as const;
    for (const [input, giac] of cases) {
      const c = cas(input);
      expect([c.text, c.approximate, c.facts.warn], input).toEqual([giac, true, "unaudited"]);
      const h = home(input);
      expect([h.display, h.approximate, h.facts.warn], input).toEqual([giac, true, "unaudited"]);
    }
  });

  it("a call Giac keeps beside parts the polish agrees with stays as it is", () => {
    for (const [input, want] of [["[quote(gammad_icdf(2,3,1/2)),1]", "[gammad_icdf(2,3,1/2),1]"], ["[quote(betad_icdf(2,3,1/2)),betad_icdf(2,3,0)]", "[betad_icdf(2,3,1/2),0]"]] as const) {
      const r = cas(input);
      expect([r.text, r.facts.warn], input).toEqual([want, undefined]);
    }
  });

  // Giac's call has two parts, its head and arguments, and three operands (size 3); our renamed call has two (size 2).
  it("what Giac reads off a quoted call is never replaced by what ours gives", () => {
    for (const input of ["size(quote(gammad_icdf(2,3,1/2)))", "size('betad_icdf(2,3,1/2)')"]) {
      const [c, h] = [cas(input), home(input)];
      expect([c.text, c.facts.warn, h.display, h.facts.warn], input).toEqual(["3", "unaudited", "3", "unaudited"]);
    }
  });

  it("a decision on a cut value is taken on the polished one (x > 0, and 10^8·x = 14.9…)", () => {
    expect(both("when(gammad_icdf(2,3,10^-13)>0,1,2)")).toEqual(["1", "1"]);
    expect(both("floor(10^8*gammad_icdf(2,3,10^-13))")).toEqual(["14", "14"]);
  });

  it("a string holds Giac's own digits: it stays Giac's, never a 40-digit one", () => {
    for (const digits of [12, 30]) {
      const input = "string(gammad_icdf(2,3,1/2))";
      const want = cas("string(evalf(gammad_icdf(2,3,1/2)))", digits).text;
      expect([cas(input, digits).text, home(input, digits).display], `${input} at ${digits}`).toEqual([want, want]);
    }
    // Giac's double, 14 digits (mpmath: 0.5594489966722202…), as phase-1 shows it
    expect(both("string(gammad_icdf(2,3,1/2))")).toEqual(['"0.55944899667222"', '"0.55944899667222"']);
  });

  // betad_icdf(1,1,p) = p, so each of these sits on a tie: the floor is 1, the sign 0. Our x is p·(1 ± about 1E-35), and
  // Giac's own answer (0, -1) is of its cut 0.
  it("a decision on a tie of the polished value is Giac's text with ⚠, never exact", () => {
    const cases = [
      // 0 at 40 digits (Giac's cut answer's equal), 1 at 60
      ["floor(10^15*betad_icdf(1,1,10^-15))", "0"],
      // 1 at 40 and at 60 digits: only the nudge sees it
      ["sign(betad_icdf(1,1,10^-14)-10^-14)", "-1"],
      ["floor(10^14*betad_icdf(1,1,10^-14))", "0"],
    ] as const;
    for (const [input, giac] of cases) {
      const c = cas(input);
      expect([c.text, c.approximate, c.facts.warn], input).toEqual([giac, true, "unaudited"]);
      const h = home(input);
      expect([h.display, h.approximate, h.facts.warn], input).toEqual([giac, true, "unaudited"]);
    }
    // a float beside the tie: Giac's list with ⚠, its 0 not taken as exact
    const list = "[floor(10^15*betad_icdf(1,1,10^-15)),betad_icdf(2,3,1/2)]";
    expect([cas(list).text, cas(list).facts.warn]).toEqual(["[0,0.385727568132]", "unaudited"]);
    expect([home(list).display, home(list).facts.warn]).toEqual(["[0,0.385727568132]", "unaudited"]);
  });

  it("only an integer, a rational or an infinity replaces Giac's answer as exact: another kind is its text with ⚠", () => {
    const c = cas("sqrt(2)*sign(gammad_icdf(2,3,10^-13))");
    expect([c.text, c.facts.warn]).toEqual(["0", "unaudited"]);
    expect(both("gammad_icdf(2,3,10^-13)>0")).toEqual(["true", "true"]);
  });

  it("an assignment stores the polished value, and p = 1 stores the infinity", () => {
    expect(cas("g835a:=betad_icdf(2,3,1-10^-15)").text).toBe("0.999993700385");
    expect(cas("g835a").text).toBe("0.999993700385");
    expect(cas("g835b:=gammad_icdf(2,3,1)").text).toBe("+infinity");
    expect(cas("g835b").text).toBe("+infinity");
    host.home("g835c:=gammad_icdf(2,3,1)", defaultHomeSettings);
    expect(cas("g835c").text).toBe("+infinity");
  });

  it("an invalid parameter or p outside [0, 1] is refused as before, in Home and CAS", () => {
    for (const input of ["gammad_icdf(-2,3,0.5)", "gammad_icdf(2,-3,0.5)", "betad_icdf(2,-3,0.5)", "gammad_icdf(2,3,2)", "betad_icdf(2,3,-1)", "gammad_icdf(a,3,0.5)"]) {
      expect([home(input).ok, cas(input).ok]).toEqual([false, false]);
    }
  });

  it("Home: where Giac's own run does not return, the polish answers (oracle: mpmath at 60 digits)", () => {
    const r = host.home("betad_icdf(1/2,100,1-10^-13)", defaultHomeSettings).result;
    expect([r.display, r.facts.warn]).toEqual(["0.24233352904", undefined]);
  }, 60_000);

  it("parameters far from 2 and 3 (oracle: mpmath at 60 digits)", () => {
    const cases = [
      ["gammad_icdf(1/100,3,1/2)", "1.48851167297E-31"],
      ["gammad_icdf(1000,7,10^-300)", "33.4183377558"],
      ["gammad_icdf(50,3,1-10^-13)", "40.2620750047"],
      // a value above 1/2 is solved mirrored (next to 1, the Fisher variable is past the bracket)
      ["betad_icdf(1/2,1/2,1-10^-13)", "1"],
      ["betad_icdf(100,1/2,1-10^-13)", "1"],
      ["betad_icdf(1/100,1/100,9/10)", "1"],
      ["betad_icdf(1/2,100,10^-300)", "7.8736410702E-603"],
      ["betad_icdf(1/2,100,9/10)", "0.0134699969233"],
      ["betad_icdf(50,70,9/10)", "0.474557987678"],
    ] as const;
    for (const [input, want] of cases) {
      const [h, c] = [home(input), cas(input)];
      expect([h.display, c.text, h.facts.warn, c.facts.warn], input).toEqual([want, want, undefined, undefined]);
    }
  });
});
