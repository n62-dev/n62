// SPDX-License-Identifier: GPL-3.0-or-later
// R954: the entry sweep's second reading of the line (test/entrysweep/independent.ts) and its value checks (test/entrysweep/value.ts):
// fixed LaTeX → value pairs (derived: exact arithmetic, the degree's sine), the lines the reader does not read, and forged pairs that
// fail as kind d (bug list 5: the line 5×536 sent as 5×5×36). The values need an engine build (GIAC_OUT); the reader does not.
import { beforeAll, describe, expect, it } from "vitest";
import { giacAvailable } from "../src/engine/nodeGiac.ts";
import { asciiOf, giacOfAscii, readLatex } from "../test/entrysweep/independent.ts";
import { appValues, kindOf, lineValue, pickValue, rowValue, Values, type Angle } from "../test/entrysweep/value.ts";

describe("the reader (ascii-math → Giac text)", () => {
  it("reads the field's ascii-math as textbook maths", () => {
    expect(giacOfAscii("5 * 5 * 36")).toEqual({ giac: "((5)*(5))*(36)" });
    expect(giacOfAscii("5 * 536")).toEqual({ giac: "(5)*(536)" });
    expect(giacOfAscii("-2^2")).toEqual({ giac: "-((2)^(2))" });
    expect(giacOfAscii("(1)/(3)^2")).toEqual({ giac: "((1)/(3))^(2)" }); // MathLive writes every fraction (a)/(b): a power after it raises it whole
    expect(giacOfAscii("2pi")).toEqual({ giac: "(2)*(pi)" });
    expect(giacOfAscii("log _2(8)")).toEqual({ giac: "ln(8)/ln(2)" });
    expect(giacOfAscii("6 -: 3")).toEqual({ giac: "(6)/(3)" });
    expect(giacOfAscii("|-3|")).toEqual({ giac: "abs(-(3))" });
    // R985: a whole number beside a fraction is the mixed number it looks like, one atom (a sign and a power take all of it);
    // with × between them, the product
    expect(readLatex("2\\tfrac{5}{6}")).toEqual({ giac: "(2+(5)/(6))" });
    expect(readLatex("2\\frac{5}{6}")).toEqual({ giac: "(2+(5)/(6))" });
    expect(readLatex("-2\\tfrac{5}{6}^{2}")).toEqual({ giac: "-(((2+(5)/(6)))^(2))" });
    expect(readLatex("2\\times\\frac{5}{6}")).toEqual({ giac: "(2)*((5)/(6))" });
    expect(readLatex("\\pi\\frac{5}{6}")).toEqual({ giac: "(pi)*((5)/(6))" });
    // a bare exponent ends at its number: 3² then ½ beside the power, never 3^(2½) (R985 audit)
    expect(readLatex("3^{2}\\frac{1}{2}")).toEqual({ giac: "((3)^(2))*((1)/(2))" });
    expect(readLatex("10^{3}\\frac{1}{2}")).toEqual({ giac: "((10)^(3))*((1)/(2))" });
  });
  it("does not read what ascii-math writes without its structure, nor names", () => {
    const why = (latex: string): string => {
      const r = readLatex(latex);
      return "skip" in r ? r.skip : `read as ${r.giac}`;
    };
    expect(why("2.5\\frac{5}{6}")).toMatch(/decimal beside a fraction/);
    expect(why("\\sin\\left(30\\right)^{2}")).toMatch(/power on a function/);
    expect(why("x+1")).toMatch(/name x/);
    expect(why("5\\degree")).toMatch(/sign °/);
    expect(why("2\\pm3")).toMatch(/±/);
    expect(why("\\left\\lbrace1,16\\right\\rbrace")).toMatch(/sign \{/);
    expect(why("2\\times\\placeholder{}")).toMatch(/empty box/);
    expect(giacOfAscii("2.5undefined-3")).toEqual({ skip: "ᴇ (ascii-math writes `undefined`)" }); // the field's ascii-math of 2.5\emark-3
    expect(giacOfAscii("\\htmlStyle")).toEqual({ skip: "a chip (a result, Ans, a constant or a unit)" }); // the field's of \res{1}{36}
    expect(giacOfAscii("2\\char3+1")).toEqual({ skip: "a \\char that is no one-line caret (ascii-math drops its code)" }); // no LaTeX to tell
    expect(asciiOf("5\\times536")).toBe("5 * 536");
    // nightly 2026-12-02: a CAS line's letter e (the name e_) and ℯ both write `e`; the letter is not read (it was, as ℯ: a false kind d)
    expect(asciiOf("5e")).toBe(asciiOf("5\\exponentialE"));
    expect(why("5e")).toMatch(/letter e or i/);
    expect(why("5\\exponentialE")).toBe("read as (5)*(exp(1))");
    expect(why("2\\imaginaryI")).toBe("read as (2)*(i)");
  });
  it("R986: reads line entry's caret \\char\"5E (ascii-math's \\char) as ^, right-associative as typed; another \\char not", () => {
    expect(readLatex('2\\char"5E 3\\char"5E 2')).toEqual({ giac: "(2)^((3)^(2))" });
    expect(readLatex('\\left(2\\char"5E 3\\right)\\char"5E 2')).toEqual({ giac: "((2)^(3))^(2)" }); // 2 xʸ 3 x² (R986)
    expect(readLatex('2\\char"5E -3+1')).toEqual({ giac: "((2)^(-(3)))+(1)" });
    expect(readLatex('\\frac{1}{2}\\char"5E 2')).toEqual({ giac: "((1)/(2))^(2)" });
    expect(readLatex('2\\char"5E 3\\char65 ')).toHaveProperty("skip");
  });
  it("R955: reads the decimal comma when it is on (3{,}5 is 3.5, {,}5 is .5), and not when it is off", () => {
    expect(readLatex("3{,}5\\times2", true)).toEqual({ giac: "(3.5)*(2)" });
    expect(readLatex("\\frac{{,}5}{2}", true)).toEqual({ giac: "(0.5)/(2)" });
    expect(readLatex("3{,}5\\times2")).toHaveProperty("skip");
  });
  it("tells a result text's kind", () => {
    expect(kindOf("0.500000000000000000000000000000")).toBe("value");
    expect(kindOf("1.0+2.0*i")).toBe("value");
    expect(kindOf("0.9e2")).toBe("value");
    expect(kindOf("-infinity")).toBe("value");
    expect(kindOf("undef")).toBe("error");
    expect(kindOf("300.0", ":1: syntax error line 1")).toBe("error");
    expect(kindOf("foo(2)")).toBe("other");
    expect(kindOf("[1.0,2.0]")).toBe("other");
  });
});

describe.skipIf(!giacAvailable())("the values (a Giac of the test's own, 30 digits)", () => {
  let v: Values;
  beforeAll(async () => {
    v = await Values.load();
  }, 60_000);
  const val = (latex: string, angle: Angle): string => {
    const r = readLatex(latex);
    if ("skip" in r) throw new Error(`not read: ${r.skip}`);
    return v.reading(r.giac, angle).text;
  };
  const near = (got: string, want: number): void => expect(Math.abs(Number(got) - want)).toBeLessThan(1e-12 * Math.max(1, Math.abs(want)));

  it("R1058: reads a complex asin and acos in DEG with the inner tan in degrees, both parts (nightly 352)", () => {
    // oracle (mpmath 1.3.0, 40 digits): asin(25515·tan 1°) = 90 − 389.15535777668496…·i, acos of it = 0 + the same·i. Giac's own
    // degree mode takes tan(1) in radians when the asin or acos around it is complex and its argument unevaluated (−646.479…·i)
    const x = "7*(3645*tan(1))";
    const part = (of: string): number => Number(v.reading(of, "deg").text);
    near(String(part(`re(asin(${x}))`)), 90);
    near(String(part(`im(asin(${x}))`)), -389.15535777668496);
    expect(Math.abs(part(`re(acos(${x}))`))).toBeLessThan(1e-20);
    near(String(part(`im(acos(${x}))`)), 389.15535777668496);
    // the nightly's line against what the app sent (radians with pasdeg = π/180): the same value
    expect(v.same(v.reading(`asin(${x})`, "deg"), v.app("asin(7*(3645*tan(pasdeg*1)))/pasdeg", "deg"))).toBe(true);
    near(v.reading("asin(2*tan(1))", "deg").text, 2.0006096063122274); // (a real asin: unchanged)
  });
  it("fixed LaTeX → value pairs (derived), in RAD and DEG", () => {
    for (const angle of ["rad", "deg"] as const) {
      near(val("\\frac{1}{3}+2", angle), 7 / 3);
      near(val("2^{3^{2}}", angle), 512);
      near(val("\\sqrt[3]{8}", angle), 2);
      near(val("\\sqrt[3]{-8}", angle), -2); // the real cube root
      near(val("\\left(\\frac34\\right)^{-1}", angle), 4 / 3);
      near(val("-2^{2}", angle), -4);
      near(val("5\\times5\\times36", angle), 900);
      near(val("\\frac{1}{3}^{2}", angle), 1 / 9);
      near(val("\\log\\left(1000\\right)", angle), 3);
      near(val("\\log_{2}\\left(8\\right)", angle), 3);
      near(val("\\left|-3\\right|", angle), 3);
      near(val("3!", angle), 6);
      near(val("6\\div3", angle), 2);
    }
    near(val("\\sin\\left(30\\right)", "deg"), 0.5);
    near(val("\\arcsin\\left(1\\right)", "deg"), 90);
    near(val("\\sin\\left(\\frac{\\pi}{6}\\right)", "rad"), 0.5);
  });

  it("v1: a line read one way and sent another fails as kind d; the same value passes", () => {
    const forged = lineValue(v, asciiOf("5\\times536"), { giac: "5*5*36" });
    expect("problem" in forged && forged.problem).toMatch(/^kind d: the line reads \(5\)\*\(536\) = 2680 \(RAD\), the app sent 900 \(5\*5\*36\)$/);
    expect(lineValue(v, asciiOf("5\\times5\\times36"), { giac: "5*5*36" })).toMatchObject({ ok: true });
    // the app's text in its own terms: pasdeg and a chip by name (Home, R65)
    expect(lineValue(v, asciiOf("\\sin\\left(30\\right)"), { giac: "sin(30*pasdeg)" })).toMatchObject({ ok: true });
    expect(lineValue(v, asciiOf("\\sin\\left(30\\right)"), { giac: "sin(30*pi/180)" })).toMatchObject({ problem: expect.stringMatching(/^kind d: .*\(RAD\)/) });
    expect(lineValue(v, asciiOf("\\sin\\left(30\\right)"), { giac: "sin(30)" })).toMatchObject({ problem: expect.stringMatching(/\(DEG\)/) });
    expect(lineValue(v, asciiOf("2\\times18"), { giac: "2*pasr_1", names: { pasr_1: "18" } })).toMatchObject({ ok: true });
    // a number against an error is kind d too; two errors agree
    expect(lineValue(v, asciiOf("\\frac{1}{2}"), { giac: "1/0)" })).toMatchObject({ problem: expect.stringMatching(/^kind d/) });
    expect(lineValue(v, asciiOf("0^{0}"), { giac: "0^0" })).toMatchObject({ ok: true });
    expect(lineValue(v, asciiOf("x+1"), { giac: "x+1" })).toMatchObject({ skip: "the name x" });
  });

  it("v2: a row that shows 5×536 for a line sent as 5×5×36 fails", () => {
    const app = appValues(v, { giac: "5*5*36" });
    expect(rowValue(v, "5\\times536", app)).toMatchObject({ problem: expect.stringMatching(/^kind d: the row's input reads/) });
    expect(rowValue(v, "5\\times5\\times36", app)).toEqual({ ok: true });
  });

  it("p1: the item goes in at the caret as one bracketed term, its value kept", () => {
    expect(pickValue(v, "5*5*#", { giac: "36" }, { giac: "5*536" })).toMatchObject({ problem: expect.stringMatching(/^kind d: the line should be 5\*5\*\(36\)/) });
    expect(pickValue(v, "5*5*#", { giac: "36" }, { giac: "5*5*36" })).toEqual({ ok: true });
    expect(pickValue(v, "5*5*#", { giac: "2+3" }, { giac: "5*5*2+3" })).toMatchObject({ problem: expect.stringMatching(/^kind d/) }); // a sum not bracketed
    expect(pickValue(v, "2^#", { giac: "1/3" }, { giac: "2^pasr_1", names: { pasr_1: "0.333333333333333333" } })).toEqual({ ok: true });
    expect(pickValue(v, "sin(#*pasdeg)", { giac: "30" }, { giac: "sin(30*pasdeg)" })).toEqual({ ok: true });
  });
});
