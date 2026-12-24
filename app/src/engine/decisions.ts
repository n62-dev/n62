// SPDX-License-Identifier: GPL-3.0-or-later
// G38 (docs/04 2.4 rule 2): the decisions Giac makes inside an exact evaluation at `Digits` (a sign, a place between two
// integers, a branch), and their second run at P + 20 and P + 40. Split out of numeric.ts (G71). Synchronous, UI-free;
// only erasable TypeScript syntax.
import { literalPastCap, literalStart } from "./literalPrec.ts";
import { DOUBLE_DIGITS, doubleChecked, hasFloat, MAX_EVAL_DIGITS, numbersAt, shapeOfValue, size, valuePrecision, withDigits, type ElementFacts, type Giac, type Parts, type Shape } from "./numeric.ts";
import { namePrint } from "./names.ts";
import { callsOf, closing, functionsIn, isError, isName, isNameChar, LIST_TYPE, names, namesIn, numbers, type Quoting, RATIONAL, topLevelArgs, UNCLOSED, walk, withoutStrings } from "./giacPrint.ts";
import { decimalFromString, isZero, type DecimalValue } from "./format.ts";
import { toExactLiterals } from "./exactLiterals.ts";
import { mayStore } from "./stores.ts";
import type { GiacValue } from "./bridge.ts";
import { ESERIES_CUT } from "./eseries.ts";
import { nonReal } from "./complex.ts";
import { finiteLevel } from "./novalue.ts";
import { decisionName } from "./decisionAlias.ts";
import { floatPivotsHold } from "./floatPivots.ts";

const INTEGER = /^\s*\d+\s*$/;

/** G360: every call in `s`, named by its canonical name (decisionAlias.ts: `ceiling` as ceil, `ASIN` as asin), so the
 *  sets below are read under any of Giac's spellings. */
function canonicalCalls(s: string, q: Quoting): { name: string; at: number; open: number; close: number }[] {
  return callsOf(s, undefined, q).map((c) => ({ ...c, name: decisionName(c.name) }));
}

/** G360: the calls in `s` of the functions in `only`, under any of their spellings, each with its canonical name. */
function namedCalls(s: string, only: ReadonlySet<string> | readonly string[], q: Quoting): { name: string; at: number; open: number; close: number }[] {
  const want = new Set(only);
  return canonicalCalls(s, q).filter((c) => want.has(c.name));
}

/**
 * Functions whose result rests on a numeric decision Giac makes at `Digits` inside the exact evaluation: the sign of a
 * value, its place between two integers, or a branch (deep check 2026-10-19 E1). `int`, `sum`, `limit` and `solve`
 * decide signs inside. An input that calls one of them is evaluated again at P + 20 (decideTwice). G360: every set here is
 * read under any of Giac's spellings (decisionAlias.ts: `ceiling`, `CEILING`, `IP`, `LN`), by their canonical names.
 */
export const DECISION_FUNCTIONS: ReadonlySet<string> = new Set([
  "floor", "ceil", "round", "trunc", "frac", "fPart", "iPart", "sign", "Heaviside", "abs", "max", "min", "piecewise", "when",
  "ifte", "int", "integrate", "sum", "limit", "solve",
  // G71's census (tools/probes/tier1-decide.ts): tier-1 functions that decide a sign inside on sin(10^70) at P.
  "arg", "angle", "instphase", "norm", "normalize", "polar", "polar_coordinates", "tri", "dfc", "classes", "Psi",
  // G139: our definitions (homeEval.ts ENGINE_DEFINITIONS, eseries.ts) that compare and floor an exact x inside
  "eseries", "sigfig", "linterp", // G361: linterp compares x with the table's ends (a value or a refusal)
  // G306: an odd root by the sign of its argument (∛ is surd), a quadrant by the signs of y and x, an order by
  // comparisons; surd(sin(10^70),3) is sin(10^70)^(1/3) at Digits 40 and -(-sin(10^70))^(1/3) at 80 (tier1-decide.ts)
  "surd", "atan2", "sort", "SortA", "SortD", "sorta", "sortd", "sortperm",
  // G622: the rank of a float matrix counts the pivots its row reduction keeps, and patch 0068 takes a cancelled one for 0
  // within the rounding of P (rank(approx([[1,1],[1,1+10^-39]])) is 1 at 40 digits, 2 at 60, where the matrix holds 10^-39)
  "rank",
]);

/**
 * G325 (F224, F212): functions whose exact text of a non-real argument rested on a sign Giac decided at `Digits`. asin
 * and acos of a non-real argument whose imaginary part is small beside its real part took a nested complex root whose
 * sign was decided numerically and cancels (asin(sqrt(-2)-10^35): 10^70 against 2; patch 0044 fixes the cause in
 * sqrt), so the text made at Digits 40 was the conjugate of the principal value. They decide only for a non-real
 * argument (nonRealArg), asked only when Giac's text of the result holds i: asin(1/2) = pi/6 costs no call, asin(2)
 * one, and neither is made again. G325f2: acosh too, whose exact text nests the same roots (acosh(sqrt(-2)/10^2000-2)
 * showed = 0.69314718056+3.14159265359*i for 1.31695789692+3.14159265359*i).
 */
const COMPLEX_DECISION_FUNCTIONS: ReadonlySet<string> = new Set(["asin", "acos", "acosh"]); // arcsin, ASIN, …: decisionName

/** G325: Giac's text of the result (`text`) is not real, so a COMPLEX_DECISION_FUNCTIONS call in the input may decide. */
const nonRealText = (text: string): boolean => namesIn(text, "printed").includes("i");

/** G905 (F554, patch 0106): an answer made where Giac's `==` said false with nothing to prove it (`unproved`, its
 *  warning) is refused, unless the answer is itself the open test (the typed block keeps `A==B`; no true or false in
 *  it): then it claims nothing. The false may sit anywhere in the input (or, select, a condition, our definitions). */
