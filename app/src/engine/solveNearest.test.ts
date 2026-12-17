// SPDX-License-Identifier: GPL-3.0-or-later
// G843 (hunt 2026-12-07): Solve and the Function app answer the root nearest the guess (types.ts, AnalysisRequest), not
// one a Newton jump or a first bracket step of |x0|·1e-2 lands on far away. The values are source: oracle (mpmath 1.3,
// mp.dps 50: π/2 + 24π, atan(10^6) + 28π, π/2 + kπ with k = nint((10^15 − π/2)/π); the neighbours of each are 2π, π
// or 3 away, so a wrong root fails the comparison at once).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { decimalFromString, roundSignificant } from "./format.ts";
import type { HomeResult } from "./types.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { infoText } from "../i18n/enInfo.ts";

const settings = (digits: number) => ({ ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) });

/** Every confirmed digit of `r` (at least `min`) agrees with `truth`. */
const agrees = (r: HomeResult | undefined, truth: string, digits: number, min: number) => {
  expect(r?.value, r?.display).toBeDefined();
  const n = Math.min(r!.facts.reliableDigits ?? digits, digits);
  expect(n, r!.display).toBeGreaterThanOrEqual(min);
  expect(roundSignificant(r!.value!.re, n), `${r!.display}, ${n} confirmed`).toEqual(roundSignificant(decimalFromString(truth, 60)!, n));
};

describe.skipIf(!giacAvailable())("the root nearest the guess (G843)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });

  const solve = (eq: string, guess: string, digits = 12) =>
    host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: [guess] }, settings(digits));

  it("sin(x)=1 from 80: the touch root 76.97, not 64.40 (Newton jumped 18 to the left)", () => {
    const o = solve("sin(x)=1", "80");
    expect(o.ok, infoText(o.info)).toBe(true);
    agrees(o.roots[0]!.result, "76.969020012949934342334762890347820662830650284690", 12, 6);
  });

  it("tan(x)=10^6 from 89: 89.5353896273 next to the pole, not 16356.7", () => {
    const o = solve("tan(x)=10^6", "89");
    expect(o.ok, infoText(o.info)).toBe(true);
    agrees(o.roots[0]!.result, "89.535389627309107296518669756798965532952661358381", 12, 11);
  });

  it("Extremum of sin(x) from 10^15: 0.54 below the guess, not 1E13 away", () => {
    const r = host.analyze({ kind: "extremum", f: "sin(x)", x0: "10^15" }, settings(20));
    expect(r.ok, infoText(r.info)).toBe(true);
    agrees(r.x, "999999999999999.46109820972478402132794010366787582", 20, 16);
  });

  // Controls: one root, found as before.
  it.each([
    ["x^2=2", "1", "1.4142135623730950488016887242097"],
    ["exp(x)=10^300", "1", "690.77552789821370520539743640531"],
    ["(x-5)^2=0", "0", "5"],
    ["x^3=27", "100", "3"],
  ])("control: %s from %s", (eq, guess, truth) => {
    const o = solve(eq, guess);
    expect(o.ok, infoText(o.info)).toBe(true);
    agrees(o.roots[0]!.result, truth, 12, 11);
  });
});
