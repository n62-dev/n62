// SPDX-License-Identifier: GPL-3.0-or-later
// G141: the precision a long exact literal needs (literalPrec.ts). Engine-free; the values are counted by hand.
import { cpus, loadavg } from "node:os";
import { describe, expect, it } from "vitest";
import { canCancel, literalDigits, literalPastCap, literalStart, partsLost, uncheckedPastCap } from "./literalPrec.ts";

const ONE_E100 = "1" + "0".repeat(100);

describe("literalDigits", () => {
  it("counts the longest printed integer", () => {
    expect(literalDigits(`exp(${ONE_E100}*ln(${ONE_E100.slice(0, -1)}1/${ONE_E100}))`, "printed")).toBe(101);
    expect(literalDigits(`sqrt(2)*${ONE_E100}`, "printed")).toBe(101);
    expect(literalDigits("sqrt(2)+1/3", "printed")).toBe(1);
  });
  it("skips names, decimals and strings", () => {
    expect(literalDigits(`"${ONE_E100}"+1`, "typed")).toBe(1);
    expect(literalDigits("x12345678901234567890123+1.234567890123456789012345", "typed")).toBe(0);
  });
  it("reads a typed power of two integer literals", () => {
    expect(literalDigits("evalf((1+10^(-100))^(10^100))", "typed")).toBe(101);
    expect(literalDigits("2^-64", "typed")).toBe(20);
    expect(literalDigits("x^100+1^500", "typed")).toBe(3);
    expect(literalDigits("3^(200)+10^-70", "typed")).toBe(96);
  });
  it("reads a power of pi and exp of an integer literal as a magnitude (G307)", () => {
    // ⌈200·log10 π⌉ = ⌈99.43⌉ = 100, ⌈200·log10 e⌉ = ⌈86.86⌉ = 87, ⌈2200·log10 π⌉ = ⌈1093.7⌉ = 1094
    expect(literalDigits("(1+pi^(-200))^(pi^200)", "typed")).toBe(100);
    expect(literalDigits("(1+pi^-200)^pi^200", "typed")).toBe(100);
    expect(literalDigits("(1+exp(-200))^exp(200)", "typed")).toBe(87);
    expect(literalDigits("(exp(-200)+1)^exp(200)", "printed")).toBe(87);
    expect(literalDigits("pi^(2200)", "typed")).toBe(1094);
    expect(literalDigits("pi^2+exp(5)", "typed")).toBe(3);
  });
  it("reads no other name, no non-literal exponent and no call of another name (G307)", () => {
    expect(literalDigits("api^200+e^200+x^200", "typed")).toBe(3);
    expect(literalDigits("myexp(200)+exp(200*x)+exp(x+200)", "typed")).toBe(3);
    expect(literalDigits("pi^(200*x)", "typed")).toBe(3);
    // G403: alone they count nothing; beside a tiny constant they are sized by their double (200.5·log10 e, 200.5·log10 pi)
    expect(literalDigits("exp(200.5)+pi^200.5", "typed")).toBe(0);
    expect(literalDigits("(1+exp(-200.5))^exp(200.5)", "typed")).toBe(88);
    expect(literalDigits("(1+pi^-200.5)^pi^200.5", "typed")).toBe(100);
    expect(literalDigits(`"exp(200)"+"pi^200"+1`, "typed")).toBe(1);
  });
});

