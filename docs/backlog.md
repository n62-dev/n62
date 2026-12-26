<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Status and backlog

Where we are and what is left, one or two lines per open item. Package order: [shifts/brief.md](shifts/brief.md) section 0, each package's cause, steps and tests in [shifts/packages/](shifts/packages/). Done items leave this file (the archive and git keep them).

## Where we are

| Stage | State |
|---|---|
| Milestones 1–3 (2026-10-11), 4a, 4, 5, 6 | Built (the lists, and the core freeze P23: [archive](archive/backlog-2026-11.md)). Open: the trust features' gate (Find per key on the Tab One: p95 14.1 ms ≤ 16, A74, E3 met), the unit gate (Next, below) |

## Needs the user
0. **The core list (P23):** cut or extend [tests/core/core.yaml](../tests/core/core.yaml); do the [hand check](../tests/core/MORNING.md) before a release tag (P25; about 10 minutes, 15 cases; tell the next session what failed); keep the automatic runs' device plugged in, unlocked and on the charger (A32, A33). The one-time checks: [ONE-TIME.md](../tests/core/ONE-TIME.md).
2. **G2 questions:** items 77, 79 and 80 open in `tests/golden/G2-CHECKLIST.md` (R726: Shift twice, Alpha twice; R367: a known's field, 2π·50; R370: Home F1(2.5) with F1(X)=X²+1, and after Clear; on the Virtual Calculator; no code waits on them) (2026-11-19; the G2 answers keys and flow only, decisions.md P5); spot checks of keys and flow (SPOT-CHECK.md items 1–3; maths follows Giac, P5).
3. **From daily use:** more points into [feedback.md](feedback.md).
4. **The new application id** (`dev.n62.calc`, A77): N62 installs as a new app beside the old app Pascaline; on a phone of your own copy what you need, then uninstall Pascaline (the test devices hold only N62, A77). Android's own backup is off (A23).
5. **Tap "Allow USB debugging"** on a device when it shows `unauthorized`.
6. **v0.1.0** (the days: [release-0.1.0.md](release-0.1.0.md)): now your look at the UI on the Tab One (R224's wide layout turned sideways; N62, Black & White, Solarized in Dark, Light, High contrast and Plain keys; the round pad, italic letters, ▾, ⚙; a selected and a matrix chip, R748 (no eye on its shots yet); A82's list); the video on the release candidate; after the push, the issue forms on GitHub's New issue page (A81); before a tag, read [release-notes/0.1.0.md](release-notes/0.1.0.md) (A292; A91 adds to it).
7. **T1's hands-on items (2026-11-16):** A202's ear check (the Tab One, Key click on: press 5 keys with Android's touch sounds on and 5 with them off; a click each time?); A210's feel after it merges (30 % against 90 % on the Fairphone).
8. **Later:** the outside rounds (two 30-minute rounds after R4b and R24c, [r18](research/r18-outside-test.md)); at milestone 5, time ten tasks by hand (E-notation against units).
9. **R779** (decisions.md): the line's drag on the Fairphone.
12. **On the Fairphone at the next APK (pass 234):** R843's orange Enter in N62 Light; R866's slot line on the unit pad's prefix keys; R863's ⚙ draws as text, not a colour emoji (else R863f1: an inline SVG); R867's drag feel per number or name (decisions.md); R872's Enters in Black & White and Solarized (rest, Shift armed, Alpha locked); R874's faint mark on an empty history (B&W Dark, N62 Dark; the hint's colour, 1.25:1); R933's darker non-digit keys in Solarized Dark and Light and B&W Light (should High contrast follow?); R871's Shift + Fmt legend Cycle; R881's rainbow turns smoothly, grey key texts; R840's window edge; R742's picked row at arm's length (N62 Light, Solarized Dark; Tab One too), its zebra shots; R728's Alpha state, CAS keypad shot; R729's ring and fill, R864's italic x and raised ⁿ, R865's lens and foot bar on Find (main, unit view), R781's Hand = Left; R112's one pulse per touch; R910's Shift in N62 Light; R882's fold hint (the first ⌄ tap on a fresh profile: the hand, its 1.7 s, the card above the line).
19. **R834's ✕** (decisions.md): on your phone tap it (deletes, Undo note), tap just left of it (pick or delete?) and swipe from it; keep its ~38 px reach?
23. **R706** (decisions.md): the first start's two cards and the five notes on the phone; shorter note words, one line each?
24. **A stronger charger for the Tab One** (A294): on USB power its battery fell from 17 to 11 % in a run; device steps stop at 10 %; A300's map run never started (12-15: 47 % and falling on USB, under 50 %).
25. **`/dev/kvm` for the emulator** (A317; decisions.md): the boot line in win99's `/etc/wsl.conf`; start the emulator by hand until it holds.
26. **The pre-push hook (A252) is installed in no clone:** run `tools/hooks/install.sh` in the main checkout (at a phase-1 commit) and on lin99; until then a hand push is unguarded.

### Upstream reports (owner; drafts in `../outreach/upstream-reports.md`)
- **MathLive**, filed 2026-10-19: [#3122](https://github.com/arnog/mathlive/issues/3122) (⌫ at `\left…\right`), [#3123](https://github.com/arnog/mathlive/issues/3123) (touch caret), [#3124](https://github.com/arnog/mathlive/issues/3124) (focus restore); [#3125](https://github.com/arnog/mathlive/issues/3125) (Redo after ⌫, 2026-10-20); M5, M7 (`isImplicitArg` takes no matrix, F68, nor i or e, F184) drafted by R75, R334; M6 (no public sideways scroll) drafted by R277.
- **Giac** (B. Parisse, by email; the thread: `../outreach/README.md`; each patch's state: the Status column of `engine/giac/patches/README.md`). Email 8 (sent 11-23; answer 11-24: convert errors, G803); the pin stays giac_2.1.0-1 until a numbered archive (P21; G788). His open points from email 7: `rotate` on an integer (Q34, F241), `timeout` without `ckevery` (Q36). Regression files: `tools/giac-regress/` (in the golden gate since G108). Email 9 sent 12-12 (`../outreach/email-parisse-9-sent.md`) His 11 Dec changelog says 2.1.0-4, still no numbered archive. For the next email (G922), as a question: a program's parameters and `local` names are seen by every function it calls (`a:=7; f(x):=a*x; map([1,2],a->f(1))` gives `[1,2]`, with lexical scope `[7,7]`); is that rule meant to stay? N62 refuses such lines.

## Tasks

### Open bugs (everyday reach; order: brief section 0; family n: [bug-patterns.md](research/bug-patterns.md) section 3; each line names its package, which holds the evidence)
- **F378, F379 (`../drafts/2026-11-23-owner-bugs4/`).** A271 (back twice to leave) merged; open: Android 16, no device, and with TalkBack on the second back did not leave in A271's injected swipes: a hand check. Hardware Esc cannot unfold Plot (its line is hidden; pass 247).
- **F366–F377 (layers study 2026-11-23; `../drafts/2026-11-23-layers-study/`).** F369 open (⌄ folds the keys under the view; no package, nothing lost). Net: `layers.spec.ts`.
- **F539, F540 (pass 310, G835's and G834's rest).** F539's rest: gammad_icdf's cut stays (row icdf-cut; families 3, 5, 6). F540: [G862](shifts/packages/G862.md). F552: research/background-stream.md.
- **F571 (pass 336; R1020's rest):** in line entry ⌫ still takes the one-line ^ with a function key put before it when ▶ ◀ came between (`xʸ ◀ asin ▶ ◀ ⌫`), and with DMS put before a ^. Families 7, 10. No package.
- **F556 (G869's rest, pass 328):** Home `sqrt`, `ln` and `^(1/4)` of `2*exp(3*acosh(-2))` take the cut's wrong side, ≈ every digit. No package: `simplify(exp(-3*acosh(-2)/2))` ≈ −0.5176·i (right +0.1387·i), `simplify(sqrt((sqrt(3)-2)^3))` ≈ 7.21·i (right 0.1387·i). Family 4.
- **F559 (nightly 327, `.tasks/nightly-2026-12-13-327.md`):** the sweep's 6 hangs, `12^√1.5ᴇ8` (oracle's cap) and Area's `sinh(x)/9.81^(7!)`: background stream.
- **F526 (R982 ✓; S96).** A comma in a matrix cell (`[ ] 1 , 2`, hardware `[1,2]`, `[[1,2],[3,4]]`) is refused: "expected \end at ','". Rest: hardware `[[1,2],[3,4]]` still nests a matrix in each cell (R983 reads that text on Paste).
  - **nr1208-vg-2 (G853 ✓).** Left: `(x-1/3)^2+10^(-40)` ∩ `0` reports a crossing (there is none).
  - **nr1208-be-2 (G851, G851f1) ✓, be-3 (G852) ✓.** Left: `int` of `(x/x^4)^(1/3)`, `(-1/x^3)^(1/3)` (∞), `(1/x^y)^(1/2)` (error).
- **G856's step 2b (pass 342; no package; after G855 and G856f1):** a double next to a pole of Γ, ψ or Beta draws the mark alone by G855's rule, the call from the bridge's tree (rows `g856-keep-psi-2-1e-10-*`); beside it, `evalf(Gamma(-2+10^-10+i*10^-10))` shows 2499999984.17-2499714556.82*i ⚠ (right 2500000000.46-2500000000.0*i, mpmath). Family 5.
- **Flaky e2e (reruns pass; find the wait, not a longer timeout):** the tests, each with its fixing row (R1024) if any, are in [known-flakes.txt](../app/test/known-flakes.txt). Not in it (3 FLAKE lines, pass 354): bksp-struct.spec.ts "F502: the sweep finds nothing on cas line: shift+neg shift+enter d7 bksp pow bksp". plainexact.spec.ts "(d) CAS: a vector of fractions inserted" (one red, pass 354) and copyselection.spec.ts "Function, Symb line" (pass 356; 16 FLAKE lines, the last in run 2498) read the line once, unpolled, while presses wait for a load: poll it. vars.spec.ts "Vars by keys: a typed letter" (runs 1841, 2499). linetouch "a tap puts the caret at the touched term" (in the list) lands 2–5 offsets left of the digit, about 1 in 150, cause unknown (R1059f1).
- **F172:** engine ready on the Tab One: Home p50 1310 ms, CAS p50 1512 (worst 1552; the bar 1.5 s). [A310](shifts/packages/A310.md) (lane C) names the long task and holds the evidence.
- **F252:** [G537](shifts/packages/G537.md) holds the evidence (S20; pass 302 folded it).
- **F312's and F435's rests (from 12-04):** [the 12-08 note](research/night-review-2026-12-08.md) section 5.
- **F567 (G533's `pending` row, pass 335; no package):** `floor(asin(1)*2/pi)` is refused as undecided (the value is 1; raw Giac says 0).
- **F581 ([G906](shifts/packages/G906.md)):** Giac's `simplify` and `normal` give `sqrt(pi-4)/sqrt(4-pi)` the wrong sign (`-i`, right `i`); Home is right since G923.
- **UI test pass 12-24 (coord; the bug is each package's Why, in docs/shifts/packages/<id>.md; an id goes when its package merges):** F554 G905, F600 R1066, F601 R1067, F603 R1069, F605 R1071, F606 R1072, F607 R1073, F611 G916, F612 G917, F613 G918, F614 A318, F615 R1076, F619 G920, F620 R1079, F621 R1080, F622 R1081, F623 G921, F624 R1082, F625 R1083, F626 R1084, F627 R1085, F628 R1086, F629 R1087, F634 A319.
- **F586 (R1057's report, pass 352; no package):** ⌫ after a two-script atom with no base (Shift + Space, 7, End, x²: `_7^2`) takes both values at once. Families 7, 10. Nightly 356 (b6g): xʸ ◀ sin ⌫ empties the line, the ^ included (same with the stop rule before R1059).
- **F587 (R348's report, pass 352; no package):** an equation with no number or name (`π = e`) opens Units with the end slot, which is then refused; a long verdict in a history row scrolls sideways.
- **F636 (R521f1's report, pass 356; no package):** a unit's label drops the `^`: m^(1/2) is drawn `m(1/2)` on every unit row, chip and To Home (`input/chipUnit.ts` textLatex); a result chip whose unit has a power the pad cannot make (m^(1/3)) loses its unit in Units with no word (read, not run).
- **F637 (R1077's report, pass 356; no package):** typed `dbpinv(3)+1` is 10^((3+1)/10), and `dbvinv(` alike: `)` does not leave their exponent box (it needs a mark). Family 7.
- **F638 (R1078's report, pass 356; no package):** a hardware `(` typed while a sheet's code still loads waits as a key press and types the key's letter (`L(` in Store in: LN). Fix: it carries its character, as R1014's `typed`. Family 7.
- **F641 (pass 358, G914's rest; no package, after the tag):** a lost σ is ⚠ on its own row only (docs/04 2.4: on each that reads it). Home `[G,2]` is ⚠, its Ans × 2 ≈ (`chipOf`, state/results.ts:111, passes no warn); a Home σ name in CAS, and `f(2)` of a CAS `f(x):=G*x`, read ≈; Home `G·x` has no mark. Family 1.
- **F644 (pass 359, R1063's rest; no package):** line entry ⌫ on a DMS before a `^` still leaves it bare: `1°2′3″`, x², ◀ ◀, ⌫ ⌫ ⌫ gives `^2`; x² on ∫'s empty dx box, then ⌫, leaves `2`. Both as before R1063. Family 7.
- **F649 (pass 360, R1070's rest; no package, after the tag):** a measured constant on Solve's line goes in as its digits (R747), so its mark is lost: `x = G×10^15` (G = 6.6743ᴇ-11) reads `x = 66743` with `=`, where Home marks a row from G. Family 1.
- **F645 (R1059f1's report, pass 359; no package):** a changed non-`.ts` file under `app/test/` (entrysweep's README.md) blocks the known-flake rerun (`rerunnable`, app/scripts/pipeline-logs.ts); a `.md` should not.
- **F646 ([A321](shifts/packages/A321.md)):** a run cut in a fix round (limit or work cap) leaves the round's edits uncommitted; the rerun's merge of phase-1 then fails "without conflicts" (G905 run 2512, G906 run 2511).
- **F647 ([G924](shifts/packages/G924.md)):** Home answers `DET([[1,2],[3,4]])` with Giac's syntax error; CAS gives -2.
- **F648 ([A322](shifts/packages/A322.md)):** load-timing reds in analysisArea/library vitest and golden steps (g322, g331, g864) are not counted as timing.
- **F494 (G403f2, run 1690).** Flaky vitest: rainbow.test.ts bw light "every key face against its texts", 5094 ms of 5000 under load: bar its growth. So does flags.test.ts G102, a wasm Exception (runs 2058, 2283, 2357).

### Background stream (extreme inputs; at night, by reach)
Its lines: [research/background-stream.md](research/background-stream.md) (one place, edited there).

### Next (packages and order: brief section 0)
- **Units (milestone 5; docs/04 section 4):** the first unit result on the Tab One and the Fairphone 6 (< 1 s). Unit slots for every name, the letters' last units and Units' own place are built (R346, R351, R1007, R1008, R1029). Gate: tasks 1–4 and 10; a unit in ≤ 4 presses at the median; `units.yaml`; the owner's hand timing.

### Without a package yet
- **R155f3 (A202, the Tab One):** before MathLive mounts the entry box is 63.35 px, mounted 66.74 px: `--field-h` is 3.4 px short, so the line moves at the mount (bar: 1 px; `checks.device.spec.ts`, marked known).
- **A66f2 (A202):** the Tab One has no vibration motor (Key vibration does nothing there). Its own click (touch sounds off) is called 18–36 ms after the press (median 25; system click 12.5); the 20 ms bar against the pulse needs a device with a motor.
- **R41's device check** (the owner's hand; rules section 3): the list is in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device" (pass 287; one place, edited there).
- **G9. Number formats against the G2** (item 15): decide in the settings and help pass.
- **The pipeline (A201 takes red-first's ids and the audit model):** the size test skips CSS; red-first runs vitest on the branch's engine and counts a vitest file by its added test or assertion lines (A67).
- **A shell case reads the whole dry run (pass 357):** `pipeline.test.sh`'s "raised without a reason" greps the bundle too, so a first ron package naming the pipeline script turns it red (R1060's note did; reworded). Anchor it to the log line.
- **A finished package stopped NOT MERGED by its prose (pass 346, run 2398 G862):** `TASK_NOT_DONE_RE` (pipeline-lib.sh) read "an error bound, not done)" inside a sentence as the done field; take a hit inside a parenthesis or a sentence out, with a test on that reply; Again in run 2463 (A250): `TASK_QUESTION_RE` took the remark "an Opus pass has no package file" after "No open questions." (only "Open questions: none" reads as none). G862's own rest (a mode past 1048576 needs a log-gamma start with an error bound) is not planned.
- **`scripts/pipeline.test.sh` past a worker's 10-minute slice (A312, A313, pass 341):** both workers ran it only as split copies, whose parts lean on each other's sandboxes; self-contained parts or a part selector. A313's rest: a TERM to slice's whole group between acquire's mkdir and its owner write still leaves host-cpu held.
- **A full regression file (pass 342):** `n62-patched.cas` is at 920 lines, the most Giac parses as one text, so each new patch leaves its rows out (`ids.mjs` WHOLE_TEXT_LEFT_OUT) until the file is split.
- **n62-check.cas on stock (G865, pass 326; A307):** no stage runs it on a stock build, so a keep row needing our patch can land there again; run `run.mjs n62-check.cas` on red-first's stock engine (A71) when the file changes.
- **A240's map (pass 317, decisions.md):** the tablet map lacks the roots home-rows, home-line, cas, function, function-num (function-plot's num tab), solve, units and folded, and about 50 of home's states are destinations only; the phone map is from 11-16 and no longer fits the app (A317, emulator, 2026-12-24: its settings hash is `k8zof3`, the app's is `1vwvpou`, so every phone state is unreachable and `uiwalk-device.sh --roots tips` fails its self-test): regenerate it (`uiwalk.ts --mode map --profile phone`) before a phone walk. `ui-map.json` has one state and one edge per line now (A300), and `tools/uiwalk-device.sh --map-next` maps the next piece in at most 60 minutes; the mapping run on the Tab One (A300 step 3: two hours of `--map-next`, then the replay of the new roots) is still open (the Tab One was at 47 % and busy with a device step), so coord queues it again while roots are left.
- **The UI walk's fresh start (R1011f2's open question, pass 334):** `app/test-device/uiwalk.ts` clears the app's data and closes only the tips, so an edge that opens Units first meets R1011's units.first card (R1043: it no longer eats a press, but it stands over the history until one); give it core.device.spec.ts's hints-seen step (one shared helper) before the weekly walk resumes after the tag.
- **Golden `steps` under load (reports of G911, G912, G905; pass 355):** `g322-solve-ineq-x3-x-1-lt` (home, and precision `-30`) misses the 8× clock on a loaded host and costs a fix round (run 2459); both ids belong in `STEPS_LOAD_ITEMS` (`app/scripts/pipeline-logs.ts`), with the next package there.
- **R504's words (pass 353):** a function defined with a constant or a result chip keeps no line, so the Plot says it "was imported"; say what it is.
- **An outer timeout on `core-device.sh` (A317):** the device lock is released but its Playwright run goes on (the inner `timeout` has its own process group).
- **C3. CI** (needs your OK);

### MVP release (docs/02 section 8)
- **R1. v0.1.0, the APK and the website from one tag** (A8 done: `.github/workflows/release.yml`, the checklist [release.md](release.md); left: `v0.1.0`; the bar: [release-0.1.0.md](release-0.1.0.md)). **R2. Play testing track:** never published without your OK. **R3. Screenshots and store graphics.** **R4. The help pass** (About: R87; one APK hash from two `./build.sh --unsigned` runs: annabell, A7).

### v1 and later
In docs/02 section 8; P8 defers most of v1 behind the engineer core. v1: Statistics, Inference, Parametric/Polar/Sequence, Finance, Linear/Triangle solvers (RPN: v0.1.0). v2: Advanced Graphing, Explorers. Spreadsheet, 3D: on their triggers; Geometry not planned (must-have E).
