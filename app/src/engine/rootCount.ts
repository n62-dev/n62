// SPDX-License-Identifier: GPL-3.0-or-later
// G527 (HUNT-2's rule C, arch review 2026-11-10): a polynomial equation shows as many real solutions as it has, or none.
// For `solve(eq,x)` (the whole input) with eq a polynomial in x of degree 1 to 30 with rational coefficients and no
// assumption on x, the real elements of the answer must be at least `nops(realroot(p))`, Giac's exact count of the
// distinct real roots of p = lhs − rhs; fewer is refused (`rootsLost`), never the shorter list. One Giac call.
// Giac's solve dropped a real root whose imaginary part was rounding noise (HUNT-2 section 3; G405 fixed the cause in
// patch 0050, this is the net). Not checked, the rule says nothing: a float coefficient (`x^2-2.5`), a free parameter,
// a non-polynomial, a rational function (is_polynomial is false), the `x=a..b` form, an inequality or a system.
import { isError, isName, splitList, topLevelOps, wholeCall } from "./giacPrint.ts";
import type { Giac } from "./numeric.ts";

/** Above this degree realroot is not asked (its cost grows; the rule's scope, G527). */
export const ROOT_COUNT_MAX_DEGREE = 30;

const RELATIONS = ["==", "<=", ">=", "!=", "<>", ":=", "=>", "=", "<", ">"];
const LOGIC: ReadonlySet<string> = new Set(["and", "or", "not", "xor"]);

/** The equation and the unknown of `input` when all of it is `solve(eq,x)` with x a name and eq one `=` or none at its
 *  top level (an expression is read as expr = 0); null otherwise. */
export function solveOf(input: string): { eq: string; v: string } | null {
  const args = wholeCall(input, "solve", "typed");
  if (args?.length !== 2 || !isName(args[1]!, true)) return null;
  const eq = args[0]!;
  if (eq.startsWith("[") || eq.startsWith("{")) return null;
  const ops = topLevelOps(eq, RELATIONS, LOGIC);
  if (ops.length > 1 || (ops.length === 1 && ops[0]!.op !== "=")) return null;
  return { eq, v: args[1]! };
}

/** p = lhs − rhs of `eq` as typed (not normal'ed). */
function difference(eq: string): string {
  const at = topLevelOps(eq, RELATIONS, LOGIC)[0]?.at;
  return at === undefined ? `(${eq})` : `(${eq.slice(0, at)})-(${eq.slice(at + 1)})`;
}

/** The one Giac call: [no assumption on v, is_polynomial, no free name in the coefficients, the count of coefficients
 *  neither DOM_INT nor DOM_RAT, degree, nops(realroot(p)), the real elements of `answer`]; realroot is asked only inside
 *  the rule's scope (-1 outside). An element is real when its float at 30 digits has |im| ≤ 10^-20·(1 + m), m the
 *  largest modulus of the answer's floats: Giac's symbolic im() of a rootof draws from its random generator (G624f1,
 *  rootofDecimals.ts), and the float of a real rootof carries rounding noise in im at high Digits (HUNT-2 section 3),
 *  which scales with the largest root of its minimal polynomial, not with the element (fix round 2). The bound can only
 *  raise the count shown: it may miss a lost root, and refuses a right answer only when that noise passes it. */
export function rootCountCall(eq: string, v: string, answer: string): string {
  const p = difference(eq);
  const scoped = `pasrq_->[about(${v})==${v},is_polynomial(pasrq_,${v}),lname(coeff(pasrq_,${v}))==[],` +
    `size(select(pasrt_->type(pasrt_)!=DOM_INT and type(pasrt_)!=DOM_RAT,coeff(pasrq_,${v}))),degree(pasrq_,${v})]`;
  return `(pasrf_->[op(pasrf_),when(pasrf_[0] and pasrf_[1] and pasrf_[2] and pasrf_[3]==0 and pasrf_[4]>=1 and pasrf_[4]<=${ROOT_COUNT_MAX_DEGREE},` +
    `nops(realroot(${p})),-1),(pasra_->(pasrm_->size(select(pasrv_->abs(im(pasrv_))<=pasrm_,pasra_)))` +
    `(10^-20*(1+max(append(map(pasra_,pasrw_->abs(pasrw_)),0)))))(evalf(${answer},30))])((${scoped})(${p}))`;
}

/** How Giac prints the call's three tests. */
const FLAGS: ReadonlySet<string> = new Set(["true", "false", "1", "0"]);

/** The rule on the call's answer: inside its scope, fewer real elements than real roots. */
export function rootsLostIn(out: string): boolean {
  const parts = splitList(out);
  if (parts?.length !== 7) return false;
  const flags = parts.slice(0, 3);
  const counts = parts.slice(3).map((t) => (t === "" ? NaN : Number(t)));
  if (!flags.every((t) => FLAGS.has(t)) || !counts.every(Number.isInteger)) return false;
  const [free, poly, plain] = flags.map((t) => t === "true" || t === "1") as [boolean, boolean, boolean];
  const [inexact, degree, roots, shown] = counts as [number, number, number, number];
  if (!free || !poly || !plain || inexact !== 0 || degree < 1 || degree > ROOT_COUNT_MAX_DEGREE || roots < 0) return false;
  return shown < roots;
}

/** G527: `answer` (a Giac slot holding the solve's answer) shows fewer real solutions than `eq` has in `v`. */
export function rootsLost(giac: Giac, eq: string, v: string, answer: string): boolean {
  const out = giac.eval(rootCountCall(eq, v, answer));
  return !isError(out) && rootsLostIn(out);
}

/** The rule on a whole input (Home's body, CAS's input): false when it is no `solve(eq,x)`. */
export function solveLostRoots(giac: Giac, input: string, answer: string): boolean {
  const s = solveOf(input);
  return s !== null && rootsLost(giac, s.eq, s.v, answer);
}
