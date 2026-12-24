// SPDX-License-Identifier: GPL-3.0-or-later
// Function app maths: the Num table (Home evaluation per cell) and the Plot analysis menu (root,
// extremum, intersection, slope, signed area), built on solve1.ts and Giac. Every number shown to the
// user comes from here (D7), never from the plot evaluator. Synchronous, UI-free.
import { homeEval, homeSetupCommands, toExactLiterals, type Giac, type HomeResult, type HomeSettings } from "./homeEval.ts";
import { asExact, atInDoubles, digitsWithin, num, solve1, type SolveSettings } from "./solve1.ts";
import { DOUBLE_DIGITS } from "./numericRead.ts";
import { confirmAtMost, numericResult, SECOND_POLISH, SOLVE_HARD_TIMEOUT_S, solveSettingsFor, withUnassigned } from "./solve.ts";
import { IDENT, type AnalysisRequest, type AnalysisResult, type TableRequest } from "./types.ts";
import { refusalOf } from "./converge.ts";
import { hasBoundUnknown, keepingAns, pasxAtHome } from "./rootAtHome.ts";
import { hasCode, info as part, only, type Info, type InfoPart } from "./infoCodes.ts";
import { zeroProved } from "./zeroProof.ts";
import { cornerKind } from "./solveCorners.ts";
import { PLAIN_FORM, type InputForm } from "./stores.ts";
import { confirmedDigits, decimalFromString, decimalToString, isZero } from "./format.ts";

/** Time Giac may spend on an exact definite integral when Romberg did not converge (seconds). */
const EXACT_INT_S = 0.5;
/** G836: Romberg's step cap, its 6th argument. At 20 Giac stops with its last estimate (a number, never a list), in
 *  ≈ 0.1 s for e^(−x/4)·sin(10x) on 1..7 at 30 digits; at 30 that one took 2.7 s. */
const ROMBERG_STEPS = 20;
/** G836: where the second Romberg estimate splits a..b (a + (b − a)·191/500): other nodes than the first's. */
const AREA_SPLIT = "191/500";

export { keepingAns };

/**
 * Num table: rows by x, each cell what Home shows for fn at x (exact-first, homeEval): x goes into the definition's text
 * before Giac evaluates it (G603, the caller's `cells`), else `subst`. A refused cell keeps Home's reason (G603: the
 * integral does not converge). The caller's Home mode (angle, Digits, budget) must already be applied by the host.
 */
export function table(giac: Giac, req: TableRequest, s: HomeSettings, form: (cell: string) => InputForm = () => PLAIN_FORM): HomeResult[][] {
  const v = req.variable ?? "x";
  return withUnassigned(giac, [v], () =>
    keepingAns(giac, () =>
      req.xs.map((x, row) =>
        req.fns.map((f, col) => {
          // G100: a cell that calls a stored program that stores runs once (stores.ts). G810: the number in place of x
          // when the caller gave it (a hole has no value, as in Home), else subst
          const cell = req.cells?.[row]?.[col] || `subst((${f}),${v}=(${x}))`;
          const r = homeEval(giac, cell, s, undefined, form(cell), undefined, true); // G168f1: Giac's undef stands, the cell shows NaN
          return r.ok ? r : { ...r, error: r.error === undefined || r.error === "syntax" ? ("engine" as const) : r.error };
        }),
      ),
    ),
  );
}

/** G330: Home lines (the Num table's cell road, Giac's undef shows NaN) in Home's clock and budget, from inside the
 *  analysis (the host's Solve mode, put back after; Digits stays the caller's `work`). Ans is kept. A failed line keeps
 *  Home's error (G839: the Area tells Home's divergence refusal from no value). */
function homeLines<T extends readonly string[]>(giac: Giac, inputs: T, h: HomeSettings, work: number): { [K in keyof T]: HomeResult } {
  for (const c of homeSetupCommands(h)) giac.eval(c);
  giac.eval(`Digits:=${h.digits}`);
  try {
    const line = (input: string): HomeResult => homeEval(giac, input, h, undefined, PLAIN_FORM, undefined, true);
    return keepingAns(giac, () => inputs.map(line)) as { [K in keyof T]: HomeResult };
  } finally {
    giac.eval(`timeout ${SOLVE_HARD_TIMEOUT_S}`);
    giac.eval("ckbudget 0");
    giac.eval(`Digits:=${work}`);
  }
}

