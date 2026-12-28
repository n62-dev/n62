// SPDX-License-Identifier: GPL-3.0-or-later
// Exact-first Home evaluation (spike step 5, Q3).
//
// 1. Decimal literals become exact rationals (`0.1` → `(1/10)`), so `1-0.9-0.1` is exactly 0.
// 2. Giac evaluates exactly, under Giac's own interrupt after `budgetSteps` of its checks (`ckbudget`, patch 0004, G82).
// 3. The value becomes a DecimalValue (format.ts) and is shown in STD at `digits`: exact rationals with BigInt
//    arithmetic, everything else from `evalf` at P = max(40, digits+10) digits, confirmed by a second evaluation
//    (numeric.ts, docs/04 section 2.4). Only confirmed digits are shown; the facts for the mark go with the result.
//    Rounding is half away from zero.
// Guards: timeout → re-evaluate in floating point at W = max(workDigits, digits+10) and at W+20, and round.
// Result over `maxExactDigits` digits → shown from the exact value, but Ans keeps a float so the
// blow-up doesn't propagate (`guardMode: "reeval-float"` re-evaluates in float instead, as a comparison).
//
// Runs synchronously next to the engine (inside the Giac worker, or in Node for tests). Only
// erasable TypeScript syntax, so Node runs this file directly.
import { noValueOf, type GiacValue } from "./bridge.ts";
import { errorRefusal, floatBounds, invertRefusal, listForScalar, refusalOf, giacPair, hasDefiniteIntegral, hasNestedIntegral, integratedNumerically, singularCheck, unplacedSingularities, type Refusal } from "./converge.ts";
import { enEngine } from "../i18n/enEngine.ts";
import { approxRange, elementAt, floatNoValue, lostFloat, lostNumber, mayBeNumbers, powerPastRange, throughInfinity, underflow, zeroElements } from "./novalue.ts";
import { climbedFacts, doubleElements } from "./doubleElements.ts";
import { giacCutsOurs, giacRefusesOurs, icdfAnswer, icdfCalls } from "./icdf.ts";
import { icdfDecides, icdfTestVerdict, polishedTest } from "./icdfDecide.ts";
import { icdfForms } from "./icdfForms.ts";
import { indexRefusal } from "./listIndex.ts";
import { NO_BODIES, nonSquarePower, shapeRefusal, type Bodies } from "./nonsquare.ts";
import { POLY_AT, POLY_AT_ANY_DEPTH, unaskedExtension, unaskedPoly } from "./polyvec.ts";
import { listAsArguments } from "./listargs.ts";
import { backInDegrees, needsDegrees } from "./degrees.ts";
import { floatBasePowers, principalPowers } from "./powers.ts";
import { dropAngleFactor, hasAngleFactor } from "./angles.ts";
import { decimalFromString, formatConfirmed, isZero, ZERO_VALUE, type PrecisionFacts, type PrecisionWarn, type PrecisionWhy } from "./format.ts";
import { askedDigits, DOUBLE_DIGITS, exactFacts, floatFacts, floatPathFacts, integratedFacts, hasFloat, isAudited, doubleFormsIn, unauditedIn, numericDisagrees, floatsShown, heavySplit, shapeOfValue, valuePrecision, whyOf, withDigits, type ElementFacts, type Giac, type Shape } from "./numeric.ts";
import { notBuiltin } from "./names.ts";
import { bracesOf, functionsIn, holdsMatrixType, isError, isTimeout, LIST_TYPE, replaceLiteral, tooLargeToPrint, unquote, whenCalls, wordsOf } from "./giacPrint.ts";
import { exactRational, rewriteDecimals, toExactLiterals } from "./exactLiterals.ts";
import { PLAIN_AT, PLAIN_AT_ANY_DEPTH, plainRows, soleMatrixLatex } from "./matrixType.ts";
import { decidedCases } from "./storedCases.ts";
import { homeSequence, NO_LOGGED_NAMES, type LoggedNames } from "./sequences.ts";
import { complexSafe, readsReplaced } from "./complex.ts";
import { floatPivotsHold } from "./floatPivots.ts";
import { decidedAtDouble, decideTwice, type Decision, decidingStored, contradictedFloats, floatsBesideName, nonRealArg, pastCapFloats, restsOnDecision, unprovedRefuses } from "./decisions.ts";
import { PLAIN_FORM, type InputForm } from "./stores.ts";
import { ESERIES_CUT } from "./eseries.ts";
import { STATS_DEFINITIONS } from "./stats.ts";
import { WORD_DEFINITIONS } from "./wordOps.ts";
import { defaultHomeSettings } from "./homeDefaults.ts";
import { EQ_DIFF, EQ_INEXACT_FLAG, EQ_VERDICT, testSides } from "./ourNames.ts";
import { countFacts } from "./counts.ts";
import { solveLostRoots } from "./rootCount.ts";
import { decidesOnHugeAngle, hugeAnswer, NO_DIGIT, reachesHugeAngle, withoutHugeFloats } from "./hugeAngle.ts";
import { assumeAnswer } from "./assumeWords.ts";
import { budgetCommand, regrouped } from "./regrouped.ts";
import { zeroIntegral } from "./zeroIntegral.ts";
import { build, provedByNormal, provedRational, undecidedResult, type Built, type HomePath, type HomeResult } from "./homeResult.ts";
import { failedFacts, unaudited } from "./trust.ts";

export type { Giac };

export interface HomeSettings {
  /** Significant digits shown (CLAUDE.md: 12). */
  digits: number;
  angle: "rad" | "deg";
  /** G82 (A20): the exact evaluation budget, in Giac's interrupt checks (`ckbudget`, patch 0004): Giac interrupts
   *  itself after this many, so the path that computes a result does not depend on the speed of the device. The
   *  default equals today's 300 ms on the desktop (tools/probes/step-budget.ts). Every Giac call in Home gets it. */
  budgetSteps: number;
  /** Numerator/denominator size above which the result stops being carried exactly. */
  maxExactDigits: number;
  /** Working precision of the float fallback (at least digits+10 is used, docs/04 section 2.5). */
  workDigits: number;
  guardMode: "round-exact" | "reeval-float";
  /** Exact integer powers b^n with |n·ln b| above this fail at once ("Exponent overflow") and go to
   *  the float path. The host applies it with the engine's giac_set_pow_limit(); Giac's default is 1e8.
   *  1e5 ≈ results up to ~43,000 digits. */
  powLimit: number;
  /** R194: the word size and sign of the short forms of the word ops (wordOps.ts); absent: 64 bits, unsigned. */
  word?: number | undefined;
  signed?: boolean | undefined;
}

/** G82: Giac's clock in Home, a safety net behind the step budget: a call whose checks are far apart (big-integer work
 *  between them: sum(1.0001^k,k,1,2000) makes 45,000 in 300 ms, the icdf polish 3,400 per ms) is still stopped. It must
 *  let the slowest call that finishes on the desktop finish on a device 8× slower (the Tab One is 5-8×). Slowest by time
 *  (`BUDGET=home tools/probes/step-budget.ts`, 527 inputs of A20, home.yaml and precision.yaml): sqrt(sqrt(asin(12)))
 *  at 30 digits, 164 ms (202,668 checks), × 8 = 1.31 s, so 1.5 s. factorial(10^6) (1.0 s, 10 checks: GMP does not look
 *  at the interrupt) is slower but deaf to any clock; HOME_DEADLINE_MS bounds it. */
export const HOME_CLOCK_S = 1.5;

/** G58: the time Home's steps may take for one Enter. Giac interrupts itself after `budgetSteps`, but some of its calls do
 *  not look at the interrupt (GMP's factorial(10^6) takes 1 s); once the exact steps are past this, the checks that
 *  would follow (each as long again) are not run and the input is refused with the time-out reason. */
export const HOME_DEADLINE_MS = 2000;