export function unprovedRefuses(unproved: boolean, answer: string): boolean {
  if (!unproved) return false;
  const open = answer.includes("==") || answer.includes("<>");
  return !open || namesIn(answer, "printed").some((n) => n === "true" || n === "false");
}

/** G325: `input` calls asin, acos or acosh on an argument `complexArg` finds not real, and `result` is not real. */
function complexDecision(input: string, q: Quoting, result: string, complexArg: (arg: string) => boolean): boolean {
  if (!nonRealText(result)) return false;
  return namedCalls(input, COMPLEX_DECISION_FUNCTIONS, q).some((c) => c.close >= 0 && complexArg(input.slice(c.open + 1, c.close)));
}

/** G325: whether an argument (typed Giac text) is not real: Giac's evalf of it at P digits (MPFR) has an imaginary part,
 *  or no imaginary part can be had (an error decides, as the safe side; complex.ts nonReal). One Giac call per argument,
 *  kept for the input. G325f1: never at the current Digits, a double below 15: an imaginary part under the double's range
 *  (sqrt(-2)*10^-330-2) read as 0 there, so asin and acos of it were no decision and kept the exact text's wrong sign;
 *  MPFR's exponent range holds it at any P. A noise imaginary part of a real argument only costs the second run. */
export function nonRealArg(giac: Giac, P: number): (arg: string) => boolean {
  const known = new Map<string, boolean>();
  return (arg) => {
    const k = known.get(arg);
    if (k !== undefined) return k;
    const r = nonReal(giac, `evalf(${arg},${P})`);
    known.set(arg, r);
    return r;
  };
}

/**
 * G325f1: `input` with the argument of every asin, acos or acosh call that decides (complexDecision) read as its float,
 * `asin(evalf(z))`: MPFR's principal value of a complex float (patch 0005), never Giac's exact text of it. That text
 * nests roots of the argument's squared parts, which cancel: for asin(sqrt(-2)*10^-330-2) its integers pass
 * MAX_EVAL_DIGITS, so no precision we run evaluates it (at 40 and 60 digits it gave ln 2 for 1.31695789692; at 700, 35
 * right digits). Each evalf runs at the Digits of the evaluation it is in, so the agreement check still compares two.
 * Inner calls are read so too; `swap` (a call's name and typed argument) picks which (G325f2: contradictedCall). Null when none is.
 */
export function argumentsAsFloats(
  input: string,
  q: Quoting,
  result: string,
  complexArg: (arg: string) => boolean,
  swap: (name: string, arg: string) => boolean = () => true,
): string | null {
  if (!nonRealText(result)) return null;
  const calls = namedCalls(input, COMPLEX_DECISION_FUNCTIONS, q).filter((c) => c.close >= 0 && complexArg(input.slice(c.open + 1, c.close)) && swap(c.name, input.slice(c.open + 1, c.close)));
  if (!calls.length) return null;
  const marks = calls.flatMap((c) => [{ at: c.open + 1, s: "evalf(" }, { at: c.close, s: ")" }]).sort((a, b) => b.at - a.at);
  let out = input;
  for (const m of marks) out = out.slice(0, m.at) + m.s + out.slice(m.at);
  return out;
}

/** G325f1: argumentsAsFloats of `input` when Giac's exact text of it (`result`, made at P) holds an integer past
 *  MAX_EVAL_DIGITS, which no precision we run evaluates (Home then takes the value on the float path); null otherwise.
 *  Giac's text costs no call; then one per asin, acos or acosh argument. */
export function pastCapFloats(giac: Giac, input: string, result: string, P: number): string | null {
  if (!literalStart(result, P, MAX_EVAL_DIGITS, "printed").unchecked) return null;
  return argumentsAsFloats(input, "typed", result, nonRealArg(giac, P));
}

/** G325f2: Giac's text of a result holds a float and a free name (x+evalf(asin(z))): not a number, so Home runs the
 *  contradictedFloats input again for its text instead of taking the float path. */
export const floatsBesideName = (result: string): boolean => hasFloat(result) && namesIn(result, "printed").some((n) => n !== "i");

/**
 * G325f2 fix rounds 1 and 2: whether Giac's value of one decided call (its name and typed argument: asin, z) is
 * contradicted by MPFR's function of the argument's float: a part of evalf(asin(z)) at P differs from asin(evalf(z)) at
 * P + 20 by more than ten times that route's own change from P to P + 20, plus 10^(3-P) of its size. Giac's evalf of
 * its exact text of the call nests roots that cancel to the same wrong value at both precisions
 * (evalf(asin(sqrt(-2)*10^-330-2)) showed ln 2 for 1.31695789692 with 40 digits): then the float is the value. Near ±1
 * the argument's float loses digits instead (acosh(1/2+i/10^20) kept 9 of its tiny real part, which Giac's ln form has
 * whole; asin(-1-10^-30+i/10^40) none), so a route that changes much contradicts nothing. Per call, never on the whole
 * result: a non-number (x+evalf(asin(z))) or a list compares no truth value. A call that stores is not run (true); a
 * check with no truth value (a free name in the argument) keeps Giac's value; an error takes the float. One evaluation
 * per call, kept for the input.
 */
