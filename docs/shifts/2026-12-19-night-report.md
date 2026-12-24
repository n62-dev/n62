<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-19 (lanes A, B and C, 2026-12-18 13:20 to 2026-12-19 21:23)

The log's section starts inside Opus pass 349 (lane B) and ends at the report job (2439) behind pass 351. Lane A ran the whole stretch (stopped and restarted three times: 14:28, 00:57 and the crashes), lane B ended at 17:10 on 12-18 and lane C at 17:57 on 12-18, both by the owner's stop (weekly usage 89% at 16:30; lane A alone from then on). Pipeline runs 2417 to 2436, 2431 and 2432 being the same package's earlier tries. **11 package runs merged** (G904f1's work merged later as G904), 4 ended NOT MERGED (A305, G904f1, G903f1, G906). 3 Opus passes (349, 350, 351). phase-1 stands at **d5c88f2d1**; the log shows a push of phase-1 and master to ea295532c (14:38 on 12-18, owner), 2dd90f29c (16:56) and df0ba5311 (23:44, owner). Everything after df0ba5311 is not pushed.

**Core list:** desktop CORE 83/83 (known 0, needs 0) at passes 349, 350 and 351 (the last on phase-1 with pass 350's and 351's doc commits). **Device: DEVICE SKIPPED** at all three passes (`device 'HA24BZ2Y' not found`); lane C's A306 ran no device. Gates: pass 349 typecheck 0 errors, Vitest 10261 of 10261, GOLDEN GATE PASSED, e2e 4554 passed, 14 skipped, 0 failed. Pass 350 Vitest 10279 of 10280 (the novalue timing case, passes alone), GOLDEN GATE PASSED, VIEWSWEEP PASSED, e2e 4594 passed, 14 skipped. Pass 351 typecheck 0 errors, golden passed (solveunits 123 of 127 plus 4 known, home 1641 of 1641), Vitest one red (novalue timing, passed on rerun, 21 of 21), e2e 4592 passed and 2 failed (`nodigit.spec.ts:36`, `unitplace.spec.ts:207`, at load 27; both passed on rerun and are in `known-flakes.txt`).

## Merged into phase-1 (commits as logged; "rN" is the fix round that passed)
**Lane A** (10 packages, 2 passes)
- G909 f123968c2 (r1), R1054 011e38984, G908 50692cb93 (r1), R1053 f6355e616, G907 68f347245, R1052 58a9c8a4b (r1), R1055 c921846fe (r1).
- G903f2 3ee86861c (r1; the comment-only finish of G903, run 2433 after two crash-interrupted tries), G904 73a8a42be (review-only, r1), G522 25b78c4cc (review-only on its kept branch, r1).
- Opus pass 350: df0ba5311. Opus pass 351: d5c88f2d1.

