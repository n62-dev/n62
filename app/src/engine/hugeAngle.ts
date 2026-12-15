// SPDX-License-Identifier: GPL-3.0-or-later
// G814 (F145, F462): a periodic function of an angle past the cap. Reduced modulo 2*pi, an angle of n integer digits
// needs its value to n digits before its first fraction digit, and MPFR does that reduction with no look at Giac's
// interrupt: cos(e^(10!)) (1575968 digits) takes 9 s, cos(cosh(2ᴇ8)) minutes, cos(e^(6.02ᴇ8)+120) traps the worker.
// No precision we run (MAX_EVAL_DIGITS) holds such an angle, so no digit can be confirmed: Home answers ⚠ with no digit
// at once (homeEval.ts). The size is taken as log10 |angle| from the angle alone at 30 digits (MPFR, past the double's
// range), which reduces no angle: an angle that holds a periodic call itself is sized after that call was (innermost
// first), and the check stops at the first one past the cap. An angle that runs anything stateful (a store, a random
// draw, a call of a user function, which may store: inc(x):={c:=c+1;c}) is never sized, since sizing runs it: no reason.
import { callsOf, functionsIn, isError, namesIn, topLevelArgs, type Quoting } from "./giacPrint.ts";
import { LEVELS_ABOVE, literalPastCap } from "./literalPrec.ts";
import { notBuiltin, PERIODIC } from "./names.ts";
import { changesState } from "./novalue.ts";
import type { GiacValue } from "./bridge.ts";
import { decisionArgs } from "./decisions.ts";
import { decisionName } from "./decisionAlias.ts";
import { ZERO_VALUE } from "./format.ts";
import { namesOf } from "./lname.ts";
import { MAX_EVAL_DIGITS, shapeOfValue, type ElementFacts, type Giac } from "./numeric.ts";
import { EXPONENT_OVERFLOW, floatBasePowers } from "./powers.ts";

/** The digits the size is asked at: past DOUBLE_DIGITS, so MPFR's float, whose exponent holds 10^(3·10^8). */
const SIZE_DIGITS = 30;

/** More periodic calls than this are not sized (a sum of 30000 sin(1), G403f1): the check is left out, as before G814. */
const MAX_CALLS = 64;

/** Names an angle may hold that are no stored value: the angle mode's factor and the constants. */
const CONSTANTS: ReadonlySet<string> = new Set(["pasdeg", "pi", "i", "e"]);

/** A periodic call's angle and where its brackets stand. */
interface Angle {
  arg: string;
  from: number;
  to: number;
}

/** Whether an angle of `log10` (log10 of its size) is past the cap at P: its integer digits n with n + P and the levels
 *  of the check above it past MAX_EVAL_DIGITS, the line G141 draws for a literal (literalPrec.ts literalStart). */
export function pastCapSize(log10: number, P: number): boolean {
  if (!(log10 >= 0)) return false;
  const n = Math.floor(log10) + 1;
  return n + P + LEVELS_ABOVE > MAX_EVAL_DIGITS;
}

/** The log10 of a size Giac printed (`0.1575967815930520e7`), Infinity past MPFR's range; null for no real number (a free
 *  name, a zero). Read as a number, never by a pattern (P20). */
export function log10Of(printed: string): number | null {
  const t = printed.trim();
  if (t === "+infinity" || t === "infinity") return Infinity;
  const v = t === "" ? NaN : Number(t);
  return Number.isFinite(v) ? v : null;
}

/** An angle whose size is plain from its text, under the cap: no name but the constants and no call, power or
 *  factorial, so it has at most as many digits as characters (sin(1), cos(pasdeg*30), tan(pi/7) ask Giac nothing). */
function plainlySmall(arg: string, P: number, q: Quoting): boolean {
  if (arg.includes("^") || arg.includes("!") || namesIn(arg, q).some((n) => !CONSTANTS.has(n))) return false;
  if (callsOf(arg, undefined, q).length) return false;
  return !pastCapSize(arg.length, P);
}

