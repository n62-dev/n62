// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { gcd, pow10 } from "./intMath.ts";

describe("gcd (G858): |.| of both arguments, bigint and number", () => {
  it("is positive for a negative argument", () => {
    expect(gcd(-12n, 18n)).toBe(6n);
    expect(gcd(12n, -18n)).toBe(6n);
    expect(gcd(-12n, -18n)).toBe(6n);
    expect(gcd(12, -18)).toBe(6);
    expect(gcd(-12, 18)).toBe(6);
  });
  it("has gcd(0, 0) = 0 and gcd(a, 0) = |a|", () => {
    expect(gcd(0n, 0n)).toBe(0n);
    expect(gcd(0, 0)).toBe(0);
    expect(gcd(-7n, 0n)).toBe(7n);
    expect(gcd(0, -7)).toBe(7);
  });
  it("reduces as the callers need", () => {
    expect(gcd(4, 6)).toBe(2);
    expect(gcd(2n ** 80n, 6n ** 40n)).toBe(2n ** 40n);
  });
});

describe("pow10 (G858)", () => {
  it("is 10^k as a bigint", () => {
    expect(pow10(0)).toBe(1n);
    expect(pow10(1)).toBe(10n);
    expect(pow10(20)).toBe(10n ** 20n);
  });
});
