// SPDX-License-Identifier: GPL-3.0-or-later
// G846 (docs/04 2.4, families 3 and 4): a decision over an inverse distribution function (a test, sign, floor or
// comparison) is taken on the polished values (icdf.ts), never on Giac's double or its cut 0 or 1. Giac's value is the
// same at every Digits, so its run at P + 20 agrees with itself on a tie: sign(student_icdf(1,3/4)-1) showed ≈ -1 with 40
// confirmed digits (tan(π/4) = 1, so 0), gammad_icdf(2,3,10^-13)==0 showed true (the value is 1.49071220722E-7). The
// decision is read at P, at P + 20 and with the polished values moved by ±10^(10−P) (ICDF_NUDGE, G835's check); one that
// moves is a tie that check cannot separate, refused as an unproven tie is (decisions.ts onCut). Synchronous, UI-free;
// only erasable TypeScript syntax.
import { decisionCuts } from "./decisions.ts";
import { icdfCalls, icdfPolished, ICDF_DIGITS, ICDF_FAILED, polishedAt, type Polished } from "./icdf.ts";
import { closing, isError, topLevelArgs } from "./giacPrint.ts";
import { isAudited, valuePrecision, withDigits, type Giac } from "./numericRead.ts";
import { EQ_DIFF, EQ_INEXACT_FLAG, EQ_VERDICT, testSides } from "./ourNames.ts";

/** The inverse functions `text` calls that the polish replaces (normal_icdf too): Giac's value of each is a double, or its
 *  cut 0 or 1, at any Digits. */
export const inverseCalls = (text: string): string[] => icdfCalls(text).filter((f) => f.endsWith("_icdf"));

/** The cuts of `expr` (decisions.ts decisionCuts) as one list of integers: the side of 0 of a zero cut, the integer below
 *  of an int cut, the nearest integer of a half cut. Null when there is none. `expr` stores nothing (the callers run an
 *  input that stores once, and decide an assignment's right-hand side). */
function cutList(expr: string): string | null {
  const cuts = decisionCuts(expr);
  if (!cuts.length) return null;
  const one = (q: string, kind: "zero" | "int" | "half"): string =>
    kind === "zero" ? `when((${q})>0,1,when((${q})<0,-1,0))` : kind === "int" ? `floor(${q})` : `floor((${q})+1/2)`;
  return `[${cuts.map((c) => one(c.q, c.kind)).join(",")}]`;
}

/** The runs a polished decision must hold at: P + 20, and P with the polished values moved up and down. */
const AGAINST = (P: number): [number, -1 | 0 | 1][] => [[P + 20, 0], [P, 1], [P, -1]];

/**
 * Whether the decisions of `expr` (its cuts) hold on the polished values of the inverse functions it calls: "holds" when
 * every run of AGAINST gives each cut that is an integer at P the same integer, "tie" when one gives another. A cut with
 * no integer at P (a bound variable: sum(floor(k*student_icdf(1,0.9)),k,1,3)) is not read. Null when `expr` calls none,
 * has no cut read, or a run fails or falls back to Giac's value (the caller's checks stand). One run of the list per
 * precision.
 */
export function icdfDecides(giac: Giac, expr: string, digits: number): "holds" | "tie" | null {
  if (!inverseCalls(expr).length) return null;
  const list = cutList(expr);
  if (!list) return null;
  const read = (p?: number, nudge: -1 | 0 | 1 = 0): Polished | null => {
    const r = polishedAt(giac, list, digits, p, nudge);
    return r.failed || isError(r.print) ? null : r;
  };
  const a = read();
  const at = a ? a.leaves.flatMap((l, k) => (l.kind === "integer" ? [k] : [])) : [];
  if (!a || !at.length) return null;
  for (const [p, nudge] of AGAINST(valuePrecision(digits))) {
    const b = read(p, nudge);
    if (!b || b.leaves.length !== a.leaves.length) return null;
    if (at.some((k) => b.leaves[k]!.text !== a.leaves[k]!.text)) return "tie";
  }
  return "holds";
}

