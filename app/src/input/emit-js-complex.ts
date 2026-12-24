// SPDX-License-Identifier: GPL-3.0-or-later
// R949: the second try of a plot sample. emit-js.ts draws in real doubles; a real value reached through a complex
// intermediate (|acos x| past 1, (√x)² below 0, |ln x| below 0) is NaN there while Home gives it. A NaN sample is retried
// once in complex arithmetic (this file's source and runtime) and a result with no imaginary part is kept; anything
// else stays NaN. Same tree walk and same names as emit-js.ts, one pair {re, im} per value; the retry costs only on
// NaN samples, so a curve with none costs nothing (the compiled real function runs first).
import { ANGLE_IN, ANGLE_OUT } from "../engine/angles.ts";
import { parseError, parseText, type ParseKey, type ParseVars } from "../i18n/enParser.ts";
import { FN, oddIndex, oddRootExponent, type Json } from "./emit.ts";
import { assertLogArity } from "./logArity.ts";
import type { NameValues } from "./emit-js.ts";
import { closureOf } from "./jsClosure.ts";

export interface Cx { re: number; im: number }
/** The largest imaginary part (or product feeding one) met in the running evaluation: what `keep` measures rounding against. */
let maxIm = 0;
/** An imaginary part −0 becomes +0: Giac has no signed zero, and ln/sqrt would read −0 as the other side of the cut. */
const cx = (re: number, im = 0): Cx => {
  const a = Math.abs(im);
  if (a > maxIm && a !== Infinity) maxIm = a;
  return { re, im: im === 0 ? 0 : im };
};
const NAN: Cx = cx(NaN, NaN);
const isReal = (z: Cx): boolean => z.im === 0;
const real = (z: Cx, f: (a: number) => number): Cx => (isReal(z) ? cx(f(z.re)) : NAN);

