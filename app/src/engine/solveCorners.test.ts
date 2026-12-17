// SPDX-License-Identifier: GPL-3.0-or-later
// G844 (hunt 2026-12-07): Solve's and the Plot's info lines say what was found, and the corners floor, sign and abs are
// answered. Every expected value is derived (each case says how); no oracle digits are needed.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { infoText } from "../i18n/enInfo.ts";
import type { AnalysisRequest } from "./types.ts";
import { nearFraction } from "./solveCorners.ts";

const s = defaultHomeSettings;
const NAMED = /sign change\(s\) without a root/;

describe("nearFraction (G844): a simple fraction near a double, no Giac exact() (G605)", () => {
  it("finds p/q (q ≤ 10^5) within 1E-13, and nothing else", () => {
    expect(nearFraction(1 / 3)).toBe("1/3");
    expect(nearFraction(-22 / 7)).toBe("-22/7");
    expect(nearFraction(0.3333333333333333 + 1e-17)).toBe("1/3");
    expect(nearFraction(2)).toBeUndefined(); // an integer is the nearest-integer candidate already
    expect(nearFraction(Math.PI)).toBeUndefined(); // derived: the convergents with q ≤ 10^5 (355/113, 312689/99532) are ≥ 3E-11 away
    expect(nearFraction(1e-18)).toBeUndefined();
    expect(nearFraction(0)).toBeUndefined();
  });
});

