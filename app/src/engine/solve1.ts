// SPDX-License-Identifier: GPL-3.0-or-later
// Solve-app strategy for one equation in one unknown (docs/02 section 4), from the spike (23/23 cases).
//
// 1. f = left - right, f' and f'' exact from Giac.
// 2. Bracket search: from the guess, step outwards on both sides (h, 2h, 4h, …) until f changes sign.
// 3. Bracket → Brent (GSL via Giac `fsolve(f, x=a..b, brent_solver)`, double precision).
//    No bracket → damped Newton from the guess at `workDigits`.
// 4. Polish at `workDigits` with Schröder's step f·f'/(f'²−f·f''), which converges fast on simple and
//    multiple roots alike (plain Newton is only linear on x²=0).
// 5. Residual check: |f(root)| / max(1, |left(root)|, |right(root)|) at `workDigits`; above `warnRel` → ⚠.
//    A sign change whose "root" fails the check is a pole or jump (tan(x) at π/2): the search goes on.
// 6. Second polish (decisions M4-8): the root is polished again at workDigits+20 into `pasx2`. The digits on which
//    pasx and pasx2 agree are the confirmed ones (numericResult in solve.ts): a root that cancellation in f leaves
//    right to 25 digits is shown with 25 and ⚠, not with 30.
// Runs synchronously next to the engine (inside the Giac worker, or in Node for tests).
// Giac variable names have no underscore: `name_d`, `name_f` … parse as a value with a unit.
import { toExactLiterals, type Giac } from "./homeEval.ts";
import { confirmedDigits, decimalFromString, formatReal, roundSignificant, toText } from "./format.ts";
import { splitList } from "./giacPrint.ts";
import { hasFloat, DOUBLE_DIGITS } from "./numericRead.ts";
import type { HomeCheck } from "./rootAtHome.ts";
import { hasCode, info as part, only, type Info, type InfoPart } from "./infoCodes.ts";
import { denominatorOf, exactAt, exactNear, jumpAt } from "./solveCorners.ts";
import { ordMid } from "./orderedDoubles.ts";

export interface SolveSettings {
  digits: number;
  workDigits: number;
  warnRel: number;
  budgetMs: number;
  maxBracketSteps: number;
  /** Search window (Plot: the visible x range). Roots outside it are not reported. */
  lo?: number;
  hi?: number;
}

export const defaultSolveSettings: SolveSettings = {
  digits: 12,
  workDigits: 30,
  warnRel: 1e-15,
  budgetMs: 2000,
  maxBracketSteps: 60,
};

/** A residual up to this many times the estimated rounding noise of f counts as 0 (SB1). */
const NOISE_FACTOR = 100;
/** G838: a double-only f's bracket is narrowed until its relative width is below 10^-(this + 1): a binary64 holds no
 *  more significant digits than this. */
const DOUBLE_NARROW_DIGITS = 17;

/** The growth test's step is at least this many times x's uncertainty noise/|f'| (G823): beyond NOISE_FACTOR, so a
 *  root's |f| climbs above the noise-level f(x) on both sides. */
const GROWTH_FACTOR = 10 * NOISE_FACTOR;

export type SolveMethod = "exact-zero" | "brent" | "newton" | "none";

export interface SolveResult {
  ok: boolean;
  /** Root rounded to `digits` significant digits (STD, format.ts); "" when !ok. */
  display: string;
  /** G505: why !ok, as a code (a message: `giacError` holds Giac's own text; `guessNotReal`, `noRootFound`). */
  why?: InfoPart;
  method: SolveMethod;
  /** Info line, like a calculator's "sign reversal" note: what happened, as codes the views word (G505). */
  info: Info;
  bracket?: [number, number];
  /** Relative residual at workDigits (see above). */
  residualRel?: number;
  warn: boolean;
  /** Sign changes rejected as poles/jumps before the answer. */
  rejected: number;
  /** G838: the root's confirmed significant digits are at most this many (a double-only f: its own digits). */
  digitsCap?: number;
  /** R1070: the CAS proved the root is the integer it snapped to, in an equation with no float left. */
  exact?: boolean;
  /** G844: the exact points where f changed sign and has no value (a pole or a jump there), in search order. */
  breaks?: string[];
  ms: number;
}

/** Internal numbers only (search points, comparisons); never shown to users. */
export function num(s: string): number | undefined {
  const v = numeral(s);
  return v !== undefined && Number.isFinite(v) ? v : undefined;
}

/** A plain decimal numeral (sign, digits, exponent) as a JS number: ±Infinity past double range. */
function numeral(s: string): number | undefined {
  const t = negZero(s.trim());
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(t) ? Number(t) : undefined;
}

/** G842: a value for the sign test only. As num(), but a real number past double range is ±Infinity, and so is Giac's
 *  signed ±infinity (ln(0)); the unsigned `infinity` of a pole stays undefined. */
export function signedNum(s: string): number | undefined {
  const t = s.trim();
  if (t === "+infinity" || t === "-infinity") return t.startsWith("-") ? -Infinity : Infinity;
  return numeral(t);
}

/** Giac prints a negative zero MPFR float as `0.-000…`; read it as `-0.000…`. */
export function negZero(t: string): string {
  return t.replace(/^0\.-(0+)$/, "-0.$1");
}

/** The significant digits on which every value in [lo, hi] agrees when rounded (0 when none; at most a JS number's). */
export function digitsWithin(lo: number, hi: number): number {
  const a = decimalFromString(String(lo));
  const b = decimalFromString(String(hi));
  if (!a || !b || !Number.isFinite(lo) || !Number.isFinite(hi) || Math.sign(lo) !== Math.sign(hi)) return 0;
  for (let n = Math.max(a.digits.length, b.digits.length); n >= 1; n--) {
    const x = roundSignificant(a, n);
    const y = roundSignificant(b, n);
    if (x.digits === y.digits && x.exp === y.exp) return n;
  }
  return 0;
}