const add = (a: Cx, b: Cx): Cx => cx(a.re + b.re, a.im + b.im);
const sub = (a: Cx, b: Cx): Cx => cx(a.re - b.re, a.im - b.im);
const mul = (a: Cx, b: Cx): Cx => {
  const p = a.re * b.im;
  const q = a.im * b.re;
  const t = Math.max(Math.abs(p), Math.abs(q));
  if (t > maxIm && t !== Infinity) maxIm = t; // the cross terms are what rounding in the imaginary part scales with
  return cx(a.re * b.re - a.im * b.im, p + q);
};
const div = (a: Cx, b: Cx): Cx => {
  const m = Math.hypot(b.re, b.im);
  if (m > 0 && m < 1 && maxIm / m !== Infinity) maxIm /= m; // a small divisor scales the rounding already in the imaginary parts
  if (b.im === 0) return cx(a.re / b.re, a.im / b.re);
  const d = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const abs = (z: Cx): number => Math.hypot(z.re, z.im);
const exp = (z: Cx): Cx => cx(Math.exp(z.re) * Math.cos(z.im), z.im === 0 ? 0 : Math.exp(z.re) * Math.sin(z.im));
const ln = (z: Cx): Cx => cx(Math.log(abs(z)), Math.atan2(z.im, z.re));
const sqrt = (z: Cx): Cx => {
  if (z.im === 0) return z.re >= 0 ? cx(Math.sqrt(z.re)) : cx(0, Math.sqrt(-z.re));
  const m = abs(z);
  const re = Math.sqrt((m + z.re) / 2);
  const im = Math.sqrt((m - z.re) / 2);
  return cx(re, z.im < 0 ? -im : im);
};
const sin = (z: Cx): Cx => cx(Math.sin(z.re) * Math.cosh(z.im), Math.cos(z.re) * Math.sinh(z.im));
const cos = (z: Cx): Cx => cx(Math.cos(z.re) * Math.cosh(z.im), -Math.sin(z.re) * Math.sinh(z.im));
const sinh = (z: Cx): Cx => cx(Math.sinh(z.re) * Math.cos(z.im), Math.cosh(z.re) * Math.sin(z.im));
const cosh = (z: Cx): Cx => cx(Math.cosh(z.re) * Math.cos(z.im), Math.sinh(z.re) * Math.sin(z.im));
const I = cx(0, 1);
const ONE = cx(1);
maxIm = 0; // the constants above are not part of any evaluation
// the principal branches, through the logarithm forms
const asinh = (z: Cx): Cx => ln(add(z, sqrt(add(mul(z, z), ONE))));
const acosh = (z: Cx): Cx => ln(add(z, mul(sqrt(add(z, ONE)), sqrt(sub(z, ONE)))));
const atanh = (z: Cx): Cx => mul(cx(0.5), ln(div(add(ONE, z), sub(ONE, z))));
const asin = (z: Cx): Cx => { const w = asinh(mul(I, z)); return cx(w.im, -w.re); }; // asin z = -i asinh(iz)
const acos = (z: Cx): Cx => { const s = asin(z); return cx(Math.PI / 2 - s.re, -s.im); };
const atan = (z: Cx): Cx => { const w = atanh(mul(I, z)); return cx(w.im, -w.re); }; // atan z = -i atanh(iz)

/** z^w: an integer w by repeated products (so (√x)² has no rounding in its imaginary part), else exp(w ln z). */
const pow = (z: Cx, w: Cx): Cx => {
  if (w.im === 0 && Number.isInteger(w.re) && Math.abs(w.re) <= 1024) {
    let n = Math.abs(w.re);
    let r = ONE;
    let b = z;
    while (n > 0) {
      if (n & 1) r = mul(r, b);
      b = mul(b, b);
      n = Math.floor(n / 2);
    }
    return w.re < 0 ? div(ONE, r) : r;
  }
  if (z.re === 0 && z.im === 0) return w.im === 0 && w.re > 0 ? cx(0) : NAN;
  return exp(mul(w, ln(z)));
};
/** The real q-th root of a real base (emit-js.ts's odd-root rule); a base with an imaginary part takes the principal power. */
const oddroot = (z: Cx, p: number, q: number): Cx => {
  if (!isReal(z)) return pow(z, cx(p / q));
  const r = Math.sign(z.re) * Math.pow(Math.abs(z.re), 1 / q);
  return cx(p === 1 ? r : Math.pow(r, p));
};
const log10 = (z: Cx): Cx => div(ln(z), cx(Math.LN10));

/** The real value of a result: its real part when the imaginary part is no more than rounding (16 ulp of the largest
 *  imaginary part met in this evaluation), else NaN. The size of the result is no measure: a large real offset would hide a
 *  true imaginary part (ln x + 1e16 at x = -1 has im π). A true real this leaves NaN is an allowed missing branch. */
const keep = (z: Cx): number => {
  const bound = 16 * Number.EPSILON * maxIm;
  maxIm = 0;
  return Math.abs(z.im) <= bound ? z.re : NaN;
};
/** Starts an evaluation: clears the imaginary-size record. */
const begin = (): void => { maxIm = 0; };

/** What the generated source calls, as `C`. */
export const CX = { keep, begin, cx, add, sub, mul, div, abs, exp, ln, sqrt, sin, cos, sinh, cosh, asin, acos, atan, asinh, acosh, atanh, pow, oddroot, log10, real, tan: (z: Cx): Cx => div(sin(z), cos(z)), tanh: (z: Cx): Cx => div(sinh(z), cosh(z)) };
export type CxRuntime = typeof CX;

const FN1: Record<string, string> = {
  Sin: "sin", Cos: "cos", Tan: "tan", Arcsin: "asin", Arccos: "acos", Arctan: "atan", Sinh: "sinh", Cosh: "cosh",
  Tanh: "tanh", Arsinh: "asinh", Arcosh: "acosh", Artanh: "atanh", Exp: "exp", Ln: "ln", Lg: "log10", Sqrt: "sqrt",
};
/** Real-valued steps: they take a real argument, else NaN (the real path's rule for a value that is no number). */
const REAL1: Record<string, string> = { Floor: "Math.floor", Ceil: "Math.ceil", Round: "Math.round", Sign: "Math.sign" };
const CONST: Record<string, string> = { Pi: "C.cx(Math.PI)", ExponentialE: "C.cx(Math.E)", PositiveInfinity: "C.cx(Infinity)" };
const angleIn = (h: string, n: number): boolean => h in FN1 && ANGLE_IN[FN[h] ?? ""]?.[0] === 0 && n === 1;
const angleOut = (h: string, n: number): boolean => h in FN1 && ANGLE_OUT.has(FN[h] ?? "") && n === 1;
const RAD_PER_DEG = "C.cx(Math.PI/180)";

function num(e: Json): string | undefined {
  if (typeof e === "object" && !Array.isArray(e) && "num" in e) return e.num;
  return undefined;
}
function fail(key: ParseKey, vars?: ParseVars): never {
  throw parseError("parse.cannotPlot", { msg: parseText(key, vars) });
}
const fold = (op: string, parts: string[]): string => parts.reduce((acc, p) => `C.${op}(${acc},${p})`);

function cj(e: Json, vars: ReadonlySet<string>, deg: boolean, values: NameValues): string {
  const n = num(e);
  if (n !== undefined) return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(n) ? `C.cx(${n})` : fail("parse.badNumber", { n });
  if (typeof e === "string") {
    if (vars.has(e)) return `C.cx(${e})`;
    if (e in CONST) return CONST[e] as string;
    const v = values.get(e);
    if (v !== undefined && Number.isFinite(v)) return `C.cx(${String(v)})`;
    return fail("parse.unknownName", { e });
  }
  if (!Array.isArray(e)) return fail("parse.unsupportedNode2");
  const h = e[0] as string;
  const a = e.slice(1) as Json[];
  const r = (i: number): string => cj(a[i] as Json, vars, deg, values);
  const all = a.map((_, i) => r(i));
  switch (h) {
    case "Add": return fold("add", all);
    case "Subtract": return `C.sub(${r(0)},${r(1)})`;
    case "Negate": return `C.sub(C.cx(0),${r(0)})`;
    case "Multiply": return fold("mul", all);
    case "Divide": return `C.div(${r(0)},${r(1)})`;
    case "Power": {
      const odd = oddRootExponent(a[1]);
      return odd === undefined ? `C.pow(${r(0)},${r(1)})` : `C.oddroot(${r(0)},${odd.p},${odd.q})`;
    }
    case "PrincipalPower": return `C.pow(${r(0)},${r(1)})`; // R504: as emit-js.ts
    case "Delimiter": return r(0);
    case "Degrees": return deg ? r(0) : `C.mul(${r(0)},${RAD_PER_DEG})`;
    case "Root":
      if (oddIndex(a[1])) return `C.oddroot(${r(0)},1,${num(a[1] as Json) ?? String(a[1])})`;
      return `C.pow(${r(0)},C.div(C.cx(1),${r(1)}))`;
    case "Log": assertLogArity(a.length); return a.length === 1 ? `C.log10(${r(0)})` : `C.div(C.ln(${r(0)}),C.ln(${r(1)}))`;
    case "Abs": return `C.cx(C.abs(${r(0)}))`;
    case "Max": case "Min": // real arguments only: an argument with an imaginary part is NaN
      return `C.cx(Math.${h === "Max" ? "max" : "min"}(${all.map((x) => `C.real(${x},Number).re`).join(",")}))`;
    case "Cot": case "Sec": case "Csc": {
      const f = h === "Cot" ? "C.tan" : h === "Sec" ? "C.cos" : "C.sin";
      return `C.div(C.cx(1),${f}(${deg ? `C.mul(${r(0)},${RAD_PER_DEG})` : r(0)}))`;
    }
    default:
      if (h in REAL1 && a.length === 1) return `C.real(${r(0)},${REAL1[h]})`;
      if (!(h in FN1) || a.length !== 1) return fail("parse.unsupported", { h });
      if (deg && angleIn(h, 1)) return `C.${FN1[h]}(C.mul(${r(0)},${RAD_PER_DEG}))`;
      if (deg && angleOut(h, 1)) return `C.div(C.${FN1[h]}(${r(0)}),${RAD_PER_DEG})`;
      return `C.${FN1[h]}(${r(0)})`;
  }
}

/** JS source of the complex evaluation of `e`: an expression in `C` (CX) and the variables; its value is {re, im}. */
export function jsonToJsComplex(e: Json, vars: readonly string[] = ["x"], deg = false, values: NameValues = new Map()): string {
  return cj(e, new Set(vars), deg, values);
}

/** The names the two sources read, beside x. */
const SCOPE: Readonly<Record<string, unknown>> = { Math, Number, Infinity, C: CX };

/** The plot function of x: `real` source first, and on a NaN sample the complex source once (R949); the function is one
 *  closure, so a sample with a real value costs one comparison more. `cxSrc` undefined: the real function alone. */
export function withComplexRetry(realSrc: string, cxSrc: string | undefined): (x: number) => number {
  // closureOf, not `new Function`: the page's Content-Security-Policy refuses code made from text (A204)
  const real = closureOf(realSrc, "x", SCOPE) as (x: number) => number;
  if (cxSrc === undefined) return real;
  const retry = closureOf(cxSrc, "x", SCOPE) as (x: number) => Cx;
  return (x) => {
    const y = real(x);
    if (y === y) return y;
    begin();
    return keep(retry(x));
  };
}
