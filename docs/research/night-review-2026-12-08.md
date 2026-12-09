# Night review 2026-12-08

**Status: open** (ten questions for the owner, section 6; the packages are in `docs/shifts/packages/`, six of their rows in the brief, the rest in section 2; the six S1 lines wait for room, section 3).

Written 2026-12-08 by Claude (Opus, the coordinator) on `phase-1` `c68f690f4`; ids minted and docs written on `96e3e050e`. Eight hunts, each checked by its own verifier; 23 packages, agreed by an author and a reviewer in three rounds. Evidence: the probes in `tools/probes/review-1208/`; the reports in `.tasks/night-review-2026-12-08/` (untracked).

## 1. The hunts

| hunt | found | confirmed | refuted | unsure | verifier's new |
|---|---|---|---|---|---|
| ca structure | 1 S1, 2 S2, 6 S3 | 8 | 0 | 1 (ca-9) | 0 |
| fh features | 5 S2, 3 S3 | 4 (fh-3 S2; fh-2, -5, -6 S3) | 4 (held list, R720) | 0 | 0 |
| be maths | 3 S1, 2 S2, 1 S3 | 6 | 0 | 0 | 1 S2 (vbe-1) |
| bu app | 1 S1, 2 S2, 1 S3 | 4 (bu-4 to S3) | 0 (bu-1's matrix part) | 0 | 0 |
| dc declutter | 1 S2, 9 S3 | 10 | 0 | 0 | 0 |
| vr ron merges | 1 S1, 1 S2, 3 S3 | 4 | 0 | 1 (vr-5) | 0 |
| vg gorge merges | 1 S1, 2 S2, 2 S3 | 5 (vg-1 to S3) | 0 | 0 | 0 |
| lo leftovers | 11 S3 | 10 | 1 (lo-2) | 0 | 1 S3 |

The six S1 root causes: section 3. host-cpu was held for most of the run: engine claims were rerun by the verifiers where the lock allowed (build `_out/gsl` of 2026-12-08 12:41).

## 2. The queue past the brief

In the brief (at the lanes' ends; question 9 asks to move the S1 rows up): lane A N46, N47 (R991, R992), lane B B92–B95 (G850 to G853). N48 and N49 did not fit (the brief at 40,061 B). The rest, as merges free room (row texts as written; agent, model, branch, After): | Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| N48 | [R993](../shifts/packages/R993.md) allocate waits for the name store's start | ron, Opus | `p1/ron-namestart` | – |
| N49 | [R994](../shifts/packages/R994.md) Restore silently offers a row deleted here | ron, Opus | `p1/ron-restoredeleted` | – |
| N50 | [R995](../shifts/packages/R995.md) the numpad's decimal key types the decimal mark | ron, Opus | `p1/ron-numpaddecimal` | – |
| N51 | [R996](../shifts/packages/R996.md) log with three values is refused, not cut | ron, Opus | `p1/ron-logarity` | – |
| N52 | [R997](../shifts/packages/R997.md) names outside Home's Enter join the registry | ron, Opus | `p1/ron-namesdrawn` | R991 |
| B96 | [G854](../shifts/packages/G854.md) a later pole of a singular family refuses the integral | gorge, Opus | `p1/gorge-trigfamily` | – |
| B97 | [G855](../shifts/packages/G855.md) a double at a zero of Bessel, Airy or ψ draws the mark alone | gorge, Opus | `p1/gorge-doublemark` | – |
| B98 | [G856](../shifts/packages/G856.md) Γ next to a pole gets its value at the digits asked | gorge, Opus | `p1/gorge-gammapole` | – |
| B99 | [G857](../shifts/packages/G857.md) Ci, Ei and ψ near their singular points | gorge, Opus | `p1/gorge-cieinear0` | – |
| B100 | [G858](../shifts/packages/G858.md) gcd, pow10 and scaled written once | gorge, Opus | `p1/gorge-numhelpers` | – |
| B101 | [G859](../shifts/packages/G859.md) split units/build.ts and units/evaluate.ts | gorge, Opus | `p1/gorge-splitunits` | G508, G500, G388, R502 |
| B102 | [G860](../shifts/packages/G860.md) the engine's extra requests named on the port | gorge, Opus | `p1/gorge-porttyped` | G829, R993 |
| C57 | [A295](../shifts/packages/A295.md) gc's merged list uses the pipeline's merge rule | annabell, Sonnet | `p1/annabell-gcmerged` | – |
| C58 | [R998](../shifts/packages/R998.md) a sheet's refusal line clears on the next press | ron, Sonnet | `p1/ron-saidline` | – |
| C59 | [R999](../shifts/packages/R999.md) PFX draws σ past 12 digits in its own prefix | ron, Sonnet | `p1/ron-pfxsigma` | – |
| C60 | [R1000](../shifts/packages/R1000.md) one plain-object guard, one group-end scanner | ron, Opus | `p1/ron-dupguards` | – |
| C61 | [G861](../shifts/packages/G861.md) a quantity's name puts its unit category first | gorge, Sonnet | `p1/gorge-quantitywords` | – |

Amendments, written into the package files: G395 (lane B B83, now Opus) gains ca-1's worker-side name table; G406 the in-hunk "Pascaline patch" comments of 0075 and 0089 (vg-5).

## 3. Backlog lines

The backlog was 20,365 B on phase-1 at step 5 (over its 20 kB); the six S1 lines wait here, one pointer line stands under "Open bugs". Question 10's yes makes room. Base `c68f690f4`; reruns from `app/`, absolute `GIAC_OUT`; P = `../tools/probes/review-1208`, E = `FACTS=1 node ../tools/probes/engine.ts`:
- **nr1208-bu-1 ([R991](../shifts/packages/R991.md)):** a Solve known or Function's Start or Step reads DeltaT's value for ΔT. `npx tsx P/bu-numline-registry.mts`. Reach: both spellings stored.
- **nr1208-vr-1 ([R992](../shifts/packages/R992.md)):** Share session writes `=` for CAS `evalf(x+sqrt(2))` (⚠), `evalf([1/3,2/3])` (≈). `npx tsx P/vvr-session-mark-real.mts`. Reach: any shared CAS float row.
- **nr1208-vg-2 ([G853](../shifts/packages/G853.md)):** Extremum of `(x-1/3)^2+10^(-61)`: y = 0, 12 digits (1E-61). `npx tsx P/vg/extremum-tiny.mts`. Reach: tiny offsets.
- **nr1208-be-1 ([G850](../shifts/packages/G850.md)):** `conj(sqrt(pi-4))` ≈ +0.926502750352·i (right −). `E 'conj(sqrt(pi-4))'`. Reach: Home, CAS, dot, trn.
- **nr1208-be-2 ([G851](../shifts/packages/G851.md)):** `sqrt(1/(pi-4)^3)` times `sqrt((pi-4)^3)` shows `= 1` (right −1). `E 'sqrt(1/(pi-4)^3)*sqrt((pi-4)^3)'`. Reach: Home, CAS.
- **nr1208-be-3 ([G852](../shifts/packages/G852.md)):** `sign((pi-4)^(-1/2))` = 1 (right −i); `0^(sin(4)^(-1/2))` = 0 (no value). `E 'sign((pi-4)^(-1/2))'`. Reach: Home, CAS.

## 4. To verify

- ca-9 (S1 if reached): an allocation before the name store's start gets `DeltaT_`; Node's race probe gave the right name; settles with a Playwright case on `vite preview` (R993 step 1).
- vr-5: `x², neg, 3` gives `-3^2` = −9 under R989 (question 2).
- vr-2/bu-4's `6, xʸ, ◀, x²` (one Playwright case; `sweeprows.spec.ts:58` tests another shape).
- vg-1 end to end (Home 0.42 % chip × 200, Copy as › Python computes 0.84, derived).
- The be hunt's unrun batches S, U and followup-P of 12-04 (the extreme night after the tag).
- From 11-16, carried: be-4's chip and Ans (`precision.yaml:1808-1850`), vr-3 G, vg-1's other forms, G369, S20, bu-2, K29.
- bu-1's Copy as Python and budget-row readers (R991 step 1 settles them).

## 5. Items to place

- **F312's rest (G559's report, pass 301).** `eigenvals` of a defective float matrix at Digits > 14 is `undef-undef*i` twice (`[[1,1],[0,1]]`) or Not invertible (`[[2,1,0],[0,2,1],[0,0,2]]`): `schur_eigenvectors` divides by d[j][j]−d[k][k] = 0 and its `minv` fails (patch 0085 takes the diagonal only after it). `eigenvects(approx([[1,2],[3,4]]))`'s second column is no unit vector (0.83697, −0.57428) and has no confirmed digit (⚠ 0). Family 5. (to verify on today's build)
- **F435's rest (G621, pass 301).** A pole of order 2 or more inside [a, b] whose singular points Giac cannot place shows Giac's words: `int(tan(1/x)^2/x^2,x,1/2,1)`, `int(tan(sqrt(x))^2/sqrt(x),x,1,3)`; G621's `scaledStays` reads order 1 only. Family 5. (G854 takes the order-1 pole of a later family member.)
- **vg-4 (S3, CAS):** `sign(exp(LambertW(1)))` gives `exp(i*im(LambertW(1)))` (Giac's `im` leaves a real LambertW unreduced; right 1, oracle W(1) = 0.567143290409783873); Home shows 1. A usual.cc `im` patch of its own.
- **vr-4 item 1:** R356 commits new pairs at Enter, before the job, so a failing row keeps them and they count toward MAX_SPELLED: a default for the next pass, with its Would change if.
- **R367's limit:** a Giac call on a Num line such as `purge(R)` runs in Home's context; only ▶ and := are refused (`mayStore` costs start bytes): a default for the next pass.
- **`input/parse.ts` at 789 of 800 lines:** R995 and R996 put their code beside it; the next parser package splits it.
- **`docs/research/t5-ui/` at 348 kB** (A241 merged): four files to `docs/archive/t5-ui/`, `git rm ui-map.md`, one pass.
- **The 12-04 (1) Paste-as-typed package:** decided, unplaced; the coord mints it after the tag.
- **dc-7, 24 package files in no queue:** A201 A205 A208 A209 A210 A250 A251 A252 A253 G501 G503 G512 G513 G514 G517 G521 G523 G525 G526 R515 R516 R517 R520 R523: one coord pass queues those whose After is queued and names the rest with their condition (question 4 settles A250–A253).
- **Carried since 11-14, a third time, no package:** AZERTY chords; a frozen writer tab's Use here (`state/handOver.ts`); A40's device path; 11-09 vg-2's nine hangs; engine English in the info lines. Recommended: the next pass drops them by name.
- **dc-10's line citation** in A288.md:4 (a decisions.md line number): for the coord.

## 6. Questions for the owner

1. **bu-2, name pairs from rows that store nothing:** seed rows (`T_1`, `rate`, `ΔT`) add pairs, and `names` is a made part (R964), so such a row on B turns A's silent start into an offer. Recommended: only a store allocates a pair; R964's rule stays for real stores. Cost: one ron Opus package. Alternative: count only the pairs a store made.
2. **vr-5, x², neg, 3:** R989's reading gives `-3^2` = −9. Recommended: keep R989 (decided) and pin the reading with a golden and a core row. Would change it: you want (−3)².
3. **fh-2, fh-6:** Copy "input = result" for chosen rows; a history search. Recommended: wait for a tester.
4. **lo-3, A250–A253:** no queue row; A253.md:2 says before the tag, release-0.1.0.md:35 lists all four for v0.1.1. Recommended: A253 before the tag (the F-Droid recipe reads tags: `UpdateCheckMode: Tags`, 8 tags and none a release), A250–A252 after it; the coord rows A253 in lane C and fixes release-0.1.0.md:35. Would change it: `fdroid checkupdates` shows the tag count does not matter.
5. **lo-6, a stop:** A293, A288 (then A290, A91, G406, S33) wait for "a stop the owner calls"; the lanes have no `--until` to 12-20. Recommended: one stop this week for A293 then A288 (they change the scripts the lanes run); the rest in the next stop or on 12-21.
6. **be-5, poles:** extend 12-04's decision 2 ("a double at a zero draws the mark alone") to a double next to a pole of Γ, ψ or Beta (`Gamma(-2+10^-10)` ⚠ 4999429146.68, oracle 5000000000.46139). Recommended: yes. G856 step 2a (Γ on MPFR, a patch at the cause) runs either way; its step 2b waits for this.
7. **be-6/vg-1, the icdf cap (G834's open "Needs a decision"):** `binomial_icdf(250000,0.4,0.5)` (right 100000: n·p is the median) and `poisson_icdf(200000,0.5)` (right 200000, exact walk) refuse with Giac's English; pass 310 put the second in the background stream (F540). Recommended: a gorge package that starts the walk at the mode, our own refusal line meanwhile; minted after your yes.
8. **Email 9 (lo-1):** undrafted; the Status column has 31 patches not sent (0059–0089), the backlog names 0078–0085. Recommended: a sandra session checks his newest tarball for 0052–0058, then drafts email 9 with every not-sent patch it lacks, by `../outreach/parisse-recipe/`; you send it.
9. **The six S1 rows ahead of queued rows:** step 5 put them at their lanes' ends (lane A behind N35–N45, lane B behind B72–B91). Recommended: move them up (after the running N35; after B70p), as lane B's heading "wrong answers first" and principle 3 ask: each is a wrong number or mark a user can reach today.
10. **Backlog room:** the backlog is 19,602 B and the six S1 lines (1,282 B) don't fit. Recommended: move its six lines for extreme inputs with no package (Nightly 259, Casback 268, F462, F480, F492, F514; 1,690 B) word for word to research/background-stream.md, as passes 303 and 305 did; then the S1 lines go in and about 1 kB stays free.

## 7. Budget

At step 5 (`96e3e050e`): brief 39,823 B of 40,000; backlog 19,602 of 20,000; decisions.md 35,599 of 40,000 (pass 310 and this review's archive moves). S55's 36 kB for the brief is out of reach while three lanes queue.