describe.skipIf(!giacAvailable())("Solve's and the Plot's info lines, and the floor, sign and abs corners (G844)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const solve = (eq: string, guess: string) => host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: [guess] }, s);
  const plot = (req: AnalysisRequest) => host.analyze(req, s);

  describe("only real sign changes are counted", () => {
    it("Extremum of exp(x): no sign change at all (before: 44, its underflow zeros counted)", () => {
      // derived: exp′ = exp > 0 everywhere
      const r = plot({ kind: "extremum", f: "exp(x)", x0: "0" });
      expect(r.ok).toBe(false);
      expect(infoText(r.info)).not.toMatch(NAMED);
    });
    it("Intersection of x² and x²+10^-20: no sign change (before: 4, rounding noise of x²−x² counted)", () => {
      // derived: the difference is the constant −10^-20
      const r = plot({ kind: "intersection", f: "x^2", g: "x^2+10^-20", x0: "1" });
      expect(r.ok).toBe(false);
      expect(infoText(r.info)).not.toMatch(NAMED);
    });
  });

  describe("a removable singularity says so (G823's wording)", () => {
    it("Solve (x²−1)/(x−1)=2 has no root: the hole at 1 (before: the root 1)", () => {
      // derived: (x²−1)/(x−1) = x+1 for x ≠ 1, so the equation holds only in the limit x → 1
      const r = solve("(x^2-1)/(x-1)=2", "0");
      expect(r).toMatchObject({ ok: false, error: "no-root" });
      expect(infoText(r.info)).toMatch(/^no root \(removable singularity at 1\)/);
    });
    it("the Plot's Root of (x²−1)/(x−1)−2 too", () => {
      const r = plot({ kind: "root", f: "(x^2-1)/(x-1)-2", x0: "0" });
      expect(r.ok).toBe(false);
      expect(infoText(r.info)).toMatch(/^no root \(removable singularity at 1\)/);
    });
    it("control: a root 10^-20 from the hole is still a root", () => {
      // derived: x+1 = 2+10^-20 at x = 1+10^-20 ≠ 1
      const r = solve("(x^2-1)/(x-1)=2+10^-20", "0");
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.roots[0]!.result.display).toBe("1");
    });
  });

  describe("the corners are answered", () => {
    it("Root of floor(x) from 0.5: 0.5, on an interval of roots", () => {
      // derived: floor(1/2) = 0 (and floor is 0 on all of [0, 1))
      const r = plot({ kind: "root", f: "floor(x)", x0: "0.5" });
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.x!.display).toBe("0.5");
      expect(r.y!.display).toBe("0");
      expect(infoText(r.info)).toMatch(/interval/);
    });
    it("Root of sign(x−1/3) from 0: 1/3, exact", () => {
      // derived: sign(0) = 0 at x = 1/3; sign(x−1/3) = ±1 elsewhere
      const r = plot({ kind: "root", f: "sign(x-1/3)", x0: "0" });
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.x!.display).toBe("0.333333333333");
      expect(infoText(r.info)).toMatch(/exact root/);
    });
    it("Extremum of abs(x): the minimum 0 at the corner 0", () => {
      // derived: |x| ≥ 0 = |0|; f′ = |x|/x has no value at 0
      const r = plot({ kind: "extremum", f: "abs(x)", x0: "0.3" });
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.x!.display).toBe("0");
      expect(r.y!.display).toBe("0");
      expect(r.extremum).toBe("min");
      expect(infoText(r.info)).toMatch(/corner/);
    });
    it("Extremum of 3−abs(x−2): the maximum 3 at the corner 2", () => {
      // derived: 3−|x−2| ≤ 3 = f(2)
      const r = plot({ kind: "extremum", f: "3-abs(x-2)", x0: "1" });
      expect(r.ok, infoText(r.info)).toBe(true);
      expect(r.x!.display).toBe("2");
      expect(r.y!.display).toBe("3");
      expect(r.extremum).toBe("max");
    });
  });

  it.each([
    // derived: √|x| ≥ 0 = f(0), a cusp (f′ → ∓∞)
    ["sqrt(abs(x))", "0.3", "0", "min"],
    // derived: f = −2|x − 1/3| + (x − 1/3)² < 0 for 0 < |x − 1/3| < 2
    ["-2*abs(x-1/3)+(x-1/3)^2", "0.4", "0.333333333333", "max"],
  ])("control: Extremum of %s from %s: the corner %s, a %s", (f, x0, x, kind) => {
    const r = plot({ kind: "extremum", f, x0, lo: "-0.5", hi: "1" });
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.x!.display).toBe(x);
    expect(r.extremum).toBe(kind);
    expect(infoText(r.info)).toMatch(/corner/);
  });

  it("Extremum of abs(x²−1) from 0.8: the nearer corner 1, not the maximum at 0", () => {
    // derived: |x²−1| ≥ 0 = f(1); 1 is 0.2 from the guess, the maximum 0 is 0.8 away
    const r = plot({ kind: "extremum", f: "abs(x^2-1)", x0: "0.8" });
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.x!.display).toBe("1");
    expect(r.extremum).toBe("min");
  });

  describe("G844f1: a turning point of f near the corner does not turn the kind around", () => {
    it.each([
      // derived: with u = |x−10000|, f = u·(u − 1/200) is 0 at u = 0 and negative for 0 < u < 1/200: a local maximum at 10000
      ["abs(x-10000)*(abs(x-10000)-1/200)", "10000.0005", "9999.999", "10000.001", "10000", "max"],
      // derived: the negative of the case above: a local minimum at 10000
      ["-abs(x-10000)*(abs(x-10000)-1/200)", "10000.0005", "9999.999", "10000.001", "10000", "min"],
      // derived: |x|·(|x| − 10^-7) is 0 at 0 and negative for 0 < |x| < 10^-7: a local maximum at 0
      ["abs(x)*(abs(x)-10^(-7))", "10^(-8)", "-3*10^(-8)", "3*10^(-8)", "0", "max"],
      // derived: f′ → −0.631 from the right: a local maximum at 0, though f′ > 0 from about 10^-200 on and falls only 9 % from 10^-30 to 10^-42
      ["abs(x)^(1001/1000)-631/1000*abs(x)", "10^(-201)", "-3*10^(-201)", "3*10^(-201)", "0", "max"],
      // derived: the negative of the case above: a local minimum at 0
      ["-abs(x)^(1001/1000)+631/1000*abs(x)", "10^(-201)", "-3*10^(-201)", "3*10^(-201)", "0", "min"],
      // derived: f = 10^-50 − |x| for |x| ≤ 10^-50: a local maximum at 0, with f′ exactly +1 from 10^-50 on
      ["abs(abs(x)-10^(-50))", "10^(-8)", "-3*10^(-8)", "3*10^(-8)", "0", "max"],
    ])("Extremum of %s from %s: the %s..%s answer is the true kind or none", (f, x0, lo, hi, c, kind) => {
      const r = plot({ kind: "extremum", f, x0, lo, hi });
      if (r.ok && r.x!.display === c) expect(r.extremum, infoText(r.info)).toBe(kind);
    });
  });

  it("G844f1: a turning point nearer the corner than any distance f is asked at: no corner, the sign change named", () => {
    // derived: f = |x|^(11/10) − 10^-20·|x| has f′ → −10^-20 from the right: a local maximum at 0, though f′ > 0 from 10^-199 on
    const r = plot({ kind: "extremum", f: "abs(x)^(11/10)-10^(-20)*abs(x)", x0: "10^(-201)", lo: "-3*10^(-201)", hi: "3*10^(-201)" });
    expect(r.ok, infoText(r.info)).toBe(false);
    expect(infoText(r.info)).toMatch(NAMED);
  });

  describe("controls: true poles and jumps are still named", () => {
    it.each([
      ["1/x", "1"], // derived: 1/x is never 0; its sign changes at the pole 0
      ["floor(x)-1/2", "0.3"], // derived: floor(x)−1/2 is ±1/2 and more; it jumps from −1/2 to 1/2 at 1
      ["1/(x-1/3)", "0.5"], // derived: never 0; the pole 1/3 next to a fraction candidate
    ])("Root of %s from %s: no root, the sign change named", (f, x0) => {
      const r = plot({ kind: "root", f, x0 });
      expect(r.ok).toBe(false);
      expect(infoText(r.info)).toMatch(NAMED);
    });
    it("Extremum of 1/abs(x): f′ changes sign at 0, where f has no value: no extremum", () => {
      // derived: 1/|x| → ∞ at 0, no minimum or maximum there
      const r = plot({ kind: "extremum", f: "1/abs(x)", x0: "0.3" });
      expect(r.ok).toBe(false);
      expect(infoText(r.info)).toMatch(NAMED);
    });
    it("Root of exp(x) from 0: its underflow zeros are no interval of roots", () => {
      // derived: exp(x) > 0 everywhere
      const r = plot({ kind: "root", f: "exp(x)", x0: "0" });
      expect(r.ok).toBe(false);
    });
  });
});
