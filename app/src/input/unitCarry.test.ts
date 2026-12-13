// SPDX-License-Identifier: GPL-3.0-or-later
// R1010: the text the units key carries to Units' line. appShown is the one rule for how an app row's answer is drawn on
// a line: the row bar's insert (clipboard/actions.svelte.ts) and the units key (units/open.ts) both call it.
import { describe, expect, it } from "vitest";
import { appShown } from "./unitCarry.ts";

const chip = (value: string, reliableDigits: number | null = null) => ({ value, exact: false, reliableDigits });

describe("appShown (R368)", () => {
  it("draws E±n as ×10ⁿ, in the decimal mark", () => {
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7") }, false)).toBe("1.5\\times10^{-7}");
    expect(appShown({ value: "2E+3", chip: chip("2e3") }, false)).toBe("2\\times10^{3}");
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7") }, true)).toContain("1{,}5");
  });

  it("is the bare ⚠ when no digit is confirmed", () => {
    expect(appShown({ value: "1.5E-7", chip: chip("1.5e-7", 0) }, false)).toBe("⚠");
  });
});
