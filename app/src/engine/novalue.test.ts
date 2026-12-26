// SPDX-License-Identifier: GPL-3.0-or-later
// G78 (backlog F50, F51): no number through a division by zero, no Giac text for a lost answer. Expected refusals are
// derived (r16 F7, F8; decisions.md "F50, F51"); the kept values are home.yaml cases (g78-keep-*).
import { engineGiac, type EngineGiac } from "./nodeGiac.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost, type GiacApi } from "./host.ts";
import type { GiacBridge } from "./bridge.ts";
import { defaultHomeSettings, homeEval } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { rewriteAngles } from "./angles.ts";
import { toExactLiterals } from "./exactLiterals.ts";
import type { Giac } from "./numeric.ts";
import { approxRange, climbLevels, CLIMB_TOP, finiteLevel, floatNoValue, hasSource, lostNumber, overflowAt, powerAtTop, powerPastRange, throughInfinity, underflow, WALK_BUDGET_MS, zeroElements } from "./novalue.ts";

describe.skipIf(!giacAvailable())("G78 on the real engine", () => {
  let host: EngineHost;
  let giac: EngineGiac;
  let bridge: GiacBridge;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    ({ bridge } = L);
    giac = engineGiac(L);
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string, angle: "rad" | "deg" = "rad") => host.home(rewriteAngles(input, "typed"), { ...defaultHomeSettings, angle, budgetSteps: 20 * defaultHomeSettings.budgetSteps }).result;

  it("refuses a value through a division by zero, in RAD and DEG", () => {
    for (const angle of ["rad", "deg"] as const)
      for (const input of ["1/(1/0)", "exp(ln(0))", "exp(ln(0*2))", "sqrt(5)/asinh(10)/(sin(factorial(5))*(3/0))", "[1/(1/0),2]", "1/0-1/0"])
        expect(home(input, angle), `${input} ${angle}`).toMatchObject({ ok: false, error: "divisionByZero", display: "Division by zero" });
  });
  it("refuses Giac's text, an overflow or undef where a number was asked for", () => {
    expect(home("sinh((6.02e3)^3)")).toMatchObject({ ok: false, error: "overflow" });
    // max and min of a non-real value: Giac keeps the text (asin(acos(pi*pi)) and the like were here until patch 0005,
    // G60, gave asin and acos of an MPFR real outside [-1,1] their values).
    for (const input of ["max(asin(pi),1)", "min(2*i,1)", "max(sqrt(-2),1)"])
      expect(home(input), input).toMatchObject({ ok: false, error: "noValue", display: "No value found" });
    // At Home's own budget the exact path times out; the float path has the value since patch 0005 (mpmath
    // 1.312341649951242985…-0.328386275332011804…*i; it gave undef before).
    const r = host.home("sqrt(asinh(asin(3.7)))", defaultHomeSettings).result;
    expect(r).toMatchObject({ ok: true, display: "1.31234164995-0.328386275332*i", path: "float-timeout" });
  });
  it("refuses Giac's text with no free name even when its evalf is finite; a float result is never refused (F50, Opus pass 45)", () => {
    const never = () => false;
    try {
      // Giac keeps asin(acos(pi*pi)) as text of type expression: refused "noValue" (decisions.md "F50, F51").
      const text = giac.eval("pasT:=asin(acos(pi*pi))");
      expect(text.replace(/\s/g, "")).toBe("asin(acos(pi*pi))");
      expect(lostNumber(giac, "pasT", "asin(acos(pi*pi))", text, never, 1, never)).toBe("noValue");
      // Its evalf is finite since patch 0005 (G60), and the stand-in below keeps it so: as text it is refused all the
      // same; only an infinite evalf changes the reason, to "overflow".
      const finite = { ...giac, eval: (t: string): string => (t.startsWith("evalf(") ? "1.5-0.5*i" : giac.eval(t)) };
      expect(lostNumber(finite, "pasT", "asin(acos(pi*pi))", text, never, 1, never)).toBe("noValue");
      // Guard: a float result whose check failed (Giac's float, of type real or complex, not expression) is not refused.
      for (const f of ["evalf(asin(3.7))", "evalf(sin(10^50))"]) {
        const out = giac.eval(`pasF:=${f}`);
        expect(giac.eval("type(pasF)").trim(), f).not.toBe("expression");
        expect(lostNumber(finite, "pasF", f, out, never, 1, never), f).toBeNull();
      }
    } finally {
      giac.eval("purge(pasT)");
      giac.eval("purge(pasF)");
    }
  });
  it("refuses an underflow with its reason, in RAD and DEG, a list and a matrix too (G84, F60)", () => {
    // mpmath: exp(-10^30) = 10^(-4.34E29); exp(cosh(asin(π)·180/π)) has |exp| = 10^(-2.63E38) (home.yaml g84-*).
    for (const input of ["exp(-10^30)", "exp(-10^400)", "[exp(-10^30),1]", "[[1,exp(-10^30)],[2,3]]"])
      expect(home(input), input).toMatchObject({ ok: false, error: "underflow", display: "Underflow: the number is too small" });
    for (const digits of [12, 30]) {
      const r = host.home(rewriteAngles("exp(cosh(asin(pi)))", "typed"), { ...defaultHomeSettings, angle: "deg", digits, workDigits: Math.max(30, digits + 10) }).result;
      expect(r, `deg ${digits}`).toMatchObject({ ok: false, error: "underflow" });
    }
    // Guards: MPFR holds exp(-1000); an exact 0; a 0 Giac cannot prove reads as noise, not as MPFR's 0, and stays ⚠ 0.
    expect(home("exp(-1000)")).toMatchObject({ ok: true, display: "5.07595889755E-435" });
    for (const input of ["sin(pi)", "0*exp(-10^30)"]) expect(home(input), input).toMatchObject({ ok: true, display: "0", facts: { exact: true } });
    expect(home("exp(-10^30)*exp(10^30)")).toMatchObject({ ok: true, display: "1" });
    expect(home("cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)-1/2")).toMatchObject({ ok: true, display: "0", facts: { warn: "unchecked" } });
    // G154 (F139): asin(i*y) and asinh(i*y), |y| <= 1, are purely imaginary, so these real parts are exactly 0; since patch
    // 0023 Giac gives MPFR's 0 for them at every precision and normal does not prove it. Giac states no size for them, so
    // they are an exact 0 Giac cannot prove (⚠ 0), not an underflow.
    for (const input of ["re(asin(i/10))", "re(asinh(i/5))", "re(asin(i))"])
      for (const digits of [12, 30])
        expect(host.home(input, { ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) }).result, `${input} ${digits}`).toMatchObject({ ok: true, display: "0", facts: { warn: "unchecked" } });
    // G126: exp(10^-70)-1 is 0 at P and P+20, its value 1.0000…E-70 (derived: x+x^2/2+…) from P+40 on, so the steps go on.
    expect(home("exp(10^-70)-1")).toMatchObject({ ok: true, display: "1E-70", facts: { exact: false, reliableDigits: 40 } });
    expect(home("exp(10^-70)-1").facts).not.toHaveProperty("warn");
  });
  it("decides an underflow on Giac's exact answer: an element Giac's simplify proves 0 is no underflow (G84)", () => {
    try {
      // ln(2)+ln(3)-ln(6) is 0 and evaluates to MPFR's exact 0 at 40 digits, but has noise at 1000; exp(10^-70)-1 is
      // 1E-70 (a cancellation, 0 at 40 digits); exp(-10^30) is 0 at any precision.
      giac.eval("pasU:=[ln(2)+ln(3)-ln(6),exp(-10^30),exp(10^-70)-1,0,re(asin(i/10)),exp(-10^30)*sin(1)]");
      const zero = { re: { neg: false, digits: "", exp: 0, sticky: false }, im: { neg: false, digits: "", exp: 0, sticky: false } };
      const facts = [0, 1].map(() => ({ value: zero, exact: false, reliableDigits: 40, big: false }));
      expect(zeroElements("pasU", facts, { kind: "list", n: 2 })).toEqual(["pasU[0]", "pasU[1]"]);
      expect(underflow(giac, ["pasU[0]"], 40)).toBe(false);
      expect(underflow(giac, ["pasU[1]"], 40)).toBe(true);
      expect(underflow(giac, ["pasU[2]"], 40)).toBe(false);
      // G154: MPFR's 0 at every precision with no size Giac can state is an exact 0 it cannot prove; exp(-10^30)*sin(1)
      // has one (-10^30+ln(sin(1)), through lnexpand).
      expect(underflow(giac, ["pasU[4]"], 40)).toBe(false);
      expect(underflow(giac, ["pasU[5]"], 40)).toBe(true);
      // A double's 0: Giac's exact 0 is no underflow, exp(-10^30) is.
      expect(underflow(giac, ["pasU[3]"], null)).toBe(false);
      expect(underflow(giac, ["pasU[1]"], null)).toBe(true);
      // An exact rational element is never looked at.
      expect(zeroElements("pasU", [{ ...facts[0]!, exact: true }], { kind: "scalar" })).toEqual([]);
    } finally {
      giac.eval("purge(pasU)");
    }
  });
  it("refuses an overflow MPFR finds where a double finds a finite number (G123, F123)", () => {
    // About 10^(4.34294481903E34) (mpmath); the double's ln(a/b) cancels to 0, so it showed ⚠ 1.
    for (const digits of [12, 30])
      expect(host.home("1.000000000000001^(10^50)", { ...defaultHomeSettings, digits }).result, `${digits}`).toMatchObject({ ok: false, error: "overflow" });
    giac.eval("pasov:=exp(10^50*ln(1000000000000001/1000000000000000))");
    expect(overflowAt(giac, "pasov", giac.eval("pasov"), 40)).toBe(true);
    // G123f2: a complex overflow (Giac's +infinity*i) is one too, at 12 and 30 digits through Home (2+i*… was refused
    // on phase-1 already, by another path: a guard); overflowAt takes an infinite part.
    for (const input of ["i*1.000000000000001^(10^50)", "2+i*1.000000000000001^(10^50)"])
      for (const digits of [12, 30])
        expect(host.home(input, { ...defaultHomeSettings, digits }).result, `${input} ${digits}`).toMatchObject({ ok: false, error: "overflow" });
    giac.eval("pasov:=2+i*exp(10^50*ln(1000000000000001/1000000000000000))");
    expect(overflowAt(giac, "pasov", giac.eval("pasov"), 40)).toBe(true);
    giac.eval("pasov:=exp(10^15*ln(1000000000000001/1000000000000000))");
    expect(overflowAt(giac, "pasov", giac.eval("pasov"), 40)).toBe(false);
    // An infinity the answer is (a limit) is no overflow.
    expect(overflowAt(giac, "infinity", "+infinity", 40)).toBe(false);
    // A geometry object is no number: asked without drawing it (an evalf of it alone threw "window is not defined").
    for (const g of ["point(1,0.5)", "segment(i,1+i)", "LineHorz(-1)"]) {
      expect(host.home(g, defaultHomeSettings).result.error, g).not.toBe("engine");
      giac.eval(`pasov:=${g};1`);
      expect(() => overflowAt(giac, "pasov", "pnt", 40), g).not.toThrow();
    }
    giac.eval("purge(pasov);1");
  });
  it("calls an infinity at P an overflow only when every level of the climb is infinite (G358, be-4)", () => {
    // Oracle values (mpmath at 200 digits, home.yaml g358-*): 1-tanh(50) = 2/(e^100+1) is 7.4E-44, 0 at P = 40;
    // 1-tanh(100), 2.8E-87, is 0 at P, P + 20 and P + 40.
    const rows: [string, string][] = [
      ["1/(1-tanh(50))", "1.34405857091E43"],
      ["ln(1-tanh(50))", "-99.3068528194"],
      ["ln((tanh(50)-1)^2)", "-198.613705639"],
      ["ln((tanh(100)-1)^2)", "-398.613705639"],
      ["ln(abs(tanh(100)-1))", "-199.306852819"],
      ["[ln(1-tanh(50)),1]", "[-99.3068528194,1]"],
    ];
    for (const [input, display] of rows) expect(home(input), input).toMatchObject({ ok: true, display });
    const level = (e: string, P = 40): ReturnType<typeof finiteLevel> => {
      giac.eval(`pasov:=${e}`);
      return finiteLevel(giac, "pasov", giac.eval("pasov"), P, () => false);
    };
    try {
      expect(level("1/(1-tanh(50))")).toBe(60);
      expect(level("ln(1-tanh(100))")).toBe(120);
      // At 30 digits P is 40 too; a larger P starts higher.
      expect(level("1/(1-tanh(50))", 60)).toBe(null);
      // A true overflow is infinite at every level up to MAX_EVAL_DIGITS (G123).
      expect(level("exp(10^50*ln(1000000000000001/1000000000000000))")).toBe("overflow");
      expect(level("exp(10^20)")).toBe("overflow");
      // Not infinite at P: nothing to climb (a value, and a typed infinity).
      expect(level("tanh(100)-1")).toBe(null);
      expect(finiteLevel(giac, "infinity", "+infinity", 40, () => false)).toBe(null);
      // G404: the climb's last level is CLIMB_TOP (980 digits), past P + 640: 1-tanh(800) = 2/(e^1600+1), 10^-694.9, and
      // 1-tanh(1000), 10^-868.7, are 0 at every doubling level (680 digits at most); they showed Overflow.
      expect(climbLevels(40)).toEqual([60, 80, 120, 200, 360, 680, CLIMB_TOP]);
      expect(CLIMB_TOP).toBe(980);
      expect(level("ln(1-tanh(800))")).toBe(CLIMB_TOP);
      expect(level("1/(1-tanh(1000))")).toBe(CLIMB_TOP);
      expect(level("1/(1-tanh(300))")).toBe(360);
      // G404: infinite at every level, with a size within MPFR's range ((e^10000+1)/2, 10^4342.6): past the climb's
      // reach, no overflow; a size Giac cannot state stays an overflow (sinh(218167208000), 10^(9.5E10)).
      expect(level("1/(1-tanh(5000))")).toBe("pastReach");
      expect(level("sinh(218167208000)")).toBe("overflow");
      // The clock stops the climb: a time-out, not an overflow.
      giac.eval("pasov:=exp(10^20)");
      expect(finiteLevel(giac, "pasov", giac.eval("pasov"), 40, () => true)).toBe("timeout");
    } finally {
      giac.eval("purge(pasov);1");
    }
  });
  it("refuses a power past MPFR's range by its size, before Giac's normal recursed (G187, F122)", () => {
    // The parser's text of the sweep rows; sizes 10^(-1.96E299) (RAD), 10^(-1.95E300) (DEG), 10^(-1.95E500) (mpmath).
    const typedRows: [string, "rad" | "deg"][] = [
      ["(atan(ln(-pi)+9007199254740993)/pasdeg)^(sin(pasdeg*1e-300)-(1e300))", "rad"],
      ["(atan(ln(-pi)+9007199254740993)/pasdeg)^(sin(pasdeg*1e-300)-(1e300))", "deg"],
      ["(90+10^(-6))^(((1-10^(-218))^(3*10^218))-sqrt(1e1000))", "rad"],
    ];
    for (const [input, angle] of typedRows)
      expect(host.home(input, { ...defaultHomeSettings, angle }).result, `${input} ${angle}`).toMatchObject({ ok: false, error: "underflow" });
    // G187 fix round 2: a base or exponent that cancels exactly. Giac keeps the power (the exponent is no integer); at P the
    // base's ln (or the exponent) is a unit of the last place, a size of about ±10^360, and at P+20 it is 0 (or log10 of
    // 2^sqrt(2)): the size is no claim, so it refuses nothing and the checks after it decide. Values (derived): 1^x = 1,
    // and 2^(0+sqrt(2)) = 2^sqrt(2) = 2.66514414269022518865…
    const cancelling: [string, string][] = [
      ["(sin(1)^2+cos(1)^2)^(10^400+sqrt(2))", "1"],
      ["2^(10^400*(sin(1)^2+cos(1)^2-1)+sqrt(2))", "2.66514414269"],
    ];
    for (const [input, shown] of cancelling) {
      expect(powerPastRange(giac, "pasov", giac.value(`pasov:=${input}`, [], true).tree, 40), input).toBeNull();
      expect(host.home(input, defaultHomeSettings).result, input).toMatchObject({ ok: true, display: shown });
    }
    // The size by the modulus of a complex base; a power inside the range and a free name decide nothing.
    // |atan(2+i)| = 1.19 (mpmath), so 10^(7.58E398) and 10^(-7.58E398); Giac keeps the power (an integer exponent
    // becomes exp(n*ln(b)), G123's path)
    const treeOf = (t: string) => giac.value(`pasov:=${t}`, [], true).tree;
    for (const [e, why] of [["10^400+sqrt(2)", "overflow"], ["-10^400+sqrt(2)", "underflow"]]) {
      expect(powerPastRange(giac, "pasov", treeOf(`atan(2+i)^(${e})`), 40), e).toBe(why);
      expect(host.home(`atan(2+i)^(${e})`, defaultHomeSettings).result.error, e).toBe(why);
    }
    // 10^(-323228249.0), inside the range (about 10^(-323228496.3))
    expect(powerPastRange(giac, "pasov", treeOf("(1/2)^(1073741000+sqrt(2))"), 40)).toBeNull();
    expect(powerPastRange(giac, "pasov", treeOf("x^(10^400+sqrt(2))"), 40)).toBeNull();
    // A power at the top of the value by its tree (bridge-3), not by its print: a sum, product, negation, call or list
    // holding the past-range power is not one (and decides nothing)
    expect(powerAtTop(treeOf("(a+b)^(c-d)"))).toBe(true);
    expect(powerAtTop(treeOf("2^(-sqrt(3))"))).toBe(true);
    for (const t of ["-a^b", "a^b+1", "2*a^b", "f(a^b)", "[a^b,1]", "a", "7"]) expect(powerAtTop(treeOf(t)), t).toBe(false);
    for (const t of ["atan(2+i)^(10^400+sqrt(2))+1", "3*atan(2+i)^(10^400+sqrt(2))"]) expect(powerPastRange(giac, "pasov", treeOf(t), 40), t).toBeNull();
    expect(powerAtTop(null)).toBe(false);
    giac.eval("purge(pasov);1");
  });

  it("refuses an infinite definite integral in Home; the CAS view keeps Giac's +infinity", () => {
    expect(home("int(1/x^2,x,-1,1)")).toMatchObject({ ok: false, error: "integralDiverges" });
    expect(host.cas("int(1/x^2,x,-1,1)", defaultCasSettings).result).toMatchObject({ ok: true, text: "+infinity" });
  });
  it("keeps an infinity typed as such, a branch not taken and a free name; 0/0 is refused (G168)", () => {
    expect(home("limit(1/x^2,x,0)")).toMatchObject({ ok: true, display: "+infinity" });
    expect(home("1/0")).toMatchObject({ ok: true, display: "infinity" });
    expect(home("int(exp(-x),x,0,inf)")).toMatchObject({ ok: true, display: "1" });
    expect(home("atan(inf)")).toMatchObject({ ok: true, display: "1.57079632679" });
    expect(home("piecewise(0>0,1/0,5)")).toMatchObject({ ok: true, display: "5" });
    expect(home("x+1/x")).toMatchObject({ ok: true });
    expect(home("0/0")).toMatchObject({ ok: false, display: "Division by zero", error: "divisionByZero" });
    expect(home("sin(x)/x")).toMatchObject({ ok: true });
  });
  it("G168 (F93, F109): refuses undef and the call back, and stores nothing; a stored empty call and a free name stay", () => {
    const cas = (input: string) => host.cas(input, defaultCasSettings).result;
    expect(cas("g168b:=1")).toMatchObject({ ok: true, text: "1" });
    // refused store: the earlier value stays, and a new name keeps nothing (as a non-square power's, G171)
    expect(cas("g168b:=0/0")).toMatchObject({ ok: false, error: "divisionByZero", text: "Division by zero" });
    expect(cas("g168b")).toMatchObject({ ok: true, text: "1" });
    expect(cas("g168c:=inf-inf")).toMatchObject({ ok: false, error: "noValue" });
    expect(cas("g168c")).toMatchObject({ ok: true, text: "g168c" });
    expect(cas("g168d:=binomial_icdf(4,0.5,3)")).toMatchObject({ ok: false, error: "noValue" });
    expect(cas("g168d")).toMatchObject({ ok: true, text: "g168d" });
    expect(cas("g168e():=2")).toMatchObject({ ok: true });
    expect(cas("g168e()")).toMatchObject({ ok: true, text: "2" });
    expect(cas("g168f()")).toMatchObject({ ok: false, error: "unknownFunction", text: "Unknown function" });
    expect(home("g168g()")).toMatchObject({ ok: false, error: "unknownFunction", display: "Unknown function" });
    expect(home("g168g")).toMatchObject({ ok: true, display: "g168g" });
    expect(home("list[undef,2]")).toMatchObject({ ok: false, error: "noValue" });
    expect(home("[1,[inf-inf]]")).toMatchObject({ ok: false, error: "noValue" });
    expect(home("[1,\"undef\"]")).toMatchObject({ ok: true });
    // no MPFR value at the setting's or P's digits is no lost number: asked at a double's (g111-cas-gammad-cdf-2bounds)
    expect(host.cas("BesselJ(1,2)", { ...defaultCasSettings, digits: 30 }).result).toMatchObject({ ok: true, text: "BesselJ(1,2)" });
    expect(cas("evalf(gammad_cdf(2,3,-2,1))")).toMatchObject({ ok: true });
    expect(host.cas("binomial_icdf(4,0.5,3)", { ...defaultCasSettings, digits: 30 }).result).toMatchObject({ ok: false, error: "noValue" });
    // an exact form whose evalf is an infinity stays, and an interval
    expect(cas("seq(0.3,-2)")).toMatchObject({ ok: false, error: "noValue" });
    // G168 fix round 1: a form Giac rewrote is no call back, though its evalf fails past the numeric range (a product on top)
    expect(cas("acos(9007199254740993^9007199254740993)*asin(2)")).toMatchObject({ ok: true });
    expect(cas("exp(10^30)")).toMatchObject({ ok: true });
    expect(cas("1..3")).toMatchObject({ ok: true });
  });
  it("G320: CAS refuses a number through an infinity as Home, and stores nothing; a free name keeps Giac's algebra", () => {
    const cas = (input: string) => host.cas(input, defaultCasSettings).result;
    for (const input of ["1/(1/0)", "exp(ln(0))", "[1/(1/0),2]", "evalf(1/(1/0))"]) {
      expect(cas(input), input).toMatchObject({ ok: false, error: "divisionByZero", text: "Division by zero" });
      expect(home(input), input).toMatchObject({ ok: false, error: "divisionByZero" });
    }
    // a refused store: the earlier value stays, and a new name keeps nothing
    expect(cas("g320b:=5")).toMatchObject({ ok: true, text: "5" });
    expect(cas("g320b:=1/(1/0)")).toMatchObject({ ok: false, error: "divisionByZero" });
    expect(cas("g320b")).toMatchObject({ ok: true, text: "5" });
    expect(cas("g320c:=exp(ln(0))")).toMatchObject({ ok: false, error: "divisionByZero" });
    expect(cas("g320c")).toMatchObject({ ok: true, text: "g320c" });
    expect(cas("exp(ln(x))")).toMatchObject({ ok: true, text: "x" });
    expect(cas("exp(ln(0))+x")).toMatchObject({ ok: true, text: "x" });
    expect(cas("limit(1/(1/x),x,0)")).toMatchObject({ ok: true, text: "0" });
    expect(cas("1/0")).toMatchObject({ ok: true, text: "infinity" });
    expect(cas("1/(1/2)")).toMatchObject({ ok: true, text: "2" });
  });
  it("G910 (F584): refuses a division by a computed zero in brackets and a computed negative power of 0, Home and CAS", () => {
    const inputs = [
      "(tanh(12)/(5-5))^(0-(pi*0.1))", "1/(1/(3-3))", "(1/(5-5))^(0-(pi*0.1))", "1/(1/(2*0))", "1/(1/(3-3)^2)",
      "exp(-(1/(4-4))^2)", "1/(1+0^(0-1))", "exp(-(3-3)^(0-2))", "2/(1/(7-7))+3",
    ];
    for (const input of inputs) {
      for (const angle of ["rad", "deg"] as const) expect(home(input, angle), `${input} ${angle}`).toMatchObject({ ok: false, error: "divisionByZero", display: "Division by zero" });
      expect(host.cas(input, defaultCasSettings).result, `cas ${input}`).toMatchObject({ ok: false, error: "divisionByZero", text: "Division by zero" });
    }
    // controls: a non-zero denominator in brackets, and powers with a computed or fractional exponent, keep their values
    const kept: [string, string][] = [["1/(1/2)", "2"], ["12/(5)", "2.4"], ["1/(2^3)", "0.125"], ["1/(1/(5-3))", "2"], ["2^(0-1)", "0.5"], ["4^(1/2)", "2"], ["0^(3-1)", "0"]];
    for (const [input, display] of kept) expect(home(input), input).toMatchObject({ ok: true, display, facts: { exact: true } });
  });
  // G815 (F145): lostCas asked evalf of a periodic call of an angle past the cap, MPFR's deaf reduction: 7.9 s
  it("G815: CAS answers cos(e^(10!)) as Giac's text at once; a lost number still gets its note", () => {
    const t0 = performance.now();
    expect(host.cas("cos(exp(factorial(10)))", defaultCasSettings).result).toMatchObject({ ok: true, text: "cos(exp(3628800))" });
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(host.cas("binomial_icdf(4,0.5,3)", defaultCasSettings).result).toMatchObject({ ok: false, error: "noValue" });
    // guard: an angle under the cap still has its evalf asked (a number: it stays)
    expect(host.cas("cos(exp(60))", defaultCasSettings).result).toMatchObject({ ok: true, text: "cos(exp(60))" });
  });
  // G815 fix round 2: Giac's abs decided the sign of cos(e^(10!)), a guess, deaf for 8 s at P and at P + 20 (16 s)
  it("G815: CAS holds abs over an angle past the cap as Giac's call, at once; under the cap abs is decided", () => {
    for (const s of [defaultCasSettings, { ...defaultCasSettings, digits: 30 }, { ...defaultCasSettings, angle: "deg" as const }]) {
      const t0 = performance.now();
      expect(host.cas(rewriteAngles("abs(cos(exp(factorial(10))))", "typed"), s).result).toMatchObject({ ok: true, text: "abs(cos(exp(3628800)))" });
      expect(performance.now() - t0).toBeLessThan(1000);
    }
    // guards: cos(e^60) = -0.38, so abs is -cos(e^60); a literal past the cap stays G156's refusal
    expect(host.cas("abs(cos(exp(60)))", defaultCasSettings).result).toMatchObject({ ok: true, text: "-cos(exp(60))" });
    expect(host.cas("abs(sin(10^2000))", defaultCasSettings).result).toMatchObject({ ok: false, error: "undecided" });
  });
  it("G168f1: a Num cell keeps Giac's undef (it shows NaN, G2 items 19, 22); Home, without the parameter, refuses it", () => {
    const cell = (f: string, x: string) => host.table({ fns: [f], xs: [x] }, defaultHomeSettings)[0]![0]!;
    expect(cell("sin(x)/x", "0")).toMatchObject({ ok: true, display: "undef", path: "exact" });
    expect(home("subst((sin(x)/x),x=(0))")).toMatchObject({ ok: false, error: "noValue" });
    // no list element is refused for holding undef, in a list or a matrix
    expect(cell("[sin(x)/x,1]", "0")).toMatchObject({ ok: true, display: "[undef,1]" });
    expect(cell("[[1,sin(x)/x]]", "0")).toMatchObject({ ok: true, display: "[[1,undef]]" });
    // a polish that could not replace Giac's undef stays Giac's word with its ⚠
    expect(cell("normald_icdf(inf-inf,1,x)", "0.5")).toMatchObject({ ok: true, display: "undef", facts: { warn: "unaudited" } });
    expect(home("normald_icdf(inf-inf,1,0.5)")).toMatchObject({ ok: false, error: "noValue" });
    // a whole-answer undef through an infinity is still a division by zero (F51); the cell keeps Home's reason (G603)
    expect(cell("1/0-1/0", "0")).toMatchObject({ ok: false, display: "Division by zero", error: "divisionByZero" });
  });
  it("never runs a part again that changes state: an assignment, =<, a program, rand (audit, fix round 2)", () => {
    const none = (): boolean => false;
    giac.eval("purge(n);n:=1");
    expect(throughInfinity(giac, "1/(n:=n+1)", "1/2", none, 0, none)).toBe(false);
    expect(giac.eval("n")).toBe("1");
    giac.eval("purge(cnt);cnt:=0;bump():={cnt:=cnt+1;return 1;}");
    expect(throughInfinity(giac, "1/(bump()+1)", "1/2", none, 0, (f) => f === "bump")).toBe(false);
    expect(giac.eval("cnt")).toBe("0");
    giac.eval("srand(7)");
    const first = giac.eval("rand()");
    giac.eval("srand(7)");
    throughInfinity(giac, "1/(rand()+2)", "0.4", none, 0, none);
    expect(giac.eval("rand()")).toBe(first);
    // Through Home: the input runs once, so the name holds what one run stored.
    for (const [set, run, name] of [["n:=1", "1/(n:=n+1)", "n"], ["m:=1", "1/(m=<m+1)", "m"]] as const) {
      home(set);
      home(run);
      expect(giac.eval(name), run).toBe("2");
    }
    giac.eval("purge(n,m,cnt,bump)");
  });
  it("evaluates only the parts that can make an infinity, and none when they would take too long (timing case)", () => {
    const seen: string[] = [];
    const counting = { ...giac, eval: (t: string): string => (seen.push(t), giac.eval(t)) };
    // At Home's exact time for factorial(10^6) (about 1 s, it ignores the interrupt) nothing is evaluated again.
    expect(throughInfinity(counting, "ln(ln(factorial(10^6)))", "ln(ln(x))", () => false, 1000, () => false)).toBe(false);
    expect(seen.filter((t) => t.includes("eval("))).toEqual([]);
    // A cheap input: the source parts only (the inner ln, the factorial), each once; the whole input is not evaluated.
    seen.length = 0;
    expect(throughInfinity(counting, "exp(ln(ln(factorial(3))))+sin(2)", "1", () => false, 1, () => false)).toBe(false);
    expect(seen.filter((t) => t.includes("eval(")).length).toBe(3);
    const t0 = performance.now();
    const r = host.home("ln(ln(factorial(10^6)))", defaultHomeSettings).result;
    // Shown, or refused for time under a loaded machine (G58), never refused as a division by zero.
    expect(r.ok || r.error === "timeout", r.display).toBe(true);
    // Before the fix the walk evaluated factorial(10^6) twice more after Home's own run (about 2 s more).
    expect(performance.now() - t0 - r.exactMs).toBeLessThan(700);
  }, 30_000); // factorial(10^6) is one GMP call of about 1 s that ignores the interrupt; with 87 test files in parallel it took 6 s (run 150), so the overhead check above decides, not vitest's 5 s
});

