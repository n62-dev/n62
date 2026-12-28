// SPDX-License-Identifier: GPL-3.0-or-later
// G39 (deep check 2026-10-19 E2, E6, E9): Giac answers some inputs with a number for something that does not exist: the
// principal value of a divergent integral (∫₋₁¹ 1/x = 0), the Abel sum of a divergent series (Σ cos k = −1/2), and
// unevaluated words (`bounded_function(2)` for lim sin x). Rule (default, deep check 2026-10-19): such a number is
// refused, by the cheapest necessary check Giac offers, and Giac's own `undef` for the same kinds gets the same message:
// - a series Σ t over k up to ±∞ with a finite result: the term must tend to 0 (`limit(t,k,inf)` is 0);
// - an integral ∫ f dx over [a, b] with a finite result: near each real singular point of f inside [a, b] (`singular`,
//   and for a periodic f its shifts by the period) ∫|f| must be finite. The window is the point ± 1, cut to [a, b], so a
//   conditionally convergent integral (∫₀^∞ sin x / x) is not refused for its tail, which is not the singular point.
// - G618 (F432): a series up to ±∞ of a rational term (or (−1)^k times one) is checked against its own terms
//   (sumcheck.ts): an infinity for a series that converges, or a closed form the terms' estimate contradicts, is
//   refused "sumUnchecked" (Giac's sum of a rational function is wrong for some; G619 has the causes).
// Only inputs that hold one of these calls pay. An integral with a name besides its variable (a free name, or the
// variable of an enclosing integral) pays for sampledCheck (G771): a free name at four values, an enclosing variable at
// two points (two checks each; two for an enclosing variable alone); any other integral pays for the second integral only
// when f has a real singular point in [a, b]. The integral check reads its variable free of the user's assumption (G615:
// f is rewritten to the bound name pask_, so assume(x>0) does not hide a pole). The checks run next to the engine, synchronously; only erasable TypeScript syntax.
import type { IndexRefusal } from "./listIndex.ts";
import { hasFloat, valuePrecision, withDigits, type Giac } from "./numeric.ts";
import { namesOf } from "./lname.ts";
import { callsOf, functionsIn, isError, isName, isTimeout, mapNames, splitList, topLevelArgs, wordsOf, type Quoting } from "./giacPrint.ts";
import { OUR_BOUND } from "./ourNames.ts";
import { statsRefusal, type StatsRefusal } from "./stats.ts";
import { wordRefusal, type WordRefusal } from "./wordOps.ts";
import { decisionName } from "./decisionAlias.ts";
import { namePrint, PERIODIC, type SpellingRefusal } from "./names.ts";
import { sumRefuted } from "./sumcheck.ts";
import { laterMembers, noFiniteValue } from "./trigFamily.ts";

/** Why a result is refused; the UI shows `error.<code>` from the i18n table (enEngine.ts). */
/** `undecided` (G57) comes from decisions.ts decideTwice: a decision on a cut Giac cannot make. `divisionByZero`,
 *  `overflow` and `noValue` (G78) come from novalue.ts: a value through an infinity, or a number asked for and not found;
 *  `underflow` (G84) too: a value that reads as 0 while Giac's exact answer is not 0. `notSquare` (G97) comes from
 *  nonsquare.ts: a power, inverse or division of a matrix that is not square. `listPlusNumber` (G106) comes from
 *  polyvec.ts: Giac's polynomial of a list plus a number; `unaskedExtension` (G879) too: Giac's internal text of an algebraic extension. `listAsArguments` (G111) and `listInArgument` (R80f1) come from
 *  listargs.ts: a list read as the argument list, or answered wrongly. `lengthsDiffer` (G225) comes from nonsquare.ts:
 *  dot or cross of two vectors of different lengths. `notHere` (G174) comes from host.ts: a command N62 cannot serve (debug,
 *  stores.ts NOT_HERE_HEADS). `rootsLost` (G527) comes from rootCount.ts: a polynomial equation shown with fewer real solutions
 *  than realroot counts. `notInvertible` (G809) comes from errorRefusal: Giac's "Not invertible" of a matrix. The `StatsRefusal` codes (G223) come from stats.ts: linreg and stats1 refusing their data; the `WordRefusal` codes
 *  (G229) from wordOps.ts: a word operation refusing its arguments. */
/** The refusals a check of ours gives (all but the stats and word ones and `notInvertible`, which only errorRefusal reads;
 *  G223, G229, G809; G555's `matrixOverMatrix`, which only the shape walk gives, nonsquare.ts; and G527's `rootsLost`, rootCount.ts). */
export type CheckRefusal = "integralDiverges" | "seriesDiverges" | "sumUnchecked" | "noLimit" | "undecided" | "divisionByZero" | "overflow" | "underflow" | "noValue" | "notSquare" | "listPlusNumber" | "unaskedExtension" | "listAsArguments" | "listInArgument" | "lengthsDiffer" | "vectorsOnly" | "unknownFunction" | "notHere";
export type Refusal = StatsRefusal | WordRefusal | CheckRefusal | "notInvertible" | "matrixOverMatrix" | "rootsLost" | IndexRefusal | SpellingRefusal;

/** A check's answer: the result stands, it is refused, or the check could not finish (an error or Giac's timeout), in
 *  which case the result stands with ⚠ (nothing confirmed that it exists). */
type Verdict = "ok" | "diverges" | "unchecked";

type Kind = "int" | "sum" | "limit";

const KIND: Readonly<Record<string, Kind>> = { int: "int", integrate: "int", sum: "sum", limit: "limit" };
/** G360: the calls of `names` in `text`, under any of Giac's spellings (decisionAlias.ts: integrer, somme, limite, lim). */
const callsNamed = (text: string, names: readonly string[], q: "typed" | "printed"): ReturnType<typeof callsOf> =>
  callsOf(text, undefined, q).filter((c) => names.includes(decisionName(c.name)));
