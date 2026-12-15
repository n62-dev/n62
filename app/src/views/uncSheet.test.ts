// SPDX-License-Identifier: GPL-3.0-or-later
// R327: the uncertainty sheet's head (mockup docs/archive/mockups/uncertainty-sheet.html sections 3 and 4), a pure function of
// the row: the result with its mark, the short form, σ, U and relative σ, and the ⚠ line. A unit row reads G273's
// fields (U from the unrounded σ), a Home row its σ facts as the σ line does (state/sigmaLine.ts).
// Expected values derived: t10 = 12.34 × 3.2 = 39.488 m², σ² = 1.548381 (G41), σ = 1.24434…, U = 2σ = 2.48868… → 2.5
// (2 × the shown 1.2 would give 2.4), σ/|y| = 1.24434 / 39.488 = 3.151 % → 3.2 %; (0 ± 0.1)² and frac(2.95 ± 0.05) as
// the mockup's states firstOrderZero and jump. Home: σ 5.66ᴇ-13 on 2.51441113081ᴇ-8: U = 1.132ᴇ-12 → 1.1ᴇ-12,
// 5.66ᴇ-13 / 2.51441113081ᴇ-8 = 0.002251 % → 0.0023 %, the value to σ's last place (1ᴇ-14) 2.514411(57)ᴇ-8.
import { describe, expect, it } from "vitest";
import { decimalFromString, type DecimalValue } from "../engine/format.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import type { UnitRow } from "../units/types.ts";
import { uncRows } from "../budget/rows.ts";
import { hasSigma, leafLabels, uncCopyText, uncHead, type HeadCtx } from "./uncSheet.ts";

const dec = (s: string): DecimalValue => decimalFromString(s) as DecimalValue;
const ZERO = dec("0");
const row = (value: string, x: Partial<HistoryItem>): HistoryItem => ({
  id: 1,
  view: "home",
  latex: "",
  status: "done",
  resultLatex: value,
  text: value,
  approximate: true,
  value: { re: dec(value), im: ZERO },
  facts: { exact: false, reliableDigits: null, inexact: true },
  startedAt: 0,
  ...x,
});
const unitRow = (value: string, unc: UnitRow["unc"], unit = "m²"): HistoryItem =>
  row(value, { units: { slots: {}, unit, dim: "m2", dimText: null, unc, latex: "", text: "", input: "" } });
const ctx = (shown: string, x: Partial<HeadCtx> = {}): HeadCtx => ({ mark: "≈", shown, mode: "std", comma: false, digits: 12, ...x });
const value = (h: ReturnType<typeof uncHead>, id: string): string | undefined => h?.rows.find((r) => r.id === id)?.value;

const T10 = unitRow("39.488", { text: "1.2", shown: "39.5 ± 1.2", expanded: "2.5", relative: "3.2", short: "39.5(12)" });