// G910 (F584): what makes throughInfinity walk: a division left after the safe ones, or a power whose exponent is no
// positive integer literal.
describe("G910 hasSource", () => {
  it("counts a division whose bracket is no positive literal, and no safe one", () => {
    for (const t of ["1/(5-5)", "1/(0)", "1/((3-3))", "1/(2*0)", "1/(3*x)", "1/2^(0-1)", "1/(2)^(0-1)", "1/(5", "1/0", "1/x"]) expect(hasSource(t), t).toBe(true);
    for (const t of ["1/2", "12/(5)", "x/pasdeg", "x/(pasdeg)", "1/2^3", "1/(10^2)", "x/(981/10^2)", "x/( 981 / 10^2 )", "x/(6*10^3)"]) expect(hasSource(t), t).toBe(false);
    for (const t of ["x/9.81", "x/6.02e23", "x/2.5e-3"]) expect(hasSource(toExactLiterals(t)), t).toBe(false);
  });
  it("counts a power unless its exponent is a positive integer literal", () => {
    for (const t of ["0^-1", "0^(-2)", "0^(0-2)", "0^ ( -2)", "0^0", "0^(0)", "0^x", "0^2^(0-1)", "0^(2-3)"]) expect(hasSource(t), t).toBe(true);
    for (const t of ["x^2", "x^12+1", "x^(3)", "x^ 2", "x+1"]) expect(hasSource(t), t).toBe(false);
  });
});