export function contradictedCall(giac: Giac, P: number, restore: number): (name: string, arg: string) => boolean {
  const known = new Map<string, boolean>();
  return (name, arg) => {
    const call = `${name}(${arg})`;
    const k = known.get(call);
    if (k !== undefined) return k;
    const e = toExactLiterals(call);
    const f = toExactLiterals(`${name}(evalf(${arg}))`);
    const part = (p: string): string => `abs(${p}(pasfg)-${p}(pasfb))<=10*abs(${p}(pasfa)-${p}(pasfb))+10^(${3 - P})*abs(pasfb)`;
    const run = `Digits:=${P}:;pasfg:=evalf(${e}):;pasfa:=evalf(${f}):;Digits:=${P + 20}:;pasfb:=evalf(${f}):;[${part("re")} and ${part("im")},purge(pasfg,pasfa,pasfb)][0]`;
    const kept = mayStore(call) ? null : withDigits(giac, P + 20, restore, () => giac.eval(run));
    if (kept !== null && !kept.endsWith(",true") && !kept.endsWith(",false")) giac.eval("purge(pasfg,pasfa,pasfb)");
    const r = kept === null || kept.endsWith(",false") || isError(kept);
    known.set(call, r);
    return r;
  };
}

/** G325f2: argumentsAsFloats of `input` (typed) for the calls whose Giac value contradictedCall finds wrong, when Giac's
 *  text of it (`result`) holds a float (evalf, approx); null when none is. One call per asin, acos or acosh argument
 *  (nonRealArg), then one per decided call (contradictedCall; pass both to share them between inputs). */
export function contradictedFloats(
  giac: Giac,
  input: string,
  result: string,
  P: number,
  restore: number,
  complexArg = nonRealArg(giac, P),
  contradicted = contradictedCall(giac, P, restore),
): string | null {
  return hasFloat(result) ? argumentsAsFloats(input, "typed", result, complexArg, contradicted) : null;
}

/** A comparison operator (`<`, `>`, `<=`, `>=`, `==`, `!=`, `<>`) at `k` in `s`, with its length; 0 when there is none.
 *  `->` and `=>` are not comparisons. */
function comparisonAt(s: string, k: number): number {
  const two = s.slice(k, k + 2);
  if (two === "<=" || two === ">=" || two === "==" || two === "!=" || two === "<>") return 2;
  const c = s.charAt(k);
  if (c === "<") return 1;
  if (c === ">" && s.charAt(k - 1) !== "-" && s.charAt(k - 1) !== "=") return 1;
  return 0;
}

/** The input holds a comparison outside strings. */
function hasComparison(input: string, q: Quoting): boolean {
  const s = withoutStrings(input, '""', q);
  for (let k = 0; k < s.length; k++) if (comparisonAt(s, k)) return true;
  return false;
}

/** Functions that map rationals to rationals and decide on rationals only (exactly, at any Digits). */
const RATIONAL_FUNCTIONS: ReadonlySet<string> = new Set([
  "sum", "product", "floor", "ceil", "round", "trunc", "frac", "fPart", "iPart", "sign", "abs", "max", "min", "piecewise", "when",
  "ifte", "irem", "iquo", "gcd", "lcm", "comb", "factorial", "pasmod", "eseries", "sigfig", "linterp",
  "sort", "SortA", "SortD", "sorta", "sortd", "sortperm", // G306: an order of rationals, decided exactly
]);

/**
 * Every atom of `expr` (decimals already exact) is rational, so Giac's decisions in it are exact and Digits plays no
 * part: integers, the RATIONAL_FUNCTIONS, the bound variable of a finite sum or product, and powers whose exponent
 * holds no `/` (`1.1^k`, `2^-3`; not `2^(1/2)`). `sum(1/k,k,1,1000)` needs no second run; `sum(1/k^2,k,1,inf)`
 * (a name, inf) and anything with pi, sqrt or a stored name does.
 */
export function rationalOnly(expr: string, q: Quoting): boolean {
  if (expr.includes('"') || /[.]/.test(expr)) return false;
  if (!functionsIn(expr, q).every((f) => RATIONAL_FUNCTIONS.has(decisionName(f)))) return false;
  const bound = new Set<string>();
  for (const { open, close } of namedCalls(expr, ["sum", "product"], q)) {
    if (close < 0) return false;
    const args = topLevelArgs(expr.slice(open + 1, close), q);
    if (args.length !== 4 || !isName(args[1]!.trim())) return false;
    if (!INTEGER.test(args[2]!.replace(/^\s*-/, "")) || !INTEGER.test(args[3]!.replace(/^\s*-/, ""))) return false;
    bound.add(args[1]!.trim());
  }
  // G306: `list[` is Giac's list type (the keys' braces), no name
  for (const n of names(expr, q)) if (!n.call && !bound.has(n.name) && !expr.startsWith(LIST_TYPE, n.at)) return false;
  // A power's exponent: a parenthesised one holding `/`, or a name that is not a bound variable, can be irrational.
  for (let at = expr.indexOf("^"); at >= 0; at = expr.indexOf("^", at + 1)) {
    const open = at + 1 + (expr.slice(at + 1).length - expr.slice(at + 1).trimStart().length);
    if (expr.charAt(open) !== "(") continue;
    const close = closing(expr, open, q);
    if (close < 0 || expr.slice(open + 1, close).includes("/")) return false;
  }
  return true;
}

/** G48: a name the input calls is a stored function whose printed definition rests on a decision, directly or through
 *  another stored function (recursion ends: a name being visited counts as not deciding). */
export function decidingStored(giac: Giac): (name: string) => boolean {
  const known = new Map<string, boolean>();
  const decides = (name: string): boolean => {
    const k = known.get(name);
    if (k !== undefined) return k;
    known.set(name, false);
    const def = namePrint(giac, name);
    const r = def !== `'${name}'` && /->/.test(def) && restsOnDecision(def, "printed", "", decides);
    known.set(name, r);
    return r;
  };
  return decides;
}

