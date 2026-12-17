// SPDX-License-Identifier: GPL-3.0-or-later
// G856: which inputs the two MPFR reads may decide without the double read (the values are golden rows g856-*).
import { describe, expect, it } from "vitest";
import { isGammaValue } from "./gammaPole.ts";

describe("isGammaValue", () => {
  it.each(["evalf(Gamma(-2+10^-10))", "approx(Gamma(-3+10^-9))", "evalf(Gamma(-2+10^-10),30)", "evalf(Gamma(-2+pi/10^35))", "evalf(Gamma(-2+sin(1)/10^9))"])("%s", (s) => {
    expect(isGammaValue(s)).toBe(true);
  });
  it.each([
    "Gamma(-2+10^-10)", // no evalf: the exact path
    "evalf(Gamma(a))", // a stored name may hold a double
    "evalf(Gamma(-2+i*10^-10))", // no MPFR Gamma of a complex argument
    "evalf(Gamma(BesselJ(1,2)-2))", // a numeric routine of Giac's in the argument
    "evalf(re(Gamma(1+i)))",
    "evalf(Gamma(-2+10^-10)-5000000000)", // more than the Gamma call
    "evalf(Gamma(2,3))", // the incomplete gamma
    "evalf(Beta(-2+10^-10,1))",
  ])("not %s", (s) => {
    expect(isGammaValue(s)).toBe(false);
  });
});
