// SPDX-License-Identifier: GPL-3.0-or-later
// G619 (patch 0083; F432, F433): Giac's sum of a rational function, the T6b sweep Σ_{k≥1} 1/(k(ak+b)) for a = 2…6,
// b = 1…7, in Home at 12 digits on one engine. intgab.cc sumab_ps left its local name " sumw" in the variable table on
// every return false (VARS() then listed garbage and a stored A lost its value), in_sumab_int's integer branch gave
// infinity for Σ 1/(k(k+3)), and a fractional shift taken before an integer one threw ("Unable to divide", 3k+1), never
// returned (3k+4) or overflowed the stack (5k+4). Each sum is now right or refused by G618 (sumcheck.ts), none is wrong,
// none takes 2 s, and the table keeps A and gains no name. G619f1: each ends on Home's exact path, within its step budget
// (not the clock: A20); the a = 5 sums cost 537,000 checks, past the budget, until their divergent partial fractions
// were summed to ±∞ at once (run 1935: 5k+7 ran three times, 2.6 s under load).
// Expected values derived: Σ_{k≥1} 1/(k(ak+b)) = (ψ(1+b/a)+γ)/b (mpmath digamma at 30 digits, 17 shown here).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import type { GiacApi } from "./host.ts";

// [a, b, (psi(1+b/a)+euler_gamma)/b]
const SWEEP: readonly [number, number, number][] = [
  [2, 1, 0.61370563888010938], [2, 2, 0.5], [2, 3, 0.42679076851559202], [2, 4, 0.375], [2, 5, 0.33607446110935521], [2, 6, 0.30555555555555556], [2, 7, 0.28086951303729454],
  [3, 1, 0.44518188488072654], [3, 2, 0.37949062455747219], [3, 3, 0.33333333333333333], [3, 4, 0.29879547122018163], [3, 5, 0.27179624982298888], [3, 6, 0.25], [3, 7, 0.23196475906459359],
  [4, 1, 0.34976213152526745], [4, 2, 0.30685281944005469], [4, 3, 0.27489603948279801], [4, 4, 0.25], [4, 5, 0.22995242630505349], [4, 6, 0.21339538425779601], [4, 7, 0.19944524141099506],
  [5, 1, 0.28817576830934457], [5, 2, 0.25791556015820836], [5, 3, 0.23442103922500304], [5, 4, 0.2155517745488486], [5, 5, 0.2], [5, 6, 0.18691818360711298], [5, 7, 0.175730976371733],
  [6, 1, 0.24508815952661807], [6, 2, 0.22259094244036327], [6, 3, 0.20456854629336979], [6, 4, 0.1897453122787361], [6, 5, 0.17729725044585432], [6, 6, 0.16666666666666667], [6, 7, 0.15746157380992503],
];

describe.skipIf(!giacAvailable())("G619: Σ 1/(k(ak+b)) on the real engine", () => {
  let host: EngineHost;
  let giac: GiacApi;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    giac = L.giac;
    host = new EngineHost(L.giac, L.bridge);
  });

  it("each of the 35 sums is right or refused, on the exact path, within 2 s, and the variable table is kept", { timeout: 300_000 }, () => {
    expect(host.home("A:=5", defaultHomeSettings).result.ok).toBe(true);
    const before = giac.eval("VARS()");
    const wrong: string[] = [];
    const slow: string[] = [];
    const overBudget: string[] = [];
    let refused = 0;
    for (const [a, b, right] of SWEEP) {
      const input = `sum(1/(k*(${a}*k+${b})),k,1,inf)`;
      const t0 = performance.now();
      const r = host.home(input, defaultHomeSettings).result;
      const ms = performance.now() - t0;
      if (ms > 2000) slow.push(`${input} ${Math.round(ms)} ms`);
      if (r.path !== "exact") overBudget.push(`${input} ${r.path}`);
      if (!r.ok && r.error === "sumUnchecked") refused++;
      else if (!r.ok || Math.abs(Number(r.display) - right) > 1e-11 * right) wrong.push(`${input} = ${r.display} (right ${right})`);
    }
    expect(wrong).toEqual([]);
    expect(overBudget).toEqual([]);
    expect(slow).toEqual([]);
    // Every name is still there and none is garbage (the host's own pas* names may join: pasd of its double fallback).
    const names = (t: string): string[] => t.replace(/^\[|\]$/g, "").split(",");
    const after = names(giac.eval("VARS()"));
    expect(after.filter((n) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(n))).toEqual([]);
    expect(names(before).filter((n) => !after.includes(n))).toEqual([]);
    expect(after.filter((n) => !names(before).includes(n) && !n.startsWith("pas"))).toEqual([]);
    expect(host.home("A", defaultHomeSettings).result.display).toBe("5");
    // With patch 0083 none is refused: 29 closed forms and the six a = 5 (b ≠ 5) as Psi through intg.cc's sum.
    expect(refused).toBe(0);
  });
});
