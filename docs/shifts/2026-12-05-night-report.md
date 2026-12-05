<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-05 (lanes A, B and C, 2026-12-03 01:01 to 2026-12-05 05:51)

All three lanes ran in one stretch. Lane C started at 01:02 on 12-03 and ended with SHIFT DONE at 22:01 on 12-04. Lane A's first run ended at 18:30 on 12-03 (the log gives no reason; the last Opus pass was 282) and it was restarted at 22:58. It ran to 00:51 on 12-05, when it asked for the report. Lane B ran the whole time and was still on G605 when the report started at 05:51. Pipeline runs 1849 to 1947 (the report is job 1948): 73 package runs, 13 Opus passes (279 to 291). **62 package runs merged**, 3 were cut off by the usage limit and rerun, 7 ended NOT MERGED and each was merged later by a fix or review-only run. G605 (run 1947) was still running. phase-1 stands at **2ece61969**; the log shows no push.

**Core list:** desktop CORE 82/82 (known 0, needs 0) at every pass from 279 to 291; the last is pass 291 on phase-1 6392f8274. **Device: DEVICE SKIPPED** at every pass (`ANDROID_SERIAL not set`); no device run has read code since pass 270. Gates at pass 291: typecheck 0 errors; Vitest 8467 of 8467; e2e 3852 passed, 13 skipped, 0 failed; GOLDEN GATE PASSED; start chunk 62.28 of 63 kB.

## Merged into phase-1 (commits as logged; "rN" is the fix round that passed)
**Lane A**
- R339 2873ffae8 (r1), R955 0edbe6652 (review-only run, r2), R957 5d8bcaa7a (r1), R958 06976c951 (r4), R959 92b18dd75 (r1), R363 bc5dc42dd, R364 c05748417 (r1), R960 ae6616200, R518 ba3eaa39a, R316 f7424ea72, R330 b70e187bd, R923 657459479 (r1), R315f1 89f789c13 (r2; completes R315), R367f1 8afa260f2 (completes R367).
- Opus passes: 279 0406116a2, 282 35c3bde8c, 287 b2dd4ca90, 290 1f13b230a.

**Lane B**
- R847 94b29d6c4 (r1), R848 a6caf992e, R849 3b745edb1 (r2), R910 6b56834b6 (review-only, r1), R911 4059f195f (r2), S57 5b31f9d63 (sandra), G820 aa0a7fcc7 (r3), A287 e2c3d3bd9, G556 7c018b883, G558 27c77073a, G560 657ed2ba7 (patches 0079 and 0080), G600 f39db833b, G608 7dc22ddde, G602 8472ae526, G613 b1e6fc63b (r1; patch 0081), G614 4666142bb (r2; patch 0082), G615 87276fef9, G616 037a45576, G601 77ec33c4a, G606 d13251dd2, G619f1 c1e3f0482 (r1; completes G619, patch 0083), G604 dc27f1dc7.
- P280f1 def57ef05: the fix that merged pass 280's docs (see Unmerged).
- Opus passes: 284 868be959e, 286 47fe12289, 291 6281caeb3.
- The engine changed at G560, G613, G614 and G619f1; the shared engine is now key 4d974c3297ac6323.

**Lane C**
- R366 0a7f7ec55, R550 6a3293d7e (r2), R580 f24996189 (r1), R583 2712a9ea2 (r2), R584 e478bfd86 (r1), R707 957cc5fae, R708 b2f7592c1 (r1), R512 e8e3006ce, R514 271e673ea (r1), R501 c4f60dfec, R338 dd3841354 (r1), R340f1 b1a9f977f (completes R340), R505 14b3000ff, R552 d9b13e154 (r2), R576 9877a1fc8 (r2), R578 f0d315665 (r1), R371f1 f8f36d960 (completes R371), R552f1 81d5ad117 (r1), R581 5347116d9, R760 4dec0094f (r3), R961 81cdb56b7 (r1), A241 d13c6c1c0 (review-only), R962 2500bc49c, R373 0efb824a4, R949 e1f7449c5 (r2).
- Opus passes: 281 00fc2429e, 283 a858b12fa, 285 9c626c00a, 288 9060591cf, 289 b5d90b044.