/** A Home line's value as a JS number when it is a real number, else undefined. */
function realOf(r: HomeResult): number | undefined {
  if (!r.ok || !r.value || !isZero(r.value.im)) return undefined;
  const n = Number(decimalToString(r.value.re));
  return Number.isFinite(n) ? n : undefined;
}

function failed(error: AnalysisResult["error"], info: Info, method: string, t0: number): AnalysisResult {
  return { ok: false, warn: false, info, method, error, ms: performance.now() - t0 };
}

/** G838. f at pasxr in doubles (DOUBLE_DIGITS), its digits those on which f at x and at x moved by one unit in its
 *  `xDigits`-th digit agree, a double's last digit included. Undefined when f has no number in doubles either. */
function yInDoubles(giac: Giac, f: string, v: string, xDigits: number, digits: number, W: number): HomeResult | undefined {
  giac.eval(`Digits:=${DOUBLE_DIGITS}`);
  const x = num(giac.eval(`evalf(pasxr,${DOUBLE_DIGITS})`));
  const fAt = (p: number) => atInDoubles(giac, f, v, asExact(String(p)), W);
  const dx = x === undefined ? 0 : Math.abs(x) * 10 ** -Math.max(1, xDigits);
  const ys = x === undefined ? [] : [fAt(x), fAt(x - dx), fAt(x + dx)];
  giac.eval(`Digits:=${W}`);
  if (ys.length < 3 || ys.some((y) => y === undefined)) return undefined;
  const y0 = ys[0]!;
  const noise = Math.max(1, Math.abs(y0)) * 10 ** -DOUBLE_DIGITS;
  const n = digitsWithin(Math.min(...(ys as number[])) - noise, Math.max(...(ys as number[])) + noise);
  return confirmAtMost(numericResult(giac, asExact(String(y0)), digits, W), n, digits);
}

function bound(giac: Giac, x: string | undefined): number | undefined {
  return x === undefined ? undefined : num(giac.eval(`evalf(${toExactLiterals(x)})`));
}

export function analyze(giac: Giac, req: AnalysisRequest, h: HomeSettings): AnalysisResult {
  const t0 = performance.now();
  const v = req.variable ?? "x";
  if (!IDENT.test(v)) return failed("bad-input", only("badVariable", { name: v }), "none", t0);
  try {
    return withUnassigned(giac, [v], () => run(giac, req, v, h, t0));
  } finally {
    giac.eval(`Digits:=${h.digits}`);
  }
}

