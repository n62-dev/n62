// SPDX-License-Identifier: GPL-3.0-or-later
// G556 (F307, F308): σ's shares are exact before they are evaluated, Home and the unit view, against the real Giac build
// (skipped without one, see nodeGiac.ts). The constants are the Find index's (G80; as constCorr.test.ts).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { MAX_EVAL_DIGITS } from "./numeric.ts";
import { SIGMA_MAX_DIGITS, type ConstEntry } from "./constUnc.ts";
import type { IndexItem } from "../find/types.ts";
import { buildJob } from "../units/build.ts";
import { factorTable } from "../units/factors.ts";
import { isUnitError, type UnitRequest } from "../units/types.ts";

const H = "(662607015*10^(-42))";
const E = "(1602176634*10^(-28))";
const ALPHA = { fine_structure: { value: "7.29735256434E-3", unc: "1.13E-12" } };
const T: Record<string, ConstEntry> = {
  c: { value: "299792458" },
  mu_0: { value: "1.25663706127E-6", unc: "2.0E-16", basis: `(2*${H}*pasl_fine_structure)/(299792458*${E}^2)`, basisLeaves: ALPHA },
  epsilon_0: { value: "8.8541878188E-12", unc: "1.4E-21", basis: `${E}^2/(2*${H}*pasl_fine_structure*299792458)`, basisLeaves: ALPHA },
  Z_0: { value: "376.730313412", unc: "5.9E-8", basis: `(2*${H}*pasl_fine_structure)/(${E}^2)`, basisLeaves: ALPHA },
  G: { value: "6.67430E-11", unc: "0.00015E-11" },
};
const DIMS: Record<string, string> = { c: "m1s-1", mu_0: "A-2kg1m1s-2", epsilon_0: "A2kg-1m-3s4", Z_0: "A-2kg1m2s-3", G: "kg-1m3s-2" };
const ITEMS: IndexItem[] = Object.entries(T).map(([id, e]) => ({ id: `const:${id}`, kind: "const", names: [id], title: id, tier: 0, insert: `\\const{${id}}{${id}}`, dim: DIMS[id]!, ...e }));

it("σ's cap is the value's (numeric.ts MAX_EVAL_DIGITS, which constUnc.ts does not import)", () => {
  expect(SIGMA_MAX_DIGITS).toBe(MAX_EVAL_DIGITS);
});