/** The result of `input` (printed as `result`) may rest on a decision Giac made at `Digits`: the input calls a
 *  decision function, or a name that is not a Giac built-in (`stored`: a stored function's body may decide,
 *  `f(x):=floor(x*10^12)` then `f(sin(10^60))`), or holds a comparison, or the result holds `abs(` (sqrt of an even
 *  power comes back as one), or a root of an even power (evenPowerRoot), or a logarithm of an integer power (logOfPower), or calls asin, acos or acosh on an argument that
 *  `complexArg` finds not real (G325, nonRealArg; none without it). An input of rationals only (rationalOnly) decides
 *  exactly. */
export function restsOnDecision(
  input: string,
  q: Quoting,
  result: string,
  stored: (name: string) => boolean = () => false,
  complexArg: (arg: string) => boolean = () => false,
): boolean {
  if (rationalOnly(input, q)) return false;
  const calls = functionsIn(input, q);
  if (calls.some((f) => DECISION_FUNCTIONS.has(decisionName(f))) || hasComparison(input, q) || result.includes("abs(") || evenPowerRoot(input, q) || logOfPower(input, q)) return true;
  return calls.some(stored) || complexDecision(input, q, result, complexArg);
}

/** `s` holds a power with an even integer exponent (`^2`, `^(4)`, `^-2`, `^(-2)`; not `^0`, `^(2/3)`, `^2.5`), by the
 *  number reader (which reads the number without its sign). `any` (G306): an integer exponent but 0 and 1 (`^3`, `^-1`)
 *  over a base that is no number literal (10^1000 has an exact sign). */
function holdsEvenPower(s: string, q: Quoting, any = false): boolean {
  for (const n of numbers(s, q)) {
    if (n.exp !== undefined || n.mant.includes(".")) continue;
    const lead = s.slice(Math.max(0, n.at - 3), n.at);
    const bracketed = lead.endsWith("^(") || lead.endsWith("^(-");
    if (bracketed ? !s.startsWith(")", n.end) : !lead.endsWith("^") && !lead.endsWith("^-")) continue;
    const v = BigInt(n.mant);
    const caret = n.at - (bracketed ? (lead.endsWith("^(-") ? 3 : 2) : lead.endsWith("^-") ? 2 : 1);
    if (any ? (v > 1n || (v === 1n && lead.endsWith("-"))) && !numberBase(s, caret) : v > 0n && v % 2n === 0n) return true;
  }
  return false;
}

/** G306: the base of the power whose `^` is at `caret` in `s` is a number literal (`10^1000`, `2.5^3`), not a name
 *  that ends in digits (`w2^3`). */
function numberBase(s: string, caret: number): boolean {
  let k = caret;
  while (k > 0 && ((s.charAt(k - 1) >= "0" && s.charAt(k - 1) <= "9") || s.charAt(k - 1) === ".")) k--;
  return k < caret && !isNameChar(s.charAt(k - 1));
}

/** G306: the logarithms whose argument Giac splits by a sign it decides at Digits: ln(x^2) is 2*ln(x) when x looks
 *  positive at 40 digits (ln(sin(10^70)^2) showed ≈ -3.81974684575+6.28318530718*i), log10 and logb the same (`\log_{2}`
 *  is ln(…)/ln(2)). */
const LOGS = ["ln", "log", "log10", "logb"];

/** G306: a logarithm (LOGS) whose argument holds a power with an integer exponent but 0 and 1, odd or even
 *  (ln(x^3) is 3*ln(x), on the other side of the cut for a negative x). */
export function logOfPower(input: string, q: Quoting): boolean {
  return namedCalls(input, LOGS, q).some((c) => c.close >= 0 && holdsEvenPower(logArg(input.slice(c.open + 1, c.close), q), q, true));
}

/** The argument of a logarithm's call text: logb's first, the whole text otherwise. */
function logArg(inner: string, q: Quoting): string {
  return topLevelArgs(inner, q)[0] ?? inner;
}

/** G156: a `sqrt(` whose argument holds an even power, or a `^(1/2)` in an input that holds one. Giac takes the root
 *  of a square by the sign of its base at Digits (sqrt(sin(10^100)^2) printed sin(10^100) at P = 40, with no abs( and
 *  no decision function), so the result rests on a decision. */
export function evenPowerRoot(input: string, q: Quoting): boolean {
  return callsOf(input, ["sqrt"], q).some((c) => c.close >= 0 && holdsEvenPower(input.slice(c.open + 1, c.close), q)) || halfOfEvenPower(input, q);
}

/** A `^(1/2)` in an input that holds an even power (evenPowerRoot's second form). */
function halfOfEvenPower(input: string, q: Quoting): boolean {
  const half = [...numbers(input, q)].some((n) => n.mant === "1" && n.exp === undefined && input.startsWith("^(", n.at - 2) && input.startsWith("/2)", n.end));
  return half && holdsEvenPower(input, q);
}

/** `seg` holds a comparison outside its brackets and strings. */
function topComparison(seg: string): boolean {
  return walk(seg, 0, (k, depth) => depth === 0 && comparisonAt(seg, k) > 0, "typed") >= 0;
}

/**
 * G156: the texts the decisions of `expr` are made on: the arguments of a decision function (abs included; asin and
 * acos of an argument `complexArg` finds not real when `text` is not real, G325) and of a stored function that decides (`stored`, decidingStored), each argument
 * or bracket (and `expr` itself) with a comparison at its top, the argument of a sqrt over an even power and of a logarithm over an integer power (G306, logOfPower), and all of `expr` for a ^(1/2) over one or for an abs( Giac
 * printed (`text`) that `expr` does not call. A literal outside them (`sign(x)+10^2000`) is no decision's.
 */
