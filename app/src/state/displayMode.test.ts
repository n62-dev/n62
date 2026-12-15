// SPDX-License-Identifier: GPL-3.0-or-later
// The Format key: cycle logic and the display modes. Expected values are `derived` (decimal arithmetic by hand).
import { describe, expect, it } from "vitest";
import { decimalFromString, type ComplexValue, type DecimalValue } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import {
  DEFAULT_FMT_CYCLE,
  factsOf,
  normalizeCycle,
  markFor,
  markText,
  noDigit,
  renderNumeric,
  commaResult,
  type DisplayContext,
  type FmtMode,
  type NumericResult,
} from "./displayMode.ts";
import { baseDrawn, baseMark, isApplicable, nextForm, nextMode, polarOf } from "./cycleForms.ts";
import { copyFull } from "../clipboard/text.ts";

const q = (p: bigint, d = 1n) => decimalFromRational(p, d);
const real = (p: bigint, d = 1n): ComplexValue => ({ re: q(p, d), im: q(0n) });
const ctx: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };
const third: NumericResult = { value: real(1n, 3n), rational: { n: "1", d: "3" } };

describe("nextMode", () => {
  const facts = factsOf(third);
  it("Home: the default cycle goes Standard, Scientific, Engineering and back", () => {
    const seen: (FmtMode | undefined)[] = [];
    let m: FmtMode | undefined = "std";
    for (let i = 0; i < 4; i++) {
      m = nextMode(m, DEFAULT_FMT_CYCLE, facts, false)?.mode;
      seen.push(m);
    }
    expect(seen).toEqual(["sci", "eng", "std", "sci"]);
  });
  it("Home: a global mode that is not ticked starts at the first ticked one", () => {
    expect(nextMode("fix", ["sci", "eng"], facts, false)).toEqual({ mode: "sci" });
  });
  it("CAS: the exact form is the first step and the cycle returns to it", () => {
    let m: FmtMode | undefined;
    const seen: (FmtMode | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      m = nextMode(m, ["std", "sci"], facts, true)?.mode;
      seen.push(m);
    }
    expect(seen).toEqual(["std", "sci", undefined, "std"]);
  });
  it("skips modes that do not apply to the result (nextMode itself still knows every mode)", () => {
    const all: FmtMode[] = ["std", "frac", "mixed", "polar"];
    const decimal = factsOf({ value: real(25n, 10n) }); // 2.5 without an exact fraction
    expect(nextMode("std", all, decimal, false)).toEqual({ mode: "std" }); // only std applies
    const complex = factsOf({ value: { re: q(1n), im: q(1n) } });
    expect(nextMode("std", all, complex, false)).toEqual({ mode: "polar" }); // no fractions for a complex number
    expect(nextMode("polar", all, complex, false)).toEqual({ mode: "std" }); // polar and a+b*i alternate
    expect(nextMode("std", all, factsOf(third), false)).toEqual({ mode: "frac" });
  });
  it("nothing to do for a result without a number", () => {
    expect(nextMode(undefined, DEFAULT_FMT_CYCLE, factsOf({}), true)).toBeNull();
  });
});

describe("cycle setting", () => {
  it("is kept in canonical order, and never empty", () => {
    // the Format key keeps notations only; fraction, mixed and polar are a b/c's forms (R10)
    expect(normalizeCycle(["polar", "sci", "bogus", "std"])).toEqual(["std", "sci"]);
    expect(normalizeCycle([])).toEqual(["std", "sci", "eng"]);
    expect(normalizeCycle(undefined)).toEqual(["std", "sci", "eng"]);
  });
});

