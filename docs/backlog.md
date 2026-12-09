<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Status and backlog

Where we are and what is left, one or two lines per open item. Package order: [shifts/brief.md](shifts/brief.md) section 0, each package's cause, steps and tests in [shifts/packages/](shifts/packages/). Done items leave this file (the archive and git keep them).

## Where we are

| Stage | State |
|---|---|
| Milestones 1–3 (2026-10-11), 4a, 4, 5, 6 | Built (the lists, and the core freeze P23: [archive](archive/backlog-2026-11.md)). Open: the trust features' gate (Find per key on the Tab One: p95 14.1 ms ≤ 16, A74, E3 met), the unit gate (Next, below) |

## Needs the user
0. **The core list (P23):** cut or extend [tests/core/core.yaml](../tests/core/core.yaml); do the [hand check](../tests/core/MORNING.md) before a release tag (P25; about 10 minutes, 15 cases; tell the next session what failed); keep the automatic runs' device plugged in, unlocked and on the charger (A32, A33). The one-time checks: [ONE-TIME.md](../tests/core/ONE-TIME.md).
2. **G2 questions:** item 77 open in `tests/golden/G2-CHECKLIST.md` (R726: Shift twice, Alpha twice on the Virtual Calculator; no code waits on it) (2026-11-19; the G2 answers keys and flow only, decisions.md P5); spot checks of keys and flow (SPOT-CHECK.md items 1–3; maths follows Giac, P5).
3. **From daily use:** the key sequence that left ⌫ stuck "at log" (F39); feel R112 (one pulse per touch) on the next build; more points into [feedback.md](feedback.md).
4. **The new application id** (`dev.n62.calc`, A77): N62 installs as a new app beside the old app Pascaline; on a phone of your own copy what you need, then uninstall Pascaline (the test devices hold only N62, A77). Android's own backup is off (A23).
5. **Tap "Allow USB debugging"** on a device when it shows `unauthorized`.
6. **v0.1.0** (the days: [release-0.1.0.md](release-0.1.0.md)): now your look at the UI on the Tab One (R224's wide layout turned sideways; N62, Black & White, Solarized in Dark, Light, High contrast and Plain keys; the round pad, italic letters, ▾, ⚙; a selected and a matrix chip, R748 (no eye on its shots yet); A82's list); the video on the release candidate; after the push, the issue forms on GitHub's New issue page (A81); before a tag, read [release-notes/0.1.0.md](release-notes/0.1.0.md) (A292; A91 adds to it).
7. **T1's hands-on items (2026-11-16):** A202's ear check (the Tab One, Key click on: press 5 keys with Android's touch sounds on and 5 with them off; a click each time?); A210's feel after it merges (30 % against 90 % on the Fairphone); G9 waits on item 2.
8. **Later:** the outside rounds (two 30-minute rounds after R4b and R24c, [r18](research/r18-outside-test.md)); at milestone 5, time ten tasks by hand (E-notation against units).
9. **R779** (decisions.md): the line's drag on the Fairphone.
12. **On the Fairphone at the next APK (pass 234):** R843's orange Enter in N62 Light; R866's slot line on the unit pad's prefix keys; R863's ⚙ draws as text, not a colour emoji (else R863f1: an inline SVG); R867's drag feel per number or name (decisions.md); R872's Enters in Black & White and Solarized (rest, Shift armed, Alpha locked); R874's faint mark on an empty history (B&W Dark, N62 Dark; the hint's colour, 1.25:1); R933's darker non-digit keys in Solarized Dark and Light and B&W Light (should High contrast follow?); R871's Shift + Fmt legend Cycle; R881's rainbow turns smoothly, grey key texts; R840's window edge; R742's picked row at arm's length (N62 Light, Solarized Dark; Tab One too), its zebra shots; R728's Alpha state, CAS keypad shot; R729's ring and fill, R864's italic x and raised ⁿ, R865's lens and foot bar on Find (main, unit view), R781's Hand = Left; R882's fold hint (the first ⌄ tap on a fresh profile: the hand, its 1.7 s, the card above the line).
19. **R834's ✕** (decisions.md): on your phone tap it (deletes, Undo note), tap just left of it (pick or delete?) and swipe from it; keep its ~38 px reach?
22. **R910** (decisions.md): N62 Light's Shift 0.079 from its key text, or Enter nearer Shift?
23. **R706** (decisions.md): the first start's two cards and the five notes on the phone; shorter note words, one line each?

