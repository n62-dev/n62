// SPDX-License-Identifier: GPL-3.0-or-later
// Honest precision against the real Giac build (docs/04 sections 2.4–2.10, G2): the facts the engine reports, and the
// mark the formatter derives from them. Expected values are derived (exact arithmetic) or come from the oracle
// (tests/golden/.venv, mpmath at 60 digits), as each case says. Skipped when no engine build is found (nodeGiac.ts).
import { fakeGiac } from "./fakeGiac.ts";
import { engineGiac } from "./nodeGiac.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, HOME_DEADLINE_MS, precisionFacts, type HomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { markOf, type MarkInfo } from "./format.ts";
import { MAX_EVAL_DIGITS } from "./numeric.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("honest precision (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = (await nodeHost());
  });
  const home = (input: string, digits = 12) => host.home(input, { ...defaultHomeSettings, digits } satisfies HomeSettings).result;
  const mark = (input: string, digits = 12): MarkInfo | null => markOf(precisionFacts(home(input, digits)), { format: "STD", digits });

  it("G23: sin(10^100) is confirmed at P+80, sin(10^2000) shows no digit and its escalation is bounded (oracle: mpmath at 150 digits)", async () => {
    // oracle: sin(10^100) = -0.37237612366127668826… (mpmath, 150 digits); Giac's 40- and 60-digit values are wrong.
    const r = home("sin(10^100)");
    expect(r.display).toBe("-0.372376123661");
    expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(12);
    // Deterministic cost bound: no evalf asks for more than MAX_EVAL_DIGITS digits (the 50 ms figure is the serial
    // probe tools/probes/digits-cost.ts; a wall-clock assertion fails under the parallel test run).
    const { giac, bridge } = await loadNodeGiac();
    const precs: number[] = [];
    const counted = new Proxy(giac, {
      get(target, key) {
        const v = Reflect.get(target, key) as unknown;
        if (key !== "eval" || typeof v !== "function") return v;
        return (code: string): string => {
          // G59: the value's evalf is split in the same call, `(pasz_->[re(pasz_),im(pasz_)])(evalf(v,n))`.
          const m = /\bevalf\(.*,(\d+)\)\)?$/s.exec(code);
          if (m) precs.push(Number(m[1]));
          return (v as (c: string) => string).call(target, code);
        };
      },
    });
    // G103: the agreement levels come through bridge-3 (`value(text, [P, …])`)
    const valued = { ...bridge, value: (text: string, at: readonly number[]) => (precs.push(...at), bridge.value(text, at)) };
    const hard = new EngineHost(counted, valued).home("sin(10^2000)", defaultHomeSettings).result;
    expect(hard.facts.reliableDigits).toBe(0);
    // G141f1: past MAX_EVAL_DIGITS the literal guard leaves a no-digit value as it is, no "unchecked" that shows the wrong double
    expect(hard.facts.warn).toBeUndefined();
    const hardMark = markOf(precisionFacts(hard), { format: "STD", digits: 12 });
    expect(hardMark).toMatchObject({ mark: "⚠", n: 0 });
    expect(hardMark?.warn).toBeUndefined();
    // G166: the 2001-digit literal is past MAX_EVAL_DIGITS (G141), so no level holds it; G814: the sine's angle is past
    // the cap, so no level is asked at all (the size check reads MPFR's exponent at 30 digits, no value)
    expect(precs).toEqual([]);
    expect(Math.max(...precs)).toBeLessThanOrEqual(MAX_EVAL_DIGITS);
  });

  it("G166: past the cap the check reads no level above P + 20, so the clock cannot choose the value shown (derived)", async () => {
    // derived: no level up to MAX_EVAL_DIGITS holds the 5001-digit literal, so Giac's atan(tan(10^5000)) is a different
    // number at 40, 60, 80, … 680 digits (-0.27 at 60, -0.16 at 680); the steps the 50 ms budget allowed chose which one
    // was shown (-0.2 on the desktop, 0.5 or -0.9 on a clock 8× fast: golden stage steps)
    const { giac, bridge } = await loadNodeGiac();
    const precs: number[] = [];
    const valued = { ...bridge, value: (text: string, at: readonly number[]) => (precs.push(...at), bridge.value(text, at)) };
    const r = new EngineHost(giac, valued).home("atan(tan(10^5000))", defaultHomeSettings).result;
    expect(Math.max(...precs)).toBeLessThanOrEqual(60);
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })).toMatchObject({ mark: "⚠", n: 0 });
  });

  it("G141f2: past the cap the float path leaves a no-digit value without a warn, as exactFacts does (derived)", () => {
    // derived: at P and P + 20 Giac's sin(10^2000) agrees on no digit (G23 above), so "no digit confirmed", not the wrong double
    const noDigit = { mark: "⚠", n: 0 };
    const cas = host.cas("evalf(sin(10^2000))", defaultCasSettings).result;
    expect(cas.numeric?.facts.reliableDigits).toBe(0);
    expect(cas.numeric?.facts.warn).toBeUndefined();
    expect(markOf(precisionFacts(cas.numeric!), { format: "STD", digits: 12 })).toEqual(noDigit);
    const h = home("evalf(sin(10^2000))+1");
    expect(h.facts.reliableDigits).toBe(0);
    expect(h.facts.warn).toBeUndefined();
    expect(mark("evalf(sin(10^2000))+1")).toEqual(noDigit);
    // derived: (1-cos(10^-600))*10^1200+1 is 1.5; at P and P + 20 both round the 10^-600 away and agree on 1, so ⚠ unchecked
    const c = host.cas("evalf((1-cos(10^-600))*10^1200+1)", defaultCasSettings).result;
    expect(c.numeric?.facts.warn).toBe("unchecked");
    expect(markOf(precisionFacts(c.numeric!), { format: "STD", digits: 12 })).toMatchObject({ mark: "⚠", warn: "unchecked" });
  });

  it("1/4 is = and 1/3 is ≈ (derived; docs/04 2.3 #9)", () => {
    expect(home("1/4")).toMatchObject({ display: "0.25", facts: { exact: true, reliableDigits: null }, full: "1/4" });
    expect(mark("1/4")).toEqual({ mark: "=" });
    expect(home("1/3")).toMatchObject({ display: "0.333333333333", facts: { exact: true }, full: "1/3" });
    expect(mark("1/3")).toEqual({ mark: "≈" });
  });

  it("an irrational value is confirmed by the agreement check to at least 30 digits (derived)", () => {
    const r = home("sqrt(2)", 30);
    expect(r.facts.exact).toBe(false);
    expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(30);
    expect(r.full).toBe("sqrt(2)");
    expect(mark("sqrt(2)", 30)).toEqual({ mark: "≈" });
  });

  it("UTPN(10) at 30 digits: the cancellation is caught and one more precision step confirms all 30 (oracle)", () => {
    // oracle: erfc(10/sqrt(2))/2 = 7.61985302416052606597334325159930836…E-24 (mpmath, 60 digits)
    expect(home("UTPN(10)", 30).display).toBe("7.6198530241605260659733432516E-24");
    expect(mark("UTPN(10)", 30)).toEqual({ mark: "≈" });
  });

  it("a float from an un-audited routine is ⚠ and shows only the digits double and MPFR agree on (oracle)", () => {
    // oracle: sqrt(pi)/2*erf(1) = 0.746824132812427025399467436131… ; Giac's double romberg is off at the 13th digit
    const r = home("romberg(exp(-x^2),x,0,1)", 30);
    expect(r.facts.warn).toBe("unaudited");
    expect(r.facts.reliableDigits).toBe(11);
    expect(r.display).toBe("0.74682413281");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 30 })).toEqual({ mark: "⚠", n: 11, warn: "unaudited" });
  });

  it("SB4: in [romberg(…),1/3] each element carries its own mark; the list's is the weakest (derived; oracle)", () => {
    const r = home("[romberg(exp(-x^2),x,0,1),1/3]");
    const o = { format: "STD" as const, digits: 12 };
    expect(r.items).toHaveLength(2);
    expect(markOf(precisionFacts(r.items![0]!), o)).toEqual({ mark: "⚠", n: 11, warn: "unaudited" }); // oracle sqrt(pi)/2*erf(1), as above
    expect(r.items![1]).toMatchObject({ facts: { exact: true, reliableDigits: null } }); // derived: 1/3 is exact
    expect(r.items![1]!.facts.warn).toBeUndefined();
    expect(markOf(precisionFacts(r.items![1]!), o)).toEqual({ mark: "≈" }); // derived: 1/3 shown as 0.333333333333 is rounded
    expect(markOf(precisionFacts(r), o)).toEqual({ mark: "⚠", n: 11, warn: "unaudited" });
    expect(r.display).toBe("[0.74682413281,0.333333333333]");
  });

  it("BesselJ at 30 digits falls back to a double instead of losing the answer (oracle; docs/04 2.3 #5)", () => {
    // oracle: besselj(1,2) = 0.576724807756873387202448242269…
    const r = home("BesselJ(1,2)", 30);
    expect(r.display).toBe("0.57672480775687");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 30 })).toMatchObject({ mark: "⚠", n: 14 });
  });

  it("an exact value Giac keeps unsimplified is proved rational: 8^(1/3) is = 2 (derived)", () => {
    expect(home("8^(1/3)")).toMatchObject({ display: "2", facts: { exact: true }, full: "2" });
    expect(mark("8^(1/3)")).toEqual({ mark: "=" });
  });

  // oracle: mpmath, the principal root of each mpc(a): a positive root over (i·a)(i·b) is -1, sqrt(-a)/sqrt(a) is i, and
  // each quotient of squared 3/4 powers is e^(3iπ/2) = -i, so -1 together
  const root34 = "(pi-4)^(3/4)*(pi-4)^(3/4)*(e-3)^(3/4)*(e-3)^(3/4)/(4-pi)^(3/4)/(4-pi)^(3/4)/(3-e)^(3/4)/(3-e)^(3/4)";

  it("G923: simplify's rational is not taken against the confirmed digits (oracle)", () => {
    // Giac's simplify still says 1 and 3 here (patches 0106 and 0107 mend square roots, not these powers)
    for (const [input, display, digits] of [[root34, "-1"], [root34, "-1", 30], [`3*${root34}`, "-3"]] as [string, string, number?][]) {
      expect(home(input, digits), input).toMatchObject({ display, facts: { exact: false } });
      expect(mark(input, digits), input).toEqual({ mark: "≈" });
    }
  });

  it("G905: square roots of negative constants, which simplify now gets right, are taken as exact (oracle)", () => {
    const q = "sqrt((pi-4)*(e-3))/sqrt(pi-4)/sqrt(e-3)";
    const cases: [string, string, number?][] = [
      [q, "-1"],
      [q, "-1", 30],
      [`${q}+1`, "0"],
      ["sqrt(e-3)/sqrt(3-e)+sqrt(pi-4)/sqrt(4-pi)", "2*i"],
      ["sqrt(pi-4)/sqrt(4-pi)", "i"],
      ["sqrt(e-3)/sqrt(3-e)", "i"],
      ["sqrt(ln(2)-1)/sqrt(1-ln(2))", "i"],
      ["sqrt(e-3)/sqrt(3-e)+1", "1+i"],
    ];
    for (const [input, display, digits] of cases) {
      expect(home(input, digits), input).toMatchObject({ display, facts: { exact: true } });
      expect(mark(input, digits), input).toEqual({ mark: "=" });
    }
    home(`Gq:=${q}`);
    expect(home("Gq*sqrt(2)").display).toBe("-1.41421356237"); // oracle: -sqrt(2)
    host.home("purge(Gq)", defaultHomeSettings);
  });

  it("lists and matrices are formatted by our formatter, element by element (derived)", () => {
    const l = home("[1/3,2]");
    expect(l.display).toBe("[0.333333333333,2]");
    expect(l.items?.map((x) => x.display)).toEqual(["0.333333333333", "2"]);
    expect(l.shape).toBeUndefined();
    expect(l.full).toBe("[1/3,2]");
    const m = home("[[1,2],[3,4]]^-1");
    expect(m.display).toBe("[[-2,1],[1.5,-0.5]]");
    expect(m.shape).toEqual([2, 2]);
    expect(markOf(precisionFacts(m), { format: "STD", digits: 12 })).toEqual({ mark: "=" });
    const s = home("solve(x^2=2,x)");
    expect(s.display).toBe("{-1.41421356237,1.41421356237}");
    expect(markOf(precisionFacts(s), { format: "STD", digits: 12 })).toEqual({ mark: "≈" });
  });

  it("defined names what a stateful input defined (docs/04 3.4)", () => {
    expect(home("Gtest:=5").defined).toEqual({ name: "Gtest", kind: "var" });
    expect(home("gfn(x):=x^2").defined).toEqual({ name: "gfn", kind: "fn" });
    expect(home("gfn(3)").defined).toBeUndefined();
  });

  it("an assignment whose value is checked twice is stored once: A:=A*2 doubles A once (derived)", () => {
    home("Gd:=evalf(sqrt(2))");
    home("Gd:=Gd*2");
    expect(home("Gd").display).toBe("2.82842712475");
  });

  it("sigfig rounds the exact value, half away from zero, to an exact decimal (derived; docs/04 2.5)", () => {
    expect(home("sigfig(1/3,3)")).toMatchObject({ display: "0.333", facts: { exact: true } });
    expect(mark("sigfig(1/3,3)")).toEqual({ mark: "=" });
    expect(home("sigfig(999.95,4)").display).toBe("1000");
    expect(home("sigfig(999.94,4)").display).toBe("999.9");
    expect(home("sigfig(0.0012345,3)").display).toBe("0.00123");
    expect(home("sigfig(-0.125,2)").display).toBe("-0.13");
    expect(home("sigfig(0.125,2)").display).toBe("0.13");
    expect(home("sigfig(1/3,0)").ok).toBe(false);
  });

  it("sigfig is defined on first use, not at engine start (start-up budget)", async () => {
    const { giac, bridge } = await loadNodeGiac();
    const fresh = new EngineHost(giac, bridge);
    expect(giac.eval("sigfig(1/3,3)")).toBe("sigfig(1/3,3)");
    expect(fresh.home("sigfig(1/3,3)", defaultHomeSettings).result.display).toBe("0.333");
  });

  it("CAS: typed decimals are exact (P9), and a float result is checked and formatted by us (oracle)", () => {
    const cas = (input: string) => host.cas(input, defaultCasSettings).result;
    expect(cas("1-0.9-0.1").text).toBe("0");
    expect(cas("1.5*x").text).toBe("3/2*x");
    // oracle: sin(10^22) = -0.852200849767188801772705893753…
    const r = cas("evalf(sin(10^22))");
    expect(r.text).toBe("-0.852200849767");
    expect(r.numeric && markOf(precisionFacts(r.numeric), { format: "STD", digits: 12 })).toEqual({ mark: "≈" });
    expect(cas("1/3").numeric).toBeUndefined();
  });
});