describe.skipIf(!giacAvailable())("σ's shares are exact before they are evaluated (G556, real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  type Chips = Parameters<EngineHost["home"]>[3];
  const home = (i: string, chips?: Chips, consts?: Record<string, ConstEntry>) => host.home(i, defaultHomeSettings, consts, chips).result;
  const chip = (value: string, unc: string) => ({ value, reliableDigits: null, exact: false, unc });

  // F307: the unit view's 123456789123.456 ± 0.001 m as a chip (its exact value, results.ts chipOf). (x+1)³ − x³ − 3x² is
  // 3x + 1, so σ = 3 · 0.001 = 0.003 (derived), as 3·x + 1 gives; phase-1 gave 0.277 (evalf of the unsimplified share)
  it("F307: (chip+1)³ − chip³ − 3·chip² has 3·chip+1's σ, 0.003", () => {
    const x = { "1": chip("15432098640432/125", "0.001") };
    const r = home("(pasr_1+1)^3-pasr_1^3-3*pasr_1^2", x);
    expect(r.display).toBe("370370367371");
    expect(Number(r.facts.uncSigma)).toBeCloseTo(0.003, 18);
    expect(r.facts.uncSigma).toBe(home("3*pasr_1+1", x).facts.uncSigma);
    expect(r.facts.uncDigits).toBe(14);
  });

  // a chip x = √(123456.789 ± 0.1) (its value to 30 digits, σ = 0.1/(2x)): (x²+1)³ − x⁶ − 3x⁴ − 3x² is 1 for every x, so
  // its derivative is 0 and σ is exactly 0: no σ (derived)
  it("(x²+1)³ − x⁶ − 3x⁴ − 3x² of a chip x with σ is 1, with no σ", () => {
    const r = home("(pasr_1^2+1)^3-pasr_1^6-3*pasr_1^4-3*pasr_1^2", { "1": chip("351.364182864446216166582311676", "0.000142302495355053") });
    expect(r.display).toBe("1");
    expect("uncSigma" in r.facts).toBe(false);
    expect("uncDigits" in r.facts).toBe(false);
  });

  // Z₀/μ₀ is c exactly in the basis (α cancels): σ 0, no σ line (derived); phase-1 gave 5.3E-22
  it("F307: Z₀ ÷ μ₀ is c with no σ", () => {
    const r = home("pasc_Z_0/pasc_mu_0", undefined, T);
    expect(r.display).toBe("299792458");
    expect("uncSigma" in r.facts).toBe(false);
  });

  // (1+G²⁰)^(G⁻²⁰) is e − e·G²⁰/2 + …; σ = |∂f/∂G|·u ≈ e·10·G¹⁹·u = 1.9E-207 (oracle, mpmath: the package's figure,
  // hunt-sigma.md F307); phase-1 gave 4.5E-4 and muted 8 right digits of e
  it("F307: (1+G²⁰)^(G⁻²⁰) is e with σ 1.9E-207, no digit muted", () => {
    const r = home("(1+pasc_G^20)^(pasc_G^(-20))", undefined, T);
    expect(r.display).toBe("2.71828182846");
    expect(Number(r.facts.uncSigma).toPrecision(2)).toBe("1.9e-207");
    expect(r.facts.uncDigits).toBeGreaterThan(200);
  });

  // controls (pass before and after): G·G, σ = 2·G·u = 2.0023E-25 (derived); t10's product as two chips (σ 1.2443,
  // G274's terms; tasks.yaml t10, derived)
  it("controls: G·G and t10's product keep their σ and terms", () => {
    expect(Number(home("pasc_G*pasc_G", undefined, T).facts.uncSigma)).toBeCloseTo(2.00229e-25, 30);
    const r = home("pasr_1*pasr_2", { "1": chip("617/50", "0.05"), "2": chip("16/5", "0.1") });
    expect(Number(r.facts.uncSigma)).toBeCloseTo(1.24432953835, 10);
    expect(r.uncTerms?.map((t) => Number(t.t))).toEqual([expect.closeTo(0.0256, 25), expect.closeTo(1.522756, 25)]);
  });

  describe("the unit view (F308)", () => {
    const units = (formula: string, consts: string[]) => {
      const job = buildJob({ formula, slots: [], consts } as UnitRequest, factorTable(ITEMS));
      if (isUnitError(job)) throw new Error(job.error);
      const q = host.units(job, defaultHomeSettings);
      if (isUnitError(q) || !q.unc) throw new Error(JSON.stringify(q));
      return q.unc;
    };
    // μ₀·ε₀·c² is exactly 1 and Z₀/μ₀ exactly c (oracle 1 ± 0, derived): σ 0, and so every term and the second order 0;
    // phase-1 gave α's term 5.2E-80 and a second order 6.5E-98 (100.0 % on the sheet)
    it("μ₀·ε₀·c² and Z₀ ÷ μ₀: σ 0 and every term 0", () => {
      for (const [f, c] of [["pask1*pask2*pask3^2", ["mu_0", "epsilon_0", "c"]], ["pask1/pask2", ["Z_0", "mu_0"]]] as const) {
        const u = units(f, [...c]);
        expect(u.text, f).toBe("0");
        expect(u.terms?.map((t) => [Number(t.t), Number(t.uy)]), f).toEqual([[0, 0]]);
        expect(Number(u.second), f).toBe(0);
      }
    });
  });
});
