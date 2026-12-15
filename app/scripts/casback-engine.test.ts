// SPDX-License-Identifier: GPL-3.0-or-later
// G805: casback's readers of Giac (tools/probes/casback/engine.ts) on the real engine: `phaseReader` reads a periodic function's argument
// as Giac's part `(expr)[i]…[1]` at the place the value's tree has it, so the tree's child order and Giac's indexing must agree.
import { beforeAll, describe, expect, it } from "vitest";
import { giacAvailable, loadNodeGiac } from "../src/engine/nodeGiac.ts";
import { EngineHost, setGiacHostGlobals } from "../src/engine/host.ts";
import { defaultCasSettings } from "../src/engine/types.ts";
import { phaseReader, rangeReader, realAt } from "../../tools/probes/casback/engine.ts";
import { checkSimplification, type At, type Phase, type Probe, type Range } from "../../tools/probes/casback/check.ts";

describe.skipIf(!giacAvailable())("casback's phase on the real engine (G805)", () => {
  let at: At;
  let phase: Phase;
  let probe: Probe;
  let range: Range;
  beforeAll(async () => {
    const loaded = await loadNodeGiac();
    at = realAt(loaded.bridge);
    phase = phaseReader(loaded.bridge, at);
    range = rangeReader(loaded.bridge);
    probe = (text) => ({ kind: loaded.bridge.value(text, []).kind, unresolved: false });
  });
  const rel = (got: number | null, want: number): number => (got === null ? NaN : got / want);

  it("reads the argument at the tree's place: a quotient, a sum, a negation inside a product", () => {
    expect(rel(phase("tan(x/6.02e-15)", "0.55"), 0.55 / 6.02e-15)).toBeCloseTo(1, 9); // about 9.1e13
    expect(rel(phase("sin(x)+tan(2*x)", "0.55"), 1.1)).toBeCloseTo(1, 9);
    expect(rel(phase("cos(-3*x)/x", "0.8"), 2.4)).toBeCloseTo(1, 9);
  });
  it("reads it under neg and inv, in a nested call and past the first part of a sum", () => {
    expect(rel(phase("-sin(x*1e9)", "0.55"), 5.5e8)).toBeCloseTo(1, 9);
    expect(rel(phase("1/tan(x/1e-9)", "0.55"), 5.5e8)).toBeCloseTo(1, 9);
    expect(rel(phase("x^2+3-cos(x*2e9)", "0.3"), 6e8)).toBeCloseTo(1, 9);
    expect(rel(phase("sin(cos(x)*1e9)", "0.55"), Math.cos(0.55) * 1e9)).toBeCloseTo(1, 9);
    expect(phase("x^2+exp(x)", "0.55")).toBe(0);
  });
  it("the nightly's tan(x/6.02e-15) is not checkable; a simplification that is wrong under 10^8 still fails", () => {
    const v = checkSimplification("tan(x/6.02e-15)", "tan(50000000000000000/301*x)", at, probe, phase);
    expect(v.status).toBe("skip");
    expect(v.detail).toMatch(/^a periodic function's argument is 9\.1\de\+13 at x=/);
    expect(checkSimplification("tan(x)", "tan(2*x)", at, probe, phase).status).toBe("wrong");
    expect(checkSimplification("sin(x)+tan(2*x)", "sin(x)+tan(2*x)+1e-3", at, probe, phase).status).toBe("wrong");
  });
});

describe.skipIf(!giacAvailable())("casback past the double's range on the real engine (G831)", () => {
  let at: At;
  let phase: Phase;
  let range: Range;
  let probe: Probe;
  let cas: (input: string) => string;
  beforeAll(async () => {
    // as scripts/casback.ts sets the engine up: the answers are the host's own, in its radian settings
    setGiacHostGlobals();
    const loaded = await loadNodeGiac();
    const host = new EngineHost(loaded.giac, loaded.bridge);
    cas = (input) => host.cas(input, defaultCasSettings).result.text;
    at = realAt(loaded.bridge);
    phase = phaseReader(loaded.bridge, at);
    range = rangeReader(loaded.bridge);
    probe = (text) => ({ kind: loaded.bridge.value(text, []).kind, unresolved: false });
  });
  const check = (original: string, answer: string) => checkSimplification(original, answer, at, probe, phase, range);

  // source: derived. asinh(e^2000) = 2000 + ln 2 + O(e^-4000) = 2000.69314718056: Giac's rewrite is right, e^2000 > 1.8E308 in doubles
  it("an original that overflows the double is not checkable (nightly 296, seed 20793: asinh(exp(2e3)))", () => {
    const answer = cas("simplify(asinh(exp(2e3)))");
    expect(answer).toBe("ln(sqrt(exp(2000)^2+1)+exp(2000))");
    const v = check("asinh(exp(2e3))", answer);
    expect(v).toEqual({ status: "skip", detail: "exp(2000.0) overflows the double at x=0.3" });
  });
  // source: derived. 6.02E19 is an even integer, so both sides are real and equal; a double holds neither the phase pi*6.02E19 nor the size
  it("a negative base to an integer past 2^53 is not checkable (nightly 296, seed 20793)", () => {
    const answer = cas("simplify((atan(x)/pasdeg)^(0.001*(6.02e22)))");
    expect(answer).toBe("exp(60200000000000000000*ln(atan(x)))");
    const v = check("(atan(x)/pasdeg)^(0.001*(6.02e22))", answer);
    expect(v).toEqual({ status: "skip", detail: "a negative base to an integer past 2^53 (6.02e+19) at x=-0.7" });
  });
  it("each overflowing step is named, and an exact value past 1.8E308 is out of range too", () => {
    for (const e of ["cosh(800.0)-x", "1e200*1e200*x", "10.0^400+x", "x/1e-200/1e-200", "factorial(200.0)*x"]) expect(check(e, "x").detail, e).toMatch(/ overflows the double at x=0\.3$/);
    expect(check("exp(1000)", "x")).toEqual({ status: "skip", detail: "exp(1000) is past the double's range at x=0.3" });
  });
  it("still wrong: a lost sign, a difference at an ordinary point, a pole, a small power of a negative base", () => {
    expect(check("ln(x^2)", "2*ln(x)").status).toBe("wrong");
    expect(check("sin(x)+exp(x)", "sin(x)+exp(x)+1e-3").status).toBe("wrong");
    expect(check("x^3", "abs(x)^3").status).toBe("wrong");
    // 1/0 and ln(0) are poles, not overflows
    expect(check("1/(x-x)", "x").status).toBe("wrong");
    expect(check("ln(x-x)", "x").status).toBe("wrong");
    // exact intermediates past 1.8E308 with a value inside it are Giac's own (no double overflows): a wrong answer still fails
    expect(check("ln(sqrt(exp(2000)^2+1)+exp(2000))", "2000").status).toBe("wrong");
  });
});
