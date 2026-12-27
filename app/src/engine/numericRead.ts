// SPDX-License-Identifier: GPL-3.0-or-later
// G826: numeric.ts's first part, moved whole (numeric.ts re-exports what its importers use): the Giac handle the checks
// run on, the precision an input asks for (evalf(e,n), approx(e,n): decisions M4-6) and the audited functions, the shape
// of a value, and the readers of its parts out of Giac (bridge-3) with the facts of one element. The checks themselves
// (exactFacts, agreedFacts, floatFacts, the float paths) stay in numeric.ts, which imports from here; nothing here
// imports numeric.ts. Synchronous, UI-free; runs next to the engine. Only erasable TypeScript syntax.
import type { ValueFacts } from "./types.ts";
import { confirmedDigits, decimalFromString, isZero, type ComplexValue, type DecimalValue, type PrecisionWhy } from "./format.ts";
import { decimalFromRational } from "./rational.ts";
import { toExactLiterals } from "./exactLiterals.ts";
import { binary64Of } from "./binary64.ts";
import type { GiacValue } from "./bridge.ts";
import { callsOf, functionsIn, isError, LIST_TYPE, mapNumbers, matrixTyped, namesIn, numbers, outerLiterals, type Quoting, RATIONAL, topLevelArgs, vectorLiterals, wholeCall, withoutStrings } from "./giacPrint.ts";
import { complexReplacedIn, partsOf } from "./complex.ts";
import { AUDITED_FUNCTIONS } from "./names.ts";
import { noisePart, ZERO } from "./rootofNoise.ts";

export interface Giac {
  eval(input: string): string;
  /** G97: the last eval printed Giac's "^ is ambiguous on non square matrices" (a power met a list that is not a square
   *  matrix); absent when the messages are not read (then unknown). */
  ambiguousPower?(): boolean;
  /** G806: the last eval printed patch 0071's warning (rank or det decided a float pivot within the rounding); absent: not read. */
  roundedPivot?(): boolean;
  /** G905: the last eval printed patch 0106's warning (an a==b of two constants answered false unproved); absent: not read. */
  unprovedEquality?(): boolean;
  /** G102: sets Giac's Digits through bridge-1 (`giac_ctx_set` of decimal_digits) before the next Giac call, so two sets
   *  with no call between them are one (host.ts gated); absent: `Digits:=` as text. */
  digits?(d: number): void;
  /** G103: bridge-3 (`giac_value`): one evaluation of `text`, with its kind, print, num/den, elements and the parts of
   *  each element at every precision asked (`at[P]`). Every engine has it. */
  value(text: string, precisions: readonly number[], tree?: boolean): GiacValue;
}

/** Digits a Giac double prints with (Digits ≤ 14 selects doubles; they never print more than 14). */
export const DOUBLE_DIGITS = 14;

/** Value precision P = max(40, digits+10) (docs/04 section 2.5). */
export function valuePrecision(digits: number): number {
  return Math.max(40, digits + 10);
}

const FLOAT_LITERAL = /(?<![A-Za-z_0-9.])(?:\d+\.\d*|\.\d+|\d+(?=e[+-]?\d))(?:e[+-]?\d+)?/;

/** Giac printed a float somewhere in this text (its exact results never contain one). */
export function hasFloat(text: string): boolean {
  return FLOAT_LITERAL.test(text.includes('"') ? withoutStrings(text, '""', "printed") : text); // G172: `"1.5"` is text
}

/** The names that hold no float: Giac's constants, and the list type of `list[…]`. */
const NO_FLOAT_NAMES: ReadonlySet<string> = new Set(["pi", "e", "i", "infinity", "inf", LIST_TYPE.slice(0, -1)]);

