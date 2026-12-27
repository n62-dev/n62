// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (F613; owner, 2026-12-24, Q15): in DEG an exact CAS answer that is a number still holding a trig call is drawn as
// its value: "(−180cos(π)+180)/π" reads as 360/π, though cos(π) there is cos(π°). The value and its facts are approx's;
// the exact radian text stays what Ans, chips and a name hold. Only erasable TypeScript syntax.
import { hasAngleFactor } from "./angles.ts";
import { confirmedDigits, type DecimalValue } from "./format.ts";
import { callsOf, isError } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { PERIODIC } from "./names.ts";
import { floatsAtView } from "./shownText.ts";
import { denoised } from "./numericRead.ts";
import { floatFacts, hasFloat, shapeOfValue, unauditedIn, valueAt, valuePrecision, withDigits, type ElementFacts, type Giac, type Shape } from "./numeric.ts";

const TRIG = [...PERIODIC];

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

/** The value of the answer `text`, which `typed` gave, or null when the exact form is to stay: the shown answer is no such
 *  number, or approx gives no float with a confirmed and checked digit in every element. An angle past the cap is never
 *  asked: its float is noise (cos(e^(10!)) "-0.7"). `hidden`: CasRun.icdfHidden.
 *  An input with an unaudited function (int, sum) is run as ≈ runs it, so it gets ≈'s mark and reason; else the shown
 *  answer is (approx of the input can leave noise: cos(atan(2i)) a real part of 1E-60). */
export function degValue(giac: Giac, text: string, typed: string, digits: number, hidden: boolean): DegValue | null {
  if (text.includes('"') || hasFloat(text) || !callsOf(text, TRIG, "printed").length) return null;
  // the answer as the row shows it, regrouped (G575): Giac's unreduced text can hold a trig call the shown one has not
  giac.eval(`pasdv:=${text}`);
  const shownForm = floatsAtView(giac, text, "pasdv", digits).text;
  let value: DegValue | null = null;
  if (trigNumber(giac, shownForm) && !angleTooBig(giac, text, valuePrecision(digits), "printed")) {
    const input = `approx(${unauditedIn(typed, "typed").length ? typed : shownForm})`;
    const out = withDigits(giac, valuePrecision(digits), digits, () => giac.eval(`pasdv:=${input}`));
    const shape = !isError(out) && hasFloat(out) ? shapeOfValue(giac.value("pasdv", [])) : null;
    const facts = shape ? floatFacts(giac, "pasdv", input, shape, digits, digits, input, hidden) : null;
    // no confirmed digit: a count of 0, or "unchecked" (acos(cos(10^-2000)) read 0 at every precision); "unaudited"
    // without a count is numeric integration
    const confirmed = facts?.every((f) => f.exact || (f.reliableDigits !== 0 && f.warn !== "unchecked"));
    if (shape && facts && confirmed) value = settled(giac, input, { facts, shape }, digits);
  }
  giac.eval("purge(pasdv)");
  return value;
}
