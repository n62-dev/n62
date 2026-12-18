// SPDX-License-Identifier: GPL-3.0-or-later
// Honest precision on the engine side (docs/04 sections 2.4, 2.5): read a result's value out of Giac, decide how many
// of its digits are confirmed, and whether it is an exact rational. The formatter (format.ts) turns these facts into
// the mark and the digits shown. Synchronous, UI-free; runs next to the engine. Only erasable TypeScript syntax.
//
// Three ways a number is checked:
// - symbolic (rule 2): an exact non-rational value (sqrt(2), Si(1), (1-erf(10/sqrt(2)))/2) is printed by `evalf` at
//   P and at P+20 digits; the digits on which the two agree are confirmed. When fewer than the digits setting agree,
//   one more step (P+20 against P+40) is tried, because a cancellation (UTPN(10)) only needs more working digits.
// - re-evaluated (rule 3): Giac's numeric code returned a float on the exact path (romberg, normald_icdf, BesselJ,
//   fsolve, or evalf typed by the user). The input is run again: with a double (Digits ≤ 14) and with MPFR at P when a
//   function in it is not audited (two different routines), or at P and P+20 when every function is audited.
// - float fallback: the input was evaluated in floating point at W and again at W+20.
// An `evalf(e,n)` typed in the input would pin every evaluation to n digits, so the two would agree on whatever n digits
// give: each evaluation raises it with its own precision (decisions M4-6). A stored variable holding a float carries the
// facts it was stored with (defs.ts); a result computed from it inherits them, and is checked again with the variable
// moved in its last confirmed digit (decisions M4-7).
// G826: the Giac handle, the asked precision, the shapes and the value readers are in numericRead.ts, re-exported here.
import {
  confirmedDigits,
  isZero,
  roundSignificant,
  type ComplexValue,
  type DecimalValue,
  type PrecisionWarn,
} from "./format.ts";
import { decimalFromRational } from "./rational.ts";
import { ICDF_DIGITS, ICDF_FAILED, erfValueText, giacCutsOurs, icdfCalls, icdfPolished } from "./icdf.ts";
import type { GiacValue } from "./bridge.ts";
import { callsOf, functionsIn, isTimeout, splitList } from "./giacPrint.ts";
import { complexReads, complexReplacedIn, complexSafe, forValue, nonReal, purgeReads } from "./complex.ts";
import { canCancel, LEVELS_ABOVE, literalStart, uncheckedPastCap } from "./literalPrec.ts";
import { noiseFreeStores, withoutDoubleNoise, zeroInDouble } from "./rootofNoise.ts";
import { nextToPole } from "./gammaPole.ts";
import {
  atParts,
  confirmedComplex,
  denoised,
  DOUBLE_DIGITS,
  isAudited,
  floatBesideVector,
  literalsAtDigits,
  isDouble,
  numbersAt,
  rationalOf,
  shapeOfValue,
  size,
  splitParts,
  unreadFacts,
  unreadPrecision,
  valueAt,
  valuePrecision,
  withAskedPrecision,
  withDigits,
  zeroUnconfirmed,
  type ElementFacts,
  type Giac,
  type Parts,
  type Shape,
} from "./numericRead.ts";

export {
  askedDigits,
  atParts,
  confirmedComplex,
  DOUBLE_DIGITS,
  doubleFormsIn,
  floatsAtDigits,
  floatsShown,
  hasFloat,
  isAudited,
  isDouble,
  isLiteral,
  MAX_ASKED_DIGITS,
  MAX_ITEMS,
  mapPrecisions,
  numbersAt,
  partValue,
  rationalValue,
  REGROUP_MAX,
  shapeOfValue,
  shortDigits,
  size,
  unauditedIn,
  unreadFacts,
  unreadPrecision,
  valueAt,
  valuePrecision,
  whyOf,
  withAskedPrecision,
  withDigits,
} from "./numericRead.ts";
export type { ElementFacts, Giac, Parts, Shape } from "./numericRead.ts";

/** Digits of an integer literal from which a root beside it makes Giac's symbolic re and im unsafe (G58: acos(120^7.5)
 *  holds sqrt(30) times a 15-digit integer, and its im() did not return in 20 s; with a 4-digit one it takes 66 ms). */
const HEAVY_INT_DIGITS = 13;
const ROOT_POWER = /\^\(\d+\/\d+\)/;
const HEAVY_INT = new RegExp(`(?<![\\w.])\\d{${HEAVY_INT_DIGITS},}(?![\\w.])`);

/** G58: `text` (an exact result) holds a root and an integer of HEAVY_INT_DIGITS or more digits. */
export function heavySplit(text: string): boolean {
  return (callsOf(text, ["sqrt"], "printed").length > 0 || ROOT_POWER.test(text)) && HEAVY_INT.test(text);
}

/** Most working digits an agreement step uses, and the time the steps beyond P+40 may take per result (G23). */
export const MAX_EVAL_DIGITS = 1000;
const EXTRA_BUDGET_MS = 50;
/** G126: the levels past P+20 a value still 0 at every level may take (P+40, P+80). */
const LEADING_ZERO_STEPS = 2;
/** G616 (F425): most working digits a level of a text holding `rootof` may use. Giac evaluates a rootof to at most 307
 *  digits (alg_ext.cc select_root clamps them, with a double eps), so two levels from 307 on hold the same clamped root and
 *  agree on noise around an exact 0 (r[0]+r[1]+r[2] of a cubic's three roots confirmed 40 digits of 4.6E-305); a level
 *  at 306 is still computed as asked (evalf(R^3-3*R+1,306) differs from it at 307, 320, 600). */
export const ROOTOF_DIGITS = 306;

/** G616: `text` (Giac's print) holds a rootof, whose value is clamped past ROOTOF_DIGITS. */
export function holdsRootof(text: string): boolean {
  return callsOf(text, ["rootof"], "printed").length > 0;
}

/** Digits a value's confirmed digits must end before, to look like a rational (endsEarly). */
const ENDS_MARGIN = 10;