// G148 (step 4), G148f1: the rule asks the engine nothing for an output with no infinity that does not read as 0, inside
// a larger input too, nor for an input with no approx or evalf or with a typed infinity.
describe("G148 approxRange's cost", () => {
  const counting = (): { giac: Giac; calls: () => number } => {
    let n = 0;
    const giac: Giac = {
      eval: () => (n++, "0"),
      value: () => (n++, { kind: "error", text: "GIAC_ERROR: not run" }),
    };
    return { giac, calls: () => n };
  };
  const ask = (input: string, output: string): number => {
    const { giac, calls } = counting();
    expect(approxRange(giac, input, output, 40, () => false, () => false), `${input} -> ${output}`).toBeNull();
    return calls();
  };
  it("asks nothing for an ordinary output, a limit or a typed inf", () => {
    expect(ask("approx(1/3)", "0.3333333333333333333333333333333333333333")).toBe(0);
    expect(ask("approx(exp(1000))", "0.1970071114017046993888879352243323125316e435")).toBe(0);
    expect(ask("limit(1/x^2,x,0)", "+infinity")).toBe(0);
    expect(ask("approx(inf)", "+infinity")).toBe(0);
    // G148f1: an approx or evalf inside a larger input whose output is neither infinite nor 0.
    expect(ask("1/approx(exp(1))", "0.3678794411714423215955237701614608674458")).toBe(0);
    expect(ask("2*approx(1/4)", "0.5")).toBe(0);
    expect(ask("evalf(10^20)+1", "0.1000000000000000000010000000000000000000e21")).toBe(0);
    expect(ask("sin(pi)", "0")).toBe(0);
    // G148f2: an output that is neither infinite, undef nor 0 asks nothing, a text that only holds undef included.
    expect(ask("approx(exp(-10^20))*x", "0.0*x")).toBe(0);
    expect(ask("approx(1/3)+x", "x+0.3333333333333333333333333333333333333333")).toBe(0);
    expect(ask("[approx(1/3),undef]", "[0.3333333333333333333333333333333333333333,undef]")).toBe(0);
    expect(ask("approx(inf)-approx(inf)", "undef")).toBe(0);
  });
});