/** G832 (F521): typed `text` holds a vector, matrix or list literal (a `[` that indexes nothing, or `list[`) and what may
 *  put a float beside its exact entries: a typed decimal (`0.1`, `2E3`), `approx` or `evalf`, or a name inside a literal
 *  (it may hold a float; a name outside one scales every entry alike). Giac's arithmetic on a vector that mixes floats and exact entries runs in doubles at every Digits
 *  (`[0.1,1]/3` holds 0.33333333333333, `[[0.1,1],[2,3]]^-1` is all doubles), so a read at W and one at W + 20 share
 *  those doubles and agree on their noise: inv(sin(M)) confirmed 38 digits where 13 are right. */
export function floatBesideVector(text: string): boolean {
  const literals = vectorLiterals(text, "typed");
  if (!literals.length) return false;
  return (
    [...numbers(text, "typed")].some((n) => n.mant.includes(".") || n.exp !== undefined) ||
    functionsIn(text, "typed").some((f) => PRECISION_FNS.includes(f)) ||
    literals.some((l) => namesIn(text.slice(l.open, l.close + 1), "typed").some((n) => !NO_FLOAT_NAMES.has(n)))
  );
}

/** G832f1: typed `text` with each outermost vector, matrix or list literal (vectorLiterals) outside an index written as
 *  `evalf(…)` of itself with its decimals exact, so the whole vector is Giac's floats at Digits before any arithmetic
 *  meets it: an all-float vector stays at Digits (`evalf([1/10,1])/3` at 40 digits, inv(sin(M)) right to 38 digits at 40
 *  where the typed one is right to 13), and a step Giac takes in doubles prints a double, which the reads see (G140). A
 *  literal inside an index stays exact (`m[[0,1]]` fails, `m[evalf([0,1])]` reads an element). */
export function literalsAtDigits(text: string): string {
  let out = "";
  let i = 0;
  for (const { start, close } of outerLiterals(text, "typed")) {
    out += `${text.slice(i, start)}evalf(${toExactLiterals(text.slice(start, close + 1))})`;
    i = close + 1;
  }
  return out + text.slice(i);
}

/**
 * G38: `text` (Giac's print of a value computed at P digits) with every float printed as Giac prints it at the display
 * digits `n` (the host's Digits must be `n`): each literal is rounded to n significant digits here and read back by
 * Giac, which prints it in its own style (`3.33333333333e+19`, `0.5`). The input is not run again, so no decision
 * made at P is redone at n (`piecewise(sin(10^50)>0,x,evalf(1/2)*x)` stays 0.5*x). A string's digits are text (G382).
 */
export function floatsAtDigits(giac: Giac, text: string, n: number): string {
  return mapNumbers(text, (mant, e) => {
    const m = mant.includes(".") || e ? /^(\d*)\.?(\d*)(?:e([+-]?\d+))?$/.exec(mant + (e ?? "")) : null; // an integer is no float
    if (!m) return null;
    const all = m[1]! + m[2]!;
    const lead = all.search(/[1-9]/);
    if (lead < 0) return "0.0";
    let digits = all.slice(lead);
    let exp = m[1]!.length - lead + Number(m[3] ?? 0); // value = 0.<digits> × 10^exp
    if (digits.length <= n) return null;
    let kept = BigInt(digits.slice(0, n)) + (digits.charAt(n) >= "5" ? 1n : 0n);
    if (kept.toString().length > n) {
      kept /= 10n;
      exp += 1;
    }
    digits = kept.toString();
    const out = giac.eval(`0.${digits}e${exp}`);
    return isError(out) ? null : out.trim();
  }, "printed");
}

/** G58: the longest text Home runs Giac's regroup on. regroup does not look at its interrupt, and on long texts it ran
 *  past 20 s (DEG acos(10^400) before G46, r16 A.3); a longer text is shown as Giac printed it. */
export const REGROUP_MAX = 2048;

/** G38: Giac's text `text` of a non-number computed at P, read back into `slot` with its floats at the display digits
 *  `n` (floatsAtDigits; the host's Digits must be `n`), so Giac orders and prints it as at n (`x^2-2.0`, where the P
 *  floats print `-2.000…+x^2`; regroup sorts the terms). Null when it does not read back. */
