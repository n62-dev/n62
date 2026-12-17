// SPDX-License-Identifier: GPL-3.0-or-later
// G838 (hunt 2026-12-07): Solve and the Function app accept a root bracketed by a sign change of a finite, continuous f
// when f′ or f″ has no number at W (Γ″ holds Psi(x,1), ψ and besselJ have none at W digits, ζ″ a 1E-31 imaginary part)
// or f is a double (Giac's cdfs). Before, each was refused as "1 sign change(s) without a root (pole, jump or
// underflow)". The values are source: oracle (mpmath 1.3, mp.dps 40, findroot, checked at 60; tests/golden/solve.yaml's
// g838 rows hold the same expressions).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { decimalFromString, roundSignificant } from "./format.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { infoText } from "../i18n/enInfo.ts";

const settings = (digits: number) => ({ ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) });

/** [equation, guess, the root to 32 digits]. */
const ROOTS: [string, string, string][] = [
  ["Gamma(x)=100", "5", "5.8925186963437728086837873777406"],
  ["chisquare_cdf(3,x)=0.5", "2", "2.365973884375338266139162601265"],
  ["Beta(x,2)=0.1", "3", "2.7015621187164243432441088373109"],
  ["Zeta(x)=2", "1.5", "1.7286472389981836181351030102977"],
  ["besselJ(x,0)=0", "2", "2.4048255576957727686216318793265"],
  ["factorial(x)=100", "4", "4.8925186963437728086837873777406"],
  ["Psi(x)=1", "3", "3.2031714683769310692944815249115"],
  ["besselY(x,0)=0", "1", "0.89357696627916752158488710205834"],
  ["student_cdf(5,x)=0.975", "2", "2.5705818356363155146962462174396"],
  ["fisher_cdf(3,10,x)=0.95", "3", "3.7082648190468444853881904385736"],
  ["gammad_cdf(2,1,x)=0.5", "1", "1.6783469900166606534128845120945"],
  ["betad_cdf(2,3,x)=0.5", "0.3", "0.38572756813238954827550275115735"],
];

