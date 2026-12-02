<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Shift brief: after the core freeze, run by the owner

**Every package runs through `scripts/pipeline.sh`** (rules section 4): `scripts/night.sh` runs the queue of section 0c around the clock (P25); a hands-on package the owner starts himself, one at a time (`scripts/pipeline.sh <agent> "<ID>" --model <m>`, the table gives agent and model), and reads the RESULT line. Nobody starts a worker or merges another way (CLAUDE.md). The standing rules in [rules.md](rules.md) apply; where the two differ, this brief wins. Each open package is one file in [packages/](packages/), in the shape the pipeline bundles (section 2). The shape of a package file: the heading `### <agent>, <ID>: <title>, branch \`p1/<agent>-<slug>\``; **Lane** (old words, kept in the files; night = auto: no device, no APK, no eye on the UI; night (the night's device) = auto on the device `night.sh` was started with, only, P23; day = hands-on, but see 0c's rule 10); **Starts when**; **Read** (repo paths get bundled, first 400 lines; the big shared docs by bare name and section); the steps; **Done when** (lines an auditor checks in the diff).

## 0. State and the path
State: the newest night report in this folder. Every merge: `git log --merges --oneline phase-1`; the audits are in the Opus passes' defaults (decisions.md, older ones in [archive/decisions-2026-10.md](../archive/decisions-2026-10.md)).

### The path after the freeze (owner, 2026-10-27; decisions.md "P23")
**The freeze ended** on 2026-10-27. **The net stays:** every merge runs the core list (R74; [tests/core/core.yaml](../../tests/core/core.yaml), every case active), night.sh runs the device's core list after each Opus pass when the night has a device (A33, A41), and the owner's [hand check](../../tests/core/MORNING.md) runs before a release tag. A red result is a bug to fix (a FIX of the next Opus pass, or a backlog bug line past a day of work), not a gate. **The pace:** the most important steps first, so a usage limit late costs the least.

**Auto or hands-on, around the clock (owner, 2026-11-08; P25).** win99 runs the queue 24/7; "night" in names and docs (`night.sh`, `/night-review`, this brief) means auto. A package is hands-on only when it needs the owner's input or a physical act (a decision, an eye on a look, a key, a tag, the phone); automated device lists stay auto, with the Tab One plugged in. **On Pro since Ultra ended (owner, 2026-11-17):** a twentieth of Ultra's usage, about 13 to 20 merges a week; one lane, started only when it has rows. How the lane runs on Pro (owner, 2026-11-17):
- Workers run on the model of their row; `.coord/model-cap` (A262) caps them to Sonnet while it exists (lifted 2026-11-20). `--audit-model auto` gives Opus to gorge packages and to diffs in the engine, input or units. Every package keeps its own audit.
- An Opus pass runs after every six packages (A260).
- No hourly monitor sessions, and no `/night-review` for now (rules 4a).

**The daily stop** (rules section 4a): usage limits are waited out (rule 7); the stop covers planned reboots and Windows updates; a lane lost to an unplanned reboot restarts at the next stop.

**Lanes** (decisions.md P17): night.sh can run lane A (ron's UI) and lane B (the release, then the engine) side by side, merged through one queue (A47b); how many run: "The queue" below. ron's packages run auto too: a package's "owner's eye" item joins the next milestone review ([release-0.1.0.md](../release-0.1.0.md), end). v0.1.0 (the APK and the website from one tag) waits for its bar in [release-0.1.0.md](../release-0.1.0.md) (owner, 2026-11-10).

**Before a release tag, not daily (P25):** the owner's hand check (MORNING.md, on the device of the last automatic run, about 10 minutes). The next session writes each failed step as a backlog bug line on phase-1 and logs one line in `.coord/log.md`: `- HH:MM morning <date>: clean` or `- HH:MM morning <date>: fails <ids>`.

**The weekly extreme night** (owner, 2026-10-29): paused until after the v0.1.0 tag (owner, 2026-11-20); then lane B runs G306–G308 and the fuzz G309 weekly in 10-minute slices (G138's file at d1278849: commands, triage), the Opus pass filing backlog lines.

**The night review** (owner, 2026-11-01; `/night-review`, `.claude/skills/night-review/`): none for now (above); its packages wait in its open note (`docs/research/night-review-<date>`, section 2), and section 0c takes them a few rows at a time.

**Why this order:** silent wrong numbers by reach first (owner, 2026-10-29).

### The day's packages (a device or an owner's act; the rest is in section 0c's tables)

Their rows and conditions are in section 0c's "Not queue rows" (A61, S33, A141 to A143, A76, A82, R292); each package file names its model, lane and size.

**Why these models:** Opus where a slip breaks entry, the unit chain or stored data for every later package, or gives a wrong number (P17: the engine, input and units); sandra and sofia run Opus; Sonnet elsewhere (an existing pattern, pinned by tests); the audit model follows P17.

## 0c. Night shifts: henri's plan (owner, 2026-10-14; queue rewritten 2026-10-27 after P23)
Start from the phase-1 worktree: `setsid nohup systemd-run --user --scope --unit=n62-lane-<A|B>-$(date +%H%M) -- scripts/night.sh [--lane A|B] [--until HH:MM] >> ../../../.tasks/night-<date>[-<lane>].out 2>&1 &` (`setsid`, as a closed terminal kills night.sh; its own scope, as an OOM kill in the starting pane stops that pane's whole scope, 2026-11-29; `ANDROID_SERIAL=<the night's device>` in front when the night has one; on Pro the one lane of "The queue" below). The owner stops a lane with `scripts/night.sh --stop A` (or `B`; `all` for a night without lanes): it logs `STOPPED night.sh (lane A): by the owner` and the lane ends after its running step. `scripts/night.sh` runs it (rules section 4): for every decision it starts a fresh henri (Sonnet, Read-only) who sees this section and the log's tail and replies with one `scripts/pipeline.sh` line; the script runs that line and asks again. **henri executes and decides nothing.** **Use the window** (owner, 2026-10-19): the queue runs until the usage limit or its end; what is not done stays in the queue for the next run (resumed from the log).

### Rules for a night shift (they replace rules section 4's day use)
1. **One pipeline run at a time** in a night without lanes; with the lanes (`night.sh --lane A|B`, A47c) one per lane, merged through one queue (A47b). night.sh refuses a second start of a lane, a lane while a night without lanes runs, and the reverse (`.coord/night-A.pid`, `night-B.pid`, `night-all.pid`); never a worker started any other way. A package is `scripts/pipeline.sh <agent> "<ID>" --model <model from the table> --audit-model auto` (`--audit-model opus` where the queue's model column says "audit Opus"): fresh worker, checks, at most two fix rounds, sofia's audit (P17: the pipeline raises gorge packages, Opus workers and engine, input or units diffs to Opus), merge. A review-only merge is `scripts/pipeline.sh <agent> "<ID>" --no-worker --audit-model auto` (A10): phase-1 merged into the branch, checks, audit, merge; a conflict or a FIX is a fix round for the package's agent. Its RESULT line in the log is the step's state.
2. **Devices:** a night without a device (`ANDROID_SERIAL` unset; owner, 2026-10-27) logs `DEVICE SKIPPED` after each pass and runs no annabell device step. Otherwise only the night's device, plugged in by the owner, and only for a queue step whose lane says "night (the night's device)" (annabell). The night's device is `$ANDROID_SERIAL`, set when `night.sh` starts: the Tab One (`HA24BZ2Y`), or the Fairphone 6 (`4d42e62f`) while APODroid's night has the Tab One (owner, 2026-10-21). APODroid's locks are not ours, so a night on the Fairphone never touches `HA24BZ2Y`; After each Opus pass night.sh itself runs `scripts/pipeline.sh device <n>` (henri is not asked; A41); the next Opus pass reads its `CORE DEVICE` line, and a `new` case is a FIX. The night's device stays unlocked: the owner unlocks it once at plug-in, and its saved settings (`.coord/devices/<serial>.orig`, `STAY_ON=7`) keep the screen on while charging (when it leaves the lanes: `tools/stay-awake.sh <serial> --restore-real` puts back `.orig.real`); never remove a PIN (banking keys; owner, 2026-10-22). Nobody else runs `adb` or `build.sh`. A missing or `unauthorized` tablet is not a failure: the worker says so in its report, the step stays unmerged and runs hands-on.
3. **henri decides nothing.** Anything this section does not settle: the pipeline logs it, and henri hands it to the next Opus pass (at once, if it blocks the queue). **Follow every Opus-pass recommendation as written.** Plan changes go to the owner through `docs/decisions.md` "Needs the user", written by the Opus pass.
4. **Workers tick their own backlog line** and file their "Needs the user" items on their branch (rules section 5); the audit sees them in the diff.
5. **Opus pass:** `scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" "<open questions or none>"` after every six finished packages (merged or left unmerged; fix packages from a pass count; in lanes each lane counts its own; `PASS_EVERY` in `night.sh`, A260), and the last pass at the end of the queue. Each FIX line of its reply runs as `scripts/pipeline.sh <agent> "<prompt>" --id <ID>f1 --branch <branch> --model <m> --audit-model auto`, then QUEUE is followed. A prompt never holds a backtick or a `$` (`night.sh` refuses them; two refusals in a row end the night). The last pass's FIX packages get only their audit, then the report: lane A's night.sh writes it after lane B's night.sh has ended (at most 5 h); lane B's night ends after its last pass. After each pass's device step night.sh also runs `scripts/pipeline.sh nightly <n>` (A273); the next pass reads its `NIGHTLY` lines: a new finding in the declared scope is a FIX or a backlog line, and the release bar's week counts nights whose lines show 0 new in scope.
6. **Log:** the pipeline writes one line per step in `.coord/log.md` (time from `date`, step, agent and model, outcome, commit); `night.sh` logs each henri reply. In lanes every line of a lane starts with `[A]` or `[B]` after its time; henri reads his lane's lines since its last Opus pass reply (80 to 400; `henri_input`, A260) and the other lane's finished steps since the night header. The log is the queue state: henri continues from the first step without its result line (`MERGED`, `NOT MERGED` or `SKIPPED`).
7. **Usage limit:** the pipeline exits 75 and `night.sh` waits 15 minutes and retries, with no end (A262; `N62_NIGHT_LIMIT_MAX=N` stops after N waits in a row). One command at a limit 4 times in a row while henri answered is logged `RESULT -: SKIPPED`: do not repeat it. No retry loops in agents. A usage limit in the two closing steps (rule 9) waits and retries that step.
8. **A step that ends without a RESULT line on stdout** (the pipeline died; A10 makes every exit print one): henri runs the same step once more; if the log then shows it twice without a RESULT, he skips it and goes on. **Worker gone without a report** (no commit): the pipeline logs `NOT MERGED (no commits)` and keeps the worktree; henri runs the same step once more (the pipeline resumes the branch). If that fails too, go on.
9. **The end:** after the last pass and its FIX packages, `scripts/pipeline.sh report` writes and commits the shift report; henri then answers `SHIFT DONE`. **On time (A17):** start `scripts/night.sh --until <HH:MM>` (`--dry-run` shows the plan); from that time, or at `--max-steps` minus 2, henri is asked only for the last Opus pass (or `NO PASS`: the answer when the lane finished no package since its last pass), then night.sh runs the report and stops. The pipeline merges only the commit its audit read and stops with `NOT MERGED (the branch is not the audited HEAD)` otherwise.
10. **"Lane: day" (owner, 2026-10-29):** a package whose lane says day runs in the lanes too, unless it needs a device the lane was not given or an owner's act (a key, a tag, the phone); its "owner's eye" item joins the next milestone review (section 0).
11. **Selftest:** a selftest step is `scripts/pipeline.sh selftest` (from A47a); its line `selftest: PASSED` finishes it; `selftest: FAILED` ends the night: henri answers `SHIFT DONE`, and the owner reads the log.
12. **No lanes after a failed selftest:** the owner starts `scripts/night.sh` without `--lane`, and henri runs lane B's rows, then lane A's, as one queue.

### The lanes on the Tab One (owner, 2026-11-07)
`ANDROID_SERIAL=HA24BZ2Y`, from the phase-1 worktree. The Tab One stays plugged in and unlocked (`tools/stay-awake.sh HA24BZ2Y --restore`, STAY_ON=7). CORE DEVICE after each pass. A new Giac patch takes the next free number after phase-1 is merged into its branch; a clash is a fix round. In "After", "–" is merged; a step whose "After" is not merged is refused by the pipeline (`RESULT #<n> <ID>: WAITS for <ids>`, exit 2, no worker; A127): henri takes the next row and comes back once the After has merged, and a second WAITS of one command with no MERGED since is SKIPPED. Follow each Opus pass as written (rule 3).

### The queue (two lanes from 2026-11-22; owner, 2026-11-17 and 2026-11-22)
Two lanes on the Tab One (owner, 2026-11-22: usage has room): `ANDROID_SERIAL=HA24BZ2Y scripts/night.sh --lane A` and `--lane B`, from the phase-1 worktree; lane A runs ron's UI rows, lane B gorge's maths fixes, wrong answers first; an After may name the other lane's row. The order is [release-0.1.0.md](../release-0.1.0.md)'s freeze row: before the tag only what the layout lock pins. The tag has no date (owner, 2026-11-21): it follows the last UI row and S57. On Max (owner, 2026-11-21) each row runs on the model its row names; `.coord/model-cap` holding `sonnet` caps every worker and pass to Sonnet again (A262); `--audit-model auto` as always.

### Lane A queue (ron's UI before the tag; owner, 2026-11-17 and 2026-11-21)
**Released before the tag (owner, 2026-11-21: all UI work first, no time pressure; ron rows on Sonnet to Wed 12-02 07:00 for usage, owner 2026-11-27):** henri takes this table's rows in order; **entry first (owner, 2026-11-30, 2026-12-02; the plan: [docs/entry-sweep.md](../entry-sweep.md)): E0a (what lets E1 merge, passes 276, 277), then E1, E1b and E2 to E5 run before every other row; an entry-sweep failure of kind d (a silent wrong answer) goes in as a FIX ahead of the rest**; a row with an owner condition in its text or After column waits for it. S57 now follows R849 (in lane B since 2026-12-02). The rest of the freeze row's list and the lanes' other rows still open at the stop (R585, R576, R315, R339, R338, R340, R316, R890, R317, R267, R268, G372 to G374, R363 to R366, G617, G387, A73f2, A161, A162) wait in their package files.

| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| E0a | A285 phase-1's A136 shell check green again (the GOLDEN_RE line of R953's f27ddeac, cherry-picked byte for byte) and the golden check compares GOLDEN_RE with the closure (pass 276) | gorge, Sonnet | `p1/gorge-goldenre` | – |
| E1 | [R953](packages/R953.md) entry sweep 1: a review-only merge (`--no-worker`) of the kept branch at f27ddeac (passes 275, 276: code and audit done; run 1832 went red only on A136, a phase-1 fault A285 fixes with the same line, so the merge of phase-1 drops it from the diff) | ron, Opus | `p1/ron-entrysweep` | A285 |
| E1b | [R899](packages/R899.md) a typing error keeps the line (owner's G2 check, 2026-12-02: `2+` Enter gives a syntax error and keeps the line; after E1, as it changes the sweep's s2) | ron, Sonnet | `p1/ron-keepline` | R953 |
| E2 | [R954](packages/R954.md) entry sweep 2: the line shows what is computed; pick and Paste | ron, Opus | `p1/ron-entryvalue` | R953 |
| E3 | [R955](packages/R955.md) entry sweep 3: caret and selection, every entry line, the decimal comma, taps | ron, Opus | `p1/ron-entrycaret` | R954 |
| E4 | [R957](packages/R957.md) ⌫ after a power key the G2 way, one character at a time (owner, 2026-12-02) | ron, Opus | `p1/ron-bkspg2` | R955 |
| E5 | [R958](packages/R958.md) the structural ⌫ bugs F502, F503, F506–F511 | ron, Opus | `p1/ron-bkspstruct` | R957 |
| N1 | [R339](packages/R339.md) a kept line is on the field before … | ron, Opus | `p1/ron-keptfirst` | – |
| N2 | [R363](packages/R363.md) the start's sync never silently … | ron, Opus | `p1/ron-syncdescends` | – |
| N3 | [R364](packages/R364.md) the sync writes what the chosen … | ron, Opus | `p1/ron-syncfolderfiles` | R363 |
| N4 | [R518](packages/R518.md) what the entry assumes about … | ron, Opus | `p1/ron-mlcontract` | – |
| N5 | [R315](packages/R315.md) the unit view reads a stored name … | ron, Opus | `p1/ron-nameslot` | – |
| N6 | [R316](packages/R316.md) split `app/src/input/parse.ts` under … | ron, Opus | `p1/ron-splitparse` | – |
| N7 | [R317](packages/R317.md) split `app/src/App.svelte` under 800 … | ron, Opus | `p1/ron-splitapp` | – |
| N8 | [R330](packages/R330.md) Shift + 7 opens the list sheet | ron, Opus | `p1/ron-listsheet` | – |
| N9 | [R923](packages/R923.md) the unit view's keys as a pure table … | ron, Opus | `p1/ron-unitkeytable` | – |
| N10 | [R367](packages/R367.md) a Solve known takes an expression, … | ron, Opus | `p1/ron-solveknowns` | – |

### Lane B queue (owner, 2026-11-22: gorge's maths fixes, wrong answers first; then G797–G800, the tag's bar)

Wave 1 (owner, 2026-12-02: full steam to Sun 12-20, all on phase-1): a package's "after the tag" start no longer holds; its other conditions do. Lane A runs N1 to N10 after E5.

ron's non-entry rows 916c to 885b moved here from lane A (owner, 2026-12-02), so lane A runs only the entry rows; they run after B31, in this order.

| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| B30a | A284 a new test module only its own specs import does not cost other specs their flake rerun (pass 275) | gorge, Sonnet | `p1/gorge-flakeimports` | – |
| B31 | G819 simplify takes a root of π for π: a review-only merge (`--no-worker`) of the kept branch at 7f05cd32 (pass 274: patch 0078 and its rows right; the audits' one finding, the backlog's Giac line, pass 274 wrote) | gorge, Opus | `p1/gorge-simplifyrootpi` | – |
| 916c | R877 setting rows 2: a review-only merge (`--no-worker`) of the kept branch at 802d3dca (pass 271: R877f2's reds were the matrixsize and persist R302 flakes; a red again goes to the owner) | ron, Sonnet | `p1/ron-switchrows` | R876 |
| 916d | [R878](packages/R878.md) setting rows 3: an opening row ends in › | ron, Sonnet | `p1/ron-openmark` | R877 |
| B32 | [A286](packages/A286.md) a third lane C (owner, 2026-12-02: full steam to Sun 12-20); after its merge the coordinator restarts the lanes | gorge, Sonnet | `p1/gorge-lanec` | – |
| 926a | [R910](packages/R910.md) theme floors: built at 28c85592 (run 1811, checks and audit passed); on the owner's yes (backlog Needs the user 20) a review-only merge (`--no-worker`); then a pass writes theme-gen.ts's split (866 lines) | ron, Sonnet | `p1/ron-themefloors` | the owner's yes |
| 926b | [R911](packages/R911.md) HC never lowers contrast | ron, Sonnet | `p1/ron-hcfloor` | R910 |
| 929 | [R847](packages/R847.md) Find for a user-key slot (Y1) | ron, Sonnet | `p1/ron-slotfind` | R811, R821 |
| 930 | [R848](packages/R848.md) an empty user key opens its slot sheet (Y1) | ron, Sonnet | `p1/ron-keysheet` | R705, R811, R821, R847 |
| 931 | [R849](packages/R849.md) Settings › Your keys in one window (owner, 2026-11-22) | ron, Sonnet | `p1/ron-yourkeyswindow` | R848 |
| 885b | [S57](packages/S57.md) everyday-maths hunt on the new layout (rows R760–R769, G760–G769) | sandra, Opus | `p1/sandra-hunt-maths` | R849, R843 |
| B33 | [G556](packages/G556.md) σ and its shares are simplified … | gorge, Opus | `p1/gorge-sigmaexact` | – |
| B34 | [G558](packages/G558.md) the unit view's "value ± σ" line … | gorge, Sonnet | `p1/gorge-shownvalue` | G556 |
| B35 | [G560](packages/G560.md) a result that is Giac's algebraic … | gorge, Opus | `p1/gorge-algnumread` | – |
| B36 | [G600](packages/G600.md) Solve's polynomial roots find a … | gorge, Opus | `p1/gorge-polyrepeated` | – |
| B37 | [G608](packages/G608.md) Solve's polynomial roots polish with … | gorge, Opus | `p1/gorge-polyconstcoef` | G600 |
| B38 | [G602](packages/G602.md) Solve counts x's own rounding as … | gorge, Opus | `p1/gorge-xnoise` | – |
| B39 | [G613](packages/G613.md) an integral Giac leaves after a 1/x … | gorge, Opus | `p1/gorge-mobiusrest` | – |
| B40 | [G614](packages/G614.md) a sum's index keeps no assumption … | gorge, Opus | `p1/gorge-sumassume` | – |
| B41 | [G615](packages/G615.md) the divergence check of an integral … | gorge, Sonnet | `p1/gorge-checkbound` | – |
| B42 | [G616](packages/G616.md) a value built from Giac's rootof is … | gorge, Opus | `p1/gorge-rootofcap` | – |
| B43 | [G619](packages/G619.md) Giac's sum of a rational function: … | gorge, Opus | `p1/gorge-sumabps` | – |
| B44 | [G601](packages/G601.md) Plot's Extremum names an inflection … | gorge, Sonnet | `p1/gorge-extremumkind` | – |
| B45 | [G606](packages/G606.md) Plot's Extremum and Intersection show … | gorge, Opus | `p1/gorge-analysiszero` | G601 |
| B46 | [G604](packages/G604.md) Plot's Area does not call two missed … | gorge, Opus | `p1/gorge-areacheck` | – |
| B47 | [G605](packages/G605.md) a computed number enters Giac by its … | gorge, Opus | `p1/gorge-noexactsnap` | – |
| B48 | [G387](packages/G387.md) the formula result: letters with … | gorge, Opus | `p1/gorge-formularesult` | – |
| B49 | [G578](packages/G578.md) Find knows nPr by its plain names, as … | gorge, Sonnet | `p1/gorge-findperm` | – |
| B50 | [G510](packages/G510.md) Find's pending query rows for `dot … | gorge, Sonnet | `p1/gorge-pendingqueries` | – |
| B51 | [G372](packages/G372.md) split `app/src/engine/homeEval.ts` … | gorge, Opus | `p1/gorge-splithomeeval` | – |
| B52 | [G373](packages/G373.md) split `engine/giac/wasm/api.cc` under … | gorge, Opus | `p1/gorge-splitapi` | – |
| B53 | [G374](packages/G374.md) split `tools/giac-regress/export.mjs` … | gorge, Opus | `p1/gorge-splitexport` | – |
| B54 | [G555](packages/G555.md) a list or matrix divided by a matrix … | gorge, Opus | `p1/gorge-matdiv` | – |
| B55 | [G577](packages/G577.md) 20 °C + 5 K gives 25 °C (and the … | gorge, Opus | `p1/gorge-tempplusdiff` | – |
| B56 | [G624](packages/G624.md) a CAS answer that holds Giac's rootof … | gorge, Sonnet | `p1/gorge-rootofdecimal` | – |
| B57 | [A161](packages/A161.md) `size-check.ts` keeps the rule and … | annabell, Sonnet | `p1/annabell-pinlog` | – |
| B58 | [A162](packages/A162.md) `build-wasm.sh` names a stock MPFI … | annabell, Sonnet | `p1/annabell-stockvariant` | – |
| B59 | [A209](packages/A209.md) the core list passes in Firefox, its … | annabell, Sonnet | `p1/annabell-corefirefox` | – |

### Lane C queue (owner, 2026-12-02: a third lane from A286; ron's rows beside lane A's entry rows)

Wave 1 (owner, 2026-12-02: full steam to Sun 12-20, all on phase-1): a package's "after the tag" start no longer holds; its other conditions do.

| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| C1 | [R366](packages/R366.md) a unit row pasted into an app's line … | ron, Sonnet | `p1/ron-apppaste` | – |
| C2 | [R550](packages/R550.md) ▶ into π, i, e or ∞ is refused by the … | ron, Sonnet | `p1/ron-storeconst` | – |
| C3 | [R580](packages/R580.md) CAS draws a series' remainder as … | ron, Sonnet | `p1/ron-bigo` | – |
| C4 | [R583](packages/R583.md) a unit is drawn as its symbol (ton, … | ron, Sonnet | `p1/ron-unitsymbols` | – |
| C5 | [R584](packages/R584.md) Share session, CSV and the work … | ron, Sonnet | `p1/ron-sharesqrt` | – |
| C6 | [R707](packages/R707.md) the status line names the unit view … | ron, Sonnet | `p1/ron-unitplace` | – |
| C7 | [R708](packages/R708.md) the status line's and the sheet … | ron, Sonnet | `p1/ron-touchboxes` | – |
| C8 | [R512](packages/R512.md) a dead hardware key in the unit view … | ron, Sonnet | `p1/ron-unitdeadcount` | – |
| C9 | [R514](packages/R514.md) the results mode's counter chunk is … | ron, Sonnet | `p1/ron-useslazy` | – |
| C10 | [R501](packages/R501.md) the start chunk's cut 3: Android … | ron, Sonnet | `p1/ron-startcut3` | – |
| C11 | [R338](packages/R338.md) a stored history's first rows render … | ron, Sonnet | `p1/ron-firstrenders` | – |
| C12 | [R340](packages/R340.md) a dead key says so to a screen reader | ron, Sonnet | `p1/ron-deadaria` | – |
| C13 | [R371](packages/R371.md) Plot ☰ › Window: type the x and y … | ron, Sonnet | `p1/ron-plotwindow` | – |
| C14 | [R505](packages/R505.md) Copy of the uncertainty sheet, as … | ron, Sonnet | `p1/ron-unccopy` | – |
| C15 | [R552](packages/R552.md) a row whose word op ran in another … | ron, Sonnet | `p1/ron-wordtag` | – |
| C16 | [R576](packages/R576.md) Shift + Enter (≈) after a typed line … | ron, Sonnet | `p1/ron-approxline` | – |
| C17 | [R578](packages/R578.md) Home draws a matrix result as a grid, … | ron, Sonnet | `p1/ron-homematrixgrid` | – |
| C18 | [R581](packages/R581.md) Paste reads a grouped number from … | ron, Sonnet | `p1/ron-pastegroups` | – |
| C19 | [A241](packages/A241.md) count the likely mis-taps, so R15b's … | ron, Sonnet | `p1/ron-mistaps` | – |

**Not queue rows** (henri never starts them; a session moves a row in when its condition is met). `../n62-next` ran G389 to R351 and R367 to G407; it merges back after the tag, with `--sync` (A256; its keep-next.sh sync call takes the word after `--no-worker` before it runs again). [A271](packages/A271.md) (pass 240; branch `p1/annabell-backtwice` kept, code done): its device check on the night's device or by day, the Tab One or the Fairphone, whichever is plugged in first; the rerun drops its "Needs the user" line and its report gives the docs/05 text. [R701](packages/R701.md) (pass 252; branch `p1/annabell-folderproxy` kept at 16131af0, code and vitest done): its `folder.rec.ts` device step the same way, by day with A266f1 (backlog "Needs the user" 10). Waiting for the owner: A266f1 (a device; backlog "Needs the user" 10), R225 (the iPhone check), R223 (the measurements), A61 (the Fairphone), A82 (the release candidate on the Fairphone); after the tag S90 and S95 (after A230), then A231, then A240 (after R700, R701, R709). By day A91, then G406 (no lane running); R292 on the release candidate. With no lane running (a stop the owner calls): S33. After the tag (0.2; owner, 2026-11-16), formula then units, in this order: G389, G391, R347, then the name rule (owner, 2026-11-16; R354's file): R354, R355, G393, G394, G395, R356, R357, R358; then R346, G388, R348, R351. After the tag: R882 (hints; then R706 onto it); [R949](packages/R949.md) (plot through a complex value; nightly 259); R923 (after R808, R896). When Parisse publishes a numbered giac_2.1.0-<n> (a session checks his Debian folder): G788, the re-pin. After the tag: R254 then R343 (RPN's keys and stack view; owner, 2026-11-16), A76, A133 to A135, A141 to A143, A154 to A156. After the tag, the night review of 2026-11-16's R367 to R373 and G407 (n62-next; each file's After).

### The commands henri replies with (one per decision; `scripts/night.sh` runs it)
- `scripts/pipeline.sh <agent> "<ID>" --model <sonnet|opus|fable> --audit-model auto` (the row's model; a Fable row adds `--audit-model opus`): the next queue step not done (the queue's skip rule above); `--audit-model opus` where its row says "audit Opus".
- `scripts/pipeline.sh <agent> "<ID>" --no-worker --audit-model auto`: a review-only merge of a finished branch.
- `scripts/pipeline.sh <agent> "<FIX prompt, verbatim>" --id <IDf1> --branch <branch> --model <m> --audit-model auto`: a FIX line of the last Opus pass, one per call, in order. No backtick and no `$` anywhere in the line.
- `scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" "<open questions or none>"`.
- `scripts/pipeline.sh selftest`: a selftest step (rule 11): the shell tests (`SELFTESTS` in `scripts/pipeline-lib.sh`); stdout `RESULT selftest: PASSED` or `RESULT selftest: FAILED (<test>: <first failing line>)`; options after it are ignored.
- `scripts/pipeline.sh report`, then `SHIFT DONE`.

### Opus pass (instructions for the Opus agent)
You are the shift's quality gate and its decision-maker; henri executes your reply literally. Work in your own worktree on `p1/pass-<n>`, made from `phase-1` (the pipeline names it); switch no branch; no code changes.
1. For each package: its package file (`git show <merge>^1:docs/shifts/packages/<ID>.md`: the merge deleted it, A75; the branch tip's parent if unmerged), its report (`git log -1 <merge>^2`, or the branch tip if unmerged), its diff (`git diff <merge>^1 <merge>`), and the audit's verdict from `.coord/log.md`.
2. Run once on `phase-1` (from `app/`, with absolute `GIAC_OUT`, `N62_DL_DIR` and `N62_QALC_DL_DIR`): typecheck, `npm run index` then `FIND_INDEX=required npm test`, e2e (its `CORE` line: the core list, R74), and the golden gate when engine or parser code changed. Take `tools/devlock.sh acquire host-cpu opus 1800` around them.
3. Check what an audit tends to miss: wrong or invented expected values (sources), a missing round trip, silent wrong numbers or marks (principle 3), scope, keys that moved, tests that pass for the wrong reason. An engine package gives its Giac calls per Enter before and after (`tools/probes/engine-calls.ts`). **The net (P23):** a core case that fails and is not `known:` is a FIX now; a device run since the last pass (night.sh's `CORE DEVICE` line, A33, A41) with a new failing case is a FIX or, past a day of work, a backlog bug line; a package that adds a feature its file does not name is a fix-or-revert. **Start chunk room (owner, 2026-11-24):** when the newest merged run's size log (`Start chunk` line) leaves under 0.3 kB to the 63 kB budget and no cut row is queued, write a cut package in R930's form (≥ 1 kB, ron, Opus; next free R id) and put its row at the top of lane A.
4. Decide each "Needs a decision" item of these packages and each open question from the log: a default within the plan goes into `docs/decisions.md` (rules section 9); a plan change goes under "Needs the user" with your recommendation in one sentence. Apply the "For shared files" text of the packages' reports. A report's proposed backlog lines and its "Needs a decision" items go where they belong in this pass, or in NOTES with where they went; a full doc is no reason to drop one: make room, or name the newest review note. **decisions.md room (owner, 2026-11-26):** while it is over 39 kB, move settled entries older than two weeks to `docs/archive/decisions-<yyyy-mm>.md` (the entry's month), keeping in decisions.md every rule still in force. Delete each merged package's row from section 0's table or 0c's queue (the run deleted its file with the merge, A75; a merged FIX package's file, and any `scripts/gc.sh` lists, the pass deletes), and run `node tools/docs-check.mjs`. Commit them on your branch with `git commit -s` and the Opus trailer and leave nothing uncommitted; after your reply the pipeline takes `integ`, merges `phase-1` into your branch, runs the docs check and merges it into `phase-1` (A85), so your FIX and QUEUE lines apply to `phase-1` after that merge; take no lock yourself. After a flake census (`FLAKES <n>` line in the log, file `.tasks/flakes-<date>.md`): write one backlog line per flaky test, named by file and title, and add a wall-clock test to `isTiming` in `app/scripts/pipeline-logs.ts`, the tests the pipeline reruns once (A25). A test with 3 or more `FLAKE` lines in the log since the last census (e2e reruns that passed, A129) gets a backlog line, named by spec and title.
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
- **For shared files:** the files your package's Docs step names are changed on your branch (A275f1); exact text for any other: the backlog, decisions, THIRD_PARTY.md, docs/04, this brief. A Docs-step file at its budget: `Docs not changed: <path>: at its budget`, and its text here. Never cut text you did not write to fit a docs budget: if a file is full, say so here and the Opus pass makes room.
- **Needs a decision:** anything left open.
- **Not done:** what's missing.

Then reply as the pipeline's prompt asks (at most five lines). Nobody is waiting for messages.

## 8. Definition of done
- **Each branch:** typecheck 0; `npm run index` (with `N62_DL_DIR` and `N62_QALC_DL_DIR` pointing at the main checkout's caches, as the pipeline sets them), then `FIND_INDEX=required npm test`, all pass (the Find query test fails rather than skips without the full index); e2e all pass, the core list included: every active case passes except its `known:` ones (the known-flaky `solve.spec.ts` persistence test and the Find 16 ms timing test may be re-run once); the golden gate when engine or parser code changed; by hand, `npm run gate` (from `app/`; `-- --quick` while working) runs all of these, the size test and a docs-size report in one command; SPDX headers; `git commit -s` with the trailer of the model that ran; the report commit; the start chunk size reported for UI packages; every "Done when" line of the block met or listed under "Not done".
- **Source size** (owner, 2026-10-20; `tools/docs-check.mjs` checks it, A22): no file grows past its line in `tools/line-baseline.yaml` and no new source file passes 800 lines, unless the same diff raises the line with a reason (the `calls-baseline.yaml` rule); a split lowers the line. A file past 800 lines gets its split package the same week, and an Opus pass lowers a line its file fell below (owner, 2026-11-14).
- **The net (P23):** a merge that turns a core case red is a bug the next Opus pass sends back as a FIX (section 0c, Opus pass step 3).

## 8a. Review and merge
Every review and merge is a pipeline run (rules section 4; CLAUDE.md): the audit by sofia on `git diff -U5 phase-1...<branch>` plus the block's "Done when" lines, then `git merge --no-ff --signoff` into `phase-1`. A finished branch from before the pipeline is merged with `scripts/pipeline.sh <agent> "<ID>" --no-worker` (A10). The Opus pass (section 0c) applies the reports' shared-file text, deletes merged packages' rows (the pipeline deletes their files with the merge, A75), and files proposals under "Needs the user". A package whose bug an earlier merge already fixed (G125) writes that its new tests `fail on the stock build`: red-first then runs its new golden cases, and the vitest files that read `GIAC_OUT`, on phase-1's code with the stock engine (built once by the pipeline), and the branch merges review-only (A71). Never push.