// The a b/c key (R10): one toggle per result type (P12): decimal ↔ fraction as on the G2 (2.5 ↔ 5/2, owner
// 2026-10-13), a+bi ↔ polar.
describe("a b/c forms", () => {
  const twoAndHalf = factsOf({ value: real(25n, 10n), rational: { n: "5", d: "2" } });
  const seven3 = factsOf({ value: real(-7n, 3n), rational: { n: "-7", d: "3" } });
  const five = factsOf({ value: real(5n, 1n), rational: { n: "5", d: "1" } });
  const complex = factsOf({ value: { re: q(1n), im: q(1n) } });
  it("Home: decimal ↔ fraction, never a mixed number (the mixed number is a Tmpl template)", () => {
    expect(nextForm(undefined, twoAndHalf, false)).toEqual({ form: "frac" });
    expect(nextForm("frac", twoAndHalf, false)).toEqual({ form: undefined });
    expect(nextForm(undefined, seven3, false)).toEqual({ form: "frac" });
    expect(nextForm("frac", seven3, false)).toEqual({ form: undefined });
  });
  it("complex: a+bi ↔ polar; nothing to switch for a whole number or a symbol", () => {
    expect(nextForm(undefined, complex, false)).toEqual({ form: "polar" });
    expect(nextForm("polar", complex, false)).toEqual({ form: undefined });
    expect(nextForm(undefined, complex, true)).toEqual({ form: "polar" });
    expect(nextForm(undefined, five, false)).toBeNull();
    expect(nextForm(undefined, factsOf({}), false)).toBeNull();
  });
  it("CAS: exact 5/2 ↔ 2.5 (the exact result already is the fraction)", () => {
    expect(nextForm(undefined, twoAndHalf, true)).toEqual({ form: "dec" });
    expect(nextForm("dec", twoAndHalf, true)).toEqual({ form: undefined });
    expect(nextForm(undefined, five, true)).toBeNull();
  });
  it("polar is offered only for complex results, fractions only for exact rationals", () => {
    expect(isApplicable("polar", factsOf(third))).toBe(false);
    expect(isApplicable("polar", factsOf({ value: { re: q(1n), im: q(2n) } }))).toBe(true);
    expect(isApplicable("frac", factsOf({ value: real(1n, 3n) }))).toBe(false);
    expect(isApplicable("frac", factsOf({ value: { re: q(1n), im: q(2n) }, rational: { n: "1", d: "1" } }))).toBe(false);
  });
});

describe("renderNumeric", () => {
  it("1/3 in Standard, Scientific, Engineering, Fixed", () => {
    expect(renderNumeric(third, "std", ctx)?.text).toBe("0.333333333333");
    expect(renderNumeric(third, "sci", ctx)?.text).toBe("3.33333333333E-1"); // 12 significant digits
    expect(renderNumeric(third, "eng", ctx)?.text).toBe("333.333333333E-3");
    expect(renderNumeric(third, "fix", ctx)?.text).toBe("0.3333");
    expect(renderNumeric(third, undefined, { ...ctx, format: "sci" })?.text).toBe("3.33333333333E-1");
  });
  it("draws the exponent raised and fractions stacked", () => {
    expect(renderNumeric(third, "sci", ctx)?.latex).toBe("3.33333333333\\times10^{-1}");
    expect(renderNumeric(third, "frac", ctx)).toEqual({ text: "1/3", latex: "\\frac{1}{3}" });
    const seven3: NumericResult = { value: real(-7n, 3n), rational: { n: "-7", d: "3" } };
    expect(renderNumeric(seven3, "mixed", ctx)).toEqual({ text: "-2 1/3", latex: "-2\\frac{1}{3}" });
  });
  it("a complex result: a+b*i and, once the engine gave r and theta, polar", () => {
    const z: NumericResult = { value: { re: q(3n), im: q(1n) } };
    expect(renderNumeric(z, "std", ctx)).toEqual({ text: "3+i", latex: "3+\\mathrm{i}" }); // regression: 3+1*i
    const polar = { ...z, polar: { r: q(5n), theta: q(1n, 2n), angle: "rad" as const, confirmed: null } };
    expect(renderNumeric(polar, "polar", ctx)).toEqual({
      text: "5∡0.5",
      latex: "5\\mathbin{\\measuredangle}0.5",
    });
    // an angle computed for the other unit is not shown
    expect(renderNumeric(polar, "polar", { ...ctx, angle: "deg" })?.text).toBe("3+i");
  });
});

