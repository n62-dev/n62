// SPDX-License-Identifier: GPL-3.0-or-later
// G823, G844: the exact points a numeric root or sign change of solve1 (the Giac variable pasx, f in pasf) may stand
// for, and what f is there. A hole (f has no value at c, sin(x)/x−1 at 0, (x²−1)/(x−1)−2 at 1) is no root; a jump
// through an exact zero (sign(x−1/3) at 1/3) is one; a sign change through a point where f has no value (abs(x)/x at
// 0) is a pole or a jump there, which the Function app's Extremum reads as a corner of f.
import { splitList } from "./giacPrint.ts";

type Ev = (x: string) => string;

/** What f is at the exact point `c`: "zero" (the CAS proves f(c) = 0 exactly; asked only when `zero`), "none" (no value:
 *  undef, an infinity, an error), else "value". */
export function exactAt(ev: Ev, v: string, c: string, zero = true): "zero" | "none" | "value" {
  const fc = ev(`pasfc:=subst(pasf,${v}=${c})`);
  if (fc.startsWith("GIAC_ERROR") || ev("pasfc==undef or abs(pasfc)==infinity") === "true") return "none";
  return zero && ev("simplify(pasfc)") === "0" ? "zero" : "value"; // "0": an exact 0, never a float one (a cdf in doubles)
}

/** The simplest fraction p/q (1 < q ≤ 10^5) within 1E-13 (relative) of x, from its continued fraction: a probe our own,
 *  never Giac's exact() on a computed number (G605). */
export function nearFraction(x: number): string | undefined {
  const ax = Math.abs(x);
  if (!(ax > 0 && ax < 1e9)) return undefined;
  let [h0, h1, k0, k1, r] = [0, 1, 1, 0, ax];
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(r);
    [h0, h1, k0, k1] = [h1, a * h1 + h0, k1, a * k1 + k0];
    if (k1 > 1e5) return undefined;
    if (Math.abs(ax - h1 / k1) <= 1e-13 * ax) return k1 > 1 ? `${x < 0 ? "-" : ""}${h1}/${k1}` : undefined;
    if (r === a) return undefined;
    r = 1 / (r - a);
  }
  return undefined;
}

/** f's denominator (into pasden; `has`: it holds v) and its exact zeros (an irrational hole, sin(x−√2)/(x−√2) at √2),
 *  each asked once per solve: every rejected sign change asks again. */
export function denominatorOf(ev: Ev, v: string): { has: () => boolean; zeros: () => string[] } {
  let has: boolean | undefined;
  let zeros: string[] | undefined;
  return {
    has: () => (has ??= (ev("pasden:=denom(pasf)"), ev(`has(pasden,${v})`) === "1")),
    zeros: () => (zeros ??= splitList(ev(`solve(pasden=0,${v})`)) ?? []),
  };
}

/** The exact points near `x` (pasx's value) it may stand for: the nearest integer, a simple fraction (nearFraction), and
 *  the exact zeros of f's denominator `den`. `denBelow`: those only when the denominator at pasx is at most this (a
 *  Giac value), so a root that is no hole asks no solve. */
export function exactNear(ev: Ev, v: string, x: number, den: ReturnType<typeof denominatorOf>, denBelow?: string): string[] {
  const q = nearFraction(x);
  const cands = q ? [String(Math.round(x)), q] : [String(Math.round(x))];
  if (!den.has()) return cands;
  if (denBelow !== undefined && ev(`evalf(abs(subst(pasden,${v}=pasx)))<=${denBelow}`) !== "true") return cands;
  return [...cands, ...den.zeros()];
}

/** G844. A sign change of f on [a, b] that is no root at pasx (narrowed onto it): the exact point c inside [a, b] and
 *  within 1E-9 (relative) of pasx where f is 0 (a jump through 0: sign(x−1/3)) or has no value (a pole or jump at c).
 *  "zero" leaves c in pasx. */
export function jumpAt(ev: Ev, v: string, [a, b]: [number, number], den: ReturnType<typeof denominatorOf>, num: (s: string) => number | undefined): { at: string; f: "zero" | "none" } | undefined {
  const x = num(ev("pasx"));
  if (x === undefined) return undefined;
  for (const c of exactNear(ev, v, x, den)) {
    const cv = num(ev(`evalf(${c})`));
    if (cv === undefined || cv < a || cv > b || Math.abs(cv - x) > 1e-9 * Math.max(1, Math.abs(x))) continue;
    const f = exactAt(ev, v, c);
    if (f === "value") continue;
    if (f === "zero") ev(`pasx:=${c}`);
    return { at: c, f };
  }
  return undefined;
}