// G82's step budget, Home's default settings and the placeholder precision facts live in homeDefaults.ts (R103): the
// app's start (calc/engine.ts, calc/fake.ts) reads them without this module's imports (engine/angles.ts and the rest).
export { defaultHomeSettings, HOME_BUDGET_STEPS, safePrecision } from "./homeDefaults.ts";

// G372: the result type and its building from element facts live in homeResult.ts; their importers read them here.
export type { HomePath, HomeResult } from "./homeResult.ts";
export { resultFromFacts } from "./homeResult.ts";
export { precisionFacts } from "./precisionFacts.ts";

/** Giac's text of an exact real rational (`-7/3`, `3`) when each part has at most 200 digits (longer ones are not
 *  offered to the Format key's fraction modes). */
function plainRational(text: string): boolean {
  const parts = (text.startsWith("-") ? text.slice(1) : text).split("/");
  return parts.length <= 2 && parts.every((p) => p.length >= 1 && p.length <= 200 && [...p].every((c) => c >= "0" && c <= "9"));
}



/**
 * Our definitions, by name, loaded into Giac on the first input that mentions the name (EngineHost.need): defining
 * them costs ~10 ms on the desktop, which must not land on the engine-ready path.
 * `sigfig(x,n)` (docs/04 section 2.5): x rounded to n significant digits, half away from zero, as an exact rational,
 * so `sigfig(1/3,3)` is exactly 333/1000. The power of ten is found by exact comparisons (a float log10 can land on
 * the wrong side at 999.95); x stays exact, |x| = sign(x)·x, and sigfig is a decision function (G139, decisions.ts).
 */
export const ENGINE_DEFINITIONS: Readonly<Record<string, string>> = {
  // Find's `mod` (input/emit.ts): Euclidean, never negative. Giac's irem is an error on a rational (irem(15/2,2)), and
  // typed decimals are exact rationals, so mod(7.5,2) fell to the float path and was marked ≈ (G14).
  pasmod:
    "pasmod(pasa_,pasb_):={ if (type(pasa_)==integer and type(pasb_)==integer) return irem(pasa_,pasb_); " +
    "if (pasb_==0) return pasa_; return pasa_-abs(pasb_)*floor(pasa_/abs(pasb_)); }",
  sigfig:
    "sigfig(pasx_,pasn_):={ local pasa_,pasp_,pask_,pasm_,pasg_; " +
    'if (type(pasn_)!=integer or pasn_<1) throw("sigfig: n must be a positive integer"); ' +
    "if (pasx_==0) return 0; " +
    'if (type(pasx_)!=integer and type(pasx_)!=rational and type(evalf(pasx_,pasn_+30))!=real) throw("sigfig: x must be a real number"); ' +
    "pasg_:=sign(pasx_); pasa_:=pasg_*pasx_; pasp_:=floor(evalf(log10(pasa_),30)); while (10^pasp_>pasa_) pasp_:=pasp_-1; while (10^(pasp_+1)<=pasa_) pasp_:=pasp_+1; " +
    "pask_:=pasn_-1-pasp_; pasm_:=floor(pasa_*10^pask_+1/2); return pasg_*pasm_/10^pask_; }",
  // G42: Giac's median of an even list is the lower middle, as a float; `median` is also a reserved word, so the
  // parser renames the written word (input/emit.ts CALL_NAME). Sorted, the middle value or the mean of the two middle ones.
  pasmedian:
    "pasmedian(pasl_):={ local pass_,pasn_,pask_; if (subtype(pasl_)==1) throw(\"median: needs one list of values\"); if (type(pasl_)!=DOM_LIST) throw(\"median: needs a list of values\"); " +
    "for (pask_:=0;pask_<size(pasl_);pask_:=pask_+1) { if (type(pasl_[pask_])!=integer and type(pasl_[pask_])!=rational and type(evalf(pasl_[pask_]))!=DOM_FLOAT) throw(\"median: needs a list of real numbers\"); } " +
    "pass_:=sort(pasl_); pasn_:=size(pass_); if (pasn_==0) throw(\"median: needs at least one value\"); " +
    "if (irem(pasn_,2)==1) return pass_[(pasn_-1)/2]; return (pass_[pasn_/2-1]+pass_[pasn_/2])/2; }",
  // G42: Giac leaves percentile unevaluated. Linear interpolation between the closest ranks: rank r = p/100·(n−1) on
  // the sorted list (the inclusive method, Excel's PERCENTILE.INC), 0 ≤ p ≤ 100. G158f1: one parameter, the sequence of the
  // call: Giac refuses a fixed (l,p) function a wrong count before it runs, with its own text (size() != [l,p]).
  paspercentile:
    "paspercentile(pasa_):={ local pasl_,pasp_,pass_,pasn_,pasr_,pask_; if (subtype(pasa_)!=1 or size(pasa_)!=2) throw(\"percentile: needs one list and a percentage\"); pasl_:=pasa_[0]; pasp_:=pasa_[1]; " +
    "if (type(pasl_)!=DOM_LIST) throw(\"percentile: needs a list of values\"); " +
    "for (pask_:=0;pask_<size(pasl_);pask_:=pask_+1) { if (type(pasl_[pask_])!=integer and type(pasl_[pask_])!=rational and type(evalf(pasl_[pask_]))!=DOM_FLOAT) throw(\"percentile: needs a list of real numbers\"); } " +
    "pass_:=sort(pasl_); pasn_:=size(pass_); " +
    "if (type(pasp_)!=integer and type(pasp_)!=rational and type(evalf(pasp_))!=DOM_FLOAT) throw(\"percentile: needs a list of real numbers\"); " +
    "if (pasn_==0 or pasp_<0 or pasp_>100) throw(\"percentile: needs a list and 0 <= p <= 100\"); " +
    "pasr_:=pasp_/100*(pasn_-1); pask_:=floor(pasr_); if (pask_>=pasn_-1) return pass_[pasn_-1]; return pass_[pask_]+(pasr_-pask_)*(pass_[pask_+1]-pass_[pask_]); }",
  // G155: the standard error of the mean, s/√n with Giac's stddevp (the sample deviation, n−1); exact for exact readings.
  // Giac has no sem; the parser renames the written word (ourNames.ts CALL_NAME). Fewer than two values have no sample
  // deviation (Giac's stddevp answers undef): refused here. G158: so is a call with several arguments (a second list,
  // loose values), which Giac hands over as one sequence, subtype 1 (stddevp read two lists as values and weights).
  passem:
    "passem(pasl_):={ if (subtype(pasl_)==1) throw(\"sem: needs one list of values\"); if (type(pasl_)!=DOM_LIST) throw(\"sem: needs a list of values\"); " +
    "if (size(pasl_)<2) throw(\"sem: needs at least two values\"); return stddevp(pasl_)/sqrt(size(pasl_)); }",
  // G30 (EN7a): n resistors in parallel, 1/(1/a+1/b+…), exact; a zero argument gives exactly 0. Giac hands the
  // arguments of a call to a one-parameter function as one sequence, which [a] makes a list.
  par:
    "par(pasa_):={ local pasl_,pass_,pask_; pasl_:=[pasa_]; if (size(pasl_)==0) throw(\"par: needs at least one value\"); " +
    "for (pask_:=0;pask_<size(pasl_);pask_:=pask_+1) { if (pasl_[pask_]==0) return 0; } " +
    "pass_:=0; for (pask_:=0;pask_<size(pasl_);pask_:=pask_+1) pass_:=pass_+1/pasl_[pask_]; return normal(1/pass_); }",
  ...STATS_DEFINITIONS, // G223: linreg(x,y), stats1(l), with their refusals in words (stats.ts)
  ...WORD_DEFINITIONS, // G229: shl, shr, rotl, rotr, bnot in a word of 8 to 64 bits (wordOps.ts)
  // G106f1: whether a value holds a coefficient vector at any depth (polyvec.ts; its check defines it in the same call).
  [POLY_AT]: POLY_AT_ANY_DEPTH,
  [PLAIN_AT]: PLAIN_AT_ANY_DEPTH, // G173: Giac's matrix type at any depth (matrixType.ts; its call defines it again)
};