/**
 * G103: `x` rounded to its `reliable` confirmed digits ends ENDS_MARGIN digits early (90.000…, 0.125, or 0): it may be
 * a rational Giac can prove. bridge-3's evalf at P+20 can print such a value one unit off in its last place
 * (89.999…9e0 for pi/2/(pi/180), where `evalf(…,60)` printed 90.000…), so its digits are not cut off at P+20 alone.
 */
export function endsEarly(x: DecimalValue, reliable: number): boolean {
  if (isZero(x)) return true;
  if (reliable < 1) return false;
  const d = roundSignificant(x, reliable).digits;
  let k = d.length;
  while (k > 0 && d.charAt(k - 1) === "0") k--;
  return k <= reliable - ENDS_MARGIN;
}

/** An exact element from its numerator and denominator (`big`: either has more than `maxExactDigits` digits). */
function exactElement(re: { v: DecimalValue; p: bigint; q: bigint }, im: { v: DecimalValue; p: bigint; q: bigint }, maxExactDigits: number): ElementFacts {
  const big = [re.p, re.q, im.p, im.q].some((x) => (x < 0n ? -x : x).toString().length > maxExactDigits);
  return { value: { re: re.v, im: im.v }, exact: true, reliableDigits: null, big };
}

/**
 * Facts for every element of the stored exact result `name` (G103, F73: from bridge-3; `v` is the exact run's value,
 * its print `text`): an integer or rational is exact from its num/den, whatever Giac prints (`0xFF` under
 * integer_format(16)); an integer past 2048 digits (`Integer_too_large_for_display`) from its digits at P+20; a list's
 * element that is an integer or rational (by its kind, `exact`) is exact. The others are read in one more call,
 * `value(name, [P, P+20])`, each element's evalf (a boolean has no value, so the list is no number): the symbolic
 * agreement check, P against P+20, then P+20 against P+40. Giac's symbolic re() and im() are asked only for a value
 * that is not real, or whose digits end (it may be a rational re() finds): a part they give as a rational keeps it.
 * G44f1: erf and erfc are read through our MPFR definitions, which run at Digits: the value is evaluated from its text
 * at each precision with Digits set to it. Null when some element is not a number. G126: `underflowAt(k)`, whether
 * element k, 0 at P and P+20, is an underflow (no steps then); without it such an element takes the steps. G358: `start`,
 * the first level where a value infinite at P is finite (novalue.ts finiteLevel), raises the check's start to it.
 * G624f1: `split` false asks no re() and im() (Giac's re() of a rootof draws from its random generator, rootofDecimals.ts).
 */
export function exactFacts(
  giac: Giac,
  name: string,
  shape: Shape,
  digits: number,
  maxExactDigits: number,
  text: string,
  v: GiacValue,
  underflowAt?: (k: number) => boolean,
  start = 0,
  split = true,
): ElementFacts[] | null {
  const P = valuePrecision(digits);
  const n = size(shape);
  const zero = { v: decimalFromRational(0n, 1n, P), p: 0n, q: 1n };
  let known: (ElementFacts | null)[];
  if (shape.kind === "scalar") {
    const whole = v.kind === "integer" || v.kind === "rational" ? rationalOf(v.num !== undefined && v.den !== undefined ? [v.num, v.den] : null, P) : null;
    if (whole) return [exactElement(whole, zero, maxExactDigits)];
    known = [null];
  } else {
    if (!v.exact || v.exact.length !== n) return null;
    known = v.exact.map((nd) => {
      const r = rationalOf(nd, P);
      return r ? exactElement(r, zero, maxExactDigits) : null;
    });
    if (known.every((f) => f !== null)) return known as ElementFacts[];
  }
  // G50: a value holding a function Giac gets wrong on complex arguments is read through our definitions (forValue);
  // `name` (Ans) keeps Giac's own text. G44f1: an erf through ours, at Digits (erfValueText); a non-real argument is
  // Giac's own erf, with the flag set. The others: the exact run asked for its digits already (an input of audited
  // functions), or one call does.
  const safe = complexSafe(text, "printed") === text ? text : forValue(giac, text, "printed");
  const erf = functionsIn(text, "printed").some((f) => f === "erf" || f === "erfc") ? erfValueText(giac, safe, "printed") : safe;
  const src = erf !== safe ? `(${erf})` : safe === text ? name : `(${safe})`;
  const at = (text: string, prec: number): GiacValue =>
    erf !== safe ? withDigits(giac, prec, digits, () => giac.value(text, [prec])) : giac.value(text, [prec]);
  const read = (prec: number): GiacValue => at(src, prec);
  // a double where MPFR digits were asked, in an element that is no number yet (atParts): Giac's evalf of the value
  const whole = (prec: number): GiacValue => at(`evalf(${src},${prec})`, prec);
  if (erf !== safe) giac.eval(`${ICDF_FAILED}:=0`);
  // G141: the check starts at the longest exact integer's digits plus P when they pass P - 20 (literalStart; a number, rational or complex, is no
  // cancellation: G141f1, a pasted E8365 copy). Past MAX_EVAL_DIGITS, or when that start gives no value (the budget), it runs from P (uncheckedPastCap).
  // G616: a rootof's levels past ROOTOF_DIGITS are clamped, so its climb stops below them and a check that needs them is
  const clamp = holdsRootof(text) ? ROOTOF_DIGITS : undefined;
  // unchecked as past the cap (uncheckedPastCap); a raised start needs only its two levels below the clamp, as the steps
  // past it stop there (agreedFacts): G364's near-double root of a cubic, a 245-digit literal, is checked at 285 and 305
  const cap = clamp === undefined ? MAX_EVAL_DIGITS : clamp + LEVELS_ABOVE - 20;
  const found = v.kind === "integer" || v.kind === "rational" || v.kind === "complex" ? { at: P, unchecked: false } : literalStart(text, P, cap, "printed");
  const raisedAt = start > found.at ? { ...found, at: start } : found;
  const lit = clamp !== undefined && raisedAt.at + 20 > clamp ? { at: P, unchecked: true } : raisedAt;
  // G166: past the cap no level holds the literal, so further levels add noise, not digits, and how many the budget
  // (EXTRA_BUDGET_MS) allowed chose the value shown: atan(tan(10^5000)) showed -0.2 on the desktop, 0.5 on a clock 8× fast.
  const from = (start: number, steps = true): ElementFacts[] | null => {
    const P2 = [start, start + 20];
    const first = erf !== safe ? null : src === name && P2.every((d) => v.at?.[String(d)] !== undefined) ? v : giac.value(src, P2);
    return factsFrom(giac, name, v, first, read, whole, known, shape, digits, maxExactDigits, text, start, steps, underflowAt, clamp, split);
  };
  try {
    const raised = lit.at > P ? from(lit.at, !lit.unchecked) : null;
    const unchecked = lit.unchecked || (lit.at > P && !raised);
    const out = (raised ?? from(P, !unchecked))?.map((f) => (unchecked ? uncheckedPastCap(f) : f)) ?? null;
    if (erf === safe || !out) return out;
    return giac.eval(ICDF_FAILED).trim() !== "0" ? out.map((f) => (f.exact ? f : { ...f, warn: "unaudited" as const })) : out;
  } finally {
    if (erf !== safe) giac.eval(`purge(${ICDF_FAILED})`);
  }
}

