// SPDX-License-Identifier: GPL-3.0-or-later
// The sums the on-device benches share (R970; measurement builds only): bench.ts, findBench.ts and keypadBench.ts.

/** To one decimal place. */
export const r1 = (x: number): number => Math.round(x * 10) / 10;

/** The `p`th percentile of `xs` (nearest rank); 0 for none. */
export const pct = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] ?? 0;
};

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