/** Whether sizing `arg` would change state (rules-core principle 3: a stateful input never runs twice): it stores, draws a
 *  random number (changesState) or calls a function `userFn` names. */
function runsState(arg: string, q: Quoting, userFn: (name: string) => boolean): boolean {
  return changesState(arg, q) || functionsIn(arg, q).some(userFn);
}

/** The periodic calls of `text`, innermost first, without those whose angle is plainly small or would change state when
 *  sized (runsState); null for too many or one that does not close. */
function anglesOf(text: string, P: number, q: Quoting, userFn: (name: string) => boolean): Angle[][] | null {
  const calls = callsOf(text, PERIODIC, q);
  if (calls.length > MAX_CALLS || calls.some((c) => c.close < 0)) return null;
  const all = calls.map((c) => ({ arg: text.slice(c.open + 1, c.close), from: c.open, to: c.close }));
  // the level of a call: 0 when its brackets hold no periodic call, else one more than the deepest inside
  const memo = new Map<Angle, number>();
  const level = (a: Angle): number => {
    const known = memo.get(a);
    if (known !== undefined) return known;
    const l = Math.max(-1, ...all.filter((b) => b.from > a.from && b.to < a.to).map(level)) + 1;
    memo.set(a, l);
    return l;
  };
  const levels: Angle[][] = [];
  for (const a of all) {
    if (plainlySmall(a.arg, P, q) || runsState(a.arg, q, userFn)) continue;
    (levels[level(a)] ??= []).push(a);
  }
  return levels.filter((l) => l.length);
}

/** log10 of each angle's size (MPFR's log10 of the float, which reduces nothing), in one Giac call; an angle past powLimit (Giac's exact 3^(10!)) from its base's float
 *  (powers.ts, G576), one call each. The abs is the float's: Giac's exact abs of a complex angle can run to its interrupt
 *  (|90-10^-6+cos((1-10^-12 i)^pi)|, 400 ms a call). Only an exponent overflow is asked again; any other error is no size. */
function sizes(giac: Giac, angles: Angle[]): (number | null)[] {
  const size = (a: string): string => `log10(abs(evalf(${a},${SIZE_DIGITS})))`;
  const v = giac.value(`[${angles.map((a) => size(a.arg)).join(",")}]`, []);
  if (v.kind === "list" && v.elements?.length === angles.length) return v.elements.map(log10Of);
  return angles.map((a) => {
    const out = giac.eval(size(a.arg));
    return log10Of(isError(out) && out.includes(EXPONENT_OVERFLOW) ? giac.eval(size(floatBasePowers(giac, a.arg, out))) : out);
  });
}

/**
 * G814: whether `text` (Giac text, as typed or as printed) holds a periodic call (sin, cos, tan, sec, csc, cot) whose
 * angle is past the cap at P. The angle in DEG is the typed one times pasdeg, so it is sized in radians as Giac reduces
 * it. An angle that is no real number (a free name) is no reason, nor one that would change state when sized (`userFn`:
 * the user's functions; by default every name that is no Giac built-in). Never asks Giac for a periodic call of an angle
 * that was not sized under the cap first (hugeAngle.test.ts).
 */
export function angleTooBig(giac: Giac, text: string, P: number, q: Quoting, userFn: (name: string) => boolean = notBuiltin(giac)): boolean {
  if (!callsOf(text, PERIODIC, q).length) return false;
  const levels = anglesOf(text, P, q, userFn);
  if (!levels) return false;
  for (const level of levels) if (sizes(giac, level).some((s) => s !== null && pastCapSize(s, P))) return true;
  return false;
}

/** G814: whether a name `typed` reads (a stored value, Ans) holds a periodic call of an angle past the cap: their values
 *  printed in one call (no evalf), then angleTooBig on that text (a stored cos(e^(10!)) read back). */
