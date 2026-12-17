// SPDX-License-Identifier: GPL-3.0-or-later
// G856: evalf of Γ next to a pole. Giac's Γ of a real float is MPFR's at any precision above a double's (patch 0103 for a
// negative one), but a double of the argument has lost its distance to the pole (-2+10^-20 is -2), so the double read of
// floatFacts' unaudited check confirms nothing there, however right the read at P is.
import { namesIn, wholeCall } from "./giacPrint.ts";
import { DOUBLE_DIGITS, unauditedIn } from "./numericRead.ts";
import type { Parts } from "./numericRead.ts";
import { confirmedComplex } from "./numericRead.ts";

/** `expr` is `evalf(Gamma(a))` or `approx(Gamma(a))`, with or without digits asked, and `a` is made of numbers, pi, e and
 *  audited functions only: no stored name (it may hold a double), no i and no other numeric routine. */
export function isGammaValue(expr: string): boolean {
  const asked = wholeCall(expr, "evalf", "typed") ?? wholeCall(expr, "approx", "typed");
  const args = asked && asked.length <= 2 ? wholeCall(asked[0] ?? "", "Gamma", "typed") : null;
  const a = args?.length === 1 ? args[0]! : null;
  return a !== null && unauditedIn(a, "typed").length === 0 && namesIn(a, "typed").every((n) => n === "pi" || n === "e");
}

/** The two MPFR reads decide `expr`: a Γ value whose read at P is real and no double, and whose double read does not
 *  even share the digits shown (at most DOUBLE_DIGITS - 2, a double's safe ones), or one with no number at P at all (the
 *  argument rounds onto the pole there; the check starts higher for a long literal). Away from a pole the two reads
 *  agree and the value keeps its ⚠. */
export function nextToPole(expr: string, double: readonly Parts[], atP: readonly Parts[] | null, digits: number, P: number): boolean {
  if (!isGammaValue(expr)) return false;
  if (atP === null) return true;
  const d = double[0], m = atP[0];
  if (!d || !m || m.double || m.im.digits !== "") return false;
  return confirmedComplex(d, m, DOUBLE_DIGITS, P) < Math.min(digits, DOUBLE_DIGITS - 2);
}