/** exactFacts past the exact elements: `read` gives the value at a precision, `w` at S and S+20 when one call gave both
 *  (null: read each), `known` the facts so far; S the precision the check starts at (P, or more for a long literal, G141). */
function factsFrom(
  giac: Giac,
  name: string,
  v: GiacValue,
  w: GiacValue | null,
  read: (prec: number) => GiacValue,
  whole: (prec: number) => GiacValue,
  known: (ElementFacts | null)[],
  shape: Shape,
  digits: number,
  maxExactDigits: number,
  text: string,
  S: number,
  steps: boolean,
  underflowAt?: (k: number) => boolean,
  clamp?: number,
  split = true,
): ElementFacts[] | null {
  const P = valuePrecision(digits);
  const n = size(shape);
  const level = (prec: number): Parts[] | null => {
    const at = atParts(w && w.at?.[String(prec)] !== undefined ? w : read(prec), prec, P + 2, n);
    const again = at === "double" ? atParts(whole(prec), prec, P + 2, n) : at;
    return again === "double" ? null : again;
  };
  if (shape.kind === "scalar" && v.kind === "integer") {
    // No num/den: more than 2048 digits. The digits at P+20, cut to P as a rational's are.
    const big = level(P + 20);
    return big ? [{ value: { re: big[0]!.re, im: big[0]!.im }, exact: true, reliableDigits: null, big: true }] : null;
  }
  const A = level(S);
  const B = A && level(S + 20);
  if (!A || !B) return null;
  const real = known.every(
    (f, k) => f !== null || (isZero(A[k]!.im) && isZero(B[k]!.im) && B[k]!.re.sticky && !endsEarly(B[k]!.re, confirmedComplex(A[k]!, B[k]!, S, P))),
  );
  let parts: ReturnType<typeof splitParts> = null;
  // G58: not for a text whose symbolic re and im can loop (heavySplit); its parts are the evalf's. F73: nor for a
  // float, which is never exact (re() prints 595872309788.0 as 595872309788). G60: nor for a value that is 0 at P and
  // P+20 in every element: an exact 0 is provedRational's (simplify) to find, an underflow G84's (DEG
  // exp(cosh(asin(pi))) spent 112 ms in re() and im() once asin(pi) had a value).
  const zero = A.every((a, k) => isZero(a.re) && isZero(a.im) && isZero(B[k]!.re) && isZero(B[k]!.im));
  if (split && !real && !zero && !heavySplit(text) && v.kind !== "float") {
    parts = splitParts(giac, name, n, P);
    if (parts) {
      const split = parts;
      known = known.map((f, k) => {
        if (f) return f;
        const a = split.re[k];
        const b = split.im[k];
        return a && b && (shape.kind === "scalar" || v.kinds?.[k] !== "float") ? exactElement(a, b, maxExactDigits) : null;
      });
      if (known.every((f) => f !== null)) return known as ElementFacts[];
    }
  }
  const exactPart = (k: number, part: "re" | "im"): DecimalValue | undefined => {
    const r = parts?.[part][k];
    return r ? decimalFromRational(r.p, r.q, P + 2) : undefined;
  };
  const kept = (L: Parts[]): Parts[] => L.map((x, k) => ({ ...x, re: exactPart(k, "re") ?? x.re, im: exactPart(k, "im") ?? x.im }));
  const levels = new Map([
    [S, kept(A)],
    [S + 20, kept(B)],
  ]);
  const at = (prec: number): Parts[] | null => {
    const L = levels.get(prec) ?? level(prec);
    return L && kept(L);
  };
  return agreedFacts(known, digits, P, S, at, underflowAt, steps, clamp);
}

/** The facts of the elements not known yet (`facts` null there) from the agreement of their values at S, S+20 and the
 *  further levels (`evalfAt`; none if not `steps`: past the cap, G166), see exactFacts; at most P digits are confirmed.
 *  G616: `clamp`, the precision past which the values are clamped (a rootof, ROOTOF_DIGITS): no level passes it, and an
 *  element whose climb it stops short of `digits` is unchecked as past MAX_EVAL_DIGITS (uncheckedPastCap). */