### Upstream reports (owner; drafts in `../outreach/upstream-reports.md`)
- **MathLive**, filed 2026-10-19: [#3122](https://github.com/arnog/mathlive/issues/3122) (⌫ at `\left…\right`), [#3123](https://github.com/arnog/mathlive/issues/3123) (touch caret), [#3124](https://github.com/arnog/mathlive/issues/3124) (focus restore); [#3125](https://github.com/arnog/mathlive/issues/3125) (Redo after ⌫, 2026-10-20); M5, M7 (`isImplicitArg` takes no matrix, F68, nor i or e, F184) drafted by R75, R334; M6 (no public sideways scroll) drafted by R277.
- **Giac** (B. Parisse, by email; the thread: `../outreach/README.md`). 0001–0051 are in his re-published 2026-11-22 tarball (0043 and 0045 without their G364 and G340f1 deltas; `../drafts/2026-11-22-parisse-tarball/REPORT.md`; patches README's Status column); email 8 (sent 11-23; answer 11-24: 2.1.0-2 unpublished, G788 waits; convert errors, G803); the pin stays giac_2.1.0-1 until a numbered archive (P21; G788). His open points from email 7: `rotate` on an integer (Q34, F241, "probably a bug"), `timeout` without `ckevery` (Q36, unknown); Q30's lower median is intended. Regression files: `tools/giac-regress/` (G89; in the golden gate since G108). Email 9: 0078 (G819), `simplify(cos(sqrt(pi)))` -1 for -0.200293541123374, `simplify(tan(sqrt(pi)))` 0 for -4.89150037979674; subst.cc simplify's root substitution took pi as its variable. Then 0079–0085 (G560, G613, G614, G619, G821, G559); repro in each header.

## Tasks

### Open bugs (everyday reach; order: brief section 0; family n: [bug-patterns.md](research/bug-patterns.md) section 3; each line names its package, which holds the evidence)
- **Nightly 259, extreme reach:** `cos(x+10^22)` and a stored 2ᴇ22 still plot flat: R948 flags literals only; Giac's double `cos(1e22)` 0.8367, right 0.5232 (std::cos, the build's libm; no road reaches it since G812).
- **Casback 268:** inv, linsolve of a near-singular matrix ×10^±7, ±13 break the law (G809). Giac (no package): simplify(9.81^factorial(n)) 15 s at 8, >130 s at 9, `…(10)/exp(0.3)` never (G820 skips them); seed 20787's simplify((asin(e)/pasdeg)^(0.3^x)) over 300 s, still asked (the budget stops the run).
- **E9 of `../drafts/2026-11-28-owner-bugs5/bksp-model.md`** (F495, F496 ✓): not queued.
- **F378, F379 (`../drafts/2026-11-23-owner-bugs4/`).** A271's double back next (the rest ✓). Hardware Esc cannot unfold Plot (its line is hidden; pass 247).
- **F366–F377 (layers study 2026-11-23; `../drafts/2026-11-23-layers-study/`).** F369 open (⌄ folds the keys under the view; no package, nothing lost). Net: `layers.spec.ts`.
- **F516–F521 (pass 300, nightlies 296, 298):** G832 (wrong values under = and ≈; families 3, 4).
- **F522–F524 (pass 303, nightly 300, R976):** F522 G833 (rank ≈ 3 where 2; families 3, 4). F523, no package: R976's FIX rows (a result's own mode) are not in the unit sweep's FORMATS; drawn, 61 rows cut the headline at more digits than the row, which falls to SCI (R976's report). F524: nightly 300's rest, in the background stream.
- **F531 (pass 305, nightly 303).** No package: the rest, in the background stream.
- **F536–F540 (pass 310, G835's and G834's rest).** F536 [G846](shifts/packages/G846.md), F537 [G847](shifts/packages/G847.md) (polished icdfs shown = 0 or decided on Giac's cut value), F538 [G848](shifts/packages/G848.md), F539 [G849](shifts/packages/G849.md) (Giac's gamma and beta tails; families 3, 5, 6). F540, no package: `string(gammad_icdf(2,3,10^-13))` shows "0"; patch 0089's 100000-step walk refuses `poisson_icdf(2*10^5,1/2)` where Giac answered (background stream).
- **F533–F535 (pass 307, nightly 305).** F533, after G832f1: the sweep's `(e^(M/100))^2` [1,1] shows ≈ with 30 digits, right to 9; the view sweep's DEG `inv(cos(M/10^14))` is ≈ 12 digits in Home, ⚠ 5 in CAS (G832's family; rerun seeds 1796678431 and 20794 once it merges, a rest gets a package). F534, no package: RAD 30 `ln(tan(e^(5!)))` drops its imaginary part π (tan(e^120) = −2.1434, family 3); `ln(tanh(7!+0.001))` and `acos(tanh(6140))` show 0 (right −4.09057ᴇ−4378 and 5.40644ᴇ−2667, mpmath at 9000 digits), the background stream. F535, no package: casback's check calls `simplify(tanh(ln(x))) = (x²−1)/(x²+1)` wrong at x = −0.7; it holds (tanh has period iπ): the check learns it.
- **F525 ([R981](shifts/packages/R981.md); S96).** Unit view: Home `2³`, units key, m draws "2 m³ = 8 m³"; 2, units key, m, x³ draws "2 m³ = 2 m³". Same line drawn, two values. Family 1.
- **F526 ([R982](shifts/packages/R982.md); S96).** A comma in a matrix cell (`[ ] 1 , 2`, hardware `[1,2]`, `[[1,2],[3,4]]`) is refused: "expected \end at ','".
- **F527 ([R983](shifts/packages/R983.md); S96).** Copy of a matrix result writes `[[1,2],[3,4]]`; Paste refuses it ("Paste: not a number"); a list round-trips.
- **F528 ([R984](shifts/packages/R984.md); S96).** `(1+)`, `√(1+)`, `1/(2+)` say "unexpected token at '}'" or "…delimiter at ')'", not R575's "the line ends after +".
- **Flaky e2e (reruns pass; find the wait, not a longer timeout):** linetouch.spec.ts "a tap puts the caret…" (5); enginefail.spec.ts "the wasm does not load…" (4); tips.spec.ts "a key press only closes…" (3); settings.spec.ts "fit at 360 × 740: every Settings level…" (4); sheetsview.spec.ts "(a) … in the history area" (4); persist.spec.ts "R302: … 2+3 on the line, a 9 typed in a cell…" (7), "R302: … Clear during the edit…" (6), "R302: … an empty line, a 9 typed…" (3), "a kept line whose chip entry is missing…" (3); foldbar.spec.ts "unfolding from the folded bar…" (6); store.spec.ts "the row bar's Store ▶…" (4); fold.spec.ts "R740: unfolded, Store ▶…" (3), "R740: folded, the sheet's last row…" (3), "folded: a tap picks…" (3), "a layer closed under a sheet…" (3); fit.spec.ts "the Home menu's four rows…" (7), "the History's five rows keep their floor…" (13; its 360 × 740 case too), at 412 × 915; matrixsize.spec.ts "2 adds a column of zeros…" (7), "a 1 × 1 matrix keeps its cell…" (5), "3 and 4 delete the row…" (4); matrixedit.spec.ts "a tall matrix keeps the line in sight…" (3); unittap.spec.ts "R801: … the hardware key m, still types into the slot" (14); entrydash.spec.ts "a job under 50 ms never shows the dash" (5); findrows.spec.ts "a Find key builds only the rows in view…" (15); benchmark.spec.ts "t07 0xFF AND 0x3C…" (14); tasks.spec.ts "t10 … result and budget" (4), "u02 … Copy the last result…" (6); presets.spec.ts "a hide while a preset is being named…" (4).
- **F183, no package (G171's report).** `p(A)^2` (`A:=[[1,2,3]]`, `p(M):={local t; t:=M; return t;}`) is ⚠ 14, not refused: a program with a local has no known body. Fix: a `pure(name)` in Bodies (writesThrough false) so its call is evaluated.
- **F85, no package (G102's Not done; cost only).** A Home input with chips is parsed twice per Enter (G100); the parse is its own bridge-2 call, so G102 could not fold it.
- **F73 (lists, strings: G172).** A list or matrix element only a double values shows its number with ⚠ (longer than 32 elements: Giac's text). Left: `hasFloat` reads `1..3` as a float. Families 5, 6.
- **F207, no package (G173's Not done).** A matrix inside a set, a coefficient vector or an equation keeps Giac's word (`set[matrix…]`, `poly1[matrix…]`, `matrix[[1,0],[0,1]]=x`). Family 1.
- **F215, no package (G328's rest, run 1033).** A name set beside the result keeps the line's ⚠ after a decision or inexact chip: `(A:=5)*floor(sin(10^100)*10^12)`. Family 1.
- **F221 (G322; pass 141).** An inequality's bound shows as Giac's rootof: `solve(x^3-x-1<0,x)` is `{x<(-rootof(…)/54)}`, not x<1.32471795724. After the tag.
- **F209, no package (G179's Not done).** A stored ≈ float through a user function is ⚠: `H:=evalf(sqrt(2))`, `f(t):=t`, `f(H)` (why: f unaudited). A rule needs care: such a line can still rest on an unaudited decision (`when`). Family 1.
- **F256 (night review K7; R354 built, R355 built in run 2054: the entry line draws the dot):** R354, R355 and R370 hold the evidence (pass 302 folded it). R354 draws `F·1(2.5)` and Copy writes "Δ·T" for the product, "ΔT" for the name; the unmarked `= 25` is R355's. The line moves to built after R355.
- **F172:** A73f2 measured (12-08, Tab One): engine ready 1722 ms Home, 1745 CAS, over the 1.5 s bar; 11-08's build the same day 1288 / 1455: the app slowed (run 2084's report). [R990](shifts/packages/R990.md), then [A294](shifts/packages/A294.md) (pass 309).
- **F196, G301 built.** CAS DEG reduces a constant's `pi/180` quotient; a free name or Home keeps it, 5+ `sqrt` are slow (open).
- **F198, no package (named limit).** `1/0`, `tan(90°)` show `infinity` unmarked; `0/0` is refused (G168).
- **F252:** [G537](shifts/packages/G537.md) holds the evidence (S20; pass 302 folded it).
- **nr1116-vg.** Left: a tiny value in a name, or one the double cannot size (S20).
- **Night review 2026-12-04:** [its note](research/night-review-2026-12-04.md): S1 lines nr1204-* and the F312, F435 rests (pass 301) wait for room.
- **F460 (G557's report).** `normal((i*sqrt(-2))^(1/3))` is a rootof worth 1.12246204831·i, stock too (right 0.561231024155+0.972080648620·i). Family 5.
- **F461 (pass 213, code read).** A CAS row that reads a name stored with a unit (G371) has no unit-dropped note; G392's is Home's. Family 12.
- **F462 (G814–G814f2 ✓).** Left, past the cap: a periodic call in a list or matrix (each element deaf; purge(g,h)), a user function's body, `exp(i·X)`, a negative base's power, a store past powLimit (g:=tan(3^(10!)), 8 s); CAS after G815f1: floor, sign, a test, a store on one (deaf guess). Family 4.
- **F480 (G811's rest).** Home RAD 12 `sin(e^[[3.7,10,9.81],[1.5ᴇ3,2.5,5],[π,1,6.02ᴇ-15]])` refuses (right -0.44167507629): at P = 40 the rounded e^M gives an undef sin and Home's ladder stops there (`g811-sin-exp-rad` pending). After the tag (pass 263: a refusal, no wrong value). Family 3.
- **F492, no package (G403f1's report).** `literalStart` throws RangeError on a power tower `2^2^…^2` of 10000 carets, phase-1 too: giacPrint.ts `operandEnd` recurses (via `powersIn`, `constantPowers`). Fix: a stack, or read as too deep (⚠). Family 6.
- **F493 (G550).** The unit view refuses `W!` and `factorial(G·1ᴇ11)` ("could not evaluate") where Home carries σ; a true/false of a σ input (`W>700`) gets no ⚠. Families 8, 1.
- **F514 (G821's rest).** CAS `approx(LambertW(-exp(-1)+10^-20))` at Digits ≤ 14: -1 ⚠ (a double argument; 0084 is MPFR only). At the branch point 0084 reads z's rounding: CAS `approx(LambertW(-exp(-1),-1))` -1-9E-21·i, Home `LambertW(-exp(-1),-1)+1` -1E-340, both ⚠ (right -1, 0). Family 4.
- **F494 (G403f2, run 1690).** Flaky vitest: rainbow.test.ts bw light "every key face against its texts", 5094 ms of 5000 under load: bar its growth.
- **F309, no package (T2; owner: after the tag).** Home σ is first order only: a chip at a stationary point loses σ, near a pole it is too small, never ⚠.
- **F310, F316, F317, F319, no package (T2, low).** linterp refuses an x inside the table when the end check needs > 40 digits; Ans and the last chip are two σ inputs; `floor(evalf(pi,3)*1000)` = 3139 with `=`; weights summing to 0 give `infinity` unmarked.
- **F350–F365 (T4's sessions, 2026-11-16; evidence in each package).** F350 G575, F358 R579.
- **F400–F414, F425–F442 (T6's hunts, 2026-11-16; evidence in each package and `../drafts/2026-11-16-ultra/t6a/`, `t6b/`).** T6a ✓; T6b ✓; unpackaged: F409, F410, F413, F430, F438, F439, F442; F440 stays Giac's (owner).
- **Rootof parts draw from Giac's generator, no package (family 2; G624f1, pass 297).** Home's exact path asks re() and im() of a rootof (`numeric.ts` splitParts), which draws from Giac's random generator: Home `r:=solve(x^3-x-1=0,x)` moves `rand()`, and a later call whose Giac routine restarts at random can change (CAS `normald_icdf(10^-300)` gave undef; Home polishes it, G44f2).
- **F357, no package (T4, S14).** Function Symb: Enter keeps the line on F1 (the owner's G2 check).

### Background stream (extreme inputs; at night, by reach)
Its lines: [research/background-stream.md](research/background-stream.md) (moved 2026-11-22 for the budget; one place, edited there), and since passes 303 and 305 the older lines without a package (passes 146–286).

### Next (packages and order: brief section 0)
- **Units (milestone 5; docs/04 section 4):** the first unit result on the Tab One and the Fairphone 6 (< 1 s). Gate: tasks 1–4 and 10; a unit in ≤ 4 presses at the median; `units.yaml`; the owner's hand timing.
- **Milestone 6, Structure:** built (the archive); after the tag: EN7 (G504); EN4 built (R630: `L(2)`, `M(1,2)` from the keys index, from 1).

### Without a package yet
- **R155f3 (A202, the Tab One):** before MathLive mounts the entry box is 63.35 px, mounted 66.74 px: `--field-h` is 3.4 px short, so the line moves at the mount (bar: 1 px; `checks.device.spec.ts`, marked known).
- **A66f2 (A202):** the Tab One has no vibration motor (Key vibration does nothing there). Its own click (touch sounds off) is called 18–36 ms after the press (median 25; system click 12.5); the 20 ms bar against the pulse needs a device with a motor.
- **R315's edges:** a name stored with a unit whose slot is emptied reads as a pure number without R121's note; such a name as an integral's variable or before a bracket gets a slot the parser may refuse; as a sum's or a limit's own variable it gets no slot on its whole line (R315f1; pass 290: read as pure, with R121's note, nothing refused).
- **R41's device check** (the owner's hand; rules section 3): the list is in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device" (pass 287; one place, edited there).
- **G9. Number formats against the G2** (item 15): decide in the settings and help pass.
- **The pipeline (A201 takes red-first's ids and the audit model):** the size test skips CSS; red-first runs vitest on the branch's engine and counts a vitest file by its added test or assertion lines (A67).
- **A digit on a disabled sheet row (R862; pass 232, decisions.md):** runs nothing with no feedback (`Sheet.activate`); docs/05 rule 4 wants a dead press's short haptic "no" in every sheet (the unit view's ☰ Number into Home and Store in with no result; Tools, Store, Settings rows). Family 7.
- **gallery/ outside typecheck (R373, pass 289):** app/tsconfig.json includes no `gallery/`, so svelte-check never reads the shot modules; add it, and fix the two dynamic import strings R373 found.
- **A review's probes skip typecheck (pass 292):** review 12-04 merged `tools/probes/review-1204` imports of its worktree; phase-1's typecheck was red until G578f1 (7b840c61c). Its merge should run probe-imports.
- **pydiff.test.ts without the Find index (R506f1, pass 302):** its 3 cases fail on a tree without `npm run index`; skip them there unless FIND_INDEX=required, as queries.test.ts does.
- **R970's rest (pass 304):** dead exports and copies in files that queued rows name (by file and row: R970's report, `cd6e89cac`); one package once those rows merge. `sync/queue.ts` keeps its own count: an import of `state/isCount.ts` makes it a chunk past the start pin.
- **tools/probes/results-geometry.mjs stale (R355, pass 305):** it waits for `row-actions`, gone from app/src.
- **C3. CI** (needs your OK);

### MVP release (docs/02 section 8)
- **R1. v0.1.0, the APK and the website from one tag** (A8 done: `.github/workflows/release.yml`, the checklist [release.md](release.md); left: `v0.1.0`; the bar: [release-0.1.0.md](release-0.1.0.md)). **R2. Play testing track:** never published without your OK. **R3. Screenshots and store graphics.** **R4. The help pass** (About: R87; one APK hash from two `./build.sh --unsigned` runs: annabell, A7).

### v1 and later
In docs/02 section 8; P8 defers most of v1 behind the engineer core. v1: Statistics, Inference, Parametric/Polar/Sequence, Finance, Linear/Triangle solvers (RPN: v0.1.0). v2: Advanced Graphing, Explorers. Spreadsheet, 3D: on their triggers; Geometry not planned (must-have E).