describe.skipIf(!giacAvailable())("a root whose f′ or f″ has no number at W (G838)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });

  const solve = (eq: string, guess: string, digits: number) =>
    host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: [guess] }, settings(digits));

  it.each(ROOTS)("%s from %s: found, every confirmed digit right, never called a pole", (eq, guess, truth) => {
    for (const digits of [12, 20]) {
      const o = solve(eq, guess, digits);
      expect(o.ok, infoText(o.info)).toBe(true);
      expect(infoText(o.info)).not.toMatch(/pole/);
      const r = o.roots[0]!.result;
      const n = Math.min(r.facts.reliableDigits ?? digits, digits);
      expect(n, `${eq} at ${digits} digits: ${r.display}`).toBeGreaterThanOrEqual(11);
      expect(roundSignificant(r.value!.re, n), `${eq} at ${digits} digits: ${r.display}, ${n} confirmed`).toEqual(roundSignificant(decimalFromString(truth, 60)!, n));
    }
  });

  it("a double-only f confirms at most its own digits (⚠ n at 20 digits)", () => {
    const r = solve("student_cdf(5,x)=0.975", "2", 20).roots[0]!.result;
    expect(r.facts.reliableDigits).toBeLessThanOrEqual(14);
  });

  // Fix round 1: f counted as a double from how Giac printed a value (≤ 17 digits), not from bridge-3's flag (P20). The
  // search meets f = -1 at x < 5, an exact integer: the MPFR f was then narrowed as a double, ⚠ 17 or fewer at 20 digits.
  it("an MPFR f with an integer-valued piece is no double: all 20 digits confirmed", () => {
    const o = solve("when(x<5,-1,Gamma(x)-100)=0", "5.1", 20);
    expect(o.ok, infoText(o.info)).toBe(true);
    const r = o.roots[0]!.result;
    expect([r.display, o.warn]).toEqual(["5.8925186963437728087", false]);
    expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(20);
  });

  it("Γ is a number at W: Γ(x)=100 keeps all 30 digits", () => {
    const r = solve("Gamma(x)=100", "5", 30).roots[0]!.result;
    expect(r.display).toBe("5.89251869634377280868378737774");
    expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(30);
  });

  it("the Function app: Root, Extremum and Intersection of Γ", () => {
    const s = settings(12);
    const root = host.analyze({ kind: "root", f: "Gamma(x)-100", x0: "5" }, s);
    expect([root.ok, root.x?.display, infoText(root.info)]).toEqual([true, "5.89251869634", expect.not.stringMatching(/pole/)]);
    const ext = host.analyze({ kind: "extremum", f: "Gamma(x)", x0: "1.5" }, s); // oracle: findroot(digamma, 1.46)
    expect([ext.ok, ext.x?.display, ext.y?.display, ext.extremum]).toEqual([true, "1.46163214497", "0.885603194411", "min"]);
    const cut = host.analyze({ kind: "intersection", f: "Gamma(x)", g: "100", x0: "5" }, s);
    expect([cut.ok, cut.x?.display, cut.y?.display]).toEqual([true, "5.89251869634", "100"]);
  });

  // Fix round 2: the info line named "f′ or f″ has no number there" for a double f too, whose f′ (the pdf) is a number.
  it("the info line names the reason that applied", () => {
    expect(infoText(solve("chisquare_cdf(3,x)=0.5", "2", 12).info)).toMatch(/narrowed on the signs of f \(f is a double\)/);
    expect(infoText(solve("Gamma(x)=100", "5", 12).info)).toMatch(/narrowed on the signs of f \(f′ or f″ has no number there\)/);
  });

  // Fix round 2: a double-only f (Psi has a number only in doubles): f″ and f(x ± dl) have none at W, so the label fell
  // through to "flat" (inflection). The audit's besselJ(x,0) is refused on this engine (Giac has no derivative of it).
  it.each([
    ["x*Psi(x)", "0.3", "0.216098745313", "-1.05809296486", "min"], // oracle: findroot(digamma(t)+t*psi(1,t), 0.22); f″ 2.18
    ["Psi(x)-x^2", "0.9", "0.924082037993", "-1.56346221571", "max"], // oracle: findroot(psi(1,t)-2t, 0.92); f″ -4.98
  ])("Extremum of %s from %s: min or max, never an inflection", (f, x0, x, y, kind) => {
    const ext = host.analyze({ kind: "extremum", f, x0 }, settings(12));
    expect([ext.ok, ext.x?.display, ext.y?.display, ext.extremum], infoText(ext.info)).toEqual([true, x, y, kind]);
    expect(infoText(ext.info)).not.toMatch(/inflection/);
  });

  // Controls: true poles are still refused and named; an integer root still goes through the CAS snap.
  it.each([
    ["1/(x-1)=0", "0.5"],
    ["1/besselJ(x,0)=0", "2"], // f in doubles: its poles are J0's zeros
  ])("control: %s from %s has only poles, still refused and named", (eq, guess) => {
    const o = solve(eq, guess, 12);
    expect(o.ok).toBe(false);
    expect(infoText(o.info)).toMatch(/pole/);
  });

  it("control: Γ's poles at 0 and -1 are refused (f″ holds Psi(x,1))", () => {
    const r = host.analyze({ kind: "root", f: "Gamma(x)", x0: "-0.5", lo: "-1.5", hi: "0.5" }, settings(12));
    expect(r.ok).toBe(false);
    expect(infoText(r.info)).toMatch(/pole/);
  });

  it("control: Γ(x)=24 snaps to 5 through the CAS", () => {
    const o = solve("Gamma(x)=24", "4.5", 12);
    expect([o.ok, o.roots[0]?.result.display]).toEqual([true, "5"]);
    expect(infoText(o.info)).toMatch(/exact root \(checked by CAS\)/);
  });
});