/** Our names whose definition host.ts builds (tables out of the start chunk): G30 `eseries` and its helper (G139). */
export const WORKER_DEFINITION_NAMES: readonly string[] = ["eseries", ESERIES_CUT];

/**
 * R18f2: the verdict for an input holding one == or ≠ test with a float side (EQ_INEXACT_FLAG set by its first run).
 * A float can only be compared to its own digits (decisions "2026-10-14 R18 defaults" point 6), so the test runs again
 * at the double precision and at P, and the two differences decide, like a value's confirmed digits (docs/04 2.4):
 * the difference is 0 within its own spread → equal; the two agree to their first digit → not equal; else open (the
 * test stays as typed). A side with an unaudited function can hide its own error from this check (normald_icdf is a
 * double inside at any precision), so it never answers "not equal", and the result carries ⚠.
 * Sets EQ_VERDICT for the caller's final run; null (nothing set) for a stateful input or more than one test.
 */
export function decideFloatTest(giac: Giac, input: string, digits: number): { warn?: "unaudited" } | null {
  if (input.split(`sto(1,${EQ_INEXACT_FLAG})`).length !== 2) return null;
  const run = (d: number, slot: string): boolean =>
    withDigits(giac, d, digits, () => {
      giac.eval(`purge(${EQ_DIFF})`);
      return !isError(giac.eval(input)) && !isError(giac.eval(`${slot}:=${EQ_DIFF}`));
    });
  const P = valuePrecision(digits);
  const ran = run(DOUBLE_DIGITS, "pasdd") && run(P, "pasdm");
  const v = ran
    ? withDigits(giac, P, digits, () => giac.eval("when(abs(pasdd-pasdm)<abs(pasdm)/2,1,when(abs(pasdm)<=abs(pasdd-pasdm),0,2))"))
    : "2";
  const unaudited = !isAudited(testSides(input), "typed");
  const verdict = v === "0" ? 0 : v === "1" && !unaudited ? 1 : 2;
  giac.eval(`purge(pasdd,pasdm,${EQ_DIFF})`);
  giac.eval(`${EQ_VERDICT}:=${verdict}`);
  return unaudited ? { warn: "unaudited" } : {};
}

/** The `why` of a symbolic result's `warn`: the unaudited functions of the test sides (R18f2), or that nothing was
 *  compared ("unchecked"); undefined when there is nothing to say. */
export function symbolicWhy(warn: PrecisionWarn | undefined, sides: string): PrecisionWhy | undefined {
  if (warn === "unchecked") return { once: true };
  if (warn !== "unaudited") return undefined;
  const unaudited = unauditedIn(sides, "typed");
  return unaudited.length ? { unaudited } : undefined;
}

/** The names of our definitions that `input` mentions. */
export function definitionsUsedBy(input: string): string[] {
  const words = new Set(wordsOf(input));
  return [...Object.keys(ENGINE_DEFINITIONS), ...WORKER_DEFINITION_NAMES].filter((name) => words.has(name));
}

/** Giac's latex() of the result in `slot`, whose text is `text`; R64: one that holds the degree factor (a function
 *  body, which Giac prints as given) is drawn from its text without it, as typed; G173: a list of one matrix as that. */
export function latexShown(giac: Giac, slot: string, text: string): string {
  return hasAngleFactor(text, "printed") ? giac.eval(`latex(quote(${dropAngleFactor(text, "printed")}))`) : (soleMatrixLatex(giac, slot, text) ?? giac.eval(`latex(${slot})`));
}

/** R64, G46 (route R): the degree factor our parser puts in every angle (engine/angles.ts): pi/180 in DEG, 1 in RAD.
 *  Giac itself always runs in radians, so every path inside it (exp, the hyperbolics, inverse trig, integration,
 *  desolve, limit, series) reads radians, the only mode each was written for (S14, docs/04 2.12). */
export function pasdegCommand(angle: "rad" | "deg"): string {
  return `pasdeg:=${angle === "deg" ? "pi/180" : "1"}`;
}

/** Giac in radians and the degree factor of the mode in one engine call (a mode switch costs no extra call). */
export function angleCommand(angle: "rad" | "deg"): string {
  return `angle_radian:=1;${pasdegCommand(angle)}`;
}

/** Engine-side setup for Home; the host runs these once (and again after a settings change). */
export function homeSetupCommands(s: HomeSettings): string[] {
  return [
    angleCommand(s.angle),
    `timeout ${HOME_CLOCK_S}`,
    // How often control_c() looks at the clock: every 10th check (engine/giac/patches/README.md, patch 0002).
    "ckevery 10",
    // G82: the budget that decides, in checks (patch 0004).
    budgetCommand(s.budgetSteps),
  ];
}

// --- 1. decimal literals → exact rationals (exactLiterals.ts; toExactLiterals is re-exported below) ----------

export { toExactLiterals };

/** Puts the typed decimals back into a text Giac printed with the exact rationals of toExactLiterals(`typed`):
 *  a test that stays as typed shows `0.746824132812`, not `(746824132812/10^12)` (G14). Only the spelled forms are
 *  replaced, and only for literals that `typed` holds. */
export function restoreLiterals(text: string, typed: string): string {
  let out = text;
  rewriteDecimals(typed, (mant, exp10) => {
    const lit = exp10 ? `${mant}e${exp10}` : mant;
    const rat = exactRational(mant, exp10);
    if (rat.startsWith("(")) {
      out = out.split(rat).join(lit);
      // the bare m/10^k a sum or product leaves without brackets; not inside 5/10^12 or 15/10^1
      const bare = rat.slice(1, -1);
      if (bare.includes("/10^")) {
        out = replaceLiteral(out, bare, lit);
      }
    }
    return rat;
  }, "typed");
  return out;
}

/**
 * Giac's printed floats as `evalf(<exact>,k)`, k their significant digits but at least 15: a stored float read back
 * with the digits it was printed with, in MPFR (a 14-digit literal would be read as a double, and a double overflows
 * above 1E308). Used for the definitions log (defs.ts): a variable's value, replayed into a fresh engine.
 */
export function floatsAsEvalf(text: string): string {
  return rewriteDecimals(text, (mant, exp10) => {
    const sig = mant.replace(".", "").replace(/^0+/, "").length;
    return `evalf(${exactRational(mant, exp10)},${Math.max(15, sig)})`;
  }, "printed");
}

/** G59: `input` with each decimal literal as a float of `at` digits (a short literal alone is read as a double). */
function floatLiterals(input: string, at: number): string {
  return rewriteDecimals(input, (mant, exp10) => `evalf(${exactRational(mant, exp10)},${at})`, "typed");
}

// --- 2. evaluation ---------------------------------------------------------------------------

/**
 * G48 (docs/04 2.4 rule 2): an input that runs once (it stores, or calls a stored function that stores) cannot be
 * decided again at P + 20. When its result rests on a decision it is ⚠ without a count, never exact. A function
 * definition, purge and assume store no value, so they are left out. A stored function the input calls counts only
 * when its own definition rests on a decision (`inc(x):={c:=c+1;c}` does not).
 */
export function onceUndecided(giac: Giac, form: InputForm, body: string, out: string): boolean {
  if (isError(out) || hasFloat(out) || form.noValue) return false;
  return restsOnDecision(body, "typed", out, decidingStored(giac));
}

/** G404 fix round 2: a numeric result's confirmed digits up to `P` (`text`, as its copy) and that number as Giac reads it
 *  back (`float`, floatsAsEvalf): what an approx keeps whose bare value only the climb reaches (approx(ln(1-tanh(50))),
 *  whose float at P is -infinity). Null for a result with no value (a list, Giac's text). */
export function confirmedFloat(r: HomeResult, P: number): { text: string; float: string } | null {
  const text = r.value ? formatConfirmed({ ...r.facts, value: r.value }, { format: "STD", digits: P }) : null;
  return text === null ? null : { text, float: floatsAsEvalf(text) };
}