// G148f2: an infinite output whose bare input is finite asks each call's argument underflow too (ln(approx(exp(-10^20)))),
// and an undef output is asked as an infinite one; a bare input that is undef or infinite keeps its answer.
describe.skipIf(!giacAvailable())("G148f2 approxRange on the real engine", () => {
  let giac: EngineGiac;
  beforeAll(async () => {
    giac = engineGiac(await loadNodeGiac());
  });
  // The outputs Home's exact path gives on phase-1 (probe through the engine host; Giac's own eval of the product, outside
  // Home's settings, is 0.0).
  const range = (input: string, output: string): ReturnType<typeof approxRange> => approxRange(giac, input, output, 40, () => false, () => false);
  it("refuses an infinity or undef that approx made from a finite value", () => {
    expect(range("ln(approx(exp(-10^20)))", "-infinity")).toBe("underflow");
    expect(range("ln(approx(exp(-10^20)))/ln(10)", "-infinity")).toBe("underflow");
    expect(range("approx(exp(-10^20))*exp(10^20)", "undef")).toBe("underflow");
    expect(range("approx(exp(10^20))/exp(10^20)", "undef")).toBe("overflow");
  });
  it("gives the bare input of a value finite higher up the climb, or past its reach, never an overflow (G404)", () => {
    // approx(ln(1-tanh(50))) showed Overflow: 1-tanh(50) is 0 at P = 40 only (home.yaml g404-approx-ln-1-tanh50)
    expect(range("approx(ln(1-tanh(50)))", "-infinity")).toEqual({ bare: "(ln(1-tanh(50)))" });
    expect(range("1/approx(1-tanh(50))", "infinity")).toEqual({ bare: "1/(1-tanh(50))" });
    expect(range("approx(1/(1-tanh(5000)))", "+infinity")).toEqual({ bare: "(1/(1-tanh(5000)))" });
    // controls: past MPFR's range at every level (G148)
    expect(range("approx(exp(10^20))", "+infinity")).toBe("overflow");
    expect(range("approx(sinh(218167208000))", "+infinity")).toBe("overflow");
  });
  it("keeps the answer of a bare input that is undef or infinite, or exactly 0", () => {
    const kept: [string, string][] = [["1/approx(0)", "infinity"], ["approx(1/0)", "infinity"], ["approx(0)/0", "undef"], ["ln(approx(0))", "-infinity"], ["2*approx(0)", "0.0"], ["approx(sin(pi))", "0.0"], ["approx(limit(1/x^2,x,0))", "+infinity"]];
    for (const [input, output] of kept) expect(range(input, output), input).toBeNull();
  });
});

