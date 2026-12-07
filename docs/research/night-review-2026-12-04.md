# Night review 2026-12-04

**Status: open** (the eight questions answered as recommended on 2026-12-04, one entry in `decisions.md`; the packages are in the brief and `docs/shifts/packages/`; open: the S1 and S2 lines that wait for room in the backlog, pass 302).

Written 2026-12-04 by Claude (Opus, the coordinator) on `phase-1` `47fe12289`; ids minted and docs written on `fecd9caff`. Eight hunts, each checked by its own verifier; 16 packages (R968–R967, G821–G827, A288–A290) argued by an author and a reviewer in three rounds. Evidence by label: the run's `reports/` and `verified/` (`.tasks/night-review-2026-12-04/`, not in git); probes: `tools/probes/review-1204/`.

## 1. The hunts

| hunt | found | confirmed | refuted | unsure | verifier's new |
|---|---|---|---|---|---|
| ca structure | 5 S3 | 5 | 0 | 0 | 0 |
| fh features | 1 S2, 4 S3 | 4 | 1 (fh-3) | 0 | 2 S3 |
| be maths | 1 S1, 1 S2, 2 S3 | 4 | 0 | 0 | 1 S2 |
| bu app | 1 S1, 2 S2, 1 S3 | 4 | 0 | 0 | 0 |
| dc declutter | 12 S3 | 12 | 0 | 0 | 0 |
| vr ron merges | 1 S2, 1 S3 | 1 (raised to S1) | 0 | 1 | 0 |
| vg gorge merges | 1 S1, 1 S2, 2 S3 | 3 | 1 (vg-2) | 0 | 0 |
| lo leftovers | 8 S3 | 8 | 0 | 0 | 0 |

S1 root causes: be-1 (LambertW near -1/e ≈ -1 with 38 digits), bu-1 (a frozen Ans changes with the decimal mark), vg-1 (Copy › Python of a %, ‰, ppm chip), vr-1 (Memory Undo freezes a symbolic value). The `be` hunt ran only part of its batches (host-cpu was held): section 4.

## 2. The queue past the brief

In the brief: lane A N11–N14 (R968 R963 R965 R966), lane B B59–B65 (G821 G822 G823 A289 G824 G826 G827), lane C C22 (R967). Not rows: R964 (after your answer 3 below), A288 then A290 (day: they change the scripts the lanes run), G825 (weekly extreme night after the tag). R968, R963, G822 wait for R315 or its `f` fix, R965 and R967 for A241's: both are NOT MERGED (R315 after two fix rounds, A241 the same); a FIX from the next Opus pass for R315 unblocks the most. The 76 old packages in no queue are decision 5.

## 3. Backlog lines waiting for room