// R578: a Home result with a shape draws as a grid (pmatrix); the text, which Copy and Ans read, stays the brackets.
describe("renderNumeric: a matrix result as a grid (R578)", () => {
  const exact = (n: bigint) => ({ value: real(n), exact: true, reliableDigits: null });
  const grid = (ns: bigint[], shape: [number, number]): NumericResult => ({ facts: { exact: true, reliableDigits: null, items: ns.map(exact), shape } });
  it("3×3 gives a pmatrix, the text keeps its brackets", () => {
    const r = renderNumeric(grid([0n, 0n, 1n, -2n, 1n, 3n, 3n, -1n, -5n], [3, 3]), undefined, ctx);
    expect(r?.latex).toBe("\\begin{pmatrix}0&0&1\\\\-2&1&3\\\\3&-1&-5\\end{pmatrix}");
    expect(r?.text).toBe("[[0,0,1],[-2,1,3],[3,-1,-5]]");
  });
  it("a column is a one-column pmatrix", () => {
    const r = renderNumeric(grid([3n, 9n, -14n], [3, 1]), undefined, ctx);
    expect(r?.latex).toBe("\\begin{pmatrix}3\\\\9\\\\-14\\end{pmatrix}");
    expect(r?.text).toBe("[[3],[9],[-14]]");
  });
  it("an element keeps its digits as the grid shows them: STD 12 and digit groups", () => {
    const third: NumericResult = { facts: { exact: false, reliableDigits: null, shape: [1, 2], items: [{ value: real(1n, 3n), exact: false, reliableDigits: null }, exact(1234567n)] } };
    const r = renderNumeric(third, undefined, ctx, true);
    expect(r?.latex).toBe("\\begin{pmatrix}0.333\\,333\\,333\\,333&1\\,234\\,567\\end{pmatrix}");
    expect(r?.text).toBe("[[0.333333333333,1234567]]");
  });
  it("a list and a row vector without a shape stay one line", () => {
    const list: NumericResult = { facts: { exact: true, reliableDigits: null, braces: true, items: [exact(1n), exact(4n)] } };
    expect(renderNumeric(list, undefined, ctx)?.latex).toBe("\\{1,4\\}");
    const vec: NumericResult = { facts: { exact: true, reliableDigits: null, items: [exact(1n), exact(2n)] } };
    expect(renderNumeric(vec, undefined, ctx)?.latex).toBe("[1,2]");
  });
});