## Unmerged
Nothing is left unmerged on a kept branch. These runs ended NOT MERGED first:
- **R955** (run 1849, `p1/ron-entrycaret`): the worker said not done (the unit view's line and caret need a test hook). Pass 279 moved that to R959; the review-only run 1860 merged the branch as 0edbe6652.
- **R340** (run 1884, kept at 5ac4b2b5a): the keypad change was right, but deadaria.spec.ts tapped a key that is now aria-disabled. R340f1 (pass 283's FIX) merged it.
- **R371** (run 1894, kept at b267c56e1): an exponent guard in the shared `parseDec` raised the text baseline. R371f1 (pass 285's FIX) merged it.
- **R315** (run 1906, kept at 0d78d5402): the audit's last finding did not hold, but a name first met in an exponent or a root's index was wrongly refused. R315f1 (pass 287's FIX) merged it.
- **A241** (run 1912, kept at c9b9208ec): code done; round-2 checks failed only on load (statenames G303 and library restore timing). The review-only run 1930 merged it.
- **R367** (run 1933, kept at ac3a87833): Function's Num line had no later-line guard. R367f1 (pass 290's FIX) merged it.
- **G619** (run 1935, kept at 7dc51e4ac): hunk 4 of patch 0083 was queried by the audit; pass 291 checked it on the branch's engine and found it right. G619f1 pinned five alternating sums as rows and merged it.
- **Pass 280** (`p1/pass-280`): NOT MERGED at 07:09 because of a conflict in docs/decisions.md. The fix package P280f1 merged it at 11:10.
- **G605** (run 1947, `p1/gorge-noexactsnap`): started at 05:43 and still running at the report.

## What went wrong
- **Usage limit on 12-04 at 12:55**: all three lanes waited 900 s steps until 14:10 (about 75 minutes). Three runs were cut off: G614 (audit), R923 (merge resolve) and R961 (audit). They were rerun without a new worker (A258) and merged.
- **Fix rounds**: R958 needed rounds up to 4, R760 up to 3, G820 up to 3. Many rounds were docs or size pre-flights: backlog.md at exactly 20.0 of 20 kB failed R957, R958 and G820; line baselines failed R911, R371f1 and R315f1; start-chunk pins failed R583, R340 and R578. Each cost one extra round.
- **Expensive runs**: G619 $31.32 (NOT MERGED once), R367 $23.42 (NOT MERGED once), R315 $19.76 (NOT MERGED once), G560 $14.18, G613 $14.26, R958 $12.65.
- **Load waits**: host-cpu waits up to 4549 s (R316), integ waits up to 3618 s (A241), and pass 288 waited 3714 s for the pass lock. Pass 283's first host-cpu wait timed out after 1800 s. Passes 281 and 283 and R552f1's and R315f1's golden saw the invariants clock fail under load; each passed on a rerun. Three lanes share one host-cpu lock; the passes judged this load, not a bug.
- **Flakes** (backlog "Flaky e2e"): benchmark t07 reached 16 lines and t10 4; fit.spec "History's five rows" 8; settings "fit at 360 × 740" 3; findrows 15 (fixed by R951). R962 (merged 2500bc49c) made the replay wait for the value it reads, the cause of both benchmark flakes; no flake was logged after it in pass 289's runs, though A241's checks, run in the same night, listed t07 once more.
- **Nightly casback** gave no output for six nights before G820 (the 900 s budget and SLOW lines, merged aa0a7fcc7). It finished in nightlies 279, 287 and 290.
- **Nightly 282** left no result lines (lane A's run ended at 18:30). **Nightly 287** was SKIPPED after host-cpu stayed busy for 1803 s, so it does not count toward the release bar's week.
- **Workers alive over 30 min with no reply file**: R955, R339 (90 min), R518 (180 min), G613, G619, G560, G614, G616, G556 and others (the 30-minute check logged each; all finished with a report).
- **Opus pass 280** collided on docs/decisions.md with a branch that merged first.
- **Cost as logged**: about $421 for package runs and passes (package runs $368.46, Opus passes $52.31), plus henri $5.40 logged for two of the runs (lane A's first run $1.14, lane C $4.26). Lane A's second run, lane B's henri and the report job are not yet logged.

## Opus passes (NOTES)
- **279** (A285, R953, R899, R954, R339 ok; R955 not merged, no fix needed): CORE 82/82 on phase-1 2873ffae8; typecheck 0; Vitest 440 files, 8061 tests; e2e 3677 passed, 13 skipped; GOLDEN GATE PASSED; scripts/pipeline.test.sh 0 fail. Minted G820 and R959; casback had no nightly output for six nights.
- **280** (R878f1, A286, R847, R848, R849 ok; R910 fix, no FIX package): CORE 82/82 on 3b745edb1; Vitest 441 files, 8094 tests; e2e 3688 passed, 2 flaked (benchmark t07, fit.spec five rows), passed in a rerun. The R910 audit was wrong, since the owner had approved 0.126 on 12-02; R847's ⌫ default was written. Pass 280's branch hit a conflict (see Unmerged).
- **281** (R366, R550, R580, R583, R584, R707 ok): CORE 82/82 on 957cc5fae; Vitest 443 files, 8163 tests; e2e 4 failed under load and passed on rerun; golden failed only its two time limits and passed on rerun. docs/04 now says a unit is drawn as its symbol; decisions.md moved eight entries to the archive.
- **282** (R955, R957, R958, R959, R363, R364 ok): CORE 82/82 on fc7159dad; Vitest 447 files, 8202 tests; e2e 3792 passed, none failed; golden run (g2.yaml changed). Minted R960. docs/04 at 70.0 kB and the backlog at 19.7 kB were above S55's targets (63 and 19 kB).
- **283** (R708, R512, R514, R501, R338 ok; R340 fix): CORE 82/82 on 35c3bde8c; Vitest 447 files, 8202 tests; e2e 3792 passed, none failed. R501 turned out obsolete (R782 made cut 3). R708's 48 px decision became a default. FIX R340f1 ran.
- **284** (R910, R911, S57, G820, A287, G556 ok): CORE 82/82 on a858b12fa; Vitest 448 files, 8210 tests; e2e 1 failed (benchmark t10), passed on rerun; GOLDEN GATE PASSED. The merged R910 colours are not the ones the owner approved, so the choice went to "Needs the user" (R910). Minted R961. S57 found R760.
- **285** (R340f1, R505, R576, R578 ok; R371 and R552 fix): CORE 82/82 on 0e1eb22f5; Vitest 450 files, 8236 tests; e2e 1 flake (t07); GOLDEN GATE PASSED. FIX R371f1 and R552f1 ran. R505 moved to Defaults (owner yes 2026-11-16).
- **286** (G558, G560, G600, G608, G602, G613 ok): CORE 82/82 on 0fef6ca39; Vitest 454 files, 8262 tests; e2e 3829 passed, none failed; GOLDEN GATE PASSED on engine key 63b9011fe09c198c. All four engine patches' values match mpmath to 12 digits.
- **287** (R960, R518, R316, R330, R923 ok; R315 fix): CORE 82/82 on ea00e8c86; Vitest 457 files, 8277 tests; e2e 1 flake (t07); GOLDEN GATE PASSED. docs/04 cut from 67.2 to 62.9 kB and the backlog from 20.0 to 19.0 kB. FIX R315f1 ran.
- **288** (R371f1, R552f1, R581, R760, R961 ok; A241 ok, not merged): CORE 82/82 on b2dd4ca90; Vitest 457 files, 8279 tests; e2e 1 flake (t07); GOLDEN GATE PASSED. Minted R962. A241 was run again review-only.
- **289** (A241, R962, R373, R949 ok): CORE 82/82 on c21e6992e; Vitest 8439 of 8439; e2e 3851 passed (13 skipped); GOLDEN GATE PASSED. R581 and A241's thresholds joined "Needs the user" (26, 27).
- **290** (R315f1 ok; R367 fix): CORE 82/82 on b5d90b044; Vitest 8439 of 8439; e2e 3851 passed. decisions.md at 37.8 kB, the backlog at 19.5 kB. FIX R367f1 ran. Lane A's queue and lane C's rows were empty after it.
- **291** (G614, G615, G616, G601, G606 ok; G619 fix): CORE 82/82 on 6392f8274; Vitest 8467 of 8467; e2e 3852 passed (13 skipped); GOLDEN GATE PASSED. decisions.md 35.7 kB; the start chunk is 62.28 of 63 kB. FIX G619f1 ran.
- **Nightlies** (all 0 known except entrysweep 279):
  - 279: sweep 28652 runs 12 new; casback 3899 runs 5 new; viewsweep 10367 runs 13 new; unitsweep 11772 runs 0 new; entrysweep 265 runs 16 known 22 new.
  - 282: no result lines logged.
  - 287: sweep 28702 runs 10 new; casback 3977 runs 3 new; the rest SKIPPED (host-cpu).
  - 290: sweep 28485 runs 6 new; casback 3977 runs 3 new; viewsweep 11376 runs 10 new; unitsweep 11840 runs 0 new; entrysweep 123 runs 6 new.

## What the owner must do
1. **Needs the user** (decisions.md and backlog): R910's colours (item 22: N62 Light's Enter at 0.2685 from Shift, as R843 guarantees, against the approved 0.126; Shift stays 0.079 from the key text as a recorded exception); R364's over-cap question (item 23, a history row can keep up to 40 stored-name reads of 2 kB each); t09's budget of 64 (item 25); the MathLive 0.111.4 upgrade (R518, item 24); A241's threshold (26); R581 (27).
2. **Parisse**: send patches 0079 and 0080 (G560), 0081 (G613) and 0082 (G614) with the email after email 9, and add 0081 to NEXT.md. Patch 0083 (G619) merged after these notes and no pass has listed it yet.
3. **The device**: set `ANDROID_SERIAL=HA24BZ2Y` with the Tab One plugged in; no device run since pass 270.
4. **Push phase-1** when content (2ece61969).
5. **Queue more rows**: pass 290 says lane A's queue and lane C's rows are empty. The log does not say what lane B has after G605.
6. **docs/04** is near its budget; pass 287's cut reached 62.9 kB, S55's target is 63 kB.

## Queue left for the next run
- **Lane A**: empty after R367f1 (pass 290). The closing steps are done.
- **Lane B**: G605 (run 1947, `p1/gorge-noexactsnap`) in flight at the report; any rows after it are as written in brief section 0c's lane B table.
- **Lane C**: empty after pass 289 (SHIFT DONE at 22:01 on 12-04).
- **No package yet**: typecheck skips `app/gallery/` (R373's note, a backlog line under "Without a package yet"); R315's edges (a sum's or limit's own variable); a worker-thread engine for casback is a default and not built unless a nightly casback is killed again with no summary line; a package to cut docs/04 further if wanted.