describe("literalStart", () => {
  it("is P without a long literal", () => {
    expect(literalStart("sqrt(2)*2^20", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
  });
  it("is the digit count plus P for one that passes P - 20", () => {
    expect(literalStart(`ln(${ONE_E100.slice(0, -1)}1)`, 40, 1000, "printed")).toEqual({ at: 141, unchecked: false });
    expect(literalStart("exp(10^-70)-1", 50, 1000, "typed")).toEqual({ at: 121, unchecked: false });
    expect(literalStart("2^66+1", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("2^67+1", 40, 1000, "typed")).toEqual({ at: 61, unchecked: false });
    expect(literalStart("(1+pi^(-200))^(pi^200)", 40, 1000, "typed")).toEqual({ at: 140, unchecked: false });
    expect(literalStart("(1+exp(-200))^exp(200)", 40, 1000, "typed")).toEqual({ at: 127, unchecked: false });
    expect(literalStart("2*exp(-3)+1/3", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
  });
  it("past the cap is P unchecked, a power of ten too (G141f1)", () => {
    expect(literalStart("1" + "0".repeat(1249) + "1", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("1" + "0".repeat(1250), 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1-cos(10^-600))*10^1200+1", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("asinh(-10^1250)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+pi^(-2200))^(pi^2200)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+exp(-2400))^exp(2400)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    // as Giac prints them: the tiny power stands in a denominator
    expect(literalStart("(1+1/pi^2200)^(pi^2200)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+1/exp(2400))^(exp(2400))", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
  });
  it("past the cap counts no huge power of pi or exp, which rounds no term away (G307)", () => {
    expect(literalStart("exp(10000000)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("pi^3000*sqrt(2)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("exp(3000)+10^1250", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
  // G307f1: the four inputs of the G307 round 3 audit as the keys type them (latexToGiac); each showed ≈ 1
  it.each(["(1+1/(3*pi^2200))^(pi^2200)", "(1+1/(2*exp(2400)))^exp(2400)", "(1+(pi^2200)^(-1))^(pi^2200)", "(1+1/(pi^2200+1))^(pi^2200)"])(
    "past the cap counts a huge power in %s, which forms a small value (G307f1)",
    (text) => expect(literalStart(text, 40, 1000, "typed")).toEqual({ at: 40, unchecked: true }),
  );
  it("past the cap counts a huge power in a text with a division, a negative exponent or inv (G307f1)", () => {
    // a negative exponent anywhere, after a caret or exp's bracket, and inv
    expect(literalStart("(1+pi^-3)*pi^2200", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+exp(-1))^exp(2400)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+inv(pi^2200))^(pi^2200)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    // was { at: 140, unchecked: false } before G307f1: the text forms a small value (pi^(-200)), so exp(3000)'s 1303 digits count
    expect(literalStart("exp(3000)*(1+pi^(-200))", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    // a slash, a minus or inv inside a string forms no value; a subtraction is no negative exponent
    expect(literalStart(`pi^3000-1+"1/2^-3"`, 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("myinv(2)+pi^3000", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
  });
  // G307f2 (Opus pass 173): under a periodic function a huge power of pi or exp counts, as the value needs the argument
  // to an absolute precision no level we run holds; as the keys type them (latexToGiac) and as Giac prints them
  it.each(["sin(pi^2200)", "sin(pi^2200)+1", "cos(pi^2200)", "tan(pi^2200)", "sin(exp(2400))", "2*sec(exp(2400))", "csc(pi^2200)+cot(pi^2200)"])(
    "past the cap counts a huge power under a periodic function in %s (G307f2)",
    (text) => {
      expect(literalStart(text, 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
      expect(literalStart(text, 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    },
  );
  it("still leaves a huge power out with no periodic call (G307f2 guards)", () => {
    expect(literalStart("pi^3000*sqrt(2)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("exp(10000000)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: false });
    // a name that merely ends in a trig name, and a trig name in a string, call nothing
    expect(literalStart(`mysin(2)+pi^3000+"cos(1)"`, 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    // a periodic call below the cap starts at the literal's digits plus P, as before
    expect(literalStart("sin(pi^200)", 40, 1000, "typed")).toEqual({ at: 140, unchecked: false });
  });
  // G348 (Opus pass 175): exp of an i argument and a power of a negative or i base read their argument modulo 2π as a
  // periodic call does; as the keys type them and as Giac prints them (`(-2)^(pi^2200)` prints as
  // (-1)^(pi^2200)*2^(pi^2200), `i^(pi^2200)` as exp(i/2*pi^2201), `2*exp(-i*pi^2200)` as 2*exp((-i)*pi^2200))
  it.each([
    ["exp(i*pi^2207)", "exp(i*pi^2207)"],
    ["2*exp(-i*pi^2200)", "2*exp((-i)*pi^2200)"],
    ["(-1)^(pi^2206)", "(-1)^(pi^2206)"],
    ["(-2)^(pi^2200)", "(-1)^(pi^2200)*2^(pi^2200)"],
    ["i^(pi^2200)", "exp(i/2*pi^2201)"],
  ])("past the cap counts a huge power read modulo a period in %s (G348)", (typed, printed) => {
    expect(literalStart(typed, 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart(printed, 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
  });
  it("reads the place of a huge power, not the text's calls (G348)", () => {
    // as before G307f2: a periodic call elsewhere leaves the huge power out
    expect(literalStart("sin(1)+pi^3000", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("sin(1)+pi^3000", 40, 1000, "printed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("pi^3000*cos(0)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    // a positive real base and an exp with no i read nothing modulo a period; a power after the exponent is outside it
    expect(literalStart("2^(pi^3000)+exp(pi^3000)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("(-1)^pi*pi^3000", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    // a right-associative exponent, e^ of an i argument, i in a base's bracket, nested calls
    expect(literalStart("(-1)^pi^2206", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("e^(i*pi^2207)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+i)^(pi^2200)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("exp(i*sqrt(exp(2400)))", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    // an i in a string names nothing
    expect(literalStart(`exp(pi^3000)+"i"`, 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    // below the cap: the literal's digits plus P, as before
    expect(literalStart("exp(i*pi^200)", 40, 1000, "typed")).toEqual({ at: 140, unchecked: false });
  });
  it("is the digit count plus P up to the cap", () => {
    expect(literalStart("10^919", 40, 1000, "typed")).toEqual({ at: 960, unchecked: false });
    expect(literalStart("10^920", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
});

// G903 (nightly 339, F573 (1)): a power of an integer literal whose exponent is an integer expression of literals is an exact
// integer of that many digits, as 2^3628800 typed is. Digits by hand: 3628800*log10(2) = 1092377.65 → 1092378; 2^(10^7) 3010300;
// 2^(2*60) 2^120 = 1.3E36 → 37; 10^(2*20) 41
describe("a power of an integer literal with an expression exponent (G903)", () => {
  it.each(["2^(10!)", "2^(factorial(10))", "2^factorial(10)", "asinh(acos(2)-2^(10!))", "asinh(acos(2)-2^(factorial(10)))", "2^10!", "2^ factorial( 10 )", "2^((10)!)"])("counts %s as the integer's digits", (text) => {
    expect(literalDigits(text, "typed")).toBe(1092378);
    expect(literalStart(text, 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
  it("is as 2^3628800 typed, which the literal rule counts", () => {
    expect(literalDigits("asinh(acos(2)-2^3628800)", "typed")).toBe(1092378);
    expect(literalStart("asinh(acos(2)-2^3628800)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
  it("counts a sum, a product and a power of literals in the exponent, and a factorial past the double as past every cap", () => {
    expect(literalDigits("2^(10^7)", "typed")).toBe(3010300);
    expect(literalDigits("2^(5*10^6+3)", "typed")).toBe(1505151);
    expect(literalDigits("3^(-(10!))", "typed")).toBe(Math.floor(3628800 * Math.log10(3)) + 1);
    expect(literalDigits("2^(200!)", "typed")).toBe(Infinity);
    expect(literalStart("1+2^(200!)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
  it("starts the check past the digits below the cap, as a literal exponent does", () => {
    expect(literalDigits("2^(2*60)", "typed")).toBe(37);
    expect(literalStart("2^(2*60)+1", 40, 1000, "typed")).toEqual({ at: 77, unchecked: false });
    expect(literalStart("10^(2*20)+1", 40, 1000, "typed")).toEqual({ at: 81, unchecked: false });
    expect(literalStart("2^(5!)+1", 40, 1000, "typed")).toEqual({ at: 77, unchecked: false }); // 5! = 120
  });
  it("reads no name, call, decimal or non-integer base in the exponent or base", () => {
    expect(literalDigits("2^(10!+x)", "typed")).toBe(2);
    expect(literalDigits("2^(sqrt(10!))", "typed")).toBe(2);
    expect(literalDigits("2^(10.5*10^6)", "typed")).toBe(7);
    expect(literalDigits("x^(10!)", "typed")).toBe(2);
    expect(literalDigits("1^(10!)", "typed")).toBe(2);
    expect(literalDigits("1.5^(10!)", "typed")).toBe(2);
    expect(literalDigits("2^(3!=6)", "typed")).toBe(1);
  });
});

describe("canCancel (G903)", () => {
  it.each(["asinh(acos(2)-2^3628800)", "2^(10!)-1", "1+2^1000000", "sin(2^1000000)", "x*2^1000000", "2^1000000-2^999999", "(1+1/10^5)^(10^5)", "[2^1000000,1]", "2^(x!)"])("%s can cancel", (text) => {
    expect(canCancel(text, "typed")).toBe(true);
  });
  it.each(["2^1000000", "(1/2)^(10^6)", "2^(-1073741000)", "7^(10^6)", "3*2^1000000/5", "-2^1000000", '"a-b"', "1.5*10^100000", "2^(10!)", "2^10!*3!"])("%s can cancel nothing", (text) => {
    expect(canCancel(text, "typed")).toBe(false);
  });
});

// G363 (night review 2026-11-14, be-3): a power of any constant base with an integer literal exponent is a magnitude;
// digit counts ⌈|n|·|log10 b|⌉ by hand: sin(1)^5000 374.80 → 375, ln(2)^500 79.59 → 80, euler_gamma^5000 1193.31 → 1194,
// sin(1)^20000 and csc(1)^20000 1499.22 → 1500, cos(1)^10 2.67 → 3, sin(1)^2 0.15 → 1
describe("a power of a constant base (G363)", () => {
  it("counts its magnitude, as Giac prints it and as typed with no angle factor", () => {
    expect(literalDigits("(1+sin(1)^5000)^(sin(1)^-5000)", "printed")).toBe(375);
    expect(literalDigits("(1+sin(1)^5000)^(sin(1)^(-5000))", "typed")).toBe(375);
    expect(literalDigits("(1+ln(2)^500)^(ln(2)^-500)", "printed")).toBe(80);
    expect(literalDigits("(1+euler_gamma^5000)^(1/euler_gamma^5000)", "printed")).toBe(1194);
    expect(literalDigits("(1+sin(1)^20000)^((1/sin(1))^20000)", "printed")).toBe(1500);
    expect(literalDigits("cos(1)^10+1", "printed")).toBe(3);
    expect(literalDigits("sin(1)^2", "printed")).toBe(1);
    // was 0 before G363: no literal, Giac keeps sin(1)^5000 as it is
    expect(literalDigits("ln(1+sin(1)^5000)*sin(1)^-5000", "printed")).toBe(375);
  });
  it("reads no free, stored or mode name, no complex or undefined base and no non-literal exponent", () => {
    expect(literalDigits("sin(x)^5000+B^5000+sin(pasdeg*1)^5000+e^5000", "typed")).toBe(4);
    expect(literalDigits("(1+i)^5000+ln(-2)^5000+asin(2)^5000+(1-1)^5000+0^5000", "typed")).toBe(4);
    // a base 0 in exact maths that the double rounds (cos(pi/2) is 6.1E-17) counts too many digits: a later start or ⚠, never ≈
    expect(literalDigits("cos(pi/2)^5", "typed")).toBe(82); // ⌈5·16.21⌉
    expect(literalDigits("sin(1)^(5000*x)", "typed")).toBe(4);
    // G403: a constant exponent that is no integer literal, sized by its double beside a tiny constant
    expect(literalDigits("sin(1)^5000.5", "typed")).toBe(1);
    expect(literalDigits("(1+sin(1)^5000.5)^(1/sin(1)^5000.5)", "typed")).toBe(375);
    // a right-associative exponent is no literal; its own power (5000² = 25000000) counts as one (alone, G403 too)
    expect(literalDigits("sin(1)^(5000)^2", "typed")).toBe(8);
    expect(literalDigits(`"sin(1)^5000"+1`, "typed")).toBe(1);
    // a base of exactly 1 is no magnitude; an integer base stays a power of two integer literals (G141)
    expect(literalDigits("cos(0)^5000", "typed")).toBe(4);
    expect(literalDigits("10^(-100)", "typed")).toBe(101);
  });
  it("starts the agreement check past the power's digits below the cap", () => {
    expect(literalStart("(1+sin(1)^5000)^(sin(1)^-5000)", 40, 1000, "printed")).toEqual({ at: 415, unchecked: false });
    expect(literalStart("(1+ln(2)^500)^(ln(2)^-500)", 40, 1000, "printed")).toEqual({ at: 120, unchecked: false });
    expect(literalStart("ln(1+sin(1)^5000)*sin(1)^-5000", 40, 1000, "printed")).toEqual({ at: 415, unchecked: false });
    expect(literalStart("cos(1)^10+1", 40, 1000, "printed")).toEqual({ at: 40, unchecked: false });
  });
  it("past the cap counts a power that forms a small value: a base below 1 to a positive power, above 1 to a negative one", () => {
    // CAS-typed (no angle factor): no slash, no minus after a caret; was { at: 40, unchecked: false } (≈ 1, the value is e)
    expect(literalStart("(1+sin(1)^20000)^(csc(1)^20000)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+csc(1)^(-20000))^(csc(1)^20000)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
    // as Giac prints them
    expect(literalStart("(1+sin(1)^20000)^((1/sin(1))^20000)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+(1/sin(1))^-20000)^((1/sin(1))^20000)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("(1+euler_gamma^5000)^(1/euler_gamma^5000)", 40, 1000, "printed")).toEqual({ at: 40, unchecked: true });
    expect(literalStart("sin(1)^20000+pi^3000", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true });
  });
  it("fix round 2: counts a power of a base the double cannot hold, and never NaN", () => {
    // sin(1)^5000 is 0 in double: (sin(1)^5000)^-2 counted nothing, so 1+1E-750 was 1 at a start of 415 (≈ 1, the value e);
    // 2·374.80 = 749.6 → 750
    const audit = "(1+(sin(1)^5000)^2)^((sin(1)^5000)^(-2))";
    expect(literalDigits(audit, "typed")).toBe(750);
    expect(literalStart(audit, 40, 1000, "typed")).toEqual({ at: 790, unchecked: false });
    // an exponent of 310 digits on a base of exactly 1 gave NaN, which hid the 2001 digits of 10^2000 from the decisions
    const one = `sign(sin(10^2000)+cos(0)^1${"0".repeat(309)})`;
    expect(literalDigits(one, "typed")).toBe(2001);
    expect(literalPastCap(one, 40, 1000, "typed")).toBe(true);
    expect(literalDigits(`(1+cos(0))^1${"0".repeat(309)}`, "typed")).toBe(Infinity);
  });
  it("past the cap leaves out a huge power that forms no small value", () => {
    // above 1 to a positive power, below 1 to a negative one: alone it rounds no term away
    expect(literalStart("csc(1)^20000*sqrt(2)", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    expect(literalStart("sin(1)^(-20000)+1", 40, 1000, "typed")).toEqual({ at: 40, unchecked: true }); // ^( - is a negative exponent (G307f1)
    expect(literalStart("pi^3000*cos(0)^5", 40, 1000, "typed")).toEqual({ at: 40, unchecked: false });
    // but a decision on it cannot hold it
    expect(literalPastCap("csc(1)^20000>0", 40, 1000, "typed")).toBe(true);
  });
});

describe("literalPastCap (G307 fix round 2)", () => {
  it("counts a huge power of pi or exp, which a decision on it cannot hold, as a power of ten", () => {
    expect(literalPastCap("sin(10^2000)>0", 40, 1000, "typed")).toBe(true);
    expect(literalPastCap("sin(pi^2200)>0", 40, 1000, "typed")).toBe(true);
    expect(literalPastCap("sin(exp(2400))>0", 40, 1000, "typed")).toBe(true);
    expect(literalPastCap("sign(sin(exp(3000)))", 40, 1000, "typed")).toBe(true);
    // the value's start leaves the same powers out (g58-exp-1e7-12 stays ≈), but not under a periodic function (G307f2)
    expect(literalStart("pi^3000*sqrt(2)", 40, 1000, "typed").unchecked).toBe(false);
    expect(literalStart("exp(10000000)", 40, 1000, "printed").unchecked).toBe(false);
    expect(literalPastCap("exp(10000000)", 40, 1000, "printed")).toBe(true);
  });
  it("is false below the cap", () => {
    expect(literalPastCap("sin(pi^200)>0", 40, 1000, "typed")).toBe(false);
    expect(literalPastCap("sin(exp(5))>0", 40, 1000, "typed")).toBe(false);
    expect(literalPastCap("10^919", 40, 1000, "typed")).toBe(false);
    expect(literalPastCap("10^920", 40, 1000, "typed")).toBe(true);
  });
});

describe("uncheckedPastCap (G141f2)", () => {
  const f = (exact: boolean, reliableDigits: number | null, warn?: "unaudited" | "unchecked") => ({ exact, reliableDigits, ...(warn ? { warn } : {}) });
  it("warns a float that has confirmed digits, keeping a warn it has", () => {
    expect(uncheckedPastCap(f(false, 12))).toEqual({ ...f(false, 12, "unchecked"), pastCap: true }); // G182: marked for the why line
    expect(uncheckedPastCap(f(false, 12, "unaudited"))).toEqual(f(false, 12, "unaudited"));
  });
  it("leaves an exact element and a no-digit one as they are", () => {
    expect(uncheckedPastCap(f(true, null))).toEqual(f(true, null));
    expect(uncheckedPastCap(f(false, 0))).toEqual(f(false, 0));
  });
});

// G403: the digit counts are ⌈|log10|⌉ of the oracle's magnitudes (mpmath): exp(100*pi) 136.44, cosh(300) 129.99,
// erfc(12) -63.87, exp(exp(7)) 476.26, cosh(1000) 433.99, ln(1+sin(1)^5000)^2 -749.61
describe("a constant subterm the double can size (G403)", () => {
  const at = (t: string, P = 12): { at: number; unchecked: boolean } => literalStart(t, P, 1000, "printed");
  it("starts the agreement check past a tiny or huge constant reached without an integer literal exponent", () => {
    expect(at("(1+exp(-100*pi))^(exp(100*pi))")).toEqual({ at: 149, unchecked: false });
    expect(at("(1+1/cosh(300))^(cosh(300))")).toEqual({ at: 142, unchecked: false });
    expect(at("(1+1-erf(12))^(1/(1-erf(12)))")).toEqual({ at: 76, unchecked: false });
    expect(literalStart("(1+erfc(12))^(1/erfc(12))", 12, 1000, "typed")).toEqual({ at: 76, unchecked: false });
    expect(at("(1+exp(-exp(7)))^(exp(exp(7)))")).toEqual({ at: 489, unchecked: false });
    expect(at("(1+1/cosh(1000))^(cosh(1000))")).toEqual({ at: 446, unchecked: false });
    expect(at("(1+ln(1+sin(1)^5000)^2)^(ln(1+sin(1)^5000)^-2)")).toEqual({ at: 762, unchecked: false });
    expect(at("(1+ln(1+sin(1)^5000)^2)^(ln(1+sin(1)^5000)^-2)", 30)).toEqual({ at: 780, unchecked: false });
    expect(at("ln(1+exp(-100*pi))*exp(100*pi)")).toEqual({ at: 149, unchecked: false });
  });
  it("keeps the start of the controls (as on phase-1)", () => {
    expect(at("(1+exp(-300))^(exp(300))")).toEqual({ at: 143, unchecked: false });
    expect(at("exp(1)^2")).toEqual({ at: 13, unchecked: false });
    expect(at("cosh(2)+1")).toEqual({ at: 13, unchecked: false });
    expect(at("2^100")).toEqual({ at: 43, unchecked: false });
    expect(at("exp(10000000)")).toEqual({ at: 20, unchecked: false });
  });
  it("reads a text that is no arithmetic part by part, a place read modulo a period, and a constant alone", () => {
    expect(at("[(1+1/cosh(300))^cosh(300),2]")).toEqual({ at: 142, unchecked: false });
    expect(at("sin(exp(100*pi))")).toEqual({ at: 149, unchecked: false });
    // exp(exp(8)) has 1295 digits (exp(8)·log10 e = 1294.6): alone it rounds nothing away (G307f1; its exp(8) counts 4,
    // G307, as on phase-1), in sin it is the argument, and with a small value beside it past the cap: ⚠
    expect(at("exp(exp(8))")).toEqual({ at: 16, unchecked: false });
    expect(at("exp(200000000*1/2)")).toEqual({ at: 21, unchecked: false });
    expect(at("(1/2)^(1073741000+sqrt(2))")).toEqual({ at: 22, unchecked: false });
    expect(at("sin(exp(exp(8)))")).toEqual({ at: 12, unchecked: true });
    expect(at("(1+exp(-exp(8)))^(exp(exp(8)))")).toEqual({ at: 12, unchecked: true });
    // a decision reads it only in a place read modulo a period (sqrt(exp(2e8)) is decided, g58-sqrt-exp-2e8-12)
    expect(literalPastCap("exp(exp(8))", 12, 1000, "printed")).toBe(false);
    expect(literalPastCap("sin(exp(exp(8)))", 12, 1000, "printed")).toBe(true);
    // ±Infinity, a size constantLog10 cannot tell (asinh of a value below the double's range), counts nothing
    expect(literalStart("evalf(asinh(10^-400))", 40, 1000, "typed")).toEqual({ at: 441, unchecked: false });
  });
  it("reads no subterm past 200 brackets deep, counts the brackets by giacPrint's walk (strings skipped)", () => {
    const deep = "(".repeat(3000) + "1/cosh(300)" + ")".repeat(3000);
    // fix round 2: a text too deep to read may hold a tiny subterm, so ⚠ (this one is e, it showed a false ≈ 1)
    expect(at(`(1+${deep})^cosh(300)`)).toEqual({ at: 12, unchecked: true });
    // brackets in a string are no nesting (G403 fix round 1: the hand-written loop counted them)
    expect(at(`[(1+1/cosh(300))^cosh(300),"${"(".repeat(300)}"]`)).toEqual({ at: 142, unchecked: false });
    // a string that does not close is read as too deep: ⚠
    expect(at(`[(1+1/cosh(300))^cosh(300),"${"(".repeat(3)}`)).toEqual({ at: 12, unchecked: true });
  });
  it("gives ⚠ for a tiny subterm past the cap in a text with no slash or minus (Giac's 1-erf(x), fix round 2)", () => {
    // erfc(50) is 1E-1088.9 (rule (c)), cosh(2508) 1E1088.9 (rule (a)): the value is exp(erfc(50)·cosh(2508)), far from 1,
    // and both counts pass the cap; formsSmall sees no slash, ^- or inv in Giac's print, which showed a false ≈ 1
    expect(at("(1+1-erf(50))^cosh(2508)")).toEqual({ at: 12, unchecked: true });
    expect(literalStart("(1+erfc(50))^cosh(2508)", 12, 1000, "typed")).toEqual({ at: 12, unchecked: true });
  });
});

// G403f1 (round 3 audit, Opus pass 251): a left-chained sum or product has no bracket, so MAX_NESTING never bounded its
// depth, and constantTerms' recursive walk threw RangeError at 10000 terms. The starts are phase-1's own (a8e6aa46, before
// G403), which read no tree of the whole text: a 1-digit literal at P = 12 starts at 13, pi alone counts nothing.
describe("a long chain of terms (G403f1)", () => {
  const chain = (term: string, op: string, n: number): string => Array<string>(n).fill(term).join(op);
  const cases: [string, string, string, { at: number; unchecked: boolean }][] = [
    ["a sum of ones", "1", "+", { at: 13, unchecked: false }],
    ["a sum of sin(1)", "sin(1)", "+", { at: 13, unchecked: false }],
    ["a product of pi", "pi", "*", { at: 12, unchecked: false }],
  ];
  // the time this thread runs (its CPU time), the best of three whole readings (no cache outlives a call): the suite's other
  // files and other runs' checks share the host, and one call's wall clock tripled under them (a sum of 30000 sin(1): 70 ms
  // alone, 205 to 275 ms in the suite). G403f2: a bar on the growth, not on the ms (an absolute 200 ms failed twice under load)
  const bestMs = (text: string): number =>
    Math.min(...[0, 1, 2].map(() => {
      const t0 = process.threadCpuUsage();
      literalStart(text, 12, 4000, "typed");
      const t = process.threadCpuUsage(t0);
      return (t.user + t.system) / 1000;
    }));
  for (const n of [10000, 30000])
    for (const [name, term, op, start] of cases)
      it(`${name}, ${n} terms: phase-1's start, no throw${n === 30000 ? ", 30000 take at most 6 times 10000 and under 1000 ms" : ""}`, () => {
        const text = chain(term, op, n);
        expect(literalStart(text, 12, 4000, "typed")).toEqual(start);
        if (n !== 30000) return;
        const busy = loadavg()[0] ?? 0;
        if (busy > cpus().length) { console.warn(`literalPrec: host load ${busy.toFixed(1)} > ${cpus().length} cores; the growth and ceiling checks of ${name} are skipped`); return; }
        // a linear walk takes 3 times as long for 3 times the text, a quadratic one 9 times
        const small = bestMs(chain(term, op, 10000));
        const big = bestMs(text);
        expect(big, `30000 terms ${big.toFixed(1)} ms, 10000 terms ${small.toFixed(1)} ms`).toBeLessThan(1000);
        expect(big, `30000 terms ${big.toFixed(1)} ms, 10000 terms ${small.toFixed(1)} ms`).toBeLessThanOrEqual(6 * small);
      });
  it("reads a deep tree with no recursion of constDouble.ts either (a power's base, a product beside a sum)", () => {
    expect(() => literalStart(`(${chain("1", "+", 10000)})^2`, 12, 4000, "typed")).not.toThrow();
    expect(literalStart(`(${chain("1", "+", 10000)})*pi`, 12, 4000, "typed")).toEqual({ at: 13, unchecked: false });
  });
  it("gives ⚠ where arithmeticOf itself overflows (10000 signs in a row), no throw", () => {
    expect(literalStart(`${"-".repeat(10000)}sin(1)`, 12, 4000, "typed")).toEqual({ at: 12, unchecked: true });
    expect(literalStart(`1${"+-".repeat(10000)}1`, 12, 4000, "typed")).toEqual({ at: 12, unchecked: true });
  });
});

// G903 fix round 2 and G903f1: a part the exact integers cancelled is one smaller than the largest part of its element by more
// than the working digits S (the read's digits end there). 2^200000 has 60206 digits (200000*log10(2) = 60205.99 → 60206); 2^(10!) 1092378
describe("partsLost (G903)", () => {
  const dec = (digits: string, exp: number, neg = false): { neg: boolean; digits: string; exp: number; sticky: boolean } => ({ neg, digits, exp, sticky: false });
  const zero = dec("", 0);
  const never = (): boolean => false;
  it("a part more than S digits below the largest of its element is lost; one within S, and a zero part, are not", () => {
    expect(partsLost([{ re: dec("25152931", 6, true), im: dec("148005018038", -1092378) }], never, 40)).toBe(true);
    expect(partsLost([{ re: dec("1386301", 5, true), im: dec("6", -61) }], never, 70)).toBe(false);
    expect(partsLost([{ re: dec("1386301", 5, true), im: dec("13", -60206) }], never, 70)).toBe(true);
    expect(partsLost([{ re: dec("99006562293", 301029), im: zero }], never, 40)).toBe(false);
  });
  it("is exact at S: a difference of S digits is kept, S + 1 is lost", () => {
    expect(partsLost([{ re: dec("1", 5), im: dec("1", -35) }], never, 40)).toBe(false);
    expect(partsLost([{ re: dec("1", 5), im: dec("1", -36) }], never, 40)).toBe(true);
    expect(partsLost([{ re: dec("1", -36), im: dec("1", 5) }], never, 40)).toBe(true);
  });
  it("a lone tiny part is not lost, whatever its size (pi/2^3628800 = 7.06E-1092378; was true: below 10^-(the digits))", () => {
    expect(partsLost([{ re: dec("70612960132989", -1092378), im: zero }], never, 40)).toBe(false);
    expect(partsLost([{ re: dec("22476803303032", -1092378), im: zero }], never, 40)).toBe(false);
    expect(partsLost([{ re: zero, im: dec("7", -1092378) }], never, 40)).toBe(false);
    // two tiny parts of one size beside each other
    expect(partsLost([{ re: dec("7", -1092378), im: dec("3", -1092379) }], never, 40)).toBe(false);
  });
  it("reads each element on its own: a tiny element beside a large one is not lost", () => {
    expect(partsLost([{ re: dec("1", 0), im: dec("1", 0) }, { re: dec("1", -70000), im: zero }], never, 40)).toBe(false);
    expect(partsLost([{ re: dec("1", 0), im: dec("1", -70000) }, { re: dec("1", 0), im: zero }], never, 40)).toBe(true);
  });
  it("a zero im where Giac's value has a noise im is lost; a zero im that Giac holds as 0 is not; a shown im is no case for it", () => {
    expect(partsLost([{ re: dec("1386301", 5, true), im: zero }], () => true, 40)).toBe(true);
    expect(partsLost([{ re: dec("70612960132989", -1092378), im: zero }], () => true, 40)).toBe(true);
    expect(partsLost([{ re: dec("99006562293", 301029), im: zero }], () => false, 40)).toBe(false);
    expect(partsLost([{ re: dec("1", 0), im: dec("1", 0) }], () => true, 40)).toBe(false);
  });
});