describe("G38: which inputs get a second decision (pure)", () => {
  it("decision functions, comparisons and abs( in the result; rationals only decide exactly", async () => {
    const { restsOnDecision, rationalOnly } = await import("./decisions.ts");
    expect(restsOnDecision("floor(sin(10^50)*10^12)", "typed", "609741545567")).toBe(true);
    expect(restsOnDecision("sin(10^50)>0", "typed", "true")).toBe(true);
    expect(restsOnDecision("sqrt(x^2)", "typed", "abs(x)")).toBe(true);
    expect(restsOnDecision("sin(1)", "typed", "sin(1)")).toBe(false);
    expect(restsOnDecision("f:=x->x+1", "typed", "")).toBe(false); // the arrow is no comparison
    expect(restsOnDecision("f(sin(10^60))", "typed", "933879932404", (n) => n === "f")).toBe(true); // a stored function
    expect(restsOnDecision("sin(1)", "typed", "sin(1)", (n) => n === "f")).toBe(false);
    expect(rationalOnly("sum(1/k,k,1,1000)", "typed")).toBe(true);
    expect(rationalOnly("sum(1/k^2,k,1,inf)", "typed")).toBe(false);
    expect(rationalOnly("floor(2^(1/2))", "typed")).toBe(false);
    expect(rationalOnly("floor(x)", "typed")).toBe(false);
  });

  it("the cuts: floor and sign calls with their span, one comparison per segment", async () => {
    const { decisionCuts } = await import("./decisions.ts");
    expect(decisionCuts("floor(a+1)*2")).toEqual([{ q: "a+1", kind: "int", call: { name: "floor", at: [0, 10] } }]);
    expect(decisionCuts("piecewise(s>0,1,2)")).toEqual([{ q: "(s)-(0)", kind: "zero" }]);
    expect(decisionCuts("a<b and c<d")).toEqual([]); // two comparisons: left to the text check
  });

  it("G71: trunc is an integer cut (x·10^n with two arguments), Heaviside a zero cut", async () => {
    const { decisionCuts, restsOnDecision, rationalOnly } = await import("./decisions.ts");
    expect(decisionCuts("trunc(a)")).toEqual([{ q: "a", kind: "int", call: { name: "trunc", at: [0, 8] } }]);
    expect(decisionCuts("trunc(a,2)")).toEqual([{ q: "(a)*10^(2)", kind: "int" }]);
    expect(decisionCuts("Heaviside(a)")).toEqual([{ q: "a", kind: "zero" }]);
    expect(restsOnDecision("trunc(sin(10^70)*10^12)", "typed", "387557674394")).toBe(true);
    expect(restsOnDecision("Heaviside(sin(10^70))", "typed", "1")).toBe(true);
    expect(rationalOnly("trunc(-7/2)", "typed")).toBe(true);
  });

  it("G139: sigfig cuts |x|·10^k at a half-integer, eseries at the sign of its helper's v; both decide exactly on rationals", async () => {
    const { decisionCuts, restsOnDecision, rationalOnly } = await import("./decisions.ts");
    expect(decisionCuts("sigfig(a,2)")).toEqual([{ q: "sign(a)*(a)*10^((2)-1-floor(log10(sign(a)*(a))))", kind: "half" }]);
    expect(decisionCuts("eseries(6,a)")).toEqual([{ q: "pasesb(6,a)[4]", kind: "zero" }]);
    expect(restsOnDecision("eseries(6,sqrt(33/10)+sin(10^-50))", "typed", "3/2")).toBe(true);
    expect(restsOnDecision("sigfig(1.25-sin(10^-50),2)", "typed", "13/10")).toBe(true);
    expect(rationalOnly("eseries(24,3870)", "typed")).toBe(true);
    expect(rationalOnly("sigfig(1/3,3)", "typed")).toBe(true);
  });

  it("G71: two-argument round and trunc are not audited (Giac works in a double); one-argument round is", async () => {
    const { doubleFormsIn, isAudited, unauditedIn } = await import("./numeric.ts");
    expect(doubleFormsIn("round(sin(x),5)+trunc(y,0)", "typed")).toEqual(["round", "trunc"]);
    expect(doubleFormsIn("round(sin(x))+trunc(y)+\"round(a,b)\"", "typed")).toEqual([]);
    expect(isAudited("round(sin(10^50))", "typed")).toBe(true);
    expect(isAudited("round(sin(10^50),5)", "typed")).toBe(false);
    expect(unauditedIn("round(BesselJ(1,2),3)", "typed")).toEqual(["BesselJ", "round"]);
  });
});