export function namedAngleTooBig(giac: Giac, typed: string, P: number, userFn: (name: string) => boolean = notBuiltin(giac)): boolean {
  const named = namesIn(typed, "typed").filter((n) => !CONSTANTS.has(n));
  if (!named.length) return false;
  const printed = giac.eval(`[${named.join(",")}]`);
  return !isError(printed) && angleTooBig(giac, printed, P, "printed", userFn);
}

/** G814f2: whether `typed` (Giac text as typed) reaches an angle past the cap, typed (angleTooBig) or through a name it
 *  reads, a stored value or the Ans chip (namedAngleTooBig): the one check Home's run, withoutHugeFloats and
 *  decidesOnHugeAngle share (floor(g) after g:=cos(e^(10!)) was decided on g's float, deaf for 8 s). */
export function reachesHugeAngle(giac: Giac, typed: string, P: number, userFn: (name: string) => boolean = notBuiltin(giac)): boolean {
  return angleTooBig(giac, typed, P, "typed", userFn) || namedAngleTooBig(giac, typed, P, userFn);
}

/** The calls that ask a float of their first argument (`approx(e)`, `evalf(e,n)`). */
const FLOAT_CALLS: readonly string[] = ["approx", "evalf"];

/** More of them than this are left as typed (each one is sized). */
const MAX_FLOAT_CALLS = 16;

/**
 * G814f1: `typed` with each approx or evalf call whose argument holds an angle past the cap (angleTooBig), or reads a
 * stored name that holds one (namedAngleTooBig: approx(g) of a stored cos(e^(10!))), replaced by that argument,
 * bracketed: Giac's exact run evaluates the float such a call forces, and its reduction is deaf (approx(cos(e^(10!)))
 * took 8 s). Outermost first, so a call inside a replaced one is found again in the new text.
 */
export function withoutHugeFloats(giac: Giac, typed: string, P: number, userFn: (name: string) => boolean = notBuiltin(giac)): string {
  let text = typed;
  const huge = (arg: string): boolean => reachesHugeAngle(giac, arg, P, userFn);
  for (let k = 0; k < MAX_FLOAT_CALLS; k++) {
    const hit = callsOf(text, FLOAT_CALLS, "typed").find((c) => c.close > c.open && huge(topLevelArgs(text.slice(c.open + 1, c.close), "typed")[0] ?? ""));
    if (!hit) return text;
    text = `${text.slice(0, hit.at)}(${topLevelArgs(text.slice(hit.open + 1, hit.close), "typed")[0]})${text.slice(hit.close + 1)}`;
  }
  return text;
}

/** G814: a decision of `typed` (decisions.ts decisionArgs; `printed`: Giac's text after the run, "" before it) is taken
 *  on an angle past the cap, typed or through a name (reachesHugeAngle, G814f2: floor(g), g>0): a guess at every level
 *  (as G156's literal), and Giac's own decision of it deaf. */
export function decidesOnHugeAngle(giac: Giac, typed: string, printed: string, P: number, userFn: (name: string) => boolean = notBuiltin(giac)): boolean {
  return decisionArgs(typed, printed, () => false).some((a) => reachesHugeAngle(giac, a, P, userFn));
}

/**
 * G815 fix round 2: `typed` (CAS's exact body) with each abs whose one argument reaches an angle past the cap, and decides
 * on none itself, replaced by quote(abs(a)), `a` Giac's exact text of the argument (`run`, at P): Giac keeps the call as
 * it stands and decides nothing (abs(cos(exp(3628800)))), where its own sign of the angle's cosine is a guess at every
 * precision we run, deaf for 8 s at P and again at P + 20 (abs(cos(e^(10!))) showed -cos(exp(3628800)) after 16 s, or
 * the 10 s timeout). abs alone: the view's regroup evaluates the held call again, which abs of an evaluated argument
 * answers at once and floor or sign do not (deaf, a guess). Null when nothing is held or a decision on such an angle is
 * left (a comparison, a floor, one around another), for a text that changes state or calls a function of the user's or
 * holds a literal past the cap (G156: decideTwice refuses it at once, abs(sin(10^2000))), or when an argument's run fails.
 * G815f1: with `bare`, `typed` with each held abs replaced by its bare argument, which holds no decision that reaches the
 * angle: casDecide decides the input's other decisions on it (a floor on its cut beside the held abs was Giac's guess).
 */
