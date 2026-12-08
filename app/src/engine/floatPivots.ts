// SPDX-License-Identifier: GPL-3.0-or-later
// G845 (F530, docs/04 2.4 rule 2): the rank of a float matrix counts the pivots its row reduction keeps, and a pivot the
// rounding made is kept at every precision: the reduction of rank(approx([[0.001,0,6],[6.02E22,6,1.05],[0.001+6.02E22,6,7.05]]/10))
// cancels a column from 0.6 to 1E-26, so the last pivot, about 10^(25-P), is the rounding of 0.6 and sits far above patch
// 0071's window (2^(12-prec) of its column), and three precisions agreed on rank 3 (right 2). Such a pivot shrinks with
// the precision (7.6E-16 at 40 digits, 2E-35 at 60); a pivot of the matrix stays. One rule, for every path that decides
// a decision-list function over a float matrix at two precisions (the exact path's decideTwice; G833's float path).
// Synchronous, UI-free; only erasable TypeScript syntax.
import { withDigits, type Giac } from "./numeric.ts";
import { callsOf, isError, topLevelArgs } from "./giacPrint.ts";
import { decisionName } from "./decisionAlias.ts";

/** The product of the kept pivots of a matrix `m` (Giac text): the first nonzero entry of each row of lu's U. */
const pivotProduct = (m: string): string => `product(apply(r->when(size(select(t->t!=0,r))==0,1,select(t->t!=0,r)[0]),lu(${m})[2]))`;

/**
 * Whether every rank call of `expr` (typed Giac text) keeps pivots that hold at both precisions `lo` and `hi`: the
 * product of its argument's kept pivots at `lo` lies within half its size of the product at `hi`. A pivot the rounding
 * made changes by about 10^(lo-hi) between them, a pivot of the matrix by its rounding (approx(hilbert(10))'s product,
 * 2.2E-53, by 10^-36 of itself). An exact matrix gives the same product at both; an argument with
 * no lu (an error, a vector) or with no truth value (a free name) decides nothing here, as before G845. One Giac call
 * per rank call; `restore` is the Digits to leave.
 */
export function floatPivotsHold(giac: Giac, expr: string, lo: number, hi: number, restore: number): boolean {
  for (const c of callsOf(expr, undefined, "typed")) {
    if (decisionName(c.name) !== "rank" || c.close < 0) continue;
    const args = topLevelArgs(expr.slice(c.open + 1, c.close), "typed");
    if (args.length !== 1) continue;
    const w = pivotProduct(args[0]!);
    const run = `Digits:=${lo}:;pasrka:=${w}:;Digits:=${hi}:;pasrkb:=${w}:;[abs(pasrka-pasrkb)<=abs(pasrkb)/2,purge(pasrka,pasrkb)][0]`;
    const out = withDigits(giac, hi, restore, () => giac.eval(run)).trim();
    if (!out.endsWith("true") && !out.endsWith("false")) giac.eval("purge(pasrka,pasrkb)");
    if (!isError(out) && out.endsWith("false")) return false;
  }
  return true;
}
