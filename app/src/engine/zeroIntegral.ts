// SPDX-License-Identifier: GPL-3.0-or-later
// G841: a definite integral of an identically zero integrand (sin(x)^2+cos(x)^2-1) is exactly 0. Giac's integrator can spend
// Home's whole step budget on such an integrand before it sees the 0 (int(sin(x)^2+cos(x)^2-1,x,0,1): User interrupt), and
// the float path cannot confirm a value that is 0 (its digits are the rounding's noise). Run only after the exact run timed out:
//  1. the input IS one definite integral int(f,x,a,b) (outer brackets aside), with real bounds or ±∞, and no int, sum or
//     limit inside f;
//  2. Giac's simplify(f) is exactly 0: the proof;
//  3. the guard against a simplify that is wrong on the interval (ln(exp(i*x))-i*x): the numeric integral (romberg) at
//     Digits P and P + 20 is 0 within its absolute bound at both, |v| ≤ 10^(10−d) at Digits d, and the value at P + 20 is
//     no larger than the two values' difference (the rule of an == test's float difference, R18f2): a true value does
//     not shrink with the precision, the rounding's noise does.
// Erasable TypeScript only (Node runs it directly).
import { callsIn } from "./converge.ts";
import { callsOf, isError } from "./giacPrint.ts";
import { withDigits, type Giac } from "./numeric.ts";

export interface IntegralParts {
  f: string;
  x: string;
  a: string;
  b: string;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INFINITE = new Set(["inf", "+inf", "-inf", "infinity", "+infinity", "-infinity"]);
const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/** The parts of `input` when it is one definite integral (`int` or `integrate`, four arguments, a plain variable) and
 *  nothing else, outer brackets aside, with no int, sum or limit inside it; else null. */
export function wholeIntegral(input: string): IntegralParts | null {
  let whole = input.trim();
  // outer brackets around the whole only (not "(a)+(b)"): as hasNestedIntegral reads them (converge.ts)
  while (whole.startsWith("(") && callsOf(`f${whole}`, new Set(["f"]), "typed")[0]?.close === whole.length) whole = whole.slice(1, -1).trim();
  const calls = callsIn(whole);
  const c = calls[0];
  if (calls.length !== 1 || !c || c.kind !== "int" || c.args.length !== 4 || c.at !== 0 || c.end !== whole.length) return null;
  const [f, x, a, b] = c.args as [string, string, string, string];
  return NAME.test(x) ? { f, x, a, b } : null;
}

/** Whether `input` (Home's exact body, decimals as exact rationals) is a definite integral that is exactly 0: its integrand
 *  simplifies to 0 and the numeric integral at P and P + 20 agrees (the module's comment). Runs at Digits P and P + 20 and
 *  sets Digits back to `digits`; leaves no name. */
export function zeroIntegral(giac: Giac, input: string, P: number, digits: number): boolean {
  const parts = wholeIntegral(input);
  if (!parts) return false;
  const { f, x, a, b } = parts;
  return withDigits(giac, P, digits, () => {
    const realBound = (t: string): boolean => INFINITE.has(t.replace(/\s/g, "")) || giac.eval(`when(type(evalf(${t}))==DOM_FLOAT,1,0)`).trim() === "1";
    if (!realBound(a) || !realBound(b)) return false;
    if (giac.eval(`simplify(${f})`).trim() !== "0") return false;
    const at = (d: number): number | null => {
      const out = withDigits(giac, d, P, () => giac.eval(`romberg(${f},${x},${a},${b})`)).trim();
      if (isError(out) || !NUMBER.test(out)) return null;
      const v = Number(out);
      return Number.isFinite(v) && Math.abs(v) <= 10 ** (10 - d) ? v : null;
    };
    const vA = at(P);
    const vB = vA === null ? null : at(P + 20);
    // a double's arithmetic is enough here: both are already below 10^(10−P) (above the double's smallest normal for P ≤ 300)
    return vA !== null && vB !== null && Math.abs(vB) <= Math.abs(vA - vB);
  });
}
