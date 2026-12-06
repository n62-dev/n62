// SPDX-License-Identifier: GPL-3.0-or-later
// G214, Copy as Python: the function table (Find tier-0 function → its sympy function). Split from python.ts (R969),
// which re-exports it; a leaf module (scripts/pydiff.ts runs python.ts under Node's type stripping).

/** G214, the function table: a Find tier-0 function (find/functions.yaml, by its Giac name) → its sympy function, which
 *  takes the same arguments in the same order and gives the same value. Closed: a name not here is not translated,
 *  tier 1 by construction. ln, log10 and surd are written by their own rule below (ROOT_LOG). Left out on purpose
 *  (G214 report): N62's own definitions (median, percentile, sem, irem, par, eseries, sigfig, linterp, the word operations),
 *  Giac's own conventions (dot conjugates its first argument, stddevp is the sample deviation, frac is not settled for
 *  a negative number), and what needs a list, a matrix or a free variable (the core translates none). */
// Which of them takes or gives an angle is never written here: fn() asks angles.ts, the lists emit.ts adds pasdeg by.
// Exported for G215's stage only (scripts/pydiff.ts --corrupt): its test corrupts one entry and sees the stage go red.
export const FUNCTIONS: ReadonlyMap<string, { py: string; args: number }> = new Map([
  ["sqrt", { py: "sqrt", args: 1 }],
  ["exp", { py: "exp", args: 1 }],
  ["sin", { py: "sin", args: 1 }],
  ["cos", { py: "cos", args: 1 }],
  ["tan", { py: "tan", args: 1 }],
  ["asin", { py: "asin", args: 1 }],
  ["acos", { py: "acos", args: 1 }],
  ["atan", { py: "atan", args: 1 }],
  ["sinh", { py: "sinh", args: 1 }],
  ["cosh", { py: "cosh", args: 1 }],
  ["tanh", { py: "tanh", args: 1 }],
  ["abs", { py: "Abs", args: 1 }],
  ["floor", { py: "floor", args: 1 }],
  ["ceil", { py: "ceiling", args: 1 }],
  // sympy's gcd(a, b, c) reads c as a generator, so two arguments only
  ["gcd", { py: "gcd", args: 2 }],
  ["lcm", { py: "lcm", args: 2 }],
  ["factorial", { py: "factorial", args: 1 }],
  ["comb", { py: "binomial", args: 2 }],
  // Giac's Gamma(a, x) of two arguments is the incomplete one
  ["Gamma", { py: "gamma", args: 1 }],
  ["erf", { py: "erf", args: 1 }],
]);
/** The tier-0 functions written by their own rule: ln is sympy's log, log10 is log(x, 10), surd the real root. */
const ROOT_LOG = ["ln", "log10", "surd"];
/** Every Giac name the translator reads as a function (the test checks each is a tier-0 Find function). */
export const PY_FUNCTIONS: ReadonlySet<string> = new Set([...FUNCTIONS.keys(), ...ROOT_LOG]);
