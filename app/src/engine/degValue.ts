// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (F613; owner, 2026-12-24, Q15): in DEG an exact CAS answer that is a number still holding a trig call is drawn as
// its value: "(−180cos(π)+180)/π" reads as 360/π, though cos(π) there is cos(π°). The value and its facts are the ones
// ≈ (approx) gives; the exact radian text stays what Ans, chips and a name hold. Only erasable TypeScript syntax.
import { hasAngleFactor } from "./angles.ts";
import { callsOf, isError } from "./giacPrint.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { PERIODIC } from "./names.ts";
import { floatFacts, hasFloat, shapeOfValue, valuePrecision, withDigits, type ElementFacts, type Giac, type Shape } from "./numeric.ts";

const TRIG = [...PERIODIC];

export interface DegValue {
  facts: ElementFacts[];
  shape: Shape;
  /** The input the value's facts come from: approx(…). */
  input: string;
}

/** `text` (an exact answer, Giac's radian text) reads wrongly in degrees: a trig call, and no free name (with one it is a
 *  formula, not a number, and stays). */
function trigNumber(giac: Giac, text: string): boolean {
  if (text.includes('"') || hasFloat(text) || hasAngleFactor(text, "printed") || !callsOf(text, TRIG, "printed").length) return false;
  return giac.eval(`lname(${text})`) === "[]";
}

/** The value of the answer `text`, run from `expr` (what gave it), or null when the exact form is to stay: it is no such
 *  number, or approx gives no float with a confirmed digit in every element. An angle past the cap is never asked: its
 *  float is noise (cos(e^(10!)) "-0.7"). `hidden`: CasRun.icdfHidden. */
export function degValue(giac: Giac, text: string, expr: string, digits: number, hidden: boolean): DegValue | null {
  if (!trigNumber(giac, text) || angleTooBig(giac, text, valuePrecision(digits), "printed")) return null;
  const input = `approx(${expr})`;
  const out = withDigits(giac, valuePrecision(digits), digits, () => giac.eval(`pasdv:=${input}`));
  const shape = !isError(out) && hasFloat(out) ? shapeOfValue(giac.value("pasdv", [])) : null;
  const facts = shape ? floatFacts(giac, "pasdv", input, shape, digits, digits, input, hidden) : null;
  giac.eval("purge(pasdv)");
  return shape && facts?.every((f) => f.reliableDigits !== 0) ? { facts, shape, input } : null;
}
