// SPDX-License-Identifier: GPL-3.0-or-later
// G63: the pure half of the view sweep (r16 Appendix B "Plot comparison"). One value is asked of several views (Home, CAS evalf,
// Num, the plot evaluator against Home, Solve, Slope, Area); each answer becomes a `View`, and two views of the same value must agree within
// the digits they both claim. No engine here, so a test can feed it fixed values.
import type { ComplexValue, DecimalValue } from "../../../app/src/engine/format.ts";

/** What a view answered: a real number with the significant digits its mark claims (null = a bare ⚠, no claim), a refusal, or something else (a complex number, a symbol, a timeout) that is not compared. */
export type View = { kind: "num"; v: number; claim: number | null } | { kind: "refused" } | { kind: "other" };

/** A decimal value as a double (digits are the leading significant digits, value = 0.d1d2… × 10^(exp+1)). */
export function decimalToNumber(d: DecimalValue): number {
  return d.digits === "" ? 0 : Number(`${d.neg ? "-" : ""}0.${d.digits}e${d.exp + 1}`);
}

/** The view of a numeric Home-style result: real finite values only; a complex or overflowing value is `other`. */
export function numView(v: ComplexValue, claim: number | null): View {
  const x = decimalToNumber(v.re);
  return v.im.digits !== "" || !Number.isFinite(x) ? { kind: "other" } : { kind: "num", v: x, claim };
}

/** A relative tolerance for a claim of n digits: one unit of the last digit, which covers two roundings of half a unit. */
export const relTol = (claim: number): number => 10 ** (1 - claim);

/**
 * Null when the two views agree; else what differs. A number against a refusal is a difference (F56: Area refused ∫₀¹ ln x
 * where Home shows −1); two refusals agree; a view that is not a real number or claims no digit is not compared with a number.
 */
export function compareViews(a: View, b: View): string | null {
  if (a.kind === "other" || b.kind === "other") return null;
  if (a.kind === "refused" && b.kind === "refused") return null;
  if (a.kind === "refused" || b.kind === "refused") {
    const n = a.kind === "num" ? a : (b as Extract<View, { kind: "num" }>);
    return `${a.kind === "num" ? fmt(a.v) : "refused"} against ${b.kind === "num" ? fmt(b.v) : "refused"} (${a.kind === "refused" ? "first" : "second"} refuses, the other shows ${fmt(n.v)})`;
  }
  if (a.claim === null || b.claim === null) return null;
  const tol = relTol(Math.min(a.claim, b.claim));
  const scale = Math.max(Math.abs(a.v), Math.abs(b.v));
  return Math.abs(a.v - b.v) <= tol * scale ? null : `${fmt(a.v)} against ${fmt(b.v)} (claims ${Math.min(a.claim, b.claim)} digits)`;
}

/** The plot evaluator against Home's value at that x (G812; it was Giac's evalf(subst(f,x=x0),20), which keeps typed decimals as doubles
 *  and simplifies with x free: 1 for x/x at 0): the larger of 10⁻⁹ and Home's claimed digits, relative, with an absolute floor of 10⁻¹⁵ for
 *  values near 0. Not compared where Home is not a real number (a refusal: one sample at a hole is no visible claim; a complex value) or
 *  claims no digit; NaN or ±Infinity from the evaluator against a real value is a difference. */
export function comparePlot(plot: number, home: View): string | null {
  if (home.kind !== "num" || home.claim === null) return null;
  if (!Number.isFinite(plot)) return `plot evaluator ${plot} against Home ${fmt(home.v)}`;
  const tol = Math.max(1e-9, relTol(home.claim));
  return Math.abs(plot - home.v) <= tol * Math.abs(home.v) + 1e-15 ? null : `plot evaluator ${fmt(plot)} against Home ${fmt(home.v)}`;
}

/** 14 significant digits, a mantissa's trailing zeros dropped; the exponent stays whole (G326: the old pattern cut 6.31e-30 to 6.31e-3). */
const fmt = (v: number): string => {
  const [m, e] = v.toPrecision(14).split("e") as [string, string?];
  const t = m.includes(".") ? m.replace(/\.?0+$/, "") : m;
  return e === undefined ? t : `${t}e${e}`;
};