// G312 (be-10): the polar form of a value with n confirmed digits draws only the digits of r and θ that those confirm.
// z = 1+i, r = √2 and θ = π/4 (oracle, mpmath at 50 digits). Derived by hand: each part is off by less than one unit in
// its 14th digit, so |Δz| < 2E-13: r = 1.41421356237309… ± 2E-13 rounds alike to 13 digits (1.414213562373), not 14;
// θ moves by at most 2E-13 / (√2 − 2E-13) = 1.4142E-13: 0.785398163397307… to 0.785398163397590… round alike to 11.
// Both are drawn to the fewer, 11 (1.41421356237309… is 1.4142135624), and the mark says 11.
describe("G312: the polar form draws the confirmed digits only", () => {
  const dec = (s: string): DecimalValue => decimalFromString(s) as DecimalValue;
  const [r, theta] = [dec("1.4142135623730950488016887242097"), dec("0.78539816339744830961566084581988")];
  // as the a b/c key stores it (cycleForms.computePolar)
  const z = (reliableDigits: number | null, exact = false): NumericResult => {
    const item: NumericResult = { value: { re: q(1n), im: q(1n) }, facts: { exact, reliableDigits } };
    return { ...item, polar: polarOf(item, item.value as ComplexValue, r, theta, "rad") };
  };
  const c30: DisplayContext = { ...ctx, digits: 30 };
  it("14 confirmed digits at digits 30: r and θ to the digits the 14 confirm, the mark says how many", () => {
    expect(renderNumeric(z(14), "polar", c30)?.text).toBe("1.4142135624∡0.7853981634");
    expect(markFor(z(14), "polar", c30)).toEqual({ mark: "⚠", n: 11 });
    expect(renderNumeric(z(14), undefined, c30)?.text).toBe("1+i"); // the point form as before
  });
  it("Scientific: r and θ to the same confirmed digits", () => {
    const sci: DisplayContext = { ...c30, format: "sci" };
    expect(renderNumeric(z(14), "polar", sci)?.text).toBe("1.4142135624E0∡7.8539816340E-1");
    expect(markFor(z(14), "polar", sci)).toEqual({ mark: "⚠", n: 11 });
  });
  it("an exact value, no count, or more confirmed digits than shown: today's 30 digits", () => {
    const all = "1.41421356237309504880168872421∡0.78539816339744830961566084582";
    expect(renderNumeric(z(null, true), "polar", c30)?.text).toBe(all);
    expect(renderNumeric(z(null), "polar", c30)?.text).toBe(all);
    expect(renderNumeric(z(40), "polar", c30)?.text).toBe(all);
    expect(markFor(z(40), "polar", c30)).toEqual({ mark: "≈" });
  });
  it("a polar form stored before G312 (no counts) is not drawn: the point form is, with its mark", () => {
    const old = (n: number | null): NumericResult => ({ ...z(n), polar: { r, theta, angle: "rad" } });
    expect(renderNumeric(old(14), "polar", c30)?.text).toBe("1+i");
    expect(markFor(old(14), "polar", c30)).toEqual({ mark: "⚠", n: 14 });
    expect(renderNumeric(old(null), "polar", c30)?.text).toBe("1+i");
  });
  it("DEG: θ in degrees confirms fewer digits (45 ± 5.8E-12°: 12), r and θ drawn to 12, the mark says 12", () => {
    const item: NumericResult = { value: { re: q(1n), im: q(1n) }, facts: { exact: false, reliableDigits: 14 } };
    const deg: NumericResult = { ...item, polar: polarOf(item, item.value as ComplexValue, r, dec("45"), "deg") };
    const cd: DisplayContext = { ...c30, angle: "deg" };
    // 1.41421356237309… to 12 digits is 1.41421356237
    expect(renderNumeric(deg, "polar", cd)?.text).toBe("1.41421356237∡45");
    expect(markFor(deg, "polar", cd)).toEqual({ mark: "⚠", n: 12 });
  });
  it("FIX: the decimals follow r and θ, not the point value (0.001+0.001i: θ to 11 digits, ⚠ 11)", () => {
    // z = 0.001+0.001i with 14 digits: r = 0.001·√2 ± 2E-16 (13 digits), θ = π/4 ± 1.4E-13 (11, as for 1+i: θ does not
    // depend on the scale). FIX 12 would draw θ 0.785398163397 (12 digits); 11 digits is FIX 11: 0.78539816340, and r
    // 0.00141421356237309… to 11 decimals is 0.00141421356
    const v: ComplexValue = { re: q(1n, 1000n), im: q(1n, 1000n) };
    const item: NumericResult = { value: v, facts: { exact: false, reliableDigits: 14 } };
    const small: NumericResult = { ...item, polar: polarOf(item, v, dec("0.0014142135623730950488016887242097"), theta, "rad") };
    expect(small.polar?.confirmed).toBe(11);
    // the Number format setting has no Fixed today (calc/port NumberFormat), so this context is forced: the guard holds
    // for when the polar form is drawn in a FIX context
    const fix: DisplayContext = { ...c30, format: "fix" as unknown as DisplayContext["format"], fixDecimals: 12 };
    expect(renderNumeric(small, "polar", fix)?.text).toBe("0.00141421356∡0.78539816340");
    expect(markFor(small, "polar", fix)).toEqual({ mark: "⚠", n: 11, of: 12 }); // G795: θ in FIX 12 asks for 12
  });
  it("⚠ 0 draws no number, as the point form", () => {
    expect(noDigit(markFor(z(0), "polar", c30))).toBe(true);
    expect(noDigit(markFor(z(0), undefined, c30))).toBe(true);
  });
});

