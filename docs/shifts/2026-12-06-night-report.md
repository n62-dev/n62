<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-06 (lanes A, B and C, 2026-12-05 05:54 to 2026-12-06 10:17)

This report continues [2026-12-05-night-report.md](2026-12-05-night-report.md), which stopped at 05:51 on 12-05 with G605 still running. The log's night section starts at 12-03 01:01; what follows is the stretch after that report. Lane A ended its first run with SHIFT DONE at 05:54 on 12-05, was restarted at 15:21, ran its queue and Opus pass 296 and the nightly 296, and asked for this report at 05:09 on 12-06. It waited for lane B, which was still running after 18017 s, so the report job (1990) started at 10:17 behind G827's merge. Lane C was restarted at 15:21 and ended with SHIFT DONE at 21:30 on 12-05. Lane B ran the whole time. Pipeline runs 1949 to 1989 (the report is job 1990), with G605 (run 1947) merging at the start: **32 package runs, 29 merged**, 3 ended NOT MERGED (G578, G510, G624) and each merged later by a fix run. 5 Opus passes (292 to 296). phase-1 stands at **b9721a080**; the log shows no push.

**Core list:** desktop CORE 82/82 (known 0, needs 0) at every pass from 292 to 296; the last is pass 296 on phase-1 93f8dda98. **Device: DEVICE SKIPPED** at every pass (`ANDROID_SERIAL not set`; passes 294 and 296 print `DEVICE SKIPPED (device )`, with the serial empty); no device run has read code since pass 270. Gates at pass 296: typecheck 0 errors; Vitest 8537 of 8537 in 470 files; e2e 3862 passed, 13 skipped, 0 failed; GOLDEN GATE PASSED.

## Merged into phase-1 (commits as logged; "rN" is the fix round that passed)
**Lane A** (6)
- R968 1d2b554ba (r1), R963 1ff85a205 (r1), R965 98a9c578e (r1), R966 7ca6bff9a, R317 a1820553b, R365 44429171f (r3).
- Opus pass 296: 4a12949f3.