const REFUSAL: Readonly<Record<Kind, CheckRefusal>> = { int: "integralDiverges", sum: "seriesDiverges", limit: "noLimit" };

interface Call {
  kind: Kind;
  text: string;
  args: string[];
  /** G771: where the call sits in the input ([at, end)), to find the integrals it is inside of. */
  at: number;
  end: number;
}

/** Every int/integrate/sum/limit call in `input` (nested ones too), in text order; strings are skipped. */
export function callsIn(input: string): Call[] {
  const out: Call[] = [];
  // A name that merely ends in the word (`myint(`) is not a call of it.
  for (const { name, at, open, close } of callsNamed(input, Object.keys(KIND), "typed")) {
    if (close >= 0) out.push({ kind: KIND[decisionName(name)]!, text: input.slice(at, close + 1), args: topLevelArgs(input.slice(open + 1, close), "typed").map((a) => a.trim()), at, end: close + 1 });
  }
  return out;
}

/** G305 (F182): Giac's error for a two-sided limit whose one-sided limits differ (`Unidirectional limits are distinct 1,2`
 *  for limit(round(x),x,3/2); `distincts` for limit(atan(1/x),x,0)). */
const LIMITS_DIFFER = /Unidirectional limits are distincts?\b/;
/** Giac's run of an input that holds a limit ended in that error: the limit does not exist. */
const limitsDiffer = (calls: Call[], out: string): boolean => isError(out) && LIMITS_DIFFER.test(out) && calls.some((c) => c.kind === "limit");

/** G809 (F498): Giac's error for a matrix with no inverse (inv, ^-1, a division by it), exact or at the run's Digits. Its
 *  modular inverse (`inv(2%4)`) says the same words, so an input with Giac's `%` or `mod` keeps Giac's text. */
const NOT_INVERTIBLE = "Not invertible Error:";
const notInvertible = (input: string, out: string): boolean =>
  isError(out) && out.includes(NOT_INVERTIBLE) && !input.includes("%") && !wordsOf(input).includes("mod");

/**
 * G305: the refusal for an input whose run ended in Giac's error `output`, read from Giac's words alone (no Giac call):
 * an input that holds a limit whose one-sided limits differ has no value (`noLimit`); G223: linreg or stats1 refused its
 * data (stats.ts statsRefusal; a stored function that calls them too); G229: a word operation refused its arguments
 * (wordOps.ts wordRefusal); G809: a matrix with no inverse (`notInvertible`: the float path's inv gave undef and infinity
 * rows, which rank counted). null for any other error. Home
 * asks it before its float fallback (whose limit at the float point is one side's value), CAS before its error text.
 */
export function errorRefusal(input: string, output: string): Refusal | null {
  if (limitsDiffer(callsIn(input), output)) return "noLimit";
  if (notInvertible(input, output)) return "notInvertible";
  return statsRefusal(output) ?? wordRefusal(output);
}

/** G809 fix round 2: `t` holds a float literal or an approx or evalf call. */
const floatIn = (t: string, q: "typed" | "printed"): boolean => hasFloat(t) || callsOf(t, ["approx", "evalf"], q).length > 0;

/** G809 fix round 2: `body` computes exactly: no float in it, nor in the print of a name it reads (a stored float matrix,
 *  a stored function that calls approx, through the functions it calls in turn); a name Giac cannot list is not exact.
 *  G809f1: `targets` (InputForm.targets, from the tree) are the names its store sets and does not read: their old values
 *  are left out at the top (a function it calls that reads one is still followed). */
function exactRun(giac: Giac, body: string, targets: readonly string[]): boolean {
  if (floatIn(body, "typed")) return false;
  const seen = new Set<string>();
  const exact = (e: string, top = false): boolean => {
    const names = namesOf(giac, `quote(${e})`);
    if (names === null) return false;
    return names.every((n) => {
      if (top && targets.includes(n)) return true;
      if (seen.has(n)) return true;
      seen.add(n);
      const v = namePrint(giac, n);
      return v === n || v === `'${n}'` || (!floatIn(v, "printed") && (!v.includes("->") || exact(v)));
    });
  };
  return exact(body, true);
}

/**
 * G809: errorRefusal's `notInvertible` for `body`, whose run at P = valuePrecision(`digits`) said "Not invertible". For an
 * exact matrix (exactRun) it is a proof that no inverse exists: refused, with no second run (fix round 2: an input that
 * runs once showed "undecided" for it). For a float matrix it is a decision (its pivot test at the run's Digits:
 * approx([[1,1],[1,1+10^-39]]) has det 10^-39 and is "Not invertible" at 40 digits, not at 60), so it is decided again
 * at P + 20 (docs/04 2.4 rule 2): still "Not invertible", the refusal stands; anything else is "undecided". A float
 * input that runs once (`once`: it stores) cannot run again, so it is "undecided" too. `targets`: exactRun's.
 */
export function invertRefusal(giac: Giac, body: string, digits: number, once: boolean, targets: readonly string[] = []): "notInvertible" | "undecided" {
  if (exactRun(giac, body, targets)) return "notInvertible";
  if (once) return "undecided";
  const again = withDigits(giac, valuePrecision(digits) + 20, digits, () => giac.eval(`(${body})`));
  return notInvertible(body, again) ? "notInvertible" : "undecided";
}

/** Giac's text for "no finite number": undef, or an infinity anywhere in it. */
const notFinite = (t: string): boolean => t === "undef" || t.includes("infinity") || wordsOf(t).includes("inf");
/** A result that is a value we may test: no infinity, no undef, no unevaluated call of the same kind left in it. */
const finiteValue = (t: string): boolean => !isError(t) && !notFinite(t) && !callsNamed(t, Object.keys(KIND), "printed").length;

