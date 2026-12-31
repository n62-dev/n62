<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Background stream: extreme inputs (open bug lines)

**Status: open.** The backlog's "Background stream" lines, moved here as they stood on 2026-11-22 (coord, owner's yes: room in backlog.md's 20 kB). Same rules as the backlog's bug lines: each names its package or "no package"; a fix edits or removes its line here.

- **F231, no package (G340's reach, pass 160).** `normal((1+sqrt(1+2^(1/3)))^(1/3))` runs past Giac's clock, stock and patched: Home stops it, the CAS view waits its 600 s clock (r20 risk 2).
- **G816's rest, no package (nightly 259 C6; patch 0077 caps it).** Giac's `egv` of a 3×3 of large exact entries runs minutes for some inputs, seconds for neighbours: e^M of `10^-13*[[e,602/10^k,2],[3/10,π,7],[e+3/10,602/10^k+π,9]]`, then sin's eigenvectors, 2.9 s for k = 14 and 16, past 40 s for k = 15 and 17 (raw engine). Patch 0077 gives analytic_apply 10^6 checks, then the series answers; the cause in egv is not found. Family 3.
- **F195, G220 to G221f2 built.** Left (honest): a non-integer ν in Home `chisquare_cdf`, CAS `student_cdf` (error).
- **F210, fixed by G341 (run 1088).** Left: an e2e of `pasx` typed in R281's store sheet. Family 9.
- **F211, no package (pass 125).** Bound names outside G303's form, no capture (probed): `v` in nonsquare.ts shapeCodes, `a_`, `b_`, `d_` in emit.ts equalityTest; statenames.test.ts parses neither. Family 8.
- **F203 (G220; named limit).** `1-normald_cdf(0,1,20)` is ⚠ 0 (right 2.75E-89): the typed `1-` cancels.
- **F167's rest, no package (G160).** Not checked: patch 0018's double test for a base past 1E308. Family 3.
- **F90–F97 (G110's census; rerun `node tools/probes/find-census.ts <name>`).** Find's tier-1 functions on Giac's own examples, in Home and CAS. F93 is G168; F96 and F97 are G174. Family 5.
- **F96.** G174 built (run 983). Left: `GF(2,8)`'s K and g hold for the session only (after the tag: log the three-argument `GF`, quater.cc:336–374); a pre-G174 log may keep `lastgb`, `lastv`; `interactive_plotode` throws (not in Find, G111).
- **Flaky under load.** Golden `interrupt` (F128: runs 307, 909; due in `isTiming`); `units` (p95 7.93 ms, limit 5; reruns once, A51) and `invariants` (87.9 s in run 909, limit 60; in `isTiming`) beside the other lane; `steps` at ×8: G331's and G340's 2^(1/4) rows are in SPEED_KNOWN (G331f2); G325's row is still due in `isTiming`.
- **F61.** Two-argument `round`/`trunc` take x at about 18 digits (usual.cc `_round` multiplies at context0; patch pending, [archive/decisions-2026-10.md](../archive/decisions-2026-10.md) G71): past about 10^20 every digit is wrong under ⚠: `round(sin(10^30),5)` 0.47537 (right -0.09012), DEG `round(sin(10^50),5)` -0.99929 (right -0.98481); rows `g804-round-sin-1e50-12` and `g804-deg-round-sin-1e50-12` pending (`tests/golden/precision.yaml:1990-1991`). Family 4." Sources: oracle (sin(10^30) = -0.0901169019121, mpmath at 2100 digits; sin 280° = -0.984807753012208); derived (10^50 ≡ 280 mod 360).
- **F214, fixed by G331 (patch 0047, [r20](../archive/r20-decompose.md)).** Left: `alg_lvar` drops `ln(rootof)` (sym2poly.cc:405, r20 risk 1); `simplify` gives such an input back uncombined.
- **F243, no package (pass 168; run 1106).** Home `normal(sqrt(2^(1/3)+3^(2/3)))` and its `simplify`: one Giac call of 171–225 ms on the desktop (patch 0045's degree-18 rootof), about 8× that on the Tab One, past Home's 1.5 s clock (Stopped, or the input back). In golden-speed.ts SPEED_KNOWN.
- **F245, no package (G308; pass 171).** CAS `evalf(1+i/10^15)*x` shows `1.0+1e-15*i*x`: Giac drops a complex double factor's brackets (`(1.0+i)*x` keeps them), no mark; `evalf((1+i/10^15)^x)` too.
- **F246, no package (G308).** Digits 40 `ln(evalf(1+i/10^15))`: real part 5E-31, 10 right digits (Home's check catches it; CAS ⚠).
- **F187 (G188's view sweep, seed 20752).** Area's `romberg((e_/x^x),x,exact(0),exact(1))` at Digits 30 throws a C++ exception at a 525 MB heap (2 calls); the app's engine dies (G183 restarts it).
- **F188 (same run).** Area gives no answer in 45 s for e^(π^x), (e^x)^√x, √x^(e+x), x^x−e², e^(x^x).
- **F138 (G177).** CAS DEG `evalf(cos(atan(2*i)))` shows -1.37121078136E-60-0.57735026919·i after earlier golden cases (right -0.57735026919·i, as a fresh engine gives): state leaks between cases. Row `g177-cas-deg-evalf-cos-atan-2i` (pending). Family 2.
- **F483, no package (G793f1's report; pass 239).** At Digits 40 `lcm(-6,approx(4))` is -24.0 and `gcd(-6,approx(4))` is 1 (an MPFR float's gcd), where Digits 12 gives -12.0; Home shows ⚠ 0 -2E1. Patch 0065 leaves floats alone. Family 3.
- **F161, fixed by G154 (left, no package).** An underflow whose size Giac cannot state (`exp(-10^30)+exp(-10^31)`: no finite re(lnexpand(ln(e))), e^(10^-1000) is 0) shows ⚠ 0 again, as before G84; was "Underflow". Family 3.
- **F225, no package (pass 151).** `evalf(sqrt(-2+i/10^330))`, Home and CAS, is ⚠ 0 2E-126+3E-205·i (right 3.53553390593E-331+1.41421356237·i): Giac's evalf of its exact sqrt text cancels as in F224, past the double range. Flagged (the two precisions differ); likely fix: sqrt in contradictedCall (G325f2). Family 4.
- **F226, no package (pass 152).** At the steps stage's ×8 clock (run 1032) `evalf(acos(sqrt(-2)*10^-330-2))` showed ⚠ 3.14159265359-728.156455628·i (right imaginary part -1.31695789692), not a stop. Family 5.
- **F248, no package (G309).** Five wrong values (≈, ⚠ n), a pending golden `g309-*` row each (causes: G309's report).
- **F155, G141 (G137, G138).** Past `MAX_EVAL_DIGITS` (S20 the cure): `tan(1ᴇ1000)` ⚠ 1 with a wrong digit, right -0.863036686363. 14 nightly rows (8 from G309): `ln`, `√`, a power of 0.99…9, an `(e^{0.5+10^-k}-e^{0.5})·10^k` term, `tan(1ᴇ1000)`, a 10^-k term beside 1ᴇ±1000.
- **F482, no package (G622; upstream, low).** At Digits ≤ 14 raw `rref(evalf([[10^-13,2*10^-13,-1],[3*10^-13,4*10^-13,-1]]))` is [[0,0,1],[0,0,0]] (right [[1,0,1E13],[0,1,-1E13]]): in_doublerref; the CAS view shows the right one under ⚠ 0. Family 3.
- **F477, no package (G553's and G554's reports, low).** Giac's `_floor` still truncates a positive MPFR value at rounding noise below an integer (`floor(sin(1)^2+cos(1)^2)` = 0 raw and in CAS at Digits 40; Home 1 by onCut); a float matrix with float zeros (`exp(approx([[-30,0],[0,-30]]))`) shows ⚠, as Home cannot confirm a float zero. Family 3.
- **F478, no package (G790's fix round 1; raw engine, stock and patched).** `normal(sqrt(1+sqrt(1+2^(1/3))))` leaves `epsilon` at 1e-180 and `epsilon:=1e-12` does not reset Giac's context0 one: every later `is_zero(…,context0)` changes. At Digits 40 `det(approx([[10^-13,0],[0,10^-13]]))` is 1E-13 in a fresh engine, 1E-26 after that line; on stock the G790 product turned right (it hid F475 in giac-regress). Family 2.
- **F485, no package (G799's nightly, seed 20261125).** An exact integer past 400 characters (CAS `12^2+2^2000`) copies whole (docs/04 2.6) and Paste refuses it (paste.ts MAX_LENGTH 400).
- **F488, no package (pass 250; R885's rule, low).** A unit row's value is drawn down to σ's place with no bound: Home `(5 ± 1ᴇ-60) m` reads 5.000…0 ± 0.000…010 m (131 characters), `(1ᴇ300 ± 1ᴇ-300) m` 912 characters in plain STD (render/sigmaForm.ts powerOf: plain while the integer part fits the span drawn), `10^-3000` 6012; a longer σ meets groupDigits' quadratic cost (R904). The digits are right. Family 6.
- **F145, G183 (G120, G137, G138, G814; G815).** Nightly sweep hangs. Nightly 259 (11-28): 37 of 41 hangs are sin, cos or tan of an angle past the cap (e^{10!}, 3^{10!}, cosh(2ᴇ8)…): G814 gives ⚠ 0 at once (`g814-*`); CAS's lostCas skips its evalf (G815). Left: G138's 9 (mostly (√(a+10^-k)-√a)·10^k+b), 4 wasm traps in arctan, arccos; G309's DEG `tan(cosh(tan(…)))`; the sweep oracle drops a part of mpmath's acosh and acos of a tiny complex (G137's 2 rows). A273's first nightly (11-25): 33 hangs (sin, cos, tan of cosh(10!), e^{10!}, 3^{10!}) and an engine trap: raw `evalf(sin(sinh(602000000)),12)` aborts (wasm unreachable; G183 restarts it).
- **Nightly 298's sweep, no package (pass 300).** Home `log(tanh(2.5^9.81))` is ⚠ 0 (right: a negative number near 1E-6960, derived from 1 − tanh y ≈ 2e^(−2y), y ≈ 8013), marked; at 30 digits `(log(7)-√π)-tanh(7!)^asin(7)` shows -1.92735581089125919658595122475, right (derived: tanh(7!) = 1 − 2e^-10080), the oracle had no value; `cos(e^(10^8·[[0.2,5],[7,0.3]]))` at 30 digits traps the wasm (`unreachable`, F145's traps). `(0^(5!))^√(cos 10)` = 0 is G830. Night 296: `asinh(tan(e^(10!)))` hangs (F145); `linsolve(sin(approx(10^k·M)),b)` with a dependent row shows ⚠ 1E29–1E36 entries; a 1E-33 entry of `M·inv(approx(…1.5ᴇ22…))` is ⚠ 14 but right to 4 digits (the count is the matrix's, F73); inv(sin(M)) ≈ is G832. Family 3.
- **The hardening without a bug line:** r16's end mark (a 50,000-input sweep with no new false mark) is not met (pass 82); `tests/golden/sweep-nightly-known.yaml` (A44) holds the nightly sweep's open rows (F145, F155); the gate never reads it.
- **nr1114-be-2, fixed by G353 (patch 0049).** Left: Giac's weighted forms (misc.cc stddevmean) still sum x² in one pass: stored `L:=approx([1/10,1/10,1/10])`, `variance(L,[1,1,1])` is ⚠ -1E-62, `stddev(L,[1,1,1])` ⚠ 1E-31·i. Family 6.
- **G353's trace (no package).** Before G353 `stats1(L)` of stored floats was ⚠ alone, ≈ after `linreg(L,…)` (facts.ts inherited's check); cause not traced. Family 2.
- **G405's trace (no package).** Earlier golden cases change solve: after `g177-cos-half-atan-1+i-30` the pre-G405 engine gave `size(solve(x^3-3*x+2-10^-30=0,x))` 3 at Digits 30, a fresh one 2; not epsilon or Digits. G405's rows run `own: true`. Family 2.
- **Nightly 300's sweep (F524, no package; pass 303, seed 1796588425).** Home `ln(tanh(cosh(10)))` is ⚠ 0 (right: about −2e^(−2·cosh 10), near −1E-9566, derived as night 298's log(tanh(…))); at 30 digits `(asinh(12)+2^(10!))/√(ln 0)` is ⚠ 0 (float-error path), not refused (ln 0 has no value); at 30 digits `5√(cos(2ᴇ-15))` shows ≈ 5 where the 30-digit rounding is 4.99999999999999999999999999999 (oracle 4.999…99499…: the kept value rounds twice at a tie; family 6); `(asin(2)·π)^(2ᴇ3+e^(6.02ᴇ8))` traps the wasm (`unreachable`, F145's traps); `asinh(cos(cosh(10!)))` and `tan(acos(1.05))^((e^(10!))^e)` hang at 30 (F145). The rank row is G833; casback's 2 are G831; the view sweep was skipped (host-cpu).
- **Nightly 303 (F531, no package; pass 305).** Sweep (seed 1796639601): Home shows 0 for `arccos(tanh(7!−2))` (RAD, DEG) and `ln(tanh(7!))·π`, `ln(tanh(7!+2))`, the ⚠ 0 family of F524 (right: about 2e^(−5038), −2e^(−10080)·π, derived; the oracle has no value); DEG `inv(sin(approx([[1.05,7!],[0,10!]])))` shows a matrix where sin(M) is singular (sin 10!° = 0), ⚠ unaudited; four hangs at 30 or 12 (F145). The rank rows are G845. View sweep (seed 20794): Root and Solve on x/(5/x) say Home refuses f(0); DEG `inv(cos(M/10^14))` is ≈ in Home, ⚠ in CAS (G799's marks). Casback: `simplify(tanh(ln x))` gives (x²−1)/(x²+1), not equal for x < 0 (Giac's domain, P5). Entry sweep: R989.
- **Nightly 339 (F573's rest, no package; pass 341, sweep seed 1797443384, view sweep 20803).** Hangs: `(asin(2.5)+0.3)^(e^(2ᴇ8))`, `(5/acos(π))^(cosh(2ᴇ8)-5)`, `5^(1.5ᴇ3)^(10!)+…`, `sin(e^M)` with a 10! entry. No oracle value: five `0^z` (G830f1's 0, F559), `cos(12)^(e-10!)` (1.12E267561), linsolve of `sin(10^9·M)`. Home ≈ against CAS ⚠ on `cos(10^15·M)` (entries to 2ᴇ22). Plot's double 1E-15 against Home's exact 0 for `x·π·sin(π)`. Root at `cos(log(x))`'s 3.57E-310: Home refuses the subnormal. Nightly 336 (seed 1797319454) had the same kinds.

## Older lines without a package (passes 303, 305)

- **R183f1's gaps (pass 211):** a name typed with no folder chosen is kept; a later folder holding another device of that name is written over (sync/device.ts deviceName returns a kept name unchecked): a folder's first write must tell this device's files from another's (a record of its writes, sync/record.ts). A refused rename to a prefix of its own name says "Another device" (syncRows.svelte.ts rename1).
- **R201's leftovers (pass 211):** Delete does not say which pad cells or slots hold the unit; Made of and the list show Find's ids (ownUnitsText.ts ofText), only kg, m, s tested back.
- **G223f1's find (pass 146):** a stored catch(e) prints as catch(exp(1)).
- **Load in the gates (pass 231; G782f1, G783, G577):** the golden steps' ×8 clock rows `g331-simplify-f214-12`, `g325f1-acos-…`, `g618-sum-…` sit in golden-speed.ts `SPEED_KNOWN` (host load): a real slowdown there goes unseen; numeric.ts's other lone fallbacks (agreed's `once`, doubleFallback) still show a clock-stopped read's partner alone (G783 retried floatFactsOf's only). Family 4.
- **Showcase s8 (pass 242, SHOWCASE=1 only):** "5 kg in lb" times out before its unit result (ec6ab5b1, before R927); E and U pass.
- **groupDigits is quadratic (R904, pass 243):** render/home.ts's integer pattern took seconds on 10⁵ digits; R904 bounds the notice only. Can a row reach that length? Family 6.
- **Flaky persist.spec.ts kills with no key pressed (R302):** at 16 workers the kept line's read outlasts `EntryController.load`'s 1 s cap (R339 waits longer only while a key waits); in the quiet project: R302's (R840f2), R255's (A281f1). No package unless a device shows it.
- **Pass 286:** `tools/giac-regress/run.mjs` lists patches to 0070 only (G560). A ⚠ 0 repeated root of float coefficients shows the rejected Newton step: `expand((X-evalf(1/7))^3)=0` "0.03", was "0.1" (G600).

## Lines without a package moved by Opus pass 311
- **F183, no package (G171's report).** `p(A)^2` (`A:=[[1,2,3]]`, `p(M):={local t; t:=M; return t;}`) is ⚠ 14, not refused: a program with a local has no known body. Fix: a `pure(name)` in Bodies (writesThrough false) so its call is evaluated.
- **F85, no package (G102's Not done; cost only).** A Home input with chips is parsed twice per Enter (G100); the parse is its own bridge-2 call, so G102 could not fold it.
- **F207, no package (G173's Not done).** A matrix inside a set, a coefficient vector or an equation keeps Giac's word (`set[matrix…]`, `poly1[matrix…]`, `matrix[[1,0],[0,1]]=x`). Family 1.
- **F215, no package (G328's rest, run 1033).** A name set beside the result keeps the line's ⚠ after a decision or inexact chip: `(A:=5)*floor(sin(10^100)*10^12)`. Family 1.
- **F209, no package (G179's Not done).** A stored ≈ float through a user function is ⚠: `H:=evalf(sqrt(2))`, `f(t):=t`, `f(H)` (why: f unaudited). A rule needs care: such a line can still rest on an unaudited decision (`when`). Family 1.
- **F198, no package (named limit).** `1/0`, `tan(90°)` show `infinity` unmarked; `0/0` is refused (G168).
- **F492, no package (G403f1's report).** `literalStart` throws RangeError on a power tower `2^2^…^2` of 10000 carets, phase-1 too: giacPrint.ts `operandEnd` recurses (via `powersIn`, `constantPowers`). Fix: a stack, or read as too deep (⚠). Family 6.
- **F309, no package (T2; owner: after the tag).** Home σ is first order only: a chip at a stationary point loses σ, near a pole it is too small, never ⚠.
- **F310, F316, F317, F319, no package (T2, low).** linterp refuses an x inside the table when the end check needs > 40 digits; Ans and the last chip are two σ inputs; `floor(evalf(pi,3)*1000)` = 3139 with `=`; weights summing to 0 give `infinity` unmarked.
- **Rootof parts draw from Giac's generator, no package (family 2; G624f1, pass 297).** Home's exact path asks re() and im() of a rootof (`numeric.ts` splitParts), which draws from Giac's random generator: Home `r:=solve(x^3-x-1=0,x)` moves `rand()`, and a later call whose Giac routine restarts at random can change (CAS `normald_icdf(10^-300)` gave undef; Home polishes it, G44f2).
- **F357, no package (T4, S14).** Function Symb: Enter keeps the line on F1 (the owner's G2 check).

## Lines of the night review of 2026-12-08

- **Nightly 259, extreme reach:** `cos(x+10^22)` and a stored 2ᴇ22 still plot flat: R948 flags literals only; Giac's double `cos(1e22)` 0.8367, right 0.5232 (std::cos, the build's libm; no road reaches it since G812).
- **Casback 268:** inv, linsolve of a near-singular matrix ×10^±7, ±13 break the law (G809). Giac (no package): simplify(9.81^factorial(n)) 15 s at 8, >130 s at 9, `…(10)/exp(0.3)` never (G820 skips them); seed 20787's simplify((asin(e)/pasdeg)^(0.3^x)) over 300 s, still asked (the budget stops the run).
- **F462 (G814–G814f2 ✓).** Left, past the cap: a periodic call in a list or matrix (each element deaf; purge(g,h)), a user function's body, `exp(i·X)`, a negative base's power, a store past powLimit (g:=tan(3^(10!)), 8 s); CAS after G815f1: floor, sign, a test, a store on one (deaf guess). Family 4.
- **F480 (G811's rest).** Home RAD 12 `sin(e^[[3.7,10,9.81],[1.5ᴇ3,2.5,5],[π,1,6.02ᴇ-15]])` refuses (right -0.44167507629): at P = 40 the rounded e^M gives an undef sin and Home's ladder stops there (`g811-sin-exp-rad` pending). After the tag (pass 263: a refusal, no wrong value). Family 3.
- **F514 (G821's rest).** CAS `approx(LambertW(-exp(-1)+10^-20))` at Digits ≤ 14: -1 ⚠ (a double argument; 0084 is MPFR only). At the branch point 0084 reads z's rounding: CAS `approx(LambertW(-exp(-1),-1))` -1-9E-21·i, Home `LambertW(-exp(-1),-1)+1` -1E-340, both ⚠ (right -1, 0). Family 4.

## Lines without a package moved by Opus pass 313
- **F534, F535 (pass 307, nightly 305).** F534, no package: RAD 30 `ln(tan(e^(5!)))` drops its imaginary part π (tan(e^120) = −2.1434, family 3); `ln(tanh(7!+0.001))` and `acos(tanh(6140))` show 0 (right −4.09057ᴇ−4378 and 5.40644ᴇ−2667, mpmath at 9000 digits). F535, no package: casback's check calls `simplify(tanh(ln(x))) = (x²−1)/(x²+1)` wrong at x = −0.7; it holds (tanh has period iπ): the check learns it.
- **F540 (pass 310, G835's rest).** `string(gammad_icdf(2,3,10^-13))` shows "0"; patch 0089's 100000-step walk refuses `poisson_icdf(2*10^5,1/2)` where Giac answered. Package: [G862](../shifts/packages/G862.md).

## Lines without a package moved by Opus pass 318
- **F533 (pass 307, nightly 305).** After G832f1: the sweep's `(e^(M/100))^2` [1,1] shows ≈ with 30 digits, right to 9; the view sweep's DEG `inv(cos(M/10^14))` is ≈ 12 digits in Home, ⚠ 5 in CAS (G832's family; seeds 1796678431 and 20794).
- **F545–F547 (pass 313; no package).** F545 (G832's rest, family 4): the float-timeout path reads only a literal's floats at each precision; a matrix made by a call or a stored name beside a float outside a literal (`inv(sin(M+0.1))`, M stored) still shares Giac's doubles. F546 (G846's rest, family 3): a decision over a forward cdf (`floor(10^20*student_cdf(…))`) is Giac's double, not icdfDecide.ts's check. F547 (G848's report): CAS's ⚠ count of an unaudited evalf compares MPFR with Giac's 12-digit print: `evalf(gammad_cdf(1/2,1,10^-20))` at 30 is ⚠12, right to 30 (Home ≈).
- **F552 (pass 318, G847f1's report).** A `<` or `>` test over a user function that hides a polished inverse call (recursive, a string in its body, or storing a global: `g847pr(10^-13,2)>0`) shows Giac's cut verdict, false, under ⚠ (right true); `==` and `≠` there are refused by G847f1. Refusing it as G846's tie is a package of its own. Families 3, 5.

## Lines without a package moved by Opus pass 328
- **F553 (pass 320, G527's report; no package).** Giac's evalf of a rootof with a wide root spread is wrong: `evalf(solve(x^3-10^22*x+1=0,x))` is ±6.57e29 at 12 digits, ±2.08e13 at 30, right at 60 (roots ±1e11, 1e-22); Home and CAS `approx` show ≈ {-1E11,0,1E11}, the root 1e-22 as 0. An item for the next Parisse email (P19). Families 5, 3.
- **F221 (G322; pass 141).** An inequality's bound shows as Giac's rootof: `solve(x^3-x-1<0,x)` is `{x<(-rootof(…)/54)}`, not x<1.32471795724. After the tag.
- **F196, G301 built.** CAS DEG reduces a constant's `pi/180` quotient; a free name or Home keeps it, 5+ `sqrt` are slow (open).
- **nr1116-vg.** Left: a tiny value in a name, or one the double cannot size (S20).
- **F73 (lists, strings: G172).** A list or matrix element only a double values shows its number with ⚠ (longer than 32 elements: Giac's text). Left: `hasFloat` reads `1..3` as a float. Families 5, 6.
- **F493 (G550).** The unit view refuses `W!` and `factorial(G·1ᴇ11)` ("could not evaluate") where Home carries σ; a true/false of a σ input (`W>700`) gets no ⚠. Families 8, 1.
- **F400–F414, F425–F442 (T6's hunts, 2026-11-16; evidence in each package and `../drafts/2026-11-16-ultra/t6a/`, `t6b/`).** unpackaged: F409, F410, F413, F430, F439; F440 stays Giac's (owner).

## Lines without a package moved by Opus pass 341
- **F548, F549 (pass 316; no package).** F548, A298's seed 1796857300 (`.tasks/2148-a298/`): Home hangs on `asinh(tan(e^(10!)))`, `cos(e^([[10!,7!],[10,0]]))` and `(sin 12)^(e^(2ᴇ8))` (G814f2's guard misses them; family 6), and `sqrt(ln(tanh(7!)))`, `acos(tanh(6023.7))` show ⚠ 0 (right: tiny, nonzero; the ⚠ 0 family). F549, same seed: the sweep oracle's novalue for 0 to a complex power with real part > 0 (`0^asin(π)`; Home's 0 is right) is the oracle's: six rows; its `linsolve(e^(approx(10M)),b)` ⚠n row joins F533.
- **F557 (G864's rest; no package):** `int(x^(5/3)*exp(x),x,0,2)` −11.00 ⚠ (right +11.00; Giac's igamma); CAS `solve(sqrt(x^3)=-i,x)` gives (1+i·√3)/2 (none is right), `=i` 2 of 3 roots. Giac's, phase-1 too.
- **F558 (G850f1's report; no package):** CAS `sqrt((x+sqrt(pi-4))^2)` is `sqrt(-pi+4+x^2)`, the modulus, not the root.
- **F564 (G872's rest, pass 331):** `tsimplify(ln(sin(x)-2))` at x = 1 is the conjugate (F442's cause): G872f1 done (patch 0098). No package: raw `normal(sqrt((y-2)/exp(i*x)))` writes sqrt(n/d) as sqrt(n·d)/d (a real d only); raw `simplify(sqrt(sin(x)-2)+sin(x)+cos(x)+tan(x))` overflows the engine's stack; raw `tsimplify(sqrt(asin(x)-2))` gives no answer in 40 s.
- **F565 (G870's rest, pass 331; no package):** realroot isolates to an absolute width, so raw Giac has few right digits for a root far below 1 (`solve(x^5-10^40*x+1=0,x)`'s 10^-40: 3 digits at Digits 40); Home marks it ⚠0, so no wrong digit is shown.
- **F575 (G857's report, pass 342; no package):** `evalf(Ei(1))` at Digits 170 does not return, on phase-1's engine too: Ei's series stopping bound 10^(-2·Digits) is a double and underflows to 0 (patch 0103 avoids it below 2^-20 only). Family 6.

## Lines without a package moved by Opus pass 342
- **F569, F570 (pass 335; no package):** F569 (G874): a CAS row's unit note says "Home has no units" (`history.unitDropped`), Home's words. F570 (G878's rest): patches 0021 and 0052's `recursive_normal` proofs, unchecked for 0100's cut-short reading.
- **F563 (G871's second case, pass 331; the first is G879, fixed; stock and phase-1):** Home `evalf(subst(normal(x*(-sqrt(3)-i)^(1/4)),x=1))` ⚠ 0.7+0.9·i (right 0.94346143699−0.72394342272·i; a free name's rootof evaluates to another root). Family 4.

## Lines without a package moved or filed by Opus pass 344
- **F555 (patch 0094, pass 325):** Giac's `re` and `im` of an integer power of a non-real constant expand it binomially: `sign((sqrt(2)+sqrt(pi-4))^1500+1)` is Stopped in Home (before 0094 a false `= 1`), raw 22 s and 5 MB at n = 3000; G850f1 keeps conj off that path. Family 6.
- **F572's rest (R1024's and R1046's reports, read from the code, untested; no package):** Paste and Help in an open sheet wait through `holdKeys`, which does not hold the sheet's own keys; and `lazy()` has no cap, so after Esc closes the sheet during a Shift + 9 palette load that neither finishes nor fails, the keys for the line wait until it does. Family 7.
- **Nightly 347's extremes (`.tasks/nightly-2026-12-18-347.md`, sandra 12-18, traced on `72d281fb0`; after the tag):** seven huge-argument hangs (`exp(sinh(10!))^…`, `arctan(cos(cosh(10!)))`, `arcsin(tan(sinh(10!)))`, `tan(tanh(2)^(2−2ᴇ8))`); `rank(exp([[7!,3.7],[7,π]]))` ≈1, rank 2 (condition about 1e2181); a plot NaN at the isolated point of `cos(x)^e^{6.02ᴇ22}` (JS `1**Infinity`); entry v1, DEG `6·tan(39817·asin 6)`: Giac's own reading is undef, the app's −6i is right (mpmath 2.6285…e-85753 − 6.0j); b6g `tmpl:mixed alpha+math d6 ⌫` shows `B□` and the next ⌫ removes the fraction (a letter then a digit in a mixed number's whole part; digits alone are fine).

## Lines without a package moved by Opus pass 352
- **F582 (G844f1's report, pass 349; no package):** Extremum answers the opposite kind at a root of f′ where f″ is 0 and f turns again within 10^-6 of it: `x^6-10^(-14)*x^4` from 10^(-9) on -3*10^(-8)..3*10^(-8) answers min at (0, 0), where 0 is a local maximum (the side test G601 in `analysis.ts` keeps its fixed distance max(|x|,1)*10^-6). Silent, no mark; reach: a contrived function. Known limit.
- **Nightly 352 (coord, sandra and sofia; `.tasks/coord-n352-sandra.md`).** (1) Giac's float complex multiply loses the imaginary part when the real part is far larger: Home `((9.81^(10!))+acos(12))^abs(10)` ≈ …−104528.126807·i (right +8.86638389033293E32387117); raw `im((1.0e40+3.0*i)^2)` = −9 at Digits 30 (right 6E40), `im((1.0e14+3.0*i)^2)` = 0 at 12, and gradually: `im((1.0e20+3.0*i)^2)` = 5.99999999998617976823E20 at 30 (11 digits); both precisions agree, so the check confirms it; only the float path (`approx(...)` and CAS `evalf` are right). Guard after the tag: ⚠ with no count when a part is below the other's last working digit, plus a mid-ratio row; Giac source (gen.cc) for the Parisse email. (2) G809's family: `linsolve(exp(approx(10·M)),b)` shows ⚠ 14 with 9 right (condition 9.4E31; Digits 40 and 60 differ at the 9th digit). (3) `(cos(√3))^(10−cosh(1.5ᴇ8))` hangs (family 6).

## Lines without a package moved or filed by Opus pass 353

- **R315's edges:** a name stored with a unit whose slot is emptied reads as a pure number without R121's note; such a name as an integral's variable or before a bracket gets a slot the parser may refuse; as a sum's or a limit's own variable it gets no slot on its whole line (R315f1; pass 290: read as pure, with R121's note, nothing refused).
- **R970's rest (pass 304):** dead exports and copies in files that queued rows name (by file and row: R970's report, `cd6e89cac`); one package once those rows merge. `sync/queue.ts` keeps its own count: an import of `state/isCount.ts` makes it a chunk past the start pin.
- **Solve is slow on a loan equation (G534, pass 340):** `1266.71=250000*(r/12)/(1-(1+r/12)^(-360))`, guess 0.05, takes 30 s through `host.solve` (kind one) against 2 s through `solve1` on a fresh engine. (the answer is right); hunt-5.3 waits for it.
- **Giac text on the main thread (G407, pass 340):** `clipboard/python.ts` `valueOut` (18 lines) and `pySigma.ts` `floatText` read Giac's print by regexp; move them into `engine/giacPrint.ts`. `state/resultItem.ts` `readsWordOf` scans a row's stored Giac text: the worker sets `readsWord` beside `programs` (`host.ts`). Gorge, a package each.
- **A review's probes skip typecheck (pass 292):** review 12-04 merged `tools/probes/review-1204` imports of its worktree; phase-1's typecheck was red until G578f1 (7b840c61c). Its merge should run probe-imports.
- **R948's gap (pass 353):** the Plot of `sin(x+10^22)` draws with x lost next to the number and no ⚠ (at x = 1 it draws -0.852, Home gives -0.0202): `hugeAbsorbsX` (`app/src/apps/function/compile.ts`) sees a typed literal ≥ 2^53, not a power. Family 6.

## For the next Parisse email (filed by Opus pass 354)

- **Giac degree mode, complex `asin`/`acos` (R1058; reproduced by pass 354 on the engine of 16701ce3d):** with `angle_radian:=0`, `evalf(asin(25515*tan(1)),30)` = 89.999999999999990905-646.479263733*i (tan(1) taken in radians); `evalf(asin(25515*evalf(tan(1),30)),30)` = 90-389.155357776684961940*i (right; mpmath). `acos` the same. The app computes in radians (R64), so no user sees it; the entry sweep's checker evaluates the argument first (`app/test/entrysweep/value.ts`).

## Lines without a package moved or filed by Opus pass 357

- **F560 (G871).** Raw Giac at Digits 12: the rootof of `normal((i*sqrt(2))^(1/3))` evaluates to 0.972080648623+0.56123102416·i (right 0.972080648620+0.561231024155·i), digits lost in doubles; the app confirms 10 of 12 digits. `tools/giac-regress` `g871-evalf-normal-cbrt-i-sqrt2-double`, golden `g871-normal-cbrt-i-sqrt2-12` (pending). Family 5.
- **F576 (G844's rest, pass 343; after the tag, honest refusals "1 sign change(s) without a root"):** `sign(x−√2)` stays refused (no exact candidate) and `floor(x)−x/2` from 1.5 misses its touch root 0; Extremum of `floor(x)` from 0.5 answers (0.5, 0) as an inflection and prints `f(0.5)=0` where f′ is 0. The text baseline is one too high for `find/finder.ts` and `units/factors.ts` (G829's report: `npm run gate -- --update-text-baseline`). Family 3.
- **F640, no package (nightly 356, sweep seed 1798218794; `.tasks/nightly-2026-12-25-356.md`).** (1) A mark that claims too much: DEG 30 `linsolve(sin([[1,0.1,10!],[6.02ᴇ3,0,3!],[π,7,1]]),[[π],[12],[5]])` shows ⚠ 14 -1237.410757411 in [1]'s real part; the sweep's oracle gives -1237.41075739673 (11th digit; not re-derived by the pass). G809's family, as nightly 352 (2). (2) Engine crash, `unreachable`: `(arccos(12)^cosh(6.02ᴇ8))^tan(10)`, RAD and DEG. (3) Hangs (family 6): `sin(tan(e)^(e^(10!)))`, `sinh(arcsin(e)^(2ᴇ8))`, `arccos(3.7·π)^(10!^10!)`. Its casback, view and unit sweeps did not run (host-cpu).

## Filed by Opus pass 358

- **F642, no package (G922's report, after the tag).** The capture check does not see a function that a running program defines or keeps in a variable, one that another call or an operation gives (`f+1`, `f@@2`, an `unapply(…)` written as an argument), or an expression typed in Solve or Units: there a bound name may still be captured, exact and unmarked. Families 5, 9.
- **F643, no package (G913's report).** `map([M],det)` and `apply(det,[M])` of a non-square M still pad (`map([[[1,2,3],[4,5,6]]],det)` is `[-3]`, unmarked). Family 5.

## Moved by Opus pass 360 (from the backlog, word for word)

- **F578 (G522's sweep, `SWEEP_KNOWN`; no package):** a removable singularity comes back as a root at scale 1000: `sin(V/L)/(V/L)=1` with V in m (guess 2000, or `sin(V/L-sqrt(2))/(V/L-sqrt(2))=1` from 1000) and L = 1 km gives a root, the plain case (rows `g823-sinc-hole-2`, `g823-sinc-hole-sqrt2`) "no root found"; G823's check does not hold at scale. The sweep lists both rows; fixing the solver cuts the list.
- **F579 (G522's sweep, `SWEEP_KNOWN`; no package):** `10^(x/1000)=10^250` and `2^(x/1000)=10^200` from 1000 give "no root found", the root (250000) exists; the search does not reach it before double overflow (rows `g842-pow10-overflow`, `g842-pow2-overflow` at scale). The sweep lists both rows; fixing the solver cuts the list.
- **F567 (G533's `pending` row, pass 335; no package):** `floor(asin(1)*2/pi)` is refused as undecided (the value is 1; raw Giac says 0).

## Lines without a package filed by Opus pass 361 (after the tag)
- **Nightly 360 (`1eb35ac30`, `.tasks/nightly-2026-12-26-360.md`, seed 1798311332):** sweep 9 new; casback and the later tools skipped (host-cpu). Six huge-argument hangs (F145); `rank(e^M)` ≈ 1, right 3 (F548's kind); `linsolve` with an `approx()` matrix of 2ᴇ22 beside 10^-9 shows ⚠14 with 10 right digits (F533's row).
- **F652 (same run; reproduced on `b34a49c93`):** DEG `sin(cos([[5,1.5ᴇ-3],[10,π]]))` ends in "memory access out of bounds" at 12 digits; RAD answers, and so do the nearby matrices tried (`[[5,1.5ᴇ-3],[10,3]]`, `[[1,2],[3,π]]`). Cause not looked into. Family 6.

## Opus pass 362
- **G856's step 2b (pass 342; no package; after G855 and G856f1):** a double next to a pole of Γ, ψ or Beta draws the mark alone by G855's rule, the call from the bridge's tree (rows `g856-keep-psi-2-1e-10-*`); beside it, `evalf(Gamma(-2+10^-10+i*10^-10))` shows 2499999984.17-2499714556.82*i ⚠ (right 2500000000.46-2500000000.0*i, mpmath). Family 5.
- **F559 (nightly 327, `.tasks/nightly-2026-12-13-327.md`):** the sweep's 6 hangs, `12^√1.5ᴇ8` (oracle's cap) and Area's `sinh(x)/9.81^(7!)`.
- **F655 (pass 362, seen on `1c9d9e56d`; no package):** Function does not index a stored list: with L = {1,2}, `L(1)·x` is "not a number" in Num and not drawn, where Home's `L(1)` gives the element (R630). Nothing silent. Family 8.

## Opus pass 363
- **F645 (R1059f1's report, pass 359; no package):** a changed non-`.ts` file under `app/test/` (entrysweep's README.md) blocks the known-flake rerun (`rerunnable`, app/scripts/pipeline-logs.ts); a `.md` should not.
- **F641 (pass 358, G914's rest; no package, after the tag):** a lost σ is ⚠ on its own row only (docs/04 2.4: on each that reads it). Home `[G,2]` is ⚠, its Ans × 2 ≈ (`chipOf`, state/results.ts:111, passes no warn); a Home σ name in CAS, and `f(2)` of a CAS `f(x):=G*x`, read ≈; Home `G·x` has no mark. Family 1.
- **F657 (R1080's rest):** in a `.tex` export a line-entry row keeps its one-line `^` as `\char"5E`, and an ᴇ exponent after it gets no bracket: `3^2ᴇ1` (Home: 3^20) is written `3\char"5E 2\times10^{1}`, which reads as 3²·10; the value beside it is right. An ᴇ base before a one-line `^` is refused by the parser, so only an error row has it. Fix: `\char"5E` before the number counts as `÷` does in E_NUMBER (`app/src/clipboard/plaintext.ts`). Family 7.
- **Nightly 362 (`dc787b137`, `.tasks/nightly-2026-12-27-362.md`; seeds 1798355018, 1798355753, 20814; pass 363).**
  - Sweep, 8 new: F658 (G926); four huge-argument hangs at 30 digits (F145: `(24-12e)^(asin(10)-e^(2ᴇ8))`, `cos(e^([[π,0],[0,2ᴇ8]]))`, RAD and DEG); `rank(e^(10^3·M))` ≈ 1, right 3 (F548's kind); `linsolve(sin(approx(M)),b)` with a dependent row in M, RAD and DEG: ⚠ unaudited, entries to 1E44 (night 296's kind).
  - View sweep, 23 new: CAS hangs on `1.05^(10!)·log(x)` (F145), where Home answers ≈ and CAS ⚠ with the same digits; Area of `cos(e^(7!))` is ⚠ with no digit. By hand beside it: Area 0 to 1 of `x·cos(e^200)` shows -0.493634712347 (right 0.289309780364), ⚠ with "Romberg and Gauss quadrature disagree"; family 4.
  - Entry sweep, left of 5: line entry `∂/∂`, 0, xʸ, ◀, ⌫ ⌫ leaves a bare `^` (F571's kind); a two-script atom with no base loses four digits to one ⌫ (F586); `8`, x⁻¹, ⌫, ▶ ◀ does not come back to its place, as ◀ steps over a key's exponent (R1068, the owner's Q4): the c2 check should know that rule.

## Opus pass 364 (reports of G905, G906, G916, G918; `84b4e21b3`; no package)
- **F659 (G905's report; `or` fixed by G938f1's patch 0118; `xor` left, probed by pass 388):** Giac's `xor` reads an open test as true: Home and CAS `0 xor (x>3)` answer 1, exact and unmarked (right: `x>3`), and `piecewise(x==2 xor x>3,5,x)` is 5. Reached by Giac text only (a program, a condition): the XOR key writes it with `and`, `or` and `not`. Families 3, 5.
- **F660 (G918's report):** CAS `approx` of a periodic function of an angle past the cap reads rounding noise and may confirm a digit of it: `approx(cos(exp(10!)))` in RAD shows -1 with 1 digit confirmed after 17 s, right 0.872324513015 (mpmath, 1.576 million digits); in DEG `approx(abs(cos(exp(10!))))` shows a digit under ⚠ with none confirmed (right 0.998872063367). Home refuses or shows ⚠ 0; CAS without `approx` stays exact (G815). Fix: the `approx` path asks `angleTooBig` first, as `degValue.ts` does. Family 4, F462's rest.
- **F661 (G905's report):** CAS `simplify(sqrt(ln(2)^(1/3)-1)/sqrt(1-ln(2)^(1/3)))` gives no answer in 60 s (Home answers `i`, right, in 0.3 s). Families 5, 6.
- **F662 (pass 364, G916's rest):** in Units a division by a power keeps the SI unit: `1/(3 km)²` is 1.11111111111E-7 1/m², where `(3 km)⁻²` is in 1/km² (`powerOf`, `app/src/units/formulaText.ts`, leaves a power below a ÷ out). The value is right.
- **G905's reach:** patch 0106's warning (an equality of two constants nothing decides) is read by Home and CAS; Function, Plot, Num and Solve take Giac's `false` as before. Also from G906's report: with A the product of `g906-keep-guard-root34-product`, Home `A+1` (right 0) shows 2E-679+3E-680·i, ⚠ with no digit confirmed.
- Moved from the backlog word for word:
  - **F654 (R1069's rest, pass 362; no package, after the tag):** line-entry x² or xʸ after an operator (`2+`, a sign) still writes a bare `^`, where textbook shows □; Enter refuses it. Family 7.
  - **F644 (pass 359, R1063's rest; no package):** line entry ⌫ on a DMS before a `^` still leaves it bare: `1°2′3″`, x², ◀ ◀, ⌫ ⌫ ⌫ gives `^2`; x² on ∫'s empty dx box, then ⌫, leaves `2`. Both as before R1063. Family 7.

## Opus pass 365: moved from the backlog word for word (F581, F637, F587)
- **F581 (G906's rest; no package):** Giac's `normal` still picks the joint root of square roots of negative constants without their values where there are three or more radicands or unrelated ones (`normal(sqrt(pi-4)+sqrt(pi))` loses its imaginary part; two pairs in one expression stay wrong too), and some pairs beside a third root (`normal(sqrt(2*(4-pi))/sqrt(pi-4)*sqrt(-2))`). CAS `simplify` gives 1 for a product of two quotients of 3/4 powers of opposite constants (right -1; Home guards it, golden `g906-keep-guard-*`). Patch 0107 can leave a long CAS form (`normal(sqrt((-1/3)*(4-pi))*sqrt((1/2)*(4-pi)))`; `evalf` of it takes 28 s, 7 digits, marked).
- **F637 (R1077's report, pass 356; no package):** typed `dbpinv(3)+1` is 10^((3+1)/10), and `dbvinv(` alike: `)` does not leave their exponent box (it needs a mark). Family 7.
- **F587 (R348's report, pass 352; no package):** an equation with no number or name (`π = e`) opens Units with the end slot, which is then refused; a long verdict in a history row scrolls sideways.

## Filed by Opus pass 366 (seen on `d729fd021`; no package, after the tag)
- **F664 (nightly 363's sweep):** a sine or cosine of a long rational angle (its exact form past 2 kB) is noise, and a sum counts the noise's agreement as digits: Home `sin(1.05^5500)+1000` is ⚠ 5 1000.2 (right 999.639035677), `sin(1.05^(7!))+12·ln(5)` ⚠ 2 19 (right 20.2916768065); `sin(10^107)+20` is right. Family 4, F462's rest.
- **F665 (G925's report; decisions.md):** past Home's 2 s the underflow check is skipped (`!late() && underflow(…)` in homeEval.ts, doubleElements.ts, novalue.ts): DEG `exp(cosh(asin(π)))` reads ⚠ 0 from a clock ×10 on, Underflow before. Of seven like inputs to ×160 each one that reached 0 was ⚠, never ≈. Fix: the stop. Family 6.
- **Nightly 363:** entry b6g: `tmpl:dms alpha+tan d0`, the second ⌫ removes the DMS (nightly 347's kind; not replayed).

## Filed by Opus pass 367 (nightly 366, `.tasks/nightly-2026-12-28-366.md`; after the tag)
- **Marked:** DEG CAS `cos([[0.001,1.05],[1,10!]])·[0.3;3]` ⚠ 0.3 (Home ≈ 0.299999999954, right); Home `sin(e^(approx(M)))`, entries to 2000, at 30 ⚠ 1 -0.02, oracle 0.012 (family 4). Three hangs (F145). CAS and Home with x stored show Giac's "Exponent overflow" text for `sqrt(x)^(2ᴇ8)`.
- The casback rows and the view sweep's "0 against refused" are values below a double: the checks' own. Entry sweep: on a baseless `_` holding `cos(3×(-1.5))`, ln then ⌫ takes three digits (F586's kind).

## Filed by Opus pass 369 (`ba387d4d5`; after the tag)
- **F670 (G926's report):** Home `sign(√(10^520+1)−10^260)` is an exact -1, unmarked (right 1; 10^500 is right): below 1E-250 `sign` reads a cancelled float, and `arg` of such an imaginary part takes it. `>`, `max` and `abs` are right. Family 3.

## Filed by Opus pass 374 (nightly 373, `.tasks/nightly-2026-12-29-373.md`; after the tag)
- Six hangs (F145) and an engine crash, DEG `sin((12-e)^(2ᴇ8))`; node gives "Polynomial exponent overflow" there. View sweep: DEG `7+7!+tan(x)` and `sin(M)` ≈ in Home, ⚠ in CAS, same digits (not by hand: 38 digits confirmed). Entry b9: ∂ ⌫ x² ◀ ◀ ÷ leaves a bare `^2`.

## Filed by Opus pass 378 (nightly 377, `.tasks/nightly-2026-12-30-377.md`; casback and the later tools skipped, host-cpu; after the tag)
- **F687, no package: a count that claims 14 digits, none right.** DEG, 30 digits: `cos(e^(approx(M)))`, M = `[[5!,2,9.81],[0.001,7,1],[1,6.02ᴇ3,0.1]]`, shows ⚠ 14 -0.64011124199388 in [1,1]; right 0.650780601177 (mpmath, the same at 60, 130 and 220 digits; 30 gives -0.885). The other elements are wrong too. As the nightly ran it (b5ae1a9b4), Home not replayed; cause not traced. G809's family, but no count for the whole matrix (F73) explains it. Family 4.
- Sweep's other new row: `linsolve(sin(approx([[e,0],[12,π]])),[3.7;5])` shows [[9.007, 2E42]] for a singular matrix (night 296's kind). Entry sweep, neither replayed: b6g ⌫ takes °′″ (nightly 347's kind); b2, two typed digits gone in one press in a subscript template after two Shift + Select and acos.

## Moved from the backlog by Opus pass 379

- **nr1208-vg-2 (G853 ✓).** Left: `(x-1/3)^2+10^(-40)` ∩ `0` reports a crossing (there is none).

## Filed by Opus pass 381 (nightly 380, `.tasks/nightly-2026-12-30-380.md`; after the tag)
- Sweep: a hang, `3·(2.5-10!)^(e^(2ᴇ8))` (F145); `linsolve(sin(approx([[1.05,10],[0,π]])),[2ᴇ3;7])` shows [[7E41, 2E41]] for a singular matrix (night 296's kind). Entry sweep: b2, a baseless `_` holding `3^-1 3`, one ⌫ empties it (F586's kind, not replayed).
- View sweep, marks only, the digits agree: DEG `x^(7!)-sin(3)` and `sin(M/10^8)` ≈ in Home, ⚠ in CAS (F533's family); DEG `sin(e^M)` ⚠ in Home, ≈ in CAS, whose 12 digits are right (mpmath). Casback's `asinh(x-6020)` is the check's own cancelling: the identity holds.
- `normald_icdf(0,1,0.2,0.9)` is ≈ -0.841621233573, the fourth argument ignored without a word; `poisson_icdf` and the others give icdf(b) − icdf(a) there. Find names the three-argument form only. Older than G934. Family 5.

## Filed by Opus pass 384 (nightly 382 and 383, seeds in `.tasks/nightly-2026-12-31-383.md`; after the tag)
- Extremes: six hangs (F145), two crashes (`cosh(3!)^(1.5ᴇ8)`; RAD `linsolve(cos([[π,2.5],[2ᴇ-15,7]]),[10;e])`), two singular `linsolve`s (night 296's kind). Marks ≈ against ⚠, the digits right (F533). Entry: b6g ⌫ takes a neighbour (°′″, acos), b7, b3, t1 on a baseless ″, none replayed.

## Filed by Opus pass 387 (nightly 386, seeds in `.tasks/nightly-2026-12-31-386.md`; after the tag)
- Sweep, all flagged ⚠: a hang, `(ln(2ᴇ-8))^(e^(10!))` (F145; Home stops it in words); `inv(approx(M))·v` of a singular M shows ⚠ 14 numbers to 6E48 (night 296's kind); `linsolve(e^(approx([[5!,π],[1.5ᴇ-15,3!]])),[3!;7])` ⚠ 14, 9 right (nightly 352's (2)); DEG `cos(e^(approx(M)))` ⚠ 1 0.03, right -0.0529 (F687's kind). The view sweep's four are nightly 383's (the same seed, 20818).
- Entry, not replayed: b6g, `x⁻¹`, mixed fraction, ⌫ takes the ^-1 (F586's kind); c2, ▶ ◀ on a baseless `_` holding log(7) goes 1 → 2 → 0.

## Moved from the backlog by Opus pass 381

- **F667 (G918's report; pass 368; no package, after the tag):** the name list's preview of a name that holds a DEG CAS integral still shows the exact form, e.g. `(-180*cos(pi)+180)/pi`, where the row draws the value.
- **R504's words (pass 353):** a function defined with a constant or a result chip keeps no line, so the Plot says it "was imported"; say what it is.

## Moved from the backlog by Opus pass 387

- **F686 (pass 374; older than G929; after the tag, no package):** a function that calls itself in a cases row with an `=` or `≠` test never answers, only Cancel ends it: `f(n):=piecewise(n==0,1,n*f(n-1))`, then `f(0)` or `f(5)` (raw Giac too, cause not traced). With `n<=0`, or with `when(n==0,…)`, `f(5)` is 120. Families 5, 6.
- **F649 (pass 360, R1070's rest; no package, after the tag):** a measured constant on Solve's line goes in as its digits (R747), so its mark is lost: `x = G×10^15` (G = 6.6743ᴇ-11) reads `x = 66743` with `=`, where Home marks a row from G. Family 1.
- **F656 (G873f1's rest; owner 2026-12-27: after the tag):** `solve(sin(x)=cos(2*x) && x>3,x)` is `[]`, unmarked, though 3π/2 is a root: the condition filters G873's period set (−π, π]; a half-line no root of the set reaches needs the set taken one period further.
- **R1100's rest (after the tag):** ∡, ▶ or AND typed on a one-line power's empty base may still leave a bare `^` (not tried; sweep b9 would report it).
