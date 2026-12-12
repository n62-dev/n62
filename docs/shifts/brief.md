<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Shift brief: after the core freeze, run by the owner

**Every package runs through `scripts/pipeline.sh`** (rules section 4): `scripts/night.sh` runs the queue of section 0c around the clock (P25); a hands-on package the owner starts himself, one at a time (`scripts/pipeline.sh <agent> "<ID>" --model <m>`, the table gives agent and model), and reads the RESULT line. Nobody starts a worker or merges another way (CLAUDE.md). The standing rules in [rules.md](rules.md) apply; where the two differ, this brief wins. Each open package is one file in [packages/](packages/), in the shape the pipeline bundles (section 2). The shape of a package file: the heading `### <agent>, <ID>: <title>, branch \`p1/<agent>-<slug>\``; **Lane** (old words, kept in the files; night = auto: no device, no APK, no eye on the UI; night (the night's device) = auto on the device `night.sh` was started with, only, P23; day = hands-on, but see 0c's rule 10); **Starts when**; **Read** (repo paths get bundled, first 400 lines; the big shared docs by bare name and section); the steps; **Done when** (lines an auditor checks in the diff).

## 0. State and the path
State: the newest night report in this folder. Every merge: `git log --merges --oneline phase-1`; the audits are in the Opus passes' defaults (decisions.md, older ones in [archive/decisions-2026-10.md](../archive/decisions-2026-10.md)).

### The path after the freeze (owner, 2026-10-27; decisions.md "P23")
**The freeze ended** on 2026-10-27. **The net stays:** every merge runs the core list (R74; [tests/core/core.yaml](../../tests/core/core.yaml), every case active), night.sh runs the device's core list after each Opus pass when the night has a device (A33, A41), and the owner's [hand check](../../tests/core/MORNING.md) runs before a release tag. A red result is a bug to fix (a FIX of the next Opus pass, or a backlog bug line past a day of work), not a gate. **The pace:** the most important steps first, so a usage limit late costs the least.

**Auto or hands-on, around the clock (owner, 2026-11-08; P25).** win99 runs the queue 24/7; "night" in names and docs (`night.sh`, `/night-review`, this brief) means auto. A package is hands-on only when it needs the owner's input or a physical act (a decision, an eye on a look, a key, a tag, the phone); automated device lists stay auto, with the Tab One plugged in. **On Max since 2026-11-21 (owner), three lanes at full steam to Sun 12-20 (A286; owner, 2026-12-02):** the queue below; from 12-21 the Pro rules apply again (owner, 2026-11-17: about 13 to 20 merges a week, one lane, started only when it has rows). How a lane runs on Pro (owner, 2026-11-17):
- Workers run on the model of their row; `.coord/model-cap` (A262) caps them to Sonnet while it exists (lifted 2026-11-20). `--audit-model auto` gives Opus to gorge packages and to diffs in the engine, input or units. Every package keeps its own audit.
- No hourly monitor sessions; `/night-review` runs only when the owner starts it (rules 4a).

**The daily stop** (rules section 4a): usage limits are waited out (rule 7); the stop covers planned reboots and Windows updates; a lane lost to an unplanned reboot restarts at the next stop.

**Lanes** (decisions.md P17): night.sh can run lane A (ron's UI), lane B (the release, then the engine) and lane C (ron's Sonnet rows) side by side, merged through one queue (A47b); how many run: "The queue" below. ron's packages run auto too: a package's "owner's eye" item joins the next milestone review ([release-0.1.0.md](../release-0.1.0.md), end). v0.1.0 (the APK and the website from one tag) waits for its bar in [release-0.1.0.md](../release-0.1.0.md) (owner, 2026-11-10).

**Before a release tag, not daily (P25):** the owner's hand check (MORNING.md, on the device of the last automatic run, about 10 minutes). The next session writes each failed step as a backlog bug line on phase-1 and logs one line in `.coord/log.md`: `- HH:MM morning <date>: clean` or `- HH:MM morning <date>: fails <ids>`.

**The weekly extreme night** (owner, 2026-10-29): paused until after the v0.1.0 tag (owner, 2026-11-20); then lane B runs G306–G308 and the fuzz G309 weekly in 10-minute slices (G138's file at d1278849: commands, triage), the Opus pass filing backlog lines. After CORE DEVICE the night walks the UI (A240): `tools/uiwalk-device.sh --profile tablet --roots <root> --part <k>/<n>` once per line `<root> <k>/<n>` of `tools/uiwalk-device.sh --profile tablet --list-slices` (a root in runs of at most 100 edges, so one slice is under 10 minutes), each ending in a `UIWALK <profile> <as mapped>/<edges>, back <bad>, names <bad>, targets <new>` line (red when an edge, a Back, a name or a target differs from tests/ui-walk/ui-map.json; the day's file `.coord/uiwalk-<date>.json`, the failed edges' screenshots in `.coord/uiwalk-fails-<date>/`); the Opus pass files each red line. A package that changes the UI on purpose regenerates the map (`uiwalk.ts --mode map`, then `uiwalk-merge.ts`) and commits `ui-map.json` only.

**The night review** (owner, 2026-11-01; `/night-review`, `.claude/skills/night-review/`): by hand, when the owner starts it (above); its packages wait in its open note (`docs/research/night-review-<date>`, section 2), and section 0c takes them a few rows at a time.

**Why this order:** silent wrong numbers by reach first (owner, 2026-10-29).

### The day's packages (a device or an owner's act; the rest is in section 0c's tables)

Their rows and conditions are in section 0c's "Not queue rows" (A61, S33, A141 to A143, A76, A82, R292); each package file names its model, lane and size.

**Why these models:** Opus where a slip breaks entry, the unit chain or stored data for every later package, or gives a wrong number (P17: the engine, input and units); sandra and sofia run Opus; Sonnet elsewhere (an existing pattern, pinned by tests); the audit model follows P17.

## 0c. Night shifts: henri's plan (owner, 2026-10-14; queue rewritten 2026-10-27 after P23)
Start from the phase-1 worktree: `setsid nohup systemd-run --user --scope --unit=n62-lane-<A|B|C>-$(date +%H%M) -- scripts/night.sh [--lane A|B|C] [--until HH:MM] >> ../../../.tasks/night-<date>[-<lane>].out 2>&1 &` (`setsid`, as a closed terminal kills night.sh; its own scope, as an OOM kill in the starting pane stops that pane's whole scope, 2026-11-29; `ANDROID_SERIAL=<the night's device>` in front when the night has one; on Pro the one lane of "The queue" below). The owner stops a lane with `scripts/night.sh --stop A` (or `B`, `C`; `all` for a night without lanes): it logs `STOPPED night.sh (lane A): by the owner` and the lane ends after its running step. `scripts/night.sh` runs it (rules section 4): for every decision it starts a fresh henri (Sonnet, Read-only) who sees this section and the log's tail and replies with one `scripts/pipeline.sh` line; the script runs that line and asks again. **henri executes and decides nothing.** **Use the window** (owner, 2026-10-19): the queue runs until the usage limit or its end; what is not done stays in the queue for the next run (resumed from the log).

### Rules for a night shift (they replace rules section 4's day use)
1. **One pipeline run at a time** in a night without lanes; with the lanes (`night.sh --lane A|B|C`, A47c, A286) one per lane, merged through one queue (A47b). night.sh refuses a second start of a lane, a lane while a night without lanes runs, and the reverse (`.coord/night-A.pid`, `night-B.pid`, `night-C.pid`, `night-all.pid`); never a worker started any other way. A package is `scripts/pipeline.sh <agent> "<ID>" --model <model from the table> --audit-model auto` (`--audit-model opus` where the queue's model column says "audit Opus"): fresh worker, checks, at most two fix rounds, sofia's audit (P17: the pipeline raises gorge packages, Opus workers and engine, input or units diffs to Opus), merge. A review-only merge is `scripts/pipeline.sh <agent> "<ID>" --no-worker --audit-model auto` (A10): phase-1 merged into the branch, checks, audit, merge; a conflict or a FIX is a fix round for the package's agent. Its RESULT line in the log is the step's state.
2. **Devices:** a night without a device (`ANDROID_SERIAL` unset; owner, 2026-10-27) logs `DEVICE SKIPPED` after each pass and runs no annabell device step. Otherwise only the night's device, plugged in by the owner, and only for a queue step whose lane says "night (the night's device)" (annabell). The night's device is `$ANDROID_SERIAL`, set when `night.sh` starts: the Tab One (`HA24BZ2Y`), or the Fairphone 6 (`4d42e62f`) while APODroid's night has the Tab One (owner, 2026-10-21). APODroid's locks are not ours, so a night on the Fairphone never touches `HA24BZ2Y`; After each Opus pass night.sh itself runs `scripts/pipeline.sh device <n>` (henri is not asked; A41); the next Opus pass reads its `CORE DEVICE` line, and a `new` case is a FIX. The night's device stays unlocked: the owner unlocks it once at plug-in, and its saved settings (`.coord/devices/<serial>.orig`, `STAY_ON=7`) keep the screen on while charging (when it leaves the lanes: `tools/stay-awake.sh <serial> --restore-real` puts back `.orig.real`); never remove a PIN (banking keys; owner, 2026-10-22). Nobody else runs `adb` or `build.sh`. A missing or `unauthorized` tablet is not a failure: the worker says so in its report, the step stays unmerged and runs hands-on.
3. **henri decides nothing.** Anything this section does not settle: the pipeline logs it, and henri hands it to the next Opus pass (at once, if it blocks the queue). **Follow every Opus-pass recommendation as written.** Plan changes go to the owner through `docs/decisions.md` "Needs the user", written by the Opus pass.
4. **Workers tick their own backlog line** and file their "Needs the user" items on their branch (rules section 5); the audit sees them in the diff.
5. **Opus pass:** `scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" "<open questions or none>"` after every six finished packages (merged or left unmerged; fix packages from a pass count; in lanes each lane counts its own; `PASS_EVERY` in `night.sh`, A260), and the last pass at the end of the queue. Each FIX line of its reply runs as `scripts/pipeline.sh <agent> "<prompt>" --id <ID>f1 --branch <branch> --model <m> --audit-model auto`, then QUEUE is followed. A prompt never holds a backtick or a `$` (`night.sh` refuses them; two refusals in a row end the night). The last pass's FIX packages get only their audit, then the report: lane A's night.sh writes it after the night.sh of each other lane that runs has ended (each at most 5 h); the nights of lanes B and C end after their last pass. After each pass's device step lane A's night.sh (or a night without lanes) also runs `scripts/pipeline.sh nightly <n>` (A273; lanes B and C leave it to lane A, A286); the next pass reads its `NIGHTLY` lines: a new finding in the declared scope is a FIX or a backlog line, and the release bar's week counts nights whose lines show 0 new in scope.
6. **Log:** the pipeline writes one line per step in `.coord/log.md` (time from `date`, step, agent and model, outcome, commit); `night.sh` logs each henri reply. In lanes every line of a lane starts with `[A]`, `[B]` or `[C]` after its time; henri reads his lane's lines since its last Opus pass reply (80 to 400; `henri_input`, A260) and the other lanes' finished steps since the night header. The log is the queue state: henri continues from the first step without its result line (`MERGED`, `NOT MERGED` or `SKIPPED`).
7. **Usage limit:** the pipeline exits 75 and `night.sh` waits 15 minutes and retries, with no end (A262; `N62_NIGHT_LIMIT_MAX=N` stops after N waits in a row). One command at a limit 4 times in a row while henri answered is logged `RESULT -: SKIPPED`: do not repeat it. No retry loops in agents. A usage limit in the two closing steps (rule 9) waits and retries that step.
8. **A step that ends without a RESULT line on stdout** (the pipeline died; A10 makes every exit print one): henri runs the same step once more; if the log then shows it twice without a RESULT, he skips it and goes on. **Worker gone without a report** (no commit): the pipeline logs `NOT MERGED (no commits)` and keeps the worktree; henri runs the same step once more (the pipeline resumes the branch). If that fails too, go on.
9. **The end:** after the last pass and its FIX packages, `scripts/pipeline.sh report` writes and commits the shift report; henri then answers `SHIFT DONE`. **On time (A17):** start `scripts/night.sh --until <HH:MM>` (`--dry-run` shows the plan); from that time, or at `--max-steps` minus 2, henri is asked only for the last Opus pass (or `NO PASS`: the answer when the lane finished no package since its last pass), then night.sh runs the report and stops. The pipeline merges only the commit its audit read and stops with `NOT MERGED (the branch is not the audited HEAD)` otherwise.
10. **"Lane: day" (owner, 2026-10-29):** a package whose lane says day runs in the lanes too, unless it needs a device the lane was not given or an owner's act (a key, a tag, the phone); its "owner's eye" item joins the next milestone review (section 0).
11. **Selftest:** a selftest step is `scripts/pipeline.sh selftest` (from A47a); its line `selftest: PASSED` finishes it; `selftest: FAILED` ends the night: henri answers `SHIFT DONE`, and the owner reads the log.
12. **No lanes after a failed selftest:** the owner starts `scripts/night.sh` without `--lane`, and henri runs lane B's rows, then lane A's, then lane C's, as one queue.

### The lanes on the Tab One (owner, 2026-11-07)
`ANDROID_SERIAL=HA24BZ2Y`, from the phase-1 worktree. The Tab One stays plugged in and unlocked (`tools/stay-awake.sh HA24BZ2Y --restore`, STAY_ON=7). CORE DEVICE after each pass. A new Giac patch takes the next free number after phase-1 is merged into its branch; a clash is a fix round. In "After", "–" is merged; a step whose "After" is not merged is refused by the pipeline (`RESULT #<n> <ID>: WAITS for <ids>`, exit 2, no worker; A127): henri takes the next row and comes back once the After has merged, and a second WAITS of one command with no MERGED since is SKIPPED. Follow each Opus pass as written (rule 3).

### The queue (three lanes, A286; owner, 2026-11-22 and 2026-12-02)
**To Wed 12-16 07:00 every step of lanes A, B and C runs on Sonnet,** a fix a pass queues too; the Opus passes stay Opus (owner, 2026-12-12: weekly usage); coord sets the rows back then (lane A's N59–N61, N64, N65, N69, N56 were Opus). Three lanes, A, B and C, each its own table below: `scripts/night.sh --lane A`, `--lane B` and `--lane C` (the start command: coord.md), from the phase-1 worktree; lane A runs the entry rows, then ron's Opus rows, lane B gorge's rows, wrong answers first, lane C ron's Sonnet rows; an After may name another lane's row. Full steam to Sun 12-20 (owner, 2026-12-02; [release-0.1.0.md](../release-0.1.0.md)): no freeze, every open package, those marked for after the tag too; a package's "after the tag" start no longer holds, its other conditions do. Then testing on Pro; the tag has no date. On Max (owner, 2026-11-21) each row runs on the model its row names; `.coord/model-cap` holding `sonnet` caps every worker and pass to Sonnet again (A262); `--audit-model auto` as always.

### Lane A queue (ron's UI before the tag; owner, 2026-11-17 and 2026-11-21)


**Released before the tag (owner, 2026-11-21: all UI work first, no time pressure):** henri takes this table's rows in order; **entry first (owner, 2026-11-30, 2026-12-02; the plan: [docs/entry-sweep.md](../entry-sweep.md)): an entry-sweep failure of kind d (a silent wrong answer) goes in as a FIX ahead of the rest**; a row with an owner condition in its text or After column waits for it. Then N1 onwards (wave 1, owner, 2026-12-02).

| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| N59 | [R1008](packages/R1008.md) Units is an app: picked in Apps it takes the second tab | ron, Sonnet | `p1/ron-unitsplace` | R1007 |
| N60 | [R1009](packages/R1009.md) way 1 in Units: Enter lays out the boxes, walks them, calculates | ron, Sonnet | `p1/ron-unitsway1` | R1008 |
| N61 | [R1010](packages/R1010.md) the doors: units on this, Ans with its unit, Find, the number into Home | ron, Sonnet | `p1/ron-unitsdoors` | R1009 |
| N62 | [R1011](packages/R1011.md) the first open of Units shows one tip card | ron, Sonnet | `p1/ron-unitshint` | R1009 |
| N63 | [A302](packages/A302.md) the Units walk-throughs in the press replay and the tasks | annabell, Sonnet | `p1/annabell-unitspresses` | R1010 |
| N64 | [S99](packages/S99.md) the Units docs as a whole; the design note archived | sandra, Sonnet | `p1/sandra-unitsdocs` | A302 |
| N65 | [R1014](packages/R1014.md) keys mode: a keyboard key presses the keypad key at its place | ron, Sonnet | `p1/ron-keysmode` | R1013 |
| N66 | [R1015](packages/R1015.md) keys mode drawn: keyboard keys in the corners, the KEYS/TYPE panel | ron, Sonnet | `p1/ron-keysdraw` | R1014 |
| N67 | [R1016](packages/R1016.md) the keyboard help panel over the app, shown first | ron, Sonnet | `p1/ron-keyshelp` | R1015 |
| N68 | [R1017](packages/R1017.md) keys mode in Units: letters press the unit pad at their places | ron, Sonnet | `p1/ron-keysunits` | R1011, R1016 |
| N69 | [S100](packages/S100.md) the desktop keys docs as a whole; the note archived | sandra, Sonnet | `p1/sandra-keysdocs` | R1017 |
| N55 | [R998](packages/R998.md) a sheet's refusal line clears on the next press | ron, Sonnet | `p1/ron-saidline` | – |
| N56 | [R1000](packages/R1000.md) one plain-object guard and one LaTeX group-end scanner | ron, Sonnet | `p1/ron-dupguards` | – |
| N70 | [R1019](packages/R1019.md) Select then a digit replaces only the box | ron, Sonnet | `p1/ron-selectreplace` | – |
| N71 | [R1020](packages/R1020.md) line ⌫ after asin keeps the ^ | ron, Sonnet | `p1/ron-lineasinbksp` | – |
| N72 | [R1024](packages/R1024.md) fit History flake: wait | ron, Sonnet | `p1/ron-fithistorywait` | – |
| N73 | [R1023](packages/R1023.md) approxline flake: poll | ron, Sonnet | `p1/ron-approxwait` | – |
| N74 | [R1026](packages/R1026.md) presets, persist flakes: store waits | ron, Sonnet | `p1/ron-keptlinewait` | – |
| N75 | [R1025](packages/R1025.md) tasks flakes: Enter waits | ron, Sonnet | `p1/ron-tasksenterwait` | – |
| N76 | [R1027](packages/R1027.md) namefield flake: waits | ron, Sonnet | `p1/ron-namefieldwait` | R1026 |

### Lane B queue (owner, 2026-11-22: gorge's maths fixes, wrong answers first; then G797–G800, the tag's bar)


| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| B70p | [G844](packages/G844.md) Solve's and the Plot's info lines say wh … | gorge, Sonnet | `p1/gorge-solvecorners` | G505, G838 |
| B70t | [G853](packages/G853.md) Extremum and Intersection: y = 0 only when proved | gorge, Sonnet | `p1/gorge-extremumzero` | – |
| B70u | [G864](packages/G864.md) √(x³) stays unfolded unless x ≥ 0 is proven | gorge, Sonnet | `p1/gorge-oddpowroot` | – |
| B70v | [G868](packages/G868.md) sin/cos/exp of an exact matrix with huge entries: right digits or no claim | gorge, Sonnet | `p1/gorge-matfnprec` | – |
| B70w | [G869](packages/G869.md) √(1/e^(3·acosh(−2))) has the right sign at every Digits | gorge, Sonnet | `p1/gorge-sqrtinvexp` | – |
| B70x | [G870](packages/G870.md) the quintic x⁵−5x+4−10⁻³⁰ at Digits 40: right roots or a mark | gorge, Sonnet | `p1/gorge-quinticnear` | – |
| B70y | [G871](packages/G871.md) normal's cube root of i·√−2 | gorge, Sonnet | `p1/gorge-rootofpick` | – |
| B70z | [G872](packages/G872.md) tsimplify keeps √'s branch | gorge, Sonnet | `p1/gorge-tsimplifybranch` | – |
| B70za | [G873](packages/G873.md) trig solve: each root once | gorge, Sonnet | `p1/gorge-trigsolveset` | – |
| B70zb | [G874](packages/G874.md) CAS unit-dropped note | gorge, Sonnet | `p1/gorge-casunitnote` | – |
| B72 | [G533](packages/G533.md) the hunt's golden rows, part 2: HUNT-2's rows with an oracle, in Home and CAS at 12 and 30 … | gorge, Sonnet | `p1/gorge-huntdecisions` | G509 |
| B73 | [G534](packages/G534.md) the hunt's golden rows, part 3: CAS, units, Solve and the Function views … | gorge, Sonnet | `p1/gorge-huntviews` | G509 |
| B74 | [A161](packages/A161.md) `size-check.ts` keeps the rule and the newest raise; the raise history stays in git … | annabell, Sonnet | `p1/annabell-pinlog` | – |
| B75 | [G407](packages/G407.md) the gate's text and import rules cover every folder of `app/src`, not a named list … | gorge, Sonnet | `p1/gorge-gatefolders` | – |
| B76 | [G502](packages/G502.md) trust facts are built in one module … | gorge, Sonnet | `p1/gorge-trustmodule` | G407 |
| B76a | [G829](packages/G829.md) split `app/src/engine/host.ts` under 800 lines, part 2 … | gorge, Sonnet | `p1/gorge-splithost2` | – |
| B77 | [G500](packages/G500.md) Solve's unit job builder: equations with uni … | gorge, Sonnet | `p1/gorge-solvejob` | – |
| B78 | [G522](packages/G522.md) the golden gate solves with units: a `solveu … | gorge, Sonnet | `p1/gorge-solveunitsgate` | G500 |
| B79 | [G508](packages/G508.md) `max`, `min` and `mod` in a unit formula, wi … | gorge, Sonnet | `p1/gorge-unitmaxmod` | – |
| B80 | [G528](packages/G528.md) a stored expression read in Home gives its v … | gorge, Sonnet | `p1/gorge-storedexpr` | – |
| B81 | [G516](packages/G516.md) a backup's definitions and chips pass the li … | gorge, Sonnet | `p1/gorge-backupcheck` | G394 |
| B82 | [G507](packages/G507.md) a user function keeps the line that defined … | gorge, Sonnet | `p1/gorge-fnsource` | G394 |
| B83 | [G395](packages/G395.md) the library keeps the registry's names, and … | gorge, Sonnet | `p1/gorge-namefiles` | G394 |
| B84 | [G505](packages/G505.md) Solve's and Function's info lines come from … | gorge, Sonnet | `p1/gorge-infocodes` | R367 |
| B85 | [G630](packages/G630.md) an oracle for HUNT-2's 251 decision rows jud … | gorge, Sonnet | `p1/gorge-hunt2oracle` | G533 |
| B86 | [G631](packages/G631.md) an oracle for the hunt's 59 CAS rows and HUN … | gorge, Sonnet | `p1/gorge-huntcasoracle` | G534, G630 |
| B87 | [G519](packages/G519.md) MPFI is part of the engine every channel ships … | gorge, Sonnet | `p1/gorge-mpfibuild` | A200 |
| B88 | [G536](packages/G536.md) Giac's interval of an integer or a float holds the number … | gorge, Sonnet | `p1/gorge-intervalpoint` | G519 |
| B89 | [G520](packages/G520.md) an MPFI interval confirms Home's digits for the allowlisted class … | gorge, Sonnet | `p1/gorge-intervalcheck` | G536 |
| B90 | [G537](packages/G537.md) floor, ceil, sign and comparisons of the allowlisted class by an interval … | gorge, Sonnet | `p1/gorge-intervaldecide` | G520 |
| B91 | [G515](packages/G515.md) what is drawn for a result reads back as what the engine answered … | gorge, Sonnet | `p1/gorge-drawback` | – |

### Lane C queue (owner, 2026-12-02: a third lane from A286; ron's rows beside lane A's entry rows)

Lane C is the device lane (owner, 2026-12-08): only it runs with `ANDROID_SERIAL=HA24BZ2Y`. Wave 1 (owner, 2026-12-02); wave 2 (owner, 2026-12-06): gorge's Sonnet rows.

| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| D7 | [A219](packages/A219.md) interval check cost | annabell, Sonnet | `p1/annabell-intervaltime` | G520 |
| C43 | [G575](packages/G575.md) CAS shows ∫₋₁¹√(1−x²)dx as π/2, … | gorge, Sonnet | `p1/gorge-regroupconst` | – |
| C63 | [G866](packages/G866.md) the patch records say what Parisse's 11 Dec tree holds | gorge, Sonnet | `p1/gorge-patchstatus` | – |
| C64 | [G867](packages/G867.md) patch 0092's bound variable carries no name of ours | gorge, Sonnet | `p1/gorge-0092name` | – |
| C65 | [R1013](packages/R1013.md) the desktop keys' place table, its clash and coverage test | ron, Sonnet | `p1/ron-placetable` | – |
| C66 | [A304](packages/A304.md) a calm README; the trust counts move to tests/golden/README.md | gorge, Sonnet | `p1/gorge-calmreadme` | – |
| C67 | [R1018](packages/R1018.md) the in-app trust level becomes a calm Testing paragraph | ron, Sonnet | `p1/ron-calmtesting` | A304 |
| C47 | [R369](packages/R369.md) a Plot readout taken To Home leaves one Home … | ron, Sonnet | `p1/ron-plotrow` | R368 |
| C48 | [R504](packages/R504.md) the Plot draws a slot that calls a user func … | ron, Sonnet | `p1/ron-plotuserfn` | G507, R370 |
| C49 | [R579](packages/R579.md) Solve and Plot read out their numbers and me … | ron, Sonnet | `p1/ron-solvewords` | G505 |
| C50 | [A207](packages/A207.md) a layer order for `app/src`, held by a ratch … | annabell, Sonnet | `p1/annabell-layers` | G407 |
| C56 | [G863](packages/G863.md) the engine's files are asked for before the first frame (F172, A294) | gorge, Sonnet | `p1/gorge-earlyengine` | – |
| C57 | [A299](packages/A299.md) G863 measured on the Tab One | annabell, Sonnet | `p1/annabell-earlyenginetime` | G863 |
| C58 | [A300](packages/A300.md) the tablet UI map: the roots it lacks, one edge per line | annabell, Sonnet | `p1/annabell-tabletmap` | – |

**Not queue rows** (henri never starts them; a session moves a row in when its condition is met). Held for S98 (owner, 2026-12-11: they build on the unit view's entry that S98 redesigns): [R348](packages/R348.md), [R521](packages/R521.md), [R503](packages/R503.md), [R502](packages/R502.md) (were N39–N41, C46): the owner picked on 2026-12-11 (decisions.md; way 1, no inline slots): R348 back after R1009, its tests on Units' line (Shift + Tmpl or Apps › Units) and Enter; R502 and R503 rewritten by S99 (the formula-then-boxes step over Solve's own line), R521 after R502. [R519](packages/R519.md) (pass 298; branch `p1/ron-worstrow` kept at 5fa775fff, the sheet's row done): after G518 merges (G518 waits for G508 and G520, none queued); its rerun: R519.md's last line. Night review 2026-12-04: [A288](packages/A288.md) then [A290](packages/A290.md) with no lane running; [A293](packages/A293.md) (pass 305) the same way; the owner calls one stop this week for A293, then A288 (2026-12-09; they change the scripts the lanes run); [G825](packages/G825.md) on the weekly extreme night after the tag. [A271](packages/A271.md) (pass 240; branch `p1/annabell-backtwice` kept, code done): its device check on the night's device or by day, the Tab One or the Fairphone, whichever is plugged in first; the rerun drops its "Needs the user" line and its report gives the docs/05 text. Waiting for the owner: R225 (the iPhone check), R223 (the measurements), A61 (the Fairphone), A82 (the release candidate on the Fairphone); after the tag S90 and S95 (after A230), then A231. By day A91, then G406 (no lane running); R292 on the release candidate. With no lane running (a stop the owner calls): S33. When Parisse publishes a numbered giac_2.1.0-<n> (a session checks his Debian folder): G788, the re-pin. After the tag: R254 then R343 (RPN's keys and stack view; owner, 2026-11-16), A76, A133 to A135, A141 to A143, A154 to A156. Top-up 2026-12-12 (sandra), then night review 2026-12-08, rows when merges free room: R1021, R1022, R1028 (lane A), G875, G876, A305, A306 (lane C); G854 to G862 and A297 (row texts: [its note](../research/night-review-2026-12-08.md) section 2); R518 (decisions.md) after the tag.

### The commands henri replies with (one per decision; `scripts/night.sh` runs it)
- `scripts/pipeline.sh <agent> "<ID>" --model <sonnet|opus|fable> --audit-model auto` (the row's model; a Fable row adds `--audit-model opus`): the next queue step not done (the queue's skip rule above); `--audit-model opus` where its row says "audit Opus".
- `scripts/pipeline.sh <agent> "<ID>" --no-worker --audit-model auto`: a review-only merge of a finished branch.
- `scripts/pipeline.sh <agent> "<FIX prompt, verbatim>" --id <IDf1> --branch <branch> --model <m> --audit-model auto`: a FIX line of the last Opus pass, one per call, in order. No backtick and no `$` anywhere in the line.
- `scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" "<open questions or none>"`.
- `scripts/pipeline.sh selftest`: a selftest step (rule 11): the shell tests (`SELFTESTS` in `scripts/pipeline-lib.sh`); stdout `RESULT selftest: PASSED` or `RESULT selftest: FAILED (<test>: <first failing line>)`; options after it are ignored.
- `scripts/pipeline.sh report`, then `SHIFT DONE`.

### Opus pass (instructions for the Opus agent)
You are the shift's quality gate and its decision-maker; henri executes your reply literally. Work in your own worktree on `p1/pass-<n>`, made from `phase-1` (the pipeline names it); switch no branch; no code changes.
1. For each package: its package file (`git show <merge>^1:docs/shifts/packages/<ID>.md`: the books after the merge deleted it, A287; the branch tip's parent if unmerged), its report (`git log -1 <merge>^2`, or the branch tip if unmerged), its diff (`git diff <merge>^1 <merge>`), and the audit's verdict from `.coord/log.md`.
2. Run once on `phase-1` (from `app/`, with absolute `GIAC_OUT`, `N62_DL_DIR` and `N62_QALC_DL_DIR`): typecheck, `npm run index` then `FIND_INDEX=required npm test`, e2e (its `CORE` line: the core list, R74), and the golden gate when engine or parser code changed. Take `tools/devlock.sh acquire host-cpu opus 1800` around them.
3. Check what an audit tends to miss: wrong or invented expected values (sources), a missing round trip, silent wrong numbers or marks (principle 3), scope, keys that moved, tests that pass for the wrong reason. An engine package gives its Giac calls per Enter before and after (`tools/probes/engine-calls.ts`). **The net (P23):** a core case that fails and is not `known:` is a FIX now; a device run since the last pass (night.sh's `CORE DEVICE` line, A33, A41) with a new failing case is a FIX or, past a day of work, a backlog bug line; a package that adds a feature its file does not name is a fix-or-revert. **Start chunk room (owner, 2026-11-24):** when the newest merged run's size log (`Start chunk` line) leaves under 0.3 kB to the 63 kB budget and no cut row is queued, write a cut package in R930's form (≥ 1 kB, ron, Opus; next free R id) and put its row at the top of lane A.
4. Decide each "Needs a decision" item of these packages and each open question from the log: a default within the plan goes into `docs/decisions.md` (rules section 9); a plan change goes under "Needs the user" with your recommendation in one sentence. Apply the "For shared files" text of the packages' reports. A report's proposed backlog lines and its "Needs a decision" items go where they belong in this pass, or in NOTES with where they went; a full doc is no reason to drop one: make room, or name the newest review note. **Room (A287):** the runs' docs check only warns on a budget; yours binds. Leave brief, backlog, decisions.md and docs/04 at S55's targets (decisions.md "The docs budgets stay"): move settled decisions older than two weeks to `docs/archive/decisions-<yyyy-mm>.md` (the entry's month), keeping every rule still in force. Merged rows and package files are the pipeline's (the books after each merge); delete only what they left (a `WARN books not kept` line, a merged FIX package's file, `scripts/gc.sh`'s lists where `id_merged` agrees: A230 and R630 are false hits until A297), and run `node tools/docs-check.mjs`. Commit them on your branch with `git commit -s` and the Opus trailer and leave nothing uncommitted; after your reply the pipeline takes `integ`, merges `phase-1` into your branch, runs the docs check and merges it into `phase-1` (A85; a conflict gets one resolve round, a failing docs check one room round, A287), so your FIX and QUEUE lines apply to `phase-1` after that merge; take no lock yourself. After a flake census (`FLAKES <n>` line in the log, file `.tasks/flakes-<date>.md`): write one backlog line per flaky test, named by file and title, and add a wall-clock test to `isTiming` in `app/scripts/pipeline-logs.ts`, the tests the pipeline reruns once (A25). A test with 3 or more `FLAKE` lines in the log since the last census (e2e reruns that passed, A129) gets a backlog line, named by spec and title.
5. Reply in exactly this form, nothing before `OPUS PASS` and nothing after NOTES, and no backtick or `$` in a FIX prompt (`night.sh` refuses the line; name files and code in plain words). Never edit a DECIDED entry of decisions.md on a proposal that is still OPEN; put the change under the proposal. One FIX line per needed fix package; fix IDs are `<ID>f1`, `<ID>f2`, never `<ID>f3` or `<ID>f2f1`: at a chain's second follow-up the next FIX removes the shared cause, as a new id with the family's earlier cases as its tests (not a FIX line: the pipeline refuses a new id without its package file, A55, so the pass writes `packages/<id>.md` and a queue row); more than a day of work goes under "Needs the user" (owner, 2026-10-20):
```
OPUS PASS <n>
VERDICT: <ID> ok | <ID> fix — <one line each>
FIX <ID>f1: agent <ron|gorge>, model <sonnet|opus>, branch <new branch from phase-1>, prompt: <one paragraph with file:line and the fix>
QUEUE: unchanged | <the remaining steps in a new order, or steps to drop>
NOTES: <at most three lines for the shift report; the CORE count first>
```
henri runs each FIX as a package, then continues with QUEUE.

### Shift report (the last step)
`docs/shifts/<date>-night-report.md`, short and plain, from the log (`scripts/pipeline.sh report` starts a fresh writer with the log's night section on stdin): the core list's count on desktop and on the night's device (or DEVICE SKIPPED) first; what was merged (with commits); what is unmerged and why; the Opus passes' NOTES; what the owner must do (items under "Needs the user"); the queue left for the next run. Commit it on `phase-1` with `git commit -s` and the Sonnet trailer. Never push.

## 2. Read before you start (every package)
The pipeline hands you a bundle: your package file (`docs/shifts/packages/<ID>.md`), the first 400 lines of every file the block names by repo path, the report format below and the definition of done of section 8. Read further files by section (`grep -n '^#' <file>`, then the range), never whole files: every file you read is sent again on every later turn. The big shared docs are named in the blocks by bare name on purpose (`decisions.md "R15c"`, `backlog.md item 37`), so they stay out of the bundle: open only the section named.
- Your worktree and branch exist (`p1/<name>-<slug>` from `phase-1`, made by the pipeline); never switch branches in the main checkout. The shared paths and locks of rules section 5 (`GIAC_OUT`, `N62_DL_DIR`, `N62_QALC_DL_DIR`, `tools/devlock.sh` for heavy work) are set by the pipeline.
- [04-architecture.md](../04-architecture.md) sections 0 and 8, and the sections your package names. Where docs/04 and docs/02 differ, docs/04 wins.
- `docs/decisions.md` P23 (the core list is the net: a red case is a bug to fix before new work on the same code), P11, docs/03 section 0 rules 5–13 (they bind every package: one interaction model, keys never move, vertical space, removal tests), `docs/05-ui-plan.md` with its section 7, and `docs/feedback.md`.
- `docs/decisions.md`: P8, P9, P10, P15, P16, P17 and the defaults entry "2026-10-12 Architecture for the engineer core" (archive; docs/04 holds it). These are decided; don't reopen them. If a docs/04 decision turns out wrong in the code, don't change it silently: finish what you can, and put the evidence under "Needs a decision" in your report.
- **"Done when" names no shared doc (owner, 2026-10-24).** Text for a shared file (the list: rules section 5) goes in your report under "For shared files"; the Opus pass applies it, and an audit never sends a package back for it alone. The exception: the docs/ files your package's Docs step names, changed on your branch (A275f1). Your package's own files and its backlog tick stay yours.
- **Scope:** only what your package file names: a fix that seems to need a new feature, key, view, setting or command stops and says so under "Needs a decision". Matrices: the Tmpl palette; Shift + 5 and Shift + 4 are R185 to R187.
- **No coordinator to message.** Stay inside the files your package names. Shared files follow rules section 5; devices are annabell's.

### Your report (every package)
End with a commit whose message body is the report. The audit and the Opus pass read it with `git log -1`. It holds:
- **Done:** what was built, item by item against the block's "Done when" lines.
- **Tests:** typecheck, vitest, e2e (with its `CORE` line) and golden counts as run.
  A test that passes on the old code is not a regression test: change it until it fails there, or list it under "Not done".
  Never run `app/scripts/behaviour-diff.ts` yourself: the audit runs it (A18; owner, 2026-10-22, after G76 lost 2 h to it).
- **Numbers:** for example the start chunk size before and after, or timings.
- **For shared files:** the files your package's Docs step names are changed on your branch (A275f1); exact text for any other: the backlog, decisions, THIRD_PARTY.md, docs/04, this brief. A Docs-step file over its budget is written all the same: the run's docs check only warns, and the Opus pass makes room (A287). Never cut text you did not write to fit a docs budget.
- **Needs a decision:** anything left open.
- **Not done:** what's missing.

Then reply as the pipeline's prompt asks (at most five lines). Nobody is waiting for messages.

## 8. Definition of done
- **Each branch:** typecheck 0; `npm run index` (with `N62_DL_DIR` and `N62_QALC_DL_DIR` pointing at the main checkout's caches, as the pipeline sets them), then `FIND_INDEX=required npm test`, all pass (the Find query test fails rather than skips without the full index); e2e all pass, the core list included: every active case passes except its `known:` ones (the known-flaky `solve.spec.ts` persistence test and the Find 16 ms timing test may be re-run once); the golden gate when engine or parser code changed; by hand, `npm run gate` (from `app/`; `-- --quick` while working) runs all of these, the size test and a docs-size report in one command; SPDX headers; `git commit -s` with the trailer of the model that ran; the report commit; the start chunk size reported for UI packages; every "Done when" line of the block met or listed under "Not done".
- **Source size** (owner, 2026-10-20; `tools/docs-check.mjs` checks it, A22; a line counts ceil(length / 200) lines, so joining lines cannot pass it, A289): no file grows past its line in `tools/line-baseline.yaml` and no new source file passes 800 lines, unless the same diff raises the line with a reason (the `calls-baseline.yaml` rule); a split lowers the line. A file past 800 lines gets its split package the same week, and an Opus pass lowers a line its file fell below (owner, 2026-11-14).
- **The net (P23):** a merge that turns a core case red is a bug the next Opus pass sends back as a FIX (section 0c, Opus pass step 3).

## 8a. Review and merge
Every review and merge is a pipeline run (rules section 4; CLAUDE.md): the audit by sofia on `git diff -U5 phase-1...<branch>` plus the block's "Done when" lines, then `git merge --no-ff --signoff` into `phase-1`. A finished branch from before the pipeline is merged with `scripts/pipeline.sh <agent> "<ID>" --no-worker` (A10). The Opus pass (section 0c) applies the reports' shared-file text, makes room (merged packages' files and rows go in the books after each merge, A287), and files proposals under "Needs the user". A package whose bug an earlier merge already fixed (G125) writes that its new tests `fail on the stock build`: red-first then runs its new golden cases, and the vitest files that read `GIAC_OUT`, on phase-1's code with the stock engine (built once by the pipeline), and the branch merges review-only (A71). Never push.