/** Giac's free names of `e` are among `vars` (Giac lists ∞ as the name `infinity`, which is not free). */
function onlyNames(giac: Giac, e: string, vars: string[]): boolean {
  const t = giac.eval(`lname(${e})`);
  if (isError(t)) return false;
  const names = splitList(t);
  return names !== null && names.every((n) => n === "infinity" || vars.includes(n));
}

/** A real number of Giac's text `e` at 30 digits (±Infinity for ±∞); null when it is not a real number. */
function realOf(giac: Giac, e: string): number | null {
  const t = giac.eval(`evalf(${e},30)`).trim();
  if (t === "+infinity" || t === "inf") return Infinity;
  if (t === "-infinity") return -Infinity;
  if (!/^-?[\d.]+(e[+-]?\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** The value of `call` alone: the whole input's output when the call is the whole input, else one more evaluation, at
 *  the Digits of the exact run (valuePrecision, G38). G178 (F115): the host's Digits is the display's, and at Digits ≤ 14
 *  Giac's int(1/x,x,-1,1) makes 2,015,554 checks where the exact run's makes 134, so Home's step budget stopped it. */
function valueOf(giac: Giac, call: Call, input: string, output: string, digits: number): string {
  return call.text === input.trim() ? output : withDigits(giac, valuePrecision(digits), digits, () => giac.eval(call.text));
}

/** The series check: the term of `sum(t,k,a,b)` tends to 0 at each infinite end. Runs in radians. */
function seriesCheck(giac: Giac, c: Call): Verdict {
  const [t, k, a, b] = c.args as [string, string, string, string];
  const ends = [realOf(giac, b) === Infinity ? "inf" : null, realOf(giac, a) === -Infinity ? "-inf" : null].filter((e): e is string => e !== null);
  for (const end of ends) {
    const l = giac.eval(`limit(${t},${k},${end})`).trim();
    if (l === "0") continue;
    if (isError(l)) return "unchecked";
    if (limitNonZero(giac, l)) return "diverges";
    // Anything else (`1/((+infinity)!)` for 1/k!, an unevaluated limit) is not a proof of divergence: kept.
  }
  return "ok";
}

/** G618: Giac's `value` of the series `c` is refuted by its terms (sumcheck.ts sumRefuted). */
function termsRefute(giac: Giac, c: Call, value: string): boolean {
  const [t, k, a, b] = c.args as [string, string, string, string];
  const lo = realOf(giac, a);
  const hi = realOf(giac, b);
  return lo !== null && hi !== null && sumRefuted(giac, t, k, lo, hi, value);
}

/** Giac's limit text `l` is not 0: bounded_function(…) (no limit), undef, ±infinity, or a non-zero number. */
function limitNonZero(giac: Giac, l: string): boolean {
  if (l.includes("bounded_function") || l === "undef" || /^[+-]?infinity$/.test(l)) return true;
  const v = giac.eval(`evalf(abs(${l}),30)`).trim();
  return /^[\d.]+(e[+-]?\d+)?$/.test(v) && Number(v) !== 0;
}

/** Periods tried for a trig integrand: 2π/n (in radians; a DEG integrand is rewritten first), largest n first, so the
 *  smallest period is found. */
const PERIOD_DIVISORS = [12, 10, 8, 6, 5, 4, 3, 2, 1];

/** The smallest period 2π/n of `f` among PERIOD_DIVISORS, as Giac text; null when none fits. Tested at two points at
 *  30 digits (a wrong period only costs a second integral at a point that is not singular). */
function periodOf(giac: Giac, f: string, x: string, scale: string): string | null {
  if (!functionsIn(f, "typed").some((n) => PERIODIC.has(n))) return null;
  // Exact test points: a float literal would make Giac compute in doubles, whose 1e-14 error exceeds the 1e-20 margin,
  // so no period (not even tan's π) was ever found.
  const points = ["3171/10000", "11937/10000"].map((p) => `(${p})*${scale}`);
  for (const n of PERIOD_DIVISORS) {
    const T = `(2*pi*${scale}/${n})`;
    const same = points.every((p) => {
      const r = giac.eval(`evalf(abs(subst(${f},${x},${p}+${T})-subst(${f},${x},${p}))-10^-20*(1+abs(subst(${f},${x},${p}))),30)`).trim();
      return /^-/.test(r);
    });
    if (same) return T;
  }
  return null;
}

/** Most points near which ∫|f| is checked; more singular points in [a, b] leave the result unchecked (⚠). */
const MAX_POINTS = 8;

/** The trig calls of `f` (`tan(2*x)` in `x*tan(2*x)`), outermost first; strings skipped. */
function periodicCalls(f: string): string[] {
  const out: string[] = [];
  for (const { at, close } of callsOf(f, PERIODIC, "typed")) if (close >= 0) out.push(f.slice(at, close + 1));
  return out;
}

/** Offsets h from the singular point at which |h·f(q+h)| is read, 10^-8, 10^-12, 10^-16. */
const OFFSETS = ["1/10^8", "1/10^12", "1/10^16"];

/**
 * G621 fix round 2: |(x−q)·f| stays at one non-zero value at 10^-8, 10^-12 and 10^-16 from q, on a side inside [a, b] (`dir`:
 * ",1" the right, ",-1" the left, "" both), each read at 30 digits: |f| is then about c/|x−q| there, which no integral
 * of |f| across q survives. Used only where Giac's own integral failed (singularCheck) and its limit of (x−q)·f said 0
 * or failed: for the integrals Giac solves the numeric reading is not made, so x^(-999/1000), whose scaled value drifts
 * slowly, is never refused by it.
 */
function scaledStays(giac: Giac, f: string, x: string, q: string, dir: string): boolean {
  const signs = dir === ",1" ? ["+"] : dir === ",-1" ? ["-"] : ["+", "-"];
  return signs.some((sg) => {
    const g = OFFSETS.map((h) => realOf(giac, `abs((${h})*subst(${f},${x},(${q})${sg}(${h})))`));
    return g.every((v, i) => v !== null && Number.isFinite(v) && v > 1e-3 && (i === 0 || (v >= 0.9 * g[i - 1]! && v <= 1.1 * g[i - 1]!)));
  });
}

/** The integral check: near every real singular point of f in [a, b], ∫|f| is finite. */
function integralCheck(giac: Giac, c: Call, q: Quoting = "typed", numeric = false): Verdict {
  // A DEG integrand holds the degree factor (sin(pasdeg*x), R64), so its period is 2π/n over pasdeg (G46: Giac runs in
  // radians and pasdeg is π/180 in DEG, 1 in RAD).
  const [f0, x0, a0, b0] = c.args as [string, string, string, string];
  // G615 (F427): the variable is read free of the user's assumption (Giac's `singular` honours assume(x>0) and lists no
  // pole at 0 for cos(x)/x, so the principal value 0 stood): the check runs on f with x written as the bound name
  // OUR_BOUND, a text rewrite (a subst would evaluate f under the assumption first). The integral itself stays Giac's.
  const [f, x] = isName(x0) ? [mapNames(f0, ({ name, at }) => (name === x0 && f0.charAt(at - 1) !== "." ? OUR_BOUND : null), q), OUR_BOUND] : [f0, x0];
  const sing = giac.eval(`singular(${f},${x})`);
  const pts = isError(sing) ? null : splitList(sing);
  if (!pts || pts.length === 0) return "ok";
  const A = realOf(giac, a0);
  const B = realOf(giac, b0);
  if (A === null || B === null) return "ok";
  const [lo, hi, a, b] = A <= B ? [A, B, a0, b0] : [B, A, b0, a0];
  const scale = "(1/pasdeg)";
  const T = periodOf(giac, f, x, scale);
  const Tv = T === null ? null : realOf(giac, T);
  // f holds a trig function but is not periodic itself (tan(x)+x, x*tan(x)): singular() lists the points of one period
  // only, and the shifts are not alike (x·tan x and (x−3π/2)·tan x differ at 3π/2), so every shift inside [a, b] by the
  // period of each trig subterm is checked; too many, or infinitely many, leave the result unchecked.
  const subPeriods: { T: string; v: number }[] = [];
  if (T === null) {
    for (const g of periodicCalls(f)) {
      const Tg = periodOf(giac, g, x, scale);
      const v = Tg === null ? null : realOf(giac, Tg);
      if (Tg !== null && v !== null && v > 0 && !subPeriods.some((s) => Math.abs(s.v - v) < 1e-12 * v)) subPeriods.push({ T: Tg, v });
    }
  }
  let overflow = false;
  const near: string[] = [];
  const nearV: number[] = [];
  const add = (q: string, v: number): void => {
    if (nearV.some((w) => Math.abs(w - v) <= 1e-12 * Math.max(1, Math.abs(v)))) return;
    if (near.length >= MAX_POINTS) overflow = true;
    else {
      near.push(q);
      nearV.push(v);
    }
  };
  const listed: string[] = [];
  for (const p of pts) {
    if (!onlyNames(giac, p, [])) continue;
    const pv = realOf(giac, p);
    if (pv === null) continue; // a complex singular point (1/(2+cos x)) is not on the path
    if (Number.isFinite(pv)) listed.push(p);
    if (T === null || Tv === null || Tv <= 0) {
      if (pv >= lo && pv <= hi) add(p, pv);
      for (const s of subPeriods) {
        // A shift where f is finite (sin(x)/x at 2π) shows the subterm brings no pole there: no shifts for it.
        if (!noFiniteValue(giac, f, x, `(${p})+${s.T}`) && !noFiniteValue(giac, f, x, `(${p})-${s.T}`)) continue;
        const n0 = Math.ceil((lo - pv) / s.v);
        const n1 = Math.floor((hi - pv) / s.v);
        if (!(n0 <= n1)) continue;
        if (!Number.isFinite(n0) || !Number.isFinite(n1) || n1 - n0 + 1 > MAX_POINTS) {
          overflow = true;
          continue;
        }
        for (let n = n0; n <= n1; n++) if (n !== 0) add(`(${p})+(${n})*${s.T}`, pv + n * s.v);
      }
      continue;
    }
    // f(x+T) = f(x): every shift of p behaves like p, so one shift inside (a, b) is enough; an end point counts too.
    const n0 = Math.ceil((lo - pv) / Tv);
    const n1 = Math.floor((hi - pv) / Tv);
    if (!(n0 <= n1)) continue;
    const ns = Number.isFinite(n0) && Number.isFinite(n1) ? (n1 - n0 >= 2 ? [n0 + 1] : [n0, n1]) : [Number.isFinite(n0) ? n0 + 1 : Number.isFinite(n1) ? n1 - 1 : 0];
    for (const n of new Set(ns)) add(n === 0 ? p : `(${p})+(${n})*${T}`, pv + n * Tv);
  }
  // G854: a trig call of an argument that is not linear (tan(1/x)) has poles no period of f reaches: the listed points'
  // families. Giac's limit at such a pole is a wrong 0, so they are read numerically too (scaledStays), on every path.
  const members: number[] = [];
  if (T === null) {
    const later = laterMembers(giac, { real: (e) => realOf(giac, e), closed: (e) => onlyNames(giac, e, []) }, f, x, listed, lo, hi, a, b, MAX_POINTS);
    for (const m of later.points) {
      members.push(m.v);
      add(m.q, m.v);
    }
    if (!later.complete) overflow = true;
  }
  // Points past MAX_POINTS were not checked, so the result is never "ok" then (a dropped pole may be the divergent one).
  let verdict: Verdict = overflow ? "unchecked" : "ok";
  for (const q of near) {
    const qv = realOf(giac, q)!;
    // Cheap and sufficient first: (x−q)·f(x) tending to a non-zero value or ∞ at q means |f| ≥ c/|x−q| near q, which is
    // not integrable (1/x, tan at π/2, 1/x³). From the side that lies in [a, b] when q is an end point.
    const dir = qv <= lo ? ",1" : qv >= hi ? ",-1" : "";
    const l = giac.eval(`limit((${x}-(${q}))*(${f}),${x},${q}${dir})`).trim();
    if (!isError(l) && l !== "0" && limitNonZero(giac, l)) return "diverges";
    // G621 fix round 2: Giac's limit is a wrong 0 at the pole of tan(1/x)/x² (1 there), so its 0 and its error are not a proof
    const member = members.some((w) => Math.abs(w - qv) <= 1e-12 * Math.max(1, Math.abs(qv)));
    if ((numeric || member) && (l === "0" || isError(l)) && scaledStays(giac, f, x, q, dir)) return "diverges";
    const w1 = qv - 1 <= lo ? a : `(${q})-1`;
    const w2 = qv + 1 >= hi ? b : `(${q})+1`;
    const r = giac.eval(`int(abs(${f}),${x},${w1},${w2})`).trim();
    if (isError(r)) verdict = "unchecked";
    else if (notFinite(r)) return "diverges";
  }
  return verdict;
}

/** The free names of `e` (without ∞), by the bridge (lname.ts namesOf); null when Giac could not say. */
const freeNamesOf = (giac: Giac, e: string): string[] | null => namesOf(giac, e)?.filter((n) => n !== "infinity") ?? null;

/**
 * G771 (F471): generic interior fractions of an enclosing variable's interval, two per nesting depth (sample 0 and 1).
 * Never the midpoint or a simple fraction: ∫₀¹∫₀¹ 1/(|x−½|+y) dy dx converges although its inner integral diverges at
 * x = ½. A different pair for each depth, so two enclosing variables of the same interval never take the same value
 * (1/√|x−y| is integrable, its inner integral at x = y is not).
 */
const FRACTIONS: readonly (readonly [string, string])[] = [
  ["381966011/1000000000", "723606798/1000000000"],
  ["267949192/1000000000", "618033989/1000000000"],
  ["145898034/1000000000", "854101966/1000000000"],
  ["314159265/1000000000", "577350269/1000000000"],
];

/** A generic value for a free name (sample 0 positive, 1 negative: e^(a·y) converges for a < 0), distinct per name `j`,
 *  times `scale` (1 for the first two samples; 1 + |a| + |b| for the two beyond the interval's ends). */
const freeValue = (j: number, sample: number, scale = "1"): string =>
  sample % 2 === 0 ? `(${scale}*${13819660113 + 1234567 * j}/10000000000)` : `(-${scale}*${27236067977 + 2345679 * j}/10000000000)`;

/** A point inside the interval from `lo` to `hi` (Giac's texts) at the fraction `t`: null when an end is not a real
 *  number or ±∞. An infinite end gives t/(1−t) away from the finite end (both infinite: (2t−1)/(t(1−t))). */
function samplePoint(giac: Giac, lo: string, hi: string, t: string): string | null {
  const L = realOf(giac, lo);
  const H = realOf(giac, hi);
  if (L === null || H === null) return null;
  const u = `((${t})/(1-(${t})))`;
  if (Number.isFinite(L) && Number.isFinite(H)) return `((${lo})+((${hi})-(${lo}))*(${t}))`;
  if (Number.isFinite(L)) return H === Infinity ? `((${lo})+${u})` : `((${lo})-${u})`;
  if (Number.isFinite(H)) return L === -Infinity ? `((${hi})-${u})` : `((${hi})+${u})`;
  return L === H ? null : `((2*(${t})-1)/((${t})*(1-(${t}))))`;
}

/** `e` with each name of `subs` replaced by its value. */
const substIn = (giac: Giac, e: string, subs: readonly (readonly [string, string])[]): string =>
  subs.length ? giac.eval(`subst(${e},[${subs.map(([n]) => n).join(",")}],[${subs.map(([, x]) => x).join(",")}])`).trim() : e;

/**
 * G771 (F471): the check of an integral that holds a name besides its own variable: an enclosing integral's variable (the
 * inner of a double integral) or a free name (∫₋₁¹ x/y² dy). Both skipped the check (converge.ts onlyNames), so
 * ∫₁²∫₋₁¹ x/y² dy dx showed −3 with "=" (true +∞) and ∫₀¹∫₀¹ 1/(x−y) dy dx showed 0 (its principal value).
 * The integral is checked as a numeric one with each name set to a generic value, twice (sample 0 and 1; a free name
 * also at two samples beyond the interval's ends):
 * - an enclosing variable at two generic interior points of its interval (FRACTIONS): a divergence at either refuses;
 * - a free name has no interval: generic values of both signs, inside and beyond the ends; refused only when it diverges
 *   at every one, as the integral then diverges for every value of the name tried (∫₋₁¹ x/y² dy), and one that converges for some keeps
 *   Giac's algebra (∫₀^∞ e^(a·y) dy, a < 0). A value of the name counts as diverging when either of the two points of
 *   the enclosing variables diverges (G771f1: ∫₀¹∫₀^½ a/(y−x) dy dx).
 * An error or Giac's interruption at a point is "unchecked" (⚠), never ok. null: nothing to check here (the integrand
 * holds an integral of its own: the integral inside it is checked on its own, as before).
 */
function sampledCheck(giac: Giac, c: Call, calls: Call[]): Verdict | null {
  const [body, v, a, b] = c.args as [string, string, string, string];
  if (calls.some((k) => k !== c && k.kind === "int" && k.at >= c.at && k.end <= c.end)) return null;
  const own = [body, a, b].map((e) => freeNamesOf(giac, e));
  if (own.some((n) => n === null)) return "unchecked";
  const needed = new Set(own.flatMap((n) => n!).filter((n) => n !== v));
  // The integrals this one is inside the integrand of, outermost first; one counts when its variable is needed.
  const around = calls.filter((k) => k.kind === "int" && k.args.length === 4 && k.at < c.at && c.end <= k.end && k.args[0]!.includes(c.text)).sort((k, l) => k.at - l.at);
  const used: Call[] = [];
  for (let i = around.length - 1; i >= 0; i--) {
    const k = around[i]!;
    if (!needed.has(k.args[1]!) || used.some((u) => u.args[1] === k.args[1])) continue;
    const ends = [k.args[2]!, k.args[3]!].map((e) => freeNamesOf(giac, e));
    if (ends.some((n) => n === null)) return "unchecked";
    for (const n of ends.flatMap((e) => e!)) if (n !== k.args[1]) needed.add(n);
    used.unshift(k);
  }
  if (used.length > FRACTIONS.length) return "unchecked";
  const vars = used.map((k) => k.args[1]!);
  const free = [...needed].filter((n) => !vars.includes(n));
  if (!needed.size) return null;
  const verdicts: Verdict[] = [];
  // Values 1.38 and −2.72 fall inside most intervals, where 1/(y−a) diverges for them; for |a| beyond the ends (a = 10 on
  // (−5, 5): ln(5/15)) it converges. So a free name is also tried at ±(1 + |a| + |b|)·1.38…, outside the interval, and the
  // integral is refused only when it diverges at every sample (the verdicts below), never for a name that has a good value.
  let scale = "1";
  if (free.length) {
    const ends = [a, b].map((e) => realOf(giac, substIn(giac, e, free.map((n, j) => [n, freeValue(j, 0)]))));
    scale = `(1+${ends.reduce<number>((s, x) => s + (x !== null && Number.isFinite(x) ? Math.abs(x) : 0), 0)})`;
  }
  // G771f1: each free-name sample takes both fractions of every enclosing variable (a divergence at an enclosing variable's
  // point does not depend on the name: ∫₀^½ a/(y−x) dy diverges for x in (0, ½) and not for x = 0.72), and counts as
  // diverging when either point diverges; without a free name each fraction is a sample of its own.
  for (const sample of free.length ? [0, 1, 2, 3] : [0]) {
    const points: Verdict[] = [];
    for (const fraction of used.length ? [0, 1] : [0]) {
      const subs: [string, string][] = free.map((n, j) => [n, freeValue(j, sample, sample < 2 ? "1" : scale)]);
      let skipped = false;
      for (const [d, k] of used.entries()) {
        const lo = substIn(giac, k.args[2]!, subs);
        const hi = substIn(giac, k.args[3]!, subs);
        const point = isError(lo) || isError(hi) ? null : samplePoint(giac, lo, hi, FRACTIONS[d]![fraction]!);
        if (point === null) skipped = true;
        else subs.push([k.args[1]!, point]);
      }
      const [f, lo, hi] = skipped ? [] : [body, a, b].map((e) => substIn(giac, e, subs));
      if (f === undefined || isError(f) || isError(lo!) || isError(hi!) || !onlyNames(giac, f, [v]) || !onlyNames(giac, lo!, []) || !onlyNames(giac, hi!, [])) {
        points.push("unchecked");
        continue;
      }
      const verdict = integralCheck(giac, { kind: "int", text: "", args: [f, v, lo!, hi!], at: 0, end: 0 }, "printed");
      if (verdict === "diverges" && !free.length) return "diverges"; // at one point of the enclosing intervals
      points.push(verdict);
      if (verdict === "diverges") break; // the sample diverges at either point
    }
    verdicts.push(points.includes("diverges") ? "diverges" : points.includes("unchecked") ? "unchecked" : "ok");
  }
  if (verdicts.every((x) => x === "diverges")) return "diverges";
  return verdicts.includes("unchecked") ? "unchecked" : "ok";
}

/**
 * The refusal for an input whose result `output` is a number for something that does not exist; null to keep it;
 * "unchecked" when a check could not finish (the result is kept with ⚠).
 * `input` is what ran (decimals exact); `digits` is the Digits Giac is at now, which a value call puts back. Giac's `undef` for an input that holds a definite integral, a series or a limit
 * is refused with that call's message, and so is a `bounded_function(…)` left in the result of a limit, or Giac's error
 * for a limit whose one-sided limits differ (G305, errorRefusal).
 */
export function refusalOf(engine: Giac, input: string, output: string, digits: number, home = false, numeric = false): CheckRefusal | "unchecked" | null {
  const calls = callsIn(input);
  if (!calls.length) return null;
  // Giac's timeout can stop any step of a check (singular, a limit, the second integral); a step it stopped proves
  // nothing, so the check then ends "unchecked" unless another step already proved the divergence.
  let interrupted = false;
  const giac: Giac = {
    ...(engine.digits ? { digits: (d: number) => engine.digits!(d) } : {}),
    value: (t, p, tree) => engine.value(t, p, tree),
    eval: (t) => {
      const o = engine.eval(t);
      if (/^GIAC_ERROR/.test(o) && /interrupt/i.test(o)) interrupted = true;
      return o;
    },
  };
  const verdict = check(giac, calls, input, output, digits, home, numeric);
  return verdict === null && interrupted ? "unchecked" : verdict;
}

function check(giac: Giac, calls: Call[], input: string, output: string, digits: number, home: boolean, numeric: boolean): CheckRefusal | "unchecked" | null {
  const out = output.trim();
  if (limitsDiffer(calls, out)) return "noLimit";
  if (out === "undef") {
    const c = calls.find((k) => k.kind === "limit" || k.args.length >= 4);
    if (c) return REFUSAL[c.kind];
  }
  if (callsOf(out, ["bounded_function"], "printed").length && calls.some((c) => c.kind === "limit")) return "noLimit";
  // G176 (patch 0035): Giac leaves a limit unevaluated where it cannot decide on which side of 0 a trunc's argument
  // lies (limit(trunc(sin(1/x)/2),x,0)); nothing confirmed a value, so it stands with ⚠, never =.
  if (calls.some((c) => c.kind === "limit") && callsNamed(out, ["limit"], "printed").length) return "unchecked";
  // G78 (Home only; the CAS view keeps Giac's ∞): a definite integral whose value is an infinity does not converge
  // (∫₋₁¹ 1/x² = +∞); a limit keeps its ∞.
  if (home && /^[+-]?infinity$/.test(out)) {
    const c = calls.find((k) => k.kind === "int" && k.args.length === 4 && /infinity/.test(valueOf(giac, k, input, out, digits)));
    if (c) return "integralDiverges";
  }
  // The calls to check (Giac runs in radians in every mode, G46).
  const todo: { call: Call; value: string }[] = [];
  const sampled: Call[] = [];
  for (const c of calls) {
    if (c.kind === "limit" || c.args.length !== 4) continue;
    const [body, v, a, b] = c.args as [string, string, string, string];
    if (!isName(v, true)) continue;
    // A series with a free name (Σ x^k = 1/(1−x)) leaves an answer with conditions, which stays. G771: an integral with
    // a name besides its variable is checked at sample points (sampledCheck), not skipped.
    if (!onlyNames(giac, body, [v]) || !onlyNames(giac, a, []) || !onlyNames(giac, b, [])) {
      if (c.kind === "int") sampled.push(c);
      continue;
    }
    if (c.kind === "sum" && !wordsOf(`${a},${b}`).some((w) => w === "inf" || w === "infinity")) continue;
    const value = valueOf(giac, c, input, out, digits).trim();
    if (value === "undef") return REFUSAL[c.kind];
    // G618: an infinity for a series whose terms prove it converges (Σ 1/(k(k+3)) = infinity).
    if (c.kind === "sum" && value.includes("infinity") && !isError(value) && termsRefute(giac, c, value)) return "sumUnchecked";
    const pair = c.kind === "int" ? giacPair(value) : null;
    // G178: a value the budget stopped says nothing about the integral, so the check on its arguments still runs (a stop
    // already makes the result "unchecked" unless the check proves the divergence).
    if (!pair && !finiteValue(value) && !isTimeout(value)) continue;
    todo.push({ call: c, value });
  }
  let unchecked = false;
  for (const c of sampled) {
    const v = sampledCheck(giac, c, calls);
    if (v === "diverges") return REFUSAL.int;
    if (v === "unchecked") unchecked = true;
  }
  for (const { call: c, value } of todo) {
    const v = c.kind === "sum" ? seriesCheck(giac, c) : integralCheck(giac, c, "typed", numeric);
    if (v === "diverges") return REFUSAL[c.kind];
    if (v === "unchecked") unchecked = true;
    // G618: a finite closed form the series' own terms contradict (Σ 1/(k(k+4)) = 11/24, right 25/48).
    if (v === "ok" && c.kind === "sum" && finiteValue(value) && termsRefute(giac, c, value)) return "sumUnchecked";
  }
  return unchecked ? "unchecked" : null;
}

/**
 * Giac's [exact, numeric] pair (E6): when its own check of an antiderivative fails, a definite integral returns both
 * answers as a two-element list, the exact one first. The two elements, or null when `output` is not that shape.
 */
export function giacPair(output: string, nested = false): { exact: string; numeric: string } | null {
  const els = splitList(output);
  if (!els || els.length !== 2) return null;
  const [e, n] = els as [string, string];
  const decimal = /^-?\d+(\.\d*)?(e[+-]?\d+)?$/;
  // G771 (F471): a nested integral's pair holds two numeric answers: the inner pair's numeric one fed the outer integral
  // ([1.6235826468788-5.78E-41*i,1.35506364264] for ∫₀¹∫₋₁¹ |y−sin 10^50| dy dx, true 1.62358264688), so the first is a
  // decimal, with a rounding residue of an imaginary part, too. Which of the two is right is not known: the second is
  // taken as the value, as for a single integral, with ⚠ and no confirmed digit.
  const decimalOrComplex = /^[-+\d.eE*i]+$/;
  if ((hasFloat(e) && !(nested && decimalOrComplex.test(e))) || !decimal.test(n) || !n.includes(".")) return null;
  return { exact: e, numeric: n };
}

/** G771f1: the input IS a definite integral that holds another one (outer brackets aside): only then is a two-element
 *  list read as the nested integral's pair (giacPair). An integral inside another call or an operation
 *  (`approx(int(int(x*y,y,0,1),x,0,1)*[1,2])`, the list [0.25,0.5]) is not the input's value, so its list stays a list. */
export function hasNestedIntegral(input: string): boolean {
  let whole = input.trim();
  while (whole.startsWith("(") && callsOf(`f${whole}`, new Set(["f"]), "typed")[0]?.close === whole.length) whole = whole.slice(1, -1).trim();
  const ints = callsIn(input).filter((c) => c.kind === "int" && c.args.length === 4);
  return ints.some((c) => c.text === whole && ints.some((k) => k !== c && k.at >= c.at && k.end <= c.end));
}

/** The input holds a definite integral (four arguments): only then is a two-element list read as Giac's pair. */
export function hasDefiniteIntegral(input: string): boolean {
  return callsIn(input).some((c) => c.kind === "int" && c.args.length === 4) && !input.trim().startsWith("[");
}

/** Giac's kinds of a value that holds several. */
const SEVERAL: ReadonlySet<string> = new Set(["list", "matrix", "sequence", "set"]);

/**
 * G854: a list cannot be the value of `input`: it holds definite integrals of scalar integrands and bounds, and with a
 * number in place of each it is one value (`2*int(…)`, not `int(…)*[1,2]`). Giac's float run of such an input gives its
 * [exact, numeric] pair where the antiderivative failed ([34.75,-0.3] for a divergent integral), which is refused.
 */
export function listForScalar(giac: Giac, input: string): boolean {
  const ints = callsIn(input).filter((c) => c.kind === "int" && c.args.length === 4);
  if (!ints.length) return false;
  const outer = ints.filter((c) => !ints.some((k) => k !== c && k.at <= c.at && c.end <= k.end));
  const scalar = (e: string): boolean => {
    const kind = giac.value(e, []).kind;
    return kind !== "error" && !SEVERAL.has(kind);
  };
  let text = "";
  let at = 0;
  for (const c of outer) {
    if (![c.args[0]!, c.args[2]!, c.args[3]!].every(scalar)) return false;
    text += `${input.slice(at, c.at)}(1)`;
    at = c.end;
  }
  return scalar(`(${text}${input.slice(at)})`);
}

/** An unevaluated integral call in Giac's text. */
const hasIntegral = (t: string): boolean => callsNamed(t, ["int", "integrate"], "printed").length > 0;

/**
 * G90 (F65, F67): `input` with each definite integral's bounds made floats (`int(f,x,evalf(a),evalf(b))`, nested ones
 * too). Giac then integrates the typed integrand numerically (intg.cc `tegral`, adaptive Gauss in a double at any
 * Digits), not the rewrite its exact attempt left (`6*pi/ln(12)+integrate(…)`, singular where the typed one is not).
 */
export function floatBounds(input: string): string {
  let out = "";
  let i = 0;
  for (const { name, at, open, close } of callsNamed(input, ["int", "integrate"], "typed")) {
    if (at < i || close < 0) continue;
    const args = topLevelArgs(input.slice(open + 1, close), "typed").map(floatBounds);
    const bounds = args.length === 4 ? [args[0]!, args[1]!, `evalf(${args[2]!.trim()})`, `evalf(${args[3]!.trim()})`] : args;
    out += `${input.slice(i, at)}${name}(${bounds.join(",")})`;
    i = close + 1;
  }
  return out + input.slice(i);
}

/**
 * G90: the value of `input` is Giac's numeric integration (docs/04 2.4 rule 3): it holds a definite integral and Giac's
 * exact answer of one keeps an unevaluated integral (no closed form). G904 (F567): or is a float although the integral
 * computes exactly (exactRun: no float in its text, nor in a name it reads): for a root it cannot write
 * (`int(abs(x^3-2*x-5),x,0,3)`) Giac integrates in a double at once, with an error of 1e-11. `output` is Giac's answer
 * of the whole input: one without a float is that exact answer (no Giac call); a float (`evalf(int(…))`, or that float
 * answer) costs one exact run of each integral.
 */
export function integratedNumerically(giac: Giac, input: string, output: string): boolean {
  if (!hasDefiniteIntegral(input)) return false;
  if (!hasFloat(output)) return hasIntegral(output);
  return callsIn(input).some((c) => {
    if (c.kind !== "int" || c.args.length !== 4) return false;
    const exact = giac.eval(c.text);
    return hasIntegral(exact) || (!isError(exact) && hasFloat(exact) && exactRun(giac, c.text, []));
  });
}

/** G621 (F435): Giac's error for a definite integral whose antiderivative's singular points it cannot place in [a, b]: it
 *  gives them as a family in an integer parameter (`n_1`) or `undef` and gives up (intg.cc 4634, `_integrate`'s definite
 *  branch: `Unable to handle singularities of … at […]`). */
const SINGULARITIES = "Unable to handle singularities of";

/**
 * G621: `output`, Giac's answer of `input`, is that error for a definite integral in it. The value is then Giac's numeric
 * integration of the typed integrand (floatBounds; G90's route, ⚠ without a count), after G39's check of the integrand
 * (`singularCheck`), so a real pole inside [a, b] stays refused. Giac's design limit, kept (P19).
 */
export const unplacedSingularities = (input: string, output: string): boolean => isError(output) && output.includes(SINGULARITIES) && hasDefiniteIntegral(input);

/** G621: G39's check of the integrals in `input` whose own value Giac could not give (its answer was the error above).
 *  An integral that is the whole input gets the placeholder value 0 for it, so the check of ∫|f| near each singular point of
 *  the integrand runs; one inside another call or an operation (`approx(int(…))`, `2*int(…)`) is evaluated on its own, and
 *  its check runs when Giac's answer for it is that error (fix round 2: its value was read as no value and skipped). */
export function singularCheck(giac: Giac, input: string, digits: number): CheckRefusal | "unchecked" | null {
  let verdict = refusalOf(giac, input, "0", digits, true, true);
  if (verdict && verdict !== "unchecked") return verdict;
  for (const c of callsIn(input)) {
    if (c.kind !== "int" || c.args.length !== 4 || c.text === input.trim()) continue;
    if (!unplacedSingularities(c.text, withDigits(giac, valuePrecision(digits), digits, () => giac.eval(c.text)))) continue;
    const v = refusalOf(giac, c.text, "0", digits, true, true);
    if (v && v !== "unchecked") return v;
    if (v === "unchecked") verdict = v;
  }
  return verdict;
}
