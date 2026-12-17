// SPDX-License-Identifier: GPL-3.0-or-later
// G839 (hunt 2026-12-07): the Function app's Area said "the integral does not converge" for 1/x^0.99 on 0..1 (true 100)
// when Giac's exact integral ran past EXACT_INT_S and neither Romberg nor Gauss quadrature gave a number; nothing had
// proved the divergence. When no step gives a value the Area now takes Home's integral road once, else says "No value
// found"; the divergence text comes only from converge.ts's refusal.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import { enEngine } from "../i18n/enEngine.ts";
import type { AnalysisResult } from "./types.ts";
import { infoText } from "../i18n/enInfo.ts";

/** [f, a, b, true value]: ∫₀¹ x^(−p) dx = 1/(1 − p) for p < 1 (source: derived; oracle v1.py of the hunt: 100). */
const CONVERGENT: [string, string, string, string][] = [
  ["1/x^0.99", "0", "1", "100"],
  ["1/x^0.999", "0", "1", "1000"],
];

/** Truly divergent: refused with Home's reason (converge.ts). ∫ 1/x and 1/x² across 0, ∫₀¹ x^(−1.01) (source: derived). */
const DIVERGENT: [string, string, string][] = [
  ["1/x", "-1", "1"],
  ["1/x^2", "-1", "1"],
  ["1/x^1.01", "0", "1"],
];

/** A value (⚠ as Home, its digits the true value's) or "No value found"; never a divergence it did not prove. */
const expectValueOrNone = (r: AnalysisResult, truth: string) => {
  expect(infoText(r.info)).not.toMatch(/integral does not converge/i);
  if (!r.ok) {
    expect(infoText(r.info)).toBe(enEngine["error.noValue"]);
    return;
  }
  expect(r.value!.display, infoText(r.info)).toBe(truth);
  expect(r.warn, infoText(r.info)).toBe(true);
};

describe.skipIf(!giacAvailable())("Area never claims a divergence it did not prove (G839)", () => {
  let host: EngineHost;
  /** The same engine as `host`, with Giac's exact integral of the Area (`pasex:=int(…)`) stopped by its timeout, as on a
   *  phone where EXACT_INT_S runs out. */
  let slow: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
    const { giac: real, bridge } = await loadNodeGiac();
    const wrapped = { ...real, eval: (t: string) => (/^pasex:=int\(/.test(t) ? "GIAC_ERROR: interrupted" : real.eval(t)) } as typeof real;
    slow = new EngineHost(wrapped, bridge);
  });
  /** Romberg alone takes ≈ 2 s here; the gate runs every file at once. */
  const SLOW_MS = 60_000;
  const area = (h: EngineHost, f: string, a: string, b: string) => h.analyze({ kind: "area", f, a, b }, defaultHomeSettings);

  it.each(CONVERGENT)("∫ %s on %s..%s: a value or no value, never divergent", (f, a, b, truth) => {
    expectValueOrNone(area(host, f, a, b), truth);
  }, SLOW_MS);

  it.each(CONVERGENT)("∫ %s on %s..%s with the exact integral cut: Home's road", (f, a, b, truth) => {
    expectValueOrNone(area(slow, f, a, b), truth);
  }, SLOW_MS);

  it.each(DIVERGENT)("control ∫ %s on %s..%s is refused as divergent", (f, a, b) => {
    const r = area(host, f, a, b);
    expect(r.ok).toBe(false);
    expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
  }, SLOW_MS);

  it.each(DIVERGENT)("control ∫ %s on %s..%s with the exact integral cut is still refused (Home's refusal)", (f, a, b) => {
    const r = area(slow, f, a, b);
    expect(r.ok).toBe(false);
    expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
  }, SLOW_MS);
});