describe("marks and PFX (docs/04 2.4, 2.7)", () => {
  const exact = (r: NumericResult): NumericResult => ({ ...r, facts: { exact: true, reliableDigits: null } });
  const approx = (r: NumericResult, reliableDigits: number | null, warn?: "unaudited"): NumericResult => ({
    ...r,
    facts: { exact: false, reliableDigits, ...(warn ? { warn } : {}) },
  });
  const two = real(2n);

  it("an exact integer shown in full is =", () => {
    expect(markFor(exact({ value: two }), undefined, ctx)).toEqual({ mark: "=" });
  });
  it("an exact third shown as digits is ≈, as a fraction it is =", () => {
    const r = exact(third);
    expect(markFor(r, undefined, ctx)).toEqual({ mark: "≈" });
    expect(markFor(r, "frac", ctx)).toEqual({ mark: "=" });
  });
  it("a fraction whose exact path is unchecked is ⚠, not = (R69f1)", () => {
    const r: NumericResult = { ...third, facts: { exact: true, reliableDigits: null, warn: "unchecked" } };
    expect(markFor(r, "frac", ctx)?.mark).toBe("⚠");
  });
  it("a float whose digits are confirmed is ≈; fewer confirmed digits give ⚠ n", () => {
    expect(markFor(approx({ value: real(1n, 3n) }, 30), undefined, ctx)).toEqual({ mark: "≈" });
    const m = markFor(approx({ value: real(1n, 3n) }, 7), undefined, ctx);
    expect(m).toEqual({ mark: "⚠", n: 7 });
    expect(markText(m!)).toBe("⚠ 7");
  });
  it("an un-audited float is ⚠ without a count (decisions M4-5)", () => {
    const m = markFor(approx({ value: real(1n, 3n) }, null, "unaudited"), undefined, ctx);
    expect(m).toEqual({ mark: "⚠", warn: "unaudited" });
    expect(markText(m!)).toBe("⚠");
  });
  it("an inexact chip in the input is never = (decisions M4-4)", () => {
    expect(markFor({ ...exact({ value: two }), inexactInput: true }, undefined, ctx)).toEqual({ mark: "≈" });
  });
  it("an item without facts, and a non-number, show no mark", () => {
    expect(markFor({ value: two }, undefined, ctx)).toBeNull();
    expect(markFor(exact({}), undefined, ctx)).toBeNull();
  });
  it("the digits drawn are the confirmed ones only", () => {
    const r = approx({ value: real(1n, 3n) }, 5);
    expect(renderNumeric(r, undefined, ctx)?.text).toBe("0.33333");
  });
  it("30 digits are drawn when asked for", () => {
    const r = exact({ value: real(1n, 3n) });
    expect(renderNumeric(r, undefined, { ...ctx, digits: 30 })?.text).toBe("0." + "3".repeat(30));
  });
  it("PFX draws the prefix after a thin space; the prefix is accented in the LaTeX", () => {
    const r = exact({ value: real(2500n) });
    const out = renderNumeric(r, "pfx", { ...ctx, digits: 4 });
    expect(out?.text).toBe("2.5\u2009k");
    expect(out?.latex).toBe("2.5\\,\\class{pfx}{\\mathrm{k}}");
  });
  it("PFX outside f … P falls back to E notation, and 10^0 has no prefix", () => {
    const c4 = { ...ctx, digits: 4 };
    expect(renderNumeric(exact({ value: real(10n ** 18n) }), "pfx", c4)?.text).toBe("1.000E18");
    expect(renderNumeric(exact({ value: real(5n) }), "pfx", c4)?.text).toBe("5");
  });
});