export function decisionArgs(expr: string, text: string, stored: (name: string) => boolean, complexArg: (arg: string) => boolean = () => false): string[] {
  const named = new Map(canonicalCalls(expr, "typed").map((c) => [c.open, c.name]));
  const opens: number[] = [];
  walk(expr, 0, (k, _d, ch) => void ("([{".includes(ch) && opens.push(k)), "typed");
  const out = topComparison(expr) ? [expr] : [];
  for (const open of opens) {
    const close = closing(expr, open, "typed");
    if (close < 0) return [expr];
    const inner = expr.slice(open + 1, close);
    const args = topLevelArgs(inner, "typed");
    const name = named.get(open);
    const decides = name !== undefined && (DECISION_FUNCTIONS.has(name) || (COMPLEX_DECISION_FUNCTIONS.has(name) && nonRealText(text) && complexArg(inner)) || (name === "sqrt" && holdsEvenPower(inner, "typed")) || (LOGS.includes(name) && holdsEvenPower(logArg(inner, "typed"), "typed", true)) || stored(name));
    out.push(...(decides ? args : args.filter(topComparison)));
  }
  if (halfOfEvenPower(expr, "typed") || (text.includes("abs(") && ![...named.values()].includes("abs"))) out.push(expr);
  return out;
}

/** A quantity whose sign (`zero`), distance to the nearest integer (`int`) or to the nearest half-integer (`half`)
 *  decides a discrete result. */
interface Cut {
  q: string;
  kind: "zero" | "int" | "half";
  /** The call it decides (floor, ceil, trunc, iPart, frac, fPart, sign): its name and [start, end) in the input. */
  call?: { name: string; at: [number, number] };
}

/** The one top-level comparison of `seg` as `(lhs)-(rhs)`; null when it has none or more than one. */
function comparisonCut(seg: string): string | null {
  let at = -1;
  let len = 0;
  let twice = false;
  const end = walk(seg, 0, (k, depth, ch) => {
    if (depth !== 0 || ch === "(" || k < at + len) return false;
    const n = comparisonAt(seg, k);
    if (!n) return false;
    if (at >= 0) return (twice = true);
    at = k;
    len = n;
    return false;
  }, "typed");
  if (twice || end === UNCLOSED) return null;
  if (at < 0) return null;
  const lhs = seg.slice(0, at).trim();
  const rhs = seg.slice(at + len).trim();
  return lhs && rhs ? `(${lhs})-(${rhs})` : null;
}

/** The cuts of every discrete decision in `expr`: floor, ceil, trunc, iPart, frac, fPart (an integer), round and
 *  sigfig (a half-integer), sign, Heaviside, eseries and every comparison (zero); the two-argument trunc(x,n) cuts
 *  x·10^n at an integer.
 *  abs, max and min are continuous: a wrong branch at a tie gives the same value, and away from one the second
 *  evaluation finds it. */
export function decisionCuts(expr: string): Cut[] {
  const cuts: Cut[] = [];
  const segments = [expr];
  const named = new Map(canonicalCalls(expr, "typed").map((c) => [c.open, c]));
  const opens: number[] = [];
  walk(expr, 0, (k, _d, ch) => void (ch === "(" && opens.push(k)), "typed");
  for (const open of opens) {
    const close = closing(expr, open, "typed");
    if (close < 0) continue;
    const args = topLevelArgs(expr.slice(open + 1, close), "typed");
    segments.push(...args);
    const c = named.get(open);
    const name = c?.name;
    const call = c ? { name: c.name, at: [c.at, close + 1] as [number, number] } : undefined;
    if ((name === "floor" || name === "ceil" || name === "trunc" || name === "iPart" || name === "frac" || name === "fPart") && args.length === 1) {
      cuts.push({ q: args[0]!, kind: "int", call });
    } else if (name === "trunc" && args.length === 2) {
      cuts.push({ q: `(${args[0]!})*10^(${args[1]!})`, kind: "int" });
    } else if (name === "round" && (args.length === 1 || args.length === 2)) {
      cuts.push({ q: args.length === 1 ? args[0]! : `(${args[0]!})*10^(${args[1]!})`, kind: "half" });
    } else if (name === "sign" && args.length === 1) cuts.push({ q: args[0]!, kind: "zero", call });
    // Heaviside(0) has no value to put in its place (conventions differ): a proven tie on it stays ⚠.
    else if (name === "Heaviside" && args.length === 1) cuts.push({ q: args[0]!, kind: "zero" });
    // G139: our definitions' one decision each. sigfig(x,n) rounds |x|·10^k, k = n-1-p, at a half-integer (|x| as
    // sign(x)·x, as sigfig takes it); eseries(n,x) picks by the sign of the helper's v (eseries.ts ESERIES_CUT). A tie
    // Giac proves comes back exact and is no hit; an unproven one is refused, as any.
    else if (name === "sigfig" && args.length === 2) {
      const a = `sign(${args[0]!})*(${args[0]!})`;
      cuts.push({ q: `${a}*10^((${args[1]!})-1-floor(log10(${a})))`, kind: "half" });
    } else if (name === "eseries" && args.length === 2) cuts.push({ q: `${ESERIES_CUT}(${args[0]!},${args[1]!})[4]`, kind: "zero" });
  }
  for (const seg of segments) {
    const q = comparisonCut(seg);
    if (q) cuts.push({ q, kind: "zero" });
  }
  return cuts;
}

/**
 * The decisions of `expr` that sit on their cut: the quantity is not an exact rational, and its distance to the cut
 * does not agree with itself at P + 20 and P + 40 digits (it is 0, or below the noise of both). Giac then decides by
 * its rounding error, and both precisions can agree on a wrong text. Only a distance Giac proves to be 0 (`simplify` or
 * `normal` gives 0) is a tie: `tie` is `expr` with every such floor, ceil, iPart, frac, fPart and sign call replaced
 * by its value exactly on the cut (floor(1) = trunc(1) = 1, sign(0) = 0). Any other hit is `undecided`: the distance may be tiny
 * and not 0 (`floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2-10^-100)` is 0, Giac gives 0 at 40 and 60 digits and 1 at
 * 80), so neither text can be trusted. So is a proven tie on a comparison or a round (no value to put in its place).
 * `floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2)` (exactly 1) is undecided too: Giac does not prove the sum is 1/2.
 * A quantity that is not a real number (a free name, a bound variable) is skipped. `P`: the base of the two precisions
 * (decideTwice's, raised for a long literal, G156).
 */