describe.skipIf(!giacAvailable())("G38: the exact path decides at P and at P + 20 (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = (await nodeHost());
  });

  it("floor(sin(10^60)*10^12): wrong at 40 digits, P + 20 and P + 40 agree on 830389765219 (source: oracle, mpmath at 200 digits)", () => {
    const r = host.home("floor(sin(10^60)*10^12)", defaultHomeSettings).result;
    expect(r).toMatchObject({ display: "830389765219", facts: { exact: true } });
    expect(r.facts.why).toBeUndefined();
    expect(host.home("pasans", defaultHomeSettings).result.display).toBe("830389765219"); // Ans holds the agreed value
  });

  // G57 (night check 2026-10-19 2.8): a decision the precisions do not agree on, or a tie Giac cannot prove, is refused:
  // any number shown would be a guess. The input sits closer to the cut than P + 40 digits can see.
  const UNDECIDED = "undecided: the value sits on a cut Giac cannot decide";
  it("an unproven tie is refused: floor(…+1/2) is exactly 1 (source: derived, cos(pi/7)-cos(2*pi/7)+cos(3*pi/7) = 1/2; Giac gave 0); with -10^-100 it is decided 0 at G141's raised P (G156)", () => {
    expect(host.home("floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2-10^-100)", defaultHomeSettings).result).toMatchObject({ ok: true, display: "0" });
    for (const input of ["floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2)"]) {
      const r = host.home(input, defaultHomeSettings).result;
      expect(r, input).toMatchObject({ ok: false, error: "undecided", display: UNDECIDED });
      const c = host.cas(input, defaultCasSettings).result;
      expect(c, input).toMatchObject({ ok: false, error: "undecided", text: UNDECIDED });
    }
  });

  it("an assignment of an undecided value is refused and stores nothing, in Home and CAS (G57)", () => {
    const input = "floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2)";
    expect(host.home(`hu57:=${input}`, defaultHomeSettings).result).toMatchObject({ ok: false, error: "undecided" });
    expect(host.home("hu57", defaultHomeSettings).result.display).toBe("hu57");
    expect(host.cas(`cu57:=${input}`, defaultCasSettings).result).toMatchObject({ ok: false, error: "undecided" });
    expect(host.cas("cu57", defaultCasSettings).result.text).toBe("cu57");
  });

  // G156: the typed 10^100 raises the decision runs (G141's start), which then agree; a stored one is in no typed literal
  // and floor's P text is a short integer, so P + 20 and P + 40 stay at 60 and 80 digits and disagree.
  it("P + 20 and P + 40 disagree: floor(sin(w)*10^12) with w:=10^100 stored is refused; typed, it is decided (source: oracle, mpmath at 300 digits: -372376123662)", () => {
    host.home("hw156:=10^100", defaultHomeSettings);
    expect(host.home("floor(sin(hw156)*10^12)", defaultHomeSettings).result).toMatchObject({ ok: false, error: "undecided" });
    expect(host.cas("floor(sin(hw156)*10^12)", defaultCasSettings).result).toMatchObject({ ok: false, error: "undecided" });
    host.home("purge(hw156)", defaultHomeSettings);
    expect(host.home("floor(sin(10^100)*10^12)", defaultHomeSettings).result).toMatchObject({ ok: true, display: "-372376123662" });
    expect(host.cas("floor(sin(10^100)*10^12)", defaultCasSettings).result).toMatchObject({ ok: true, text: "-372376123662" });
  });

  // G103f1 (third audit): cutHit built its powers of ten from the decimal exponent with no bound. floor(exp(10^8)) made
  // a BigInt of about 43 million digits, seconds past the deadline (and past V8's limit a RangeError onCut does not catch).
  // Home's own floor(exp(10^8)) never gets there: Giac's exact floor takes 217 s and traps (unreachable) in this
  // engine, before any decision is checked. onCut is run on it directly; Home on a sign, whose exact run is quick.
  it("onCut refuses floor(exp(10^8)) within HOME_DEADLINE_MS: no fractional digit is known at P + 20 (source: derived, exp(10^8) has 43429449 integer digits)", async () => {
    const { onCut } = await import("./decisions.ts");
    const giac = engineGiac(await loadNodeGiac());
    const t0 = performance.now();
    expect(onCut(giac, "floor(exp(10^8))", defaultHomeSettings.digits, defaultHomeSettings.digits)).toEqual({ undecided: true, refused: true });
    expect(performance.now() - t0).toBeLessThan(HOME_DEADLINE_MS);
  });

  it("Home refuses sign(exp(10^8)) within HOME_DEADLINE_MS: its distance to the cut 0 is past 10^(P+60) (source: derived, the G103f1 bound)", () => {
    const t0 = performance.now();
    const r = host.home("sign(exp(10^8))", defaultHomeSettings).result;
    expect(performance.now() - t0).toBeLessThan(HOME_DEADLINE_MS);
    expect(r).toMatchObject({ ok: false, error: "undecided", display: UNDECIDED });
  });

  it("a floor whose distance to the cut has a tiny exponent is refused within HOME_DEADLINE_MS: floor(exp(-10^8)), distance about 10^-43429449 (source: derived, past 10^-(P+60) the distance is out of reach; before G103f1 it took 4.6 s and timed out)", () => {
    const t0 = performance.now();
    const r = host.home("floor(exp(-10^8))", defaultHomeSettings).result;
    expect(performance.now() - t0).toBeLessThan(HOME_DEADLINE_MS);
    expect(r).toMatchObject({ ok: false, error: "undecided", display: UNDECIDED });
  });

  it("guard (passes on phase-1): a tiny quantity far from its half-integer cut still answers, round(pi*10^-200) is 0 (source: derived, |pi*10^-200| < 1/2)", () => {
    expect(host.home("round(pi*10^-200)", defaultHomeSettings).result).toMatchObject({ ok: true, display: "0" });
  });

  it("a decision P + 20 makes stands: sign(sin(10^50)) is -1 (source: oracle, mpmath: sin(10^50) = -0.7896…)", () => {
    expect(host.home("sign(sin(10^50))", defaultHomeSettings).result).toMatchObject({ ok: true, display: "-1" });
    expect(host.cas("sign(sin(10^50))", defaultCasSettings).result).toMatchObject({ ok: true, text: "-1" });
  });

  it("an exact == test is decided again too: floor(sin(10^60)*10^12)==830389765219 is true (source: oracle via g38-floor-sin1e60)", () => {
    const input = "((a_,b_)->((d_)->{if(string(exact(d_))!=string(d_)){sto(1,pasinexact);sto(d_,pasdiff)};when(string(exact(d_))!=string(d_),when(pasverdict==0,true,when(pasverdict==1,false,'a_==b_')),when(simplify(d_)==0*d_,true,when(lname(d_)==[] and (type(d_)==integer or type(d_)==rational or max(abs(evalf(d_,30)))>10^-20*max(max(abs(evalf(a_,30))),max(abs(evalf(b_,30))))),false,'a_==b_')))})(a_-b_))(floor(sin(10^60)*10^12),830389765219)";
    expect(host.home(input, defaultHomeSettings).result.display).toBe("true");
    expect(host.cas(input, defaultCasSettings).result.text).toBe("true");
  });

  it("a stored function's body decides too: f(x):=floor(x*10^12) then f(sin(10^60)) is 830389765219 (source: oracle, mpmath at 200 digits)", () => {
    for (const run of [(i: string) => host.home(i, defaultHomeSettings).result.display, (i: string) => host.cas(i, defaultCasSettings).result.text]) {
      run("f(x):=floor(x*10^12)");
      expect(run("f(sin(10^60))")).toBe("830389765219"); // was 933879932404 at P = 40
      host.home("purge(f)", defaultHomeSettings);
    }
  });

  it("a call to a stored function that stores runs once: c:=0, inc(x):={c:=c+1;c}, inc(1) is 1 and c is 1 (source: derived, one increment of 0)", () => {
    const cases: [(i: string) => string, (i: string) => unknown][] = [
      [(i) => host.home(i, defaultHomeSettings).result.display, (i) => host.home(i, defaultHomeSettings).result.facts.warn],
      [(i) => host.cas(i, defaultCasSettings).result.text, (i) => host.cas(i, defaultCasSettings).result.facts.warn],
    ];
    for (const [run, warnOf] of cases) {
      run("c:=0");
      run("inc(x):={c:=c+1;c}");
      expect(run("inc(1)")).toBe("1"); // was 3: decided again at P + 20 and P + 40, each run stored
      expect(run("c")).toBe("1");
      run("c:=0");
      expect(warnOf("inc(1)")).toBeUndefined(); // was ⚠ "decided at limited precision"
      host.home("purge(c,inc)", defaultHomeSettings);
    }
  });

  it("G100: a stored function's kept stores leave out its locals and parameters (source: derived, Giac's tree)", () => {
    host.home("g100l(z):={ local b; b:=normal(im(z)*180/pi); return(exp(re(z))*(cos(b)+i*sin(b))); }", defaultHomeSettings);
    host.home("g100p(x):={ x:=x+1; x; }", defaultHomeSettings);
    host.home("g100f(x):=floor(x*10^12)", defaultHomeSettings);
    for (const f of ["g100l(1)", "g100p(1)", "g100f(1/3)"]) expect(host.home(f, defaultHomeSettings).defs, f).toEqual([]);
    host.home("purge(g100l,g100p,g100f)", defaultHomeSettings);
  });

  it("a float in a non-number keeps the P decision: piecewise(sin(10^50)>0,x,evalf(1/2)*x) is 0.5*x (source: oracle, sin(10^50) = -0.789672493429)", () => {
    const r = host.home("piecewise(sin(10^50)>0,x,evalf(1/2)*x)", defaultHomeSettings).result;
    expect(r.display).toBe("0.5*x");
    expect(host.cas("piecewise(sin(10^50)>0,x,evalf(1/2)*x)", defaultCasSettings).result.text).toBe("0.5*x");
  });

  it("a CAS assignment decides its value and stores the agreed one: a:=floor(sin(10^60)*10^12) (source: oracle, mpmath at 200 digits)", () => {
    expect(host.cas("a:=floor(sin(10^60)*10^12)", defaultCasSettings).result.text).toBe("830389765219"); // was 933879932404
    expect(host.cas("a", defaultCasSettings).result.text).toBe("830389765219");
    host.home("purge(a)", defaultHomeSettings);
  });

  it("an assignment or a store prints its floats at the display digits (source: derived, 1/3 to 12 digits)", () => {
    expect(host.cas("a:=evalf(1/3)*x", defaultCasSettings).result.text).toBe("0.333333333333*x");
    expect(host.home("evalf(1/3)*x=>g", defaultHomeSettings).result.display).toBe("0.333333333333*x");
    host.home("purge(a,g)", defaultHomeSettings);
  });

  it("floatsAtDigits rounds each float of a P text to the display digits, as Giac prints them (source: derived)", async () => {
    const { floatsAtDigits } = await import("./numeric.ts");
    const { notBuiltin } = await import("./names.ts");
    const giac = engineGiac(await loadNodeGiac());
    const third = "0.3333333333333333333333333333333333333333";
    expect(floatsAtDigits(giac, `${third}*x+${third}e20*y-0.9999999999999999999999999999999999999999*z+2`, 12)).toBe(
      "0.333333333333*x+3.33333333333e+19*y-1.0*z+2",
    );
    expect(notBuiltin(giac)("sin")).toBe(false);
  });

  it("G53: a built-in's print is asked once per Giac instance, a keyword's never, a user's name on every call (source: derived, Giac refuses sin:=3)", async () => {
    const { notBuiltin, namePrint } = await import("./names.ts");
    const giac = engineGiac(await loadNodeGiac());
    const asked: string[] = [];
    const counted = fakeGiac((t: string) => (asked.push(t), giac.eval(t)));
    expect(notBuiltin(counted)("sin")).toBe(false);
    expect(notBuiltin(counted)("sin")).toBe(false);
    expect(asked.filter((t) => t === "sin")).toEqual(["sin"]);
    // `if` is a keyword: answered as a built-in, never asked (G223f1: a bare `catch` is a parse error); `return` is not
    // on the list (Giac takes return(x):=x without an error), so it is asked on each call.
    for (const k of ["if", "if", "catch", "return", "return"]) expect(namePrint(counted, k)).toBe(k === "return" ? "return(seq[])" : `'${k}'`);
    expect(asked.filter((t) => t === "if" || t === "catch" || t === "return")).toEqual(["return", "return"]);
    // A user's name may change between calls: it is asked each time, so a later definition is seen.
    expect(notBuiltin(counted)("g53u")).toBe(true);
    giac.eval("g53u(x):={ c53:=x; }");
    expect(notBuiltin(counted)("g53u")).toBe(true);
    expect(asked.filter((t) => t === "g53u")).toEqual(["g53u", "g53u"]);
    // A fresh engine starts with nothing known.
    const other = fakeGiac((t: string) => (asked.push(`other:${t}`), giac.eval(t)));
    expect(notBuiltin(other)("sin")).toBe(false);
    expect(asked.filter((t) => t === "other:sin")).toEqual(["other:sin"]);
    giac.eval("purge(g53k,g53u)");
  });

  it("G53: every KEYWORDS entry refuses a value: k:=3 and k(x):=x are errors and store nothing (source: derived, Giac)", async () => {
    const { KEYWORDS } = await import("./giacPrint.ts");
    const { giac, bridge } = await loadNodeGiac();
    const varsBefore = giac.eval("VARS()");
    const accepted: string[] = [];
    for (const k of KEYWORDS) {
      const print = giac.eval(k);
      for (const cmd of [`${k}:=3`, `${k}(x):=x`]) {
        giac.clearMessages();
        const out = giac.eval(cmd);
        // An error result, or a parse error / reserved-word refusal Giac prints instead of returning one.
        if (!out.startsWith("GIAC_ERROR") && !/syntax error|reserved word|not allowed/.test(giac.messages())) accepted.push(cmd);
      }
      expect(giac.eval(k), k).toBe(print);
    }
    expect(accepted).toEqual([]);
    expect(giac.eval("VARS()")).toBe(varsBefore);
    // The word left out for this reason: Giac reads return(x):=x as return(x:=x), with no error.
    giac.clearMessages();
    const ret = giac.eval("return(x):=x");
    expect(ret.startsWith("GIAC_ERROR") || /syntax error|reserved word|not allowed/.test(giac.messages())).toBe(false);
    expect(KEYWORDS.has("return")).toBe(false);
  });

  it("the Digits setting is back at the display digits after an input: a float in a non-number prints with them", () => {
    host.home("floor(sin(10^50))", defaultHomeSettings);
    expect(host.home("evalf([1/3,x])", defaultHomeSettings).result.display).toBe("[0.333333333333,x]");
    expect(host.cas("evalf([1/3,x])", defaultCasSettings).result.text).toBe("[0.333333333333,x]");
  });
});

