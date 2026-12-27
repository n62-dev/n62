// SPDX-License-Identifier: GPL-3.0-or-later
// Expected values are derived (mathematically provable decimal expansions) or follow docs/04 section 2.6 literally.
import { describe, expect, it } from "vitest";
import { decimalFromString, ZERO_VALUE, type ComplexValue } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { complexText, copyExact, copyFull, copyMark, entryText, realText, sessionCsv, sessionLatex, sessionText, tableCsv, withoutMark, type CopySource } from "./text.ts";
import { markFor, modeOf, renderNumeric, type DisplayContext } from "../state/displayMode.ts";
import { parsePastedNumber } from "./paste.ts";
import { unitLatex } from "../input/chipUnit.ts";
import { muter } from "../render/uncMute.ts";
import { reportText } from "./report.ts";

const CTX: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };

const re = (s: string): ComplexValue => ({ re: decimalFromString(s) ?? ZERO_VALUE, im: ZERO_VALUE });
const ratio = (p: bigint, q: bigint): ComplexValue => ({ re: decimalFromRational(p, q), im: ZERO_VALUE });
const done = (o: Partial<CopySource>): CopySource => ({ latex: "x", status: "done", text: "", ...o });

describe("realText: every confirmed digit, plain between 1E-4 and 1E21", () => {
  it("writes 1/3 and 2/3 with 40 digits, the last one rounded", () => {
    expect(realText(decimalFromRational(1n, 3n), 40)).toBe("0." + "3".repeat(40));
  });
  it("writes an exact 2/3's digits (the session format) rounded from the 41st, not cut", () => {
    const two3 = done({ full: "2/3", fullExact: true, value: ratio(2n, 3n), rational: { n: "2", d: "3" }, text: "0.666666666667" });
    expect(copyFull(two3, { kept: true })).toBe("0." + "6".repeat(39) + "7");
    expect(copyFull(done({ full: "-1/8", fullExact: true, value: ratio(-1n, 8n), rational: { n: "-1", d: "8" } }))).toBe("-0.125");
  });
  it("drops trailing zeros and keeps the sign", () => {
    expect(realText(decimalFromString("1.50") ?? ZERO_VALUE, 40)).toBe("1.5");
    expect(realText(decimalFromString("-1200") ?? ZERO_VALUE, 40)).toBe("-1200");
    expect(realText(ZERO_VALUE, 40)).toBe("0");
  });
  it("switches to d.ddd E±k exactly at 1E-4 and 1E21", () => {
    expect(realText(decimalFromString("0.0001") ?? ZERO_VALUE, 40)).toBe("0.0001");
    expect(realText(decimalFromString("0.00009999") ?? ZERO_VALUE, 40)).toBe("9.999E-5");
    expect(realText(decimalFromString("1e-5") ?? ZERO_VALUE, 40)).toBe("1E-5");
    expect(realText(decimalFromString("1e20") ?? ZERO_VALUE, 40)).toBe("100000000000000000000");
    expect(realText(decimalFromString("1e21") ?? ZERO_VALUE, 40)).toBe("1E21");
    expect(realText(decimalFromString("-6.02214076e23") ?? ZERO_VALUE, 40)).toBe("-6.02214076E23");
  });
  it("rounds to the confirmed digits only", () => {
    expect(realText(decimalFromString("3.14159265358979") ?? ZERO_VALUE, 5)).toBe("3.1416");
    expect(realText(decimalFromString("0.99999") ?? ZERO_VALUE, 3)).toBe("1");
  });
  it("uses the decimal comma on request", () => {
    expect(realText(decimalFromString("1.5") ?? ZERO_VALUE, 40, { decimalComma: true })).toBe("1,5");
    expect(realText(decimalFromString("1.5e-7") ?? ZERO_VALUE, 40, { decimalComma: true })).toBe("1,5E-7");
  });
});

describe("complexText: a+b*i", () => {
  const z = (a: string, b: string): ComplexValue => ({ re: decimalFromString(a) ?? ZERO_VALUE, im: decimalFromString(b) ?? ZERO_VALUE });
  it("writes both parts, i for 1", () => {
    expect(complexText(z("1.5", "-2"), 40)).toBe("1.5-2*i");
    expect(complexText(z("0", "1"), 40)).toBe("i");
    expect(complexText(z("0", "-1"), 40)).toBe("-i");
    expect(complexText(z("2", "1"), 40)).toBe("2+i");
    expect(complexText(z("0", "2.5"), 40)).toBe("2.5*i");
  });
});

describe("copyFull", () => {
  it("copies 1/3 as the fraction and an exact integer in full", () => {
    expect(copyFull(done({ full: "1/3", fullExact: true, value: ratio(1n, 3n), rational: { n: "1", d: "3" }, text: "0.333333333333" }))).toBe("1/3");
    const big = "1" + "0".repeat(60);
    expect(copyFull(done({ full: big, fullExact: true, text: "1E60" }))).toBe(big);
  });
  it("copies only the confirmed digits of an approximate result", () => {
    const v = re("1.41421356237309504880168872420969807856967");
    expect(copyFull(done({ full: "1.414213562373095", fullExact: false, value: v, facts: { exact: false, reliableDigits: 16 } }))).toBe("1.414213562373095");
    // ⚠ 5: the engine's full value is already cut, and the value path cuts too
    expect(copyFull(done({ value: v, facts: { exact: false, reliableDigits: 5 } }))).toBe("1.4142");
  });
  it("uses a CAS float's own digits, with E written as the spec says", () => {
    expect(copyFull(done({ full: "2.5E-7", fullExact: false, text: "2.5E-7" }))).toBe("2.5E-7");
    expect(copyFull(done({ full: "0.00001234", fullExact: false, text: "1.234E-5" }))).toBe("1.234E-5");
  });
  it("leaves non-numbers as the engine wrote them", () => {
    expect(copyFull(done({ text: "sqrt(2)", full: "sqrt(2)", fullExact: true }))).toBe("sqrt(2)");
    expect(copyFull(done({ text: "[1,2]", full: "[1,2]", fullExact: true }))).toBe("[1,2]");
  });
  it("copies nothing from a pending or failed entry", () => {
    expect(copyFull(done({ status: "pending", text: "" }))).toBeUndefined();
    expect(copyFull(done({ status: "error", text: "Syntax error" }))).toBeUndefined();
  });
});

describe("copyFull in PFX: Copy never takes the prefix (G224f1)", () => {
  const PFX: DisplayContext = { ...CTX, format: "pfx" };
  // 4700 and 0.000022 are exact decimals (derived): 4.7 k and 22 µ are what the screen draws, the digits are the copy's.
  it("4700 is drawn as 4.7 k and copies as 4700", () => {
    const item = done({ full: "4700", fullExact: true, text: "4700", value: re("4700"), facts: { exact: true, reliableDigits: null }, fmt: "pfx" });
    const shown = renderNumeric({ value: item.value!, facts: item.facts! }, "pfx", PFX);
    expect(shown?.text).toBe("4.7\u2009k");
    expect(copyFull(item)).toBe("4700");
  });
  it("0.000022 is drawn as 22 µ and copies as 2.2E-5: every digit, no prefix, E form below 1E-4 (docs/04 2.6)", () => {
    const item = done({ full: "0.000022", fullExact: true, text: "0.000022", value: re("0.000022"), facts: { exact: true, reliableDigits: null }, fmt: "pfx" });
    const shown = renderNumeric({ value: item.value!, facts: item.facts! }, "pfx", PFX);
    expect(shown?.text).toBe("22\u2009\u00b5");
    expect(copyFull(item)).toBe("2.2E-5");
  });
});

describe("copyExact, withoutMark", () => {
  it("gives Giac's exact text, or nothing for digits", () => {
    expect(copyExact(done({ rational: { n: "1", d: "3" }, full: "1/3", fullExact: true }))).toBe("1/3");
    expect(copyExact(done({ rational: { n: "7", d: "1" }, full: "7", fullExact: true }))).toBe("7");
    expect(copyExact(done({ full: "sqrt(2)", fullExact: true }))).toBe("sqrt(2)");
    expect(copyExact(done({ full: "1.414", fullExact: false }))).toBeUndefined();
  });
  it("takes the mark off the shown text", () => {
    expect(withoutMark("⚠ 1.4142")).toBe("1.4142");
    expect(withoutMark("≈ 0.333333333333")).toBe("0.333333333333");
    expect(withoutMark("⚠ 5 1.4142")).toBe("1.4142");
    expect(withoutMark("= 0.5")).toBe("0.5");
    expect(withoutMark("0.5")).toBe("0.5");
    expect(withoutMark("-0.5")).toBe("-0.5");
  });
});

