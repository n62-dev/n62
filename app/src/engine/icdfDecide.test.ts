// SPDX-License-Identifier: GPL-3.0-or-later
// G846 (families 3, 4): a test, sign, floor or comparison over a polished inverse distribution function decides on the
// polished values at P and P + 20 and with the value moved by 10^(10−P) (icdfDecide.ts); a tie that check cannot
// separate is refused, in Home and CAS alike. Values: gammad_icdf(2,3,10^-13) = 1.49071220722E-7 (oracle,
// tests/golden/precision.yaml, G835's row); gammad_icdf(2,3,1/2) = 0.55944899667222 (mpmath, casIcdf.test.ts);
// student_icdf(1,p) = tan(π(p − 1/2)) (derived: Student's t with ν = 1 is Cauchy), so student_icdf(1,3/4) = 1 and
// student_icdf(1,0.9) = tan(2π/5) = 3.07768353718; betad_icdf(1,1,p) = p (derived: beta(1,1) is uniform).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultCasSettings } from "./types.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";

describe.skipIf(!giacAvailable())("G846: a decision over a polished inverse distribution function", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const home = (i: string) => host.home(i, { ...defaultHomeSettings, digits: 12, budgetSteps: 20 * defaultHomeSettings.budgetSteps }).result;
  const cas = (i: string) => host.cas(i, { ...defaultCasSettings, digits: 12 }).result;
  /** What Home and CAS show: the text, or the refusal's code. */
  const both = (i: string): [string, string] => {
    const [h, c] = [home(i), cas(i)];
    return [h.ok ? h.display : `error.${h.error}`, c.ok ? c.text : `error.${c.error}`];
  };
  /** The == and ≠ tests as the parser sends them (emit.ts equalityTest). */
  const test = (a: string, rel: "==" | "\\ne", b: string): string => latexToGiac(`${a}${rel}${b}`);
  const GAMMA = "\\operatorname{gammad\\_icdf}(2,3,10^{-13})";

  it("an == or ≠ test decides on the polished value, never Giac's cut 0", () => {
    expect(both(test(GAMMA, "==", "0"))).toEqual(["false", "false"]);
    expect(both(test(GAMMA, "\\ne", "0"))).toEqual(["true", "true"]);
    expect(both(test(GAMMA, "==", "10^{-7}"))).toEqual(["false", "false"]);
  });

  it("control: < and > against 0 and 1E-7 (G835's polish)", () => {
    expect(both("gammad_icdf(2,3,10^-13)<0")).toEqual(["false", "false"]);
    expect(both("gammad_icdf(2,3,10^-13)>0")).toEqual(["true", "true"]);
    expect(both("gammad_icdf(2,3,10^-13)<1E-7")).toEqual(["false", "false"]);
    expect(both("gammad_icdf(2,3,10^-13)>1E-7")).toEqual(["true", "true"]);
  });

  it("control: a test on a body value is decided (Giac's double alone left it open with ⚠)", () => {
    expect(both(test("\\operatorname{gammad\\_icdf}(2,3,\\frac{1}{2})", "==", "0"))).toEqual(["false", "false"]);
    expect(both(test("\\operatorname{gammad\\_icdf}(2,3,\\frac{1}{2})", "\\ne", "0"))).toEqual(["true", "true"]);
  });

  it("a sign, floor, comparison or test on a tie is refused, never ±1", () => {
    for (const input of [
      "sign(student_icdf(1,3/4)-1)",
      "sign(betad_icdf(1,1,0.3)-3/10)",
      "floor(student_icdf(1,3/4))",
      "student_icdf(1,3/4)<1",
      test("\\operatorname{student\\_icdf}(1,\\frac{3}{4})", "==", "1"),
    ]) {
      expect(both(input), input).toEqual(["error.undecided", "error.undecided"]);
    }
  });

  it("control: away from a tie the decision stands", () => {
    expect(both("sign(student_icdf(1,0.9)-1)")).toEqual(["1", "1"]);
    expect(both("floor(student_icdf(1,0.9))")).toEqual(["3", "3"]);
    expect(both("gammad_icdf(2,3,1/2)==0")).toEqual(["false", "false"]);
    expect(both("student_icdf(1,0.9)<1")).toEqual(["false", "false"]);
    // a cut over a bound variable is not read as a tie: 3 + 6 + 9 (k·3.0777, derived)
    expect(both("sum(floor(k*student_icdf(1,0.9)),k,1,3)")).toEqual(["18", "18"]);
  });

  // G846f1: a difference 0 at all four runs only bounds it (below 10^-(P+20)): equal only when the two sides are the
  // same expression, else a tie, refused. normald_icdf(3/10+10^-80) − normald_icdf(3/10) = 2.876E-80 (oracle, mpmath,
  // tests/golden/precision.yaml prec-g846f1-*), so == is false and ≠ true, neither provable from the polish.
  const N3 = "\\operatorname{normald\\_icdf}(\\frac{3}{10})";
  it("G846f1: a difference 0 at every run between different sides is a tie, refused", () => {
    const near = "\\operatorname{normald\\_icdf}(\\frac{3}{10}+10^{-80})";
    expect(both(test(N3, "==", near))).toEqual(["error.undecided", "error.undecided"]);
    expect(both(test(N3, "\\ne", near))).toEqual(["error.undecided", "error.undecided"]);
  });

  it("G846f1 control: the same expression on both sides is equal; a sign apart stays refused", () => {
    expect(both(test(N3, "==", N3))).toEqual(["true", "true"]);
    expect(both(test(N3, "\\ne", N3))).toEqual(["false", "false"]);
    expect(both(test(N3, "==", "-\\operatorname{normald\\_icdf}(\\frac{7}{10})"))).toEqual(["error.undecided", "error.undecided"]);
  });
});