describe("R327: the uncertainty sheet's head", () => {
  it("t10's unit row: the result with ≈, 39.5(12) m², σ 1.2 m², U = 2σ = 2.5 m² (G273's, not 2 × 1.2), relative σ 3.2 %", () => {
    const h = uncHead(T10, ctx("39.488"));
    expect(h?.title).toBe("Uncertainty");
    expect(h?.of).toBe("≈ 39.488 m²");
    expect(h?.mark).toBe("≈");
    expect(h?.short).toBe("39.5(12) m²");
    expect(h?.rows).toEqual([
      { id: "sigma", label: "standard uncertainty (σ)", value: "1.2 m²" },
      { id: "expanded", label: "expanded", value: "U = 2σ = 2.5 m² (k = 2)" },
      { id: "relative", label: "relative σ", value: "3.2 %" },
    ]);
    expect(h?.warn).toBeNull();
    expect(hasSigma(T10)).toBe(true);
  });

  it("a value of 0: relative σ says none: the value is 0; first order fails: the ⚠ line", () => {
    const h = uncHead(unitRow("0", { text: "0.014", shown: "0.000 ± 0.014", expanded: "0.028", short: "0.000(14)", why: "order2" }, ""), ctx("0"));
    expect(h?.of).toBe("≈ 0");
    expect(h?.short).toBe("0.000(14)");
    expect(value(h, "relative")).toBe("none: the value is 0");
    expect(value(h, "expanded")).toBe("U = 2σ = 0.028 (k = 2)");
    expect(h?.warn).toBe("⚠ first order does not hold here");
  });

  it("a row whose σ reaches a jump: the ⚠ line says so", () => {
    const h = uncHead(unitRow("0.95", { text: "0.050", shown: "0.950 ± 0.050", expanded: "0.10", relative: "5.3", short: "0.950(50)", why: "jump" }, ""), ctx("0.95", { mark: "⚠" }));
    expect(h?.short).toBe("0.950(50)");
    expect(value(h, "relative")).toBe("5.3 %");
    expect(h?.warn).toBe("⚠ the interval reaches a jump");
  });

  it("an absolute temperature (no relative σ, the value not 0): no relative line", () => {
    const h = uncHead(unitRow("293.15", { text: "0.50", shown: "293.15 ± 0.50", expanded: "1.0", short: "293.15(50)" }, "K"), ctx("293.15"));
    expect(h?.rows.map((r) => r.id)).toEqual(["sigma", "expanded"]);
  });

  it("the decimal comma and an exponent: written as the row writes them (ᴇ)", () => {
    const h = uncHead(unitRow("0.0000000000667430", { text: "1.5E-15", shown: "", expanded: "3.0E-15", relative: "0.0022", short: "6.67430(15)E-11" }, ""), ctx("6.6743ᴇ-11", { comma: true }));
    expect(h?.short).toBe("6,67430(15)ᴇ-11");
    expect(value(h, "sigma")).toBe("1,5ᴇ-15");
    expect(value(h, "relative")).toBe("0,0022 %");
  });

  it("a Home row with σ facts: σ and U as the σ line writes them, relative σ and the short form from the value", () => {
    const item = row("2.51441113081e-8", { facts: { exact: false, reliableDigits: null, inexact: true, uncDigits: 6, uncSigma: "5.66e-13" } });
    expect(hasSigma(item)).toBe(true);
    const h = uncHead(item, ctx("2.51441113081ᴇ-8"));
    expect(h?.of).toBe("≈ 2.51441113081ᴇ-8");
    expect(h?.short).toBe("2.514411(57)ᴇ-8");
    expect(h?.rows).toEqual([
      { id: "sigma", label: "standard uncertainty (σ)", value: "5.7ᴇ-13" },
      { id: "expanded", label: "expanded", value: "U = 2σ = 1.1ᴇ-12 (k = 2)" },
      { id: "relative", label: "relative σ", value: "0.0023 %" },
    ]);
  });

  it("R327f1: a short form with more digits than the value has confirmed gets ⚠ before it, whatever mark the row had", () => {
    // 10.123456 ± a σ chip of 0.0707 with 1 confirmed digit (units/sigmaMark.test.ts): 4 digits confirmed, 10.123(71)
    // shows 5 (to σ's 10^-3); the head is ⚠ whatever the digits setting gave the row (phase-1 kept its ≈ at STD 3 and 4)
    const facts = { exact: false, reliableDigits: 4, inexact: true as const };
    const unit = row("10.123456", { facts, units: { slots: {}, unit: "m", dim: "m1", dimText: null, unc: { text: "0.071", shown: "10.123 ± 0.071", short: "10.123(71)", chip: { reliableDigits: 1 } }, latex: "", text: "", input: "" } });
    for (const mark of ["≈", "⚠"]) {
      const h = uncHead(unit, ctx("10.1", { mark, digits: 3 }));
      expect([h?.mark, h?.short, h?.of]).toEqual(["⚠", "10.123(71) m", "⚠ 10.1 m"]);
    }
    // a Home row with σ facts: its short form from the value and σ, the same count
    const home = row("10.123456", { facts: { ...facts, uncSigma: "0.0707", uncDigits: 5 } });
    const h = uncHead(home, ctx("10.12", { mark: "≈" }));
    expect([h?.mark, h?.short]).toEqual(["⚠", "10.123(71)"]);
    // ≈ stays where every digit is confirmed: 1000.500(71), 7 digits, 8 confirmed
    const ok = row("1000.5", { facts: { ...facts, reliableDigits: 8 }, units: { slots: {}, unit: "m", dim: "m1", dimText: null, unc: { text: "0.071", shown: "1000.500 ± 0.071", short: "1000.500(71)" }, latex: "", text: "", input: "" } });
    expect(uncHead(ok, ctx("1000.5", { digits: 8 }))?.mark).toBe("≈");
  });

  it("no σ: no head (the key is a dead press); a σ without its digits is not the σ line's either", () => {
    const plain = row("314.159265359", {});
    expect(hasSigma(plain)).toBe(false);
    expect(uncHead(plain, ctx("314.159265359"))).toBeNull();
    const half = row("1", { facts: { exact: false, reliableDigits: null, uncSigma: "0.1" } });
    expect(hasSigma(half)).toBe(false);
    expect(hasSigma({ ...T10, status: "error" })).toBe(false);
  });
});

