<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Task benchmark (EN0)

How "efficient" is tested: **key presses per task**, not latency. `tasks.yaml` holds the ten tasks the owner accepted on 2026-10-12 (docs/03 section 6) and the five UI tasks of docs/05 (`u01`–`u05`). `app/test/tasks.spec.ts` replays them in Playwright on the real engine (`npm run test:tasks`, also part of `npm run test:e2e`) and prints one table: baseline, target and budget presses per task.

## Counting rule (docs/04 section 5.2)
Every press counts 1: Shift and Alpha, Enter, a letter typed in Find. A held ⌫ that auto-repeats counts 1, a hold-and-drag cursor gesture counts 1, a tap on the screen (history row, Find result, chip, menu item, prefix chip) counts 1. Nothing is free. A sequence is a list of steps: a key id of `spec/keyboard.yaml` (or a status-line control, `@place`, `@symb`, `@num`, `@menu`), `{tap: <target>}`, `{hold: <key>}`, `{drag: <gesture>}` or a flick `{up: <key>}` / `{down: <key>}`.

## What the harness checks
- **Active** task: replays `keys`, expects `expect.text` as the Home result, fails when the count is over `budget`.
- **Pending** task: replays `baseline` (today's best sequence found by a short search, not a proof), expects its `text`, which must also equal `expect.value` to 12 digits. A task whose `expect.value` is a list has a list `text`, element for element: the last Home rows, or, with `read: solve` and `names`, the values of those unknowns in Solve's Num table. So the baselines stay true, and the table shows what today costs.
- **`kind: ui`** task (R509, docs/05 section 2 rule 5): `u01`–`u05`, a state instead of a Home result. Its `setup` steps are played first and not counted; then `keys` are replayed (they take `{tap: "chip:<name>"}`, `{tap: "row:<n>"}` and `{tap: "item:<n>"}` too) and `expect.state` must read as given (`angle`, `digits`, `clipboard`, `line`, `readout`); the presses the app counted for `keys` must equal the planned count and, when active, fit the budget (at most 2). A `ui` task has no `expect.value`, no baseline and `compare: null`; a pending one is replayed with today's longer sequence and counted, so the table shows the gap (u05).
- The file itself: ten `t` tasks and five `u` tasks, every key id exists, `source` is one of the golden sources, planned sequences fit their budget.
- Pending budgets are plans from the sequence beside them; they are fixed when the task goes active, and the owner agrees them then. `null` = interface not designed yet.
- Expected values are `derived` or `oracle` (mpmath in `tests/golden/.venv`), never from memory of another calculator.

## Going active
Set `status: active`, make sure every step in `keys` can be replayed (`replay()` in the spec knows keys and `{tap: "result:last"}`; teach it a new tap target when the feature that has it lands), and check the budget. Milestone 4 turns on t05 (Find); milestone 5 on t01–t04 and t10 (t01 and t03 since S25, without prefix chips); milestone 6 on t06–t09.

## The comparison column (`compare`)
Hand-measured presses for the same task on the reference calculator (Virtual Calculator) and on a typical phone calculator, same counting rule. **Empty until the owner measures them**: nothing here may be guessed. A measurement goes in `compare.g2_virtual_calc` / `compare.phone_calculator` with the date in a comment.

## The published ten (`benchmark.yaml`, R222)
The ten tasks of the published comparison (protocol: `docs/research/benchmark-protocol.md`) are their own file, replayed by `app/test/benchmark.spec.ts` (`npm run test:e2e` runs it). A task has an `angle` (`rad`, `deg` or `none`: set through `window.n62.session` before the first press, not counted), its shortest `keys` found, how it is read, and a `compare` with `g2`, `qalculate` and `phone_calculator`, each `{presses, seconds, source, date}`, all null until the owner measures. A G2 cell's `source` is `device`, `virtual-calc` (presses only) or null. The spec prints one table (task, presses, angle); its seconds are the owner's hand runs, never the replay's.
