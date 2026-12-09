<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Device and coordination tools

Run from the repo root. Shared state (locks, run logs) lives in the **main checkout's** `.coord/`, which is gitignored: `devlock.sh` finds it with `git rev-parse --git-common-dir`, so a lock taken in a git worktree is the shared one. `N62_COORD` overrides it. `tools/devlock.test.sh` checks this (acquire in a worktree, see it from the main checkout). A lock records its holder's pid and host only when the caller opts in with `N62_LOCK_PID=<its long-lived pid>` (`build.sh`, `pipeline.sh`, `build-wasm-release.sh` and `release-gate.sh` export `$$`; an agent's or a hand-held lock records none); such a lock also records the holder's start time (`/proc/<pid>/stat` field 22) and the boot id (A64); `acquire` breaks a lock of this host whose holder is gone: its pid is gone, the pid now has another start time, or the lock is from an earlier boot (`broke stale lock <name> (pid <n> gone)`, `(pid <n> reused: start time differs)`, `(pid <n> of an earlier boot)`; a lock taken before A64 is judged by its pid alone); a lock without a pid only `break` does, and `status` shows the pid. Waiters take the lock in arrival order (A257): a waiter's marker `.waiting-<res>.<pid>` holds its arrival time and its pid's start time, it tries `mkdir` only when no live marker of the resource is older (a marker of the old format, empty, is ordered by its file's mtime; equal times: the lower pid), a marker whose pid is gone or reused is removed by any waiter, and a try without a wait (`acquire … 0`) takes only a lock nobody waits for; `N62_LOCK_POLL` (5 s) is the poll. Take the device lock before touching a device, and the `host-cpu` lock before a heavy build. `pipeline.sh` runs every check, agent and build in a session of its own (A54) and kills it before it drops integ, nodemods or host-cpu; the device step holds host-cpu around `tools/device-build.sh` and runs it with `NO_LOCK=1`. `build.sh` takes `host-cpu` itself: if you already hold it, run it with `NO_LOCK=1`, or its engine and Gradle steps wait for your own lock forever. How the pipeline sets up `node_modules`: rules section 5.

```bash
tools/stay-awake.sh <serial>            # keep a device awake, record SoC/RAM/WebView; --restore undoes it
tools/stay-awake.sh <serial> --restore   # puts back what .coord/devices/<serial>.orig holds: on the night devices that is STAY_ON=7 (the night setting); the device's real setting (STAY_ON=0) is kept in <serial>.orig.real
tools/stay-awake.sh <serial> --restore-real   # when the device leaves the lanes: puts back <serial>.orig.real (the real setting) and leaves .orig (STAY_ON=7) alone
tools/devlock.sh acquire <serial|host-cpu|integ|nodemods|pass> <owner> [wait_s]   # release / status / break; integ = the phase-1 worktree
tools/ntfy.sh <decide|approve|stopped|done|info> "<title>" "<message>"   # ping the owner's phone; when: .claude/agents/coord.md "Calling the owner"

tools/device-build.sh [--measure] [--install] [--engine-dir DIR] # build our APK (wraps ./build.sh), prints its path; --measure skips the size check
tools/core-device.sh --checks [--only A66]                        # A202: run dash and key click readings (test-device/checks.device.spec.ts); build with --test --measure; sets and restores sound_effects_enabled
tools/device-build.sh --test --install                             # the test build: WebView debugging on (never release), installed on $ANDROID_SERIAL
tools/core-device.sh [--only c05,c07]                             # the core list on the device's WebView over adb (A32): lock, stay-awake, pm clear per case; CORE DEVICE line, .coord/device-runs.jsonl
tools/uiwalk-device.sh [--profile phone|tablet] [--roots a,b] [--dry-run]   # A240: the UI walk as a device test: every edge of tests/ui-walk/ui-map.json replayed on $ANDROID_SERIAL's WebView (needs device-build.sh --test --install). Holds the device lock and keeps it awake as core-device.sh does; runs the walker's self-test (app/test-device/uiwalk.selftest.ts: three edges pass, one with a wrong `to` fails) first, then the walk; prints `UIWALK <profile> <as mapped>/<edges>, back <bad>, names <bad>, targets <new>`, adds the run to .coord/uiwalk-<date>.json, keeps a failed edge's screenshot in .coord/uiwalk-fails-<date>/; exit 1 on any difference from the map. `--list-roots` prints the map's roots: the weekly extreme night runs one root per 10-minute slice. Test: tools/uiwalk-device.test.sh (in SELFTESTS)
ANDROID_SERIAL=<s> tools/update-device.sh <old.apk> <new.apk> [shots]   # A43: the old build, today's APK installed over it (adb install -r), each item checked (update-device.ts does the checks); old APK: ef857a6 built with build.sh --engine-dir D --no-units and webContentsDebuggingEnabled true in its capacitor.config.ts; new: device-build.sh --test
tools/device_run.py status                                        # battery, temperature, WebView, app version
tools/device_run.py start --mode first|cold|warm --runs 7         # launch timings from logcat marks (waits for engine-ready)
tools/device_run.py bench --runs 5                                 # the benchmark cases of tests/golden/bench.yaml on the device
tools/device_run.py page PATH [--wait MARK]                       # a measurement page; its results go to .coord/device-runs.jsonl
tools/runs_summary.py                                             # medians from .coord/device-runs.jsonl
tools/check-version.sh [vX.Y.Z]                                   # app/package.json, build.gradle and the F-Droid recipe agree (and equal the tag); test: check-version.test.sh, run by `npm run gate` (A48)
tools/manifest-backup.test.sh                                     # A23, in SELFTESTS (A55): the manifest keeps android:allowBackup="false" and no backup rules (decisions S8)
tools/folder-names.test.sh                                        # A65: FolderNames.java (the sync folder's name rule) against tests/fixtures/folder-names.json, the list folder.test.ts checks folder.ts with; run by app/scripts/folder-names.test.ts (Vitest); needs a JDK
(cd app && npx playwright test -c playwright.folder.config.ts)   # A65, A100, A137, A101, R701: the sync folder on the device's test build (Choose folder by touch and Write now through the app, pick, write, append "wa", tail by seek and by stream (noSeek seam), appendChecked over a torn line, restart, read, list, outside change; a write replaced whole under failAfter/stallAfter/stallAt seams and kills), under the device lock; annabell
tools/release-gate.test.sh                                        # A42, in SELFTESTS (A55): release-gate.sh --dry-run lists its stages on _out/release
tools/release-guard.test.sh                                       # A7, in SELFTESTS (A75): build.sh --release refuses before any step; release-verify.sh takes only the pinned certificate
node app/scripts/pipeline-stats.ts [--from N] [--to N] [--band SIZE] [--log PATH]   # A132: the pipeline's rates from .coord/log.md (read-only): not merged, first-pass, fix rounds, audit FIX, failures per check per band, agent and model, and the lock waits per lane, and (A259) the tokens and cost per agent, model and lane, total and per merged package, with henri's lane totals; test: app/scripts/pipeline-stats.test.ts
```

They use `$ANDROID_SERIAL`: `core-device.sh` requires it, the Python tools default to the Tab One. `shots.py` (usage in its header) cold-starts a page N times and keeps a screenshot of each.

**On win99 (WSL2, A87):** the tablet stays on Windows and WSL reaches its adb server through `n62-adb-bridge.service` (127.0.0.1:5037): never start an adb server in WSL, and if the bridge is not `active`, fix that before `adb`. Before any gate or golden run `sysctl -n vm.overcommit_memory` must print 0 (at 1, one sweep run killed every WSL session); after a Windows reboot wait 3 min and check it: Docker Desktop sets it to 1 about 30 s in, and `n62-overcommit.timer` puts it back to 0 every 60 s. No release build there: the release engine is reproducible per machine only. The full gate takes about 11 min at 32 threads.

Kept though no script calls them:
- `update-device.sh` and `update-device.ts`: A76 points the update check at the release APKs. The fixture `tests/fixtures/update-from-ef857a6.json` was made once by `tools/make-update-snapshot.mjs` at `89859bd1`.
- `shots.py`: for a page whose numbers only show on screen (the screenshots of a cold start).
- The WebView golden run (A20), run once per Giac bump (`engine/giac/README.md`, "Bumping Giac"): a measure build opened with `?bench=golden` (`app/src/goldenBench.ts`, `golden.worker.ts`), its log compared with `app/scripts/golden-dump.ts` by `golden-compare.ts`.
`jq` (on the host) is needed by the pipeline (A259; `pipeline.sh` run, pass and report and a real `night.sh` stop at once with "jq is not installed" without it): every `claude -p` runs with `--output-format json`, `jq -r .result` writes the reply file (the JSON stays beside it, `<reply>.json`) and the counts go to one `tokens` line per run, pass, report and lane in `.coord/log.md`; a reply that is not JSON is kept as text and logged `tokens: unknown`.
Night-shift coordinators (docs/shifts/rules.md section 4). Run them from the phase-1 worktree (`cd .claude/worktrees/phase-1`): the main checkout may be on another branch, without `scripts/`.
```bash
scripts/night.sh --until 07:30   # start it as brief section 0c says (phase-1 worktree, ANDROID_SERIAL, setsid); the night shift: a fresh Read-only henri per decision, scripts/pipeline.sh per package (docs/shifts/rules.md section 4)
                                 # from --until (or at --max-steps minus 2) only the last Opus pass and the report run, then it stops
scripts/night.sh --until 07:30 --dry-run   # prints each step's kind on a simulated clock and the two closing steps; starts nothing
```

Desktop probes (no device): `tools/probes/` checks what the engine, the parser and the qalc and Find data do today; see its README.

Trust facts (no device; from `app/`): `npm run trust:check` compares README.md's "Why trust it" and `tests/golden/README.md`'s counts with the files; `npm run trust:refresh` runs `oracle.py --counts` and rewrites both (A93; A91 runs it at the tag). `TRUST_SKIP_ORACLE=1` skips the Python step; `ORACLE_PYTHON` picks the interpreter.

Docs check (no device): `node tools/docs-check.mjs` checks every Markdown link and the docs' size budgets; `npm run gate` runs it (S7). `docs-check.test.mjs` tests it on fixture repos (the pipeline's `docs` check runs both). `line-baseline.yaml` lists the source files over 800 lines at their allowed size (A22; the docs check reads it).

Build-time tools (no device):
- `find-index/`: `generate.mjs` builds the Find index from the pinned tarballs and `find/factors.yaml` (`npm run index`); `units-items.mjs`, `basis.mjs` and `state.mjs` are its parts; `refresh-factors.mjs` (developers, a qalc dev build) recomputes `find/factors.yaml` and prints the difference (P22).
- `giac-regress/`: our golden cases as Giac regression files (G89): `export.mjs` writes `n62-check.cas`, `n62-known.cas` and `n62-patched.cas`; `run.mjs` runs them on a build (the golden gate's flags stage, G108).
- `third-party/parse.mts`: `THIRD_PARTY.md`'s tables as data for the About screen (R87; `app/vite-plugin-about.ts`).
- `library.ts`: the laptop's library check, the app's own check and import on the engine in Node (`node tools/library.ts check <file>`); kept for whoever writes a library file by hand or with an AI (G164's sample).

Release (A7): `release-guard.sh` is what `./build.sh --release` checks before any step (keys, keystore, alias, version files); `release-verify.sh <apk>` checks the signed APK's certificate against `android/release-cert.sha256`; `release-guard.test.sh` tests both without Gradle or an engine (in SELFTESTS, A75).

Release gate (A42): `tools/release-gate.sh` runs the golden gate, the canaries and the core list on `_out/release` (the engine the APK carries), rebuilding it first unless its `.release-key` stamp matches; one line per stage, last line `RELEASE GATE PASSED` or `RELEASE GATE FAILED: <stages>`. Test: `tools/release-gate.test.sh` (A55: run by `pipeline.sh selftest` and the `shell` check with the others, as is `tools/manifest-backup.test.sh`, A23's guard that `android:allowBackup="false"` stays in the manifest, decisions S8). Needs `npm run index` done in the checkout; run it when the host is quiet (under load, `invariants` and core c46/c47 time out).
