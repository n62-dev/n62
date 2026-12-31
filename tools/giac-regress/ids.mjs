// SPDX-License-Identifier: GPL-3.0-or-later
// G374: the id registers of the regression export (export.mjs), apart so the exporter stays under 800 lines: which golden cases
// Giac fails on the pin (KNOWN_RULES, KNOWN_IDS, knownReason), which pass only on our patched build (PATCHED_IDS) and which are
// left out because their evalf at Digits 40 cancels (CANCELS_IDS). export.mjs imports and re-exports them.
import { readdirSync } from "node:fs";

// Cases Giac gets wrong today, found by running n62-check.cas on the pin (giac_2.1.0-1). The first rule that matches an
// id gives the line in the known file its reason: the workaround register row (engine/giac/patches/README.md) and the
// backlog package. A rule that matches a case Giac gets right is reported by the run (a known line that passes); a failing case no rule
// matches stays in the check file, and the run reports it. Only the ids of KNOWN_IDS are known lines.
export const KNOWN_RULES = [
  [/^g870-keep-csolve-quintic-root[34]-40/, "proot gives the complex pair to about 37 digits at Digits 50, on stock too; the app shows 12 confirmed digits"],
  [/^g870-solve-x5-1e40x\+1-middle-/, "realroot isolates to an absolute width, 10^-(Digits+3): a root of 10^-40 has 3 right digits at Digits 40 (the app shows it with ⚠0)"],
  [/^(g47-)?(prec-g44f?\d?-)?(prec-2-)?(normald|student|chisquare|fisher)_icdf|^prec-g44f?\d?-(normald|student|chisquare|fisher)_icdf|^g47-normald_icdf/, "register row icdf-double (G44): the inverse distribution functions return a double at any Digits (or +infinity far in a tail)"],
  [/^prec-g44f1-(evalf-)?erf-|^prec-g44f1-(evalf-)?erfc|^prec-3-UTPN/, "register row erfc-as-1-erf (G44f1): erfc is 1-erf and cancels, a small erf argument returns the argument"],
  [/^g220-normald?-cdf-/, "register row erfc-as-1-erf (G220): Giac prints normald_cdf as (erf(u)+1)/2, whose sum cancels in the lower tail at Digits 40"],
  [/^g221-(student|studentd|chi|chisquared)-|^g848-keep-chisquare-cdf-/, "register row cdf-double (G221): the forward student_cdf and chisquare_cdf are a double at any Digits, a far tail wrong from the 6th digit; a degree of freedom that is no integer is refused"],
  [/^g221-evalf-/, "register row cdf-double (G221): evalf of normald_cdf, normal_cdf and UTPN cancels as the erf form does: 0 in the far tail at Digits 40"],
  [/^g835-/, "register row icdf-cut (G835): gammad_icdf and betad_icdf cut at 1E-13 to 0, 1 or +infinity, are a double at any Digits, and gamma's small start is not divided by the rate"],
  [/^g847-icdf-gammad-/, "register row icdf-cut (G835, G847): icdf(gammad(a,b),p) is Giac's gammad_icdf, cut at 1E-13 to 0"],
  [/^g847-icdf-normald-/, "register row icdf-double (G44, G847): icdf(normald(0,1),p) is Giac's normald_icdf, a double at any Digits (a different number on each call below 1E-16)"],
  [/^g220-normal-icdf-/, "register row icdf-double (G44, G220): normal_icdf is normald_icdf under another name, a double at any Digits"],
  [/sin1e(50|60|70|100)|sin-1e100|^prec-G23/, "register row sign-at-digits (G38, G57): sin of 10^k at Digits 40 has too few digits of the argument reduction, so floor, trunc, sign and arg of it are wrong"],
  [/Bessel|Airy|besselj/, "register row no-mpfr-path (G4, G50): no MPFR path, an error at Digits above 14"],
  [/^prec-4-romberg/, "register row no-mpfr-path (G4, G50): romberg works in a double, 30 digits asked"],
  [/^g184-sum-harmonic-1e6$/, "register row no-mpfr-path (G4, G50): Giac's Psi has no MPFR path, so Psi(1000001)+euler_gamma (its closed form of the sum) stays unevaluated at Digits 40; Home shows its double with ⚠ (G184)"],
  [/^g622-rank-approx-near-singular-1e-39$/, "register row sign-at-digits (G38, G622): patch 0068 takes an MPFR sum within 2^(12-prec) of its larger term for 0, so the rank of a matrix whose determinant is 10^-39 is 1 at Digits 40; Home decides rank again at P + 20 and P + 40 (2)"],
  [/^g140f2-negbinomial_cdf-/, "G140f1: Giac's incomplete Beta (negbinomial_cdf off the integers) is a double at Digits 40; Home shows it as an unaudited double with rule 3's count"],
  [/^g926-(keep-)?(re-|sqrt-)?atan-/, "register row atan-cut (G926): raw Giac evalfs atan(acos(pi)) on the other side of the cut (real part -pi/2); the app reads it through pasatan"],
];
// The ids Giac fails on the pin (run.mjs: every line of the known file fails).
export const KNOWN_IDS = new Set([
  ...["re-atan-acos-pi", "sqrt-atan-acos-pi", "sqrt-atan-acosh-inv-pi"].flatMap((k) => [`g926-${k}-12`, `g926-${k}-30`]), "g926-keep-atan-acos-pi",
  "g870-keep-csolve-quintic-root3-40",
  "g870-keep-csolve-quintic-root4-40",
  "g870-solve-x5-1e40x+1-middle-12",
  "g870-solve-x5-1e40x+1-middle-20",
  "g622-rank-approx-near-singular-1e-39",
  "g220-normald-cdf-neg20-12",
  "g220-normald-cdf-neg40-12",
  "g220-normal-cdf-neg20-12",
  "g220-normald-cdf-neg8-30",
  "g220-normald-cdf-neg20-30",
  "g220-normald-cdf-neg40-30",
  "g220-normal-cdf-neg20-30",
  "g220-normald-cdf-8-9-30",
  "g220-normal-icdf-0.975-30",
  "g221-student-5-neg100-12",
  "g221-student-5-neg100-30",
  "g221-student-30-neg8-12",
  "g221-student-30-neg8-30",
  "g848-keep-chisquare-cdf-4-1e-12-12", // G848's controls: Home's chisquare_cdf is ours (pascdf), raw Giac's 1-UTPC a double
  "g848-keep-chisquare-cdf-4-1e-12-30",
  "g221-student-2.5-1-12",
  "g221-student-2.5-1-30",
  "g221-studentd-5-neg100-12",
  "g221-studentd-5-neg100-30",
  "g221-chi-3-2-30",
  "g221-chi-10-0.01-12",
  "g221-chi-10-0.01-30",
  "g221-chi-3-1e-6-12",
  "g221-chi-3-1e-6-30",
  "g221-chi-3-1-2-30",
  "g221-chisquared-10-0.01-12",
  "g221-chisquared-10-0.01-30",
  "g221-evalf-normald-neg20-12",
  "g221-evalf-normald-neg20-30",
  "g221-evalf-UTPN-20-12",
  "g221-evalf-UTPN-20-30",
  "g221-evalf-normald-neg8-30",
  "g221-evalf-normald-8-9-30",
  "g221-evalf-normal-neg20-12",
  "g221-evalf-normal-neg20-30",
  "g221-evalf-normald-mu-sigma-12",
  "g221-evalf-normald-mu-sigma-30",
  "g38-floor-sin1e60",
  "prec-2-normald_icdf-value",
  "prec-g44-normald_icdf-0.025-30",
  "prec-g44-normald_icdf-1e-10-30",
  "prec-g44-normald_icdf-1-1e-12-12",
  "prec-g44-normald_icdf-1-1e-12-30",
  "prec-g44-student_icdf-5-0.975-30",
  "prec-g44-chisquare_icdf-3-0.95-30",
  "prec-g44-fisher_icdf-2-5-0.99-30",
  "prec-g44-normald_icdf-median-1e-30",
  "prec-g44-student_icdf-median-1e-30",
  "prec-g44-normald_icdf-1e-300",
  "prec-g44-chisquare_icdf-3-1e-30",
  "prec-g44-fisher_icdf-3-4-1e-20",
  "prec-g44f1-erf-1e-12-12",
  "prec-g44f1-erf-1e-12-30",
  "prec-g44f1-erfc10-12",
  "prec-g44f1-erfc10-30",
  "prec-g44f1-evalf-erf-1e-12-12",
  "prec-g44f1-evalf-erf-1e-12-30",
  "prec-g44f1-evalf-erfc10-12",
  "prec-g44f1-evalf-erfc10-30",
  "prec-g44f1-fisher_icdf-3-4-1-1e-20-12",
  "prec-g44f1-fisher_icdf-3-4-1-1e-20-30",
  "prec-g44f2-chisquare_icdf-3-1-1e-30-12",
  "prec-g44f2-chisquare_icdf-3-1-1e-30-30",
  "prec-3-UTPN-30",
  "prec-4-romberg-30",
  "prec-5-BesselJ(1,2)-12",
  "prec-5-Airy_Ai(1)-12",
  "prec-5-BesselJ(0,100)-12",
  "g172-keep-besselj",
  "prec-G23-sin-1e100",
  "g71-trunc-sin1e70",
  "g71-heaviside-sin1e70",
  // G156: decided at the raised P in Home; raw Giac at Digits 40 takes the wrong sign of sin(10^100), sin(10^70)
  "g38-floor-sin1e100",
  "prec-g38-30-floor-sin1e100",
  "g156-abs-sin1e100",
  "g156-30-abs-sin1e100",
  "g156-sqrt-sq-sin1e100",
  "g156-sqrt-sq-sin1e70",
  "g156-sqrt-inv-sq-sin1e100",
  "g71-round-besselj-1e12",
  "g71-floor-besselj-1e12",
  "g71-round-besselj",
  "g71-sign-besselj-half",
  "g71-max-besselj",
  "g71-census-arg-sin1e70",
  "g71-census-norm-sin1e70",
  "g71-census-normalize-sin1e70",
  "g71-census-tri-sin1e70",
  // G360: the other spellings of the decision functions (Home decides them twice since G360; raw Giac at Digits 40 decides once)
  ...["ceiling", "CEILING", "FLOOR", "ROUND", "TRUNCATE", "IP", "FP", "ABS", "SIGN", "MAX", "MIN", "l2norm", "unitV", "ARG", "keep-ceil", "PIECEWISE", "IFTE", "sialorssinon"].map((k) => `g360-${k}-sin1e70`),
  "g360-LN-sin1e70-squared",
  "g140f2-negbinomial_cdf-2.5-30",
  "g184-sum-harmonic-1e6",
  // G849: the g835-betad_icdf-* rows pass since patch 0091 (PATCHED_IDS)
  ...["13", "20"].flatMap((k) => [`g835-gammad_icdf-2-3-1e-${k}-12`, `g835-gammad_icdf-2-3-1e-${k}-30`]),
  ...["14", "15"].flatMap((k) => [`g835-gammad_icdf-2-3-1-1e-${k}-12`, `g835-gammad_icdf-2-3-1-1e-${k}-30`]),
  "g835-gammad_icdf-0.01-3-0.5",
  "g835-gammad_icdf-times-1e7",
  ...["gammad-1e-13", "normald-1e-20"].flatMap((k) => [`g847-icdf-${k}-12`, `g847-icdf-${k}-30`]),
]);
// The ids that pass on our patched build and fail on stock giac_2.1.0-1 (found by matching the cases the tests and canaries of patches
// 0003 and 0005 name (tanh-test.ts, mpfr-pi-test.ts, patch-canary.ts) and the ids of G75 and G60, G128's g128-* of patch 0005; G111's g111-* of patch 0007; G113's g113-* of patch 0009 (g113-poisson_cdf-2.5 passes on stock, a guard in the check file); G113f1's ties of patch 0010; G115's g115-* of patch 0011; G118's g118-* of patch 0012; G121's g116-* and g121-* and G125's g125-* of patch 0013; G122's g122-* of patch 0014; G126's g126-* and g116-acos-neg-1e20-half-12 of patch 0015; G127's g127-* of patch 0016; G132's g132-* of patch 0018; G129's g129-* (known lines until then), prec-g50-atan(2i) and G135's g135-home-arg-atan-2i of patch 0019; G133's g133-* at 30 digits but g133-acos-tiny-i-30 and g133-acos-tiny-complex-30, and g133-sqrt-evalf-neg1-tiny-neg-i-12, and G142's two g142-* lines, of patch 0020 (the g133-asinh-* lines rest on asinh's exact path, which the patch keeps unevaluated) (the others pass on stock: pc()'s tolerance is the sum of both parts', so a wrong imaginary part of 1E-20 next to a real part of 0.5 passes; they stay in the check file as guards) G134's seven g134-* lines and g133-acosh-half-tiny-i-30 of patches 0021 and 0022 (each fails on a build with 0001–0020 and passes with them); G149's seven g149-* lines (not g149-keep-*), the four g59-*/g59f1-* power lines and G160's five g160-* lines (not g160-keep-*) of patch 0025; G151's seven g151-cbrt-asinh-* lines of patch 0026; G153's three g153-* lines of patch 0027; G157's four lines (g157-subst-trunc-x-neg-1.3, g157-trunc-neg-27/20-1, g157-trunc-neg-complex, g71-trunc-neg-2.567-1) of patch 0028; G152's three g152-acosh-cosh-* lines of patch 0030; G176's g157f1-limit-trunc-neg1-right of patch 0035 and g176-limit-trunc-neg1-left, g176-limit-trunc-neg-half of patch 0028; G181's five g181-* lines of patch 0036 and g181-atanh-1e-1000-12 of patch 0027, G188's three g188-int-* lines of patch 0037 (⚠ int cases, admitted for Giac's evalf of the integral); G325's seven g325-asin-*/g325-acos-* lines of patch 0044 (the 30-digit one is a step row; the g325-keep-* lines are guards in the check file); G340's seventeen g340-normal-*/g340-simplify-* Home lines of patch 0045; G226's eleven g226-shift-* lines of patch 0046 (the g226-keep-* lines pass on stock and stay in the check file; the three refusals are not exported); G331's g331-evalf-simplify-sqrt-ln-nested-root-30 and g331-evalf-simplify-asinh-cbrt2-pow-pi-30 Home lines of patch 0047 (stock overflows the stack or loops on them; patch 0047 also has written lines in build()) (the g129 guards pass on stock and stay in the check file; G131's patch 0017 has a written line in build(), its cases are refusals; so has G140's patch 0024, whose cases are Home's double fallback at Digits 14). Each id was run on the stock build (engine/giac/_out/release) and fails there; ln(-pi)-30 passes on stock at these Digits, so it stays in the check file; the g60-f5 and g78-novalue lines seemed to pass on stock until G118 (their difference is an MPFR NaN, printed undef, that pc() took for a pass). g58-acos-5!^(2.5+5!)-30 has budgetMs, so it is left out as a time guard): [id, the patch file the line rests on]. They go to n62-patched.cas, not to the check file.
export const PATCHED_IDS = new Map([
  ["prec-g50-tanh(i)-12", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(i)-30", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(i/2)-12", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(i/2)-30", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-evalf-tanh(i)", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-evalf-tanh-list", "0003-complex-tanh-mpfr.patch"],
  ["g75-tanh(i)-50", "0003-complex-tanh-mpfr.patch"],
  ["g75-tanh(1+i)-12", "0003-complex-tanh-mpfr.patch"],
  ["g75-tanh(1+i)-30", "0003-complex-tanh-mpfr.patch"],
  ["g75-tanh(1+i)-50", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(1/2+i/3)-12", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(1/2+i/3)-30", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(-2-3i)-12", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-tanh(-2-3i)-30", "0003-complex-tanh-mpfr.patch"],
  ["prec-g50-evalf-acos-list-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f4-log10-asinh-asin-e-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f6-sqrt-asinh-cos10-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f6-sqrt-asinh-log10-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-acosh(-pi)-12", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-acosh(-pi)-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["prec-g50-acos(1+i)-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["prec-g50-acos(3-i/2)-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["prec-g50-acos(-1+i)-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g59f1-neg-base-imag-power-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g59f1-neg-base-asin-power-30", "0005-mpfr-pi-and-real-domains.patch"],
  // G118: stock asin and acos of an MPFR real outside [-1,1] are NaN (undef), which pc() passed before it refused undef
  ["g60-f5-cosh-acos-pi-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f5-asin-sinh-pi-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f5-asin-12-acos-pi-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f5-acos-sin1-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g60-f5-sinh-asin-pi-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g78-novalue-asin-acos", "0005-mpfr-pi-and-real-domains.patch"],
  ["g78-novalue-exp-cosh-asin", "0005-mpfr-pi-and-real-domains.patch"],
  ["g78-novalue-asin-pow", "0005-mpfr-pi-and-real-domains.patch"],
  ["g118-abs-acos-pi-4-30", "0005-mpfr-pi-and-real-domains.patch"],
  // G128 (F61): acosh of a real below 1 (stock: the conjugate below -1, or a double pi/3 term at any Digits); the guards
  // g128-acosh-neg-half-12, g128-acosh-half-30, g128-acosh-neg2-30, g128-acosh-neg10-30 and the complex g128-* pass on stock and stay in the check file
  ["g128-acosh-neg-half-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g128-acosh-neg-half-dec-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g128-acosh-neg-sqrt2-12", "0005-mpfr-pi-and-real-domains.patch"],
  ["g128-acosh-neg-sqrt2-30", "0005-mpfr-pi-and-real-domains.patch"],
  ["g128-acosh-neg3.5-dec-30", "0005-mpfr-pi-and-real-domains.patch"],
  // G111: home.yaml's densities and cdfs outside their support (stock giac_2.1.0-1 gives the formula's value)
  ["g111-exponential", "0007-densities-outside-support.patch"],
  ["g111-exponential-cdf", "0007-densities-outside-support.patch"],
  ["g111-chisquare", "0007-densities-outside-support.patch"],
  ["g111-exponential-cdf-2bounds-below", "0007-densities-outside-support.patch"],
  ["g111-chisquare-3", "0007-densities-outside-support.patch"],
  ["g111-betad-below", "0007-densities-outside-support.patch"],
  ["g111-betad-above", "0007-densities-outside-support.patch"],
  ["g111-gammad", "0007-densities-outside-support.patch"],
  ["g111-gammad-cdf", "0007-densities-outside-support.patch"],
  ["g111-weibull", "0007-densities-outside-support.patch"],
  ["g111-weibull-theta", "0007-densities-outside-support.patch"],
  ["g111-weibull-cdf", "0007-densities-outside-support.patch"],
  ["g111-uniform-below", "0007-densities-outside-support.patch"],
  ["g111-uniform-above", "0007-densities-outside-support.patch"],
  ["g111-uniform-cdf-below", "0007-densities-outside-support.patch"],
  ["g111-negbinomial", "0007-densities-outside-support.patch"],
  ["g111-negbinomial-cdf", "0007-densities-outside-support.patch"],
  ["g111-exponential-cdf-2bounds", "0007-densities-outside-support.patch"],
  ["g111-weibull-cdf-2bounds", "0007-densities-outside-support.patch"],
  ["g111-uniform-cdf-above", "0007-densities-outside-support.patch"],
  ["g111-uniform-cdf-2bounds", "0007-densities-outside-support.patch"],
  ["g111-negbinomial-cdf-2bounds", "0007-densities-outside-support.patch"],
  ["g111-weibull-list", "0007-densities-outside-support.patch"],
  ["g111-gammad-list", "0007-densities-outside-support.patch"],
  ["g111-betad-list", "0007-densities-outside-support.patch"],
  ["g111-uniform-cdf-list", "0007-densities-outside-support.patch"],
  ["g111-exponential-cdf-list", "0007-densities-outside-support.patch"],
  // G113: precision.yaml's pmfs off the integers, cdfs at the floor, negbinomial_icdf of an exact probability (stock: the formula, 0)
  ["g113-poisson-1.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric-1.5", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial-1.5", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial-2.5", "0009-pmf-integer-support.patch"],
  ["g113-poisson-neg0.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric-neg0.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric-0", "0009-pmf-integer-support.patch"],
  ["g113-geometric_cdf-1.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric_cdf-2.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric_cdf-neg0.5", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_cdf-1.5", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_cdf-2.5", "0009-pmf-integer-support.patch"],
  ["g113-poisson_cdf-neg0.5", "0009-pmf-integer-support.patch"],
  ["g113-poisson_cdf-2bounds-1.5", "0009-pmf-integer-support.patch"],
  ["g113-geometric_cdf-2bounds-1.5", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_cdf-2bounds", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_cdf-2bounds-frac", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_icdf-exact", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_icdf-decimal", "0009-pmf-integer-support.patch"],
  ["g113-negbinomial_icdf-0.7", "0009-pmf-integer-support.patch"],
  // G113f1: negbinomial_icdf at an exact tie (patch 0009: one step high). g113f1-negbinomial_icdf-tie-0 passes on stock by accident (stock reads the
  // double field of the exact 1/27 as 0, and t <= 0 gives 0): it stays in the check file
  ["g113f1-negbinomial_icdf-tie-1", "0010-negbinomial-icdf-exact.patch"],
  ["g113f1-negbinomial_icdf-tie-2", "0010-negbinomial-icdf-exact.patch"],
  // stock gives 0 for this non-tie too (G118 run on engine/giac/_out/release: it reads the double field of the exact 11/81, patch 0009's cause)
  ["g113f1-negbinomial_icdf-between", "0009-pmf-integer-support.patch"],
  // G115: atan of an argument near 1 (stock: pi/4); the guard g115-atan-2-sqrt3-30 passes on stock and stays in the check file
  ["g115-atan-cos-pi/1e5-12", "0011-atan-pi12-exact-check.patch"],
  ["g115-atan-cos-pi/1e5-30", "0011-atan-pi12-exact-check.patch"],
  ["g115-atan-cos-pi/1e8-30", "0011-atan-pi12-exact-check.patch"],
  ["g115-atan-sin-pi/2-pi/1e5-30", "0011-atan-pi12-exact-check.patch"],
  ["g115-atan-1-1e-9-30", "0011-atan-pi12-exact-check.patch"],
  ["g115-atan-1+1e-10-30", "0011-atan-pi12-exact-check.patch"],
  // G118: abs(b)^n of a b with a complex value and no literal i (stock: b^n, the sign of acos(pi)^2); the guards
  // g118-abs-asin2-4-30, g118-abs-1+i-sq, g118-abs-neg2-sq and g118-abs-pi-sq pass on stock and stay in the check file
  ["g118-abs-acos-pi-sq-12", "0012-abs-power-real-base.patch"],
  ["g118-abs-acos-pi-sq-30", "0012-abs-power-real-base.patch"],
  ["g118-abs-acos-pi-6-12", "0012-abs-power-real-base.patch"],
  ["g118-abs-acos-pi-3-12", "0012-abs-power-real-base.patch"],
  ["g118-abs-of-acos-pi-sq-12", "0012-abs-power-real-base.patch"],
  // G121: asin(sin(z)), acos(cos(z)), atan(tan(z)) and ln(a^b) of a complex z, b (stock: Giac's real-argument rules, i*pi-z, z-i*pi and
  // b*ln(a)); the guards g121-ln-2^(1+i)-12, g121-ln-neg-pi^(3/2)-12, g121-asin-sin-2-12, g121-asin-sin-neg3-12, g121-acos-cos-4-12,
  // g121-asin-sin-sqrt-neg2-12, g121-asin-sin-1+i-sqrt2-12, g121-atan-tan-2i-12, g121-atan-tan-1+i-12 and g121-atan-tan-2-12 pass on stock
  // and stay in the check file
  ["g116-asin-sin-sqrt-neg-pi-30", "0013-asin-ln-real-rules.patch"],
  ["g116-acos-cos-ln-neg-pi-30", "0013-asin-ln-real-rules.patch"],
  ["g116-ln-2^(10i)-12", "0013-asin-ln-real-rules.patch"],
  ["g121-acos-cos-sqrt-neg2-12", "0013-asin-ln-real-rules.patch"],
  ["g121-asin-cos-2i-12", "0013-asin-ln-real-rules.patch"],
  ["g121-ln-2^(10i)-30", "0013-asin-ln-real-rules.patch"],
  ["g121-ln-2^(-7i)-12", "0013-asin-ln-real-rules.patch"],
  ["g116-asin-sin-2i-12", "0013-asin-ln-real-rules.patch"],
  ["g121-acos-cos-2i-12", "0013-asin-ln-real-rules.patch"],
  ["g121-atan-tan-4i-12", "0013-asin-ln-real-rules.patch"],
  ["g121-atan-tan-neg3+4i-12", "0013-asin-ln-real-rules.patch"],
  // G125: asin/acos of sin/cos of a complex w that patch 0013 already covers (stock: the real-w rules, F112's 0.148*i); the guard
  // g125-asin-cos-1/3-12 passes on stock and stays in the check file
  ["g125-asin-cos-asin10-12", "0013-asin-ln-real-rules.patch"],
  ["g125-asin-cos-asin10-30", "0013-asin-ln-real-rules.patch"],
  ["g125-asin-cos-asin-neg3-12", "0013-asin-ln-real-rules.patch"],
  ["g125-acos-cos-acos10-12", "0013-asin-ln-real-rules.patch"],
  ["g125-asin-sin-ln-neg2-12", "0013-asin-ln-real-rules.patch"],
  ["g125-acos-sin-neg1-2i-12", "0013-asin-ln-real-rules.patch"],
  ["g125-acos-cos-2+3i-12", "0013-asin-ln-real-rules.patch"],
  // G122: asin(sin(a)) with a large n = round(a/pi) (stock: the odd branch for an even n past 32 bits, n from a at Digits 40); the DEG cases
  // g122-deg-* are left out (angle mode), the CAS guards g122-cas-* too (CAS view), and the CANCELS_IDS
  ["g122-asin-cos-20!-12", "0014-asin-big-reduction.patch"],
  ["g122-acos-sin-20!-12", "0014-asin-big-reduction.patch"],
  ["g122-asin-sin-20!-12", "0014-asin-big-reduction.patch"],
  ["g122-acos-cos-20!-12", "0014-asin-big-reduction.patch"],
  ["g122-asin-sin-1e20-12", "0014-asin-big-reduction.patch"],
  // G165 (F173): acos(cos(a)) for a tiny exact a, a/pi a tie at Digits 40 (stock: n = 1, so -a); g138-acos-cos-1e-50-12 is typed as
  // LaTeX, g165-deg-* is left out (angle mode), and the guard g165-keep-acos-cos-1e-30-12 passes on stock and stays in the check file
  ["g165-acos-cos-1e-40-12", "0031-asin-half-integer-tie.patch"],
  ["g165-acos-cos-1e-100-12", "0031-asin-half-integer-tie.patch"],
  ["g165-acos-cos-1e-300-12", "0031-asin-half-integer-tie.patch"],
  ["g165-acos-cos-neg-1e-50-12", "0031-asin-half-integer-tie.patch"],
  // G166 (F174): atan(tan(a)) for a large a and next to the pole (stock: n = floor(a/pi+1/2) from the double of a, one low at
  // 10^15, one high at pi/2-10^-15); g138-atan-tan-1e15-12, g138-deg-* and g166-atan-tan-pi/2-minus-1e-15-12 are typed as LaTeX
  // (or DEG), their typed twins are here, g166-cas-* is the CAS view, and the guards g166-keep-atan-tan-1e14-12 and
  // g166-keep-atan-tan-neg-pi/2-plus-1e-15-12 pass on stock and stay in the check file; g166-atan-tan-30!-30 is in CANCELS_IDS
  ["g166-atan-tan-1e15-12", "0032-atan-tan-reduction-digits.patch"],
  ["g166-atan-tan-1e17-12", "0032-atan-tan-reduction-digits.patch"],
  ["g166-atan-tan-pi/2-minus-1e-15-typed-12", "0032-atan-tan-reduction-digits.patch"],
  // G177 (F137): cos, sin and tan of half a complex asin, acos or atan (stock: the negated root); the guards g177-keep-* pass on stock
  // and stay in the check file
  ["g177-cos-half-atan-1+i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-cos-half-atan-1+i-30", "0034-half-atrig-complex-sign.patch"],
  ["g177-cos-half-acos-2i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-sin-half-atan-1+i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-tan-half-atan-1+i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-sin-half-acos-2i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-cos-half-atan-1-i-12", "0034-half-atrig-complex-sign.patch"],
  ["g177-sin-half-asin-i-1e-10-12", "0034-half-atrig-complex-sign.patch"],
  // G175 (F135, F134): a root of exp(a) with im(a) past pi (stock: e^(a*b), the other root), and normal and simplify of the root
  // of a complex power (stock: abs(z)*sqrt(z), z*sqrt(z)); g175-cas-* is the CAS view, and the guards g175-keep-* pass on stock
  // and stay in the check file
  ["g175-sqrt-exp-4i-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-4i-30", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-e-pow-4i-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-exp-4i-pow-half-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-2+4i-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-1e7i-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-1e20i-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-3acosh-neg2-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-sqrt-exp-3acosh-neg2-30", "0033-pow-exp-principal-branch.patch"],
  ["g175-simplify-sqrt-acosh-neg-half-cubed-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-normal-sqrt-acosh-neg-half-cubed-12", "0033-pow-exp-principal-branch.patch"],
  ["g175-normal-sqrt-acosh-neg-half-sq-12", "0033-pow-exp-principal-branch.patch"],
  // G126: asin, acos and asinh of a large argument on the cancelling side of their ln forms (stock: 20 to all digits lost, or
  // undef where the sum is an exact 0); the guards g126-asin-neg-1e20-12, g126-acos-*-1e20/1e300, g126-acosh-*, g126-atanh-*
  // and the small arguments pass on stock and stay in the check file
  ["g116-acos-neg-1e20-half-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-acos-neg-1e20-half-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asin-neg-1e20-half-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asin-neg-1e20-half-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg-1e300-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg-1e300-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg-1e1250-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg-1e1250-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asin-tan2-1e5040-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asin-tan2-1e5040-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asin-neg3+1e20i-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg1e20+i-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-neg-1e20-30", "0015-asin-asinh-ln-cancellation.patch"],
  // a part below the double range (stock: Giac's complex float x*x and sqrt lose its sign, the root takes the other side of its cut)
  ["g126-acos-neg-1e20-tiny-i-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-acos-neg-1e20-tiny-i-30", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-tiny-neg-1e20i-12", "0015-asin-asinh-ln-cancellation.patch"],
  ["g126-asinh-tiny-neg-1e20i-30", "0015-asin-asinh-ln-cancellation.patch"],
  // G127: f of a floor, ceil or round of a complex value (stock: floor stays unevaluated and evalf gives f of an exact Gaussian
  // integer as text); the guard g127-exp-cosh-floor-real-12 passes on stock and stays in the check file
  ["g127-exp-cosh-floor-asin-pi-12", "0016-floor-complex-value.patch"],
  ["g127-exp-cosh-floor-asin-pi-30", "0016-floor-complex-value.patch"],
  ["g127-cosh-floor-asin-pi-12", "0016-floor-complex-value.patch"],
  ["g127-exp-ceil-asin-pi-12", "0016-floor-complex-value.patch"],
  ["g127-exp-round-asin-10-12", "0016-floor-complex-value.patch"],
  // G132: (z^b)^c of a z with a complex or negative value and no literal i (stock: z^(b*c) or abs(z)^(b*c), another root); the guards
  // g132-keep-* pass on stock and stay in the check file; g120-sin-cbrt-over-sqrt-acosh-cubed-12 is typed as LaTeX (left out)
  ["g132-sqrt-acosh-neg2-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg2-cubed-30", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg2-minus3-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-neg-acosh-neg2-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-3-minus-acosh-neg2-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg-half-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg-half-cubed-30", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg-half-5-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg-half-sq-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg-half-4-12", "0018-pow-of-pow-branch.patch"],
  ["g132-cbrt-acosh-neg2-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acosh-neg2-plus10-sq-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-neg-pi-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acos-pi-cubed-12", "0018-pow-of-pow-branch.patch"],
  ["g132-sqrt-acos-pi-cubed-30", "0018-pow-of-pow-branch.patch"],
  ["prec-g50-atan(2i)-12", "0019-atan-exact-cut.patch"],
  ["prec-g50-atan(2i)-30", "0019-atan-exact-cut.patch"],
  ["g129-asin-cos-atan-2i", "0019-atan-exact-cut.patch"],
  ["g129-cos-atan-2i", "0019-atan-exact-cut.patch"],
  ["g129-cos-atan-3i", "0019-atan-exact-cut.patch"],
  ["g129-cos-atan-neg2i", "0019-atan-exact-cut.patch"],
  ["g129-cos-atan-2.0i", "0019-atan-exact-cut.patch"],
  ["g129-atan-2i", "0019-atan-exact-cut.patch"],
  ["g129-atan-2i-plus-0", "0019-atan-exact-cut.patch"],
  ["g129-tan-half-atan-2i", "0019-atan-exact-cut.patch"],
  ["g129-tan-half-atan-2i-sum", "0019-atan-exact-cut.patch"],
  ["g135-home-arg-atan-2i", "0019-atan-exact-cut.patch"],
  // G133: sqrt of a complex MPFR value took an imaginary part within epsilon of 0 as 0, and the ln forms of asin and asinh
  // lost -log2|x| bits for a small complex x (stock: asin(1/2+10^-20*i) has the imaginary part sqrt(3)/2*10^-20)
  ["g133-asin-half-tiny-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-acos-half-tiny-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asin-neg-tiny-neg-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asin-tiny-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asin-tiny-complex-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-sqrt-evalf-1-tiny-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-sqrt-evalf-neg1-tiny-neg-i-12", "0020-complex-sqrt-asin-small.patch"],
  ["g133-sqrt-evalf-neg1-tiny-neg-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asin-1e-12-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asinh-tiny-complex-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asinh-1e-12-i-30", "0020-complex-sqrt-asin-small.patch"],
  ["g133-asinh-tiny-i-30", "0020-complex-sqrt-asin-small.patch"],
  // G142: vg-1, complex acosh of a small number through sqrt(z-1) with a < 0 (0020's root |b|/(2t)+sign(b)*i*t)
  ["g142-acosh-1e-6-over-ln-neg-1.000001-30", "0020-complex-sqrt-asin-small.patch"],
  ["g142-g116-sqrt-ln-sqrt-over-acosh-30", "0020-complex-sqrt-asin-small.patch"],
  // G134: an exact imaginary part ratnormal does not see as 0 (patch 0021); arg of a complex MPFR value with a part below 1e-12 (0022)
  ["g134-asinh-neg-acosh-1e-6-30", "0021-complex-sqrt-unproved-zero.patch"],
  ["g134-sqrt-acosh-1e-6-sq-plus-1-12", "0021-complex-sqrt-unproved-zero.patch"],
  ["g134-sqrt-acosh-1e-6-sq-12", "0021-complex-sqrt-unproved-zero.patch"],
  ["g134-ln-neg1-tiny-neg-i-12", "0022-arg-mpfr-tiny-parts.patch"],
  ["g134-ln-neg1-tiny-neg-i-30", "0022-arg-mpfr-tiny-parts.patch"],
  ["g134-pow-half-neg1-tiny-neg-i-30", "0022-arg-mpfr-tiny-parts.patch"],
  ["g134-ln-cos-acosh-tiny-neg-i-30", "0022-arg-mpfr-tiny-parts.patch"],
  // G134 fix round 1: the exact sqrt of z = (1/2+i/10^20)^2-1 cancelled in a+rho (a < 0, b tiny): its evalf at Digits 40
  // was a wrong root, so G133 left the line out as cancelling (CANCELS_IDS); with patch 0021 it holds at Digits 40
  ["g133-acosh-half-tiny-i-30", "0021-complex-sqrt-unproved-zero.patch"],
  // G133f1: asinh(i/10) with no real part, so asinh of 10^20 times it is on its cut's documented side (patch 0023)
  ["g133f1-asinh-1e20asinh-i-div10-12", "0023-asin-imaginary-real-part.patch"],
  ["g133f1-asinh-1e20asinh-i-div10-30", "0023-asin-imaginary-real-part.patch"],
  // G149: b^(n*s/d) as ((b^s)^(1/d))^r*(b^s)^q where im(s*ln(b)) is past pi (stock: the root of 2^(1000.5*i)); the g149-keep-*
  // guards pass on stock and stay in the check file; g137-2-pow-sqrt-neg1-1e-3-12 and g149-2-pow-sqrt-neg1-1e-9-30 are typed as LaTeX
  ["g149-2-pow-sqrt-neg1-1e-3-30", "0025-pow-root-extract-branch.patch"],
  ["g149-2-pow-sqrt-neg2-1e-3-12", "0025-pow-root-extract-branch.patch"],
  ["g149-2-pow-sqrt-neg2-1e-3-30", "0025-pow-root-extract-branch.patch"],
  ["g149-3-pow-sqrt-neg1-1e-9-12", "0025-pow-root-extract-branch.patch"],
  ["g149-3-pow-sqrt-neg1-1e-9-30", "0025-pow-root-extract-branch.patch"],
  ["g149-neg2-pow-sqrt-neg1-1e-3-12", "0025-pow-root-extract-branch.patch"],
  ["g149-2-pow-1000i-over-7-12", "0025-pow-root-extract-branch.patch"],
  // G160: the same rule for a base whose double is not finite (stock and patch 0025 before G160: the root of (10^400)^i); the
  // g160-keep-* guards pass on stock and stay in the check file
  ["g160-1e400-pow-i-over-1000-12", "0025-pow-root-extract-branch.patch"],
  ["g160-1e400-pow-i-over-1000-30", "0025-pow-root-extract-branch.patch"],
  ["g160-1e400-pow-sqrt-neg1-1e-3-12", "0025-pow-root-extract-branch.patch"],
  ["g160-1e400-pow-sqrt-neg1-1e-3-30", "0025-pow-root-extract-branch.patch"],
  ["g160-neg-1e400-pow-i-over-1000-12", "0025-pow-root-extract-branch.patch"],
  // G149: F3's power of a negative real by asin(602000000)/1000, mark-only (⚠) until patch 0025
  ["g59-neg-base-complex-power-12", "0025-pow-root-extract-branch.patch"],
  ["g59-neg-base-complex-power-30", "0025-pow-root-extract-branch.patch"],
  ["g59f1-neg-base-complex-power-nodec-12", "0025-pow-root-extract-branch.patch"],
  ["g59f1-neg-base-complex-power-nodec-30", "0025-pow-root-extract-branch.patch"],
  // G150 (F141): a negative base to the power atanh(x), x > 1, as sqrt((-b)^(2*atanh(x))) (stock: the negation); the
  // g150-neg2-pow-atanh-3-* guards pass on stock and stay in the check file; g137-neg-0.001-pow-atanh-1.000000001-12 is typed as LaTeX
  ["g150-neg-1e-15-pow-atanh-1.000000001-12", "0025-pow-root-extract-branch.patch"],
  ["g150-neg-1e-15-pow-atanh-1.000000001-30", "0025-pow-root-extract-branch.patch"],
  ["g150-neg-0.001-pow-atanh-1.000000001-30", "0025-pow-root-extract-branch.patch"],
  // G151 (F142): asinh of an exact real below 1/4 stays unevaluated (stock: the ln form, whose evalf at Digits 40 is noise, so
  // surd took the complex root); g137-cbrt-asinh-1e-100-12 and the g151-* guards are typed as LaTeX, the g151-cas-* rows are CAS
  ["g151-cbrt-asinh-1e-100-30", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-1e-200-12", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-1e-200-30", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-3e-300-12", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-3e-300-30", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-1e-300-12", "0026-asinh-small-real-exact.patch"],
  ["g151-cbrt-asinh-1e-300-30", "0026-asinh-small-real-exact.patch"],
  // G153 (F155): atanh of an exact real below 1/4 stays unevaluated (stock: the ln form ln((1+x)/(1-x))/2, 0 or noise at
  // Digits 40, so ln of it -infinity and surd the complex root); the g153-* rows typed as LaTeX and the CAS rows are not exported
  ["g153-ln-atanh-9-over-1e1001-30", "0027-atanh-small-real-exact.patch"],
  ["g153-cbrt-atanh-1e-100-12", "0027-atanh-small-real-exact.patch"],
  ["g153-cbrt-atanh-neg-1e-200-30", "0027-atanh-small-real-exact.patch"],
  // G157 (F156): trunc cuts toward zero (stock: floor(x) for a name, -2 at -13/10; floor(d*x)/d for trunc(x,n), -1.4 at
  // -27/20; floor's -2-3*i for a complex argument); g157-trunc-27/20-1 and the controls pass on stock and stay in the check file
  ["g157-subst-trunc-x-neg-1.3", "0028-trunc-toward-zero.patch"],
  ["g157-trunc-neg-27/20-1", "0028-trunc-toward-zero.patch"],
  ["g157-trunc-neg-complex", "0028-trunc-toward-zero.patch"],
  ["g71-trunc-neg-2.567-1", "0028-trunc-toward-zero.patch"],
  // G157f1 (F168): definite integrals of trunc and of a falling floor argument (stock: trunc(x) is floor(x), so 3/2, -3/2, -1,
  // 3/4, -9/2, -3/8 as floor's integrals; ceil's [1,1.5]); they need 0028 and 0029. g157f1-int-trunc-half-5/2 and
  // g157f1-int-floor-sym-3/2 pass on stock (trunc is floor on x > 0) and stay in the check file
  ["g157f1-int-trunc-neg-half-5/2", "0029-int-trunc-split.patch"],
  ["g157f1-int-trunc-sym-3/2", "0029-int-trunc-split.patch"],
  ["g157f1-int-trunc-2x+1", "0029-int-trunc-split.patch"],
  ["g157f1-int-trunc-x-times-x", "0029-int-trunc-split.patch"],
  ["g157f1-int-trunc-neg-5/2-0", "0029-int-trunc-split.patch"],
  ["g157f1-int-trunc-neg-9/8-7/8", "0029-int-trunc-split.patch"],
  ["g157f1-int-ceil-half-3/2", "0029-int-trunc-split.patch"],
  // fix round 1: trunc of an x-free name stays trunc (stock 3/2 from floor; the ag157=0 row passes on stock, check file)
  ["g157f1-int-trunc-x-free-trunc-neg1", "0029-int-trunc-split.patch"],
  // G152 (F143): a negative real float to a float power k+1/2 is sqrt(b)^(2k+1), purely imaginary (stock: exp(e*ln(b)), whose
  // real part is noise, so cosh(3*sqrt(-pi)) had a tiny negative imaginary part and acosh of it was -i*acos); the g137 row is
  // LaTeX, the g152-cas-* rows are CAS (their real part is tested by the written lines g152-evalf-*), the g152-keep-* pass on stock
  ["g152-acosh-cosh-3sqrt-neg-pi-30", "0030-pow-half-odd-negative-float.patch"],
  ["g152-acosh-cosh-pi-sqrt-neg-pi-12", "0030-pow-half-odd-negative-float.patch"],
  ["g152-acosh-cosh-pi-sqrt-neg-pi-30", "0030-pow-half-odd-negative-float.patch"],
  // G176 (F170): the limit of trunc at an integer from one side (stock: trunc(x) is floor(x), so -1 at -1 from the right, and
  // the left limit at -1 and the limit at -1/2 floor's -2 and -1). The left limit at -1 and the one at -1/2 need only 0028 (the
  // limit substitutes the point into trunc); g176-limit-trunc-1-left and -half-x-2-left pass on stock (floor's limit) and
  // fail with 0028 alone, so they stay in the check file
  ["g157f1-limit-trunc-neg1-right", "0035-limit-trunc-side.patch"],
  // G360 (be-6): iPart's limit as trunc's (stock and 0001-0050: iPart taken as continuous, the float at the point);
  // g360-limit-iPart-1-right passes everywhere (1.0 is 1) and g360-limit-trunc-nested-1-left on stock (trunc is floor there),
  // so they stay in the check file
  ["g360-limit-iPart-1-left", "0051-limit-ipart-as-trunc.patch"],
  ["g360-limit-iPart-neg1-right", "0051-limit-ipart-as-trunc.patch"],
  ["g360-limit-iPart-nested-1-left", "0051-limit-ipart-as-trunc.patch"],
  ["g176-limit-trunc-neg1-left", "0028-trunc-toward-zero.patch"],
  ["g176-limit-trunc-neg-half", "0028-trunc-toward-zero.patch"],
  // G181 (F177): atanh and atan of a small non-real value (stock: the ln forms of 1+O(z), which lose the real part at Digits 40,
  // and atan(i/10^1000) 0); g181-atanh-1e-1000-i-12, -2.5i-1e-1000-12, -acosh-1e-1000-cos-ln-neg-pi-12 and -1e-600-i-12 pass
  // on stock (its exact ln form of a Gaussian rational evaluates right) but failed with 0001-0035, so they stay in the check file;
  // g181-atanh-1e-1000-12 (a real argument) fails on stock and passes with 0027
  ["g181-atanh-1e-1000-1+i-12", "0036-atanh-atan-small-complex.patch"],
  ["g181-atan-1e-1000-i-12", "0036-atanh-atan-small-complex.patch"],
  ["g181-atan-1e-1000-1+i-12", "0036-atanh-atan-small-complex.patch"],
  ["g181-atanh-1e-300-1+i-12", "0036-atanh-atan-small-complex.patch"],
  ["g181-atanh-1E-300-1+i-typed-12", "0036-atanh-atan-small-complex.patch"], // G181f1: the 1E-300 literal, the same Giac input
  ["g181-atanh-1e-1000-12", "0027-atanh-small-real-exact.patch"],
  // G188 (G94): a definite integral whose denominator holds no variable in x (intg.cc integrate_id_rem read propf.back() of an empty
  // vector); stock Giac traps the engine on these at Digits 40 (in the main thread too); run.mjs counts such a line as failed and goes on in a fresh engine (lines.mjs, G188f2).
  // Home shows ⚠ (int is unaudited) and the lines compare Giac's own evalf of the integral, which caseLine admits for these ids only
  ["g188-int-2-pow-tanh", "0037-int-propfrac-empty-vars.patch"],
  ["g188-int-cosh-pow-tanh", "0037-int-propfrac-empty-vars.patch"],
  ["g188-int-sqrt-tanh-sin", "0037-int-propfrac-empty-vars.patch"],
  ...["1e35", "1e40", "1e45", "1e60", "1e-30-minus-2"].map((k) => [`g325-asin-sqrt-neg2-${k}`, "0044-sqrt-complex-real-part-normal.patch"]), ...["1e35", "1e-30-minus-2"].map((k) => [`g325-acos-sqrt-neg2-${k}`, "0044-sqrt-complex-real-part-normal.patch"]),
  // G340 (F228): normal and simplify of a square root over a field Giac writes as a rootof gave the root of the generator (sym2poly.cc
  // algnum_convert); the g340-keep-* rows pass on stock and stay in the check file as guards
  ...["normal", "simplify"].flatMap((c) => ["cbrt2", "cbrt3", "root4-2", "2-plus", "2-times", "cbrt2-plus-cbrt9", "cbrt2-plus-root"].map((k) => [`g340-${c}-sqrt-${k}`, "0045-algnum-convert-nested-rootof.patch"])),
  ...["normal", "simplify"].map((c) => [`g340-${c}-sqrt-cbrt2-30`, "0045-algnum-convert-nested-rootof.patch"]),
  ["g340-normal-root-times-ln", "0045-algnum-convert-nested-rootof.patch"],
  // G340f1: 0045's first form wrote the generator rootof([1,0],P) as rootof(P), whose x^2-rootof(P) the power branch's _factors
  // split (the root set to 1: these three gave 1); they pass on stock (a degree-12 rootof) and fail with 0045's first form
  ...["simplify-sqrt-cbrt2-plus-sqrt3", "normal-sqrt-cbrt2-plus-cbrt3", "normal-sqrt-cbrt3-plus-cbrt7"].map((k) => [`g557-${k}`, "0045-algnum-convert-nested-rootof.patch"]),
  // G226 (F193): ti89.cc shiftrotate shifted an _INT_ with the C >> and << (count mod 32, sign wrap) and returned a _ZINT unchanged;
  // the g226-keep-* rows pass on stock and stay in the check file as guards
  ...["1-neg70", "1-neg63", "1-neg32", "1-neg31", "2^70-1", "2^70-neg1", "2^30-32", "neg-2^70-minus-1-1", "neg-2^70-71", "2^70-default", "1-2^40"].map((k) => [`g226-shift-${k}`, "0046-shift-integer-exact.patch"]),
  // G331 (F214): subst.cc tsimplify_common went on with an undef ln argument; stock overflows the stack or loops on these Home rows
  ...["sqrt-ln-nested-root", "asinh-cbrt2-pow-pi"].map((k) => [`g331-evalf-simplify-${k}-30`, "0047-tsimplify-ln-undef-arg.patch"]),
  // G378 (F181): sym2poly.cc sym2rxrootnum took the root of a negative real radicand by the sign of evalf's rounding (stock and
  // 0001-0051: -z for simplify(sqrt(z^2)), z = acosh(-1/2)); the g378-keep-* rows pass on stock and stay in the check file
  ...["acosh-neg-half-sq-12", "acosh-neg-half-sq-30", "acosh-neg-third-sq-12", "acosh-neg-third-sq-30", "neg-acosh-neg-half-sq-12"].map((k) => [`g378-simplify-sqrt-${k}`, "0052-sqrt-root-pick-at-cut.patch"]),
  // G557 (F311, F320): sym2poly.cc algnum_rewritable negated a complex value written as shift +- sqrt(sol), and algnum_normal wrote the
  // generator as a rootof that is not its value; the g557-keep-* rows pass on stock and stay in the check file
  ...["simplify-sqrt2-plus-i-sqrt3-12", "simplify-sqrt2-plus-i-sqrt3-30", "normal-sqrt2-times-sqrt3-plus-i", "simplify-exp-i-pi-over-6-sqrt2", "normal-neg8-sixth-root", "det-sqrt2-sqrt3-i", "simplify-sqrt-neg-sqrt2", "simplify-sqrt-1-minus-sqrt2", "simplify-sqrt-cbrt10-minus-sqrt6"].map((k) => [`g557-${k}`, "0053-algnum-complex-root-sign.patch"]),
  // G617 (F431): intgab.cc in_sumab took c*(-1)^k/k^p from an even start with the sign flipped, and for p = 1 took the harmonic sum
  // off ln(2); the g617-keep-* rows (odd starts, a = 1, p = 1 from 2) pass on stock and stay in the check file
  ...["alt-sq-from-2", "alt-sq-from-4", "alt-cube-from-2", "alt-4th-from-2", "alt-6th-from-2", "alt-plus-one-from-2", "cos-kpi-from-2", "alt-harmonic-from-3", "alt-harmonic-from-4", "alt-harmonic-from-5", "alt-sq-coeff-from-2", "alt-harmonic-coeff-from-3"].map((k) => [`g617-sum-${k}`, "0054-alternating-sum-start.patch"]),
  // G619 (F432): intgab.cc sumab_ps and in_sumab_int, the power-series route of a rational sum: an infinite integer shift (infinity
  // for k(k+3)), a fractional shift before an integer one (an error, a hang, a stack overflow) and ln without abs (the atan of a
  // complex pair dropped); the g619-keep-* rows pass on stock and stay in the check file (k(5k+4) is left out: Psi has no MPFR path)
  ...["k(k+3)", "k(k+4)", "(k+1)(k+4)-from-0", "k(4k+1)", "k(3k+1)", "k(3k+4)", "k(6k+1)"].map((k) => [`g619-sum-${k}`, "0083-sum-rational-name-purge.patch"]),
  // G620 (F434): series.cc in_limit wrote a numeric constant cosh(1) with exponentials beside an x-dependent cosh(1+x), whose series
  // starts with cosh(1), so the leading term did not cancel (infinity); the g620-keep-* rows pass on stock and stay in the check file
  ...["sinh-at-2", "cosh-at-1", "cosh-at-1-right", "cosh-exp-constant", "tanh-at-2", "sinh-cos"].map((k) => [`g620-limit-${k}`, "0056-limit-hyperbolic-constants.patch"]),
  // G398 (be-4): usual.cc ln(inv(f)) = -ln(f) and sqrt(inv(f)) = inv(sqrt(f)) took the conjugate for a negative real f; the
  // g398-keep-* rows pass on stock and stay in the check file
  ...["ln-inv-1-minus-sqrt2-12", "ln-inv-1-minus-sqrt2-30", "log10-inv-1-minus-sqrt2-12", "log10-inv-1-minus-sqrt2-30", "sqrt-inv-pi-minus-4-12", "sqrt-inv-pi-minus-4-30", "sqrt-sec2-12", "sqrt-sec2-30", "ln-sec2-12", "ln-sec2-30", "sqrt-csc4-12", "sqrt-csc4-30", "log10-sec2-12", "sqrt-inv-e-minus-3-12", "ln-inv-sqrt2-minus-2-12", "ln-inv-neg2-12"].map((k) => [`g398-${k}`, "0057-ln-sqrt-inv-negative-real.patch"]),
  // G783: the same rule for a free name, rewritten before a value came (subst(ln(1/y),y=-2) = -ln(-2), the conjugate); patch 0057
  // now rewrites only a proven positive argument; the g783-*keep-* rows are CAS forms or sequences, left out
  ...["subst-ln-inv-y-neg2-12", "subst-ln-inv-y-neg2-30", "subst-sqrt-inv-y-neg2-12", "subst-sqrt-inv-y-neg2-30", "subst-ln-inv-y-plus-1-neg3-12", "subst-ln-inv-y-plus-1-neg3-30", "subst-ln-y-pow-neg1-neg2-12", "subst-ln-y-pow-neg1-neg2-30"].map((k) => [`g783-${k}`, "0057-ln-sqrt-inv-negative-real.patch"]),
  // G837: gen.cc pow_of_pow_branch folded (x^n)^(p/n), odd n, to x^p for a free x (the real root) before a value came; patch 0092
  // folds only a proven x >= 0; the g837-keep-* rows pass on stock and stay in the check file, the CAS forms are left out
  ...["int-cuberoot-cube-neg1-0", "limit-cuberoot-cube-at-neg1", "int-fifthroot-fifth-neg1-0", "subst-diff-cuberoot-cube-at-neg1", "subst-cube-two-thirds-neg-half", "int-cuberoot-cube-sin-neg1-0", "int-inv-cuberoot-cube-plus2-neg1-0"].map((k) => [`g837-${k}`, "0092-pow-of-pow-odd-root-free-base.patch"]),
  // G864: pow, normal and the integrator folded a root whose index does not divide the power (sqrt(x^3) = x*sqrt(x), the
  // other root at x < 0); patch 0099 keeps it; g864-keep-* passes on stock and stays in the check file, the CAS forms are left out
  ...["subst-sqrt-x-cubed-neg1", "subst-x-cubed-three-halves-neg1", "subst-x-fifth-third-neg-half", "subst-simplify-sqrt-x-pow-neg5-neg-half", "subst-normal-sqrt-x-plus1-cubed-neg3", "limit-sqrt-x-cubed-at-neg1", "int-sqrt-x-cubed-neg1-0", "int-sqrt-x-cubed-neg1-1", "int-sqrt-x-minus1-cubed-0-2", "int-sqrt-x-cubed-over-x-plus2", "int-x-fifth-third-neg1-1", "int-sqrt-one-minus-x-sq-cubed-neg2-2"].map((k) => [`g864-${k}`, "0099-pow-of-pow-any-odd-root-free-base.patch"]),
  // G851: gen.cc pow took (1/f)^c as 1/f^c for f = b^n or exp(a), the conjugate where f is a negative real; patch 0093 keeps the
  // power there; the g851-keep-* rows pass on stock and stay in the check file, the CAS forms are left out
  ...["sqrt-inv-pi-minus-4-cubed-12", "sqrt-inv-pi-minus-4-cubed-30", "sqrt-inv-pi-minus-4-fifth-12", "sqrt-inv-pi-minus-4-fifth-30", "sqrt-inv-1-minus-sqrt2-cubed-12", "sqrt-inv-1-minus-sqrt2-cubed-30", "sqrt-inv-sin4-cubed-12", "sqrt-inv-sin4-cubed-30", "inv-sqrt-inv-pi-minus-4-cubed-12", "inv-sqrt-inv-pi-minus-4-cubed-30", "sqrt-inv-exp-3-acosh-neg2-12", "sqrt-inv-times-sqrt-cubed", "surd-inv-pi-minus-4-cubed-2", "sqrt-inv-pi-minus-4-seventh", "sqrt-inv-e-minus-3-cubed"].map((k) => [`g851-${k}`, "0093-sqrt-inv-power-negative.patch"]),
  // G851f1: the same rule for a free name, rewritten before a value came (subst((1/x^3)^(1/3),x=-1), the conjugate); 0093 now
  // rewrites only an integer exponent or a proven positive argument
  ...["subst-cuberoot-inv-x-cubed-neg1-12", "subst-cuberoot-inv-x-cubed-neg1-30", "int-cuberoot-inv-x-cubed-neg2-neg1-12", "int-cuberoot-two-inv-x-cubed-neg2-neg1-12", "int-fifthroot-inv-x-fifth-neg2-neg1-12", "int-sqrt-inv-x-fifth-neg2-neg1-12"].map((k) => [`g851f1-${k}`, "0093-sqrt-inv-power-negative.patch"]),
  // G852 (be-3): gen.cc sign took b^n and inv(b) by the base's fastsign (an even root read as positive) and a sum by its terms'
  // fastsigns; patch 0094 asks sign(b) and the terms' signs. The two keep rows of a positive exponent need 0087 (stock gives 1 and -1);
  // the other g852-keep-* rows pass on stock and stay in the check file, the 0^ rows, the 30-digit steps and the CAS rows are left out
  ...["sign-pi-minus-4-pow-neg-half", "sign-sin4-pow-neg-3-2", "sign-pi-minus-4-pow-neg-quarter", "sign-two-neg-half-roots", "sign-inv-sqrt-pi-minus-4", "sign-pi-minus-4-pow-3-4", "sign-sqrt-pi-minus-4-plus-1", "sign-root-product-plus-half", "sign-inv-exp-sqrt-sin4"].map((k) => [`g852-${k}`, "0094-sign-negative-exponent-root.patch"]),
  ...["keep-sign-pi-minus-4-pow-3-2", "keep-sign-pi-minus-4-pow-quarter"].map((k) => [`g852-${k}`, "0087-sign-even-root-constant-radicand.patch"]),
  // G786: permu.cc ascsort read an MPFR element as 0, so median, quartile1, quartile3 and quantile of a float list above 14 digits
  // were 0; the g786-keep-* row (an exact list) passes on stock and stays in the check file
  ...["quartile3-approx-list", "quartile1-approx-list-30", "median-approx-list-30", "quantile-approx-list-30", "quartile1-approx-list-12", "median-approx-list-12", "quantile-approx-list-12", "median-approx-third-30", "quartiles-approx-list-30", "median-approx-matrix-30"].map((k) => [`g786-${k}`, "0058-ascsort-mpfr-elements.patch"]),
  // G789: misc.cc sorted a list that is not fully numeric by form (islesscomplexthanf_sort), so -inf came last, and 0058's ascsort
  // refused +-inf in a matrix (stock wrote 0 for it); the g789-keep-* rows pass on stock and stay in the check file, the refusals,
  // the infinite answers and the CAS rows are written lines below or left out
  ...["median-neg-inf", "median-both-inf", "quantile-neg-inf", "quartile3-both-inf", "median-matrix-neg-inf", "quartile3-matrix-inf", "quantile-matrix-neg-inf", "quartiles-matrix-inf-q2"].map((k) => [`g789-${k}`, "0060-median-list-by-value.patch"]),
  // G399 (be-1): gen.cc arg took a power's, exp's and a product's argument through _smod(x,2*pi), whose range is [-pi,pi), so a
  // negative real gave -pi; the g399-keep-* rows pass on stock and stay in the check file, the DEG and CAS rows are left out
  ...["arg-i-pi-squared", "arg-i-pi-i", "arg-ln-neg1-squared", "arg-acos-5/4-squared", "arg-i-ln-i"].map((k) => [`g399-${k}`, "0059-arg-negative-real-pi.patch"]),
  // G553 (F304): usual.cc _floor took a negative MPFR value within 1e-12 below an integer as that integer (is_zero's absolute
  // epsilon; ceil and round through it); the g553-keep-* rows pass on stock and stay in the check file, and the two whose 13 and
  // 16 digits Home shows rounded (a half unit of 5 lets stock pass) are written lines below
  ...["ceil-pi-1e-13", "ceil-1-cos-1e-6", "ceil-log10-1e12+1", "floor-neg-pi-1e-13", "round-neg-2.5-pi-1e-13"].map((k) => [`g553-${k}`, "0061-floor-mpfr-working-precision.patch"]),
  // G551 (F302): misc.cc bitand, bitor and bitxor read a negative _INT_ beside a _ZINT as 2^32+v; the g551-keep-* rows pass on
  // stock and stay in the check file; the sweep of all pairs of 24 values is a written line per operation below
  ...["bitand-neg2-2^64-1", "bitand-neg2-hex-ones", "bitxor-neg1-2^63", "bitor-neg1-2^31", "bitand-neg1-neg2^31", "bitand-neg1-2^70"].map((k) => [`g551-${k}`, "0062-bitops-signed-small-integer.patch"]),
  // G622 (F436): the float row reduction (patch 0068); the g622-keep-* rows pass on stock and stay in the check file. The det, inv and
  // near-singular rank rows fail on a build without 0068 alone; in this file a line before them leaves context0's epsilon at 1e-180
  // (F478), which masks their is_zero fault there, so the written g622-* lines, first in the file, test the same inputs
  ...["rank-approx-123", "linsolve-approx-tiny-0-20", "rank-approx-123-20", "rank-approx-near-singular-1e-20", "det-approx-tiny", "inv-approx-tiny-10-20", "det-approx-tiny-20", "det-approx-diag-tiny", "det-approx-block-tiny", "det-approx-diag-1e-13-40"].map((k) => [`g622-${k}`, "0068-float-rref-cancelled-pivot.patch"]),
  // G806: its 30-digit control runs g622-rank-approx-123's line (Digits 40), which stock gets wrong (F436: 0, right 2)
  ["g806-keep-rank-approx-123-30", "0068-float-rref-cancelled-pivot.patch"],
  // G405: solve kept one of two close real roots that realroot isolated (patch 0050; stock and Parisse's source give 2 or a
  // wrong count); the g405-keep-* rows pass on stock and stay in the check file
  ...["solve-cubic-x3-3x+2-1e-30-third-30", "size-solve-cubic-x3-3x+2-1e-30-12", "size-solve-quintic-x5-5x+4-1e-30-30", "size-solve-cubic-x3-5x2+7x-3+1e-60-30"].map((k) => [`g405-${k}`, "0050-proot-huge-coefficients.patch"]),
  // G870: the quintic's real roots above 14 digits (patch 0050; stock isolates them to epsilon 1e-12, every digit past the
  // 12th wrong); g870-keep-* passes on stock and stays in the check file
  ...[20, 40].flatMap((d) => [0, 1, 2].map((k) => [`g870-solve-quintic-root${k}-${d}`, "0050-proot-huge-coefficients.patch"])),
  // G793, G793f1: usual.cc _lcm kept the sign of the product of integers and of fractions of integers (lcm(-4,6) = -12, lcm(1/2,-1/3) = -1); the
  // g793*-keep-* rows pass on stock and stay in the check file (the list results of the *-pairs-* rows and the *-cas-* rows are not exported)
  ...["lcm-neg4-6", "lcm-4-neg6", "lcm-list-neg4-6-10", "lcm-neg3-neg5-neg7", "lcm-neg2^70-3", "lcm-neg4-alone"].map((k) => [`g793-${k}`, "0065-lcm-integers-positive.patch"]),
  ...["lcm-half-neg-third", "lcm-neg-2/3-4/5", "lcm-list-neg-half-third-quarter", "lcm-neg-half-alone", "lcm-neg4-third", "lcm-neg2^70/3-fifth"].map((k) => [`g793f1-${k}`, "0065-lcm-integers-positive.patch"]),
  // G802 (F481): the division of a matrix holding an MPFR float and exp(1) overflowed the stack (patch 0069); the scalar inv rows
  ["g802-inv-exp-approx-entry-scaled-00", "0069-vector-mpfr-arith-recursion.patch"],
  ["g802-home-inv-exp-approx-entry-scaled-00-40", "0069-vector-mpfr-arith-recursion.patch"],
  // G804: Zeta of a complex argument right at 40 digits (patch 0070 sizes Eta's series by the precision; ⚠ rows before it, not exported)
  ["g140-zeta-half+i-over-2^300-30", "0070-vector-entry-mpfr-precision.patch"], ["g140-zeta-half+i-plus-pi-30", "0070-vector-entry-mpfr-precision.patch"],
  // G791 (F476): misc.cc giac_hamdist read a negative _INT_ beside a _ZINT as 2^32+v; the g791-keep-* rows pass on stock and stay in
  // the check file; the refusals of opposite signs are written lines below
  ...["hamdist-neg1-neg2^40", "hamdist-neg2^40-neg1", "hamdist-neg3-neg2^70", "hamdist-neg1-neg2^31"].map((k) => [`g791-${k}`, "0072-hamdist-signed-opposite-signs.patch"]),
  // G808 (F497): gen.cc symb_abs returned exp(z) for abs(exp(z)) when z holds no literal i; the g808-keep-* rows pass on stock and stay
  // in the check file
  ...["abs-exp-sqrt-neg-pi", "abs-exp-acos-pi", "abs-exp-asin-pi", "abs-exp-2asin-pi", "abs-exp-asin-pi-30"].map((k) => [`g808-${k}`, "0073-abs-exp-real-argument.patch"]),
  // G817 (F499): gen.cc pow kept a^(b*c) for (a^b)^c with a complex b outside the cut (after 0018); the g817-keep-* rows pass on
  // stock and stay in the check file
  ...["pow-1904-asin-pi-11.4", "pow-sqrt-10fact-asin-pi-abs10-atan7"].map((k) => [`g817-${k}`, "0075-pow-of-pow-complex-exponent.patch"]),
  // G817f1: the same for a complex c, which 0018 still rewrote as a^(b*c) (the g817f1-keep-* row passes on stock)
  ...["pow-1904-asin-pi-i-half", "pow-1904-asin-pi-half-plus-i-half"].map((k) => [`g817f1-${k}`, "0075-pow-of-pow-complex-exponent.patch"]),
  // G819: subst.cc simplify took pi as the variable of its root substitution (cos(sqrt(pi)) = -1); g819-keep-* pass on stock (check file)
  ...["tan-sqrt-pi", "cos-sqrt-pi", "sin-sqrt-pi", "cos-cbrt-pi", "cos-sqrt-pi-over-3", "exp-i-sqrt-pi", "exp-i-sqrt-2pi", "cos-sqrt-pi-plus-1", "tan-sqrt-pi-30", "exp-i-sqrt-pi-30"].map((k) => [`g819-simplify-${k}`, "0078-simplify-root-of-pi.patch"]),
  ["g819-trigsimplify-cos-sqrt-pi", "0078-simplify-root-of-pi.patch"],
  // G560 (F321): sym2poly.cc algnum_convert read past the end of vars (a hidden loop index), and simplify of a root of a complex
  // value trapped the engine (its other inputs are in app/src/engine/algnumTrap.test.ts); the g560-keep-* rows pass on stock (check file)
  ["g560-simplify-cbrt-cbrt-i", "0079-algnum-convert-factor-coefficient-index.patch"],
  // G821 (nr1204-be-1): moyal.cc's MPFR LambertW landed on -1 within 1e-13 of -1/e (and never stopped from 1e-13 to 1e-11); the
  // g821-keep-* rows and g821-*-1e-40-12 (whose true value rounds to -1 at 12 digits) pass on stock and stay in the check file
  ...["w0-1e-14", "wm1-1e-14", "w0-1e-15", "wm1-1e-15", "w0-1e-20", "wm1-1e-20"].flatMap((k) => [`g821-${k}-12`, `g821-${k}-30`]).map((id) => [id, "0084-lambertw-branch-point.patch"]),
  ...["w0-1e-11-12", "w0-1e-13-12", "w0-below-1e-20-12", "wm1-below-1e-20-12", "w0-typed-decimal", "w0-1e-20-plus-1"].map((k) => [`g821-${k}`, "0084-lambertw-branch-point.patch"]),  // G603f1 (T6a F404): ti89.cc _product took a number bound that is not whole through Gamma (product(k,k,1,5/2) = 15*sqrt(pi)/8);
  // the g603f1-keep-* rows pass on stock and stay in the check file
  ...["product-k-1-2.5", "product-k-1.5-3", "product-k-1-1/2", "product-k-1-5/2", "product-k-3/2-3"].map((k) => [`g603f1-${k}`, "0086-product-number-bounds-whole-k.patch"]),  // G830 (F515): gen.cc sign took b^(p/q), q even, as 1 without the radicand's sign (sign(sqrt(sin(4))) = 1); the g830-keep-* rows
  // pass on stock and stay in the check file; 0^ of such a root is a written line (undef)
  ...["sign-sqrt-sin4", "sign-sqrt-2-minus-pi", "sign-sin4-pow-3-2"].map((k) => [`g830-${k}`, "0087-sign-even-root-constant-radicand.patch"]),
  // G830f1 (F532): gen.cc sign took exp(z) as 1 for any z with no literal i (sign(exp(sqrt(sin(4)))) = 1); the g830f1-keep-*
  // rows pass on stock and stay in the check file; 0^ of such an exp with a negative real part is a written line (undef);
  // 0^x of a non-real x with a positive real part was undef and is 0 (0^(1+i))
  ...["sign-exp-sqrt-sin4", "sign-exp-sqrt-2-minus-pi", "zero-pow-exp-i-sqrt-neg-sin4", "zero-pow-1-plus-i"].map((k) => [`g830f1-${k}`, "0088-sign-exp-constant-non-real.patch"]),
  // G834 (hunt 2026-12-07): moyal.cc binomial_icdf and poisson_icdf compared a double t with a long double sum (the tails wrong:
  // binomial_icdf(1000,1/2,10^-30) = 365, right 321); the g834-keep-* rows pass on stock and stay in the check file, but for the
  // negbinomial control, which needs patch 0010 (stock reads the double field of the exact 1-10^-20 as 0, and 0009's double is 1.0)
  ["g834-keep-negbinomial-3-0.5-1-1e-20", "0010-negbinomial-icdf-exact.patch"],
  ...["binomial-1000-0.5-1e-30", "binomial-1000-0.5-1e-20", "binomial-1000-0.5-1e-14", "binomial-1000-0.5-1-1e-17", "binomial-1000-0.5-1-1e-20", "poisson-1000-1-1e-15", "poisson-1000-1-1e-20", "poisson-10-1-1e-20"].flatMap((k) => [`g834-${k}-12`, `g834-${k}-30`]).map((id) => [id, "0089-discrete-icdf-exact.patch"]),
  ["g834-binomial-1000-0.5-1e-30-1-1e-20", "0089-discrete-icdf-exact.patch"],
  // G834 fix round 3: an irrational t (stock: 365, right 348) and a t equal to a cdf value (501, right 500)
  ...["g834-binomial-1000-0.5-exp-50-12", "g834-binomial-1000-0.5-exp-50-30", "g834-binomial-1001-0.5-0.5-tie"].map((id) => [id, "0089-discrete-icdf-exact.patch"]),
  // G848: usual.cc's double igamma returned 1 for a lower tail below exp(-37) (igamma(2,3e-13,1) = 1), the regularized igamma had no
  // MPFR path (unevaluated at Digits 40) and the unregularized one took an MPFR x below epsilon for 0
  ...["gammad-cdf-2-3-1e-13", "gammad-cdf-half-1-1e-20", "igamma-5-1e-8-reg", "igamma-5/2-1e-20"].flatMap((k) => [`g848-${k}-12`, `g848-${k}-30`]).map((id) => [id, "0090-igamma-lower-tail.patch"]),
  // G849: betad_icdf without the cut at 1E-13, by a bracketed Newton on the smaller tail (stock: 0 or 1 within 1E-13 of an end,
  // and a body value some units off in its last bits); G835's betad_icdf rows pass, the 30-digit ones too: the result is still a
  // double, now the one nearest the value, and pc() subtracts the expected value in doubles at Digits 40, which gives exactly 0.
  ...["1e-13", "1e-20", "1-1e-14", "1-1e-15"].flatMap((k) => [`g835-betad_icdf-2-3-${k}-12`, `g835-betad_icdf-2-3-${k}-30`]).map((id) => [id, "0091-betad-icdf-bracket.patch"]),
  ["g835-betad_icdf-2-3-0.5-30", "0091-betad-icdf-bracket.patch"],
  // G847: icdf(betad(a,b),p) is the same betad_icdf (stock: 0 at p = 10^-15)
  ...["12", "30"].map((k) => [`g847-icdf-betad-1e-15-${k}`, "0091-betad-icdf-bracket.patch"]),
  // G850: gen.cc gen::conj took a constant non-real only by its value as its own conjugate (conj(sqrt(pi-4)) = sqrt(pi-4), and
  // dot through it); the g850-keep-* rows pass on stock and stay in the check file
  ...["conj-sqrt-pi-minus-4", "conj-pow-pi-minus-4-neg-half", "conj-ln-pi-minus-4", "conj-asin-pi", "conj-sqrt-1-minus-sqrt2", "conj-exp-sqrt-sin4", "conj-times-self", "dot-sqrt-pi-minus-4",
    "conj-pow-50"].map((k) => [`g850-${k}`, "0095-conj-constant-non-real.patch"]),
  // G869, patch 0096: evalf of the kept sqrt(1/exp(n*acosh(-2))) takes the side of the rounding noise without it. Only the lines whose
  // pc() Digits shows that on a build without 0096 (each run alone); the other g869-* lines pass there and stay in the check file.
  ...["3-acosh-neg2-32", "5-acosh-neg2-12", "5-acosh-neg2-30", "5-acosh-neg2-50"].map((k) => [`g869-sqrt-inv-exp-${k}`, "0096-sqrt-inv-exp-negative-cut.patch"]),
  // G869f1: the same for k*exp(a)^n (k > 0) under sqrt, a fourth root and ln, without the patch's n62_exp_cut_form; the ln(1/exp(a))
  // and g869f1-keep-* lines pass on a build without it and stay in the check file.
  ...["sqrt-2-exp-3-acosh-neg2", "ln-2-exp-3-acosh-neg2", "pow-quarter-2-exp-3-acosh-neg2", "ln-exp-3-acosh-neg2", "sqrt-exp-3-acosh-neg2-cubed", "sqrt-pi-exp-3-acosh-neg2",
    "ln-2-exp-3-acosh-neg2-cubed"].flatMap((k) => [`g869f1-${k}-12`, `g869f1-${k}-30`]).map((id) => [id, "0096-sqrt-inv-exp-negative-cut.patch"]),
  // G871, patch 0097: normal's root of a negative radicand; the g871-keep-* lines pass on stock and stay in the check file
  ...["normal-cbrt-i-sqrt-neg2-12", "normal-cbrt-i-sqrt-neg2-30", "normal-4th-root-i-sqrt-neg2-12", "normal-cube-of-cbrt-12", "evalf-normal-free-x-cbrt-12"]
    .map((k) => [`g871-${k}`, "0097-normal-root-of-negative.patch"]),
  // G872, patch 0098: tsimplify keeps a square root whole (sqrt(sin(x)-2) was the other root at x=1); the g872-keep-* rows
  // pass on stock and stay in the check file
  ...["sin-minus-2-1", "sin-minus-2-2", "cos-minus-2-1", "cos-minus-2-2"].map((k) => `g872-subst-tsimplify-sqrt-${k}`)
    .concat(["sin-minus-2-1-30", "cos-minus-2-1-30", "sin-plus-2-4", "1-minus-sin-sq-2", "1-plus-tan-sq-2", "neg2-pow-x-2", "pi-exp-4i-1"].map((k) => `g872-subst-tsimplify-sqrt-${k}`))
    .map((id) => [id, "0098-tsimplify-root-branch.patch"]),
  // G872f1: the same for a ln, log10 or logb of such an argument (ln(sin(x)-2) was its conjugate); g872f1-keep-* pass on stock
  ...["ln-sin-minus-2-1", "ln-sin-minus-2-2", "ln-cos-minus-2-1", "ln-sin-minus-2-1-30", "ln-cos-minus-2-1-30", "log10-sin-minus-2-1", "logb-sin-minus-2-3-1",
    "exp-half-ln-sin-minus-2-1", "ln-x-three-halves-neg1"].map((k) => [`g872f1-subst-tsimplify-${k}`, "0098-tsimplify-root-branch.patch"]),
]);
// G122: Giac's exact answer is right (patch 0014), but pc()'s evalf of it at Digits 40 cancels the digits of a large k*pi
// (asin(cos(30!)) = -pi/2+30!-k*pi with k of 32 digits keeps about 7, -pi/2+10^50-k*pi none); Home raises the precision
// until the digits agree, so the golden gate checks these cases and the regression file leaves them out. G126: the same for
// 10^70-n*pi and 10^100-n*pi (an exact 0 at Digits 40), exp(10^-70)-1 (0 at Digits 40) and asinh(-10^-20) at 30 digits
// (ln(x+sqrt(x^2+1)) keeps about 20 of them at Digits 40).
// G879: n62-patched.cas read as one text (the icas way) stops at 920 pc lines in Giac's parser (921 gives a syntax error at the
// last line, whatever the lines are; 909 were there), so the cases below are left out of the regression file; their golden rows
// stay (the golden gate runs them). G879f1: its four rows made room for themselves: the 30-digit twins of two 12-digit rows each.
export const WHOLE_TEXT_LEFT_OUT = new Set([
  "g879-normal-sqrt-acosh-neg2-fourth-12",
  "g879-normal-cbrt-acosh-neg2-sixth-12",
  "g879-normal-cbrt-i-acosh-neg2-cubed-12",
  "g879-normal-cbrt-acos-pi-cubed-30",
  "g879-simplify-cbrt-acos-pi-cubed-30",
  "g879f1-normal-cbrt-neg-i-acos-neg26-small-30",
  "g879f1-normal-cbrt-neg-i-acos-neg26-large-30",
  // G857: the file is full (920 pc lines), so none of patch 0103's rows is a line of it
  ...["ci-1e-20", "ei-1e-20", "ei-neg-1e-20", "ci-1e-40", "psi-1p1e-20-gamma", "psi-1p1e-20"].flatMap((k) => [`g857-${k}-12`, `g857-${k}-30`]),
  ...["psi-1m1e-20-gamma-12", "psi-101-100-gamma-30", "ci-neg-1e-20-12", "ci-i-1e-20-12", "ei-neg-1e-20-i-1e-20-12", "ei-1e-20-minus-ln-12"].map((k) => `g857-${k}`),
  // G934: the value rows that fail on stock (patch 0111); its refusal rows make no line
  "g934-binomial-p1-npk", "g934-fisher_cdf-x-neg", "g934-binomial-p0-k-neg", "g934-negbinomial-p0-k-neg",
  "g934-negbinomial-p1-k0", "g934-negbinomial-p0-k1", "g934-binomial-n0-p0-k1", "g934-binomial-n0-p1-k0",
  // G929: as G857's, none of patch 0110's rows is a line of it
  ...["subst-raw", "proved", "subst-gt", ...["simplify", "normal", "expand", "texpand"].flatMap((k) => [k, `cas-${k}`])].map((k) => `g929-${k}`),
  // G938f1: as G857's, none of patch 0118's rows is a line of it
  ...["int-and", "int-not", "int-or", "limit", "limit-not", "limit-or3", "limit-or3-test", "subst", "subst-and"].map((k) => `g938f1-${k}`),
  // G902: as G857's, none of patch 0105's rows is a line of it
  ...["1e-13", "5e-13", "neg-1e-13", "i-1e-13", "1e-13-1i-13"].map((k) => `g902-si-${k}-30`),
  // G856f1: as G857's, none of patch 0104's rows is a line of it
  "g856-gamma-2-1e-10-12", "g856-home-evalf-gamma-2-1e-10-12", "g856-gamma-2-1e-20-12", "g856-home-evalf-gamma-2-1e-20-12", "g856-gamma-3-1e-9-12", "g856-home-evalf-gamma-3-1e-9-12", "g856-gamma-2.0000000001-12", "g856-home-evalf-gamma-2.0000000001-12", "g856-beta-2-1e-10-12", "g856-gamma-2-1e-10-30", "g856-home-evalf-gamma-2-1e-10-30", "g856-gamma-2-1e-20-30", "g856-home-evalf-gamma-2-1e-20-30", "g856-gamma-3-1e-9-30", "g856-home-evalf-gamma-3-1e-9-30", "g856-gamma-2.0000000001-30", "g856-home-evalf-gamma-2.0000000001-30", "g856-beta-2-1e-10-30", "g856-gamma-2-pi-1e-35-12",
  // G905: as G857's, none of patch 0106's numeric rows is a line of it
  "g905-simplify-sqrt-e-minus-3-diff", "g905-simplify-sqrt-pi-minus-4-over-sqrt", "g905-piecewise-sqrt-pi-minus-4",
  ...["arg-1-plus-i-acos-pi", "im-ln-1-plus-i-acos-pi", "sqrt-ln-1-plus-i-acos-pi", "arg-noise-sin2-cos2", "arg-small-cos"].flatMap((k) => [`g926-${k}-12`, `g926-${k}-30`]), // patch 0108
  "g940-if", // G940: as G857's, patch 0120's value row is no line of it
]);
export const CANCELS_IDS = new Set([
  "g116-asin-cos-30!-12",
  "g166-atan-tan-30!-30",
  "g122-asin-cos-1e50-12",
  "g122-acos-sin-1e50-12",
  "g122-asin-sin-1e50-12",
  "g122-acos-cos-1e50-12",
  "g122-asin-cos-1e50-30",
  "g122-acos-sin-1e20-30",
  "g126-asin-sin-1e70-12",
  "g126-asin-sin-1e70-30",
  "g126-asin-sin-1e100-12",
  "g126-asin-sin-1e100-30",
  "prec-zero-cancel", "g358-ln-1-tanh50-30", "g358-keep-tanh100-minus-1", "g363-pow-euler-gamma-800", // G358: 1-tanh(50), 1-tanh(100) are 0 at Digits 40 (Home climbs to the level where they are finite); G363: 1+euler_gamma^800 (1E-191 added) is 1 there (Home starts past 191 digits)
  "g126-asinh-neg-1e-20-30",
  "g616-keep-ramanujan-tiny", // G616: exp(pi*sqrt(163))-640320^3-744 cancels 30 of its 40 digits at Digits 40 (Home climbs past it)
  ...["approx-ln-1-tanh50", "ln-1-tanh800", "inv-1-tanh800", "inv-1-tanh1000", "keep-inv-1-tanh300"].map((k) => `g404-${k}`), // G404: as G358's, 0 at Digits 40 (Home climbs, to 980 digits)
  ...["exp-100pi", "cosh-300", "erfc-12", "exp-exp-7", "cosh-1000", "ln-sin1-5000-sq"].flatMap((k) => [`g403-pow-${k}`, `g403-pow-${k}-30`]), "g403-ln-exp-100pi", "g403-keep-pow-cosh-100", // G403: a tiny constant (1E-43 to 1E-750) beside 1 is rounded away at Digits 40, so 1 or 0 there (Home starts past its digits)
  ...["acos-sqrt-neg2-1e-330-minus-2", "acos-sqrt-neg2-1e-400-minus-2", "asin-sqrt-neg2-1e-330-minus-2", "asin-minus-sqrt-neg2-1e-330-minus-2", "asin-sqrt-neg2-1e-330-plus-2"].map((k) => `g325f1-${k}`), ...["evalf-asin", "evalf-acos", "evalf-acosh", "approx-acos"].map((k) => `g325f2-${k}-sqrt-neg2-1e-${k === "approx-acos" ? "400" : "330"}-minus-2`), // G325f1, G325f2 (evalf of the call): nested roots past MAX_EVAL_DIGITS (Home: from the argument's float)
  ...["ASIN-sqrt-neg2-1e-330-minus-2", "ACOS-sqrt-neg2-1e-330-minus-2", "evalf-ACOSH-sqrt-neg2-1e-330-minus-2", "evalf-arccosh-sqrt-neg2-1e-330-minus-2"].map((k) => `g360-${k}`), // G360: as G325f1's, spelt ASIN, ACOS, ACOSH, arccosh
  "g821-w0-1e-40-30", "g821-wm1-1e-40-30", // G821: the 10^-40 beside -1/e is rounded away at Digits 40 (pc() gives -0.99999999999999999997971, Home climbs to 60)
  ...["4.8-a", "4.8-b", "4.8-c", "4.3-c", "4.4-c", "4.9-c"].map((k) => `hunt-${k}`), // G509: sqrt(10^30+1)-10^15, 1-cos(10^-8), (1+10^-16)^(10^16), tan(pi/2-10^-10) lose digits at Digits 40; each is within half a unit at 80 (Home climbs)
  "g903f1-inv-2pow-fact10-plus1-12", // G903f2: Giac's exact 1/(2^(10!)+1) is a 1.09M-digit rational, and pc()'s exact g-e of it takes over 300 s (past the 120 s clock: User interrupt); the golden gate runs the row, the evalf of it passes in 0.1 s
  "g868-home-sin-exp-1e31-12", "g868-home-sin-exp-1e31-30", // G868: exp(M) up to 2.1E31, so sin of it at Digits 40 keeps 9 digits (Home climbs)
  // G928: Home's float path only; raw Giac cannot hold the exact 10^(10^8) these type (Exponent overflow), so pc() has nothing to compare
  ...["asinh-10pow2e8", "asinh-1e200000000", "asinh-neg-10pow2e8", "asinh-10pow17e7", "exp-asinh-10pow2e8", "keep-asinh-10pow16e7", "keep-acosh-10pow2e8"].flatMap((k) => [`g928-${k}-12`, `g928-${k}-30`]),
  "g928-keep-acosh-neg-10pow2e8-12", "g928-keep-asinh-tiny-12",
  "g938f2-or-plus", // G938f2: the 921st line; its golden row stays
]);
export const knownReason = (id) => (KNOWN_IDS.has(id) ? KNOWN_RULES.find(([re]) => re.test(id))?.[1] : undefined);

// G865: the patch a golden case rests on, the link that keeps it out of the check file: its own `patch: "NNNN"` (the first patch in
// name order with which the line passes, measured on builds of the patch prefixes) or its row in PATCHED_IDS. A patch header names
// backlog ids, not cases, so a control that stock gets right stays in the check file unless its row says otherwise.
const PATCH_FILES = readdirSync(new URL("../../engine/giac/patches/", import.meta.url)).filter((f) => f.endsWith(".patch"));
export function patchOf(c) {
  if (c.patch === undefined) return PATCHED_IDS.get(c.id);
  const file = PATCH_FILES.find((f) => f.startsWith(`${c.patch}-`));
  if (!file) throw new Error(`${c.id}: patch "${c.patch}" is no file of engine/giac/patches`);
  return file;
}

// G865, written known lines: Giac's double asinh and atanh of a small float are 0.0 (the ln form of 1+x cancels). Home and CAS do
// not take this path (patches 0026 and 0027 keep an exact argument unevaluated, and the app reads MPFR digits); a bug report all
// the same. Expected 1e-100: mpmath at 400 digits, asinh(1e-100) - 1e-100 = -1.7e-301 and atanh(1e-100) - 1e-100 = 3.3e-301.
// Digits:=12 is a line of its own: Giac reads the literal 1e-100 at the Digits in force when the line is read (40 from the line
// before would make it an MPFR float, whose asinh is right).
export const KNOWN_LINES = ["asinh", "atanh"].map((f) => [
  `// g865-${f}-1e-100-double (oracle: mpmath): Giac's double ${f} gives 0.0, right 1e-100`,
  "Digits:=12:;",
  `pc("g865-${f}-1e-100-double",'evalf(${f}(1e-100))',1/10^100,1/10^110);`,
]).concat([[
  "// g871-evalf-normal-cbrt-i-sqrt2-double (oracle: mpmath 2^(1/6)*(cos(pi/6)+i*sin(pi/6))): the raw rootof of normal((i*sqrt(2))^(1/3)) loses digits in doubles (F560)",
  "Digits:=12:;",
  `pc("g871-evalf-normal-cbrt-i-sqrt2-double",'evalf(normal((i*sqrt(2))^(1/3)))',9720806486198328/10^16+(5612310241546865/10^16)*i,2/10^12);`,
]]);
