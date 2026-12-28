// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (F613; owner, 2026-12-24, Q15): in DEG an exact CAS answer that is a number still holding a trig call is drawn as
// its value: "(−180cos(π)+180)/π" reads as 360/π, though cos(π) there is cos(π°). The value and its facts are approx's;
// the exact radian text stays what Ans, chips and a name hold. Only erasable TypeScript syntax.
import { hasAngleFactor } from "./angles.ts";
import { confirmedDigits, roundSignificant, type DecimalValue } from "./format.ts";
import { callsOf, isError } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { PERIODIC } from "./names.ts";
import { floatsAtView } from "./shownText.ts";
import { denoised } from "./numericRead.ts";
import { floatFacts, hasFloat, shapeOfValue, unauditedIn, valueAt, valuePrecision, withDigits, type ElementFacts, type Giac, type Shape } from "./numeric.ts";

const TRIG = [...PERIODIC];
// what Giac could not do: its value would be a quadrature (or a numeric sum), with the same digits at every `Digits`, so
// agrees cannot check it (a claimed 13th digit was wrong, one read took 10 s); ≈ gives the number (decisions.md)
const UNDONE = ["integrate", "sum"];

export interface DegValue {
  facts: ElementFacts[];
  shape: Shape;
}

/** `text` (an exact answer as shown, floatsAtView) reads wrongly in degrees: a trig call, and no free name (with one it is a
 *  formula, not a number, and stays). */
function trigNumber(giac: Giac, text: string): boolean {
  if (text.includes('"') || hasFloat(text) || hasAngleFactor(text, "printed") || !callsOf(text, TRIG, "printed").length) return false;
  return giac.eval(`lname(${text})`) === "[]";
}

/** A part that is not 0 but lies below the other part's last shown digit. */
function negligible(part: DecimalValue, other: DecimalValue, digits: number): boolean {
  return part.digits !== "" && other.digits !== "" && other.exp - part.exp > digits;
}

/** A negligible part (cancellation noise or a true small part: one precision cannot tell) is settled by a read of `input`
 *  at more digits: noise by G60's rule becomes 0 (asin(cos(asin(10))): 1.6E-59 beside 171.5*i), a part that reads the same
 *  stays (asinh(-10^20+i)); null, so the exact form stays, for any other. */
function settled(giac: Giac, input: string, value: DegValue, digits: number): DegValue | null {
  if (!value.facts.some(({ value: { re, im } }) => negligible(re, im, digits) || negligible(im, re, digits))) return value;
  const P = valuePrecision(digits);
  const more = withDigits(giac, P + 60, digits, () => valueAt(giac, `pasdv:=${input}`, value.shape, P + 60, P + 60).parts);
  if (!more || more.length !== value.facts.length) return null;
  let unsettled = false;
  const facts = value.facts.map((f, k) => {
    const b = more[k]!;
    const v = denoised(f.value, b, P);
    unsettled ||= (negligible(v.re, v.im, digits) && confirmedDigits(v.re, b.re, P, digits) < digits) || (negligible(v.im, v.re, digits) && confirmedDigits(v.im, b.im, P, digits) < digits);
    return { ...f, value: v };
  });
  return unsettled ? null : { facts, shape: value.shape };
}

/** `input` (an `approx(…)`) run and read as ≈ does, its precision checked, or null when it gives no float with a confirmed
 *  and checked digit in every element (a count of 0, or "unchecked": acos(cos(10^-2000)) read 0 at every precision;
 *  "unaudited" without a count is numeric integration). */
function read(giac: Giac, input: string, digits: number, hidden: boolean): DegValue | null {
  const out = withDigits(giac, valuePrecision(digits), digits, () => giac.eval(`pasdv:=${input}`));
  const shape = !isError(out) && hasFloat(out) ? shapeOfValue(giac.value("pasdv", [])) : null;
  const facts = shape ? floatFacts(giac, "pasdv", input, shape, digits, digits, input, hidden) : null;
  const confirmed = facts?.every((f) => f.exact || (f.reliableDigits !== 0 && f.warn !== "unchecked"));
  return shape && facts && confirmed ? settled(giac, input, { facts, shape }, digits) : null;
}

