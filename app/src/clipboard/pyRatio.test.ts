// SPDX-License-Identifier: GPL-3.0-or-later
// R968: Copy › Python writes a chip in one ratio unit (%, ‰, ppm, ppb) as the pure number Home took (G782, G369), through
// the session line as Copy and the sync file write it (pyExport.pythonText on HistoryItems as Home stores them; the %
// chip as unitback.spec.ts reads it: value 21/50, exact, unit %). Expected values derived: 0.42 % × 200 = 0.0042 × 200 =
// 21/25; 0.42 ‰ × 1000 = 0.42 = 21/50; 35 ppm × 10^6 = 35; 3 ppb × 10^9 = 3; σ 0.05 % = 0.0005.
import { describe, expect, it } from "vitest";
import { pythonText } from "./pyExport.ts";
import { sessionLine } from "../state/sessionLine.ts";
import type { Chip } from "../input/chips.ts";
import type { HistoryItem } from "../state/session.svelte.ts";

const NOW = new Date(Date.UTC(2026, 11, 4));
const HEAD = "# N62 0.1.0 · Copy as Python · preview: the form of this file can change";
const file = (...lines: string[]): string => `${[HEAD, "from sympy import Rational", ...lines].join("\n")}\n`;
const ratio = (value: string, text: string, unit: string, o: Partial<Chip> = {}): Chip => ({ value, exact: true, unit: { text, dim: "", slot: { tokens: [{ unit }] } }, ...o });
const PCT = ratio("21/50", "%", "percent");
const row = (o: Partial<HistoryItem>): HistoryItem =>
  ({ id: 2, uid: "r-2", view: "home", latex: "", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0, angle: "rad", digits: 12, facts: { exact: true, reliableDigits: null, digits: 12 }, fullExact: true, ...o }) as HistoryItem;
/** A Home row `chip × f` (or `Ans × f` with `ans`), its exact answer `full`. */
const times = (c: Chip, shown: string, f: string, factor: string, full: string, ans = false): HistoryItem =>
  ans
    ? row({ latex: `\\ans\\times${f}`, ans: { ...c, shown, from: "r-1" }, full, text: full })
    : row({ latex: `\\res{1}{${shown}}\\times${f}`, chips: { "res:1": c }, full, text: full, giac: `pasr_1*${factor}` });
const py = (items: HistoryItem[]): string => pythonText(items, "0.1.0", NOW);

describe("Copy as Python: a ratio chip is its pure number, as in Home (R968)", () => {
  it("0.42 % × 200: the script computes 21/25, as its own comment says", () => {
    expect(py([times(PCT, "0.42", "200", "200", "21/25")])).toBe(file("_1 = Rational(21, 5000)*200  # an earlier result  # N62: = 21/25"));
  });
  it("Ans from the 0.42 % row × 200: the same", () => {
    expect(py([times(PCT, "0.42", "200", "200", "21/25", true)])).toBe(file("_1 = Rational(21, 5000)*200  # an earlier result  # N62: = 21/25"));
  });
  it("‰, ppm and ppb: the chip and Ans over 10^3, 10^6 and 10^9", () => {
    const pm = ratio("21/50", "‰", "permille");
    expect(py([times(pm, "0.42", "1000", "1000", "21/50")])).toBe(file("_1 = Rational(21, 50000)*1000  # an earlier result  # N62: = 21/50"));
    const ppm = ratio("35", "ppm", "ppm");
    expect(py([times(ppm, "35", "10^6", "10^6", "35")])).toBe(file("_1 = Rational('0.000035')*10**6  # an earlier result  # N62: = 35"));
    expect(py([times(ppm, "35", "10^6", "10^6", "35", true)])).toBe(file("_1 = Rational('0.000035')*10**6  # an earlier result  # N62: = 35"));
    const ppb = ratio("3", "ppb", "ppb");
    expect(py([times(ppb, "3", "10^9", "10^9", "3", true)])).toBe(file("_1 = Rational('0.000000003')*10**9  # an earlier result  # N62: = 3"));
  });
  it("a % chip with σ: the line keeps value and σ both over 10^2 (Home takes the value; σ is not Home's)", () => {
    const c = ratio("21/50", "%", "percent", { unc: "0.05" });
    const line = JSON.parse(sessionLine(times(c, "0.42", "200", "200", "21/25"), { t: NOW, app: "0.1.0" }) ?? "{}") as { chips?: unknown };
    expect(line.chips).toEqual({ "res:1": { value: "21/5000", exact: true, unc: "0.0005" } });
    const a = JSON.parse(sessionLine(times(c, "0.42", "200", "200", "21/25", true), { t: NOW, app: "0.1.0" }) ?? "{}") as { ans?: unknown };
    expect(a.ans).toEqual({ value: "21/5000", exact: true });
    expect(py([times(c, "0.42", "200", "200", "21/25")])).toBe(file("_1 = Rational(21, 5000)*200  # an earlier result  # N62: = 21/25"));
  });
  it("the line's pure number: a quotient in lowest terms with its sign (-5/2 ‰ = -1/400), a decimal with its point moved", () => {
    const chipsOf = (c: Chip): unknown => (JSON.parse(sessionLine(times(c, "x", "2", "2", "0"), { t: NOW, app: "0.1.0" }) ?? "{}") as { chips?: unknown }).chips;
    expect(chipsOf(ratio("-5/2", "‰", "permille"))).toEqual({ "res:1": { value: "-1/400", exact: true } });
    expect(chipsOf(ratio("0.42", "%", "percent", { exact: false, unc: "1/50" }))).toEqual({ "res:1": { value: "0.0042", exact: false, unc: "1/5000" } });
  });
  it("the pure number is the exact text Giac gives: a Home row of 21/5000 before it is read by its name", () => {
    const first = row({ id: 1, uid: "r-1", latex: "0.0042", full: "21/5000", text: "0.0042" });
    expect(py([first, times(PCT, "0.42", "200", "200", "21/25")])).toBe(
      file("_1 = Rational('0.0042')  # N62: = 21/5000", "_2 = _1*200  # N62: = 21/25"),
    );
  });

  // controls: today's reading, unchanged
  it("control: a chip with no unit is its own value (= 84)", () => {
    expect(py([times({ value: "21/50", exact: true }, "0.42", "200", "200", "84")])).toBe(file("_1 = Rational(21, 50)*200  # an earlier result  # N62: = 84"));
  });
  it("control: a chip in a dimension unit is its number in that unit (R61, unit dropped)", () => {
    const m: Chip = { value: "3/2", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } };
    expect(py([times(m, "1.5", "2", "2", "3")])).toBe(file("_1 = Rational(3, 2)*2  # an earlier result  # N62: = 3"));
  });
  it("control: a unit-view row keeps its chips as they are (its % slot carries the factor, G782f1)", () => {
    const c = ratio("21/50", "%", "percent", { unc: "0.05" });
    const u = row({ latex: "\\res{1}{0.42}\\times200", chips: { "res:1": c }, full: "21/25", text: "0.84", units: { unit: "m", dim: "m1", slots: { u1: { tokens: [{ unit: "percent" }] }, u2: { tokens: [{ unit: "m" }] } } } as never });
    const line = JSON.parse(sessionLine(u, { t: NOW, app: "0.1.0" }) ?? "{}") as { chips?: unknown };
    expect(line.chips).toEqual({ "res:1": { value: "21/50", exact: true, unc: "0.05" } });
  });
});