The backlog is FULL (59 B free). Nothing is written there but a pointer. Each line is by label, no id; family numbers are `bug-patterns.md`'s.
- **nr1204-be-1, -vr-1 (S1, `47fe12289`; G821, G822).** `LambertW(-0.36787944117144)` ≈ -1 (38 digits), right -0.999999887654547 (any x within at least 10⁻¹⁴ of -1/e, both branches); CAS: `f:=x^2+y`, `y:=3`, Memory delete f, Undo: f reads x^2+3, the log holds x^2+y. Rerun: `tools/probes/review-1204/author/rerun.sh nr1204-be-1` (`-vr-1`). Families 4, 2. Done: G821 (MPFR path; the rest is backlog F514), G822 (Home was hit too).
- **nr1204-vg-1, -bu-1 (S1, `47fe12289`; R968, R963).** Copy › Python of a row that read a %, ‰ or ppm chip (or its Ans) writes the shown number (0.42 % × 200 computes 84, Home 0.84); a frozen Ans is read with today's decimal mark (comma → point copies `12345·2` for Ans 12.345). Rerun: `…/rerun.sh nr1204-vg-1` (`-bu-1`). Families 8, 2.
- **nr1204-be-2, -vbe-1, -bu-2 (S2, `47fe12289`; G823, R964).** Solve takes the hole of `sin(x)/x=1` for a root (-8E-34, 0 digits) and refuses the root 1E-20 of `exp(x)-1=10^-20`; Restore silently replaces Function entries, own units, Your keys and Memory deletes made since the last restore. Rerun: `…/rerun.sh nr1204-be-2` (`-vbe-1`, `-bu-2`). Family 3.
- **F312's rest (G559's report, pass 301).** `eigenvals` of a defective float matrix at Digits > 14 is `undef-undef*i` twice (`[[1,1],[0,1]]`) or Not invertible (`[[2,1,0],[0,2,1],[0,0,2]]`): `schur_eigenvectors` divides by d[j][j]−d[k][k] = 0 and its `minv` fails (patch 0085 takes the diagonal only after it). `eigenvects(approx([[1,2],[3,4]]))`'s second column is no unit vector (0.83697, −0.57428) and has no confirmed digit (⚠ 0). Phase-1 too. Family 5.
- **F435's rest (G621, pass 301).** A pole of order 2 or more inside [a, b] whose singular points Giac cannot place shows Giac's words in Home and CAS, no number: `int(tan(1/x)^2/x^2,x,1/2,1)`, `int(tan(sqrt(x))^2/sqrt(x),x,1,3)` (`GIAC_ERROR: Unable to handle singularities…`); G621's `scaledStays` reads |h·f| steady (order 1) only, so a growing |h·f| could refuse them too. Family 5.
- **R581 and R518** (decisions.md "Needs the user", no backlog line; the workers owed them, brief 0c rule 4): "1. R581: a plain-space integer and `1,234e5` stay refused?"; "20. R518: MathLive 0.111.4 now or after the release work?"; and one line per question of section 6.

## 4. To verify