/**
 * The verdict of an input that holds one == or ≠ test (ourNames.ts equalityBlock) over a polished inverse function, its
 * sides audited but for them: its difference (EQ_DIFF) at P, at P + 20 and moved up and down (AGAINST). 1 (not equal)
 * when each agrees with P's to its first digit; 0 (equal) when all four are 0 and the two sides are the same expression
 * (sameSides); "tie" otherwise (student_icdf(1,3/4)==1: ±10^-38 at P, moved by 10^-30). G846f1: four zeros between
 * different sides only bound the difference: normald_icdf(3/10)==normald_icdf(3/10+10^-80) is 0 at every run, 2.876E-80
 * in mpmath. Null when the input is no such test, the polish fails at a run, or its difference is exact (the polish gives
 * an end of the support, as Giac's own run does).
 */
export function icdfTestVerdict(giac: Giac, input: string, digits: number): 0 | 1 | "tie" | null {
  if (input.split(`sto(1,${EQ_INEXACT_FLAG})`).length !== 2 || !inverseCalls(input).length) return null;
  if (!isAudited(testSides(input), "typed", icdfCalls(input))) return null;
  const P = valuePrecision(digits);
  const slots: string[] = [];
  try {
    for (const [p, nudge] of [[P, 0] as [number, 0], ...AGAINST(P)]) {
      giac.eval(`purge(${EQ_INEXACT_FLAG},${EQ_DIFF},${EQ_VERDICT})`);
      const r = polishedAt(giac, input, digits, p, nudge);
      if (r.failed || isError(r.print) || giac.eval(EQ_INEXACT_FLAG).trim() !== "1") return null;
      const slot = `pasdv${slots.length}`;
      slots.push(slot);
      if (isError(giac.eval(`${slot}:=${EQ_DIFF}`))) return null;
    }
    const [d, ...others] = slots;
    const agree = others.map((o) => `abs(${o}-${d})<abs(${d})/2`).join(" and ");
    const zero = slots.map((s) => `${s}==0`).join(" and ");
    const v = withDigits(giac, P + 20, digits, () => giac.eval(`when(${zero},0,when(${agree},1,2))`).trim());
    return v === "0" ? (sameSides(giac, input) ? 0 : "tie") : v === "1" ? 1 : v === "2" ? "tie" : null;
  } finally {
    giac.eval(`purge(${[EQ_INEXACT_FLAG, EQ_DIFF, ...slots].join(",")})`);
  }
}

/** G846f1: whether the two sides of the test in `input` (ourNames.ts testSides) are the same expression as Giac parses
 *  them, unevaluated (spaces and brackets aside): only then do equal polished values prove equality. */
function sameSides(giac: Giac, input: string): boolean {
  const rest = testSides(input);
  const close = closing(`(${rest}`, 0, "typed");
  const sides = close < 0 ? [] : topLevelArgs(rest.slice(0, close - 1), "typed");
  if (sides.length !== 2) return false;
  const [a, b] = sides.map((side) => giac.eval(`string(quote(${side}))`));
  return !isError(a!) && a === b;
}

/** The text of the test `input` with `verdict` (icdfTestVerdict) set: its polished form through `run` (the view's run at
 *  P into its answer), which reads the verdict for its float difference. */
export function polishedTest(giac: Giac, input: string, digits: number, verdict: 0 | 1, run: (e: string) => string): string {
  const polished = icdfPolished(giac, input);
  giac.eval(`${EQ_VERDICT}:=${verdict};${ICDF_FAILED}:=0;${ICDF_DIGITS}:=${digits}`);
  try {
    return run(polished);
  } finally {
    giac.eval(`purge(${EQ_VERDICT},${ICDF_FAILED},${ICDF_DIGITS})`);
  }
}