export function agreedFacts(facts: readonly (ElementFacts | null)[], digits: number, P: number, S: number, evalfAt: (prec: number) => Parts[] | null, underflowAt?: (k: number) => boolean, steps = true, clamp?: number): ElementFacts[] | null {
  const A = evalfAt(S);
  const B = A && evalfAt(S + 20);
  if (!A || !B) return null;
  // Further steps: S+20 against S+40, then the extra precision doubles (S+80, S+160, …, at most MAX_EVAL_DIGITS) while
  // fewer than `digits` agree and the budget lasts; the first agreement stops it (G23). Each level is read once and
  // shared by all elements.
  const levels: ({ re: DecimalValue; im: DecimalValue }[] | null)[] = [A, B];
  const precs = [S, S + 20];
  const t0 = Date.now();
  const more = (i: number): boolean => {
    if (i < levels.length) return levels[i] !== null;
    if (levels[i - 1] === null || !steps) return false;
    const prec = S + 40 * 2 ** (i - 2);
    if (prec > (clamp ?? MAX_EVAL_DIGITS) || (i > 2 && Date.now() - t0 > EXTRA_BUDGET_MS)) return false;
    levels[i] = evalfAt(prec);
    precs[i] = prec;
    return true;
  };
  // G126: zeros before any value confirm nothing (asin(sin(10^70)) = 10^70-n*pi is an exact 0 at P and P+20), so the steps
  // go on, unless it is an underflow, but to P+80 at most (LEADING_ZERO_STEPS: asin(sin(10^100)) shows its value there,
  // a true 0 Giac does not prove costs two calls more); zeros after noise stop them, as two agreeing levels.
  const zero = (x: ComplexValue): boolean => isZero(x.re) && isZero(x.im);
  // An underflow (Home's novalue.ts underflow, `underflowAt`) refuses the result, so no element takes steps then.
  const leadingZero = facts.map((f, k) => !f && zero(A[k]!) && zero(B[k]!));
  const under = underflowAt !== undefined && leadingZero.some((z, k) => z && underflowAt(k));
  return facts.map((f, k) => {
    if (f) return f;
    // G140: a double at P or P + 20 (Giac's evalf of Psi(1+i) is one at any Digits) agrees with itself, so its
    // two precisions confirm nothing: the facts of an unaudited double, as Giac's numeric integration has them.
    if (isDouble(A[k]!, B[k]!) || B[k]!.double) return doubleFacts(A[k]!, B[k]!, { re: A[k]!.re, im: A[k]!.im });
    let leading = leadingZero[k]! && !under;
    let reliable = leadingZero[k] ? (leading ? 0 : digits) : confirmedComplex(A[k]!, B[k]!, S, P);
    let value = denoised(A[k]!, B[k]!, S);
    let at = S + 20;
    let i = 2;
    for (; reliable < digits && !(leading && i >= 2 + LEADING_ZERO_STEPS) && more(i); i++) {
      const next = levels[i];
      if (!next) break;
      leading &&= zero(next[k]!);
      reliable = Math.max(reliable, leading ? 0 : confirmedComplex(levels[i - 1]![k]!, next[k]!, precs[i - 1]!, P));
      value = denoised(levels[i - 1]![k]!, next[k]!, precs[i - 1]!);
      at = precs[i]!;
    }
    // Nothing confirmed and some level 0: noise around a 0 Giac does not prove; the value stays 0, unconfirmed.
    const z = reliable === 0 && !zero(value) ? levels.find((l) => l !== null && zero(l[k]!)) : undefined;
    if (z) value = z[k]!;
    if (zero(value)) reliable = P;
    reliable = Math.min(reliable, A[k]!.short ?? P, B[k]!.short ?? P);
    const out = zeroUnconfirmed({ value: { re: value.re, im: value.im }, exact: false, reliableDigits: reliable, big: false, at });
    // G616: the climb wanted a level past the clamp
    const clamped = clamp !== undefined && reliable < digits && steps && S + 40 * 2 ** (i - 2) > clamp;
    return clamped ? uncheckedPastCap(out) : out;
  });
}

/**
 * G59 (r16 F3): whether Giac's numeric evaluation of the input disagrees with the exact path's value `facts` beyond the
 * digits either confirms. `floatText(at)`: the input with its decimals as floats of `at` digits, evaluated by evalf at
 * the digits the exact value was read at. Two runs of the exact path agree on whatever it computes, and it can rewrite
 * an input into another branch ((sin(3.7)-e)^(0.001*asin(6.02e8)) became (…^(1000*…))^(1/1000)); the numeric route
 * through Giac is a second one. One Giac call; false when that route gives no number of the shape (nothing compared).
 */
export function numericDisagrees(giac: Giac, floatText: (at: number) => string, facts: readonly ElementFacts[], shape: Shape, digits: number): boolean {
  const checked = (f: ElementFacts): boolean => !f.exact && f.reliableDigits !== null && !f.warn && f.at !== undefined;
  if (!facts.some(checked)) return false;
  const at = Math.max(...facts.map((f) => f.at ?? 0));
  const F = withDigits(giac, at, digits, () => valueAt(giac, `evalf(${forValue(giac, floatText(at), "typed")},${at})`, shape, at, at + 2).parts);
  if (!F || F.length !== facts.length) return false;
  return facts.some((f, k) => {
    if (!checked(f)) return false;
    const b = F[k]!;
    // One digit of slack: the two routes round differently in their last place.
    const want = Math.min(f.reliableDigits!, digits, b.short ?? at) - 1;
    const top = Math.max(...[f.value.re, f.value.im].filter((x) => !isZero(x)).map((x) => x.exp));
    return (["re", "im"] as const).some((part) => {
      const x = f.value[part];
      const y = b[part];
      if (isZero(x) && isZero(y)) return false;
      // A part one route gives as 0 and the other as noise far below the value is no disagreement.
      if (isZero(x) || isZero(y)) return (isZero(x) ? y : x).exp > top - want;
      return confirmedDigits(x, y, f.at!, at) < want;
    });
  });
}

/**
 * Re-evaluates `expr` (the user's input, decimals exact, or null when it cannot be run twice) for a result that
 * Giac's numeric code returned as a float on the exact path (docs/04 section 2.4 rule 3). The value chosen is stored
 * in `name` (Ans). `digits` is the Home setting and the Digits Giac is left at. G847 fix round 1: `cut`, a user function
 * hides a polished call (icdfForms.ts): Giac's own cut value is the same at every precision, so its reads confirm no
 * digit of it: ⚠ without a count, as giacCutsOurs below.
 */
