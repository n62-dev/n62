<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-02, second night section (lanes A and B, 08:12 to 13:14)

Both lanes ran after the usage limit lifted (the 37 hours lost are in `2026-12-02-night-report.md`). Lane A started at 08:12 with a cap of 5 steps (three work steps, then the two closing steps); lane B started at 08:23, ended at 11:01 for want of a row, was restarted at 11:28 and ended again at 12:01. Pipeline runs 1821 to 1828 (the report is job 1830): 5 package runs, 2 Opus passes (274 on lane B, 275 on lane A), 2 device steps (both skipped). **Four package runs merged** (R840f2, G819, R834f2, A283); R953f1 is NOT MERGED. phase-1 stands at **9d8fbdb2**; the log shows no push.

**Core list:** desktop CORE 82/82 at pass 274 (phase-1 9adcaff8) and at pass 275 (known 0, phase-1 f0274972). **Device: DEVICE SKIPPED** both times (`ANDROID_SERIAL not set`; no device run has read code since pass 270).

## Merged into phase-1
- **R840f2** (ron, Sonnet, run #1821): **c100ae3f** (audited 6b63f992). R302's six kill tests now run in the quiet project (E2E_TIMING), sheetedge Copy waits for a done row; this also lands R840f1's two waits for the `matrix:M` row. Checks passed in round 0. $0.59.
- **G819** (gorge, review-only, run #1825): **33d49436** (audited b31c81b71). Patch 0078 (simplify's root substitution no longer takes pi as its variable). The merge conflicted on the deleted package file and brief rows B30/B31; gorge resolved it. The shared engine is now key 33c469c6c365b93b, giac.wasm sha256 0d95b72db12e4a7b0d27dfae6c8855d57aef04862f45ec6c4bb642159882c359 (old kept as gsl.prev). $0.88.
- **R834f2** (ron, Sonnet, run #1826): **f0274972** (audited 64fc35e0d). The picked-row gallery shot taps the row's padding, clear of the ✕, waits for the whole row to light and checks no row was deleted. A docs pre-flight round (gallery.spec.ts 892 lines over its 880 baseline) was free; gallery.spec.ts is back at 880. $1.10.
- **A283** (gorge, Sonnet, run #1827): **7d2d3cff** (audited f63a356cf). CI bars; checks passed in round 0. $1.35.
- Opus pass 274: **abf37e14**. Opus pass 275: **9d8fbdb2**.

## Unmerged
- **R953f1** (ron, Sonnet, run #1823, `p1/ron-entrysweep`, kept at 36326ffc). Round 0: audit APPROVED, e2e red on sheetsview "412 × 915 › (a) Copy ›: the sheet lies in the history area and clear of the keypad". Round 1: audit FIX (the worker had edited `sheetsview.spec.ts:57`, outside R953). Round 2: audit APPROVED, e2e red on unitfind "R893 control: a constant picked in Home goes on the line as its chip". Pass 275: the code is right (drainLimit is last offset + 3 with Vitest cases, R953's "Enter on an empty box" decisions entry deleted, README has its s2 sentence); both reds are listed load flakes in specs the branch does not touch. It got no flake rerun because the rerun rule (`pipeline-logs.ts` line 203) is off whenever a non-spec file under `app/test/` changes, and this branch adds the entrysweep modules. A284 fixes that rule. It waited 2340 s for integ and 1784 s for host-cpu in this run. $2.19.
- **R877** (`p1/ron-switchrows`, 802d3dca): not touched; row 916c is its review-only merge.
- **R910** (`p1/ron-themefloors`): not touched; waits for the owner's gallery yes.

## What went wrong
- **e2e flakes under load** decided two of R953f1's three rounds and appeared in both passes' own e2e (pass 274: 13 failed under load, 12 passed alone with repeat-each 3; pass 275: matrixedit "a list [1,2] in a cell is refused" and settings "fit at 360 × 740 … Data: its last row", both 3 of 3 alone). R956 takes four races (fontscale, sheetsview Copy, unitfind R893 control, a key sent to the matrix sheet before its rows are drawn, ten sites).
- **Golden invariants over its clock** in pass 274 (184 s against 125.2 s under load; 122.0 s alone, GOLDEN GATE PASSED).
- **Nightly casback FAILED** at nightly 274 and 275 (no output, timed out after 1200 s; the seed that took 614 s at 20787 now does not finish at 20789). This is a backlog line.
- **Lane B ran dry** at 11:01 (henri: SHIFT DONE) because no row was left; pass 274's queue and the owner's restart gave it A283.
- **Worker alive over 30 min with no reply file:** R953f1 (09:04).
- **Cost as logged:** about $13.5: package runs $6.11 (R953f1 $2.19, A283 $1.35, R834f2 $1.10, G819 $0.88, R840f2 $0.59), Opus passes $7.40 (274 $4.62, 275 $2.78). Henri's calls and the report job are not yet logged.

## Opus passes (NOTES)
- **274** (G815f1 ok, G819 ok): G815f1's held-abs double check is decided on a bare text at P and P + 20 and refuses a disagreement as undecided; Giac calls per Enter for `abs(cos(exp(factorial(10))))` in CAS go from 14 to 16. G819's code and rows are right; its only audit finding, the backlog's Giac upstream line, was written on phase-1 by the pass. CORE 82/82; typecheck 0; vitest 433 files and 7971 tests; Find index rebuilt. Docs 2a3f8510 and a7a28743 on p1/pass-274 (backlog at 20.0 of 20 kB). Nightly 271 found nothing new (casback is G809's matrix family plus G819).
- **275** (R840f2 ok, R834f2 ok, R953f1 ok not merged): CORE 82/82 (known 0), typecheck 0, vitest 434 files and 7982 tests, e2e 3613 passed, 13 skipped, 2 failed (flakes above). No golden run (no engine or parser code changed). Docs 5910ff9c on p1/pass-275 (brief rows, R956, A284, R957, R834f2's file deleted, backlog casback line). R953's merge will add the decisions entry "R953, b6 and the power key's bracket", which the owner answered on 2026-12-02 (R957); R957's Docs step deletes it with Needs the user item 21; decisions.md stands at about 39.4 kB until then.
- Nightly 274: sweep 12 new (seed 1796201261), casback FAILED, viewsweep 19 new (seed 20789), unitsweep 0 new. Nightly 275: sweep 13 new (seed 1796211731), casback FAILED, viewsweep 19 new, unitsweep 0 new. All 0 known; the new lines repeat earlier seeds and families.

## What the owner must do
1. **Needs the user:** item 20 (R910's colours in the gallery: a yes merges it, then R911), item 19 (R834's ✕ reach, about 38 px), item 12 (R840's edge on the Fairphone; R836's TalkBack "Ans, 5"); item 21 goes with R957. R899's G2 check (2+ Enter) still gates row 888e10.
2. **The device:** set `ANDROID_SERIAL=HA24BZ2Y` with the Tab One plugged in for the next night.
3. **Push phase-1** when content (9d8fbdb2).
4. **Restart the lanes.** Lane B has no row until A284; lane A's closing steps are done.

## Queue left for the next run
- **Lane A:** 274a **R956** (ron, Sonnet, `p1/ron-e2eraces`) first; then E1 as a review-only merge, `scripts/pipeline.sh ron "R953" --no-worker --audit-model auto`, of `p1/ron-entrysweep` at 36326ffc, after R956; E2 R954 to E5 as written; then 888e10 R899 (waits for the owner's G2 check), 916c R877 review-only, 916d R878, the rest unchanged. 926a R910 only on the owner's yes, 926b R911 after it.
- **Lane B:** new first row B30a **A284** (gorge, Sonnet, `p1/gorge-flakeimports`: a changed test module blocks a spec's flake rerun only when that spec imports it). Pass 275's queue still says "then B31 as written", but G819 (B31) merged at 11:01 as 33d49436: henri should find no B31 left.
- **No package yet:** matrixsize's `openM` race (R956's ten sites may cover it), theme-gen.ts's split (after R910 merges), the casback timeout, the unread nightly lines.