- **vr-2 / bu-4 (S3 if real):** 6, xʸ, ◀, x² leaves `6^2^{□}` (R960's report only); Enter refuses it, no wrong number. By day: one Playwright spec on `[d6, pow, left, sq]`.
- **The `be` hunt's unrun batches** A, D–H, K, L, U, P (commands in `reports/be.md`, "Not covered"): a quiet window.
- **vg-1 end to end** (R968's e2e) and **vr-1 in Home** (G822 fixed it too); **K22's third line** `80*{oC}-5*{K}`: G577 answered it (75 °C, `units.yaml`).
- **From 11-16, still open:** be-4's sub-claim (a chip or Ans of `(1/(pi-4))^0.5`; G398's rows `precision.yaml:1729-1753`, none with `before:`); vr-3's G sub-case; vg-1's other forms (sinh, Gamma, quotients); G369's ratio units on a fresh index; S20 (does the interval build confirm e for `(1+1/cosh(1000))^cosh(1000)`); K29 (the Node check row, `release-0.1.0.md:34`); 11-16's bu-2 (the sync offer over typing at start; a device run).

## 5. Items to place

- **Carried (11-14, 11-16):** AZERTY chords; a frozen writer tab and Use here (`state/handOver.ts:15-30`); A40's device path; 11-09 vg-2's nine hangs; engine-made English in the info lines (`engine/analysis.ts:209`, `solve.ts`, `solve1.ts`); one IndexedDB open per call (`state/storage.ts:84-91`); the held list (docs/03 rule 5).
- **For the Opus passes:** files near 800 lines (ca-2): `apps/function/app.svelte.ts` 800, `views/modeSheet.test.ts` 799, `units/view.test.ts` 798, `clipboard/python.ts` 797, `App.svelte` 788, `state/session.svelte.ts` 786, `input/parse.ts` 774, `views/Sheet.svelte` 773, `entry/boxes.ts` 772; fast growers `StatusLine.svelte` 306 → 631, `units/view.ts` 455 → 676, `sheet.svelte.ts` 467 → 675. The `gcd` copies (two return |a| for a negative argument, `keyboard.ts:301` does not) and `pow10` are number code: a gorge Opus package if wanted. A pass that adds a decisions entry checks its backlog line is in the same diff.
- **Amendments written into the open packages' texts** (not yet applied; a pass does them with the id): G407 (ca-4: 560 text lines outside engine and units, `readsWordOf` named for a gorge package), R354 (its two paste controls: `a·b` and `ΔT` are refused until G784), G534 (map `{id}` through `find/units.yaml`'s `rename:`; `{cup}` is 250 mL), G577 (K22's row), R267 (the three `isObj` copies), F61's line in `background-stream.md` (vg-2: DEG `round(sin(10^50),5)` -0.99929, right -0.98481).
- **bug-patterns.md, section 4 lead:** be-1: every special function Giac keeps symbolic is trusted by the agreement check alone; an edge list per tier-1 function (branch points, poles, zeros) as golden rows finds the next one.
- **Declutter not done here:** dc-10 (`docs/research/t5-ui/`, 342 kB, parked until A241 merges: move four files to `docs/archive/t5-ui/`, `git rm ui-map.md`), dc-11 (decision 6).
- **Owner's checklist (after the lanes stop):** `git worktree remove` pass-229, pass-236, pass-261, pass-276; `git branch -D` the 5 superseded branches (pass-236, pass-276, ron-linetouch, ron-rowangle, sandra-docsroom) and the 20 merged `p1/*`; drop the stash "r552-size-tmp"; decide `keep/eve-gestures` (1.7 GB) and `../n62-next` (2.1 GB); leave the lanes' branches. Memory: `debloat-2026-11-16` is overtaken (no history rewrite, `release-0.1.0.md:39`). Drafts `2026-10-21-packages`, `2026-11-01-release`, `2026-11-07-pipeline`, `2026-11-08-desktop-move`, `2026-11-09-pipeline-failures` are history.

## 6. Questions for the owner

1. **G784 (fh-1, fh-4):** Paste refuses N62's own Copy of an input (`sqrt(2)×3`), any formula and `3+4j`. Recommended: paste a non-number as typed characters (Copy's characters mapped to keys), still one term on a line with text (R937, decided); `j` as i only after your word on the name rule; one ron package after the tag.
2. **be-4 (M4-5):** a Giac double at a zero of a Bessel, Airy or Psi function keeps 12 digits under a bare ⚠, wrong from the first (`besselY(0.8935769662791675,0)` even the sign). Recommended: draw the mark alone.
3. **bu-2's scope (R964):** Recommended: Restore silently offers when a part the user made differs (`app.function`, `app.solve`, `units.own`, `unitPadCells`, `userKeys`, `userKeysAlpha`, `presets`, `defs`, `rpn`, a cleared history); settings, taps, view, place, entry, word, fmtSay, unit targets apply silently as today.
4. **fh-5:** a few words on a history step (the work report's step names). Recommended: wait for a tester ("no notes feature" stands).
5. **dc-8:** 76 package files sit in no queue (R267, R268 from 11-09 among them). Recommended: one coord pass places or drops them.
6. **dc-11:** The owner-testing guide is overtaken. Recommended: `git rm` it; `feedback.md:21` stops citing it.
7. **K22 (decisions.md:21):** G577 part 2 (your yes to T + ΔT) gives `80 °C − 5 K` = 75 °C; K22 recommends keeping the refusal. Recommended: G577's rule answers K22.
8. **Backlog room:** about 2 kB of new lines (section 3). Recommended: one coord pass folds "Open bugs" lines whose package holds the evidence into one-line pointers inside the 20 kB (decisions.md:33 keeps the budgets); the lines then go in.

## 7. Budget

Research notes: 105 kB of 150 after dc-1 to dc-3 (arch review, name rules, r-solveunits, r22 and the 11-16 note archived) plus this note. Backlog FULL (59 B), decisions 37.7 of 40 kB, brief 35 of 40 kB, docs/04 untouched.
