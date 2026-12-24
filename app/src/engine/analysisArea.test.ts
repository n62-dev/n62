// SPDX-License-Identifier: GPL-3.0-or-later
// G70 (backlog F56, hunt N6): the Function app's Area refuses only where Home refuses. Romberg's undef (a sample where
// the integrand is undefined) says nothing about convergence.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import { enEngine } from "../i18n/enEngine.ts";
import { infoText } from "../i18n/enInfo.ts";

describe.skipIf(!giacAvailable())("Area refuses only where Home refuses (G70)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = (await nodeHost());
  });
  const area = (f: string, a: string, b: string) => host.analyze({ kind: "area", f, a, b }, defaultHomeSettings);

  it.each([
    ["ln(x)", "0", "1", "-1"], // source: oracle (mpmath quad)
    ["x*ln(x)", "0", "2", "0.38629436112"], // source: derived (2 ln 2 − 1)
    ["(1-cos(x))/x^2", "-1", "1", "0.972770752471"], // source: oracle (mpmath quad)
  ])("∫ %s on [%s, %s] = %s", (f, a, b, want) => {
    const r = area(f, a, b);
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.value!.display).toBe(want);
  });

  it("1/x on [-1, 1] is still refused with Home's reason", () => {
    const r = area("1/x", "-1", "1");
    expect(r.ok).toBe(false);
    expect(r.error).toBe("no-root");
    expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
  });

  it("Giac's timeout in the divergence check keeps the value with a warning (G70f1)", async () => {
    const { giac: real, bridge } = await loadNodeGiac();
    let checking = false;
    const wrapped = {
      ...real,
      eval: (t: string) => {
        if (/\blimit\(/.test(t)) {
          checking = true;
          return "GIAC_ERROR: interrupted";
        }
        return real.eval(t);
      },
    } as typeof real;
    const h = new EngineHost(wrapped, bridge);
    const r = h.analyze({ kind: "area", f: "ln(x)", a: "0", b: "1" }, defaultHomeSettings);
    expect(checking).toBe(true);
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.warn).toBe(true);
    expect(r.value!.display).toBe("-1");
    expect(infoText(r.info)).toContain("divergence check did not finish");
  });

  it("1/x on 0..1 with the exact integral and the check interrupted (a loaded machine) is refused with Home's words", async () => {
    // run 2184: under load Giac's exact integral (pasex, EXACT_INT_S) and the divergence check timed out, so the refusal
    // came from Romberg's own branch, written in lower case ("the integral does not converge"), not Home's text. The
    // interrupts stand in for the load.
    const { giac: real, bridge } = await loadNodeGiac();
    let checking = false;
    const wrapped = {
      ...real,
      eval: (t: string) => {
        // the exact integral, then both steps of the divergence check (converge.ts: the limit at the pole, ∫|f| near it)
        if (/^(pasex:=int\(|int\(abs\()/.test(t) || /\blimit\(/.test(t)) {
          checking = true;
          return "GIAC_ERROR: interrupted";
        }
        return real.eval(t);
      },
    } as typeof real;
    const r = new EngineHost(wrapped, bridge).analyze({ kind: "area", f: "1/x", a: "0", b: "1" }, defaultHomeSettings);
    expect(checking).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("no-root");
    expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
  });

  describe("G909: a pole on the interval is refused whatever Romberg and gaussquad say (F573 (2))", () => {
    // derived: ∫₀¹ c/x dx = +∞ for every c > 0, so ∫₀¹ (k − c/x) dx = −∞ has no value (Home refuses, converge.ts). Romberg and
    // gaussquad never sample the pole, agree at 3.95, and the exact integral is not a number.
    it.each([
      ["(5-1.05)-10^(-12)/x"],
      ["(5-1.05)-1.5*10^(-15)/x"],
      ["(5-1.05)-10^(-16)/x"],
      ["10^(-16)/x"], // no constant
    ])("Area of %s on 0..1 is refused with Home's reason", (f) => {
      const r = area(f, "0", "1");
      expect(r.ok, infoText(r.info)).toBe(false);
      expect(r.error).toBe("no-root");
      expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
    });

    it.each([
      ["(5-1.05)-1.5*10^(-15)/x", "0.5", "1", "1.975"], // derived: 3.95·0.5 − 1.5E-15·ln 2 = 1.975 − 1.04E-15, shown at 12 digits
      ["1/sqrt(x)", "0", "1", "2"], // source: derived (2√x from 0 to 1)
      ["ln(x)", "0", "1", "-1"], // source: derived (x ln x − x from 0 to 1)
    ])("control: ∫ %s on [%s, %s] = %s still answers", (f, a, b, want) => {
      const r = area(f, a, b);
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.value!.display).toBe(want);
    });
  });
});
