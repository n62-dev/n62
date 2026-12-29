// SPDX-License-Identifier: GPL-3.0-or-later
// The shown form of a result that is not one checked number (CAS view, Home's symbolic text): Giac's `regroup`, and for a
// constant Giac's `normal`, each kept only when it reads better and, for a constant, has the same value. Moved out of
// homeEval.ts (G575), which re-exports it. Synchronous, UI-free; runs next to the engine. Only erasable TypeScript syntax.
import type { GiacValue } from "./bridge.ts";
import { confirmedDigits, isZero, type ComplexValue } from "./format.ts";
import { closing, isError, names, namesIn, numbers, unbracket, walk, wholeCall } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { hasFloat, isAudited, numbersAt, REGROUP_MAX, type Giac } from "./numericRead.ts";

/** The numeric literals of a printed text (G575f1 fix round 2: its form, the text the user reads, never a value), each
 *  whole as written (`1.5e8`), read by giacPrint.ts's number reader; strings skipped. */
function literalsOf(text: string): string[] {
  return [...numbers(text, "printed")].map((n) => text.slice(n.at, n.end));
}

/** The numeric literals of a printed text, sorted: the same for a pure reordering, other ones after a reduction. */
function numbersOf(text: string): string {
  return literalsOf(text).sort().join(",");
}

/** The digits of a printed text's numeric literals, all told: 4*pi/8 and 1/2*pi have 2, 16*pi/8 has 3 and 2*pi 1. */
function digitsOf(text: string): number {
  return literalsOf(text).join("").replaceAll(".", "").length;
}

/** Past the 15 digits a double holds, a literal is a long integer of the input, never a coefficient a reduction cancels. */
const LONG = 15;

/** The literals of a printed text longer than LONG digits, sorted. */
function longOf(text: string): string {
  return literalsOf(text).filter((d) => d.length > LONG).sort().join(",");
}

/** G575f1 fix round 2: whether regroup's `out` is a reduction of `text`: other numbers, no more digits in all, its long
 *  literals as they were and no `*1/` factor `text` lacked. regroup also expands: 200…0*sqrt(2)/(2*sqrt(…)) (36 digits,
 *  asin(sqrt(-2)-10^35)) became 400…0*sqrt(2)*1/2/sqrt(…), acos(sqrt(-2)-10^35)'s 2*sqrt(…)+199…94 (68 digits) became
 *  2*(sqrt(…)+99…97), and DEG 3+exp(1.5e8)/asin(3) gained i*1/180*pi*…; such a text stays. */
function isReduction(text: string, out: string): boolean {
  if (out.length > text.length || numbersOf(out) === numbersOf(text) || digitsOf(out) > digitsOf(text)) return false;
  return longOf(out) === longOf(text) && (text.includes("*1/") || !out.includes("*1/"));
}

/** Whether a printed text divides by something holding i (the imaginary unit, a name of its own: not pi's or asinh's): the
 *  divisor after a "/" (outside strings) is a bracketed group, or a name with its call's brackets. 3/(2-4*i) does,
 *  (3+6*i)/10 not. Read with giacPrint.ts's walk, names and closing (P20). */
function iBelow(text: string): boolean {
  return walk(text, 0, (k, _d, ch) => ch === "/" && namesIn(divisorOf(text.slice(k + 1).trimStart()), "printed").includes("i"), "printed") >= 0;
}

/** The divisor `rest` (the text after a "/") starts with: its bracketed group, or its name with that call's brackets;
 *  "" when it starts with neither (a number). */
function divisorOf(rest: string): string {
  if (rest.startsWith("(")) return group(rest, 0);
  const n = names(rest, "printed").next().value;
  if (n === undefined || n.at !== 0) return "";
  return n.call ? group(rest, n.open) : n.name;
}

/** `rest` up to the bracket that closes the one at `open` (all of it when that bracket does not close). */
function group(rest: string, open: number): string {
  const close = closing(rest, open, "printed");
  return close < 0 ? rest : rest.slice(0, close + 1);
}

/** Whether normal's text `t` writes a form the shown text had not (G575: kept only when it reads better): a power of
 *  exp(1) (normal writes e^k as one, so exp(2)*exp(1) became exp(1)^3, drawn (e¹)³), or i in a divisor (G575f1 fix round
 *  2: normal took (3+6*i)/10 to 3/(2-4*i), a reciprocal for a plain complex number). */
function newForm(shown: string, t: string): boolean {
  return (t.includes("exp(1)^") && !shown.includes("exp(1)^")) || (iBelow(t) && !iBelow(shown));
}

