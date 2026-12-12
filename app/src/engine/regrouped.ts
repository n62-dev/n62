// SPDX-License-Identifier: GPL-3.0-or-later
// The shown form of a result that is not one checked number (CAS view, Home's symbolic text): Giac's `regroup`, and for a
// constant Giac's `normal`, each kept only when it reads better. Moved out of homeEval.ts (G575), which re-exports it.
// Synchronous, UI-free; runs next to the engine. Only erasable TypeScript syntax.
import type { GiacValue } from "./bridge.ts";
import { isError } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { DOUBLE_DIGITS, hasFloat, isAudited, numbersAt, REGROUP_MAX, type Giac } from "./numericRead.ts";

/** The numeric literals of a printed text, sorted: the same for a pure reordering, other ones after a reduction. */
function numbersOf(text: string): string {
  return (text.match(/\d+(\.\d+)?/g) ?? []).sort().join(",");
}

/** G575: the step budget (patch 0004) of rule 2's evalf and normal, a form only: normal of a nested radical in DEG,
 *  sqrt(sqrt(asin(12)/pasdeg)), did not return in a minute, and the CAS view's own clock is 600 s. The reductions the
 *  golden rows pin take under 20,000 (1/12*pi+sqrt(3)/8 with its integrate); Home's whole budget is 518,000 (≈300 ms). */
export const NORMAL_STEPS = 50_000;

/** G575f1: the `ckbudget` command of a step budget, the one way it is set and put back: Home's `budgetSteps` as a whole
 *  number of at least 1 (homeSetupCommands), null for none (`ckbudget 0`: the CAS view, Solve). */
export function budgetCommand(steps: number | null): string {
  return `ckbudget ${steps === null ? 0 : Math.max(1, Math.trunc(steps))}`;
}

/** The digits rule 2 reads a value at (bridge-3's `at`), a double's: whether it is one number, not its digits. */
const KIND_DIGITS = 12;

/**
 * G575 rule 2: a constant (its value one real or complex number: no free name, no list, matrix or test) shown as
 * `normal`'s text when that is strictly shorter (2*sqrt(3)+3*sqrt(3) → 5*sqrt(3)); the stored answer `name` gets it too.
 * The kind is the bridge's (P20, G575f1): `name`'s value has no shape and its at[KIND_DIGITS] holds one element that is a
 * number (a free name has none, a test is a boolean with none); normal's answer is read through the bridge too, refused
 * when its kind is undef or an error. Both run under NORMAL_STEPS; `budget` is the caller's step budget, put back after
 * through budgetCommand (null in CAS, Home's budgetSteps in Home). Never for a longer rewrite
 * (normal((sqrt(6)-sqrt(2))/4) is 2*sqrt(6)/8-2*sqrt(2)/8), a list (normal can give undef), a ≠ test of constants
 * (normal decides it: true), nor a float (its digits are the view's).
 * Only for a text of audited functions (names.ts AUDITED_FUNCTIONS: elementary, MPFR's quick evalf): an unevaluated
 * integrate(…,x,2,5) has no free name either, and its evalf integrated numerically; after it asinh(-2) stayed unevaluated.
 * Nor a form with a power of exp(1) the text had not: normal writes e^k as one, so exp(2)*exp(1) became exp(1)^3, drawn (e¹)³.
 * Nor over an angle past the cap (hugeAngle.ts angleTooBig, as casSteps.ts sizes it): MPFR's reduction in the evalf is
 * deaf to the step budget, abs(cos(exp(3628800)*pasdeg)) in DEG took 7.8 s (G815's test, fix round 2).
 */
function collected(giac: Giac, name: string, text: string, budget: number | null): string {
  if (hasFloat(text) || !isAudited(text, "printed") || angleTooBig(giac, text, DOUBLE_DIGITS, "printed")) return text;
  let out: GiacValue | null = null;
  giac.eval(`ckbudget ${NORMAL_STEPS}`);
  try {
    const v = giac.value(name, [KIND_DIGITS]);
    if (v.shape === undefined && numbersAt(v, KIND_DIGITS, KIND_DIGITS, 1)) out = giac.value(`normal(${name})`, []);
  } finally {
    giac.eval(budgetCommand(budget));
  }
  if (!out || out.kind === "undef" || out.kind === "error") return text;
  const t = out.text;
  if (t.length >= text.length || (t.includes("exp(1)^") && !text.includes("exp(1)^"))) return text;
  giac.eval(`${name}:=normal(${name})`);
  return t;
}

/**
 * `regroup` on the stored answer `name` (x*x -> x^2), kept when it merges equal factors (fewer "*" than `text`), or when
 * it is no longer and its numbers differ, a reduction (G575: 4*pi/8 -> 1/2*pi, sqrt(pi)/2*sqrt(pi)/2 -> 1/4*pi).
 * Otherwise regroup would just reorder (factor's (x-1)*(x+1) -> (x+1)*(x-1): the same numbers) or rewrite longer
 * (1/2/(1+(x/2)^2) -> 1/2/((1/2*x)^2+1)), and `text` and the stored answer stay as they were. Then a constant gets
 * `normal`'s shorter form (collected; `budget`: the caller's step budget, null for none, put back after it). Not on a text over REGROUP_MAX (G58: regroup can run for ever).
 * A text holding `==` is an equality test the rule left as typed (input/emit.ts equalityTest): regroup evaluates it as
 * Giac's structural `==`, so `cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)==1/2` (true) became 0 and `x*x==x^2` became 1 (F35,
 * R18f3). It is left alone. (`<>` comes back from regroup untouched, probe 2026-10-15.)
 */
export function regrouped(giac: Giac, name: string, text: string, budget: number | null = null): string {
  if (text.includes("==") || text.length > REGROUP_MAX) return text;
  const out = giac.eval(`regroup(${name})`);
  const merged = out.split("*").length < text.split("*").length;
  const reduced = out.length <= text.length && numbersOf(out) !== numbersOf(text);
  const kept = !isError(out) && out !== "undef" && (merged || reduced);
  if (kept) giac.eval(`${name}:=regroup(${name})`);
  return collected(giac, name, kept ? out : text, budget);
}
