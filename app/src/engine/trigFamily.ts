// SPDX-License-Identifier: GPL-3.0-or-later
// G854: the later members of a singular family. Giac's `singular` lists one member per sign of the poles of a trig call
// whose argument is not linear (tan(1/x)/x^2: ±2/π and 0, not 2/((2n+1)π); tan(sqrt(x)): π²/4), and such an f has no period
// in x to shift them by, so converge.ts's integral check never looked at 2/(3π) in [0.2, 0.25]. Here a listed point is mapped
// back to its family: u0 = g(point) for the trig call's argument g, then g(x) = u0 + kπ is solved for the k whose u0 + kπ
// lies in the range of g over [a, b]. The calls and their arguments are found in the bridge's tree of f (G103, tree.ts), and
// whether f has a value at a point is the bridge's kind (noFiniteValue). Runs synchronously next to the engine; only
// erasable TypeScript syntax.
import { noValueOf } from "./bridge.ts";
import { functionsIn, isError, splitList } from "./giacPrint.ts";
import { PERIODIC } from "./names.ts";
import type { Giac } from "./numeric.ts";
import { treeOf, type TreeNode } from "./tree.ts";

/** How converge.ts reads Giac's answers: a real number (±Infinity for ±∞, null otherwise), and "no free name". */
export interface Reading {
  real: (e: string) => number | null;
  closed: (e: string) => boolean;
}

export interface Members {
  /** Points in [lo, hi], as exact Giac texts with their value, at which f has no moderate value. */
  points: { q: string; v: number }[];
  /** false: there are (or may be) members that were not found, so the integral is not fully checked. */
  complete: boolean;
}

/** f has no finite value at `q` (a pole, or a point Giac cannot evaluate): read as a singular point, by the bridge's kind of
 *  its value at 30 digits (P20: never its print). The one reading, for the integral check's shifts and the members here. */
export function noFiniteValue(giac: Giac, f: string, x: string, q: string): boolean {
  const v = giac.value(`evalf(subst(${f},${x},${q}),30)`, []);
  return v.kind === "error" || noValueOf(v).kind !== undefined;
}

/** |f| at a member above which it counts as a pole: at 30 digits a simple pole reads about 10^29. */
const HUGE = 1e12;
/** Inner points at which the range of an argument is read. */
const SAMPLES = 32;
/** Steps from the finite end at which the range of an argument over an infinite interval is read. */
const FAR_STEPS = [0.01, 0.1, 1, 10, 100, 1e3, 1e4];

/** The calls with poles of their own. Giac holds sec, csc and cot as 1/cos, 1/sin and cos/sin, so a sin or cos that is a
 *  factor of a denominator is one of them too; any other sin or cos has no poles. */
const WITH_POLES: ReadonlySet<string> = new Set(["tan", "cot", "sec", "csc"]);

/** The arguments of the trig calls of f that are not linear in x (a linear one's poles are periodic in x). `poles`: the
 *  argument is that of a tan, cot, sec or csc, so every member of its family is a pole and one left out is unchecked. */
function curvedArguments(giac: Giac, read: Reading, f: string, x: string): { g: string; poles: boolean }[] {
  const tree = treeOf(giac.value(`pasq:=${f}`, [], true).tree, "pasq");
  const out: { g: string; poles: boolean }[] = [];
  /** `below`: n is a factor of a denominator (an inv, a negative power). */
  const walk = (n: TreeNode, below: boolean): void => {
    if (n.kind === 1 && PERIODIC.has(n.head) && n.children.length === 1) {
      const g = giac.eval(n.children[0]!.path).trim();
      const poles = below || WITH_POLES.has(n.head);
      const seen = out.find((o) => o.g === g);
      if (seen) seen.poles ||= poles;
      else if (!isError(g)) out.push({ g, poles });
    }
    const [base, power] = n.children;
    if (n.kind === 1 && n.head === "^" && base && power && n.children.length === 2) {
      const e = read.real(power.path);
      walk(base, e !== null && (below ? e > 0 : e < 0));
      walk(power, false);
    } else {
      const inner = n.kind === 1 && (n.head === "inv" ? !below : (n.head === "*" || n.head === "-") && below);
      n.children.forEach((c) => walk(c, inner));
    }
  };
  if (tree) walk(tree, false);
  giac.eval("purge(pasq)");
  return out.filter(({ g }) => giac.eval(`normal(diff(diff(${g},${x}),${x}))`).trim() !== "0");
}

/** The range of g over [lo, hi], read at the ends (a limit at an infinite one) and at inner points; `bounded` is false
 *  when g is infinite or has no value at one of them. null: no value at all. */