// R505: Copy of the sheet as plain text. t10 = (12.34 ± 0.05) m × (3.2 ± 0.1) m: value 39.488 m², first-order σ² =
// (3.2·0.05)² + (12.34·0.1)² = 0.0256 + 1.522756 = 1.548356 m⁴, σ ≈ 1.2443 m², relative σ ≈ 3.15 %, shares 1.65 % and
// 98.35 % (before the second-order term (0.05·0.1)² = 2.5ᴇ-5). The numbers below are read from uncHead and uncRows.
const T10_ROW = row("39.488", {
  latex: "12.34\\pm0.05\\times3.2\\pm0.1",
  units: {
    slots: {},
    unit: "m²",
    dim: "m2",
    dimText: null,
    unc: { text: "1.2", shown: "39.5 ± 1.2", expanded: "2.5", relative: "3.2", short: "39.5(12)", terms: [{ t: "0.0256", uy: "0.16" }, { t: "1.522756", uy: "1.234" }], second: "0.000025" },
    latex: "",
    text: "",
    input: "12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m}",
  },
});

describe("R505: the uncertainty sheet as plain text", () => {
  it("t10: the title with mark and value and the short form, the head rows as label: value, the table with ` | `, no k = 1", () => {
    const h = uncHead(T10_ROW, ctx("39.488"));
    const t = uncRows(T10_ROW, false);
    if (!h || !t) throw new Error("no sheet");
    const [a, b, s] = t.rows;
    expect(uncCopyText(h, t)).toBe(
      [
        `Uncertainty: ${h.of}  (${h.short})`,
        `standard uncertainty (σ): ${value(h, "sigma")}`,
        `expanded: ${value(h, "expanded")}`,
        `relative σ: ${value(h, "relative")}`,
        "Input | uᵢ | % of σ²",
        `${a?.label} | ${a?.uy} | ${a?.share}`,
        `${b?.label} | ${b?.uy} | ${b?.share}`,
        `second order | | ${s?.share}`,
      ].join("\n"),
    );
    expect(uncCopyText(h, t)).not.toContain("k = 1");
    expect(uncCopyText(h, t)).toContain("expanded: U = 2σ = 2.5 m² (k = 2)");
    expect(uncCopyText(h, t)).toContain("3.2 ± 0.1 m | 1.2 m² | 98.3 %");
  });

  it("a row's sub and note in brackets after its label; the second-order row writes its signed share; lines follow, one each", () => {
    const h = uncHead(T10_ROW, ctx("39.488"));
    if (!h) throw new Error("no head");
    const table = {
      columns: ["Input", "uᵢ", "% of σ²"] as const,
      rows: [
        { id: "in1", label: "2.000 ± 0.005 m", sub: "result chip", note: "treated as independent", uy: "1.2 m²", share: "104.2 %", bar: { width: 100, over: true as const } },
        { id: "second", label: "second order", uy: "", share: "−4.2 %", bar: { width: 4.2, neg: true as const }, second: true as const },
      ],
      lines: ["first line", "second line"],
    };
    expect(uncCopyText(h, table).split("\n").slice(4)).toEqual([
      "Input | uᵢ | % of σ²",
      "2.000 ± 0.005 m (result chip) (treated as independent) | 1.2 m² | 104.2 %",
      "second order | | −4.2 %",
      "first line",
      "second line",
    ]);
  });

  it("no rows (unc.rows.jump): the head and that one line; no table: the head alone", () => {
    const h = uncHead(T10_ROW, ctx("39.488"));
    if (!h) throw new Error("no head");
    const jump = { columns: ["Input", "uᵢ", "% of σ²"] as const, rows: [], lines: ["No shares: jump."] };
    const lines = uncCopyText(h, jump).split("\n");
    expect(lines.length).toBe(5);
    expect(lines.at(-1)).toBe("No shares: jump.");
    expect(uncCopyText(h, null).split("\n").length).toBe(4);
  });

  it("the decimal comma: the numbers carry it, the separator stays ` | `", () => {
    const h = uncHead(T10_ROW, ctx("39,488", { comma: true }));
    // (a session with the comma types `12{,}34`, in the line and so in the request drawn from it; R365: the labels read the line)
    const typed = { ...T10_ROW, latex: "12{,}34\\pm0{,}05\\times3{,}2\\pm0{,}1", units: { ...T10_ROW.units!, input: "12{,}34\\pm0{,}05\\,\\mathrm{m}\\times3{,}2\\pm0{,}1\\,\\mathrm{m}" } };
    const t = uncRows(typed, true);
    if (!h || !t) throw new Error("no sheet");
    const text = uncCopyText(h, t);
    expect(text).toContain("standard uncertainty (σ): 1,2 m²");
    expect(text).toContain("3,2 ± 0,1 m | 1,2 m² | 98,3 %");
    expect(text.split("\n")[4]).toBe("Input | uᵢ | % of σ²");
  });
});

describe("R506f1: the leaf table the sheet loads", () => {
  it("is an object whose entries have a sym and a name (empty on a tree without the Find index, never an error)", () => {
    expect(typeof leafLabels).toBe("object");
    for (const v of Object.values(leafLabels)) expect(Object.keys(v).sort()).toEqual(["name", "sym"]);
  });
});
