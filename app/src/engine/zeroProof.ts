// SPDX-License-Identifier: GPL-3.0-or-later
// G853: the Plot menu's Extremum and Intersection show y = 0 only when it is proved. A candidate for x* is only a
// guess; the proof is Giac's exact simplify on it: the equation that x* solves (f′ = 0, or f − g = 0) and f(x*) are
// both exactly 0, neither with a float in it. Synchronous, UI-free.
import type { Giac } from "./homeEval.ts";
import { splitList } from "./giacPrint.ts";
import { hasFloat } from "./numericRead.ts";
import { asExact } from "./solve1.ts";

/** Time Giac may spend on the candidates' solve or one simplify (seconds). */
const PROOF_S = 0.5;

/** The root found: `x1` is pasxr's text at W digits, `x2` pasxr2's at W2 (the second polish, decisions M4-8). */
export interface FoundRoot {
  x1: string;
  x2: string;
  W: number;
  W2: number;
}

/**
 * True when some x* that the found x stands for has `eq`(x*) = 0 and `f`(x*) = 0 exactly. x* stands for x when it lies
 * within 10·Δx of pasxr2, Δx = |pasxr − pasxr2| + |x|·10^(−W). Candidates, the cheapest first: x itself as a fraction
 * (a snapped integer too), a multiple of π/12, then Giac's exact roots of `eq`. `timeoutS` is put back after.
 */
export function zeroProved(giac: Giac, eq: string, f: string, v: string, at: FoundRoot, timeoutS: number): boolean {
  const ev = (x: string) => giac.eval(x);
  const Q = 2 * at.W2;
  ev(`Digits:=${Q}`);
  ev(`pasxq:=${asExact(at.x1)}`);
  ev(`pasxq2:=${asExact(at.x2)}`);
  ev(`pasdx:=evalf(10*(abs(pasxq-pasxq2)+abs(pasxq2)*10^(-${at.W})),${Q})`);
  ev(`timeout ${PROOF_S}`);
  const near = (c: string) => ev(`evalf(abs((${c})-pasxq2),${Q})<=pasdx`) === "true";
  const zero = (expr: string, c: string) => {
    const t = ev(`pasxz:=subst(${expr},${v}=(${c}))`);
    return !t.startsWith("GIAC_ERROR") && !hasFloat(t) && ev("simplify(pasxz)==0") === "true";
  };
  // a real x*: a complex root beside the real line (x² + 10⁻⁶² = 0) is no crossing
  const real = (c: string) => ev(`simplify(im(${c}))==0`) === "true";
  const proves = (c: string) => !c.startsWith("GIAC_ERROR") && !hasFloat(c) && near(c) && real(c) && zero(f, c) && zero(eq, c);
  try {
    if (proves(ev("exact(pasxq2)")) || proves(ev(`round(evalf(12*pasxq2/pi,${Q}))*pi/12`))) return true;
    const roots = ev(`solve((${eq})=0,${v})`);
    return !roots.startsWith("GIAC_ERROR") && (splitList(roots) ?? []).some(proves);
  } finally {
    ev(`timeout ${timeoutS}`);
    ev("purge(pasxq,pasxq2,pasdx,pasxz)");
    ev(`Digits:=${at.W}`);
  }
}
