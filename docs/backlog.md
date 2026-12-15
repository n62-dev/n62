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
24. **A stronger charger for the Tab One** (A294): on USB power its battery fell from 17 to 11 % in a run; device steps stop at 10 %.
26. **R1011's Units card** (decisions.md): keep it up until a key or tap, not 2 s?

### Upstream reports (owner; drafts in `../outreach/upstream-reports.md`)
- **MathLive**, filed 2026-10-19: [#3122](https://github.com/arnog/mathlive/issues/3122) (⌫ at `\left…\right`), [#3123](https://github.com/arnog/mathlive/issues/3123) (touch caret), [#3124](https://github.com/arnog/mathlive/issues/3124) (focus restore); [#3125](https://github.com/arnog/mathlive/issues/3125) (Redo after ⌫, 2026-10-20); M5, M7 (`isImplicitArg` takes no matrix, F68, nor i or e, F184) drafted by R75, R334; M6 (no public sideways scroll) drafted by R277.
- **Giac** (B. Parisse, by email; the thread: `../outreach/README.md`; each patch's state: the Status column of `engine/giac/patches/README.md`). Email 8 (sent 11-23; answer 11-24: 2.1.0-2 unpublished, G788 waits; convert errors, G803); the pin stays giac_2.1.0-1 until a numbered archive (P21; G788). His open points from email 7: `rotate` on an integer (Q34, F241), `timeout` without `ckevery` (Q36). Regression files: `tools/giac-regress/` (in the golden gate since G108). Email 9 sent 12-12 (`../outreach/email-parisse-9-sent.md`), items 1–37: 0057's sqrt hunk, G405's 0050 change, 0059–0093 on his 11 Dec tarball. His 11 Dec changelog says 2.1.0-4, still no numbered archive (G788 waits).

## Tasks

### Open bugs (everyday reach; order: brief section 0; family n: [bug-patterns.md](research/bug-patterns.md) section 3; each line names its package, which holds the evidence)
- **F561 (S99, `97d83db6b`; [R1035](shifts/packages/R1035.md)).** Units' filled unit boxes are lost by a visit to Function or Solve (Home keeps them): the app's line goes on by `entry.set`, which drops them. Rerun: `tools/probes/units-boxes-app.spec.ts`.
- **F566 (A302's run 2269, pass 332; [R1036](shifts/packages/R1036.md)):** Back right after the Tmpl key, before its sheet is up, can leave the page (about:blank): core c48 fails now and then under load (2 of 40 repeats, 6 of 200 on phase-1's src; `history.state` {n62Layer:0}, no menu). A302's guess, not proven: a layer's own `history.go(-1)` still in flight (App.svelte `held`, input/backLayer.ts).
- **E9 of `../drafts/2026-11-28-owner-bugs5/bksp-model.md`** (F495, F496 ✓): R1022.
- **F378, F379 (`../drafts/2026-11-23-owner-bugs4/`).** A271's double back next (the rest ✓). Hardware Esc cannot unfold Plot (its line is hidden; pass 247).
- **F366–F377 (layers study 2026-11-23; `../drafts/2026-11-23-layers-study/`).** F369 open (⌄ folds the keys under the view; no package, nothing lost). Net: `layers.spec.ts`.
- **F523–F524 (pass 303, nightly 300, R976):** F523, G875: R976's FIX rows (a result's own mode) are not in the unit sweep's FORMATS (12-12: no failure with FIX in them). F524: nightly 300's rest, in the background stream.
- **F539, F540 (pass 310, G835's and G834's rest).** F539's rest: gammad_icdf's cut stays (row icdf-cut; families 3, 5, 6). F540: [G862](shifts/packages/G862.md). F552: research/background-stream.md.
- **F543 (pass 311, R989f1's entry sweep, seed 1796676366; A305).** F543: nightlies 305 and 307 logged "entrysweep: FAILED (engine:copy)"; the cause was the later ENTRYSWEEP FAILED line: the nightly summary names the wrong line.
- **F544, R1021 (R997's rest, pass 324).** The start's seed (`state/names.ts` latexNames) reads no Greek letter with a subscript, so after a relaunch an old row's ω_n holds no pair until it is entered again. Family 9.
- **F548, F549 (pass 316; no package).** F548, A298's seed 1796857300 (`.tasks/2148-a298/`): Home hangs on `asinh(tan(e^(10!)))`, `cos(e^([[10!,7!],[10,0]]))` and `(sin 12)^(e^(2ᴇ8))` (G814f2's guard misses them; family 6), and `sqrt(ln(tanh(7!)))`, `acos(tanh(6023.7))` show ⚠ 0 (right: tiny, nonzero; the ⚠ 0 family): background stream. F549, same seed: the sweep oracle's novalue for 0 to a complex power with real part > 0 (`0^asin(π)`; Home's 0 is right) is the oracle's: six rows; its `linsolve(e^(approx(10M)),b)` ⚠n row joins F533.
- **F556 (G869's rest, pass 328):** Home `sqrt`, `ln` and `^(1/4)` of `2*exp(3*acosh(-2))` take the cut's wrong side, ≈ every digit: G869f1 ✓ (also `ln(exp(…))`, `sqrt(exp(…)^3)`, `ln(1/exp(…))`). No package: `simplify(exp(-3*acosh(-2)/2))` ≈ −0.5176·i (right +0.1387·i), `simplify(sqrt((sqrt(3)-2)^3))` ≈ 7.21·i (right 0.1387·i). Family 4.
- **F557 (G864's rest; no package):** `int(x^(5/3)*exp(x),x,0,2)` −11.00 ⚠ (right +11.00; Giac's igamma); CAS `solve(sqrt(x^3)=-i,x)` gives (1+i·√3)/2 (none is right), `=i` 2 of 3 roots. Giac's, phase-1 too.
- **F558 (G850f1's report; no package):** CAS `sqrt((x+sqrt(pi-4))^2)` is `sqrt(-pi+4+x^2)`, the modulus, not the root.
- **F559 (nightly 327, `.tasks/nightly-2026-12-13-327.md`):** the sweep's six `0^z`, Re z > 0: its oracle lacks G830f1's 0; 6 hangs, `12^√1.5ᴇ8` (oracle's cap) and Area's `sinh(x)/9.81^(7!)`: background stream; entry c4 on ∫, lim, ∂: R1019; b6g, b7: no package.
- **F526 (R982 ✓; S96).** A comma in a matrix cell (`[ ] 1 , 2`, hardware `[1,2]`, `[[1,2],[3,4]]`) is refused: "expected \end at ','". Rest: hardware `[[1,2],[3,4]]` still nests a matrix in each cell (R983 reads that text on Paste).
- **Night review 2026-12-08, S1** (base `c68f690f4`; reruns from `app/`, absolute `GIAC_OUT`; P = `../tools/probes/review-1208`, E = `FACTS=1 node ../tools/probes/engine.ts`):
  - **nr1208-vg-2 (G853 ✓).** Left: `(x-1/3)^2+10^(-40)` ∩ `0` reports a crossing (there is none).
  - **nr1208-be-2 (G851, G851f1) ✓, be-3 (G852) ✓.** Left: `int` of `(x/x^4)^(1/3)`, `(-1/x^3)^(1/3)` (∞), `(1/x^y)^(1/2)` (error).
  - **F554 (G852's record row, pass 325):** `sqrt(pi-4)==sqrt(4-pi)*i` is false under ⚠ (true is right; `home.yaml` g852-record-eq-sqrt-pi-minus-4). Family 3. No package.
  - **F555 (patch 0094, pass 325):** Giac's `re` and `im` of an integer power of a non-real constant expand it binomially: `sign((sqrt(2)+sqrt(pi-4))^1500+1)` is Stopped in Home (before 0094 a false `= 1`), raw 22 s and 5 MB at n = 3000; G850f1 keeps conj off that path. Family 6.
- **Flaky e2e (reruns pass; find the wait, not a longer timeout):** the tests, each with its fixing row (R1024, R1026, R1027) if any, are in [known-flakes.txt](../app/test/known-flakes.txt).
- **F256 (night review K7; R354 built, R355 built in run 2054: the entry line draws the dot):** R354, R355 and R370 hold the evidence (pass 302 folded it). R354 draws `F·1(2.5)` and Copy writes "Δ·T" for the product, "ΔT" for the name; the unmarked `= 25` is R355's; R370 built (run 2114): F1 picked in Vars, `\operatorname{F1}\left(2.5\right)`, calls the set slot (7.25 for x²+1). The line moves to built after R355.
- **F172:** engine ready on the Tab One (A299, 12-15, `0c78ecb38` with G863, 14 starts a view): Home p50 1310 ms (9 starts about 1.28–1.32 s, 5 at 1.47–1.54 s), CAS p50 1512 (worst 1552, 12 ms over the 1.5 s bar); before G863 1690 / 1718. G863 took the worker's wait for the UI thread away (no trace chain reaches it any more). What holds the rest: the page's fetch of the 9.9 MB wasm takes 430–530 ms (from about 570 ms after the process starts), the worker needs another 240–290 ms to instantiate, and a 170–195 ms long task on the page's main thread from about 1285 ms (unnamed) delays the ready mark to its end (1.45–1.55 s) whenever the worker's message comes after it starts; in CAS it always does. The next Opus pass weighs the long task (name it, move it past ready), the wasm's fetch, and the first frame's draw (decisions.md "Start-up bar"). Earlier: `4cb8e068` (11-08) 1305 / 1452.
- **F252:** [G537](shifts/packages/G537.md) holds the evidence (S20; pass 302 folded it).
- **F312's and F435's rests (from 12-04):** [the 12-08 note](research/night-review-2026-12-08.md) section 5.
- **F560 (G871).** Raw Giac at Digits 12: the rootof of `normal((i*sqrt(2))^(1/3))` evaluates to 0.972080648623+0.56123102416·i (right 0.972080648620+0.561231024155·i), digits lost in doubles; the app confirms 10 of 12 digits. `tools/giac-regress` `g871-evalf-normal-cbrt-i-sqrt2-double`, golden `g871-normal-cbrt-i-sqrt2-12` (pending). Family 5.
- **F563 (G871's two, pass 331; the first: [G879](shifts/packages/G879.md); stock and phase-1):** Home `normal(sqrt(acosh(-2)^2-6*acosh(-2)+9))` shows −1.68304210308+3.14159265359·i, every digit confirmed (right 1.68304210308−3.14159265359·i; recursive_normal takes sqrt(v²) = v for a non-real constant v). Home `evalf(subst(normal(x*(-sqrt(3)-i)^(1/4)),x=1))` ⚠ 0.7+0.9·i (right 0.94346143699−0.72394342272·i; a free name's rootof evaluates to another root). Family 4.
- **F564 (G872's rest, pass 331):** `tsimplify(ln(sin(x)-2))` at x = 1 is the conjugate (F442's cause): G872f1 done (patch 0098). No package: raw `normal(sqrt((y-2)/exp(i*x)))` writes sqrt(n/d) as sqrt(n·d)/d (a real d only); raw `simplify(sqrt(sin(x)-2)+sin(x)+cos(x)+tan(x))` overflows the engine's stack; raw `tsimplify(sqrt(asin(x)-2))` gives no answer in 40 s.
- **F567 (G533's two `pending` rows, pass 335; no package):** `int(abs(x^3-2*x-5),x,0,3)` at 30 digits ⚠ 16.34628202041 claims 13 digits, the 13th is wrong (16.34628202039…); `floor(asin(1)*2/pi)` is refused as undecided (the value is 1; raw Giac says 0).
- **F569, F570 (pass 335; no package):** F569 (G874): a CAS row's unit note says "Home has no units" (`history.unitDropped`), Home's words. F570 (G878's rest): patches 0021 and 0052's `recursive_normal` proofs, unchecked for 0100's cut-short reading.
- **F565 (G870's rest, pass 331; no package):** realroot isolates to an absolute width, so raw Giac has few right digits for a root far below 1 (`solve(x^5-10^40*x+1=0,x)`'s 10^-40: 3 digits at Digits 40); Home marks it ⚠0, so no wrong digit is shown.
- **F494 (G403f2, run 1690).** Flaky vitest: rainbow.test.ts bw light "every key face against its texts", 5094 ms of 5000 under load: bar its growth.
- **F350–F365 (T4's sessions, 2026-11-16; evidence in each package).** F350 G575 ✓ (12-11) G575f1 ✓ (12-12) G575f2 ✓ (12-13) G877 ✓ (12-13), F358 R579.

### Background stream (extreme inputs; at night, by reach)
Its lines: [research/background-stream.md](research/background-stream.md) (one place, edited there).

### Next (packages and order: brief section 0)
- **Units (milestone 5; docs/04 section 4):** the first unit result on the Tab One and the Fairphone 6 (< 1 s). Every name on the line has a unit slot (R346, done): `m·c·T` is checked and worked out as a formula. A letter's slot starts with the unit it last held (R351, done: `units.letters`, data version 9). Units' own list (R1007, done) and its place (R1008, done: Apps 5; R1029, done: a pick there leaves slot 2, the Slot 2 sheet sets it). Gate: tasks 1–4 and 10; a unit in ≤ 4 presses at the median; `units.yaml`; the owner's hand timing.

### Without a package yet
- **R155f3 (A202, the Tab One):** before MathLive mounts the entry box is 63.35 px, mounted 66.74 px: `--field-h` is 3.4 px short, so the line moves at the mount (bar: 1 px; `checks.device.spec.ts`, marked known).
- **A66f2 (A202):** the Tab One has no vibration motor (Key vibration does nothing there). Its own click (touch sounds off) is called 18–36 ms after the press (median 25; system click 12.5); the 20 ms bar against the pulse needs a device with a motor.
- **R315's edges:** a name stored with a unit whose slot is emptied reads as a pure number without R121's note; such a name as an integral's variable or before a bracket gets a slot the parser may refuse; as a sum's or a limit's own variable it gets no slot on its whole line (R315f1; pass 290: read as pure, with R121's note, nothing refused).
- **R41's device check** (the owner's hand; rules section 3): the list is in [release-0.1.0.md](release-0.1.0.md) "Hand checks on a device" (pass 287; one place, edited there).
- **G9. Number formats against the G2** (item 15): decide in the settings and help pass.
- **The pipeline (A201 takes red-first's ids and the audit model):** the size test skips CSS; red-first runs vitest on the branch's engine and counts a vitest file by its added test or assertion lines (A67).
- **A digit on a disabled sheet row (R862; pass 232, decisions.md):** runs nothing with no feedback (`Sheet.activate`); docs/05 rule 4 wants a dead press's short haptic "no" in every sheet (the unit view's ☰ Number into Home and Store in with no result; Tools, Store, Settings rows). Family 7.
- **gallery/ outside typecheck (R373, pass 289):** app/tsconfig.json includes no `gallery/`, so svelte-check never reads the shot modules (R1028); add it, and fix the two dynamic import strings R373 found.
- **A review's probes skip typecheck (pass 292):** review 12-04 merged `tools/probes/review-1204` imports of its worktree; phase-1's typecheck was red until G578f1 (7b840c61c). Its merge should run probe-imports.
- **pydiff.test.ts without the Find index (R506f1, pass 302; G876):** its 3 cases fail on a tree without `npm run index`; skip them there unless FIND_INDEX=required, as queries.test.ts does.
- **R970's rest (pass 304):** dead exports and copies in files that queued rows name (by file and row: R970's report, `cd6e89cac`); one package once those rows merge. `sync/queue.ts` keeps its own count: an import of `state/isCount.ts` makes it a chunk past the start pin.
- **test:pwa outside the pipeline (A296, pass 314):** `npm run test:pwa` (the kill switch, the policy, the lazy chunk after a deploy) is in no pipeline check and no gate stage, so the kill-switch test was red unseen until A204 ran it by hand; add it to `npm run gate` and the pipeline's checks (A306).
- **n62-check.cas on stock (G865, pass 326; A307):** no stage runs it on a stock build, so a keep row needing our patch can land there again; run `run.mjs n62-check.cas` on red-first's stock engine (A71) when the file changes.
- **A240's map (pass 317, decisions.md):** the tablet map lacks about 50 of home's states and 8 roots; the phone map is from 11-16. `ui-map.json` is one 3.26 MB line: [A300](shifts/packages/A300.md) maps the rest, one root a run, and writes one edge per line, so a diff names the edges.
- **The UI walk's fresh start (R1011f2's open question, pass 334):** `app/test-device/uiwalk.ts` clears the app's data and closes only the tips, so an edge that opens Units first meets R1011's units.first card; give it core.device.spec.ts's hints-seen step (one shared helper) before the weekly walk resumes after the tag.
- **C3. CI** (needs your OK);

### MVP release (docs/02 section 8)
- **R1. v0.1.0, the APK and the website from one tag** (A8 done: `.github/workflows/release.yml`, the checklist [release.md](release.md); left: `v0.1.0`; the bar: [release-0.1.0.md](release-0.1.0.md)). **R2. Play testing track:** never published without your OK. **R3. Screenshots and store graphics.** **R4. The help pass** (About: R87; one APK hash from two `./build.sh --unsigned` runs: annabell, A7).

### v1 and later
In docs/02 section 8; P8 defers most of v1 behind the engineer core. v1: Statistics, Inference, Parametric/Polar/Sequence, Finance, Linear/Triangle solvers (RPN: v0.1.0). v2: Advanced Graphing, Explorers. Spreadsheet, 3D: on their triggers; Geometry not planned (must-have E).
