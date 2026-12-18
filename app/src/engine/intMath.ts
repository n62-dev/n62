// SPDX-License-Identifier: GPL-3.0-or-later
// G858: the integer helpers written once (they had been copied: seven gcd, three pow10, two of them differing for a negative
// argument). No imports, so the Worker and the unit files may take them (import-rules.ts, rule 6); the start chunk does not (keyboard.ts computes its least common multiple by a loop), so it does not grow.

/** The greatest common divisor of |a| and |b|, never negative; gcd(0, 0) = 0. Both arguments bigint, or both number (one
 *  body for both: `< 0`, `-x`, `%` and a falsy 0 / 0n read the same). */
export function gcd<T extends bigint | number>(a: T, b: T): T {
  while (b) [a, b] = [b, (a % b) as T]; // the remainder takes the dividend's sign: the result is ± the divisor
  return a < 0 ? (-a as T) : a;
}

/** 10^k as a BigInt (k a whole number ≥ 0). */
export function pow10(k: number): bigint {
  return 10n ** BigInt(k);
}
