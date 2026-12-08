// SPDX-License-Identifier: GPL-3.0-or-later
// R367f2: a Num value line's Home outcome as Solve and Function keep it: only confirmed digits, Home's ⚠, and the exponent
// letter changed in a decimal only (an exact text such as `Ei(1)` keeps its capital: `ei` is no name the engine knows).
import { describe, expect, it } from "vitest";
import type { HomeOutcome } from "../calc/port.ts";
import { decimalFromString, ZERO_VALUE } from "../engine/format.ts";
import { realValue } from "./numLine.ts";

const settings = { digits: 12, angle: "rad", format: "std" } as const;
const outcome = (full: string, value: string, reliableDigits: number | null, exact = false): HomeOutcome =>
  ({ ok: true, display: "", approximate: !exact, full, value: { re: decimalFromString(value)!, im: ZERO_VALUE }, facts: { exact, reliableDigits } }) as HomeOutcome;

describe("R367f2: realValue", () => {
  it("an exact text with a capital letter keeps it (Ei(1)); a decimal's exponent mark is lower case", () => {
    expect(realValue(outcome("Ei(1)", "1.89511781635593675546652093433", 30), settings)?.text).toBe("Ei(1)");
    expect(realValue(outcome("Si(2)*E", "1", 30), settings)?.text).toBe("Si(2)*E");
    expect(realValue(outcome("1.5E-30", "1.5e-30", 30), settings)?.text).toBe("1.5e-30");
  });
  it("8 confirmed digits: shown and decimal hold only those, and the value is ⚠ (Home draws 1.4142136 ⚠ 8)", () => {
    const v = realValue(outcome("1.41421356237309504880168872420969807857", "1.41421356237309504880168872420969807857", 8), settings);
    expect(v?.shown).toBe("1.4142136");
    expect(v?.decimal).toBe("0.14142136e1");
    expect(v?.warned).toBe(true);
    expect(v?.facts).toEqual({ exact: false, reliableDigits: 8 });
  });
  it("controls: every shown digit confirmed is no ⚠; an exact value keeps every digit", () => {
    const pi = realValue(outcome("2*pi*50", "314.1592653589793238462643383279502884197", 39), settings);
    expect([pi?.shown, pi?.warned]).toEqual(["314.159265359", false]);
    const third = realValue(outcome("1/3", `0.${"3".repeat(40)}`, null, true), settings);
    expect([third?.shown, third?.decimal, third?.warned]).toEqual(["0.333333333333", `0.${"3".repeat(40)}e0`, false]);
  });
});
