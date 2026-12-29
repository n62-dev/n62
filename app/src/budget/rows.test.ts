// SPDX-License-Identifier: GPL-3.0-or-later
// R328: the uncertainty sheet's rows (docs/archive/mockups/uncertainty-sheet.html sections 2 to 4, variant A), a pure function of
// the history row and G272's model. Sources: the terms of t10 are G271's (units/evaluate.test.ts g01) and the shares of
// rows a and b G272's oracle rows (tests/golden/oracle_budget.py, via budget/model.test.ts); the rest derived by hand:
// a chip of σ 1.2 times (2.000 ± 0.005): t = (2·1.2)² = 5.76, (39.488·0.005)² = 0.0389825536, second 1.2²·0.005² =
// 0.000036, so 99.3 %, 0.7 %, < 0.1 %; three equal terms 33.3 % each (G272 row m); one term alone 100.0 %.
import { afterEach, describe, expect, it } from "vitest";
import type { HistoryItem } from "../state/session.svelte.ts";
import type { UnitRow } from "../units/types.ts";
import { decimalFromString, type DecimalValue } from "../engine/format.ts";
import { latexToGiacInfo } from "../input/latex-to-giac.ts";
import { filledLatex, slotFormula } from "../input/unitFormula.ts";
import { typedInputs, uncRows } from "./rows.ts";
import { NameTable, setNames } from "../engine/nameRegistry.ts";
import { uncHead } from "../views/uncSheet.ts";

const dec = (s: string): DecimalValue => decimalFromString(s) as DecimalValue;
const row = (x: Partial<HistoryItem>): HistoryItem => ({
  id: 1,
  view: "home",
  latex: "",
  status: "done",
  resultLatex: "1",
  text: "1",
  approximate: true,
  value: { re: dec("1"), im: dec("0") },
  facts: { exact: false, reliableDigits: null, inexact: true },
  startedAt: 0,
  ...x,
});
const unitRow = (line: string, input: string, unit: string, unc: Partial<NonNullable<UnitRow["unc"]>>, x: Partial<HistoryItem> = {}): HistoryItem =>
  row({ latex: line, units: { slots: {}, unit, dim: null, dimText: null, unc: { text: "1", shown: "1 ± 1", ...unc }, latex: "", text: "", input }, ...x });
const shown = (t: ReturnType<typeof uncRows>) => t?.rows.map((r) => [r.label, r.uy, r.share]);

const T10 = unitRow("12.34\\pm0.05\\times3.2\\pm0.1", "12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m}", "m²", {
  terms: [{ t: "0.0256", uy: "0.16" }, { t: "1.522756", uy: "1.234" }],
  second: "0.000025",
});
const OVER100 = unitRow("\\sin\\left(0\\pm0.2\\right)", "\\sin\\left(0\\pm0.2\\right)", "", { terms: [{ t: "0.04", uy: "0.2" }], second: "-0.0016" });