/** G838: the Giac expression `e` (holding `v`) at the point `x` (a Giac value) in doubles (DOUBLE_DIGITS), the point
 *  made a double too (an MPFR point stays MPFR in Psi(…)): Psi, igamma and besselJ/Y have a number only there. Digits
 *  is left at `back`. The one rule for f in doubles, in Solve (valAt) and in the Function app's y (yInDoubles). */
export function atInDoubles(giac: Giac, e: string, v: string, x: string, back: number): number | undefined {
  giac.eval(`Digits:=${DOUBLE_DIGITS}`);
  const r = num(giac.eval(`evalf(subst(${e},${v}=evalf(${x},${DOUBLE_DIGITS})))`));
  giac.eval(`Digits:=${back}`);
  return r;
}

/** A search point for the info line, through our formatter (no binary noise such as 1.6400000000000001). */
function pt(x: number): string {
  const d = decimalFromString(String(x));
  return d ? toText(formatReal(d, { format: "STD", digits: 12 })) : "?";
}

/** A computed number (a JS number's String, a decimal, Giac's printed float, complex parts included) as the exact
 *  fraction of its own digits. Never Giac's exact() on a computed number: it rounds to a nearby fraction (G605;
 *  exact(0.9999999999) is 1, exact(evalf(2/3+10^(-11),30)) is 2/3). */
export function asExact(text: string): string {
  return toExactLiterals(negZero(text.trim()));
}