export function onCut(giac: Giac, expr: string, digits: number, restore: number, P = valuePrecision(digits)): { tie: string } | Undecided | null {
  if (/:=|=>/.test(expr) || callsOf(expr, ["sto"], "typed").length) return null;
  const cuts = decisionCuts(expr);
  if (!cuts.length) return null;
  return withDigits(giac, P + 40, restore, () => {
    const hits: { cut: Cut; n: string; proven: boolean }[] = [];
    try {
      for (const c of cuts) {
        const h = cutHit(giac, c, P);
        if (h) hits.push(h);
      }
    } finally {
      giac.eval("purge(pasbx)");
    }
    return tieOf(expr, hits);
  });
}

/** onCut's answer from the decisions that sat on their cut (`hits`). */
function tieOf(expr: string, hits: readonly { cut: Cut; n: string; proven: boolean }[]): { tie: string } | Undecided | null {
  if (!hits.length) return null;
  // G57: a tie Giac cannot prove is refused; a proven one with no value to put in its place stays ⚠.
  if (hits.some((h) => !h.proven)) return { undecided: true, refused: true };
  if (hits.some((h) => !h.cut.call || !RATIONAL.test(h.n))) return { undecided: true };
  // Outermost calls first; one inside a replaced call goes with it.
  const calls = hits.map((h) => ({ ...h.cut.call!, n: h.n })).sort((u, v) => u.at[0] - v.at[0] || v.at[1] - u.at[1]);
  let tie = "";
  let k = 0;
  for (const c of calls) {
    if (c.at[0] < k) continue;
    const value = c.name === "frac" || c.name === "fPart" || c.name === "sign" ? "0" : c.n;
    tie += `${expr.slice(k, c.at[0])}(${value})`;
    k = c.at[1];
  }
  return { tie: tie + expr.slice(k) };
}

/** A decimal as n / 10^k. */
function scaled(v: DecimalValue): { n: bigint; k: number } {
  if (isZero(v)) return { n: 0n, k: 0 };
  const k = v.digits.length - (v.exp + 1);
  const d = BigInt(v.digits) * 10n ** BigInt(Math.max(0, -k));
  return { n: v.neg ? -d : d, k: Math.max(0, k) };
}

/** ⌊n / 10^k⌋. */
function floorOf(x: { n: bigint; k: number }): bigint {
  const q = 10n ** BigInt(x.k);
  const f = x.n / q;
  return x.n < 0n && f * q !== x.n ? f - 1n : f;
}

/** |a - b| < |b|/2: the distance to the cut agrees with itself at the two precisions. */
function agrees(a: DecimalValue, b: DecimalValue): boolean {
  const A = scaled(a);
  const B = scaled(b);
  const k = Math.max(A.k, B.k);
  const at = (x: { n: bigint; k: number }): bigint => x.n * 10n ** BigInt(k - x.k);
  const d = at(A) - at(B);
  const m = at(B);
  return 2n * (d < 0n ? -d : d) < (m < 0n ? -m : m);
}

/**
 * G103: one cut of onCut through bridge-3: the quantity (stored in pasbx) with its digits at P + 20, its nearest cut n
 * from them (here, not by Giac's round or floor: away from the cut any n gives a distance that agrees with itself), and
 * the distance pasbx - n at P + 20 and P + 40 (bridge-3's at[]), compared here. Two calls, a third and a fourth only to
 * prove a tie; null when the decision is not on its cut, or cannot be on one (a rational quantity or distance, no real
 * number).
 */
function cutHit(giac: Giac, c: Cut, P: number): { cut: Cut; n: string; proven: boolean } | null {
  const value = (text: string, precisions: readonly number[]): GiacValue => giac.value(text, precisions);
  const exactly = (v: GiacValue): boolean => isError(v.text) || v.kind === "integer" || v.kind === "rational";
  const real = (v: GiacValue, prec: number): DecimalValue | null => {
    const at = v.at?.[String(prec)];
    const re = at?.length === 1 ? decimalFromString(at[0]![0], P + 60) : null;
    return re && at![0]![1] === "0" ? re : null;
  };
  const x = value(`pasbx:=(${c.q})`, [P + 20]);
  if (exactly(x)) return null;
  const x20 = real(x, P + 20);
  if (!x20) return null;
  // G103f1: the powers of ten below grow with the exponent (floor(exp(10^8)) made a BigInt of 43 million digits, past
  // the deadline, and past V8's limit a RangeError). With no fractional digit known, or a distance out of reach, the
  // place is not known: an unproven hit, refused as an unproven tie is.
  const unknown = { cut: c, n: "", proven: false };
  if (c.kind !== "zero" && !isZero(x20) && x20.exp >= P + 20) return unknown;
  // the nearest integer, ⌊x + 1/2⌋ = ⌊⌊2x + 1⌋ / 2⌋, or the nearest half-integer ⌊x⌋ + 1/2; for a quantity below
  // 10^-(P+60) they are 0 (the distance is then the quantity, out of reach below) and ±1/2, with no power of ten
  const nearOf = (kind: "int" | "half"): string => {
    if (!isZero(x20) && x20.exp < -(P + 60)) return kind === "int" ? "0" : x20.neg ? "-1/2" : "1/2";
    const s = scaled(x20);
    if (kind === "half") return `${(2n * floorOf(s) + 1n).toString()}/2`;
    const twice = floorOf({ n: 2n * s.n + 10n ** BigInt(s.k), k: s.k });
    return (twice >= 0n ? twice / 2n : -((1n - twice) / 2n)).toString();
  };
  const near = c.kind === "zero" ? "0" : nearOf(c.kind);
  const d = value(`pasbx-(${near})`, [P + 20, P + 40]);
  if (exactly(d)) return null;
  const a = real(d, P + 20);
  const b = real(d, P + 40);
  if (!a || !b) return null;
  if ([a, b].some((v) => !isZero(v) && Math.abs(v.exp) > P + 60)) return unknown;
  if (agrees(a, b)) return null;
  // The tie must be proven: a distance below the noise of both precisions need not be 0.
  const proven = ["simplify", "normal"].some((f) => giac.eval(`${f}(pasbx-(${near}))`).trim() === "0");
  return { cut: c, n: near, proven };
}