describe("R328: the uncertainty sheet's rows (variant A)", () => {
  it("t10: 3.2 ± 0.1 m 1.2 m² 98.3 %, 12.34 ± 0.05 m 0.16 m² 1.7 %, then second order < 0.1 %; no line under them", () => {
    const t = uncRows(T10, false);
    expect(shown(t)).toEqual([
      ["3.2 ± 0.1 m", "1.2 m²", "98.3 %"],
      ["12.34 ± 0.05 m", "0.16 m²", "1.7 %"],
      ["second order", "", "< 0.1 %"],
    ]);
    expect(t?.rows.map((r) => r.second ?? false)).toEqual([false, false, true]);
    expect(t?.rows.map((r) => r.bar)).toEqual([{ width: 98.3 }, { width: 1.7 }, { width: 0 }]);
    expect(t?.rows.some((r) => r.note)).toBe(false);
    expect(t?.lines).toEqual([]);
    expect(t?.columns).toEqual(["Input", "uᵢ", "% of σ²"]);
  });

  it("sin(0 ± 0.2): 104.2 % with its bar ending in the stripe, second order −4.2 %, and the over-100 line", () => {
    const t = uncRows(OVER100, false);
    expect(shown(t)).toEqual([
      ["0 ± 0.2", "0.20", "104.2 %"],
      ["second order", "", "−4.2 %"],
    ]);
    expect(t?.rows.map((r) => r.bar)).toEqual([{ width: 100, over: true }, { width: 4.2, neg: true }]);
    expect(t?.lines).toEqual(["A row can exceed 100 % when the second-order term is negative: it takes σ² below the first-order rows."]);
  });

  it("frac(2.95 ± 0.05), a jump: no rows, the one line saying why", () => {
    const t = uncRows(unitRow("\\operatorname{frac}\\left(2.95\\pm0.05\\right)", "", "", { terms: [{ t: "0.0025", uy: "0.05" }], second: "0", why: "jump" }), false);
    expect(t?.rows).toEqual([]);
    expect(t?.lines).toEqual(["No shares: an input's ± 2σ reaches a jump, where a derivative says nothing about the spread."]);
  });

  it("(0 ± 0.1)², first order 0: no rows, the one line saying why", () => {
    const t = uncRows(unitRow("\\left(0\\pm0.1\\right)^{2}", "", "", { terms: [{ t: "0", uy: "0" }], second: "0.0002", why: "order2" }), false);
    expect(t?.rows).toEqual([]);
    expect(t?.lines).toEqual(["No shares: the first-order part is 0, so all of σ² is the second-order term (shares would read 0 % and 100 %)."]);
  });

  it("a result chip's row (pasr_): its text, 'result chip' under it, and the warn note; the typed input after it", () => {
    // the key's number is its run's (decisions.md pass 199): the label is the line's chip with σ by order, never by it
    const line = "\\res{1}{39.488}\\times\\left(2.000\\pm0.005\\right)";
    const chips = { "res:1": { value: "39.488", unc: "1.2", exact: false, inexact: true as const } };
    const t = uncRows(unitRow(line, "\\res{1}{39.488}\\,\\mathrm{m}^{2}\\times\\left(2.000\\pm0.005\\,\\mathrm{m}\\right)", "m³", {
      terms: [{ key: "pasr_7", t: "5.76", uy: "2.4" }, { t: "0.0389825536", uy: "0.19744" }],
      second: "0.000036",
    }, { chips }), false);
    expect(shown(t)).toEqual([
      ["39.488", "2.4 m³", "99.3 %"],
      ["2.000 ± 0.005 m", "0.20 m³", "0.7 %"],
      ["second order", "", "< 0.1 %"],
    ]);
    expect(t?.rows[0]?.sub).toBe("result chip");
    expect(t?.rows.map((r) => r.note)).toEqual(["treated as independent; σ and shares may be off if it shares an input with another term.", undefined, undefined]);
  });

  it("three equal rows: 33.3 % each, no second-order row (b = 0), and the rounded line", () => {
    const t = uncRows(unitRow("1\\pm0.1+2\\pm0.1+3\\pm0.1", "1\\pm0.1\\,\\mathrm{m}+2\\pm0.1\\,\\mathrm{m}+3\\pm0.1\\,\\mathrm{m}", "m", {
      terms: [{ t: "0.01", uy: "0.1" }, { t: "0.01", uy: "0.1" }, { t: "0.01", uy: "0.1" }],
      second: "0",
    }), false);
    expect(shown(t)).toEqual([
      ["1 ± 0.1 m", "0.10 m", "33.3 %"],
      ["2 ± 0.1 m", "0.10 m", "33.3 %"],
      ["3 ± 0.1 m", "0.10 m", "33.3 %"],
    ]);
    expect(t?.lines).toEqual(["rounded; not adjusted (the shares add to 99.9 %)"]);
  });

  it("Home (G274's uncTerms): a constant with no basis, first order only: no second-order row; alone, no note (R365 vr-3)", () => {
    const t = uncRows(row({
      latex: "\\const{G}{G}\\times5.972\\emark24",
      chips: { "const:G": { value: "6.6743E-11", unc: "1.5E-15", exact: false, inexact: true } },
      facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "8.958E9", uncDigits: 2 },
      uncTerms: [{ key: "G", t: "8.0245764E19", uy: "8.958E9" }],
    }), false);
    expect(shown(t)).toEqual([["G", "9.0ᴇ9", "100.0 %"]]);
    expect(t?.rows[0]?.note).toBeUndefined(); // one input shares nothing (the mockup's note is under two or more terms)
    expect(t?.lines).toEqual([]);
    // with a second term the note stands under G again
    const two = uncRows(row({
      latex: "\\const{G}{G}\\times\\const{c}{c}",
      chips: { "const:G": { value: "6.6743E-11", unc: "1.5E-15", exact: false, inexact: true } },
      facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "1", uncDigits: 2 },
      uncTerms: [{ key: "G", t: "0.75", uy: "0.87" }, { key: "pasl_x", t: "0.25", uy: "0.5" }],
    }), false);
    expect(two?.rows.map((r) => [r.label, r.note])).toEqual([["G", "treated as independent; σ and shares may be off if it shares an input with another term."], ["x", undefined]]);
  });

  it("R365 (vr-3): a lone result chip × 2, on Home and in the unit view: its one row at 100.0 %, no independence note", () => {
    const chips = { "res:1": { value: "3.2", unc: "0.1", exact: false, inexact: true as const } };
    const home = uncRows(row({ latex: "\\res{1}{3.2\\pm0.1}\\times2", chips, facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "0.2", uncDigits: 2 } }), false);
    expect(home?.rows.map((r) => [r.share, r.note])).toEqual([["100.0 %", undefined]]);
    const unit = uncRows(unitRow("\\res{1}{3.2\\pm0.1}\\times2", "\\res{1}{3.2\\pm0.1}\\,\\mathrm{m}\\times2", "m", { terms: [{ key: "pasr_1", t: "0.04", uy: "0.2" }], second: "0" }, { chips }), false);
    expect(unit?.rows.map((r) => [r.share, r.note])).toEqual([["100.0 %", undefined]]);
  });

  it("a stored name's σ input (G371's pasn_<name>; R315 in the unit view) is labelled by the name, not its key", () => {
    const t = uncRows(row({
      latex: "F\\times2+e",
      facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "1.5", uncDigits: 2 },
      uncTerms: [{ key: "pasn_F", t: "1.96", uy: "1.4" }, { key: "pasn_e_", t: "0.29", uy: "0.5385164807" }, { key: "pasn_beta_", t: "0.1", uy: "0.3" }],
    }), false);
    expect(t?.rows.map((r) => r.label)).toEqual(["F", "e", "β"]); // R315f1: β as typed, not its Giac name beta
  });

  it("R551: a stored name's row (G371) is the name as typed, 'stored name' under it, taken as independent with another term; W·2 alone has a one-row table", () => {
    const facts = { exact: false, reliableDigits: null, inexact: true as const, uncSigma: "0.0309", uncDigits: 2 };
    const two = uncRows(row({
      latex: "W\\times\\const{G}{G}",
      chips: { "const:G": { value: "6.6743E-11", unc: "1.5E-15", exact: false, inexact: true } },
      facts,
      uncTerms: [{ key: "G", t: "0.0006", uy: "0.0245" }, { key: "pasn_W", t: "0.0004", uy: "0.02" }],
    }), false);
    expect(two?.rows.map((r) => [r.label, r.sub, r.note])).toEqual([
      ["G", undefined, "treated as independent; σ and shares may be off if it shares an input with another term."],
      ["W", "stored name", "treated as independent; σ and shares may be off if it shares an input with another term."],
    ]);
    expect(JSON.stringify(two)).not.toContain("pasn_");
    // W·2: the run recorded its one term (host.ts loneTerm), keyed by the name's σ key: a one-row table, no note
    const one = row({ latex: "W\\times2", facts, uncTerms: [{ key: "pasn_W", t: "0.00095481", uy: "0.0309" }] });
    const t = uncRows(one, false);
    expect(t?.rows.map((r) => [r.label, r.sub, r.share, r.note])).toEqual([["W", "stored name", "100.0 %", undefined]]);
    expect(uncRows(row({ latex: "\\beta\\times2", facts, uncTerms: [{ key: "pasn_beta_", t: "0.00095481", uy: "0.0309" }] }), false)?.rows.map((r) => r.label)).toEqual(["β"]);
    // no term recorded (an older row, or a lone input that is no name) and no chip with σ: no table, never a label guessed from what the names hold now
    expect(uncRows(row({ latex: "W\\times2", facts, defsUsed: [{ name: "W", preview: "1", view: "home" as const }] }), false)).toBeNull();
    // the label is the one recorded at Enter: whatever W or Z hold later, the row names the key it kept
    expect(uncRows(row({ latex: "W\\times Z\\times\\left(2\\pm0.1\\right)", facts, uncTerms: [{ key: "pasn_Z", t: "0.00095481", uy: "0.0309" }], defsUsed: [{ name: "W", preview: "1", view: "home" as const }, { name: "Z", preview: "1", view: "home" as const }] }), false)?.rows.map((r) => r.label)).toEqual(["Z"]);
  });

  it("Home with one input alone (G274 keeps no terms for it): its one row at 100.0 %, σ as its uᵢ", () => {
    const t = uncRows(row({
      latex: "\\const{G}{G}\\times5.972\\emark24",
      chips: { "const:G": { value: "6.6743E-11", unc: "1.5E-15", basis: "x", exact: false, inexact: true } },
      facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "8.958E9", uncDigits: 2 },
    }), false);
    expect(shown(t)).toEqual([["G", "9.0ᴇ9", "100.0 %"]]);
    expect(t?.rows[0]?.note).toBeUndefined(); // (a constant with a basis)
  });

  // fix round 2: √(μ₀/ε₀) = Z₀ ∝ α, two chips with σ on one uncertain leaf: G274 keeps no terms (constCorr.test.ts), so
  // the one row is the leaf at 100.0 %. σ derived: Z₀ = 376.730313412 Ω, σ/Z₀ = σα/α = 1.1E-12 / 7.2973525643E-3.
  const leaves = (own: string) => ({ fine_structure: { value: "7.2973525643E-3", unc: "1.1E-12" }, [own]: { value: "1", unc: "0" } });
  const muEps = (eps: Record<string, { value: string; unc: string }>) => row({
    latex: "\\sqrt{\\frac{\\const{mu_0}{μ₀}}{\\const{epsilon_0}{ε₀}}}",
    chips: {
      "const:mu_0": { value: "1.25663706127E-6", unc: "2.0E-16", basis: "2*pasl_fine_structure*pasl_h", basisLeaves: leaves("h"), exact: false, inexact: true },
      "const:epsilon_0": { value: "8.8541878188E-12", unc: "1.4E-21", basis: "1/pasl_fine_structure*pasl_e", basisLeaves: eps, exact: false, inexact: true },
    },
    facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "5.7E-8", uncDigits: 2 },
  });
  it("Home, √(μ₀/ε₀): two chips with σ on one uncertain leaf (α) give its one row at 100.0 %, never an empty table", () => {
    const t = uncRows(muEps(leaves("e")), false);
    expect(shown(t)).toEqual([["fine structure", "5.7ᴇ-8", "100.0 %"]]);
    expect(t?.rows[0]?.sub).toBe("via μ₀, ε₀");
    expect(t?.rows[0]?.note).toBeUndefined();
    // control: two uncertain leaves are two inputs, which G274 keeps as terms; without them there is no one row to show
    expect(uncRows(muEps({ fine_structure: { value: "7.2973525643E-3", unc: "1.1E-12" }, R: { value: "1", unc: "1E-9" } }), false)).toBeNull();
  });

  // R506 (mh-C1): a leaf's row reads its symbol and name from the table the Find index generator writes
  // (find/_gen/leaf-labels.json, leafLabels.test.ts), passed in; the fixture is its entries as the generator writes them
  const FIXTURE = {
    fine_structure: { sym: "\\alpha", name: "Fine-Structure Constant" },
    rydberg: { sym: "R_{\\infty}", name: "Rydberg Constant" },
    electron_u: { sym: "A_{r}\\left(e\\right)", name: "electron mass in u" },
  };
  it("R506: √(μ₀/ε₀): the leaf's row reads α, its name and the constants that share it under it", () => {
    const t = uncRows(muEps(leaves("e")), false, "std", undefined, FIXTURE);
    expect(shown(t)).toEqual([["α", "5.7ᴇ-8", "100.0 %"]]);
    expect(t?.rows[0]?.sub).toBe("Fine-Structure Constant · via μ₀, ε₀");
  });

  it("R506: R_{\\infty} reads R_∞, A_r(e) for electron_u; a leaf the table lacks keeps its spaced id (control)", () => {
    const one = (leaf: string): ReturnType<typeof uncRows> =>
      uncRows(row({
        latex: "\\const{m_e}{m_e}\\times2",
        chips: { "const:m_e": { value: "9.1093837139E-31", unc: "2.8E-40", basis: `pasl_${leaf}`, basisLeaves: { [leaf]: { value: "1", unc: "1E-9" } }, exact: false, inexact: true } },
        facts: { exact: false, reliableDigits: null, inexact: true, uncSigma: "1E-9", uncDigits: 2 },
        uncTerms: [{ key: `pasl_${leaf}`, t: "1E-18", uy: "1E-9" }],
      }), false, "std", undefined, FIXTURE);
    expect(one("rydberg")?.rows[0]?.label).toBe("R_∞");
    expect(one("rydberg")?.rows[0]?.sub).toBe("Rydberg Constant · via m_e");
    expect(one("electron_u")?.rows[0]?.label).toBe("A_r(e)");
    expect(one("electron_u")?.rows[0]?.sub).toBe("electron mass in u · via m_e");
    expect(one("proton_u")?.rows[0]?.label).toBe("proton u"); // not in the table
    expect(one("proton_u")?.rows[0]?.sub).toBe("via m_e");
  });

  it("R506f1: an empty table (no generated file) keeps the spaced id as the label, with the via line alone", () => {
    const t = uncRows(muEps(leaves("e")), false, "std", undefined, {});
    expect(t?.rows[0]?.label).toBe("fine structure");
    expect(t?.rows[0]?.sub).toBe("via μ₀, ε₀");
  });

  it("the decimal comma: 98,3 % and 12,34 ± 0,05 m", () => {
    const t = uncRows(unitRow("12{,}34\\pm0{,}05\\times3{,}2\\pm0{,}1", "12{,}34\\pm0{,}05\\,\\mathrm{m}\\times3{,}2\\pm0{,}1\\,\\mathrm{m}", "m²", {
      terms: [{ t: "0.0256", uy: "0.16" }, { t: "1.522756", uy: "1.234" }],
      second: "0.000025",
    }), true);
    expect(shown(t)?.[1]).toEqual(["12,34 ± 0,05 m", "0,16 m²", "1,7 %"]);
  });

  // R365 (ca-5): the labels are the parser's reading of each typed ± (UnitsInfo.typed), sliced from the line, with the unit
  // its slot drew in the row's input (units/view.ts drawn: the slot's unit after the σ, inside a bracket)
  const typed = (line: string, input: string, chips: HistoryItem["chips"] = {}, comma = false) => typedInputs(unitRow(line, input, "", {}, { chips }), comma);

  it("the typed ± inputs in order, outside the chips, with their units and without their brackets", () => {
    // the minus before 4 is binary (after a bracket): Subtract(…, pasupm(4,1)), so the input is 4 ± 1 (the parser's reading)
    const chips = { "res:2": { value: "5", unc: "1", exact: false, inexact: true as const } };
    expect(typed("\\res{2}{5\\pm1}\\times\\left(1.5\\emark-3\\pm1\\emark-4\\right)-4\\pm1",
      "\\res{2}{5\\pm1}\\times\\left(1.5\\emark-3\\pm1\\emark-4\\,\\mathrm{m}^{2}\\cdot\\mathrm{s}^{-1}\\right)-4\\pm1", chips))
      .toEqual(["1.5ᴇ-3 ± 1ᴇ-4 m²·s⁻¹", "4 ± 1"]);
  });

  it("a unary minus is inside the input (−20 ± 0.5 m); a double minus cancels; a binary one, or one before the bracket, is not", () => {
    expect(typed("\\left(-20\\pm0.5\\right)\\times\\left(3\\pm0.1\\right)", "\\left(-20\\pm0.5\\,\\mathrm{m}\\right)\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)")).toEqual(["−20 ± 0.5 m", "3 ± 0.1 m"]);
    expect(typed("-\\left(20\\pm0.5\\right)", "-\\left(20\\pm0.5\\,\\mathrm{m}\\right)")).toEqual(["20 ± 0.5 m"]); // -(pasupm(20,0.5)·m)
    expect(typed("2\\times-20\\pm0.5", "2\\times-20\\pm0.5\\,\\mathrm{m}")).toEqual(["−20 ± 0.5 m"]);
    expect(typed("--20\\pm0.5", "--20\\pm0.5\\,\\mathrm{m}")).toEqual(["20 ± 0.5 m"]);
    expect(typed("3-4\\pm1", "3\\,\\mathrm{m}-4\\pm1\\,\\mathrm{m}")).toEqual(["4 ± 1 m"]);
    expect(typed("3--4\\pm1", "3\\,\\mathrm{m}--4\\pm1\\,\\mathrm{m}")).toEqual(["−4 ± 1 m"]);
  });

  it("the ca-5 lines: a minus after |, as the parser reads it (was 3 ± 0.1); a σ squared is refused, so no label is made up", () => {
    expect(typed("\\left|-3\\pm0.1\\right|", "\\left|-3\\pm0.1\\right|")).toEqual(["−3 ± 0.1"]);
    expect(typed("\\left|-3\\pm0.1\\right|", "\\left|-3\\pm0.1\\,\\mathrm{m}\\right|")).toEqual(["−3 ± 0.1 m"]);
    expect(typed("2\\times\\left|-3\\pm0.1\\right|", "2\\,\\mathrm{m}\\times\\left|-3\\pm0.1\\right|")).toEqual(["−3 ± 0.1"]);
    const abs = uncRows(unitRow("2\\times\\left|-3\\pm0.1\\right|", "2\\times\\left|-3\\pm0.1\\,\\mathrm{m}\\right|", "m", { terms: [{ t: "0.04", uy: "0.2" }], second: "0" }), false);
    expect(abs?.rows[0]?.label).toBe("−3 ± 0.1 m");
    // a row stored before R365 read −3 ± 0.1² as −(3 ± 0.1)²: its one term is 3 ± 0.1, the old label said −3 ± 0.1
    expect(typed("-3\\pm0.1^{2}", "-3\\pm0.1^{2}")).toBeNull();
    const old = uncRows(unitRow("-3\\pm0.1^{2}", "-3\\pm0.1^{2}", "", { terms: [{ t: "0.36", uy: "0.6" }], second: "0.0002" }), false);
    expect(old?.rows[0]?.label).toBe("input 1");
  });

  it("± n % keeps its % (σ = |value|·n/100 is the parser's) and the unit after it: 5 ± 2 % m", () => {
    expect(typed("\\left(5\\pm2\\%\\right)\\times\\left(3\\pm0.1\\right)", "\\left(5\\pm2\\%\\,\\mathrm{m}\\right)\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)")).toEqual(["5 ± 2 % m", "3 ± 0.1 m"]);
    expect(typed("5\\pm2{,}5\\%", "5\\pm2{,}5\\%\\,\\mathrm{m}", {}, true)).toEqual(["5 ± 2,5 % m"]);
  });

  it("a result chip as σ (R271): the value ± the chip's text, with the unit", () => {
    const chips = { "res:2": { value: "0.1", exact: true } };
    expect(typed("5\\pm\\res{2}{0.1}\\times\\left(3\\pm0.1\\right)", "5\\pm\\res{2}{0.1}\\,\\mathrm{m}\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)", chips)).toEqual(["5 ± 0.1 m", "3 ± 0.1 m"]);
  });

  it("an a×10ⁿ chip as σ keeps both its brackets under the raised exponent (F672)", () => {
    const chip = "\\res{2}{2.5\\times10^{-7}}";
    const chips = { "res:2": { value: "0.00000025", exact: true } };
    expect(typed(`5\\pm${chip}`, `5\\pm${chip}\\,\\mathrm{m}`, chips)).toEqual(["5 ± (2.5×10⁻⁷) m"]);
  });

  it("a stored name with a unit (R315) keeps its slot, so the units after it still find theirs; the end slot drawn", () => {
    const row = unitRow("F\\times2\\pm0.1", "F\\,\\mathrm{N}\\times2\\pm0.1\\,\\mathrm{m}\\to\\mathrm{J}", "J", {}, { chips: {} });
    row.units!.slotNames = ["F"];
    expect(typedInputs(row, false)).toEqual(["2 ± 0.1 m"]);
  });

  it("Ans on the line (a unit row keeps it in item.ans, not in chips): the typed ± after it still labelled, 3 ± 0.1 m", () => {
    const ans = { value: "7", exact: true };
    const item = unitRow("\\ans\\times\\left(3\\pm0.1\\right)", "\\ans\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)", "m", { terms: [{ t: "0.49", uy: "0.7" }], second: "0" }, { chips: {}, ans });
    expect(typedInputs(item, false)).toEqual(["3 ± 0.1 m"]);
    expect(uncRows(item, false)?.rows[0]?.label).toBe("3 ± 0.1 m");
  });

  it("a stored value of several letters on the line (R258, \\operatorname{rate}): the ± beside it labelled with the session's values", () => {
    const line = "\\operatorname{rate}\\times\\left(3\\pm0.1\\right)";
    const item = unitRow(line, "\\operatorname{rate}\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)", "m", { terms: [{ t: "0.04", uy: "0.2" }], second: "0" }, { chips: {} });
    const values = new Set(["rate"]);
    expect(typedInputs(item, false, values)).toEqual(["3 ± 0.1 m"]);
    expect(uncRows(item, false, "std", values)?.rows[0]?.label).toBe("3 ± 0.1 m");
    expect(typedInputs(item, false)).toBeNull(); // (without them the parser refuses the name: parse.storedHomeOnly)
  });

  it("the labels match the parser's typed inputs (uncertainValues' vars without a key) in count, order and value", () => {
    const chips = { "res:2": { value: "0.1", exact: true }, "res:3": { value: "7", unc: "1", exact: false, inexact: true as const } };
    for (const line of [
      "\\left(-20\\pm0.5\\right)\\times\\left(3\\pm0.1\\right)",
      "-\\left(20\\pm0.5\\right)+2\\times-3\\pm0.1-4\\pm1--5\\pm2",
      "\\left(5\\pm2\\%\\right)\\times\\left(-3\\pm1\\%\\right)",
      "\\res{3}{7\\pm1}\\times5\\pm\\res{2}{0.1}-1.5\\emark-3\\pm1\\emark-4",
      "\\sin\\left(0\\pm0.2\\right)\\div\\left(--2\\pm0.1\\right)",
      // ca-5: a minus after an opening |, in a fraction, under a root, in a power's exponent
      "\\left|-3\\pm0.1\\right|",
      "2\\times\\left|-3\\pm0.1\\right|",
      "\\frac{-3\\pm0.1}{2}",
      "\\sqrt{-3\\pm0.1}",
      "2^{-3\\pm0.1}",
      "1-\\left(-2\\pm0.1\\right)",
      "\\left[1\\pm0.1,-2\\pm0.2\\right]",
    ]) {
      const f = slotFormula(line);
      const giac = latexToGiacInfo(f.latex, { units: true, chips }).giac;
      // a typed input: pasupm(value,σ) or pasupm(value,σ,pasws<j>); a chip's call has its key third (R115), not typed
      const parsed = [...giac.matchAll(/pasupm\(([^,()]+|\([^()]*\)),([^,()]+|\([^()]*\))(?:,(\w+))?\)/g)]
        .filter((m) => m[3] === undefined || m[3].startsWith("pasws"))
        .map((m) => Number(m[1]!.replace(/[()]/g, "")));
      const labels = (typed(line, filledLatex(f, () => false), chips) ?? []).map((l) => Number(l.split(" ± ")[0]!.replace("−", "-").replace("ᴇ", "e")));
      expect(labels, line).toEqual(parsed);
    }
  });

  // G556: μ₀·ε₀·c² as a unit row stored before G556: σ 0 (exact, oracle 1 ± 0) beside the terms evalf made of noise
  // (F308: the sheet listed fine structure at 100.0 % and the second order); σ 0 has no budget, and the head says σ is 0
  it("σ 0: no table, whatever terms the row stored, and the head's σ is 0", () => {
    const noise = unitRow("\\const{mu_0}{\\mu_0}\\cdot\\const{epsilon_0}{\\varepsilon_0}\\cdot\\const{c}{c}^2", "", "", {
      text: "0",
      shown: "1 ± 0",
      terms: [{ key: "pasl_fine_structure", t: "0.520760079699207248009773409257e-79", uy: "0.228201682662334295069504839365e-39" }],
      second: "0.653680848831693850198356459140e-98",
    });
    expect(uncRows(noise, false)).toBeNull();
    const head = uncHead(noise, { mark: "≈", shown: "1", mode: "std", comma: false, digits: 12 });
    expect(head?.rows.find((r) => r.id === "sigma")?.value).toBe("0");
  });

  it("controls: one input alone shows its single row at 100.0 %, never an empty table; no terms (a row before G273) no table", () => {
    const one = uncRows(unitRow("5\\pm0.2", "5\\pm0.2\\,\\mathrm{m}", "m", { terms: [{ t: "0.04", uy: "0.2" }], second: "0" }), false);
    expect(shown(one)).toEqual([["5 ± 0.2 m", "0.20 m", "100.0 %"]]);
    expect(one?.lines).toEqual([]);
    expect(uncRows(unitRow("5\\pm0.2", "", "m", {}), false)).toBeNull();
    // stored terms are read back unchecked: a bad shape is no table, never a throw
    expect(uncRows(row({ uncTerms: [{ key: "G", t: 5 }] as never }), false)).toBeNull();
  });
});

