<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-02 (lane A, 2026-11-30 14:24 to 2026-12-02 07:59)

Lane A started again at 14:24 on 2026-11-30 with a cap of 4 steps (two work steps, then the two closing steps). Lane B did not run: the owner stopped it at 13:10 and its last step ended at 14:22 (reported in `2026-11-30-night-report.md`). Pipeline runs 1815 to 1818 (the report is job 1820): 2 package runs, 2 Opus passes (272, 273), 1 device step. **No package run merged** (R840f1, R953 both NOT MERGED after two fix rounds); the only merge is Opus pass 273's, **764c88cf**. The log shows no push: phase-1 stands at 764c88cf.

Most of the shift was lost to the usage limit. Pass 272 died at 17:55 on 2026-11-30 (`claude exit 1`, no file changed) and `night.sh` waited in 900 s steps until 07:00 on 2026-12-02, about 37 hours. Pass 272's command was then re-run at 07:00 and got number 273 (272 was taken). The nightly 272 never ran.

**Core list:** desktop CORE 82/82 (phase-1 a2b86c38) at pass 273. **Device: DEVICE SKIPPED** (`ANDROID_SERIAL not set`, pass 273; no device run has read code since pass 270). Gates at pass 273: typecheck 0 errors; vitest 7971 passed (433 files); GOLDEN GATE PASSED; e2e 3614 passed, 13 skipped, 1 failed (sheetedge Copy ›, see R840f2).

