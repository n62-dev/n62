// SPDX-License-Identifier: GPL-3.0-or-later
// G878 (patch 0100): a stopped input must not leave a branch-cut proof of patches 0033 and 0096 unproved. (1) Giac's
// integrate0 left keep_acosh_asinh set when the integral stopped, so acosh(-2) stayed as typed in every later input and
// Home showed sqrt(exp(3*acosh(-2))) as the conjugate. (2) A proof cut short by the step budget read as "not proved" and
// ln kept its argument, whose evalf takes the side of the rounding noise. The values are precision.yaml's
// g175-sqrt-exp-3acosh-neg2-12 and g869-sqrt-inv-exp-5-acosh-neg2-12 (derived).
import { beforeEach, describe, expect, it } from "vitest";
import { withFastClock } from "../../scripts/golden-speed.ts";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, type HomeSettings } from "./homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";

const STOPPER = "int((cosh(x))^tanh(x),x,0,1)";
const CUTS = [
  { input: "sqrt(exp(3*acosh(-2)))", right: "7.20976852011*i" },
  { input: "sqrt(1/exp(5*acosh(-2)))", right: "0.0371647427631*i" },
];

describe.skipIf(!giacAvailable())("G878: a branch-cut proof after a stopped input", () => {
  let host: EngineHost;
  let raw: (input: string) => string;
  beforeEach(async () => {
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    host = new EngineHost(giac, L.bridge);
    raw = (input) => giac.eval(input);
  });

  const home = (input: string, s: Partial<HomeSettings> = {}) => host.home(input, { ...defaultHomeSettings, ...s }).result;
  /** The right value or a refusal; with no stop before, `ok` too. */
  const rightOrRefused = (): void => {
    for (const { input, right } of CUTS) {
      const r = home(input);
      if (r.ok) expect(r.display, input).toBe(right);
    }
  };

  it("control: with no stopped input first", () => {
    for (const { input, right } of CUTS) expect(home(input).display, input).toBe(right);
  });

  it("after an input the clock stopped (a clock 16× fast, as a slow phone's)", async () => {
    await withFastClock(16, async () => {
      expect(home(STOPPER).error).toBe("timeout");
      rightOrRefused();
    });
  });

  /** The stopper cut short by a step budget, and the proof that it was: unevaluated, the budget used up. Home's own
   *  result under a budget does not show a stop (it falls to the numeric value). */
  const stopBySteps = (): void => {
    raw("ckbudget 20000");
    expect(raw(STOPPER)).toBe("integrate(cosh(x)^(tanh(x)),x,0,1)");
    expect(Number(raw("ckcount"))).toBeGreaterThan(20000);
    raw("ckbudget 0");
  };

  it("after an input the step budget stopped", () => {
    stopBySteps();
    for (const { input, right } of CUTS) expect(home(input).display, input).toBe(right);
  });

  it("leaves acosh evaluating after a stopped integral", () => {
    const clean = raw("acosh(-2)");
    stopBySteps();
    expect(raw("acosh(-2)")).toBe(clean);
  });

  // One input, so caseval's reset at its start cannot help: int("a",x) throws inside integrate0_ and the input catches it.
  it("leaves acosh evaluating after an integral that threw and was caught in the same input", () => {
    raw("Digits:=40");
    const inputs = ["acosh(-2)", "evalf(sqrt(exp(3*acosh(-2))))", "evalf(ln(2*exp(3*acosh(-2))))"];
    // every clean value before the first throw: without the patch the flag it leaves would spoil them too
    const clean = inputs.map(raw);
    for (const [k, input] of inputs.entries()) {
      expect(raw(`try { int("a",x) } catch (err) { 0 }:; ${input}`), input).toBe(`"Done",${clean[k]}`);
    }
    expect(raw('int("a",x)')).toMatch(/^GIAC_ERROR/);
  });

  // A proof cut short at every step of the evaluation: the value or Giac's interrupt, never the input kept as typed.
  // Below 5 steps Giac's parser is stopped and the engine throws (stock), which Home's budget never is.
  it.each(["sqrt(exp(3*acosh(-2)))", "ln(exp(3*acosh(-2)))", "ln(2*exp(3*acosh(-2)))"])(
    "a step budget that ends inside %s gives no kept form",
    (input) => {
      raw("ckevery 10");
      const clean = raw(input);
      const steps = Number(raw("ckcount"));
      expect(steps).toBeGreaterThan(5);
      const other = new Set<string>();
      for (let k = 5; k <= steps + 2; k++) {
        raw(`ckbudget ${k}`);
        const out = raw(input);
        raw("ckbudget 0");
        if (out !== clean && !out.startsWith("GIAC_ERROR")) other.add(`${k}: ${out}`);
      }
      expect([...other]).toEqual([]);
    },
  );
});
