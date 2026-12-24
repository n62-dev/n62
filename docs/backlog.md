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

### Upstream reports (owner; drafts in `../outreach/upstream-reports.md`)
- **MathLive**, filed 2026-10-19: [#3122](https://github.com/arnog/mathlive/issues/3122) (⌫ at `\left…\right`), [#3123](https://github.com/arnog/mathlive/issues/3123) (touch caret), [#3124](https://github.com/arnog/mathlive/issues/3124) (focus restore); [#3125](https://github.com/arnog/mathlive/issues/3125) (Redo after ⌫, 2026-10-20); M5, M7 (`isImplicitArg` takes no matrix, F68, nor i or e, F184) drafted by R75, R334; M6 (no public sideways scroll) drafted by R277.
- **Giac** (B. Parisse, by email; the thread: `../outreach/README.md`; each patch's state: the Status column of `engine/giac/patches/README.md`). Email 8 (sent 11-23; answer 11-24: 2.1.0-2 unpublished, G788 waits; convert errors, G803); the pin stays giac_2.1.0-1 until a numbered archive (P21; G788). His open points from email 7: `rotate` on an integer (Q34, F241), `timeout` without `ckevery` (Q36). Regression files: `tools/giac-regress/` (in the golden gate since G108). Email 9 sent 12-12 (`../outreach/email-parisse-9-sent.md`), items 1–37: 0057's sqrt hunk, G405's 0050 change, 0059–0093 on his 11 Dec tarball. His 11 Dec changelog says 2.1.0-4, still no numbered archive (G788 waits).

## Tasks

### Open bugs (everyday reach; order: brief section 0; family n: [bug-patterns.md](research/bug-patterns.md) section 3; each line names its package, which holds the evidence)
- **F378, F379 (`../drafts/2026-11-23-owner-bugs4/`).** A271 merged (back twice to leave: the first back at Home or CAS shows "Press back again to leave"; checked on the Tab One, Android 15: 3-button and gesture back, predictive back option, the TalkBack announcement; open: Android 16, no device, and with TalkBack on the second back did not leave in A271's injected swipes: a hand check). Hardware Esc cannot unfold Plot (its line is hidden; pass 247).
- **F366–F377 (layers study 2026-11-23; `../drafts/2026-11-23-layers-study/`).** F369 open (⌄ folds the keys under the view; no package, nothing lost). Net: `layers.spec.ts`.
- **F524 (pass 303, nightly 300, R976):** nightly 300's rest, in the background stream.
- **F539, F540 (pass 310, G835's and G834's rest).** F539's rest: gammad_icdf's cut stays (row icdf-cut; families 3, 5, 6). F540: [G862](shifts/packages/G862.md). F552: research/background-stream.md.
- **F571 (pass 336).** F571 (R1020's rest, its report): in line entry ⌫ still takes the one-line ^ with a function key put before it when ▶ ◀ came between (`xʸ ◀ asin ▶ ◀ ⌫`), and with DMS put before a ^. Families 7, 10. No package.
- **F556 (G869's rest, pass 328):** Home `sqrt`, `ln` and `^(1/4)` of `2*exp(3*acosh(-2))` take the cut's wrong side, ≈ every digit: G869f1 ✓ (also `ln(exp(…))`, `sqrt(exp(…)^3)`, `ln(1/exp(…))`). No package: `simplify(exp(-3*acosh(-2)/2))` ≈ −0.5176·i (right +0.1387·i), `simplify(sqrt((sqrt(3)-2)^3))` ≈ 7.21·i (right 0.1387·i). Family 4.
- **F559 (nightly 327, `.tasks/nightly-2026-12-13-327.md`):** the sweep's 6 hangs, `12^√1.5ᴇ8` (oracle's cap) and Area's `sinh(x)/9.81^(7!)`: background stream.
- **F578 (G522's sweep, `SWEEP_KNOWN`; no package):** a removable singularity comes back as a root at scale 1000: `sin(V/L)/(V/L)=1` with V in m (guess 2000, or `sin(V/L-sqrt(2))/(V/L-sqrt(2))=1` from 1000) and L = 1 km gives a root, the plain case (rows `g823-sinc-hole-2`, `g823-sinc-hole-sqrt2`) "no root found"; G823's check does not hold at scale. The sweep lists both rows; fixing the solver cuts the list.
- **F579 (G522's sweep, `SWEEP_KNOWN`; no package):** `10^(x/1000)=10^250` and `2^(x/1000)=10^200` from 1000 give "no root found", the root (250000) exists; the search does not reach it before double overflow (rows `g842-pow10-overflow`, `g842-pow2-overflow` at scale). The sweep lists both rows; fixing the solver cuts the list.
- **F526 (R982 ✓; S96).** A comma in a matrix cell (`[ ] 1 , 2`, hardware `[1,2]`, `[[1,2],[3,4]]`) is refused: "expected \end at ','". Rest: hardware `[[1,2],[3,4]]` still nests a matrix in each cell (R983 reads that text on Paste).
- **Night review 2026-12-08, S1** (base `c68f690f4`; reruns from `app/`, absolute `GIAC_OUT`; P = `../tools/probes/review-1208`, E = `FACTS=1 node ../tools/probes/engine.ts`):
  - **nr1208-vg-2 (G853 ✓).** Left: `(x-1/3)^2+10^(-40)` ∩ `0` reports a crossing (there is none).
  - **nr1208-be-2 (G851, G851f1) ✓, be-3 (G852) ✓.** Left: `int` of `(x/x^4)^(1/3)`, `(-1/x^3)^(1/3)` (∞), `(1/x^y)^(1/2)` (error).
  - **F554:** [G905](shifts/packages/G905.md) holds the evidence.
- **F573 (nightly 339, `.tasks/nightly-2026-12-16-339.md`):** (1) fixed by G903. Rest: background stream.
- **G856's step 2b (pass 342; no package; after G855 and G856f1):** a double next to a pole of Γ, ψ or Beta draws the mark alone by G855's rule, the call from the bridge's tree (rows `g856-keep-psi-2-1e-10-*`); beside it, `evalf(Gamma(-2+10^-10+i*10^-10))` shows 2499999984.17-2499714556.82*i ⚠ (right 2500000000.46-2500000000.0*i, mpmath). Family 5.
- **F576 (G844's rest, pass 343; after the tag, honest refusals "1 sign change(s) without a root"):** `sign(x−√2)` stays refused (no exact candidate) and `floor(x)−x/2` from 1.5 misses its touch root 0; Extremum of `floor(x)` from 0.5 answers (0.5, 0) as an inflection and prints `f(0.5)=0` where f′ is 0. The text baseline is one too high for `find/finder.ts` and `units/factors.ts` (G829's report: `npm run gate -- --update-text-baseline`). Family 3.
- **Flaky e2e (reruns pass; find the wait, not a longer timeout):** the tests, each with its fixing row (R1024) if any, are in [known-flakes.txt](../app/test/known-flakes.txt).
- **F172:** engine ready on the Tab One (A299, 12-15, `0c78ecb38` with G863, 14 starts a view): Home p50 1310 ms (9 starts about 1.28–1.32 s, 5 at 1.47–1.54 s), CAS p50 1512 (worst 1552, 12 ms over the 1.5 s bar); before G863 1690 / 1718. G863 took the worker's wait for the UI thread away (no trace chain reaches it any more). What holds the rest: the page's fetch of the 9.9 MB wasm takes 430–530 ms (from about 570 ms after the process starts), the worker needs another 240–290 ms to instantiate, and a 170–195 ms long task on the page's main thread from about 1285 ms (unnamed) delays the ready mark to its end (1.45–1.55 s) whenever the worker's message comes after it starts; in CAS it always does. Pass 337: [A310](shifts/packages/A310.md) names the long task first (lane C), then the wasm's fetch and the first frame's draw. Since G863 `instantiateMs` holds the page's fetch too (A299): split it into the wait and the worker's part when a package touches the timings. Earlier: `4cb8e068` (11-08) 1305 / 1452.
- **F252:** [G537](shifts/packages/G537.md) holds the evidence (S20; pass 302 folded it).
- **F312's and F435's rests (from 12-04):** [the 12-08 note](research/night-review-2026-12-08.md) section 5.
- **F560 (G871).** Raw Giac at Digits 12: the rootof of `normal((i*sqrt(2))^(1/3))` evaluates to 0.972080648623+0.56123102416·i (right 0.972080648620+0.561231024155·i), digits lost in doubles; the app confirms 10 of 12 digits. `tools/giac-regress` `g871-evalf-normal-cbrt-i-sqrt2-double`, golden `g871-normal-cbrt-i-sqrt2-12` (pending). Family 5.
- **F567 (G533's `pending` row, pass 335; no package):** `floor(asin(1)*2/pi)` is refused as undecided (the value is 1; raw Giac says 0).
- **F581 (G905's report, pass 349; [G906](shifts/packages/G906.md)):** `sqrt(pi-4)/sqrt(4-pi)` shows `-i` (right `i`), exact and unmarked; `sqrt(e-3)/sqrt(3-e)` too; phase-1 `9b4ef2647`, `FACTS=1 node tools/probes/engine.ts '<input>'`; the same quotient with the roots swapped shows `i` (right `-i`).
- **F590 (pass 353; [G912](shifts/packages/G912.md)):** `f(x):=a*x`, `h(a):=f(1)+a` with `a:=7` gives `h(3)` = 6, unmarked (Giac binds a caller's parameter in its callees); R504's Plot can then draw another curve (F589).
- **F591 ([R1059](shifts/packages/R1059.md); UI test 12-24):** a key typed between `)` and its power becomes the power's base: x², −3, ▶, +1 gives (−3)+1² = −2, unmarked (Home, CAS).
- **F592 ([R1060](shifts/packages/R1060.md); UI test 12-24):** a Units Ans chip computes with its box's unit only (box emptied: `= 3`), draws its unit twice, and Store ▶ says "unit dropped" though the name keeps it.
- **F593 ([G913](shifts/packages/G913.md); UI test 12-24):** det of a non-square matrix shows a number (`det([[1,2,3],[4,5,6]])` = −3, exact); a row × a row says "The calculation failed".
- **F594 ([R1061](shifts/packages/R1061.md); UI test 12-24):** an empty variable box in lim, Σ or ∂ shows 'placeholder' in its error.
- **F595 ([R1062](shifts/packages/R1062.md); UI test 12-24):** Solve's Polynomial roots leaves the old guess on the line; Enter brings it back.
- **F596 ([R1063](shifts/packages/R1063.md); UI test 12-24):** line entry: ⌫ that empties a power's base leaves `^2` with no base.
- **F597 ([R1064](shifts/packages/R1064.md); UI test 12-24):** Plot's Window rows refuse π, 1/2, √2 ("Not a number").
- **F598 ([R1065](shifts/packages/R1065.md); UI test 12-24):** a Plot readout's To Home row draws F·1(x).
- **F586 (R1057's report, pass 352; no package):** ⌫ after a two-script atom with no base (Shift + Space, 7, End, x²: `_7^2`) takes both values at once. Families 7, 10.
- **F587 (R348's report, pass 352; no package):** an equation with no number or name (`π = e`) opens Units with the end slot, which is then refused; a long verdict in a history row scrolls sideways.
- **F494 (G403f2, run 1690).** Flaky vitest: rainbow.test.ts bw light "every key face against its texts", 5094 ms of 5000 under load: bar its growth. So does flags.test.ts G102, a wasm Exception (runs 2058, 2283, 2357).

### Background stream (extreme inputs; at night, by reach)
Its lines: [research/background-stream.md](research/background-stream.md) (one place, edited there).

### Next (packages and order: brief section 0)
- **Units (milestone 5; docs/04 section 4):** the first unit result on the Tab One and the Fairphone 6 (< 1 s). Every name on the line has a unit slot (R346, done): `m·c·T` is checked and worked out as a formula. A letter's slot starts with the unit it last held (R351, done: `units.letters`, data version 9). Units' own list (R1007, done) and its place (R1008, done: Apps 5; R1029, done: a pick there leaves slot 2, the Slot 2 sheet sets it). Gate: tasks 1–4 and 10; a unit in ≤ 4 presses at the median; `units.yaml`; the owner's hand timing.

### Without a package yet
- **R155f3 (A202, the Tab One):** before MathLive mounts the entry box is 63.35 px, mounted 66.74 px: `--field-h` is 3.4 px short, so the line moves at the mount (bar: 1 px; `checks.device.spec.ts`, marked known).
- **A66f2 (A202):** the Tab One has no vibration motor (Key vibration does nothing there). Its own click (touch sounds off) is called 18–36 ms after the press (median 25; system click 12.5); the 20 ms bar against the pulse needs a device with a motor.
- **R41's device check** (the owner's hand; rules section 3): the list is in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device" (pass 287; one place, edited there).
- **G9. Number formats against the G2** (item 15): decide in the settings and help pass.
- **The pipeline (A201 takes red-first's ids and the audit model):** the size test skips CSS; red-first runs vitest on the branch's engine and counts a vitest file by its added test or assertion lines (A67).
- **A finished package stopped NOT MERGED by its prose (pass 346, run 2398 G862):** `TASK_NOT_DONE_RE` (pipeline-lib.sh) read "an error bound, not done)" inside a sentence as the done field; take a hit inside a parenthesis or a sentence out, with a test on that reply; G862's own rest (a mode past 1048576 needs a log-gamma start with an error bound) is not planned.
- **`scripts/pipeline.test.sh` past a worker's 10-minute slice (A312, A313, pass 341):** both workers ran it only as split copies, whose parts lean on each other's sandboxes; self-contained parts or a part selector. A313's rest: a TERM to slice's whole group between acquire's mkdir and its owner write still leaves host-cpu held.
- **A full regression file (pass 342):** `n62-patched.cas` is at 920 lines, the most Giac parses as one text, so each new patch leaves its rows out (`ids.mjs` WHOLE_TEXT_LEFT_OUT) until the file is split.
- **n62-check.cas on stock (G865, pass 326; A307):** no stage runs it on a stock build, so a keep row needing our patch can land there again; run `run.mjs n62-check.cas` on red-first's stock engine (A71) when the file changes.
- **A240's map (pass 317, decisions.md):** the tablet map lacks the roots home-rows, home-line, cas, function, function-num (function-plot's num tab), solve, units and folded, and about 50 of home's states are destinations only; the phone map is from 11-16 and no longer fits the app (A317, emulator, 2026-12-24: its settings hash is `k8zof3`, the app's is `1vwvpou`, so every phone state is unreachable and `uiwalk-device.sh --roots tips` fails its self-test): regenerate it (`uiwalk.ts --mode map --profile phone`) before a phone walk. `ui-map.json` has one state and one edge per line now (A300), and `tools/uiwalk-device.sh --map-next` maps the next piece in at most 60 minutes; the mapping run on the Tab One (A300 step 3: two hours of `--map-next`, then the replay of the new roots) is still open (the Tab One was at 47 % and busy with a device step), so coord queues it again while roots are left.
- **The UI walk's fresh start (R1011f2's open question, pass 334):** `app/test-device/uiwalk.ts` clears the app's data and closes only the tips, so an edge that opens Units first meets R1011's units.first card (R1043: it no longer eats a press, but it stands over the history until one); give it core.device.spec.ts's hints-seen step (one shared helper) before the weekly walk resumes after the tag.
- **R504's words (pass 353):** a function defined with a constant or a result chip keeps no line, so the Plot says it "was imported"; say what it is.
- **An outer timeout on `core-device.sh` (A317):** the device lock is released but its Playwright run goes on (the inner `timeout` has its own process group).
- **C3. CI** (needs your OK);

### MVP release (docs/02 section 8)
- **R1. v0.1.0, the APK and the website from one tag** (A8 done: `.github/workflows/release.yml`, the checklist [release.md](release.md); left: `v0.1.0`; the bar: [release-0.1.0.md](release-0.1.0.md)). **R2. Play testing track:** never published without your OK. **R3. Screenshots and store graphics.** **R4. The help pass** (About: R87; one APK hash from two `./build.sh --unsigned` runs: annabell, A7).

### v1 and later
In docs/02 section 8; P8 defers most of v1 behind the engineer core. v1: Statistics, Inference, Parametric/Polar/Sequence, Finance, Linear/Triangle solvers (RPN: v0.1.0). v2: Advanced Graphing, Explorers. Spreadsheet, 3D: on their triggers; Geometry not planned (must-have E).
