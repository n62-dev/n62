// SPDX-License-Identifier: GPL-3.0-or-later
// S17 (P19, H5): the canaries of "Workarounds in our code" (engine/giac/patches/README.md). One row per Giac behaviour
// our TypeScript works around: each asserts, on the raw engine (plain giac_eval, as `MODE=raw node tools/probes/engine.ts`),
// that Giac still does it. A row that fails has FLIPPED: the next pin fixed the behaviour, and the workaround the row
// names may go (G77 reads this list). The patches' canaries (tests/engine/patch-canary.ts, the pinned tarball) run too,
// so one command says which patches and which workarounds a pin makes dead.
//   GIAC_OUT=<abs dir> node tests/engine/canaries.mjs     # engine: $GIAC_MJS, else $GIAC_OUT/giac.mjs (nodeGiac.ts)
// Values a row compares with come from mpmath (tests/golden/.venv, 40 digits), written next to the row.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadNodeGiac } from "../../app/src/engine/nodeGiac.ts";

/** Significant digits of a printed float (`-6.3613403515334` → 14); 0 when `t` is no float. */
const sig = (t) => {
  const m = /^-?(\d*)\.(\d*)(?:e[+-]?\d+)?$/.exec(t.trim());
  return m ? (m[1] + m[2]).replace(/^0+/, "").length : 0;
};
const isError = (t) => t.startsWith("GIAC_ERROR");
/** Significant digits of the printed float `t` that agree with `want` (its relative error); 0 when `t` is no number. */
const rightDigits = (t, want) => {
  const x = Number(t.trim());
  return Number.isFinite(x) ? Math.max(0, -Math.log10(Math.abs(x - want) / Math.abs(want))) : 0;
};
/** The rows whose Giac behaviour is an error for some input; elsewhere an error (or an interrupt) is no proof. */
const EXPECTS_ERROR = new Set(["irem-rational", "int-singularities-family", "cdf-double"]);

