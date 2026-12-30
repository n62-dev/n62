// SPDX-License-Identifier: GPL-3.0-or-later
// G931 (F678): Share, CSV, the .tex file and the session line mark a result as what they write: ≈ for a cut decimal, = for
// the value itself. The CAS rows are casItem's shapes for the real engine's results (EngineHost.cas → casItem, 2026-12-30);
// the decimals are the expansions of the fractions, rounded at the 40th digit (derived).
import { describe, expect, it } from "vitest";
import { ZERO_VALUE } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import type { DisplayContext } from "../state/displayMode.ts";
import { sessionLine } from "../state/sessionLine.ts";
import { sessionCsv, sessionLatex, sessionText, type CopySource } from "./text.ts";
import { FakeCalc } from "../calc/fake.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import { workReport } from "./workReport.ts";

const CTX: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };

const cas = (text: string, resultLatex: string, o: Partial<HistoryItem> = {}): HistoryItem => ({
  id: 1, view: "cas", latex: "x", status: "done", text, resultLatex, full: text, fullExact: true, approximate: false, startedAt: 0, angle: "rad", digits: 12, ...o,
});
const rational = (p: bigint, q: bigint, o: Partial<HistoryItem> = {}): HistoryItem => {
  const text = q === 1n ? `${p}` : `${p}/${q}`;
  const latex = q === 1n ? `${p}` : `\\frac{${p}}{${q}}`;
  return cas(text, latex, { value: { re: decimalFromRational(p, q), im: ZERO_VALUE }, rational: { n: `${p}`, d: `${q}` }, ...o });
};

const share = (i: CopySource): string => sessionText([i], {}, CTX);
const csv = (i: CopySource): string => sessionCsv([i], {}, CTX).split("\r\n")[1] ?? "";
const tex = (i: CopySource): string => sessionLatex([i], {}, CTX, "v").split("\n")[1] ?? "";
const jsonl = (i: HistoryItem): { mark?: string; value?: string } => JSON.parse(sessionLine(i, { t: new Date(0), app: "0.1.0" }) ?? "{}") as { mark?: string; value?: string };
const aligned = (s: string): string => `\\begin{align*}x &${s}\\end{align*}`;

const third = "0." + "3".repeat(40);
const minusTwoThirds = "-0." + "6".repeat(39) + "7";
const thirteenThirtieths = "0.4" + "3".repeat(39);
const twoSevenths = "0." + "285714".repeat(6) + "2857";

describe("G931: a CAS fraction written as a cut decimal is ≈", () => {
  const rows: [string, HistoryItem, string][] = [
    ["1/3", rational(1n, 3n), third],
    ["-2/3", rational(-2n, 3n), minusTwoThirds],
    ["0.1+1/3 (13/30)", rational(13n, 30n), thirteenThirtieths],
    ["2/7", rational(2n, 7n), twoSevenths],
  ];
  it.each(rows)("%s: Share, CSV and the session line", (_name, row, digits) => {
    expect(share(row)).toBe(`x ≈ ${digits}`);
    expect(csv(row)).toBe(`x,${digits},≈,,`);
    expect(jsonl(row)).toMatchObject({ value: digits, mark: "≈" });
  });

  it("the .tex file writes the fraction, so =", () => {
    expect(tex(rational(1n, 3n))).toBe(aligned("= \\frac{1}{3}"));
  });

  it("after the Format key the .tex file writes the screen's decimal: ≈ where its 12 digits cut it", () => {
    expect(tex(rational(1n, 3n, { fmt: "std" }))).toBe(aligned("\\approx 0.333333333333"));
    // 1/2^20 = 9.5367431640625E-7: 14 digits, so Share writes all of it and the 12 of the .tex file do not
    const small = rational(1n, 1048576n, { fmt: "std" });
    expect(tex(small)).toContain("\\approx 9.53674316406");
    expect(share(small)).toBe("x = 9.5367431640625E-7");
    expect(tex(rational(1n, 4n, { fmt: "std" }))).toBe(aligned("= 0.25"));
  });

  it("a row that keeps no LaTeX is written as Share's decimal in the .tex file, ≈", () => {
    expect(tex(rational(1n, 3n, { resultLatex: "" }))).toBe(aligned(`\\approx ${third}`));
  });
});