export function holdHugeDecisions(giac: Giac, typed: string, P: number, run: (e: string) => string, userFn: (name: string) => boolean = notBuiltin(giac)): { held: string; bare: string } | null {
  if (changesState(typed, "typed") || functionsIn(typed, "typed").some(userFn) || literalPastCap(typed, P, MAX_EVAL_DIGITS, "typed") || !decidesOnHugeAngle(giac, typed, "", P, userFn)) return null;
  const argOf = (c: { open: number; close: number }): string => typed.slice(c.open + 1, c.close);
  const held = callsOf(typed, undefined, "typed").filter((c) => {
    const a = argOf(c);
    return c.close > c.open && decisionName(c.name) === "abs" && topLevelArgs(a, "typed").length === 1 && reachesHugeAngle(giac, a, P, userFn) && !decidesOnHugeAngle(giac, a, "", P, userFn);
  });
  if (!held.length) return null;
  // the held calls are apart (one inside another would decide on the angle), so each is replaced from the last
  const replaced = (part: (c: (typeof held)[number]) => string | null): string | null => {
    let text = typed;
    for (const c of [...held].sort((x, y) => y.at - x.at)) {
      const p = part(c);
      if (p === null) return null;
      text = `${text.slice(0, c.at)}${p}${text.slice(c.close + 1)}`;
    }
    return text;
  };
  const bare = replaced((c) => `(${argOf(c)})`)!;
  if (decidesOnHugeAngle(giac, bare, "", P, userFn)) return null;
  const quoted = replaced((c) => {
    const a = run(argOf(c));
    return isError(a) ? null : `quote(${c.name}(${a}))`;
  });
  return quoted === null ? null : { held: quoted, bare };
}

/** G814: the facts of a number with no digit confirmed (⚠ 0): History draws "no digit confirmed" and no value. */
export const NO_DIGIT: ElementFacts = { value: { re: ZERO_VALUE, im: ZERO_VALUE }, exact: false, reliableDigits: 0, big: false };

/**
 * G814: Home's answer after its exact run (in `slot`, printed `out`) of a `typed` input whose angle was past the cap:
 * "noDigit" when the output still holds such an angle in a number (no free name, a scalar), or the exact run failed on
 * an exponent past powLimit (Giac's 3^(10!), EXPONENT_OVERFLOW, which the size took from its base's float) on a text of
 * calls and constants alone that stores nothing; "text" when it holds one beside a free name (Giac's text, as before);
 * null otherwise: Giac took the call away (cos(2*pi*10^2000) is 1), or any other error, whose message stands
 * (cos(e^(10!))+sqrt(1,2): no number exists to have no digit of).
 */
export function hugeAnswer(giac: Giac, slot: string, out: string, value: GiacValue, typed: string, assigns: boolean, P: number, userFn: (name: string) => boolean = notBuiltin(giac)): "noDigit" | "text" | null {
  if (isError(out)) return !assigns && out.includes(EXPONENT_OVERFLOW) && namesIn(typed, "typed").every((n) => CONSTANTS.has(n)) ? "noDigit" : null;
  if (!angleTooBig(giac, out, P, "printed", userFn)) return null;
  const names = namesOf(giac, slot);
  if (names?.length) return "text";
  return names && shapeOfValue(value)?.kind === "scalar" ? "noDigit" : null;
}