export function floatsShown(giac: Giac, text: string, n: number, slot: string): string | null {
  const t = giac.eval(`${slot}:=(${floatsAtDigits(giac, text, n)})`);
  if (isError(t)) return null;
  // Reading back keeps the P order of the terms; regroup sorts them as Giac does for doubles (not on a long text, G58).
  if (t.length > REGROUP_MAX) return t;
  const r = giac.eval(`regroup(${slot})`);
  if (isError(r) || r === "undef") return t;
  giac.eval(`${slot}:=regroup(${slot})`);
  return r;
}

// --- evalf(e,n), approx(e,n): the precision an input asks for (decisions M4-6) ---------------------------------------

const PRECISION_FNS = ["evalf", "approx"];
const INTEGER = /^\s*\d+\s*$/;

/** A precision text that is an integer literal (`20`, ` 15 `): the one form the readers of n take as typed. */
export function isLiteral(n: string): boolean {
  return INTEGER.test(n);
}

/** Every `evalf(e,n)` and `approx(e,n)` in `input` with its precision text n replaced by `f(n)`; one for which `f`
 *  gives null is kept, and its arguments are walked as they are. */
export function mapPrecisions(input: string, f: (n: string) => string | null): string {
  let out = "";
  let i = 0;
  for (const c of callsOf(input, PRECISION_FNS, "typed")) {
    if (c.at < i) continue;
    if (c.close < 0) return out + input.slice(i);
    const args = topLevelArgs(input.slice(c.open + 1, c.close), "typed");
    const n = args.length === 2 ? f(args[1]!) : null;
    out += input.slice(i, c.open + 1);
    out += n !== null ? `${mapPrecisions(args[0]!, f)},${n}` : mapPrecisions(input.slice(c.open + 1, c.close), f);
    out += ")";
    i = c.close + 1;
  }
  return out + input.slice(i);
}

/** Every `evalf(e,n)` and `approx(e,n)` in `input` whose n is an integer literal, with n replaced by `at(n)`. */
export function withAskedPrecision(input: string, at: (n: number) => number): string {
  return mapPrecisions(input, (n) => (isLiteral(n) ? String(at(parseInt(n, 10))) : null));
}

/** G91: `input` holds an `evalf(e,n)` or `approx(e,n)` whose n is no integer literal (a name, `2.5`; askedLiterals in
 *  asked.ts has made every other one a literal): the check cannot raise that precision, so the value is unchecked. */
export function unreadPrecision(input: string): boolean {
  let unread = false;
  mapPrecisions(input, (n) => {
    if (!isLiteral(n)) unread = true;
    return null;
  });
  return unread;
}

/** G91: the facts of a value whose input holds an unread precision (unreadPrecision), or, on the float path, a float
 *  that may stand beside a vector whose literal read failed (floatBesideVector, G832f1): ⚠ without a count, why "unchecked" (a warning it already has is kept). */
export function unreadFacts(facts: readonly ElementFacts[]): ElementFacts[] {
  return facts.map((f) => (f.exact ? f : { ...f, reliableDigits: null, warn: f.warn ?? ("unchecked" as const) }));
}

/** Most digits an `evalf(e,n)` may ask the display for (beyond it the digits setting applies). */
export const MAX_ASKED_DIGITS = 1000;

/** n when the whole input is `evalf(e,n)` or `approx(e,n)` with an integer literal 1 ≤ n ≤ MAX_ASKED_DIGITS: the
 *  digits CAS shows the result with (decisions M4-6); null otherwise. */
export function askedDigits(input: string): number | null {
  const args = wholeCall(input, "evalf", "typed") ?? wholeCall(input, "approx", "typed");
  if (!args || args.length !== 2 || !isLiteral(args[1]!)) return null;
  const n = parseInt(args[1]!, 10);
  return n >= 1 && n <= MAX_ASKED_DIGITS ? n : null;
}

