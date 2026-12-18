// SPDX-License-Identifier: GPL-3.0-or-later
// G858: the integer helpers written once (they had been copied: seven gcd, three pow10, two of them differing for a negative
// argument). No imports, so the start chunk, the Worker and the unit files may all take them (import-rules.ts, rule 6).

/** The greatest common divisor of |a| and |b|, never negative; gcd(0, 0) = 0. Both arguments bigint, or both number. */
export function gcd(a: bigint, b: bigint): bigint;
export function gcd(a: number, b: number): number;
export function gcd(a: bigint | number, b: bigint | number): bigint | number {
  if (typeof a === "bigint") {
    let x = a < 0n ? -a : a;
    let y = (b as bigint) < 0n ? -(b as bigint) : (b as bigint);
    while (y !== 0n) [x, y] = [y, x % y];
    return x;
  }
  let x = Math.abs(a);
  let y = Math.abs(b as number);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

/** 10^k as a BigInt (k a whole number ≥ 0). */
export function pow10(k: number): bigint {
  return 10n ** BigInt(k);
}
