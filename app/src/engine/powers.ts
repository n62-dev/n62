// SPDX-License-Identifier: GPL-3.0-or-later
// G59f1 (r16 F3): powers that Giac's exact evaluation may move to another branch. Giac rewrites a power with a
// non-positive or complex base as (z^a)^(1/n), which is another branch, and evalf of its exact text takes the same path;
// exp(b*ln(a)) is the principal value. G576: the float path's powers past Home's power limit (floatBasePowers).
// Text only, no engine (G576's helper is defined by one call of the caller's); only erasable TypeScript syntax.
import { closing, isNameChar, opening, unbracket } from "./giacPrint.ts";

/** The base is a number literal (positive or zero) or a positive real constant by name: its power has one value. */
function plainBase(base: string): boolean {
  return /^(?:\d+(?:\.\d*)?|\.\d+|pi|e)$/.test(unbracket(base, "typed"));
}

/** The exponent is an integer literal (with a sign): the power has one value on every branch. */
function integerExponent(exp: string): boolean {
  return /^[+-]?\s*\d+$/.test(unbracket(exp, "typed"));
}

/** [start, end) of the operand that ends just before `at` (a name, a number, a call or a bracketed group); null. */
function leftOperand(s: string, at: number): [number, number] | null {
  let k = at - 1;
  while (k >= 0 && s.charAt(k) === " ") k--;
  if (k < 0) return null;
  const end = k + 1;
  if (s.charAt(k) === ")") {
    k = opening(s, k) - 1;
    if (k < -1) return null;
  } else if (s.charAt(k) === "]" || s.charAt(k) === "}") return null; // a list or matrix base is left alone
  while (k >= 0 && isNameChar(s.charAt(k))) k--;
  const start = k + 1;
  if (start === end) return null;
  // `.^` (element-wise) and a decimal point are not ours.
  return s.charAt(k) === "." ? null : [start, end];
}

/** [start, end) of the operand that starts just after `at`: an optional sign, then a name, number, call or group. */
function rightOperand(s: string, at: number): [number, number] | null {
  let k = at + 1;
  while (s.charAt(k) === " ") k++;
  const start = k;
  if (s.charAt(k) === "+" || s.charAt(k) === "-") k++;
  while (s.charAt(k) === " ") k++;
  while (isNameChar(s.charAt(k)) || s.charAt(k) === ".") k++;
  if (s.charAt(k) === "(") {
    const c = closing(s, k, "typed");
    if (c < 0) return null;
    k = c + 1;
  }
  return k === start ? null : [start, k];
}

/**
 * `text` with each power a^b whose exponent is not an integer literal and whose base is not a number literal, pi or e
 * written as exp((b)*ln(a)), the principal value; null when `text` holds no such power (or a string, or a power it
 * cannot read). The rightmost power is rewritten first, so a^b^c is a^(b^c), as Giac reads it.
 */
export function principalPowers(text: string): string | null {
  return eachPower(text, 64, true, (base, exp) => (plainBase(base) || integerExponent(exp) ? null : `exp((${exp})*ln(${base}))`));
}

/**
 * `text` with powers a^b rewritten by `f` (its text for the power, or null to keep it), the rightmost first, so a^b^c
 * is a^(b^c) as Giac reads it, at most `rounds` of them; null when none changed (or `text` holds a string). An
 * element-wise `.^` and `*^` are kept; a power whose operands cannot be read gives null when `strict`, else is kept.
 */
function eachPower(text: string, rounds: number, strict: boolean, f: (base: string, exp: string) => string | null): string | null {
  if (text.includes('"')) return null;
  let s = text;
  let changed = false;
  for (let guard = 0; guard < rounds; guard++) {
    let found = false;
    for (let at = s.lastIndexOf("^"); at >= 0; at = at > 0 ? s.lastIndexOf("^", at - 1) : -1) {
      if (s.charAt(at - 1) === "." || s.charAt(at - 1) === "*") continue;
      const l = leftOperand(s, at);
      const r = rightOperand(s, at);
      if (!l || !r) {
        if (strict) return null;
        continue;
      }
      const out = f(s.slice(l[0], l[1]), s.slice(r[0], r[1]));
      if (out === null) continue;
      s = `${s.slice(0, l[0])}${out}${s.slice(r[1])}`;
      changed = found = true;
      break;
    }
    if (!found) break;
  }
  return changed ? s : null;
}

/** G576 (F352): Giac's error for an exact integer power past Home's power limit (HomeSettings.powLimit). */
export const EXPONENT_OVERFLOW = "Exponent overflow";

/** G576: our helper for each power a^b of the float path's text: Giac's exact power, but where Giac refuses it with
 *  EXPONENT_OVERFLOW (an integer or rational base, an integer exponent n) the base's float to that exponent, as a typed
 *  decimal base gives it (1.00001^100000). The base's float has Digits plus the digits of n: its relative error grows n
 *  times in the power, so a base near 1 ((1-1/10^45)^(10^9) at Digits 40 would be 1^n = 1 at both precisions of the
 *  agreement check) keeps its digits. The limit decides through Giac's own error, so it is not copied; an n past 1000
 *  digits keeps that error (Giac writes such a power as exp(n*ln(a)) without one); a base or exponent of any other kind
 *  (a name, a matrix, a float) keeps its power as Giac evaluates it. G840: a power whose exact value is a fraction (10^-6)
 *  is its float at Digits, as on the rest of the float path: a call that takes it exact (geometric_cdf(10^-6,10^6), whose
 *  (1-p)^n passes the limit inside Giac) gets its value in floats too; the agreement of the path's two precisions decides
 *  its digits. */
export const BIG_POW = "pasbigpow";
const BIG_POW_DEFINITION =
  `${BIG_POW}(pasa_,pasb_):={ local pasr_,pask_; ` +
  "if (type(pasb_)!=integer or (type(pasa_)!=integer and type(pasa_)!=rational)) return pasa_^pasb_; " +
  "try { pasr_:=pasa_^pasb_; } catch(pase_) { pask_:=ceil(evalf(log10(abs(pasb_)),15)); " +
  "if (pask_>1000) pasr_:=pasa_^pasb_; else pasr_:=evalf(pasa_,Digits+pask_)^pasb_; } if (type(pasr_)==rational) return evalf(pasr_,Digits); return pasr_; }";

/** G576: `text` with each power a^b written as BIG_POW(a,b), the innermost first; null when it holds none (or a string).
 *  A power whose operands it cannot read (an element-wise `.^`, a list base, `x!^2`) stays as typed. */
export function bigPowers(text: string): string | null {
  return text.includes("^") ? eachPower(text, 256, false, (base, exp) => `${BIG_POW}(${base},${exp})`) : null;
}

/** G576: the float path's text for an input whose exact run gave `exactOut`: after EXPONENT_OVERFLOW, `body` with its
 *  powers through BIG_POW (defined here with one call); else `body`. Home's exact run keeps its limit (its memory). */
export function floatBasePowers(giac: { eval(input: string): string }, body: string, exactOut: string): string {
  const text = exactOut.includes(EXPONENT_OVERFLOW) ? bigPowers(body) : null;
  if (text === null) return body;
  giac.eval(BIG_POW_DEFINITION);
  return text;
}