**Lane B** (19)
- G605 b83c51530, G387 893c07b9b (r2), G578f1 ac29f1af0 (completes G578), G510f1 823229445 (completes G510), G604f1 666213f5e (completes G604), G372 2ed1de88c, G373 94bcb67f5, G374 612430652, G555 68f55404c, G577 52c6e4334 (r2), A162 1b52fc6db (annabell, r1), G821 a74177818 (r2; patch 0084), G822 0c19d66bf, G624f1 56c8af114 (r2; completes G624), G823 c23d08341, A289 c7df7ba03 (annabell), G824 05f4291d2 (r1), G826 626d3e624, G827 1083cb0b6.
- Opus passes: 292 af3c73439, 293 168fe05d8, 295 79fa48a9b.
- The engine changed at G373 (key 07cf30b1e1cc51ea; bridge-2's walk moved to wasm/walk.cc), A162 (8754acd8e7aa65b4; the stock build names its variant) and G821 (b1d5487d6889479a; patch 0084, LambertW near -1/e). The shared engine is now key b1d5487d6889479a.

**Lane C** (4)
- R967 22ca85a9a, R577 2d9933729 (r2), R890 2f0cc9789 (r1), R268 e831808c4.
- Opus pass 294: d8c731021.

**The night review** (no pipeline run; "[review]" in the log): at 09:42 on 12-05 it merged a8716de3a into phase-1 (packages R963–R968, G821–G827, A288–A290, note night-review-2026-12-04.md). At 12:50 it recorded the owner's answers on R581 (stays refused) and R518 (after the release work), c68f62b88. At 15:18 it queued 17 rows (N15–N16, B66–B74, C23–C28), 44a819a4e. None of this is pushed.

## Unmerged
Nothing is left unmerged on a kept branch. These runs ended NOT MERGED first:
- **G578** (run 1950, kept at 7758a8f29) and **G510** (run 1951, kept at 03593234a): both were right but failed phase-1's own typecheck, which the night review's merge had turned red (14 probe imports in `tools/probes/review-1204` pointed at its worktree). G578 also failed the findcensus stage (`perm` is a curated row, tier 0, so it leaves the census). G578f1 (pass 292's FIX; it carries the probe-import fix) and then G510f1 merged them. The backlog has a new line: review merges skip the probe-imports check.
- **G604** (merged earlier in dc27f1dc7): pass 292 found that Plot's Area read gaussquad's values at the user's Digits, so every area at Digits 6 was marked ⚠. G604f1 reads them at W digits and added two rows at digits 6.
- **G624** (run 1971, kept at 98da90ed2 after round 3): the rootof decimals left Giac state behind, so CAS DEG `normald_icdf(10^-300)` gave `error noValue`. G624f1 (pass 295's FIX) found the cause, replaced the guessed-order rows with the found sequence and merged in round 2.
- **R315 and R367** (the previous report's) merged earlier as R315f1 and R367f1.

## What went wrong
- **No usage limit** this stretch. The longest waits were integ 3142 s (R963), host-cpu 2954 s (G577) and 1056 s on A162's engine build. Three lanes share one host-cpu lock; the passes judge this load, not a bug.
- **Fix rounds**: R365 needed 3 (the σ sheet's parse had to see the row's Ans and the stored values), G624 3 plus G624f1's 2, G387 2, G577 2, G821 2, R577 2. Pre-flight and size failures cost a free round each: R968 and R365 (the Docs step names docs/04 and the branch did not change it), R963 and R965 and G387 (modules missing from GOLDEN_RE, A136), A162 (scripts/pipeline.test.sh over its line baseline), G624 (oracle-counts trust:refresh), R577 and R890 (start-chunk pin), G821 (the About patch-count pin), G824 (the list-as-arguments table, one more row from G578).
- **Expensive runs**: R365 $14.21, G387 $14.81, G821 $13.58, G624f1 $12.94, G577 $12.70, R963 $12.16, R965 $10.37.
- **Golden under load**: G577's round 0 failed the step-budget clock on g340 (6 runs interrupted at 506 checks), G821's round 1 and R552f1's in the last stretch failed on the invariants clock; each passed on rerun.
- **Flakes** (backlog "Flaky e2e"): fit.spec "the History's five rows" reached 10, settings "fit at 360 × 740" 4, benchmark t07 14 (R962's wait fix landed in the last stretch; its effect is not yet clear from the counts) and tasks t10 4. persist.spec R298 has one FLAKE line, sheetsview (a) one.
- **Nightly 296's host-cpu wait**: the log printed `host-cpu held by ? for 17643 s` once; the lock was taken after 603 s. The holder's name is lost, so the stale-looking time is not explained.
- **Lane C ended early on rows that waited**: its rows C23, C25 and C27 waited on R365, G603 and R317. R317 (01:39) and R365 (04:03) merged afterwards in lane A; C25 still waits on G603. Nothing started them.
- **Cost as logged**: about **$173** for package runs and passes (package runs $152.50, Opus passes $20.27), plus henri $2.63 logged (lane A's first run $1.79, lane C $0.84). Lane A's second run, lane B's henri and the report job are not yet logged.

## Opus passes (NOTES)
- **292** (G619f1, G605, G387 ok; G604, G578, G510 fix): CORE 82/82 on a8716de3a. typecheck exit 1 (svelte-check 0 errors, probe imports 14 failing: the review-1204 files), Vitest 8482 passed and 1 failed (probe-imports.test.ts, same cause), e2e 3852 passed and 13 skipped, GOLDEN GATE PASSED. FIX G578f1, G510f1, G604f1 ran. G510's Base-menu question is settled: Find gets no item, hex and db stay pending with a needs field. decisions.md, docs/04 and the backlog brought to S55's targets (35.9, 63.0, 19.0 kB).
- **293** (G578f1, G510f1, G604f1, G372, G373, G374 ok): CORE 82/82 on b3c6d5a6b; typecheck 0 (probe imports 148 files, 0 failing); Vitest 467 files, 8486 tests; e2e 3852 passed, 13 skipped; GOLDEN GATE PASSED. host.ts's moved code diffs clean against homeResult.ts; walk.cc leaves parse and tree output of 2538 inputs unchanged; export.mjs's three .cas files are byte-identical. All docs under S55's targets (brief 32.6, backlog 18.8, decisions 35.3, docs/04 62.96 kB).
- **294** (R967, R577, R890, R268 ok): CORE 82/82 on 94f012356; Vitest 468 files, 8511 tests; e2e 3862 passed, 13 skipped; golden not run (no engine or parser change). R890's start-chunk pin raised to 62,660 B (340 B under 63 kB), decided as kept; R965 was already running as the cut package. R268's two leftovers became a default. docs/04 62.99 kB, decisions.md 35.8 kB.
- **295** (G555, G577, A162, G821, G822 ok; G624 fix): CORE 82/82 on 26556d60c; Vitest 470 files, 8528 tests; e2e 3862 passed, 13 skipped, 0 failed; GOLDEN GATE PASSED. FIX G624f1 ran. G821's rest (CAS rest at Digits up to 14, and the branch point showing z's rounding, both marked ⚠) became backlog F514. K22 left "Needs the user" with G577. docs/04 62.9 kB.
- **296** (R968, R963, R965, R966, R317, R365 ok): CORE 82/82 on 93f8dda98; Vitest 8537 of 8537 in 470 files; e2e 3862 passed, 13 skipped; GOLDEN GATE PASSED. R965 cut the start chunk by 3.2 kB (pin 59,490 B; the unit view grew 138 B, to 47.10 kB and pin 91.77 kB). R966 took Settings to schema 6 and data version 7. R963's, R966's, R968's and R365's defaults went to decisions.md ("Pass 296's defaults"). No FIX. Lane A's queue was empty after it.
- **Nightly 296** (the only nightly this stretch; lane A's): sweep 28617 runs, 0 known, 7 new (seed 1796527999); casback 4002 runs, 2 new (seed 20793); viewsweep 10703 runs, 5 new (seed 20793); unitsweep 11620 runs, 2 new (seed 1796529507); entrysweep 115 runs, 8 new (seed 1796529574). The new rows are for the next pass; the log names no package for them.

## What the owner must do
1. **Needs the user** (decisions.md and backlog): R910's colours (item 22); R364's over-cap question (23); R330's t09 budget of 64 (25); A241's threshold (26); R955's c1 against R10's jump (21); and **G823** (new, run 1985): `exp(x)-1=10^-20` is found, but at W = 30 the noise of e^x−1 is 1e-30 so the root shows 1E-20 ⚠ 9; the recommendation is to keep the honest ⚠ n. R581 and R518 were answered on 12-05 (stays refused; upgrade after the release work).
2. **The night review 2026-12-04's eight questions** are in decisions.md ("Needs the user"); only the R581 and R518 answers are logged as recorded. G577 settled question (7) (K22), and pass 292 settled G510's Base-menu question.
3. **Parisse**: send patches 0079, 0080 (G560), 0081 (G613), 0082 (G614) and 0083 (G619f1), and **0084** (G821, moyal.cc LambertW), with the email after email 9; add 0081 to NEXT.md. The passes' notes list 0079 to 0082 only; 0083 and 0084 are not yet named in the backlog's Giac line by a pass.
4. **The device**: set `ANDROID_SERIAL=HA24BZ2Y` with the Tab One plugged in; no device run since pass 270. Two passes printed an empty serial: check the environment the lanes were started in.
5. **Push phase-1** when content (b9721a080).
6. **Queue more rows**: lane A's table is empty. Lane C's C23 and C27 can run now (R365 and R317 merged).

## Queue left for the next run
- **Lane A**: empty (R365 was its last row; pass 296 changed nothing).
- **Lane B**: B66 to B74 as written in brief section 0c's lane B table (G603, G559, G621, G623, G607 after G603, G509, G533 and G534 after G509, A161). Lane B was still running at the report; the log does not show its next step after G827.
- **Lane C**: C23 R551 (After R365, merged), C25 R600 (After G603, not merged), C27 R267 (After R317, merged).
- **Not queue rows**: R964 (the owner answered its scope: yes), A288 then A290 with no lane running, G825 on the weekly extreme night after the tag.
- **No package yet**: typecheck skips `app/gallery/`; R315's edges (a sum's or limit's own variable); F514; the nightly 296's new rows; a worker-thread engine for casback (not built unless a nightly casback is killed again with no summary line).