/** G575: the step budget (patch 0004) of the constant's reads and normal, a form only: normal of a nested radical in DEG,
 *  sqrt(sqrt(asin(12)/pasdeg)), did not return in a minute, and the CAS view's own clock is 600 s. The reductions the
 *  golden rows pin take under 20,000 (1/12*pi+sqrt(3)/8 with its integrate); Home's whole budget is 518,000 (≈300 ms). */
export const NORMAL_STEPS = 50_000;

/** G575f1: the `ckbudget` command of a step budget, the one way it is set and put back: Home's `budgetSteps` as a whole
 *  number of at least 1 (homeSetupCommands), null for none (`ckbudget 0`: the CAS view, Solve). */
export function budgetCommand(steps: number | null): string {
  return `ckbudget ${steps === null ? 0 : Math.max(1, Math.trunc(steps))}`;
}

/** G575f1 fix round 1: the two precisions (bridge-3's `at`) a constant's value is read at, and the digits of each two
 *  reads must share (P less SLACK): a rewrite that moves a branch (ln(z^2) → 2*ln(z) off by 2πi) differs in its leading
 *  digits, two forms of one number differ in rounding only. */
const VALUE_DIGITS = [30, 50] as const;
const SLACK = 10;

/** Huge integers print as this; their size is not in the text, so no angle of one can be sized (hugeAngle.ts). */
const TOO_LARGE = "Integer_too_large_for_display";

/** Whether `a` and `b` (read at `P` digits) are one number to P - SLACK digits of the larger part: a part 0 in one and
 *  far below the value in the other (an evalf's rounding noise) agrees. */
function agree(a: ComplexValue, b: ComplexValue, P: number): boolean {
  const want = P - SLACK;
  const top = Math.max(...[a.re, a.im, b.re, b.im].filter((x) => !isZero(x)).map((x) => x.exp));
  return (["re", "im"] as const).every((k) => {
    const x = a[k];
    const y = b[k];
    if (isZero(x) && isZero(y)) return true;
    const small = (z: typeof x): boolean => isZero(z) || z.exp <= top - want;
    if (small(x) && small(y)) return true;
    return !isZero(x) && !isZero(y) && confirmedDigits(x, y, P, P) >= want;
  });
}

/** A value's reads at VALUE_DIGITS when it is one number (no shape: no list, matrix; a number at both: no free name, no
 *  test) and the two reads agree; null otherwise, an undef or an error (an interrupt) included. Read through the bridge
 *  (P20, G575f1), never from Giac's print. */
function constantReads(v: GiacValue): ComplexValue[] | null {
  if (v.shape !== undefined || v.kind === "undef" || v.kind === "error") return null;
  const reads = VALUE_DIGITS.map((P) => numbersAt(v, P, P, 1)?.[0] ?? null);
  if (reads.some((r) => r === null)) return null;
  const r = reads as ComplexValue[];
  return agree(r[0]!, r[1]!, VALUE_DIGITS[0]) ? r : null;
}

/** Whether `v` is a constant whose reads agree with `old`'s at each precision (G575f1: a rewrite never changes the value). */
function sameValue(old: readonly ComplexValue[], v: GiacValue): boolean {
  const r = constantReads(v);
  return r !== null && VALUE_DIGITS.every((P, i) => agree(old[i]!, r[i]!, P));
}

/** Whether the constant path may read values of `texts` at all: no float (its digits are the view's), only audited
 *  functions (names.ts AUDITED_FUNCTIONS: elementary, MPFR's quick evalf; an unevaluated integrate(…,x,2,5) has no free
 *  name either and its evalf integrated numerically, after which asinh(-2) stayed unevaluated), no huge integer and no
 *  angle past the cap at the highest read (hugeAngle.ts): MPFR's reduction in the evalf is deaf to the step budget,
 *  abs(cos(exp(3628800)*pasdeg)) in DEG took 7.8 s (G815's test), and tan(Integer_too_large_for_display/20*pi) cannot
 *  be sized from its print (G575f1 fix round 1: approx(tan(3^factorial(10)))-2 in DEG ran past the audit's 10 s). */
function readable(giac: Giac, texts: readonly string[]): boolean {
  const P = VALUE_DIGITS[VALUE_DIGITS.length - 1]!;
  return texts.every((t) => !t.includes(TOO_LARGE) && !hasFloat(t) && isAudited(t, "printed") && !angleTooBig(giac, t, P, "printed"));
}