export function floatFacts(
  giac: Giac,
  name: string,
  expr: string | null,
  shape: Shape,
  digits: number,
  restoreDigits: number,
  typed?: string,
  cut = false,
): ElementFacts[] | null {
  // SB4: an element that is an exact rational in the stored result keeps its own facts (= or ≈), not the mark of the
  // weakest element. Read before the checks below, which store their values in `name`.
  const exact = shape.kind === "scalar" ? null : exactElements(giac, name, shape, valuePrecision(digits));
  // G50f1: the names the input reads that hold a call Giac gets wrong on complex arguments are read through copies.
  const reads = expr === null ? null : complexReads(giac, expr);
  let facts: ElementFacts[] | null;
  try {
    facts = floatFactsOf(giac, name, expr, reads, shape, digits, restoreDigits);
  } finally {
    if (reads) purgeReads(giac, reads.copies);
  }
  if (facts && expr !== null && unreadPrecision(expr)) facts = unreadFacts(facts);
  // G50f1: an input that runs once (`typed`, expr null) keeps Giac's value, computed without our definitions: a
  // non-real one that rests on a replaced function (typed, or held by a name it reads) is not audited.
  if (facts && expr === null && typed !== undefined) {
    const complexFns = [...new Set([...complexReplacedIn(typed, "typed"), ...complexReads(giac, typed, false).hidden])];
    if (complexFns.length && nonReal(giac, name)) facts = facts.map((f) => ({ ...f, warn: "unaudited" as const, complexFns }));
  }
  if (facts && cut) facts = integratedFacts(facts);
  return facts && exact && exact.length === facts.length ? facts.map((f, k) => exact[k] ?? f) : facts;
}

/** At most `n` digits of `v`, a double's by default (rounded; a shorter value is kept). */
function doubleDigits(v: DecimalValue, n: number = DOUBLE_DIGITS): DecimalValue {
  if (v.digits.length <= n) return v;
  const r = roundSignificant(v, n);
  return { neg: r.neg, digits: r.digits.replace(/0+$/, ""), exp: r.exp, sticky: true };
}

/**
 * G140: the facts of an element read as a double at both precisions (isDouble, or bridge-3's flag): an unaudited
 * double (integratedFacts), unless rule 3 knows how many of the digits Giac printed it confirms (`short`, shortDigits):
 * then ⚠ with that count, at most a double's, the value rounded to it. Giac prints the double of
 * negbinomial_cdf(3,1/3,2.5) as 0.20987654320987, where 17/81 is 0.2098765432098765…: 13 digits, not 14.
 */
function doubleFacts(a: Parts, b: Parts, value: ComplexValue): ElementFacts {
  const short = [a.short, b.short].filter((x): x is number => x !== undefined);
  if (!short.length) return integratedFacts([{ value, exact: false, reliableDigits: null, big: false }])[0]!;
  const n = Math.min(...short, DOUBLE_DIGITS);
  return { value: { re: doubleDigits(value.re, n), im: doubleDigits(value.im, n) }, exact: false, reliableDigits: n, warn: "unaudited", big: false };
}

/**
 * G90 (F65, F67): the facts of a value from Giac's numeric integration (converge.ts integratedNumerically), which is a
 * double at any Digits, so its reads at 14 digits, P and P+20 agree by construction and confirm nothing: ⚠ without a
 * count ("not audited: int"), at most a double's digits. An element that is an exact rational keeps its own facts.
 */
export function integratedFacts(facts: readonly ElementFacts[]): ElementFacts[] {
  return facts.map((f) =>
    f.exact ? f : { ...f, value: { re: doubleDigits(f.value.re), im: doubleDigits(f.value.im) }, reliableDigits: null, warn: "unaudited" as const },
  );
}

/** The facts of each element of the stored list or matrix `name` that is an exact rational; null for the others. */
function exactElements(giac: Giac, name: string, shape: Shape, P: number): (ElementFacts | null)[] | null {
  // G103: Giac's re() and im() through bridge-3, rationals by their kind (F73: a float printed without a point is none)
  const split = splitParts(giac, name, size(shape), P);
  return split && split.re.map((a, k) => {
    const b = split.im[k];
    return a && b ? { value: { re: a.v, im: b.v }, exact: true, reliableDigits: null, big: false } : null;
  });
}