/** Longest exact text kept as `full` (docs/04 section 2.8: ≤ 2 kB). */
export const FULL_EXACT_MAX = 2048;

// G575: regrouped() (regroup, and normal for a constant) lives in regrouped.ts; its importers read it here.
export { regrouped };

/** `form` (G100, stores.ts): how the input stores, from Giac's tree, which the host reads; an input that stores nothing
 *  by default (the Num table's cells, tests). `undefStands` (G168f1, the Num table alone): Giac's undef is no lost answer, a cell shows NaN (G2 items 19, 22). */
export function homeEval(
  giac: Giac,
  input: string,
  s: HomeSettings = defaultHomeSettings,
  now: () => number = () => performance.now(),
  form: InputForm = PLAIN_FORM,
  fnBody: Bodies = NO_BODIES,
  undefStands = false, logged: LoggedNames = NO_LOGGED_NAMES,
): HomeResult {
  const t0 = now();
  const ans = "pasans";
  const asg = form.assignment;
  const body = asg ? asg.rhs : input;
  // Other stateful inputs (f(x):=…, purge, assume, =>) must not run twice, nor a call to a stored function that
  // stores (inc(x):={c:=c+1;c}), assigned or not.
  const once = form.once || (!asg && form.stores);
  const test = input.includes(EQ_INEXACT_FLAG);
  if (test) giac.eval(`purge(${EQ_INEXACT_FLAG},${EQ_DIFF})`);
  // G38 (docs/04 2.4 rule 2): the exact evaluation runs at Digits = P, since Giac decides signs, comparisons and
  // floor at Digits; the host's Digits stays the display digits, which print the floats of a non-number.
  const P = valuePrecision(s.digits);
  // G97: whether the run printed Giac's warning for a power of a list that is not a square matrix (read at once: the
  // Digits reset after it is an eval of its own).
  let ambiguous: boolean | undefined;
  let rounded = false; // G806: the run's rank or det decided a pivot within the rounding (patch 0071's warning), read at once too
  let unproved = false; // G905: a run answered an a==b of two constants with a false nothing proves (patch 0106's warning)
  // G103: through bridge-3: the value's kind, num/den and elements come with the print (a print cut at 2 kB is read
  // whole for the text; the value keeps num/den, the elements and at[]).
  let value: GiacValue = { kind: "error", text: "GIAC_ERROR: not run" };
  // An input of audited functions alone (elementary ones, whose evalf is MPFR's and quick) asks for its value's digits
  // at P and P + 20 in the same call (exactFacts reads them); any other input asks when they are needed.
  // G78: a function of the user's (a program may change globals) stops the walk for an infinity; ours do not.
  const userFn = ((builtin) => (name: string): boolean => builtin(name) && !(name in ENGINE_DEFINITIONS) && !WORKER_DEFINITION_NAMES.includes(name))(notBuiltin(giac));
  // G847: icdf(law(args),p) as law_icdf(args,p), a user function that reaches a polished call as its program (icdfForms.ts)
  const { text: exactBody, hidden: icdfHidden } = icdfForms(giac, toExactLiterals(body), userFn, once, form.noValue, fnBody.isProgram);
  // G814 (F145, F462): an angle past the cap, typed or through a name or Ans (G814f2), a purge's value too (G814f1)
  const huge = !(form.noValue && form.defined) && reachesHugeAngle(giac, exactBody, P, userFn);
  const at = !huge && isAudited(exactBody, "typed") && complexSafe(exactBody, "typed") === exactBody ? [P, P + 20] : [];
  // G130 (F125): Giac's matrix type becomes plain rows in Ans (matrixType.ts), in the run's Digits
  const exactRun = (e = exactBody): string =>
    withDigits(giac, P, s.digits, () => {
      const first = giac.value(`${ans}:=(${e})`, at, true); // G187: with its tree (powerPastRange)
      ambiguous = giac.ambiguousPower?.();
      rounded = giac.roundedPivot?.() ?? false;
      unproved ||= giac.unprovedEquality?.() ?? false;
      const v = plainRows(giac, ans, decidedCases(giac, ans, first, at), at);
      value = v;
      return v.cut ? giac.eval(ans) : v.text;
    });
  // G814: a decision Giac would take on it inside its exact run (floor(cos(e^(10!))*10): 8 s) is not run, refused below
  const hugeDecides = huge && decidesOnHugeAngle(giac, exactBody, "", P, userFn);
  const ranBody = huge && !hugeDecides ? withoutHugeFloats(giac, exactBody, P, userFn) : exactBody; // G814f1: no float of it
  let exactOut = hugeDecides ? value.text : exactRun(ranBody);
  // An == or ≠ test on a side with a float in it (input/emit.ts equalityTest): its true or false is approximate, and
  // decided by its own digits (R18f2): run once more with the verdict set. G846: one over a polished inverse function is
  // decided on its polished values (icdfDecide.ts), run polished with that verdict; a tie is refused below.
  const giacInexact = test && giac.eval(EQ_INEXACT_FLAG) === "1";
  const icdfTest = test && !once ? icdfTestVerdict(giac, exactBody, s.digits) : null;
  if (typeof icdfTest === "number") exactOut = polishedTest(giac, exactBody, s.digits, icdfTest, exactRun);
  const inexactTest = icdfTest !== null || giacInexact;
  const decided = inexactTest && !once && icdfTest === null ? decideFloatTest(giac, exactBody, s.digits) : null;
  if (decided) {
    exactOut = exactRun();
    giac.eval(`purge(${EQ_VERDICT})`);
  }
  const exactMs = now() - t0;
  // G38: a result that rests on a numeric decision is decided again at P + 20 (and P + 40), see decideTwice. Not for
  // an input that cannot run twice, a test with a float side (decideFloatTest decided it, and its verdict is gone), or a
  // float result, whose value check runs it at two precisions anyway. An exact == or ≠ test is a decision too.
  // G48: an input that runs once and rests on a decision is ⚠ (it cannot be decided again).
  const unsure = unprovedRefuses(unproved, exactOut); // G905 (F554)
  let undecided = once && (unsure || (!inexactTest && onceUndecided(giac, form, exactBody, exactOut)));
  if (rounded && hasFloat(exactOut)) undecided = true; // G806: det(exp(approx(M))) is 0 for e^19.31: no digit to confirm
  // G57: a decision the precisions do not agree on, or a tie Giac cannot prove, is refused (any value would be a guess).
  // G847f1: a test over a user function that hides a polished call (icdfHidden) compares Giac's cut, which no run at any
  // precision separates (its 0 for 1.49E-7 showed true): refused as G846's tie, unless icdfTestVerdict decided it
  let refusedCut: boolean | "branch" = (unsure && !once) || icdfTest === "tie" || (test && icdfHidden && icdfTest === null);
  let decidedBelow = false; // G358: decided with the value not asked at P (`at`), so not from its climb: ⚠ when it climbs
  // G846: a decision over a polished inverse function holds on its polished values, or is a tie (refused), float result too
  const icdfDecided = once || inexactTest || isError(exactOut) ? null : icdfDecides(giac, exactBody, s.digits);
  if (icdfDecided === "tie") refusedCut = true;
  if (!refusedCut && !once && !inexactTest && !isError(exactOut) && !hasFloat(exactOut) && restsOnDecision(exactBody, "typed", exactOut, notBuiltin(giac), nonRealArg(giac, P))) {
    decidedBelow = value.at?.[String(P)] === undefined;
    // G814: a decision on an angle past the cap is a guess at every level, and asking one is deaf: refused, as G156's literal
    const d: Decision = huge && decidesOnHugeAngle(giac, exactBody, exactOut, P, userFn) ? { undecided: true, refused: true } : decideTwice(giac, exactBody, exactOut, s.digits, s.digits, value.at?.[String(P)] === null);
    if ("undecided" in d) undecided = true;
    if ("undecided" in d && d.refused) refusedCut = d.branch ? "branch" : true;
    if (!("undecided" in d) && d.from !== undefined) {
      // one call; an error in the store (a recursive definition) stops the purge, which then goes alone
      if (isError(giac.eval(`${ans}:=${d.from};purge(${d.from})`))) giac.eval(`purge(${d.from})`);
      exactOut = d.text;
      if (d.value) value = d.value;
    }
  }
  // G119, G173: Giac's sequence answer as a value or a list (sequences.ts); none is refused below, once `refuse` exists
  const seq = homeSequence(giac, ans, value, exactOut, at, (f) => withDigits(giac, P, s.digits, f), form, logged);
  [value, exactOut] = [seq.value, seq.text];
  // G130: a value decided again (decideTwice) is Giac's print too
  if (holdsMatrixType(value.text) && !isError(exactOut)) {
    const v = withDigits(giac, P, s.digits, () => plainRows(giac, ans, value, at));
    if (v !== value) [value, exactOut] = [v, v.cut ? withDigits(giac, P, s.digits, () => giac.eval(ans)) : v.text];
  }
  const W = Math.max(s.workDigits, s.digits + 10);
  const late = (): boolean => now() - t0 > HOME_DEADLINE_MS;
  const defined = form.defined;
  const store = () => {
    if (asg) giac.eval(`${asg.name}:=${ans}`);
  };

  // G39: set when a convergence check could not finish: the result stands, with ⚠ (nothing confirmed it exists).
  let unverified = false;
  // G171: a part G97's walk could not evaluate (it calls a program, or reads a name the run wrote): ⚠, never `=`
  let unsquared: PrecisionWhy | null = null;
  const done = (r: Omit<HomeResult, "exactMs" | "totalMs" | "full"> & { full?: string }): HomeResult => {
    const out: HomeResult = {
      ...r,
      ...(unverified && r.ok ? { facts: { ...r.facts, warn: r.facts.warn ?? "unchecked", why: { ...r.facts.why, existsUnchecked: true } }, approximate: true } : {}),
      full: r.full ?? r.display,
      ...(r.ok && defined ? { defined } : {}),
      exactMs,
      totalMs: now() - t0,
    };
    return undecided && out.ok ? undecidedResult(out) : unsquared && out.ok ? undecidedResult(out, unsquared) : out;
  };
  const fromBuilt = (b: Built, path: HomePath, approximate: boolean, exact: string | undefined, full: string, why?: PrecisionWhy): HomeResult => {
    const { decimal: _d, facts, ...rest } = b;
    // G76: the engine says when `exact` is a plain integer or p/q (the port passes it to the Format key's fraction modes).
    const rational = exact !== undefined && facts.exact && b.value !== undefined && isZero(b.value.im) && plainRational(exact);
    return done({ ok: true, ...rest, facts: why ? { ...facts, why } : facts, ...(exact !== undefined ? { exact } : {}), ...(rational ? { rational } : {}), path, approximate, full });
  };
  // G184 (F70): Giac's interrupt text (its budget or clock stopped the step) is a time-out, on every path that fails with
  // it (the float path, atDouble, the checks after them): the time-limit message, never Giac's text as an engine error.
  const failed = (text: string, path: HomePath, exact?: string): HomeResult => {
    const stop = isTimeout(text);
    const display = stop ? enEngine["error.timeout"] : text;
    const r = done({ ok: false, display, ...(exact !== undefined ? { exact } : {}), path, approximate: true, facts: failedFacts() });
    return stop ? { ...r, error: "timeout" } : r;
  };
  const refuse = (code: Refusal, path: HomePath): HomeResult => ({ ...failed(enEngine[`error.${code}`], path), error: code, approximate: false });
  // R630: an index of a list or matrix that is no whole number (Giac truncates it) or outside (its raw error): our words, before any store
  const badIndex = indexRefusal(giac, exactBody, fnBody.isList ?? (() => false));
  if (badIndex) return { ...failed(badIndex.text, "exact"), error: badIndex.code, approximate: false };

  // G911 (F588): a finite value the exact path did not check goes through an infinity, asked at the float path's own digits
  const viaInfinity = (output: string): boolean => !once && withDigits(giac, W + 20, s.digits, () => floatNoValue(giac, ranBody, output, userFn));

  // G925 (F653): after an exact time-out a float answer that is no number (a list of conditions, any text of Giac's) is
  // the stop, as the exact path's time-out is
  const noNumber = (path: HomePath, error: string, exact?: string): HomeResult =>
    path === "float-timeout" ? { ...failed(enEngine["error.timeout"], path, exact), error: "timeout" } : failed(error, path, exact);

  const viaFloat = (path: HomePath, exact?: string, text = body): HomeResult => {
    // G833 (F522): a rank over a float matrix is decided as G845 decides it on the exact path, else ⚠ without a count
    const f = floatPathFacts(giac, ans, text, once, W, s.digits, (ran) => floatPivotsHold(giac, ran, W, W + 20, s.digits), body);
    // G903: a part lost to the cancellation of an integer past the cap is refused in our words
    if ("error" in f && f.refused) return refuse(f.refused, path);
    // G78 (F50): undef or an infinity where a number was asked for (no free name) is refused with its reason.
    const lost = "error" in f && !once ? lostFloat(giac, exactBody, f.error) : null;
    if ("error" in f && lost) return refuse(lost, path);
    if ("error" in f) return once ? noNumber(path, f.error, exact) : atDouble(path, f.error, exact);
    if (viaInfinity(giac.eval(ans))) return refuse("divisionByZero", path);
    // G39: the float of a divergent integral or series (the principal value 0 of ∫₋₁¹ 1/x) is refused as on the exact path.
    const refused = once ? null : refusalOf(giac, exactBody, giac.eval(ans), Math.trunc(s.digits));
    if (refused === "unchecked") unverified = true;
    else if (refused) return refuse(refused, path);
    // G854: Giac's float [exact, numeric] pair of a scalar integral is no list
    if (!once && f.shape.kind !== "scalar" && listForScalar(giac, exactBody)) return refuse("noValue", path);
    store();
    if (f.undecided) undecided = true;
    const b = build(f.facts, f.shape, s.digits, path, true);
    return fromBuilt(b, path, true, exact, b.decimal, whyOf(f.facts, once ? null : asg ? asg.rhs : input));
  };

  // G71 (F59): no MPFR value at P nor at W (a decision over BesselJ): the input decided at the double, with ⚠.
  const atDouble = (path: HomePath, error: string, exact?: string): HomeResult => {
    const d = decidedAtDouble(giac, ans, asg ? asg.rhs : input, s.digits);
    if (d === null) return noNumber(path, error, exact);
    if (viaInfinity("text" in d ? d.text : "")) return refuse("divisionByZero", path);
    store();
    const why = { unaudited: unauditedIn(asg ? asg.rhs : input, "typed") };
    if ("text" in d) return done({ ok: true, display: d.text, exact: d.text, path, approximate: true, facts: unaudited(why.unaudited) });
    const b = build(d.facts, d.shape, s.digits, path, true);
    return fromBuilt(b, path, true, exact, b.decimal, why);
  };

  // The input through the polish (icdf.ts), as one number unless `shape` says more; null when it runs once or cannot be polished.
  const polishedFacts = (shape: Shape = { kind: "scalar" }): ElementFacts[] | null => (once ? null : floatFacts(giac, ans, exactBody, shape, s.digits, s.digits, exactBody, icdfHidden));
  const polishedResult = (facts = polishedFacts(), shape: Shape = { kind: "scalar" }): HomeResult | null => {
    if (!facts) return null;
    store();
    const b = build(facts, shape, s.digits, "exact", true);
    return fromBuilt(b, "exact", true, undefined, b.decimal, whyOf(facts, exactBody));
  };

  // G841: a definite integral whose integrand simplifies to 0, the numeric integral 0 within its bound at P and P + 20: = 0
  const zeroResult = (): HomeResult | null => {
    if (once || !zeroIntegral(giac, exactBody, P, s.digits)) return null;
    giac.eval(`${ans}:=0`);
    store();
    const b = build([{ value: { re: ZERO_VALUE, im: ZERO_VALUE }, exact: true, reliableDigits: null, big: false }], { kind: "scalar" }, s.digits, "exact", false);
    return fromBuilt(b, "exact", false, "0", "0");
  };

  const symbolic = (forced?: "unaudited" | "pastCap", asked = true): HomeResult => {
    // G78: Giac's text with no free name where a number was asked for (asin(acos(π²)), sinh(6020³)), or undef through ∞.
    // G168: a polish that could not replace Giac's undef is a lost answer too, ⚠ or not (only an infinity stays Giac's word).
    const lost = once || !asked || forced === "pastCap" || (forced && (undefStands || exactOut.trim() !== "undef")) || inexactTest ? null : lostNumber(giac, ans, exactBody, exactOut, late, exactMs, userFn, undefStands);
    if (lost) return refuse(lost, "exact");
    // Not a number (symbolic, a set, a nested list…): show Giac's text. This build does not apply the
    // "regroup" autosimplify at the top level (x*x stays x*x), so collect equal factors here.
    // G38: a float in a non-number prints with the precision it was computed at (P). Ans keeps the P result; the text
    // shown prints its floats at the display digits (floatsAtDigits), never by running the input again, which would
    // redo its decisions at the display digits; so it holds for an input that cannot run twice and for a test too.
    const atN = hasFloat(exactOut) ? floatsShown(giac, exactOut, s.digits, "pasfl") : null;
    const slot = atN === null ? ans : "pasfl";
    const base = atN ?? exactOut;
    const shown = base.includes("*") ? regrouped(giac, slot, base, s.budgetSteps) : base;
    // An open test shows its decimals as typed, not as the exact rationals the engine read (G14).
    const text = /==|<>/.test(shown) ? restoreLiterals(shown, body) : shown;
    store();
    // G46: in DEG drawn as a DEG engine prints it (degrees.ts); exact and full keep the radian text for Ans and chips.
    const deg = s.angle === "deg" && needsDegrees(text) ? backInDegrees(giac, text) : null;
    // Drawn from Giac's latex() as in CAS (owner, 2026-10-15): cos(pi/7) and pi come out as textbook maths.
    const tex = deg !== null ? giac.eval(`latex(quote(${deg}))`) : latexShown(giac, slot, text);
    if (atN !== null) giac.eval("purge(pasfl)");
    // G109: Giac's list type at any depth (a solve result too, `[list[1,2],3]`) shows with braces, as CAS does
    // (host.ts); Giac draws a list of rows as a matrix, so that one is drawn from the text shown
    // G173 (F93): Giac's `?:` as when(c,a,b), which the entry line reads; `exact` and `full` keep Giac's print for Ans
    const plainShown = deg ?? dropAngleFactor(text, "printed");
    const shownText = whenCalls(plainShown);
    const display = shownText.includes(LIST_TYPE) ? bracesOf(shownText) : shownText;
    const listed = display !== shownText;
    const rows = listed && text.trimStart().startsWith(LIST_TYPE) && tex.includes("\\begin{array}");
    const latex = isError(tex) || rows ? {} : { latex: unquote(tex) };
    // A float in a non-number (x-0.54764225985): nobody checked its digits, so ⚠ without a count (G27, docs/04 2.4).
    // G559: Giac's text at P is read (atN): printed at the display digits a float can lose its point (1.0*i prints i).
    const unchecked = atN !== null || hasFloat(text) || forced !== undefined;
    const warn = decided?.warn ?? (forced === "pastCap" ? "unchecked" : forced) ?? (unchecked ? "unchecked" : undefined);
    const why = forced === "pastCap" ? { pastCap: true as const } : symbolicWhy(warn, testSides(exactBody));
    return done({ ok: true, display, ...noValueOf(value), ...(listed ? { braces: true as const } : {}), exact: text, ...(deg !== null || listed || shownText !== plainShown ? { full: text } : {}), ...latex, path: "exact", approximate: inexactTest || unchecked, facts: { exact: false, reliableDigits: null, ...(warn ? { warn } : {}), ...(why ? { why } : {}) } });
  };
  // G623 (F437): about(x) or purge(x) of an assumed name: its assumption in words, Ans the name, never Giac's assume vector
  const said = asg ? null : assumeAnswer(giac, ans, input, exactOut);
  if (said) return done({ ok: true, display: said.text, exact: said.name, full: said.name, latex: said.latex, path: "exact", approximate: false, facts: failedFacts() });
  // G814: Giac kept the call (cos(2*pi*10^2000) is 1) or its exact run failed (3^(10!) past powLimit): ⚠ with no digit at
  // once, Ans and the copy keep the exact text; with a free name Giac's text, no value asked (`asked`: no lostNumber)
  const hugeOut = huge ? hugeAnswer(giac, ans, exactOut, value, exactBody, Boolean(asg), P, userFn) : null;
  if (hugeDecides || (hugeOut && refusedCut)) return refuse("undecided", "exact");
  if (hugeOut === "text") return symbolic(undefined, false);
  const kept = isError(exactOut) || exactOut.length > FULL_EXACT_MAX ? body : exactOut;
  if (hugeOut) {
    if (viaInfinity(isError(exactOut) ? "" : exactOut)) return refuse("divisionByZero", "exact");
    undecided = false; // no digit is the whole answer, never G48's wrap (abs(-2)+cos(e^(10!))=>g drew NO_DIGIT's 0 as a value)
    store();
    return fromBuilt(build([NO_DIGIT], { kind: "scalar" }, s.digits, "exact", true), "exact", true, isError(exactOut) ? undefined : exactOut, kept);
  }
  // G58: past the deadline after the exact steps: refused, not checked for as long again.
  if (late()) return { ...failed(enEngine["error.timeout"], "exact"), error: "timeout" };
  // G111 (F98), R80f1: Giac reads one list argument of LambertW, a distribution and others as their argument list
  // (LambertW([1,2]) = LambertW(1,2)); negbinomial_icdf answers a list wrongly.
  const listRefused = listAsArguments(giac, exactBody, userFn);
  if (listRefused) return refuse(listRefused, "exact");
  // G97 (F69): a power, inverse or division of a non-square matrix is Giac's elementwise answer, no matrix power.
  // G171: an input that runs once too (its parts that read nothing the run wrote); a definition holds no power to check
  const square = form.noValue || isTimeout(exactOut) ? false : nonSquarePower(giac, exactBody, exactOut, ambiguous, late, exactMs, userFn, fnBody, once, ans);
  const badShape = shapeRefusal(square); // G225: or dot, cross of vectors of different lengths
  if (badShape) return refuse(badShape, "exact");
  if (square === "unchecked") unsquared = { ...(once ? { once: true } : {}), squareUnchecked: true };
  // G835: Giac's own gamma or beta inverse that did not return: the polish never calls it.
  if (isTimeout(exactOut)) return (giacCutsOurs(exactBody) ? polishedResult() : null) ?? zeroResult() ?? viaFloat("float-timeout");
  const noLimit = errorRefusal(exactBody, exactOut); // G305 (F182): one-sided limits that differ: no limit, never the float's one side
  if (noLimit) return refuse(noLimit === "notInvertible" ? invertRefusal(giac, exactBody, Math.trunc(s.digits), once, form.targets) : noLimit, "exact"); // G809 (F498): no inverse, never the double's
  // G221 (F195): Giac refuses a ν that is no integer (student_cdf(2.5,1)): the polish computes it, or the float path answers as before.
  const polished = isError(exactOut) && giacRefusesOurs(exactBody) ? polishedResult() : null;
  if (polished) return polished;
  // G621 (F435): Giac's "Unable to handle singularities" of a definite integral is its numeric integration of the typed
  // integrand (G90's route, ⚠), after G39's check, so a real pole inside [a, b] stays refused.
  if (!once && unplacedSingularities(exactBody, exactOut)) {
    const refused = singularCheck(giac, exactBody, Math.trunc(s.digits));
    if (refused && refused !== "unchecked") return refuse(refused, "exact");
    if (refused === "unchecked") unverified = true; // the check did not finish: ⚠ and the why line say so (as G39's)
    const facts = floatFacts(giac, ans, floatBounds(exactBody), { kind: "scalar" }, s.digits, s.digits, exactBody);
    if (facts) {
      const f = integratedFacts(facts);
      store();
      const b = build(f, { kind: "scalar" }, s.digits, "exact", true);
      return fromBuilt(b, "exact", true, undefined, b.decimal, whyOf(f, exactBody));
    }
  }
  if (isError(exactOut)) return viaFloat("float-error", undefined, floatBasePowers(giac, body, exactOut)); // G576: a power past powLimit, from its base's float
  // G106 (F78): Giac's polynomial of a list plus a number (`[1,4]+1` = poly1[1,5]), which the input did not ask for.
  if (unaskedPoly(giac, ans, exactBody, exactOut, userFn)) return refuse("listPlusNumber", "exact");
  // G879: Giac's internal text of an algebraic extension (`%%%{`), which the input did not ask for (simplify of a root of a power).
  if (unaskedExtension(giac, exactBody, exactOut, userFn)) return refuse("unaskedExtension", "exact");

  // G39: a number for something that does not exist (a principal value, an Abel sum, a bounded_function) is refused.
  if (!once) {
    const refused = refusalOf(giac, exactBody, exactOut, Math.trunc(s.digits), true);
    if (refused === "unchecked") unverified = true;
    else if (refused) return refuse(refused, "exact");
  }
  // G187 (F122): a power past MPFR's range by its size (tree from the exact run or decideTwice, else asked), before the checks that read its value
  // (Giac's normal recursed), late too (its value would read as 0); not after an undecided asin or acos branch (G325, decisions.ts Undecided)
  if (refusedCut === "branch") return refuse("undecided", "exact");
  const pastRange = once ? null : powerPastRange(giac, ans, value.tree !== undefined || value.kind !== "symbolic" ? value.tree : giac.value(ans, [], true).tree, P);
  if (pastRange) return refuse(pastRange, "exact");
  // G57: after G39's refusals, whose message says more (Giac's bounded_function of limit(sin(x),x,inf) decides too).
  if (refusedCut) return refuse("undecided", "exact");
  // G527 (rule C): a polynomial equation shown with fewer real solutions than realroot counts, after the decisions, before the mark
  if (!asg && !once && solveLostRoots(giac, body, ans)) return refuse("rootsLost", "exact");
  // G325f1, G325f2: asin, acos or acosh of a non-real argument whose exact text is past the cap, or under evalf each call the argument's float contradicts
  const asFloats = once || undecided ? null : (pastCapFloats(giac, body, exactOut, P) ?? contradictedFloats(giac, body, exactOut, P, s.digits));
  if (asFloats !== null && !floatsBesideName(exactOut)) return viaFloat("float-big", undefined, asFloats);
  if (asFloats !== null) exactOut = exactRun(toExactLiterals(asFloats)); // G325f2: a non-number keeps Giac's text of it
  if (seq.empty) return refuse("noValue", "exact");
  // G39: Giac's [exact, numeric] pair of a definite integral is never a list. The two answers differ, so neither is
  // confirmed: the float is the value, with no digit confirmed (⚠, docs/04 2.4), and the why-line says the pair differs.
  const pair = !once && hasDefiniteIntegral(exactBody) ? giacPair(exactOut, hasNestedIntegral(exactBody)) : null;
  if (pair) {
    const P = valuePrecision(s.digits);
    const re = decimalFromString(pair.numeric, P);
    if (re) {
      giac.eval(`${ans}:=${pair.numeric}`);
      store();
      const f: ElementFacts = { value: { re, im: decimalFromString("0", P)! }, exact: false, reliableDigits: 0, big: false };
      const b = build([f], { kind: "scalar" }, s.digits, "exact", true);
      return fromBuilt(b, "exact", true, undefined, b.decimal, { differ: true });
    }
  }

  const shape = shapeOfValue(value);
  // G44f1, G44f2, G828, G835: an inverse distribution function Giac gives as ±infinity, undef or a cut-off 0 or 1, by
  // icdf.ts icdfAnswer (as CAS): the polished value, an infinity exact at the end of the support, else ⚠ (an undef the
  // polish could not replace is lost).
  const icdf = icdfAnswer(giac, exactBody, () => giac.value(ans, [], true), test ? null : exactOut, s.digits, once, (stored) => {
    if (stored !== undefined) giac.eval(`${ans}:=${stored}`);
    return polishedFacts(shape ?? undefined);
  }, icdfDecided === "holds");
  if (icdf === "undecided") return refuse("undecided", "exact");
  if (icdf !== null && typeof icdf === "object" && "facts" in icdf) return polishedResult(icdf.facts, shape ?? undefined)!;
  if (icdf !== null && typeof icdf === "object") {
    value = giac.value(`${ans}:=${icdf.exact}`, []);
    exactOut = value.text;
    return symbolic(undefined, false);
  }
  if (icdf !== null || (icdfHidden && !test && !hasFloat(exactOut))) {
    giac.eval(`${ans}:=${exactOut}`); // G847: a polished call a user function hides is ⚠, never =
    return icdf === "end" ? symbolic() : symbolic("unaudited");
  }

  // G148: approx or evalf of a finite value past MPFR's range (Giac's ±infinity, or a float 0) is refused as the bare value.
  const range = once || late() ? null : approxRange(giac, exactBody, exactOut, P, late, userFn);
  // G404: the bare value of an approx, finite higher up the climb or past its reach (approx(ln(1-tanh(50)))), as typed
  if (range && typeof range === "object") {
    const asked = askedDigits(input);
    const r = homeEval(giac, asg ? `${asg.name}:=${range.bare}` : range.bare, asked === null ? s : { ...s, digits: asked }, now, asg ? { ...form, assignment: { name: asg.name, rhs: range.bare } } : form, fnBody, undefStands, logged);
    // fix round 2: Ans and the name keep the number approx asks for, its confirmed digits (confirmedFloat), not the bare text
    const kept = r.ok ? confirmedFloat(r, valuePrecision(asked ?? s.digits)) : null;
    if (kept) giac.eval(`${ans}:=${kept.float}${asg ? `;${asg.name}:=${ans}` : ""}`);
    const { exact: _x, rational: _q, ...rest } = r;
    return { ...(kept ? { ...rest, full: kept.text } : r), approximate: true, ...(asked !== null && r.ok ? { digits: asked } : {}) };
  }
  if (range) return refuse(range, "exact");
  // A list holding an open == or ≠ test (R18f3): its numeric value would be Giac's structural verdict, 0 or 1.
  if (!shape || /==|<>/.test(exactOut)) return symbolic();
  // G78 (F51): a finite number through an infinity inside (1/(1/0), exp(ln 0)) is Giac's extended reals, not a value.
  if (!once && throughInfinity(giac, exactBody, exactOut, late, exactMs, userFn)) return refuse("divisionByZero", "exact");

  // G90 (F65, F67): Giac found no closed form and its exact answer keeps an unevaluated integral (evalf of one too), so
  // the value is Giac's numeric code (rule 3): read from the typed input with float bounds (its integrand, not Giac's
  // rewrite), evalf then split (an imaginary part stays), ⚠ without a count.
  const integrated = !once && integratedNumerically(giac, exactBody, exactOut);
  if (integrated) {
    const facts = floatFacts(giac, ans, floatBounds(exactBody), shape, s.digits, s.digits, exactBody);
    if (facts) {
      const f = integratedFacts(facts);
      store();
      const b = build(f, shape, s.digits, "exact", true);
      return fromBuilt(b, "exact", true, undefined, b.decimal, whyOf(f, exactBody));
    }
  }
  if (hasFloat(exactOut)) {
    // Giac's numeric code returned a float on the exact path (rule 3). `evalf(e,n)` alone is shown with the n digits it
    // asks for, checked at that precision, as in CAS (decisions M4-6; owner, 2026-10-13).
    const asked = askedDigits(input);
    const digits = asked ?? s.digits;
    // G904: Giac's float answer of an integral whose float-bounds run was stopped (its step budget) is still numeric integration: ⚠ with no count
    const facts = floatFacts(giac, ans, once ? null : exactBody, shape, digits, s.digits, exactBody, icdfHidden || integrated); // G847: a hidden polished call, ⚠ with no count
    if (!facts) return symbolic();
    store();
    const b = build(facts, shape, digits, "exact", true);
    // G50: Giac's printed float is not kept when its value was computed again through our definitions (forValue):
    // evalf(asin(2*i)) printed a double; so did approx(w) with w holding Giac's exact asin(2*i) (G50f1, readsReplaced).
    // G44: nor when an inverse distribution function was polished (normald_icdf(10^-10) printed Giac's double).
    const giacText = once || (!readsReplaced(giac, exactBody) && !icdfCalls(exactBody).length) ? exactOut : undefined;
    const r = fromBuilt(b, "exact", true, giacText, b.decimal, whyOf(facts, once ? null : exactBody));
    return asked !== null ? { ...r, digits: asked } : r;
  }

  // G126: an element 0 at P and P+20 asks underflow here, before the steps (the call below would make it anyway).
  const checked = new Map<number, boolean>();
  const underflowAt = once ? undefined : (k: number): boolean => checked.set(k, !late() && underflow(giac, [elementAt(ans, shape, k)], valuePrecision(s.digits))).get(k)!;
  let facts = exactFacts(giac, ans, shape, s.digits, s.maxExactDigits, exactOut, value, underflowAt);
  // G358 (G123): MPFR's infinity at P is an overflow only when it is infinite at every level of the check's climb
  const climbed = facts || once || shape.kind !== "scalar" || late() ? null : climbedFacts(giac, ans, exactOut, value, s.digits, s.maxExactDigits, late, underflowAt);
  if (climbed === "timeout" || climbed === "overflow") return climbed === "overflow" ? refuse(climbed, "exact") : { ...failed(enEngine["error.timeout"], "exact"), error: "timeout" };
  if (climbed === "pastReach") return symbolic("pastCap"); // G404: 1/(1-tanh(5000)): ⚠ with the cap's words (F155), no overflow
  if (Array.isArray(climbed) && decidedBelow) undecided = true;
  facts ??= climbed;
  if (!facts) {
    // G180 (F159): a number past 2 kB read at only one of P, P+20 ran out of steps (api.cc giac_value): as on a time-out
    if (!once && value.cut && mayBeNumbers(exactOut) && [P, P + 20].filter((p) => value.at?.[String(p)]).length === 1) return viaFloat("float-timeout");
    // G172 (F73): the double fallback, element by element in a list or matrix (doubleElements.ts).
    const d = doubleElements(giac, { name: ans, input: body, exactOut, value, shape, digits: s.digits, maxExactDigits: s.maxExactDigits, once, late });
    if (d === null) return symbolic();
    if (typeof d === "string") return d === "timeout" ? { ...failed(enEngine["error.timeout"], "exact"), error: "timeout" } : refuse(d, "exact");
    const b = build(d, shape, s.digits, "exact", true);
    store();
    return fromBuilt(b, "exact", true, exactOut, b.decimal, { once: true });
  }
  let exactText = exactOut;
  // G58: not for a text whose re and im already were unsafe (heavySplit): Giac's simplify of it loops as they do. G363: nor
  // past the cap (pastCap), where a short print is digits lost, no sign of a rational: (1+sin(1)^20000)^(csc(1)^20000) printed 1 and simplify took 0.9 s.
  if (shape.kind === "scalar" && !facts[0]!.exact && !facts[0]!.pastCap && !heavySplit(exactOut)) {
    const proved = provedRational(giac, ans, facts[0]!, valuePrecision(s.digits)) ?? provedByNormal(giac, ans, facts[0]!, exactOut);
    if (proved) {
      facts = [proved.facts];
      exactText = proved.text;
    }
  }
  // G84 (F60): an element that reads as 0 while Giac's exact answer is not 0 (exp(-10^30)) is an underflow, refused as an
  // overflow is; after provedRational, which turns an exact 0 Giac can prove into one.
  if (!once && ([...checked.values()].some(Boolean) || (!late() && underflow(giac, zeroElements(ans, facts, shape, new Set(checked.keys())), valuePrecision(s.digits))))) return refuse("underflow", "exact");
  // G59 (r16 F3): an input with a decimal is checked against Giac's numeric evaluation of it; a disagreement is ⚠ with no
  // count, "exact and numeric differ". Only with audited functions in the input and the result, and none that Giac gets
  // wrong on complex arguments reaching the result through a stored name (the numeric route would read Giac's own).
  // G59f1: an input with no decimal is checked so when it holds a power that may have more than one value; the route
  // writes it as exp(b*ln(a)), the principal value (powers.ts).
  const powers = exactBody === body && shape.kind === "scalar" ? principalPowers(body) : null;
  const route = exactBody !== body ? (at: number) => floatLiterals(body, at) : powers !== null ? () => powers : null;
  const differ =
    !once && route !== null && isAudited(body, "typed") && isAudited(exactOut, "printed") && (complexSafe(exactOut, "printed") === exactOut || complexSafe(body, "typed") !== body) &&
    numericDisagrees(giac, route, facts, shape, s.digits);
  if (differ) facts = facts.map((f) => (f.exact ? f : { ...f, reliableDigits: null, warn: "unchecked" as const }));
  // G71 (N7): Giac's two-argument round and trunc work in a double: an integer or decimal they print is not exact.
  if (!differ && doubleFormsIn(exactBody, "typed").length) facts = facts.map((f) => ({ ...f, warn: "unaudited" as const }));
  // G405: size, dim or nops of a list Giac computed with floats takes the list's mark (counts.ts)
  if (!once && !differ) facts = countFacts(giac, exactBody, P, s.digits, facts);
  const b = build(facts, shape, s.digits, "exact", differ);
  store();
  // G103: an integer past Giac's print limit prints as Integer_too_large_for_display: no exact text, its digits are full.
  // G840: so does a fraction with such a numerator or denominator; it is big too, so Ans continues as a float. The bridge
  // decides (a part without num/den); Giac's word only parts the print limit from bridge-3's cut, which leaves num/den out
  // past 2048 digits (api.cc CUT), far below it: (8/7)^40000, parts of 36,000 digits, prints whole and stays exact.
  const hugePart = value.num === undefined || value.den === undefined;
  const printed = !(shape.kind === "scalar" && (value.kind === "integer" ? value.num === undefined : value.kind === "rational" && hugePart && tooLargeToPrint(exactText)));
  const full = printed && exactText.length <= FULL_EXACT_MAX ? exactText : b.decimal;
  const big = shape.kind === "scalar" && (facts[0]!.big || !printed);
  // G44f1: an erf Giac computed itself (a non-real argument) leaves the value unaudited.
  // G182: an input that runs once cannot be compared again: a past-the-cap term keeps its once beside pastCap
  const why0 = differ ? { differ: true } : facts.some((f) => f.warn) ? whyOf(facts, exactBody) : undefined;
  const why = once && why0?.pastCap ? { ...why0, once: true as const } : why0;
  const shownExact = printed ? exactText : undefined;
  if (!big) return fromBuilt(b, "exact", differ, shownExact, full, why);
  if (s.guardMode === "reeval-float") return viaFloat("float-big", shownExact);
  // Shown from the exact value (already computed); Ans continues as a float. G840: a fraction past the print limit is
  // read from its digits at P and P + 20 (exactFacts), approximate.
  giac.eval(`${ans}:=evalf(${ans},${W})`);
  return fromBuilt(b, "exact-big", !facts[0]!.exact, shownExact, full, why);
}
