// SPDX-License-Identifier: GPL-3.0-or-later
// G842: the doubles in their order, for solve1's bisections toward a domain edge (moved out of solve1.ts by G844).

const ordView = new DataView(new ArrayBuffer(8));
/** G842: a double's place among the ordered doubles (±0 both 0). */
function ordOf(x: number): bigint {
  ordView.setFloat64(0, Math.abs(x));
  const o = ordView.getBigInt64(0);
  return x < 0 ? -o : o;
}

/** G842: the double halfway between a and b in the ordered doubles: a bisection on it halves the number of doubles
 *  between its ends, so it reaches an edge at 1E-300 (or 1 + 2E-16) in at most 64 steps, as one at 0.5. */
export function ordMid(a: number, b: number): number {
  const o = (ordOf(a) + ordOf(b)) / 2n;
  ordView.setBigInt64(0, o < 0n ? -o : o);
  const v = ordView.getFloat64(0);
  return o < 0n ? -v : v;
}