/** A decision that did not hold. `refused` (G57): the two precisions printed different texts, or the decision sits on
 *  a cut Giac cannot prove a tie on, so any value shown would be a guess and the result is refused (`error.undecided`);
 *  without it (a higher precision failed to run, a proven tie with no value to put in its place) the result is ⚠.
 *  `branch` (G325): refused because an asin or acos of a non-real argument holds a literal past the cap (no precision
 *  decides its branch), so Home refuses it before G187's size check of a power over it (homeEval.ts), which read that
 *  exact text until Home's 1.5 s clock stopped it ((10^1000)^asin(sqrt(-2)-10^1000)). */
export type Undecided = { undecided: true; refused?: true; branch?: true };

/** What the second decision found: the text stands (`from` set when it is another evaluation's, stored in `pasdec2`,
 *  which the caller purges, with its `value` from bridge-3), or the evaluations disagree (`undecided`). */
export type Decision = { text: string; from?: string; value?: GiacValue } | Undecided;

/**
 * G38 (docs/04 2.4 rule 2): `expr`, whose exact evaluation at P printed `text`, is computed again at P + 20 and must
 * print the same; if not, once more at P + 40, and the P + 20 and P + 40 texts must agree (the P + 40 value is kept in
 * `pasdec2`). An agreed text keeps its mark (a rational one stays `=`). A floor, ceil, iPart, frac, fPart or sign that
 * sits on its cut (onCut) takes the value it has exactly there when Giac proves the tie; an unproven one is undecided,
 * because Giac decides it by its rounding error and both precisions can agree on a wrong text. G57: an undecided result
 * whose texts differ or whose tie is unproven is `refused`. G156: P + 20 and P + 40 are counted from G141's raised
 * start when the input holds a long exact literal (a literal past the cap refuses a number).
 */
export function decideTwice(giac: Giac, expr: string, text: string, digits: number, restore: number, climb = false): Decision {
  // G156: a long exact literal raises the base as it raises the agreement check's start (G141, literalStart): at P + 20
  // and P + 40 a 101-digit 10^100 is rounded, and both took the same wrong sign of sin(10^100) (abs(sin(10^100)) showed
  // ≈ -0.372376123661). A literal past the cap in a text a decision is made on (decisionArgs) refuses the result: no
  // precision we run holds it (`sin(10^2000)>0` printed false or true at P, a name in a branch or not); one elsewhere
  // (`sign(x)+10^2000`) decides as before. With a raised base, a run that fails (the budget) refuses too. The P text's
  // integers raise it as well (a stored 10^100: abs(sin(w)) prints sin(1000…0)), but refuse nothing: a long integer
  // there may be the value itself (sign(…)*factorial(500)).
  const P0 = valuePrecision(digits);
  const typed = literalStart(expr, P0, MAX_EVAL_DIGITS, "typed");
  // G307 fix round 2: a huge power of pi or exp counts here (literalPastCap), though the value's start leaves it out
  const pastCap = (a: string): boolean => literalPastCap(a, P0, MAX_EVAL_DIGITS, "typed");
  const complexArg = nonRealArg(giac, P0);
  if (pastCap(expr) && decisionArgs(expr, text, decidingStored(giac), complexArg).some(pastCap)) {
    const argOf = (c: { open: number; close: number }): string => expr.slice(c.open + 1, c.close);
    const calls = namedCalls(expr, COMPLEX_DECISION_FUNCTIONS, "typed").filter((c) => c.close >= 0);
    const branch = nonRealText(text) && calls.some((c) => pastCap(argOf(c)) && complexArg(argOf(c)));
    return branch ? { undecided: true, refused: true, branch: true } : { undecided: true, refused: true };
  }
  const printed = literalStart(text, P0, MAX_EVAL_DIGITS, "printed");
  // G358: with `climb` (the exact run found no number at P0), a text that is MPFR's infinity at P0 because a quantity
  // cancels to 0 there is decided again from the first level where it is finite, as its value is (finiteLevel):
  // 2*ln(tanh(100)-1), from ln((tanh(100)-1)^2) with the sign of tanh(100)-1 (-2.8E-87) taken at P0, P0 + 20 and P0 + 40,
  // where it is 0, gave -398.613705639+6.28318530718*i. Not asked otherwise: an exact text may be slow to evaluate.
  const finite = climb ? finiteLevel(giac, `(${text})`, text, P0, () => false) : null;
  const P = Math.max(typed.at, printed.unchecked ? P0 : printed.at, typeof finite === "number" ? finite : 0);
  const failed: Undecided = P > P0 ? { undecided: true, refused: true } : { undecided: true };
  // G806: whether a run's float row reduction (rank, det) decided a pivot within the rounding of its entries (patch
  // 0071's warning), read after the run's last call
  let rounded = false;
  const heard = <T>(t: T): T => ((rounded = giac.roundedPivot?.() ?? false), t);
  // G103: the P + 20 text is only compared, so it goes through bridge-3 (nothing stored, nothing to purge; no `=` read
  // as a store, as giac_eval's equaltosto would). A print bridge-3 cut at 2 kB is read whole.
  const compared = (d: number): string | null =>
    withDigits(giac, d, restore, () => {
      const v = heard(giac.value(`(${expr})`, []));
      if (isError(v.text)) return null;
      return v.cut ? heard(giac.eval(`(${expr})`)) : v.text;
    });
  // The P + 40 text may be kept: in pasdec2, which the caller reads and purges when `from` names it.
  let pasdec2 = false;
  // G103: with its value (bridge-3), which the caller reads instead of Ans's print (`value` of the decision)
  let keptValue: GiacValue | undefined;
  const kept = (e: string): string | null =>
    withDigits(giac, P + 40, restore, () => {
      pasdec2 = true;
      const v = heard(giac.value(`pasdec2:=(${e})`, [], true)); // G187: with its tree (homeEval.ts powerPastRange)
      keptValue = v;
      if (isError(v.text)) return null;
      return v.cut ? giac.eval("pasdec2") : v.text;
    });
  const decided = (d: Decision): Decision => {
    if (pasdec2 && ("undecided" in d || d.from === undefined)) giac.eval("purge(pasdec2)");
    return d;
  };
  const t2 = compared(P + 20);
  // G806 (docs/04 2.4 rule 2): texts that agree on a pivot the rounding decided at the higher run are no decision: the
  // rank of e^M (entries near 1E466, small directions that need 1400 digits) was 1 at every precision we run (right 3).
  // ⚠ without a count, never refused: the text is Giac's answer at the precision, not a guess between two.
  let out: Decision;
  if (t2 === text) out = rounded ? { undecided: true } : { text };
  else {
    const t3 = t2 === null ? null : kept(expr);
    out = t3 !== null && t3 === t2 ? (rounded ? { undecided: true } : { text: t3, from: "pasdec2", value: keptValue! }) : t3 !== null ? { undecided: true, refused: true } : failed;
  }
  // G845 (F530): a rank the agreed precisions both count from a pivot the rounding made (one far above patch 0071's
  // window, after a cancellation) is ⚠ without a count, as G806's: its pivots must hold between those precisions
  if (!("undecided" in out) && !floatPivotsHold(giac, expr, t2 === text ? P : P + 20, t2 === text ? P + 20 : P + 40, restore)) out = { undecided: true };
  if ("undecided" in out) return decided(out);
  const cut = onCut(giac, expr, digits, restore, P);
  if (!cut) return decided(out);
  if ("undecided" in cut) return decided(cut);
  const tie = kept(cut.tie);
  return decided(tie === null || hasFloat(tie) ? out : { text: tie, from: "pasdec2", value: keptValue! });
}