// [canary, Giac's behaviour, Digits, inputs, the check on their outputs (true: Giac still does it)]
const ROWS = [
  ["atan-cut", "complex float atan beyond ±i takes the other side of its cut (mpmath atan(2i) = +1.5708+0.5493i; an exact 2*i is right since patch 0019)", 12,
    ["atan(2.0*i)"], ([a]) => /^-1\.5707963267\d*\+0\.5493061443\d*\*i$/.test(a)],
  ["int-singularities-family", "a definite integral whose antiderivative's singular points are a family in n_1 or undef is an error (right 0.485042229942, mpmath quad; its float bounds give the value)", 12,
    ["int(tan(1/x)/x^2,x,1,2)", "int(sec(1/x)^2/x^2,x,1,2)", "int(tan(1/x)/x^2,x,evalf(1),evalf(2))"],
    ([a, b, c]) => isError(a) && a.includes("Unable to handle singularities") && isError(b) && b.includes("Unable to handle singularities") && /^0\.48504222994/.test(c)],
  ["irem-rational", "irem is an error on a rational", 12,
    ["irem(15/2,2)"], ([a]) => isError(a)],
  ["median-lower", "median of an even list is the lower middle, as a float (right 2.5)", 12,
    ["median([1,2,3,4])"], ([a]) => a === "2.0"],
  ["percentile-unevaluated", "percentile stays unevaluated", 12,
    ["percentile([1,2,3,4],50)"], ([a]) => a === "percentile([1,2,3,4],50)"],
  ["icdf-double", "the inverse distribution functions return a double at any Digits (normald_icdf(10^-10): mpmath -6.361340902404…, Giac -6.3613403515334)", 30,
    ["normald_icdf(10^-10)", "student_icdf(3,0.01)", "chisquare_icdf(3,0.01)", "fisher_icdf(3,4,0.01)"],
    (outs) => outs.every((o) => sig(o) > 0 && sig(o) <= 15)],
  ["icdf-cut", "gammad_icdf cuts at 1E-13 to an exact 0 or +infinity (betad_icdf no longer cuts since patch 0091, G849, but is a double at any Digits), gives p itself at p = 1 (gamma's value is +infinity), and gamma's small start is not divided by the rate (mpmath 1.48851167297E-31)", 12,
    ["gammad_icdf(2,3,10^-13)", "gammad_icdf(2,3,1-10^-14)", "gammad_icdf(2,3,1)", "gammad_icdf(1/100,3,1/2)"],
    ([a, c, d, e]) => a === "0" && c === "+infinity" && d === "1" && /^4\.465535018\d*e-31$/.test(e)],
  // student_cdf(5,-100): mpmath 9.48000711231181369427354143638e-10 (source: oracle, 30 digits); evalf(UTPN(20)): mpmath
  // 2.75362411861E-89 (source: oracle); student_cdf(2.5,1): Giac refuses a nu that is no integer (ours computes it, G221)
  ["cdf-double", "student_cdf is a double at any Digits (student_cdf(5,-100) at 30: Giac 9.4800256533745e-10, mpmath 9.48000711231181369427354143638e-10), evalf(UTPN(20)) cancels to 0 (mpmath 2.75362411861E-89), and student_cdf(2.5,1) is an error", 30,
    ["student_cdf(5,-100)", "evalf(UTPN(20))", "student_cdf(2.5,1)"],
    ([a, b, c]) => sig(a) > 0 && sig(a) <= 15 && rightDigits(a, 9.48000711231181369427354143638e-10) < 10 && /^0\.0*$/.test(b) && isError(c)],
  ["erfc-as-1-erf", "erfc(u) is 1-erf(u), which cancels: evalf(erfc(10)) at Digits 30 is 0 (mpmath 2.0884875837625e-45), UTPN(10) prints with 1-erf, normald_cdf(0,1,-20) with erf(u)+1 (G220)", 30,
    ["evalf(erfc(10))", "UTPN(10)", "normald_cdf(0,1,-20)"], ([a, b, c]) => /^0\.0*$/.test(a) && b.includes("1-erf(") && c === "(erf(-10*sqrt(2))+1)/2"],
  ["gamma-pole-double", "evalf of Gamma at Digits 12 is a double of the argument, which has lost its distance to a pole (evalf(Gamma(-2+10^-10)) prints 4999429146.68; mpmath 5000000000.46139216764)", 12,
    ["evalf(Gamma(-2+10^-10))"], ([a]) => sig(a) > 0 && rightDigits(a, 5000000000.46139216764) < 6],
  ["sign-at-digits", "a sign is decided at Digits without a warning: sign(sin(10^50)) is 1 at Digits 12 (mpmath sin(10^50) = -0.78967…)", 12,
    ["sign(sin(10^50))"], ([a]) => a === "1"],
  ["tie-unproved", "simplify does not prove cos(pi/7)-cos(2*pi/7)+cos(3*pi/7) = 1/2", 12,
    ["simplify(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7))"], ([a]) => a === "4*cos(pi/7)^3-2*cos(pi/7)^2-2*cos(pi/7)+1"],
  ["divergent-number", "a number for what does not exist: int(1/x,x,-1,1) = 0 (principal value), sum(cos(k),k,1,inf) = -1/2 (Abel), limit(sin(x),x,inf) = bounded_function", 12,
    ["int(1/x,x,-1,1)", "evalf(sum(cos(k),k,1,inf))", "limit(sin(x),x,inf)"],
    ([a, b, c]) => a === "0" && b === "-0.5" && c.startsWith("bounded_function(")],
  ["round-double", "two-argument round works in a double whatever Digits is: round(10^17+1/3,2) = 1e+17 at Digits 30", 30,
    ["round(10^17+1/3,2)"], ([a]) => a === "1e+17"],
  ["no-mpfr-path", "functions without an MPFR path print a double where MPFR digits were asked (BesselJ at 40 digits)", 12,
    ["evalf(BesselJ(1,2),40)"], ([a]) => sig(a) > 0 && sig(a) <= 15],
  ["nonsquare-power", "^ and inv of a non-square matrix: [[5],[1]]^2 = 26 (v.v), inv([[5],[1]]) elementwise", 12,
    ["[[5],[1]]^2", "inv([[5],[1]])"], ([a, b]) => a === "26" && b === "[[1/5],[1]]"],
  ["vector-padding", "dot, cross, +, -, * and the pointwise operators pad or cut operands of different shape, and dot and cross take a matrix operand", 12,
    ["dot([1,2],[3,4,5])", "cross([1,2,3],[4,5])", "[1,2]*[3,4,5]", "[1,2]+[3,4,5]", "[1,2]-[3,4,5]", "[1,2].+[3,4,5]", "[1,2].*[3,4,5]", "[[1,2],[3,4]]+[[1,2,3],[4,5,6]]", "dot([[1,2],[3,4]],[1,2,3])", "[1,2,3]*[[1,2],[3,4]]"],
    ([a, b, c, d, e, f, g, h, k, m]) => a === "11" && b === "[-15,12,-3]" && c === "11" && d === "[4,6,5]" && e === "[-2,-2,-5]" && f === "[4,6,5]" && g === "[3,8]" && h === "[[2,4,3],[7,9,6]]" && k === "[7,10]" && m === "[7,10]"],
  ["list-plus-number", "a list plus a number is a polynomial: [1,4]+1 = poly1[1,5]", 12,
    ["[1,4]+1"], ([a]) => a === "poly1[1,5]"],
  ["list-as-arguments", "one list argument is the argument list: evalf(LambertW([1,2])) is W(1) on branch 2, hermite([1,2]) = hermite(1,2) = 4", 12,
    ["evalf(LambertW([1,2]))", "evalf(LambertW(1,2))", "hermite([1,2])"], ([a, b, c]) => a === b && a.includes("*i") && c === "4"],
  ["list-vector-ops", "a list squared or times a list is the dot product: [1,2]^2 = 5, [1,4]*[1,1] = 5", 12,
    ["[1,2]^2", "[1,4]*[1,1]"], ([a, b]) => a === "5" && b === "5"],
  ["extended-reals", "1/0 is infinity and a value through it is exact: 1/(1/0) = 0", 12,
    ["1/(1/0)"], ([a]) => a === "0"],
  ["underflow-zero", "a value past MPFR's exponent range evaluates to 0: evalf(exp(-10^30))", 30,
    ["evalf(exp(-10^30))"], ([a]) => /^0\.0*$/.test(a)],
  ["negative-zero-print", "a negative zero MPFR float prints as 0.-000…", 40,
    ["evalf(-0.0)"], ([a]) => a.startsWith("0.-0")],
  ["decimal-is-double", "a typed decimal is a binary double: 1-0.9-0.1 is not 0", 12,
    ["1-0.9-0.1"], ([a]) => a === "1.7763568394e-15"],
  ["rootof-307", "a rootof is evaluated to at most 307 digits (alg_ext.cc select_root), so R^3-3R+1 for a root R of x^3-3x+1, exactly 0 (normal proves it), is the same 1.0E-303 at 320 and 600 digits, and another value at 306 (the last level computed as asked)", 12,
    ["evalf((rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54)^3-3*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54+1,320)", "evalf((rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54)^3-3*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54+1,600)", "normal((rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54)^3-3*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54+1)", "evalf((rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54)^3-3*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]])/54+1,306)"],
    ([a, b, c, d]) => sig(a) > 0 && a.slice(0, 40) === b.slice(0, 40) && c === "0" && d.slice(0, 40) !== a.slice(0, 40)],
  ["stored-cases", "reading a name does not decide a stored piecewise whose == test now has a value (level 1); eval of it does", 12,
    ["pascs:=piecewise(pascw==2,5,pascw!=2,pascw)", "pascw:=2", "pascs", "eval(pascs)"], ([, , c, d]) => c.startsWith("piecewise(") && d === "5"],
];