describe("G931 controls: = stays where the value itself is written", () => {
  const big = 3n ** 100n; // 48 digits: written whole, though its value keeps only 40
  const rows: [string, HistoryItem, string][] = [
    ["sqrt(2)", cas("sqrt(2)", "\\sqrt{2}"), "sqrt(2)"],
    ["x^2", cas("x^2", "x^{2}"), "x^2"],
    ["7", rational(7n, 1n), "7"],
    ["3/4", rational(3n, 4n), "0.75"],
    ["3^100", rational(big, 1n), `${big}`],
    ["{1/3,2}", cas("{1/3,2}", "\\{\\frac{1}{3},2\\}", { full: "list[1/3,2]", drawn: "{1/3,2}" }), "{1/3,2}"],
  ];
  it.each(rows)("%s", (_name, row, value) => {
    expect(share(row)).toBe(`x = ${value}`);
    expect(csv(row)).toBe(`x,${value.includes(",") ? `"${value}"` : value},=,,`);
    expect(tex(row)).toContain("x &= ");
    expect(jsonl(row)).toMatchObject({ value, mark: "=" });
  });

  it("the Work report writes the fraction, without ≈", () => {
    const report = workReport([rational(1n, 3n)], new Session(new FakeCalc(), fakeKv()), { version: "0.1.0", now: new Date(2026, 11, 30), view: "cas" });
    expect(report).toContain("`1/3`");
    expect(report.split("## Step 1")[1]).not.toContain("≈"); // the file's head explains the glyph
  });

  it("an inexact input's row stays ≈", () => {
    const row = cas("1/3", "\\frac{1}{3}", { value: { re: decimalFromRational(1n, 3n), im: ZERO_VALUE }, fullExact: false, inexactInput: true, facts: { exact: false, reliableDigits: null } });
    expect(share(row)).toBe(`x ≈ ${third}`);
    expect(csv(row)).toBe(`x,${third},≈,,`);
    expect(jsonl(row).mark).toBe("≈");
  });

  it("Home rows keep their marks: 3/4 =, 1/3 ≈", () => {
    const home = (p: bigint, q: bigint): HistoryItem => rational(p, q, { view: "home", facts: { exact: true, reliableDigits: null } });
    expect(share(home(3n, 4n))).toBe("x = 0.75");
    expect(share(home(1n, 3n))).toBe(`x ≈ ${third}`);
    expect(csv(home(1n, 3n))).toBe(`x,${third},≈,,`);
    expect(jsonl(home(3n, 4n)).mark).toBe("=");
  });
});

describe("G931: a word result is written upright, as one word, in the .tex file", () => {
  const word = (text: string, latex: string): HistoryItem => cas(text, latex);
  it.each([
    ["true", "\\mbox{true}"],
    ["false", "\\mbox{false}"],
    ["[true,2]", "[\\mbox{true},2]"],
    ["((x>1) and y)", "(x>1)\\mbox{ and }y"],
  ])("%s", (text, latex) => {
    expect(tex(word(text, latex))).toBe(aligned(`= ${latex}`));
  });

  it("the entry keeps its product dot, the result none", () => {
    const line = tex(cas("true", "\\mbox{true}", { latex: "ab" }));
    expect(line).toBe("\\begin{align*}a\\cdot b &= \\mbox{true}\\end{align*}");
  });

  it("Share, CSV and the session line keep a word with =", () => {
    const row = word("true", "\\mbox{true}");
    expect([share(row), csv(row), jsonl(row).mark]).toEqual(["x = true", "x,true,=,,", "="]);
  });
});