function floatFactsOf(
  giac: Giac,
  name: string,
  expr: string | null,
  reads: { text: string; hidden: string[] } | null,
  shape: Shape,
  digits: number,
  restoreDigits: number,
): ElementFacts[] | null {
  const P = valuePrecision(digits);
  // G50: run with the functions Giac gets wrong on complex arguments replaced (forValue), and the names that hold them
  // read through their copies (G50f1, complexReads).
  const run = reads === null ? null : forValue(giac, reads.text, "typed");
  // G783 fix round 1: a read Giac's interrupt stopped (its budget or its clock).
  let stopped = false;
  // `asked`: the precision an evalf(e,n) in the input runs at in this evaluation (M4-6).
  // `text`: what is run (`run`, or G44's polished text).
  const at = (
    d: number,
    slot: string,
    asked: (n: number) => number = (n) => Math.max(n, d),
    text: string | null = run,
  ): Parts[] | null =>
    withDigits(giac, d, restoreDigits, () => {
      const r = valueAt(giac, text === null ? name : `${slot}:=(${withAskedPrecision(text, asked)})`, shape, d, P);
      stopped ||= isTimeout(r.v.text);
      return r.parts;
    });
  // A non-real value that rests on a replaced function not read through our definitions (DEG, complexReads' hidden).
  const hidden = reads !== null && reads.hidden.length > 0 && nonReal(giac, name) ? reads.hidden : [];
  const unaudited = expr === null || !isAudited(expr, "typed") || hidden.length > 0;
  const facts = (v: Parts[], reliable: (k: number) => number, warn?: PrecisionWarn): ElementFacts[] =>
    v.map((value, k) =>
      zeroUnconfirmed({
        value: { re: value.re, im: value.im },
        exact: false,
        reliableDigits: Math.min(reliable(k), P, value.short ?? P),
        big: false,
        ...(warn ? { warn } : {}),
        ...(warn === "unaudited" && hidden.length ? { complexFns: hidden } : {}),
      }),
    );
  if (expr === null) {
    // A stateful input that cannot be run again: the value as printed, one-sided.
    const d = digits <= DOUBLE_DIGITS ? DOUBLE_DIGITS : digits;
    const v = at(d, name);
    return v && facts(v, () => Math.min(digits, d), "unchecked");
  }
  // Rule 2: S against S+20, and S+20 against S+40 when fewer than the digits agree (a cancellation only needs more
  // working digits). Null when S or S+20 could not be evaluated, with the facts of S alone in `once`. G141: S is P, or
  // the longest exact integer's digits plus P (literalStart); past MAX_EVAL_DIGITS the check runs from P (uncheckedPastCap). Not
  // for G44's polish (`lit` P): its Newton steps at S would cost many times more (normald_icdf(10^-300) at 341 digits).
  const agreed = (text: string | null, lit = literalStart(expr, P, MAX_EVAL_DIGITS, "typed")): { facts: ElementFacts[] } | { once: ElementFacts[] } | null => {
    const S = lit.at;
    const A = at(S, "pasm", (n) => Math.max(n, S), text);
    const B = A && at(S + 20, "pasm2", (n) => Math.max(n, S) + 20, text);
    if (A && B) {
      const reliable = B.map((b, k) => Math.min(confirmedComplex(A[k]!, b, S, P), A[k]!.short ?? P));
      if (reliable.some((n) => n < digits)) {
        const C = at(S + 40, "pasm3", (n) => Math.max(n, S) + 40, text);
        if (C) {
          giac.eval(`${name}:=pasm3`);
          return { facts: facts(C, (k) => Math.max(reliable[k]!, confirmedComplex(B[k]!, C[k]!, S + 20, P))).map((f) => (lit.unchecked ? uncheckedPastCap(f) : f)) };
        }
      }
      giac.eval(`${name}:=pasm2`);
      return { facts: facts(B, (k) => reliable[k]!).map((f) => (lit.unchecked ? uncheckedPastCap(f) : f)) };
    }
    if (A) {
      giac.eval(`${name}:=pasm`);
      return { once: facts(A, () => Math.min(digits, DOUBLE_DIGITS), "unchecked") };
    }
    return null;
  };
  // G44 (docs/04 2.3 #2): an inverse distribution function is polished by substituting back (icdf.ts) and counts as
  // audited for this input when every call of it converged at P and at P + 20; else today's unaudited check.
  if (unaudited && run !== null && !hidden.length && icdfCalls(run).length && isAudited(expr, "typed", icdfCalls(run))) {
    const polished = icdfPolished(giac, run);
    giac.eval(`${ICDF_FAILED}:=0`);
    giac.eval(`${ICDF_DIGITS}:=${digits}`);
    const r = agreed(polished, { at: P, unchecked: false });
    const failed = giac.eval(ICDF_FAILED).trim() !== "0";
    giac.eval(`purge(${ICDF_FAILED},${ICDF_DIGITS})`);
    if (r && "facts" in r && !failed) return r.facts;
  }
  if (unaudited) {
    let D = at(DOUBLE_DIGITS, "pasd", () => DOUBLE_DIGITS);
    let M = at(P, "pasm");
    // G783 fix round 1: a read Giac's interrupt stopped (its clock, a host stall under load) is read once more before the
    // other is taken alone (min(digits, 14) below): student_icdf(i,0.5) showed 12 digits of noise. A budget stop stops again.
    if (stopped && !D !== !M) {
      D ??= at(DOUBLE_DIGITS, "pasd", () => DOUBLE_DIGITS);
      M ??= at(P, "pasm");
    }
    const fnWarn: PrecisionWarn = "unaudited";
    // G847: Giac's gamma or beta inverse not polished here (a program, an unaudited function beside it) is cut the same
    // at every precision (0 for gammad_icdf(2,3,10^-13)): the two reads confirm no digit of it, ⚠ without a count
    const counted = (f: ElementFacts[]): ElementFacts[] => (run !== null && giacCutsOurs(run) ? integratedFacts(f) : f);
    // G856: Γ next to a pole is decided by the reads at S and S + 20, which take over `name` and the slot of M
    if (D && nextToPole(expr, D, M, digits, P)) {
      const r = agreed(run);
      if (r && "facts" in r && r.facts.every((f) => !f.warn && f.value.im.digits === "" && (f.reliableDigits ?? 0) >= digits)) return r.facts;
      M &&= at(P, "pasm");
    }
    if (D && M) {
      // G324: a part 0 in the double and not at P is read once more at P + 20; G60's noise is shown as 0 (rootofNoise.ts)
      const B = M.some((m, k) => zeroInDouble(D[k]!, m)) ? at(P + 20, "pasm2") : null;
      const V = M.map((m, k) => withoutDoubleNoise(D[k]!, m, B?.[k] ?? null, P));
      // G324f1: the name holds the value shown, each element without the part zeroed here (one call)
      const index = (k: number): string => (shape.kind === "scalar" ? "" : shape.kind === "list" ? `[${k}]` : `[${Math.floor(k / shape.cols)},${k % shape.cols}]`);
      giac.eval([`${name}:=pasm`, ...noiseFreeStores(name, M, V, index)].join(";"));
      return counted(facts(V, (k) => confirmedComplex(D[k]!, V[k]!, DOUBLE_DIGITS, P), fnWarn));
    }
    if (D) {
      giac.eval(`${name}:=pasd`);
      return counted(facts(D, () => Math.min(digits, DOUBLE_DIGITS), fnWarn));
    }
    if (M) {
      giac.eval(`${name}:=pasm`);
      return counted(facts(M, () => Math.min(digits, DOUBLE_DIGITS), fnWarn));
    }
    return null;
  }
  const r = agreed(run);
  return r === null ? null : "facts" in r ? r.facts : r.once;
}

/** G153: `v` has a number at P and, at P+20 (asked), none. */
const numberLost = (v: GiacValue, P: number): boolean => v.at?.[String(P + 20)] !== undefined && numbersAt(v, P, P + 2, 1) !== null && numbersAt(v, P + 20, P + 2, 1) === null;

/**
 * The double fallback for an exact result that has no MPFR value (docs/04 section 2.3 #5: `BesselJ(1,2)` at 30
 * digits comes back as text): `evalf` of the stored result with a double. Null when that is not a number either
 * (a symbolic result such as `x+1`, or one with a free name at P). On success the double becomes Ans. G153 (F155): `v`, the exact run's value
 * (bridge-3), a number at P and none at P+20: the precision decides whether there is a value at all (a cancellation:
 * ln(ln((10^1003+89999)/(10^1003-89999))/2), -92.9+3.14*i at 40 digits, -infinity at 60), so the double, which cancels
 * more, confirms no digit (it showed ⚠ 14 -70.007865236555+3.1415926535898*i; right -2298.085…).
 */