describe("digits the input asked for (CAS evalf(e,n), decisions M4-6)", () => {
  // pi to 52 digits (oracle: tests/golden/precision.yaml prec-M4-6-cas-evalf-pi-50)
  const pi = decimalFromRational(31415926535897932384626433832795028841971693993751058n, 10n ** 52n, 60);
  const r: NumericResult = { value: { re: pi, im: q(0n) }, facts: { exact: false, reliableDigits: 60, digits: 50 } };
  it("draws the result with them, not with the digits setting", () => {
    expect(renderNumeric(r, undefined, ctx)?.text).toBe("3.1415926535897932384626433832795028841971693993751");
    expect(markText(markFor(r, undefined, ctx)!)).toBe("≈");
  });
  it("shows only the confirmed ones when fewer agree", () => {
    const fewer: NumericResult = { ...r, facts: { exact: false, reliableDigits: 20, digits: 50 } };
    expect(renderNumeric(fewer, undefined, ctx)?.text).toBe("3.1415926535897932385");
    expect(markText(markFor(fewer, undefined, ctx)!)).toBe("⚠ 20");
  });
});

describe("the decimal comma (R57)", () => {
  const comma: DisplayContext = { ...ctx, decimalComma: true };
  it("draws the mark as {,} in LaTeX and as , in text, leaving the point mode as it was", () => {
    const r: NumericResult = { value: real(3n, 4n) };
    expect(renderNumeric(r, undefined, ctx)).toEqual({ text: "0.75", latex: "0.75" });
    expect(renderNumeric(r, undefined, comma)).toEqual({ text: "0,75", latex: "0{,}75" });
  });
  it("keeps the exponent, the sign and an integer result", () => {
    const small = renderNumeric({ value: real(-3n, 20000n) }, "sci", comma);
    expect(small?.text).toBe("-1,50000000000E-4");
    expect(small?.latex).toBe("-1{,}50000000000\\times10^{-4}");
    expect(renderNumeric({ value: real(7n) }, undefined, comma)).toEqual({ text: "7", latex: "7" });
  });
  it("separates the elements of a list with ; so that 1,5 is never two numbers", () => {
    expect(commaResult("{1.5,2,3.25}", false)).toBe("{1,5;2;3,25}");
    expect(commaResult("\\left[1.5,2\\right]", true)).toBe("\\left[1{,}5;2\\right]");
    expect(commaResult("a\\,\\mathrm{k}", true)).toBe("a\\,\\mathrm{k}"); // the thin space of a prefix is not a separator
    expect(commaResult('"a, b 1.5"', false)).toBe('"a, b 1.5"'); // a string is drawn as it is
  });
});