/** Why the facts of a float result carry a warning (`why` of HomeResult); undefined when nothing is to be said.
 *  `expr`: the input as it was run again, null when it could not be (a value evaluated once). */
export function whyOf(facts: readonly ElementFacts[], expr: string | null): PrecisionWhy | undefined {
  const off = expr !== null && facts.some((f) => f.warn === "unaudited") ? unauditedIn(expr, "typed") : [];
  // Every name audited but the facts unaudited: a non-real value of a function COMPLEX_DEFINITIONS replaces, not read
  // through ours (DEG, or a stored name: complexReads).
  const complex = [...new Set(facts.flatMap((f) => f.complexFns ?? []))];
  const unaudited =
    off.length || !facts.some((f) => f.warn === "unaudited") ? off : complex.length ? complex : expr === null ? [] : complexReplacedIn(expr, "typed");
  // G182: a warn from a literal past the cap compared two evaluations (pastCap), so it is not "evaluated once"
  const past = facts.some((f) => f.pastCap && f.warn === "unchecked" && !(isZero(f.value.re) && isZero(f.value.im)));
  const rest = facts.filter((f) => !f.pastCap);
  const once = rest.some((f) => f.warn === "unchecked" && !(isZero(f.value.re) && isZero(f.value.im))) || (expr === null && facts.some((f) => f.warn));
  if (!unaudited.length && !once && !past) return undefined;
  return { ...(unaudited.length ? { unaudited } : {}), ...(once ? { once: true } : {}), ...(past ? { pastCap: true } : {}) };
}

/**
 * G71 (bug hunt N7): the calls Giac computes in a double whatever `Digits` is, by their name and argument count. Its
 * two-argument round and trunc evaluate x as a double (sin(10^50) is the sine of the double 1e50) and round in about 19
 * digits at most (`round(2/3,20)`, `round(10^17+1/3,2)` = 1e+17): Giac's `_round` and `_trunc` in usual.cc call
 * `_evalf` on x and then work on a C double or giac's `fPart` of a float. One-argument round stays audited (exact).
 */
const DOUBLE_FORMS: Readonly<Record<string, number>> = { round: 2, trunc: 2 };

/** The names of the DOUBLE_FORMS calls in `input` (`round(x,5)` → round; `round(x)` → none). Strings are skipped. */
export function doubleFormsIn(input: string, q: Quoting): string[] {
  const out: string[] = [];
  for (const { name, open, close } of callsOf(input, Object.keys(DOUBLE_FORMS), q)) {
    if (!out.includes(name) && close >= 0 && topLevelArgs(input.slice(open + 1, close), q).length === DOUBLE_FORMS[name]) out.push(name);
  }
  return out;
}

/** The functions of `input` that are not audited: off AUDITED_FUNCTIONS, or called in a DOUBLE_FORMS form. */
export function unauditedIn(input: string, q: Quoting): string[] {
  return [...new Set([...functionsIn(input, q).filter((f) => !AUDITED_FUNCTIONS.has(f)), ...doubleFormsIn(input, q)])];
}

/** Every function in the input is audited (unauditedIn), or in `also` (G44: the inverse functions an input's polish
 *  covers, a fact of that input only). */
export function isAudited(input: string, q: Quoting, also: readonly string[] = []): boolean {
  return unauditedIn(input, q).every((f) => also.includes(f));
}

// --- shapes: a scalar, a list, a matrix ------------------------------------------------------------------------------

/** `braces`: a value of Giac's list type (G109; a solve result too), shown and copied with braces as the G2 shows a
 *  list. */
export type Shape = { kind: "scalar" } | { kind: "list"; n: number; braces?: true } | { kind: "matrix"; rows: number; cols: number };

/** Elements above which a list or matrix is shown as Giac's text, unchecked (keeps Enter fast). */
export const MAX_ITEMS = 400;

