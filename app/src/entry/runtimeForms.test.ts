// SPDX-License-Identifier: GPL-3.0-or-later
// R941: every run-time form is pinned as field.ts built it before the module (byte for byte).
import { describe, expect, it } from "vitest";
import { E_POW, infixForm, isDmsInsert, isExpKeyInsert, isPowerInsert, keyBaseForm, TEN_POW, tenPowAfterDigit, wrapForm, wrapRest } from "./runtimeForms.ts";

describe("runtimeForms (R941)", () => {
  it("R1051: eˣ and 10ˣ on a power's □ base: the key's own #0 in R958's bracket; no other insert is one of them", () => {
    expect(keyBaseForm(E_POW)).toBe("\\left(\\exponentialE^{#0}\\right)");
    expect(keyBaseForm(TEN_POW)).toBe("\\left(10^{#0}\\right)");
    expect([E_POW, TEN_POW, "#@^{2}", "\\ln\\left(#0\\right)"].map(isExpKeyInsert)).toEqual([true, true, false, false]);
  });
  it("∥ after a value: par(#0,#?), with the decimal comma par(#0;#?)", () => {
    expect(infixForm("\\operatorname{par}\\left(#0\\right)", false)).toBe("\\operatorname{par}\\left(#0,#?\\right)");
    expect(infixForm("\\operatorname{par}\\left(#0\\right)", true)).toBe("\\operatorname{par}\\left(#0;#?\\right)");
  });
  it("a power key's bracket: \\left(#@\\right) before the rest, or the bare #@", () => {
    expect(wrapForm("^{2}", false)).toBe("\\left(#@\\right)^{2}");
    expect(wrapForm("^{#?}", false)).toBe("\\left(#@\\right)^{#?}");
    expect(wrapForm("^{-1}", true)).toBe("#@^{-1}");
    expect(wrapForm("\\degree#?\\prime#?\\doubleprime", true)).toBe("#@\\degree#?\\prime#?\\doubleprime");
    expect(wrapForm("\\degree#?\\prime#?\\doubleprime", false)).toBe("\\left(#@\\right)\\degree#?\\prime#?\\doubleprime");
  });
  it("10ˣ after a digit: \\times10^{#0}", () => {
    expect(TEN_POW).toBe("10^{#0}");
    expect(tenPowAfterDigit()).toBe("\\times10^{#0}");
    expect(tenPowAfterDigit(TEN_POW)).toBe("\\times10^{#0}");
  });
});

describe("runtimeForms: which keys wrap (R941)", () => {
  it("a power key is `#@^…` or the one-line caret; DMS is `#@\\degree…`", () => {
    expect(isPowerInsert("#@^{2}")).toBe(true);
    expect(isPowerInsert('\\char"5E 2')).toBe(true);
    expect(isPowerInsert("#@\\degree#?")).toBe(false);
    expect(isDmsInsert("#@\\degree#?\\prime#?\\doubleprime")).toBe(true);
    expect(isDmsInsert("#@^{2}")).toBe(false);
  });
  it("wrapRest drops the leading #@ only", () => {
    expect(wrapRest("#@^{2}")).toBe("^{2}");
    expect(wrapRest('\\char"5E 2')).toBe('\\char"5E 2');
  });
});
