// SPDX-License-Identifier: GPL-3.0-or-later
// G502: trust facts (ValueFacts, types.ts) are built here and nowhere else: the constructors for each kind of value and
// the two ways facts combine. Pure (no Giac, no UI) and in the start chunk as format.ts is (workerEngine.ts builds a
// timed-out result's facts). A literal `reliableDigits:` elsewhere fails the gate's `rules` stage (scripts/text-rules.ts,
// facts-baseline.json). `readValueFacts` (stored facts read back) stays in readFacts.ts, out of the start chunk (R832).
import type { PrecisionWhy } from "./format.ts";
import type { ValueFacts } from "./types.ts";

export { valueFactsOf } from "./types.ts";

/** An exact value (an integer or p/q, or a chip's exact text): `=` when shown in full. */
export const exactFacts = (): ValueFacts => ({ exact: true, reliableDigits: null });

/** A float whose first `digits` significant digits the agreement check confirmed: `≈`, or `⚠ n` when fewer are shown. */
export const confirmed = (digits: number): ValueFacts => ({ exact: false, reliableDigits: digits });

/** A float nothing could be compared with (evaluated once, or every evaluation gave 0): a bare `⚠`, with its reasons. */
export const unchecked = (why?: PrecisionWhy): ValueFacts => ({ exact: false, reliableDigits: null, warn: "unchecked", ...(why ? { why } : {}) });

/** A float from Giac's numeric code for functions the audit does not cover (`names`): a bare `⚠`. */
export const unaudited = (names: string[]): ValueFacts => ({ exact: false, reliableDigits: null, warn: "unaudited", why: { unaudited: names } });

/** No value (an error, a refusal, a time-out): claims nothing, and markOf gives no mark. */
export const failedFacts = (): ValueFacts => ({ exact: false, reliableDigits: null });

/** The stronger warning: unaudited over unchecked over none. */
function warnOf(a: ValueFacts, b: ValueFacts): ValueFacts["warn"] {
  return a.warn === "unaudited" || b.warn === "unaudited" ? "unaudited" : (a.warn ?? b.warn);
}

/** Two `why`s in one: the name lists united (a's order, then b's new names), the flags or'd. */
function whyOf(a: PrecisionWhy | undefined, b: PrecisionWhy | undefined): PrecisionWhy | undefined {
  if (!a || !b) return a ?? b;
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const had = out[k];
    out[k] = Array.isArray(v) ? [...new Set([...((had as string[] | undefined) ?? []), ...(v as string[])])] : had === true || v === true;
  }
  return out as PrecisionWhy;
}

/**
 * The weaker of two facts (a value computed from both): the fewer confirmed digits (null is not limited), the stronger
 * warn, exact only when both are, `inexact` from either, the smaller `uncDigits` with its own `uncSigma`, and both `why`s.
 * `weaken(x, exactFacts())` is x. Neither argument changes.
 */
export function weaken(a: ValueFacts, b: ValueFacts): ValueFacts {
  const d = a.reliableDigits === null ? b.reliableDigits : b.reliableDigits === null ? a.reliableDigits : Math.min(a.reliableDigits, b.reliableDigits);
  const warn = warnOf(a, b);
  const why = whyOf(a.why, b.why);
  const unc = b.uncDigits !== undefined && (a.uncDigits === undefined || b.uncDigits < a.uncDigits) ? b : a.uncDigits !== undefined || a.uncSigma !== undefined ? a : b;
  return {
    exact: a.exact && b.exact,
    reliableDigits: d,
    ...(warn ? { warn } : {}),
    ...(why ? { why } : {}),
    ...(a.inexact || b.inexact ? { inexact: true as const } : {}),
    ...(unc.uncDigits !== undefined ? { uncDigits: unc.uncDigits } : {}),
    ...(unc.uncSigma !== undefined ? { uncSigma: unc.uncSigma } : {}),
  };
}

/** A list's or matrix's facts: the weakest element's (docs/04 2.1, the non-number row); none: exactFacts(). */
export function forElements(items: readonly ValueFacts[]): ValueFacts {
  return items.reduce<ValueFacts>((f, it) => weaken(f, it), exactFacts());
}

/** Facts a stored name or chip lends to a value that reads it. */
export interface Lent {
  name: string;
  facts: ValueFacts;
}

/** The facts a value inherits from what it read: every lent fact weakens it, and `why.inherited` names the lenders whose
 *  facts can change a mark (a warning, or a count of confirmed digits). Nothing lent: exactFacts(). */
export function inheritFrom(lent: readonly Lent[]): ValueFacts {
  const f = forElements(lent.map((l) => l.facts));
  const names = lent.filter((l) => l.facts.warn !== undefined || l.facts.reliableDigits !== null).map((l) => l.name);
  return names.length ? weaken(f, { ...exactFacts(), why: { inherited: names } }) : f;
}