export function doubleFallback(giac: Giac, name: string, input: string, digits: number, restoreDigits: number, v?: GiacValue): ElementFacts | null {
  // G153: a result with a free name at P is no number, though its double may read one (cos(10^-9)^x: 1.0^x is 1).
  const free = giac.value(`lname(evalf(${name},${valuePrecision(digits)}))`, []);
  if (free.kind === "list" && (free.elements?.length ?? 0) > 0) return null;
  const out = withDigits(giac, DOUBLE_DIGITS, restoreDigits, () => {
    const r = valueAt(giac, `pasd:=evalf(${name})`, { kind: "scalar" }, DOUBLE_DIGITS, DOUBLE_DIGITS);
    return r.v.kind === "float" || r.v.kind === "complex" ? r.parts : null;
  });
  if (!out) return null;
  giac.eval(`${name}:=pasd`);
  return {
    value: out[0]!,
    exact: false,
    reliableDigits: v && numberLost(v, valuePrecision(digits)) ? null : Math.min(digits, DOUBLE_DIGITS),
    warn: isAudited(input, "typed") ? "unchecked" : "unaudited",
    big: false,
  };
}

/**
 * Float fallback (docs/04 section 2.4 rule 2 for the float paths): `expr` in floating point at W and at W+20.
 * The W+20 value becomes Ans. With `expr` null (a stateful input that cannot run twice) only W is used, unchecked.
 * G833 (F522): `holds` gets the text the two runs evaluated (the copies of complexReads still stored) and says whether its
 * decisions hold between W and W + 20 (homeEval passes G845's floatPivotsHold); `undecided` when they do not.
 * G903: the two reads start where the exact path's check does for the exact integers of `sized` (the typed input; `expr` may
 * be rewritten, G576): W, or their digits plus W (literalStart); past MAX_EVAL_DIGITS they stay at W and a text that can cancel
 * them (canCancel) is ⚠ (uncheckedPastCap), as on the exact path: at W digits asinh(acos(2)-2^3628800) leaves half its
 * imaginary part in both reads, which agree on it. A bare power (2^1000000, g576-*) is right at every level.
 */
export function floatPathFacts(
  giac: Giac,
  name: string,
  expr: string,
  once: boolean,
  W: number,
  digits: number,
  holds: (ran: string) => boolean = () => true,
  sized: string = expr,
): { facts: ElementFacts[]; shape: Shape; undecided?: true } | { error: string } {
  // G903: an input that runs once is unchecked at any rate (floatPathFactsOf)
  const start = once ? { at: W, unchecked: false } : literalStart(sized, W, MAX_EVAL_DIGITS, "typed");
  const lit = start.unchecked && !canCancel(sized, "typed") ? { at: W, unchecked: false } : start;
  const S = lit.at;
  // G50f1: the names the input reads that hold a call Giac gets wrong on complex arguments are read through copies.
  const reads = complexReads(giac, expr, !once);
  try {
    // G44f1: erf and erfc through our MPFR definitions (Giac's erf of a float below about 1E-11 is the argument).
    const safe = forValue(giac, reads.text, "typed");
    const value = erfValueText(giac, safe, "typed");
    if (value !== safe) giac.eval(`${ICDF_FAILED}:=0`);
    // G832: a vector literal beside a float (typed, from approx, or from a name in it) holds Giac's doubles at W and W + 20 alike
    // (Giac's arithmetic on a vector of floats and exact entries). G832f1: so both reads take each literal as Giac's floats at their Digits
    // (literalsAtDigits); when that read fails, or the input runs once, the input as it is, and nothing is confirmed.
    const mixed = floatBesideVector(safe);
    const atDigits = mixed && !once ? floatPathFactsOf(giac, name, literalsAtDigits(value), once, S, digits) : null;
    let out: ReturnType<typeof floatPathFacts> = atDigits && !("error" in atDigits) ? atDigits : floatPathFactsOf(giac, name, value, once, S, digits);
    if (!("error" in out) && lit.unchecked) out = { ...out, facts: out.facts.map(uncheckedPastCap) };
    if (!("error" in out) && (unreadPrecision(safe) || (mixed && out !== atDigits))) out = { ...out, facts: unreadFacts(out.facts) };
    if (!("error" in out) && !once && !holds(out === atDigits ? literalsAtDigits(value) : value)) out = { ...out, undecided: true };
    if (value !== safe) {
      // A non-real argument is Giac's own erf (the flag): not audited.
      const failed = giac.eval(ICDF_FAILED).trim() !== "0";
      giac.eval(`purge(${ICDF_FAILED})`);
      if (failed && !("error" in out)) out = { ...out, facts: out.facts.map((f) => ({ ...f, warn: "unaudited" as const })) };
    }
    // A non-real value that rests on a replaced function not read through ours (DEG, a copy refused) is not audited.
    if ("error" in out || !reads.hidden.length || !nonReal(giac, name)) return out;
    const complexFns = reads.hidden;
    return { ...out, facts: out.facts.map((f) => ({ ...f, warn: "unaudited" as const, complexFns })) };
  } finally {
    purgeReads(giac, reads.copies);
  }
}