/** G933 (F682): the typed input (the right side of a store) is one `ifactor(…)` call, so its printed answer is the
 *  factorisation asked for and is not regrouped: regroup and normal multiply 2^3*3^2*5 back to 360. The input decides, not
 *  the print: Giac leaves a stored product unmultiplied, so a*2 (a:=ifactor(360)) prints 2^3*3^2*5*2 and must give 720. */
export function asksFactors(typed: string): boolean {
  return wholeCall(unbracket(typed, "typed"), "ifactor", "typed") !== null;
}

/**
 * `regroup` on the stored answer `name` (x*x -> x^2), kept when it merges equal factors (fewer "*" than `text`), or when
 * it is a reduction (isReduction: no longer, other numbers, no more digits, long ones kept; G575: 4*pi/8 -> 1/2*pi,
 * sqrt(pi)/2*sqrt(pi)/2 -> 1/4*pi).
 * Otherwise regroup would just reorder (factor's (x-1)*(x+1) -> (x+1)*(x-1): the same numbers) or rewrite longer
 * (1/2/(1+(x/2)^2) -> 1/2/((1/2*x)^2+1)), and `text` and the stored answer stay as they were. Not on a text over
 * REGROUP_MAX (G58: regroup can run for ever).
 * A constant (G575 rule 2; its value one real or complex number, read through the bridge: constantReads) gets regroup's
 * text, merged or reduced, only with the same value at both VALUE_DIGITS (G575f1 fix round 1: regroup took
 * (ln(-sqrt(3)-2)^3)^(1/3) to ln(-sqrt(3)-2), another cube root, and ln(sin(10^70*pasdeg)^2) to 2*ln(…), off by 2πi), then
 * `normal`'s text when that is strictly shorter (2*sqrt(3)+3*sqrt(3) → 5*sqrt(3)) and has the same value too; the stored
 * answer gets each kept form. Never for a longer rewrite (normal((sqrt(6)-sqrt(2))/4) is 2*sqrt(6)/8-2*sqrt(2)/8), a list
 * (normal can give undef), a ≠ test of constants (normal decides it: true), nor a form the text had not (newForm: a
 * power of exp(1), i in a divisor). The reads and normal run under
 * NORMAL_STEPS; `budget` is the caller's step budget, put back after through budgetCommand (null in CAS, Home's
 * budgetSteps in Home). A text the constant path may not read (readable) or no constant keeps the merge rule alone.
 * A text holding `==` is an equality test the rule left as typed (input/emit.ts equalityTest): regroup evaluates it as
 * Giac's structural `==`, so `cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)==1/2` (true) became 0 and `x*x==x^2` became 1 (F35,
 * R18f3). It is left alone. (`<>` comes back from regroup untouched, probe 2026-10-15.)
 */
export function regrouped(giac: Giac, name: string, text: string, budget: number | null = null): string {
  if (text.includes("==") || text.length > REGROUP_MAX) return text;
  const out = giac.eval(`regroup(${name})`);
  const valid = !isError(out) && out !== "undef";
  const merged = valid && out.split("*").length < text.split("*").length;
  const reduced = valid && isReduction(text, out);
  if (!readable(giac, valid ? [text, out] : [text])) return mergedOnly(giac, name, text, out, merged);
  let shown: string | null = null;
  giac.eval(`ckbudget ${NORMAL_STEPS}`);
  try {
    const old = constantReads(giac.value(name, VALUE_DIGITS));
    if (old !== null) shown = constant(giac, name, text, out, merged || reduced, old);
  } finally {
    giac.eval(budgetCommand(budget));
  }
  return shown ?? mergedOnly(giac, name, text, out, merged);
}

/** A constant's shown form (regrouped): regroup's `out` when `rewritten` (merged or reduced) and of the same value, then
 *  normal's when shorter and of the same value; each kept form stored in `name`. */
function constant(giac: Giac, name: string, text: string, out: string, rewritten: boolean, old: readonly ComplexValue[]): string {
  let shown = text;
  if (rewritten && sameValue(old, giac.value(out, VALUE_DIGITS))) {
    giac.eval(`${name}:=regroup(${name})`);
    shown = out;
  }
  const n = giac.value(`normal(${name})`, VALUE_DIGITS);
  const t = n.text;
  if (n.cut || t.length >= shown.length || newForm(shown, t) || !sameValue(old, n)) return shown;
  giac.eval(`${name}:=normal(${name})`);
  return t;
}

/** Phase-1's rule for a text that is no constant or that the constant path may not read: regroup's text when it merges
 *  equal factors, stored in `name`. */
function mergedOnly(giac: Giac, name: string, text: string, out: string, merged: boolean): string {
  if (!merged) return text;
  giac.eval(`${name}:=regroup(${name})`);
  return out;
}