/**
 * G103: the shape of a value from its kind (bridge-3): a sequence or a set is no number we format, nor a vector with
 * another prefix (`poly1[…]`; `list[…]`, Giac's list type, is a list only, with braces, G109), nor a list whose
 * elements are lists of different lengths or hold lists themselves (api.cc flattens every element, so their count is
 * not the shape's). Every other kind is a scalar. Null too for a list bridge-3 gave no elements (a print past 2 kB with over 400 of them).
 */
export function shapeOfValue(v: GiacValue): Shape | null {
  if (v.kind === "sequence" || v.kind === "set" || v.kind === "error") return null;
  if (v.kind !== "list" && v.kind !== "matrix") return { kind: "scalar" };
  const [n = 0, cols = 0] = v.shape ?? [];
  const els = v.elements;
  if (!els || n === 0 || n > MAX_ITEMS) return null;
  const listForm = v.text.startsWith(LIST_TYPE);
  if (!v.text.startsWith("[") && !listForm && !(v.kind === "matrix" && matrixTyped(v.text))) return null; // G130: zeros(2,3) again
  if (v.kind === "list") return els.length !== n ? null : listForm ? { kind: "list", n, braces: true } : { kind: "list", n };
  if (listForm || cols === 0 || n * cols > MAX_ITEMS || els.length !== n * cols) return null;
  return { kind: "matrix", rows: n, cols };
}

export function size(shape: Shape): number {
  return shape.kind === "scalar" ? 1 : shape.kind === "list" ? shape.n : shape.rows * shape.cols;
}

// --- reading values -------------------------------------------------------------------------------------------------

/** A printed rational (`-7/3`, `12`) as a DecimalValue, with its numerator and denominator lengths. */
export function rationalValue(text: string, keep?: number): { v: DecimalValue; p: bigint; q: bigint } | null {
  const m = RATIONAL.exec(text.trim());
  if (!m) return null;
  const p = BigInt(m[1] ?? "0");
  const q = BigInt(m[2] ?? "1");
  return { v: decimalFromRational(p, q, keep), p, q };
}

/**
 * G50: the digits a part printed as a double confirms when MPFR digits were asked (`asked` > DOUBLE_DIGITS + 1): one
 * fewer than it prints, since Giac rounds the double to 14 digits for print (asin(i) printed …955, the value is
 * …9543). Undefined for a rational, a zero, or a part printed with MPFR's digits. Giac's complex acos at 40 digits
 * printed its real part as 0.90455689430238 and both precisions agreed on it.
 */
export function shortDigits(text: string, asked: number): number | undefined {
  if (asked <= DOUBLE_DIGITS + 1) return undefined;
  const m = /^\s*-?(\d*)\.(\d*)(?:e[+-]?\d+)?\s*$/.exec(text);
  if (!m) return undefined;
  const sig = (m[1]! + m[2]!).replace(/^0+/, "");
  // Fewer than 14 digits: Giac drops trailing zeros, so a short print is a value that fits (round(-2.25,1) prints -2.2).
  if (sig.length < DOUBLE_DIGITS || sig.length > DOUBLE_DIGITS + 1) return undefined;
  return Math.max(0, sig.length - 1);
}

/** Runs fn with Giac's Digits set to d, then sets it back to `restore` (G102: through bridge-1 when the Giac has it). */
export function withDigits<T>(giac: Giac, d: number, restore: number, fn: () => T): T {
  const set = (n: number): void => (giac.digits ? giac.digits(n) : void giac.eval(`Digits:=${n}`));
  set(d);
  try {
    return fn();
  } finally {
    set(restore);
  }
}

/** G140: `double`, a nonzero part is a C double at a precision above a double's (bridge-3's `doubles`); `binary64`, the
 *  double each part's MPFR print equals (binary64Of; NaN where none), read at such a precision. */
export type Parts = { re: DecimalValue; im: DecimalValue; short?: number; double?: true; binary64?: readonly [number, number] };

/** G140: element `a` is a double, by bridge-3's flag or by the same binary64 in a part of `a` and of `b` (two
 *  precisions): an MPFR value left with few bits by a cancellation is a binary64 too (acosh(-1/2)'s real part at 60
 *  digits, -6.2E-62), but not the same one at the next precision. */
