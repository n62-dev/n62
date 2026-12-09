// SPDX-License-Identifier: GPL-3.0-or-later
// R354: the case table of the products of names (input/products.test.ts; R355 reuses it). Test data only: nothing in the
// app imports it.

/** latex, the gaps as the two names (or name and digit) on each side, the parser's Giac pair that must hold a `*`. */
export const PRODUCT_CASES: readonly { latex: string; gaps: readonly (readonly [string, string])[]; giac?: readonly (readonly [string, string])[] }[] = [
  { latex: "ab", gaps: [["a", "b"]], giac: [["a", "b"]] },
  { latex: "F1\\left(2.5\\right)", gaps: [["F", "1"]], giac: [["F", "1"]] },
  { latex: "x_{1}y", gaps: [["x_{1}", "y"]], giac: [["x_1", "y"]] },
  { latex: "\\Delta T", gaps: [["\\Delta", "T"]], giac: [["Delta", "T"]] },
  { latex: "\\mu\\Omega", gaps: [["\\mu", "\\Omega"]], giac: [["mu", "Omega"]] },
  { latex: "2x", gaps: [] },
  { latex: "x\\left(2\\right)", gaps: [] },
  { latex: "\\operatorname{\\Delta T}", gaps: [] },
  { latex: "\\operatorname{rate}", gaps: [] },
  { latex: "\\operatorname{rate}x", gaps: [["\\operatorname{rate}", "x"]], giac: [["rate", "x"]] }, // R358: a free word before a name
  { latex: "\\sin x", gaps: [] },
  { latex: "x\\cdot y", gaps: [] },
  { latex: "T_{1}", gaps: [] },
];