function floatPathFactsOf(
  giac: Giac,
  name: string,
  safe: string,
  once: boolean,
  W: number,
  digits: number,
): { facts: ElementFacts[]; shape: Shape } | { error: string } {
  // G103: each run stores and reads its value in one call (bridge-3), the parts at its own precision
  const run = (d: number, slot: string): GiacValue =>
    withDigits(giac, d, digits, () => giac.value(`${slot}:=(${withAskedPrecision(safe, (n) => Math.max(n, W) + (d - W))})`, [d]));
  const vA = run(W, once ? name : "pasf");
  const outA = vA.text;
  if (vA.kind === "error") return { error: outA };
  const shape = shapeOfValue(vA);
  if (!shape) return { error: outA };
  const A = numbersAt(vA, W, valuePrecision(digits), size(shape));
  if (!A) return { error: outA };
  if (once) return { facts: A.map((value) => ({ value: { re: value.re, im: value.im }, exact: false, reliableDigits: Math.min(digits, W - 10, value.short ?? W), warn: "unchecked", big: false })), shape };
  const vB = run(W + 20, name);
  const sB = shapeOfValue(vB);
  const B = sB && sB.kind === shape.kind && size(sB) === size(shape) ? numbersAt(vB, W + 20, valuePrecision(digits), size(shape)) : null;
  // G782 fix round 2: a double at W is checked against Giac's own read at the double's precision, as floatFacts' unaudited
  // branch does (doubleChecked; student_icdf(i,0.5) took this path under load and showed 12 digits of noise)
  const D = (): Parts[] | null => readAtDouble(giac, safe, shape, digits);
  if (!B) {
    giac.eval(`${name}:=pasf`);
    return { facts: doubleChecked(A, A.map((value) => ({ value: { re: value.re, im: value.im }, exact: false, reliableDigits: Math.min(digits, W - 10, value.short ?? W), warn: "unchecked", big: false })), D), shape };
  }
  const read = (b: Parts, k: number): ElementFacts => {
    const value = denoised(A[k]!, b, W);
    // G140: a double at W or W + 20 agrees with itself (agreedFacts)
    if (isDouble(A[k]!, b) || b.double) return doubleFacts(A[k]!, b, { re: value.re, im: value.im });
    return zeroUnconfirmed({
      value: { re: value.re, im: value.im },
      exact: false,
      reliableDigits: Math.min(confirmedComplex(A[k]!, b, W, W), valuePrecision(digits), A[k]!.short ?? W, b.short ?? W),
      big: false,
    });
  };
  return { facts: doubleChecked(B, B.map(read), D), shape };
}

/** G782 fix round 2: `text` read at the double's precision (DOUBLE_DIGITS), each element's parts; null when it is no
 *  number of `shape`. */
function readAtDouble(giac: Giac, text: string, shape: Shape, digits: number): Parts[] | null {
  const v = withDigits(giac, DOUBLE_DIGITS, digits, () => giac.value(`pasfd:=(${text})`, [DOUBLE_DIGITS]));
  giac.eval("purge(pasfd)");
  const s = shapeOfValue(v);
  return s && s.kind === shape.kind && size(s) === size(shape) ? numbersAt(v, DOUBLE_DIGITS, DOUBLE_DIGITS + 2, size(shape)) : null;
}

/** G782 fix round 2 (G140): the facts of the elements of `at` (a float path's read at W or above) that are a double: one
 *  that is Giac's own double at the double's precision too (BesselJ, Psi of a complex argument) keeps its facts; one that differs from it
 *  confirms only the digits the two share, as floatFacts' unaudited branch counts them (student_icdf(i,0.5) is
 *  -1.8888…E-19 at 14 digits, -1.9042…E-19 at 30, noise from the 10th digit on each call: 2 digits, as the exact path,
 *  not 12 of noise); a difference in the double's last two digits is its own rounding and changes nothing. `atDouble`
 *  is read once, only when an element is a double. */
export function doubleChecked(at: readonly Parts[], facts: ElementFacts[], atDouble: () => Parts[] | null): ElementFacts[] {
  if (!at.some((x) => x.double)) return facts;
  const D = atDouble();
  return facts.map((f, k) => {
    const d = D?.[k];
    if (!d || !at[k]!.double || f.exact) return f;
    const c = confirmedComplex(d, at[k]!, DOUBLE_DIGITS, DOUBLE_DIGITS);
    return c < (f.reliableDigits ?? DOUBLE_DIGITS) && c < DOUBLE_DIGITS - 2 ? { ...f, reliableDigits: c } : f;
  });
}

/**
 * Decisions M4-7: the digits of each element of a result that survive the uncertainty of the stored variables it was
 * computed from. `expr` (decimals exact) is evaluated again at P with every variable in `moved` set to X·(1+10^-n), n
 * its confirmed digits, and compared with `values` (the result as computed). The variables are set back afterwards (a
 * Cancel in between restarts the engine, which replays them from the definitions log). Null when the second
 * evaluation gives no number of the same shape.
 */
export function perturbedDigits(
  giac: Giac,
  expr: string,
  shape: Shape,
  values: readonly ComplexValue[],
  moved: readonly { name: string; n: number }[],
  digits: number,
  restoreDigits: number,
): number[] | null {
  const P = valuePrecision(digits);
  return withDigits(giac, P, restoreDigits, () => {
    moved.forEach((m, k) => giac.eval(`pasq${k}:=${m.name}`));
    try {
      for (const m of moved) giac.eval(`${m.name}:=${m.name}*(1+10^(-${Math.max(0, Math.trunc(m.n))}))`);
      const v = valueAt(giac, `paspt:=(${expr})`, shape, P, P).parts;
      if (!v || v.length !== values.length) return null;
      return v.map((pv, k) => confirmedComplex(pv, values[k]!, P, P));
    } finally {
      moved.forEach((m, k) => {
        giac.eval(`${m.name}:=pasq${k}`);
        giac.eval(`purge(pasq${k})`);
      });
    }
  });
}

/** Our formatted number text (`-1.5E-7`, `1-2*i`, `[a,b]`, `[[a,b],[c,d]]`) as LaTeX for the CAS view. */
export function numberLatex(text: string): string {
  const num = (x: string): string =>
    x
      .replace(/(\d(?:\.\d+)?)E([+-]?\d+)/g, "$1\\times10^{$2}")
      .replace(/\*i\b/g, "\\mathrm{i}")
      .replace(/(^|[+-])i\b/g, "$1\\mathrm{i}");
  const els = splitList(text);
  if (!els) return num(text);
  const rows = els.map(splitList);
  if (els.length > 0 && rows.every((r) => r !== null)) {
    return `\\begin{bmatrix}${rows.map((r) => r!.map(numberLatex).join("&")).join("\\\\")}\\end{bmatrix}`;
  }
  return `\\left[${els.map(numberLatex).join(",")}\\right]`;
}