/** A part rounded to the `claim` digits its facts claim. */
function rounded(v: DecimalValue, claim: number): string {
  const r = roundSignificant(v, claim); // exactly `claim` digits, or "0"
  return `${r.neg ? "-" : ""}${r.digits}e${r.exp}`;
}

/** Every element of `value`, read from the typed input, agrees with the answer it replaces, `approx(shownForm)`, to the
 *  digits its facts claim: numeric work on the typed input can be wrong, and ⚠ on it must not take the place of a right
 *  exact answer. Two reads of that answer, both needed: the plain one at P (where Giac has no value at P, Psi next to a
 *  pole, the checked read falls back to the same doubles as the typed one) and the checked one (at P alone sin(10^70)
 *  is noise, the same as resoudre's). */
function agrees(giac: Giac, shownForm: string, value: DegValue, digits: number, hidden: boolean): boolean {
  const P = valuePrecision(digits);
  const input = `approx(${shownForm})`;
  const plain = withDigits(giac, P, digits, () => valueAt(giac, `pasdv:=${input}`, value.shape, P, P).parts);
  if (!plain || plain.length !== value.facts.length) return false;
  const checked = read(giac, input, digits, hidden);
  if (!checked || checked.facts.length !== value.facts.length) return false;
  return value.facts.every((f, k) => {
    const claim = f.reliableDigits ?? digits;
    const g = checked.facts[k]!;
    if (g.reliableDigits != null && g.reliableDigits < claim) return false;
    // a part below the other part's last shown digit, in one and 0 or as small in the other, is the same nothing
    const same = (a: DecimalValue, b: DecimalValue, aBeside: DecimalValue, bBeside: DecimalValue): boolean =>
      (negligible(a, aBeside, digits) && (b.digits === "" || negligible(b, bBeside, digits))) || rounded(a, claim) === rounded(b, claim);
    const { re, im } = f.value;
    return [plain[k]!, g.value].every((w) => same(re, w.re, im, w.im) && same(im, w.im, re, w.re));
  });
}

/** The value of the answer `text`, which `typed` gave, or null when the exact form is to stay: it holds an integral or sum
 *  Giac left undone (no read of it at all: assigning it runs the integration again), the shown answer is no such number, or approx gives no float with a confirmed and checked digit in every element. An angle past the cap is never
 *  asked: its float is noise (cos(e^(10!)) "-0.7"). `hidden`: CasRun.icdfHidden.
 *  An input with an unaudited function (int, sum) is run as ≈ runs it, so it gets ≈'s mark and reason, kept only where
 *  approx of the shown answer agrees (agrees); else the shown answer is (approx of the input can leave noise:
 *  cos(atan(2i)) a real part of 1E-60). */
export function degValue(giac: Giac, text: string, typed: string, digits: number, hidden: boolean): DegValue | null {
  if (text.includes('"') || hasFloat(text) || !callsOf(text, TRIG, "printed").length || callsOf(text, UNDONE, "printed").length) return null;
  // the answer as the row shows it, regrouped (G575): Giac's unreduced text can hold a trig call the shown one has not
  giac.eval(`pasdv:=${text}`);
  const shownForm = floatsAtView(giac, text, "pasdv", digits).text;
  let value: DegValue | null = null;
  if (trigNumber(giac, shownForm) && !angleTooBig(giac, text, valuePrecision(digits), "printed")) {
    const unaudited = unauditedIn(typed, "typed").length > 0;
    value = read(giac, `approx(${unaudited ? typed : shownForm})`, digits, hidden);
    if (unaudited && value && !agrees(giac, shownForm, value, digits, hidden)) value = null;
  }
  giac.eval("purge(pasdv)");
  return value;
}