**Lane B** (pass 349 only)
- Opus pass 349: 748f3384d, which carried G844f1 be546dd31 and G902 374c4e968 (merged before the log's section starts). Nothing else of lane B merged; G904f1 and G903f1 ended NOT MERGED.

**Lane C**
- A306 d2fe25bf5 (r2; the pwa check).

**Coordinator** (not pipeline runs): p1/coord-fix1218 45125c5aa (lane A rows N96–N101) and p1/coord-int1218 2dd90f29c (R1055, row N102). G909's own fix of the probe imports (e8638e3bd) replaced the coordinator's.

## Unmerged
- **A305** (run 2417, annabell, kept `p1/annabell-nightlywhy` at 874d3ec6b): audit approved twice, but rounds 0 and 1 failed the A276 shell check because the leaked `vite --port 5207` (pid 1993940, run 2407's dev server, backlog F583) held the port, and round 2 failed typecheck. No queue row names it again.
- **G904f1** (run 2419, kept `p1/gorge-intfloat` at e43c9c56e): typecheck failed on probe imports; the round-1 audit found an out-of-scope edit of `tools/probes/entry-replay-1218.spec.ts`. Its content then merged as G904 (review-only), so nothing is left.
- **G903f1** (run 2422, kept at 036ccb8ee): the giac-regress exporter test failed in round 1, and the round-2 audit found two comments still describing the old rule. Pass 350's G903f2 changed the comments only and merged.
- **G906** (run 2435, `p1/gorge-sqrtquot` kept at 4bf5dff37): the worker could not read Giac's `sym2poly.cc` (the `_build` deny rule), wrote only red tests and said not done. Held, see below.
- **G905f1** (patch 0106, branch `p1/gorge-eqirr`) was not run: the owner dropped it from lane A for usage (waits for the tag).
- Two PC crashes (about 00:45 and 01:03 on 12-19, in run 2431's and 2432's golden gates) cost run 2431; run 2433 finished the work with no new worker (A258). The host rebooted at about 16:22.

## What went wrong
- **Probe imports**: G909, G903f1, A306, G904, G904f1 and G906 all failed a pre-flight or round-0 typecheck on `entry-replay-1218.spec.ts`' imports until G909 fixed them (e8638e3bd); two audits sent a branch back for touching that file.
- **The giac-regress exporter test** failed on G903f1 (round 1), G906 (round 0) and G903f2 (round 0 golden regress): a package that moves `tests/golden/home.yaml` must regenerate the exporter files.
- **Waits**: host-cpu 2641 s (R1054), 2578 s (G903f1), 3380 s total on A305; the integ queue 2849 s on R1054 and 3675 s on G522.
- **Flakes** in the log: `settings.spec.ts` "fit at 360 × 740" (R1055, 1 line), `copyselection.spec.ts` Function Symb line (G904, 1 line), `nodigit.spec.ts:36` and `unitplace.spec.ts:207` (pass 351).
- A306's worker ran `pkill -f scripts/pipeline.test.sh`, which may have killed another lane's running self-test.
- **Cost as logged**: about **$31.5** for package runs and passes (passes $5.66), plus henri $9.48 (lane A $3.84, lane B $2.52, lane C $3.12). Runs 2431, 2432 and the report job have no token line.

## Opus passes (NOTES)
- **349** (G844f1, G902 ok; G904, G903, G905 fix; G522 ok, unmerged): CORE 83/83 on phase-1 9b4ef2647 plus b54db4e13. G844f1's Extremum reads a corner's kind at four offsets (new F582, known limit); G902 is Giac patch 0105, so G905's patch moves to 0106; the leaked vite is F583; G906 (row B96, F581) written for `sqrt(pi-4)/sqrt(4-pi)` showing `-i`. docs check passes (brief 33.7/40, backlog 19.7/20, decisions 39.4/40, docs/04 69.8/70 kB).
- **350** (G909, R1054, G908, R1053, G907, R1052, R1055 ok): CORE 83/83. Answers recorded: a power's base is the last term before the caret plus a trailing × ÷ · (R1054), the judge reads ⚠ 0 against a tiny value as ok and ≈ 0 as wrong (G908), Shift + Space is a `type` action so the fix is in delete.ts (R1053). FIX G903f2 ran; FIX G905f1 and the review-only G904, G906, G522 rows were queued. decisions.md 40.0/40 kB.
- **351** (G903f2, G904, G522 ok; G906 fix, held): CORE 83/83 (known 0). Room: older defaults (passes 308–315 and others) moved to `archive/decisions-2026-11.md`; decisions.md 34.4/40 kB. G906 and G905f1 wait on the owner's answer on a readable Giac source.
- **Nightlies** (the only two this stretch, lane A's): nightly 350 entrysweep 125 runs, 2 new (seed 1797632203); sweep 28492 runs, 5 new; casback 3941 runs, 0 new; viewsweep 11140 runs, 2 new; unitsweep 14200 runs, 0 new. Nightly 351 entrysweep 99 runs, 3 new; sweep 28663 runs, 8 new; casback 3990 runs, 0 new; viewsweep 10383 runs, 1 new; unitsweep 14215 runs, 0 new. All known 0; the log names no package for the new rows. The APK n62-df0ba5311.apk (14.5 MB) went to the sync folder at 23:51.

## What the owner must do
1. **G906's Giac source** (decisions.md "Needs the user", pass 351): may the pipeline unpack Giac plus patches 0001–0105 into an untracked `.tasks/giac-src/` (a small A package; recommended), or should the `_build` deny rule be lifted? Until then G906 (red tests only) and G905f1 wait. This hold stops every Giac patch package.
2. **Release**: v0.1.0-preview.7 after lane A's queue is over (owner, 12-19: tag, push phase-1, master and the tag, Pages, delete the preview.6 pre-release).
3. **Push phase-1** when content (d5c88f2d1; the last push in the log is df0ba5311).
4. **The device**: set `ANDROID_SERIAL=HA24BZ2Y` with the Tab One plugged in; DEVICE SKIPPED at every pass.
5. **The leaked vite** (F583): confirm `ss -ltnp | grep :5207` is empty. G522's rerun passed its A276 check at 19:20, so the port was free then.
6. **Other open items** in decisions.md "Needs the user": R502 without R521 (N83 is held, the recommendation is a small fix before the tag), R1022's bracket on a lone □ (keep), G873f1's period (a later package takes the set one period further), R834's ✕ reach (phone check), R706's notes length, R779's drag on the Fairphone 6, and A231's Edge hand check on win99.
7. **Decide A305's branch** (`p1/annabell-nightlywhy` at 874d3ec6b, NOT MERGED, no row): rerun review-only or drop it.

## Queue left for the next run
- **Lane A**: N83 (R521) held until after the tag; G906 (B96) and G905f1 (B92) held (pass 351 dropped B96 from the lane; G905f1 waits for the tag); B79 onwards wait for the tag (wind-down: only fixes join). Pass 351 left no FIX line, so lane A's queue is empty today.
- **Lanes B and C**: stopped by the owner; their rows wait for after the tag. Lane C's A305 is the only open branch.
- **No package yet**: F581 (G906's `sqrt(pi-4)/sqrt(4-pi)` sign), F582 (Extremum at a double root of f′), F583's cleanup of dev servers a stopped check leaves, the nightlies 350 and 351's new rows.
