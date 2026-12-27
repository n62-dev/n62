// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (F613; owner, 2026-12-24, Q15): in DEG an exact CAS answer that is a number still holding a trig call is drawn as
// its value: "(−180cos(π)+180)/π" reads as 360/π, though cos(π) there is cos(π°). The value and its facts are approx's;
// the exact radian text stays what Ans, chips and a name hold. Only erasable TypeScript syntax.
import { hasAngleFactor } from "./angles.ts";
import { callsOf, isError } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { PERIODIC } from "./names.ts";
import { floatsAtView } from "./shownText.ts";
import { floatFacts, hasFloat, shapeOfValue, unauditedIn, valuePrecision, withDigits, type ElementFacts, type Giac, type Shape } from "./numeric.ts";

const TRIG = [...PERIODIC];

export interface DegValue {
  facts: ElementFacts[];
  shape: Shape;
}

/** `text` (an exact answer, Giac's radian text) reads wrongly in degrees: a trig call, and no free name (with one it is a
 *  formula, not a number, and stays). */
function trigNumber(giac: Giac, text: string): boolean {
  if (text.includes('"') || hasFloat(text) || hasAngleFactor(text, "printed") || !callsOf(text, TRIG, "printed").length) return false;
  return giac.eval(`lname(${text})`) === "[]";
}

/** The value of the answer `text`, which `typed` gave, or null when the exact form is to stay: it is no such
 *  number, or approx gives no float with a confirmed digit in every element. An angle past the cap is never asked: its
 *  float is noise (cos(e^(10!)) "-0.7"). `hidden`: CasRun.icdfHidden.
 *  An input with an unaudited function (int, sum) is run as ≈ runs it, so it gets ≈'s mark and reason; else the exact
 *  answer itself is (approx of the input can leave noise: cos(atan(2i)) a real part of 1E-60). */
export function degValue(giac: Giac, text: string, typed: string, digits: number, hidden: boolean): DegValue | null {
  if (!trigNumber(giac, text) || angleTooBig(giac, text, valuePrecision(digits), "printed")) return null;
  // the answer as the row would show it, regrouped (G575): Giac's unreduced text leaves the noise too
  const reduced = (): string => (giac.eval(`pasdv:=${text}`), floatsAtView(giac, text, "pasdv", digits).text);
  const input = `approx(${unauditedIn(typed, "typed").length ? typed : reduced()})`;
  const out = withDigits(giac, valuePrecision(digits), digits, () => giac.eval(`pasdv:=${input}`));
  const shape = !isError(out) && hasFloat(out) ? shapeOfValue(giac.value("pasdv", [])) : null;
  const facts = shape ? floatFacts(giac, "pasdv", input, shape, digits, digits, input, hidden) : null;
  giac.eval("purge(pasdv)");
  return shape && facts?.every((f) => f.reliableDigits !== 0) ? { facts, shape } : null;
}