function run(giac: Giac, req: AnalysisRequest, v: string, h: HomeSettings, t0: number): AnalysisResult {
  const ev = (x: string) => giac.eval(x);
  const ex = toExactLiterals;
  const s = solveSettingsFor(h);
  const W = s.workDigits;
  const at = (expr: string, point: string) => `subst(${expr},${v}=${point})`;

  /** A root of `eq` near x0 (inside lo..hi), via the 1-D Solve strategy; leaves it in pasx. */
  const rootOf = (eq: string, x0: string, lo?: string, hi?: string): { r: ReturnType<typeof solve1>; s2: SolveSettings } | AnalysisResult => {
    const s2: SolveSettings = { ...s, lo: bound(giac, lo), hi: bound(giac, hi) };
    if ((lo !== undefined && s2.lo === undefined) || (hi !== undefined && s2.hi === undefined)) return failed("bad-input", only("windowNotReal"), "none", t0);
    // G607: a root of an integral, sum or product to x is substituted back on Home's road too.
    const check = hasBoundUnknown(eq, v) ? () => pasxAtHome(giac, eq, v, new Map(), h, W, SOLVE_HARD_TIMEOUT_S) : undefined;
    const r = solve1(giac, eq, v, ex(x0), s2, undefined, check);
    return { r, s2 };
  };
  /** G844. f at the exact point c where f′ changed sign with no value: the extremum, exact, when f has a value at c and
   *  its sides and f′'s signs agree on the kind next to c (G844f1). */
  const corner = (f: string, c: string): AnalysisResult | undefined => {
    ev(`Digits:=${W}`);
    const fc = ev(`pasyc:=simplify(${at(`(${f})`, c)})`);
    if (fc.startsWith("GIAC_ERROR") || ev("pasyc==undef or abs(pasyc)==infinity") === "true" || num(ev(`evalf(pasyc,${W})`)) === undefined) return undefined;
    const extremum = cornerKind(ev, v, f, c, W, num);
    if (extremum === undefined) return undefined;
    const [x, y] = [c, "pasyc"].map((e) => numericResult(giac, e, s.digits, W));
    return { ok: x!.ok && y!.ok, x, y, extremum, warn: false, info: only("cornerExtremum", { at: c }), method: "corner", ms: performance.now() - t0 };
  };
  const notFound = (r: ReturnType<typeof solve1>): AnalysisResult =>
    failed(hasCode(r.info, "badEquation") ? "syntax" : r.why?.code === "guessNotReal" ? "bad-input" : "no-root", r.info.length || !r.why ? r.info : [r.why], "none", t0);

  switch (req.kind) {
    case "root":
    case "extremum":
    case "intersection": {
      const f = ex(req.f);
      const eq = req.kind === "root" ? `(${f})=0` : req.kind === "intersection" ? `(${f})=(${ex(req.g)})` : `diff(${f},${v})=0`;
      const found = rootOf(eq, req.x0, req.lo, req.hi);
      if (!("r" in found)) return found;
      const { r } = found;
      // G844: f′ changes sign where it has no value (abs(x) at 0): f's corner there is the extremum, when no root of f′
      // is nearer the guess (abs(x²−1) from 0.8: the corner 1, not the maximum at 0)
      const from = (e: string) => Math.abs((num(ev(`evalf(${e})`)) ?? Infinity) - (num(ev(`evalf(${ex(req.x0)})`)) ?? NaN));
      const nearer = (c: string) => !r.ok || from(c) < from("pasx");
      const k = req.kind === "extremum" ? (r.breaks ?? []).reduce<AnalysisResult | undefined>((k, c) => k ?? (nearer(c) ? corner(f, c) : undefined), undefined) : undefined;
      if (k) return k;
      if (!r.ok) return notFound(r);
      ev(`Digits:=${W}`);
      ev(`pasxr:=pasx`);
      // solve1 also polished the root at W+20 (pasx2, decisions M4-8): the digits on which the two agree are shown.
      const W2 = W + SECOND_POLISH;
      ev(`pasxr2:=pasx2`);
      const x = confirmAtMost(numericResult(giac, "pasxr", s.digits, W, 0, { expr: "pasxr2", work: W2 }), r.digitsCap ?? Infinity, s.digits); // G838
      // At a root that passed the residual check, f is 0 to work precision: show 0, not 3E-30.
      let y =
        req.kind === "root" && !r.warn
          ? numericResult(giac, "0", s.digits, W)
          : numericResult(giac, `evalf(${at(`(${f})`, "pasxr")},${W})`, s.digits, W, 0, { expr: `evalf(${at(`(${f})`, "pasxr2")},${W2})`, work: W2 });
      // G838: f has no number at W (besselJ): y in doubles, with the digits on which f agrees across x's confirmed digits.
      if (!y.ok && x.ok && r.digitsCap !== undefined) y = yInDoubles(giac, `(${f})`, v, x.facts.reliableDigits ?? s.digits, s.digits, W) ?? y;
      // G606, G853: at an extremum or an intersection whose y is 0, f at pasxr (W) and at pasxr2 (W+20) is rounding
      // noise: no digit agrees (2E-62 ⚠ 0), or both are a float 0. y is 0 only when proved (zeroProof.ts): an exact x*
      // that x stands for, with f′(x*) (or (f − g)(x*)) and f(x*) both exactly 0. A float bound proves nothing (a
      // minimum of 10^-61 is within every bound of 0): unproved, the digits that agree stay, or ⚠ with none.
      const zeroY = y.ok && y.value !== undefined && isZero(y.value.re) && isZero(y.value.im);
      if (req.kind !== "root" && y.ok && (zeroY || y.facts.reliableDigits === 0)) {
        ev(`Digits:=${W}`);
        const x1 = ev("pasxr");
        ev(`Digits:=${W2}`);
        const x2 = ev("pasxr2");
        const zeroOf = req.kind === "intersection" ? `(${f})-(${ex(req.g)})` : `diff(${f},${v})`;
        if (zeroProved(giac, zeroOf, f, v, { x1, x2, W, W2 }, SOLVE_HARD_TIMEOUT_S)) y = numericResult(giac, "0", s.digits, W);
        else if (zeroY) y = confirmAtMost(y, 0, s.digits);
      }
      let extremum: AnalysisResult["extremum"];
      let info: Info = r.info;
      if (req.kind === "extremum") {
        // G601: the second derivative decides only when it is the same at both polishes: f″ at pasxr (W digits) and at
        // pasxr2 (W+20) of one sign and agreeing on 2 significant digits. At a simple root of f′ they agree to about W
        // digits; at a double root of f′ (x^3-x^2+x/3 at 1/3, an inflection) f″ is rounding noise of either sign and
        // of a different size at each. Otherwise (and when it is 0: x^3, x^4 at 0) look at f on both sides.
        const d2Text = ev(`evalf(${at(`diff(${f},${v},2)`, "pasxr")},${W})`);
        ev(`Digits:=${W2}`);
        const d2Text2 = ev(`evalf(${at(`diff(${f},${v},2)`, "pasxr2")},${W2})`);
        ev(`Digits:=${W}`);
        const d2 = num(d2Text);
        const dv1 = decimalFromString(d2Text);
        const dv2 = decimalFromString(d2Text2);
        const d2Holds = d2 !== undefined && d2 !== 0 && dv1 !== null && dv2 !== null && dv1.neg === dv2.neg && confirmedDigits(dv1, dv2, W) >= 2;
        if (d2Holds) extremum = d2 > 0 ? "min" : "max";
        else {
          ev(`pasdl:=evalf(max(abs(pasxr),1)*10^(-6),${W})`);
          let l = num(ev(`evalf(${at(`(${f})`, "pasxr-pasdl")}-${at(`(${f})`, "pasxr")},${W})`));
          let rr = num(ev(`evalf(${at(`(${f})`, "pasxr+pasdl")}-${at(`(${f})`, "pasxr")},${W})`));
          // G838: f has no number at W (besselJ): f on both sides in doubles. dl = |x|·1E-6 moves f by f″·dl²/2, about
          // 1E-13 of f, above a double's last digit; a difference below the noise stays undecided ("flat" then).
          if (r.digitsCap !== undefined && (l === undefined || rr === undefined)) {
            const fx = atInDoubles(giac, `(${f})`, v, "pasxr", W);
            const side = (p: string): number | undefined => {
              const fp = atInDoubles(giac, `(${f})`, v, p, W);
              if (fp === undefined || fx === undefined) return undefined;
              const d = fp - fx;
              return Math.abs(d) > 64 * Number.EPSILON * Math.max(Math.abs(fp), Math.abs(fx)) ? d : undefined;
            };
            l = side("pasxr-pasdl");
            rr = side("pasxr+pasdl");
          }
          extremum = l !== undefined && rr !== undefined && l > 0 && rr > 0 ? "min" : l !== undefined && rr !== undefined && l < 0 && rr < 0 ? "max" : "flat";
        }
        info = [part("derivZero", { inner: r.info }), ...(extremum === "flat" ? [part("inflection")] : [])];
      }
      return { ok: x.ok && y.ok, x, y, extremum, warn: r.warn, info, method: r.method, ms: performance.now() - t0 };
    }
    case "slope": {
      const f = ex(req.f);
      ev(`Digits:=${W}`);
      ev(`pasxr:=evalf(${ex(req.x0)},${W})`);
      if (num(ev("pasxr")) === undefined) return failed("bad-input", only("xNotReal"), "none", t0);
      // G330 (F227): f' and f at x0 take Home's road (homeEval: the typed x0 exact, exact-first, the second precision
      // and the marks of a Home line). Giac's unsimplified diff in floats at W cancels an exact 0 to 1E-31, shown with
      // 12 digits.
      const [value, yHome] = homeLines(giac, [`subst(diff((${req.f}),${v}),${v}=(${req.x0}))`, `subst((${req.f}),${v}=(${req.x0}))`] as const, h, W);
      const y: HomeResult = yHome.ok ? yHome : { ...yHome, error: "engine" };
      const dv = realOf(value);
      if (dv === undefined) return failed("no-root", only("derivNotDefined", { text: value.display }), "diff", t0);
      // Consistency: a central difference at work precision must agree with the exact derivative.
      ev(`pash:=evalf(max(abs(pasxr),1)*10^(-${Math.floor(W / 3)}),${W})`);
      const cd = num(ev(`evalf((${at(`(${f})`, "pasxr+pash")}-${at(`(${f})`, "pasxr-pash")})/(2*pash),${W})`));
      const agree = cd !== undefined && Math.abs(cd - dv) <= 1e-8 * Math.max(1, Math.abs(dv));
      return {
        ok: true,
        x: numericResult(giac, "pasxr", s.digits, W),
        y,
        value,
        warn: !agree,
        info: only(agree ? "derivMatches" : "derivDisagrees"),
        method: "diff",
        ms: performance.now() - t0,
      };
    }
    case "area": {
      const integrand = req.g === undefined ? `(${ex(req.f)})` : `(${ex(req.f)})-(${ex(req.g)})`;
      const a = bound(giac, req.a);
      const b = bound(giac, req.b);
      if (a === undefined || b === undefined) return failed("bad-input", only("boundsNotReal"), "none", t0);
      if (a === b) {
        ev("pasar:=0");
        return { ok: true, value: numericResult(giac, "pasar", s.digits, W), warn: false, info: only("equalBounds"), method: "none", ms: performance.now() - t0 };
      }
      // 1. Romberg at work precision: one number when it converges, two estimates when it does not
      //    (kink, steep part), undef on a singularity (1/x across 0: no area, even though the
      //    principal value exists).
      // 2. Not converged: Giac's exact integral within EXACT_INT_S (abs(x-0.3) → 29/100), used only
      //    when it is a plain number.
      // 3. Otherwise Gauss quadrature in double precision, with ⚠; without a number from it, Home's integral road once
      //    (G839), else "No value found": a divergence is said only where converge.ts refused (here or on Home's road).
      // 4. Romberg converged but disagrees with gaussquad (G604: both sample around a narrow pulse, e^(−10⁶(x−0.3)²),
      //    and see only its tail, 3.7E-69 and 0): steps 2 and 3, as when it did not converge.
      // Every result is cross-checked against gaussquad (double precision); disagreement → ⚠. The check is relative to
      // S = max(|value|, |gaussquad|, gaussquad of |f|): two missed tails stay far apart at their own size, and a true 0
      // (x on [−1, 1]) is measured against ∫|f| > 0, so it still matches.
      // 5. G836: the digits shown are those two estimates agree on (numericResult's check), ⚠ n when fewer than digits.
      //    Romberg converged (its default stops at 1e-12 whatever Digits is: cos(30x) on 0..1 showed −0.0329343874702 for
      //    −0.03293438746976): Giac's exact integral when it returns a number, its value at W against W+20 as Home's;
      //    else Romberg again with the tolerance 10^-(W−5) and ROMBERG_STEPS, against Romberg on a..c and c..b at W+20
      //    (other nodes: one capped Romberg table at two precisions agrees with itself past its error), or against
      //    gaussquad's double when that gives no number.
      ev(`Digits:=${W}`);
      const W2 = W + SECOND_POLISH;
      const A = `exact(${ex(req.a)})`;
      const B = `exact(${ex(req.b)})`;
      const rom = ev(`pasar:=romberg(${integrand},${v},${A},${B})`);
      // undef: Romberg sampled a point where the integrand is undefined (ln x at 0); that says nothing about
      // convergence, so it takes the same path as "not converged" and only Home's refusals (converge.ts) refuse (G70).
      const noNumber = !rom.startsWith("[") && num(rom) === undefined;
      ev(`Digits:=${s.digits}`);
      const gqSet = ev(`pasgq:=evalf(gaussquad(${integrand},${v},${A},${B}))`);
      const gqaSet = ev(`pasgqa:=evalf(gaussquad(abs(${integrand}),${v},${A},${B}))`);
      ev(`Digits:=${W}`);
      // G604f1: both values are read at W digits (W ≥ 30), not at the user's: a double keeps its bits when Digits
      // changes and prints its 14 digits at Digits ≥ 15, where at Digits 6 it printed 6 and failed the 1E-8 check
      // (sin on 0..1: 0.459698 against Romberg's 0.4596976941…, ⚠). Read back only when the assignment gave a number
      // (a failed one leaves an earlier call's value in place).
      const gqText = num(gqSet) !== undefined ? ev("pasgq") : gqSet;
      const gq = num(gqText);
      const gqaText = num(gqaSet) !== undefined ? ev("pasgqa") : gqaSet;
      // Compared in Giac at W digits, not in doubles: Romberg's tail of 1E-426 is 0 as a double and would "match"
      // gaussquad's 0. The two doubles are typed back in at W digits (Giac's double minus a W-digit float is a double).
      if (gq !== undefined) ev(`pasgqw:=${gqText}`);
      const hasAbs = num(gqaText) !== undefined;
      if (hasAbs) ev(`pasgqa:=${gqaText}`);
      const agrees = (x = "pasar"): boolean =>
        gq !== undefined && ev(`abs(pasgqw-(${x}))<=10^(-8)*max(abs(${x}),abs(pasgqw)${hasAbs ? ",abs(pasgqa)" : ""})`) === "true";
      /** Home's refusal for this integral given Giac's exact answer (converge.ts), or null. */
      const refusedBy = (exact: string): "integralDiverges" | "unchecked" | null => {
        const r = refusalOf(giac, `int(${integrand},${v},${A},${B})`, exact, W, true);
        return r === "integralDiverges" || r === "unchecked" ? r : null;
      };
      /** Giac's exact integral within EXACT_INT_S, left in pasex; `isNumber` when it is a plain number. */
      const exactInt = (): { text: string; isNumber: boolean } => {
        ev(`timeout ${EXACT_INT_S}`);
        const text = ev(`pasex:=int(${integrand},${v},${A},${B})`);
        ev(`timeout ${SOLVE_HARD_TIMEOUT_S}`);
        const plain = !text.startsWith("GIAC_ERROR") && !["integrate", "int(", "undef", "infinity"].some((w) => text.includes(w));
        return { text, isNumber: plain && num(ev(`evalf(pasex,${W})`)) !== undefined };
      };
      /** The second estimate numericResult compares pasar (W) with: pasar2, at W+20. */
      const second = { expr: "pasar2", work: W2 };
      /** The exact integral as the area: pasar at W, pasar2 at W+20. */
      const useExact = (): typeof second => {
        ev(`pasar:=evalf(pasex,${W})`);
        ev(`Digits:=${W2}`);
        ev(`pasar2:=evalf(pasex,${W2})`);
        ev(`Digits:=${W}`);
        return second;
      };
      let check: typeof second | undefined;
      let method = "romberg";
      let info: InfoPart[] = [part("romberg")];
      let warn = false;
      // Step 4 only when gaussquad gave a number: without one there is nothing that says Romberg's value is wrong.
      const missed = !rom.startsWith("[") && !noNumber && gq !== undefined && !agrees();
      if (rom.startsWith("[") || noNumber || missed) {
        const why = part(noNumber ? "rombergNoValue" : missed ? "rombergDisagree" : "rombergNoConverge");
        const exact = exactInt();
        const refused = refusedBy(exact.text);
        // Giac's timeout stopped the divergence check: keep the value, as Home does, but say it is unverified.
        const unchecked = refused === "unchecked";
        if (refused === "integralDiverges") {
          return failed("no-root", only("integralDiverges"), "int", t0);
        } else if (exact.isNumber) {
          check = useExact();
          method = "int";
          info = [why, part("exactIntegral")];
          if (unchecked) {
            warn = true;
            info.push(part("divergenceUnfinished"));
          }
        } else if (gq !== undefined) {
          ev("pasar:=pasgq");
          method = "gaussquad";
          info = [why, part("gaussDouble")];
          warn = true;
          if (unchecked) info.push(part("divergenceUnfinished"));
        } else {
          // G839: no step gave a value (the exact integral cut by EXACT_INT_S, Romberg an interval, gaussquad none: 1/x^0.99
          // on 0..1). That proves no divergence: Home's integral road once, with Home's value and marks; its refusal
          // (converge.ts) is the only divergence said, anything else is "No value found".
          const typed = req.g === undefined ? `(${req.f})` : `(${req.f})-(${req.g})`;
          const [home] = homeLines(giac, [`int(${typed},${v},(${req.a}),(${req.b}))`] as const, h, W);
          if (realOf(home) === undefined) {
            const diverges = home.error === "integralDiverges";
            return failed("no-root", only(diverges ? "integralDiverges" : "noValue"), diverges ? "home" : "romberg", t0);
          }
          const marked = home.facts.warn !== undefined;
          return { ok: true, value: home, warn: marked, info: [why, part(marked ? "homeIntegralUnverified" : "homeIntegral")], method: "home", ms: performance.now() - t0 };
        }
      } else {
        // Step 5: Romberg converged and matches gaussquad to 10^-8; a second estimate confirms its other digits. Giac's
        // exact integral first: a kink on one of Romberg's nodes (abs(x-0.5) on 0..1) takes the split Romberg to its cap
        // (0.9 s), the closed form 30 ms. It stands only where it matches gaussquad as Romberg did (a wrong closed form).
        const exact = exactInt();
        // G909: no number from Giac's exact integral (a pole, 10^-12/x on 0..1): Romberg and gaussquad may both miss it
        // (their nodes never meet the pole and agree), so Home's refusal decides, as in the branch above.
        const refusal = exact.isNumber ? null : refusedBy(exact.text);
        if (refusal === "integralDiverges") return failed("no-root", only("integralDiverges"), "int", t0);
        if (exact.isNumber && agrees(`evalf(pasex,${W})`) && refusedBy(exact.text) === null) {
          check = useExact();
          method = "int";
          info = [part("romberg"), part("exactIntegral")];
        } else {
          const romberg = (lo: string, hi: string, d: number): string => `romberg(${integrand},${v},${lo},${hi},10^(-${d - 5}),${ROMBERG_STEPS})`;
          if (num(ev(`pasar1:=${romberg(A, B, W)}`)) !== undefined) ev("pasar:=pasar1");
          const C = `(${A}+(${B}-${A})*${AREA_SPLIT})`;
          ev(`Digits:=${W2}`);
          const split = num(ev(`pasar2:=${romberg(A, C, W2)}+${romberg(C, B, W2)}`)) !== undefined;
          ev(`Digits:=${W}`);
          if (split) check = second;
          else if (gq !== undefined) {
            ev("pasar2:=pasgqw");
            check = second;
          }
          info = [part(split ? "rombergParts" : "rombergAgainstGauss")];
        }
        if (refusal === "unchecked") {
          warn = true;
          info.push(part("divergenceUnfinished"));
        }
        if (!check) {
          warn = true;
          info.push(part("noSecondEstimate"));
        }
      }
      if (method !== "gaussquad") {
        const agree = agrees();
        if (!agree) warn = true;
        info.push(part(agree ? "matchesGauss" : "disagreesGauss"));
      }
      return { ok: true, value: numericResult(giac, "pasar", s.digits, W, 0, check), warn, info, method, ms: performance.now() - t0 };
    }
  }
}