// G911 (F588): the float path (the exact run failed on a part past powLimit) and the answer with no digit of an angle
// past the cap refuse a value through an infinity as the exact path does. The refusals are derived: each input divides by
// an exact 0 (0*pi, 3-3, ln(1), 3!-6) or takes ln(0). The kept values are the oracle's (mpmath 1.3.0, 40 digits).
describe.skipIf(!giacAvailable())("G911 Home's float path through an infinity, on the real engine", () => {
  let host: EngineHost;
  let giac: EngineGiac;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    giac = engineGiac(L);
    host = new EngineHost(giac, L.bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const refused = { ok: false, error: "divisionByZero", display: "Division by zero" };

  it("refuses a number through an infinity, in a list, under approx and beside a factorial too", () => {
    for (const input of [
      "ln(3.7^(2e8))/(2/(0*pi))", "ln(9.81^(10!))*(1/(1/(3-3)))", "approx(ln(3.7^(2e8))/(2/(0*pi)))", "[ln(3.7^(2e8)),1/(1/(3-3))]",
      "exp(ln(0))+9.81^(10!)", "9.81^(10!)/(2/(0*pi))", "ln(9.81^(10!))/(2/(3!-6))",
    ])
      expect(home(input), input).toMatchObject({ ...refused, path: "float-error" });
  });
  it("refuses it for an angle past the cap, where no digit was shown", () => {
    for (const input of ["sin(9.81^(10!)/ln(1))", "[sin(9.81^(10!)/ln(1)),2]", "cos(e^(10!))+exp(ln(0))"]) expect(home(input), input).toMatchObject(refused);
    expect(home("cos(e^(10!))"), "no division").toMatchObject({ ok: true, facts: { reliableDigits: 0 } });
  });
  it("refuses it where only a double had a value (atDouble)", () => {
    expect(home("floor(BesselJ(1,2)*10)/(2/(0*pi))")).toMatchObject(refused);
    // BesselJ(1,2) = 0.576724807756873… (mpmath)
    expect(home("floor(BesselJ(1,2)*10)/(1/2)")).toMatchObject({ ok: true, display: "10" });
  });
  it("stores nothing refused: the name and Ans keep their values", () => {
    expect(home("a:=5")).toMatchObject({ ok: true, display: "5" });
    const { result, defs } = host.home("a:=ln(3.7^(2e8))/(2/(0*pi))", defaultHomeSettings);
    expect(result).toMatchObject(refused);
    expect(defs).toEqual([]);
    expect(home("a")).toMatchObject({ ok: true, display: "5" });
    giac.eval("purge(a)");
  });
  it("keeps the values with no infinity inside", () => {
    for (const [input, display] of [
      ["ln(9.81^(10!))", "8286010.17036"],
      ["1/(1/2)*ln(3.7^(2e8))", "523333127.86"],
      ["ln(9.81^(10!))/9.81", "844649.354776"],
      ["9.81^(10!)/9.81^(10!-1)", "9.81"],
      ["ln(9.81^(10!))*tan(pi/4)", "8286010.17036"],
      ["atan(1/(1/ln(9.81^(10!))))", "1.57079620611"],
      // approx(1+10^-20)-1 is 0 at the display digits, 1E-20 at the float path's own: ln(9.81^(10!))*1E-20
      ["ln(9.81^(10!))/(1/(approx(1+10^-20)-1))", "8.28601017036E-14"],
    ] as const)
      expect(home(input), input).toMatchObject({ ok: true, display, path: "float-error" });
  });
  it("asks even when the float run used up Home's deadline (a slow part, a slow device)", () => {
    let floated = false;
    const slow = {
      ...giac,
      value: (...a: Parameters<EngineGiac["value"]>) => ((floated ||= a[0].startsWith("pasf:=")), giac.value(...a)),
    };
    const r = homeEval(slow, "ln(9.81^(10!))/(2/(3!-6))", defaultHomeSettings, () => (floated ? 5000 : 0));
    expect(floated).toBe(true);
    expect(r).toMatchObject({ ...refused, path: "float-error" });
  });
  it("leaves out a part that ignores Giac's interrupt, and still finds the others, within the walk's budget (cost case)", () => {
    // mpmath: ln(9.81^(10!)) + 1/ln((10^5)!) = 8286010.170358154…, with (10^6)! 8286010.17035728163…
    expect(home("ln(9.81^(10!))+1/ln((10^5)!)")).toMatchObject({ ok: true, display: "8286010.17036", path: "float-error" });
    // The float run computes (10^6)! twice (1.5 s): stopped by Giac's clock on a loaded machine, never refused as a division by zero.
    const r = home("ln(9.81^(10!))+1/ln((10^6)!)");
    expect(r.ok ? r.display : r.error).toBe(r.ok ? "8286010.17036" : "timeout");
    const seen: string[] = [];
    const counting = { ...giac, eval: (t: string): string => (seen.push(t), giac.eval(t)) };
    const never = (): boolean => false;
    const walk = (input: string): boolean => {
      seen.length = 0;
      const t0 = performance.now();
      const found = floatNoValue(counting, toExactLiterals(input), "1", never);
      expect(performance.now() - t0, input).toBeLessThan(WALK_BUDGET_MS);
      return found;
    };
    for (const deaf of ["(10^6)!", "Gamma(1.5*10^6)", "perm(10^6,5*10^5)", "(10!)!", "((10^6)!/(10^6-1)!)!"]) {
      expect(walk(`ln(9.81^(10!))+1/ln(${deaf})`), deaf).toBe(false);
      expect(walk(`ln(9.81^(10!))/(2/(3!-6))+1/ln(${deaf})`), deaf).toBe(true);
    }
    // A part whose power is past powLimit fails at once, and nothing that holds it (ln, 1/ln) is asked: 37/10 and the power are.
    expect(walk("1/(1/ln(3.7^(2*10^8)))")).toBe(false);
    expect(seen.filter((t) => t.includes("has(eval(")).length).toBe(2);
  }, 30_000);
});