describe("G50: complex arguments of the audited functions (pure)", () => {
  it("complexSafe replaces the calls Giac gets wrong on complex arguments, outside strings, and nothing else", async () => {
    const { complexSafe } = await import("./complex.ts");
    // asin, acos and acosh are Giac's own since patch 0005 (G60), tanh since patch 0003 (G75).
    expect(complexSafe("tanh(i)+asin(2*i)-acos (1+i)*atan(x)+acosh(z)", "typed")).toBe("tanh(i)+asin(2*i)-acos (1+i)*pasatan(x)+acosh(z)");
    expect(complexSafe("arcsin(i)+arccos(i)+arctan(i)+atan (i)", "typed")).toBe("arcsin(i)+arccos(i)+pasatan(i)+pasatan (i)");
    // atan2, asinh, atanh, a name ending in the function's name, a string, and our own names stay.
    expect(complexSafe('atan2(1,2)+asinh(i)+atanh(i)+mytanh(i)+"tanh(i)"+pastanh(i)', "typed")).toBe('atan2(1,2)+asinh(i)+atanh(i)+mytanh(i)+"tanh(i)"+pastanh(i)');
  });
  it("shortDigits: a part printed as a double where MPFR digits were asked confirms one digit fewer (source: derived)", async () => {
    const { shortDigits } = await import("./numeric.ts");
    // Giac's complex acos(1+i) at 40 digits printed its real part as a 14-digit double.
    expect(shortDigits("0.90455689430238", 40)).toBe(13);
    expect(shortDigits("-0.27852369714161e-30", 60)).toBe(13);
    // MPFR prints every digit asked for, trailing zeros included.
    expect(shortDigits("0.5000000000000000000000000000000000000000", 40)).toBeUndefined();
    // A rational, a zero and a double asked for as a double are not short.
    expect(shortDigits("1/2", 40)).toBeUndefined();
    expect(shortDigits("0.0", 40)).toBeUndefined();
    expect(shortDigits("0.90455689430238", 14)).toBeUndefined();
    // a short print has its trailing zeros dropped: no cap (round(-2.25,1) printed -2.2 and showed ⚠1 -2)
    expect(shortDigits("-2.2", 40)).toBeUndefined();
    // G47: a short exact value is not cut (round(12.345,2) printed 12.35 and showed ≈ 12.4)
    expect(shortDigits("12.35", 40)).toBeUndefined();
  });
});