// G322, G325, G340, G353 (P19): answers our patched build must give, on the raw engine. Not workaround rows: each fails on a build without
// its patch (a stock pin, or a build that lost it), never when upstream fixes the cause (patch-canary.ts says that).
// [patch, what it fixes, [Digits, input, the output our build gives]…]
const PATCHED = [
  ["0043-solve-ckrange-imag-noise.patch", "solve keeps the real root of a cubic with one irrational real root at Digits > 14 (stock giac_2.1.0-1: [] for x^3-2*x-5 at 60, for x^3-x-1 at 40; mpmath 2.0945514815, 1.3247179572), and only that root when two roots are close (G364: three for x^3-3*x+2+10^-22 at Digits 12, whose pair is 1 +- 5.7735E-12*i)",
    [[60, "size(solve(x^3-2*x-5=0,x))", "1"], [40, "size(solve(x^3-x-1=0,x))", "1"], [12, "size(solve(x^3-3*x+2+10^-22=0,x))", "1"]]],
  ["0044-sqrt-complex-real-part-normal.patch", "asin of a non-real argument whose imaginary part is small beside its real part is the principal value at Digits 40 (a build without the patch makes its exact text with another root, whose imaginary part is 12.86 or, for -10^45, 81; mpmath asin(sqrt(-2)-10^35) = -1.5707963268+81.2836254354*i, asin(sqrt(-2)-10^45) = -1.5707963268+104.309476365*i)",
    [[40, "round(im(evalf(asin(sqrt(-2)-10^35),100)))", "81"], [40, "round(im(evalf(asin(sqrt(-2)-10^45),100)))", "104"]]],
  ["0045-algnum-convert-nested-rootof.patch", "normal and simplify of a square root over a field Giac writes as a rootof keep the root's argument (a build without the patch gives the root of the field's generator, 0.00732; mpmath sqrt(1+sqrt(1+2^(1/3))) = 1.58218310546)",
    [[12, "round(evalf(normal(sqrt(1+sqrt(1+2^(1/3)))))*10^6)", "1582183"], [12, "round(evalf(simplify(sqrt(1+sqrt(1+2^(1/3)))))*10^6)", "1582183"]]],
  ["0049-stddev-float-two-pass.patch", "variance, stddev and stddevp of a float list of equal values are exactly 0 (a build without the patch sums x^2 in one pass: variance([1.1,1.1,1.1]) = -7.1054273576e-15 at Digits 12, stddevp([0.7,0.7,0.7]) = 1.03238273118e-07)",
    [[12, "variance([1.1,1.1,1.1])", "0.0"], [12, "stddevp([0.7,0.7,0.7])", "0.0"]]],  ["0084-lambertw-branch-point.patch", "LambertW near -1/e keeps the digits of W+1 (a build without the patch gives -1 at every Digits: W+1 = 0; mpmath lambertw(-1/e+1e-20)+1 = 2.33164398141591e-10)",
    [[40, "round((evalf(LambertW(-exp(-1)+10^-20),40)+1)*10^20)", "23316439814"], [40, "round((evalf(LambertW(-exp(-1)+10^-20,-1),40)+1)*10^20)", "-23316439818"]]],
  ["0093-sqrt-inv-power-negative.patch", "the square root of 1/b^3 for a negative constant b is the principal value, imaginary part > 0 (a build without the patch takes 1/sqrt(b^3), the conjugate: -1.257*i for b = pi-4; mpmath sqrt(1/(pi-4)^3) = +1.25736064047*i)",
    [[30, "sign(im(evalf(sqrt(1/(pi-4)^3),30)))", "1"]]],
  ["0094-sign-negative-exponent-root.patch", "the sign of a negative-exponent root of a negative constant is that of the principal power (a build without the patch takes the base's fastsign: sign((sqrt(pi-4))^-1) = 1, sign(1/sqrt(pi-4)) = i; the principal value -i/sqrt(4-pi) has sign -i)",
    [[12, "sign((sqrt(pi-4))^-1)", "-i"], [12, "sign(1/sqrt(pi-4))", "-i"]]],
  ["0095-conj-constant-non-real.patch", "conj of a constant non-real only by its value is its conjugate (a build without the patch gives conj(sqrt(pi-4)) = sqrt(pi-4), +0.9265*i; mpmath conj(sqrt(pi-4)) = -0.926502750352*i)",
    [[12, "conj(sqrt(pi-4))", "-i*sqrt(-pi+4)"], [12, "round(im(evalf(conj(sqrt(pi-4))))*10^6)", "-926503"]]],
  ["0096-sqrt-inv-exp-negative-cut.patch", "the square root of 1/exp(a), and of k*exp(a) (k > 0), and the ln of k*exp(a), for a constant negative real exp(a) are the principal values at every Digits, imaginary part > 0 (a build without the patch evaluates the kept power or ln and takes the side of exp(a)'s rounding noise: -0.1387*i for sqrt(1/exp(a)), a = 3*acosh(-2), at Digits 12, -10.196*i for sqrt(2*exp(a)), -pi*i for ln(2*exp(a)); mpmath i*(2+sqrt(3))^(-3/2) = +0.138700708242*i, i*sqrt(2*(2+sqrt(3))^3) = +10.1961524227*i, ln(2*(2+sqrt(3))^3)+i*pi)",
    [[12, "round(im(evalf(sqrt(1/exp(3*acosh(-2)))))*10^6)", "138701"], [30, "round(im(evalf(sqrt(1/exp(3*acosh(-2)))))*10^6)", "138701"], [12, "round(im(evalf(sqrt(1/exp(3*acosh(-2))^3)))*10^6)", "2668"],
      [12, "round(im(evalf(sqrt(2*exp(3*acosh(-2)))))*10^6)", "10196152"], [30, "round(im(evalf(sqrt(2*exp(3*acosh(-2)))))*10^6)", "10196152"],
      [12, "round(im(evalf(ln(2*exp(3*acosh(-2)))))*10^6)", "3141593"]]],
  ["0097-normal-root-of-negative.patch", "normal keeps a cube root of a negative algebraic radicand, whose evalf is the principal value (a build without the patch writes i times the real root of its negation: a rootof worth 1.122462*i for normal((i*sqrt(-2))^(1/3)), mpmath 0.561231024155+0.972080648620*i)",
    [[12, "normal((i*sqrt(-2))^(1/3))", "(-sqrt(2))^(1/3)"], [12, "round(re(evalf(subst(normal(x*(1-sqrt(2))^(1/3)),x=1)))*10^6)", "372716"]]],
  ["0098-tsimplify-root-branch.patch", "tsimplify keeps a square root's branch (a build without the patch writes sqrt(sin(x)-2) as sqrt(...)/(2*exp(i/2*x)): -1.076350*i at x = 1; mpmath sqrt(sin(1)-2) = +1.076349857245*i)",
    [[12, "tsimplify(sqrt(sin(x)-2))", "sqrt(sin(x)-2)"], [12, "round(im(evalf(subst(tsimplify(sqrt(sin(x)-2)),x=1)))*10^6)", "1076350"], [12, "round(im(evalf(subst(tsimplify(sqrt(cos(x)-2)),x=1)))*10^6)", "1208179"]]],
  ["0098-tsimplify-root-branch.patch", "tsimplify keeps a ln of such an argument (a build without G872f1 takes exp(i*x) out of it: ln(sin(x)-2) at x = 1 was 0.147151-3.141593*i; mpmath ln(sin(1)-2) = 0.147151110060+3.141592653590*i)",
    [[12, "tsimplify(ln(sin(x)-2))", "ln(sin(x)-2)"], [12, "round(im(evalf(subst(tsimplify(ln(sin(x)-2)),x=1)))*10^6)", "3141593"], [12, "round(im(evalf(subst(tsimplify(log10(sin(x)-2)),x=1)))*10^6)", "1364376"]]],
  ["0104-gamma-near-pole-mpfr.patch", "Gamma of a negative float that is no integer is MPFR's at the precision asked (a build without the patch leaves evalf(Gamma(-2+10^-10),30) unevaluated; mpmath 5000000000.46139216764, Gamma(-5/2+10^-10) rounds with -945309)",
    [[30, "round(evalf(Gamma(-2+10^-10),30))", "5000000000"], [30, "round(evalf(Gamma(-5/2+10^-10),30)*10^6)", "-945309"]]],
  ["0105-si-tiny.patch", "Si of a float within 1e-12 of 0 is not the argument (a build without the patch returns Si(10^-13) = 10^-13 at any Digits; mpmath si(10^-13) = 10^-13 - 5.5556E-41)",
    [[40, "round((evalf(Si(10^-13),40)-10^-13)*10^42)", "-56"]]],
  ["0106-eq-constants-root-of-negative.patch", "a==b of two equal constants is not false, and simplify relates sqrt(a) and sqrt(-a) by the sign of a (a build without the patch: sqrt(pi-4)==sqrt(4-pi)*i is false, simplify(sqrt(pi-4)/sqrt(4-pi)) = -i; mpmath i)",
    [[12, "sqrt(pi-4)==sqrt(4-pi)*i", "true"], [12, "simplify(sqrt(pi-4)/sqrt(4-pi))", "i"], [40, "simplify(sqrt(exp(1)-3)-i*sqrt(3-exp(1)))", "0"]]],
  ["0107-sqrt-quotient-negative-constant.patch", "normal joins two square roots of opposite constants with the right sign (a build without the patch gives -i for sqrt(e-3)/sqrt(3-e), i; mpmath 1j)",
    [[12, "normal(sqrt(e-3)/sqrt(3-e))", "i"], [12, "normal(sqrt(pi-e)/sqrt(e-pi))", "-i"], [12, "normal(sqrt(e-3)*sqrt(3-e))", "(-i)*exp(1)+3*i"]]],
  ["0109-asinh-huge-no-square.patch", "asinh of a huge real keeps its ln 2, at MPFR precision and in doubles (a build without the patch: asinh(10^(2*10^8)) as a float is ln x, short by 0.693147, and asinh(1.5e200) at Digits 12 is infinity)",
    [[30, "round((evalf(asinh(evalf(10,30)^(2*10^8)),30)-evalf(2*10^8*ln(10),30))*10^6)", "693147"], [30, "round((evalf(asinh(-evalf(10,30)^(2*10^8)),30)+evalf(2*10^8*ln(10),30))*10^6)", "-693147"],
      [12, "round(asinh(1.5e200)*10^6)", "461615631"], [12, "round(asinh(-1.5e200)*10^6)", "-461615631"], [12, "round(acosh(1.5e200)*10^6)", "461615631"]]],
];

