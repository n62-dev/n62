<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Status and backlog

Where we are and what is left, one or two lines per open item. Package order: [shifts/brief.md](shifts/brief.md) section 0, each package's cause, steps and tests in [shifts/packages/](shifts/packages/). Done items leave this file (the archive and git keep them).

## Where we are

| Stage | State |
|---|---|
| Milestones 1–3 (2026-10-11), 4a, 4, 5, 6 | Built (the lists, and the core freeze P23: [archive](archive/backlog-2026-11.md)). Open: the trust features' gate, the unit gate (Next, below) |

## Needs the user
0. **The core list (P23):** cut or extend [tests/core/core.yaml](../tests/core/core.yaml); do the [hand check](../tests/core/MORNING.md) before a release tag (P25; about 10 minutes, 15 cases; tell the next session what failed); keep the automatic runs' device plugged in, unlocked and on the charger (A32, A33). The one-time checks: [ONE-TIME.md](../tests/core/ONE-TIME.md).
1. **G2 questions:** items 77, 79 and 80 open in `tests/golden/G2-CHECKLIST.md` (R726: Shift twice, Alpha twice; R367: a known's field, 2π·50; R370: Home F1(2.5) with F1(X)=X²+1, and after Clear; on the Virtual Calculator; no code waits on them) (2026-11-19; the G2 answers keys and flow only, decisions.md P5); spot checks of keys and flow (SPOT-CHECK.md items 1–3; maths follows Giac, P5).
2. **From daily use:** more points into [feedback.md](feedback.md).
3. **The new application id** (`dev.n62.calc`, A77): N62 installs as a new app beside the old app Pascaline; on a phone of your own copy what you need, then uninstall Pascaline. Android's own backup is off (A23).
4. **Tap "Allow USB debugging"** on a device when it shows `unauthorized`.
5. **v0.1.0** (the days: [release-0.1.0.md](release-0.1.0.md)): now your look at the UI on the Tab One (R224's wide layout turned sideways; N62, Black & White, Solarized in Dark, Light, High contrast and Plain keys; the round pad, italic letters, ▾, ⚙; a selected and a matrix chip, R748 (no eye on its shots yet); A82's list); the video on the release candidate; after the push, the issue forms on GitHub's New issue page (A81); before a tag, read [release-notes/0.1.0.md](release-notes/0.1.0.md) (A292; A91 adds to it).
6. **T1's hands-on items (2026-11-16):** A202's ear check (the Tab One, Key click on: press 5 keys with Android's touch sounds on and 5 with them off; a click each time?); A210's feel after it merges (30 % against 90 % on the Fairphone).
7. **Later:** the outside rounds (two 30-minute rounds after R4b and R24c, [r18](research/r18-outside-test.md)); at milestone 5, time ten tasks by hand (E-notation against units).
8. **R779** (decisions.md): the line's drag on the Fairphone.
11. **On the Fairphone at the next APK (pass 234):** the look-and-feel list in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device".
18. **R834's ✕** (decisions.md): on your phone tap it (deletes, Undo note), tap just left of it (pick or delete?) and swipe from it; keep its ~38 px reach?
22. **R706** (decisions.md): the first start's two cards and the five notes on the phone; shorter note words, one line each?
23. **A stronger charger for the Tab One** (A294): on USB its battery fell from 17 to 11 % in a run; device steps stop at 10 %, A300's map run needs 50 %.
24. **`/dev/kvm` for the emulator** (A317; decisions.md): the boot line in win99's `/etc/wsl.conf`; start the emulator by hand until it holds.
24a. **`=` in a power's base** (decisions.md): should it leave, so x², x, =4 reads x²=4?
25. **The pre-push hook (A252) is installed in no clone:** run `tools/hooks/install.sh` in the main checkout (at a phase-1 commit) and on lin99; until then a hand push is unguarded.
26. **R1105, R1111** (decisions.md): keep c45's ≈; put the removal tests' counts in the export?

### Upstream reports (owner; drafts in `../outreach/upstream-reports.md`)
- **MathLive:** #3122 to #3125 are fixed in 0.112.0 (2026-12-29), which comes with [R1112](shifts/packages/R1112.md); M5, M7 (`isImplicitArg` takes no matrix, F68, nor i or e, F184) drafted by R75, R334; M6 (no public sideways scroll) drafted by R277.
- **MPFR** (G928; no draft yet): 4.2.2's `mpfr_asinh` squares x with no overflow branch (`mpfr_acosh` has one), so on a 32-bit build `asinh(x)` past 2^(2^29) is ln x, ln 2 short. Our side: patch 0109, which goes to Parisse too. A short report by you to MPFR's list, after the tag.
- **Giac** (B. Parisse, by email; the thread: `../outreach/README.md`; each patch's state: the Status column of `engine/giac/patches/README.md`). The pin stays giac_2.1.0-1 until a numbered archive (P21; G788). His open points from email 7: `rotate` on an integer (Q34, F241), `timeout` without `ckevery` (Q36). Regression files: `tools/giac-regress/` (in the golden gate since G108). His 11 Dec changelog says 2.1.0-4, still no numbered archive. For the next email (G922), as a question: a program's parameters and `local` names are seen by every function it calls (`a:=7; f(x):=a*x; map([1,2],a->f(1))` gives `[1,2]`, with lexical scope `[7,7]`); is that rule meant to stay? N62 refuses such lines.

## Tasks

### Open bugs (everyday reach; order: brief section 0; family n: [bug-patterns.md](research/bug-patterns.md) section 3; each line names its package, which holds the evidence)
- **F378, F379 (`../drafts/2026-11-23-owner-bugs4/`).** A271's rest, open: Android 16, no device, and with TalkBack on the second back did not leave in A271's injected swipes: a hand check. Hardware Esc cannot unfold Plot (its line is hidden; pass 247).
- **F366–F377 (layers study 2026-11-23; `../drafts/2026-11-23-layers-study/`).** F369 open (⌄ folds the keys under the view; no package, nothing lost). Net: `layers.spec.ts`.
- **F539, F540 (pass 310, G835's and G834's rest).** F539's rest: gammad_icdf's cut stays (row icdf-cut; families 3, 5, 6). F540: [G862](shifts/packages/G862.md). F552: research/background-stream.md.
- **F571 (pass 336; R1020's rest):** in line entry ⌫ still takes the one-line ^ with a function key put before it when ▶ ◀ came between (`xʸ ◀ asin ▶ ◀ ⌫`), and with DMS put before a ^. Families 7, 10. No package.
- **F556 (G869's rest, pass 328):** Home `sqrt`, `ln` and `^(1/4)` of `2*exp(3*acosh(-2))` take the cut's wrong side, ≈ every digit. No package: `simplify(exp(-3*acosh(-2)/2))` ≈ −0.5176·i (right +0.1387·i), `simplify(sqrt((sqrt(3)-2)^3))` ≈ 7.21·i (right 0.1387·i). Family 4.
- **F526 (S96).** A comma in a matrix cell (`[ ] 1 , 2`, hardware `[1,2]`, `[[1,2],[3,4]]`) is refused: "expected \end at ','". Rest: hardware `[[1,2],[3,4]]` still nests a matrix in each cell (R983 reads that text on Paste).
  - **nr1208-vg-2 (G853 ✓).** Left: `(x-1/3)^2+10^(-40)` ∩ `0` reports a crossing (there is none).
  - **nr1208-be's rest (G851, G852):** `int` of `(x/x^4)^(1/3)`, `(-1/x^3)^(1/3)` (∞), `(1/x^y)^(1/2)` (error).
- **Flaky e2e (reruns pass; find the wait, not a longer timeout):** the tests, each with its fixing row (R1024) if any, are in [known-flakes.txt](../app/test/known-flakes.txt). Not in it (3 FLAKE lines, pass 354): bksp-struct.spec.ts "F502: the sweep finds nothing on cas line: shift+neg shift+enter d7 bksp pow bksp". vars.spec.ts "Vars by keys: a typed letter" (runs 1841, 2499). hwkeys.spec.ts R45 "2x typed at once while Function opens … (second visit)" (run 2098, pass 360): the x is lost, not late. linetouch "a tap puts the caret at the touched term" lands 2–5 offsets left of the digit, 1 in 150, cause unknown (R1059f1). fmt.spec.ts R871 (line 451, three pulses for two; 1 of 6 alone, pass 375). setaside.spec.ts "a relaunch while the app is open" (runs 1845, 2364, 2543): no Function view within 5 s. nodigit.spec.ts "tapping a no-digit row puts no digit on the line" (runs 2299, 2356, 2381, 2410). slotrefused.spec.ts F1's refusal (runs 2536, 2542, 2610; 4 to 7 of 120 alone). copyselection's Symb row is polled now (R1113, 150 of 150): drop its line in known-flakes.txt with the next e2e package.
- **F172:** engine ready on the Tab One: Home p50 1310 ms, CAS p50 1512 (worst 1552; the bar 1.5 s). [A310](shifts/packages/A310.md) names the long task and holds the evidence; since R1113 `routeMore.ts` loads beside MathLive, so measure the start again (no device since).
- **F252:** [G537](shifts/packages/G537.md) holds the evidence (S20).
- **F312's and F435's rests (from 12-04):** [the 12-08 note](research/night-review-2026-12-08.md) section 5.
- **UI test pass 12-24 (coord; the bug is each package's Why, in docs/shifts/packages/<id>.md; an id goes when its package merges):** F600 (left after R1066, still drawn with the point: Find's preview, the Help cards, Shift + 7's stored lists, the history's "uses" note).
- **F586 (R1057's report, pass 352; no package):** ⌫ after a two-script atom with no base (Shift + Space, 7, End, x²: `_7^2`) takes both values at once. Families 7, 10. Nightly 356 (b6g): xʸ ◀ sin ⌫ empties the line, the ^ included (same with the stop rule before R1059).
- **F636 (R521f1's report, pass 356; no package):** a unit's label drops the `^`: m^(1/2) is drawn `m(1/2)` on every unit row, chip and To Home (`input/chipUnit.ts` textLatex); a result chip whose unit has a power the pad cannot make (m^(1/3)) loses its unit in Units with no word (read, not run).
- **F638 (R1078's report, pass 356; no package):** a hardware `(` typed while a sheet's code loads waits as a key press and types the key's letter (`L(` in Store in: LN). Fix: it carries its character, as R1014's `typed`. Family 7.
- **F649 (pass 360, R1070's rest; no package, after the tag):** a measured constant on Solve's line goes in as its digits (R747), so its mark is lost: `x = G×10^15` (G = 6.6743ᴇ-11) reads `x = 66743` with `=`, where Home marks a row from G. Family 1.
- **R1097f1's rest (pass 377; no package, after the tag):** shared text writes a pasted `\bmod` as `5\bmod(6×10^2)` (the .tex is right); a chip a·b·x reads abx in text, as its chip draws it.
- **R1104's rest (pass 377, probed; older, R903; no package, after the tag):** a hold on a term selects nothing while an empty □ holds the caret (`12+5 ÷`, hold on 12): `lineTouch.ts` `hold` takes the selected □ for the user's selection; a lone □ should count as none.
- **F656 (G873f1's rest; owner 2026-12-27: after the tag):** `solve(sin(x)=cos(2*x) && x>3,x)` is `[]`, unmarked, though 3π/2 is a root: the condition filters G873's period set (−π, π]; a half-line no root of the set reaches needs the set taken one period further.
- **F650 (A318, after the tag):** font scale 2.0, keys mode: key-cap badges cover the faces, KEYS is cut off.
- **F627's and F623's rests (pass 365; no package, after the tag):** Android back before the entry field loads ends a Your units field without the form; Made of refuses a fraction power as `m^frac12`; a library line `True:=1` reads "only definitions may stand", `ln(x):={return x;}` a syntax error. R1101's rest: Made of `m·°C` is refused as `mcdotoC` (`ownUnitsText.ts:16`: ° goes before `\cdot`); Shift + 9 there leaves the form.
- **F647's rests (G924; pass 367; no package, after the tag):** Home shows Giac's syntax error for an operator-name `LOG(…)` or `REVERSE(…)` (not in the refusal's table) and for a CAS-defined `g(x):=DET(x)` called there.
- **F678 to F681 (UI test round 2; before the tag):** [G931](shifts/packages/G931.md) and [G932](shifts/packages/G932.md) (F678, F679), [R1102](shifts/packages/R1102.md) (F681).
- **F680 (its rest; after the tag; no package):** a stats pick goes in as text; `e_`, `i_` in Store in, Vars, the Work report; Find's preview of °C, psi; Base ignores the picked row; CAS ∛8; a web reload loses the half-typed line, a new Android navigation mode too; Solve silent when its job throws; split screen hides the line (`App.svelte`, R1089's aspect rule); a job running at a kill is lost; 16 S4s.
- **F685 (UI test round 3's rest, verified 2026-12-28; after the tag; no package):** CAS forms: `powexpand` merged back, a DEG solve list unsimplified, `texpand(sin(2x))` in DEG, `inv(e^…)`; `makelist(k^2,k,1,5)` is [], Find's `union(` form, `rand(0,1)`, `surd(-16,4)`, `linear_regression` over equal x; `pasdeg` in a copied `mult_c_conjugate(sin(x))`; Find's long titles, Symb labels, sheet titles and the Library clash's names cut; the comma missing in the CAS stored-name note; a mouse drag does not pan the plot; a nightly crash sweep of every Find command (`app/scripts/findcensus.ts`).
- **F667 (G918's report; pass 368; no package, after the tag):** the name list's preview of a name that holds a DEG CAS integral still shows the exact form, e.g. `(-180*cos(pi)+180)/pi`, where the row draws the value.
- **F669's rest ([G938](shifts/packages/G938.md); pass 374):** `unapply`, `evalc`, `trigexpand` and about 14 more rewrite commands still drop such a point, unmarked. No package, after the tag: `diff` and the indefinite `int` drop a test that holds on an interval (`floor(x)=1`), unmarked, as stock does.
- **R1115's rest (web only; after the tag, no package):** after a reload standing on a layer's entry one back does nothing; a long press on back over several entries closes one layer only.
- **F686 (pass 374; older than G929; after the tag, no package):** a function that calls itself in a cases row with an `=` or `≠` test never answers, only Cancel ends it: `f(n):=piecewise(n==0,1,n*f(n-1))`, then `f(0)` or `f(5)` (raw Giac too, cause not traced). With `n<=0`, or with `when(n==0,…)`, `f(5)` is 120. Families 5, 6.
- **F668's rest (R1094f1; after the tag):** a chip, a several-letter name, or a digit after a letter or π in a power's base still lets the ² move (`ab+1²`, `x(2+1)²`; sweep b9 may report it); decisions.md.
- **R1100's rest (after the tag):** ∡, ▶ or AND typed on a one-line power's empty base may still leave a bare `^` (not tried; sweep b9 would report it).
- **F494 (G403f2, run 1690).** Flaky vitest: rainbow.test.ts bw light "every key face against its texts", 5094 ms of 5000 under load: bar its growth. So does flags.test.ts G102, a wasm Exception (runs 2058, 2283, 2357). Also (after the tag): pipeline.test.sh A303 D3, A309 E7, golden steps g325f2, g340, g360.

### Background stream (extreme inputs; at night, by reach)
Its lines: [research/background-stream.md](research/background-stream.md) (one place, edited there).

### Next (packages and order: brief section 0)
- **Units (milestone 5; docs/04 section 4):** the first unit result on the Tab One and the Fairphone 6 (< 1 s). Gate: tasks 1–4 and 10; a unit in ≤ 4 presses at the median; `units.yaml`; the owner's hand timing.

### Without a package yet
- **R155f3 (A202, the Tab One):** `--field-h` is 3.4 px short (63.35 px, mounted 66.74), so the line moves when MathLive mounts (bar: 1 px; `checks.device.spec.ts`, marked known).
- **A66f2 (A202):** the Tab One has no vibration motor (Key vibration does nothing there). Its own click comes 18–36 ms after the press (median 25; system click 12.5); the 20 ms bar against the pulse needs a device with a motor.
- **R41's device check** (the owner's hand; rules section 3): the list is in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device" (pass 287; one place, edited there).
- **G9. Number formats against the G2** (item 15): decide in the settings and help pass.
- **The pipeline (A201 takes red-first's ids and the audit model):** the size test skips CSS; red-first runs vitest on the branch's engine and counts a vitest file by its added test or assertion lines (A67).
- **A shell case reads the whole dry run (pass 357):** `pipeline.test.sh`'s "raised without a reason" greps the bundle too, so a first ron package naming the pipeline script turns it red: anchor it to the log line.
- **A finished package stopped NOT MERGED by its prose (pass 346, run 2398 G862):** `TASK_NOT_DONE_RE` (pipeline-lib.sh) read "an error bound, not done)" inside a sentence as the done field: skip a hit inside a sentence or parenthesis, with a test on that reply. Run 2463 (A250): `TASK_QUESTION_RE` took a remark after "No open questions." for one (only "Open questions: none" reads as none). G862's own rest (a mode past 1048576 needs a log-gamma start with an error bound) is not planned.
- **`scripts/pipeline.test.sh` past a worker's 10-minute slice (A312, A313, pass 341):** run only as split copies, whose parts lean on each other's sandboxes; self-contained parts or a part selector. A313's rest: a TERM to slice's whole group between acquire's mkdir and its owner write still leaves host-cpu held.
- **A full regression file (pass 342; [A323](shifts/packages/A323.md), after the tag):** `n62-patched.cas` is at 920 lines, the most Giac parses as one text, so each new patch leaves its rows out (`ids.mjs` WHOLE_TEXT_LEFT_OUT); `ids.mjs` itself is past 800 lines (G928).
- **n62-check.cas on stock (G865, pass 326; A307):** no stage runs it on a stock build, so a keep row needing our patch can land again; run it on red-first's stock engine (A71) when the file changes.
- **A240's map (pass 317, decisions.md):** the tablet map lacks the roots home-rows, home-line, cas, function, function-num (function-plot's num tab), solve, units and folded, and about 50 of home's states are destinations only; the phone map is from 11-16 and no longer fits the app (A317: the settings hash changed, so no phone state is reached): regenerate it (`uiwalk.ts --mode map --profile phone`) before a phone walk. Open too: A300's step 3 on the Tab One (two hours of `tools/uiwalk-device.sh --map-next`, at most 60 minutes a piece, then the replay of the new roots); coord queues it while roots are left.
- **The UI walk's fresh start (R1011f2's open question, pass 334):** `app/test-device/uiwalk.ts` clears the app's data and closes only the tips, so an edge that opens Units first meets the units.first card over the history (R1011, R1043); give it core.device.spec.ts's hints-seen step (one shared helper) before the weekly walk resumes after the tag.
- **Golden `steps` under load (G925's report, run 2554; pass 366):** `home/g84-underflow-deg-exp-cosh-asin` (F665, background stream) differs from a clock ×9 on, so a loaded host can fail it at ×8; until F665 is fixed it belongs in `STEPS_LOAD_ITEMS` (`app/scripts/pipeline-logs.ts`), with the next package there. Run 2601 (load) also failed g926-sqrt-atan-acosh-inv-pi-12, -30 and g832-keep-sin-float-matrix-12, a value or mark with no stop: measure their clock before listing them (A322).
- **R504's words (pass 353):** a function defined with a constant or a result chip keeps no line, so the Plot says it "was imported"; say what it is.
- **An outer timeout on `core-device.sh` (A317):** frees the device lock but its Playwright run goes on (the inner `timeout` has its own process group).
- **Geometry commands in Find (G924's report, pass 367; after the tag):** `line(y=2x)` or `line([[1,2],[3,4]])` on Home or CAS reads "The calculation failed" (Giac tries to draw; the engine stays ready). Geometry is not planned: drop them from Find or refuse in words.
- **C3. CI** (needs your OK);

### MVP release (docs/02 section 8)
- **R1. v0.1.0, the APK and the website from one tag** (the checklist [release.md](release.md); the bar: [release-0.1.0.md](release-0.1.0.md)). **R2. Play testing track:** never published without your OK. **R3. Screenshots and store graphics.** **R4. The help pass** (About: R87; one APK hash from two `./build.sh --unsigned` runs: annabell, A7).

### v1 and later
In docs/02 section 8; P8 defers most of v1 behind the engineer core. v1: Statistics, Inference, Parametric/Polar/Sequence, Finance, Linear/Triangle solvers (RPN: v0.1.0). v2: Advanced Graphing, Explorers. Spreadsheet, 3D: on their triggers; Geometry not planned (must-have E).