describe("renderNumeric wrap (R158)", () => {
  const wide = { ...ctx, digits: 30 };
  const big: NumericResult = { value: real(-262537412640768743999999999999n, 1000000000000n) };
  const small: NumericResult = { value: real(-1234567891n, 1000n) }; // -1234567.891
  const seps = { thin: "\\,", apos: "", comma: "" } as const;
  /** the pieces joined as the screen draws them: the thin space between, the apostrophe and the comma already in the pieces */
  const joined = (w: string[] | undefined, sep: keyof typeof seps): string | undefined => w?.join(sep === "thin" ? "\\," : "");

  it("the pieces are the one-line drawing cut: std, sci, eng, a negative value, every separator", () => {
    for (const mode of ["std", "sci", "eng"] as const) {
      for (const sep of ["thin", "apos", "comma"] as const) {
        for (const r of [big, small, { value: real(262537412640768743999999999999n, 1000000000000n) }]) {
          const d = renderNumeric(r, mode, { ...wide, groupSep: sep }, true);
          // the apostrophe and the comma group only before the point: a mantissa of one to three digits there has no gap to cut at
          if (d?.wrap === undefined) {
            expect(sep !== "thin" && mode !== "std", `${mode} ${sep}`).toBe(true);
            continue;
          }
          expect(joined(d.wrap, sep), `${mode} ${sep}`).toBe(d.latex);
          expect(d.gap === true, `${mode} ${sep}`).toBe(sep === "thin");
        }
      }
    }
  });
  it("a plain number with two or more groups is cut, whatever its digits: 12 digits too", () => {
    const w = renderNumeric(big, "std", wide, true)?.wrap;
    expect(w?.slice(0, 6)).toEqual(["-262", "537", "412", "640", "768", "743.999"]);
    expect(renderNumeric({ value: real(1n, 3n) }, "std", ctx, true)?.wrap).toEqual(["0.333", "333", "333", "333"]);
    expect(renderNumeric(big, "std", wide)?.wrap).toBeUndefined(); // not grouped: chips, Copy
  });
  it("the apostrophe and the comma end each piece but the last; the exponent rides with the last piece", () => {
    const apos = renderNumeric(big, "std", { ...wide, groupSep: "apos" }, true)?.wrap;
    expect(apos?.slice(0, 2)).toEqual(["-262\\text{'}", "537\\text{'}"]);
    expect(apos?.at(-1)).toBe("743.999999999999");
    const sci = renderNumeric(big, "sci", wide, true)?.wrap;
    expect(sci?.at(-1)).toMatch(/\\times10\^\{17\}$/);
    expect(sci?.slice(0, -1).join("")).not.toContain("times");
  });
  it("a short number, a fraction, a complex number and a prefix keep the one line", () => {
    expect(renderNumeric({ value: real(35n, 10n) }, "std", ctx, true)?.wrap).toBeUndefined(); // 3.5: no group
    expect(renderNumeric(third, "std", ctx, true)?.wrap).toBeDefined(); // 0.333 333 333 333: groups
    expect(renderNumeric({ value: real(1n, 3n), rational: { n: "1", d: "3" } }, "frac", wide, true)?.wrap).toBeUndefined();
    expect(renderNumeric({ value: { re: q(262537412640768743999999999999n, 1000000000000n), im: q(1n) } }, "std", wide, true)?.wrap).toBeUndefined();
    expect(renderNumeric({ value: real(123456789012n) }, "pfx", wide, true)?.wrap).toBeUndefined();
  });
  it("the decimal comma is drawn in the pieces", () => {
    expect(renderNumeric(big, "std", { ...wide, decimalComma: true }, true)?.wrap?.[5]).toBe("743{,}999");
  });
});