const { giac } = await loadNodeGiac();
const flipped = [];
for (const [id, says, digits, inputs, holds] of ROWS) {
  giac.eval(`Digits:=${digits}`);
  const outs = inputs.map((s) => giac.eval(s).trim());
  // An error (or an interrupt) is no proof that Giac still does it, except in a row that expects one (its check reads it).
  const errs = !EXPECTS_ERROR.has(id) && outs.some(isError);
  if (errs || !holds(outs)) {
    const probe = `MODE=raw node tools/probes/engine.ts 'Digits:=${digits}' ${inputs.map((s) => `'${s}'`).join(" ")}`;
    flipped.push(`${id}: ${says}\n      now: ${outs.join(" | ")}\n      probe: ${probe}`);
  }
}
const lost = [];
for (const [patch, fixes, checks] of PATCHED) {
  const outs = checks.map(([d, input]) => (giac.eval(`Digits:=${d}`), giac.eval(input).trim()));
  if (checks.some(([, , want], k) => outs[k] !== want)) {
    lost.push(`${patch}: ${fixes}\n      now: ${checks.map(([d, input], k) => `Digits ${d} ${input} = ${outs[k]}`).join(" | ")}`);
  }
}
giac.eval("Digits:=12");

const patches = spawnSync(process.execPath, [fileURLToPath(new URL("./patch-canary.ts", import.meta.url))], { encoding: "utf8", timeout: 120000 });
const patchLine = `${patches.stdout}${patches.stderr}`.trim();

console.log(patchLine);
if (flipped.length) {
  console.log(`FLIPPED ${flipped.length} of ${ROWS.length} workaround canaries (Giac no longer does it; the README row's workaround may go):\n  ${flipped.join("\n  ")}`);
}
if (lost.length) console.log(`LOST ${lost.length} of ${PATCHED.length} patched canaries (this build does not have the patch's answer):\n  ${lost.join("\n  ")}`);
if (flipped.length || lost.length || patches.status !== 0) process.exit(1);
console.log(`PASS canaries: ${ROWS.length} workaround rows, Giac still does each; ${PATCHED.length} patched rows hold`);