function rangeOf(read: Reading, g: string, x: string, lo: number, hi: number, a: string, b: string): { min: number; max: number; bounded: boolean } | null {
  const at = (e: string): number | null => read.real(`subst(${g},${x},${e})`);
  const end = (v: number, e: string): number | null => (Number.isFinite(v) ? at(e) : read.real(`limit(${g},${x},${v > 0 ? "inf" : "-inf"})`));
  const inner: number[] = [];
  if (Number.isFinite(lo) && Number.isFinite(hi)) for (let i = 1; i < SAMPLES; i++) inner.push(lo + ((hi - lo) * i) / SAMPLES);
  else if (Number.isFinite(lo)) inner.push(...FAR_STEPS.map((s) => lo + s));
  else if (Number.isFinite(hi)) inner.push(...FAR_STEPS.map((s) => hi - s));
  else inner.push(0, ...FAR_STEPS.flatMap((s) => [-s, s]));
  const values = [end(lo, a), end(hi, b), ...inner.map((t) => at(String(t)))];
  const finite = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return finite.length ? { min: Math.min(...finite), max: Math.max(...finite), bounded: finite.length === values.length } : null;
}

/** The k with u + kπ in the range, smallest |u + kπ| first, at most `most` of them; an unbounded argument takes the
 *  smallest |k|. `all`: none was left out. */
function multiples(u: number, r: { min: number; max: number; bounded: boolean }, most: number): { ks: number[]; all: boolean } {
  if (!r.bounded) return { ks: Array.from({ length: most }, (_, i) => (i % 2 ? (i + 1) / 2 : -i / 2)), all: false };
  const k0 = Math.ceil((r.min - u) / Math.PI - 1e-9);
  const k1 = Math.floor((r.max - u) / Math.PI + 1e-9);
  if (!(k0 <= k1)) return { ks: [], all: true };
  const near = Math.min(k1, Math.max(k0, Math.round(-u / Math.PI)));
  const ks = [near];
  for (let d = 1; ks.length < most && (near - d >= k0 || near + d <= k1); d++) {
    if (near + d <= k1) ks.push(near + d);
    if (near - d >= k0 && ks.length < most) ks.push(near - d);
  }
  return { ks, all: ks.length === k1 - k0 + 1 };
}

/**
 * The singular points of f(x) in [lo, hi] (Giac's texts `a`, `b`) that are members of the family of a listed point `listed`
 * (real, without a free name), the listed point itself included. At most `most` + 1 points are returned.
 */
export function laterMembers(giac: Giac, read: Reading, f: string, x: string, listed: readonly string[], lo: number, hi: number, a: string, b: string, most: number): Members {
  const found: Members = { points: [], complete: true };
  if (!listed.length || !functionsIn(f, "typed").some((n) => PERIODIC.has(n))) return found;
  const pole = (q: string): boolean => {
    if (noFiniteValue(giac, f, x, q)) return true;
    const v = read.real(`abs(evalf(subst(${f},${x},${q}),30))`);
    return v !== null && v > HUGE;
  };
  for (const { g, poles } of curvedArguments(giac, read, f, x)) {
    // Members of a sin or cos family that are not looked at leave nothing unchecked: the call has no poles.
    const missed = (): void => {
      if (poles) found.complete = false;
    };
    const range = rangeOf(read, g, x, lo, hi, a, b);
    if (!range) continue;
    const bases: number[] = [];
    for (const p of listed) {
      const u0 = `subst(${g},${x},${p})`;
      const u = read.real(u0);
      if (u === null || !Number.isFinite(u)) continue; // the argument is infinite there (1/x at 0): no family
      const base = u - Math.PI * Math.floor(u / Math.PI + 1e-9);
      if (bases.some((w) => Math.abs(w - base) < 1e-9)) continue; // the other sign's member of the same family
      bases.push(base);
      const { ks, all } = multiples(u, range, 2 * most);
      if (!all) missed();
      for (const k of ks) {
        const roots = splitList(giac.eval(`solve(${g}=(${u0})+(${k})*pi,${x})`));
        if (!roots) {
          missed();
          continue;
        }
        for (const q of roots) {
          if (!read.closed(q)) {
            missed();
            continue;
          }
          const v = read.real(q);
          if (v === null || v < lo || v > hi || !pole(q)) continue;
          if (found.points.some((m) => Math.abs(m.v - v) <= 1e-12 * Math.max(1, Math.abs(v)))) continue;
          found.points.push({ q, v });
          if (found.points.length > most) return { points: found.points, complete: false };
        }
      }
    }
  }
  return found;
}
