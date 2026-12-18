// SPDX-License-Identifier: GPL-3.0-or-later
// G39: a number for something that does not exist is refused; Giac's [exact, numeric] pair is never a list.
// Expected refusals are derived (a pole inside the interval, a term that does not tend to 0); values are oracle cases
// of home.yaml (g39-keep-*).
import { engineGiac, type EngineGiac } from "./nodeGiac.ts";
import { fakeGiac } from "./fakeGiac.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { callsIn, errorRefusal, floatBounds, giacPair, invertRefusal, hasDefiniteIntegral, hasNestedIntegral, integratedNumerically, listForScalar, refusalOf, unplacedSingularities } from "./converge.ts";
import { laterMembers, noFiniteValue } from "./trigFamily.ts";
import { EngineHost, type GiacApi } from "./host.ts";
import type { GiacBridge } from "./bridge.ts";
import { defaultHomeSettings, precisionFacts } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { markOf } from "./format.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { rewriteAngles } from "./angles.ts";

describe("converge helpers", () => {
  it("finds the calls, nested ones too, and not a name that ends in the word", () => {
    expect(callsIn("2*int(1/x,x,-1,1)+sum(1/k^2,k,1,inf)").map((c) => [c.kind, c.args.length])).toEqual([["int", 4], ["sum", 4]]);
    expect(callsIn("myint(x)+\"int(\"")).toEqual([]);
    expect(callsIn("limit(sin(x),x,inf)")[0]!.args).toEqual(["sin(x)", "x", "inf"]);
  });
  it("reads Giac's pair: an exact element, then a float", () => {
    expect(giacPair("[8100/pi,0.785398163397]")).toEqual({ exact: "8100/pi", numeric: "0.785398163397" });
    expect(giacPair("[0.5,0.785398163397]")).toBeNull();
    expect(giacPair("[1,2]")).toBeNull();
    expect(giacPair("[1/2,x]")).toBeNull();
    expect(hasDefiniteIntegral("int(1/(1+x^2),x,0,1)")).toBe(true);
    expect(hasDefiniteIntegral("int(1/(1+x^2),x)")).toBe(false);
    expect(hasDefiniteIntegral("[int(x,x,0,1),evalf(pi)]")).toBe(false);
  });
  it("G771: a nested integral's pair holds two numbers; only the input with an integral inside an integral reads it so", () => {
    const nested = "[1.6235826468788-5.78E-41*i,1.35506364264]";
    expect(giacPair(nested, true)).toEqual({ exact: "1.6235826468788-5.78E-41*i", numeric: "1.35506364264" });
    expect(giacPair(nested)).toBeNull();
    expect(giacPair("[x+0.5,0.785398163397]", true)).toBeNull();
    expect(hasNestedIntegral("int(int(x*y,y,0,1),x,0,1)")).toBe(true);
    expect(hasNestedIntegral("int(x*sum(1/k,k,1,3),x,0,1)+int(x,x,0,1)")).toBe(false);
    // G771f1: the nested call is the whole input (the pair is the input's value); inside another call or an operation a
    // two-element list is a list (approx(…*[1,2]) is [0.25,0.5])
    expect(hasNestedIntegral(" int(int(x*y,y,0,1),x,0,1) ")).toBe(true);
    expect(hasNestedIntegral("(int(int(x*y,y,0,1),x,0,1))")).toBe(true);
    expect(hasNestedIntegral("approx(int(int(x*y,y,0,1),x,0,1)*[1,2])")).toBe(false);
    expect(hasNestedIntegral("int(int(x*y,y,0,1),x,0,1)*[1,2]")).toBe(false);
    expect(hasNestedIntegral("evalf(int(int(x*y,y,0,1),x,0,1))")).toBe(false);
  });
  it("G90: makes every definite integral's bounds floats, nested ones too, and leaves the rest alone", () => {
    expect(floatBounds("int(asin(x)*12^x,x,0,1)")).toBe("int(asin(x)*12^x,x,evalf(0),evalf(1))");
    expect(floatBounds("2*integrate(int(x*y,y,0,x),x,-1,(1/2))+int(x,x)")).toBe("2*integrate(int(x*y,y,evalf(0),evalf(x)),x,evalf(-1),evalf((1/2)))+int(x,x)");
    expect(floatBounds('myint(x,x,0,1)+"int(x,x,0,1)"')).toBe('myint(x,x,0,1)+"int(x,x,0,1)"');
  });
  it("G176: a limit Giac leaves unevaluated (patch 0035: the side of a trunc undecided) stands with ⚠; no Giac call for it", () => {
    const none = fakeGiac((): string => { throw new Error("no call expected"); });
    expect(refusalOf(none, "limit(trunc(sin(1/x)/2),x,0)", "limit(trunc(sin(1/x)/2),x=0)", 12)).toBe("unchecked");
    expect(refusalOf(none, "1+limit(trunc(a*x),x,1,-1)", "limit(trunc(a*x),x=1,-1)+1", 12)).toBe("unchecked");
    expect(refusalOf(none, "limit(trunc(x),x,-1,1)", "0", 12)).toBeNull();
  });
  it("G305: Giac's error for one-sided limits that differ is noLimit when the input holds a limit; no Giac call for it", () => {
    const none = fakeGiac((): string => { throw new Error("no call expected"); });
    const distinct = "GIAC_ERROR: Unidirectional limits are distinct 1,2 Error: Bad Argument Value";
    const distincts = "GIAC_ERROR: Unidirectional limits are distincts -1/2*pi,1/2*pi Error: Bad Argument Value";
    expect(errorRefusal("limit(round(x),x,(15/10^1))", distinct)).toBe("noLimit");
    expect(errorRefusal("2*limit(atan(1/x),x,0)", distincts)).toBe("noLimit");
    expect(refusalOf(none, "limit(round(x),x,3/2)", distinct, 12)).toBe("noLimit");
    expect(refusalOf(none, "limit(atan(1/x),x,0)", distincts, 12)).toBe("noLimit");
    // not Giac's limit error, or no limit typed: not ours to read
    expect(errorRefusal("limit(round(x),x,3/2)", "GIAC_ERROR: Bad Argument Value")).toBeNull();
    expect(errorRefusal("round(x)", distinct)).toBeNull();
    expect(errorRefusal("mylimit(round(x),x,3/2)", distinct)).toBeNull();
    expect(errorRefusal("limit(round(x),x,3/2,1)", "2")).toBeNull();
  });
  it("G809: Giac's Not invertible of a matrix is notInvertible, decided again at P + 20; its modular one keeps Giac's text", () => {
    const err = "GIAC_ERROR: Not invertible Error: Bad Argument Value";
    expect(errorRefusal("rank(inv(10^-13*[[3,0],[(981/100),0]]))", err)).toBe("notInvertible");
    expect(errorRefusal("[[1,2],[2,4]]^-1", err)).toBe("notInvertible");
    // Giac's modular inverse says the same words: not a matrix
    expect(errorRefusal("inv(2%4)", err)).toBeNull();
    expect(errorRefusal("inv(2 mod 4)", err)).toBeNull();
    expect(errorRefusal("inv([[1,2],[3,4]])", "[[-2,1],[3/2,-1/2]]")).toBeNull();
    expect(errorRefusal("inv(x)", "GIAC_ERROR: Not invertible for composition Error: Bad Argument Value")).toBeNull();
    // the second run is at P + 20 = 60 for 12 digits, and the Digits go back to 12
    const calls: string[] = [];
    const at60 = (answer: string) => fakeGiac((t) => (calls.push(t), t.startsWith("Digits:=") ? t.slice(8) : answer));
    expect(invertRefusal(at60(err), "inv(approx([[1,2],[2,4]]))", 12, false)).toBe("notInvertible");
    expect(calls).toEqual(["Digits:=60", "(inv(approx([[1,2],[2,4]])))", "Digits:=12"]);
    expect(invertRefusal(at60("[[1E39,-1E39],[-1E39,1E39]]"), "inv(approx([[1,1],[1,1+10^-39]]))", 12, false)).toBe("undecided");
    expect(invertRefusal(at60("GIAC_ERROR: interrupted"), "inv(approx([[1,1],[1,1+10^-39]]))", 12, false)).toBe("undecided");
    // fix round 2: an exact matrix's Not invertible is a proof: refused with no second run, an input that runs once too;
    // a float one that runs once (in it, or in the print of a name it reads, through a function it calls) is undecided
    const prints: Record<string, string> = { M8: "[[1.0,2.0],[2.0,4.0]]", "θ": "[[1.0,2.0],[3.0,4.0]]", E8: "[[1,2],[2,4]]", f8: " (x)->g8(x)", g8: " (x)->approx(x)" };
    const lnames: Record<string, string[]> = { "inv(M8)": ["M8"], "inv(E8)": ["E8"], "inv(f8(E8))": ["E8", "f8"], "sto(inv(E8),M8)": ["E8", "M8"], "M8:=inv(E8)": ["E8", "M8"], "[θ,b8]:=inv([[1,2],[2,4]])": ["b8", "θ"], "[θ,b8]:=inv(θ)": ["b8", "θ"], "[a8,b8]:=inv([[1,2],[2,4]])": ["a8", "b8"], "[a8,b8]:=inv(E8)": ["E8", "a8", "b8"], "[a8,b8]:=inv(M8)": ["M8", "a8", "b8"], "[a8,b8]:=inv(f8(E8))": ["E8", "a8", "b8", "f8"], "[a8,b8]:=inv(approx([[1,2],[2,4]]))": ["a8", "b8"], "[a8,b8]:=inv(evalf([[1,2],[2,4]]))": ["a8", "b8"], "(x)->g8(x)": ["g8", "x"], "(x)->approx(x)": ["x"] };
    const stored = fakeGiac(
      (t) => {
        if (t.startsWith("Digits:=") || t.startsWith("(")) throw new Error(`no second run expected: ${t}`);
        return prints[t] ?? t;
      },
      { value: (t) => ({ kind: "list", text: "", elements: lnames[t.slice("lname(quote(".length, -2)] ?? [] }) },
    );
    const ab = ["a8", "b8"]; // the tree's targets of [a8,b8]:=… (InputForm.targets)
    expect(invertRefusal(stored, "[a8,b8]:=inv([[1,2],[2,4]])", 12, true, ab)).toBe("notInvertible");
    expect(invertRefusal(stored, "inv([[1,2],[2,4]])", 12, false)).toBe("notInvertible");
    expect(invertRefusal(stored, "[a8,b8]:=inv(E8)", 12, true, ab)).toBe("notInvertible");
    expect(invertRefusal(stored, "[a8,b8]:=inv(M8)", 12, true, ab)).toBe("undecided");
    expect(invertRefusal(stored, "[a8,b8]:=inv(f8(E8))", 12, true, ab)).toBe("undecided");
    expect(invertRefusal(stored, "[a8,b8]:=inv(approx([[1,2],[2,4]]))", 12, true, ab)).toBe("undecided");
    // the names an assignment stores into are not read (M8 holds a float matrix); a sto's target is (conservative)
    expect(invertRefusal(stored, "M8:=inv(E8)", 12, true, ["M8"])).toBe("notInvertible");
    expect(invertRefusal(stored, "M8:=inv(E8)", 12, true)).toBe("undecided");
    // G809f1: the targets come from the tree (its top names it does not read), not from a regex of the text: a target
    // named θ that holds a float matrix is not read; one the value reads is (the tree's reads keep it)
    expect(invertRefusal(stored, "[θ,b8]:=inv([[1,2],[2,4]])", 12, true, ["θ", "b8"])).toBe("notInvertible");
    expect(invertRefusal(stored, "[θ,b8]:=inv(θ)", 12, true, ["b8"])).toBe("undecided");
    expect(invertRefusal(stored, "sto(inv(E8),M8)", 12, true)).toBe("undecided");
    expect(invertRefusal(stored, "[a8,b8]:=inv(evalf([[1,2],[2,4]]))", 12, true, ab)).toBe("undecided");
  });
  it("G90: Giac's exact answer with an integrate(…) left in it is its numeric integration; no Giac call for it", () => {
    const none = fakeGiac((): string => { throw new Error("no call expected"); });
    expect(integratedNumerically(none, "int(x^x,x,0,1)", "integrate(exp(ln(x)*x+ln(x))/x,x,0,1)")).toBe(true);
    expect(integratedNumerically(none, "int(exp(-x^2),x,0,1)", "1/2*sqrt(pi)*erf(1)")).toBe(false);
    expect(integratedNumerically(none, "int(f(x),x)", "integrate(f(x),x)")).toBe(false);
    // evalf(int(…)): each integral is run exactly once more.
    const giac = fakeGiac((t: string): string => (t === "int(x^x,x,0,1)" ? "integrate(exp(ln(x)*x+ln(x))/x,x,0,1)" : "1/3"));
    expect(integratedNumerically(giac, "evalf(int(x^x,x,0,1))", "0.783430510712")).toBe(true);
    expect(integratedNumerically(giac, "evalf(int(x^2,x,0,1))", "0.333333333333")).toBe(false);
  });
  it("G621: Giac's error for singular points it cannot place is read for a definite integral only", () => {
    const err = "GIAC_ERROR: Unable to handle singularities of -1/2*ln(tan(1/x)^2+1) at [-2/(-2*n_1*pi-pi)] Error: Bad Argument Value";
    expect(unplacedSingularities("int(tan(1/x)/x^2,x,1,2)", err)).toBe(true);
    expect(unplacedSingularities("approx(int(tan(1/x)/x^2,x,1,2))", err)).toBe(true);
    expect(unplacedSingularities("int(tan(1/x)/x^2,x)", err)).toBe(false);
    expect(unplacedSingularities("int(tan(1/x)/x^2,x,1,2)", "GIAC_ERROR: Bad Argument Value")).toBe(false);
    expect(unplacedSingularities("int(tan(1/x)/x^2,x,1,2)", "0.485042229942")).toBe(false);
  });
  it("a check that cannot finish keeps the result, unchecked (Giac's timeout on the second integral)", () => {
    const answers: [RegExp, string][] = [
      [/^lname\(1\/x\)$/, "[x]"],
      [/^lname\(/, "[]"],
      [/^singular\(/, "[0]"],
      [/^evalf\(-1,30\)$/, "-1.0"],
      [/^evalf\(1,30\)$/, "1.0"],
      [/^evalf\(0,30\)$/, "0.0"],
      [/^(limit|int)\(/, "GIAC_ERROR: Stopped by user interruption."],
    ];
    const giac = fakeGiac((t: string) => answers.find(([re]) => re.test(t))?.[1] ?? "GIAC_ERROR: unexpected");
    expect(refusalOf(giac, "int(1/x,x,-1,1)", "0", 12)).toBe("unchecked");
  });
  it("G854: a singular point is read from the bridge's kind, never from Giac's print", () => {
    const at = (kind: "undef" | "infinity" | "error" | "float" | "list", text: string, shape?: number[]): boolean =>
      noFiniteValue(fakeGiac((): string => { throw new Error("no eval expected"); }, { value: () => ({ kind, text, ...(shape ? { shape } : {}) }) }), "f(x)", "x", "0");
    expect(at("infinity", "another spelling")).toBe(true);
    expect(at("undef", "another spelling")).toBe(true);
    expect(at("error", "no prefix")).toBe(true);
    expect(at("float", "undef")).toBe(false);
    expect(at("float", "infinity")).toBe(false);
    expect(at("list", "[1,2]", [2])).toBe(false);
  });
  it("more singular points in [a, b] than are checked leave the result unchecked, never ok", () => {
    // Nine poles, each one integrable as far as the checks go: before the fix only eight were looked at and the verdict
    // was null (the number shown with = or ≈); a dropped ninth pole could be the non-integrable one.
    const answers: [RegExp, string][] = [
      [/^lname\(g\(x\)\)$/, "[x]"],
      [/^lname\(/, "[]"],
      [/^singular\(/, "[1,2,3,4,5,6,7,8,9]"],
      [/^evalf\((\d+),30\)$/, ""],
      [/^limit\(/, "0"],
      [/^int\(abs/, "1"],
    ];
    const giac = fakeGiac((t: string) => {
      const n = /^evalf\((\d+),30\)$/.exec(t);
      if (n) return `${n[1]}.0`;
      return answers.find(([re]) => re.test(t))?.[1] ?? "GIAC_ERROR: unexpected";
    });
    expect(refusalOf(giac, "int(g(x),x,0,10)", "3", 12)).toBe("unchecked");
  });
  // G178 (F115): Giac's answers for ∫₋₁¹ 1/x, the value call stopped as the step budget stopped it at Digits ≤ 14.
  const STOP = "GIAC_ERROR: User interrupt or Out of memory";
  const inverseX = (value: (digits: string) => string, seen: string[] = []) => {
    let digits = "12";
    const answers: [RegExp, string][] = [
      [/^lname\(1\/x\)$/, "[x]"],
      [/^lname\(/, "[]"],
      [/^singular\(/, "[0]"],
      [/^evalf\(-1,30\)$/, "-1.0"],
      [/^evalf\(1,30\)$/, "1.0"],
      [/^evalf\(0,30\)$/, "0.0"],
      [/^limit\(/, "1"],
      [/^evalf\(abs\(1\),30\)$/, "1.0"],
    ];
    return fakeGiac((t: string) => {
      seen.push(t);
      const set = /^Digits:=(\d+)$/.exec(t);
      if (set) return (digits = set[1]!);
      if (t === "int(1/x,x,-1,1)") return value(digits);
      return answers.find(([re]) => re.test(t))?.[1] ?? "GIAC_ERROR: unexpected";
    });
  };
  it("G178: a call inside a larger input is valued at the exact run's Digits, not the display's, which are put back", () => {
    const seen: string[] = [];
    const giac = inverseX((d) => (Number(d) <= 14 ? STOP : "0"), seen);
    expect(refusalOf(giac, "3*int(1/x,x,-1,1)+1", "1", 12)).toBe("integralDiverges");
    expect(seen.filter((t) => /^Digits/.test(t) || t.startsWith("int("))).toEqual(["Digits:=40", "int(1/x,x,-1,1)", "Digits:=12"]);
  });
  it("G178: the Digits a value call puts back are the caller's, and valuePrecision follows them; Giac is not asked", () => {
    const seen: string[] = [];
    expect(refusalOf(inverseX(() => "0", seen), "3*int(1/x,x,-1,1)+1", "1", 35)).toBe("integralDiverges");
    expect(seen.filter((t) => /^Digits/.test(t) || t.startsWith("int("))).toEqual(["Digits:=45", "int(1/x,x,-1,1)", "Digits:=35"]);
  });
  it("G178: a whole-input call costs no value call, so no Digits change either", () => {
    const seen: string[] = [];
    expect(refusalOf(inverseX(() => { throw new Error("no value call expected"); }, seen), "int(1/x,x,-1,1)", "0", 12)).toBe("integralDiverges");
    expect(seen.some((t) => /^Digits/.test(t))).toBe(false);
  });
  it("G178: a value the budget stopped at any Digits still lets the check prove the divergence", () => {
    expect(refusalOf(inverseX(() => STOP), "3*int(1/x,x,-1,1)+1", "1", 12)).toBe("integralDiverges");
  });
  it("G178: a stopped value and a check that proves nothing leave the result unchecked, never kept as checked", () => {
    const answers: [RegExp, string][] = [
      [/^Digits:=/, "12"],
      [/^lname\(1\/x\)$/, "[x]"],
      [/^lname\(/, "[]"],
      [/^singular\(/, "[]"],
      [/^int\(1\/x,/, STOP],
    ];
    const giac = fakeGiac((t: string) => answers.find(([re]) => re.test(t))?.[1] ?? "GIAC_ERROR: unexpected");
    expect(refusalOf(giac, "3*int(1/x,x,-1,1)+1", "1", 12)).toBe("unchecked");
  });
});

describe.skipIf(!giacAvailable())("G39 on the real engine", () => {
  let host: EngineHost;
  let giac: EngineGiac;
  let bridge: GiacBridge;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    ({ bridge } = L);
    giac = engineGiac(L);
    host = new EngineHost(giac, bridge);
  });
  // A generous budget: these tests are about the checks, and a loaded test machine must not send ∫₋₁¹ 1/x to the float
  // path (the golden gate runs the same cases at the default budget, one at a time).
  // G46: typed text gets the parser's angle rule (sin(pasdeg*x)), as the keys' LaTeX would.
  const home = (input: string, angle: "rad" | "deg" = "rad") => host.home(rewriteAngles(input, "typed"), { ...defaultHomeSettings, angle, budgetSteps: 20 * defaultHomeSettings.budgetSteps }).result;
  const cas = (input: string, angle: "rad" | "deg" = "rad") => host.cas(rewriteAngles(input, "typed"), { ...defaultCasSettings, angle }).result;

  it("G771 (F471): an inner integral and one with a free name are checked at generic points; the divergent ones are refused, in Home and CAS", () => {
    for (const input of ["int(int(x/y^2,y,-1,1),x,1,2)", "int(x/y,y,-1,1)", "int(x/y^2,y,-1,1)", "int(int(1/(x-y),y,0,1),x,0,1)", "int(int(int(1/(x-z),z,0,1),y,5,6),x,0,1)"]) {
      expect(home(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(cas(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
    }
  });
  it("G904 (F567): a float answer of a definite int (an abs over a root Giac cannot write) is numeric integration: ⚠ without a count", () => {
    const run = (input: string): string => giac.eval(input);
    for (const input of ["int(abs(x^3-2*x-5),x,0,3)", "int(abs(x^3+x^2-5),x,0,3)"]) {
      const out = run(input);
      expect(out, input).toMatch(/^\d+\.\d+$/); // Giac's own answer is a float at once, no integrate(…) left
      expect(integratedNumerically(giac, input, out), input).toBe(true);
      expect(integratedNumerically(giac, `2*${input}`, run(`2*${input}`)), `2*${input}`).toBe(true);
      expect(home(input), input).toMatchObject({ ok: true, facts: { reliableDigits: null, warn: "unaudited" } });
      expect(cas(input), input).toMatchObject({ ok: true, numeric: { facts: { reliableDigits: null, warn: "unaudited" } } });
      // CAS at 30 digits: the float-bounds run is stopped too; the display is a double's digits, no zero padding or e-notation
      const c30 = host.cas(input, { ...defaultCasSettings, digits: 30 }).result;
      expect(c30, input).toMatchObject({ ok: true, numeric: { facts: { reliableDigits: null, warn: "unaudited", why: { unaudited: ["int"] } } } });
      const shown = c30.numeric!.display;
      expect(shown, input).toMatch(/^\d+\.\d+$/);
      expect(shown.replace(/\D/g, "").length, input).toBeLessThanOrEqual(15);
      // at 30 digits and Home's own step budget the float-bounds run is stopped: the float answer is still ⚠ without a count
      expect(host.home(input, { ...defaultHomeSettings, digits: 30, workDigits: 40 }).result, input).toMatchObject({ ok: true, facts: { reliableDigits: null, warn: "unaudited" } });
    }
    // controls: a closed form (≈, many digits), an unevaluated integral (G90's route), a float typed by the user, evalf of a closed form
    for (const input of ["int(abs(x^2-2),x,0,3)", "int(abs(sin(x)),x,0,4)"]) {
      expect(integratedNumerically(giac, input, run(input)), input).toBe(false);
      expect(home(input), input).toMatchObject({ ok: true, facts: { reliableDigits: expect.any(Number) } });
    }
    expect(home("int(abs(x^2-2),x,0,3)").facts?.reliableDigits).toBeGreaterThan(30);
    expect(integratedNumerically(giac, "int(sin(x^3),x,0,1)", run("int(sin(x^3),x,0,1)"))).toBe(true);
    expect(home("int(sin(x^3),x,0,1)")).toMatchObject({ ok: true, facts: { reliableDigits: null, warn: "unaudited" } });
    expect(integratedNumerically(giac, "int(0.5*x,x,0,1)", run("int(0.5*x,x,0,1)"))).toBe(false);
    expect(integratedNumerically(giac, "evalf(int(x^2,x,0,1))", run("evalf(int(x^2,x,0,1))"))).toBe(false);
    expect(integratedNumerically(giac, "int(x^2,x)", run("int(x^2,x)"))).toBe(false);
    // a stored float in the integral's bounds is an inexact input, not Giac's numeric integration of an exact one
    giac.eval("g904b:=0.5");
    try {
      expect(integratedNumerically(giac, "int(x^2,x,0,g904b)", run("int(x^2,x,0,g904b)"))).toBe(false);
    } finally {
      giac.eval("purge(g904b)");
    }
  }, 30000);
  it("G771: a divergence only at the midpoint, a convergent inner integral and a free name that converges keep their answers", () => {
    expect(home("int(int(1/(abs(x-1/2)+y),y,0,1),x,0,1)")).toMatchObject({ ok: true, display: "1.90954250488" });
    expect(home("int(int(x^2+y^2,y,0,3),x,0,2)")).toMatchObject({ ok: true, display: "26" });
    expect(home("int(int(1/sqrt(abs(x-y)),y,0,1),x,0,1)")).toMatchObject({ ok: true, display: "2.66666666667" });
    expect(home("int(x^2,x,0,a)")).toMatchObject({ ok: true, display: "a^3/3" });
    expect(cas("int(1/(y-a),y,2,3)")).toMatchObject({ ok: true });
    // fix round 1: a free name is also tried beyond the interval's ends (1.38 and −2.72 lie inside (−5, 5) and (0, 10)):
    // it converges for |a| > 5 (a = 10: ln(5/15)), so Giac's algebra stays; x/y^2 diverges at every value of y
    expect(home("int(1/(y-a),y,-5,5)")).toMatchObject({ ok: true });
    expect(cas("int(1/(y-a),y,-5,5)")).toMatchObject({ ok: true });
    expect(home("int(1/(x-a),x,0,10)")).toMatchObject({ ok: true });
    expect(home("int(x/y^2,y,-1,1)")).toMatchObject({ ok: false, error: "integralDiverges" });
  });
  it("G771f1: a free name is tried with both fractions of every enclosing variable; a divergence at either point refuses", () => {
    // diverges for every a not 0, but the inner integral over [0, 1/2] diverges only at x = y, inside it for x in (0, 1/2)
    for (const input of ["int(int(a/(y-x),y,0,1/2),x,0,1)", "int(int(1/(y-x),y,0,1/2),x,0,1)"]) {
      expect(home(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(cas(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
    }
  });
  it("G854: a pole of a later member of a non-periodic trig family refuses the integral, in Home and CAS", () => {
    for (const input of ["int(tan(1/x)/x^2,x,1/5,1/4)", "int(tan(1/x)/x^2,x,3/25,3/10)", "int(tan(sqrt(x))/sqrt(x),x,20,25)", "int(cot(1/x)/x^2,x,7/50,17/100)"]) {
      expect(home(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(cas(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
    }
    expect(home("int(tan(1/x)/x^2,x,3/10,3/5)")).toMatchObject({ ok: true, display: "-2.32779495353" });
  });
  it("G854: the members of a listed point's family inside [a, b], and no others", () => {
    const read = { real: (e: string): number | null => { const t = giac.eval(`evalf(${e},30)`); return /^-?[\d.]+(e[+-]?\d+)?$/.test(t) ? Number(t) : null; }, closed: (e: string): boolean => giac.eval(`lname(${e})`) === "[]" };
    const members = (lo: string, hi: string) => laterMembers(giac, read, "tan(1/pask_)/pask_^2", "pask_", ["-2/pi", "2/pi", "0"], read.real(lo)!, read.real(hi)!, lo, hi, 8);
    const two = members("3/25", "3/10");
    expect(two.complete).toBe(true);
    expect(two.points.map((m) => m.v).sort()).toEqual([expect.closeTo(2 / (5 * Math.PI), 12), expect.closeTo(2 / (3 * Math.PI), 12)]);
    expect(members("3/10", "3/5")).toEqual({ points: [], complete: true });
    // more members than the cap: some points to check, and not complete
    const many = members("1/1000", "3/10");
    expect(many.complete).toBe(false);
    expect(many.points.length).toBeGreaterThan(0);
  });
  it("G854f1: only the family of a tan, cot, sec or csc is incomplete past the cap", () => {
    const read = { real: (e: string): number | null => { const t = giac.eval(`evalf(${e},30)`); return /^-?[\d.]+(e[+-]?\d+)?$/.test(t) ? Number(t) : null; }, closed: (e: string): boolean => giac.eval(`lname(${e})`) === "[]" };
    const of = (f: string, listed: string[]) => laterMembers(giac, read, f, "pask_", listed, 0, 10, "0", "10", 8);
    // sin and cos have no poles, however many members lie in [0, 10]
    for (const f of ["2*pask_*cos(pask_^2)+1/(pask_+1)^2", "2*pask_*sin(pask_^2)+1/(pask_+1)^2", "1/(2+cos(pask_^2))+1/(pask_+1)^2"]) expect(of(f, ["-1"]), f).toEqual({ points: [], complete: true });
    // sec and csc reach the check as 1/cos and 1/sin
    for (const f of ["tan(pask_^2)", "sec(pask_^2)", "csc(pask_^2)^2", "cot(pask_^2)"]) expect(of(f, ["sqrt(pi/2)"]).complete, f).toBe(false);
  });
  it("G854: a list on the float path is no value of a scalar integral", () => {
    for (const input of ["int(tan(1/x)/x^2,x,0.2,0.25)", "2*int(tan(1/x)/x^2,x,0.2,0.25)", "approx(int(int(x*y,y,0,1),x,0,1))"]) expect(listForScalar(giac, input), input).toBe(true);
    for (const input of ["int([x,x^2],x,0,1)", "int(x,x,0,1)*[1,2]", "[int(x,x,0,1),2]", "[1,2]", "int(x,x,0,[1,2])"]) expect(listForScalar(giac, input), input).toBe(false);
    // Giac's float pair of a divergent integral the pole check does not prove (order 2): refused, never the two numbers
    expect(home("int(tan(1/x)^2/x^2,x,0.2,0.25)")).toMatchObject({ ok: false, display: "No value found" });
    expect(home("int(tan(1/x)/x^2,x,0.3,0.6)*[1.0,2.0]")).toMatchObject({ ok: true, display: "[-2.32779495353,-4.65558990706]" });
  });
  it("G771f1: a two-element list that is not a nested integral's value stays a list", () => {
    const r = home("approx(int(int(x*y,y,0,1),x,0,1)*[1,2])");
    expect(r).toMatchObject({ ok: true });
    expect(r).not.toMatchObject({ approximate: true, facts: { reliableDigits: 0 } });
    expect((r as { display: string }).display).toBe("[0.25,0.5]");
    const c = cas("approx(int(int(x*y,y,0,1),x,0,1)*[1,2])");
    expect(c).toMatchObject({ ok: true });
    expect(JSON.stringify(c)).not.toContain("differ");
  });
  it("G771: a nested integral's two-number pair is no list: one value, no confirmed digit", () => {
    const r = home("int(int(abs(y-sin(10^50)),y,-1,1),x,0,1)");
    expect(r).toMatchObject({ ok: true, display: "1", approximate: true, facts: { reliableDigits: 0 } });
    expect(r).not.toHaveProperty("items");
  });
  it("G178: at Home's own budget a divergent integral inside a larger input is refused like the bare one", () => {
    for (const input of ["int(1/x,x,-1,1)", "3*int(1/x,x,-1,1)+1", "int(1/x,x,-1,1)^2+sin(1)"]) {
      expect(host.home(rewriteAngles(input, "typed"), defaultHomeSettings).result).toMatchObject({ ok: false, error: "integralDiverges" });
    }
  });
  it("G621 fix round 2: a real pole Giac's limit misses (a wrong 0) is refused, the integral alone or inside another call", () => {
    // tan(1/x)/x^2 has a pole at 2/pi = 0.6366 inside [1/2, 1]; Giac answers the integral with the singularities error, and
    // its limit of (x-2/pi)*f is 0 (the true value is 1), so only the numeric reading of (x-q)*f proves it
    for (const input of ["int(tan(1/x)/x^2,x,1/2,1)", "2*int(tan(1/x)/x^2,x,1/2,1)", "approx(int(tan(1/x)/x^2,x,1/2,1))"]) {
      expect(home(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(cas(input), input).toMatchObject({ ok: false, error: "integralDiverges" });
    }
    expect(home("2*int(tan(1/x)/x^2,x,1,2)")).toMatchObject({ ok: true, display: "0.970084459885", approximate: true });
  });
  it("G621 fix round 2: a check of the singularities error that cannot finish keeps the number with ⚠ and says so (Home and CAS)", () => {
    const stopped = { ...giac, eval: (t: string) => (/^singular\(/.test(t) ? "GIAC_ERROR: Stopped by user interruption." : giac.eval(t)) };
    const h = new EngineHost(stopped, bridge);
    expect(h.home("int(tan(1/x)/x^2,x,1,2)", defaultHomeSettings).result).toMatchObject({ ok: true, display: "0.485042229942", approximate: true, facts: { why: { existsUnchecked: true } } });
    expect(h.cas("approx(int(tan(1/x)/x^2,x,1,2))", defaultCasSettings).result).toMatchObject({ ok: true, facts: { why: { existsUnchecked: true } } });
  });
  it("G178: a check a step stopped keeps the result with ⚠, and its why says the check did not finish (Home and CAS)", () => {
    const stopped = { ...giac, eval: (t: string) => (/^int\(abs\(/.test(t) ? "GIAC_ERROR: Stopped by user interruption." : giac.eval(t)) };
    const h = new EngineHost(stopped, bridge);
    const r = h.home("int(1/sqrt(x),x,0,1)", { ...defaultHomeSettings, budgetSteps: 1e7 }).result;
    expect(r).toMatchObject({ ok: true, display: "2", approximate: true, facts: { warn: "unchecked", why: { existsUnchecked: true } } });
    expect(h.cas("3*int(1/sqrt(x),x,0,1)+1", defaultCasSettings).result).toMatchObject({ ok: true, facts: { warn: "unchecked", why: { existsUnchecked: true } } });
    expect(host.home("int(1/sqrt(x),x,0,1)", { ...defaultHomeSettings, budgetSteps: 1e7 }).result.facts).toMatchObject({ exact: true });
  });

  it.each([
    ["int(1/x,x,-1,1)", "integralDiverges"],
    ["int(1/(x-1),x,0,2)", "integralDiverges"],
    ["int(tan(x),x,0,pi)", "integralDiverges"],
    ["int(tan(2*x),x,0,pi)", "integralDiverges"],
    ["int(1/x^3,x,-1,1)", "integralDiverges"],
    ["int(1/(x-2)^3,x,0,3)", "integralDiverges"],
    ["3*int(1/x,x,-1,1)+1", "integralDiverges"],
    ["sum(cos(k),k,1,inf)", "seriesDiverges"],
    ["sum(sin(k),k,1,inf)", "seriesDiverges"],
    ["sum(exp(i*k),k,0,inf)", "seriesDiverges"],
    ["sum((-1)^k,k,0,inf)", "seriesDiverges"],
    ["limit(sin(x),x,inf)", "noLimit"],
    // G305: one-sided limits that differ (Giac's error), at an exact and at a typed decimal point (exact in the run)
    ["limit(round(x),x,1.5)", "noLimit"],
    ["limit(sign(x),x,0.0)", "noLimit"],
    ["limit(atan(1/x),x,0)", "noLimit"],
  ])("Home and CAS refuse %s", (input, code) => {
    expect(home(input)).toMatchObject({ ok: false, error: code });
    expect(cas(input)).toMatchObject({ ok: false, error: code });
  });

  // G618 (F432) refused these while Giac's closed form contradicted the terms (infinity, 11/24, 2 − 3 ln 2); G619's
  // patch 0083 fixed the cause, so they are values now (derived: telescoping 11/18, 25/48; (ψ(5/4)+γ)/1 = 4 − π/2 − 3 ln 2).
  // G618's check itself stays tested below with Giac's old answers (refusalOf).
  it.each([
    ["sum(1/(k*(k+3)),k,1,inf)", 11 / 18],
    ["sum(1/(k*(k+4)),k,1,inf)", 25 / 48],
    ["sum(1/(k*(4*k+1)),k,1,inf)", 4 - Math.PI / 2 - 3 * Math.LN2],
    ["sum(1/(k^2+3*k),k,1,inf)", 11 / 18],
    ["sum(1/(n*(n+3)),n,1,inf)", 11 / 18],
    ["2*sum(1/(k*(k+4)),k,1,inf)+1", 49 / 24],
  ])("G619: Home and CAS give %s = %d", (input, right) => {
    const h = home(input);
    expect(h).toMatchObject({ ok: true });
    expect(Math.abs(Number(h.display) - right)).toBeLessThan(1e-11 * right);
    const c = cas(input);
    expect(c).toMatchObject({ ok: true });
    expect(Math.abs(Number(giac.eval(`evalf(${c.text},20)`)) - right)).toBeLessThan(1e-11 * right);
  });

  it("G618: Giac's closed form of a series that its terms contradict is refused, an infinity for a convergent one too", () => {
    expect(refusalOf(giac, "sum(1/(k*(k+4)),k,1,inf)", "11/24", 12)).toBe("sumUnchecked");
    expect(refusalOf(giac, "sum(1/(k*(4*k+1)),k,1,inf)", "-3*ln(2)+2", 12)).toBe("sumUnchecked");
    expect(refusalOf(giac, "sum(1/(k*(k+3)),k,1,inf)", "infinity", 12)).toBe("sumUnchecked");
    // the right values stand (25/48, 11/18 telescoping; derived)
    expect(refusalOf(giac, "sum(1/(k*(k+4)),k,1,inf)", "25/48", 12)).toBeNull();
    expect(refusalOf(giac, "sum(1/(k*(k+3)),k,1,inf)", "11/18", 12)).toBeNull();
    expect(refusalOf(giac, "sum(1/(k*(4*k+1)),k,1,inf)", "4-pi/2-3*ln(2)", 12)).toBeNull();
    // a divergent series keeps Giac's ∞
    expect(refusalOf(giac, "sum(1/k,k,1,inf)", "+infinity", 12)).toBeNull();
  });

  it("refuses in DEG too: the poles of tan at 90°, 1/x", () => {
    expect(home("int(tan(x),x,0,180)", "deg")).toMatchObject({ ok: false, error: "integralDiverges" });
    expect(home("int(1/x,x,-1,1)", "deg")).toMatchObject({ ok: false, error: "integralDiverges" });
    expect(home("int(tan(x),x,0,45)", "deg")).toMatchObject({ ok: true });
  });

  it("an assignment of a refused value stores nothing", () => {
    expect(home("g39a:=sum(cos(k),k,1,inf)")).toMatchObject({ ok: false, error: "seriesDiverges" });
    expect(home("g39a").display).toBe("g39a");
    expect(cas("g39b:=sum(cos(k),k,1,inf)")).toMatchObject({ ok: false, error: "seriesDiverges" });
    expect(cas("g39b").text).toBe("g39b");
    expect(cas("g39c:=int(1/x,x,-1,1)")).toMatchObject({ ok: false, error: "integralDiverges" });
    expect(cas("g39c").text).toBe("g39c");
    expect(cas("g39d:=sum(1/k^2,k,1,inf)")).toMatchObject({ ok: true });
    expect(cas("g39d").text).toBe("1/6*pi^2");
    // G305: a limit with no value stores nothing, assigned or stored with =>
    expect(home("g305a:=limit(round(x),x,3/2)")).toMatchObject({ ok: false, error: "noLimit" });
    expect(home("g305a").display).toBe("g305a");
    expect(home("limit(round(x),x,3/2)=>g305b")).toMatchObject({ ok: false, error: "noLimit" });
    expect(home("g305b").display).toBe("g305b");
    expect(cas("g305c:=limit(floor(x),x,1)")).toMatchObject({ ok: false, error: "noLimit" });
    expect(cas("g305c").text).toBe("g305c");
  });

  it("a trig integrand that is not periodic: every pole of the trig part in [a, b] is checked", () => {
    expect(home("int(tan(x)+x,x,2,5)")).toMatchObject({ ok: false, error: "integralDiverges" });
    expect(cas("int(tan(x)+x,x,2,5)")).toMatchObject({ ok: false, error: "integralDiverges" });
    // Giac answers undef here itself; had it given a number (7, say), singular() lists only ±π/2, outside [2, 5], and
    // before the fix the pole at 3π/2 was never looked at.
    expect(refusalOf(giac, "int(tan(x)+x,x,2,5)", "7", 12)).toBe("integralDiverges");
    expect(refusalOf(giac, "int(x*tan(x),x,2,5)", "7", 12)).toBe("integralDiverges");
    // A trig subterm without poles adds no shifts: sin(x)/x keeps its one point (and the sinc case its value).
    expect(refusalOf(giac, "int(sin(x)/x,x,-1,20)", "7", 12)).toBeNull();
  });

  it.each([
    ["sum(1/k^2,k,1,inf)", "1.64493406685"],
    ["sum(cos(k)/k,k,1,inf)", "0.0420195058254"],
    ["sum((-1)^k/k,k,1,inf)", "-0.69314718056"],
    ["int(1/(2+cos(x)),x,0,2*pi)", "3.62759872847"],
    ["int(exp(-x^2),x,-inf,inf)", "1.77245385091"],
    ["int(1/sqrt(x),x,0,1)", "2"],
    ["int(sin(x)/x,x,0,inf)", "1.57079632679"],
    ["sum(1/k!,k,0,inf)", "2.71828182846"],
    // G618 controls: the terms agree with Giac's closed form, or are not checked (a free name, 1/2^k is no rational term)
    ["sum(1/(k*(k+1)),k,1,inf)", "1"],
    ["sum(1/(k^2+1),k,0,inf)", "2.07667404747"],
    ["sum(1/2^k,k,0,inf)", "2"],
    ["sum(1/k,k,1,inf)", "+infinity"],
    ["sum(x^k/k!,k,0,inf)", "exp(x)"],
  ])("keeps %s = %s", (input, shown) => {
    expect(home(input)).toMatchObject({ ok: true, display: shown });
  });

  it("Home: Giac's pair is one value with no digit confirmed and the why-line, never a list", () => {
    const r = home("int(abs(x-sin(10^50)),x,-1,1)");
    expect(r.ok).toBe(true);
    expect(r.items).toBeUndefined();
    expect(r.facts.why).toEqual({ differ: true });
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })).toMatchObject({ mark: "⚠", n: 0 });
    // G46: Giac runs in radians in DEG too, so its exact and numeric answers agree: pi/4 (source: oracle)
    const d = home("int(1/(1+x^2),x,0,1)", "deg");
    expect(d.items).toBeUndefined();
    expect(d.display).toBe("0.785398163397");
    expect(markOf(precisionFacts(d), { format: "STD", digits: 12 })).toMatchObject({ mark: "≈" });
  });

  it("G176f1: a limit left unevaluated (patch 0035) is drawn with its point and side, in CAS and Home, and keeps ⚠", () => {
    // Patch 0035 returned limit(e,x,a,side), which Giac's texprintaslimit draws as a bare \lim (it reads limit(e,x=a[,side]))
    const shown: [string, string, string][] = [
      ["limit(trunc(g176a*x),x,1,-1)", "limit(trunc(g176a*x),x=1,-1)", "\\lim _{x=1^-}\\mathrm{trunc}\\left(\\mathrm{g176a}\\cdot x\\right)"],
      ["limit(trunc(x),x,g176y,1)", "limit(trunc(x),x=g176y,1)", "\\lim _{x=\\mathrm{g176y}^+}\\mathrm{trunc}\\left(x\\right)"],
      ["limit(trunc(sin(1/x)/2),x,0)", "limit(trunc(sin(1/x)/2),x=0)", "\\lim _{x=0}\\mathrm{trunc}\\left(\\frac{\\sin\\left(x^{-1}\\right)}{2}\\right)"],
    ];
    for (const [input, text, latex] of shown) {
      expect(cas(input)).toMatchObject({ ok: true, text, latex, facts: { warn: "unchecked" } });
      const h = home(input);
      expect(h).toMatchObject({ ok: true, display: text, latex, facts: { warn: "unchecked" } });
      expect(markOf(precisionFacts(h), { format: "STD", digits: 12 })?.mark).toBe("⚠");
    }
  });

  it("CAS: Giac's pair is shown as Giac's text, both answers, with ⚠", () => {
    const r = cas("int(abs(x-sin(10^50)),x,-1,1)");
    expect(r).toMatchObject({ ok: true, approximate: true, facts: { warn: "unchecked", why: { differ: true } } });
    expect(r.numeric).toBeUndefined();
    expect(r.text).toMatch(/^\[.*,1\.35506364264\]$/);
  });

  // G615 (F427): the check reads the integration variable free of the user's assumption: Giac's `singular` honours
  // assume(x>0) and lists no pole at 0, so the principal value 0 of an odd integrand stood.
  const assumed = <T,>(assumption: string, run: () => T): T => {
    giac.eval(assumption);
    try {
      return run();
    } finally {
      giac.eval("purge(x)");
    }
  };
  it("G615: after assume(x>0) a symmetric interval of an odd integrand with Giac's 0 is still refused", () => {
    assumed("assume(x>0)", () => {
      for (const f of ["cos(x)/x", "1/x", "1/x^3", "1/tan(x)", "1/sin(x)^3", "sin(x)/x^4"]) {
        expect(refusalOf(giac, `int(${f},x,-1,1)`, "0", 12), f).toBe("integralDiverges");
      }
    });
  });
  it("G615: Home and CAS refuse int(1/x,x,-1,1) after assume(x>0); the controls keep their values", () => {
    const h = new EngineHost(giac, bridge);
    const settings = { ...defaultHomeSettings, budgetSteps: 20 * defaultHomeSettings.budgetSteps };
    try {
      expect(h.home("assume(x>0)", settings).result.ok).toBe(true);
      expect(h.home("int(1/x,x,-1,1)", settings).result).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(h.home("int(cos(x)/x,x,-1,1)", settings).result).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(h.cas("int(1/x,x,-1,1)", defaultCasSettings).result).toMatchObject({ ok: false, error: "integralDiverges" });
      expect(h.home("int(1/(1+x^2),x,-1,1)", settings).result).toMatchObject({ ok: true, display: "1.57079632679" });
      expect(h.home("int(abs(x),x,-1,1)", settings).result).toMatchObject({ ok: true, display: "1" });
      expect(h.home("int(exp(-x*t),t,0,inf)", settings).result).toMatchObject({ ok: true, display: "1/x" });
      expect(h.home("int(1/x,x,-1,2)", settings).result).toMatchObject({ ok: false, error: "integralDiverges" });
    } finally {
      giac.eval("purge(x)");
    }
  });
});