/**
 * G71 (F59): `expr` evaluated with a double (Digits ≤ 14) into `name`, for an input whose evaluations at P and at W are
 * both errors. A function with no MPFR path (BesselJ, Airy_Ai) is an error at Digits > 14 ("Bad Argument Value") as
 * soon as a decision or a comparison needs its value (`round(BesselJ(1,2))`, `BesselJ(1,2)>0.5`); alone it stays as
 * text and doubleFallback reads it. Every decision is then made at the double and nothing confirms it: a number comes
 * back as facts with warn "unaudited" (its digits are the double's, at most DOUBLE_DIGITS), any other result (true,
 * false) as its text. Null when the double fails too, or when it gives no number and no plain text (a symbolic
 * result keeps the error). G782 fix round 2: when `expr` has a number at P after all (the runs at P and W were stopped
 * by the clock under load, not refused), a double that differs from it confirms only the digits the two share
 * (numeric.ts doubleChecked; student_icdf(i,0.5) showed 12 digits of noise here, 2 on the exact path).
 */
export function decidedAtDouble(
  giac: Giac,
  name: string,
  expr: string,
  digits: number,
): { facts: ElementFacts[]; shape: Shape } | { text: string } | null {
  const out = atDoubleOnly(giac, name, expr, digits);
  if (!out || !("facts" in out)) return out;
  const { parts, facts, shape } = out;
  const P = valuePrecision(digits);
  const v = withDigits(giac, P, digits, () => giac.value(`pasdp:=(${expr})`, [P]));
  giac.eval("purge(pasdp)");
  const s = shapeOfValue(v);
  const M = s && s.kind === shape.kind && size(s) === size(shape) ? numbersAt(v, P, P + 2, size(s)) : null;
  return { facts: M ? doubleChecked(M.map((m) => ({ ...m, double: true as const })), facts, () => parts) : facts, shape };
}

function atDoubleOnly(giac: Giac, name: string, expr: string, digits: number): { facts: ElementFacts[]; shape: Shape; parts: Parts[] } | { text: string } | null {
  return withDigits(giac, DOUBLE_DIGITS, digits, () => {
    // G103: stored and read in one call (bridge-3)
    const v = giac.value(`${name}:=(${expr})`, [DOUBLE_DIGITS]);
    if (v.kind === "error") return null;
    const t = v.text;
    const shape = shapeOfValue(v);
    const parts = shape ? numbersAt(v, DOUBLE_DIGITS, DOUBLE_DIGITS, size(shape)) : null;
    if (shape && parts) {
      const facts = parts.map((v): ElementFacts => ({ value: { re: v.re, im: v.im }, exact: false, reliableDigits: Math.min(digits, DOUBLE_DIGITS), warn: "unaudited", big: false }));
      return { facts, shape, parts };
    }
    return t.trim() === "true" || t.trim() === "false" ? { text: t.trim() } : null;
  });
}