export function solve1(
  giac: Giac,
  equation: string,
  variable: string,
  guess: string,
  s: SolveSettings = defaultSolveSettings,
  now: () => number = () => performance.now(),
  /** G607: a last check of the root in pasx (rootAtHome.ts), run after the others and after snap; a refusal rejects
   *  the root and the search goes on. Only for equations that need it: it costs a Home evaluation per root. */
  check?: () => HomeCheck,
): SolveResult {
  const t0 = now();
  const v = variable;
  const ev = (x: string) => giac.eval(x);
  let rejected = 0;
  /** Points where f is undefined that a cancellation "root" stood for (G823): removable singularities. */
  const holes: string[] = [];
  let holeRejected = 0; // sign changes rejected for a hole (counted in `rejected` too)
  let undecided = 0; // G838: sign changes where f lost its number inside the bracket (counted in `rejected` too)
  const refused: string[] = []; // G607: why each root that passed the checks was refused by `check`
  const breaks: string[] = []; // G844: see SolveResult.breaks
  let note: InfoPart | undefined; // G844: a note on the root being tried (f is 0 on an interval; an exact point)
  const den = denominatorOf(ev, v);
  const done = (r: Omit<SolveResult, "ms" | "rejected" | "breaks">): SolveResult => {
    ev(`Digits:=${s.digits}`);
    return { ...r, rejected, breaks: breaks.length ? breaks : undefined, ms: now() - t0 };
  };

  // 1. f and its derivatives
  const hasEq = /(^|[^:<>=!])=([^=]|$)/.test(equation);
  // Decimal literals exact (0.5 → 1/2, 1e100 → 10^100), as in Home: a double constant would make f
  // a double-precision function, capping the 30-digit polish at ~1e-16.
  ev(`pasq:=(${toExactLiterals(equation)})`);
  ev(hasEq ? "paslft:=left(pasq);pasrgt:=right(pasq)" : "paslft:=pasq;pasrgt:=0");
  const fdef = ev(`pasf:=paslft-pasrgt`);
  if (fdef.startsWith("GIAC_ERROR")) return done({ ok: false, display: "", why: part("giacError", { text: fdef }), method: "none", info: only("badEquation"), warn: false });
  ev(`pasfa:=diff(pasf,${v})`);
  ev(`pasfb:=diff(pasfa,${v})`);
  ev(`Digits:=${s.digits}`);

  // Sign tests run at workDigits on the exact point: at 12 digits an expanded degree-20 polynomial is rounding
  // noise near x = 15, which made the bracket search see sign changes that are not there (SB3). The point goes in by
  // its digits (asExact), so bisection tests x itself, not a nearby fraction (G605).
  // G838: f has a number only in doubles at some points (Psi, igamma, besselJ at W digits are unevaluated or a
  // GIAC_ERROR), or is a C double at W (the cdfs, bridge-3's `doubles` flag, G140). Then f counts as double-only (dbl)
  // for the rest of the solve.
  let dbl = false;
  /** Giac expression `e` (holding v) at the point `x` (a Giac value), as a number: at `digits`, else in doubles. */
  const valAt = (e: string, x: string, digits: number, signed = false): number | undefined => {
    ev(`Digits:=${digits}`);
    // bridge-3's value at `digits` (at[]: evalf again, so a piece `when` leaves symbolic at an exact point is a number)
    const at = giac.value(`evalf(subst(${e},${v}=${x}))`, [digits]);
    const part = at.at?.[String(digits)]?.[0];
    const r = part && num(part[1]) === 0 ? num(part[0]) : undefined;
    if (r === undefined && signed) {
      // G842: past double range (or Giac's signed infinity) the sign is still known
      const big = part ? (num(part[1]) === 0 ? signedNum(part[0]) : undefined) : at.kind === "infinity" ? signedNum(at.text) : undefined;
      if (big !== undefined) return big;
    }
    // a part that is 0 has no digits a double could get wrong (numericRead.ts atParts)
    if (r !== undefined && r !== 0 && digits > DOUBLE_DIGITS + 1 && ((at.doubles?.[String(digits)]?.[0] ?? 0) & 1)) dbl = true;
    if (r !== undefined) return r;
    const d = atInDoubles(giac, e, v, x, digits);
    if (d !== undefined) dbl = true;
    return d;
  };
  /** f at x for the sign tests: ±Infinity past double range (G842). */
  const f = (x: number) => {
    const r = valAt("pasf", asExact(String(x)), s.workDigits, true);
    ev(`Digits:=${s.digits}`);
    return r;
  };

  /** Polish the Giac variable x (pasx) at `digits` (workDigits); returns the last relative step (0 when f is exactly 0). */
  const polish = (steps: number, x = "pasx", digits = s.workDigits): number => {
    ev(`Digits:=${digits}`);
    let rel = Infinity;
    for (let i = 0; i < steps; i++) {
      ev(`pasv:=evalf(subst([pasf,pasfa,pasfb],${v}=${x}))`);
      if (ev("pasv[0]==0") === "true") return 0;
      const st = ev("passt:=evalf(pasv[0]*pasv[1]/(pasv[1]^2-pasv[0]*pasv[2]))");
      const step = num(st);
      if (step === undefined) break;
      ev(`${x}:=${x}-passt`);
      const xv = num(ev(x));
      if (xv === undefined) break;
      const r = Math.abs(step) / Math.max(Math.abs(xv), 1e-300);
      // Converged to the noise of f: f/f' is noise over noise from here on, and the step grows again. Keep the
      // iterate before it (seen with a quadruple root, where one step lands within 1e-28 of the root).
      if (r > rel && rel < 1e-6) {
        ev(`${x}:=${x}+passt`);
        break;
      }
      rel = r;
      if (rel < 10 ** -(digits - 3)) break;
    }
    return rel;
  };

  /** Step 6: pasx polished again at workDigits+20, into pasx2 (an exact root is copied). */
  const polishAgain = (): void => {
    const W2 = s.workDigits + 20;
    ev(`Digits:=${W2}`);
    if (ev("type(pasx)") === "integer" || ev("type(pasx)") === "rational") {
      ev("pasx2:=pasx");
      return;
    }
    // evalf widens an MPFR value without loss; exact() would round it to a nearby simple fraction (2/3 for
    // 0.6666666667666…, a triple root where the polish cannot move).
    ev(`pasx2:=evalf(pasx,${W2})`);
    polish(8, "pasx2", W2);
  };

  /** Relative residual of pasx at workDigits. */
  const residual = (): number => {
    ev(`Digits:=${s.workDigits}`);
    const r = num(ev(`evalf(abs(subst(pasf,${v}=pasx)))`));
    const scale = num(ev(`evalf(max(1,abs(subst(paslft,${v}=pasx)),abs(subst(pasrgt,${v}=pasx))))`));
    return r === undefined || scale === undefined ? Infinity : r / scale;
  };

  const show = (): string => {
    const r = decimalFromString(ev(`evalf(pasx,${s.workDigits})`));
    return r ? toText(formatReal(r, { format: "STD", digits: s.digits })) : ev("pasx");
  };

  /** Set pasx from an internal number or Giac numeral, as a workDigits MPFR value. A value assigned
   *  at Digits:=12 stays a double even after Digits:=30, so it goes in as the exact fraction of its digits first; never
   *  Giac's exact() on a computed number: it rounds to a nearby fraction (G605). */
  const setX = (val: string) => {
    ev(`Digits:=${s.workDigits}`);
    ev(`pasx:=evalf(${asExact(val)},${s.workDigits})`);
  };

  /** f, f', f'' at pasx widened to workDigits+20 (the same point, evaluated with 10^20 times less rounding noise). */
  const evalWide = (): [number, number, number] | undefined => {
    const W2 = s.workDigits + 20;
    ev(`Digits:=${W2}`);
    ev(`pasxh:=evalf(pasx,${W2})`);
    ev(`pasvh:=evalf(subst([pasf,pasfa,pasfb],${v}=pasxh))`);
    const w = [0, 1, 2].map((i) => num(ev(`pasvh[${i}]`)));
    ev(`Digits:=${s.workDigits}`);
    return w.every((x) => x !== undefined) ? (w as [number, number, number]) : undefined;
  };

  /** SB1. f(pasx) failed the residual check, but is it only the rounding noise of f at workDigits?
   *  The noise is the larger of two estimates. The evaluation noise |f_W(x) − f_{W+20}(x)| (an expanded product of 25
   *  factors loses ~15 digits to cancellation). And x's own rounding |f'(x)|·|x|·10^-W (G602): a W-digit x is up to
   *  |x|·10^-W from the root, so f there is that large however well the polish converges (e^x − 10^15 at x ≈ 34.5:
   *  1.7e-14 against the absolute residual's 1e-15 when f has no right side). A residual within NOISE_FACTOR times the
   *  noise is indistinguishable from 0 at this precision. A pole,
   *  a jump or a wrong root of an unscaled f has f_W = f_{W+20} (noise ~ 1e-30·|f|), so the residual stays far above
   *  the bound. A pole of a scaled f (tan(x/1000), every trig function in DEG) does not: the rounding of x/1000 at W
   *  digits is as large as the distance to the pole, so f_W and f_{W+20} differ by about f itself (G524). The growth
   *  test catches it: at a root |f| grows on both sides (|f(x±δ)| ≈ |f'|·δ, far above the noise-level f(x)); at a pole
   *  it falls (|f(x±δ)| ≈ 1/δ-sized, far below |f(x)| ≈ 1e28). δ is relative to x, so the test is scale-free. */
  const noiseLimited = (): number | undefined => {
    ev(`Digits:=${s.workDigits}`);
    const fW = num(ev(`evalf(subst(pasf,${v}=pasx))`));
    const w = evalWide();
    if (fW === undefined || w === undefined) return undefined;
    const xv = num(ev("pasx"));
    const ax = xv === undefined ? 0 : Math.max(Math.abs(xv), 1e-300);
    // At a pole |f'|·|x|·10^-W is about |f| too (|f'| ≈ |f|/distance, distance ≈ |x|·10^-W): the growth test decides.
    const xRound = Math.abs(w[1]) * ax * 10 ** -s.workDigits;
    const noise = Math.max(Math.abs(fW - w[0]), xRound);
    if (!(noise > 0 && Math.abs(fW) <= NOISE_FACTOR * noise)) return undefined;
    // Growth test at W+20 (evalWide left pasxh and pasvh there). The step is at least GROWTH_FACTOR times x's
    // uncertainty noise/|f'| (G823): exp(x)−1−10^-20 has noise 1e-30 at the root 1e-20, so a step of |x|·10^-15 = 1e-35
    // only walks inside the noise and f does not grow. At a pole |f'| ≈ |f|/distance is huge and the step stays a
    // small multiple of the distance, so |f| still falls on both sides.
    const byNoise = (GROWTH_FACTOR * noise) / Math.abs(w[1]);
    const d = Math.max(ax * 10 ** -Math.floor(s.workDigits / 2), Number.isFinite(byNoise) ? byNoise : 0);
    ev(`Digits:=${s.workDigits + 20}`);
    ev(`pasdw:=evalf(${asExact(String(d))})`);
    const grows = ev(`evalf(abs(subst(pasf,${v}=pasxh+pasdw)))>abs(pasvh[0]) and evalf(abs(subst(pasf,${v}=pasxh-pasdw)))>abs(pasvh[0])`) === "true";
    ev(`Digits:=${s.workDigits}`);
    return grows ? d : undefined;
  };

  /** SB2. f is exactly 0 on a plateau around pasx (a multiple root: (x−1/3)^4 is 0 at 30 digits for |x−1/3| < 1e-8).
   *  Evaluated at workDigits+20, f must be tiny but not 0, and the multiplicity estimate m = 1/(1 − f·f''/f'²)
   *  (exactly m for c·(x−r)^m) must be a small integer. The tail of exp(x) (m = ∞) or of a Gaussian (m ≈ 2x²) is no root. */
  const multipleRoot = (): boolean => {
    const w = evalWide();
    if (w === undefined) return false;
    const [f0, f1, f2] = w;
    if (f0 === 0 || f1 === 0 || Math.abs(f0) > s.warnRel) return false;
    const m = 1 / (1 - (f0 * f2) / (f1 * f1));
    return Number.isFinite(m) && m >= 1.9 && m <= 16 && Math.abs(m - Math.round(m)) < 0.15;
  };

  /** Converged polish (or f exactly 0) and a small residual: pasx is a root. A point accepted only because f is 0
   *  by cancellation there (a plateau of exact zeros, or noise) must also pass the hole test (G823). */
  const accept = (): { ok: boolean; rr: number } => {
    const rel = polish(8);
    const rr = residual();
    if (ev(`evalf(subst(pasf,${v}=pasx))==0`) === "true") {
      // f is exactly 0 at workDigits. Real root, or underflow (exp(x) at x=-1e9 is 0 even in MPFR)?
      // Accept when the CAS proves an exact root nearby, or when f is nonzero just beside x.
      if (snap()) return { ok: true, rr: 0 };
      ev(`pasdl:=evalf(max(abs(pasx),1e-300)*10^(-${s.workDigits - 5}))`);
      const isolated = ev(`evalf(subst(pasf,${v}=pasx+pasdl))!=0 and evalf(subst(pasf,${v}=pasx-pasdl))!=0`) === "true";
      // A point c is in the plateau when f is exactly 0 halfway to it too.
      if (!isolated && multipleRoot()) return noHole((c) => ev(`evalf(subst(pasf,${v}=(pasx+${c})/2))==0`) === "true") ? { ok: true, rr: 0 } : { ok: false, rr };
      // G844: f is 0 on an interval (floor(x) on [0, 1)), not by underflow, when the CAS proves f = 0 at x itself.
      if (isolated || exactAt(ev, v, asExact(ev("pasx"))) !== "zero") return { ok: isolated, rr };
      note = part("zeroOnInterval");
      return { ok: true, rr: 0 };
    }
    if (rel < 1e-20 && rr <= s.warnRel) return { ok: true, rr };
    // A multiple root at 0 (3x² = 0, the extremum of x³): every polish step is the size of x, so the
    // relative step never shrinks. Accept only when the CAS proves the nearby integer is an exact root.
    if (snap()) return { ok: true, rr: 0 };
    // The polish stopped at the noise of f (relative step ≥ 1e-20) and f(root) is that noise: accept. The digits
    // are then checked by the second polish (finish), which shows only the digits both agree on. A root as small as
    // its own uncertainty (exp(x)−1 = 10^-30: noise 1e-30) has a relative step near 1: the step must then lie within
    // the growth test's step d instead (G823).
    if (Number.isFinite(rel)) {
      const d = noiseLimited();
      const x = num(ev("pasx")) ?? NaN;
      if (d !== undefined && (rel < 1e-8 || rel * Math.abs(x) <= d))
        return noHole((c) => Math.abs(x - num(ev(`evalf(${c})`))!) <= d) ? { ok: true, rr: 0 } : { ok: false, rr };
    }
    return { ok: false, rr };
  };

  /** G823. pasx was accepted although f is 0 there only by cancellation, so it stands for any point within its
   *  uncertainty (`near`): the nearest integer, the simple fraction Giac's exact() reads (a probe only, never the
   *  root shown, G605), or an exact zero of f's denominator. When f is undefined at such a point (sin(x)/x−1 at 0),
   *  the equation holds only in the limit: a removable singularity, no root. Returns false and records the point. */
  const noHole = (near: (c: string) => boolean, denBelow?: string): boolean => {
    const x = num(ev("pasx"));
    const hole = x === undefined ? undefined : exactNear(ev, v, x, den, denBelow).find((c) => near(c) && exactAt(ev, v, c, false) === "none");
    if (hole !== undefined) holes.push(hole);
    return hole === undefined;
  };
  /** G844: the hole test of every accepted root (a converged polish or a bracket narrowed on f alone: (x²−1)/(x−1)=2 at
   *  1), within the root's own uncertainty (a narrowed bracket's: its cap, and twice the distance to its `second` value),
   *  the denominator's zeros only where it is near 0. */
  const notHole = (alone?: { second: string; cap?: number }): boolean => {
    const W = s.workDigits;
    ev(`Digits:=${W}`);
    const own = `max(abs(pasx),1e-300)*10^(-${alone?.cap ?? (dbl ? DOUBLE_NARROW_DIGITS : W - 5)})`;
    const tol = alone ? `${own}+2*abs(pasx-(${asExact(alone.second)}))` : own;
    const near = (c: string) => ev(`evalf(abs(pasx-(${c})))<=evalf(${tol})`) === "true";
    return noHole(near, `10^(-${Math.floor(W / 2)})`);
  };

  /** Snap to 0 or to the nearest integer when Giac proves it is an exact root of the equation
   *  (decimal literals made exact). Cancellation can't be fixed by more Newton steps: cos(x)-1 is
   *  exactly 0 at 30 digits for every |x| < 1e-15, so the numeric root lands anywhere in there. */
  let floats = false; // R1070: a float from a definition, or a function a double at n (the proof holds to a tolerance)
  const snap = (): boolean => {
    const x = num(ev("pasx"));
    if (x === undefined) return false;
    const n = Math.round(x);
    if (Math.abs(x - n) > 1e-9 * Math.max(1, Math.abs(x)) || !Number.isSafeInteger(n)) return false;
    floats = hasFloat(ev(`pasqx:=(${toExactLiterals(equation)})`));
    const lhsMinusRhs = hasEq ? "left(pasqx)-right(pasqx)" : "pasqx";
    floats ||= hasFloat(ev(`subst(${lhsMinusRhs},${v}=${n})`));
    if (ev(`simplify(subst(${lhsMinusRhs},${v}=${n}))==0`) !== "true") return false;
    ev(`pasx:=${n}`);
    return true;
  };

  /** G607: the accepted root (snapped to an integer when the CAS proves one, as finish shows it) passes `check`. */
  const checked = (): boolean => {
    if (!check) return true;
    snap();
    const c = check();
    if (!c.ok) refused.push(c.why ?? "refused");
    return c.ok;
  };

  /** `alone` (G838): the root of a bracket narrowed on f alone; its second value replaces the second polish. */
  const finish = (method: SolveMethod, info: Info, rr: number, bracket?: [number, number], alone?: { second: string; cap?: number }): SolveResult => {
    const exact = snap();
    if (alone && !exact) {
      ev(`Digits:=${s.workDigits + 20}`);
      ev(`pasx2:=evalf(${asExact(alone.second)},${s.workDigits + 20})`);
    } else polishAgain();
    const digitsCap = alone && !exact ? alone.cap : undefined;
    return done({ ok: true, display: show(), method, info: exact && !hasCode(info, "exactRoot") ? [...info, part("exactRoot")] : info, bracket, residualRel: rr, warn: rr > s.warnRel, digitsCap, exact: exact && !floats });
  };

  /** Bisection on [a, b] with the sign tests of f (workDigits); returns the midpoint of the last interval. */
  const bisect = (a: number, b: number): number => {
    let fa = f(a);
    for (let i = 0; i < 60 && fa !== undefined; i++) {
      const mid = (a + b) / 2;
      if (mid === a || mid === b) break;
      const fm = f(mid);
      if (fm === undefined) break;
      if (fm === 0) return mid;
      if (Math.sign(fm) === Math.sign(fa)) {
        a = mid;
        fa = fm;
      } else b = mid;
    }
    return (a + b) / 2;
  };

  /**
   * G838. A sign change of f on [a, b] whose root accept() refused because f′ or f″ has no number there (Γ″ holds
   * Psi(x,1), ψ and besselJ have none at W, ζ″ a 1E-31 imaginary part) or because f is a double: the bracket is
   * narrowed on the signs of f alone (Illinois steps, a bisection when they stall) at `digits`, into the Giac
   * variable `into` (the midpoint). A root is where |f| at both ends is at f's noise level (the residual check); at a
   * pole |f| grows without bound as the bracket narrows, at a jump it stays the jump's size. "no-number": f has no
   * number at a point inside the bracket, or the narrowing ran out of steps or time (nothing decided); undefined: the
   * ends do not pass.
   */
  const narrow = (a: number, b: number, digits: number, into: string): { rr: number; after: number; width: number; lohi: [string, string] } | "no-number" | undefined => {
    ev(`Digits:=${digits}`);
    ev(`pasna:=evalf(${asExact(String(a))},${digits})`);
    ev(`pasnb:=evalf(${asExact(String(b))},${digits})`);
    let fa = valAt("pasf", "pasna", digits);
    let fb = valAt("pasf", "pasnb", digits);
    if (fa === undefined || fb === undefined || fa === 0 || fb === 0 || Math.sign(fa) === Math.sign(fb)) return undefined;
    const before = Math.min(Math.abs(fa), Math.abs(fb));
    let converged = false;
    let side = 0; // Illinois: the end kept last time (-1 a, 1 b)
    /** The bracket's width relative to its ends (or to its first width, for a root or pole at 0), from Giac: a, b here
     *  are doubles, whose difference stops at 1E-16. */
    const first = Math.abs(b - a);
    const rel = (): number => (num(ev("evalf(abs(pasnb-pasna))")) ?? Infinity) / Math.max(Math.abs(a), Math.abs(b), first);
    let width = rel();
    let stall = 0;
    const end = now() + s.budgetMs; // its own budget: the search may have spent the solve's
    for (let i = 0; i < 400 && now() <= end; i++) {
      ev(`Digits:=${digits}`);
      const w0 = rel();
      if (w0 <= (dbl ? 10 ** -(DOUBLE_NARROW_DIGITS + 1) : 10 ** -(digits - 2))) {
        converged = true;
        break;
      }
      // The weight of b in [a, b]: the secant through the ends; a bisection after three steps that did not halve it.
      let w = stall >= 3 ? 0.5 : fb / (fb - fa);
      if (!(w > 1e-9 && w < 1 - 1e-9)) w = w > 0.5 ? 1 - 1e-9 : 1e-9;
      ev(`Digits:=${digits}`);
      ev(`pasnc:=pasnb-${asExact(String(w))}*(pasnb-pasna)`);
      const fc = valAt("pasf", "pasnc", digits);
      const c = num(ev("pasnc"));
      if (fc === undefined || c === undefined) return "no-number";
      if (fc === 0) {
        ev("pasna:=pasnc;pasnb:=pasnc");
        a = b = c;
        converged = true;
        break;
      }
      if (Math.sign(fc) === Math.sign(fa)) {
        ev("pasna:=pasnc");
        a = c;
        fa = fc;
        if (side === 1) fb /= 2;
        side = 1;
      } else {
        ev("pasnb:=pasnc");
        b = c;
        fb = fc;
        if (side === -1) fa /= 2;
        side = -1;
      }
      const w1 = rel();
      stall = w1 <= width / 2 ? 0 : stall + 1;
      if (stall === 0) width = w1;
    }
    if (!converged) return "no-number"; // out of steps or time: nothing decided
    ev(`Digits:=${digits}`);
    ev(`${into}:=(pasna+pasnb)/2`);
    const ends = [valAt("pasf", "pasna", digits), valAt("pasf", "pasnb", digits)];
    const scale = Math.max(1, Math.abs(valAt("paslft", into, digits) ?? NaN), Math.abs(valAt("pasrgt", into, digits) ?? NaN));
    ev(`Digits:=${s.workDigits}`);
    if (ends.some((y) => y === undefined) || !Number.isFinite(scale)) return undefined;
    const after = Math.max(...ends.map((y) => Math.abs(y!)));
    const rr = after / scale;
    ev(`Digits:=${digits}`);
    const lohi: [string, string] = [ev("pasna"), ev("pasnb")];
    ev(`Digits:=${s.workDigits}`);
    // An MPFR f passes the usual residual check, and |f| fell as the bracket narrowed: between Γ's poles at -50 and -51
    // |f| is about 1E-64, so ends 1E-40 from a pole pass the residual check. A double's noise is no fixed share of its
    // scale (Psi(x,1)+2x near -5.4: 3E-12 of 1), so there |f| must have fallen a millionfold: at a root it falls to
    // the noise, at a pole it grows, at a jump it stays near the jump's size.
    const ok = dbl ? after <= 1e-6 * before : after < before && rr <= s.warnRel;
    return ok ? { rr, after, width: Math.abs(b - a), lohi } : undefined;
  };

  /** f, f′ and f″ at pasx (W) are all numbers. */
  const derivatives = (): boolean => {
    ev(`Digits:=${s.workDigits}`);
    ev(`pasv:=evalf(subst([pasf,pasfa,pasfb],${v}=pasx))`);
    return [0, 1, 2].every((i) => num(ev(`pasv[${i}]`)) !== undefined);
  };

  /** G838. The root of a bracket narrowed on f alone: at W into pasx, again at W+20 into the second value (the digits on
   *  which the two agree are shown, decisions M4-8). The cap is the digits the W bracket's ends agree on; a double-only
   *  f confirms no digit inside its own noise either: the digits on which x ± noise/|f′| agree, f′ a central difference
   *  (f′ itself may have no number). */
  const bracketed = (a: number, b: number): { rr: number; second: string; cap?: number } | "no-number" | undefined => {
    const W2 = s.workDigits + 20;
    const n2 = narrow(a, b, W2, "pasx3");
    const n1 = typeof n2 === "object" ? narrow(a, b, s.workDigits, "pasx") : n2;
    if (typeof n1 !== "object" || typeof n2 !== "object") return n1 === "no-number" || n2 === "no-number" ? "no-number" : undefined;
    ev(`Digits:=${W2}`);
    const second = ev("pasx3");
    ev(`Digits:=${s.workDigits}`);
    // The digits the W bracket confirms: its ends agree on them.
    const [lo, hi] = n1.lohi.map((t) => decimalFromString(negZero(t)));
    const own = lo && hi ? confirmedDigits(lo, hi, s.workDigits) : 0;
    if (!dbl) return { rr: n1.rr, second, cap: own };
    // Within a double's noise f is 0 to its own digits: no ⚠ for the residual (as noiseLimited); the cap holds the digits.
    n1.rr = 0;
    const x = num(ev("pasx"))!;
    const h = Math.max(Math.abs(x), Math.abs(b - a)) * 1e-6;
    const up = valAt("pasf", asExact(String(x + h)), s.workDigits);
    const down = valAt("pasf", asExact(String(x - h)), s.workDigits);
    const scale = Math.max(1, Math.abs(valAt("paslft", "pasx", s.workDigits) ?? 0), Math.abs(valAt("pasrgt", "pasx", s.workDigits) ?? 0));
    ev(`Digits:=${s.workDigits}`);
    if (up === undefined || down === undefined || up === down) return { rr: n1.rr, second, cap: 0 };
    const slope = Math.abs(up - down) / (2 * h);
    // The noise: a double's last digit of f's scale, or twice the largest |f| at the four narrowed ends (f is 0 there but
    // for noise; besselJ near 2.405: 3.5E-14 at most over 81 points 1E-15 apart, the ends 4E-14).
    const delta = Math.max(scale * 10 ** -DOUBLE_DIGITS, 2 * Math.max(n1.after, n2.after)) / slope + n1.width;
    return { rr: n1.rr, second, cap: Math.min(own, digitsWithin(x - delta, x + delta)) };
  };

  type Bracket = { a: number; b: number; zero: boolean };
  /** G842. A sign change of f between a and b (f(a) = fa), narrowed on the ordered doubles to adjacent ones (or to a
   *  point where f is 0), so a root 1E-40 or 1E-305 from an edge is inside a bracket Brent and the polish can use. */
  const tighten = (a: number, fa: number, b: number): Bracket => {
    for (let i = 0; i < 80 && now() - t0 <= s.budgetMs; i++) {
      const m = ordMid(a, b);
      if (m === a || m === b) break;
      const fm = f(m);
      if (fm === undefined) break;
      if (fm === 0) return { a: m, b: m, zero: true };
      if (Math.sign(fm) === Math.sign(fa)) [a, fa] = [m, fm];
      else b = m;
    }
    return { a: Math.min(a, b), b: Math.max(a, b), zero: false };
  };
  /** G842. Between `good` (f = fg) and `bad`, where f has no number (outside the domain, complex, a pole), a root can sit
   *  right at the edge (sqrt(x) = 1E-20 at 1E-40, ln(x) = -700 at 1E-304): bisect on the ordered doubles toward the
   *  edge, and look for a sign change on the way. */
  const toEdge = (good: number, fg: number, bad: number): Bracket | undefined => {
    for (let i = 0; i < 80 && now() - t0 <= s.budgetMs; i++) {
      const m = ordMid(good, bad);
      if (m === good || m === bad) return undefined;
      const fm = f(m);
      if (fm === undefined) bad = m;
      else if (fm === 0) return { a: m, b: m, zero: true };
      else if (Math.sign(fm) !== Math.sign(fg)) return tighten(m, fm, good);
      else [good, fg] = [m, fm];
    }
    return undefined;
  };
  /** G842. The real poles of f where its denominator is a polynomial in v (1/x², 1/(x−1)): two search points of the same
   *  sign can hold a pole and a root next to it between them. */
  let poleList: number[] | undefined;
  const poles = (): number[] => {
    if (poleList) return poleList;
    ev(`Digits:=${s.digits}`);
    ev("paspd:=denom(pasf)");
    const pure = ev("lvar(paspd)") === `[${v}]`;
    poleList = pure ? (splitList(ev(`evalf(solve(paspd=0,${v}))`)) ?? []).map(num).filter((c): c is number => c !== undefined) : [];
    return poleList;
  };
  /** G842. The brackets between two neighbouring search points p (f = fp) and q (f = fq): toward the edge when f has no
   *  number at one of them, toward each pole between them when f has the same sign at both. */
  const edges = (p: number, fp: number | undefined, q: number, fq: number | undefined): Bracket[] => {
    if (fp === undefined && fq === undefined) return [];
    if (fp === undefined || fq === undefined) {
      const e = fp === undefined ? toEdge(q, fq!, p) : toEdge(p, fp, q);
      return e ? [e] : [];
    }
    if (Math.sign(fp) !== Math.sign(fq) || fp === 0 || fq === 0) return [];
    const out: Bracket[] = [];
    for (const c of poles()) {
      if (c <= Math.min(p, q) || c >= Math.max(p, q)) continue;
      for (const [g, fg] of [[p, fp], [q, fq]] as const) {
        const e = toEdge(g, fg, c);
        if (e) out.push(e);
      }
    }
    return out;
  };

  /** G843: |f′/f″| at the point `x` (a Giac value): the distance over which f's slope changes by its own size, so a
   *  step of it cannot pass a turn of f (sin's next root, tan's next pole). Undefined when f″ is 0 or has no number. */
  const scaleAt = (x: string): number | undefined => {
    ev(`Digits:=${s.workDigits}`);
    const r = num(ev(`evalf(abs(subst(pasfa/pasfb,${v}=${x})))`)); // not valAt: f′ with no number at W says nothing of f
    ev(`Digits:=${s.digits}`);
    return r !== undefined && r > 0 ? r : undefined;
  };

  // 2. bracket search
  const x0 = num(ev(`evalf(${guess})`));
  if (x0 === undefined) return done({ ok: false, display: "", why: part("guessNotReal"), method: "none", info: [], warn: false });
  const f0 = f(x0);
  // G843: the first step is at most f's own scale |f′/f″| at the guess (a period's share for sin(x) at 10^15, where
  // |x0|·1e-2 = 1E13 jumps over 3E12 roots), not below a double's resolution at x0; the extra steps keep the reach.
  const hWide = Math.max(Math.abs(x0), 1) * 1e-2;
  const h = Math.min(hWide, Math.max(scaleAt(asExact(String(x0))) ?? Infinity, Math.max(Math.abs(x0), 1) * 1e-15));
  const maxSteps = s.maxBracketSteps + Math.ceil(Math.log2(hWide / h));
  const lo = s.lo ?? -Infinity;
  const hi = s.hi ?? Infinity;
  // x, fx: the last point where f has a number; px, pf: the last point, with a number or not (G842)
  const sides = [-1, 1].map((dir) => ({ dir, x: x0, fx: f0, px: x0, pf: f0, out: false }));
  for (let k = -1; k <= maxSteps; k++) {
    if (now() - t0 > s.budgetMs || sides.every((sd) => sd.out)) break;
    const found: Bracket[] = [];
    if (k < 0) {
      if (f0 === 0) found.push({ a: x0, b: x0, zero: true });
    } else {
      for (const side of sides) {
        if (side.out) continue;
        let p = x0 + side.dir * h * 2 ** k;
        if (p < lo || p > hi) {
          side.out = true; // clamp the last step to the window edge, then stop this side
          p = side.dir < 0 ? lo : hi;
          if (p === side.x) continue;
        }
        const fp = f(p);
        found.push(...edges(side.px, side.pf, p, fp)); // G842: a root at a domain edge or next to a pole
        side.px = p;
        side.pf = fp;
        if (fp === undefined) continue; // outside the domain, a pole, or complex: keep the last good point
        if (fp === 0) found.push({ a: p, b: p, zero: true }); // zero in double precision: confirmed below
        else if (side.fx !== undefined && Math.sign(fp) !== Math.sign(side.fx)) found.push({ a: Math.min(side.x, p), b: Math.max(side.x, p), zero: false });
        side.x = p;
        side.fx = fp;
      }
    }
    // Both sides grow symmetrically, so brackets found in the same round can be equally far away:
    // solve each and keep the root nearest the guess.
    let best: { root: string; dist: number; br: (typeof found)[number]; rr: number; alone?: { second: string; cap?: number }; why: "double" | "noDerivative" | undefined; note?: InfoPart } | null = null;
    for (const br of found) {
      const h0 = holes.length;
      note = undefined;
      if (br.zero) {
        setX(k < 0 ? toExactLiterals(guess) : String(br.a));
      } else {
        ev(`Digits:=${s.digits}`);
        const out = ev(`fsolve(pasf,${v}=${br.a}..${br.b},brent_solver)`);
        const first = splitList(out)?.[0];
        const xb = first !== undefined ? num(first) : undefined;
        if (xb === undefined || xb < br.a || xb > br.b) setX(String(bisect(br.a, br.b)));
        else setX(first!);
      }
      ev("pasy:=pasx");
      let a = accept();
      const xp = num(ev("pasx"));
      if (!br.zero && (xp === undefined || xp < br.a || xp > br.b)) {
        ev("pasx:=pasy"); // polish left the bracket: keep Brent's value
        a = { ok: residual() <= s.warnRel, rr: residual() };
      }
      if (!br.zero && !a.ok) {
        // Brent runs in doubles: on an expanded high-degree polynomial its sign tests near the root are rounding
        // noise (SB3). Bisect with sign tests at workDigits instead, then polish again. A bracket of two adjacent doubles
        // (G842: 1 + 1E-20 next to the edge 1) has no double inside: the polish starts at its exact midpoint.
        const xm = bisect(br.a, br.b);
        if (xm === br.a || xm === br.b) {
          ev(`Digits:=${s.workDigits}`);
          ev(`pasx:=evalf((${asExact(String(br.a))}+${asExact(String(br.b))})/2,${s.workDigits})`);
        } else setX(String(xm));
        ev("pasy:=pasx");
        a = accept();
        const xq = num(ev("pasx"));
        if (xq === undefined || xq < br.a || xq > br.b) {
          ev("pasx:=pasy");
          a = { ok: residual() <= s.warnRel, rr: residual() };
        }
      }
      // G838: refused because f′ or f″ has no number at W, or f is a double: the bracket decides on f alone.
      let alone: ReturnType<typeof bracketed>;
      let why: "double" | "noDerivative" | undefined;
      if (!br.zero && !a.ok && holes.length === h0 && (dbl || !derivatives())) {
        // the reason that applied, for the info line (derivatives() is not asked when f is a double)
        why = dbl ? "double" : "noDerivative";
        alone = bracketed(br.a, br.b);
        if (alone === "no-number") undecided++;
        else if (alone) a = { ok: true, rr: alone.rr };
      }
      if (a.ok && !notHole(typeof alone === "object" ? alone : undefined)) a = { ok: false, rr: a.rr };
      // G844: a sign change through an exact zero is a root (sign(x−1/3) at 1/3); one through a point with no value is named
      const jump = !a.ok && !br.zero && holes.length === h0 && alone !== "no-number" ? jumpAt(ev, v, [br.a, br.b], den, num) : undefined;
      if (jump?.f === "zero") [a, note] = [{ ok: true, rr: 0 }, part("exactRoot")];
      else if (jump) breaks.push(jump.at);
      if (!a.ok) {
        // a sign change that isn't a root: pole or jump; a point where f is 0 only at W digits (underflow) is none (G844)
        if (holes.length > h0) holeRejected++;
        if (!br.zero || holes.length > h0) rejected++;
        continue;
      }
      if (!checked()) continue;
      const root = ev("pasx");
      const dist = Math.abs((num(root) ?? Infinity) - x0);
      if (!best || dist < best.dist) best = { root, dist, br, rr: a.rr, alone: typeof alone === "object" ? alone : undefined, why, note };
    }
    if (best) {
      const { br, rr, alone, why, note: nb } = best;
      ev(`Digits:=${s.workDigits}`);
      ev(`pasx:=${best.root}`);
      const info: Info = br.zero
        ? only("exactZero", { at: pt(br.a) })
        : [part("signChange", { a: pt(br.a), b: pt(br.b) }), ...(alone ? [part(why === "double" ? "narrowedDouble" : "narrowedNoDerivative")] : [])];
      return finish(br.zero ? "exact-zero" : "brent", nb ? [...info, nb] : info, rr, br.zero ? undefined : [br.a, br.b], alone);
    }
  }

  /** Why no root: removable singularities first (G823), then the other rejected sign changes. */
  const noRootInfo = (): Info => {
    const other = rejected - holeRejected - undecided;
    const parts: InfoPart[] = [...new Set(holes)].map((at) => part("removableSingularity", { at }));
    if (undecided > 0) parts.push(part("signChangesUndecided", { n: undecided }));
    if (other > 0) parts.push(part("signChangesNoRoot", { n: other }));
    if (refused.length) parts.push(part("closedFormRootsRefused", { why: [...new Set(refused)] }));
    return parts.length ? parts : only("noSignChange");
  };

  // 3b. no usable bracket: damped Newton from the guess, then the same polish
  setX(toExactLiterals(guess));
  note = undefined;
  for (let i = 0; i < 120 && now() - t0 < s.budgetMs; i++) {
    const fx = num(ev(`evalf(abs(subst(pasf,${v}=pasx)))`));
    if (fx === undefined || fx === 0) break;
    let st = num(ev(`passt:=evalf(subst(pasf/pasfa,${v}=pasx))`));
    if (st === undefined) break;
    // G843: a step at most |f′/f″| (a trust region): Newton's full step from 80 on sin(x)=1 jumped 18 to the left, past
    // the touch root 3 away; from 89 on tan(x)=10^6 it jumped 2.6E5, past every pole. Near a root it is the larger one.
    const cap = scaleAt("pasx");
    ev(`Digits:=${s.workDigits}`);
    if (cap !== undefined && Math.abs(st) > cap) {
      ev(`passt:=passt*${asExact(String(cap / Math.abs(st)))}`);
      st = num(ev("passt")) ?? st;
    }
    let lambda = 1;
    for (let j = 0; j < 20; j++) {
      const fn = num(ev(`evalf(abs(subst(pasf,${v}=pasx-${lambda}*passt)))`));
      if (fn !== undefined && fn <= fx) break;
      lambda /= 2;
    }
    ev(`pasx:=pasx-${lambda}*passt`);
    const x = num(ev("pasx"));
    if (x === undefined) break;
    if (Math.abs(st) <= 1e-12 * Math.max(Math.abs(x), 1e-300)) break;
  }
  const a = accept();
  const xn = num(ev("pasx"));
  if (!a.ok || xn === undefined || xn < lo || xn > hi || !notHole() || !checked()) {
    return done({ ok: false, display: "", why: part("noRootFound"), method: "none", info: noRootInfo(), warn: false });
  }
  return finish("newton", note ? [...only("newtonRoot"), note] : only("newtonRoot"), a.rr);
}