// R192: HEX, BIN, OCT are display forms of an integer result (docs/04 5.4), drawn by G228's formatBase from the lazy
// forms chunk. Expected texts are `derived` (255 = 0xFF = 0b11111111 = 0o377; 2^64 − 1 = 0xFFFFFFFFFFFFFFFF by hand).
describe("base forms (R192)", () => {
  const exactInt = (n: bigint): NumericResult => ({ value: real(n), rational: { n: String(n), d: "1" }, facts: { exact: true, reliableDigits: null } });
  const n255 = exactInt(255n);
  const big = exactInt(18446744073709551615n);

  it("an integer item with fmt hex, bin, oct draws formatBase's text, unpadded, in a 64-bit unsigned word", () => {
    expect(baseDrawn({ ...n255, fmt: "hex" }, "hex")).toEqual({ text: "0xFF", latex: "\\mathrm{0xFF}" });
    expect(baseDrawn(n255, "bin")?.text).toBe("0b11111111");
    expect(baseDrawn(n255, "oct")?.text).toBe("0o377");
    expect(baseDrawn(exactInt(10n), "hex")?.text).toBe("0xA"); // not padded to the word (Opus pass 121)
    expect(baseDrawn(big, "hex")?.text).toBe("0xFFFFFFFFFFFFFFFF");
    expect(baseDrawn(n255, "hex", { bits: 8, signed: false })?.text).toBe("0xFF");
    expect(baseDrawn(exactInt(-1n), "hex", { bits: 8, signed: true })?.text).toBe("0xFF");
  });
  it("the modes are drawn by no notation: not a ticked cycle mode, not a Settings row", () => {
    expect(DEFAULT_FMT_CYCLE).toEqual(["std", "sci", "eng"]);
    expect(normalizeCycle(["hex", "bin", "oct"])).toEqual(["std", "sci", "eng"]);
    expect(normalizeCycle(["sci", "hex"])).toEqual(["sci"]);
    expect(baseDrawn(n255, "std")).toBeUndefined();
    expect(baseDrawn(n255, undefined)).toBeUndefined();
  });
  it("a non-integer is not applicable and keeps its form", () => {
    const f = factsOf(third);
    for (const m of ["hex", "bin", "oct"] as const) {
      expect(isApplicable(m, f)).toBe(false);
      expect(isApplicable(m, factsOf(n255))).toBe(true);
      expect(baseDrawn({ ...third, fmt: m }, m)).toBeUndefined();
      expect(renderNumeric(third, m, ctx)?.text).toBe("0.333333333333");
    }
    const z: NumericResult = { value: { re: q(3n), im: q(1n) } };
    expect(isApplicable("hex", factsOf(z))).toBe(false);
    expect(isApplicable("hex", factsOf({ value: real(255n) }))).toBe(false); // a float: no exact integer
    // the Format key leaves a base form for the first notation, never cycles into one
    expect(nextMode("hex", ["std", "sci", "eng"], factsOf(n255), false)).toEqual({ mode: "std" });
    expect(nextMode("std", ["std", "sci", "eng", "hex"] as FmtMode[], factsOf(n255), false)).toEqual({ mode: "sci" });
  });
  it("a value outside the word, a negative one in an unsigned word, keeps its form (wordTooSmall, no error of its own)", () => {
    expect(baseDrawn(exactInt(-1n), "hex")).toBeUndefined();
    expect(baseDrawn(exactInt(256n), "hex", { bits: 8, signed: false })).toBeUndefined();
    expect(baseMark(exactInt(-1n), "hex", ctx)).toEqual(markFor(exactInt(-1n), undefined, ctx));
  });
  it("the mark stays the value's: = for an exact integer drawn whole, ≈ from an inexact chip, ⚠ kept", () => {
    expect(baseMark(n255, "hex", ctx)).toEqual({ mark: "=" });
    expect(baseMark(big, "hex", ctx)).toEqual({ mark: "=" }); // every digit drawn, as a fraction is (its decimal is ≈)
    expect(baseMark({ ...n255, inexactInput: true }, "bin", ctx)).toEqual({ mark: "≈" });
    const unchecked: NumericResult = { ...n255, facts: { exact: true, reliableDigits: null, warn: "unchecked" } };
    expect(baseMark(unchecked, "oct", ctx)?.mark).toBe("⚠");
    expect(baseMark(third, "hex", ctx)).toEqual(markFor(third, undefined, ctx));
    expect(baseMark(n255, "sci", ctx)).toEqual(markFor(n255, "sci", ctx));
  });
  it("Copy gives the integer's full value, not the hex text", () => {
    const item = { ...big, fmt: "hex" as const, latex: "2^{64}-1", status: "done", text: "18446744073709551615", full: "18446744073709551615", fullExact: true };
    expect(copyFull(item)).toBe("18446744073709551615");
  });
});