describe("R1003: typedInputs reads a row's name tokens through the registry, as the row read them", () => {
  afterEach(() => setNames(new NameTable()));
  const DELTA_FIRST = [{ display: "ΔT", engine: "DeltaT" }, { display: "DeltaT", engine: "DeltaT_" }];
  const ASCII_FIRST = [{ display: "DeltaT", engine: "DeltaT" }, { display: "ΔT", engine: "DeltaT_" }];
  const item = (name: string) =>
    unitRow(`${name}\\times\\left(3\\pm0.1\\right)`, `${name}\\times\\left(3\\pm0.1\\,\\mathrm{m}\\right)`, "m", { terms: [{ t: "0.04", uy: "0.2" }], second: "0" }, { chips: {} });
  // each row with only its own name's value stored (the other one purged): the row's name is the pair's engine name
  it.each([
    ["ΔT first", "\\operatorname{\\Delta T}", "DeltaT", DELTA_FIRST],
    ["ΔT first", "\\operatorname{DeltaT}", "DeltaT_", DELTA_FIRST],
    ["DeltaT first", "\\operatorname{DeltaT}", "DeltaT", ASCII_FIRST],
    ["DeltaT first", "\\operatorname{\\Delta T}", "DeltaT_", ASCII_FIRST],
  ])("%s: %s with %s stored is read, its ± labelled", (_order, name, engine, pairs) => {
    setNames(new NameTable(pairs));
    expect(typedInputs(item(name), false, new Set([engine]))).toEqual(["3 ± 0.1 m"]);
  });
  it("controls: with both values stored each row reads; a name with no pair and no value is still refused", () => {
    setNames(new NameTable(ASCII_FIRST));
    const both = new Set(["DeltaT", "DeltaT_"]);
    expect(typedInputs(item("\\operatorname{\\Delta T}"), false, both)).toEqual(["3 ± 0.1 m"]);
    expect(typedInputs(item("\\operatorname{DeltaT}"), false, both)).toEqual(["3 ± 0.1 m"]);
    expect(typedInputs(item("\\operatorname{\\Delta x}"), false, both)).toBeNull();
  });
});