export function isDouble(a: Parts, b: Parts): boolean {
  const x = a.binary64;
  const y = b.binary64;
  return a.double === true || (x !== undefined && y !== undefined && [0, 1].some((i) => !Number.isNaN(x[i]!) && x[i] === y[i]));
}

/** A part bridge-3 gave (api.cc partText: an integer or `p/q` in base 10, a float as Giac prints it) as a DecimalValue
 *  of `keep` digits; null if it is not one. */
export function partValue(text: string, keep: number): DecimalValue | null {
  const t = text.trim();
  const q = /^(-?\d+)(?:\/(\d+))?$/.exec(t);
  if (q) return decimalFromRational(BigInt(q[1]!), BigInt(q[2] ?? "1"), keep);
  // `0.-000…`: Giac's print of a negative zero part (asin(2*i) at 40 digits).
  return decimalFromString(t.replace(/^-?0\.-?0*$/, "0"), keep);
}

/**
 * G103: the parts bridge-3 gave for every element of `v` at `prec` digits (`at[prec]`: evalf of each element), as
 * decimals of `keep` digits; null when there are none of `n` elements. A part bridge-3 says is a C double where MPFR
 * digits were asked (`doubles`) is read from the element's kind: an element that is a number already (a stored double,
 * Giac's complex acos) confirms one digit fewer than it prints (shortDigits); for one that is not, "double": at[]'s
 * evalf evaluated its argument at Digits first, and Giac's own evalf(…,P) of the stored value is what decides (it errs
 * for BesselJ(1,2), which stays symbolic at 40 digits and has no MPFR path, and gives 3*x^2 with x a stored double).
 */
export function atParts(v: GiacValue, prec: number, keep: number, n: number): Parts[] | null | "double" {
  const at = v.at?.[String(prec)];
  if (!at || at.length !== n) return null;
  const dbl = v.doubles?.[String(prec)] ?? [];
  const out: Parts[] = [];
  for (let k = 0; k < n; k++) {
    const [reT, imT] = at[k]!;
    const a = partValue(reT, keep);
    const b = partValue(imT, keep);
    if (!a || !b) return null;
    const d = dbl[k] ?? 0;
    const kind = v.kinds?.[k] ?? v.kind;
    const mpfr = prec > DOUBLE_DIGITS + 1;
    if (d && mpfr && kind !== "float" && kind !== "complex") return "double";
    const short = [d & 1 ? shortDigits(reT, prec) : undefined, d & 2 ? shortDigits(imT, prec) : undefined].filter((x): x is number => x !== undefined);
    // a part that is 0 has no digits a double could get wrong (DEG cosh(90*i)'s imaginary part)
    const double = mpfr && ((d & 1 && !isZero(a)) || (d & 2 && !isZero(b)));
    // read again with the digits Giac printed when `keep` cut them
    const full = (t: string, x: DecimalValue): DecimalValue | null => (keep >= prec ? x : partValue(t, prec));
    const part64 = (t: string, x: DecimalValue): number => {
      const y = full(t, x);
      return (y && binary64Of(y, prec)) ?? NaN;
    };
    const b64 = mpfr ? ([part64(reT, a), part64(imT, b)] as const) : undefined;
    out.push({
      re: a,
      im: b,
      ...(short.length ? { short: Math.min(...short) } : {}),
      ...(double ? { double: true as const } : {}),
      ...(b64 && b64.some((x) => !Number.isNaN(x)) ? { binary64: b64 } : {}),
    });
  }
  return out;
}

/** atParts where a value that is no number yet has none (the float paths, which read numbers Giac computed). */
export function numbersAt(v: GiacValue, prec: number, keep: number, n: number): Parts[] | null {
  const at = atParts(v, prec, keep, n);
  return at === "double" ? null : at;
}

