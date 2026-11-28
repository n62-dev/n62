// SPDX-License-Identifier: GPL-3.0-or-later
// R941: every run-time form is pinned as field.ts built it before the module (byte for byte).
import { describe, expect, it } from "vitest";
import { infixForm, TEN_POW, tenPowAfterDigit, wrapForm } from "./runtimeForms.ts";

describe("runtimeForms (R941)", () => {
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