describe("copyMark", () => {
  it("= for an exact rational shown in full, ≈ for 1/3, ⚠ n for fewer confirmed digits", () => {
    expect(copyMark(done({ value: re("0.5"), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "2" } }), CTX)).toEqual({ mark: "=" });
    expect(copyMark(done({ value: ratio(1n, 3n), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "3" } }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(done({ value: re("1.414213562373095049"), facts: { exact: false, reliableDigits: 19 } }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(done({ value: re("1.4142135623730950488"), facts: { exact: false, reliableDigits: 5 } }), CTX)).toEqual({ mark: "⚠", n: 5 });
    expect(copyMark(done({ value: re("1.5"), facts: { exact: false, reliableDigits: 40, warn: "unaudited" } }), CTX)).toEqual({ mark: "⚠", warn: "unaudited" });
  });
  it("no mark for something that is not a number", () => {
    expect(copyMark(done({ text: "sqrt(2)" }), CTX)).toBeUndefined();
  });
});

describe("R513: an exact integer written whole is marked =, whatever notation the row shows", () => {
  // 2^100 = 1267650600228229401496703205376 (derived: 2^10 = 1024, exact BigInt); shown 1.26765060023E30 at 12 digits
  const big = "1267650600228229401496703205376";
  const exact = { exact: true, reliableDigits: null } as const;
  const pow = (o: Partial<CopySource> = {}): CopySource =>
    done({ latex: "2^{100}", text: "1.26765060023E30", full: big, fullExact: true, value: re(big), facts: exact, ...o });
  const SCI: DisplayContext = { ...CTX, format: "sci" };
  it("2^100 at 12 digits, Std and Sci: copyMark =, the session line and the CSV mark =", () => {
    for (const ctx of [CTX, SCI]) {
      expect(copyMark(pow(), ctx)).toEqual({ mark: "=" });
      expect(sessionText([pow()], {}, ctx)).toBe(`2^100 = ${big}`);
      expect(sessionCsv([pow()], {}, ctx).split("\r\n")[1]).toBe(`2^100,${big},=,,`);
    }
  });
  it("-(10^15)-1 at 12 digits (shown -1E15): =", () => {
    const n = pow({ latex: "-10^{15}-1", text: "-1E15", full: "-1000000000000001", value: re("-1000000000000001") });
    expect(copyMark(n, CTX)).toEqual({ mark: "=" });
  });
  it("controls: exp(70), 1/3, an inexact chip and a unit row keep their marks", () => {
    const e70 = done({ latex: "e^{70}", text: "2.51543867092E30", full: "2515438670919167.0E15", fullExact: false, value: re("2.51543867091916716e30"), facts: { exact: false, reliableDigits: 19 } });
    expect(copyMark(e70, CTX)).toEqual({ mark: "≈" });
    expect(copyMark(done({ value: ratio(1n, 3n), facts: exact, rational: { n: "1", d: "3" }, full: "1/3", fullExact: true }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(pow({ inexactInput: true }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(pow({ units: { input: "x", text: " m" } }), CTX)?.mark).toBe("≈");
  });
  it("LaTeX keeps the screen's mark", () => {
    expect(sessionLatex([pow({ resultLatex: "1.26765060023E30" })], {}, CTX, "v").split("\n")[1]).toContain("\\approx");
  });
});

describe("R1081: an exact rational whose decimal ends, written whole, is marked =", () => {
  // F = N_A·e, exact (SI 2019): 120606665154137523/1250000000000 = 96485.3321233100184 (derived), 18 digits, over the 12 shown
  const q = (p: bigint, d: bigint, o: Partial<CopySource> = {}): CopySource =>
    done({ view: "home", value: ratio(p, d), facts: { exact: true, reliableDigits: null }, rational: { n: String(p), d: String(d) }, full: `${p}/${d}`, fullExact: true, ...o });
  const faraday = (o: Partial<CopySource> = {}): CopySource => q(120606665154137523n, 1250000000000n, { latex: "F", ...o });
  const F = "96485.3321233100184";
  it("F: copyMark =, the session line and the CSV mark =", () => {
    expect(copyMark(faraday(), CTX)).toEqual({ mark: "=" });
    expect(sessionText([faraday()], {}, CTX)).toBe(`F = ${F}`);
    expect(sessionCsv([faraday()], {}, CTX).split("\r\n")[1]).toBe(`F,${F},=,,`);
  });
  it("1/2^20 (14 digits, derived) = and 1/8 =", () => {
    expect(copyMark(q(1n, 1048576n), CTX)).toEqual({ mark: "=" });
    expect(copyMark(q(1n, 8n), CTX)).toEqual({ mark: "=" });
  });
  it("controls: 1/3 (40 digits), 1/2^58 (41, cut), an inexact input (G919) and a lost σ keep their marks", () => {
    expect(copyMark(q(1n, 3n), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(q(1n, 2n ** 58n), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(faraday({ rational: undefined, inexactInput: true }), CTX)).toEqual({ mark: "≈" });
    expect(copyMark(faraday({ facts: { exact: true, reliableDigits: null, why: { sigmaLost: ["a"] } } }), CTX)?.mark).toBe("⚠");
  });
});

describe("R975: an inexact row whose kept text is all digits copies the digits it shows, an exact integer whole", () => {
  // FACTS=1 node tools/probes/engine.ts 'det(inv(approx(10^-7*[[6.02*10^-3,12],[pi,3.7]])))' (RAD 12): shown ⚠ -2.65415055309E12, full "-2654150553093"
  const kept = "-0.2654150553093014071572050956744258691668e13";
  const det = (o: Partial<CopySource> = {}): CopySource =>
    done({ view: "home", latex: "x", text: "-2.65415055309E12", full: "-2654150553093", fullExact: false, value: re(kept), facts: { exact: false, reliableDigits: 13, warn: "unaudited" }, ...o });
  it("a bare ⚠ copies its 12 shown digits, not the 13 of `full`", () => {
    expect(copyFull(det(), {}, undefined)).toBe("-2654150553090");
    expect(copyMark(det(), CTX)).toEqual({ mark: "⚠", warn: "unaudited" });
  });
  it("CAS: the same row (view cas) copies the same", () => {
    expect(copyFull(det({ view: "cas" }))).toBe("-2654150553090");
  });
  it("controls: 2^100 whole and =, a 500-digit CAS exact integer whole, a checked ≈ integer its confirmed digits", () => {
    const big = "1267650600228229401496703205376";
    const pow = done({ latex: "2^{100}", text: "1.26765060023E30", full: big, fullExact: true, value: re(big), facts: { exact: true, reliableDigits: null } });
    expect(copyFull(pow)).toBe(big);
    expect(copyMark(pow, CTX)).toEqual({ mark: "=" });
    const n500 = "7" + "3".repeat(499);
    expect(copyFull(done({ view: "cas", text: n500, full: n500, fullExact: true, value: re(n500), facts: { exact: true, reliableDigits: null } }))).toBe(n500);
    // 2654150553093 with 13 confirmed (no warning): a mark ≈, its 13 digits
    const checked = det({ facts: { exact: false, reliableDigits: 13 } });
    expect(copyFull(checked)).toBe("-2654150553093");
    expect(copyMark(checked, CTX)).toEqual({ mark: "≈" });
  });
});

describe("sessionText: a unit-view row (R63f2)", () => {
  // t04: 2π·25 mm to m = 0.1570796326794896619… (oracle, tasks.yaml t04); t10: 39.488 ± 1.2 m² (derived, decisions R61)
  const t04 = done({
    latex: "2\\times\\pi\\times25",
    text: "0.157079632679",
    full: "0.1570796326794896619",
    value: re("0.1570796326794896619"),
    facts: { exact: false, reliableDigits: null },
    units: { input: "2\\times\\pi\\times25\\,\\mathrm{mm}\\to\\,\\mathrm{m}", text: " m" },
  });
  const t10 = done({
    latex: "12.34\\pm0.05\\times3.2\\pm0.1",
    text: "39.488",
    full: "39.488",
    value: re("39.488"),
    facts: { exact: false, reliableDigits: null },
    units: { input: "12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m}", text: " ± 1.2 m²" },
  });
  it("writes the request with its units and the arrow, and the value with its unit", () => {
    expect(sessionText([t04], {}, CTX)).toBe("2×π×25 mm → m ≈ 0.1570796326794896619 m");
  });
  it("t10 ends in ± 1.2 m²", () => {
    const line = sessionText([t10], {}, CTX);
    expect(line.endsWith(" 39.488 ± 1.2 m²")).toBe(true);
    expect(line).toBe("12.34±0.05 m×3.2±0.1 m ≈ 39.488 ± 1.2 m²");
  });
  it("the decimal comma rewrites the unit text too", () => {
    expect(sessionText([t10], { decimalComma: true }, { ...CTX, decimalComma: true }).endsWith(" 39,488 ± 1,2 m²")).toBe(true);
  });
  it("R134: a rare pair (drawn in pas-rare) is written without its class", () => {
    const rare = done({ ...t04, units: { input: "5\\,\\class{pas-rare}{\\mathrm{M}\\mathrm{m}}\\to\\,\\mathrm{m}", text: " m" } });
    const line = sessionText([rare], {}, CTX);
    expect(line).toBe("5 Mm → m ≈ 0.1570796326794896619 m");
    expect(line).not.toContain("\\");
  });
  it("a row without those fields keeps today's line", () => {
    expect(sessionText([{ ...t04, units: {} }], {}, CTX)).toBe("2×π×25 ≈ 0.1570796326794896619");
    expect(sessionText([{ ...t04, units: { input: 5, text: " m" } }], {}, CTX)).toBe("2×π×25 ≈ 0.1570796326794896619");
  });
});

// R269: Copy on a unit-view row writes the value, its ± σ and its unit, as Copy as shown and Share do (docs/04 2.6). Values:
// t10 derived (12.34·3.2 = 39.488, σ 1.2 by G41, decisions R61), t04 oracle (tasks.yaml t04), 20 m/s and √2 derived.
describe("copyFull: a unit-view row (R269)", () => {
  const unit = (o: Partial<CopySource>, text: string): CopySource => done({ ...o, units: { input: "x\\,\\mathrm{m}", text } });
  const t10 = unit({ text: "39.488", full: "39.488", value: re("39.488"), facts: { exact: false, reliableDigits: null } }, " ± 1.2 m²");
  it("20 m/s: an exact integer and its unit", () => {
    expect(copyFull(unit({ text: "20", full: "20", fullExact: true, value: re("20"), facts: { exact: true, reliableDigits: null } }, " m/s"))).toBe("20 m/s");
  });
  it("t10: the value, ± σ with its digits as shown, the unit", () => {
    expect(copyFull(t10)).toBe("39.488 ± 1.2 m²");
    expect(copyFull({ ...t10, units: { text: " ± 0.0012 m²" } })).toBe("39.488 ± 0.0012 m²");
  });
  it("the decimal comma rewrites the value and σ", () => {
    expect(copyFull(t10, { decimalComma: true })).toBe("39,488 ± 1,2 m²");
  });
  it("a ⚠ row keeps only its confirmed digits, then the unit", () => {
    const sqrt2 = unit({ text: "1.41421356237", full: "1.4142135623730950488", value: re("1.4142135623730950488"), facts: { exact: false, reliableDigits: 5 } }, " m");
    expect(copyFull(sqrt2)).toBe("1.4142 m");
  });
  it("t04: every digit of a ≈ row in the unit shown", () => {
    const t04 = unit({ text: "0.157079632679", full: "0.1570796326794896619", value: re("0.1570796326794896619"), facts: { exact: false, reliableDigits: null } }, " m");
    expect(copyFull(t04)).toBe("0.1570796326794896619 m");
  });
  it("a unit text that is not a string adds nothing; a Home row is unchanged", () => {
    expect(copyFull({ ...t10, units: { text: 5 } })).toBe("39.488");
    expect(copyFull({ ...t10, units: undefined })).toBe("39.488");
  });
});

describe("sessionText", () => {
  it("writes one line per finished entry: input, mark, full value", () => {
    const items: CopySource[] = [
      done({ latex: "\\frac12", text: "0.5", full: "1/2", fullExact: true, value: re("0.5"), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "2" } }),
      done({ latex: "\\frac{1}{3}", text: "0.333", full: "1/3", fullExact: true, value: ratio(1n, 3n), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "3" } }),
      done({ latex: "\\sqrt{2}", text: "1.41421356237", full: "1.4142135623730950488", fullExact: false, value: re("1.4142135623730950488"), facts: { exact: false, reliableDigits: 5 } }),
      done({ latex: "1+", status: "error", text: "Syntax error" }),
      done({ latex: "2", status: "pending" }),
    ];
    expect(sessionText(items, {}, CTX).split("\n")).toEqual([
      "1/2 = 0.5",
      "1/3 ≈ 0." + "3".repeat(40),
      "sqrt(2) ⚠ 5 1.4142",
      "1+ → Syntax error",
    ]);
  });
  it("uses the item's own mode: its mark is markFor(item, modeOf(item), ctx) (R69 fix)", () => {
    const base = done({ value: re("1.5"), facts: { exact: true, reliableDigits: null }, rational: { n: "3", d: "2" } });
    for (const extra of [{ fmt: "fix" as const }, { fmt: "sci" as const }, { form: "frac" as const }, { fmt: "mixed" as const }, { form: "dec" as const, fmt: "sci" as const }]) {
      const item = { ...base, ...extra };
      const ctx: DisplayContext = { ...CTX, format: "eng", digits: 3 };
      const want = markFor(item, modeOf(item, ctx), ctx);
      expect(want).not.toBeNull();
      expect(copyMark(item, ctx)).toEqual(want);
      expect(sessionText([item], {}, ctx)).toContain(` ${want?.mark} `);
    }
    // a row drawn as a fraction is "=" on screen even where the plain notation would say "≈"
    const third = done({ value: ratio(1n, 3n), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "3" } });
    expect(copyMark(third, CTX)).toEqual({ mark: "≈" });
  });
  it("a fraction item copies with the mark of the decimal it writes (R69f1)", () => {
    const third = done({ value: ratio(1n, 3n), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "3" }, full: "1/3", fullExact: true });
    const quarter = done({ value: re("0.25"), facts: { exact: true, reliableDigits: null }, rational: { n: "1", d: "4" }, full: "1/4", fullExact: true });
    expect(sessionText([{ ...third, fmt: "frac" }], {}, CTX)).toContain(" ≈ 0.3333");
    expect(sessionText([{ ...third, form: "frac" }], {}, CTX)).toContain(" ≈ ");
    expect(sessionText([{ ...quarter, fmt: "frac" }], {}, CTX)).toContain(" = 0.25");
    expect(sessionText([{ ...quarter, fmt: "mixed" }], {}, CTX)).toContain(" = 0.25");
  });
  it("is empty when nothing finished", () => {
    expect(sessionText([done({ status: "pending" })], {}, CTX)).toBe("");
  });
  it("R306: an entry's matrix follows the decimal comma setting, in Share and in the CSV's input column", () => {
    const row = done({ status: "error", latex: "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", text: "x" });
    expect(sessionText([row], { decimalComma: true }, { ...CTX, decimalComma: true })).toBe("[[1;2];[3;4]] → x");
    expect(sessionText([row], {}, CTX)).toBe("[[1,2],[3,4]] → x");
    expect(sessionCsv([row], { decimalComma: true }, { ...CTX, decimalComma: true }).split("\r\n")[1]).toBe('"[[1;2];[3;4]]";x;;;');
  });
});

// R992: Share session and Report a problem mark a row as the screen does (Session.mark: markFor), as CSV and LaTeX do.
// The items are casItem's for the real engine's CAS results (probe tools/probes/review-1208/vvr-session-mark-real.mts, RAD 12).
describe("R992: sessionText marks a row without a value as the screen does", () => {
  // casItem marks it `approximate` (a float in a non-number), which the screen's markFor reads; Share gets the whole item
  const evalfX = Object.assign(done({
    latex: "\\operatorname{evalf}\\left(x+\\sqrt{2}\\right)", view: "cas", text: "x+1.41421356237", resultLatex: "x+1.41421356237",
    full: "x+1.41421356237", fullExact: false, facts: { exact: false, reliableDigits: null, warn: "unchecked", why: { once: true } },
  }), { approximate: true });
  const third39 = "0." + "3".repeat(39);
  const twoThirds39 = "0." + "6".repeat(38) + "7";
  const element = (v: ComplexValue) => ({ exact: false, reliableDigits: 39, value: v });
  const evalfList = done({
    latex: "\\operatorname{evalf}\\left(\\left[\\frac13,\\frac23\\right]\\right)", view: "cas", text: "[0.333333333333,0.666666666667]",
    resultLatex: "\\left[0.333333333333,0.666666666667\\right]", full: `[${third39},${twoThirds39}]`, fullExact: false,
    facts: { exact: false, reliableDigits: 39, items: [element(ratio(1n, 3n)), element(ratio(2n, 3n))] },
  });
  const xSquared = done({ latex: "x^{2}", view: "cas", text: "x^2", resultLatex: "x^{2}", full: "x^2", fullExact: true });
  const glyph = (i: CopySource): string => {
    const line = sessionText([i], {}, CTX);
    return line.slice(entryText(i.latex).length + 1).split(" ")[0] ?? "";
  };
  it("the screen's marks: ⚠ for evalf(x+sqrt(2)), ≈ for evalf([1/3,2/3]), none for x^2", () => {
    expect(markFor(evalfX, modeOf(evalfX, CTX), CTX)?.mark).toBe("⚠");
    expect(markFor(evalfList, modeOf(evalfList, CTX), CTX)?.mark).toBe("≈");
    expect(markFor(xSquared, modeOf(xSquared, CTX), CTX)).toBeNull();
  });
  it("evalf(x+sqrt(2)): ⚠ in the shared line, as in the CSV", () => {
    expect(sessionText([evalfX], {}, CTX)).toBe(`${entryText(evalfX.latex)} ⚠ x+1.41421356237`);
    expect(sessionCsv([evalfX], {}, CTX).split("\r\n")[1]).toBe(`${entryText(evalfX.latex)},x+1.41421356237,⚠,,`);
  });
  it("evalf([1/3,2/3]): ≈ in the shared line, as in the CSV", () => {
    expect(glyph(evalfList)).toBe("≈");
    expect(sessionCsv([evalfList], {}, CTX).split("\r\n")[1]?.split(",").at(-3)).toBe("≈");
  });
  it("the Report a problem text of the session holds the same glyphs", () => {
    const text = reportText("0.0.0", "test", sessionText([evalfX, evalfList, xSquared], {}, CTX));
    expect(text.split("\n").slice(3).map((l) => l.split(" ").find((w) => /^[=≈⚠→⇒]$/.test(w)))).toEqual(["⚠", "≈", "="]);
  });
  it("controls: CSV and LaTeX of the three rows as before, byte for byte", () => {
    const rows = [evalfX, evalfList, xSquared];
    expect(sessionCsv(rows, {}, CTX)).toBe(
      `input,value,mark,unit,sigma\r\nevalf(x+sqrt(2)),x+1.41421356237,⚠,,\r\n"evalf([1/3,2/3])","[${third39},${twoThirds39}]",≈,,\r\nx^2,x^2,=,,\r\n`,
    );
    expect(sessionLatex(rows, {}, CTX, "v")).toBe(
      "% n62 v · preview: the form of this file can change\n" +
        "\\begin{align*}\\operatorname{evalf}\\left(x+\\sqrt{2}\\right) &\\mathrel{\\triangle} x+1.41421356237\\quad\\text{(evaluated once, nothing to compare)}\\end{align*}\n" +
        "\\begin{align*}\\operatorname{evalf}\\left(\\left[\\frac13,\\frac23\\right]\\right) &\\approx [0.333333333333,0.666666666667]\\end{align*}\n" +
        "\\begin{align*}x^{2} &= x^{2}\\end{align*}\n",
    );
  });
  it("controls: √2 with its value and nothing in doubt stays ≈ (R69)", () => {
    const sqrt2 = done({ latex: "\\sqrt{2}", text: "1.41421356237", full: "1.4142135623730950488016887242096980785697", fullExact: false, value: re("1.4142135623730950488016887242096980785697"), facts: { exact: false, reliableDigits: null } });
    expect(markFor(sqrt2, modeOf(sqrt2, CTX), CTX)?.mark).toBe("≈");
    expect(glyph(sqrt2)).toBe("≈");
  });
  it("controls: CAS x^2 stays =, an error row keeps →", () => {
    expect(sessionText([xSquared], {}, CTX)).toBe("x^2 = x^2");
    expect(sessionText([done({ latex: "1+", status: "error", text: "Syntax error" })], {}, CTX)).toBe("1+ → Syntax error");
  });
});

describe("entryText", () => {
  it("reads as plain text", () => {
    expect(entryText("2\\times\\left(3+4\\right)")).toBe("2×(3+4)");
    expect(entryText("x^{2}+\\frac{1}{x}")).toBe("x^2+1/x");
    expect(entryText("\\frac{a+1}{b}^{-1}")).toBe("(a+1)/b^-1");
    expect(entryText("\\frac13")).toBe("1/3");
    expect(entryText("\\res{1}{0.5}+\\ans")).toBe("0.5+Ans");
  });
  it("R134: a class wrapper, Greek letters, constants with braces and a command before \\mathrm read as text", () => {
    expect(entryText("\\class{pas-rare}{\\mathrm{M}\\mathrm{m}}")).toBe("Mm");
    expect(entryText("\\htmlStyle{background:red}{\\mathrm{m}^{2}}")).toBe("m^2");
    expect(entryText("2\\alpha+\\varepsilon")).toBe("2α+ε");
    expect(entryText("\\theta+\\Delta x")).toBe("θ+Δ·x"); // R354: a product of names has its dot
    expect(entryText("\\alpha x")).toBe("α·x");
    expect(entryText("\\pi r")).toBe("π r");
    expect(entryText("2\\varphi\\Omega")).toBe("2φ·Ω");
    expect(entryText("\\mu_{0}")).toBe("μ_0");
    expect(entryText("G\\times\\const{alpha}{\\alpha}")).toBe("G×α");
    expect(entryText("\\const{mu_0}{\\mu_{0}}\\times2")).toBe("μ_0×2");
    expect(entryText("\\const{mu_B}{\\mu_{\\mathrm{B}}}")).toBe("μ_B");
    expect(entryText("\\const{x}{\\mathrm{inverse\\_conductance}}")).toBe("inverse_conductance");
    expect(entryText("\\to\\mathrm{m}")).toBe("→ m");
    expect(entryText("\\mathrm{\\mu}\\mathrm{m}")).toBe("μm");
    expect(entryText("5\\,\\class{pas-rare}{\\mathrm{M}\\mathrm{m}}\\to\\mathrm{m}")).toBe("5 Mm → m");
  });
});

describe("tableCsv", () => {
  it("writes a header and rows with CRLF line ends", () => {
    expect(tableCsv(["x", "F1"], [["0", "1"], ["0.5", "0.25"]])).toBe("x,F1\r\n0,1\r\n0.5,0.25\r\n");
  });
  it("uses ; with the decimal comma and quotes what needs it", () => {
    expect(tableCsv(["x", "a;b"], [["0,5", 'say "hi"']], { decimalComma: true })).toBe('x;"a;b"\r\n0,5;"say ""hi"""\r\n');
  });
});

describe("G46f1: a DEG result copies the text drawn, not the radian full", () => {
  const item = done({ text: "pi/180*cos(x)", full: "pi/180*cos(pi/180*x)", fullExact: true, drawn: "pi/180*cos(x)" });
  it("copyFull and copyExact give the drawn text; sessionText too", () => {
    expect(copyFull(item)).toBe("pi/180*cos(x)");
    expect(copyExact(item)).toBe("pi/180*cos(x)");
    expect(sessionText([item], {}, CTX)).toContain("pi/180*cos(x)");
    expect(sessionText([item], {}, CTX)).not.toContain("pi/180*x");
  });
  it("without drawn nothing changes (RAD)", () => {
    expect(copyFull({ ...item, drawn: undefined })).toBe("pi/180*cos(pi/180*x)");
    expect(copyExact({ ...item, drawn: undefined })).toBe("pi/180*cos(pi/180*x)");
  });
});

describe("R947 (F484): a full-value Copy writes digits, never an exact text Paste refuses", () => {
  const frac = (n: bigint, d: bigint, drawn?: string): CopySource =>
    done({ text: drawn ?? `${n}/${d}`, full: `${n}/${d}`, fullExact: true, drawn, value: ratio(n, d), rational: { n: String(n), d: String(d) } });
  it("a DEG CAS fraction (drawn text, rational) copies its ending decimal, else the fraction, and reads back", () => {
    expect(copyFull(frac(-971n, 20n, "-971/20"))).toBe("-48.55");
    expect(copyFull(frac(829n, 20n, "829/20"))).toBe("41.45");
    expect(copyFull(frac(1n, 180n, "1/180"))).toBe("1/180");
    expect(parsePastedNumber(copyFull(frac(-971n, 20n, "-971/20"))!)).not.toBeNull();
    expect(parsePastedNumber(copyFull(frac(4n, 3n, "4/3"))!)).not.toBeNull();
  });
  it("controls: the same fraction in RAD, an integer and a plain number copy as before", () => {
    expect(copyFull(frac(-971n, 20n))).toBe("-48.55");
    expect(copyFull(done({ full: "42", fullExact: true, drawn: "42", rational: { n: "42", d: "1" }, value: ratio(42n, 1n) }))).toBe("42");
    expect(copyFull(done({ full: "1.5", value: re("1.5") }))).toBe("1.5");
  });
  it("a Home list of exact irrational elements copies its decimals, a matrix too", () => {
    const sqrt2 = { exact: true, value: { re: decimalFromString("1.414213562373095048801688724209698078570")!, im: ZERO_VALUE }, reliableDigits: null };
    const one = { exact: true, value: re("1"), reliableDigits: null };
    const list = done({ text: "[sqrt(2),1]", full: "[sqrt(2),1]", fullExact: true, facts: { exact: true, reliableDigits: null, items: [sqrt2, one] } });
    expect(copyFull(list)).toBe("[1.41421356237309504880168872420969807857,1]");
    const braces = done({ text: "{sqrt(2),1}", full: "{sqrt(2),1}", fullExact: true, facts: { exact: true, reliableDigits: null, braces: true, items: [sqrt2, one] } });
    expect(copyFull(braces)).toBe("{1.41421356237309504880168872420969807857,1}");
    expect(parsePastedNumber(copyFull(braces)!)).not.toBeNull();
    const m = done({ text: "[[sqrt(2),1],[1,sqrt(2)]]", full: "[[sqrt(2),1],[1,sqrt(2)]]", fullExact: true, facts: { exact: true, reliableDigits: null, shape: [2, 2], items: [sqrt2, one, one, sqrt2] } });
    expect(copyFull(m)).toBe("[[1.41421356237309504880168872420969807857,1],[1,1.41421356237309504880168872420969807857]]");
  });
});

describe("R947f1: a list's exact elements are written as the scalar writes them", () => {
  const exactEl = (n: bigint, d = 1n) => ({ exact: true, value: ratio(n, d), reliableDigits: null });
  const listOf = (full: string, items: ReturnType<typeof exactEl>[]): CopySource =>
    done({ text: full, full, fullExact: true, facts: { exact: true, reliableDigits: null, braces: true, items } });
  it("2^200 and 1: both integers whole, and Paste reads the list back as those integers", () => {
    const big = 2n ** 200n;
    const c = copyFull(listOf(`list[${big},1]`, [exactEl(big), exactEl(1n)]));
    expect(c).toBe(`{${big},1}`);
    expect(c).toBe(`{1606938044258990275541962092341162602522202993782792835301376,1}`);
    expect(parsePastedNumber(c!)?.latex).toBe(`\\left\\{${big},1\\right\\}`);
    expect(copyFull(done({ full: String(big), fullExact: true, value: ratio(big, 1n), rational: { n: String(big), d: "1" } }))).toBe(String(big));
  });
  it("9409/9450 in a list copies 40 digits rounded from the 41st (…757, Python Decimal), as the session format's scalar", () => {
    const scalar = copyFull(done({ full: "9409/9450", fullExact: true, value: ratio(9409n, 9450n), rational: { n: "9409", d: "9450" } }), { kept: true });
    expect(scalar).toBe("0.9956613756613756613756613756613756613757");
    const m = copyFull(listOf("list[97/50,3/20,9409/9450]", [exactEl(97n, 50n), exactEl(3n, 20n), exactEl(9409n, 9450n)]));
    expect(m).toBe(`{1.94,0.15,${scalar}}`);
    const neg = copyFull(listOf("list[-9409/9450]", [exactEl(-9409n, 9450n)]));
    expect(neg).toBe(`{-${scalar}}`);
  });
  it("a matrix of fractions, and an element that is no plain number, keep their texts", () => {
    const m = done({ text: "", full: "[[1/3,2],[sqrt(2),1]]", fullExact: true, facts: { exact: true, reliableDigits: null, shape: [2, 2], items: [exactEl(1n, 3n), exactEl(2n), { exact: true, value: re("1.414213562373095048801688724209698078570"), reliableDigits: null }, exactEl(1n)] } });
    expect(copyFull(m)).toBe("[[0." + "3".repeat(40) + ",2],[1.41421356237309504880168872420969807857,1]]");
  });
});

describe("R947f2: the elements are read by giacPrint.ts, strings and Giac's type prefixes included", () => {
  const exactEl = (n: bigint, d = 1n) => ({ exact: true, value: ratio(n, d), reliableDigits: null });
  const third40 = "0." + "3".repeat(40);
  it("a string element holding a comma and a bracket beside 2/3: 2/3 still copies 40 digits ending in 7", () => {
    const str = { exact: false, value: re("1"), reliableDigits: null };
    const l = done({ text: "", full: 'list["a,]b",2/3]', fullExact: true, facts: { exact: true, reliableDigits: null, braces: true, items: [str, exactEl(2n, 3n)] } });
    expect(copyFull(l)).toBe("{1,0." + "6".repeat(39) + "7}");
  });
  it("a matrix printed with Giac's matrix prefix: 1/3 copies its 40 digits", () => {
    const m = done({ text: "", full: "matrix[[1/3,2],[3,4]]", fullExact: true, facts: { exact: true, reliableDigits: null, shape: [2, 2], items: [exactEl(1n, 3n), exactEl(2n), exactEl(3n), exactEl(4n)] } });
    expect(copyFull(m)).toBe(`[[${third40},2],[3,4]]`);
    const rows = done({ text: "", full: "matrix[list[1/3,2],list[3,4]]", fullExact: true, facts: { exact: true, reliableDigits: null, shape: [2, 2], items: [exactEl(1n, 3n), exactEl(2n), exactEl(3n), exactEl(4n)] } });
    expect(copyFull(rows)).toBe(`[[${third40},2],[3,4]]`);
  });
});

describe("R100 (bu-6 = be-8): a drawn list copies with the decimal comma", () => {
  const list = done({ text: "{1.5,2}", full: "list[1.5,2]", drawn: "{1.5,2}" });
  const exact = done({ text: "{3/2,2}", full: "list[3/2,2]", fullExact: true, drawn: "{3/2,2}" });
  it("comma: the mark in the numbers and ; between the elements", () => {
    expect(copyFull(list, { decimalComma: true })).toBe("{1,5;2}");
    expect(copyFull(exact, { decimalComma: true })).toBe("{3/2;2}");
  });
  it("point: as drawn", () => {
    expect(copyFull(list)).toBe("{1.5,2}");
    expect(copyFull(exact)).toBe("{3/2,2}");
  });
});

// G232: the history as CSV and as LaTeX. Values are the ones sessionText tests derive (1/2, 1/3, √2 at 5 confirmed
// digits, t10 of decisions R61); the file's form is a preview (v0.1.0), the tests pin it so a change is seen.
describe("sessionCsv / sessionLatex (G232)", () => {
  const exact = { exact: true, reliableDigits: null } as const;
  const half = done({ latex: "\\frac12", resultLatex: "0.5", text: "0.5", full: "1/2", fullExact: true, value: re("0.5"), facts: exact, rational: { n: "1", d: "2" } });
  const third = done({ latex: "\\frac{1}{3}", resultLatex: "0.333333333333", text: "0.333333333333", full: "1/3", fullExact: true, value: ratio(1n, 3n), facts: exact, rational: { n: "1", d: "3" } });
  const root = done({ latex: "\\sqrt{2}", resultLatex: "1.4142", text: "1.41421356237", full: "1.4142135623730950488", fullExact: false, value: re("1.4142135623730950488"), facts: { exact: false, reliableDigits: 5 } });
  const comma = done({ latex: "\\max(1,2)", text: "2", full: "2", fullExact: true, value: re("2"), facts: exact, rational: { n: "2", d: "1" } });
  const bad = done({ latex: "1+", status: "error", text: "Syntax error" });
  const wait = done({ latex: "2", status: "pending" });
  const unit = done({
    latex: "12.34\\pm0.05\\times3.2\\pm0.1",
    resultLatex: "39.488",
    text: "39.488",
    full: "39.488",
    value: re("39.488"),
    facts: { exact: false, reliableDigits: null },
    units: { input: "12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m}", text: " ± 1.2 m²", unit: "m²", unc: { text: "1.2" }, latex: `\\pm1.2${unitLatex("m²")}` },
  });
  const rows = [half, third, root, comma, bad, wait, unit];

  it("CSV: the header input,value,mark,unit,sigma, then one row per finished entry, CRLF, no comment line", () => {
    const csv = sessionCsv(rows, {}, CTX);
    expect(csv).toBe(
      [
        "input,value,mark,unit,sigma",
        "1/2,0.5,=,,",
        "1/3,0." + "3".repeat(40) + ",≈,,",
        "sqrt(2),1.4142,⚠,,",
        '"max(1,2)",2,=,,',
        "1+,Syntax error,,,",
        "12.34±0.05 m×3.2±0.1 m,39.488,≈,m²,1.2",
      ].join("\r\n") + "\r\n",
    );
  });
  it("CSV: full-precision values, and with the decimal comma the separator is ; as in tableCsv", () => {
    const csv = sessionCsv([third, unit, comma], { decimalComma: true }, { ...CTX, decimalComma: true });
    expect(csv).toBe(
      ["input;value;mark;unit;sigma", "1/3;0," + "3".repeat(40) + ";≈;;", "12.34±0.05 m×3.2±0.1 m;39,488;≈;m²;1,2", "max(1,2);2;=;;"].join("\r\n") + "\r\n",
    );
    expect(sessionCsv([comma], { decimalComma: true }, { ...CTX, decimalComma: true })).not.toContain('"');
  });
  it("CSV and LaTeX: empty when nothing finished (the caller says so)", () => {
    expect(sessionCsv([wait], {}, CTX)).toBe("");
    expect(sessionLatex([wait], {}, CTX, "0.1.0")).toBe("");
    expect(sessionCsv([], {}, CTX)).toBe("");
  });
  it("LaTeX: the preview comment first, then one align* line per row with the mark as a relation", () => {
    const lines = sessionLatex(rows, {}, CTX, "0.1.0").split("\n");
    expect(lines).toEqual([
      "% n62 0.1.0 · preview: the form of this file can change",
      "\\begin{align*}\\frac12 &= 0.5\\end{align*}",
      "\\begin{align*}\\frac{1}{3} &\\approx 0.333333333333\\end{align*}",
      "\\begin{align*}\\sqrt{2} &\\mathrel{\\triangle} 1.4142\\quad\\text{(5 of 12 digits confirmed)}\\end{align*}",
      "\\begin{align*}\\max(1,2) &= 2\\end{align*}",
      "\\begin{align*}1+ &\\rightarrow \\text{Syntax error}\\end{align*}",
      "\\begin{align*}12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m} &\\approx 39.488\\,\\pm1.2\\,\\text{m²}\\end{align*}",
      "",
    ]);
  });
  it("LaTeX: an error's text is escaped, a row without a drawn result gives its value", () => {
    const e = done({ latex: "x", status: "error", text: "100% of a_b & #1" });
    expect(sessionLatex([e], {}, CTX, "0.1.0").split("\n")[1]).toBe("\\begin{align*}x &\\rightarrow \\text{100\\% of a\\_b \\& \\#1}\\end{align*}");
    expect(sessionLatex([{ ...half, resultLatex: undefined }], {}, CTX, "0.1.0").split("\n")[1]).toBe("\\begin{align*}\\frac12 &= 0.5\\end{align*}");
  });
  it("LaTeX: a row in the a b/c form (Format key) is drawn as a fraction with the mark the screen shows, not the stored decimal", () => {
    const f = { ...third, fmt: "frac" as const, view: "home" };
    expect(sessionLatex([f], {}, CTX, "0.1.0").split("\n")[1]).toBe("\\begin{align*}\\frac{1}{3} &= \\frac{1}{3}\\end{align*}");
  });
  it("LaTeX: with the decimal comma every row has it, with or without a stored LaTeX", () => {
    const c = { ...CTX, decimalComma: true };
    const lines = sessionLatex([half, { ...half, resultLatex: undefined, facts: undefined }, { ...unit }], { decimalComma: true }, c, "0.1.0").split("\n");
    expect(lines[1]).toBe("\\begin{align*}\\frac12 &= 0{,}5\\end{align*}");
    expect(lines[2]).toBe("\\begin{align*}\\frac12 &= 0{,}5\\end{align*}");
    expect(lines[3]).toBe("\\begin{align*}12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m} &\\approx 39{,}488\\,\\pm1{,}2\\,\\text{m²}\\end{align*}");
  });
  // G400: a Home row with σ (2×G: the facts engine/constUnc.ts gives, σ 3.0e-15 as in the bu-3 probe); its σ line reads
  // sigmaText (`3.0ᴇ-15`), the files write it as the work report does (`E`, the decimal comma when set).
  const sigmaFacts = { exact: false, reliableDigits: null, uncSigma: "3.0e-15", uncDigits: 5 } as const;
  const twoG = done({ latex: "2\\times G", view: "home", text: "1.33486E-10", full: "1.33486E-10", fullExact: false, value: re("1.33486e-10"), facts: sigmaFacts });
  it("G400: CSV's sigma column holds a Home row's σ as the work report writes it; unit, plain and error rows unchanged", () => {
    expect(sessionCsv([twoG, unit, half, bad], {}, CTX)).toBe(
      ["input,value,mark,unit,sigma", "2× G,1.33486E-10,≈,,3.0E-15", "12.34±0.05 m×3.2±0.1 m,39.488,≈,m²,1.2", "1/2,0.5,=,,", "1+,Syntax error,,,"].join("\r\n") + "\r\n",
    );
    const c = { ...CTX, decimalComma: true };
    expect(sessionCsv([twoG, unit, root], { decimalComma: true }, c)).toBe(
      ["input;value;mark;unit;sigma", "2× G;1,33486E-10;≈;;3,0E-15", "12.34±0.05 m×3.2±0.1 m;39,488;≈;m²;1,2", "sqrt(2);1,4142;⚠;;"].join("\r\n") + "\r\n",
    );
    // fix round 2: a PFX (or ENG) row's σ in the value's notation (E), never the σ line's prefix: the cell reads as a number
    expect(sessionCsv([{ ...twoG, fmt: "pfx" }, { ...twoG, fmt: "eng" }], {}, CTX)).toBe(
      ["input,value,mark,unit,sigma", "2× G,1.33486E-10,≈,,3.0E-15", "2× G,1.33486E-10,≈,,3.0E-15"].join("\r\n") + "\r\n",
    );
  });
  it("G400: LaTeX's line ends \\pm σ after a Home row's result, in the row's notation; unit, plain and error rows unchanged", () => {
    expect(sessionLatex([twoG, unit, half, bad], {}, CTX, "0.1.0").split("\n").slice(1, 5)).toEqual([
      "\\begin{align*}2\\times G &\\approx 1.33486\\times10^{-10}\\,\\pm3.0\\times10^{-15}\\end{align*}",
      "\\begin{align*}12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m} &\\approx 39.488\\,\\pm1.2\\,\\text{m²}\\end{align*}",
      "\\begin{align*}\\frac12 &= 0.5\\end{align*}",
      "\\begin{align*}1+ &\\rightarrow \\text{Syntax error}\\end{align*}",
    ]);
    const c = { ...CTX, decimalComma: true };
    expect(sessionLatex([twoG], { decimalComma: true }, c, "0.1.0").split("\n")[1]).toBe(
      "\\begin{align*}2\\times G &\\approx 1{,}33486\\times10^{-10}\\,\\pm3{,}0\\times10^{-15}\\end{align*}",
    );
    // PFX: σ with its prefix, as the σ line draws it (`3.0 f`) and the result is drawn (`133.486 p`)
    expect(sessionLatex([{ ...twoG, fmt: "pfx" }], {}, CTX, "0.1.0").split("\n")[1]).toBe(
      "\\begin{align*}2\\times G &\\approx 133.486\\,\\mathrm{p}\\,\\pm3.0\\,\\mathrm{f}\\end{align*}",
    );
  });
  it("G400: Share session adds a Home row's ± σ after the value, as a unit row's", () => {
    expect(sessionText([twoG, half], {}, CTX)).toBe("2× G ≈ 1.33486E-10 ± 3.0E-15\n1/2 = 0.5");
    expect(sessionText([twoG], { decimalComma: true }, { ...CTX, decimalComma: true })).toBe("2× G ≈ 1,33486E-10 ± 3,0E-15");
    // fix round 2: a PFX row's σ in the value's notation, not `3.0 f` after an E value
    expect(sessionText([{ ...twoG, fmt: "pfx" }], {}, CTX)).toBe("2× G ≈ 1.33486E-10 ± 3.0E-15");
  });
  it("G232f1: no KaTeX-only macro reaches the file (htmlStyle, class): the unit row's unit, PFX, the muted digits, a rare pair", () => {
    const bare = /\\(?:htmlStyle|class|const|res|unit|pfx)(?![A-Za-z])/;
    // the unit as unitLatex draws it, in the result and in the stored σ part
    const l = sessionLatex([unit], {}, CTX, "0.1.0").split("\n")[1] ?? "";
    expect(l).toBe("\\begin{align*}12.34\\pm0.05\\,\\mathrm{m}\\times3.2\\pm0.1\\,\\mathrm{m} &\\approx 39.488\\,\\pm1.2\\,\\text{m²}\\end{align*}");
    // PFX: 4700 is drawn 4.7 k as class{pfx}{…} (render/home.ts)
    const pfx: DisplayContext = { ...CTX, format: "pfx" };
    const k = done({ latex: "4700", text: "4700", full: "4700", fullExact: true, value: re("4700"), facts: exact, fmt: "pfx" });
    expect(renderNumeric({ value: k.value!, facts: exact }, "pfx", pfx)?.latex).toContain("\\class{pfx}");
    const kl = sessionLatex([k], {}, pfx, "0.1.0").split("\n")[1] ?? "";
    expect(kl).toBe("\\begin{align*}4700 &= 4.7\\,\\mathrm{k}\\end{align*}");
    // a context with the muter: the digits past σ are drawn class{unc}{…} on the screen
    const sigma = { exact: false, reliableDigits: null, uncDigits: 2, uncSigma: "0.01" } as const;
    const m = done({ latex: "x", text: "1.23456", full: "1.23456", value: re("1.23456"), facts: sigma, view: "home" });
    const mctx: DisplayContext = { ...CTX, mute: muter };
    expect(renderNumeric(m, "std", mctx, true)?.latex).toContain("\\class{unc}"); // the screen mutes (grouped); the export draws ungrouped
    const ml = sessionLatex([m], {}, mctx, "0.1.0").split("\n")[1] ?? "";
    expect(ml).toBe("\\begin{align*}x &\\approx 1.23456\\,\\pm1.0\\times10^{-2}\\end{align*}"); // G400: its σ (0.01) after it
    // a unit row whose input holds a rare pair
    const rare = { ...unit, units: { ...unit.units, input: "5\\,\\class{pas-rare}{\\mathrm{M}\\mathrm{m}}\\to\\,\\mathrm{m}" } };
    const rl = sessionLatex([rare], {}, CTX, "0.1.0").split("\n")[1] ?? "";
    expect(rl).toBe("\\begin{align*}5\\,\\mathrm{M}\\mathrm{m}\\to\\,\\mathrm{m} &\\approx 39.488\\,\\pm1.2\\,\\text{m²}\\end{align*}");
    for (const x of [l, kl, ml, rl]) expect(x).not.toMatch(bare);
    expect(sessionLatex([...rows, k, m, rare], {}, { ...pfx, mute: muter }, "0.1.0")).not.toMatch(bare);
  });
  it("LaTeX: n62's own macros are written as the symbols they draw, in the done line and the error line", () => {
    const g = done({ latex: "\\const{G}{G}\\times\\ans", text: "2", full: "2", fullExact: true, value: re("2"), facts: exact, rational: { n: "2", d: "1" } });
    const ei = done({ latex: "\\exponentialE^{\\imaginaryI\\pi}+\\res{3}{0.5}+\\unit{m}{\\mathrm{m}}", text: "2", full: "2", fullExact: true, value: re("2"), facts: exact });
    const st = done({ latex: "5\\blacktriangleright\\const{k_B}{k_{B}}", text: "2", full: "2", fullExact: true, value: re("2"), facts: exact });
    const err = done({ latex: "\\ans+\\exponentialE+\\imaginaryI", status: "error", text: "Syntax error" });
    const l = sessionLatex([g, ei, st, err], {}, CTX, "0.1.0").split("\n");
    expect(l[1]).toBe("\\begin{align*}\\mathrm{G}\\times\\mathrm{Ans} &= 2\\end{align*}");
    expect(l[2]).toBe("\\begin{align*}\\mathrm{e}^{\\mathrm{i}\\pi}+0.5+\\mathrm{m} &= 2\\end{align*}");
    expect(l[3]).toBe("\\begin{align*}5\\rightarrow\\mathrm{k_{B}} &= 2\\end{align*}");
    expect(l[4]).toBe("\\begin{align*}\\mathrm{Ans}+\\mathrm{e}+\\mathrm{i} &\\rightarrow \\text{Syntax error}\\end{align*}");
    expect(sessionLatex([g, ei, st, err], {}, CTX, "0.1.0")).not.toMatch(/\\(?:const|res|unit|pfx|ans|exponentialE|imaginaryI|blacktriangleright)(?![A-Za-z])/);
  });
});

// G796: a row nobody checked (a bare ⚠, `facts.warn`) copies no more digits than it shows (docs/04 2.6). Values derived:
// 2^(1/3) = 1.2599210498948731647672106…, √2 = 1.4142135623730950488…, √3 = 1.7320508075688772935… (Python decimal, 50 digits).
describe("G796: Copy of a row nobody checked copies what it shows", () => {
  const CBRT2 = "1.259921049894873164767210607278228350570";
  const cbrt2 = re(CBRT2);
  it("a warn row with no count copies the 12 shown digits, not 40", () => {
    expect(copyFull(done({ full: CBRT2, fullExact: false, value: cbrt2, facts: { exact: false, reliableDigits: null, warn: "unaudited" } }))).toBe("1.25992104989");
  });
  it("a warn row whose agreement count is 13 (fsolve's) still copies the 12 shown", () => {
    expect(copyFull(done({ full: "1.259921049895", fullExact: false, value: cbrt2, facts: { exact: false, reliableDigits: 13, warn: "unaudited" } }))).toBe("1.25992104989");
    expect(copyFull(done({ value: cbrt2, facts: { exact: false, reliableDigits: 13, warn: "unchecked" } }))).toBe("1.25992104989");
  });
  it("the shown digits follow the setting (TextOptions.digits) and the input's own (evalf(e,20))", () => {
    const w = done({ full: CBRT2, value: cbrt2, facts: { exact: false, reliableDigits: 30, warn: "unaudited" } });
    expect(copyFull(w, { display: { format: "std", digits: 8 } })).toBe("1.259921");
    expect(copyFull({ ...w, facts: { ...w.facts!, digits: 20 } })).toBe("1.2599210498948731648");
  });
  it("a warn row's lower count still bounds it (5 confirmed: 5)", () => {
    expect(copyFull(done({ value: cbrt2, facts: { exact: false, reliableDigits: 5, warn: "unaudited" } }))).toBe("1.2599");
  });
  it("a warned list copies each element to the shown digits", () => {
    const items = [
      { value: re("1.414213562373095048801688724"), exact: false, reliableDigits: 13 },
      { value: re("1.732050807568877293527446341"), exact: false, reliableDigits: 13 },
    ];
    const list = done({ text: "[1.41421356237,1.73205080757]", full: "[1.414213562373,1.732050807569]", facts: { exact: false, reliableDigits: null, warn: "unaudited", items } });
    expect(copyFull(list)).toBe("[1.41421356237,1.73205080757]");
    expect(copyFull({ ...list, facts: { ...list.facts!, warn: undefined } })).toBe("[1.414213562373,1.732050807569]");
  });
  it("controls: an exact row copies its fraction, a counted row (⚠ 11 of 12) its 11, Copy exact unchanged", () => {
    const third = done({ full: "1/3", fullExact: true, value: ratio(1n, 3n), rational: { n: "1", d: "3" }, facts: { exact: true, reliableDigits: null } });
    expect(copyFull(third)).toBe("1/3");
    expect(copyFull(done({ full: CBRT2, value: cbrt2, facts: { exact: false, reliableDigits: 11 } }))).toBe("1.2599210499");
    expect(copyFull(done({ full: CBRT2, value: cbrt2, facts: { exact: false, reliableDigits: null } }))).toBe(CBRT2.replace(/0+$/, ""));
    expect(copyExact(third)).toBe("1/3");
  });
});

// G796f1: a warned row copies the digits it draws: the base format of its mode (the Format key's FIX, SCI, …), the digits
// setting or the input's own, FIX's decimals, as markFor counts them; per element in a list. Values derived (Python
// decimal, 50 digits): 2^(1/3) = 1.2599210498948731647672106…, √2 = 1.4142135623730950488…, 10√3 = 17.320508075688772935….
describe("G796f1: a warned row copies the digits its mode draws", () => {
  const CBRT2 = "1.259921049894873164767210607278228350570";
  const cbrt2 = re(CBRT2);
  const d = (format: "std" | "sci", digits: number, fixDecimals = 4) => ({ display: { format, digits, fixDecimals } });
  const warned = (o: Partial<CopySource>): CopySource => done({ full: CBRT2, fullExact: false, value: cbrt2, facts: { exact: false, reliableDigits: 13, warn: "unaudited" }, ...o });
  it("FIX 4 (the Format key): fsolve's root copies 1.2599, as drawn", () => {
    expect(copyFull(warned({ fmt: "fix" }), d("std", 12))).toBe("1.2599");
    expect(copyFull(warned({ fmt: "fix" }), d("std", 12, 6))).toBe("1.259921");
  });
  it("FIX 4: a warned 1234.56789 copies 1234.5679", () => {
    const v = re("1234.56789");
    expect(copyFull(done({ full: "1234.56789", value: v, facts: { exact: false, reliableDigits: null, warn: "unchecked" }, fmt: "fix" }), d("std", 12))).toBe("1234.5679");
  });
  it("FIX 2: a warned list cuts each element to its own drawn digits", () => {
    const items = [
      { value: re("1.414213562373095048801688724"), exact: false, reliableDigits: 13 },
      { value: re("17.32050807568877293527446341"), exact: false, reliableDigits: 13 },
    ];
    const list = done({ text: "[1.41,17.32]", full: "[1.414213562373,17.32050807569]", facts: { exact: false, reliableDigits: null, warn: "unaudited", items }, fmt: "fix" });
    expect(copyFull(list, d("std", 12, 2))).toBe("[1.41,17.32]");
    expect(copyFull(list, { ...d("std", 12, 2), decimalComma: true })).toBe("[1,41;17,32]");
  });
  it("SCI 3: the setting's format and digits give 3 digits, a row cycled to SCI too", () => {
    expect(copyFull(warned({}), d("sci", 3))).toBe("1.26");
    expect(copyFull(warned({ fmt: "sci" }), d("std", 3))).toBe("1.26");
  });
  it("controls: STD 12 copies 1.25992104989; an exact row its fraction and a counted row its count, under FIX 4 too", () => {
    expect(copyFull(warned({}), d("std", 12))).toBe("1.25992104989");
    const third = done({ full: "1/3", fullExact: true, value: ratio(1n, 3n), rational: { n: "1", d: "3" }, facts: { exact: true, reliableDigits: null }, fmt: "fix" });
    expect(copyFull(third, d("std", 12))).toBe("1/3");
    expect(copyFull(done({ full: CBRT2, value: cbrt2, facts: { exact: false, reliableDigits: 11 }, fmt: "fix" }), d("std", 12))).toBe("1.2599210499");
  });
});

describe("R1075 (F609), R1091: Copy writes an exact rational whose decimal never ends as p/q, and Paste takes it", () => {
  const facts = { exact: true, reliableDigits: null };
  const exact = (n: bigint, d: bigint): CopySource => done({ full: `${n}/${d}`, fullExact: true, value: ratio(n, d), rational: { n: String(n), d: String(d) }, facts });
  it("2/3 and -7/3 as the fraction, an exact integer in full; each pastes back", () => {
    expect(copyFull(exact(2n, 3n))).toBe("2/3");
    expect(copyFull(exact(-7n, 3n))).toBe("-7/3");
    expect(copyFull(exact(-1n, 3n))).toBe("-1/3");
    expect(copyFull(exact(2n, 3n), { decimalComma: true })).toBe("2/3");
    const big = 2n ** 100n;
    expect(copyFull(done({ full: String(big), fullExact: true, value: ratio(big, 1n), rational: { n: String(big), d: "1" }, facts }))).toBe(String(big));
    expect(parsePastedNumber(copyFull(exact(-7n, 3n))!)?.latex).toBe("-\\frac{7}{3}");
  });
  it("R1091: a decimal that ends is copied as that decimal", () => {
    expect(copyFull(exact(3n, 4n))).toBe("0.75");
    expect(copyFull(exact(-1n, 8n))).toBe("-0.125");
    expect(copyFull(exact(3n, 2000n))).toBe("0.0015");
    expect(copyFull(exact(1n, 1024n))).toBe("0.0009765625");
    expect(copyFull(exact(3n, 4n), { decimalComma: true })).toBe("0,75");
    expect(parsePastedNumber(copyFull(exact(3n, 2000n))!)?.latex).toBe("0.0015");
  });
  it("R1091: up to 40 significant digits; an ending decimal that needs more stays p/q", () => {
    // 1/2^57 = 5^57 / 10^57 and 5^57 has 40 digits, 5^58 has 41 (derived)
    expect(copyFull(exact(1n, 2n ** 57n))).toBe("6.938893903907228377647697925567626953125E-18");
    expect(copyFull(exact(1n, 2n ** 58n))).toBe(`1/${2n ** 58n}`);
    expect(copyFull(exact(1n, 2n ** 140n))).toBe(`1/${2n ** 140n}`);
  });
  it("digits, never a fraction: an inexact row, a row from an inexact input (G919), a warned row, the session format", () => {
    expect(copyFull(done({ full: "0." + "6".repeat(40), value: ratio(2n, 3n), facts: { exact: false, reliableDigits: 12 }, inexactInput: true }))).toBe("0.666666666667");
    const third = done({ full: "2/3", value: ratio(2n, 3n), inexactInput: true, facts: { exact: false, reliableDigits: null } });
    expect(copyFull(third)).toBe("0." + "6".repeat(39) + "7");
    expect(copyFull({ ...exact(2n, 3n), facts: { exact: true, reliableDigits: null, warn: {} as never } })).not.toContain("/");
    expect(copyFull(exact(2n, 3n), { kept: true })).toBe("0." + "6".repeat(39) + "7");
  });
  it("a fraction too long to paste back (over 2 kB) is written as digits", () => {
    const d = 3n ** 4400n; // 2100 digits
    expect(copyFull(exact(1n, d))).not.toContain("/");
    const short = 3n ** 1000n; // 478 digits: over Paste's 400 characters of any other text
    expect(copyFull(exact(1n, short))).toBe(`1/${short}`);
    expect(parsePastedNumber(`1/${short}`)).not.toBeNull();
  });
});