/** G103: the value of `text` evaluated once (bridge-3) with its parts at `prec`, when it is a number of `shape`; the
 *  value too (its print, its kind). */
export function valueAt(giac: Giac, text: string, shape: Shape, prec: number, keep: number): { v: GiacValue; parts: Parts[] | null } {
  const v = giac.value(text, [prec]);
  const s = shapeOfValue(v);
  const same = s !== null && size(s) === size(shape) && s.kind === shape.kind;
  return { v, parts: same ? numbersAt(v, prec, keep, size(shape)) : null };
}

/** G103: an exact rational from bridge-3's [num, den] (a sign in the denominator, Giac's 1/-2, is moved up). */
export function rationalOf(nd: readonly [string, string] | null | undefined, keep: number): { v: DecimalValue; p: bigint; q: bigint } | null {
  if (!nd) return null;
  const sign = BigInt(nd[1]) < 0n ? -1n : 1n;
  const p = sign * BigInt(nd[0]);
  const q = sign * BigInt(nd[1]);
  return q === 0n ? null : { v: decimalFromRational(p, q, keep), p, q };
}

/** G103: Giac's symbolic re() and im() of every element of `expr` (bridge-3, one call) as exact rationals where they
 *  are (null where not); null when Giac gave no such parts (an error, a time-out). */
export function splitParts(giac: Giac, expr: string, n: number, keep: number): { re: ReturnType<typeof rationalOf>[]; im: ReturnType<typeof rationalOf>[] } | null {
  const v = giac.value(partsOf(expr), []);
  const ex = v.exact;
  if (v.kind === "error" || !ex || ex.length !== 2 * n) return null;
  return { re: ex.slice(0, n).map((x) => rationalOf(x, keep)), im: ex.slice(n).map((x) => rationalOf(x, keep)) };
}

/** One element's facts (ValueFacts with its value; `why` is the whole result's, never an element's). */
export interface ElementFacts extends ValueFacts {
  value: ComplexValue;
  /** The exact numerator or denominator has more than maxExactDigits digits. */
  big: boolean;
  /** G50f1: the functions Giac gets wrong on complex arguments that made this value unaudited (why.unaudited). */
  complexFns?: readonly string[];
  /** G59: the working digits the value of an exact non-rational element was read at (its last agreement level). */
  at?: number;
  /** G182: the ⚠ unchecked is from a literal past MAX_EVAL_DIGITS (uncheckedPastCap): P and P + 20 were compared (why.pastCap). */
  pastCap?: true;
}

/** `b` with its noise parts (noisePart against `a`) set to 0: a part below the rounding is not shown (G60). */
export function denoised<T extends ComplexValue>(a: ComplexValue, b: T, aPrecision: number): T {
  const re = noisePart(a, b, "re", aPrecision);
  const im = noisePart(a, b, "im", aPrecision);
  return re || im ? { ...b, ...(re ? { re: ZERO } : {}), ...(im ? { im: ZERO } : {}) } : b;
}

/** Confirmed digits of a complex value: the weaker of its two parts (an exactly zero part and a noise part need no
 *  check). */
export function confirmedComplex(a: ComplexValue, b: ComplexValue, aPrecision: number, cap: number): number {
  let n = cap;
  for (const k of ["re", "im"] as const) {
    if ((isZero(a[k]) && isZero(b[k])) || noisePart(a, b, k, aPrecision)) continue;
    n = Math.min(n, confirmedDigits(a[k], b[k], aPrecision, cap));
  }
  return n;
}

/**
 * A value that is 0 in every evaluation but not known to be exactly 0 (not an exact rational) has no confirmed digit:
 * `exp(10^-70)-1` is 0 at any working precision. It gets ⚠ without a count, never ≈ 0 (owner, 2026-10-13, G3).
 */
export function zeroUnconfirmed(f: ElementFacts): ElementFacts {
  return !f.exact && !f.warn && isZero(f.value.re) && isZero(f.value.im) ? { ...f, warn: "unchecked" } : f;
}