## Merged into phase-1
- Opus pass 273: **764c88cf** (docs cdd291f5 on p1/pass-273: backlog Open bugs F500 to F511 and Needs the user 21; the persist flake line names R302's gap in the quiet project).
- No package merge.

## Unmerged
- **R840f1** (ron, Sonnet, `p1/ron-sheetedgewait`, kept at 0efa9cb4; a test-only fix: sheetedge.spec.ts and persist.spec.ts `gridOpen` wait for the `matrix:M` row before key 0). Run #1815: round 0 audit APPROVED, e2e red on persist R302 "control: a hide with the grid open and no edit keeps 2+3"; round 1 audit FIX (`helpers.ts:289` and `:304`, `waitKeptLine` timeout raised from 8 s to 20 s); round 2 audit APPROVED, e2e red on persist R302 "2+3 on the line, a 9 typed in a cell, a hide and a kill". Pass 273: the test change is right. The reds are the known kill flake: the branch edits persist.spec.ts, so the flake rerun (A129) skips those tests, and R302's describe is not in E2E_TIMING. Fixed by **R840f2** (below). $1.07.
- **R953** (ron, Opus, `p1/ron-entrysweep`, kept at c74b9f5d; entry sweep 1). Run #1816: three audit FIXes, none of them red tests. Round 0: `tests/golden/entrysweep-known.yaml:8-33` names known rows under F500 to F507 but `docs/backlog.md` has no lines for them; round 1: the same for F500 to F511; round 2: the same, plus a second finding that the b4 drain in `runner.ts` stops at 60 presses (MAX_DRAIN), so a line whose last offset is 60 or more gives a false b4. **$22.48, 53.2M tokens in**, the dearest run of this shift. Pass 273 wrote the backlog lines itself (F500 to F511, Needs the user 21), so the ids question is settled and the known rows keep their ids; the b4 finding is real and goes to **R953f1**. The backlog is at its size budget, so the worker could not write those lines (the same shape as G819's two FIXes).
- **G819** (`p1/gorge-simplifyrootpi`, kept at 7f05cd32) and **R877** (`p1/ron-switchrows`, 802d3dca), **R910** (`p1/ron-themefloors`, awaiting the owner's yes) are unchanged from the 2026-11-30 report; no run touched them.

## What went wrong
- **The usage limit** took about 37 hours (11-30 17:55 to 12-02 07:00). No lane B step and no nightly 272 ran in that time.
- **Pass numbering:** pass 272's command was re-run after the wait and the pass lock gave it 273.
- **Flakes:** persist R302 was red in R840f1 rounds 0 and 2; pass 273's own e2e failed sheetedge Copy › (line 51: the test opened ☰ while the row was still pending; the row's snapshot showed Copy disabled). Both are fixed in R840f2.
- **Audits asking for docs the worker cannot write:** R953 lost three rounds to backlog lines (see above).
- **Nightly 273 casback FAILED:** no output, timed out after 1200 s (nightly 271's casback ran 3919 runs). No casback result for this shift.
- **Workers alive over 30 min with no reply file:** R953 (three lines, 15:43, 16:43, 17:26). R953's worker took 56 min in round 0.
- **Cost as logged:** about $30.7: package runs $23.55 (R953 $22.48, R840f1 $1.07), Opus passes $7.11 (272 $2.07 with no output, 273 $5.04). Henri's calls for this section are not yet logged.

## Opus passes (NOTES)
- 272 (R840f1, R953 unmerged): LIMIT, nothing read, nothing merged.
- 273 (R840f1 unmerged, R953 unmerged): R840f1 fix → **R840f2** (add R302's describe to E2E_TIMING in `app/scripts/pipeline-logs.ts` near line 119, with a Vitest case; and in sheetedge.spec.ts wait for one row with `data-status` done before opening ☰, as rows.spec.ts does near line 152); R953 fix → **R953f1** (drop MAX_DRAIN, loop to last offset plus 3, with the bound in `checks.ts`; delete decisions.md's entry "R953, Enter on an empty box", which is R899's question, and one sentence in `entrysweep/README.md` on s2). CORE 82/82 on desktop (phase-1 a2b86c38); typecheck 0; vitest 7971; GOLDEN GATE PASSED; e2e 3614 passed, 1 failed (sheetedge Copy ›). R899 will also tighten R953's s2 check, so that question is not an owner item. Docs cdd291f5 as above; decisions.md will be about 39.4 kB after R953's merge even with the entry dropped, so the next pass archives settled entries; docs/research is full (150.0 of 150 kB) and backlog.md has 18 bytes left.
- Nightly 273 (all 0 known): sweep 12 new (seed 1796192725), casback FAILED, viewsweep 19 new, unitsweep 0 new. The 3 new unitsweep lines at nightly 271 and the 15 and 10 new at nightly 271's sweep and viewsweep have not been read by a pass.

## What the owner must do
1. **Items in "Needs the user"** (backlog.md and decisions.md): item 21 (new: R953's b6), item 20 (R910's colours in the gallery: a yes merges it and R911 follows), item 19 (R834's ✕ reach, about 38 px), item 12 (R840's edge on the Fairphone, R836's TalkBack "Ans, 5"); items 2 and 10 are unchanged. R953's s2 is R899's, not yours.
2. **The device:** no `ANDROID_SERIAL` was set (DEVICE SKIPPED). Start the next night with `ANDROID_SERIAL=HA24BZ2Y` and the Tab One plugged in.
3. **G819 and R877** still wait as described in the 2026-11-30 report (G819's docs fix and a pass; R877's review-only merge in row 916c).
4. **Push phase-1** when content: the log shows no push (phase-1 764c88cf).
5. **Restart the lanes.** Both are stopped; lane A's closing steps are done.

## Queue left for the next run
- **Lane A, first:** FIX R840f2 (ron, Sonnet, `p1/ron-sheetedgewait`, work on 0efa9cb4 and merge phase-1 first), then FIX R953f1 (ron, Sonnet, `p1/ron-entrysweep`, work on c74b9f5d and merge phase-1 first). Do not start E1 R953 again: it merges through R953f1, and the next pass deletes row E1.
- **Lane A, then:** E2 R954 (its After R953 is met by R953f1's merge), 916a R834f2 (`p1/ron-gallerypick`), 888e10 R899 (waits for the owner's G2 check), 916c R877 review-only merge (`--no-worker`), 916d R878, 926a R910 only on the owner's yes, 926b R911, 929 R847, 930 R848, 931 R849, 885b S57; unchanged.
- **Lane B:** unchanged: B31 G819 (kept branch at 7f05cd32; first the docs fix).
- **No package yet:** matrixsize's `openM` race (after R877's merge brings `openFirst`), the casback's near-singular `inv` and `linsolve` at ⚠ 14, theme-gen.ts's split (after R910), the unread nightly lines above.