describe.skipIf(!giacAvailable())("G50: complex arguments of the audited functions (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = (await nodeHost());
  });
  const home = (input: string, digits = 12) => host.home(input, { ...defaultHomeSettings, digits } satisfies HomeSettings).result;

  it("tanh(i) is i*tan(1) = 1.55740772465*i, not Giac's coth(i) (source: oracle, mpmath tanh(1j))", () => {
    const r = home("tanh(i)");
    expect(r.display).toBe("1.55740772465*i");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })).toEqual({ mark: "≈" });
  });
  it("G75: a typed evalf(tanh(i)) keeps Giac's text, right since patch 0003 (before: coth(i), no exact text) (source: oracle, mpmath tanh(1j))", () => {
    const r = home("evalf(tanh(i))");
    expect(r.display).toBe("1.55740772465*i");
    expect(r.exact).toMatch(/^1\.5574077246549022305069748/);
  });
  it("inside a larger expression: 2*tanh(i)+atan(2*i) (source: oracle, mpmath 2*tanh(1j)+atan(2j))", () => {
    expect(home("2*tanh(i)+atan(2*i)").display).toBe("1.57079632679+3.66412159364*i");
  });
  it("acosh(1/10+5*i) at 30 digits: Giac's symbolic re() of its ln form runs out of time, the value's evalf is read (source: oracle, mpmath acosh)", () => {
    const r = home("acosh(1/10+5*i)", 30);
    expect(r.display).toBe("2.31262688170937054957327206807+1.55118708206189191252710439312*i");
    expect(r.facts.warn).toBeUndefined();
  });
  it("a list argument of a complex tanh: no rounding real part (G75: patch 0003's sinh/sin form) (source: oracle, mpmath tanh(1j), tanh(2j))", () => {
    expect(home("evalf(tanh([i,2*i]))").display).toBe("[1.55740772465*i,-2.18503986326*i]");
  });
  it("fix round 1: a list argument of acos at 30 digits gets MPFR digits (source: oracle, mpmath acos(1+1j), acos(2j))", () => {
    const r = home("evalf(acos([1+i,2*i]))", 30);
    expect(r.display).toBe("[0.904556894302381364127316795662-1.06127506190503565203301891621*i,1.57079632679489661923132169164-1.44363547517881034249327674027*i]");
    expect(r.items?.map((x) => markOf(precisionFacts(x), { format: "STD", digits: 30 }))).toEqual([{ mark: "≈" }, { mark: "≈" }]);
  });
  it("G46: in DEG a complex value of tanh goes through our definition as in RAD (source: oracle, mpmath tanh(1j) = 1.55740772465j)", () => {
    // Before G46 Giac ran in DEG, nothing was replaced, and the value was not audited (⚠, naming tanh).
    const r = host.home("evalf(tanh(i))", { ...defaultHomeSettings, angle: "deg" }).result;
    expect(r.display).toBe("1.55740772465*i");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })?.mark).toBe("≈");
    expect(r.facts.warn).toBeUndefined();
    // A real value in DEG stays audited.
    expect(host.home("evalf(tanh(1))", { ...defaultHomeSettings, angle: "deg" }).result.facts.warn).toBeUndefined();
  });
  it("G50f1: CAS w:=tanh(i) stores Giac's exact tanh(i); evalf(w) reads it through our definitions (source: oracle, mpmath tanh(1j))", async () => {
    const own = (await nodeHost());
    own.cas("w:=tanh(i)", defaultCasSettings);
    const r = own.cas("evalf(w)", defaultCasSettings).result;
    // Showed -0.642092615934*i (Giac's coth(i)) with 38 confirmed digits and no warning.
    expect(r.text).toBe("1.55740772465*i");
    expect(markOf(precisionFacts(r.numeric!), { format: "STD", digits: 12 })).toEqual({ mark: "≈" });
  });
  it("G50f1: Home approx of a CAS-stored name, alone and in a sum (source: oracle, mpmath tanh(1j))", async () => {
    const own = (await nodeHost());
    own.cas("w:=tanh(i)", defaultCasSettings);
    const r = own.home("approx(w)", defaultHomeSettings).result;
    expect(r.display).toBe("1.55740772465*i");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })).toEqual({ mark: "≈" });
    // G75: Giac's own printed float is right since patch 0003 and is the copied text (before: coth, not kept).
    expect(r.exact).toMatch(/^1\.5574077246549022305069748/);
    expect(own.home("evalf(w)+1", defaultHomeSettings).result.display).toBe("1+1.55740772465*i");
  });
  it("G50f1: a stored function whose body calls tanh is read through our definitions too, still unaudited (source: oracle, mpmath tanh(1j))", async () => {
    const own = (await nodeHost());
    own.cas("f(x):=tanh(x)", defaultCasSettings);
    const r = own.cas("evalf(f(i))", defaultCasSettings).result;
    // Showed ⚠ -0.6*i: the one digit shown was Giac's coth(i).
    expect(r.text).toBe("1.55740772465*i");
    expect(r.numeric?.facts.warn).toBe("unaudited");
  });
  it("G46: in DEG a name holding tanh(i) is read through our definitions as in RAD (source: oracle, mpmath tanh(1j))", async () => {
    const own = (await nodeHost());
    const deg = { ...defaultCasSettings, angle: "deg" as const };
    own.cas("w:=tanh(i)", deg);
    const r = own.cas("evalf(w)", deg).result;
    expect(r.text).toBe("1.55740772465*i");
    expect(r.numeric?.facts.warn).toBeUndefined();
  });
  it("G50f1, G75: a CAS assignment runs once; a name it reads holding tanh(i) is Giac's own tanh, right and not named (source: oracle, mpmath tanh(1j))", async () => {
    const own = (await nodeHost());
    own.cas("w:=tanh(i)", defaultCasSettings);
    const r = own.cas("v:=evalf(w)", defaultCasSettings).result;
    // Before patch 0003 Giac's tanh was coth here, so the value was unaudited, naming tanh (G50f1).
    expect(r.text).toBe("1.55740772465*i");
    expect(r.numeric?.facts.why?.unaudited ?? []).not.toContain("tanh");
    const t = own.cas("u:=evalf(tanh(i))", defaultCasSettings).result;
    expect(t.text).toBe("1.55740772465*i");
    expect(t.numeric?.facts.why?.unaudited ?? []).not.toContain("tanh");
  });
  it("G50f1: a function's parameter is not the stored name of the same name (source: derived)", async () => {
    const { complexReads, purgeReads } = await import("./complex.ts");
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    const own = new EngineHost(L.giac, L.bridge);
    own.cas("x:=tanh(i)", defaultCasSettings);
    own.cas("f(x):=x*i", defaultCasSettings);
    own.cas("g:=(y)->{local x; x:=y; x*i}", defaultCasSettings);
    for (const input of ["evalf(f(1))", "evalf(g(1))"]) {
      const r = complexReads(giac, input);
      purgeReads(giac, r.copies);
      // Read the global x (tanh(i)) for f's parameter and named tanh as hidden.
      expect(r.hidden).toEqual([]);
    }
    const v = own.cas("evalf(f(1))", defaultCasSettings).result;
    expect(v.numeric?.facts.why?.unaudited ?? []).not.toContain("tanh");
  });
  it("G56: what a stored body reads is copied all the way down; a run-once input names atan (source: derived)", async () => {
    const { complexReads, purgeReads } = await import("./complex.ts");
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    const own = new EngineHost(L.giac, L.bridge);
    // G135: w holds an atan off the cut (patch 0019 stores atan(2*i) as pi/2+i*ln(3)/2, with no atan left to copy).
    own.cas("w:=atan(1+2*i)", defaultCasSettings);
    own.cas("f(x):=atan(x)", defaultCasSettings);
    own.cas("g(x):=f(x)+w", defaultCasSettings);
    const r = complexReads(giac, "evalf(g(2*i))");
    purgeReads(giac, r.copies);
    // g, f and w each get a copy (g's own text calls no atan), and nothing is hidden.
    expect(r.copies.length).toBe(3);
    expect(r.hidden).toEqual([]);
    expect(r.text).not.toContain("g(");
    expect(complexReads(giac, "evalf(g(2*i))", false)).toEqual({ text: "evalf(g(2*i))", copies: [], hidden: ["atan"] });
  });
  it("G105f2: a stored program whose string ends in \\ is read with Giac's print quoting: its atan is found, and its copy is refused, so the value is unaudited (source: derived)", async () => {
    const { complexReads, purgeReads } = await import("./complex.ts");
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    const own = new EngineHost(L.giac, L.bridge);
    // Defined in Giac directly (as a log replay does): the CAS entry of this text ends in a syntax error (Not done).
    L.giac.eval('f(x):={local s; s:="C:\\\\"; atan(2*i*x)}');
    expect(L.giac.eval("f")).toContain('"C:\\"');
    // The typed skip read \" as an escaped quote and hid atan: no copy, nothing hidden, Giac's atan shown as audited.
    const r = complexReads(giac, "evalf(f(1))");
    purgeReads(giac, r.copies);
    expect(r.hidden).toEqual(["atan"]);
    expect(r.text).toBe("evalf(f(1))");
    const v = own.cas("evalf(f(1))", defaultCasSettings).result;
    expect(v.numeric?.facts.warn).toBe("unaudited");
    // a program without the \ gets its copy (G56), and is our principal atan(2*i), as typed directly
    L.giac.eval('h(x):={local s; s:="C:"; atan(2*i*x)}');
    const direct = own.cas("evalf(atan(2*i))", defaultCasSettings).result.text;
    expect(own.cas("evalf(h(1))", defaultCasSettings).result.text).toBe(direct);
  });
  it("G105f1: a stored program is read as Giac prints it: a string ending in \\ before floor still rests on a decision (source: derived)", async () => {
    const { decidingStored } = await import("./decisions.ts");
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    L.giac.eval('fd(x):={local s; s:="C:\\\\"; floor(x*10^12)}');
    expect(L.giac.eval("fd")).toContain('"C:\\"');
    expect(decidingStored(giac)("fd")).toBe(true);
    L.giac.eval("purge(fd)");
  });
  it("G56f1: a refused copy keeps the input's own names and hides the replaced function (source: derived)", async () => {
    const { complexReads, purgeReads } = await import("./complex.ts");
    const L = await loadNodeGiac();
    const real = engineGiac(L);
    const giac = { ...real, eval: (c: string) => (/^pasxn0:=/.test(c) ? "GIAC_ERROR: refused" : real.eval(c)) } as typeof real;
    const own = new EngineHost(L.giac, L.bridge);
    own.cas("w:=atan(2*i)", defaultCasSettings);
    own.cas("f(x):=atan(x)", defaultCasSettings);
    own.cas("g(x):=f(x)+w", defaultCasSettings);
    const r = complexReads(giac, "evalf(g(2*i))");
    purgeReads(real, r.copies);
    expect(r.text).toBe("evalf(g(2*i))");
    expect(r.text).not.toMatch(/pasxn/);
    expect(r.hidden).toContain("atan");
  });
  it("our definitions load on first use, not at engine start (start-up budget)", async () => {
    const { giac, bridge } = await loadNodeGiac();
    const fresh = new EngineHost(giac, bridge);
    expect(giac.eval("pasatan")).toBe("pasatan");
    fresh.home("atan(1+i)", defaultHomeSettings);
    expect(giac.eval("pasatan")).not.toBe("pasatan");
  });
});
